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
      document: { querySelector: () => container },
      Dumpling: class { async init() { return null; } },
      navigator: { clipboard: { async writeText(text) { copied = text; } } },
      AbortController, console: { error() {} }, setTimeout
    };
    context.window = context;
    vm.runInNewContext(fs.readFileSync(require.resolve("../diagnostic/diagnostic.js"), "utf8"), context);
    context.apps[0]({ model: "8", resX: 1920, resY: 480 });
    open();
    await new Promise(setImmediate);
    elements.start.click();
    await new Promise(setImmediate);
    await elements.copy.click();
    const displayed = tagName === "TEXTAREA" ? elements.report.value : elements.report.textContent;
    assert.match(displayed, /\[FAIL\] Test: Could not initialize the panel/);
    assert.equal(displayed, copied);
    assert.equal(requested, "diagnostic/panel.html?v=3");
  });
}

for (const [streamType, tag] of [["Write-through", "image/x-raw, format=BGR16"], ["RGB565", "video/x-raw, format=RGB16"]]) {
  test(`${streamType} selects its PanelLink tag and is reported`, async () => {
    const elements = {};
    for (const name of ["preview", "status", "question", "report", "stream", "start", "cancel", "close", "copy", "download"]) {
      elements[name] = { addEventListener(event, callback) { this[event] = callback; } };
    }
    elements.report.tagName = "TEXTAREA";
    elements.stream.value = streamType;
    elements.preview.getContext = () => ({});
    const container = { querySelector: (selector) => elements[selector.replace(".diagnostic-", "")] };
    let open;
    const tags = [];
    const $ = () => ({ appendTo() { return this; }, on(event, callback) { open = callback; }, tooltip() {} });
    $.get = async () => "";
    const bp = {
      model: "8", resX: 4, resY: 2,
      async sendPLHead({ fmtStr }) { tags.push(fmtStr); throw new Error("stop after tag"); }
    };
    const context = {
      $, apps: [], addTab: () => 1, closeTab() {},
      document: { querySelector: () => container, createElement: () => ({}) },
      // Write-through announces its tag inside Dumpling.init().
      Dumpling: class {
        async init() {
          await bp.sendPLHead({ fmtStr: "image/x-raw, format=BGR16" });
        }
      },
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
    assert.ok(tags[0].startsWith(tag));
    assert.ok(elements.report.value.includes(`Stream type: ${streamType}\n`));
  });
}
