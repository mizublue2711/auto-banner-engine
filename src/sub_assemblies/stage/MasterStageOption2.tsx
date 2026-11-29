import React, { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import stageMeta from './MasterStageOption2.meta.json';

function deepFreeze<T>(obj: T): Readonly<T> {
  if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const key of Object.keys(obj as Record<string, unknown>)) {
      deepFreeze((obj as Record<string, unknown>)[key]);
    }
  }
  return obj;
}

/**
 * Immutable Single Source of Truth for MasterStageOption2.
 * The stage remains 100% fixed; only mounted actors change.
 */
export const MASTER_STAGE_OPTION2_CONFIG = deepFreeze(stageMeta);

/**
 * Pure procedural generator for the Option 2 "Obsidian Lab & Volumetric Carrot Spot"
 * backdrop canvas. Independently exportable for .psd compositing without any 3D actors.
 */
export function createOption2BackdropCanvas(
  width: number = MASTER_STAGE_OPTION2_CONFIG.dimensions.width,
  height: number = MASTER_STAGE_OPTION2_CONFIG.dimensions.height
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;

  const { backdrop } = MASTER_STAGE_OPTION2_CONFIG;
  const sx = width / MASTER_STAGE_OPTION2_CONFIG.dimensions.width;
  const sy = height / MASTER_STAGE_OPTION2_CONFIG.dimensions.height;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // 1. Base Obsidian Lab radial gradient: center #22252A -> outer #121316
  const baseGrad = ctx.createRadialGradient(
    backdrop.gradientCenter[0] * sx,
    backdrop.gradientCenter[1] * sy,
    backdrop.gradientInnerRadius * Math.min(sx, sy),
    backdrop.gradientCenter[0] * sx,
    backdrop.gradientCenter[1] * sy,
    backdrop.gradientOuterRadius * Math.max(sx, sy)
  );
  baseGrad.addColorStop(0.0, backdrop.centerHex);
  baseGrad.addColorStop(0.55, backdrop.midHex);
  baseGrad.addColorStop(1.0, backdrop.outerHex);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Volumetric ULTA Carrot Spot (#F26B1C at 0.28 screen blend)
  ctx.save();
  ctx.globalCompositeOperation = backdrop.glowPodBlendMode as GlobalCompositeOperation;
  ctx.globalAlpha = backdrop.glowPodOpacity;
  ctx.translate(backdrop.glowPodCenter[0] * sx, backdrop.glowPodCenter[1] * sy);
  ctx.scale(backdrop.glowPodScale[0] * sx, backdrop.glowPodScale[1] * sy);
  const podGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, backdrop.glowPodRadius);
  podGrad.addColorStop(0.0, 'rgba(242, 107, 28, 1.0)');
  podGrad.addColorStop(0.38, 'rgba(242, 107, 28, 0.62)');
  podGrad.addColorStop(0.72, 'rgba(242, 107, 28, 0.18)');
  podGrad.addColorStop(1.0, 'rgba(242, 107, 28, 0.0)');
  ctx.fillStyle = podGrad;
  ctx.beginPath();
  ctx.arc(0, 0, backdrop.glowPodRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3. Subtle 2% micro-grain anti-banding pass
  const img = ctx.getImageData(0, 0, width, height);
  const data = img.data;
  const grainAmp = backdrop.microGrainOpacity * 510; // ~10.2 at 2%
  let seed = 902107;
  for (let i = 0; i < data.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const n = ((seed >>> 24) / 255 - 0.5) * grainAmp;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  return canvas;
}

/**
 * Convenience helper to export the standalone Option 2 backdrop as a PNG data URL
 * for direct .psd layer compositing.
 */
export function exportOption2BackdropDataUrl(
  width: number = MASTER_STAGE_OPTION2_CONFIG.dimensions.width,
  height: number = MASTER_STAGE_OPTION2_CONFIG.dimensions.height
): string | null {
  const canvas = createOption2BackdropCanvas(width, height);
  return canvas ? canvas.toDataURL('image/png') : null;
}

export interface MasterStageOption2Props {
  /**
   * 3D actors mounted into the frozen stage (e.g. FrostedMetricCapsule, FrostedStageCapsule).
   */
  children?: React.ReactNode;
  /**
   * When true, hides all mounted actors so only the clean Obsidian Lab backdrop
   * is rendered for standalone .psd layer extraction.
   */
  backgroundOnly?: boolean;
  /**
   * Enable the locked EffectComposer + UnrealBloomPass pipeline (default: true).
   */
  enablePostProcessing?: boolean;
}

/**
 * MasterStageOption2 — Immutable Modular Stage Environment.
 * Locks Camera, 3-Point Studio Lighting Rig, Obsidian Lab & Volumetric Carrot Spot
 * Backdrop, RoomEnvironment IBL, and calibrated UnrealBloomPass.
 */
export const MasterStageOption2: React.FC<MasterStageOption2Props> = ({
  children,
  backgroundOnly = false,
  enablePostProcessing = true,
}) => {
  const { gl, scene, camera, size } = useThree();

  // 1. Lock Camera & Renderer Tone Mapping
  useEffect(() => {
    const { camera: camCfg, postProcessing } = MASTER_STAGE_OPTION2_CONFIG;
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = camCfg.fov;
      camera.near = camCfg.near;
      camera.far = camCfg.far;
      camera.position.set(camCfg.position[0], camCfg.position[1], camCfg.position[2]);
      camera.lookAt(camCfg.lookAt[0], camCfg.lookAt[1], camCfg.lookAt[2]);
      camera.updateProjectionMatrix();
    }
    gl.outputColorSpace = THREE.SRGBColorSpace;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = postProcessing.toneMappingExposure;
  }, [gl, camera]);

  // 2. Bind Option 2 Obsidian Lab & Volumetric Carrot Spot Backdrop to scene.background
  const backdropTexture = useMemo(() => {
    const canvas = createOption2BackdropCanvas();
    if (!canvas) return null;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    const prevBg = scene.background;
    if (backdropTexture) {
      scene.background = backdropTexture;
    }
    return () => {
      scene.background = prevBg;
      backdropTexture?.dispose();
    };
  }, [scene, backdropTexture]);

  // 3. Studio RoomEnvironment PMREM IBL
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    const prevEnv = scene.environment;
    scene.environment = envTarget.texture;
    return () => {
      scene.environment = prevEnv;
      envTarget.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  // 4. Locked Selective HDR Bloom Post-Processing Pipeline
  const composer = useMemo(() => {
    if (!enablePostProcessing) return null;
    const { bloom } = MASTER_STAGE_OPTION2_CONFIG.postProcessing;
    const eff = new EffectComposer(gl);
    eff.addPass(new RenderPass(scene, camera));
    eff.addPass(
      new UnrealBloomPass(
        new THREE.Vector2(size.width, size.height),
        bloom.strength,
        bloom.radius,
        bloom.threshold
      )
    );
    eff.addPass(new OutputPass());
    return eff;
  }, [enablePostProcessing, gl, scene, camera, size.width, size.height]);

  useEffect(() => {
    return () => {
      composer?.dispose();
    };
  }, [composer]);

  useFrame(() => {
    if (composer) {
      composer.render();
    }
  }, 1);

  const { ambient, keyDirectional, rimDirectional, carrotSpotPoint } =
    MASTER_STAGE_OPTION2_CONFIG.lightingRig;

  return (
    <group name="MasterStageOption2" userData={{ meta: MASTER_STAGE_OPTION2_CONFIG }}>
      {/* Locked 3-Point Studio Lighting Rig + Volumetric Carrot Spot */}
      <ambientLight color={ambient.color} intensity={ambient.intensity} />
      <directionalLight
        name="stage_key_light"
        color={keyDirectional.color}
        intensity={keyDirectional.intensity}
        position={[
          keyDirectional.position[0],
          keyDirectional.position[1],
          keyDirectional.position[2],
        ]}
      />
      <directionalLight
        name="stage_cool_rim_light"
        color={rimDirectional.color}
        intensity={rimDirectional.intensity}
        position={[
          rimDirectional.position[0],
          rimDirectional.position[1],
          rimDirectional.position[2],
        ]}
      />
      <pointLight
        name="stage_carrot_spot_light"
        color={carrotSpotPoint.color}
        intensity={carrotSpotPoint.intensity}
        distance={carrotSpotPoint.distance}
        decay={carrotSpotPoint.decay}
        position={[
          carrotSpotPoint.position[0],
          carrotSpotPoint.position[1],
          carrotSpotPoint.position[2],
        ]}
      />

      {/* Mounted 3D Actors (suppressed when exporting standalone .psd background) */}
      {!backgroundOnly && <group name="stage_actors_root">{children}</group>}
    </group>
  );
};

export default MasterStageOption2;
