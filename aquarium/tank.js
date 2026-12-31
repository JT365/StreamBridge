(function () {
  "use strict";
  const canvas = document.getElementById("aquarium");
  let tank;
  let frameId = null;
  let previousTime = null;

  function frame(time) {
    const seconds = previousTime === null ? 0 : Math.max(0, (time - previousTime) / 1000);
    previousTime = time;
    tank.settleSand(seconds);
    tank.quality.updateFrameTime(seconds * 1000);
    tank.render(time / 1000, seconds);
    frameId = requestAnimationFrame(frame);
  }

  function start() {
    if (frameId !== null) return;
    previousTime = null;
    tank.resize();
    frameId = requestAnimationFrame(frame);
  }

  function stop() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
    previousTime = null;
  }

  function feed(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return 0;
    const pointer = new THREE.Vector2(x * 2 - 1, 1 - y * 2);
    const direct = tank.feedAt(pointer);
    if (direct) return direct;
    // The front view projects the water surface to a narrow strip.
    for (let i = 0; i <= 40; i++) {
      pointer.y = 1 - i / 20;
      const added = tank.feedAt(pointer);
      if (added) return added;
    }
    return 0;
  }

  canvas.addEventListener("pointerup", event => {
    const rect = canvas.getBoundingClientRect();
    feed((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
  });
  window.addEventListener("resize", () => { if (tank) tank.resize(); });

  window.aquariumBridge = {
    ready: (async () => {
      await Promise.all([aquariumAssets.ready, loadAquariumFishSkin()]);
      tank = createAquariumScene(canvas, { ecosystem: true });
      await tank.ready;
      tank.resize();
      tank.frameFront(0);
      tank.setLightingHour(12);
      start();
      canvas.inert = false;
    })(),
    canvas,
    start,
    stop,
    feed,
    get qualityMode() { return tank.quality.mode; },
    quality: mode => tank.quality.setMode(mode),
    lighting: hour => tank.setLightingHour(hour),
  };
})();
