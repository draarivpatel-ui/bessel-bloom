# BesselBloom

BesselBloom is an interactive circular membrane eigenmode explorer and a parametric STL generator. It solves the vibrating circular drum equation in the browser, draws the nodal circles and nodal diameters of each Bessel eigenmode, previews the selected mode as a three dimensional relief, and exports a watertight medallion STL.

It was built for the Instructables Made with Math contest.

Live demo placeholder: [https://aariv.xyz/bessel-bloom/](https://aariv.xyz/bessel-bloom/)

## What it does

- Choose the angular order m from 0 through 5 and the radial ordinal n from 1 through 4.
- Watch the polar heatmap animate the standing wave `u_mn(r, theta, t) = A J_m(alpha_mn r) cos(m theta) cos(c alpha_mn t)`.
- Orbit an isometric relief preview by dragging it or with the yaw and pitch sliders.
- Compare nine modes in a three by three gallery.
- Export an ASCII or binary STL medallion. The app checks that the mesh is closed and consistently oriented before it allows the download.
- Run the in-page self test battery. It evaluates `J_m` at all 24 tabulated zeros, reports the worst residual, and checks the active mesh.

The app has no runtime dependencies and loads no external CDN, font, analytics, or API resource. It makes no network requests after the page has loaded.

## Physical print status

No physical print was made for this project. The finished artifact is the verified mathematical model and the parametric CAD generator, not a printed object. The exported STL is ready for slicing, but the slicing notes in the tutorial are untested starting points, not the settings of a successful print. Printing is optional and is not required to understand or evaluate the mathematics.

## AI disclosure

This is an AI-assisted CAD and creative coding project. AI coding assistants were used to help write the application code, the tests, and the documentation.

## Run the app locally

Node.js 20 or newer is needed only for the included local file server and the tests. No `npm install` step is required.

```bash
node serve.mjs
```

The server prints the address to open. It serves only the files in this folder, on 127.0.0.1, and sends a strict content security policy.

## Tests

Run the test suite from the project folder:

```bash
npm test
```

`npm test` runs `node --test tests/*.test.mjs` with the Node.js built-in test runner. The suite contains 167 tests in five files:

- `tests/bessel.test.mjs` (54 tests): Bessel function values, the 24 tabulated zeros, recurrence identities, and the root finder
- `tests/eigenmodes.test.mjs` (21 tests): eigenmode geometry, nodal circles, nodal diameters, and orthogonality
- `tests/stl.test.mjs` (38 tests): mesh topology, manifold validation, and the ASCII and binary STL serializers
- `tests/static.test.mjs` (50 tests): the content security policy, accessibility attributes, dependency checks, and text hygiene
- `tests/server.test.mjs` (1 test): encoded document root traversal regression coverage

## Documentation

- [INSTRUCTABLE_TUTORIAL.md](INSTRUCTABLE_TUTORIAL.md) holds the full step by step derivation and the tutorial for using the app.
- [LICENSE](LICENSE) is the MIT license.

## Repository layout

| Path | Purpose |
| --- | --- |
| `index.html` | Application shell |
| `styles.css` | Responsive and accessible presentation |
| `src/bessel.js` | Dependency free Bessel series and asymptotic evaluator |
| `src/eigenmodes.js` | Circular membrane eigenmode geometry |
| `src/stl.js` | Parametric manifold mesh and STL serializers |
| `src/app.js` | Interactive application controller |
| `serve.mjs` | Small dependency free local server |
| `favicon.svg` | Local scalable icon |
| `assets/` | Generated images used by the tutorial |
| `tests/` | Node.js test suite |
