(function () {
  'use strict';

  const defaults = {
    refractionEnabled: true,
    refractionScale: 0.5,
    refractionSamples: 0,
    waterReflectionMode: 'ibl',
    shadowsEnabled: true,
    causticsMode: 'lut',
    roomGrainEnabled: true,
  };
  const QUALITY_PRESETS = {
    high: { ...defaults, maxPixelRatio: 2, shadowMapSize: 1024, looseGrainsScale: 1 },
    medium: { ...defaults, maxPixelRatio: 1.5, shadowMapSize: 512, looseGrainsScale: 0.45 },
    low: {
      ...defaults,
      maxPixelRatio: 1,
      refractionEnabled: false,
      refractionScale: 0,
      shadowsEnabled: false,
      shadowMapSize: 0,
      looseGrainsScale: 0,
      roomGrainEnabled: false,
    },
  };
  const storageKey = 'aquarium_quality';

  function validTier(value) {
    return Object.prototype.hasOwnProperty.call(QUALITY_PRESETS, value);
  }

  function initialMode(params) {
    const requested = params.get('quality');
    if (validTier(requested)) return requested;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (validTier(saved)) return saved;
    } catch {
      // Storage can be disabled, including for file:// URLs.
    }
    return 'auto';
  }

  function detectTier(renderer, isMobile) {
    const gl = renderer?.getContext();
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    const gpu = gl?.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER) || '';
    const cores = navigator.hardwareConcurrency;
    const memory = navigator.deviceMemory;
    if (cores <= 2 || memory <= 2 || /SwiftShader|llvmpipe|software rasterizer/i.test(gpu)) return 'low';
    if (/Adreno\D*(?:[2345]\d\d|61\d)|Mali-(?:T|G(?:31|51|52)\b)/i.test(gpu)) return 'low';
    if (isMobile || /Intel.*(?:UHD|HD Graphics)|Adreno|Mali/i.test(gpu)) {
      return cores <= 4 || memory <= 4 ? 'low' : 'medium';
    }
    if (cores >= 8 && !(memory <= 4) && /Apple|GeForce|Radeon|NVIDIA/i.test(gpu)) return 'high';
    return 'medium';
  }

  window.createAquariumQuality = function ({ renderer, isMobile, onScaleChange } = {}) {
    const params = new URLSearchParams(window.location.search);
    const drsEnabled = params.get('drs') !== '0';
    const samples = new Float64Array(45);
    let cursor = 0;
    let count = 0;
    let sum = 0;
    let fastFrames = 0;
    let autoTier;

    const quality = { drsEnabled, setMode, updateFrameTime };
    applyMode(initialMode(params));
    return quality;

    function applyMode(mode) {
      const tier = mode === 'auto' ? (autoTier ??= detectTier(renderer, isMobile)) : mode;
      Object.assign(quality, QUALITY_PRESETS[tier], { tier, mode, drsScale: 1 });
      if (tier === 'high' && isMobile) quality.maxPixelRatio = 1.75;
      resetSamples();
    }

    function setMode(mode) {
      if (mode !== 'auto' && !validTier(mode)) return;
      try {
        window.localStorage.setItem(storageKey, mode);
      } catch {
        // The selection still applies for this session.
      }
      if (mode === quality.mode) return;
      applyMode(mode);
      onScaleChange?.(quality.drsScale);
    }

    function resetSamples() {
      samples.fill(0);
      cursor = count = sum = fastFrames = 0;
    }

    function updateFrameTime(frameMs) {
      if (!drsEnabled || !Number.isFinite(frameMs) || frameMs <= 0) return;
      sum += frameMs - samples[cursor];
      samples[cursor] = frameMs;
      cursor = (cursor + 1) % samples.length;
      if (count < samples.length) count++;
      const average = sum / count;
      fastFrames = average < 13 ? fastFrames + 1 : 0;
      if (count < samples.length) return;

      const scale = quality.drsScale;
      if (average > 22 && scale > 0.65) {
        quality.drsScale = Math.max(0.65, Math.round(scale * 100 - 10) / 100);
      } else if (fastFrames >= 120 && scale < 1) {
        quality.drsScale = Math.min(1, Math.round(scale * 100 + 5) / 100);
      } else {
        return;
      }
      // Measure a full window at the new resolution before another reduction.
      resetSamples();
      onScaleChange?.(quality.drsScale);
    }
  };
})();
