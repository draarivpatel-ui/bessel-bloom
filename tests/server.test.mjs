import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { request } from "node:http";
import { fileURLToPath } from "node:url";

const serverPath = fileURLToPath(new URL("../serve.mjs", import.meta.url));

function rawRequest(port, path) {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: "GET" }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        resolve({ statusCode: response.statusCode, body });
      });
    });
    req.on("error", reject);
    req.end();
  });
}

async function waitForServer(port, child) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`server exited early with code ${child.exitCode}`);
    }
    try {
      const response = await rawRequest(port, "/");
      if (response.statusCode === 200) {
        return;
      }
    } catch (error) {
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("server did not start in time");
}

test("local server rejects encoded traversal outside the document root", async (t) => {
  const port = 49337;
  const child = spawn(process.execPath, [serverPath], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  t.after(async () => {
    child.kill();
    await Promise.race([
      once(child, "exit"),
      new Promise((resolve) => setTimeout(resolve, 1000))
    ]);
  });

  await waitForServer(port, child);
  const normal = await rawRequest(port, "/package.json");
  assert.equal(normal.statusCode, 200);
  assert.match(normal.body, /besselbloom/);

  const encoded = await rawRequest(port, "/%2e%2e%2flissajous-loom%2fpackage.json");
  assert.equal(encoded.statusCode, 403);
  assert.doesNotMatch(encoded.body, /lissajousloom/);
});
