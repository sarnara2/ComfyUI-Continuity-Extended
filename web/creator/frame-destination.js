import { el, icon, mountOverlay } from "./dom.js";
import { t } from "./i18n.js";

const choices = [
  ["sheet", "Character sheets", "Reference photo", "gallery"],
  ["location", "Location sheet", "Source location photo", "locationPin"],
  ["h3image", "PreStage H3 Image", "Initial image", "image"],
];
const moving = () => typeof Element.prototype.animate === "function"
  && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function styles() {
  if (document.getElementById("mmc-frame-destination-style")) return;
  document.head.append(el("style", { id: "mmc-frame-destination-style", text: `
.mmc-frame-chooser.mmc-modal { box-sizing:border-box;width:min(460px,calc(100vw - 24px));max-height:calc(100dvh - 16px);padding:0 }
.mmc-frame-chooser-body { display:grid;grid-template-columns:minmax(80px,.83fr) minmax(0,1.4fr);align-items:stretch;gap:12px;padding:14px }
.mmc-frame-chooser-image { width:100%;height:100%;max-height:170px;min-width:0;min-height:0;object-fit:contain;background:var(--mmc-bg);border-radius:8px }
.mmc-frame-choices { display:grid;align-content:center;gap:6px }
.mmc-frame-choice { display:flex;gap:10px;align-items:center;text-align:start;color:var(--mmc-text);background:var(--mmc-surface);border:1px solid var(--mmc-line-2);border-radius:8px;padding:8px 10px;font:inherit;cursor:pointer }
.mmc-frame-choice:is(:hover,:focus-visible) { border-color:var(--mmc-accent) }
.mmc-frame-choice svg { color:var(--mmc-accent);flex:none }
.mmc-frame-choice small { display:block;font-size:.88em;color:var(--mmc-dim);line-height:1.25 }
.mmc-frame-chooser .mmc-modal-head { display:flex;justify-content:space-between;align-items:center;gap:6px }
@media(max-height:330px){.mmc-frame-choice {padding:3px 6px}.mmc-frame-chooser-body {padding:6px}.mmc-frame-chooser-image {max-height:110px}}
` }));
}

function floatAt(tag, rect, source, props) {
  const layer = source.closest(".mmc-overlay");
  const z = (layer && Number(getComputedStyle(layer).zIndex)) || 1400;
  const node = el(tag, { ...props, "aria-hidden":true, style:{
    position:"fixed", left:rect.left+"px", top:rect.top+"px", width:rect.width+"px", height:rect.height+"px",
    pointerEvents:"none", zIndex:String(z+8), borderRadius:"8px", transformOrigin:"top left",
  } });
  document.body.append(node);
  return node;
}

export async function flashCapturedFrame(surface) {
  if (!surface?.isConnected || !moving()) return;
  const rect = surface.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const light = floatAt("div",rect,surface,{});
  light.style.background = "#fff7e9";
  try {
    await light.animate([{opacity:0},{opacity:.47,offset:.2},{opacity:0}],{
      id:"mmc-frame-shutter",duration:125,easing:"ease-out",
    }).finished.catch(() => {});
  } finally { light.remove(); }
}

export function chooseFrameDestination(url, isCurrent) {
  styles();
  return new Promise(resolve => {
    const previous = document.activeElement;
    const photo = el("img",{class:"mmc-frame-chooser-image",src:url,alt:t("Captured frame"),draggable:false});
    const buttons = choices.map(([id,label,detail,glyph]) => el("button",{
      type:"button",class:"mmc-frame-choice","data-frame-destination":id,
      onclick:() => finish(id),
    },[icon(glyph,16),el("span",{},[el("strong",{text:t(label)}),el("small",{text:t(detail)})])]));
    const cancel = el("button",{class:"mmc-close",type:"button","aria-label":t("Cancel"),onclick:()=>finish(null)},[icon("close",15)]);
    const title = t("Extract and edit frame");
    const dialog = el("div",{class:"mmc-modal mmc-project-dialog mmc-frame-chooser",role:"dialog","aria-modal":true,
      "aria-label":title,onkeydown:event=>{
        if (event.key!=="Tab") return;
        const first=cancel, last=buttons.at(-1);
        if (event.shiftKey && document.activeElement===first) {event.preventDefault();last.focus();}
        if (!event.shiftKey && document.activeElement===last) {event.preventDefault();first.focus();}
      },
    },[el("div",{class:"mmc-modal-head"},[el("strong",{text:title}),cancel]),
      el("div",{class:"mmc-frame-chooser-body"},[photo,el("div",{class:"mmc-frame-choices"},buttons)])]);
    const overlay = el("div",{class:"mmc-overlay",onpointerdown:event=>{ if (event.target===overlay) finish(null); }},[dialog]);
    const unmount = mountOverlay(overlay,()=>finish(null),{abovePopovers:true});
    const ownerObserver = new MutationObserver(()=>{ if (!isCurrent() || !overlay.isConnected) finish(null); });
    ownerObserver.observe(document.body,{childList:true,subtree:true});
    let settled=false;
    function finish(id) {
      if (settled) return;
      settled=true;
      const accepted = id && isCurrent() ? {destination:id,from:photo.getBoundingClientRect()} : null;
      ownerObserver.disconnect();
      unmount();
      if (!accepted && previous?.isConnected) previous.focus({preventScroll:true});
      resolve(accepted);
    }
    buttons[0].focus();
  });
}

export async function flyCapturedFrame(url, from, target) {
  if (!target?.isConnected || !from?.width || !from.height || !moving()) return;
  target.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
  await new Promise(done=>requestAnimationFrame(done));
  if (!target.isConnected) return;
  const to = target.getBoundingClientRect();
  if (!to.width || !to.height) return;
  const picture = floatAt("img",from,target,{src:url,alt:""});
  picture.style.objectFit="contain";
  picture.style.background="var(--mmc-bg,#141416)";
  const scale=Math.min(to.width/from.width,to.height/from.height);
  const dx=to.left+(to.width-from.width*scale)/2-from.left;
  const dy=to.top+(to.height-from.height*scale)/2-from.top;
  const end=`translate(${dx}px,${dy}px) scale(${scale})`;
  try {
    await picture.animate([{transform:"none",opacity:.95},{transform:end,opacity:.2}],{
      id:"mmc-extracted-frame-flight",duration:260,easing:"cubic-bezier(.2,.75,.25,1)",
    }).finished.catch(() => {});
  } finally { picture.remove(); }
}
