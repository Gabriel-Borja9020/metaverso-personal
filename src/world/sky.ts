import {
  BackSide, BoxGeometry, Color, CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, PMREMGenerator, Scene, ShaderMaterial, Vector3,
  WebGLCubeRenderTarget, type WebGLRenderer,
} from 'three';
import type { SkyDef } from '../../shared/manifest.ts';

const FRAG = /* glsl */ `
varying vec3 vDir;
uniform vec3 top, horizon, ground, sunDir, sunColor;
uniform float clouds, stars, disc, space;
float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir), c;
  if (d.y >= 0.0) c = mix(horizon, top, pow(d.y, 0.45)); else c = mix(horizon, ground, smoothstep(0.0, 0.25, -d.y));
  float s = max(0.0, dot(d, sunDir));
  c += sunColor * (0.16 * pow(s, 6.0) + 0.35 * pow(s, 60.0)) * (1.0 - space) * step(0.001, dot(sunColor, vec3(1.0)));
  if (stars > 0.0) {
    for (int k = 0; k < 2; k++) {
      vec3 q = d * (k == 0 ? 190.0 : 330.0), id = floor(q); float r = h31(id + float(k) * 57.0);
      float m = step(0.9965, r) * smoothstep(0.55, 0.05, length(fract(q) - 0.5));
      c += m * stars * mix(vec3(1.0, 0.8, 0.6), vec3(0.65, 0.8, 1.0), fract(r * 7919.0)) * (0.4 + 5.0 * pow(fract(r * 3571.0), 6.0)) * (space > 0.5 ? 1.0 : smoothstep(0.02, 0.3, d.y));
    }
    if (space > 0.5) {
      float band = exp(-pow(dot(d, normalize(vec3(0.35, 0.8, -0.48))) * 2.7, 2.0)), n = fbm(d * 3.2 + 4.0), n2 = fbm(d * 7.0 + 9.0);
      c += band * n * n * (vec3(0.18, 0.13, 0.26) + vec3(0.34, 0.2, 0.12) * n2) * 1.4;
      c += pow(fbm(d * 2.1 + 21.0), 4.0) * vec3(0.05, 0.22, 0.34) * 2.2 + pow(fbm(d * 2.6 + 41.0), 5.0) * vec3(0.5, 0.1, 0.28) * 2.2;
      c *= 1.0 - 0.6 * band * smoothstep(0.45, 0.7, n2);
    }
  }
  if (clouds > 0.0 && d.y > 0.01) {
    vec3 p = vec3(d.xz / (d.y + 0.16) * 1.15, 3.0); float n = fbm(p + 0.35 * fbm(p * 2.0)), cov = smoothstep(0.66 - clouds * 0.3, 0.92 - clouds * 0.22, n);
    float lit = clamp((n - fbm(p + vec3(sunDir.xz * 0.16, 0.05))) * 3.2 + 0.62, 0.0, 1.0);
    vec3 col = mix(mix(horizon, top, 0.35) * 0.8, horizon * 0.55 + sunColor * 0.75, lit) + sunColor * pow(s, 14.0) * 0.5 * (1.0 - cov);
    c = mix(c, col, cov * smoothstep(0.01, 0.16, d.y) * 0.94);
    s *= 1.0 - cov * 0.7;
  }
  c += sunColor * disc * smoothstep(0.99955, 0.9998, s);
  gl_FragColor = vec4(c, 1.0);
}`;

/** Paints the sky once into cube maps, so even elaborate clouds cost nothing per frame. */
export class Sky {
  readonly background: WebGLCubeRenderTarget;
  readonly environment;
  constructor(renderer: WebGLRenderer, def: SkyDef) {
    const v = (a: number[]) => new Vector3(...a), lit = def.sunIntensity > 0;
    const space = def.stars > 1 ? 1 : 0;
    const mat = new ShaderMaterial({
      side: BackSide, depthWrite: false, toneMapped: false, fragmentShader: FRAG,
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      uniforms: { top: { value: v(def.top) }, horizon: { value: v(def.horizon) }, ground: { value: v(def.ground) }, sunDir: { value: v(def.sunDir).normalize() }, sunColor: { value: lit ? v(def.sunColor) : new Vector3() }, clouds: { value: def.clouds }, stars: { value: def.stars }, disc: { value: lit ? 40 : 0 }, space: { value: space } },
    });
    const scene = new Scene(), box = new Mesh(new BoxGeometry(2, 2, 2), mat); scene.add(box);
    const shoot = (size: number, mips: boolean) => {
      const rt = new WebGLCubeRenderTarget(size, { type: HalfFloatType, generateMipmaps: mips, minFilter: mips ? LinearMipmapLinearFilter : LinearFilter });
      const cam = new CubeCamera(0.1, 10, rt); scene.add(cam); cam.update(renderer, scene); scene.remove(cam); return rt;
    };
    this.background = shoot(space ? 1280 : 896, false);
    mat.uniforms.disc.value = 0;
    const small = shoot(128, true), pm = new PMREMGenerator(renderer);
    this.environment = pm.fromCubemap(small.texture);
    pm.dispose(); small.dispose(); box.geometry.dispose(); mat.dispose();
  }
  static fog(def: SkyDef) { return new Color(...(def.fogColor ?? def.horizon)); }
  dispose() { this.background.dispose(); this.environment.dispose(); }
}
