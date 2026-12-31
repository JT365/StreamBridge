(function () {
  "use strict";
  let opened = false;

  async function aquariumApp(bp) {
    if (opened) {
      alert("Close the existing Aquarium tab before opening another one.");
      return;
    }
    opened = true;
    const tabIndex = addTab("Model " + bp.model + " Aquarium");
    const workshop = ".tab-content #tab" + tabIndex;
    let dmp, gl, bridge, preview, texture, frameId;
    let running = false;
    let acceptTouch = false;
    let touchDown = false;

    try {
      $(workshop).html(await $.get("aquarium/aquarium.html?v=items-1"));
      const $tab = $(workshop);
      const $start = $tab.find(".aquarium-start");
      const $stop = $tab.find(".aquarium-stop");
      const $close = $tab.find(".aquarium-close");
      const $status = $tab.find(".aquarium-status");
      const status = text => $status.text(text);
      preview = $tab.find(".aquarium-preview")[0];
      preview.style.aspectRatio = bp.resX + " / " + bp.resY;

      dmp = new Dumpling(bp);
      const output = await dmp.init((x, y, down) => {
        if (!acceptTouch || !bridge) return;
        if (!down) {
          touchDown = false;
        } else if (!touchDown) {
          touchDown = true;
          const count = bridge.feed((bp.resX - 1 - x) / bp.resX, (bp.resY - 1 - y) / bp.resY);
          status(count ? "Food added." : "Could not feed at this position.");
        }
      });
      if (!output) throw new Error("Panel initialization failed; check the connection.");
      gl = output.getContext("webgl2", { preserveDrawingBuffer: true }) ||
        output.getContext("webgl", { preserveDrawingBuffer: true });
      if (!gl) throw new Error("WebGL is unavailable.");

      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Aquarium took too long to load.")), 120000);
        preview.onload = async () => {
          try {
            bridge = preview.contentWindow.aquariumBridge;
            if (!bridge) throw new Error("Aquarium initialization failed.");
            await bridge.ready;
            clearTimeout(timeout);
            resolve();
          } catch (error) {
            clearTimeout(timeout);
            reject(error);
          }
        };
        preview.onerror = () => {
          clearTimeout(timeout);
          reject(new Error("Could not load the aquarium."));
        };
        preview.src = "aquarium/tank.html?v=fish-size-1";
      });

      function draw() {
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
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bridge.canvas);
        gl.uniform1i(dmp.locs.uSampler, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      function frame() {
        if (!running) return;
        try {
          draw();
          frameId = requestAnimationFrame(frame);
        } catch (error) {
          console.error("Aquarium output failed:", error);
          stop().then(() => status("Aquarium output failed: " + error.message))
            .catch(stopError => status("Could not stop aquarium: " + stopError.message));
        }
      }

      function busy(value) {
        $start.prop("disabled", value || running);
        $stop.prop("disabled", value || !running);
        $close.prop("disabled", value);
        $tab.find(".aquarium-add").prop("disabled", value);
      }

      async function stop() {
        if (!running) return;
        running = false;
        acceptTouch = false;
        touchDown = false;
        cancelAnimationFrame(frameId);
        bridge.stop();
        await dmp.stop();
        gl.deleteTexture(texture);
        gl.deleteTexture(dmp.srcTexture);
        gl.deleteTexture(dmp.rotTexture);
        gl.deleteFramebuffer(dmp.rotFbo);
        gl.deleteBuffer(dmp.vbo.texBuf);
        gl.deleteProgram(dmp.program);
        texture = null;
        busy(false);
      }

      $start.on("click", async () => {
        busy(true);
        try {
          acceptTouch = true;
          await dmp.start();
          texture = gl.createTexture();
          if (!texture) throw new Error("Could not create output texture.");
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          running = true;
          bridge.start();
          frameId = requestAnimationFrame(frame);
          status(bp.model === "5S" || bp.model === "8"
            ? "Tap the aquarium on the panel or preview to feed the fish."
            : "Click the aquarium preview to feed the fish. Panel touch is supported on models 5S and 8.");
        } catch (error) {
          acceptTouch = false;
          if (dmp.isActive) {
            running = true;
            await stop();
          }
          status("Could not start aquarium: " + error.message);
          console.error(error);
        } finally {
          busy(false);
        }
      });
      $stop.on("click", async () => {
        busy(true);
        try {
          await stop();
          status("Stopped. Press Start to resume.");
        } catch (error) {
          status("Could not stop aquarium: " + error.message);
          console.error(error);
        } finally {
          busy(false);
        }
      });
      $close.on("click", async () => {
        busy(true);
        try {
          await stop();
          bridge.stop();
          await dmp.destroy();
          opened = false;
          closeTab(tabIndex);
        } catch (error) {
          status("Could not close aquarium: " + error.message);
          console.error(error);
          busy(false);
        }
      });
      $tab.find(".aquarium-quality").val(bridge.qualityMode)
        .on("change", function () { bridge.quality(this.value); });
      $tab.find(".aquarium-time").on("input", function () { bridge.lighting(Number(this.value)); });
      $tab.find(".aquarium-add").on("click", async function () {
        const kind = this.dataset.kind;
        const type = $tab.find(".aquarium-" + kind).val();
        busy(true);
        status("正在添加…");
        try {
          const added = await bridge.add(kind, type);
          status(added ? "已添加。" : "缸内没有合适的空位。");
        } catch (error) {
          status("添加失败：" + error.message);
          console.error("Could not add aquarium item:", error);
        } finally {
          busy(false);
        }
      });
      busy(false);
      status("Aquarium ready. Press Start to send it to the panel.");
    } catch (error) {
      console.error("Could not open Aquarium:", error);
      if (bridge) bridge.stop();
      if (dmp) {
        try { await dmp.destroy(); }
        catch (cleanupError) { console.error("Could not release panel:", cleanupError); }
      }
      closeTab(tabIndex);
      opened = false;
      alert("Could not open Aquarium: " + error.message);
    }
  }

  function aquariumReg(bp) {
    $('<button type="button" class="btn btn-primary btn-app" data-bs-toggle="tooltip" title="Aquarium"><i class="bi bi-water"></i></button>')
      .appendTo(".banner .crumbs")
      .on("click", function () {
        $(this).tooltip("hide");
        aquariumApp(bp);
      });
  }

  if (window.apps) apps.push(aquariumReg);
})();
