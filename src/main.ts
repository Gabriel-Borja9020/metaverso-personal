import { ACESFilmicToneMapping, PCFShadowMap, PerspectiveCamera, SRGBColorSpace, WebGLRenderer } from 'three';
import { WORLD_IDS, WORLD_NAMES, type WorldId } from '../shared/manifest.ts';
import { Ambience } from './audio/Ambience.ts';
import { Quality } from './core/quality.ts';
import { initPhysics } from './physics/Physics.ts';
import { HandsView } from './player/HandsView.ts';
import { Interaction } from './player/Interaction.ts';
import { Player } from './player/Player.ts';
import { Calibrator, DEFAULT_CALIBRATION, loadCalibration, saveCalibration, type Calibration } from './tracking/calibration.ts';
import { GestureEngine } from './tracking/gestures.ts';
import { HandCamera } from './tracking/HandCamera.ts';
import { loadSettings } from './tracking/settings.ts';
import { MotionDebugger } from './ui/MotionDebugger.ts';
import { Ui } from './ui/Ui.ts';
import { MaterialLibrary } from './world/materials.ts';
import { World } from './world/World.ts';

const params = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.toneMapping = ACESFilmicToneMapping; renderer.outputColorSpace = SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
renderer.info.autoReset = false;
const camera = new PerspectiveCamera(68, 1, 0.07, 420);

const ui = new Ui(), quality = new Quality(renderer), materials = new MaterialLibrary(renderer), audio = new Ambience();
const engine = new GestureEngine(loadCalibration() ?? { ...DEFAULT_CALIBRATION }, loadSettings()), cam = new HandCamera();
const player = new Player(camera), interaction = new Interaction(camera), hands = new HandsView();
const controls = engine.controls;
const motion = new MotionDebugger(ui.root.querySelector('.hud')!, engine, cam, quality);

let world: World | null = null, screen: 'welcome' | 'calibrate' | 'play' = 'welcome', travelling = false, calibrator: Calibrator | null = null, introduced = false;

function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1.3 ? 78 : 68; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

function show(s: typeof screen) { screen = s; ui.screen(s); }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Leaves the current world, frees its memory, then loads and warms up the next one. */
async function travel(id: WorldId) {
  if (travelling) return; travelling = true;
  const name = WORLD_NAMES[id]; ui.fade(true, name); audio.leave(); if (world) audio.travel();
  await wait(world ? 650 : 0);
  interaction.reset(world); const old = world; world = null; old?.dispose();
  try {
    const next = await World.load(id, renderer, materials, (p) => ui.progress(p));
    renderer.toneMappingExposure = next.manifest.exposure; player.enter(next); await next.compile(renderer, camera);
    next.onEvent = (e) => { if (e.type === 'impact') audio.impact(e.p, e.strength); else if (e.type === 'splash') audio.splash(e.p, e.strength); else audio.act(e.act.def.sound, e.act.center, e.act.on); };
    hands.tint(Math.min(1, 0.35 + next.manifest.skyE * 0.25)); world = next; audio.enter(next.manifest); ui.place(name, id === 'hub'); quality.settle();
    renderer.render(next.scene, camera); // first frame uploads geometry while still hidden
    ui.fade(false);
    if (screen === 'play') hint(id);
  } catch (e) { console.error(e); ui.fade(true, id === 'hub' ? 'The hub could not load. Reload the page to try again.' : `${name} could not load. Returning to the hub.`); travelling = false; if (id !== 'hub') { await wait(1800); await travel('hub'); } return; }
  travelling = false;
}
function hint(id: WorldId) {
  if (!introduced) { introduced = true; ui.toast('Close both fists to walk and tilt the right one to turn. Open both hands to stop.', 8000); } else if (id === 'hub') ui.toast('Walk into a portal, or pinch it from afar.');
}

function startCalibration() { calibrator = new Calibrator(); show('calibrate'); }
function finishCalibration(c: Calibration) { engine.calibration = c; saveCalibration(c); calibrator = null; show('play'); hint(world?.manifest.id ?? 'hub'); }

ui.onStart = async () => {
  ui.error(null); ui.busy('Waiting for permission'); audio.unlock();
  void cam.load().catch(() => {}); // reported by start()
  if (await cam.start()) { if (loadCalibration()) { show('play'); hint(world?.manifest.id ?? 'hub'); } else startCalibration(); }
  ui.busy(null);
};
ui.onRecalibrate = startCalibration;
ui.onSkipCalibration = () => finishCalibration(engine.calibration);
ui.onHub = () => void travel('hub');
ui.onDebug = () => motion.toggle();
if (params.has('debug')) ui.debugging(motion.toggle(true));
ui.onMute = () => audio.toggleMute();
cam.onError = (e) => { engine.lose(); ui.error(e); show('welcome'); };
cam.onFrame = (f) => {
  engine.frame(f, performance.now());
  if (!calibrator) return;
  const c = calibrator.update([controls.left, controls.right].filter((h) => h.present).map((h) => ({ ...h.metrics, side: h.side })), f.t);
  if (c) finishCalibration(c); else if (calibrator.step) ui.calibration(calibrator.step, calibrator.index, calibrator.progress, calibrator.hint);
};
interaction.onTravel = (p) => void travel(p.def.to);
interaction.onGrab = () => audio.grab();
interaction.onRelease = () => audio.release();
document.addEventListener('visibilitychange', () => { if (document.hidden) engine.lose(); });

const idle = { ...controls, walking: false };
// Browsers throttle painting in covered windows; `?bg` keeps automated tests running at full speed.
const nextFrame = import.meta.env.DEV && params.has('bg') ? (f: (t: number) => void) => void setTimeout(() => f(performance.now()), 14) : requestAnimationFrame.bind(window);
let last = performance.now(), foot = 0, statAt = 0;
function frame(now: number) {
  nextFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); quality.frame((now - last) / 1000); last = now;
  engine.tick(performance.now());
  const live = screen === 'play' && !travelling, w = world;
  if (screen === 'calibrate') ui.preview(cam.video, [controls.left, controls.right], now, true);
  if (!w) return;
  if (live) interaction.update(w, controls, now);
  w.update(dt, (s) => { player.step(s, live ? controls : idle); if (live) interaction.step(w, controls, s); });
  if (screen === 'welcome') player.yaw += dt * 0.03;
  player.apply(dt); camera.updateMatrixWorld();
  if (live) for (const p of w.portals) if (p.touches(player.position.x, player.position.z) && Math.abs(p.def.p[1] - player.position.y) < 1.5) { void travel(p.def.to); break; }
  if (player.travelled - foot > 0.72) { foot = player.travelled; audio.step(!!w.manifest.terrain && w.manifest.id !== 'spa'); }
  audio.update(camera, (id) => w.isOn(id));
  renderer.info.reset(); renderer.render(w.scene, camera);
  if (screen === 'play') {
    hands.update(controls, camera, dt); hands.render(renderer, camera);
    ui.status(controls); ui.cursor(0, interaction.cursors.left); ui.cursor(1, interaction.cursors.right); ui.aim(interaction.cursors.right.ui ?? interaction.cursors.left.ui); ui.preview(cam.video, [controls.left, controls.right], now, false); motion.update(now);
  }
  if (params.has('stats') && now - statAt > 500) { statAt = now; const i = renderer.info; ui.stats(`${quality.fps.toFixed(0)} fps at ${quality.scale}x\n${i.render.calls} draws, ${(i.render.triangles / 1000).toFixed(0)}k triangles\ntracking ${cam.latency.toFixed(0)} ms (${cam.backend})`); }
}

async function boot() {
  const wanted = params.get('world') as WorldId | null, first = wanted && WORLD_IDS.includes(wanted) ? wanted : 'hub';
  await initPhysics(); await travel(first); show('welcome');
  nextFrame(frame);
  if (import.meta.env.DEV) {
    Object.assign(window, { nexus: { get world() { return world; }, player, controls, engine, interaction, renderer, camera, quality, cam, audio, travel, ui, get screen() { return screen; } } });
    if (params.has('sim')) { const { HandSim } = await import('./dev/sim.ts'); Object.assign((window as never as { nexus: object }).nexus, { sim: new HandSim(cam.onFrame) }); show('play'); }
  }
}
void boot().catch((e) => { console.error(e); ui.fade(true, 'Nexus could not start. This browser needs WebGL 2.'); });
