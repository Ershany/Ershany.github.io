"use strict";

window.ClassModels = {};
const profiles = {
  Warrior: { race: "Dwarf", suit: "RoyalGuard", weapon: "RoyalGuardSword", shield: "RoyalGuardShield", weights: [1,5,4,0],
    description: "Meet danger at close quarters. Catch a blow on your shield, then step in with steel." },
  Ranger: { race: "Elf", suit: "Rogue", weapon: "MooncrestWarbow", weights: [6,3,1,0],
    description: "Read the terrain and keep your distance. Find a clear shot with a bow or a carbine." },
  Wizard: { race: "Human", suit: "Stormweaver", weapon: "StormweaverSpire", weights: [1,0,2,7],
    description: "Shape the fight with mana. Draw enemies together and call lightning down on them." }
};

class CharacterViewer extends VoxelViewer {
  get height() {
    // Frame the spire as well as its bearer on each race's grip.
    if (this.model.group === "Staff") return this.model.race === "Dwarf" ? 2.36 : 2.72;
    if (this.model.group === "Two-handed") return this.model.head[1]+.72;
    return this.model.head[1] + .4;
  }

  overviewPose() {
    const { group } = this.model;
    const yaw = { "Staff": .38, "Bow": -.48, "Two-handed": -.71, "Firearm": -.8 }[group] ?? -.67;
    const depth = { "Staff": 0, "Bow": 0, "Two-handed": .55, "Firearm": .43 }[group] ?? .35;
    return [yaw, .075, 0, this.height / 2, depth, 1];
  }

  halfHeight(aspect) {
    const half = this.height / 2 + (this.model.race === "Dwarf" ? .22 : .17);
    return half * Math.max(1,.74*aspect);
  }

  frameFace() {
    const { head, race, group } = this.model;
    const radius = race === "Dwarf" ? .39 : .345;
    this.goal = [group === "Bow" ? -.17 : 0, .045, 0, head[1]+.155, .04, radius/this.halfHeight(1)];
    this.request();
  }

  overview() {
    setFraming(false);
    super.overview();
  }

  uploadMeshes() {
    const gl = this.gl;
    for (const mesh of Object.values(this.meshes || {})) gl.deleteBuffer(mesh.buffer);
    this.meshes = {};
    this.refreshAppearance({skin: true});
    for (const name of this.model.held) {
      const item = window.ClassModels[name];
      this.upload(name,voxelVertices(item.geometry,4096,item.palette));
    }
  }

  refreshAppearance({shape = true, skin = false} = {}) {
    const { choices, equipped, geometry } = this.model;
    const palette = characterPalette(this.model, choices);
    if (skin) {
      for (const [name, mesh] of Object.entries(geometry)) {
        if (!this.meshes[name] || this.model.skinParts.includes(name))
          this.upload(name, voxelVertices(mesh,4096,palette));
      }
    }
    if (shape) this.head = characterHead(this.model, choices, equipped);
    this.upload("Head", characterHeadVertices(this.head, palette));
    this.request();
  }

  show(model) {
    this.model = model;
    if (this.available) this.uploadMeshes();
    this.goal = this.overviewPose();
    if (closeUp) this.frameFace();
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
    const { poses, hz, joints, held } = this.model;
    const frame = (this.playTime || 0) * hz % (poses.length-1);
    const first = poses[Math.floor(frame)], next = poses[Math.floor(frame)+1], blend = frame % 1;
    let offset = 0;
    for (const name of joints) {
      // Keep the bowstring and staff out of the face during close inspection.
      if ((this.capturing ? this.capturing === "face" : closeUp) && held.includes(name)) {
        offset += 7;
        continue;
      }
      const lerp = i => first[offset+i]*(1-blend) + next[offset+i]*blend;
      const q = [lerp(3),lerp(4),lerp(5),lerp(6)];
      const length = Math.hypot(...q);
      drawMesh(name,[lerp(0),lerp(1),lerp(2)],1,q.map(v=>v/length));
      offset += 7;
    }
  }
}

const get = id => document.getElementById(id);
const canvas = get("figure"), poster = get("portrait"), stage = get("character-stage");
const editor = stage.querySelector(".look-editor"), tools = stage.querySelector(".figure-tools");
const fields = get("look-fields"), gear = get("headgear");
const looks = new Map();
const planner = new CharacterPlanner(profiles);
const characterLibrary = new CharacterLibrary();
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
let active, viewer, visible = true, playing = !motionPreference.matches;
let edited = false, closeUp = false, revision = 0;

function availability(ok) {
  get("my-characters").disabled = !ok || fields.inert;
  canvas.hidden = !ok;
  poster.hidden = ok;
  tools.hidden = gear.hidden = editor.hidden = !ok;
  get("retry-look").hidden = ok;
  stage.classList.toggle("has-model",ok);
  if (!ok) planner.showSheet(false);
}

function setLoading(loading) {
  get("my-characters").disabled = loading || !viewer?.available || canvas.hidden;
  stage.setAttribute("aria-busy", String(loading));
  fields.inert = loading;
  get("gear-slots").inert = loading;
  get("reset-gear").disabled = loading;
  get("look-sections").inert = loading;
  for (const button of [gear, get("shuffle-look"), get("reset-look")]) button.disabled = loading;
}

function pressed(group, key, value) {
  for (const button of get(group).querySelectorAll("button"))
    button.setAttribute("aria-pressed", String(button.dataset[key] === value));
}

async function loadCharacterData(name, directory = "classes") {
  if (!window.ClassModels[name]) await loadGuideScript("media/"+directory+"/"+name+".js");
  return window.ClassModels[name];
}

function itemRig(item, race) {
  const rig = window.ClassModels[item].rigs[race];
  if (rig.poses) return rig;
  const bytes = Uint8Array.from(atob(rig.frames), c => c.charCodeAt(0));
  const data = new DataView(bytes.buffer);
  const stride = rig.joints.length * 7;
  rig.poses = [];
  for (let start = 0; start < bytes.length; start += stride * 2) {
    const row = new Float32Array(stride);
    for (let i = 0; i < stride; i++) row[i] = data.getInt16(start + i*2, true) / 8192;
    rig.poses.push(row);
  }
  delete rig.frames;
  return rig;
}

// One independently loaded arm animation per item keeps all armour sets interchangeable.
function equippedRig(build, race) {
  const main = itemRig(build.weapon, race);
  const held = [build.weapon];
  if (!build.shield) return { ...main, held, hz: 8 };
  const off = itemRig(build.shield, race);
  const joints = main.joints.concat(build.shield);
  const targets = off.joints.map(name => joints.indexOf(name)*7);
  const poses = main.poses.map((frame, i) => {
    const combined = new Float32Array(joints.length*7);
    combined.set(frame);
    const overlay = off.poses[i];
    for (let j = 0; j < targets.length; j++)
      for (let k = 0; k < 7; k++) combined[targets[j]+k] = overlay[j*7+k];
    return combined;
  });
  return { joints, poses, held: held.concat(build.shield), hz: 8 };
}

function loadCharacterAssets(build, race) {
  const suit = suits[build.armour];
  return Promise.all([
    loadCharacterData(suit.prefix + (suit.default === race ? "" : race)),
    loadCharacterData(race),
    loadCharacterData(build.weapon, "gear"),
    build.shield && loadCharacterData(build.shield, "gear")
  ]);
}

async function select(name, race = edited ? active?.race : profiles[name].race, preserveGear = false) {
  const request = ++revision;
  const profile = profiles[name];
  const build = planner.activate(name,race);
  const suit = suits[build.armour];
  const key = name === active?.name ? active.section : "Face";
  active = {name, race, section: key};
  stage.dataset.active = name;
  pressed("class-roster","class",name);
  pressed("race-options","race",race);
  characterLibrary.updateTitle();
  get("class-crest").src = "media/classes/"+name+".svg";
  get("arms").textContent = weapons[build.weapon].name + (build.shield ? " & " + shields[build.shield].name : "");
  poster.src = "media/classes/"+name+".png";
  poster.alt = profile.race+" "+name+" wearing "+suits[profile.suit].name+" armour";
  const status = get("figure-status");
  status.textContent = "Loading character…";
  status.hidden = false;
  get("retry-look").hidden = true;
  setLoading(true);
  try {
    const [body, appearance] = await loadCharacterAssets(build,race);
    if (request !== revision) return;
    if (!looks.has(race)) {
      looks.set(race, Object.fromEntries(Object.entries(appearance.controls).map(([id,control])=>[id,control.initial])));
    }
    const keepHeadgear = preserveGear && viewer?.model.suit === suit;
    const defaultGear = !(suit.head !== "Collar" && key === "Hair" && planner.mode === "appearance");
    const model = { ...body, ...equippedRig(build,race), appearance, profile, suit, group: weapons[build.weapon].group,
      choices: looks.get(race), equipped: keepHeadgear ? viewer.model.equipped : defaultGear };
    if (!viewer) {
      viewer = new CharacterViewer(canvas,model,{},()=>{},availability);
      viewer.playTime = 0;
    } else viewer.show(model);
    viewer.playing = playing;
    viewer.inView = visible;
    setGear(model.equipped);
    renderFields(key);
    availability(viewer.available);
    planner.updateView();
    status.hidden = true;
    return viewer.available;
  } catch (error) {
    if (request !== revision) return;
    availability(false);
    status.textContent = !canvas.getContext("webgl") ? "3D customization needs WebGL." : "Couldn’t load this character.";
    console.warn("Character preview unavailable",error);
  } finally {
    if (request === revision) setLoading(false);
  }
}

function setFraming(face) {
  closeUp = face;
  get("frame-face").setAttribute("aria-pressed",String(face));
  get("frame-face").querySelector("span").textContent = face ? "Body" : "Face";
  stage.classList.toggle("portrait-view",face);
}

function focusFace() {
  setFraming(true);
  viewer.frameFace();
}

function setGear(equipped) {
  const label = suits[planner.build.armour].head;
  gear.querySelector("span").textContent = label;
  gear.setAttribute("aria-pressed", String(equipped));
  gear.title = (equipped ? "Hide " : "Show ") + label.toLowerCase();
  if (viewer.model.equipped === equipped) return;
  viewer.model.equipped = equipped;
  viewer.refreshAppearance();
}

function selector(id, control) {
  const row = document.createElement("div");
  row.className = "feature-row";
  row.innerHTML = '<label></label><div class="feature-select"><button><svg class="ico" aria-hidden="true"><use href="#chev"/></svg></button><select></select><button><svg class="ico" aria-hidden="true"><use href="#chev"/></svg></button></div>';
  const selectBox = row.querySelector("select"), label = row.querySelector("label");
  label.textContent = control.name;
  label.htmlFor = selectBox.id = "edit-"+id;
  for (const [value,option] of Object.entries(control.options)) selectBox.add(new Option(option.name, value));
  selectBox.value = viewer.model.choices[id];
  const change = () => {
    changeLook(id, selectBox.value);
    const colour = fields.querySelector("#edit-"+id+"-colour");
    if (colour) colour.hidden = selectBox.value === "none";
  };
  selectBox.onchange = change;
  row.querySelectorAll("button").forEach((button,index) => {
    button.setAttribute("aria-label",(index ? "Next " : "Previous ")+control.name.toLowerCase());
    button.onclick = () => {
      const n = selectBox.length;
      selectBox.selectedIndex = (selectBox.selectedIndex + n + (index ? 1 : -1)) % n;
      change();
    };
  });
  return row;
}

function colourPicker(id, control) {
  const group = document.createElement("div");
  group.id = "edit-"+id;
  group.className = "tone-picker";
  group.setAttribute("role","group");
  group.setAttribute("aria-label",control.name);
  const title = document.createElement("div");
  title.textContent = control.name;
  const current = document.createElement("span");
  title.append(current);
  const swatches = document.createElement("div");
  swatches.className = "tone-options";
  const options = Object.entries(control.options);
  swatches.style.setProperty("--columns",options.length === 18 ? 9 : 8);
  function highlight(value) {
    current.textContent = control.options[value].name;
    for (const button of swatches.children) button.setAttribute("aria-pressed",String(button.value === value));
  }
  for (const [value,option] of options) {
    const button = document.createElement("button");
    button.title = option.name;
    button.setAttribute("aria-label",option.name);
    button.value = value;
    button.style.setProperty("--tone","rgb("+option.colour.join(",")+")");
    button.onclick = () => {
      highlight(value);
      changeLook(id, value);
    };
    swatches.append(button);
  }
  highlight(viewer.model.choices[id]);
  group.hidden = viewer.model.choices[id.replace("-colour","")] === "none";
  group.append(title,swatches);
  return group;
}

function renderFields(section) {
  active.section = section;
  pressed("look-sections","look",section);
  const { controls } = viewer.model.appearance;
  const detail = controls.tattoo ? "tattoo" : "facial-hair";
  const ids = {
    Face: ["face-shape","nose","mouth","skin-colour"],
    Hair: ["hair","eyebrows","hair-colour"],
    Eyes: ["eyes","eye-colour","pupil","pupil-colour"],
    Details: ["ears",detail,detail+"-colour"]
  };
  fields.replaceChildren(...ids[section].map(id => {
    const build = id.endsWith("-colour") ? colourPicker : selector;
    return build(id,controls[id]);
  }));
}

function changeLook(id, value) {
  const { choices, appearance } = viewer.model;
  choices[id] = value;
  edited = true;
  const option = appearance.controls[id].options[value];
  viewer.refreshAppearance({shape: !option.colour, skin: id === "skin-colour"});
  get("look-change").textContent = appearance.controls[id].name+" · "+option.name;
  if (!closeUp) focusFace();
}

function shuffleLook() {
  const { choices, appearance } = viewer.model;
  for (const [id, control] of Object.entries(appearance.controls)) {
    const values = Object.keys(control.options);
    choices[id] = values[Math.floor(Math.random()*values.length)];
  }
  edited = true;
  viewer.refreshAppearance({skin: true});
  renderFields(active.section);
  get("look-change").textContent = "New "+active.race+" appearance";
  if (!closeUp) focusFace();
}

function setMotion(value) {
  playing = value;
  const button = get("motion");
  button.title = playing ? "Pause idle" : "Play idle";
  button.setAttribute("aria-label",button.title);
  button.querySelector("use").setAttribute("href",playing ? "#stand-still" : "#play-idle");
  if (viewer) { viewer.playing = value; viewer.request(); }
}

for (const button of get("class-roster").querySelectorAll("button")) {
  button.onclick = () => {
    setFraming(false);
    select(button.dataset.class);
  };
}
for (const button of get("race-options").querySelectorAll("button")) {
  button.onclick = () => {
    if (button.dataset.race === active.race) return;
    edited = true;
    select(active.name,button.dataset.race);
  };
}
for (const button of get("look-sections").querySelectorAll("button")) {
  button.onclick = () => {
    renderFields(button.dataset.look);
    if (active.section === "Hair" && suits[planner.build.armour].head !== "Collar") setGear(false);
    focusFace();
  };
}
get("shuffle-look").onclick = shuffleLook;
planner.onEquipmentChange = () => {
  setFraming(false);
  select(active.name,active.race,true);
};
get("reset-look").onclick = () => {
  edited = false;
  looks.clear();
  active.section = "Face";
  setFraming(false);
  select(active.name);
};
get("retry-look").onclick = () => select(active.name,active.race);
gear.onclick = () => setGear(!viewer.model.equipped);
get("frame-face").onclick = () => closeUp ? viewer.overview() : focusFace();
get("more").onclick = () => viewer.zoom(.83);
get("less").onclick = () => viewer.zoom(1/.83);
get("reset").onclick = () => viewer.overview();
get("motion").onclick = () => setMotion(!playing);
motionPreference.addEventListener("change",e=>setMotion(!e.matches));
new IntersectionObserver(([entry])=>{
  visible = entry.isIntersecting;
  if (viewer) { viewer.inView = visible; if (visible) viewer.request(); }
}).observe(canvas);
document.addEventListener("visibilitychange",()=> { if (!document.hidden) viewer?.request(); });
setMotion(playing);
