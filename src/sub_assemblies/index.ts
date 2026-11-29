/**
 * Sub-Assemblies Barrel & Registry Export
 * Auto-Banner-Engine
 */

// 3D Atomic Props
export {
  default as CircularHaloMirror,
  CircularHaloMirror as CircularHaloMirrorNamed,
  CIRCULAR_HALO_MIRROR_META,
  type CircularHaloMirrorProps,
} from './3d/CircularHaloMirror.js';

export {
  default as FrostedMetricCapsule,
  FrostedMetricCapsule as FrostedMetricCapsuleNamed,
  FROSTED_METRIC_CAPSULE_META,
  type FrostedMetricCapsuleProps,
} from './3d/FrostedMetricCapsule.js';

export {
  default as FrostedStageCapsule,
  FrostedStageCapsule as FrostedStageCapsuleNamed,
  FROSTED_STAGE_CAPSULE_META,
  type FrostedStageCapsuleProps,
} from './3d/FrostedStageCapsule.js';

export {
  default as MatteBasaltPedestal,
  MatteBasaltPedestal as MatteBasaltPedestalNamed,
  MATTE_BASALT_PEDESTAL_META,
  type MatteBasaltPedestalProps,
} from './3d/MatteBasaltPedestal.js';

export {
  default as ObsidianIkebanaBranch,
  ObsidianIkebanaBranch as ObsidianIkebanaBranchNamed,
  OBSIDIAN_IKEBANA_BRANCH_META,
  type ObsidianIkebanaBranchProps,
  createTaperedTube,
} from './3d/ObsidianIkebanaBranch.js';

// Composite Stages
export {
  default as MasterStageOption2,
  MasterStageOption2 as MasterStageOption2Named,
  MASTER_STAGE_OPTION2_CONFIG,
  type MasterStageOption2Props,
  createOption2BackdropCanvas,
  exportOption2BackdropDataUrl,
} from './stage/MasterStageOption2.js';

// Raw Registry JSON Import
import registryData from './registry.json';

export type SubAssemblyDomain = '3d' | 'stage';

export interface SubAssemblyEntry {
  id: string;
  name: string;
  domain: SubAssemblyDomain;
  category: string;
  description: string;
  componentPath: string;
  metaPath: string;
  hasProgressProp: boolean;
  exportName: string;
}

export interface SubAssemblyRegistryManifest {
  $schema?: string;
  version: string;
  lastAudited: string;
  items: SubAssemblyEntry[];
}

export const SUB_ASSEMBLY_REGISTRY: SubAssemblyRegistryManifest = registryData as SubAssemblyRegistryManifest;

export const SUB_ASSEMBLY_ITEMS: SubAssemblyEntry[] = SUB_ASSEMBLY_REGISTRY.items;

export function getSubAssemblyById(id: string): SubAssemblyEntry | undefined {
  return SUB_ASSEMBLY_ITEMS.find((item) => item.id === id);
}

export function listSubAssembliesByDomain(domain: SubAssemblyDomain): SubAssemblyEntry[] {
  return SUB_ASSEMBLY_ITEMS.filter((item) => item.domain === domain);
}
