# Development report

Project: **Metaverso personal** (NEXUS)
Repository: https://github.com/Gabriel-Borja9020/metaverso-personal
Date: 29 December 2026

## Completed

| Phase | Result |
| --- | --- |
| 1. Backup | Public repository created before any code of this session changed. Commit `c5a5fa2`, 177 files, checked against the remote. Secret scan found nothing. Commits use a GitHub no-reply address. |
| 2. Hand tracking | Poses decided from normalised distances and finger joint angles together. Hysteresis, activation delays, One Euro smoothing. Both hands tracked and calibrated separately. Confidence combines MediaPipe's score with how much of the hand is in the picture and how large it is. |
| 3. Movement | Forward, backward (left thumb down), camera turn (right wrist tilt), steering (right hand sideways), stop, grab and release. Turn and steering are separate axes. |
| 4. Motion debugger | **Diagnostics** button, or `?debug`: camera image, both 21-point skeletons, gestures, confidence, controller state, last stop reason, sensitivity, frame rate, tracking rate and latency. |
| 5. Testing | See below. |

### How the camera turn behaves

- Dead zone 4° (1° to 12°), full speed at 28° of tilt, at most 137° per second, with limited acceleration.
- Sensitivity 0.25x to 3x, remembered in the browser.
- The angle at which walking starts is neutral.
- Steering widens the dead zone by up to 6°, because moving the forearm sideways also tilts it a little.

### False triggers removed

- A flat hand with the thumb tucked in no longer counts as a pinch.
- Closing the hand quickly no longer pinches on the way to a fist.
- A pinch acts on what was aimed at just before the fingers closed, not on a neighbouring object.
- An impossible jump of a hand between two frames stops movement until both fists are held again.

### Behaviour that changed

Moving the right fist sideways used to turn the camera. It now steers the walk without turning, and wrist tilt turns the camera, as specified.

## Tests

| Check | Result |
| --- | --- |
| TypeScript | No errors |
| Unit tests (`npm test`) | 58 of 58 pass. 20 use landmarks MediaPipe returned for real photos |
| Production build | Builds, loads with no failed requests |
| `e2e-motion.js`, simulated hands in the 3D world | 12 of 12 pass |
| `e2e-camera.js`, real hand photos through a fake camera, worker and model | All steps complete |
| `e2e-travel.js` | All six portals entered by walking and left by pinching; geometry count returns to the same value |
| `e2e-walk.js` | Pool steps, sauna door, cabin, jetty, bridge, window and bedroom door behave |
| `e2e-interact.js` | Objects picked up, carried and dropped in all seven places; switches and doors work. The hub, zen, mountain and beach runs were made before the phase 2 and 3 changes. A few targets were missed because the script stood behind a wall; the cushion and sauna ladle worked from a clear spot |

Measured with real photos:

| | |
| --- | --- |
| Photo tilted 10°, 20°, -15° | Read as 10°, 20°, -15° |
| Camera turn at 10° and 20° | 43 and 101 degrees per second |
| Stop after losing a hand | 180 to 370 ms, then no drift |
| Stop after opening the hands | 290 to 330 ms |

Stopping happens on the first tracking result without the hand; the rest is tracking latency.

### Performance

Measured on an Intel UHD laptop with 16 GB of memory, running on battery with other programs open.

- 65 to 70 frames per second in the test loop in every place.
- 7 to 16 ms per 1080p image, heaviest in Zen Garden and Mountain Retreat. Their triangle counts were cut by about 20 %.
- Hand tracking took 81 to 144 ms per image in these conditions (about 10 per second), against 53 to 62 ms earlier. Rendering and tracking share the GPU. Mains power and fewer open programs should help.
- JavaScript memory 80 to 190 MB. Not tried on a computer with 8 GB.

## Needs a person at the webcam

No physical webcam was used. Please check:

1. **Pinch.** No real pinch photo was available, so it is only tested with synthetic landmarks. This is the most important one.
2. Whether wrist tilt feels right at sensitivity 1.
3. Whether a thumb-down fist is comfortable and recognised. Tested only with an upside-down thumbs-up photo.
4. Low light, busy backgrounds, sleeves and other hands.
5. Sound: it was never listened to.

Open Diagnostics while doing this; it shows which value misses its threshold.

## Limitations

- MediaPipe gives one score per hand, not per landmark, so covered fingers can go unnoticed.
- With hands in front of each other, tracking may lose one, which stops movement.
- The first visit loads about 5 MB plus the 7.8 MB tracking model and its runtime.

## Shutdown

Requested as the last step. It is scheduled with the normal system command only after this report is pushed and verified, so its outcome cannot be recorded here.
