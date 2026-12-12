// =============================================================================
// 화면 시험 (브라우저, 약 20초) — node tools/tests/e2e/run_e2e.js [--shots <폴더>]
//  실제 폴더 대신 브라우저 안의 폴더(OPFS)를 연결해 저장 · 열기 · 지우기 · 백업 · 올리기를 시험한다
//  예전 v4 프로그램으로 만든 파일(tools/tests/fixtures/v4_project.xlsx)을 열어 같은 원가가 나오는지도 본다
// =============================================================================
"use strict";
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("child_process");
const fs = require("fs"), path = require("path"), net = require("net");

const load = require("../load.js");
const ROOT = load.ROOT;
const shotDir = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : "";
const results = [];
const check = (name, ok, detail) => { results.push(ok); console.log(`  [${ok ? "PASS" : "FAIL"}] ${name}${ok || !detail ? "" : "  -- " + detail}`); };
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const b64 = f => fs.readFileSync(f).toString("base64");
const FIX = JSON.parse(fs.readFileSync(path.join(load.TESTS, "fixtures/sample_v1013.json"), "utf8"));

(async () => {
  const port = await freePort();
  const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  await new Promise(r => setTimeout(r, 900));
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  try {
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(() => window.PC && PC.App && PC.App.S.calc);
    check("Opens with no errors; asks to connect a folder", await page.isVisible("#noticeBox") && (await page.textContent("#noticeBox")).includes("폴더"));

    // 브라우저 안의 폴더(OPFS)에 예전 data 폴더 모양으로 파일을 넣고 연결
    await page.evaluate(async ([master, v4]) => {
      const root = await navigator.storage.getDirectory();
      for await (const [name] of root.entries()) await root.removeEntry(name, { recursive: true });
      const data = await root.getDirectoryHandle("data", { create: true });
      const put = async (dir, name, b) => { const fh = await (await data.getDirectoryHandle(dir, { create: true })).getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(Uint8Array.from(atob(b), c => c.charCodeAt(0))); await w.close(); };
      await put("master", "master_rates.xlsx", master);
      await put("projects", "PRJ-V4-OLD.xlsx", v4);
      await PC.Store.useHandle(root);
      await PC.App.afterConnect(true);
    }, [b64(path.join(ROOT, "data/master/master_rates.xlsx")), b64(path.join(ROOT, "tools/tests/fixtures/v4_project.xlsx"))]);
    check("Connecting the app folder uses its data/ folder (old v4 layout) and lists the projects", (await page.textContent("#folderChip")).includes("/data") && (await page.$$eval("#projectSelect option", o => o.map(x => x.value))).includes("PRJ-V4-OLD.xlsx"));

    // v4 파일 열기 → 인건비 · 경비는 v4 와 같고, 예전 비율 방식 인비례 경비는 빠짐 (열 때 알림)
    await page.selectOption("#projectSelect", "PRJ-V4-OLD.xlsx");
    await page.waitForFunction(() => PC.App.S.file === "PRJ-V4-OLD.xlsx");
    await page.waitForSelector(".dialog");
    const note = await page.textContent(".dialog");
    await page.click('.dialog button[data-id="ok"]');
    const s1 = await page.evaluate(() => PC.App.S.calc.summary);
    check("A v4 file opens: old ratio overhead and the promotion rate dropped with one notice (internal 36,000,000 at the base rate · external 22,500,000)", s1.breakdown.internal_labor === 36000000 && s1.breakdown.external_labor === 22500000 && s1.total_cost === 64500000 && note.includes("기준금액") && note.includes("승진 단가(홍길동 2026-06 8,000,000원)"), JSON.stringify(s1.breakdown) + " " + note.slice(0, 160));

    // 입력 → 저장 안 됨 표시 → Ctrl+S → 백업 · 다시 열면 그대로
    await page.click('[data-act="showTab"][data-args*="internal"]');
    const cell = page.locator('input[data-bind="internal_labor.0.mm.2026-05"]');
    await cell.fill("1"); await cell.press("Tab");
    await page.waitForFunction(() => PC.App.S.calc.summary.breakdown.internal_labor === 39600000, null, { timeout: 3000 }).catch(() => {});
    const ed = await page.evaluate(() => ({ state: document.getElementById("saveState").textContent, internal: PC.App.S.calc.summary.breakdown.internal_labor, focus: document.activeElement.dataset.bind || document.activeElement.tagName }));
    check("Editing a month MM recalculates at once and marks the project unsaved; Tab moves to the next month", ed.state.includes("저장 안 됨") && ed.internal === 39600000 && ed.focus === "internal_labor.0.mm.2026-06", JSON.stringify(ed));
    const cnt = await page.evaluate(() => ({ state: document.getElementById("saveState").textContent, badge: (document.querySelector("#btnSave .save-cnt") || {}).textContent || "" }));
    check("Unsaved changes show their count on the save state and the save button", cnt.state.includes("1건") && cnt.badge === "1", JSON.stringify(cnt));
    const [help] = await Promise.all([page.waitForEvent("popup"), page.click('#panel .panel-head [data-act="openHelp"]')]);
    await help.waitForLoadState("domcontentloaded").catch(() => {});
    check("The ? in a screen head opens the manual at that screen's section", /manual\/index\.html#labor$/.test(help.url()) && !!(await help.$("#labor")), help.url());
    await help.close(); await page.bringToFront();
    await page.keyboard.press("Control+s");
    await page.waitForFunction(() => !document.getElementById("saveState").classList.contains("dirty"));
    const after = await page.evaluate(async () => {
      const d = PC.Store.dir, names = async dir => { const o = []; for await (const [n] of dir.entries()) o.push(n); return o; };
      const backups = (await names(await d.getDirectoryHandle("backups"))).filter(n => n.endsWith(".xlsx"));
      await PC.App.setProject(PC.Model.newProject(PC.App.S.master), null, null);
      await PC.App.openFile("PRJ-V4-OLD.xlsx");
      const wb = await PC.Xlsx.read(await (await (await d.getDirectoryHandle("projects")).getFileHandle("PRJ-V4-OLD.xlsx")).getFile());
      return { backups, mm: PC.App.S.proj.internal_labor[0].mm["2026-05"], audit: wb.sheet("99_Audit_Log").rows.length, sheets: wb.sheets.map(s => s.name) };
    });
    check("Ctrl+S saves: previous file copied to backups, the change is there after reopening, save history grows", after.backups.length === 1 && after.mm === 1 && after.audit === 3, JSON.stringify(after));
    check("Saved file keeps the v4 sheet layout (01…07, 08_Versions added, 99_Audit_Log, State_Master)", after.sheets.join() === "01_Project_Info,02_Project_Settings,03_Internal_Labor,04_External_Labor,05_Expenses,06_Phases,07_Estimate,08_Versions,99_Audit_Log,00_Export_Meta,11_Summary,12_Ref_Master,13_Staff_Monthly,14_Cost_Monthly,15_Dept_PnL,State_Master", after.sheets.join());

    // 다른 곳(Excel)에서 먼저 바뀌면 저장 전에 알림
    await page.evaluate(async () => {
      const fh = await (await PC.Store.dir.getDirectoryHandle("projects")).getFileHandle("PRJ-V4-OLD.xlsx");
      const f = await fh.getFile(); const buf = await f.arrayBuffer();
      await new Promise(r => setTimeout(r, 1100));
      const w = await fh.createWritable(); await w.write(buf); await w.close();
      PC.App.S.proj.client_name = "변경"; PC.App.render();
    });
    await page.keyboard.press("Control+s");
    await page.waitForSelector(".dialog");
    check("A file changed elsewhere after opening is not overwritten silently (asks: reload / overwrite)", (await page.textContent(".dialog")).includes("바뀌었습니다"));
    await page.click('.dialog button[data-id="force"]');
    await page.waitForFunction(() => !document.getElementById("saveState").classList.contains("dirty"));

    // 새 프로젝트 → 데모 → 저장 → 목록 · 지우기
    await page.evaluate(() => PC.App.A.toggleFeature("costAdj"));   // 복사할 프로젝트의 사용 기능 하나를 켜 저장 → 새 프로젝트 창의 처음 값
    await page.keyboard.press("Control+s");
    await page.click('.dialog button[data-id="force"]', { timeout: 1500 }).catch(() => {});   // 바로 앞 시험의 덮어쓰기 뒤라 다시 물을 수 있음
    await page.waitForFunction(() => !document.getElementById("saveState").classList.contains("dirty"));
    const srcGrades = await page.evaluate(() => PC.App.S.proj.settings.internal_grades.map(g => g.grade).join());
    await page.click('[data-act="newProject"]');
    // 저장한 프로젝트가 있으면 설정을 복사할지 물음 — 방금 저장한 파일을 고름
    await page.waitForSelector(".overlay select", { timeout: 3000 });
    const srcOpts = await page.$$eval(".overlay select option", o => o.map(x => x.value));
    const fBlank = await page.$$eval('.overlay input[type="checkbox"][data-key^="f_"]', o => o.map(x => x.checked));
    const srcPick = srcOpts.find(v => /PRJ-V4-OLD/.test(v)) || srcOpts[1];
    await page.selectOption(".overlay select", srcPick);
    const fSrc = await page.evaluate(async f => { const x = (await PC.Store.readSettingsSource(f)).features; return PC.Model.FEATURE_IDS.map(k => !!x[k]); }, srcPick);
    await page.waitForFunction(w => [...document.querySelectorAll('.overlay input[type="checkbox"][data-key^="f_"]')].map(x => x.checked).join() === w.join(), fSrc, { timeout: 3000 }).catch(() => {});
    const fForm = await page.$$eval('.overlay input[type="checkbox"][data-key^="f_"]', o => o.map(x => x.checked));
    await page.click('.overlay button[data-id="ok"]');
    await page.waitForFunction(() => !document.querySelector(".overlay") && PC.App.S.file === null, null, { timeout: 3000 }).catch(() => {});
    const newGrades = await page.evaluate(() => PC.App.S.proj.settings.internal_grades.map(g => g.grade).join());
    const fNew = await page.evaluate(() => PC.Model.FEATURE_IDS.map(k => !!PC.App.S.proj.features[k]));
    check("New project window: 6 feature checkboxes, all off at first; picking a project to copy sets them to that project's choices",
      fBlank.length === 6 && !fBlank.some(Boolean) && fSrc.some(Boolean) && fForm.join() === fSrc.join() && fNew.join() === fSrc.join(), JSON.stringify({ fBlank, fSrc, fForm, fNew }));
    check("New project can start from another project's settings", srcOpts.length >= 2 && newGrades === srcGrades && !!newGrades, JSON.stringify({ srcOpts, srcGrades, newGrades }));
    // 데모 채우기는 기준정보 > 기본값 · 데모
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "forms");
    // 시험 자료는 고정 파일(sample_v1013.json) — 화면 샘플이 바뀌어도 시험이 흔들리지 않게
    await page.evaluate(fix => { const P = PC.Model.normalize(fix.project, PC.App.S.master); return PC.App.setProject(P, null, null); }, FIX);
    await page.click('[data-act="showTab"][data-args*="info"]');
    const demo = await page.evaluate(() => PC.App.S.calc.summary);
    check("Test project (fixed fixture): same figures as the v4 demo (revenue 240,000,000)", demo.revenue === 240000000 && demo.total_cost > 0, JSON.stringify(demo));
    // 금액 칸: 쉼표로 보이고, 쉼표를 넣어 입력해도 숫자로 읽음
    const rev = page.locator('input[data-bind="contract_revenue"]');
    const shown = await rev.inputValue();
    await rev.fill("250,000,000"); await rev.press("Tab");
    await page.waitForFunction(() => PC.App.S.proj.contract_revenue === 250000000, null, { timeout: 3000 }).catch(() => {});
    const typed = await page.evaluate(() => ({ v: PC.App.S.proj.contract_revenue, shown: document.querySelector('input[data-bind="contract_revenue"]').value }));
    check("Money fields show thousands separators and accept typed commas", shown === "240,000,000" && typed.v === 250000000 && typed.shown === "250,000,000", JSON.stringify({ shown, typed }));
    await rev.fill("240000000"); await rev.press("Tab");

    // ---- 인력 표를 엑셀처럼 ----
    await page.click('[data-act="showTab"][data-args*="internal"]');
    const B = b => `[data-bind="${b}"]`, focused = () => page.evaluate(() => document.activeElement.dataset.bind || document.activeElement.dataset.new || document.activeElement.tagName);
    // 화살표 · Enter 이동 (헤드리스 크롬은 키를 가끔 늦게 넘겨 줘서 한 번 더 시도)
    const navOnce = async () => {
      await page.focus(B("internal_labor.0.mm.2026-01")); await page.waitForTimeout(80);
      await page.keyboard.press("ArrowDown"); await page.waitForTimeout(30); const a1 = await focused();
      await page.keyboard.press("ArrowRight"); await page.waitForTimeout(30); const a2 = await focused();
      await page.keyboard.press("Enter"); await page.waitForTimeout(30); const a3 = await focused();
      return [a1, a2, a3];
    };
    let nav = await navOnce();
    if (nav.join() !== "internal_labor.1.mm.2026-01,internal_labor.1.mm.2026-02,internal_labor") nav = await navOnce();
    const [f1, f2, f3] = nav;
    check("Arrow keys and Enter move between cells like a spreadsheet (Enter on the last person goes to the blank new row)", f1 === "internal_labor.1.mm.2026-01" && f2 === "internal_labor.1.mm.2026-02" && f3 === "internal_labor", JSON.stringify([f1, f2, f3]));   // 마지막 사람 줄에서 Enter → 새 줄(이름 칸)
    const paste = (sel, text) => page.evaluate(([s2, t]) => { const el = document.querySelector(s2); el.focus(); const dt = new DataTransfer(); dt.setData("text/plain", t); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, [sel, text]);
    // 엑셀에서 복사한 여러 줄 (성명 · 역할 · 등급) 을 새 줄에 붙여넣기 → 인력 2명 추가, 없는 등급은 빨갛게
    await paste('input[data-new="internal_labor"]', "PMO\t\t개발\t박신규\t책임\r\n\t\tQA\t최추가\t없는등급\r\n");
    await page.waitForFunction(() => PC.App.S.proj.internal_labor.length === 4, null, { timeout: 3000 }).catch(() => {});
    const pv = await page.evaluate(() => ({ rows: PC.App.S.proj.internal_labor.map(r => [r.name, r.role, r.area, r.grade, r.base_rate]), invalid: document.querySelectorAll("select.invalid").length }));
    check("Pasting rows copied from Excel in the cost-detail column order (area · system · role · name · grade) adds people; grade sets the rate; unknown grade in red", pv.rows.length === 4 && pv.rows[2].join() === "박신규,개발,PMO,책임,7200000" && pv.rows[3][3] === "없는등급" && pv.invalid === 1, JSON.stringify(pv));
    // 머리글째 붙여넣기: 머리글 이름(성명 · 월)으로 열을 맞춤
    await paste(B("internal_labor.2.name"), "성명\t2026-02\t2026-03\n박신규\t0.5\t0.75");
    await page.waitForFunction(() => PC.App.S.proj.internal_labor[2].mm["2026-03"] === 0.75, null, { timeout: 3000 }).catch(() => {});
    const hv = await page.evaluate(() => PC.App.S.proj.internal_labor[2].mm);
    check("Pasting with a header row maps columns by header name (month columns)", hv["2026-02"] === 0.5 && hv["2026-03"] === 0.75, JSON.stringify(hv));
    // Ctrl+R 오른쪽 채우기 → Ctrl+Z 되돌리기 → Ctrl+Y 다시
    const before = await page.evaluate(() => JSON.stringify(PC.App.S.proj.internal_labor[3].mm));
    await page.fill(B("internal_labor.3.mm.2026-02"), "0.3");
    await page.keyboard.press("Control+r");
    await page.waitForFunction(() => PC.App.S.proj.internal_labor[3].mm["2026-06"] === 0.3, null, { timeout: 3000 }).catch(() => {});
    const filled = await page.evaluate(() => PC.App.S.proj.internal_labor[3].mm);
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Control+z");
    const undone = await page.evaluate(() => JSON.stringify(PC.App.S.proj.internal_labor[3].mm));
    await page.keyboard.press("Control+y");
    const redone = await page.evaluate(() => PC.App.S.proj.internal_labor[3].mm["2026-06"]);
    check("Ctrl+R fills the month to the right; Ctrl+Z undoes it, Ctrl+Y redoes", ["2026-02", "2026-03", "2026-04", "2026-05", "2026-06"].every(m => filled[m] === 0.3) && undone === before && redone === 0.3, JSON.stringify({ filled, undone, before, redone }));
    // 새 줄에 이름을 치고 Enter → 한 줄 추가, 그 줄의 다음 칸(직급)으로
    await page.fill('input[data-new="internal_labor"]', "정신입");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => PC.App.S.proj.internal_labor.length === 5, null, { timeout: 3000 }).catch(() => {});
    check("Typing a name in the blank last row adds a person (name column) and moves to the next cell (직급)", (await page.evaluate(() => PC.App.S.proj.internal_labor[4].name)) === "정신입" && (await focused()) === "internal_labor.4.grade", await focused());
    await page.evaluate(() => { while (PC.App.S.proj.internal_labor.length > 2) PC.App.S.proj.internal_labor.pop(); PC.App.render(); });

    // 총 MM: 달별 MM 을 고치면 합으로 바뀜 / 기간을 골라 배분 (기간 밖은 0) / 기준정보 순서로 줄 세우기
    await page.selectOption(B("internal_labor.1.area"), "개발");
    await page.fill(B("internal_labor.1.mm.2026-06"), "0.5"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector('[data-bind="internal_labor.1.target_mm"]').value === "5.00", null, { timeout: 3000 }).catch(() => {});
    const tm1 = await page.evaluate(() => [PC.App.S.proj.internal_labor[1].target_mm, document.querySelector('[data-bind="internal_labor.1.target_mm"]').value]);
    await page.locator('[data-act="distributeRange"]').nth(1).click();
    await page.waitForSelector(".dialog-form");
    await page.selectOption('.dialog [data-key="from"]', "2026-03"); await page.selectOption('.dialog [data-key="to"]', "2026-05");
    await page.fill('.dialog [data-key="mm"]', "2.4");
    await page.click('.dialog button[data-id="ok"]');
    const dr = await page.evaluate(() => { const r = PC.App.S.proj.internal_labor[1]; return { mm: ["2026-01", "2026-03", "2026-04", "2026-05", "2026-06"].map(m => r.mm[m] || 0), total: r.target_mm }; });
    check("Total MM follows the monthly plan; distributing over a chosen period fills only those months", tm1[0] === 5 && tm1[1] === "5.00" && dr.mm.join() === "0,0.8,0.8,0.8,0" && dr.total === 2.4, JSON.stringify({ tm1, dr }));
    for (let k = 0; k < 3; k++) await page.keyboard.press("Control+z");
    // 이름이 정해지지 않은 줄(신규인력 2줄)에 사번을 넣어도 다른 줄에 넣을지 묻지 않음
    await page.click('[data-act="toggleColGroup"][data-args*="propMeta"]');   // 사번은 [제안·부가정보] 묶음 안
    await page.evaluate(() => { PC.App.A.addRow("internal_labor"); PC.App.A.addRow("internal_labor"); });
    const nNew = await page.evaluate(() => PC.App.S.proj.internal_labor.length);
    await page.fill(`[data-bind="internal_labor.${nNew - 1}.emp_id"]`, "777"); await page.keyboard.press("Tab");
    await page.waitForTimeout(300);
    const askedNew = await page.evaluate(() => !!document.querySelector(".dialog"));
    const otherNew = await page.evaluate(n => PC.App.S.proj.internal_labor[n - 2].emp_id, nNew);
    check("Placeholder-name rows (신규인력) are not offered the same emp ID", !askedNew && otherNew !== "777", JSON.stringify({ askedNew, otherNew }));
    for (let k = 0; k < 3; k++) await page.keyboard.press("Control+z");
    await page.click('[data-act="sortRows"][data-args*="internal_labor"]');
    const sorted = await page.evaluate(() => PC.App.S.proj.internal_labor.map(r => r.area));
    check("Sort by settings order (areas: PMO → 분석 · 설계 → 개발)", sorted.join() === "PMO,분석 · 설계", sorted.join());
    await page.keyboard.press("Control+z");
    const promoCols = await page.evaluate(() => document.querySelectorAll('[data-bind*="promotions"]').length);
    check("No promotion columns any more", promoCols === 0);

    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "rates");
    const stepCols = await page.evaluate(() => [...document.querySelectorAll('table[data-list="settings.internal_grades"] thead th')].map(t => t.textContent.trim()).join("|"));
    const kimBefore = await page.evaluate(() => ["2026-02", "2026-03", "2026-05"].map(m => PC.App.S.calc.details.internal_labor[0].calc[m].rate));
    await page.click('[data-act="bulkChangeMonths"][data-args*="internal_grades"]');
    await page.waitForSelector(".dialog-form");
    const bulkDefaults = await page.evaluate(() => [...document.querySelectorAll(".dialog [data-key]")].map(e => e.value).join());
    await page.fill('.dialog [data-key="m1"]', "04");   // 2차는 기본값 05
    await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => PC.App.S.proj.settings.internal_grades.every(g => g.chg1_ym === "2026-04"), null, { timeout: 3000 }).catch(() => {});
    const bulk = await page.evaluate(() => ({ ym: PC.App.S.proj.settings.internal_grades.map(g => `${g.chg1_ym}/${g.chg2_ym}`), rm: ["2026-03", "2026-04"].map(m => PC.App.S.calc.details.internal_labor[1].calc[m].rate), note: (document.querySelector(".emp-notes") || {}).textContent || "" }));
    // 인력 줄은 단가 스냅샷을 그대로 둠 → [최신 기준단가 불러오기]로 새 변경월 반영
    await page.click('[data-act="showTab"][data-args*="internal"]');
    page.evaluate(() => PC.App.A.openRateSyncModal("internal_labor"));
    await page.waitForSelector('.dialog button[data-id="std"]'); await page.click('.dialog button[data-id="std"]');
    await page.waitForTimeout(200);
    bulk.synced = await page.evaluate(() => ["2026-03", "2026-04"].map(m => PC.App.S.calc.details.internal_labor[1].calc[m].rate));
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "vendors");
    const vr = await page.evaluate(() => ({ cols: [...document.querySelectorAll('table[data-list="settings.vendor_rates"] thead th')].map(t => t.textContent.trim()).join("|"), ym: [...document.querySelectorAll('[data-bind$=".chg1_ym"]')].map(e => e.value).filter(Boolean).join(), rates: ["2026-03", "2026-04"].map(m => PC.App.S.calc.details.external_labor[0].calc[m].rate) }));
    check("Settings: internal grades laid out like vendor rates (1차 · 2차 변경월 · 단가); 2 changes (03 · 05) apply; bulk entry (default 03 · 05) moves change 1 to 04 for every grade; grades with a month but no rate are noted, not errors; staff rows keep their rate snapshot until [최신 기준단가 불러오기]",
      /변경1 적용월\|기준단가\(변경1\)\|변경2 적용월\|기준단가\(변경2\)/.test(stepCols) && vr.cols.includes("기준단가(변경2)") && kimBefore.join() === "8500000,8800000,9000000" && bulkDefaults === "03,05"
        && bulk.ym.every(x => x === "2026-04/2026-05") && bulk.rm.join() === "6200000,6200000" && bulk.synced.join() === "6000000,6200000" && /단가가 빈 줄/.test(bulk.note) && vr.ym === "2026-04" && vr.rates.join() === "7800000,8000000", JSON.stringify({ stepCols, kimBefore, bulkDefaults, bulk, vr }));
    await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
    // 기준정보 목록의 순서 바꾸기 (▲ ▼) → 투입 현황도 그 순서
    await page.evaluate(id => PC.App.A.showSettings(id), "areas");
    await page.locator('[data-act="moveRow"][data-args*="settings.areas"]').nth(4).click();   // 셋째 줄의 ▲
    const areasNow = await page.evaluate(() => PC.App.S.proj.settings.areas.slice(0, 3).join());
    await page.click('[data-act="showTab"][data-args*="stats"]');
    await page.selectOption('#panel select[data-key="r1"]', "area"); await page.selectOption('#panel select[data-key="r2"]', "none");
    const statOrder = await page.$$eval("#panel table.olap-tbl tbody tr", rs => rs.map(r => r.cells[0].innerText.trim()).filter(t => !t.startsWith("전체 합계")).join());
    check("Settings lists can be reordered; stats follow that order", areasNow === "PMO,개발,분석 · 설계" && statOrder === "PMO,개발,분석 · 설계", JSON.stringify({ areasNow, statOrder }));
    await page.keyboard.press("Control+z");
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "rates");

    // 투입현황 분석(행 × 열 피벗): 영역별 · 등급별 사람 수, 분할계약을 열로 고르면 계약마다 MM
    await page.click('[data-act="showTab"][data-args*="stats"]');
    const olap = async (r1, c1, metric) => {
      await page.selectOption('#panel select[data-key="r1"]', r1); await page.selectOption('#panel select[data-key="r2"]', "none");
      await page.selectOption('#panel select[data-key="c1"]', c1); await page.selectOption('#panel select[data-key="c2"]', "none");
      await page.selectOption('#panel select[data-key="metric"]', metric);
      return page.$$eval("#panel table.olap-tbl", ([tb]) => ({ head: [...tb.querySelectorAll("thead th")].map(x => x.innerText.trim()), rows: [...tb.querySelectorAll("tbody tr")].map(r => [...r.cells].map(c => c.innerText.trim()).slice(0, -1).join(":")) }));
    };
    const byArea = await olap("area", "q", "people"), byGrade = await olap("grade", "q", "people"), byPhase = await olap("area", "phase", "mm");
    check("Staffing pivot by area / grade (people) and by split contract (MM per contract)",
      byArea.rows.slice(1).map(r => r.split(":")[0]).join() === "PMO,분석 · 설계,개발" && byArea.rows[0].startsWith("전체 합계 (3명)")
        && byGrade.rows.slice(1).map(r => r.split(":")[0]).join() === "수석,선임,고급" && byPhase.head.length === 5 && byPhase.rows[0].split(":").slice(1, 4).join() === "7.50,7.00,14.50",
      JSON.stringify({ byArea, byGrade, byPhase }));
    await olap("area", "q", "mm");
    // 내 조합 칩: 칩 가장자리를 눌러도 적용, ✕ 로 빼면 알림의 [되돌리기]로 살아남
    const chipN0 = await page.$$eval(".olap-chip", c => c.length);
    const cb = await page.locator(".olap-chip-btn").first().boundingBox();
    await page.mouse.click(cb.x + 3, cb.y + cb.height / 2);
    const chipApplied = await page.evaluate(() => PC.App.S.olap.r1 === PC.App.S.olapSaved[0].r1 && PC.App.S.olap.c1 === PC.App.S.olapSaved[0].c1);
    await page.click(".olap-chip-del");
    const chipN1 = await page.$$eval(".olap-chip", c => c.length);
    await page.click("#toasts .notice-act");
    const chipN2 = await page.$$eval(".olap-chip", c => c.length);
    check("My-combination chip applies from its edge; removing it can be undone from the notice", chipApplied && chipN1 === chipN0 - 1 && chipN2 === chipN0, JSON.stringify({ chipApplied, chipN0, chipN1, chipN2 }));
    // 열 너비: 머리글 경계를 끌면 넓어지고 다시 그려도 그대로, 두 번 누르면 내용에 맞춤
    const firstTh = () => page.locator("#panel table.olap-tbl thead th").first();
    const tw0 = (await firstTh().boundingBox()).width, rb = await firstTh().locator(".col-rz").boundingBox();
    await page.mouse.move(rb.x + 3, rb.y + 4); await page.mouse.down(); await page.mouse.move(rb.x + 83, rb.y + 4, { steps: 4 }); await page.mouse.up();
    await page.evaluate(() => PC.App.render());
    const tw1 = (await firstTh().boundingBox()).width;
    await firstTh().locator(".col-rz").dblclick();
    const tw2 = (await firstTh().boundingBox()).width;
    check("Column width: drag the header edge to widen (kept after redraw), double-click fits the content again", tw1 > tw0 + 60 && tw2 < tw1 - 40, JSON.stringify({ tw0, tw1, tw2 }));

    // 분할계약 경계 달: 두 회차가 같은 달에 만나면 '경계 몫' 칸이 나오고, 넣으면 회차 원가 합 = 전체 원가
    const keepProj = await page.evaluate(() => JSON.stringify(PC.App.S.proj));   // 아래 세 시험이 바꾼 자료는 끝에 되돌림
    await page.evaluate(() => {
      const S = PC.App.S, ms = S.calc.months;
      S.proj.phases = [{ title: "1차", start_ym: ms[0], end_ym: ms[2], revenue: 0, override_cost: "" }, { title: "2차", start_ym: ms[2], end_ym: ms[ms.length - 1], revenue: 0, override_cost: "" }];
      PC.App.render();
    });
    await page.click('[data-act="showTab"][data-args*="phase"]');
    const warnShare = await page.locator("#panel .phase-chips .tag.warn", { hasText: "경계 달 몫" }).count();
    await page.fill('input[data-bind="phases.0.end_share"]', "0.3"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => { const c = PC.App.S.calc; return PC.App.S.proj.phases[0].end_share === 0.3 && PC.pyRound(c.phases[0].cost + c.phases[1].cost, 2) === c.summary.total_cost; }, null, { timeout: 3000 }).catch(() => {});   // 다시 그린 뒤
    const shareOk = await page.evaluate(() => { const c = PC.App.S.calc; return PC.pyRound(c.phases[0].cost + c.phases[1].cost, 2) === c.summary.total_cost; });
    const warnShare2 = await page.locator("#panel .phase-chips .tag", { hasText: "경계 달 몫" }).count();
    check("Split contract: a shared boundary month asks for a share; with it the contract costs add up to the total", warnShare === 1 && shareOk && warnShare2 === 0, JSON.stringify({ warnShare, shareOk, warnShare2, ph: await page.evaluate(() => [PC.App.S.proj.phases, PC.App.S.calc.phases.map(x => x.cost), PC.App.S.calc.summary.total_cost, PC.App.S.tab]) }));
    // 뒤 회차의 '시작 달 몫' = 1 − 앞 회차 끝 달 몫 (고치면 앞 회차가 바뀜) · 잔액(미배정) 열은 오른쪽 끝
    const startShare = await page.inputValue('input[data-bind="phases.1.start_share"]').catch(() => "none");
    await page.fill('input[data-bind="phases.1.start_share"]', "0.6"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => PC.App.S.proj.phases[0].end_share === 0.4, null, { timeout: 3000 }).catch(() => {});
    const endShare = await page.evaluate(() => PC.App.S.proj.phases[0].end_share);
    const lastTh = await page.evaluate(() => { const th = [...document.querySelectorAll("#panel table.phase-matrix thead th")]; return th.length ? th[th.length - 1].textContent : ""; });
    check("Split contract: the next contract shows the start share (1 − end share), editing it updates the earlier one; balance column at the right end",
      startShare === "0.7" && endShare === 0.4 && /잔액 \(미배정\)/.test(lastTh), JSON.stringify({ startShare, endShare, lastTh }));
    // 일자 모드: 마지막 회차가 프로젝트 끝 날보다 먼저(같은 달) 끝나면 '끝 달 몫' 칸 + 빈 기간 알림, 나머지는 잔액(미배정)
    const tail = await page.evaluate(() => {
      const p = PC.Calc ? PC.App.S.proj : null, q = JSON.parse(JSON.stringify(p));
      q.date_mode = "date"; q.end_date = q.end_date.length === 10 ? q.end_date : PC.lastDayYm(q.end_date.slice(0, 7));
      const last = q.phases[q.phases.length - 1]; last.end_ym = q.end_date.slice(0, 7); last.end_date = `${last.end_ym}-04`; last.end_share = "";
      return { open: PC.Calc.phaseTailOpen(q, last), share: PC.Calc.defaultEndShare(last.end_date, q.end_date) };
    });
    check("Date mode: a last contract ending before the project end in the same month gets an end share (days up to the project end day)", tail.open === true && tail.share > 0 && tail.share < 0.3, JSON.stringify(tail));
    // 달력: 월 ◀ ▶ 를 눌러도 닫히지 않고 해가 바뀜
    await page.locator('input[data-bind="phases.0.start_ym"]').locator("xpath=..").locator("[data-dp-open]").first().click();
    await page.waitForSelector(".dp-nav", { timeout: 3000 }).catch(() => {});
    const y0 = await page.locator(".dp-title").textContent().catch(() => "");
    await page.click('[data-dp-nav="1"]').catch(() => {});
    const y1 = await page.locator(".dp-title").textContent().catch(() => "");
    check("Date picker: the prev/next buttons change the year and keep the picker open", !!y0 && !!y1 && y0 !== y1, JSON.stringify({ y0, y1 }));
    await page.keyboard.press("Escape"); await page.mouse.click(5, 5);
    // 사용 기능 '분배 방식 고도화': 끄면 회차별 경비 표가 없고 경비 분배는 기본 3가지만(지금 고른 방식은 보임), 켜면 모두
    const advOff = await page.evaluate(() => ({ btn: document.querySelectorAll('#panel [data-act="setExpByPhase"]').length, tbl: !!document.querySelector("#panel table.phase-exp") }));
    const distOpts = () => page.$$eval('select[data-bind="general_expenses.0.dist_mode"] option', o => o.map(x => x.value));
    await page.click('[data-act="showTab"][data-args*="expense"]');
    const modesOff = await distOpts();
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "features");
    await page.click('[data-feature="advDist"] input');
    await page.waitForFunction(() => PC.App.S.proj.features.advDist, null, { timeout: 3000 }).catch(() => {});
    await page.click('[data-act="showTab"][data-args*="expense"]');
    const modesOn = await distOpts();
    await page.click('[data-act="showTab"][data-args*="phase"]');
    check("Features: '분배 방식 고도화' off = basic distribution choices only and no contract expense table; turned on = all 8 choices and the table",
      advOff.btn === 0 && !advOff.tbl && modesOff.length <= 4 && !modesOff.some(v => ["by_phase", "pct_revenue", "pct_cost"].includes(v)) && modesOn.length === 8, JSON.stringify({ advOff, modesOff, modesOn }));
    // 회차별 경비: [회차별로] 는 금액 그대로 바꾸고, 회차 칸에 넣으면 그 회차 원가로
    const tot0 = await page.evaluate(() => PC.App.S.calc.summary.total_cost);
    await page.locator('#panel [data-act="setExpByPhase"]').first().click();
    const bp = await page.evaluate(() => { const e = PC.App.S.proj.general_expenses.concat(PC.App.S.proj.custom_costs).find(x => x.dist_mode === "by_phase"); return e ? e.phase_amounts.length : -1; });
    const tot1 = await page.evaluate(() => PC.App.S.calc.summary.total_cost);
    const amtInp = page.locator('#panel table.phase-exp input[data-bind$="phase_amounts.0"]').first();
    const before0 = await page.evaluate(() => PC.App.S.calc.phases[0].cost);
    await amtInp.fill("1000000"); await page.keyboard.press("Tab");
    await page.waitForFunction(b => PC.App.S.calc.phases[0].cost !== b, before0, { timeout: 3000 }).catch(() => {});
    const after0 = await page.evaluate(() => PC.App.S.calc.phases[0].cost);
    const amt0 = await page.evaluate(() => PC.App.S.proj.general_expenses.concat(PC.App.S.proj.custom_costs).find(x => x.dist_mode === "by_phase").phase_amounts[0]);
    check("Expense by contract: switching keeps the amount; an entered contract amount goes to that contract", bp === 2 && Math.abs(tot1 - tot0) < 2 && amt0 === 1000000 && after0 !== before0, JSON.stringify({ bp, tot0, tot1, amt0, before0, after0 }));
    // 인비례: MM 을 바꾸면 금액이 바로 따라가고, 달 칸은 읽기 전용 (고칠 칸 · 불러오기 단추 없음)
    await page.click('[data-act="showTab"][data-args*="expense"]');
    const oh = () => page.evaluate(() => PC.App.S.calc.details.mm_overheads.reduce((t, o) => t + o.total_cost, 0));
    const oh0 = await oh();
    await page.evaluate(() => { const S = PC.App.S, r = S.proj.internal_labor.find(x => x.overhead_eligible !== false) || S.proj.internal_labor[0], m = S.calc.months[1]; r.mm[m] = PC.num(r.mm[m]) + 1; PC.App.render(); });
    const oh1 = await oh(), ohInputs = await page.locator("#panel table.mm-oh-grid tbody td.num input").count();
    check("MM overhead: follows an MM change right away; month cells are read-only", oh1 > oh0 && ohInputs === 0 && !(await page.locator('#panel [data-act="loadMmPlan"]').count()), JSON.stringify({ oh0, oh1, ohInputs }));
    await page.evaluate(j => { PC.App.S.proj = JSON.parse(j); PC.App.S.proj.features.advDist = true; PC.App.render(); }, keepProj);

    // 분배 방식을 바꾸면 지금 합계를 새 규칙으로 다시 나눔 (0 이 되지 않음)
    await page.click('[data-act="showTab"][data-args*="expense"]');
    const dm = await page.evaluate(() => { const S = PC.App.S, i = S.proj.general_expenses.findIndex((e, k) => e.dist_mode !== "fill_all" && e.dist_mode !== "by_phase" && S.calc.details.general_expenses[k].total_cost > 0); return { i, tot: i < 0 ? 0 : S.calc.details.general_expenses[i].total_cost }; });
    await page.selectOption(`select[data-bind="general_expenses.${dm.i}.dist_mode"]`, "fill_all");
    await page.click('.overlay button[data-id="ok"]', { timeout: 3000 }).catch(() => {});
    await page.waitForFunction(i => PC.App.S.proj.general_expenses[i].dist_mode === "fill_all", dm.i, { timeout: 3000 }).catch(() => {});
    const dmAfter = await page.evaluate(i => PC.App.S.calc.details.general_expenses[i].total_cost, dm.i);
    check("Expense distribution change re-spreads the current total by the new rule", dm.i >= 0 && dmAfter > 0 && Math.abs(dmAfter - dm.tot) <= 12, JSON.stringify({ dm, dmAfter }));
    await page.keyboard.press("Control+z");

    // 표 영역: Shift+화살표로 고르고 Ctrl+C = 엑셀용 탭 글, Delete = 영역 지우기 (Ctrl+Z 되돌림), 글자 끌어 놓기는 막음
    await page.click('[data-act="showTab"][data-args*="internal"]');
    const mm0 = page.locator('#panel table.grid input[data-bind^="internal_labor.0.mm."]').first();
    await mm0.click();
    for (const k of ["Shift+ArrowRight", "Shift+ArrowRight", "Shift+ArrowDown"]) await page.keyboard.press(k);
    const tsv = await page.evaluate(() => PC.Grid.rangeTsv());
    const selCnt = await page.locator("#panel td.cell-sel").count();
    const mmBefore = await page.evaluate(() => { const r = PC.App.S.proj.internal_labor; return [r[0], r[1]].map(x => Object.values(x.mm || {}).reduce((a, v) => a + PC.num(v), 0)); });
    await page.keyboard.press("Delete");
    await page.waitForTimeout(150);
    const mmAfter = await page.evaluate(() => { const r = PC.App.S.proj.internal_labor; return [r[0], r[1]].map(x => Object.values(x.mm || {}).reduce((a, v) => a + PC.num(v), 0)); });
    await page.keyboard.press("Control+z");
    const dragBlocked = await page.evaluate(() => { const el = document.querySelector('#panel table.grid input[data-bind]'); const ev = new DragEvent("dragstart", { bubbles: true, cancelable: true }); el.dispatchEvent(ev); return ev.defaultPrevented; });
    check("Grid range: Shift+arrows select, copy gives tab text, Delete clears the range, text drag is blocked",
      tsv.split("\r\n").length === 2 && tsv.split("\r\n")[0].split("\t").length === 3 && selCnt === 6 && mmAfter[0] < mmBefore[0] && dragBlocked, JSON.stringify({ tsv, selCnt, mmBefore, mmAfter, dragBlocked }));

    // 목록에 없는 값: 빨간 칸, 저장할 때 비우기 · 기준정보에 더하기 · 취소를 물음
    await page.evaluate(() => { PC.App.S.proj.internal_labor[0].area = "없는영역"; PC.App.render(); });
    const redCell = await page.locator('#panel select.invalid[data-bind="internal_labor.0.area"]').count();
    await page.keyboard.press("Control+s");
    const askTxt = await page.locator(".overlay .dialog").textContent({ timeout: 3000 }).catch(() => "");
    await page.click('.overlay button[data-id="cancel"]').catch(() => {});
    check("Values not in a list are red and saving asks to blank them or add them to the settings", redCell === 1 && /목록에 없는 값/.test(askTxt) && /기준정보에 추가하고 저장/.test(askTxt), JSON.stringify({ redCell, askTxt: askTxt.slice(0, 80) }));
    await page.evaluate(j => { PC.App.S.proj = JSON.parse(j); PC.App.render(); }, keepProj);

    // 기준정보: 작은 탭 · 담당 영역 목록도 엑셀처럼 (새 줄에 이름)
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "areas");
    await page.fill('input[data-new="settings.areas"]', "데이터"); await page.keyboard.press("Enter");
    await page.waitForFunction(() => PC.App.S.proj.settings.areas.includes("데이터"), null, { timeout: 3000 }).catch(() => {});
    check("Settings has sub-tabs; the area list takes a new entry like a grid", (await page.evaluate(() => PC.App.S.proj.settings.areas.slice(-1)[0])) === "데이터" && (await page.$$(".seg-btn")).length >= 6);
    // 특정 줄 아래에 넣기 · 한글 조합 중 Enter 는 입력기 몫(글자가 두 번 들어가지 않음) · 직급 이름을 바꾸면 인력도 따라감
    await page.evaluate(() => document.activeElement.blur());
    await page.locator('[data-act="insertRow"][data-args*="settings.areas"]').first().click();
    const ins = await page.evaluate(() => [PC.App.S.proj.settings.areas[1], document.activeElement.dataset.bind]);
    await page.keyboard.press("Control+z");
    const cdp = await page.context().newCDPSession(page);
    await page.focus('input[data-new="settings.areas"]');
    await cdp.send("Input.imeSetComposition", { text: "보안", selectionStart: 2, selectionEnd: 2 });
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 229 });
    await cdp.send("Input.insertText", { text: "보안" });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 229 });
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await page.waitForFunction(() => PC.App.S.proj.settings.areas.includes("보안"), null, { timeout: 3000 }).catch(() => {});
    const ime = await page.evaluate(() => PC.App.S.proj.settings.areas.filter(a => a.includes("보안")));
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Control+z");
    await page.evaluate(id => PC.App.A.showSettings(id), "grades");
    await page.fill(B("settings.internal_grades.2.grade"), "선임연구원"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => PC.App.S.proj.internal_labor[1].grade === "선임연구원", null, { timeout: 3000 }).catch(() => {});
    const ren = await page.evaluate(() => PC.App.S.proj.internal_labor.map(r => r.grade));
    check("Insert a row below a given row; Korean IME Enter adds the text once; renaming a grade in the master updates staff", ins[0] === "새 영역" && ins[1] === "settings.areas.1" && ime.join() === "보안" && ren.join() === "수석,선임연구원", JSON.stringify({ ins, ime, ren }));
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Control+z");
    await page.evaluate(id => PC.App.A.showSettings(id), "areas");
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press("Control+z");

    // 고객 제안 직무 × 등급 단가(기준정보) → 인력의 제안 직무 · 등급(부가정보) → 견적 인건비 = 견적 MM × 제안 단가
    await page.evaluate(id => PC.App.A.showSettings(id), "proposal_rates");
    const pHeads = await page.$$eval('table.grid[data-list="settings.proposal_roles"] thead th', t => t.map(x => x.innerText.trim()).filter(Boolean));
    await page.fill(B("settings.proposal_roles.2.rates.Lvl3"), "8,500,000"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => PC.App.S.proj.settings.proposal_roles[2].rates.Lvl3 === 8500000, null, { timeout: 3000 }).catch(() => {});
    await page.click('[data-act="showTab"][data-args*="estimate"]');
    await page.click('[data-act="estimateFromPlan"]'); await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => PC.App.S.proj.estimate.labor.length === 3 && PC.App.S.proj.estimate.labor[1].mm === 4.5, null, { timeout: 3000 }).catch(() => {});
    const est = await page.evaluate(() => ({ lines: PC.App.S.calc.estimate.labor.map(l => [l.role, l.level, l.mm, l.amount]), total: PC.App.S.calc.estimate.labor_total, cols: document.querySelectorAll('th.prop').length }));
    // 견적 할인 · 절사: 화면에서 할인율 · 절사 단위를 넣으면 공급가액이 바뀜
    await page.locator('input[data-bind^="estimate.stage_rates.pr."]').first().fill("3.5"); await page.keyboard.press("Tab");
    await page.selectOption(B("estimate.round_unit"), "100000");
    await page.waitForFunction(() => PC.App.S.calc.estimate.truncation > 0, null, { timeout: 3000 }).catch(() => {});
    const disc = await page.evaluate(() => { const e = PC.App.S.calc.estimate, pr = e.stages.pr; return [pr.groups[0].rate, e.round_unit, pr.supply_total % 100000, pr.supply_total < e.stages.initial.supply_total]; });
    check("Estimate: discount rate and truncation unit applied to the supply amount", disc.join() === "3.5,100000,0,true", JSON.stringify(disc));
    await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
    check("Proposal role x level rates in settings; estimate labor built from the plan's proposal role/level (estimate MM editable)",
      pHeads.join() === "제안 직무,Lvl1,Lvl2,Lvl3,Lvl4,Lvl5" && JSON.stringify(est.lines) === JSON.stringify([["프로젝트관리", "Lvl1", 6, 78000000], ["컨설팅", "Lvl2", 4.5, 54000000], ["개발", "Lvl3", 4, 34000000]]) && est.total === 166000000, JSON.stringify({ pHeads, est }));
    await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");

    // 마스터: 이름을 붙여 저장 → 본사에서 받은 마스터 파일 올리기(바뀌는 것 먼저 보여 줌) → 이 프로젝트에 반영(외주업체 단가는 그대로)
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "masterfile");
    await page.click('[data-act="saveDefaults"]');
    await page.waitForSelector(".dialog-form"); await page.fill('.dialog [data-key="name"]', "2026-11 전사 기준정보"); await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => (PC.App.S.master.master_version || {}).name === "2026-11 전사 기준정보", null, { timeout: 5000 }).catch(() => {});
    const savedMaster = await page.evaluate(() => [PC.App.S.master.master_version.name, PC.App.S.master.vendor_rates === undefined]);
    const PCm = load(["xlsx", "model", "workbook"]);
    // 본사 마스터 = 지금 폴더 마스터 + 직급 하나 (영역은 프로젝트마다라 마스터에 없음)
    const hq = PCm.Model.masterOf(await page.evaluate(() => JSON.parse(JSON.stringify(PC.App.S.master))));
    hq.internal_grades.push({ grade: "전문위원" }); hq.master_version = { name: "본사 2027 목록", date: "2026-12-01" };
    const hqBuf = Buffer.from(await (await PCm.Xlsx.build(PCm.Workbook.masterSheets(hq))).arrayBuffer());
    await page.setInputFiles("#masterInput", { name: "master_rates.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: hqBuf });
    await page.waitForSelector(".dialog");
    const upMsg = await page.textContent(".dialog");
    await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => PC.App.S.master.internal_grades.some(g => g.grade === "전문위원"), null, { timeout: 5000 }).catch(() => {});
    const rateBefore = await page.evaluate(() => PC.App.S.proj.settings.internal_grades[0].rate);
    await page.click('[data-act="applyMaster"]'); await page.click('.dialog button[data-id="ok"]');
    const applied = await page.evaluate(() => ({ rate: PC.App.S.proj.settings.internal_grades[0].rate, added: PC.App.S.proj.settings.internal_grades.some(g => g.grade === "전문위원"), vendors: PC.App.S.proj.settings.vendor_rates.length, areas: PC.App.S.proj.settings.areas.join(), ver: PC.App.S.proj.settings.master_version.name, masterRate: PC.App.S.master.internal_grades[0].rate }));
    check("Master holds lists only (no amounts, no areas): saved with a name, uploaded file shows changes first, applied to the project adding names while keeping its amounts, areas, vendor rates and extras",
      savedMaster[0] === "2026-11 전사 기준정보" && savedMaster[1] && !upMsg.includes("영역") && upMsg.includes("직급 추가: 전문위원") && upMsg.includes("본사 2027 목록") && rateBefore === 8500000 && applied.rate === 8500000 && applied.added && applied.masterRate === undefined && applied.vendors === 6 && applied.areas.includes("PMO") && !applied.areas.includes("컨설팅") && applied.ver === "2026-11 전사 기준정보",
      JSON.stringify({ savedMaster, upMsg: upMsg.slice(0, 200), rateBefore, applied }));
    for (let k = 0; k < 2; k++) await page.keyboard.press("Control+z");
    // 예전 기준정보로 만든 프로젝트에서 [마스터로 저장]: 한 번 더 묻고, 취소하면 폴더 마스터 그대로
    const mvBefore = await page.evaluate(() => { const v = PC.App.S.proj.settings.master_version; PC.App.S.proj.settings.master_version = { name: "2024 전사 기준정보", date: "2024-01-02" }; PC.App.render(); return v; });
    await page.click('[data-act="saveDefaults"]');
    await page.waitForSelector(".dialog");
    const oldMsg = await page.textContent(".dialog");
    await page.click('.dialog button[data-id="cancel"]');
    const keptMaster = await page.evaluate(() => PC.App.S.master.master_version.name);
    check("Saving an older project's lists as the master asks again (older than the folder master); cancel keeps the master",
      oldMsg.includes("더 오래된 기준정보") && oldMsg.includes("2024 전사 기준정보") && keptMaster === "본사 2027 목록", JSON.stringify({ oldMsg: oldMsg.slice(0, 160), keptMaster }));
    await page.evaluate(v => { PC.App.S.proj.settings.master_version = v; PC.App.render(); }, mvBefore);
    await page.click('[data-act="showTab"][data-args*="internal"]');

    // MM 은 소수 둘째 자리까지
    await page.fill(B("internal_labor.1.mm.2026-06"), "0.25"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => PC.App.S.proj.internal_labor[1].mm["2026-06"] === 0.25, null, { timeout: 3000 }).catch(() => {});
    check("MM accepts two decimals (0.25)", (await page.evaluate(() => PC.App.S.proj.internal_labor[1].mm["2026-06"])) === 0.25);
    await page.evaluate(() => { PC.App.S.proj.internal_labor[1].mm["2026-06"] = 0; PC.App.render(); });

    // 인비례 경비 = 계정별 MM × 기준금액 (데모: 복리후생비 300,000 × 인비례 대상 6 MM, 외주 관리비 100,000 × 외주 4 MM)
    const ov = await page.evaluate(() => PC.App.S.calc.summary.breakdown);
    check("Overhead is per account: MM x base amount (1,800,000 internal · 400,000 external in the demo)", ov.internal_overhead === 1800000 && ov.external_overhead === 400000, JSON.stringify(ov));

    // 경비 표도 엑셀처럼: 새 줄에 붙여넣기(분배 방식은 글자로) · 머리글째 달별 금액 붙여넣기 → 월별 직접 입력
    await page.click('[data-act="showTab"][data-args*="expense"]');
    await paste('input[data-new="general_expenses"]', "회의비\t매달 같은 금액\t500,000");
    await page.waitForFunction(() => PC.App.S.proj.general_expenses.length === 2, null, { timeout: 3000 }).catch(() => {});
    const ex1 = await page.evaluate(() => { const r = PC.App.S.proj.general_expenses[1]; return [r.name, r.dist_mode, r.unit_input, PC.App.S.calc.details.general_expenses[1].total_cost]; });
    await paste(B("general_expenses.0.name"), "계정\t2026-03\t2026-04\n출장비\t100\t200");
    await page.waitForFunction(() => PC.App.S.proj.general_expenses[0].dist_mode === "manual", null, { timeout: 3000 }).catch(() => {});
    const ex2 = await page.evaluate(() => ({ mode: PC.App.S.proj.general_expenses[0].dist_mode, m: PC.App.S.proj.general_expenses[0].monthly }));
    check("Expense table works like the staffing table (paste rows; month paste switches to monthly input, other months kept)", ex1.join() === "회의비,fill_all,500000,3000000" && ex2.mode === "manual" && ex2.m["2026-03"] === 100 && ex2.m["2026-04"] === 200 && ex2.m["2026-01"] === 1500000, JSON.stringify({ ex1, ex2 }));
    await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");

    // 부서: 사용 기능 '복수 부서'를 켜야 부서 칸 · [부서별] 탭 (부서를 2개 넣어도 끈 동안은 그대로). 켜면 부서 없는 인력은 첫 부서로
    const noDept = await page.evaluate(() => ({ tab: !!document.querySelector('[data-act="showTab"][data-args*="dept"]'), col: document.querySelectorAll('[data-bind$=".dept"]').length }));
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "depts");
    await page.fill('input[data-new="settings.departments"]', "SI사업부"); await page.keyboard.press("Enter");
    await page.waitForFunction(() => PC.App.S.proj.settings.departments.length === 1, null, { timeout: 3000 }).catch(() => {});
    await page.evaluate(() => document.activeElement.blur());
    await page.fill('input[data-new="settings.departments"]', "AI사업부"); await page.keyboard.press("Enter");
    await page.waitForFunction(() => PC.App.S.proj.settings.departments.length === 2, null, { timeout: 3000 }).catch(() => {});
    await page.evaluate(() => document.activeElement.blur());
    const oneDept = await page.evaluate(() => !!document.querySelector('[data-act="showTab"][data-args*="dept"]') || document.querySelectorAll('[data-bind$=".dept"]').length > 0);
    await page.click('[data-act="showTab"][data-args*="internal"]');
    const offCols = await page.evaluate(() => ({ tab: !!document.querySelector('.tab.feat-off[data-act="featureOff"][data-args*="depts"]'), th: [...document.querySelectorAll("#panel th.feat-off")].map(x => x.textContent) }));
    await page.click(".tab.feat-off");
    await page.waitForSelector(".dialog");
    const offMsg = await page.textContent(".dialog");
    await page.click('.dialog [data-id="go"]');
    const offGo = await page.evaluate(() => ({ tab: PC.App.S.tab, sub: PC.App.S.settingsTab, hl: !!document.querySelector('.feat-item.feat-hl[data-feature="depts"]') }));
    check("A feature that is off shows a dimmed tab and column; clicking tells where to turn it on and goes there", offCols.tab && offCols.th.includes("부서") && offMsg.includes("[기준정보 > 프로젝트 설정 > 사용 기능]") && offGo.tab === "settings" && offGo.sub === "features" && offGo.hl, JSON.stringify([offCols, offGo]));
    await page.click('[data-feature="depts"] input');
    await page.waitForFunction(() => PC.App.S.proj.features.depts, null, { timeout: 3000 }).catch(() => {});
    await page.click('[data-act="showTab"][data-args*="external"]');
    await page.selectOption(B("external_labor.0.dept"), "AI사업부");
    await page.click('[data-act="showTab"][data-args*="internal"]');
    const newDept = await page.evaluate(() => PC.App.S.proj.internal_labor.map(r => r.dept || ""));
    await page.click('[data-act="showTab"][data-args*="dept"]');
    // 매출 기준 (기본 직접 원가 비율): 자동으로 계약 매출을 나눔 · 입력 칸 없음 → 직접 입력으로 바꾸면 칸
    const autoRev = await page.evaluate(() => ({ tab: (document.querySelector('[data-act="showTab"][data-args*="dept"]') || {}).textContent.trim(), inputs: document.querySelectorAll('[data-bind^="dept_revenue."]').length, basis: PC.App.S.proj.settings.dept_revenue_basis, sum: PC.Calc.deptSummary(PC.App.S.proj, PC.App.S.calc).total.revenue, rev: PC.App.S.calc.summary.revenue }));
    await page.selectOption(B("settings.dept_revenue_basis"), "manual");
    await page.waitForSelector(B("dept_revenue.SI사업부"));
    check("Dept revenue: tab named 부서별매출; default basis splits the contract revenue by direct cost (no inputs); 직접 입력 shows the inputs",
      /부서별매출/.test(autoRev.tab) && autoRev.inputs === 0 && autoRev.basis === "cost" && autoRev.sum === autoRev.rev, JSON.stringify(autoRev));
    await page.fill(B("dept_revenue.SI사업부"), "140,000,000"); await page.keyboard.press("Tab");
    await page.fill(B("dept_revenue.AI사업부"), "100,000,000"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => (PC.App.S.proj.dept_revenue || {})["AI사업부"] === 100000000, null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(50);
    const dv = await page.evaluate(() => ({ rows: [...document.querySelectorAll(".dept-tbl tbody tr")].map(r => r.cells[0].innerText.trim()), total: document.querySelector(".dept-tbl tr.total").cells[7].innerText.trim(), cost: PC.App.S.calc.summary.total_cost, warn: !!document.querySelector(".note-warn"), ext: PC.Calc.deptSummary(PC.App.S.proj, PC.App.S.calc).rows.find(g => g.dept === "AI사업부").external_labor }));
    check("Departments: hidden while the 복수 부서 feature is off (even with 2 departments); turned on, staff without one go to the first department, department columns and a Department P&L tab (external staff mapped, revenue entered, total = project cost)",
      !noDept.tab && noDept.col === 0 && !oneDept && newDept.join() === "SI사업부,SI사업부" && dv.rows.join() === "SI사업부,AI사업부,합계 (통합)" && dv.total === dv.cost.toLocaleString("ko-KR") && !dv.warn && dv.ext > 0, JSON.stringify({ noDept, oneDept, newDept, dv }));
    // 공통경비 직접 입력: 부서마다 금액 → 그대로 쓰고, 합계와 다르면 경고
    await page.selectOption(B("settings.dept_common_basis"), "manual");
    await page.fill(B("dept_common.SI사업부"), "1,000,000"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => (PC.App.S.proj.dept_common || {})["SI사업부"] === 1000000, null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(50);
    const cmn = await page.evaluate(() => ({ si: PC.Calc.deptSummary(PC.App.S.proj, PC.App.S.calc).rows[0].common, warn: /공통경비 입력 합/.test((document.querySelector(".note-warn") || {}).textContent || "") }));
    await page.selectOption(B("settings.dept_common_basis"), "cost");
    check("Dept common expense: 직접 입력 = amount per department as entered, gap to the common total warned", cmn.si === 1000000 && cmn.warn, JSON.stringify(cmn));
    // 부서 이름을 바꾸면 인력 · 매출도 따라감
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(id => PC.App.A.showSettings(id), "depts");
    await page.fill(B("settings.departments.1"), "AI본부"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => PC.App.S.proj.settings.departments[1] === "AI본부", null, { timeout: 3000 }).catch(() => {});
    const rn = await page.evaluate(() => [PC.App.S.proj.external_labor[0].dept, PC.App.S.proj.dept_revenue["AI본부"]]);
    check("Renaming a department carries over to staff and department revenue", rn[0] === "AI본부" && rn[1] === 100000000, JSON.stringify(rn));
    // 자료가 있는 기능은 잠금 — 끄기를 막고 알림 (자료는 그대로)
    await page.evaluate(id => PC.App.A.showSettings(id), "features");
    const lk = await page.evaluate(() => { const el = document.querySelector('[data-feature="depts"]'); return { dis: el.querySelector("input").disabled, tag: el.textContent }; });
    await page.evaluate(() => PC.App.A.toggleFeature("depts"));
    const lkAfter = await page.evaluate(() => ({ on: PC.App.S.proj.features.depts, toast: (document.querySelector(".notice-text") || {}).textContent || "" }));
    check("Features: a feature with data is locked ('사용 중 · 자료 n건') and turning it off is refused with a notice", lk.dis && /사용 중 · 자료 \d+건/.test(lk.tag) && lkAfter.on === true && lkAfter.toast.includes("끌 수 없습니다"), JSON.stringify({ lk, lkAfter }));
    await page.evaluate(id => PC.App.A.showSettings(id), "depts");
    if (shotDir) { await page.click('[data-act="showTab"][data-args*="dept"]'); await page.screenshot({ path: path.join(shotDir, "light_dept.png"), fullPage: true }); await page.click('[data-act="showTab"][data-args*="internal"]'); await page.screenshot({ path: path.join(shotDir, "light_internal_dept.png") }); }
    // 분할계약 회차 × 부서: 회차마다 부서별 표 (매출은 회차 × 부서 입력, 원가 합 = 회차 원가), [부서별] 탭에서 회차 고르기
    await page.click('[data-act="showTab"][data-args*="phase"]');
    await page.fill(B("phases.0.dept_revenue.SI사업부"), "70000000"); await page.keyboard.press("Tab");
    await page.fill(B("phases.0.dept_revenue.AI본부"), "40000000"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => PC.App.S.proj.phases[0].dept_revenue["AI본부"] === 40000000, null, { timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(50);
    const pd = await page.evaluate(() => ({ blocks: document.querySelectorAll(".phase-dept").length, totals: [...document.querySelectorAll(".phase-dept tr.total")].map(r => r.cells[7].innerText.trim()), costs: PC.App.S.calc.phases.map(p => p.cost.toLocaleString("ko-KR")), warn0: !!document.querySelectorAll(".phase-dept")[0].querySelector(".note-warn"), warn1: !!document.querySelectorAll(".phase-dept")[1].querySelector(".note-warn") }));
    if (shotDir) await page.screenshot({ path: path.join(shotDir, "light_phase_dept.png"), fullPage: true });
    await page.click('[data-act="showTab"][data-args*="dept"]');
    await page.selectOption('select[data-key="phase"]', "1");
    const dph = await page.evaluate(() => ({ rev: document.querySelector('[data-bind="phases.0.dept_revenue.SI사업부"]') ? document.querySelector('[data-bind="phases.0.dept_revenue.SI사업부"]').value : "", total: document.querySelector(".dept-tbl tr.total").cells[7].innerText.trim() }));
    check("Split contracts by department: a table per phase (revenue entered per phase and department, cost total = phase cost); Department tab can pick a phase",
      pd.blocks === 2 && pd.totals.join() === pd.costs.join() && !pd.warn0 && pd.warn1 && dph.rev === "70,000,000" && dph.total === pd.costs[0], JSON.stringify({ pd, dph }));
    await page.selectOption('select[data-key="phase"]', "0");
    for (let k = 0; k < 20 && (await page.evaluate(() => PC.App.S.proj.settings.departments.length)); k++) await page.keyboard.press("Control+z");
    const back = await page.evaluate(() => PC.App.S.proj.settings.departments.length);
    check("Undo removes the department setup again", back === 0, String(back));

    // 분할계약: 회차 원가를 합계 · 내부 · 외주 · 경비로
    await page.click('[data-act="showTab"][data-args*="phase"]');
    const ph = await page.evaluate(() => {
      const rows = [...document.querySelectorAll("#panel table.phase-matrix tbody tr")].map(r => [...r.cells].map(c => c.innerText.trim().replace(/\s+/g, " ")));
      const num = s => Number(String(s || "").replace(/[^0-9.-]/g, "")) || 0;
      const row = k => rows.find(r => r[0].replace(/^·/, "").startsWith(k)) || [];
      const parts = ["내부 인건비", "외주 인건비", "재료비", "경비", "기타경비"].map(row);
      const sums = [1, 2, 3].map(i => parts.reduce((s, r) => s + num(r[i]), 0));
      return { labels: parts.map(r => r[0]), sums, totals: [1, 2, 3].map(i => num(row("총 원가")[i])), phases: document.querySelectorAll("#panel table.phase-matrix thead th").length };
    });
    check("Split contracts in one matrix (whole budget · balance · each phase); cost rows internal · external · material · expense · other add up to the phase total",
      ph.labels.every(Boolean) && ph.sums.join() === ph.totals.join() && ph.totals[0] === ph.totals[1] + ph.totals[2], JSON.stringify(ph));

    // 프로젝트 개요: 원가 구성 (인건비 · 경비(일반 + 인비례) · 기타경비)
    await page.click('[data-act="showTab"][data-args*="info"]');
    await page.click('[data-act="toggleCompAll"][data-args*="info"]');   // 묶음(경비 · 기타경비) 펼치기
    const comp = await page.$$eval("table.comp tr", rs => rs.map(r => r.innerText.replace(/\s+/g, " ").trim()));
    check("Overview shows the cost breakdown: labor, expense (general + MM-based in one group), other expense, with shares", ["내부 인건비", "외주 인건비", "경비", "출장비", "복리후생비", "외주 관리비", "기타경비", "사전심의", "총 원가"].every(k => comp.some(t => t.replace(/^·/, "").startsWith(k))) && !comp.some(t => t.startsWith("인비례") || t.startsWith("일반경비")) && comp.some(t => /%$/.test(t)), comp.join(" | "));

    // 보고서 (2시트 엑셀) 내려받기
    // 파일 이름은 프로그램이 정한 이름으로 확인 (헤드리스 크롬은 한글 이름을 "download" 로 알려 줌 — 실제 크롬 · 엣지는 그대로 씀)
    await page.evaluate(() => { const orig = PC.UI.download; PC.UI.download = (b, n) => { window.__lastDownload = n; return orig(b, n); }; });
    await page.click("#btnReview"); await page.waitForSelector("#revOk");
    await page.check('input[name="revOpt"][value="report"]');
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#revOk")]);
    const rpath = path.join(require("os").tmpdir(), `pmhubcost_report_${Date.now()}.xlsx`);
    await dl.saveAs(rpath);
    const PCn = load(["xlsx", "model", "workbook"]);
    const rwb = await PCn.Xlsx.read(fs.readFileSync(rpath));
    check("Report button downloads an Excel report (통합보고 · 항목별상세 · 투입현황)", rwb.sheets.map(x => x.name).join() === "01_통합보고,02_항목별상세,03_투입현황" && /^PRJ-2026-01_원가보고서_\d{8}_\d{6}\.xlsx$/.test(await page.evaluate(() => window.__lastDownload)), await page.evaluate(() => window.__lastDownload));
    const rToast = await page.evaluate(() => document.getElementById("toasts").textContent);
    let rForm = "";
    try { rForm = execFileSync("python3", ["-c", `import openpyxl,sys;wb=openpyxl.load_workbook(sys.argv[1]);print(sum(1 for ws in wb for row in ws.iter_rows() for c in row if isinstance(c.value,str) and c.value.startswith("=SUM(")))`, rpath], { encoding: "utf8" }).trim(); } catch (e) { rForm = "openpyxl: " + e.message.split("\n")[0]; }
    check("Report totals are Excel formulas, checked against the screen on export", Number(rForm) > 50 && /합계 수식 \d+개 모두 화면과 같음/.test(rToast), JSON.stringify({ rForm, rToast }));
    // 프로젝트 파일 내보내기: 같은 프로젝트 엑셀(통합용 시트 포함), 다시 열 수 있음
    const [pdl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="exportProject"]')]);
    const ppath = path.join(require("os").tmpdir(), `pmhubcost_project_${Date.now()}.xlsx`);
    await pdl.saveAs(ppath);
    const pwb = await PCn.Xlsx.read(fs.readFileSync(ppath));
    const pmeta = Object.fromEntries(pwb.sheet("00_Export_Meta").rows.slice(1).map(r => [r[0], r[1]]));
    check("Export button downloads the project file with integration sheets (meta · summary · master snapshot · staff · cost · dept) and State_Master",
      ["01_Project_Info", "11_Summary", "12_Ref_Master", "13_Staff_Monthly", "14_Cost_Monthly", "15_Dept_PnL", "State_Master"].every(n => pwb.sheet(n)) && pmeta.format === "PMHubCost.Project" && /^v\d/.test(pmeta.app_version)
        && PCn.Workbook.readStateJson(pwb).project_id === "PRJ-2026-01" && /^PRJ-2026-01_\d{8}_\d{6}\.xlsx$/.test(await page.evaluate(() => window.__lastDownload)), JSON.stringify(pmeta));
    // 왼쪽 열 고정: 인력은 성명까지, 경비는 항목까지 — 가로로 넘겨도 제자리
    const frz = {};
    for (const [tab, sel] of [["internal", '[data-list="internal_labor"]'], ["expense", '[data-list="general_expenses"]']]) {
      await page.click(`[data-act="showTab"][data-args*="${tab}"]`);
      frz[tab] = await page.evaluate(async sel => {
        const t = document.querySelector(`table${sel}`), last = t.tHead.rows[0].querySelector("th.fz-last"), cell = t.tBodies[0].rows[0].querySelector("td.fz-last");
        const x0 = cell.getBoundingClientRect().left; t.closest(".tbl-wrap").scrollLeft = 600; await new Promise(r => setTimeout(r, 50));
        return [last && last.textContent.trim(), Math.round(cell.getBoundingClientRect().left - x0)];
      }, sel);
    }
    check("Labor tables freeze up to 성명 and expense tables up to 계정/항목 when scrolled sideways", frz.internal[0] === "성명" && frz.internal[1] === 0 && frz.expense[0] === "계정 / 항목" && frz.expense[1] === 0, JSON.stringify(frz));
    // 탭 줄 고정: 화면을 내려도 머리줄 바로 아래에
    const tabPos = await page.evaluate(async () => { window.scrollTo(0, 600); await new Promise(r => setTimeout(r, 50)); const t = document.getElementById("tabs").getBoundingClientRect(), h = document.querySelector(".topbar").getBoundingClientRect(); window.scrollTo(0, 0); return [Math.round(t.top - h.bottom), document.body.scrollHeight > innerHeight + 600]; });
    check("Tab bar stays just below the header when the page is scrolled", tabPos[0] >= 0 && tabPos[0] <= 12 || !tabPos[1], JSON.stringify(tabPos));
    // 사번/ID: 성명 뒤 칸(임시 ID 는 흐리게), 진짜 사번을 넣으면 같은 이름 줄에도 넣을지 묻기, [이 달부터 나누기]
    await page.click('[data-act="showTab"][data-args*="internal"]');
    const empUi = await page.evaluate(() => { const ths = [...document.querySelectorAll('table[data-list="internal_labor"] thead th')].map(t => t.textContent.trim()); const i = ths.indexOf("성명");
      const el = document.querySelector('[data-bind="internal_labor.1.emp_id"]'); return [ths.indexOf("사번") > i ? "사번" : ths.join("|"), el.value, el.classList.contains("temp-id"), !!document.querySelector(".emp-notes")]; });
    await page.click('[data-act="splitRow"][data-args=\'["internal_labor",1]\']');
    await page.waitForSelector(".dialog-form");
    await page.selectOption('.dialog [data-key="from"]', "2026-04"); await page.selectOption('.dialog [data-key="grade"]', "책임");
    await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => PC.App.S.proj.internal_labor.length === 3, null, { timeout: 3000 }).catch(() => {});
    const split = await page.evaluate(() => { const [, a, b] = PC.App.S.proj.internal_labor; return [a.staff_id, b.staff_id, a.emp_id === b.emp_id, b.grade, Object.keys(b.mm).join()]; });
    await page.fill('[data-bind="internal_labor.1.emp_id"]', "0012345"); await page.keyboard.press("Tab");
    await page.waitForSelector(".dialog"); const sameMsg = await page.textContent(".dialog"); await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => PC.App.S.proj.internal_labor[2].emp_id === "0012345", null, { timeout: 3000 }).catch(() => {});
    const empFilled = await page.evaluate(() => PC.App.S.proj.internal_labor.map(r => r.emp_id));
    check("사번/ID column (in the [제안·부가정보] group, after 성명; temp ID dimmed, note shown); split from a month makes a new row (new staff ID, same emp ID, new grade); a real ID offers to fill the same-name rows (text, leading zero kept)",
      empUi[0] === "사번" && /-I0\d$/.test(empUi[1]) && empUi[2] && empUi[3] && split[0] !== split[1] && split[2] && split[3] === "책임" && split[4] === "2026-04,2026-05,2026-06"
        && sameMsg.includes("같은 이름") && empFilled[1] === "0012345" && empFilled[2] === "0012345", JSON.stringify({ empUi, split, empFilled }));
    // 사번별 보기: 나눈 두 줄(같은 사번)이 한 사람으로 — 직급 두 개 · MM 합. 읽기 전용, [줄별 보기]로 돌아감
    await page.click('[data-act="toggleEmpView"][data-args*="internal_labor"]');
    const ev = await page.evaluate(() => ({ rows: [...document.querySelectorAll("table.emp-view tbody tr:not(.total)")].map(tr => [tr.cells[0].textContent.trim(), tr.cells[2].querySelectorAll(".emp-part").length]), inputs: document.querySelectorAll("table.emp-view input").length, grid: !!document.querySelector('table[data-list="internal_labor"]'), note: document.querySelector(".emp-notes").textContent }));
    await page.click('[data-act="toggleEmpView"][data-args*="internal_labor"]');
    const evBack = await page.evaluate(() => !!document.querySelector('table[data-list="internal_labor"]'));
    check("Internal staffing by 사번: split rows shown as one person with both grades (read only), and back to rows", ev.rows.length === 2 && ev.rows[1][0] === "0012345" && ev.rows[1][1] === 2 && ev.inputs === 0 && !ev.grid && /줄 3개/.test(ev.note) && evBack, JSON.stringify({ ev, evBack }));
    for (let k = 0; k < 3; k++) await page.keyboard.press("Control+z");
    let merged = "";
    try { merged = execFileSync("python3", ["-c", `import openpyxl,sys;wb=openpyxl.load_workbook(sys.argv[1]);ws=wb["01_통합보고"];r=[k for k in range(1,60) if ws.cell(k,2).value=="프로젝트 설명"][0];m=[str(x) for x in ws.merged_cells.ranges if x.min_row==r][0];print(m, ws.row_dimensions[r].height, ws["B1"].font.b, ws.cell(r,2).fill.fgColor.rgb, ws["A1"].parent.column_dimensions["A"].width, len(wb.sheetnames))`, rpath], { encoding: "utf8" }).trim(); } catch (e) { merged = "openpyxl: " + e.message.split("\n")[0]; }
    check("Report: styled like the company form (gray labels, merged description C:J with a fitted row height)", /^C\d+:J\d+ \d+(\.\d+)? True FFEEF2F7 2(\.0)? 3$/.test(merged) && Number(merged.split(" ")[1]) >= 30, merged);
    // 양식 출력: templates 의 기본 양식(처음 연결할 때 넣어 줌)에 값을 채워 새 이름으로 — 양식의 서식은 그대로
    await page.click('[data-act="showTab"][data-args*="info"]');
    await page.fill(B("project_type"), "SI-AD"); await page.keyboard.press("Tab");
    await page.click('[data-act="showTab"][data-args*="settings"]'); await page.evaluate(id => PC.App.A.showSettings(id), "approvers");
    await page.fill(B("settings.approvers.0"), "김철수"); await page.keyboard.press("Tab");
    await page.click('[data-act="showTab"][data-args*="info"]');
    const tplList = await page.evaluate(() => PC.Store.listTemplates());
    const [tdl] = await Promise.all([page.waitForEvent("download"), (async () => { await page.click("#btnReview"); await page.waitForSelector("#revOk"); await page.check('input[name="revOpt"][value="template"]'); await page.selectOption("#revTplSel", "Offline사업검토서_단가고정.xlsx"); await page.click("#revOk"); })()]);
    const tpath = path.join(require("os").tmpdir(), `pmhubcost_tpl_${Date.now()}.xlsx`);
    await tdl.saveAs(tpath);
    const tname = await page.evaluate(() => window.__lastDownload);
    let tchk = "";
    try { tchk = execFileSync("python3", ["-c", `import openpyxl,sys;ws=openpyxl.load_workbook(sys.argv[1])["사업개요"];wv=openpyxl.load_workbook(sys.argv[1],data_only=True)["사업개요"];print(ws["D8"].value, ws["D8"].number_format, ws["I8"].value, ws["F4"].value, ws["B7"].fill.fgColor.rgb, ws["D9"].value, round(wv["F13"].value,4), ws["E26"].number_format, len(ws.merged_cells.ranges), ws.column_dimensions["A"].hidden, ws["D19"].value, wv["D19"].value, sep="|")`, tpath], { encoding: "utf8" }).trim(); } catch (e) { tchk = "openpyxl: " + e.message.split("\n")[0]; }
    check("Template output: built-in 사업검토서 seeded in templates/, values filled with the template's formats kept, file named 양식_ID_이름_최종작성일",
      tplList.includes("Offline사업검토서_단가고정.xlsx") && tplList.includes("Offline사업검토서_단가변경.xlsx") && /^Offline사업검토서_단가고정_PRJ-2026-01_차세대 원가·공정 시스템 구축_\d{8}\.xlsx$/.test(tname) && /^240000000\|"₩"#,##0\|SI-AD\|김철수\|(FF|00)D9D9D9\|2026\.01\.01 ~ 2026\.06\.30 \(6개월\)\|0\.\d+\|0\.00%\|\d+\|True\|=SUM\(D13:D18\)\|125400000$/.test(tchk), JSON.stringify({ tplList, tname, tchk }));
    const ttoast = await page.evaluate(() => document.getElementById("toasts").textContent);
    // [관리자용] 배포용 기본 양식: 연결한 폴더의 templates 양식을 담은 builtin-templates.js (같은 형식, 같은 내용)
    await page.click('[data-act="showTab"][data-args*="settings"]');
    await page.evaluate(() => { PC.App.A.showSettings("forms"); const o = PC.UI.download; PC.UI.download = (b, n) => { window.__builtinJs = b; PC.UI.download = o; return o(b, n); }; });
    await page.click('[data-act="buildBuiltinTemplates"]'); await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => window.__builtinJs, null, { timeout: 5000 }).catch(() => {});
    // 받은 JS 는 Node 에서 실행해 봄 (화면은 엄격 CSP 라 eval 불가)
    const btRaw = await page.evaluate(async () => {
      const js = await window.__builtinJs.text();
      const f = await PC.Store.templateFile("Offline사업검토서_단가고정.xlsx"), u = new Uint8Array(await f.arrayBuffer()); let s = ""; u.forEach(x => { s += String.fromCharCode(x); });
      return { js, file0: btoa(s), admin: !!document.querySelector(".admin-card .admin-tag"), name: window.__lastDownload };
    });
    const box = {}; require("vm").runInNewContext(btRaw.js, { window: box, self: box });
    const all = (box.PC || {}).BUILTIN_TEMPLATES || {}, btNames = Object.keys(all);
    const bt = { names: btNames, same: all["Offline사업검토서_단가고정.xlsx"] === btRaw.file0, admin: btRaw.admin, name: btRaw.name };
    check("[Admin] Build default templates: downloads builtin-templates.js holding the folder's templates (same bytes), shown as admin-only",
      bt.names.includes("Offline사업검토서_단가고정.xlsx") && bt.names.includes("Offline사업검토서_단가변경.xlsx") && bt.same && bt.admin && bt.name === "builtin-templates.js", JSON.stringify(bt));
    await page.click('[data-act="showTab"][data-args*="info"]');
    check("Template output: totals are formulas with values, and the check against the program passes", /합계 수식 검증 \d+개 항목 일치/.test(ttoast) && !(await page.$(".overlay")), ttoast);
    // v1.8.0 견적: 근무지 견적 할인율 · 근무지별 제안금액 · 매트릭스 입력 · 제안 단가표 [사용 안 함] · 열 너비 맞춤(고정 열 포함)
    {
      await page.evaluate(() => { const p = PC.App.S.proj; p.features.sites = true; p.settings.site_discount_rates = { "고객사": 5 };
        const lv = p.settings.proposal_levels || [];
        p.estimate.labor = [{ role: "PMO", level: lv[0], site: "본사", mm: 2, unit_price: "", memo: "" }, { role: "개발자", level: lv[2], site: "고객사", mm: 10, unit_price: "", memo: "" }];
        PC.App.S.tab = "estimate"; PC.App.render(); });
      const siteRows = await page.$$eval("table.est-3col tr.est-grp", rs => rs.map(r => r.cells[0].textContent.trim().split(" ")[0] + ":" + (r.cells[2].querySelector("input") || {}).placeholder));
      const prIn = page.locator('input[data-bind="estimate.stage_rates.pr.본사"]');
      await prIn.fill("2"); await prIn.press("Tab"); await page.waitForTimeout(150);
      const prRate = await page.evaluate(() => { const e = PC.App.S.proj.estimate, g = PC.Calc.calculateEstimate(e, PC.App.S.proj.settings).stages.pr.groups.find(x => x.key === "본사"); return `${e.stage_rates.pr["본사"]}:${g.rate}`; });
      await page.click('[data-act="setEstView"][data-args*="matrix"]');
      const mx = await page.evaluate(() => ({ inputs: document.querySelectorAll("table.est-mx input").length, roles: [...document.querySelectorAll("table.est-mx tbody tr:not(.est-mx-sum)")].map(r => r.cells.length > 1 ? r.cells[1].textContent.trim() : "(" + r.textContent.trim().slice(0, 40) + ")").join(), amt: !!document.querySelector("table.est-mx tr.est-mx-sum .est-mx-amt") }));
      const added = mx.inputs === 0 && mx.roles === "PMO,개발자" && mx.amt;
      await page.click('[data-act="setEstView"][data-args*="list"]');
      await page.evaluate(() => { PC.App.S.tab = "settings"; PC.App.A.showSettings("proposal_rates"); });
      const off0 = await page.$$eval("td.prop-off", x => x.length);
      await page.click('[data-act="setPropOffMode"][data-args*="true"]');
      await page.click("td.prop-pick:not(.off) .prop-pick-btn");
      await page.click('[data-act="setPropOffMode"][data-args*="false"]');
      const offCnt = (await page.$$eval("td.prop-off", x => x.length)) - off0;
      await page.keyboard.press("Control+z");
      await page.evaluate(() => { PC.App.S.tab = "internal"; PC.App.render(); });
      const w0 = await page.evaluate(() => Math.round(document.querySelector("#panel table.grid thead th.fz:not(:first-child)").getBoundingClientRect().width));
      await page.dblclick("#panel table.grid thead th:last-child .col-rz");
      const fz = await page.evaluate(() => ({ set: [...document.querySelectorAll("#panel table.grid thead th.fz")].filter(th => th.classList.contains("rz-set")).length, all: document.querySelectorAll("#panel table.grid thead th.fz").length }));
      await page.evaluate(() => { PC.Grid.resetWidths(); PC.App.S.tab = "expense"; PC.App.render(); });
      const monthX = await page.$$eval("#panel table.grid", ts => [...new Set(ts.filter(t => t.querySelector("th.m")).map(t => Math.round(t.querySelector("th.m").getBoundingClientRect().left)))]);
      const fit12 = await page.evaluate(() => { const t = document.querySelector("#panel table.grid th.m").closest("table"); return [PC.App.S.calc.months.length, Math.round(t.getBoundingClientRect().width), t.parentElement.clientWidth, [...t.tHead.rows[0].cells].filter(c => !c.classList.contains("m")).map(c => c.textContent.trim().slice(0, 6) + ":" + Math.round(c.getBoundingClientRect().width) + (c.classList.contains("rz-set") ? "*" : "")).join(" ")]; });
      await page.evaluate(() => { PC.App.S.tab = "internal"; PC.App.render(); });
      check("Expense: month columns start at the same x in every expense table; 12 months fit without scrolling", monthX.length === 1 && (fit12[0] > 12 || fit12[1] <= fit12[2]), JSON.stringify({ monthX, fit12 }));
      // 고정 열 너비를 끄는 동안에도 본문 줄이 머리글과 함께 움직임
      await page.evaluate(() => { PC.App.S.tab = "internal"; PC.App.render(); });
      const hb = await (await page.$("#panel table.grid[data-freeze] thead th.fz:nth-child(2) .col-rz")).boundingBox();
      await page.mouse.move(hb.x + 2, hb.y + 5); await page.mouse.down(); await page.mouse.move(hb.x + 80, hb.y + 5, { steps: 5 }); await page.waitForTimeout(50);
      const dragX = await page.evaluate(() => { const t = document.querySelector("#panel table.grid[data-freeze]"); return [t.tHead.rows[0].cells[2], t.tBodies[0].rows[0].cells[2]].map(c => Math.round(c.getBoundingClientRect().left)); });
      await page.mouse.up(); await page.evaluate(() => { PC.Grid.resetWidths(); PC.App.render(); });
      check("Frozen columns: while dragging a header width, body cells move with the header", dragX[0] === dragX[1], JSON.stringify(dragX));
      check("Estimate v1.8.0: per-site rows with site discount, matrix cell creates a row, proposal cell can be set unused, header double-click fits frozen columns too",
        /^본사:/.test(siteRows[0]) && siteRows[1] === "고객사:5" && prRate === "2:2" && added && offCnt === 1 && fz.all > 0 && fz.set === fz.all, JSON.stringify({ siteRows, prRate, mx, offCnt, w0, fz }));
    }
    // 기본 양식: 프로그램을 바꾼 뒤 폴더 양식이 다르면 물음 → [그대로 두기] = 버전만 기록 + 사업검토서 창에 '새 양식 있음' → [최신 양식 업데이트] = 이전 양식 backups 로
    await page.evaluate(async () => {
      const t = await PC.Store.dir.getDirectoryHandle("templates"), put = async (n, b) => { const w = await (await t.getFileHandle(n, { create: true })).createWritable(); await w.write(b); await w.close(); };
      await put("Offline사업검토서_단가변경.xlsx", new Blob(["회사에서 고친 양식"])); await put(".template_version", new Blob(["0.0.1"]));
      window.__ac = PC.App.afterConnect(false);
    });
    await page.waitForSelector('.dialog button[data-id="keep"]'); const tplAsk = await page.textContent(".dialog");
    await page.click('.dialog button[data-id="keep"]'); await page.evaluate(() => window.__ac);
    const keepSt = await page.evaluate(async () => { const t = await PC.Store.dir.getDirectoryHandle("templates"); return { ver: await (await (await t.getFileHandle(".template_version")).getFile()).text(), diffs: await PC.Store.templateDiffs() }; });
    await page.click("#btnReview"); await page.waitForSelector("#revOk");
    const tagShown = !!(await page.$("#revTplNew"));
    await page.click("#revSyncTpl"); await page.waitForSelector('.dialog button[data-id="ok"]'); await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => !document.querySelector("#revTplNew"), null, { timeout: 5000 }).catch(() => {});
    const upd = await page.evaluate(async () => {
      const bk = []; for await (const [n] of (await PC.Store.dir.getDirectoryHandle("backups")).entries()) bk.push(n);
      return { tag: !!document.querySelector("#revTplNew"), diffs: await PC.Store.templateDiffs(), backup: bk.some(n => /^Offline사업검토서_단가변경_.+\.xlsx$/.test(n)) };
    });
    await page.click("#revCancel");
    check("Default templates after an update: differing folder template asks first; keep records the version and flags '새 양식 있음'; update backs up the old one",
      /Offline사업검토서_단가변경\.xlsx/.test(tplAsk) && keepSt.ver.trim() === (await page.evaluate(() => PC.CONFIG.VERSION)) && keepSt.diffs.length === 1 && tagShown && !upd.tag && !upd.diffs.length && upd.backup,
      JSON.stringify({ keepSt, tagShown, upd }));
    await page.keyboard.press("Control+z"); await page.keyboard.press("Control+z");
    check("Theme button says Dark in light mode", (await page.textContent("#btnTheme")).trim() === "Dark");
    if (shotDir) {
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, "light_info.png") });
      for (const tab of ["internal", "external", "stats", "expense", "phase", "settings"]) { await page.click(`[data-act="showTab"][data-args*="${tab}"]`); await page.screenshot({ path: path.join(shotDir, `light_${tab}.png`), fullPage: true }); }
      for (const sub of ["vendors", "proposal_rates", "grades", "accounts", "masterfile"]) { await page.evaluate(id => PC.App.A.showSettings(id), sub); await page.screenshot({ path: path.join(shotDir, `light_settings_${sub}.png`), fullPage: true }); }
      await page.evaluate(id => PC.App.A.showSettings(id), "grades");
      for (let k = 0; k < 4; k++) { await page.fill('input[data-new="settings.internal_grades"]', `등급${k}`); await page.keyboard.press("Enter"); await page.evaluate(() => document.activeElement.blur()); }
      await page.screenshot({ path: path.join(shotDir, "light_settings_more.png"), fullPage: true });
      for (let k = 0; k < 4; k++) await page.keyboard.press("Control+z");
      await page.click('[data-act="toggleTheme"]');
      for (const tab of ["internal", "info"]) { await page.click(`[data-act="showTab"][data-args*="${tab}"]`); await page.screenshot({ path: path.join(shotDir, `dark_${tab}.png`) }); }
      await page.click('[data-act="toggleTheme"]');
    }
    // 버전 저장: 이름 · 메모 → 파일에 함께 저장. 자료를 바꾸면 [버전] 탭에서 차이 · 불러오기
    check("Top bar has no [Save version] button (the version badge goes to the Versions tab)", !(await page.$('header [data-act="saveVersion"]')) && await page.getAttribute("#projVerBadge", "data-act") === "goVersions");
    await page.click('[data-act="showTab"][data-args*="versions"]');
    await page.click('#panel [data-act="saveVersion"]');
    await page.waitForSelector(".dialog-form");
    const vname = await page.inputValue('.dialog [data-key="name"]');
    await page.fill('.dialog [data-key="memo"]', "착수 보고 기준");
    await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => PC.App.S.file === "PRJ-2026-01.xlsx" && !document.getElementById("saveState").classList.contains("dirty"), null, { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => { PC.App.S.proj.contract_revenue = 260000000; PC.App.S.proj.external_labor = []; PC.App.render(); });
    await page.click('[data-act="showTab"][data-args*="versions"]');
    const vt = await page.evaluate(() => ({ n: PC.App.S.proj.versions.length, memo: PC.App.S.proj.versions[0].memo, rows: [...document.querySelectorAll(".ver-cmp table")[0].tBodies[0].rows].map(r => r.innerText.replace(/\s+/g, " ").trim()) }));
    const fileVer = await page.evaluate(async () => { const wb = await PC.Xlsx.read(await (await (await PC.Store.dir.getDirectoryHandle("projects")).getFileHandle("PRJ-2026-01.xlsx")).getFile()); return { rows: wb.sheet("08_Versions").rows.length, json: PC.Workbook.readStateJson(wb).versions.length }; });
    check("Save as version: name (suggested 초기 계획) + memo stored in the project file; Versions tab compares it with the current screen", vname === "초기 계획" && vt.n === 1 && vt.memo === "착수 보고 기준" && fileVer.rows === 2 && fileVer.json === 1 && vt.rows.some(t => t.startsWith("계약 매출") && t.endsWith("+20,000,000")) && vt.rows.some(t => t.startsWith("외주 인건비") && /-[\d,]+$/.test(t)), JSON.stringify({ vname, vt, fileVer }));
    await page.click('[data-act="restoreVersion"]'); await page.click('.dialog button[data-id="ok"]');
    const rv = await page.evaluate(() => ({ rev: PC.App.S.proj.contract_revenue, ext: PC.App.S.proj.external_labor.length, n: PC.App.S.proj.versions.length }));
    check("Restoring a version brings its data back (versions kept)", rv.rev === 240000000 && rv.ext === 1 && rv.n === 1, JSON.stringify(rv));
    // 버전 덮어쓰기: 같은 번호 · 이름에 지금 자료
    await page.evaluate(() => { PC.App.S.proj.contract_revenue = 255000000; PC.App.render(); });
    await page.click('[data-act="overwriteVersion"]'); await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => PC.App.S.proj.versions[0].data.contract_revenue === 255000000 && !document.getElementById("saveState").classList.contains("dirty"), null, { timeout: 5000 }).catch(() => {});
    const ow = await page.evaluate(() => ({ n: PC.App.S.proj.versions.length, no: PC.App.S.proj.versions[0].no, name: PC.App.S.proj.versions[0].name, rev: PC.App.S.proj.versions[0].data.contract_revenue }));
    check("A saved version can be overwritten with the current data (same number and name)", ow.n === 1 && ow.no === 1 && ow.name === "초기 계획" && ow.rev === 255000000, JSON.stringify(ow));
    // v1.10.0 버전 비교 [인력 변경]: 공수를 줄이면 요약 표 「공수 변경」, 사람 줄에 변경 사유를 쓰면 프로젝트에 남음
    const plMm0 = await page.evaluate(() => { const r = PC.App.S.proj.internal_labor[0], v = r.mm["2026-03"]; r.mm["2026-03"] = 0.5; PC.App.render(); return v; });
    await page.click('[data-act="setPlanView"][data-args*="staff"]');
    await page.fill('.plan-staff input[data-bind^="change_notes."]', "고객 요청");
    await page.keyboard.press("Tab");
    const pl = await page.evaluate(() => ({ sum: document.querySelector(".plan-sum tbody tr").innerText.replace(/\s+/g, " ").trim(), head: document.querySelector(".plan-head").innerText,
      rows: document.querySelectorAll(".plan-staff tbody tr").length, notes: Object.values(PC.App.S.proj.change_notes || {}), gantt: !!document.querySelector(".plan-gantt"), chart: !!document.querySelector(".plan-chart") }));
    check("Versions [인력 변경]: less MM shows as 공수 변경 within the same contract, the reason is kept", /^공수 변경 1명 -0\.50 -/.test(pl.sum) && /계약 내 계획 변경/.test(pl.head) && pl.rows === 1 && pl.notes.join() === "고객 요청" && pl.gantt && pl.chart, JSON.stringify(pl));
    await page.evaluate(v => { PC.App.S.proj.internal_labor[0].mm["2026-03"] = v; PC.App.S.proj.change_notes = {}; PC.App.A.setPlanView("amount"); }, plMm0);
    await page.evaluate(() => { PC.App.S.proj.contract_revenue = 240000000; PC.App.render(); });
    if (shotDir) await page.screenshot({ path: path.join(shotDir, "light_versions.png"), fullPage: true });
    await page.keyboard.press("Control+s");
    await page.waitForFunction(() => PC.App.S.file === "PRJ-2026-01.xlsx");
    check("Saving a new project creates projects/<ID>.xlsx and lists it", (await page.$$eval("#projectSelect option", o => o.map(x => x.value))).includes("PRJ-2026-01.xlsx"));
    await page.click('[data-act="showTab"][data-args*="info"]');
    await page.click('[data-act="deleteProject"]'); await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(() => !PC.App.S.file);
    const del = await page.evaluate(async () => { const o = []; for await (const [n] of (await (await PC.Store.dir.getDirectoryHandle("backups")).getDirectoryHandle("deleted")).entries()) o.push(n); return o; });
    check("Deleting moves the file to backups/deleted", del.length === 1 && del[0].startsWith("PRJ-2026-01_deleted_"), del.join());

    // 바뀐 내용이 있을 때 다른 프로젝트로 가면 묻기
    await page.fill('[data-bind="project_name"]', "고침"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.getElementById("saveState").classList.contains("dirty"), null, { timeout: 3000 }).catch(() => {});
    await page.selectOption("#projectSelect", "PRJ-V4-OLD.xlsx");
    await page.waitForSelector(".dialog");
    check("Leaving unsaved changes asks first (save / discard / cancel)", (await page.textContent(".dialog")).includes("저장하지 않은 변경"));
    await page.click('.dialog button[data-id="cancel"]');
    check("Cancel keeps the current project", await page.evaluate(() => PC.App.S.proj.project_name === "고침" && document.getElementById("projectSelect").value === ""));
    await page.evaluate(() => PC.App.setProject(PC.Model.newProject(PC.App.S.master), null, null));

    // 업로드 양식 열기
    await page.setInputFiles("#uploadInput", path.join(ROOT, "data/templates/project_upload_template.xlsx"));
    await page.waitForFunction(() => PC.App.S.proj.project_id !== PC.Model.newProject(PC.App.S.master).project_id);
    const up = await page.evaluate(() => ({ id: PC.App.S.proj.project_id, name: PC.App.S.proj.project_name, dirty: document.getElementById("saveState").textContent }));
    check("The v4 upload template opens as a new unsaved project", up.id === "PRJ-2026-02" && up.dirty.includes("저장 안 됨"), JSON.stringify(up));

    // 저장한 파일을 원본 v4(openpyxl)가 읽을 수 있는지
    const bytes = await page.evaluate(async () => { const f = await (await (await PC.Store.dir.getDirectoryHandle("projects")).getFileHandle("PRJ-V4-OLD.xlsx")).getFile(); return Array.from(new Uint8Array(await f.arrayBuffer())); });
    const tmp = path.join(require("os").tmpdir(), `pmhubcost_${Date.now()}.xlsx`);
    fs.writeFileSync(tmp, Buffer.from(bytes));
    let py = "";
    try { py = execFileSync("python3", ["-c", `import openpyxl,json,sys;wb=openpyxl.load_workbook(sys.argv[1]);ws=wb["State_Master"];print(json.loads("".join(str(r[0]) for r in ws.iter_rows(values_only=True) if r[0]))["project_id"], ws.sheet_state)`, tmp], { encoding: "utf8" }).trim(); } catch (e) { py = "python/openpyxl unavailable: " + e.message.split("\n")[0]; }
    check("The saved project data (hidden State_Master, column A pieces) is readable by another tool (openpyxl)", py === "PRJ-V4-OLD hidden", py);
    // 프로젝트 ID 변경: 저장한 프로젝트는 읽기 전용 칸 + [ID 변경] — 같은 ID 는 창에서 막고, 복사를 고르면 새 파일로 바로 저장
    await page.evaluate(() => { PC.App.S.savedRev = PC.App.S.rev; });
    await page.selectOption("#projectSelect", "PRJ-V4-OLD.xlsx");
    if (await page.$(".dialog button[data-id='discard']")) await page.click(".dialog button[data-id='discard']");
    await page.waitForFunction(() => PC.App.S.file === "PRJ-V4-OLD.xlsx", null, { timeout: 5000 }).catch(() => {});
    // 작업용 사업검토서: 내려받기 (시트 · 노랑 칸 잠금 해제) → MM 하나 고친 파일 올리기 → 미리보기 → 버전 저장 후 반영
    await page.evaluate(() => { const orig = PC.UI.download; PC.UI.download = (b, n) => { window.__lastDownload = n; return orig(b, n); }; });
    await page.click("#btnReview"); await page.waitForSelector("#revOk");
    await page.check('input[name="revOpt"][value="working"]');
    const [wdl] = await Promise.all([page.waitForEvent("download"), page.click("#revOk")]);
    const wpath = path.join(require("os").tmpdir(), `pmhubcost_working_${Date.now()}.xlsx`);
    await wdl.saveAs(wpath);
    const PCw = load(["calc", "xlsx", "model", "formula", "working"]);
    const wwb = await PCw.Xlsx.read(fs.readFileSync(wpath));
    check("Working review downloads with input sheets and hidden info (안내 · 사업개요 · 원가상세 · 경비 · 분할계약 · 분할계약_경비 · 검증)",
      PCw.Working.isBook(wwb) && ["안내", "사업개요", "원가상세", "경비", "분할계약", "분할계약_경비", "검증"].every(n => wwb.sheet(n)) && /^작업용_사업검토서_PRJ-V4-OLD\.xlsx$/.test(await page.evaluate(() => window.__lastDownload)), wwb.sheets.map(x => x.name).join());
    const wd = PCw.Working.read(wwb), wh = wd.staff.head, wm = wd.staff.months[0];
    const wid = wd.staff.rows[0][wh["인력ID"]], vers0 = await page.evaluate(() => (PC.App.S.proj.versions || []).length);
    wd.staff.rows[0][wm[1]] = 3.5;
    const wproj = await page.evaluate(() => JSON.parse(JSON.stringify(PC.App.S.proj)));
    // 고친 파일: 같은 프로젝트에서 그 칸만 바꿔 다시 만든 것 (프로그램이 읽는 칸은 같음)
    const wedit = JSON.parse(JSON.stringify(wproj)), wrow = wedit.internal_labor.concat(wedit.external_labor).find(r => r.staff_id === wid);
    wrow.mm = Object.assign({}, wrow.mm, { [wm[0]]: 3.5 });
    const wsheets = PCw.Working.build(wedit, PCw.Calc.calculateProjectCost(wedit, wedit.settings), { stamp: PCw.Working.read(wwb).meta.stamp });
    const wup = path.join(require("os").tmpdir(), `pmhubcost_working_edit_${Date.now()}.xlsx`);
    fs.writeFileSync(wup, Buffer.from(await (await PCw.Xlsx.build(wsheets)).arrayBuffer()));
    await page.setInputFiles("#uploadInput", wup);   // 파일 경로는 영문으로 (Playwright 가 한글 경로 파일을 조용히 못 올림)
    await page.waitForSelector(".dialog", { timeout: 8000 }).catch(() => {});
    const wprev = await page.textContent(".dialog");
    check("Uploading a working review shows the changes and cost before → after", /바뀐 내용 1건/.test(wprev) && wprev.includes(`${wm[0]} MM`) && /총 원가 .+ → /.test(wprev), wprev.slice(0, 300));
    await page.click('.dialog button[data-id="ok"]');
    await page.waitForFunction(n => (PC.App.S.proj.versions || []).length > n && !document.getElementById("saveState").classList.contains("dirty"), vers0, { timeout: 5000 }).catch(() => {});
    const wafter = await page.evaluate(([id, m]) => { const p = PC.App.S.proj, r = p.internal_labor.concat(p.external_labor).find(x => x.staff_id === id); const v = p.versions[p.versions.length - 1]; return { mm: r.mm[m], ver: v.name, dirty: document.getElementById("saveState").classList.contains("dirty"), dlg: (document.querySelector(".dialog") || {}).textContent || "" }; }, [wid, wm[0]]);
    check("Applying keeps the old data as version '엑셀 반영 전' and saves", wafter.mm === 3.5 && wafter.ver === "엑셀 반영 전" && !wafter.dirty, JSON.stringify(wafter));
    await page.click('[data-act="showTab"][data-args*="info"]');
    const roId = await page.$eval('#panel input.readonly-inp[aria-label="프로젝트 ID"]', e => e.readOnly).catch(() => false);
    await page.click('#panel [data-act="changeProjectId"]');
    await page.click(".dialog .btn.primary");
    const sameErr = await page.textContent(".dialog .form-err").catch(() => "");
    await page.fill('.dialog [data-key="id"]', "PRJ-V4-COPY");
    await page.selectOption('.dialog select[data-key="mode"]', "copy");
    await page.click(".dialog .btn.primary");
    await page.waitForFunction(() => PC.App.S.file === "PRJ-V4-COPY.xlsx" && (PC.App.S.list || []).some(x => x.file === "PRJ-V4-COPY.xlsx"), null, { timeout: 5000 }).catch(() => {});
    const idc = await page.evaluate(() => ({ file: PC.App.S.file, list: (PC.App.S.list || []).map(x => x.file).filter(f => /PRJ-V4/.test(f)).sort() }));
    check("Project ID: read-only field with [ID 변경]; the same ID is refused in the dialog; copy saves a new file and keeps the old one",
      roId && /같습니다/.test(sameErr) && idc.file === "PRJ-V4-COPY.xlsx" && idc.list.join() === "PRJ-V4-COPY.xlsx,PRJ-V4-OLD.xlsx", JSON.stringify({ roId, sameErr, idc }));
    // 화면 상한 1920px: 견적서 · 단가 표는 읽기 좋은 너비, 소제목 버튼은 표 오른쪽 끝 / 월별 표 화면은 [넓게] = 제목줄부터 전체 화면, Esc 로 돌아옴
    await page.setViewportSize({ width: 2560, height: 1200 });
    const fitOf = async (tab, sub) => { await page.evaluate(([t, s]) => { PC.App.S.tab = t; if (s) PC.App.S.settingsTab = s; PC.App.render(); }, [tab, sub]);
      return page.evaluate(() => { const panel = document.getElementById("panel"), sec = panel.querySelector(".sec-head .bar-group .btn") ? panel.querySelector(".sec-head") : null;
        const wrap = sec ? sec.parentElement.querySelector(".tbl-wrap") : panel.querySelector(".tbl-wrap");
        const btns = sec ? [...sec.querySelectorAll(".bar-group .btn")] : [];
        return { panel: Math.round(panel.getBoundingClientRect().width), table: wrap ? Math.round(wrap.getBoundingClientRect().width) : 0, over: wrap ? wrap.scrollWidth - wrap.clientWidth : -1,
          gap: btns.length && wrap ? Math.round(Math.abs(Math.max(...btns.map(b => b.getBoundingClientRect().right)) - wrap.getBoundingClientRect().right)) : -1 }; }); };
    const wEst = await fitOf("estimate"), wRate = await fitOf("settings", "rates"), wAcc = await fitOf("settings", "accounts"), wInt = await fitOf("internal");
    check("Screen cap 1920px (넓게): estimate and settings tables stop at 기본 1520px with section buttons at the table's right edge; no stray 3px scroll from the last column's resize handle",
      wEst.table <= 1520 && wEst.gap >= 0 && wEst.gap <= 2 && wEst.over === 0 && wRate.table <= 1520 && wRate.gap >= 0 && wRate.gap <= 2 && wAcc.table <= 1520 && wInt.panel <= 1880 && wInt.panel > 1800, JSON.stringify({ wEst, wRate, wAcc, wInt }));
    await page.click('#panel [data-act="toggleFull"]');
    const fOn = await page.evaluate(() => ({ full: document.documentElement.dataset.full === "1", top: !!document.querySelector(".sticky-inner").offsetParent, save: !!document.getElementById("btnSave").offsetParent, panel: Math.round(document.getElementById("panel").getBoundingClientRect().width), btn: (document.querySelector('#panel [data-act="toggleFull"]') || {}).textContent }));
    await page.keyboard.press("Escape");
    const fOff = await page.evaluate(() => ({ full: !!document.documentElement.dataset.full, top: !!document.querySelector(".sticky-inner").offsetParent }));
    const fEst = await page.evaluate(() => { PC.App.S.tab = "estimate"; PC.App.render(); return !!document.querySelector('#panel [data-act="toggleFull"]'); });
    check("Month-table screens: [넓게] hides the summary · tabs (top menu with [저장] stays) and fills the screen from the title row; [좁게] / Esc returns; other tabs have no such button",
      fOn.full && !fOn.top && fOn.save && fOn.panel > 2400 && fOn.btn === "좁게" && !fOff.full && fOff.top && !fEst, JSON.stringify({ fOn, fOff, fEst }));
    await page.setViewportSize({ width: 1440, height: 900 });
    // ---------- v1.8.4: 알림 위치 · 작은 경비 화면은 펼친 채 ----------
    {
      const tp = await page.evaluate(() => { PC.UI.toast("시험 알림", "ok"); const b = document.querySelector(".notice-box").getBoundingClientRect(), bar = document.querySelector(".topbar").getBoundingClientRect(); return { top: Math.round(b.top), bar: Math.round(bar.bottom), h: innerHeight }; });
      check("Alerts show at the top, just under the menu bar (not at the bottom)", tp.top >= tp.bar && tp.top < tp.bar + 40, JSON.stringify(tp));
      const sm = await page.evaluate(() => { PC.App.A.showTab("expense"); const p = document.getElementById("panel"); return { folded: p.querySelectorAll("tr.fold-total").length, rows: p.querySelectorAll('table.grid[data-list="general_expenses"] tr[data-row]').length, v: p.querySelectorAll("table.grid[data-v]").length }; });
      check("Small expense screen (≤ 60 rows): tables open, drawn in full as before", sm.folded === 0 && sm.rows > 0 && sm.v === 0, JSON.stringify(sm));
    }
    // ---------- v1.9.0: 너무 큰 숫자는 받지 않음 · 견적을 매출에 적용한 뒤 견적이 바뀌면 [다시 적용] ----------
    {
      const big = await page.evaluate(async () => {
        PC.App.A.showTab("internal");
        const el = document.querySelector('#panel [data-bind="internal_labor.0.target_mm"]') || document.querySelector('#panel [data-type="mm"][data-bind^="internal_labor.0."]');
        const path = el.dataset.bind, before = path.split(".").reduce((o, k) => o[k], PC.App.S.proj);
        el.value = "1e20"; el.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 100));
        return { same: path.split(".").reduce((o, k) => o[k], PC.App.S.proj) === before, finite: Number.isFinite(PC.App.S.calc.summary.total_cost), msg: (document.querySelector(".notice-box") || {}).textContent || "" };
      });
      check("A huge number typed by mistake (1e20) is refused with a message; the cost stays a number", big.same && big.finite && /너무 큽니다/.test(big.msg), JSON.stringify(big));
    }
    // ---------- 큰 프로젝트 (v1.8.3): 차세대 규모 시험 자료 — 압축 저장 · 보이는 줄만 그리기 · 편집할 때만 입력칸 · 속도 기준 ----------
    {
      const bigDir = fs.mkdtempSync(path.join(require("os").tmpdir(), "prjcost-big-"));
      execFileSync("node", [path.join(ROOT, "tools/make_big_sample.js"), bigDir], { stdio: "ignore" });
      const bigB64 = b64(path.join(bigDir, "PRJ-2026-NG01.xlsx"));
      fs.rmSync(bigDir, { recursive: true, force: true });
      await page.evaluate(async b => {
        const fh = await (await PC.Store.dir.getDirectoryHandle("projects")).getFileHandle("PRJ-2026-NG01.xlsx", { create: true });
        const w = await fh.createWritable(); await w.write(Uint8Array.from(atob(b), c => c.charCodeAt(0))); await w.close();
        await PC.App.openFile("PRJ-2026-NG01.xlsx");
        window.__frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
      }, bigB64);
      // 압축 저장: 다시 저장한 파일이 압축(DEFLATE)이고 작으며, 다시 열면 원가가 같음 (예전 압축 안 한 파일은 위 v4 · 기본 파일로 열림)
      const zipInfo = await page.evaluate(async () => {
        const before = PC.App.S.calc.summary.total_cost;
        PC.App.S.rev++; await PC.App.save();
        const f = await (await (await PC.Store.dir.getDirectoryHandle("projects")).getFileHandle("PRJ-2026-NG01.xlsx")).getFile();
        const b = new Uint8Array(await f.arrayBuffer()), v = new DataView(b.buffer);
        let deflated = 0, stored = 0;
        for (let i = 0; i + 46 < b.length; i++) if (v.getUint32(i, true) === 0x02014b50) { v.getUint16(i + 10, true) === 8 ? deflated++ : stored++; }
        await PC.App.openFile("PRJ-2026-NG01.xlsx");
        return { kb: Math.round(f.size / 1024), deflated, stored, same: PC.App.S.calc.summary.total_cost === before };
      });
      check("Big project saves compressed (DEFLATE, ~1.5MB instead of 28MB) and reopens with the same cost", zipInfo.kb < 3000 && zipInfo.deflated > 10 && zipInfo.same, JSON.stringify(zipInfo));
      await page.click('[data-act="showTab"][data-args*="external"]');
      const XT = 'table.grid[data-list="external_labor"]';
      const vs = () => page.evaluate(T => { const t = document.querySelector(T); return { v: t.dataset.v, rows: t.querySelectorAll("tbody tr[data-row]").length, inputs: t.querySelectorAll("input[data-bind], select[data-bind]").length, lz: t.querySelectorAll(".lz").length }; }, XT);
      const v1 = await vs();
      await page.evaluate(T => { const w = document.querySelector(T).closest(".tbl-wrap"); w.scrollTop = w.scrollHeight; }, XT);
      await page.waitForTimeout(300);
      const v2 = await page.evaluate(T => { const t = document.querySelector(T); return { rows: t.querySelectorAll("tbody tr[data-row]").length, last: !!t.querySelector('tr[data-row="379"]'), newRow: !!t.querySelector("tr.new-row") }; }, XT);
      check("Big table (380 people): only visible rows drawn (also at the bottom), cells are text until edited", v1.v === "1" && v1.rows < 100 && v1.inputs < 40 && v1.lz > 500 && v2.rows < 100 && v2.last && v2.newRow, JSON.stringify({ v1, v2 }));
      await page.click(`${XT} [data-lz="external_labor.370.role"]`);
      const act = await page.evaluate(() => ({ tag: document.activeElement.tagName, b: document.activeElement.dataset.bind }));
      await page.waitForTimeout(200);   // 글자 칸 → 입력칸으로 바뀐 직후 첫 글자를 잃지 않게 (1.10.0 에서도 가끔 실패하던 시험)
      await page.keyboard.type("시험역할");
      await page.evaluate(T => { document.querySelector(T).closest(".tbl-wrap").scrollTop = 0; }, XT);
      await page.waitForTimeout(400);
      const kept = await page.evaluate(() => PC.App.S.proj.external_labor[370].role);
      check("Clicking a text cell opens its input; a value being typed is saved when the cell scrolls out of view", act.tag === "INPUT" && act.b === "external_labor.370.role" && kept === "시험역할", JSON.stringify({ act, kept }));
      await page.click(`${XT} [data-lz="external_labor.0.mm.2026-06"]`);
      for (let i = 0; i < 70; i++) await page.keyboard.press("ArrowDown");
      const down = await page.evaluate(() => document.activeElement.dataset.bind);
      await page.keyboard.press("Tab");
      const tab = await page.evaluate(() => document.activeElement.dataset.bind);
      await page.waitForTimeout(200);   // 입력칸으로 바뀐 직후 첫 글자를 잃지 않게
      await page.keyboard.type("0.75"); await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      const ent = await page.evaluate(() => ({ v: PC.App.S.proj.external_labor[70].mm["2026-07"], b: document.activeElement.dataset.bind }));
      check("Keyboard in a big table: ↓ past the drawn rows, Tab to the next month, type + Enter saves and moves down", down === "external_labor.70.mm.2026-06" && tab === "external_labor.70.mm.2026-07" && ent.v === 0.75 && ent.b === "external_labor.71.mm.2026-07", JSON.stringify({ down, tab, ent }));
      await page.keyboard.press("Escape");
      await page.evaluate(T => { document.querySelector(T).closest(".tbl-wrap").scrollTop = 0; }, XT);
      await page.waitForTimeout(200);
      await page.click(`${XT} [data-lz="external_labor.0.name"]`);
      for (let i = 0; i < 99; i++) await page.keyboard.press("Shift+ArrowDown");
      const rng = await page.evaluate(() => ({ tsv: PC.Grid.rangeTsv(), want: PC.App.S.proj.external_labor.slice(0, 100).map(r => r.name).join("\r\n") }));
      check("Range select over 100 rows (most not drawn) copies the data", rng.tsv === rng.want, rng.tsv.slice(0, 60));
      await page.keyboard.press("Escape");
      await page.evaluate(() => PC.VGrid.reveal(document.querySelector('table.grid[data-list="external_labor"]'), 200));
      await page.click(`${XT} [data-lz="external_labor.200.role"]`);
      await page.evaluate(() => { const dt = new DataTransfer(); dt.setData("text/plain", "가1\t나1\n가2\t나2\n가3\t나3"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
      await page.waitForTimeout(300);
      await page.click(`${XT} [data-lz="external_labor.205.mm.2026-03"]`);
      await page.keyboard.type("0.3"); await page.keyboard.press("Control+r");
      await page.waitForTimeout(300);
      const pf = await page.evaluate(() => { const L = PC.App.S.proj.external_labor; return { roles: [200, 201, 202].map(i => L[i].role).join(), fill: [L[205].mm["2026-03"], L[205].mm["2028-12"]] }; });
      check("Paste (3 rows) and Ctrl+R fill right work in a big table", pf.roles === "가1,가2,가3" && pf.fill[0] === 0.3 && pf.fill[1] === 0.3, JSON.stringify(pf));
      const who = await page.evaluate(() => PC.App.S.proj.external_labor[333].name);
      await page.fill('[data-vfind="external_labor"]', who);
      await page.press('[data-vfind="external_labor"]', "Enter");
      const fd = await page.evaluate(() => ({ hit: (document.querySelector("tr.v-hit") || { dataset: {} }).dataset.row, n: document.querySelector(".vfind-n").textContent }));
      await page.click(`${XT} [data-lz="external_labor.333.vendor"]`);
      const selTag = await page.evaluate(() => document.activeElement.tagName);
      await page.keyboard.press("Escape");
      const fz = await page.evaluate(async T => { const t = document.querySelector(T), w = t.closest(".tbl-wrap"); const ws = () => [...t.tHead.rows[0].cells].map(c => Math.round(c.getBoundingClientRect().width)).join(); const before = ws();
        w.scrollLeft = 2000; w.scrollTop = 6000; await new Promise(r => setTimeout(r, 250)); w.scrollTop = 9000; await new Promise(r => setTimeout(r, 250));
        const td = t.querySelector("tbody tr[data-row] td.fz-last"); return { same: before === ws(), fz: !!td, left: td ? Math.round(td.getBoundingClientRect().left - w.getBoundingClientRect().left) : -1 }; }, XT);
      check("Find box jumps to an off-screen person; a select cell opens as a select; frozen name column and column widths hold while scrolling", fd.hit === "333" && /\/ /.test(fd.n) && selTag === "SELECT" && fz.same && fz.fz && fz.left >= 0 && fz.left < 700, JSON.stringify({ fd, selTag, fz }));
      // v1.9.0 인쇄: 큰 표는 보이는 줄만 그려 두므로 인쇄할 때 모든 줄을 그리고, 끝나면 다시 보이는 줄만
      const pr0 = await page.evaluate(async () => { const n = () => document.querySelectorAll('table.grid[data-list="external_labor"] tbody tr[data-row]').length; const a = n(); window.dispatchEvent(new Event("beforeprint")); const p = n(); window.dispatchEvent(new Event("afterprint")); await new Promise(r => setTimeout(r, 50)); return { a, p, b: n() }; });
      check("Printing a big table prints every row (380), then the screen goes back to the drawn rows", pr0.a < 100 && pr0.p === 380 && pr0.b < 100, JSON.stringify(pr0));
      const ea = await page.evaluate(async () => {
        PC.App.A.showTab("estimate"); PC.App.A.applyEstimate();
        const sub0 = document.getElementById("kRevSub").textContent;
        PC.App.S.proj.estimate.labor[0].mm = PC.num(PC.App.S.proj.estimate.labor[0].mm) + 1; PC.App.S.rev++; PC.App.render();
        const sub1 = document.getElementById("kRevSub").textContent, warn = document.getElementById("kRevSub").classList.contains("is-warn");
        const again = [...document.querySelectorAll('#panel [data-act="applyEstimate"]')].some(b => b.textContent.trim() === "다시 적용");
        PC.App.A.applyEstimate();
        return { sub0, sub1, warn, again, after: document.getElementById("kRevSub").textContent, eq: PC.App.S.proj.contract_revenue === PC.App.S.calc.estimate.supply_total };
      });
      check("Estimate applied to revenue, then changed: summary says so (warning colour) and the button reads [다시 적용]; applying again matches revenue",
        /매출 적용/.test(ea.sub0) && /매출과 다름/.test(ea.sub1) && ea.warn && ea.again && /매출 적용/.test(ea.after) && ea.eq, JSON.stringify(ea));
      await page.evaluate(() => PC.App.A.undo());
      await page.evaluate(() => PC.App.A.undo());
      // v1.8.4 경비 접기: 경비 화면 합계가 60줄을 넘으면 처음에 모두 접힘(합계 줄만), 펼친 상태는 켜 둔 동안 기억, 새 줄을 넣으면 그 표가 펼쳐짐, 다시 열면 기본값
      const ef = () => page.evaluate(() => { const p = document.getElementById("panel"), g = p.querySelector('table.grid[data-list="general_expenses"]');
        return { folded: p.querySelectorAll("tr.fold-total").length, gRows: g.querySelectorAll("tr[data-row]").length, gV: g.dataset.v || "", lz: g.querySelectorAll(".lz").length, label: (p.querySelector("tr.fold-total .fold-row-btn") || {}).textContent || "" }; });
      await page.evaluate(() => PC.App.A.showTab("expense"));
      const ef1 = await ef();
      await page.click('tr.fold-total [data-act="toggleExpFold"][data-args*="general_expenses"]');
      const ef2 = await ef();
      await page.evaluate(() => { PC.App.A.showTab("overview"); PC.App.A.showTab("expense"); });
      const ef3 = await ef();
      await page.evaluate(() => PC.App.A.addRow("custom_costs"));
      const cusOpen = await page.evaluate(() => !document.querySelector('tr.fold-total [data-args*="custom_costs"]') && document.querySelectorAll('table.grid[data-list="custom_costs"] tr[data-row]').length > 0);
      await page.evaluate(() => PC.App.A.undo());
      await page.evaluate(async () => { await PC.App.openFile("PRJ-2026-NG01.xlsx"); PC.App.A.showTab("expense"); });
      const ef4 = await ef();
      check("Big expense screen: all four tables start folded (header + total row), open one by click (virtual, text cells), kept across tabs, adding a row opens that table, reopening the file folds again",
        ef1.folded === 4 && ef1.gRows === 0 && /상세 60건/.test(ef1.label) && ef2.folded === 3 && ef2.gV === "1" && ef2.lz > 100 && ef3.folded === 3 && cusOpen && ef4.folded === 4, JSON.stringify({ ef1, ef2, ef3, cusOpen, ef4 }));
      // 바뀐 부분만 다시 그리기: 칸을 고쳐도 표 요소 · 스크롤 위치는 그대로, 바뀐 값(합계 · 요약)만 새로
      await page.evaluate(() => PC.App.A.showTab("external"));
      const pr = await page.evaluate(async () => {
        const t = document.querySelector('table.grid[data-list="external_labor"]'), w = t.closest(".tbl-wrap");
        t.__keep = 1; w.scrollTop = 900; await new Promise(r => setTimeout(r, 200));
        const cost0 = document.getElementById("kCost").textContent, top0 = w.scrollTop;
        PC.VGrid.focus("bind", "external_labor.30.mm.2026-05"); const el = document.activeElement; el.value = "0.9"; el.dispatchEvent(new Event("change", { bubbles: true }));
        await new Promise(r => setTimeout(r, 150));
        const t2 = document.querySelector('table.grid[data-list="external_labor"]');
        return { same: t2 === t && t2.__keep === 1, top: Math.abs(t2.closest(".tbl-wrap").scrollTop - top0) < 2, v: PC.App.S.proj.external_labor[30].mm["2026-05"], cost: document.getElementById("kCost").textContent !== cost0,
          tot: (t2.querySelector('tr[data-row="30"] td.num b') || {}).textContent || "" };
      });
      check("Editing a cell redraws only what changed: the same table element and scroll position stay, the value and totals update", pr.same && pr.top && pr.v === 0.9 && pr.cost, JSON.stringify(pr));
      // 속도 기준: CPU 4배 느리게(느린 사무용 PC) — 큰 화면(내부 · 외주) 처음 열기 1초, 가벼운 화면 전환 0.6초 (각 3회 가운데 값)
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      const timeIt = (fn, a) => page.evaluate(async ([src, x]) => { const f = eval(src); const t = performance.now(); await f(x); await __frame(); return Math.round(performance.now() - t); }, [fn.toString(), a]);
      const med = a => a.slice().sort((x, y) => x - y)[1];
      const sp = { external: [], internal: [], overview: [], editExt: [], expense: [], expenseOpen: [], editExp: [] };
      for (let k = 0; k < 3; k++) {
        sp.overview.push(await timeIt(id => PC.App.A.showTab(id), "overview"));
        sp.external.push(await timeIt(id => PC.App.A.showTab(id), "external"));
        sp.editExt.push(await timeIt(([p, v]) => { PC.VGrid.focus("bind", p); const el = document.activeElement; el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); }, ["external_labor.5.mm.2026-12", k % 2 ? "0.25" : "0.5"]));
        sp.internal.push(await timeIt(id => PC.App.A.showTab(id), "internal"));
        sp.expense.push(await timeIt(id => PC.App.A.showTab(id), "expense"));
        sp.expenseOpen.push(await timeIt(() => PC.App.A.toggleExpFoldAll(false)));
        sp.editExp.push(await timeIt(([p, v]) => { PC.VGrid.focus("bind", p); const el = document.activeElement; el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); }, ["general_expenses.3.total_input", k % 2 ? "13000000" : "12500000"]));
        await page.evaluate(() => PC.App.A.toggleExpFoldAll(true));
      }
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      const m = Object.fromEntries(Object.entries(sp).map(([k, a]) => [k, med(a)]));
      console.log(`    speed (CPU 4x, median ms): ${JSON.stringify(m)}`);
      check("Speed (CPU 4x, big project): big screens (internal · external tabs, all expense tables open) ≤ 1 s; overview, expense tab (folded), editing a cell (external · expense) ≤ 0.6 s",
        m.external <= 1000 && m.internal <= 1000 && m.expenseOpen <= 1000 && m.overview <= 600 && m.expense <= 600 && m.editExt <= 600 && m.editExp <= 600, JSON.stringify(sp));
    }
    check("No page errors", errors.length === 0, errors.join(" | "));
  } finally {
    await browser.close();
    srv.kill();
  }
  const ok = results.filter(Boolean).length;
  console.log(`\nResult: ${ok} / ${results.length} passed`);
  process.exit(ok === results.length ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
