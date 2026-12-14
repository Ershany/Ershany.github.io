"use strict";

window.ClassModels = {};
const profiles = {
  Warrior: { race: "Dwarf", armour: "Royal Guard", arms: "Royal Guard Sword & Shield", yaw: -.67, depth: .44, mid: .81, half: 1.02,
    description: "Meet danger at close quarters. Catch a blow on your shield, then step in with steel." },
  Ranger: { race: "Elf", armour: "Rogue", arms: "Mooncrest Warbow", yaw: -.48, mid: 1.03, half: 1.20,
    description: "Read the terrain and keep your distance. Find a clear shot with a bow or a carbine." },
  Wizard: { race: "Human", armour: "Stormweaver", arms: "Stormweaver Spire", yaw: .38, mid: 1.33, half: 1.49,
    description: "Shape the fight with mana. Draw enemies together and call lightning down on them." }
};

class CharacterViewer extends VoxelViewer {
  overviewPose() { return [this.model.profile.yaw,.075,0,this.model.profile.mid,this.model.profile.depth || 0,1]; }
  halfHeight(aspect) { return this.model.profile.half * Math.max(1,.74*aspect); }
  show(model) {
    this.model = model;
    if (this.available) this.uploadMeshes();
    this.goal = this.overviewPose();
    this.camera = this.goal.slice();
    this.playTime = 0;
    this.request();
  }
  drawScene(drawMesh, time) {
    if (this.playing && !document.hidden && this.inView) {
      this.playTime += Math.min(90,time - (this.lastDraw || time)) / 1000;
      this.request();
    }
    this.lastDraw = time;
    const { poses, hz } = this.model;
    const frame = (this.playTime || 0) * hz % (poses.length-1);
    const first = poses[Math.floor(frame)], next = poses[Math.floor(frame)+1], blend = frame % 1;
    let offset = 0;
    for (const name in this.meshes) {
      const lerp = i => first[offset+i]*(1-blend) + next[offset+i]*blend;
      const q = [lerp(3),lerp(4),lerp(5),lerp(6)];
      const length = Math.hypot(...q);
      drawMesh(name,[lerp(0),lerp(1),lerp(2)],1,q.map(v=>v/length));
      offset += 7;
    }
  }
}

const get = id => document.getElementById(id);
const canvas = get("figure"), poster = get("portrait"), tools = document.querySelector(".figure-tools");
const pending = new Map();
let active, viewer, visible = true, playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
function availability(ok) {
  canvas.hidden = !ok;
  poster.hidden = ok;
  tools.hidden = !ok;
}
function load(name) {
  if (window.ClassModels[name]) return Promise.resolve(window.ClassModels[name]);
  if (pending.has(name)) return pending.get(name);
  const promise = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = "media/classes/"+name+".js";
    script.onload = () => resolve(window.ClassModels[name]);
    script.onerror = () => { pending.delete(name); script.remove(); reject(new Error("Class model unavailable")); };
    document.head.append(script);
  });
  pending.set(name,promise);
  return promise;
}
async function select(name) {
  active = name;
  const profile = profiles[name];
  get("character-stage").dataset.active = name;
  for (const button of document.querySelectorAll("[data-class]"))
    button.setAttribute("aria-pressed",String(name === button.dataset.class));
  get("class-name").textContent = name;
  get("class-crest").src = "media/classes/"+name+".svg";
  get("class-desc").textContent = profile.description;
  for (const key of ["race","armour","arms"]) get(key).textContent = profile[key];
  poster.src = "media/classes/"+name+".png";
  poster.alt = profile.race+" "+name+" wearing "+profile.armour+" armour";
  availability(false);
  try {
    const model = await load(name);
    if (active !== name) return;
    model.units = 4096;
    model.profile = profile;
    if (!viewer) viewer = new CharacterViewer(canvas,model,{},()=>{},availability);
    viewer.show(model);
    viewer.playing = playing;
    viewer.inView = visible;
    availability(viewer.available);
  } catch { if (active === name) availability(false); }
}
for (const button of document.querySelectorAll("[data-class]"))
  button.addEventListener("click",()=>select(button.dataset.class));
get("more").onclick = () => viewer.zoom(.83);
get("less").onclick = () => viewer.zoom(1/.83);
get("reset").onclick = () => viewer.overview();
function setMotion(value) {
  playing = value;
  get("motion").textContent = playing ? "Pause idle" : "Play idle";
  if (viewer) { viewer.playing = value; viewer.request(); }
}
get("motion").onclick = () => setMotion(!playing);
matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change",e=>setMotion(!e.matches));
new IntersectionObserver(([entry])=>{
  visible = entry.isIntersecting;
  if (viewer) { viewer.inView = visible; if (visible) viewer.request(); }
}).observe(get("character-stage"));
document.addEventListener("visibilitychange",()=> { if (!document.hidden) viewer?.request(); });
setMotion(playing);
select(get("character-stage").dataset.active);
