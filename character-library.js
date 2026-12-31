"use strict";

// Only the active build travels with a link. Browser save IDs and thumbnails stay local.
function encodeCharacter(data) {
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}

function decodeCharacter(token) {
  if (!/^[A-Za-z0-9_-]{1,4096}$/.test(token)) throw new Error("Invalid build link");
  const bytes = Uint8Array.from(atob(token.replaceAll("-","+").replaceAll("_","/")), c=>c.charCodeAt(0));
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}

function validCharacter(data) {
  const own = (table, key) => typeof key === "string" && Object.hasOwn(table,key);
  if (data?.v !== 1 || typeof data.name !== "string" || data.name.length > 32 ||
      !own(profiles,data.hero) || !["Human","Dwarf","Elf"].includes(data.race) ||
      typeof data.headgear !== "boolean" || !data.look || typeof data.look !== "object") return false;
  const build = data.build;
  return Number.isInteger(build?.level) && build.level >= 1 && build.level <= buildRules.maximumLevel &&
    Array.isArray(build.assigned) && build.assigned.length === buildAttributes.length &&
    build.assigned.every(value=>Number.isInteger(value) && value >= 0) &&
    build.assigned.reduce((total,n)=>total+n,0) <= pointBudget(build.level) &&
    own(suits,build.armour) && own(weapons,build.weapon) &&
    (build.shield === "" || (!weapons[build.weapon].twoHanded && own(shields,build.shield)));
}

function characterDetails(data) {
  return data.race+" "+data.hero+" · Level\u00a0"+data.build.level;
}

class CharacterLibrary {
  constructor() {
    this.key = "seven-skies.characters.v1";
    this.dialog = get("character-library");
    this.input = get("character-name");
    this.status = get("library-status");
    this.link = get("character-link");
    this.editing = null;
    this.source = null;
    this.pending = 0;
    get("my-characters").onclick = () => this.open();
    get("close-library").onclick = () => this.dialog.close();
    this.dialog.onkeydown = event => { if (event.key === "Escape") event.stopPropagation(); };
    this.input.oninput = () => {
      this.updateTitle();
      this.status.textContent = "";
      this.link.hidden = true;
    };
    get("save-character").onclick = () => this.save(false);
    get("copy-character").onclick = () => this.save(true);
    get("share-character").onclick = () => this.share();
    get("download-character").onclick = () => this.download();
  }

  updateTitle() {
    const name = this.input.value.trim();
    get("class-name").textContent = name || active.name;
    get("armour").textContent = (name ? active.name+" · " : "") + suits[planner.build.armour].name;
    get("sheet-character").textContent = (name ? name+" · " : "")+active.race+" "+active.name;
  }

  snapshot() {
    return {v:1, name:this.input.value.trim(), hero:active.name, race:active.race,
      look:{...viewer.model.choices}, headgear:viewer.model.equipped,
      build:{...planner.build, assigned:planner.build.assigned.slice()}};
  }

  async visit(token) {
    const notice = get("character-notice");
    notice.textContent = "";
    if (token === null) {
      if (!active) select(stage.dataset.active);
      return;
    }
    if (token === this.source) return;
    notice.textContent = "Opening shared character…";
    try {
      const data = decodeCharacter(token);
      await this.restore(data,null,token);
      if (location.hash === "#classes?build="+token) notice.textContent = "";
    } catch {
      if (location.hash !== "#classes?build="+token) return;
      notice.textContent = "This character link is invalid or out of date.";
      if (!active) select(stage.dataset.active);
    }
  }

  async restore(data, id, token) {
    // Validate script names before loading anything, then check options against the race's catalogue.
    if (!validCharacter(data)) throw new Error("Unknown character");
    const ticket = ++this.pending;
    const previous = revision;
    const {hero, race, build, look} = data;
    const [,appearance] = await loadCharacterAssets(build,race);
    const controls = Object.entries(appearance.controls);
    if (Object.keys(look).length !== controls.length || !controls.every(([key,control]) =>
      typeof look[key] === "string" && Object.hasOwn(control.options,look[key]))) throw new Error("Unknown look");
    if (ticket !== this.pending || previous !== revision || (token && location.hash !== "#classes?build="+token)) return false;
    this.dialog.close();
    this.editing = id;
    this.source = token;
    this.input.value = data.name;
    edited = true;
    looks.set(race,{...look});
    planner.builds.set(hero,{...build, assigned:build.assigned.slice()});
    planner.mode = "appearance";
    planner.sheet = false;
    if (active) active.section = "Face";
    setFraming(false);
    if (!await select(hero,race)) return false;
    setGear(data.headgear);
    if (!token) {
      history.replaceState(null,"","#classes");
      get("character-notice").textContent = "";
      get("guide-workspace").scrollIntoView({behavior:"instant"});
    }
    return true;
  }

  read() {
    const saved = JSON.parse(localStorage.getItem(this.key) || "[]");
    if (!Array.isArray(saved)) throw new Error("Unavailable saves");
    return saved;
  }

  open() {
    this.status.textContent = "";
    this.link.hidden = true;
    const data = this.snapshot();
    get("draft-details").textContent = characterDetails(data);
    const preview = get("draft-portrait");
    try {
      renderPortrait(preview,data,false);
      preview.hidden = false;
    } catch {
      preview.hidden = true;
    }
    try {
      this.showList(this.read());
      get("save-character").disabled = false;
    } catch {
      this.showList([]);
      get("save-character").disabled = true;
      this.status.textContent = "Browser storage is unavailable. Copy a link to keep this build.";
    }
    this.dialog.showModal();
    this.dialog.scrollTop = 0;
  }

  save(copy) {
    const data = this.snapshot();
    const id = !copy && this.editing || crypto.getRandomValues(new Uint32Array(3)).join("-");
    try {
      const saved = this.read().filter(entry => entry?.id !== id);
      const stem = data.name || data.race+" "+data.hero;
      data.name = stem;
      let index = 2;
      while (saved.some(entry => entry?.data?.name === data.name)) {
        const suffix = " "+index++;
        data.name = stem.slice(0,this.input.maxLength-suffix.length)+suffix;
      }
      const preview = get("draft-portrait");
      const thumbnail = preview.hidden ? "" : preview.toDataURL("image/webp",.82);
      saved.unshift({id,data,thumbnail});
      localStorage.setItem(this.key,JSON.stringify(saved));
      this.input.value = data.name;
      this.editing = id;
      this.updateTitle();
      this.showList(saved);
      this.link.hidden = true;
      this.status.textContent = data.name+" saved.";
    } catch {
      this.status.textContent = "Couldn’t save here. Check browser storage or copy a link.";
    }
  }

  showList(saved) {
    const list = get("saved-characters");
    list.replaceChildren();
    const entries = saved.filter(item=>typeof item?.id === "string" && validCharacter(item.data));
    if (!entries.some(item=>item.id === this.editing)) this.editing = null;
    get("save-character").textContent = this.editing ? "Update character" : "Save character";
    get("copy-character").hidden = !this.editing;
    if (!entries.length) list.textContent = "Your first saved character will appear here.";
    for (const {id,data,thumbnail} of entries) {
      const row = document.createElement("div");
      row.className = "saved-row";
      if (id === this.editing) row.setAttribute("aria-current","true");
      const image = document.createElement("img");
      image.alt = "";
      image.src = /^data:image\/(webp|png);base64,/.test(thumbnail) ? thumbnail : "media/classes/"+data.hero+".svg";
      const info = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = data.name;
      info.append(name,characterDetails(data));
      const open = document.createElement("button");
      open.textContent = "Load";
      open.setAttribute("aria-label","Load "+data.name);
      open.onclick = async () => {
        try {
          await this.restore(data,id,null);
        } catch {
          this.status.textContent = "This character couldn’t load. Check your connection and try again.";
        }
      };
      const remove = document.createElement("button");
      const reset = () => {
        remove.textContent = "Delete";
        remove.setAttribute("aria-label","Delete "+data.name);
      };
      reset();
      remove.onblur = reset;
      remove.onclick = () => {
        if (remove.textContent === "Delete") {
          remove.textContent = "Confirm";
          remove.setAttribute("aria-label","Confirm deletion of "+data.name);
          return;
        }
        try {
          const next = this.read().filter(item=>item?.id !== id);
          localStorage.setItem(this.key,JSON.stringify(next));
          this.showList(next);
          this.status.textContent = data.name+" deleted.";
        } catch {
          this.status.textContent = "Couldn’t delete this character. Check browser storage.";
        }
      };
      row.append(image,info,open,remove);
      list.append(row);
    }
  }

  async share() {
    const base = location.protocol === "file:" ? "https://tyrannicalgames.ca/" : location.origin+location.pathname;
    const url = base+"#classes?build="+encodeCharacter(this.snapshot());
    try {
      await navigator.clipboard.writeText(url);
      this.link.hidden = true;
      this.status.textContent = "Character link copied.";
    } catch {
      this.link.hidden = false;
      this.link.value = url;
      this.link.focus();
      this.link.select();
      this.status.textContent = "Copy the selected link to share this build.";
    }
  }

  async download() {
    const button = get("download-character");
    button.disabled = true;
    this.status.textContent = "Rendering portrait…";
    try {
      await downloadPortrait(this.snapshot());
      this.status.textContent = "Portrait ready · 2048 × 2560 PNG";
    } catch {
      this.status.textContent = "Couldn’t render a portrait on this device.";
    } finally {
      button.disabled = false;
    }
  }
}
