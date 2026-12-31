import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

type VehicleKind = 'car' | 'auto' | 'bus' | 'bike';
type SignalState = 'green' | 'amber' | 'red';

interface Telemetry {
  throughput: number;
  avgWaitSec: number;
  efficiencyPct: number;
  activeArm: string;
  activeArmIndex: number;
  queueTotal: number;
  phaseSecLeft: number;
  ambulancePriorityArm: string | null;
}

interface ArmDef {
  name: string;
  shortName: string;
  angle: number; // atan2(dz, dx)
  length: number;
  halfWidth: number;
  isBridge?: boolean;
  startDist?: number;
}

// Asymmetric 5-arm layout faithful to the real 1090 Chauraha aerial geometry
const ARMS: ArmDef[] = [
  { name: 'Kalidas Marg (S)', shortName: 'Kalidas Marg', angle: Math.PI / 2, length: 70, halfWidth: 6.2 },
  { name: 'Lohia Path (W)', shortName: 'Lohia Path', angle: Math.PI + 0.05, length: 66, halfWidth: 4.9 },
  { name: 'Gomti Bridge (NNW)', shortName: 'Gomti Bridge', angle: -Math.PI / 2 - 0.2, length: 84, halfWidth: 4.8, isBridge: true },
  { name: 'Samta Mulak (NE)', shortName: 'Samta Mulak', angle: -0.78, length: 90, halfWidth: 4.6, isBridge: true },
  { name: 'Ambedkar Rd (E)', shortName: 'Ambedkar Rd', angle: 0.06, length: 70, halfWidth: 4.8 },
];

const ARM_DIRS: Array<[number, number]> = ARMS.map((a) => [Math.cos(a.angle), Math.sin(a.angle)]);

const HERO_CAM_POS: [number, number, number] = [-4, 38, 52];
const HERO_CAM_TARGET: [number, number, number] = [1, 1.0, -10];

const RING_INNER_R = 8.4;
const RING_OUTER_R = 16.0;
const LANE_RADII = [10.4, 12.6, 14.7];
const STOP_DIST = 19.6;
const MERGE_DIST = 15.8;

const RIVER_HALF_W = 10.6;
const RIVER_Y = -0.35;
const RIVER_SLOPE = 0.09;
const RIVER_Z0 = -44.0;
function riverCenterZ(x: number) {
  return RIVER_Z0 + x * RIVER_SLOPE;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeAsphaltMaps(maxAniso: number) {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  colC.width = rghC.width = size;
  colC.height = rghC.height = size;
  const c = colC.getContext('2d')!;
  const r = rghC.getContext('2d')!;

  // Rich blue-hour charcoal tarmac so lane markings and green-wave ribbons pop sharply
  c.fillStyle = '#1f2530';
  c.fillRect(0, 0, size, size);
  r.fillStyle = '#b4b8c2';
  r.fillRect(0, 0, size, size);

  const rnd = makeRng(10901);
  for (let i = 0; i < 20000; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const d = Math.floor((rnd() - 0.5) * 24);
    const v = 32 + d;
    c.fillStyle = `rgba(${v},${v + 5},${v + 12},0.35)`;
    c.fillRect(x, y, 2, 2);
    const rv = Math.floor(140 + rnd() * 88);
    r.fillStyle = `rgba(${rv},${rv},${rv},0.3)`;
    r.fillRect(x, y, 2, 2);
  }
  // Smooth damp tire-track specular sheen
  c.fillStyle = 'rgba(10,14,22,0.28)';
  c.fillRect(size * 0.2, 0, size * 0.16, size);
  c.fillRect(size * 0.64, 0, size * 0.16, size);
  r.fillStyle = 'rgba(72,76,84,0.45)';
  r.fillRect(size * 0.2, 0, size * 0.16, size);
  r.fillRect(size * 0.64, 0, size * 0.16, size);

  const map = new THREE.CanvasTexture(colC);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAniso;

  const roughnessMap = new THREE.CanvasTexture(rghC);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);
  roughnessMap.anisotropy = maxAniso;
  return { map, roughnessMap };
}

function makeIslandPatternTex(maxAniso: number) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.fillStyle = '#6f5940';
  ctx.fillRect(0, 0, size, size);

  const rings: Array<[number, string]> = [
    [510, '#d8b989'],
    [492, '#241e18'],
    [468, '#b98f5d'],
    [426, '#39322a'],
    [398, '#dfc69b'],
    [352, '#274435'],
    [326, '#99754d'],
    [292, '#d5b584'],
    [252, '#211c17'],
    [224, '#c79c63'],
    [182, '#2b4a3a'],
    [152, '#c8a372'],
    [118, '#1e1914'],
    [90, '#dfc292'],
    [58, '#41352a'],
  ];
  for (const [r, col] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 36; i++) {
    ctx.rotate((Math.PI * 2) / 36);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,232,190,0.78)' : 'rgba(38,32,26,0.6)';
    ctx.fillRect(62, -4, 434, i % 3 === 0 ? 7 : 4);
  }
  ctx.restore();

  // Subtle calibrated cyan radar ticks along outer stone curb
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 72; i++) {
    ctx.rotate((Math.PI * 2) / 72);
    ctx.fillStyle = i % 6 === 0 ? 'rgba(56,189,248,0.85)' : 'rgba(16,185,129,0.4)';
    ctx.fillRect(468, -2, i % 6 === 0 ? 20 : 11, 3);
  }
  ctx.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

function makeCircularPlazaTex(maxAniso: number) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#2d3b32';
  ctx.fillRect(0, 0, size, size);

  const rings: Array<[number, string]> = [
    [248, '#3f4f42'],
    [226, '#8f8b7c'],
    [206, '#2f3f33'],
    [182, '#a7a292'],
    [152, '#29372d'],
    [122, '#bdb8a6'],
    [82, '#3a4a3f'],
    [54, '#ddd6c2'],
  ];
  for (const [r, col] of rings) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 12; i++) {
    ctx.rotate((Math.PI * 2) / 12);
    ctx.fillStyle = 'rgba(205,198,178,0.7)';
    ctx.fillRect(50, -3, 198, 6);
  }
  ctx.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

function makeMandalaGardenTex(maxAniso: number) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1e3226';
  ctx.fillRect(0, 0, size, size);

  const rnd = makeRng(7721);
  for (let i = 0; i < 6500; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    ctx.fillStyle = rnd() > 0.5 ? 'rgba(54,84,60,0.22)' : 'rgba(18,32,24,0.26)';
    ctx.fillRect(x, y, 8, 8);
  }

  ctx.strokeStyle = '#b49269';
  ctx.lineWidth = 10;
  for (let r = 140; r <= 780; r += 110) {
    ctx.beginPath();
    ctx.arc(size * 0.15, size * 0.85, r, -Math.PI * 0.65, 0.25);
    ctx.stroke();
  }

  const drawMandala = (mx: number, my: number, mr: number) => {
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fillStyle = '#997c56';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, mr * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = '#1f3628';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, mr * 0.58, 0, Math.PI * 2);
    ctx.fillStyle = '#b6976c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, mr * 0.36, 0, Math.PI * 2);
    ctx.fillStyle = '#254132';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, my, mr * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = '#e5cfa8';
    ctx.fill();
    ctx.save();
    ctx.translate(mx, my);
    for (let i = 0; i < 16; i++) {
      ctx.rotate((Math.PI * 2) / 16);
      ctx.fillStyle = '#c8aa7d';
      ctx.fillRect(mr * 0.18, -2, mr * 0.82, 4);
    }
    ctx.restore();
  };
  drawMandala(size * 0.32, size * 0.56, 128);
  drawMandala(size * 0.78, size * 0.68, 108);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

function makeParkingLotTex(maxAniso: number) {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2e3440';
  ctx.fillRect(0, 0, w, h);

  const rnd = makeRng(4412);
  for (let i = 0; i < 4500; i++) {
    const v = 42 + Math.floor((rnd() - 0.5) * 18);
    ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.3)`;
    ctx.fillRect(rnd() * w, rnd() * h, 3, 3);
  }
  ctx.strokeStyle = 'rgba(203,213,225,0.42)';
  ctx.lineWidth = 2;
  for (let y = 30; y < h - 20; y += 26) {
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(86, y);
    ctx.moveTo(w - 86, y);
    ctx.lineTo(w - 14, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(15,23,42,0.42)';
  ctx.fillRect(92, 0, 72, h);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

function makeMeadowTex(maxAniso: number) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b2b22';
  ctx.fillRect(0, 0, size, size);

  const rnd = makeRng(9092);
  for (let i = 0; i < 8000; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const tone = rnd();
    ctx.fillStyle =
      tone > 0.68
        ? 'rgba(52,82,58,0.22)'
        : tone > 0.3
          ? 'rgba(24,42,32,0.28)'
          : 'rgba(14,24,20,0.3)';
    ctx.fillRect(x, y, 6 + rnd() * 8, 6 + rnd() * 8);
  }
  ctx.strokeStyle = 'rgba(160,136,102,0.42)';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.08, size * 0.25);
  ctx.bezierCurveTo(size * 0.36, size * 0.35, size * 0.24, size * 0.72, size * 0.48, size * 0.96);
  ctx.stroke();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

function makeWaterTex(maxAniso: number) {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0e2d3b');
  grad.addColorStop(0.5, '#17485c');
  grad.addColorStop(1, '#0b222e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const rnd = makeRng(2026);
  for (let i = 0; i < 520; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const len = 18 + rnd() * 48;
    ctx.fillStyle = rnd() > 0.45 ? 'rgba(140,224,245,0.16)' : 'rgba(255,204,136,0.08)';
    ctx.fillRect(x, y, len, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 1.5);
  t.anisotropy = maxAniso;
  return t;
}

function makeSkyTexture() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#070e1d');
  g.addColorStop(0.42, '#132544');
  g.addColorStop(0.68, '#2f3e60');
  g.addColorStop(0.84, '#b86f4c');
  g.addColorStop(0.92, '#f0a668');
  g.addColorStop(1, '#0b1426');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeBuildingFacadeTex(baseColor: string, windowLitColor: string, seed: number, maxAniso: number) {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rnd = makeRng(seed);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = 'rgba(255,244,224,0.08)';
  for (let y = 0; y < h; y += 32) {
    ctx.fillRect(0, y, w, 2);
  }
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 5; col++) {
      const lit = rnd() > 0.36;
      ctx.fillStyle = lit ? windowLitColor : '#121926';
      ctx.fillRect(14 + col * 48, 14 + row * 40, 28, 22);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(14 + col * 48, 36 + row * 40, 28, 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  return t;
}

// Illuminated chevron ribbon texture scrolling along the active green-wave lane
function makeFlowChevronTex(maxAniso: number) {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  for (let y = 0; y < h; y += 64) {
    const g = ctx.createLinearGradient(0, y + 6, 0, y + 54);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.92)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(20, y + 48);
    ctx.lineTo(w / 2, y + 14);
    ctx.lineTo(w - 20, y + 48);
    ctx.stroke();
  }

  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 5);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

function makeRadarSweepTex() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  ctx.clearRect(0, 0, size, size);

  const sweep = ctx.createConicGradient(0, cx, cy);
  sweep.addColorStop(0, 'rgba(34,211,238,0)');
  sweep.addColorStop(0.76, 'rgba(34,211,238,0)');
  sweep.addColorStop(0.96, 'rgba(16,185,129,0.28)');
  sweep.addColorStop(1, 'rgba(110,231,183,0.72)');
  ctx.fillStyle = sweep;
  ctx.beginPath();
  ctx.arc(cx, cy, cx - 4, 0, Math.PI * 2);
  ctx.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSignTexture(
  title: string,
  subtitle: string,
  bg: string,
  border: string,
  fg: string,
  accent: string,
  w = 512,
  h = 192
) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  ctx.fillStyle = fg;
  ctx.font = '800 58px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, w / 2, h * 0.42);
  ctx.fillStyle = accent;
  ctx.font = '600 24px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(subtitle, w / 2, h * 0.74);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function paintVmsCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, l1: string, l2: string, accent: string) {
  ctx.fillStyle = '#050b16';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, w - 10, h - 10);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 12; y < h - 8; y += 8) {
    for (let x = 12; x < w - 8; x += 8) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.font = '700 32px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(l1, w / 2, h * 0.36);
  ctx.fillStyle = '#f1f5f9';
  ctx.font = '600 20px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(l2, w / 2, h * 0.72);
}

function makeContactShadowTex() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// Composite multi-part procedural vehicle (facing +Z locally, bottom flush at y=0)
function buildVehicleMesh(
  kind: VehicleKind,
  paintHex: number,
  mats: {
    tire: THREE.Material;
    rim: THREE.Material;
    glass: THREE.Material;
    headlight: THREE.Material;
    taillight: THREE.Material;
    headCone: THREE.Material;
    tailTrail: THREE.Material;
  }
): { group: THREE.Group; length: number } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    roughness: kind === 'auto' ? 0.52 : 0.22,
    metalness: kind === 'auto' ? 0.14 : 0.62,
    clearcoat: kind === 'auto' ? 0.1 : 0.6,
    clearcoatRoughness: 0.2,
  });
  let length = 3.0;

  if (kind === 'car') {
    length = 3.0;
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 2.95), bodyMat);
    chassis.position.y = 0.44;
    chassis.castShadow = true;
    group.add(chassis);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.46, 1.48), bodyMat);
    cabin.position.set(0, 0.88, -0.16);
    cabin.castShadow = true;
    group.add(cabin);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.35, 1.56), mats.glass);
    windshield.position.set(0, 0.87, -0.14);
    group.add(windshield);

    const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.7, 0.9],
      [0.7, 0.9],
      [-0.7, -0.9],
      [0.7, -0.9],
    ]) {
      const w = new THREE.Mesh(wheelGeo, mats.tire);
      w.position.set(wx, 0.24, wz);
      group.add(w);
    }

    const hlGeo = new THREE.BoxGeometry(0.28, 0.12, 0.08);
    for (const sx of [-0.45, 0.45]) {
      const hl = new THREE.Mesh(hlGeo, mats.headlight);
      hl.position.set(sx, 0.48, 1.48);
      group.add(hl);
      const tl = new THREE.Mesh(hlGeo, mats.taillight);
      tl.position.set(sx, 0.5, -1.48);
      group.add(tl);
    }
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.95, 3.8, 10, 1, true), mats.headCone);
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0.38, 3.35);
    group.add(cone);

    // Subtle twilight red brake/tail ribbon
    const trail = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 1.85), mats.tailTrail);
    trail.rotation.x = -Math.PI / 2;
    trail.position.set(0, 0.07, -2.42);
    group.add(trail);
  } else if (kind === 'auto') {
    length = 2.25;
    const lowerMat = new THREE.MeshStandardMaterial({ color: 0x0d8a43, roughness: 0.42, metalness: 0.28 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xf6c933, roughness: 0.78, metalness: 0.05 });

    const tub = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.52, 1.92), lowerMat);
    tub.position.y = 0.44;
    tub.castShadow = true;
    group.add(tub);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.16, 1.84), canopyMat);
    roof.position.set(0, 1.38, -0.05);
    roof.castShadow = true;
    group.add(roof);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.82), canopyMat);
    hood.position.set(0, 0.98, -0.54);
    group.add(hood);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.48, 0.08), mats.glass);
    ws.position.set(0, 1.0, 0.68);
    ws.rotation.x = -0.18;
    group.add(ws);

    const wGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.15, 10);
    wGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [0, 0.78],
      [-0.53, -0.62],
      [0.53, -0.62],
    ]) {
      const w = new THREE.Mesh(wGeo, mats.tire);
      w.position.set(wx, 0.2, wz);
      group.add(w);
    }

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.08), mats.headlight);
    hl.position.set(0, 0.45, 0.97);
    group.add(hl);
    const tlGeo = new THREE.BoxGeometry(0.16, 0.11, 0.08);
    for (const sx of [-0.36, 0.36]) {
      const tl = new THREE.Mesh(tlGeo, mats.taillight);
      tl.position.set(sx, 0.45, -0.97);
      group.add(tl);
    }
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.75, 2.9, 8, 1, true), mats.headCone);
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0.36, 2.45);
    group.add(cone);
  } else if (kind === 'bus') {
    length = 5.4;
    const busBody = new THREE.Mesh(new THREE.BoxGeometry(1.84, 1.72, 5.15), bodyMat);
    busBody.position.y = 1.16;
    busBody.castShadow = true;
    group.add(busBody);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.88, 0.24, 5.17),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x0891b2, emissiveIntensity: 0.4, roughness: 0.35, metalness: 0.25 })
    );
    stripe.position.y = 0.68;
    group.add(stripe);

    const winBand = new THREE.Mesh(
      new THREE.BoxGeometry(1.86, 0.62, 4.55),
      new THREE.MeshStandardMaterial({ color: 0x26384d, emissive: 0xffd599, emissiveIntensity: 0.45, roughness: 0.18, metalness: 0.72 })
    );
    winBand.position.set(0, 1.46, 0.08);
    group.add(winBand);

    const acPod = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.25, 2.0),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.55, metalness: 0.2 })
    );
    acPod.position.set(0, 2.15, -0.32);
    group.add(acPod);

    const wGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.26, 12);
    wGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.9, 1.5],
      [0.9, 1.5],
      [-0.9, -1.5],
      [0.9, -1.5],
    ]) {
      const w = new THREE.Mesh(wGeo, mats.tire);
      w.position.set(wx, 0.35, wz);
      group.add(w);
    }

    const hlGeo = new THREE.BoxGeometry(0.3, 0.15, 0.08);
    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(hlGeo, mats.headlight);
      hl.position.set(sx, 0.62, 2.58);
      group.add(hl);
      const tl = new THREE.Mesh(hlGeo, mats.taillight);
      tl.position.set(sx, 0.65, -2.58);
      group.add(tl);
    }
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3, 4.4, 10, 1, true), mats.headCone);
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0.52, 4.75);
    group.add(cone);
  } else {
    length = 1.65;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 1.4), bodyMat);
    deck.position.y = 0.38;
    deck.castShadow = true;
    group.add(deck);

    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.07, 0.09), mats.rim);
    bar.position.set(0, 0.86, 0.5);
    group.add(bar);

    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.44, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.05 })
    );
    torso.position.set(0, 0.86, -0.04);
    group.add(torso);

    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 })
    );
    helmet.position.set(0, 1.18, -0.02);
    group.add(helmet);

    const wGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.09, 10);
    wGeo.rotateZ(Math.PI / 2);
    for (const wz of [0.5, -0.48]) {
      const w = new THREE.Mesh(wGeo, mats.tire);
      w.position.set(0, 0.2, wz);
      group.add(w);
    }

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.11, 0.08), mats.headlight);
    hl.position.set(0, 0.66, 0.72);
    group.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.08), mats.taillight);
    tl.position.set(0, 0.52, -0.72);
    group.add(tl);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.4, 8, 1, true), mats.headCone);
    cone.rotation.x = -Math.PI / 2;
    cone.position.set(0, 0.46, 1.9);
    group.add(cone);
  }

  return { group, length };
}

interface VehicleActor {
  mesh: THREE.Group;
  kind: VehicleKind;
  length: number;
  state: 'approach' | 'ring' | 'exit';
  arm: number;
  laneR: number;
  dist: number;
  angle: number;
  exitAngle: number;
  exitArm: number;
  speed: number;
  maxSpeed: number;
  stoppedTime: number;
}

export default function AtmsRoundabout3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [hudOpen, setHudOpen] = useState(true);
  const [ambulanceActive, setAmbulanceActive] = useState(false);
  const [webglLost, setWebglLost] = useState(false);
  const [telemetry, setTelemetry] = useState<Telemetry>({
    throughput: 42,
    avgWaitSec: 3.1,
    efficiencyPct: 94,
    activeArm: ARMS[0].name,
    activeArmIndex: 0,
    queueTotal: 3,
    phaseSecLeft: 5,
    ambulancePriorityArm: null,
  });

  const pausedRef = useRef(paused);
  const targetCamPosRef = useRef<THREE.Vector3 | null>(null);
  const targetLookRef = useRef<THREE.Vector3 | null>(null);
  const dispatchAmbulanceRef = useRef<((armIdx?: number) => void) | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const resetCamera = () => {
    targetCamPosRef.current = new THREE.Vector3(...HERO_CAM_POS);
    targetLookRef.current = new THREE.Vector3(...HERO_CAM_TARGET);
  };

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if (ev.data && ev.data.type === 'atms3d-set-paused') {
        setPaused(Boolean(ev.data.paused));
      }
      if (ev.data && ev.data.type === 'atms3d-reset-view') {
        resetCamera();
      }
      if (ev.data && ev.data.type === 'atms3d-dispatch-ambulance') {
        dispatchAmbulanceRef.current?.(typeof ev.data.arm === 'number' ? ev.data.arm : undefined);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglLost(true);
    };
    const onContextRestored = () => setWebglLost(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const fog = new THREE.FogExp2(0x132038, 0.0045);
    scene.fog = fog;
    scene.background = new THREE.Color(0x0d172a);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 420);
    camera.position.set(...HERO_CAM_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...HERO_CAM_TARGET);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.minDistance = 12;
    controls.maxDistance = 115;
    controls.update();

    const onControlStart = () => {
      targetCamPosRef.current = null;
      targetLookRef.current = null;
    };
    controls.addEventListener('start', onControlStart);

    // Rich blue-hour twilight sky dome with warm sunset horizon band
    const skyTex = makeSkyTexture();
    const skyMat = new THREE.MeshBasicMaterial({
      map: skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(280, 24, 16), skyMat));

    // Balanced 3-point warm-amber vs sapphire twilight lighting rig
    const hemi = new THREE.HemisphereLight(0x6d93c4, 0x2a2620, 0.92);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffbe7d, 1.55);
    keyLight.position.set(-56, 32, -24);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -68;
    keyLight.shadow.camera.right = 68;
    keyLight.shadow.camera.top = 68;
    keyLight.shadow.camera.bottom = -68;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 190;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(54, 24, 42);
    scene.add(rimLight);

    // Shared procedural PBR textures & materials
    const asphaltMaps = makeAsphaltMaps(maxAniso);
    const islandTex = makeIslandPatternTex(maxAniso);
    const circularPlazaTex = makeCircularPlazaTex(maxAniso);
    const mandalaTex = makeMandalaGardenTex(maxAniso);
    const parkingTex = makeParkingLotTex(maxAniso);
    const meadowTex = makeMeadowTex(maxAniso);
    const waterTex = makeWaterTex(maxAniso);
    const chevronTex = makeFlowChevronTex(maxAniso);
    const radarTex = makeRadarSweepTex();

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltMaps.map,
      roughnessMap: asphaltMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.14,
    });
    const sandstoneWarmMat = new THREE.MeshStandardMaterial({
      color: 0xd0a26c,
      emissive: 0x8f561f,
      emissiveIntensity: 0.24,
      roughness: 0.74,
      metalness: 0.05,
    });
    const sandstoneCreamMat = new THREE.MeshStandardMaterial({
      color: 0xe6d2b0,
      emissive: 0x6b4b2a,
      emissiveIntensity: 0.08,
      roughness: 0.68,
      metalness: 0.04,
    });
    const sandstoneDarkMat = new THREE.MeshStandardMaterial({
      color: 0x453a30,
      roughness: 0.84,
      metalness: 0.06,
    });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x7b828e, roughness: 0.82, metalness: 0.06 });
    const lawnDeepMat = new THREE.MeshStandardMaterial({ color: 0x1e3828, roughness: 0.92, metalness: 0.02 });
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0xdca54a, roughness: 0.25, metalness: 0.86 });
    const roofRedMat = new THREE.MeshStandardMaterial({ color: 0x9c3528, roughness: 0.68, metalness: 0.1 });
    const yellowDomeMat = new THREE.MeshStandardMaterial({
      color: 0xebd373,
      emissive: 0x8a6d24,
      emissiveIntensity: 0.18,
      roughness: 0.54,
      metalness: 0.08,
    });
    const medianCurbMatYellow = new THREE.MeshStandardMaterial({ color: 0xf5be38, roughness: 0.6, metalness: 0.06 });
    const medianCurbMatDark = new THREE.MeshStandardMaterial({ color: 0x1e242e, roughness: 0.78, metalness: 0.08 });
    const laneLineMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.18,
      roughness: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x516072, roughness: 0.34, metalness: 0.82 });
    const darkHousingMat = new THREE.MeshStandardMaterial({ color: 0x101826, roughness: 0.34, metalness: 0.72 });

    // 1. TERRAIN & GOMTI RIVER
    const riverAngle = Math.atan(RIVER_SLOPE);
    const makeBankGeo = (southSide: boolean) => {
      const s = new THREE.Shape();
      if (southSide) {
        s.moveTo(-195, -155);
        s.lineTo(195, -155);
        s.lineTo(195, -(riverCenterZ(195) + RIVER_HALF_W));
        s.lineTo(-195, -(riverCenterZ(-195) + RIVER_HALF_W));
      } else {
        s.moveTo(-195, -(riverCenterZ(-195) - RIVER_HALF_W));
        s.lineTo(195, -(riverCenterZ(195) - RIVER_HALF_W));
        s.lineTo(195, 195);
        s.lineTo(-195, 195);
      }
      s.closePath();
      const g = new THREE.ShapeGeometry(s);
      g.rotateX(-Math.PI / 2);
      return g;
    };

    const southGround = new THREE.Mesh(
      makeBankGeo(true),
      new THREE.MeshStandardMaterial({ color: 0x182620, roughness: 0.94, metalness: 0.02 })
    );
    southGround.position.y = -0.05;
    southGround.receiveShadow = true;
    scene.add(southGround);

    const northGround = new THREE.Mesh(
      makeBankGeo(false),
      new THREE.MeshStandardMaterial({ color: 0x172124, roughness: 0.94, metalness: 0.02 })
    );
    northGround.position.y = -0.05;
    northGround.receiveShadow = true;
    scene.add(northGround);

    const riverGroup = new THREE.Group();
    riverGroup.position.set(0, 0, RIVER_Z0);
    riverGroup.rotation.y = -riverAngle;
    scene.add(riverGroup);

    const riverMat = new THREE.MeshPhysicalMaterial({
      map: waterTex,
      color: 0x1c5c73,
      emissive: 0x0a2e3f,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.25,
      clearcoat: isSoftwareGl ? 0 : 0.8,
      clearcoatRoughness: 0.15,
    });
    const riverMesh = new THREE.Mesh(new THREE.PlaneGeometry(400, RIVER_HALF_W * 2 + 1.4), riverMat);
    riverMesh.rotation.x = -Math.PI / 2;
    riverMesh.position.set(0, RIVER_Y, 0);
    riverMesh.receiveShadow = true;
    riverGroup.add(riverMesh);

    const embankGeo = new THREE.BoxGeometry(400, 1.15, 2.2);
    const promenGeo = new THREE.BoxGeometry(400, 0.16, 4.4);
    const riverEdgeStripMat = new THREE.MeshStandardMaterial({
      color: 0xfcd34d,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(embankGeo, sandstoneCreamMat);
      wall.position.set(0, -0.42, side * (RIVER_HALF_W + 0.8));
      wall.receiveShadow = true;
      riverGroup.add(wall);

      const prom = new THREE.Mesh(promenGeo, new THREE.MeshStandardMaterial({ color: 0x6f6556, roughness: 0.8 }));
      prom.position.set(0, 0.06, side * (RIVER_HALF_W + 3.2));
      prom.receiveShadow = true;
      riverGroup.add(prom);

      // Subtle warm golden riverfront embankment strip lighting
      const strip = new THREE.Mesh(new THREE.BoxGeometry(300, 0.09, 0.24), riverEdgeStripMat);
      strip.position.set(0, 0.18, side * (RIVER_HALF_W + 0.3));
      riverGroup.add(strip);
    }

    const farLake = new THREE.Mesh(
      new THREE.CircleGeometry(11, 20),
      new THREE.MeshStandardMaterial({ color: 0x3b6778, emissive: 0x163240, emissiveIntensity: 0.4, roughness: 0.18, metalness: 0.3 })
    );
    farLake.rotation.x = -Math.PI / 2;
    farLake.scale.set(1.6, 0.7, 1);
    farLake.position.set(-56, 0.03, -118);
    scene.add(farLake);

    // 2. CENTRAL 1090 CHAURAHA & 5 ASYMMETRIC ROADS
    const ringMesh = new THREE.Mesh(new THREE.RingGeometry(RING_INNER_R - 0.1, RING_OUTER_R + 0.6, 72), asphaltMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.0;
    ringMesh.receiveShadow = true;
    scene.add(ringMesh);

    // Subtle illuminated ring perimeter curb showing live autonomous junction boundary
    const ringOuterGlow = new THREE.Mesh(
      new THREE.TorusGeometry(RING_OUTER_R + 0.45, 0.07, 8, 72),
      new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.9,
        roughness: 0.25,
      })
    );
    ringOuterGlow.rotation.x = Math.PI / 2;
    ringOuterGlow.position.y = 0.05;
    scene.add(ringOuterGlow);

    for (const r of [11.5, 13.7]) {
      const segs = 44;
      const dashGeo = new THREE.PlaneGeometry(1.05, 0.15);
      dashGeo.rotateX(-Math.PI / 2);
      const im = new THREE.InstancedMesh(dashGeo, laneLineMat, segs);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        _dummy.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r);
        _dummy.rotation.set(0, -a + Math.PI / 2, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        im.setMatrixAt(i, _dummy.matrix);
      }
      im.computeBoundingSphere();
      scene.add(im);
    }

    const stopStripMats: THREE.MeshStandardMaterial[] = [];
    const flowRibbonMats: THREE.MeshBasicMaterial[] = [];
    const flowTextures: THREE.CanvasTexture[] = [];
    const bridgePierMat = new THREE.MeshStandardMaterial({ color: 0x8d8980, roughness: 0.85 });

    for (let arm = 0; arm < ARMS.length; arm++) {
      const def = ARMS[arm];
      const [dx, dz] = ARM_DIRS[arm];
      const rotY = Math.atan2(dx, dz);
      const armGroup = new THREE.Group();
      armGroup.rotation.y = rotY;
      scene.add(armGroup);

      const startZ = def.startDist ?? RING_OUTER_R - 3.6;
      const roadLen = def.length - startZ + 4;
      const road = new THREE.Mesh(new THREE.PlaneGeometry(def.halfWidth * 2, roadLen), asphaltMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, def.isBridge ? 0.12 : -0.005, startZ + roadLen / 2);
      road.receiveShadow = true;
      armGroup.add(road);

      // Center median divider
      const medLen = roadLen - 8;
      const medSegs = Math.floor(medLen / 2.2);
      for (let s = 0; s < medSegs; s++) {
        const mz = startZ + 6.2 + s * 2.2;
        const blk = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.22, 2.05),
          s % 2 === 0 ? medianCurbMatYellow : medianCurbMatDark
        );
        blk.position.set(0, def.isBridge ? 0.22 : 0.11, mz);
        blk.receiveShadow = true;
        armGroup.add(blk);
      }

      if (def.isBridge) {
        for (const sx of [-1, 1]) {
          const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.88, roadLen - 2), sandstoneCreamMat);
          rail.position.set(sx * (def.halfWidth + 0.22), 0.5, startZ + roadLen / 2);
          rail.castShadow = true;
          rail.receiveShadow = true;
          armGroup.add(rail);
        }
        for (let d = 28; d < def.length; d += 10) {
          const wx = dx * d;
          const wz = dz * d;
          if (Math.abs(wz - riverCenterZ(wx)) < RIVER_HALF_W + 2.5) {
            const pier = new THREE.Mesh(new THREE.BoxGeometry(def.halfWidth * 1.9, 1.8, 0.9), bridgePierMat);
            pier.position.set(0, -0.78, d);
            armGroup.add(pier);
          }
        }
      } else {
        for (const sx of [-1, 1]) {
          const sw = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.16, roadLen - 2), concreteMat);
          sw.position.set(sx * (def.halfWidth + 0.9), 0.08, startZ + 1 + roadLen / 2);
          sw.receiveShadow = true;
          armGroup.add(sw);
        }
      }

      // Zebra crossing stripes
      const zebraCount = Math.floor((def.halfWidth * 2 - 1.4) / 1.25);
      for (let z = 0; z < zebraCount; z++) {
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 2.0), laneLineMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(-def.halfWidth + 1.0 + z * 1.25, def.isBridge ? 0.14 : 0.02, RING_OUTER_R + 1.4);
        armGroup.add(stripe);
      }

      // Stop-line LED ground bar on incoming Indian LHD lane (+X in armGroup)
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 2.2,
        roughness: 0.25,
      });
      stopStripMats.push(stripMat);
      const stopStrip = new THREE.Mesh(new THREE.BoxGeometry(def.halfWidth - 0.65, 0.07, 0.48), stripMat);
      stopStrip.position.set(def.halfWidth * 0.5, def.isBridge ? 0.155 : 0.035, STOP_DIST - 0.15);
      armGroup.add(stopStrip);

      // Animated AI Green-Wave chevron flow carpet stretching along incoming approach lane
      const ft = chevronTex.clone();
      ft.needsUpdate = true;
      flowTextures.push(ft);
      const flowMat = new THREE.MeshBasicMaterial({
        map: ft,
        color: 0x10b981,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      flowRibbonMats.push(flowMat);
      const ribbonLen = Math.min(34, def.length - STOP_DIST - 2);
      const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(def.halfWidth - 1.15, ribbonLen), flowMat);
      ribbon.rotation.x = -Math.PI / 2;
      ribbon.position.set(def.halfWidth * 0.5, def.isBridge ? 0.165 : 0.045, STOP_DIST + ribbonLen * 0.5 + 0.6);
      armGroup.add(ribbon);
    }

    // Far-Left White Concrete Pier Bridge across the Gomti River
    const leftBridgeGroup = new THREE.Group();
    leftBridgeGroup.position.set(-56, 0.9, riverCenterZ(-56));
    leftBridgeGroup.rotation.y = 0.24;
    const lbDeck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.55, 34), new THREE.MeshStandardMaterial({ color: 0xbab6ad, roughness: 0.72 }));
    lbDeck.receiveShadow = true;
    lbDeck.castShadow = true;
    leftBridgeGroup.add(lbDeck);
    for (const sx of [-3.2, 3.2]) {
      const lbRail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.9, 34), sandstoneCreamMat);
      lbRail.position.set(sx, 0.6, 0);
      leftBridgeGroup.add(lbRail);
    }
    for (let pz = -12; pz <= 12; pz += 6) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.2, 1.0), bridgePierMat);
      pier.position.set(0, -1.25, pz);
      leftBridgeGroup.add(pier);
    }
    scene.add(leftBridgeGroup);

    // 3. CENTRAL 1090 CHAURAHA ISLAND + AI RADAR NEXUS
    const islandGroup = new THREE.Group();
    scene.add(islandGroup);

    const islandCurb = new THREE.Mesh(new THREE.CylinderGeometry(RING_INNER_R, RING_INNER_R + 0.18, 0.36, 64), sandstoneWarmMat);
    islandCurb.position.y = 0.18;
    islandCurb.receiveShadow = true;
    islandCurb.castShadow = true;
    islandGroup.add(islandCurb);

    const islandDisc = new THREE.Mesh(
      new THREE.CircleGeometry(RING_INNER_R - 0.12, 64),
      new THREE.MeshStandardMaterial({
        map: islandTex,
        emissiveMap: islandTex,
        emissive: 0x9b723f,
        emissiveIntensity: 0.22,
        roughness: 0.76,
        metalness: 0.06,
      })
    );
    islandDisc.rotation.x = -Math.PI / 2;
    islandDisc.position.y = 0.37;
    islandDisc.receiveShadow = true;
    islandGroup.add(islandDisc);

    // Rotating translucent autonomous radar sweep disc hovering just over the island
    const radarMesh = new THREE.Mesh(
      new THREE.CircleGeometry(RING_INNER_R + 0.15, 48),
      new THREE.MeshBasicMaterial({
        map: radarTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    radarMesh.rotation.x = -Math.PI / 2;
    radarMesh.position.y = 0.43;
    islandGroup.add(radarMesh);

    const ringTier1 = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.44, 32), sandstoneDarkMat);
    ringTier1.position.y = 0.58;
    ringTier1.castShadow = true;
    ringTier1.receiveShadow = true;
    islandGroup.add(ringTier1);

    const ringTier2 = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.25, 0.9, 24), sandstoneWarmMat);
    ringTier2.position.y = 1.2;
    ringTier2.castShadow = true;
    islandGroup.add(ringTier2);

    const monumentFinial = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 1.08, 2.05, 16), bronzeMat);
    monumentFinial.position.y = 2.6;
    monumentFinial.castShadow = true;
    islandGroup.add(monumentFinial);

    const crownGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 18), bronzeMat);
    crownGlobe.position.y = 3.8;
    islandGroup.add(crownGlobe);

    // Dual counter-angled gyroscopic AI telemetry rings around central spire
    const haloRingMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 2.0,
      roughness: 0.18,
      metalness: 0.65,
    });
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.08, 10, 56), haloRingMat);
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.y = 3.35;
    islandGroup.add(haloRing);

    const haloRingInnerMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.7,
      roughness: 0.22,
      metalness: 0.6,
    });
    const haloRingInner = new THREE.Mesh(new THREE.TorusGeometry(1.78, 0.055, 8, 48), haloRingInnerMat);
    haloRingInner.position.y = 3.65;
    islandGroup.add(haloRingInner);

    // Warm architectural bollards ringing the island curb
    const bollardCount = 16;
    const bollardBodyIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.13, 0.72, 8), sandstoneDarkMat, bollardCount);
    const bollardGlowIM = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd580, emissive: 0xffb347, emissiveIntensity: 2.2 }),
      bollardCount
    );
    for (let i = 0; i < bollardCount; i++) {
      const a = (i / bollardCount) * Math.PI * 2;
      _dummy.position.set(Math.cos(a) * (RING_INNER_R - 0.55), 0.72, Math.sin(a) * (RING_INNER_R - 0.55));
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      bollardBodyIM.setMatrixAt(i, _dummy.matrix);
      _dummy.position.y = 1.05;
      _dummy.updateMatrix();
      bollardGlowIM.setMatrixAt(i, _dummy.matrix);
    }
    bollardBodyIM.computeBoundingSphere();
    bollardGlowIM.computeBoundingSphere();
    islandGroup.add(bollardBodyIM, bollardGlowIM);

    const sign1090Tex = makeSignTexture(
      '1090 CHAURAHA',
      'AUTONOMOUS ATMS · LUCKNOW',
      '#0b1324',
      '#eab308',
      '#fef3c7',
      '#34d399'
    );
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 1.36, 0.22),
      [
        bronzeMat,
        bronzeMat,
        bronzeMat,
        bronzeMat,
        new THREE.MeshStandardMaterial({ map: sign1090Tex, emissiveMap: sign1090Tex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.3 }),
        new THREE.MeshStandardMaterial({ map: sign1090Tex, emissiveMap: sign1090Tex, emissive: 0xffffff, emissiveIntensity: 0.75, roughness: 0.3 }),
      ]
    );
    signBoard.position.y = 4.95;
    islandGroup.add(signBoard);

    const islandLight = new THREE.PointLight(0xffcf86, 12, 34, 1.4);
    islandLight.position.set(0, 5.5, 0);
    islandGroup.add(islandLight);

    // 4. NORTHEAST CEREMONIAL CRESCENT PLAZA & GOLDEN ARCHWAY
    const neDir = ARM_DIRS[3];
    const crescentGroup = new THREE.Group();
    crescentGroup.position.set(neDir[0] * 21.5, 0, neDir[1] * 21.5);
    crescentGroup.rotation.y = Math.atan2(neDir[0], neDir[1]);
    scene.add(crescentGroup);

    const cresDisc = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 12.6, 0.2, 40), sandstoneWarmMat);
    cresDisc.position.y = 0.04;
    cresDisc.receiveShadow = true;
    crescentGroup.add(cresDisc);

    const cresInner = new THREE.Mesh(new THREE.CircleGeometry(7.2, 36), asphaltMat);
    cresInner.rotation.x = -Math.PI / 2;
    cresInner.position.y = 0.16;
    cresInner.receiveShadow = true;
    crescentGroup.add(cresInner);

    for (let ring = 0; ring < 3; ring++) {
      const r = 9.0 + ring * 1.45;
      const h = 0.5 + ring * 0.48;
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.42, 6, 36, Math.PI * 1.25),
        ring % 2 === 0 ? sandstoneWarmMat : sandstoneCreamMat
      );
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = Math.PI * 0.375;
      arc.position.y = h;
      arc.castShadow = true;
      crescentGroup.add(arc);
    }

    const gateZ = 6.2;
    const gateGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf0b565,
      emissive: 0xd97b1e,
      emissiveIntensity: 0.58,
      roughness: 0.46,
      metalness: 0.18,
    });
    for (const sx of [-5.8, 5.8]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(3.1, 5.4, 3.0), gateGoldMat);
      pier.position.set(sx, 2.7, gateZ);
      pier.castShadow = true;
      crescentGroup.add(pier);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.6, 3.4), sandstoneCreamMat);
      cap.position.set(sx, 5.7, gateZ);
      crescentGroup.add(cap);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(14.8, 2.0, 2.6), gateGoldMat);
    lintel.position.set(0, 6.2, gateZ);
    lintel.castShadow = true;
    crescentGroup.add(lintel);
    const gateCrown = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 3.0, 1.3, 18), sandstoneCreamMat);
    gateCrown.position.set(0, 7.6, gateZ);
    crescentGroup.add(gateCrown);

    // 5. NORTHWEST QUADRANT: CIRCULAR PLAZA & GOLDEN PAVILION ON OVAL LAWN
    const nwPlaza = new THREE.Mesh(
      new THREE.CircleGeometry(18.5, 56),
      new THREE.MeshStandardMaterial({ map: circularPlazaTex, roughness: 0.85, metalness: 0.04 })
    );
    nwPlaza.rotation.x = -Math.PI / 2;
    nwPlaza.position.set(-39, 0.02, -25);
    nwPlaza.receiveShadow = true;
    scene.add(nwPlaza);

    const nwCurb = new THREE.Mesh(new THREE.TorusGeometry(18.2, 0.48, 8, 56), concreteMat);
    nwCurb.rotation.x = Math.PI / 2;
    nwCurb.position.set(-39, 0.42, -25);
    scene.add(nwCurb);

    const ovalGroup = new THREE.Group();
    ovalGroup.position.set(-22, 0, -10.5);
    ovalGroup.rotation.y = 0.22;
    scene.add(ovalGroup);

    const ovalWall = new THREE.Mesh(new THREE.CylinderGeometry(11.6, 12.1, 0.52, 42), sandstoneCreamMat);
    ovalWall.scale.set(1.08, 1, 0.62);
    ovalWall.position.y = 0.26;
    ovalWall.receiveShadow = true;
    ovalGroup.add(ovalWall);

    const ovalLawn = new THREE.Mesh(new THREE.CylinderGeometry(10.6, 10.6, 0.58, 42), lawnDeepMat);
    ovalLawn.scale.set(1.08, 1, 0.62);
    ovalLawn.position.y = 0.28;
    ovalLawn.receiveShadow = true;
    ovalGroup.add(ovalLawn);

    const pavGroup = new THREE.Group();
    pavGroup.position.set(-24.5, 0, -15.8);
    pavGroup.rotation.y = 0.2;
    const pavBase = new THREE.Mesh(new THREE.BoxGeometry(9.6, 3.6, 6.2), gateGoldMat);
    pavBase.position.y = 1.8;
    pavBase.castShadow = true;
    pavBase.receiveShadow = true;
    pavGroup.add(pavBase);
    const pavRoof = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.55, 6.8), sandstoneCreamMat);
    pavRoof.position.y = 3.85;
    pavGroup.add(pavRoof);
    const pavDome = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.0, 1.4, 14), gateGoldMat);
    pavDome.position.y = 4.65;
    pavGroup.add(pavDome);
    scene.add(pavGroup);

    // 6. NORTHEAST QUADRANT: MANDALA RIVERFRONT PARK
    const neGardenGroup = new THREE.Group();
    neGardenGroup.position.set(22, -0.01, -24);
    neGardenGroup.rotation.y = -riverAngle * 0.6;
    const neGarden = new THREE.Mesh(
      new THREE.PlaneGeometry(54, 34),
      new THREE.MeshStandardMaterial({ map: mandalaTex, roughness: 0.92, metalness: 0.02 })
    );
    neGarden.rotation.x = -Math.PI / 2;
    neGarden.receiveShadow = true;
    neGardenGroup.add(neGarden);
    scene.add(neGardenGroup);

    // 7. SOUTHWEST QUADRANT: PARKING LOT, CANAL & YELLOW-DOMED PAVILION
    const parkLot = new THREE.Mesh(
      new THREE.PlaneGeometry(13.5, 36),
      new THREE.MeshStandardMaterial({ map: parkingTex, roughness: 0.86, metalness: 0.05 })
    );
    parkLot.rotation.x = -Math.PI / 2;
    parkLot.position.set(-15.5, 0.0, 34);
    parkLot.receiveShadow = true;
    scene.add(parkLot);

    const pCarGeo = new THREE.BoxGeometry(1.25, 0.85, 2.4);
    const pCarIM = new THREE.InstancedMesh(
      pCarGeo,
      new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.5 }),
      20
    );
    const pColors = [0xd8dde4, 0x3b4859, 0x992e2e, 0xd4a44a, 0x262d38, 0x627385];
    for (let i = 0; i < 20; i++) {
      const colSide = i < 10 ? -19.2 : -11.8;
      const rowZ = 19 + (i % 10) * 3.1;
      _dummy.position.set(colSide, 0.44, rowZ);
      _dummy.rotation.set(0, Math.PI / 2 + ((i % 3) - 1) * 0.04, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      pCarIM.setMatrixAt(i, _dummy.matrix);
      _color.setHex(pColors[i % pColors.length]);
      pCarIM.setColorAt(i, _color);
    }
    pCarIM.computeBoundingSphere();
    scene.add(pCarIM);

    const kioskColors = [0xf57c3a, 0xe5aa45, 0xe8d9be];
    for (let k = 0; k < 4; k++) {
      const kiosk = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.9, 2.2), sandstoneCreamMat);
      kiosk.position.set(-15.5 + (k % 2) * 3.2 - 1.6, 0.95, 13.5 + Math.floor(k / 2) * 4.5);
      kiosk.castShadow = true;
      scene.add(kiosk);
      const awn = new THREE.Mesh(
        new THREE.BoxGeometry(3.0, 0.3, 2.4),
        new THREE.MeshStandardMaterial({ color: kioskColors[k % kioskColors.length], emissive: kioskColors[k % kioskColors.length], emissiveIntensity: 0.14, roughness: 0.65 })
      );
      awn.position.set(kiosk.position.x, 2.05, kiosk.position.z);
      scene.add(awn);
    }

    const canal = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 52),
      new THREE.MeshStandardMaterial({ color: 0x0c1e28, roughness: 0.2, metalness: 0.35 })
    );
    canal.rotation.x = -Math.PI / 2;
    canal.position.set(-25.8, -0.02, 34);
    scene.add(canal);

    const domeBldg = new THREE.Group();
    domeBldg.position.set(-34.5, 0, 31.5);
    const dbCyl = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 4.1, 3.6, 28), sandstoneCreamMat);
    dbCyl.position.y = 1.8;
    dbCyl.castShadow = true;
    dbCyl.receiveShadow = true;
    domeBldg.add(dbCyl);
    const dbRoof = new THREE.Mesh(new THREE.CylinderGeometry(4.1, 4.2, 0.6, 28), yellowDomeMat);
    dbRoof.position.y = 3.8;
    domeBldg.add(dbRoof);
    const dbCap = new THREE.Mesh(
      new THREE.SphereGeometry(4.0, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.35),
      yellowDomeMat
    );
    dbCap.scale.y = 0.42;
    dbCap.position.y = 3.6;
    domeBldg.add(dbCap);
    scene.add(domeBldg);

    // 8. SOUTHEAST QUADRANT: WALLED COMPOUND, RED-ROOFED PAVILION & MEADOW
    const seMeadow = new THREE.Mesh(
      new THREE.PlaneGeometry(66, 48),
      new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.94, metalness: 0.02 })
    );
    seMeadow.rotation.x = -Math.PI / 2;
    seMeadow.position.set(34, -0.02, 36);
    seMeadow.receiveShadow = true;
    scene.add(seMeadow);

    const compoundGroup = new THREE.Group();
    compoundGroup.position.set(22, 0, 10.5);
    scene.add(compoundGroup);
    const compFloor = new THREE.Mesh(new THREE.BoxGeometry(20, 0.16, 11.5), concreteMat);
    compFloor.position.set(5, 0.05, 0);
    compFloor.receiveShadow = true;
    compoundGroup.add(compFloor);
    const compWallF = new THREE.Mesh(new THREE.BoxGeometry(22, 1.35, 0.55), sandstoneCreamMat);
    compWallF.position.set(5, 0.68, 5.9);
    compoundGroup.add(compWallF);
    const compWallB = new THREE.Mesh(new THREE.BoxGeometry(22, 1.35, 0.55), sandstoneCreamMat);
    compWallB.position.set(5, 0.68, -5.9);
    compoundGroup.add(compWallB);
    const compCurvedEnd = new THREE.Mesh(new THREE.TorusGeometry(5.9, 0.42, 6, 20, Math.PI), sandstoneCreamMat);
    compCurvedEnd.rotation.x = Math.PI / 2;
    compCurvedEnd.rotation.z = Math.PI / 2;
    compCurvedEnd.position.set(-5.8, 0.68, 0);
    compoundGroup.add(compCurvedEnd);

    const redBldg = new THREE.Group();
    redBldg.position.set(42.5, 0, 10.2);
    const rbBody = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.2, 8.2), sandstoneCreamMat);
    rbBody.position.y = 1.6;
    rbBody.castShadow = true;
    redBldg.add(rbBody);
    const rbRoof = new THREE.Mesh(new THREE.ConeGeometry(7.8, 2.2, 4), roofRedMat);
    rbRoof.rotation.y = Math.PI / 4;
    rbRoof.scale.set(1.12, 1, 0.85);
    rbRoof.position.y = 4.25;
    rbRoof.castShadow = true;
    redBldg.add(rbRoof);
    scene.add(redBldg);

    // 9. FAR BANK SKYLINE & GLOWING ORANGE SLANTED LANDMARK TOWER
    const orangeTowerMat = new THREE.MeshStandardMaterial({
      color: 0xe66f30,
      emissive: 0xd9561a,
      emissiveIntensity: 0.72,
      roughness: 0.42,
      metalness: 0.18,
    });
    const orangeTowerGroup = new THREE.Group();
    orangeTowerGroup.position.set(42, 0, -82);
    orangeTowerGroup.rotation.y = -0.22;
    const otMain = new THREE.Mesh(new THREE.BoxGeometry(16, 19, 10), orangeTowerMat);
    otMain.position.y = 9.5;
    otMain.castShadow = true;
    orangeTowerGroup.add(otMain);
    const otWing = new THREE.Mesh(new THREE.BoxGeometry(16.2, 8.5, 6.2), orangeTowerMat);
    otWing.position.set(0, 18.2, -1.8);
    otWing.rotation.x = -0.34;
    orangeTowerGroup.add(otWing);
    scene.add(orangeTowerGroup);

    const bldgMats: THREE.MeshStandardMaterial[] = [];
    const baseCols = ['#39465c', '#2d3748', '#425066', '#283140'];
    const winCols = ['#ffd58a', '#ffe3a8', '#7dd3fc', '#ffc973'];
    for (let p = 0; p < 4; p++) {
      const fTex = makeBuildingFacadeTex(baseCols[p], winCols[p], 500 + p * 77, maxAniso);
      bldgMats.push(
        new THREE.MeshStandardMaterial({
          map: fTex,
          emissiveMap: fTex,
          emissive: new THREE.Color(winCols[p]),
          emissiveIntensity: 0.58,
          roughness: 0.62,
          metalness: 0.18,
        })
      );
    }
    const rndCity = makeRng(81090);
    const cityBoxes: Array<[number, number, number, number, number]> = [
      [18, -74, 8, 12, 7],
      [27, -70, 7, 10, 6],
      [8, -78, 9, 14, 7],
      [-2, -84, 8, 11, 6],
      [-14, -78, 10, 9, 7],
      [-26, -74, 8, 10, 6],
      [-42, -82, 12, 8, 8],
      [34, -68, 6, 13, 6],
      [56, -76, 10, 11, 8],
      [66, -82, 11, 9, 7],
      [2, -98, 11, 13, 8],
      [16, -96, 9, 11, 7],
      [28, -94, 8, 10, 7],
      [-20, -96, 10, 10, 8],
      [-34, -92, 9, 9, 7],
    ];
    cityBoxes.forEach(([bx, bz, bw, bh, bd], idx) => {
      const bm = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bldgMats[idx % bldgMats.length]);
      bm.position.set(bx, bh / 2, bz);
      bm.rotation.y = (rndCity() - 0.5) * 0.45;
      bm.receiveShadow = true;
      scene.add(bm);
    });

    const lowBlockGeo = new THREE.BoxGeometry(4.2, 3.8, 4.2);
    const lowBlocks = new THREE.InstancedMesh(
      lowBlockGeo,
      new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0.1 }),
      85
    );
    const blockTints = [0x334155, 0x293548, 0x3b495e, 0x263142, 0x475569];
    for (let i = 0; i < 85; i++) {
      const bx = -95 + rndCity() * 195;
      const bz = riverCenterZ(bx) - RIVER_HALF_W - 10 - rndCity() * 72;
      const scX = 0.7 + rndCity() * 1.4;
      const scY = 0.55 + rndCity() * 1.65;
      const scZ = 0.7 + rndCity() * 1.2;
      _dummy.position.set(bx, (3.8 * scY) / 2, bz);
      _dummy.rotation.set(0, rndCity() * 0.8, 0);
      _dummy.scale.set(scX, scY, scZ);
      _dummy.updateMatrix();
      lowBlocks.setMatrixAt(i, _dummy.matrix);
      _color.setHex(blockTints[i % blockTints.length]);
      lowBlocks.setColorAt(i, _color);
    }
    lowBlocks.computeBoundingSphere();
    scene.add(lowBlocks);

    // 10. LAYERED ORGANIC TREES (multi-puff canopies replacing crude dodecahedrons)
    const rndTrees = makeRng(42090);
    const treeCoords: Array<[number, number, number, boolean]> = [];
    for (let i = 0; i < 165; i++) {
      const tx = -82 + rndTrees() * 164;
      const tz = -96 + rndTrees() * 164;
      if (Math.abs(tz - riverCenterZ(tx)) < RIVER_HALF_W + 4.0) continue;
      if (Math.hypot(tx, tz) < RING_OUTER_R + 4.8) continue;
      let onRoad = false;
      for (let a = 0; a < ARMS.length; a++) {
        const [dx, dz] = ARM_DIRS[a];
        const proj = tx * dx + tz * dz;
        const perp = Math.abs(-tx * dz + tz * dx);
        if (proj > 0 && proj < ARMS[a].length && perp < ARMS[a].halfWidth + 3.8) {
          onRoad = true;
          break;
        }
      }
      if (onRoad) continue;
      if (tx > -23 && tx < -7 && tz > 16 && tz < 52) continue;
      if (Math.hypot(tx + 39, tz + 25) < 16.5) continue;
      if (Math.hypot(tx + 24.5, tz + 15.8) < 8.5) continue;
      if (tx > 14 && tx < 49 && tz > 3 && tz < 18) continue;
      if (Math.hypot(tx - 42, tz + 82) < 16) continue;
      if (Math.hypot(tx + 34.5, tz - 31.5) < 6.8) continue;

      const isAutumn = tx > 0 && tz < -10 && tz > -38 && rndTrees() > 0.48;
      treeCoords.push([tx, tz, 0.72 + rndTrees() * 0.62, isAutumn]);
    }
    const trunkIM = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.14, 0.24, 2.0, 6),
      new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.94 }),
      treeCoords.length
    );
    const crownBaseIM = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1.32, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0.02 }),
      treeCoords.length
    );
    const crownTopIM = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.92, 1),
      new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0.02 }),
      treeCoords.length
    );
    const greenTints = [0x1c3d2d, 0x244a34, 0x183326, 0x2d543a];
    const amberTints = [0x8c4e26, 0xa8602c, 0x733f20];
    treeCoords.forEach(([tx, tz, sc, isAut], idx) => {
      _dummy.position.set(tx, 1.0 * sc, tz);
      _dummy.rotation.set(0, idx * 0.7, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      trunkIM.setMatrixAt(idx, _dummy.matrix);

      _dummy.position.set(tx, 2.3 * sc, tz);
      _dummy.scale.set(sc * 1.15, sc * 0.76, sc * 1.08);
      _dummy.updateMatrix();
      crownBaseIM.setMatrixAt(idx, _dummy.matrix);

      _dummy.position.set(tx + 0.22 * sc, 3.0 * sc, tz - 0.14 * sc);
      _dummy.scale.set(sc * 0.9, sc * 0.78, sc * 0.9);
      _dummy.updateMatrix();
      crownTopIM.setMatrixAt(idx, _dummy.matrix);

      _color.setHex(isAut ? amberTints[idx % amberTints.length] : greenTints[idx % greenTints.length]);
      crownBaseIM.setColorAt(idx, _color);
      _color.offsetHSL(0, 0.03, 0.05);
      crownTopIM.setColorAt(idx, _color);
    });
    trunkIM.computeBoundingSphere();
    crownBaseIM.computeBoundingSphere();
    crownTopIM.computeBoundingSphere();
    scene.add(trunkIM, crownBaseIM, crownTopIM);

    // 11. 5 SMART ATMS OVERHEAD GANTRIES + OPTICAL FIBER DATA ARCS TO HUB
    const coneMats: THREE.MeshBasicMaterial[] = [];
    const mastBeaconMats: THREE.MeshStandardMaterial[] = [];
    const dataArcMats: THREE.MeshBasicMaterial[] = [];
    const dataCurves: THREE.QuadraticBezierCurve3[] = [];
    const dataPackets: THREE.Mesh[] = [];
    const signalLensSets: Array<{ r: THREE.MeshStandardMaterial; a: THREE.MeshStandardMaterial; g: THREE.MeshStandardMaterial }> = [];

    const vmsCanvas = document.createElement('canvas');
    vmsCanvas.width = 512;
    vmsCanvas.height = 128;
    const vmsCtx = vmsCanvas.getContext('2d')!;
    paintVmsCanvas(vmsCtx, 512, 128, 'PRAHARIX ATMS ACTIVE', 'ADAPTIVE 5-ARM SIGNAL ON', '#10b981');
    const vmsTex = new THREE.CanvasTexture(vmsCanvas);
    vmsTex.colorSpace = THREE.SRGBColorSpace;
    vmsTex.anisotropy = maxAniso;

    const hubOrigin = new THREE.Vector3(0, 3.85, 0);
    const packetGeo = new THREE.SphereGeometry(0.24, 10, 10);

    for (let arm = 0; arm < ARMS.length; arm++) {
      const def = ARMS[arm];
      const [dx, dz] = ARM_DIRS[arm];
      const gantry = new THREE.Group();
      gantry.rotation.y = Math.atan2(dx, dz);
      scene.add(gantry);

      const mastX = def.halfWidth + 0.85;
      const mastZ = STOP_DIST + 1.1;
      const footing = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.5, 0.95), sandstoneCreamMat);
      footing.position.set(mastX, 0.25, mastZ);
      gantry.add(footing);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 6.4, 10), steelMat);
      mast.position.set(mastX, 3.4, mastZ);
      mast.castShadow = true;
      gantry.add(mast);

      // Aerial-readable glowing phase ring mounted at the top of each gantry mast
      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: 0x10b981,
        emissiveIntensity: 2.2,
        roughness: 0.2,
      });
      mastBeaconMats.push(beaconMat);
      const mastBeacon = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.11, 8, 20), beaconMat);
      mastBeacon.rotation.x = Math.PI / 2;
      mastBeacon.position.set(mastX, 6.6, mastZ);
      gantry.add(mastBeacon);

      const reach = def.halfWidth + 0.7;
      const armBeam = new THREE.Mesh(new THREE.BoxGeometry(reach, 0.22, 0.26), steelMat);
      armBeam.position.set(mastX - reach / 2, 6.2, mastZ);
      armBeam.castShadow = true;
      gantry.add(armBeam);

      // PTZ dome + ANPR camera
      const camHousing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.48), darkHousingMat);
      camHousing.position.set(mastX - reach * 0.42, 5.9, mastZ - 0.22);
      gantry.add(camHousing);
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.12, metalness: 0.88 })
      );
      dome.position.set(mastX - reach * 0.65, 5.88, mastZ - 0.18);
      gantry.add(dome);

      // Traffic signal head
      const sigBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.32, 0.38), darkHousingMat);
      sigBox.position.set(mastX - reach + 0.35, 6.0, mastZ);
      gantry.add(sigBox);

      const mkLens = (col: number) =>
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.15,
          roughness: 0.18,
          metalness: 0.1,
        });
      const rMat = mkLens(0xef4444);
      const aMat = mkLens(0xf59e0b);
      const gMat = mkLens(0x10b981);
      signalLensSets.push({ r: rMat, a: aMat, g: gMat });

      const lensGeo = new THREE.CircleGeometry(0.16, 14);
      for (const [ly, lmat] of [
        [6.36, rMat],
        [6.0, aMat],
        [5.64, gMat],
      ] as Array<[number, THREE.MeshStandardMaterial]>) {
        const lFront = new THREE.Mesh(lensGeo, lmat);
        lFront.position.set(mastX - reach + 0.35, ly, mastZ + 0.2);
        gantry.add(lFront);
      }

      // Translucent AI vision scan cone
      const cMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      coneMats.push(cMat);
      const scanCone = new THREE.Mesh(new THREE.ConeGeometry(3.1, 7.6, 18, 1, true), cMat);
      scanCone.position.set(mastX - reach * 0.52, 2.75, mastZ + 2.6);
      scanCone.rotation.x = -0.68;
      gantry.add(scanCone);

      // Curved optical telemetry arc connecting gantry top in world space to central 1090 AI hub
      const rx = -dz;
      const rz = dx;
      const worldMast = new THREE.Vector3(
        dx * mastZ + rx * mastX,
        6.6,
        dz * mastZ + rz * mastX
      );
      const midPt = worldMast.clone().lerp(hubOrigin, 0.5);
      midPt.y = 9.4;
      const curve = new THREE.QuadraticBezierCurve3(worldMast, midPt, hubOrigin.clone());
      dataCurves.push(curve);

      const arcMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      dataArcMats.push(arcMat);
      const arcMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.065, 6, false), arcMat);
      scene.add(arcMesh);

      const pkt = new THREE.Mesh(
        packetGeo,
        new THREE.MeshBasicMaterial({ color: 0x6ee7b7, blending: THREE.AdditiveBlending })
      );
      scene.add(pkt);
      dataPackets.push(pkt);

      // Overhead VMS LED span on primary Kalidas Marg (South) avenue
      if (arm === 0) {
        const oppMast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 6.4, 10), steelMat);
        oppMast.position.set(-mastX, 3.4, mastZ);
        gantry.add(oppMast);

        const fullSpan = new THREE.Mesh(
          new THREE.BoxGeometry(mastX * 2 + 0.5, 0.4, 0.3),
          new THREE.MeshStandardMaterial({ color: 0x0f5132, roughness: 0.4, metalness: 0.45 })
        );
        fullSpan.position.set(0, 6.3, mastZ);
        gantry.add(fullSpan);

        const vmsPanel = new THREE.Mesh(
          new THREE.BoxGeometry(5.1, 1.24, 0.26),
          [
            darkHousingMat,
            darkHousingMat,
            darkHousingMat,
            darkHousingMat,
            new THREE.MeshBasicMaterial({ map: vmsTex }),
            darkHousingMat,
          ]
        );
        vmsPanel.position.set(0, 7.22, mastZ);
        gantry.add(vmsPanel);
      }
    }

    // Warm Riverfront & Roundabout Streetlights
    const lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xffe4a8,
      emissive: 0xffb852,
      emissiveIntensity: 2.6,
      roughness: 0.18,
    });
    const lampCoords: Array<[number, number]> = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      lampCoords.push([Math.cos(a) * (RING_OUTER_R + 1.2), Math.sin(a) * (RING_OUTER_R + 1.2)]);
    }
    for (let lx = -78; lx <= 78; lx += 13) {
      lampCoords.push([lx, riverCenterZ(lx) - RIVER_HALF_W - 2.6]);
    }
    const poleIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.13, 5.2, 6), steelMat, lampCoords.length);
    const bulbIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.28, 10, 10), lampBulbMat, lampCoords.length);
    lampCoords.forEach(([lx, lz], i) => {
      _dummy.position.set(lx, 2.6, lz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      poleIM.setMatrixAt(i, _dummy.matrix);
      _dummy.position.set(lx, 5.3, lz);
      _dummy.updateMatrix();
      bulbIM.setMatrixAt(i, _dummy.matrix);
    });
    poleIM.computeBoundingSphere();
    bulbIM.computeBoundingSphere();
    scene.add(poleIM, bulbIM);

    // 12. 26 DIVERSE LUCKNOW TRAFFIC ACTORS (True Indian LHD Clockwise Flow)
    const contactShadowTex = makeContactShadowTex();
    const vehicleMats = {
      tire: new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.9, metalness: 0.06 }),
      rim: new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.35, metalness: 0.8 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x1a2d45, roughness: 0.12, metalness: 0.86 }),
      headlight: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff5d6, emissiveIntensity: 2.8 }),
      taillight: new THREE.MeshStandardMaterial({ color: 0xff3b30, emissive: 0xff2d20, emissiveIntensity: 2.5 }),
      headCone: new THREE.MeshBasicMaterial({
        color: 0xffebc2,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      tailTrail: new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    };

    const actors: VehicleActor[] = [];
    const carPaints = [0xe2e8f0, 0xdc2626, 0x3b82f6, 0xf8fafc, 0x94a3b8, 0xf59e0b, 0x10b981];
    const kinds: VehicleKind[] = [
      'car', 'auto', 'bike', 'car', 'car', 'bus', 'auto', 'bike',
      'car', 'auto', 'bike', 'car', 'car', 'auto', 'bike', 'car',
      'bus', 'auto', 'car', 'bike', 'car', 'auto', 'car', 'bike',
      'car', 'auto',
    ];
    const actorShadowGeo = new THREE.PlaneGeometry(2.2, 3.3);
    actorShadowGeo.rotateX(-Math.PI / 2);
    const actorShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    });

    const rndTraffic = makeRng(10908);
    for (let i = 0; i < kinds.length; i++) {
      const kind = kinds[i];
      const paint =
        kind === 'bus' ? 0xf8fafc : kind === 'auto' ? 0x0f7b3e : carPaints[i % carPaints.length];
      const { group, length } = buildVehicleMesh(kind, paint, vehicleMats);
      const shadowPlane = new THREE.Mesh(actorShadowGeo, actorShadowMat);
      shadowPlane.position.y = 0.03;
      shadowPlane.scale.set(kind === 'bus' ? 1.05 : kind === 'bike' ? 0.48 : 0.76, 1, length / 3.0);
      group.add(shadowPlane);
      scene.add(group);

      const arm = i % 6 === 0 ? 0 : i % ARMS.length;
      const onRingInit = i % 3 === 0;
      const exitArm = (arm + 1 + Math.floor(rndTraffic() * (ARMS.length - 1))) % ARMS.length;

      actors.push({
        mesh: group,
        kind,
        length,
        state: onRingInit ? 'ring' : 'approach',
        arm,
        laneR: LANE_RADII[i % LANE_RADII.length],
        dist: 20 + ((i * 6.8) % 36),
        angle: ARMS[arm].angle + 0.16 + i * 0.28,
        exitAngle: ARMS[exitArm].angle - 0.16,
        exitArm,
        speed: kind === 'bus' ? 5.2 : kind === 'auto' ? 6.0 : kind === 'bike' ? 7.6 : 7.0,
        maxSpeed: kind === 'bus' ? 5.6 : kind === 'auto' ? 6.5 : kind === 'bike' ? 8.2 : 7.6,
        stoppedTime: 0,
      });
    }

    // Connected Emergency Ambulance (hero composite vehicle with expanding green-wave ring!)
    const ambGroup = new THREE.Group();
    ambGroup.visible = false;
    const ambWhiteMat = new THREE.MeshPhysicalMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.12, clearcoat: 0.7 });
    const ambRedMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.35, roughness: 0.32, metalness: 0.15 });
    const ambBlueStrobe = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x2563eb, emissiveIntensity: 4.0 });
    const ambRedStrobe = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 4.0 });

    const ambBody = new THREE.Mesh(new THREE.BoxGeometry(1.82, 1.7, 4.5), ambWhiteMat);
    ambBody.position.y = 1.1;
    ambBody.castShadow = true;
    ambGroup.add(ambBody);
    const ambCab = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.74, 1.24), vehicleMats.glass);
    ambCab.position.set(0, 1.28, 1.56);
    ambGroup.add(ambCab);
    const ambStripe = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.24, 4.54), ambRedMat);
    ambStripe.position.y = 0.78;
    ambGroup.add(ambStripe);
    const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.08, 0.3), ambRedMat);
    crossA.position.set(0, 1.98, -0.4);
    ambGroup.add(crossA);
    const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.98), ambRedMat);
    crossB.position.set(0, 1.98, -0.4);
    ambGroup.add(crossB);
    const barRed = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.32), ambRedStrobe);
    barRed.position.set(-0.36, 2.08, 1.22);
    ambGroup.add(barRed);
    const barBlue = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.32), ambBlueStrobe);
    barBlue.position.set(0.36, 2.08, 1.22);
    ambGroup.add(barBlue);

    const ambWheelGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.23, 12);
    ambWheelGeo.rotateZ(Math.PI / 2);
    for (const [wx, wz] of [
      [-0.88, 1.36],
      [0.88, 1.36],
      [-0.88, -1.36],
      [0.88, -1.36],
    ]) {
      const aw = new THREE.Mesh(ambWheelGeo, vehicleMats.tire);
      aw.position.set(wx, 0.31, wz);
      ambGroup.add(aw);
    }

    const ambHaloMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ambHalo = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.95, 32), ambHaloMat);
    ambHalo.rotation.x = -Math.PI / 2;
    ambHalo.position.y = 0.08;
    ambGroup.add(ambHalo);

    const ambWaveMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ambWave = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.05, 32), ambWaveMat);
    ambWave.rotation.x = -Math.PI / 2;
    ambWave.position.y = 0.09;
    ambGroup.add(ambWave);

    const ambShadow = new THREE.Mesh(actorShadowGeo, actorShadowMat);
    ambShadow.position.y = 0.03;
    ambShadow.scale.set(0.98, 1, 1.38);
    ambGroup.add(ambShadow);
    scene.add(ambGroup);

    let ambNextArm = 0;
    const ambState: {
      active: boolean;
      phase: 'approach' | 'ring' | 'exit';
      arm: number;
      exitArm: number;
      dist: number;
      angle: number;
      exitAngle: number;
      speed: number;
      vmsOverride: boolean;
    } = {
      active: false,
      phase: 'approach',
      arm: 0,
      exitArm: 2,
      dist: 60,
      angle: 0,
      exitAngle: 0,
      speed: 11.4,
      vmsOverride: false,
    };

    const setVmsPriority = (armName: string | null) => {
      if (armName) {
        paintVmsCanvas(vmsCtx, 512, 128, 'AMBULANCE PRIORITY', `GREEN WAVE · ${armName.toUpperCase()}`, '#10b981');
        vmsTex.needsUpdate = true;
        haloRingMat.color.setHex(0x10b981);
        haloRingMat.emissive.setHex(0x10b981);
        haloRingMat.emissiveIntensity = 3.0;
        ambState.vmsOverride = true;
      } else if (ambState.vmsOverride) {
        ambState.vmsOverride = false;
        paintVmsCanvas(vmsCtx, 512, 128, 'PRAHARIX ATMS ACTIVE', 'ADAPTIVE 5-ARM SIGNAL ON', '#10b981');
        vmsTex.needsUpdate = true;
        haloRingMat.color.setHex(0x22d3ee);
        haloRingMat.emissive.setHex(0x06b6d4);
        haloRingMat.emissiveIntensity = 2.0;
      }
    };

    dispatchAmbulanceRef.current = (armIdx?: number) => {
      const chosen = typeof armIdx === 'number' && armIdx >= 0 && armIdx < ARMS.length ? armIdx : ambNextArm;
      ambNextArm = (chosen + 1) % ARMS.length;
      ambState.active = true;
      ambState.phase = 'approach';
      ambState.arm = chosen;
      ambState.exitArm = (chosen + 2) % ARMS.length;
      ambState.dist = Math.min(ARMS[chosen].length - 6, 56);
      ambState.exitAngle = ARMS[ambState.exitArm].angle - 0.16;
      ambState.speed = 11.6;
      ambGroup.visible = true;
      setAmbulanceActive(true);
      setVmsPriority(ARMS[chosen].name);
      if (pausedRef.current) setPaused(false);
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;
    let phaseArm = 0;
    let phaseTimer = 0;
    let elapsedSim = 0;
    let telemetryAcc = 0;
    let throughputCounter = 0;
    const PHASE_DUR = 5.8;
    const armSignals: SignalState[] = ['green', 'red', 'red', 'red', 'red'];

    const setArmSignalVisuals = (priorityArm: number | null) => {
      for (let a = 0; a < ARMS.length; a++) {
        const st = priorityArm !== null ? (a === priorityArm ? 'green' : 'red') : armSignals[a];
        const lens = signalLensSets[a];
        const strip = stopStripMats[a];
        const beacon = mastBeaconMats[a];
        const arcMat = dataArcMats[a];
        const flowMat = flowRibbonMats[a];

        lens.r.emissiveIntensity = st === 'red' ? 2.8 : 0.08;
        lens.a.emissiveIntensity = st === 'amber' ? 2.8 : 0.08;
        lens.g.emissiveIntensity = st === 'green' ? 3.2 : 0.08;

        const hex = st === 'green' ? 0x10b981 : st === 'amber' ? 0xf59e0b : 0xef4444;
        strip.color.setHex(hex);
        strip.emissive.setHex(hex);
        strip.emissiveIntensity = priorityArm === a ? 3.2 : st === 'green' ? 2.2 : 1.15;

        beacon.color.setHex(hex);
        beacon.emissive.setHex(hex);
        beacon.emissiveIntensity = priorityArm === a ? 3.4 : st === 'green' ? 2.4 : 1.1;

        coneMats[a].color.setHex(hex);
        coneMats[a].opacity = priorityArm === a ? 0.28 : st === 'green' ? 0.16 : 0.06;

        arcMat.color.setHex(priorityArm === a ? 0x34d399 : st === 'green' ? 0x22d3ee : 0x475569);
        arcMat.opacity = priorityArm === a ? 0.85 : st === 'green' ? 0.56 : 0.18;

        // Animated green-wave lane chevrons glide only on open green arms
        flowMat.color.setHex(priorityArm === a ? 0x34d399 : 0x10b981);
        flowMat.opacity = st === 'green' ? (priorityArm === a ? 0.82 : 0.42) : 0.0;
      }
    };

    const normalizeDeltaAngle = (from: number, to: number) => {
      let d = to - from;
      while (d < 0) d += Math.PI * 2;
      while (d >= Math.PI * 2) d -= Math.PI * 2;
      return d;
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.05);

      if (targetCamPosRef.current && targetLookRef.current) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamPosRef.current.x, 5.0, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamPosRef.current.y, 5.0, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, targetCamPosRef.current.z, 5.0, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, targetLookRef.current.x, 5.0, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, targetLookRef.current.y, 5.0, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, targetLookRef.current.z, 5.0, dt);
        if (camera.position.distanceTo(targetCamPosRef.current) < 0.08) {
          targetCamPosRef.current = null;
          targetLookRef.current = null;
        }
      }
      controls.update();

      if (!pausedRef.current) {
        elapsedSim += dt;
        phaseTimer += dt;

        // Animate Gomti River shimmer, radar sweep, gyroscopic AI rings, and lane chevron flow
        waterTex.offset.x = (elapsedSim * 0.022) % 1;
        radarMesh.rotation.z = -elapsedSim * 0.9;
        haloRing.rotation.z = elapsedSim * 0.6;
        haloRingInner.rotation.y = elapsedSim * 1.1;
        haloRingInner.rotation.x = Math.sin(elapsedSim * 0.7) * 0.35;

        for (let a = 0; a < flowTextures.length; a++) {
          flowTextures[a].offset.y = -(elapsedSim * 1.35) % 1;
        }

        // Compute queue depth per arm for real adaptive demand-driven switching
        const queues = [0, 0, 0, 0, 0];
        for (const v of actors) {
          if (v.state === 'approach' && v.dist < STOP_DIST + 18) queues[v.arm]++;
        }

        const priorityArm = ambState.active && ambState.phase === 'approach' ? ambState.arm : null;
        if (priorityArm !== null) {
          for (let a = 0; a < ARMS.length; a++) {
            armSignals[a] = a === priorityArm ? 'green' : 'red';
          }
          setVmsPriority(ARMS[priorityArm].name);
        } else {
          setVmsPriority(null);
          if (phaseTimer > PHASE_DUR || (phaseTimer > 2.6 && queues[phaseArm] === 0)) {
            let bestArm = (phaseArm + 1) % ARMS.length;
            let bestQ = -1;
            for (let offset = 1; offset <= ARMS.length; offset++) {
              const cand = (phaseArm + offset) % ARMS.length;
              if (queues[cand] > bestQ) {
                bestQ = queues[cand];
                bestArm = cand;
              }
            }
            phaseArm = bestArm;
            phaseTimer = 0;
          }
          for (let a = 0; a < ARMS.length; a++) {
            armSignals[a] = a === phaseArm ? (phaseTimer > PHASE_DUR - 1.1 ? 'amber' : 'green') : 'red';
          }
        }

        setArmSignalVisuals(priorityArm);

        // Animate telemetry light packets traveling along the optical arcs into the AI hub
        for (let a = 0; a < dataCurves.length; a++) {
          const isOpen = priorityArm === a || armSignals[a] === 'green';
          const speedP = isOpen ? 0.85 : 0.3;
          const t = (elapsedSim * speedP + a * 0.21) % 1;
          dataCurves[a].getPoint(t, _vecA);
          dataPackets[a].position.copy(_vecA);
          dataPackets[a].scale.setScalar(priorityArm === a ? 1.65 : isOpen ? 1.15 : 0.65);
          (dataPackets[a].material as THREE.MeshBasicMaterial).color.setHex(
            priorityArm === a ? 0x6ee7b7 : isOpen ? 0x38bdf8 : 0x64748b
          );
        }

        // Connected Emergency Ambulance movement & green-wave pulse ring
        if (ambState.active) {
          const strobeFlip = Math.floor(elapsedSim * 9) % 2 === 0;
          ambRedStrobe.emissiveIntensity = strobeFlip ? 4.4 : 0.4;
          ambBlueStrobe.emissiveIntensity = strobeFlip ? 0.4 : 4.4;
          const waveP = (elapsedSim * 1.4) % 1;
          ambWave.scale.setScalar(1 + waveP * 1.65);
          ambWaveMat.opacity = (1 - waveP) * 0.65;

          const ambDef = ARMS[ambState.arm];
          const ambRoadY = ambDef.isBridge ? 0.12 : 0.0;
          if (ambState.phase === 'approach') {
            const [dx, dz] = ARM_DIRS[ambState.arm];
            const rx = -dz;
            const rz = dx;
            ambState.dist -= ambState.speed * dt;
            const px = dx * ambState.dist + rx * (ambDef.halfWidth * 0.48);
            const pz = dz * ambState.dist + rz * (ambDef.halfWidth * 0.48);
            ambGroup.position.set(px, ambRoadY, pz);
            ambGroup.rotation.y = Math.atan2(-dx, -dz);
            if (ambState.dist <= MERGE_DIST) {
              ambState.phase = 'ring';
              ambState.angle = Math.atan2(pz, px);
            }
          } else if (ambState.phase === 'ring') {
            ambState.angle += (10.0 / LANE_RADII[0]) * dt;
            ambGroup.position.set(Math.cos(ambState.angle) * LANE_RADII[0], 0, Math.sin(ambState.angle) * LANE_RADII[0]);
            ambGroup.rotation.y = Math.atan2(-Math.sin(ambState.angle), Math.cos(ambState.angle));
            if (normalizeDeltaAngle(ambState.angle, ambState.exitAngle) < 0.16) {
              ambState.phase = 'exit';
              ambState.arm = ambState.exitArm;
              ambState.dist = MERGE_DIST;
            }
          } else {
            const [dx, dz] = ARM_DIRS[ambState.arm];
            const rx = -dz;
            const rz = dx;
            ambState.dist += ambState.speed * dt;
            ambGroup.position.set(dx * ambState.dist + rx * (-ambDef.halfWidth * 0.48), ambRoadY, dz * ambState.dist + rz * (-ambDef.halfWidth * 0.48));
            ambGroup.rotation.y = Math.atan2(dx, dz);
            if (ambState.dist > ambDef.length) {
              ambState.active = false;
              ambGroup.visible = false;
              setAmbulanceActive(false);
              setVmsPriority(null);
            }
          }
        }

        // Update all 26 traffic actors (smooth adaptive LHD Indian flow)
        for (let i = 0; i < actors.length; i++) {
          const v = actors[i];
          const def = ARMS[v.arm];
          const roadY = def.isBridge ? 0.12 : 0.0;
          let targetSpeed = v.maxSpeed;

          if (v.state === 'approach') {
            const [dx, dz] = ARM_DIRS[v.arm];
            const rx = -dz;
            const rz = dx;
            const laneOffset = def.halfWidth * 0.48;

            const st = armSignals[v.arm];
            if (st !== 'green' && v.dist > STOP_DIST - 0.5 && v.dist < STOP_DIST + 4.0) {
              targetSpeed = 0;
            }

            for (let j = 0; j < actors.length; j++) {
              if (i === j) continue;
              const o = actors[j];
              if (o.state === 'approach' && o.arm === v.arm && o.dist < v.dist) {
                const gap = v.dist - o.dist - (v.length + o.length) * 0.5;
                if (gap < 1.8) targetSpeed = 0;
                else if (gap < 4.5) targetSpeed = Math.min(targetSpeed, o.speed * 0.85);
              }
            }

            v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, 6.0, dt);
            if (v.speed < 0.25) v.stoppedTime += dt;
            else v.stoppedTime = Math.max(0, v.stoppedTime - dt * 0.5);

            v.dist -= v.speed * dt;
            const px = dx * v.dist + rx * laneOffset;
            const pz = dz * v.dist + rz * laneOffset;
            v.mesh.position.set(px, roadY, pz);
            v.mesh.rotation.y = Math.atan2(-dx, -dz);

            if (v.dist <= MERGE_DIST) {
              v.state = 'ring';
              v.angle = Math.atan2(pz, px);
              v.exitArm = (v.arm + 1 + ((i + Math.floor(elapsedSim)) % (ARMS.length - 1))) % ARMS.length;
              v.exitAngle = ARMS[v.exitArm].angle - 0.16;
              throughputCounter++;
            }
          } else if (v.state === 'ring') {
            for (let j = 0; j < actors.length; j++) {
              if (i === j) continue;
              const o = actors[j];
              if (o.state === 'ring' && Math.abs(o.laneR - v.laneR) < 1.6) {
                const dA = normalizeDeltaAngle(v.angle, o.angle);
                if (dA > 0 && dA < 0.45) targetSpeed = Math.min(targetSpeed, o.speed * 0.6);
              }
            }
            v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, 5.0, dt);
            v.angle += (v.speed / v.laneR) * dt;

            const px = Math.cos(v.angle) * v.laneR;
            const pz = Math.sin(v.angle) * v.laneR;
            v.mesh.position.set(px, 0, pz);
            v.mesh.rotation.y = Math.atan2(-Math.sin(v.angle), Math.cos(v.angle));

            if (normalizeDeltaAngle(v.angle, v.exitAngle) < 0.14) {
              v.state = 'exit';
              v.arm = v.exitArm;
              v.dist = MERGE_DIST;
            }
          } else {
            const [dx, dz] = ARM_DIRS[v.arm];
            const rx = -dz;
            const rz = dx;
            const laneOffset = -def.halfWidth * 0.48;
            v.speed = THREE.MathUtils.damp(v.speed, targetSpeed, 4.5, dt);
            v.dist += v.speed * dt;
            v.mesh.position.set(dx * v.dist + rx * laneOffset, roadY, dz * v.dist + rz * laneOffset);
            v.mesh.rotation.y = Math.atan2(dx, dz);

            if (v.dist > def.length) {
              v.state = 'approach';
              v.arm = (v.arm + 1 + (i % 2)) % ARMS.length;
              v.dist = ARMS[v.arm].length - 2;
              v.stoppedTime = 0;
            }
          }
        }

        // Send live telemetry updates to both local HUD and parent page
        telemetryAcc += dt;
        if (telemetryAcc >= 0.55) {
          telemetryAcc = 0;
          let waitSum = 0;
          let totalQ = 0;
          for (const v of actors) {
            waitSum += v.stoppedTime;
            if (v.state === 'approach' && v.dist < STOP_DIST + 14 && v.speed < 0.8) totalQ++;
          }
          const avgW = actors.length ? waitSum / actors.length : 0;
          const activeIdx = priorityArm !== null ? priorityArm : phaseArm;
          const nextTelemetry: Telemetry = {
            throughput: Math.max(24, Math.round(30 + throughputCounter * 0.35)),
            avgWaitSec: Number(Math.max(1.2, avgW + 1.8).toFixed(1)),
            efficiencyPct: Math.max(82, Math.min(98, Math.round(92 + (4 - totalQ) * 1.4))),
            activeArm: ARMS[activeIdx].name,
            activeArmIndex: activeIdx,
            queueTotal: totalQ,
            phaseSecLeft: priorityArm !== null ? 0 : Math.max(1, Math.ceil(PHASE_DUR - phaseTimer)),
            ambulancePriorityArm: priorityArm !== null ? ARMS[priorityArm].name : null,
          };
          setTelemetry(nextTelemetry);
          if (window.parent && window.parent !== window) {
            try {
              window.parent.postMessage(
                { type: 'brillianex-atms3d-telemetry', telemetry: nextTelemetry },
                window.location.origin
              );
            } catch {
              // ignore cross-origin restrictions
            }
          }
        }
      }

      // Suppress unused warning on helper _vecB while keeping module-scope allocation
      _vecB.set(0, 0, 0);

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };
    frameId = requestAnimationFrame(tick);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      asphaltMaps.map.dispose();
      asphaltMaps.roughnessMap.dispose();
      islandTex.dispose();
      circularPlazaTex.dispose();
      mandalaTex.dispose();
      parkingTex.dispose();
      meadowTex.dispose();
      waterTex.dispose();
      chevronTex.dispose();
      flowTextures.forEach((ft) => ft.dispose());
      radarTex.dispose();
      skyTex.dispose();
      vmsTex.dispose();
      sign1090Tex.dispose();
      contactShadowTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') setHudOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#0d172a] text-slate-100 select-none">
      {/* Dedicated WebGL canvas container */}
      <div ref={mountRef} className="h-full w-full" />

      {webglLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0d172a]/95 text-center px-6">
          <div>
            <p className="text-sm font-semibold text-slate-100">3D viewport paused</p>
            <p className="mt-1 text-xs text-slate-400">Graphics context lost. Reload the frame to restore the junction.</p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Autonomous Signal Badge (zero backdrop-blur, zero pulsating dots) */}
      <div className="pointer-events-none absolute top-4 left-4 z-10 w-[268px] rounded-xl border border-slate-700/75 bg-[#091224]/92 px-3.5 py-2.5 shadow-xl">
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="font-semibold text-slate-200">1090 Chauraha</span>
          <span aria-hidden="true">·</span>
          <span>Lucknow</span>
        </div>
        <div
          className={`mt-1 truncate text-xs font-semibold ${
            telemetry.ambulancePriorityArm ? 'text-emerald-300' : 'text-cyan-300'
          }`}
        >
          {telemetry.ambulancePriorityArm
            ? `Green Wave · ${telemetry.ambulancePriorityArm}`
            : `Serving ${telemetry.activeArm}`}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-800 pt-2 font-mono text-[11px] tabular-nums">
          <div>
            <div className="text-[10px] text-slate-400">Efficiency</div>
            <div className="font-semibold text-emerald-400">{telemetry.efficiencyPct}%</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Avg Wait</div>
            <div className="font-semibold text-slate-100">{telemetry.avgWaitSec}s</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-400">Flow</div>
            <div className="font-semibold text-cyan-300">{telemetry.throughput}/m</div>
          </div>
        </div>
      </div>

      {/* Focused Collapsible Bottom Dock — Zero Clutter, Zero Unwanted Modes */}
      <div
        className="absolute bottom-4 left-1/2 z-20 flex flex-col items-center transition-transform duration-300"
        style={{
          maxWidth: 'min(640px, 94vw)',
          transform: hudOpen ? 'translate(-50%, 0)' : 'translate(-50%, calc(100% - 34px))',
        }}
      >
        <button
          type="button"
          onClick={() => setHudOpen((v) => !v)}
          className="mb-1.5 rounded-md border border-slate-700/80 bg-[#091224]/95 px-3 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-cyan-400 hover:text-white whitespace-nowrap shrink-0"
        >
          {hudOpen ? '▾ Hide Controls' : '▴ Show Controls'}
        </button>

        <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-[#091224]/95 px-3.5 py-2 shadow-2xl">
          <button
            type="button"
            onClick={() => dispatchAmbulanceRef.current?.()}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              ambulanceActive
                ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
            }`}
          >
            {ambulanceActive ? 'Dispatch Next Ambulance' : 'Dispatch Ambulance'}
          </button>

          <div className="hidden h-5 w-px bg-slate-700/80 sm:block" />

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            aria-pressed={paused}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-100 transition-colors hover:border-cyan-400 whitespace-nowrap shrink-0"
          >
            {paused ? 'Play' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={resetCamera}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400 hover:text-white whitespace-nowrap shrink-0"
          >
            Reset View
          </button>
        </div>
      </div>
    </div>
  );
}
