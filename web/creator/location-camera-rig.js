import { cameraFrame, sourcePoint } from "./location-camera-projection.js";

function containsPoint(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    const dx = bx - ax, dy = by - ay;
    const along = Math.max(0, Math.min(1, ((x - ax)*dx + (y - ay)*dy) / (dx*dx + dy*dy || 1)));
    if (Math.hypot(x - ax - along*dx, y - ay - along*dy) <= 2) return true;
    if ((ay > y) !== (by > y) && x < ax + (bx - ax) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function cameraRigGrip(rig, x, y, free) {
  const cameraDistance = Math.hypot(x - rig.x, y - rig.y);
  const aimDistance = Math.hypot(x - rig.aimX, y - rig.aimY);
  if (free && aimDistance <= 16 && aimDistance < cameraDistance) return "aim";
  if (cameraDistance <= 21 || containsPoint(rig.frustum, x, y)) return "camera";
  const camera = [rig.x, rig.y];
  for (let i = 0; i < rig.frustum.length; i++) {
    if (containsPoint([camera, rig.frustum[i], rig.frustum[(i + 1) % rig.frustum.length]], x, y)) return "camera";
  }
  return containsPoint(rig.photoCorners, x, y) ? "photo" : "observer";
}

// Orthographic inspection of the camera rig. Observer drags change only this
// projection. Neither the floor nor the controls enter the image guide.
export function drawCameraRig(canvas, observer, pose, photo, depth) {
  const box=canvas.getBoundingClientRect();
  const w=Math.max(2,box.width), h=Math.max(2,box.height);
  const dpr=Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width!==Math.round(w*dpr) || canvas.height!==Math.round(h*dpr)) {
    canvas.width=Math.round(w*dpr); canvas.height=Math.round(h*dpr);
  }
  const ctx=canvas.getContext("2d");
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  const aspect=photo ? photo.naturalWidth/photo.naturalHeight : 1.6;
  const frame=cameraFrame(pose,aspect,depth);
  const extent=Math.max(1.8,aspect*.65,Math.hypot(frame.eye[0],frame.eye[2])+.35,
    Math.hypot(frame.target[0],frame.target[2])+.2);
  const sy=Math.sin(observer.yaw), cy=Math.cos(observer.yaw);
  const sp=Math.sin(observer.pitch), cp=Math.cos(observer.pitch);
  const vertical = ([x,y,z]) => sp*(x*sy+z*cy)-y*cp;
  const verticalExtent = Math.max(Math.abs(vertical(frame.eye)),Math.abs(vertical(frame.target)));
  const scale=Math.min(w/(extent*2.1),h/Math.max(2.85,extent*1.3,2.6*verticalExtent+.2));
  function screen([x,y,z]) {
    return [w*.5+scale*(x*cy-z*sy),h*.53+scale*(sp*(x*sy+z*cy)-y*cp)];
  }
  function path(points, style, width=1, fill=null) {
    ctx.beginPath();
    points.forEach((p,i)=> { const [x,y]=screen(p); if (i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); });
    if (fill) {ctx.closePath(); ctx.fillStyle=fill; ctx.fill();}
    ctx.strokeStyle=style; ctx.lineWidth=width; ctx.stroke();
  }
  const floor=-.74;
  for (let i=-6;i<=6;i++) {
    const v=i*.42;
    path([[v,floor,-2.52],[v,floor,2.52]],"rgba(148,163,177,.19)");
    path([[-2.52,floor,v],[2.52,floor,v]],"rgba(148,163,177,.19)");
  }
  const flat=(u,v)=>sourcePoint(u,v,aspect,null);
  const corners=[flat(0,0),flat(1,0),flat(1,1),flat(0,1)];
  const photoCorners = photo && Math.abs(cy) > .02 ? corners.map(screen) : [];
  if (photoCorners.length) {
    const [[ax,ay],[bx,by],,[dx,dy]]=photoCorners;
    ctx.save(); ctx.globalAlpha = cy > 0 ? .74 : .45;
    ctx.transform((bx-ax)/photo.naturalWidth,(by-ay)/photo.naturalWidth,
      (dx-ax)/photo.naturalHeight,(dy-ay)/photo.naturalHeight,ax,ay);
    ctx.drawImage(photo,0,0); ctx.restore();
  }
  path([...corners,corners[0]],"#8594a0",1.15);
  const [tx,ty,tz]=frame.target;
  const ring=[];
  for (let i=0; i<=96; i++) {
    const a=i*Math.PI/48;
    ring.push([tx+Math.sin(a)*frame.radius*Math.cos(frame.pitch),frame.eye[1],tz+Math.cos(a)*frame.radius*Math.cos(frame.pitch)]);
  }
  ctx.setLineDash([4,4]);
  if(pose.mode==="free") path([frame.eye,[frame.eye[0],floor,frame.eye[2]]],"rgba(238,178,87,.7)");
  else path(ring,"rgba(238,178,87,.57)");
  path([[0,0,1],sourcePoint(.5,.5,aspect,null)],"#929ca6");
  ctx.setLineDash([]);
  const [ox,oy]=screen([0,0,1]);
  ctx.beginPath(); ctx.arc(ox,oy,4,0,2*Math.PI); ctx.fillStyle="#9cabb9"; ctx.fill();
  path([frame.eye,frame.target],"#d69948",1.5);
  const plane=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([u,v])=>frame.eye.map((n,i)=>
    n+.28*frame.forward[i]+u*.13*aspect*frame.right[i]+v*.13*frame.up[i]));
  plane.forEach(p=>path([frame.eye,p],"#eeb257"));
  path([...plane,plane[0]],"#f4bb66",1,"rgba(244,187,102,.15)");
  const [hx,hy]=screen(frame.eye);
  const [txScreen,tyScreen]=screen(frame.target);
  let aimX=txScreen, aimY=tyScreen;
  const separation=Math.hypot(aimX-hx,aimY-hy);
  if (pose.mode==="free" && separation<30) {
    // Keep both grips reachable when the observer looks straight down the lens.
    let ux=separation>1?(aimX-hx)/separation:(hx<w/2?1:-1);
    let uy=separation>1?(aimY-hy)/separation:0;
    if (hx+30*ux<8 || hx+30*ux>w-8) ux=-ux;
    if (hy+30*uy<8 || hy+30*uy>h-8) uy=-uy;
    aimX=hx+30*ux; aimY=hy+30*uy;
    ctx.beginPath();ctx.moveTo(txScreen,tyScreen);ctx.lineTo(aimX,aimY);
    ctx.strokeStyle="#d69948";ctx.lineWidth=1;ctx.stroke();
  }
  ctx.beginPath();ctx.arc(aimX,aimY,4.5,0,2*Math.PI);ctx.strokeStyle="#fae0a4";ctx.lineWidth=2;ctx.stroke();
  ctx.beginPath();ctx.arc(hx,hy,10,0,2*Math.PI);ctx.fillStyle="#f7b148";ctx.fill();
  ctx.strokeStyle="#352819";ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle="#392b1b";ctx.fillRect(hx-4,hy-3,6,6);
  ctx.beginPath();ctx.moveTo(hx+2,hy-1);ctx.lineTo(hx+5,hy-3);ctx.lineTo(hx+5,hy+3);ctx.lineTo(hx+2,hy+1);ctx.fill();
  return {x:hx,y:hy,aimX,aimY,scale,radius:frame.radius,photoCorners,frustum:plane.map(screen),
    orbitSign:Math.cos(frame.yaw-observer.yaw)>=0?1:-1};
}
