import { spatialModeValue } from "./eigenmodes.js";
import { besselZero } from "./bessel.js";

export const DEFAULT_STL_OPTIONS = Object.freeze({
  radius: 30,
  baseHeight: 6,
  amplitude: 3.5,
  radialSegments: 40,
  angularSegments: 96
});

function requireFinitePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number`);
  }
}

function requireSegmentCount(value, name, minimum, maximum) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${name} must be an integer from ${minimum} through ${maximum}`);
  }
}

export function normalizeStlOptions(options = {}) {
  const merged = { ...DEFAULT_STL_OPTIONS, ...options };
  requireFinitePositive(merged.radius, "radius");
  requireFinitePositive(merged.baseHeight, "baseHeight");
  requireFinitePositive(merged.amplitude, "amplitude");
  requireSegmentCount(merged.radialSegments, "radialSegments", 2, 256);
  requireSegmentCount(merged.angularSegments, "angularSegments", 8, 512);
  if (merged.amplitude >= merged.baseHeight) {
    throw new RangeError("amplitude must be smaller than baseHeight so the relief remains above the build plate");
  }
  return Object.freeze(merged);
}

export function expectedReliefTriangleCount(radialSegments, angularSegments) {
  requireSegmentCount(radialSegments, "radialSegments", 2, 256);
  requireSegmentCount(angularSegments, "angularSegments", 8, 512);
  return 2 * angularSegments * (radialSegments + 1);
}

export function createReliefMesh(order, ordinal, options = {}) {
  const settings = normalizeStlOptions(options);
  const alpha = besselZero(order, ordinal);
  const positions = [];
  const triangles = [];
  const angularCount = settings.angularSegments;
  const radialCount = settings.radialSegments;

  const heightAt = (radiusFraction, theta) => {
    if (radiusFraction >= 1) {
      return settings.baseHeight;
    }
    const displacement = spatialModeValue(order, ordinal, radiusFraction, theta, true);
    return settings.baseHeight + settings.amplitude * displacement;
  };

  const pushVertex = (x, y, z) => {
    positions.push([x, y, z]);
    return positions.length - 1;
  };

  const topCenter = pushVertex(0, 0, heightAt(0, 0));
  const topIndex = (ring, spoke) => 1 + (ring - 1) * angularCount + ((spoke % angularCount) + angularCount) % angularCount;

  for (let ring = 1; ring <= radialCount; ring += 1) {
    const radiusFraction = ring / radialCount;
    const ringRadius = settings.radius * radiusFraction;
    for (let spoke = 0; spoke < angularCount; spoke += 1) {
      const theta = 2 * Math.PI * spoke / angularCount;
      pushVertex(
        ringRadius * Math.cos(theta),
        ringRadius * Math.sin(theta),
        heightAt(radiusFraction, theta)
      );
    }
  }

  const bottomCenter = pushVertex(0, 0, 0);
  const bottomIndex = (spoke) => bottomCenter + 1 + ((spoke % angularCount) + angularCount) % angularCount;

  for (let spoke = 0; spoke < angularCount; spoke += 1) {
    const theta = 2 * Math.PI * spoke / angularCount;
    pushVertex(settings.radius * Math.cos(theta), settings.radius * Math.sin(theta), 0);
  }

  const topCenterFanStart = triangles.length;
  for (let spoke = 0; spoke < angularCount; spoke += 1) {
    const next = (spoke + 1) % angularCount;
    triangles.push([topCenter, topIndex(1, spoke), topIndex(1, next)]);
  }

  for (let ring = 1; ring < radialCount; ring += 1) {
    for (let spoke = 0; spoke < angularCount; spoke += 1) {
      const next = (spoke + 1) % angularCount;
      const innerCurrent = topIndex(ring, spoke);
      const innerNext = topIndex(ring, next);
      const outerCurrent = topIndex(ring + 1, spoke);
      const outerNext = topIndex(ring + 1, next);
      triangles.push([innerCurrent, outerCurrent, outerNext]);
      triangles.push([innerCurrent, outerNext, innerNext]);
    }
  }
  const topTriangleCount = triangles.length - topCenterFanStart;

  const bottomFanStart = triangles.length;
  for (let spoke = 0; spoke < angularCount; spoke += 1) {
    const next = (spoke + 1) % angularCount;
    triangles.push([bottomCenter, bottomIndex(next), bottomIndex(spoke)]);
  }
  const bottomTriangleCount = triangles.length - bottomFanStart;

  const sideStart = triangles.length;
  for (let spoke = 0; spoke < angularCount; spoke += 1) {
    const next = (spoke + 1) % angularCount;
    const topCurrent = topIndex(radialCount, spoke);
    const topNext = topIndex(radialCount, next);
    const bottomCurrent = bottomIndex(spoke);
    const bottomNext = bottomIndex(next);
    triangles.push([topCurrent, bottomCurrent, bottomNext]);
    triangles.push([topCurrent, bottomNext, topNext]);
  }
  const sideTriangleCount = triangles.length - sideStart;

  return {
    positions,
    triangles,
    meta: {
      order,
      ordinal,
      alpha,
      radius: settings.radius,
      baseHeight: settings.baseHeight,
      amplitude: settings.amplitude,
      radialSegments: radialCount,
      angularSegments: angularCount,
      vertexCount: positions.length,
      triangleCount: triangles.length,
      expectedTriangleCount: expectedReliefTriangleCount(radialCount, angularCount),
      topCenterFanStart,
      topTriangleCount,
      bottomFanStart,
      bottomTriangleCount,
      sideStart,
      sideTriangleCount
    }
  };
}

function vectorSubtract(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function vectorCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]
  ];
}

function vectorLength(a) {
  return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
}

export function facetNormal(mesh, triangleIndex) {
  const triangle = mesh.triangles[triangleIndex];
  const a = mesh.positions[triangle[0]];
  const b = mesh.positions[triangle[1]];
  const c = mesh.positions[triangle[2]];
  const ab = vectorSubtract(b, a);
  const ac = vectorSubtract(c, a);
  const normal = vectorCross(ab, ac);
  const length = vectorLength(normal);
  if (length === 0) {
    return [0, 0, 0];
  }
  return [normal[0] / length, normal[1] / length, normal[2] / length];
}

export function meshBounds(mesh) {
  const minimum = [Infinity, Infinity, Infinity];
  const maximum = [-Infinity, -Infinity, -Infinity];
  for (const position of mesh.positions) {
    for (let axis = 0; axis < 3; axis += 1) {
      minimum[axis] = Math.min(minimum[axis], position[axis]);
      maximum[axis] = Math.max(maximum[axis], position[axis]);
    }
  }
  return { minimum, maximum };
}

function edgeKey(a, b) {
  return `${a}:${b}`;
}

function undirectedEdgeKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function validateManifold(mesh) {
  const errors = [];
  const directedEdges = new Map();
  const undirectedEdges = new Map();
  const vertexKeys = new Map();
  let degenerateTriangles = 0;
  let invalidTriangles = 0;
  let nonFiniteVertices = 0;

  for (const position of mesh.positions) {
    if (!position.every(Number.isFinite)) {
      nonFiniteVertices += 1;
    }
    const key = position.map((value) => value.toPrecision(15)).join(",");
    vertexKeys.set(key, (vertexKeys.get(key) || 0) + 1);
  }

  mesh.triangles.forEach((triangle, triangleIndex) => {
    if (!Array.isArray(triangle) || triangle.length !== 3) {
      invalidTriangles += 1;
      return;
    }
    const [a, b, c] = triangle;
    const indicesValid = [a, b, c].every((index) => Number.isInteger(index) && index >= 0 && index < mesh.positions.length);
    if (!indicesValid || a === b || b === c || c === a) {
      invalidTriangles += 1;
      return;
    }

    const normal = facetNormal(mesh, triangleIndex);
    if (vectorLength(normal) === 0) {
      degenerateTriangles += 1;
    }

    for (const [start, end] of [[a, b], [b, c], [c, a]]) {
      const directedKey = edgeKey(start, end);
      const undirectedKey = undirectedEdgeKey(start, end);
      directedEdges.set(directedKey, (directedEdges.get(directedKey) || 0) + 1);
      undirectedEdges.set(undirectedKey, (undirectedEdges.get(undirectedKey) || 0) + 1);
    }
  });

  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const count of undirectedEdges.values()) {
    if (count === 1) {
      boundaryEdges += 1;
    } else if (count !== 2) {
      nonManifoldEdges += 1;
    }
  }

  let duplicateDirectedEdges = 0;
  let missingOppositeEdges = 0;
  for (const [key, count] of directedEdges.entries()) {
    if (count !== 1) {
      duplicateDirectedEdges += 1;
    }
    const [start, end] = key.split(":").map(Number);
    if ((directedEdges.get(edgeKey(end, start)) || 0) !== 1) {
      missingOppositeEdges += 1;
    }
  }

  const duplicateVertices = [...vertexKeys.values()].filter((count) => count > 1).length;

  if (mesh.triangles.length !== mesh.meta?.triangleCount) {
    errors.push("triangle count metadata does not match triangle array");
  }
  if (mesh.positions.length !== mesh.meta?.vertexCount) {
    errors.push("vertex count metadata does not match position array");
  }
  if (invalidTriangles > 0) {
    errors.push("one or more triangles have invalid or repeated indices");
  }
  if (nonFiniteVertices > 0) {
    errors.push("one or more vertices are not finite");
  }
  if (degenerateTriangles > 0) {
    errors.push("one or more triangles are degenerate");
  }
  if (boundaryEdges > 0) {
    errors.push("mesh has boundary edges");
  }
  if (nonManifoldEdges > 0) {
    errors.push("mesh has non-manifold edges");
  }
  if (duplicateDirectedEdges > 0 || missingOppositeEdges > 0) {
    errors.push("mesh edge orientations are inconsistent");
  }
  if (duplicateVertices > 0) {
    errors.push("mesh has duplicate vertex positions");
  }

  return {
    closed: errors.length === 0,
    watertight: errors.length === 0,
    errors,
    triangleCount: mesh.triangles.length,
    vertexCount: mesh.positions.length,
    edgeCount: undirectedEdges.size,
    boundaryEdges,
    nonManifoldEdges,
    duplicateDirectedEdges,
    missingOppositeEdges,
    degenerateTriangles,
    invalidTriangles,
    duplicateVertices,
    nonFiniteVertices
  };
}

function asciiSafeName(name) {
  const cleaned = String(name).replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 64);
  return cleaned.length > 0 ? cleaned : "besselbloom";
}

function formatStlNumber(value) {
  if (!Number.isFinite(value)) {
    throw new TypeError("STL numbers must be finite");
  }
  const normalized = Object.is(value, -0) ? 0 : value;
  return String(Number(normalized.toPrecision(7)));
}

export function meshToAsciiStl(mesh, solidName = "besselbloom") {
  const name = asciiSafeName(solidName);
  const lines = [`solid ${name}`];

  for (let triangleIndex = 0; triangleIndex < mesh.triangles.length; triangleIndex += 1) {
    const normal = facetNormal(mesh, triangleIndex);
    lines.push(`  facet normal ${formatStlNumber(normal[0])} ${formatStlNumber(normal[1])} ${formatStlNumber(normal[2])}`);
    lines.push("    outer loop");
    for (const vertexIndex of mesh.triangles[triangleIndex]) {
      const vertex = mesh.positions[vertexIndex];
      lines.push(`      vertex ${formatStlNumber(vertex[0])} ${formatStlNumber(vertex[1])} ${formatStlNumber(vertex[2])}`);
    }
    lines.push("    endloop");
    lines.push("  endfacet");
  }

  lines.push(`endsolid ${name}`);
  return `${lines.join("\n")}\n`;
}

function writeAsciiHeader(view, text) {
  const limited = asciiSafeName(text).slice(0, 79);
  for (let index = 0; index < 80; index += 1) {
    view.setUint8(index, index < limited.length ? limited.charCodeAt(index) : 0);
  }
}

export function meshToBinaryStl(mesh, solidName = "besselbloom") {
  const triangleCount = mesh.triangles.length;
  const byteLength = 84 + triangleCount * 50;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);
  writeAsciiHeader(view, `BesselBloom_${solidName}_triangles_${triangleCount}`);
  view.setUint32(80, triangleCount, true);

  let offset = 84;
  for (let triangleIndex = 0; triangleIndex < triangleCount; triangleIndex += 1) {
    const normal = facetNormal(mesh, triangleIndex);
    view.setFloat32(offset, normal[0], true);
    view.setFloat32(offset + 4, normal[1], true);
    view.setFloat32(offset + 8, normal[2], true);
    offset += 12;

    for (const vertexIndex of mesh.triangles[triangleIndex]) {
      const vertex = mesh.positions[vertexIndex];
      view.setFloat32(offset, vertex[0], true);
      view.setFloat32(offset + 4, vertex[1], true);
      view.setFloat32(offset + 8, vertex[2], true);
      offset += 12;
    }

    view.setUint16(offset, 0, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export function parseBinaryStlTriangleCount(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 84) {
    throw new TypeError("A binary STL byte array of at least 84 bytes is required");
  }
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(80, true);
}
