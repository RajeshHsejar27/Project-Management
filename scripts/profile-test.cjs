const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os"),
  assert = require("node:assert/strict");
const { openDatabase } = require("../dist-electron/backend/database/database");
const {
  saveLocation,
  resolveProfile,
} = require("../dist-electron/electron/profile");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "pmg-profile-"));
const from = path.join(root, "original"),
  to = path.join(root, "new"),
  file = path.join(root, "config");
fs.mkdirSync(path.join(from, "Local Storage"), { recursive: true });
fs.writeFileSync(path.join(from, "Local Storage", "test"), "test");
fs.mkdirSync(to);
let db = openDatabase(path.join(from, "database.sqlite"));
db.exec(
  "ALTER TABLE entities DROP COLUMN width; ALTER TABLE entities DROP COLUMN height; ALTER TABLE entities DROP COLUMN split; UPDATE app_settings SET value='2' WHERE key='schema_version'; INSERT INTO entities (id,workspace_id,name,type) SELECT 'a',id,'hello','custom' FROM workspaces LIMIT 1",
);
db.close();
saveLocation(file, from, to);
assert.equal(resolveProfile(file, from), to);
assert.equal(resolveProfile(file, from), to);
assert.equal(
  fs.readFileSync(path.join(to, "Local Storage", "test"), "utf8"),
  "test",
);
db = openDatabase(path.join(to, "database.sqlite"));
assert.deepEqual(
  db.prepare("SELECT width,height,split,name FROM entities").get(),
  { width: null, height: null, split: null, name: "hello" },
);
db.close();
saveLocation(file, to, from);
assert.throws(() => resolveProfile(file, from), /empty folder/);
assert.equal(resolveProfile(file, from), to);
assert(fs.existsSync(path.join(from, "database.sqlite")));
console.log(
  "PASS profile copy, restart, migration, nonempty destination and fallback",
);
fs.rmSync(root, { recursive: true });
