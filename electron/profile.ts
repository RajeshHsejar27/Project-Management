import fs from "fs";
import path from "path";
import Database from "better-sqlite3";

export function verifyProfile(folder: string) {
  const db = new Database(path.join(folder, "database.sqlite"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    if (db.pragma("integrity_check", { simple: true }) !== "ok")
      throw Error("Database integrity check failed");
    for (const table of [
      "workspaces",
      "entities",
      "entity_rows",
      "relationships",
      "app_settings",
      "trash",
    ])
      db.prepare("SELECT count(*) FROM " + table).get();
  } finally {
    db.close();
  }
}

export function validateDestination(source: string, target: string) {
  const from = fs.realpathSync(source),
    to = fs.realpathSync(target);
  const rel = path.relative(from, to);
  if (
    !rel ||
    (!path.isAbsolute(rel) &&
      rel !== ".." &&
      !rel.startsWith(".." + path.sep)) ||
    fs.readdirSync(to).length
  )
    throw Error("Select an empty folder outside the current profile.");
}

// Called only at cold startup before Chromium opens its storage files.
export function copyProfile(source: string, target: string) {
  validateDestination(source, target);
  verifyProfile(source);
  function copy(from: string, to: string) {
    for (const item of fs.readdirSync(from, { withFileTypes: true })) {
      if (item.isSymbolicLink())
        throw Error("Profile contains a symbolic link");
      if (from === source && item.name === "PMG-location.json") continue;
      if (
        from === source &&
        /^(Singleton.*|Cache|Code Cache|GPUCache|Dawn.*Cache|Crashpad|lockfile|DevToolsActivePort)$/.test(
          item.name,
        )
      )
        continue;
      const src = path.join(from, item.name),
        dst = path.join(to, item.name);
      if (item.isDirectory()) {
        fs.mkdirSync(dst);
        copy(src, dst);
      } else {
        fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
        if (fs.statSync(src).size !== fs.statSync(dst).size)
          throw Error("Incomplete profile copy");
        const a = fs.openSync(src, "r"),
          b = fs.openSync(dst, "r");
        try {
          const left = Buffer.alloc(65536),
            right = Buffer.alloc(65536);
          let bytes;
          while ((bytes = fs.readSync(a, left)) > 0) {
            if (
              fs.readSync(b, right, 0, bytes, null) !== bytes ||
              !left.subarray(0, bytes).equals(right.subarray(0, bytes))
            )
              throw Error("Profile copy failed verification");
          }
        } finally {
          fs.closeSync(a);
          fs.closeSync(b);
        }
      }
    }
  }
  copy(source, target);
  verifyProfile(target);
}

export function saveLocation(file: string, current: string, pending?: string) {
  const temp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(temp, JSON.stringify({ current, pending }), { flag: "wx" });
  fs.renameSync(temp, file);
}

export function resolveProfile(file: string, fallback: string) {
  if (!fs.existsSync(file)) return fallback;
  const { current, pending } = JSON.parse(fs.readFileSync(file, "utf8"));
  verifyProfile(current);
  if (!pending) return current;
  saveLocation(file, current);
  copyProfile(current, pending);
  saveLocation(file, pending);
  return pending as string;
}
