#!/usr/bin/env node
/**
 * DIR-EXECUTE-METRIC-OPTICS-SOLUTION-A-014
 * Isolated Optics Test Harness for FrostedMetricCapsule ("30%")
 *
 * Renders a 2x2 comparison grid under the immutable MasterStageOption2 environment
 * (exact camera, lightingRig, RoomEnvironment IBL, ACESFilmicToneMapping, UnrealBloomPass):
 *   - Top-Left:     Flat Normals (no toCreasedNormals) + Solution A (thickness = 0.28)
 *   - Top-Right:    toCreasedNormals(35deg) + Solution A (thickness = 0.28) [Spec Target]
 *   - Bottom-Left:  toCreasedNormals(35deg) + Solution A (thickness = 0.50)
 *   - Bottom-Right: toCreasedNormals(35deg) + Solution A (thickness = 0.72)
 *
 * Each panel mounts both "30%" and the FrostedStageCapsule benchmark side-by-side.
 * Output: output/optics_harness/metric_optics_sweep.png (1200x1200)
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
const STAGE_CONFIG = JSON.parse(fs.readFileSync(STAGE_META_PATH, 'utf8'));

const OUT_DIR = path.join(ROOT_DIR, 'output', 'optics_harness');
fs.mkdirSync(OUT_DIR, { recursive: true });
const OUTPUT_PNG_PATH = path.join(OUT_DIR, 'metric_optics_sweep.png');

const PANEL_SIZE = 600;
const GRID_SIZE = PANEL_SIZE * 2; // 1200x1200

const VARIANTS = [
  { id: 'flat-028', label: 'A0: Flat Normals | thickness=0.28', useCreased: false, thickness: 0.28 },
  { id: 'creased-028', label: 'A1: Creased 35deg | thickness=0.28 (SPEC)', useCreased: true, thickness: 0.28 },
  { id: 'creased-050', label: 'A2: Creased 35deg | thickness=0.50', useCreased: true, thickness: 0.50 },
  { id: 'creased-072', label: 'A3: Creased 35deg | thickness=0.72', useCreased: true, thickness: 0.72 },
];

function buildHarnessHtml() {
  const stageConfigJson = JSON.stringify(STAGE_CONFIG);
  const variantsJson = JSON.stringify(VARIANTS);
  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Metric Optics Harness — Solution A Thickness & Creased Normals Sweep</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${GRID_SIZE}px;
      height: ${GRID_SIZE}px;
      overflow: hidden;
      background: #0e0f12;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace;
    }
    #grid {
      display: grid;
      grid-template-columns: repeat(2, ${PANEL_SIZE}px);
      grid-template-rows: repeat(2, ${PANEL_SIZE}px);
      width: ${GRID_SIZE}px;
      height: ${GRID_SIZE}px;
    }
    .panel {
      position: relative;
      width: ${PANEL_SIZE}px;
      height: ${PANEL_SIZE}px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      overflow: hidden;
    }
    .panel img {
      width: 100%;
      height: 100%;
      display: block;
    }
    .badge {
      position: absolute;
      top: 10px;
      left: 10px;
      padding: 6px 10px;
      background: rgba(12, 13, 16, 0.82);
      border: 1px solid rgba(242, 107, 28, 0.6);
      border-radius: 6px;
      color: #ffe6d2;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.02em;
      z-index: 5;
    }
    #webgl-canvas {
      position: fixed;
      top: -9999px;
      left: -9999px;
      width: ${PANEL_SIZE}px;
      height: ${PANEL_SIZE}px;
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
  <div id="grid">
    ${VARIANTS.map(
      (v) => `
    <div class="panel" id="panel-${v.id}">
      <div class="badge">${v.label}</div>
      <img id="img-${v.id}" alt="${v.label}" />
    </div>`
    ).join('')}
  </div>
  <canvas id="webgl-canvas" width="${PANEL_SIZE}" height="${PANEL_SIZE}"></canvas>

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
    const VARIANTS = ${variantsJson};
    const SIZE = ${PANEL_SIZE};

    window.__HARNESS_READY__ = false;
    window.__HARNESS_ERROR__ = null;
    window.__HARNESS_METRICS__ = [];

    function clamp01(v) { return !Number.isFinite(v) ? 0 : v < 0 ? 0 : v > 1 ? 1 : v; }
    function smoothstep(e0, e1, x) { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); }
    function easeInOutCubic(t) { const x = clamp01(t); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
    function elasticDrift(t, phaseOffset) {
      const x = clamp01(t);
      return Math.sin(x * Math.PI) * 0.65 + Math.sin(x * Math.PI * 2.5 + phaseOffset) * Math.exp(-1.35 * x) * 0.45;
    }

    function ensureUv2(geometry) {
      const uv = geometry.getAttribute('uv');
      if (uv && !geometry.getAttribute('uv2')) {
        geometry.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uv.array), 2));
      }
      return geometry;
    }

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

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      return tex;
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
        const val = Math.round(minVal + ((seed >>> 24) / 255) * span);
        data[i] = val; data[i + 1] = val; data[i + 2] = val; data[i + 3] = 255;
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
        if (pts.length === 0 || pts[pts.length - 1].distanceToSquared(p) > 1e-10) pts.push(p.clone());
      }
      if (pts.length > 1 && pts[0].distanceToSquared(pts[pts.length - 1]) < 1e-10) pts.pop();
      if (pts.length < 3) return pts;
      const isCW = THREE.ShapeUtils.isClockWise(pts);
      const useRightNormal = isHole ? !isCW : isCW;
      const n = pts.length;
      const edgeNormals = new Array(n);
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        edgeNormals[i] = new THREE.Vector2(useRightNormal ? dy / len : -dy / len, useRightNormal ? -dx / len : dx / len);
      }
      const offsetPts = new Array(n);
      for (let i = 0; i < n; i++) {
        const nPrev = edgeNormals[(i - 1 + n) % n], nNext = edgeNormals[i];
        const bx = nPrev.x + nNext.x, by = nPrev.y + nNext.y, bLen = Math.hypot(bx, by);
        let ox, oy;
        if (bLen < 1e-5) { ox = nNext.x * insetDelta; oy = nNext.y * insetDelta; }
        else {
          const ux = bx / bLen, uy = by / bLen;
          const denom = Math.max(0.45, ux * nNext.x + uy * nNext.y);
          const scale = insetDelta / denom;
          ox = ux * scale; oy = uy * scale;
        }
        offsetPts[i] = new THREE.Vector2(pts[i].x + ox, pts[i].y + oy);
      }
      const cleaned = [];
      for (let i = 0; i < n; i++) {
        const prevOrig = pts[(i - 1 + n) % n], currOrig = pts[i], nextOrig = pts[(i + 1) % n];
        const prevOff = offsetPts[(i - 1 + n) % n], currOff = offsetPts[i], nextOff = offsetPts[(i + 1) % n];
        const origDotNext = (nextOrig.x - currOrig.x) * (nextOff.x - currOff.x) + (nextOrig.y - currOrig.y) * (nextOff.y - currOff.y);
        const origDotPrev = (currOrig.x - prevOrig.x) * (currOff.x - prevOff.x) + (currOrig.y - prevOrig.y) * (currOff.y - prevOff.y);
        if (origDotNext < 0 && origDotPrev < 0) continue;
        if (cleaned.length === 0 || cleaned[cleaned.length - 1].distanceToSquared(currOff) > 1e-8) cleaned.push(currOff);
      }
      return cleaned.length >= 3 ? cleaned : offsetPts;
    }

    function createInsetGlyphShapes(boldShapes, insetDelta, curveSegments = 28) {
      return boldShapes.map((shape) => {
        const extracted = shape.extractPoints(curveSegments);
        const insetShape = new THREE.Shape(offsetContourPoints(extracted.shape, insetDelta, false));
        for (const holePts of extracted.holes) {
          const insetHolePts = offsetContourPoints(holePts, insetDelta, true);
          if (insetHolePts.length >= 3) insetShape.holes.push(new THREE.Path(insetHolePts));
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
        points.push(new THREE.Vector2(Math.max(0.0008, radius * bulb * taper), y));
      }
      const geo = new THREE.LatheGeometry(points, 36);
      geo.computeVertexNormals();
      return ensureUv2(geo);
    }

    function buildMetricVariant(font, variant, progress = 0.72) {
      const root = new THREE.Group();
      const rig = new THREE.Group();
      root.add(rig);

      const phase1 = smoothstep(0.0, 0.5, progress);
      const phase2 = clamp01((progress - 0.5) / 0.5);
      const tiltEase = easeInOutCubic(phase2);

      // Solution A Inner Core
      const hdrGain = THREE.MathUtils.lerp(0.95, 3.0, phase1);
      const innerCoreMaterial = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(hdrGain, hdrGain, hdrGain),
        toneMapped: false,
        transparent: false,
        depthWrite: true,
      });

      // Solution A Outer Shell
      const roughnessMap = createProceduralFrostedRoughnessTexture(234, 21, 4);
      const outerShellMaterial = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#FFE6D2'),
        transmission: 0.82,
        thickness: variant.thickness,
        ior: 1.47,
        roughness: 0.34,
        roughnessMap,
        metalness: 0.0,
        attenuationColor: new THREE.Color('#F26B1C'),
        attenuationDistance: 1.1,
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
      const percentShellMaterial = outerShellMaterial.clone();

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

        let outerGeo;
        if (variant.useCreased) {
          outerGeo = toCreasedNormals(rawOuterGeo, THREE.MathUtils.degToRad(35));
          rawOuterGeo.dispose();
        } else {
          rawOuterGeo.computeVertexNormals();
          outerGeo = rawOuterGeo;
        }
        ensureUv2(outerGeo);

        const insetShapes = createInsetGlyphShapes(boldShapes, insetDelta, 28);
        const innerGeo = new THREE.ExtrudeGeometry(insetShapes, {
          depth: innerDepth,
          curveSegments: 28,
          bevelEnabled: false,
        });
        innerGeo.translate(-outerCx, -outerCy, 0);
        innerGeo.computeVertexNormals();
        return { outerGeo, innerGeo, width: outerWidth };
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
      percentGroup.position.set(cursorX + 0.18, 0.19, 0.0);
      rig.add(percentGroup);

      const slashGroup = new THREE.Group();
      slashGroup.rotation.set(0, 0, -0.56);
      const slashCoreMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.02, 0.41, 14, 20), innerCoreMaterial);
      slashCoreMesh.renderOrder = 1;
      const slashShellMesh = new THREE.Mesh(ensureUv2(new THREE.CapsuleGeometry(0.068, 0.48, 18, 28)), percentShellMaterial);
      slashShellMesh.renderOrder = 2;
      slashGroup.add(slashCoreMesh, slashShellMesh);
      percentGroup.add(slashGroup);

      const dropletOuter = createSerumDropletGeometry(0.118, 0.26);
      const dropletCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.052, 0),
        new THREE.Vector3(0.008, 0.0, 0),
        new THREE.Vector3(0, 0.056, 0),
      ]);
      const dropletCoreTube = new THREE.TubeGeometry(dropletCurve, 20, 0.022, 16, false);

      const upperDroplet = new THREE.Group();
      const uCore = new THREE.Mesh(dropletCoreTube, innerCoreMaterial); uCore.renderOrder = 1;
      const uShell = new THREE.Mesh(dropletOuter, percentShellMaterial); uShell.renderOrder = 2;
      upperDroplet.add(uCore, uShell);
      const uDriftY = elasticDrift(phase2, 0.0) * 0.085;
      const uDriftX = elasticDrift(phase2, Math.PI * 0.5) * 0.028;
      const uSquash = 1.0 + elasticDrift(phase2, Math.PI * 0.25) * 0.055;
      upperDroplet.position.set(-0.135 + uDriftX, 0.15 + uDriftY, 0.02);
      upperDroplet.rotation.z = uDriftX * 3.5;
      upperDroplet.scale.set(1 / Math.sqrt(uSquash), uSquash, 1 / Math.sqrt(uSquash));
      percentGroup.add(upperDroplet);

      const lowerDroplet = new THREE.Group();
      const lCore = new THREE.Mesh(dropletCoreTube, innerCoreMaterial); lCore.renderOrder = 1;
      const lShell = new THREE.Mesh(dropletOuter, percentShellMaterial); lShell.renderOrder = 2;
      lowerDroplet.add(lCore, lShell);
      const lDriftY = elasticDrift(phase2, Math.PI) * 0.075;
      const lDriftX = elasticDrift(phase2, Math.PI * 1.5) * 0.024;
      const lSquash = 1.0 + elasticDrift(phase2, Math.PI * 1.25) * 0.05;
      lowerDroplet.position.set(0.145 + lDriftX, -0.145 + lDriftY, 0.02);
      lowerDroplet.rotation.z = -lDriftX * 3.2;
      lowerDroplet.scale.set(1 / Math.sqrt(lSquash), lSquash, 1 / Math.sqrt(lSquash));
      percentGroup.add(lowerDroplet);

      rig.rotation.y = THREE.MathUtils.degToRad(8) * tiltEase;
      rig.rotation.x = THREE.MathUtils.degToRad(-2.2) * tiltEase;

      // Solution A Bounce Light (2.0 at full ignition)
      const bounceLight = new THREE.PointLight('#F26B1C', THREE.MathUtils.lerp(0.25, 2.0, phase1), 4.5, 2);
      bounceLight.position.set(0, 0.95, 0.45);
      root.add(bounceLight);

      return root;
    }

    function buildStageCapsuleBenchmark(progress = 0.72) {
      const root = new THREE.Group();
      const rig = new THREE.Group();
      root.add(rig);
      const phase1 = smoothstep(0.0, 0.5, progress);
      const phase2 = clamp01((progress - 0.5) / 0.5);
      const tiltEase = easeInOutCubic(phase2);

      const amberCoreMat = new THREE.ShaderMaterial({
        vertexShader: \`
          varying vec3 vNormalView; varying vec3 vViewDir; varying vec3 vLocalPos;
          void main() {
            vLocalPos = position;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalView = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        \`,
        fragmentShader: \`
          uniform vec3 uAmberColor; uniform vec3 uDeepAmberColor; uniform float uIntensity; uniform float uScatter;
          varying vec3 vNormalView; varying vec3 vViewDir; varying vec3 vLocalPos;
          void main() {
            float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
            float coreHotspot = pow(ndotv, 1.25);
            float rimGlow = pow(1.0 - ndotv, 2.2);
            float verticalGrad = smoothstep(-1.1, 1.1, vLocalPos.y) * 0.2 + 0.9;
            vec3 baseCol = mix(uDeepAmberColor, uAmberColor, coreHotspot);
            vec3 whiteHotCenter = mix(baseCol, vec3(1.0, 0.9, 0.72), coreHotspot * 0.42 * uScatter);
            vec3 finalCol = (whiteHotCenter + uAmberColor * rimGlow * 0.55) * uIntensity * verticalGrad;
            gl_FragColor = vec4(finalCol, clamp(0.72 + coreHotspot * 0.28, 0.0, 1.0));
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
      const coreMesh = new THREE.Mesh(innerChamberGeo, amberCoreMat);
      coreMesh.position.set(0, 0, -0.02);
      coreMesh.scale.setScalar(THREE.MathUtils.lerp(0.92, 1.02, phase1));
      coreMesh.renderOrder = 1;
      rig.add(coreMesh);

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
      const shellMesh = new THREE.Mesh(outerGeo, shellMat);
      shellMesh.renderOrder = 2;
      rig.add(shellMesh);

      rig.rotation.y = THREE.MathUtils.degToRad(-12) + THREE.MathUtils.degToRad(8) * tiltEase;
      rig.rotation.x = THREE.MathUtils.degToRad(-2.2) * tiltEase;

      const bounceLight = new THREE.PointLight('#F26B1C', THREE.MathUtils.lerp(0.35, 2.6, phase1), 4.5, 2);
      bounceLight.position.set(0, 1.2, 0.35);
      root.add(bounceLight);
      return root;
    }

    async function init() {
      try {
        const canvas = document.getElementById('webgl-canvas');
        const renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: true,
          powerPreference: 'high-performance',
          preserveDrawingBuffer: true,
        });
        renderer.setSize(SIZE, SIZE, false);
        renderer.setPixelRatio(1);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        const { camera: camCfg, lightingRig, postProcessing, actorSlots } = STAGE_CONFIG;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = postProcessing.toneMappingExposure;

        const pmremGenerator = new THREE.PMREMGenerator(renderer);
        const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
        const bgTex = createOption2BackdropTexture();

        const camera = new THREE.PerspectiveCamera(camCfg.fov, 1.0, camCfg.near, camCfg.far);
        camera.position.set(...camCfg.position);
        camera.lookAt(...camCfg.lookAt);

        const fontLoader = new FontLoader();
        const font = await fontLoader.loadAsync(
          'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/fonts/helvetiker_bold.typeface.json'
        );

        for (const variant of VARIANTS) {
          const scene = new THREE.Scene();
          scene.background = bgTex;
          scene.environment = envTex;

          scene.add(new THREE.AmbientLight(lightingRig.ambient.color, lightingRig.ambient.intensity));
          const keyLight = new THREE.DirectionalLight(lightingRig.keyDirectional.color, lightingRig.keyDirectional.intensity);
          keyLight.position.set(...lightingRig.keyDirectional.position);
          scene.add(keyLight);

          const coolRim = new THREE.DirectionalLight(lightingRig.rimDirectional.color, lightingRig.rimDirectional.intensity);
          coolRim.position.set(...lightingRig.rimDirectional.position);
          scene.add(coolRim);

          const carrotSpot = new THREE.PointLight(
            lightingRig.carrotSpotPoint.color,
            lightingRig.carrotSpotPoint.intensity,
            lightingRig.carrotSpotPoint.distance,
            lightingRig.carrotSpotPoint.decay
          );
          carrotSpot.position.set(...lightingRig.carrotSpotPoint.position);
          scene.add(carrotSpot);

          const metric = buildMetricVariant(font, variant, 0.72);
          metric.position.set(...actorSlots.metricCapsule.position);
          metric.scale.setScalar(actorSlots.metricCapsule.scale);
          scene.add(metric);

          const capsule = buildStageCapsuleBenchmark(0.72);
          capsule.position.set(...actorSlots.stageCapsule.position);
          capsule.rotation.z = actorSlots.stageCapsule.rotationZ;
          capsule.scale.setScalar(actorSlots.stageCapsule.scale);
          scene.add(capsule);

          const composer = new EffectComposer(renderer);
          composer.addPass(new RenderPass(scene, camera));
          composer.addPass(new UnrealBloomPass(
            new THREE.Vector2(SIZE, SIZE),
            postProcessing.bloom.strength,
            postProcessing.bloom.radius,
            postProcessing.bloom.threshold
          ));
          composer.addPass(new OutputPass());

          for (let i = 0; i < 4; i++) {
            composer.render();
            await new Promise((r) => requestAnimationFrame(r));
          }

          const dataUrl = canvas.toDataURL('image/png');
          const img = document.getElementById('img-' + variant.id);
          await new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
            img.src = dataUrl;
          });

          window.__HARNESS_METRICS__.push({ id: variant.id, status: 'rendered' });
          composer.dispose();
        }

        window.__HARNESS_READY__ = true;
      } catch (err) {
        window.__HARNESS_ERROR__ = err?.stack || err?.message || String(err);
        console.error(window.__HARNESS_ERROR__);
      }
    }

    init();
  </script>
</body>
</html>`;
}

async function main() {
  const html = buildHarnessHtml();
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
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
      viewport: { width: GRID_SIZE, height: GRID_SIZE },
      deviceScaleFactor: 1,
    });
    const page = await context.newPage();
    page.setDefaultTimeout(35000);

    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('requestfailed', (req) => {
      errors.push(`requestfailed: ${req.url()} (${req.failure()?.errorText || 'unknown'})`);
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(
      () => window.__HARNESS_READY__ === true || window.__HARNESS_ERROR__ !== null,
      { timeout: 35000 }
    );

    const harnessError = await page.evaluate(() => window.__HARNESS_ERROR__);
    if (harnessError) throw new Error(`Harness WebGL error: ${harnessError}`);
    if (errors.length > 0) throw new Error(`Browser errors:\n${errors.join('\n')}`);

    await page.screenshot({
      path: OUTPUT_PNG_PATH,
      type: 'png',
      clip: { x: 0, y: 0, width: GRID_SIZE, height: GRID_SIZE },
      timeout: 15000,
    });

    const metrics = await page.evaluate(() => window.__HARNESS_METRICS__);
    console.log(`[OK] Rendered Metric Optics Harness -> ${OUTPUT_PNG_PATH}`);
    console.log('[OK] Variants:', JSON.stringify(metrics));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
