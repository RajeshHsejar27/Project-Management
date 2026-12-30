/* Launcher for the Electron main process in dev mode.
 *
 * Resolves the Vite dev-server port from the VITE_PORT env var (default 5173),
 * waits for Vite to come up on that exact URL, builds the Electron main
 * process, then starts Electron which loads the same port (see electron/main.ts).
 *
 * Replaces the old hardcoded "wait-on http://localhost:5173" so the whole dev
 * pipeline honours a custom port via:  set VITE_PORT=6000 && npm run dev
 */
"use strict";

const { spawn } = require("child_process");
const waitOn = require("wait-on");

const port = Number(process.env.VITE_PORT) || 5173;
const url = `http://localhost:${port}`;

function run(cmd, args) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { stdio: "inherit", shell: true });
    child.on("close", (code) => resolve(code));
    child.on("error", (err) => {
      console.error(`Failed to spawn ${cmd}:`, err);
      resolve(1);
    });
  });
}

(async () => {
  console.log(`[dev-electron] Waiting for Vite at ${url} ...`);
  try {
    await waitOn({ resources: [url], timeout: 120000, log: false, verbose: true });
  } catch (err) {
    console.error(`[dev-electron] Vite server not reachable at ${url}`, err);
    process.exit(1);
  }

  console.log("[dev-electron] Vite ready. Building Electron main process...");
  const buildCode = await run("npm", ["run", "build:electron"]);
  if (buildCode !== 0) {
    console.error("[dev-electron] Electron build failed.");
    process.exit(buildCode || 1);
  }

  console.log("[dev-electron] Starting Electron...");
  const electronCode = await run("electron", ["."]);
  process.exit(electronCode || 0);
})();
