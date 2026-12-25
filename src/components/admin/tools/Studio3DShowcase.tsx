import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  SunMedium,
  Palette,
  Box,
  Download,
  Layers,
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
    fogDensity: 0.044,
    keyColor: 0xffe4c2,
    keyIntensity: 2.55,
    hemiSky: 0x99b8c7,
    hemiGround: 0x2a0f18,
    hemiIntensity: 0.92,
    rimColor: 0x16a374,
    rimIntensity: 1.55,
    exposure: 1.12,
    floorColor: 0x230d14,
  },
  {
    id: 'emerald',
    label: 'Emerald Night',
    bg: 0x061914,
    fog: 0x061914,
    fogDensity: 0.048,
    keyColor: 0xd1fae5,
    keyIntensity: 2.25,
    hemiSky: 0x6ee7b7,
    hemiGround: 0x17060d,
    hemiIntensity: 0.88,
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
    fogDensity: 0.036,
    keyColor: 0xfff7ed,
    keyIntensity: 2.75,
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
  hero: { label: 'Hero', pos: [5.5, 3.25, 6.4], target: [0, 1.55, 0] },
  closeup: { label: 'Close-Up', pos: [2.65, 2.25, 3.05], target: [0, 1.82, 0] },
  overhead: { label: 'Overhead', pos: [0.3, 7.4, 3.9], target: [0, 1.15, 0] },
};

// Module-scope reusable scratch math objects (zero GC in render loop)
const _goalPos = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();
const _tempColorA = new THREE.Color();
const _tempColorB = new THREE.Color();
const _moteDummy = new THREE.Object3D();

function probeSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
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
  cCtx.fillStyle = '#dcd5ca';
  cCtx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 1) {
    const wave = Math.sin(y * 0.43) * 10 + Math.cos(y * 1.19) * 6 + Math.sin(y * 2.7) * 2.5;
    const tone = Math.max(162, Math.min(242, Math.round(214 + wave)));
    cCtx.fillStyle = `rgb(${tone},${tone - 4},${tone - 10})`;
    cCtx.fillRect(0, y, size, 1);

    const bTone = Math.max(84, Math.min(176, Math.round(128 + wave * 2.2)));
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
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.42, 'rgba(0,0,0,0.3)');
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

  ctx.strokeStyle = 'rgba(238, 185, 122, 0.30)';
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

  ctx.strokeStyle = 'rgba(238, 185, 122, 0.12)';
  ctx.lineWidth = 1;
  for (let i = 32; i < size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(9, 9);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBeveledDiamondShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, radius);
  shape.lineTo(radius * 0.72, 0);
  shape.lineTo(0, -radius);
  shape.lineTo(-radius * 0.72, 0);
  shape.closePath();
  return shape;
}

export const Studio3DShowcase: React.FC = () => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const snapshotHandlerRef = useRef<(() => void) | null>(null);

  const [finishId, setFinishId] = useState<FinishId>('copper');
  const [moodId, setMoodId] = useState<MoodId>('warm');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('hero');
  const [exploded, setExploded] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [contextLost, setContextLost] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const controlsStateRef = useRef({
    finishId: 'copper' as FinishId,
    moodId: 'warm' as MoodId,
    cameraPreset: 'hero' as CameraPresetId,
    exploded: 0,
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
    controlsStateRef.current.exploded = exploded;
  }, [exploded]);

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

    const isSoftwareGl = probeSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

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
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D MomiCore Studio Showcase');
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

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
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.4;
    controls.maxDistance = 13;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(...CAMERA_PRESETS.hero.target);
    controls.autoRotate = !isSoftwareGl;
    controls.autoRotateSpeed = 0.85;
    controls.update();

    const cancelPendingGoal = () => {
      controlsStateRef.current.cameraGoalPending = false;
    };
    controls.addEventListener('start', cancelPendingGoal);

    // 3-point lighting rig + optional GPU softboxes
    const hemiLight = new THREE.HemisphereLight(
      MOODS[0].hemiSky,
      MOODS[0].hemiGround,
      MOODS[0].hemiIntensity
    );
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
      keyLight.shadow.normalBias = 0.02;
      keyLight.shadow.radius = 3;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(MOODS[0].rimColor, MOODS[0].rimIntensity);
    rimLight.position.set(-5.2, 4.2, -5.0);
    scene.add(rimLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softboxA = new THREE.RectAreaLight(0xffe6c7, 2.2, 4.2, 2.2);
      softboxA.position.set(4.5, 4.2, 3.8);
      softboxA.lookAt(0, 1.7, 0);
      scene.add(softboxA);

      const softboxB = new THREE.RectAreaLight(0x34d399, 1.6, 3.4, 2.0);
      softboxB.position.set(-4.6, 3.2, -2.6);
      softboxB.lookAt(0, 1.6, 0);
      scene.add(softboxB);
    }

    // Disposable resource registry
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const brushed = createBrushedMetalTexture(maxAnisotropy);
    const contactShadowTex = createContactShadowTexture();
    const floorTex = createFloorGridTexture(maxAnisotropy);
    textures.push(brushed.map, brushed.bumpMap, contactShadowTex, floorTex);

    // Stage floor extending toward horizon fog
    const floorGeo = new THREE.CircleGeometry(24, 72);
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

    // Contact shadow plane (polygonOffset avoids z-fighting)
    const shadowPlaneGeo = new THREE.PlaneGeometry(5.8, 5.8);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.02;
    scene.add(shadowPlane);
    geometries.push(shadowPlaneGeo);
    materials.push(shadowPlaneMat);

    // PBR material library (roughness delta >= 0.25 between adjacent metals & matte plinth)
    const primaryMetalMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: FINISHES[0].primary,
          map: brushed.map,
          bumpMap: brushed.bumpMap,
          bumpScale: 0.015,
          metalness: 0.88,
          roughness: 0.24,
        })
      : new THREE.MeshPhysicalMaterial({
          color: FINISHES[0].primary,
          map: brushed.map,
          bumpMap: brushed.bumpMap,
          bumpScale: 0.015,
          metalness: 0.92,
          roughness: 0.22,
          anisotropy: 0.75,
          anisotropyRotation: Math.PI / 4,
        });
    const secondaryMat = new THREE.MeshStandardMaterial({
      color: FINISHES[0].secondary,
      metalness: 0.16,
      roughness: 0.66,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: FINISHES[0].accent,
      metalness: 0.58,
      roughness: 0.34,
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
          metalness: 0.04,
          roughness: 0.06,
          transmission: 0.76,
          thickness: 1.2,
          ior: 1.54,
          clearcoat: 1,
          clearcoatRoughness: 0.07,
        });
    materials.push(primaryMetalMat, secondaryMat, accentMat, glowMat, crystalMat);

    // Composite 12-part procedural MomiCore Studio Sculpture Group (bottom-center pivot y = 0)
    const studioGroup = new THREE.Group();
    scene.add(studioGroup);

    // Floor brass inlay ring framing the stage (polygonOffset avoids coplanar flicker)
    const inlayRingGeo = new THREE.RingGeometry(2.55, 2.63, 72);
    const inlayRingMat = new THREE.MeshStandardMaterial({
      color: FINISHES[0].primary,
      metalness: 0.82,
      roughness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const inlayRing = new THREE.Mesh(inlayRingGeo, inlayRingMat);
    inlayRing.rotation.x = -Math.PI / 2;
    inlayRing.position.y = 0.022;
    studioGroup.add(inlayRing);
    geometries.push(inlayRingGeo);
    materials.push(inlayRingMat);

    // 1. Stepped octagonal base plinth (grounded at y = 0)
    const baseGeo1 = new THREE.CylinderGeometry(1.95, 2.18, 0.24, 8);
    const base1 = new THREE.Mesh(baseGeo1, secondaryMat);
    base1.position.y = 0.12;
    base1.castShadow = !isSoftwareGl;
    base1.receiveShadow = !isSoftwareGl;
    studioGroup.add(base1);
    geometries.push(baseGeo1);

    // 2. Brushed copper bezel step
    const baseGeo2 = new THREE.CylinderGeometry(1.62, 1.72, 0.14, 36);
    const base2 = new THREE.Mesh(baseGeo2, primaryMetalMat);
    base2.position.y = 0.31;
    base2.castShadow = !isSoftwareGl;
    base2.receiveShadow = !isSoftwareGl;
    studioGroup.add(base2);
    geometries.push(baseGeo2);

    // 3. Glowing collar ring
    const collarGeo = new THREE.TorusGeometry(1.48, 0.032, 16, 72);
    const collar = new THREE.Mesh(collarGeo, glowMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 0.385;
    studioGroup.add(collar);
    geometries.push(collarGeo);

    // 4. Inner raised riser drum (lathe stepped profile)
    const riserPoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(1.16, 0.0),
      new THREE.Vector2(1.06, 0.12),
      new THREE.Vector2(0.98, 0.26),
      new THREE.Vector2(0.86, 0.34),
      new THREE.Vector2(0.0, 0.34),
    ];
    const riserGeo = new THREE.LatheGeometry(riserPoints, 32);
    const riser = new THREE.Mesh(riserGeo, secondaryMat);
    riser.position.y = 0.38;
    riser.castShadow = !isSoftwareGl;
    riser.receiveShadow = !isSoftwareGl;
    studioGroup.add(riser);
    geometries.push(riserGeo);

    // 5. Beveled ExtrudeGeometry diamond crest medallions around the plinth face
    const emblemShape = createBeveledDiamondShape(0.11);
    const emblemGeo = new THREE.ExtrudeGeometry(emblemShape, {
      depth: 0.04,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    const emblemPositions = new THREE.Group();
    const emblemCount = 4;
    for (let i = 0; i < emblemCount; i += 1) {
      const a = (i / emblemCount) * Math.PI * 2 + Math.PI / 4;
      const eMesh = new THREE.Mesh(emblemGeo, primaryMetalMat);
      eMesh.position.set(Math.cos(a) * 1.03, 0.56, Math.sin(a) * 1.03);
      eMesh.lookAt(Math.cos(a) * 2.5, 0.56, Math.sin(a) * 2.5);
      emblemPositions.add(eMesh);
    }
    studioGroup.add(emblemPositions);
    geometries.push(emblemGeo);

    // 6. Dual framing studio arches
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

    // 7. Outer rotating aperture ring with instanced beveled ticks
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
    const tickCount = 24;
    const ticks = new THREE.InstancedMesh(tickGeo, accentMat, tickCount);
    const tickDummy = new THREE.Object3D();
    for (let i = 0; i < tickCount; i += 1) {
      const a = (i / tickCount) * Math.PI * 2;
      const major = i % 2 === 0;
      tickDummy.position.set(Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0);
      tickDummy.rotation.set(0, 0, a + Math.PI / 2);
      tickDummy.scale.set(major ? 1.1 : 0.65, major ? 1.1 : 0.6, major ? 1.0 : 0.75);
      tickDummy.updateMatrix();
      ticks.setMatrixAt(i, tickDummy.matrix);
    }
    ticks.instanceMatrix.needsUpdate = true;
    ticks.computeBoundingSphere();
    apertureGroup.add(ticks);

    // 8. Inner tilted gyroscope ring
    const innerRingGeo = new THREE.TorusGeometry(0.76, 0.026, 14, 56);
    const innerRing = new THREE.Mesh(innerRingGeo, glowMat);
    innerRing.position.y = 1.72;
    studioGroup.add(innerRing);
    geometries.push(innerRingGeo);

    // 9. Faceted central creator crystal + brass cap nodes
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

    // 10. Four architectural studio light pillars
    const pillarBaseGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.2, 16);
    const pillarMastGeo = new THREE.CylinderGeometry(0.032, 0.04, 2.3, 12);
    const pillarHeadGeo = new THREE.BoxGeometry(0.24, 0.14, 0.16);
    const pillarStripGeo = new THREE.BoxGeometry(0.18, 0.08, 0.02);
    geometries.push(pillarBaseGeo, pillarMastGeo, pillarHeadGeo, pillarStripGeo);

    const pillarPositions: Array<[number, number]> = [
      [2.85, 2.15],
      [-2.85, 2.15],
      [2.85, -2.15],
      [-2.85, -2.15],
    ];
    const pillars: THREE.Group[] = [];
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

      pillars.push(pGroup);
      studioGroup.add(pGroup);
    }

    // 11. Subtle orbital accent motes (instanced, frustumCulled=false for dynamic positions)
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
    motes.frustumCulled = false;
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

    // Pre-warm shaders on GPU devices
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Export snapshot handler (fresh render right before toDataURL)
    snapshotHandlerRef.current = () => {
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `momicore-3d-studio-${controlsStateRef.current.finishId}-${controlsStateRef.current.moodId}.png`;
      link.click();
    };

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let activeSync: WebGLSync | null = null;
    let lastTime = performance.now();
    let elapsed = 0;
    let explodedCurrent = 0;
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

    // Proper software-WebGL fenceSync afterDraw pacing per Three.js skill
    const afterDraw = (cb: () => void) => {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync !== 'function') {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      activeSync = sync;
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) {
            gl.deleteSync(sync);
            if (activeSync === sync) activeSync = null;
          }
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - lastTime) / 1000, 0.08);
      lastTime = now;
      elapsed += dt;

      const state = controlsStateRef.current;
      const finish = FINISHES.find(f => f.id === state.finishId) || FINISHES[0];
      const mood = MOODS.find(m => m.id === state.moodId) || MOODS[0];

      // Exponential damping for materials & lighting
      const lerpLambda = 5.5;
      const alpha = 1 - Math.exp(-lerpLambda * dt);

      primaryMetalMat.color.lerp(_tempColorA.setHex(finish.primary), alpha);
      inlayRingMat.color.lerp(_tempColorA.setHex(finish.primary), alpha);
      secondaryMat.color.lerp(_tempColorA.setHex(finish.secondary), alpha);
      accentMat.color.lerp(_tempColorA.setHex(finish.accent), alpha);
      glowMat.color.lerp(_tempColorA.setHex(finish.emissive), alpha);
      glowMat.emissive.lerp(_tempColorB.setHex(finish.emissive), alpha);
      if (
        crystalMat instanceof THREE.MeshStandardMaterial &&
        !(crystalMat instanceof THREE.MeshPhysicalMaterial)
      ) {
        crystalMat.emissive.lerp(_tempColorA.setHex(finish.emissive), alpha);
      }

      if (scene.background instanceof THREE.Color) {
        scene.background.lerp(_tempColorA.setHex(mood.bg), alpha);
      }
      fog.color.lerp(_tempColorA.setHex(mood.fog), alpha);
      fog.density = THREE.MathUtils.damp(fog.density, mood.fogDensity, lerpLambda, dt);
      keyLight.color.lerp(_tempColorA.setHex(mood.keyColor), alpha);
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, mood.keyIntensity, lerpLambda, dt);
      hemiLight.color.lerp(_tempColorA.setHex(mood.hemiSky), alpha);
      hemiLight.groundColor.lerp(_tempColorB.setHex(mood.hemiGround), alpha);
      hemiLight.intensity = THREE.MathUtils.damp(
        hemiLight.intensity,
        mood.hemiIntensity,
        lerpLambda,
        dt
      );
      rimLight.color.lerp(_tempColorA.setHex(mood.rimColor), alpha);
      rimLight.intensity = THREE.MathUtils.damp(rimLight.intensity, mood.rimIntensity, lerpLambda, dt);
      floorMat.color.lerp(_tempColorA.setHex(mood.floorColor), alpha);
      renderer.toneMappingExposure = THREE.MathUtils.damp(
        renderer.toneMappingExposure,
        mood.exposure,
        lerpLambda,
        dt
      );

      // Smooth exploded-view layer separation
      explodedCurrent = THREE.MathUtils.damp(explodedCurrent, state.exploded, 6.5, dt);
      const ex = explodedCurrent;

      base2.position.y = 0.31 + ex * 0.14;
      collar.position.y = 0.385 + ex * 0.28;
      riser.position.y = 0.38 + ex * 0.38;
      emblemPositions.position.y = ex * 0.38;
      archA.position.y = 0.36 + ex * 0.52;
      archB.position.y = 0.36 + ex * 0.72;
      apertureGroup.position.y = 1.72 + ex * 0.95;
      innerRing.position.y = 1.72 + ex * 1.15;
      crystalGroup.position.y = 1.72 + Math.sin(elapsed * 1.15) * 0.065 + ex * 1.35;
      capTop.position.y = 0.72 + ex * 0.48;
      capBottom.position.y = -0.72 - ex * 0.48;

      pillars.forEach((pGroup, idx) => {
        const [px, pz] = pillarPositions[idx];
        const scale = 1 + ex * 0.34;
        pGroup.position.set(px * scale, 0, pz * scale);
      });

      // Gentle mechanical animation
      apertureGroup.rotation.y = elapsed * 0.24;
      apertureGroup.rotation.z = Math.sin(elapsed * 0.45) * 0.08;
      innerRing.rotation.x = Math.PI * 0.3 + elapsed * 0.36;
      innerRing.rotation.y = -elapsed * 0.28;
      crystalGroup.rotation.y = -elapsed * 0.42;
      core.rotation.x = elapsed * 0.6;

      for (let i = 0; i < moteCount; i += 1) {
        const seed = moteSeeds[i];
        const a = seed.angle + elapsed * seed.speed;
        const r = seed.radius + ex * 0.6;
        _moteDummy.position.set(
          Math.cos(a) * r,
          seed.height + Math.sin(elapsed * 0.9 + seed.phase) * 0.14 + ex * 0.35,
          Math.sin(a) * r
        );
        _moteDummy.rotation.set(elapsed * 0.5 + seed.phase, a, 0);
        _moteDummy.scale.setScalar(0.75 + Math.sin(elapsed * 1.4 + seed.phase) * 0.22);
        _moteDummy.updateMatrix();
        motes.setMatrixAt(i, _moteDummy.matrix);
      }
      motes.instanceMatrix.needsUpdate = true;

      // Smooth camera preset / reset transitions
      if (state.resetNonce !== lastResetSeen) {
        lastResetSeen = state.resetNonce;
        state.cameraGoalPending = true;
      }
      if (state.cameraGoalPending) {
        const preset = CAMERA_PRESETS[state.cameraPreset];
        _goalPos.set(...preset.pos);
        _goalTarget.set(...preset.target);
        camera.position.lerp(_goalPos, 1 - Math.exp(-4.8 * dt));
        controls.target.lerp(_goalTarget, 1 - Math.exp(-4.8 * dt));
        if (
          camera.position.distanceTo(_goalPos) < 0.03 &&
          controls.target.distanceTo(_goalTarget) < 0.03
        ) {
          state.cameraGoalPending = false;
        }
      }

      controls.autoRotate = !isSoftwareGl && state.autoRotate && !state.cameraGoalPending;
      controls.update();

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(() => {
          tick(performance.now());
        });
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      snapshotHandlerRef.current = null;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      if (activeSync) {
        try {
          (renderer.getContext() as WebGL2RenderingContext).deleteSync(activeSync);
        } catch {
          // ignore if context already lost
        }
        activeSync = null;
      }
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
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
    setExploded(0);
    controlsStateRef.current.cameraGoalPending = true;
    controlsStateRef.current.resetNonce += 1;
  };

  return (
    <div className="relative h-[540px] sm:h-[620px] w-full overflow-hidden rounded-3xl border border-[#d89756]/35 bg-[#120408]">
      {webglError ? (
        <div className="flex h-full flex-col items-center justify-center p-8 text-center space-y-3">
          <Box className="h-9 w-9 text-[#eeb97a]" />
          <h3 className="text-sm font-bold text-[#fff4df]">3D Studio Unavailable</h3>
          <p className="max-w-sm text-xs text-[#cbbba2]">{webglError}</p>
        </div>
      ) : (
        <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
      )}

      {contextLost && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#120408]/95 p-6 text-center">
          <div className="space-y-2 max-w-sm">
            <Box className="mx-auto h-8 w-8 text-[#eeb97a]" />
            <p className="text-sm font-bold text-[#fff4df]">Restoring 3D Graphics Context…</p>
            <p className="text-xs text-[#cbbba2]">Your studio scene will resume automatically.</p>
          </div>
        </div>
      )}

      {/* Minimal top-left title badge — zero side-cards occluding center viewport */}
      <div className="pointer-events-none absolute top-4 left-4 z-10">
        <div className="rounded-xl border border-[#d89756]/35 bg-[rgba(25,5,11,0.88)] px-3.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#eeb97a]">
            Interactive 3D Lab
          </p>
          <p className="text-xs font-bold text-[#fff4df]" style={{ fontFamily: 'Cinzel, serif' }}>
            MomiCore Studio Stage
          </p>
        </div>
      </div>

      {/* Unified collapsible bottom control dock (solid rgba, zero backdrop-blur over WebGL) */}
      <div className="absolute bottom-3 left-3 right-3 z-10 flex justify-center pointer-events-none">
        <div className="pointer-events-auto w-full max-w-[940px] overflow-hidden rounded-2xl border border-[#d89756]/35 bg-[rgba(24,5,11,0.94)] shadow-2xl">
          <div className="flex items-center justify-between px-4 py-2">
            <button
              type="button"
              onClick={() => setDockOpen(prev => !prev)}
              className="flex items-center gap-2 text-[11px] font-semibold text-[#f7e7c4] hover:text-white"
            >
              <Palette className="h-3.5 w-3.5 text-[#eeb97a]" />
              <span>{dockOpen ? 'Hide Controls (H)' : 'Show Studio Controls (H)'}</span>
              {dockOpen ? (
                <ChevronDown className="h-3.5 w-3.5 text-[#eeb97a]" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5 text-[#eeb97a]" />
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => snapshotHandlerRef.current?.()}
                aria-label="Save PNG snapshot"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d89756]/30 bg-[#0e0306] px-2.5 py-1 text-[11px] font-semibold text-[#f7e7c4] hover:border-[#eeb97a]/65"
              >
                <Download className="h-3 w-3 text-[#eeb97a]" />
                <span>Snapshot</span>
              </button>
            </div>
          </div>

          {dockOpen && (
            <div className="grid grid-cols-1 gap-3 border-t border-[#d89756]/20 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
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
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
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
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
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

              {/* Exploded View Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-[#cbbba2]">
                  <span className="flex items-center gap-1.5">
                    <Layers className="h-3 w-3 text-[#eeb97a]" />
                    <span>Explode</span>
                  </span>
                  <span className="font-mono tabular-nums text-[#eeb97a]">
                    {Math.round(exploded * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={exploded}
                  onChange={e => setExploded(Number(e.target.value))}
                  aria-label="Exploded view separation"
                  className="mt-1 h-2 w-full cursor-pointer appearance-none rounded-lg bg-[#2a0a13] accent-[#eeb97a]"
                />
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
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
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
                    aria-label="Reset camera and layers"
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
