(function () {
  'use strict';

  const vertexShader = /* glsl */ `
    varying vec3 vWorldPosition;
    varying vec4 vScreenPosition;

    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorldPosition = world.xyz;
      vScreenPosition = projectionMatrix * viewMatrix * world;
      gl_Position = vScreenPosition;
    }
  `;

  const surfaceSlopeGLSL = /* glsl */ `
    // Gradient of a short wave train with a slowly travelling envelope.
    vec2 waveTrain(vec2 p, vec2 carrier, vec2 group, float phase, float beat, float amplitude) {
      float crest = dot(carrier, p) + phase;
      float packet = dot(group, p) + beat;
      float envelope = .60 + .40 * cos(packet);
      return amplitude * (envelope * cos(crest) * carrier
        - .40 * sin(packet) * sin(crest) * group);
    }

    vec2 surfaceSlope(vec2 at) {
      // Bend the crest paths over distances larger than a ripple. The same
      // transformed gradient drives both the visible surface and refracted light.
      const vec2 bendX = vec2(6.2, 11.3), bendZ = vec2(-13.7, 4.9);
      vec2 phase = vec2(dot(at, bendX), dot(at, bendZ)) + vec2(-.63, .41)*uTime;
      vec2 bend = vec2(.035, .029);
      vec2 p = at + bend*sin(phase);
      vec2 slope = waveTrain(p, vec2(48., 17.), vec2(8., -5.), -3.72*uTime, -.58*uTime, .00084)
                 + waveTrain(p, vec2(-32., 77.), vec2(6., 16.), 1.8-4.93*uTime, .81*uTime, .00048)
                 + waveTrain(p, vec2(103., -53.), vec2(19., 7.), 2.7-6.37*uTime, 1.4-.92*uTime, .00026)
                 + waveTrain(p, vec2(149., 67.), vec2(-9., 21.), .5-7.81*uTime, 2.2+1.07*uTime, .000115);
      vec2 derivative = slope * bend * cos(phase);
      return slope + derivative.x*bendX + derivative.y*bendZ;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform sampler2D uOpaque;
    uniform sampler2D uOpaqueDepth;
    uniform float uHasOpaqueDepth;
    uniform float uUseRefractionMap;
    uniform float uRefractionStrength;
    uniform float uReflectionAmount;
    uniform float uTime;
    uniform vec3 uDaySunDirection;
    uniform vec3 uDaySunColor;
    uniform float uDaySun;
    uniform float uDayLamp;
    uniform vec3 uDayRoomTint;
    uniform vec3 uDayLampColor;
    varying vec3 vWorldPosition;
    varying vec4 vScreenPosition;

    ${surfaceSlopeGLSL}

    #ifdef PLANAR_REFLECTION
    uniform sampler2D uReflection;
    uniform mat4 uReflectionViewProjection;

    vec2 reflectionUV(vec3 at) {
      vec4 clip = uReflectionViewProjection * vec4(at, 1.0);
      return clip.xy / max(clip.w, 0.001) * 0.5 + 0.5;
    }
    #else
    uniform vec3 uDaySkyTint;
    uniform float uDaySky;
    uniform float uDayWindowX;
    uniform vec4 uLampFixture;
    #ifdef ENVMAP_TYPE_CUBE_UV
    #include <cube_uv_reflection_fragment>
    uniform sampler2D uRoomRadiance;
    uniform float uRoomIntensity;
    #endif

    vec3 roomReflection(vec3 ray) {
      float ceiling = smoothstep(0.0, 0.74, ray.y);
      vec3 room = mix(vec3(0.34, 0.32, 0.30), vec3(0.51, 0.52, 0.52), ceiling) * uDayRoomTint;
      #ifdef ENVMAP_TYPE_CUBE_UV
      // Sample a single prefiltered level. Limit the baked emitters because the
      // window and strip below are positioned relative to each water fragment.
      vec3 radiance = bilinearCubeUV(uRoomRadiance, ray, CUBEUV_MAX_MIP);
      room = mix(room, min(radiance * (2.1 * uRoomIntensity), vec3(0.60)) * uDayRoomTint, 0.65);
      #endif
      // Intersect the same right-hand window and mullions as the room's daylight.
      if (ray.x > 0.1) {
        vec2 yz = vWorldPosition.yz + ray.yz * ((uDayWindowX - vWorldPosition.x) / ray.x);
        vec2 margin = min(yz - vec2(-0.095, -1.79), vec2(1.31, 0.35) - yz);
        float pane = smoothstep(-0.03, 0.03, min(margin.x, margin.y));
        pane *= smoothstep(0.012, 0.053, abs(yz.y + 0.72));
        pane *= smoothstep(0.006, 0.035, min(abs(yz.x - 0.386), abs(yz.x - 0.855)));
        vec3 sky = mix(vec3(0.97, 0.96, 0.91), vec3(0.50, 0.73, 1.0), smoothstep(0.0, 0.42, ray.y));
        room = mix(room, sky * uDaySkyTint * uDaySky, pane);
      }
      // Project onto the diffuser plane so the nearby light strip has parallax.
      vec2 hit = vWorldPosition.xz + ray.xz * ((uLampFixture.y - vWorldPosition.y) / max(0.001, ray.y));
      hit -= vec2(clamp(hit.x, -uLampFixture.x, uLampFixture.x), uLampFixture.z);
      float strip = 1.0 - smoothstep(-0.009, 0.009, length(hit) - uLampFixture.w);
      vec3 diffuser = mix(vec3(0.065, 0.083, 0.082) * uDayRoomTint, uDayLampColor * 1.08, uDayLamp);
      return mix(room, diffuser, strip);
    }
    #endif

    vec3 transmittedLight(vec3 perturbation, float cosAngle, out float coverage) {
      vec2 baseUV = vScreenPosition.xy / vScreenPosition.w * 0.5 + 0.5;
      vec2 bend = (viewMatrix * vec4(perturbation, 0.0)).xy;
      vec2 sampleUV = clamp(baseUV + bend * (0.016 + 0.012 * (1.0 - cosAngle))
        * uRefractionStrength, vec2(0.0), vec2(1.0));
      if (uHasOpaqueDepth > 0.5) {
        float waterDepth = vScreenPosition.z / vScreenPosition.w * 0.5 + 0.5;
        float sceneDepth = texture2D(uOpaqueDepth, sampleUV).r;
        sampleUV = mix(baseUV, sampleUV, smoothstep(-0.00025, 0.00025, sceneDepth - waterDepth));
      }
      // Small ripples should not obscure the full-resolution view below the surface.
      float displacement = length((sampleUV - baseUV) * vec2(textureSize(uOpaque, 0)));
      coverage = 0.08 + 0.84 * smoothstep(0.25, 1.65, displacement);
      return texture2D(uOpaque, sampleUV).rgb;
    }

    void main() {
      vec2 slope = surfaceSlope(vWorldPosition.xz);
      vec3 flatNormal = vec3(0.0, 1.0, 0.0);
      vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
      if (!gl_FrontFacing) {
        normal = -normal;
        flatNormal = -flatNormal;
      }
      vec3 view = normalize(cameraPosition - vWorldPosition);
      float cosAngle = clamp(dot(normal, view), 0.0, 1.0);
      float alpha = 1.0;
      vec3 color;
      if (uUseRefractionMap > 0.5) {
        color = transmittedLight(normal - flatNormal, cosAngle, alpha);
        color *= alpha;
      } else {
        // Let the main framebuffer supply transmission. Only tint and glints cover it.
        alpha = 0.04 + 0.14 * length(slope);
        color = alpha * vec3(0.18, 0.35, 0.37) * (uDayRoomTint + 0.38 * uDayLampColor * uDayLamp);
      }
      if (uReflectionAmount > 0.0) {
        vec3 ray = reflect(-view, normal);
        float weight = (0.0204 + 0.9796 * pow(1.0 - cosAngle, 5.0)) * uReflectionAmount;
        #ifdef PLANAR_REFLECTION
        vec2 center = reflectionUV(vWorldPosition);
        vec2 disturbed = reflectionUV(vWorldPosition + 0.40 * ray);
        vec2 reflectedUV = center + clamp(disturbed - center, vec2(-0.017), vec2(0.017));
        float border = min(min(reflectedUV.x, reflectedUV.y), 1.0 - max(reflectedUV.x, reflectedUV.y));
        weight *= smoothstep(0.0, 0.014, border);
        vec3 reflected = texture2D(uReflection, clamp(reflectedUV, vec2(0.001), vec2(0.999))).rgb;
        #else
        vec3 reflected = roomReflection(ray);
        #endif
        float reflectionLuma = dot(reflected, vec3(0.2126, 0.7152, 0.0722));
        // Limit the bright lamp streak so fish remain readable below it.
        reflected /= 1.0 + 0.45 * uDayLamp * reflectionLuma;
        color = mix(color, reflected, weight);
        alpha = mix(alpha, 1.0, weight);
      }
      if (gl_FrontFacing && uDaySun > 0.0 && dot(normal, -uDaySunDirection) > 0.0) {
        vec3 halfway = normalize(view - uDaySunDirection);
        float glint = pow(max(0.0, dot(normal, halfway)), 480.0) * (0.44 * uDaySun);
        color += uDaySunColor * glint;
        alpha = mix(alpha, 1.0, glint);
      }
      gl_FragColor = vec4(color / alpha, alpha);
      #include <colorspace_fragment>
    }
  `;

  window.createAquariumWater = function ({
    scene, width, depth, waterLevel, sceneColor, sceneDepth, lighting, refractionStrength = { value: 1 },
    useRefractionMap = { value: 1 }, reflectionMode = 'ibl', ibl,
  }) {
    const planar = reflectionMode === 'planar';
    const { lampLength, lampHeight, lampZ, lampDepth, rightWall } = window.AQUARIUM_LAYOUT;
    const radius = lampDepth / 2;
    const uniforms = {
      uOpaque: { value: sceneColor },
      uOpaqueDepth: { value: sceneDepth || null },
      uHasOpaqueDepth: { value: sceneDepth ? 1 : 0 },
      uReflectionAmount: { value: 0 },
      uUseRefractionMap: useRefractionMap,
      uRefractionStrength: refractionStrength,
      uDaySunDirection: lighting.uDaySunDirection,
      uDaySunColor: lighting.uDaySunColor,
      uDaySun: lighting.uDaySun,
      uDayLamp: lighting.uDayLamp,
      uDayLampColor: lighting.uDayLampColor,
      uDayRoomTint: lighting.uDayRoomTint,
      uDaySkyTint: lighting.uDaySkyTint,
      uDaySky: lighting.uDaySky,
      uDayWindowX: { value: rightWall },
      uLampFixture: { value: new THREE.Vector4(lampLength / 2 - 0.010 - radius, lampHeight, lampZ, radius) },
      uTime: { value: 0 },
    };
    const defines = {};
    if (planar) {
      defines.PLANAR_REFLECTION = 1;
    } else if (ibl?.texture) {
      // ShaderMaterial needs the CubeUV atlas constants that Three normally
      // provides to MeshStandardMaterial. Use the actual (padded) target size.
      const { width, height } = ibl.texture.image;
      defines.ENVMAP_TYPE_CUBE_UV = 1;
      defines.CUBEUV_TEXEL_WIDTH = 1 / width;
      defines.CUBEUV_TEXEL_HEIGHT = 1 / height;
      defines.CUBEUV_MAX_MIP = Math.log2(height / 4).toFixed(1);
      uniforms.uRoomRadiance = { value: ibl.texture };
      uniforms.uRoomIntensity = ibl.intensity;
    }
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.ShaderMaterial({
      uniforms, vertexShader, fragmentShader, defines,
      side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true, toneMapped: false,
    }));
    surface.name = 'AquariumWaterSurface';
    surface.rotation.x = -Math.PI / 2;
    surface.position.y = waterLevel;
    surface.renderOrder = 5;
    scene.add(surface);

    const cameraPosition = new THREE.Vector3();
    let hasReflection = !planar;

    function visibilityAt(height) {
      return THREE.MathUtils.smoothstep(height - waterLevel, 0.003, 0.040);
    }

    function update(timeSeconds, camera) {
      uniforms.uTime.value = Number.isFinite(timeSeconds) ? timeSeconds : 0;
      camera.getWorldPosition(cameraPosition);
      uniforms.uReflectionAmount.value = hasReflection ? visibilityAt(cameraPosition.y) : 0;
    }

    const water = { surface, update, time: uniforms.uTime, surfaceSlopeGLSL };
    if (!planar) return { ...water, renderReflection: () => false };

    const reflection = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      colorSpace: THREE.LinearSRGBColorSpace,
      depthBuffer: true,
    });
    reflection.texture.name = 'Aquarium water reflection';
    uniforms.uReflection = { value: reflection.texture };
    uniforms.uReflectionViewProjection = { value: new THREE.Matrix4() };
    const reflectedCamera = new THREE.PerspectiveCamera();
    const forward = new THREE.Vector3();
    const clipPlane = new THREE.Plane();
    const clip = new THREE.Vector4();
    const farCorner = new THREE.Vector4();
    const drawSize = new THREE.Vector2();

    function setReflectionView(camera) {
      camera.getWorldPosition(cameraPosition);
      if (visibilityAt(cameraPosition.y) <= 0) return false;

      reflectedCamera.position.copy(cameraPosition);
      reflectedCamera.position.y = 2 * waterLevel - cameraPosition.y;
      camera.getWorldDirection(forward);
      forward.y = -forward.y;
      reflectedCamera.up.set(0, 1, 0).transformDirection(camera.matrixWorld);
      reflectedCamera.up.y = -reflectedCamera.up.y;
      reflectedCamera.lookAt(forward.add(reflectedCamera.position));
      reflectedCamera.updateMatrixWorld(true);
      reflectedCamera.near = camera.near;
      reflectedCamera.far = camera.far;
      reflectedCamera.layers.mask = camera.layers.mask;
      reflectedCamera.projectionMatrix.copy(camera.projectionMatrix);
      // The mirror camera's local right axis reverses across the water plane.
      reflectedCamera.projectionMatrix.elements[8] *= -1;
      reflectedCamera.projectionMatrixInverse.copy(reflectedCamera.projectionMatrix).invert();

      // Replace the mirror projection's near plane with the water plane.
      // The rest of the projection, including screen X/Y, stays intact.
      clipPlane.setComponents(0, 1, 0, -waterLevel - 0.0008).applyMatrix4(reflectedCamera.matrixWorldInverse);
      clip.set(clipPlane.normal.x, clipPlane.normal.y, clipPlane.normal.z, clipPlane.constant);
      farCorner.set(clip.x < 0 ? -1 : 1, clip.y < 0 ? -1 : 1, 1, 1)
        .applyMatrix4(reflectedCamera.projectionMatrixInverse);
      const alignment = clip.dot(farCorner);
      if (!Number.isFinite(alignment) || alignment <= 0.00001) return false;
      clip.multiplyScalar(2 / alignment);
      const projection = reflectedCamera.projectionMatrix.elements;
      projection[2] = clip.x - projection[3];
      projection[6] = clip.y - projection[7];
      projection[10] = clip.z - projection[11];
      projection[14] = clip.w - projection[15];
      reflectedCamera.projectionMatrixInverse.copy(reflectedCamera.projectionMatrix).invert();
      uniforms.uReflectionViewProjection.value.multiplyMatrices(
        reflectedCamera.projectionMatrix, reflectedCamera.matrixWorldInverse,
      );
      return true;
    }

    function renderReflection(renderer, world, camera) {
      if (!setReflectionView(camera)) {
        hasReflection = false;
        uniforms.uReflectionAmount.value = 0;
        return false;
      }

      renderer.getDrawingBufferSize(drawSize);
      const scale = Math.min(0.5, 768 / Math.max(drawSize.x, drawSize.y, 1));
      const reflectionWidth = Math.max(1, Math.round(drawSize.x * scale));
      const reflectionHeight = Math.max(1, Math.round(drawSize.y * scale));
      if (reflection.width !== reflectionWidth || reflection.height !== reflectionHeight) {
        reflection.setSize(reflectionWidth, reflectionHeight);
      }
      const priorTarget = renderer.getRenderTarget();
      const wasVisible = surface.visible;
      surface.visible = false;
      try {
        renderer.setRenderTarget(reflection);
        renderer.clear();
        renderer.render(world, reflectedCamera);
      } finally {
        surface.visible = wasVisible;
        renderer.setRenderTarget(priorTarget);
      }
      hasReflection = true;
      uniforms.uReflectionAmount.value = visibilityAt(cameraPosition.y);
      return true;
    }

    return { ...water, renderReflection };
  };
})();
