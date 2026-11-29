import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

/**
 * Structural MotionValue interface compatible with Framer Motion's MotionValue<number>
 * without coupling satellite projects to `framer-motion` at compile or runtime.
 */
export interface MotionValue<T = number> {
  get: () => T;
}

/**
 * Standard SSOT PBR 6-File Texture Slot contract (Law 5).
 */
export interface Pbr6Slot {
  albedo?: string;
  normal?: string;
  roughness?: string;
  metallic?: string;
  emissive?: string;
  ao?: string;
}

/**
 * Spatial contract mirrored from `ObsidianIkebanaBranch.meta.json` (Law 6).
 * Local origin [0, 0, 0] is strictly grounded at the root base of the main trunk.
 */
export const OBSIDIAN_IKEBANA_BRANCH_META = {
  id: '3d.ObsidianIkebanaBranch',
  boundingBox: { x: 0.78, y: 1.5, z: 0.56 },
  pivots: {
    base: [0, 0, 0] as readonly [number, number, number],
    center: [0.25, 0.72, 0.0] as readonly [number, number, number],
  },
  sockets: {
    rootAnchor: [0, 0, 0] as readonly [number, number, number],
    lowerSproutTip: [-0.1, 0.55, 0.2] as readonly [number, number, number],
    midFlankTip: [0.2, 0.95, -0.25] as readonly [number, number, number],
    upperCrownTip: [0.6, 1.35, 0.25] as readonly [number, number, number],
    ikebanaBranchFocus: [0.35, 1.1, -0.1] as readonly [number, number, number],
  },
  assemblyPresets: {
    obsidianZenPodiumSetOffset: [-0.85, 0, -0.15] as readonly [number, number, number],
  },
} as const;

export interface ObsidianIkebanaBranchProps {
  /**
   * Normalized timeline driver in [0.0, 1.0].
   * Sweeps the glossy specular highlight along the tapered volcanic obsidian branches.
   */
  progress?: number | MotionValue<number>;
  /**
   * Standard PBR 6-File Texture Slot overrides for the volcanic obsidian glass surface.
   */
  pbr?: Pbr6Slot;
  /**
   * Optional explicit color override. Accepts hex or `var(--cap-...)` expressions.
   */
  obsidianColor?: string;
  /**
   * Tubular subdivision count for the main trunk (sprouts scale proportionally).
   */
  segments?: number;
  /**
   * Radial segment count around each tapered branch cross-section.
   */
  radialSegments?: number;
  /**
   * Optional DOM element used as the style root when resolving `var(--cap-...)` tokens.
   */
  themeElement?: HTMLElement | null;
  /**
   * Standard Three.js group transform props (compatible across R3F v8 & v9).
   */
  position?: [number, number, number] | THREE.Vector3;
  rotation?: [number, number, number] | THREE.Euler;
  scale?: number | [number, number, number] | THREE.Vector3;
  visible?: boolean;
}

interface ResolvedObsidianTokens {
  obsidianColor: string;
  roughness: number;
  metalness: number;
  ior: number;
}

const DEFAULT_TOKENS: ResolvedObsidianTokens = {
  obsidianColor: '#08090C',
  roughness: 0.14,
  metalness: 0.2,
  ior: 1.58,
};

// Explicit CSS variable declarations adhering to Law 4 (Dynamic CSS Variables).
const CAP_CSS_VARS = {
  obsidianColor: 'var(--cap-obsidian-color, #08090C)',
  roughness: 'var(--cap-obsidian-roughness, 0.14)',
  metalness: 'var(--cap-obsidian-metalness, 0.20)',
  ior: 'var(--cap-obsidian-ior, 1.58)',
} as const;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function resolveProgressValue(
  progress: number | MotionValue<number> | undefined
): number {
  if (typeof progress === 'number') {
    return clamp01(progress);
  }
  if (progress && typeof progress.get === 'function') {
    return clamp01(progress.get());
  }
  return 0;
}

function extractCssVarName(expr: string): { name: string | null; fallback: string } {
  const match = expr.trim().match(/^var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^)]+))?\)$/);
  if (!match) {
    return { name: null, fallback: expr.trim() };
  }
  return {
    name: match[1],
    fallback: (match[2] ?? '').trim().replace(/^['"]|['"]$/g, ''),
  };
}

function resolveCssValue(
  expr: string,
  computed: CSSStyleDeclaration | null,
  fallback: string
): string {
  const { name, fallback: exprFallback } = extractCssVarName(expr);
  if (name && computed) {
    const raw = computed.getPropertyValue(name).trim();
    if (raw.length > 0) return raw;
  }
  if (!name && expr.trim().length > 0) {
    return expr.trim();
  }
  return exprFallback || fallback;
}

function parseUnitFloat(raw: string, fallback: number, min: number, max: number): number {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? THREE.MathUtils.clamp(n, min, max) : fallback;
}

function resolveObsidianTokens(
  themeElement: HTMLElement | null | undefined,
  obsidianColorOverride?: string
): ResolvedObsidianTokens {
  let computed: CSSStyleDeclaration | null = null;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const target = themeElement ?? document.documentElement;
    if (target) {
      computed = window.getComputedStyle(target);
    }
  }

  const obsidianColor = resolveCssValue(
    obsidianColorOverride ?? CAP_CSS_VARS.obsidianColor,
    computed,
    DEFAULT_TOKENS.obsidianColor
  );
  const roughnessStr = resolveCssValue(
    CAP_CSS_VARS.roughness,
    computed,
    String(DEFAULT_TOKENS.roughness)
  );
  const metalnessStr = resolveCssValue(
    CAP_CSS_VARS.metalness,
    computed,
    String(DEFAULT_TOKENS.metalness)
  );
  const iorStr = resolveCssValue(
    CAP_CSS_VARS.ior,
    computed,
    String(DEFAULT_TOKENS.ior)
  );

  return {
    obsidianColor,
    roughness: parseUnitFloat(roughnessStr, DEFAULT_TOKENS.roughness, 0.04, 0.5),
    metalness: parseUnitFloat(metalnessStr, DEFAULT_TOKENS.metalness, 0.0, 0.8),
    ior: parseUnitFloat(iorStr, DEFAULT_TOKENS.ior, 1.3, 2.2),
  };
}

/**
 * Finds the curve parameter `u` in [0, 1] and exact 3D point on a monotonically rising
 * trunk curve matching `targetY`, ensuring child sprouts weld seamlessly into the trunk.
 */
function sampleCurveAtY(
  curve: THREE.Curve<THREE.Vector3>,
  targetY: number
): { u: number; point: THREE.Vector3 } {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;
    const p = curve.getPointAt(mid);
    if (p.y < targetY) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  const u = (lo + hi) * 0.5;
  return { u, point: curve.getPointAt(u) };
}

/**
 * Procedural Frenet-Frame Tapered Tube Generator.
 * Smoothly scales cross-section radius along curve parameter `u` in [0, 1] from `baseRadius`
 * down to `tipRadius` (defaulting to a 1.0 -> 0.2 taper ratio), adding sealed base and
 * hemispherical blown-glass tip caps with continuous normals and uv/uv2 attributes.
 */
export function createTaperedTube(
  curve: THREE.Curve<THREE.Vector3>,
  baseRadius: number,
  tipRadius: number = baseRadius * 0.2,
  segments: number = 48,
  radialSegments: number = 14
): THREE.BufferGeometry {
  const safeSegments = Math.max(8, Math.floor(segments));
  const safeRadial = Math.max(6, Math.floor(radialSegments));
  const frames = curve.computeFrenetFrames(safeSegments, false);

  const tipCapRings = 3;
  const totalRings = safeSegments + 1 + tipCapRings; // shaft rings + rounded tip dome rings
  const ringStride = safeRadial + 1;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const vertex = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const P = new THREE.Vector3();

  // 1. Tapered tubular shaft rings (u: 0.0 -> 1.0)
  for (let i = 0; i <= safeSegments; i++) {
    const u = i / safeSegments;
    curve.getPointAt(u, P);

    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Smooth organic taper ratio from 1.0 at base down to (tipRadius / baseRadius) at apex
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

  // 2. Smooth hemispherical tip dome rings closing the tapered apex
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

      normal.set(
        radialX * Math.cos(phi) + endTangent.x * Math.sin(phi),
        radialY * Math.cos(phi) + endTangent.y * Math.sin(phi),
        radialZ * Math.cos(phi) + endTangent.z * Math.sin(phi)
      ).normalize();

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

  // Stitch shaft + tip dome quads
  for (let i = 0; i < totalRings - 1; i++) {
    for (let j = 0; j < safeRadial; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);

      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // 3. Base seal cap at u = 0 so the root is watertight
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

/**
 * Self-contained indexed BufferGeometry merger (zero external addon dependency).
 * Unifies trunk + 3 hierarchical sprouts into a single draw call.
 */
function mergeIndexedGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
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

    mergedPositions.set(pos.array as Float32Array, vertexOffset * 3);
    mergedNormals.set(norm.array as Float32Array, vertexOffset * 3);
    mergedUvs.set(uv.array as Float32Array, vertexOffset * 2);
    mergedUv2s.set(uv2.array as Float32Array, vertexOffset * 2);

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

/**
 * Builds the 4-curve hierarchical Ikebana obsidian branching system merged into
 * one single unified BufferGeometry (1 Draw Call, root grounded at [0, 0, 0]).
 */
function buildUnifiedObsidianBranchGeometry(
  trunkSegments: number,
  radialSegments: number
): THREE.BufferGeometry {
  // 1. Main Trunk (Root grounded at [0, 0, 0], graceful S-curve sweep upward)
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.0, 0.0),
    new THREE.Vector3(0.1, 0.5, -0.05),
    new THREE.Vector3(0.35, 1.1, -0.1),
    new THREE.Vector3(0.5, 1.45, 0.05),
  ]);
  const trunkBaseR = 0.035;
  const trunkTipR = 0.015;

  const trunkRadiusAt = (u: number): number =>
    THREE.MathUtils.lerp(trunkBaseR, trunkTipR, Math.pow(u, 0.92));

  // 2. Lower Sprout (welded at local y = 0.35 -> sweeps horizontally left/forward)
  const lowerJoin = sampleCurveAtY(trunkCurve, 0.35);
  const lowerTarget = new THREE.Vector3(-0.1, 0.55, 0.2);
  const lowerMid = lowerJoin.point
    .clone()
    .lerp(lowerTarget, 0.52)
    .add(new THREE.Vector3(-0.045, 0.035, 0.055));
  const lowerCurve = new THREE.CatmullRomCurve3([
    lowerJoin.point.clone(),
    lowerMid,
    lowerTarget,
  ]);

  // 3. Mid Flank (welded at local y = 0.75 -> arches gracefully backward)
  const midJoin = sampleCurveAtY(trunkCurve, 0.75);
  const midTarget = new THREE.Vector3(0.2, 0.95, -0.25);
  const midMid = midJoin.point
    .clone()
    .lerp(midTarget, 0.5)
    .add(new THREE.Vector3(-0.035, 0.055, -0.065));
  const midCurve = new THREE.CatmullRomCurve3([
    midJoin.point.clone(),
    midMid,
    midTarget,
  ]);

  // 4. Upper Crown (welded at local y = 1.20 -> arcs forward into the crown)
  const upperJoin = sampleCurveAtY(trunkCurve, 1.2);
  const upperTarget = new THREE.Vector3(0.6, 1.35, 0.25);
  const upperMid = upperJoin.point
    .clone()
    .lerp(upperTarget, 0.5)
    .add(new THREE.Vector3(0.045, 0.045, 0.06));
  const upperCurve = new THREE.CatmullRomCurve3([
    upperJoin.point.clone(),
    upperMid,
    upperTarget,
  ]);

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

  const unified = mergeIndexedGeometries(partGeometries);
  for (const part of partGeometries) {
    part.dispose();
  }
  return unified;
}

/**
 * 3d.ObsidianIkebanaBranch — Pure Atomic SSOT Hierarchical Volcanic Glass Branch.
 * Ground-contact root pivot at [0, 0, 0].
 * 1 main trunk + 3 tapered organic sprouts merged into 1 unified BufferGeometry (1 Draw Call).
 */
export const ObsidianIkebanaBranch: React.FC<ObsidianIkebanaBranchProps> = ({
  progress = 0,
  pbr,
  obsidianColor,
  segments = 52,
  radialSegments = 14,
  themeElement,
  position,
  rotation,
  scale,
  visible = true,
}) => {
  const progressRef = useRef<number | MotionValue<number>>(progress);
  progressRef.current = progress;

  const branchMeshRef = useRef<THREE.Mesh>(null);

  const tokens = useMemo(
    () => resolveObsidianTokens(themeElement, obsidianColor),
    [themeElement, obsidianColor]
  );

  // Unified single-draw-call BufferGeometry for trunk + 3 sprouts
  const unifiedGeometry = useMemo(
    () => buildUnifiedObsidianBranchGeometry(segments, radialSegments),
    [segments, radialSegments]
  );

  useEffect(() => {
    return () => {
      unifiedGeometry.dispose();
    };
  }, [unifiedGeometry]);

  // Glossy deep volcanic obsidian glass material
  const obsidianMaterial = useMemo(() => {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tokens.obsidianColor),
      roughness: tokens.roughness,
      metalness: tokens.metalness,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      ior: tokens.ior,
      reflectivity: 0.92,
      specularIntensity: 1.0,
      envMapIntensity: 1.1,
    });
  }, [tokens.obsidianColor, tokens.roughness, tokens.metalness, tokens.ior]);

  useEffect(() => {
    return () => {
      obsidianMaterial.dispose();
    };
  }, [obsidianMaterial]);

  // Load optional PBR 6-File Slot textures (Law 5) with clean async disposal
  const pbrAlbedo = pbr?.albedo;
  const pbrNormal = pbr?.normal;
  const pbrRoughness = pbr?.roughness;
  const pbrMetallic = pbr?.metallic;
  const pbrEmissive = pbr?.emissive;
  const pbrAo = pbr?.ao;

  useEffect(() => {
    let cancelled = false;
    const loader = new THREE.TextureLoader();
    const loadedTextures: THREE.Texture[] = [];

    const slotSpecs: Array<{
      url?: string;
      prop:
        | 'map'
        | 'normalMap'
        | 'roughnessMap'
        | 'metalnessMap'
        | 'emissiveMap'
        | 'aoMap';
      isColor: boolean;
    }> = [
      { url: pbrAlbedo, prop: 'map', isColor: true },
      { url: pbrNormal, prop: 'normalMap', isColor: false },
      { url: pbrRoughness, prop: 'roughnessMap', isColor: false },
      { url: pbrMetallic, prop: 'metalnessMap', isColor: false },
      { url: pbrEmissive, prop: 'emissiveMap', isColor: true },
      { url: pbrAo, prop: 'aoMap', isColor: false },
    ];

    slotSpecs.forEach(({ url, prop, isColor }) => {
      if (!url) {
        obsidianMaterial[prop] = null;
        obsidianMaterial.needsUpdate = true;
        return;
      }

      loader.load(url, (tex) => {
        if (cancelled) {
          tex.dispose();
          return;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.needsUpdate = true;
        loadedTextures.push(tex);
        obsidianMaterial[prop] = tex;
        obsidianMaterial.needsUpdate = true;
      });
    });

    return () => {
      cancelled = true;
      loadedTextures.forEach((t) => t.dispose());
    };
  }, [
    pbrAlbedo,
    pbrNormal,
    pbrRoughness,
    pbrMetallic,
    pbrEmissive,
    pbrAo,
    obsidianMaterial,
  ]);

  // Deterministic specular sweep along obsidian curves in [0.0, 1.0] (pure progress-driven)
  const applyProgressState = (rawP: number) => {
    const p = clamp01(rawP);
    const sweepEase = smoothstep(0.0, 1.0, p);
    const sheenWave = Math.sin(p * Math.PI);

    obsidianMaterial.clearcoatRoughness = THREE.MathUtils.lerp(
      0.13,
      0.06,
      sweepEase * 0.7 + sheenWave * 0.3
    );
    obsidianMaterial.specularIntensity = THREE.MathUtils.lerp(
      0.85,
      1.35,
      sweepEase * 0.65 + sheenWave * 0.35
    );
    obsidianMaterial.envMapIntensity = THREE.MathUtils.lerp(0.75, 1.5, sweepEase);

    if (branchMeshRef.current) {
      // Subtle specular catch micro-twist around grounded root [0,0,0]
      branchMeshRef.current.rotation.y =
        THREE.MathUtils.degToRad(3.5) * (sweepEase - 0.5);
      branchMeshRef.current.rotation.z =
        THREE.MathUtils.degToRad(1.2) * Math.sin(p * Math.PI);
    }
  };

  useEffect(() => {
    applyProgressState(resolveProgressValue(progress));
  }, [progress, obsidianMaterial]);

  useFrame(() => {
    applyProgressState(resolveProgressValue(progressRef.current));
  });

  return (
    <group
      name="ObsidianIkebanaBranch"
      position={position}
      rotation={rotation}
      scale={scale}
      visible={visible}
    >
      {/* Unified Trunk + 3 Hierarchical Tapered Sprouts (1 Draw Call) */}
      <mesh
        ref={branchMeshRef}
        name="obsidian_ikebana_unified_branch"
        geometry={unifiedGeometry}
        material={obsidianMaterial}
        castShadow
        receiveShadow
      />

      {/* Spatial Socket Anchors (Law 6 — matches ObsidianIkebanaBranch.meta.json) */}
      <group
        name="socket_rootAnchor"
        position={[
          OBSIDIAN_IKEBANA_BRANCH_META.sockets.rootAnchor[0],
          OBSIDIAN_IKEBANA_BRANCH_META.sockets.rootAnchor[1],
          OBSIDIAN_IKEBANA_BRANCH_META.sockets.rootAnchor[2],
        ]}
      />
      <group
        name="socket_ikebanaBranchFocus"
        position={[
          OBSIDIAN_IKEBANA_BRANCH_META.sockets.ikebanaBranchFocus[0],
          OBSIDIAN_IKEBANA_BRANCH_META.sockets.ikebanaBranchFocus[1],
          OBSIDIAN_IKEBANA_BRANCH_META.sockets.ikebanaBranchFocus[2],
        ]}
      />
    </group>
  );
};

export default ObsidianIkebanaBranch;
