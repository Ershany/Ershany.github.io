"use strict";

class CharacterPlanner {
  constructor(profiles) {
    this.profiles = profiles;
    this.builds = new Map();
    this.mode = "appearance";
    this.sheet = false;
    this.stats = null;
    for (const button of get("creator-modes").querySelectorAll("button"))
      button.onclick = () => this.switchMode(button.dataset.mode);
    get("gear-sheet").onclick = () => {
      this.sheet = !this.sheet;
      this.updateView();
      if (matchMedia("(max-width:830px)").matches) {
        const target = this.sheet ? get("stat-sheet") : get("character-stage");
        target.scrollIntoView({block:"start",behavior:"instant"});
      }
    };
    get("reset-gear").onclick = () => {
      const { armour, weapon, shield } = newBuild(this.profiles[this.name]);
      Object.assign(this.build,{armour,weapon,shield});
      this.onEquipmentChange();
    };
    this.makeSlots();
    this.makeSheet();
    this.makePoints();
  }

  activate(name, race) {
    if (this.name !== name) this.stats = null;
    if (!this.builds.has(name)) this.builds.set(name,newBuild(this.profiles[name]));
    this.name = name;
    this.build = this.builds.get(name);
    get("sheet-character").textContent = race+" "+name;
    this.drawGear();
    this.drawStats();
    return this.build;
  }

  switchMode(mode) {
    this.mode = mode;
    this.sheet = mode === "attributes";
    this.updateView();
    if (viewer && mode !== "attributes") {
      viewer.overview();
      if (mode === "appearance" && active.section === "Hair" && suits[this.build.armour].head !== "Collar") {
        setGear(false);
        focusFace();
      }
    }
    this.updateCaption();
    if (matchMedia("(max-width:830px)").matches)
      stage.scrollIntoView({block:"start",behavior:"instant"});
  }

  updateView() {
    stage.dataset.mode = this.mode;
    pressed("creator-modes","mode",this.mode);
    for (const id of ["appearance","equipment","attribute"]) {
      get(id+"-pane").hidden = (id === "attribute" ? "attributes" : id) !== this.mode;
    }
    this.showSheet(this.sheet);
  }

  showSheet(visible) {
    stage.classList.toggle("show-sheet",visible);
    get("stat-sheet").hidden = !visible;
    get("gear-sheet").setAttribute("aria-pressed",String(visible));
    get("gear-sheet").textContent = visible ? "View character" : "Detailed stats";
  }

  updateCaption() {
    const profile = this.profiles[this.name];
    const stock = this.build.weapon === profile.weapon && this.build.shield === (profile.shield || "");
    get("class-desc").textContent = stock && this.mode === "appearance" ? profile.description :
      suits[this.build.armour].name + " armour · Level " + this.build.level;
  }

  makeSlots() {
    const slots = [
      ["armour","Armour set",suits],["weapon","Main hand",weapons],["shield","Off hand",shields]
    ];
    for (const [key,label,items] of slots) {
      const row = document.createElement("div");
      row.className = "gear-row";
      row.innerHTML = '<img alt=""><div><label></label><div class="gear-picker"><button><svg class="ico" aria-hidden="true"><use href="#chev"/></svg></button><select></select><button><svg class="ico" aria-hidden="true"><use href="#chev"/></svg></button></div><small></small></div>';
      const box = row.querySelector("select");
      box.id = "gear-"+key;
      row.querySelector("label").htmlFor = box.id;
      row.querySelector("label").textContent = label;
      if (key === "shield") box.add(new Option("No shield",""));
      let group;
      for (const [id, item] of Object.entries(items)) {
        if (item.group && group?.label !== item.group) {
          group = document.createElement("optgroup");
          group.label = item.group;
          box.append(group);
        }
        (group || box).append(new Option(item.name,id));
      }
      box.onchange = () => {
        this.build[key] = box.value;
        if (weapons[this.build.weapon].twoHanded) this.build.shield = "";
        this.onEquipmentChange();
      };
      row.querySelectorAll("button").forEach((button,i) => {
        button.setAttribute("aria-label",(i ? "Next " : "Previous ")+label.toLowerCase());
        button.onclick = () => {
          box.selectedIndex = (box.selectedIndex + (i ? 1 : -1) + box.length) % box.length;
          box.onchange();
        };
      });
      get("gear-slots").append(row);
    }
  }

  drawGear() {
    for (const key of ["armour","weapon","shield"]) {
      const id = this.build[key];
      const box = get("gear-"+key), row = box.closest(".gear-row");
      const image = row.querySelector("img");
      const blocked = key === "shield" && weapons[this.build.weapon].twoHanded;
      box.value = id;
      box.disabled = blocked;
      row.classList.toggle("occupied",blocked);
      for (const button of row.querySelectorAll("button")) button.disabled = blocked;
      image.src = "media/gear/"+(id ? id+".png" : "Fortitude.svg");
      image.classList.toggle("empty",!id);
      const summary = row.querySelector("small");
      if (!id) {
        summary.textContent = blocked ? "Both hands in use" : "Choose a shield to block";
        continue;
      }
      const item = suits[id] || weapons[id] || shields[id];
      const parts = [];
      if (item.damage) parts.push(item.damage+" damage");
      if (item.armour) parts.push(item.armour+" armour");
      if (item.blockValue) parts.push(item.blockValue+" block");
      for (const [index,attr] of buildAttributes.entries()) {
        if (item[attr]) parts.push("+"+item[attr]+" "+["Agi","Str","Fort","Magic"][index]);
      }
      if (item.posturePercent) parts.push("+"+item.posturePercent+"% posture");
      if (item.crit) parts.push("+"+item.crit+"% crit damage");
      parts.push(item.weightGrams/1000+" kg");
      summary.textContent = parts.join(" · ");
    }
  }

  makeSheet() {
    for (const [title,icon,rows] of statGroups) {
      const group = document.createElement("div");
      group.className = "sheet-group";
      const heading = document.createElement("h4");
      heading.innerHTML = '<img src="media/gear/'+icon+'.svg" alt="">'+title;
      const list = document.createElement("dl");
      for (const [id,label,unit] of rows) {
        const term = document.createElement("dt"), number = document.createElement("dd");
        term.textContent = label;
        number.dataset.stat = id;
        number.dataset.unit = unit || "";
        list.append(term,number);
      }
      group.append(heading,list);
      get("stat-groups").append(group);
    }
  }

  makePoints() {
    for (const field of [get("build-level"),get("level-number")]) {
      field.max = buildRules.maximumLevel;
      field.addEventListener(field.type === "range" ? "input" : "change", () => {
        this.build.level = this.integer(field, this.build.level, 1, buildRules.maximumLevel);
        if (pointBudget(this.build.level) < this.spent()) {
          this.build.assigned = distributePoints(this.build.assigned,pointBudget(this.build.level));
        }
        this.drawStats();
      });
    }
    this.rows = buildAttributes.map((key,index) => {
      const name = key[0].toUpperCase()+key.slice(1);
      const row = document.createElement("div");
      row.className = "point-row";
      row.innerHTML = '<label><img alt="">'+name+'</label><span></span><div><button>−</button><input type="number" inputmode="numeric" min="0"><button>+</button></div><strong></strong>';
      row.querySelector("img").src = "media/gear/"+name+".svg";
      const field = row.querySelector("input");
      field.id = "points-"+key;
      row.querySelector("label").htmlFor = field.id;
      field.onchange = () => {
        const current = this.build.assigned[index];
        this.build.assigned[index] = this.integer(field,current,0,current+this.stats.remaining);
        this.drawStats();
      };
      const [minus,plus] = row.querySelectorAll("button");
      for (const button of [minus,plus]) {
        const step = button === plus ? 1 : -1;
        button.setAttribute("aria-label",(step === 1 ? "Increase " : "Decrease ")+name);
        button.onclick = () => {
          field.value = this.build.assigned[index]+step;
          field.onchange();
        };
      }
      get("point-rows").append(row);
      return {field,minus,plus,gear:row.querySelector("span"),total:row.querySelector("strong")};
    });
    get("clear-points").onclick = () => {
      this.build.assigned.fill(0);
      this.drawStats();
    };
    get("suggest-points").onclick = () => {
      this.build.assigned = distributePoints(this.profiles[this.name].weights,pointBudget(this.build.level));
      this.drawStats();
    };
  }

  spent() {
    return this.build.assigned.reduce((sum,value) => sum+value,0);
  }

  integer(field, old, low, high) {
    return Number.isFinite(field.valueAsNumber) ? Math.min(high, Math.max(low, Math.round(field.valueAsNumber))) : old;
  }

  drawStats() {
    this.updateCaption();
    const previous = this.stats, next = buildStats(this.build);
    this.stats = next;
    get("build-level").value = get("level-number").value = this.build.level;
    get("points-left").textContent = next.remaining+" of "+pointBudget(this.build.level)+" left";
    get("clear-points").disabled = !this.spent();
    get("suggest-points").textContent = this.name+" preset";
    this.rows.forEach(({field,minus,plus,gear,total},i) => {
      const n = this.build.assigned[i];
      field.value = n;
      field.max = n + next.remaining;
      minus.disabled = n === 0;
      plus.disabled = next.remaining === 0;
      gear.textContent = next.bonus[i] ? "+"+next.bonus[i] : "0";
      total.textContent = next.totals[i];
    });
    for (const output of stage.querySelectorAll("[data-stat]")) {
      const key = output.dataset.stat;
      output.textContent = statText(key,next[key],output.dataset.unit);
      if (!previous || previous[key] === next[key] || motionPreference.matches) continue;
      const gain = (next[key] > previous[key]) !== ["interval","taken","weight","mass"].includes(key);
      output.animate([{color:gain ? "#97f7bc" : "#ffa689",backgroundColor:gain ? "#24563f" : "#69362e",offset:0},
        {color:"inherit",backgroundColor:"transparent",offset:1}],{duration:900});
    }
    const feedback = get("point-feedback");
    feedback.replaceChildren();
    for (const [, ,rows] of statGroups) {
      for (const [id,label,unit] of rows) {
        if (!previous || next[id] === previous[id] || feedback.children.length >= 4) continue;
        const change = document.createElement("div");
        const delta = document.createElement("span");
        change.textContent = label;
        delta.textContent = statText(id,previous[id],unit)+" → "+statText(id,next[id],unit);
        change.append(delta);
        feedback.append(change);
      }
    }
    if (!feedback.children.length) feedback.textContent = "Assign points to preview your stats. Type a number to spend several at once.";
  }
}
