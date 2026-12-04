import { besselJ, besselZero } from "./bessel.js";

const peakCache = new Map();

export function validateMode(order, ordinal) {
  if (!Number.isInteger(order) || order < 0 || order > 5) {
    throw new RangeError("Angular order m must be an integer from 0 through 5");
  }
  if (!Number.isInteger(ordinal) || ordinal < 1 || ordinal > 4) {
    throw new RangeError("Radial ordinal n must be an integer from 1 through 4");
  }
}

export function radialEigenfunction(order, ordinal, radius) {
  validateMode(order, ordinal);
  if (!Number.isFinite(radius)) {
    throw new TypeError("Radius must be finite");
  }
  const clampedRadius = Math.min(1, Math.max(0, radius));
  return besselJ(order, besselZero(order, ordinal) * clampedRadius);
}

function scanRadialPeak(order, ordinal) {
  const alpha = besselZero(order, ordinal);
  const sampleCount = 512;
  let bestIndex = 0;
  let bestValue = -Infinity;

  for (let index = 0; index <= sampleCount; index += 1) {
    const radius = index / sampleCount;
    const magnitude = Math.abs(besselJ(order, alpha * radius));
    if (magnitude > bestValue) {
      bestValue = magnitude;
      bestIndex = index;
    }
  }

  if (bestIndex === 0 || bestIndex === sampleCount) {
    return bestValue;
  }

  const radialValue = (radius) => Math.abs(besselJ(order, alpha * radius));
  let lower = (bestIndex - 1) / sampleCount;
  let upper = (bestIndex + 1) / sampleCount;
  const inverseGolden = (Math.sqrt(5) - 1) / 2;
  let c = upper - inverseGolden * (upper - lower);
  let d = lower + inverseGolden * (upper - lower);
  let fc = radialValue(c);
  let fd = radialValue(d);

  for (let iteration = 0; iteration < 90; iteration += 1) {
    if (fc < fd) {
      lower = c;
      c = d;
      fc = fd;
      d = lower + inverseGolden * (upper - lower);
      fd = radialValue(d);
    } else {
      upper = d;
      d = c;
      fd = fc;
      c = upper - inverseGolden * (upper - lower);
      fc = radialValue(c);
    }
  }

  return radialValue(0.5 * (lower + upper));
}

export function modePeak(order, ordinal) {
  validateMode(order, ordinal);
  const key = `${order}:${ordinal}`;
  if (!peakCache.has(key)) {
    peakCache.set(key, scanRadialPeak(order, ordinal));
  }
  return peakCache.get(key);
}

export function spatialModeValue(order, ordinal, radius, theta, normalize = true) {
  validateMode(order, ordinal);
  if (!Number.isFinite(theta)) {
    throw new TypeError("Theta must be finite");
  }
  const radial = radialEigenfunction(order, ordinal, radius);
  const angular = order === 0 ? 1 : Math.cos(order * theta);
  const raw = radial * angular;
  return normalize ? raw / modePeak(order, ordinal) : raw;
}

export function membraneDisplacement(order, ordinal, radius, theta, phase = 0, normalize = true) {
  if (!Number.isFinite(phase)) {
    throw new TypeError("Phase must be finite");
  }
  return spatialModeValue(order, ordinal, radius, theta, normalize) * Math.cos(phase);
}

export function nodalCircles(order, ordinal) {
  validateMode(order, ordinal);
  const boundaryZero = besselZero(order, ordinal);
  const circles = [];
  for (let innerOrdinal = 1; innerOrdinal < ordinal; innerOrdinal += 1) {
    circles.push(besselZero(order, innerOrdinal) / boundaryZero);
  }
  return Object.freeze(circles);
}

export function nodalDiameterAngles(order, ordinal) {
  validateMode(order, ordinal);
  if (order === 0) {
    return Object.freeze([]);
  }
  const angles = [];
  for (let index = 0; index < order; index += 1) {
    angles.push((Math.PI / 2 + index * Math.PI) / order);
  }
  return Object.freeze(angles);
}

export function eigenfrequencyUnits(order, ordinal) {
  validateMode(order, ordinal);
  return besselZero(order, ordinal) / (2 * Math.PI);
}

export function describeMode(order, ordinal) {
  validateMode(order, ordinal);
  const alpha = besselZero(order, ordinal);
  const circles = nodalCircles(order, ordinal);
  const diameters = nodalDiameterAngles(order, ordinal).length;
  return {
    order,
    ordinal,
    alpha,
    frequencyUnits: eigenfrequencyUnits(order, ordinal),
    interiorNodalCircles: circles.length,
    nodalCircleRadii: [...circles],
    nodalDiameters: diameters,
    peak: modePeak(order, ordinal)
  };
}
