"""Observe emitted loader and sampler nodes through ComfyUI's progress API.

These are loader-node wall times, not whole-render time or deferred GPU copies.
No model weights, file contents, sampling callback or cache behavior is changed.
The bounded records contain identifiers and numbers only. Missing callbacks are
unknown: dependencies skipped by ComfyUI's graph cache need not emit any event.
"""

from collections import OrderedDict
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
import math
from threading import RLock
from time import perf_counter, time

SCOPE = "model_loader_nodes"
MAX_RUNS = 64
MAX_NODES = 512
HANDLER = "continuity-model-timing"
LOADER_CLASSES = frozenset({
    "UNETLoader", "CLIPLoader", "DualCLIPLoader", "TripleCLIPLoader", "VAELoader",
    "CheckpointLoaderSimple", "CheckpointLoader", "ControlNetLoader",
    "ModelPatchLoader", "LatentUpscaleModelLoader", "UnetLoaderGGUF", "CLIPLoaderGGUF",
    "DualCLIPLoaderGGUF", "TripleCLIPLoaderGGUF", "UNETLoaderMultiGPU",
    "CLIPLoaderMultiGPU", "VAELoaderMultiGPU", "UnetLoaderGGUFMultiGPU",
    "CLIPLoaderGGUFMultiGPU",
})
SAMPLER_CLASSES = frozenset({
    "KSampler", "KSamplerAdvanced", "SamplerCustom", "SamplerCustomAdvanced",
    "ContinuityH3Sampler", "XFuserSamplerCustomAdvanced", "XFuserKSamplerAdvanced",
    "MiniMaxH3RefinePass", "MiniMaxH3FacePass", "MiniMaxH3MotionFix",
    "MiniMaxH3SeamRestore", "MiniMaxH3GuidePass", "MiniMaxReDetailPass",
    "ContinuityH3JointSample",
})
PHASE_SAMPLERS = frozenset({"MiniMaxH3RefinePass", "MiniMaxH3FacePass",
                           "MiniMaxH3MotionFix", "MiniMaxH3SeamRestore",
                           "MiniMaxH3GuidePass", "MiniMaxReDetailPass", "ContinuityH3JointSample"})
PRIMARY_SAVE_CLASSES = frozenset({"MiniMaxH3Save", "ContinuityH3JointSave", "ContinuitySeedHunterSave"})
PROCESSING_CLASSES = {"MiniMaxH3Reel": "decode", "ContinuityTake": "save",
                      **dict.fromkeys(PRIMARY_SAVE_CLASSES, "save")}


@dataclass
class _Run:
    prompt_id: str
    owner: str
    client_id: object = None
    loaders: dict = field(default_factory=dict)
    samplers: dict = field(default_factory=dict)
    processors: dict = field(default_factory=dict)
    cards: dict = field(default_factory=dict)
    card_sampling_nodes: dict = field(default_factory=dict)
    sampling: object = None
    finishing: object = None
    finishing_cycle: int = 0
    rendering_seconds: float | None = None
    rendering_since: float | None = None
    rendering_windows: set = field(default_factory=set)
    rendering_partial: bool = False
    first_step: dict = field(default_factory=lambda: {"status": "pending", "at_ms": None})
    first_sample_start: dict = field(default_factory=lambda: {"status": "pending", "at_ms": None})
    sequence: int = 0
    finalized: bool = False
    started: float | None = None
    generation_starts: dict = field(default_factory=dict)
    generation_ends: dict = field(default_factory=dict)


@dataclass(eq=False)
class _SamplingWindow:
    run: _Run | None = None
    node_id: str | None = None
    started: float | None = None


_runs = OrderedDict()
_lock = RLock()
_sampling_window = ContextVar("continuity_sampling_window", default=None)


def _send(event, payload, client_id):
    try:
        from server import PromptServer
        instance = PromptServer.instance
        if instance is not None:
            instance.send_sync(event, payload, client_id)
    except Exception:
        # A disconnected UI or an older progress API must not break a render.
        pass


def _owner(registry, node_id):
    try:
        return str(registry.dynprompt.get_real_node_id(str(node_id)))
    except Exception:
        return str(node_id)


def _environment():
    try:
        from comfy_execution.progress import get_progress_state, ProgressHandler
        from comfy_execution.utils import get_executing_context
        context = get_executing_context()
        if context is None or not context.prompt_id:
            return None
        registry = get_progress_state()
        if str(registry.prompt_id) != str(context.prompt_id):
            return None
        return registry, ProgressHandler, str(context.prompt_id), _owner(registry, context.node_id)
    except (ImportError, AttributeError):
        return None


def _new_run(prompt_id, owner):
    key = (prompt_id, owner)
    run = _runs.get(key)
    if run is None:
        try:
            from server import PromptServer
            client_id = getattr(PromptServer.instance, "client_id", None)
        except ImportError:
            client_id = None
        run = _Run(prompt_id, owner, client_id)
        _runs[key] = run
        while len(_runs) > MAX_RUNS:
            _runs.popitem(last=False)
    else:
        _runs.move_to_end(key)
    return run


def _rendering_report(run, now):
    if run.rendering_seconds is None:
        return None
    active = run.rendering_since is not None
    running = max(0.0, now - run.rendering_since) if active else 0.0
    return {"elapsed_ms": round((run.rendering_seconds + running) * 1000, 3),
            "active": active}


def _pause_rendering(run, now):
    if run.rendering_since is None:
        return False
    run.rendering_seconds += max(0.0, now - run.rendering_since)
    run.rendering_since = None
    return True


def _snapshot_fields(run, now):
    """Keep server wall-clock event dates separate from monotonic interval ages."""
    return {"first_step": dict(run.first_step),
            "first_sample_start": dict(run.first_sample_start),
            "rendering": _rendering_report(run, now),
            "rendering_scope": "sampling_steps",
            "rendering_partial": run.rendering_partial,
            "snapshot_at_ms": round(now * 1000, 3)}


def _union_ms(intervals):
    total, boundary = 0.0, None
    for start, end in sorted(intervals):
        end = max(start, end)
        total += end - (start if boundary is None else max(start, min(end, boundary)))
        boundary = end if boundary is None else max(boundary, end)
    return round(total * 1000, 3)


def _finishing_report(run, now=None):
    """Only measured output-node intervals, never the gap after sampling."""
    if run.finishing is None:
        return None
    now = perf_counter() if now is None else now
    rows = [(node_id, row) for node_id, row in run.processors.items()
            if row.get("cycle") == run.finishing_cycle]
    active = [(node_id, row) for node_id, row in rows if row["status"] == "running"]
    intervals = [row["interval"] for _, row in rows if row.get("interval") is not None]
    intervals.extend((row["started"], now) for _, row in active)
    partial = any(row["status"] == "unknown" for _, row in rows)
    known = any(row["status"] in ("running", "complete") for _, row in rows)
    status = "running" if active else "unknown" if partial else "complete" if known else (
        "reused" if rows and all(row["status"] == "reused" for _, row in rows) else "unknown")
    node_id = max(active, key=lambda item: item[1]["started"])[0] if active else run.finishing["node_id"]
    current_row = run.processors.get(node_id, {})
    saved_at = current_row.get("saved_at_ms")
    return {"node": run.owner, "prompt_id": run.prompt_id,
            "scope": "post_sampling_output_nodes", "processing_node_id": node_id,
            "class_type": current_row.get("class_type"),
            "phase": current_row.get("phase"), "status": status,
            "cycle": run.finishing_cycle, "sequence": run.sequence,
            "elapsed_ms": _union_ms(intervals) if known else None,
            "observed_at_ms": round(run.finishing["at"] * 1000, 3),
            **_snapshot_fields(run, now),
            **({"saved_at_ms": saved_at} if saved_at is not None else {}),
            "active": bool(active), "partial": partial,
            "reset": bool(run.finishing.get("reset"))}


def _sampling_begins(run, row, now):
    """A later segment/pass starts a new output-processing cycle."""
    had_finishing = run.finishing is not None
    run.finishing_cycle += 1
    row["sampling_cycle"] = run.finishing_cycle
    run.finishing = {"node_id": None, "at": now, "reset": True} if had_finishing else None
    if had_finishing:
        run.sequence += 1
        return _finishing_report(run, now)
    return None


def _processing_cycle(run, row):
    """A delayed Take belongs to its sampler, not whatever runs beside it."""
    if not row.get("ancestry_known", True):
        return None
    cycles = [run.samplers[node_id].get("sampling_cycle")
              for node_id in row.get("sampler_ids", ()) if node_id in run.samplers]
    cycles = [cycle for cycle in cycles if cycle is not None]
    if cycles:
        return max(cycles)
    # A cached/remux-only branch can still do real file work. With no observed
    # upstream sampler, never present it as finishing a currently active pass.
    if any(sampler["started"] and not sampler.get("finished")
           for sampler in run.samplers.values()):
        return None
    return run.finishing_cycle


def _processor_sources(graph, start):
    """Nearest upstream sampler identifiers, bounded and graph-read-only."""
    seen, pending, found = set(), [start], set()
    while pending and len(seen) < MAX_NODES:
        node_id = pending.pop()
        if node_id in seen:
            continue
        seen.add(node_id)
        node = graph.nodes.get(node_id)
        if node is None:
            continue
        if node.class_type in SAMPLER_CLASSES:
            found.add(node_id)
            continue
        for value in node.inputs.values():
            if (isinstance(value, (tuple, list)) and len(value) == 2 and
                    isinstance(value[0], str) and isinstance(value[1], (int, float))):
                pending.append(value[0])
    return tuple(sorted(found)), not pending


def _processing_terminal(run):
    """Called only on actual prompt termination, never at the Save entry."""
    changed = False
    for row in run.processors.values():
        if row["status"] == "running":
            # A failed operation has no observed finish; do not time the idle
            # period until a reconnect or the next execution's registry reset.
            row.update(started=None, status="unknown")
            changed = changed or row.get("cycle") == run.finishing_cycle
    if changed:
        run.sequence += 1
        run.finishing["at"] = perf_counter()


def _loading_report(run):
    rows = tuple(run.loaders.values())
    observed = sum(row["status"] == "complete" for row in rows)
    cached = sum(row["status"] == "reused" for row in rows)
    unknown = sum(row["status"] == "unknown" for row in rows)
    pending = sum(row["status"] == "pending" for row in rows)
    loading = sum(row["status"] == "loading" for row in rows)
    if loading:
        status = "loading"
    elif pending and not observed and not cached and not unknown:
        status = "pending"
    elif not observed and not cached:
        status = "unknown"
    elif pending or unknown:
        status = "partial"
    elif cached and not observed:
        status = "reused"
    else:
        status = "complete"
    intervals = sorted(row["interval"] for row in rows if row.get("interval") is not None)
    wall_seconds = 0.0
    boundary = None
    for start, end in intervals:
        if boundary is None or start > boundary:
            wall_seconds += end - start
        elif end > boundary:
            wall_seconds += end - boundary
        boundary = max(boundary or end, end)
    now = perf_counter()
    timing = _snapshot_fields(run, now)
    return {"node": run.owner, "prompt_id": run.prompt_id, "scope": SCOPE,
            **timing,
            "sequence": run.sequence,
            "elapsed_ms": round(wall_seconds * 1000, 3)
            if observed or cached else None,
            "status": status, "completed": observed + cached, "total": len(rows),
            "observed": observed, "cached": cached, "unknown": unknown,
            "pending": pending, "loading": loading,
            "samplers": [{"node_id": node_id, "class_type": row["class_type"]}
                         for node_id, row in run.samplers.items()],
            "finishing": _finishing_report(run, now),
            "sampling": {**run.sampling, **timing,
                         "first_step": dict(run.first_step)} if run.sampling else None}


def _finalize(run):
    # Unreached dependencies may be cached, dead graph branches, or interrupted.
    # There is no start/finish pair to time or affirmative reuse evidence.
    for row in run.loaders.values():
        if row["status"] in ("pending", "loading"):
            row["status"], row["started"] = "unknown", None
            run.sequence += 1
    if run.sampling and run.sampling["status"] == "sampling":
        run.sequence += 1
        run.sampling = {**run.sampling, "status": "unknown", "partial": True,
                        "sequence": run.sequence}
    if run.first_step["status"] == "pending":
        run.first_step = {"status": "missed", "at_ms": None}
        run.sequence += 1
    if run.first_sample_start["status"] == "pending":
        run.first_sample_start = {"status": "missed", "at_ms": None}
        run.sequence += 1
    if run.rendering_since is not None:
        # An unmatched sampler boundary does not establish an end time.
        run.rendering_since = None
        run.rendering_windows.clear()
        run.rendering_partial = True
        if run.rendering_seconds == 0:
            run.rendering_seconds = None
        run.sequence += 1
    run.finalized = True


def snapshot(prompt_id, node, *, final=False, terminal=False):
    """Current prompt/owner only. None is deliberately not a previous run."""
    with _lock:
        run = _runs.get((str(prompt_id), str(node)))
        if run is None:
            return None
        if final:
            _finalize(run)
        if terminal:
            _processing_terminal(run)
        return _loading_report(run)


def current(*, final=False):
    env = _environment()
    return snapshot(env[2], env[3], final=final) if env else None


def mark_execution_started(card=None):
    """Measure the owning graph and only card boundaries that actually execute."""
    try:
        env = _environment()
        if not env:
            return
        with _lock:
            run = _new_run(env[2], env[3])
            now = perf_counter()
            if card is None:
                if run.started is None:
                    run.started = now
            elif (type(card) is int and card > 0 and card not in run.generation_starts
                  and len(run.generation_starts) < MAX_NODES):
                if run.generation_starts:
                    run.generation_ends.setdefault(next(reversed(run.generation_starts)), now)
                run.generation_starts[card] = now
    except Exception:
        pass


def take_execution(card=None, *, single=False):
    """A bounded project-owned timing receipt for the current saving node."""
    try:
        env = _environment()
        if not env:
            return {}, None
        with _lock:
            run = _runs.get((env[2], env[3]))
            if not run or run.started is None:
                return {}, None
            now = perf_counter()
            if card is None:
                return {"whole_render_ms": round((now - run.started) * 1000, 3)}, run.prompt_id
            start = run.generation_starts.get(card)
            if start is None and single:
                start = run.started
            end = run.generation_ends.get(card, now)
            return ({"generation_ms": round((end - start) * 1000, 3)} if start is not None else {}), run.prompt_id
    except Exception:
        return {}, None


def finish_output():
    """Stamp a completed Save's UI after its outputs have been committed.

    ComfyUI's native finish follows the returned UI output. Close only this
    already observed Save here so history can retain the actual completion;
    the later native finish is idempotent. Never change core progress state.
    """
    try:
        env = _environment()
        if not env:
            return None
        from comfy_execution.utils import get_executing_context
        node_id = str(get_executing_context().node_id)
        registry, _, prompt_id, owner = env
        with _lock:
            run = _runs.get((prompt_id, owner))
            row = run.processors.get(node_id) if run else None
            if (not row or row["class_type"] not in PRIMARY_SAVE_CLASSES or
                    row["status"] not in ("running", "complete") or
                    row["cycle"] != run.finishing_cycle):
                return None
            handler = registry.handlers.get(HANDLER)
        if handler is None:
            return None
        handler._event("finish", node_id, prompt_id)
        with _lock:
            report = _finishing_report(run)
            if report is not None and row.get("saved_at_ms") is not None:
                report["saved_at_ms"] = row["saved_at_ms"]
            return report
    except Exception:
        return None


def output_timing():
    """Retain the observed private render phases beside its saved output."""
    finishing = finish_output()
    measured = current(final=True)
    packet = {}
    if measured is not None:
        packet["mmc_model_loading"] = [measured]
        if measured.get("sampling") is not None:
            packet["mmc_sampling_progress"] = [measured["sampling"]]
    if finishing is not None:
        packet["mmc_finishing_progress"] = [finishing]
    return packet


def runtime_snapshot(prompt_id, node):
    """A public queue-history entry proves a prompt is terminal, including errors."""
    terminal = False
    try:
        from server import PromptServer
        queue = getattr(PromptServer.instance, "prompt_queue", None)
        if queue is not None:
            # Map under the queue lock: do not copy the workflow/history outputs.
            terminal = queue.get_history(prompt_id=str(prompt_id), map_function=lambda _: True).get(str(prompt_id)) is True
    except (AttributeError, TypeError):
        pass
    return snapshot(prompt_id, node, final=terminal, terminal=terminal)


def _sampling_report(run, node_id, row, status, now):
    run.sequence += 1
    row["card_partial"] = row.get("card_partial", False) or row["partial"]
    report = {"node": run.owner, "prompt_id": run.prompt_id,
              "sampler_node_id": node_id, "class_type": row["class_type"],
              "step": row.get("step", 0), "total": row.get("total", 0),
              "average_ms": round(row["interval_total_ms"] / row["interval_count"], 3)
              if row["interval_count"] else None,
              "interval_count": row["interval_count"],
              "interval_total_ms": round(row["interval_total_ms"], 3),
              "fast_intervals": row["fast_intervals"], "partial": row["partial"],
              "pass_index": row["pass_index"], "sequence": run.sequence,
              "status": status, "observed_at_ms": round(now * 1000, 3),
              **_snapshot_fields(run, now)}
    if row.get("segment") is not None:
        report.update(segment=row["segment"], pass_features=dict(row.get("pass_features", {})))
    run.sampling = report
    return report


def _reset_intervals(row):
    row.update(last_at=None, step=0, total=0, interval_count=0,
               interval_total_ms=0.0, fast_intervals=0, partial=False)


def _install(registry, base):
    handler = registry.handlers.get(HANDLER)
    if handler is not None:
        return handler

    class Observer(base):
        def __init__(self):
            super().__init__(HANDLER)
            self.registry = registry
            self.targets = {}

        def start_handler(self, node_id, state, prompt_id):
            self._event("start", node_id, prompt_id)

        def update_handler(self, node_id, value, max_value, state, prompt_id, image=None):
            self._event("update", node_id, prompt_id, value, max_value)

        def finish_handler(self, node_id, state, prompt_id):
            self._event("finish", node_id, prompt_id)

        def reset(self):
            with _lock:
                keys = {entry[0] for entry in self.targets.values()}
                for key in keys:
                    run = _runs.get(key)
                    if run is not None:
                        _finalize(run)
                        _processing_terminal(run)
                self.targets.clear()

        def _event(self, kind, node_id, prompt_id, value=None, maximum=None):
            target = self.targets.get(str(node_id))
            if target is None or str(prompt_id) != str(registry.prompt_id):
                return
            event = payload = client_id = None
            preceding = None
            with _lock:
                key, category = target
                run = _runs.get(key)
                if run is None or run.prompt_id != str(prompt_id):
                    return
                now = perf_counter()
                client_id = run.client_id
                if category == "loader":
                    row = run.loaders.get(str(node_id))
                    if row is None:
                        return
                    if kind == "start" and row["status"] not in ("loading", "complete", "reused"):
                        row.update(started=now, status="loading")
                    elif kind == "finish" and row["status"] not in ("complete", "reused"):
                        if row["started"] is not None:
                            row.update(elapsed_ms=max(0.0, now - row["started"]) * 1000,
                                       interval=(row["started"], max(row["started"], now)),
                                       started=None, status="complete")
                        else:
                            row["status"] = "reused" if row["cache_proof"] else "unknown"
                    else:
                        return
                    run.sequence += 1
                    event, payload = "mmc_model_loading", _loading_report(run)
                elif category == "processing":
                    row = run.processors.get(str(node_id))
                    if row is None or row["status"] in ("complete", "reused", "unknown"):
                        return
                    if kind == "start" and row["status"] == "pending":
                        row.update(started=now, status="running", cycle=_processing_cycle(run, row))
                    elif kind == "finish":
                        if row["started"] is not None:
                            row.update(interval=(row["started"], now), started=None, status="complete")
                            if row.get("primary_save"):
                                row["saved_at_ms"] = round(time() * 1000, 3)
                        else:
                            row.update(cycle=_processing_cycle(run, row),
                                       status="reused" if row["cache_proof"] else "unknown")
                    else:
                        return
                    # Finishes from a previous segment cannot replace the
                    # currently sampling/processing card's display.
                    if row["cycle"] != run.finishing_cycle:
                        return
                    run.sequence += 1
                    run.finishing = {"node_id": str(node_id), "at": now}
                    event, payload = "mmc_finishing_progress", _finishing_report(run, now)
                else:
                    row = run.samplers.get(str(node_id))
                    if row is None or row.get("finished"):
                        return
                    # These wrappers also detect faces or encode/decode video.
                    # Their native progress means sampling only inside the
                    # scoped sigma_node.sample call, never from the class alone.
                    if row["class_type"] in PHASE_SAMPLERS and (
                            kind != "update" or not row.get("phase_active")):
                        return
                    if kind == "start":
                        if not row["started"]:
                            row["started"] = True
                            _reset_intervals(row)
                            preceding = _sampling_begins(run, row, now)
                        else:
                            return
                        status = "sampling"
                    elif kind == "update":
                        try:
                            value, maximum = float(value), float(maximum)
                        except (TypeError, ValueError):
                            return
                        if not math.isfinite(value) or not math.isfinite(maximum) or maximum <= 0 or value < 0:
                            return
                        if not row["started"]:
                            row["started"] = True
                            preceding = _sampling_begins(run, row, now)
                        # A run has only one startup boundary. Later samplers,
                        # retries and crop passes must not replace it. A first
                        # observed step above one cannot reconstruct step one's
                        # time, so never substitute a later pass's step one.
                        if (run.first_step["status"] == "pending" and
                                1 <= value <= maximum and value.is_integer()):
                            run.first_step = {"status": "observed" if value == 1 else "missed",
                                              "at_ms": round(time() * 1000, 3) if value == 1 else None}
                        if run.first_sample_start["status"] == "pending" and 1 <= value <= maximum:
                            run.first_sample_start = {"status": "missed", "at_ms": None}
                        if row["last_at"] is not None:
                            if value < row["step"] or maximum != row["total"]:
                                row["pass_index"] += 1
                                _reset_intervals(row)
                                preceding = _sampling_begins(run, row, now)
                            elif value == row["step"]:
                                return
                            elif value - row["step"] == 1:
                                interval = max(0.0, now - row["last_at"]) * 1000
                                row["card_passes"] += row["interval_count"] == 0
                                row["card_interval_total_ms"] += interval
                                row["card_interval_count"] += 1
                                row["interval_total_ms"] += interval
                                row["interval_count"] += 1
                                row["fast_intervals"] += interval < 1.0
                            else:
                                row["partial"] = True
                        # Zero is a pre-sampling notification, not a completed
                        # step. GPU preparation may still happen after it.
                        if value > 0 and row["last_at"] is None and value > 1:
                            row["partial"] = True
                        row.update(last_at=now if value > 0 else None, step=value, total=maximum)
                        status = "sampling"
                    else:
                        status = "complete" if row["started"] or row["last_at"] is not None else (
                            "reused" if row["cache_proof"] else "unknown")
                        row["finished"] = True
                    event = "mmc_sampling_progress"
                    payload = _sampling_report(run, str(node_id), row, status, now)
            if preceding is not None:
                _send("mmc_finishing_progress", preceding, client_id)
            _send(event, payload, client_id)

    handler = Observer()
    registry.register_handler(handler)
    return handler


def _finish_sampling_window(window, now, succeeded):
    run = window.run
    try:
        with _lock:
            if _runs.get((run.prompt_id, run.owner)) is not run or window not in run.rendering_windows:
                return
            run.rendering_windows.remove(window)
            row = run.samplers.get(window.node_id)
            if row is not None and window.started is not None:
                row.setdefault("sampling_windows", []).append((window.started, max(window.started, now)))
                row["sampling_windows_partial"] = row.get("sampling_windows_partial", False) or not succeeded
            run.rendering_partial |= not succeeded
            if run.rendering_windows or not _pause_rendering(run, now):
                return
            run.sequence += 1
            report = _loading_report(run)
        _send("mmc_model_loading", report, run.client_id)
    except Exception:
        pass


def _measure_sampler(executor, *args, **kwargs):
    """Close timing after the last latent update, before output processing."""
    if _sampling_window.get() is not None:
        return executor(*args, **kwargs)
    window = _SamplingWindow()
    token = _sampling_window.set(window)
    succeeded = False
    try:
        result = executor(*args, **kwargs)
        succeeded = True
        return result
    finally:
        now = perf_counter()
        _sampling_window.reset(token)
        if window.run is not None:
            _finish_sampling_window(window, now, succeeded)


def _first_prediction(executor, *args, **kwargs):
    """Open this pass at its first denoising call, after model preparation."""
    window = _sampling_window.get()
    if window is None or window.run is not None:
        return executor(*args, **kwargs)
    try:
        now = perf_counter()
        env = _environment()
        if env:
            from comfy_execution.utils import get_executing_context
            node_id = str(get_executing_context().node_id)
            with _lock:
                run = _runs.get((env[2], env[3]))
                row = run.samplers.get(node_id) if run else None
                report = None
                if row and not row.get("finished") and not run.finalized:
                    window.run = run
                    window.node_id, window.started = node_id, now
                    opens_clock = not run.rendering_windows
                    if opens_clock:
                        if run.rendering_seconds is None:
                            run.rendering_seconds = 0.0
                        run.rendering_since = now
                    run.rendering_windows.add(window)
                    if run.first_sample_start["status"] == "pending":
                        run.first_sample_start = {"status": "observed", "at_ms": round(time() * 1000, 3)}
                        event = "mmc_sampling_progress"
                        report = _sampling_report(run, node_id, row, "sampling", now)
                    elif opens_clock:
                        run.rendering_partial |= run.first_sample_start["status"] == "missed"
                        run.sequence += 1
                        event, report = "mmc_model_loading", _loading_report(run)
            if report is not None:
                _send(event, report, run.client_id)
    except Exception:
        # Timing must never block or replace the real model call.
        pass
    return executor(*args, **kwargs)


def observe_sampling_model(model):
    """Attach paired timing wrappers to a native sampling model clone."""
    if model is None:
        return model
    try:
        from comfy.patcher_extension import WrappersMP
        wrappers = ((WrappersMP.SAMPLER_SAMPLE, _measure_sampler),
                    (WrappersMP.PREDICT_NOISE, _first_prediction))
        missing = [(kind, wrapper) for kind, wrapper in wrappers
                   if wrapper not in model.get_wrappers(kind, HANDLER)]
        if not missing:
            return model
        tracked = model.clone()
        for kind, wrapper in missing:
            tracked.add_wrapper_with_key(kind, HANDLER, wrapper)
        return tracked
    except Exception:
        # An optional timing wrapper must leave unsupported models usable.
        return model


@contextmanager
def sampling_phase():
    """Observe the real sampling portion of H3's mixed-operation pass nodes."""
    tracked = None
    try:
        env = _environment()
        if env:
            from comfy_execution.utils import get_executing_context
            node_id = str(get_executing_context().node_id)
            with _lock:
                run = _runs.get((env[2], env[3]))
                row = run.samplers.get(node_id) if run else None
                if row and row["class_type"] in PHASE_SAMPLERS and not row.get("phase_active"):
                    if row.get("phase_seen"):
                        row["pass_index"] += 1
                    _reset_intervals(row)
                    row.update(started=True, finished=False, phase_active=True, phase_seen=True)
                    tracked = (run, node_id, row)
                    now = perf_counter()
                    preceding = _sampling_begins(run, row, now)
                    report = _sampling_report(run, node_id, row, "sampling", now)
            if tracked:
                if preceding is not None:
                    _send("mmc_finishing_progress", preceding, run.client_id)
                _send("mmc_sampling_progress", report, run.client_id)
    except Exception:
        # Observation setup is never a reason to reject a sampling operation.
        tracked = None
    succeeded = False
    try:
        yield
        succeeded = True
    finally:
        if tracked:
            run, node_id, row = tracked
            with _lock:
                row.update(phase_active=False, finished=True)
                if not succeeded:
                    row["partial"] = True
                report = _sampling_report(run, node_id, row,
                    "complete" if succeeded else "unknown", perf_counter())
            _send("mmc_sampling_progress", report, run.client_id)


def _register(node_id, class_type, category, env):
    registry, base, prompt_id, owner = env
    with _lock:
        run = _new_run(prompt_id, owner)
        rows = run.loaders if category == "loader" else run.processors if category == "processing" else run.samplers
        if str(node_id) in rows or len(run.loaders) + len(run.samplers) + len(run.processors) >= MAX_NODES:
            return
        existing = registry.nodes.get(str(node_id))
        state = (existing or {}).get("state")
        state = getattr(state, "value", state)
        before_execution = state in (None, "pending")
        row = {"class_type": str(class_type), "cache_proof": before_execution}
        if category == "loader":
            row.update(started=None, elapsed_ms=0.0,
                       status="pending" if before_execution else "unknown")
        elif category == "processing":
            row.update(phase=PROCESSING_CLASSES[str(class_type)], started=None,
                       interval=None, cycle=None, sampler_ids=(), ancestry_known=True,
                       status="pending" if before_execution else "unknown")
        else:
            row.update(started=False, pass_index=1, card_interval_total_ms=0.0,
                       card_interval_count=0, card_passes=0, card_partial=False)
            _reset_intervals(row)
        rows[str(node_id)] = row
        run.sequence += 1
        run.finalized = False
        targets = _install(registry, base).targets
        if len(targets) >= MAX_RUNS * MAX_NODES:
            for old_id, (old_key, _) in tuple(targets.items()):
                if old_key not in _runs:
                    targets.pop(old_id, None)
        if len(targets) < MAX_RUNS * MAX_NODES:
            targets[str(node_id)] = ((prompt_id, owner), category)


def track_loader(node):
    """Called immediately after Links emits an actual file loader."""
    try:
        env = _environment()
        if env:
            _register(node.id, node.class_type, "loader", env)
    except Exception:
        pass


def track_card(graph, card, source, before, features=None, measure=True):
    """Bind a delivered card to its own newly emitted sampler dependencies.

    ``before`` is captured after seam restoration, before this card's segment.
    Traversal stops there: prior cards, adopted clips and restoration never
    become part of this card's mean. Only identifiers are retained.
    """
    try:
        env = _environment()
        if not env:
            return
        nodes = graph.nodes
        seen, pending, samplers = set(before), [source], []
        visited = 0
        while pending and visited < MAX_NODES:
            link = pending.pop()
            if (not isinstance(link, (list, tuple)) or len(link) != 2 or
                    not isinstance(link[0], str) or not isinstance(link[1], (int, float))):
                continue
            node_id = link[0]
            if node_id in seen:
                continue
            seen.add(node_id)
            node = nodes.get(node_id)
            if node is None:
                continue
            visited += 1
            if node.class_type in SAMPLER_CLASSES:
                _register(node_id, node.class_type, "sampler", env)
                samplers.append(node_id)
            pending.extend(node.inputs.values())
        # A truncated walk cannot honestly describe the card's dependencies.
        if pending or not samplers:
            return
        with _lock:
            run = _runs.get((env[2], env[3]))
            if run and len(run.cards) < MAX_NODES:
                run.card_sampling_nodes[int(card)] = tuple(sorted(
                    set(run.card_sampling_nodes.get(int(card), ())) | set(samplers)))
                if measure:
                    run.cards[int(card)] = tuple(sorted(set(samplers)))
                for node_id in samplers:
                    run.samplers[node_id].update(segment=int(card), pass_features={
                        key: bool((features or {}).get(key)) for key in ("motion_fix", "face")})
    except Exception:
        # Optional display metadata never changes graph or generation behavior.
        pass


def card_sampling(card):
    """Observed interval mean for this card in the current prompt, or no claim."""
    try:
        env = _environment()
        if not env:
            return {}
        with _lock:
            run = _runs.get((env[2], env[3]))
            ids = run.cards.get(int(card), ()) if run else ()
            rows = [run.samplers[node_id] for node_id in ids if node_id in run.samplers]
            sampling_ids = run.card_sampling_nodes.get(int(card), ids) if run else ()
            sampling_rows = [run.samplers[node_id] for node_id in sampling_ids if node_id in run.samplers]
            windows = sorted(window for row in sampling_rows for window in row.get("sampling_windows", ()))
            merged = []
            for start, end in windows:
                if merged and start <= merged[-1][1]:
                    merged[-1] = (merged[-1][0], max(merged[-1][1], end))
                else:
                    merged.append((start, end))
            measured = ({"sampling_ms": round(sum(end - start for start, end in merged) * 1000, 3),
                         "sampling_prompt_id": env[2],
                         "sampling_scope": "observed_card_sampling_windows",
                         "sampling_partial": len(sampling_rows) != len(sampling_ids) or any(
                             row.get("sampling_windows_partial", False) or
                             (row.get("started") and not row.get("sampling_windows")) for row in sampling_rows)}
                        if merged else {})
            count = sum(row["card_interval_count"] for row in rows)
            total = sum(row["card_interval_total_ms"] for row in rows)
            if not count or total <= 0:
                return measured
            return {**measured, "sampling_step_ms": round(total / count, 3),
                    "sampling_step_intervals": count,
                    "sampling_step_passes": sum(row["card_passes"] for row in rows),
                    "sampling_step_partial": len(rows) != len(ids) or any(
                        row["card_partial"] or not row["card_interval_count"] for row in rows),
                    "sampling_step_scope": "observed_card_sampling_intervals"}
    except Exception:
        return {}


def observe_graph(graph):
    """Register only explicit loader/sampler classes before expanded execution."""
    try:
        env = _environment()
        if not env:
            return
        for node in graph.nodes.values():
            if node.class_type in LOADER_CLASSES:
                _register(node.id, node.class_type, "loader", env)
            elif node.class_type in SAMPLER_CLASSES:
                _register(node.id, node.class_type, "sampler", env)
            elif node.class_type in PROCESSING_CLASSES:
                _register(node.id, node.class_type, "processing", env)
        with _lock:
            run = _runs.get((env[2], env[3]))
            if run:
                for node_id, row in run.processors.items():
                    node = graph.nodes.get(node_id)
                    if node is not None and row["status"] == "pending":
                        row["sampler_ids"], row["ancestry_known"] = _processor_sources(graph, node_id)
                        row["primary_save"] = (node.class_type in PRIMARY_SAVE_CLASSES
                            and str(getattr(node, "override_display_id", None)) == run.owner)
        report = snapshot(env[2], env[3])
        if report:
            with _lock:
                client_id = _runs[(env[2], env[3])].client_id
            _send("mmc_model_loading", report, client_id)
    except Exception:
        pass
