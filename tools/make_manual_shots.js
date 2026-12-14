// =============================================================================
// 사용자 매뉴얼 그림 만들기 — node tools/make_manual_shots.js
//  샘플 프로젝트(부서 2개)로 화면을 열어 manual/img/*.webp 를 다시 찍는다 (화면이 바뀌면 다시 실행)
//  WebP 로 저장: 파이썬 Pillow 가 있으면 무손실, 없으면 브라우저(Chromium) 손실 90% — 화면은 필요한 영역만 찍는다
//  번호 표시(①②…)는 찍기 전에 화면 위에 잠깐 얹는다. 엑셀 결과 그림은 LibreOffice(soffice) · pdftoppm 이 있으면 만든다
// =============================================================================
"use strict";
const { chromium } = require("playwright");
const { spawn, execFileSync } = require("child_process");
const fs = require("fs"), path = require("path"), net = require("net"), os = require("os");

const ROOT = path.resolve(__dirname, "..");
const OUT = path.join(ROOT, "manual", "img");
const W = 1280, H = 800;
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const b64 = f => fs.readFileSync(f).toString("base64");
// PNG 바이트 → manual/img/<name>.webp (Pillow 무손실 · 없으면 브라우저 인코딩)
const hasPil = (() => { try { execFileSync("python3", ["-c", "from PIL import features; assert features.check('webp')"], { stdio: "ignore" }); return true; } catch (e) { return false; } })();
async function saveWebp(page, png, file) {
  if (hasPil) {
    execFileSync("python3", ["-c", "import sys,io; from PIL import Image; Image.open(io.BytesIO(sys.stdin.buffer.read())).save(sys.argv[1], 'WEBP', lossless=True, method=6)", file], { input: png });
    return;
  }
  const url = await page.evaluate(async s => {
    const i = new Image(); i.src = "data:image/png;base64," + s; await i.decode();
    const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; c.getContext("2d").drawImage(i, 0, 0);
    return c.toDataURL("image/webp", 0.9);
  }, png.toString("base64"));
  fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
}
const has = c => { try { execFileSync("which", [c], { stdio: "ignore" }); return true; } catch (e) { return false; } };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const port = await freePort();
  const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
  await new Promise(r => setTimeout(r, 900));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  // node tools/make_manual_shots.js 10_phase 14_set_transfer → 그 그림만 다시 찍음 (화면이 바뀐 그림만)
  const ONLY = process.argv.slice(2), done = new Set();
  const shot = async (name, o = {}) => {
    if (ONLY.length && !ONLY.includes(name)) return;
    const file = path.join(OUT, `${name}.webp`);
    if (!o.keepToast) await page.evaluate(() => { document.getElementById("toasts").innerHTML = ""; });
    let png;
    if (o.el && o.maxH) { const b = await page.locator(o.el).first().boundingBox(); png = await page.screenshot({ fullPage: true, clip: { x: b.x, y: b.y + (await page.evaluate(() => window.scrollY)), width: b.width, height: Math.min(b.height, o.maxH) } }); }
    else if (o.el) { png = await page.locator(o.el).first().screenshot(); }
    else png = await page.screenshot({ fullPage: !!o.full, clip: o.clip });
    await saveWebp(page, png, file);
    console.log("  [OK]", name);
    if (ONLY.length && ONLY.every(n => fs.existsSync(path.join(OUT, `${n}.webp`)) && done.add(name) && ONLY.every(x => done.has(x)))) { await browser.close(); process.exit(0); }   // 고른 그림을 다 찍으면 끝
  };
  // 번호 표시: [[선택자, 번호, 위치("tl" 왼쪽 위 · "tr" 오른쪽 위 · "l" 왼쪽 가운데)]]
  const mark = marks => page.evaluate(ms => {
    ms.forEach(([sel, n, pos]) => {
      const el = document.querySelector(sel);
      if (!el) { console.warn("mark: no", sel); return; }
      const r = el.getBoundingClientRect(), b = document.createElement("span");
      b.className = "__mark"; b.textContent = n;
      Object.assign(b.style, { position: "absolute", zIndex: 9999, width: "22px", height: "22px", borderRadius: "11px", background: "#e11d48", color: "#fff", font: "700 12px/22px sans-serif", textAlign: "center", boxShadow: "0 0 0 2px #fff", pointerEvents: "none" });
      const x = pos === "tr" ? r.right - 10 : pos === "l" ? r.left - 26 : r.left - 8, y = pos === "l" ? r.top + r.height / 2 - 11 : r.top - 10;
      b.style.left = `${x + window.scrollX}px`; b.style.top = `${Math.max(2, y) + window.scrollY}px`;
      document.body.appendChild(b);
      const o = document.createElement("span");
      o.className = "__mark";
      Object.assign(o.style, { position: "absolute", zIndex: 9998, left: `${r.left + window.scrollX - 2}px`, top: `${r.top + window.scrollY - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px`, border: "2px solid #e11d48", borderRadius: "6px", pointerEvents: "none" });
      document.body.appendChild(o);
    });
  }, marks);
  const unmark = () => page.evaluate(() => document.querySelectorAll(".__mark").forEach(x => x.remove()));
  const tab = id => page.click(`[data-act="showTab"][data-args*='"${id}"']`);
  const sub = id => page.evaluate(s => PC.App.A.showSettings(s), id);
  const closeDialog = () => page.evaluate(() => document.querySelectorAll(".overlay").forEach(o => o.remove()));

  try {
    await page.goto(`http://127.0.0.1:${port}/index.html`);
    await page.waitForFunction(() => window.PC && PC.App && PC.App.S.calc);
    await page.addStyleTag({ content: ".topbar { position: static !important; }" });   // 긴 화면을 찍을 때 머리줄이 내용을 덮지 않게
    // 1) 처음 화면: 폴더 연결 안내
    await mark([["#folderChip", "1", "tl"], ["#noticeBox", "2", "tl"]]);
    await shot("01_start", { clip: { x: 0, y: 0, width: W, height: 330 } });
    await unmark();

    // 브라우저 안 폴더(OPFS)를 자료 폴더로 연결하고 샘플 프로젝트(부서 2개 · 버전 1개)를 저장해 둠
    await page.evaluate(async ([master]) => {
      const root = await navigator.storage.getDirectory();
      for await (const [name] of root.entries()) await root.removeEntry(name, { recursive: true });
      const data = await root.getDirectoryHandle("data", { create: true });
      const fh = await (await data.getDirectoryHandle("master", { create: true })).getFileHandle("master_rates.xlsx", { create: true });
      const w = await fh.createWritable(); await w.write(Uint8Array.from(atob(master), c => c.charCodeAt(0))); await w.close();
      await PC.Store.useHandle(root);
      await PC.App.afterConnect(true);
      const p = PC.Model.sampleProject(PC.Model.defaultSettings());
      p.project_type = "SI-AD";
      p.settings.departments = ["SI사업부", "AI사업부"];
      p.settings.approvers = ["김철수", "이검토", "박사업", "최영업", "정본부"];
      const ren = { "사업1팀": "SI사업부", "사업2팀": "AI사업부" };   // 샘플 부서 이름을 그림용으로
      p.internal_labor.concat(p.external_labor, p.general_expenses, p.custom_costs).forEach(r => { if (ren[r.dept]) r.dept = ren[r.dept]; });
      p.internal_labor[0].dept = "SI사업부"; p.internal_labor[1].dept = "AI사업부"; p.external_labor[0].dept = "AI사업부";
      p.settings.dept_revenue_basis = "cost";   // 매출은 직접 원가 비율로 자동 (직접 입력 금액은 쓰지 않음)
      p.dept_revenue = { "SI사업부": 140000000, "AI사업부": 100000000 };
      p.phases[0].dept_revenue = { "SI사업부": 70000000, "AI사업부": 40000000 };
      p.phases[1].dept_revenue = { "SI사업부": 70000000, "AI사업부": 60000000 };
      p.ot_cost = 3000000;
      p.materials = [{ category: "HW", content: "개발 서버", amount: 5000000 }];
      p.custom_costs.push({ name: "AI예비비", dist_mode: "equal_total", total_input: 3000000, unit_input: 0, monthly: {}, memo: "" });
      p.versions = [{ no: 1, name: "초기 계획", memo: "착수 전 1차 산정", saved_at: "2026-01-05 10:00:00", data: Object.assign(PC.Model.snapshot(p), { contract_revenue: 230000000 }) }];
      PC.App.setProject(p, null, null);
      // 폴더 마스터(근무지 가중치 등)로 견적이 달라지므로 계약 매출 = 지금 견적 (그림에 '적용 뒤 견적이 바뀜'이 나오지 않게)
      PC.App.S.proj.contract_revenue = PC.App.S.calc.estimate.supply_total; PC.App.render();
      await PC.App.A.save();
    }, [b64(path.join(ROOT, "data/master/master_rates.xlsx"))]);
    await page.waitForFunction(() => PC.App.S.file);
    await tab("info");
    await page.evaluate(() => window.scrollTo(0, 0));

    // 2) 화면 구성
    await shot("02_layout", { clip: { x: 0, y: 0, width: W, height: 330 } });

    // 3) 탭마다
    await shot("03_info", { el: "#panel" });
    // 새 프로젝트 창: 사용 기능 6개 (저장 안 됨 확인 창이 먼저 뜨지 않게 잠깐 저장된 것으로)
    await page.evaluate(() => { const S = PC.App.S; S._keepRev = S.savedRev; S.savedRev = S.rev; PC.App.A.newProject(); });
    await page.waitForSelector(".dialog");
    await shot("03_new_project", { el: ".dialog" });
    await closeDialog();
    await page.evaluate(() => { const S = PC.App.S; S.savedRev = S._keepRev; delete S._keepRev; });
    await tab("internal");
    await mark([['[data-act="distribute"]', "1", "tl"], ['[data-act="distributeRange"]', "2", "tl"], ['[data-act="sortRows"]', "3", "tl"]]);
    await shot("04_internal", { el: "#panel" });
    await unmark();
    await page.click('[data-act="distributeRange"]');
    await page.waitForSelector(".dialog");
    await shot("05_distribute", { el: ".dialog" });
    await closeDialog();
    // 사번별 보기: 승진으로 나눈 줄(같은 사번)을 한 사람으로
    await page.evaluate(() => { const S = PC.App.S; const g = S.proj.settings.internal_grades[1]; PC.Model.splitRow(S.proj, "internal_labor", 1, "2026-04", { grade: g.grade, base_rate: g.rate }); PC.App.A.toggleEmpView("internal_labor"); });
    await shot("04b_emp_view", { el: "#panel" });
    await page.evaluate(() => { PC.App.A.toggleEmpView("internal_labor"); PC.App.S.proj.internal_labor.splice(2, 1); PC.App.A.showTab("internal"); });
    await tab("external"); await shot("06_external", { el: "#panel" });
    await tab("expense"); await shot("07_expense", { el: "#panel", maxH: 860 });
    await tab("stats"); await shot("08_stats", { el: "#panel" });
    await tab("dept"); await shot("09_dept", { el: "#panel" });
    // 분할계약: 1회차가 2회차 시작 달에 끝나며 경계 몫 0.4, 경비 하나는 회차별 금액
    const keepPh = await page.evaluate(() => JSON.stringify(PC.App.S.proj));
    await page.evaluate(() => {
      const p = PC.App.S.proj;
      if (p.phases[1]) { p.phases[0].end_ym = p.phases[1].start_ym; p.phases[0].end_share = 0.4; }
      const e = p.general_expenses[0];
      if (e) { const d = PC.App.S.calc.details.general_expenses[0]; e.phase_amounts = PC.Calc.phaseAmountsOf(p, d.calc_monthly); e.dist_mode = "by_phase"; }
      PC.App.render();
    });
    await tab("phase"); await shot("10_phase", { el: "#panel", maxH: 900 });
    await shot("10b_phase_exp", { el: "#panel table.phase-exp" });
    await page.evaluate(j => { PC.App.S.proj = JSON.parse(j); PC.App.render(); }, keepPh);
    // 근무지 견적 할인율(단계 할인 기본값) · 사용 안 함 칸 (견적서 · 제안 단가 그림에 보이게)
    await page.evaluate(() => { const p = PC.App.S.proj, st = p.settings; st.site_discount_rates = { "고객사": 5 }; const r = (st.proposal_roles || [])[0]; if (r) r.off = ["L1"];
      const ws = st.work_sites || []; (p.estimate.labor || []).forEach((l, i) => { l.site = ws[Math.min(ws.length - 1, Math.floor(i / 2))] || ""; }); PC.App.render(); PC.App.A.applyEstimate(); });
    await tab("estimate"); await shot("11_estimate", { el: "#panel", maxH: 900 });
    await tab("versions"); await shot("12_versions", { el: "#panel" });
    // 버전 비교 [인력 변경]: 공수 · 착수 변경, 외주 한 명 대체, 신규 한 명, 변경 사유 (그림만 찍고 되돌림)
    const keepPlan = await page.evaluate(() => {
      const S = PC.App.S, p = S.proj, keep = JSON.stringify(p), ms = S.calc.months, il = p.internal_labor, ex = p.external_labor;
      p.versions[0].data = PC.Model.snapshot(p);   // 기준 = 바꾸기 직전 (계약 내 계획 변경으로 보이게)
      const on = r => Object.keys(r.mm).filter(m => r.mm[m]).sort();
      il[0].mm[on(il[0])[1]] = 0.5;
      if (il[1]) il[1].mm[on(il[1])[0]] = 0;
      if (ex.length) { const gone = ex[0], end = ms.indexOf(on(gone).pop()), nx = Object.assign(PC.clone(gone), { staff_id: "", emp_id: "", name: "외주개발(대체)", mm: {} });
        ms.slice(end + 1, end + 3).forEach(m => { nx.mm[m] = 1; }); if (Object.keys(nx.mm).length) { ex.splice(0, 1); ex.push(nx); } }
      il.push(Object.assign(PC.clone(il[0]), { staff_id: "", emp_id: "", name: "QA 신규", role: "QA", area: "테스트", mm: Object.fromEntries(ms.slice(-2).map(m => [m, 1])) }));
      PC.App.render();
      p.change_notes = { [il[0].staff_id]: "고객 요청으로 3월 투입 축소" };
      S.cmp = Object.assign({}, S.cmp, { view: "staff" }); PC.App.render();
      return keep;
    });
    await shot("12b_plan_diff", { el: "#panel .plan-diff", maxH: 1000 });
    await page.evaluate(j => { PC.App.S.proj = JSON.parse(j); PC.App.S.cmp.view = "amount"; PC.App.render(); }, keepPlan);
    await page.click('#panel [data-act="saveVersion"]');
    await page.waitForSelector(".dialog");
    await shot("13_save_version", { el: ".dialog" });
    await closeDialog();
    await tab("settings");
    for (const s of ["features", "rates", "vendors", "proposal_rates", "fx", "forms", "grades", "masterfile", "transfer"]) { await sub(s); await shot(`14_set_${s}`, { el: "#panel" }); }
    await sub("rates"); await page.click('[data-act="bulkChangeMonths"]'); await page.waitForSelector(".dialog");
    await shot("14_bulk_months", { el: ".dialog" });
    await closeDialog();

    // 4) 사업검토서 출력: 양식 고르기 → 만든 뒤 알림 (검증 결과)
    await tab("info");
    await page.click("#btnReview");
    await page.waitForSelector("#revOk");
    await page.check('input[name="revOpt"][value="template"]');
    await page.selectOption("#revTplSel", "Offline사업검토서_단가변경.xlsx");   // 샘플은 단가가 바뀌는 사람이 있어 _단가변경 양식으로
    await shot("15_template_dialog", { el: ".dialog" });
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#revOk")]);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "manual-"));
    const tfile = path.join(tmp, "review.xlsx"); await dl.saveAs(tfile);
    await page.waitForSelector("#toasts .notice-box");
    await shot("16_template_toast", { el: "#toasts", keepToast: true });
    await page.click("#btnReview"); await page.waitForSelector("#revOk");
    await page.check('input[name="revOpt"][value="report"]');
    const [dl2] = await Promise.all([page.waitForEvent("download"), page.click("#revOk")]);
    const rfile = path.join(tmp, "report.xlsx"); await dl2.saveAs(rfile);
    // 작업용 사업검토서를 고쳐 올렸을 때의 미리보기 (MM 하나 · 경비 하나를 바꾼 파일)
    const wbytes = await page.evaluate(async () => {
      const q = JSON.parse(JSON.stringify(PC.App.S.proj)), m = Object.keys(q.internal_labor[0].mm)[1];
      PC.Model.ensureStaffIds(q); q.internal_labor[0].mm[m] = 2.25; q.phases[0].revenue = PC.num(q.phases[0].revenue) + 10000000;
      const b = await PC.Xlsx.build(PC.Working.build(q, PC.Calc.calculateProjectCost(q, PC.App.S.master), {}));
      return Array.from(new Uint8Array(await b.arrayBuffer()));
    });
    await page.setInputFiles("#uploadInput", { name: "working.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(wbytes) });
    await page.waitForSelector(".dialog");
    await shot("15b_working_preview", { el: ".dialog" });
    await page.click('.dialog button[data-id="cancel"]');

    // 5) 저장 상태: 고치면 "저장 안 됨"
    await tab("internal");
    const c = page.locator('input[data-bind="internal_labor.0.mm.2026-05"]');
    await c.fill("0.5"); await c.press("Tab");
    await mark([["#saveState", "1", "tl"], ['header [data-act="save"]', "2", "tl"]]);
    await shot("17_unsaved", { clip: { x: 640, y: 0, width: W - 640, height: 60 } });
    await unmark();

    // 6) 밝게 / 어둡게
    await page.click("#btnTheme");
    await tab("info");
    await shot("18_dark", { clip: { x: 0, y: 0, width: W, height: 560 } });
    await page.click("#btnTheme");

    // 6-1) 시뮬레이션 스튜디오 · 직접 시뮬레이션(샌드박스)
    await tab("sim");
    await shot("19_sim_studio", { el: "#panel", maxH: 800 });
    await page.evaluate(async () => { localStorage.setItem("prjcost.sandbox.skipIntro", "1"); await PC.App.A.startSandbox(); PC.App.A.showTab("internal"); });
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot("19b_sim_sandbox", { clip: { x: 0, y: 0, width: W, height: 600 } });
    await page.evaluate(() => { localStorage.removeItem("prjcost.sandbox.v1"); localStorage.removeItem("prjcost.sandbox.skipIntro"); });

    // 7) 엑셀 결과 그림 (LibreOffice → PDF → PNG)
    if (has("soffice") && has("pdftoppm")) {
      execFileSync("soffice", ["--headless", "--convert-to", "pdf", "--outdir", tmp, tfile, rfile], { stdio: "ignore", env: Object.assign({}, process.env, { HOME: tmp }) });
      const png = async (pdf, page1, name) => { const base = path.join(tmp, name); execFileSync("pdftoppm", ["-png", "-r", "100", "-f", String(page1), "-l", String(page1), "-singlefile", path.join(tmp, pdf), base]);
        await saveWebp(page, fs.readFileSync(base + ".png"), path.join(OUT, `${name}.webp`)); console.log("  [OK]", name); };
      await png("review.pdf", 1, "20_review_summary");
      await png("review.pdf", 2, "21_review_detail");
      // 분할계약 회차 시트(선투자 2차) — 첫 줄이 "분할계약 2차" 인 쪽
      const pages = Number((/Pages:\s+(\d+)/.exec(execFileSync("pdfinfo", [path.join(tmp, "review.pdf")]).toString()) || [])[1] || 0);
      const firstLine = i => execFileSync("pdftotext", ["-f", String(i), "-l", String(i), path.join(tmp, "review.pdf"), "-"]).toString().trim();
      for (let i = 1; i <= pages; i++) if (/^분할계약 2차/.test(firstLine(i))) { await png("review.pdf", i, "21b_review_phase"); break; }
      for (let i = 1; i <= pages; i++) if (/^분할계약 1차/.test(firstLine(i))) { await png("review.pdf", i, "21c_review_phase_split"); break; }   // 1차: 회차 안에서 단가가 바뀜 → 최초 · 1차 · 2차 변경 열
      await png("report.pdf", 1, "22_report");
    } else console.log("  [SKIP] Excel pictures (soffice / pdftoppm not found)");
    fs.rmSync(tmp, { recursive: true, force: true });
  } finally {
    await browser.close(); srv.kill();
  }
  if (errors.length) { console.error("page errors:", errors); process.exit(1); }
})().catch(e => { console.error(e); process.exit(1); });
