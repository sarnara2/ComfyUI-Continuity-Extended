"""Build the native H3 Image character-sheet graph."""

import math
from pathlib import PurePosixPath
from secrets import randbits
from types import SimpleNamespace

from . import crop, settings as preferences
from .families.h3image import still
from .sheet import SheetError
from .prompt_techniques import unwrap_techniques

_MP = preferences.SHEET_SIZES
_BODY = {"short": 1.7, "regular": 2.2, "tall": 2.5}
_GRAIN = {"off": None, "light": (2, 0.95), "medium": (3, 0.95), "strong": (3, 0.8)}
_LCM_GRAIN_STEPS = 8
_FAST_SIGMAS = (1.0, 0.923077, 0.0)
_FAST_LORA = "minimax_h3_pdmd_2nfe_comfyui.safetensors"
_FAST_MODELS = (
    "minimax_h3_image_pruned_int8_convrot.safetensors",
    "minimax_h3_image_pruned_w4a8.safetensors",
)
_EXPRESSIONS = (
    "calm, relaxed face",
    "big, warm smile",
    "surprised, raised eyebrows",
    "annoyed, slight frown",
)
DEFAULT_LAYOUT = "turnaround"
VIEW_LABELS = {
    "portrait": "Face close-up",
    "front": "Front",
    "three-quarter-left": "Left three-quarter",
    "three-quarter-right": "Right three-quarter",
    "profile-left": "Left profile",
    "profile-right": "Right profile",
    "back": "Back",
}
_VIEW_PROMPTS = {
    "front": "a straight-on front view, looking directly at the camera",
    "three-quarter-left": "a three-quarter view turned 45 degrees toward the left edge of the image",
    "three-quarter-right": "a three-quarter view turned 45 degrees toward the right edge of the image",
    "profile-left": "an exact 90-degree left-facing profile, nose pointing toward the left edge of the image",
    "profile-right": "an exact 90-degree right-facing profile, nose pointing toward the right edge of the image",
    "back": "a straight-on rear view, facing away from the camera",
}
LAYOUTS = {
    DEFAULT_LAYOUT: {"label": "Classic four views", "view_rows": (
        ("front", "three-quarter-left", "profile-left", "back"),)},
    "both-sides": {"label": "Both profiles", "view_rows": (
        ("front", "profile-left", "profile-right", "back"),)},
    "front-angles": {"label": "Three front angles", "view_rows": (
        ("front", "three-quarter-left", "three-quarter-right"),)},
    "six-views": {"label": "Six-view turnaround", "view_rows": (
        ("front", "three-quarter-left", "profile-left"),
        ("back", "three-quarter-right", "profile-right"))},
    "wide-turnaround": {"label": "Wide turnaround", "aspect_ratio": "16:9", "portrait_weight": 1.3,
                        "view_rows": (("front", "profile-right", "back"),)},
    "wide-front-angles": {"label": "Wide front angles", "aspect_ratio": "3:2", "portrait_weight": 2.5,
                          "view_rows": (("front", "three-quarter-left", "profile-left"),)},
    "closeup-turnaround": {"label": "Close-up turnaround", "aspect_ratio": "2:1", "closeups": True,
                           "view_rows": (("front", "three-quarter-left", "back"),)},
    "front-face-portrait": {"label": "Portrait · frontal face close-up", "aspect_ratio": "2:3",
                            "closeups": True, "single_portrait": True, "view_rows": (("front",),)},
}
_FOUR_POSITIONS = ("Far left", "Second", "Third", "Far right")
_THREE_POSITIONS = ("Left", "Center", "Right")
_OUTFIT_SCOPES = {"whole": "entire outfit", "top": "upper-body clothing", "bottom": "lower-body clothing"}
_PROP_SCOPES = {
    "right-hand": "in the character's right hand",
    "left-hand": "in the character's left hand",
    "right-hip": "at the character's right hip",
    "left-hip": "at the character's left hip",
    "back": "on the character's back",
}
_CHANGE_ROLES = ("outfit", "body", "pose", "prop", "expression")
_DEFAULTS = {
    "title": "",
    "megapixels": 4,
    "layout": DEFAULT_LAYOUT,
    "portrait_side": "left",
    "body": "regular",
    "framing": "source",
    "background": "",
    "changes": "",
    "change_refs": {},
    "details": "",
    "faces": "none",
    "sheet_expression": "",
    "expressions": _EXPRESSIONS,
    "expression_refs": {},
    "speed": "standard",
    "grain": "off",
    "save_views": False,
    "include_photo": False,
    "seed": 20261014,
    "loras": (),
}
# First-open defaults are separate from the implicit settings of saved/API sheets.
_NEW_SHEET_DEFAULTS = {
    "layout": "wide-turnaround",
    "megapixels": preferences.SHEET_DEFAULTS["megapixels"],
    "sampling": {**still.PRESTAGE_ROW, "steps": preferences.SHEET_DEFAULTS["steps"], "exact_image_sigmas": True},
    "seed": None,
    "seed_mode": "random",
}
_FOLDERS = {"model": "diffusion_models", "clip": "text_encoders", "vae": "vae", "fast_lora": "loras"}


def _object(value, label):
    if value is None:
        return {}
    if not isinstance(value, dict):
        raise SheetError(f"{label} must be an object")
    return value


def _choice(settings, key, allowed):
    value = settings[key]
    if value not in allowed:
        raise SheetError(f"choose a supported sheet {key}")
    return value


def _text(value, label, limit):
    if not isinstance(value, str) or len(value) > limit or "\0" in value:
        raise SheetError(f"sheet {label} must be text up to {limit} characters")
    return value.strip()


def _prompt_text(value, label, limit):
    return _text(unwrap_techniques(value) if isinstance(value, str) else value, label, limit)


def _integer(value, label, upper):
    if type(value) is not int or not 0 <= value <= upper:
        raise SheetError(f"sheet {label} must be an integer from 0 to {upper}")
    return value


def _sampling_choices():
    from comfy.samplers import KSampler

    return {"sampler_name": KSampler.SAMPLERS, "scheduler": KSampler.SCHEDULERS}


def _sampling_settings(value):
    if value is None:
        return None  # A previously saved sheet used the Euler-only sampler.
    saved = _object(value, "sheet sampling")
    row = {key: saved.get(key, default) for key, default in still.H3IMAGE_ROW.items()}
    row["exact_image_sigmas"] = saved.get("exact_image_sigmas", True)
    if not _integer(row["steps"], "steps", 200):
        raise SheetError("sheet steps must be an integer from 1 to 200")
    cfg = row["cfg"]
    if type(cfg) not in (int, float) or not 0 <= cfg <= 30:
        raise SheetError("sheet CFG must be a number from 0 to 30")
    if type(row["exact_image_sigmas"]) is not bool:
        raise SheetError("sheet official sigmas must be on or off")
    for key, names in _sampling_choices().items():
        _choice(row, key, names)
    return row


def _sampling_plan(settings):
    if settings["speed"] == "fast":
        return {"steps": len(_FAST_SIGMAS) - 1, "cfg": 1.0, "sampler_name": "euler",
                "scheduler": None, "official_sigmas": False, "grain": "off"}
    row = settings["sampling"] or {**still.H3IMAGE_ROW, "exact_image_sigmas": True}
    exact = still.exact_sigma_sampler(SimpleNamespace(**row), row["exact_image_sigmas"])
    sampler = exact or row["sampler_name"]
    euler_cleanup = row["steps"] == still.OFFICIAL_SIGMA_STEPS and sampler == "euler" and row["cfg"] == 1.0
    lcm_cleanup = row["steps"] == _LCM_GRAIN_STEPS and sampler == "lcm"
    return {"steps": row["steps"], "cfg": row["cfg"], "sampler_name": sampler,
            "scheduler": None if exact else row["scheduler"], "official_sigmas": exact is not None,
            "grain": settings["grain"] if euler_cleanup or lcm_cleanup else "off"}


def _change_settings(value):
    saved = _object(value, "sheet change references")
    if saved.keys() - _CHANGE_ROLES:
        raise SheetError("choose a supported sheet change reference role")
    active = {}
    for role in _CHANGE_ROLES:
        row = _object(saved.get(role), f"sheet {role} change reference")
        path = _text(row.get("path", ""), f"{role} reference path", 2048)
        prompt = _prompt_text(row.get("prompt", ""), f"{role} instruction", 800)
        if not path and not prompt:
            continue
        options = {"path": path, "prompt": prompt}
        if path:
            options["crop"] = crop.parse(row.get("crop"), f"sheet {role} reference")
        if role == "outfit":
            options["scope"] = row.get("scope", "whole")
            _choice(options, "scope", tuple(_OUTFIT_SCOPES))
        elif role == "prop":
            options["scope"] = row.get("scope", "right-hand")
            _choice(options, "scope", tuple(_PROP_SCOPES))
        active[role] = options
    return active


def _expression_settings(value):
    saved = _object(value, "sheet expression references")
    if saved.keys() - {"main", "faces"}:
        raise SheetError("choose a supported sheet expression reference position")

    def photo(item, label):
        if item is None:
            return None
        reference = _object(item, label)
        path = _text(reference.get("path", ""), f"{label} path", 2048)
        if not path:
            raise SheetError(f"{label} needs one still picture")
        return {"path": path, "crop": crop.parse(reference.get("crop"), label)}

    rows = saved.get("faces", (None,) * len(_FOUR_POSITIONS))
    if not isinstance(rows, (list, tuple)) or len(rows) != len(_FOUR_POSITIONS):
        raise SheetError("choose one expression reference per face position")
    return {"main": photo(saved.get("main"), "main sheet expression photo"),
            "faces": [photo(item, f"face expression photo {slot}") for slot, item in enumerate(rows, 1)]}


def _settings(body):
    if not isinstance(body, dict):
        raise SheetError("sheet request must be an object")
    settings = {**_DEFAULTS, **_object(body.get("settings"), "sheet settings")}
    _integer(settings["megapixels"], "size", 16)
    _choice(settings, "megapixels", _MP)
    for key, choices in (("body", tuple(_BODY)), ("layout", tuple(LAYOUTS)), ("portrait_side", ("left", "right")),
                         ("framing", ("source", "full")),
                         ("faces", ("none", "angles", "expressions")),
                         ("speed", ("standard", "fast")), ("grain", tuple(_GRAIN))):
        _choice(settings, key, choices)
    for key in ("save_views", "include_photo"):
        if type(settings[key]) is not bool:
            raise SheetError(f"sheet {key} must be on or off")
    if LAYOUTS[settings["layout"]].get("single_portrait"):
        settings.update(faces="none", save_views=False, include_photo=False)
    settings["sampling"] = _sampling_settings(settings.get("sampling"))
    settings["change_refs"] = _change_settings(settings["change_refs"])
    settings["expression_refs"] = _expression_settings(settings["expression_refs"])
    for key, limit in (("title", 160), ("background", 800), ("changes", 2000), ("details", 1200),
                       ("sheet_expression", 250)):
        settings[key] = (_text if key == "title" else _prompt_text)(settings[key], key, limit)
    if settings["seed"] is not None:
        _integer(settings["seed"], "seed", (1 << 53) - 1)
    expressions = settings["expressions"]
    if not isinstance(expressions, (list, tuple)) or len(expressions) != 4:
        raise SheetError("choose four sheet expressions")
    settings["expressions"] = tuple(_prompt_text(value, "expression", 250) or default
                                    for value, default in zip(expressions, _EXPRESSIONS))
    if not isinstance(settings["loras"], (list, tuple)) or len(settings["loras"]) > 32:
        raise SheetError("choose up to 32 sheet LoRAs")
    crop.parse(body.get("crop"), "sheet reference")
    _integer(body.get("padding", 0), "padding", 512)
    return settings


def _dimensions(megapixels, body, layout):
    pixels = megapixels * 1048576
    grid = 32
    aspect = layout.get("aspect_ratio")
    if aspect:
        aspect_width, aspect_height = map(int, aspect.split(":"))
        unit_width, unit_height = aspect_width * grid, aspect_height * grid
        units = math.isqrt(pixels // (unit_width * unit_height))
        width, height = units * unit_width, units * unit_height
    else:
        view_rows = layout["view_rows"]
        shape = _BODY[body]
        rows, columns = len(view_rows), len(view_rows[0])
        view_width = math.floor(math.sqrt(pixels / (rows * columns * shape)) / grid) * grid
        width = columns * view_width
        height = rows * round(view_width * shape / grid) * grid
    face_height = (width + 2 * grid) // (4 * grid) * grid
    return width, height, face_height


def _sentence(text):
    return text.rstrip(".").strip()


def _view_prompt(view_rows):
    if len(view_rows) == 1:
        views = view_rows[0]
        positions = _FOUR_POSITIONS if len(views) == 4 else _THREE_POSITIONS
        return " ".join(f"{position}: {_VIEW_PROMPTS[view]}." for position, view in zip(positions, views))
    return " ".join(
        f"{name} row, left to right: "
        + " ".join(f"{position}: {_VIEW_PROMPTS[view]}." for position, view in zip(_THREE_POSITIONS, row))
        for name, row in zip(("Top", "Bottom"), view_rows)
    )


def _wide_view_prompt(layout, portrait_side, use_change_pose):
    weight = layout["portrait_weight"]
    body_side = "right" if portrait_side == "left" else "left"
    portrait = (
        f"On the far {portrait_side}, one large full-height frontal head-and-shoulders close-up of <Subject 1>, "
        f"looking at the camera. This portrait panel is about {weight:g} times as wide as each body panel."
    )
    body_order = "; ".join(_VIEW_PROMPTS[view] for view in layout["view_rows"][0])
    pose = "same specified pose" if use_change_pose else "same relaxed standing pose"
    body = (
        f"On the {body_side} of the close-up, three equal-width whole-body panels of <Subject 1>, "
        f"ordered from left to right: {body_order}. Show the {pose} from head to shoes "
        "in every body panel, with room above the head and below the feet. Infer obscured details consistently."
    )
    placements = (portrait, body) if portrait_side == "left" else (body, portrait)
    return (
        "Use exactly four separate full-height panels side by side across a wide landscape canvas. "
        + " ".join(placements)
        + " Preserve the natural proportions of the face and body, and frame each view without stretching. "
        "Leave a clear vertical gap between neighboring views. No overlapping subjects, borders, labels or words."
    )


def _change_prompt(role, settings, picture, single_portrait):
    source = f"<Picture {picture}>" if picture is not None else None
    instruction = settings["prompt"]
    if role == "outfit":
        garment = _OUTFIT_SCOPES[settings["scope"]]
        change = (f"Use {source} as the reference for the {garment} only. " if source else
                  f"Change only the {garment} in this clothing instruction. ")
        rule = "Keep the resulting garment cut, materials, details and colors consistent across all visible views."
    elif role == "body":
        change = (f"Use {source} for build and body proportions only. " if source else
                  "Change only the build and body proportions in this body instruction. ")
        rule = "Keep the new build consistent from every angle and fit the resulting clothing to that build."
    elif role == "pose":
        change = (f"Use {source} for stance, weight balance, torso and limb placement only. " if source else
                  "Change only the stance, weight balance, torso and limb placement in this pose instruction. ")
        rule = ("Apply only details visible within the frontal face close-up."
                if single_portrait else
                "Show the same pose from each requested body angle, rotating the viewpoint around the character.")
    elif role == "expression":
        change = (_photo_expression(picture) + " " if source else
                  "Change only <Subject 1>'s facial expression. Preserve the reference person's identity and facial structure. ")
        rule = "Apply the expression consistently wherever the face is visible, including the main close-up."
    else:
        placement = _PROP_SCOPES[settings["scope"]]
        change = (f"Use {source} for the prop design and scale only. " if source else
                  "Use the prop described in this instruction. ")
        rule = (f"Keep the same prop {placement} wherever visible unless a written instruction specifies another "
                "placement. Keep the character's pose and adjust only the grip as needed.")
    if instruction:
        end = "" if instruction.endswith((".", "!", "?", "。", "！", "？")) else "."
        change += f"Follow this role-specific instruction for any details it specifies: {instruction}{end} "
    return change + rule


def _change_prompts(settings, single_portrait):
    refs = []
    next_picture = 2  # Picture 1 always identifies the person being edited.
    for role, entry in settings.items():
        path = entry["path"]
        picture = next_picture if path else None
        refs.append({"role": role, "picture": picture, "path": path,
                     "prompt": _change_prompt(role, entry, picture, single_portrait)})
        if path:
            next_picture += 1
    return refs


def _expression_plan(settings, change_refs):
    photos = settings["expression_refs"]
    main = None if "expression" in settings["change_refs"] else photos["main"]
    face_refs = []
    if settings["faces"] == "expressions":
        for slot, photo in enumerate(photos["faces"], 1):
            if photo is not None:
                face_refs.append({"slot": slot, "path": photo["path"], "picture": len(face_refs) + 3})
    return {
        "main": {"path": main["path"], "picture": 2 + sum(row["picture"] is not None for row in change_refs)} if main else None,
        "faces": face_refs,
    }


def _photo_expression(picture):
    return (f"Use <Picture {picture}> only for facial expression, including the eyebrows, eyelids, mouth and cheek tension. "
            "Keep <Subject 1>'s own identity, facial structure, skin, hair, gaze direction and the requested head angle.")


def _plan(settings):
    layout_id = settings["layout"]
    layout = LAYOUTS[layout_id]
    view_rows = layout["view_rows"]
    width, height, face_height = _dimensions(settings["megapixels"], settings["body"], layout)
    background = _sentence(settings["background"]) or "a plain white backdrop with even white lighting"
    details = _sentence(settings["details"])
    additional_details = f" Where those features are not shown in the reference, use these details: {details}." if details else ""
    changes = settings["changes"]
    single_portrait = bool(layout.get("single_portrait"))
    change_refs = _change_prompts(settings["change_refs"], single_portrait)
    expression_refs = _expression_plan(settings, change_refs)
    main_expression_photo = expression_refs["main"]
    expression_change = "expression" in settings["change_refs"]
    expression = "" if main_expression_photo or expression_change else _sentence(settings["sheet_expression"])
    if change_refs:
        appearance = (
            "Keep the identity, facial features, hair and distinguishing marks of <Subject 1> from <Picture 1>. "
            "Apply the following changes to this one person consistently across all sheet panels wherever visible. "
            "Preserve every unspecified appearance detail from the original person.\n"
            + "\n".join(entry["prompt"] for entry in change_refs) + "\n"
        )
        if changes:
            appearance += ("Apply these general appearance changes to the features they name. A role's written "
                           "instruction takes precedence for any feature it names; use the reference images for the "
                           "remaining details:\n" + changes + "\n")
        if details:
            appearance += f"Fill in details outside the original photo only where compatible with these changes: {details}."
    elif changes:
        appearance = (
            "Preserve the identity of <Subject 1> and all appearance details not specified below. "
            "Apply these appearance changes consistently in every view wherever visible, even where the original photo differs:\n"
            + changes + "\n"
        )
        if details:
            appearance += f"Fill in details outside the reference photo only where consistent with those changes: {details}."
    elif expression or main_expression_photo:
        appearance = (
            "Preserve the referenced person's identity, facial structure, hair, skin, body proportions, clothing, "
            "accessories and distinguishing marks." + additional_details
        )
    else:
        appearance = (
            "Fully preserve the same face, hair, skin, body proportions, clothing, accessories and distinguishing marks "
            "from the reference." + additional_details
        )
    subject = "portrait" if single_portrait else "character reference sheet"
    prompt = f"The person in <Picture 1> is <Subject 1>. {appearance} Create a {subject} on {background}. "
    use_change_pose = "pose" in settings["change_refs"]
    if single_portrait:
        prompt += ("Show exactly one frontal face close-up of <Subject 1> on a vertical 2:3 canvas. "
                   "Center the face square to the camera at eye level, both cheeks equally visible. "
                   "Keep the face dominant in a tight head-and-shoulders framing. Show the neck and just the "
                   "tops of the shoulders. Keep the entire hairstyle in the frame, with a small margin above "
                   "and on both sides of the hair. "
                   "No additional views, panels, borders or text.")
    elif "portrait_weight" in layout:
        prompt += _wide_view_prompt(layout, settings["portrait_side"], use_change_pose)
    elif layout.get("closeups"):
        prompt += ("Show exactly three equally sized, tightly framed head-and-shoulders close-ups of <Subject 1> "
                   "in a single row, with matching scale, lighting and eye level. Frame from just above the hair "
                   "to the shoulders, with clear spacing and no borders or words. " + _view_prompt(view_rows))
        if use_change_pose:
            prompt += " Apply the pose details only within the visible head-and-shoulders crop and keep the requested camera angles."
    else:
        rows = len(view_rows)
        columns = len(view_rows[0])
        count = {3: "three", 4: "four", 6: "six"}[rows * columns]
        arrangement = "in a single row" if rows == 1 else "in two rows of three with a clear horizontal gap"
        framing = (
            "Show the whole body in every view, from the top of the head to the shoes, "
            "with room above the head and below the feet. Infer obscured details consistently."
            if settings["framing"] == "full" else
            "Match the framing of <Picture 1> in every view, ending at the same part of the body as the reference."
        )
        pose = "in the same specified pose" if use_change_pose else "standing in the same relaxed pose"
        prompt += (
            f"Show exactly {count} equally sized views of <Subject 1> {pose}, "
            f"evenly spaced {arrangement}, without overlapping, borders or words. {_view_prompt(view_rows)} {framing}"
        )
    if main_expression_photo:
        prompt += (" " + _photo_expression(main_expression_photo["picture"])
                   + " Apply this same facial expression wherever <Subject 1>'s face is visible, including the main close-up when present.")
    elif expression:
        prompt += (" Use this facial expression consistently wherever the face is visible, including the main close-up "
                   f"when present: {expression}. Preserve the person's facial structure and identity.")

    faces = settings["faces"]
    face_prompt = None
    if faces != "none":
        if change_refs:
            face_appearance = ("Use <Picture 1> for identity and facial features. Follow the changed appearance in "
                               "<Picture 2>, including any visible clothing and accessories, in every portrait.")
        elif changes:
            face_appearance = ("Use <Picture 1> for identity and follow the changed appearance in <Picture 2> "
                               "in each portrait. " + appearance)
        else:
            face_appearance = "Keep the same person's facial proportions, hair, skin, clothing, accessories and headwear."
        face_prompt = (
            "<Picture 1> is the original photo of <Subject 1> and <Picture 2> is their completed character sheet. "
            f"{face_appearance} "
            "Create four square, equally sized head-and-shoulder portraits of <Subject 1> in one row "
            f"on {background}, with space above the head and between portraits, without borders or words. "
        )
        if faces == "angles":
            face_prompt += _view_prompt(LAYOUTS[DEFAULT_LAYOUT]["view_rows"])
            if main_expression_photo or expression_change:
                face_prompt += " Keep the expression shown in the completed sheet in <Picture 2> across all visible angles."
            elif expression:
                face_prompt += f" Keep this facial expression across all visible angles: {expression}."
        else:
            face_photos = {row["slot"]: row["picture"] for row in expression_refs["faces"]}
            expression_row = " ".join(
                f"{label}: " + (_photo_expression(face_photos[slot]) if slot in face_photos else f"{_sentence(expression)}.")
                for slot, (label, expression) in enumerate(zip(_FOUR_POSITIONS, settings["expressions"]), 1)
            )
            face_prompt += "Each portrait faces the camera; only the expression changes. " + expression_row
    if settings["loras"]:
        from .compile_image import CompileError, active_image_loras, collect_triggers

        try:
            triggers = collect_triggers(active_image_loras(settings["loras"]))
        except CompileError as exc:
            raise SheetError("choose installed sheet LoRAs and valid strengths") from exc
        if triggers:
            prefix = f"{', '.join(triggers)}, "
            prompt = prefix + prompt
            if face_prompt:
                face_prompt = prefix + face_prompt
    layout_meta = {"aspect_ratio": layout["aspect_ratio"]} if "aspect_ratio" in layout else {}
    if "portrait_weight" in layout:
        layout_meta.update(portrait_side=settings["portrait_side"], portrait_weight=layout["portrait_weight"])
    if layout.get("closeups"):
        layout_meta["closeups"] = True
    return {"width": width, "height": height, "face_width": width if face_prompt else 0,
            "face_height": face_height if face_prompt else 0, "layout": layout_id, "view_rows": view_rows, **layout_meta,
            "prompt": prompt, "face_prompt": face_prompt, "title": settings["title"], "seed": settings["seed"],
            "sampling": _sampling_plan(settings), "change_refs": change_refs, "expression_refs": expression_refs}


def plan(body):
    return _plan(_settings(body))


def _basename(name):
    return PurePosixPath(name.replace("\\", "/")).name.casefold()


def _matches(field, name):
    name = _basename(name)
    normalized = name.replace("-", "_")
    if field == "fast_lora":
        return name == _FAST_LORA
    if field == "clip":
        return ("qwen3vl" in normalized or "qwen3_vl" in normalized) and "minimax_h3" in normalized
    if field == "vae":
        return "h3_image" in normalized and "vae" in normalized
    return ("h3_image" in normalized
            and not any(word in normalized for word in ("vae", "lora", "pdmd", "ref2va", "fl2va", "t2va")))


def _installed_files():
    import folder_paths

    return {field: folder_paths.get_filename_list(folder) for field, folder in _FOLDERS.items()}


def _choices(installed=None):
    if installed is None:
        installed = _installed_files()
    return {field: [name for name in names if _matches(field, name)] for field, names in installed.items()}


def _recommended(choices):
    preferred = {
        "model": _FAST_MODELS,
        "clip": ("qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors", "qwen3vl_32b_minimax_h3_int8_convrot.safetensors"),
        "vae": ("minimax_h3_image_vae_fp16.safetensors",),
        "fast_lora": (_FAST_LORA,),
    }
    defaults = {}
    for field, names in choices.items():
        by_base = {_basename(name): name for name in names}
        defaults[field] = next((by_base[name] for name in preferred[field] if name in by_base), names[0] if names else "")
    return defaults


def capabilities(new_sheet_preferences=None):
    import folder_paths

    choices = _choices()
    first_open = new_sheet_preferences if new_sheet_preferences is not None else preferences.SHEET_DEFAULTS
    new_sheet = {**_NEW_SHEET_DEFAULTS, "megapixels": first_open["megapixels"],
                 "sampling": {**_NEW_SHEET_DEFAULTS["sampling"], "steps": first_open["steps"]}}
    options = {"defaults": dict(_DEFAULTS), "change_reference_roles": _CHANGE_ROLES,
               "models": choices, "model_defaults": _recommended(choices),
               "render_sizes": {name: {body: {mp: _dimensions(mp, body, layout)[:2] for mp in _MP}
                                       for body in _BODY} for name, layout in LAYOUTS.items()},
               "new_sheet_defaults": new_sheet, "layouts": LAYOUTS, "view_labels": VIEW_LABELS,
               "sampling": {**still.prestage_sampling(), "legacy_row": still.H3IMAGE_ROW, "grain_custom_sigmas": True,
                            "grain_lcm_steps": _LCM_GRAIN_STEPS,
                            "choices": _sampling_choices()}}
    try:
        still.require_support()
    except ValueError as error:
        return {"available": False, "reason": str(error), **options, "loras": []}
    return {"available": True, **options, "loras": folder_paths.get_filename_list("loras")}


def _registered_name(name, available):
    if not isinstance(name, str) or not name:
        return None
    if name in available:
        return name
    path = name.replace("\\", "/")
    return next((entry for entry in available if entry.replace("\\", "/") == path), None)


def resolve_sheet_models(requested, speed="standard", *, prestage=False):
    installed = _installed_files()
    choices = _choices(installed)
    requested = _object(requested, "sheet models")
    selected = _recommended(choices)
    for field in still.FIELDS:
        # The PreStage weight picker allows installed files with user-defined names.
        # Match their entire relative path, including when a workflow travels across OSes.
        available = installed[field] if prestage else choices[field]
        name = _registered_name(requested.get(field, selected[field]), available)
        if not name:
            raise SheetError(f"choose an installed MiniMax H3 Image {field}")
        selected[field] = name
    if speed == "fast":
        name = requested.get("fast_lora", selected["fast_lora"])
        selected["fast_lora"] = _registered_name(name, choices["fast_lora"])
        if not selected["fast_lora"]:
            raise SheetError("choose the installed MiniMax H3 Image pDMD 2-step LoRA")
        if _basename(selected["model"]) not in _FAST_MODELS:
            raise SheetError("fast sheets require a MiniMax H3 Image checkpoint supported by the pDMD LoRA")
    return selected


def _reference(body):
    from PIL import Image
    import folder_paths

    from . import lift, media

    name = body.get("reference")
    if not isinstance(name, str) or not name.strip() or len(name) > 2048 or "\0" in name:
        raise SheetError("pick one reference picture for the sheet")
    name = name.strip()
    scoped = lift.scoped_source(name)
    if not scoped and not folder_paths.exists_annotated_filepath(name):
        raise SheetError("pick the reference picture again to use it from this project")
    try:
        with Image.open(media.resolve(name)) as picture:
            if getattr(picture, "is_animated", False):
                raise SheetError("pick a single still picture for the sheet")
            width, height = picture.size
            if picture.getexif().get(274) in (5, 6, 7, 8):
                width, height = height, width
    except (OSError, Image.DecompressionBombError) as error:
        raise SheetError("the sheet reference could not be read as a still picture") from error
    loader = "ContinuityLiftLoadImage" if scoped else "LoadImage"
    return name, loader, (width, height)


def _change_reference(entry):
    try:
        return _reference({"reference": entry["path"]})
    except (OSError, ValueError) as error:
        raise SheetError(f"The {entry['role']} change reference could not be read. Pick the image again.") from error


def _expression_reference(entry):
    try:
        return entry["crop"], _reference({"reference": entry["path"]})
    except (OSError, ValueError) as error:
        raise SheetError("The sheet expression photo could not be read. Pick the image again.") from error


def _extra_reference(graph, framing, reference):
    path, loader, size = reference
    image = graph.node(loader, image=path).out(0)
    return crop.nodes(graph, image, framing, size)


def _source(graph, body, reference):
    name, loader, size = reference
    image = graph.node(loader, image=name).out(0)
    framing = crop.parse(body.get("crop"), "sheet reference")
    image = crop.nodes(graph, image, framing, size)
    width, height = crop.size(size, framing)
    pad = body.get("padding", 0)
    # Bring cropped and padded input close to one megapixel as the reference
    # workflow does. Both axes use the same scale before pixel rounding.
    scale = math.sqrt(1048576 / ((width + 2 * pad) * (height + 2 * pad)))
    # Bound the exceptional panorama whose aspect would exceed core's canvas.
    scale = min(scale, 16384 / max(width + 2 * pad, height + 2 * pad))
    inner_w, inner_h = (max(1, round(side * scale)) for side in (width, height))
    if (inner_w, inner_h) != (width, height):
        image = graph.node("ImageScale", image=image, upscale_method="lanczos",
                           width=inner_w, height=inner_h, crop="disabled").out(0)
    if not pad:
        return image
    pad = max(1, round(pad * scale))
    canvas = graph.node("EmptyImage", width=inner_w + 2 * pad, height=inner_h + 2 * pad,
                        batch_size=1, color=0xFFFFFF).out(0)
    return graph.node("ImageCompositeMasked", destination=canvas, source=image,
                      x=pad, y=pad, resize_source=False).out(0)


def _user_loras(entries):
    import folder_paths

    from .compile_image import active_image_loras

    installed = set(folder_paths.get_filename_list("loras"))
    # The shared picker stores forward slashes. The core loader expects the
    # name exactly as it appears in its native filename list.
    by_picker_name = {name.replace("\\", "/"): name for name in installed}
    for entry in active_image_loras(entries):
        name = entry["name"]
        strength = float(entry.get("strength", 1))
        if not isinstance(name, str) or not math.isfinite(strength) or abs(strength) > 100:
            raise SheetError("choose installed sheet LoRAs and valid strengths")
        native = name if name in installed else by_picker_name.get(name.replace("\\", "/"))
        if native is None:
            raise SheetError("choose installed sheet LoRAs and valid strengths")
        if _matches("fast_lora", native):
            raise SheetError("Use Fast mode to apply the pDMD LoRA.")
        yield native, strength


def _sample(graph, *, model, vae, clip, prompt, width, height, references, settings, sampling):
    images = {f"images.image_{index}": image for index, image in enumerate(references, 1)}
    conditioning = graph.node(still.CONDITIONING_NODE, clip=clip, vae=vae,
                              prompt=prompt, width=width, height=height, **images)
    positive, latent = conditioning.out(0), conditioning.out(1)
    fast = settings["speed"] == "fast"
    cleanup = _GRAIN[sampling["grain"]]
    if cleanup and sampling["sampler_name"] == "lcm":
        cleanup_steps, amplitude = cleanup
        sampler = graph.node("ContinuityH3ImageSheetLCM", cleanup_steps=cleanup_steps, amplitude=amplitude).out(0)
        sigmas = graph.node("BasicScheduler", model=model, scheduler=sampling["scheduler"],
                            steps=sampling["steps"], denoise=1.0).out(0)
        negative = graph.node("ConditioningZeroOut", conditioning=positive).out(0)
        sampled = graph.node("SamplerCustom", model=model, add_noise=True, noise_seed=settings["seed"],
                             cfg=sampling["cfg"], positive=positive, negative=negative, sampler=sampler,
                             sigmas=sigmas, latent_image=latent).out(0)
        return graph.node("VAEDecode", samples=sampled, vae=vae).out(0)
    if settings["sampling"] is not None and not fast and cleanup is None:
        row = SimpleNamespace(**settings["sampling"], seed=settings["seed"])
        negative = graph.node("ConditioningZeroOut", conditioning=positive).out(0)
        exact_sampler = sampling["sampler_name"] if sampling["official_sigmas"] else None
        sampled = still.sample_image(graph, model, positive, negative, latent, row,
                                     exact_sampler=exact_sampler)
        return graph.node("VAEDecode", samples=sampled, vae=vae).out(0)
    if fast or sampling["official_sigmas"]:
        values = _FAST_SIGMAS if fast else still.OFFICIAL_IMAGE_SIGMAS
        sigmas = graph.node("ManualSigmas", sigmas=", ".join(map(str, values))).out(0)
    else:
        sigmas = graph.node("BasicScheduler", model=model, scheduler=sampling["scheduler"],
                            steps=sampling["steps"], denoise=1.0).out(0)
    euler = graph.node("KSamplerSelect", sampler_name="euler").out(0)
    noise = graph.node("RandomNoise", noise_seed=settings["seed"]).out(0)
    guider = graph.node("BasicGuider", model=model, conditioning=positive).out(0)

    def euler_pass(noise, sigmas, latent):
        return graph.node("SamplerCustomAdvanced", noise=noise, guider=guider, sampler=euler,
                          sigmas=sigmas, latent_image=latent).out(0)

    if cleanup is None:
        latent = euler_pass(noise, sigmas, latent)
    else:
        steps, amplitude = cleanup
        early = graph.node("SplitSigmas", sigmas=sigmas, step=sampling["steps"] - 1 - steps)
        middle = graph.node("SplitSigmas", sigmas=early.out(1), step=steps)
        latent = euler_pass(noise, early.out(0), latent)
        lcm = graph.node("SamplerLCM", s_noise=amplitude, s_noise_end=amplitude, noise_clip_std=0.0).out(0)
        # Match the original cleanup branch's CFG 1, with no added initial
        # noise: LCM introduces the controlled noise inside the middle steps.
        latent = graph.node("SamplerCustom", model=model, add_noise=False, noise_seed=settings["seed"],
                            cfg=1.0, positive=positive, negative=positive, sampler=lcm,
                            sigmas=middle.out(0), latent_image=latent).out(0)
        latent = euler_pass(graph.node("DisableNoise").out(0), middle.out(1), latent)
    return graph.node("VAEDecode", samples=latent, vae=vae).out(0)


def build(body):
    """Validate the file choices and emit a ComfyUI API graph without running it."""
    from comfy_execution.graph_utils import GraphBuilder

    from . import render_image
    from .sheet_image_output import OUTPUT_NODE, new_run_name

    settings = _settings(body)
    if settings["seed"] is None:
        settings["seed"] = randbits(53)
    dimensions = _plan(settings)
    still.require_support()
    files = resolve_sheet_models(body.get("models"), settings["speed"], prestage=body.get("model_source") == "prestage")
    reference = _reference(body)
    changes = [(settings["change_refs"][entry["role"]]["crop"], _change_reference(entry))
               for entry in dimensions["change_refs"] if entry["picture"] is not None]
    expression_refs = dimensions["expression_refs"]
    photos = settings["expression_refs"]
    if expression_refs["main"]:
        changes.append(_expression_reference(photos["main"]))
    face_photos = [_expression_reference(photos["faces"][row["slot"] - 1]) for row in expression_refs["faces"]]
    weights = render_image.ImageWeights(arch=still.ARCH, files=files)
    payload = SimpleNamespace(control=None, refs=[reference[0], *(extra[0] for _, extra in changes + face_photos)],
                              checkpoint_field="model")
    render_image.check(weights, payload, still)
    render_image.check_vision(weights, payload, still)

    graph = GraphBuilder(prefix="sheet-")
    clip = render_image.emit_loader(graph, weights, "clip", type=still.CLIP_TYPE)
    vae = render_image.emit_loader(graph, weights, "vae")
    model = render_image.emit_unet(graph, weights, "model")
    loras = list(_user_loras(settings["loras"]))
    if settings["speed"] == "fast":
        loras.insert(0, (files["fast_lora"], 1.0))
    for name, strength in loras:
        model = graph.node(still.LORA_NODE, model=model, lora_name=name,
                           strength_model=strength).out(0)
    model = render_image.core.graph_preview(graph, model, weights, render_image.PREVIEW_FPS)
    source = _source(graph, body, reference)
    references = [source, *(_extra_reference(graph, framing, ref) for framing, ref in changes)]
    shared = {"clip": clip, "vae": vae, "model": model, "width": dimensions["width"],
              "settings": settings, "sampling": dimensions["sampling"]}
    sheet = _sample(graph, references=references, prompt=dimensions["prompt"], height=dimensions["height"], **shared)
    files = {}
    if dimensions["face_prompt"]:
        face_references = [source, sheet, *(_extra_reference(graph, framing, ref) for framing, ref in face_photos)]
        files["faces"] = _sample(graph, references=face_references, prompt=dimensions["face_prompt"],
                                 height=dimensions["face_height"], **shared)
    if "portrait_side" in dimensions:
        files["portrait_side"] = dimensions["portrait_side"]
    name = new_run_name()
    graph.node(OUTPUT_NODE, sheet=sheet, source=source, run_name=name,
               save_views=settings["save_views"], include_photo=settings["include_photo"],
               layout=settings["layout"], title=settings["title"], **files)
    return graph.finalize(), {**dimensions, "name": name}
