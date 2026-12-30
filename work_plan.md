# PMG work plan

Use this checklist as the release record. Check items only after verification.

- [x] Inventory Git and storage. Original main 14a8701. Roaming profile SQLite v2 passed integrity check. No application localStorage calls found.
- [x] Phase 1 • Source checkpoint, generated files, lockfile, declared Electron, type checks and reproducible installation (#19).
- [x] Phase 2 • Transactional schema upgrade (#17), protected search and input (#16,34), review secret storage and exports. Add custom profile migration including database, backups, autosave and Chromium storage. Verify on disposable profiles before copying to the selected folder. Preserve original and verify contents and restart.
- [x] Phase 3 • Card sizing (#1–12). Flex height, adaptive scroll, saved dimensions, consistent minimums, column split, expandable values, isolated drag and wheel, collapse, auto-fit and history.
- [x] Phase 4 • Rows (#13,18,28–33). Shared state, clipboard fidelity, immediate typing, flush, bulk loading, atomic ordering, calendar alerts.
- [x] Phase 5 • Graph (#14,15,20–27). Durable workspace undo/redo, one snapshot per action, deletion, grid, shortcuts and load races.
- [x] Phase 6 • Typed interfaces, focused hooks, user-visible errors, automated regression suite and interactive Electron validation.
- [x] Phase 7 • Run all checks, build and smoke-test Windows NSIS installer, isolate release output, verify live migration and GitHub push.

## Verification record

- Phase 1 • Source checkpoint b239f5b. A clean npm ci installed 606 packages from the tracked lockfile and Electron 40.4.1 is declared. Frontend and backend TypeScript checks pass.
- Phase 2 • Original profile retained. Compared all six source tables against the migrated profile, excluding only the version change. Verified SQLite integrity, then confirmed the packaged app used the new profile and loaded matching totals. No profile data belongs in Git.
- Phase 3 • Packaged mouse tests covered automatic growth, scrolling, resize, reset, persistent width, collapse and reopen, column split and zoom isolation. Set the auto-fit threshold under Settings → Cards & Rows. Drag a row by its grip, drag a card by its header, and double-click a public value to edit multiple lines.
- Phase 4 • Verified rapid input, row drag order, rollback, deletion and append indexes, clipboard contents and highest date severity, focus refresh and rapid workspace switching. Date refresh runs at local midnight and on focus.
- Phase 5 • Verified snapped movement, single-step undo, deletion and recovery, independent workspace history, connected edges and redo after restart. Old incomplete graph snapshots are retained in the original profile. New history starts from the current database.
- Phase 6 • Run npm test for both compilers, a fresh unpacked Windows build, migration checks and Electron tests on temporary profiles. The migration test substitutes a folder picker and a controlled restart. It verifies localStorage, backup files and graph state on reopening.
- Storage • Settings → Storage & backup changes the entire profile. The small PMG-location.json pointer stays in the OS app data directory. Keep the selected drive available. The app keeps the old profile for recovery. Masking is visual only. Protect the profile, clipboard, history and backups as private files. Spreadsheet export omits secret values by default.

## PMG 1.1.0 release

- A fresh archive of cf81d5f passed npm ci and npm run build:win. Later commits only update tests and this document. GitHub main received the implementation and tests.
- Local Windows x64 setup and SHA-256 checksum are in release/Installer. The installer is unsigned. Generated releases and private profile data are excluded from source control.
- Verified the NSIS archive, extracted the embedded app-64.7z payload and ran the full Electron regression suite against its PMG.exe. The tests use temporary app profiles. No system installation or replacement of an existing installation was performed.
- After reopening the migrated profile, both databases passed integrity checks. All original records matched with only schema_version changing from 2 to 3.

## PMG 1.1.1 editing fix

- [x] Reproduced the caret moving to the end after inserting the first character in a row key.
- [x] Keep active row edits in sync with native typing while React Flow updates. Update Settings fields immediately before saving.
- [x] Passed both TypeScript checks, storage tests and the packaged Electron suite. Regression tests exercise mid-text insertion, selection replacement, Backspace and persistence in keys, values, multiline text, masked inputs and the row placeholder setting.
