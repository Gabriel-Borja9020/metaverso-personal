import { CanvasTexture, type Material, Mesh, MeshBasicMaterial, PlaneGeometry, ShaderMaterial, SRGBColorSpace, type Texture, TextureLoader, Vector3 } from 'three';
import { WORLD_NAMES, type PortalDef } from '../../shared/manifest.ts';
import { shared } from './materials.ts';

const loader = new TextureLoader();
function sign(text: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 80; const g = c.getContext('2d')!;
  g.font = '500 46px "Figtree Variable", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = 14; g.fillStyle = '#fffaf0'; g.fillText(text, 256, 42); g.fillText(text, 256, 42);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return new Mesh(new PlaneGeometry(3.1, 0.485), new MeshBasicMaterial({ map: t, transparent: true, toneMapped: false, depthWrite: false, fog: false }));
}
/** Doorway showing a real view of its destination, seen through moving glass. */
export class Portal {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  readonly def: PortalDef;
  readonly label: string;
  hover = 0;
  private n: Vector3;
  private tex: Texture | null = null;
  private sign: Mesh<PlaneGeometry, MeshBasicMaterial>;
  constructor(def: PortalDef) {
    this.def = def; this.label = WORLD_NAMES[def.to]; this.n = new Vector3(Math.sin(def.yaw), 0, Math.cos(def.yaw));
    const mat = new ShaderMaterial({
      transparent: true, side: 2, uniforms: { uTime: shared.uTime, uMap: { value: null }, uHas: { value: 0 }, uHover: { value: 0 }, uAspect: { value: def.w / def.h } },
      vertexShader: 'varying vec2 vUv; varying vec3 vV; void main() { vUv = uv; vec4 m = modelViewMatrix * vec4(position, 1.0); vV = normalize((vec4(m.xyz, 0.0) * modelViewMatrix).xyz); gl_Position = projectionMatrix * m; }',
      fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vV; uniform sampler2D uMap; uniform float uTime, uHas, uHover, uAspect;
        void main() {
          vec2 p = vUv - 0.5, q = vec2(p.x * uAspect, p.y); float R = uAspect * 0.5;
          // Rounded-arch mask.
          float top = 0.5 - R, e = q.y > top ? R - length(vec2(q.x, q.y - top)) : min(R - abs(q.x), q.y + 0.5);
          if (e < 0.0) discard;
          float rim = exp(-e * 26.0), w = sin(q.y * 17.0 + uTime * 1.3) * cos(q.x * 21.0 - uTime * 0.9);
          vec2 par = vV.xy / max(0.35, abs(vV.z)) * 0.12;
          vec2 uv = 0.5 + vec2(q.x * 0.62, q.y * 0.92) + par * vec2(0.6, 0.35) + w * (0.002 + rim * 0.012);
          vec3 c = uHas > 0.5 ? texture2D(uMap, uv).rgb : mix(vec3(0.05, 0.14, 0.2), vec3(0.3, 0.55, 0.6), 0.5 + 0.5 * w);
          c *= 1.25 + uHover * 0.35; c += vec3(0.55, 0.9, 1.0) * rim * (0.75 + 0.25 * sin(uTime * 1.7) + uHover);
          gl_FragColor = vec4(c, smoothstep(0.0, 0.012, e));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new Mesh(new PlaneGeometry(def.w, def.h).translate(0, def.h / 2, 0), mat); this.mesh.position.set(...def.p); this.mesh.rotation.y = def.yaw;
    this.sign = sign(this.label); this.sign.position.set(0, def.h + 0.5, 0.06); this.mesh.add(this.sign);
    loader.load(`${import.meta.env.BASE_URL}previews/${def.to}.webp`, (t) => { t.colorSpace = SRGBColorSpace; this.tex = t; mat.uniforms.uMap.value = t; mat.uniforms.uHas.value = 1; }, undefined, () => { /* no preview yet: keep the shimmer */ });
  }
  /** Distance to the portal along a ray, or Infinity. */
  raycast(o: Vector3, d: Vector3) {
    const p = new Vector3(...this.def.p), den = d.dot(this.n); if (Math.abs(den) < 1e-4) return Infinity;
    const t = p.clone().sub(o).dot(this.n) / den; if (t <= 0) return Infinity;
    const h = o.clone().addScaledVector(d, t).sub(p), x = h.x * this.n.z - h.z * this.n.x;
    return Math.abs(x) < this.def.w / 2 && h.y > 0 && h.y < this.def.h ? t : Infinity;
  }
  /** True when a standing player is inside the doorway. */
  touches(x: number, z: number) {
    const dx = x - this.def.p[0], dz = z - this.def.p[2];
    return Math.abs(dx * this.n.x + dz * this.n.z) < 0.5 && Math.abs(dx * this.n.z - dz * this.n.x) < this.def.w / 2;
  }
  update(dt: number) { const u = this.mesh.material.uniforms.uHover; u.value += (this.hover - u.value) * Math.min(1, dt * 8); }
  dispose() { this.sign.material.map?.dispose(); this.sign.material.dispose(); this.sign.geometry.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as Material).dispose(); this.tex?.dispose(); }
}
