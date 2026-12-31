"use strict";

(() => {
  const { parts, slots, base, paint, mounts } = window.ExplorerShip;
  const element = id => document.getElementById(id);
  const labels = { colours: "Colours", balloon: "Balloon", armour: "Armour", core: "Core",
    port: "Port gun", starboard: "Starboard", stern: "Propeller", rudder: "Rudder" };
  const stock = Object.fromEntries(Object.entries(slots).map(([key, values]) => [key, values.find(v => !parts[v].id)]));
  const original = { ...stock, hull: "Explorer", timber: 0, metal: 0, banner: 0, pattern: 0, name: "Explorer" };
  const designs = {
    Explorer: original,
    Interceptor: { ...original, name: "Kestrel", port: "Culverin", starboard: "Repeater", rudder: "rudder1",
      core: "core2", balloon: "balloon1", timber: 3, metal: 1, banner: 3, pattern: 2 },
    Ironclad: { ...original, name: "Tempest", port: "Carronade", starboard: "Carronade", stern: "Dockhand",
      armour: "armour2", balloon: "balloon2", rudder: "rudder2", core: "core1", timber: 4, banner: 1, pattern: 1 }
  };
  const loadout = {};
  let active = "colours", renderer, editing = null, selection = 0;
  const pins = {};
  const canvas = element("ship-canvas");
  const shipName = element("ship-name");
  const number = value => Number(value.toFixed(2)).toString();

  // Match AirshipPerformance at full durability, including the quarter-speed overload limit.
  function performance(build) {
    const {armour, balloon, rudder, core, stern} = Object.fromEntries(
      Object.keys(slots).map(slot => [slot, parts[build[slot]].stats]));
    const large = build.hull === "Wayfarer";
    const extraGear = parts[build.port].mass + parts[build.starboard].mass + parts[build.stern].mass;
    const hullMass = base.hullMass + (large ? 850 + extraGear : 0);
    const mass = Object.keys(slots).reduce((sum, key) => sum + parts[build[key]].mass, hullMass);
    const lift = base.balloonLift * (large ? 1.55 : 1) * balloon.lift;
    const response = Math.sqrt(base.ratedMass / mass);
    const throttle = mass > lift ? .25 : 1;
    const power = large ? 1.35 : 1;
    const hullDamage = armour.protection / (large ? 2 : 1);
    return { mass, lift, spare: lift - mass, hullDamage, endurance: Math.round(base.hull / hullDamage),
      speed: base.speed * stern.cruiseMultiplier * balloon.cruise * response * throttle,
      climb: base.climbSpeed * balloon.climb * response * throttle, turn: base.turnSpeed * rudder.turn * response,
      acceleration: base.acceleration * stern.thrustMultiplier * base.ratedMass * power / mass,
      capacity: base.capacity * core.capacity, recharge: base.regeneration * core.recharge,
      draw: armour.consumption * stern.consumption * power * 100 };
  }
  const standards = { Explorer: performance(original), Wayfarer: performance({ ...original, hull: "Wayfarer" }) };
  function announce(text) { element("announcement").textContent = text; }

  function readout(metrics) {
    const set = (id, value, unit) => {
      const field = element("ship-" + id);
      field.textContent = number(value) + unit;
      const standard = standards[loadout.hull][id === "lift" ? "spare" : id];
      field.title = "Stock " + loadout.hull + " · " + number(standard) + unit;
      field.classList.toggle("better", value > standard + .005);
      field.classList.toggle("lower", value < standard - .005);
    };
    set("speed", metrics.speed, " m/s");
    set("turn", metrics.turn, "°/s");
    set("climb", metrics.climb, " m/s");
    set("lift", metrics.spare, " kg");
    element("ship-endurance").textContent = "≈ " + metrics.endurance + " damage";
    element("ship-mass").textContent = number(metrics.mass) + " / " + number(metrics.lift) + " kg";
    element("ship-load").style.width = Math.min(100, 100 * metrics.mass / metrics.lift) + "%";
    element("ship-energy").textContent = number(metrics.capacity) + "  ·  " + number(metrics.recharge) + "/s  ·  " + number(metrics.draw) + "% draw";
    const overloaded = metrics.spare < 0;
    element("shipwright").classList.toggle("overloaded", overloaded);
    const warning = element("ship-warning");
    warning.hidden = !overloaded;
    warning.textContent = overloaded ? "Overloaded by " + number(-metrics.spare) + " kg. Fit a larger balloon or lighter gear." : "";
  }

  function comparison(metrics) {
    const selected = parts[loadout[active]];
    const stockPart = parts[stock[active]];
    element("part-copy").textContent = selected.description;
    const specs = element("specs");
    const baseline = standards[loadout.hull];
    specs.setAttribute("aria-label", "Fitted equipment compared with the stock " + loadout.hull);
    specs.replaceChildren();
    function row(group, label, a, b, head = false) {
      const tr = group.insertRow();
      [label,a,b].forEach((value,i) => {
        const cell = document.createElement(head || i === 0 ? "th" : "td");
        if (cell.tagName === "TH") cell.scope = head ? "col" : "row";
        cell.textContent = value;
        tr.append(cell);
      });
    }
    row(specs.createTHead(), "Performance", "Fitted", "Stock", true);
    const body = specs.createTBody();
    const stat = (label, key, unit = "", factor = 1) =>
      row(body, label, number(selected.stats[key]*factor) + unit, number(stockPart.stats[key]*factor) + unit);
    const total = (label, key, unit = "") =>
      row(body, label, number(metrics[key]) + unit, number(baseline[key]) + unit);
    switch (active) {
      case "port": case "starboard":
        stat("Ship damage", "shipDamage");
        stat("Crew damage", "characterDamage");
        stat("Block damage", "blockDamage");
        stat("Blast radius", "blastRadius", " m");
        stat("Shot speed", "muzzleSpeed", " m/s");
        stat("Reload", "reloadSeconds", " s");
        break;
      case "stern":
        stat("Thrust", "thrustMultiplier", "×");
        total("Acceleration", "acceleration", " m/s²");
        total("Cruise", "speed", " m/s");
        total("Power draw", "draw", "%");
        break;
      case "armour":
        row(body, "Hull damage taken", number(metrics.hullDamage * 100) + "%", number(baseline.hullDamage * 100) + "%");
        total("Hull endurance", "endurance");
        total("Power draw", "draw", "%");
        break;
      case "balloon":
        stat("Balloon damage taken", "protection", "%", 100);
        total("Lift capacity", "lift", " kg");
        total("Climb", "climb", " m/s");
        total("Cruise", "speed", " m/s");
        break;
      case "rudder":
        stat("Rudder damage taken", "protection", "%", 100);
        total("Turn rate", "turn", "°/s");
        break;
      case "core":
        total("Capacity", "capacity");
        total("Recharge", "recharge", "/s");
        total("Power draw", "draw", "%");
        break;
    }
    total("Ship mass", "mass", " kg");
  }

  function button(label, action) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.addEventListener("click", action);
    return node;
  }
  function updateBuild() {
    for (const node of element("hull-picker").children) {
      node.setAttribute("aria-pressed", String(node.dataset.hull === loadout.hull));
    }
    for (const node of element("ship-builds").children) {
      const match = Object.entries(designs[node.dataset.build]).every(([key,val]) => key === "name" || key === "hull" || loadout[key] === val);
      node.setAttribute("aria-pressed", String(match));
    }
  }
  function update() {
    updateBuild();
    const metrics = performance(loadout);
    readout(metrics);
    for (const node of element("ship-paint").querySelectorAll("button")) {
      node.setAttribute("aria-pressed", String(loadout[node.dataset.finish] === Number(node.dataset.index)));
    }
    for (const node of element("choices").children) {
      node.setAttribute("aria-pressed", String(node.dataset.part === loadout[active]));
    }
    if (active !== "colours") comparison(metrics);
    if (renderer?.available) {
      renderer.repaint();
      renderer.request();
    }
  }

  function inspect(mount) {
    active = mount;
    for (const node of element("mounts").children) node.setAttribute("aria-pressed", String(node.dataset.mount === mount));
    const colourView = mount === "colours";
    element("ship-paint").hidden = !colourView;
    element("ship-parts").hidden = colourView;
    const choices = element("choices");
    choices.replaceChildren();
    if (!colourView) {
      const paired = { port: "Port guns", starboard: "Starboard guns", stern: "Propellers" };
      const label = mount === "starboard" ? "Starboard gun" : labels[mount];
      element("slot-label").textContent = loadout.hull === "Wayfarer" && paired[mount] ? paired[mount] + " · Matched pair" : label;
      for (const key of slots[mount]) {
        const part = parts[key];
        const choice = button("", () => {
          loadout[mount] = key;
          update();
          renderer?.focus(mount);
          announce(part.name + " fitted. " + element("ship-lift").textContent + " spare lift.");
        });
        choice.className = "part-option";
        choice.dataset.part = key;
        if (part.icon) {
          const icon = new Image();
          icon.src = "media/shipwright/" + part.icon + ".png";
          icon.alt = "";
          choice.append(icon);
        }
        const name = document.createElement("span");
        name.textContent = part.name;
        choice.append(name);
        choices.append(choice);
      }
    }
    update();
    renderer?.focus(mount);
  }

  function preset(name) {
    selection++;
    element("hull-status").hidden = true;
    editing = null;
    Object.assign(loadout, designs[name], { hull: loadout.hull || "Explorer" });
    if (name === "Explorer") loadout.name = loadout.hull;
    shipName.value = loadout.name;
    namePreview();
    inspect("colours");
    announce(name + " design selected. " + element("ship-speed").textContent + " cruise.");
  }
  for (const node of element("ship-builds").children) node.addEventListener("click", () => preset(node.dataset.build));
  // Hull changes retain the draft. A slower mesh download must never replace a newer choice.
  async function selectHull(hull, saved) {
    const request = ++selection;
    const status = element("hull-status");
    status.hidden = true;
    if (hull === "Wayfarer" && !window.ExplorerShip.geometry.Wayfarer) {
      status.textContent = "Loading Wayfarer…";
      status.hidden = false;
      try {
        await loadGuideScript("media/shipwright/wayfarer.js");
      } catch {
        if (request === selection) status.textContent = "Wayfarer couldn’t load. Select it to retry.";
        return;
      }
      if (request !== selection) return;
      status.hidden = true;
    }
    if (saved) {
      editing = saved.id;
      Object.assign(loadout, saved.build);
    } else {
      if (loadout.name === loadout.hull) loadout.name = hull;
      loadout.hull = hull;
    }
    shipName.value = loadout.name;
    namePreview();
    inspect(saved ? "colours" : active);
    if (!renderer?.available) availability(false);
    announce(hull + " selected. " + element("ship-lift").textContent + " spare lift.");
  }
  for (const node of element("hull-picker").children) node.addEventListener("click", () => selectHull(node.dataset.hull));
  function namePreview() {
    canvas.setAttribute("aria-label", "3D preview of " + (loadout.name || "your skyship") + ". Arrow keys orbit. Plus and minus zoom. Home resets the view.");
  }
  shipName.addEventListener("input", () => {
    loadout.name = shipName.value.trim();
    namePreview();
  });
  shipName.addEventListener("change", () => {
    if (!loadout.name) shipName.value = loadout.name = loadout.hull;
    namePreview();
  });

  for (const [mount, label] of Object.entries(labels)) {
    const choose = () => inspect(mount);
    const tab = button(label, choose);
    tab.dataset.mount = mount;
    element("mounts").append(tab);
    if (mount === "colours") continue;
    const pin = button("+", choose);
    pin.className = "pin";
    pin.dataset.pin = mount;
    pin.title = "Inspect " + label.toLowerCase();
    pin.setAttribute("aria-label", pin.title);
    pin.hidden = true;
    pins[mount] = pin;
    element("pins").append(pin);
  }

  const finishes = [
    ["timber","Timber",["Oak","Walnut","Redwood","Ash","Ebony"]],
    ["metal","Metal",["Brass","Copper","Silver","Steel","Verdigris"]],
    ["banner","Pennant",["Crimson","Ocean","Jade","Violet","Amber","Midnight"]],
    ["pattern","Balloon pattern",["Plain","Diamond","Chevrons","Nightfall"]]
  ];
  for (const [key, title, options] of finishes) {
    const group = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.textContent = title;
    group.append(legend);
    const row = document.createElement("div");
    row.className = key === "pattern" ? "silk-options" : "paint-options";
    options.forEach((name, index) => {
      const swatch = button(key === "pattern" ? name : "", () => {
        loadout[key] = index;
        update();
        announce(name + " " + title.toLowerCase() + " selected.");
      });
      swatch.title = name;
      swatch.setAttribute("aria-label", name + " " + title.toLowerCase());
      swatch.dataset.finish = key;
      swatch.dataset.index = index;
      if (key !== "pattern") swatch.style.setProperty("--paint", "rgb("+paint[key][index].join(",")+")");
      row.append(swatch);
    });
    group.append(row);
    element("ship-paint").append(group);
  }

  // Only the browser owns these blueprints. The name can change without changing the saved slot.
  const fleet = element("fleet");
  const fleetKey = "seven-skies.shipwright.v1";
  const notice = element("fleet-status");
  const current = element("update-ship");
  const save = element("save-ship");
  const list = element("saved-ships");
  let ships = [];

  function validDesign(entry) {
    const build = entry?.build;
    return typeof entry?.id === "string" && typeof build?.name === "string" &&
      Object.keys(mounts).includes(build.hull) &&
      Object.entries(slots).every(([key, options]) => options.includes(build[key])) &&
      finishes.every(([key, , options]) => Number.isInteger(build[key]) && !!options[build[key]]);
  }

  function showFleet() {
    const selected = ships.find(entry => entry.id === editing);
    current.hidden = !selected;
    current.disabled = selected && Object.keys(original).every(key => selected.build[key] === loadout[key]);
    save.textContent = selected ? "Save a copy" : "Save new ship";
    element("draft-name").textContent = loadout.name + " · " + loadout.hull;
    list.replaceChildren();
    for (const entry of ships) {
      const { build, id } = entry;
      const row = document.createElement("div");
      const image = new Image();
      image.alt = "";
      image.src = /^data:image\/(webp|png);base64,/.test(entry.portrait) ? entry.portrait : "media/shipwright/" + build.hull + ".png";
      const title = document.createElement("span");
      title.textContent = build.name;
      const detail = document.createElement("small");
      detail.textContent = build.hull + (id === editing ? " · Editing" : "");
      title.append(detail);
      const open = button("Open", () => {
        fleet.close();
        selectHull(build.hull, entry);
      });
      open.setAttribute("aria-label", "Open " + build.name);
      const remove = button("Delete", () => {
        if (remove.textContent === "Delete") {
          remove.textContent = "Confirm";
          remove.setAttribute("aria-label", "Confirm deletion of " + build.name);
          return;
        }
        if (storeFleet(ships.filter(item => item.id !== id))) {
          if (id === editing) editing = null;
          showFleet();
          notice.textContent = build.name + " deleted.";
        }
      });
      remove.setAttribute("aria-label", "Delete " + build.name);
      remove.addEventListener("blur", () => {
        remove.textContent = "Delete";
        remove.setAttribute("aria-label", "Delete " + build.name);
      });
      row.append(image, title, open, remove);
      list.append(row);
    }
  }

  function storeFleet(next) {
    try {
      localStorage.setItem(fleetKey, JSON.stringify(next));
      ships = next;
      return true;
    } catch {
      notice.textContent = "Couldn’t save to this browser. Check your storage settings.";
      return false;
    }
  }

  function saveDesign(copy) {
    const name = loadout.name || loadout.hull;
    const id = copy ? Date.now().toString(36) : editing;
    const build = { ...loadout, name };
    if (copy && ships.some(item => item.build.name === name)) {
      const stem = name.replace(/ \d+$/, "");
      let suffix = 2;
      do {
        const ending = " " + suffix++;
        build.name = stem.slice(0, shipName.maxLength - ending.length) + ending;
      } while (ships.some(item => item.build.name === build.name));
    }
    const portrait = renderer?.available ? renderer.portrait() : "";
    if (!storeFleet([{ id, build, portrait }, ...ships.filter(item => item.id !== id)])) return;
    editing = id;
    shipName.value = loadout.name = build.name;
    namePreview();
    showFleet();
    notice.textContent = build.name + " saved.";
  }

  current.addEventListener("click", () => saveDesign(false));
  save.addEventListener("click", () => saveDesign(true));
  element("my-ships").addEventListener("click", () => {
    try {
      ships = JSON.parse(localStorage.getItem(fleetKey) || "[]").filter(validDesign);
      notice.textContent = "";
      save.disabled = false;
    } catch {
      notice.textContent = "Saved ships are unavailable in this browser.";
      save.disabled = true;
      ships = [];
    }
    showFleet();
    fleet.showModal();
  });
  element("close-fleet").addEventListener("click", () => fleet.close());
  fleet.addEventListener("keydown", event => { if (event.key === "Escape") event.stopPropagation(); });

  function availability(ok) {
    const poster = element("ship-poster");
    poster.hidden = ok;
    if (!ok) {
      const large = loadout.hull === "Wayfarer";
      poster.src = large ? "media/shipwright/Wayfarer.png" : "media/shipwright/tempest.webp";
      poster.alt = large ? "A Wayfarer with twin propellers and four guns." : "Tempest, an armoured Explorer over Highcrest.";
      poster.style.objectFit = large ? "contain" : "cover";
    }
    canvas.hidden = !ok;
    element("pins").hidden = !ok;
    element("camera-tools").hidden = !ok;
    element("see-fitting").hidden = !ok;
    element("view-help").textContent = ok ? "Drag to orbit · Pinch or scroll to zoom" : "Static " + loadout.hull + " preview. You can still compare fittings.";
  }

  preset(element("shipwright").dataset.design || "Ironclad");
  canvas.hidden = false;
  try {
    renderer = new ShipRenderer(canvas, window.ExplorerShip, loadout, (project, eye, width, height, zoom) => {
      const used = [];
      const sockets = mounts[loadout.hull];
      for (const mount of ["port","starboard","stern","balloon","core","armour","rudder"]) {
        const pin = pins[mount];
        const point = sockets[mount].slice();
        if (mount === "stern") {
          point[2] -= .26;
          point[0] *= Math.sign(eye[0]) || 1;
        }
        if (mount === "port" || mount === "starboard") {
          point[0] += mount === "port" ? -1 : 1;
          if (sockets.forward) point[2] += sockets.forward[2] * .5;
        }
        if (mount === "core") point[1] += .9;
        if (mount === "rudder") point[0] = Math.sign(eye[0]) * Math.abs(point[0]);
        if (mount === "armour") point[0] = Math.sign(eye[0]) * 1.8;
        const [x,y] = project(point);
        const facing = { stern:-eye[2], port:-eye[0], starboard:eye[0], core:sockets.forward ? -eye[2] : eye[2], rudder:-eye[2], armour:Math.abs(eye[0]), balloon:1 };
        const closeUp = zoom < .64 || (mount === active && zoom < .96);
        pin.hidden = closeUp || facing[mount] < .2 || x < 20 || x > width-20 || y < 20 || y > height-20 ||
          used.some(([px,py]) => Math.hypot(x-px,y-py) < 50);
        if (!pin.hidden) used.push([x,y]);
        pin.style.left = x + "px";
        pin.style.top = y + "px";
      }
    }, availability);
    availability(true);
  } catch (error) { availability(false); }
  element("ship-overview").addEventListener("click", () => renderer?.overview());
  element("see-fitting").addEventListener("click", () => {
    renderer?.focus(active);
    canvas.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    canvas.focus({ preventScroll: true });
  });
  element("zoom-in").addEventListener("click", () => renderer?.zoom(.82));
  element("zoom-out").addEventListener("click", () => renderer?.zoom(1/.82));
})();
