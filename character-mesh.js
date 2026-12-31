"use strict";

// A style is a list of solid boxes on the race's head grid. Resolve overlaps
// here, once per style change. Colour changes can reuse the exposed faces.
function characterHead(model, choices, equipped) {
  const { layers, controls, pitch, offset } = model.appearance;
  const inserts = model.appearance.eyes[choices.eyes + ":" + choices.pupil];
  const stack = [equipped && model.gear, layers[choices["face-shape"] + ":" + (choices.tattoo || "none")]];
  for (const key of Object.keys(controls)) {
    if (key === "eyes" && inserts) continue;
    const name = key + ":" + choices[key];
    stack.push(equipped && name in model.fits ? model.fits[name] : layers[name]);
  }

  const boxes = stack.filter(Boolean).map(data => Int8Array.from(atob(data), c => c.charCodeAt(0)));
  const low = [0,0,0], high = [0,0,0];
  for (const layer of boxes) {
    for (let i = 0; i < layer.length; i += 7) {
      for (let a = 0; a < 3; a++) {
        low[a] = Math.min(low[a], layer[i+a]);
        high[a] = Math.max(high[a], layer[i+a] + layer[i+a+3]);
      }
    }
  }
  const size = high.map((n,i) => n - low[i]);
  const stride = [1, size[0], size[0] * size[1]];
  const grid = new Uint8Array(stride[2] * size[2]);
  for (const layer of boxes) {
    for (let i = 0; i < layer.length; i += 7) {
      const start = layer[i]-low[0] + stride[1]*(layer[i+1]-low[1]) + stride[2]*(layer[i+2]-low[2]);
      for (let z = 0; z < layer[i+5]; z++) {
        for (let y = 0; y < layer[i+4]; y++) {
          const index = start + z*stride[2] + y*stride[1];
          grid.fill((layer[i+6] & 255) + 1, index, index + layer[i+3]);
        }
      }
    }
  }

  // Merge runs of identical exposed cells in each plane. Write the same
  // 12-byte indexed rectangles used by the exported armour and weapons.
  const quads = [];
  const unit = pitch * 4096;
  const coordinate = (axis, i) => Math.round((low[axis]+i)*unit + offset[axis]*4096);
  const short = n => quads.push(n & 255, (n >> 8) & 255);
  for (let a = 0; a < 3; a++) {
    const u = (a+1)%3, v = (a+2)%3, width = size[u], height = size[v];
    const mask = new Int16Array(width*height);
    for (let plane = 0; plane <= size[a]; plane++) {
      let count = 0;
      for (let y = 0; y < height; y++) {
        let cell = plane*stride[a] + y*stride[v];
        for (let x = 0; x < width; x++, cell += stride[u]) {
          const before = plane ? grid[cell-stride[a]] : 0;
          const after = plane < size[a] ? grid[cell] : 0;
          mask[count++] = before && after ? 0 : before - after;
        }
      }
      for (let i = 0; i < count; i++) {
        const face = mask[i];
        if (!face) continue;
        const x = i % width, y = Math.floor(i / width);
        let w = 1, h = 1;
        while (x+w < width && mask[i+w] === face) w++;
        rows: while (y+h < height) {
          for (let dx = 0; dx < w; dx++) if (mask[i+h*width+dx] !== face) break rows;
          h++;
        }
        for (let j = i; j < i+h*width; j += width) mask.fill(0, j, j+w);
        short(coordinate(a,plane));
        short(coordinate(u,x));
        short(coordinate(v,y));
        short(w*unit);
        short(h*unit);
        quads.push(2*a + (face > 0 ? 1 : 0), Math.abs(face)-1);
      }
    }
  }
  return { surface: new Uint8Array(quads), inserts };
}

function characterPalette(model, choices) {
  const palette = model.appearance.palette.concat(model.colours);
  for (const [key, control] of Object.entries(model.appearance.controls)) {
    const option = control.options[choices[key]];
    if (option.shades) Object.assign(palette, option.shades);
  }
  return palette;
}

function characterHeadVertices(head, palette) {
  const skin = voxelVertices(head.surface, 4096, palette);
  if (!head.inserts) return skin;
  // Pupils use a finer grid and are bound to the same animated head joint.
  const eyes = voxelVertices(head.inserts, 4096, palette);
  const data = new Float32Array(skin.length + eyes.length);
  data.set(skin);
  data.set(eyes, skin.length);
  return data;
}
