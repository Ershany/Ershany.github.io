"use strict";

(() => {
  const model = window.ExplorerShip;
  const element = id => document.getElementById(id);
  const mounts = { port: "Port gun", starboard: "Starboard gun", stern: "Stern propeller" };
  const families = { port: ["Broadside", "Culverin"], starboard: ["Broadside", "Culverin"], stern: ["Windrunner", "Dockhand"] };
  const stats = {
    characterDamage: ["Direct damage", ""], blockDamage: ["Block damage", ""],
    muzzleSpeed: ["Shot speed", " m/s"], blastRadius: ["Blast radius", " m"], reloadSeconds: ["Reload", " s"],
    thrustMultiplier: ["Thrust", "×"], cruiseMultiplier: ["Cruise speed", "×"]
  };
  const loadout = {};
  for (const [mount, options] of Object.entries(families)) loadout[mount] = options.find(key => model.parts[key].id === 0);
  let active = "port", renderer;
  function button(text, action) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = text;
    node.addEventListener("click", action);
    return node;
  }
  const pins = {};
  for (const [mount, name] of Object.entries(mounts)) {
    const choose = () => { active = mount; inspect(); renderer?.focus(mount); };
    const tab = button(name, choose);
    tab.dataset.mount = mount;
    element("mounts").append(tab);
    const pin = button("+", choose);
    pin.className = "pin";
    pin.dataset.pin = mount;
    pin.title = "Inspect " + name.toLowerCase();
    pin.setAttribute("aria-label", pin.title);
    pin.hidden = true;
    pins[mount] = pin;
    element("pins").append(pin);
  }
  function inspect() {
    const fitted = loadout[active];
    document.querySelectorAll("[data-mount]").forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.mount === active)));
    element("slot-label").textContent = mounts[active];
    const choices = element("choices");
    choices.replaceChildren();
    for (const key of families[active]) {
      const part = model.parts[key];
      const row = button("", () => {
        loadout[active] = key;
        inspect();
        element("choices").querySelector('[aria-pressed="true"]').focus({preventScroll:true});
        renderer?.focus(active);
        element("announcement").textContent = part.name + " fitted to " + mounts[active].toLowerCase() + ".";
      });
      row.className = "part-option";
      row.dataset.part = key;
      row.setAttribute("aria-pressed", String(key === fitted));
      const image = new Image();
      image.src = "media/shipwright/" + key + ".png"; image.alt = "";
      const label = document.createElement("span");
      label.textContent = part.name;
      const state = document.createElement("small");
      state.textContent = key === fitted ? "Fitted" : "Fit part";
      row.append(image, label, state);
      choices.append(row);
    }
    element("part-copy").textContent = model.parts[fitted].description;
    const other = families[active].find(key => key !== fitted);
    const specs = element("specs");
    specs.replaceChildren();
    const row = (label, a, b, head = false) => {
      const line = document.createElement("tr");
      for (const [i, value] of [label,a,b].entries()) {
        const cell = document.createElement(head || i === 0 ? "th" : "td");
        if (cell.tagName === "TH") cell.scope = head ? "col" : "row";
        cell.textContent = value;
        line.append(cell);
      }
      return line;
    };
    const heading = specs.createTHead();
    heading.append(row("Performance", model.parts[fitted].name, model.parts[other].name, true));
    const body = specs.createTBody();
    for (const [key, [name, unit]] of Object.entries(stats)) {
      if (!(key in model.parts[fitted].stats)) continue;
      body.append(row(name, model.parts[fitted].stats[key] + unit, model.parts[other].stats[key] + unit));
    }
  }
  function availability(ok) {
    element("ship-poster").hidden = ok;
    element("ship-canvas").hidden = !ok;
    element("pins").hidden = !ok;
    element("camera-tools").hidden = !ok;
    element("see-fitting").hidden = !ok;
    element("view-help").textContent = ok ? "Drag to orbit · Pinch or use the zoom buttons" : "Static ship preview · Fittings and stats are available below";
  }
  inspect();
  const canvas = element("ship-canvas");
  canvas.hidden = false;
  try {
    renderer = new ShipRenderer(canvas, model, loadout, (project, eye, width, height) => {
      for (const [mount, position] of Object.entries(model.mounts)) {
        const pin = pins[mount];
        const point = position.slice();
        if (mount === "stern") point[2] -= .26;
        else point[0] += mount === "port" ? -1 : 1;
        const [x,y] = project(point);
        const facing = mount === "stern" ? -eye[2] : mount === "port" ? -eye[0] : eye[0];
        pin.hidden = facing < .2 || x < 20 || x > width-20 || y < 20 || y > height-20;
        pin.style.left = x + "px"; pin.style.top = y + "px";
      }
    }, availability);
    availability(true);
  } catch { availability(false); }
  element("ship-overview").addEventListener("click", () => renderer?.overview());
  element("see-fitting").addEventListener("click", () => {
    renderer?.focus(active);
    canvas.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    canvas.focus({ preventScroll: true });
  });
  element("zoom-in").addEventListener("click", () => renderer?.zoom(.82));
  element("zoom-out").addEventListener("click", () => renderer?.zoom(1/.82));
})();
