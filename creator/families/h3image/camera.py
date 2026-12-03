"""Bind the H3 Image PreStage camera to its selected picture for this render only."""
import re

from ...compile import CompileError


def _filename(row):
    return row.get("filename") if isinstance(row, dict) else row


def _same_frame(left, right):
    return (_filename(left) == _filename(right)
            and (left.get("crop") if isinstance(left, dict) else None) == right.get("crop"))


def _angle(row):
    if not isinstance(row, dict):
        return None
    angle = row.get("camera_angle")
    return (angle if isinstance(angle, dict) and angle.get("source") == row.get("filename")
            and angle.get("crop") == row.get("crop") else None)


def camera_inputs(data, authored, limit):
    """Return the staged inputs and the original used to size their canvas."""
    assets = [authored.get("init"), *(authored.get("refs") or [])]
    if any(isinstance(row, dict) and row.get("role") == "guide" for row in assets):
        # An inpaint mask stays registered to the original, unprojected picture.
        first_picture = next((row for row in data.get("refs") or []
                              if isinstance(row, dict) and row.get("role") != "guide"), None)
        return data, first_picture
    active = [(row, angle) for row in assets if (angle := _angle(row))]
    if not active:
        return data, None
    if len(active) != 1:
        raise CompileError("Choose one source picture for the camera angle.")
    from ...location_sheet import _camera_direction, _plain_text, image_name
    source, angle = active[0]
    try:
        direction = _camera_direction(angle.get("pose"))
        direction = _plain_text(angle.get("instruction", "")) or direction
        projection = angle.get("projection")
        guide = image_name(projection.get("filename")) if isinstance(projection, dict) else None
    except ValueError as exc:
        raise CompileError(str(exc)) from exc

    original = list(data.get("refs") or [])
    source_index = next((i for i, row in enumerate(original) if _same_frame(row, source)
                         and (not source.get("handle") or isinstance(row, dict)
                              and row.get("handle") == source["handle"])), None)
    order = [i for i in range(len(original)) if i != source_index]
    refs = [original[source_index] if source_index is not None else source, *(original[i] for i in order)]
    slots = {i + 1: pos for pos, i in enumerate(order, start=2)}
    if source_index is not None:
        slots[source_index + 1] = 1
    capacity = limit - len(data.get("screens") or [])
    init = data.get("init")
    init_slot = None
    if isinstance(init, dict):
        init_slot = next((i for i, row in enumerate(refs, 1) if _same_frame(row, init)), None)
        if init_slot is None and len(refs) < capacity:
            refs.append(init)
            init_slot = len(refs)
    if guide and len(refs) < capacity:
        refs.insert(0, {"filename": guide})
        slots = {key: slot + 1 for key, slot in slots.items()}
        if init_slot:
            init_slot += 1
        brief = ("Use <Picture 1> as the target camera composition of <Picture 2>. "
                 "Keep its framing and perspective, completing missing areas from the original picture.")
    else:
        guide = None
        brief = "Rephotograph <Picture 1> from the following camera viewpoint."

    # Written numeric citations and screen trackers keep their original subjects.
    # @handles are resolved against the new order by the normal compiler next.
    def renumber(match):
        number = int(match[1])
        return f"<Picture {slots.get(number, number + len(refs) - len(original))}>"

    prompt = re.sub(r"<Picture (\d+)>", renumber, str(data.get("prompt") or ""))
    prepared = dict(data, refs=refs)
    if init_slot:
        prompt = re.sub(r"(?<![\w@])@init\b", f"<Picture {init_slot}>", prompt)
        # Noise around the requested composition. The original is still shown
        # to the encoder and keeps its canvas geometry in both cases.
        prepared["init"] = ({"filename": guide, "denoise": init.get("denoise", 0.65)} if guide
                            else {**source, "denoise": 1.0})
    elif init is None and authored.get("edit_first"):
        # The projected picture guides composition and may be smaller or have
        # a slightly different ratio. The selected source is the edited image.
        prepared["init"] = {**source, "denoise": 1.0}
    prepared["prompt"] = "\n\n".join(filter(None, (prompt, f"{brief} {direction}")))
    return prepared, source if prepared.get("init") is not None else None
