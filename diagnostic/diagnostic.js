// Panel test workflow adapted from Libre Panel, GPL-3.0; see README.md.
(function (root) {
  "use strict";

  function cancelled(signal) {
    if (signal.aborted) throw new DOMException("Test cancelled", "AbortError");
  }

  function resultText(report) {
    const failed = report.some((step) => step.result === "FAIL");
    const incomplete = report.some((step) => step.name === "Test" && step.result === "SKIP");
    const skipped = report.some((step) => step.result === "SKIP");
    return failed ? "Problems found" : incomplete ? "Test cancelled; checks incomplete" :
      skipped ? "No problems found, but some checks were skipped" : "All checks passed";
  }

  function formatReport(model, width, height, report, streamType) {
    return [
      "StreamBridge panel test",
      `Panel: ${model} (${width} x ${height})`,
      `Stream type: ${streamType}`,
      "",
      ...report.map((step) => `[${step.result}] ${step.name}: ${step.detail}`),
      "",
      `RESULT: ${resultText(report)}`
    ].join("\n");
  }

  async function runTest(transport, ask, signal, progress) {
    const report = [];
    const add = (name, result, detail) => {
      report.push({ name, result, detail });
      progress(report);
    };
    const send = async (type, detail) => {
      cancelled(signal);
      await transport.show(type, detail);
      cancelled(signal);
    };
    const question = async (type, text, options) => {
      cancelled(signal);
      const answer = await ask(type, text, options, signal);
      cancelled(signal);
      return answer;
    };

    add("Environment", "INFO", "Browser-only test; uses the already selected panel.");
    add("System and sensor checks", "SKIP", "Native OS services, drivers and sensor readings are unavailable in this browser test.");
    for (const orientation of ["landscape", "portrait"]) {
      await send("card", orientation);
      const answer = await question("confirm",
        `${orientation === "portrait" ? "The portrait card is sideways; turn your head or panel to inspect it. " : ""}Is the white frame visible on all four edges, UP at the top, text readable and RED/GREEN/BLUE correct?`);
      add(`Test card, ${orientation}`, answer === "yes" ? "OK" : answer === "no" ? "FAIL" : "SKIP",
        answer === "yes" ? "Confirmed visually." : answer === "no" ? "Not as expected." : "Not checked.");
    }

    await send("ruler");
    for (const edge of ["top", "bottom", "left", "right"]) {
      const marks = transport.rulerMarks(edge);
      const answer = await question("number", `${edge.toUpperCase()} edge: enter the smallest visible yellow bar number (${marks.join(", ")}), or leave blank if unsure.`, marks);
      const value = answer === "" ? null : Number(answer);
      if (value !== null && !marks.includes(value)) throw new Error(`Invalid ruler mark: ${answer}`);
      const previous = value === null ? null : (marks[marks.indexOf(value) - 1] || 0);
      add(`Hidden ${edge} edge`, value === null ? "SKIP" : "INFO",
        value === null ? "Not measured." : `First visible mark: ${value} px; estimated hidden area ${previous}-${value - 1} px.`);
    }

    add("Brightness / backlight", "SKIP", "No verified BeadaPanel brightness control is exposed by this test; the backlight was not changed.");
    const times = [];
    for (let i = 0; i < 8; i++) {
      cancelled(signal);
      const start = performance.now();
      await send("speed", String(i % 2 + 1));
      times.push(performance.now() - start);
      if (times.length >= 2 && times.reduce((a, b) => a + b, 0) >= 20000) break;
    }
    const average = times.reduce((a, b) => a + b, 0) / times.length;
    add(`Speed (${times.length} full frames)`, "INFO",
      `${average.toFixed(1)} ms/frame, ${(1000 / average).toFixed(1)} fps, worst ${Math.max(...times).toFixed(1)} ms. Includes drawing, conversion and USB write; not display latency.`);
    add("Close and reconnect", "SKIP", "Not attempted: reconnecting may interrupt other StreamBridge tabs.");
    add("Native driver / video mode", "SKIP", "Libre Panel-specific native driver and video checks are not available.");
    await send("finished");
    return report;
  }

  root.PanelDiagnostic = { runTest, formatReport };
  if (typeof module !== "undefined" && module.exports) module.exports = root.PanelDiagnostic;
})(typeof window === "undefined" ? globalThis : window);

(function () {
  "use strict";
  if (typeof window === "undefined") return;
  let opened = false;

  function drawTestImage(bp, ctx, portrait, type, detail) {
    if (type === "ruler") DiagnosticCards.ruler(ctx, bp.resX, bp.resY);
    else if (type === "card" && detail === "portrait") {
      DiagnosticCards.card(portrait.getContext("2d"), portrait.width, portrait.height,
        `${bp.model} - portrait`);
      ctx.save();
      ctx.translate(bp.resX, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(portrait, 0, 0);
      ctx.restore();
    } else {
      DiagnosticCards.card(ctx, bp.resX, bp.resY,
        type === "speed" ? `Speed test - frame ${detail}` :
          type === "finished" ? "Test finished" : `${bp.model} - landscape`);
    }
  }

  async function sendFrame(bp, ...frame) {
    const result = await bp.sendMediaData(...frame);
    if (result && result.status && result.status !== "ok") {
      throw new Error(`USB write failed: ${result.status}`);
    }
  }

  function createSurfaces(bp, canvas) {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const portrait = document.createElement("canvas");
    portrait.width = bp.resY;
    portrait.height = bp.resX;
    return { ctx, portrait };
  }

  // Same PanelLink video tag and native orientation as the clock wall.
  async function createRgb565Transport(bp, canvas) {
    const converter = new Dumpling(bp);
    const { ctx, portrait } = createSurfaces(bp, canvas);
    await bp.sendPLHead({
      cmdType: 5,
      fmtStr: `video/x-raw, format=RGB16, width=${bp.resX}, height=${bp.resY}, framerate=0/1`
    });
    return {
      rulerMarks(edge) {
        return DiagnosticCards.rulerLayout(bp.resX, bp.resY, edge).marks;
      },
      async show(type, detail) {
        drawTestImage(bp, ctx, portrait, type, detail);
        converter._fastConvertTo565(ctx.getImageData(0, 0, bp.resX, bp.resY).data, bp.resX, bp.resY);
        await sendFrame(bp, converter.buffer.buffer);
      },
      async close() {
        await converter.destroy();
      }
    };
  }

  async function createWriteThroughTransport(bp, canvas) {
    const dmp = new Dumpling(bp);
    const output = await dmp.init();
    if (!output) throw new Error("Could not initialize the panel.");
    const gl = output.getContext("webgl2", { preserveDrawingBuffer: true }) ||
      output.getContext("webgl", { preserveDrawingBuffer: true });
    if (!gl) {
      await dmp.destroy();
      throw new Error("WebGL is unavailable.");
    }
    let texture;
    try {
      dmp.initWebGL(gl, bp.resX, bp.resY);
      texture = gl.createTexture();
      if (!texture) throw new Error("Could not create the display texture.");
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } catch (error) {
      try {
        await dmp.destroy();
      } catch (cleanupError) {
        console.error("Could not release panel after initialization error:", cleanupError);
      }
      throw error;
    }
    const { ctx, portrait } = createSurfaces(bp, canvas);

    return {
      rulerMarks(edge) {
        return DiagnosticCards.rulerLayout(bp.resX, bp.resY, edge).marks;
      },
      async show(type, detail) {
        drawTestImage(bp, ctx, portrait, type, detail);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, bp.resX, bp.resY);
        gl.useProgram(dmp.program);
        gl.uniform1i(dmp.locs.uAngle, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, dmp.vbo.posBuf);
        gl.enableVertexAttribArray(dmp.locs.position);
        gl.vertexAttribPointer(dmp.locs.position, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, dmp.vbo.texBuf);
        gl.enableVertexAttribArray(dmp.locs.texCoord);
        gl.vertexAttribPointer(dmp.locs.texCoord, 2, gl.FLOAT, false, 0, 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
        gl.uniform1i(dmp.locs.uSampler, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        const rotated = dmp.currentRotation === 90 || dmp.currentRotation === 270;
        if (rotated) {
          gl.bindTexture(gl.TEXTURE_2D, dmp.srcTexture);
          gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, bp.resX, bp.resY);
          gl.uniform1i(dmp.locs.uAngle, dmp.currentRotation);
          gl.bindTexture(gl.TEXTURE_2D, dmp.srcTexture);
          gl.bindFramebuffer(gl.FRAMEBUFFER, dmp.rotFbo);
          gl.viewport(0, 0, dmp.outW, dmp.outH);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
        gl.readPixels(0, 0, dmp.outW, dmp.outH, gl.RGBA, gl.UNSIGNED_BYTE, dmp.pixelBuffer);
        dmp._convertTo565Flip(dmp.pixelBuffer, dmp.outW, dmp.outH);
        await sendFrame(bp, dmp.buffer.buffer, dmp.outW, dmp.outH);
      },
      async close() {
        gl.deleteTexture(texture);
        gl.deleteTexture(dmp.srcTexture);
        gl.deleteTexture(dmp.rotTexture);
        gl.deleteFramebuffer(dmp.rotFbo);
        gl.deleteBuffer(dmp.vbo.posBuf);
        gl.deleteBuffer(dmp.vbo.texBuf);
        gl.deleteProgram(dmp.program);
        await dmp.destroy();
      }
    };
  }

  async function open(bp) {
    if (opened) {
      alert("Close the existing panel test first.");
      return;
    }
    opened = true;
    const tab = addTab(`Model ${bp.model} Panel test`);
    const container = document.querySelector(`.tab-content #tab${tab}`);
    try {
      container.innerHTML = await $.get("diagnostic/panel.html?v=3");
      const get = (selector) => container.querySelector(selector);
      const canvas = get(".diagnostic-preview");
      canvas.width = bp.resX;
      canvas.height = bp.resY;
      const status = get(".diagnostic-status");
      const question = get(".diagnostic-question");
      const display = get(".diagnostic-report");
      const stream = get(".diagnostic-stream");
      const start = get(".diagnostic-start");
      const cancel = get(".diagnostic-cancel");
      const close = get(".diagnostic-close");
      const copy = get(".diagnostic-copy");
      const download = get(".diagnostic-download");
      let controller = null;
      let operation = null;
      let report = [];
      let reportText = "";
      let streamType = "";
      let closing = false;

      function setRunning(running) {
        start.hidden = copy.hidden = download.hidden = close.hidden = running;
        cancel.hidden = !running;
        stream.disabled = running;
      }

      function showReport() {
        reportText = PanelDiagnostic.formatReport(bp.model, bp.resX, bp.resY, report, streamType);
        if (display.tagName === "TEXTAREA") display.value = reportText;
        else display.textContent = reportText;
        copy.disabled = download.disabled = report.length === 0;
      }

      function ask(type, text, options, signal) {
        return new Promise((resolve, reject) => {
          question.replaceChildren();
          const label = document.createElement("p");
          label.textContent = text;
          question.append(label);
          let timer;
          const finish = (answer, error) => {
            clearTimeout(timer);
            signal.removeEventListener("abort", onAbort);
            question.replaceChildren();
            if (error) reject(error); else resolve(answer);
          };
          const onAbort = () => finish(null, new DOMException("Test cancelled", "AbortError"));
          signal.addEventListener("abort", onAbort, { once: true });
          timer = setTimeout(onAbort, 600000);
          if (type === "confirm") {
            for (const [label, value] of [["Yes", "yes"], ["No", "no"], ["Skip", "skip"]]) {
              const button = document.createElement("button");
              button.type = "button";
              button.className = "btn btn-secondary";
              button.style.marginRight = "8px";
              button.textContent = label;
              button.addEventListener("click", () => finish(value));
              question.append(button);
            }
          } else {
            const input = document.createElement("input");
            input.type = "number";
            input.min = "2";
            input.max = "40";
            input.step = "2";
            input.setAttribute("aria-label", text);
            const next = document.createElement("button");
            next.className = "btn btn-secondary";
            next.type = "button";
            next.textContent = "Next";
            next.addEventListener("click", () => {
              if (input.value !== "" && (!input.checkValidity() || !options.includes(Number(input.value)))) {
                input.setCustomValidity("Choose a number shown on this edge.");
                input.reportValidity();
                return;
              }
              finish(input.value);
            });
            input.addEventListener("input", () => input.setCustomValidity(""));
            question.append(input, next);
          }
        });
      }

      start.addEventListener("click", () => {
        if (operation || closing) return;
        controller = new AbortController();
        start.disabled = true;
        cancel.disabled = false;
        setRunning(true);
        report = [];
        streamType = stream.value;
        showReport();
        status.textContent = "Starting test...";
        operation = (async () => {
          let transport;
          try {
            const createTransport = streamType === "RGB565" ? createRgb565Transport : createWriteThroughTransport;
            transport = await createTransport(bp, canvas);
            status.textContent = "Watch the panel and answer the questions.";
            await PanelDiagnostic.runTest(transport, ask, controller.signal, (steps) => {
              report = steps.slice();
              showReport();
            });
            status.textContent = "Test finished.";
          } catch (error) {
            const isCancelled = error.name === "AbortError";
            report.push({ name: "Test", result: isCancelled ? "SKIP" : "FAIL",
              detail: isCancelled ? "Cancelled before completion." : error.message });
            showReport();
            status.textContent = isCancelled ? "Test cancelled." : `Test failed: ${error.message}`;
            if (!isCancelled) console.error("Panel test failed:", error);
          } finally {
            try {
              if (transport) await transport.close();
            } catch (error) {
              report.push({ name: "Release panel", result: "FAIL", detail: error.message });
              showReport();
              status.textContent = `Could not release panel: ${error.message}`;
              console.error("Panel release failed:", error);
            }
            controller = null;
            operation = null;
            start.disabled = closing;
            cancel.disabled = true;
            setRunning(false);
          }
        })();
      });
      cancel.addEventListener("click", () => {
        if (controller) {
          status.textContent = "Cancelling; waiting for the current USB write...";
          controller.abort();
          cancel.disabled = true;
        }
      });
      close.addEventListener("click", async () => {
        closing = true;
        close.disabled = start.disabled = true;
        if (controller) controller.abort();
        if (operation) await operation;
        opened = false;
        closeTab(tab);
      });
      copy.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(reportText);
          status.textContent = "Report copied.";
        } catch (error) {
          status.textContent = `Could not copy report: ${error.message}`;
        }
      });
      download.addEventListener("click", () => {
        const url = URL.createObjectURL(new Blob([reportText], { type: "text/plain;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "streambridge-panel-test.txt";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    } catch (error) {
      opened = false;
      closeTab(tab);
      console.error("Could not open panel test:", error);
      alert(`Could not open panel test: ${error.message}`);
    }
  }

  function register(bp) {
    $('<button type="button" class="btn btn-primary btn-app" data-bs-toggle="tooltip" title="Panel test"><i class="bi bi-clipboard2-pulse"></i></button>')
      .appendTo(".banner .crumbs")
      .on("click", function () {
        $(this).tooltip("hide");
        open(bp);
      });
  }
  if (window.apps) apps.push(register);
})();
