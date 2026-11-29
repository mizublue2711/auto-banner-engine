#!/usr/bin/env node
/**
 * DIR-ASSEMBLE-TESTBED-STAGE-OPTION2-010
 * Option 2: "Obsidian Lab & Volumetric Carrot Spot" Integrated 3D Stage Testbed
 *
 * Composes:
 *  - Option 2 Backdrop: #22252A -> #121316 Obsidian Lab gradient + #F26B1C (0.28 screen)
 *    volumetric radial ellipse glow pod + 2% micro-grain anti-banding overlay
 *  - 3D_LIQUID_CHROME_HEADLINE: output/TASK_COSRX/10a_headline_3d_liquid_metal.png (top-center)
 *  - 3D_FROSTED_METRIC_CAPSULE: src/sub_assemblies/3d/FrostedMetricCapsule.tsx ("30%", center-left)
 *  - 3D_FROSTED_STAGE_CAPSULE_PROP: src/sub_assemblies/3d/FrostedStageCapsule.tsx (floating center-right)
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

const HEADLINE_PNG_PATH = path.join(ROOT_DIR, 'output', 'TASK_COSRX', '10a_headline_3d_liquid_metal.png');
const STAGE_META_PATH = path.join(ROOT_DIR, 'src', 'sub_assemblies', 'stage', 'MasterStageOption2.meta.json');
const STAGE_CONFIG = JSON.parse(fs.readFileSync(STAGE_META_PATH, 'utf8'));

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
  const bgOnlyFlag = BACKGROUND_ONLY ? 'true' : 'false';
  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=1200, initial-scale=1.0" />
  <title>Option 2 Stage Testbed — Obsidian Lab & Volumetric Carrot Spot</title>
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
    /* Top-center 3D Liquid Chrome Headline ("BLACK FRIDAY") */
    #headline-layer {
      position: absolute;
      top: 66px;
      left: 50%;
      transform: translateX(-50%);
      width: 1050px;
      z-index: 3;
      pointer-events: none;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    #headline-underglow {
      position: absolute;
      top: 52%;
      left: 50%;
      transform: translate(-50%, -25%);
      width: 820px;
      height: 140px;
      background: radial-gradient(ellipse at center, rgba(242, 107, 28, 0.24) 0%, rgba(242, 107, 28, 0.08) 45%, rgba(242, 107, 28, 0) 76%);
      mix-blend-mode: screen;
      filter: blur(22px);
      z-index: 2;
      pointer-events: none;
    }
    #headline-img {
      width: 100%;
      height: auto;
      display: block;
      position: relative;
      z-index: 3;
      filter: drop-shadow(0 18px 28px rgba(0, 0, 0, 0.65));
    }
    /* 2% micro-grain anti-banding overlay */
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
    <div id="headline-layer" style="display: ${BACKGROUND_ONLY ? 'none' : 'flex'}">
      <div id="headline-underglow"></div>
      <img id="headline-img" src="/assets/headline.png" alt="BLACK FRIDAY 3D Liquid Chrome Headline" />
    </div>
    <canvas id="grain-overlay" width="1200" height="1200"></canvas>
  </div>

  <script type="module">
    import * as THREE from 'three';
    import { FontLoader } from 'three/addons/loaders/FontLoader.js';
    import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
    import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
    import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
    import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
    import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
    import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

    const STAGE_CONFIG = ${stageConfigJson};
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
    function easeInOutCubic(t) {
      const x = clamp01(t);
      return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    }
    function elasticDrift(t, phaseOffset) {
      const x = clamp01(t);
      const envelope = Math.sin(x * Math.PI);
      const oscillation = Math.sin(x * Math.PI * 2.5 + phaseOffset) * Math.exp(-1.35 * x);
      return envelope * 0.65 + oscillation * 0.45;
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
     * Bound directly to scene.background so transmissive frosted glass physically
     * refracts the #22252A -> #121316 slate and #F26B1C (0.28 screen) glow pod.
     */
    function createOption2BackdropTexture() {
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 1200;
      const ctx = canvas.getContext('2d');

      // 1. Base Obsidian Lab radial gradient: center #22252A -> outer #121316
      const baseGrad = ctx.createRadialGradient(600, 620, 40, 600, 620, 860);
      baseGrad.addColorStop(0.0, '#22252A');
      baseGrad.addColorStop(0.55, '#181A1E');
      baseGrad.addColorStop(1.0, '#121316');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, 1200, 1200);

      // 2. Hero Glow Pod: #F26B1C at 0.28 opacity, screen blend mode, soft volumetric radial ellipse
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

      // 3. Subtle 2% micro-grain anti-banding pass
      const img = ctx.getImageData(0, 0, 1200, 1200);
      const data = img.data;
      let seed = 902107;
      for (let i = 0; i < data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const n = ((seed >>> 24) / 255 - 0.5) * 10.2; // ~2% amplitude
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

    function createProceduralFrostedRoughnessTexture(minVal, span, repeatCount) {
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(size, size);
      const data = img.data;
      let seed = 133742;
      for (let i = 0; i < data.length; i += 4) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const grain = (seed >>> 24) / 255;
        const val = Math.round(minVal + grain * span);
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
        data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(canvas);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatCount, repeatCount);
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
      return tex;
    }

    function offsetContourPoints(rawPoints, insetDelta, isHole) {
      const pts = [];
      for (const p of rawPoints) {
        if (pts.length === 0 || pts[pts.length - 1].distanceToSquared(p) > 1e-10) {
          pts.push(p.clone());
        }
      }
      if (pts.length > 1 && pts[0].distanceToSquared(pts[pts.length - 1]) < 1e-10) {
        pts.pop();
      }
      if (pts.length < 3) return pts;

      const isCW = THREE.ShapeUtils.isClockWise(pts);
      const useRightNormal = isHole ? !isCW : isCW;
      const n = pts.length;
      const edgeNormals = new Array(n);
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        edgeNormals[i] = new THREE.Vector2(
          useRightNormal ? dy / len : -dy / len,
          useRightNormal ? -dx / len : dx / len
        );
      }

      const offsetPts = new Array(n);
      for (let i = 0; i < n; i++) {
        const nPrev = edgeNormals[(i - 1 + n) % n];
        const nNext = edgeNormals[i];
        const bx = nPrev.x + nNext.x;
        const by = nPrev.y + nNext.y;
        const bLen = Math.hypot(bx, by);
        let ox, oy;
        if (bLen < 1e-5) {
          ox = nNext.x * insetDelta;
          oy = nNext.y * insetDelta;
        } else {
          const ux = bx / bLen;
          const uy = by / bLen;
          const denom = Math.max(0.45, ux * nNext.x + uy * nNext.y);
          const scale = insetDelta / denom;
          ox = ux * scale;
          oy = uy * scale;
        }
        offsetPts[i] = new THREE.Vector2(pts[i].x + ox, pts[i].y + oy);
      }

      const cleaned = [];
      for (let i = 0; i < n; i++) {
        const prevOrig = pts[(i - 1 + n) % n];
        const currOrig = pts[i];
        const nextOrig = pts[(i + 1) % n];
        const prevOff = offsetPts[(i - 1 + n) % n];
        const currOff = offsetPts[i];
        const nextOff = offsetPts[(i + 1) % n];

        const origDotNext =
          (nextOrig.x - currOrig.x) * (nextOff.x - currOff.x) +
          (nextOrig.y - currOrig.y) * (nextOff.y - currOff.y);
        const origDotPrev =
          (currOrig.x - prevOrig.x) * (currOff.x - prevOff.x) +
          (currOrig.y - prevOrig.y) * (currOff.y - prevOff.y);

        if (origDotNext < 0 && origDotPrev < 0) continue;
        if (cleaned.length === 0 || cleaned[cleaned.length - 1].distanceToSquared(currOff) > 1e-8) {
          cleaned.push(currOff);
        }
      }
      return cleaned.length >= 3 ? cleaned : offsetPts;
    }

    function createInsetGlyphShapes(boldShapes, insetDelta, curveSegments = 28) {
      return boldShapes.map((shape) => {
        const extracted = shape.extractPoints(curveSegments);
        const insetOuterPts = offsetContourPoints(extracted.shape, insetDelta, false);
        const insetShape = new THREE.Shape(insetOuterPts);
        for (const holePts of extracted.holes) {
          const insetHolePts = offsetContourPoints(holePts, insetDelta, true);
          if (insetHolePts.length >= 3) {
            insetShape.holes.push(new THREE.Path(insetHolePts));
          }
        }
        return insetShape;
      });
    }

    function createSerumDropletGeometry(radius = 0.118, height = 0.26) {
      const points = [];
      const segments = 28;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const y = (t - 0.42) * height;
        const bulb = Math.sin(Math.pow(t, 0.72) * Math.PI);
        const taper = 1.0 - 0.42 * Math.pow(t, 1.6);
        const r = Math.max(0.0008, radius * bulb * taper);
        points.push(new THREE.Vector2(r, y));
      }
      const geo = new THREE.LatheGeometry(points, 36);
      geo.computeVertexNormals();
      return ensureUv2(geo);
    }

    /**
     * Sub-Assembly 1: 3D_FROSTED_METRIC_CAPSULE ("30%")
     * Faithfully mirrors src/sub_assemblies/3d/FrostedMetricCapsule.tsx
     */
    function buildFrostedMetricCapsule(font, progress = 0.72) {
      const root = new THREE.Group();
      root.name = 'FrostedMetricCapsule';

      const rig = new THREE.Group();
      root.add(rig);

      const phase1 = smoothstep(0.0, 0.5, progress);
      const phase2 = clamp01((progress - 0.5) / 0.5);
      const tiltEase = easeInOutCubic(phase2);

      // Layer 1: Pure White-Hot Incandescent Filament Core (#FFFFFF, toneMapped: false)
      // Solution A: Actor-only HDR gain tuned to 3.0 under frozen MasterStageOption2 bloom.
      const baseCoreColor = new THREE.Color('#FFFFFF');
      const hdrGain = THREE.MathUtils.lerp(0.95, 3.0, phase1);
      const innerCoreMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(
          baseCoreColor.r * hdrGain,
          baseCoreColor.g * hdrGain,
          baseCoreColor.b * hdrGain
        ),
        toneMapped: false,
        transparent: false,
        depthWrite: true,
      });

      // Layer 2: Frosted Milky Peach-White Glass Outer Shell (Solution A)
      const roughnessMap = createProceduralFrostedRoughnessTexture(234, 21, 4);
      const outerShellMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#FFE6D2'),
        transmission: 0.82,
        roughness: 0.34,
        roughnessMap,
        metalness: 0.0,
        ior: 1.47,
        thickness: 0.28,
        attenuationColor: new THREE.Color('#F26B1C'),
        attenuationDistance: THREE.MathUtils.lerp(1.25, 1.1, phase1),
        emissive: new THREE.Color('#F26B1C'),
        emissiveIntensity: THREE.MathUtils.lerp(0.06, 0.18, phase1),
        clearcoat: 0.35,
        clearcoatRoughness: 0.22,
        sheen: 0.65,
        sheenRoughness: 0.38,
        sheenColor: new THREE.Color('#FFFFFF'),
        specularIntensity: 1.0,
        specularColor: new THREE.Color('#FFFFFF'),
        envMapIntensity: 0.62,
        transparent: true,
        depthWrite: false,
      });

      // Cohesive frosted milky glass for '%' slash & serum droplets
      const percentShellMaterial = outerShellMaterial.clone();

      // Numerals "30"
      const chars = ['3', '0'];
      const fontSize = 0.94;
      const outerDepth = 0.58;
      const innerDepth = 0.14;
      const insetDelta = 0.044;
      const letterGap = 0.1;

      const rawEntries = chars.map((ch) => {
        const boldShapes = font.generateShapes(ch, fontSize);
        const rawOuterGeo = new THREE.ExtrudeGeometry(boldShapes, {
          depth: outerDepth,
          curveSegments: 28,
          bevelEnabled: true,
          bevelThickness: 0.12,
          bevelSize: 0.09,
          bevelOffset: 0,
          bevelSegments: 10,
        });
        rawOuterGeo.computeBoundingBox();
        const ob = rawOuterGeo.boundingBox;
        const outerWidth = ob.max.x - ob.min.x;
        const outerCx = (ob.min.x + ob.max.x) * 0.5;
        const outerCy = (ob.min.y + ob.max.y) * 0.5;
        rawOuterGeo.translate(-outerCx, -outerCy, 0);
        const outerGeo = toCreasedNormals(rawOuterGeo, THREE.MathUtils.degToRad(35));
        rawOuterGeo.dispose();
        ensureUv2(outerGeo);

        const insetShapes = createInsetGlyphShapes(boldShapes, insetDelta, 28);
        const innerGeo = new THREE.ExtrudeGeometry(insetShapes, {
          depth: innerDepth,
          curveSegments: 28,
          bevelEnabled: false,
        });
        innerGeo.translate(-outerCx, -outerCy, 0);
        innerGeo.computeVertexNormals();
        return { ch, outerGeo, innerGeo, width: outerWidth };
      });

      const totalGlyphWidth = rawEntries.reduce((a, e) => a + e.width, 0) + letterGap;
      const totalVisualWidth = totalGlyphWidth + 0.48;
      let cursorX = -totalVisualWidth * 0.5;

      const numeralsGroup = new THREE.Group();
      numeralsGroup.position.set(0, 0, -outerDepth * 0.5);
      numeralsGroup.scale.setScalar(THREE.MathUtils.lerp(0.98, 1.01, phase1));
      rig.add(numeralsGroup);

      const innerZOffset = (outerDepth - innerDepth) * 0.5;
      for (const item of rawEntries) {
        const xCenter = cursorX + item.width * 0.5;
        cursorX += item.width + letterGap;
        const g = new THREE.Group();
        g.name = 'metric_digit_' + item.ch;
        g.position.set(xCenter, 0, 0);

        const coreMesh = new THREE.Mesh(item.innerGeo, innerCoreMaterial);
        coreMesh.position.set(0, 0, innerZOffset);
        coreMesh.renderOrder = 1;
        g.add(coreMesh);

        const shellMesh = new THREE.Mesh(item.outerGeo, outerShellMaterial);
        shellMesh.renderOrder = 2;
        g.add(shellMesh);

        numeralsGroup.add(g);
      }

      // Superscript "%" assembly
      const percentGroup = new THREE.Group();
      percentGroup.name = 'metric_percent_assembly';
      percentGroup.position.set(cursorX + 0.18, 0.19, 0.0);
      rig.add(percentGroup);

      const slashGroup = new THREE.Group();
      slashGroup.rotation.set(0, 0, -0.56);
      const slashCoreMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.41, 14, 20), innerCoreMaterial);
      slashCoreMesh.renderOrder = 1;
      const slashShellMesh = new THREE.Mesh(ensureUv2(new THREE.CapsuleGeometry(0.068, 0.48, 18, 28)), percentShellMaterial);
      slashShellMesh.renderOrder = 2;
      slashGroup.add(slashCoreMesh);
      slashGroup.add(slashShellMesh);
      percentGroup.add(slashGroup);

      const dropletOuter = createSerumDropletGeometry(0.118, 0.26);
      const dropletCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.052, 0),
        new THREE.Vector3(0.008, 0.0, 0),
        new THREE.Vector3(0, 0.056, 0),
      ]);
      const dropletCoreTube = new THREE.TubeGeometry(dropletCurve, 20, 0.022, 16, false);

      // Upper droplet
      const upperDroplet = new THREE.Group();
      const upperCoreMesh = new THREE.Mesh(dropletCoreTube, innerCoreMaterial);
      upperCoreMesh.renderOrder = 1;
      const upperShellMesh = new THREE.Mesh(dropletOuter, percentShellMaterial);
      upperShellMesh.renderOrder = 2;
      upperDroplet.add(upperCoreMesh);
      upperDroplet.add(upperShellMesh);
      const uDriftY = elasticDrift(phase2, 0.0) * 0.085;
      const uDriftX = elasticDrift(phase2, Math.PI * 0.5) * 0.028;
      const uSquash = 1.0 + elasticDrift(phase2, Math.PI * 0.25) * 0.055;
      upperDroplet.position.set(-0.135 + uDriftX, 0.15 + uDriftY, 0.02);
      upperDroplet.rotation.z = uDriftX * 3.5;
      upperDroplet.scale.set(1 / Math.sqrt(uSquash), uSquash, 1 / Math.sqrt(uSquash));
      percentGroup.add(upperDroplet);

      // Lower droplet
      const lowerDroplet = new THREE.Group();
      const lowerCoreMesh = new THREE.Mesh(dropletCoreTube, innerCoreMaterial);
      lowerCoreMesh.renderOrder = 1;
      const lowerShellMesh = new THREE.Mesh(dropletOuter, percentShellMaterial);
      lowerShellMesh.renderOrder = 2;
      lowerDroplet.add(lowerCoreMesh);
      lowerDroplet.add(lowerShellMesh);
      const lDriftY = elasticDrift(phase2, Math.PI) * 0.075;
      const lDriftX = elasticDrift(phase2, Math.PI * 1.5) * 0.024;
      const lSquash = 1.0 + elasticDrift(phase2, Math.PI * 1.25) * 0.05;
      lowerDroplet.position.set(0.145 + lDriftX, -0.145 + lDriftY, 0.02);
      lowerDroplet.rotation.z = -lDriftX * 3.2;
      lowerDroplet.scale.set(1 / Math.sqrt(lSquash), lSquash, 1 / Math.sqrt(lSquash));
      percentGroup.add(lowerDroplet);

      // Apply 8-degree specular rim tilt
      rig.rotation.y = THREE.MathUtils.degToRad(8) * tiltEase;
      rig.rotation.x = THREE.MathUtils.degToRad(-2.2) * tiltEase;

      // Contact AO + Warm Amber Caustic Bounce Shadow Plane
      const contactMat = new THREE.ShaderMaterial({
        vertexShader: \`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        \`,
        fragmentShader: \`
          uniform vec3 uShadowColor;
          uniform vec3 uAmberColor;
          uniform float uBounceStrength;
          varying vec2 vUv;
          void main() {
            vec2 centered = (vUv - 0.5) * 2.0;
            float dist = length(centered * vec2(1.0, 1.45));
            float innerAo = exp(-dist * dist * 5.5) * 0.42;
            float outerPenumbra = exp(-dist * dist * 1.9) * 0.22;
            float aoAlpha = clamp(innerAo + outerPenumbra, 0.0, 0.65);
            float causticRing = exp(-pow(dist - 0.34, 2.0) * 9.0) * 0.32 * uBounceStrength;
            vec3 color = mix(uShadowColor, uAmberColor, clamp(causticRing * 2.1, 0.0, 0.72));
            float alpha = clamp(aoAlpha + causticRing * 0.55, 0.0, 0.75) * smoothstep(1.0, 0.65, dist);
            gl_FragColor = vec4(color, alpha);
          }
        \`,
        uniforms: {
          uShadowColor: { value: new THREE.Color('#1C0E05') },
          uAmberColor: { value: new THREE.Color('#FF7A33') },
          uBounceStrength: { value: THREE.MathUtils.lerp(0.2, 1.0, phase1) },
        },
        transparent: true,
        depthWrite: false,
      });
      const contactMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.35), contactMat);
      contactMesh.rotation.x = -Math.PI * 0.5;
      contactMesh.position.set(0, -0.80, 0);
      root.add(contactMesh);

      // Warm Amber Bounce Light (Solution A: 2.0 at full ignition)
      const bounceLight = new THREE.PointLight('#F26B1C', THREE.MathUtils.lerp(0.25, 2.0, phase1), 4.5, 2);
      bounceLight.position.set(0, 0.95, 0.45);
      root.add(bounceLight);

      root.userData.outerDepth = outerDepth;
      root.userData.bevelThickness = 0.12;
      return root;
    }

    /**
     * Sub-Assembly 2: 3D_FROSTED_STAGE_CAPSULE_PROP
     * Faithfully mirrors src/sub_assemblies/3d/FrostedStageCapsule.tsx
     */
    function buildFrostedStageCapsule(progress = 0.72) {
      const root = new THREE.Group();
      root.name = 'FrostedStageCapsule';

      const rig = new THREE.Group();
      root.add(rig);

      const phase1 = smoothstep(0.0, 0.5, progress);
      const phase2 = clamp01((progress - 0.5) / 0.5);
      const tiltEase = easeInOutCubic(phase2);

      // 1. Volumetric Amber Neon Core ShaderMaterial
      const amberCoreMat = new THREE.ShaderMaterial({
        vertexShader: \`
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          varying vec3 vLocalPos;
          void main() {
            vLocalPos = position;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        \`,
        fragmentShader: \`
          uniform vec3 uAmberColor;
          uniform vec3 uDeepAmberColor;
          uniform float uIntensity;
          uniform float uScatter;
          varying vec3 vNormalView;
          varying vec3 vViewDir;
          varying vec3 vLocalPos;
          void main() {
            float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
            float coreHotspot = pow(ndotv, 1.25);
            float rimGlow = pow(1.0 - ndotv, 2.2);
            float verticalGrad = smoothstep(-1.1, 1.1, vLocalPos.y) * 0.2 + 0.9;
            vec3 baseCol = mix(uDeepAmberColor, uAmberColor, coreHotspot);
            vec3 whiteHotCenter = mix(baseCol, vec3(1.0, 0.9, 0.72), coreHotspot * 0.42 * uScatter);
            vec3 finalCol = (whiteHotCenter + uAmberColor * rimGlow * 0.55) * uIntensity * verticalGrad;
            float alpha = clamp(0.72 + coreHotspot * 0.28, 0.0, 1.0);
            gl_FragColor = vec4(finalCol, alpha);
          }
        \`,
        uniforms: {
          uAmberColor: { value: new THREE.Color('#F26B1C') },
          uDeepAmberColor: { value: new THREE.Color('#F37830') },
          uIntensity: { value: THREE.MathUtils.lerp(0.45, 2.15, phase1) },
          uScatter: { value: THREE.MathUtils.lerp(0.2, 1.0, phase1) },
        },
        transparent: true,
        depthWrite: true,
        toneMapped: false,
      });

      const innerChamberGeo = new THREE.CapsuleGeometry(0.34, 0.98, 20, 40);
      innerChamberGeo.scale(1.0, 1.0, 0.58);
      ensureUv2(innerChamberGeo);

      const coreMesh = new THREE.Mesh(innerChamberGeo, amberCoreMat);
      coreMesh.position.set(0, 0, -0.02);
      coreMesh.scale.setScalar(THREE.MathUtils.lerp(0.92, 1.02, phase1));
      coreMesh.renderOrder = 1;
      rig.add(coreMesh);

      // 2. Frosted Milky Opal Glass Outer Shell
      const roughnessMap = createProceduralFrostedRoughnessTexture(185, 42, 3);
      const shellMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#F8F8F8'),
        transmission: 0.80,
        thickness: 0.72,
        ior: 1.47,
        roughness: 0.30,
        roughnessMap,
        metalness: 0.02,
        clearcoat: 0.35,
        clearcoatRoughness: 0.22,
        sheen: 0.65,
        sheenRoughness: 0.38,
        sheenColor: new THREE.Color('#FFFFFF'),
        attenuationColor: new THREE.Color('#F26B1C'),
        attenuationDistance: THREE.MathUtils.lerp(0.95, 0.42, phase1),
        emissive: new THREE.Color('#F26B1C'),
        emissiveIntensity: THREE.MathUtils.lerp(0.04, 0.34, phase1),
        iridescence: 0.16,
        iridescenceIOR: 1.33,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      });

      const outerGeo = new THREE.CapsuleGeometry(0.58, 1.24, 24, 48);
      outerGeo.scale(1.0, 1.0, 0.68);
      ensureUv2(outerGeo);

      const shellMesh = new THREE.Mesh(outerGeo, shellMat);
      shellMesh.renderOrder = 2;
      rig.add(shellMesh);

      rig.rotation.y = THREE.MathUtils.degToRad(-12) + THREE.MathUtils.degToRad(8) * tiltEase;
      rig.rotation.x = THREE.MathUtils.degToRad(-2.2) * tiltEase;

      // 3. Contact AO Shadow Plane
      const contactMat = new THREE.ShaderMaterial({
        vertexShader: \`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        \`,
        fragmentShader: \`
          uniform vec3 uShadowColor;
          uniform vec3 uAmberColor;
          uniform float uBounceStrength;
          varying vec2 vUv;
          void main() {
            vec2 centered = (vUv - 0.5) * 2.0;
            float dist = length(centered * vec2(1.0, 1.25));
            float innerAo = exp(-dist * dist * 5.5) * 0.42;
            float outerPenumbra = exp(-dist * dist * 1.9) * 0.22;
            float aoAlpha = clamp(innerAo + outerPenumbra, 0.0, 0.65);
            float causticRing = exp(-pow(dist - 0.34, 2.0) * 9.0) * 0.28 * uBounceStrength;
            vec3 color = mix(uShadowColor, uAmberColor, clamp(causticRing * 2.1, 0.0, 0.7));
            float alpha = clamp(aoAlpha + causticRing * 0.5, 0.0, 0.75) * smoothstep(1.0, 0.65, dist);
            gl_FragColor = vec4(color, alpha);
          }
        \`,
        uniforms: {
          uShadowColor: { value: new THREE.Color('#1C0E05') },
          uAmberColor: { value: new THREE.Color('#F26B1C') },
          uBounceStrength: { value: THREE.MathUtils.lerp(0.2, 1.0, phase1) },
        },
        transparent: true,
        depthWrite: false,
      });
      const contactMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.25), contactMat);
      contactMesh.rotation.x = -Math.PI * 0.5;
      contactMesh.position.set(0, -1.24, 0);
      root.add(contactMesh);

      // 4. Warm Amber Bounce PointLight
      const bounceLight = new THREE.PointLight('#F26B1C', THREE.MathUtils.lerp(0.35, 2.6, phase1), 4.5, 2);
      bounceLight.position.set(0, 1.2, 0.35);
      root.add(bounceLight);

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
        const { camera: camCfg, lightingRig, postProcessing, actorSlots } = STAGE_CONFIG;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = postProcessing.toneMappingExposure;

        canvas.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          window.__STAGE_ERROR__ = 'WebGL context lost';
        });

        const scene = new THREE.Scene();
        scene.background = createOption2BackdropTexture();

        // Studio environment map for glass specular rim reflections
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
          // Load helvetiker_bold typeface
          const fontLoader = new FontLoader();
          const font = await fontLoader.loadAsync(
            'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json'
          );

          // Mount 3D_FROSTED_METRIC_CAPSULE ("30%") — Center-Left Primary Offer Lockup
          const metricCapsule = buildFrostedMetricCapsule(font, 0.72);
          metricCapsule.position.set(...actorSlots.metricCapsule.position);
          metricCapsule.scale.setScalar(actorSlots.metricCapsule.scale);
          scene.add(metricCapsule);

          // DIR-REFINE-STAGE-LIGHT-PLANTING-015B: Stage-level warm orange core lights & refraction spheres
          metricCapsule.updateMatrixWorld(true);
          const metricOuterDepth = metricCapsule.userData.outerDepth ?? 0.58;
          const metricBevelThickness = metricCapsule.userData.bevelThickness ?? 0.12;
          const zCenterLocal = metricOuterDepth * 0.5;
          const zFrontLocal = metricOuterDepth + metricBevelThickness;

          const digit3Group = metricCapsule.getObjectByName('metric_digit_3');
          const digit0Group = metricCapsule.getObjectByName('metric_digit_0');
          const percentAssembly = metricCapsule.getObjectByName('metric_percent_assembly');

          const coreSphereGeo = new THREE.SphereGeometry(0.08, 24, 24);
          const coreSphereMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color('#FF4500'),
            toneMapped: false,
            transparent: false,
            depthWrite: true,
          });

          if (digit3Group) {
            const lightPos3 = digit3Group.localToWorld(new THREE.Vector3(0, 0, zFrontLocal + 0.08));
            const lightDigit3 = new THREE.PointLight('#FF4500', 3.8, 1.4, 2.0);
            lightDigit3.name = 'stage_metric_core_light_3';
            lightDigit3.position.copy(lightPos3);
            scene.add(lightDigit3);

            const spherePos3 = digit3Group.localToWorld(new THREE.Vector3(0, 0, zCenterLocal));
            const coreSphere3 = new THREE.Mesh(coreSphereGeo, coreSphereMat);
            coreSphere3.name = 'stage_metric_core_sphere_3';
            coreSphere3.position.copy(spherePos3);
            coreSphere3.renderOrder = 1;
            scene.add(coreSphere3);
          }

          if (digit0Group) {
            const lightPos0 = digit0Group.localToWorld(new THREE.Vector3(0, 0, zFrontLocal + 0.08));
            const lightDigit0 = new THREE.PointLight('#FF4500', 3.8, 1.4, 2.0);
            lightDigit0.name = 'stage_metric_core_light_0';
            lightDigit0.position.copy(lightPos0);
            scene.add(lightDigit0);

            const spherePos0 = digit0Group.localToWorld(new THREE.Vector3(0, 0, zCenterLocal));
            const coreSphere0 = new THREE.Mesh(coreSphereGeo, coreSphereMat);
            coreSphere0.name = 'stage_metric_core_sphere_0';
            coreSphere0.position.copy(spherePos0);
            coreSphere0.renderOrder = 1;
            scene.add(coreSphere0);
          }

          if (percentAssembly) {
            const lightPosPct = percentAssembly.localToWorld(new THREE.Vector3(0, 0, -0.12));
            const lightPercent = new THREE.PointLight('#FF5500', 1.2, 0.8, 2.0);
            lightPercent.name = 'stage_metric_core_light_percent';
            lightPercent.position.copy(lightPosPct);
            scene.add(lightPercent);
          }

          // Mount 3D_FROSTED_STAGE_CAPSULE_PROP — Pristine Floating Zero-Gravity Derm-Capsule
          const stageCapsule = buildFrostedStageCapsule(0.72);
          stageCapsule.position.set(...actorSlots.stageCapsule.position);
          stageCapsule.rotation.z = actorSlots.stageCapsule.rotationZ;
          stageCapsule.scale.setScalar(actorSlots.stageCapsule.scale);
          scene.add(stageCapsule);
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

        // Wait for headline image to finish decoding
        const headlineImg = document.getElementById('headline-img');
        if (!headlineImg.complete) {
          await new Promise((resolve, reject) => {
            headlineImg.onload = resolve;
            headlineImg.onerror = () => reject(new Error('Failed to load headline PNG'));
          });
        }

        // Render multiple frames to ensure transmission & bloom buffers settle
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
  if (!fs.existsSync(HEADLINE_PNG_PATH)) {
    throw new Error(`Headline asset missing: ${HEADLINE_PNG_PATH}`);
  }

  const html = buildTestbedHtml();
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    if (req.url === '/assets/headline.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      fs.createReadStream(HEADLINE_PNG_PATH).pipe(res);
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

    console.log(`[OK] Rendered Option 2 Stage Testbed -> ${OUTPUT_PNG_PATH} (${dims.width}x${dims.height})`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
