import {
  Color, DoubleSide, FrontSide, LinearSRGBColorSpace, type Material, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace,
  type Texture, Vector2, Vector3, type WebGLRenderer,
} from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { BAKE_RANGE } from '../../shared/manifest.ts';
import { COLOR_ONLY, MATERIALS, type MaterialDef, type MaterialName } from '../../shared/materials.ts';

/** Uniforms shared by every material in the scene. */
export const shared = { uTime: { value: 0 }, uWind: { value: 1 }, uSkyE: { value: 3 } };

export interface DynamicMaterial extends MeshStandardMaterial {
  userData: { probe: { value: Vector3 }; hover: { value: number }; glow: { value: number } };
}

const SWAY = /* glsl */ `
#include <begin_vertex>
#ifdef SWAY
{
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  float k = _bake.a * _bake.a * SWAY * uWind / length(modelMatrix[0].xyz);
  float a = sin(uTime * 1.1 + wp.x * 0.35 + wp.z * 0.22), b = sin(uTime * 2.7 + wp.x * 1.7 + wp.y * 1.1 + wp.z * 1.3);
  transformed += vec3(a * 0.13 + b * 0.035, b * 0.03, a * 0.07 + b * 0.04) * k;
}
#endif`;

/** Replaces Three's environment lighting with our baked irradiance and dims reflections where the sky is hidden. */
const INDIRECT = /* glsl */ `
#ifdef BAKED
  vec3 bakedE = vBake.rgb * vBake.rgb * ${BAKE_RANGE.toFixed(1)};
#else
  vec3 bakedE = uProbe * (0.72 + 0.28 * inverseTransformDirection(geometryNormal, viewMatrix).y);
#endif
float cavity = 1.0;
#ifdef USE_ROUGHNESSMAP
  cavity = texelRoughness.r;
#endif
#ifdef USE_NORMALMAP
  cavity *= 0.62 + 0.38 * smoothstep(0.55, 1.0, dot(geometryNormal, normalize(vNormal)) );
#endif
irradiance += bakedE * cavity;
#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
  float open = clamp(dot(bakedE, vec3(0.3333)) / uSkyE, 0.02, 1.1);
  radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * open * cavity;
#endif`;

export class MaterialLibrary {
  private loader: KTX2Loader;
  private textures = new Map<string, Promise<Texture>>();
  private statics = new Map<string, Material>();
  private anisotropy: number;

  constructor(renderer: WebGLRenderer) {
    this.loader = new KTX2Loader().setTranscoderPath(import.meta.env.BASE_URL + 'basis/').setWorkerLimit(3).detectSupport(renderer);
    this.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }

  private tex(file: string, srgb: boolean) {
    let t = this.textures.get(file);
    if (!t) {
      t = this.loader.loadAsync(`${import.meta.env.BASE_URL}textures/${file}.ktx2`).then((x) => {
        x.wrapS = x.wrapT = RepeatWrapping; x.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace; x.anisotropy = this.anisotropy; x.needsUpdate = true; return x;
      });
      this.textures.set(file, t);
    }
    return t;
  }

  /** Shared material for baked, immovable geometry. */
  async static(name: MaterialName): Promise<Material> {
    let m = this.statics.get(name);
    if (!m) { m = await this.create(name, true); this.statics.set(name, m); }
    return m;
  }
  /** Own material instance for something that moves, lit by light probes. */
  dynamic(name: MaterialName) { return this.create(name, false) as Promise<DynamicMaterial>; }

  private async create(name: MaterialName, baked: boolean): Promise<Material> {
    const d: MaterialDef = MATERIALS[name], full = d.tex && !COLOR_ONLY.has(d.tex);
    const [map, normalMap, orm, map2] = await Promise.all([
      d.tex ? this.tex(d.tex + '_c', true) : null, full ? this.tex(d.tex + '_n', false) : null, full ? this.tex(d.tex + '_orm', false) : null,
      baked && d.tex2 ? this.tex(d.tex2 + '_c', true) : null,
    ]);
    const base = { name, map, vertexColors: true, color: d.color && !d.emissive ? new Color(...d.color) : new Color(1, 1, 1), transparent: d.opacity !== undefined, opacity: d.opacity ?? 1, side: d.double || d.card ? DoubleSide : FrontSide, alphaTest: d.card ? 0.42 : 0 };
    if (d.unlit) return new MeshBasicMaterial({ ...base, transparent: true, fog: false, depthWrite: false });
    const m = new MeshStandardMaterial({ ...base, normalMap, roughnessMap: orm, roughness: full ? 1 : (d.rough ?? 0.8), metalness: d.metal ?? 0 });
    if (normalMap) m.normalScale = new Vector2(1, 1).multiplyScalar(d.bump ?? 1);
    if (d.card) m.alphaToCoverage = true;
    // Ceilings and walls meet in thin seams; drawing both faces into the shadow map stops sun leaking along them.
    if (name === 'plaster') m.shadowSide = DoubleSide;
    if (d.opacity !== undefined) m.depthWrite = false;
    if (d.emissive) { m.emissive = new Color(...d.emissive); m.color.set(...(d.color ?? [0, 0, 0])); if (map) { m.emissiveMap = map; m.map = null; } }
    const u = { probe: { value: new Vector3(1, 1, 1) }, hover: { value: 0 }, glow: { value: 1 } };
    m.userData = u;
    const foliage = d.card || name === 'leaf';
    m.defines = { ...m.defines, ...(baked ? { BAKED: '' } : {}), ...(baked && d.sway ? { SWAY: d.sway.toFixed(2) } : {}), ...(map2 ? { BLEND2: '' } : {}), ...(foliage ? { FOLIAGE: '' } : {}) };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { uProbe: u.probe, uHover: u.hover, uGlow: u.glow, uMap2: { value: map2 } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 _bake;\nvarying vec4 vBake;\nuniform float uTime, uWind;')
        .replace('#include <begin_vertex>', SWAY + '\nvBake = _bake;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vBake;\nuniform vec3 uProbe;\nuniform float uSkyE, uHover, uGlow, uTime;\nuniform sampler2D uMap2;')
        .replace('#include <map_fragment>', `#ifdef BLEND2
            vec4 ta = texture2D(map, vMapUv), tb = texture2D(uMap2, vMapUv * 0.83 + 0.37);
            // Height-aware transition: bright texels of the first layer poke through.
            float bw = smoothstep(0.3, 0.7, vBake.a + (dot(tb.rgb, vec3(0.33)) - dot(ta.rgb, vec3(0.33))) * 0.6 * step(0.01, vBake.a));
            // A second, larger lookup hides tiling at a distance.
            ta.rgb *= 0.72 + 0.56 * texture2D(map, vMapUv * 0.17).g / max(0.05, textureLod(map, vMapUv, 9.0).g);
            diffuseColor *= vec4(mix(ta.rgb, tb.rgb, bw), 1.0);
          #else
            #include <map_fragment>
          #endif`)
        .replace('#include <lights_fragment_maps>', INDIRECT)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= uGlow;\ntotalEmissiveRadiance += uHover * vec3(0.32, 0.62, 0.7) * (0.12 + pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.0));');
      if (foliage) s.fragmentShader = s.fragmentShader
        // Leaves keep their authored soft normals on both sides, and let some sun through.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.05, 1.1, 0.55) * directionalLights[0].color * (0.085 + 0.12 * pow(max(0.0, dot(-geometryViewDir, directionalLights[0].direction)), 3.0));
          #endif`);
    };
    m.customProgramCacheKey = () => `nexus${foliage ? 'f' : ''}`;
    return m;
  }
}
