import test from "node:test";
import assert from "node:assert/strict";
import { listTabulatedModes } from "../src/bessel.js";
import {
  DEFAULT_STL_OPTIONS,
  createReliefMesh,
  expectedReliefTriangleCount,
  facetNormal,
  meshBounds,
  meshToAsciiStl,
  meshToBinaryStl,
  normalizeStlOptions,
  parseBinaryStlTriangleCount,
  validateManifold
} from "../src/stl.js";

function smallOptions() {
  return {
    radius: 30,
    baseHeight: 6,
    amplitude: 3,
    radialSegments: 10,
    angularSegments: 24
  };
}

function smallMesh(order = 2, ordinal = 2) {
  return createReliefMesh(order, ordinal, smallOptions());
}

function assertClose(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, received ${actual}, error ${Math.abs(actual - expected)}`
  );
}

test("default STL options are frozen", () => {
  assert.equal(Object.isFrozen(DEFAULT_STL_OPTIONS), true);
  assert.equal(DEFAULT_STL_OPTIONS.radius, 30);
  assert.equal(DEFAULT_STL_OPTIONS.baseHeight, 6);
});

test("normalizeStlOptions merges partial options", () => {
  const options = normalizeStlOptions({ radialSegments: 10, angularSegments: 24 });
  assert.equal(options.radialSegments, 10);
  assert.equal(options.angularSegments, 24);
  assert.equal(options.radius, DEFAULT_STL_OPTIONS.radius);
});

test("normalizeStlOptions rejects amplitude that reaches the base", () => {
  assert.throws(() => normalizeStlOptions({ amplitude: 6, baseHeight: 6 }), RangeError);
});

test("normalizeStlOptions rejects invalid mesh resolution", () => {
  assert.throws(() => normalizeStlOptions({ radialSegments: 1 }), RangeError);
  assert.throws(() => normalizeStlOptions({ angularSegments: 7 }), RangeError);
  assert.throws(() => normalizeStlOptions({ angularSegments: 24.5 }), RangeError);
});

test("triangle count formula matches documented standard mesh", () => {
  assert.equal(expectedReliefTriangleCount(40, 96), 7872);
});

test("small mesh has exact expected triangle count", () => {
  const mesh = smallMesh();
  assert.equal(mesh.triangles.length, 528);
  assert.equal(mesh.meta.triangleCount, 528);
  assert.equal(mesh.meta.expectedTriangleCount, 528);
});

test("small mesh has exact expected vertex count", () => {
  const mesh = smallMesh();
  assert.equal(mesh.positions.length, 266);
  assert.equal(mesh.meta.vertexCount, 266);
});

test("all small mesh coordinates are finite", () => {
  const mesh = smallMesh();
  assert.ok(mesh.positions.every((position) => position.every(Number.isFinite)));
});

test("small mesh is a closed oriented manifold", () => {
  const validation = validateManifold(smallMesh());
  assert.equal(validation.closed, true, validation.errors.join("; "));
  assert.equal(validation.watertight, true);
  assert.deepEqual(validation.errors, []);
});

test("closed mesh has no boundary edges", () => {
  const validation = validateManifold(smallMesh());
  assert.equal(validation.boundaryEdges, 0);
});

test("closed mesh has no non-manifold edges", () => {
  const validation = validateManifold(smallMesh());
  assert.equal(validation.nonManifoldEdges, 0);
});

test("closed mesh has no degenerate triangles", () => {
  const validation = validateManifold(smallMesh());
  assert.equal(validation.degenerateTriangles, 0);
});

test("closed mesh has no duplicate vertex positions", () => {
  const validation = validateManifold(smallMesh());
  assert.equal(validation.duplicateVertices, 0);
});

test("closed mesh edge orientations are consistent", () => {
  const validation = validateManifold(smallMesh());
  assert.equal(validation.duplicateDirectedEdges, 0);
  assert.equal(validation.missingOppositeEdges, 0);
});

test("closed genus zero mesh satisfies the Euler relation", () => {
  const mesh = smallMesh();
  const validation = validateManifold(mesh);
  assert.equal(mesh.positions.length - validation.edgeCount + mesh.triangles.length, 2);
});

test("all tabulated modes generate closed small meshes", () => {
  for (const mode of listTabulatedModes()) {
    const mesh = createReliefMesh(mode.order, mode.ordinal, {
      ...smallOptions(),
      radialSegments: 6,
      angularSegments: 16
    });
    const validation = validateManifold(mesh);
    assert.equal(validation.closed, true, `m ${mode.order}, n ${mode.ordinal}: ${validation.errors.join("; ")}`);
  }
});

test("mesh bounds use the requested cylindrical radius", () => {
  const mesh = smallMesh();
  const bounds = meshBounds(mesh);
  assertClose(bounds.maximum[0], 30, 1e-10, "maximum x");
  assertClose(bounds.minimum[0], -30, 1e-10, "minimum x");
  assertClose(bounds.maximum[1], 30, 1e-10, "maximum y");
  assertClose(bounds.minimum[1], -30, 1e-10, "minimum y");
  assert.equal(bounds.minimum[2], 0);
});

test("mesh remains inside the designed z envelope", () => {
  const mesh = smallMesh();
  const zValues = mesh.positions.map((position) => position[2]);
  assert.equal(Math.min(...zValues), 0);
  assert.ok(Math.max(...zValues) <= mesh.meta.baseHeight + mesh.meta.amplitude + 1e-9);
});

test("top rim vertices are flat at base height", () => {
  const mesh = smallMesh();
  const rim = mesh.positions.filter((position) => Math.abs(Math.hypot(position[0], position[1]) - mesh.meta.radius) < 1e-8 && position[2] > 0);
  assert.equal(rim.length, mesh.meta.angularSegments);
  assert.ok(rim.every((position) => position[2] === mesh.meta.baseHeight));
});

test("axisymmetric center reaches the positive relief peak", () => {
  const mesh = smallMesh(0, 1);
  assertClose(mesh.positions[0][2], 9, 1e-12, "center height");
});

test("nonaxisymmetric center lies at base height", () => {
  const mesh = smallMesh(1, 1);
  assertClose(mesh.positions[0][2], 6, 1e-12, "center height");
});

test("different eigenmodes produce different relief geometry", () => {
  const first = smallMesh(0, 1);
  const second = smallMesh(2, 1);
  assert.notDeepEqual(first.positions, second.positions);
});

test("mesh generation is deterministic", () => {
  const first = smallMesh(3, 2);
  const second = smallMesh(3, 2);
  assert.deepEqual(first.positions, second.positions);
  assert.deepEqual(first.triangles, second.triangles);
});

test("all facet normals are unit length", () => {
  const mesh = smallMesh();
  for (let index = 0; index < mesh.triangles.length; index += 1) {
    const normal = facetNormal(mesh, index);
    const length = Math.hypot(normal[0], normal[1], normal[2]);
    assertClose(length, 1, 1e-12, `normal ${index} length`);
  }
});

test("top fan normal points upward", () => {
  const mesh = smallMesh(0, 1);
  const normal = facetNormal(mesh, 0);
  assert.ok(normal[2] > 0, `upward z component ${normal[2]}`);
});

test("bottom fan normal points downward", () => {
  const mesh = smallMesh(0, 1);
  const normal = facetNormal(mesh, mesh.meta.bottomFanStart);
  assert.ok(normal[2] < 0, `downward z component ${normal[2]}`);
});

test("side normal has an outward horizontal component", () => {
  const mesh = smallMesh(0, 1);
  const normal = facetNormal(mesh, mesh.meta.sideStart);
  assert.ok(normal[0] > 0, `outward x component ${normal[0]}`);
  assert.ok(Math.abs(normal[2]) < 1e-12, `side z component ${normal[2]}`);
});

test("ASCII STL has valid solid terminators", () => {
  const ascii = meshToAsciiStl(smallMesh(), "unit_test");
  assert.equal(ascii.startsWith("solid unit_test\n"), true);
  assert.equal(ascii.endsWith("endsolid unit_test\n"), true);
});

test("ASCII STL contains one facet per triangle", () => {
  const mesh = smallMesh();
  const ascii = meshToAsciiStl(mesh, "facet_count");
  assert.equal((ascii.match(/facet normal/g) || []).length, mesh.triangles.length);
});

test("ASCII STL contains three vertex records per triangle", () => {
  const mesh = smallMesh();
  const ascii = meshToAsciiStl(mesh, "vertex_count");
  assert.equal((ascii.match(/^      vertex /gm) || []).length, mesh.triangles.length * 3);
});

test("ASCII STL output is deterministic", () => {
  assert.equal(meshToAsciiStl(smallMesh(), "same"), meshToAsciiStl(smallMesh(), "same"));
});

test("ASCII solid names are sanitized against newline injection", () => {
  const ascii = meshToAsciiStl(smallMesh(), "bad\nname");
  assert.equal(ascii.includes("bad\nname"), false);
  assert.equal((ascii.match(/^solid /gm) || []).length, 1);
});

test("binary STL byte length follows the standard layout", () => {
  const mesh = smallMesh();
  const binary = meshToBinaryStl(mesh, "binary");
  assert.equal(binary.length, 84 + mesh.triangles.length * 50);
});

test("binary STL stores the little endian triangle count", () => {
  const mesh = smallMesh();
  const binary = meshToBinaryStl(mesh, "binary");
  assert.equal(parseBinaryStlTriangleCount(binary), mesh.triangles.length);
});

test("binary STL header does not masquerade as ASCII STL", () => {
  const binary = meshToBinaryStl(smallMesh(), "binary");
  const prefix = String.fromCharCode(...binary.slice(0, 5));
  assert.notEqual(prefix, "solid");
});

test("binary STL output is deterministic", () => {
  const first = meshToBinaryStl(smallMesh(), "same");
  const second = meshToBinaryStl(smallMesh(), "same");
  assert.deepEqual(first, second);
});

test("binary triangle count parser rejects short input", () => {
  assert.throws(() => parseBinaryStlTriangleCount(new Uint8Array(10)), TypeError);
});

test("mesh generation rejects an untabulated mode", () => {
  assert.throws(() => createReliefMesh(6, 1, smallOptions()), RangeError);
  assert.throws(() => createReliefMesh(0, 5, smallOptions()), RangeError);
});
