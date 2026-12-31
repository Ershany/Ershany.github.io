"use strict";

// Measure the actual silhouette, including long weapons and the current animation pose.
// Only the downloadable portrait needs this readback.
function portraitPose() {
  const size = 256;
  const gl = viewer.gl;
  const pose = viewer.overviewPose();
  pose[5] = 1.9;
  viewer.render(pose,size,size,size,size,performance.now(),false);
  const pixels = new Uint8Array(size*size*4);
  gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  let left = size, right = 0, bottom = size, top = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!pixels[(y*size+x)*4+3]) continue;
      left = Math.min(left,x);
      right = Math.max(right,x+1);
      bottom = Math.min(bottom,y);
      top = Math.max(top,y+1);
    }
  }
  if (left >= right) throw new Error("Empty character");
  const [yaw,pitch] = pose;
  const units = 2*viewer.halfHeight(1)*pose[5]/size;
  const dx = (left+right-size)*units/2;
  const dy = (top+bottom-size)*units/2;
  pose[2] -= dx*Math.cos(yaw)+dy*Math.sin(yaw)*Math.sin(pitch);
  pose[3] += dy*Math.cos(pitch);
  pose[4] += dx*Math.sin(yaw)-dy*Math.cos(yaw)*Math.sin(pitch);
  const extent = Math.max(right-left,top-bottom);
  pose[5] *= extent/size/.92;
  return {pose, height:(top-bottom)/extent*.92};
}

function drawPortraitFigure(ctx, full) {
  const {width,height} = canvas;
  const size = full ? 1840 : 320;
  const playing = viewer.playing;
  const project = viewer.project;
  try {
    viewer.playing = false;
    viewer.capturing = full ? "body" : "face";
    canvas.width = canvas.height = size;
    if (!full) {
      const {head, race} = viewer.model;
      const radius = race === "Dwarf" ? .59 : .54;
      const pose = [-.27,.05,0,head[1]+.05,.04,radius/viewer.halfHeight(1)];
      viewer.render(pose,size,size,size,size,performance.now(),false);
      ctx.drawImage(canvas,-128,0,1280,1280);
      return;
    }
    const frame = portraitPose();
    viewer.render(frame.pose,size,size,size,size,performance.now(),false);
    const side = 920;
    const floor = 988;
    const center = floor-frame.height*side/2;
    ctx.save();
    ctx.translate(512,floor);
    ctx.scale(1,.13);
    const shadow = ctx.createRadialGradient(0,0,0,0,0,365);
    shadow.addColorStop(0,"#030711c9");
    shadow.addColorStop(1,"#03071100");
    ctx.fillStyle = shadow;
    ctx.fillRect(-365,-365,730,730);
    ctx.restore();
    ctx.drawImage(canvas,512-side/2,center-side/2,side,side);
  } finally {
    canvas.width = width;
    canvas.height = height;
    viewer.project = project;
    viewer.playing = playing;
    viewer.capturing = false;
    viewer.request();
  }
}

function drawCompass(ctx) {
  ctx.save();
  ctx.translate(512,568);
  ctx.strokeStyle = "#ffe5a748";
  ctx.lineWidth = 1.2;
  for (const radius of [350,360,404]) {
    ctx.beginPath();
    ctx.arc(0,0,radius,0,2*Math.PI);
    ctx.stroke();
  }
  for (let i = 0; i < 120; i++) {
    const major = i%15 === 0;
    ctx.beginPath();
    ctx.moveTo(0,major ? 316 : 365);
    if (major) ctx.lineTo(14,380);
    ctx.lineTo(0,major ? 441 : i%5 ? 373 : 388);
    if (major) {
      ctx.lineTo(-14,380);
      ctx.closePath();
      ctx.fillStyle = "#ffdc8719";
      ctx.fill();
    }
    ctx.stroke();
    ctx.rotate(Math.PI/60);
  }
  ctx.restore();
}

function drawPortraitFrame(ctx,data) {
  ctx.save();
  ctx.strokeStyle = "#cfac71";
  ctx.lineWidth = 2;
  ctx.strokeRect(26,26,972,1228);
  ctx.strokeStyle = "#cfac7180";
  ctx.lineWidth = 1;
  ctx.strokeRect(35,35,954,1210);
  for (const x of [35,989]) for (const y of [35,1245]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(Math.PI/4);
    ctx.fillStyle = "#f6d188";
    ctx.fillRect(-7,-7,14,14);
    ctx.restore();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = "#f7d592";
  ctx.font = "bold 27px Georgia,serif";
  ctx.letterSpacing = "8px";
  ctx.fillText("SEVEN SKIES",516,101);
  ctx.fillStyle = "#e5bf81";
  ctx.fillRect(144,1046,324,1);
  ctx.fillRect(556,1046,324,1);
  ctx.save();
  ctx.translate(512,1046);
  ctx.rotate(Math.PI/4);
  ctx.fillRect(-8,-8,16,16);
  ctx.restore();
  ctx.fillStyle = "#fff5db";
  ctx.letterSpacing = "0px";
  const title = data.name || data.race+" "+data.hero;
  ctx.font = "76px Georgia,serif";
  const fontSize = Math.min(76,Math.floor(76*860/ctx.measureText(title).width));
  ctx.font = fontSize+"px Georgia,serif";
  ctx.textBaseline = "middle";
  ctx.fillText(title,512,1117,875);
  ctx.fillStyle = "#f7d592";
  ctx.font = "600 25px 'Segoe UI',sans-serif";
  ctx.letterSpacing = "3px";
  const details = data.name ? characterDetails(data) : "Level "+data.build.level+" · "+suits[data.build.armour].name;
  ctx.fillText(details.toUpperCase(),512,1190,850);
  ctx.restore();
}

function renderPortrait(image,data,full) {
  const ctx = image.getContext("2d");
  ctx.setTransform(image.width/1024,0,0,image.height/1280,0,0);
  const palette = {
    Warrior:["#e2b873","#915131","#241b20"],
    Ranger:["#c3dcb1","#396e65","#112329"],
    Wizard:["#d9bcff","#615181","#17162b"]
  }[data.hero];
  const sky = ctx.createRadialGradient(512,520,35,512,515,745);
  sky.addColorStop(0,palette[0]);
  sky.addColorStop(.55,palette[1]);
  sky.addColorStop(.98,palette[2]);
  ctx.fillStyle = sky;
  ctx.fillRect(0,0,1024,1280);
  if (full) drawCompass(ctx);
  drawPortraitFigure(ctx,full);
  if (full) drawPortraitFrame(ctx,data);
}

async function downloadPortrait(data) {
  const image = document.createElement("canvas");
  image.width = 2048;
  image.height = 2560;
  renderPortrait(image,data,true);
  const blob = await new Promise(resolve=>image.toBlob(resolve,"image/png"));
  if (!blob) throw new Error("Portrait unavailable");
  const link = document.createElement("a");
  const title = (data.name || data.race+" "+data.hero).replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_");
  link.download = "Seven Skies - "+title+".png";
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
