(function () {
  'use strict';

  const kinds = ['fish', 'plant', 'stone', 'substrate'];
  const http = /^https?:$/.test(location.protocol);
  const requests = new Map();
  const models = new Map();
  let catalog, loader;
  const section = kind => kind === 'sand' ? 'substrate' : kind;

  function once(url, start) {
    if (!requests.has(url)) {
      const request = start().catch(error => {
        requests.delete(url);
        throw error;
      });
      requests.set(url, request);
    }
    return requests.get(url);
  }

  function localPath(path) {
    if (typeof path !== 'string' || !path.startsWith('assets/') ||
        !new URL(path, document.baseURI).href.startsWith(new URL('assets/', document.baseURI).href)) {
      throw new Error('素材路径必须位于 assets 目录内');
    }
    return path;
  }

  function validate(source) {
    if (source.version !== 1) throw new Error('素材清单版本不兼容');
    for (const kind of kinds) {
      const ids = new Set();
      for (const entry of source[kind]) {
        if (!entry.id || !entry.label || ids.has(entry.id)) throw new Error('素材标识缺失或重复 ' + entry.id);
        ids.add(entry.id);
        if (entry.source === 'glb') localPath(entry.model);
        else if (entry.source !== 'builtin') throw new Error('素材类型无效 ' + entry.id);
        if (entry.thumb) localPath(entry.thumb);
      }
      if (window.AQUARIUM_BUILTINS[kind].some(item => !ids.has(item.id))) throw new Error('缺少开场素材 ' + kind);
    }
    return source;
  }

  async function init() {
    catalog = window.AQUARIUM_BUILTINS;
    if (http) {
      try {
        const path = 'assets/catalog/catalog.json';
        const response = location.hostname.endsWith('.github.io')
          ? await fetch(aquariumAssetURL(path))
          : await fetch(path, { cache: 'no-cache' });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        catalog = validate(await response.json());
      } catch (error) {
        console.warn('素材清单不可用，使用内置素材', error);
      }
    }
    return Object.fromEntries(kinds.map(kind => [
      kind === 'substrate' ? 'sand' : kind, catalog[kind].map(entry => [entry.id, entry.label]),
    ]));
  }

  function setRenderer(renderer) {
    if (!http) return;
    const textures = new AquariumKTX2Loader().setTranscoderPath('vendor/basis/').setWorkerLimit(2);
    textures.detectSupport(renderer);
    loader = new AquariumGLTFLoader().setKTX2Loader(textures).setMeshoptDecoder(MeshoptDecoder);
  }

  function loadGLB(url) {
    return once(localPath(url), () => loader.loadAsync(aquariumAssetURL(url)));
  }

  function loadScript(src) {
    return once(localPath(src), () => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = () => reject(new Error('素材载入失败 ' + src));
      script.src = aquariumAssetURL(src);
      document.head.append(script);
    }));
  }

  function get(kind, id) {
    return catalog[section(kind)].find(item => item.id === id);
  }

  async function ensure(kind, id) {
    const entry = get(kind, id);
    if (!entry) throw new Error('未知素材 ' + id);
    // Only run the project's built-in scripts, never a script from an imported model.
    const builtin = window.AQUARIUM_BUILTINS[section(kind)].find(item => item.id === (entry.base || id));
    if (kind === 'stone' && id === 'tripoOhko') await loadScript('assets/stone/tripo/ohko-runtime.js');
    for (const src of builtin?.scripts || []) await loadScript(src);
    if (entry.source === 'glb' && !models.has(entry)) {
      const gltf = await loadGLB(entry.model);
      models.set(entry, gltf.scene);
    }
  }

  function model(kind, id) {
    return models.get(get(kind, id)).clone(true);
  }

  // Resolve the catalog in parallel with the remaining deferred scripts.
  window.aquariumAssets = { ready: init(), setRenderer, get, ensure, model, loadGLB, loadScript };
})();
