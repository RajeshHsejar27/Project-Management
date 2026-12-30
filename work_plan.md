# PMG work plan

Use this checklist as the release record. Check items only after verification.

- [x] Inventory Git and storage. Original main 14a8701. Roaming/pmg SQLite v2 passed integrity check. Baseline counts 20 workspaces, 20 cards, 90 rows, 2 links, 18 trash entries and 46 settings. No application localStorage calls found.
- [ ] Phase 1 • Source checkpoint, generated files, lockfile, declared Electron, type checks and reproducible installation (#19).
- [ ] Phase 2 • Transactional schema upgrade (#17), protected search and input (#16,34), review secret storage and exports. Add custom profile migration including database, backups, autosave and Chromium storage. Verify on disposable profiles before copying to D:\Resources\PMG. Preserve original and verify contents and restart.
- [ ] Phase 3 • Card sizing (#1–12). Flex height, adaptive scroll, saved dimensions, consistent minimums, column split, expandable values, isolated drag and wheel, collapse, auto-fit and history.
- [ ] Phase 4 • Rows (#13,18,28–33). Shared state, clipboard fidelity, immediate typing, flush, bulk loading, atomic ordering, calendar alerts.
- [ ] Phase 5 • Graph (#14,15,20–27). Durable workspace undo/redo, one snapshot per action, deletion, grid, shortcuts and load races.
- [ ] Phase 6 • Typed interfaces, focused hooks, user-visible errors, automated regression suite and interactive Electron validation.
- [ ] Phase 7 • Run all checks, build and smoke-test Windows NSIS installer, isolate release output, verify live migration and GitHub push.
