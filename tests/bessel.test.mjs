import test from "node:test";
import assert from "node:assert/strict";
import {
  BESSEL_NUMERICS,
  BESSEL_ZERO_TABLE,
  besselJ,
  besselJAsymptotic,
  besselJDerivative,
  besselJSeries,
  besselZero,
  findBesselZero,
  listTabulatedModes
} from "../src/bessel.js";

function assertClose(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, received ${actual}, error ${Math.abs(actual - expected)}`
  );
}

test("J0 at the origin is exactly one", () => {
  assert.equal(besselJ(0, 0), 1);
});

test("positive order Bessel functions vanish at the origin", () => {
  for (let order = 1; order <= 5; order += 1) {
    assert.equal(besselJ(order, 0), 0);
  }
});

test("negative integer order reflection identity", () => {
  assertClose(besselJ(-2, 3.25), besselJ(2, 3.25), 1e-15, "even reflected order");
  assertClose(besselJ(-3, 3.25), -besselJ(3, 3.25), 1e-15, "odd reflected order");
});

test("negative argument parity for odd order", () => {
  assertClose(besselJ(1, -2.75), -besselJ(1, 2.75), 1e-15, "odd parity");
});

test("negative argument parity for even order", () => {
  assertClose(besselJ(2, -2.75), besselJ(2, 2.75), 1e-15, "even parity");
});

test("power series matches high precision references at x 1", () => {
  const references = [
    0.7651976865579666,
    0.4400505857449335,
    0.11490348493190048,
    0.019563353982668406,
    0.002476638964109955,
    0.00024975773021123443
  ];
  for (let order = 0; order < references.length; order += 1) {
    assertClose(besselJ(order, 1), references[order], 2e-15, `J${order}(1)`);
  }
});

test("power series matches high precision references at x 5", () => {
  const references = new Map([
    [0, -0.1775967713143383],
    [1, -0.3275791375914652],
    [2, 0.046565116277752216],
    [3, 0.364831230613667],
    [5, 0.2611405461201701]
  ]);
  for (const [order, expected] of references) {
    assertClose(besselJ(order, 5), expected, 2e-14, `J${order}(5)`);
  }
});

test("asymptotic branch matches high precision references at x 20", () => {
  const references = [
    0.16702466434058315,
    0.06683312417585005,
    -0.16034135192299815,
    -0.09890139456044968,
    0.13067093355486325,
    0.15116976798239498
  ];
  for (let order = 0; order < references.length; order += 1) {
    assertClose(besselJ(order, 20), references[order], 2e-14, `J${order}(20)`);
  }
});

test("series and Hankel asymptotic branches agree at the cross over", () => {
  for (let order = 0; order <= 5; order += 1) {
    const difference = Math.abs(besselJSeries(order, 14) - besselJAsymptotic(order, 14));
    assert.ok(difference < 6e-12, `order ${order} branch difference ${difference}`);
  }
});

test("the evaluator switches to the asymptotic branch at the documented threshold", () => {
  assert.equal(BESSEL_NUMERICS.seriesThreshold, 13);
});

test("zero table has six angular orders", () => {
  assert.equal(BESSEL_ZERO_TABLE.length, 6);
});

test("zero table has four ordinals per angular order", () => {
  for (const row of BESSEL_ZERO_TABLE) {
    assert.equal(row.length, 4);
  }
});

test("zero table rows are strictly increasing", () => {
  for (const row of BESSEL_ZERO_TABLE) {
    for (let index = 1; index < row.length; index += 1) {
      assert.ok(row[index] > row[index - 1], `row is not increasing: ${row}`);
    }
  }
});

test("mode list contains twenty four tabulated modes", () => {
  assert.equal(listTabulatedModes().length, 24);
});

for (let order = 0; order <= 5; order += 1) {
  for (let ordinal = 1; ordinal <= 4; ordinal += 1) {
    test(`tabulated zero residual is small for m ${order}, n ${ordinal}`, () => {
      const alpha = besselZero(order, ordinal);
      const residual = Math.abs(besselJ(order, alpha));
      assert.ok(residual < 2e-12, `residual ${residual}`);
    });
  }
}

test("recurrence identity holds for order 2", () => {
  const x = 6.5;
  const residual = besselJ(1, x) + besselJ(3, x) - (4 / x) * besselJ(2, x);
  assert.ok(Math.abs(residual) < 5e-13, `residual ${residual}`);
});

test("recurrence identity holds for order 5", () => {
  const x = 9.25;
  const residual = besselJ(4, x) + besselJ(6, x) - (10 / x) * besselJ(5, x);
  assert.ok(Math.abs(residual) < 5e-12, `residual ${residual}`);
});

test("derivative identity matches the two sided recurrence", () => {
  const x = 7.75;
  const expected = 0.5 * (besselJ(2, x) - besselJ(4, x));
  assertClose(besselJDerivative(3, x), expected, 1e-15, "derivative recurrence");
});

test("order zero derivative is minus J1", () => {
  const x = 4.125;
  assertClose(besselJDerivative(0, x), -besselJ(1, x), 1e-15, "J0 derivative");
});

test("derivative agrees with a centered finite difference", () => {
  const x = 5.25;
  const h = 1e-5;
  const estimate = (besselJ(2, x + h) - besselJ(2, x - h)) / (2 * h);
  assertClose(besselJDerivative(2, x), estimate, 2e-8, "finite difference derivative");
});

test("root finder recovers the first J0 zero", () => {
  assertClose(findBesselZero(0, 1), besselZero(0, 1), 2e-11, "J0 first zero");
});

test("root finder recovers the fourth J3 zero", () => {
  assertClose(findBesselZero(3, 4), besselZero(3, 4), 2e-11, "J3 fourth zero");
});

test("root finder recovers the second J5 zero", () => {
  assertClose(findBesselZero(5, 2), besselZero(5, 2), 2e-11, "J5 second zero");
});

test("besselZero rejects an untabulated angular order", () => {
  assert.throws(() => besselZero(6, 1), RangeError);
});

test("besselZero rejects an untabulated ordinal", () => {
  assert.throws(() => besselZero(0, 5), RangeError);
});

test("besselJ rejects noninteger orders", () => {
  assert.throws(() => besselJ(0.5, 2), TypeError);
});

test("besselJ rejects nonfinite arguments", () => {
  assert.throws(() => besselJ(0, Number.NaN), TypeError);
  assert.throws(() => besselJ(0, Infinity), TypeError);
});

test("asymptotic helper rejects arguments that are too small", () => {
  assert.throws(() => besselJAsymptotic(0, 7.5), RangeError);
});

test("recurrence bridge keeps high order midrange values accurate", () => {
  assertClose(besselJ(7, 13), -0.2405709495861605, 2e-12, "J7 at 13");
  assertClose(besselJ(7, 15), 0.03446365541895916, 2e-12, "J7 at 15");
  assertClose(besselJ(8, 20), -0.07386892884075025, 2e-12, "J8 at 20");
});

test("recurrence bridge avoids power series cancellation at x 50", () => {
  assertClose(besselJ(8, 50), 0.10405856317363926, 2e-12, "J8 at 50");
  assertClose(besselJ(10, 50), -0.11384784914946938, 2e-12, "J10 at 50");
});

test("root finder rejects invalid input", () => {
  assert.throws(() => findBesselZero(-1, 1), RangeError);
  assert.throws(() => findBesselZero(0, 0), RangeError);
});
