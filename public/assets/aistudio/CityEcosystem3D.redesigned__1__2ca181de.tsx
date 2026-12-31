import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

type CamPresetKey = 'overview' | 'repair' | 'command' | 'roundabout' | 'plant';
type SkyMode = 'golden' | 'day' | 'dusk';
type TexMode = 'textured' | 'clean' | 'grid';

interface SkyTheme {
  label: string;
  stops: [number, string][];
  bg: number;
  fog: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  cloudColor: number;
  cloudOpacity: number;
  exposure: number;
}

const CITY_SKY_THEMES: Record<SkyMode, SkyTheme> = {
  golden: {
    label: 'Golden',
    stops: [
      [0, '#4f86c6'],
      [0.36, '#84b2df'],
      [0.55, '#c8dceb'],
      [0.68, '#f0d7b5'],
      [0.78, '#e3be92'],
      [1, '#c6b097'],
    ],
    bg: 0xc8dceb,
    fog: 0xdcc9ae,
    fogDensity: 0.0068,
    sunColor: 0xfff0d1,
    sunIntensity: 2.75,
    sunPos: [28, 30, 18],
    hemiSky: 0xd4e8ff,
    hemiGround: 0x9c7f5a,
    hemiIntensity: 1.02,
    rimColor: 0xa3c9f0,
    rimIntensity: 0.65,
    cloudColor: 0xfff2de,
    cloudOpacity: 0.85,
    exposure: 1.02,
  },
  day: {
    label: 'Day',
    stops: [
      [0, '#2d72c2'],
      [0.4, '#6aaae8'],
      [0.64, '#c5e1f8'],
      [0.82, '#e4eff7'],
      [1, '#c7d5de'],
    ],
    bg: 0xc0ddf4,
    fog: 0xcce0ee,
    fogDensity: 0.0058,
    sunColor: 0xfffaf0,
    sunIntensity: 2.95,
    sunPos: [16, 38, 20],
    hemiSky: 0xe6f4ff,
    hemiGround: 0x808c72,
    hemiIntensity: 1.18,
    rimColor: 0xa5cbf2,
    rimIntensity: 0.7,
    cloudColor: 0xffffff,
    cloudOpacity: 0.9,
    exposure: 1.0,
  },
  dusk: {
    label: 'Dusk',
    stops: [
      [0, '#0f1b38'],
      [0.34, '#24345c'],
      [0.54, '#60456e'],
      [0.67, '#bc655f'],
      [0.78, '#e39062'],
      [1, '#262b3d'],
    ],
    bg: 0x1a2642,
    fog: 0x282f4a,
    fogDensity: 0.0095,
    sunColor: 0xff9b66,
    sunIntensity: 1.3,
    sunPos: [-30, 11, -14],
    hemiSky: 0x526cac,
    hemiGround: 0x262133,
    hemiIntensity: 0.72,
    rimColor: 0x4b7ecc,
    rimIntensity: 0.78,
    cloudColor: 0xd9918b,
    cloudOpacity: 0.56,
    exposure: 1.12,
  },
};

interface CamPreset {
  label: string;
  pos: [number, number, number];
  target: [number, number, number];
}

const CAM_PRESETS: Record<CamPresetKey, CamPreset> = {
  overview: { label: 'Overview', pos: [29, 25, 31], target: [0.2, 1.2, 0.2] },
  repair: { label: 'Road Repair', pos: [-2.5, 8.5, 19], target: [-6.2, 0.8, 7.6] },
  command: { label: 'Command Center', pos: [-28, 15, 22], target: [-15, 4.2, -2] },
  roundabout: { label: 'Kaiserbagh Circle', pos: [14, 13, 16], target: [0, 2.0, 0] },
  plant: { label: 'Recycling Plant', pos: [29, 15, 20], target: [15.5, 2.0, -2.5] },
};

interface LabelDef {
  id: string;
  text: string;
  color: string;
  world: THREE.Vector3;
}

const LABELS: LabelDef[] = [
  { id: 'cmd', text: 'Brillianex Command Center', color: '#38BDF8', world: new THREE.Vector3(-15, 12.2, -2) },
  { id: 'rep', text: 'Field Crew · Barricaded Repair', color: '#F59E0B', world: new THREE.Vector3(-6.2, 3.1, 7.6) },
  { id: 'cam', text: 'PrahariX CCTV Camera', color: '#22D3EE', world: new THREE.Vector3(-1.8, 5.2, 5.6) },
  { id: 'arch', text: 'Kaiserbagh Circle Monument', color: '#FDE68A', world: new THREE.Vector3(0, 7.4, 0) },
  { id: 'baz', text: 'Nawabi Bazaar Arcade', color: '#FB923C', world: new THREE.Vector3(5, 4.6, -10.5) },
  { id: 'plt', text: 'Integrated Recycling Plant', color: '#34D399', world: new THREE.Vector3(16, 6.6, -2.5) },
];

// Reusable math helpers outside the render loop (zero GC churn)
const _projVec = new THREE.Vector3();
const _pt = new THREE.Vector3();
const _ptNext = new THREE.Vector3();
const _ptPrev = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _velNext = new THREE.Vector3();

function paintCitySky(ctx: CanvasRenderingContext2D, theme: SkyTheme) {
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  for (const [stop, color] of theme.stops) grad.addColorStop(stop, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 256);
}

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

function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  maxAniso: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  return tex;
}

/**
 * Brillianex Connected City — cinematic WebGL scene.
 * Vehicle and pedestrian motion is kinematic (path-length based), with
 * physically-derived wheel rotation, bounded steering, lateral-load body roll,
 * damped suspension response and distance-based pedestrian stride.
 * This is not a rigid-body engineering simulator; collisions and structural
 * mechanics are not solved by a full physics engine.
 */
export default function CityEcosystem3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelElsRef = useRef<Record<string, HTMLDivElement | null>>({});
  const pausedRef = useRef(false);
  const presetRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const [paused, setPaused] = useState(false);
  const [activePreset, setActivePreset] = useState<CamPresetKey>('overview');
  const [skyMode, setSkyMode] = useState<SkyMode>('golden');
  const [texMode, setTexMode] = useState<TexMode>('textured');
  const skyModeRef = useRef<SkyMode>('golden');
  const applySkyRef = useRef<((m: SkyMode) => void) | null>(null);
  const applyTexRef = useRef<((m: TexMode) => void) | null>(null);

  const changeSky = (mode: SkyMode) => {
    skyModeRef.current = mode;
    setSkyMode(mode);
    applySkyRef.current?.(mode);
  };

  const changeTex = (mode: TexMode) => {
    setTexMode(mode);
    applyTexRef.current?.(mode);
  };

  const setPausedBoth = (next: boolean, notifyParent = true) => {
    pausedRef.current = next;
    setPaused(next);
    if (notifyParent && window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'brillianex-city3d-paused', paused: next }, window.location.origin);
    }
  };

  const goPreset = (key: CamPresetKey) => {
    setActivePreset(key);
    const p = CAM_PRESETS[key];
    presetRef.current = {
      pos: new THREE.Vector3(...p.pos),
      target: new THREE.Vector3(...p.target),
    };
  };

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data && e.data.type === 'city3d-set-paused') {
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

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
    // Filmic highlight roll-off and physically based materials preserve detail in bright plaster and glass.
    renderer.toneMappingExposure = 1.0;
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.info.autoReset = true;
    container.appendChild(renderer.domElement);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    // Scene + dynamic sky dome (Golden / Day / Dusk)
    const scene = new THREE.Scene();
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 256;
    const skyCtx = skyCanvas.getContext('2d')!;
    paintCitySky(skyCtx, CITY_SKY_THEMES.golden);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(118, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    );
    scene.add(skyDome);
    const fog = new THREE.FogExp2(CITY_SKY_THEMES.golden.fog, CITY_SKY_THEMES.golden.fogDensity);
    scene.background = new THREE.Color(CITY_SKY_THEMES.golden.bg);
    scene.fog = fog;

    // Drifting volumetric-style 3D clouds
    const cloudMat = new THREE.MeshStandardMaterial({
      color: CITY_SKY_THEMES.golden.cloudColor,
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: CITY_SKY_THEMES.golden.cloudOpacity,
      depthWrite: false,
      fog: false,
    });
    const clouds: { group: THREE.Group; speed: number; span: number }[] = [];
    for (let i = 0; i < 14; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let p = 0; p < puffs; p++) {
        const rad = 2.2 + Math.random() * 1.8;
        const m = new THREE.Mesh(new THREE.SphereGeometry(rad, 10, 8), cloudMat);
        m.position.set((p - puffs / 2) * 2.2, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 1.5);
        m.scale.set(1.4, 0.5, 0.92);
        cg.add(m);
      }
      cg.position.set(-64 + i * 10.2, 26 + (i % 3) * 4.2, -32 + (i % 5) * 14);
      scene.add(cg);
      clouds.push({ group: cg, speed: 0.42 + (i % 3) * 0.2, span: 76 });
    }

    // Studio environment reflections (mandatory for PBR metals & glass)
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.2, 220);
    camera.position.set(...CAM_PRESETS.overview.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAM_PRESETS.overview.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI * 0.45;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.enableZoom = true; // Bounded zoom keeps the city legible while allowing inspection
    controls.enablePan = false;
    controls.minDistance = 10;
    controls.maxDistance = 68;
    controls.addEventListener('start', () => {
      presetRef.current = null;
    });

    // Crisp afternoon golden sunlight matching the Kaiserbagh Circle video
    const hemi = new THREE.HemisphereLight(0xd4e8ff, 0x9c7f5a, 1.02);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff0d1, 2.75);
    keyLight.position.set(28, 30, 18);
    keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyLight.shadow.mapSize.set(3072, 3072);
      keyLight.shadow.camera.near = 6;
      keyLight.shadow.camera.far = 104;
      const d = 32;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.00045;
      keyLight.shadow.normalBias = 0.025;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xa3c9f0, 0.65);
    rimLight.position.set(-24, 20, -22);
    scene.add(rimLight);

    // Wire dynamic sky/atmosphere switcher
    applySkyRef.current = (mode: SkyMode) => {
      const th = CITY_SKY_THEMES[mode];
      paintCitySky(skyCtx, th);
      skyTex.needsUpdate = true;
      scene.background = new THREE.Color(th.bg);
      fog.color.setHex(th.fog);
      fog.density = th.fogDensity;
      keyLight.color.setHex(th.sunColor);
      keyLight.intensity = th.sunIntensity;
      keyLight.position.set(...th.sunPos);
      hemi.color.setHex(th.hemiSky);
      hemi.groundColor.setHex(th.hemiGround);
      hemi.intensity = th.hemiIntensity;
      rimLight.color.setHex(th.rimColor);
      rimLight.intensity = th.rimIntensity;
      cloudMat.color.setHex(th.cloudColor);
      cloudMat.opacity = th.cloudOpacity;
      renderer.toneMappingExposure = th.exposure;
    };

    // Procedural Textures (photorealistic sunlit Lucknow surface grain)
    const asphaltTex = makeCanvasTexture(
      1024,
      1024,
      (ctx, w, h) => {
        ctx.fillStyle = '#363940';
        ctx.fillRect(0, 0, w, h);
        // Multi-scale bitumen aggregate: fine mineral grain, exposed stones and subtle tyre-polished bands.
        for (let i = 0; i < 52000; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          const v = 38 + Math.floor(Math.random() * 44);
          const warm = Math.floor(Math.random() * 6);
          ctx.fillStyle = `rgb(${v + warm},${v + 2},${v})`;
          const r = Math.random() > 0.88 ? 4 : Math.random() > 0.55 ? 2 : 1;
          ctx.fillRect(x, y, r, r);
        }
        // Fine mineral dust and tiny reflective aggregate flecks.
        for (let i = 0; i < 18000; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.fillStyle = Math.random() > 0.5 ? 'rgba(180,174,158,0.12)' : 'rgba(8,10,14,0.18)';
          ctx.fillRect(x, y, 1, 1);
        }
        // Subtle patched bitumen seams
        ctx.fillStyle = 'rgba(26, 28, 34, 0.34)';
        ctx.fillRect(42, 120, 148, 86);
        ctx.fillRect(290, 310, 170, 92);
        // Faint sandy roadside dust near curbs & tire tracks
        const gTop = ctx.createLinearGradient(0, 0, 0, 74);
        gTop.addColorStop(0, 'rgba(154, 132, 102, 0.28)');
        gTop.addColorStop(1, 'rgba(154, 132, 102, 0)');
        ctx.fillStyle = gTop;
        ctx.fillRect(0, 0, w, 74);
        const gBot = ctx.createLinearGradient(0, h, 0, h - 74);
        gBot.addColorStop(0, 'rgba(154, 132, 102, 0.28)');
        gBot.addColorStop(1, 'rgba(154, 132, 102, 0)');
        ctx.fillStyle = gBot;
        ctx.fillRect(0, h - 74, w, 74);
        ctx.fillStyle = 'rgba(18, 20, 24, 0.16)';
        ctx.fillRect(0, 118, w, 46);
        ctx.fillRect(0, 346, w, 46);
      },
      maxAniso,
      4,
      4
    );

    const grassTex = makeCanvasTexture(
      1024,
      1024,
      (ctx, w, h) => {
        ctx.fillStyle = '#2e4e39';
        ctx.fillRect(0, 0, w, h);
        // Layered soil colour variation, small clover patches and individual grass blades.
        for (let i = 0; i < 18000; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.fillStyle = Math.random() > 0.5 ? 'rgba(93,123,66,0.22)' : 'rgba(17,43,29,0.28)';
          ctx.beginPath(); ctx.arc(x, y, 1 + Math.random() * 5, 0, Math.PI * 2); ctx.fill();
        }
        for (let i = 0; i < 9000; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(139,158,87,0.42)' : 'rgba(14,35,24,0.5)';
          ctx.lineWidth = 1 + Math.random() * 1.5;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 5, y - 2 - Math.random() * 9); ctx.stroke();
        }
      },
      maxAniso,
      10,
      10
    );

    const facadeGlassTex = makeCanvasTexture(
      256,
      512,
      (ctx, w, h) => {
        ctx.fillStyle = '#142438';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 14; r++) {
          const y = 12 + r * 35;
          for (let c = 0; c < 6; c++) {
            const x = 10 + c * 40;
            const lit = Math.random() > 0.42;
            ctx.fillStyle = lit ? (Math.random() > 0.7 ? '#d7e8f7' : '#5382ab') : '#1c3048';
            ctx.fillRect(x, y, 30, 20);
          }
        }
      },
      maxAniso
    );

    const barricadeTex = makeCanvasTexture(
      256,
      64,
      (ctx, w, h) => {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ea580c';
        for (let x = -64; x < w + 64; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, h);
          ctx.lineTo(x + 24, h);
          ctx.lineTo(x + 48, 0);
          ctx.lineTo(x + 24, 0);
          ctx.closePath();
          ctx.fill();
        }
      },
      maxAniso
    );

    const vanLogoTex = makeCanvasTexture(
      512,
      160,
      (ctx, w, h) => {
        ctx.fillStyle = '#f1f5f9';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#d97706';
        ctx.fillRect(0, 108, w, 28);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 40px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('BRILLIANEX', w / 2, 58);
        ctx.font = '600 22px sans-serif';
        ctx.fillStyle = '#334155';
        ctx.fillText('FIELD OPERATIONS', w / 2, 92);
      },
      maxAniso
    );

    const potholeTex = makeCanvasTexture(
      256,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#262d38';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#141821';
        ctx.beginPath();
        ctx.ellipse(w / 2, h / 2, 92, 42, 0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 4;
        ctx.stroke();
        // Exposed aggregate pebbles
        for (let i = 0; i < 60; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.random() * 68;
          ctx.fillStyle = i % 2 === 0 ? '#57534e' : '#78716c';
          ctx.fillRect(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r * 0.45, 5, 4);
        }
      },
      maxAniso
    );

    // Procedural Kaiserbagh Nawabi Ochre Double-Story Arched Arcade Texture
    const kaiserbaghTex = makeCanvasTexture(
      512,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#dfae67';
        ctx.fillRect(0, 0, w, h);
        // Subtle lime-plaster weathering grain
        for (let i = 0; i < 3200; i++) {
          const x = Math.random() * w;
          const y = Math.random() * h;
          ctx.fillStyle = i % 2 === 0 ? 'rgba(138,89,36,0.08)' : 'rgba(255,244,219,0.12)';
          ctx.fillRect(x, y, 3, 2);
        }
        // Horizontal white cornice bands
        ctx.fillStyle = '#f5ead3';
        ctx.fillRect(0, 0, w, 16);
        ctx.fillRect(0, 122, w, 14);
        ctx.fillRect(0, 240, w, 16);
        // Rhythmic arched colonnade bays (ground + upper mezzanine)
        for (let row = 0; row < 2; row++) {
          const yBase = row === 0 ? 116 : 234;
          const archH = row === 0 ? 74 : 78;
          for (let col = 0; col < 6; col++) {
            const cx = col * 85 + 42.5;
            // White carved pilaster frame
            ctx.fillStyle = '#f2e4c7';
            ctx.fillRect(cx - 34, yBase - archH - 12, 8, archH + 12);
            ctx.fillRect(cx + 26, yBase - archH - 12, 8, archH + 12);
            // Deep recessed shadow arch
            ctx.fillStyle = '#2d2119';
            ctx.beginPath();
            ctx.moveTo(cx - 22, yBase);
            ctx.lineTo(cx - 22, yBase - archH + 22);
            ctx.quadraticCurveTo(cx, yBase - archH - 14, cx + 22, yBase - archH + 22);
            ctx.lineTo(cx + 22, yBase);
            ctx.closePath();
            ctx.fill();
            // Warm interior shop light peek on lower floor
            if (row === 1 && col % 2 === 0) {
              ctx.fillStyle = 'rgba(248, 196, 108, 0.38)';
              ctx.fillRect(cx - 14, yBase - 38, 28, 36);
            }
            // Ornamental window grille on upper floor
            if (row === 0) {
              ctx.fillStyle = '#b48244';
              ctx.fillRect(cx - 18, yBase - 14, 36, 6);
            }
          }
        }
      },
      maxAniso
    );

    const roofTex = makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#cfc4b2';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 2400; i++) {
          ctx.fillStyle = i % 3 === 0 ? 'rgba(92,82,70,0.08)' : 'rgba(255,250,240,0.12)';
          ctx.fillRect(Math.random() * w, Math.random() * h, 4, 4);
        }
        ctx.strokeStyle = 'rgba(110,98,84,0.22)';
        ctx.lineWidth = 3;
        ctx.strokeRect(4, 4, w - 8, h - 8);
      },
      maxAniso
    );

    // Additional realistic Lucknow procedural PBR textures (brick, pavers, plaster, bump maps)
    const makeGrainBump = (size: number, contrast: number, rx: number, ry: number) => {
      const c = document.createElement('canvas');
      c.width = size;
      c.height = size;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 6500; i++) {
        const v = Math.floor(128 + (Math.random() - 0.5) * contrast);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
      }
      const t = new THREE.CanvasTexture(c);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
      return t;
    };

    const plasterBump = makeGrainBump(512, 54, 4, 4);
    const asphaltBump = makeGrainBump(512, 110, 8, 8);
    // Data texture: broad roughness variation keeps asphalt from reading as flat grey plastic.
    const asphaltRoughness = makeCanvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = 'rgb(225,225,225)'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12000; i++) {
        const v = 145 + Math.floor(Math.random() * 105);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 2 + Math.random() * 5);
      }
      for (let y = 0; y < h; y += 48) {
        ctx.fillStyle = 'rgba(90,90,90,0.12)'; ctx.fillRect(0, y, w, 5);
      }
    }, maxAniso, 6, 6);
    asphaltRoughness.colorSpace = THREE.NoColorSpace;

    const paverTex = makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#b4a58f';
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 8; r++) {
          const y = r * 32;
          const off = (r % 2) * 16;
          for (let c = -1; c < 9; c++) {
            const pick = (r * 7 + c * 11) & 3;
            const base = pick === 0 ? [184, 168, 146] : pick === 1 ? [168, 152, 132] : pick === 2 ? [176, 134, 116] : [162, 156, 144];
            ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`;
            ctx.fillRect(c * 32 + off + 1, y + 1, 30, 30);
          }
        }
        // Fine sandy joint dust & weathering
        for (let i = 0; i < 1800; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(92,76,56,0.14)' : 'rgba(220,206,184,0.1)';
          ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
        }
        ctx.strokeStyle = 'rgba(66,54,40,0.34)';
        ctx.lineWidth = 2;
        for (let i = 0; i <= 256; i += 32) {
          ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.stroke();
        }
      },
      maxAniso,
      4,
      4
    );

    const brickTex = makeCanvasTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#c2b29c'; // Lime mortar base
        ctx.fillRect(0, 0, w, h);
        for (let r = 0; r < 16; r++) {
          const y = r * 16;
          const off = (r % 2) * 16;
          for (let c = -1; c < 9; c++) {
            const rr = 138 + ((r * 13 + c * 7) % 44);
            ctx.fillStyle = `rgb(${rr},${Math.floor(rr * 0.42)},${Math.floor(rr * 0.31)})`;
            ctx.fillRect(c * 32 + off + 1.5, y + 1.5, 29, 13);
          }
        }
      },
      maxAniso,
      6,
      6
    );

    const stuccoTex = (baseHex: string, speck: string, rx = 2, ry = 2) =>
      makeCanvasTexture(
        256,
        256,
        (ctx, w, h) => {
          ctx.fillStyle = baseHex;
          ctx.fillRect(0, 0, w, h);
          for (let i = 0; i < 5200; i++) {
            ctx.fillStyle = i % 2 === 0 ? speck : 'rgba(255,248,232,0.08)';
            ctx.fillRect(Math.random() * w, Math.random() * h, 3, 2);
          }
          // Authentic Indian monsoon vertical weathering & lower dust plinth
          for (let s = 0; s < 14; s++) {
            const sx = (s * 19 + 7) % w;
            const sg = ctx.createLinearGradient(0, 0, 0, 68 + (s % 4) * 28);
            sg.addColorStop(0, 'rgba(58,42,26,0.16)');
            sg.addColorStop(1, 'rgba(58,42,26,0)');
            ctx.fillStyle = sg;
            ctx.fillRect(sx, 0, 8 + (s % 3) * 4, 68 + (s % 4) * 28);
          }
          const botDust = ctx.createLinearGradient(0, h, 0, h - 42);
          botDust.addColorStop(0, 'rgba(92,70,46,0.22)');
          botDust.addColorStop(1, 'rgba(92,70,46,0)');
          ctx.fillStyle = botDust;
          ctx.fillRect(0, h - 42, w, 42);
        },
        maxAniso,
        rx,
        ry
      );

    const sandstoneTex = stuccoTex('#dbb06a', 'rgba(116,72,26,0.14)');
    const sandstoneDarkTex = stuccoTex('#ab7740', 'rgba(66,38,14,0.18)');
    const terraTex = stuccoTex('#c4744e', 'rgba(86,36,20,0.16)');
    const creamTex = stuccoTex('#ece0c6', 'rgba(124,102,76,0.12)');

    // Grounded soft contact shadow texture for every vehicle & worker
    const shadowBlobTex = makeCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
        g.addColorStop(0, 'rgba(8,12,20,0.62)');
        g.addColorStop(0.58, 'rgba(8,12,20,0.28)');
        g.addColorStop(1, 'rgba(8,12,20,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      },
      maxAniso
    );
    const makeShadowBlob = (sx: number, sz: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(sx, sz),
        new THREE.MeshBasicMaterial({ map: shadowBlobTex, transparent: true, depthWrite: false })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.018;
      return m;
    };

    // Shared PBR Materials (fully textured sunlit Lucknow sandstone/terracotta/plaster palette)
    const matAsphalt = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      bumpMap: asphaltBump,
      bumpScale: 0.045,
      roughnessMap: asphaltRoughness,
      roughness: 0.94,
      metalness: 0.03,
    });
    const matSidewalk = new THREE.MeshStandardMaterial({
      map: paverTex,
      bumpMap: plasterBump,
      bumpScale: 0.035,
      roughness: 0.92,
      metalness: 0.02,
    });
    const matCurb = new THREE.MeshStandardMaterial({
      map: brickTex,
      bumpMap: plasterBump,
      bumpScale: 0.035,
      roughness: 0.86,
      metalness: 0.02,
    });
    const matGrass = new THREE.MeshStandardMaterial({
      map: grassTex,
      bumpMap: asphaltBump,
      bumpScale: 0.02,
      color: 0x8ea367,
      roughness: 0.95,
      metalness: 0.0,
    });
    const surveyGrid = new THREE.GridHelper(130, 52, 0x38bdf8, 0x64748b);
    surveyGrid.position.y = 0.02;
    surveyGrid.visible = false;
    (surveyGrid.material as THREE.Material).transparent = true;
    (surveyGrid.material as THREE.Material).opacity = 0.36;
    scene.add(surveyGrid);

    applyTexRef.current = (mode: TexMode) => {
      if (mode === 'textured') {
        matGrass.map = grassTex;
        matGrass.bumpMap = asphaltBump;
        matGrass.color.setHex(0x8ea367);
        matAsphalt.map = asphaltTex;
        matSidewalk.map = paverTex;
        matCurb.map = brickTex;
        surveyGrid.visible = false;
      } else if (mode === 'clean') {
        matGrass.map = null;
        matGrass.bumpMap = null;
        matGrass.color.setHex(0x7c8e78);
        matAsphalt.map = null;
        matSidewalk.map = null;
        matCurb.map = null;
        surveyGrid.visible = false;
      } else {
        matGrass.map = null;
        matGrass.bumpMap = null;
        matGrass.color.setHex(0x182538);
        matAsphalt.map = asphaltTex;
        matSidewalk.map = paverTex;
        matCurb.map = brickTex;
        surveyGrid.visible = true;
      }
      matGrass.needsUpdate = true;
      matAsphalt.needsUpdate = true;
      matSidewalk.needsUpdate = true;
      matCurb.needsUpdate = true;
    };
    const matSandstone = new THREE.MeshStandardMaterial({ map: sandstoneTex, bumpMap: plasterBump, bumpScale: 0.022, roughness: 0.8, metalness: 0.02 });
    const matSandstoneDark = new THREE.MeshStandardMaterial({ map: sandstoneDarkTex, bumpMap: plasterBump, bumpScale: 0.026, roughness: 0.85, metalness: 0.02 });
    const matKaiserbagh = new THREE.MeshStandardMaterial({ map: kaiserbaghTex, bumpMap: plasterBump, bumpScale: 0.022, roughness: 0.82, metalness: 0.02 });
    const matRoof = new THREE.MeshStandardMaterial({ map: roofTex, bumpMap: plasterBump, bumpScale: 0.03, roughness: 0.92, metalness: 0.01 });
    const matTerra = new THREE.MeshStandardMaterial({ map: terraTex, bumpMap: plasterBump, bumpScale: 0.025, roughness: 0.85, metalness: 0.02 });
    const matCream = new THREE.MeshStandardMaterial({ map: creamTex, bumpMap: plasterBump, bumpScale: 0.018, roughness: 0.82, metalness: 0.02 });
    const matSteel = new THREE.MeshStandardMaterial({ color: 0x738294, roughness: 0.36, metalness: 0.72 });
    const matDarkMetal = new THREE.MeshStandardMaterial({ color: 0x262e3a, roughness: 0.44, metalness: 0.6 });
    const matGlass = new THREE.MeshStandardMaterial({
      color: 0x5c8ab5,
      roughness: 0.14,
      metalness: 0.48,
      map: facadeGlassTex,
    });
    const matRubber = new THREE.MeshStandardMaterial({ color: 0x1e2229, roughness: 0.92, metalness: 0.04 });
    const matRim = new THREE.MeshStandardMaterial({ color: 0xd4dde7, roughness: 0.28, metalness: 0.82 });
    const matOrange = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.45, metalness: 0.06 });
    const matWhite = new THREE.MeshStandardMaterial({ color: 0xf5f5f4, roughness: 0.55, metalness: 0.08 });
    const matYellow = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.44, metalness: 0.06 });
    const matPlantGreen = new THREE.MeshStandardMaterial({ color: 0x3b8a64, roughness: 0.58, metalness: 0.12 });
    const matLine = new THREE.MeshStandardMaterial({
      color: 0xf5f0e4,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Extended warm sunlit Lucknow terrain (never a floating box in empty void!)
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshStandardMaterial({ color: 0x566447, roughness: 0.96, metalness: 0 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.18;
    outerGround.receiveShadow = true;
    scene.add(outerGround);

    // City Parkland Lawn Base
    const cityBase = new THREE.Mesh(new THREE.BoxGeometry(46, 0.2, 36), matGrass);
    cityBase.position.set(0, -0.1, 0);
    cityBase.receiveShadow = true;
    scene.add(cityBase);

    // Gomti Riverfront along the eastern edge with stepped stone ghats & arched heritage bridge
    const riverMat = new THREE.MeshStandardMaterial({
      color: 0x245d86,
      roughness: 0.14,
      metalness: 0.28,
    });
    const river = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.14, 140), riverMat);
    river.position.set(28.5, -0.1, 0);
    river.receiveShadow = true;
    scene.add(river);

    // Stepped sandstone ghat embankments along western bank of the Gomti
    for (let step = 0; step < 3; step++) {
      const ghat = new THREE.Mesh(
        new THREE.BoxGeometry(0.9, 0.16, 46),
        step % 2 === 0 ? matSandstone : matSandstoneDark
      );
      ghat.position.set(23.1 + step * 0.65, 0.08 - step * 0.07, 0);
      ghat.receiveShadow = true;
      scene.add(ghat);
    }

    // Lucknow Arched Heritage Bridge over the Gomti extending the foreground avenue
    const bridgeGroup = new THREE.Group();
    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.28, 5.4), matAsphalt);
    bridgeDeck.position.set(28.5, 0.42, 7.6);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    bridgeGroup.add(bridgeDeck);
    for (const pz of [4.95, 10.25]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.56, 0.26), matCream);
      parapet.position.set(28.5, 0.84, pz);
      parapet.castShadow = true;
      bridgeGroup.add(parapet);
      // Warm bridge lamp posts
      for (const lx of [24.2, 28.5, 32.8]) {
        const bp = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 1.5, 8), matDarkMetal);
        bp.position.set(lx, 1.75, pz);
        const bg = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 10, 8),
          new THREE.MeshStandardMaterial({ color: 0xffdf9a, emissive: 0xffb84d, emissiveIntensity: 0.9, roughness: 0.2 })
        );
        bg.position.set(lx, 2.55, pz);
        bridgeGroup.add(bp, bg);
      }
    }
    for (const px of [24.8, 28.5, 32.2]) {
      const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.68, 0.9, 12), matSandstoneDark);
      pier.position.set(px, 0.02, 7.6);
      bridgeGroup.add(pier);
    }
    scene.add(bridgeGroup);

    // -----------------------------------------------------------------------
    // ROAD NETWORK & SIDEWALKS (stacked with clean Y offsets — zero Z-fighting)
    // -----------------------------------------------------------------------
    const addRoad = (x: number, z: number, w: number, d: number) => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(w + 1.8, 0.08, d + 1.8), matSidewalk);
      sw.position.set(x, 0.04, z);
      sw.receiveShadow = true;
      scene.add(sw);

      const rd = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), matAsphalt);
      rd.position.set(x, 0.055, z);
      rd.receiveShadow = true;
      scene.add(rd);
    };

    // Main East-West & North-South boulevards
    addRoad(0, 7.6, 44, 5.2);   // Foreground avenue (hosts the barricaded Road Repair Crew!)
    addRoad(0, -7.6, 44, 4.6);  // North bazaar avenue
    addRoad(-10.2, 0, 4.6, 34); // West avenue (Command Center -> South homes)
    addRoad(10.2, 0, 4.6, 34);  // East avenue (Bazaar -> Recycling Plant)

    // Central Roundabout pad
    const rbOuter = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 6.8, 0.11, 48), matAsphalt);
    rbOuter.position.set(0, 0.058, 0);
    rbOuter.receiveShadow = true;
    scene.add(rbOuter);

    // Roundabout inner lawn island & stone curb
    const rbCurb = new THREE.Mesh(new THREE.CylinderGeometry(3.55, 3.65, 0.24, 40), matCurb);
    rbCurb.position.set(0, 0.12, 0);
    rbCurb.receiveShadow = true;
    scene.add(rbCurb);

    const rbLawn = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.25, 0.27, 40), matGrass);
    rbLawn.position.set(0, 0.135, 0);
    rbLawn.receiveShadow = true;
    scene.add(rbLawn);

    // Dashed lane markings along foreground avenue
    for (let x = -19; x <= 19; x += 2.6) {
      if (Math.abs(x + 6.2) < 3.6) continue; // under repair patch
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.14), matLine);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.112, 7.6);
      scene.add(dash);
    }
    for (let x = -19; x <= 19; x += 2.6) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.14), matLine);
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.112, -7.6);
      scene.add(dash);
    }

    // Zebra crossings
    const addZebra = (cx: number, cz: number, horizontal: boolean) => {
      for (let i = -1.6; i <= 1.61; i += 0.64) {
        const zBar = new THREE.Mesh(
          new THREE.PlaneGeometry(horizontal ? 0.36 : 1.4, horizontal ? 1.4 : 0.36),
          matLine
        );
        zBar.rotation.x = -Math.PI / 2;
        zBar.position.set(horizontal ? cx + i : cx, 0.115, horizontal ? cz : cz + i);
        scene.add(zBar);
      }
    };
    addZebra(-10.2, 4.4, true);
    addZebra(10.2, 4.4, true);
    addZebra(0, 7.6, false);

    // -----------------------------------------------------------------------
    // KAISERBAGH CIRCLE, LUCKNOW — Curved Crescent Ochre Arched Arcades &
    // Central White Obelisk Fountain Monument (directly from reference video!)
    // -----------------------------------------------------------------------
    const matBrass = new THREE.MeshStandardMaterial({ color: 0xd4a446, roughness: 0.28, metalness: 0.85 });
    const matWarmGlow = new THREE.MeshStandardMaterial({
      color: 0xffe4ad,
      emissive: 0xffb347,
      emissiveIntensity: 0.45,
      roughness: 0.28,
    });

    const arch = new THREE.Group();
    // Concentric red-terracotta brick paved fountain ring matching Kaiserbagh Circle
    const brickRing = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.32, 0.22, 40), matCurb);
    brickRing.position.y = 0.11;
    brickRing.receiveShadow = true;
    arch.add(brickRing);

    const innerGarden = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 2.7, 0.34, 36), matGrass);
    innerGarden.position.y = 0.17;
    innerGarden.receiveShadow = true;
    arch.add(innerGarden);

    // Trimmed ornamental green shrubs around the circular monument island
    const shrubMat = new THREE.MeshStandardMaterial({ color: 0x2f5e2e, roughness: 0.9 });
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const sh = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 7), shrubMat);
      sh.position.set(Math.cos(ang) * 2.1, 0.44, Math.sin(ang) * 2.1);
      sh.scale.set(1.2, 0.72, 1.2);
      sh.castShadow = true;
      arch.add(sh);
    }

    // Marigold border collar
    const flowerRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.8, 0.11, 8, 36),
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.84 })
    );
    flowerRing.rotation.x = Math.PI / 2;
    flowerRing.position.set(0, 0.25, 0);
    arch.add(flowerRing);

    // Central tiered fountain basin & iconic tall white/ivory Kaiserbagh obelisk pillar
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.62, 0.36, 28), matCream);
    basin.position.y = 0.42;
    basin.castShadow = true;
    const basinWater = new THREE.Mesh(
      new THREE.CylinderGeometry(1.28, 1.28, 0.39, 28),
      new THREE.MeshStandardMaterial({ color: 0x3b8ea5, roughness: 0.12, metalness: 0.25 })
    );
    basinWater.position.y = 0.43;
    arch.add(basin, basinWater);

    const obeliskBase = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.78, 0.85, 8), matCream);
    obeliskBase.position.y = 0.95;
    obeliskBase.castShadow = true;
    const obeliskShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.42, 4.9, 8), matWhite);
    obeliskShaft.position.y = 3.72;
    obeliskShaft.castShadow = true;
    const obeliskCap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.78, 8), matCream);
    obeliskCap.position.y = 6.52;
    const obeliskFinial = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), matBrass);
    obeliskFinial.position.y = 6.96;
    arch.add(obeliskBase, obeliskShaft, obeliskCap, obeliskFinial);
    arch.position.set(0, 0.08, 0);
    scene.add(arch);

    // Curved Crescent Double-Story Ochre Heritage Arcade Blocks hugging the Circle!
    const awningPalette = [0xfbbf24, 0xf97316, 0x0d9488, 0xfef3c7, 0xd97706];
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x1c2128, roughness: 0.65 });
    const addArcadeCrescent = (startDeg: number, endDeg: number, segs: number, radius: number) => {
      for (let i = 0; i < segs; i++) {
        const a = ((startDeg + ((endDeg - startDeg) * (i + 0.5)) / segs) * Math.PI) / 180;
        const arcLen = (((endDeg - startDeg) / segs) * Math.PI) / 180;
        const w = radius * arcLen + 0.14;
        const cg = new THREE.Group();
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(w, 3.85, 2.35),
          [matSandstone, matSandstone, matRoof, matRoof, matKaiserbagh, matKaiserbagh]
        );
        block.position.y = 1.92;
        block.castShadow = true;
        block.receiveShadow = true;
        cg.add(block);

        // Ornamental parapet rim wall
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.34, 0.18), matCream);
        parapet.position.set(0, 3.98, 1.08);
        cg.add(parapet);

        // Vibrant cloth shop awning projecting into circle
        if (i % 2 === 0) {
          const awn = new THREE.Mesh(
            new THREE.BoxGeometry(w * 0.72, 0.09, 0.95),
            new THREE.MeshStandardMaterial({ color: awningPalette[i % awningPalette.length], roughness: 0.72 })
          );
          awn.position.set(0, 1.55, 1.58);
          awn.rotation.x = 0.28;
          cg.add(awn);
        }
        // Overhead cylindrical black Syntex water tank on roof terrace
        if (i % 3 === 1) {
          const tk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.58, 10), tankMat);
          tk.position.set(0.2, 4.14, -0.35);
          tk.castShadow = true;
          cg.add(tk);
        }
        cg.position.set(Math.sin(a) * radius, 0.06, Math.cos(a) * radius);
        cg.rotation.y = a + Math.PI;
        scene.add(cg);
      }
    };
    // Place iconic golden Nawabi crescent arcade cleanly in the open North Plaza (z <= -11.0)
    // so ALL 4 arterial roads (z = ±7.6, x = ±10.2), the roundabout, and the Road Repair crew stay 100% open!
    addArcadeCrescent(152, 208, 6, 12.6);

    // Bara Imambara-Inspired Heritage Colonnade Pavilion (NW heritage skyline)
    const imambara = new THREE.Group();
    const imBase = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.38, 4.6), matSandstoneDark);
    imBase.position.y = 0.19;
    imambara.add(imBase);
    const imHall = new THREE.Mesh(new THREE.BoxGeometry(10.6, 2.8, 3.8), matCream);
    imHall.position.y = 1.75;
    imHall.castShadow = true;
    imHall.receiveShadow = true;
    imambara.add(imHall);
    // Colonnade arched bays along south facade
    for (let i = -3; i <= 3; i++) {
      const bay = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.55, 0.18), matSandstoneDark);
      bay.position.set(i * 1.38, 1.25, 1.88);
      imambara.add(bay);
    }
    // Triple onion domes crowning the Imambara hall
    for (const [dx, rad] of [[-2.9, 0.72], [0, 1.02], [2.9, 0.72]] as [number, number][]) {
      const d = new THREE.Mesh(
        new THREE.SphereGeometry(rad, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65),
        matSandstone
      );
      d.position.set(dx, 3.22, 0);
      d.castShadow = true;
      const fn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.55, 8), matBrass);
      fn.position.set(dx, 3.22 + rad * 0.96, 0);
      imambara.add(d, fn);
    }
    // Corner slender minarets
    for (const mx of [-5.15, 5.15]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.2, 8), matCream);
      t.position.set(mx, 2.45, 1.75);
      const tc = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), matSandstone);
      tc.position.set(mx, 4.65, 1.75);
      imambara.add(t, tc);
    }
    imambara.position.set(-5.8, 0, -17.5);
    scene.add(imambara);

    // Ornamental Heritage Avenue Streetlamps (warm amber globes)
    const addStreetLamp = (lx: number, lz: number) => {
      const lg = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 2.75, 8), matDarkMetal);
      pole.position.y = 1.38;
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), matWarmGlow);
      globe.position.y = 2.86;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.14, 8), matDarkMetal);
      cap.position.y = 3.04;
      lg.add(pole, globe, cap);
      lg.position.set(lx, 0.08, lz);
      scene.add(lg);
    };
    for (const lx of [-17.5, -13.2, -3.4, 3.4, 13.2, 17.5]) {
      addStreetLamp(lx, 4.5);
      addStreetLamp(lx, -4.7);
    }

    // -----------------------------------------------------------------------
    // BRILLIANEX COMMAND CENTER (West Tower — LokSetu HQ)
    // -----------------------------------------------------------------------
    const cmdGroup = new THREE.Group();
    const cmdPodium = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.3, 8.6), matDarkMetal);
    cmdPodium.position.y = 0.65;
    cmdPodium.castShadow = true;
    cmdPodium.receiveShadow = true;
    cmdGroup.add(cmdPodium);

    const cmdTower = new THREE.Mesh(new THREE.BoxGeometry(5.6, 8.4, 6.8), matGlass);
    cmdTower.position.y = 5.5;
    cmdTower.castShadow = true;
    cmdTower.receiveShadow = true;
    cmdGroup.add(cmdTower);

    // Structural aluminum floor bands
    for (let y = 2.6; y <= 9.4; y += 2.2) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(5.85, 0.22, 7.05), matSteel);
      band.position.y = y;
      cmdGroup.add(band);
    }

    // Rooftop parapet, solar panel rack & comms dome
    const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(5.9, 0.4, 7.1), matDarkMetal);
    roofTrim.position.y = 9.9;
    cmdGroup.add(roofTrim);

    const cmdDome = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), matRim);
    cmdDome.position.set(0, 10.1, 0);
    cmdGroup.add(cmdDome);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 2.1, 10), matSteel);
    spire.position.set(0, 11.4, 0);
    cmdGroup.add(spire);

    cmdGroup.position.set(-16.2, 0, -1.8);
    scene.add(cmdGroup);

    // -----------------------------------------------------------------------
    // RESIDENTIAL HOMES (NW & SW) + BAZAAR SHOPS (NE & SE)
    // -----------------------------------------------------------------------
    const makeHouse = (x: number, z: number, wallMat: THREE.Material, h: number, rot = 0) => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(3.2, h, 3.0), wallMat);
      body.position.y = h / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.22, 3.25), matCream);
      roof.position.y = h + 0.1;
      g.add(roof);

      const parapet = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.3, 0.18), matSandstoneDark);
      parapet.position.set(0, h + 0.3, 1.48);
      g.add(parapet);

      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.55, 12), matDarkMetal);
      tank.position.set(-0.9, h + 0.45, -0.7);
      g.add(tank);

      const winMat = new THREE.MeshStandardMaterial({ color: 0xf4dca8, roughness: 0.3, emissive: 0x3b2d18, emissiveIntensity: 0.45 });
      for (const wx of [-0.75, 0.75]) {
        const w = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.65), winMat);
        w.position.set(wx, h * 0.62, 1.52);
        g.add(w);
      }
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      scene.add(g);
    };

    makeHouse(-16.2, -11.5, matTerra, 2.8, 0);
    makeHouse(-16.2, 12.2, matCream, 2.5, Math.PI);
    makeHouse(0.0, 13.0, matSandstone, 2.9, Math.PI);
    makeHouse(-5.2, 13.0, matTerra, 2.4, Math.PI);
    makeHouse(4.6, 13.0, matCream, 2.7, Math.PI);

    // Hazratganj-Inspired Bazaar Colonnade Row with Warm Glowing Windows & Awnings (NE)
    const awningColors = [0xd97706, 0x25838a, 0xc2410c, 0x4f6d9e];
    for (let i = 0; i < 4; i++) {
      const sg = new THREE.Group();
      const bx = 0.8 + i * 2.35;
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.18, 2.55, 2.75), i % 2 === 0 ? matCream : matSandstone);
      body.position.y = 1.28;
      body.castShadow = true;
      body.receiveShadow = true;
      sg.add(body);

      // Decorative parapet trim & Hazratganj arcade columns
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.16, 2.86), matSandstoneDark);
      trim.position.y = 2.6;
      sg.add(trim);
      for (const cx of [-0.96, 0.96]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 1.75, 8), matCream);
        col.position.set(cx, 0.88, 1.48);
        sg.add(col);
      }

      // Warm lit shopfront window pane
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.92, 0.08), matWarmGlow);
      win.position.set(0, 0.96, 1.38);
      sg.add(win);

      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(2.22, 0.12, 1.15),
        new THREE.MeshStandardMaterial({ color: awningColors[i], roughness: 0.65 })
      );
      awning.position.set(0, 1.72, 1.72);
      awning.rotation.x = 0.35;
      sg.add(awning);

      // Segregated street waste bins (wet green + dry blue)
      if (i === 1) {
        const binG = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.55, 10), matPlantGreen);
        binG.position.set(-0.6, 0.28, 2.42);
        const binB = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.55, 10), new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.6 }));
        binB.position.set(-0.18, 0.28, 2.42);
        sg.add(binG, binB);
      }
      sg.position.set(bx, 0, -11.9);
      scene.add(sg);
    }

    // -----------------------------------------------------------------------
    // INTEGRATED RECYCLING PLANT (East Zone)
    // -----------------------------------------------------------------------
    const plant = new THREE.Group();
    const plantPad = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.12, 11.2), matSidewalk);
    plantPad.position.y = 0.06;
    plantPad.receiveShadow = true;
    plant.add(plantPad);

    const hall = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.3, 4.2), matSteel);
    hall.position.set(0.4, 1.7, -2.5);
    hall.castShadow = true;
    hall.receiveShadow = true;
    plant.add(hall);

    const hallRoof = new THREE.Mesh(new THREE.BoxGeometry(6.1, 0.28, 4.5), matPlantGreen);
    hallRoof.position.set(0.4, 3.45, -2.5);
    plant.add(hallRoof);

    // Solar panels on hall roof
    for (let sx = -1.7; sx <= 2.3; sx += 1.3) {
      const sp = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, 0.06, 1.8),
        new THREE.MeshStandardMaterial({ color: 0x1d3b66, roughness: 0.22, metalness: 0.55 })
      );
      sp.position.set(sx, 3.72, -2.5);
      sp.rotation.x = 0.24;
      plant.add(sp);
    }

    // Intake weighbridge gate frame
    const gateP1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.7, 0.32), matPlantGreen);
    gateP1.position.set(-4.3, 1.35, 3.1);
    const gateP2 = gateP1.clone();
    gateP2.position.set(-4.3, 1.35, 5.2);
    const gateBar = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.45, 2.6), matPlantGreen);
    gateBar.position.set(-4.3, 2.7, 4.15);
    plant.add(gateP1, gateP2, gateBar);

    // Twin Anaerobic Digester Domes
    for (const dz of [-3.2, -0.5]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 1.7, 20), matPlantGreen);
      tank.position.set(3.8, 0.9, dz);
      tank.castShadow = true;
      const dTop = new THREE.Mesh(new THREE.SphereGeometry(1.15, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), matPlantGreen);
      dTop.position.set(3.8, 1.75, dz);
      plant.add(tank, dTop);
    }

    // Twin Blue Water Clarifier Tanks
    const clarifierRipples: THREE.Mesh[] = [];
    for (const cx of [-0.6, 2.2]) {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.72, 24), matCurb);
      rim.position.set(cx, 0.4, 2.5);
      const water = new THREE.Mesh(
        new THREE.CylinderGeometry(1.12, 1.12, 0.74, 24),
        new THREE.MeshStandardMaterial({ color: 0x2d7ab8, roughness: 0.14, metalness: 0.18 })
      );
      water.position.set(cx, 0.42, 2.5);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.25, 0.34, 24),
        new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(cx, 0.81, 2.5);
      clarifierRipples.push(ring);
      plant.add(rim, water, ring);
    }

    // Clean treated-steam chimney stack
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.52, 6.2, 16), matWhite);
    stack.position.set(3.6, 3.1, 4.1);
    stack.castShadow = true;
    const stackBand = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.37, 0.4, 16), matOrange);
    stackBand.position.set(3.6, 5.2, 4.1);
    plant.add(stack, stackBand);

    plant.position.set(16.6, 0, -1.6);
    scene.add(plant);

    // Gentle rising steam puffs from stack
    const steamPuffs: THREE.Mesh[] = [];
    const steamMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.42, roughness: 1 });
    for (let i = 0; i < 5; i++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), steamMat.clone());
      puff.position.set(20.2, 6.4 + i * 0.7, 2.5);
      steamPuffs.push(puff);
      scene.add(puff);
    }

    // -----------------------------------------------------------------------
    // INSTANCED TREES (multi-part trunks + layered foliage, natural perimeter)
    // -----------------------------------------------------------------------
    const treePositions: [number, number, number][] = [
      [-20.5, -13.5, 1.15], [-20.5, -7.2, 0.9], [-20.5, 12.2, 1.1],
      [-11.5, -15.2, 1.0], [-1.2, -14.8, 1.2], [9.8, -15.2, 0.95],
      [-11.5, 15.2, 1.05], [1.2, 15.4, 1.1], [10.4, 15.2, 0.95],
      [15.8, 12.6, 1.2], [20.5, 12.0, 1.0], [20.6, -12.6, 1.1],
      [-2.1, 1.6, 0.72], [2.1, -1.6, 0.68],
      [-25, -4, 1.4], [-25, 6, 1.3], [-18, -19, 1.5], [4, -19.5, 1.4], [14, -19, 1.35],
    ];
    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.4, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4230, roughness: 0.95 });
    const leafGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6e49, roughness: 0.88 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const leaves = new THREE.InstancedMesh(leafGeo, leafMat, treePositions.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    treePositions.forEach(([tx, tz, sc], idx) => {
      dummy.position.set(tx, 0.7 * sc, tz);
      dummy.scale.setScalar(sc);
      dummy.rotation.y = idx * 1.1;
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(tx, 1.75 * sc, tz);
      dummy.scale.set(sc * 1.05, sc * 0.95, sc * 1.05);
      dummy.updateMatrix();
      leaves.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.36 + (idx % 3) * 0.02, 0.34, 0.28 + (idx % 4) * 0.03);
      leaves.setColorAt(idx, tint);
    });
    trunks.castShadow = !isSoftwareGl;
    leaves.castShadow = !isSoftwareGl;
    trunks.computeBoundingSphere();
    leaves.computeBoundingSphere();
    scene.add(trunks, leaves);

    // -----------------------------------------------------------------------
    // 3D COMPOSITE VEHICLE FACTORY (cars, waste truck, auto-rickshaw, FO truck)
    // -----------------------------------------------------------------------
    const makeWheel = (r = 0.28, w = 0.16) => {
      const wg = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 14), matRubber);
      tire.rotation.z = Math.PI / 2;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.56, r * 0.56, w + 0.02, 10), matRim);
      rim.rotation.z = Math.PI / 2;
      wg.add(tire, rim);
      return wg;
    };

    const makeSedan = (color: number) => {
      const g = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.45 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.42, 2.2), bodyMat);
      base.position.y = 0.44;
      base.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.38, 1.15), bodyMat);
      cabin.position.set(0, 0.8, -0.1);
      cabin.castShadow = true;
      const wind = new THREE.Mesh(
        new THREE.BoxGeometry(0.98, 0.28, 1.0),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.12, metalness: 0.6 })
      );
      wind.position.set(0, 0.78, -0.1);
      const hlMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfef3c7, emissiveIntensity: 0.9 });
      const tlMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.7 });
      for (const sx of [-0.36, 0.36]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), hlMat);
        hl.position.set(sx, 0.48, 1.11);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.05), tlMat);
        tl.position.set(sx, 0.48, -1.11);
        g.add(hl, tl);
      }
      const wheels: THREE.Group[] = [];
      for (const [wx, wz] of [[-0.56, 0.7], [0.56, 0.7], [-0.56, -0.7], [0.56, -0.7]]) {
        const wh = makeWheel(0.24, 0.14);
        wh.position.set(wx, 0.24, wz);
        wheels.push(wh);
        g.add(wh);
      }
      g.add(base, cabin, wind);
      g.userData.wheels = wheels;
      return g;
    };

    const makeAutoRickshaw = () => {
      const g = new THREE.Group();
      const green = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.48, metalness: 0.15 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.52, 1.65), green);
      body.position.y = 0.42;
      body.castShadow = true;
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.58, 1.35), matYellow);
      canopy.position.set(0, 0.94, -0.1);
      const frontGlass = new THREE.Mesh(
        new THREE.BoxGeometry(0.82, 0.42, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.5 })
      );
      frontGlass.position.set(0, 0.88, 0.62);
      const fw = makeWheel(0.18, 0.12);
      fw.position.set(0, 0.18, 0.68);
      const rl = makeWheel(0.18, 0.12);
      rl.position.set(-0.48, 0.18, -0.56);
      const rr = makeWheel(0.18, 0.12);
      rr.position.set(0.48, 0.18, -0.56);
      g.add(body, canopy, frontGlass, fw, rl, rr);
      g.userData.wheels = [fw, rl, rr];
      return g;
    };

    const makeWasteTruck = () => {
      const g = new THREE.Group();
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.48, 1.32, 1.35), matWhite);
      cab.position.set(0, 1.0, 1.45);
      cab.castShadow = true;
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(1.36, 0.55, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.6 })
      );
      glass.position.set(0, 1.24, 2.13);
      const hopper = new THREE.Mesh(new THREE.BoxGeometry(1.62, 1.65, 2.9), matPlantGreen);
      hopper.position.set(0, 1.18, -0.68);
      hopper.castShadow = true;
      const rearDoor = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.42, 0.35), matWhite);
      rearDoor.position.set(0, 1.12, -2.18);
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.25, 4.1), matDarkMetal);
      chassis.position.set(0, 0.42, 0.05);
      const wheels: THREE.Group[] = [];
      for (const [wx, wz] of [[-0.78, 1.4], [0.78, 1.4], [-0.78, -0.75], [0.78, -0.75], [-0.78, -1.55], [0.78, -1.55]]) {
        const wh = makeWheel(0.32, 0.2);
        wh.position.set(wx, 0.32, wz);
        wheels.push(wh);
        g.add(wh);
      }
      g.add(chassis, cab, glass, hopper, rearDoor);
      g.userData.wheels = wheels;
      return g;
    };

    const makeFieldOpsTruck = () => {
      const g = new THREE.Group();
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.26, 4.2), matDarkMetal);
      chassis.position.y = 0.44;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 1.32, 1.48), matWhite);
      cab.position.set(0, 1.12, 1.32);
      cab.castShadow = true;
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(1.38, 0.56, 0.08),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.14, metalness: 0.65 })
      );
      glass.position.set(0, 1.35, 2.06);
      // Utility equipment box with Brillianex Field Operations livery
      const boxMat = new THREE.MeshStandardMaterial({ map: vanLogoTex, roughness: 0.42, metalness: 0.1 });
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.58, 1.38, 2.6), [boxMat, boxMat, matWhite, matDarkMetal, matWhite, matWhite]);
      box.position.set(0, 1.22, -0.72);
      box.castShadow = true;
      // Amber roof beacon lightbar
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.32), matDarkMetal);
      barBase.position.set(0, 1.84, 1.32);
      const beacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.16, 0.24),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.85 })
      );
      beacon.position.set(0, 1.94, 1.32);
      g.userData.beacon = beacon;
      // Headlights
      const hlMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfef3c7, emissiveIntensity: 1.0 });
      for (const sx of [-0.48, 0.48]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.06), hlMat);
        hl.position.set(sx, 0.72, 2.08);
        g.add(hl);
      }
      // Roof ladder rack
      const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 2.1), matSteel);
      ladder.position.set(0, 1.98, -0.68);
      const wheels: THREE.Group[] = [];
      for (const [wx, wz] of [[-0.78, 1.3], [0.78, 1.3], [-0.78, -1.1], [0.78, -1.1]]) {
        const wh = makeWheel(0.32, 0.2);
        wh.position.set(wx, 0.32, wz);
        wheels.push(wh);
        g.add(wh);
      }
      g.add(chassis, cab, glass, box, barBase, beacon, ladder);
      g.userData.wheels = wheels;
      return g;
    };

    // -----------------------------------------------------------------------
    // 3D ARTICULATED HUMAN WORKER / CITIZEN FACTORY
    // -----------------------------------------------------------------------
    interface HumanRig {
      group: THREE.Group;
      legL: THREE.Group;
      legR: THREE.Group;
      armL: THREE.Group;
      armR: THREE.Group;
    }

    const makeHuman = (opts: {
      shirt: number;
      pants?: number;
      helmet?: number;
      vest?: boolean;
      holding?: 'tablet' | 'baton' | 'compactor' | 'phone' | 'none';
      scale?: number;
    }): HumanRig => {
      const g = new THREE.Group();
      const pantsMat = new THREE.MeshStandardMaterial({ color: opts.pants ?? 0x1e293b, roughness: 0.85 });
      const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirt, roughness: 0.72 });
      const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a77e, roughness: 0.78 });

      const legL = new THREE.Group();
      legL.position.set(-0.11, 0.72, 0);
      const legMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 0.16), pantsMat);
      legMeshL.position.y = -0.35;
      legL.add(legMeshL);

      const legR = new THREE.Group();
      legR.position.set(0.11, 0.72, 0);
      const legMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 0.16), pantsMat);
      legMeshR.position.y = -0.35;
      legR.add(legMeshR);

      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.58, 0.24), shirtMat);
      torso.position.y = 1.01;
      torso.castShadow = true;
      g.add(legL, legR, torso);

      // High-visibility reflective safety vest strips
      if (opts.vest) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.44, 0.08, 0.26),
          new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 })
        );
        stripe.position.y = 0.92;
        g.add(stripe);
      }

      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), skinMat);
      head.position.y = 1.48;
      head.castShadow = true;
      g.add(head);

      // Safety Helmet (hard hat with brim!)
      if (opts.helmet !== undefined) {
        const hatMat = new THREE.MeshStandardMaterial({ color: opts.helmet, roughness: 0.32, metalness: 0.08 });
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.195, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), hatMat);
        dome.position.y = 1.5;
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 14), hatMat);
        brim.position.set(0, 1.49, 0.03);
        g.add(dome, brim);
      } else {
        const hair = new THREE.Mesh(
          new THREE.SphereGeometry(0.178, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
          new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.92 })
        );
        hair.position.y = 1.5;
        g.add(hair);
      }

      const armL = new THREE.Group();
      armL.position.set(-0.29, 1.24, 0);
      const armMeshL = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.54, 0.13), shirtMat);
      armMeshL.position.y = -0.25;
      armL.add(armMeshL);

      const armR = new THREE.Group();
      armR.position.set(0.29, 1.24, 0);
      const armMeshR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.54, 0.13), shirtMat);
      armMeshR.position.y = -0.25;
      armR.add(armMeshR);
      g.add(armL, armR);

      if (opts.holding === 'baton') {
        const baton = new THREE.Mesh(
          new THREE.CylinderGeometry(0.032, 0.032, 0.56, 8),
          new THREE.MeshStandardMaterial({ color: 0xea580c, emissive: 0xea580c, emissiveIntensity: 0.35 })
        );
        baton.position.set(0, -0.58, 0.18);
        baton.rotation.x = Math.PI * 0.3;
        armR.add(baton);
      } else if (opts.holding === 'tablet' || opts.holding === 'phone') {
        const dev = new THREE.Mesh(
          new THREE.BoxGeometry(opts.holding === 'tablet' ? 0.24 : 0.12, 0.18, 0.03),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x22d3ee, emissiveIntensity: 0.4 })
        );
        dev.position.set(0, -0.45, 0.22);
        armR.add(dev);
      } else if (opts.holding === 'compactor') {
        const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 8), matSteel);
        handle.position.set(0, -0.35, 0.42);
        handle.rotation.x = 0.55;
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.65), matDarkMetal);
        plate.position.set(0, -0.98, 0.72);
        const eng = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.32), matOrange);
        eng.position.set(0, -0.78, 0.72);
        g.add(handle, plate, eng);
      }

      const sc = opts.scale ?? 1.0;
      g.scale.setScalar(sc);
      return { group: g, legL, legR, armL, armR };
    };

    // -----------------------------------------------------------------------
    // STAR SCENE: BARRICADED ROAD REPAIR SITE + HELMETED CREW + TRUCK + CAMERAS
    // Positioned cleanly on the foreground boulevard (-6.2, 0.1, 7.6)
    // -----------------------------------------------------------------------
    const repairSite = new THREE.Group();
    repairSite.position.set(-6.2, 0.11, 7.6);

    // Pothole patch on asphalt
    const pothole = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.7),
      new THREE.MeshStandardMaterial({ map: potholeTex, roughness: 0.94, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    pothole.rotation.x = -Math.PI / 2;
    pothole.position.set(0, 0.01, -0.3);
    repairSite.add(pothole);

    // Fresh patch layer animated gently as crew compacts it
    const freshPatch = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.25),
      new THREE.MeshStandardMaterial({ color: 0x333b48, roughness: 0.72, transparent: true, opacity: 0.0 })
    );
    freshPatch.rotation.x = -Math.PI / 2;
    freshPatch.position.set(0, 0.02, -0.3);
    repairSite.add(freshPatch);

    // Proper Striped Safety Barricades (4 A-frame barriers around work perimeter)
    const matBarricade = new THREE.MeshStandardMaterial({ map: barricadeTex, roughness: 0.45 });
    const makeBarricade = (x: number, z: number, ry: number) => {
      const bg = new THREE.Group();
      const board1 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.34, 0.08), matBarricade);
      board1.position.y = 0.88;
      board1.castShadow = true;
      const board2 = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 0.08), matBarricade);
      board2.position.y = 0.46;
      const legA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.05, 0.08), matSteel);
      legA.position.set(-0.92, 0.52, 0);
      const legB = legA.clone();
      legB.position.x = 0.92;
      const footA = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.55), matDarkMetal);
      footA.position.set(-0.92, 0.03, 0);
      const footB = footA.clone();
      footB.position.x = 0.92;
      // Top warning beacon light on barricade
      const warn = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.7 })
      );
      warn.position.set(0, 1.12, 0);
      bg.add(board1, board2, legA, legB, footA, footB, warn);
      bg.position.set(x, 0, z);
      bg.rotation.y = ry;
      return bg;
    };

    repairSite.add(
      makeBarricade(-2.4, -1.65, 0),
      makeBarricade(0.6, -1.65, 0),
      makeBarricade(-2.4, 1.15, 0),
      makeBarricade(0.6, 1.15, 0)
    );

    // 6 Reflective Safety Traffic Cones framing the lane closure
    const makeCone = (x: number, z: number) => {
      const cg = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), matDarkMetal);
      base.position.y = 0.03;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.58, 12), matOrange);
      cone.position.y = 0.34;
      cone.castShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.118, 0.11, 12), matWhite);
      band.position.y = 0.38;
      cg.add(base, cone, band);
      cg.position.set(x, 0, z);
      return cg;
    };
    repairSite.add(
      makeCone(-4.1, -0.9),
      makeCone(-3.9, 0.5),
      makeCone(-3.1, -1.65),
      makeCone(2.0, -1.4),
      makeCone(2.2, 0.4),
      makeCone(1.8, 1.2)
    );

    // Parked Brillianex Field Operations Utility Truck right next to the repair crew
    const foTruckParked = makeFieldOpsTruck();
    foTruckParked.scale.setScalar(0.72);
    foTruckParked.position.set(3.2, -0.02, -1.15);
    foTruckParked.rotation.y = -Math.PI / 2;
    repairSite.add(foTruckParked);

    // 3 Helmeted Field Operations Workers actively fixing the road
    const wCompact = makeHuman({ shirt: 0xea580c, helmet: 0xfacc15, vest: true, holding: 'compactor', scale: 1.0 });
    wCompact.group.position.set(-0.6, 0, -0.85);
    wCompact.group.rotation.y = 0.25;
    repairSite.add(wCompact.group);

    const wTraffic = makeHuman({ shirt: 0xf59e0b, helmet: 0xffffff, vest: true, holding: 'baton', scale: 0.98 });
    wTraffic.group.position.set(-3.3, 0, 0.2);
    wTraffic.group.rotation.y = -Math.PI * 0.42;
    wTraffic.armR.rotation.x = -1.1;
    repairSite.add(wTraffic.group);

    const wInspect = makeHuman({ shirt: 0x0284c7, helmet: 0xffffff, vest: true, holding: 'tablet', scale: 0.98 });
    wInspect.group.position.set(1.0, 0, 0.35);
    wInspect.group.rotation.y = -2.2;
    wInspect.armR.rotation.x = -0.95;
    repairSite.add(wInspect.group);

    // Portable Tripod Verification Camera recording proof of work
    const tripod = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.45, 6), matDarkMetal);
      leg.position.set(Math.sin(a) * 0.24, 0.68, Math.cos(a) * 0.24);
      leg.rotation.z = -Math.sin(a) * 0.24;
      leg.rotation.x = Math.cos(a) * 0.24;
      tripod.add(leg);
    }
    const tripCam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.36), matDarkMetal);
    tripCam.position.set(0, 1.42, 0);
    const tripLens = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12), matRim);
    tripLens.rotation.x = Math.PI / 2;
    tripLens.position.set(0, 1.42, 0.2);
    tripod.add(tripCam, tripLens);
    tripod.position.set(-1.7, 0, 0.72);
    tripod.rotation.y = 2.15;
    repairSite.add(tripod);

    scene.add(repairSite);

    // -----------------------------------------------------------------------
    // PRAHARIX ROADSIDE AI CCTV MONITORING CAMERA POLES (swiveling!)
    // -----------------------------------------------------------------------
    const cctvHeads: THREE.Group[] = [];
    const makeCctvPole = (x: number, z: number, ry = 0) => {
      const pg = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.35, 12), matCurb);
      base.position.y = 0.175;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 4.6, 12), matSteel);
      pole.position.y = 2.45;
      pole.castShadow = true;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.1), matSteel);
      arm.position.set(0, 4.55, 0.45);
      // Small solar panel
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.04, 0.45),
        new THREE.MeshStandardMaterial({ color: 0x1d3b66, roughness: 0.25, metalness: 0.5 })
      );
      panel.position.set(0, 4.88, -0.15);
      panel.rotation.x = 0.38;

      // Swiveling camera head
      const head = new THREE.Group();
      head.position.set(0, 4.44, 0.92);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.52), matWhite);
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.62), matDarkMetal);
      hood.position.set(0, 0.13, 0.04);
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, 0.1, 14),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.1, metalness: 0.85 })
      );
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, -0.02, 0.28);
      const recDot = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 8, 8),
        new THREE.MeshStandardMaterial({ color: 0x22d3ee, emissive: 0x22d3ee, emissiveIntensity: 0.9 })
      );
      recDot.position.set(0.08, 0.05, 0.27);
      head.add(housing, hood, lens, recDot);
      cctvHeads.push(head);

      pg.add(base, pole, arm, panel, head);
      pg.position.set(x, 0, z);
      pg.rotation.y = ry;
      scene.add(pg);
    };

    makeCctvPole(-1.8, 4.7, -0.8);  // Watching the barricaded Road Repair site!
    makeCctvPole(4.4, -4.6, -2.4);  // Watching the Roundabout & Bazaar!
    makeCctvPole(11.8, 4.8, 2.2);   // Watching the Recycling Plant intake!

    // Street lamps along foreground boulevard
    const makeLamp = (x: number, z: number) => {
      const lg = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 3.6, 8), matDarkMetal);
      post.position.y = 1.8;
      const head = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.1, 0.22),
        new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.5 })
      );
      head.position.set(0, 3.62, 0.18);
      lg.add(post, head);
      lg.position.set(x, 0, z);
      scene.add(lg);
    };
    makeLamp(-14, 10.6);
    makeLamp(2, 10.6);
    makeLamp(14, 10.6);
    makeLamp(-14, -10.4);
    makeLamp(8, -10.4);

    // -----------------------------------------------------------------------
    // MOVING 3D VEHICLES ON CLOSED 3D SPLINE ROUTES
    // -----------------------------------------------------------------------
    interface MovingActor {
      group: THREE.Group;
      curve: THREE.Curve<THREE.Vector3>;
      /** Target speed in world units/second (the scene uses metres as its practical unit). */
      speed: number;
      currentSpeed?: number;
      acceleration?: number;
      t: number;
      wheels?: THREE.Group[];
      wheelRadius?: number;
      steeringWheels?: number;
      wheelBase?: number;
      human?: HumanRig;
      walkPhase?: number;
      previousYaw?: number;
      suspensionPhase?: number;
    }

    const movingActors: MovingActor[] = [];

    // Helper: exact rounded-corner rectangular road loop strictly inside painted asphalt lanes
    const makeLaneLoop = (minX: number, maxX: number, minZ: number, maxZ: number, y: number, r = 1.1, clockwise = true) => {
      const path = new THREE.CurvePath<THREE.Vector3>();
      const corners = clockwise
        ? [
            { a: new THREE.Vector3(minX + r, y, maxZ), c: new THREE.Vector3(maxX - r, y, maxZ), corner: new THREE.Vector3(maxX, y, maxZ), next: new THREE.Vector3(maxX, y, maxZ - r) },
            { a: new THREE.Vector3(maxX, y, maxZ - r), c: new THREE.Vector3(maxX, y, minZ + r), corner: new THREE.Vector3(maxX, y, minZ), next: new THREE.Vector3(maxX - r, y, minZ) },
            { a: new THREE.Vector3(maxX - r, y, minZ), c: new THREE.Vector3(minX + r, y, minZ), corner: new THREE.Vector3(minX, y, minZ), next: new THREE.Vector3(minX, y, minZ + r) },
            { a: new THREE.Vector3(minX, y, minZ + r), c: new THREE.Vector3(minX, y, maxZ - r), corner: new THREE.Vector3(minX, y, maxZ), next: new THREE.Vector3(minX + r, y, maxZ) },
          ]
        : [
            { a: new THREE.Vector3(maxX - r, y, maxZ), c: new THREE.Vector3(minX + r, y, maxZ), corner: new THREE.Vector3(minX, y, maxZ), next: new THREE.Vector3(minX, y, maxZ - r) },
            { a: new THREE.Vector3(minX, y, maxZ - r), c: new THREE.Vector3(minX, y, minZ + r), corner: new THREE.Vector3(minX, y, minZ), next: new THREE.Vector3(minX + r, y, minZ) },
            { a: new THREE.Vector3(minX + r, y, minZ), c: new THREE.Vector3(maxX - r, y, minZ), corner: new THREE.Vector3(maxX, y, minZ), next: new THREE.Vector3(maxX, y, minZ + r) },
            { a: new THREE.Vector3(maxX, y, minZ + r), c: new THREE.Vector3(maxX, y, maxZ - r), corner: new THREE.Vector3(maxX, y, maxZ), next: new THREE.Vector3(maxX - r, y, maxZ) },
          ];
      for (const seg of corners) {
        path.add(new THREE.LineCurve3(seg.a, seg.c));
        path.add(new THREE.QuadraticBezierCurve3(seg.c, seg.corner, seg.next));
      }
      return path;
    };

    // Exact circular roundabout path strictly inside asphalt ring (r ∈ [3.65, 6.8])
    const roundaboutCurve = new THREE.CurvePath<THREE.Vector3>();
    const rbPts = 32;
    const rbR = 5.25;
    for (let i = 0; i < rbPts; i++) {
      const a0 = (i / rbPts) * Math.PI * 2;
      const a1 = ((i + 1) / rbPts) * Math.PI * 2;
      roundaboutCurve.add(
        new THREE.LineCurve3(
          new THREE.Vector3(Math.cos(a0) * rbR, 0.06, -Math.sin(a0) * rbR),
          new THREE.Vector3(Math.cos(a1) * rbR, 0.06, -Math.sin(a1) * rbR)
        )
      );
    }

    // Outer clockwise lane loop strictly inside asphalt:
    // z = +9.1 (south lane, clear of repair site at z=7.3!), x = +11.3, z = -8.7, x = -11.3
    const wasteCurve = makeLaneLoop(-11.3, 11.3, -8.7, 9.1, 0.06, 1.35, true);
    // Inner counter-clockwise lane loop strictly inside asphalt:
    const northPatrolCurve = makeLaneLoop(-9.1, 9.1, -6.5, 9.0, 0.06, 1.15, false);

    const wasteTruck = makeWasteTruck();
    wasteTruck.scale.setScalar(0.66);
    wasteTruck.add(makeShadowBlob(2.05, 4.7));
    scene.add(wasteTruck);
    movingActors.push({ group: wasteTruck, curve: wasteCurve, speed: 3.6, currentSpeed: 3.6, acceleration: 1.8, wheelBase: 2.7, steeringWheels: 2, t: 0.18, wheels: wasteTruck.userData.wheels, wheelRadius: 0.32 * 0.66 });

    const patrolVan = makeFieldOpsTruck();
    patrolVan.scale.setScalar(0.68);
    patrolVan.add(makeShadowBlob(2.0, 4.5));
    scene.add(patrolVan);
    movingActors.push({ group: patrolVan, curve: northPatrolCurve, speed: 4.0, currentSpeed: 4.0, acceleration: 2.0, wheelBase: 2.6, steeringWheels: 2, t: 0.45, wheels: patrolVan.userData.wheels, wheelRadius: 0.32 * 0.68 });

    const car1 = makeSedan(0x3b6fa8);
    car1.add(makeShadowBlob(1.45, 2.75));
    scene.add(car1);
    movingActors.push({ group: car1, curve: roundaboutCurve, speed: 5.0, currentSpeed: 5.0, acceleration: 2.8, wheelBase: 2.5, steeringWheels: 2, t: 0.05, wheels: car1.userData.wheels, wheelRadius: 0.24 });

    const car2 = makeSedan(0xcbd5e1);
    car2.add(makeShadowBlob(1.45, 2.75));
    scene.add(car2);
    movingActors.push({ group: car2, curve: roundaboutCurve, speed: 4.7, currentSpeed: 4.7, acceleration: 2.6, wheelBase: 2.5, steeringWheels: 2, t: 0.52, wheels: car2.userData.wheels, wheelRadius: 0.24 });

    const auto = makeAutoRickshaw();
    auto.add(makeShadowBlob(1.25, 2.1));
    scene.add(auto);
    movingActors.push({ group: auto, curve: wasteCurve, speed: 3.2, currentSpeed: 3.2, acceleration: 2.0, wheelBase: 1.5, steeringWheels: 1, t: 0.72, wheels: auto.userData.wheels, wheelRadius: 0.18 });

    const car3 = makeSedan(0x8c3c42);
    car3.add(makeShadowBlob(1.45, 2.75));
    scene.add(car3);
    movingActors.push({ group: car3, curve: northPatrolCurve, speed: 4.2, currentSpeed: 4.2, acceleration: 2.4, wheelBase: 2.5, steeringWheels: 2, t: 0.12, wheels: car3.userData.wheels, wheelRadius: 0.24 });

    // -----------------------------------------------------------------------
    // MOVING 3D ARTICULATED PEDESTRIANS ON SIDEWALKS
    // -----------------------------------------------------------------------
    const walkPaths: { curve: THREE.CatmullRomCurve3; shirt: number; speed: number; t: number }[] = [
      {
        curve: new THREE.CatmullRomCurve3([new THREE.Vector3(-0.2, 0.09, -10.2), new THREE.Vector3(8.5, 0.09, -10.2)], true),
        shirt: 0x3b82f6,
        speed: 1.35,
        t: 0.1,
      },
      {
        curve: new THREE.CatmullRomCurve3([new THREE.Vector3(8.2, 0.09, -10.5), new THREE.Vector3(0.4, 0.09, -10.5)], true),
        shirt: 0xdb2777,
        speed: 1.25,
        t: 0.55,
      },
      {
        curve: new THREE.CatmullRomCurve3([new THREE.Vector3(-13.2, 0.09, -5.2), new THREE.Vector3(-13.2, 0.09, 4.5)], true),
        shirt: 0x10b981,
        speed: 1.18,
        t: 0.25,
      },
      {
        curve: new THREE.CatmullRomCurve3([new THREE.Vector3(-4.2, 0.09, 10.6), new THREE.Vector3(5.6, 0.09, 10.6)], true),
        shirt: 0xd97706,
        speed: 1.30,
        t: 0.4,
      },
      {
        curve: new THREE.CatmullRomCurve3([new THREE.Vector3(12.8, 0.09, -4.6), new THREE.Vector3(12.8, 0.09, 3.2)], true),
        shirt: 0x8b5cf6,
        speed: 1.15,
        t: 0.65,
      },
      {
        curve: new THREE.CatmullRomCurve3([new THREE.Vector3(-7.4, 0.09, -10.4), new THREE.Vector3(-1.4, 0.09, -10.4)], true),
        shirt: 0x0ea5e9,
        speed: 1.22,
        t: 0.3,
      },
    ];
    walkPaths.forEach((wp, i) => {
      const h = makeHuman({ shirt: wp.shirt, scale: 0.92 });
      scene.add(h.group);
      movingActors.push({ group: h.group, curve: wp.curve, speed: wp.speed, t: wp.t, human: h, walkPhase: i * 1.4 });
    });

    // Citizen holding up smartphone snapping photo of civic issue near bazaar
    const citizenSnap = makeHuman({ shirt: 0xa78bfa, holding: 'phone', scale: 0.95 });
    citizenSnap.group.position.set(1.2, 0.09, -9.9);
    citizenSnap.group.rotation.y = 0.2;
    citizenSnap.armR.rotation.x = -1.25;
    scene.add(citizenSnap.group);

    // Pre-warm shaders once on GPU
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Resize handling (also watches container size changes from flex bottom bar)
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

    // Animation loop with exact Software WebGL pacing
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
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const updateProjectedLabels = () => {
      const show = pausedRef.current;
      const w = container!.clientWidth || 800;
      const h = container!.clientHeight || 450;
      for (const def of LABELS) {
        const el = labelElsRef.current[def.id];
        if (!el) continue;
        if (!show) {
          el.style.opacity = '0';
          continue;
        }
        _projVec.copy(def.world).project(camera);
        const visible = _projVec.z >= -1 && _projVec.z <= 1;
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        el.style.transform = `translate(-50%, -100%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
        el.style.opacity = visible ? '1' : '0';
      }
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastNow) / 1000, 0.08);
      lastNow = now;

      // Smooth damped camera preset transitions
      if (presetRef.current) {
        const lam = 5.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, presetRef.current.pos.x, lam, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, presetRef.current.pos.y, lam, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, presetRef.current.pos.z, lam, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, presetRef.current.target.x, lam, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, presetRef.current.target.y, lam, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, presetRef.current.target.z, lam, dt);
        if (camera.position.distanceTo(presetRef.current.pos) < 0.08) {
          presetRef.current = null;
        }
      }

      if (!pausedRef.current) {
        simTime += dt;

        // Drift clouds smoothly with upper-level wind
        for (const cl of clouds) {
          cl.group.position.x += cl.speed * dt;
          if (cl.group.position.x > cl.span) cl.group.position.x = -cl.span;
        }

        // Advance vehicles and pedestrians using distance-based kinematics.
        // Path parameter advances by metres travelled / path length, so each vehicle's
        // speed is independent of the total length of its route and frame rate.
        for (const a of movingActors) {
          const pathLength = Math.max(a.curve.getLength(), 0.001);
          const previousT = a.t;
          const isHuman = Boolean(a.human);
          const targetSpeed = a.speed;
          const accel = a.acceleration ?? (isHuman ? 2.0 : 2.4);
          a.currentSpeed = THREE.MathUtils.damp(a.currentSpeed ?? targetSpeed, targetSpeed, accel, dt);
          const distanceTravelled = (a.currentSpeed ?? targetSpeed) * dt;
          a.t = (a.t + distanceTravelled / pathLength) % 1;

          a.curve.getPointAt(previousT, _ptPrev);
          a.curve.getPointAt(a.t, _pt);
          a.curve.getPointAt((a.t + Math.min(0.004, 0.18 / pathLength)) % 1, _ptNext);

          _velNext.subVectors(_ptNext, _pt).normalize();
          const yaw = Math.atan2(_velNext.x, _velNext.z);
          a.group.rotation.order = 'YXZ';
          a.group.position.set(_pt.x, _pt.y, _pt.z);
          a.group.rotation.y = yaw;

          if (a.wheels) {
            // Wheel angular displacement follows actual travelled distance: theta = s / r.
            const wheelRadius = a.wheelRadius ?? 0.24;
            const wheelRotation = distanceTravelled / Math.max(wheelRadius, 0.05);
            for (let wi = 0; wi < a.wheels.length; wi++) {
              const wheel = a.wheels[wi];
              wheel.rotation.x += wheelRotation;
              // Ackermann-like visual steering: only the front axle pivots into the bend.
              if (wi < (a.steeringWheels ?? 0)) {
                const yawDelta = THREE.MathUtils.euclideanModulo(yaw - (a.previousYaw ?? yaw) + Math.PI, Math.PI * 2) - Math.PI;
                const steer = THREE.MathUtils.clamp(Math.atan2((a.wheelBase ?? 2.5) * yawDelta, Math.max(distanceTravelled, 0.04)), -0.42, 0.42);
                wheel.rotation.y = THREE.MathUtils.damp(wheel.rotation.y, steer, 9, dt);
              }
            }

            // Lateral acceleration produces a small, damped body lean; vertical road
            // response is a low-amplitude suspension oscillation, not arbitrary bobbing.
            const yawDelta = THREE.MathUtils.euclideanModulo(yaw - (a.previousYaw ?? yaw) + Math.PI, Math.PI * 2) - Math.PI;
            const yawRate = yawDelta / Math.max(dt, 0.001);
            const lateralG = ((a.currentSpeed ?? targetSpeed) * yawRate) / 9.81;
            const targetRoll = THREE.MathUtils.clamp(-Math.atan(lateralG) * 0.10, -0.075, 0.075);
            a.group.rotation.z = THREE.MathUtils.damp(a.group.rotation.z, targetRoll, 5.5, dt);
            a.suspensionPhase = (a.suspensionPhase ?? 0) + dt * (5.5 + (a.currentSpeed ?? targetSpeed) * 0.35);
            const suspension = Math.sin(a.suspensionPhase) * 0.012 + Math.sin(a.suspensionPhase * 0.47) * 0.006;
            a.group.position.y += suspension;
            a.previousYaw = yaw;
          } else if (a.human) {
            const phDistance = distanceTravelled / 0.28;
            a.walkPhase = (a.walkPhase ?? 0) + phDistance;
            const phase = a.walkPhase;
            const stride = Math.sin(phase);
            a.group.rotation.z = 0;
            a.human.legL.rotation.x = stride * 0.48;
            a.human.legR.rotation.x = -stride * 0.48;
            a.human.armL.rotation.x = -stride * 0.30;
            a.human.armR.rotation.x = stride * 0.30;
            a.group.position.y = _pt.y + Math.abs(stride) * 0.018;
          }
        }

        // Road repair worker operating compactor + patch healing cycle
        const compactorCycle = simTime * 7.2;
        wCompact.group.position.x = -0.6 + Math.sin(simTime * 0.72) * 0.32;
        wCompact.group.position.y = Math.abs(Math.sin(compactorCycle)) * 0.008;
        wCompact.group.rotation.z = Math.sin(simTime * 0.72) * 0.025;
        wCompact.armL.rotation.x = -0.82 + Math.sin(compactorCycle) * 0.055;
        wCompact.armR.rotation.x = -0.82 + Math.sin(compactorCycle + 0.12) * 0.055;
        wTraffic.armR.rotation.z = Math.sin(simTime * 3.8) * 0.38;
        const patchCycle = 0.5 + 0.5 * Math.sin(simTime * 0.55);
        (freshPatch.material as THREE.MeshStandardMaterial).opacity = 0.88 + patchCycle * 0.12;

        // Swiveling PrahariX CCTV cameras scanning the street
        cctvHeads.forEach((hd, idx) => {
          hd.rotation.y = Math.sin(simTime * 0.42 + idx * 1.7) * 0.46 + Math.sin(simTime * 0.13 + idx) * 0.08;
        });

        // Buoyant wind-drifting steam puffs rising from recycling plant stack
        steamPuffs.forEach((pf, idx) => {
          const cycle = (simTime * 0.28 + idx / steamPuffs.length) % 1;
          pf.position.y = 6.3 + cycle * 4.8;
          pf.position.x = 20.2 + cycle * 1.7 + Math.sin(simTime * 0.48 + idx * 1.4) * (0.18 + cycle * 0.42);
          pf.position.z = -2.5 + Math.sin(simTime * 0.31 + idx) * (0.08 + cycle * 0.2);
          pf.scale.set(0.55 + cycle * 1.75, 0.55 + cycle * 1.45, 0.55 + cycle * 1.75);
          (pf.material as THREE.MeshStandardMaterial).opacity = (1 - cycle) * (skyModeRef.current === 'dusk' ? 0.32 : 0.44);
        });

        // Subtle water clarifier ripples
        clarifierRipples.forEach((rg, idx) => {
          const cycle = (simTime * 0.45 + idx * 0.5) % 1;
          rg.scale.setScalar(0.5 + cycle * 2.5);
          (rg.material as THREE.MeshBasicMaterial).opacity = (1 - cycle) * 0.48;
        });

        // Amber beacon pulse on parked Field Ops truck
        const bk = foTruckParked.userData.beacon as THREE.Mesh | undefined;
        if (bk) {
          (bk.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.55 + Math.sin(simTime * 6) * 0.45;
        }
      }

      controls.update();
      renderer.render(scene, camera);
      updateProjectedLabels();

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
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#0c172a] select-none">
      {/* Unobstructed WebGL 3D viewport */}
      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

        {/* Pause-only 3D projected landmark labels (HIDDEN while playing) */}
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          {LABELS.map((l) => (
            <div
              key={l.id}
              ref={(el) => {
                labelElsRef.current[l.id] = el;
              }}
              style={{ opacity: 0, borderColor: l.color }}
              className="absolute top-0 left-0 whitespace-nowrap rounded-md border bg-[#091224]/92 px-2.5 py-1 text-[11px] font-semibold text-slate-100 transition-opacity duration-200"
            >
              <span
                className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle"
                style={{ backgroundColor: l.color }}
              />
              {l.text}
            </div>
          ))}
        </div>
      </div>

      {/* Dedicated bottom control bar seated cleanly below the 3D view */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-700/70 bg-[#091224] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(CAM_PRESETS) as CamPresetKey[]).map((key) => {
            const on = activePreset === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => goPreset(key)}
                className={`shrink-0 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-[11px] font-semibold leading-none transition-colors ${
                  on
                    ? 'border-cyan-400/80 bg-cyan-400/18 text-white'
                    : 'border-slate-600/50 bg-slate-800/55 text-slate-200 hover:border-cyan-400/60 hover:text-white'
                }`}
              >
                {CAM_PRESETS[key].label}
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
                {CITY_SKY_THEMES[m].label}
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