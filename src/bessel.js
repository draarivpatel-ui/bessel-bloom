const SQRT_TWO_OVER_PI = Math.sqrt(2 / Math.PI);
const ASYMPTOTIC_THRESHOLD = 13;
const SERIES_EPSILON = 2e-17;
const MAX_SERIES_TERMS = 240;
const MAX_ASYMPTOTIC_COEFFICIENTS = 96;

function assertIntegerOrder(order) {
  if (!Number.isInteger(order)) {
    throw new TypeError("Bessel order must be an integer");
  }
}

function assertFiniteArgument(x) {
  if (!Number.isFinite(x)) {
    throw new TypeError("Bessel argument must be finite");
  }
}

function factorialSmall(n) {
  let result = 1;
  for (let i = 2; i <= n; i += 1) {
    result *= i;
  }
  return result;
}

export function besselJSeries(order, x) {
  assertIntegerOrder(order);
  assertFiniteArgument(x);

  if (order < 0) {
    const reflected = besselJSeries(-order, x);
    return ((-order) % 2 === 0 ? 1 : -1) * reflected;
  }
  if (x < 0) {
    const reflected = besselJSeries(order, -x);
    return (order % 2 === 0 ? 1 : -1) * reflected;
  }
  if (x === 0) {
    return order === 0 ? 1 : 0;
  }

  const halfX = x / 2;
  const halfXSquared = halfX * halfX;
  let term = Math.pow(halfX, order) / factorialSmall(order);
  let sum = term;
  let compensatedError = 0;

  for (let k = 1; k < MAX_SERIES_TERMS; k += 1) {
    term *= -halfXSquared / (k * (k + order));

    const adjusted = term - compensatedError;
    const nextSum = sum + adjusted;
    compensatedError = (nextSum - sum) - adjusted;
    sum = nextSum;

    if (Math.abs(term) <= SERIES_EPSILON * Math.max(1, Math.abs(sum))) {
      return sum;
    }
  }

  throw new RangeError("Bessel power series did not converge");
}

function hankelCoefficientTable(order, count) {
  const coefficients = new Array(count + 1);
  coefficients[0] = 1;
  const fourNuSquared = 4 * order * order;

  for (let k = 1; k <= count; k += 1) {
    const oddFactor = 2 * k - 1;
    coefficients[k] = coefficients[k - 1] * (fourNuSquared - oddFactor * oddFactor) / (8 * k);
  }

  return coefficients;
}

function asymptoticParitySum(coefficients, x, parity) {
  let sum = 0;
  let smallestMagnitude = Infinity;
  let power = parity === 0 ? 1 : x;

  for (let k = 0; k < MAX_ASYMPTOTIC_COEFFICIENTS / 2; k += 1) {
    const coefficientIndex = 2 * k + parity;
    if (coefficientIndex >= coefficients.length) {
      break;
    }

    const magnitude = Math.abs(coefficients[coefficientIndex] / power);
    if (!Number.isFinite(magnitude) || (k > 0 && magnitude > smallestMagnitude)) {
      break;
    }

    const signedTerm = (k % 2 === 0 ? 1 : -1) * coefficients[coefficientIndex] / power;
    sum += signedTerm;
    smallestMagnitude = Math.min(smallestMagnitude, magnitude);

    if (magnitude < 1e-17) {
      break;
    }
    power *= x * x;
  }

  return sum;
}

export function besselJAsymptotic(order, x) {
  assertIntegerOrder(order);
  assertFiniteArgument(x);

  if (order < 0) {
    const reflected = besselJAsymptotic(-order, x);
    return ((-order) % 2 === 0 ? 1 : -1) * reflected;
  }
  if (x < 0) {
    const reflected = besselJAsymptotic(order, -x);
    return (order % 2 === 0 ? 1 : -1) * reflected;
  }
  if (x < 8) {
    throw new RangeError("The Hankel asymptotic expansion is intended for x >= 8");
  }

  const coefficients = hankelCoefficientTable(order, MAX_ASYMPTOTIC_COEFFICIENTS);
  const omega = x - order * Math.PI / 2 - Math.PI / 4;
  const evenSum = asymptoticParitySum(coefficients, x, 0);
  const oddSum = asymptoticParitySum(coefficients, x, 1);
  const amplitude = SQRT_TWO_OVER_PI / Math.sqrt(x);

  return amplitude * (Math.cos(omega) * evenSum - Math.sin(omega) * oddSum);
}

export function besselJMiller(order, x) {
  assertIntegerOrder(order);
  assertFiniteArgument(x);
  if (order < 0 || x <= 0) {
    throw new RangeError("Miller recurrence expects a nonnegative order and positive argument");
  }

  const highest = Math.ceil(Math.max(order, x) + Math.sqrt(72 * Math.max(x, 1)) + 30);
  if (highest > 20000) {
    throw new RangeError("combined order and argument are too large for the recurrence evaluator");
  }
  const values = new Array(highest + 2).fill(0);
  values[highest] = 1;
  for (let k = highest; k >= 1; k -= 1) {
    values[k - 1] = (2 * k / x) * values[k] - values[k + 1];
  }

  let normalizer = values[0];
  for (let k = 2; k <= highest; k += 2) {
    normalizer += 2 * values[k];
  }
  return values[order] / normalizer;
}

export function besselJ(order, x) {
  assertIntegerOrder(order);
  assertFiniteArgument(x);

  if (order < 0) {
    const reflected = besselJ(-order, x);
    return ((-order) % 2 === 0 ? 1 : -1) * reflected;
  }
  if (x < 0) {
    const reflected = besselJ(order, -x);
    return (order % 2 === 0 ? 1 : -1) * reflected;
  }

  if (x < ASYMPTOTIC_THRESHOLD) {
    return besselJSeries(order, x);
  }
  if (x <= Math.max(100, 4 * order + 40)) {
    return besselJMiller(order, x);
  }
  return besselJAsymptotic(order, x);
}

export function besselJDerivative(order, x) {
  assertIntegerOrder(order);
  assertFiniteArgument(x);
  if (order === 0) {
    return -besselJ(1, x);
  }
  return 0.5 * (besselJ(order - 1, x) - besselJ(order + 1, x));
}

const zeroRows = [
  [2.4048255576957728, 5.5200781102863106, 8.6537279129110122, 11.7915344390142816],
  [3.8317059702075123, 7.0155866698156188, 10.1734681350627221, 13.3236919363142230],
  [5.1356223018406826, 8.4172441403998649, 11.6198411721490594, 14.7959517823512607],
  [6.3801618959239835, 9.7610231299816697, 13.0152007216984344, 16.2234661603187681],
  [7.5883424345038044, 11.0647094885011849, 14.3725366716175897, 17.6159660498048330],
  [8.7714838159599540, 12.3386041974669440, 15.7001740797116710, 18.9801338751799211]
];

export const BESSEL_ZERO_TABLE = Object.freeze(zeroRows.map((row) => Object.freeze([...row])));

export function besselZero(order, ordinal) {
  assertIntegerOrder(order);
  assertIntegerOrder(ordinal);
  if (order < 0 || order >= BESSEL_ZERO_TABLE.length) {
    throw new RangeError("Only angular orders 0 through 5 are tabulated");
  }
  if (ordinal < 1 || ordinal > BESSEL_ZERO_TABLE[order].length) {
    throw new RangeError("Only radial ordinals 1 through 4 are tabulated");
  }
  return BESSEL_ZERO_TABLE[order][ordinal - 1];
}

export function listTabulatedModes() {
  const modes = [];
  for (let order = 0; order < BESSEL_ZERO_TABLE.length; order += 1) {
    for (let ordinal = 1; ordinal <= BESSEL_ZERO_TABLE[order].length; ordinal += 1) {
      modes.push({ order, ordinal, alpha: BESSEL_ZERO_TABLE[order][ordinal - 1] });
    }
  }
  return modes;
}

export function findBesselZero(order, ordinal) {
  assertIntegerOrder(order);
  assertIntegerOrder(ordinal);
  if (order < 0) {
    throw new RangeError("Root finding requires a nonnegative order");
  }
  if (ordinal < 1) {
    throw new RangeError("Root ordinal is one based and must be positive");
  }

  const step = Math.PI / 128;
  const upperBound = (ordinal + order / 2 + 1) * Math.PI + 4;
  let previousX = 1e-8;
  let previousY = besselJ(order, previousX);
  let seenRoots = 0;

  for (let x = previousX + step; x <= upperBound; x += step) {
    const y = besselJ(order, x);
    const crossed = previousY === 0 || y === 0 || Math.sign(previousY) !== Math.sign(y);

    if (crossed) {
      seenRoots += 1;
      if (seenRoots === ordinal) {
        if (y === 0) {
          return x;
        }
        if (previousY === 0) {
          return previousX;
        }
        let low = previousX;
        let high = x;
        let lowValue = previousY;

        for (let iteration = 0; iteration < 90; iteration += 1) {
          const middle = 0.5 * (low + high);
          const middleValue = besselJ(order, middle);
          if (middleValue === 0 || Math.abs(high - low) <= 2 * Number.EPSILON * Math.max(1, middle)) {
            return middle;
          }
          if (Math.sign(middleValue) === Math.sign(lowValue)) {
            low = middle;
            lowValue = middleValue;
          } else {
            high = middle;
          }
        }
        return 0.5 * (low + high);
      }
    }

    previousX = x;
    previousY = y;
  }

  throw new RangeError("Unable to bracket the requested Bessel zero");
}

export const BESSEL_NUMERICS = Object.freeze({
  seriesThreshold: ASYMPTOTIC_THRESHOLD,
  seriesEpsilon: SERIES_EPSILON,
  maxSeriesTerms: MAX_SERIES_TERMS
});
