import {
  besselJ,
  besselJDerivative,
  besselJSeries,
  besselJAsymptotic,
  listTabulatedModes
} from "./bessel.js";
import {
  describeMode,
  nodalCircles,
  nodalDiameterAngles,
  spatialModeValue
} from "./eigenmodes.js";
import {
  createReliefMesh,
  expectedReliefTriangleCount,
  meshToAsciiStl,
  meshToBinaryStl,
  parseBinaryStlTriangleCount,
  validateManifold
} from "./stl.js";

const HEATMAP_RESOLUTION = 220;
const GALLERY_RESOLUTION = 92;
const BASE_HEIGHT_MM = 6;
const DEMO_DURATION_MS = 30000;

const QUALITY_PRESETS = Object.freeze({
  draft: Object.freeze({ radialSegments: 24, angularSegments: 64, label: "Draft" }),
  standard: Object.freeze({ radialSegments: 40, angularSegments: 96, label: "Standard" }),
  detailed: Object.freeze({ radialSegments: 64, angularSegments: 128, label: "Detailed" })
});

const DEMO_STEPS = Object.freeze([
  Object.freeze({ order: 0, ordinal: 1, caption: "Fundamental axisymmetric mode: no nodal diameters and no interior nodal circles." }),
  Object.freeze({ order: 1, ordinal: 1, caption: "Dipole-like mode: one nodal diameter splits the membrane into two lobes." }),
  Object.freeze({ order: 2, ordinal: 1, caption: "Quadrupole-like mode: two nodal diameters create four alternating lobes." }),
  Object.freeze({ order: 1, ordinal: 2, caption: "Higher radial mode: one interior nodal circle appears with one nodal diameter." }),
  Object.freeze({ order: 3, ordinal: 2, caption: "Mixed symmetry mode: three diameters intersect an interior nodal circle." }),
  Object.freeze({ order: 5, ordinal: 3, caption: "Complex bloom mode: five diameters and two interior circles form a dense mathematical flower." })
]);

const elements = {
  modeOrder: document.querySelector("#mode-order"),
  modeOrdinal: document.querySelector("#mode-ordinal"),
  amplitudeInput: document.querySelector("#amplitude-input"),
  radiusInput: document.querySelector("#radius-input"),
  meshQuality: document.querySelector("#mesh-quality"),
  modeReadout: document.querySelector("#mode-readout"),
  heatmapCanvas: document.querySelector("#heatmap-canvas"),
  reliefCanvas: document.querySelector("#relief-canvas"),
  pauseButton: document.querySelector("#pause-button"),
  phaseResetButton: document.querySelector("#phase-reset-button"),
  yawSlider: document.querySelector("#yaw-slider"),
  pitchSlider: document.querySelector("#pitch-slider"),
  yawValue: document.querySelector("#yaw-value"),
  pitchValue: document.querySelector("#pitch-value"),
  gallery: document.querySelector("#mode-gallery"),
  meshSummary: document.querySelector("#mesh-summary"),
  downloadAsciiButton: document.querySelector("#download-ascii-button"),
  downloadBinaryButton: document.querySelector("#download-binary-button"),
  exportStatus: document.querySelector("#export-status"),
  runTestsButton: document.querySelector("#run-tests-button"),
  selfTestList: document.querySelector("#self-test-list"),
  demoButton: document.querySelector("#demo-button"),
  demoCaption: document.querySelector("#demo-caption"),
  demoProgress: document.querySelector("#demo-progress")
};

const state = {
  order: 0,
  ordinal: 1,
  phase: 0,
  playing: true,
  reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  yaw: -35,
  pitch: 54,
  amplitude: 3.5,
  radius: 30,
  quality: "standard",
  demoActive: false,
  demoBaseYaw: -35
};

const fieldCache = new Map();
const layerCache = new Map();
const meshCache = new Map();
const previewMeshCache = new Map();
let activeMesh = null;
let previewMesh = null;
let activeMeshValidation = null;
let lastFrameTime = performance.now();
let lastReliefFrame = 0;
let demoTimeouts = [];
let demoInterval = null;
let demoStartedAt = 0;

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

function formatNumber(value, digits = 4) {
  return Number(value).toLocaleString("en-US", {
    maximumFractionDigits: digits,
    minimumFractionDigits: 0
  });
}

function normalizeDegrees(value) {
  let result = value;
  while (result > 180) {
    result -= 360;
  }
  while (result < -180) {
    result += 360;
  }
  return result;
}

function qualitySettings() {
  return QUALITY_PRESETS[state.quality] || QUALITY_PRESETS.standard;
}

function activeStlOptions() {
  const quality = qualitySettings();
  return {
    radius: state.radius,
    baseHeight: BASE_HEIGHT_MM,
    amplitude: state.amplitude,
    radialSegments: quality.radialSegments,
    angularSegments: quality.angularSegments
  };
}

function getHeatmapField(order, ordinal, resolution) {
  const key = `${order}:${ordinal}:${resolution}`;
  if (fieldCache.has(key)) {
    return fieldCache.get(key);
  }

  const values = new Float32Array(resolution * resolution);
  for (let row = 0; row < resolution; row += 1) {
    const y = 1 - 2 * ((row + 0.5) / resolution);
    for (let column = 0; column < resolution; column += 1) {
      const x = 2 * ((column + 0.5) / resolution) - 1;
      const radius = Math.hypot(x, y);
      const index = row * resolution + column;
      if (radius > 1) {
        values[index] = Number.NaN;
      } else {
        values[index] = spatialModeValue(order, ordinal, radius, Math.atan2(y, x), true);
      }
    }
  }

  const field = { resolution, values };
  fieldCache.set(key, field);
  if (fieldCache.size > 36) {
    const oldestKey = fieldCache.keys().next().value;
    fieldCache.delete(oldestKey);
  }
  return field;
}

function getCanvasLayer(resolution) {
  if (layerCache.has(resolution)) {
    return layerCache.get(resolution);
  }
  const canvas = document.createElement("canvas");
  canvas.width = resolution;
  canvas.height = resolution;
  const context = canvas.getContext("2d", { willReadFrequently: false });
  const image = context.createImageData(resolution, resolution);
  const layer = { canvas, context, image };
  layerCache.set(resolution, layer);
  return layer;
}

function mixColor(first, second, amount) {
  return [
    Math.round(first[0] + (second[0] - first[0]) * amount),
    Math.round(first[1] + (second[1] - first[1]) * amount),
    Math.round(first[2] + (second[2] - first[2]) * amount)
  ];
}

function colorForDisplacement(value) {
  const zero = [13, 20, 33];
  const positive = [242, 153, 74];
  const negative = [72, 150, 218];
  const magnitude = Math.pow(Math.min(1, Math.abs(value)), 0.72);
  return value >= 0 ? mixColor(zero, positive, magnitude) : mixColor(zero, negative, magnitude);
}

function writeHeatmapPixels(field, phase, image) {
  const data = image.data;
  const timeFactor = Math.cos(phase);

  for (let index = 0; index < field.values.length; index += 1) {
    const outputIndex = index * 4;
    const spatialValue = field.values[index];
    if (Number.isNaN(spatialValue)) {
      data[outputIndex] = 0;
      data[outputIndex + 1] = 0;
      data[outputIndex + 2] = 0;
      data[outputIndex + 3] = 0;
      continue;
    }

    const color = colorForDisplacement(spatialValue * timeFactor);
    data[outputIndex] = color[0];
    data[outputIndex + 1] = color[1];
    data[outputIndex + 2] = color[2];
    data[outputIndex + 3] = 255;
  }
}

function strokeNodalPath(context, drawPath, width) {
  context.save();
  context.lineCap = "round";
  context.lineJoin = "round";
  context.strokeStyle = "rgba(4, 8, 15, 0.82)";
  context.lineWidth = width * 2.4;
  context.beginPath();
  drawPath();
  context.stroke();
  context.strokeStyle = "rgba(244, 248, 255, 0.86)";
  context.lineWidth = width;
  context.beginPath();
  drawPath();
  context.stroke();
  context.restore();
}

function drawNodalOverlay(context, width, height, order, ordinal) {
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = Math.min(width, height) * 0.485;
  const lineWidth = Math.max(1, Math.min(width, height) / 260);

  strokeNodalPath(context, () => {
    context.arc(centerX, centerY, radius, 0, Math.PI * 2);
  }, lineWidth * 0.9);

  for (const circleRadius of nodalCircles(order, ordinal)) {
    strokeNodalPath(context, () => {
      context.arc(centerX, centerY, radius * circleRadius, 0, Math.PI * 2);
    }, lineWidth);
  }

  for (const angle of nodalDiameterAngles(order, ordinal)) {
    const dx = Math.cos(angle) * radius;
    const dy = Math.sin(angle) * radius;
    strokeNodalPath(context, () => {
      context.moveTo(centerX - dx, centerY - dy);
      context.lineTo(centerX + dx, centerY + dy);
    }, lineWidth);
  }
}

function paintHeatmap(canvas, order, ordinal, phase, resolution = HEATMAP_RESOLUTION, overlay = true) {
  const context = canvas.getContext("2d");
  const field = getHeatmapField(order, ordinal, resolution);
  const layer = getCanvasLayer(resolution);
  writeHeatmapPixels(field, phase, layer.image);
  layer.context.putImageData(layer.image, 0, 0);

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.drawImage(layer.canvas, canvas.width * 0.015, canvas.height * 0.015, canvas.width * 0.97, canvas.height * 0.97);
  if (overlay) {
    drawNodalOverlay(context, canvas.width, canvas.height, order, ordinal);
  }
}

function vectorCross(first, second) {
  return [
    first[1] * second[2] - first[2] * second[1],
    first[2] * second[0] - first[0] * second[2],
    first[0] * second[1] - first[1] * second[0]
  ];
}

function vectorNormalize(vector) {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length === 0) {
    return [0, 0, 0];
  }
  return [vector[0] / length, vector[1] / length, vector[2] / length];
}

function projectReliefVertices(mesh, canvasWidth, canvasHeight) {
  const yawRadians = state.yaw * Math.PI / 180;
  const pitchRadians = state.pitch * Math.PI / 180;
  const cosYaw = Math.cos(yawRadians);
  const sinYaw = Math.sin(yawRadians);
  const cosPitch = Math.cos(pitchRadians);
  const sinPitch = Math.sin(pitchRadians);
  const transformed = [];
  let minimumX = Infinity;
  let maximumX = -Infinity;
  let minimumY = Infinity;
  let maximumY = -Infinity;

  for (const position of mesh.positions) {
    const xRotated = position[0] * cosYaw - position[1] * sinYaw;
    const yRotated = position[0] * sinYaw + position[1] * cosYaw;
    const screenXRaw = xRotated;
    const screenYRaw = yRotated * sinPitch - position[2] * cosPitch;
    const depth = yRotated * cosPitch + position[2] * sinPitch;
    transformed.push({ x: screenXRaw, y: screenYRaw, depth });
    minimumX = Math.min(minimumX, screenXRaw);
    maximumX = Math.max(maximumX, screenXRaw);
    minimumY = Math.min(minimumY, screenYRaw);
    maximumY = Math.max(maximumY, screenYRaw);
  }

  const widthSpan = Math.max(1e-9, maximumX - minimumX);
  const heightSpan = Math.max(1e-9, maximumY - minimumY);
  const scale = Math.min(canvasWidth * 0.82 / widthSpan, canvasHeight * 0.78 / heightSpan);
  const centerX = (minimumX + maximumX) / 2;
  const centerY = (minimumY + maximumY) / 2;

  return transformed.map((point) => ({
    x: (point.x - centerX) * scale + canvasWidth / 2,
    y: (point.y - centerY) * scale + canvasHeight / 2,
    depth: point.depth
  }));
}

function shadedColor(baseColor, intensity) {
  const ambient = 24;
  const channels = baseColor.map((channel) => clamp(Math.round(ambient + channel * intensity), 0, 255));
  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

function triangleNormal(positions, triangle) {
  const a = positions[triangle[0]];
  const b = positions[triangle[1]];
  const c = positions[triangle[2]];
  const first = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const second = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return vectorNormalize(vectorCross(first, second));
}

function renderRelief() {
  if (!previewMesh) {
    return;
  }

  const canvas = elements.reliefCanvas;
  const context = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const projected = projectReliefVertices(previewMesh, width, height);
  const light = vectorNormalize([-0.35, -0.48, 0.8]);
  const trianglesToRender = [];
  const meta = previewMesh.meta;

  for (let index = 0; index < meta.topTriangleCount; index += 1) {
    trianglesToRender.push({ index, kind: "top" });
  }
  for (let index = meta.sideStart; index < meta.sideStart + meta.sideTriangleCount; index += 1) {
    trianglesToRender.push({ index, kind: "side" });
  }

  for (const item of trianglesToRender) {
    const triangle = previewMesh.triangles[item.index];
    const depth = (projected[triangle[0]].depth + projected[triangle[1]].depth + projected[triangle[2]].depth) / 3;
    const averageZ = (previewMesh.positions[triangle[0]][2] + previewMesh.positions[triangle[1]][2] + previewMesh.positions[triangle[2]][2]) / 3;
    item.depth = depth;
    item.displacement = item.kind === "side" ? 0 : (averageZ - meta.baseHeight) / meta.amplitude;
    item.normal = triangleNormal(previewMesh.positions, triangle);
  }

  trianglesToRender.sort((first, second) => first.depth - second.depth);
  context.clearRect(0, 0, width, height);
  context.fillStyle = "#080d17";
  context.fillRect(0, 0, width, height);

  for (const item of trianglesToRender) {
    const triangle = previewMesh.triangles[item.index];
    const first = projected[triangle[0]];
    const second = projected[triangle[1]];
    const third = projected[triangle[2]];
    const lightAmount = Math.max(0, item.normal[0] * light[0] + item.normal[1] * light[1] + item.normal[2] * light[2]);
    const intensity = item.kind === "side" ? 0.42 + 0.32 * lightAmount : 0.48 + 0.52 * lightAmount;
    const baseColor = item.kind === "side" ? [50, 70, 98] : colorForDisplacement(item.displacement);
    const fill = shadedColor(baseColor, intensity);

    context.beginPath();
    context.moveTo(first.x, first.y);
    context.lineTo(second.x, second.y);
    context.lineTo(third.x, third.y);
    context.closePath();
    context.fillStyle = fill;
    context.strokeStyle = fill;
    context.lineWidth = 0.35;
    context.fill();
    context.stroke();
  }

  elements.yawValue.textContent = `${Math.round(state.yaw)} degrees`;
  elements.pitchValue.textContent = `${Math.round(state.pitch)} degrees`;
}

function meshCacheKey() {
  const quality = qualitySettings();
  return [
    state.order,
    state.ordinal,
    state.radius,
    state.amplitude,
    quality.radialSegments,
    quality.angularSegments
  ].join(":");
}

function getActiveMesh() {
  const key = meshCacheKey();
  if (meshCache.has(key)) {
    return meshCache.get(key);
  }
  const mesh = createReliefMesh(state.order, state.ordinal, activeStlOptions());
  const validation = validateManifold(mesh);
  const entry = { mesh, validation };
  meshCache.set(key, entry);
  if (meshCache.size > 8) {
    const oldestKey = meshCache.keys().next().value;
    meshCache.delete(oldestKey);
  }
  return entry;
}

function getPreviewMesh() {
  const key = `${state.order}:${state.ordinal}:${state.radius}:${state.amplitude}`;
  if (previewMeshCache.has(key)) {
    return previewMeshCache.get(key);
  }
  const mesh = createReliefMesh(state.order, state.ordinal, {
    radius: state.radius,
    baseHeight: BASE_HEIGHT_MM,
    amplitude: state.amplitude,
    radialSegments: 24,
    angularSegments: 72
  });
  previewMeshCache.set(key, mesh);
  if (previewMeshCache.size > 12) {
    const oldestKey = previewMeshCache.keys().next().value;
    previewMeshCache.delete(oldestKey);
  }
  return mesh;
}

function updateMeshSummary() {
  try {
    const entry = getActiveMesh();
    activeMesh = entry.mesh;
    activeMeshValidation = entry.validation;
    previewMesh = getPreviewMesh();
    const cells = elements.meshSummary.querySelectorAll("dd");
    cells[0].textContent = formatNumber(activeMesh.meta.triangleCount, 0);
    cells[1].textContent = formatNumber(activeMesh.meta.vertexCount, 0);
    cells[2].textContent = activeMeshValidation.closed ? "closed and oriented" : "check failed";
    elements.exportStatus.textContent = activeMeshValidation.closed
      ? `Ready to export ${QUALITY_PRESETS[state.quality].label.toLowerCase()} mesh with ${formatNumber(activeMesh.meta.triangleCount, 0)} triangles.`
      : `Mesh validation failed: ${activeMeshValidation.errors.join("; ")}`;
  } catch (error) {
    activeMesh = null;
    activeMeshValidation = null;
    previewMesh = null;
    elements.exportStatus.textContent = error instanceof Error ? error.message : String(error);
  }
}

function updateModeReadout() {
  const summary = describeMode(state.order, state.ordinal);
  const circleText = summary.interiorNodalCircles === 1 ? "1 interior nodal circle" : `${summary.interiorNodalCircles} interior nodal circles`;
  const diameterText = summary.nodalDiameters === 1 ? "1 nodal diameter" : `${summary.nodalDiameters} nodal diameters`;
  elements.modeReadout.textContent = `Mode m ${summary.order}, n ${summary.ordinal}: alpha ${summary.alpha.toFixed(9)}, normalized frequency ${summary.frequencyUnits.toFixed(5)}, ${circleText}, ${diameterText}.`;
}

function updateGalleryPressedState() {
  const buttons = elements.gallery.querySelectorAll("button[data-order]");
  for (const button of buttons) {
    const pressed = Number(button.dataset.order) === state.order && Number(button.dataset.ordinal) === state.ordinal;
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
  }
}

function updateAll() {
  updateModeReadout();
  paintHeatmap(elements.heatmapCanvas, state.order, state.ordinal, state.phase);
  updateMeshSummary();
  renderRelief();
  updateGalleryPressedState();
}

function syncControls() {
  elements.modeOrder.value = String(state.order);
  elements.modeOrdinal.value = String(state.ordinal);
  elements.amplitudeInput.value = String(state.amplitude);
  elements.radiusInput.value = String(state.radius);
  elements.meshQuality.value = state.quality;
  elements.yawSlider.value = String(Math.round(state.yaw));
  elements.pitchSlider.value = String(Math.round(state.pitch));
}

function setPlaying(playing) {
  state.playing = playing;
  elements.pauseButton.textContent = playing ? "Pause animation" : "Play animation";
}

function renderGallery() {
  elements.gallery.replaceChildren();
  for (let ordinal = 1; ordinal <= 3; ordinal += 1) {
    for (let order = 0; order <= 2; order += 1) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "gallery-button";
      button.dataset.order = String(order);
      button.dataset.ordinal = String(ordinal);
      button.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-label", `Select mode m ${order}, n ${ordinal}`);

      const canvas = document.createElement("canvas");
      canvas.width = 180;
      canvas.height = 180;
      canvas.setAttribute("aria-hidden", "true");
      paintHeatmap(canvas, order, ordinal, 0, GALLERY_RESOLUTION, true);

      const label = document.createElement("span");
      label.className = "gallery-label";
      const title = document.createElement("strong");
      title.textContent = `m ${order}, n ${ordinal}`;
      const detail = document.createElement("span");
      const info = describeMode(order, ordinal);
      const diameterLabel = info.nodalDiameters === 1 ? "1 diameter" : `${info.nodalDiameters} diameters`;
      const circleLabel = info.interiorNodalCircles === 1 ? "1 interior circle" : `${info.interiorNodalCircles} interior circles`;
      detail.textContent = `${diameterLabel}, ${circleLabel}`;
      label.append(title, detail);
      button.append(canvas, label);
      button.addEventListener("click", () => {
        state.order = order;
        state.ordinal = ordinal;
        state.phase = 0;
        syncControls();
        updateAll();
      });
      elements.gallery.append(button);
    }
  }
  updateGalleryPressedState();
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportFileStem() {
  return `besselbloom-m${state.order}-n${state.ordinal}-${state.quality}`;
}

function exportAsciiStl() {
  if (!activeMesh || !activeMeshValidation?.closed) {
    elements.exportStatus.textContent = "Export blocked because the active mesh did not pass validation.";
    return;
  }
  const ascii = meshToAsciiStl(activeMesh, exportFileStem());
  downloadBlob(new Blob([ascii], { type: "model/stl" }), `${exportFileStem()}.stl`);
  elements.exportStatus.textContent = `ASCII STL downloaded with ${formatNumber(activeMesh.meta.triangleCount, 0)} triangles.`;
}

function exportBinaryStl() {
  if (!activeMesh || !activeMeshValidation?.closed) {
    elements.exportStatus.textContent = "Export blocked because the active mesh did not pass validation.";
    return;
  }
  const binary = meshToBinaryStl(activeMesh, exportFileStem());
  downloadBlob(new Blob([binary], { type: "model/stl" }), `${exportFileStem()}-binary.stl`);
  elements.exportStatus.textContent = `Binary STL downloaded with ${formatNumber(activeMesh.meta.triangleCount, 0)} triangles.`;
}

function appendTestResult(name, passed, detail) {
  const item = document.createElement("li");
  item.className = passed ? "pass" : "fail";
  item.textContent = `${passed ? "PASS" : "FAIL"} - ${name}: ${detail}`;
  elements.selfTestList.append(item);
}

function assertCondition(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function runZeroBattery() {
  let worstError = 0;
  let worstMode = null;
  for (const mode of listTabulatedModes()) {
    const error = Math.abs(besselJ(mode.order, mode.alpha));
    if (error > worstError) {
      worstError = error;
      worstMode = mode;
    }
  }
  assertCondition(worstError < 2e-12, `worst residual ${worstError} is too large`);
  return `24 of 24 zeros verified, worst residual ${worstError.toExponential(2)} at m ${worstMode.order}, n ${worstMode.ordinal}`;
}

function runSeriesConsistencyCheck() {
  const order = 3;
  const x = 14;
  const difference = Math.abs(besselJSeries(order, x) - besselJAsymptotic(order, x));
  assertCondition(difference < 6e-12, `series and asymptotic values differ by ${difference}`);
  return `series and asymptotic branches agree within ${difference.toExponential(2)} at x ${x}`;
}

function runRecurrenceCheck() {
  const order = 3;
  const x = 7.375;
  const recurrence = besselJ(order - 1, x) + besselJ(order + 1, x) - (2 * order / x) * besselJ(order, x);
  const derivative = besselJDerivative(order, x) - 0.5 * (besselJ(order - 1, x) - besselJ(order + 1, x));
  assertCondition(Math.abs(recurrence) < 2e-11, `recurrence residual ${recurrence}`);
  assertCondition(Math.abs(derivative) < 1e-14, `derivative identity residual ${derivative}`);
  return `recurrence residual ${Math.abs(recurrence).toExponential(2)}, derivative identity exact to ${Math.abs(derivative).toExponential(2)}`;
}

function runActiveMeshChecks() {
  assertCondition(activeMesh !== null, "active mesh is missing");
  assertCondition(activeMeshValidation !== null, "active mesh validation is missing");
  assertCondition(activeMeshValidation.closed, activeMeshValidation.errors.join("; "));
  const expected = expectedReliefTriangleCount(activeMesh.meta.radialSegments, activeMesh.meta.angularSegments);
  assertCondition(activeMesh.triangles.length === expected, `expected ${expected}, received ${activeMesh.triangles.length}`);
  return `${activeMesh.triangles.length} triangles, ${activeMesh.positions.length} vertices, ${activeMeshValidation.edgeCount} closed edges`;
}

function runBoundaryCheck() {
  assertCondition(activeMesh !== null, "active mesh is missing");
  const radius = activeMesh.meta.radius;
  const boundaryVertices = activeMesh.positions.filter((position) => Math.abs(Math.hypot(position[0], position[1]) - radius) < 1e-5 && position[2] > 0);
  assertCondition(boundaryVertices.length === activeMesh.meta.angularSegments, "incorrect top boundary vertex count");
  const flat = boundaryVertices.every((position) => Math.abs(position[2] - activeMesh.meta.baseHeight) < 1e-9);
  assertCondition(flat, "top boundary is not flat");
  return `${boundaryVertices.length} rim vertices clamped to the flat base height`;
}

function runSerializerChecks() {
  const mesh = createReliefMesh(2, 2, {
    radius: 30,
    baseHeight: BASE_HEIGHT_MM,
    amplitude: 3,
    radialSegments: 10,
    angularSegments: 24
  });
  const validation = validateManifold(mesh);
  assertCondition(validation.closed, validation.errors.join("; "));

  const binary = meshToBinaryStl(mesh, "selftest");
  assertCondition(binary.length === 84 + mesh.triangles.length * 50, "binary byte length mismatch");
  assertCondition(parseBinaryStlTriangleCount(binary) === mesh.triangles.length, "binary triangle count mismatch");

  const ascii = meshToAsciiStl(mesh, "selftest");
  const facetCount = (ascii.match(/facet normal/g) || []).length;
  assertCondition(facetCount === mesh.triangles.length, `ASCII facet count ${facetCount} does not equal ${mesh.triangles.length}`);
  assertCondition(ascii.startsWith("solid selftest\n"), "ASCII STL opening is invalid");
  assertCondition(ascii.endsWith("endsolid selftest\n"), "ASCII STL closing is invalid");

  return `binary ${binary.length} bytes and ASCII ${facetCount} facets verified`;
}

function runZRangeCheck() {
  assertCondition(activeMesh !== null, "active mesh is missing");
  const zValues = activeMesh.positions.map((position) => position[2]);
  const minimum = Math.min(...zValues);
  const maximum = Math.max(...zValues);
  assertCondition(minimum >= 0, `minimum z ${minimum} is below the build plate`);
  assertCondition(maximum <= activeMesh.meta.baseHeight + activeMesh.meta.amplitude + 1e-8, "maximum z exceeds design envelope");
  return `z range ${minimum.toFixed(3)} mm to ${maximum.toFixed(3)} mm`;
}

async function runSelfTests() {
  elements.runTestsButton.disabled = true;
  elements.selfTestList.replaceChildren();
  appendTestResult("Self test battery", true, "running local numerical and geometric checks");
  await new Promise((resolve) => window.setTimeout(resolve, 20));
  elements.selfTestList.replaceChildren();

  let passed = 0;
  let total = 0;
  const runCheck = (name, check) => {
    total += 1;
    try {
      const detail = check();
      passed += 1;
      appendTestResult(name, true, detail);
    } catch (error) {
      appendTestResult(name, false, error instanceof Error ? error.message : String(error));
    }
  };

  runCheck("Bessel zero table", runZeroBattery);
  runCheck("Series and asymptotic agreement", runSeriesConsistencyCheck);
  runCheck("Bessel recurrence identities", runRecurrenceCheck);
  runCheck("Active STL manifold", runActiveMeshChecks);
  runCheck("Flat clamped rim", runBoundaryCheck);
  runCheck("ASCII and binary serializers", runSerializerChecks);
  runCheck("Printable z envelope", runZRangeCheck);

  appendTestResult(
    "Battery summary",
    passed === total,
    `${passed} of ${total} check groups passed without network access or external libraries`
  );
  elements.runTestsButton.disabled = false;
  return passed === total;
}

function clearDemoTimers() {
  for (const timeout of demoTimeouts) {
    window.clearTimeout(timeout);
  }
  demoTimeouts = [];
  if (demoInterval !== null) {
    window.clearInterval(demoInterval);
    demoInterval = null;
  }
}

function setDemoButtonActive(active) {
  elements.demoButton.textContent = active ? "Cancel judge demo" : "Run 30s judge demo";
  elements.demoButton.setAttribute("aria-pressed", active ? "true" : "false");
}

function applyDemoStep(step) {
  state.order = step.order;
  state.ordinal = step.ordinal;
  state.phase = 0;
  syncControls();
  updateAll();
  elements.demoCaption.textContent = step.caption;
}

function finishDemo() {
  clearDemoTimers();
  state.demoActive = false;
  setDemoButtonActive(false);
  elements.demoProgress.value = DEMO_DURATION_MS;
  elements.demoProgress.textContent = "30 seconds";
  elements.demoCaption.textContent = "Demo complete. The self test battery is running now.";
  void runSelfTests();
}

function cancelDemo() {
  clearDemoTimers();
  state.demoActive = false;
  setDemoButtonActive(false);
  elements.demoProgress.value = 0;
  elements.demoProgress.textContent = "0 seconds";
  elements.demoCaption.textContent = "Demo canceled. Press the judge demo button to restart the thirty second tour.";
}

function startDemo() {
  if (state.demoActive) {
    cancelDemo();
    return;
  }

  clearDemoTimers();
  state.demoActive = true;
  state.demoBaseYaw = state.yaw;
  demoStartedAt = performance.now();
  setDemoButtonActive(true);
  setPlaying(!state.reducedMotion);
  elements.demoProgress.value = 0;
  elements.demoProgress.textContent = "0 seconds";

  applyDemoStep(DEMO_STEPS[0]);
  for (let index = 1; index < DEMO_STEPS.length; index += 1) {
    demoTimeouts.push(window.setTimeout(() => applyDemoStep(DEMO_STEPS[index]), index * 5000));
  }
  demoTimeouts.push(window.setTimeout(finishDemo, DEMO_DURATION_MS));
  demoInterval = window.setInterval(() => {
    const elapsed = clamp(performance.now() - demoStartedAt, 0, DEMO_DURATION_MS);
    elements.demoProgress.value = elapsed;
    elements.demoProgress.textContent = `${Math.round(elapsed / 1000)} seconds`;
  }, 100);
}

function bindControls() {
  elements.modeOrder.addEventListener("change", () => {
    state.order = Number(elements.modeOrder.value);
    state.phase = 0;
    updateAll();
  });

  elements.modeOrdinal.addEventListener("change", () => {
    state.ordinal = Number(elements.modeOrdinal.value);
    state.phase = 0;
    updateAll();
  });

  elements.amplitudeInput.addEventListener("input", () => {
    const value = Number(elements.amplitudeInput.value);
    if (elements.amplitudeInput.value !== "" && Number.isFinite(value)) {
      state.amplitude = clamp(value, 0.5, 4.5);
      updateAll();
    }
  });

  elements.amplitudeInput.addEventListener("change", () => {
    const value = Number(elements.amplitudeInput.value);
    if (elements.amplitudeInput.value !== "" && Number.isFinite(value)) {
      state.amplitude = clamp(value, 0.5, 4.5);
    }
    elements.amplitudeInput.value = String(state.amplitude);
    updateAll();
  });

  elements.radiusInput.addEventListener("input", () => {
    const value = Number(elements.radiusInput.value);
    if (elements.radiusInput.value !== "" && Number.isFinite(value)) {
      state.radius = clamp(value, 20, 60);
      updateAll();
    }
  });

  elements.radiusInput.addEventListener("change", () => {
    const value = Number(elements.radiusInput.value);
    if (elements.radiusInput.value !== "" && Number.isFinite(value)) {
      state.radius = clamp(value, 20, 60);
    }
    elements.radiusInput.value = String(state.radius);
    updateAll();
  });

  elements.meshQuality.addEventListener("change", () => {
    state.quality = elements.meshQuality.value;
    updateAll();
  });

  elements.pauseButton.addEventListener("click", () => {
    setPlaying(!state.playing);
  });

  elements.phaseResetButton.addEventListener("click", () => {
    state.phase = 0;
    paintHeatmap(elements.heatmapCanvas, state.order, state.ordinal, state.phase);
  });

  elements.yawSlider.addEventListener("input", () => {
    state.yaw = Number(elements.yawSlider.value);
    renderRelief();
  });

  elements.pitchSlider.addEventListener("input", () => {
    state.pitch = Number(elements.pitchSlider.value);
    renderRelief();
  });

  elements.downloadAsciiButton.addEventListener("click", exportAsciiStl);
  elements.downloadBinaryButton.addEventListener("click", exportBinaryStl);
  elements.runTestsButton.addEventListener("click", () => {
    void runSelfTests();
  });
  elements.demoButton.addEventListener("click", startDemo);
}

function bindReliefDrag() {
  const canvas = elements.reliefCanvas;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  canvas.addEventListener("pointerdown", (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.classList.add("dragging");
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!dragging) {
      return;
    }
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    state.yaw = normalizeDegrees(state.yaw + dx * 0.42);
    state.pitch = clamp(state.pitch - dy * 0.28, 25, 78);
    syncControls();
    renderRelief();
  });

  const stopDragging = (event) => {
    if (!dragging) {
      return;
    }
    dragging = false;
    canvas.classList.remove("dragging");
    if (canvas.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
  };

  canvas.addEventListener("pointerup", stopDragging);
  canvas.addEventListener("pointercancel", stopDragging);
}

function bindMotionPreference() {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const updatePreference = () => {
    state.reducedMotion = query.matches;
    if (state.reducedMotion) {
      setPlaying(false);
    }
  };
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", updatePreference);
  }
  updatePreference();
}

function animationLoop(now) {
  const deltaSeconds = Math.min(0.06, Math.max(0, (now - lastFrameTime) / 1000));
  lastFrameTime = now;

  let heatmapDirty = false;
  if (state.playing) {
    state.phase = (state.phase + deltaSeconds * 2.35) % (Math.PI * 2);
    heatmapDirty = true;
  }

  if (state.demoActive && !state.reducedMotion) {
    const elapsedSeconds = clamp((now - demoStartedAt) / 1000, 0, DEMO_DURATION_MS / 1000);
    state.yaw = normalizeDegrees(state.demoBaseYaw + elapsedSeconds * 3.2);
    elements.yawSlider.value = String(Math.round(state.yaw));
    if (now - lastReliefFrame > 34) {
      renderRelief();
      lastReliefFrame = now;
    }
  }

  if (heatmapDirty) {
    paintHeatmap(elements.heatmapCanvas, state.order, state.ordinal, state.phase);
  }

  window.requestAnimationFrame(animationLoop);
}

function initialize() {
  bindControls();
  bindReliefDrag();
  bindMotionPreference();
  syncControls();
  renderGallery();
  setPlaying(!state.reducedMotion);
  updateAll();
  window.requestAnimationFrame(animationLoop);
  window.setTimeout(() => {
    void runSelfTests();
  }, 350);
}

initialize();
