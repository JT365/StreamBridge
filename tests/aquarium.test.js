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
  const added = [];
  const bridge = {
    ready: Promise.resolve(), canvas: {},
    start() { this.started = true; },
    stop() { this.started = false; },
    feed(x, y) { feeds.push([x, y]); return 5; },
    qualityMode: "auto", quality() {}, lighting() {},
    async add(kind, type) {
      added.push([kind, type]);
      if (type === "broken") throw new Error("load failed");
      return type !== "full";
    }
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
    }
    async stop() { this.isActive = false; }
    async destroy() { destroyed = true; }
  }
  for (const name of ["start", "stop", "close", "status", "quality", "time", "add", "fish", "plant", "stone"]) {
    controls[name] = {
      on(event, handler) { handlers[name] = handler; return this; },
      prop(key, value) { this[key] = value; return this; },
      val(value) { if (value === undefined) return this.value; this.value = value; return this; },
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
    $, Dumpling, apps: [], console: { error() {} }, setTimeout, clearTimeout,
    addTab: () => 0, closeTab: () => {}, alert: message => { throw Error(message); },
    requestAnimationFrame(callback) { const id = ++nextFrame; frames.set(id, callback); return id; },
    cancelAnimationFrame(id) { frames.delete(id); }
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../aquarium/aquarium.js"), "utf8"), context);
  context.apps[0]({ model: "8", resX: 320, resY: 180 });
  return { register: () => register.call(button), handlers, controls, bridge, frames, uniforms, feeds, added,
    touch: (...args) => panelTouch(...args),
    destroyed: () => destroyed };
}

test("starts, maps a touch, resets rotation, stops and closes", async () => {
  const f = fixture();
  f.register();
  for (let i = 0; i < 10 && !f.handlers.start; i++) await new Promise(resolve => setImmediate(resolve));
  assert.ok(f.handlers.start, "aquarium finishes loading");
  await f.handlers.start();
  assert.equal(f.bridge.started, true);
  f.controls.fish.val("guppy");
  await f.handlers.add.call({ dataset: { kind: "fish" } });
  assert.deepEqual(f.added[0], ["fish", "guppy"]);
  assert.equal(f.controls.status.value, "已添加。");
  f.controls.plant.val("full");
  await f.handlers.add.call({ dataset: { kind: "plant" } });
  assert.equal(f.controls.status.value, "缸内没有合适的空位。");
  f.controls.stone.val("broken");
  await f.handlers.add.call({ dataset: { kind: "stone" } });
  assert.match(f.controls.status.value, /load failed/);
  assert.equal(f.controls.close.disabled, false);
  f.touch(10, 20, true);
  assert.equal(f.feeds.length, 1);
  f.touch(12, 22, true);
  assert.equal(f.feeds.length, 1);
  f.touch(0, 0, false);
  f.touch(10, 20, true);
  assert.equal(f.feeds.length, 2);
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
  const additions = [];
  let marker;
  const renderer = { autoClear: true, render() {} };
  const tank = {
    ready: Promise.resolve(), resize() {}, frameFront() {}, setLightingHour() {},
    renderer,
    addFish(type) { additions.push(["fish", type]); return true; },
    addDecor(kind, type) { additions.push([kind, type]); return true; },
    feedAt(point) {
      points.push([point.x, point.y]);
      return Math.abs(point.y - 0.8) < 1e-8 ? 5 : 0;
    }
  };
  const canvas = { width: 320, height: 180, addEventListener() {} };
  const context = {
    document: { getElementById: () => canvas },
    addEventListener() {},
    aquariumAssets: { ready: Promise.resolve(), async ensure(kind, type) { additions.push(["ensure", kind, type]); } },
    loadAquariumFishSkin: async () => {},
    createAquariumScene: () => tank,
    THREE: {
      Vector2: class { constructor(x, y) { this.x = x; this.y = y; } },
      Scene: class { add() {} },
      OrthographicCamera: class { position = {}; },
      RingGeometry: class {},
      MeshBasicMaterial: class {},
      Mesh: class {
        constructor() {
          marker = this;
          this.position = { set(...args) { marker.pos = args; } };
          this.scale = { set(...args) { marker.size = args; } };
        }
      }
    },
    performance: { now: () => 10 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {}
  };
  context.window = context;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../aquarium/tank.js"), "utf8"), context);
  await context.aquariumBridge.ready;
  assert.equal(context.aquariumBridge.feed(0.5, 0.5), 5);
  assert.deepEqual(points[0], [0, 0]);
  assert.deepEqual(marker.pos, [0, 0, 0]);
  tank.feedAt = point => Math.abs(point.x) < 0.01 && Math.abs(point.y - 0.8) < 1e-8 ? 5 : 0;
  assert.equal(context.aquariumBridge.feed(0, 0.5), 5);
  assert.deepEqual(marker.pos, [-1, 0, 0]);
  assert.equal(context.aquariumBridge.feed(-1, 0.5), 0);
  assert.equal(context.aquariumBridge.feed(NaN, 0.5), 0);
  assert.equal(await context.aquariumBridge.add("fish", "guppy"), true);
  assert.deepEqual(additions.slice(-2), [["ensure", "fish", "guppy"], ["fish", "guppy"]]);
  assert.equal(await context.aquariumBridge.add("stone", "original"), true);
  assert.deepEqual(additions.slice(-2), [["ensure", "stone", "original"], ["stone", "original"]]);
  await assert.rejects(context.aquariumBridge.add("invalid", "original"), /Unknown item category/);
});

test("fish detects distant food, approaches and eats it", () => {
  class Group {
    add() {}
    remove() {}
  }
  class Mesh {
    constructor() {
      this.scale = { set() {} };
      this.position = { set() {} };
    }
  }
  const context = {
    THREE: {
      IcosahedronGeometry: class {},
      MeshStandardMaterial: class {},
      Group, Mesh,
      MathUtils: { clamp: (value, min, max) => Math.max(min, Math.min(max, value)) }
    }
  };
  for (const [file, name] of [["fish-food", "createAquariumFood"], ["fish-motion", "createFishMotion"]]) {
    const source = fs.readFileSync(path.join(__dirname, `../aquarium/${file}.js`), "utf8");
    vm.runInNewContext(`${source}\nglobalThis.${name} = ${name};`, context);
  }
  const environment = {
    bounds: { minX: -0.71, maxX: 0.71, minZ: -0.29, maxZ: 0.29 },
    waterLevel: 0.588, groundHeight: () => 0.05, stones: () => []
  };
  const food = context.createAquariumFood({ ...environment, scene: new Group() });
  assert.equal(food.drop(0, 0), 5);
  const motion = context.createFishMotion({
    ...environment, fishSpecs: [], food: food.points, eat: food.eat
  });
  const fish = motion.addFish(
    { species: "guppy", length: 0.046, height: 0.023, speed: 0.063, seed: 1 },
    { x: 0.3, y: 0.3, z: 0 }
  );
  const initialDistance = Math.hypot(fish.x, fish.y - food.points()[0].y, fish.z);
  assert.ok(initialDistance > 0.235);
  motion.update(1 / 60);
  assert.notEqual(fish.foodId, null);
  for (let i = 0; i < 2 * 60; i++) {
    food.update(1 / 60);
    motion.update(1 / 60);
  }
  assert.ok(Math.hypot(fish.x, fish.y - food.points()[0].y, fish.z) < initialDistance);
  for (let i = 0; i < 13 * 60 && food.points().length === 5; i++) {
    food.update(1 / 60);
    motion.update(1 / 60);
  }
  assert.ok(food.points().length < 5, "a fish consumes food rather than merely spawning it");
});

test("fish placement retries away from an unusable position and reports impossible initial placement", () => {
  const context = {};
  const source = fs.readFileSync(path.join(__dirname, "../aquarium/fish-motion.js"), "utf8");
  vm.runInNewContext(`${source}\nglobalThis.createFishMotion = createFishMotion;`, context);
  const spec = { length: 0.08, height: 0.03, speed: 0.06, seed: 1 };
  const environment = {
    bounds: { minX: -0.71, maxX: 0.71, minZ: -0.29, maxZ: 0.29 },
    waterLevel: 0.588, groundHeight: x => x < 0 ? null : 0.05, stones: () => []
  };
  const motion = context.createFishMotion({ ...environment, fishSpecs: [] });
  const fish = motion.addFish(spec, { x: -0.6, y: 0.3, z: 0 });
  assert.ok(fish);
  assert.ok(fish.x > 0.1);
  assert.throws(() => context.createFishMotion({
    ...environment, groundHeight: () => null, fishSpecs: [spec]
  }), /Could not place an initial aquarium fish/);
});
