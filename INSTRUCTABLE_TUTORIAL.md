# BesselBloom: Turn Circular Drum Eigenmodes Into Parametric 3D Printable Math Art

This is an AI-assisted CAD and creative coding project.

## Introduction: what I made

BesselBloom is an interactive circular membrane eigenmode explorer and parametric STL generator. It solves the classical vibrating circular drum equation in the browser, draws the nodal circles and nodal diameters of Bessel eigenmodes, previews the selected mode as a three dimensional relief, and exports a watertight medallion STL with one click.

The project is intentionally honest about its physical artifact status: I did not manufacture a physical print for this entry. The finished artifact is a verified mathematical model and parametric CAD generator. The exported STL is ready for slicing, but printing is optional rather than required for understanding or evaluating the mathematics.

![BesselBloom hero image showing layered circular membrane eigenmodes](assets/instructables-hero.png)

**Live demo placeholder:** [https://aariv.xyz/bessel-bloom/](https://aariv.xyz/bessel-bloom/)

There are no external CDNs, no analytics, and no runtime package dependencies, and the application makes no network requests after the page has loaded. Step 3 also shows how to run the same app from a local copy of the project folder.

## Supplies

- A computer with a modern browser
- Node.js 20 or newer, used only for the tiny included local file server and optional automated tests
- A text editor if you want to inspect or modify the code
- Optional: slicing software and a 3D printer if you choose to manufacture the medallion
- No npm package installation is required

## Step 1: derive the circular membrane eigenmodes

Start with the small displacement wave equation for a uniform membrane:

```text
u_tt = c^2 (u_rr + (1/r) u_r + (1/r^2) u_theta_theta)
```

Here u(r, theta, t) is vertical displacement, c is wave speed, r is radius, theta is angle, and subscripts denote partial derivatives. The membrane is a unit disk clamped at its rim:

```text
u(1, theta, t) = 0
```

Use separation of variables:

```text
u(r, theta, t) = R(r) Theta(theta) T(t)
```

The angular factor must be periodic after one turn around the disk, so it solves

```text
Theta'' + m^2 Theta = 0
```

with integer m = 0, 1, 2, and so on. One convenient angular choice is cos(m theta). For m = 0 the shape is radially symmetric. For m greater than 0, cos(m theta) has m nodal diameters.

The time factor is harmonic:

```text
T'' + (c k)^2 T = 0
```

so T can be written as cos(c k t) plus a phase shift. The radial factor satisfies

```text
r^2 R'' + r R' + (k^2 r^2 - m^2) R = 0
```

Substitute x = k r and write y(x) = R(r). The radial equation becomes Bessel's equation:

```text
x^2 y'' + x y' + (x^2 - m^2) y = 0
```

Two families solve this equation: Bessel functions of the first kind J_m and Bessel functions of the second kind Y_m. The Y_m solutions diverge at r = 0, so a physical membrane displacement uses J_m:

```text
R(r) = A J_m(k r)
```

The clamped rim requires R(1) = 0, therefore

```text
J_m(k) = 0
```

This equation has infinitely many positive roots. Call the n th positive root alpha_mn. The allowed eigenvalues are k = alpha_mn, and the resulting standing wave is

```text
u_mn(r, theta, t) = A J_m(alpha_mn r) cos(m theta) cos(c alpha_mn t)
```

That single line is the mathematical heart of BesselBloom.

## Step 2: understand what the pattern means

The roots alpha_mn control both geometry and frequency.

- The radial factor J_m(alpha_mn r) is zero at the clamped rim r = 1.
- If n is greater than 1, earlier zeros of the same Bessel function create n - 1 interior nodal circles.
- The angular factor cos(m theta) creates m straight nodal diameters.
- Along nodal lines the membrane does not move vertically, even though neighboring regions oscillate up and down.
- In normalized units, the cyclic frequency is alpha_mn divided by 2 pi.

BesselBloom includes a verified table for m = 0 through 5 and n = 1 through 4. The in-page self test evaluates J_m(alpha_mn) for every table entry and reports the worst residual.

## Step 3: open the interactive demo

The planned public demo URL is:

[https://aariv.xyz/bessel-bloom/](https://aariv.xyz/bessel-bloom/)

Until deployment is confirmed, run the app from a local copy of the project folder with the included local file server. From the project directory run:

```bash
cd bessel-bloom
node serve.mjs
```

The server prints the address to open. By default it serves port 4173 on your own machine. No `npm install` step is needed. The package has no runtime or development dependencies. The included server only serves local files on 127.0.0.1 and adds restrictive security headers.

If Node.js is unavailable, any static file server that supports JavaScript modules can serve the folder. The included server is preferred because it also sends the complete content security policy.

## Step 4: explore the membrane

Use the two mode selectors at the top of the app:

1. Choose angular order m from 0 through 5.
2. Choose radial ordinal n from 1 through 4.
3. Watch the polar heatmap oscillate.
4. Look for the white nodal circles and nodal diameters overlaid on the displacement field.
5. Press Pause animation at any time.

The animation uses the harmonic time factor directly. Positive displacement is orange, negative displacement is blue, and the dark zero set is crossed by high contrast nodal guides. If the operating system requests reduced motion, the animation starts paused.

## Step 5: compare eigenmodes in the gallery

Scroll to the three by three eigenmode gallery. It shows modes for m = 0, 1, 2 and n = 1, 2, 3. Select any tile to load that mode into the main visualizers.

![Three by three gallery of circular membrane eigenmodes](assets/eigenmode-gallery.png)

This gallery makes the two integer parameters easy to read visually:

- Moving across the gallery changes angular order and adds nodal diameters.
- Moving down the gallery changes radial ordinal and adds nodal circles.
- The active tile is highlighted and exposed to assistive technology with aria-pressed.

## Step 6: orbit the relief preview

The isometric canvas turns the selected eigenmode into a height field. Drag the preview or use the keyboard accessible yaw and pitch sliders.

The relief height is proportional to the normalized spatial mode shape. Because every mode satisfies the clamped boundary condition, the outer rim remains flat. That flat rim is not just cosmetic: it lets the exporter close the shape cleanly against a cylindrical side wall.

## Step 7: export a watertight STL medallion

Choose the medallion radius, relief amplitude, and mesh quality. Then press either export button:

- Download ASCII STL for a human readable file
- Download binary STL for a compact file suitable for most slicers

The generated solid consists of:

1. A triangulated polar relief surface
2. A cylindrical outer wall
3. A planar bottom fan

The mesh is indexed rather than duplicated triangle soup internally. Every undirected edge is shared by exactly two triangles, and opposite directed edges have consistent orientation. The app validates this closed manifold structure before allowing download.

For the standard quality mesh, the exact triangle count is:

```text
2 * angularSegments * (radialSegments + 1)
2 * 96 * (40 + 1) = 7872 triangles
```

## Step 8: run the self test battery

Press Run self tests in the app. The battery checks:

- Every tabulated value alpha_mn by evaluating J_m(alpha_mn)
- Agreement between the power series and Hankel asymptotic branches
- Bessel recurrence and derivative identities
- Exact active mesh triangle and vertex counts
- Closed manifold edge incidence and orientation
- A flat clamped rim
- Binary STL byte length and triangle count
- ASCII STL facet count and terminator
- A printable nonnegative z envelope

The test battery is part of the mathematical artifact. It lets a judge verify the central claims without trusting screenshots or external software.

## Step 9: run the thirty second judge demo

Press Run 30s judge demo. The app tours six representative modes, rotates the relief preview when motion is allowed, updates the progress indicator, and finishes by running the self test battery.

The demo is designed for quick evaluation:

1. Fundamental axisymmetric mode
2. One diameter mode
3. Two diameter mode
4. Mixed circle and diameter mode
5. Three diameter radial mode
6. Dense five diameter bloom mode

## Step 10: optional slicing notes, with honest print status

I did not physically print the medallion for this project. These are therefore untested starting points rather than claims of a successful print:

- Material: PLA
- Orientation: flat bottom on the build plate
- Layer height: 0.16 mm to 0.24 mm
- Infill: 10 percent to 20 percent
- Supports: normally unnecessary because the relief is on the upper surface
- Bed adhesion: a brim may help because the medallion has a circular footprint

The exporter keeps z nonnegative and keeps the rim flat. Nevertheless, a real print depends on printer calibration, slicer mesh processing, material, and scale. Anyone printing the file should inspect the sliced result before starting the machine.

## Step 11: verify the automated Node test suite

On a development machine, run:

```bash
npm test
```

The test script is:

```bash
node --test tests/*.test.mjs
```

The suite contains 161 focused tests in the current release. It independently checks Bessel function values, zeros, recurrences, eigenmode geometry, STL topology, binary serialization, ASCII serialization, the strict content security policy, the absence of external runtime dependencies, key accessibility attributes, and text hygiene.

## Step 12: why this fits Made with Math

The project does not use mathematics only as decoration. Mathematics determines every layer of the artifact:

- Separation of variables supplies the mode shapes.
- Bessel zeros supply the eigenvalues.
- Nodal circle and diameter counts supply the visual structure.
- Normalization supplies a consistent relief amplitude.
- Oriented edge incidence supplies the watertight CAD construction.
- Numerical residuals and recurrence identities supply the verification.

The result is a bridge between analysis, visualization, creative coding, and parametric CAD.

## Files to attach or link with the Instructable

- `index.html` - application shell
- `styles.css` - responsive accessible presentation
- `src/bessel.js` - dependency free Bessel series and asymptotic evaluator
- `src/eigenmodes.js` - circular membrane eigenmode geometry
- `src/stl.js` - parametric manifold mesh and STL serializers
- `src/app.js` - interactive application controller
- `serve.mjs` - tiny dependency free local server
- `favicon.svg` - local scalable icon
- `assets/instructables-hero.png` - generated hero image for the Instructable
- `assets/eigenmode-gallery.png` - generated eigenmode comparison image
- `tests/` - Node test suite
- `LICENSE` - MIT license
- `package.json` - metadata and test command

## Closing note

BesselBloom turns a classical partial differential equation into an interactive object that can be inspected, verified, exported, and optionally manufactured. Even without a physical print, the mathematical object is complete: the eigenmodes are computed, the geometry is closed, the STL is generated, and the claims are testable in the browser.
