(function () {
  'use strict';

  window.createAquariumIBL = function (renderer, lighting) {
    // PMREMGenerator writes RGBA16F. Keep the analytical reflections on GPUs
    // that cannot render to a half-float attachment.
    if (!renderer.extensions.has('EXT_color_buffer_float') &&
        !renderer.extensions.has('EXT_color_buffer_half_float')) {
      return { texture: null, intensity: { value: 0 }, update() {} };
    }

    const { leftWall, rightWall, lampLength, lampHeight, lampDepth, lampZ, waterLevel } = window.AQUARIUM_LAYOUT;
    const room = new THREE.Scene();
    const box = new THREE.BoxGeometry();
    // Linear radiance, including HDR emitters. These meshes exist only during the bake.
    function panel(x, y, z, width, height, depth, r, g, b) {
      const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false });
      const mesh = new THREE.Mesh(box, material);
      mesh.position.set(x, y, z);
      mesh.scale.set(width, height, depth);
      room.add(mesh);
    }
    room.background = new THREE.Color(0.18, 0.19, 0.20);
    panel(leftWall, 0.5, 0, 0.04, 3, 6, 0.14, 0.16, 0.18);
    panel(rightWall, 0.5, 0, 0.04, 3, 6, 0.19, 0.20, 0.21);
    panel(0, 0.5, -2.4, 6, 3, 0.04, 0.20, 0.19, 0.18);
    // Narrow dark trim gives the moving water a distinct reflected silhouette.
    panel(-0.42, 0.95, -2.35, 1.05, 0.77, 0.025, 0.012, 0.013, 0.014);
    panel(-0.42, 0.95, -2.32, 0.90, 0.62, 0.025, 0.30, 0.28, 0.25);
    panel(0, 1.95, 0, 6, 0.04, 6, 0.29, 0.30, 0.31);
    panel(0, 0, 0, 6, 0.04, 6, 0.056, 0.046, 0.034);
    panel(0, lampHeight, lampZ, lampLength - 0.02, 0.012, lampDepth, 1.18, 1.20, 1.23);
    // Two panes separated by the same vertical mullion as the right-hand window.
    for (const z of [-1.27, -0.17]) {
      panel(rightWall - 0.045, 0.6075, z, 0.01, 1.405, 1.04, 1.26, 1.38, 1.48);
    }

    const generator = new THREE.PMREMGenerator(renderer);
    let target;
    try {
      target = generator.fromScene(room, 0, 0.02, 8, {
        size: 64, position: new THREE.Vector3(0, waterLevel * 0.5, 0),
      });
      target.texture.name = 'Aquarium room PMREM';
    } finally {
      generator.dispose();
      box.dispose();
      for (const panel of room.children) panel.material.dispose();
    }

    const intensity = { value: 0.8 };
    function update() {
      intensity.value = 0.60 + 0.20 * lighting.uDaySky.value;
    }
    update();
    return { texture: target.texture, intensity, update };
  };
})();
