import { el, icon, svg } from "./dom.js";

// The controls sit outside the canvases so guides exported as PNG stay clean.
export function installCameraGestures({rig, output, source, signal, t, isFree, canUse, begin, end, adjust}) {
  let selected="primary", active=null;
  const rails=[];
  const options={signal};
  const toolLabels={orbit:"Orbit handle",move:"Move handle",turn:"Pan and tilt handle",dolly:"Distance handle"};
  function action(tool=selected) {
    return tool==="primary" ? (isFree()?"move":"orbit") : tool;
  }
  function select(tool) {
    selected=tool;
    sync();
  }
  function sync() {
    if (!isFree() && selected==="turn") selected="primary";
    for (const {surface,rail,buttons} of rails) {
      rail.hidden=!canUse(surface);
      for (const button of buttons) {
        const tool=button.dataset.cameraGesture;
        const name=action(tool), label=t(toolLabels[name]);
        button.hidden=tool==="turn" && !isFree();
        if (button.title!==label) {
          button.title=label;
          button.setAttribute("aria-label",label);
          const glyph=name==="move"
            ? svg('<path d="M3 12h18M12 3v18M6 9l-3 3 3 3m12-6 3 3-3 3M9 6l3-3 3 3m-6 12 3 3 3-3"/>',15)
            : icon(name==="dolly"?"zoomIn":"turnRight",15);
          glyph.setAttribute("aria-hidden","true");
          button.replaceChildren(glyph);
        }
        button.setAttribute("aria-pressed",String(tool===selected));
      }
    }
  }
  function bind(node,surface,tool) {
    let suppressClick=false;
    const allowed=()=>canUse(surface) && (!tool || tool!=="turn" || isFree());
    function applyPoint(e) {
      if (!active || active.node!==node || active.id!==e.pointerId) return;
      const dx=e.clientX-active.x, dy=e.clientY-active.y;
      if (!active.moved && Math.hypot(dx,dy)<(node===source?5:2)) return;
      active.x=e.clientX; active.y=e.clientY; active.moved=true;
      if (active.action==="dolly") {
        active.axis??=Math.abs(dy)>=Math.abs(dx)?"y":"x";
        adjust("dolly",0,active.axis==="y"?dy:dx);
      } else if (dx||dy) adjust(active.action,dx,dy,active.scale);
    }
    node.addEventListener("pointerdown",e=>{
      if (!allowed() || e.button!==0 || !e.isPrimary || active) return;
      if (!tool && e.target.closest("[data-camera-gesture], [data-camera-target]")) return;
      suppressClick=false;
      if (!begin(node,e.pointerId)) return;
      if (tool) select(tool);
      const rect=surface.getBoundingClientRect();
      active={node,id:e.pointerId,action:action(tool),x:e.clientX,y:e.clientY,moved:false,
        scale:Math.max(55,Math.min(rect.width,rect.height)*.48)};
      node.setPointerCapture(e.pointerId);
      if (node!==source) { e.preventDefault(); node.focus({preventScroll:true}); }
      e.stopPropagation();
    },options);
    node.addEventListener("pointermove",applyPoint,options);
    function stop(e) {
      if (!active || active.node!==node || active.id!==e.pointerId) return;
      if (e.type==="pointerup") applyPoint(e);
      suppressClick=active.moved && e.type==="pointerup";
      active=null;
      if (node.hasPointerCapture(e.pointerId)) node.releasePointerCapture(e.pointerId);
      end(node,e.pointerId);
    }
    for (const event of ["pointerup","pointercancel","lostpointercapture"]) node.addEventListener(event,stop,options);
    node.addEventListener("click",e=>{
      if (suppressClick && e.detail!==0) {
        suppressClick=false;e.preventDefault();e.stopImmediatePropagation();return;
      }
      if (tool && allowed()) {e.stopPropagation();select(tool);}
    },{capture:true,signal});
    node.addEventListener("keydown",e=>{
      if (!allowed() || active || e.target!==node) return;
      const steps={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]};
      const step=steps[e.key];
      if (!step) return;
      e.preventDefault();e.stopPropagation();
      const selectedAction=action(tool);
      if (selectedAction==="dolly") adjust("dolly",0,step[1]||step[0]);
      else adjust(selectedAction,...step,Math.max(55,surface.clientHeight*.48));
    },options);
  }
  for (const surface of [rig,output,source].filter(Boolean)) {
    const rail=el("div",{class:"mmc-location-gesture-rail",role:"group","aria-label":t("Camera handles")});
    const buttons=["primary","turn","dolly"].map(tool=>{
      const button=el("button",{type:"button","data-camera-gesture":tool});
      bind(button,surface,tool);
      rail.append(button);
      return button;
    });
    // The source thumbnail is already a picker button. Keep its grips as siblings.
    const parent=surface===output?output:surface.parentElement;
    parent.append(rail);
    rails.push({surface,rail,buttons});
    if (surface!==rig) bind(surface,surface);
    parent.addEventListener("wheel",e=>{
      if (!canUse(surface) || active || e.deltaY===0) return;
      e.preventDefault();e.stopPropagation();
      adjust("dolly",0,Math.sign(e.deltaY)*10);
    },{passive:false,signal});
  }
  const sourceState=source && new MutationObserver(sync);
  if (sourceState) {
    sourceState.observe(source,{attributes:true,attributeFilter:["disabled"]});
    sourceState.observe(source.parentElement,{attributes:true,attributeFilter:["data-direct-camera"]});
  }
  signal.addEventListener("abort",()=>{
    sourceState?.disconnect();
    for (const {rail} of rails) rail.remove();
  },{once:true});
  return {sync,selectedAction:()=>action()};
}
