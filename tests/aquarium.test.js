const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fixture() {
  const handlers = {};
  const controls = {};
  const uniforms = [];
  const feeds = [];
  let nextFrame = 0;
  const frames = new Map();
  const bridge = {
    ready: Promise.resolve(), canvas: {},
    start() { this.started = true; },
    stop() { this.started = false; },
    feed(x, y) { feeds.push([x, y]); },
    qualityMode: "auto", quality() {}, lighting() {}
  };
  const preview = { style: {}, contentWindow: { aquariumBridge: bridge } };
  Object.defineProperty(preview, "src", {
    set() { queueMicrotask(() => preview.onload()); }
  });
  const gl = new Proxy({
    createTexture: () => ({}),
    uniform1i: (location, value) => uniforms.push([location, value])
  }, { get: (target, key) => key in target ? target[key] : () => {} });
  const output = { getContext: () => gl };
  let panelTouch;
  let destroyed = false;
  class Dumpling {
    constructor() {
      this.locs = { position: 0, texCoord: 1, uAngle: "angle", uSampler: "sampler" };
      this.vbo = {};
    }
    async init(touch) { panelTouch = touch; return output; }
    async start() {
      this.isActive = true;
      panelTouch(10, 20, true);
      panelTouch(0, 0, false);
    }
    async stop() { this.isActive = false; }
    async destroy() { destroyed = true; }
  }
  for (const name of ["start", "stop", "close", "status", "quality", "time"]) {
    controls[name] = {
      on(event, handler) { handlers[name] = handler; return this; },
      prop(key, value) { this[key] = value; return this; },
      val(value) { this.value = value; return this; },
      text(value) { this.value = value; return this; }
    };
  }
  const tab = {
    html() { return this; },
    find(selector) {
      const name = selector.slice(".aquarium-".length);
      return name === "preview" ? [preview] : controls[name];
    }
  };
  let register;
  const button = {
    appendTo() { return this; },
    on(event, callback) { register = callback; return this; },
    tooltip() { return this; }
  };
  function $(selector) {
    if (typeof selector === "string" && selector.startsWith("<button")) return button;
    if (selector === ".tab-content #tab0") return tab;
    return button;
  }
  $.get = async () => "";
  const context = {
    $, Dumpling, apps: [], console, setTimeout, clearTimeout,
    addTab: () => 0, closeTab: () => {}, alert: message => { throw Error(message); },
    requestAnimationFrame(callback) { const id = ++nextFrame; frames.set(id, callback); return id; },
    cancelAnimationFrame(id) { frames.delete(id); }
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../aquarium/aquarium.js"), "utf8"), context);
  context.apps[0]({ model: "8", resX: 320, resY: 180 });
  return { register: () => register.call(button), handlers, controls, bridge, frames, uniforms, feeds,
    destroyed: () => destroyed };
}

test("starts, maps a touch, resets rotation, stops and closes", async () => {
  const f = fixture();
  f.register();
  for (let i = 0; i < 10 && !f.handlers.start; i++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(f.handlers.start, "aquarium finishes loading");
  await f.handlers.start();
  assert.equal(f.bridge.started, true);
  assert.equal(f.feeds.length, 1);
  assert.ok(Math.abs(f.feeds[0][0] - 309 / 320) < 1e-8);
  assert.ok(Math.abs(f.feeds[0][1] - 159 / 180) < 1e-8);
  const frame = f.frames.values().next().value;
  f.frames.clear();
  frame();
  assert.ok(f.uniforms.some(([location, value]) => location === "angle" && value === 0));
  await f.handlers.stop();
  assert.equal(f.bridge.started, false);
  assert.equal(f.frames.size, 0);
  await f.handlers.start();
  await f.handlers.close();
  assert.equal(f.bridge.started, false);
  assert.equal(f.destroyed(), true);
});

test("feeding falls back to the projected water surface", async () => {
  const points = [];
  const tank = {
    ready: Promise.resolve(), resize() {}, frameFront() {}, setLightingHour() {},
    feedAt(point) {
      points.push([point.x, point.y]);
      return Math.abs(point.y - 0.8) < 1e-8 ? 5 : 0;
    }
  };
  const canvas = { addEventListener() {} };
  const context = {
    document: { getElementById: () => canvas },
    addEventListener() {},
    aquariumAssets: { ready: Promise.resolve() },
    loadAquariumFishSkin: async () => {},
    createAquariumScene: () => tank,
    THREE: { Vector2: class { constructor(x, y) { this.x = x; this.y = y; } } },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {}
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../aquarium/tank.js"), "utf8"), context);
  await context.aquariumBridge.ready;
  assert.equal(context.aquariumBridge.feed(0.5, 0.5), 5);
  assert.deepEqual(points[0], [0, 0]);
  assert.equal(context.aquariumBridge.feed(-1, 0.5), 0);
  assert.equal(context.aquariumBridge.feed(NaN, 0.5), 0);
});
