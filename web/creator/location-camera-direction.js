import words from "./location-camera-language.json" with { type: "json" };

// The server validates poses and assembles the same brief for conditioning.
// Round in integer units before printing to keep drag coordinates readable.
function number(value, scale=100) {
  const rounded=Math.floor(Math.abs(value)*scale+.5)/scale;
  return value<0?-rounded:rounded;
}
function fill(template,values) {
  return template.replace(/\{(\w+)\}/g,(_,key)=>values[key]);
}

export function cameraDirection(pose) {
  const yaw=number(pose.azimuth), pitch=number(pose.elevation), distance=number(pose.distance);
  const x=number(pose.target_x*100,10), y=number(pose.target_y*100,10);
  const pivot=x===50 && y===50?words.center:fill(words.pivot,{x,y});
  const angle=Math.abs(yaw), side=yaw<0?"left":"right";
  if (pose.mode==="free") {
    const moves=[];
    const directions=[["offset_x","right","left"],["offset_y","up","down"],["offset_z","forward","backward"]];
    for (const [axis,positive,negative] of directions) {
      const value=number(pose[axis]);
      if (value) moves.push(Math.abs(value)+" units "+(value>0?positive:negative));
    }
    const position=moves.length?fill(words.move,{offsets:moves.join(", ")}):words.still;
    const turns=[];
    if (yaw) turns.push(fill(words.pan,{angle,side}));
    if (pitch) turns.push(fill(words.tilt,{angle:Math.abs(pitch),side:pitch>0?"down":"up"}));
    return [pivot,position,turns.length?fill(words.turn,{angles:turns.join(" and ")}):words.heading,
      moves.length?words.parallax:"",words.lens].filter(Boolean).join(" ");
  }
  const view=fill(words.sectors[Math.floor((angle+22.5)/45)],{side});
  const bearing=yaw?fill(words.orbit,{angle,side,view}):words.bearing;
  const height=pitch?fill(pitch>0?words.raised:words.lowered,{angle:Math.abs(pitch)}):words.level;
  const range=distance===1?words.distance:fill(distance<1?words.near:words.far,{distance});
  return [pivot,bearing,height,range,words.lens].join(" ");
}
