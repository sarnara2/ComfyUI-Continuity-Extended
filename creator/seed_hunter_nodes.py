"""Private candidate output and selected AV latent input for H3 Seed Hunter."""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic

from comfy_api.latest import io

from . import card_take_metadata, joint_takes, model_loading, mux, raylight, seed_hunter, timeline


def _scope_inputs():
    return [io.String.Input("project_id"), io.String.Input("run_id"),
            io.Int.Input("slot", min=0, max=2)]


class ContinuitySeedHunterLoad(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id="ContinuitySeedHunterLoad", display_name="Load Seed Hunter Candidate",
                         category="Continuity/internal", is_dev_only=True,
                         inputs=_scope_inputs(), outputs=[io.Latent.Output()])

    @classmethod
    def _preview(cls, project_id, run_id, slot):
        return seed_hunter.ready_preview_path(project_id, run_id, slot)

    @classmethod
    def fingerprint_inputs(cls, project_id, run_id, slot):
        path = cls._preview(project_id, run_id, slot)
        return joint_takes.stamp(str(path), str(path.parent))

    @classmethod
    def execute(cls, project_id, run_id, slot):
        from comfy.nested_tensor import NestedTensor

        path = cls._preview(project_id, run_id, slot)
        info = joint_takes.inspect(str(path), str(path.parent))
        # Reopen both streams after graph expansion. Media size, mtime and
        # the full MP4 digest must still match the sidecar before sampling.
        video, audio = joint_takes.load_samples(str(path), str(path.parent), info)
        return io.NodeOutput({"samples": NestedTensor((video, audio))})


class ContinuitySeedHunterReady(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id="ContinuitySeedHunterReady", display_name="Seed Hunter Receipt",
                         category="Continuity/internal", is_dev_only=True, is_output_node=True,
                         inputs=[*_scope_inputs(), io.Combo.Input("stage", options=["preview", "final"])],
                         outputs=[io.Boolean.Output()])

    @classmethod
    def fingerprint_inputs(cls, **kwargs):
        return float("nan")

    @classmethod
    def execute(cls, project_id, run_id, slot, stage):
        with seed_hunter.render_slot(project_id, run_id, slot, stage) as write:
            if write:
                raise ValueError("The selected Seed Hunter candidate has not finished.")
        return io.NodeOutput(True, ui={"mmc_seed_hunter": [
            {"run_id": run_id, "slot": slot, "stage": stage}]})


class ContinuitySeedHunterSave(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(node_id="ContinuitySeedHunterSave", display_name="Save Seed Hunter Candidate",
                         category="Continuity/internal", is_dev_only=True, is_output_node=True,
                         inputs=[*_scope_inputs(), io.Combo.Input("stage", options=["preview", "final"]),
                                 io.Custom(timeline.PASS_TYPE).Input("source"), io.Latent.Input("samples"),
                                 io.Conditioning.Input("positive"), io.Conditioning.Input("negative"),
                                 io.String.Input("capture"), io.Int.Input("card", min=1),
                                 io.Int.Input("crf", min=0, max=51), io.String.Input("lineage"),
                                 io.Boolean.Input("joint_eligible"),
                                 io.Float.Input("started_at", default=0, min=0, optional=True),
                                 io.String.Input("model_prompt", default="", optional=True)], outputs=[io.Boolean.Output()])

    @classmethod
    def execute(cls, project_id, run_id, slot, stage, source, samples, positive, negative,
                capture, card, crf, lineage, joint_eligible, started_at=0, model_prompt=""):
        from comfy import model_management
        from comfy.cli_args import args

        record = seed_hunter.graph_slot(project_id, run_id, slot)
        if record["stage"] != stage:
            raise ValueError("This slot belongs to a different Seed Hunter stage.")
        key = {"run_id": run_id, "slot": slot, "stage": stage}
        with seed_hunter.render_slot(project_id, run_id, slot, stage) as write:
            if write:
                path = seed_hunter.artifact_path(project_id, run_id, slot, stage + ".mp4")
                latent_kind = "candidate.safetensors" if stage == "preview" else "final.safetensors"
                latent_path = seed_hunter.artifact_path(project_id, run_id, slot, latent_kind)
                part_id = timeline._take_part_id(source)
                origin = {} if args.disable_metadata else card_take_metadata.encode(
                    project_id, record["card_id"], card)
                tags = timeline._take_preview_tags(source, True)
                tags["metadata"].update(origin)
                generated_ms = round((now - started_at) * 1000) if 0 < started_at <= (now := monotonic()) else None
                details = card_take_metadata.take_details(model_prompt, {"generation_ms": generated_ms})
                if not args.disable_metadata:
                    tags["metadata"][card_take_metadata.DETAILS_TAG] = details
                model_management.throw_exception_if_processing_interrupted()
                with TemporaryDirectory(dir=path.parent, prefix=".seed-") as staging:
                    staged = Path(staging) / path.name
                    part = {"pass": source}
                    mux.write(str(staged), [part], fps=24.0, crf=crf, **tags)
                    model_management.throw_exception_if_processing_interrupted()
                    stored_conditions = joint_takes.save(
                        str(staged), samples, positive if joint_eligible else [],
                        negative if joint_eligible else [], capture, staging, source,
                        part_id=part_id, candidate_only=True)
                    model_management.throw_exception_if_processing_interrupted()
                    os.replace(str(staged) + joint_takes.SUFFIX, latent_path)
                    os.replace(staged, path)
                seed = record["seed"] if stage == "preview" else record["final_seed"]
                report = timeline.reported_take(part, card, path.name, "", 24.0, seed)
                report.update(key, card_id=record["card_id"], joint_eligible=stored_conditions,
                              candidate_seed=record["seed"], created_at_ms=details["created_at_ms"],
                              **card_take_metadata.receipt(origin))
                if 0 < started_at <= (finished_at := monotonic()):
                    report["generation_ms"] = round((finished_at - started_at) * 1000)
                if stage == "final":
                    report["final_seed"] = seed
                if pin := json.loads(lineage):
                    report["pin_lineage"] = pin
                seed_hunter.publish_slot(project_id, run_id, slot, stage, report)
        ui = {"mmc_seed_hunter": [key]}
        if write:
            ui.update(model_loading.output_timing())
        return io.NodeOutput(True, ui=ui)


class ContinuityHunterPreviewScope(io.ComfyNode):
    """Keep the KJ preview wrapper's display ID in its graph cache ancestry."""

    @classmethod
    def define_schema(cls):
        return io.Schema(node_id=raylight.HUNTER_PREVIEW_SCOPE_NODE,
                         display_name="Seed Hunter Preview Scope", category="Continuity/internal",
                         is_dev_only=True, inputs=[io.Model.Input("model"), io.String.Input("display_id")],
                         outputs=[io.Model.Output()])

    @classmethod
    def execute(cls, model, display_id):
        return io.NodeOutput(model)


NODES = [ContinuitySeedHunterLoad, ContinuitySeedHunterSave, ContinuitySeedHunterReady,
         ContinuityHunterPreviewScope]
