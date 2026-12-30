const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "pmg-e2e-"));
const executablePath = path.resolve(
  process.argv[2] || "release/win-unpacked/PMG.exe",
);
const errors = [];
const target = fs.mkdtempSync(path.join(os.tmpdir(), "pmg-move-"));
async function run() {
  const app = await _electron.launch({
    executablePath,
    args: ["--user-data-dir=" + root],
    timeout: 20000,
  });
  try {
    const page = await app.firstWindow({ timeout: 15000 });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    page.on("dialog", async (d) => {
      console.log("dialog", d.message());
      errors.push(d.message());
      await d.dismiss();
    });
    await page.waitForFunction(() => window.profileAPI);
    assert.equal(await page.evaluate(() => window.profileAPI.path()), root);
    const goto = async (hash) => {
      await page.evaluate((h) => (location.hash = h), hash);
    };
    const cards = page.locator(".react-flow__node");
    const card = cards.first();
    const grip = card.locator(".card-grip").first();
    const keys = card.locator("input[placeholder=Key]");
    const values = card.locator("input[placeholder=Value]");
    const list = card.locator(".overflow-y-auto");
    const firstValue = list.locator("input").nth(1);
    const storage = () =>
      page.evaluate(async () => {
        const [entity] = await window.entityAPI.list();
        return {
          ...entity,
          rows: entity ? await window.entityRowAPI.list(entity.id) : [],
        };
      });
    await page.evaluate(async () => {
      await window.settingsAPI.set("snap_to_grid", "true");
      await window.settingsAPI.set("grid_size", "20");
      await window.settingsAPI.set("max_rows", "5");
    });
    await page.reload();
    await page.waitForTimeout(300);
    await goto("/graph");
    await page.getByText("+ Entity", { exact: true }).click();
    await keys.waitFor();
    await page.locator(".react-flow__controls-fitview").click();
    await page.waitForTimeout(400);
    for (let i = 0; i < 8; i++) {
      await keys.fill("K" + i);
      await values.fill("V" + i);
      await values.press("Enter");
      await page.waitForFunction(
        (i) => document.querySelectorAll("[role=separator]").length === i + 1,
        i,
      );
    }
    assert(await list.evaluate((el) => el.scrollHeight > el.clientHeight));
    console.log(
      "added rows and scrolled past auto-fit threshold",
      await card.boundingBox(),
    );
    await page.locator(".react-flow__controls-fitview").click();
    await page.waitForTimeout(400);
    await grip.click();
    const drag = async (locator, x, y) => {
      const r = await locator.boundingBox();
      assert(r);
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.mouse.down();
      await page.mouse.move(r.x + r.width / 2 + x, r.y + r.height / 2 + y, {
        steps: 12,
      });
      await page.mouse.up();
      await page.waitForTimeout(200);
    };
    const handle = card.locator(
      ".react-flow__resize-control.handle.bottom.right",
    );
    await handle.waitFor();
    await drag(handle, -340, -240);
    const min = await storage();
    assert(
      min.width >= 280 &&
        min.width <= 300 &&
        min.height >= 208 &&
        min.height <= 228,
    );
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(250);
    assert.equal((await storage()).width, null);
    await page.keyboard.press("Control+y");
    await page.waitForTimeout(250);
    assert.equal((await storage()).height, min.height);
    await grip.click();
    await handle.dblclick();
    await page.waitForTimeout(250);
    assert.equal((await storage()).height, null);
    console.log(
      "PASS minimum size, resize undo/redo and double-click auto-fit",
    );
    await drag(handle, 65, -110);
    const saved = await storage();
    console.log("resized", saved.width, saved.height, await card.boundingBox());
    assert(saved.width > 340 && saved.height >= 208);
    assert(await list.evaluate((el) => el.scrollHeight > el.clientHeight));
    await list.hover();
    const zoom = () =>
      page
        .locator(".react-flow__viewport")
        .evaluate((el) => el.style.transform);
    const before = await zoom();
    await page.mouse.wheel(0, -400);
    await page.waitForTimeout(200);
    assert.equal(await zoom(), before);
    await card.getByText("Hide Rows").click();
    await card.getByText("Show Rows").click();
    await list.hover();
    await page.mouse.wheel(0, 300);
    await page.waitForTimeout(200);
    assert(await list.evaluate((el) => el.scrollTop > 0));
    assert.equal(await zoom(), before);
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(200);
    await drag(card.locator("[role=separator]").first(), 35, 0);
    assert((await storage()).split > 40);
    const initialX = (await storage()).position_x;
    await drag(grip, 60, 0);
    assert.notEqual((await storage()).position_x, initialX);
    assert.equal((await storage()).position_x % 20, 0);
    assert.equal((await storage()).position_y % 20, 0);
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(200);
    assert.equal((await storage()).position_x, initialX);
    await list
      .locator("[draggable=true]")
      .first()
      .dragTo(list.locator("[draggable=true]").nth(2));
    await page.waitForTimeout(150);
    assert.deepEqual(
      (await storage()).rows.slice(0, 3).map((r) => r.row_key),
      ["K1", "K2", "K0"],
    );
    async function checkCaret(field, initial, offset) {
      await field.fill(initial);
      await field.evaluate((el, pos) => el.setSelectionRange(pos, pos), offset);
      await field.pressSequentially("abc", { delay: 15 });
      await page.waitForTimeout(300);
      assert.equal(
        await field.inputValue(),
        initial.slice(0, offset) + "abc" + initial.slice(offset),
      );
      assert.equal(await field.evaluate((el) => el.selectionStart), offset + 3);
      await field.press("Shift+ArrowLeft");
      await field.press("X");
      assert.equal(
        await field.inputValue(),
        initial.slice(0, offset) + "abX" + initial.slice(offset),
      );
      await field.press("Backspace");
      assert.equal(await field.evaluate((el) => el.selectionStart), offset + 2);
      await field.press("Tab");
    }
    await checkCaret(list.locator("input").first(), "Key", 1);
    await checkCaret(firstValue, "Value", 2);
    assert.equal((await storage()).rows[0].row_key, "Kabey");
    assert.equal((await storage()).rows[0].row_value, "Vaablue");
    await firstValue.dblclick();
    await checkCaret(list.locator("textarea"), "line\ntwo", 6);
    assert.equal((await storage()).rows[0].row_value, "line\ntabwo");
    console.log("PASS mid-text typing, selection replacement and backspace");
    await firstValue.dblclick();
    await list.locator("textarea").fill("long\nvalue");
    await list.locator("textarea").press("Tab");
    await page.waitForTimeout(100);
    assert.equal((await storage()).rows[0].row_value, "long\nvalue");
    console.log("PASS movement, single-step undo, row reorder and multiline");
    await firstValue.focus();
    await firstValue.press("Control+z");
    assert.equal(await cards.count(), 1);
    await firstValue.fill("new");
    await firstValue.pressSequentially(" value", { delay: 7 });
    await firstValue.press("Tab");
    await grip.click();
    assert.equal((await storage()).rows[0].row_value, "new value");
    await page.keyboard.press("Control+c");
    await page.keyboard.press("Control+v");
    await cards.nth(1).waitFor();
    await page.waitForTimeout(300);
    assert.equal(
      await cards.nth(1).locator(".overflow-y-auto input").nth(1).inputValue(),
      "new value",
    );
    await page.keyboard.press("Control+z");
    await cards.nth(1).waitFor({ state: "detached" });
    assert.equal(
      (await page.evaluate(() => window.entityAPI.list())).length,
      1,
    );
    await page.keyboard.press("Control+y");
    await cards.nth(1).waitFor();
    await page.keyboard.press("Control+z");
    await cards.nth(1).waitFor({ state: "detached" });
    await page.reload();
    await keys.waitFor();
    assert.equal(await firstValue.inputValue(), "new value");
    assert.equal(
      await card.evaluate((el) => parseFloat(el.style.width)),
      saved.width,
    );
    console.log(
      "PASS resize, scrolling, split, typing, copy/paste, durable undo/redo",
    );
    await grip.click();
    await page.keyboard.press("Delete");
    await cards.waitFor({ state: "detached" });
    await page.keyboard.press("Control+z");
    await keys.waitFor();
    assert.equal((await storage()).rows.length, 8);
    await grip.click();
    await page.keyboard.press("Control+x");
    await cards.waitFor({ state: "detached" });
    await page.keyboard.press("Control+v");
    await keys.waitFor();
    assert.equal((await storage()).rows[0].row_value, "new value");
    assert.equal((await storage()).width, saved.width);
    console.log("PASS cut and paste with layout and edited rows");
    await card.getByText("Auto-fit").click();
    await page.waitForTimeout(200);
    assert.equal((await storage()).height, null);
    await keys.fill("Private");
    await values.fill("SensitiveTest");
    await card.locator("[title=Public]").click();
    assert.equal(await values.getAttribute("type"), "password");
    await values.press("Enter");
    await page.waitForFunction(
      () => document.querySelectorAll("[role=separator]").length === 9,
    );
    await page.evaluate(async () => {
      const [card] = await window.entityAPI.list();
      const api = window.entityRowAPI;
      const rows = await api.list(card.id);
      await api.delete(rows[3].id);
      const next = await api.create(
        card.id,
        "Deadline",
        "2099-01-01",
        3,
        false,
      );
      await api.create(card.id, "Due", "2000-01-01", 3, false);
      if (next.order_index !== 9) throw Error("duplicate order index");
      const ids = (await api.list(card.id)).map((r) => r.id);
      try {
        await api.reorder(card.id, [...ids.slice(1), "missing"]);
        throw Error("accepted invalid order");
      } catch (e) {
        if (!String(e).includes("another card")) throw e;
      }
      if ((await api.list(card.id)).map((r) => r.id).join() !== ids.join())
        throw Error("partial reorder");
      await api.update(
        next.id,
        "Deadline",
        new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10),
        false,
      );
    });
    await page.reload();
    await card.locator('[title^="expired:"]').waitFor();
    console.log(
      "PASS date severity, grid, unique row indexes, reorder rollback",
    );
    const file = path.join(root, "export.xlsx");
    await app.evaluate(({ dialog }, file) => {
      dialog.showSaveDialog = async () => ({ filePath: file, canceled: false });
      dialog.showMessageBox = async () => ({ response: 0 });
    }, file);
    await page.evaluate(() => window.dataAPI.exportCards());
    const workbook = require("xlsx").readFile(file);
    const content = JSON.stringify(workbook.Sheets);
    assert(content.includes("Private") && !content.includes("SensitiveTest"));
    console.log("PASS default spreadsheet export omits masked values");
    const masked = list.locator("input[type=password]").first();
    await checkCaret(masked, "SensitiveTest", 4);
    await masked.fill("SensitiveTest");
    await masked.press("Tab");
    await goto("/search");
    await page
      .getByPlaceholder("Search cards, keys, values...")
      .fill("SensitiveTest");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    await page.getByText(/No results found/).waitFor();
    await page
      .getByPlaceholder("Search cards, keys, values...")
      .fill("Private");
    await page.keyboard.press("Enter");
    await page.getByText(/••••/).waitFor();
    assert(
      !(await page
        .locator("body")
        .innerText()
        .then((s) => s.includes("SensitiveTest") && s.includes("Private"))),
    );
    await goto("/settings");
    await page.getByText("Cards & Rows").click();
    await checkCaret(page.locator("input[type=text]").last(), "Label", 2);
    assert.equal(
      await page.evaluate(() => window.settingsAPI.get("row_placeholder")),
      "Laabbel",
    );
    await page.evaluate(() => window.settingsAPI.set("row_placeholder", "Key"));
    console.log("PASS masked and settings field caret");
    await page.getByText("Storage & backup").click();
    await page.getByText("Back up now").click();
    await page
      .getByText(/backup-\d+\.db/)
      .first()
      .waitFor();
    console.log(
      "PASS auto-fit, secret entry, search, profile settings and backup",
    );
    await page.evaluate(async () => {
      const [filename] = await window.backupAPI.list();
      const [card] = await window.entityAPI.list();
      await window.entityAPI.delete(card.id);
      await window.backupAPI.restore(filename);
      if ((await window.entityAPI.list()).length !== 1)
        throw Error("restore failed");
      const ws = await window.workspaceAPI.create("Second");
      const a = await window.entityAPI.create(ws.id, "A", "project");
      const b = await window.entityAPI.create(ws.id, "B", "custom");
      await window.relationshipAPI.create(a.id, b.id, "link");
      await window.entityAPI.history(ws.id, 0);
      await window.entityAPI.delete(a.id);
      await window.entityAPI.history(ws.id, 0);
      if ((await window.relationshipAPI.list()).length)
        throw Error("orphan link");
      await window.entityAPI.history(ws.id, -1);
      if (
        (await window.relationshipAPI.list()).length !== 1 ||
        (await window.entityAPI.list()).length !== 3
      )
        throw Error("link undo");
      await window.entityAPI.history(ws.id, 1);
      if ((await window.entityAPI.list(card.workspace_id)).length !== 1)
        throw Error("history isolation failed");
      await window.entityAPI.history(ws.id, -1);
      localStorage.setItem("pmg-test", "retained");
    });
    await goto("/graph");
    await page.reload();
    await card.locator('[title^="expired:"]').waitFor();
    await page.evaluate(() => {
      const RealDate = window.Date;
      window.Date = class extends RealDate {
        constructor(...args) {
          super(...(args.length ? args : ["2000-01-01T12:00:00"]));
        }
      };
      window.dispatchEvent(new Event("focus"));
    });
    await card.locator('[title^="urgent: 0d"]').waitFor();
    await page.reload();
    await card.locator('[title^="expired:"]').waitFor();
    const wsA = page.getByText("Default Workspace", { exact: true }).first();
    const wsB = page.getByText("Second", { exact: true }).first();
    await wsB.click();
    await wsA.click();
    await wsB.click();
    await cards.nth(1).waitFor();
    await page.waitForTimeout(200);
    assert.equal(await cards.count(), 2);
    assert.equal(await page.locator(".react-flow__edge").count(), 1);
    await wsA.click();
    await cards.nth(1).waitFor({ state: "detached" });
    await card.locator('[title^="expired:"]').waitFor();
    console.log("PASS focus refresh and rapid workspace switching");
    assert.deepEqual(errors, []);
    await app.evaluate(({ app, dialog }, target) => {
      dialog.showOpenDialog = async () => ({
        filePaths: [target],
        canceled: false,
      });
      app.relaunch = () => {};
      const quit = app.quit;
      app.quit = () => {
        app.quit = quit;
      };
    }, target);
    await page.evaluate(() => window.profileAPI.move());
  } finally {
    await app.close();
  }
  const reopened = await _electron.launch({
    executablePath,
    args: ["--user-data-dir=" + root],
    timeout: 20000,
  });
  try {
    const page = await reopened.firstWindow({ timeout: 15000 });
    await page.waitForFunction(() => window.profileAPI);
    assert.equal(await page.evaluate(() => window.profileAPI.path()), target);
    assert.equal(
      await page.evaluate(() => localStorage.getItem("pmg-test")),
      "retained",
    );
    assert.equal(
      await page.evaluate(() => window.entityAPI.list().then((l) => l.length)),
      3,
    );
    assert.equal(
      await page.evaluate(() => window.backupAPI.list().then((l) => l.length)),
      2,
    );
    assert.equal(
      await page.evaluate(async () => {
        const w = (await window.workspaceAPI.list()).find(
          (w) => w.name === "Second",
        );
        return window.entityAPI.history(w.id, 1);
      }),
      true,
    );
    assert.equal(
      await page.evaluate(() =>
        window.relationshipAPI.list().then((l) => l.length),
      ),
      0,
    );
    console.log(
      "PASS restore, workspace isolation, edges, restart, durable redo, profile migration and localStorage",
    );
  } finally {
    await reopened.close();
  }
  fs.rmSync(target, { recursive: true, force: true, maxRetries: 3 });
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
