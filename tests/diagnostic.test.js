const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { runTest, formatReport } = require("../diagnostic/diagnostic.js");

function fixture() {
  const sent = [];
  const answers = ["yes", "no", "2", "4", "", "2"];
  const transport = {
    rulerMarks: () => [2, 4, 6, 8],
    show: async (type, detail) => { sent.push([type, detail]); }
  };
  return { sent, transport, ask: async () => answers.shift() };
}

test("runs visual checks, measures writes and reports unavailable checks", async () => {
  const { sent, transport, ask } = fixture();
  const report = await runTest(transport, ask, new AbortController().signal, () => {});
  assert.equal(sent.filter(([type]) => type === "speed").length, 8);
  assert.deepEqual(sent.slice(0, 3).map(([type]) => type), ["card", "card", "ruler"]);
  assert.equal(report.find((step) => step.name === "Test card, portrait").result, "FAIL");
  assert.equal(report.find((step) => step.name === "Hidden left edge").result, "SKIP");
  assert.match(report.find((step) => step.name === "Hidden bottom edge").detail, /2-3 px/);
  assert.equal(report.find((step) => step.name === "Brightness / backlight").result, "SKIP");
  assert.match(formatReport("8", 854, 480, report), /RESULT: Problems found/);
});

test("rejects ruler marks that were not displayed", async () => {
  const { transport } = fixture();
  const answers = ["yes", "yes", "3"];
  await assert.rejects(runTest(transport, async () => answers.shift(),
    new AbortController().signal, () => {}), /Invalid ruler mark/);
});

test("cancellation during USB write prevents further questions and sends", async () => {
  const controller = new AbortController();
  let release;
  const pending = new Promise((resolve) => { release = resolve; });
  let writes = 0;
  let questions = 0;
  const transport = { show: async () => { writes++; await pending; } };
  const running = runTest(transport, async () => { questions++; }, controller.signal, () => {});
  controller.abort();
  release();
  await assert.rejects(running, { name: "AbortError" });
  assert.equal(writes, 1);
  assert.equal(questions, 0);
});

for (const streamType of ["RGB565", "RGB565 + restart"]) test(`${streamType} sends each frame once with the expected stream tags`, async () => {
  const elements = {};
  for (const name of ["preview", "status", "question", "report", "stream", "start", "cancel", "close", "copy", "download"]) {
    elements[name] = { addEventListener(event, callback) { this[event] = callback; } };
  }
  let drawn = 0, open;
  const calls = [];
  const ctx = {
    save() {}, restore() {}, translate() {}, rotate() {}, drawImage() {},
    getImageData() { return { data: new Uint8ClampedArray([drawn * 8, 0, 0, 255]) }; }
  };
  elements.preview.getContext = () => ctx;
  elements.report.tagName = "TEXTAREA";
  elements.stream.value = streamType;
  elements.question.replaceChildren = () => {};
  elements.question.append = (...children) => {
    for (const element of children) {
      if (element.textContent === "Yes" || element.textContent === "Next") {
        queueMicrotask(() => element.click());
      }
    }
  };
  const $ = () => ({ appendTo() { return this; }, on(event, callback) { open = callback; }, tooltip() {} });
  $.get = async () => "";
  const context = {
    $, apps: [], addTab: () => 1, closeTab() {},
    document: {
      querySelector: () => ({ querySelector: (selector) => elements[selector.replace(".diagnostic-", "")] }),
      createElement: () => ({
        style: {}, value: "", getContext: () => ctx,
        setAttribute() {},
        addEventListener(event, callback) { this[event] = callback; }
      })
    },
    DiagnosticCards: {
      card(_ctx, _w, _h, label) {
        drawn = label.includes("portrait") ? 2 : label.includes("Speed") ? 4 :
          label.includes("finished") ? 5 : 1;
      },
      ruler() { drawn = 3; },
      rulerLayout() { return { marks: [2, 4] }; }
    },
    AbortController, DOMException, performance,
    setTimeout: (...args) => { const timer = setTimeout(...args); timer.unref(); return timer; },
    clearTimeout, console: { error() {} }
  };
  context.window = context;
  const bp = {
    model: "8", resX: 1, resY: 1, platform: "Test platform", fmver: 7,
    async sendPLHead({ cmdType }) { calls.push(`tag ${cmdType}`); }, async sendSLHead() {},
    async sendMediaData(data) { calls.push(new Uint16Array(data)[0] >> 11); }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("../diagnostic/diagnostic.js"), "utf8"), context);
  context.apps[0](bp);
  open();
  await new Promise(setImmediate);
  elements.start.click();
  await new Promise(setImmediate);
  assert.equal(elements.status.textContent, "Test finished.");
  const frames = [1, 2, 3, 4, 4, 4, 4, 4, 4, 4, 4, 5];
  assert.deepEqual(calls, ["tag 5", ...frames.flatMap((frame, i) =>
    streamType === "RGB565" || i === 0 ? [frame] : ["tag 6", "tag 5", frame])]);
  assert.match(elements.report.value, /Platform: Test platform, firmware 7\n/);
});

test("propagates USB failures instead of reporting success", async () => {
  const transport = { show: async () => { throw new Error("USB disconnected"); } };
  await assert.rejects(runTest(transport, async () => "yes",
    new AbortController().signal, () => {}), /USB disconnected/);
});

test("a cancelled report is not presented as a completed test", () => {
  const report = [{ name: "Test", result: "SKIP", detail: "Cancelled before completion." }];
  assert.match(formatReport("8", 854, 480, report), /RESULT: Test cancelled; checks incomplete/);
});

for (const tagName of ["TEXTAREA", "PRE"]) {
  test(`shows and copies a report with a ${tagName} report element`, async () => {
    const elements = {};
    for (const name of ["preview", "status", "question", "report", "stream", "start", "cancel", "close", "copy", "download"]) {
      elements[name] = {
        tagName: name === "report" ? tagName : "DIV",
        addEventListener(event, callback) { this[event] = callback; }
      };
    }
    const container = { querySelector: (selector) => elements[selector.replace(".diagnostic-", "")] };
    let open, requested, copied;
    const $ = () => ({
      appendTo() { return this; },
      on(event, callback) { open = callback; },
      tooltip() {}
    });
    $.get = async (url) => { requested = url; return ""; };
    const context = {
      $, apps: [], addTab: () => 1, closeTab() {},
      document: { querySelector: () => container, createElement: () => ({ getContext: () => null }) },
      navigator: { clipboard: { async writeText(text) { copied = text; } } },
      AbortController, console: { error() {} }, setTimeout
    };
    elements.stream.value = "Write-through";
    elements.preview.getContext = () => null;
    context.window = context;
    vm.runInNewContext(fs.readFileSync(require.resolve("../diagnostic/diagnostic.js"), "utf8"), context);
    context.apps[0]({ model: "8", resX: 1920, resY: 480 });
    open();
    await new Promise(setImmediate);
    elements.start.click();
    await new Promise(setImmediate);
    await elements.copy.click();
    const displayed = tagName === "TEXTAREA" ? elements.report.value : elements.report.textContent;
    assert.match(displayed, /\[FAIL\] Test: Canvas 2D is unavailable/);
    assert.equal(displayed, copied);
    assert.equal(requested, "diagnostic/panel.html?v=6");
  });
}

for (const [streamType, model, tag, dimensions, rotated, failure] of [
  ["Write-through", "8", "image/x-raw, format=BGR16", [2, 4], true, "frame"],
  ["Write-through", "5", "image/x-raw, format=BGR16", [4, 2], false, "frame"],
  ["RGB565", "8", "video/x-raw, format=RGB16", [4, 2], false, "frame"],
  ["image/png", "8", "image/png", null, false, "frame"],
  ["image/jpeg", "8", "image/jpeg", null, false, "frame"],
  ["image/jpeg", "8", "image/jpeg", null, false, "encode"],
  ["image/jpeg", "8", "image/jpeg", null, false, "fallback"],
  ["Write-through", "8", "image/x-raw, format=BGR16", [2, 4], true, "tag"],
  ["Write-through", "unknown", null, null, false, "unknown"]
]) {
  test(`${streamType} model ${model} handles ${failure} failure`, async () => {
    const elements = {};
    for (const name of ["preview", "status", "question", "report", "stream", "start", "cancel", "close", "copy", "download"]) {
      elements[name] = { addEventListener(event, callback) { this[event] = callback; } };
    }
    elements.report.tagName = "TEXTAREA";
    elements.stream.value = streamType;
    const rotations = [];
    const pixels = new Uint8ClampedArray(4 * 4 * 2);
    pixels.set([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255]);
    const ctx = {
      save() {}, restore() {}, translate() {}, drawImage() {},
      rotate(angle) { rotations.push(angle); },
      getImageData() { return { data: pixels }; }
    };
    elements.preview.getContext = () => ctx;
    const encoded = streamType.startsWith("image/");
    const encodes = [];
    elements.preview.toBlob = (callback, type) => {
      encodes.push(type);
      callback(failure === "encode" ? null : {
        type: failure === "fallback" ? "image/png" : type,
        async arrayBuffer() { return new Uint8Array([0x12, 0x34]).buffer; }
      });
    };
    const container = { querySelector: (selector) => elements[selector.replace(".diagnostic-", "")] };
    let open;
    const tags = [], commands = [], frames = [];
    const $ = () => ({ appendTo() { return this; }, on(event, callback) { open = callback; }, tooltip() {} });
    $.get = async () => "";
    const bp = {
      model, resX: 4, resY: 2,
      async sendSLHead(command) { commands.push(command); },
      async sendPLHead({ fmtStr }) {
        tags.push(fmtStr);
        if (failure === "tag") throw new Error("USB disconnected");
      },
      async sendMediaData(data, ...size) {
        frames.push({ bytes: Array.from(new Uint8Array(data)), size });
        throw new Error("USB disconnected");
      }
    };
    const context = {
      $, apps: [], addTab: () => 1, closeTab() {},
      document: { querySelector: () => container, createElement: () => ({ getContext: () => ctx }) },
      DiagnosticCards: { card() {}, rulerLayout() {} },
      Dumpling: class { constructor() { throw new Error("Unexpected Dumpling dependency"); } },
      AbortController, console: { error() {} }, setTimeout
    };
    context.window = context;
    vm.runInNewContext(fs.readFileSync(require.resolve("../diagnostic/diagnostic.js"), "utf8"), context);
    context.apps[0](bp);
    open();
    await new Promise(setImmediate);
    elements.start.click();
    assert.equal(elements.stream.disabled, true);
    await new Promise(setImmediate);
    assert.equal(elements.stream.disabled, false);
    if (failure !== "unknown") {
      assert.equal(tags[0], encoded ? tag : `${tag}, width=${dimensions[0]}, height=${dimensions[1]}, framerate=0/1`);
    } else {
      assert.equal(tags.length, 0);
    }
    if (failure === "frame") {
      assert.deepEqual(frames[0].bytes.slice(0, encoded ? 2 : 6),
        encoded ? [0x12, 0x34] : [0x00, 0xf8, 0xe0, 0x07, 0x1f, 0x00]);
      assert.deepEqual(frames[0].size, streamType === "Write-through" ? dimensions : []);
    } else {
      assert.equal(frames.length, 0);
    }
    if (encoded) assert.deepEqual(encodes, [streamType]);
    assert.equal(rotations.length, failure === "frame" && rotated ? 1 : 0);
    if (failure === "frame" && rotated) assert.equal(rotations[0], -Math.PI / 2);
    const expectedCommands = failure === "unknown" ? [] : streamType === "Write-through" ? [18, 2] : [2];
    assert.deepEqual(commands.map((command) => command.cmdType), expectedCommands);
    if (streamType === "Write-through" && failure !== "unknown") {
      const settings = new DataView(commands[0].ab);
      assert.equal(settings.getUint32(20, true), 0x80001);
      assert.equal(settings.getUint32(24, true), 9);
    }
    assert.ok(elements.report.value.includes(`Stream type: ${streamType}\n`));
    const message = failure === "unknown" ? /Unknown Write-through orientation/ :
      failure === "encode" ? /Could not encode image\/jpeg frame/ :
        failure === "fallback" ? /Browser does not support image\/jpeg encoding/ : /USB disconnected/;
    assert.match(elements.report.value, message);
  });
}

for (const streamType of ["image/png", "image/jpeg"]) {
  test(`${streamType} sends consecutive encoded images under one stream tag`, async () => {
    const elements = {};
    for (const name of ["preview", "status", "question", "report", "stream", "start", "cancel", "close", "copy", "download"]) {
      elements[name] = { addEventListener(event, callback) { this[event] = callback; } };
    }
    const ctx = { save() {}, translate() {}, rotate() {}, drawImage() {}, restore() {} };
    elements.preview.getContext = () => ctx;
    elements.preview.toBlob = (callback, type) => callback({
      type, async arrayBuffer() { return new Uint8Array([0x12, 0x34]).buffer; }
    });
    elements.report.tagName = "TEXTAREA";
    elements.stream.value = streamType;
    elements.question.replaceChildren = () => {};
    elements.question.append = (element) => {
      if (element.textContent === "Yes") queueMicrotask(() => element.click());
    };
    const events = [];
    let open;
    const $ = () => ({ appendTo() { return this; }, on(event, callback) { open = callback; }, tooltip() {} });
    $.get = async () => "";
    const context = {
      $, apps: [], addTab: () => 1, closeTab() {},
      document: {
        querySelector: () => ({ querySelector: (selector) => elements[selector.replace(".diagnostic-", "")] }),
        createElement: () => ({
          style: {}, getContext: () => ctx,
          addEventListener(event, callback) { this[event] = callback; }
        })
      },
      DiagnosticCards: { card() {} }, AbortController, setTimeout, clearTimeout,
      console: { error() {} }
    };
    context.window = context;
    const bp = {
      model: "8", resX: 4, resY: 2,
      async sendPLHead({ fmtStr }) { events.push(fmtStr); },
      async sendSLHead({ cmdType }) { events.push(cmdType); },
      async sendMediaData(data) {
        events.push(Array.from(new Uint8Array(data)));
        if (events.length === 3) throw new Error("Stop after two frames");
      }
    };
    vm.runInNewContext(fs.readFileSync(require.resolve("../diagnostic/diagnostic.js"), "utf8"), context);
    context.apps[0](bp);
    open();
    await new Promise(setImmediate);
    elements.start.click();
    await new Promise(setImmediate);
    assert.deepEqual(events, [streamType, [0x12, 0x34], [0x12, 0x34], 2]);
    assert.match(elements.report.value, /Stop after two frames/);
  });
}
