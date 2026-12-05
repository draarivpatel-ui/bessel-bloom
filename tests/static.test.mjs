import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const readProjectFile = (name) => readFileSync(join(projectRoot, name), "utf8");
const html = readProjectFile("index.html");
const css = readProjectFile("styles.css");
const app = readProjectFile("src/app.js");
const tutorial = readProjectFile("INSTRUCTABLE_TUTORIAL.md");
const readme = readProjectFile("README.md");
const packageJson = JSON.parse(readProjectFile("package.json"));
const server = readProjectFile("serve.mjs");

function collectFiles(directory, output = []) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) {
      collectFiles(path, output);
    } else {
      output.push(path);
    }
  }
  return output;
}

function cspDirective(name) {
  const match = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
  assert.ok(match, "CSP meta tag is missing");
  const directives = new Map(match[1].split(";").map((part) => part.trim().split(/\s+/, 2)).map((parts) => [parts[0], parts.slice(1).join(" ")]));
  return directives.get(name);
}

function hexToRgb(hex) {
  const cleaned = hex.replace("#", "");
  return [0, 2, 4].map((offset) => parseInt(cleaned.slice(offset, offset + 2), 16) / 255);
}

function relativeLuminance(hex) {
  const transform = (channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  const [red, green, blue] = hexToRgb(hex).map(transform);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastRatio(foreground, background) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

test("required project files exist", () => {
  for (const file of [
    "index.html",
    "styles.css",
    "src/app.js",
    "src/bessel.js",
    "src/eigenmodes.js",
    "src/stl.js",
    "serve.mjs",
    "INSTRUCTABLE_TUTORIAL.md",
    "LICENSE",
    "package.json",
    "favicon.svg",
    "assets/instructables-hero.png",
    "assets/eigenmode-gallery.png"
  ]) {
    assert.doesNotThrow(() => statSync(join(projectRoot, file)), `${file} is missing`);
  }
});

test("package uses the exact requested test command", () => {
  assert.equal(packageJson.scripts.test, "node --test tests/*.test.mjs");
});

test("package is an ES module package", () => {
  assert.equal(packageJson.type, "module");
});

test("package has zero runtime dependencies", () => {
  assert.deepEqual(packageJson.dependencies, {});
});

test("package has zero development dependencies", () => {
  assert.deepEqual(packageJson.devDependencies, {});
});

test("HTML document begins with a doctype and English language", () => {
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="en">/);
});

test("HTML includes charset and viewport metadata", () => {
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
});

test("CSP default source is self", () => {
  assert.equal(cspDirective("default-src"), "'self'");
});

test("CSP script source is self only", () => {
  assert.equal(cspDirective("script-src"), "'self'");
});

test("CSP style source is self only", () => {
  assert.equal(cspDirective("style-src"), "'self'");
});

test("CSP blocks network connections", () => {
  assert.equal(cspDirective("connect-src"), "'none'");
});

test("CSP blocks objects and forms", () => {
  assert.equal(cspDirective("object-src"), "'none'");
  assert.equal(cspDirective("form-action"), "'none'");
});

test("CSP sets a restrictive base URI and keeps frame ancestors in the server header", () => {
  assert.equal(cspDirective("base-uri"), "'none'");
  assert.equal(cspDirective("frame-ancestors"), undefined);
  assert.ok(server.includes("frame-ancestors 'none'"));
});

test("headings stand without eyebrow or hero helper copy", () => {
  assert.equal(html.includes('class="eyebrow"'), false);
  assert.equal(html.includes('class="tagline"'), false);
  assert.equal(html.includes('class="hero-text"'), false);
  assert.equal(css.includes(".eyebrow"), false);
  assert.equal(css.includes(".tagline"), false);
  assert.equal(css.includes(".hero-text"), false);
});

test("HTML uses a local module script", () => {
  assert.match(html, /<script type="module" src="\.\/src\/app\.js"><\/script>/);
});

test("HTML uses a local stylesheet and favicon", () => {
  assert.match(html, /<link rel="stylesheet" href="\.\/styles\.css">/);
  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="\.\/favicon\.svg">/);
});

// The only absolute URLs allowed in the page shell are first-party Open Graph and Twitter social metadata tags.
const socialImageTags = /<meta (?:property="og:image"|name="twitter:image") content="https:\/\/aariv\.xyz\/bessel-bloom\/docs\/studio-desktop\.png">/g;
const firstPartySocialUrlTags = /<meta (?:property="og:(?:image|url)"|name="twitter:image") content="https:\/\/aariv\.xyz\/bessel-bloom(?:\/[^"]*)?">/g;
const canonicalLinkTag = /<link rel="canonical" href="https:\/\/aariv\.xyz\/bessel-bloom\/" \/>/;

test("runtime files contain no external HTTP or HTTPS references", () => {
  assert.equal((html.match(socialImageTags) || []).length, 2, "social image tags must use the first-party preview PNG");
  assert.equal((html.match(canonicalLinkTag) || []).length, 1, "canonical link must use the first-party page URL");
  const runtimeFiles = [html.replace(firstPartySocialUrlTags, "").replace(canonicalLinkTag, ""), css, app, readProjectFile("src/bessel.js"), readProjectFile("src/eigenmodes.js"), readProjectFile("src/stl.js")];
  for (const contents of runtimeFiles) {
    assert.equal(/https?:\/\//.test(contents), false, "runtime file contains an external URL");
  }
});

test("HTML contains no inline event handlers", () => {
  assert.equal(/<[^>]+\son[a-z]+\s*=/i.test(html), false);
});

test("HTML contains no inline style attributes", () => {
  assert.equal(/<[^>]+\sstyle\s*=/i.test(html), false);
});

test("application code avoids eval and HTML string injection", () => {
  assert.equal(/\beval\s*\(/.test(app), false);
  assert.equal(/innerHTML/.test(app), false);
});

test("source imports are local modules or Node builtins", () => {
  const sourceFiles = ["src/app.js", "src/bessel.js", "src/eigenmodes.js", "src/stl.js", "serve.mjs", ...readdirSync(join(projectRoot, "tests")).map((name) => `tests/${name}`)];
  for (const file of sourceFiles) {
    if (!file.endsWith(".js") && !file.endsWith(".mjs")) {
      continue;
    }
    const contents = readProjectFile(file);
    for (const match of contents.matchAll(/import(?:[^"']*from\s*)?["']([^"']+)["']/g)) {
      const specifier = match[1];
      assert.ok(
        specifier.startsWith("./") || specifier.startsWith("../") || specifier.startsWith("node:"),
        `${file} has nonlocal or non-builtin import ${specifier}`
      );
    }
  }
});

test("static buttons declare type button", () => {
  const buttonTags = html.match(/<button\b[^>]*>/g) || [];
  assert.ok(buttonTags.length >= 6, "expected several static buttons");
  for (const tag of buttonTags) {
    assert.match(tag, /type="button"/, `${tag} is missing type button`);
  }
});

test("all explicit labels reference existing controls", () => {
  for (const match of html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)) {
    assert.ok(html.includes(`id="${match[1]}"`), `label target ${match[1]} is missing`);
  }
});

test("main canvases have image roles and accessible names", () => {
  for (const id of ["heatmap-canvas", "relief-canvas"]) {
    const match = html.match(new RegExp(`<canvas[^>]*id="${id}"[^>]*>`));
    assert.ok(match, `${id} is missing`);
    assert.match(match[0], /role="img"/);
    assert.match(match[0], /aria-label="[^"]+"/);
  }
});

test("generated gallery canvases are hidden from assistive technology", () => {
  assert.match(app, /canvas\.setAttribute\("aria-hidden", "true"\)/);
});

test("live regions expose mode, export, and test updates", () => {
  assert.match(html, /id="mode-readout" role="status" aria-live="polite"/);
  assert.match(html, /id="export-status" role="status" aria-live="polite"/);
  assert.match(html, /id="self-test-list" aria-live="polite"/);
});

test("skip link targets the main content", () => {
  assert.match(html, /<a class="skip-link" href="#main-content">/);
  assert.match(html, /<main id="main-content">/);
});

test("reduced motion is handled in CSS and JavaScript", () => {
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(app, /prefers-reduced-motion: reduce/);
});

test("animation can be paused", () => {
  assert.match(html, /id="pause-button"/);
  assert.match(app, /setPlaying\(!state\.playing\)/);
});

test("primary text contrast exceeds WCAG AA", () => {
  assert.ok(contrastRatio("#f4f8ff", "#0c1220") >= 4.5);
});

test("muted text contrast exceeds WCAG AA", () => {
  assert.ok(contrastRatio("#c6d3e8", "#17233a") >= 4.5);
});

test("accent text contrast exceeds WCAG AA", () => {
  assert.ok(contrastRatio("#91d1ff", "#17233a") >= 4.5);
});

test("button text contrast exceeds WCAG AA", () => {
  assert.ok(contrastRatio("#151515", "#ffd166") >= 4.5);
});

test("status color contrast exceeds WCAG AA", () => {
  assert.ok(contrastRatio("#8ee6a1", "#17233a") >= 4.5);
  assert.ok(contrastRatio("#ff9b9b", "#17233a") >= 4.5);
});

test("project text contains no em dashes or en dashes", () => {
  const extensions = new Set([".html", ".css", ".js", ".mjs", ".md", ".json", ".svg"]);
  for (const path of collectFiles(projectRoot)) {
    if (!extensions.has(extname(path))) {
      continue;
    }
    const contents = readFileSync(path, "utf8");
    assert.equal(/[\u2013\u2014]/.test(contents), false, `${path} contains an en or em dash`);
  }
});

test("project text contains no emoji pictographs", () => {
  const extensions = new Set([".html", ".css", ".js", ".mjs", ".md", ".json", ".svg"]);
  for (const path of collectFiles(projectRoot)) {
    if (!extensions.has(extname(path))) {
      continue;
    }
    const contents = readFileSync(path, "utf8");
    assert.equal(/\p{Extended_Pictographic}/u.test(contents), false, `${path} contains an emoji`);
  }
});

test("generated PNG assets have valid signatures and dimensions", () => {
  const cases = [
    ["assets/instructables-hero.png", 1200, 675],
    ["assets/eigenmode-gallery.png", 1000, 1000]
  ];
  for (const [file, width, height] of cases) {
    const bytes = readFileSync(join(projectRoot, file));
    assert.equal(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true);
    assert.equal(bytes.readUInt32BE(16), width);
    assert.equal(bytes.readUInt32BE(20), height);
  }
});

test("tutorial references generated instructional images", () => {
  assert.match(tutorial, /assets\/instructables-hero\.png/);
  assert.match(tutorial, /assets\/eigenmode-gallery\.png/);
});

test("tutorial includes the exact required AI disclosure", () => {
  assert.match(tutorial, /^This is an AI-assisted CAD and creative coding project\.$/m);
});

test("tutorial uses honest zero physical print framing", () => {
  assert.match(tutorial, /no physical print was manufactured for this entry\./i);
  assert.match(tutorial, /printing is optional/);
});

test("tutorial and app avoid paste ready first person promotional prose", () => {
  assert.doesNotMatch(tutorial, /what I made|I did not|I built|I reviewed/i);
  assert.doesNotMatch(tutorial, /paste[ -]ready/i);
  assert.doesNotMatch(html, /paste[ -]ready/i);
});

test("demo URL is labeled as a placeholder until deployment", () => {
  assert.match(tutorial, /Live demo placeholder/i);
  assert.match(readme, /Live demo placeholder/i);
  assert.doesNotMatch(tutorial, /Interactive live demo|Open the live demo/i);
  assert.doesNotMatch(readme, /^Live demo:/im);
  assert.doesNotMatch(tutorial, /localhost:\/\/|http:\/\/localhost/i, "tutorial still points readers at a localhost address");
});

test("tutorial includes a step by step Bessel derivation", () => {
  for (const required of [
    "u_tt = c^2",
    "u(r, theta, t) = R(r) Theta(theta) T(t)",
    "x^2 y'' + x y' + (x^2 - m^2) y = 0",
    "J_m(k) = 0",
    "u_mn(r, theta, t) = A J_m(alpha_mn r) cos(m theta) cos(c alpha_mn t)"
  ]) {
    assert.ok(tutorial.includes(required), `missing derivation line: ${required}`);
  }
});

test("tutorial documents the exact standard triangle count", () => {
  assert.match(tutorial, /2 \* 96 \* \(40 \+ 1\) = 7872 triangles/);
});

test("license is MIT licensed text", () => {
  const license = readProjectFile("LICENSE");
  assert.match(license, /^MIT License/);
  assert.match(license, /Permission is hereby granted, free of charge/);
});

test("local server sends strict security headers", () => {
  for (const required of [
    "Content-Security-Policy",
    "Cross-Origin-Resource-Policy",
    "Permissions-Policy",
    "Referrer-Policy",
    "X-Content-Type-Options"
  ]) {
    assert.ok(server.includes(required), `missing ${required}`);
  }
});

test("numeric controls write clamped values back on change", () => {
  assert.match(app, /amplitudeInput\.addEventListener\("change"/);
  assert.match(app, /radiusInput\.addEventListener\("change"/);
  assert.match(app, /elements\.amplitudeInput\.value = String\(state\.amplitude\)/);
  assert.match(app, /elements\.radiusInput\.value = String\(state\.radius\)/);
});

test("local server reports the bound ephemeral port", () => {
  assert.ok(server.includes("server.address()?.port || port"));
});

test("local server imports only Node builtins", () => {
  for (const match of server.matchAll(/import\s+[^"']*from\s+["']([^"']+)["']/g)) {
    assert.ok(match[1].startsWith("node:"), `unexpected server import ${match[1]}`);
  }
});

test("app includes a thirty second demo duration", () => {
  assert.match(app, /DEMO_DURATION_MS = 30000/);
});

test("app includes one click ASCII and binary export handlers", () => {
  assert.match(app, /downloadAsciiButton\.addEventListener\("click", exportAsciiStl\)/);
  assert.match(app, /downloadBinaryButton\.addEventListener\("click", exportBinaryStl\)/);
});

test("app includes an in-page Bessel zero self test", () => {
  assert.match(app, /24 of 24 zeros verified/);
  assert.match(app, /worstError < 2e-12/);
});

test("app includes closed manifold validation before export", () => {
  assert.match(app, /validateManifold\(mesh\)/);
  assert.match(app, /activeMeshValidation\?\.closed/);
});
