// Adapted from Libre Panel's doctor cards, GPL-3.0; see README.md.
(function (root) {
  "use strict";

  function card(ctx, width, height, subtitle) {
    const unit = Math.max(8, Math.floor(Math.min(width, height) / 12));
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "white";
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, width - 4, height - 4);
    ctx.strokeStyle = "#ffd400";
    ctx.lineWidth = 2;
    ctx.strokeRect(11, 11, width - 22, height - 22);
    ctx.fillStyle = "white";
    ctx.font = `${Math.max(8, unit / 2)}px sans-serif`;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText("TOP LEFT", unit, unit);
    ctx.textAlign = "right";
    ctx.fillText("TOP RIGHT", width - unit, unit);
    ctx.textBaseline = "bottom";
    ctx.textAlign = "left";
    ctx.fillText("BOTTOM LEFT", unit, height - unit);
    ctx.textAlign = "right";
    ctx.fillText("BOTTOM RIGHT", width - unit, height - unit);
    ctx.beginPath();
    ctx.moveTo(width / 2, unit);
    ctx.lineTo(width / 2 - unit / 2, unit * 1.5);
    ctx.lineTo(width / 2 + unit / 2, unit * 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("UP", width / 2, unit * 1.5 + 4);
    ctx.textBaseline = "middle";
    ctx.font = `${unit}px sans-serif`;
    ctx.fillText("Panel test", width / 2, height / 2 - unit);
    ctx.font = `${Math.max(8, unit / 2)}px sans-serif`;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(subtitle, width / 2, height / 2);
    const box = Math.max(6, unit / 2);
    ["RED", "GREEN", "BLUE", "WHITE"].forEach((label, index) => {
      const x = width / 2 + (index - 1.5) * box * 3;
      const y = height / 2 + unit / 2;
      ctx.fillStyle = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"][index];
      ctx.fillRect(x - box / 2, y, box, box);
      ctx.fillStyle = "white";
      ctx.font = `${Math.max(8, unit / 3)}px sans-serif`;
      ctx.textBaseline = "top";
      ctx.fillText(label, x, y + box + 2);
    });
    const rampWidth = Math.min(width - 2 * unit, 16 * unit);
    const rampY = height / 2 + unit / 2 + box + unit;
    if (rampY + unit / 2 < height - unit) {
      for (let i = 0; i < 16; i++) {
        const value = Math.round(i * 255 / 15);
        ctx.fillStyle = `rgb(${value},${value},${value})`;
        ctx.fillRect(width / 2 - rampWidth / 2 + i * rampWidth / 16, rampY,
          Math.ceil(rampWidth / 16), unit / 2);
      }
    }
  }

  function rulerLayout(width, height, edge) {
    const size = Math.max(12, Math.min(20, Math.floor(Math.min(width, height) / 20)));
    const inset = 52;
    const horizontal = edge === "top" || edge === "bottom";
    const along = horizontal ? width : height;
    const shiftHorizontal = size * 1.2;
    const shiftVertical = size * 1.8;
    const clear = horizontal
      ? inset + shiftVertical + size * 1.6 + size / 2
      : inset + shiftHorizontal + size + size / 2;
    const margin = Math.min(clear, Math.floor(along / 4));
    const need = size * (horizontal ? 1.6 : 1.1);
    let marks = Array.from({ length: 20 }, (_, i) => (i + 1) * 2);
    let room, rows;
    while (true) {
      room = (along - 2 * margin) / marks.length;
      rows = room >= need ? 1 : 2;
      if (room * rows >= need || marks.length <= 2) break;
      marks = marks.filter((_, i) => i % 2 === 1);
    }
    return { size, inset, horizontal, shiftHorizontal, shiftVertical, margin, marks, room, rows };
  }

  function ruler(ctx, width, height) {
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, width, height);
    const size = Math.max(12, Math.min(20, Math.floor(Math.min(width, height) / 20)));
    const inset = 52;
    const thick = Math.max(4, Math.floor(size / 3));
    for (const edge of ["top", "bottom", "left", "right"]) {
      const { horizontal, shiftHorizontal, shiftVertical, margin, marks, room, rows } =
        rulerLayout(width, height, edge);
      marks.forEach((value, i) => {
        const pos = Math.round(margin + (i + 0.5) * room);
        const label = inset + (i % rows) * (horizontal ? shiftHorizontal : shiftVertical);
        ctx.fillStyle = "#ffd400";
        if (edge === "top") ctx.fillRect(pos - thick / 2, 0, thick, value);
        if (edge === "bottom") ctx.fillRect(pos - thick / 2, height - value, thick, value);
        if (edge === "left") ctx.fillRect(0, pos - thick / 2, value, thick);
        if (edge === "right") ctx.fillRect(width - value, pos - thick / 2, value, thick);
        ctx.fillStyle = "white";
        ctx.font = `${size}px sans-serif`;
        ctx.textAlign = horizontal ? "center" : edge === "left" ? "left" : "right";
        ctx.textBaseline = horizontal ? (edge === "top" ? "top" : "bottom") : "middle";
        ctx.fillText(String(value), horizontal ? pos : edge === "left" ? label : width - label,
          horizontal ? (edge === "top" ? label : height - label) : pos);
      });
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "white";
    ctx.font = `bold ${size * 1.5}px sans-serif`;
    ctx.fillText("RULER", width / 2, height / 2 - size);
    ctx.font = `${size}px sans-serif`;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText("Smallest visible yellow bar on each edge", width / 2, height / 2 + size,
      Math.max(1, width - inset * 4));
  }
  root.DiagnosticCards = { card, ruler, rulerLayout };
})(typeof window === "undefined" ? globalThis : window);
