"""One generation, as a graph — the loop every family renders through.

Both the Creator and the Timeline own their sampler, and neither can be an
ordinary node because of it: a node that samples has to *be* the sampler, and
ComfyUI has no way to say that except by returning a subgraph. So both compile
their blob to payloads and hand them here, and this emits

    loaders -> segment -> sampler subgraph -> Reel -> Save

once per payload, adding each to the reel the save node writes. The Creator
passes one payload and the Timeline passes one per segment; a single-payload
render is the same code with the loop running once, which is why there is no
second implementation of it and must not be. Everything the two nodes disagree
about — how the blob becomes payloads, what the widgets are called — stays in
the nodes; everything a *family* decides — what the loaders are, how the
segment is wired, what a sampler subgraph looks like — comes in as the `family`
argument (`families/base.py` is the contract, `families/h3/render.py` the one
implementation today).

What stays in this loop is what holds for any family: the routing and progress
stamping, the clip branch, the seam wiring, the reel, the save node and the
takes. The reel layer is family-neutral by construction — core's joint AV
latent is a `NestedTensor` and `LTXVConcatAVLatent`'s own description says
"any AV model" — which is why the loop can decode and spill without asking the
family anything beyond `.vae` and `.audio_vae` on its links object.

The chaining is the only part a one-payload render does not exercise: segment N
starting from segment N-1's decoded last frame. It is driven off the compiled
payload rather than off a flag, so a Creator render simply never asks for it.

**The passes are collected on disk, not concatenated in memory.** They used to
be folded pairwise by a join node, which meant N-1 running totals all held alive
by the executor's cache — O(N^2) in the length of the piece, and 81 GB of
intermediates on a ten-pass 768p strip. A reel is a list of parts that copies
nothing, and each part is a file: the decode happens inside the reel node and
`spill.py` writes what comes out of it straight to disk, because a node's output
is kept for the whole execution and a decoded pass is the largest thing in the
render. `mux.py` reads the parts back a frame at a time. Peak memory is one
pass, whatever the strip is.

**Both ends of that chain used to be the user's problem.** The loaders were five
sockets on the node and the video was two outputs somebody had to wire a save
node to, which made a node built to need no wiring need six. The family builds
the loaders here now, and the tail below muxes and saves. Neither node has a
socket left.

**`set_override_display_id` is what puts the finished video back in the node.**
An expanded node's UI result is broadcast against its own id, which is our id
plus a `GraphBuilder` prefix and is on nobody's canvas. Stamping the parent's id
on the save node makes `execution.py` file its `executed` message under the node
the user is actually looking at, so the body can play what it just made without
anything being faked or wired.

The reel, clip, pass and save nodes keep their `MiniMaxH3*` ids whatever family
renders through them: they are ComfyUI registry keys named in saved workflows,
and frozen for it.
"""

import json
from types import SimpleNamespace

from comfy_api.latest import io
from comfy_execution.graph_utils import GraphBuilder

from .. import canvas, card_take_metadata, guide as guides, media, model_loading, outputs, settings

PASS_FRAMES_NODE = "MiniMaxH3PassFrames"
PASS_AUDIO_NODE = "MiniMaxH3PassAudio"
REEL_NODE = "MiniMaxH3Reel"
CLIP_NODE = "MiniMaxH3ClipReel"
CLIP_FRAMES_NODE = "MiniMaxH3ClipFrames"
CLIP_AUDIO_NODE = "MiniMaxH3ClipAudio"
SAVE_NODE = "MiniMaxH3Save"
TAKE_NODE = "ContinuityTake"
CLOWN_SOURCE_NODE = "ContinuityClownSource"
STORYBOARD_NODE = "ContinuityStoryboard"
IMAGE_SAVE_NODE = "MiniMaxH3SaveImage"

# The nodes that write a render's files, each with a `done` output that
# `expanded` exports so the parent is cached only once they have all succeeded.
# A new node that writes a file joins this set and gets a `done` output too.
ENDS = frozenset({SAVE_NODE, TAKE_NODE, IMAGE_SAVE_NODE, "ContinuityHybridPreview",
                  "ContinuityH3JointSave", "ContinuitySeedHunterSave", "ContinuitySeedHunterReady"})


def default_prefix(family):
    """Where `family`'s renders land when the caller names nowhere.

    A folder of its own, because the node writes a file every queue now and
    mixing them into the root of output/ would bury whatever else is in there —
    and a folder *per family*, because the loop is one loop for every family and
    the files it writes should not all be named after the first one. `outputs`
    owns the shape of that tree and what a typed prefix is allowed to be; the
    family owns its name.

    The callers all pass a prefix — they resolve the setting above the graph, so
    an unusable one stops the queue before anything is sampled. This is for the
    ones that do not, which is the tests and a hand-driven `emit`.
    """
    return outputs.default_video(family.id, family.output_stem)


def compile_all(family, payloads, labels):
    """Payloads -> the family's compiled form, failing with the caller's own
    name for each one.

    Done before a single node is emitted so that a request which cannot compile,
    or which routes to a checkpoint nothing is connected to, fails now rather
    than after the first sampler pass has already run.

    A supplied clip compiles to `None`: there is no request in it, no mode and
    no checkpoint, and every caller below reads the absence as "this pass is
    played rather than generated" rather than being handed a hollow compiled
    object that would have to answer questions it has no answer to.
    """
    out = []
    for index, payload in enumerate(payloads):
        where = labels[index] if index < len(labels) else f"Segment {index + 1}"
        # `None` is a payload that was never built — a pass with no face repair
        # in the face-conditioning list — and reads the same way a clip does:
        # there is nothing here to compile.
        if payload is None or "clip" in payload:
            out.append(None)
            continue
        try:
            out.append(family.compile(payload, media.image_size))
        except family.compile_error as exc:
            raise ValueError(f"{where}: {exc}") from exc
    return out


def _refuse_mismatched_parts(payloads, compiled):
    """Refuse a strip whose parts would not come out the same size.

    The save node checks this on the finished reel (`mux.reel_geometry`), which
    is ten minutes of sampling late. Everything it compares is known here: a
    generated pass delivers its refine target where it has one, its re-detail
    size where that is on, and what it sampled otherwise; footage and a held
    take are conformed to the size stamped on the payload. Said now, before a
    node is built, like every other refusal in this loop (#15).
    """
    if len(payloads) < 2:
        return
    sizes = []
    for index, (payload, one) in enumerate(zip(payloads, compiled), start=1):
        if one is None:
            clip = payload.get("clip") or {}
            if not clip.get("width") or not clip.get("height"):
                continue
            sizes.append((index, (int(clip["width"]), int(clip["height"]))))
        elif one.redetail is not None:
            sizes.append((index, (one.redetail.width, one.redetail.height)))
        elif one.refine is not None:
            sizes.append((index, (one.refine.width, one.refine.height)))
        else:
            sizes.append((index, (one.width, one.height)))
    if not sizes:
        return
    first_index, first = sizes[0]
    for index, size in sizes[1:]:
        if size != first:
            raise ValueError(
                f"part {index} would come out {size[0]}x{size[1]} and part "
                f"{first_index} {first[0]}x{first[1]} — the parts of one render "
                f"have to match. Set every card to the same resolution and "
                f"upscale mode, or take the odd one off the strip.")


def is_clip_source(source):
    """Whether a seam is inheriting from supplied footage rather than a pass.

    `decoded` holds one entry per pass in play order, tagged by kind: a
    generated pass leaves `("pass", link, latent)` — the link its reel node
    hands out naming what it spilled to disk, and its sampler latent where a
    later seam may slice a run off it, else None — and a clip leaves
    `("clip", spec, None)`, since there is nothing in the graph for it to
    point at.
    """
    return source[0] == "clip"


def inherited_frames(graph, source, feather):
    """The run of frames a seam takes off the pass in front of it.

    Two roads to the same tensor, and both of them go through a file. A
    generated pass was written to disk the moment it decoded, so the run comes
    back off the spill — see `MiniMaxH3Reel`. A supplied clip was never decoded
    at all, so the run is read out of the clip's own window. Either way what is
    read is the seam's width and not the pass, which is what makes a seam cost
    the same behind a five-second shot and a five-minute one.
    """
    if is_clip_source(source):
        return graph.node(CLIP_FRAMES_NODE,
                          clip_data=json.dumps(source[1], sort_keys=True),
                          count=feather, at="tail").out(0)
    return graph.node(PASS_FRAMES_NODE, source=source[1],
                      **({"count": feather} if feather > 1 else {})).out(0)


def _verify_saved_clip_pins(payload):
    lineage = payload.get("pin_lineage")
    if not lineage:
        return payload
    from ..file_identity import digest_for_file

    checked = dict(payload)
    verified = dict(lineage)
    for side, key in (("left", "starts_clip"), ("right", "ends_clip")):
        pin = lineage.get(side)
        if pin is None:
            continue
        spec = pin["clip"]
        filename = spec["filename"]
        try:
            digest = digest_for_file(media.resolve(filename))
        except (OSError, media.MediaError) as exc:
            raise ValueError(f"{side} clip pin is unavailable: {filename}") from exc
        if spec.get("pin_sha256") not in (None, digest):
            raise ValueError(f"{side} clip pin file changed; choose the source again: {filename}")
        checked[key] = {**spec, "pin_sha256": digest}
        verified[side] = {**pin, "clip": checked[key]}
    return {**checked, "pin_lineage": verified}


def _joint_capture_inputs(graph, family, weights, shot, payload, segment,
                          latent, seed, parent=None):
    from .. import compile as compiler, joint_takes, lora, pika

    payload = pika.without_duplicate_adapter(payload, shot.checkpoint, weights)
    adapters = compiler.active_loras(payload["request"].get("loras"), shot.checkpoint, family.id)
    if any(lora.modality(entry) for entry in adapters):
        return {}
    loras = [(entry["name"], float(entry.get("strength", 1.0))) for entry in adapters]
    try:
        data = joint_takes.capture_data(weights, shot, family.rules.fps,
                                        head=shot.feather if shot.feather > 1 else 0,
                                        tail=shot.guide_head_padding,
                                        loras=loras, seed=seed, blend=parent is not None)
    except OSError:
        return {}  # A cache is optional even while a take is being requested.
    positive = segment.out(1)
    negative = graph.node("ConditioningZeroOut", conditioning=positive).out(0)
    inputs = {"joint_samples": latent, "joint_positive": positive,
              "joint_negative": negative, "joint_data": data}
    if parent is not None:
        inputs["joint_parent"] = parent
    return inputs


def spread_frames(graph, source, count):
    """`count` frames from across a pass — a storyboard's cells for it.

    The same two roads `inherited_frames` reads, at `spread` rather than off
    an end: a generated pass's cells come back off its spill, a supplied clip's
    (a cut-in, or a kept take) out of the clip's own window.
    """
    if is_clip_source(source):
        return graph.node(CLIP_FRAMES_NODE,
                          clip_data=json.dumps(source[1], sort_keys=True),
                          count=count, at="spread").out(0)
    return graph.node(PASS_FRAMES_NODE, source=source[1], count=count,
                      at="spread").out(0)


def storyboard(graph, decoded, cells, width, height):
    """The sheet a segment is shown of the passes before it -> an IMAGE link.

    `cells` is the payload's `storyboard.cells`: `(payload index, count)`
    pairs in play order, allotted by `compile.storyboard_cells`. One reader per
    source and one layout node, at the segment's own canvas.
    """
    inputs = {"width": int(width), "height": int(height)}
    for slot, (where, count) in enumerate(cells, start=1):
        inputs[f"frames_{slot}"] = spread_frames(graph, decoded[where], int(count))
    return graph.node(STORYBOARD_NODE, **inputs).out(0)


def inherited_audio(graph, source, seconds):
    """The stretch of sound a seam takes off the pass in front of it."""
    if is_clip_source(source):
        return graph.node(CLIP_AUDIO_NODE,
                          clip_data=json.dumps(source[1], sort_keys=True),
                          seconds=seconds, at="tail").out(0)
    return graph.node(PASS_AUDIO_NODE, source=source[1], seconds=seconds).out(0)


def join_context_count(source, compiled, feather, fps):
    """A bounded, complete H3 tail of the source as it was delivered.

    A 22-frame tail supplies the two equal-phase measurements the correction
    needs. A shorter source keeps the legal overlap rather than reading outside
    its trimmed window; the correction then reports insufficient evidence.
    """
    wanted = max(22, int(feather))
    if is_clip_source(source):
        available = int(float(source[1].get("duration", 0)) * float(fps) + 1e-7)
    else:
        available = (compiled.frames
                     - (compiled.feather if compiled.feather > 1 else 0)
                     - (compiled.ends_feather if compiled.ends_feather > 1 else 0) - compiled.guide_head_padding)
    return int(feather) if available < wanted else min(73, wanted)


def emit(family, payloads, labels, weights, sampling, acceleration, unique_id,
         filename_prefix=None, cards=None, seeds=None,
         whole_piece=True, run=None, upscaler=None, guide=None, neural=None,
         finish=None, hybrid=None, authored_cards=None, director_plan=False,
         joint_capture=False, seed_hunter=None):
    """-> the graph, which the caller finalizes. Nothing comes back out of it.

    `labels[i]` names payload i in any error raised about it — "Segment 2", or
    "This generation" where there is only one of them. `unique_id` is the calling
    node's, and is stamped on the save node so the finished video is reported
    against the node the user is looking at. `filename_prefix` is where the
    result lands under output/; the callers get it from `outputs.video`, which
    has already refused anything unusable.

    `cards[i]` is the number on the strip of the card payload i renders, and
    `seeds[i]` its own seed or None for the piece's. Together they are also what
    the save node writes the takes from — see `MiniMaxH3Save` — so a piece
    rendered a pass at a time gets one file per pass to keep as well as the
    piece.

    `weights`, `sampling`, `acceleration` and `run` are the family's own shapes
    and pass through this loop unread — `run` is the family's per-queue context
    (H3's is the turbo lead-in), already normalised by the caller. The two
    things the loop does read are the contract's fine print in
    `families/base.py`: `weights.routed(payload)` and the `.vae`/`.audio_vae`
    links on what `emit_loaders` returns.

    `guide` is the piece's ControlNet guide (`creator/guide.Guide`) or None,
    read off the blob by the caller the same way `run` is. It is family-neutral
    on purpose — the drawing, its strength and its schedule window are the same
    three facts whatever renders them — and the loop's only jobs with it are to
    work out which seconds of it each pass is aimed at and to hand that to
    `family.emit_control`, which is where an architecture finally gets a say.

    `upscaler` is the blob's upscale-backend weights, read by the caller the
    same way the family's are and passed through unread unless a compiled
    payload asks for the pass. It belongs to no family — ReDetail re-renders an
    H3 pass through LTX 2.5's files — which is exactly why it arrives beside
    `weights` rather than inside it.

    `finish` is the family's own finishing pass — H3's guide-LoRA pass
    (`families/h3/guidelora.Request`) — or None, read off the blob by the
    caller through `family.finish_request`. It runs over the written passes
    at the size they were written, so it goes after the loop and before
    ReDetail and the refiner: a re-detailed reel is another size, and the
    refiner draws on whatever leaves last.

    `neural` is the piece's DLSS 5 refiner request (`creator/neural.Request`)
    or None, read off the blob by the caller the way `guide` is. Family-neutral
    like the guide: it runs over decoded frames, so it neither knows nor cares
    what sampled them. Off, it emits nothing; on, one node over the finished
    reel after the loop and after ReDetail — see `neuralpass.py` for why the
    end and not the seam.

    `whole_piece` is whether this render covers the strip the user is looking
    at. Everything below that used to ask "is there only one payload" is really
    asking "is this render the whole piece, made in one go", and those were the
    same question until a card could be held back. They stopped being it the
    moment they could: a card shot by itself out of six is one payload and is
    emphatically not a lone generation. True where nobody says otherwise, which
    is what this assumed before holding existed.
    """
    # All three of these raise, and all three are cheap: a run the family
    # cannot make, a request that cannot compile, or weights that were never
    # picked should say so before anything is queued rather than after the
    # first segment has sampled.
    model_loading.mark_execution_started()
    family.preflight(sampling, acceleration, weights)
    # Before compiling, and before the payloads become segment cache keys: a
    # standing route is the same statement the per-request pin makes, said once
    # for every generation instead of once per generation.
    payloads = [weights.routed(payload) for payload in payloads]
    # Which segment each payload is, for the stage's "now rendering segment N"
    # chip — the segment node announces it when it executes. Not on a piece
    # generated in one go: there is one thing happening and no position within
    # it worth reporting, which is as true of a one-pass render over twelve
    # cards as it is of a lone generation.
    #
    # A card shot by itself is the case this had wrong. It is one payload and it
    # is not the piece, so it does say which card it is — and because the stamp
    # is the card's own number, its payload then serialises identically whether
    # it was shot alone or with the whole strip. Gated on `len(payloads)`, as it
    # was, shooting one card missed the cache the full render had just filled.
    #
    # The index alone, never the total: a payload's index is stable when a
    # segment is appended, so earlier segments keep their cache keys, where a
    # total would invalidate the whole strip for adding one shot at the end.
    if len(payloads) > 1 or not whole_piece:
        # The card's number on the strip, not its position in the render: a
        # piece shot a pass at a time renders fewer passes than it has cards,
        # and "rendering segment 2" has to name the card the user can go and
        # open. Without `cards` the two are the same thing, which is what they
        # have always been.
        numbers = cards or range(1, len(payloads) + 1)
        payloads = [{**payload, "progress": {"index": int(number)}}
                    for payload, number in zip(payloads, numbers)]
    compiled = compile_all(family, payloads, labels)
    _refuse_mismatched_parts(payloads, compiled)
    if seed_hunter is not None:
        if family.id != "h3" or sum(shot is not None for shot in compiled) != 1:
            raise ValueError("A Seed Hunter graph must target exactly one H3 generation.")
        if hybrid is not None:
            raise ValueError("Close Hybrid Windows before running Seed Hunter.")
        if weights.backend == "raylight" and seed_hunter["stage"] == "final":
            raise ValueError("H3 latent finalization requires the local H3 sampler.")
    if director_plan and (not hybrid or hybrid.get("mode") != "director"):
        raise ValueError("Window Director is unavailable for this timeline.")
    if hybrid is not None and any(payload.get("pin_lineage") for payload in payloads):
        raise ValueError("Saved clip pins use a chained render; close Hybrid Windows or Window Director first.")
    windows = None
    if hybrid is not None:
        from .. import hybrid_windows

        if family.id == "h3":
            routed = hybrid_windows.common_route(payloads, compiled)
            if routed is not payloads:
                payloads = routed
                compiled = compile_all(family, payloads, labels)
        first_seed = seeds[0] if seeds else None
        windows = hybrid_windows.inspect(
            hybrid, family, payloads, compiled, weights, sampling, acceleration, run,
            guide=guide, neural=neural, finish=finish, authored_cards=authored_cards,
            director_plan=director_plan, cards=cards, seed=first_seed)
        if director_plan:
            family.check(weights, family.routes(compiled, labels), face=False)
            return windows
        if windows.get("timeline") is not None:
            where = family.routes(compiled, labels)
            family.check(weights, where, face=False)
            return _emit_hybrid_timeline(
                family, payloads, compiled, weights, sampling, acceleration, run, windows,
                where, first_seed, unique_id, filename_prefix, whole_piece)
    default_handoff = settings.seam_handoff()
    from .. import keystone_plan

    geiru = keystone_plan.inspect(family, payloads, compiled, weights,
                                  default_handoff=default_handoff, acceleration=acceleration,
                                  guide=guide)
    if geiru:
        # Only the resolved graft changes a segment's execution/cache input.
        payloads = [{key: value for key, value in payload.items()
                     if key != "geiru_keystone"} for payload in payloads]
    # Entirely opt-in: no model-file probes, latent snapshots or new graph
    # nodes on the existing four roads (or on another model family).
    clown_receivers = [one for one in compiled if one is not None and
                       one.continues and family.id == "h3" and
                       (getattr(one, "seam_handoff", None) or default_handoff) == "clown"]
    clown_active = bool(clown_receivers)
    if clown_active:
        from .. import raylight

        # These combinations cannot honour the extended denoiser layout.
        # Refuse while expanding, before even an earlier card can be sampled.
        if raylight.enabled(weights):
            raise ValueError("Clown seams require local H3 sampling; disable Raylight for this render.")
        if guide is not None and any(one.guide is not None for one in clown_receivers):
            raise ValueError("Clown seams do not support a ControlNet guide on the same card; disable one of them.")
    # The screens' trackers are reference pictures like any other, read off
    # input/ by the segment node — so they are drawn onto disk here, before a
    # node that reads them exists. Keyed by what decides their pixels, so this
    # is a file check on every render after the first.
    screening = {index: one.screens for index, one in enumerate(compiled)
                 if one is not None and one.screens}
    where = family.routes(compiled, labels)
    if finish is not None:
        # The finishing pass may sample on a checkpoint no card routes to.
        where = family.finish_routes(where, finish)

    # Whether each pass writes its own take the moment it exists, off the reel
    # node's pass output. Yes on any strip of more than one part — a take
    # written from the tail only exists if every pass after it succeeded, which
    # is exactly when takes matter least. Not for a lone pass, whose take is
    # the piece's own file (see `MiniMaxH3Save._takes`), and not under
    # ReDetail, which rebuilds the reel at another size after the loop — there
    # the save node keeps writing the takes from the reel it actually saved.
    # The same for every pass that rewrites the reel after the loop, the screen
    # pass among them: a take written before it would still show the tracker.
    redetailing = any(one is not None and one.redetail for one in compiled)
    refining = bool(neural)
    finishing = finish is not None and family.finishes
    per_pass_takes = (bool(cards) and len(payloads) > 1
                      and not redetailing and not refining and not finishing
                      and not screening)
    if not per_pass_takes and any(payload.get("pin_lineage") for payload in payloads):
        raise ValueError("Saved clip pins need individual takes; turn off finishing, ReDetail, DLSS or screen processing for this render.")
    payloads = [_verify_saved_clip_pins(payload) for payload in payloads]
    if screening:
        from ..screens import tracker as screen_tracker

        for screens in screening.values():
            screen_tracker.ensure_all(screens)
    joint_capture = bool(joint_capture and family.id == "h3" and hybrid is None
                         and not (redetailing or refining or finishing or screening or director_plan)
                         and (per_pass_takes or len(payloads) == 1))

    # The face pass's conditioning is a second compile of the same segment at
    # the crop canvas, and dropping the keyframes can land it on the other
    # checkpoint — so it is compiled here, before the loaders are built, and its
    # route joins the set they are built from. `None` wherever a pass is not
    # having its face repaired, so the list indexes alongside `compiled`.
    face_payloads = [family.face_payload(payloads[index], one.face)
                     if one and one.face else None
                     for index, one in enumerate(compiled)]
    face_compiled = compile_all(family, face_payloads, labels) if any(face_payloads) \
        else [None] * len(payloads)
    where = {**family.routes(face_compiled, labels), **where}
    family.check(weights, where, face=any(face_payloads))

    # This card's own seed where it has one, the node's everywhere else. Held as
    # a lookup rather than folded into the payloads: the payload is the segment
    # node's cache key and the seed is not one of its inputs — it goes to the
    # sampler — so putting it there would re-encode every conditioning for a
    # re-roll that changes no conditioning at all.
    def seed_for(index):
        seed = (seeds or [None] * len(payloads))[index]
        return sampling.seed if seed is None else int(seed)

    graph = GraphBuilder()
    links = family.emit_loaders(graph, weights, set(where))
    reel = None             # the reel link holding every pass emitted so far
    decoded = []            # every payload as (kind, what to read it back from,
                            # its sampler latent or None), in order — a seam
                            # defaults to the previous one but may name any
                            # earlier one via `continue_from`
    clown_sources = {}

    def clown_data(at, receiver):
        from .. import take_latents

        data = take_latents.signature(weights, receiver.checkpoint,
                                      receiver.width, receiver.height)
        previous = compiled[at]
        if previous is not None:
            data["head_trim"] = previous.feather if previous.feather > 1 else 0
        return data

    def clown_source(at, receiver):
        """One reader per source/canvas/model, shared by baseline and context.

        A generated sampler output is exact only when its model/canvas still
        match the receiver and its delivered tail was not repaired. Otherwise
        the same source's delivered pixels are reconstructed; another card is
        never silently substituted for an explicit baseline.
        """
        data = clown_data(at, receiver)
        key = (at, json.dumps(data, sort_keys=True))
        if key not in clown_sources:
            previous = compiled[at]
            source = decoded[at]
            inputs = {"vae": links.vae, "source_data": key[1]}
            if is_clip_source(source):
                inputs["clip_data"] = json.dumps(source[1], sort_keys=True)
            else:
                inputs["source"] = source[1]
                same_model = previous is not None and \
                    weights.get(previous.checkpoint) == weights.get(receiver.checkpoint)
                if source[2] is not None and same_model and not previous.refine:
                    inputs["samples"] = source[2]
            clown_sources[key] = graph.node(CLOWN_SOURCE_NODE, **inputs)
        return clown_sources[key]

    def clown_baseline_index(receiver, index, fallback):
        explicit = getattr(receiver, "seam_clown_source", None)
        if explicit is not None:
            if not 0 <= int(explicit) < index:
                raise ValueError("Clown baseline must name an earlier generation")
            return int(explicit)
        for at in range(index):
            earlier = compiled[at]
            clip = payloads[at].get("clip") or {}
            size = (clip.get("width"), clip.get("height")) if earlier is None else \
                (earlier.refine.width, earlier.refine.height) if earlier.refine else \
                (earlier.width, earlier.height)
            if size == (receiver.width, receiver.height):
                return at
        # A two-pass strip may have no delivered pass at the receiver's
        # smaller first-pass canvas. Reconstruct the earliest source at that
        # canvas, keeping a stable baseline instead of following the drift of
        # whichever card happened to precede this one.
        return 0 if index else fallback

    audio_handoffs = {}     # original AV links, independent of the picture road
    joint_parents = {}
    single_joint = None
    anchor = None           # the first generated pass's latent, the tone every
                            # levelled seam is pulled back to

    for index, one in enumerate(compiled):
        if one is None:
            # Supplied footage. It joins the reel as a file and is never
            # decoded into it — see `MiniMaxH3ClipReel`. What a later seam
            # needs out of it is decoded then, from the clip's own window, and
            # is bounded by the seam's width rather than by the clip's length.
            spec = payloads[index]["clip"]
            if seed_hunter is not None:
                # Held footage can supply a seam or storyboard, but a candidate
                # never assembles neighboring cards into its exported movie.
                decoded.append(("clip", spec, None))
                continue
            clip_inputs = {"clip_data": json.dumps(spec, sort_keys=True)}
            if reel is not None:
                clip_inputs["reel"] = reel
            if spec.get("sound") or spec.get("mix"):
                clip_inputs["audio_vae"] = links.audio_vae
            reel = graph.node(CLIP_NODE, **clip_inputs).out(0)
            decoded.append(("clip", spec, None))
            continue

        handing = getattr(one, "seam_handoff", None) or default_handoff

        # The seams, wired here because they are the loop's own bookkeeping —
        # which pass a segment inherits from is a fact about the strip, not
        # about the family. The links land on the segment node in this order,
        # so a graph without a seam keeps the inputs it always had.
        source_index = payloads[index].get("continue_from", index - 1)
        source = decoded[source_index] if index else (None, None, None)
        if starts_clip := payloads[index].get("starts_clip"):
            source = ("clip", starts_clip, None)
        seams = {}
        delivered_frames, delivered_count = None, 0
        if one.continues:
            # Only the tail, not the whole batch: the source segment's images
            # are a video and what this one inherits is its last moment — or,
            # feathered, its last few. Inserted here rather than after every
            # segment, so a render of hard cuts has no dead nodes in it and a
            # Creator render has none at all. The count rides only on feathered
            # seams, so a classic seam's node inputs stay byte-identical.
            #
            # A restored seam reads the run at a length the family's video VAE
            # encodes standalone — a single-frame seam widens to the grid's
            # first member, and the segment node keeps only the last `feather`
            # of whatever it is handed — and re-draws it before the segment
            # sees it. Not off a clip: supplied footage has lost nothing. See
            # `Compiled.seam_restore`.
            restoring = bool(one.seam_restore) and family.restores_seams \
                and not is_clip_source(source)
            width = max(one.feather, family.rules.frame_offset) if restoring \
                else one.feather
            frames = inherited_frames(graph, source, width)
            delivered_frames, delivered_count = frames, width
            # The run's latent, beside its frames, on a blended seam whose
            # source has one to give (`handoff` below): the segment slices the
            # run off it rather than re-encoding the decode. A restored seam
            # hands over the restore's own latent, since that is the run the
            # segment continues from. Never on a classic seam — a single frame
            # is not a latent step — so those keep the inputs they had.
            handoff = source[2] if one.feather > 1 and handing != "frames" else None
            if restoring:
                frames, handoff = family.emit_seam_restore(
                    graph, links, frames, payloads[source_index],
                    compiled[source_index], one.seam_restore, weights, sampling,
                    acceleration, seed_for(index))
                # ...but not on the frames road: that road is the decoded tail
                # encoded again, and a restored seam is no exception to it.
                handoff = handoff if one.feather > 1 and handing != "frames" else None
            seams["prev_image"] = frames
            if handing == "clown":
                # Clown uses the existing, actually held prefix and a stable
                # separate baseline. A retained take has no in-memory sample,
                # so its checked sidecar (or bounded VAE reconstruction) is
                # resolved here, rather than disabling the road across queues.
                payloads[index]["seam_road"] = "clown"
                baseline_index = clown_baseline_index(one, index, source_index)
                seams["anchor_latent"] = clown_source(baseline_index, one).out(0)
                if one.feather > 1 and (handoff is None or (compiled[source_index] is not None and
                        (compiled[source_index].refine or
                         weights.get(compiled[source_index].checkpoint) != weights.get(one.checkpoint)))):
                    handoff = clown_source(source_index, one).out(1)
            if handoff is not None:
                seams["prev_latent"] = handoff
                # Masked: the segment writes the run into its own latent
                # instead of pinning it as guides. Said in the payload rather
                # than read off the settings file by the node, so the road is
                # part of what the node caches on; only on this road, so the
                # others' payloads stay byte-identical to what they were.
                if handing == "masked":
                    payloads[index]["seam_road"] = "masked"
                # Levelled: the first pass's latent rides along as the anchor,
                # and the segment pulls the slice back to its statistics before
                # pinning (`encode._level`). Not on the seam off the first pass
                # itself, where the anchor is the source and the levelling is
                # the identity.
                if handing == "levelled" and anchor is not None and anchor is not source[2]:
                    seams["anchor_latent"] = anchor
            hold = geiru.get(index)
            if hold and hold["status"] == "ready" and handoff is not None:
                root_latent = decoded[hold["baseline"]][2]
                if root_latent is not None:
                    payloads[index]["keystone"] = {
                        "capstone": hold["capstone"],
                        "lock": 4, "noise": 1.0,
                        "attention": 20.0 if hold["attention"] else 1.0,
                    }
                    seams["keystone_latent"] = root_latent
        if one.continues_audio:
            # `one.audio_tail_s` rather than the timeline's setting directly:
            # compile resolves the default overlap or its separate audio
            # window, and this is where that decision reaches the graph.
            audio_index = payloads[index].get("continue_audio_from", source_index)
            audio_source = source if audio_index == source_index else decoded[audio_index]
            seams["prev_audio"] = inherited_audio(graph, audio_source, one.audio_tail_s)
            if one.seam_audio_handoff == "latent" and audio_index in audio_handoffs:
                seams["prev_audio_latent"] = audio_handoffs[audio_index]
        if one.storyboard:
            # The sheet of earlier passes this segment is shown, read off the
            # same `decoded` the seams read — so it, too, is of the passes as
            # delivered, face pass included. Wired beside the seams because it
            # is the same kind of fact: what crosses into this segment from the
            # strip before it. It rides on the refine's segment node as well,
            # through `seams`, because the second pass re-encodes the same
            # references at the target canvas.
            seams["storyboard_image"] = storyboard(
                graph, decoded, payloads[index]["storyboard"]["cells"],
                one.width, one.height)
        if one.ends_on or one.ends_on_audio:
            # The seam running the other way: the pass after this one is
            # supplied footage, and this generation ends on its opening rather
            # than cutting to it. Always the pass immediately after — what a
            # generation can end on is decided while it is sampled, so there is
            # no reaching further forward the way a seam reaches back.
            ahead = payloads[index].get("ends_clip")
            if ahead is None:
                ahead = payloads[index + 1]["clip"]
            if one.ends_on:
                seams["next_image"] = graph.node(
                    CLIP_FRAMES_NODE, clip_data=json.dumps(ahead, sort_keys=True),
                    count=one.ends_feather, at="head").out(0)
            if one.ends_on_audio:
                seams["next_audio"] = graph.node(
                    CLIP_AUDIO_NODE, clip_data=json.dumps(ahead, sort_keys=True),
                    seconds=one.ends_tail_s, at="head").out(0)

        # The guide comes off the payload before the segment node sees it: it
        # reaches the model through a branch bolted on after that node, so
        # leaving it in `segment_data` would re-encode the prompt every time a
        # trim handle moved. See `guide.without`. Family-neutral, and done here
        # rather than in each family's `_segment_inputs` for the same reason the
        # seams are wired here — it is a fact about how a guide travels, not
        # about how an architecture reads one.
        timing_boundary = set(graph.nodes)
        segment = family.emit_segment(graph, links, guides.without(payloads[index]),
                                      one, weights, sampling, seams, run)
        # The guide, applied. Two things have to be true and they are two
        # different people's decisions: this shot has a drawing attached
        # (`one.guide`, an ordinary asset the picker put there), and the switch
        # that loads the branch is thrown (`guide`, the piece's). Either alone
        # emits nothing — a clip on a card with the switch off is a file the
        # render ignores, and a switch thrown over a strip with no drawing on it
        # has nothing to aim at and must not load six gigabytes to discover so.
        #
        # After the segment and before the sampler, because what a ControlNet
        # changes is what the sampler is handed — and through the family,
        # because *which* socket it changes is the architecture's answer and not
        # the loop's.
        if guide is not None and one.guide is not None:
            segment = family.emit_control(graph, links, segment, one, weights,
                                          guide)
        quality_context = audio_handoffs.get(source_index)
        quality_seams = seams
        if one.seam_join_match and one.continues and quality_context is None:
            # This donor has only its delivered pixels. Measure the correctly
            # trimmed window independently from the sampler's handoff.
            count = join_context_count(source, compiled[source_index], one.feather, family.rules.fps)
            quality_seams = {**seams, "join_context_image": delivered_frames if delivered_count == count
                             else inherited_frames(graph, source, count)}
        if seed_hunter is not None:
            from .. import seed_hunter_graph
            return seed_hunter_graph.emit_candidate(
                graph, seed_hunter, family, links, segment, payloads[index], one,
                weights, sampling, acceleration, seams, run, int(cards[index]), unique_id,
                quality_seams=quality_seams, guide=guide, face_payload=face_payloads[index],
                face_shot=face_compiled[index])
        latent = family.emit_sampler(graph, links, segment, payloads[index], one,
                                     sampling, acceleration, weights,
                                     seed_for(index), run,
                                     **({"hybrid": windows} if windows and
                                        windows["status"] == "ready" else {}))
        if one.refine:
            latent = family.emit_refine(graph, links, segment, payloads[index],
                                        one, weights, seams, latent, sampling,
                                        acceleration, seed_for(index), run)

        latent = family.emit_seam_quality(
            graph, links, one, quality_seams, quality_context, latent,
            int(cards[index]) if cards else index + 1, unique_id)

        # Decoded, trimmed, written to disk and added to the reel, all in the
        # one node. The decode is not a node of its own because a node's output
        # is kept for the whole execution, and a decoded pass is the largest
        # thing in the render — see `MiniMaxH3Reel`. What travels the wire from
        # here is a path and a frame count.
        #
        # The trim is the runs this pass shares with its neighbours: the one it
        # inherited at its head, the clip's opening it runs into at its tail.
        # Both are re-generated here and would otherwise play twice. It is also
        # what later seams inherit from — their tail is identical either way,
        # and this is the pass as delivered.
        native_overlap = {}
        if (per_pass_takes and family.id == "h3" and one.continues and one.feather > 1
                and not restoring and not (one.refine or one.face or one.motion_fix)
                and payloads[index].get("seam_road") in ("masked", "clown")
                and source[0] == "pass" and source[2] is not None
                and seams.get("prev_latent") is source[2]):
            native_overlap = {"overlap_source": source[1], "overlap_latent": source[2]}
        tail_trim = (one.ends_feather if one.ends_feather > 1 else 0) + one.guide_head_padding
        written = graph.node(
            REEL_NODE, samples=latent, vae=links.vae, audio_vae=links.audio_vae,
            # The family's rate, for the same reason the save node is given it:
            # the frame counts were snapped to it, so the seam trim's sample
            # arithmetic and the spill's stamp are both wrong at any other.
            fps=float(family.rules.fps),
            **({"head": one.feather} if one.feather > 1 else {}),
            **({"tail": tail_trim} if tail_trim else {}),
            **({"reel": reel} if reel is not None else {}), **native_overlap)
        source = written

        if one.motion_fix and family.fixes_motion:
            # The motion fix, on the pass as delivered, and before the face
            # pass: it re-draws whole frames, and a face repaired first would
            # be re-drawn again over. Here rather than at the end of the render
            # for the reason the face pass is: what the next seam inherits is
            # `decoded[]`. `head` is the trim the reel took, so the node can
            # line the latent's clock up with the frames on disk.
            source = family.emit_motion_fix(
                graph, links, payloads[index], one, written, latent,
                one.feather if one.feather > 1 else 0, weights, sampling,
                acceleration, seed_for(index))

        if one.face:
            # The face pass, on the pass as delivered: it reads the frames back
            # off the spill, re-draws the face at a canvas where it is large,
            # and writes a replacement. It goes *here*, after the pass is
            # written and before the next segment is emitted, because what the
            # next seam inherits is `decoded[]` — put at the end of the render
            # instead, every seam would have continued from a face this pass
            # then went on to repair.
            source = family.emit_face(graph, links, face_payloads[index],
                                      face_compiled[index], one.face, source,
                                      weights, sampling, acceleration,
                                      seed_for(index))

        model_loading.track_card(graph, int(cards[index]) if cards else index + 1,
                                 source.out(1), timing_boundary,
                                 {"motion_fix": bool(one.motion_fix and family.fixes_motion),
                                  "face": bool(one.face)},
                                 not (redetailing or refining or finishing or screening))
        reel = source.out(0)
        # What a later blended seam may slice its run off. Only while the
        # sampler's latent still *is* the delivered pass: a face pass or a
        # motion fix rewrote the frames, and a tail blend trimmed the frames
        # the latent ends on. Keep availability independent of this card's own
        # incoming road: the next receiver may choose another road, or name
        # this card explicitly. Frames receivers simply do not wire the link.
        handoff = latent if (family.hands_latents and not one.face
                             and not (one.motion_fix and family.fixes_motion)
                             and not tail_trim) else None
        if (family.hands_latents and not one.face
                and not (one.motion_fix and family.fixes_motion)
                and not tail_trim):
            audio_handoffs[index] = latent
        decoded.append(("pass", source.out(1), handoff))
        if anchor is None and handoff is not None:
            anchor = handoff

        joint_inputs = {}
        if (joint_capture and not (one.refine or one.face or one.motion_fix or one.seam_join_match
                                  or one.ends_on or one.ends_on_audio or payloads[index].get("pin_lineage")
                                  or payloads[index].get("keystone") or handing == "clown"
                                  or (guide is not None and one.guide is not None))):
            exact_join = (source_index == index - 1 and one.feather > 1
                          and payloads[index].get("seam_road") == "masked"
                          and "prev_audio_latent" in seams)
            parent = joint_parents.get(source_index) if exact_join else None
            joint_inputs = _joint_capture_inputs(graph, family, weights, one, payloads[index],
                                                 segment, latent, seed_for(index), parent)
            if joint_inputs:
                joint_parents[index] = source.out(1)
                if not per_pass_takes:
                    single_joint = joint_inputs

        if per_pass_takes:
            # The pass's own file, written now rather than by the save node at
            # the end — see `ContinuityTake`. Stamped with the caller's id so
            # its report lands on the stage the way the save node's does.
            take_inputs = joint_inputs
            if clown_active and handoff is not None and not one.refine:
                # The first baseline is saved too, even when that first card
                # has no incoming seam. Refined/repaired/tail-trimmed passes
                # use their delivered pixels in a future queue instead.
                data = clown_data(index, one)
                data["fps"] = float(family.rules.fps)
                take_inputs.update(take_samples=handoff,
                                   take_latent_data=json.dumps(data, sort_keys=True))
            if lineage := payloads[index].get("pin_lineage"):
                take_inputs["pin_lineage"] = json.dumps(lineage, sort_keys=True)
            if prompt := card_take_metadata.readable_prompt(payloads[index], one, family.id):
                take_inputs["model_prompt"] = prompt
            take = graph.node(TAKE_NODE, source=source.out(1),
                              fps=float(family.rules.fps),
                              filename_prefix=filename_prefix,
                              crf=settings.video_crf(),
                              card=int(cards[index]), seed=seed_for(index), **take_inputs)
            take.set_override_display_id(unique_id)

    # The re-detail pass, on the finished reel. After the loop and not inside it,
    # which is the opposite of where the face pass goes and for the same reason
    # the face pass goes where it does: what comes back is a *different size*,
    # and a seam that inherited it would hand the next segment a guide at twice
    # the canvas it is about to sample at. Every part is re-rendered or none is —
    # the muxer holds a reel's parts to one geometry, and `timeline_payloads`
    # has already refused a strip carrying footage this cannot re-render.
    # The family's finishing pass, over the written reel. Before ReDetail and
    # the refiner: it keeps the size the passes were written at, and what it
    # hands on is what those two should work from. See `emit_finish`.
    if finishing:
        # The render's own seed, not the first card's: a card's seed is the
        # handle on that card's generation, and the finishing pass is over the
        # whole reel — so a pinned card keeps its take cached while the pass
        # can still be re-rolled from the node.
        reel = family.emit_finish(graph, links, weights, sampling, acceleration,
                                  compiled, reel, finish, run, sampling.seed)

    if redetailing:
        from .. import redetailpass

        reel = redetailpass.emit(graph, family, links, upscaler, compiled, reel,
                                 seed_for(0))

    # The DLSS 5 refiner, over the finished reel — after ReDetail, so it draws
    # its material onto the frames at the size they leave at. One node for the
    # whole reel, history carried across the parts in play order. Off is
    # nothing: a piece that never asked emits the graph it always did.
    if refining:
        from .. import neuralpass

        reel = neuralpass.emit(graph, reel, neural, seed_for(0))

    # The screens, last of all — after ReDetail and the refiner, which would
    # both re-draw text that is meant to be the source file's own, and at the
    # size the reel leaves at. See `screens/node.py`. Nothing is emitted for a
    # piece with no screens on it.
    if screening:
        from ..screens import node as screen_node

        # The debug switch keeps what the pass started from and what it saw,
        # beside the finished file (`settings.screen_debug`). Neither save is
        # stamped with the node's id, so the stage keeps showing the finished
        # render and not whichever of the three wrote last.
        debug = settings.screen_debug()
        screened = screen_node.emit(graph, reel, screening, seed_for(0), unique_id,
                                    debug=debug)
        if debug:
            for suffix, source in (("raw", reel), ("screens", screened.out(1))):
                graph.node(SAVE_NODE, reel=source, fps=float(family.rules.fps),
                           filename_prefix=f"{filename_prefix}-{suffix}",
                           crf=settings.video_crf(), takes="")
        reel = screened.out(0)

    # What the save node needs to keep each pass as a take: which card it is
    # and what seed it ran on. Only where the passes did not write their own
    # (`per_pass_takes` above): the lone generation, whose take is the piece's
    # own file — the save node reports it rather than encoding the same frames
    # twice — and a ReDetail render, whose takes have to come off the rebuilt
    # reel. See `MiniMaxH3Save._takes`.
    if windows and windows.get("director", {}).get("action", "blend") != "blend":
        preview = graph.node("ContinuityHybridPreview", reel=reel, fps=float(family.rules.fps))
        preview.set_override_display_id(unique_id)
        return graph
    takes = _take_plan(cards, [seed_for(index) for index in range(len(payloads))],
                       payloads, compiled, family.id) if cards and not per_pass_takes else ""
    emit_tail(graph, reel, unique_id, filename_prefix, takes,
              fps=float(family.rules.fps), joint_inputs=single_joint, whole_piece=whole_piece)
    return graph


def _emit_hybrid_timeline(family, payloads, compiled, weights, sampling, acceleration,
                          run, plan, where, seed, unique_id, filename_prefix, whole_piece):
    from .. import hybrid_conditioning

    timeline = plan["timeline"]
    graph = GraphBuilder()
    links = family.emit_loaders(graph, weights, set(where))
    fps = float(family.rules.fps)
    ready = [{key: value for key, value in payload.items()
              if key not in ("sound", "progress")} for payload in payloads]
    encoded = [
        family.emit_segment(graph, links, card_payload, shot, weights, sampling, {}, run)
        for card_payload, shot in zip(ready, compiled)]
    shot = compiled[0]
    joint = hybrid_conditioning.emit(
        graph, encoded, payloads, timeline.aligned_frames, fps, links.audio_vae,
        cards=timeline.cards, width=shot.width, height=shot.height)
    segment = SimpleNamespace(out=[encoded[0].out(0), joint.out(0), joint.out(1),
                                   encoded[0].out(3)].__getitem__)
    seed = sampling.seed if seed is None else int(seed)
    latent = family.emit_sampler(graph, links, segment, ready[0], shot, sampling,
                                 acceleration, weights, seed, run, hybrid=plan)
    frames = [entry["end_frame"] - entry["start_frame"] for entry in plan["card_ranges"]]
    preview = plan.get("director", {}).get("action", "blend") != "blend"
    reel = graph.node(REEL_NODE, samples=latent, vae=links.vae, audio_vae=links.audio_vae,
                      fps=fps, **({"preview_frames": sum(frames)} if preview
                                  else {"card_frames": json.dumps(frames)})).out(0)
    if preview:
        graph.node("ContinuityHybridPreview", reel=reel, fps=fps).set_override_display_id(unique_id)
    else:
        cards = [entry["card"] for entry in plan["card_ranges"]]
        takes = _take_plan(cards, [seed] * len(cards), ready, compiled, family.id)
        emit_tail(graph, reel, unique_id, filename_prefix, takes, fps, whole_piece=whole_piece)
    return graph


def _take_plan(cards, seeds, payloads, compiled, family):
    plan = {"cards": list(cards), "seeds": seeds}
    prompts = [card_take_metadata.readable_prompt(payload, shot, family)
               for payload, shot in zip(payloads, compiled)]
    if any(prompts):
        plan["prompts"] = prompts
    return json.dumps(plan, sort_keys=True)


def emit_tail(graph, reel, unique_id, filename_prefix, takes, fps, joint_inputs=None, whole_piece=True):
    """Write the reel to a file, and report it against `unique_id`.

    An AV family generates picture and sound together and they should leave
    together, which used to mean wiring both outputs into somebody else's save
    node and getting the frame rate wrong. The rate is the one the frame counts
    were snapped to and so is the family's, not this module's — required rather
    than defaulted, because there is no rate this module could pick that is not
    some other family's.

    `MiniMaxH3Save` rather than core's `CreateVideo` + `SaveVideo`: `SaveVideo`'s
    `codec` is a `DynamicCombo`, whose value is assembled from the frontend's
    dynamic schema rather than being the plain string it looks like, and a
    built graph has no frontend to assemble it. Ours takes the reel and writes
    it part by part.

    The display-id stamp is the whole reason the node can show its own result —
    see the module docstring.

    The quality target is read here, once, and travels into the graph as an
    ordinary input. That is what makes it take effect on a re-queue: an output
    node with unchanged inputs is a cache hit, so a save node that read the
    setting itself would keep writing yesterday's quality until something else
    about the render changed.

    `takes` is what the strip needs back to keep a pass: the card each part
    belongs to and the seed it ran on. Passed as a plain input rather than read
    off the reel, because the reel knows nothing about cards — and passed as an
    input for the same reason the quality target is one, so that keeping a take
    and re-queueing writes the files again instead of hitting the cache.
    """
    save = graph.node(SAVE_NODE, reel=reel,
                      fps=float(fps), filename_prefix=filename_prefix,
                      crf=settings.video_crf(), takes=takes, whole_piece=whole_piece, **(joint_inputs or {}))
    save.set_override_display_id(unique_id)
    return save


def expanded(graph):
    """-> the node return for a finished graph, exporting every file it writes.

    Neither the Creator nor the PreStage has an output socket, and they used to
    export nothing from their expansion. That let a failed render cache as a
    finished one (#97). `execution.py` makes the parent wait only on the links
    the expansion exports, so a parent with none resolves straight after it
    expands, before anything inside has run, and its outputs are cached right
    there. A save that then ran out of disk, or a Cancel, failed only the inner
    node; the next Run found the parent cached with unchanged inputs, never
    expanded again, and reported success with nothing written.

    So each node that writes a file hands back a `done` output, and each one is
    exported here. Core adds the exported links as strong links on the parent,
    which now resolves, and caches, only once every one of those nodes has
    succeeded. The values themselves go nowhere: the parent has no socket to put
    them on, and `merge_result_data` sizes off the result, not the schema.
    Exporting them is what matters, not what they are. A Run after a failure
    re-expands, finds the sampler and the decode still cached, and does only
    the part that failed.
    """
    from .. import model_loading
    model_loading.observe_graph(graph)
    ends = [node.out(0) for node in graph.nodes.values() if node.class_type in ENDS]
    return io.NodeOutput(*ends, expand=graph.finalize())
