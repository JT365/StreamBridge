const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const context = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../diagnostic/cards.js"), "utf8"), context);
const { rulerLayout } = context.DiagnosticCards;

test("ruler reports the actual displayed marks for different screen sizes", () => {
  for (const [width, height] of [[854, 480], [320, 240]]) {
    for (const edge of ["top", "bottom", "left", "right"]) {
      const { marks, room } = rulerLayout(width, height, edge);
      assert.ok(marks.length >= 2 && room > 0);
      assert.ok(marks.every((mark) => mark >= 2 && mark <= 40 && mark % 2 === 0));
      assert.ok(marks.every((mark, i) => i === 0 || mark > marks[i - 1]));
    }
  }
  assert.ok(rulerLayout(320, 240, "left").marks.length < 20);
});
