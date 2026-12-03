# ComfyUI-Continuity-Extended

[English](README.md) · **한국어**

ComfyUI에서 영상 타임라인을 편집하고 생성하는 [Continuity](https://github.com/roadmaus/ComfyUI-Continuity)의 확장판입니다. [MIT 라이선스](LICENSE)

## Extended의 핵심 개선

- **프롬프트 태그 교체** · `@태그`를 눌러 현재 카드에서 한 곳만 바꾸거나 같은 태그를 한꺼번에 바꿀 수 있습니다. 연결할 레퍼런스를 적용 전에 미리 볼 수 있습니다.
- **입력란별 리파인** · 전체 프롬프트, 사운드스케이프, 음악, 카드의 개별 프롬프트 입력란을 따로 다듬습니다. 타임라인 전체 리파인도 별도로 실행할 수 있습니다.
- **카드에서 바로 재생** · 채택한 테이크와 첨부 클립을 카드에서 바로 재생합니다. 각 영상의 재생 위치와 음량을 플레이어에서 조절할 수 있습니다.
- **레퍼런스 선택 이어서 하기** · 파일 선택기를 다시 열면 마지막 폴더와 보기 방식을 기억합니다. 미확정 선택은 첨부 용도와 미디어 탭별로 복원하고, 추가 버튼을 눌렀을 때 반영합니다.

<a name="install"></a>

## 설치

```sh
cd ComfyUI/custom_nodes
git clone https://github.com/sarnara2/ComfyUI-Continuity-Extended.git
```

ComfyUI를 시작하고 노드 목록에서 **ComfyUI-Continuity-Extended**를 찾으세요. 전신 Continuity와 노드 ID를 공유하므로, `custom_nodes`에서 한 버전만 활성화하세요.

## 필요한 노드와 모델

**기본 사용**에는 [ComfyUI](https://github.com/Comfy-Org/ComfyUI)와 [선택한 모델의 가중치](docs/models.md)가 필요합니다. 아래 커스텀 노드는 해당 기능을 사용할 때만 설치하세요.

| 기능 | 필요한 커스텀 노드 |
| --- | --- |
| H3 생성 중 영상 미리보기, 일부 저VRAM 옵션 | [KJNodes](https://github.com/kijai/ComfyUI-KJNodes). 생성 중 미리보기에는 `taeh3.safetensors`도 필요합니다. |
| GGUF 가중치 | [ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF) |
| 로더별 GPU 지정 | [ComfyUI-MultiGPU](https://github.com/pollockjj/ComfyUI-MultiGPU) |
| H3 멀티 GPU 샘플링 | [Raylight](https://github.com/Karmabu/raylight) |
| H3 샘플링 가속 | 사용할 옵션에 따라 [Spectrum](https://github.com/xmarre/ComfyUI-Spectrum-MiniMax-H3), [FirstBlockCache](https://github.com/duckyshell/ComfyUI-MiniMaxH3-FirstBlockCache), [TeaCache](https://github.com/Icyoung/ComfyUI-MiniMaxH3-TeaCache) |
| SLA 희소 어텐션 | [PlagueKind Nodes](https://github.com/Saganaki22/ComfyUI-PlagueKind-Nodes)와 Triton |
| H3 캐릭터 시트 연동 | [호환 Character Sheet Builder](https://github.com/The5toryofthe5ecret5tar5ystem/5tar5ystem-MMH3-Character-Sheet-Builder) |
