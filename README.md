# ComfyUI-Continuity-Extended

**English** · [한국어](README.ko.md)

An extension of [Continuity](https://github.com/roadmaus/ComfyUI-Continuity) for editing and generating video timelines in ComfyUI. [MIT license](LICENSE)

## What Extended adds

- **In-place prompt tag replacement** · Click an `@` tag to replace one occurrence or every exact match in the current card. Preview the new reference before applying it.
- **Field-level Refine** · Refine the global prompt, soundscape, music, or an individual card prompt field independently. A separate action refines the whole timeline.
- **Playback directly on cards** · Play adopted takes and attached clips from their cards. Seek within each video and adjust its volume in the player.
- **Resume reference selection** · The file picker remembers its last folder and view. Pending selections return by attachment purpose and media tab, and are applied when you click Add.

<a name="upgrading-from-the-two-node-version"></a>

## Install

```sh
cd ComfyUI/custom_nodes
git clone https://github.com/sarnara2/ComfyUI-Continuity-Extended.git
```

Start ComfyUI and search for **ComfyUI-Continuity-Extended**. Enable one Continuity version in `custom_nodes` because the fork and upstream share node IDs.

## Required nodes and models

**Basic use** requires [ComfyUI](https://github.com/Comfy-Org/ComfyUI) and [the weights for your selected model](docs/models.md). Install the custom nodes below when you use their corresponding features.

| Feature | Required custom nodes |
| --- | --- |
| H3 live video preview and some low-VRAM options | [KJNodes](https://github.com/kijai/ComfyUI-KJNodes). Live preview also needs `taeh3.safetensors`. |
| GGUF weights | [ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF) |
| Assign GPUs to individual loaders | [ComfyUI-MultiGPU](https://github.com/pollockjj/ComfyUI-MultiGPU) |
| H3 multi-GPU sampling | [Raylight](https://github.com/Karmabu/raylight) |
| H3 sampling acceleration | [Spectrum](https://github.com/xmarre/ComfyUI-Spectrum-MiniMax-H3), [FirstBlockCache](https://github.com/duckyshell/ComfyUI-MiniMaxH3-FirstBlockCache), or [TeaCache](https://github.com/Icyoung/ComfyUI-MiniMaxH3-TeaCache), depending on the option you select |
| SLA sparse attention | [PlagueKind Nodes](https://github.com/Saganaki22/ComfyUI-PlagueKind-Nodes) and Triton |
| H3 character sheet integration | [Compatible Character Sheet Builder](https://github.com/The5toryofthe5ecret5tar5ystem/5tar5ystem-MMH3-Character-Sheet-Builder) |
