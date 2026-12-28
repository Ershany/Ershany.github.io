"use strict";

(() => {
  const { parts, slots, base, paint, mounts } = window.ExplorerShip;
  const element = id => document.getElementById(id);
  const labels = { colours: "Colours", balloon: "Balloon", armour: "Armour", core: "Core",
    port: "Port gun", starboard: "Starboard", stern: "Propeller", rudder: "Rudder" };
  const stock = Object.fromEntries(Object.entries(slots).map(([key, values]) => [key, values.find(v => !parts[v].id)]));
  const original = { ...stock, timber: 0, metal: 0, banner: 0, pattern: 0, name: "Explorer" };
  const designs = {
    Explorer: original,
    Interceptor: { ...original, name: "Kestrel", port: "Culverin", starboard: "Repeater", rudder: "rudder1",
      core: "core2", balloon: "balloon1", timber: 3, metal: 1, banner: 3, pattern: 2 },
    Ironclad: { ...original, name: "Tempest", port: "Carronade", starboard: "Carronade", stern: "Dockhand",
      armour: "armour2", balloon: "balloon2", rudder: "rudder2", core: "core1", timber: 4, banner: 1, pattern: 1 }
  };
  const loadout = {};
  let active = "colours", renderer;
  const pins = {};
  const canvas = element("ship-canvas");
  const shipName = element("ship-name");
  const number = value => Number(value.toFixed(2)).toString();

  // Match AirshipPerformance at full durability, including the quarter-speed overload limit.
  function performance(build) {
    const {armour, balloon, rudder, core, stern} = Object.fromEntries(
      Object.keys(slots).map(slot => [slot, parts[build[slot]].stats]));
    const mass = Object.keys(slots).reduce((sum, key) => sum + parts[build[key]].mass, base.hullMass);
    const lift = base.balloonLift * balloon.lift;
    const response = Math.sqrt(base.ratedMass / mass);
    const throttle = mass > lift ? .25 : 1;
    return { mass, lift, spare: lift - mass,
      speed: base.speed * stern.cruiseMultiplier * balloon.cruise * response * throttle,
      climb: base.climbSpeed * balloon.climb * response * throttle, turn: base.turnSpeed * rudder.turn * response,
      acceleration: base.acceleration * stern.thrustMultiplier * base.ratedMass / mass,
      capacity: base.capacity * core.capacity, recharge: base.regeneration * core.recharge,
      draw: armour.consumption * stern.consumption * 100 };
  }
  const baseline = performance(original);
  function announce(text) { element("announcement").textContent = text; }

  function readout(metrics) {
    const set = (id, value, unit) => {
      const field = element("ship-" + id);
      field.textContent = number(value) + unit;
      const standard = baseline[id === "lift" ? "spare" : id];
      field.title = "Explorer  " + number(standard) + unit;
      field.classList.toggle("better", value > standard + .005);
      field.classList.toggle("lower", value < standard - .005);
    };
    set("speed", metrics.speed, " m/s");
    set("turn", metrics.turn, "°/s");
    set("climb", metrics.climb, " m/s");
    set("lift", metrics.spare, " kg");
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
        stat("Hull damage taken", "protection", "%", 100);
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
    for (const node of element("ship-builds").children) {
      const match = Object.entries(designs[node.dataset.build]).every(([key,val]) => key === "name" || loadout[key] === val);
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
      element("slot-label").textContent = mount === "starboard" ? "Starboard gun" : labels[mount];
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
    Object.assign(loadout, designs[name]);
    shipName.value = loadout.name;
    namePreview();
    inspect("colours");
    announce(name + " design selected. " + element("ship-speed").textContent + " cruise.");
  }
  for (const node of element("ship-builds").children) node.addEventListener("click", () => preset(node.dataset.build));
  element("reset-ship").addEventListener("click", () => preset("Explorer"));
  function namePreview() {
    canvas.setAttribute("aria-label", "3D preview of " + (loadout.name || "your skyship") + ". Arrow keys orbit. Plus and minus zoom. Home resets the view.");
  }
  shipName.addEventListener("input", () => {
    loadout.name = shipName.value.trim();
    namePreview();
  });
  shipName.addEventListener("change", () => {
    if (!loadout.name) shipName.value = loadout.name = "Explorer";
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

  function availability(ok) {
    element("ship-poster").hidden = ok;
    canvas.hidden = !ok;
    element("pins").hidden = !ok;
    element("camera-tools").hidden = !ok;
    element("see-fitting").hidden = !ok;
    element("view-help").textContent = ok ? "Drag to orbit · Pinch or scroll to zoom" : "Static preview of Tempest. You can still compare fittings.";
  }

  preset(element("shipwright").dataset.design || "Ironclad");
  canvas.hidden = false;
  try {
    renderer = new ShipRenderer(canvas, window.ExplorerShip, loadout, (project, eye, width, height, zoom) => {
      const used = [];
      for (const mount of ["port","starboard","stern","balloon","core","armour","rudder"]) {
        const pin = pins[mount];
        const point = mounts[mount].slice();
        if (mount === "stern") point[2] -= .26;
        if (mount === "port" || mount === "starboard") point[0] += mount === "port" ? -1 : 1;
        if (mount === "core") point[1] += .9;
        if (mount === "rudder") point[0] = Math.sign(eye[0]) * Math.abs(point[0]);
        if (mount === "armour") point[0] = Math.sign(eye[0]) * 1.8;
        const [x,y] = project(point);
        const facing = { stern:-eye[2], port:-eye[0], starboard:eye[0], core:eye[2], rudder:-eye[2], armour:Math.abs(eye[0]), balloon:1 };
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
