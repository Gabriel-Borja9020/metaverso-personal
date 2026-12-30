import type { Vec3 } from './manifest.ts';

export interface MaterialDef {
  /** Texture set name in /textures, omitted for flat colours. */
  tex?: string;
  /** Second texture set blended in by the painted vertex weight. */
  tex2?: string;
  /** Metres covered by one texture repeat. */
  scale: number;
  color?: Vec3;
  rough?: number;
  metal?: number;
  bump?: number;
  /** Alpha-tested foliage card. */
  card?: boolean;
  /** Amount of wind sway. */
  sway?: number;
  emissive?: Vec3;
  /** Rendered with real transparency (glass, paper). */
  opacity?: number;
  /** Not lit at all; used for skyline and planets. */
  unlit?: boolean;
  double?: boolean;
  /** Excluded from light baking as an occluder. */
  noOcclude?: boolean;
}

const m = (d: MaterialDef) => d;

export const MATERIALS = {
  // ground
  sand: m({ tex: 'sand', tex2: 'grass', scale: 2.6, bump: 0.7 }),
  grass: m({ tex: 'grass', tex2: 'dirt', scale: 2.2 }),
  moss: m({ tex: 'moss', tex2: 'gravel', scale: 1.8 }),
  forest: m({ tex: 'dirt', tex2: 'grass', scale: 2.2 }),
  gravel: m({ tex: 'gravel', scale: 1.4 }),
  raked: m({ tex: 'raked', scale: 1.2 }),
  rock: m({ tex: 'rock', scale: 2.2, bump: 1.3 }),
  snowrock: m({ tex: 'rock', tex2: 'snow', scale: 16, bump: 1 }),
  // construction
  planks: m({ tex: 'planks', scale: 1.8 }),
  parquet: m({ tex: 'parquet', scale: 1.8, bump: 0.5 }),
  wood: m({ tex: 'wood', scale: 1.1 }),
  bark: m({ tex: 'bark', scale: 1.1, bump: 1.4 }),
  thatch: m({ tex: 'thatch', scale: 1.0, bump: 1.3 }),
  plaster: m({ tex: 'plaster', scale: 2, bump: 0.35 }),
  concrete: m({ tex: 'concrete', scale: 2.4, bump: 0.5 }),
  mosaic: m({ tex: 'mosaic', scale: 0.8, bump: 0.6 }),
  slate: m({ tex: 'slate', scale: 2.4 }),
  stonewall: m({ tex: 'stonewall', scale: 1.8, bump: 1.4 }),
  marble: m({ tex: 'marble', scale: 2, bump: 0.15 }),
  shingle: m({ tex: 'shingle', scale: 1.6, bump: 1.2 }),
  hull: m({ tex: 'hull', scale: 3, metal: 0.55, bump: 0.8 }),
  // soft and small
  fabric: m({ tex: 'fabric', scale: 0.35, bump: 0.7 }),
  rug: m({ tex: 'rug', scale: 0.7 }),
  tatami: m({ tex: 'tatami', scale: 0.9 }),
  metal: m({ scale: 1, color: [0.62, 0.62, 0.64], metal: 1, rough: 0.32 }),
  gold: m({ scale: 1, color: [0.83, 0.58, 0.26], metal: 1, rough: 0.28 }),
  darkmetal: m({ scale: 1, color: [0.05, 0.052, 0.058], metal: 0.6, rough: 0.42 }),
  ceramic: m({ scale: 1, color: [0.82, 0.8, 0.76], rough: 0.18 }),
  satin: m({ scale: 1, color: [0.8, 0.8, 0.8], rough: 0.55 }),
  screen: m({ scale: 1, color: [0.01, 0.01, 0.012], rough: 0.12 }),
  leaf: m({ scale: 1, color: [1, 1, 1], rough: 0.5, double: true, sway: 1 }),
  // cards
  grasscard: m({ tex: 'grasscard', scale: 1, card: true, sway: 0.6, rough: 0.85 }),
  leafcard: m({ tex: 'leafcard', scale: 1, card: true, sway: 0.5, rough: 0.7 }),
  needlecard: m({ tex: 'needlecard', scale: 1, card: true, sway: 0.35, rough: 0.85 }),
  // glow, glass, unlit
  glow: m({ scale: 1, color: [0, 0, 0], emissive: [5, 3.6, 2.1], noOcclude: true }),
  glowcool: m({ scale: 1, color: [0, 0, 0], emissive: [1.2, 3.2, 4.6], noOcclude: true }),
  glowsoft: m({ scale: 1, color: [0.5, 0.45, 0.38], emissive: [1.5, 1.1, 0.68], rough: 0.9, noOcclude: true }),
  tv: m({ tex: 'tvart', scale: 1, color: [0, 0, 0], emissive: [1.6, 1.6, 1.6], rough: 0.2 }),
  glass: m({ scale: 1, color: [0.75, 0.85, 0.88], opacity: 0.14, rough: 0.04, noOcclude: true }),
  skyline: m({ tex: 'skyline', scale: 1, unlit: true, noOcclude: true }),
  gas: m({ tex: 'gas', scale: 1, rough: 1 }),
  terra: m({ tex: 'terra', scale: 1, rough: 0.8 }),
  mars: m({ tex: 'mars', scale: 1, rough: 1 }),
  ice: m({ tex: 'ice', scale: 1, rough: 0.6 }),
  ring: m({ tex: 'ring', scale: 1, rough: 1, double: true, opacity: 0.85, noOcclude: true }),
  // handled by the water system
  water: m({ scale: 1, color: [0.1, 0.25, 0.3], noOcclude: true }),
} satisfies Record<string, MaterialDef>;

export type MaterialName = keyof typeof MATERIALS;
/** Texture sets that carry only a colour map. */
export const COLOR_ONLY = new Set(['grasscard', 'leafcard', 'needlecard', 'tvart', 'skyline', 'gas', 'terra', 'mars', 'ice', 'ring']);
