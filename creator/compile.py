"""`creator_data` (the UI's JSON blob) -> a validated, ordered generation request.

This is the load-bearing module. The `@chip` a user types in the prompt box is
not decoration: it is how they bind a slot to a role ("use @img-2 for their
face"), and H3 only understands that binding through its own ordinal labels,
`<Picture N>` / `<Video N>` / `<Audio N>`.

So the ordinals assigned here MUST match the order the encoder presents
references to the tokenizer, or `<Picture 3>` in the prompt points at the wrong
tensor and the failure is silent — a slightly-wrong video, not an exception.
That order is: images, then videos (each video's soundtrack emitting its
`<Audio j>` label *before* its own `<Video k>`), then standalone audio, with
ordinals counted 1-based per type across that sequence. `encode.py` walks the
lists this module produces in exactly that order; the two must be read together.
"""

import re
import json
import math
from collections import Counter
from dataclasses import dataclass, field, replace

from . import canvas
from . import crop as framing
from . import redetail
from . import refmod
from . import sound
from . import variations
from .prompt_text import terminal_period
from .prompt_techniques import canonicalize_prompt_inputs, mask_techniques, unwrap_techniques
from .families import grammar, registry
from .families.h3 import contextir, declare as h3, expression, subjects
from .screens import spec as screen_spec

# Two bounds, on two different quantities, and only the second one is about work.
#
# Cards are bounded so that a corrupt or generated blob is not walked at all —
# nothing structural, and deliberately far above any real piece. It used to be 24
# and it used to claim to be the work bound ("low enough that a malformed blob
# does not run for a day"), which it never was in either direction: a segment
# stopped being a generation when merging arrived, so 24 cards merged end to end
# is *one* pass, while 24 unmerged cards of a minute each is 24 generations of
# 1445 frames — exactly the runaway it was meant to prevent. Cards do not measure
# work, and a real ten-minute piece was being refused by a number that was not
# measuring anything.
MAX_SEGMENTS = 240

# What does measure work: the frames the queue will actually deliver, summed over
# the passes and less what each seam re-generates. Frames are the only quantity
# here that maps to time — passes do not, because a pass is anything from 5 to
# 1445 frames, and cards do not, because a run of them is one generation.
#
# Half an hour of finished video. Not a statement about the weights: no
# deliberate piece in one node reaches it, and a blob that asks for more asked by
# accident. `timeline_frames` is what `max_timeline_frames` is checked against.
#
# Held in minutes and converted per family, because a frame is not an amount of
# time. It is 1/`rules.fps` of one, so the same frame count is half an hour on
# H3 and twenty-four minutes on a family sampling at 30 — and the bound is a
# statement about length, which is what makes minutes the honest unit for it.
MAX_TIMELINE_MINUTES = 30


def max_timeline_frames(rules):
    """The work bound in this family's own frames."""
    return MAX_TIMELINE_MINUTES * 60 * rules.fps

# How much of the previous segment's sound is handed to the next one.
#
# Not the whole thing: a reference audio block costs `40 * seconds * 2` rows in
# the packed sequence, and those rows ride through every sampling step.
#
# It used to cost more than that. An audio reference advances the layout's RoPE
# cursor by its own length, and stock pins keyframe cond rows at the text — so a
# long tail turned the inherited start frame from "this is frame 0" into "this is
# from some seconds earlier", and the seam quietly stopped being a seam.
# `encode.py` now keys every keyframe with its real pixel index and `payload.py`
# places it on the target clip's own origin, so the tail's length no longer moves
# the inherited frame. Only the sampling cost argues for a short one.
#
# A short tail is also all a seam needs: what carries across a cut is the room
# tone, the key and the tempo, not the phrase.
DEFAULT_AUDIO_TAIL_S = 1.0
MAX_AUDIO_TAIL_S = 4.0

HANDLE_RE = re.compile(r"@([A-Za-z]+-\d+)")
# BFS source tags may border Korean particles or an ordinary speaker prefix.
# Do not take a substring of an ASCII identifier/email for a guide citation.
GUIDE_HANDLE_RE = re.compile(r"(?:(?<![A-Za-z0-9_@])|(?<=\(S))@([A-Za-z]+-\d+)(?![A-Za-z0-9_-])")

# How a piece reaches the size it is finished at — one choice, three answers,
# and the pill asks it once. "two_pass" samples at `sample_edge` — the trained
# 768 px edge unless the blob lowers it — and refines up to the slider;
# "direct" is the old behaviour, one pass at the slider's size, which past
# native is off-distribution. "redetail" hands the finished pass to an upscale
# backend that is not the family's own: one sampling pass, never above the
# native edge, then a generative x2 re-render through LTX 2.5's IC-LoRA
# (`redetail.py`). It is the only one of the three whose finished size is not
# the slider's — it is twice what was sampled, which is the only way any of
# them reaches past the family's own edge. Mirrored by the resolution popover
# in `pills.js`.
UPSCALE_MODES = ("two_pass", "direct", "redetail")

# How much of the schedule the refine pass runs. 0.5 keeps the first pass's
# composition and motion while re-resolving the detail the interpolation
# blurred; the ceiling stays under 1.0 because at 1.0 the pass is a fresh
# generation that owes the first one nothing — and because the audio ride-along
# divides by (1 - the starting sigma), which full denoise would send to zero.
DEFAULT_REFINE_DENOISE = 0.5
MIN_REFINE_DENOISE = 0.1
MAX_REFINE_DENOISE = 0.9
# What draws the first pass's picture up to the target before the refine.
# "bicubic" is the road every two-pass render took; "trained" is the family's
# latent upscaler, a file the piece picks under weights (H3's `upscaler` slot).
# The frontend applies the measured recipe when the switch is thrown — 0.3 and
# 3 steps for the trained net — but the numbers are the blob's, not implied.
REFINE_UPSCALERS = ("bicubic", "trained")
DEFAULT_REFINE_UPSCALER = "bicubic"
# Steps the refine runs at the target; 0 is the sampler's own count, which
# with `denoise` under 1 means the whole count again over the lower schedule.
DEFAULT_REFINE_STEPS = 0
MAX_REFINE_STEPS = 200

# How far the seam restore re-noises the frames a continued shot inherits. 0 is
# off, and the default: the pass in front hands over its tail exactly as it
# wrote it. On, the tail is re-sampled from this far down the schedule against
# the shot's own references before the next pass conditions on it — see
# `Compiled.seam_restore`. The ceiling is the refine pass's, for the same
# reason: at 1.0 nothing of the frames being restored survives.
MIN_SEAM_RESTORE = 0.1
MAX_SEAM_RESTORE = 0.9

# The face pass: after a pass is decoded, its face is cropped out frame by frame,
# re-generated by H3 at a canvas where it is large, and composited back. See
# `faces.py` for why that is a different fix from a bigger canvas — H3 draws a
# face badly in proportion to how small the head is *in frame*, which no amount
# of resolution reaches.
#
# The canvas the crop is generated at. Square, because a head with its shoulders
# is, and because the crop's aspect has to be the canvas's or the resize hands
# the model a face it has never seen. 512 by default: the face fills it, so the
# detail is in the head rather than in the pixels around it, and it costs about a
# quarter of a 768-native pass. The ceiling is native — past it the weights are
# off-distribution again and the crop has no more detail to give.
#
# H3's edges, spelled as H3's: the pass is written against its detector, its
# frame grid and its re-encode, and every other family declares `face: False`.
# A family that grows a face pass brings its own bounds with it.
DEFAULT_FACE_CANVAS = 512
MIN_FACE_CANVAS = h3.RULES.min_short_edge
MAX_FACE_CANVAS = h3.RULES.native_short_edge

# How much of the schedule the face pass runs. Not an SDXL number and not
# comparable to one: H3 is flow matching under a large sigma shift, so at the
# checkpoints' own shift of 12 this starts around an effective sigma of 0.66.
# It is also only the *ceiling* — `faces.strengths` scales it down per frame by
# how big the face already is, and the two are calibrated as a pair.
DEFAULT_FACE_DENOISE = 0.45
MIN_FACE_DENOISE = 0.1
MAX_FACE_DENOISE = 0.9

# What a shot may say about the piece's face pass. Absent is the third state and
# the default: inherit. A shot cannot set the canvas or the denoise — those are
# how the pass works, and one render has one answer; what a card gets to say is
# whether this shot is one of the ones that needs it.
FACE_OVERRIDES = ("on", "off")

# H3's pair, which is what every reader that predates a second family spells.
# `registry.ROUTED` is the family-aware answer and is what the functions below
# ask; this stays because H3's own modules mean these two and nothing else.
CHECKPOINTS = registry.ROUTED[registry.DEFAULT_VIDEO]

# Which of a reference video's streams are actually referenced. "sound" drops the
# picture entirely: the file becomes an audio reference like any other, which is
# how you cite a clip's soundtrack without also citing how it looks.
TRACKS = ("picture", "picture+sound", "sound")

# What a reference is encoded at when the blob does not say, per kind.
#
# Both entries are the behaviour that shipped before the setting reached video,
# so a blob written without one is read exactly as it used to be. They differ
# because `max` means something different for each: an image's is the reference
# pipeline's 2048 short edge, a video's is core's 768-short-edge reference
# canvas, which is already the ceiling — for video the setting only ever buys
# speed, never more detail than it had.
DEFAULT_REF_SIZE = {"image": "match", "video": "max"}

# What of a reference is actually the reference. "full" — the default and the
# only behaviour that existed before the setting — is the whole file.
#
# The others narrow it: a "person" reference contributes the person's likeness
# and nothing else, so the picture's background, palette and pose stop bleeding
# into the target video the moment the user says "them from @img-1". The DiT is
# handed the same tensor either way — the narrowing lives in the prose, which
# is where H3's reference form expresses it (`retention_analysis`) — so the
# field is read by the refiner's glossary and by nothing on the encode path.
#
# A still can also be narrowed to "motion": the guide lists actions and poses
# among what a `<Subject N>` may denote, and a photograph of somebody mid-swing
# lends that swing to whoever the cast puts in the shot — one pose, where a clip
# lends the whole movement.
#
# A clip can be narrowed the same five ways, and three more that only a moving
# picture has. They are the roles H3's reference guide gives a video, and each
# one is a different label in the rewrite: "motion" and the four content takes
# mine the clip for a `<Subject N>` and leave its structure behind, while
# "camera", "edit" and "continue" are the whole-video relationships the guide
# reserves `<Video N>` for. Naming the role here is what lets the refiner pick
# the label — the file rides in identically either way.
#
# Audio narrows too, along the roles the guide gives `<Audio N>`: a signal that
# is copied outright, or one only referenced for its timbre, its style or its
# texture. Those are the two task-type prefixes ("audio reuse" against "audio
# reference") and the two ends of the audio retention scale, so naming the role
# on the chip is what decides both.
IMAGE_TAKES = ("full", "person", "object", "scene", "style", "motion")
VIDEO_TAKES = IMAGE_TAKES + ("camera", "edit", "continue")
AUDIO_TAKES = ("full", "voice", "music", "ambience", "copy")
TAKES = {"image": IMAGE_TAKES, "video": VIDEO_TAKES, "audio": AUDIO_TAKES}

# The storyboard: a contact sheet of the shots before a card, handed to it as
# one more picture reference (issue #43). It is made in the graph, off the
# passes as they were rendered, so it has no file and no place in a blob's
# asset list — the compiler adds it to the plan itself when the payload says
# there is one, under a handle no `@` citation can spell (`HANDLE_RE` wants a
# dash and a number) and a take no picker offers. It rides *last* among the
# pictures so every reference the user attached keeps the `<Picture N>` it had
# without it, and the cache entry that goes with it.
STORYBOARD_HANDLE = "storyboard"
STORYBOARD_TAKE = "storyboard"
# 3 x 3 — the sheet the reporter measured with, and the largest grid on which a
# cell still reads as a room at the generation's own canvas (`ref_size` match):
# each is a ninth of the area, which is enough for where things stand and not
# for whose face it is.
STORYBOARD_CELLS = 9
# What every shot on the strip is shown, unless its card says otherwise:
# nothing, the shot in front of it, or every shot before it. `all` is the one
# worth defaulting to when the switch is on — the first shot's cells stay in
# view as the tone the piece opened on, where a sheet of the previous shot
# alone shows each shot the drift of the one before it as the room.
STORYBOARD_MODES = ("previous", "all")
# How firmly the sheet holds (issue #96): the retention marker its line in the
# prompt carries, strongest first. The piece stores the marker itself, and only
# when it is not the first, so every piece written before the choice existed
# keeps its prompt and its cache. What each one says is the H3 prompt's
# (`families/h3/contextir.STORYBOARD_RETAINS`).
STORYBOARD_HOLDS = ("fully_preserved", "partially_preserved", "weak_reference")
# The longest line the piece may write about what carries over. It stands in
# one line of `retention_analysis`, where a paragraph would crowd out the
# lines about every other reference.
STORYBOARD_CARRIES_MAX = 400


class CompileError(ValueError):
    """A `creator_data` blob that cannot become a valid H3 request."""


@dataclass
class Asset:
    handle: str          # "img-1", "vid-1", "aud-1" — what the user types after @
    kind: str            # image | video | audio
    role: str            # reference | first_frame | last_frame
    filename: str        # relative to ComfyUI/input
    track: str | None = None   # video only: one of TRACKS; None for images and audio
    ref_size: str = "match"    # reference image/video: match | max; see DEFAULT_REF_SIZE
    trim: tuple[float, float] | None = None   # video/audio only: (start, end) seconds; None = whole file
    takes: str = "full"        # reference: one of TAKES[kind]; what of it is the reference
    # guide only: which tracing the bench wrote it with ("edges", "depth", ...).
    # Read by nothing on the encode path — a guide is not encoded — and only so
    # that a family can say when its weights were never post-trained on this
    # kind of drawing. Empty for a guide that did not come off the bench, which
    # is a thing nothing can be said about rather than a thing to guess at.
    op: str = ""
    # Whether the picker lifted this picture off its background before writing
    # it. Recorded rather than acted on: the file named above *is* the cut-out
    # one, so nothing downstream has anything left to do — this is what lets the
    # card say so, and what lets the picker rebuild the same plate.
    cut: bool = False
    # A plate's panels, in layout order — `Asset`s of their own, each naming one
    # of the pictures that went into the composite this asset's `filename`
    # points at. Empty on an ordinary attachment, which is every asset that is
    # one photograph. See `creator/plate.py`.
    panels: tuple = ()
    # A panel arranged by hand: `(x, y, w, h)` fractions of the sheet's canvas,
    # or None for a grid cell. Recorded for the same reason `cut` is — the
    # composite already looks like this — and read by exactly one thing, the
    # caption's "panel 3 is top right" (`families/ltx25/sheet._placed`).
    rect: tuple | None = None
    # The framing set on a picture or a clip — a turn, a mirror, a window — or
    # None for the file as it is. Applied wherever the file is read
    # (`media.load_image`, `media.load_video`, the clip graph, the still
    # families' graph) and reflected wherever its size is asked for. See
    # `creator/crop.py`.
    crop: framing.Crop | None = None
    # The saved renditions of this picture, by latent space: `{"h3_video":
    # "refmod:cast/anna", "flux2": "refmod:cast/anna.flux2"}`. The picture
    # stays the reference on the piece — it is what every family can read and
    # what the still families are handed — and the family rendering it takes
    # the mod for its own space (`mod_for`) or encodes the picture as it always
    # has. Empty on a picture nobody saved, and on a mod asset, which *is* one
    # rendition. See `creator/refmod.py` and `families/h3/encode`.
    mods: dict = field(default_factory=dict)
    replacement_origin: dict = field(default_factory=dict)
    description: str = ""
    usage_rules: str = ""
    # The storyboard's alone (issue #96): the marker its retention line
    # carries, and the line the piece wrote about what carries over, or empty
    # for the defaults. On the sheet's asset because the prompt is written from
    # the plan, and the asset is what the plan holds. See `storyboard_hold`.
    hold: str = ""
    carries: str = ""
    # Which editor owns this entry. Both owners still share the same generation
    # registry: this is UI/persistence metadata, never an encoding instruction.
    # Empty keeps legacy blobs byte-for-byte unchanged when serialized.
    reference_owner: str = ""
    # Optional H3 prose preference for an ordinary unclaimed visual reference.
    # It does not change the pixels, encoding size, or reference identity.
    retention_mode: str = ""

    @property
    def mod(self):
        """A saved reference (`refmod:<name>`): its latent is read off the file
        and never encoded, and its picture is decoded from that latent. Read off
        the filename rather than stored beside it, so a blob cannot say one thing
        in two places. See `creator/refmod.py`."""
        return refmod.is_mod(self.filename)

    def mod_for(self, space):
        """The mod a family in `space` reads this reference from, or None to
        encode the file. A mod asset answers itself; a picture answers the
        rendition it carries for that space, if it has one."""
        if self.mod:
            return self.filename
        return self.mods.get(space) or None


@dataclass
class CanvasSpec:
    """A resolved canvas, so a timeline can hold every segment to one geometry.

    Segments are concatenated frame-by-frame at the end, which is only defined if
    they all came out the same size. So the first segment resolves the canvas
    the way a lone generation would — from its own keyframe, if it has one — and
    every segment after it is compiled against that answer rather than its own.
    """
    width: int
    height: int
    ratio: float
    label: str
    from_image: bool
    clamped: bool


@dataclass(frozen=True)
class Refine:
    """The second half of a two-pass render: the canvas the refinement lands on
    and how much of the schedule it runs. On `Compiled` only when the first
    pass samples under the slider's canvas — past native by default, or
    anywhere the blob's `sample_edge` sits below the slider — and the mode says
    "two_pass". With the two edges equal the passes collapse into one render
    and there is nothing to refine up to.
    """
    width: int
    height: int
    denoise: float
    # See `REFINE_UPSCALERS` and `DEFAULT_REFINE_STEPS`. Both read by H3's
    # `emit_refine`; LTX's second stage is its own trained upscaler on a
    # fixed schedule and reads neither.
    upscaler: str = DEFAULT_REFINE_UPSCALER
    steps: int = DEFAULT_REFINE_STEPS


@dataclass(frozen=True)
class Face:
    """The face pass: the canvas each crop is generated at, and how much of the
    schedule it runs. On `Compiled` when the piece asks for it and this shot has
    not turned it off. The canvas is square — see `DEFAULT_FACE_CANVAS`.
    """
    width: int
    height: int
    denoise: float


@dataclass(frozen=True)
class ReDetail:
    """The re-detail pass: the canvas the finished pass is re-rendered at.

    On `Compiled` when the upscale pill says "redetail". Unlike `Refine` it
    changes nothing about what the sampler is handed — it happens after the pass
    is decoded and written, like `Face` — and unlike `Face` it hands back a pass
    at a *different size*, which is why every part of the reel has to be running
    it and why a strip carrying supplied footage cannot.

    No denoise: the schedule is the model's own eight steps and there is no
    partial version of it (`redetail.SIGMAS`).
    """
    width: int
    height: int


@dataclass
class Compiled:
    mode: str
    checkpoint: str                 # fl2va | ref2va — which MODEL input is routed out
    prompt: str                     # the composed Context-IR: instruction + sections
    body: str                       # just the description, @handles and triggers resolved
    frames: int
    seconds: float                  # the real duration, not the pill's whole number
    width: int
    height: int
    ratio: float
    ratio_label: str
    ratio_from_image: bool
    ratio_clamped: bool
    soundscape: str = ""            # overall_soundscape, as written
    music: str = ""                 # non_diegetic_music, as written
    first_frame: Asset | None = None
    last_frame: Asset | None = None
    # The ControlNet guide this shot is aimed at, or None. An `Asset` like the
    # keyframes beside it, so its window comes off `trim` exactly as a reference
    # clip's does and nothing had to invent a second way of saying "these
    # seconds of that file". Whether the branch that reads it is actually loaded
    # is the guide *switch*'s answer, not this one's — see `creator/guide.py`.
    guide: Asset | None = None
    aligned_guide: Asset | None = None
    guide_head_frames: int = 0
    ref_images: list[Asset] = field(default_factory=list)
    ref_videos: list[Asset] = field(default_factory=list)
    ref_audios: list[Asset] = field(default_factory=list)
    labels: dict[str, str] = field(default_factory=dict)   # handle -> "<Picture 1>"
    # The cast this generation carries — the subjects its own text cited — and
    # what each became. Kept apart from `labels` rather than merged into it
    # because the two are addressed differently: a file's handle is recognised
    # by its shape, a subject's only by being declared. See `subjects.py`.
    cast: list = field(default_factory=list)               # subjects.Subject
    subject_labels: dict[str, str] = field(default_factory=dict)  # name -> "<Subject 1>"
    speaker_ids: dict[str, str] = field(default_factory=dict)     # handle -> "S1"
    # The reference walk, on a reference generation only — whatever the family
    # calls one (H3's REF2VA, LTX 2.5's REF2V). See `plan_references`.
    plan: list[dict] = field(default_factory=list)
    triggers: list[str] = field(default_factory=list)      # already prefixed onto `prompt`
    checkpoint_pinned: bool = False                        # the user chose it; not derived
    # Whether this generation's length is the model's to pick. `frames` above
    # is still filled in — it is what the strip's bar counts and what the queue
    # guard is checked against — but on a family with a duration head the
    # segment node replaces it with the head's answer, which cannot be known
    # until the prompt has been encoded and the transformer loaded. So this is
    # the one number in `Compiled` that is an estimate rather than a fact, and
    # it is flagged here rather than left for a reader to discover.
    auto_duration: bool = False
    # Timeline only: the first frame is the previous segment's last frame, which
    # is a tensor produced mid-graph and so has no Asset and no filename.
    continues: bool = False
    # Timeline only: whether a storyboard of earlier shots rides in as the last
    # picture reference. The asset is in `ref_images` under `STORYBOARD_HANDLE`
    # like any other; this says so without a scan, for the node that has to
    # fill it from its socket.
    storyboard: bool = False
    # How many of the source segment's last frames the seam inherits. 1 is the
    # classic seam — the last frame becomes this segment's first. More pins the
    # whole run as never-denoised context at the head of this segment's
    # timeline, so the model reads real motion instead of guessing it from a
    # still; those frames are re-generated and trimmed off after decode. Only
    # the counts the video VAE's temporal grid can encode standalone.
    feather: int = 1
    # How far the inherited run is re-noised and re-sampled before this segment
    # conditions on it, or 0 for handed over as written (issue #41). Every
    # continued pass comes out a little softer than the one it continues, and
    # because the next seam anchors on that softer tail the loss compounds
    # down a strip. Restoring the tail first breaks the chain at every seam:
    # the run is re-drawn against the source shot's references and prompt, at
    # the same canvas, from partway down the schedule — enough to re-resolve
    # detail, not enough to move the picture. A family with no such pass
    # ignores it; see `base.Family.restores_seams`.
    seam_restore: float = 0.0
    # Whether the seam's *boundary* frame — the source segment's last one — is
    # also presented to the text encoder as a picture, on top of the inherited
    # run going to the DiT as pinned guides.
    #
    # Off by default on a blended seam, and that is a correction. It used to be
    # unconditional on the keyframe road: the encoder was told "this exact still
    # is <Picture 1>" while the DiT was handed a run of motion ending on that
    # still — a pin arguing with the blend. The reference road never did it
    # (`_encode_references` leaves a seam unpresented and says so), so the same
    # seam conditioned the model two different ways depending on whether the
    # card happened to carry a reference. It does not any more.
    #
    # Still worth being able to ask for: naming the arrival frame is the whole
    # point of an unblended seam, and wanting the blend *and* the hard statement
    # about where it lands is a legitimate thing to want.
    #
    # Meaningless on an unblended seam, where the boundary frame is the entire
    # seam and is always presented; normalised to False there so the two ways of
    # saying the same thing cannot disagree.
    feather_pin: bool = False
    # Timeline only: the previous segment's audio tail rides in as a reference so
    # the sound carries across the seam. Independent of `continues` — a hard cut
    # whose music keeps playing is an ordinary thing to want.
    continues_audio: bool = False
    audio_tail_s: float = 0.0
    seam_audio_handoff: str = "pcm"
    seam_audio_frames: int = 0
    seam_join_match: bool = False
    seam_diagnostics: bool = False
    # None preserves the legacy machine preference. Explicit values belong to
    # the receiving card, independently of its neighbour's incoming road.
    seam_handoff: str | None = None
    # Resolved from the chosen position or card_id to an earlier payload index.
    # None selects the first compatible earlier baseline.
    seam_clown_source: int | None = None
    # Timeline only: the piece's sound lane has a block over this pass, cut to
    # it by `_stamp_sound`. A fact about the payload rather than the request,
    # which is why it arrives as its own flag — and it is an encode, so it
    # counts for `encodes_audio` exactly as a seam's sound does.
    carries_sound: bool = False
    # The seam running the other way: the pass after this one is supplied
    # footage, and this generation ends on the clip's opening frame rather than
    # cutting to it. `ends_feather` is the same idea as `feather` at the other
    # end — the clip's first frames pinned across this segment's last ones, so
    # the motion runs into the cut instead of arriving at a still. Those frames
    # are re-generated here and trimmed off the end after decode, exactly as a
    # head feather's are trimmed off the front.
    ends_on: bool = False
    ends_feather: int = 1
    # The same switch at the other end. See `feather_pin`.
    ends_feather_pin: bool = False
    ends_on_audio: bool = False
    ends_tail_s: float = 0.0
    # The two-pass upscale, when the resolution slider is past the native edge
    # and the user has not chosen "direct". `width`/`height` above are then the
    # native-capped canvas the first pass samples at; this is where the second
    # pass takes it.
    refine: Refine | None = None
    # The face pass, when the piece asks for it and this shot has not said no.
    # Unlike `refine` it does not change what the sampler is handed: it happens
    # after this pass is decoded and written, which is why it carries only its
    # own canvas and denoise.
    face: Face | None = None
    # The motion fix, when this card asks for it: after the pass is decoded and
    # written, the frames where it moved too fast for the model are slowed
    # down, drawn again and put back on the clock (`families/h3/derope.py`).
    # Like the face pass it changes nothing the sampler is handed, which is why
    # it is a flag and not a pass spec: the dials are the method's measured
    # defaults. A family with no such pass ignores it; see
    # `base.Family.fixes_motion`.
    motion_fix: bool = False
    # The re-detail pass, when the upscale pill named a backend that is not this
    # family's own. `width`/`height` above are what was sampled; this is what the
    # finished file is, and it is the one upscale mode where those differ.
    redetail: ReDetail | None = None
    # The screens this shot replaces (`creator/screens`), each a
    # `screen_spec.Screen`. Their trackers are already in `ref_images`, under
    # each screen's own handle; this is what the screen pass reads after
    # decode — which file each screen shows, and how.
    screens: tuple = ()
    warnings: list[str] = field(default_factory=list)   # advisory only, never prompt text

    @property
    def guide_head_padding(self):
        return _guide_head_padding(self.guide_head_frames)

    def encodes_video(self):
        """Whether building this segment's conditioning calls `vae.encode`.

        True when there is a keyframe or a visual reference to turn into a
        condition latent — the encoder reaches for the video VAE only inside
        `if keyframes:`. A text-only segment encodes no picture and so needs the
        video VAE at decode time only, which is why `render` gates the loader on
        this rather than wiring it in unconditionally: an unused VAE resident
        during sampling is VRAM the DiT could have had.
        """
        return bool(self.continues or self.ends_on or self.first_frame
                    or self.last_frame or self.ref_images or self.ref_videos
                    or self.aligned_guide)

    @property
    def presents_head_frame(self):
        """Whether the head seam's boundary frame is sent to the text encoder.

        Always on the classic single-frame seam — the frame *is* the seam, and
        there is nothing else to present. On a blended one only when asked for.

        Read in three places: by `encode.py` for what to present, by
        `_keyframe_labels` for whether the ordinal is consumed, and by the
        prompt mode for whether the alignment line has a picture to name. Those
        three each decided it separately, which is how they came to disagree.
        """
        return self.continues and (self.feather == 1 or self.feather_pin)

    @property
    def presents_tail_frame(self):
        """The same, for the seam running into a supplied clip."""
        return self.ends_on and (self.ends_feather == 1 or self.ends_feather_pin)

    def encodes_audio(self):
        """Whether building this segment's conditioning calls `audio_vae.encode`.

        True for a continuing sound seam, a reference-audio block, a reference
        video cited with its soundtrack, or a sound-lane block over this pass —
        the things the encoder turns into an audio latent (`_encode_ref_audio`,
        `audiolatent.fill`). A picture-only video reference does not count, which
        leaves the audio loader out of conditioning. Otherwise the audio VAE is a decode-time
        loader only — the counterpart to `encodes_video`, gated the same way for
        the same reason.

        The lane used to be missing here, so a first shot with a music cue under
        it and no seam or reference audio was handed no audio VAE and the fill
        died on `None.encode` (issue #47).
        """
        return bool(self.continues_audio or self.ends_on_audio or self.ref_audios
                    or self.carries_sound
                    or any(v.track == "picture+sound" for v in self.ref_videos))


def lora_modes(entry, family=registry.DEFAULT_VIDEO):
    """The checkpoints a LoRA entry claims. Missing or unrecognised means all of
    the family's — and none at all where the family routes between none, which
    is what `active_loras` reads as "patch it, there is one set of weights"."""
    routed = registry.ROUTED.get(family, ())
    claimed = tuple(m for m in (entry.get("modes") or ()) if m in routed)
    return claimed or routed


def lora_strength(entry, field="strength"):
    raw = entry.get(field, 1.0)
    try:
        strength = float(raw)
        if isinstance(raw, bool) or not math.isfinite(strength):
            raise ValueError
    except (ValueError, TypeError, OverflowError):
        label = "uncond strength" if field == "uncond" else field
        raise CompileError(f"LoRA {entry.get('name')}: {label} must be a number") from None
    return strength


def active_loras(entries, checkpoint, family=registry.DEFAULT_VIDEO):
    """The entries that will actually be patched onto `checkpoint`, in order.

    Lives here rather than in `lora.py` so that the trigger words and the weights
    can never disagree about which LoRAs are in the run — `lora.py` imports this.
    This module stays free of torch and ComfyUI, which is also what keeps it
    testable.

    A falsy `checkpoint` is a family that routes between none: there is one
    transformer, every enabled entry is patched onto it, and a claim is not
    consulted because there is nothing for one to select. Reading it the other
    way round — an empty claim as "both of H3's" — is what put an H3
    distillation on an LTX 2.5 render.
    """
    active = []
    for entry in entries or []:
        if not isinstance(entry, dict) or not entry.get("name") or entry.get("enabled") is False:
            continue
        if checkpoint and checkpoint not in lora_modes(entry, family):
            continue
        if lora_strength(entry) == 0.0:
            continue
        active.append(entry)
    return active


def collect_triggers(entries):
    """The trigger words of the LoRAs in the run, in order, deduped.

    Deduped case-insensitively but kept in the casing they were written with: two
    LoRAs from the same family routinely share a token, and repeating it in the
    prompt would weight it twice for no reason the user asked for.
    """
    triggers = []
    seen = set()
    for entry in entries:
        for word in entry.get("triggers") or ():
            word = str(word).strip()
            if not word or word.lower() in seen:
                continue
            seen.add(word.lower())
            triggers.append(word)
    return triggers


def _parse_trim(handle, kind, raw):
    """`{"start": s, "end": s}` -> (start, end) seconds on the source timeline.

    Absent means the whole file, which is the default everywhere. Only time-based
    media can be cut: a still has no timeline to cut on, and silently accepting a
    trim on one would hide a mistake in the blob.
    """
    if raw is None:
        return None
    if kind not in ("video", "audio"):
        raise CompileError(f"@{handle}: only video and audio can be trimmed")
    try:
        start = float(raw["start"])
        end = float(raw["end"])
    except (TypeError, KeyError, ValueError) as exc:
        raise CompileError(f"@{handle}: trim needs numeric 'start' and 'end' seconds") from exc
    if start < 0 or end <= start:
        raise CompileError(f"@{handle}: trim must satisfy 0 <= start < end (got {start} .. {end})")
    return (start, end)


def _parse_crop(handle, kind, raw):
    """The framing blob -> `Crop`, or None. Only a picture can be framed."""
    if raw is None:
        return None
    if kind == "audio":
        raise CompileError(f"@{handle}: a sound has no picture to crop")
    try:
        return framing.parse(raw, f"@{handle}")
    except framing.CropError as exc:
        raise CompileError(str(exc)) from exc


def _parse_assets(raw):
    assets = []
    seen = set()
    for index, item in enumerate(raw or []):
        handle = str(item.get("handle") or "").strip()
        if not handle:
            raise CompileError(f"asset #{index + 1} has no handle")
        if handle in seen:
            raise CompileError(f"duplicate asset handle @{handle}")
        seen.add(handle)

        kind = item.get("kind")
        if kind not in ("image", "video", "audio"):
            raise CompileError(f"@{handle}: unknown kind {kind!r}")

        role = item.get("role", "reference")
        if role not in ("reference", "first_frame", "last_frame", "guide"):
            raise CompileError(f"@{handle}: unknown role {role!r}")
        # The two keyframe roles are a still the shot opens or closes on, so
        # they are pictures. A guide is the opposite constraint and for the
        # opposite reason: it is what the render is aimed at frame for frame, so
        # a single picture held for six seconds is a shot told not to move.
        if role in ("first_frame", "last_frame") and kind != "image":
            raise CompileError(f"@{handle}: only images can be a {role}")
        # A guide is a picture or a clip, and which one is right is the *shot's*
        # question rather than the file's. A clip is what a moving shot wants:
        # every frame aimed at its own drawing. A still is what a one-frame
        # generation wants, and the pre-stage makes exactly those — a rule that
        # said "clips only" left H3's pre-stage unable to be aimed at anything,
        # which is what a still branch that is a one-frame video render should
        # be best at.
        #
        # Neither is refused on the other, because neither is wrong: a picture
        # on a moving shot is held for every frame, which is "aim the whole shot
        # at this one drawing" and is a real thing to ask for. `guide.read`
        # holds it, the same way it holds a clip that runs out early.
        if role == "guide" and kind == "audio":
            raise CompileError(
                f"@{handle}: a guide is something the render is aimed at, and "
                f"there is nothing in a sound to aim at. Trace a picture or a "
                f"clip on the ControlNet bench."
            )

        # Muted, the way a LoRA is: attached, kept exactly as it was set up, and
        # out of this run. Dropped here rather than filtered downstream so the
        # mode, the limits, the plan, the checkpoint pin and the cache key are
        # every one of them derived from what is actually being sent.
        #
        # After the handle is registered, so a blob carrying a muted @img-1 and
        # a live one is still a duplicate. Before the rest of the validation,
        # because a file that is not being sent has nothing to answer for —
        # which is the same bargain a muted LoRA gets.
        #
        # References only. A keyframe is where the shot opens or closes, not
        # something the prompt reaches for, so there is nothing for it to be out
        # of; a blob muting one is refused rather than quietly queued without
        # the frame the user can see on the node.
        if item.get("enabled") is False:
            if role != "reference":
                raise CompileError(
                    f"@{handle}: only a reference can be muted — a "
                    f"{role.replace('_', ' ')} is the shot's own opening or "
                    f"closing frame, so remove it instead"
                )
            continue

        filename = str(item.get("filename") or "").strip()
        if not filename:
            raise CompileError(f"@{handle}: no filename")

        # A saved reference is a latent with a picture decoded from it, so it
        # is a reference and only that: there is no file to open at a frame, no
        # background to cut, no soundtrack, no stretch of it to trim, and no
        # size to encode it at — it was encoded when it was made. Each of those
        # is refused by name rather than ignored, because a blob asking for one
        # is asking for something the render cannot do.
        if refmod.is_mod(filename):
            try:
                refmod.name_of(filename)
            except refmod.RefModError as exc:
                raise CompileError(f"@{handle}: {exc}") from exc
            if role != "reference":
                raise CompileError(
                    f"@{handle}: a saved reference is a reference — it has no "
                    f"frame to open or close a shot on, and nothing to aim a "
                    f"render at")
            if kind == "audio":
                raise CompileError(
                    f"@{handle}: an audio RefMod — voices are bound as files, not mods")
            if item.get("trim"):
                raise CompileError(f"@{handle}: a saved reference cannot be trimmed")
            if item.get("crop"):
                raise CompileError(
                    f"@{handle}: a saved reference is already encoded — crop the "
                    f"picture before keeping it as a mod")
            if item.get("panels") or item.get("cut"):
                raise CompileError(
                    f"@{handle}: a saved reference is already encoded — cut the "
                    f"picture out before keeping it as a mod")
            if kind == "video" and item.get("track") not in (None, "", "picture"):
                raise CompileError(
                    f"@{handle}: a saved clip carries no soundtrack")
            if item.get("mods"):
                raise CompileError(
                    f"@{handle}: a saved reference is one rendition already — "
                    f"mods hang on the picture it was made of")

        # The picture's saved renditions, by latent space. A reference and only
        # that: a keyframe is pinned as pixels and a sound has no latent a mod
        # could stand in for, so the field is refused rather than ignored there.
        try:
            mods = refmod.parse_mods(item.get("mods"), owner=f"@{handle}: ")
        except refmod.RefModError as exc:
            raise CompileError(str(exc)) from exc
        if mods and (role != "reference" or kind == "audio"):
            raise CompileError(
                f"@{handle}: only a reference picture or clip carries saved "
                f"renditions — a {role.replace('_', ' ')} {kind} is used as it is")

        # Defaulted per kind rather than globally — see DEFAULT_REF_SIZE. Audio
        # has no size to speak of and is left on the dataclass default, which
        # nothing downstream reads.
        ref_size = item.get("ref_size") or DEFAULT_REF_SIZE.get(kind, "match")
        if ref_size not in ("match", "max"):
            raise CompileError(f"@{handle}: ref_size must be 'match' or 'max'")

        track = _parse_track(handle, kind, item)

        # Only a reference has anything to narrow: a keyframe is bound whole by
        # the alignment line, so a narrowing on one is refused rather than
        # ignored — a blob claiming a person-only end frame must not queue
        # quietly meaning something else.
        #
        # A clip taken for its soundtrack alone scopes as the audio it has
        # become: it arrives in `ref_audios`, takes an `<Audio N>` and never has
        # its picture encoded, so the picture vocabulary would be narrowing a
        # file that is not there.
        takes = item.get("takes") or "full"
        allowed = ((TAKES["audio"] if track == "sound" else TAKES.get(kind, ()))
                   if role == "reference" else ())
        if takes != "full":
            if not allowed:
                raise CompileError(
                    f"@{handle}: 'takes' narrows a reference; a "
                    f"{role.replace('_', ' ')} {kind} is always used whole"
                )
            if takes not in allowed:
                raise CompileError(
                    f"@{handle}: takes must be one of {', '.join(allowed)} (got {takes!r})")

        assets.append(Asset(
            handle=handle,
            kind=kind,
            role=role,
            filename=filename,
            track=track,
            ref_size=ref_size,
            trim=_parse_trim(handle, kind, item.get("trim")),
            # A sound taken off a clip has no picture, so the framing goes
            # with the track: refused where it would frame nothing.
            crop=_parse_crop(handle, "audio" if track == "sound" else kind, item.get("crop")),
            takes=takes,
            cut=bool(item.get("cut")),
            panels=_parse_panels(handle, role, kind, item.get("panels"), seen),
            replacement_origin=(dict(item["replacement_origin"])
                                if isinstance(item.get("replacement_origin"), dict) else {}),
            description=str(item.get("description") or "").strip(),
            usage_rules=str(item.get("usage_rules") or "").strip(),
            retention_mode=_parse_retention_mode(item.get("retention_mode")),
            reference_owner=(item.get("reference_owner")
                             if item.get("reference_owner") in ("cast", "project") else ""),
            # The bench's tracing id, on a guide and nowhere else. Not validated
            # against a list: the catalogue of tracings is `control.py`'s and
            # grows, and a guide naming one this build has never heard of is
            # still a drawing the branch can read.
            op=str(item.get("op") or "") if role == "guide" else "",
            mods=mods,
        ))
    return assets


def aligned_guide_enabled(card):
    guide = card.get("aligned_guide")
    return isinstance(guide, dict) and guide.get("enabled") is True


GUIDE_HEAD_WIDTHS = (0, 5, 22, 39)


def _guide_head_padding(width):
    # Both the authored H3 shot and the clean head are 17n+5 frames.
    return (h3.RULES.frame_step - h3.RULES.frame_offset) if width else 0


def _guide_head_donor(segments, index):
    """A guided shot, or an unbroken chain of opted-in BFS cards leading back to one."""
    while index >= 0:
        card = segments[index]
        if is_clip(card):
            return bool(card.get("_guided_take"))
        if (index and card.get("merge")) or (index + 1 < len(segments) and segments[index + 1].get("merge")):
            return False
        if aligned_guide_enabled(card):
            return True
        edge = card.get("guide_seam")
        if not index or not isinstance(edge, dict) or edge.get("mode") != "bfs":
            return False
        previous = segments[index - 1]
        if not previous.get("card_id") or edge.get("source") != previous["card_id"]:
            return False
        if card.get("card_no") and previous.get("card_no") and card["card_no"] != previous["card_no"] + 1:
            return False
        index -= 1
    return False


def _guide_head_choice(data, segments, index, end):
    """None uses the authored seam; zero starts fresh; a positive width uses the previous guided shot."""
    card = segments[index]
    if piece_family(data) != h3.ID or is_clip(card) or end != index + 1 or render_mode(data) != "chained":
        return None
    guided = aligned_guide_enabled(card)
    previous = segments[index - 1] if index else {}
    choice = card.get("aligned_guide") if guided else card.get("guide_seam")
    if not guided and not (isinstance(choice, dict) and choice.get("mode") == "bfs"
                           and previous.get("card_id") and choice.get("source") == previous["card_id"]):
        return None
    if not _guide_head_donor(segments, index - 1):
        return 0 if guided else None
    if card.get("card_no") and previous.get("card_no") and card["card_no"] != previous["card_no"] + 1:
        return 0 if guided else None
    width = choice.get("head_frames", 22)
    if type(width) is not int or width not in GUIDE_HEAD_WIDTHS:
        raise CompileError("BFS head must use 0, 5, 22 or 39 frames.")
    if width and card.get("seam_pin"):
        raise CompileError("A BFS head cannot share a card with clip pins. Turn off the BFS head or remove the clip pins.")
    return width


def _parse_aligned_guide(data):
    if not aligned_guide_enabled(data):
        return None
    raw = data["aligned_guide"].get("asset")
    filename = raw.get("filename") if isinstance(raw, dict) else None
    if not isinstance(raw, dict) or raw.get("kind", "video") != "video" \
            or not isinstance(filename, str) or not filename.strip():
        raise CompileError("Choose a video before using the aligned guide.")
    if refmod.is_mod(filename):
        raise CompileError("Choose the original video for BFS. Saved RefMod references only contain reference latents.")
    asset = _parse_assets([{
        "handle": "aligned-guide", "role": "guide", "kind": "video", "track": "picture",
        **{key: raw[key] for key in ("filename", "trim", "crop") if key in raw},
    }])[0]
    if asset.trim and not all(math.isfinite(value) for value in asset.trim):
        raise CompileError("The aligned guide needs a finite start and end time.")
    return asset


def aligned_guide_tag(data):
    source = data["aligned_guide"].get("asset") if aligned_guide_enabled(data) else None
    handle = source.get("handle") if isinstance(source, dict) else None
    return handle if isinstance(handle, str) and HANDLE_RE.fullmatch("@" + handle) else None


def aligned_guide_prose(data):
    """Resolve the registered guide on a temporary H3 request, before reference planning."""
    handle = aligned_guide_tag(data)
    if not handle:
        return data  # Older cards have a guide file without a project tag.

    # Speaker tokens and sound fields are independent roles. Complete dialogue
    # is literal, as it is in the normal asset/subject substitution paths.
    def visual(text):
        if not isinstance(text, str):
            return text
        def replace_source(prose):
            return subjects.substitute_prose(GUIDE_HANDLE_RE,
                lambda m: "the guide video" if m[1] == handle else m[0], prose)
        cursor, chunks = 0, []
        for token in subjects.prose_matches(subjects.SPEAKER_RE, text):
            chunks.extend((replace_source(text[cursor:token.start()]), token[0]))
            cursor = token.end()
        return "".join(chunks) + replace_source(text[cursor:])

    def sections(rows):
        return {name: visual(text) if name not in (contextir.SOUNDSCAPE_FIELD, contextir.MUSIC_FIELD)
                else text for name, text in rows.items()}

    def document(text):
        if not isinstance(text, str) or not any(contextir.has_field(text, key) for key in
                                               (contextir.SOUNDSCAPE_FIELD, contextir.MUSIC_FIELD)):
            return visual(text)
        # Legacy/refined bodies can embed actual audio fields in the same
        # string. A guide reference in those fields is still a sound input.
        body, fields = contextir.split_sections(text)
        result_body, result_fields = visual(body), sections(fields)
        if result_body == body and result_fields == fields:
            return text
        return contextir.join_paragraphs(result_body, *(f"{name}: {value}" for name, value in result_fields.items()))

    result = dict(data)
    for key in ("prompt", "prompt_override"):
        if key in result:
            result[key] = document(result[key])
    if isinstance(data.get("prompt_sections"), dict):
        result["prompt_sections"] = sections(data["prompt_sections"])
    if isinstance(data.get("retention_blocks"), list):
        result["retention_blocks"] = [{**block, "text": visual(block["text"])}
            if isinstance(block, dict) and block.get("type") == "text" and "text" in block else block
            for block in data["retention_blocks"]]
    if isinstance(data.get("refined"), dict):
        draft = dict(data["refined"])
        if "body" in draft:
            draft["body"] = document(draft["body"])
        if isinstance(draft.get("sections"), dict):
            draft["sections"] = sections(draft["sections"])
        result["refined"] = draft
    # Match the saved tag and full clip identity. Never claim a same-named
    # local override, a different crop/trim, or another alias for this file.
    candidates = [item for item in data.get("assets") or () if isinstance(item, dict)
                  and item.get("handle") == handle]
    parts = [item for asset in data.get("assets") or () if isinstance(asset, dict)
             for item in asset.get("panels") or () if isinstance(item, dict)]
    other_owners = [*parts, *(data.get("screens") or ()), *(data.get("subjects") or ())]
    if any(isinstance(item, dict) and item.get("handle") == handle for item in other_owners):
        raise CompileError(f"BFS guide @{handle} conflicts with another handle. Select the guide video again.")
    guide = _parse_aligned_guide(data)
    if candidates:
        # A muted shelf video can still be selected as the independent BFS
        # guide. Check its full identity without changing the normal mute.
        parsed = _parse_assets([{**item, "enabled": True} for item in candidates])
        if (len(candidates) != 1 or len(parsed) != 1 or parsed[0].kind != "video"
                or parsed[0].role != "reference" or (guide.filename, guide.trim, guide.crop)
                != (parsed[0].filename, parsed[0].trim, parsed[0].crop)):
            raise CompileError(f"BFS guide @{handle} does not match its registered video. Select the guide video again.")
        if result == data:
            return data
        # Its frame-aligned latent already conditions the generation. Keep an
        # additional reference only for an independent cast, audio or clip use.
        try:
            cast = subjects.parse(data.get("subjects"), h3.ID)
        except subjects.SubjectError as exc:
            raise CompileError(str(exc)) from exc
        extra = [str(item.get(key) or "") for item in [*data["assets"], *parts,
                 *(data.get("reference_annotations") or ())] if isinstance(item, dict)
                 for key in ("description", "usage_rules")]
        ordinary = _reference_citations(result, extra, cast, grammar.of(h3.ID), GUIDE_HANDLE_RE)
        origin = any(isinstance(item.get("replacement_origin"), dict) and item["replacement_origin"].get("handle") == handle
                     for item in data["assets"] if isinstance(item, dict))
        if handle not in ordinary and not origin and not _structural_timeline_asset(candidates[0]):
            result["assets"] = [item for item in data["assets"] if item is not candidates[0]]
    return result


def _parse_panels(owner, role, kind, raw, seen):
    """A plate's panels -> a tuple of `Asset`s, or `()` where there are none.

    A panel is an asset in its own right and is parsed as one, because that is
    what it has to be for everything downstream to work unchanged: it carries a
    handle the prompt can cite and the cast can claim, and a `takes` chip saying
    what of it is the reference. What it does *not* carry is a role of its own —
    a panel is part of the plate that holds it, and the plate is what has a role.

    The handles go into the same `seen` set as the top-level ones. A blob whose
    plate holds `@img-1` while a loose attachment is also `@img-1` is refused
    rather than resolved to whichever the substitution reached first.
    """
    if not raw:
        return ()
    if role != "reference" or kind != "image":
        raise CompileError(
            f"@{owner}: only a reference picture can be a plate — panels are the "
            f"pictures a composite was laid out from"
        )
    panels = []
    for index, item in enumerate(raw):
        handle = str(item.get("handle") or "").strip()
        if not handle:
            raise CompileError(f"@{owner}: panel #{index + 1} has no handle")
        if handle in seen:
            raise CompileError(f"duplicate asset handle @{handle}")
        seen.add(handle)
        filename = str(item.get("filename") or "").strip()
        if not filename:
            raise CompileError(f"@{handle}: no filename")
        takes = item.get("takes") or "full"
        if takes != "full" and takes not in TAKES.get("image", ()):
            raise CompileError(
                f"@{handle}: takes must be one of {', '.join(TAKES['image'])} "
                f"(got {takes!r})")
        rect = item.get("rect")
        if rect is not None:
            if not isinstance(rect, (list, tuple)) or len(rect) != 4:
                raise CompileError(
                    f"@{handle}: rect must be [x, y, w, h] fractions of the sheet")
            rect = tuple(float(v) for v in rect)
        panels.append(Asset(handle=handle, kind="image", role="reference",
                            filename=filename, takes=takes,
                            cut=bool(item.get("cut")), rect=rect,
                            description=str(item.get("description") or "").strip(),
                            usage_rules=str(item.get("usage_rules") or "").strip(),
                            retention_mode=_parse_retention_mode(item.get("retention_mode")),
                            reference_owner=(item.get("reference_owner")
                                             if item.get("reference_owner") in ("cast", "project") else ""),
                            # Recorded, like `cut` and `rect`: the plate file
                            # already looks this way. Validated so a blob
                            # cannot carry a framing nothing could apply.
                            crop=_parse_crop(handle, "image", item.get("crop"))))
    return tuple(panels)


def _parse_track(handle, kind, item):
    """Which streams of a reference video are referenced. Video only.

    Blobs written before the picture/sound split carry the `with_audio` boolean
    instead; it says the same thing about the two states it could express, so it
    is read as one rather than being migrated on disk.
    """
    if kind != "video":
        if item.get("track"):
            raise CompileError(f"@{handle}: only video has a track selection")
        return None
    track = item.get("track") or ("picture+sound" if item.get("with_audio") else "picture")
    if track not in TRACKS:
        raise CompileError(f"@{handle}: unknown track {track!r}")
    return track


def _derive_mode(grammar, first_frame, last_frame, ref_images, ref_videos,
                 ref_audios, continues=False, ends_on=False):
    """What this payload is, in the family's own name for it.

    The *shape* is read here — something opens, something closes, something is
    cited — because that is bookkeeping about the strip and the attachments.
    The name, the caps and whether references are a shape at all are the
    family's, and are asked of its grammar: `families/grammar.py` says why.
    """
    has_refs = bool(ref_images or ref_videos or ref_audios)

    # Continuing *is* having a start frame — it is the source segment's last
    # one — so a segment cannot also name a file for the slot.
    if continues and first_frame is not None:
        raise CompileError(
            "this segment continues from an earlier one, so its start frame is "
            "already the source segment's last frame — remove the start frame "
            "or turn continuation off"
        )

    # ...and ending on the clip that follows is having an end frame, which is
    # the clip's opening one. Same statement, the other way round.
    if ends_on and last_frame is not None:
        raise CompileError(
            "this segment runs into the clip after it, so its end frame is "
            "already that clip's first frame — remove the end frame, or make "
            "the cut into the clip a hard one"
        )

    # References and frames used to lock each other out (FL2VA vs Ref2VA), but
    # the continuation seam already proved the combination: an inherited frame
    # rides as a pinned guide that payload.py places on the target timeline,
    # and Ref2VA reads it alongside its references. A segment's own start/end
    # frames — and the pinned frame of a seam into a clip — now ride the same
    # road: Ref2VA is the superset training, and it is what a mixed segment
    # runs on.
    if has_refs:
        # Which list a clip's soundtrack lands in is this module's bookkeeping,
        # so the count is worked out here and the family is asked only whether
        # it is too many.
        total_audio = len(ref_audios) + sum(1 for v in ref_videos
                                            if v.track == "picture+sound")
        grammar.refuse(CompileError, ref_images, ref_videos, total_audio)

    # The inherited frame fills the first slot and the clip after this one
    # fills the last, so both roads land on the same shapes as a pair of
    # attached stills would.
    return grammar.mode(cited=has_refs,
                        opens=continues or first_frame is not None,
                        closes=ends_on or last_frame is not None)


def _resolve_checkpoint(grammar, mode, raw, family=registry.DEFAULT_VIDEO):
    """Which weights the generation runs on, given the mode and the user's pin.

    The mode says how the request is *encoded*; the checkpoint says which weights
    it is encoded for. Those normally follow each other, but not always: FL2VA
    and Ref2VA are two trainings of one architecture, so keyframe conditioning is
    a payload Ref2VA can also take, and running start/end frames through it is a
    legitimate thing to want.

    The reverse used to be refused — reference blocks have nothing to attend to
    in the original FL2VA training. But the slot names an input, not a training:
    merges of the two checkpoints exist now, and whatever the user loaded into
    the `fl2va` input is what a pin against a REF2VA request runs on. The pin is
    an explicit statement about those weights, so it is honoured and flagged
    (`pinned`) rather than second-guessed here.
    """
    routed = registry.ROUTED.get(family, ())
    # A family that ships one transformer routes between nothing, and a pin left
    # on a card by a family that did is not an error — it is a field the piece
    # has since stopped having a use for, exactly like `auto_duration` on a
    # family with no duration head.
    if not routed:
        return "", False
    choice = raw or "auto"
    if choice not in ("auto",) + routed:
        raise CompileError(f"unknown checkpoint {choice!r}")
    derived = grammar.checkpoint(mode)
    if choice == "auto":
        return derived, False
    return choice, choice != derived


def plan_references(ref_images, ref_videos, ref_audios, family_grammar=None):
    """The one ordered walk that both the labels and the DiT payload come from.

    `encode.py` executes this plan step by step rather than re-deriving the order
    from the three lists, so the ordinals in the prompt and the tensors in the
    payload cannot drift apart — there is only one order and both sides read it
    from here.

    A reference video with a soundtrack produces two steps: its `soundtrack`
    comes first and takes an `<Audio j>`, then the video itself takes its
    `<Video k>`. That is the presentation order the tokenizer expects.

    A video referenced for its sound alone never reaches `ref_videos` at all —
    it arrives in `ref_audios` and is walked as a plain audio reference.

    The *order* is this module's, because it is bookkeeping about three lists.
    What each step is *called* is the family's (`Grammar.cite`), because it is a
    form of the encoder's training — H3 cites by the ordinal a file took in the
    presentation, an encoder trained on captions has to be given words. The walk
    is the same either way, which is why there is still one of these.
    """
    if family_grammar is None:
        family_grammar = grammar.of(registry.DEFAULT_VIDEO)
    plan = []
    picture = video = audio = 0

    def step(op, asset, ordinal):
        plan.append({"op": op, "asset": asset,
                     "label": family_grammar.cite(op, ordinal)})
        return plan[-1]

    for asset in ref_images:
        # **A plate is one picture and several citations, and which of the two a
        # family counts in is a statement about its encoder.** LTX 2.5 is handed
        # the composite itself and addresses what is on it in English, so a panel
        # *is* a citation there and the ordinals run over panels. H3 is handed
        # the composite as one `<Picture N>` — the ordinal is the file's place in
        # a presentation, and inventing a second one for something inside a file
        # would be addressing a picture the tokenizer never saw separately. So
        # there the plate takes the ordinal and its panels are named against it
        # (`Grammar.panel_cite`), which is a label the reference section goes on
        # to define rather than a number pointing at nothing.
        if asset.panels and family_grammar.cites_panels:
            for panel in asset.panels:
                picture += 1
                step("image", panel, picture)
            continue
        picture += 1
        made = step("image", asset, picture)
        if asset.panels:
            made["panels"] = [
                (family_grammar.panel_cite(made["label"], index + 1,
                                           len(asset.panels)), panel)
                for index, panel in enumerate(asset.panels)]
    for asset in ref_videos:
        if asset.track == "picture+sound":
            audio += 1
            step("soundtrack", asset, audio)
        video += 1
        step("video", asset, video)
    for asset in ref_audios:
        audio += 1
        step("audio", asset, audio)
    return plan


def _labels_from_plan(plan):
    """handle -> label. A video with a soundtrack owns two, so the soundtrack's
    is keyed `"<handle>:audio"`."""
    labels = {}
    for step in plan:
        key = step["asset"].handle
        if step["op"] == "soundtrack":
            key += ":audio"
        labels[key] = step["label"]
        # A plate the family did not expand into panels still has to answer for
        # every handle inside it: the panels are citable and the cast claims
        # them, so a prompt saying `@img-2` must substitute to something rather
        # than be left with an unresolved handle in it.
        for label, panel in step.get("panels", ()):
            labels[panel.handle] = label
    return labels


def _trailing_frame_labels(plan, first_frame, last_frame, family_grammar):
    """handle -> `<Picture N>` for start/end frames riding in a reference
    generation.

    The frames are presented to the tokenizer *after* the reference plan, so
    every reference keeps the `<Picture N>` it would have had without them —
    a cached reference-only prompt is byte-identical — and the frames take the
    next ordinals. `encode.py` appends them in this same order.
    """
    labels = {}
    ordinal = sum(1 for step in plan if step["op"] == "image")
    for asset in (first_frame, last_frame):
        if asset is not None:
            ordinal += 1
            labels[asset.handle] = family_grammar.frame_cite(asset.role, ordinal)
    return labels


def _keyframe_labels(first_frame, last_frame, seam_presented=False,
                     family_grammar=None):
    """handle -> `<Picture N>` for the keyframe modes.

    A continuing segment's start frame is a tensor from the previous segment, so
    it has no handle to map — but where it is presented it goes to the tokenizer
    first and consumes `<Picture 1>`. Counting it without keying it is what keeps
    an end frame in the same segment correctly labelled `<Picture 2>`.

    `seam_presented` rather than `continues`, because a blended seam presents
    nothing unless it is pinned (`Compiled.presents_head_frame`) — and counting
    an ordinal for a picture nobody sent would label the end frame
    `<Picture 2>` in a prompt holding one picture.

    The seam's own presentation and nothing else: an attached first frame is
    counted *and keyed* by the branch below, and folding the two into one
    "something opens this segment" flag swallows that branch — which is exactly
    what `test_compile.py` caught when this first went in.
    """
    if family_grammar is None:
        family_grammar = grammar.of(registry.DEFAULT_VIDEO)
    labels = {}
    ordinal = 0
    if seam_presented:
        ordinal += 1
    elif first_frame is not None:
        ordinal += 1
        labels[first_frame.handle] = family_grammar.frame_cite("first_frame", ordinal)
    if last_frame is not None:
        ordinal += 1
        labels[last_frame.handle] = family_grammar.frame_cite("last_frame", ordinal)
    return labels


def _asset_citations(text, pattern=HANDLE_RE):
    return (match[1] for match in subjects.prose_matches(pattern, text))


def _substitute(prompt, labels, assets, where="prompt", muted=(), pattern=HANDLE_RE):
    """Replace every `@handle` with its H3 label.

    Only handles that name a real asset are touched, so ordinary prose ("meet me
    @ 5") survives. A handle-shaped token with no asset behind it is an error:
    it means an asset was deleted and the prompt now refers to something that
    will not be in the payload.

    `where` names the field in the error, because this runs over more than the
    prompt: the refiner writes `@handles` into the reference sections and the
    two audio fields too, and they are substituted with the same labels.
    """
    # A plate's panels are handles too. They are what the prompt cites on a
    # family whose citation is a panel — `@img-2` becomes `panel 2` — so a walk
    # that only saw the attachments would call every one of them dangling and
    # refuse a card the picker had just built.
    known = {a.handle for a in assets}
    known.update(panel.handle for a in assets for panel in a.panels)
    dangling = sorted({h for h in _asset_citations(prompt, pattern) if h not in known})
    # A muted reference is attached and on screen, so "no such asset" is a lie
    # about the one case where the user is looking straight at the file. It is
    # still a refusal: the label it would take names a picture this run does not
    # send, and a sentence about a picture the model never sees is not the
    # sentence that was written.
    silent = sorted(h for h in dangling if h in set(muted))
    if silent:
        one = len(silent) == 1
        raise CompileError(
            f"{where} references " + ", ".join("@" + h for h in silent)
            + (" but it is muted — unmute it to send the picture, or take the "
               "mention out to render without it" if one else
               " but they are muted — unmute them to send the pictures, or take "
               "the mentions out to render without them")
        )
    if dangling:
        raise CompileError(
            f"{where} references " + ", ".join("@" + h for h in dangling)
            + " but no such asset is attached"
        )
    return subjects.substitute_prose(pattern, lambda m: labels.get(m[1], m[0]), prompt)


def _substitute_subjects(text, cast, subject_labels):
    """Replace every `@name` the cast declares with its `<Subject N>`.

    A second pass rather than part of `_substitute` because the two handle
    shapes are matched differently and deliberately so: an asset handle is
    recognised by its shape, a subject only ever by being declared. Nothing in
    prose is reinterpreted by a cast existing somewhere else in the piece.
    """
    pattern = subjects.citation_re(cast)
    if pattern is None:
        return text
    return subjects.substitute_prose(pattern, lambda m: subject_labels[m[1]], text)


def refined_body(data):
    """The refiner's prose for this request, or None if it is not to be used.

    A refined body is stored with its `@handles` intact rather than with H3's
    ordinals in it, which is what lets it be treated as an ordinary prompt from
    here on: `_substitute` assigns the labels at queue time exactly as it does
    for typed text, so adding or removing an asset re-labels a refined prompt
    correctly instead of leaving it pointing at the tensor that used to be there.

    `enabled: false` is the toggle in the panel — the rewrite is kept so it can
    be switched back on, and the user's own sentence is used meanwhile.
    """
    refined = data.get("refined")
    if not isinstance(refined, dict) or refined.get("enabled") is False:
        return None
    if refined.get("technique_source_prompt") is True:
        return None
    if isinstance(refined.get("fields"), list) and "prompt" not in refined["fields"]:
        return None
    body = str(refined.get("body") or "").strip()
    return body or None


def refined_scope(data):
    """What a refined body stands for: `"shot"`, or None for the whole request.

    A rewrite made since the global prompt became the refiner's own field is
    the shot alone — `scope: "shot"` — and the global prompt is joined in front
    of it at compile time exactly as it is for typed text, which is what keeps
    the timeline's global box live after refining. A blob without the marker
    was written when the rewrite absorbed the join, and is left whole: joining
    the global onto one of those would say it twice.

    None when there is no usable rewrite at all, so callers can gate the join
    on the scope without re-checking `refined_body`.
    """
    refined = data.get("refined")
    if not isinstance(refined, dict) or refined.get("enabled") is False:
        return None
    if not refined_body(data):
        return None
    return "shot" if refined.get("scope") == "shot" else None


def refined_sections(data, family_grammar=None):
    """The reference form's extra sections, when a refiner wrote them.

    Which names those are is the family's (`Grammar.written_sections`): H3's
    three are the parts of its Context-IR document, and LTX 2.5's one is the
    reference-sheet half of its caption. Filtered rather than passed through, so
    a rewrite written on one family and opened on another cannot put the first
    family's document into the second's prompt.
    """
    if family_grammar is None:
        family_grammar = grammar.of(registry.DEFAULT_VIDEO)
    refined = data.get("refined")
    if not isinstance(refined, dict) or refined.get("enabled") is False:
        return None
    sections = refined.get("sections")
    if not isinstance(sections, dict):
        return None
    fields = refined.get("fields")
    kept = {name: str(sections.get(name) or "").strip()
            for name in family_grammar.written_sections
            if not isinstance(fields, list) or name not in {"summary", "retention_analysis"} or name in fields}
    return kept if any(kept.values()) else None


def apply_field_refinement(segment, *, bfs=False):
    """Replace only the refined card's manual fields on a disposable copy.

    This happens before standing inputs are inherited. Shared Cast rules and
    global prose remain live, and original source fields remain untouched.
    Legacy rewrites without an explicit field list retain their old behavior.
    """
    refined = segment.get("refined")
    if not isinstance(refined, dict) or refined.get("enabled") is False:
        return segment
    fields = refined.get("fields")
    if not isinstance(fields, list):
        return segment
    selected = {name for name in fields if isinstance(name, str)} & {"summary", "retention_analysis"}
    out = dict(segment)
    draft = dict(refined)
    draft.pop("fields", None)
    if "prompt" not in fields or refined.get("technique_source_prompt") is True:
        draft.pop("body", None)
    sections = {key: value for key, value in draft.get("sections", {}).items()
                if key not in {"summary", "retention_analysis"} or key in fields} \
        if isinstance(draft.get("sections"), dict) else {}
    owned = dict(out["prompt_sections"]) if isinstance(out.get("prompt_sections"), dict) else {}
    text = str(out.get("prompt") or "")
    body, legacy = contextir.split_sections(contextir.without_bfs_trigger(text) if bfs else text)
    for name in selected:
        if name not in sections:
            continue
        value = str(sections.pop(name) or "")
        owned[name] = value
        legacy.pop(name, None)
        if name == "retention_analysis" and isinstance(out.get("retention_blocks"), list):
            blocks, inserted = [], False
            for block in out["retention_blocks"]:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text":
                    if not inserted:
                        blocks.append({"type": "text", "text": value}); inserted = True
                else:
                    blocks.append(dict(block))
            if not inserted:
                blocks.insert(0, {"type": "text", "text": value})
            out["retention_blocks"] = blocks
    out["prompt"] = contextir.join_paragraphs(body, *(
        f"{name}:\n{value}" for name, value in legacy.items()))
    out["prompt_sections"] = owned
    draft["sections"] = sections
    out["refined"] = draft
    return out


def inherited_prompt_inputs(piece, segment):
    """Piece-owned manual inputs stay live when inherited by a card.

    Source text contributes separate paragraphs; a card's subject-node placement
    wins over the standing layout. An explicit card override list is scoped to
    that card (including an empty list), not an alteration of the cast or piece.
    Internal source markers are only for collapsing standing text once in a
    merged pass; they never become saved user state.
    """
    if not any(key in piece for key in ("prompt_sections", "retention_blocks", "retention_overrides")):
        return segment
    request = dict(segment)
    standing = piece.get("prompt_sections")
    own = segment.get("prompt_sections")
    standing = standing if isinstance(standing, dict) else {}
    own = own if isinstance(own, dict) else {}
    if standing:
        request["prompt_sections"] = {**own, **{
            name: contextir.join_paragraphs(terminal_period(standing.get(name)), terminal_period(own.get(name)))
            for name in ("summary", "retention_analysis")
            if name in standing or name in own}}
    global_blocks, local_blocks = piece.get("retention_blocks"), segment.get("retention_blocks")
    if (isinstance(global_blocks, list) or isinstance(local_blocks, list)
            or standing.get("retention_analysis")):
        global_blocks = (global_blocks if isinstance(global_blocks, list) else
                         [{"type": "text", "text": standing["retention_analysis"]}]
                         if standing.get("retention_analysis") else [])
        local_blocks = (local_blocks if isinstance(local_blocks, list) else
                        [{"type": "text", "text": own["retention_analysis"]}]
                        if own.get("retention_analysis") else [])
        placed = {block.get("handle") for block in local_blocks
                  if isinstance(block, dict) and block.get("type") == "subject"}
        request["retention_blocks"] = [
            {**block, "_source_scope": "piece", "_source_index": index}
            for index, block in enumerate(global_blocks) if isinstance(block, dict)
            and not (block.get("type") == "subject" and block.get("handle") in placed)
        ] + [dict(block) for block in local_blocks if isinstance(block, dict)]
    if "retention_overrides" not in segment and isinstance(piece.get("retention_overrides"), list):
        request["retention_overrides"] = list(piece["retention_overrides"])
    return request


def prompt_parts(data, family_grammar, *, bfs=False):
    """User-owned section inputs, separate from the refiner's replaceable prose."""
    written = str(data.get("prompt") or "")
    body, sections = contextir.split_sections(contextir.without_bfs_trigger(written) if bfs else written)
    rewritten = refined_body(data)
    if rewritten:
        body, refined = contextir.split_sections(contextir.without_bfs_trigger(rewritten) if bfs else rewritten)
        for name, value in refined.items():
            if value != sections.get(name):
                sections[name] = contextir.join_paragraphs(sections.get(name), value)
    if "retention_analysis" not in family_grammar.written_sections:
        body = contextir.join_paragraphs(body, sections.pop("subject_definitions", ""))
    owned = data.get("prompt_sections")
    if isinstance(owned, dict):
        for name in ("summary", "retention_analysis"):
            if name == "retention_analysis" and isinstance(data.get("retention_blocks"), list):
                continue
            sections[name] = contextir.join_paragraphs(sections.get(name), owned.get(name))
    return body, {name: text for name, text in sections.items() if text}


def retention_blocks(data, cast):
    """The user block order, with absent inherited rules appended once.

    An override suppresses only this subject's user-owned usage_rules, never
    the compiler's identity or source-video preservation rules.
    """
    by_handle = {subject.handle: subject for subject in cast if subject.usage_rules}
    overrides = set(data.get("retention_overrides") or ())
    raw = data.get("retention_blocks")
    blocks = []
    seen = set()
    if isinstance(raw, list):
        for block in raw:
            if not isinstance(block, dict):
                continue
            if block.get("type") == "text" and str(block.get("text") or "").strip():
                blocks.append(dict(block))
            elif block.get("type") == "subject" and block.get("handle") in by_handle:
                key = (block["handle"], tuple(block.get("shots") or ()))
                if key in seen:
                    continue
                seen.add(key)
                blocks.append({**block, "override": bool(block.get("override")
                                                         or block["handle"] in overrides)})
    for handle in by_handle:
        if not any(key[0] == handle for key in seen):
            blocks.append({"type": "subject", "handle": handle,
                           "override": handle in overrides})
    return blocks


def _rule_scope(data, shots, text="", cast=()):
    """Use a local source, not a cast identity picture, to delimit local rules."""
    own = set(shots or ())
    if not own:
        return ""
    local = [handle for handle, scope in
             (data.get("reference_scopes") or {}).items() if set(scope) == own]
    assets = {asset.get("handle"): asset for asset in data.get("assets") or ()
              if isinstance(asset, dict)}
    identity = {handle for subject in cast for handle in subject.sources}
    references = ["@" + handle for handle in local
                  if handle not in identity and assets.get(handle, {}).get("kind") == "video"
                  and assets[handle].get("track", "picture") in ("picture", "picture+sound")
                  and not assets[handle].get("replacement_origin")]
    if not references:
        cited = set(_asset_citations(text or ""))
        references = ["@" + handle for handle in local if handle in cited
                      and handle not in identity and not assets.get(handle, {}).get("replacement_origin")]
    if not references:
        references = ["@" + handle for handle, scope in
                      (data.get("subject_scopes") or {}).items() if set(scope) == own]
    return ", ".join(references)


def _scope_windows(data, scope):
    windows = data.get("target_windows")
    if not isinstance(windows, dict):
        return []
    ranges = [windows.get(str(n), windows.get(n)) for n in sorted(set(scope or ()))]
    return ranges if ranges and all(isinstance(pair, (list, tuple)) and len(pair) == 2
                                   for pair in ranges) else []


def _target_scopes(data):
    return {handle: ranges for scopes in (data.get("reference_scopes"), data.get("subject_scopes"))
            for handle, scope in (scopes or {}).items()
            if (ranges := _scope_windows(data, scope))}


def _parse_retention_mode(value):
    return value if value in ("fully_preserved", "partially_preserved", "weak_reference") else ""


def _reference_annotations(data, assets):
    """Prose for references this pass already sends; it never activates files."""
    present = {part.handle: part for asset in assets if asset.role == "reference"
               for part in (asset, *asset.panels)}
    rows = [{"handle": asset.handle, "description": asset.description,
             "usage_rules": asset.usage_rules, "retention_mode": asset.retention_mode}
            for asset in present.values() if asset.description or asset.usage_rules or asset.retention_mode]
    rows += [dict(row) for row in data.get("reference_annotations") or ()
             if isinstance(row, dict) and row.get("handle") in present]
    result = []
    for row in rows:
        description, rules = (str(row.get(key) or "").strip()
                              for key in ("description", "usage_rules"))
        mode = _parse_retention_mode(row.get("retention_mode"))
        if not description and not rules and not mode:
            continue
        ranges = row.get("intervals") or _scope_windows(data, row.get("shots"))
        if row.get("shots") and not ranges:
            raise CompileError("reference instructions need their target-video time range "
                               "to keep local rules inside the intended segment")
        old = next((entry for entry in result if entry["handle"] == row["handle"]
                    and entry["description"] == description and entry["usage_rules"] == rules
                    and entry.get("retention_mode", "") == mode), None)
        if old is not None:
            old["intervals"] = old["intervals"] + ranges if old["intervals"] and ranges else []
        else:
            result.append({"handle": row["handle"], "description": description,
                           "usage_rules": rules, "intervals": ranges,
                           **({"retention_mode": mode} if mode else {})})
    return result


def _reference_rule_owners(active, cast, annotations, assets, target_scopes):
    """Appearance rules on a source also govern its claimed subject."""
    for row in annotations:
        if not row["usage_rules"]:
            continue
        owner = next((asset for asset in assets if asset.handle == row["handle"] or
                      any(panel.handle == row["handle"] for panel in asset.panels)), None)
        handles = {row["handle"]}
        if owner:
            handles.add(owner.handle)
            if owner.handle == row["handle"]:
                handles.update(panel.handle for panel in owner.panels)
        for subject in cast:
            if not handles.intersection(subject.sources):
                continue
            intervals = row["intervals"]
            own = target_scopes.get(subject.handle)
            if intervals and own:
                intervals = [(max(first, low), min(last, high))
                    for first, last in intervals for low, high in own
                    if max(first, low) < min(last, high)]
                if not intervals:
                    continue
            if not intervals:
                active[subject.handle] = True
            elif active.get(subject.handle) is not True:
                active.setdefault(subject.handle, []).extend(intervals)
    return active


def _reference_subjects(annotations, declared, active):
    if not declared:
        return
    names = sorted((subject.handle for subject in declared), key=len, reverse=True)
    pattern = re.compile(r"(?<![\w@])@(" + "|".join(re.escape(name) for name in names) + r")(?![\w-])")
    handles = {subject.handle for subject in active}
    for row in annotations:
        for key in ("description", "usage_rules"):
            dormant = sorted({m[1] for m in subjects.prose_matches(pattern, str(row.get(key) or ""))} - handles)
            if dormant:
                raise CompileError(f"@{row['handle']} {key} mentions " +
                    ", ".join("@" + handle for handle in dormant) +
                    " but that subject is not cited in this segment. Cite the subject "
                    "in a segment field to send its definition and references.")


def _explicit_rules(data, cast):
    active = {}
    by_handle = {subject.handle: subject for subject in cast}
    blocks = retention_blocks(data, cast)
    if not isinstance(data.get("retention_blocks"), list):
        _, sections = contextir.split_sections(str(data.get("prompt") or ""))
        owned = data.get("prompt_sections")
        text = contextir.join_paragraphs(sections.get("retention_analysis"),
            owned.get("retention_analysis") if isinstance(owned, dict) else "")
        if text:
            blocks.append({"type": "text", "text": text})
    for block in blocks:
        if block["type"] != "subject" or block.get("override"):
            continue
        handle = block["handle"]
        if not str(block.get("rules") or by_handle[handle].usage_rules).strip():
            continue
        ranges = _scope_windows(data, block.get("shots"))
        if not ranges:
            active[handle] = True
        elif active.get(handle) is not True:
            active.setdefault(handle, []).extend(ranges)
    for block in blocks:
        if block["type"] != "text":
            continue
        pattern = subjects.citation_re(cast)
        owners = {m[1] for m in subjects.prose_matches(pattern, str(block.get("text") or ""))} if pattern else set()
        scope = set(block.get("shots") or ())
        if scope:
            owners.update(other["handle"] for other in blocks
                          if other["type"] == "subject" and other.get("override")
                          and set(other.get("shots") or ()) == scope)
        else:
            owners.update(set(data.get("retention_overrides") or ()) & by_handle.keys())
        ranges = _scope_windows(data, scope)
        for handle in owners:
            if not ranges:
                active[handle] = True
            elif active.get(handle) is not True:
                active.setdefault(handle, []).extend(ranges)
    return active


def _retention_text(data, cast, body, structured=True, shots=1):
    pieces = []
    by_handle = {subject.handle: subject for subject in cast}
    blocks, repeated = [], {}
    for source in retention_blocks(data, cast):
        block = dict(source)
        if block.get("override"):
            continue
        text = (str(block.get("rules") or by_handle[block["handle"]].usage_rules)
                if block["type"] == "subject" else str(block.get("text") or "").strip())
        key = (block["type"], block.get("handle"), text)
        previous = repeated.get(key)
        if previous is not None:
            previous["shots"] = (sorted(set(previous["shots"]) | set(block["shots"]))
                                 if previous.get("shots") and block.get("shots") else [])
        else:
            repeated[key] = block
            blocks.append(block)
    for block in blocks:
        if block["type"] == "subject":
            if block.get("override"):
                continue
            handle = block["handle"]
            scope = set(block.get("shots") or ())
            all_own = set((data.get("subject_scopes") or {}).get(handle) or ())
            rules = str(block.get("rules") or by_handle[handle].usage_rules)
            reference = _rule_scope(data, scope, rules, cast) if scope and scope != all_own else ""
            timed = contextir.target_scope(_scope_windows(data, scope)) if scope and scope != all_own else ""
            if structured and scope and all_own and scope != all_own and not reference and not timed:
                raise CompileError("local reference usage rules differ across segments sharing "
                                   "the same references — render those segments separately "
                                   "so their rules are not applied to the whole merged video")
            head = (f"For {reference}:\n" if reference else f"{timed}:\n" if timed else "") + (
                f"@{handle}:\n" if structured else f"For @{handle}:\n")
            pieces.append(head + terminal_period(rules))
        else:
            text = terminal_period(str(block.get("text") or "").strip())
            if structured and block.get("shots"):
                all_shots = set(range(1, max(1, int(shots)) + 1))
                all_shots.update(n for own in (data.get("reference_scopes") or {}).values() for n in own)
                all_shots.update(n for own in (data.get("subject_scopes") or {}).values() for n in own)
                scope = set(block["shots"])
                reference = _rule_scope(data, scope, text, cast) if scope != all_shots else ""
                timed = contextir.target_scope(_scope_windows(data, scope)) if scope != all_shots else ""
                if all_shots and scope != all_shots and not reference and not timed:
                    raise CompileError("local retention instructions cannot be distinguished "
                                       "across segments sharing the same references — render "
                                       "those segments separately instead of widening the rules")
                if reference:
                    text = f"For {reference}:\n{text}"
                elif timed:
                    text = f"{timed}:\n{text}"
            pieces.append(text)
    return contextir.join_paragraphs(*pieces)


def _usage_texts(data, cast):
    by_handle = {subject.handle: subject for subject in cast}
    return [str(block.get("rules") or by_handle[block["handle"]].usage_rules)
            for block in retention_blocks(data, cast)
            if block["type"] == "subject" and not block.get("override")]


def audio_tail_seconds(raw):
    """The requested tail length in seconds, clamped to something sendable."""
    if raw is None:
        return DEFAULT_AUDIO_TAIL_S
    try:
        seconds = float(raw)
    except (TypeError, ValueError):
        raise CompileError(f"audio_tail_s must be a number (got {raw!r})")
    if seconds <= 0:
        raise CompileError("audio_tail_s must be greater than 0")
    return min(seconds, MAX_AUDIO_TAIL_S)


def seam_audio_window(raw, fps=24):
    """An optional blend audio window; zero keeps the existing overlap length."""
    try:
        value = float(raw or 0)
    except (TypeError, ValueError) as exc:
        raise CompileError("seam_audio_frames must be a whole number of frames") from exc
    if not math.isfinite(value) or value < 0 or not value.is_integer():
        raise CompileError("seam_audio_frames must be a non-negative whole number of frames")
    return min(int(value), int(MAX_AUDIO_TAIL_S * fps))


# A position-based choice in the workflow, kept separate from stable card IDs.
CLOWN_PREVIOUS = "@previous"


def seam_video_handoff(raw):
    """A receiving card's optional H3 video road; absent keeps the old default."""
    if raw is None:
        return None
    if not isinstance(raw, str) or raw not in ("frames", "latent", "levelled", "masked", "clown"):
        raise CompileError("seam_handoff must be frames, latent, levelled, masked or clown")
    return raw


def refine_denoise(raw):
    """The blob's `refine_denoise`, defaulted and clamped. Raises on non-numbers."""
    if raw is None:
        return DEFAULT_REFINE_DENOISE
    try:
        value = float(raw)
    except (TypeError, ValueError):
        raise CompileError(f"refine_denoise must be a number (got {raw!r})")
    return min(MAX_REFINE_DENOISE, max(MIN_REFINE_DENOISE, value))


def refine_upscaler(raw):
    """The blob's `refine_upscaler`, defaulted. Whether "trained" has a file
    behind it is the family's to check, where the weights are (`emit_refine`)."""
    if raw is None:
        return DEFAULT_REFINE_UPSCALER
    if raw not in REFINE_UPSCALERS:
        raise CompileError(f"refine_upscaler must be one of {', '.join(REFINE_UPSCALERS)} "
                           f"(got {raw!r})")
    return raw


def refine_steps(raw):
    """The blob's `refine_steps`, defaulted and clamped; 0 is the sampler's count."""
    if raw is None:
        return DEFAULT_REFINE_STEPS
    try:
        value = int(raw)
    except (TypeError, ValueError):
        raise CompileError(f"refine_steps must be a whole number (got {raw!r})")
    return min(MAX_REFINE_STEPS, max(0, value))


def seam_restore_denoise(raw):
    """A segment's `seam_restore`, clamped -> the denoise, or 0.0 for off."""
    if raw is None or raw is False:
        return 0.0
    try:
        value = float(raw)
    except (TypeError, ValueError):
        raise CompileError(f"seam_restore must be a number (got {raw!r})")
    if value <= 0:
        return 0.0
    return min(MAX_SEAM_RESTORE, max(MIN_SEAM_RESTORE, value))


def face_piece(data):
    """The piece's face-pass settings, validated -> `{canvas, denoise}`, or None.

    None means the piece is not running one, which is both the default and what
    an `off` switch leaves behind. The numbers are clamped rather than refused —
    they come off a pill with its own stops, so a value outside the range is a
    hand-edited blob rather than a mistake worth failing a render over — but a
    value that is not a number at all is refused, because that is a blob this
    module cannot read.
    """
    raw = data.get("face")
    if not isinstance(raw, dict) or raw.get("on") is not True:
        return None
    try:
        edge = int(raw.get("canvas", DEFAULT_FACE_CANVAS))
    except (TypeError, ValueError):
        raise CompileError(f"face canvas must be a number (got {raw.get('canvas')!r})")
    try:
        denoise = float(raw.get("denoise", DEFAULT_FACE_DENOISE))
    except (TypeError, ValueError):
        raise CompileError(f"face denoise must be a number (got {raw.get('denoise')!r})")
    edge = min(MAX_FACE_CANVAS, max(MIN_FACE_CANVAS, edge))
    # The same /32 snap every other canvas takes, so the crop latent is a shape
    # the DiT accepts without anybody having to think about it.
    edge = canvas.resolve_canvas(1.0, edge, h3.RULES)[0]
    # `on` is kept in the returned shape so a resolved setting is still the same
    # kind of object the blob wrote, and a payload carrying one can be read back
    # by this very function — which is what `compile_request` does with it.
    return {"on": True, "canvas": edge,
            "denoise": min(MAX_FACE_DENOISE, max(MIN_FACE_DENOISE, denoise))}


def face_for(data, segment):
    """The face settings one shot actually runs, or None.
    A generated card owns the complete block. There is no global inheritance.
    Legacy workflows are reset OFF by `as_piece`, not by the runtime reader.
    """
    if not isinstance(segment, dict) or segment.get("kind") == "clip":
        return None
    if piece_family(data) != h3.ID:
        return None
    if not _face_current(data):
        return None
    raw = segment.get("face")
    if raw is not None and not isinstance(raw, dict):
        raise CompileError("a shot's face settings must be an object")
    return face_piece(segment)


def face_label(settings):
    """A resolved face setting as the one line `_agree` names it by in an error."""
    if not settings:
        return "off"
    return f"on ({settings['canvas']} px, denoise {settings['denoise']:g})"


def first_pass_edge(raw, short_edge, rules):
    """The short edge the first of two passes samples at: the blob's
    `sample_edge`, defaulted to the native edge and clamped between the
    canvas floor and the lower of the target and native. The first pass
    exists to stay on-distribution, so above native it buys nothing, and
    above the target there would be nothing left to refine up to.
    """
    ceiling = min(int(short_edge), rules.native_short_edge)
    if raw is None:
        return ceiling
    try:
        value = int(raw)
    except (TypeError, ValueError):
        raise CompileError(f"sample_edge must be a number (got {raw!r})")
    return max(rules.min_short_edge, min(ceiling, value))


def plain_prompt(body, soundscape, music):
    """The whole prompt, for a family whose encoder reads prose.

    Context-IR is H3's: its section headers, its `[Shot 2] At 00:05.000` cut
    lines, its `<Picture 1>` glossary. Gemma was trained on captions, so what it
    should be sent is the description the user wrote — already substituted, with
    the trigger words already in front of it — and the two sound fields appended
    as the sentences they are written as. Nothing is invented and no format is
    imposed; a piece with neither sound field is its body, unchanged.

    A reference generation's citations are already in the body when this is
    reached, in whatever words the family cites with (`Grammar.cite`) — and
    saying what those words mean is the family's job too, not this one's. LTX 2.5
    wraps the result in `Reference sheet: … Generated video: …` and defines every
    panel in the first half; see `families/ltx25/grammar.compose`.
    """
    parts = [terminal_period(str(value or "").strip())
             for value in (body, soundscape, music)]
    return "\n\n".join(part for part in parts if part).strip()


def plain_shot_body(shots):
    """`[(at_seconds, text), ...]` -> one paragraph, for a family with no markup.

    The other half of the split `plain_prompt` makes. `contextir.shot_body` is
    H3's — `[Shot 2] At 00:05.000,` in front of every cut — and it was being run
    for every family, so a merged LTX pass reached Gemma as
    `[Shot 1] ... [Shot 2] At 00:05.000, ...`.

    That is not a stylistic quibble. Lightricks' own trainer captions multi-shot
    footage as "a single continuous paragraph ... if the video contains multiple
    shots, describe each one in turn", with "no section headers, bullet points,
    or labels like 'Audio:' / 'Visual:' / 'Shot:'" — so a bracketed shot marker
    is a token sequence the weights were trained never to see, sitting exactly
    where a cut is meant to be described. The cut is prose to this family: their
    prompting guide asks for "A hard cut transitions to…", "A match cut
    connects…", named in the sentence itself.

    So the shots are simply run together in the order they play, with a full
    stop inserted where one is missing. No timestamp — the model has no cut-time
    grammar to read one with — and no transition verb invented, for the reason
    `shot_body` gives: which cut this is belongs to the description the user
    wrote, and their guide lists several to choose between.

    A shot that carries `[Shot n]` markers of its own is left exactly as typed.
    That is `plain_prompt`'s standing rule — nothing invented, no format
    imposed — and it is the honest one here too: the markers are the user's
    prose, and stripping them would be editing what they wrote on a guess about
    where it came from.
    """
    out = []
    for position, (_at, text) in enumerate(shots, start=1):
        text = (text or "").strip()
        if not text:
            raise ValueError(
                f"shot {position} has no prompt — the shots of one pass are a "
                f"single description with cuts in it, so an empty one would leave "
                f"a cut with nothing on the far side of it"
            )
        # Joined as sentences, because that is what the paragraph is. Only where
        # the shot does not end in its own terminal mark; a description ending
        # in a quoted line of dialogue closes on the quote and is left alone.
        if out and out[-1][-1] not in ".!?…\"'”’":
            out[-1] += "."
        out.append(text)
    return "\n\n".join(out)


def _check_feather(width, live, what, rules):
    """A blend's width, validated against the seam it belongs to.

    The same check at both ends of a segment: only the runs the video VAE can
    encode standalone, and only where there is a live seam for them to cross.
    The grid is the family's — a width off it is a seam that would silently
    stop being feathered, which is the whole reason `canvas.feather_grid`
    derives it rather than the two families sharing H3's numbers.
    """
    grid = canvas.feather_grid(rules)
    width = int(width or 1)
    if width not in grid:
        raise CompileError(
            f"a seam can inherit {', '.join(map(str, grid))} frames — "
            f"the runs the video VAE's temporal grid can encode — not {width}"
        )
    if width > 1 and not live:
        raise CompileError(
            f"blending is a property of a live seam — this segment does not {what}"
        )
    return width


def speaker_texts(data, body):
    return (body, str(data.get("soundscape") or ""), str(data.get("music") or ""))


def compile_request(data, image_size_lookup=None, continues=False, canvas_spec=None,
                    continues_audio=False, shots=1, feather=1, feather_pin=False,
                    seam_restore=0.0, carries_sound=False,
                    ends_on=False, ends_on_audio=False, ends_feather=1,
                    ends_feather_pin=False, storyboard=False, motion_fix=False,
                    family=registry.DEFAULT_VIDEO, seam_audio_handoff="pcm",
                    seam_audio_frames=0, seam_join_match=False, seam_diagnostics=False,
                    seam_handoff=None, seam_clown_source=None, guide_head_frames=0):
    """`creator_data` dict -> `Compiled`.

    `family` is which architecture this generation is for, and it decides two
    things nothing else in this function can be asked: the canvas and duration
    arithmetic (`registry.RULES` — a frame grid and a native edge are the
    weights', not a taste), and how it reads a request at all
    (`families/grammar.py` — the caps, the mode names, the routing rule and what
    the encoder is sent). It defaults to H3 because `data` here is one
    request rather than a piece, and every caller that had no answer before this
    existed was compiling for the only family there was.

    `image_size_lookup(filename) -> (width, height)` supplies the keyframe
    dimensions for the adaptive canvas in the image modes. It is injected so
    this module stays free of disk access and stays unit-testable.

    `continues` and `canvas_spec` are the timeline's two additions and are both
    off in the single-generation path: the first says the start frame arrives as
    a tensor from the previous segment, the second pins the geometry the first
    segment resolved onto every segment after it.

    `ends_on` is the same statement about the *other* end — the pass after this
    one is supplied footage and this generation runs into it, so its last frame
    arrives as a tensor too. Only a timeline can say it, and only in front of a
    clip: a generated pass after this one has nothing to hand backwards, since
    it does not exist until this one has been sampled.

    `storyboard` is the timeline's third addition: a contact sheet of earlier
    shots arrives as a tensor and is cited as the last picture reference. Like
    the seam frame it has no file, and unlike it, it is a *reference* — so it
    puts the generation on the reference road, whatever else the card carries.
    It is the payload's `storyboard` block, falsy for none; its `hold` and
    `carries`, where the piece set them, go on the sheet's asset.

    Every reference is defined and scoped in the prompt unconditionally. That
    used to be a machine setting (`define_refs`, off by default), which meant
    the ordinary render told the model nothing about what any of its files were
    for — see `contextir.compose`. A label the prompt never defines is a label
    pointing at nothing, and there is no reading of the guide on which that is
    the better prompt, so there is no longer a switch for it.
    """
    if not isinstance(data, dict):
        raise CompileError("creator_data must be a JSON object")

    bfs = family == h3.ID and aligned_guide_enabled(data)
    data = apply_field_refinement(canonicalize_prompt_inputs(data, expressions=None if family == h3.ID else "omit"),
                                  bfs=bfs)
    asset_pattern = HANDLE_RE
    if family == h3.ID:
        if aligned_guide_tag(data) or data.get("_bfs_repair_prose"):
            asset_pattern = GUIDE_HANDLE_RE
        data = aligned_guide_prose(data)

    rules = registry.RULES[family]
    # How this family reads a request — its caps, its mode names, its routing
    # rule and what its encoder is sent. See `families/grammar.py`.
    family_grammar = grammar.of(family)

    assets = _parse_assets(data.get("assets"))
    # Muted references are dropped by the parse above, so by the time a citation
    # of one is walked it looks exactly like a citation of nothing. Kept here so
    # the refusal can say which of the two it is — see `_substitute`.
    muted = {str(item.get("handle") or "").strip()
             for item in (data.get("assets") or [])
             if item.get("enabled") is False}

    # The cast, cut down to the subjects this generation actually cites. Read
    # before any substitution, because a citation is `@anna` in what the user
    # wrote and the labels are what it becomes. An uncited subject is not an
    # error and costs nothing: the piece holds one cast and a shot carries the
    # part of it that walks on.
    try:
        cast = subjects.parse(data.get("subjects"), family)
    except subjects.SubjectError as exc:
        raise CompileError(str(exc)) from exc
    raw_body, manual_sections = prompt_parts(data, family_grammar, bfs=bfs)
    raw_sections = refined_sections(data, family_grammar)
    if raw_sections:
        raw_sections = {name: text for name, text in raw_sections.items()
                        if text != manual_sections.get(name)}
    everybody = cast
    prose = [raw_body,
             str(data.get("soundscape") or ""),
             str(data.get("music") or "")] + list((raw_sections or {}).values()) \
            + list(manual_sections.values())
    if isinstance(data.get("retention_blocks"), list):
        prose += [str(block.get("text") or "") for block in data["retention_blocks"]
                  if isinstance(block, dict) and block.get("type") == "text"]
    cast = subjects.cited(cast, prose)
    usage = _usage_texts(data, cast)
    pattern = subjects.citation_re(everybody)
    active_handles = {subject.handle for subject in cast}
    inactive = set()
    if pattern:
        by_handle = {subject.handle: subject for subject in cast}
        for block in retention_blocks(data, cast):
            if block["type"] != "subject" or block.get("override"):
                continue
            owner = block["handle"]
            text = str(block.get("rules") or by_handle[owner].usage_rules)
            inactive.update((owner, match[1]) for match in subjects.prose_matches(pattern, text)
                            if match[1] not in active_handles)
    warnings = [f"The usage rule for @{owner} mentions @{handle}, but @{handle} is not "
                f"cited in this shot. Cite @{handle} in a segment field to send that reference."
                for owner, handle in sorted(inactive)]
    prose += usage
    # Only members in this shot can refuse words-only input or override a
    # shared picture's saved rendition. Keep `everybody` above intact for
    # ownership pruning: an absent member's files must still leave with them.
    try:
        cast, assets = subjects.sent(cast, assets, _refmod_space(family))
    except subjects.SubjectError as exc:
        raise CompileError(str(exc)) from exc

    # ...and their pictures cut with them.
    #
    # Casting somebody attaches their files — that is what makes @anna mean
    # anything — so a subject who is not in this shot leaves references behind
    # that exist for no other reason. Encoding those sends the model a picture of
    # somebody the prompt never mentions, which conditions the render exactly as
    # hard as one it does mention: taking a member out of a shot by deleting
    # their name looked like it had worked and had not.
    #
    # Sole claims only. A file two subjects share stays while either of them is
    # cited, and a file the user attached in its own right is nobody's to remove
    # — it is in `assets` because they put it there, not because casting did.
    # Before the split below, so the mode, the plan and every limit are derived
    # from what is actually going to be sent.
    #
    # A cited member's plate that waits for a word the prose does not say is
    # cut the same way (`subjects.asleep`): for this shot it is a picture of a
    # costume nobody is wearing. Read off `prose` after `varied_piece` made its
    # choices, so a `{hat|cap}` wakes the plate the seed picked.
    absent = subjects.claimed(everybody) - subjects.awake(cast, prose)
    # ...unless the prose names the file itself. `@ref-1` written into a shot
    # that never says `@vera` is the piece shelf's own promise ("cite the
    # handle in a segment's own prompt to use it just there"), and `cited_pool`
    # keeps it by exactly this rule — cutting it here left the citation
    # dangling and refused the shot for a picture that was attached (#91).
    absent -= {h for text in prose for h in _asset_citations(text)} | set(subjects.speaking(prose))
    for subject in cast:
        # Every file of theirs cut for want of a word, and no words of their
        # own to stand on: `subjects.here` would refuse this as pictures not
        # attached, which is not what happened. Say what did.
        sleeping = subjects.asleep(subject, prose)
        if sleeping and subject.files and absent >= set(subject.files) \
                and not subject.description and not subject.features \
                and not subject.replaces:
            words = sorted({w for h in sleeping for w in subject.triggers[h]})
            raise CompileError(
                f"@{subject.handle} walks on here, and every picture they are "
                f"built out of waits for a word this shot does not say "
                f"({', '.join(words)}) — write one of them, or take the words "
                f"off one of their pictures, or describe them")
    if absent:
        assets = [a for a in assets
                  if a.role != "reference" or a.handle not in absent]

    # A newly selected replacement locator supplies a picture, not incidental
    # sound from a similar clip. Keep independent structural audio/edit roles;
    # never change the saved asset or infer sound intent from natural language.
    locators = {h for s in cast if s.replacement_reference_only for h in s.replaces}
    independent = {h for s in cast if not s.replacement_reference_only for h in s.replaces}
    independent.update(handle for s in cast for handle in s.voices)
    audio_texts = [str(data.get(key) or "") for key in ("soundscape", "music")]
    audio_texts += [manual_sections.get(name, "") for name in
                   (contextir.SOUNDSCAPE_FIELD, contextir.MUSIC_FIELD)]
    independent.update(h for text in audio_texts for h in _asset_citations(text))
    assets = [replace(a, track="picture")
              if a.handle in locators - independent and a.kind == "video"
              and a.track == "picture+sound" and a.takes not in ("edit", "continue")
              else a for a in assets]

    frame_assets = [a for a in assets if a.role in ("first_frame", "last_frame")]
    for role in ("first_frame", "last_frame"):
        if sum(1 for a in frame_assets if a.role == role) > 1:
            raise CompileError(f"only one {role} is allowed")
    first_frame = next((a for a in frame_assets if a.role == "first_frame"), None)
    last_frame = next((a for a in frame_assets if a.role == "last_frame"), None)

    # The ControlNet guide: the clip this shot is aimed at, frame for frame.
    # Its own role rather than a narrowed reference, because a reference is
    # something the prompt reaches for by ordinal and a guide is not cited at
    # all — it never takes a `<Video N>` label, never enters the reference caps,
    # and reaches the model through a control branch instead of the encoder.
    # One per shot: the branch injects a single control latent, and two drawings
    # for one shot is a question with no answer.
    guides = [a for a in assets if a.role == "guide"]
    if len(guides) > 1:
        raise CompileError(
            "only one guide is allowed on a shot — a shot is aimed at one "
            "drawing, and two would be two answers to the same question"
        )
    guide = guides[0] if guides else None
    aligned_guide = _parse_aligned_guide(data) if family == h3.ID else None
    if type(guide_head_frames) is not int or guide_head_frames not in GUIDE_HEAD_WIDTHS:
        raise CompileError("BFS head must use 0, 5, 22 or 39 frames.")
    if guide_head_frames and (family != h3.ID or not continues or feather != guide_head_frames or first_frame is not None):
        raise CompileError("A BFS head needs an H3 video continuation with no separate start frame.")
    if aligned_guide is not None and (continues and not guide_head_frames or first_frame is not None):
        raise CompileError(
            "The aligned guide starts at the first frame. Remove the separate start frame "
            "or turn the incoming video seam off for this card.")

    refs = [a for a in assets if a.role == "reference"]
    ref_images = [a for a in refs if a.kind == "image"]
    # A video referenced for its soundtrack alone is an audio reference and
    # nothing else: it takes an <Audio> label, no <Video> one, and its picture is
    # never encoded. Which bucket a file lands in is settled here, once, so the
    # limits, the plan and the loader all count it the same way.
    ref_videos = [a for a in refs if a.kind == "video" and a.track != "sound"]
    ref_audios = [a for a in refs if a.kind == "audio" or (a.kind == "video" and a.track == "sound")]

    # The screens: one tracker per screen, as one more picture reference each.
    # After the user's own pictures, so every file they attached keeps the
    # `<Picture N>` it had, and before the storyboard, which rides last.
    try:
        screens = screen_spec.parse(data.get("screens"))
    except screen_spec.ScreenError as exc:
        raise CompileError(str(exc)) from exc
    if screens:
        if not family_grammar.takes_screens:
            raise CompileError(
                "this family cannot be shown a screen tracker — screen "
                "replacement needs one that takes reference pictures one by one")
        if len(ref_images) + len(screens) > family_grammar.max_images:
            raise CompileError(
                f"this shot already cites {len(ref_images)} pictures, and its "
                f"{len(screens)} screen{'s' if len(screens) > 1 else ''} need"
                f"{'' if len(screens) > 1 else 's'} "
                f"{len(screens)} more of the {family_grammar.max_images} — take a "
                f"picture off it, or a screen")
        clash = sorted({s.handle for s in screens} & {a.handle for a in assets})
        if clash:
            raise CompileError(
                f"@{clash[0]} is the name of an attached file and of a screen — "
                f"rename the file")
        uncited = screen_spec.uncited(
            screens, {h for text in prose for h in _asset_citations(text)})
        if uncited:
            raise CompileError(uncited)
    # Citable like any attachment: the body's `@phone-1` is substituted with
    # the tracker's `<Picture N>` by the same pass, and refused by the same
    # dangling-handle rule when the screen is gone.
    screen_assets = [Asset(handle=screen.handle, kind="image", role="reference",
                           filename=screen.tracker_file, takes=screen_spec.TAKE)
                     for screen in screens]
    ref_images = ref_images + screen_assets
    citable = assets + screen_assets

    if storyboard:
        if any(a.handle == STORYBOARD_HANDLE for a in assets):
            raise CompileError(
                f"@{STORYBOARD_HANDLE} is the name of the sheet the timeline "
                f"makes of earlier shots — rename the attached file")
        if "reference" not in family_grammar.modes:
            raise CompileError(
                "this family takes no references, so there is nothing for a "
                "storyboard of earlier shots to ride in as — turn it off")
        # Said here rather than left to `grammar.refuse`, whose count would be
        # right and whose message would name a picture the user never attached.
        if len(ref_images) >= family_grammar.max_images:
            raise CompileError(
                f"this shot already cites {len(ref_images)} pictures, and the "
                f"storyboard of earlier shots needs one of the "
                f"{family_grammar.max_images} — take a picture off it, or turn "
                f"the storyboard off for this shot")
        spec = storyboard if isinstance(storyboard, dict) else {}
        ref_images = ref_images + [Asset(handle=STORYBOARD_HANDLE, kind="image",
                                         role="reference", filename="",
                                         takes=STORYBOARD_TAKE,
                                         hold=spec.get("hold", ""),
                                         carries=spec.get("carries", ""))]

    mode = _derive_mode(family_grammar, first_frame, last_frame,
                        ref_images, ref_videos, ref_audios, continues, ends_on)
    if aligned_guide is not None:
        mode = family_grammar.modes["reference"]

    feather = _check_feather(feather, continues, "continue from an earlier one", rules)
    ends_feather = _check_feather(ends_feather, ends_on, "run into a clip", rules)
    # Only a blended seam has anything to pin *in addition*: on the classic
    # single-frame one the boundary frame is the seam, and `presents_head_frame`
    # answers True whatever this says. Normalised rather than refused, because a
    # card whose blend was narrowed back to 1 is carrying a leftover, not making
    # a mistake — the same reading the seam flags on segment 1 get.
    feather_pin = bool(feather_pin) and feather > 1
    ends_feather_pin = bool(ends_feather_pin) and ends_feather > 1
    # Only a seam has frames to restore; on a hard cut the value is a leftover,
    # read the same way a feather on a hard cut is.
    seam_restore = seam_restore_denoise(seam_restore) if continues else 0.0
    audio_tail_s = audio_tail_seconds(data.get("audio_tail_s")) if continues_audio else 0.0
    h3_seam = family == "h3"
    seam_handoff = seam_video_handoff(seam_handoff) if h3_seam and continues else None
    if seam_clown_source is not None:
        if isinstance(seam_clown_source, bool) or not isinstance(seam_clown_source, int) or seam_clown_source < 0:
            raise CompileError("Clown seam baseline must name an earlier card.")
        if seam_handoff != "clown":
            seam_clown_source = None
    seam_audio_handoff = str(seam_audio_handoff or "pcm") if h3_seam and continues_audio else "pcm"
    if seam_audio_handoff not in ("pcm", "latent"):
        raise CompileError("seam_audio_handoff must be pcm or latent")
    seam_audio_frames = seam_audio_window(seam_audio_frames, rules.fps) \
        if h3_seam and continues_audio and feather > 1 else 0
    seam_join_match = bool(seam_join_match) and h3_seam and continues and feather > 1
    seam_diagnostics = bool(seam_diagnostics) and h3_seam and (continues or continues_audio)
    # A separate audio window changes how far back the sound reaches, never
    # its end anchor or the number of picture frames trimmed from the pass.
    # Absent/zero keeps the previous behaviour byte-for-byte.
    if feather > 1 and continues_audio:
        audio_tail_s = (seam_audio_frames or feather) / rules.fps
    # The same rule at the other end: what crosses into the clip is its own
    # opening, and the sound has to cover the instants the pinned frames do.
    ends_tail_s = audio_tail_seconds(data.get("audio_tail_s")) if ends_on_audio else 0.0
    if ends_feather > 1 and ends_on_audio:
        ends_tail_s = ends_feather / rules.fps

    # Which of this segment's boundary frames actually reach the tokenizer as
    # pictures. The mode says how the request is *encoded* and which weights it
    # runs on; this says what the prompt may name, and on a blended seam whose
    # frame is not pinned the two differ. Worked out once here and read by the
    # label map, the alignment line and the encoder alike — three readers that
    # each decided it for themselves until they disagreed.
    # The seams' own, kept apart from the attached frames': a seam's picture is
    # counted without being keyed (it has no handle), where an attached frame is
    # both — so `_keyframe_labels` needs the seam alone, and the prompt's
    # alignment line needs either.
    head_seam_shown = continues and (feather == 1 or feather_pin)
    tail_seam_shown = ends_on and (ends_feather == 1 or ends_feather_pin)
    opens_presented = first_frame is not None or head_seam_shown
    closes_presented = last_frame is not None or tail_seam_shown

    checkpoint, pinned = _resolve_checkpoint(family_grammar, mode,
                                             data.get("checkpoint"), family)
    if aligned_guide is not None and checkpoint != "ref2va":
        raise CompileError("The aligned guide requires Ref2VA. Choose Ref2VA or Auto for this card.")
    if mode == family_grammar.modes.get("reference"):
        plan = plan_references(ref_images, ref_videos, ref_audios, family_grammar)
        labels = _labels_from_plan(plan)
        labels.update(_trailing_frame_labels(plan, first_frame, last_frame,
                                             family_grammar))
    else:
        plan = []
        labels = _keyframe_labels(first_frame, last_frame, head_seam_shown,
                                  family_grammar)

    try:
        # The cast as this generation has them. A member's pictures are the
        # piece's and the row is a shot's, so a picture taken off one card is
        # not a claim gone wrong — it is the member as that card has them. See
        # `subjects.here`; everything else a claim can get wrong is still
        # `check`'s.
        cast = subjects.here(cast, assets)
        subjects.check(cast, assets)
    except subjects.SubjectError as exc:
        raise CompileError(str(exc)) from exc
    subject_labels = subjects.labels(cast)
    # A direct picture speaker uses the same label as the image sent to the
    # encoder. Cast IDs remain first, including voices bound through audio.
    picture_labels = {part.handle: labels[part.handle] for asset in refs if asset.kind == "image"
                      for part in (asset, *asset.panels) if part.handle in labels}
    speaker_labels = {**picture_labels, **subject_labels}
    speaker_ids = subjects.speakers(cast, prose, picture_labels)

    def resolve_text(text, where="prompt"):
        if bfs:
            text = contextir.without_bfs_trigger(text)
        # Expand the whole speaker token before an ordinary @ substitution
        # can leave it as (S<Picture N>) or (S<Subject N>).
        try:
            spoken = subjects.substitute_speakers(text, speaker_labels, speaker_ids)
        except subjects.SubjectError as exc:
            raise CompileError(str(exc)) from exc
        return _substitute_subjects(
            _substitute(spoken, labels, citable, where=where, muted=muted, pattern=asset_pattern), cast, subject_labels)

    body = resolve_text(raw_body)

    # Trigger words come from the LoRAs that are actually in this run — an entry
    # set to the other checkpoint contributes neither weights nor words. Keyed on
    # the routed checkpoint rather than the mode, so pinning moves the words and
    # the weights together. They go in front, which is the convention every LoRA
    # is documented against, and after substitution because they are literal
    # words with no @handles in them.
    #
    # In front of the *body*, not of the finished prompt: the keyframe-alignment
    # instruction has to be the prompt's first line, so words prefixed above it
    # would push it out of position.
    triggers = collect_triggers(active_loras(data.get("loras"), checkpoint, family))
    if bfs:
        triggers = [word for word in triggers
                    if word.removesuffix(":").rstrip().lower() != "body_swap"]
    if triggers:
        prefix = ", ".join(triggers)
        body = f"{prefix}, {body}" if body.strip() else prefix

    seconds_shown = data.get("duration_s", 6)
    authored_frames = canvas.frames_for_seconds(seconds_shown, rules)
    frames = authored_frames + guide_head_frames + _guide_head_padding(guide_head_frames)
    short_edge = data.get("short_edge", rules.native_short_edge)

    # Whether the model picks this shot's length. Only where the family has
    # weights that can — H3 has none, and a blob carrying the flag from a piece
    # that was switched back is read as the "no" it is rather than refused, the
    # same forgiveness `piece_family` extends to an id this install has not got.
    # `frames` above stays the estimate: it is what the bar counts and what the
    # queue guard is checked against, and the segment node is where the head's
    # answer replaces it.
    auto_duration = (bool(data.get("auto_duration"))
                     and registry.DURATION_HEAD.get(family) is not None)

    # The inherited run is re-generated at the head of this segment and trimmed
    # off after decode, so it spends this segment's frames without delivering
    # any. It must stay a small fraction of the clip: at half or more, what is
    # left after the trim is shorter than the overlap that produced it.
    # Both blends spend frames the same way, so what has to fit is the two of
    # them together: a segment blended at both ends re-generates a run at each,
    # and both are trimmed off after decode.
    overlap = (feather if feather > 1 and not guide_head_frames else 0) + (ends_feather if ends_feather > 1 else 0)
    if overlap and authored_frames < 2 * overlap:
        raise CompileError(
            f"a {overlap}-frame blend needs a segment of at least "
            f"{2 * overlap} frames (~{2 * overlap / rules.fps:.1f} s) — the "
            f"blended run is trimmed off after decode, and this segment has "
            f"only {authored_frames}"
        )

    # A render whose first pass sits under the slider goes one of two ways: one
    # pass at the slider's size ("direct" — past native, off-distribution), or
    # a pass at the first-pass edge that a second pass refines up to the target
    # ("two_pass", the default). The first-pass edge is native unless the blob
    # lowers it, so past native two passes happen on their own, and under it
    # only when `sample_edge` asks — which is how a blob written before the
    # setting existed keeps meaning what it meant. The still branch pins
    # "direct": it has one decode and no refine pass to hand this to.
    # A third answer, which is the backend one: "redetail" samples once and
    # never above the native edge — going off-distribution and then asking a
    # second family to invent detail on top of the result is two ways of being
    # wrong about the same frame — and the finished size is twice what was
    # sampled rather than the slider's. So the slider stops being the target
    # here, and the pill is what says so.
    mode_raw = str(data.get("upscale") or UPSCALE_MODES[0])
    if mode_raw not in UPSCALE_MODES:
        raise CompileError(f"unknown upscale mode {mode_raw!r}")
    first_edge = first_pass_edge(data.get("sample_edge"), short_edge, rules)
    two_pass = first_edge < short_edge and mode_raw == "two_pass"
    sample_edge = first_edge if two_pass or mode_raw == "redetail" else short_edge

    # The instruction line carries the real duration to two decimals, so this has
    # to come after the frame count and never off `duration_s`.
    #
    soundscape = resolve_text(str(data.get("soundscape") or ""), "overall_soundscape")
    music = resolve_text(str(data.get("music") or ""), "non_diegetic_music")
    sections = raw_sections
    if sections:
        sections = {name: resolve_text(text, name) for name, text in sections.items()}
    structured = "retention_analysis" in family_grammar.written_sections
    manual_sections["retention_analysis"] = contextir.join_paragraphs(
        manual_sections.get("retention_analysis"), _retention_text(data, cast, body, structured, shots))
    manual_sections = {name: resolve_text(text, name) for name, text in manual_sections.items() if text}
    if not structured:
        body = contextir.join_paragraphs(body, *manual_sections.values())
        manual_sections = {}

    # The files no subject claimed are defined in this same section rather than
    # in a paragraph of their own: the guide puts every label's meaning in
    # `subject_definitions`, and two places to look is one too many.
    #
    # `subject_definitions` and `retention_analysis` are the compiler's wherever
    # a cast exists: the user pinned who is in the video, and a rewrite that
    # renumbered or redefined them would be pinning nothing. The refiner keeps
    # `summary`, which is the film rather than the cast, and is told as much —
    # see `refine.cast_glossary`.
    #
    # All three are derived for a reference generation whether or not there is a
    # cast, because the alternative is what the direct path used to emit: a
    # sentence with `<Picture 1>` substituted into it and nothing anywhere
    # saying what `<Picture 1>` is. Section 2 of the guide is the whole
    # rebuttal — a label the prompt never defines is a label pointing at
    # nothing — and section 4.1 asks for one retention line per label, which is
    # what `retention_lines` writes for the files no subject claimed.
    #
    # Legacy rewrites keep their precedence. New user-owned contributions are
    # additive, and never silently remove the compiler's reference bindings.
    assets_by_handle = {asset.handle: asset for asset in assets}
    for asset in assets:
        origin = asset.replacement_origin
        if not origin:
            continue
        source = assets_by_handle.get(origin.get("handle"))
        if source and source.kind == "video" and source.filename != origin.get("filename"):
            warnings.append(f"Replacement reference @{asset.handle} was captured from an earlier "
                            f"file attached as @{source.handle}. Re-capture it to identify the "
                            "target in the current video; its original capture is unchanged.")
        elif not source or source.kind != "video":
            warnings.append(f"The source video for replacement reference @{asset.handle} is not "
                            "attached here. Attach the source or re-capture the replacement target.")
        elif source.trim and isinstance(origin.get("time_s"), (int, float)) \
                and not source.trim[0] <= origin["time_s"] <= source.trim[1]:
            warnings.append(f"Replacement reference @{asset.handle} is outside the current trim "
                            f"of @{source.handle}. Re-capture a frame inside the selected portion.")
    target_scopes = _target_scopes(data)
    annotations = _reference_annotations(data, assets)
    _reference_subjects(annotations, everybody, cast)
    annotation_labels = dict(labels)
    if family_grammar.cites_panels:
        for asset in assets:
            if asset.panels and any(row["handle"] == asset.handle for row in annotations):
                annotation_labels[asset.handle] = "the reference sheet containing " + ", ".join(
                    labels[panel.handle] for panel in asset.panels if panel.handle in labels)
    bindings = {**annotation_labels, **subject_labels}
    reference_handles = re.compile(r"(?<![\w@])@([A-Za-z]+-\d+)(?![\w-])")
    for row in annotations:
        row["label"] = annotation_labels.get(row["handle"])
        for key in ("description", "usage_rules"):
            tokens = " ".join(match[0] for match in subjects.prose_matches(reference_handles, row[key]))
            _substitute(tokens, annotation_labels, citable,
                        where=f"@{row['handle']} {key}", muted=muted)
            row[key] = subjects.bound_text(row[key], bindings)
    if structured and data.get("subject_scopes"):
        for subject in cast:
            own = set(data["subject_scopes"].get(subject.handle) or ())
            for handle in subject.replaces:
                asset = assets_by_handle.get(handle)
                if asset and asset.replacement_origin:
                    source = assets_by_handle.get(asset.replacement_origin.get("handle"))
                    if source and source.kind == "video" and source.track in ("picture", "picture+sound"):
                        handle = source.handle
                scope = set((data.get("reference_scopes") or {}).get(handle) or ())
                if own and scope and not scope.issubset(own) and not target_scopes.get(subject.handle):
                    raise CompileError("replacement policies differ across segments using the "
                                       "same source reference — render those segments separately "
                                       "so the replacement does not affect the whole merged video")
    derived = family_grammar.sections(
        cast=cast, labels=labels, subject_labels=subject_labels, plan=plan,
        body=body, shots=shots, framed=bool(first_frame or last_frame),
        speaker_ids=speaker_ids, subject_scopes=data.get("subject_scopes"),
        reference_scopes=data.get("reference_scopes"), target_scopes=target_scopes,
        reference_annotations=annotations,
        explicit_rules=_reference_rule_owners(_explicit_rules(data, cast), cast, annotations, assets, target_scopes))
    generated_summary = (derived or {}).get("summary", "")
    written_summary = contextir.join_paragraphs((sections or {}).get("summary"),
                                               manual_sections.get("summary"))
    if derived:
        merged = {name: text for name, text in derived.items() if str(text or "").strip()}
        for name, text in (sections or {}).items():
            if family == "h3" and name == "summary":
                continue
            if str(text or "").strip():
                if manual_sections:
                    join = contextir.merge_summary if family == "h3" and name == "summary" else contextir.join_paragraphs
                    merged[name] = join(merged.get(name), text)
                else:
                    merged[name] = text
        sections = merged
    if manual_sections:
        sections = dict(sections or {})
        for name, text in manual_sections.items():
            if family == "h3" and name == "summary":
                continue
            join = contextir.merge_summary if family == "h3" and name == "summary" else contextir.join_paragraphs
            sections[name] = join(sections.get(name), text)
    if family == "h3" and (generated_summary or written_summary):
        sections = dict(sections or {})
        sections["summary"] = contextir.merge_summary(generated_summary, written_summary)
    # The mode as far as the *prompt* is concerned. H3's `contextir.instruction`
    # quotes the guide's alignment line by mode — I2VA names <Picture 1> at
    # 0.00 s, FL2VA names two — and a blended seam whose frame is not pinned
    # sends no picture for that slot to name. So the line is chosen by what was
    # presented, while `mode` goes on deciding the checkpoint and the encode
    # path, which are still right: the run is pinned as latent guides either
    # way, and it is only the tokenizer's picture list that changed.
    #
    # Read through the family's own names, because that is what the shape is
    # being spelled in — a family that does not distinguish these gets its own
    # answer out of the same three booleans.
    #
    # `cited` is the encode mode's own answer and not `False`. A citation
    # decides how the *whole* prompt is written, not merely which pictures are
    # in it: on a reference generation the ordinals belong to the references, so
    # the guide's base-mode line — "at 0.00 seconds <Picture 1> is fully
    # referenced" — names the first reference and says the target opens on it.
    # The seam is never presented there at all (`encode._encode_references`),
    # and an attached start frame is presented *after* the references and
    # already named by the alignment preamble, which knows the ordinal it
    # really took. Said `False`, a chained reference segment told the model to
    # open on the character sheet while the DiT was handed the previous pass's
    # own frames as pinned guides — the two conditionings arguing, and in a
    # timeline the loser inherited by the segment after it.
    prompt_mode = family_grammar.mode(
        cited=mode == family_grammar.modes.get("reference"),
        opens=opens_presented, closes=closes_presented)
    # And what the encoder is actually sent. Everything above assembled the
    # parts; which of them reach the model, and in what form, is the family's —
    # H3 was trained on its own Context-IR and an encoder trained on captions
    # was not. See `families/grammar.py`.
    #
    # The parts are named rather than pre-composed, which is what stopped this
    # being an H3 shape with a `pipeline` switch across it: the alignment line
    # and the seam sentence used to be built here, out of `contextir`, and
    # handed in as a finished `preamble` that only one family could have used.
    # The Ingredients sheet is an independently authored/refined text field,
    # composed outside the plain caption. Finish it after all raw dedup/merges.
    if family == "ltx25" and sections and sections.get("reference_sheet"):
        sections = {**sections, "reference_sheet": terminal_period(sections["reference_sheet"])}
    prompt = family_grammar.compose(
        mode=prompt_mode, encode_mode=mode, body=body,
        soundscape=soundscape, music=music,
        frames=frames, seconds=canvas.seconds_for_frames(authored_frames + guide_head_frames, rules),
        # The labels this generation assigned, and the two frames that may hold
        # one. A family that cites by ordinal has to say what the ordinals are;
        # one that does not has no use for either.
        labels=labels, first_frame=first_frame, last_frame=last_frame,
        # Whether the sound crosses the cut unlabelled — the case where a
        # family citing by ordinal has a label with nothing defining it.
        audio_seam=continues_audio and feather == 1,
        shots=shots, sections=sections, plan=plan, cast=cast, reference_annotations=annotations)
    # Wrappers survive structural parsing so chip-internal section headings
    # cannot become sibling fields.  Only literal technique prose reaches the
    # encoder and the compiled-prompt viewer, for every generation family.
    prompt = unwrap_techniques(prompt)
    if bfs:
        prompt = contextir.bfs_model_prompt(prompt)
    body = unwrap_techniques(body)
    soundscape = unwrap_techniques(soundscape)
    music = unwrap_techniques(music)

    # In the image modes the aspect comes from the keyframe (the hosted API calls
    # this "adaptive"); the slider still owns the scale. The first frame wins
    # when both are set, because the encoder treats it as the geometry anchor
    # and cover-crops the last frame onto the canvas it defines.
    #
    # A pinned canvas overrides the lot: within a timeline the geometry was
    # settled by segment 1 and every later segment has to land on it, or the
    # frames cannot be concatenated at the end. `continues` also removes the only
    # anchor a later segment could have had — the inherited frame is already at
    # the canvas size, so there is nothing to adapt to.
    anchor = first_frame or last_frame
    # Where the ratio comes from is a choice now, not only a rule: `auto` is
    # the rule above (the anchor, then the pill), `pill` forces the preset even
    # against an anchor, and a handle names any attached picture — a reference
    # image or video as much as a frame — whose own dimensions the canvas
    # adapts to. `ratio_from_image` stays what it always meant: the canvas is
    # the anchor's own shape, so the anchor may be stretched onto it rather
    # than cover-cropped into it.
    aspect_source = data.get("aspect_source") or "auto"
    if canvas_spec is not None:
        width, height = canvas_spec.width, canvas_spec.height
        ratio, clamped, ratio_from_image = canvas_spec.ratio, canvas_spec.clamped, canvas_spec.from_image
    elif aspect_source not in ("auto", "pill") and image_size_lookup is not None:
        chosen = next((a for a in assets if a.handle == aspect_source), None)
        if chosen is None:
            raise CompileError(
                f"aspect_source @{aspect_source} names nothing attached to this generation")
        if chosen.kind == "audio" or (chosen.kind == "video" and chosen.track == "sound"):
            raise CompileError(
                f"@{aspect_source} has no picture to take an aspect ratio from")
        source_w, source_h = framing.size(image_size_lookup(chosen.filename), chosen.crop)
        width, height, ratio, clamped = canvas.canvas_from_image(
            source_w, source_h, sample_edge, rules)
        ratio_from_image = chosen is anchor
    elif aspect_source == "auto" and anchor is not None and image_size_lookup is not None:
        source_w, source_h = framing.size(image_size_lookup(anchor.filename), anchor.crop)
        width, height, ratio, clamped = canvas.canvas_from_image(
            source_w, source_h, sample_edge, rules)
        ratio_from_image = True
    else:
        label = data.get("aspect", "16:9")
        if label not in rules.aspects:
            raise CompileError(f"unknown aspect ratio {label!r}")
        ratio = rules.aspects[label]
        width, height = canvas.resolve_canvas(ratio, sample_edge, rules)
        clamped = False
        ratio_from_image = False

    # The refine target is resolved off the same ratio the first pass settled
    # on — a pinned timeline canvas included — so the two passes always agree
    # about the shape and disagree only about the scale.
    refine = None
    if two_pass:
        target = canvas.resolve_canvas(ratio, short_edge, rules)
        if target != (width, height):
            refine = Refine(*target, denoise=refine_denoise(data.get("refine_denoise")),
                            upscaler=refine_upscaler(data.get("refine_upscaler")),
                            steps=refine_steps(data.get("refine_steps")))

    # The re-detail pass takes the canvas as sampled and doubles it. No ratio to
    # re-resolve and no snapping: doubling a canvas already on the /32 grid puts
    # it on the /64 one the IC-LoRA needs, which is the whole reason the factor
    # is the model's rather than a number on a slider (`redetail.target`).
    redetail_pass = None
    if mode_raw == "redetail":
        redetail_pass = ReDetail(*redetail.target(width, height))

    # The face pass, read off the same key the piece writes: `timeline_payloads`
    # has already resolved the piece setting against this shot's own switch, so
    # what arrives here is either the settings this pass runs or nothing at all.
    # It is square and it is its own canvas — it has nothing to do with the
    # ratio above, because it is not a canvas the finished picture is ever seen
    # at, only the one a crop of it is re-generated on.
    face_settings = face_piece(data)
    if face_settings and family != h3.ID:
        raise CompileError(f"{family} does not support the face pass")
    face = Face(face_settings["canvas"], face_settings["canvas"],
                face_settings["denoise"]) if face_settings else None

    return Compiled(
        mode=mode,
        checkpoint=checkpoint,
        checkpoint_pinned=pinned,
        prompt=prompt,
        body=body,
        soundscape=soundscape,
        music=music,
        frames=frames,
        seconds=canvas.seconds_for_frames(authored_frames, rules),
        width=width,
        height=height,
        ratio=ratio,
        ratio_label=canvas.describe_ratio(ratio, rules),
        ratio_from_image=ratio_from_image,
        ratio_clamped=clamped,
        first_frame=first_frame,
        last_frame=last_frame,
        guide=guide,
        aligned_guide=aligned_guide,
        guide_head_frames=guide_head_frames,
        ref_images=ref_images,
        ref_videos=ref_videos,
        ref_audios=ref_audios,
        labels=labels,
        cast=cast,
        subject_labels=subject_labels,
        speaker_ids=speaker_ids,
        warnings=warnings,
        plan=plan,
        triggers=triggers,
        feather_pin=feather_pin,
        ends_feather_pin=ends_feather_pin,
        auto_duration=auto_duration,
        continues=continues,
        storyboard=bool(storyboard),
        continues_audio=continues_audio,
        carries_sound=bool(carries_sound),
        audio_tail_s=audio_tail_s,
        seam_audio_handoff=seam_audio_handoff,
        seam_audio_frames=seam_audio_frames,
        seam_join_match=seam_join_match,
        seam_diagnostics=seam_diagnostics,
        seam_handoff=seam_handoff,
        seam_clown_source=seam_clown_source,
        feather=feather,
        seam_restore=seam_restore,
        ends_on=ends_on,
        ends_on_audio=ends_on_audio,
        ends_feather=ends_feather,
        ends_tail_s=ends_tail_s,
        refine=refine,
        face=face,
        motion_fix=bool(motion_fix),
        redetail=redetail_pass,
        screens=screens,
    )


# ---- timeline ---------------------------------------------------------------

# How a timeline becomes video.
#
# "chained" is the original: every segment is its own generation and they are
# concatenated, so the clip can run to any length and a segment can start from
# the previous one's decoded last frame.
#
# "single" is one generation. The segments stop being separate renders and become
# the shots of one Context-IR description — `[Shot 2] At 00:05.000, ...` — which
# is the format the model documents and was trained on. Nothing is decoded and
# re-encoded in the middle, so there is no seam to carry a frame or a tail across
# and no roundtrip drift; the whole clip's picture and sound are generated at
# once. The price is that everything the pass can only have one of — mode,
# checkpoint, LoRA stack — is now the timeline's rather than the segment's. (The
# seed is the timeline's either way: every pass runs on the one set on the node.)
RENDER_MODES = ("chained", "single")

_HANDLE_PREFIX = {"image": "img", "video": "vid", "audio": "aud"}

# What a card on the strip is. A shot is a generation — everything this module
# was written for. A clip is footage the user already has, cut into the piece
# and played as it is: no prompt, no references, no LoRAs, no sampler.
#
# It is a *card* rather than an asset because it occupies time on the strip. A
# reference clip is something a generation looks at; this one is part of the
# finished video, so it is the same kind of thing a shot is — it has a length,
# a place in the order, and seams on both sides of it.
SEGMENT_KINDS = ("shot", "clip")


def segment_kind(segment):
    """Which kind of card this is. Absent means a shot, which is every card
    written before clips existed."""
    kind = segment.get("kind") or "shot"
    if kind not in SEGMENT_KINDS:
        raise CompileError(f"unknown segment kind {kind!r}")
    return kind


def is_clip(segment):
    return segment_kind(segment) == "clip"


def clip_spec(segment, index):
    """A clip card -> what the graph needs to splice it. Validated here.

    `start`/`duration` are seconds on the source's own timeline, which is what
    both the demuxer and `media.load_video` take. The length is the trim's when
    there is one and the card's stored `duration_s` otherwise — written by the
    UI off the probe route, because a clip's length is a fact about a file and
    this module never touches disk.
    """
    filename = str(segment.get("filename") or "").strip()
    if not filename:
        raise CompileError(f"segment {index + 1}: a clip card names no file")

    trim = _parse_trim(f"clip on segment {index + 1}", "video", segment.get("trim"))
    if trim is not None:
        start, duration = trim[0], trim[1] - trim[0]
    else:
        start, duration = 0.0, _stored_seconds(segment, index)

    spec = {"filename": filename, "start": start, "duration": duration,
            # A clip usually comes with its sound, and a clip chosen for a
            # moment of action is usually wanted for the sound of it too. Off
            # is a deliberate choice — scoring a shot from elsewhere — and is
            # the only state written to the blob.
            "sound": segment.get("sound") is not False}
    # What the UI probed: the file's own pixel size, which is what lets the
    # aspect come off the clip without this module opening it. Absent in a
    # hand-written blob, where the ratio pill decides exactly as it always did.
    # Distinct from `width`/`height`, which `timeline_payloads` stamps on
    # afterwards and which are the size the clip is *conformed to*.
    for key in ("width", "height"):
        try:
            value = int(segment[key])
        except (KeyError, TypeError, ValueError):
            continue
        if value > 0:
            spec[f"source_{key}"] = value
    # The card's framing rides along for the muxer, and the source size is
    # the window's: the canvas that follows a cropped clip follows the crop.
    crop = _parse_crop(f"clip on segment {index + 1}", "video", segment.get("crop"))
    if crop is not None:
        spec["crop"] = framing.to_dict(crop)
        if "source_width" in spec and "source_height" in spec:
            spec["source_width"], spec["source_height"] = framing.size(
                (spec["source_width"], spec["source_height"]), crop)
    return spec


def _stored_seconds(segment, index):
    try:
        seconds = float(segment.get("duration_s") or 0)
    except (TypeError, ValueError) as exc:
        raise CompileError(
            f"segment {index + 1}: a clip's length must be a number of seconds") from exc
    if seconds <= 0:
        raise CompileError(
            f"segment {index + 1}: a clip card needs its length — trim it, or "
            f"re-attach the file so its duration is read"
        )
    return seconds


def clip_size(segments):
    """(width, height) of the first supplied clip that knows its own, or None.

    Which clip: the first on the strip. A piece holding footage at two aspects
    can only be one of them, and the first is the one whose framing the rest is
    cut against.
    """
    for segment in segments:
        if not is_clip(segment):
            continue
        spec = clip_spec(segment, 0)
        if "source_width" in spec and "source_height" in spec:
            return spec["source_width"], spec["source_height"]
    return None


# ---- takes and holds --------------------------------------------------------

# A card that is not in the next render, and what it plays instead.
#
# A piece is built a pass at a time — you write the whole strip, shoot the first
# stretch of it, look at what came back, and only then shoot the next. Two keys
# say that much:
#
#   `hold`  this card is not sampled by the next render
#   `take`  the render this card already has: a file, and what is in it
#
# The four readings fall out of the pair, so there is no third key and no state
# machine. Held with a take is a card playing the film it already has; held with
# none is a card that has not been shot yet and is simply not in this render.
# Unheld is a card that is sampled, whether or not there is an old take sitting
# on it — retaking is the absence of a hold, not a mode.
#
# **A take is a clip.** Everything a kept take needs — spliced into the reel
# rather than sampled, read at its tail by the seam after it, conformed to the
# piece's canvas — is what supplied footage has always done here, and there is
# nothing about a file this pack made that makes it a different kind of file.
# So `rendered_piece` rewrites a kept card into a clip card and the rest of this
# module never learns that takes exist.
#
# **Holds belong to the pass, not the card.** A pass is one generation and there
# is no half of one to hold, so a run of merged cards is held or shot together
# and its take is the pass's. Read off the run's first card, the same place the
# seam flags are read from.
#
# A clip card carries neither: it is played rather than generated, so "not in
# the next render" could only mean "not in the piece", which is what removing it
# is for.


def is_held(segment):
    """Whether this card is out of the next render. Meaningless on a clip."""
    return not is_clip(segment) and bool(segment.get("hold"))


def take_of(segment):
    """This card's kept take — the render it plays instead of being sampled —
    or None.

    Only while the card is held: a take on a card that is in the render is a
    take about to be replaced, which is the whole of what "retake" is.
    """
    take = segment.get("take")
    if not is_held(segment) or not isinstance(take, dict):
        return None
    return take if str(take.get("filename") or "").strip() else None


def is_kept(segment):
    """Whether this card plays a take instead of being sampled."""
    return take_of(segment) is not None


def take_spec(segment, index):
    """A card's kept take -> what the graph needs to splice it, as a clip card.

    A pass was generated with its soundtrack, so a take plays with it. That is
    the one place this differs from a clip card, which has a switch for it: a
    clip's sound is somebody else's and may be the wrong sound for the piece,
    while a take's is the sound this piece generated for exactly these frames.

    A trim or crop set on the card's take rides along unchanged: the card is a
    clip card from here on, and `clip_spec` validates and applies them exactly
    as it does a supplied clip's.
    """
    take = take_of(segment)
    duration = take.get("duration_s")
    try:
        seconds = float(duration or 0)
    except (TypeError, ValueError) as exc:
        raise CompileError(
            f"segment {index + 1}: this card's take does not say how long it is"
        ) from exc
    if seconds <= 0:
        raise CompileError(
            f"segment {index + 1}: this card's take does not say how long it is — "
            f"retake it, or drop the take and shoot the card again")

    card = {"kind": "clip", "filename": str(take["filename"]).strip(),
            "duration_s": seconds,
            "sound": take.get("has_audio") is not False,
            "has_audio": take.get("has_audio") is not False}
    for key in ("width", "height"):
        try:
            value = int(take[key])
        except (KeyError, TypeError, ValueError):
            continue
        if value > 0:
            card[key] = value
    for key in ("trim", "crop"):
        if take.get(key):
            card[key] = take[key]
    return card


def _pin_width(pin, side, rules):
    width = pin.get(f"{side}_frames", 1)
    if type(width) is not int or width not in canvas.feather_grid(rules):
        raise CompileError(f"invalid {side} clip pin window: {width!r}")
    return width


def _pin_source(anchor, source, index, width, audio, rules, require_held):
    if (not isinstance(anchor, dict) or not isinstance(anchor.get("card_id"), str)
            or not anchor["card_id"] or anchor["card_id"] != source.get("card_id")):
        raise CompileError(f"saved clip pin source changed at segment {index + 1}; choose the source again")
    if not is_clip(source):
        if require_held and not is_kept(source):
            raise CompileError(f"lock the adopted take on segment {index + 1} for this render")
        source = {**source, "hold": True}
        if not is_kept(source):
            raise CompileError(f"segment {index + 1} has no adopted clip pin source")
        source = take_spec(source, index)
    expected = clip_spec(anchor, index)
    selected = clip_spec(source, index)
    if (not all(math.isfinite(spec["start"]) and math.isfinite(spec["duration"])
                for spec in (expected, selected))
            or any(expected.get(key) != selected.get(key)
                   for key in ("filename", "start", "duration", "crop"))):
        raise CompileError(f"take, trim or crop changed at segment {index + 1}; choose the clip pin source again")
    if round(selected["duration"] * rules.fps) < width:
        raise CompileError(f"segment {index + 1} has fewer than {width} frames after trimming; shorten the clip pin window")
    if audio and (not selected["sound"] or source.get("has_audio") is False):
        raise CompileError(f"segment {index + 1} has no enabled audio for its clip pin")
    digest = anchor.get("sha256")
    if digest is not None:
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{64}", digest):
            raise CompileError(f"invalid saved clip pin digest at segment {index + 1}")
        selected["pin_sha256"] = digest
    return selected


def seam_pin_plans(data, segments=None, runs=None, *, require_held=False):
    """Validate the authored clip pins and resolve immutable windows for a queue."""
    segments = timeline_segments(data) if segments is None else segments
    if not any(card.get("seam_pin") is not None and not (require_held and is_held(card))
               for card in segments):
        return {}
    if piece_family(data) != h3.ID:
        raise CompileError("saved clip pins require MiniMax H3")
    rules = rules_of(data)
    runs = timeline_runs(data, segments) if runs is None else runs
    positions = {start: position for position, (start, _) in enumerate(runs)}
    identity_counts = Counter(card.get("card_id") for card in segments
                              if isinstance(card.get("card_id"), str) and card["card_id"])
    plans = {}
    for index, target in enumerate(segments):
        pin = target.get("seam_pin")
        if pin is None or (require_held and is_held(target)):
            continue
        mode = pin.get("mode") if isinstance(pin, dict) else None
        identity = target.get("card_id")
        position = positions.get(index)
        if (mode not in ("prepend", "bridge", "loop") or position is None
                or runs[position][1] != index + 1
                or is_clip(target) or not isinstance(identity, str) or identity_counts[identity] != 1):
            raise CompileError(f"segment {index + 1}: a clip pin needs an identified, separate generation card")
        if mode == "loop" and index != len(segments) - 1:
            raise CompileError("a loop closure must remain the last card")
        right = position + 1
        if mode == "loop":
            right = position - 1 if pin.get("loop_target") == "previous" else 0
        neighbors = {"right": right} if mode == "prepend" else {"left": position - 1, "right": right}
        if mode == "prepend" and (pin.get("left") is not None or pin.get("left_audio") is True):
            raise CompileError("a prepend clip pin only has a right source")
        plan = {"mode": mode, "card_id": target["card_id"]}
        for side, neighbor in neighbors.items():
            if not 0 <= neighbor < len(runs) or neighbor == position:
                raise CompileError(f"segment {index + 1}: the {side} clip pin source is missing")
            source_index = runs[neighbor][0]
            donor = segments[source_index]
            identity = donor.get("card_id")
            if not isinstance(identity, str) or identity_counts[identity] != 1:
                raise CompileError(f"segment {index + 1}: the {side} clip pin source has no unique identity")
            width = _pin_width(pin, side, rules)
            audio = pin.get(f"{side}_audio", False)
            if type(audio) is not bool:
                raise CompileError(f"invalid {side} clip pin audio switch")
            selected = _pin_source(pin.get(side), donor, source_index, width, audio, rules, require_held)
            plan[side] = {"card_id": donor["card_id"], "index": source_index, "clip": selected,
                          "frames": width, "audio": audio}
        plans[index] = plan
    return plans


def segment_seed(segment, index):
    """This card's own seed, or None for the piece's.

    Absent is the default and means the number on the node: a piece is one look
    and the seed is the handle on it. A card that carries one is a card that was
    retaken until it came out right, and the number that made it is a fact about
    that take rather than about the piece.
    """
    raw = segment.get("seed")
    if raw is None or isinstance(raw, str) and not raw.strip():
        take = segment.get("take")
        has_take = isinstance(take, dict) and bool(str(take.get("filename") or "").strip())
        if not (is_held(segment) or has_take):
            return None
        for value in (segment.get("inherited_seed"), take.get("seed") if has_take else None):
            if type(value) is int and value >= 0:
                return value
        return None
    if type(raw) is bool or isinstance(raw, float) and not raw.is_integer():
        raise CompileError(f"segment {index + 1}: seed must be a whole number")
    try:
        seed = int(raw)
    except (TypeError, ValueError) as exc:
        raise CompileError(
            f"segment {index + 1}: seed must be a whole number") from exc
    if seed < 0:
        raise CompileError(f"segment {index + 1}: seed cannot be negative")
    return seed


def rendered_piece(data, *, selected_clips=None):
    """The piece as the next render will make it: holds resolved, takes spliced.

    Two rewrites, run by run, both of them the strip's own state said in the one
    vocabulary the rest of this module has:

    - a **kept** pass becomes a single clip card of its take, because that is
      what it is — footage this piece already has;
    - a **held** pass with no take is dropped, because there is nothing to play
      and nothing is being generated.

    A strip where every card is kept is not refused: it samples nothing and
    writes the piece out of the takes it already has, which is exactly the
    gesture that finishes a piece shot a pass at a time.

    Run by run rather than card by card: a pass is one generation and its take
    is one file, so rewriting a merged run card by card would splice the same
    take once per card.

    The incoming seam is dropped from a rewritten card. A kept take is film that
    already exists and the cut in front of it is already in it, so the flags that
    described how it was generated have nothing left to describe — and a live
    seam in front of a clip means the other thing entirely (the pass behind it
    ends on the clip's opening frame), which is not what the strip was saying.
    The seam *after* it is untouched and goes on working: the next pass inherits
    its first frame from the take's tail exactly as it would from a pass's.

    Each rendered card carries `card_no`, its 1-based number on the strip the
    user is looking at, so an error about it names the card they can go and open
    rather than the position it happens to occupy in a shortened render.

    Returns `data` itself when nothing is held, so a strip that has never
    touched any of this compiles to exactly what it always did.
    """
    data = as_piece(data)
    segments = timeline_segments(data)
    if selected_clips is not None:
        if not isinstance(selected_clips, list) or any(not isinstance(card_id, str) for card_id in selected_clips):
            raise CompileError("invalid selected render clip list")
        selected_clips = set(selected_clips)

    def include(segment):
        return not is_clip(segment) or selected_clips is None or segment.get("card_id") in selected_clips

    pin_plans = seam_pin_plans(data, segments, require_held=True)
    if pin_plans:
        data = {**data, "_validated_pin_render": True}
    if not any(is_held(segment) or not include(segment) for segment in segments):
        return data

    runs = timeline_runs(data, segments)
    pin_sources = {source["card_id"] for plan in pin_plans.values()
                   for side in ("left", "right") if (source := plan.get(side))}
    rendered = []
    clown_sources = {s["seam_clown_source"] for s in segments
                     if s.get("seam_handoff") == "clown"
                     and isinstance(s.get("seam_clown_source"), str)}
    # Where each card of the strip ended up in the render, so a seam naming one
    # can be pointed at it afterwards. A dropped card has no entry, which is the
    # whole of the test below. Every card of a kept run maps to the one clip
    # that stands in for it: a seam reaching into a merged run lands on the pass
    # that produces its frames, and a take is that pass.
    place = {}
    for start, end in runs:
        head = segments[start]
        if not include(head):
            continue
        if not is_held(head):
            choice = _guide_head_choice(data, segments, start, end)
            # The previous card means its original strip position. A held
            # pass without a take disappears below, but cannot change this
            # baseline to an older card, even with a different motion source.
            if (choice is None and start and start - 1 not in place and piece_family(data) == h3.ID
                    and not is_clip(head) and head.get("continue")
                    and head.get("seam_handoff") == "clown"
                    and head.get("seam_clown_source") == CLOWN_PREVIOUS):
                raise CompileError(
                    f"segment {start + 1}: The immediately preceding card has no video "
                    "for the Clown baseline. Generate it or keep its take first.")
            first = len(rendered)
            for index in range(start, end):
                place[index] = len(rendered)
                rendered.append({**segments[index], "card_no": index + 1})
            if selected_clips is not None and is_clip(head) and start - 1 not in place:
                # A supplied clip lands its seam on the original previous pass.
                # A gap left by an omitted card must leave that seam inactive.
                rendered[first].pop("continue", None)
                rendered[first].pop("continue_audio", None)
            if choice and start - 1 not in place:
                raise CompileError(f"segment {start + 1}: The previous guided card has no take. "
                                   "Generate it first or turn off the BFS head.")
            _rebase_seam(rendered[first], segments, start, first, place, guide_choice=choice)
            _rebase_storyboard(rendered[first], data, segments, start, place)
            continue
        if is_kept(head):
            for index in range(start, end):
                place[index] = len(rendered)
            kept = {**take_spec(head, start), "card_no": start + 1}
            if end == start + 1 and piece_family(data) == h3.ID and _guide_head_donor(segments, start):
                kept["_guided_take"] = True
                if head.get("card_id"):
                    kept["card_id"] = head["card_id"]
            if head.get("card_id") in pin_sources:
                kept["card_id"] = head["card_id"]
            # Kept merged passes represent all their cards. Preserve these
            # identities only when a Clown baseline actually refers to one.
            identities = [s.get("card_id") for s in segments[start:end]
                          if s.get("card_id") in clown_sources]
            if identities:
                kept["_clown_card_ids"] = identities
            rendered.append(kept)
        # ...and a held pass with no take is not in this render at all.

    if not rendered:
        raise CompileError(
            "every card on this strip is held with nothing to play, so there is "
            "nothing to render — put one back in the render to shoot it")

    # A rewritten card is a clip, and a strip holding one is never a single
    # pass. The runs above were read off the strip as the user set it, so the
    # merging that survived the rewrite is already written on the cards.
    return {**data, "segments": rendered, "render": "chained"}


def varied_piece(data, seed):
    """The piece with every `{a|b|c}` chosen, for the render `seed` runs on.

    Chosen here, on the piece, rather than in `compile_request`: a request is
    the segment node's cache key and the seed is deliberately kept out of it
    (see `_chained_request`), so the choice has to be written into the text
    before a request exists — and a text with nothing to choose is left as the
    bytes it was, so a card without a group keeps the cache entry it had.

    A card chooses on its own seed where it has one and the piece's otherwise,
    the same rule the sampler follows, keyed by its number on the strip so the
    choice holds still while other cards are held back. The piece's own fields
    — the standing prompt, the soundscape, the score — choose once, as the
    piece: a standing description that changed at every cut would not be
    standing. Runs after `rendered_piece`, which is where `card_no` comes from.

    A reference the sentence wrote inside an alternative the seed passed over
    is muted for this render. Everything live in a card's `assets` is encoded
    whether the prompt names it or not, so `{@img-1|@img-2}` would otherwise
    choose the words and send both pictures — and a file the user put in the
    sentence is only in the shot while the sentence keeps it. A cast member
    passed over needs nothing here: `compile_request` cuts an uncited subject
    and their files with them, off the chosen text.

    Returns `data` itself when nothing in it varies. The refiner never sees
    this: it is handed the groups as typed and asked to keep them.
    """
    data = as_piece(data)
    piece = variations.vary_mapping(data, seed, "piece")
    cast_before = timeline_cast(data) if data.get("subjects") else []
    cast_after = timeline_cast(piece) if piece.get("subjects") else []
    usage_changed = any(before.usage_rules != after.usage_rules
                        for before, after in zip(cast_before, cast_after))
    global_before, global_after = _cited_texts(data), _cited_texts(piece)
    segments = timeline_segments(data)
    chosen = []
    changed = False
    for index, segment in enumerate(segments):
        own = segment_seed(segment, index)
        card = int(segment.get("card_no") or index + 1)
        card_seed = seed if own is None else own
        varied = variations.vary_mapping(segment, card_seed, card)
        override = card_global_overrides(segment)
        if override is not None:
            chosen_override = variations.vary_mapping(override, card_seed, card)
            if chosen_override is not override:
                varied = {**varied, "global_overrides": {**chosen_override, "enabled": True}}
        if varied is not segment or usage_changed or piece is not data:
            inherited_before = inherited_prompt_inputs(data, segment)
            inherited_after = inherited_prompt_inputs(piece, varied)
            if override is None:
                passed = variations.passed_over(segment, varied, HANDLE_RE)
                before_texts = _cited_texts(inherited_before, global_before)
                after_texts = _cited_texts(inherited_after, global_after)
            else:
                passed = set()
                inherited_before = _without_legacy_card_refinement(inherited_before)
                inherited_after = _without_legacy_card_refinement(inherited_after)
                before_texts = _cited_texts(
                    _card_with_global_audio(inherited_before, override),
                    (_without_prompt_audio(override["prompt"]),))
                after_texts = _cited_texts(
                    _card_with_global_audio(inherited_after, chosen_override),
                    (_without_prompt_audio(chosen_override["prompt"]),))
            before_texts += _usage_texts(inherited_before, subjects.cited(cast_before, before_texts))
            after_texts += _usage_texts(inherited_after, subjects.cited(cast_after, after_texts))
            passed |= ({h for text in before_texts for h in _asset_citations(text)}
                       - {h for text in after_texts for h in _asset_citations(text)})
            if passed:
                varied = dict(varied)
                varied["assets"] = [
                    {**asset, "enabled": False}
                    if isinstance(asset, dict)
                    and asset.get("role", "reference") == "reference"
                    and asset.get("handle") in passed
                    else asset
                    for asset in (varied.get("assets") or [])]
        changed = changed or varied is not segment
        chosen.append(varied)
    if not changed:
        return piece
    return {**piece, "segments": chosen}


def _rebase_seam(card, segments, start, first, place, *, guide_choice=None):
    """Point a live card's seam at the card it names, in a shortened render.

    Two things go wrong when a render holds cards back, and both are silent.

    A seam inherits from *the card in front of it*, which the payloads read as
    "the payload before this one" — so with the cards between them dropped, a
    card shot by itself continues from whatever happens to precede it in the
    shortened render. Shooting card 6 with cards 4 and 5 not yet shot had it
    open on card 3's last frame and say nothing about it. There is no right
    answer to reach for there: the frames it should continue from do not exist
    yet, so this refuses, and the two ways out — shoot the card in front first,
    or cut the seam and start fresh — are the two things the user actually
    means. Shooting out of order is exactly as free as the cuts allow, which is
    the rule anyone building this way already has in their head.

    And `continue_from` is a number on the strip, read against a position in the
    render. Those are the same number until something earlier is dropped, after
    which a card naming its source silently inherits from a different one. It is
    rewritten here to the position the source actually landed at.

    Nothing is checked on the first card of the strip, on a clip, or on a card
    whose seam is off: the flags there are leftovers from reordering rather than
    a statement, which is how `timeline_payloads` reads them too.
    """
    head = segments[start]
    if not start or is_clip(head):
        return
    if not (guide_choice is None and head.get("continue") or head.get("continue_audio")):
        return
    source = _continue_source(head.get("continue_from"), start)
    if source is None:
        source = start - 1
    if source not in place:
        raise CompileError(
            f"segment {start + 1} continues from segment {source + 1}, which is "
            f"not in this render — it is held with nothing to play. Shoot "
            f"segment {source + 1} first, or turn off the seam in front of "
            f"segment {start + 1} to start it on nothing."
        )
    # Absent means "the card in front of me", which is what the source is
    # whenever it landed immediately behind: saying it again would say nothing.
    if place[source] == first - 1:
        card.pop("continue_from", None)
    else:
        card["continue_from"] = place[source] + 1


def _rebase_storyboard(card, data, segments, start, place):
    """Write the storyboard a live card gets, as card numbers in a shortened
    render.

    The piece's setting and the card's own list are both statements about the
    strip, and `timeline_payloads` reads them against the render — so with
    cards held back, "the shot in front of it" would be whatever landed there
    and a named card would be a different one. Resolved here onto the render's
    own numbering, the way `_rebase_seam` resolves a seam's source.

    A named card that is not in the render is refused, for the seam's reason:
    the frames do not exist yet, and the two ways out are the two things the
    user means. "Every shot so far" is not refused — it means the shots that
    exist, and a held card with nothing to play is not one of them.
    """
    if not start or is_clip(segments[start]) \
            or not registry.STORYBOARD.get(piece_family(data)):
        return
    own = _storyboard_cards(segments[start], start)
    if own is not None:
        indices = own
        missing = [index for index in indices if index not in place]
        if missing:
            raise CompileError(
                f"segment {start + 1}'s storyboard shows segment "
                f"{missing[0] + 1}, which is not in this render — it is held "
                f"with nothing to play. Shoot segment {missing[0] + 1} first, "
                f"or take it off segment {start + 1}'s storyboard."
            )
    else:
        policy = storyboard_policy(data)
        if policy is None:
            return
        if policy == "previous":
            if start - 1 not in place:
                raise CompileError(
                    f"segment {start + 1} is shown a storyboard of the shot in "
                    f"front of it, segment {start}, which is not in this render "
                    f"— it is held with nothing to play. Shoot segment {start} "
                    f"first, or turn the storyboard off for segment {start + 1}."
                )
            indices = [start - 1]
        else:
            indices = [index for index in range(start) if index in place]
    numbers = sorted({place[index] + 1 for index in indices})
    card["storyboard"] = numbers or False


def render_mode(data):
    """Which of `RENDER_MODES` a timeline blob asks for. Absent means chained."""
    mode = data.get("render") or "chained"
    if mode not in RENDER_MODES:
        raise CompileError(f"unknown render mode {mode!r}")
    return mode


def timeline_runs(data, segments=None):
    """The segments as passes: `[(start, end), ...]`, half-open, in play order.

    A segment carrying `merge` is generated in the same pass as the one before
    it, so a pass is a maximal run of them. The flag is ignored on the first
    segment — there is nothing in front of it to merge into — exactly as the
    seam flags are, and for the same reason.

    This is where the two render modes turn out to be the same thing. No merge
    flags is one pass per segment, which is what "chained" meant; the flag on
    every segment but the first is one pass over all of them, which is what
    "single" meant. Everything in between is what a whole-timeline switch had
    no way to say: a strip that runs shots 2-4 as one generation and chains the
    rest, so a pass can hold a cut the model draws itself while the piece as a
    whole keeps the length and the seams only chaining can give it.

    `render: "single"` still wins outright, so a timeline saved before the flags
    existed opens as the one pass it was saved as.
    """
    if segments is None:
        segments = timeline_segments(data)
    # A clip is not generated, so it cannot share a generation. Checked before
    # the runs are built rather than dropped quietly: merging is the statement
    # that two cards are one sampler pass, and a strip that silently ignored it
    # would price itself wrong on the bar and refuse at the graph instead.
    for index, segment in enumerate(segments):
        if not is_clip(segment):
            continue
        if index and segment.get("merge"):
            raise CompileError(
                f"segment {index + 1} is a supplied clip, so it is not generated "
                f"and cannot share a generation with the segment before it"
            )
        if index + 1 < len(segments) and segments[index + 1].get("merge"):
            raise CompileError(
                f"segment {index + 2} is merged into segment {index + 1}, which is "
                f"a supplied clip — there is no generation there to merge into"
            )
    if render_mode(data) == "single":
        if any(is_clip(segment) for segment in segments):
            raise CompileError(
                "this timeline holds supplied footage, which is played rather "
                "than generated — so it cannot be rendered as one pass. Chain "
                "it instead."
            )
        return [(0, len(segments))]
    runs = []
    for index, segment in enumerate(segments):
        if index and segment.get("merge"):
            runs[-1][1] = index + 1
        else:
            runs.append([index, index + 1])
    return [(start, end) for start, end in runs]


def timeline_windows(data, segments=None, runs=None):
    """Where every pass lands in the finished piece — one `Window` per run.

    The piece is its passes laid end to end, and this is the arithmetic that
    says where each one starts. Two frame counts, and the difference between
    them is the whole reason this is not a running sum of durations:

    - `at`/`frames` are what the pass **delivers** — its place in the file the
      muxer writes, which is what a soundtrack is laid against.
    - `sampled_at`/`sampled` are what it **generates**, which is wider at both
      ends by the seams it re-makes and `MiniMaxH3Reel` then trims off.

    A feathered seam re-generates the run it inherits at the head of the pass,
    and those frames cover the same instants as the tail of the pass in front
    — so `sampled_at` is `at` minus the head blend, in piece time, not a
    separate clock. That is what lets supplied sound cross a seam without a
    join in it: both passes are handed the same stretch of the same track for
    the frames they share, so the overlap agrees by construction instead of
    being crossfaded afterwards.

    Mirrors `state.passWindows`.
    """
    if segments is None:
        segments = timeline_segments(data)
    if runs is None:
        runs = timeline_runs(data, segments)

    rules = rules_of(data)
    windows = []
    at = 0
    for position, (start, end) in enumerate(runs):
        seconds = sum(_duration_seconds(segment) for segment in segments[start:end])
        head = segments[start]
        # A clip is played, not sampled, so its length is its own — there is no
        # 17n+5 grid to snap it to and snapping would price the strip wrong on
        # the bar. A clip is always a run of one, so this is the whole pass.
        if is_clip(head):
            frames = round(seconds * rules.fps)
            windows.append(Window(at=at, frames=frames, sampled_at=at,
                                  sampled=frames, clip=True))
            at += frames
            continue

        sampled = canvas.frames_for_seconds(seconds, rules)
        # A feathered seam re-generates its inherited run at the head of the pass
        # and trims it off after decode, so those frames are sampled but never
        # delivered. Only between passes: a seam inside one does not exist. Read
        # leniently — a bad feather is `compile_request`'s to refuse, with the
        # frame count in hand to say why.
        lead = _blend(head) if position and head.get("continue") else 0
        guide_choice = _guide_head_choice(data, segments, start, end)
        guide_head = 0
        if guide_choice is not None:
            available = windows[-1].frames if windows else 0
            limit = min(guide_choice, max(available, 0))
            guide_head = max(width for width in GUIDE_HEAD_WIDTHS if width <= limit)
            lead = guide_head
            if guide_head:
                sampled += guide_head + _guide_head_padding(guide_head)
        # ...and the blend at the far end, which a clip in front of this pass
        # owns: those frames are re-generated at this pass's tail and trimmed
        # off it, so they are sampled and never delivered just the same.
        after = segments[end] if end < len(segments) else None
        tail = _blend(after) if after is not None and is_clip(after) \
            and after.get("continue") else 0
        if isinstance(pin := head.get("seam_pin"), dict):
            # For an editing/readout route a stale or half-written pin may be
            # on the card. The queue validates before pricing the real run.
            grid = canvas.feather_grid(rules)
            lead = pin.get("left_frames", 1) if pin.get("left") else 1
            tail = pin.get("right_frames", 1)
            lead = lead if type(lead) is int and lead in grid else 1
            tail = tail if type(tail) is int and tail in grid else 1
            lead = lead if lead > 1 else 0
            tail = tail if tail > 1 else 0

        delivered = sampled - lead - tail - _guide_head_padding(guide_head)
        windows.append(Window(at=at, frames=delivered,
                              sampled_at=at - lead, sampled=sampled, clip=False))
        at += delivered
    return windows


@dataclass(frozen=True)
class Window:
    """One pass's place in the finished piece, in frames. See `timeline_windows`."""
    at: int             # first delivered frame, on the piece's clock
    frames: int         # how many it delivers
    sampled_at: int     # first *generated* frame — `at` less the head blend
    sampled: int        # how many it generates, seams included
    clip: bool          # supplied footage, which generates nothing


def timeline_frames(data, segments=None, runs=None):
    """The frames the finished clip holds: every pass's own, less what each seam
    re-generates and `MiniMaxH3Reel` then trims off before writing the pass out.

    Counted per pass rather than per card because a pass is what gets snapped to
    the 17n+5 grid — a run of three five-second cards is one 362-frame generation,
    not three 120-frame ones, and summing the cards would be wrong by the
    rounding on each. This is the quantity `MAX_TIMELINE_FRAMES` bounds, and the
    one the cost line shows; mirrors `state.timelineFrames`.
    """
    return sum(window.frames
               for window in timeline_windows(data, segments, runs))


def _blend(segment):
    """A seam's width as frames re-generated and then dropped. Read leniently —
    a bad feather is `compile_request`'s to refuse, with the frame count in
    hand to say why."""
    try:
        width = int(segment.get("feather") or 1)
    except (TypeError, ValueError):
        return 0
    return width if width > 1 else 0


def _duration_seconds(segment):
    """A card's length, defaulting the way `compile_request` defaults it.

    A clip's is not a setting: it is the window of the file that plays, so the
    trim decides it and the pill on the card only reports it.
    """
    if is_clip(segment):
        spec = clip_spec(segment, 0)
        return spec["duration"]
    try:
        return float(segment.get("duration_s", 6) or 0)
    except (TypeError, ValueError) as exc:
        raise CompileError("duration_s must be a number of seconds") from exc


def _join_prompt(global_prompt, segment_prompt, *, bfs=False):
    """The global prompt in front of the segment's own.

    Separate paragraphs rather than a comma splice: the global prompt is a standing
    description of the piece and the segment's is what happens in this shot, and
    running them together as one sentence reads as one clause qualifying the
    other. The only `@handles` with meaning in the global prompt are the
    reference pool's: citing one there injects the asset into every segment
    (see `cited_pool`), so `_substitute` finds it attached wherever the join
    lands. A segment-asset handle stays what it always was — a name that means
    a different file in every card, and prose to this pass.
    """
    if bfs:
        global_prompt = contextir.without_bfs_trigger(global_prompt)
        segment_prompt = contextir.without_bfs_trigger(segment_prompt)
    global_body, global_sections = contextir.split_sections(global_prompt)
    segment_body, segment_sections = contextir.split_sections(segment_prompt)
    # The global field is a separate contribution even when both end up in
    # detailed_description. Finish it before its boundary disappears in a join.
    global_body = terminal_period(global_body)
    if global_sections or segment_sections:
        merged = {name: terminal_period(value) for name, value in global_sections.items()}
        for name, value in segment_sections.items():
            merged[name] = contextir.join_paragraphs(merged.get(name), terminal_period(value))
        return contextir.join_paragraphs(
            *(f"{name}: {value}" for name, value in merged.items()),
            "detailed_description: " + contextir.join_paragraphs(global_body, segment_body))
    parts = [p for p in (terminal_period(global_prompt.strip()), str(segment_prompt or "").strip()) if p]
    return "\n\n".join(parts)


def merge_loras(global_entries, segment_entries):
    """The timeline's LoRAs plus a segment's own, as one stack.

    Global first, then the segment's, so a turbo LoRA meant for the whole piece
    is patched before anything a single shot adds. A segment naming a LoRA the
    timeline already carries replaces it rather than stacking a second copy of
    the same weights at two strengths — the more specific entry is the one the
    user was editing when they set it.

    Trigger words follow the entries, because `collect_triggers` walks whatever
    `active_loras` returns and this is what it will be handed.
    """
    segment_entries = list(segment_entries or [])
    named = {e.get("name") for e in segment_entries if isinstance(e, dict)}
    kept = [e for e in (global_entries or [])
            if isinstance(e, dict) and e.get("name") not in named]
    return kept + segment_entries


def timeline_pool(data):
    """The timeline's own reference pool, validated: assets any segment may cite.

    Attached once, on the timeline, and injected into exactly the segments
    whose text cites the asset's handle. Cited per segment, a character sheet
    rides into shots 2 and 5 and no other; cited in the *global prompt*, the
    join carries the citation into every segment, which is the attach-once,
    applies-everywhere gesture. Injection stays cite-gated rather than
    unconditional because an uncited reference is not free: it forces the
    segment onto the Ref2VA checkpoint (refusing any keyframe segment
    outright), costs packed-sequence rows through every sampling step, and
    would put the whole pool into every segment's cache key.

    Only references: a keyframe is a fact about one segment's opening or
    closing frame, so a pool entry claiming a frame role is a mistake, not a
    feature to resolve.
    """
    # A lone generation's `assets` are its own keyframes and references, not a
    # pool — lifted first so an old blob reaching here through the refine route
    # is refused for nothing.
    raw = as_piece(data).get("assets")
    if not raw:
        return []
    pool = _parse_assets(raw)
    for asset in pool:
        if asset.role != "reference":
            raise CompileError(
                f"@{asset.handle}: a timeline-level asset is a reference any "
                f"segment can cite — a {asset.role.replace('_', ' ')} belongs "
                f"to one segment, so attach it there"
            )
    return pool


def timeline_cast(data):
    """The piece's cast, validated for shape. Empty where nobody declared one.

    Piece-level for the same reason the pool is: Anna is Anna in shot 1 and in
    shot 9, and a cast held per card would be nine unrelated Annas. What is per
    card is which of them walk on — a shot carries the subjects its own text
    cites, and `<Subject N>` is numbered off that.
    """
    try:
        return subjects.parse(as_piece(data).get("subjects"), piece_family(data))
    except subjects.SubjectError as exc:
        raise CompileError(str(exc)) from exc


def cited_pool(pool, request, extra_texts=(), cast=(), family_grammar=None):
    """Which pool assets this segment's text cites, in pool order.

    The texts scanned cover the prompt, the refined reference sections and
    the two audio fields. Supplying a grammar selects the effective body and
    applicable sections rather than both versions of the prompt. A citation anywhere in them is what
    carries the asset into this segment's generation — and since the chained
    prompt already holds the global prompt joined in front, a citation *there*
    is a citation in every segment, which is the whole "attach once, applies
    everywhere" gesture. `extra_texts` is for callers whose request does not
    carry those global fields yet (one pass joins them later).
    """
    if not pool:
        return []
    found = _reference_citations(request, extra_texts, cast, family_grammar)
    return [asset for asset in pool if asset.handle in found
            or any(panel.handle in found for panel in asset.panels)]


def _reference_citations(request, extra_texts, cast, family_grammar, pattern=HANDLE_RE):
    texts = _cited_texts(request, extra_texts, family_grammar)
    found = set(subjects.speaking(texts))
    for text in texts:
        found.update(_asset_citations(text, pattern))
    # A subject citation is a citation of every file behind it: writing `@anna`
    # is the whole gesture, and it would be a strange one that made you name them
    # photographs beside them. Only the files a subject is *made of* — the clip
    # somebody is replaced in comes along too, because the replacement is stated
    # against it.
    cast_pattern = subjects.citation_re(cast)
    if cast_pattern is not None:
        named = set()
        for text in texts:
            named.update(match[1] for match in subjects.prose_matches(cast_pattern, text))
        for subject in cast:
            if subject.handle in named:
                usage = _usage_texts(request, [subject])
                # Minus the plates whose word the prose does not say: a member
                # with a sheet per costume brings the one the sentence dressed
                # them in. See `subjects.asleep`.
                found.update(h for h in subject.files
                             if h not in subjects.asleep(subject, texts + usage))
                # `update`, not `add`: this is a list of clips now, and adding
                # the tuple itself put an object in a set of handles that
                # matched nothing — so a subject standing in for somebody across
                # two clips carried neither of them into the segment, and the
                # generation was refused for a file the citation should have
                # brought with it.
                found.update(subject.replaces)
                found.update(h for text in usage for h in _asset_citations(text, pattern))
                found.update(subjects.speaking(usage))
    return found


def _cited_texts(request, extra_texts=(), family_grammar=None):
    """Every text of a request a citation counts in — see `cited_pool`."""
    texts = [str(request.get("prompt") or "")] if family_grammar is None else []
    texts += [str(request.get("soundscape") or ""), str(request.get("music") or "")]
    texts.extend(str(text or "") for text in extra_texts)
    if family_grammar is not None:
        body, sections = prompt_parts(request, family_grammar)
        texts.extend((body, *sections.values(),
                      *(refined_sections(request, family_grammar) or {}).values()))
    owned = request.get("prompt_sections")
    if family_grammar is None and isinstance(owned, dict):
        texts.extend(str(text or "") for name, text in owned.items()
                     if name != "retention_analysis" or not isinstance(request.get("retention_blocks"), list))
    blocks = request.get("retention_blocks")
    if isinstance(blocks, list):
        texts.extend(str(block.get("text") or "") for block in blocks
                     if isinstance(block, dict) and block.get("type") == "text")
    refined = request.get("refined")
    if family_grammar is None and isinstance(refined, dict) and refined.get("enabled") is not False:
        texts.append(str(refined.get("body") or ""))
        sections = refined.get("sections")
        if isinstance(sections, dict):
            texts.extend(str(text or "") for text in sections.values())
    return texts


def cast_loras(cast, request, extra_texts=(), family_grammar=None):
    """The LoRAs the members this segment cites wear, in cast order.

    A LoRA hung on a person goes on with them: patched onto the shots their
    name is written into and no other, with its trigger words in front of
    those shots' prompts. Read off the same texts a citation of their pictures
    is read off, so the two cannot disagree about which shots they are in.
    Merged into the shot's stack by the caller — between the piece's and the
    shot's own, so a shot that names the same file at another strength is the
    more specific entry and wins, the rule `merge_loras` already applies.

    Here at request-building time rather than in `compile_request`, because
    the segment node patches straight off `request["loras"]` and the request
    is its cache key: the stack has to be whole before either reads it.
    """
    if not cast:
        return []
    texts = _cited_texts(request, extra_texts, family_grammar)
    return [dict(entry) for subject in subjects.cited(cast, texts)
            for entry in subject.loras]


def _structural_timeline_asset(item):
    if (item.get("role") or "reference") != "reference" or item.get("handle") == STORYBOARD_HANDLE:
        return True
    kind, takes, track = item.get("kind"), item.get("takes"), item.get("track")
    return (kind == "video" and track != "sound" and takes in ("camera", "edit", "continue")) \
        or ((kind == "audio" or (kind == "video" and track == "sound")) and takes == "copy")


def _timeline_reference_assets(pool, request, extra_texts, cast, family_grammar):
    """Select references from the current prose without changing saved attachments."""
    handles = _reference_citations(request, extra_texts, cast, family_grammar)
    own = request.get("assets")
    if own is not None and not isinstance(own, list):
        return own  # Let the existing asset validator report malformed requests.
    own = own or []
    named = {item.get("handle") for item in own if isinstance(item, dict)}
    shared = [_asset_dict(asset) for asset in pool if asset.handle not in named]
    structural = {id(item) for item in own if isinstance(item, dict)
                  and _structural_timeline_asset(item)}

    def parts(item):
        panels = item.get("panels")
        return [item, *(panel for panel in panels if isinstance(panel, dict))] \
            if isinstance(panels, list) else [item]

    def matches(item):
        return id(item) in structural or any(part.get("handle") in handles for part in parts(item))

    # Retention prose and replacement captures may name a second file. Only
    # follow those links once the owning attachment is in this shot.
    remaining = [item for item in shared + own if isinstance(item, dict)
                 and item.get("enabled") is not False]
    while remaining:
        selected = [item for item in remaining if matches(item)]
        if not selected:
            break
        for item in selected:
            remaining.remove(item)
            for part in parts(item):
                for key in ("description", "usage_rules"):
                    handles.update(_asset_citations(str(part.get(key) or "")))
                origin = part.get("replacement_origin")
                if isinstance(origin, dict) and isinstance(origin.get("handle"), str):
                    handles.add(origin["handle"])

    result = [item for item in shared if matches(item)] + [
        item for item in own if not isinstance(item, dict) or matches(item)]
    return result if result or request.get("assets") is not None else None


def _inject_pool(pool, request, extra_texts=(), cast=(), family_grammar=None):
    """The cited pool assets, merged in front of the segment's own list.

    In front, so a reference shared by several segments keeps the low ordinals
    and the same `<Picture N>` wherever the citing sets agree. A segment whose
    own list already uses a cited handle keeps its own — the more specific
    entry is the one the user was editing, the same rule `merge_loras` applies
    to a shadowed name.
    """
    if family_grammar is not None:
        return _timeline_reference_assets(pool, request, extra_texts, cast, family_grammar)
    cited = cited_pool(pool, request, extra_texts, cast)
    if not cited:
        return request.get("assets")
    own = list(request.get("assets") or [])
    named = {item.get("handle") for item in own if isinstance(item, dict)}
    inject = [_asset_dict(asset) for asset in cited if asset.handle not in named]
    return inject + own if inject else own


# The fields a piece owns and a shot does not — the whole of the old
# creator/timeline split, written down as a list. A lone generation kept all of
# these inline because it had nowhere else to keep them; a piece holds them once
# and every shot on the strip is held to them. Mirrors `state.PIECE_FIELDS`.
# `models_spare` and `sampling_spare` are the odd ones out and are here for one
# reason: they are fields of the piece, so a v1 blob being lifted must carry
# them up with the rest. They are the weights and the sampler row this piece has
# for the families it is *not* on — the node's memory, so switching
# architectures does not mean re-picking six files and re-dialling a row each
# way — and nothing on this side ever reads either.
PIECE_FIELDS = ("family", "aspect", "aspect_source", "short_edge", "upscale",
                "sample_edge", "refine_denoise", "refine_upscaler", "refine_steps",
                "face_schema", "models",
                "models_spare", "upscale_models", "turbo",
                "output_prefix", "subjects", "sampling", "sampling_spare",
                "hybrid_windows", "hybrid_director_action")

# What only a lone generation ever carried at the top level. Used to tell a
# version-1 `creator_data` blob from a fresh node's "{}" — which is an empty
# piece and must not become a shot nobody wrote.
_LONE_SHOT_KEYS = ("prompt", "assets", "loras", "duration_s", "checkpoint",
                   "refined", "soundscape", "music", "prompt_sections",
                   "retention_blocks", "retention_overrides", "aligned_guide")

# A workflow boundary, never a low-level resolved render request. Old global
# switches and card string overrides start OFF once; saved new choices survive.
FACE_SCHEMA = 1


def _face_current(piece):
    marker = piece.get("face_schema")
    return type(marker) in (int, float) and marker == FACE_SCHEMA


def _migrate_faces(piece):
    if not isinstance(piece, dict) or not isinstance(piece.get("segments"), list):
        return piece
    if _face_current(piece):
        return piece
    migrated = dict(piece)
    old = piece.get("face") if isinstance(piece.get("face"), dict) else {}
    migrated.pop("face", None)
    migrated["face_schema"] = FACE_SCHEMA
    migrated["segments"] = []
    for raw in piece["segments"]:
        if not isinstance(raw, dict) or raw.get("kind") == "clip":
            migrated["segments"].append(raw)
            continue
        segment = dict(raw)
        knobs = raw.get("face") if isinstance(raw.get("face"), dict) else old
        segment["face"] = {"on": False,
                           "canvas": knobs.get("canvas", DEFAULT_FACE_CANVAS),
                           "denoise": knobs.get("denoise", DEFAULT_FACE_DENOISE)}
        migrated["segments"].append(segment)
    return migrated


def as_piece(data):
    """A version-1 `creator_data` blob, read as the one-shot piece it always was.

    Every workflow saved while the Creator and the Timeline were two nodes holds
    one of these, so this is not a migration that runs once — it runs on every
    load of every one of those workflows, for good. It is the exact inverse of
    the split `PIECE_FIELDS` names and nothing else: those fields move up, and
    what is left is the shot.

    Idempotent. A blob that already has a strip is returned unchanged, so the
    entry points below can each ask without anyone having to track who asked
    first. A v2 blob always writes `segments` (possibly empty), which is what
    makes the absence of that key a reliable answer rather than a guess.

    Three placements are the whole of the care needed here:

    - `prompt` goes to the shot, never to the piece. A piece's prompt is the
      standing description every shot inherits, and promoting one shot's text to
      it would change what a *second* shot generates the moment one is added.
    - `assets` goes to the shot too. At piece level the key means the reference
      pool — reference role only, cited by handle — and a keyframe cannot live
      there; `timeline_pool` refuses one outright.
    - `models` is emitted even when the blob carried none, so a lifted creator
      goes on routing the way it ran. The empty piece routes to Ref2VA by
      preference, and a blob that rendered on `auto` must not quietly change
      weights by being opened.
    """
    if not isinstance(data, dict) or isinstance(data.get("segments"), list):
        return _migrate_faces(data)
    if data.get("version") != 1 and not any(key in data for key in _LONE_SHOT_KEYS):
        return data

    shot = dict(data)
    shot.pop("version", None)
    piece = {"version": 2, "prompt": "", "models": {}}
    if "project_id" in shot:
        piece["project_id"] = shot.pop("project_id")
    for field in PIECE_FIELDS:
        if field in shot:
            piece[field] = shot.pop(field)
    piece["segments"] = [shot]
    return _migrate_faces(piece)


def _refmod_space(family):
    """The latent space a family reads saved references in, or None."""
    return (registry.REFMOD.get(family) or {}).get("space")


def piece_family(data):
    """Which family renders this piece.

    A piece names its family the way it names its canvas — one field, at piece
    level, because the segments are concatenated at the end and cannot come out
    of two architectures any more than they can come out two sizes.

    Absent means H3, and permanently: every workflow saved before a second video
    family existed is a piece with no `family` key, and opening one must not
    change what it renders with. Anything unrecognised reads as the default
    too — a blob naming a family this install does not have is a blob to render,
    not a queue to refuse, and the alternative is a hand-edit or a downgrade
    turning into a crash at graph time.
    """
    named = as_piece(data).get("family") if isinstance(data, dict) else None
    return named if named in registry.video_families() else registry.DEFAULT_VIDEO


def rules_of(data):
    """The canvas and duration arithmetic a piece renders under.

    Every piece-level helper below asks this rather than taking a `rules`
    argument, because a piece already says which family it is — the argument
    only exists on `compile_request` and `compile_segment`, whose `data` is one
    generation's request and carries no family of its own.
    """
    return registry.RULES[piece_family(data)]


def timeline_segments(data):
    """The segment list off a timeline blob, validated. Shared by both render modes.

    `MAX_SEGMENTS` is only the corrupt-blob bound — a card is not a unit of work,
    so how long the queue runs is `MAX_TIMELINE_FRAMES`' question and is asked in
    `timeline_payloads`. This one exists so that a garbage list is refused before
    anything walks it.
    """
    if not isinstance(data, dict):
        raise CompileError("timeline_data must be a JSON object")

    segments = as_piece(data).get("segments")
    if not isinstance(segments, list) or not segments:
        # The state a new node opens in, and the only moment it is wrong is
        # this one — the strip starts empty because a piece may begin with a
        # written shot or with footage, and neither is a default worth putting
        # a card there for. See `state.emptyTimeline`.
        raise CompileError(
            "this timeline has nothing on it — add a segment, or cut in a clip")
    if len(segments) > MAX_SEGMENTS:
        raise CompileError(f"at most {MAX_SEGMENTS} segments ({len(segments)} given)")
    for index, segment in enumerate(segments):
        if not isinstance(segment, dict):
            raise CompileError(f"segment {index + 1} is not a JSON object")
    return segments


def _continue_source(raw, index):
    """`continue_from` off a segment dict -> a 0-based source index, or None.

    None means "the previous segment" — the default seam, and what anything
    unusable quietly becomes. Only a source strictly before the previous
    segment is worth recording: naming the previous one is saying nothing.
    """
    try:
        number = int(raw)
    except (TypeError, ValueError):
        return None
    return number - 1 if 1 <= number < index else None


def storyboard_policy(data):
    """What the piece shows each shot of the shots before it — one of
    `STORYBOARD_MODES`, or None for nothing. Absent means nothing, so a blob
    written before the sheet existed renders as it did."""
    mode = as_piece(data).get("storyboard")
    if mode in (None, "", False):
        return None
    if mode not in STORYBOARD_MODES:
        raise CompileError(
            f"unknown storyboard setting {mode!r} — one of "
            f"{', '.join(STORYBOARD_MODES)}, or nothing")
    return mode


def storyboard_wording(data, segment=None):
    """The card's storyboard wording, or the piece's when it has no local hold.

    A local hold owns its carry-over line too; a blank local line uses that
    hold's default rather than the global custom line. Default values stay
    absent from the payload so unchanged sheets keep their cache keys.
    """
    piece = segment if segment is not None and segment.get("storyboard_hold") not in (None, "") else as_piece(data)
    out = {}
    hold = piece.get("storyboard_hold")
    if hold not in (None, "", STORYBOARD_HOLDS[0]):
        if hold not in STORYBOARD_HOLDS:
            raise CompileError(
                f"unknown storyboard hold {hold!r} — one of "
                f"{', '.join(STORYBOARD_HOLDS)}")
        out["hold"] = hold
    carries = piece.get("storyboard_carries")
    if carries not in (None, ""):
        if not isinstance(carries, str):
            raise CompileError("the storyboard's line about what carries over "
                               "must be text")
        carries = " ".join(carries.split()).rstrip(" .")
        if len(carries) > STORYBOARD_CARRIES_MAX:
            raise CompileError(
                f"the storyboard's line about what carries over is "
                f"{len(carries)} characters — keep it to "
                f"{STORYBOARD_CARRIES_MAX}")
        if carries:
            out["carries"] = carries
    return out


def _storyboard_cards(segment, index):
    """A card's own answer about the storyboard, off its `storyboard` key.

    -> None to inherit the piece's setting, `[]` for none, or the 0-based
    indices of the cards it names, in strip order. Only cards *before* it are
    worth keeping: a number pointing at itself or past it is a leftover from
    reordering, read the way a stale `continue_from` is.
    """
    raw = segment.get("storyboard")
    if raw is None:
        return None
    if raw is False:
        return []
    if not isinstance(raw, list):
        raise CompileError(
            f"segment {index + 1}: storyboard must be false or a list of "
            f"segment numbers")
    cards = []
    for item in raw:
        try:
            number = int(item)
        except (TypeError, ValueError) as exc:
            raise CompileError(
                f"segment {index + 1}: storyboard names must be segment "
                f"numbers") from exc
        if 1 <= number <= index and number - 1 not in cards:
            cards.append(number - 1)
    return sorted(cards)


def _storyboard_indices(data, segments, start):
    """Which cards the run opening at `start` is shown, as 0-based strip
    indices in order, resolved from the card's own key or the piece's setting.
    Nothing on the first card, and nothing on a clip — footage is played, not
    generated, so there is nothing for a sheet to condition."""
    head = segments[start]
    if not start or is_clip(head):
        return []
    # A family without the sheet renders as though the switch were off — a
    # piece moved across families keeps its blob, and the setting is a leftover
    # there rather than a mistake. The frontend draws no switch on it.
    if not registry.STORYBOARD.get(piece_family(data)):
        return []
    own = _storyboard_cards(head, start)
    if own is not None:
        return own
    policy = storyboard_policy(data)
    if policy == "previous":
        return [start - 1]
    if policy == "all":
        return list(range(start))
    return []


def storyboard_cells(seconds, cells=STORYBOARD_CELLS):
    """How many of a sheet's cells each source gets, in order -> a list as
    long as `seconds`, or as long as `cells` when there are more sources
    than that.

    Proportional to how long each source plays, by largest remainder, and
    never zero: a two-second insert between two long shots is still a shot the
    sheet should show. With more sources than cells the most recent ones are
    kept — continuity is about what the eye just saw, and a sheet of the first
    nine shots of a twelve-shot piece would say nothing about the three the
    new shot follows.

    Mirrored in `state.js` (`storyboardCells`) so the popover's diagram draws
    the sheet the render will make; `tests/test_storyboard_mirror.py` holds
    the two to each other.
    """
    seconds = [max(0.0, float(value)) for value in seconds][-cells:]
    if not seconds:
        return []
    count = len(seconds)
    spare = cells - count
    total = sum(seconds)
    if spare <= 0 or total <= 0:
        return [1] * count
    shares = [value / total * spare for value in seconds]
    counts = [1 + int(share) for share in shares]
    for index in sorted(range(count), key=lambda i: shares[i] - int(shares[i]),
                        reverse=True)[:cells - sum(counts)]:
        counts[index] += 1
    return counts


def _run_seconds(segments, run):
    """How long a pass plays, as its cards add up."""
    start, end = run
    return sum(_duration_seconds(segments[index]) for index in range(start, end))


def timeline_payloads(data, image_size_lookup=None, *, authored=None):
    """`timeline_data` dict -> one self-contained payload per segment, in play order.

    A payload is everything one segment needs and nothing the others do: a
    single-generation request with the global prompt already folded in, whether
    it starts from an earlier segment's last frame (the previous one unless the
    seam names another), and the canvas the whole timeline is held to.

    Splitting before compiling is what makes the cache useful. The segments run
    as separate nodes and a node's cache key is its inputs, so handing each one
    the whole timeline would mean editing the last shot re-generated all of them.
    A payload only changes when its own segment does.
    """
    return _timeline_payloads(data, image_size_lookup, authored=authored)


def _runtime_prompt_overrides(data, segments, runs):
    raw = data.get("prompt_overrides", [])
    if not isinstance(raw, list) or len(raw) > 1000:
        raise CompileError("final-prompt drafts must name existing generation passes")
    result = {}
    for draft in raw:
        if not isinstance(draft, dict) or not isinstance(draft.get("binding"), dict):
            raise CompileError("final-prompt draft needs the original compiled reference binding")
        cards = draft.get("cards")
        if not isinstance(cards, list) or not cards or not all(isinstance(card, str) and card for card in cards):
            raise CompileError("final-prompt draft must name stable card identities")
        matching = [position for position, (start, end) in enumerate(runs)
                    if cards == [card.get("card_id") for card in segments[start:end]]]
        remaining = [card for card in segments if card.get("card_id") in cards]
        if not remaining or all(is_clip(card) for card in remaining):
            continue  # Held cards and kept footage do not generate this time.
        if len(matching) != 1 or matching[0] in result or is_clip(segments[runs[matching[0]][0]]):
            raise CompileError("final-prompt draft pass changed; enable Force edit again for the current pass")
        text = draft.get("text")
        if not isinstance(text, str) or not text.strip() or len(text) > 200000:
            raise CompileError("final-prompt draft must contain 1 to 200000 characters")
        result[matching[0]] = {"text": text, "binding": draft["binding"]}
    return result


def _timeline_payloads(data, image_size_lookup=None, reference_bindings=None, *, authored=None):
    # Rebound rather than lifted piecemeal: everything below reads the piece —
    # the global prompt, the pool, the canvas — and a half-lifted blob would
    # read a lone generation's keyframes as a reference pool.
    cited_only = _timeline_cites_references(data)
    data = as_piece(data)
    h3_timeline = piece_family(data) == h3.ID
    data = canonicalize_prompt_inputs(data, expressions="recipe" if h3_timeline else "omit")
    if h3_timeline:
        data = _project_timeline_expressions(data)
    segments = timeline_segments(data)
    global_prompt = str(data.get("prompt") or "")
    pool = timeline_pool(data)
    cast = timeline_cast(data)
    # A pool handle written in the global prompt is a citation in *every*
    # segment — the join puts it in front of each one, and `_inject_pool` reads
    # the joined prompt. That is the attach-once gesture: a character sheet
    # cited globally rides into the whole strip without a per-segment mention,
    # keyframe segments included, whose frames ride as pinned guides on Ref2VA.
    runs = timeline_runs(data, segments)
    if data.get("_validated_pin_render"):
        pin_plans = seam_pin_plans(data, segments, runs, require_held=True)
    else:
        # Prompt inspection and refiner context can still open a card whose
        # pending render source needs to be chosen again.
        try:
            pin_plans = seam_pin_plans(data, segments, runs)
        except CompileError:
            pin_plans = {}
    runtime_overrides = _runtime_prompt_overrides(data, segments, runs)

    # The work bound, asked here because this is the one function both node paths
    # go through and because it is answerable off the blob alone — before a
    # loader is built, let alone a sampler run. Frames rather than cards or
    # passes: see `MAX_TIMELINE_MINUTES`.
    rules = rules_of(data)
    windows = timeline_windows(data, segments, runs)
    frames = sum(window.frames for window in windows)
    if frames > max_timeline_frames(rules):
        raise CompileError(
            f"this timeline runs to "
            f"{canvas.seconds_for_frames(frames, rules) / 60:.1f} minutes "
            f"({frames} frames) and one node will not queue more than "
            f"{MAX_TIMELINE_MINUTES} — shorten it, or split the piece "
            f"across two Timeline nodes"
        )

    # The re-detail pass hands every generated pass back at twice the canvas,
    # and supplied footage is spliced at the size it already is — it is never
    # decoded, which is the whole reason a clip costs nothing to carry. So a
    # strip with both in it would reach the muxer as parts that do not match
    # (`mux.reel_geometry`), and the honest place to say so is here, off the
    # blob, rather than after the last pass has sampled.
    if str(data.get("upscale") or "") == "redetail" \
            and any(is_clip(segment) for segment in segments):
        raise CompileError(
            "this piece is set to finish through ReDetail, which re-renders "
            "every pass at twice the canvas — and the strip has supplied "
            "footage on it, which is spliced in at the size it already is. "
            "Take the clip off the strip, or set the upscale pill back to a "
            "pass this family makes on its own."
        )

    payloads = []
    # Which payload each segment ends up in, so a seam naming an earlier segment
    # can be pointed at the generation that actually produces its frames. A
    # segment merged into a pass has no decoded frames of its own — the pass
    # does — so a seam reaching into the middle of one lands on the pass.
    payload_of = {}

    for position, (start, end) in enumerate(runs):
        head = segments[start]
        bindings = {"assets": {}, "subjects": {}} if reference_bindings is not None else None
        if reference_bindings is not None:
            reference_bindings.append(bindings)
        for index in range(start, end):
            payload_of[index] = position

        if is_clip(head):
            # Nothing to compile: a clip carries no prompt, no references and
            # no checkpoint, so its payload is the file and the window, and the
            # graph splices it. The seam keys below are read the same way they
            # are for a generation — what happens at the cut in front of a card
            # is a fact about the cut, not about how the card is made.
            payloads.append({"clip": clip_spec(head, start)})
        elif end - start > 1:
            payloads.append(_group_payload(data, start, end, bindings, cited_only=cited_only))
        else:
            payloads.append({"request": _chained_request(
                data, head, pool, global_prompt, cast, cited_only=cited_only)})

        payload = payloads[-1]

        # `prompt_override` replaces the composed prompt's content, and the
        # segment node reads it off the *payload* — so it has to be lifted out
        # of the request that carries it. It describes one generation, which is
        # why only a pass of one segment can have one: in a merged run the
        # description is assembled from several shots and an override on one of
        # them would silently discard the others.
        #
        # A hand-written blob is the only thing that carries one now — the
        # refiner's editable rewrite is the same escape hatch with a UI on it —
        # but it carried one on the Creator node before that node and this path
        # became the same path, and it is honoured here so that it still does.
        if "request" in payload:
            override = payload["request"].pop("prompt_override", None)
            if override:
                payload["prompt_override"] = (contextir.normalize_model_prompt(
                    override, bfs=aligned_guide_enabled(payload["request"]))
                    if piece_family(data) == h3.ID else unwrap_techniques(terminal_period(override)))
        if position in runtime_overrides:
            text = runtime_overrides[position]["text"]
            payload["prompt_override"] = (contextir.normalize_model_prompt(
                text, bfs=aligned_guide_enabled(payload["request"]))
                if piece_family(data) == h3.ID else unwrap_techniques(terminal_period(text)))
            payload["prompt_override_binding"] = runtime_overrides[position]["binding"]

        # Segment 1 has nothing in front of it, so the flags are ignored there
        # rather than rejected: they are leftovers from reordering, not a
        # mistake worth refusing a whole timeline over. Read off the run's first
        # segment, which is the one the seam is actually in front of — the flags
        # on a merged segment describe a seam that no longer exists.
        # A clip is not conditioned on anything, so the seam in front of it
        # cannot be a continuation *into* it — what those switches mean on a
        # clip card is the seam running the other way (the shot before it ends
        # on the clip's first frame), which is read separately below.
        live = start > 0 and not is_clip(head)
        guide_choice = _guide_head_choice(data, segments, start, end)
        guide_head = windows[position].at - windows[position].sampled_at if guide_choice else 0
        payload["continue"] = live and (bool(guide_head) if guide_choice is not None else bool(head.get("continue")))
        # Independent of the picture: a hard cut whose music keeps playing is
        # an ordinary thing to want, and so is a match cut that resets the
        # sound. Two switches on the seam rather than one with three states.
        payload["continue_audio"] = live and bool(head.get("continue_audio"))
        source = _continue_source(head.get("continue_from"), start) \
            if (guide_choice is None and payload["continue"]) or payload["continue_audio"] else None
        if payload["continue_audio"]:
            donor = segments[start - 1 if source is None else source]
            if is_clip(donor) and (donor.get("sound") is False or donor.get("has_audio") is False):
                payload["continue_audio"] = False

        # Which earlier segment the seam inherits from — 1-based in the segment
        # data because that is the number on the card, a payload index here
        # because that is what the emitter joins on. Absent means the previous
        # payload, which is also what a stale source falls back to: like the
        # flags above, that is a leftover from reordering rather than a mistake
        # worth refusing a whole timeline over.
        if payload["continue"] or payload["continue_audio"]:
            if source is not None and payload_of[source] != position - 1:
                payload["continue_audio_from" if guide_head else "continue_from"] = payload_of[source]
        # The seam's width. Validated in compile_request, where the frame count
        # is known; only carried when it says something — absent means the
        # classic single-frame seam, like the other seam keys.
        if guide_head:
            payload.update(guide_head_frames=guide_head, feather=guide_head, seam_handoff="frames")
        elif payload["continue"]:
            try:
                feather = int(head.get("feather") or 1)
            except (TypeError, ValueError) as exc:
                raise CompileError(f"segment {start + 1}: feather must be a "
                                   f"number of frames") from exc
            if feather > 1:
                payload["feather"] = feather
                # Only alongside a blend, because that is the only place it
                # says anything — see `Compiled.feather_pin`.
                if head.get("feather_pin"):
                    payload["feather_pin"] = True
            # The restore rides the seam the same way: validated where the
            # value is read, carried only when it is on.
            restore = seam_restore_denoise(head.get("seam_restore"))
            if restore:
                payload["seam_restore"] = restore
        if piece_family(data) == "h3" and live:
            if payload["continue"] and not guide_head:
                picture_handoff = seam_video_handoff(head.get("seam_handoff"))
                if picture_handoff is not None:
                    payload["seam_handoff"] = picture_handoff
                if picture_handoff == "clown":
                    identity = head.get("seam_clown_source")
                    if identity == CLOWN_PREVIOUS:
                        payload["seam_clown_source"] = payload_of[start - 1]
                    elif identity not in (None, ""):
                        if not isinstance(identity, str):
                            raise CompileError("Clown seam baseline must name an earlier card.")
                        matches = [i for i, card in enumerate(segments[:start])
                                   if card.get("card_id") == identity
                                   or identity in card.get("_clown_card_ids", [])]
                        if len(matches) != 1 or payload_of[matches[0]] >= position:
                            raise CompileError("Clown seam baseline is no longer before this card. Choose another baseline or Automatic.")
                        payload["seam_clown_source"] = payload_of[matches[0]]
            if payload["continue_audio"]:
                handoff = str(head.get("seam_audio_handoff") or "pcm")
                if handoff not in ("pcm", "latent"):
                    raise CompileError("seam_audio_handoff must be pcm or latent")
                if handoff != "pcm":
                    payload["seam_audio_handoff"] = handoff
                if payload.get("feather", 1) > 1:
                    audio_frames = seam_audio_window(head.get("seam_audio_frames"), rules.fps)
                    if audio_frames:
                        payload["seam_audio_frames"] = audio_frames
            if payload.get("feather", 1) > 1 and not guide_head and head.get("seam_join_match"):
                payload["seam_join_match"] = True
            if (payload["continue"] or payload["continue_audio"]) and head.get("seam_diagnostics"):
                payload["seam_diagnostics"] = True
            if guide_choice is None and head.get("geiru_keystone") is True:
                payload["geiru_keystone"] = True
        # The motion fix is the card's own switch rather than the seam's, read
        # off the run's first segment like the rest; carried only when it is
        # on, so a strip without it keeps every cache key it had. Never on
        # footage: nothing sampled a clip.
        if not is_clip(head) and head.get("motion_fix"):
            payload["motion_fix"] = True

        # The storyboard: which earlier passes this one is shown, and how many
        # of the sheet's cells each fills. Resolved through `payload_of` the
        # way a seam's source is — a card merged into a pass has no frames of
        # its own, the pass does — and written as payload positions, which is
        # what the emitter reads frames by. Only where there is one, so a
        # strip without it keeps every cache key it had.
        if "request" in payload:
            sources = []
            for index in _storyboard_indices(data, segments, start):
                where = payload_of[index]
                if where < position and where not in sources:
                    sources.append(where)
            if sources:
                counts = storyboard_cells(
                    [_run_seconds(segments, runs[where]) for where in sources])
                payload["storyboard"] = {
                    "cells": [[where, count] for where, count
                              in zip(sources[-len(counts):], counts)],
                    # Only where this card or its default changed the wording,
                    # so a sheet on the defaults keeps the cache key it had.
                    **storyboard_wording(data, head)}

    _stamp_sound(data, segments, runs, payloads, rules, frames, authored=authored)

    # One pass over the whole strip has nothing to be concatenated with, so
    # there is nothing to hold to one geometry and a start frame sets the aspect
    # adaptively exactly as it does in a lone generation. Everything else is
    # joined frame by frame at the end, which is only defined if every payload
    # came out the same size.
    if len(payloads) == 1 and runs[0][1] - runs[0][0] > 1:
        return payloads

    _stamp_clip_seams(segments, runs, payloads)
    _stamp_seam_pins(pin_plans, payload_of, payloads)
    _check_seam_sources(data, segments, runs, payloads)

    spec = _timeline_canvas(data, segments, payloads, image_size_lookup, authored=authored)
    delivered = output_canvas(data, spec)
    for payload in payloads:
        payload["canvas"] = dict(spec)
        if "clip" in payload:
            # What the clip is conformed to on the way into the file: the size
            # the generated passes *deliver*, which past a two-pass render is
            # not the size they sample at. Written onto the payload rather than
            # worked out in the graph, so the segment's cache key moves when
            # the canvas does.
            payload["clip"]["width"], payload["clip"]["height"] = delivered
    return payloads


def _check_seam_sources(data, segments, runs, payloads):
    """Check readers against the source pass after both seam trims."""
    windows = timeline_windows(data, segments, runs)

    def check(position, source, width):
        request = payloads[source].get("request", {})
        # A duration head decides this source's length at execution time.
        if request.get("auto_duration") and registry.DURATION_HEAD.get(piece_family(data)):
            return
        available = windows[source].frames
        if width <= available:
            return
        card = segments[runs[position][0]]
        donor = segments[runs[source][0]]
        number = card.get("card_no") or runs[position][0] + 1
        source_number = donor.get("card_no") or runs[source][0] + 1
        raise CompileError(
            f"segment {number}: this seam inherits {width} frames, but its source "
            f"on segment {source_number} delivers only {available} after trimming — "
            "shorten the blend or lengthen the source")

    for position, payload in enumerate(payloads):
        if payload.get("continue"):
            width = int(payload.get("feather", 1))
            check(position, payload.get("continue_from", position - 1), width)
        if payload.get("ends_on") and not payload.get("ends_clip"):
            check(position, position + 1, int(payload.get("ends_feather", 1)))


def _stamp_sound(data, segments, runs, payloads, rules, total_frames, *, authored=None):
    """The lane's blocks, cut up and written onto the passes they cover.

    Each payload is handed only its own stretch, on its own clock, and that is
    deliberate rather than incidental: a payload string is the segment node's
    cache key, so a lane written this way means moving a cue over shot five
    re-runs shot five and nothing else. Handing every pass the whole lane would
    make one drag invalidate the entire strip.

    A clip is played, not sampled, so there is no latent to fix part of — what
    a supplied track does over supplied footage is a mix, and the muxer does
    that (`mux._write_clip`). The blocks reach it on the clip's own spec as
    `mix`, in the same shape and on the same clock, so a cue dragged over a
    clip re-runs that clip's reel node — which decodes nothing — and no pass.
    They used to be dropped here on the strength of a comment saying the muxer
    read the lane itself, which it never did (issue #47).
    """
    if not data.get("sound"):
        return
    authored_starts = None
    if authored is not None:
        cards = timeline_segments(authored)
        authored_runs = timeline_runs(authored, cards)
        authored_windows = timeline_windows(authored, cards, authored_runs)
        total_frames = sum(window.frames for window in authored_windows)
        authored_starts = {start + 1: window.at for (start, _), window in zip(authored_runs, authored_windows)}
    lane = sound.parse(data["sound"], rules, total_frames)
    if not lane:
        return
    windows = timeline_windows(data, segments, runs)
    for payload, window, (start, _) in zip(payloads, windows, runs):
        if authored_starts is not None:
            card = int(segments[start].get("card_no") or start + 1)
            offset = authored_starts[card] - window.at
            window = replace(window, at=window.at + offset, sampled_at=window.sampled_at + offset)
        if width := payload.get("guide_head_frames"):
            window = replace(window, sampled=window.sampled - _guide_head_padding(width))
        blocks = sound.for_window(lane, window, rules)
        if not blocks:
            continue
        if "clip" in payload or window.clip:
            payload["clip"]["mix"] = _block_dicts(blocks, rules)
        else:
            payload["sound"] = _block_dicts(blocks, rules)


def _block_dicts(blocks, rules):
    """Lane blocks -> the dicts a payload carries, on the pass's own clock."""
    return [
        {"filename": block.filename, "at": block.at,
         "frames": block.frames, "in_s": round(block.in_s, 6),
         # The window's real duration, resolved here rather than left for the
         # tensor half to divide out again: this is the side that knows the
         # piece's frame rate, and two answers to one question can differ in
         # the last decimal and cut a file a sample short of where it was
         # dragged.
         "seconds": round(block.seconds(rules), 6)}
        for block in blocks
    ]


def _stamp_clip_seams(segments, runs, payloads):
    """The seam in front of a clip, written onto the pass *behind* it.

    Every other seam is a fact about the card it sits in front of: that card is
    generated, and the seam says what it starts from. A clip is not generated,
    so a seam in front of one can only act the other way — the shot before it
    ends on the clip's opening frame, and runs into the cut instead of arriving
    at a still.

    The switches live on the clip card all the same, because that is where the
    seam is: the strip draws it there, and moving the clip moves it. What
    changes is which payload they land on. Only the pass immediately in front
    counts — `continue_from` is meaningless here, since what a generation can
    end on is decided while it is being sampled and not afterwards.
    """
    for position, (start, _end) in enumerate(runs):
        head = segments[start]
        if not position or not is_clip(head):
            continue
        before = payloads[position - 1]
        if "clip" in before:
            # Clip into clip: two files played end to end, with nothing being
            # generated on either side to condition. The switches say nothing
            # here rather than being an error — reordering leaves them behind
            # exactly as it leaves the ordinary seam flags behind.
            continue
        if head.get("continue"):
            before["ends_on"] = True
            width = int(head.get("feather") or 1)
            if width > 1:
                before["ends_feather"] = width
                if head.get("feather_pin"):
                    before["ends_feather_pin"] = True
        if head.get("continue_audio"):
            before["ends_on_audio"] = True


def _stamp_seam_pins(plans, payload_of, payloads):
    for index, plan in plans.items():
        target = payloads[payload_of[index]]
        if "request" not in target:
            continue
        left, right = plan.get("left"), plan["right"]
        for key in ("continue_from", "feather", "feather_pin", "seam_restore", "seam_clown_source",
                    "seam_audio_handoff", "seam_audio_frames", "seam_join_match", "geiru_keystone"):
            target.pop(key, None)
        target.update({"continue": left is not None, "continue_audio": bool(left and left["audio"]),
                       "ends_on": True, "ends_on_audio": right["audio"],
                       "ends_feather": right["frames"], "ends_feather_pin": right["frames"] > 1,
                       "ends_clip": right["clip"], "seam_handoff": "frames"})
        if left is not None:
            target.update({"continue_from": payload_of[left["index"]], "feather": left["frames"],
                           "feather_pin": left["frames"] > 1, "starts_clip": left["clip"]})
        target["pin_lineage"] = {"mode": plan["mode"], "card_id": plan["card_id"]}
        for side, source in (("left", left), ("right", right)):
            if source is not None:
                target["pin_lineage"][side] = {"card_id": source["card_id"], "frames": source["frames"],
                                                "audio": source["audio"], "clip": source["clip"]}


def _timeline_canvas(data, segments, payloads, image_size_lookup, *, authored=None):
    """The one geometry every pass is held to, and where it comes from.

    Three sources, in order, and the order is the whole of the decision:

    1. **The first pass's own answer.** A lone generation takes its aspect from
       its keyframe if it has one, and payload 1 is compiled exactly as a lone
       generation would be. Unchanged, and it is what every timeline without
       supplied footage still does.
    2. **The first supplied clip.** Footage is a fact — it was shot at the size
       it was shot at, and cropping it to a pill's preference throws away
       picture that cannot be got back. A ratio pill is a preference, so the
       clip outranks it. The scale is still the slider's: generated video stops
       at 896 and is off-distribution past 768, so a 1080p source is played at
       the render's size and the card says so.
    3. **The ratio pill**, which is what a strip of prompts has always used.

    A clip is only consulted for its *aspect*; `canvas_from_image` is the same
    call a keyframe goes through, so the clamp and the area cap are the ones
    that already exist. `from_image` stays False when a clip decided it —
    nothing in this generation is being matched to a still, and `encode.py`
    reads that flag to decide whether a keyframe may be stretched onto the
    canvas or has to be cover-cropped into it.

    `aspect_source` outranks the order entirely — it is the user naming the
    source instead of accepting the rule: `"pill"` forces the preset, and
    `{card, handle}` names any card's attached picture (`{card}` alone for a
    clip card, `{handle}` alone for a pool reference).
    """
    source = data.get("aspect_source")
    if source == "pill":
        return _pill_canvas(data)
    if isinstance(source, str) and source not in ("", "auto"):
        # A hand-written blob's shorthand for the first card's asset — the
        # same reading the frontend's parse gives it.
        source = {"card": 1, "handle": source}
    if isinstance(source, dict):
        source_segments = timeline_segments(authored) if authored is not None else segments
        spec = _source_canvas(data, source_segments, source, image_size_lookup)
        if authored is not None and (int(segments[0].get("card_no") or 1) != 1 or is_clip(segments[0])):
            spec["from_image"] = False
        return spec

    if is_clip(segments[0]):
        # Payload 1 is footage: there is nothing to compile, and the clip is
        # the piece's own framing whether or not a later one disagrees.
        source = payloads[0]["clip"]
        return _clip_canvas(
            data, (source.get("source_width"), source.get("source_height")))

    try:
        first = compile_request(payloads[0]["request"], image_size_lookup,
                                family=piece_family(data))
    except CompileError as exc:
        raise CompileError(f"segment 1: {exc}") from exc
    if not first.ratio_from_image:
        supplied = clip_size(segments)
        if supplied:
            return _clip_canvas(data, supplied)
    return {
        "width": first.width, "height": first.height, "ratio": first.ratio,
        "label": first.ratio_label, "from_image": first.ratio_from_image,
        "clamped": first.ratio_clamped,
    }


def _sampling_edge(data):
    """The short edge the first pass actually samples at, for this piece.

    The same answer `compile_request` reaches: the first-pass edge only when
    a second pass is going to refine up from it ("two_pass" under the slider)
    or the re-detail pass doubles it; the slider's own edge otherwise. A
    pinned canvas resolved at the first-pass edge regardless was right only
    under two passes — under "direct" there is no refine to carry a 768
    first part up to an 864 slider, and a strip whose first part was footage
    or a held take came out with its later parts one size smaller (#15).
    """
    rules = rules_of(data)
    short_edge = data.get("short_edge", rules.native_short_edge)
    mode_raw = str(data.get("upscale") or UPSCALE_MODES[0])
    first_edge = first_pass_edge(data.get("sample_edge"), short_edge, rules)
    two_pass = first_edge < short_edge and mode_raw == "two_pass"
    return first_edge if two_pass or mode_raw == "redetail" else short_edge


def _clip_canvas(data, size):
    """The canvas a supplied clip's own dimensions give.

    The spec every payload is pinned to is the canvas the *first* pass samples
    at, so this resolves against `_sampling_edge` exactly as `compile_request`
    does — otherwise a two-pass timeline would pin its refine target as its
    sampling size. `output_canvas` is what the finished frames come out at.

    Falls back to the ratio pill when the blob never recorded the clip's
    dimensions — a hand-written card, where guessing would be worse than the
    ratio the user can see on the bar.
    """
    width, height = size
    if not width or not height:
        return _pill_canvas(data)
    rules = rules_of(data)
    resolved_w, resolved_h, ratio, clamped = canvas.canvas_from_image(
        width, height, _sampling_edge(data), rules)
    return {"width": resolved_w, "height": resolved_h, "ratio": ratio,
            "label": canvas.describe_ratio(ratio, rules), "from_image": False,
            "clamped": clamped}


def _pill_canvas(data):
    """The ratio pill resolved at the first pass's own edge — what a timeline
    with nothing better to consult is held to, and what `aspect_source: "pill"`
    holds it to on purpose."""
    rules = rules_of(data)
    label = data.get("aspect", "16:9")
    if label not in rules.aspects:
        raise CompileError(f"unknown aspect ratio {label!r}")
    ratio = rules.aspects[label]
    resolved_w, resolved_h = canvas.resolve_canvas(ratio, _sampling_edge(data), rules)
    return {"width": resolved_w, "height": resolved_h, "ratio": ratio,
            "label": label, "from_image": False, "clamped": False}


def _source_canvas(data, segments, source, image_size_lookup):
    """The canvas the piece's chosen aspect source gives.

    The source names a picture the piece already holds — a card's attached
    frame or reference, a clip card's footage, or a pool reference — and the
    canvas adapts to that picture's own dimensions exactly as the auto rule
    adapts to a keyframe. `from_image` is True only when the choice lands on
    what payload 1's own anchor already is, because that is the one case where
    a keyframe and the canvas are the same shape and stretching is honest.
    """
    handle = source.get("handle")
    try:
        card = int(source.get("card") or 0)
    except (TypeError, ValueError) as exc:
        raise CompileError(f"aspect source names no card: {source!r}") from exc

    if not card:
        pooled = next((a for a in timeline_pool(data) if a.handle == handle), None)
        if pooled is None:
            raise CompileError(f"aspect source @{handle} is not in the reference pool")
        if pooled.kind == "audio" or (pooled.kind == "video" and pooled.track == "sound"):
            raise CompileError(f"@{handle} has no picture to take an aspect ratio from")
        return _sized_canvas(data, image_size_lookup, pooled.filename,
                             framing.to_dict(pooled.crop) if pooled.crop else None)

    # By the number on the strip rather than by position: a render that holds
    # cards back (`rendered_piece`) is a shorter list whose cards carry their
    # strip number as `card_no`, and the donor is whichever card wears it. A
    # strip nothing is held from has no `card_no` and the two agree.
    segment = next((one for index, one in enumerate(segments)
                    if int(one.get("card_no") or index + 1) == card), None)
    if segment is None:
        if any(one.get("card_no") for one in segments):
            raise CompileError(
                f"aspect source names card {card}, which is held out of this "
                f"render with no take to play — put it back in, or pick another "
                f"picture to take the aspect from")
        raise CompileError(
            f"aspect source names card {card}, but the strip has {len(segments)}")
    if is_clip(segment):
        spec = clip_spec(segment, card - 1)
        return _clip_canvas(data, (spec.get("source_width"), spec.get("source_height")))

    item = next((a for a in (segment.get("assets") or [])
                 if isinstance(a, dict) and a.get("handle") == handle), None)
    if item is None:
        raise CompileError(f"aspect source @{handle} is not attached to card {card}")
    if item.get("kind") == "audio" or (item.get("kind") == "video"
                                       and item.get("track") == "sound"):
        raise CompileError(f"@{handle} has no picture to take an aspect ratio from")
    resolved = _sized_canvas(data, image_size_lookup, item.get("filename"), item.get("crop"))
    if card == 1 and item.get("role") in ("first_frame", "last_frame"):
        anchor = next((a.get("handle") for role in ("first_frame", "last_frame")
                       for a in (segment.get("assets") or [])
                       if isinstance(a, dict) and a.get("role") == role), None)
        resolved["from_image"] = handle == anchor
    return resolved


def _sized_canvas(data, image_size_lookup, filename, crop=None):
    """`_clip_canvas`'s arithmetic for a file whose size the backend reads
    itself rather than trusts from the blob. `crop` is the asset's framing
    blob: the canvas follows the window, not the file."""
    if image_size_lookup is None:
        return _pill_canvas(data)
    try:
        framed = framing.parse(crop, filename)
    except framing.CropError as exc:
        raise CompileError(str(exc)) from exc
    return _clip_canvas(data, framing.size(image_size_lookup(filename), framed))


def output_canvas(data, spec):
    """(width, height) the finished frames come out at.

    The pinned spec is the sampling canvas, and a two-pass render refines up
    from it — so what a generated pass *delivers* is the ratio at the slider's
    own edge. A supplied clip is conformed to that rather than to the sampling
    size, because what it has to match is the frames it is played beside. With
    one pass the two are the same number and this is the identity.
    """
    rules = rules_of(data)
    return canvas.resolve_canvas(
        spec["ratio"], data.get("short_edge", rules.native_short_edge), rules)


CARD_GLOBAL_FIELDS = ("prompt", "soundscape", "music")


def card_global_overrides(segment):
    """The card's three replacements, or None when it inherits the piece."""
    override = segment.get("global_overrides")
    if not isinstance(override, dict) or override.get("enabled") is not True:
        return None
    return {key: value if isinstance(value := override.get(key), str) else ""
            for key in CARD_GLOBAL_FIELDS}


def _without_prompt_audio(text):
    """Remove legacy audio headings when the card's separate audio fields win."""
    body, sections = contextir.split_sections(text)
    names = (contextir.SOUNDSCAPE_FIELD, contextir.MUSIC_FIELD)
    if not any(name in sections for name in names):
        return text
    return contextir.join_paragraphs(body, *(
        f"{name}:\n{value}" for name, value in sections.items() if name not in names))


def _without_legacy_card_refinement(segment):
    """Keep whole-document rewrites dormant when local globals replace shared prose.

    Call before field refinement, which consumes the explicit field list.
    """
    refined = segment.get("refined")
    if (isinstance(refined, dict) and refined.get("scope") != "shot"
            and not isinstance(refined.get("fields"), list)):
        segment = dict(segment)
        del segment["refined"]
    return segment


def _card_with_global_audio(segment, override):
    segment = {**segment, "soundscape": override["soundscape"], "music": override["music"],
               "prompt": _without_prompt_audio(str(segment.get("prompt") or ""))}
    refined = segment.get("refined")
    if isinstance(refined, dict):
        refined = dict(refined)
        if refined_scope(segment) == "shot":
            refined["body"] = _without_prompt_audio(str(refined["body"]))
        else:
            # Old rewrites absorbed the original global prose. Their stored
            # body still comes back when the card inherits the piece again.
            refined.pop("body", None)
        if isinstance(refined.get("sections"), dict):
            refined["sections"] = {key: value for key, value in refined["sections"].items()
                                   if key not in (contextir.SOUNDSCAPE_FIELD, contextir.MUSIC_FIELD)}
        segment["refined"] = refined
    return segment


def _timeline_cites_references(data):
    return isinstance(data, dict) and isinstance(data.get("segments"), list) \
        and piece_family(data) == h3.ID


def _project_timeline_expressions(data, group=None):
    """Select expression sequences while they still carry actor and card IDs.

    Lower-scope cues decorate existing appearances. Only a direct card cue can
    cite a new actor, and all scoping metadata stays off the compiled request.
    """
    whole_text, whole_cues = expression.split(data.get("prompt"))
    segments = timeline_segments(data)
    positions = range(*group.indices(len(segments))) if group is not None else range(len(segments))
    stripped = []
    for index, card in enumerate(segments):
        if index not in positions or is_clip(card):
            stripped.append((card, (), (), ()))
            continue
        prompt, direct = expression.split(card.get("prompt"))
        refined = card.get("refined")
        override = card_global_overrides(card)
        refined_text, refined_cues = expression.split(refined.get("body") if isinstance(refined, dict) else "")
        local_text, local_cues = expression.split(override["prompt"] if override is not None else "")
        if direct:
            card = {**card, "prompt": prompt}
        if refined_cues:
            card = {**card, "refined": {**refined, "body": refined_text}}
        if local_cues:
            card = {**card, "global_overrides": {**card["global_overrides"], "prompt": local_text}}
        stripped.append((card, direct, refined_cues, local_cues))

    if not whole_cues and not any(direct or refined or local for _, direct, refined, local in stripped):
        return data

    cast = [who for who in timeline_cast(data) if who.takes == "person" and who.sources]
    actors = {who.handle for who in cast}
    pass_heads = set()
    if whole_cues:
        pass_heads = ({positions.start} if group is not None else
                      {start for start, _ in timeline_runs(data, segments)})
    result = []
    for index, (card, direct, refined, local) in enumerate(stripped):
        if index not in positions or is_clip(card):
            result.append(card)
            continue
        override = card_global_overrides(card)
        effective = _without_legacy_card_refinement(card) if override is not None else card
        # A valid rewrite containing only a cue still selects that refined
        # layer, even though its temporary stripped body is empty.
        before = segments[index]
        before = _without_legacy_card_refinement(before) if override is not None else before
        use_refined = refined_body(before) is not None
        selected = expression.select(refined if use_refined else direct, actors)
        inherited_text = override["prompt"] if override is not None else (whole_text if index in pass_heads else "")
        text = effective["refined"]["body"] if use_refined else str(effective.get("prompt") or "")
        plain_body = contextir.split_sections(text)[0]
        plain_global = contextir.split_sections(inherited_text)[0]
        visible = {who.handle for who in subjects.cited(cast, (plain_body, plain_global))}
        defaults = expression.select(whole_cues, visible, card_id=card.get("card_id"), global_scope=True)
        local_selected = expression.select(local, visible)
        chosen = {**defaults, **local_selected, **selected}
        if chosen:
            seconds = _duration_seconds(card)
            card_no = card.get("card_no") or index + 1
            for who, cue in chosen.items():
                try:
                    hold = expression.duration(cue, untimed=defaults.get(who) is cue)
                except ValueError as exc:
                    raise CompileError(f"segment {card_no}: {exc}") from exc
                if hold is not None and hold > seconds + 1e-6:
                    raise CompileError(f"segment {card_no}: Expression for @{who} lasts {hold:g} seconds, "
                                       f"but the card is {seconds:g} seconds.")
            text = expression.visual_prompt(text, chosen.values())
            card = ({**card, "refined": {**card["refined"], "body": text}} if use_refined
                    else {**card, "prompt": text})
        result.append(card)
    return {**data, "prompt": whole_text, "segments": result}


def _chained_request(data, segment, pool, global_prompt, cast=(), *, cited_only=False):
    """One unmerged segment's request: everything it needs and nothing the
    others do. Split out of `timeline_payloads` when a payload stopped being one
    segment, and unchanged otherwise — a segment in no pass compiles to exactly
    the bytes it did before merging existed, which is what keeps its node a
    cache hit."""
    override = card_global_overrides(segment)
    if override is not None:
        segment = _without_legacy_card_refinement(segment)
    bfs = piece_family(data) == h3.ID and aligned_guide_enabled(segment)
    segment = inherited_prompt_inputs(data, apply_field_refinement(segment, bfs=bfs))
    if override is not None:
        segment = _card_with_global_audio(segment, override)
        global_prompt = _without_prompt_audio(override["prompt"])
    request = dict(segment)
    request.pop("global_overrides", None)
    if not bfs:
        request.pop("aligned_guide", None)
    elif "head_frames" in request["aligned_guide"]:
        request["aligned_guide"] = {key: value for key, value in request["aligned_guide"].items() if key != "head_frames"}
    request.pop("guide_seam", None)
    # Lifted out of the request and onto the payload: they are facts about
    # the seam in front of this segment, not about the generation. `merge` goes
    # with them — it is the statement that there is no seam here at all, and it
    # was answered before this function was reached.
    request.pop("continue", None)
    request.pop("continue_audio", None)
    request.pop("continue_from", None)
    request.pop("feather", None)
    request.pop("feather_pin", None)
    request.pop("seam_restore", None)
    for key in ("seam_handoff", "seam_clown_source", "seam_audio_handoff",
                "seam_audio_frames", "seam_join_match", "seam_diagnostics",
                "geiru_keystone", "seam_pin"):
        request.pop(key, None)
    request.pop("motion_fix", None)
    request.pop("merge", None)
    request.pop("storyboard", None)
    # ...and the bookkeeping the strip keeps about a card, which describes what
    # has been *done* with the generation rather than what it is. This request
    # is the segment node's cache key, so anything left in it here is a
    # re-encode of conditioning that did not change:
    #
    # - `seed` goes to the sampler and never to the encoder. `render.emit` holds
    #   it in a lookup beside the payloads for exactly this reason, and said so;
    #   copied in off the segment, it undid that and made re-rolling a card
    #   re-encode it.
    # - `take` is the film the card already has. A card that has rendered once
    #   describes the same generation it did before it rendered.
    # - `hold` is whether the card is in this render at all, which it plainly
    #   is by the time anything is compiling it.
    # - `card_no` is the number on the strip, written by `rendered_piece` so
    #   errors and announcements can name the card. It only exists on a render
    #   that holds something back, so leaving it in meant every card of a
    #   part-render missed the cache the whole render had just filled.
    # - `card_id` is persistent UI ownership for queued takes, not a model
    #   input. Assigning/recovering an identity must not re-encode a shot.
    for key in ("seed", "inherited_seed", "take", "hold", "card_no", "card_id"):
        request.pop(key, None)
    request["prompt"] = _join_prompt(global_prompt, segment.get("prompt"), bfs=bfs)
    # A shot-scoped rewrite gets the same join: it stands in for the
    # segment's own sentence, not for the piece, so the global prompt goes
    # in front of it here exactly as it goes in front of typed text — which
    # is what keeps the timeline's global box a live input after refining.
    # An unmarked rewrite absorbed the join when it was written and is left
    # whole; see `refined_scope`.
    if refined_scope(segment) == "shot":
        request["refined"] = {**segment["refined"],
                              "body": _join_prompt(global_prompt,
                                                   segment["refined"].get("body"), bfs=bfs)}
    request["aspect"] = data.get("aspect", "16:9")
    request["short_edge"] = data.get("short_edge", rules_of(data).native_short_edge)
    # The two-pass choice travels with the canvas it is a property of.
    for key in ("upscale", "sample_edge", "refine_denoise", "refine_upscaler",
                "refine_steps"):
        request.pop(key, None)
        if key in data:
            request[key] = data[key]
    # The face pass is the piece's, resolved here against this card's own
    # switch — so what reaches the segment node is the answer rather than the
    # question, and a shot that turned it off carries no key at all and keeps
    # the cache entry it had before the feature existed.
    request.pop("face", None)
    face = face_for(data, segment)
    if face:
        request["face"] = face
    # The soundscape and the score are properties of the piece, not of one
    # shot — a cut is not where the room tone changes. A segment may still
    # say its own; an empty one inherits rather than clearing.
    if override is None:
        for key in ("soundscape", "music"):
            request[key] = str(segment.get(key) or data.get(key) or "")
    # The piece's stack, then what the members this shot cites wear, then the
    # shot's own — after every text above is final, since the middle one is
    # read off them. A piece whose cast wears nothing compiles to the bytes it
    # did before, so its segment nodes stay cache hits.
    citation_grammar = grammar.of(h3.ID) if cited_only else None
    request["loras"] = merge_loras(
        merge_loras(data.get("loras"), cast_loras(cast, request, family_grammar=citation_grammar)),
        segment.get("loras"))
    # The unblended tail length is the timeline's. A blend may carry a
    # separate audio window in its own seam payload.
    request["audio_tail_s"] = data.get("audio_tail_s", DEFAULT_AUDIO_TAIL_S)
    # The piece's own references, where this segment cites them — its own
    # text, or the global prompt riding in front of it. After every text
    # field above is final, so the scan reads exactly what will be
    # substituted; a segment citing none is byte-identical to one compiled
    # before the pool existed, which is what keeps its cache key still.
    merged_assets = _inject_pool(pool, request, cast=cast, family_grammar=citation_grammar)
    if merged_assets is not request.get("assets"):
        request["assets"] = merged_assets
    # The cast rides along whole and `compile_request` cuts it down to the
    # subjects this segment cites — the same division of labour the pool has,
    # and for the same reason: the citation scan wants the text after every
    # join above is final. Written only where there is a cast at all, so a piece
    # without one compiles to the bytes it did before the feature existed and
    # its segment nodes stay cache hits.
    if cast:
        request["subjects"] = [_subject_dict(s) for s in cast]
    # Nothing here resolves a cutout any more: a cut-out reference is a file the
    # picker already wrote (`creator/plate.py`), so what reaches the segment node
    # is the picture itself rather than an instruction to make one.
    return canonicalize_prompt_inputs(request)


# ---- one pass ---------------------------------------------------------------


def _asset_dict(asset):
    """`Asset` -> the blob shape `_parse_assets` reads. The inverse of parsing.

    Only what differs from the default is written, so the merged request looks
    like something a user could have typed and diffs cleanly against a segment's
    own list.
    """
    out = {"handle": asset.handle, "kind": asset.kind, "role": asset.role,
           "filename": asset.filename}
    if asset.reference_owner:
        out["reference_owner"] = asset.reference_owner
    if asset.retention_mode:
        out["retention_mode"] = asset.retention_mode
    if asset.track:
        out["track"] = asset.track
    # Video parsing defaults to max, unlike images. Omitting an explicit match
    # here changes both the reference canvas and the memory cost after a merge
    # or pool injection. Keep existing max serialization/cache keys unchanged.
    if asset.kind == "video" or asset.ref_size != "match":
        out["ref_size"] = asset.ref_size
    if asset.trim:
        out["trim"] = {"start": asset.trim[0], "end": asset.trim[1]}
    if asset.crop:
        out["crop"] = framing.to_dict(asset.crop)
    if asset.takes != "full":
        out["takes"] = asset.takes
    # The fields `_parse_assets` reads that used to be lost here: a plate's
    # panels — the handles the merged prompt cites — a guide's tracing op, which
    # is what routes a matte to the inpaint branch, and the cut-out flag. Each
    # was parsed on a card and silently absent from the merged pass (issue #47).
    if asset.cut:
        out["cut"] = True
    if asset.op:
        out["op"] = asset.op
    if asset.panels:
        out["panels"] = [_panel_dict(panel) for panel in asset.panels]
    # Pool injection and one-pass merging parse this again. Dropping the map
    # silently re-encodes the picture instead of using its saved conditioning.
    if asset.mods:
        out["mods"] = dict(asset.mods)
    if asset.replacement_origin:
        out["replacement_origin"] = dict(asset.replacement_origin)
    for key, value in (("description", asset.description), ("usage_rules", asset.usage_rules)):
        if value:
            out[key] = value
    return out


def _panel_dict(panel):
    """`Asset` (a panel) -> the blob shape `_parse_panels` reads."""
    out = {"handle": panel.handle, "filename": panel.filename}
    if panel.reference_owner:
        out["reference_owner"] = panel.reference_owner
    if panel.retention_mode:
        out["retention_mode"] = panel.retention_mode
    if panel.takes != "full":
        out["takes"] = panel.takes
    if panel.cut:
        out["cut"] = True
    if panel.rect:
        out["rect"] = list(panel.rect)
    if panel.crop:
        out["crop"] = framing.to_dict(panel.crop)
    for key, value in (("description", panel.description), ("usage_rules", panel.usage_rules)):
        if value:
            out[key] = value
    return out


def _renamed_text(text, rename):
    if not rename:
        return text
    pattern = re.compile(r"(?:(?<![\w@])|(?<=\(S))@(" + "|".join(
        re.escape(h) for h in sorted(rename, key=len, reverse=True)) + r")(?![\w-])")
    return subjects.substitute_prose(pattern, lambda m: "@" + rename[m[1]], text)


def _renamed(subject, rename):
    """A subject whose file handles are the ones the merged asset list uses."""
    if not rename:
        return subject
    pick = lambda h: rename.get(h, h) if h else h
    return subjects.Subject(
        handle=pick(subject.handle),
        sources=[pick(h) for h in subject.sources],
        takes=subject.takes,
        description=_renamed_text(subject.description, rename),
        usage_rules=_renamed_text(subject.usage_rules, rename),
        motion=[pick(h) for h in subject.motion],
        voice=[pick(handle) for handle in subject.voices],
        notes={pick(h): _renamed_text(text, rename) for h, text in subject.notes.items()},
        triggers={pick(h): words for h, words in subject.triggers.items()},
        features=[subjects.Feature(_renamed_text(feature.text, rename),
                                   _renamed_text(feature.instead, rename), feature.attr)
                  for feature in subject.features],
        seeded=subject.seeded,
        replaces=[pick(h) for h in subject.replaces],
        replaces_what=_renamed_text(subject.replaces_what, rename),
        replacement_reference_only=subject.replacement_reference_only,
        marker=subject.marker,
        loras=subject.loras,
        wears=subject.wears,
        send=subject.send,
    )


def _subject_dict(subject):
    """`Subject` -> the blob shape `subjects.parse` reads. The inverse of
    parsing, and like `_asset_dict` it writes only what differs from the
    default."""
    out = {"handle": subject.handle, "from": list(subject.sources)}
    if subject.takes != "person":
        out["takes"] = subject.takes
    # What they are, feature by feature — the rows the card holds. This is the
    # blob `compile_request` re-parses, so a feature missing here is a feature
    # the prompt never sees: it was left out, and every subject compiled through
    # a segment or a merged pass reached the model as a bare `from` list with
    # the general claim its `takes` word makes and nothing anybody had typed.
    # `seeded` rides with them, because an empty list means two different things
    # without it. See `subjects.Subject`.
    if subject.features:
        out["features"] = [
            {"is": f.text, **({"instead": f.instead} if f.instead else {}),
             **({"attr": f.attr} if f.attr else {})}
            for f in subject.features]
    if subject.seeded:
        out["seeded"] = True
    # A list, always, where there is one at all: `subjects.parse` still reads
    # the scalar a blob written before somebody could stand in for two clips
    # carries, but nothing writes one any more.
    if subject.replaces:
        out["replaces"] = list(subject.replaces)
    if subject.replacement_reference_only:
        out["replacement_reference_only"] = True
    if subject.motion:
        out["motion"] = list(subject.motion)
    if subject.notes:
        out["notes"] = dict(subject.notes)
    if subject.triggers:
        out["triggers"] = {h: ", ".join(words) for h, words in subject.triggers.items()}
    # The wardrobe whole, by family, so the family this segment renders on
    # picks its own row again when the request is re-parsed — and every other
    # family's row survives the round trip.
    if subject.wears:
        out["wears"] = {family: {**({"send": row["send"]} if row.get("send") else {}),
                                 **({"loras": [dict(e) for e in row["loras"]]} if row.get("loras") else {})}
                        for family, row in subject.wears.items()}
    for key, value in (("description", subject.description),
                       ("usage_rules", subject.usage_rules),
                       ("voice", subject.voice_data),
                       ("replaces_what", subject.replaces_what),
                       ("relationship", subject.marker)):
        if value:
            out[key] = value
    return out


def _agree(values, what, blank=""):
    """The one value the shots agree on, or an error naming the disagreement.

    One pass has one of each of these. A shot setting its own is a deliberate
    override in a chained timeline and simply has nowhere to go here, so it is
    refused rather than quietly resolved in favour of whichever shot came first.
    """
    distinct = [v for v in dict.fromkeys(values) if v and v != blank]
    if len(distinct) > 1:
        raise CompileError(
            f"the shots disagree about {what} ({', '.join(map(str, distinct))}) — "
            f"one pass has only one, so it has to be the same across the timeline"
        )
    return distinct[0] if distinct else blank


def _asset_identity(asset):
    """What a reference means, without its card-local spelling.

    A sheet's ordered panel metadata and a picture's saved renditions are part
    of its meaning, not just its filename. Aliases can deduplicate; different
    cuts, layouts, roles or conditioning inputs cannot.
    """
    return (asset.kind, asset.role, asset.filename, asset.track, asset.ref_size,
            asset.trim, asset.crop, asset.takes, asset.cut, asset.op, asset.rect,
            tuple(_asset_identity(panel) for panel in asset.panels),
            tuple(sorted(asset.mods.items())),
            tuple(sorted((key, str(value)) for key, value in asset.replacement_origin.items())))


def group_payload(data, start=0, end=None):
    """`timeline_data` + a run of segments -> one payload generating all of them.

    The segments in the run stop being renders of their own and become the shots
    of one Context-IR description. What that costs is everything a single pass
    can only have one of, and each of those is resolved here rather than
    deferred:

    - **One reference pool.** Handles are allocated per segment, so `img-1`
      means a different file in each of them. Every segment's attachments are
      merged — same file, role, trim and panel interpretation is the same reference:
      a face cited in shot 1 and again in shot 4 is one `<Picture N>` — and each
      shot's prompt is rewritten onto the merged handles before the labels are
      assigned. There is no second labelling scheme; `compile_request` does it.
    - **One keyframe pair.** A start frame opens the pass and an end frame closes
      it, so they belong to its first and last shot and nowhere else.
    - **One LoRA stack, one checkpoint, one soundscape.** Folded and checked for
      agreement rather than per shot.

    Each of those is now a question about the pass rather than about the whole
    timeline, which is the point of runs shorter than the strip: a pass of
    reference shots and a pass of keyframe shots are two generations and may
    disagree about all of it, where one pass over the same six shots could not.

    The seam flags are ignored here, not refused: they describe the seam in
    front of the run, which is `timeline_payloads`' business — and inside a run
    there are no seams at all, which is what merging means.
    """
    if piece_family(data) == h3.ID:
        data = _project_timeline_expressions(
            canonicalize_prompt_inputs(as_piece(data), expressions="recipe"), slice(start, end))
    else:
        data = canonicalize_prompt_inputs(data, expressions="omit")
    return _group_payload(data, start, end)


def _group_payload(data, start=0, end=None, reference_bindings=None, *, cited_only=None):
    if cited_only is None:
        cited_only = _timeline_cites_references(data)
    segments = timeline_segments(data)
    cards = segments[start:end]
    aligned_index = (next((index for index, card in enumerate(cards)
                           if aligned_guide_enabled(card)), None)
                     if piece_family(data) == h3.ID else None)
    bfs = aligned_index is not None
    if aligned_index is not None and len(cards) > 1:
        card_no = cards[aligned_index].get("card_no") or start + aligned_index + 1
        raise CompileError(f"segment {card_no}: An aligned guide requires its own generation pass. "
                           "Switch to Chain or remove the merge around this card.")
    override_index = next((index for index, card in enumerate(cards)
                           if card_global_overrides(card) is not None), None)
    if override_index is not None:
        if len(cards) > 1:
            card_no = cards[override_index].get("card_no") or start + override_index + 1
            raise CompileError(
                f"segment {card_no}: Card prompt overrides require a separate generation pass for each card.")
        request = _chained_request(data, cards[0], timeline_pool(data), "", timeline_cast(data),
                                   cited_only=cited_only)
        family_grammar = grammar.of(piece_family(data))
        body, _ = prompt_parts(request, family_grammar, bfs=bfs)
        return {"request": request, "shots": family_grammar.count_shots(body, 1),
                "continue": False, "continue_audio": False}
    group = [apply_field_refinement(segment, bfs=bfs)
             for segment in cards]
    if not group:
        raise CompileError("a pass needs at least one segment")
    # Absolute card numbers throughout: every refusal below names a segment the
    # user can go and look at, and "shot 2 of pass 3" is not a thing on screen.
    first_number = start + 1
    last_number = start + len(group)
    global_prompt = str(data.get("prompt") or "").strip()
    if bfs:
        global_prompt = contextir.without_bfs_trigger(global_prompt)
    family_grammar = grammar.of(piece_family(data))
    citation_grammar = family_grammar if cited_only else None
    sectioned = "retention_analysis" in family_grammar.written_sections
    group_sections = {}
    group_blocks = []
    standing_blocks_seen = set()
    subject_scopes, reference_scopes, target_windows = {}, {}, {}
    reference_annotations = []
    next_shot = 1
    global_prompt, global_sections = contextir.split_sections(global_prompt)
    _, standing_sections = prompt_parts({**data, "prompt": "",
                                         "refined": {"enabled": False}}, family_grammar)
    # Owned standing retention is carried by the live block layout below,
    # including the plain-text layout promoted by inheritance.
    standing_sections.pop("retention_analysis", None)
    for name, value in standing_sections.items():
        global_sections[name] = contextir.join_paragraphs(global_sections.get(name), value)
    global_sections = {name: terminal_period(value) for name, value in global_sections.items()}
    if sectioned:
        group_sections = global_sections
    else:
        global_prompt = contextir.join_paragraphs(global_prompt, *global_sections.values())
    pool = timeline_pool(data)
    pool_identities = {asset.handle: _asset_identity(asset) for asset in pool}
    cast = timeline_cast(data)
    # Local file aliases may mean different identities on different cards.
    cast_rename = {}
    cast_bindings, merged_cast = {}, {}
    # The global prompt opens the pass's first shot and the global audio fields
    # are merged into its one request, so a pool citation in any of them is that
    # shot's to carry — the merge below then owns it for the whole pass.
    global_texts = (global_prompt,
                    str(data.get("soundscape") or ""),
                    str(data.get("music") or ""), *group_sections.values(),
                    *_cited_texts({key: data[key] for key in ("prompt_sections", "retention_blocks")
                                  if key in data}))
    standing_pool = cited_pool(pool, {key: data[key] for key in
        ("prompt_sections", "retention_blocks", "retention_overrides") if key in data},
        family_grammar=citation_grammar)

    def binding(subject):
        return subject.sources, subject.motion, subject.voices, subject.replaces

    standing_cast = subjects.cited(cast, global_texts)
    pool_handles = {h for asset in pool if not asset.cut
                    for h in (asset.handle, *(p.handle for p in asset.panels if not p.cut))}
    for subject in standing_cast:
        if set((*subject.files, *subject.replaces)) <= pool_handles:
            cast_bindings[subject.handle] = {binding(subject): subject.handle}
            merged_cast[subject.handle] = subject

    assets = []          # the merged reference list, in first-appearance order
    position_of = {}     # dedup key -> index into `assets`
    counters = {}        # kind -> how many merged handles of it exist
    # Owners and panels share one namespace when the request is parsed again.
    # Reserve the pool up front: a reference first cited in a later shot must
    # not collide with a local owner or panel allocated by an earlier shot.
    reserved = {handle for asset in pool
                for handle in (asset.handle, *(p.handle for p in asset.panels))}
    used = reserved | {subject.handle for subject in cast}
    claimed = set()
    cast_handles = {subject.handle for subject in cast}

    def allocate(kind, preferred=None, pooled=False):
        # A pool entry may claim its reservation, but a shot-local override of
        # that entry is a second reference if its content/metadata differs.
        if preferred and preferred not in (claimed if pooled else used):
            used.add(preferred)
            claimed.add(preferred)
            return preferred
        while True:
            counters[kind] = counters.get(kind, 0) + 1
            handle = f"{_HANDLE_PREFIX[kind]}-{counters[kind]}"
            if handle not in used:
                used.add(handle)
                claimed.add(handle)
                return handle

    def merged_asset(asset):
        identity = _asset_identity(asset)
        # A local override has the pool's spelling, not its identity. Letting it
        # claim the reserved name would silently redirect unchanged global prose.
        pooled = pool_identities.get(asset.handle) == identity
        conflict = cast_handles.intersection(
            [asset.handle, *(panel.handle for panel in asset.panels)])
        if conflict:
            handle = sorted(conflict)[0]
            raise CompileError(f"@{handle} is both a subject and an attached file — "
                               "one @ must mean one thing; rename one of them")
        key = (asset.handle if pooled else None, identity)
        position = position_of.get(key)
        if position is None:
            position = position_of[key] = len(assets)
            handle = allocate(asset.kind, asset.handle if pooled else None, pooled)
            assets.append(replace(
                asset, handle=handle, description="", usage_rules="", retention_mode="",
                panels=tuple(replace(panel, handle=allocate(panel.kind, panel.handle, pooled),
                                     description="", usage_rules="", retention_mode="")
                             for panel in asset.panels)))
        return assets[position]

    def remember_asset(asset, target):
        if reference_bindings is None:
            return
        for part, merged in zip((asset, *asset.panels), (target, *target.panels)):
            entries = reference_bindings["assets"].setdefault(merged.handle, [])
            if not any(old.handle == part.handle and _asset_identity(old) == _asset_identity(part)
                       for old in entries):
                entries.append(part)

    shots = []           # (cut time in seconds, text) per shot
    audio_fields = {key: [str(data.get(key) or "")] for key in ("soundscape", "music")}
    at = 0.0
    stack = data.get("loras")
    piece_aspect_source = data.get("aspect_source")
    # "pill" and a pool handle survive the merge as they are — a pool asset
    # keeps its handle (see the rename note below); a card's asset is renamed,
    # and the loop translates it as it goes.
    merged_aspect_source = (
        "pill" if piece_aspect_source == "pill"
        else piece_aspect_source.get("handle")
        if (isinstance(piece_aspect_source, dict)
            and not piece_aspect_source.get("card"))
        else None)

    for number, segment in enumerate(group, start=first_number):
        seeded_notes = []
        inherited = inherited_prompt_inputs(data, segment)
        try:
            # A cited pool reference joins this shot exactly as it joins a
            # chained segment — the global texts count as the pass's first
            # shot's, since that is the shot the join lands on. The merge below
            # dedups on the handle, so a sheet cited in shots 1 and 4 lands in
            # the pool once and takes one <Picture N> — which is the point of
            # citing it twice.
            parsed = _parse_assets(_inject_pool(
                pool, inherited, extra_texts=global_texts if number == first_number else (),
                cast=cast, family_grammar=citation_grammar))
        except CompileError as exc:
            raise CompileError(f"shot {number}: {exc}") from exc

        if number == first_number:
            # Normally _inject_pool already supplies these in pool order. Only
            # seed an original that the first card shadows: the unrenamed global
            # description must still mean that original, even if every card has
            # its own override. Ordinary payload ordering/cache keys stay put.
            for asset in cited_pool(pool, {}, extra_texts=global_texts, cast=cast,
                                    family_grammar=citation_grammar):
                if not any(a.handle == asset.handle and _asset_identity(a) == _asset_identity(asset)
                           for a in parsed):
                    seeded = merged_asset(asset)
                    remember_asset(asset, seeded)
                    seeded_notes.extend((part, target) for part, target in
                        zip((asset, *asset.panels), (seeded, *seeded.panels))
                        if part.description or part.usage_rules or part.retention_mode)
                    for handle in (asset.handle, *(panel.handle for panel in asset.panels)):
                        cast_rename.setdefault(handle, handle)

        rename = {}
        original_assets = {asset.handle: asset for asset in parsed} if reference_bindings is not None else {}
        for asset in parsed:
            if asset.role == "first_frame" and number != first_number:
                raise CompileError(
                    f"shot {number} has a start frame, but the pass it is in opens on "
                    f"shot {first_number} — a start frame is the first frame a "
                    f"generation makes, so it can only be that shot's. Split the pass "
                    f"in front of shot {number} to give it one of its own."
                )
            if asset.role == "last_frame" and number != last_number:
                raise CompileError(
                    f"shot {number} has an end frame, but the pass it is in ends on "
                    f"shot {last_number} — an end frame is the last frame a generation "
                    f"makes, so it can only be that shot's. Split the pass after shot "
                    f"{number} to give it one of its own."
                )
            if asset.replacement_origin:
                origin = asset.replacement_origin
                source = next((a for a in parsed if a.handle == origin.get("handle")
                               and a.kind == "video"), None)
                if source:
                    # Bind before deduplication: the same marked picture on two
                    # cards may identify two different local source videos.
                    source_handle = rename.get(source.handle) or merged_asset(source).handle
                    asset = replace(asset, replacement_origin={**origin, "handle": source_handle})
            target_asset = merged_asset(asset)
            rename[asset.handle] = target_asset.handle
            cast_rename.setdefault(asset.handle, target_asset.handle)
            # Also map aliases on a deduplicated sheet: retaining only its first
            # owner's name leaves later shots citing panels that were discarded.
            for source, target in zip(asset.panels, target_asset.panels):
                rename[source.handle] = target.handle
                cast_rename.setdefault(source.handle, target.handle)
            # The piece's chosen aspect source, carried through the merge: the
            # request below is a single generation, so `{card, handle}` has to
            # become the handle the asset wears after renaming.
            if (isinstance(piece_aspect_source, dict)
                    and int(piece_aspect_source.get("card") or 0) == number
                    and piece_aspect_source.get("handle") == asset.handle):
                merged_aspect_source = target_asset.handle

        local_texts = _cited_texts(inherited, global_texts if number == first_number else (),
                                   citation_grammar)
        local_cast = subjects.cited(cast, local_texts)
        note_texts = local_texts + _usage_texts(inherited, local_cast)
        dormant_files = subjects.claimed(cast) - subjects.awake(local_cast, note_texts)
        dormant_files -= ({handle for text in note_texts for handle in _asset_citations(text)}
                          | set(subjects.speaking(note_texts)))
        noted_parts = [part for asset in parsed
                       if asset.role == "reference" and asset.handle not in dormant_files
                       for part in (asset, *asset.panels)]
        _reference_subjects([
            {"handle": part.handle, "description": part.description, "usage_rules": part.usage_rules}
            for part in (*noted_parts, *(part for part, _ in seeded_notes))],
            cast, local_cast)
        for subject in local_cast:
            rebound = _renamed(subject, {**cast_rename, **rename})
            variants = cast_bindings.setdefault(subject.handle, {})
            key = binding(rebound)
            if key not in variants:
                handle = subject.handle
                suffix = 2
                while variants and handle in used:
                    tail = f"_{suffix}"
                    handle = subject.handle[:32 - len(tail)] + tail
                    suffix += 1
                used.add(handle)
                variants[key] = handle
            rename[subject.handle] = variants[key]
        for subject in local_cast:
            rebound = _renamed(subject, {**cast_rename, **rename})
            merged_cast.setdefault(rebound.handle, rebound)
        if reference_bindings is not None:
            for asset in parsed:
                if asset.role != "reference" or asset.handle not in dormant_files:
                    original = original_assets[asset.handle]
                    target = next(a for a in assets if a.handle == rename[asset.handle])
                    remember_asset(original, target)
            for subject in local_cast:
                handles = reference_bindings["subjects"].setdefault(rename[subject.handle], [])
                if subject.handle not in handles:
                    handles.append(subject.handle)
            if number == first_number:
                for subject in standing_cast:
                    handles = reference_bindings["subjects"].setdefault(subject.handle, [])
                    if subject.handle not in handles:
                        handles.append(subject.handle)

        # A refined shot replaces the typed one here rather than downstream,
        # because the merged request is a single generation and `compile_request`
        # would otherwise see one `refined` blob standing for the whole strip.
        written = refined_body(segment)

        # One pass, single-pass substitution: a rename map applied in two passes
        # could turn this shot's img-1 into img-2 and then that into img-3.
        section_source = ({**segment, "retention_blocks": inherited["retention_blocks"]}
                          if isinstance(inherited.get("retention_blocks"), list) else segment)
        source_text, local_sections = prompt_parts(section_source, family_grammar, bfs=bfs)
        if sectioned:
            for name, value in (refined_sections(segment, family_grammar) or {}).items():
                if value != local_sections.get(name):
                    local_sections[name] = contextir.join_paragraphs(local_sections.get(name), value)
        text = terminal_period(_renamed_text(source_text, rename).strip())
        if sectioned:
            count = max(1, len(contextir.SHOT_RE.findall(mask_techniques(text))))
            scope = list(range(next_shot, next_shot + count))
            next_shot += count
            for n in scope:
                target_windows[n] = [at, at + float(segment.get("duration_s", 6) or 0)]
            for part, target in seeded_notes:
                reference_annotations.append({"handle": target.handle,
                    "description": _renamed_text(part.description, {part.handle: target.handle}),
                    "usage_rules": _renamed_text(part.usage_rules, {part.handle: target.handle}),
                    **({"retention_mode": part.retention_mode} if part.retention_mode else {}),
                    **({"shots": scope} if len(group) > 1 else {})})
            for part in noted_parts:
                if part.description or part.usage_rules or part.retention_mode:
                    reference_annotations.append({"handle": rename[part.handle],
                        "description": _renamed_text(part.description, rename),
                        "usage_rules": _renamed_text(part.usage_rules, rename),
                        **({"retention_mode": part.retention_mode} if part.retention_mode else {}),
                        **({"shots": scope} if len(group) > 1 else {})})
            for name, value in local_sections.items():
                value = _renamed_text(value, rename)
                if name == "retention_analysis":
                    group_blocks.append({"type": "text", "text": value, "shots": scope})
                elif name in (contextir.SOUNDSCAPE_FIELD, contextir.MUSIC_FIELD):
                    key = "soundscape" if name == contextir.SOUNDSCAPE_FIELD else "music"
                    audio_fields[key].append(value)
                else:
                    group_sections[name] = contextir.join_paragraphs(group_sections.get(name), terminal_period(value))
            for subject in local_cast:
                subject_scopes.setdefault(rename[subject.handle], []).extend(scope)
            if number == first_number:
                for subject in standing_cast:
                    subject_scopes.setdefault(subject.handle, []).extend(scope)
            for asset in parsed:
                if asset.role == "reference":
                    reference_scopes.setdefault(rename[asset.handle], []).extend(scope)
            for asset in standing_pool:
                reference_scopes.setdefault(asset.handle, []).extend(scope)
            for block in retention_blocks(inherited, local_cast):
                standing = block.get("_source_scope") == "piece"
                if standing and block["type"] == "text":
                    index = block.get("_source_index")
                    if index in standing_blocks_seen:
                        continue
                    standing_blocks_seen.add(index)
                    # Standing text names pool handles, not the first card's
                    # possibly shadowed local aliases. It applies across the
                    # pass and is emitted once, not once per card.
                    group_blocks.append({"type": "text", "text": block["text"]})
                    continue
                block = {**block, "shots": scope}
                if block["type"] == "text":
                    block["text"] = _renamed_text(block["text"], rename)
                else:
                    subject = next(s for s in local_cast if s.handle == block["handle"])
                    block["handle"] = rename[subject.handle]
                    block["rules"] = _renamed_text(str(block.get("rules") or subject.usage_rules), rename)
                previous = next((old for old in group_blocks
                    if standing and old.get("_source_scope") == "piece"
                    and old.get("type") == "subject" and old.get("handle") == block.get("handle")
                    and old.get("rules") == block.get("rules")
                    and old.get("override") == block.get("override")), None)
                if previous is not None:
                    previous["shots"].extend(scope)
                else:
                    siblings = [i for i, old in enumerate(group_blocks)
                        if standing and old.get("_source_scope") == "piece"
                        and old.get("type") == "subject" and old.get("handle") == block.get("handle")]
                    if siblings:
                        group_blocks.insert(siblings[-1] + 1, block)
                    else:
                        group_blocks.append(block)
        else:
            for part, target in seeded_notes:
                reference_annotations.append({"handle": target.handle,
                    "description": _renamed_text(part.description, {part.handle: target.handle}),
                    "usage_rules": _renamed_text(part.usage_rules, {part.handle: target.handle}),
                    "intervals": [[at, at + float(segment.get("duration_s", 6) or 0)]]})
            for part in noted_parts:
                if part.description or part.usage_rules:
                    reference_annotations.append({"handle": rename[part.handle],
                        "description": _renamed_text(part.description, rename),
                        "usage_rules": _renamed_text(part.usage_rules, rename),
                        "intervals": [[at, at + float(segment.get("duration_s", 6) or 0)]]})
            if number != first_number and isinstance(inherited.get("retention_blocks"), list):
                inherited = {**inherited, "retention_blocks": [block
                    for block in inherited["retention_blocks"]
                    if block.get("type") != "text" or block.get("_source_scope") != "piece"]}
            rules_input = {**inherited,
                "retention_overrides": [rename.get(h, h) for h in inherited.get("retention_overrides") or ()]}
            if isinstance(inherited.get("retention_blocks"), list):
                rules_input["retention_blocks"] = [
                    {**b, "handle": rename.get(b.get("handle"), b.get("handle"))}
                    if b.get("type") == "subject" else b for b in inherited["retention_blocks"]]
            rules = _retention_text(rules_input, [_renamed(s, {**cast_rename, **rename}) for s in local_cast],
                                   text, structured=False)
            text = contextir.join_paragraphs(text,
                *(_renamed_text(value, rename) for value in local_sections.values()), rules)
            group_blocks.extend({"type": "subject", "handle": rename[s.handle], "override": True}
                                for s in local_cast if s.usage_rules)
        # Audio prose can cite these same references. Compare/join it only
        # after the shot's aliases have been mapped to the merged namespace.
        for key, values in audio_fields.items():
            values.append(_renamed_text(str(segment.get(key) or ""), rename))
        # The standing description of the piece opens the description, which is
        # where the guide puts the style and the initial composition — in front
        # of typed text, and in front of a shot-scoped rewrite, which stands in
        # for the shot alone. Only a rewrite from before the scope marker
        # existed absorbed the global itself and is not given it a second time;
        # see `refined_scope`. A terminator is added when the user left none,
        # because without one the two clauses run together into a sentence
        # neither of them is.
        if number == first_number and global_prompt and (not written
                                                         or refined_scope(segment) == "shot"):
            text = contextir.join_paragraphs(terminal_period(global_prompt), text)
        shots.append((at, text))
        at += float(segment.get("duration_s", 6) or 0)

        stack = merge_loras(
            merge_loras(stack, cast_loras(
                cast, inherited,
                extra_texts=global_texts if number == first_number else ())),
            segment.get("loras"))

    # How the shots of one pass become one description, which is the family's —
    # see `Grammar.join_shots`. The same grammar that composes the finished
    # prompt, so a family cannot join its shots one way and be described the
    # other.
    try:
        body = family_grammar.join_shots(shots)
    except ValueError as exc:
        raise CompileError(str(exc)) from exc

    request = {
        "prompt": body,
        "assets": [_asset_dict(a) for a in assets],
        "loras": stack,
        # The whole clip is one generation, so there is one duration and it snaps
        # to the 17n+5 grid once, at the end — not per shot.
        "duration_s": at,
        "aspect": data.get("aspect", "16:9"),
        **({"aspect_source": merged_aspect_source} if merged_aspect_source else {}),
        "short_edge": data.get("short_edge", rules_of(data).native_short_edge),
        # The two-pass choice is the timeline's, like the canvas it belongs to.
        **{key: data[key] for key in ("upscale", "sample_edge", "refine_denoise",
                                      "refine_upscaler", "refine_steps") if key in data},
        # The unblended sound seam's tail is the timeline's setting, the same
        # one `_chained_request` writes; a merged pass used to fall back to the
        # default on its own seam (issue #47).
        "audio_tail_s": data.get("audio_tail_s", DEFAULT_AUDIO_TAIL_S),
    }
    for key in ("soundscape", "music"):
        request[key] = _agree(audio_fields[key], key)
    # One pass is one face pass. The cards in a merged run are a single
    # generation, so a card that turned it off inside one is asking for
    # something a pass cannot do — refused by name here rather than resolved in
    # favour of whichever card came first, exactly like the checkpoint pin below.
    faces = [face_for(data, segment) for segment in group]
    _agree([face_label(face) for face in faces], "the face pass")
    if faces[0]:
        request["face"] = faces[0]
    # Screens ride on a pass of one card as they would on the card. Over several
    # merged cards they would have to follow the shot list's own cuts, one
    # screen to each card's stretch of the clip, and nothing says which card a
    # stretch belongs to until after it is decoded — so that is refused by name
    # rather than guessed.
    if any(segment.get("screens") for segment in group):
        if len(group) > 1:
            raise CompileError(
                f"cards {first_number}-{last_number} are merged into one pass, and "
                f"screens on a merged pass are not supported — take the screens "
                f"off, or split the cards into passes of their own")
        request["screens"] = group[0]["screens"]
    # One pass is one reference pool, so the reference form's analysis sections
    # describe the whole clip and are the timeline's rather than a shot's. Only
    # the sections: the body is the assembled shot list above.
    #
    # Only when the pass *is* the timeline. The refiner writes one set of
    # sections for a one-pass strip and has no way yet to write one per pass, so
    # a partially merged timeline would otherwise put the same reference
    # analysis into passes it does not describe.
    sections = (refined_sections(data, family_grammar)
                if len(group) == len(segments) else None)
    if sections:
        request["refined"] = {"sections": sections}
    if group_sections:
        # The public per-segment inputs cover summary and retention. Other
        # hand-written H3 fields remain explicit, so none is lost in a merge.
        owned = {name: value for name, value in group_sections.items()
                 if name in ("summary", "retention_analysis")}
        extras = {name: value for name, value in group_sections.items() if name not in owned}
        if owned:
            request["prompt_sections"] = owned
        if extras:
            request["prompt"] = contextir.join_paragraphs(
                *(f"{name}: {value}" for name, value in extras.items()),
                f"detailed_description: {body}")
    if group_blocks:
        if group_sections.get("retention_analysis"):
            group_blocks.insert(0, {"type": "text", "text": group_sections["retention_analysis"]})
        request["retention_blocks"] = group_blocks
    if subject_scopes:
        request["subject_scopes"] = {handle: sorted(set(values))
                                     for handle, values in subject_scopes.items()}
    if reference_scopes:
        request["reference_scopes"] = {handle: sorted(set(values))
                                       for handle, values in reference_scopes.items()}
    if len(group) > 1 and target_windows:
        request["target_windows"] = target_windows
    if reference_annotations:
        request["reference_annotations"] = reference_annotations
    # One pass is one generation, so it carries the whole cast and
    # `compile_request` cuts it down to whoever the assembled description cites.
    if cast:
        ordered = [merged_cast[h] for s in cast for h in cast_bindings.get(s.handle, {}).values()]
        ordered += [_renamed(s, cast_rename) for s in cast if s.handle not in cast_bindings]
        request["subjects"] = [_subject_dict(s) for s in ordered]
    pin = _agree([s.get("checkpoint") for s in group], "the checkpoint", blank="auto")
    if pin != "auto":
        request["checkpoint"] = pin
    if aligned_index is not None:
        request["aligned_guide"] = {key: value for key, value in cards[aligned_index]["aligned_guide"].items()
                                    if key != "head_frames"}
        # A guide requires a single-card pass, so this is also the rename
        # map used for its prose. Its source must follow the very same alias.
        source = request["aligned_guide"].get("asset")
        if isinstance(source, dict) and source.get("handle") in rename:
            request["aligned_guide"]["asset"] = {**source, "handle": rename[source["handle"]]}

    # `shots` is counted off the finished description rather than taken as the
    # number of cards, because a card may number several shots of its own. The
    # end frame is reached by the last of them, whichever card wrote it.
    #
    # No canvas and no seam flags: both are facts about this pass's place among
    # the others, which is `timeline_payloads`' to say. A pass compiled alone —
    # `compile_single` — is the whole timeline and has neither.
    # How many shots this pass holds — the family's count, since only a family
    # that numbers its shots has anything in the text to count. Only H3 reads
    # the number (the end frame is reached by the last shot, and
    # `contextir.instruction` says which); it rides on the payload either way so
    # the pass can describe itself.
    return {"request": request,
            "shots": max(next_shot - 1, family_grammar.count_shots(body, len(group)))
                     if sectioned else family_grammar.count_shots(body, len(group)),
            "continue": False, "continue_audio": False}


def single_payload(data):
    """`timeline_data` -> one payload, the whole timeline as a single generation.

    The one-pass case of `group_payload`, kept under its own name because that
    is what a timeline with no merged run in it and `render: "single"` still
    means to every caller that only ever wanted all of it.
    """
    return group_payload(data)


def prompt_binding(compiled):
    """Exact model-label/media binding, independent of freeform source prose."""
    def reference(asset):
        row = _asset_dict(asset)
        for key in ("description", "usage_rules", "retention_mode", "replacement_annotation"):
            row.pop(key, None)
        for panel in row.get("panels", []):
            for key in ("description", "usage_rules", "retention_mode"):
                panel.pop(key, None)
        return row
    value = {
        "mode": compiled.mode, "checkpoint": compiled.checkpoint,
        "labels": compiled.labels, "subject_labels": compiled.subject_labels,
        "references": [reference(asset) for asset in [
            *compiled.ref_images, *compiled.ref_videos, *compiled.ref_audios,
            *[item for item in (compiled.first_frame, compiled.last_frame) if item is not None]]],
        "subjects": [{"handle": subject.handle, "from": list(subject.sources),
            "motion": list(subject.motion), "voice": subject.voice_data,
            "replaces": list(subject.replaces), "takes": subject.takes} for subject in compiled.cast],
        "continues": compiled.continues, "ends_on": compiled.ends_on,
        "storyboard": compiled.storyboard,
    }
    if compiled.aligned_guide is not None or compiled.guide_head_frames:
        value["bfs_guide"] = {
            "asset": reference(compiled.aligned_guide) if compiled.aligned_guide is not None else None,
            "head_frames": compiled.guide_head_frames,
        }
    return json.loads(json.dumps(value))


def compile_segment(payload, image_size_lookup=None, family=registry.DEFAULT_VIDEO):
    """One payload from `timeline_payloads` or `single_payload` -> `Compiled`.

    `family` is not read off the payload, because it is not in one: a payload is
    one generation's request and its place in the strip, and which architecture
    renders it is the *piece's* answer. The two callers that have a piece in hand
    — the render loop, through `Family.compile`, and each family's own segment
    node — supply it; everything else is compiling for H3 and says so by
    default.
    """
    spec = payload.get("canvas")
    compiled = compile_request(
        payload["request"], image_size_lookup, family=family,
        continues=bool(payload.get("continue")),
        guide_head_frames=payload.get("guide_head_frames", 0),
        continues_audio=bool(payload.get("continue_audio")),
        carries_sound=bool(payload.get("sound")),
        shots=int(payload.get("shots", 1)),
        feather=int(payload.get("feather", 1)),
        feather_pin=bool(payload.get("feather_pin")),
        seam_restore=payload.get("seam_restore", 0.0),
        seam_audio_handoff=payload.get("seam_audio_handoff", "pcm"),
        seam_audio_frames=payload.get("seam_audio_frames", 0),
        seam_join_match=payload.get("seam_join_match", False),
        seam_diagnostics=payload.get("seam_diagnostics", False),
        seam_handoff=payload.get("seam_handoff"),
        seam_clown_source=payload.get("seam_clown_source"),
        motion_fix=bool(payload.get("motion_fix")),
        # The seam on this pass's *far* side, stamped on by `timeline_payloads`
        # when the pass after it is supplied footage.
        ends_on=bool(payload.get("ends_on")),
        ends_on_audio=bool(payload.get("ends_on_audio")),
        ends_feather=int(payload.get("ends_feather", 1)),
        ends_feather_pin=bool(payload.get("ends_feather_pin")),
        # Stamped on by `timeline_payloads` with the cells it is made of, and
        # with how firmly it holds where the piece said.
        storyboard=payload.get("storyboard") if (payload.get("storyboard") or {}).get("cells") else None,
        canvas_spec=CanvasSpec(**spec) if spec else None)
    expected = payload.get("prompt_override_binding")
    if expected is not None and expected != prompt_binding(compiled):
        raise CompileError("final-prompt draft references changed; reopen What the model reads and enable Force edit again")
    return compiled


def compile_single(data, image_size_lookup=None):
    """`timeline_data` -> the one `Compiled` a one-pass render generates."""
    return compile_segment(single_payload(data), image_size_lookup,
                           family=piece_family(data))


def compile_timeline(data, image_size_lookup=None):
    """`timeline_data` dict -> one `Compiled` per segment, in play order.

    Each segment is a whole generation, as capable as a lone Creator node —
    same references, same LoRAs, same checkpoint routing. Only three things are
    the timeline's rather than the segment's: the prompt every segment inherits,
    the canvas they must all share to be concatenable at the end, and whether a
    segment starts from the previous one's last frame.
    """
    compiled = []
    for index, payload in enumerate(timeline_payloads(data, image_size_lookup)):
        try:
            compiled.append(compile_segment(payload, image_size_lookup,
                                            family=piece_family(data)))
        except CompileError as exc:
            raise CompileError(f"segment {index + 1}: {exc}") from exc
    return compiled
