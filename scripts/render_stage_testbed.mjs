#!/usr/bin/env node
/**
 * DIR-STAGE-COMPOSITING-PODIUM-AND-BAG-ONLY-019 / 019B
 * Option 2: "Obsidian Lab & Volumetric Carrot Spot" — Zen Obsidian Podium Set + Hero ULTA Bag
 *
 * Composes strictly:
 *  - MasterStageOption2 (locked Obsidian Lab backdrop, 3-point studio rig, RoomEnvironment IBL, ACES + Bloom)
 *  - CircularHaloMirror (src/sub_assemblies/3d/CircularHaloMirror.tsx) @ [0.05, -0.95, -0.35], rot [0, 0, 0]
 *  - MatteBasaltPedestal (src/sub_assemblies/3d/MatteBasaltPedestal.tsx) @ [0.05, -0.95, 0.0], rot [0, 0, 0]
 *  - ObsidianIkebanaBranch (src/sub_assemblies/3d/ObsidianIkebanaBranch.tsx) @ [-0.82, -0.95, -0.12], rot [0, 0.26, 0]
 *  - Hero ULTA Shopping Bag (output/TASK_COSRX/sub_stage_burst_bag.png) @ [0.12, -0.67, 0.05], rot [0, -0.15, 0]
 *
 * Outputs: preview_master_stage_option2.png (1200x1200) at project root.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const STAGE_META_PATH = path.join(ROOT_DIR, 'src', 'sub_assemblies', 'stage', 'MasterStageOption2.meta.json');
const MIRROR_META_PATH = path.join(ROOT_DIR, 'src', 'sub_assemblies', '3d', 'CircularHaloMirror.meta.json');
const PEDESTAL_META_PATH = path.join(ROOT_DIR, 'src', 'sub_assemblies', '3d', 'MatteBasaltPedestal.meta.json');
const BRANCH_META_PATH = path.join(ROOT_DIR, 'src', 'sub_assemblies', '3d', 'ObsidianIkebanaBranch.meta.json');

const HERO_BAG_PNG_PATH = path.join(ROOT_DIR, 'output', 'TASK_COSRX', 'sub_stage_burst_bag.png');
const HERO_BAG_META_PATH = path.join(ROOT_DIR, 'output', 'TASK_COSRX', 'sub_stage_burst_bag.json');

const STAGE_CONFIG = JSON.parse(fs.readFileSync(STAGE_META_PATH, 'utf8'));
const MIRROR_META = JSON.parse(fs.readFileSync(MIRROR_META_PATH, 'utf8'));
const PEDESTAL_META = JSON.parse(fs.readFileSync(PEDESTAL_META_PATH, 'utf8'));
const BRANCH_META = JSON.parse(fs.readFileSync(BRANCH_META_PATH, 'utf8'));
const HERO_BAG_META = JSON.parse(fs.readFileSync(HERO_BAG_META_PATH, 'utf8'));

const ASSEMBLY_COORDS = {
  circularHaloMirror: {
    position: [0.05, -0.95, -0.35],
    rotation: [0, 0, 0],
  },
  matteBasaltPedestal: {
    position: [0.05, -0.95, 0.0],
    rotation: [0, 0, 0],
  },
  obsidianIkebanaBranch: {
    position: [-0.82, -0.95, -0.12],
    rotation: [0, 0.26, 0],
  },
  heroUltaShoppingBag: {
    position: [0.12, -0.67, 0.05],
    rotation: [0, -0.15, 0],
    scale: 1.0,
  },
};

const cliArgs = process.argv.slice(2);
const BACKGROUND_ONLY = cliArgs.includes('--background-only');
const outFlagIdx = cliArgs.indexOf('--out');
const OUTPUT_PNG_PATH =
  outFlagIdx !== -1 && cliArgs[outFlagIdx + 1]
    ? path.resolve(ROOT_DIR, cliArgs[outFlagIdx + 1])
    : path.join(ROOT_DIR, 'preview_master_stage_option2.png');

const WIDTH = STAGE_CONFIG.dimensions.width;
const HEIGHT = STAGE_CONFIG.dimensions.height;

function buildTestbedHtml() {
  const stageConfigJson = JSON.stringify(STAGE_CONFIG);
  const mirrorMetaJson = JSON.stringify(MIRROR_META);
  const pedestalMetaJson = JSON.stringify(PEDESTAL_META);
  const branchMetaJson = JSON.stringify(BRANCH_META);
  const heroBagMetaJson = JSON.stringify(HERO_BAG_META);
  const assemblyCoordsJson = JSON.stringify(ASSEMBLY_COORDS);
  const bgOnlyFlag = BACKGROUND_ONLY ? 'true' : 'false';

  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1200, initial-scale=1.0" />
  <title>MasterStageOption2 — Zen Obsidian Podium Set &amp; Hero ULTA Bag</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 1200px;
      height: 1200px;
      overflow: hidden;
      background: #121316;
      position: relative;
    }
    #stage-root {
      width: 1200px;
      height: 1200px;
      position: relative;
      overflow: hidden;
      background: radial-gradient(circle at 50% 52%, #22252A 0%, #17191D 52%, #121316 100%);
    }
    #webgl-canvas {
      position: absolute;
      inset: 0;
      width: 1200px;
      height: 1200px;
      display: block;
      z-index: 1;
    }
    #grain-overlay {
      position: absolute;
      inset: 0;
      width: 1200px;
      height: 1200px;
      z-index: 5;
      pointer-events: none;
      opacity: 0.02;
      mix-blend-mode: overlay;
    }
  </style>
  <script type="importmap">
  {
    "imports": {
      "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
    }
  }
  </script>
</head>
<body>
  <div id="stage-root">
    <canvas id="webgl-canvas" width="1200" height="1200"></canvas>
    <canvas id="grain-overlay" width="1200" height="1200"></canvas>
  </div>

  <script type="module">
    import * as THREE from 'three';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
    import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
    import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
    import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

    const STAGE_CONFIG = ${stageConfigJson};
    const MIRROR_META = ${mirrorMetaJson};
    const PEDESTAL_META = ${pedestalMetaJson};
    const BRANCH_META = ${branchMetaJson};
    const HERO_BAG_META = ${heroBagMetaJson};
    const ASSEMBLY_COORDS = ${assemblyCoordsJson};
    const BACKGROUND_ONLY = ${bgOnlyFlag};

    window.__STAGE_READY__ = false;
    window.__STAGE_ERROR__ = null;

    function clamp01(v) {
      if (!Number.isFinite(v)) return 0;
      return v < 0 ? 0 : v > 1 ? 1 : v;
    }

    function smoothstep(edge0, edge1, x) {
      const t = clamp01((x - edge0) / (edge1 - edge0));
      return t * t * (3 - 2 * t);
    }

    function ensureUv2(geometry) {
      const uv = geometry.getAttribute('uv');
      if (uv && !geometry.getAttribute('uv2')) {
        geometry.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uv.array), 2));
      }
      return geometry;
    }

    /**
     * Option 2 Backdrop Texture ("Obsidian Lab & Volumetric Carrot Spot")
     */
    function createOption2BackdropTexture() {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 1200;
      const ctx = canvas.getContext('2d');

      const baseGrad = ctx.createRadialGradient(600, 620, 40, 600, 620, 860);
      baseGrad.addColorStop(0.0, '#22252A');
      baseGrad.addColorStop(0.55, '#181A1E');
      baseGrad.addColorStop(1.0, '#121316');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, 1200, 1200);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.28;
      ctx.translate(600, 710);
      ctx.scale(1.48, 0.92);
      const podGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, 380);
      podGrad.addColorStop(0.0, 'rgba(242, 107, 28, 1.0)');
      podGrad.addColorStop(0.38, 'rgba(242, 107, 28, 0.62)');
      podGrad.addColorStop(0.72, 'rgba(242, 107, 28, 0.18)');
      podGrad.addColorStop(1.0, 'rgba(242, 107, 28, 0.0)');
      ctx.fillStyle = podGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 380, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const img = ctx.getImageData(0, 0, 1200, 1200);
      const data = img.data;
      let seed = 902107;
      for (let i = 0; i < data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const n = ((seed >>> 24) / 255 - 0.5) * 10.2;
        data[i] = Math.max(0, Math.min(255, data[i] + n));
        data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
        data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
      }
      ctx.putImageData(img, 0, 0);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
    }

    function populateGrainOverlay() {
      const grainCanvas = document.getElementById('grain-overlay');
      const ctx = grainCanvas.getContext('2d');
      const img = ctx.createImageData(1200, 1200);
      const d = img.data;
      let seed = 421337;
      for (let i = 0; i < d.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const v = (seed >>> 24) & 255;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    }

    /**
     * Prop 1: 3d.CircularHaloMirror
     * Mirrors src/sub_assemblies/3d/CircularHaloMirror.tsx (ground-pivot at [0, 0, 0], center at [0, 1.65, 0])
     */
    function buildCircularHaloMirror(progress = 0.85, radius = 1.65) {
      const root = new THREE.Group();
      root.name = 'CircularHaloMirror';

      const cssVars = MIRROR_META.cssVariables || {};
      const discColor = cssVars['--cap-mirror-disc'] || '#181A1F';
      const rimColor = cssVars['--cap-mirror-rim'] || '#E2E5EA';
      const discRoughness = parseFloat(cssVars['--cap-mirror-disc-roughness'] || '0.06');
      const discMetalness = parseFloat(cssVars['--cap-mirror-disc-metalness'] || '0.96');
      const rimRoughness = parseFloat(cssVars['--cap-mirror-rim-roughness'] || '0.10');
      const rimMetalness = parseFloat(cssVars['--cap-mirror-rim-metalness'] || '0.98');

      const ease = smoothstep(0.0, 1.0, clamp01(progress));

      const mirrorDiscGeo = ensureUv2(new THREE.CylinderGeometry(radius, radius, 0.035, 64));
      const bezelRimGeo = ensureUv2(new THREE.TorusGeometry(radius, 0.022, 16, 64));

      const discMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(discColor),
        metalness: discMetalness,
        roughness: THREE.MathUtils.lerp(Math.min(0.24, discRoughness + 0.1), discRoughness, ease),
        clearcoat: THREE.MathUtils.lerp(0.45, 1.0, ease),
        clearcoatRoughness: 0.04,
        reflectivity: 1.0,
        envMapIntensity: THREE.MathUtils.lerp(0.35, 1.45, ease),
      });

      const rimMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color(rimColor),
        metalness: rimMetalness,
        roughness: THREE.MathUtils.lerp(Math.min(0.24, rimRoughness + 0.08), rimRoughness, ease),
        envMapIntensity: THREE.MathUtils.lerp(0.55, 1.6, ease),
      });

      const discMesh = new THREE.Mesh(mirrorDiscGeo, discMaterial);
      discMesh.name = 'circular_halo_mirror_disc';
      discMesh.position.set(0, radius, 0);
      discMesh.rotation.set(Math.PI * 0.5, 0, 0);
      discMesh.receiveShadow = true;
      root.add(discMesh);

      const bezelMesh = new THREE.Mesh(bezelRimGeo, rimMaterial);
      bezelMesh.name = 'circular_halo_mirror_bezel';
      bezelMesh.position.set(0, radius, 0);
      bezelMesh.castShadow = true;
      root.add(bezelMesh);

      return root;
    }

    /**
     * Procedural fine mineral basalt micro-roughness texture
     * Mirrors src/sub_assemblies/3d/MatteBasaltPedestal.tsx
     */
    function createProceduralBasaltRoughnessTexture() {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(size, size);
      const data = img.data;
      let seed = 419283;
      for (let i = 0; i < data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const fine = (seed >>> 24) / 255;
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const pore = (seed >>> 24) / 255 > 0.94 ? 18 : 0;
        const val = Math.min(255, Math.round(210 + fine * 28 + pore));
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
        data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);

      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(4, 2);
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
      return tex;
    }

    /**
     * Prop 2: 3d.MatteBasaltPedestal
     * Mirrors src/sub_assemblies/3d/MatteBasaltPedestal.tsx (ground-pivot [0, 0, 0], top at y = 0.28)
     */
    function buildMatteBasaltPedestal(progress = 0.85) {
      const root = new THREE.Group();
      root.name = 'MatteBasaltPedestal';

      const cssVars = PEDESTAL_META.cssVariables || {};
      const pedestalColor = cssVars['--cap-pedestal-color'] || '#141518';
      const roughness = parseFloat(cssVars['--cap-pedestal-roughness'] || '0.85');
      const metalness = parseFloat(cssVars['--cap-pedestal-metalness'] || '0.04');
      const ease = smoothstep(0.0, 1.0, clamp01(progress));

      const roughnessMap = createProceduralBasaltRoughnessTexture();
      const bodyGeo = ensureUv2(new THREE.CylinderGeometry(1.1, 1.18, 0.28, 64));
      const chamferGeo = ensureUv2(new THREE.TorusGeometry(1.09, 0.018, 16, 64));

      const bodyMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color(pedestalColor),
        roughness,
        metalness,
        flatShading: false,
        roughnessMap,
        envMapIntensity: THREE.MathUtils.lerp(0.65, 1.0, ease),
      });

      const chamferMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color(pedestalColor),
        roughness: THREE.MathUtils.lerp(
          Math.min(1.0, roughness + 0.03),
          Math.max(0.68, roughness - 0.11),
          ease
        ),
        metalness,
        flatShading: false,
        roughnessMap,
        envMapIntensity: THREE.MathUtils.lerp(0.7, 1.15, ease),
      });

      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMaterial);
      bodyMesh.name = 'basalt_pedestal_body';
      bodyMesh.position.set(0, 0.14, 0);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      root.add(bodyMesh);

      const chamferMesh = new THREE.Mesh(chamferGeo, chamferMaterial);
      chamferMesh.name = 'basalt_pedestal_top_chamfer';
      chamferMesh.position.set(0, 0.28, 0);
      chamferMesh.rotation.set(Math.PI * 0.5, 0, 0);
      chamferMesh.castShadow = true;
      chamferMesh.receiveShadow = true;
      root.add(chamferMesh);

      return root;
    }

    /**
     * Prop 3: 3d.ObsidianIkebanaBranch helpers
     * Mirrors src/sub_assemblies/3d/ObsidianIkebanaBranch.tsx
     */
    function sampleCurveAtY(curve, targetY) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) * 0.5;
        const p = curve.getPointAt(mid);
        if (p.y < targetY) lo = mid;
        else hi = mid;
      }
      const u = (lo + hi) * 0.5;
      return { u, point: curve.getPointAt(u) };
    }

    function createTaperedTube(curve, baseRadius, tipRadius, segments = 48, radialSegments = 14) {
      const safeSegments = Math.max(8, Math.floor(segments));
      const safeRadial = Math.max(6, Math.floor(radialSegments));
      const frames = curve.computeFrenetFrames(safeSegments, false);

      const tipCapRings = 3;
      const totalRings = safeSegments + 1 + tipCapRings;
      const ringStride = safeRadial + 1;

      const positions = [];
      const normals = [];
      const uvs = [];
      const indices = [];

      const vertex = new THREE.Vector3();
      const normal = new THREE.Vector3();
      const P = new THREE.Vector3();

      for (let i = 0; i <= safeSegments; i++) {
        const u = i / safeSegments;
        curve.getPointAt(u, P);
        const N = frames.normals[i];
        const B = frames.binormals[i];
        const taperEase = Math.pow(u, 0.92);
        const radius = THREE.MathUtils.lerp(baseRadius, tipRadius, taperEase);

        for (let j = 0; j <= safeRadial; j++) {
          const v = (j / safeRadial) * Math.PI * 2;
          const sin = Math.sin(v);
          const cos = -Math.cos(v);

          normal.x = cos * N.x + sin * B.x;
          normal.y = cos * N.y + sin * B.y;
          normal.z = cos * N.z + sin * B.z;
          normal.normalize();

          vertex.x = P.x + radius * normal.x;
          vertex.y = P.y + radius * normal.y;
          vertex.z = P.z + radius * normal.z;

          positions.push(vertex.x, vertex.y, vertex.z);
          normals.push(normal.x, normal.y, normal.z);
          uvs.push(u, j / safeRadial);
        }
      }

      const endPoint = curve.getPointAt(1);
      const endTangent = frames.tangents[safeSegments].clone().normalize();
      const endN = frames.normals[safeSegments];
      const endB = frames.binormals[safeSegments];

      for (let c = 1; c <= tipCapRings; c++) {
        const phi = (c / tipCapRings) * (Math.PI * 0.5);
        const ringRadius = Math.cos(phi) * tipRadius;
        const axialOffset = Math.sin(phi) * tipRadius * 1.15;

        for (let j = 0; j <= safeRadial; j++) {
          const v = (j / safeRadial) * Math.PI * 2;
          const sin = Math.sin(v);
          const cos = -Math.cos(v);

          const radialX = cos * endN.x + sin * endB.x;
          const radialY = cos * endN.y + sin * endB.y;
          const radialZ = cos * endN.z + sin * endB.z;

          normal
            .set(
              radialX * Math.cos(phi) + endTangent.x * Math.sin(phi),
              radialY * Math.cos(phi) + endTangent.y * Math.sin(phi),
              radialZ * Math.cos(phi) + endTangent.z * Math.sin(phi)
            )
            .normalize();

          vertex.set(
            endPoint.x + radialX * ringRadius + endTangent.x * axialOffset,
            endPoint.y + radialY * ringRadius + endTangent.y * axialOffset,
            endPoint.z + radialZ * ringRadius + endTangent.z * axialOffset
          );

          positions.push(vertex.x, vertex.y, vertex.z);
          normals.push(normal.x, normal.y, normal.z);
          uvs.push(1.0, j / safeRadial);
        }
      }

      for (let i = 0; i < totalRings - 1; i++) {
        for (let j = 0; j < safeRadial; j++) {
          const a = i * ringStride + j;
          const b = (i + 1) * ringStride + j;
          const c = (i + 1) * ringStride + (j + 1);
          const d = i * ringStride + (j + 1);
          indices.push(a, b, d, b, c, d);
        }
      }

      const baseCenterIndex = positions.length / 3;
      const startPoint = curve.getPointAt(0);
      const startNegTangent = frames.tangents[0].clone().negate().normalize();
      positions.push(startPoint.x, startPoint.y, startPoint.z);
      normals.push(startNegTangent.x, startNegTangent.y, startNegTangent.z);
      uvs.push(0, 0.5);

      const baseRingStart = positions.length / 3;
      const startN = frames.normals[0];
      const startB = frames.binormals[0];
      for (let j = 0; j <= safeRadial; j++) {
        const v = (j / safeRadial) * Math.PI * 2;
        const sin = Math.sin(v);
        const cos = -Math.cos(v);
        const rx = cos * startN.x + sin * startB.x;
        const ry = cos * startN.y + sin * startB.y;
        const rz = cos * startN.z + sin * startB.z;

        positions.push(
          startPoint.x + baseRadius * rx,
          startPoint.y + baseRadius * ry,
          startPoint.z + baseRadius * rz
        );
        normals.push(startNegTangent.x, startNegTangent.y, startNegTangent.z);
        uvs.push(0, j / safeRadial);
      }
      for (let j = 0; j < safeRadial; j++) {
        indices.push(baseCenterIndex, baseRingStart + j + 1, baseRingStart + j);
      }

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geometry.setAttribute('uv2', new THREE.Float32BufferAttribute(new Float32Array(uvs), 2));
      geometry.setIndex(indices);
      return geometry;
    }

    function mergeIndexedGeometries(geometries) {
      let totalVertices = 0;
      let totalIndices = 0;
      for (const geo of geometries) {
        const pos = geo.getAttribute('position');
        const idx = geo.getIndex();
        if (!pos || !idx) continue;
        totalVertices += pos.count;
        totalIndices += idx.count;
      }

      const mergedPositions = new Float32Array(totalVertices * 3);
      const mergedNormals = new Float32Array(totalVertices * 3);
      const mergedUvs = new Float32Array(totalVertices * 2);
      const mergedUv2s = new Float32Array(totalVertices * 2);
      const mergedIndices = new Uint32Array(totalIndices);

      let vertexOffset = 0;
      let indexOffset = 0;
      for (const geo of geometries) {
        const pos = geo.getAttribute('position');
        const norm = geo.getAttribute('normal');
        const uv = geo.getAttribute('uv');
        const uv2 = geo.getAttribute('uv2') ?? uv;
        const idx = geo.getIndex();
        if (!pos || !norm || !uv || !uv2 || !idx) continue;

        mergedPositions.set(pos.array, vertexOffset * 3);
        mergedNormals.set(norm.array, vertexOffset * 3);
        mergedUvs.set(uv.array, vertexOffset * 2);
        mergedUv2s.set(uv2.array, vertexOffset * 2);

        const idxArr = idx.array;
        for (let i = 0; i < idxArr.length; i++) {
          mergedIndices[indexOffset + i] = idxArr[i] + vertexOffset;
        }
        vertexOffset += pos.count;
        indexOffset += idx.count;
      }

      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(mergedPositions, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(mergedNormals, 3));
      merged.setAttribute('uv', new THREE.BufferAttribute(mergedUvs, 2));
      merged.setAttribute('uv2', new THREE.BufferAttribute(mergedUv2s, 2));
      merged.setIndex(new THREE.BufferAttribute(mergedIndices, 1));
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      return merged;
    }

    function buildObsidianIkebanaBranch(progress = 0.85, trunkSegments = 52, radialSegments = 14) {
      const root = new THREE.Group();
      root.name = 'ObsidianIkebanaBranch';

      const cssVars = BRANCH_META.cssVariables || {};
      const obsidianColor = cssVars['--cap-obsidian-color'] || '#08090C';
      const roughness = parseFloat(cssVars['--cap-obsidian-roughness'] || '0.14');
      const metalness = parseFloat(cssVars['--cap-obsidian-metalness'] || '0.20');
      const ior = parseFloat(cssVars['--cap-obsidian-ior'] || '1.58');

      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.0, 0.0, 0.0),
        new THREE.Vector3(0.1, 0.5, -0.05),
        new THREE.Vector3(0.35, 1.1, -0.1),
        new THREE.Vector3(0.5, 1.45, 0.05),
      ]);
      const trunkBaseR = 0.035;
      const trunkTipR = 0.015;
      const trunkRadiusAt = (u) => THREE.MathUtils.lerp(trunkBaseR, trunkTipR, Math.pow(u, 0.92));

      const lowerJoin = sampleCurveAtY(trunkCurve, 0.35);
      const lowerTarget = new THREE.Vector3(-0.1, 0.55, 0.2);
      const lowerMid = lowerJoin.point
        .clone()
        .lerp(lowerTarget, 0.52)
        .add(new THREE.Vector3(-0.045, 0.035, 0.055));
      const lowerCurve = new THREE.CatmullRomCurve3([lowerJoin.point.clone(), lowerMid, lowerTarget]);

      const midJoin = sampleCurveAtY(trunkCurve, 0.75);
      const midTarget = new THREE.Vector3(0.2, 0.95, -0.25);
      const midMid = midJoin.point
        .clone()
        .lerp(midTarget, 0.5)
        .add(new THREE.Vector3(-0.035, 0.055, -0.065));
      const midCurve = new THREE.CatmullRomCurve3([midJoin.point.clone(), midMid, midTarget]);

      const upperJoin = sampleCurveAtY(trunkCurve, 1.2);
      const upperTarget = new THREE.Vector3(0.6, 1.35, 0.25);
      const upperMid = upperJoin.point
        .clone()
        .lerp(upperTarget, 0.5)
        .add(new THREE.Vector3(0.045, 0.045, 0.06));
      const upperCurve = new THREE.CatmullRomCurve3([upperJoin.point.clone(), upperMid, upperTarget]);

      const sproutSegments = Math.max(16, Math.round(trunkSegments * 0.55));
      const partGeometries = [
        createTaperedTube(trunkCurve, trunkBaseR, trunkTipR, trunkSegments, radialSegments),
        createTaperedTube(
          lowerCurve,
          Math.max(0.018, trunkRadiusAt(lowerJoin.u) * 0.78),
          0.012,
          sproutSegments,
          radialSegments
        ),
        createTaperedTube(
          midCurve,
          Math.max(0.015, trunkRadiusAt(midJoin.u) * 0.78),
          0.01,
          sproutSegments,
          radialSegments
        ),
        createTaperedTube(
          upperCurve,
          Math.max(0.013, trunkRadiusAt(upperJoin.u) * 0.8),
          0.008,
          sproutSegments,
          radialSegments
        ),
      ];
      const unifiedGeo = mergeIndexedGeometries(partGeometries);
      for (const p of partGeometries) p.dispose();

      const p = clamp01(progress);
      const sweepEase = smoothstep(0.0, 1.0, p);
      const sheenWave = Math.sin(p * Math.PI);

      const obsidianMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(obsidianColor),
        roughness,
        metalness,
        clearcoat: 1.0,
        clearcoatRoughness: THREE.MathUtils.lerp(0.13, 0.06, sweepEase * 0.7 + sheenWave * 0.3),
        ior,
        reflectivity: 0.92,
        specularIntensity: THREE.MathUtils.lerp(0.85, 1.35, sweepEase * 0.65 + sheenWave * 0.35),
        envMapIntensity: THREE.MathUtils.lerp(0.75, 1.5, sweepEase),
      });

      const branchMesh = new THREE.Mesh(unifiedGeo, obsidianMaterial);
      branchMesh.name = 'obsidian_ikebana_unified_branch';
      branchMesh.castShadow = true;
      branchMesh.receiveShadow = true;
      branchMesh.rotation.y = THREE.MathUtils.degToRad(3.5) * (sweepEase - 0.5);
      branchMesh.rotation.z = THREE.MathUtils.degToRad(1.2) * Math.sin(p * Math.PI);
      root.add(branchMesh);

      return root;
    }

    /**
     * Hero Prop: Intact ULTA Shopping Bag Assembly (output/TASK_COSRX/sub_stage_burst_bag.png)
     * Grounded strictly so pixel row bag_geometry.base_y (1060 / 1200) sits flush at local y = 0.0,
     * paired with a soft elliptical contact shadow on the basalt pedestal surface.
     */
    async function buildHeroUltaShoppingBag() {
      const root = new THREE.Group();
      root.name = 'HeroUltaShoppingBag';

      const textureLoader = new THREE.TextureLoader();
      const bagTex = await textureLoader.loadAsync('/assets/hero_ulta_bag.png');
      bagTex.colorSpace = THREE.SRGBColorSpace;
      bagTex.anisotropy = 8;
      bagTex.needsUpdate = true;

      const canvasH = HERO_BAG_META?.canvas?.height ?? 1200;
      const baseY = HERO_BAG_META?.bag_geometry?.base_y ?? 1060;

      // Proportional world size: 1200px -> 2.35 world units
      // Bag base (~720px) => ~1.41 units (sits cleanly inside 2.20-wide basalt pedestal top)
      const planeSize = 2.35;
      const bagGeo = new THREE.PlaneGeometry(planeSize, planeSize);
      const bagMat = new THREE.MeshBasicMaterial({
        map: bagTex,
        transparent: true,
        alphaTest: 0.01,
        depthWrite: true,
        toneMapped: true,
        side: THREE.DoubleSide,
      });

      const bagMesh = new THREE.Mesh(bagGeo, bagMat);
      bagMesh.name = 'hero_ulta_shopping_bag_plane';
      // Exact vertical grounding: aligns pixel row baseY (1060) strictly to local y = 0.0
      bagMesh.position.set(0, planeSize * (baseY / canvasH - 0.5), 0);
      bagMesh.renderOrder = 2;
      root.add(bagMesh);

      // Soft contact shadow directly beneath the bag base on the basalt pedestal surface
      const contactShadowMat = new THREE.ShaderMaterial({
        vertexShader: \`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        \`,
        fragmentShader: \`
          varying vec2 vUv;
          void main() {
            vec2 c = (vUv - 0.5) * 2.0;
            float dist = length(c * vec2(1.0, 1.35));
            float coreAo = exp(-dist * dist * 6.2) * 0.72;
            float penumbra = exp(-dist * dist * 2.1) * 0.34;
            float alpha = clamp(coreAo + penumbra, 0.0, 0.85) * smoothstep(1.0, 0.55, dist);
            gl_FragColor = vec4(0.02, 0.022, 0.028, alpha);
          }
        \`,
        transparent: true,
        depthWrite: false,
      });
      const contactShadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.82), contactShadowMat);
      contactShadowMesh.name = 'hero_ulta_bag_contact_shadow';
      contactShadowMesh.rotation.x = -Math.PI * 0.5;
      contactShadowMesh.position.set(0, 0.004, 0.02);
      contactShadowMesh.renderOrder = 1;
      root.add(contactShadowMesh);

      return root;
    }

    async function init() {
      try {
        populateGrainOverlay();

        const canvas = document.getElementById('webgl-canvas');
        const renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });
        renderer.setSize(1200, 1200, false);
        renderer.setPixelRatio(1);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        const { camera: camCfg, lightingRig, postProcessing } = STAGE_CONFIG;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = postProcessing.toneMappingExposure;

        canvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          window.__STAGE_ERROR__ = 'WebGL context lost';
        });

        const scene = new THREE.Scene();
        scene.background = createOption2BackdropTexture();

        // Studio environment map for mirror & obsidian specular reflections
        const pmremGenerator = new THREE.PMREMGenerator(renderer);
        const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = envTex;

        const camera = new THREE.PerspectiveCamera(camCfg.fov, 1.0, camCfg.near, camCfg.far);
        camera.position.set(camCfg.position[0], camCfg.position[1], camCfg.position[2]);
        camera.lookAt(camCfg.lookAt[0], camCfg.lookAt[1], camCfg.lookAt[2]);

        // Locked MasterStageOption2 3-Point Studio Lighting Rig + Carrot Spot
        scene.add(new THREE.AmbientLight(lightingRig.ambient.color, lightingRig.ambient.intensity));

        const keyLight = new THREE.DirectionalLight(
          lightingRig.keyDirectional.color,
          lightingRig.keyDirectional.intensity
        );
        keyLight.position.set(...lightingRig.keyDirectional.position);
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(1024, 1024);
        keyLight.shadow.bias = -0.0004;
        scene.add(keyLight);

        const coolRim = new THREE.DirectionalLight(
          lightingRig.rimDirectional.color,
          lightingRig.rimDirectional.intensity
        );
        coolRim.position.set(...lightingRig.rimDirectional.position);
        scene.add(coolRim);

        const carrotSpotLight = new THREE.PointLight(
          lightingRig.carrotSpotPoint.color,
          lightingRig.carrotSpotPoint.intensity,
          lightingRig.carrotSpotPoint.distance,
          lightingRig.carrotSpotPoint.decay
        );
        carrotSpotLight.position.set(...lightingRig.carrotSpotPoint.position);
        scene.add(carrotSpotLight);

        if (!BACKGROUND_ONLY) {
          // 1. Mount CircularHaloMirror
          const haloMirror = buildCircularHaloMirror(0.85, 1.65);
          haloMirror.position.set(...ASSEMBLY_COORDS.circularHaloMirror.position);
          haloMirror.rotation.set(...ASSEMBLY_COORDS.circularHaloMirror.rotation);
          scene.add(haloMirror);

          // 2. Mount MatteBasaltPedestal (top surface at y = -0.95 + 0.28 = -0.67)
          const basaltPedestal = buildMatteBasaltPedestal(0.85);
          basaltPedestal.position.set(...ASSEMBLY_COORDS.matteBasaltPedestal.position);
          basaltPedestal.rotation.set(...ASSEMBLY_COORDS.matteBasaltPedestal.rotation);
          scene.add(basaltPedestal);

          // 3. Mount ObsidianIkebanaBranch
          const ikebanaBranch = buildObsidianIkebanaBranch(0.85);
          ikebanaBranch.position.set(...ASSEMBLY_COORDS.obsidianIkebanaBranch.position);
          ikebanaBranch.rotation.set(...ASSEMBLY_COORDS.obsidianIkebanaBranch.rotation);
          scene.add(ikebanaBranch);

          // 4. Mount Intact Hero ULTA Shopping Bag flush on basalt pedestal top (y = -0.67)
          const heroBag = await buildHeroUltaShoppingBag();
          heroBag.position.set(...ASSEMBLY_COORDS.heroUltaShoppingBag.position);
          heroBag.rotation.set(...ASSEMBLY_COORDS.heroUltaShoppingBag.rotation);
          heroBag.scale.setScalar(ASSEMBLY_COORDS.heroUltaShoppingBag.scale);
          scene.add(heroBag);
        }

        // Locked MasterStageOption2 Selective HDR Bloom
        const composer = new EffectComposer(renderer);
        composer.addPass(new RenderPass(scene, camera));
        const bloomPass = new UnrealBloomPass(
          new THREE.Vector2(1200, 1200),
          postProcessing.bloom.strength,
          postProcessing.bloom.radius,
          postProcessing.bloom.threshold
        );
        composer.addPass(bloomPass);
        composer.addPass(new OutputPass());

        // Render multiple frames to settle buffers
        for (let i = 0; i < 4; i++) {
          composer.render();
          await new Promise((r) => requestAnimationFrame(r));
        }

        window.__STAGE_READY__ = true;
      } catch (err) {
        window.__STAGE_ERROR__ = err?.stack || err?.message || String(err);
        console.error(window.__STAGE_ERROR__);
      }
    }

    init();
  </script>
</body>
</html>`;
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error(`Invalid PNG file: ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

async function main() {
  if (!fs.existsSync(HERO_BAG_PNG_PATH)) {
    throw new Error(`Hero ULTA bag asset missing: ${HERO_BAG_PNG_PATH}`);
  }

  const html = buildTestbedHtml();
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (req.url === '/assets/hero_ulta_bag.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      fs.createReadStream(HERO_BAG_PNG_PATH).pipe(res);
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/`;

  const errors = [];
  const browser = await chromium.launch({
    headless: true,
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
    timeout: 20000,
  });

  try {
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(25000);

    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });
    page.on('requestfailed', (req) => {
      errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText || 'unknown'})`);
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForFunction(
      () => window.__STAGE_READY__ === true || window.__STAGE_ERROR__ !== null,
      { timeout: 25000 }
    );

    const stageError = await page.evaluate(() => window.__STAGE_ERROR__);
    if (stageError) {
      throw new Error(`Stage WebGL error: ${stageError}`);
    }
    if (errors.length > 0) {
      throw new Error(`Browser errors detected:\n${errors.join('\n')}`);
    }

    await page.screenshot({
      path: OUTPUT_PNG_PATH,
      type: 'png',
      clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT },
      timeout: 15000,
    });

    const dims = readPngDimensions(OUTPUT_PNG_PATH);
    if (dims.width !== WIDTH || dims.height !== HEIGHT) {
      throw new Error(`Unexpected PNG dimensions: ${dims.width}x${dims.height} (expected ${WIDTH}x${HEIGHT})`);
    }

    console.log(`[OK] Rendered MasterStageOption2 Podium + Hero Bag -> ${OUTPUT_PNG_PATH} (${dims.width}x${dims.height})`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
