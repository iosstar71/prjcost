// =============================================================================
// 큰 프로젝트 속도 재기 — node tools/measure_speed.js [--cpu 4] [--json 결과.json]
//  차세대 규모 시험 자료(tools/make_big_sample.js)를 브라우저 안 폴더(OPFS)에 넣어 열고
//  CPU 를 느리게 한 채(CDP Emulation.setCPUThrottlingRate, 기본 4배 = 느린 사무용 PC) 화면 전환 · 칸 고치기 · 저장 시간을 잰다
//  시간 = 동작 시작부터 다음 그림(requestAnimationFrame 뒤)까지 — 화면 배치 · 그리기 포함
// =============================================================================
"use strict";
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("child_process");
const fs = require("fs"), path = require("path"), net = require("net"), os = require("os");
const load = require("./tests/load.js");
const ROOT = load.ROOT;
const arg = (k, d) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const CPU = +arg("--cpu", 4);
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "prjcost-speed-"));
  execFileSync("node", [path.join(ROOT, "tools/make_big_sample.js"), tmp], { stdio: "ignore" });
  const big = fs.readFileSync(path.join(tmp, "PRJ-2026-NG01.xlsx")).toString("base64");
  const port = await freePort();
  const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  await new Promise(r => setTimeout(r, 900));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const out = {};
  try {
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(() => window.PC && PC.App && PC.App.S.calc);
    await page.evaluate(async b => {
      const root = await navigator.storage.getDirectory();
      for await (const [name] of root.entries()) await root.removeEntry(name, { recursive: true });
      const fh = await (await root.getDirectoryHandle("projects", { create: true })).getFileHandle("PRJ-2026-NG01.xlsx", { create: true });
      const w = await fh.createWritable(); await w.write(Uint8Array.from(atob(b), c => c.charCodeAt(0))); await w.close();
      await PC.Store.useHandle(root);
      await PC.App.afterConnect(true);
      await PC.App.openFile("PRJ-2026-NG01.xlsx");
      // 칸 고치기 = 칸을 눌러(큰 표는 글자 칸 → 입력칸) 값을 넣고 확정 (change)
      window.__edit = (path, v) => { let el = document.querySelector(`input[data-bind="${path}"]`); if (!el) { document.querySelector(`[data-lz="${path}"]`).focus(); el = document.activeElement; } el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
      window.__frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    }, big);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
    // 같은 순서를 --runs 번(기본 3) 되풀이해 가운데 값 (이 PC 의 다른 일 때문에 흔들리는 것을 줄임). 첫 번째 외주 탭 열기는 1회차 값
    const RUNS = +arg("--runs", 3), all = {};
    const time = async (label, fn, a) => {
      const ms = await page.evaluate(async ([src, x]) => { const f = eval(src); const t = performance.now(); await f(x); await __frame(); return Math.round(performance.now() - t); }, [fn.toString(), a]);
      (all[label] = all[label] || []).push(ms);
    };
    const tab = async id => PC.App.A.showTab(id), edit = async ([path, v]) => __edit(path, v);
    console.log(`CPU ${CPU}x — 차세대 규모 (내부 120 · 외주 380 · 경비 105 · 36개월), ${RUNS}회 가운데 값`);
    for (let k = 0; k < RUNS; k++) {
      const v = k % 2 ? "0.25" : "0.5";
      await time("tab overview", tab, "overview");
      await time(k ? "tab external" : "tab external (first)", tab, "external");
      await time("edit external MM", edit, ["external_labor.5.mm.2026-12", v]);
      await time("tab internal", tab, "internal");
      await time("edit internal MM", edit, ["internal_labor.5.mm.2026-12", v]);
      await time("tab expense (folded)", tab, "expense");
      await time("expense open all", async () => PC.App.A.toggleExpFoldAll(false));
      await time("edit expense amount", edit, ["general_expenses.3.total_input", k % 2 ? "13000000" : "12500000"]);
      await page.evaluate(() => PC.App.A.toggleExpFoldAll(true));
      await time("calc only", async () => { PC.Calc.calculateProjectCost(PC.App.S.proj, PC.App.S.master); });
      await time("save (build xlsx)", async () => { const b = await PC.Xlsx.build(PC.Workbook.projectSheets(PC.App.S.proj, PC.App.S.calc, [])); window.__size = b.size; });
    }
    for (const [label, a] of Object.entries(all)) {
      const m = a.slice().sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)];
      out[label] = m;
      console.log(`  ${label.padEnd(24)} ${(m / 1000).toFixed(2)} s   (${a.map(x => (x / 1000).toFixed(2)).join(" · ")})`);
    }
    await page.evaluate(() => PC.App.A.showTab("external"));
    out.saveKB = await page.evaluate(() => Math.round(__size / 1024));
    out.domNodes = await page.evaluate(() => document.getElementsByTagName("*").length);
    console.log(`  saved file ${out.saveKB} KB · DOM elements on external tab ${out.domNodes}`);
    if (errors.length) console.log("errors:", errors.slice(0, 5));
  } finally {
    await browser.close(); srv.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (arg("--json")) fs.writeFileSync(arg("--json"), JSON.stringify(out, null, 1));
})();
