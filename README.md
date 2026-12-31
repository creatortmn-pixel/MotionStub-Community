# Motion Stub Community

An early open-source 3D scene-blocking and previsualization editor for filmmakers, storyboard artists, and developers. Use simple procedural geometry to plan the spatial arrangement of a shot before producing a finished scene.

This is the first development release of the independently scoped Community edition. The editor focuses on **static scene layout**; it is not an animation or cinematic rendering application.

## Current features

- Interactive Three.js scene with a ground grid and manually operated orbit viewport.
- Add and arrange geometric blocks, stylized characters, vehicles and environmental elements.
- Procedurally generated curve-based geometry for roads and curbs.
- Select and adjust object transforms; duplicate or remove scene elements.
- Save and load local JSON scene files, without accounts or external services.

Object, character, vehicle and camera animation are not included in this edition.

## Run locally

Requirements: a WebGL-capable modern browser and Python 3. All required browser libraries are included.

```sh
python3 -m http.server --bind 127.0.0.1 8000
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser.

Run the included automated tests with Node.js 22.15 or later:

```sh
npm test
```

## Project structure

- `index.html`, `style.css` — editor interface.
- `src/` — Community editor and procedural curve geometry.
- `vendor/` — bundled Three.js r160 and its controls.
- `tests/` — automated tests.

## License

The Community edition's application source code is licensed under the **GNU General Public License, version 3 only** (GPL-3.0-only). See [LICENSE](LICENSE).

The bundled Three.js library and its OrbitControls and TransformControls modules retain their original copyright and MIT license. See [vendor/three.LICENSE](vendor/three.LICENSE).
