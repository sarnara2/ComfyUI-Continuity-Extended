"""How the piece is run, read off the blob instead of off the widgets.

The node declares thirteen sampler widgets — steps, cfg, the sampler and
scheduler, the two flow shifts, and the accelerators — and the frontend hides
every one of them and re-draws them as pills. They were widgets because that is
what a ComfyUI node had, not because anybody wanted them there.

**Which is a problem the moment there is a second model family.** A node's
schema is static per class, and LTX-AV does not want the same row: it samples
through a guider with separate video and audio CFG scales, a stretched sigma
schedule with its own terminal, and none of it is a superset of H3's. Three ways
out of that, and two of them are bad — one node class per family multiplies the
frontend and the menu, and a union of every family's widgets makes every node
wear every other family's controls. The third is to put the row where everything
else about the piece already lives, which is the blob the UI owns.

**Nothing is removed to do it.** ComfyUI restores widget values *by position*,
so dropping a widget silently hands the next one somebody else's value — this
pack has already been bitten once, when adding the two flow shifts made a
nine-entry saved row read `steps` into `shift_video`. The `sage` slot is kept
alive today for exactly that reason and says so. So the thirteen stay declared,
in order, forever; they are already invisible, so keeping them costs nothing.

**The fallback is the migration.** `resolve` reads each field from the blob and
falls back to the widget value, key by key rather than block by block. A
workflow saved before this existed has no `sampling` block and every field falls
through to the widget it always used, so it queues exactly as it did. A blob
written by an older frontend that is missing one field falls through for that
one field alone, which is what makes adding a field later free. And a headless
API queue that never opens the node keeps working for the same reason.

What is *not* here is the seed. `control_after_generate` only exists on a real
widget — it is the frontend's own linked control, not something a JSON field can
carry — and the seed is the one number on this row a user reaches for between
runs. It stays a widget and `creator_node` passes it through.

Nothing in this module reaches the segment node's cache key: `compile.py` builds
payloads out of named keys, so a blob field it does not read cannot land in
`segment_data`. That is what keeps re-rolling the step count from re-encoding
every reference, and `tests/test_golden_graph.py` is what holds it to it.
"""

from dataclasses import dataclass, replace

from . import accel
from .families import row

# The H3 checkpoints' own flow shifts — `MiniMaxH3Model.__init__`'s
# `sigma_shift_video` / `sigma_shift_audio` defaults. At exactly these values no
# shift node is emitted, so a graph whose pills were never touched stays
# byte-identical to what this pack always built.
SHIFT_DEFAULTS = (12.0, 3.0)


@dataclass(frozen=True)
class Sampling:
    """The sampler settings, however the node came by them.

    Lived in `render.py` while the row was widgets and nothing but widgets. It
    is here because this is the module with no ComfyUI import in it: the blob
    half of the row has to be readable — and mirrored in the frontend, and one
    day declared by a family manifest — without booting a server. `render.py`
    re-exports the name, which is what everything downstream still spells.
    """

    seed: int = 0
    steps: int = 20
    cfg: float = 1.0
    sampler_name: str = "res_multistep"
    scheduler: str = "simple"
    shift_video: float = SHIFT_DEFAULTS[0]
    shift_audio: float = SHIFT_DEFAULTS[1]
    custom_sigmas: str = ""
    pika_name: str = ""
    pika_task: str = ""
    pika_saved: tuple = ()
    pika_vdn: bool = False
    pika_profile: bool = False
    sampler_explicit: bool = False
    pika_sampler_manual: bool = False
    pika_merged: bool = False

    def shifted(self):
        return (self.shift_video, self.shift_audio) != SHIFT_DEFAULTS


# Every field this row carries, and what it is worth when nobody has said — the
# widgets' own defaults, kept beside the dataclass they fill so a retune happens
# once and this cannot drift from the schema it falls back to.
DEFAULTS = {
    "steps": 20,
    "cfg": 1.0,
    "sampler_name": "res_multistep",
    "scheduler": "simple",
    "shift_video": SHIFT_DEFAULTS[0],
    "shift_audio": SHIFT_DEFAULTS[1],
    "block_cache": "off",
    "spectrum": False,
    "spectrum_blend": 0.5,
    "attention": "default",
    "sla_sparsity": accel.SLA_SPARSITY_DEFAULT,
    "chunk_ffn": False,
    "fp16_accumulation": False,
    # A VDN-H3 stage under `models/vdn`, or off. A name rather than a choice:
    # the list is whatever directories are there, and `vdn.checkpoints` is
    # asked live. A name that is not there is refused where the stage is
    # opened, by the port, with the folder in the sentence.
    "vdn": accel.VDN_OFF,
}

# What each field has to be. Anything else in the blob is refused by name rather
# than coerced: a hand-edited `"steps": "twenty"` should say so before a loader
# is built, not sample once at whatever `int()` made of it.
_WHOLE = ("steps",)
_NUMBER = ("cfg", "shift_video", "shift_audio", "spectrum_blend", "sla_sparsity")
_FLAG = ("spectrum", "chunk_ffn", "fp16_accumulation")
_CHOICE = {
    "block_cache": accel.BLOCK_CACHE_MODES,
    "attention": accel.ATTENTION_MODES,
}


# The fields that say how *this card* runs a model rather than what the piece is:
# which attention kernel it has, whether it needs the feed-forward chunked to
# fit, whether its matmuls may accumulate in fp16. The row draws them as one
# pill for that reason (`web/creator/sampling.js`), and the machine remembers
# them per family (`settings.accel`) so a render with no node to read them off —
# a headless one — runs the way the browser does. Before that it ran every one
# of them at its default: plain attention on a card whose node uses the kitchen
# kernel, and an 8-step H3 shot on the lab spilling weights at 99 s a step.
#
# The step-skippers (block cache, spectrum) and VDN are not here: they change
# the picture, so they are the piece's to ask for.
MACHINE = ("attention", "sla_sparsity", "chunk_ffn", "fp16_accumulation")


class SamplingError(ValueError):
    """A `sampling` block this pack will not run."""


# The row itself, as kinds — see `families/row.py`. What is left here is the
# field lists, which are the only part that is H3's.
ROW = row.Row(DEFAULTS, error=SamplingError, whole=_WHOLE, number=_NUMBER,
              flag=_FLAG, choice=_CHOICE)


def block(data):
    """The blob's `sampling` block, validated. `{}` where there is none.

    An absent block is the ordinary state of every workflow saved before this
    existed, so it is not an error — it means every field falls back.
    """
    return ROW.stored(data)


def machine(raw):
    """A remembered or requested machine half of the row, validated.

    The row's own checks, so a value the compiler would refuse is refused where
    it is written instead of on the next render. Fields outside `MACHINE` are
    dropped, as `block` drops fields the row does not declare.
    """
    if not isinstance(raw, dict):
        raise SamplingError("the machine's row must be an object")
    return {name: ROW.checked(name, value) for name, value in raw.items()
            if name in MACHINE and value is not None}


def resolve(data, widgets, *, video_sigmas=True):
    """-> `(Sampling, accel.Settings)` for this queue.

    `widgets` is what the node was actually called with, and is the fallback for
    every field the blob does not carry. Both halves come out of one function
    because they are one row on screen and one decision by the user; splitting
    them would be describing the two dataclasses rather than the control.
    """
    stored = block(data)
    from . import pika, settings, sigma_schedule
    preferences = settings.load()
    custom = (preferences["h3_manual_sigmas"]
              if video_sigmas and preferences["h3_manual_sigmas_enabled"] else "")
    turbo = (data or {}).get("turbo") or {}
    identity = pika.identify(turbo.get("lora")) if turbo.get("on") and turbo.get("lora") else None

    def pick(name):
        if name in stored:
            return stored[name]
        # `widgets` is missing a key only when a caller left it off entirely,
        # which the schema does not allow; `DEFAULTS` is there so this module
        # is still usable from a test that passes a partial row.
        return widgets.get(name, DEFAULTS[name])

    saved = turbo.get("saved") or {}
    return (
        Sampling(
            seed=int(widgets.get("seed", 0)),
            steps=len(sigma_schedule.parse(custom)) - 1 if custom else pick("steps"), cfg=pick("cfg"),
            sampler_name=pick("sampler_name"), scheduler=pick("scheduler"),
            shift_video=pick("shift_video"), shift_audio=pick("shift_audio"),
            custom_sigmas=custom,
            pika_name=str(turbo.get("lora")) if identity else "",
            pika_task=(identity.get("task") or "") if identity else "",
            pika_vdn=pick("vdn") != accel.VDN_OFF,
            pika_profile=bool(identity or turbo.get("profile") in ("pika", "pika_merged")),
            sampler_explicit="sampler_name" in stored,
            pika_sampler_manual=turbo.get("pika_sampler_manual") is True,
            pika_saved=tuple((key, saved[source]) for key, source in (
                ("steps", "steps"), ("cfg", "pika_cfg"),
                ("sampler_name", "pika_sampler"),
                ("shift_video", "shift_video"), ("shift_audio", "shift_audio"))
                if source in saved) if identity or turbo.get("profile") in ("pika", "pika_merged") else (),
        ),
        accel.Settings(
            block_cache=pick("block_cache"),
            spectrum=pick("spectrum"),
            spectrum_blend=pick("spectrum_blend"),
            attention=_attention(pick("attention"),
                                 widgets.get("sage", False),
                                 named="attention" in stored),
            sla_sparsity=pick("sla_sparsity"),
            chunk_ffn=pick("chunk_ffn"),
            fp16_accumulation=pick("fp16_accumulation"),
            vdn=pick("vdn"),
            vsa=dict(preferences["h3_vsa"]),
            # The row's turbo switch, as the stage reads it. Off the blob's
            # turbo block rather than off the row, because that block is the
            # switch — see `accel.Settings.vdn_turbo`.
            vdn_turbo=bool(((data or {}).get("turbo") or {}).get("on")),
        ),
    )


def for_payload(value, payload, compiled, weights=None):
    """Resolve Pika from this pass's checkpoint or its active selected adapter."""
    from . import compile as compiler, pika, sigma_schedule
    is_merged = weights is not None and pika.merged(weights.get(compiled.checkpoint))
    active = (compiler.active_loras(payload.get("request", {}).get("loras"), compiled.checkpoint)
              if (value.pika_name or value.pika_profile) and not is_merged else ())
    identity = ({"task": value.pika_task}
                if any(entry["name"] == value.pika_name for entry in active) else None)
    # A mixed-route piece can keep a separate Pika adapter on its ordinary
    # checkpoint after the UI deselects the merged route's duplicate.
    if not is_merged and identity is None and value.pika_profile:
        identity = next((found for entry in active
                         if (found := pika.identify(entry["name"]))), None)
    if not is_merged and identity is None:
        if not value.pika_name and not value.pika_profile:
            return value
        # A card can disable the shared turbo or route to a different task.
        # Restore its non-Pika row, while keeping an explicit manual schedule.
        if value.pika_vdn:
            return value
        saved = dict(value.pika_saved)
        # A user's sampler choice stays global. Only the automatically seeded
        # LCM is unwound on an ordinary checkpoint in a mixed-route piece.
        if value.pika_sampler_manual or (value.sampler_explicit and value.sampler_name != "lcm"):
            saved.pop("sampler_name", None)
        restored = replace(value, **saved) if saved else value
        return replace(restored, steps=len(sigma_schedule.parse(value.custom_sigmas)) - 1) if value.custom_sigmas else restored
    if value.pika_vdn:
        raise SamplingError("Pika turbo cannot be combined with VDN. Turn VDN off or choose another turbo LoRA.")
    if not is_merged and identity.get("task") and identity["task"] != compiled.checkpoint:
        raise SamplingError("The selected Pika LoRA does not match this card's H3 checkpoint. Select the matching FL2VA or Ref2VA file.")
    custom = value.custom_sigmas or sigma_schedule.PIKA_TEXT
    return replace(value, steps=len(sigma_schedule.parse(custom)) - 1,
                   cfg=1.0, sampler_name=value.sampler_name if value.sampler_explicit else "lcm", shift_video=12.0,
                   shift_audio=3.0, custom_sigmas=custom, pika_merged=is_merged)


def hunter_steps(value, steps, denoise=1.0):
    """Apply a Hunter reservation after resolving the active H3 profile."""
    custom = value.custom_sigmas
    if custom:
        from . import sigma_schedule

        sigmas = sigma_schedule.tail(sigma_schedule.parse(custom), denoise)
        custom = sigma_schedule.encode(sigma_schedule.resample(sigmas, steps))
    return replace(value, steps=steps, custom_sigmas=custom)


def partial(value, denoise):
    """Tell accelerators the actual length of an explicit schedule's tail."""
    if not value.custom_sigmas:
        return value
    from . import sigma_schedule
    count = len(sigma_schedule.tail(sigma_schedule.parse(value.custom_sigmas), denoise)) - 1
    return replace(value, steps=count)


def _attention(attention, sage, named):
    """Which backend the row is asking for, across the rename.

    `sage` was a switch before `attention` was a list, and a workflow saved with
    it on has to keep running sage. So the switch is read only where the list
    has not been spoken for.

    Which the widgets could not actually express. "Nobody touched the list" and
    "somebody chose `default`" are both the string `"default"`, so on a node
    whose old switch was on, picking `default` did nothing at all — there was no
    way to say it. A blob can: the field is *absent* until a pill writes one, so
    `named` is the difference between the two, and turning the attention off on
    an old node is now a thing a user can do. Nothing already saved changes,
    because nothing already saved has a block.

    The switch itself stays widget-only. It predates all of this and no pill
    will ever write one, so the blob has nothing to say about it.
    """
    if sage and not named and attention == "default":
        return "sage"
    return attention
