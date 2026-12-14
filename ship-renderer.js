"use strict";

// The exporter packs a merged rectangle into 14 bytes in the ship's voxel axes.
// Expand once per mesh. Both broadsides share the same GPU buffers.
function voxelVertices(encoded, units) {
  const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
  const data = new DataView(bytes.buffer);
  const vertices = new Float32Array(bytes.length / 14 * 6 * 9);
  let write = 0;
  for (let offset = 0; offset < bytes.length; offset += 14) {
    const face = bytes[offset + 10];
    const axis = Math.floor(face / 2), u = (axis + 1) % 3, v = (axis + 2) % 3;
    const position = [0, 0, 0], normal = [0, 0, 0];
    normal[axis] = face % 2 ? 1 : -1;
    position[axis] = data.getInt16(offset, true) / units;
    const x = data.getInt16(offset + 2, true), y = data.getInt16(offset + 4, true);
    const w = data.getUint16(offset + 6, true), h = data.getUint16(offset + 8, true);
    for (const corner of [0, 1, 2, 0, 2, 3]) {
      position[u] = (x + (corner === 1 || corner === 2 ? w : 0)) / units;
      position[v] = (y + (corner >= 2 ? h : 0)) / units;
      vertices.set(position, write);
      vertices.set(normal, write + 3);
      for (let i = 0; i < 3; i++) vertices[write + 6 + i] = bytes[offset + 11 + i] / 255;
      write += 9;
    }
  }
  return vertices;
}

class VoxelViewer {
  constructor(canvas, model, loadout, onFrame, onAvailability) {
    this.canvas = canvas;
    this.model = model;
    this.loadout = loadout;
    this.onFrame = onFrame;
    this.onAvailability = onAvailability;
    this.gl = canvas.getContext("webgl", { alpha: true, antialias: true, depth: true, powerPreference: "low-power" });
    if (!this.gl) throw new Error("WebGL unavailable");
    this.pointers = new Map();
    this.goal = this.overviewPose();
    this.camera = this.goal.slice();
    this.frame = 0;
    this.setup();
    this.bindControls();
    new ResizeObserver(() => this.request()).observe(canvas);
    canvas.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      cancelAnimationFrame(this.frame);
      this.frame = 0;
      this.available = false;
      this.meshes = {};
      this.pointers.clear();
      onAvailability(false);
    });
    canvas.addEventListener("webglcontextrestored", () => {
      try { this.setup(); onAvailability(true); this.request(); }
      catch { onAvailability(false); }
    });
    this.request();
  }

  setup() {
    const gl = this.gl;
    const vertex = `
      attribute vec3 position, normal, color;
      uniform vec3 origin, flip, target, rightAxis, upAxis, eyeAxis;
      uniform vec2 scale;
      uniform vec4 rotation;
      vec3 turn(vec3 v) {return v + 2. * cross(rotation.xyz, cross(rotation.xyz,v) + rotation.w*v);}
      varying lowp vec3 ink;
      void main() {
        vec3 world = turn(position * flip) + origin;
        vec3 relative = world - target;
        gl_Position = vec4(dot(relative, rightAxis) * scale.x,
                           dot(relative, upAxis) * scale.y, -dot(relative, eyeAxis) / 32., 1.);
        vec3 n = turn(normal * flip);
        float sun = max(dot(n, normalize(vec3(-.45, .85, .65))), 0.);
        float fill = max(dot(n, eyeAxis), 0.);
        ink = color * (.74 + .27 * sun + .09 * fill + .035 * n.y)
            + vec3(.026, .018, .009) * sun;
      }`;
    const fragment = "precision mediump float; varying lowp vec3 ink; void main() { gl_FragColor = vec4(ink, 1.); }";
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    this.attributes = ["position", "normal", "color"].map(key => gl.getAttribLocation(program, key));
    this.uniforms = {};
    for (const key of ["origin", "flip", "target", "rightAxis", "upAxis", "eyeAxis", "scale", "rotation"]) {
      this.uniforms[key] = gl.getUniformLocation(program, key);
    }
    this.uploadMeshes();
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0, 0, 0, 0);
    this.available = true;
  }

  uploadMeshes() {
    const gl = this.gl;
    for (const mesh of Object.values(this.meshes || {})) gl.deleteBuffer(mesh.buffer);
    this.meshes = {};
    for (const [name, packed] of Object.entries(this.model.geometry)) {
      const data = voxelVertices(packed, this.model.units || 40);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      this.meshes[name] = { buffer, count: data.length / 9 };
    }
  }

  overviewPose() { return [-1.08, .18, 0, 2.8, 0, 1]; }

  overview() {
    this.goal = this.overviewPose();
    this.request();
  }

  zoom(factor) {
    this.goal[5] = Math.min(1.65, Math.max(.21, this.goal[5] * factor));
    this.request();
  }

  orbit(dx, dy) {
    this.goal[0] += dx * .009;
    this.goal[1] = Math.min(1.32, Math.max(-.7, this.goal[1] + dy * .009));
    this.request();
  }

  bindControls() {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, [event.clientX, event.clientY]);
      canvas.focus({ preventScroll: true });
    });
    canvas.addEventListener("pointermove", event => {
      const old = this.pointers.get(event.pointerId);
      if (!old) return;
      const next = [event.clientX, event.clientY];
      this.pointers.set(event.pointerId, next);
      if (this.pointers.size === 1) this.orbit(next[0] - old[0], next[1] - old[1]);
      else if (this.pointers.size === 2) {
        const [, other] = [...this.pointers].find(([id]) => id !== event.pointerId);
        const distance = p => Math.hypot(p[0] - other[0], p[1] - other[1]);
        if (distance(next) > 1 && distance(old) > 1) this.zoom(distance(old) / distance(next));
      }
    });
    canvas.addEventListener("lostpointercapture", e => this.pointers.delete(e.pointerId));
    canvas.addEventListener("wheel", event => {
      if (document.activeElement !== canvas && !event.ctrlKey) return;
      event.preventDefault();
      this.zoom(Math.exp(Math.sign(event.deltaY) * .12));
    }, { passive: false });
    canvas.addEventListener("keydown", event => {
      const keys = { ArrowLeft: [15, 0], ArrowRight: [-15, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] };
      if (keys[event.key]) this.orbit(...keys[event.key]);
      else if (["+", "="].includes(event.key)) this.zoom(.85);
      else if (event.key === "-") this.zoom(1 / .85);
      else if (event.key === "Home") this.overview();
      else return;
      event.preventDefault();
    });
  }

  request() {
    if (this.available && !this.frame) this.frame = requestAnimationFrame(time => this.draw(time));
  }

  draw(time) {
    this.frame = 0;
    const gl = this.gl, canvas = this.canvas;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height || !this.available) return;
    const density = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(width * density), h = Math.round(height * density);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const elapsed = Math.min(60, time - (this.lastTime || time - 16));
    this.lastTime = time;
    const blend = matchMedia("(prefers-reduced-motion:reduce)").matches ? 1 : 1 - Math.exp(-elapsed / 100);
    let moving = false;
    this.camera.forEach((value, i) => {
      let delta = this.goal[i] - value;
      if (i === 0) delta = Math.atan2(Math.sin(delta), Math.cos(delta));
      if (Math.abs(delta) > .0005) { this.camera[i] += delta * blend; moving = true; }
      else this.camera[i] = this.goal[i];
    });
    const [yaw, pitch, x, y, z, zoom] = this.camera;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
    // The source uses Unity's +Z bow and +X starboard. Keep the view from the helm unmirrored.
    const right = [-cy, 0, sy], up = [-sy*sp, cp, -cy*sp], eye = [sy*cp, sp, cy*cp];
    const half = this.halfHeight(height / width) * zoom;
    const aspect = width / height;
    this.project = point => {
      const dx = point[0]-x, dy = point[1]-y, dz = point[2]-z;
      return [(1 + (dx*right[0]+dz*right[2])/(half*aspect))*width/2,
              (1 - (dx*up[0]+dy*up[1]+dz*up[2])/half)*height/2];
    };
    gl.viewport(0, 0, w, h);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const uniforms = this.uniforms;
    gl.uniform3f(uniforms.target, x, y, z);
    gl.uniform3fv(uniforms.rightAxis, right);
    gl.uniform3fv(uniforms.upAxis, up);
    gl.uniform3fv(uniforms.eyeAxis, eye);
    gl.uniform2f(uniforms.scale, 1 / (half * aspect), 1 / half);
    const drawMesh = (name, position, mirror = 1, rotation = [0,0,0,1]) => {
      const mesh = this.meshes[name];
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
      this.attributes.forEach((attribute, index) => {
        gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(attribute, 3, gl.FLOAT, false, 36, index * 12);
      });
      gl.uniform3fv(uniforms.origin, position);
      gl.uniform4fv(uniforms.rotation, rotation);
      gl.uniform3f(uniforms.flip, mirror, 1, mirror);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    };
    this.drawScene(drawMesh, time);
    this.onFrame(this.project, eye, width, height);
    if (moving) this.request();
  }
}

class ShipRenderer extends VoxelViewer {
  halfHeight(aspect) { return Math.max(5.85, 7.6 * aspect); }

  focus(mount) {
    const point = this.model.mounts[mount];
    const angles = { port: -1.67, starboard: 1.67, stern: -2.92 };
    this.goal = [angles[mount], mount === "stern" ? .13 : .22,
      point[0], point[1] + .32, point[2], .44];
    this.request();
  }

  drawScene(drawMesh) {
    drawMesh("Explorer", [0,0,0], 1);
    for (const [mount, part] of Object.entries(this.loadout)) {
      drawMesh(part, this.model.mounts[mount], mount === "port" ? -1 : 1);
    }
  }
}
