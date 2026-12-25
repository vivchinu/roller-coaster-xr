# CoasterRoom XR

Build, sculpt, and ride a glowing **Mixed Reality Roller Coaster** right inside your living room — powered by **Three.js** and **WebXR**.

## Features

- **Mixed Reality Passthrough & Neon Hand Tracking (`immersive-ar`)**:
  - Works directly in the **Meta Quest 3 / 3S / Pro** browser and AR-capable Android browsers.
  - Renders glowing neon-cyan hand-tracking wireframes over your real hands — **pinch thumb + index** to grab any node or stretch out new neon-green track segments with auto-generated glowing cyan support pillars!
  - Surface hit-testing lets you anchor the wooden loading station directly onto your coffee table or floor.
- **Live Camera AR Mode**: Runs on laptops and phones by streaming your live camera behind the transparent 3D coaster scene.
- **3D Living Room Simulator**: Opens immediately in a stylized sunlit living room (hardwood floor, coffee table, sofa, TV console) where glowing cyan supports auto-land onto furniture surfaces.
- **First-Person Ride Mode**: Shrink into the front seat right behind the sleek nose cone and lap bar with true banking roll, dynamic speed FOV, rail rumble, radial speed lines, and optional **Horizon Comfort** mode.
- **Special Track Pieces**: Stamp **360° Vertical Loops**, **Turbo Boost Pads**, **Chain Lift Hills**, **Zero-G Corkscrews**, and **Glowing Wormhole Portals** directly onto your track.
- **Wow-Factor VFX & Procedural Audio**: Rail sparks, boost flames, wormhole warp flashes, lap confetti cannons, tiny animated riders throwing their hands up on drops, floating collectible star rings, and 100% procedural Web Audio sound effects.

## Quick Start

```bash
npm install
npm run dev
```

### Running in Mixed Reality on Meta Quest / Mobile AR

WebXR `immersive-ar` requires HTTPS on non-localhost origins. Start the dev server with automatic local SSL:

```bash
npm run dev:https
```

Then open the displayed `https://<your-local-ip>:5173` URL in your Meta Quest Browser (accept the self-signed certificate prompt) and tap **Enter MR**.

## Controls

| Action | Desktop / Touch | Meta Quest / WebXR |
| --- | --- | --- |
| Sculpt track node | Drag any glowing white sphere (`Shift` + drag or scroll / `Q`/`E` for height) | Pinch node with thumb + index or grab with controller trigger |
| Draw new track | Press `D` (or click **Draw Track**), move cursor to preview neon-green rail, click to place | Pinch head orb or mid-air and stretch, release to place |
| First-Person Ride | Press `R` (or click **Ride 1st Person**) | Tap **Ride 1st Person** on the DOM overlay |
| Chase Drone Cam | Press `3` (or click **Chase Cam**) | — |
| Play / Pause | `Space` | Tap **Pause / Launch** |
| Undo node | `Z` | Tap **Undo** |
