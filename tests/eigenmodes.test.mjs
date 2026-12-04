import test from "node:test";
import assert from "node:assert/strict";
import { besselZero } from "../src/bessel.js";
import {
  describeMode,
  eigenfrequencyUnits,
  membraneDisplacement,
  modePeak,
  nodalCircles,
  nodalDiameterAngles,
  radialEigenfunction,
  spatialModeValue,
  validateMode
} from "../src/eigenmodes.js";

function assertClose(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, received ${actual}, error ${Math.abs(actual - expected)}`
  );
}

test("validateMode accepts the full documented grid", () => {
  for (let order = 0; order <= 5; order += 1) {
    for (let ordinal = 1; ordinal <= 4; ordinal += 1) {
      assert.doesNotThrow(() => validateMode(order, ordinal));
    }
  }
});

test("validateMode rejects values outside the documented grid", () => {
  assert.throws(() => validateMode(-1, 1), RangeError);
  assert.throws(() => validateMode(6, 1), RangeError);
  assert.throws(() => validateMode(0, 0), RangeError);
  assert.throws(() => validateMode(0, 5), RangeError);
  assert.throws(() => validateMode(0.5, 1), RangeError);
});

test("radial eigenfunction satisfies the clamped boundary", () => {
  for (let order = 0; order <= 5; order += 1) {
    for (let ordinal = 1; ordinal <= 4; ordinal += 1) {
      const residual = Math.abs(radialEigenfunction(order, ordinal, 1));
      assert.ok(residual < 2e-12, `m ${order}, n ${ordinal} boundary residual ${residual}`);
    }
  }
});

test("axisymmetric radial eigenfunction starts at one", () => {
  assert.equal(radialEigenfunction(0, 1, 0), 1);
});

test("nonaxisymmetric radial eigenfunctions start at zero", () => {
  for (let order = 1; order <= 5; order += 1) {
    assert.equal(radialEigenfunction(order, 1, 0), 0);
  }
});

test("mode peak for the fundamental axisymmetric mode is one", () => {
  assert.equal(modePeak(0, 1), 1);
});

test("normalized spatial values remain within the unit envelope", () => {
  for (const [order, ordinal] of [[0, 1], [1, 2], [2, 3], [5, 4]]) {
    let maximum = 0;
    for (let rIndex = 0; rIndex <= 120; rIndex += 1) {
      for (let tIndex = 0; tIndex < 72; tIndex += 1) {
        const radius = rIndex / 120;
        const theta = 2 * Math.PI * tIndex / 72;
        maximum = Math.max(maximum, Math.abs(spatialModeValue(order, ordinal, radius, theta, true)));
      }
    }
    assert.ok(maximum <= 1 + 1e-10, `m ${order}, n ${ordinal} maximum ${maximum}`);
    assert.ok(maximum > 0.998, `m ${order}, n ${ordinal} did not reach its normalized peak: ${maximum}`);
  }
});

test("angular sign flips across the first nodal diameter for m 1", () => {
  const positive = spatialModeValue(1, 1, 0.5, 0, true);
  const negative = spatialModeValue(1, 1, 0.5, Math.PI, true);
  assert.ok(positive > 0, `positive lobe ${positive}`);
  assert.ok(negative < 0, `negative lobe ${negative}`);
  assertClose(positive, -negative, 1e-15, "opposite lobes have opposite values");
});

test("m 2 pattern is invariant under a half turn", () => {
  const first = spatialModeValue(2, 2, 0.63, 0.31, true);
  const second = spatialModeValue(2, 2, 0.63, 0.31 + Math.PI, true);
  assertClose(first, second, 1e-15, "half turn symmetry");
});

test("harmonic time factor scales displacement by cosine phase", () => {
  const spatial = spatialModeValue(2, 1, 0.44, 0.2, true);
  const phase = Math.PI / 3;
  const moving = membraneDisplacement(2, 1, 0.44, 0.2, phase, true);
  assertClose(moving, spatial * 0.5, 1e-15, "cosine phase scaling");
});

test("zero phase membrane displacement equals the spatial mode", () => {
  const spatial = spatialModeValue(3, 2, 0.37, 1.1, true);
  const moving = membraneDisplacement(3, 2, 0.37, 1.1, 0, true);
  assertClose(moving, spatial, 1e-15, "zero phase");
});

test("nodal circle count is n minus one", () => {
  for (let ordinal = 1; ordinal <= 4; ordinal += 1) {
    assert.equal(nodalCircles(2, ordinal).length, ordinal - 1);
  }
});

test("interior nodal circle radii lie between zero and one", () => {
  for (let order = 0; order <= 5; order += 1) {
    for (const radius of nodalCircles(order, 4)) {
      assert.ok(radius > 0 && radius < 1, `radius ${radius}`);
    }
  }
});

test("first interior nodal circle uses the ratio of the first two zeros", () => {
  const expected = besselZero(2, 1) / besselZero(2, 2);
  assertClose(nodalCircles(2, 2)[0], expected, 1e-15, "nodal radius ratio");
});

test("nodal diameter count equals angular order", () => {
  for (let order = 0; order <= 5; order += 1) {
    assert.equal(nodalDiameterAngles(order, 1).length, order);
  }
});

test("nodal diameter angles are in the principal half circle", () => {
  for (let order = 1; order <= 5; order += 1) {
    for (const angle of nodalDiameterAngles(order, 2)) {
      assert.ok(angle >= 0 && angle < Math.PI, `angle ${angle}`);
    }
  }
});

test("eigenfrequency in normalized units is alpha over two pi", () => {
  assertClose(eigenfrequencyUnits(3, 2), besselZero(3, 2) / (2 * Math.PI), 1e-15, "normalized frequency");
});

test("describeMode reports coherent metadata", () => {
  const summary = describeMode(3, 4);
  assert.equal(summary.order, 3);
  assert.equal(summary.ordinal, 4);
  assert.equal(summary.alpha, besselZero(3, 4));
  assert.equal(summary.interiorNodalCircles, 3);
  assert.equal(summary.nodalDiameters, 3);
  assert.equal(summary.nodalCircleRadii.length, 3);
  assert.ok(summary.peak > 0 && summary.peak <= 1);
});

function radialInnerProduct(order, firstOrdinal, secondOrdinal, samples = 2400) {
  let integral = 0;
  for (let index = 0; index <= samples; index += 1) {
    const radius = index / samples;
    const weight = index === 0 || index === samples ? 0.5 : 1;
    integral += weight * radius *
      radialEigenfunction(order, firstOrdinal, radius) *
      radialEigenfunction(order, secondOrdinal, radius);
  }
  return integral / samples;
}

test("equal radial modes have positive weighted inner product", () => {
  const integral = radialInnerProduct(1, 1, 1);
  assert.ok(integral > 0.01, `inner product ${integral}`);
});

test("distinct radial modes are nearly orthogonal", () => {
  const integral = radialInnerProduct(1, 1, 2);
  assert.ok(Math.abs(integral) < 2e-5, `orthogonal residual ${integral}`);
});

test("distinct axisymmetric radial modes are nearly orthogonal", () => {
  const integral = radialInnerProduct(0, 2, 3);
  assert.ok(Math.abs(integral) < 2e-5, `orthogonal residual ${integral}`);
});
