(function () {
  'use strict';

  // The three specimens have different topology. Join one of each in the
  // template, then repeat that trio with three independent root transforms.
  const forms = 3;
  const rows = 86;

  function joinSpecimens(meshes) {
    const geometry = new THREE.BufferGeometry();
    const sources = meshes.map(mesh => mesh.geometry);
    const vertices = sources.reduce((sum, g) => sum + g.attributes.position.count, 0);
    const indexCount = sources.reduce((sum, g) => sum + g.index.count, 0);
    const indices = vertices > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
    const form = new Uint8Array(vertices);
    let vertex = 0, offset = 0;
    sources.forEach((source, i) => {
      for (const index of source.index.array) indices[offset++] = vertex + index;
      form.fill(i, vertex, vertex + source.attributes.position.count);
      vertex += source.attributes.position.count;
    });
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.setAttribute('aForm', new THREE.BufferAttribute(form, 1));
    function join(name, read) {
      const width = read(sources[0]).itemSize;
      const array = new Float32Array(vertices * width);
      let start = 0;
      for (const source of sources) {
        const values = read(source).array;
        array.set(values, start);
        start += values.length;
      }
      geometry.setAttribute(name, new THREE.BufferAttribute(array, width));
    }
    for (const name of Object.keys(sources[0].attributes)) join(name, g => g.attributes[name]);
    // The photographed blades already encode height, flex and delayed tip
    // motion in the two relative sway shapes. Keep those exact weights.
    join('aSwaySin', g => g.morphAttributes.position[0]);
    join('aSwayCos', g => g.morphAttributes.position[1]);
    join('aNormalSin', g => g.morphAttributes.normal[0]);
    join('aNormalCos', g => g.morphAttributes.normal[1]);
    return geometry;
  }

  function animate(material, time, transforms) {
    const before = material.onBeforeCompile;
    material.onBeforeCompile = function (shader, renderer) {
      before.call(this, shader, renderer);
      shader.uniforms.uPlantTime = time;
      shader.uniforms.uPlantRoots = { value: transforms };
      shader.vertexShader = /* glsl */ `
        uniform highp sampler2D uPlantRoots;
        uniform float uPlantTime;
        attribute float aForm;
        attribute vec3 aPhase, aSwaySin, aSwayCos, aNormalSin, aNormalCos;
      ` + shader.vertexShader.replace('#include <batching_vertex>', /* glsl */ `
        #include <batching_vertex>
        int slot = gl_InstanceID * 3 + int(aForm);
        vec4 root = texelFetch(uPlantRoots, ivec2(3, slot), 0);
        if (root.w == 0.0) {
          gl_Position = vec4(2., 2., 2., 1.);
          return;
        }
        mat4 plantMatrix = mat4(texelFetch(uPlantRoots, ivec2(0, slot), 0),
          texelFetch(uPlantRoots, ivec2(1, slot), 0), texelFetch(uPlantRoots, ivec2(2, slot), 0), root);
        // Three uses the same matrix for positions, normals, shadows and world coordinates.
        #define instanceMatrix plantMatrix
        float drift = aPhase[int(aForm)];
        float eddy = sin(.71 * uPlantTime - 1.8 * drift + .9 * aForm);
        float phase = 1.42 * uPlantTime - drift + aForm * 1.7 + .25 * eddy;
        float strength = .78 + .22 * sin(.53 * uPlantTime - .73 * drift + .6);
        vec2 sway = strength * vec2(sin(phase), cos(phase + .26 * eddy));
      `).replace('#include <morphnormal_vertex>', `
        objectNormal += aNormalSin * sway.x + aNormalCos * sway.y;
      `).replace('#include <morphtarget_vertex>', `
        transformed += aSwaySin * sway.x + aSwayCos * sway.y;
      `);
    };
    material.customProgramCacheKey = () => 'aquarium-plant-sway';
  }

  function createPool(scene, caustics, time, type, options) {
    const samples = Array.from({ length: forms }, (_, form) => createCatalogPlant(type, form, options));
    const visible = samples.map(sample => sample.plant.children.filter(mesh => mesh.material.visible));
    const capacity = forms * rows;
    const used = [0, 0, 0];
    const phases = new THREE.InstancedBufferAttribute(new Float32Array(capacity), forms);
    const draws = visible[0].map((source, i) => {
      const geometry = joinSpecimens(visible.map(parts => parts[i]));
      geometry.setAttribute('aPhase', phases);
      const material = source.material.clone();
      material.onBeforeCompile = source.material.onBeforeCompile;
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.name = source.name + 'Instances';
      mesh.castShadow = source.castShadow;
      mesh.receiveShadow = source.receiveShadow;
      // A trio has three transforms, so Three's one-matrix-per-instance
      // bounding sphere would omit plants (and read empty slots).
      const { width, height, depth } = window.AQUARIUM_LAYOUT;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height / 2, 0),
        Math.hypot(width, height, depth) / 2);
      mesh.count = 0;
      scene.add(mesh);
      return mesh;
    });
    // One directly addressable matrix per plant. A zero last column marks
    // an unused slot in a partial trio. Fine roots use the same transform.
    const roots = draws[0];
    roots.instanceMatrix.array.fill(0);
    const transforms = new THREE.DataTexture(roots.instanceMatrix.array, 4, capacity, THREE.RGBAFormat, THREE.FloatType);
    for (const mesh of draws) {
      animate(mesh.material, time, transforms);
      caustics.apply(mesh.material, 'plant');
      if (mesh.castShadow) {
        mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        animate(mesh.customDepthMaterial, time, transforms);
      }
    }

    function attach(item, form) {
      const row = used[form]++;
      const slot = row * forms + form;
      for (const mesh of draws) mesh.count = Math.max(mesh.count, row + 1);
      const { object } = item;
      object.clear();
      delete item.updateSway;
      delete item.plantPick;
      item.instanceIndex = slot;
      item.syncInstance = () => {
        roots.setMatrixAt(slot, object.matrix);
        transforms.needsUpdate = true;
        phases.array[slot] = 4.7 * object.position.x - 3.1 * object.position.z;
        phases.needsUpdate = true;
      };
      item.syncInstance();
      // Raycast the original, animated shape only on pointer input. The shared
      // CPU samples never enter the scene graph or its per-frame traversal.
      object.raycast = (raycaster, hits) => {
        const sample = samples[form];
        sample.plant.position.copy(object.position);
        sample.updateSway(time.value);
        const start = hits.length;
        for (const mesh of visible[form]) {
          mesh.matrixWorld.copy(object.matrixWorld);
          mesh.raycast(raycaster, hits);
        }
        for (let i = start; i < hits.length; i++) hits[i].object = object;
      };
    }
    return { attach, full: form => used[form] >= rows };
  }

  window.createAquariumPlantInstances = function (scene, caustics, time) {
    const pools = new Map();
    return function attach(item, form, options) {
      const key = item.type + (options?.compact ? '/compact' : '');
      let pool = pools.get(key);
      if (!pool || pool.full(form)) {
        pool = createPool(scene, caustics, time, item.type, options);
        pools.set(key, pool);
      }
      pool.attach(item, form);
    };
  };
})();
