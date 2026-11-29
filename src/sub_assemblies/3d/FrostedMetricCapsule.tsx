import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import helvetikerBoldJson from 'three/examples/fonts/helvetiker_bold.typeface.json';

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
 * Spatial contract mirrored from `FrostedMetricCapsule.meta.json` (Law 6).
 */
export const FROSTED_METRIC_CAPSULE_META = {
  id: '3d.FrostedMetricCapsule',
  boundingBox: { x: 2.35, y: 1.5, z: 0.91 },
  pivots: {
    center: [0, 0, 0] as readonly [number, number, number],
    base: [0, -0.78, 0] as readonly [number, number, number],
  },
  sockets: {
    metricBaseAnchor: [0, -0.78, 0] as readonly [number, number, number],
    ambientBounceLightTarget: [0, 0.95, 0.45] as readonly [number, number, number],
    subscriptLabelSlot: [0.85, -0.68, 0.28] as readonly [number, number, number],
  },
} as const;

export interface FrostedMetricCapsuleProps {
  /**
   * Normalized timeline driver in [0.0, 1.0].
   * - 0.0 -> 0.5: Ramps internal HDR orange core emission and warm attenuation glow.
   * - 0.5 -> 1.0: Tilts assembly 8 degrees for clearcoat specular rim sweep and elastically drifts the two `%` droplets.
   */
  progress?: number | MotionValue<number>;
  /**
   * Numeric or formatted metric string rendered via Dual-Font-Weight TextGeometry (e.g. "30", "98", "4.5").
   */
  value?: string | number;
  /**
   * Show the superscript `%` symbol with sculpted frosted glass serum micro-droplets.
   */
  showPercent?: boolean;
  /**
   * Enable the warm amber specular bounce PointLight at `ambientBounceLightTarget`.
   */
  enableBounceLight?: boolean;
  /**
   * Enable the soft multi-layered contact ambient-occlusion shadow plane at `metricBaseAnchor`.
   */
  enableContactShadow?: boolean;
  /**
   * Standard PBR 6-File Texture Slot overrides for the frosted glass outer text shell.
   */
  pbr?: Pbr6Slot;
  /**
   * Optional explicit CSS variable / color overrides. Accepts hex or `var(--cap-...)` expressions.
   */
  glassTint?: string;
  neonAmber?: string;
  attenuationAmber?: string;
  /**
   * HDR emission multiplier for the opaque Regular-weight inner core (drives UnrealBloomPass).
   */
  coreEmissionIntensity?: number;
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

interface ResolvedCapTokens {
  glassTint: string;
  neonAmber: string;
  attenuationAmber: string;
  roughness: number;
  transmission: number;
  shadowColor: string;
}

const DEFAULT_TOKENS: ResolvedCapTokens = {
  glassTint: '#FFE6D2',
  neonAmber: '#FFFFFF',
  attenuationAmber: '#F26B1C',
  roughness: 0.34,
  transmission: 0.82,
  shadowColor: '#1C0E05',
};

// Explicit CSS variable declarations adhering to Law 4 (Dynamic CSS Variables).
const CAP_CSS_VARS = {
  glassTint: 'var(--cap-glass-tint, #FFE6D2)',
  neonAmber: 'var(--cap-neon-amber, #FFFFFF)',
  attenuationAmber: 'var(--cap-attenuation-amber, #F26B1C)',
  roughness: 'var(--cap-glass-roughness, 0.34)',
  transmission: 'var(--cap-glass-transmission, 0.82)',
  shadowColor: 'var(--cap-shadow-color, #1C0E05)',
} as const;

// Parsed Three.js Font instance (singleton cache — zero runtime network fetches)
const HELVETIKER_BOLD_FONT = new Font(
  helvetikerBoldJson as unknown as Parameters<typeof Font>[0]
);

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

/**
 * Deterministic damped-elastic wave purely driven by normalized progress t in [0, 1].
 */
function elasticDrift(t: number, phaseOffset: number): number {
  const x = clamp01(t);
  const envelope = Math.sin(x * Math.PI);
  const oscillation =
    Math.sin(x * Math.PI * 2.5 + phaseOffset) * Math.exp(-1.35 * x);
  return envelope * 0.65 + oscillation * 0.45;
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

function resolveCapTokens(
  themeElement: HTMLElement | null | undefined,
  overrides: {
    glassTint?: string;
    neonAmber?: string;
    attenuationAmber?: string;
  }
): ResolvedCapTokens {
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
  const attenuationAmber = resolveCssValue(
    overrides.attenuationAmber ?? CAP_CSS_VARS.attenuationAmber,
    computed,
    DEFAULT_TOKENS.attenuationAmber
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
    attenuationAmber,
    roughness: parseUnitFloat(roughnessStr, DEFAULT_TOKENS.roughness, 0.15, 0.65),
    transmission: parseUnitFloat(transmissionStr, DEFAULT_TOKENS.transmission, 0.5, 0.99),
    shadowColor,
  };
}

/**
 * Generates a high-key micro-frosted glass roughness canvas map (values 234..255)
 * so multiplying by `roughness` preserves exact frosted diffusion with tactile micro-grain.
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
    const val = Math.round(234 + grain * 21);
    data[i] = val;
    data[i + 1] = val;
    data[i + 2] = val;
    data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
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
 * Offsets a closed 2D polygon contour by a constant perpendicular distance into the glyph interior.
 * - For outer boundaries (`isHole = false`): shrinks inward by `insetDelta`.
 * - For hole boundaries (`isHole = true`): expands outward by `insetDelta`.
 * Guarantees Distance(Core, OuterBorder) === Distance(Core, InnerHoleBorder).
 */
function offsetContourPoints(
  rawPoints: THREE.Vector2[],
  insetDelta: number,
  isHole: boolean
): THREE.Vector2[] {
  // 1. Deduplicate consecutive coincident points
  const pts: THREE.Vector2[] = [];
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
  // Determine whether the material interior lies to the right (+1) or left (-1) of each directed edge:
  // - Outer CW or Hole CCW -> interior is to the right of edge (+e.y, -e.x)
  // - Outer CCW or Hole CW -> interior is to the left of edge (-e.y, +e.x)
  const useRightNormal = isHole ? !isCW : isCW;

  const n = pts.length;
  const edgeNormals: THREE.Vector2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = useRightNormal ? dy / len : -dy / len;
    const ny = useRightNormal ? -dx / len : dx / len;
    edgeNormals[i] = new THREE.Vector2(nx, ny);
  }

  // 2. Compute miter-clamped vertex offsets
  const offsetPts: THREE.Vector2[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const nPrev = edgeNormals[(i - 1 + n) % n];
    const nNext = edgeNormals[i];
    const bx = nPrev.x + nNext.x;
    const by = nPrev.y + nNext.y;
    const bLen = Math.hypot(bx, by);
    let ox: number;
    let oy: number;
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

  // 3. Guard against tight concave edge inversions (segment reversal check)
  const cleaned: THREE.Vector2[] = [];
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

    // Skip vertices where both incident segments folded backward
    if (origDotNext < 0 && origDotPrev < 0) continue;
    if (cleaned.length === 0 || cleaned[cleaned.length - 1].distanceToSquared(currOff) > 1e-8) {
      cleaned.push(currOff);
    }
  }

  return cleaned.length >= 3 ? cleaned : offsetPts;
}

/**
 * Generates constant-inset medial core THREE.Shapes from a glyph's Bold outer shapes.
 */
function createInsetGlyphShapes(
  boldShapes: THREE.Shape[],
  insetDelta: number,
  curveSegments = 28
): THREE.Shape[] {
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

/**
 * Sculpted zero-gravity teardrop serum micro-droplet outer glass shell (LatheGeometry).
 */
function createSerumDropletGeometry(radius = 0.118, height = 0.26): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [];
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
    float dist = length(centered * vec2(1.0, 1.45));

    float innerAo = exp(-dist * dist * 5.5) * 0.42;
    float outerPenumbra = exp(-dist * dist * 1.9) * 0.22;
    float aoAlpha = clamp(innerAo + outerPenumbra, 0.0, 0.65);

    float causticRing = exp(-pow(dist - 0.34, 2.0) * 9.0) * 0.32 * uBounceStrength;

    vec3 color = mix(uShadowColor, uAmberColor, clamp(causticRing * 2.1, 0.0, 0.72));
    float alpha = clamp(aoAlpha + causticRing * 0.55, 0.0, 0.75) * smoothstep(1.0, 0.65, dist);

    gl_FragColor = vec4(color, alpha);
  }
`;

export const FrostedMetricCapsule: React.FC<FrostedMetricCapsuleProps> = ({
  progress = 0.72,
  value = '30',
  showPercent = true,
  enableBounceLight = true,
  enableContactShadow = true,
  pbr,
  glassTint,
  neonAmber,
  attenuationAmber,
  coreEmissionIntensity = 3.0,
  themeElement,
  ...groupProps
}) => {
  const rootGroupRef = useRef<THREE.Group>(null);
  const rigGroupRef = useRef<THREE.Group>(null);
  const coreGroupRef = useRef<THREE.Group>(null);
  const upperDropletRef = useRef<THREE.Group>(null);
  const lowerDropletRef = useRef<THREE.Group>(null);
  const bounceLightRef = useRef<THREE.PointLight>(null);

  const tokens = useMemo(
    () =>
      resolveCapTokens(themeElement, {
        glassTint,
        neonAmber,
        attenuationAmber,
      }),
    [themeElement, glassTint, neonAmber, attenuationAmber]
  );

  // Layer 1 (Inner Core): Pure White-Hot Incandescent Filament (#FFFFFF, toneMapped: false)
  // Renders into Three.js's transmission buffer so the milky orange outer shell dyes & diffuses it.
  const baseCoreColor = useMemo(
    () => new THREE.Color(tokens.neonAmber),
    [tokens.neonAmber]
  );

  const innerCoreMaterial = useMemo(() => {
    const base = new THREE.Color(tokens.neonAmber);
    const hdrColor = new THREE.Color().setRGB(
      base.r * coreEmissionIntensity,
      base.g * coreEmissionIntensity,
      base.b * coreEmissionIntensity
    );
    return new THREE.MeshBasicMaterial({
      color: hdrColor,
      toneMapped: false,
      transparent: false,
      depthWrite: true,
    });
  }, [tokens.neonAmber, coreEmissionIntensity]);

  // Layer 2 (Outer Shell): Frosted Milky Peach-White Glass MeshPhysicalMaterial (Solution A)
  const outerShellMaterial = useMemo(() => {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tokens.glassTint), // #FFE6D2
      transmission: tokens.transmission, // 0.82
      roughness: tokens.roughness, // 0.34
      metalness: 0.0,
      ior: 1.47,
      thickness: 0.28,
      attenuationColor: new THREE.Color(tokens.attenuationAmber), // #F26B1C
      attenuationDistance: 1.1,
      emissive: new THREE.Color(tokens.attenuationAmber), // #F26B1C
      emissiveIntensity: 0.18,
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
  }, [tokens.glassTint, tokens.transmission, tokens.roughness, tokens.attenuationAmber]);

  // Cohesive milky orange serum glass shell for `%` slash & serum droplets
  const percentShellMaterial = useMemo(() => {
    return outerShellMaterial.clone();
  }, [outerShellMaterial]);

  useEffect(() => {
    return () => {
      innerCoreMaterial.dispose();
      outerShellMaterial.dispose();
      percentShellMaterial.dispose();
    };
  }, [innerCoreMaterial, outerShellMaterial, percentShellMaterial]);

  const proceduralRoughnessMap = useMemo(
    () => createProceduralFrostedRoughnessTexture(),
    []
  );

  useEffect(() => {
    return () => {
      proceduralRoughnessMap?.dispose();
    };
  }, [proceduralRoughnessMap]);

  // Balanced Medial Contour Inset Alignment:
  // - Outer Shell: helvetiker_bold (outerDepth: 0.58, beveled smooth edges -> total depth 0.74)
  // - Inner Core: constant-distance signed-normal inset (insetDelta: 0.044) of the exact same Bold contours
  //   so outer border shrinks inward & hole borders expand outward equally, extruded thin (0.14) at z = 0.22.
  const glyphBundle = useMemo(() => {
    const rawStr =
      String(value ?? '30')
        .replace(/%/g, '')
        .trim() || '30';
    const chars = Array.from(rawStr);

    const fontSize = chars.length <= 2 ? 0.94 : Math.max(0.58, 1.8 / chars.length);
    const outerDepth = 0.58;
    const innerDepth = 0.14;
    const insetDelta = 0.044;
    const letterGap = 0.1;

    const rawEntries = chars.map((ch, idx) => {
      const boldShapes = HELVETIKER_BOLD_FONT.generateShapes(ch, fontSize);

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
      const ob = rawOuterGeo.boundingBox!;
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
      // Apply the EXACT same (-outerCx, -outerCy, 0) translation so every contour margin stays equidistant
      innerGeo.translate(-outerCx, -outerCy, 0);
      innerGeo.computeVertexNormals();

      return {
        key: `${idx}-${ch}`,
        outerGeo,
        innerGeo,
        width: outerWidth,
      };
    });

    const totalGlyphWidth =
      rawEntries.reduce((acc, e) => acc + e.width, 0) +
      Math.max(0, rawEntries.length - 1) * letterGap;
    const percentReserve = showPercent ? 0.48 : 0;
    const totalVisualWidth = totalGlyphWidth + percentReserve;

    let cursorX = -totalVisualWidth * 0.5;
    const entries = rawEntries.map((item) => {
      const xCenter = cursorX + item.width * 0.5;
      cursorX += item.width + letterGap;
      return {
        key: item.key,
        outerGeo: item.outerGeo,
        innerGeo: item.innerGeo,
        xCenter,
      };
    });

    const percentAnchorX = cursorX + 0.18;
    const percentAnchorY = 0.19;

    return {
      entries,
      outerDepth,
      innerZOffset: (outerDepth - innerDepth) * 0.5, // 0.22
      percentAnchor: [percentAnchorX, percentAnchorY, 0.0] as const,
    };
  }, [value, showPercent]);

  useEffect(() => {
    return () => {
      glyphBundle.entries.forEach((e) => {
        e.outerGeo.dispose();
        e.innerGeo.dispose();
      });
    };
  }, [glyphBundle]);

  // Superscript `%` sculpted serum micro-droplets + frosted slash bar + contact shadow plane
  const sharedGeometries = useMemo(() => {
    const slashOuter = new THREE.CapsuleGeometry(0.068, 0.48, 18, 28);
    ensureUv2(slashOuter);
    const slashCore = new THREE.CapsuleGeometry(0.02, 0.41, 14, 20);

    const dropletOuter = createSerumDropletGeometry(0.118, 0.26);
    const dropletSpineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.052, 0),
      new THREE.Vector3(0.008, 0.0, 0),
      new THREE.Vector3(0, 0.056, 0),
    ]);
    // Very slender capillary filament inside each serum droplet
    const dropletCoreTube = new THREE.TubeGeometry(dropletSpineCurve, 20, 0.022, 16, false);

    const contactPlane = new THREE.PlaneGeometry(2.7, 1.35);

    return {
      slashOuter,
      slashCore,
      dropletOuter,
      dropletCoreTube,
      contactPlane,
    };
  }, []);

  useEffect(() => {
    return () => {
      sharedGeometries.slashOuter.dispose();
      sharedGeometries.slashCore.dispose();
      sharedGeometries.dropletOuter.dispose();
      sharedGeometries.dropletCoreTube.dispose();
      sharedGeometries.contactPlane.dispose();
    };
  }, [sharedGeometries]);

  // Contact AO + Warm Amber Bounce ShaderMaterial
  const contactShadowMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: CONTACT_SHADOW_VERTEX_SHADER,
      fragmentShader: CONTACT_SHADOW_FRAGMENT_SHADER,
      uniforms: {
        uShadowColor: { value: new THREE.Color(tokens.shadowColor) },
        uAmberColor: { value: new THREE.Color(tokens.attenuationAmber) },
        uBounceStrength: { value: 0.35 },
      },
      transparent: true,
      depthWrite: false,
    });
  }, [tokens.shadowColor, tokens.attenuationAmber]);

  useEffect(() => {
    return () => {
      contactShadowMaterial.dispose();
    };
  }, [contactShadowMaterial]);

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
      const targets = [outerShellMaterial, percentShellMaterial];
      if (!url) {
        targets.forEach((mat) => {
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
          targets.forEach((mat) => {
            mat[prop] = tex;
            mat.needsUpdate = true;
          });
        },
        undefined,
        () => {
          if (!cancelled && fallback) {
            targets.forEach((mat) => {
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
    outerShellMaterial,
    percentShellMaterial,
  ]);

  // Apply deterministic animation state from progress in [0.0, 1.0]
  const applyProgressState = (rawP: number) => {
    const p = clamp01(rawP);

    // Phase 1 (0.0 -> 0.5): Pure white-hot HDR core ignition & milky orange serum attenuation
    const phase1 = smoothstep(0.0, 0.5, p);
    const hdrGain = THREE.MathUtils.lerp(0.95, coreEmissionIntensity, phase1);
    innerCoreMaterial.color.setRGB(
      baseCoreColor.r * hdrGain,
      baseCoreColor.g * hdrGain,
      baseCoreColor.b * hdrGain
    );

    contactShadowMaterial.uniforms.uBounceStrength.value = THREE.MathUtils.lerp(0.2, 1.0, phase1);

    if (coreGroupRef.current) {
      const coreBreath = THREE.MathUtils.lerp(0.98, 1.01, phase1);
      coreGroupRef.current.scale.setScalar(coreBreath);
    }

    const attenDist = THREE.MathUtils.lerp(1.25, 1.1, phase1);
    outerShellMaterial.attenuationDistance = attenDist;
    percentShellMaterial.attenuationDistance = attenDist;

    const shellEmissive = THREE.MathUtils.lerp(0.06, 0.18, phase1);
    outerShellMaterial.emissiveIntensity = shellEmissive;
    percentShellMaterial.emissiveIntensity = shellEmissive;

    if (bounceLightRef.current) {
      bounceLightRef.current.intensity = THREE.MathUtils.lerp(0.25, 2.0, phase1);
    }

    // Phase 2 (0.5 -> 1.0): 8-degree specular rim tilt + elastic `%` droplet drift
    const phase2 = clamp01((p - 0.5) / 0.5);
    const tiltEase = easeInOutCubic(phase2);

    if (rigGroupRef.current) {
      rigGroupRef.current.rotation.y = THREE.MathUtils.degToRad(8) * tiltEase;
      rigGroupRef.current.rotation.x = THREE.MathUtils.degToRad(-2.2) * tiltEase;
    }

    if (upperDropletRef.current) {
      const driftY = elasticDrift(phase2, 0.0) * 0.085;
      const driftX = elasticDrift(phase2, Math.PI * 0.5) * 0.028;
      const squash = 1.0 + elasticDrift(phase2, Math.PI * 0.25) * 0.055;
      upperDropletRef.current.position.set(-0.135 + driftX, 0.15 + driftY, 0.02);
      upperDropletRef.current.rotation.z = driftX * 3.5;
      upperDropletRef.current.scale.set(
        1 / Math.sqrt(squash),
        squash,
        1 / Math.sqrt(squash)
      );
    }

    if (lowerDropletRef.current) {
      const driftY = elasticDrift(phase2, Math.PI) * 0.075;
      const driftX = elasticDrift(phase2, Math.PI * 1.5) * 0.024;
      const squash = 1.0 + elasticDrift(phase2, Math.PI * 1.25) * 0.05;
      lowerDropletRef.current.position.set(0.145 + driftX, -0.145 + driftY, 0.02);
      lowerDropletRef.current.rotation.z = -driftX * 3.2;
      lowerDropletRef.current.scale.set(
        1 / Math.sqrt(squash),
        squash,
        1 / Math.sqrt(squash)
      );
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
      name="FrostedMetricCapsule"
      userData={{ meta: FROSTED_METRIC_CAPSULE_META }}
      {...groupProps}
    >
      {/* Articulated standalone 3D metric rig pivoted at [0, 0, 0] */}
      <group ref={rigGroupRef} name="metric_rig">
        {/* 1. Dual-Font-Weight 3D Metric Numerals (Slender Regular Inner Core inside Bold Outer Glass Shell) */}
        <group
          ref={coreGroupRef}
          name="metric_numerals_group"
          position={[0, 0, -glyphBundle.outerDepth * 0.5]}
        >
          {glyphBundle.entries.map((entry) => (
            <group key={entry.key} position={[entry.xCenter, 0, 0]}>
              {/* Layer 1: Opaque HDR Regular-Weight Core (renders into transmission buffer) */}
              <mesh
                name={`digit_hdr_text_core_${entry.key}`}
                geometry={entry.innerGeo}
                material={innerCoreMaterial}
                position={[0, 0, glyphBundle.innerZOffset]}
                renderOrder={1}
              />

              {/* Layer 2: Frosted Bold-Weight Glass Shell (physical transmission + clearcoat specular rim) */}
              <mesh
                name={`digit_frosted_shell_${entry.key}`}
                geometry={entry.outerGeo}
                material={outerShellMaterial}
                renderOrder={2}
                castShadow
                receiveShadow
              />
            </group>
          ))}
        </group>

        {/* 2. Superscript `%` Symbol with Sculpted Frosted Serum Micro-Droplets */}
        {showPercent && (
          <group
            name="percent_serum_assembly"
            position={[
              glyphBundle.percentAnchor[0],
              glyphBundle.percentAnchor[1],
              glyphBundle.percentAnchor[2],
            ]}
          >
            {/* Diagonal Slash */}
            <group name="percent_slash_bar" rotation={[0, 0, -0.56]}>
              <mesh
                name="percent_slash_hdr_core"
                geometry={sharedGeometries.slashCore}
                material={innerCoreMaterial}
                renderOrder={1}
              />
              <mesh
                name="percent_slash_frosted_shell"
                geometry={sharedGeometries.slashOuter}
                material={percentShellMaterial}
                renderOrder={2}
                castShadow
                receiveShadow
              />
            </group>

            {/* Upper Serum Micro-Droplet (no duplicate internal spheres) */}
            <group
              ref={upperDropletRef}
              name="percent_serum_droplet_upper"
              position={[-0.135, 0.15, 0.02]}
            >
              <mesh
                geometry={sharedGeometries.dropletCoreTube}
                material={innerCoreMaterial}
                renderOrder={1}
              />
              <mesh
                geometry={sharedGeometries.dropletOuter}
                material={percentShellMaterial}
                renderOrder={2}
                castShadow
                receiveShadow
              />
            </group>

            {/* Lower Serum Micro-Droplet (no duplicate internal spheres) */}
            <group
              ref={lowerDropletRef}
              name="percent_serum_droplet_lower"
              position={[0.145, -0.145, 0.02]}
            >
              <mesh
                geometry={sharedGeometries.dropletCoreTube}
                material={innerCoreMaterial}
                renderOrder={1}
              />
              <mesh
                geometry={sharedGeometries.dropletOuter}
                material={percentShellMaterial}
                renderOrder={2}
                castShadow
                receiveShadow
              />
            </group>
          </group>
        )}
      </group>

      {/* 3. Standard Spatial Sockets (Law 6 — matches FrostedMetricCapsule.meta.json) */}
      <group
        name="socket_metricBaseAnchor"
        position={[
          FROSTED_METRIC_CAPSULE_META.sockets.metricBaseAnchor[0],
          FROSTED_METRIC_CAPSULE_META.sockets.metricBaseAnchor[1],
          FROSTED_METRIC_CAPSULE_META.sockets.metricBaseAnchor[2],
        ]}
      >
        {enableContactShadow && (
          <mesh
            name="contact_ao_shadow_plane"
            geometry={sharedGeometries.contactPlane}
            material={contactShadowMaterial}
            rotation={[-Math.PI * 0.5, 0, 0]}
            position={[0, -0.02, 0]}
          />
        )}
      </group>

      <group
        name="socket_ambientBounceLightTarget"
        position={[
          FROSTED_METRIC_CAPSULE_META.sockets.ambientBounceLightTarget[0],
          FROSTED_METRIC_CAPSULE_META.sockets.ambientBounceLightTarget[1],
          FROSTED_METRIC_CAPSULE_META.sockets.ambientBounceLightTarget[2],
        ]}
      >
        {enableBounceLight && (
          <pointLight
            ref={bounceLightRef}
            name="warm_amber_specular_bounce_light"
            color={tokens.attenuationAmber}
            intensity={2.0}
            distance={4.5}
            decay={2}
          />
        )}
      </group>

      <group
        name="socket_subscriptLabelSlot"
        position={[
          FROSTED_METRIC_CAPSULE_META.sockets.subscriptLabelSlot[0],
          FROSTED_METRIC_CAPSULE_META.sockets.subscriptLabelSlot[1],
          FROSTED_METRIC_CAPSULE_META.sockets.subscriptLabelSlot[2],
        ]}
      />
    </group>
  );
};

export default FrostedMetricCapsule;
