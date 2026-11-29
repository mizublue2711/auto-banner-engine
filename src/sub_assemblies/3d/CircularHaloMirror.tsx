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
 * Spatial contract mirrored from `CircularHaloMirror.meta.json` (Law 6).
 * Full intact circular disc (r = 1.65) with ground-contact pivot at [0, 0, 0]
 * and mirror center at [0, 1.65, 0] for universal reuse across scenes.
 */
export const CIRCULAR_HALO_MIRROR_META = {
  id: '3d.CircularHaloMirror',
  boundingBox: { x: 3.344, y: 3.344, z: 0.044 },
  pivots: {
    base: [0, 0, 0] as readonly [number, number, number],
    center: [0, 1.65, 0] as readonly [number, number, number],
  },
  sockets: {
    mirrorBaseAnchor: [0, 0, 0] as readonly [number, number, number],
    mirrorBackdropCenter: [0, 1.65, 0] as readonly [number, number, number],
    haloTopApex: [0, 3.3, 0] as readonly [number, number, number],
  },
  assemblyPresets: {
    obsidianZenPodiumSetOffset: [0, 0, -0.32] as readonly [number, number, number],
  },
} as const;

export interface CircularHaloMirrorProps {
  /**
   * Normalized timeline driver in [0.0, 1.0].
   * Controls mirror reflection bloom, clearcoat reveal, and metallic bezel sheen.
   */
  progress?: number | MotionValue<number>;
  /**
   * Standard PBR 6-File Texture Slot overrides applied to the mirror disc surface.
   */
  pbr?: Pbr6Slot;
  /**
   * Optional explicit mirror disc color override. Accepts hex or `var(--cap-...)`.
   */
  mirrorDiscColor?: string;
  /**
   * Optional explicit liquid bezel rim color override. Accepts hex or `var(--cap-...)`.
   */
  mirrorRimColor?: string;
  /**
   * Optional radius override (defaults to 1.65, keeping bottom grounded at y = 0).
   */
  radius?: number;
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

interface ResolvedMirrorTokens {
  discColor: string;
  rimColor: string;
  discRoughness: number;
  discMetalness: number;
  rimRoughness: number;
  rimMetalness: number;
}

const DEFAULT_TOKENS: ResolvedMirrorTokens = {
  discColor: '#181A1F',
  rimColor: '#E2E5EA',
  discRoughness: 0.06,
  discMetalness: 0.96,
  rimRoughness: 0.1,
  rimMetalness: 0.98,
};

// Explicit CSS variable declarations adhering to Law 4 (Dynamic CSS Variables).
const CAP_CSS_VARS = {
  discColor: 'var(--cap-mirror-disc, #181A1F)',
  rimColor: 'var(--cap-mirror-rim, #E2E5EA)',
  discRoughness: 'var(--cap-mirror-disc-roughness, 0.06)',
  discMetalness: 'var(--cap-mirror-disc-metalness, 0.96)',
  rimRoughness: 'var(--cap-mirror-rim-roughness, 0.10)',
  rimMetalness: 'var(--cap-mirror-rim-metalness, 0.98)',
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

function resolveMirrorTokens(
  themeElement: HTMLElement | null | undefined,
  overrides: { discColor?: string; rimColor?: string }
): ResolvedMirrorTokens {
  let computed: CSSStyleDeclaration | null = null;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const target = themeElement ?? document.documentElement;
    if (target) {
      computed = window.getComputedStyle(target);
    }
  }

  const discColor = resolveCssValue(
    overrides.discColor ?? CAP_CSS_VARS.discColor,
    computed,
    DEFAULT_TOKENS.discColor
  );
  const rimColor = resolveCssValue(
    overrides.rimColor ?? CAP_CSS_VARS.rimColor,
    computed,
    DEFAULT_TOKENS.rimColor
  );
  const discRoughnessStr = resolveCssValue(
    CAP_CSS_VARS.discRoughness,
    computed,
    String(DEFAULT_TOKENS.discRoughness)
  );
  const discMetalnessStr = resolveCssValue(
    CAP_CSS_VARS.discMetalness,
    computed,
    String(DEFAULT_TOKENS.discMetalness)
  );
  const rimRoughnessStr = resolveCssValue(
    CAP_CSS_VARS.rimRoughness,
    computed,
    String(DEFAULT_TOKENS.rimRoughness)
  );
  const rimMetalnessStr = resolveCssValue(
    CAP_CSS_VARS.rimMetalness,
    computed,
    String(DEFAULT_TOKENS.rimMetalness)
  );

  return {
    discColor,
    rimColor,
    discRoughness: parseUnitFloat(discRoughnessStr, DEFAULT_TOKENS.discRoughness, 0.01, 0.45),
    discMetalness: parseUnitFloat(discMetalnessStr, DEFAULT_TOKENS.discMetalness, 0.5, 1.0),
    rimRoughness: parseUnitFloat(rimRoughnessStr, DEFAULT_TOKENS.rimRoughness, 0.02, 0.45),
    rimMetalness: parseUnitFloat(rimMetalnessStr, DEFAULT_TOKENS.rimMetalness, 0.5, 1.0),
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
 * 3d.CircularHaloMirror — Pure Atomic SSOT Wide Circular Mirror Backdrop.
 * Full intact circular disc (r = 1.65) + liquid chrome bezel rim,
 * with ground-contact pivot at [0, 0, 0] and disc center at [0, radius, 0].
 */
export const CircularHaloMirror: React.FC<CircularHaloMirrorProps> = ({
  progress = 0,
  pbr,
  mirrorDiscColor,
  mirrorRimColor,
  radius = 1.65,
  themeElement,
  position,
  rotation,
  scale,
  visible = true,
}) => {
  const progressRef = useRef<number | MotionValue<number>>(progress);
  progressRef.current = progress;

  const safeRadius = Number.isFinite(radius) && radius > 0.1 ? radius : 1.65;

  const tokens = useMemo(
    () =>
      resolveMirrorTokens(themeElement, {
        discColor: mirrorDiscColor,
        rimColor: mirrorRimColor,
      }),
    [themeElement, mirrorDiscColor, mirrorRimColor]
  );

  // Full intact circular mirror disc + outer liquid bezel torus
  const geometries = useMemo(() => {
    const mirrorDisc = ensureUv2(
      new THREE.CylinderGeometry(safeRadius, safeRadius, 0.035, 64)
    );
    const bezelRim = ensureUv2(new THREE.TorusGeometry(safeRadius, 0.022, 16, 64));
    return { mirrorDisc, bezelRim };
  }, [safeRadius]);

  useEffect(() => {
    return () => {
      geometries.mirrorDisc.dispose();
      geometries.bezelRim.dispose();
    };
  }, [geometries]);

  // High-reflectance dark mirror disc material
  const discMaterial = useMemo(() => {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tokens.discColor),
      metalness: tokens.discMetalness,
      roughness: tokens.discRoughness,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
      envMapIntensity: 1.0,
    });
  }, [tokens.discColor, tokens.discMetalness, tokens.discRoughness]);

  // Liquid metallic bezel rim material
  const rimMaterial = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(tokens.rimColor),
      metalness: tokens.rimMetalness,
      roughness: tokens.rimRoughness,
      envMapIntensity: 1.15,
    });
  }, [tokens.rimColor, tokens.rimMetalness, tokens.rimRoughness]);

  useEffect(() => {
    return () => {
      discMaterial.dispose();
      rimMaterial.dispose();
    };
  }, [discMaterial, rimMaterial]);

  // Load optional PBR 6-File Slot textures (Law 5) onto the mirror disc with clean disposal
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
        discMaterial[prop] = null;
        discMaterial.needsUpdate = true;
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
        discMaterial[prop] = tex;
        discMaterial.needsUpdate = true;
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
    discMaterial,
  ]);

  // Deterministic reflection bloom & bezel sheen ramp in [0.0, 1.0] (pure progress-driven)
  const applyProgressState = (rawP: number) => {
    const ease = smoothstep(0.0, 1.0, clamp01(rawP));

    discMaterial.envMapIntensity = THREE.MathUtils.lerp(0.35, 1.45, ease);
    discMaterial.clearcoat = THREE.MathUtils.lerp(0.45, 1.0, ease);
    discMaterial.roughness = THREE.MathUtils.lerp(
      Math.min(0.24, tokens.discRoughness + 0.1),
      tokens.discRoughness,
      ease
    );

    rimMaterial.envMapIntensity = THREE.MathUtils.lerp(0.55, 1.6, ease);
    rimMaterial.roughness = THREE.MathUtils.lerp(
      Math.min(0.24, tokens.rimRoughness + 0.08),
      tokens.rimRoughness,
      ease
    );
  };

  useEffect(() => {
    applyProgressState(resolveProgressValue(progress));
  }, [progress, discMaterial, rimMaterial, tokens.discRoughness, tokens.rimRoughness]);

  useFrame(() => {
    applyProgressState(resolveProgressValue(progressRef.current));
  });

  return (
    <group
      name="CircularHaloMirror"
      position={position}
      rotation={rotation}
      scale={scale}
      visible={visible}
    >
      {/* Upright Full Circular Mirror Disc — bottom rim grounded at y = 0, center at [0, r, 0] */}
      <mesh
        name="circular_halo_mirror_disc"
        geometry={geometries.mirrorDisc}
        material={discMaterial}
        position={[0, safeRadius, 0]}
        rotation={[Math.PI * 0.5, 0, 0]}
        receiveShadow
      />

      {/* Liquid Metallic Halo Bezel Rim */}
      <mesh
        name="circular_halo_mirror_bezel"
        geometry={geometries.bezelRim}
        material={rimMaterial}
        position={[0, safeRadius, 0]}
        castShadow
      />

      {/* Spatial Socket Anchors (Law 6 — matches CircularHaloMirror.meta.json) */}
      <group
        name="socket_mirrorBaseAnchor"
        position={[0, 0, 0]}
      />
      <group
        name="socket_mirrorBackdropCenter"
        position={[0, safeRadius, 0]}
      />
      <group
        name="socket_haloTopApex"
        position={[0, safeRadius * 2, 0]}
      />
    </group>
  );
};

export default CircularHaloMirror;
