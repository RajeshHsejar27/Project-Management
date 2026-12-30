import fs from "fs";
import path from "path";
import { app } from "electron";

function getBackupDir() {
  return path.join(app.getPath("userData"), "backups");
}

function getDBPath() {
  return path.join(app.getPath("userData"), "database.sqlite");
}

export function listBackups() {
  const dir = getBackupDir();
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".db"))
    .sort()
    .reverse();
}

import { closeDatabase, getDB, openDatabase } from "../database/database";
export function restoreBackup(filename: string) {
  if (!listBackups().includes(filename)) throw Error("Invalid backup");
  const backupPath = path.join(getBackupDir(), filename);
  const dbPath = getDBPath();
  if (!fs.existsSync(backupPath)) throw new Error("Backup not found");
  const staging = dbPath + ".restore-" + Date.now();
  fs.copyFileSync(backupPath, staging, fs.constants.COPYFILE_EXCL);
  const candidate = openDatabase(staging);
  try {
    if (candidate.pragma("integrity_check", { simple: true }) !== "ok")
      throw Error("Backup integrity check failed");
  } finally {
    candidate.close();
  }
  getDB()
    .prepare("VACUUM INTO ?")
    .run(path.join(getBackupDir(), "before-restore-" + Date.now() + ".db"));
  closeDatabase();
  fs.renameSync(staging, dbPath);
  getDB();
  console.log("Backup restored:", filename);
}
