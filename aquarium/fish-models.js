(function () {
  'use strict';

  // Cardinal tetra pose space. Length includes the forked tail.
  const bodyHeight = .34;
  const peduncle = -.285;
  const snout = .50;
  const profiles = [
    // Z, lateral half-width, upper/lower profile and center height.
    [-.285, .063, .086, .076, -.012], [-.252, .077, .094, .084, -.014],
    [-.220, .096, .126, .108, -.017], [-.180, .126, .176, .150, -.014],
    [-.135, .159, .221, .198, -.012], [-.081, .186, .272, .247, -.014],
    [-.023, .209, .302, .293, -.018], [ .039, .221, .326, .334, -.024],
    [ .108, .225, .329, .353, -.027], [ .176, .216, .309, .339, -.027],
    [ .239, .200, .277, .302, -.022], [ .296, .176, .245, .255, -.017],
    [ .349, .153, .213, .201, -.011], [ .392, .126, .181, .153, -.005],
    [ .431, .102, .142, .116, -.004], [ .459, .078, .106, .090, -.005],
    [ .481, .047, .073, .062, -.008], [ .493, .026, .035, .032, -.012],
  ];
  const fishStyles = [
    { length: .052, height: .018, speed: .057, seed: 13707 },
    { length: .044, height: .015, speed: .061, seed: 20401 },
    { length: .040, height: .014, speed: .049, seed: 38387 },
    { length: .047, height: .017, speed: .066, seed: 47543 },
    { length: .038, height: .013, speed: .054, seed: 53657 },
  ];
  const randomFishSize = () => 1.4 + Math.random() * 0.5;
  const clamp = THREE.MathUtils.clamp;

  let skinReady, skinMaps;
  async function loadSkin() {
    const loader = new THREE.TextureLoader();
    const load = urls => Promise.all(urls.map(url => loader.loadAsync(url)));
    if (window.location.protocol !== 'file:') {
      try {
        skinMaps = await load(['assets/fish/cardinal-color.webp', 'assets/fish/cardinal-surface.webp'].map(aquariumAssetURL));
      } catch {
        // A static host may not serve WebP. Use the same local fallback as file://.
      }
    }
    if (!skinMaps) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'assets/fish/cardinal-skin.js';
        script.onload = resolve;
        script.onerror = () => reject(new Error('无法加载宝莲灯纹理'));
        document.head.append(script);
      });
      skinMaps = await load(window.AQUARIUM_CARDINAL_SKIN);
      delete window.AQUARIUM_CARDINAL_SKIN;
    }
    skinMaps[0].colorSpace = THREE.SRGBColorSpace;
    for (const map of skinMaps) {
      map.flipY = false;
      map.anisotropy = 8;
    }
  }
  window.loadAquariumFishSkin = () => (skinReady ??= loadSkin());

  function makeFishSkinMaterial() {
    const [map, surfaceMap] = skinMaps;
    const material = new THREE.MeshStandardMaterial({
      map, bumpMap: surfaceMap, bumpScale: .000255, roughnessMap: surfaceMap, roughness: 1,
    });
    material.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
        #include <lights_physical_fragment>
        // R and G carry bump and roughness. B holds the original stripe mask.
        float blueStripe = texelRoughness.b * diffuseColor.a;
        float sideView = pow2(saturate(dot(nonPerturbedNormal, normalize(vViewPosition))));
        vec3 stripeTone = mix(vec3(0.80, 0.87, 0.96), vec3(0.98, 1.29, 1.35), sideView);
        vec3 skinTone = mix(vec3(1.0), stripeTone, blueStripe);
        material.diffuseColor *= skinTone;
        material.diffuseContribution *= skinTone;
        material.specularColorBlended += blueStripe * vec3(0.008, 0.018, 0.033);
      `);
    };
    return material;
  }
  function makeFins(style, parts) {
      const { length, height } = style;
      const tint = new THREE.Color(style.fin ?? '#9ba9a3');
      const membrane = new THREE.Color('#a3b6b0').lerp(tint, 0.31);
      const rayTint = new THREE.Color('#d5ddd2').lerp(membrane, 0.37);
      const baseTint = new THREE.Color('#738682').lerp(tint, 0.43);

      function makeFin(kind, side, origin, margin, rayStrength = 1) {
        // Coordinates here are normalized to body height in X/Y and total length in Z.
        const pivot = new THREE.Vector3(origin[0] * height, origin[1] * height, origin[2] * length);
        const spokes = [];
        for (let i = 0; i < margin.length - 1; i += 1) {
          const a = margin[i];
          const b = margin[i + 1];
          for (const t of [0, 0.11, 0.50, 0.89]) {
            const web = Math.sin(Math.PI * t);
            const inward = 1 - 0.020 * web ** 2;
            spokes.push({
              x: origin[0] + (THREE.MathUtils.lerp(a[0], b[0], t) - origin[0]) * inward,
              y: origin[1] + (THREE.MathUtils.lerp(a[1], b[1], t) - origin[1]) * inward,
              z: origin[2] + (THREE.MathUtils.lerp(a[2], b[2], t) - origin[2]) * inward,
              ray: (1 - web) ** 1.7 * rayStrength,
            });
          }
        }
        const last = margin[margin.length - 1];
        spokes.push({ x: last[0], y: last[1], z: last[2], ray: rayStrength });

      const positions = [pivot.x, pivot.y, pivot.z];
      const rootTint = kind === 'caudal' ? new THREE.Color('#a0413c').lerp(baseTint, .32) : baseTint;
      const colors = [rootTint.r, rootTint.g, rootTint.b, 0.68];
        const flex = [0];
        const indices = [];
        const color = new THREE.Color();
        const rings = 5;
        for (let ring = 1; ring <= rings; ring += 1) {
          const distance = ring / rings;
          const arch = Math.sin(Math.PI * distance);
          for (let i = 0; i < spokes.length; i += 1) {
            const point = spokes[i];
            const along = i / (spokes.length - 1);
            const ripple = (0.013 + 0.008 * Math.sin(along * Math.PI * 2)) * arch;
            const x = THREE.MathUtils.lerp(origin[0], point.x, distance) + (side === 0 ? ripple : 0);
            const y = THREE.MathUtils.lerp(origin[1], point.y, distance) + (side === 0 ? 0 : ripple);
            const z = THREE.MathUtils.lerp(origin[2], point.z, distance);
            positions.push(x * height, y * height, z * length);
            const rays = point.ray * Math.sin(0.36 + distance * 2.45);
          color.copy(membrane).lerp(rootTint, 0.62 * (1 - distance) ** 2.4).lerp(rayTint, 0.67 * rays);
          colors.push(color.r, color.g, color.b, 0.30 + 0.27 * (1 - distance) ** 1.4 + 0.29 * rays);
            flex.push(distance);

            if (i === spokes.length - 1) continue;
            const current = 1 + (ring - 1) * spokes.length + i;
            if (ring === 1) indices.push(0, current, current + 1);
            else {
              const previous = current - spokes.length;
              indices.push(previous, current, previous + 1, current, current + 1, previous + 1);
            }
          }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
        geometry.setAttribute('finFlex', new THREE.Float32BufferAttribute(flex, 1));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, parts.fin);
        const label = kind[0].toUpperCase() + kind.slice(1);
        mesh.name = 'AquariumFish' + label + (side === 0 ? '' : side < 0 ? 'Left' : 'Right');
        mesh.userData = { kind, side };
        return mesh;
      }

      const fins = [
        makeFin('caudal', 0, [0, 0.012, -0.277], [
          [0, 0.101, -0.286], [0.008, 0.273, -0.377], [0.005, 0.433, -0.465],
          [0.017, 0.393, -0.502], [0.019, 0.281, -0.485], [0.013, 0.142, -0.446],
          [0, 0.008, -0.400], [-0.010, -0.121, -0.437], [-0.017, -0.268, -0.481],
          [-0.010, -0.373, -0.499], [0, -0.379, -0.472], [0.008, -0.243, -0.371],
          [0, -0.081, -0.287],
        ]),
        makeFin('dorsal', 0, [0, 0.273, 0.025], [
          [0, 0.315, 0.156], [0.010, 0.427, 0.113], [0.020, 0.485, 0.062],
          [0.024, 0.473, 0.012], [0.016, 0.435, -0.030], [0.009, 0.368, -0.085],
          [0, 0.251, -0.135], [0, 0.212, -0.129],
        ]),
        makeFin('anal', 0, [0, -0.209, -0.071], [
          [0, -0.292, 0.040], [0.011, -0.405, -0.005], [0.014, -0.468, -0.050],
          [0.017, -0.417, -0.096], [0.010, -0.337, -0.130], [0.004, -0.274, -0.172],
          [0, -0.169, -0.229], [0, -0.138, -0.205],
        ]),
        makeFin('adipose', 0, [0, 0.126, -0.189], [
          [0, 0.184, -0.161], [0.005, 0.257, -0.174], [0.013, 0.287, -0.195],
          [0.007, 0.238, -0.224], [0, 0.134, -0.249],
        ], 0.18),
      ];
      for (const side of [-1, 1]) {
        fins.push(
          makeFin('pectoral', side, [side * 0.186, -0.104, 0.188], [
            [side * 0.238, -0.090, 0.171], [side * 0.409, -0.108, 0.126],
            [side * 0.492, -0.164, 0.077], [side * 0.476, -0.212, 0.051],
            [side * 0.344, -0.239, 0.067], [side * 0.254, -0.192, 0.118],
          ]),
          makeFin('pelvic', side, [side * 0.110, -0.294, 0.040], [
            [side * 0.150, -0.318, 0.022], [side * 0.277, -0.384, -0.035],
            [side * 0.328, -0.425, -0.076], [side * 0.266, -0.417, -0.116],
            [side * 0.166, -0.371, -0.098],
          ], 0.81),
        );
      }
      return fins;
    }

  function createBodyGeometry() {
    const positions = [];
    const uvs = [];
    const indices = [];
    const sides = 28;
    function vertex(x, y, z) {
      positions.push(x * bodyHeight, y * bodyHeight, z);
      uvs.push((z - peduncle) / (snout - peduncle), .5 + y);
    }

    for (let ring = 0; ring < profiles.length; ring += 1) {
      const [z, width, back, belly, center] = profiles[ring];
      for (let i = 0; i < sides; i += 1) {
        const angle = i * Math.PI * 2 / sides;
        const vertical = Math.sin(angle);
        vertex(width * Math.cos(angle), center + vertical * (vertical > 0 ? back : belly), z);
        if (ring === profiles.length - 1) continue;
        const a = ring * sides + i;
        const b = ring * sides + (i + 1) % sides;
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    const tailCap = positions.length / 3;
    const noseCap = tailCap + 1;
    vertex(0, -.012, peduncle);
    vertex(0, -.014, snout);
    const lastRing = (profiles.length - 1) * sides;
    for (let i = 0; i < sides; i += 1) {
      const next = (i + 1) % sides;
      indices.push(tailCap, next, i, noseCap, lastRing + i, lastRing + next);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  function normalDelta(geometry, displacement) {
    const posed = new THREE.BufferGeometry();
    posed.setIndex(geometry.index);
    posed.setAttribute('position', new THREE.BufferAttribute(
      Float32Array.from(geometry.attributes.position.array, (value, i) => value + displacement[i]), 3,
    ));
    posed.computeVertexNormals();
    return new THREE.BufferAttribute(Float32Array.from(posed.attributes.normal.array,
      (value, i) => value - geometry.attributes.normal.array[i]), 3);
  }

  function prepareSwim(mesh) {
    const { geometry } = mesh;
    const { kind, side, tailFlexStart } = mesh.userData;
    const positions = geometry.attributes.position;
    const flex = geometry.attributes.finFlex;
    const paired = kind === 'pectoral' || kind === 'pelvic';
    const deltas = Array.from({ length: paired ? 4 : 2 }, () => new Float32Array(positions.array.length));
    for (let i = 0; i < positions.count; i += 1) {
      const z = positions.getZ(i);
      const rear = tailFlexStart == null ? clamp((.16 - z) / .665, 0, 1) :
        clamp((.5 - z - tailFlexStart) / (1 - tailFlexStart), 0, 1);
      const trunk = tailFlexStart == null ? clamp((.34 - z) / .845, 0, 1) : rear;
      const tip = flex ? flex.getX(i) : 0;
      // A shallow body wave grows toward the tail. Each fin starts with the same wave as its attachment.
      const membrane = paired ? 0 : tip * (kind === 'caudal' ? .37 : .29);
      const amplitude = .008 * trunk + .092 * rear * rear + .013 * membrane * tip;
      const lag = 2.12 * rear + membrane;
      const vertex = i * 3;
      deltas[0][vertex] = amplitude * Math.cos(lag);
      deltas[1][vertex] = -amplitude * Math.sin(lag);

      if (paired) {
        const sweep = (kind === 'pectoral' ? .026 : .016) * tip ** 1.5;
        const finLag = .82 * tip;
        const movement = [side * sweep, -.38 * sweep, -.49 * sweep];
        for (let axis = 0; axis < 3; axis += 1) {
          deltas[2][vertex + axis] = movement[axis] * Math.cos(finLag);
          deltas[3][vertex + axis] = -movement[axis] * Math.sin(finLag);
        }
      }
    }
    return { deltas, normals: deltas.map(data => normalDelta(geometry, data).array) };
  }

  function addEyes(group, eyeGeometry, irisMaterial, pupilMaterial) {
    for (const side of [-1, 1]) {
      const iris = new THREE.Mesh(eyeGeometry, irisMaterial);
      iris.name = 'AquariumFishIris';
      iris.scale.set(.023 * bodyHeight, .079 * bodyHeight, .026);
      iris.position.set(side * .108 * bodyHeight, .080 * bodyHeight, .383);
      iris.rotation.z = side * -.13;
      const pupil = new THREE.Mesh(eyeGeometry, pupilMaterial);
      pupil.name = 'AquariumFishPupil';
      pupil.scale.set(.012 * bodyHeight, .052 * bodyHeight, .017);
      pupil.position.set(side * .127 * bodyHeight, .081 * bodyHeight, .386);
      group.add(iris, pupil);
    }
  }

  function importedTemplate(species, entry) {
    const root = window.aquariumAssets.model('fish', species);
    if (!root) throw new Error('鱼模型未加载 ' + species);
    const axis = (entry.swimAxis || 'z').toLowerCase();
    const forward = new THREE.Vector3();
    forward[/^[+-]?[xyz]$/.test(axis) ? axis.slice(-1) : 'z'] = axis.startsWith('-') ? -1 : 1;
    const align = new THREE.Matrix4().makeRotationFromQuaternion(
      new THREE.Quaternion().setFromUnitVectors(forward, new THREE.Vector3(0, 0, 1)));
    const bounds = new THREE.Box3();
    const animated = [];
    const batches = new Map();
    root.updateMatrixWorld(true);
    root.traverseVisible(node => {
      if (!node.isMesh) return;
      const source = node.geometry;
      const geometry = new THREE.BufferGeometry();
      // Expand normalized and interleaved Meshopt attributes before transforming them.
      for (const name of ['position', 'normal', 'uv', 'color']) {
        const input = source.getAttribute(name);
        if (!input) continue;
        const size = name === 'color' ? 4 : input.itemSize;
        const values = new Float32Array(input.count * size);
        for (let i = 0; i < input.count; i++) {
          for (let j = 0; j < size; j++) values[i * size + j] = j < input.itemSize ? input.getComponent(i, j) : 1;
        }
        geometry.setAttribute(name, new THREE.BufferAttribute(values, size));
      }
      const matrix = new THREE.Matrix4().multiplyMatrices(align, node.matrixWorld);
      geometry.applyMatrix4(matrix);
      const indices = source.index ? Array.from(source.index.array) :
        Array.from({ length: geometry.attributes.position.count }, (_, i) => i);
      if (matrix.determinant() < 0) {
        for (let i = 0; i < indices.length; i += 3) [indices[i], indices[i+1]] = [indices[i+1], indices[i]];
      }
      geometry.setIndex(indices);
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      bounds.union(geometry.boundingBox);
      const groups = Array.isArray(node.material) ? source.groups : [null];
      for (const group of groups) {
        const part = group ? geometry.clone().setIndex(indices.slice(group.start, group.start + group.count)) : geometry;
        const sourceMaterial = group ? node.material[group.materialIndex] : node.material;
        const material = sourceMaterial.isMeshStandardMaterial ? sourceMaterial : new THREE.MeshStandardMaterial({
          color: sourceMaterial.color, map: sourceMaterial.map, vertexColors: sourceMaterial.vertexColors,
          transparent: sourceMaterial.transparent, opacity: sourceMaterial.opacity, side: sourceMaterial.side,
        });
        const mesh = new THREE.Mesh(part, material);
        mesh.userData.tailFlexStart = clamp(entry.tailFlexStart ?? .35, 0, .98);
        animated.push(mesh);
        if (!batches.has(material)) batches.set(material, []);
        batches.get(material).push(mesh);
      }
    });
    const size = bounds.getSize(new THREE.Vector3());
    if (!(size.z > 0)) throw new Error('鱼模型游动轴长度为零 ' + species);
    const center = bounds.getCenter(new THREE.Vector3());
    const length = entry.length || .045;
    const height = entry.height || length * size.y / size.z;
    const scaleY = size.y > 0 ? height / (length * size.y) : 1 / size.z;
    for (const { geometry } of animated) {
      geometry.translate(-center.x, -center.y, -center.z).scale(1 / size.z, scaleY, 1 / size.z);
    }
    return { animated, fixed: [], batches, length, height };
  }

  function mergeFishParts(moving, fixed, fins) {
    const parts = moving.concat(fixed);
    const count = parts.reduce((n, mesh) => n + mesh.geometry.attributes.position.count, 0);
    const geometry = new THREE.BufferGeometry();
    function attribute(name, size) {
      const attr = new THREE.BufferAttribute(new Float32Array(count * size), size);
      geometry.setAttribute(name, attr);
      return attr;
    }
    const position = attribute('position', 3), normal = attribute('normal', 3);
    const uv = attribute('uv', 2);
    const color = moving[0].material.vertexColors ? attribute('color', 4) : null;
    // XYZ stores the normal delta and W the lateral spine displacement.
    const swimSin = attribute('aSwimSin', 4), swimCos = attribute('aSwimCos', 4);
    const finSin = fins && attribute('aFinSin', 4), finCos = fins && attribute('aFinCos', 4);
    const finInfo = fins && attribute('aFinInfo', 3);
    const surface = !fins && attribute('aFishSurface', 4), metal = !fins && attribute('aFishMetal', 1);
    const maps = [...new Set(parts.map(mesh => mesh.material.map).filter(Boolean))];
    const indices = [];
    let offset = 0;
    for (const mesh of parts) {
      const { material, userData } = mesh;
      const animated = moving.includes(mesh);
      // Bake the original eye and barb transforms into the single opaque mesh.
      mesh.updateMatrix();
      const source = animated ? mesh.geometry : mesh.geometry.clone().applyMatrix4(mesh.matrix);
      const attrs = source.attributes;
      const n = attrs.position.count;
      position.array.set(attrs.position.array, offset * 3);
      normal.array.set(attrs.normal.array, offset * 3);
      if (attrs.uv) uv.array.set(attrs.uv.array, offset * 2);
      if (color && attrs.color) color.array.set(attrs.color.array, offset * 4);
      if (source.index) {
        for (const index of source.index.array) indices.push(index + offset);
      } else {
        for (let i = 0; i < n; i++) indices.push(i + offset);
      }
      if (animated) {
        const { deltas, normals } = prepareSwim(mesh);
        for (let i = 0; i < n; i++) {
          const k = 3 * i;
          swimSin.setXYZW(offset + i, normals[0][k], normals[0][k+1], normals[0][k+2], deltas[0][k]);
          swimCos.setXYZW(offset + i, normals[1][k], normals[1][k+1], normals[1][k+2], deltas[1][k]);
        }
        if (fins) {
          const textureId = maps.indexOf(material.map);
          for (let i = 0; i < n; i++) {
            const k = 3 * i;
            finInfo.setXYZ(offset + i, userData.side || 0, userData.kind === 'pectoral' ? 1 : 0, textureId);
            if (!deltas[2]) continue;
            // The paired stroke has one fixed direction. Pack its X displacement
            // with the normal delta to stay within WebGL2's 16 vertex attributes.
            finSin.setXYZW(offset + i, normals[2][k], normals[2][k+1], normals[2][k+2], deltas[2][k]);
            finCos.setXYZW(offset + i, normals[3][k], normals[3][k+1], normals[3][k+2], deltas[3][k]);
          }
        }
      } else {
        const { r, g, b } = material.color;
        for (let i = 0; i < n; i++) {
          // Negative roughness identifies the photographic eye texture.
          surface.setXYZW(offset + i, r, g, b, material.map ? -material.roughness : material.roughness);
          metal.setX(offset + i, material.metalness);
        }
      }
      offset += n;
    }
    geometry.setIndex(indices);
    return { geometry, material: swimMaterial(moving[0].material, maps, fins) };
  }

  function swimMaterial(source, maps, fins) {
    const material = source.clone();
    const key = source.customProgramCacheKey() + '|fish-school|' + fins + '|' + maps.length;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = function (shader, renderer) {
      source.onBeforeCompile.call(this, shader, renderer);
      const varying = fins ? 'varying float vFinMap;' : 'varying vec4 vFishSurface; varying float vFishMetal;';
      shader.vertexShader = `
        attribute vec4 aSwimParams;
        attribute vec4 aSwimSin, aSwimCos;
        ${fins ? 'attribute vec4 aFinSin, aFinCos, aStrokeParams; attribute vec3 aFinInfo;'
          : 'attribute vec4 aFishSurface; attribute float aFishMetal;'}
        ${varying}
      ` + shader.vertexShader.replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        objectNormal += aSwimSin.xyz * aSwimParams.x + aSwimCos.xyz * aSwimParams.y;
        ${fins ? `
          vFinMap = aFinInfo.z;
          float side = aFinInfo.x;
          vec2 beat = mix(aSwimParams.zw, aStrokeParams.xy, aFinInfo.y);
          vec2 stroke = (beat * cos(0.73) + vec2(beat.y, -beat.x) * side * sin(0.73))
            * (side < 0.0 ? aStrokeParams.z : aStrokeParams.w);
          objectNormal += aFinSin.xyz * stroke.x + aFinCos.xyz * stroke.y;
        ` : 'vFishSurface = aFishSurface; vFishMetal = aFishMetal;'}
      `).replace('#include <begin_vertex>', `
        #include <begin_vertex>
        transformed.x += aSwimSin.w * aSwimParams.x + aSwimCos.w * aSwimParams.y;
        ${fins ? `
          float dx = aFinSin.w * stroke.x + aFinCos.w * stroke.y;
          transformed += vec3(dx, -0.38 * side * dx, -0.49 * side * dx);
        ` : ''}
      `);
      shader.fragmentShader = varying + '\n' + shader.fragmentShader;
      if (fins) {
        if (maps.length > 1) {
          shader.uniforms.uDorsalMap = { value: maps[1] };
          shader.uniforms.uMembraneMap = { value: maps[2] || maps[1] };
          shader.fragmentShader = 'uniform sampler2D uDorsalMap, uMembraneMap;\n' +
            shader.fragmentShader.replace('#include <map_fragment>', `
              diffuseColor *= vFinMap < 0.5 ? texture2D(map, vMapUv) :
                (vFinMap < 1.5 ? texture2D(uDorsalMap, vMapUv) : texture2D(uMembraneMap, vMapUv));
            `);
        }
        return;
      }
      if (maps[1]) {
        shader.uniforms.uFishEyeMap = { value: maps[1] };
        shader.fragmentShader = 'uniform sampler2D uFishEyeMap;\n' + shader.fragmentShader;
      }
      shader.fragmentShader = '#define AQUARIUM_BATCHED_FISH\n' + shader.fragmentShader.replace('#include <map_fragment>', `
        #include <map_fragment>
        if (vFishSurface.w != 0.0) {
          diffuseColor = vec4(vFishSurface.rgb, 0.0);
          ${maps[1] ? 'if (vFishSurface.w < 0.0) diffuseColor.rgb *= texture2D(uFishEyeMap, vMapUv).rgb;' : ''}
        }
      `).replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        if (vFishSurface.w != 0.0) {
          normal = nonPerturbedNormal;
          roughnessFactor = abs(vFishSurface.w);
          metalnessFactor = vFishMetal;
        }
      `);
    };
    return material;
  }

  // Built-ins share two draws. Imported primitives keep one instanced draw per material.
  function createFishPool(scene, lightFish, species, template) {
    const [skin, ...fins] = template.animated;
    const parts = template.batches ? Array.from(template.batches.values(), meshes => mergeFishParts(meshes, [], false))
      : [mergeFishParts([skin], template.fixed, false)];
    if (!template.batches && fins.length) parts.push(mergeFishParts(fins, [], true));
    parts.forEach(({material}) => lightFish?.(material, material.transparent ? 'fin' : 'fish'));
    const pool = { count: 0, reserve, upload };
    function reserve(capacity) {
      for (const part of parts) {
        if (!part.mesh) continue;
        scene.remove(part.mesh);
        part.geometry.dispose();
        part.mesh.dispose();
      }
      pool.params = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * 8), 8);
      pool.params.setUsage(THREE.DynamicDrawUsage);
      const swim = new THREE.InterleavedBufferAttribute(pool.params, 4, 0);
      const stroke = new THREE.InterleavedBufferAttribute(pool.params, 4, 4);
      parts.forEach((part, i) => {
        part.geometry.setAttribute('aSwimParams', swim);
        if (part.geometry.hasAttribute('aFinInfo')) part.geometry.setAttribute('aStrokeParams', stroke);
        const mesh = part.mesh = new THREE.InstancedMesh(part.geometry, part.material, capacity);
        mesh.name = species + (template.batches ? 'Part' + i : i ? 'Fins' : 'Bodies');
        mesh.userData.species = species;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.count = 0;
        if (i) mesh.instanceMatrix = pool.matrix;
        else pool.matrix = mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        scene.add(mesh);
      });
    }
    function upload() {
      for (const part of parts) part.mesh.count = pool.count;
      pool.matrix.needsUpdate = pool.params.needsUpdate = true;
    }
    reserve(64);
    return pool;
  }

  window.createAquariumFishModels = function (scene, lightFish) {
    const skin = new THREE.Mesh(createBodyGeometry(), makeFishSkinMaterial());
    skin.name = 'AquariumFishBody';
    skin.receiveShadow = true;
    const fin = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: .67, side: THREE.DoubleSide, transparent: true,
      depthWrite: false, forceSinglePass: true,
    });
    const shapes = [skin, ...makeFins({ length: 1, height: bodyHeight, fin: '#adbeb0' }, { fin })];
    const eyeGeometry = new THREE.SphereGeometry(1, 16, 12);
    const iris = new THREE.MeshStandardMaterial({ color: '#759eb0', metalness: .33, roughness: .32 });
    const pupil = new THREE.MeshStandardMaterial({ color: '#060b13', roughness: .37 });
    const models = [];
    const templates = new Map();
    const pools = new Map();
    const counts = new Map();
    const eyes = new THREE.Group();
    addEyes(eyes, eyeGeometry, iris, pupil);
    templates.set('cardinal', { animated: shapes, fixed: eyes.children });

    function templateFor(species) {
      if (!templates.has(species)) {
        const entry = window.aquariumAssets?.get('fish', species);
        templates.set(species, entry?.source === 'glb' ? importedTemplate(species, entry) :
          window.aquariumFishSpecies.makeTemplate(species, 0, mesh => mesh));
      }
      return templates.get(species);
    }

    function fishScale(species, length, height) {
      const width = species === 'cardinal' ? height / bodyHeight : length;
      return new THREE.Vector3(width, width, length);
    }

    function previewFish(species) {
      const template = templateFor(species);
      const group = new THREE.Group();
      const data = template.batches ? template : species === 'cardinal' ? fishStyles[0] : window.aquariumFishSpecies.anatomy[species];
      group.scale.copy(fishScale(species, data.length, data.height));
      for (const mesh of [...template.animated, ...template.fixed]) group.add(mesh.clone());
      return group;
    }

    function install({ length, height, speed, seed, species = 'cardinal' }) {
      if (!pools.has(species)) pools.set(species, createFishPool(scene, lightFish, species, templateFor(species)));
      const pool = pools.get(species);
      if (pool.count === pool.matrix.count) pool.reserve(2 * pool.count);
      models.push({ pool, index: pool.count++, scale: fishScale(species, length, height),
        cruise: speed, seedPhase: seed / 997, previousYaw: null, bank: 0 });
    }
    const initialSpecs = fishStyles.map(style => {
      const size = randomFishSize();
      return { ...style, length: style.length * size, height: style.height * size };
    });
    initialSpecs.forEach(install);

    function addFish(species, motion, position) {
      const count = counts.get(species) || 0;
      const entry = window.aquariumAssets?.get('fish', species);
      const external = entry?.source === 'glb';
      if (!external && species !== 'cardinal' && !Object.hasOwn(window.aquariumFishSpecies.anatomy, species)) return false;
      const data = external ? templateFor(species) : species === 'cardinal' ? fishStyles[count % fishStyles.length] :
        window.aquariumFishSpecies.anatomy[species];
      const size = randomFishSize();
      const spec = { species, length: data.length * size, height: data.height * size,
        speed: external ? entry.speed || .057 : data.speed, layer: entry?.layer,
        seed: Math.imul(models.length + 1, 5381) >>> 0 };
      if (!motion.addFish(spec, position)) return false;
      install(spec);
      counts.set(species, count + 1);
      return true;
    }

    const transform = new THREE.Object3D();
    transform.rotation.order = 'YXZ';
    function render(fish) {
      for (let i = 0; i < models.length; i += 1) {
        const pose = fish[i];
        const model = models[i];
        const { pool, index, cruise, seedPhase } = model;
        const yaw = Math.atan2(pose.headingX, pose.headingZ);
        const yawDelta = model.previousYaw === null ? 0 : yaw - model.previousYaw;
        const turn = Math.atan2(Math.sin(yawDelta), Math.cos(yawDelta));
        model.previousYaw = yaw;
        model.bank = THREE.MathUtils.lerp(model.bank, clamp(turn * 2.6, -.12, .12), .30);
        transform.position.set(pose.x, pose.y, pose.z);
        transform.scale.copy(model.scale);
        const noseDip = pose.resting && pose.species === 'pandaCory' ?
          .055 + .05 * Math.sin(pose.elapsed * 9 + seedPhase) : 0;
        transform.rotation.set(noseDip - Math.atan2(pose.headingY, Math.hypot(pose.headingX, pose.headingZ)), yaw,
          model.bank + .018 * Math.sin(pose.phase + seedPhase));
        transform.updateMatrix();
        transform.matrix.toArray(pool.matrix.array, index * 16);

        const effort = clamp(pose.speed / cruise, .28, 1.72);
        const drive = (.62 + .31 * effort) * (pose.resting ? .14 : 1);
        const params = pool.params.array;
        const k = index * 8;
        params[k] = drive * Math.sin(pose.phase);
        params[k+1] = drive * Math.cos(pose.phase);
        // Pelvic and pectoral fins beat at different rates, with a turn-dependent stroke per side.
        params[k+2] = Math.sin(pose.phase + seedPhase);
        params[k+3] = Math.cos(pose.phase + seedPhase);
        params[k+4] = Math.sin(2 * pose.phase + seedPhase);
        params[k+5] = Math.cos(2 * pose.phase + seedPhase);
        params[k+6] = clamp(.74 - turn * 3 + (1 - effort) * .12, .4, 1);
        params[k+7] = clamp(.74 + turn * 3 + (1 - effort) * .12, .4, 1);
      }
      for (const pool of pools.values()) pool.upload();
    }

    return { specs: initialSpecs, render, addFish, previewFish };
  };
})();
