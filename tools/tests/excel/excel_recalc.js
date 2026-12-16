// =============================================================================
// 사업검토서 · 종합보고서 수식 시험 (개발용, 약 15초) — node tools/tests/excel/excel_recalc.js
//  여러 모양의 프로젝트로 사업검토서 · 종합보고서를 만든 뒤 LibreOffice 로 모든 수식을 다시 계산해
//   1) 「검증」 시트(사업검토서): 양식 수식 값(B) = 프로그램 값(C) (작업용 사업검토서는 회차 경계 달을 나누는 원 단위 차이 10원까지)
//   2) 모든 수식 칸: LibreOffice 값 = 프로그램이 넣은 값 (사업검토서: static/js/core/formula.js 계산, 종합보고서: 화면 값 — Report.check 도 통과)
//  필요: soffice(LibreOffice) · python3 + openpyxl. 없으면 건너뜀
// =============================================================================
"use strict";
const fs = require("fs"), path = require("path"), os = require("os");
const { execFileSync } = require("child_process");
const load = require("../load.js");
const PC = load(["calc", "xlsx", "model", "formula", "template", "report", "working"]);
const M = PC.Model, T = PC.Template;

const which = c => { try { execFileSync("which", [c], { stdio: "ignore" }); return true; } catch (e) { return false; } };
if (!which("soffice")) { console.log("[SKIP] soffice (LibreOffice) not found"); process.exit(0); }

const months = (start, n) => Array.from({ length: n }, (_, i) => { const d = new Date(Number(start.slice(0, 4)), Number(start.slice(5)) - 1 + i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
const spread = (ms, f) => Object.fromEntries(ms.map((m, i) => [m, f(i)]).filter(([, v]) => v));

// 시험할 프로젝트 모양
function cases() {
  const out = [];
  const base = () => M.sampleProject(M.defaultSettings());
  out.push(["sample", base()]);
  {   // 여러 명 · 단가변경 2번 · OT · 재료비 · AI예비비 · 부서 2개 · 소수 MM · 견적 할인 · 절사
    const p = base(), ms = months("2026-01", 12);
    p.end_date = "2026-12"; p.phases[1].end_ym = "2026-12";
    p.settings.departments = ["SI사업부", "AI사업부"];
    p.ot_cost = 4500000;
    p.materials = [{ category: "HW", content: "서버", amount: 12000000 }, { category: "SW", content: "DB 라이선스", amount: 3333333 }];
    const g = ["수석", "책임", "선임", "선임", "책임", "수석", "선임", "책임"];
    p.internal_labor = g.map((grade, i) => ({ name: `내부${i + 1}`, role: "개발", grade, dept: i % 2 ? "AI사업부" : "SI사업부", site: "본사", base_rate: 0, overhead_eligible: i % 3 === 0, mm: spread(ms, k => ((k + i) % 4 === 0 ? 0 : [1, 0.5, 0.25, 0.75][(k + i) % 4])) }));
    p.external_labor = Array.from({ length: 5 }, (_, i) => ({ name: `외주${i + 1}`, role: "개발", vendor: "파트너A", grade: "고급", dept: "AI사업부", custom_rate: i === 4 ? 7123456 : "", mm: spread(ms, k => (k >= i ? 1 : 0)) }));
    p.custom_costs.push({ name: "AI예비비", dist_mode: "equal_total", total_input: 7777777, unit_input: 0, monthly: {}, memo: "" });
    p.general_expenses.push({ name: "회식비", dist_mode: "manual", total_input: 0, unit_input: 0, monthly: { "2026-03": 333333, "2026-09": 1000001 }, memo: "" });
    Object.assign(p.settings.internal_grades[1], { chg1_ym: "2026-03", chg1_rate: 7400000, chg2_ym: "2026-05", chg2_rate: 7650000 });
    Object.assign(p.estimate, { discount_rate: 3, round_unit: 100000 });
    out.push(["many-people", p]);
  }
  {   // 버전 → 지금 투입 계획 변경 (종합보고서 05_버전변경: 요약 합계 · 비중 · MM 차이 수식)
    const p = base();
    p.versions = [{ no: 1, name: "초기 계획", saved_at: "2026-01-05 10:00:00", data: M.snapshot(p) }];
    const r = p.internal_labor[0], on = Object.keys(r.mm).filter(m => r.mm[m]).sort();
    r.mm[on[1]] = 0.5;
    p.internal_labor.push(Object.assign(JSON.parse(JSON.stringify(r)), { staff_id: "", emp_id: "", name: "신규1", role: "QA", mm: { [on[on.length - 1]]: 1 } }));
    p.change_notes = { [r.staff_id]: "고객 요청" };
    out.push(["version-plan-change", M.normalize(p, p.settings)]);
  }
  {   // 외주 · 경비 없음
    const p = base();
    p.external_labor = []; p.general_expenses = []; p.custom_costs = [];
    out.push(["no-external-no-expense", p]);
  }
  {   // v1.13.2 인비례 수식: 대상(Y)이 아닌 사람이 섞임 — 내부 2명 · 외주 1명 끔 (경비 칸 = 기준금액 × 대상 공수, 회차 시트도)
    const p = base();
    p.internal_labor[1].overhead_eligible = false; p.internal_labor[3].overhead_eligible = false;
    p.external_labor[1].overhead_eligible = false;
    out.push(["overhead-not-all", p]);
  }
  {   // 아무도 없음
    const p = base();
    p.internal_labor = []; p.external_labor = []; p.general_expenses = []; p.custom_costs = []; p.contract_revenue = 0;
    out.push(["empty", p]);
  }
  {   // 15개월 (양식은 1년까지 — 5Tier 는 앞 12개월)
    const p = base(), ms = months("2026-01", 15);
    p.end_date = "2027-03"; p.phases[1].end_ym = "2027-03";
    p.internal_labor.forEach(r => { r.mm = spread(ms, () => 1); });
    out.push(["15-months", p]);
  }
  return out;
}

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "prjcost-recalc-"));
  let fail = 0;
  const list = [];
  for (const tpl of ["단가고정", "단가변경", "종합보고서", "작업용"]) cases().forEach(([n, p]) => list.push([`${tpl}-${n}`, p, tpl]));
  for (const [name, p, tpl] of list) {
    const calc = PC.Calc.calculateProjectCost(p, p.settings);
    let blob;
    if (tpl === "작업용") {
      M.ensureStaffIds(p);
      blob = await PC.Xlsx.build(PC.Working.build(p, calc, {}));
    } else if (tpl === "종합보고서") {
      const sheets = PC.Report.sheets(p, calc), ck = PC.Report.check(sheets);
      if (ck.failed.length || ck.problems.length) { fail++; console.log(`  [FAIL] ${name}: Report.check`, JSON.stringify(ck.failed.slice(0, 5)), JSON.stringify(ck.problems.slice(0, 3))); }
      blob = await PC.Xlsx.build(sheets);
    } else {
      const src = fs.readFileSync(path.join(load.ROOT, "data", "templates", `Offline사업검토서_${tpl}.xlsx`));
      const r = await T.fill(src, T.values(p, calc, {}));
      if (r.check.failed.length || r.check.problems.length) { fail++; console.log(`  [FAIL] ${name}: built-in check`, JSON.stringify(r.check.failed), JSON.stringify(r.check.problems)); }
      blob = r.blob;
    }
    const ours = path.join(dir, `${name}.xlsx`);
    fs.writeFileSync(ours, Buffer.from(await blob.arrayBuffer()));
    // LibreOffice 가 계산하도록 수식 칸의 값은 지운 파일
    const files = await PC.Xlsx.unzip(fs.readFileSync(ours));
    const dec = new TextDecoder();
    const strip = Object.keys(files).map(n => ({ name: n, data: /^xl\/worksheets\//.test(n) ? new TextEncoder().encode(dec.decode(files[n]).replace(/(<c\b[^>]*?)\s+t="(?:str|e|b)"([^>]*>)(?=<f)/g, "$1$2").replace(/(<\/f>)<v>[^<]*<\/v>/g, "$1")) : files[n] }));
    fs.mkdirSync(path.join(dir, "in"), { recursive: true });
    fs.writeFileSync(path.join(dir, "in", `${name}.xlsx`), Buffer.from(await (await PC.Xlsx.zip(strip)).arrayBuffer()));
  }
  execFileSync("soffice", ["--headless", "--calc", "--convert-to", "xlsx", "--outdir", path.join(dir, "lo"), ...list.map(([n]) => path.join(dir, "in", `${n}.xlsx`))], { stdio: "ignore", env: Object.assign({}, process.env, { HOME: dir }) });
  // 비교 (openpyxl 로 두 파일의 값 읽기)
  const py = `
import json, sys, openpyxl
ours = openpyxl.load_workbook(sys.argv[1], data_only=True); lo = openpyxl.load_workbook(sys.argv[2], data_only=True); fx = openpyxl.load_workbook(sys.argv[1])
tol = float(sys.argv[3]); ctol = float(sys.argv[4])
out = {"cells": 0, "diff": [], "check": []}
def num(v): return 0 if v in (None, "") else v
for ws in fx:
    for row in ws.iter_rows():
        for c in row:
            if isinstance(c.value, str) and c.value.startswith("="):
                out["cells"] += 1
                a, b = num(ours[ws.title][c.coordinate].value), num(lo[ws.title][c.coordinate].value)
                if not (isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(a - b) <= max(tol, abs(b) * 1e-9)) and a != b:
                    out["diff"].append([ws.title, c.coordinate, c.value, a, b])
ck = lo["검증"] if "검증" in lo.sheetnames else None
for r in range(2, ck.max_row + 1 if ck else 0):
    b, c = num(ck.cell(r, 2).value), num(ck.cell(r, 3).value)
    if not (isinstance(b, (int, float)) and abs(b - c) <= max(ctol, abs(c) * 1e-9)): out["check"].append([ck.cell(r, 1).value, b, c])
print(json.dumps(out, ensure_ascii=False, default=str))
`;
  for (const [name] of list) {
    // 종합보고서: 넣은 값 = 화면 값(MM 은 소수 둘째 자리) — LibreOffice 합과 반올림 차이만 허용
    const res = JSON.parse(execFileSync("python3", ["-c", py, path.join(dir, `${name}.xlsx`), path.join(dir, "lo", `${name}.xlsx`), /^종합보고서/.test(name) ? "0.006" : "1e-6", /^작업용/.test(name) ? "10" : "1e-6"]).toString());
    const bad = res.diff.length || res.check.length;
    if (bad) fail++;
    console.log(`  [${bad ? "FAIL" : "OK"}] ${name}: ${res.cells} formula cells same as LibreOffice${/^종합보고서/.test(name) ? "" : `, check sheet ${res.check.length ? "differs" : "matches"}`}`);
    res.diff.slice(0, 5).forEach(d => console.log("     cell", JSON.stringify(d)));
    res.check.slice(0, 5).forEach(d => console.log("     check", JSON.stringify(d)));
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`\nExcel recalc: ${list.length - fail} / ${list.length} cases passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
