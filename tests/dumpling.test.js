const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const source = fs.readFileSync(path.join(__dirname, "../dumpling.js"), "utf8");
const errors = [];
const context = {
  Uint8Array, Uint16Array, Uint32Array, DataView, ArrayBuffer, Promise, AbortController,
  console: { error: (...args) => errors.push(args), log() {} },
  setTimeout() { return 1; },
  clearTimeout() {}
};
vm.runInNewContext(source + "\nglobalThis.Dumpling = Dumpling;", context);
const Dumpling = context.Dumpling;

function fixture() {
  const pending = [];
  const device = {
    model: "8", resX: 2, resY: 1,
    sendMediaData(frame, width, height) {
      return new Promise((resolve, reject) => pending.push({ frame, width, height, resolve, reject }));
    }
  };
  const gl = new Proxy({}, { get: () => () => {} });
  const dmp = new Dumpling(device);
  Object.assign(dmp, {
    isActive: true, currentRotation: 90, outW: 1, outH: 2,
    gl, srcTexture: {}, rotFbo: {}, program: {}, locs: {}, vbo: {},
    pixelBuffer: new Uint8Array(8), buffer: new Uint16Array(2)
  });
  let version = 0;
  dmp._convertTo565Flip = () => dmp.buffer.fill(++version);
  return { dmp, pending };
}

test("rotated frames never queue or overwrite the in-flight buffer", async () => {
  const { dmp, pending } = fixture();
  dmp._renderLoop();
  await Promise.resolve();
  assert.equal(pending.length, 1);
  assert.deepEqual([...new Uint16Array(pending[0].frame)], [1, 1]);
  dmp._renderLoop();
  dmp._renderLoop();
  assert.equal(pending.length, 1);
  assert.deepEqual([...new Uint16Array(pending[0].frame)], [1, 1]);
  pending[0].resolve();
  await dmp.rotatedSend;
  dmp._renderLoop();
  await Promise.resolve();
  assert.equal(pending.length, 2);
  assert.deepEqual([...new Uint16Array(pending[1].frame)], [2, 2]);
  const stopped = dmp.stop();
  assert.equal(dmp.isActive, false);
  pending[1].resolve();
  await stopped;
  dmp._renderLoop();
  assert.equal(pending.length, 2);
});

test("failed sends are reported and do not leave the sender busy", async () => {
  const { dmp, pending } = fixture();
  dmp._renderLoop();
  await Promise.resolve();
  pending[0].reject(new Error("USB disconnected"));
  await dmp.rotatedSend;
  assert.equal(dmp.rotatedSend, null);
  assert.match(errors.at(-1)[1].message, /USB disconnected/);
  await dmp.stop();
});
