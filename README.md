# Metaverso personal

**NEXUS** is a first-person personal metaverse for desktop browsers, controlled entirely by your hands through an ordinary webcam. No headset, no controllers, no keyboard. A central hub opens onto six realistic places that you walk through, touch and rearrange.

## Technologies

| Area | Used |
| --- | --- |
| Language and tooling | TypeScript, Vite, Vitest |
| 3D rendering | Three.js (WebGL 2) |
| Hand tracking | MediaPipe Hand Landmarker, 21 landmarks per hand, in a web worker |
| Physics | Rapier (WebAssembly) |
| Sound | Web Audio, synthesised at runtime |
| Assets | Own offline pipeline: procedural geometry and textures, ray-traced light baking, Meshopt GLB, KTX2 |

It is designed for integrated Intel graphics and 8 GB of memory.

## Installation

You need Node.js 24 or newer, a webcam and a current Chrome, Edge or Brave.

```bash
git clone https://github.com/Gabriel-Borja9020/metaverso-personal.git
cd metaverso-personal
npm install
npm run dev
```

Open http://localhost:5183 in your browser, press **Turn on camera** and follow the three calibration steps. Browsers only give camera access on `localhost` or HTTPS. Video is processed on your computer and never leaves it.

`npm run build` makes a static site in `dist/`; `npm run preview` serves it.

## Controls

| Hands | What happens |
| --- | --- |
| Both fists closed | Walk forward (after 0.3 s) |
| Both fists, tilt the right wrist | Turn the camera; more tilt turns faster |
| Both fists, move the right one sideways | Steer the walk left or right without turning the camera |
| Both fists, left thumb pointing down | Walk backward |
| Both hands open | Stop, and start interacting |
| Pinch thumb and index | Pick up, switch, open, enter a portal or press a button |
| Move a pinching hand | Move the object; towards the camera pushes it away |
| Let go of the pinch | Drop or throw |
| Close the pinching hand to a fist | Keep holding while you walk |
| A hand leaves the picture or tracking becomes unreliable | You stop at once |

Sit so the camera sees both hands, with light on them rather than behind you. **Recalibrate** is at the top right.

**Diagnostics**, also at the top right, shows the camera image with both hand skeletons, recognised gestures, confidence, controller state, frame rate and tracking latency. There you can also set the camera sensitivity (0.25x to 3x) and the tilt dead zone (1° to 12°), by pinch or mouse. Both are remembered.

## Places

Hub, Tropical Beach, Private Spa, My Apartment, Zen Garden, Space Observatory, Mountain Retreat. Each loads only when you enter it and is freed when you leave.

## How it is built

```
assets-src/   Offline pipeline: geometry, textures, light baking (Node, not shipped)
  worlds/     One file per place
shared/       Types and tables used by the pipeline and the app
src/
  tracking/   Camera, MediaPipe worker, smoothing, calibration, gesture engine
  player/     Walking, aiming and grabbing, on-screen hands
  world/      Loading, materials, sky, water, effects, portals
  physics/ audio/ ui/ core/ dev/
```

- **Gestures** (`src/tracking/gestures.ts`) are pure logic with no browser dependency. Poses are decided from normalised distances and finger joint angles together, with hysteresis and activation delays. All thresholds sit in `TUNING`.
- **Light** is ray-traced offline into vertices, so the app draws one live sun shadow map, and only redraws it when something moves.
- **Files**: Meshopt-compressed GLB and KTX2 textures.
- **Resolution** adapts to keep the frame rate up.

### Changing a place

```bash
npm run assets -- beach --fast
```

`--fast` gives a noisy preview; leave it out for final light. `--threads=4` limits CPU use and `--textures` rebuilds textures. A new place needs a file in `assets-src/worlds/`, an entry in `shared/manifest.ts` and a gateway in the hub. Portal pictures are remade from the browser console on `?sim&bg`:

```js
await (await import('/src/dev/previews.ts')).shoot()
```

## Testing

`npm test` covers gestures, movement controls, smoothing and calibration, partly on landmarks MediaPipe returned for real photos. With the dev server running, these address flags help:

- `?world=zen` starts in that place, `?stats` shows frame rate and tracking time, `?debug` opens the diagnostics.
- `?sim` replaces the camera with simulated hands: mouse aims, hold to pinch, `W` closes both fists, with it `Q`/`E` tilt the right wrist and `S` points the left thumb down, `L` loses tracking. Development only.
- `?bg` keeps running when the window is covered.

`tests/e2e-*.js` are run from the browser console, for example `(await import('/tests/e2e-walk.js')).default` on `?sim&bg&world=spa`. `e2e-motion.js` checks every movement control, and `e2e-camera.js` feeds real hand photos through the full camera path.

## Third-party material

The hand tracking model, the WASM runtime in `public/wasm` and the photos in `tests/fixtures` come from Google's MediaPipe project (Apache License 2.0). `public/basis` is the Basis Universal transcoder shipped with Three.js (Apache License 2.0). All places, textures and sounds are generated by the code in this repository.
