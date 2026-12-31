"use strict";

const byId = id => document.getElementById(id);
const icon = name => '<svg class="ico" aria-hidden="true"><use href="#' + name + '"></use></svg>';
const wrap = (index, length) => (index + length) % length;

const travelers = [
  { file: "campfire", name: "Dwarf in Royal Guard armour" },
  { file: "campfire-elf", name: "Elf in Rogue leathers" },
  { file: "campfire-mage", name: "Human in Stormweaver robes" },
  { file: "campfire-lamp", name: "Dwarf in a Lamplighter hood" },
  { file: "campfire-wall", name: "Human in Wallguard armour" }
];
let travelerIndex = 0;
const scenes = [
  { file: "campfire", name: "By the campfire" },
  { file: "skyport", name: "Highcrest Skyport", focus: "66%" },
  { file: "bear", name: "Bear country", focus: "49%" },
  { file: "sundered-sands", name: "The Sundered Sands", focus: "55%" }
];
let selectedScene = 0;
let sceneRequest = 0;
const heroImages = [byId("hero-first"), byId("hero-back")];
const sceneButtons = scenes.map((scene, index) => {
  const button = document.createElement("button");
  button.setAttribute("aria-label", scene.name);
  button.setAttribute("aria-pressed", String(index === 0));
  button.innerHTML = '<img alt="" fetchpriority="low" src="media/' + scene.file + '-small.webp">';
  button.addEventListener("click", () => selectScene(index));
  byId("scene-strip").append(button);
  return button;
});
async function selectScene(index) {
  selectedScene = wrap(index, scenes.length);
  const atCamp = selectedScene === 0;
  const scene = atCamp ? travelers[travelerIndex] : scenes[selectedScene];
  const request = ++sceneRequest;
  const back = heroImages.find(image => !image.classList.contains("visible"));
  const front = heroImages.find(image => image.classList.contains("visible"));
  back.style.setProperty("--focus", scene.focus || "");
  back.sizes = heroImages[0].sizes;
  back.srcset = "media/" + scene.file + "-small.webp 960w, media/" + scene.file + ".webp 2304w";
  back.src = "media/" + scene.file + ".webp";
  try {
    await back.decode();
  } catch {
    if (request === sceneRequest) selectedScene = sceneButtons.findIndex(button => button.getAttribute("aria-pressed") === "true");
    return;
  }
  if (request !== sceneRequest) return;
  front.classList.remove("visible");
  back.classList.add("visible");
  byId("scene-name").textContent = atCamp ? scene.name + " by the campfire" : scene.name;
  byId("swap-traveler").hidden = !atCamp;
  if (atCamp) sceneButtons[0].querySelector("img").src = "media/" + scene.file + "-small.webp";
  sceneButtons.forEach((button, i) => button.setAttribute("aria-pressed", String(i === selectedScene)));
}
byId("swap-traveler").addEventListener("click", () => {
  travelerIndex = wrap(travelerIndex + 1, travelers.length);
  selectScene(0);
});
byId("scene-prev").addEventListener("click", () => selectScene(selectedScene - 1));
byId("scene-next").addEventListener("click", () => selectScene(selectedScene + 1));

const phone = matchMedia("(max-width:650px), (pointer:coarse) and (max-height:500px)");
function swipe(element, navigate) {
  let start;
  element.addEventListener("touchstart", event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  element.addEventListener("touchcancel", () => { start = null; }, { passive: true });
  element.addEventListener("touchend", event => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > Math.max(48, 1.6 * Math.abs(dy))) navigate(dx < 0 ? 1 : -1, event.target);
  });
}
swipe(byId("overview"), (direction, target) => {
  if (!phone.matches || target.closest(".hero-photos")) selectScene(selectedScene + direction);
});

const daylight = byId("daylight");
const comparison = daylight.parentElement;
function updateDaylight() {
  comparison.style.setProperty("--split", daylight.value + "%");
  daylight.setAttribute("aria-valuetext", daylight.value + "% day, " + (100 - daylight.value) + "% night");
}
daylight.addEventListener("input", updateDaylight);
// Match the cut to the image edges independently of the browser's native thumb size.
function moveDivider(event) {
  const bounds = daylight.getBoundingClientRect();
  daylight.value = (event.clientX - bounds.left) * 100 / bounds.width;
  updateDaylight();
}
// A vertical phone scroll that begins on the comparison should leave its split alone.
let dividerTouch;
comparison.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  comparison.setPointerCapture(event.pointerId);
  if (event.pointerType === "touch" && phone.matches) {
    dividerTouch = { x: event.clientX, y: event.clientY };
    return;
  }
  daylight.focus({ preventScroll: true });
  moveDivider(event);
});
function dragDivider(event) {
  if (!comparison.hasPointerCapture(event.pointerId)) return;
  if (dividerTouch) {
    const dx = Math.abs(event.clientX - dividerTouch.x);
    const dy = Math.abs(event.clientY - dividerTouch.y);
    if (event.type === "pointermove" && Math.max(dx, dy) < 8) return;
    dividerTouch = null;
    if (dy > dx && dy >= 8) {
      comparison.releasePointerCapture(event.pointerId);
      return;
    }
    daylight.focus({ preventScroll: true });
  }
  moveDivider(event);
}
comparison.addEventListener("lostpointercapture", () => { dividerTouch = null; });
comparison.addEventListener("pointermove", dragDivider);
comparison.addEventListener("pointerup", dragDivider);
document.querySelectorAll("[data-daylight]").forEach(button => {
  button.addEventListener("click", () => {
    daylight.value = button.dataset.daylight;
    updateDaylight();
  });
});
updateDaylight();

const nav = byId("navigation");
const menuButton = byId("menu-toggle");
function toggleMenu(open) {
  nav.classList.toggle("open", open);
  menuButton.setAttribute("aria-expanded", String(open));
  menuButton.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  menuButton.querySelector("use").setAttribute("href", open ? "#close" : "#menu");
}
menuButton.addEventListener("click", event => {
  const open = !nav.classList.contains("open");
  toggleMenu(open);
  if (open && !event.detail) nav.querySelector("a").focus({ preventScroll: true });
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && nav.classList.contains("open")) {
    toggleMenu(false);
    menuButton.focus();
  }
});
document.addEventListener("click", event => {
  if (nav.classList.contains("open") && !menuButton.contains(event.target)) toggleMenu(false);
});
document.addEventListener("focusin", event => {
  if (nav.classList.contains("open") && !event.target.closest(".masthead")) toggleMenu(false);
});
matchMedia("(max-width:750px), (pointer:coarse) and (max-height:500px)").addEventListener("change", event => {
  if (!event.matches) toggleMenu(false);
});
const navLinks = Array.from(nav.querySelectorAll("a"));
const sections = navLinks.map(link => byId(link.hash.slice(1)));
function updateNav() {
  const threshold = document.querySelector(".masthead").offsetHeight + innerHeight * 0.24;
  let active = sections[0];
  for (const section of sections) {
    if (section.getBoundingClientRect().top <= threshold) active = section;
  }
  if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) active = sections[sections.length - 1];
  navLinks.forEach(link => {
    if (link.hash === "#" + active.id) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  });
}
let navFrame = 0;
function queueNavUpdate() {
  if (navFrame) return;
  navFrame = requestAnimationFrame(() => { navFrame = 0; updateNav(); });
}
addEventListener("scroll", queueNavUpdate, { passive: true });
addEventListener("resize", queueNavUpdate);

const galleries = [
  { file: "company", type: "Characters", alt: "An Elf Ranger, a Dwarf Warrior and a Human Wizard stand by the Highcrest fountain." },
  { file: "skyport", ship: "Interceptor", type: "World", alt: "Kestrel flies over Highcrest with an ash hull, copper trim and violet chevrons across a white balloon." },
  { file: "bear", type: "Adventure", alt: "A bear towers over a warrior carrying a sword and shield in the Highlands." },
  { file: "warrens-archive", type: "World", alt: "Candles light an open book and a quill among the shelves of the Archive in the Hollowing Warrens." },
  { file: "sundered-sands", viewer: "Wizard", type: "Characters", alt: "An Elf Wizard in Stormweaver robes stands on a dune as the sun sets beside a pyramid in the Sundered Sands." },
  { file: "market", type: "World", alt: "Lanterns light the stone steps and covered stalls around Highcrest’s fountain at dusk." },
  { file: "warrens-cistern", type: "World", alt: "Piranhas break the surface of the pool beneath Gorath's throne room. The water reflects twin staircases and blue lights." },
  { file: "skeleton", viewer: "Ranger", type: "Adventure", alt: "An Elf Ranger draws her bow as a shield-bearing skeleton raises its sword in the Whispering Highlands." },
  { file: "warrens-spider", type: "Adventure", alt: "An orange-striped Huntsman spider climbs a cave wall beside glowing blue crystals in the Hollowing Warrens." },
  { file: "street", type: "World", alt: "Tamsin, an auburn-haired traveller in a red Lamplighter coat, carries a lantern past the Highcrest fountain at sunset. The clock tower rises above the square." },
  { file: "warrens-throne", type: "Adventure", alt: "Three adventurers approach an empty throne beneath a golden crest in the Hollowing Warrens." },
  { file: "dwarf-gunner", type: "Characters", alt: "Kellan, a Black Dwarf, fires a Trident Repeater from an ebony deck with verdigris fittings. Sparks fly from the three barrels." },
  { file: "warrior", viewer: "Warrior", type: "Characters", alt: "A Dwarf Warrior with a copper beard wears blue and silver Royal Guard plate and carries a sword and shield." },
  { file: "squirrel", type: "World", alt: "A red squirrel steps between tufts of grass in the shade of a tree." },
  { file: "dawn", ship: "Ironclad", type: "World", alt: "At dawn, the armoured Tempest floats beside the Highcrest pier beneath a balloon marked with blue diamonds." },
  { file: "grapple", type: "Adventure", alt: "Tamsin swings on a grappling line high above the fountain and market stalls in Highcrest." },
  { file: "paraglider", type: "Adventure", alt: "Elara glides beside a Bandit Corsair above the misty rooftops of Highcrest at sunset." },
  { file: "warrens-gorath", type: "Adventure", alt: "Gorath swings his hammer, sending a spiral of golden bolts toward an Elf Ranger and a Dwarf Warrior in the Hollowing Warrens." }
];
const galleryGrid = byId("gallery-items");
let visiblePhotos = galleries;
let selectedPhoto = 0;
const photoDialog = byId("lightbox");
const openers = new WeakMap();
function openDialog(dialog, trigger) {
  openers.set(dialog, trigger);
  dialog.showModal();
  document.body.classList.add("dialog-open");
  dialog.scrollTop = 0;
  dialog.querySelector(".dialog-close").focus({ preventScroll: true });
}
{
  const dialog = photoDialog;
  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  let startedOutside = false;
  const outside = event => {
    const rect = dialog.getBoundingClientRect();
    return event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
  };
  dialog.addEventListener("pointerdown", event => { startedOutside = outside(event); });
  dialog.addEventListener("click", event => {
    if (startedOutside && outside(event)) dialog.close();
    startedOutside = false;
  });
  dialog.addEventListener("close", () => {
    document.body.classList.remove("dialog-open");
    openers.get(dialog)?.focus({ preventScroll: true });
  });
}
function showPhoto(index) {
  selectedPhoto = wrap(index, visiblePhotos.length);
  const photo = visiblePhotos[selectedPhoto];
  byId("full-photo").src = "media/" + photo.file + ".webp";
  byId("photo-original").href = byId("full-photo").src;
  byId("full-photo").alt = photo.alt;
  const inspect = byId("inspect-class");
  inspect.hidden = !photo.viewer && !photo.ship;
  inspect.textContent = photo.viewer ? "View " + photo.viewer + " in 3D" : "Open Shipwright";
  byId("photo-count").textContent = (selectedPhoto + 1) + " / " + visiblePhotos.length;
}
byId("inspect-class").addEventListener("click", () => {
  const photo = visiblePhotos[selectedPhoto];
  openers.delete(photoDialog);
  photoDialog.close();
  if (photo.ship) {
    // Match the photograph on first visit. Keep any existing draft intact.
    if (!byId("shipwright").dataset.ready) byId("shipwright").dataset.design = photo.ship;
    navigateGuide("#shipwright");
    workspace.scrollIntoView({block:"start", behavior:"instant"});
    return;
  }
  const name = photo.viewer;
  // The viewer reads this on first load. Once mounted, use its existing class controls.
  const stage = byId("character-stage");
  const mounted = byId("classes").dataset.ready;
  if (!mounted) stage.dataset.active = name;
  navigateGuide("#classes");
  if (mounted) byId("class-roster").querySelector('[data-class="' + name + '"]').click();
  workspace.scrollIntoView({block:"start", behavior:"instant"});
});
function filterPhotos(type) {
  visiblePhotos = type === "All" ? galleries : galleries.filter(photo => photo.type === type);
  galleryGrid.replaceChildren();
  visiblePhotos.forEach((photo, index) => {
    const button = document.createElement("button");
    button.className = "photo-card";
    button.dataset.photo = photo.file;
    button.setAttribute("aria-label", "Enlarge image. " + photo.alt);
    button.setAttribute("aria-haspopup", "dialog");
    button.innerHTML = '<img alt="" loading="lazy" decoding="async" src="media/' + photo.file + '-small.webp">' + icon("expand");
    button.addEventListener("click", () => {
      showPhoto(index);
      openDialog(photoDialog, button);
    });
    galleryGrid.append(button);
  });
  document.querySelectorAll("[data-filter]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.filter === type)));
  byId("gallery-status").textContent = visiblePhotos.length + " captures shown.";
  queueNavUpdate();
}
document.querySelectorAll("[data-filter]").forEach(button => button.addEventListener("click", () => filterPhotos(button.dataset.filter)));
byId("photo-prev").addEventListener("click", () => showPhoto(selectedPhoto - 1));
byId("photo-next").addEventListener("click", () => showPhoto(selectedPhoto + 1));
swipe(byId("full-photo"), direction => showPhoto(selectedPhoto + direction));
photoDialog.addEventListener("keydown", event => {
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    showPhoto(selectedPhoto + (event.key === "ArrowRight" ? 1 : -1));
  }
});

function setupRuneplate(section) {
  let connected = false;
  const cells = Array.from({ length: 64 }, () => document.createElement("span"));
  section.querySelector(".mini-grid").append(...cells);
  function drawPlate() {
    const ward = connected ? [16,17,24] : [8,9,16];
    cells.forEach((cell, index) => {
      if ([27,28,35,36].includes(index)) cell.className = "origin";
      else if ([25,26].includes(index)) cell.className = "link";
      else if (ward.includes(index)) cell.className = connected ? "lit" : "ward";
      else cell.className = "";
    });
    byId("plate-state").textContent = connected ? "+1 Fortitude" : "Dormant";
    byId("move-plate").textContent = connected ? "Disconnect plate" : "Connect plate";
  }
  byId("move-plate").addEventListener("click", () => {
    connected = !connected;
    drawPlate();
  });
  drawPlate();
}

byId("year").textContent = String(new Date().getFullYear());
filterPhotos("All");

// Each exhibit stays mounted so switching away preserves its loadout and camera.
const workspace = byId("guide-workspace");
const cards = byId("guide-cards");
const exhibits = new Map(Array.from(workspace.querySelectorAll("[data-exhibit]"), section => [section.id,section]));
const guideScripts = new Map();
let openExhibit = "";
function loadGuideScript(src) {
  if (guideScripts.has(src)) return guideScripts.get(src);
  const ready = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => { script.remove(); guideScripts.delete(src); reject(new Error(src)); };
    document.head.append(script);
  });
  guideScripts.set(src,ready);
  return ready;
}
async function prepareExhibit(key, section) {
  const status = byId("exhibit-status");
  status.hidden = true;
  if (section.dataset.ready) return;
  if (key === "voxel-of-power") {
    setupRuneplate(section);
  } else {
    status.textContent = "Loading 3D viewer…";
    status.hidden = false;
    try {
      if (key === "shipwright") {
        await Promise.all([loadGuideScript("ship-renderer.js"), loadGuideScript("media/shipwright/explorer.js")]);
        await loadGuideScript("shipwright.js");
      } else {
        await Promise.all([loadGuideScript("ship-renderer.js"), loadGuideScript("character-mesh.js"), loadGuideScript("media/gear/catalogue.js")]);
        await Promise.all([loadGuideScript("character-stats.js"), loadGuideScript("character-planner.js"),
          loadGuideScript("character-library.js"), loadGuideScript("character-portrait.js")]);
        await loadGuideScript("classes.js");
      }
    } catch {
      if (openExhibit === key) status.textContent = "The viewer couldn’t load. Select it again to retry.";
      return;
    }
  }
  section.dataset.ready = "true";
  if (openExhibit === key) status.hidden = true;
}
function syncGuide(moveFocus = false) {
  const hash = location.hash;
  const shared = hash.startsWith("#classes?build=");
  const key = shared ? "classes" : hash.slice(1);
  const previous = openExhibit;
  const section = exhibits.get(key);
  // Once the mobile tabs stick, switching exhibits should reveal the new model.
  const scrolledPastTop = previous && section && phone.matches &&
    workspace.getBoundingClientRect().top < document.querySelector(".masthead").offsetHeight;
  openExhibit = section ? key : "";
  if (byId("character-library").open) byId("character-library").close();
  cards.hidden = !!section;
  workspace.hidden = !section;
  for (const panel of exhibits.values()) panel.hidden = panel !== section;
  let selected;
  for (const link of workspace.querySelectorAll(".exhibit-select a")) {
    if (section && link.hash === "#"+key) { link.setAttribute("aria-current","true"); selected = link; }
    else link.removeAttribute("aria-current");
  }
  if (section) {
    prepareExhibit(key, section).then(() => {
      if (key === "classes" && location.hash === hash && section.dataset.ready)
        characterLibrary.visit(shared ? hash.slice("#classes?build=".length) : null);
    });
    if (moveFocus) selected.focus({preventScroll:true});
    if (!previous || scrolledPastTop || shared) workspace.scrollIntoView({block:"start",behavior:"instant"});
  } else if (previous) {
    if (key === "field-guide" || !key) {
      const opener = cards.querySelector('a[href="#'+previous+'"]');
      if (moveFocus) opener.focus({preventScroll:true});
      byId("field-guide").scrollIntoView({behavior:"instant"});
    } else {
      byId(key)?.scrollIntoView({behavior:"instant"});
    }
  }
  queueNavUpdate();
}
function navigateGuide(hash) {
  if (location.hash !== hash) history.pushState(null,"",hash);
  syncGuide(true);
}
byId("field-guide").addEventListener("click", event => {
  const link = event.target.closest("a[href^='#']");
  if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigateGuide(link.hash);
});
workspace.addEventListener("keydown", event => {
  if (event.key === "Escape") { event.preventDefault(); navigateGuide("#field-guide"); }
});
addEventListener("hashchange",()=>syncGuide(true));
syncGuide();
