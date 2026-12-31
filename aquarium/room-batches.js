(function () {
  'use strict';

  // Concatenate matching attributes, retaining indices. Decode normalized or
  // interleaved GLB attributes before transforming into the batch's local space.
  window.mergeAquariumGeometry = function (geometries, transforms = []) {
    const vertices = geometries.reduce((n, g) => n + g.attributes.position.count, 0);
    const count = geometries.reduce((n, g) => n + (g.index?.count ?? g.attributes.position.count), 0);
    const indices = vertices >= 65535 ? new Uint32Array(count) : new Uint16Array(count);
    const merged = new THREE.BufferGeometry();
    const attributes = Object.entries(geometries[0].attributes);
    for (const [name, { itemSize }] of attributes) {
      merged.setAttribute(name, new THREE.BufferAttribute(new Float32Array(vertices * itemSize), itemSize));
    }
    let vertex = 0;
    let index = 0;
    geometries.forEach((geometry, i) => {
      const length = geometry.attributes.position.count;
      for (const [name, { itemSize }] of attributes) {
        const source = geometry.attributes[name];
        const data = merged.attributes[name].array.subarray(vertex * itemSize, (vertex + length) * itemSize);
        if (!source.isInterleavedBufferAttribute && !source.normalized) {
          data.set(source.array);
        } else {
          for (let p = 0; p < length; p++) {
            for (let c = 0; c < itemSize; c++) data[p * itemSize + c] = source.getComponent(p, c);
          }
        }
        const matrix = transforms[i];
        if (!matrix) continue;
        const part = new THREE.BufferAttribute(data, itemSize);
        if (name === 'position') part.applyMatrix4(matrix);
        if (name === 'normal') part.applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(matrix));
        if (name === 'tangent') part.transformDirection(matrix);
      }
      const size = geometry.index?.count ?? length;
      for (let j = 0; j < size; j++) indices[index++] = vertex + (geometry.index ? geometry.index.getX(j) : j);
      vertex += length;
    });
    merged.setIndex(new THREE.BufferAttribute(indices, 1));
    return merged;
  };

  window.batchAquariumRoom = function (room, camera) {
    room.updateMatrixWorld(true);
    const groups = new Map();
    for (const root of room.children) {
      // Keep each camera-facing wall independently hideable. Curtains and
      // transparent panes retain their own deformation and sorting.
      const owner = /^Room(Wall|Ceiling)/.test(root.name) ? root : room;
      root.traverseVisible(mesh => {
        if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh === owner) return;
        const { material, geometry } = mesh;
        if (Array.isArray(material) || material.transparent || mesh.matrixWorld.determinant() < 0 ||
            Object.keys(geometry.morphAttributes).length) return;
        const layout = Object.entries(geometry.attributes).map(([key, attr]) => key + attr.itemSize);
        const key = [owner.id, material.id, mesh.castShadow, mesh.receiveShadow, mesh.renderOrder, ...layout].join('/');
        if (!groups.has(key)) groups.set(key, { owner, meshes: [] });
        groups.get(key).meshes.push(mesh);
      });
    }
    const batched = new Map();
    for (const { owner, meshes } of groups.values()) {
      if (meshes.length < 2) continue;
      const inverse = owner.matrixWorld.clone().invert();
      const transforms = meshes.map(mesh => new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
      const geometry = mergeAquariumGeometry(meshes.map(mesh => mesh.geometry), transforms);
      const first = meshes[0];
      const batch = new THREE.Mesh(geometry, first.material);
      batch.name = owner.name + ' · ' + first.material.name;
      batch.castShadow = first.castShadow;
      batch.receiveShadow = first.receiveShadow;
      batch.renderOrder = first.renderOrder;
      owner.add(batch);
      for (const mesh of meshes) batched.set(mesh, owner);
    }
    for (const [mesh, owner] of batched) {
      for (const child of [...mesh.children]) if (!batched.has(child)) owner.attach(child);
      mesh.removeFromParent();
    }

    // A wall's sphere extends far into the tank. Test its tighter box only on
    // view changes. Planar reflection uses another camera and omits this step.
    if (!camera) return;
    const bounds = new Map();
    // Let the GPU clip offscreen room geometry on the initial draw. This prepares
    // shaders, textures and curtain morph buffers in the existing render passes.
    let restoreCulling = [];
    room.updateMatrixWorld(true);
    room.traverse(mesh => {
      if (mesh.isMesh && mesh.visible && !mesh.castShadow) {
        bounds.set(mesh, new THREE.Box3().setFromObject(mesh).expandByScalar(0.001));
        if (mesh.frustumCulled) {
          restoreCulling.push(mesh);
          mesh.frustumCulled = false;
        }
      }
    });
    const frustum = new THREE.Frustum();
    const projection = new THREE.Matrix4();
    const updateWalls = room.userData.updateView;
    room.userData.updateView = (position) => {
      updateWalls(position);
      if (restoreCulling) return;
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const [mesh, box] of bounds) mesh.visible = frustum.intersectsBox(box);
    };
    return () => {
      for (const mesh of restoreCulling) mesh.frustumCulled = true;
      restoreCulling = null;
      room.userData.updateView(camera.position);
    };
  };
})();
