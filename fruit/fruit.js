(function () {
  "use strict";
  let opened = false;

  async function fruitApp(bp) {
    if (opened) {
      alert("Close the existing Fruit tab before opening another one.");
      return;
    }
    opened = true;
    const tabIndex = addTab("Model " + bp.model + " Fruit");
    const workshop = ".tab-content #tab" + tabIndex;
    let dmp;
    let running = false;
    let frameId = null;
    let texture = null;
    let game;
    let scene;

    try {
      $(workshop).html(await $.get("fruit/fruit.html"));
      const $tab = $(workshop);
      const preview = $tab.find(".fruit-preview")[0];
      preview.width = bp.resX;
      preview.height = bp.resY;
      const $start = $tab.find(".fruit-start");
      const $stop = $tab.find(".fruit-stop");
      const $close = $tab.find(".fruit-close");
      const $status = $tab.find(".fruit-status");

      const status = (text) => $status.text(text);
      if (bp.model !== "5S" && bp.model !== "8") {
        status("Touch input is only enabled for models 5S and 8 by the current Dumpling implementation.");
      }

      dmp = new Dumpling(bp);
      const output = await dmp.init((x, y, down) => {
        if (running && scene) scene.touch(bp.resX - 1 - x, bp.resY - 1 - y, down);
      });
      if (!output) throw new Error("Panel initialization failed; check the connection.");
      const gl = output.getContext("webgl2", { preserveDrawingBuffer: true }) ||
        output.getContext("webgl", { preserveDrawingBuffer: true });
      if (!gl) throw new Error("WebGL is unavailable.");

      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Game assets took too long to load.")), 30000);
        game = createFruitGame(preview, (readyScene) => {
          scene = readyScene;
          if (!running) {
            scene.scene.pause();
            game.loop.sleep();
          }
          clearTimeout(timeout);
          resolve();
        }, (error) => {
          clearTimeout(timeout);
          reject(error);
        });
      });

      function drawOutput() {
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
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, preview);
        gl.uniform1i(dmp.locs.uSampler, 0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      function frame() {
        if (!running) return;
        drawOutput();
        frameId = requestAnimationFrame(frame);
      }

      function setBusy(busy) {
        $start.prop("disabled", busy);
        $stop.prop("disabled", busy || !running);
        $close.prop("disabled", busy);
      }

      async function stop() {
        if (!running) return;
        running = false;
        cancelAnimationFrame(frameId);
        if (scene) scene.touch(0, 0, false);
        if (scene) scene.scene.pause();
        game.loop.sleep();
        await dmp.stop();
        clearTimeout(dmp.renderTimer);
        gl.deleteTexture(texture);
        gl.deleteTexture(dmp.srcTexture);
        gl.deleteTexture(dmp.rotTexture);
        gl.deleteFramebuffer(dmp.rotFbo);
        gl.deleteBuffer(dmp.vbo.texBuf);
        gl.deleteProgram(dmp.program);
        texture = null;
        setBusy(false);
      }

      $start.on("click", async function () {
        setBusy(true);
        try {
          if (!running) {
            await dmp.start();
            texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            running = true;
            frameId = requestAnimationFrame(frame);
          }
          scene = null;
          game.loop.wake();
          game.scene.start("MainScene");
          status(bp.model === "5S" || bp.model === "8"
            ? "Swipe on the panel to slice fruit. Avoid bombs!"
            : "Touch input is only enabled for models 5S and 8 by the current Dumpling implementation.");
        } catch (error) {
          if (dmp.isActive) await dmp.stop();
          running = false;
          status("Could not start the game: " + error.message);
          console.error(error);
        } finally {
          setBusy(false);
        }
      });

      $stop.on("click", async function () {
        setBusy(true);
        try {
          await stop();
          status("Stopped. Press Start / Restart to play again.");
        } catch (error) {
          status("Could not stop the game: " + error.message);
          console.error(error);
        } finally {
          setBusy(false);
        }
      });

      $close.on("click", async function () {
        setBusy(true);
        try {
          await stop();
          await dmp.destroy();
          game.destroy(true);
          opened = false;
          closeTab(tabIndex);
        } catch (error) {
          status("Could not close the game: " + error.message);
          console.error(error);
          setBusy(false);
        }
      });
    } catch (error) {
      console.error("Could not open Fruit:", error);
      if (game) game.destroy(true);
      if (dmp) {
        try {
          await dmp.destroy();
        } catch (cleanupError) {
          console.error("Could not release panel:", cleanupError);
        }
      }
      closeTab(tabIndex);
      opened = false;
      alert("Could not open Fruit: " + error.message);
    }
  }

  function fruitReg(bp) {
    $('<button type="button" class="btn btn-primary btn-app" data-bs-toggle="tooltip" title="Fruit slice"><i class="bi bi-apple"></i></button>')
      .appendTo(".banner .crumbs")
      .on("click", function () {
        $(this).tooltip("hide");
        fruitApp(bp);
      });
  }

  if (window.apps) apps.push(fruitReg);
})();
