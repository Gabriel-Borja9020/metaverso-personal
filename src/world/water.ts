import { type BufferGeometry, type CubeTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, ShaderMaterial, Vector3 } from 'three';
import type { SkyDef, WaterDef } from '../../shared/manifest.ts';
import { shared } from './materials.ts';

let ripples: DataTexture | null = null;
/** Tiling normal map built from random integer-frequency sine waves. */
function rippleMap() {
  if (ripples) return ripples;
  const n = 128, d = new Uint8Array(n * n * 4), waves: number[][] = []; let s = 3;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 34; i++) { const f = 1 + Math.floor(r() * 9), a = r() * 6.283; waves.push([Math.round(Math.cos(a) * f), Math.round(Math.sin(a) * f), r() * 6.283, 1 / (1 + f * 0.8)]); }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let dx = 0, dy = 0; for (const [a, b, p, w] of waves) { const c = Math.cos((a * x + b * y) * (6.28318 / n) + p) * w; dx += a * c; dy += b * c; }
    const i = (y * n + x) * 4; d[i] = 128 + Math.max(-127, Math.min(127, dx * 13)); d[i + 1] = 128 + Math.max(-127, Math.min(127, dy * 13)); d[i + 2] = 255; d[i + 3] = 255;
  }
  ripples = new DataTexture(d, n, n); ripples.wrapS = ripples.wrapT = RepeatWrapping; ripples.magFilter = LinearFilter; ripples.minFilter = LinearMipmapLinearFilter; ripples.generateMipmaps = true; ripples.needsUpdate = true;
  return ripples;
}

const VERT = /* glsl */ `
attribute vec4 color; varying vec3 vW; varying float vDepth; uniform float uTime, uWaves;
void main() {
  vDepth = color.r * 4.0;
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  float k = uWaves * smoothstep(0.0, 1.6, vDepth);
  p.y += k * (sin(p.x * 0.22 + p.z * 0.31 + uTime * 0.9) + 0.6 * sin(p.x * -0.4 + p.z * 0.52 + uTime * 1.35) + 0.35 * sin(p.z * 1.1 + p.x * 0.3 + uTime * 1.9));
  p.y += uWaves * 0.5 * sin(uTime * 0.55 + p.x * 0.05) * (1.0 - smoothstep(0.0, 1.6, vDepth));
  vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const FRAG = /* glsl */ `
varying vec3 vW; varying float vDepth;
uniform sampler2D uRipple; uniform samplerCube uSky;
uniform vec3 uShallow, uDeep, uSun, uSunColor, uFogColor; uniform float uTime, uRippleK, uFoam, uJets, uFog, uReflect;
vec2 rip(vec2 p) { return texture2D(uRipple, p).xy * 2.0 - 1.0; }
void main() {
  vec2 p = vW.xz; float dist = length(cameraPosition - vW), t = uTime;
  vec2 n = rip(p * 0.09 + vec2(t * 0.011, t * 0.017)) + rip(p * 0.23 + vec2(-t * 0.021, t * 0.026)) * 0.8 + rip(p * 0.71 + vec2(t * 0.05, -t * 0.043)) * 0.6;
  if (uJets > 0.0) n += uJets * (rip(p * 1.7 + vec2(sin(t * 3.0), t * 0.9) * 0.4) + rip(p * 2.9 - vec2(t * 0.8, cos(t * 2.6) * 0.3))) * 2.6;
  n *= uRippleK * 0.17 / (1.0 + dist * 0.018);
  vec3 N = normalize(vec3(n.x, 1.0, n.y)), V = normalize(cameraPosition - vW), R = reflect(-V, N); R.y = abs(R.y);
  float F = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(N, V)), 5.0);
  float d = 1.0 - exp(-vDepth * 1.05);
  vec3 body = mix(uShallow, uDeep, d);
  // Light focused through the ripples, visible where the bottom is.
  float ca = max(0.0, 1.0 - abs(rip(p * 0.33 + t * 0.02).x + rip(p * 0.41 - t * 0.023).y) * 1.7); body += uShallow * ca * ca * ca * 0.7 * exp(-vDepth * 0.7);
  vec3 sky = textureCube(uSky, vec3(-R.x, R.yz)).rgb * uReflect;
  vec3 c = mix(body, min(sky, vec3(3.0)), F);
  float sp = max(0.0, dot(R, uSun)); c += uSunColor * (pow(sp, 900.0) * 10.0 + pow(sp, 90.0) * 0.18);
  float a = mix(0.32 + 0.66 * smoothstep(0.0, 1.5, vDepth), 1.0, F);
  if (uFoam > 0.0) {
    float nz = rip(p * 0.31 + t * 0.01).x * 0.5 + rip(p * 0.9 - t * 0.02).y * 0.5, wash = 0.13 + 0.1 * sin(t * 0.55 + p.x * 0.05);
    float edge = smoothstep(wash + 0.12, wash - 0.03, vDepth + nz * 0.13) , band = smoothstep(0.09, 0.0, abs(vDepth - 0.52 - 0.17 * sin(t * 0.42 + p.x * 0.07) + nz * 0.2)) * smoothstep(-0.05, 0.4, nz);
    float f = uFoam * clamp(edge * (0.55 + 0.5 * smoothstep(-0.3, 0.3, nz)) + band * 0.75, 0.0, 1.0);
    c = mix(c, vec3(0.95) * (0.6 + 0.4 * uSunColor), f * 0.85); a = max(a, f * 0.9); a *= smoothstep(0.0, 0.035, vDepth);
  }
  if (uJets > 0.0) { float b = smoothstep(0.25, 0.9, rip(p * 2.3 + vec2(t, -t) * 0.5).x + rip(p * 3.7 - vec2(t * 0.7, t * 0.4)).y); c += b * uJets * 0.35; a = max(a, b * uJets * 0.7); }
  c = mix(c, uFogColor, 1.0 - exp(-uFog * uFog * dist * dist));
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Water {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  readonly def: WaterDef;
  private jets = 0;
  constructor(mesh: Mesh, def: WaterDef, sky: SkyDef, cube: CubeTexture, fogColor: { r: number; g: number; b: number }, reflect: number) {
    this.def = def;
    const v = (a: number[]) => new Vector3(...a);
    mesh.material = new ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      uniforms: {
        uTime: shared.uTime, uRipple: { value: rippleMap() }, uSky: { value: cube }, uShallow: { value: v(def.shallow) }, uDeep: { value: v(def.deep) },
        uSun: { value: v(sky.sunDir).normalize() }, uSunColor: { value: sky.sunIntensity > 0 ? v(sky.sunColor) : new Vector3() }, uFogColor: { value: new Vector3(fogColor.r, fogColor.g, fogColor.b) },
        uFog: { value: sky.fog }, uWaves: { value: def.waves }, uRippleK: { value: def.ripple }, uFoam: { value: def.foam }, uJets: { value: 0 }, uReflect: { value: reflect },
      },
    });
    mesh.renderOrder = 1; mesh.frustumCulled = false;
    this.mesh = mesh as Mesh<BufferGeometry, ShaderMaterial>;
  }
  setJets(on: boolean) { this.jets = on ? 1 : 0; }
  update(dt: number) { const u = this.mesh.material.uniforms.uJets; u.value += (this.jets - u.value) * Math.min(1, dt * 2); if (u.value < 0.01 && !this.jets) u.value = 0; }
  contains(x: number, y: number, z: number) { const [a, b, c, d] = this.def.rect; return y < this.def.y && y > this.def.y - 3 && x > a && x < c && z > b && z < d; }
}
