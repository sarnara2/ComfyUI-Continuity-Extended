import { uiLocale } from "./i18n.js";

const groups = {
  direction: ["Direction", "방향", "方向", "方向"],
  height: ["Height", "높이", "高さ", "高度"],
  distance: ["Distance", "거리", "距離", "距离"],
};

// IDs are also the saved image prefixes in creator/location_sheet.py.
const presets = [
  ["front", "direction", ["Front", "정면", "正面", "正面"],
    ["Keep the original bearing", "원본과 같은 방향에서", "元の写真と同じ向きから", "保持原图朝向"]],
  ["front-left", "direction", ["Front left", "왼쪽 앞 사선", "左斜め前", "左前方"],
    ["From 45° to the left", "왼쪽 45°에서 안쪽으로", "左前方45°から", "从左前方45°看向中心"]],
  ["front-right", "direction", ["Front right", "오른쪽 앞 사선", "右斜め前", "右前方"],
    ["From 45° to the right", "오른쪽 45°에서 안쪽으로", "右前方45°から", "从右前方45°看向中心"]],
  ["left", "direction", ["Left side", "왼쪽 측면", "左側面", "左侧面"],
    ["From a quarter turn left", "왼쪽으로 90° 돌아서", "左に90°回った位置から", "从左侧90°拍摄"]],
  ["right", "direction", ["Right side", "오른쪽 측면", "右側面", "右侧面"],
    ["From a quarter turn right", "오른쪽으로 90° 돌아서", "右に90°回った位置から", "从右侧90°拍摄"]],
  ["rear-left", "direction", ["Rear left", "왼쪽 뒤 사선", "左斜め後ろ", "左后方"],
    ["Look back from 135° left", "왼쪽 뒤 135°에서 돌아보기", "左後方135°から振り返る", "从左后方135°回看"]],
  ["rear-right", "direction", ["Rear right", "오른쪽 뒤 사선", "右斜め後ろ", "右后方"],
    ["Look back from 135° right", "오른쪽 뒤 135°에서 돌아보기", "右後方135°から振り返る", "从右后方135°回看"]],
  ["reverse", "direction", ["Reverse view", "역방향", "逆方向", "反向"],
    ["Look back toward the original camera", "반대편에서 원래 카메라 쪽으로", "反対側から元のカメラに向かって", "从对面看向原相机位置"]],
  ["side", "direction", ["Either side", "측면 자동", "側面おまかせ", "自动侧视"],
    ["Let the model choose the side", "어느 쪽 측면인지는 모델이 선택", "左右どちらかをモデルが選択", "由模型选择左侧或右侧"]],
  ["eye-level", "height", ["Eye level", "눈높이", "目の高さ", "平视"],
    ["Level with a standing viewer", "서 있는 사람의 눈높이에서 수평으로", "立った人の目線で水平に", "以站立视线平拍"]],
  ["low", "height", ["Low angle", "낮은 시점", "ローアングル", "低角度"],
    ["Look up from knee height", "무릎 높이에서 올려다보기", "膝の高さから見上げる", "从膝盖高度仰拍"]],
  ["ground", "height", ["Ground level", "바닥 가까이", "地面すれすれ", "贴地"],
    ["Look across the ground", "바닥에 바짝 붙어 수평으로", "地面のすぐ上から水平に", "贴近地面水平拍摄"]],
  ["high", "height", ["High angle", "높은 시점", "ハイアングル", "高角度"],
    ["Look down at an angle", "높은 곳에서 비스듬히 내려다보기", "高い位置から斜めに見下ろす", "从高处斜向俯拍"]],
  ["overhead", "height", ["Overhead", "수직 내려다보기", "真上から", "垂直俯视"],
    ["Look straight down", "공간 바로 위에서 아래로", "空間の真上から真下へ", "从正上方向下拍摄"]],
  ["close", "distance", ["Move closer", "가까이", "近づく", "靠近"],
    ["Approach a feature in the photo", "사진 속 주요 지점에 다가가기", "写真の中の目印に近づく", "靠近原图中的主要特征"]],
  ["wide", "distance", ["Distant view", "멀리서 전체 보기", "遠景", "远景"],
    ["Step back to show the layout", "뒤로 물러나 공간 배치 담기", "後ろに下がり全体を写す", "后退以展示场景全貌"]],
];

export function locationPresets() {
  const index = { ko: 1, ja: 2, zh: 3, "zh-TW": 3 }[uiLocale()] ?? 0;
  return presets.map(([id, group, labels, descriptions]) => ({
    id, group: groups[group][index], label: labels[index], description: descriptions[index],
  }));
}
