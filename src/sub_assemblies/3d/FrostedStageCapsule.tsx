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
 * Spatial contract mirrored from `FrostedStageCapsule.meta.json` (Law 6).
 */
export const FROSTED_STAGE_CAPSULE_META = {
  id: '3d.FrostedStageCapsule',
  boundingBox: { x: 1.2, y: 2.4, z: 0.8 },
  pivots: {
    center: [0, 0, 0] as readonly [number, number, number],
    base: [0, -1.2, 0] as readonly [number, number, number],
  },
  sockets: {
    stageBaseAnchor: [0, -1.2, 0] as readonly [number, number, number],
    ambientBounceLightTarget: [0, 1.2, 0.35] as readonly [number, number, number],
    frontDisplayMount: [0, 0, 0.42] as readonly [number, number, number],
  },
} as const;

export interface FrostedStageCapsuleProps {
  /**
   * Normalized timeline driver in [0.0, 1.0].
   * - 0.0 -> 0.5: Ramps internal amber neon core emission and frosted opal subsurface scattering.
   * - 0.5 -> 1.0: Tilts capsule 8 degrees for specular edge sweep.
   */
  progress?: number | MotionValue<number>;
  /**
   * Enable the warm amber specular bounce PointLight at `ambientBounceLightTarget`.
   */
  enableBounceLight?: boolean;
  /**
   * Enable the soft multi-layered contact ambient-occlusion shadow plane at `stageBaseAnchor`.
   */
  enableContactShadow?: boolean;
  /**
   * Standard PBR 6-File Texture Slot overrides for the frosted opal outer shell.
   */
  pbr?: Pbr6Slot;
  /**
   * Optional explicit CSS variable / color overrides. Accepts hex or `var(--cap-...)` expressions.
   */
  glassTint?: string;
  neonAmber?: string;
  /**
   * Optional DOM element used as the style root when resolving `var(--cap-...)` custom properties.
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

interface ResolvedStageTokens {
  glassTint: string;
  neonAmber: string;
  amberDeep: string;
  roughness: number;
  transmission: number;
  shadowColor: string;
}

const DEFAULT_TOKENS: ResolvedStageTokens = {
  glassTint: '#F8F8F8',
  neonAmber: '#F26B1C',
  amberDeep: '#F37830',
  roughness: 0.3,
  transmission: 0.8,
  shadowColor: '#1C0E05',
};

// Explicit CSS variable declarations adhering to Law 4 (Dynamic CSS Variables).
const CAP_CSS_VARS = {
  glassTint: 'var(--cap-glass-tint, #F8F8F8)',
  neonAmber: 'var(--cap-neon-amber, #F26B1C)',
  amberDeep: 'var(--cap-amber-deep, #F37830)',
  roughness: 'var(--cap-glass-roughness, 0.30)',
  transmission: 'var(--cap-glass-transmission, 0.80)',
  shadowColor: 'var(--cap-shadow-color, #1C0E05)',
} as const;

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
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
    fallback: (match[2] ?? '').trim(),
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

function resolveStageTokens(
  themeElement: HTMLElement | null | undefined,
  overrides: {
    glassTint?: string;
    neonAmber?: string;
  }
): ResolvedStageTokens {
  let computed: CSSStyleDeclaration | null = null;
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const target = themeElement ?? document.documentElement;
    if (target) {
      computed = window.getComputedStyle(target);
    }
  }

  const glassTint = resolveCssValue(
    overrides.glassTint ?? CAP_CSS_VARS.glassTint,
    computed,
    DEFAULT_TOKENS.glassTint
  );
  const neonAmber = resolveCssValue(
    overrides.neonAmber ?? CAP_CSS_VARS.neonAmber,
    computed,
    DEFAULT_TOKENS.neonAmber
  );
  const amberDeep = resolveCssValue(
    CAP_CSS_VARS.amberDeep,
    computed,
    DEFAULT_TOKENS.amberDeep
  );
  const roughnessStr = resolveCssValue(
    CAP_CSS_VARS.roughness,
    computed,
    String(DEFAULT_TOKENS.roughness)
  );
  const transmissionStr = resolveCssValue(
    CAP_CSS_VARS.transmission,
    computed,
    String(DEFAULT_TOKENS.transmission)
  );
  const shadowColor = resolveCssValue(
    CAP_CSS_VARS.shadowColor,
    computed,
    DEFAULT_TOKENS.shadowColor
  );

  return {
    glassTint,
    neonAmber,
    amberDeep,
    roughness: parseUnitFloat(roughnessStr, DEFAULT_TOKENS.roughness, 0.15, 0.65),
    transmission: parseUnitFloat(transmissionStr, DEFAULT_TOKENS.transmission, 0.4, 0.95),
    shadowColor,
  };
}

/**
 * Generates a subtle procedural micro-frosted glass roughness map
 * used as fallback when no external PBR textures are provided in `pbr`.
 */
function createProceduralFrostedRoughnessTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 133742;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const grain = (seed >>> 24) / 255;
    const val = Math.round(185 + grain * 42);
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Ensures `uv2` exists on any BufferGeometry so PBR `aoMap` renders accurately.
 */
function ensureUv2(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const uv = geometry.getAttribute('uv');
  if (uv && !geometry.getAttribute('uv2')) {
    geometry.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uv.array), 2));
  }
  return geometry;
}

/**
 * Custom GLSL volumetric amber neon core shader.
 * Produces a luminous inner heat gradient that scatters through the frosted opal shell.
 */
const AMBER_CORE_VERTEX_SHADER = /* glsl */ `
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
`;

const AMBER_CORE_FRAGMENT_SHADER = /* glsl */ `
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

    // Subtle vertical luminance gradient for volumetric depth
    float verticalGrad = smoothstep(-1.1, 1.1, vLocalPos.y) * 0.2 + 0.9;

    vec3 baseCol = mix(uDeepAmberColor, uAmberColor, coreHotspot);
    vec3 whiteHotCenter = mix(baseCol, vec3(1.0, 0.9, 0.72), coreHotspot * 0.42 * uScatter);
    vec3 finalCol = (whiteHotCenter + uAmberColor * rimGlow * 0.55) * uIntensity * verticalGrad;

    float alpha = clamp(0.72 + coreHotspot * 0.28, 0.0, 1.0);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

/**
 * Custom GLSL soft multi-layered contact shadow & warm amber caustic bounce plane.
 */
const CONTACT_SHADOW_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CONTACT_SHADOW_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uShadowColor;
  uniform vec3 uAmberColor;
  uniform float uBounceStrength;

  varying vec2 vUv;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float dist = length(centered * vec2(1.0, 1.25));

    // Dual-layer soft AO falloff (no hard edge)
    float innerAo = exp(-dist * dist * 5.5) * 0.42;
    float outerPenumbra = exp(-dist * dist * 1.9) * 0.22;
    float aoAlpha = clamp(innerAo + outerPenumbra, 0.0, 0.65);

    // Warm amber subsurface bounce ring bleeding onto stage surface
    float causticRing = exp(-pow(dist - 0.34, 2.0) * 9.0) * 0.28 * uBounceStrength;

    vec3 color = mix(uShadowColor, uAmberColor, clamp(causticRing * 2.1, 0.0, 0.7));
    float alpha = clamp(aoAlpha + causticRing * 0.5, 0.0, 0.75) * smoothstep(1.0, 0.65, dist);

    gl_FragColor = vec4(color, alpha);
  }
`;

export const FrostedStageCapsule: React.FC<FrostedStageCapsuleProps> = ({
  progress = 0.72,
  enableBounceLight = true,
  enableContactShadow = true,
  pbr,
  glassTint,
  neonAmber,
  themeElement,
  ...groupProps
}) => {
  const rootGroupRef = useRef<THREE.Group>(null);
  const rigGroupRef = useRef<THREE.Group>(null);
  const coreGroupRef = useRef<THREE.Group>(null);
  const bounceLightRef = useRef<THREE.PointLight>(null);

  const tokens = useMemo(
    () =>
      resolveStageTokens(themeElement, {
        glassTint,
        neonAmber,
      }),
    [themeElement, glassTint, neonAmber]
  );

  // Frosted Milky Opal Glass PBR Material for the outer capsule shell
  const shellMaterial = useMemo(() => {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tokens.glassTint),
      transmission: tokens.transmission,
      thickness: 0.72,
      ior: 1.47,
      roughness: tokens.roughness,
      metalness: 0.02,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
      sheen: 0.65,
      sheenRoughness: 0.38,
      sheenColor: new THREE.Color('#FFFFFF'),
      attenuationColor: new THREE.Color(tokens.neonAmber),
      attenuationDistance: 0.75,
      emissive: new THREE.Color(tokens.neonAmber),
      emissiveIntensity: 0.08,
      iridescence: 0.16,
      iridescenceIOR: 1.33,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    });
  }, [tokens.glassTint, tokens.transmission, tokens.roughness, tokens.neonAmber]);

  useEffect(() => {
    return () => {
      shellMaterial.dispose();
    };
  }, [shellMaterial]);

  const proceduralRoughnessMap = useMemo(
    () => createProceduralFrostedRoughnessTexture(),
    []
  );

  useEffect(() => {
    return () => {
      proceduralRoughnessMap?.dispose();
    };
  }, [proceduralRoughnessMap]);

  // Outer frosted opal capsule shell (1.2 x 2.4 x 0.8 bounding envelope) & internal amber neon chamber
  const shellGeometries = useMemo(() => {
    // Capsule radius = 0.58, cylinder length = 1.24 -> total height = 2.40
    // Width = 1.16, Z scaled by 0.68 -> depth = 0.79
    const outerCapsule = new THREE.CapsuleGeometry(0.58, 1.24, 24, 48);
    outerCapsule.scale(1.0, 1.0, 0.68);
    ensureUv2(outerCapsule);

    const innerAmberChamber = new THREE.CapsuleGeometry(0.34, 0.98, 20, 40);
    innerAmberChamber.scale(1.0, 1.0, 0.58);
    ensureUv2(innerAmberChamber);

    const contactPlane = new THREE.PlaneGeometry(1.75, 1.25);

    return {
      outerCapsule,
      innerAmberChamber,
      contactPlane,
    };
  }, []);

  useEffect(() => {
    return () => {
      shellGeometries.outerCapsule.dispose();
      shellGeometries.innerAmberChamber.dispose();
      shellGeometries.contactPlane.dispose();
    };
  }, [shellGeometries]);

  // Volumetric Amber Neon Core ShaderMaterial
  const amberCoreMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: AMBER_CORE_VERTEX_SHADER,
      fragmentShader: AMBER_CORE_FRAGMENT_SHADER,
      uniforms: {
        uAmberColor: { value: new THREE.Color(tokens.neonAmber) },
        uDeepAmberColor: { value: new THREE.Color(tokens.amberDeep) },
        uIntensity: { value: 0.45 },
        uScatter: { value: 0.25 },
      },
      transparent: true,
      depthWrite: true,
      toneMapped: false,
    });
  }, [tokens.neonAmber, tokens.amberDeep]);

  // Contact AO + Warm Amber Bounce ShaderMaterial
  const contactShadowMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: CONTACT_SHADOW_VERTEX_SHADER,
      fragmentShader: CONTACT_SHADOW_FRAGMENT_SHADER,
      uniforms: {
        uShadowColor: { value: new THREE.Color(tokens.shadowColor) },
        uAmberColor: { value: new THREE.Color(tokens.neonAmber) },
        uBounceStrength: { value: 0.25 },
      },
      transparent: true,
      depthWrite: false,
    });
  }, [tokens.shadowColor, tokens.neonAmber]);

  useEffect(() => {
    return () => {
      amberCoreMaterial.dispose();
      contactShadowMaterial.dispose();
    };
  }, [amberCoreMaterial, contactShadowMaterial]);

  // Load optional PBR 6-File Slot textures (Law 5)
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
        shellMaterial[prop] = fallback ?? null;
        shellMaterial.needsUpdate = true;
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
          shellMaterial[prop] = tex;
          shellMaterial.needsUpdate = true;
        },
        undefined,
        () => {
          if (!cancelled && fallback) {
            shellMaterial[prop] = fallback;
            shellMaterial.needsUpdate = true;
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
    shellMaterial,
  ]);

  // Apply deterministic animation state from progress in [0.0, 1.0]
  const applyProgressState = (rawP: number) => {
    const p = clamp01(rawP);

    // Phase 1 (0.0 -> 0.5): Amber neon core ignition & frosted opal subsurface scattering
    const phase1 = smoothstep(0.0, 0.5, p);
    const coreIntensity = THREE.MathUtils.lerp(0.45, 2.55, phase1);
    const scatterAmount = THREE.MathUtils.lerp(0.2, 1.0, phase1);

    amberCoreMaterial.uniforms.uIntensity.value = coreIntensity;
    amberCoreMaterial.uniforms.uScatter.value = scatterAmount;
    contactShadowMaterial.uniforms.uBounceStrength.value = scatterAmount;

    if (coreGroupRef.current) {
      const coreBreath = THREE.MathUtils.lerp(0.92, 1.02, phase1);
      coreGroupRef.current.scale.setScalar(coreBreath);
    }

    shellMaterial.emissiveIntensity = THREE.MathUtils.lerp(0.04, 0.34, phase1);
    shellMaterial.attenuationDistance = THREE.MathUtils.lerp(0.95, 0.42, phase1);

    if (bounceLightRef.current) {
      bounceLightRef.current.intensity = THREE.MathUtils.lerp(0.35, 3.2, phase1);
    }

    // Phase 2 (0.5 -> 1.0): 8-degree specular rim tilt
    const phase2 = clamp01((p - 0.5) / 0.5);
    const tiltEase = easeInOutCubic(phase2);

    if (rigGroupRef.current) {
      rigGroupRef.current.rotation.y = THREE.MathUtils.degToRad(8) * tiltEase;
      rigGroupRef.current.rotation.x = THREE.MathUtils.degToRad(-2.2) * tiltEase;
    }
  };

  useEffect(() => {
    applyProgressState(resolveProgressValue(progress));
  });

  useFrame(() => {
    applyProgressState(resolveProgressValue(progress));
  });

  return (
    <group
      ref={rootGroupRef}
      name="FrostedStageCapsule"
      userData={{ meta: FROSTED_STAGE_CAPSULE_META }}
      {...groupProps}
    >
      {/* Articulated stage prop rig pivoted at [0, 0, 0] */}
      <group ref={rigGroupRef} name="stage_capsule_rig">
        {/* 1. Internal Amber Neon Core Chamber (Volumetric Subsurface Driver) */}
        <group ref={coreGroupRef} name="amber_neon_core_group">
          <mesh
            name="amber_neon_chamber_core"
            geometry={shellGeometries.innerAmberChamber}
            material={amberCoreMaterial}
            position={[0, 0, -0.02]}
            renderOrder={1}
          />
        </group>

        {/* 2. Outer Frosted Milky Opal Glass Capsule Shell (1.2 x 2.4 x 0.8 volume) */}
        <mesh
          name="frosted_opal_capsule_shell"
          geometry={shellGeometries.outerCapsule}
          material={shellMaterial}
          renderOrder={2}
          castShadow
          receiveShadow
        />
      </group>

      {/* 3. Standard Spatial Sockets (Law 6 — matches FrostedStageCapsule.meta.json) */}
      <group
        name="socket_stageBaseAnchor"
        position={[
          FROSTED_STAGE_CAPSULE_META.sockets.stageBaseAnchor[0],
          FROSTED_STAGE_CAPSULE_META.sockets.stageBaseAnchor[1],
          FROSTED_STAGE_CAPSULE_META.sockets.stageBaseAnchor[2],
        ]}
      >
        {enableContactShadow && (
          <mesh
            name="contact_ao_shadow_plane"
            geometry={shellGeometries.contactPlane}
            material={contactShadowMaterial}
            rotation={[-Math.PI * 0.5, 0, 0]}
            position={[0, -0.02, 0]}
          />
        )}
      </group>

      <group
        name="socket_ambientBounceLightTarget"
        position={[
          FROSTED_STAGE_CAPSULE_META.sockets.ambientBounceLightTarget[0],
          FROSTED_STAGE_CAPSULE_META.sockets.ambientBounceLightTarget[1],
          FROSTED_STAGE_CAPSULE_META.sockets.ambientBounceLightTarget[2],
        ]}
      >
        {enableBounceLight && (
          <pointLight
            ref={bounceLightRef}
            name="warm_amber_specular_bounce_light"
            color={tokens.neonAmber}
            intensity={0.35}
            distance={4.5}
            decay={2}
          />
        )}
      </group>

      <group
        name="socket_frontDisplayMount"
        position={[
          FROSTED_STAGE_CAPSULE_META.sockets.frontDisplayMount[0],
          FROSTED_STAGE_CAPSULE_META.sockets.frontDisplayMount[1],
          FROSTED_STAGE_CAPSULE_META.sockets.frontDisplayMount[2],
        ]}
      />
    </group>
  );
};

export default FrostedStageCapsule;
