const { spawnSync } = require("node:child_process");
const result = spawnSync(
  require("electron"),
  [require.resolve("./profile-test.cjs")],
  { stdio: "inherit", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } },
);
process.exitCode = result.status ?? 1;
