(function () {
  'use strict';

  const templates = new WeakMap();
  const hidden = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });

  function prepareParts(kind, entry) {
    const root = window.aquariumAssets.model(kind, entry.id);
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root, true);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const plant = kind === 'plant';
    const extent = plant ? size.y : Math.max(size.x, size.y, size.z);
    const meters = plant ? (entry.height ?? .18) : (entry.size ?? .16);
    if (!(extent > 0 && meters > 0)) throw new Error('模型尺寸无效 ' + entry.id);
    // Stones rotate around their centre on a slope. Plants bend around the base.
    if (plant) center.y = bounds.min.y;
    const scale = meters / extent;
    const normalize = new THREE.Matrix4().makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
    const parts = [];
    root.traverseVisible(source => {
      if (!source.isMesh) return;
      // GLTFLoader emits a separate mesh for each material primitive. Bake node
      // transforms into new buffers, leaving the cached preview source intact.
      const matrix = normalize.clone().multiply(source.matrixWorld);
      const geometry = mergeAquariumGeometry([source.geometry], [matrix]);
      if (matrix.determinant() < 0) {
        const index = geometry.index.array;
        for (let i = 0; i < index.length; i += 3) [index[i], index[i+1]] = [index[i+1], index[i]];
      }
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      const original = source.material;
      const material = original.isMeshStandardMaterial ? original.clone() : new THREE.MeshStandardMaterial({
        color: original.color, map: original.map, alphaTest: original.alphaTest, opacity: original.opacity,
        transparent: original.transparent, vertexColors: original.vertexColors, side: original.side,
      });
      material.metalness = Math.min(material.metalness, .08);
      if (plant) {
        material.side = THREE.DoubleSide;
        bindSway(geometry, meters);
      } else if (!material.roughnessMap) {
        material.roughness = Math.min(material.roughness, .76);
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = entry.id + '-' + parts.length;
      mesh.castShadow = mesh.receiveShadow = true;
      parts.push(mesh);
    });
    if (!parts.length) throw new Error('模型缺少可见网格 ' + entry.id);
    return { parts, size: size.multiplyScalar(scale) };
  }

  function stoneTemplate(entry) {
    const { parts, size } = prepareParts('stone', entry);
    if (Math.min(size.x, size.y, size.z) <= 0) throw new Error('石头需要立体网格 ' + entry.id);
    // The support rays need a single surface even for multi-material rocks.
    let mesh = parts[0];
    if (parts.length > 1) {
      const surfaces = parts.map(({ geometry }) => new THREE.BufferGeometry()
        .setAttribute('position', geometry.attributes.position).setIndex(geometry.index));
      mesh = new THREE.Mesh(mergeAquariumGeometry(surfaces), hidden);
      mesh.add(...parts);
    }
    mesh.name = 'AquariumStone-' + entry.id;
    mesh.userData.kind = entry.id;
    const position = mesh.geometry.attributes.position;
    const point = new THREE.Vector3();
    const floor = new THREE.Vector3(0, Infinity, 0);
    // Extrude the horizontal support polygon for cheap repeated sand-mask
    // queries. The actual mesh is still used for picking and seating.
    const outline = [];
    const seen = new Set();
    for (let j = 0; j < 16; j++) {
      const dx = Math.cos(j * Math.PI / 8), dz = Math.sin(j * Math.PI / 8);
      let best = -Infinity, index = 0;
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i);
        if (point.y < floor.y) floor.copy(point);
        const dot = dx * point.x + dz * point.z;
        if (dot > best) { best = dot; index = i; }
      }
      const vertex = new THREE.Vector2(position.getX(index), -position.getZ(index));
      const key = vertex.x + ',' + vertex.y;
      if (!seen.has(key)) outline.push(vertex);
      seen.add(key);
    }
    const collision = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: size.y, bevelEnabled: false });
    collision.rotateX(-Math.PI / 2).translate(0, -size.y / 2, 0);
    return { mesh, collision, floor };
  }

  window.createCatalogStone = function (type, variation = 0) {
    const entry = window.aquariumAssets.get('stone', type);
    if (entry.source !== 'glb') return createAquariumStone(type, variation);
    if (!templates.has(entry)) templates.set(entry, stoneTemplate(entry));
    const { mesh: template, collision, floor } = templates.get(entry);
    const mesh = template.clone();
    mesh.userData.contacts = [floor.clone()];
    // Keep tank-only shader hooks out of the studio preview.
    mesh.traverse(part => { if (part.material.visible) part.material = part.material.clone(); });
    const collider = new THREE.Mesh(collision, hidden);
    collider.name = 'AquariumStoneCollision';
    collider.visible = false;
    mesh.add(collider);
    return { mesh, collider, ready: Promise.resolve() };
  };

  function bindSway(geometry, height) {
    const { position, normal } = geometry.attributes;
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = [];
    geometry.morphAttributes.normal = [];
    for (const direction of [1, -1]) {
      const movement = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
      const tilt = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3);
      const x = direction === 1 ? .045 : .017, z = direction === 1 ? .012 : -.024;
      for (let i = 0; i < position.count; i++) {
        const weight = THREE.MathUtils.clamp(position.getY(i) / height, 0, 1);
        const travel = height * weight * weight;
        movement.setXYZ(i, x * travel, 0, z * travel);
        tilt.setY(i, -2 * weight * (x * normal.getX(i) + z * normal.getZ(i)));
      }
      geometry.morphAttributes.position.push(movement);
      geometry.morphAttributes.normal.push(tilt);
    }
  }

  window.createCatalogPlant = function (type, variant = 0, options) {
    const entry = window.aquariumAssets.get('plant', type);
    if (entry.source !== 'glb') return createAquariumPlant(type, variant, options);
    if (!templates.has(entry)) templates.set(entry, prepareParts('plant', entry));
    const { parts, size } = templates.get(entry);
    const plant = new THREE.Group();
    plant.name = type;
    const foliage = parts.map(source => source.clone());
    plant.add(...foliage);
    const plantBounds = new THREE.Box3().setFromObject(plant, true);
    const plantPick = new THREE.Mesh(parts[0].geometry, hidden);
    plant.add(plantPick);
    // Only invoked for pointer hit tests. Rendering uses the same coefficients
    // in the shared instancing shader, with the roots pinned at height zero.
    function updateSway(time) {
      const drift = 4.7 * plant.position.x - 3.1 * plant.position.z;
      const cross = Math.sin(.71 * time - 1.8 * drift + .9 * variant);
      const phase = 1.42 * time - drift + variant * 1.7 + .25 * cross;
      const strength = .78 + .22 * Math.sin(.53 * time - .73 * drift + .6);
      for (const mesh of foliage) {
        mesh.morphTargetInfluences[0] = strength * Math.sin(phase);
        mesh.morphTargetInfluences[1] = strength * Math.cos(phase + .26 * cross);
      }
    }
    return { plant, plantPick, updateSway, plantBounds, fitWaterLevel: true,
      plantRadius: entry.rootRadius ?? Math.max(.011, Math.min(size.x, size.z) * .25) };
  };
})();
