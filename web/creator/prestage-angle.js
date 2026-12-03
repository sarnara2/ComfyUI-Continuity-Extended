import { viewUrl, upload } from "./api.js";
import { el, icon } from "./dom.js";
import { uiLocale } from "./i18n.js";
import { openChoicePopover } from "./pills.js";
import { projectOwner } from "./project-scope.js";
import { preStageAngle } from "./state.js";
import { localizeDiagnostic } from "./server-messages.js";

const words = {
  "Camera angle": ["카메라 앵글", "カメラアングル", "相机角度"],
  "Choose the camera source": ["앵글 기준 사진 선택", "アングルの基準写真を選択", "选择相机基准照片"],
  "Turn off camera angle": ["카메라 앵글 끄기", "カメラアングルを解除", "关闭相机角度"],
  "Attach a picture to set its camera angle.": ["앵글을 설정할 사진을 첨부하세요.", "アングルを設定する写真を添付してください。", "请添加要设置角度的照片。"],
  "Remove the inpaint mask to reframe the picture.": ["사진의 앵글을 바꾸려면 먼저 마스크를 해제하세요.", "構図を変えるには先にマスクを外してください。", "请先移除蒙版，再调整构图。"],
  "Initial image": ["초기 이미지", "初期画像", "初始图像"],
  "Reference": ["참조 이미지", "参照画像", "参考图像"],
};
const msg = key => words[key]?.[{ko:0, ja:1, zh:2, "zh-TW":2}[uiLocale()]] ?? key;
const pictures = state => [state.init, ...state.refs].filter(row => row?.filename
  && row.role !== "guide" && !row.filename.startsWith("refmod:"));
const hasMask = state => state.refs.some(row => row.role === "guide");

export function preStageAngleControls(editor) {
  const state = editor.state;
  const choices = pictures(state);
  const active = choices.find(preStageAngle);
  const pose = active && preStageAngle(active).pose;
  const masked = hasMask(state);
  const label = msg("Camera angle");
  const help = masked ? msg("Remove the inpaint mask to reframe the picture.")
    : choices.length ? label : msg("Attach a picture to set its camera angle.");
  const open = el("button", { type:"button", class:"mmc-pill", title:help,
    "aria-label": help, "data-prestage-angle":"", disabled:masked || !choices.length,
    onclick:event => {
      const anchor = event.currentTarget;
      if (choices.length === 1) return edit(choices[0], anchor);
      openChoicePopover(anchor, { title:msg("Choose the camera source"), options:choices, value:active,
        label: row => row === state.init ? msg("Initial image") : row.handle ? "@" + row.handle : msg("Reference"),
        sub: row => row.filename.split(/[\\/]/).at(-1), onPick:row => edit(row,anchor) });
    } }, [icon("cube",16), el("span",{text:label}),
      pose && !masked && el("small",{class:"mmc-pill-sub",text:`${Math.round(pose.azimuth)}° / ${Math.round(pose.elevation)}°`})]);
  if (!active) return [open];
  const clear = el("button", { type:"button", class:"mmc-pill", title:msg("Turn off camera angle"),
    "aria-label":msg("Turn off camera angle"), "data-prestage-angle-off":"", onclick:() => {
      editor.cameraSession?.abort();
      delete active.camera_angle;
      editor.commit();
    } }, [icon("close",13)]);
  return [open, clear];

  async function edit(row, anchor) {
    const project = projectOwner(editor.root);
    const projectId = project?.session?.current?.id;
    const source = row.filename, crop = JSON.stringify(row.crop ?? null);
    const previous = preStageAngle(row);
    editor.cameraSession?.abort();
    const session = editor.cameraSession = new AbortController();
    const current = () => !session.signal.aborted && !editor.destroyed && editor.state === state
      && state.arch === "minimax" && !hasMask(state) && pictures(state).includes(row)
      && row.filename === source && JSON.stringify(row.crop ?? null) === crop
      && !project?.disposed && project?.session?.current?.id === projectId;
    try {
      if (!current()) return;
      const { openLocationCamera } = await import("./location-camera.js");
      const { locationCameraDepth } = await import("./location-camera-depth.js");
      if (!current()) return;
      const result = await openLocationCamera({ sourceUrl:viewUrl(source,{crop:row.crop}),
        initial:previous?.pose, initialDepth:Boolean(previous?.depth), initialInstruction:previous?.instruction,
        applyLabel:"Apply angle", titleLabel:"Camera angle", anchor, signal:session.signal,
        loadDepth:signal => locationCameraDepth(source,signal,row.crop) });
      if (!result || !current()) return;
      let projection;
      if (result.guide) {
        const id = crypto.getRandomValues(new Uint32Array(3)).join("-");
        const file = new File([result.guide], "camera-angle-" + id + ".png", {type:"image/png"});
        const saved = projectId ? await (await import("./project-editor.js")).uploadProjectFile(projectId,file)
          : await upload(file,"continuity/camera_angles");
        if (!current()) return;
        projection = {filename:saved.path};
      }
      for (const choice of pictures(state)) delete choice.camera_angle;
      row.camera_angle = {source, crop:JSON.parse(crop), pose:result.camera, depth:result.useDepth,
        instruction:result.cameraInstruction, ...(projection ? {projection} : {})};
      editor.commit();
    } catch (error) {
      if (current()) editor.flash(localizeDiagnostic(error));
    } finally {
      if (editor.cameraSession === session) editor.cameraSession = null;
    }
  }
}
