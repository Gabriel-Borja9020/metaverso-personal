/** Data contract between the offline asset pipeline (assets-src) and the runtime (src). */
export type Vec3 = [number, number, number];

export type WorldId = 'hub' | 'beach' | 'spa' | 'apartment' | 'zen' | 'observatory' | 'mountain';

export const WORLD_NAMES: Record<WorldId, string> = {
  hub: 'Nexus Hub',
  beach: 'Tropical Beach',
  spa: 'Private Spa',
  apartment: 'My Apartment',
  zen: 'Zen Garden',
  observatory: 'Space Observatory',
  mountain: 'Mountain Retreat',
};
export const WORLD_IDS = Object.keys(WORLD_NAMES) as WorldId[];

export interface SkyDef {
  /** Linear-light radiance values. */
  top: Vec3;
  horizon: Vec3;
  ground: Vec3;
  sunDir: Vec3;
  sunColor: Vec3;
  /** Irradiance of the sun on a perpendicular surface; 0 disables the sun and its shadows. */
  sunIntensity: number;
  clouds: number;
  stars: number;
  /** Exponential fog density per metre. */
  fog: number;
  fogColor?: Vec3;
}

export interface ColliderDef {
  shape: 'box' | 'cylinder' | 'sphere';
  /** box: half extents; cylinder: [radius, halfHeight, 0]; sphere: [radius, 0, 0] */
  size: Vec3;
  p: Vec3;
  /** quaternion xyzw */
  q: [number, number, number, number];
  /** Collider belongs to an interactive part and moves with it. */
  act?: string;
}

export interface PropDef {
  id: string;
  model: string;
  label: string;
  p: Vec3;
  yaw: number;
  shape: 'box' | 'cylinder' | 'sphere';
  size: Vec3;
  /** Offset of the collider centre from the model origin. */
  offset: Vec3;
  mass: number;
  /** Gravity multiplier: 0 makes a floating prop. */
  gravity: number;
}

export type ActMotion =
  | { type: 'none' }
  | { type: 'hinge'; axis: Vec3; angle: number }
  | { type: 'slide'; offset: Vec3 }
  | { type: 'swing'; axis: Vec3; angle: number }
  | { type: 'spin'; axis: Vec3; speed: number };

export interface ActDef {
  id: string;
  label: string;
  p: Vec3;
  motion: ActMotion;
  on: boolean;
  /** Ids of lamps/effects switched together with this part. */
  links: string[];
  sound?: 'click' | 'door' | 'gong' | 'chime' | 'splash' | 'fabric' | 'tech';
  /** Emissive strength of `glow*` materials on this part follows the on/off state. */
  glow: boolean;
}

export interface LampDef { id: string; p: Vec3; color: Vec3; intensity: number; distance: number; on: boolean; flicker?: boolean }

export type EffectDef =
  | { type: 'fire'; id: string; p: Vec3; size: number; on: boolean }
  | { type: 'steam'; id: string; p: Vec3; size: Vec3; count: number; on: boolean; color?: Vec3 }
  | { type: 'motes'; id: string; p: Vec3; size: Vec3; count: number; on: boolean; color?: Vec3 }
  | { type: 'petals'; id: string; p: Vec3; size: Vec3; count: number; on: boolean; color?: Vec3 }
  | { type: 'fish'; id: string; p: Vec3; radius: number; count: number; on: boolean };

export interface WaterDef {
  id: string;
  y: number;
  /** [x0, z0, x1, z1], used for splash detection. */
  rect: [number, number, number, number];
  shallow: Vec3;
  deep: Vec3;
  /** Wave height in metres (0 for pools). */
  waves: number;
  ripple: number;
  foam: number;
  /** Effect id that makes the water churn when switched on. */
  jets?: string;
}

export type SoundKind = 'ocean' | 'wind' | 'birds' | 'stream' | 'crackle' | 'bubbles' | 'crickets' | 'drone' | 'city' | 'music' | 'hum';
export interface SoundDef { kind: SoundKind; gain: number; p?: Vec3; radius?: number; link?: string }

export interface PortalDef { to: WorldId; p: Vec3; yaw: number; w: number; h: number }

export interface WorldManifest {
  id: WorldId;
  sky: SkyDef;
  exposure: number;
  envIntensity: number;
  /** Mean irradiance under open sky, used to occlude reflections. */
  skyE: number;
  spawn: { p: Vec3; yaw: number };
  shadow: { center: Vec3; radius: number };
  terrain?: { size: number; n: number; heights: number[] };
  /** Flat ground plane at y = 0; worlds with pools or drops build their own floor. */
  ground: boolean;
  colliders: ColliderDef[];
  props: PropDef[];
  acts: ActDef[];
  lamps: LampDef[];
  effects: EffectDef[];
  waters: WaterDef[];
  sounds: SoundDef[];
  portals: PortalDef[];
  /** Coarse grid of baked irradiance for lighting movable objects. */
  probes: { min: Vec3; step: Vec3; n: Vec3; data: number[] };
}

/** Baked irradiance is stored as sqrt(E / BAKE_RANGE) in 8 bits. */
export const BAKE_RANGE = 12;
