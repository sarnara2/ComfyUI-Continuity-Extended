import { el, icon } from "./dom.js";
import { uiLocale } from "./i18n.js";
import { mountSheetOverlay } from "./sheet-image-choices.js";
import { installLocationSheetStyles } from "./location-sheet-style.js";
import { installLocationCameraStyle } from "./location-camera-style.js";
import { installCameraGestures } from "./location-camera-gestures.js";
import { cameraFrame, cameraPose, paintCameraView, photoSurface, switchCameraMode } from "./location-camera-projection.js";
import { cameraDirection } from "./location-camera-direction.js";
import { cameraRigGrip, drawCameraRig } from "./location-camera-rig.js";

const labels = {
  "Apply angle":["앵글 적용","アングルを適用","应用角度"],
  "Camera angle":["카메라 앵글","カメラアングル","相机角度"],
  "Camera instruction":["카메라 지시문","カメラの指示文","相机指令"],
  "You can edit this instruction. Moving the camera writes a new one.":["직접 수정할 수 있습니다. 카메라 구도를 바꾸면 새 지시문으로 갱신됩니다.","この指示文は編集できます。構図を変えると新しい指示文に更新されます。","可以编辑此指令，更改相机构图会更新指令。"],
  "Camera handles":["카메라 조작 핸들","カメラ操作ハンドル","相机操作手柄"],
  "Orbit handle":["시점 회전","視点を回転","环绕视角"],
  "Move handle":["카메라 위치 이동","カメラ位置を移動","平移相机"],
  "Pan and tilt handle":["촬영 방향 조절","撮影方向を調整","调整拍摄方向"],
  "Distance handle":["앞뒤 거리 조절","前後の距離を調整","调节前后距离"],
  "Camera placement":["카메라 시점 지정","カメラの配置","设置相机视角"],
  "Camera rig":["카메라 배치","カメラ配置","相机位置"],
  "Camera view":["촬영 구도","撮影構図","取景预览"],
  "Set target":["기준점 지정","注視点を指定","选择注视点"],
  "Orbit target":["기준점 궤도","注視点の周囲","环绕目标"],
  "Move camera":["카메라 자유 이동","カメラ自由移動","自由移动相机"],
  "Drag the camera to move, drag the aim point to turn, and scroll to move forward or back.":["카메라를 끌면 위치가, 조준점을 끌면 촬영 방향이 바뀝니다. 휠로 앞뒤로 이동하세요.","カメラをドラッグして移動、照準点で向きを調整。ホイールで前後に移動します。","拖动相机可移动位置，拖动瞄准点可转向，滚轮可前后移动。"],
  "Camera starting angle":["카메라 시작 구도","カメラの開始アングル","相机起始角度"],
  "Expand camera":["크게 보기","拡大表示","放大查看"],"Return to sheet":["시트로 돌아가기","シートに戻る","返回场景表"],
  "Left 45°":["왼쪽 사선 45°","左斜め45°","左侧45°"], "Right 45°":["오른쪽 사선 45°","右斜め45°","右侧45°"],
  "High angle":["높은 시점","ハイアングル","高角度"],"Reverse view":["역방향","逆方向","反向视角"],
  "Pan":["좌우 방향","パン","水平转向"],"Tilt":["상하 방향","チルト","垂直转向"],
  "Move sideways":["좌우 이동","左右移動","左右平移"],"Move vertically":["상하 이동","上下移動","上下平移"],
  "Move forward":["전후 이동","前後移動","前后移动"],"Use flat preview":["평면 구도로 전환","平面に切り替え","使用平面预览"],
  "Drag the camera to orbit, scroll to move closer, or drag the background to look around.":["카메라를 끌어 시점을 옮기세요. 휠은 거리, 빈 배경 드래그는 관찰 방향을 바꿉니다.","カメラをドラッグして移動。ホイールで距離、背景のドラッグで観察方向を変えます。","拖动相机可改变视角，滚轮可调距离，拖动背景可环顾场景。"],
  "Click or drag on the photo to set the target. Use the arrow keys and Enter to aim with the keyboard.":["사진을 누르거나 드래그해 기준점을 지정하세요. 방향키로 옮긴 뒤 Enter로 확정할 수도 있습니다.","写真をクリックまたはドラッグして注視点を指定します。矢印キーで移動し、Enterで確定できます。","点击或拖动照片可设置目标点。也可用方向键移动并按 Enter 确认。"],
  "Photo on a plane. Stripes mark areas outside the source view.":["원본을 평면에 놓은 구도입니다. 빗금은 사진에 없는 영역입니다.","写真を平面に配置した構図です。斜線は写真に写っていない範囲です。","当前为平面投影。斜线表示原图未拍摄的区域。"],
  "Depth preview. Stripes mark surfaces hidden in the source photo.":["깊이 추정 미리보기입니다. 빗금은 원본에서 보이지 않은 면입니다.","推定深度によるプレビューです。斜線は元写真に写っていない部分です。","深度预览。斜线表示原照片中不可见的表面。"],
  "This view has too little visible detail. Only the camera instructions will be used.":["원본에서 보이는 면이 부족해 이 시점은 촬영 지시만 적용합니다.","見える面が少ないため、この視点にはカメラの指示だけを使います。","原图可见区域不足，此视角只使用拍摄指令。"],
  "Horizontal angle":["수평각","水平角","水平角"],
  "Elevation":["높이 각도","仰角","仰角"],
  "Distance":["거리","距離","距离"], "Depth preview":["깊이 미리보기","深度プレビュー","深度预览"],
  "Preparing depth…":["깊이 계산 중…","深度を計算中…","正在计算深度…"],
  "Depth unavailable. You can still place the camera.":["깊이를 불러올 수 없습니다. 카메라 시점은 계속 지정할 수 있습니다.","深度を取得できません。カメラは引き続き配置できます。","无法获取深度，仍可设置相机视角。"],
  "The renderer is busy. Retry the depth preview when it is idle.":["렌더러가 사용 중입니다. 작업이 끝난 뒤 깊이 미리보기를 다시 눌러 주세요.","レンダラーを使用中です。処理が終わってから深度プレビューを再試行してください。","渲染器正忙。请在任务完成后重试深度预览。"],
  "No supported depth model is installed. Flat preview is available.":["지원하는 깊이 모델이 설치되어 있지 않습니다. 평면 구도를 사용할 수 있습니다.","対応する深度モデルがありません。平面プレビューを利用できます。","未安装支持的深度模型，可以使用平面预览。"],
  "Loading photo…":["원본 사진을 불러오는 중…","元写真を読み込み中…","正在读取原图…"],
  "Could not load the original photo.":["원본 사진을 불러올 수 없습니다.","元写真を読み込めません。","无法读取原图。"],
  "Original view":["원본 시점","元の視点","原始视角"],"Reset view":["시점 초기화","視点をリセット","重置视角"], "Cancel":["취소","キャンセル","取消"],
  "Add view":["시점 추가","視点を追加","添加视角"],"Save changes":["변경 저장","変更を保存","保存更改"],
  "Could not add the view. Try again.":["시점을 추가하지 못했습니다. 다시 시도해 주세요.","視点を追加できませんでした。もう一度お試しください。","无法添加视角，请重试。"],
  "Close":["닫기","閉じる","关闭"],
};
function t(key) {
  return labels[key]?.[{ko:0,ja:1,zh:2,"zh-TW":2}[uiLocale()]] ?? key;
}
function btn(text, action, css="") {
  return el("button",{type:"button",class:"mmc-location-btn "+css,text:t(text),onclick:action});
}
function pixelsOf(image, maxSide) {
  const scale=Math.min(1,maxSide/Math.max(image.naturalWidth,image.naturalHeight));
  const canvas=el("canvas",{width:Math.max(1,Math.round(scale*image.naturalWidth)),
    height:Math.max(1,Math.round(scale*image.naturalHeight))});
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}
const limits={azimuth:[-180,180,1],elevation:[-75,75,1],distance:[.5,2,.05],
  offset_x:[-2,2,.02],offset_y:[-2,2,.02],offset_z:[-2,2,.02]};

export function openLocationCamera({sourceUrl,initial,initialDepth=false,initialInstruction="",signal,anchor,loadDepth,host,onSave,sourceControl,
  runButton,onCaptureChange,applyLabel,titleLabel="Camera placement"}) {
  if (signal?.aborted) return Promise.resolve(null);
  installLocationSheetStyles(); installLocationCameraStyle();
  return new Promise(resolve=>{
    const life=new AbortController();
    const observer={yaw:-.68,pitch:.42};
    let pose=cameraPose(initial), surface, photoPixels, depth, loadingDepth=false;
    let previewMode="flat", targetOrigin=null, saving=false, error="", frameId=0, drag=null, cameraHandle, coverage=0;
    let stagedPhoto, sizeObserver, unmount, depthTask, restoring=Boolean(initialDepth), entryState, saveSequence=0;
    const image=new Image(), photoTarget=new Image();
    photoTarget.alt=t("Set target"); photoTarget.draggable=false;
    const pointer=el("i",{"aria-hidden":true});
    const canvas=el("canvas",{role:"img","aria-label":t("Camera rig"),"data-camera-rig":""});
    const preview=el("canvas",{role:"img","aria-label":t("Camera view"),"data-camera-preview":""});
    let targetDrag=null;
    const targetBox=el("div",{class:"mmc-loc-camera-target",tabindex:0,role:"button","aria-label":t("Set target"),
      "data-camera-target":"",onpointerdown:startTarget,onpointermove:dragTarget,onpointerup:finishTarget,
      onpointercancel:cancelTarget,onlostpointercapture:cancelTarget,onkeydown:moveTarget},[photoTarget,pointer]);
    const tip=el("p",{class:"hint"});
    const info=el("p",{role:"status",class:"mmc-loc-camera-note"});
    const targetButton=btn("Set target",()=>setPreviewMode(previewMode==="target"?"flat":"target"));
    const depthButton=btn("Depth preview",toggleDepth);
    depthButton.hidden=typeof loadDepth!=="function";
    const allowFlat=btn("Use flat preview",()=>setPreviewMode("flat"));
    const orbitButton=btn("Orbit target",()=>mode("orbit"));
    const freeButton=btn("Move camera",()=>mode("free"));
    const presetRows=[["Original view",0,0],["Left 45°",-45,0],["Right 45°",45,0],["High angle",0,50],["Reverse view",180,0]];
    const preset=el("select",{"aria-label":t("Camera starting angle"),onchange:()=>{
      if (!preset.value) return;
      const [,azimuth,elevation]=presetRows[Number(preset.value)];
      pose=cameraPose({azimuth,elevation,target_x:pose.target_x,target_y:pose.target_y});
      preset.value="";refresh();
    }},[el("option",{text:t("Camera starting angle"),value:""}),...presetRows.map(([key],i)=>el("option",{text:t(key),value:String(i)}))]);
    const reset=btn("Reset view",()=>{pose=cameraPose();setDirection();error="";refresh();});
    reset.dataset.cameraControls="";
    const save=btn(applyLabel ?? (initial?"Save changes":"Add view"),confirm,runButton?"":"primary");
    save.dataset.cameraSave="";
    const cancel=btn("Cancel",()=>{if (host) collapse(true); else close(null);});
    const expand=btn("Expand camera",expandCamera);
    expand.prepend(icon("expand",14));
    const returnLabel=t(host?"Return to sheet":"Close");
    const exit=el("button",{type:"button",class:"mmc-close",title:returnLabel,"aria-label":returnLabel,
      onclick:()=>{if (host) collapse(); else close(null);}},[icon("close",15)]);
    const sliders={};
    const control=(key,label)=>{
      const [min,max,step]=limits[key];
      const display=el("output");
      const input=el("input",{type:"range",min,max,step,"data-camera-axis":key,"aria-label":t(label),oninput:()=>{
        pose[key]=Number(input.value);refresh();
      }});
      const caption=el("span",{text:t(label)});
      const row=el("label",{},[caption,display,input]);
      sliders[key]={input,display,caption,row};
      return row;
    };
    const rigHint=el("p",{class:"hint"});
    const panels=el("div",{class:"mmc-loc-camera-grid"},[
      el("section",{},[el("div",{class:"mmc-loc-camera-subhead"},[el("h3",{text:t("Camera rig")})]),
        el("div",{class:"mmc-loc-camera-stage rig"},[canvas]),
        rigHint]),
      el("section",{},[el("div",{class:"mmc-loc-camera-subhead"},[el("h3",{text:t("Camera view")}),
        el("div",{class:"mmc-loc-camera-group"},[targetButton,depthButton])]),
        el("div",{class:"mmc-loc-camera-stage output"},[preview,targetBox]),tip])]);
    const controls=el("div",{class:"mmc-loc-camera-settings"},[control("azimuth","Horizontal angle"),control("elevation","Elevation"),control("distance","Distance"),
      control("offset_x","Move sideways"),control("offset_y","Move vertically"),control("offset_z","Move forward")]);
    const title=t(titleLabel);
    const head=el("header",{class:"mmc-loc-camera-head"},[el("h2",{text:title}),exit]);
    const directionText=el("textarea",{"data-camera-direction":"",rows:2,maxlength:4000,
      title:t("You can edit this instruction. Moving the camera writes a new one."),
      onblur:()=>{if (!directionText.value.trim()) setDirection();}});
    const directionBlock=el("label",{class:"mmc-loc-camera-direction"},[
      el("span",{text:t("Camera instruction")}),directionText]);
    let autoDirection, directionPose;
    function setDirection(text="") {
      directionPose=JSON.stringify(pose);
      autoDirection=cameraDirection(pose);
      directionText.value=text.trim()?text:autoDirection;
    }
    setDirection(initialInstruction);
    const footActions=el("div",{class:"mmc-loc-camera-group","data-camera-controls":""},[cancel,save]);
    const runHome=runButton?.parentElement;
    let captureReady=false;
    const editor=el("div",{"aria-label":title,class:"mmc-loc-camera"},[head,
        el("div",{class:"mmc-loc-camera-main","data-camera-controls":""},[el("div",{class:"mmc-loc-camera-toolbar"},[
          el("div",{class:"mmc-loc-camera-tabs"},[orbitButton,freeButton]),
          el("div",{class:"mmc-loc-camera-group"},[preset,expand])]),panels,controls,info,allowFlat]),
        el("footer",{class:"mmc-loc-camera-foot"},[reset,directionBlock,footActions])]);

    const outputStage=preview.parentElement;
    outputStage.tabIndex=0;
    outputStage.setAttribute("role","group");
    outputStage.setAttribute("aria-label",t("Camera view"));
    const gestures=installCameraGestures({rig:canvas,output:outputStage,source:sourceControl,
      signal:life.signal,t,isFree:()=>pose.mode==="free",
      canUse:node=>Boolean(surface && !saving && (node!==outputStage || previewMode!=="target") &&
        (node!==sourceControl || (!unmount && !sourceControl.disabled && sourceControl.parentElement?.hasAttribute("data-direct-camera")))),
      begin(owner,id) {if (drag || targetDrag) return false;drag={owner,id};return true;},
      end(owner,id) {if (drag?.owner===owner && drag.id===id) {drag=null;refresh();}},
      adjust:adjustCamera});
    function selectedAction() {return gestures.selectedAction();}
    function adjustCamera(action,dx,dy,scale=100) {
      if (action==="dolly") {
        if (pose.mode==="free") pose=cameraPose({...pose,offset_z:pose.offset_z-dy*.005});
        else pose=cameraPose({...pose,distance:pose.distance+dy*.005});
      } else if (action==="move") {
        pose=cameraPose({...pose,offset_x:pose.offset_x+dx/scale,offset_y:pose.offset_y-dy/scale});
      } else {
        const yaw=pose.azimuth+dx*.65;
        const azimuth=((yaw+180)%360+360)%360-180;
        pose=cameraPose({...pose,azimuth,elevation:pose.elevation+dy*(action==="turn"?.55:-.55)});
      }
      refresh();
    }
    function display(expanded) {
      editor.classList.toggle("mmc-modal",expanded);
      editor.classList.toggle("embedded",!expanded);
      editor.setAttribute("role",expanded?"dialog":"region");
      if (expanded) editor.setAttribute("aria-modal","true");
      else editor.removeAttribute("aria-modal");
      head.hidden=!expanded;
      expand.hidden=expanded;
      cancel.hidden=!expanded;
      if (runHome) (expanded?footActions:runHome).append(runButton);
    }
    function expandCamera() {
      if (unmount || life.signal.aborted) return;
      entryState=host?{pose:{...pose},observer:{...observer},previewMode,targetOrigin,instruction:directionText.value}:null;
      display(true);
      const leave=()=>{if (host) collapse(); else close(null);};
      const overlay=el("div",{class:"mmc-overlay",onpointerdown:e=>{if(e.target===overlay) leave();}},[editor]);
      unmount=mountSheetOverlay(overlay,leave);
      orbitButton.focus({preventScroll:true});
      refresh();
    }
    function collapse(discard=false) {
      if (!host || !unmount) return;
      saveSequence++;
      saving=false;
      if (discard && entryState) {
        stopDepthRequest();releaseTargetDrag();error="";
        pose=entryState.pose;Object.assign(observer,entryState.observer);setDirection(entryState.instruction);
        previewMode=entryState.previewMode;targetOrigin=entryState.targetOrigin;
        updateSurface();
      }
      unmount();unmount=null;entryState=null;
      display(false);host.append(editor);refresh();
      if (host.isConnected) expand.focus({preventScroll:true});
    }

    function mode(next) {
      if ((pose.mode??"orbit")===next) return;
      pose=switchCameraMode(pose,next,surface?.aspect??1.6,surface?.depth);
      refresh();
    }
    function stopDepthRequest() {
      depthTask?.abort(); depthTask=null; loadingDepth=false; restoring=false;
    }
    function releaseTargetDrag() {
      if (!targetDrag) return;
      const {id}=targetDrag;targetDrag=null;
      if (targetBox.hasPointerCapture(id)) targetBox.releasePointerCapture(id);
    }
    function setPreviewMode(next,confirmTarget=false) {
      stopDepthRequest();
      if (previewMode==="target" && next!=="target") {
        releaseTargetDrag();
        const {camera,instruction}=targetOrigin;
        if (!confirmTarget && (pose.target_x!==camera.target_x || pose.target_y!==camera.target_y)) {
          pose=cameraPose({...pose,target_x:camera.target_x,target_y:camera.target_y});
          setDirection(JSON.stringify(pose)===JSON.stringify(camera)?instruction:"");
        }
        targetOrigin=null;
      } else if (next==="target" && previewMode!=="target") {
        targetOrigin={camera:{...pose},instruction:directionText.value};
      }
      previewMode=next;error="";updateSurface();
      if (next==="target") targetBox.focus({preventScroll:true});
    }
    function targetRect() {
      const bounds=targetBox.getBoundingClientRect(), aspect=image.naturalWidth/image.naturalHeight;
      const width=Math.min(bounds.width,bounds.height*aspect);
      const height=width/aspect;
      return {left:(bounds.width-width)/2,top:(bounds.height-height)/2,width,height,bounds};
    }
    function targetAt(e,allowOutside) {
      const rect=targetRect();
      if (!(rect.width>0 && rect.height>0)) return null;
      const x=(e.clientX-rect.bounds.left-rect.left)/rect.width;
      const y=(e.clientY-rect.bounds.top-rect.top)/rect.height;
      if (!allowOutside && (x<0||x>1||y<0||y>1)) return null;
      return {target_x:x,target_y:y};
    }
    function startTarget(e) {
      if (!surface || previewMode!=="target" || saving || drag || targetDrag || e.button!==0 || !e.isPrimary) return;
      const point=targetAt(e,false);
      if (!point) return;
      e.preventDefault();e.stopPropagation();
      targetBox.focus({preventScroll:true});
      targetBox.setPointerCapture(e.pointerId);
      targetDrag={id:e.pointerId,original:{target_x:pose.target_x,target_y:pose.target_y},instruction:directionText.value};
      pose=cameraPose({...pose,...point});refresh();
    }
    function dragTarget(e) {
      if (targetDrag?.id!==e.pointerId) return;
      e.stopPropagation();
      pose=cameraPose({...pose,...targetAt(e,true)});refresh();
    }
    function finishTarget(e) {
      if (targetDrag?.id!==e.pointerId) return;
      e.stopPropagation();targetDrag=null;
      pose=cameraPose({...pose,...targetAt(e,true)});
      targetBox.releasePointerCapture(e.pointerId);
      setPreviewMode("flat",true);targetButton.focus({preventScroll:true});
    }
    function cancelTarget(e) {
      if (targetDrag?.id!==e.pointerId) return;
      e.stopPropagation();
      pose=cameraPose({...pose,...targetDrag.original});setDirection(targetDrag.instruction);targetDrag=null;refresh();
    }
    function moveTarget(e) {
      if (!surface || previewMode!=="target" || targetDrag) return;
      const deltas={ArrowLeft:[-.02,0],ArrowRight:[.02,0],ArrowUp:[0,-.02],ArrowDown:[0,.02]};
      if (e.key==="Enter"||e.key===" ") {e.preventDefault();setPreviewMode("flat",true);targetButton.focus();return;}
      if (!deltas[e.key]) return;
      e.preventDefault();
      const [x,y]=deltas[e.key];
      pose=cameraPose({...pose,target_x:pose.target_x+x,target_y:pose.target_y+y});refresh();
    }
    function usefulGuide(fraction,view) {
      if (!surface || fraction<.4 || Math.abs(view.azimuth)>=90) return false;
      // A single photograph cannot supply the opposite side of the scene, even with a depth map.
      const frame=cameraFrame(view,surface.aspect,surface.depth);
      return frame.forward[2]<-0.05 && (previewMode==="depth" || (Math.abs(view.azimuth)<=60 && Math.abs(view.elevation)<=55));
    }
    function refresh() {
      if (life.signal.aborted) return;
      gestures.sync();
      const free=pose.mode==="free";
      if (directionPose!==JSON.stringify(pose)) setDirection();
      orbitButton.setAttribute("aria-pressed",String(!free));freeButton.setAttribute("aria-pressed",String(free));
      rigHint.textContent=t(free?"Drag the camera to move, drag the aim point to turn, and scroll to move forward or back.":
        "Drag the camera to orbit, scroll to move closer, or drag the background to look around.");
      for (const [key,{input,display,row,caption}] of Object.entries(sliders)) {
        row.hidden=key.startsWith("offset_")?!free:key==="distance" && free;
        if (row.hidden) continue;
        const val=pose[key];
        input.value=val;
        display.textContent=key==="distance"?val.toFixed(2).replace(/0$/,"")+"×":
          key.startsWith("offset_")?val.toFixed(2):Math.round(val)+"°";
        if (key==="azimuth"||key==="elevation") {
          caption.textContent=t(key==="azimuth"?(free?"Pan":"Horizontal angle"):(free?"Tilt":"Elevation"));
          input.setAttribute("aria-label",caption.textContent);
        }
      }
      const targetMode=previewMode==="target";
      targetBox.hidden=!targetMode;
      preview.hidden=targetMode;
      targetButton.setAttribute("aria-pressed",String(targetMode));
      targetButton.disabled=!surface || saving;
      expand.disabled=saving || loadingDepth || restoring;
      depthButton.setAttribute("aria-pressed",String(previewMode==="depth" || loadingDepth));
      depthButton.setAttribute("aria-busy",String(loadingDepth));
      depthButton.disabled=!surface || saving;
      depthButton.textContent=t(loadingDepth?"Preparing depth…":"Depth preview");
      allowFlat.hidden=(!restoring && !loadingDepth) || !surface;
      save.disabled=!surface || saving || restoring || loadingDepth;
      const ready=!save.disabled;
      if (captureReady!==ready) {
        captureReady=ready;
        onCaptureChange?.(captureReady?captureForRun:null);
      }
      tip.textContent=t(targetMode?"Click or drag on the photo to set the target. Use the arrow keys and Enter to aim with the keyboard.":
        previewMode==="depth"?"Depth preview. Stripes mark surfaces hidden in the source photo.":"Photo on a plane. Stripes mark areas outside the source view.");
      if (!frameId) frameId=requestAnimationFrame(draw);
    }
    function draw() {
      frameId=0;
      if (life.signal.aborted) return;
      const targetMode=previewMode==="target";
      cameraHandle=drawCameraRig(canvas,observer,pose,stagedPhoto,surface?.depth);
      if (surface && !targetMode) {
        const output=preview.parentElement;
        const width=Math.min(output.clientWidth,output.clientHeight*surface.aspect);
        if (width>0) {
          preview.style.width=width+"px";
          const resolution=Math.ceil(Math.max(width,width/surface.aspect));
          coverage=paintCameraView(surface,preview,pose,Math.min(resolution,drag?380:900));
        }
      }
      if (surface && targetMode) {
        const rect=targetRect();
        pointer.style.left=rect.left+pose.target_x*rect.width+"px";
        pointer.style.top=rect.top+pose.target_y*rect.height+"px";
        photoTarget.style.width=rect.width+"px"; photoTarget.style.height=rect.height+"px";
      }
      info.textContent=error || (!surface?t("Loading photo…"):
        (!targetMode && !usefulGuide(coverage,pose)?t("This view has too little visible detail. Only the camera instructions will be used."):""));
      info.hidden=!info.textContent;
    }
    function updateSurface() {
      const activeDepth=previewMode==="depth"?depth:null;
      if (photoPixels && surface?.depth!==activeDepth) surface=photoSurface(photoPixels,activeDepth);
      refresh();
    }
    async function toggleDepth() {
      if (!surface || saving || !loadDepth) return;
      if (loadingDepth || previewMode==="depth") {setPreviewMode("flat");return;}
      if (previewMode==="target") setPreviewMode("flat");
      error="";
      if (depth) {setPreviewMode("depth");return;}
      const task=new AbortController();depthTask=task;
      loadingDepth=true; refresh();
      let url;
      try {
        const data=await loadDepth(task.signal);
        if (task.signal.aborted) return;
        if (!data) throw Object.assign(Error(),{status:204});
        if (!(data instanceof Blob)) throw Error();
        url=URL.createObjectURL(data);
        const map=new Image();map.src=url; await map.decode();
        if (task.signal.aborted) return;
        depth=pixelsOf(map,512);previewMode="depth";restoring=false;updateSurface();
      } catch (reason) {
        if (!task.signal.aborted) error=t(reason.status===409?"The renderer is busy. Retry the depth preview when it is idle.":
          reason.status===204?"No supported depth model is installed. Flat preview is available.":"Depth unavailable. You can still place the camera.");
      } finally {
        if (url) URL.revokeObjectURL(url);
        if (task===depthTask) {depthTask=null;loadingDepth=false;refresh();}
      }
    }
    function position(e) {
      const b=canvas.getBoundingClientRect();
      return {x:e.clientX-b.left,y:e.clientY-b.top};
    }
    canvas.addEventListener("pointerdown",e=>{
      if (e.button!==0 || !e.isPrimary || drag || targetDrag || saving || !cameraHandle || !surface) return;
      const p=position(e), grip=cameraRigGrip(cameraHandle,p.x,p.y,pose.mode==="free");
      drag={id:e.pointerId,owner:canvas,grip,action:selectedAction(),...p,
        sign:cameraHandle.orbitSign,scale:cameraHandle.scale,radius:cameraHandle.radius};
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor="grabbing";
      e.preventDefault();
    });
    canvas.addEventListener("pointermove",e=>{
      const p=position(e);
      if (!drag) {
        const grip=cameraHandle && cameraRigGrip(cameraHandle,p.x,p.y,pose.mode==="free");
        canvas.style.cursor=grip==="camera"||grip==="aim"?"move":"grab";
        return;
      }
      if (drag.owner!==canvas || e.pointerId!==drag.id) return;
      const dx=p.x-drag.x,dy=p.y-drag.y;
      drag.x=p.x;drag.y=p.y;
      if (drag.grip==="camera" && pose.mode==="free") {
        // Translate in the observer's screen plane, even with the rig seen side-on.
        const sy=Math.sin(observer.yaw),cy=Math.cos(observer.yaw),sp=Math.sin(observer.pitch);
        const unit=1/(drag.scale*drag.radius);
        pose=cameraPose({...pose,offset_x:pose.offset_x+(dx*cy+dy*sp*sy)*unit,
          offset_y:pose.offset_y-dy*Math.cos(observer.pitch)*unit,
          offset_z:pose.offset_z+(dx*sy-dy*sp*cy)*unit});
      } else if (drag.grip==="aim") {
        adjustCamera("turn",dx,dy);
      } else if (drag.grip==="camera") {
        adjustCamera("orbit",dx*drag.sign,dy);
      } else if (drag.grip==="photo") {
        adjustCamera(drag.action,dx,dy,drag.scale);
      } else {
        observer.yaw-=dx*.009;observer.pitch=Math.max(-.65,Math.min(1.35,observer.pitch+dy*.008));
      }
      refresh();
    });
    function stop(e) {
      if (drag?.owner!==canvas || e.pointerId!==drag.id) return;
      drag=null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      canvas.style.cursor="grab";
      refresh();
    }
    canvas.addEventListener("pointerup",stop);canvas.addEventListener("lostpointercapture",stop);
    canvas.addEventListener("pointercancel",stop);
    async function snapshot() {
      const saved={...pose}, depthUsed=previewMode==="depth", exportCanvas=document.createElement("canvas");
      const edited=directionText.value.trim();
      const cameraInstruction=edited!==autoDirection?edited:"";
      const fraction=paintCameraView(surface,exportCanvas,saved,768);
      const guide=usefulGuide(fraction,saved)?await new Promise(resolveBlob=>exportCanvas.toBlob(resolveBlob,"image/png")):null;
      return {camera:saved,guide,useDepth:depthUsed,cameraInstruction};
    }
    function captureForRun() {
      const pending=snapshot();
      if (host && unmount) collapse();
      return pending;
    }
    async function confirm() {
      if (!surface || saving || restoring || loadingDepth) return;
      const sequence=++saveSequence;
      saving=true;refresh();
      try {
        const result=await snapshot();
        if (life.signal.aborted || sequence!==saveSequence) return;
        if (!host) { close(result); return; }
        await onSave(result);
        if (!life.signal.aborted && unmount && sequence===saveSequence) collapse();
      } catch {error=t("Could not add the view. Try again.");}
      finally {if (sequence===saveSequence) {saving=false;refresh();}}
    }
    function abort() {close(null);}
    function close(result) {
      if (life.signal.aborted) return;
      if (runHome && runButton.parentElement!==runHome) runHome.append(runButton);
      life.abort();depthTask?.abort();signal?.removeEventListener("abort",abort);
      sizeObserver?.disconnect();cancelAnimationFrame(frameId);
      image.onload=null;image.onerror=null;
      unmount?.();editor.remove();
      if (anchor?.isConnected) anchor.focus({preventScroll:true});
      resolve(result);
    }
    if (host) {display(false);host.append(editor);}
    else expandCamera();
    signal?.addEventListener("abort",abort,{once:true});
    sizeObserver=new ResizeObserver(refresh);sizeObserver.observe(canvas);sizeObserver.observe(targetBox.parentElement);
    image.onload=()=>{
      if (life.signal.aborted) return;
      try {
        photoPixels=pixelsOf(image,1000);stagedPhoto=image;
        photoTarget.src=image.src;
        updateSurface();
        if (restoring && loadDepth) toggleDepth();
      } catch {error=t("Could not load the original photo.");refresh();}
    };
    image.onerror=()=>{error=t("Could not load the original photo.");refresh();};
    image.src=sourceUrl;
    refresh();
  });
}
