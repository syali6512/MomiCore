import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  SunMedium,
  Palette,
  Box,
} from 'lucide-react';

type FinishId = 'copper' | 'emerald' | 'burgundy';
type MoodId = 'warm' | 'emerald' | 'editorial';
type CameraPresetId = 'hero' | 'closeup' | 'overhead';

interface FinishPreset {
  id: FinishId;
  label: string;
  swatch: string;
  primary: number;
  secondary: number;
  accent: number;
  emissive: number;
}

interface MoodPreset {
  id: MoodId;
  label: string;
  bg: number;
  fog: number;
  fogDensity: number;
  keyColor: number;
  keyIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  exposure: number;
  floorColor: number;
}

const FINISHES: FinishPreset[] = [
  {
    id: 'copper',
    label: 'Copper Gold',
    swatch: '#eeb97a',
    primary: 0xd89756,
    secondary: 0x470819,
    accent: 0x0b6b4d,
    emissive: 0x10b981,
  },
  {
    id: 'emerald',
    label: 'Emerald Obsidian',
    swatch: '#10b981',
    primary: 0x0f7658,
    secondary: 0x1b1f23,
    accent: 0xeeb97a,
    emissive: 0x34d399,
  },
  {
    id: 'burgundy',
    label: 'Burgundy Brass',
    swatch: '#a12343',
    primary: 0x7c1530,
    secondary: 0x26141a,
    accent: 0xf1c27d,
    emissive: 0xf59e0b,
  },
];

const MOODS: MoodPreset[] = [
  {
    id: 'warm',
    label: 'Warm Studio',
    bg: 0x16070c,
    fog: 0x16070c,
    fogDensity: 0.048,
    keyColor: 0xffe4c2,
    keyIntensity: 2.5,
    hemiSky: 0x99b8c7,
    hemiGround: 0x2a0f18,
    hemiIntensity: 0.9,
    rimColor: 0x16a374,
    rimIntensity: 1.5,
    exposure: 1.12,
    floorColor: 0x230d14,
  },
  {
    id: 'emerald',
    label: 'Emerald Night',
    bg: 0x061914,
    fog: 0x061914,
    fogDensity: 0.052,
    keyColor: 0xd1fae5,
    keyIntensity: 2.2,
    hemiSky: 0x6ee7b7,
    hemiGround: 0x17060d,
    hemiIntensity: 0.85,
    rimColor: 0xf5b971,
    rimIntensity: 1.8,
    exposure: 1.08,
    floorColor: 0x0c241d,
  },
  {
    id: 'editorial',
    label: 'Soft Editorial',
    bg: 0x201918,
    fog: 0x201918,
    fogDensity: 0.04,
    keyColor: 0xfff7ed,
    keyIntensity: 2.7,
    hemiSky: 0xe2e8f0,
    hemiGround: 0x3b2323,
    hemiIntensity: 1.1,
    rimColor: 0xeeb97a,
    rimIntensity: 1.15,
    exposure: 1.18,
    floorColor: 0x2d2322,
  },
];

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { label: 'Hero', pos: [5.4, 3.1, 6.2], target: [0, 1.55, 0] },
  closeup: { label: 'Close-Up', pos: [2.7, 2.2, 3.0], target: [0, 1.85, 0] },
  overhead: { label: 'Overhead', pos: [0.3, 7.2, 3.8], target: [0, 1.2, 0] },
};

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      if (/SwiftShader|llvmpipe|Software|Mesa/i.test(renderer)) return true;
    }
    const baseRenderer = String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|Software/i.test(baseRenderer);
  } catch {
    return false;
  }
}

function createBrushedMetalTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;
  cCtx.fillStyle = '#d8d2c8';
  cCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 1) {
    const wave = Math.sin(y * 0.45) * 10 + Math.cos(y * 1.13) * 6;
    const tone = Math.max(160, Math.min(240, Math.round(212 + wave)));
    cCtx.fillStyle = `rgb(${tone},${tone - 4},${tone - 10})`;
    cCtx.fillRect(0, y, size, 1);

    const bTone = Math.max(85, Math.min(175, Math.round(128 + wave * 2.2)));
    bCtx.fillStyle = `rgb(${bTone},${bTone},${bTone})`;
    bCtx.fillRect(0, y, size, 1);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = maxAnisotropy;

  return { map, bumpMap };
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.45, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d4c9c2';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(238, 185, 122, 0.28)';
  ctx.lineWidth = 2;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let i = 0; i < 600; i += 1) {
    const x = (i * 97) % size;
    const y = (i * 173) % size;
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export const Studio3DShowcase: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [finishId, setFinishId] = useState<FinishId>('copper');
  const [moodId, setMoodId] = useState<MoodId>('warm');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('hero');
  const [autoRotate, setAutoRotate] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  const controlsStateRef = useRef({
    finishId: 'copper' as FinishId,
    moodId: 'warm' as MoodId,
    cameraPreset: 'hero' as CameraPresetId,
    autoRotate: true,
    cameraGoalPending: false,
    resetNonce: 0,
  });

  useEffect(() => {
    controlsStateRef.current.finishId = finishId;
  }, [finishId]);

  useEffect(() => {
    controlsStateRef.current.moodId = moodId;
  }, [moodId]);

  useEffect(() => {
    controlsStateRef.current.cameraPreset = cameraPreset;
    controlsStateRef.current.cameraGoalPending = true;
  }, [cameraPreset]);

  useEffect(() => {
    controlsStateRef.current.autoRotate = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    const isSoftwareGl = detectSoftwareGl(renderer.getContext());
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = MOODS[0].exposure;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 360);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), isSoftwareGl ? 1 : 8);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(MOODS[0].bg);
    const fog = new THREE.FogExp2(MOODS[0].fog, MOODS[0].fogDensity);
    scene.fog = fog;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.hero.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.4;
    controls.maxDistance = 12.5;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(...CAMERA_PRESETS.hero.target);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.9;
    controls.update();

    const cancelPendingGoal = () => {
      controlsStateRef.current.cameraGoalPending = false;
    };
    controls.addEventListener('start', cancelPendingGoal);

    // Lighting rig: warm key + cool hemisphere fill + emerald/gold rim
    const hemiLight = new THREE.HemisphereLight(MOODS[0].hemiSky, MOODS[0].hemiGround, MOODS[0].hemiIntensity);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(MOODS[0].keyColor, MOODS[0].keyIntensity);
    keyLight.position.set(5.5, 8.2, 4.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 22;
      keyLight.shadow.camera.left = -5;
      keyLight.shadow.camera.right = 5;
      keyLight.shadow.camera.top = 5;
      keyLight.shadow.camera.bottom = -5;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(MOODS[0].rimColor, MOODS[0].rimIntensity);
    rimLight.position.set(-5.2, 4.2, -5.0);
    scene.add(rimLight);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const brushed = createBrushedMetalTexture(maxAnisotropy);
    const contactShadowTex = createContactShadowTexture();
    const floorTex = createFloorGridTexture(maxAnisotropy);
    textures.push(brushed.map, brushed.bumpMap, contactShadowTex, floorTex);

    // Floor plane + contact shadow
    const floorGeo = new THREE.CircleGeometry(18, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      color: MOODS[0].floorColor,
      map: floorTex,
      roughness: 0.78,
      metalness: 0.14,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = !isSoftwareGl;
    scene.add(floor);
    geometries.push(floorGeo);
    materials.push(floorMat);

    const shadowPlaneGeo = new THREE.PlaneGeometry(5.6, 5.6);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.005;
    scene.add(shadowPlane);
    geometries.push(shadowPlaneGeo);
    materials.push(shadowPlaneMat);

    // Shared sculpture materials (distinct roughness delta >= 0.25)
    const primaryMetalMat = new THREE.MeshStandardMaterial({
      color: FINISHES[0].primary,
      map: brushed.map,
      bumpMap: brushed.bumpMap,
      bumpScale: 0.015,
      metalness: 0.88,
      roughness: 0.24,
    });
    const secondaryMat = new THREE.MeshStandardMaterial({
      color: FINISHES[0].secondary,
      metalness: 0.18,
      roughness: 0.62,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: FINISHES[0].accent,
      metalness: 0.55,
      roughness: 0.32,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: FINISHES[0].emissive,
      emissive: FINISHES[0].emissive,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.1,
    });
    const crystalMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: 0xf7e7c4,
          emissive: FINISHES[0].emissive,
          emissiveIntensity: 0.28,
          metalness: 0.35,
          roughness: 0.14,
          transparent: true,
          opacity: 0.82,
        })
      : new THREE.MeshPhysicalMaterial({
          color: 0xfff5e4,
          metalness: 0.05,
          roughness: 0.06,
          transmission: 0.72,
          thickness: 1.1,
          ior: 1.52,
          clearcoat: 1,
          clearcoatRoughness: 0.08,
        });
    materials.push(primaryMetalMat, secondaryMat, accentMat, glowMat, crystalMat);

    // Composite procedural MomiCore Studio Sculpture Group (bottom-center grounded pivot)
    const studioGroup = new THREE.Group();
    scene.add(studioGroup);

    // 1. Stepped octagonal base plinth
    const baseGeo1 = new THREE.CylinderGeometry(1.95, 2.15, 0.24, 8);
    const base1 = new THREE.Mesh(baseGeo1, secondaryMat);
    base1.position.y = 0.12;
    base1.castShadow = !isSoftwareGl;
    base1.receiveShadow = !isSoftwareGl;
    studioGroup.add(base1);
    geometries.push(baseGeo1);

    // 2. Brushed copper bezel step
    const baseGeo2 = new THREE.CylinderGeometry(1.62, 1.72, 0.14, 32);
    const base2 = new THREE.Mesh(baseGeo2, primaryMetalMat);
    base2.position.y = 0.31;
    base2.castShadow = !isSoftwareGl;
    base2.receiveShadow = !isSoftwareGl;
    studioGroup.add(base2);
    geometries.push(baseGeo2);

    // 3. Glowing emerald collar ring
    const collarGeo = new THREE.TorusGeometry(1.48, 0.032, 16, 72);
    const collar = new THREE.Mesh(collarGeo, glowMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.385;
    studioGroup.add(collar);
    geometries.push(collarGeo);

    // 4. Inner raised riser drum
    const riserGeo = new THREE.CylinderGeometry(0.95, 1.15, 0.34, 24);
    const riser = new THREE.Mesh(riserGeo, secondaryMat);
    riser.position.y = 0.55;
    riser.castShadow = !isSoftwareGl;
    riser.receiveShadow = !isSoftwareGl;
    studioGroup.add(riser);
    geometries.push(riserGeo);

    // 5. Dual framing studio arches
    const archGeo = new THREE.TorusGeometry(1.62, 0.075, 20, 80, Math.PI);
    const archA = new THREE.Mesh(archGeo, primaryMetalMat);
    archA.position.y = 0.36;
    archA.castShadow = !isSoftwareGl;
    studioGroup.add(archA);

    const archB = new THREE.Mesh(archGeo, accentMat);
    archB.position.y = 0.36;
    archB.rotation.y = Math.PI / 2;
    archB.scale.setScalar(0.91);
    archB.castShadow = !isSoftwareGl;
    studioGroup.add(archB);
    geometries.push(archGeo);

    // 6. Outer rotating aperture ring with beveled ticks
    const apertureGroup = new THREE.Group();
    apertureGroup.position.y = 1.72;
    studioGroup.add(apertureGroup);

    const ringGeo = new THREE.TorusGeometry(1.08, 0.048, 18, 64);
    const outerRing = new THREE.Mesh(ringGeo, primaryMetalMat);
    outerRing.castShadow = !isSoftwareGl;
    apertureGroup.add(outerRing);
    geometries.push(ringGeo);

    const tickGeo = new THREE.BoxGeometry(0.06, 0.16, 0.07);
    geometries.push(tickGeo);
    const tickCount = 12;
    const ticks = new THREE.InstancedMesh(tickGeo, accentMat, tickCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tickCount; i += 1) {
      const a = (i / tickCount) * Math.PI * 2;
      dummy.position.set(Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0);
      dummy.rotation.set(0, 0, a + Math.PI / 2);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      ticks.setMatrixAt(i, dummy.matrix);
    }
    ticks.instanceMatrix.needsUpdate = true;
    apertureGroup.add(ticks);

    // 7. Inner tilted gyroscope ring
    const innerRingGeo = new THREE.TorusGeometry(0.76, 0.026, 14, 56);
    const innerRing = new THREE.Mesh(innerRingGeo, glowMat);
    innerRing.position.y = 1.72;
    studioGroup.add(innerRing);
    geometries.push(innerRingGeo);

    // 8. Faceted central creator crystal + brass cap nodes
    const crystalGroup = new THREE.Group();
    crystalGroup.position.y = 1.72;
    studioGroup.add(crystalGroup);

    const crystalGeo = new THREE.OctahedronGeometry(0.46, 0);
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.scale.set(0.86, 1.38, 0.86);
    crystal.castShadow = !isSoftwareGl;
    crystalGroup.add(crystal);
    geometries.push(crystalGeo);

    const coreGeo = new THREE.IcosahedronGeometry(0.16, 0);
    const core = new THREE.Mesh(coreGeo, glowMat);
    crystalGroup.add(core);
    geometries.push(coreGeo);

    const capGeo = new THREE.ConeGeometry(0.12, 0.22, 6);
    const capTop = new THREE.Mesh(capGeo, primaryMetalMat);
    capTop.position.y = 0.72;
    capTop.rotation.x = Math.PI;
    crystalGroup.add(capTop);

    const capBottom = new THREE.Mesh(capGeo, primaryMetalMat);
    capBottom.position.y = -0.72;
    crystalGroup.add(capBottom);
    geometries.push(capGeo);

    // 9. Four architectural studio light pillars (instanced base + mast + lamp heads)
    const pillarBaseGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.2, 16);
    const pillarMastGeo = new THREE.CylinderGeometry(0.032, 0.04, 2.3, 12);
    const pillarHeadGeo = new THREE.BoxGeometry(0.24, 0.14, 0.16);
    const pillarStripGeo = new THREE.BoxGeometry(0.18, 0.08, 0.02);
    geometries.push(pillarBaseGeo, pillarMastGeo, pillarHeadGeo, pillarStripGeo);

    const pillarPositions: Array<[number, number]> = [
      [2.8, 2.1],
      [-2.8, 2.1],
      [2.8, -2.1],
      [-2.8, -2.1],
    ];
    for (const [px, pz] of pillarPositions) {
      const pGroup = new THREE.Group();
      pGroup.position.set(px, 0, pz);
      pGroup.lookAt(0, 0, 0);

      const pBase = new THREE.Mesh(pillarBaseGeo, secondaryMat);
      pBase.position.y = 0.1;
      pBase.castShadow = !isSoftwareGl;
      pBase.receiveShadow = !isSoftwareGl;
      pGroup.add(pBase);

      const pMast = new THREE.Mesh(pillarMastGeo, primaryMetalMat);
      pMast.position.y = 1.25;
      pMast.castShadow = !isSoftwareGl;
      pGroup.add(pMast);

      const pHead = new THREE.Mesh(pillarHeadGeo, secondaryMat);
      pHead.position.set(0, 2.42, 0.04);
      pHead.rotation.x = 0.35;
      pGroup.add(pHead);

      const pStrip = new THREE.Mesh(pillarStripGeo, glowMat);
      pStrip.position.set(0, 2.4, 0.12);
      pStrip.rotation.x = 0.35;
      pGroup.add(pStrip);

      studioGroup.add(pGroup);
    }

    // 10. Subtle orbital camera-studio accent motes (instanced, calm motion)
    const moteCount = isSoftwareGl ? 24 : 56;
    const moteGeo = new THREE.OctahedronGeometry(0.032, 0);
    const moteMat = new THREE.MeshStandardMaterial({
      color: 0xf7e7c4,
      emissive: 0xd89756,
      emissiveIntensity: 0.75,
      roughness: 0.3,
      metalness: 0.2,
    });
    const motes = new THREE.InstancedMesh(moteGeo, moteMat, moteCount);
    const moteSeeds = Array.from({ length: moteCount }, (_, i) => ({
      angle: (i / moteCount) * Math.PI * 2,
      radius: 1.9 + ((i * 37) % 100) * 0.018,
      height: 0.55 + ((i * 53) % 100) * 0.026,
      speed: 0.12 + ((i * 19) % 10) * 0.018,
      phase: i * 0.7,
    }));
    scene.add(motes);
    geometries.push(moteGeo);
    materials.push(moteMat);

    // Pre-allocated scratch helpers outside loop
    const goalPos = new THREE.Vector3();
    const goalTarget = new THREE.Vector3();
    const tempColorA = new THREE.Color();
    const tempColorB = new THREE.Color();
    const moteObj = new THREE.Object3D();

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let lastResetSeen = controlsStateRef.current.resetNonce;

    const resizeObserver = new ResizeObserver(() => {
      if (disposed || !container) return;
      const w = Math.max(container.clientWidth, 320);
      const h = Math.max(container.clientHeight, 360);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    const scheduleNext = () => {
      if (disposed) return;
      if (isSoftwareGl) {
        timeoutId = window.setTimeout(() => {
          rafId = requestAnimationFrame(animate);
        }, 48);
      } else {
        rafId = requestAnimationFrame(animate);
      }
    };

    const animate = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += dt;

      const state = controlsStateRef.current;
      const finish = FINISHES.find(f => f.id === state.finishId) || FINISHES[0];
      const mood = MOODS.find(m => m.id === state.moodId) || MOODS[0];

      // Smoothly damp material finish colors
      const lerpLambda = 5.5;
      primaryMetalMat.color.lerp(tempColorA.setHex(finish.primary), 1 - Math.exp(-lerpLambda * dt));
      secondaryMat.color.lerp(tempColorA.setHex(finish.secondary), 1 - Math.exp(-lerpLambda * dt));
      accentMat.color.lerp(tempColorA.setHex(finish.accent), 1 - Math.exp(-lerpLambda * dt));
      glowMat.color.lerp(tempColorA.setHex(finish.emissive), 1 - Math.exp(-lerpLambda * dt));
      glowMat.emissive.lerp(tempColorB.setHex(finish.emissive), 1 - Math.exp(-lerpLambda * dt));
      if (crystalMat instanceof THREE.MeshStandardMaterial && !(crystalMat instanceof THREE.MeshPhysicalMaterial)) {
        crystalMat.emissive.lerp(tempColorA.setHex(finish.emissive), 1 - Math.exp(-lerpLambda * dt));
      }

      // Smoothly damp lighting mood & atmosphere
      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(tempColorA.setHex(mood.bg), 1 - Math.exp(-lerpLambda * dt));
      }
      fog.color.lerp(tempColorA.setHex(mood.fog), 1 - Math.exp(-lerpLambda * dt));
      fog.density = THREE.MathUtils.damp(fog.density, mood.fogDensity, lerpLambda, dt);
      keyLight.color.lerp(tempColorA.setHex(mood.keyColor), 1 - Math.exp(-lerpLambda * dt));
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, mood.keyIntensity, lerpLambda, dt);
      hemiLight.color.lerp(tempColorA.setHex(mood.hemiSky), 1 - Math.exp(-lerpLambda * dt));
      hemiLight.groundColor.lerp(tempColorB.setHex(mood.hemiGround), 1 - Math.exp(-lerpLambda * dt));
      hemiLight.intensity = THREE.MathUtils.damp(hemiLight.intensity, mood.hemiIntensity, lerpLambda, dt);
      rimLight.color.lerp(tempColorA.setHex(mood.rimColor), 1 - Math.exp(-lerpLambda * dt));
      rimLight.intensity = THREE.MathUtils.damp(rimLight.intensity, mood.rimIntensity, lerpLambda, dt);
      floorMat.color.lerp(tempColorA.setHex(mood.floorColor), 1 - Math.exp(-lerpLambda * dt));
      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        mood.exposure,
        lerpLambda,
        dt
      );

      // Gentle mechanical animation
      apertureGroup.rotation.y = elapsed * 0.24;
      apertureGroup.rotation.z = Math.sin(elapsed * 0.45) * 0.08;
      innerRing.rotation.x = Math.PI * 0.3 + elapsed * 0.36;
      innerRing.rotation.y = -elapsed * 0.28;
      crystalGroup.rotation.y = -elapsed * 0.42;
      crystalGroup.position.y = 1.72 + Math.sin(elapsed * 1.15) * 0.065;
      core.rotation.x = elapsed * 0.6;

      for (let i = 0; i < moteCount; i += 1) {
        const seed = moteSeeds[i];
        const a = seed.angle + elapsed * seed.speed;
        moteObj.position.set(
          Math.cos(a) * seed.radius,
          seed.height + Math.sin(elapsed * 0.9 + seed.phase) * 0.14,
          Math.sin(a) * seed.radius
        );
        moteObj.rotation.set(elapsed * 0.5 + seed.phase, a, 0);
        moteObj.scale.setScalar(0.75 + Math.sin(elapsed * 1.4 + seed.phase) * 0.22);
        moteObj.updateMatrix();
        motes.setMatrixAt(i, moteObj.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      // Handle reset / camera preset transition
      if (state.resetNonce !== lastResetSeen) {
        lastResetSeen = state.resetNonce;
        state.cameraGoalPending = true;
      }
      if (state.cameraGoalPending) {
        const preset = CAMERA_PRESETS[state.cameraPreset];
        goalPos.set(...preset.pos);
        goalTarget.set(...preset.target);
        camera.position.lerp(goalPos, 1 - Math.exp(-4.5 * dt));
        controls.target.lerp(goalTarget, 1 - Math.exp(-4.5 * dt));
        if (camera.position.distanceTo(goalPos) < 0.03 && controls.target.distanceTo(goalTarget) < 0.03) {
          state.cameraGoalPending = false;
        }
      }

      controls.autoRotate = state.autoRotate && !state.cameraGoalPending;
      controls.update();

      renderer.render(scene, camera);
      scheduleNext();
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', cancelPendingGoal);
      controls.dispose();
      envTarget.dispose();
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      textures.forEach(t => t.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleResetView = () => {
    setCameraPreset('hero');
    controlsStateRef.current.cameraGoalPending = true;
    controlsStateRef.current.resetNonce += 1;
  };

  return (
    <div className="relative h-[500px] sm:h-[580px] w-full overflow-hidden rounded-3xl border border-[#d89756]/35 bg-[#120408]">
      {webglError ? (
        <div className="flex h-full flex-col items-center justify-center p-8 text-center space-y-3">
          <Box className="h-9 w-9 text-[#eeb97a]" />
          <h3 className="text-sm font-bold text-[#fff4df]">3D Studio Unavailable</h3>
          <p className="max-w-sm text-xs text-[#cbbba2]">{webglError}</p>
        </div>
      ) : (
        <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
      )}

      {/* Subtle corner title only — zero side-cards occluding viewport */}
      <div className="pointer-events-none absolute top-4 left-4">
        <div className="rounded-xl border border-[#d89756]/35 bg-[#19050b]/85 px-3.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#eeb97a]">
            Interactive 3D Lab
          </p>
          <p className="text-xs font-bold text-[#fff4df]" style={{ fontFamily: 'Cinzel, serif' }}>
            MomiCore Studio Stage
          </p>
        </div>
      </div>

      {/* Unified collapsible bottom control dock (solid rgba, no backdrop-blur over WebGL) */}
      <div className="absolute bottom-3 left-3 right-3 flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-[#d89756]/35 bg-[#18050b]/92 shadow-2xl">
          <button
            type="button"
            onClick={() => setDockOpen(prev => !prev)}
            className="flex w-full items-center justify-between px-4 py-2 text-[11px] font-semibold text-[#f7e7c4] hover:bg-[#2a0913]/80"
          >
            <span className="flex items-center gap-2">
              <Palette className="h-3.5 w-3.5 text-[#eeb97a]" />
              <span>{dockOpen ? 'Hide Controls (H)' : 'Show Studio Controls (H)'}</span>
            </span>
            {dockOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#eeb97a]" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 text-[#eeb97a]" />
            )}
          </button>

          {dockOpen && (
            <div className="grid grid-cols-1 gap-3 border-t border-[#d89756]/20 px-4 py-3 sm:grid-cols-3">
              {/* Material Finish */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  <Palette className="h-3 w-3 text-[#eeb97a]" />
                  <span>Finish</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FINISHES.map(f => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFinishId(f.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        finishId === f.id
                          ? 'border-[#eeb97a] bg-[#470819] text-[#fff4df]'
                          : 'border-[#d89756]/25 bg-[#0e0306] text-[#cbbba2] hover:border-[#eeb97a]/55'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/25"
                        style={{ backgroundColor: f.swatch }}
                      />
                      <span>{f.label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Lighting Mood */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  <SunMedium className="h-3 w-3 text-[#eeb97a]" />
                  <span>Lighting</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {MOODS.map(m => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setMoodId(m.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        moodId === m.id
                          ? 'border-[#34d399] bg-[#063326] text-[#ecfdf5]'
                          : 'border-[#d89756]/25 bg-[#0e0306] text-[#cbbba2] hover:border-[#34d399]/55'
                      }`}
                    >
                      {m.label.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Camera & Reset */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  <span className="flex items-center gap-1.5">
                    <Camera className="h-3 w-3 text-[#eeb97a]" />
                    <span>Camera</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setAutoRotate(prev => !prev)}
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold transition ${
                      autoRotate
                        ? 'bg-[#063326] text-[#6ee7b7]'
                        : 'bg-[#2a0a13] text-[#cbbba2]'
                    }`}
                  >
                    {autoRotate ? 'Spin On' : 'Spin Off'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['hero', 'closeup', 'overhead'] as CameraPresetId[]).map(pid => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setCameraPreset(pid)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        cameraPreset === pid
                          ? 'border-[#eeb97a] bg-[#470819] text-[#fff4df]'
                          : 'border-[#d89756]/25 bg-[#0e0306] text-[#cbbba2] hover:border-[#eeb97a]/55'
                      }`}
                    >
                      {CAMERA_PRESETS[pid].label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleResetView}
                    aria-label="Reset camera"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#d89756]/30 bg-[#0e0306] px-2 py-1.5 text-[11px] font-semibold text-[#eeb97a] hover:bg-[#2a0913]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
