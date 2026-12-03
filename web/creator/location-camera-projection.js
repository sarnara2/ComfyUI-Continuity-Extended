// The original camera sits at (0, 0, 1) looking down -Z. Points displaced
// along its rays keep their original image coordinates in the neutral pose.
const radians = Math.PI / 180;
const lens = Math.tan(30 * radians);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const bounded = (value, fallback, lo, hi) => Number.isFinite(value) ? clamp(value, lo, hi) : fallback;
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => a.map(n => n / (Math.hypot(...a) || 1));
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
export const offset = (a, b) => a.map((n,i) => n - b[i]);

export function cameraPose(value = {}) {
  value = value ?? {};
  const pose = {
    azimuth: bounded(value.azimuth, 0, -180, 180), elevation: bounded(value.elevation, 0, -75, 75),
    distance: bounded(value.distance, 1, .5, 2), target_x: bounded(value.target_x, .5, 0, 1),
    target_y: bounded(value.target_y, .5, 0, 1),
  };
  if (value.mode === "free") {
    pose.mode = "free";
    pose.distance = 1;
    for (const axis of ["offset_x", "offset_y", "offset_z"]) pose[axis] = bounded(value[axis], 0, -2, 2);
  }
  return pose;
}

export function sourcePoint(u, v, aspect, depth) {
  let distance = 1;
  if (depth) {
    const x = clamp(Math.round(u * (depth.width - 1)), 0, depth.width - 1);
    const y = clamp(Math.round(v * (depth.height - 1)), 0, depth.height - 1);
    const inverse = depth.data[(y * depth.width + x) * 4] / 255;
    // Monocular disparity has relative scale. Keep the scene in bounded
    // editor units rather than treating its values as measured metres.
    distance = 1 / (.53 + inverse * .94);
  }
  return [(2*u-1) * lens * aspect * distance, (1-2*v) * lens * distance, 1-distance];
}

export function cameraFrame(pose, aspect, depth) {
  const target = sourcePoint(pose.target_x, pose.target_y, aspect, depth);
  const origin = offset([0,0,1], target);
  const originalRadius = Math.hypot(...origin);
  if (pose.mode === "free") {
    const eye=[pose.offset_x*originalRadius, pose.offset_y*originalRadius, 1-pose.offset_z*originalRadius];
    const yaw=Math.atan2(-origin[0],origin[2])+pose.azimuth*radians;
    const pitch=clamp(Math.asin(origin[1]/originalRadius)+pose.elevation*radians,-1.53,1.53);
    const forward=[Math.sin(yaw)*Math.cos(pitch),-Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
    const right=unit(cross(forward,[0,1,0]));
    const up=cross(right,forward);
    return {eye, forward, right, up, yaw, pitch, radius:originalRadius,
      target:eye.map((n,i)=>n+originalRadius*forward[i])};
  }
  const radius = originalRadius * pose.distance;
  const yaw = Math.atan2(origin[0], origin[2]) + pose.azimuth * radians;
  const pitch = clamp(Math.asin(origin[1] / Math.hypot(...origin)) + pose.elevation * radians, -1.53, 1.53);
  const eye = [target[0]+radius*Math.sin(yaw)*Math.cos(pitch), target[1]+radius*Math.sin(pitch),
    target[2]+radius*Math.cos(yaw)*Math.cos(pitch)];
  const forward = unit(offset(target, eye));
  const right = unit(cross(forward,[0,1,0]));
  const up = cross(right, forward);
  return {target, eye, forward, right, up, radius, yaw, pitch};
}

const wrapAngle = degrees => ((degrees + 540) % 360) - 180;
export function switchCameraMode(pose, mode, aspect, depth) {
  const base = cameraFrame(cameraPose({target_x:pose.target_x,target_y:pose.target_y}),aspect,depth);
  const frame = cameraFrame(pose,aspect,depth);
  if (mode==="free") {
    const yaw = Math.atan2(frame.forward[0],-frame.forward[2]);
    const originalYaw = Math.atan2(base.forward[0],-base.forward[2]);
    return cameraPose({...pose,mode,azimuth:wrapAngle((yaw-originalYaw)/radians),
      elevation:(Math.asin(-frame.forward[1])-Math.asin(-base.forward[1]))/radians,
      offset_x:frame.eye[0]/base.radius,offset_y:frame.eye[1]/base.radius,offset_z:(1-frame.eye[2])/base.radius});
  }
  const disp=offset(frame.eye,base.target);
  const radius=Math.hypot(...disp);
  if (radius<.001) return cameraPose({target_x:pose.target_x,target_y:pose.target_y});
  return cameraPose({...pose,mode:"orbit",azimuth:wrapAngle((Math.atan2(disp[0],disp[2])-base.yaw)/radians),
    elevation:(Math.asin(disp[1]/radius)-base.pitch)/radians,distance:radius/base.radius});
}

// Texture a coarse surface from the input photo. Triangles crossing a strong
// depth discontinuity or facing away leave unknown pixels transparent. The
// same rasterizer feeds the live preview and the clean image sent to H3.
export function photoSurface(photo, depth) {
  const aspect = photo.width / photo.height;
  const cols = depth ? Math.max(20, Math.round(58 * Math.min(1,aspect))) : 10;
  const rows = depth ? Math.max(20, Math.round(58 / Math.max(1,aspect))) : 10;
  const vertices = [];
  for (let y=0; y<=rows; y++) for (let x=0; x<=cols; x++) {
    const u=x/cols, v=y/rows;
    vertices.push({world:sourcePoint(u,v,aspect,depth), u, v});
  }
  return {photo, depth, aspect, cols, rows, vertices};
}

export function paintCameraView(surface, canvas, pose, maxSide = 480) {
  const {photo, depth, aspect, cols, rows, vertices} = surface;
  const w = Math.max(1, Math.round(maxSide * Math.min(1, aspect)));
  const h = Math.max(1, Math.round(maxSide / Math.max(1, aspect)));
  if (canvas.width !== w || canvas.height !== h) { canvas.width=w; canvas.height=h; }
  const ctx = canvas.getContext("2d");
  const pixels = ctx.createImageData(w,h), out = pixels.data;
  const dst = new Uint32Array(out.buffer), src = new Uint32Array(photo.data.buffer, photo.data.byteOffset, photo.data.byteLength / 4);
  const zBuffer = new Float32Array(w*h);
  const frame = cameraFrame(pose,aspect,depth);
  const projected = vertices.map(({world,u,v}) => {
    const d = offset(world, frame.eye);
    const z = dot(d,frame.forward);
    const q=1/z;
    return {x:w*.5*(1+dot(d,frame.right)*q/(lens*aspect)), y:h*.5*(1-dot(d,frame.up)*q/lens),
      z, q, uq:u*q, vq:v*q, originalDepth:1-world[2]};
  });
  let known = 0;
  function triangle(a,b,c) {
    if (Math.min(a.z,b.z,c.z)<.035) return;
    if (depth && Math.max(a.originalDepth,b.originalDepth,c.originalDepth) >
      Math.min(a.originalDepth,b.originalDepth,c.originalDepth)*1.32) return;
    const area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    if (area < .001) return;
    const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x))), x1=Math.min(w-1,Math.ceil(Math.max(a.x,b.x,c.x)));
    const y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y))), y1=Math.min(h-1,Math.ceil(Math.max(a.y,b.y,c.y)));
    for (let y=y0; y<=y1; y++) {
      let wb=((x0+.5-a.x)*(c.y-a.y)-(y+.5-a.y)*(c.x-a.x))/area;
      let wc=((b.x-a.x)*(y+.5-a.y)-(b.y-a.y)*(x0+.5-a.x))/area;
      for (let x=x0; x<=x1; x++,wb+=(c.y-a.y)/area,wc-=(b.y-a.y)/area) {
        const wa=1-wb-wc;
        if (wb < -1e-6 || wc < -1e-6 || wa < -1e-6) continue;
        const q=a.q*wa + b.q*wb + c.q*wc, index=y*w+x;
        if (q<=zBuffer[index]) continue;
        const u=clamp((a.uq*wa+b.uq*wb+c.uq*wc)/q,0,1);
        const v=clamp((a.vq*wa+b.vq*wb+c.vq*wc)/q,0,1);
        const color=src[Math.round(v*(photo.height-1))*photo.width+Math.round(u*(photo.width-1))];
        if ((color >>> 24) < 32) continue;
        if (zBuffer[index]===0) known++;
        zBuffer[index]=q; dst[index]=color;
      }
    }
  }
  for (let y=0; y<rows; y++) for (let x=0; x<cols; x++) {
    const i=y*(cols+1)+x;
    triangle(projected[i],projected[i+1],projected[i+cols+2]);
    triangle(projected[i],projected[i+cols+2],projected[i+cols+1]);
  }
  ctx.putImageData(pixels,0,0);
  return known / (w*h);
}
