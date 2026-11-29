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
 * Spatial contract mirrored from `MatteBasaltPedestal.meta.json` (Law 6).
 * Local origin [0, 0, 0] is strictly grounded at the bottom center of the pedestal.
 */
export const MATTE_BASALT_PEDESTAL_META = {
  id: '3d.MatteBasaltPedestal',
  boundingBox: { x: 2.36, y: 0.298, z: 2.36 },
  pivots: {
    base: [0, 0, 0] as readonly [number, number, number],
    center: [0, 0.14, 0] as readonly [number, number, number],
  },
  sockets: {
    pedestalBaseAnchor: [0, 0, 0] as readonly [number, number, number],
    pedestalTopAnchor: [0, 0.28, 0] as readonly [number, number, number],
    contactShadowTarget: [0, 0.01, 0] as readonly [number, number, number],
  },
  assemblyPresets: {
    obsidianZenPodiumSetOffset: [0, 0, 0] as readonly [number, number, number],
  },
} as const;

export interface MatteBasaltPedestalProps {
  /**
   * Normalized timeline driver in [0.0, 1.0].
   * Smoothly settles the chamfer rim specular response and basalt ambient sheen.
   */
  progress?: number | MotionValue<number>;
  /**
   * Standard PBR 6-File Texture Slot overrides for the matte basalt stone surface.
   */
  pbr?: Pbr6Slot;
  /**
   * Optional explicit color override. Accepts hex or `var(--cap-...)` expressions.
   */
  pedestalColor?: string;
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

interface ResolvedPedestalTokens {
  pedestalColor: string;
  roughness: number;
  metalness: number;
}

const DEFAULT_TOKENS: ResolvedPedestalTokens = {
  pedestalColor: '#141518',
  roughness: 0.85,
  metalness: 0.04,
};

// Explicit CSS variable declarations adhering to Law 4 (Dynamic CSS Variables).
const CAP_CSS_VARS = {
  pedestalColor: 'var(--cap-pedestal-color, #141518)',
  roughness: 'var(--cap-pedestal-roughness, 0.85)',
  metalness: 'var(--cap-pedestal-metalness, 0.04)',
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

function resolvePedestalTokens(
  themeElement: HTMLElement | null | undefined,
  pedestalColorOverride?: string
): ResolvedPedestalTokens {
  let computed: CSSStyleDeclaration | null = null;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const target = themeElement ?? document.documentElement;
    if (target) {
      computed = window.getComputedStyle(target);
    }
  }

  const pedestalColor = resolveCssValue(
    pedestalColorOverride ?? CAP_CSS_VARS.pedestalColor,
    computed,
    DEFAULT_TOKENS.pedestalColor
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

  return {
    pedestalColor,
    roughness: parseUnitFloat(roughnessStr, DEFAULT_TOKENS.roughness, 0.4, 1.0),
    metalness: parseUnitFloat(metalnessStr, DEFAULT_TOKENS.metalness, 0.0, 0.35),
  };
}

/**
 * Ensures `uv2` exists on BufferGeometry so PBR `aoMap` renders accurately.
 */
function ensureUv2(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geometry.getAttribute('uv');
  if (uv && !geometry.getAttribute('uv2')) {
    geometry.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uv.array), 2));
  }
  return geometry;
}

/**
 * Deterministic fine mineral basalt micro-roughness texture fallback
 * when no external `pbr.roughness` map is supplied.
 */
function createProceduralBasaltRoughnessTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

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
 * 3d.MatteBasaltPedestal — Pure Atomic SSOT Basalt Stone Pedestal.
 * Ground-contact pivot at [0, 0, 0], top product anchor at [0, 0.28, 0].
 * Composed strictly of the tapered basalt cylinder block and top chamfer torus rim.
 */
export const MatteBasaltPedestal: React.FC<MatteBasaltPedestalProps> = ({
  progress = 0,
  pbr,
  pedestalColor,
  themeElement,
  position,
  rotation,
  scale,
  visible = true,
}) => {
  const progressRef = useRef<number | MotionValue<number>>(progress);
  progressRef.current = progress;

  const tokens = useMemo(
    () => resolvePedestalTokens(themeElement, pedestalColor),
    [themeElement, pedestalColor]
  );

  const proceduralRoughnessMap = useMemo(
    () => createProceduralBasaltRoughnessTexture(),
    []
  );

  useEffect(() => {
    return () => {
      proceduralRoughnessMap?.dispose();
    };
  }, [proceduralRoughnessMap]);

  // Pure procedural basalt geometries (Cylinder block + horizontal top chamfer rim)
  const geometries = useMemo(() => {
    const bodyCylinder = ensureUv2(new THREE.CylinderGeometry(1.1, 1.18, 0.28, 64));
    const topChamferTorus = ensureUv2(new THREE.TorusGeometry(1.09, 0.018, 16, 64));
    return { bodyCylinder, topChamferTorus };
  }, []);

  useEffect(() => {
    return () => {
      geometries.bodyCylinder.dispose();
      geometries.topChamferTorus.dispose();
    };
  }, [geometries]);

  // Matte Basalt stone material (body) & subtly honed chamfer material (top edge)
  const bodyMaterial = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(tokens.pedestalColor),
      roughness: tokens.roughness,
      metalness: tokens.metalness,
      flatShading: false,
      roughnessMap: proceduralRoughnessMap,
      envMapIntensity: 0.75,
    });
  }, [tokens.pedestalColor, tokens.roughness, tokens.metalness, proceduralRoughnessMap]);

  const chamferMaterial = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(tokens.pedestalColor),
      roughness: tokens.roughness,
      metalness: tokens.metalness,
      flatShading: false,
      roughnessMap: proceduralRoughnessMap,
      envMapIntensity: 0.85,
    });
  }, [tokens.pedestalColor, tokens.roughness, tokens.metalness, proceduralRoughnessMap]);

  useEffect(() => {
    return () => {
      bodyMaterial.dispose();
      chamferMaterial.dispose();
    };
  }, [bodyMaterial, chamferMaterial]);

  // Load optional PBR 6-File Slot textures (Law 5) with clean async disposal
  const pbrAlbedo = pbr?.albedo;
  const pbrNormal = pbr?.normal;
  const pbrRoughness = pbr?.roughness;
  const pbrMetallic = pbr?.metallic;
  const pbrEmissive = pbr?.emissive;
  const pbrAo = pbr?.ao;

  useEffect(() => {
    const materials: THREE.MeshStandardMaterial[] = [bodyMaterial, chamferMaterial];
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
      fallback?: THREE.Texture | null;
    }> = [
      { url: pbrAlbedo, prop: 'map', isColor: true },
      { url: pbrNormal, prop: 'normalMap', isColor: false },
      {
        url: pbrRoughness,
        prop: 'roughnessMap',
        isColor: false,
        fallback: proceduralRoughnessMap,
      },
      { url: pbrMetallic, prop: 'metalnessMap', isColor: false },
      { url: pbrEmissive, prop: 'emissiveMap', isColor: true },
      { url: pbrAo, prop: 'aoMap', isColor: false },
    ];

    slotSpecs.forEach(({ url, prop, isColor, fallback }) => {
      if (!url) {
        materials.forEach((mat) => {
          mat[prop] = fallback ?? null;
          mat.needsUpdate = true;
        });
        return;
      }

      loader.load(
        url,
        (tex) => {
          if (cancelled) {
            tex.dispose();
            return;
          }
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          tex.needsUpdate = true;
          loadedTextures.push(tex);
          materials.forEach((mat) => {
            mat[prop] = tex;
            mat.needsUpdate = true;
          });
        },
        undefined,
        () => {
          if (!cancelled && fallback) {
            materials.forEach((mat) => {
              mat[prop] = fallback;
              mat.needsUpdate = true;
            });
          }
        }
      );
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
    proceduralRoughnessMap,
    bodyMaterial,
    chamferMaterial,
  ]);

  // Deterministic timeline driver in [0.0, 1.0] (pure progress-driven, zero timer side effects)
  const applyProgressState = (rawP: number) => {
    const ease = smoothstep(0.0, 1.0, clamp01(rawP));
    bodyMaterial.envMapIntensity = THREE.MathUtils.lerp(0.65, 1.0, ease);
    chamferMaterial.envMapIntensity = THREE.MathUtils.lerp(0.7, 1.15, ease);
    chamferMaterial.roughness = THREE.MathUtils.lerp(
      Math.min(1.0, tokens.roughness + 0.03),
      Math.max(0.68, tokens.roughness - 0.11),
      ease
    );
  };

  useEffect(() => {
    applyProgressState(resolveProgressValue(progress));
  }, [progress, bodyMaterial, chamferMaterial, tokens.roughness]);

  useFrame(() => {
    applyProgressState(resolveProgressValue(progressRef.current));
  });

  return (
    <group
      name="MatteBasaltPedestal"
      position={position}
      rotation={rotation}
      scale={scale}
      visible={visible}
    >
      {/* Basalt Stone Cylinder Block — bottom grounded at y = 0 */}
      <mesh
        name="basalt_pedestal_body"
        geometry={geometries.bodyCylinder}
        material={bodyMaterial}
        position={[0, 0.14, 0]}
        castShadow
        receiveShadow
      />

      {/* Top Honed Chamfer Rim — horizontal ring at y = 0.28 */}
      <mesh
        name="basalt_pedestal_top_chamfer"
        geometry={geometries.topChamferTorus}
        material={chamferMaterial}
        position={[0, 0.28, 0]}
        rotation={[Math.PI * 0.5, 0, 0]}
        castShadow
        receiveShadow
      />

      {/* Spatial Socket Anchors (Law 6 — matches MatteBasaltPedestal.meta.json) */}
      <group
        name="socket_pedestalTopAnchor"
        position={[
          MATTE_BASALT_PEDESTAL_META.sockets.pedestalTopAnchor[0],
          MATTE_BASALT_PEDESTAL_META.sockets.pedestalTopAnchor[1],
          MATTE_BASALT_PEDESTAL_META.sockets.pedestalTopAnchor[2],
        ]}
      />
      <group
        name="socket_contactShadowTarget"
        position={[
          MATTE_BASALT_PEDESTAL_META.sockets.contactShadowTarget[0],
          MATTE_BASALT_PEDESTAL_META.sockets.contactShadowTarget[1],
          MATTE_BASALT_PEDESTAL_META.sockets.contactShadowTarget[2],
        ]}
      />
    </group>
  );
};

export default MatteBasaltPedestal;
