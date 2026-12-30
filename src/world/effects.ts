import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, NormalBlending, type Object3D, PlaneGeometry,
  Points, Quaternion, ShaderMaterial, Vector3,
} from 'three';
import type { EffectDef } from '../../shared/manifest.ts';
import { shared } from './materials.ts';

export interface Effect { id: string; object: Object3D; set(on: boolean): void; update(dt: number): void }

const FIRE = /* glsl */ `
varying vec2 vUv; uniform float uTime, uSeed, uOn;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec2 p = vUv; p.x = (p.x - 0.5) * 2.0; float t = uTime * 1.7 + uSeed;
  float w = n(vec2(p.x * 2.5, p.y * 2.2 - t * 1.6)) * 0.6 + n(vec2(p.x * 5.0 + 7.0, p.y * 4.5 - t * 2.7)) * 0.4;
  p.x += (w - 0.5) * 0.75 * p.y;
  float body = 1.0 - abs(p.x) / (0.62 * sqrt(max(0.0, 1.0 - p.y)) * (0.35 + 0.65 * smoothstep(0.0, 0.16, p.y)) + 0.001);
  float f = clamp(body, 0.0, 1.0) * smoothstep(1.0, 0.35, p.y + (1.0 - w) * 0.55) * uOn;
  vec3 c = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.62, 0.16), smoothstep(0.1, 0.7, f)); c = mix(c, vec3(1.0, 0.9, 0.6), smoothstep(0.65, 1.0, f) * (1.0 - p.y));
  gl_FragColor = vec4(c * f * 2.6, f);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Fire implements Effect {
  id: string; object: Mesh<PlaneGeometry, ShaderMaterial>; private target: number;
  constructor(d: Extract<EffectDef, { type: 'fire' }>) {
    this.id = d.id; this.target = d.on ? 1 : 0;
    // Billboard that turns about the vertical axis only.
    this.object = new Mesh(new PlaneGeometry(d.size, d.size * 1.7).translate(0, d.size * 0.8, 0), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: shared.uTime, uSeed: { value: Math.random() * 50 }, uOn: { value: this.target } }, fragmentShader: FIRE,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec3 o = modelMatrix[3].xyz, r = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0])); gl_Position = projectionMatrix * viewMatrix * vec4(o + r * position.x + vec3(0, position.y, 0), 1.0); }',
    }));
    this.object.position.set(...d.p); this.object.renderOrder = 3;
  }
  set(on: boolean) { this.target = on ? 1 : 0; }
  update(dt: number) { const u = this.object.material.uniforms.uOn; u.value += (this.target - u.value) * Math.min(1, dt * 4); this.object.visible = u.value > 0.02; }
}

/** Steam, dust motes and petals: point sprites animated entirely in the vertex shader. */
class Particles implements Effect {
  id: string; object: Points<BufferGeometry, ShaderMaterial>; private target: number;
  constructor(d: Extract<EffectDef, { type: 'steam' | 'motes' | 'petals' }>) {
    this.id = d.id; this.target = d.on ? 1 : 0;
    const g = new BufferGeometry(), a = new Float32Array(d.count * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.setAttribute('position', new BufferAttribute(a, 3));
    const kind = { steam: 0, motes: 1, petals: 2 }[d.type], c = d.color ?? ([[1, 1, 1], [1, 0.85, 0.55], [1, 0.72, 0.78]] as const)[kind];
    this.object = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: kind === 1 ? AdditiveBlending : NormalBlending, defines: { KIND: kind },
      uniforms: { uTime: shared.uTime, uSize: { value: new Vector3(...d.size) }, uColor: { value: new Color(...c) }, uOn: { value: this.target }, uPx: { value: 900 } },
      vertexShader: /* glsl */ `uniform float uTime, uPx; uniform vec3 uSize; varying float vA; varying float vR;
        void main() {
          vec3 s = position; float r = fract(s.x * 91.7 + s.z * 17.3), t; vec3 p; vR = r * 6.28;
          #if KIND == 0
            t = fract(s.y + uTime * (0.05 + r * 0.05)); p = vec3(s.x - 0.5, t, s.z - 0.5) * uSize; p.xz += vec2(sin(uTime * 0.4 + r * 20.0), cos(uTime * 0.33 + r * 30.0)) * 0.25 * t; vA = sin(3.14159 * t) * 0.085; float sz = 0.5 + t * 0.9;
          #elif KIND == 1
            p = (s - 0.5) * uSize + vec3(sin(uTime * 0.21 + r * 40.0), sin(uTime * 0.17 + r * 70.0), cos(uTime * 0.19 + r * 55.0)) * 0.45; p.y += uSize.y * 0.5; vA = 0.35 + 0.35 * sin(uTime * (0.7 + r) + r * 90.0); float sz = 0.022;
          #else
            t = fract(s.y - uTime * (0.028 + r * 0.02)); p = vec3(s.x - 0.5, t, s.z - 0.5) * uSize; p.xz += vec2(sin(uTime * 0.6 + r * 30.0), cos(uTime * 0.5 + r * 50.0)) * 0.5; vA = smoothstep(0.0, 0.06, t); vR += uTime * (r + 0.4); float sz = 0.055;
          #endif
          vec4 m = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * m; gl_PointSize = min(420.0, sz * uPx / -m.z); vA *= smoothstep(0.25, 0.9, -m.z);
        }`,
      fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uOn; varying float vA, vR;
        void main() {
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          #if KIND == 2
            q = mat2(cos(vR), -sin(vR), sin(vR), cos(vR)) * q; q.x *= 1.7; float a = step(length(q), 0.9);
          #else
            float a = pow(max(0.0, 1.0 - dot(q, q)), 2.0);
          #endif
          gl_FragColor = vec4(uColor, a * vA * uOn); if (gl_FragColor.a < 0.004) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.object.position.set(...d.p); this.object.frustumCulled = false; this.object.renderOrder = 4;
  }
  set(on: boolean) { this.target = on ? 1 : 0; }
  update(dt: number) { const u = this.object.material.uniforms; u.uOn.value += (this.target - u.uOn.value) * Math.min(1, dt * 1.5); u.uPx.value = innerHeight * devicePixelRatio * 0.9; this.object.visible = u.uOn.value > 0.02; }
}

class Fish implements Effect {
  id: string; object: InstancedMesh; private d; private s: number[][] = []; private m = new Matrix4(); private q = new Quaternion(); private up = new Vector3(0, 1, 0); private one = new Vector3(1, 1, 1);
  constructor(d: Extract<EffectDef, { type: 'fish' }>) {
    this.id = d.id; this.d = d;
    const g = new CapsuleGeometry(0.055, 0.3, 4, 10).rotateX(Math.PI / 2).scale(0.85, 0.7, 1);
    const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const z = P.getZ(i); if (z < 0) P.setX(i, P.getX(i) * (1 + z * 3.4)); }
    this.object = new InstancedMesh(g, new MeshStandardMaterial({ roughness: 0.35 }), d.count); this.object.frustumCulled = false;
    const tint = [0xf2f0ea, 0xe0561d, 0xf2f0ea, 0xd98a1f, 0xc23a17, 0x2b2b2e];
    for (let i = 0; i < d.count; i++) { this.object.setColorAt(i, new Color(tint[i % tint.length])); this.s.push([0.35 + Math.random() * 0.62, 0.12 + Math.random() * 0.13, Math.random() * 6.28, Math.random() > 0.5 ? 1 : -1, Math.random() * 9]); }
  }
  set() {}
  update() {
    const t = shared.uTime.value, [cx, y, cz] = this.d.p;
    this.s.forEach(([r, v, a0, dir, w], i) => {
      const a = a0 + t * v * dir, R = this.d.radius * (r + 0.1 * Math.sin(t * 0.3 + w)), yaw = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir) + Math.sin(t * 5 + w) * 0.13;
      this.m.compose(new Vector3(cx + Math.cos(a) * R, y + Math.sin(t * 0.4 + w) * 0.05, cz + Math.sin(a) * R), this.q.setFromAxisAngle(this.up, yaw), this.one); this.object.setMatrixAt(i, this.m);
    });
    this.object.instanceMatrix.needsUpdate = true;
  }
}

export const createEffect = (d: EffectDef): Effect => (d.type === 'fire' ? new Fire(d) : d.type === 'fish' ? new Fish(d) : new Particles(d));
