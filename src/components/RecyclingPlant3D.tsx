import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

type PlantPresetKey = 'overview' | 'intake' | 'sorting' | 'digesters' | 'water';
type SkyMode = 'golden' | 'day' | 'dusk';
type TexMode = 'textured' | 'clean' | 'grid';

interface CamPreset {
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}

const PLANT_PRESETS: Record<PlantPresetKey, CamPreset> = {
  overview: { label: 'Overview', pos: [0, 26, 28], target: [0, 0, 0.2] },
  intake: { label: 'Weighbridge', pos: [-11, 15, 16], target: [-10.0, 0.2, -4.6] },
  sorting: { label: 'Sorting Lines', pos: [-1, 15, 16], target: [-1.5, 0.3, -4.0] },
  digesters: { label: 'Bio & Dispatch', pos: [11, 15, 16], target: [9.5, 0.2, -2.0] },
  water: { label: 'Clarifiers & Stack', pos: [-11, 15, 17], target: [-10.5, 0.2, 1.0] },
};

interface ZoneLabel {
  id: string;
  text: string;
  color: string;
  world: THREE.Vector3;
}

// World coords match exact 36 x 20.25 campus slab: x = (u - 0.5)*36, z = (v - 0.5)*20.25
const ZONE_LABELS: ZoneLabel[] = [
  { id: 'z1', text: '1 · Weighbridge & Gate', color: '#F59E0B', world: new THREE.Vector3(-11.2, 1.6, -5.0) },
  { id: 'z2', text: '2 · Material Recovery Facility', color: '#38BDF8', world: new THREE.Vector3(-2.1, 2.2, -5.4) },
  { id: 'z3', text: '3 · Organic Digesters', color: '#34D399', world: new THREE.Vector3(9.4, 2.0, -5.2) },
  { id: 'z4', text: '4 · Recyclables Dispatch', color: '#60A5FA', world: new THREE.Vector3(10.8, 1.8, 0.6) },
  { id: 'z5', text: '5 · E-Waste & Sorting', color: '#A78BFA', world: new THREE.Vector3(5.8, 1.4, 4.4) },
  { id: 'z6', text: '6 · C&D Aggregate Bay', color: '#FB923C', world: new THREE.Vector3(-0.4, 1.3, 5.6) },
  { id: 'z7', text: '7 · Effluent Treatment', color: '#2DD4BF', world: new THREE.Vector3(-7.6, 1.4, 4.6) },
  { id: 'z8', text: '8 · Energy Recovery Stack', color: '#FBBF24', world: new THREE.Vector3(-9.43, 3.6, -3.24) },
  { id: 'z9', text: '9 · Water Clarifiers', color: '#22D3EE', world: new THREE.Vector3(-12.8, 1.5, -0.3) },
  { id: 'z10', text: '10 · Central Control Cube', color: '#F472B6', world: new THREE.Vector3(-2.5, 2.0, 0.2) },
];

interface SkyTheme {
  label: string;
  stops: [number, string][];
  bg: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  cloudColor: number;
  cloudOpacity: number;
  campusTint: number;
}

const SKY_THEMES: Record<SkyMode, SkyTheme> = {
  golden: {
    label: 'Golden',
    stops: [
      [0, '#4479b8'],
      [0.42, '#84b2df'],
      [0.64, '#f4cfa0'],
      [0.84, '#d9b58e'],
      [1, '#b5a289'],
    ],
    bg: 0xc8d9ea,
    sunColor: 0xffe4bd,
    sunIntensity: 1.55,
    sunPos: [26, 20, 18],
    hemiSky: 0xdceeff,
    hemiGround: 0x8f7b62,
    hemiIntensity: 1.05,
    cloudColor: 0xfff0db,
    cloudOpacity: 0.78,
    campusTint: 0xfff6ea,
  },
  day: {
    label: 'Day',
    stops: [
      [0, '#2e73c4'],
      [0.45, '#6aa9e8'],
      [0.72, '#c8e2f7'],
      [1, '#dbe9f3'],
    ],
    bg: 0xbfdcf4,
    sunColor: 0xffffff,
    sunIntensity: 1.7,
    sunPos: [14, 34, 20],
    hemiSky: 0xeaf6ff,
    hemiGround: 0x7b897a,
    hemiIntensity: 1.15,
    cloudColor: 0xffffff,
    cloudOpacity: 0.84,
    campusTint: 0xffffff,
  },
  dusk: {
    label: 'Dusk',
    stops: [
      [0, '#0b1429'],
      [0.36, '#1e2c52'],
      [0.58, '#543f66'],
      [0.76, '#b5635f'],
      [1, '#1d2438'],
    ],
    bg: 0x16213b,
    sunColor: 0xffa06b,
    sunIntensity: 1.0,
    sunPos: [-26, 12, -12],
    hemiSky: 0x4f68a8,
    hemiGround: 0x222030,
    hemiIntensity: 0.85,
    cloudColor: 0xd9918b,
    cloudOpacity: 0.5,
    campusTint: 0xd6dff2,
  },
};

const _proj = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function paintSkyCanvas(ctx: CanvasRenderingContext2D, theme: SkyTheme) {
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  for (const [stop, color] of theme.stops) g.addColorStop(stop, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
}

interface SurfaceMaps {
  color: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

// Deterministic, tileable-ish PBR maps. These add material response to the
// ground and plinth without changing the colour artwork baked into the campus.
function makeSurfaceMaps(
  kind: 'earth' | 'concrete',
  w: number,
  h: number,
  repeatX: number,
  repeatY: number,
): SurfaceMaps {
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  for (const c of [colorCanvas, bumpCanvas, roughCanvas]) {
    c.width = w;
    c.height = h;
  }
  const colorCtx = colorCanvas.getContext('2d')!;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const roughCtx = roughCanvas.getContext('2d')!;
  const base = kind === 'earth' ? [52, 65, 48] : [105, 108, 108];
  colorCtx.fillStyle = `rgb(${base.join(',')})`;
  colorCtx.fillRect(0, 0, w, h);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, w, h);
  roughCtx.fillStyle = kind === 'earth' ? '#e8e8e8' : '#d8d8d8';
  roughCtx.fillRect(0, 0, w, h);

  // Multi-scale grain: broad mineral variation plus fine surface aggregate.
  let seed = kind === 'earth' ? 91827 : 41063;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 26000; i++) {
    const x = random() * w;
    const y = random() * h;
    const r = kind === 'earth' ? 1.5 + random() * 9 : 0.5 + random() * 3.5;
    const delta = Math.floor((random() - 0.5) * (kind === 'earth' ? 30 : 42));
    const rgb = base.map((v) => THREE.MathUtils.clamp(v + delta, 0, 255));
    colorCtx.fillStyle = `rgba(${rgb.join(',')},${0.08 + random() * 0.2})`;
    colorCtx.beginPath();
    colorCtx.arc(x, y, r, 0, Math.PI * 2);
    colorCtx.fill();
    const height = Math.floor(112 + random() * 32);
    bumpCtx.fillStyle = `rgba(${height},${height},${height},${0.12 + random() * 0.25})`;
    bumpCtx.fillRect(x, y, kind === 'earth' ? 2 : 1, kind === 'earth' ? 2 : 1);
    const rough = Math.floor(kind === 'earth' ? 205 + random() * 45 : 155 + random() * 90);
    roughCtx.fillStyle = `rgba(${rough},${rough},${rough},0.22)`;
    roughCtx.fillRect(x, y, 2, 2);
  }
  const makeTexture = (canvas: HTMLCanvasElement, colorSpace: THREE.ColorSpace) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 8;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  };
  return {
    color: makeTexture(colorCanvas, THREE.SRGBColorSpace),
    bump: makeTexture(bumpCanvas, THREE.NoColorSpace),
    roughness: makeTexture(roughCanvas, THREE.NoColorSpace),
  };
}

export default function RecyclingPlant3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const pausedRef = useRef(false);
  const skyModeRef = useRef<SkyMode>('golden');
  const applySkyRef = useRef<((m: SkyMode) => void) | null>(null);
  const applyTexRef = useRef<((m: TexMode) => void) | null>(null);
  const presetRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const [paused, setPaused] = useState(false);
  const [activePreset, setActivePreset] = useState<PlantPresetKey>('overview');
  const [skyMode, setSkyMode] = useState<SkyMode>('golden');
  const [texMode, setTexMode] = useState<TexMode>('textured');

  const setPausedBoth = (next: boolean, notifyParent = true) => {
    pausedRef.current = next;
    setPaused(next);
    if (notifyParent && window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'brillianex-plant3d-paused', paused: next }, window.location.origin);
    }
  };

  const changeSky = (mode: SkyMode) => {
    skyModeRef.current = mode;
    setSkyMode(mode);
    applySkyRef.current?.(mode);
  };

  const changeTex = (mode: TexMode) => {
    setTexMode(mode);
    applyTexRef.current?.(mode);
  };

  const goPreset = (key: PlantPresetKey) => {
    setActivePreset(key);
    const pr = PLANT_PRESETS[key];
    presetRef.current = {
      pos: new THREE.Vector3(...pr.pos),
      target: new THREE.Vector3(...pr.target),
    };
  };

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data && e.data.type === 'plant3d-set-paused') {
        setPausedBoth(Boolean(e.data.paused), false);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 450;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const aniso = renderer.capabilities.getMaxAnisotropy();

    // Scene + crisp sky dome (NO fog so campus stays 100% tack-sharp!)
    const scene = new THREE.Scene();
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 256;
    const sctx = skyCanvas.getContext('2d')!;
    paintSkyCanvas(sctx, SKY_THEMES.golden);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    scene.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(125, 24, 16),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
      )
    );
    scene.background = new THREE.Color(SKY_THEMES.golden.bg);
    scene.fog = null;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.2, 240);
    const computeFitDistance = (w: number, h: number) => {
      const aspect = Math.max(0.65, w / Math.max(1, h));
      return aspect < 1.35 ? 43 : aspect < 1.65 ? 36 : 33;
    };
    const initDist = computeFitDistance(width, height);
    camera.position.set(0, initDist * 0.78, initDist * 0.86);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...PLANT_PRESETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.minPolarAngle = Math.PI * 0.16;
    controls.enableZoom = true;
    controls.minDistance = 13;
    controls.maxDistance = 62;
    controls.enablePan = false;
    controls.addEventListener('start', () => {
      presetRef.current = null;
    });

    // Subtle atmospheric lighting rig matching the photorealistic illustration
    const hemi = new THREE.HemisphereLight(
      SKY_THEMES.golden.hemiSky,
      SKY_THEMES.golden.hemiGround,
      SKY_THEMES.golden.hemiIntensity
    );
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(SKY_THEMES.golden.sunColor, SKY_THEMES.golden.sunIntensity);
    sun.position.set(...SKY_THEMES.golden.sunPos);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 20;
    sun.shadow.camera.bottom = -20;
    sun.shadow.bias = -0.00015;
    scene.add(sun);

    // Drifting ambient sky clouds well above the campus
    const cloudMat = new THREE.MeshBasicMaterial({
      color: SKY_THEMES.golden.cloudColor,
      transparent: true,
      opacity: SKY_THEMES.golden.cloudOpacity,
      depthWrite: false,
    });
    const clouds: { group: THREE.Group; speed: number; span: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const rad = 2.0 + (p % 2) * 0.8;
        const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), cloudMat);
        m.position.set((p - 1) * 2.4, (p % 2) * 0.35, (p - 1) * 0.5);
        m.scale.set(1.4, 0.48, 0.9);
        g.add(m);
      }
      g.position.set(-54 + i * 12, 22 + (i % 3) * 3.5, -24 + (i % 4) * 9);
      scene.add(g);
      clouds.push({ group: g, speed: 0.4 + (i % 3) * 0.18, span: 64 });
    }

    // Outer surrounding terrain with Texture / Clean / Grid modes
    const terrainMaps = makeSurfaceMaps('earth', 1024, 1024, 18, 18);
    const groundMat = new THREE.MeshStandardMaterial({
      map: terrainMaps.color,
      roughnessMap: terrainMaps.roughness,
      roughness: 0.96,
      bumpMap: terrainMaps.bump,
      bumpScale: 0.14,
    });
    const outerGround = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), groundMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.58;
    outerGround.receiveShadow = true;
    scene.add(outerGround);

    const surveyGrid = new THREE.GridHelper(160, 48, 0x38bdf8, 0x64748b);
    surveyGrid.position.y = -0.54;
    surveyGrid.visible = false;
    (surveyGrid.material as THREE.Material).transparent = true;
    (surveyGrid.material as THREE.Material).opacity = 0.42;
    scene.add(surveyGrid);

    applyTexRef.current = (mode: TexMode) => {
      if (mode === 'textured') {
        groundMat.map = terrainMaps.color;
        groundMat.roughnessMap = terrainMaps.roughness;
        groundMat.bumpMap = terrainMaps.bump;
        groundMat.bumpScale = 0.14;
        groundMat.color.setHex(0xffffff);
        surveyGrid.visible = false;
      } else if (mode === 'clean') {
        groundMat.bumpMap = null;
        groundMat.map = null;
        groundMat.roughnessMap = null;
        groundMat.color.setHex(0x364152);
        surveyGrid.visible = false;
      } else {
        groundMat.bumpMap = null;
        groundMat.map = null;
        groundMat.roughnessMap = null;
        groundMat.color.setHex(0x111a2b);
        surveyGrid.visible = true;
      }
      groundMat.needsUpdate = true;
    };

    // Raised beveled plinth holding the exact photorealistic campus illustration
    const plinthMaps = makeSurfaceMaps('concrete', 1024, 512, 7, 4);
    const plinthMat = new THREE.MeshStandardMaterial({
      map: plinthMaps.color,
      bumpMap: plinthMaps.bump,
      bumpScale: 0.055,
      roughnessMap: plinthMaps.roughness,
      roughness: 0.86,
      metalness: 0.04,
      color: 0x9aa0a5,
    });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(36.7, 0.56, 20.95), plinthMat);
    plinth.position.y = -0.3;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);

    // Photorealistic Integrated Recycling Plant campus (exact un-washed original artwork!)
    // Zero mismatched blocky trucks driving over painted roofs!
    const baseWidth = 36;
    const baseDepth = 20.25;
    const campusMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    const texLoader = new THREE.TextureLoader();
    texLoader.load('/assets/recycling_plant_3d_iso.jpg', (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = aniso;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      campusMat.map = tex;
      campusMat.needsUpdate = true;
    });
    const campusBase = new THREE.Mesh(new THREE.PlaneGeometry(baseWidth, baseDepth), campusMat);
    campusBase.rotation.x = -Math.PI / 2;
    campusBase.position.y = 0.0;
    campusBase.receiveShadow = true;
    scene.add(campusBase);

    // EXACT-ALIGNED water clarifier ripples directly over the 3 painted circular blue tanks (left side of photo)
    // Coordinates mapped from image UV: back-left (0.129, 0.436), front-left (0.129, 0.517), front-right (0.181, 0.520)
    const tankPositions: [number, number][] = [
      [(0.129 - 0.5) * 36, (0.436 - 0.5) * 20.25],
      [(0.129 - 0.5) * 36, (0.517 - 0.5) * 20.25],
      [(0.181 - 0.5) * 36, (0.520 - 0.5) * 20.25],
    ];
    const ripples: THREE.Mesh[] = [];
    tankPositions.forEach(([tx, tz]) => {
      const rg = new THREE.Mesh(
        new THREE.RingGeometry(0.22, 0.28, 28),
        new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      rg.rotation.x = -Math.PI / 2;
      rg.position.set(tx, 0.03, tz);
      scene.add(rg);
      ripples.push(rg);
    });

    // EXACT-ALIGNED buoyant treated-steam plume rising from the tall smokestack tip (u = 0.238, v = 0.340)
    const stackX = (0.238 - 0.5) * 36;
    const stackZ = (0.340 - 0.5) * 20.25;
    const steamPuffs: THREE.Mesh[] = [];
    for (let i = 0; i < 8; i++) {
      const pf = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 10, 8),
        new THREE.MeshBasicMaterial({
          color: 0xf8fafc,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      pf.position.set(stackX, 0.25, stackZ);
      scene.add(pf);
      steamPuffs.push(pf);
    }

    // Subtle soft ambient light sweep across the campus in Dusk/Golden/Day
    const duskGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    const lampCoords: [number, number][] = [
      [-11.2, -4.6], [-2.5, 0.2], [9.4, -4.8], [10.8, 0.6], [-12.2, -0.4],
    ];
    lampCoords.forEach(([lx, lz]) => {
      const glow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), duskGlowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(lx, 0.04, lz);
      scene.add(glow);
    });

    const applySkyTheme = (mode: SkyMode) => {
      const th = SKY_THEMES[mode];
      paintSkyCanvas(sctx, th);
      skyTex.needsUpdate = true;
      scene.background = new THREE.Color(th.bg);
      sun.color.setHex(th.sunColor);
      sun.intensity = th.sunIntensity;
      sun.position.set(...th.sunPos);
      hemi.color.setHex(th.hemiSky);
      hemi.groundColor.setHex(th.hemiGround);
      hemi.intensity = th.hemiIntensity;
      cloudMat.color.setHex(th.cloudColor);
      cloudMat.opacity = th.cloudOpacity;
      campusMat.color.setHex(th.campusTint);
      duskGlowMat.opacity = mode === 'dusk' ? 0.16 : 0.0;
    };
    applySkyRef.current = applySkyTheme;

    if (!isSoftwareGl) renderer.compile(scene, camera);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 450;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (ro && container) ro.observe(container);

    let frameId = 0;
    let disposed = false;
    let simTime = 0;
    let lastNow = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const updateLabels = () => {
      const show = pausedRef.current;
      const w = container!.clientWidth || 800;
      const h = container!.clientHeight || 450;
      for (const z of ZONE_LABELS) {
        const el = labelElsRef.current[z.id];
        if (!el) continue;
        if (!show) {
          el.style.opacity = '0';
          continue;
        }
        _proj.copy(z.world).project(camera);
        const vis = _proj.z >= -1 && _proj.z <= 1;
        const sx = (_proj.x * 0.5 + 0.5) * w;
        const sy = (-_proj.y * 0.5 + 0.5) * h;
        el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
        el.style.opacity = vis ? '1' : '0';
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastNow) / 1000, 0.08);
      lastNow = now;

      if (presetRef.current) {
        const lam = 5.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, presetRef.current.pos.x, lam, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, presetRef.current.pos.y, lam, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, presetRef.current.pos.z, lam, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, presetRef.current.target.x, lam, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, presetRef.current.target.y, lam, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, presetRef.current.target.z, lam, dt);
        if (camera.position.distanceTo(presetRef.current.pos) < 0.08) presetRef.current = null;
      }

      if (!pausedRef.current) {
        simTime += dt;

        for (const cl of clouds) {
          cl.group.position.x += cl.speed * dt;
          if (cl.group.position.x > cl.span) cl.group.position.x = -cl.span;
        }

        ripples.forEach((rg, i) => {
          const cyc = (simTime * 0.36 + i * 0.33) % 1;
          rg.scale.setScalar(0.55 + cyc * 2.2);
          (rg.material as THREE.MeshBasicMaterial).opacity = (1 - cyc) * 0.55;
        });

        steamPuffs.forEach((pf, idx) => {
          const cyc = (simTime * 0.24 + idx / steamPuffs.length) % 1;
          pf.position.set(
            stackX + cyc * 1.45 + Math.sin(simTime * 0.8 + idx) * 0.14,
            0.25 + cyc * 3.8,
            stackZ - cyc * 0.65
          );
          pf.scale.setScalar(0.55 + cyc * 1.7);
          (pf.material as THREE.MeshBasicMaterial).opacity =
            (1 - cyc) * (skyModeRef.current === 'dusk' ? 0.26 : 0.42);
        });
      }

      controls.update();
      renderer.render(scene, camera);
      updateLabels();

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      if (ro) ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#162133] select-none">
      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {ZONE_LABELS.map((z) => (
            <div
              key={z.id}
              ref={(el) => {
                labelElsRef.current[z.id] = el;
              }}
              style={{ opacity: 0, borderColor: z.color }}
              className="absolute top-0 left-0 whitespace-nowrap rounded-md border bg-[#091224]/92 px-2.5 py-1 text-[11px] font-semibold text-slate-100 transition-opacity duration-200"
            >
              {z.text}
            </div>
          ))}
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-700/70 bg-[#0b1426] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(PLANT_PRESETS) as PlantPresetKey[]).map((key) => {
            const on = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => goPreset(key)}
                className={`shrink-0 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[11px] font-semibold leading-none transition-colors ${
                  on
                    ? 'border-emerald-400/80 bg-emerald-400/18 text-white'
                    : 'border-slate-600/50 bg-slate-800/55 text-slate-200 hover:border-emerald-400/60 hover:text-white'
                }`}
              >
                {PLANT_PRESETS[key].label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-md border border-slate-700/80 bg-slate-900/70 p-0.5" role="group" aria-label="Surface texture background">
            {([['textured', 'Texture'], ['clean', 'Clean'], ['grid', 'Grid']] as [TexMode, string][]).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                onClick={() => changeTex(m)}
                className={`shrink-0 whitespace-nowrap rounded px-2 py-1 text-[11px] font-semibold leading-none transition-colors ${
                  texMode === m
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 rounded-md border border-slate-700/80 bg-slate-900/70 p-0.5" role="group" aria-label="Sky lighting">
            {(['day', 'golden', 'dusk'] as SkyMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => changeSky(m)}
                className={`shrink-0 whitespace-nowrap rounded px-2 py-1 text-[11px] font-semibold leading-none transition-colors ${
                  skyMode === m
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {SKY_THEMES[m].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPausedBoth(!paused)}
            className={`shrink-0 whitespace-nowrap rounded-md border px-3 py-1.5 text-[11px] font-semibold leading-none transition-colors ${
              paused
                ? 'border-amber-400/80 bg-amber-400/20 text-amber-100'
                : 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
            }`}
          >
            {paused ? 'Play' : 'Pause'}
          </button>
        </div>
      </div>
    </div>
  );
}
