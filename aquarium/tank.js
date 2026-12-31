(function () {
  "use strict";
  const canvas = document.getElementById("aquarium");
  let tank;
  let frameId = null;
  let previousTime = null;
  let feedback;
  let feedbackUntil = 0;

  function frame(time) {
    const seconds = previousTime === null ? 0 : Math.max(0, (time - previousTime) / 1000);
    previousTime = time;
    tank.settleSand(seconds);
    tank.quality.updateFrameTime(seconds * 1000);
    tank.render(time / 1000, seconds);
    if (feedback && time < feedbackUntil) {
      const renderer = tank.renderer;
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.render(feedback.scene, feedback.camera);
      } finally {
        renderer.autoClear = autoClear;
      }
    }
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
    let added = tank.feedAt(pointer);
    // The front view projects the water surface to a narrow strip.
    for (let step = 0; !added && step <= 4; step++) {
      pointer.x = (x * 2 - 1) * (1 - step / 4);
      for (let i = 0; !added && i <= 40; i++) {
        pointer.y = 1 - i / 20;
        added = tank.feedAt(pointer);
      }
    }
    if (added) {
      feedback.marker.position.set(x * 2 - 1, 1 - y * 2, 0);
      feedback.marker.scale.set(canvas.height / canvas.width, 1, 1);
      feedbackUntil = performance.now() + 1500;
    }
    return added;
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
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
      camera.position.z = 1;
      const marker = new THREE.Mesh(
        new THREE.RingGeometry(0.055, 0.075, 32),
        new THREE.MeshBasicMaterial({ color: 0x66eeff, depthTest: false, toneMapped: false })
      );
      scene.add(marker);
      feedback = { scene, camera, marker };
      start();
      canvas.inert = false;
    })(),
    canvas,
    start,
    stop,
    feed,
    async add(kind, type) {
      if (!["fish", "plant", "stone"].includes(kind)) throw new Error("Unknown item category.");
      await aquariumAssets.ensure(kind, type);
      return kind === "fish" ? tank.addFish(type) : tank.addDecor(kind, type);
    },
    get qualityMode() { return tank.quality.mode; },
    quality: mode => tank.quality.setMode(mode),
    lighting: hour => tank.setLightingHour(hour),
  };
})();
