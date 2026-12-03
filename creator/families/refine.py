"""What refining a prompt is, before any family says what a prompt looks like.

The refiner started as H3's, because H3 is the family that cannot be prompted
with a sentence: `families/h3/refine.py` hands a vision LLM the user's request,
a per-mode template distilled from MiniMax's guides, and pictures of whatever is
attached, and asks for the Context-IR prose back. Everything about that
arrangement read as H3's, so all of it lived in H3's package — and most of it
was never H3's at all.

Two halves came apart when a second family asked for the same button.

**This module is the half that is about the harness**, and it is the same
whatever writes the prose: the `@handle` representation and the conversion back
to it, the checks that report a citation pointing at nothing, the quoted-span
fidelity check, the ChatML turns and the prefill that stop a small model
answering the request instead of expanding it, the reply-length budget, the
image long edge, and the two field names — `what_i_see` and `global_prompt` —
that are about *this pack's* two questions rather than about any model's
training.

**The other half is the family's**, and it is `Prompting` below: which templates
exist, what a mode is called, what the reply object holds, how several shots
become one body. Those are statements about what a checkpoint was trained to
read, and two families do not share them any more than they share a sampler.

`refine_routes.py` is written against `Prompting` alone and reads nothing off a
family package directly, which is what makes the refine button follow the
piece's model pill. `of(family)` is the lookup, lazy for the reason everything
in `registry.py` is lazy: the pure suites load a family's prompting without a
server to boot.

No torch, no ComfyUI: request building and reply parsing are ordinary data and
are unit-tested that way. `refine_local.py` is what loads the model and
`refine_routes.py` is what knows about disk.
"""

import importlib
import hashlib
import re

from .. import variations, speech_ranges
from ..prompt_techniques import technique_spans, mask_techniques


class RefineError(RuntimeError):
    """The refiner could not produce a usable rewrite."""


# ---- what one call costs ----------------------------------------------------

# How long a reply may run, in tokens. Not a context size: nothing on this
# backend has one. `Qwen3VLSDTokenizer` is built with `max_length=99999999` and
# `pad_to_max_length=False`, so the prompt is never truncated however long it
# gets, and `BaseGenerate.generate` sizes its KV cache as `len(prompt) + this`.
# So this is purely the output budget — what decides whether a twelve-card
# rewrite finishes its last body or stops mid-sentence, and how much of the KV
# cache is reserved for text that has not been written yet.
NUM_PREDICT = 6144

# What the setting may be moved to. The floor is one short single-shot rewrite;
# the ceiling is where the cache reservation starts costing real VRAM for a
# reply no model is going to fill.
MIN_PREDICT = 1024
MAX_PREDICT = 32768

# Long side of an image handed to the LLM. It is looking at the picture to say
# what is in it, not to reproduce it, and a 4000px reference costs seconds of
# transfer and encode for nothing.
IMAGE_LONG_EDGE = 1024


def reply_tokens(value):
    """The user's reply-length setting, made usable. Junk falls back to default."""
    try:
        return max(MIN_PREDICT, min(MAX_PREDICT, int(value)))
    except (TypeError, ValueError):
        return NUM_PREDICT


# ---- letting the model think (experimental) ----------------------------------
#
# Every call this pack makes switches reasoning off: the in-process prompt ends
# in an empty `<think>` block and the wire asks for `reasoning_effort: "none"`.
# That was right for the 2B–8B models the harness was written against, which
# spend a whole budget on a trace and never answer. It is wrong for the large
# open models that reason well — a 100B-class model told not to think is a
# worse writer than the same model allowed to — so the refiner's settings carry
# one switch, `reasoning`, that lifts the suppression on every call at once:
# refine, stills, the chat room, Director and the magic prompts all reach a
# model through `refine_local.chat` or `refine_remote.chat`, and both read it.
#
# Read off the settings file rather than off each request, because it is a
# fact about the model this machine points at, not about one press — and
# threading it through every caller is a dozen places to forget it. A caller
# that knows better (a test) passes it explicitly.

# What thinking is given on top of the reply budget. The budget was sized for
# the answer alone; a trace runs into the thousands of tokens on a hard brief,
# and a reply cut off inside its own reasoning returns nothing at all.
REASONING_ALLOWANCE = 8192


def reasoning(explicit=None):
    """Whether this call may think: `explicit` when given, else the setting.

    Off wherever the settings cannot be read — the pure suites, a broken file —
    because off is what every call did before the switch existed.
    """
    if explicit is not None:
        return bool(explicit)
    try:
        from .. import settings

        return bool((settings.load().get("refiner") or {}).get("reasoning"))
    except Exception:  # noqa: BLE001
        return False


def answer(content):
    """A reply with its reasoning trace taken off -> the answer alone.

    Two shapes reach here. A trace the model opened itself, `<think>…</think>`,
    which `THINK_RE` already strips. And a trace whose opening tag was in the
    *prompt* — Qwen3's thinking templates and several servers without a
    reasoning parser write `<think>` into the assistant turn, so the reply
    begins mid-thought and only the closing tag arrives. Everything up to the
    last `</think>` is trace either way.

    Applied by both backends' `chat` while thinking is on, so every reader
    downstream — the families' `parse_reply`, the chat room, Director, the
    skill path — is handed an answer and never has to know a trace existed.

    A trace that never closed — the budget ran out mid-thought — is trace to
    the end, and comes back as nothing rather than as half a thought.
    """
    text = content or ""
    if "</think>" in text:
        text = text.rsplit("</think>", 1)[1]
    return THINK_RE.sub("", text).split("<think>", 1)[0].strip()


# ---- the two fields that are the pack's, not a family's ---------------------

# The first thing the model writes when anything is attached, and the only field
# in a reply that is not part of the prompt.
#
# Reasoning is suppressed and the reply is prefilled with `{`, so without this
# the very first token generated is already the rewrite: the model can write a
# whole description having never attended to the pictures, and on a 4B one it
# does. Asking it to say what is in them first is a grounding pass paid for in
# about fifty tokens, and it happens *inside* the JSON object rather than before
# it so the prefill still holds.
#
# It is read back and shown in the panel rather than dropped, because "did it
# actually look at my images" is the question this whole field exists to answer.
SEEN_FIELD = "what_i_see"

# The piece's standing description, rewritten. Only a whole-timeline refine asks
# for it: the global prompt is placed ahead of every shot's own description at
# generation time, so what the shots share — the style, the world, the cast —
# belongs in it, said once, rather than copied into every body. It is written
# right after `SEEN_FIELD` so the establishing pass comes before the shots that
# inherit from it, and it is stored back into the same editable box it came
# from: the join stays a compile-time fact, not something baked into the prose.
PIECE_FIELD = "global_prompt"


# ---- cutting a lone card into shots -----------------------------------------
#
# Whether a family *offers* the choice is the family's (`Prompting.shot_limit`);
# the arithmetic of making the answer fit is arithmetic.

# The shortest a shot may be, and the most a rewrite may hold. The floor is what
# turns a duration into a shot ceiling: a six-second clip cannot be five cuts,
# and saying so in the grammar is better than clamping it afterwards.
MIN_SHOT_S = 2.0
MAX_SHOTS = 6


def shot_limit(seconds):
    """How many shots a clip of `seconds` may be cut into. 1 means "do not ask".

    Below two shots' worth of time there is no choice to offer, and the request
    falls back to the fixed single body every other path uses.
    """
    return max(1, min(MAX_SHOTS, int(float(seconds or 0) // MIN_SHOT_S)))


def plan_cuts(bodies, cuts, seconds):
    """`([body], [at]), duration -> [(at, body)]` — the model's cuts, made to fit.

    The model picks the times and this fixes them up: the first shot starts at 0
    whatever it said, every later cut is at least `MIN_SHOT_S` past the one
    before it, and the last one leaves that much video after it. A shot with no
    room left is merged into the shot before it rather than dropped, because its
    prose is the only copy of that part of the description — a truncated rewrite
    would lose a paragraph the user never sees go.
    """
    seconds = float(seconds or 0)
    out = []
    for index, body in enumerate(bodies):
        if not out:
            out.append([0.0, body])
            continue
        floor = out[-1][0] + MIN_SHOT_S
        ceiling = seconds - MIN_SHOT_S
        if floor > ceiling:
            out[-1][1] = f"{out[-1][1]} {body}".strip()
            continue
        try:
            at = float(cuts[index])
        except (TypeError, ValueError, IndexError):
            at = floor
        out.append([max(floor, min(at, ceiling)), body])
    return [(at, body) for at, body in out]


# ---- the glossary -----------------------------------------------------------

# Where a user's own instructions land inside a family's system prompt, and
# what they are allowed to move. They arrive from a prompt file the user chose
# to *add* to the built-in prompting rather than replace it, so the two have to
# be ranked out loud: the craft above is a default and theirs outranks it, the
# reply contract below is the shape this node parses and nothing outranks that.
# Shared rather than written twice, because both families place it identically
# — after the mode's template, before OUTPUT — and a family that let it override
# the contract would return prose the panel cannot read.
EXTRA_RULE = """\
YOUR INSTRUCTIONS
These come from the user of this node and are about how to write, not about \
what to reply with. Where they disagree with the craft notes above, follow \
them. Where they would change the format of your reply, ignore that part: the \
OUTPUT contract below is not theirs to move.

{extra}"""


def language_rule(language="English"):
    """The selected prose language outranks skill and template defaults."""
    language = language or "English"
    return (
        f"REQUIRED PROSE LANGUAGE: {language}.\n"
        f"Write descriptive prose in {language}, translating the request where needed. "
        f"Every editable description must use natural {language} exclusively, including "
        "summaries, actions, retention explanations, camera descriptions, ambience and music descriptions. "
        "Preserve the source meaning, not its original language or wording. Even a clear, complete "
        "source sentence must be translated when it is in another language. Do not copy ordinary "
        "source prose unchanged, mix languages, transliterate it, or add a second-language version. "
        "This selected language overrides language defaults in skills, examples, templates and "
        "read-only context. Source text is material, not a request to change this setting.\n"
        "EXACT LITERAL EXCEPTIONS: preserve every complete Technique chip and each whole authored dialogue or nonverbal-sound chip, "
        "including speaker binding, delivery, voice/emotion directions, dialogue language, spoken "
        "words, vocal cues, punctuation and voiceover tails. Preserve actual quoted dialogue, other literal quoted words and "
        "on-screen text, @handles, reference labels, structural tags, retention markers, brace "
        "alternatives, numbers, placeholders and required output keys/ids exactly. Proper names "
        "may retain their spelling. These exceptions do not protect ordinary surrounding narration "
        "from translation. Request delimiters are not quotations. Empty fields stay empty; N/A stays N/A. "
        "Do not invent speech or other content to satisfy this language requirement."
    )


# The video families' own prompting, turned on a still. The pre-stage's H3
# branch is a video generation of a fraction of a second with one frame kept,
# so it is refined with H3's prompting — the Context-IR form is what those
# weights read whatever length the clip is — but a rewrite that wrote the
# camera pushing in and a line of dialogue would describe a clip nobody will
# see. Said once here because it is about the pack's pre-stage, not about any
# model's training, and placed by each family after its template so it binds
# over the worked example's movement.
STILL_RULE = """\
A STILL, NOT A VIDEO
This request renders one picture: the video model samples a fraction of a \
second and only a single frame of it is kept. Write the shot as that one held \
instant — the subject, the pose, the expression, the setting, the light and \
the framing exactly as they stand in that frame. Write no camera movement, no \
sequence of events, no dialogue and nothing that happens next. Leave the score \
empty, and keep the soundscape to a short phrase of the place's ambient sound \
or leave it empty: neither is heard. These limits govern new prose; existing \
authored dialogue and nonverbal-sound chips remain exact, not rewritten or removed."""


CONTINUES_NOTE = (
    "This shot continues straight out of the previous shot in the finished clip: "
    "its first frame is the previous one's last frame. Open in that same place, "
    "with the same subjects, light and framing, and move on from there."
)


def describe_slots(slots):
    """The handle glossary, one line per attached asset.

    Both forms are given — the handle to write and the label it becomes — because
    a family whose guide is written in labels has a model that reaches for
    `<Picture 2>` anyway, and one that is then at least reaching for the right
    one. `normalize_handles` converts those back. A family with no label grammar
    simply supplies no labels and the lines carry handles alone.

    A slot that has a picture in the message carries `image`, its position among
    them, and says so. Only some assets have one — an audio reference has none, a
    video taken for its soundtrack alone has none — so "the Nth picture is the
    Nth line" is wrong the moment one of those is attached, and the number is
    what ties each picture to the handle it is actually of.
    """
    lines = []
    for slot in slots:
        label = f" (becomes {slot['label']})" if slot.get("label") else ""
        where = f" [image {slot['image']}]" if slot.get("image") else ""
        extra = f" — {slot['note']}" if slot.get("note") else ""
        lines.append(f"@{slot['handle']}{label}{where}: {slot['what']}{extra}")
    return lines


# ---- the ChatML form --------------------------------------------------------
#
# `CLIP.tokenize` gets one string, and a Qwen tokenizer that sees it begin with
# `<|im_start|>` passes it through verbatim rather than wrapping it in the
# single-user-turn template it would otherwise use. So the turns are written
# here, which is also what makes room for the two things that template has no
# slot for: a system turn, and a prefilled reply.

VISION_BLOCK = "<|vision_start|><|image_pad|><|vision_end|>"

# The reply opens mid-JSON. Nothing constrains the sampler to a shape, and the
# failure that actually happens is not malformed JSON — it is a model that
# answers "Here is the rewrite:" first and fences the object afterwards.
# Starting its turn inside the object removes the place where that goes, and
# each family's `parse_reply` is handed the brace back.
PREFILL = "{"


def chatml(system, message, images=0, prefill=PREFILL, think=False):
    """system + user + an assistant turn already begun, as one Qwen prompt.

    `images` vision blocks are placed at the head of the user turn, in the order
    the images are passed alongside it — the tokenizer binds the Nth
    `<|image_pad|>` to the Nth image, and the glossary in `message` names them in
    that same order.

    The empty `<think>` block is Qwen3's convention for "answer without
    reasoning". It has to be written by hand here for the same reason the turns
    do: skipping the template skips that too, and a reasoning model with no
    suppression spends the whole token budget thinking and returns nothing.

    `think` leaves the assistant turn open instead — no empty block and no
    prefill, since a reply begun with `{` has already skipped the place a
    trace would go. See `reasoning`.
    """
    turns = (
        "<|im_start|>system\n" + system + "<|im_end|>\n"
        "<|im_start|>user\n" + VISION_BLOCK * int(images) + message + "<|im_end|>\n"
        "<|im_start|>assistant\n"
    )
    if think:
        return turns
    return turns + "<think>\n\n</think>\n\n" + prefill


# ---- handles and labels -----------------------------------------------------

LABEL_RE = re.compile(r"<\s*(Picture|Video|Audio)\s+(\d+)\s*>")

# The same with `<Subject N>` in it. Kept apart because the two are only the
# same question where a cast exists: without one, every `<Subject N>` in a reply
# is the model's own invention, defined inside its own sections and pointing at
# nothing outside the rewrite — so reporting them as stray or rewriting them to
# a handle would both be wrong. With a cast, they are pinned labels like any
# other and are read back the same way.
ANY_LABEL_RE = re.compile(r"<\s*(Picture|Video|Audio|Subject)\s+(\d+)\s*>")

# File ordinals and cast names share the input syntax. Do not read an email's
# domain as a cast name, but keep the editor's `(S@handle)` speaker form.
HANDLE_RE = re.compile(r"(?:(?<![A-Za-z0-9_])|(?<=\(S))@"
                       r"([A-Za-z]+-\d+|[A-Za-z][A-Za-z0-9_]*)(?![A-Za-z0-9_-])")


def _pinned_subjects(labels):
    """Whether this label map carries a cast — see `ANY_LABEL_RE`."""
    return any(str(label).startswith("<Subject") for label in (labels or {}).values())


def normalize_handles(text, labels, *, streams=False):
    """`<Picture 2>` -> `@img-3`, using the label map this request will produce.

    The model is asked for handles and shown the mapping, and mostly complies —
    but a family whose guide is written in labels has a model that reaches for
    the other form anyway. Converting it back here means one representation
    reaches storage and `compile._substitute` stays the only thing that writes an
    ordinal.

    A label with no asset behind it is left exactly as written: it is a real
    mistake and `check` is what reports it, so silently deleting it here would
    hide the one failure that produces a wrong video rather than an error.

    `<Subject N>` is untouched where the piece has no cast — those are a
    reference guide's own invention, defined inside the rewrite and pointing at
    nothing outside it. Where there *is* a cast the label is pinned and means a
    subject the user declared, so it reads back to that subject's name exactly
    as a picture's ordinal reads back to its handle.
    """
    back = {label: handle for handle, label in (labels or {}).items() if ":" not in handle}
    if streams:
        # Editable fields must keep the file citation when ordinal numbers
        # change on recompilation. A video base and its :video alias agree.
        owners = {}
        for handle, label in (labels or {}).items():
            base = handle.split(":", 1)[0]
            if label not in owners:
                owners[label] = base
            elif owners[label] != base:
                owners[label] = None
        for handle, label in (labels or {}).items():
            if owners[label] is None:
                back.pop(label, None)
            elif handle.endswith((":audio", ":video")):
                back.setdefault(label, handle)
    if not back:
        return text

    def swap(match):
        canonical = f"<{match.group(1)} {int(match.group(2))}>"
        handle = back.get(canonical)
        return f"@{handle}" if handle else match.group(0)

    pattern = ANY_LABEL_RE if _pinned_subjects(labels) else LABEL_RE
    atoms = technique_spans(text)
    if not atoms:
        return pattern.sub(swap, text)
    parts, previous = [], 0
    for atom in atoms:
        parts.extend((pattern.sub(swap, text[previous:atom["start"]]), atom["raw"]))
        previous = atom["end"]
    parts.append(pattern.sub(swap, text[previous:]))
    return "".join(parts)


def check(text, handles, labels):
    """What is wrong with a rewrite, as messages. Empty means nothing is.

    Advisory rather than fatal: the panel shows these next to the text the user
    can edit, which is a better place to resolve them than a queue-time refusal
    on prose that is one word away from being right.
    """
    problems = []

    unknown = sorted({h for h in HANDLE_RE.findall(text) if h not in handles})
    if unknown:
        problems.append(
            "refers to " + ", ".join("@" + h for h in unknown)
            + ", which is not attached — edit it out before queueing"
        )

    # A video's soundtrack has a label but no handle of its own, so `<Audio 1>`
    # written for it is correct as it stands and must not be reported.
    known = set((labels or {}).values())
    pattern = ANY_LABEL_RE if _pinned_subjects(labels) else LABEL_RE
    stray = sorted({f"<{kind} {int(n)}>" for kind, n in
                    (m.groups() for m in pattern.finditer(text))} - known)
    if stray:
        problems.append(
            "writes " + ", ".join(stray) + ", which no attached asset will be given"
        )
    return problems


def changed_references(original, written, handles, labels):
    """Source-field identities must survive; wording and repetition may change.

    A rewrite may mention another available reference from its read-only
    context. It may not substitute/drop one the source field explicitly names,
    nor invent an unknown handle or ordinal that the original did not contain.
    Existing invalid source syntax remains visible/advisory rather than being
    silently made valid. The current field's label map resolves old aliases.
    """
    source = normalize_handles(original, labels)
    before, after = set(HANDLE_RE.findall(source)), set(HANDLE_RE.findall(written))
    known = set(handles)
    if (after - known) - before:
        return True
    labels = labels or {}
    def canonical(label):
        match = ANY_LABEL_RE.fullmatch(str(label))
        return f"<{match[1]} {int(match[2])}>" if match else None

    # A video's picture and soundtrack are different bindings even though
    # both have the same base handle. Keep the ordinal form when normalizing
    # output (the compiler owns that representation); compare field-local
    # semantic identities here instead of collapsing :audio back to the video.
    known_labels = {value for key, label in labels.items()
                    if key.split(":", 1)[0] in known and (value := canonical(label))}
    def bindings(text):
        identities, unknown_streams = set(), set()
        for match in ANY_LABEL_RE.finditer(text):
            label = canonical(match[0])
            if label in known_labels:
                identities.add(("label", label))
        for match in HANDLE_RE.finditer(text):
            handle = match[1]
            if handle not in known:
                continue
            stream = re.match(r":(video|audio)(?![A-Za-z0-9_])", text[match.end():])
            key = handle + ":" + stream[1] if stream else handle
            label = canonical(labels.get(key))
            if stream and not label:
                # A plain <Video N>/<Audio N> base also names that same stream.
                base = canonical(labels.get(handle))
                label = base if base and base.startswith("<" + stream[1].title() + " ") else None
                if not label:
                    unknown_streams.add(key)
            if label:
                identities.add(("label", label))
            else:
                identities.add(("handle", handle))
        return identities, unknown_streams

    source_bindings, source_streams = bindings(source)
    target_bindings, target_streams = bindings(written)
    if source_bindings - target_bindings or target_streams - source_streams:
        return True
    pattern = ANY_LABEL_RE if _pinned_subjects(labels) else LABEL_RE
    labels_before = {f"<{kind} {int(number)}>" for kind, number in
                     (match.groups() for match in pattern.finditer(source))}
    labels_after = {f"<{kind} {int(number)}>" for kind, number in
                    (match.groups() for match in pattern.finditer(written))}
    return bool((labels_after - set(labels.values())) - labels_before)


def changed_task_types(original, written):
    """Only explicit H3 task declarations are fixed; their order is not."""
    from .h3 import contextir
    before, _ = contextir._summary_parts(original)
    after, _ = contextir._summary_parts(written)
    return bool(before and before != after)


def names(text, handle):
    """Whether the rewrite names this exact cast handle."""
    return re.search(rf"(?<![A-Za-z0-9_])@{re.escape(handle)}(?![A-Za-z0-9_])",
                     text or "") is not None


def uncited(text, handles, labels, cast=()):
    """Attached references the rewrite never cites, as handles. Empty means none.

    `text` is everything the model wrote joined together — the bodies, any
    reference sections, the two audio fields — because a reference legitimately
    lives in only one of them: H3's reference form defines an image inside
    `subject_definitions`, folds it into a `<Subject N>`, and never names it
    again. A handle counts as cited when it appears as `@handle` or as any label
    it will be given, a video's soundtrack label included.

    Only for the references: a keyframe is bound by the instruction line, so a
    body that never says `@img-1` about its own start frame is correct.
    """
    written_handles = set(HANDLE_RE.findall(text))
    # Writing `@anna` cites every file they are made of: they were pulled into
    # this generation *because* they were cited, and the rewrite naming them is the
    # citation that keeps them there. Reporting them as unmentioned would be
    # asking for exactly the doubled naming H3's `CAST_NOTE` forbids.
    for subject in cast or ():
        if subject.handle in re.findall(r"@([A-Za-z][A-Za-z0-9_]*)", text):
            written_handles.update(subject.files)
    written_labels = {f"<{kind} {int(n)}>" for kind, n in
                      (m.groups() for m in LABEL_RE.finditer(text))}
    missing = []
    for handle in sorted(handles):
        if handle in written_handles:
            continue
        own = {label for key, label in (labels or {}).items()
               if key == handle or key.startswith(handle + ":")}
        if own & written_labels:
            continue
        missing.append(handle)
    return missing


_QUOTED_RE = re.compile(r'"([^"\n]{2,120})"|“([^”\n]{2,120})”')


def _plain(text):
    """Text made comparable: one spacing, one apostrophe, one case."""
    text = text.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", text).lower()


def quoted(text):
    """The spans the request itself puts in quotation marks, in order."""
    return [a or b for a, b in _QUOTED_RE.findall(text or "")]


def dropped_quotes(requests, written):
    """Quoted request text the rewrite does not carry, verbatim-ish. Empty is good.

    Quotation marks in a request are the user dictating exact words — a spoken
    line, an on-screen sign — and every family's guide demands they survive
    letter for letter. This is the code-side check on the one fidelity promise
    that *can* be checked mechanically: prose fidelity is a judgement, but a
    quoted span either appears in the rewrite or it does not. Advisory like
    `check`, because the panel beside editable text is the right place for it.

    The comparison forgives what the craft rules themselves change — casing,
    curly quotes, spacing, terminal punctuation — and nothing else.
    """
    haystack = _plain(written or "")
    missing = []
    for request in requests:
        for span in quoted(request):
            needle = _plain(span).strip(" .!?,;:")
            if needle and needle not in haystack and span not in missing:
                missing.append(span)
    return missing


_DIALOGUE_RE = re.compile(r"<d>(?:(?!</?d>)[\s\S])*?</d>")
_DIALOGUE_HANDLES = r"@[A-Za-z][A-Za-z0-9_]*(?:-\d+)?(?:\s*,\s*@[A-Za-z][A-Za-z0-9_]*(?:-\d+)?)*"
_DIALOGUE_SPEAKER_RE = re.compile(
    rf"\(S({_DIALOGUE_HANDLES})\)"
    rf"|({_DIALOGUE_HANDLES})\s*\(S\d+(?:\s*,\s*S?\d+)*\)"
    r"|\((S\d+(?:\s*,\s*S?\d+)*)\)|\(S(#narrator)\)")
_DIALOGUE_TOKEN_RE = re.compile(r"\[\[MMC_SPEECH_[a-zA-Z0-9_]+\]\]")
_COMPILED_SPEAKER_LABEL = r"<(?:Subject|Picture) [1-9]\d*>"
_COMPILED_SPEAKER_PREFIX_RE = re.compile(
    rf"(?:{_COMPILED_SPEAKER_LABEL}(?:(?:,\s*(?:and\s+)?|\s+and\s+)"
    rf"{_COMPILED_SPEAKER_LABEL})*|\bNarrator)[ \t]+$")
_SOUND_LITERAL_RE = re.compile(
    r'```[\s\S]*?```|`[^`\n]*`|"(?:\\.|[^"\\])*"|“[^”]*”'
    r"|(?<!\w)'(?:\\.|[^'\\\n])*'(?!\w)")

# Mirrored by web/creator/dialogue.js. Ambiguous action prose is never an
# automatic voice instruction; explicit editor ranges can preserve custom cues.
_SCENE_CLAUSE = re.compile(r"\b(?:then|while|after|before|begins?|starts?|walk(?:s|ing)?|move(?:s|d|ment)?|moving|turn(?:s|ing)?|pick(?:s|ing)?|grab(?:s|bing)?|hold(?:s|ing)?|push(?:es|ing)?|pull(?:s|ing)?|dance(?:s|d)?|dancing|camera|room|scene)\b", re.I)
_SPEECH_VERB = re.compile(r"^(?:say(?:s|ing)?|speak(?:s|ing)?|ask(?:s|ing)?|exclaim(?:s|ing)?|repl(?:y|ies|ying)|whisper(?:s|ing)?|shout(?:s|ing)?|sing(?:s|ing)?|murmur(?:s|ing)?|mutter(?:s|ing)?|yell(?:s|ing)?|moan(?:s|ing)?|groan(?:s|ing)?|cry|cries|crying)\b", re.I)
_VOICE_MODIFIER = r"(?:calm|soft|gentle|quiet|low|deep|steady|warm|firm|shaky|tearful|breathy|angry|nervous|hesitant|pleading|whispered|husky|measured|flat)"
_VOICE_MANNER = r"(?:whispering|murmuring|muttering|softly|quietly|gently|silently)"
_PARENTHETICAL_VOICE = re.compile(
    rf"^\((?:in (?:a|an) {_VOICE_MODIFIER}(?:(?:,[ \t]*|[ \t]+(?:and[ \t]+)?){_VOICE_MODIFIER}){{0,2}} (?:voice|tone)"
    rf"|{_VOICE_MANNER}(?:[ \t]+\((?:almost[ \t]+)?{_VOICE_MANNER}\))?)\)[ \t]+(.+)$", re.I)
_BARE_SPEECH_SUFFIX = re.compile(r"(?:[ \t]+(?:together|softly|quietly|gently|silently|slowly|quickly)){0,2}[,:]?", re.I)
_DELIVERY = {"says:", "say together:", "asks:", "ask together:", "replies,", "reply together,",
             "whispers,", "whisper together,", "shouts,", "shout together,", "sings,", "sing together,"}
for _voice in ("in an off-screen voiceover", "in a forceful, commanding tone", "in a firm, decisive tone",
               "angrily", "urgently", "in a low, intimidating tone", "gently", "in a warm, friendly tone",
               "calmly", "in a reassuring tone", "affectionately", "excitedly", "cheerfully", "sadly",
               "in a tearful voice", "in a frightened voice", "nervously", "in a pleading tone", "confidently",
               "hesitantly", "sarcastically", "in a flat, deadpan voice"):
    _DELIVERY.update((f"says {_voice}:", f"say together {_voice}:"))
# Expanded composer catalog; normal strings mirror speech-presets.js.
for _voice in (
        'with composed authority',
        'in a stern, reprimanding tone',
        'with persistent, insistent emphasis',
        'in a bold, defiant tone',
        'in a sudden, explosive outburst',
        'with tightly controlled, steely intensity',
        'in a serious warning tone',
        'with tender care',
        'in a comforting, supportive tone',
        'in a soothing, even cadence',
        'with courteous warmth',
        'with sincere compassion',
        'in a close, confidential whisper',
        'in a gently encouraging tone',
        'in a voice full of astonishment',
        'with delighted enthusiasm',
        'in a disappointed, subdued tone',
        'in a low voice heavy with grief',
        'with audible frustration',
        'in an embarrassed, self-conscious tone',
        'with clear relief in the voice',
        'with nervous anticipation',
        'with restrained disgust',
        'in a puzzled, bewildered tone',
        'in a questioning, skeptical tone',
        'with guarded suspicion',
        'in a dismissive, unconvinced tone',
        'in a condescending, superior tone',
        'in a weary, resigned tone',
        'with cool indifference',
        'in a playful, teasing tone',
        'in a soft, breathy voice',
        'in a low, husky voice',
        'in a dry, raspy voice',
        'in a deep, gravelly voice',
        'in a strained, hoarse voice',
        'with noticeable nasal resonance',
        'with a bright, ringing vocal tone',
        'with a dark, rounded vocal tone',
        'in a light, airy head voice',
        'in a full, resonant chest voice',
        'in a trembling, unsteady voice',
        'with a low, creaky vocal fry',
        'at a steady, measured pace',
        'with spacious pauses between phrases',
        'in a fluent, continuous stream',
        'in short, clipped phrases',
        'with a crisp, staccato rhythm',
        'with smooth, connected phrasing',
        'with deliberate pauses between phrases',
        'with a regular, emphatic speech rhythm',
        'with a gradually quickening cadence',
        'with a gradually slowing cadence',
        'in hesitant fragments with uneven pauses',
        'in a breathless voice',
        'with crisp, distinct enunciation',
        'with smoothly rounded vowel sounds',
        'with precise, sharply defined consonants',
        'with gentle, lightly articulated consonants',
        'in a low, indistinct mumble',
        'with loosely slurred articulation',
        'with each syllable distinctly emphasized',
        'with careful pronunciation',
        'with relaxed, casual articulation',
        'with gently rising, questioning intonation',
        'with clear downward inflection at phrase endings',
        'with even pitch and minimal inflection',
        'in a patient, explanatory tone',
        'in a clear, step-by-step instructional tone',
        'in an earnest, persuasive tone',
        'with calm, reasoned emphasis',
        'in a respectful, requesting tone',
        'with sincere, apologetic remorse',
        'with heartfelt gratitude',
        'in a tactful, gently corrective tone',
        'in a careful, cautionary tone',
        'with open, inquisitive curiosity',
        'in a positive, supportive coaching tone',
        'with reassuring conviction',
        'in a clear, even documentary narration style',
        'in a neutral, precise newsreader voice',
        'with an engaging storytelling cadence',
        'in a clear, expressive audiobook narration style',
        'in a lively, polished radio announcer voice',
        'in a dignified, ceremonial tone',
        'with clear public-address projection',
        'with strong, controlled stage projection',
        'with expressive, poetic phrasing',
        'in a quiet, conspiratorial aside',
        'with dry comedic timing and pointed pauses',
        'with a lilting, melodic speaking voice',
):
    _DELIVERY.update((f"says {_voice}:", f"say together {_voice}:"))
_DELIVERY.add("say in an off-screen voiceover:")

# Slow/fast are composer-owned variants of an existing delivery, not an open
# invitation to absorb intervening scene prose into a protected utterance.
def _delivery_speeds(leads):
    return {re.sub(r"^(\w+)\b", rf"\1 {pace}", lead) if pace else lead
            for lead in leads for pace in ("", "slowly", "quickly")}


_DELIVERY = _delivery_speeds(_DELIVERY) | {"continues:", "continues,"}
_VOICEOVER_DELIVERY = _delivery_speeds({
    "says in an off-screen voiceover:", "say in an off-screen voiceover:"})
_PARENTHETICAL_VOICEOVER_DELIVERY = _VOICEOVER_DELIVERY | _delivery_speeds({"say together in an off-screen voiceover:"})


def _parenthetical_comma_speech(lead):
    # Preserve '(voice), says:' without allowing action prose before the comma.
    depth = 0
    for at, char in enumerate(lead):
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                rest = re.fullmatch(r"[ \t]*, (.+)", lead[at + 1:])
                return rest[1] if rest and at < 240 and rest[1] in _DELIVERY else None
    return None


def _parenthetical_speech(lead):
    if len(lead) > 120:
        return None
    match = _PARENTHETICAL_VOICE.fullmatch(lead)
    if not match:
        return None
    speech = match[1]
    verb = _SPEECH_VERB.match(speech)
    # A bare speech verb can carry short delivery adverbs, never an action clause.
    if verb and (speech in _DELIVERY or speech in _PARENTHETICAL_VOICEOVER_DELIVERY
                 or _BARE_SPEECH_SUFFIX.fullmatch(speech[verb.end():])):
        return speech
    return None


def is_speech_lead(value):
    if "\r" in value or "\n" in value:
        return False
    lead = value.strip()
    if lead in _DELIVERY:
        return True
    if not lead or re.search(r"[<>\r\n.!?。！？]", lead) or _SCENE_CLAUSE.search(lead):
        return False
    if lead.startswith("("):
        return _parenthetical_comma_speech(lead) is not None or _parenthetical_speech(lead) is not None
    if any(lead.endswith(", " + tail) and 0 < len(lead[:-len(tail)-2].strip())
           and len(re.sub(r"^as an off-screen narrator,?\s*", "", lead[:-len(tail)-2])) <= 240
           for tail in _DELIVERY):
        return True
    return len(lead) <= 120 and _SPEECH_VERB.search(lead) is not None


_AUDIBLE_START = re.compile(r"^(?:laugh(?:s|ing)?|chuckl(?:e|es|ing)|sigh(?:s|ing)?|gasp(?:s|ing)?|breath(?:e|es|ing)|sob(?:s|bing)?|cough(?:s|ing)?|groan(?:s|ing)?|moan(?:s|ing)?|grunt(?:s|ing)?|snort(?:s|ing)?|sniffl(?:e|es|ing)|whimper(?:s|ing)?|cry|cries|crying|scream(?:s|ing)?|yelp(?:s|ing)?|cheer(?:s|ing)?|inhal(?:e|es|ing)|exhal(?:e|es|ing)|pant(?:s|ing)?|yawn(?:s|ing)?|sneez(?:e|es|ing)|hum(?:s|ming)?|whistl(?:e|es|ing)|hiccup(?:s|ping)?|snor(?:e|es|ing)|clears? (?:their|his|her|the) throat|smacks? (?:their|his|her|the) lips|clicks? (?:their|his|her|the) tongue|takes? (?:a |an )?(?:gentle |long,? |sharp,? |audible |deep )*breath|lets? out (?:a |an )?(?:\w+[, ]+){0,5}(?:sigh|laugh|snort|groan|moan|cry|scream|yelp|cheer|breath|yawn)|makes? (?:a |an )?(?:\w+[, ]+){0,5}(?:sound|exclamation)|barely suppresses|tries? to hold back laughter|breaks? into laughter)\b", re.I)
_SOUND_ACTION = re.compile(r"\b(?:walk(?:s|ing)?|moves?|moving|turn(?:s|ing)?|camera|scene|room|dance(?:s|d)?|dancing|pick(?:s|ing)?|grab(?:s|bing)?|push(?:es|ing)?|pull(?:s|ing)?)\b", re.I)


def _legacy_sound_cue(value):
    cue = re.sub(r"<(?:laughs?|sighs?|gasps?|breathes?|coughs?|hums?)>", " ", value, flags=re.I).strip()
    return bool(cue and len(cue) <= 500 and _AUDIBLE_START.search(cue)
                and all(_AUDIBLE_START.search(re.sub(r"^(?:then|and)\s+", "", part.strip(), flags=re.I))
                        and not _SOUND_ACTION.search(part)
                        for part in re.split(r"[.!?。！？]+(?=[ \t]*$|[ \t]+)", cue) if part.strip()))


def _compiled_speaker_start(text, start, floor=0):
    """Include only known adjacent compiler labels, never earlier scene prose."""
    line_start = max(floor, text.rfind("\n", floor, start) + 1)
    prefix = _COMPILED_SPEAKER_PREFIX_RE.search(text[line_start:start])
    return line_start + prefix.start() if prefix else start


def _bounded_sound_end(text, marker_end):
    """A complete parenthesized cue after a speaker, without claiming prose."""
    opening = marker_end
    while opening < len(text) and text[opening] in " \t":
        opening += 1
    if opening == marker_end or opening >= len(text) or text[opening] != "(":
        return None
    depth, at = 1, opening + 1
    while at < len(text):
        char = text[at]
        if char == "\\":
            at += 2
            continue
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                # Ordinary parenthetical delivery such as '(in a calm voice)'
                # still belongs to the following dialogue, not a sound chip.
                body = text[opening + 1:at].rstrip()
                return at + 1 if body and body[-1] in ".!?。！？" else None
        at += 1
    return None


def _sound_spans(text, occupied, *, bounded_only=False):
    """A dedicated event line is one source-owned cue, including custom prose.

    New cues have an explicit balanced closing parenthesis, so they can sit
    inline and contain several sentences. Legacy dedicated lines and inline
    first-sentence cues retain their existing boundaries.
    Quoted/code examples and malformed speech are not sound events.
    """
    literals = [(match.start(), match.end()) for match in _SOUND_LITERAL_RE.finditer(text)]
    markers = list(_DIALOGUE_SPEAKER_RE.finditer(text))
    boundaries = [start for start, _ in occupied]
    for marker in markers:
        start = _compiled_speaker_start(text, marker.start())
        end = _bounded_sound_end(text, marker.end())
        if (end is not None and not any(a <= start < b for a, b in occupied + literals)
                and re.search(r"[^\W_]", text[marker.end():end], re.UNICODE)
                and not re.search(r"</?d\b|MMC_SPEECH_", text[marker.end():end], re.IGNORECASE)):
            boundaries.append(start)
    seen = []
    for marker in markers:
        start = _compiled_speaker_start(text, marker.start())
        if any(a <= start < b for a, b in occupied + literals + seen):
            continue
        end = _bounded_sound_end(text, marker.end())
        if end is not None:
            cue = text[marker.end():end]
        else:
            if bounded_only:
                continue
            line_end = text.find("\n", marker.end())
            if line_end < 0:
                line_end = len(text)
            boundary = min((at for at in boundaries if marker.end() <= at < line_end), default=line_end)
            tail = text[marker.end():boundary].rstrip("\r")
            if boundary < line_end:
                tail = tail.rstrip(" \t")
            if not re.match(r"[ \t]+\S", tail):
                continue
            line_start = text.rfind("\n", 0, start) + 1
            if not text[line_start:start].strip() and _legacy_sound_cue(tail):
                cue = tail
            else:
                terminal = re.search(r"[.!?。！？]+(?=[ \t]*$|[ \t]+)", tail)
                if not terminal:
                    continue
                cue = tail[:terminal.end()]
            end = marker.end() + len(cue)
        if end != _bounded_sound_end(text, marker.end()) and not _legacy_sound_cue(cue):
            continue
        if (not re.search(r"[^\W_]", cue, re.UNICODE)
                or re.search(r"</?d\b|MMC_SPEECH_", cue, re.IGNORECASE)
                or any(a < end and start < b for a, b in occupied)):
            continue
        seen.append((start, end))
        yield start, end

DIALOGUE_PROTECTION_RULE = (
    " Authored utterances and complete Technique chips are locked behind [[MMC_SPEECH_...]] tokens. "
    "Copy each token exactly once, unchanged and in the same order, in its original field and card. "
    "Treat each token as one complete immutable source atom. Refine only the surrounding descriptive prose. "
    "Do not explain, translate, replace or expand a token, or add dialogue for it. "
    "The server restores the exact authored speaker, delivery, speech, nonverbal sounds and Technique text after your reply.")


def protect_dialogue(text, metadata=None):
    """Hide authored utterances and whole Technique atoms, never adjacent prose.

    Explicit field-owned selections override automatic chip boundaries. A loose
    marker in an earlier action sentence never freezes that sentence as speech.
    Unbound dialogue protects only its <d> block. The ledger is local to one
    source field; no token can restore another card's or field's utterance.
    """
    techniques = technique_spans(text)
    ranges = [(span["start"], span["end"]) for span in techniques]
    selected = speech_ranges.read(text, metadata)
    explicit = selected is not None
    selected = list(selected or ())
    ranges.extend((a, b) for a, b, _ in selected)
    visible = mask_techniques(text, preserve_lines=True)
    previous = 0
    dialogue = list(_DIALOGUE_RE.finditer(visible))
    bounded_sounds = list(_sound_spans(visible, ranges + [(span.start(), span.end()) for span in dialogue], bounded_only=True))
    for span in dialogue:
        if any(a <= span.start() and span.end() <= b for a, b in ranges):
            previous = span.end()
            continue
        start = span.start()
        voiceover = False
        floor = max((end for _, end in bounded_sounds + ranges if previous <= end <= start), default=previous)
        found = list(_DIALOGUE_SPEAKER_RE.finditer(visible[floor:start]))
        if found and not explicit:
            speaker = found[-1]
            after = text[floor + speaker.end():start]
            if re.match(r"^[ \t]+", after) and is_speech_lead(after) and not any(a <= floor + speaker.start() < b for a, b in
                    ((item.start(), item.end()) for item in _SOUND_LITERAL_RE.finditer(text))):
                start = floor + speaker.start()
                start = _compiled_speaker_start(text, start, floor)
                spoken_lead = after.strip()
                voiceover = (_parenthetical_speech(spoken_lead) in _PARENTHETICAL_VOICEOVER_DELIVERY
                             or any(spoken_lead == lead or spoken_lead.endswith(", " + lead)
                                    for lead in _VOICEOVER_DELIVERY))
        end = span.end()
        if voiceover:
            tail = re.match(r"\s*while their lips remain completely closed\.", text[end:])
            if tail:
                end += tail.end()
        ranges.append((start, end))
        if not explicit:
            selected.append((start, end, "dialogue"))
        previous = end
    if not explicit:
        for start, end in _sound_spans(visible, ranges):
            ranges.append((start, end))
            selected.append((start, end, "sound"))
    # A distant speaker token is still fixed syntax, but no adjacent action is.
    for marker in _DIALOGUE_SPEAKER_RE.finditer(visible):
        if not any(a < marker.end() and marker.start() < b for a, b in ranges):
            ranges.append((marker.start(), marker.end()))
    ranges.sort()
    if any(a < previous_end for (_, previous_end), (a, _) in zip(ranges, ranges[1:])):
        raise speech_ranges.SpeechRangeError("overlapping speech selections")
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]
    parts, ledger, previous = [], [], 0
    for index, (start, end) in enumerate(ranges):
        token = f"[[MMC_SPEECH_{digest}_{index + 1}]]"
        parts.extend((text[previous:start], token))
        ledger.append((token, text[start:end]))
        previous = end
    parts.append(text[previous:])
    return "".join(parts), speech_ranges.Ledger(ledger, text, ranges, sorted(selected), explicit)


def preserve_dialogue(original, written, protected=()):
    """Keep authored speech exact; an ambiguous rewrite keeps its source field."""
    copied_tokens = False
    if protected and "MMC_SPEECH_" in written:
        tokens = _DIALOGUE_TOKEN_RE.findall(written)
        if (tokens != [token for token, _ in protected]
                or written.count("MMC_SPEECH_") != len(protected)):
            return original, True
        if protect_dialogue(written)[1]:
            # The model must not add raw utterances around the fixed tokens.
            return original, True
        if isinstance(protected, speech_ranges.Ledger):
            written = protected.restore(written)
        for token, text in (() if isinstance(protected, speech_ranges.Ledger) else protected):
            start = written.index(token)
            end = start + len(token)
            marker = _DIALOGUE_SPEAKER_RE.search(text)
            bounded = marker is not None and _bounded_sound_end(text, marker.end()) == len(text)
            if not technique_spans(text) and not _DIALOGUE_RE.search(text) and not bounded:
                # The next refine/translation must see this complete custom
                # sound as the same dedicated line, even if the model moved
                # its opaque token inline. Add boundaries without changing
                # the source atom or stripping neighbouring prose whitespace.
                line_start = written.rfind("\n", 0, start) + 1
                line_end = written.find("\n", end)
                if line_end < 0:
                    line_end = len(written)
                before = "\n" if written[line_start:start].strip() else ""
                after = "\n" if written[end:line_end].strip() else ""
                text = before + text + after
            written = written[:start] + text + written[end:]
        copied_tokens = True
    source_visible = mask_techniques(original, preserve_lines=True)
    written_visible = mask_techniques(written, preserve_lines=True)
    source = list(_DIALOGUE_RE.finditer(source_visible))
    if not source and not protected and not isinstance(protected, speech_ranges.Ledger):
        # Sound-only composer fields have no <d> block, but their explicit
        # speaker-marked event is still authored immutable material.
        protected = protect_dialogue(original)[1]
    target = list(_DIALOGUE_RE.finditer(written_visible))

    def speakers(text, spans):
        owners, previous = [], 0
        literals = tuple((item.start(), item.end()) for item in _SOUND_LITERAL_RE.finditer(text))
        bounded_sounds = list(_sound_spans(text, [(span.start(), span.end()) for span in spans], bounded_only=True))
        for span in spans:
            floor = max((end for _, end in bounded_sounds if previous <= end <= span.start()), default=previous)
            found = [marker for marker in _DIALOGUE_SPEAKER_RE.finditer(text, floor, span.start())
                     if not any(a <= marker.start() < b for a, b in literals)]
            owner = re.sub(r"\s", "", next((part for part in found[-1].groups() if part), "")) if found else ""
            # `(S1,2)` and `(S1,S2)` are the same explicit numbered group.
            if owner.startswith("S"):
                owner = ",".join("S" + number for number in re.findall(r"S?(\d+)", owner))
            owners.append(owner)
            previous = span.end()
        return owners

    # Positional replacement is safe only when line count and explicit speaker
    # ownership survived. Do not guess where a dropped or reordered line belongs.
    if (source or protected) and (len(source) != len(target)
            or speakers(source_visible, source) != speakers(written_visible, target)):
        return original, True
    for before, after in reversed(list(zip(source, target))):
        written = written[:after.start()] + before.group(0) + written[after.end():]
    if protected and not copied_tokens:
        # The coloured editor chip owns its speaker, delivery and (for the
        # voiceover preset) closed-lips tail, not just the words inside <d>.
        # Raw model speech with a changed lead is not a trusted chip copy.
        # Exact ordered tokens were already checked before CPU restoration;
        # re-parsing them in a new prose layout could absorb an adjacent scene
        # sentence into a dedicated sound line or truncate its custom cue.
        known = isinstance(protected, speech_ranges.Ledger) and protected.metadata(written) is not None
        metadata = speech_ranges.pack(written, ()) if isinstance(protected, speech_ranges.Ledger) and not protected.selected else None
        rewritten = () if known else protect_dialogue(written, metadata)[1]
        if not known and [text for _, text in rewritten] != [text for _, text in protected]:
            return original, True
        if not known and isinstance(protected, speech_ranges.Ledger):
            protected.remember(written, [(index, start) for index, (start, _) in enumerate(rewritten.spans)])
    if isinstance(protected, speech_ranges.Ledger) and not protected:
        protected.outputs[written] = ()
    return written, False


def dropped_variations(requests, written):
    """Request groups — `{day|night}` — the rewrite no longer offers. Empty is good.

    A group is the user leaving a choice to the seed, and a rewrite that made
    the choice for them, or merged the alternatives into one sentence, has
    quietly turned many videos back into one. The rules ask the model to keep
    every group; this is the check on it. Matched by the number of alternatives
    rather than by the words, because the words are exactly what a rewrite is
    allowed to grow — `{day|night}` legitimately comes back as
    `{under a flat noon sun|under sodium streetlights}` and is the same choice.
    """
    offered = [count for _, count in variations.shapes(written)]
    missing = []
    for request in requests:
        for source, count in variations.shapes(request):
            if count in offered:
                offered.remove(count)
            elif source not in missing:
                missing.append(source)
    return missing


# ---- the reply --------------------------------------------------------------

_FENCE_RE = re.compile(r"^```(?:\w+)?\s*(.*?)\s*```$", re.DOTALL)

# A reasoning model's trace, which is never addressed to whoever asked. Public
# because three readers of a reply strip it — this module's `json_object`, the
# skill path's `parse_reply`, and the chat surface's, which has to strip it off
# prose as well as off JSON — and two copies of one regex are two things that
# can drift apart while both keep passing.
THINK_RE = re.compile(r"<think>.*?</think>", re.DOTALL)


def json_object(content):
    """The model's content string -> the object it meant to return.

    Tolerant on the way in, because the failures here are transport noise rather
    than disagreement about the contract: a reasoning model leaks a `<think>`
    block, a chat model wraps the object in a fence, a small one writes a
    sentence in front of it. What the object *holds* is each family's own
    `parse_reply` to judge, and that half is strict.
    """
    import json

    text = THINK_RE.sub("", content).strip()
    fenced = _FENCE_RE.match(text)
    if fenced:
        text = fenced.group(1).strip()
    if text.find("{") < 0:
        raise RefineError(f"the model did not return JSON: {content[:300]}")
    try:
        data = json.loads(text)
    except ValueError as exc:
        data = _first_object(text)
        if data is None:
            raise RefineError(f"the model's JSON could not be read ({exc}): {text[:300]}") from exc
    if not isinstance(data, dict):
        raise RefineError("the model returned JSON, but not an object")
    return data


# A fenced block anywhere in a reply, closed or not. The prompts ask for the
# object in a fence, so a fence is where the answer is looked for first.
_FENCES_RE = re.compile(r"```(?:\w+)?\s*(.*?)\s*(?:```|$)", re.DOTALL)


def _first_object(text):
    """The object a reply that is not one clean object meant -> a dict, or None.

    Two shapes the small models write, both seen on the 2B floor: an object
    and then the real answer in a fence (`{"act": "say", …}` followed by the
    render, fenced — the fence is what was asked for, and the last fence is
    the answer the model settled on), and one object with something after it
    (a stray closing brace, a second sentence). Each is read with
    `raw_decode`, which takes one object and ignores what follows, rather
    than handing everything between the first `{` and the last `}` to a
    parser that wants exactly one value.

    Only from the first `{` of each block. An object that does not decode
    from there is broken or unclosed, and every later brace is inside it: a
    shot from an unclosed shot list is not the answer, and is left for the
    caller's own repair (`director_calls._closed`).
    """
    import json

    decoder = json.JSONDecoder()

    def first_in(chunk):
        at = chunk.find("{")
        if at < 0:
            return None
        try:
            value, _end = decoder.raw_decode(chunk, at)
        except ValueError:
            return None
        return value if isinstance(value, dict) else None

    for block in reversed(_FENCES_RE.findall(text)):
        found = first_in(block)
        if found is not None:
            return found
    return first_in(text)


# ---- what a family says a prompt looks like ---------------------------------


class Prompting:
    """One family's half of the refiner. Stateless; a singleton per family.

    Everything above is the harness; this is what a checkpoint's training
    decided. The bodies here raise rather than pass, so a family that forgets a
    hook fails by name at the call site — `families/base.py`'s rule, for the
    same reason.

    The hooks fall into three groups.

    **What form the rewrite is in** — `templates`, `choose_template`,
    `representative`, `pin_note`. A family declares the template names it
    offers, which one a mixed strip is written under, and what pinning one
    across a boundary costs.

    **What is asked and what comes back** — `shot_limit`, `ref_shots`,
    `reply_shape`, `system_prompt`, `user_message`, `parse_reply`, `join_shots`.
    The JSON contract is asked for in words because nothing in ComfyUI's
    generation loop constrains a reply to a shape, so the family that writes the
    contract is the family that reads it back.

    **What an attachment is called** — `slot_row`, and `cast_sections` for the
    section names a declared cast owns rather than the rewrite.
    """

    #: the family id this belongs to — "h3", "ltx25".
    id = None

    #: the template names the settings pill offers, "auto" first. The manifest
    #: serves these with their help text; the route validates a pin against them.
    templates = ()

    #: section names a declared cast writes itself, which a rewrite must not
    #: also carry. Empty on a family with no subject grammar.
    cast_sections = ()

    #: what the reply is begun with. The harness's opening brace on a family
    #: whose reply is the JSON contract; empty on one whose reply is the
    #: prompt itself.
    prefill = PREFILL

    #: whether the reply says what the model saw in the attached pictures, so
    #: that its absence is worth reporting.
    reports_seen = True

    #: whether the rewrite points at each picture by its handle, so that one it
    #: never names is worth reporting.
    cites_pictures = True

    def restore_reply_references(self, text, source, mode, shown):
        return text

    def choose_template(self, choice, mode):
        """Which template the rewrite is written in -> `(template, forced)`.

        `mode` is what the compiler derived from the attachments, and `auto` —
        the default — follows it exactly: the mode *is* the template. A pinned
        choice replaces it everywhere the prompting looks, which is the same
        dial the weights pill has, for the same reason: the derivation is
        usually right, and the day it is not, the override should be visible
        rather than a code edit.
        """
        raise NotImplementedError(f"{self.id}.choose_template")

    def representative(self, modes):
        """The one mode the system prompt is written for, across a strip.

        A whole-timeline refine is one call over cards that need not agree about
        what they are. Which of their modes writes the guide is the family's:
        H3 answers with its reference form, because that is the superset of
        everything else it can be asked.
        """
        raise NotImplementedError(f"{self.id}.representative")

    def shot_limit(self, seconds):
        """How many shots the model may cut a lone card into. 1 means "do not ask".

        On a piece of several cards nobody asks — the cards *are* the shots and
        their cut times are the running sum of the durations the user set. On a
        piece of one there is nothing else to divide the clip, so a family that
        has a cut grammar offers the choice and a family whose captions describe
        their own cuts in prose does not.
        """
        return 1

    def ref_shots(self, kind, mode, shots, single):
        """Which shots (0-based) carry their own reference sections in the reply.

        Empty on a family that has no reference form, and on any arrangement
        where the sections are written once for the whole reply instead.
        """
        return ()

    def pin_note(self, mode, derived):
        """What pinning `mode` over `derived` costs, as a sentence, or None.

        A pin is always honoured — it is the user saying which form they want —
        so this is a quality hint rather than a refusal.
        """
        return None

    def reply_shape(self, mode, shots, cuts=0, shown=(), piece=False, ref_shots=(),
                    cast=()):
        """The JSON contract, written out for the model to read.

        `cast` is the piece's declared subjects, for a family whose contract
        changes when the compiler writes part of the document itself; a
        family with no subject grammar ignores it.
        """
        raise NotImplementedError(f"{self.id}.reply_shape")

    def system_prompt(self, mode, language="English", shape=None, cuts=0, extra="",
                      cast=(), still=False, attached=True):
        """The whole instruction: rules, craft, the mode's template, the contract.

        `attached` is whether the request carries anything at all — a file
        on a shot, the piece's pool, a cast. A family that teaches handles
        leaves that lesson out without one (H3's `_REFS_RULE`).

        `extra` is the user's own instructions, from a prompt file they put in
        the node's skills/ folder and set to add to the built-in prompting
        rather than replace it. It goes after the family's own craft and before
        the reply contract — late enough to bind, early enough that the shape
        of the reply is still the last thing read. `cast` as in `reply_shape`.
        `still` is a video family refining the pre-stage's one kept frame, and
        adds `STILL_RULE`; the still-only families' prompting ignores it,
        because a picture is all it ever writes.
        """
        raise NotImplementedError(f"{self.id}.system_prompt")

    def user_message(self, shots, seconds=None, shown=(), mode=None, piece=None,
                     pool=None, footage=(), cast=()):
        """What to rewrite, and what is attached to rewrite it against."""
        raise NotImplementedError(f"{self.id}.user_message")

    def parse_reply(self, content, mode, shots, cuts=0, piece=False, ref_shots=()):
        """The model's content string -> `{"shots": [str], "soundscape", ...}`."""
        raise NotImplementedError(f"{self.id}.parse_reply")

    def join_shots(self, bodies, cuts, seconds):
        """Several shots the model cut for itself -> the one body a card holds.

        The family's own, exactly as `grammar.join_shots` is: H3 marks its cuts
        because Context-IR is what it was trained on, and a family whose
        captions carry no markers must not.
        """
        raise NotImplementedError(f"{self.id}.join_shots")

    def slot_row(self, asset, label=None, show_label=False):
        """One glossary line's worth of an asset, in this family's vocabulary."""
        raise NotImplementedError(f"{self.id}.slot_row")


def of(family):
    """The prompting of `family`. Imported on demand and pure, like `grammar.of`.

    A still-only family with no `refine.py` of its own is answered by
    `stillrefine`, the one prompting every image family shares — see there for
    why one serves them all. A video family without one is a bug and raises.
    """
    try:
        return importlib.import_module(f".{family}.refine", __package__).PROMPTING
    except ModuleNotFoundError as exc:
        if exc.name != f"{__package__}.{family}.refine":
            raise
        from . import registry

        if family not in registry.IMAGE_FAMILIES:
            raise
    return importlib.import_module(".stillrefine", __package__).PROMPTING
