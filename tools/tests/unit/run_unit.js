// =============================================================================
// 단위 시험 (Node, 1초) — node tools/tests/unit/run_unit.js
//  1) 계산 회귀: 저장해 둔 기준 결과(tools/tests/unit/golden.json, 42가지 경우)와 1원 단위까지 같은지 — 규칙을 일부러 바꾸면 node tools/make_golden.js
//  2) 반올림: 한가운데는 짝수 쪽 (v4 파일과 같은 금액이 나오도록)
//  3) 엑셀: 만든 xlsx 를 다시 읽으면 같은 자료인지 (큰 JSON 은 여러 칸으로 나눠 저장)
// =============================================================================
"use strict";
const fs = require("fs"), path = require("path");
const load = require("../load.js");
const PC = load(["calc", "calc-sim", "xlsx", "model", "formula", "template", "workbook", "settings-io", "working", "builtin-templates"]);

let pass = 0, fail = 0;
const eq = (name, got, want) => {
  const a = JSON.stringify(got), b = JSON.stringify(want);
  if (a === b) pass++;
  else { fail++; console.log(`  [FAIL] ${name}\n     got  ${a.slice(0, 300)}\n     want ${b.slice(0, 300)}`); }
};

// 숫자는 값으로 비교
function deepDiff(a, b, p = "") {
  if (typeof a === "number" && typeof b === "number") return a === b ? null : `${p}: ${a} != ${b}`;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${p}: length ${a.length} != ${b.length}`;
    for (let i = 0; i < a.length; i++) { const d = deepDiff(a[i], b[i], `${p}[${i}]`); if (d) return d; }
    return null;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
    if (ka.join() !== kb.join()) return `${p}: keys ${ka} != ${kb}`;
    for (const k of ka) { const d = deepDiff(a[k], b[k], `${p}.${k}`); if (d) return d; }
    return null;
  }
  return a === b ? null : `${p}: ${JSON.stringify(a)} != ${JSON.stringify(b)}`;
}

// 1) 계산
// 화면 샘플(Model.sampleProject)은 바뀔 수 있으므로 계산 시험은 고정 자료(v1.0.13 샘플)로
const FIX = JSON.parse(fs.readFileSync(path.join(load.TESTS, "fixtures", "sample_v1013.json"), "utf8"));
const SETTINGS = () => JSON.parse(JSON.stringify(FIX.settings));   // v1.0.13 기본 기준정보 (직급 수석 · 책임 …)
const SAMPLE = () => PC.Model.normalize(JSON.parse(JSON.stringify(FIX.project)), FIX.settings);
const golden = JSON.parse(fs.readFileSync(path.join(__dirname, "golden.json"), "utf8"));
golden.forEach((g, i) => {
  const got = PC.Calc.calculateProjectCost(JSON.parse(JSON.stringify(g.input)), g.fallback);
  delete got.computed_at;
  const d = deepDiff(got, g.expected);
  eq(`calc case ${i} (${g.input.project_id}) matches the saved baseline${d ? " — " + d : ""}`, !d, true);
});

// 2) 반올림 (파이썬 round 값)
[[0.125, 0.12], [0.375, 0.38], [2.675, 2.67], [1.005, 1.0], [-0.125, -0.12], [12345.675, 12345.67], [0.5, 0.5], [1234567.885, 1234567.89], [7.5, 7.5]]
  .forEach(([x, want]) => eq(`pyRound(${x}, 2)`, PC.pyRound(x, 2), want));
eq("pyRound(2.5, 0) → 2 (even)", PC.pyRound(2.5, 0), 2);
eq("pyRound(3.5, 0) → 4 (even)", PC.pyRound(3.5, 0), 4);
eq("monthRange crosses the year", PC.monthRange("2026-11-15", "2027-02"), ["2026-11", "2026-12", "2027-01", "2027-02"]);
eq("monthRange reversed → start month only", PC.monthRange("2026-05", "2026-02"), ["2026-05"]);

// 3) 엑셀 쓰기 → 읽기
(async () => {
  const X = PC.Xlsx;
  const big = { text: "가".repeat(80000), n: 1.5 };
  const blob = await X.build([
    { name: "01_정보", cols: [20, 30], rows: [{ cells: ["항목", "값"], style: "head" }, { cells: ["금액", 1234567.5] }, { cells: ["설명", "줄1\n줄2 <&>\"'"] }] },
    { name: "State_JSON", hidden: true, rows: X.jsonRows(big) }
  ]);
  const wb = await X.read(blob);
  eq("xlsx: sheet names", wb.sheets.map(s => s.name), ["01_정보", "State_JSON"]);
  eq("xlsx: cells come back (number · text with line break and XML characters)", wb.sheet("01_정보").rows, [["항목", "값"], ["금액", 1234567.5], ["설명", "줄1\n줄2 <&>\"'"]]);
  eq("xlsx: JSON longer than one Excel cell (32,767) is split and joined back", X.readJson(wb.sheet("State_JSON")), big);
  eq("xlsx: hidden sheet flag", wb.sheet("State_JSON").hidden, true);
  {   // v1.8.3 압축 저장: 1KB 넘는 부분은 DEFLATE (작은 부분 · 줄지 않는 부분은 그대로) — 읽기는 둘 다
    const zb = new Uint8Array(await blob.arrayBuffer()), dv = new DataView(zb.buffer), meth = [];
    for (let i = 0; i + 46 < zb.length; i++) if (dv.getUint32(i, true) === 0x02014b50) meth.push(dv.getUint16(i + 10, true));
    const stored = await X.zip([{ name: "a.txt", data: "x".repeat(5000) }]);
    eq("xlsx: saved file is compressed (DEFLATE for large parts, stored for tiny ones) and smaller than the text", [meth.includes(8), meth.includes(0), zb.length < 80000 * 3 / 4, new TextDecoder().decode((await X.unzip(await stored.arrayBuffer()))["a.txt"]).length], [true, true, true, 5000]);
  }
  // 반올림 빠른 길(v1.8.3): 정확히 한가운데만 짝수 쪽 — 2진 값이 한가운데보다 조금 크거나 작은 경우도 파이썬과 같게
  eq("pyRound: ties to even, near-ties by the exact binary value (same as Python round)", [0.125, 0.375, 2.675, 1.005, 2.5, 3.5, -2.5, 1234567.5, 0.045, 12345.675, 1e15 + 0.5].map((v, i) => PC.pyRound(v, [2, 2, 2, 2, 0, 0, 0, 0, 2, 2, 0][i])), [0.12, 0.38, 2.67, 1, 2, 4, -2, 1234568, 0.04, 12345.67, 1000000000000000]);

  // 기본 프로젝트 · 데모: 계산이 돌고 이익률이 나옴
  const M = PC.Model;
  const demo = SAMPLE();
  const c = PC.Calc.calculateProjectCost(demo, SETTINGS());
  eq("demo project calculates (6 months, revenue 240,000,000)", [c.months.length, c.summary.revenue], [6, 240000000]);
  eq("normalize fills missing parts of an old project", Object.keys(M.normalize({ project_id: "A" }, SETTINGS())).sort(), Object.keys(M.newProject(SETTINGS())).sort());

  // 투입 현황: 영역별 · 등급별, 분할계약 기간만
  const st = PC.Calc.staffStats(c, { by: "area" });
  eq("staff stats by area: groups, MM and people (demo)", st.rows.map(r => [r.key, r.total_mm, r.people]), [["PMO", 6, 1], ["분석 · 설계", 4.5, 1], ["개발", 4, 1]]);
  eq("staff stats total = labor cost", st.total.cost, c.summary.breakdown.internal_labor + c.summary.breakdown.external_labor);
  const ph1 = PC.Calc.staffStats(c, { by: "kind", months: ["2026-01", "2026-02", "2026-03"] });
  eq("staff stats limited to a phase's months (internal / external MM)", ph1.rows.map(r => [r.key, r.total_mm]), [["내부", 5.5], ["외주", 2]]);
  eq("staff stats internal only by grade", PC.Calc.staffStats(c, { by: "grade", scope: "internal" }).rows.map(r => r.key), ["수석", "선임"]);

  // 단가변경(기준정보: 내부 직급 · 외주업체 단가의 1차 · 2차 변경월 · 단가)
  const rateOf = (row, m) => row.calc[m].rate;
  const kim = c.details.internal_labor[0], lee = c.details.internal_labor[1], ext = c.details.external_labor[0];
  eq("internal: grade change 1 from 03 and change 2 from 05 (also over a personal base rate)", ["2026-02", "2026-03", "2026-04", "2026-05"].map(m => rateOf(kim, m)), [8500000, 8800000, 8800000, 9000000]);
  eq("internal: other grade change 1 only", ["2026-02", "2026-03", "2026-06"].map(m => rateOf(lee, m)), [6000000, 6200000, 6200000]);
  eq("external: vendor rate changes from its change month", ["2026-03", "2026-04"].map(m => rateOf(ext, m)), [7800000, 8000000]);
  const kx = PC.Calc.rateChange(kim, c.months);
  eq("rate change lists both steps with their MM", [kx.first, kx.steps.map(x => [x.ym, x.rate, x.mm]), kx.changed, kx.changeYm, kx.mmFirst, kx.mmChanged], [8500000, [["2026-03", 8800000, 2], ["2026-05", 9000000, 2]], 9000000, "2026-03", 2, 4]);
  const st2 = SETTINGS();
  Object.assign(st2.internal_grades.find(g => g.grade === "책임"), { chg1_ym: "2026-03", chg1_rate: 7500000, chg2_ym: "2026-05", chg2_rate: 7700000 });
  const r = (g, ym) => PC.Calc.resolveInternalRate({ grade: g, base_rate: "" }, ym, st2);
  eq("grade rate: base → change 1 → change 2", ["2026-02", "2026-04", "2026-05", "2026-12"].map(m => r("책임", m)), [7200000, 7500000, 7700000, 7700000]);
  eq("grade without a change keeps its rate", r("선임", "2026-06"), 6000000);
  eq("rate steps: change 2 without change 1 is not used; change 2 not after change 1 is not used", [PC.Calc.rateSteps({ chg2_ym: "2026-05", chg2_rate: 1 }), PC.Calc.rateSteps({ chg1_ym: "2026-05", chg1_rate: 1, chg2_ym: "2026-03", chg2_rate: 2 })], [[], [["2026-05", 1]]]);
  eq("rate step issues: change 2 without change 1, rate without month, change 2 not later; month without rate is fine", [{ chg2_ym: "2026-05", chg2_rate: 1 }, { chg1_rate: 5 }, { chg1_ym: "2026-05", chg1_rate: 1, chg2_ym: "2026-04", chg2_rate: 2 }, { chg1_ym: "2026-05", chg2_ym: "2026-06" }, { chg1_ym: "2026-03", chg1_rate: 1 }].map(r => !!PC.Calc.rateStepIssue(r)), [true, true, true, false, false]);
  // 예전(v1.0.12) 연봉 인상월 · 인상단가 → 1차 변경
  const old = M.normalize({ start_date: "2026-01", end_date: "2026-06", settings: Object.assign(SETTINGS(), { raise_month: "03",
    internal_grades: [{ grade: "책임", rate: 7200000, raise_rate: 7500000 }, { grade: "선임", rate: 6000000, raise_rate: "" }],
    vendor_rates: [{ vendor: "A", grade: "고급", rate: 100, raise_ym: "2026-04", raise_rate: 120 }] }) }, st2);
  eq("normalize: old raise month + raise rate → change 1 (per grade); vendor raise → change 1; old fields gone", [old.settings.internal_grades.map(g => [g.chg1_ym, g.chg1_rate, "raise_rate" in g]), old.settings.vendor_rates[0], "raise_month" in old.settings],
    [[["2026-03", 7500000, false], [undefined, undefined, false]], { vendor: "A", grade: "고급", rate: 100, chg1_ym: "2026-04", chg1_rate: 120 }, false]);
  eq("normalize: old raise month outside the period → next such month after the start", M.normalize({ start_date: "2026-06", end_date: "2026-08", settings: Object.assign(SETTINGS(), { raise_month: "03", internal_grades: [{ grade: "책임", rate: 1, raise_rate: 2 }] }) }, st2).settings.internal_grades[0].chg1_ym, "2027-03");
  // 변경월 일괄 등록: MM → 기간 안의 YYYY-MM (2차는 1차 뒤)
  const yr = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"], cross = ["2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"];
  eq("change months: MM within the period", M.changeMonths(yr, "03", "05"), { ym1: "2026-03", ym2: "2026-05", error: "" });
  eq("change months: across the year, change 2 after change 1", [M.changeMonths(cross, "3", "05"), M.changeMonths(cross, "11", "3")].map(x => [x.ym1, x.ym2]), [["2027-03", "2027-05"], ["2026-11", "2027-03"]]);
  eq("change months: YYYY-MM as given; blank keeps; errors", [M.changeMonths(yr, "2026-04", ""), M.changeMonths(yr, "13", "").error !== "", M.changeMonths(yr, "2026-05", "2026-03").error !== ""], [{ ym1: "2026-04", ym2: "", error: "" }, true, true]);
  const nz = M.normalize({ settings: SETTINGS(), internal_labor: [{ name: "a", promotions: [{ effective_ym: "2026-03", rate: "" }], rate_changes: [{ effective_ym: "2026-04", rate: 100 }] }],
    external_labor: [{ name: "b", vendor: "파트너A", grade: "고급", rate_changes: [{ effective_ym: "2026-05", rate: 200 }] }] }, st2);
  const va = nz.settings.vendor_rates.find(v => v.vendor === "파트너A" && v.grade === "고급");
  eq("normalize: promotions and per-person raises dropped (noted on open); external raise moves to the vendor rate's change 1", [nz.internal_labor[0].promotions, nz.internal_labor[0].rate_changes, nz.external_labor[0].rate_changes, va.chg1_ym, va.chg1_rate], [undefined, undefined, undefined, "2026-05", 200]);
  eq("legacy note mentions the dropped promotion", /승진 단가\(a 2026-04 100원\)/.test(M.legacyNote({ internal_labor: [{ name: "a", promotions: [{ effective_ym: "2026-04", rate: 100 }] }] })), true);
  eq("normalize: total MM = sum of the monthly plan", M.normalize({ start_date: "2026-01", end_date: "2026-03", internal_labor: [{ name: "x", target_mm: 9, mm: { "2026-01": 1, "2026-02": 0.25, "2026-09": 5 } }] }, st2).internal_labor[0].target_mm, 1.25);

  // 기준정보 순서: 투입 현황 · 원가 구성 항목 · 줄 세우기
  const ost = SETTINGS(); ost.areas = ["개발", "PMO", "분석 · 설계"];
  eq("staff stats follow the settings order (areas)", PC.Calc.staffStats(c, { by: "area", settings: ost }).rows.map(x => x.key), ["개발", "PMO", "분석 · 설계"]);
  eq("staff stats by grade: internal grades then external grades", PC.Calc.staffStats(c, { by: "grade", settings: demo.settings }).rows.map(x => x.key), ["수석", "선임", "고급"]);
  const rows = [{ name: "a", area: "PMO", grade: "선임" }, { name: "b", area: "개발", grade: "수석" }, { name: "c", area: "PMO", grade: "수석" }, { name: "d", area: "", grade: "수석" }];
  eq("orderRows: area then grade, blank area last", PC.Calc.orderRows("internal_labor", rows, ost).map(x => x.name), ["b", "c", "a", "d"]);
  eq("expense items in account order", c.summary.composition.find(g => g.key === "expense").items.map(x => x.name), ["출장비", "복리후생비", "외주 관리비"].filter(n => c.summary.composition.find(g => g.key === "expense").items.some(x => x.name === n)));

  // 분할계약 원가: 내부 · 외주 · 경비 합 = 회차 원가
  eq("phase cost = internal + external + expense", c.phases.map(ph => PC.pyRound(ph.internal_labor + ph.external_labor + ph.expense, 2) === ph.cost), c.phases.map(() => true));

  // 버전(기준선): 남긴 자료와 지금을 비교, 불러오기는 ID · 버전 목록을 지킴
  const vp = SAMPLE();
  vp.versions = [{ no: 1, name: "초기 계획", data: M.snapshot(vp) }];
  eq("snapshot leaves out the version list", vp.versions[0].data.versions, undefined);
  vp.external_labor = []; vp.contract_revenue = 250000000;
  const cmpr = PC.Calc.compareVersions(PC.Calc.calculateProjectCost(vp.versions[0].data, vp.settings), PC.Calc.calculateProjectCost(vp, vp.settings));
  const byKey = k => cmpr.summary.find(x => x.key === k);
  eq("compare: revenue +10,000,000, external labor removed, staff row shows -4 MM", [byKey("revenue").diff, byKey("external_labor").b, cmpr.staff.find(x => x.kind === "외주").d_mm], [10000000, 0, -4]);
  eq("next version name follows the list", M.nextVersionName(vp), "실계약");
  // 투입 계획 변경 (버전 비교 [인력 변경]): 공수 · 기간 · 신규 · 대체(자동 · 직접 · 아님), 원인별 합 = 인건비 차이
  {
    const pa = SAMPLE(), st0 = SETTINGS(), pb = M.normalize(PC.clone(pa), st0);
    pb.internal_labor[0].mm["2026-03"] = 0.5;            // 김철수 공수 1 → 0.5
    pb.internal_labor[1].mm["2026-01"] = 0;              // 이민지 착수 1개월 늦춤
    const e0 = pb.external_labor[0];
    pb.external_labor = [Object.assign(PC.clone(e0), { staff_id: "E-002", emp_id: "", name: "외주개발2", mm: { "2026-06": 1 } })];   // 같은 역할 · 영역, 앞 사람 종료 다음 달
    pb.internal_labor.push(Object.assign(PC.clone(pb.internal_labor[0]), { staff_id: "I-003", emp_id: "", name: "박신규", role: "QA", area: "테스트", mm: { "2026-04": 1, "2026-05": 1, "2026-06": 1 } }));
    const cmpPlan = b => PC.Calc.compareStaffPlans(PC.Calc.calculateProjectCost(pa, st0), PC.Calc.calculateProjectCost(M.normalize(PC.clone(b), st0), st0));
    const r1 = cmpPlan(pb), typesOf = r => r.entries.map(x => `${x.a ? x.a.name : "-"}>${x.b ? x.b.name : "-"}:${x.types.join("+")}${x.auto ? "(auto)" : ""}`).sort();
    eq("plan compare: kinds found", typesOf(r1), ["->박신규:new", "김철수>김철수:mm", "외주개발1>외주개발2:replace(auto)", "이민지>이민지:period"]);
    const costSum = r1.summary.filter(x => x.cost !== null).reduce((a, x) => a + x.cost, 0);
    eq("plan compare: causes add up to the labor cost difference, revenue unchanged", [PC.pyRound(costSum, 2), r1.total.cost, r1.head.same_revenue], [r1.total.cost, -4200000, true]);
    eq("plan compare: period shift of the late start", r1.entries.find(x => x.b && x.b.name === "이민지").start_shift, 1);
    pb.external_labor[0].replaces = "none";
    eq("plan compare: 'none' keeps a new person apart from the one who left", typesOf(cmpPlan(pb)).filter(x => /외주/.test(x)), ["->외주개발2:new", "외주개발1>-:out"]);
    pb.external_labor[0].replaces = "E-001"; pb.external_labor[0].role = "다른 역할";
    eq("plan compare: a chosen replacement wins over different role", typesOf(cmpPlan(pb)).filter(x => /외주/.test(x)), ["외주개발1>외주개발2:replace"]);
  }
  vp.project_id = "KEEP";
  const rv = M.restoreVersion(vp, vp.versions[0], SETTINGS());
  eq("restore brings back the data, keeps ID and versions", [rv.external_labor.length, rv.contract_revenue, rv.project_id, rv.versions.length], [1, 240000000, "KEEP", 1]);

  // 부서별 손익: 인력 · 인비례는 사람의 부서, 경비는 항목의 부서(공통은 기준대로), 매출은 입력 — 합계 = 통합
  const dp = SAMPLE();
  eq("one department or none = no department screens", [M.multiDept(dp), M.multiDept(Object.assign({}, dp, { settings: Object.assign({}, dp.settings, { departments: ["SI"] }) }))], [false, false]);
  dp.settings.departments = ["SI", "AI"];
  dp.internal_labor[0].dept = "SI"; dp.internal_labor[1].dept = "AI"; dp.external_labor[0].dept = "SI";
  dp.custom_costs[0].dept = "AI";
  dp.dept_revenue = { SI: 140000000, AI: 100000000 }; dp.settings.dept_revenue_basis = "manual";
  const dc = PC.Calc.calculateProjectCost(dp, dp.settings), ds = PC.Calc.deptSummary(dp, dc);
  const bk = dc.summary.breakdown;
  eq("dept totals = project totals (cost, revenue, overhead)", [ds.total.cost, ds.total.revenue, ds.total.overhead, ds.revenue_gap], [dc.summary.total_cost, 240000000, bk.internal_overhead + bk.external_overhead, 0]);
  eq("dept: external staff counted in their department", ds.rows.map(g => [g.dept, g.external_labor > 0]), [["SI", true], ["AI", false]]);
  eq("dept: common expense split by direct cost (sums to the common total)", [PC.pyRound(ds.rows[0].common + ds.rows[1].common, 2), ds.common, ds.rows[0].common > ds.rows[1].common], [bk.general_expense, bk.general_expense, true]);
  dp.settings.dept_common_basis = "equal";
  const de = PC.Calc.deptSummary(dp, dc);
  eq("dept: common split equally", de.rows[0].common, de.rows[1].common);
  dp.internal_labor[1].dept = "";
  eq("dept: unassigned staff shown as (미지정)", PC.Calc.deptSummary(dp, PC.Calc.calculateProjectCost(dp, dp.settings)).rows.map(g => g.dept), ["SI", "AI", "(미지정)"]);

  // 분할계약 회차 × 부서: 기간은 회차 그대로, 원가 합 = 회차 원가, 매출은 회차 × 부서 입력, 별도 원가는 부서 비율대로
  dp.internal_labor[1].dept = "AI";
  dp.settings.dept_common_basis = "cost";
  dp.phases[0].dept_revenue = { SI: 70000000, AI: 40000000 };
  const pc = PC.Calc.calculateProjectCost(dp, dp.settings), pds = PC.Calc.phaseDeptSummary(dp, pc);
  eq("phase x dept: each phase's dept cost sums to the phase cost", pds.map(r => r.total.cost), pc.phases.map(ph => ph.cost));
  eq("phase x dept: revenue entered per phase (gap vs phase revenue)", [pds[0].total.revenue, pds[0].revenue_gap, pds[1].revenue_gap], [110000000, 0, 130000000]);
  eq("phase x dept: sum over phases = project dept cost (per dept)", ["SI", "AI"].map(d => PC.pyRound(pds.reduce((a, r) => a + r.rows.find(g => g.dept === d).cost, 0), 2)), ["SI", "AI"].map(d => PC.Calc.deptSummary(dp, pc).rows.find(g => g.dept === d).cost));
  dp.phases[1].override_cost = 50000000;
  const po = PC.Calc.phaseDeptSummary(dp, PC.Calc.calculateProjectCost(dp, dp.settings))[1];
  eq("phase x dept: override cost scaled to the dept ratio", [po.overridden, po.total.cost], [true, 50000000]);
  // 매출 자동 나누기 (직접 원가 · MM 비율) · 공통경비 직접 입력 (금액 그대로, 합계 차이는 common_gap)
  {
    delete dp.phases[1].override_cost;
    const q = PC.Calc.calculateProjectCost(dp, dp.settings);
    dp.settings.dept_revenue_basis = "cost";
    const rc = PC.Calc.deptSummary(dp, q), dir = g => g.internal_labor + g.external_labor + g.overhead + g.expense;
    dp.settings.dept_revenue_basis = "mm";
    const rm = PC.Calc.deptSummary(dp, q);
    eq("dept revenue auto: by direct cost and by MM; sums to the contract revenue; phase revenue split too",
      [rc.total.revenue, rc.revenue_gap, Math.abs(rc.rows[0].revenue / rc.total.revenue - dir(rc.rows[0]) / (dir(rc.rows[0]) + dir(rc.rows[1]))) < 1e-6,
        Math.abs(rm.rows[0].revenue / rm.total.revenue - rm.rows[0].mm / (rm.rows[0].mm + rm.rows[1].mm)) < 1e-6, PC.Calc.phaseDeptSummary(dp, q).map(r => r.revenue_gap).join()],
      [q.summary.revenue, 0, true, true, q.phases.map(() => 0).join()]);
    dp.settings.dept_common_basis = "manual"; dp.dept_common = { SI: 1000000, AI: 500000 };
    const cm = PC.Calc.deptSummary(dp, q);
    eq("dept common expense entered per dept: kept as entered, gap to the common total shown",
      [cm.rows.map(g => g.common).join(), cm.common_gap, cm.common_total], ["1000000,500000", PC.pyRound(cm.common_total - 1500000, 2), PC.pyRound(cm.common_total, 2)]);
    dp.settings.dept_common_basis = "cost"; dp.settings.dept_revenue_basis = "manual";
  }

  // 보고서 양식: 자리표시 칸에만 값 (숫자는 숫자로 → 양식 서식), 섞인 글은 글자로, 모르는 이름은 알림
  const T = PC.Template, tp = SAMPLE();
  tp.project_type = "SI-AD"; tp.settings.approvers = ["김철수", "", "", "", "정본부"]; tp.approvers = ["옛이름"]; tp.settings.departments = ["SI사업부", "AI사업부"];
  tp.custom_costs.push({ name: "AI예비비", dist_mode: "equal_total", total_input: 3000000, unit_input: 0, monthly: {}, memo: "" });
  tp.versions = [{ no: 1, name: "수주협 3차", saved_at: "2026-01-02 10:00:00", data: Object.assign(M.snapshot(tp), { contract_revenue: 200000000 }) },
    { no: 2, name: "수주협 4차", saved_at: "2026-02-02 10:00:00", data: Object.assign(M.snapshot(tp), { contract_revenue: 230000000 }) }];
  const tc = PC.Calc.calculateProjectCost(tp, tp.settings), tv = T.values(tp, tc, { lastSaved: new Date(2026, 10, 25) });
  eq("template values: cost split (AI reserve apart), margin, hurdle, gap, latest version", [tv.노무비, tv.외주비, tv.경비, tv.AI예비비, tv.총원가, PC.pyRound(tv.수주마진율, 4), tv.허들, PC.pyRound(tv.Gap, 4), tv.최근버전이름, tv.최근버전매출, tv.시작일, tv.종료일, tv.귀속부서],
    [80200000, 31600000, 13600000, 3000000, 128400000, 0.465, 0.18, 0.285, "수주협 4차", 230000000, "2026.01.01", "2026.06.30", "SI사업부"]);
  const tf = fs.readFileSync(path.join(load.ROOT, "data", "templates", "Offline사업검토서_단가고정.xlsx"));
  const filled = await T.fill(tf, tv);
  const fwb = await X.read(Buffer.from(await filled.blob.arrayBuffer())), sh = fwb.sheet("사업개요").rows;
  const at = ref => { const m = /^([A-Z]+)(\d+)$/.exec(ref); const col = m[1].charCodeAt(0) - 65; return (sh[Number(m[2]) - 1] || [])[col]; };
  eq("template fill: numbers stay numbers, mixed text replaced, approvers, empty value cleared", [at("D8"), at("I8"), at("D9"), at("F4"), at("G4"), at("D13"), PC.pyRound(at("F13"), 4), at("E38"), String(at("D7")).split("\n")[0], filled.unknown.length],
    [240000000, "SI-AD", "2026.01.01 ~ 2026.06.30 (6개월)", "김철수", "", 80200000, 0.6246, 230000000, "1. 과제명 : 차세대 원가·공정 시스템 구축", 0]);
  eq("template fill: empty values reported", filled.empty.includes("결재2"), true);
  // 원가상세: 사람마다 한 줄(반복), OT비용은 프로젝트 전체 한 줄, 소계 · 인원수 · 근무지 · 내부 기술등급
  const dsh = fwb.sheet("원가상세").rows, cellAt = (sh, r, c) => (sh[r - 1] || [])[c - 1];
  eq("detail sheet: one row per person, project OT row, subtotals with head count, external row shifted", [cellAt(dsh, 5, 8), cellAt(dsh, 6, 8), cellAt(dsh, 5, 7), cellAt(dsh, 5, 11), cellAt(dsh, 7, 5), cellAt(dsh, 8, 8), cellAt(dsh, 8, 14), cellAt(dsh, 11, 8), cellAt(dsh, 11, 12), cellAt(dsh, 13, 8)],
    ["김철수", "이민지", "본사", "특급", "OT비용", 2, 10.5, "외주개발1", "개발", 3]);
  // v1.13.2: 성명 오른쪽 「인비례」(Y/N) 열 — 경비의 인비례 금액 = ROUND(기준금액 × SUMIF(인비례 "Y", MM), 0), 대상(Y) 공수만 (복리후생비 300,000 × 6MM, 내부 전체 10.5MM 아님)
  {
    const dxml = new TextDecoder().decode((await X.unzip(await filled.blob.arrayBuffer()))[Object.keys(await X.unzip(await filled.blob.arrayBuffer())).find(k => k.endsWith("/sheet2.xml"))]);
    const ovh = [...dxml.matchAll(/<c r="(Q\d+)"[^>]*><f>([^<]*SUMIF\(I[^<]*)<\/f><v>([\d.]+)<\/v>/g)].map(m => [X.xmlUnesc(m[2]), Number(m[3])]);
    eq("detail sheet: 인비례 column Y/N per person, overhead expense = base amount × MM of Y people (formula)",
      [cellAt(dsh, 5, 9), cellAt(dsh, 6, 9), cellAt(dsh, 11, 9), ovh.length, ovh[0] && ovh[0][1], ovh[0] && /^ROUND\(E\d+\*SUMIF\(I5:I6,"Y",N5:N6\),0\)$/.test(ovh[0][0]), filled.check.failed.length],
      ["Y", "N", "Y", tc.details.mm_overheads.filter(o => !o.currency || o.currency === "KRW").length, 1800000, true, 0]);
  }
  const t5 = fwb.sheet("인력투입계획 점검(5Tier)").rows;
  eq("5Tier sheet: 자사 ○ for internal rows, BP ○ for external, totals by month", [cellAt(t5, 5, 23), cellAt(t5, 6, 23), cellAt(t5, 7, 24), cellAt(t5, 7, 23), cellAt(t5, 8, 7), cellAt(t5, 8, 9)], ["○", "○", "○", "", 14.5, 3]);
  const odd = await X.read(Buffer.from(await (await T.fill(X.build([{ name: "S", rows: [["{{없는값}}", "합계 {{매출액}}원"]] }]), tv)).blob.arrayBuffer()));
  eq("template fill: our own xlsx (inline strings) and unknown keys", odd.sheet("S").rows[0], ["", "합계 240,000,000원"]);
  eq("output name: 양식_ID_이름_최종작성일", T.outName("Offline사업검토서.xlsx", { project_id: "PRJ-1", project_name: "A/B 구축" }, new Date(2026, 10, 25)), "Offline사업검토서_PRJ-1_A_B 구축_20261125.xlsx");
  const mv = M.normalize({ approvers: ["홍", "", "", "", ""], settings: SETTINGS() }, SETTINGS());
  eq("approvers live in settings; old per-project names move there", [mv.settings.approvers[0], mv.approvers], ["홍", undefined]);
  // 사용 기능 (v1.7.0): 자료 → 기능 판정 · 새 프로젝트는 모두 끔 · 샘플은 모두 켬 · 열 때 자료가 있는 기능은 켜기만
  const F0 = { fx: 0, sites: 0, depts: 0, vendorRateChange: 0, costAdj: 0, advDist: 0 };
  const ftNew = M.normalize(M.newProject(SETTINGS()), SETTINGS());
  eq("features: a new project has everything off and no data", [M.FEATURE_IDS.filter(k => ftNew.features[k]), M.featureUse(ftNew), M.featureNote(ftNew)], [[], F0, ""]);
  const ftSample = M.sampleProject(SETTINGS());
  eq("features: the sample project has everything on", [M.FEATURE_IDS.every(k => ftSample.features[k]), ftSample.fx_enabled], [true, true]);
  const ftFix = SAMPLE();
  eq("features: a file without features turns on what its data uses (fixture: 3 sites in use, 1 vendor rate change)", [M.featureUse(ftFix), ftFix._featuresOn, ftFix.features.depts], [Object.assign({}, F0, { sites: 3, vendorRateChange: 1 }), ["sites", "vendorRateChange"], false]);
  eq("features: the auto-on note names them", M.featureNote(ftFix), "자료가 있어 사용 기능을 켰습니다: 복수 근무지 · 외주 단가 변경");
  const ftUse = M.normalize(M.newProject(SETTINGS()), SETTINGS());
  ftUse.internal_labor = [{ name: "A", site: "본사", dept: "SI", currency: "USD", mm: {} }, { name: "B", site: "본사", dept: "AI", mm: {} }];
  ftUse.external_labor = [{ name: "C", vendor: "V", grade: "특급", manual_final_cost: 5000000, mm: {} }];
  ftUse.general_expenses = [{ name: "출장", dist_mode: "pct_revenue", rate_input: 2 }, { name: "식대", dist_mode: "fill_all" }];
  ftUse.custom_costs = [{ name: "예비", dist_mode: "by_phase", phase_amounts: [] }];
  ftUse.settings.site_rate_factors = { 고객사: 105, 본사: 100, 원격: "" };
  ftUse.settings.vendor_rates = [{ vendor: "V", grade: "특급", rate: 1, chg1_ym: "2026-03", chg1_rate: 2 }, { vendor: "V", grade: "고급", rate: 1, chg1_ym: "", chg1_rate: "" }];
  eq("features: data counts (one site in use = not multiple, weight 105% counts; 2 departments; fill_all is basic)", M.featureUse(ftUse), { fx: 1, sites: 1, depts: 2, vendorRateChange: 1, costAdj: 1, advDist: 2 });
  ftUse.features = M.allFeatures(false); ftUse.fx_enabled = false;
  const ftOpen = M.normalize(JSON.parse(JSON.stringify(ftUse)), SETTINGS());
  eq("features: opening turns on every feature with data, fx_enabled follows", [M.FEATURE_IDS.every(k => ftOpen.features[k]), ftOpen.fx_enabled, ftOpen._featuresOn.length], [true, true, 6]);
  const ftKeep = M.normalize(Object.assign(M.newProject(SETTINGS()), { features: Object.assign(M.allFeatures(false), { costAdj: true }), fx_enabled: true }), SETTINGS());
  eq("features: auto only turns on — a saved choice without data stays, a saved 'off' wins over the old fx_enabled", [ftKeep.features.costAdj, ftKeep.features.fx, ftKeep.fx_enabled, ftKeep._featuresOn], [true, false, false, []]);
  eq("features: old file without features keeps its fx_enabled", M.normalize({ fx_enabled: true, settings: SETTINGS() }, SETTINGS()).features.fx, true);
  eq("features: departments column only when the feature is on", [M.multiDept(ftFix), M.multiDept(Object.assign({}, ftFix, { features: { depts: true } }))], [false, true]);
  // 보고서: 4개 시트(부서 기능을 켜면), 제목 · 회색 이름 칸 · 원가 구성 총 원가 = 계산 결과
  dp.features.depts = true;
  load(["report"]);
  const rs = PC.Report.sheets(dp, PC.Calc.calculateProjectCost(dp, dp.settings));
  const flat = rs[0].rows.flatMap(r => r.cells.map(x => (x ? x.v : "")));
  eq("report: sheets and the total cost shown on the summary", [rs.map(x => x.name).join(), flat.includes("총 원가"), flat.includes(PC.Calc.calculateProjectCost(dp, dp.settings).summary.total_cost)], ["01_통합보고,02_항목별상세,03_투입현황,04_부서별손익", true, true]);
  const rck = PC.Report.check(rs), cells = sh => rs.find(x => x.name === sh).rows.flatMap(r => r.cells).filter(x => x && x.f);
  eq("report: totals are formulas and every formula equals the screen value", [rck.total > 200, rck.failed.length, rck.problems.length, cells("02_항목별상세").some(x => /^SUM\(/.test(x.f)), cells("01_통합보고").some(x => /^IF\(/.test(x.f))], [true, 0, 0, true, true]);
  const badRs = PC.Report.sheets(dp, PC.Calc.calculateProjectCost(dp, dp.settings));
  badRs[1].rows.find(r => r.cells.some(x => x && x.f && /^SUM\(K/.test(x.f))).cells.find(x => x && x.f).v += 1;   // 화면 값을 일부러 틀리게
  eq("report check: a formula that differs from the screen value is reported", PC.Report.check(badRs).failed.length, 1);
  // 버전이 있으면 05_버전변경: 기준선(없으면 마지막) → 지금, 요약 합계 · MM 차이는 수식, 변경 사유가 들어감
  {
    const vp2 = PC.clone(dp);
    vp2.versions = [{ no: 1, name: "초기 계획", saved_at: "x", data: M.snapshot(vp2) }];
    vp2.internal_labor[0].mm["2026-03"] = 0.5; vp2.change_notes = { [vp2.internal_labor[0].staff_id]: "고객 요청" };
    const vs = PC.Report.sheets(vp2, PC.Calc.calculateProjectCost(vp2, vp2.settings)), ps = vs.find(x => x.name === "05_버전변경");
    const pv = ps ? ps.rows.flatMap(r => r.cells.map(x => (x ? x.v : ""))) : [];
    eq("report: version change sheet with the reason, formulas equal the screen", [!!ps, pv.includes("고객 요청"), pv.includes("공수 변경"), PC.Report.check(vs).failed.length], [true, true, true, 0]);
  }
  const rx = new TextDecoder().decode((await PC.Xlsx.unzip(await (await PC.Xlsx.build(rs)).arrayBuffer()))["xl/worksheets/sheet2.xml"]);
  eq("report xlsx: formula cells carry the formula and the screen value; workbook recalculates on open", [/<c r="[A-Z]+\d+" s="\d+"><f>SUM\([A-Z]+\d+:[A-Z]+\d+\)<\/f><v>[\d.]+<\/v><\/c>/.test(rx), /fullCalcOnLoad="1"/.test(new TextDecoder().decode((await PC.Xlsx.unzip(await (await PC.Xlsx.build(rs)).arrayBuffer()))["xl/workbook.xml"]))], [true, true]);
  // 사번별 보기: 승진으로 나눈 줄을 한 사람으로, 한 달 MM 합이 1 넘으면 표시
  const sp = SAMPLE();
  M.ensureStaffIds(sp);
  M.splitRow(sp, "internal_labor", 0, "2026-04", { grade: sp.settings.internal_grades[1].grade });
  sp.external_labor.push(Object.assign(PC.clone(sp.external_labor[0]), { role: "QA", mm: { "2026-02": 0.5 } }));
  const spc = PC.Calc.calculateProjectCost(sp, sp.settings), ein = PC.Calc.byEmp(spc.details.internal_labor, spc.months, "internal"), eex = PC.Calc.byEmp(spc.details.external_labor, spc.months, "external");
  eq("by emp id: split rows merge into one person with both grades and the summed MM · cost", [ein.length, ein[0].parts.map(x => [x.grade, x.from, x.to]), ein[0].total_mm, ein[0].total_cost === spc.details.internal_labor.filter(r => r.emp_id === ein[0].emp_id).reduce((a, r) => a + r.total_cost, 0)],
    [2, [[sp.settings.internal_grades[0].grade, "2026-01", "2026-03"], [sp.settings.internal_grades[1].grade, "2026-04", "2026-06"]], 6, true]);
  eq("by emp id: one outsourced person on two jobs; a month over 1 MM is flagged", [eex.length, eex[0].parts.map(x => x.role), eex[0].mm["2026-02"], eex[0].over], [1, ["백엔드 개발", "QA"], 1.5, ["2026-02"]]);

  // 제안 직무 · 등급 → 견적 인건비, 마스터 (전사 기준정보) 반영 · 비교
  const ep = SAMPLE(), ec = PC.Calc.calculateProjectCost(ep, ep.settings).estimate;
  eq("estimate: labor lines = MM x proposal rate (role x level), plus other items", [ec.labor.map(l => l.amount), ec.labor_total, ec.items_total, ec.supply_total], [[78000000, 60000000, 64000000], 202000000, 30000000, 232000000]);
  ep.estimate.labor[0].unit_price = 12000000; ep.estimate.labor.push({ role: "", level: "Lvl1", mm: 1 });
  const ec2 = PC.Calc.calculateProjectCost(ep, ep.settings).estimate;
  eq("estimate: typed unit price wins; a line without role is flagged", [ec2.labor[0].amount, ec2.labor[3].missing], [72000000, true]);
  const fp = PC.Calc.estimateFromPlan(PC.Calc.calculateProjectCost(ep, ep.settings));
  eq("estimate from plan: MM grouped by proposal role · level", fp.labor.map(l => [l.role, l.level, l.mm]), [["프로젝트관리", "Lvl1", 6], ["컨설팅", "Lvl2", 4.5], ["개발", "Lvl3", 4]]);
  eq("master leaves out project-only settings (vendor rates, systems)", Object.keys(M.masterOf(ep.settings)).filter(k => ["vendor_rates", "systems", "areas", "dept_common_basis"].includes(k)), []);
  const mst = M.masterOf(SETTINGS());
  eq("master has no amounts (grade rates, proposal rates, overhead base amounts, raise month)", [mst.internal_grades[0], mst.proposal_roles[0], "unit_amount" in mst.expense_accounts[5], "raise_month" in mst], [{ grade: "수석" }, { role: "프로젝트관리" }, false, false]);
  mst.areas = ["컨설팅", "개발"]; mst.internal_grades.push({ grade: "전문위원" }); mst.expense_accounts[0].desc = "출장 (전사)";
  const prj = ep.settings; prj.internal_grades.push({ grade: "인턴", rate: 3000000 });
  const ch = M.masterChanges(prj, mst), merged = M.mergeMaster(prj, mst);
  eq("master changes listed (names added, account description; areas are project settings)", [!ch.some(x => x.includes("영역")), ch.includes("직급 추가: 전문위원"), ch.some(x => x.startsWith("경비 계정 출장비:")), ch.some(x => x.includes("8,500,000"))], [true, true, true, false]);
  eq("merge master: names added, project amounts and extras kept", [merged.internal_grades.find(g => g.grade === "수석").rate, merged.internal_grades.some(g => g.grade === "인턴"), merged.internal_grades.some(g => g.grade === "전문위원"), !merged.areas.includes("컨설팅") && merged.areas.includes("PMO"), merged.vendor_rates.length, merged.proposal_roles[2].rates.Lvl3], [8500000, true, true, true, 6, 8000000]);
  eq("new project from a master starts with empty amounts and project-only lists", (() => { const np = M.newProject(mst); return [np.settings.internal_grades[0].rate, np.settings.vendor_rates.length, np.settings.systems.length]; })(), [undefined, 0, 0]);

  // OT비용(프로젝트 전체 · 내부 인건비) · 재료비(총 원가): 합계 · 원가 구성 · 부서 합계 = 통합
  const op = SAMPLE(), oc0 = PC.Calc.calculateProjectCost(op, op.settings);
  op.ot_cost = 6000000; op.materials = [{ category: "HW", content: "서버", amount: 12000000 }];
  const oc = PC.Calc.calculateProjectCost(op, op.settings), ob = oc.summary.breakdown;
  eq("OT is internal labor, materials add to total cost; month and composition follow", [ob.internal_labor - oc0.summary.breakdown.internal_labor, ob.ot_cost, ob.material, oc.summary.total_cost - oc0.summary.total_cost, oc.summary.composition.map(g => g.key).join(), oc.summary.composition[0].items.map(x => x.name).join()],
    [6000000, 6000000, 12000000, 18000000, "internal_labor,external_labor,material,expense,custom_cost", "OT비용"]);
  op.settings.departments = ["SI", "AI"]; op.internal_labor[0].dept = "SI"; op.internal_labor[1].dept = "AI"; op.external_labor[0].dept = "AI";
  const od = PC.Calc.deptSummary(op, PC.Calc.calculateProjectCost(op, op.settings));
  eq("departments: OT split by internal labor, materials as common — totals reconcile", [od.total.cost, od.total.internal_labor], [oc.summary.total_cost, ob.internal_labor]);

  // 견적: 합계 → 할인(%) → 절사(단위 아래 버림) → 견적 금액 (부가세 없음)
  const xp = SAMPLE();
  xp.estimate.discount_rate = 3.5; xp.estimate.round_unit = 100000;
  const xe = PC.Calc.calculateProjectCost(xp, xp.settings).estimate;
  eq("estimate discount and truncation (232,000,000 → −8,120,000 → 223,880,000 → 223,800,000)", [xe.subtotal, xe.discount, xe.truncation, xe.supply_total, "vat" in xe], [232000000, 8120000, 80000, 223800000, false]);
  xp.estimate.discount_rate = 0; xp.estimate.round_unit = 100; xp.estimate.items[0].unit_price = 30009999;
  eq("truncation by 100 won (…9,999 → …9,900)", PC.Calc.calculateProjectCost(xp, xp.settings).estimate.supply_total, 232009900);
  // 양식: 기간 밖의 달 열은 숨김 (샘플 6개월 → 5Tier 의 7~12월 열 N~S 숨김, H~M 보임)
  const t5x = new TextDecoder().decode((await X.unzip(await filled.blob.arrayBuffer()))[Object.keys(await X.unzip(await filled.blob.arrayBuffer())).find(n => /sheet4\.xml$/.test(n))]);
  const hidden = [...t5x.matchAll(/<col\b[^>]*hidden="1"[^>]*\/>/g)].map(m => Number(/min="(\d+)"/.exec(m[0])[1]));
  eq("template: month columns outside the period are hidden", [8, 13, 14, 19].map(c => hidden.includes(c)), [false, false, true, true]);
  // 수식: 계산기 (사업검토서 합계 수식 검증용) — Excel 과 같은 규칙
  const Fm = PC.Formula;
  const fv = Fm.evaluate({ S: { A1: { v: 1 }, A2: { v: 2 }, A3: { v: "AI예비비" }, B1: { f: "SUM(A1:A3)" }, B2: { f: 'COUNTIF(A1:A3,">1")' }, B3: { f: "IF(B1=0,0,A2/B1)" }, B4: { f: "'T 1'!A1+1" }, B5: { f: "VLOOKUP(1,A1:A2,1)" }, B6: { f: "1/0" }, B7: { f: "-2^2+50%" }, B8: { f: 'SUMIF(A3:A3,"AI예비비",A1:A1)+COUNTA(A1:A9)' }, B9: { f: "IFERROR(B6,7)&\"원\"" } }, "T 1": { A1: { f: "S!B1*2" } } });
  eq("formula: SUM · COUNTIF · IF · other sheet · -2^2 · % · SUMIF · COUNTA · IFERROR", [fv.values.S.B1, fv.values.S.B2, PC.pyRound(fv.values.S.B3, 4), fv.values.S.B4, fv.values.S.B7, fv.values.S.B8, fv.values.S.B9], [3, 1, 0.6667, 7, 4.5, 4, "7원"]);
  eq("formula: #DIV/0! is a value, unknown function reported", [Fm.isErr(fv.values.S.B6) && fv.values.S.B6.v, fv.problems.map(x => [x.ref, x.reason])], ["#DIV/0!", [["B5", "함수 VLOOKUP"]]]);
  eq("formula: move references only (text and strings kept), shared formula offset", [Fm.mapRefs('SUM(O5:O6)+원가상세!O7&"A1"', t => ({ a: Object.assign({}, t.a, { r: t.a.r + 2 }), b: t.b && Object.assign({}, t.b, { r: t.b.r + 2 }) })), Fm.offset("SUM(H5:S5)+$A$1+B$2", 2, 1)],
    ['SUM(O7:O8)+원가상세!O9&"A1"', "SUM(I7:T7)+$A$1+C$2"]);
  // 사업검토서: 여러 명이면 합계 범위가 늘고, 아래 칸 · 다른 시트 참조가 밀리고, 반복 줄 안의 수식은 줄마다 — 검증 시트로 프로그램 값과 비교
  const fbig = SAMPLE();
  fbig.internal_labor = Array.from({ length: 5 }, (_, i) => Object.assign(PC.clone(tp.internal_labor[i % 2]), { name: `내부${i + 1}` }));
  fbig.external_labor = Array.from({ length: 3 }, (_, i) => Object.assign(PC.clone(tp.external_labor[0]), { name: `외주${i + 1}` }));
  fbig.ot_cost = 3000000; fbig.materials = [{ category: "HW", content: "서버", amount: 5000000 }, { category: "SW", content: "DB", amount: 1000000 }];
  const bf = await T.fill(tf, T.values(fbig, PC.Calc.calculateProjectCost(fbig, fbig.settings), {}));
  const bfiles = await X.unzip(await bf.blob.arrayBuffer()), sx = n => new TextDecoder().decode(bfiles[Object.keys(bfiles).find(k => k.endsWith(`/${n}`))]);
  const fOf = (xml, ref) => X.xmlUnesc((new RegExp(`<c r="${ref}"[^>]*><f>([^<]*)</f>`).exec(xml) || [])[1] || "");
  const s1 = sx("sheet1.xml"), s2 = sx("sheet2.xml"), s3 = sx("sheet4.xml");   // sheet3 = 선투자 (분할계약 회차 시트 양식)
  eq("template formulas: ranges grow with rows, cells below and other-sheet refs move, row formulas per copy",
    [fOf(s2, "Q11"), fOf(s2, "P11"), fOf(s2, "H11"), fOf(s2, "P9"), fOf(s2, "Q17"), fOf(s2, "Q18"), fOf(s1, "D13"), fOf(s1, "D14"), fOf(s1, "D17"), fOf(s3, "G7"), fOf(s3, "G12"), fOf(s3, "H13")],
    ["SUM(Q5:Q10)", "SUM(P5:P9)", 'COUNTIF(N5:N9,">0")', "ROUND(N9*O9,0)", "SUM(Q14:Q16)", "Q11+Q17", "원가상세!Q11", "원가상세!Q17", 'SUMIF(원가상세!D28:D31,"AI예비비",원가상세!Q28:Q31)', "SUM(H7:S7)", "SUM(H12:S12)", "SUM(H5:H12)"]);
  // 분할계약 회차 시트: 양식의 「선투자」 → 회차마다 「선투자 1차」 … (요약표 = 전기간 · 1차 ~ 이번 회차 · 잔액, 이번 회차 열 배경), 회차가 없으면 시트를 뺌
  for (const tplName of ["Offline사업검토서_단가고정.xlsx", "Offline사업검토서_단가변경.xlsx"]) {
    const phP = PC.Model.sampleProject(PC.Model.defaultSettings()), phC = PC.Calc.calculateProjectCost(phP, phP.settings), pv = T.values(phP, phC, {});
    const phF = await T.fill(fs.readFileSync(path.join(load.ROOT, "data", "templates", tplName)), pv), phZ = await X.unzip(await phF.blob.arrayBuffer());
    const td = n => new TextDecoder().decode(phZ[n]), sheetNames = z => [...new TextDecoder().decode(z["xl/workbook.xml"]).matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map(m => m[1]);
    const ph2 = td(Object.keys(phZ).find(n => n.endsWith("/phase_2.xml"))), cellOf = (xml, ref) => (new RegExp(`<c r="${ref}"[^>]*>[\\s\\S]*?</c>|<c r="${ref}"[^>]*/>`).exec(xml) || [""])[0];
    const sOf = (xml, ref) => (/\bs="(\d+)"/.exec(cellOf(xml, ref)) || [])[1];
    const sameCost = phC.phases.map((x, i) => { const h = pv[`회차_${i + 1}`], k = i + 1; return Math.abs(h[`내부인건비${k}`] + h[`외주인건비${k}`] + h[`재료비${k}`] + h[`경비${k}`] - (x.internal_labor + x.external_labor + x.expense)) < 1; });
    const p0 = Object.assign(PC.clone(phP), { phases: [] }), noPh = await T.fill(fs.readFileSync(path.join(load.ROOT, "data", "templates", tplName)), T.values(p0, PC.Calc.calculateProjectCost(p0, p0.settings), {}));
    const noNames = sheetNames(await X.unzip(await noPh.blob.arrayBuffer()));
    eq(`phase sheets (${tplName.includes("고정") ? "fixed" : "changing"} rates): one per phase, phase cost = program, remainder next to this phase, this phase highlighted, none without phases`,
      [sheetNames(phZ).filter(n => n.startsWith("선투자")), sameCost, phF.unknown, phF.check.failed.length, X.xmlUnesc((/<f>([^<]*)<\/f>/.exec(cellOf(ph2, "H5")) || [])[1] || ""), cellOf(ph2, "I5").includes("<f>"), sOf(ph2, "G5") !== sOf(ph2, "F5"), noNames.some(n => n.startsWith("선투자")), noPh.unknown],
      [["선투자 1차", "선투자 2차", "선투자 3차"], [true, true, true], [], 0, "E5-SUM(F5:G5)", false, true, false, []]);
    // v1.13.0: 분할계약 구분이 '고객 분할계약' 이면 회차 시트 이름이 「분할계약 1차」 …
    const pc = Object.assign(PC.clone(phP), { contract_type: "contract" });
    const cNames = sheetNames(await X.unzip(await (await T.fill(fs.readFileSync(path.join(load.ROOT, "data", "templates", tplName)), T.values(pc, PC.Calc.calculateProjectCost(pc, pc.settings), {}))).blob.arrayBuffer()));
    eq(`phase sheets (${tplName.includes("고정") ? "fixed" : "changing"} rates): customer contract → 분할계약 n차`, [cNames.filter(n => /^(선투자|분할계약) /.test(n))], [["분할계약 1차", "분할계약 2차", "분할계약 3차"]]);
    // 단가변경 양식: 회차 기간 안에 단가가 바뀌면(샘플 1차 — 3월 1차 변경) 원가상세처럼 최초 · 1차 · 2차 변경 열, 아니면 단순 열 / 회차 단계별 MM 합 = 전기간 단계별 MM
    const ph1 = td(Object.keys(phZ).find(n => n.endsWith("/phase_1.xml"))), splitOf = xml => /<f>N\d+\+O\d+\+P\d+<\/f>/.test(xml);
    const stepSum = key => phC.phases.reduce((a, x, i) => a + (pv[`회차내부인력_${i + 1}`] || []).reduce((t, r) => t + PC.num(r[key]), 0), 0);
    const stepAll = key => (pv.내부인력 || []).reduce((t, r) => t + PC.num(r[key]), 0);
    eq(`phase sheets (${tplName.includes("고정") ? "fixed" : "changing"} rates): split rate columns only for a phase with a rate change, step MM add up to the full period`,
      [splitOf(ph1), splitOf(ph2), pv._phaseChanged, ["MM최초", "MM1차변경", "MM2차변경"].map(k => Math.abs(stepSum(k) - stepAll(k)) < 1e-6)],
      [!tplName.includes("고정"), false, [true, false, false], [true, true, true]]);
  }
  eq("5Tier: project type merge runs to the last external row; external rows keep a bottom border", [/<mergeCell ref="B5:B12"\/>/.test(s3), ["C10", "C11", "C12", "D12", "F12", "G12"].map(c => new RegExp(`<c r="${c}" s="(\\d+)"`).exec(s3)[1]).every((v, i, l) => v === l[0] || i > 2)], [true, true]);
  eq("template check: every check row matches the program (cost, ratios, margin, gap, subtotals, 5Tier)", [bf.check.items.length, bf.check.failed.map(x => x.name), bf.check.problems.length], [40, [], 0]);
  eq("template: formula cells carry the computed value (for viewers that do not recalc)", /<c r="D19"[^>]*><f>[^<]*<\/f><v>([\d.]+)<\/v>/.exec(s1)[1], String(PC.Calc.calculateProjectCost(fbig, fbig.settings).summary.total_cost));
  // 양식 수식이 틀리면 검증에서 잡힘 (내부 소계가 OT 줄을 빠뜨림)
  const tfiles = await X.unzip(tf), tname = Object.keys(tfiles).find(k => k.endsWith("/sheet2.xml"));
  tfiles[tname] = new TextEncoder().encode(new TextDecoder().decode(tfiles[tname]).replace("<f>SUM(Q5:Q6)</f>", "<f>SUM(Q5:Q5)</f>"));
  const wr = await T.fill(await (await X.zip(Object.keys(tfiles).map(n => ({ name: n, data: tfiles[n] })))).arrayBuffer(), T.values(fbig, PC.Calc.calculateProjectCost(fbig, fbig.settings), {}));
  eq("template check: a subtotal that misses the OT row is reported", wr.check.failed.map(x => x.name).slice(0, 2), ["사업개요 노무비", "사업개요 원가 합계"]);
  // 사용자 매뉴얼: 머리줄 링크 · 그림 파일이 모두 있는지
  const man = fs.readFileSync(path.join(load.ROOT, "manual", "index.html"), "utf8"), imgs = [...man.matchAll(/<img src="([^"]+)"/g)].map(m => m[1]);
  eq("manual: linked from the header, every picture exists", [/href="manual\/index.html"/.test(fs.readFileSync(path.join(load.ROOT, "index.html"), "utf8")), imgs.length > 20, imgs.filter(f => !fs.existsSync(path.join(load.ROOT, "manual", f)))], [true, true, []]);
  // 샘플 = 이 PC 의 마스터 목록 + 예시 금액 (숫자로 끝나는 등급은 같은 금액, 그 밖은 위가 높음), 결재자는 가짜
  const cm = M.masterOf(SETTINGS());
  Object.assign(cm, { internal_grades: [{ grade: "부장" }, { grade: "차장" }, { grade: "과장" }], external_grades: ["S", "A", "B"], proposal_levels: ["1등급", "2등급", "3등급"], proposal_roles: [{ role: "PMO" }, { role: "설계" }],
    areas: ["기획"], departments: ["DX본부", "SI본부"], approvers: ["실명1", "실명2", "", "", ""] });
  const sm = M.sampleProject(Object.assign(SETTINGS(), cm)), sc = PC.Calc.calculateProjectCost(sm, sm.settings), ss = sm.settings;
  eq("sample from the company master: names from the master lists, example rates (top = highest), fake approvers, departments split",
    [sm.internal_labor.map(r => r.grade).join(), ss.internal_grades.map(g => g.rate).join(), new Set(Object.values(ss.proposal_roles[0].rates)).size, sm.external_labor[0].grade,
      sm.estimate.labor.every(l => ss.proposal_roles.some(r => r.role === l.role && r.rates[l.level] > 0)), sc.estimate.labor_total > 0, sc.summary.breakdown.external_labor > 0,
      ss.approvers.includes("실명1"), sm.internal_labor.map(r => r.dept).join(), sm.dept_revenue["DX본부"], sm.internal_labor[0].area],
    ["부장,과장,과장,과장", "9000000,8000000,7000000", 3, "A", true, true, true, false, "DX본부,DX본부,SI본부,SI본부", 700000000, "기획"]);
  // 사업검토서 _단가변경: 최초 · 변경 단가와 MM, 통합 MM(수식), 근무지는 G, 재료비 · 경비 금액은 투입원가와 같은 S 열
  const cv = SAMPLE();
  cv.materials = [{ category: "HW", content: "서버", amount: 5000000 }];
  const cvf = await T.fill(fs.readFileSync(path.join(load.ROOT, "data", "templates", "Offline사업검토서_단가변경.xlsx")), T.values(cv, PC.Calc.calculateProjectCost(cv, cv.settings), {}));
  const cvb = await X.read(Buffer.from(await cvf.blob.arrayBuffer())), cd = cvb.sheet("원가상세").rows;
  eq("단가변경 template: name, MM at first / change 1 / change 2 rate, total MM, three rates with months, site in G, corrected cost in X, all checks pass",
    [cellAt(cd, 5, 8), cellAt(cd, 5, 14), cellAt(cd, 5, 15), cellAt(cd, 5, 16), cellAt(cd, 5, 17), cellAt(cd, 5, 18), cellAt(cd, 5, 19), cellAt(cd, 5, 20), cellAt(cd, 5, 21), cellAt(cd, 5, 22), cellAt(cd, 5, 7), cellAt(cd, 5, 25), cvf.check.failed.length, cvf.check.items.length],
    ["김철수", 2, 2, 2, 6, 8500000, 8800000, "26.03", 9000000, "26.05", "본사", 52600000, 0, 40]);
  eq("rate change: none when the rate stays (first rate, all MM at it)", (() => { const r = PC.Calc.rateChange({ calc: { a: { mm: 1, rate: 5 }, b: { mm: 2, rate: 5 } } }, ["a", "b"]); return [r.first, r.changed, r.mmFirst, r.mmChanged]; })(), [5, null, 3, 0]);
  // 통합용 시트: 원가 월별 합 = 총 원가, 인력 월별 MM 합 = 내부 + 외주 MM, 기준정보 · 부서 손익, 다시 읽어도 State_Master 그대로
  {
    const ip = SAMPLE();
    ip.ot_cost = 1200000; ip.materials = [{ category: "HW", content: "서버", amount: 5000000 }];
    ip.settings.departments = ["DX본부", "SI본부"];
    const ic = PC.Calc.calculateProjectCost(ip, ip.settings);
    const wb = await X.read(Buffer.from(await (await X.build(PC.Workbook.projectSheets(ip, ic, []))).arrayBuffer()));
    const body = n => wb.sheet(n).rows.slice(1);
    const meta = Object.fromEntries(body("00_Export_Meta").map(r => [r[0], r[1]]));
    const costSum = PC.pyRound(body("14_Cost_Monthly").reduce((a, r) => a + PC.num(r[6]), 0), 2);
    const mmSum = PC.pyRound(body("13_Staff_Monthly").reduce((a, r) => a + PC.num(r[16]), 0), 2);
    const allMm = PC.pyRound(ic.details.internal_labor.concat(ic.details.external_labor).reduce((a, r) => a + PC.num(r.total_mm), 0), 2);
    const sumHead = wb.sheet("11_Summary").rows[0], sumRow = wb.sheet("11_Summary").rows[1];
    const ref = body("12_Ref_Master"), pnl = body("15_Dept_PnL");
    eq("integration sheets: meta, cost by month = total cost, staff MM = all MM, every row has the project ID, master snapshot, dept P&L = total, State_Master intact",
      [meta.format, meta.schema_version, meta.project_id, costSum, mmSum, sumRow[sumHead.indexOf("총원가")],
        ["11_Summary", "12_Ref_Master", "13_Staff_Monthly", "14_Cost_Monthly", "15_Dept_PnL"].every(n => body(n).every(r => r[0] === ip.project_id)),
        ref.filter(r => r[2] === "외주업체단가").length, ref.filter(r => r[2] === "내부직급").map(r => r[3]).join(), ref.some(r => r[2] === "경비계정" && r[3] === "출장비"),
        PC.pyRound(pnl.reduce((a, r) => a + PC.num(r[8]), 0), 2), PC.Workbook.readStateJson(wb).project_id, wb.sheets[wb.sheets.length - 1].name === "State_Master"],
      ["PMHubCost.Project", "1.6", ip.project_id, ic.summary.total_cost, allMm, ic.summary.total_cost, true,
        ip.settings.vendor_rates.length, ip.settings.internal_grades.map(g => g.grade).join(), true, ic.summary.total_cost, ip.project_id, true]);
  }
  // 인력ID: 없으면 채우고, 겹치면(복제) 새 번호, 있던 번호는 그대로 — 통합 시트의 인력 · 인건비 줄에 같은 ID
  {
    const sp = { internal_labor: [{ staff_id: "I-004" }, {}, { staff_id: "I-004" }, { staff_id: "X" }], external_labor: [{}, {}] };
    eq("staff IDs: kept, filled, duplicates renumbered, per kind", [M.ensureStaffIds(sp), sp.internal_labor.map(r => r.staff_id), sp.external_labor.map(r => r.staff_id), M.ensureStaffIds(sp)],
      [true, ["I-004", "I-005", "I-006", "I-007"], ["E-001", "E-002"], false]);
    const ip = SAMPLE();
    ip.internal_labor.push(JSON.parse(JSON.stringify(ip.internal_labor[1])));   // 같은 사람 두 줄 (복제)
    const np = M.normalize(JSON.parse(JSON.stringify(ip)));
    const ic = PC.Calc.calculateProjectCost(np, np.settings);
    const wb = await X.read(Buffer.from(await (await X.build(PC.Workbook.projectSheets(np, ic, []))).arrayBuffer()));
    const staff = wb.sheet("13_Staff_Monthly").rows.slice(1), cost = wb.sheet("14_Cost_Monthly").rows.slice(1);
    eq("staff IDs on open and in the integration sheets (same name, two rows → two IDs; labor cost rows carry the ID)",
      [np.internal_labor.map(r => r.staff_id).join(), [...new Set(staff.filter(r => r[5] === np.internal_labor[1].name).map(r => r[1]))].join(),
        cost.filter(r => /인건비/.test(r[2])).every(r => /^[IE]-\d{3}$/.test(r[4])), cost.filter(r => !/인건비/.test(r[2])).every(r => r[4] === "")],
      ["I-001,I-002,I-003", "I-002,I-003", true, true]);
  }
  // 사번/ID: 문자열, 비면 임시 ID(프로젝트ID-I01, 같은 이름은 같은 값, 이름 미정은 따로), 사람이 넣은 값은 그대로, 프로젝트 ID 를 바꾸면 임시 ID 만 따라감
  {
    const p = { project_id: "PRJ-A", internal_labor: [{ name: "이민지" }, { name: "이민지" }, { name: "김철수", emp_id: 1234 }, { name: "김철수", emp_id: "001234" }, { name: "신규인력" }, { name: "신규인력" }],
      external_labor: [{ name: "김민수", vendor: "A" }, { name: "김민수", vendor: "B" }, { name: "박", emp_id: "KOSA-E07" }] };
    M.ensureStaffIds(p);
    const emp = () => p.internal_labor.map(r => r.emp_id).concat(p.external_labor.map(r => r.emp_id));
    const first = emp();
    p.project_id = "PRJ-B"; M.renameTempEmp(p, "PRJ-A");
    eq("emp IDs: strings kept (leading zero), temp IDs per name (placeholders apart, vendor matters), real IDs untouched, temp follows project ID rename, same ID with two names flagged",
      [first, emp(), M.isTempEmp(p, "PRJ-B-I01"), M.isTempEmp(p, "PRJ-A-I01"), M.empNameConflicts(p), M.ensureStaffIds(p)],
      [["PRJ-A-I01", "PRJ-A-I01", "1234", "001234", "PRJ-A-I02", "PRJ-A-I03", "PRJ-A-E01", "PRJ-A-E02", "KOSA-E07"],
        ["PRJ-B-I01", "PRJ-B-I01", "1234", "001234", "PRJ-B-I02", "PRJ-B-I03", "PRJ-B-E01", "PRJ-B-E02", "KOSA-E07"], true, false, [], false]);
    eq("temp ID check ignores surrounding spaces; placeholder names", [M.isTempEmp(p, " PRJ-B-I01 "), M.isPlaceholderName(""), M.isPlaceholderName(" 신규인력 "), M.isPlaceholderName("TBD-2"), M.isPlaceholderName("이민지")], [true, true, true, true, false]);
    p.internal_labor[0].emp_id = "  PRJ-B-I01 "; M.ensureStaffIds(p);
    eq("emp ID spaces trimmed on ensure", p.internal_labor[0].emp_id, "PRJ-B-I01");
    p.external_labor[2].emp_id = "1234";
    eq("emp ID shared by different names is flagged", M.empNameConflicts(p), [["1234", ["김철수", "박"]]]);
    // 이 달부터 나누기
    const sp = SAMPLE(); M.ensureStaffIds(sp);
    const before = sp.internal_labor[0];
    const cp = M.splitRow(sp, "internal_labor", 0, "2026-04", { grade: "책임", base_rate: 7200000 });
    eq("split from a month: MM moved to a new row with a new staff ID, same emp ID, new grade; totals split",
      [sp.internal_labor.length, Object.keys(before.mm).join(), Object.keys(cp.mm).join(), before.target_mm, cp.target_mm, cp.staff_id !== before.staff_id, cp.emp_id === before.emp_id, cp.grade, cp.base_rate, sp.internal_labor[1] === cp],
      [3, "2026-01,2026-02,2026-03", "2026-04,2026-05,2026-06", 3, 3, true, true, "책임", 7200000, true]);
    const ic = PC.Calc.calculateProjectCost(sp, sp.settings);
    const wb = await X.read(Buffer.from(await (await X.build(PC.Workbook.projectSheets(sp, ic, []))).arrayBuffer()));
    const h13 = wb.sheet("13_Staff_Monthly").rows[0], h03 = wb.sheet("03_Internal_Labor").rows[0], h04 = wb.sheet("04_External_Labor").rows[0];
    const r13 = wb.sheet("13_Staff_Monthly").rows.slice(1).filter(r => r[1] === cp.staff_id);
    eq("sheets: 13 has 사번/ID as the 3rd of 21 columns (text), 03 · 04 add it after 합계금액, meta explains temp IDs",
      [h13.length, h13[2], typeof r13[0][2], r13[0][2] === cp.emp_id, h03.slice(-2).join(), h04.slice(-2).join(), wb.sheet("00_Export_Meta").rows.some(r => r[0] === "emp_id_rule")],
      [22, "사번/ID", "string", true, "합계금액,사번", "합계금액,사번/ID", true]);
  // 인비례대상 (형식 1.6): 13_Staff_Monthly 맨 끝 열 Y/N — 내부는 체크한 사람, 외주는 끄지 않은 사람. 부서별 손익의 외주 인비례도 대상만
  {
    const op = SAMPLE();
    op.external_labor.push(Object.assign(JSON.parse(JSON.stringify(op.external_labor[0])), { staff_id: "", name: "외주개발2" }));   // 외주 두 명: 하나는 인비례에서 뺌
    M.ensureStaffIds(op);
    op.internal_labor.forEach((r, i) => { r.overhead_eligible = i === 0; });
    op.external_labor.forEach((r, i) => { r.overhead_eligible = i === 1 ? false : undefined; });
    const oc = PC.Calc.calculateProjectCost(op, op.settings);
    const owb = await X.read(Buffer.from(await (await X.build(PC.Workbook.projectSheets(op, oc, []))).arrayBuffer()));
    const sh = owb.sheet("13_Staff_Monthly").rows, h = sh[0], col = h.indexOf("인비례대상"), byId = {};
    sh.slice(1).forEach(r => { byId[r[1]] = r[col]; });
    eq("integration 1.6: last column 인비례대상 = Y/N per staff row (internal: checked, external: not turned off)",
      [col === h.length - 1, op.internal_labor.map(r => byId[r.staff_id]), op.external_labor.map(r => byId[r.staff_id])],
      [true, op.internal_labor.map((_, i) => (i === 0 ? "Y" : "N")), op.external_labor.map((_, i) => (i === 1 ? "N" : "Y"))]);
    op.settings.expense_accounts.filter(a => a.category === "mm_external").forEach(a => { a.unit_amount = 100000; });
    op.settings.departments = ["SI", "AI"];
    op.internal_labor.forEach(r => { r.dept = "SI"; });
    op.external_labor.forEach((r, i) => { r.dept = i === 1 ? "AI" : "SI"; });
    const oc2 = PC.Calc.calculateProjectCost(op, op.settings), od = PC.Calc.deptSummary(op, oc2), ob = oc2.summary.breakdown;
    const ai = od.rows.find(g => g.dept === "AI") || {};
    eq("dept P&L: an external person not in MM overhead gets no external overhead share (total still = project overhead)",
      [ob.external_overhead > 0, PC.num(ai.overhead), od.total.overhead], [true, 0, PC.pyRound(ob.internal_overhead + ob.external_overhead, 2)]);
  }
  }
  // 기준정보 이름: 마스터 반영은 프로젝트 것 그대로(없으면 마스터 것), 다르면 알림 · 프로젝트 쪽이 오래됐는지
  {
    const a = SETTINGS(), b = M.masterOf(SETTINGS());
    a.master_version = { name: "2024 전사 기준정보", date: "2024-01-02" }; b.master_version = { name: "2026 전사 기준정보", date: "2026-01-02" };
    const blank = SETTINGS();
    eq("master version: merge keeps the project's, fills when blank; gap shown and older detected",
      [M.mergeMaster(a, b).master_version.name, M.mergeMaster(blank, b).master_version.name, M.masterGap(a, b), M.masterGap(b, a).older, M.masterGap(a, a), M.masterGap(blank, b)],
      ["2024 전사 기준정보", "2026 전사 기준정보", { project: "2024 전사 기준정보 (2024-01-02)", master: "2026 전사 기준정보 (2026-01-02)", older: true }, false, null, null]);
  }

  // ================= v1.3.x 기능: 시뮬레이션 · 목표 역산 · 외화 · 분배 방식 · 피벗 · 단가 스냅샷 =================
  {
    const C = PC.Calc, base = SAMPLE(), bc = C.calculateProjectCost(base, FIX.settings);
    const emptySim = () => ({ mm_mode: "tail", revenue_delta_pct: 0, revenue_delta_won: 0, internal_mm_pct: 0, internal_rate_pct: 0, external_mm_pct: 0, external_rate_pct: 0, expense_pct: 0, expense_delta_won: 0, vendor_grade_deltas: {}, staff_overrides: {}, expense_overrides: {}, virtual_internal: [], virtual_external: [], virtual_expenses: [], studio: { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} } });
    const sim = over => C.simulateProject(base, Object.assign(emptySim(), over), FIX.settings).simCalc.summary;
    const s0 = C.simulateProject(base, emptySim(), FIX.settings);
    eq("simulation: no change gives the same totals and a zero delta; revenue +10M and internal rate +10% move only their part",
      [s0.simCalc.summary.total_cost === bc.summary.total_cost, s0.delta.total_cost, s0.delta.revenue, sim({ revenue_delta_won: 10000000 }).revenue, sim({ revenue_delta_won: 10000000 }).total_cost === bc.summary.total_cost, sim({ internal_rate_pct: 10 }).breakdown.internal_labor, sim({ internal_rate_pct: 10 }).breakdown.external_labor],
      [true, 0, 0, 250000000, true, 88220000, bc.summary.breakdown.external_labor]);
    // 목표 역산: 결과 시나리오를 다시 시뮬레이션하면 목표에 닿음 (닿지 못하면 경고 표시)
    const seek = (goal, target) => { const g = C.solveSimGoalSeek(base, bc, goal, target, FIX.settings, null); return { g, s: C.simulateProject(base, g.sim, FIX.settings).simCalc.summary }; };
    const m55 = seek("margin", 55), rv = seek("rev"), ra = seek("ratio"), vd = seek("vendor"), fr = seek("free");
    eq("goal seek: margin 55% / revenue +10% / internal ratio +10%p are reached when re-simulated; vendor cut beyond the registered rates warns; free leaves the scenario empty",
      [m55.g.seekBanner.cls, m55.s.margin_rate >= 55, rv.s.revenue, ra.s.internal_ratio.actual >= 82, vd.g.seekBanner.cls, fr.g.tab, JSON.stringify(fr.g.sim.studio.ai_cuts)],
      ["ok", true, 264000000, true, "warn", null, "{}"]);
  }
  {
    // 외화: 경비 USD 1,000 → 기본 환율(1,400) 또는 줄마다 정한 환율, 꺼 두면 환산 안 함
    const C = PC.Calc, p = SAMPLE();
    p.general_expenses = [{ name: "해외 SW", dist_mode: "equal_total", total_input: 1000, currency: "USD" }, { name: "해외 출장", dist_mode: "equal_total", total_input: 1000, currency: "USD", fx_rate: 1300 }];
    const off = C.calculateProjectCost(p, FIX.settings);
    p.fx_enabled = true; p.base_currency = "KRW";
    const on = C.calculateProjectCost(p, FIX.settings), ge = on.details.general_expenses;
    p.fx_rates = { USD: 1500 };
    const on2 = C.calculateProjectCost(p, FIX.settings);
    eq("FX: off = no conversion; on = default rate 1,400 or the row's own rate; project rate table overrides the default; summary lists the currency",
      [off.details.general_expenses[0].total_cost, ge[0].total_cost, ge[0].orig_total_cost, ge[1].total_cost, on2.details.general_expenses[0].total_cost, C.fxRateBetween(p, "USD", "KRW"), C.fxSummary(p, on2).used_currencies.includes("USD")],
      [1000, 1400000, 1000, 1300000, 1500000, 1500, true]);
  }
  {
    // 분배 방식 6가지: 합계는 넣은 금액 그대로, 원화 달별 값은 원 단위(남는 원 미만은 마지막 달)
    const C = PC.Calc, p = SAMPLE(), months = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
    p.general_expenses = [
      { name: "a", dist_mode: "equal_total", total_input: 1000000 },
      { name: "b", dist_mode: "equal_active", total_input: 1000000 },
      { name: "c", dist_mode: "mm_prop", total_input: 1000000 },
      { name: "d", dist_mode: "fill_all", unit_input: 123456 },
      { name: "e", dist_mode: "manual", monthly: { "2026-02": 500, "2026-05": 700 } },
      { name: "f", dist_mode: "pct_revenue", rate_input: 1 },
      { name: "g", dist_mode: "pct_cost", rate_input: 1 }
    ];
    const ge = C.calculateProjectCost(p, FIX.settings).details.general_expenses;
    const whole = r => months.slice(0, -1).every(m => Number.isInteger(r.calc_monthly[m]));
    eq("expense split modes: totals kept (equal · active months · MM share · every month · manual · % of revenue · % of direct cost); months in whole won",
      [ge[0].total_cost, ge[0].calc_monthly["2026-01"], ge[0].calc_monthly["2026-06"], ge[1].total_cost, ge[2].total_cost, ge[3].total_cost, ge[4].total_cost, ge[4].calc_monthly["2026-01"], ge[5].total_cost, ge[5].auto_total, ge[6].total_cost === ge[6].auto_total, ge.every(whole)],
      [1000000, 166666, 166670, 1000000, 1000000, 740736, 1200, 0, 2400000, 2400000, true, true]);
    // 인비례(MM 당 금액) 경비: 달별은 원 단위로 넘기고 합계는 MM × 단가 합 그대로
    const q = SAMPLE();
    const acc = (q.settings.expense_accounts || []).find(a => a.category === "mm_internal");
    if (acc) acc.unit_amount = 123457.7;
    const ov = C.calculateProjectCost(q, FIX.settings).details.mm_overheads.find(o => o.category === "mm_internal");
    const raw = Object.values(ov.mm_monthly).reduce((s, v) => s + v * 123457.7, 0);
    eq("MM-based overhead: months in whole won, total = Σ MM × unit amount", [!!acc, months.slice(0, -1).every(m => Number.isInteger(ov.calc_monthly[m])), Math.abs(ov.total_cost - raw) < 0.01], [true, true, true]);
  }
  {
    // 투입현황 피벗: 합계 = 전체 MM, 행 순서는 기준정보 순서(영역을 바꾸면 따라감), 기간은 시간 순
    const C = PC.Calc, p = SAMPLE();
    let c = C.calculateProjectCost(p, FIX.settings);
    const pv = C.olapPivot(p, c, { r1: "area", c1: "q", metric: "mm" });
    p.settings.areas = p.settings.areas.slice().reverse();
    c = C.calculateProjectCost(p, FIX.settings);
    const pv2 = C.olapPivot(p, c, { r1: "area", c1: "month", metric: "people" });
    const bad = C.olapPivot(p, c, { r1: "q", c1: "month" });
    eq("OLAP pivot: grand total = total MM; rows follow the settings order; months in time order; people count; time on both axes is refused",
      [pv.grandTotal, pv.rowTree.map(r => r.k1).join(), pv2.rowTree.map(r => r.k1).join(), pv2.colSpecs.map(x => x.key).join(), pv2.grandTotal, bad.valid, bad.error.code],
      [c.summary.internal_ratio.total_mm, "PMO,분석 · 설계,개발", "개발,분석 · 설계,PMO", "26.01,26.02,26.03,26.04,26.05,26.06", 3, false, "both_time"]);
  }
  {
    // 단가 스냅샷: 인력 줄은 만들 때의 단가를 들고 있어 기준정보를 바꿔도 그대로 → 불러오기(sync)로 맞춤
    const C = PC.Calc, M = PC.Model, p = SAMPLE();
    M.ensureRateSnapshots(p);   // 화면이 프로젝트를 열 때 하는 일
    const rate = () => C.calculateProjectCost(p, FIX.settings).details.internal_labor[0].calc["2026-01"].rate;
    const r0 = rate();
    p.settings.internal_grades[0].rate = 9999000;
    const r1 = rate(), diffs = M.countRateSyncDiffs(p, false);
    M.syncRateSnapshots(p, false, false);
    eq("rate snapshot: staff keep their rate when the settings change; counted as a difference; sync applies the new rate",
      [r0, r1, diffs.diffCnt, rate()], [8500000, 8500000, 1, 9999000]);
  }
  {
    // 인비례: 늘 인비례 인력 MM × 기준금액 — MM 을 바꾸면 바로 따라감, 예전 수기 · 계획값은 지우고 열 때 알림
    const C = PC.Calc, M = PC.Model, p = SAMPLE();
    const ohTot = c => c.details.mm_overheads.reduce((t, o) => t + o.total_cost, 0);
    const acc = (p.settings.expense_accounts || []).find(a => a.category === "mm_internal");
    const r = p.internal_labor.find(x => x.overhead_eligible !== false);
    const t0 = ohTot(C.calculateProjectCost(p, FIX.settings));
    r.mm["2026-03"] = PC.num(r.mm["2026-03"]) + 1;
    const t1 = ohTot(C.calculateProjectCost(p, FIX.settings));
    const raw = JSON.parse(JSON.stringify(p)); raw.mm_overhead_overrides = { [`mm_internal:${acc.account}`]: { "2026-03": 1 } };
    const n = M.normalize(JSON.parse(JSON.stringify(raw)), FIX.settings), note = M.legacyNote(raw, C.calculateProjectCost(n, FIX.settings));
    eq("MM overhead follows MM (eligible people × unit amount); old manual amounts are dropped with a note on open",
      [Math.round(t1 - t0), "mm_overhead_overrides" in n, /인비례 경비는 이제 늘/.test(note)], [Math.round(PC.num(acc.unit_amount)), false, true]);
  }
  {
    // 분할계약 경계 달: 3월을 1회차 0.3 · 2회차 0.7 로 나누면 회차 원가 합 = 전체, MM · 부서 · 피벗도 같은 몫
    const C = PC.Calc, p = SAMPLE();
    p.phases = [{ title: "1차", start_ym: "2026-01", end_ym: "2026-03", end_share: 0.3, revenue: 0, override_cost: "" },
      { title: "2차", start_ym: "2026-03", end_ym: "2026-06", revenue: 0, override_cost: "" }];
    const c = C.calculateProjectCost(p, FIX.settings), ph = c.phases;
    const pm = C.phaseMatrix(p, c), pd = C.phaseDeptSummary(p, c);
    const pv = C.olapPivot(p, c, { r1: "area", c1: "phase", metric: "mm" });
    const m3 = c.details.internal_labor.concat(c.details.external_labor).reduce((t, r) => t + PC.num((r.calc["2026-03"] || {}).mm), 0);
    const ck = C.phaseCheck(p), q = JSON.parse(JSON.stringify(p)); q.phases[0].end_share = "";
    eq("phase boundary share: phase costs add up to the total; MM, departments and pivot use the same share; checks",
      [PC.pyRound(ph[0].cost + ph[1].cost, 2) === c.summary.total_cost,
        Math.abs(pm.phases[0].total_mm + pm.phases[1].total_mm - c.summary.internal_ratio.total_mm) < 0.011,
        Math.abs(pd[0].total.cost + pd[1].total.cost - C.deptSummary(p, c).total.cost) <= 2,
        Math.abs(pv.grandTotal - c.summary.internal_ratio.total_mm) < 0.011,
        Math.abs(pm.phases[1].total_mm - pm.phases[0].total_mm - (C.phaseMatrix(q, C.calculateProjectCost(q, FIX.settings)).phases[1].total_mm - C.phaseMatrix(q, C.calculateProjectCost(q, FIX.settings)).phases[0].total_mm) - 0.4 * m3) < 0.02,
        ck.overlap.length + ck.noShare.length + ck.multi.length, C.phaseCheck(q).noShare.join(), C.defaultEndShare("2026-03-10"), C.defaultEndShare("2026-03-31")],
      [true, true, true, true, true, 0, "2026-03", 0.32, ""]);
  }
  {
    // 회차별 금액 경비: 회차마다 넣은 금액을 그 회차 달에 똑같이, 경계 달은 두 회차 몫을 더함, 합계 = 회차 금액 합
    const C = PC.Calc, p = SAMPLE();
    p.phases = [{ title: "1차", start_ym: "2026-01", end_ym: "2026-03", end_share: 0.5, revenue: 0, override_cost: "" },
      { title: "2차", start_ym: "2026-03", end_ym: "2026-06", revenue: 0, override_cost: "" }];
    p.settings.departments = ["A", "B"];
    p.general_expenses.push({ name: "회차경비", dist_mode: "by_phase", phase_amounts: [3000000, 1000001], dept: "A", total_input: 0, unit_input: 0, rate_input: 0, monthly: {} });
    const c = C.calculateProjectCost(p, FIX.settings), e = c.details.general_expenses[c.details.general_expenses.length - 1];
    const q = JSON.parse(JSON.stringify(p)); q.general_expenses.pop();
    const cq = C.calculateProjectCost(q, FIX.settings), pm = C.phaseMatrix(p, c), pd = C.phaseDeptSummary(p, c), pdq = C.phaseDeptSummary(q, cq);
    eq("expense by phase: spread over each phase's months; the boundary month holds both parts; each phase gets exactly its amount",
      [e.calc_monthly["2026-01"], e.calc_monthly["2026-03"], e.calc_monthly["2026-06"], e.total_cost,
        c.phases[0].cost - cq.phases[0].cost, c.phases[1].cost - cq.phases[1].cost, pm.phases[0].comp.expense.items["회차경비"], pm.phases[1].comp.expense.items["회차경비"],
        PC.pyRound(pd[0].total.cost - pdq[0].total.cost, 0), PC.pyRound(pd[1].total.cost - pdq[1].total.cost, 0)],
      [1000000, 1000000 + 250000, 250001, 4000001, 3000000, 1000001, 3000000, 1000001, 3000000, 1000001]);
  }
  {
    // 마지막 회차가 프로젝트 끝 달보다 앞선 달 중간에 끝남: 그 달 나머지는 미배정(잔액), 몫이 없으면 그 달 전부
    const C = PC.Calc, p = SAMPLE();
    const mmOf = q => { const c = C.calculateProjectCost(q, FIX.settings); return C.phaseMatrix(q, c).phases[0].total_mm; };
    p.phases = [{ title: "1차", start_ym: "2026-01", end_ym: "2026-03", end_share: 0.25, revenue: 0, override_cost: "" }];
    const c = C.calculateProjectCost(p, FIX.settings);
    const m3 = c.details.internal_labor.concat(c.details.external_labor).reduce((t, r) => t + PC.num((r.calc["2026-03"] || {}).mm), 0);
    const full = JSON.parse(JSON.stringify(p)); full.phases[0].end_share = "";
    const upTo2 = JSON.parse(JSON.stringify(full)); upTo2.phases[0].end_ym = "2026-02";
    const atEnd = JSON.parse(JSON.stringify(p)); atEnd.phases[0].end_ym = "2026-06";
    const cEnd = C.calculateProjectCost(atEnd, FIX.settings);
    eq("last phase ending mid-month: share of the month counts, the rest is unassigned; no split in the project's last month",
      [Math.abs(mmOf(p) - mmOf(upTo2) - 0.25 * m3) < 0.02, Math.abs(mmOf(full) - mmOf(upTo2) - m3) < 0.02, !!C.phaseSplit ? 1 : 1,
        C.phaseCheck(p).overlap.length + C.phaseCheck(p).noShare.length, PC.pyRound(cEnd.phases[0].cost, 0) === PC.pyRound(cEnd.summary.total_cost, 0)],
      [true, true, 1, 0, true]);
  }
  {
    // 일자 입력: 마지막 회차가 프로젝트 끝 달 안에서 먼저 끝남(6/4, 프로젝트 6/28) → 끝 달 몫, 기본값은 프로젝트가 있는 날까지(4/28)
    const C = PC.Calc, p = SAMPLE();
    p.date_mode = "date"; p.start_date = "2026-01-01"; p.end_date = "2026-06-28";
    p.phases = [{ title: "1차", start_ym: "2026-01", end_ym: "2026-06", start_date: "2026-01-01", end_date: "2026-06-04", end_share: 0.14, revenue: 0, override_cost: "" }];
    const c = C.calculateProjectCost(p, FIX.settings), all = C.phaseMatrix(p, c).phases[0].total_mm;
    const m6 = c.details.internal_labor.concat(c.details.external_labor).reduce((t, r) => t + PC.num((r.calc["2026-06"] || {}).mm), 0);
    const q = JSON.parse(JSON.stringify(p)); q.phases[0].end_date = "2026-06-28";
    eq("date mode: last contract ending before the project in the same month gets an end share; default counts project days; tail gap shown",
      [C.phaseTailOpen(p, p.phases[0]), C.phaseTailOpen(q, q.phases[0]), Math.abs(c.summary.internal_ratio.total_mm - all - 0.86 * m6) < 0.02, C.defaultEndShare("2026-06-04", "2026-06-28"), C.defaultEndShare("2026-06-28", "2026-06-28"), C.phaseCheck(p).tail.join()],
      [true, false, true, 0.14, "", "2026-06-05 ~ 2026-06-28"]);
  }
  {
    // 분배 방식을 바꿀 때 지금 합계를 새 방식의 입력값으로
    const C = PC.Calc, p = SAMPLE(), c = C.calculateProjectCost(p, FIX.settings);
    const i = p.general_expenses.findIndex((e, k) => PC.num(c.details.general_expenses[k].total_cost) > 0), tot = c.details.general_expenses[i].total_cost;
    const q = JSON.parse(JSON.stringify(p)), r = q.general_expenses[i];
    Object.assign(r, { monthly: {}, total_input: 0, unit_input: 0, rate_input: 0 }, C.carryDistInput(p, c, "general_expenses", i, "fill_all"), { dist_mode: "fill_all" });
    const after = C.calculateProjectCost(q, FIX.settings).details.general_expenses[i].total_cost;
    const r2 = JSON.parse(JSON.stringify(p)), e2 = r2.general_expenses[i];
    Object.assign(e2, { monthly: {}, total_input: 0, unit_input: 0, rate_input: 0 }, C.carryDistInput(p, c, "general_expenses", i, "pct_revenue"), { dist_mode: "pct_revenue" });
    const after2 = C.calculateProjectCost(r2, FIX.settings).details.general_expenses[i].total_cost;
    eq("dist mode change carries the current total into the new rule (fill_all, pct_revenue)",
      [Math.abs(after - tot) <= c.months.length, Math.abs(after2 - tot) <= Math.max(10, tot * 0.0001)], [true, true]);
  }
  {
    // 설정 가져오기: 더하기 · 덮어쓰기 · 바꾸기, 설정 엑셀 내보내기 → 읽기
    const S = PC.SettingsIO, M = PC.Model, p = SAMPLE(), src = JSON.parse(JSON.stringify(p.settings));
    src.areas = (src.areas || []).concat(["새영역"]); src.work_sites = ["본사"];
    const add = S.importSettings(p, src, { groups: S.GROUPS.map(g => g.id), mode: "add" }).settings;
    const rep = S.importSettings(p, src, { groups: S.GROUPS.map(g => g.id), mode: "replace" }).settings;
    const book = await PC.Xlsx.read(PC.Xlsx.build(S.sheets(src, { project_id: "T", project_name: "t", version: "x", saved_at: "" })));
    const back = S.fromWorkbook(await book);
    eq("settings import modes and settings workbook round trip",
      [add.areas.includes("새영역"), add.work_sites.length >= 1, JSON.stringify(rep.areas) === JSON.stringify(src.areas), JSON.stringify(rep.work_sites), S.isSettingsBook(await book), JSON.stringify(back.settings.areas) === JSON.stringify(src.areas)],
      [true, true, true, '["본사","고객사"]', true, true]);   // 바꾸기여도 인력이 쓰는 근무지는 남음
  }
  {
    // 목록에 없는 값: 찾기 · 비우기 · 기준정보에 더하기 (직급 · 업체는 비우기만)
    const M = PC.Model, p = SAMPLE();
    p.internal_labor[0].area = "없는영역"; p.internal_labor[0].grade = "없는직급";
    const refs = M.unknownRefs(p), q = JSON.parse(JSON.stringify(p));
    M.fixUnknownRefs(q, M.unknownRefs(q), "add");
    const b = JSON.parse(JSON.stringify(p)); M.fixUnknownRefs(b, M.unknownRefs(b), "blank");
    eq("unknown dropdown values: found; add puts names into settings and blanks graded lists; blank clears all",
      [refs.map(x => x.key).sort().join(), q.settings.areas.includes("없는영역"), q.internal_labor[0].area, q.internal_labor[0].grade, b.internal_labor[0].area, M.unknownRefs(q).length],
      ["area,grade", true, "없는영역", "", "", 0]);
  }
  {
    // 작업용 사업검토서: 만들기 → 읽기 → 바꿀 내용 (그대로면 0건), 칸을 고치면 그 내용만
    const W = PC.Working, M = PC.Model;
    const trip = async p => { M.ensureStaffIds(p); const c = PC.Calc.calculateProjectCost(p, p.settings); const sh = W.build(p, c, { stamp: "S1" }); return { c, sh, data: W.read(await PC.Xlsx.read(PC.Xlsx.build(sh))) }; };
    const p = SAMPLE(), t = await trip(p);
    const chk = t.sh.find(x => x.name === W.SH.check).rows.slice(1).filter(r => r.cells && r.cells[3] && typeof r.cells[3].v === "number").map(r => Math.abs(r.cells[3].v) < 1);
    const same = W.plan(p, t.data, { stamp: "S1", calc: t.c });
    const ds = PC.Model.sampleProject(PC.Model.defaultSettings()), td = await trip(ds);
    eq("working review: round trip has no changes, check sheet matches program, date-mode sample too",
      [same.changes.length, same.warnings.length, chk.length > 3 && chk.every(Boolean), W.plan(ds, td.data, { calc: td.c }).changes.length], [0, 0, true, 0]);
    // v1.13.1: 달별 금액과 회차 금액을 모두 고쳐도, 회차 칸 = 새 달별 금액의 회차 몫이면 달별 금액 그대로 (경고 없음). 다르면 예전처럼 회차 금액 + 경고
    {
      const pe = t.data.pexp.head, eh = t.data.exp.head, row0 = t.data.exp.rows.findIndex(r => t.data.pexp.rows.some(q => q[pe["경비ID"]] === r[eh["경비ID"]]));
      const eid = t.data.exp.rows[row0][eh["경비ID"]], pr = t.data.pexp.rows.findIndex(q => q[pe["경비ID"]] === eid);
      const both = (match) => {
        const dd = JSON.parse(JSON.stringify(t.data)), [m, ci] = dd.exp.months.find(([mm, cc]) => PC.num(dd.exp.rows[row0][cc]) > 0);
        dd.exp.rows[row0][ci] = PC.num(dd.exp.rows[row0][ci]) + 1000000;
        const monthly = {}; dd.exp.months.forEach(([mm, cc]) => { const v = PC.num(dd.exp.rows[row0][cc]); if (v) monthly[mm] = v; });
        const amts = PC.Calc.phaseAmountsOf(p, monthly);
        amts.forEach((v, j) => { if (pe[`${j + 1}회차`] !== undefined) dd.pexp.rows[pr][pe[`${j + 1}회차`]] = match ? v : v + 12345; });
        const rr = W.plan(p, dd, { stamp: "S1", calc: t.c }), e = rr.next.general_expenses.concat(rr.next.custom_costs).find((x, k) => x.name === t.data.exp.rows[row0][eh["계정 · 항목"]]);
        return [e.dist_mode, rr.warnings.filter(w => w.includes("회차 금액을 씁니다")).length, e.dist_mode === "manual" ? PC.num(e.monthly[m]) === PC.num(dd.exp.rows[row0][ci]) : true];
      };
      eq("working review: months and phases both edited — phase cells = split of new months keeps months (no warning); different → by_phase + warning", [both(true), both(false)], [["manual", 0, true], ["by_phase", 1, true]]);
    }
    // v1.13.0: 분할계약 구분 (프로젝트 하나) — 사업개요 칸으로 오가고, 고치면 바뀐 내용 1건, 모르는 값은 경고
    {
      const dc = JSON.parse(JSON.stringify(t.data)); dc.info["분할계약 구분"] = "고객 분할계약";
      const rc = W.plan(p, dc, { stamp: "S1", calc: t.c });
      const db = JSON.parse(JSON.stringify(t.data)); db.info["분할계약 구분"] = "계약함";
      const rb = W.plan(p, db, { stamp: "S1", calc: t.c });
      eq("contract type: default advance (normalize, new project), round trip 선투자, change → 고객 분할계약, unknown value warns",
        [M.normalize({}).contract_type, M.normalize({ contract_type: "contract" }).contract_type, M.newProject(M.defaultSettings()).contract_type, t.data.info["분할계약 구분"], rc.next.contract_type, rc.changes.map(x => x.text), rb.next.contract_type || "advance", rb.warnings.length],
        ["advance", "contract", "advance", "선투자", "contract", ["분할계약 구분: 선투자 → 고객 분할계약"], "advance", 1]);
    }
    // 투입 통계 (사업개요 D~J): 인건비는 원가 (참고) 와 같고, 합계 = 내부 + 외주
    const info = t.sh.find(x => x.name === W.SH.info).rows, at = (r, ci) => info[r - 1].cells[ci].v;
    const byLabel = l => info.find(r => r.cells[0] && r.cells[0].v === l).cells[1].v;
    eq("working review stats: labor cost matches cost block, totals add up, overhead MM within total",
      [Math.round(at(5, 9)), Math.round(at(6, 9)), Math.round(at(7, 5) * 100), at(7, 7) <= at(7, 4) && at(7, 8) <= at(7, 5) + 1e-9, at(7, 4) > 0],
      [Math.round(byLabel("내부 인건비")), Math.round(byLabel("외주 인건비")), Math.round((at(5, 5) + at(6, 5)) * 100), true, true]);
    // 칸 꾸밈: 노랑 입력 칸은 채움 + 잠금 해제(보호한 시트에서 고칠 수 있게), 수식 칸은 회색 · 쉼표, 글꼴 맑은 고딕(한글 문자셋), 머리글 줄 높이
    const zf = await PC.Xlsx.unzip(await (await PC.Xlsx.build(t.sh)).arrayBuffer()), td8 = x => new TextDecoder().decode(x);
    const sty = td8(zf["xl/styles.xml"]), staffX = td8(zf["xl/worksheets/sheet3.xml"]);
    const xfs = [...sty.match(/<cellXfs[\s\S]*?<\/cellXfs>/)[0].matchAll(/<xf\b[^>]*?(\/>|>[\s\S]*?<\/xf>)/g)].map(m => m[0]);
    const fills = [...sty.match(/<fills[\s\S]*?<\/fills>/)[0].matchAll(/<fill>[\s\S]*?<\/fill>/g)].map(m => m[0]);
    const nameXf = xfs[Number(/<c r="C5" s="(\d+)"/.exec(staffX)[1])], costXf = xfs[Number(/<c r="P5" s="(\d+)"/.exec(staffX)[1])];
    eq("working review styles: yellow unlocked inputs, gray #,##0 formulas, Malgun Gothic with Korean charset, tall header row",
      [fills[Number(/fillId="(\d+)"/.exec(nameXf)[1])].includes("FFFFF4C2"), /locked="0"/.test(nameXf), /numFmtId="3"/.test(costXf), fills[Number(/fillId="(\d+)"/.exec(costXf)[1])].includes("FFE8EDF3"),
        /<name val="맑은 고딕"\/><family val="3"\/><charset val="129"\/>/.test(sty), /<row r="4" ht="32"/.test(staffX)],
      [true, true, true, true, true, true]);
    // 칸 고치기
    const d = JSON.parse(JSON.stringify(t.data)), h = d.staff.head, m0 = d.staff.months[0];
    d.staff.rows[0][m0[1]] = 9;
    d.staff.rows[1][h["기준단가"]] = 1234567;
    const gone = d.staff.rows.splice(2, 1)[0];
    const blank = d.staff.rows[0].map(() => ""); blank[h["성명"]] = "신규"; blank[m0[1]] = 1; d.staff.rows.push(blank);
    const ph = d.phase.head; d.phase.rows[0][ph["매출"]] = 1;
    const pe = d.pexp.head; d.pexp.rows[0][pe["1회차"]] = 777;
    d.meta.stamp = "S0";
    const r = W.plan(p, d, { stamp: "S1", calc: t.c });
    const areas = r.changes.map(x => `${x.area}:${x.kind}`).sort().join();
    const n = r.next, il = n.internal_labor.concat(n.external_labor);
    const e0 = n.general_expenses.concat(n.custom_costs).find(e => e.dist_mode === "by_phase");
    eq("working review: MM · rate · delete · add person, phase revenue, phase expense → by_phase, stamp warning",
      [areas, il.find(x => x.staff_id === t.data.staff.rows[0][h["인력ID"]]).mm[m0[0]], il.find(x => x.staff_id === t.data.staff.rows[1][h["인력ID"]]).rate_overridden,
        il.some(x => x.staff_id === gone[h["인력ID"]]), il.some(x => x.name === "신규" && x.staff_id), n.phases[0].revenue, e0 && e0.phase_amounts[0], r.warnings.length],
      ["경비:change,분할계약:change,인력:add,인력:change,인력:change,인력:remove", 9, true, false, true, 1, 777, 2]);   // 경고: 저장 시각 · 구분 빈칸

    // 인비례: 사람 Y → N, 계정 기준금액 → 프로그램 인비례도 같은 계산 (엑셀 수식 = 프로그램)
    const d2 = JSON.parse(JSON.stringify(t.data)), oh = d2.oh, ohIdx = d2.staff.rows.findIndex(r => r[h["인비례"]] === "Y" && r[h["구분"]] === "외주");
    d2.staff.rows[ohIdx][h["인비례"]] = "N"; oh.rows[0][oh.head["기준금액 (/MM)"]] = 500000;
    const r2 = W.plan(p, d2, { calc: t.c }), c2 = PC.Calc.calculateProjectCost(r2.next, r2.next.settings);
    const wid2 = t.data.staff.rows[ohIdx][h["인력ID"]], ext = r2.next.external_labor.find(x => x.staff_id === wid2);
    const t2 = await trip(r2.next), ohChk = t2.sh.find(x => x.name === W.SH.check).rows.find(rr => rr.cells && rr.cells[0] && rr.cells[0].v === "인비례 경비");
    eq("working review: overhead Y/N per person (external too) and the account unit amount; Excel overhead formula = program",
      [ext.overhead_eligible, r2.changes.filter(x => x.area === "인비례").length, c2.summary.breakdown.external_overhead < t.c.summary.breakdown.external_overhead, Math.abs(ohChk.cells[3].v) < 1], [false, 1, true, true]);
  }
  {
    // 보고용 사업검토서: 줄이 늘어도 시트 보기의 선택 칸(activeCell)이 선택 범위(sqref) 안 — 어긋나면 Excel 이 "복구" 창을 띄움
    const p = SAMPLE(), c = PC.Calc.calculateProjectCost(p, p.settings), bad = [];
    for (const name of Object.keys(PC.BUILTIN_TEMPLATES)) {
      const src = Uint8Array.from(Buffer.from(PC.BUILTIN_TEMPLATES[name], "base64"));
      const r = await PC.Template.fill(src, PC.Template.values(p, c, {}));
      const zf = await PC.Xlsx.unzip(await r.blob.arrayBuffer());
      Object.keys(zf).filter(n => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).forEach(n => {
        for (const m of new TextDecoder().decode(zf[n]).matchAll(/<selection\b[^>]*?activeCell="([^"]+)"[^>]*?sqref="([^"]+)"/g)) if (!m[2].split(" ").includes(m[1])) bad.push(`${name} ${n} ${m[1]}/${m[2]}`);
      });
    }
    eq("report template: selection activeCell stays inside sqref after rows grow (no Excel repair prompt)", bad, []);
  }
  {
    // 견적: PR · 구매 단계 할인율은 근무지 · 할인 항목마다 (비우면 근무지 견적 할인율, 없으면 공통 할인율) · 최초 견적은 할인 없음
    const st = PC.Model.defaultSettings();
    st.site_discount_rates = { "고객사": 5, "원격": 10 };
    const est = { labor: [{ role: "PMO", level: "L5", site: "본사", mm: 6 }, { role: "분석가", level: "L4", site: "고객사", mm: 10 }, { role: "개발자", level: "L3", site: "고객사", mm: 20 }, { role: "개발자", level: "L2", site: "원격", mm: 12 }],
      items: [{ item_name: "SW", qty: 1, unit_price: 10000000 }, { item_name: "출장", qty: 1, unit_price: 3000000, no_discount: true }], discount_rate: 3, discount2_rate: 5, round_unit: 100000,
      stage_rates: { pr: {}, purchase: { "본사": 0 } } };
    const e = PC.Calc.calculateEstimate(est, st);
    const g = k => e.stages[k].groups.map(x => `${x.key}:${x.rate}:${Math.round(x.amount)}`).join(",");
    eq("estimate: per-site stage rates (site default, common fallback, own override); initial has no discount",
      [e.stages.initial.supply_total, g("pr"), e.stages.pr.supply_total, g("purchase"), e.stages.purchase.supply_total],
      [487000000, "본사:3:81480000,고객사:5:285000000,원격:10:81000000,_items:3:9700000", 460100000, "본사:0:84000000,고객사:5:285000000,원격:10:81000000,_items:5:9500000", 462500000]);
    // 제안 단가표의 [사용 안 함] 칸: 등급 목록에서 빠지고, 설정 엑셀로 주고받아도 남음
    st.proposal_roles[0].off = ["L1", "L2"];
    const book = await PC.Xlsx.read(PC.Xlsx.build(PC.SettingsIO.sheets(st, { project_id: "T", project_name: "t", version: "x", saved_at: "" })));
    const back = PC.SettingsIO.fromWorkbook(book).settings;
    eq("proposal grid: unused role x level cells leave the level list and survive the settings workbook",
      [PC.Model.usableLevels(st, "PMO").join(), PC.Model.isLevelOff(st, "PMO", "L1"), PC.Model.isLevelOff(st, "분석가", "L1"), JSON.stringify(back.proposal_roles[0].off), back.proposal_roles[0].rates.L1, JSON.stringify(back.site_discount_rates)],
      ["L5,L4,L3", true, false, '["L2","L1"]', undefined, '{"고객사":5,"원격":10}']);
  }
  // v1.9.0: 견적을 매출에 적용한 뒤 견적이 바뀌면 표시 · 너무 큰 입력 숫자는 받지 않음
  {
    const p = PC.Model.sampleProject(PC.Model.defaultSettings()), st = PC.Model.defaultSettings();
    const r1 = PC.Calc.calculateProjectCost(p, st).estimate.revenue_differs;
    p.estimate.labor[0].mm = PC.num(p.estimate.labor[0].mm) + 1;
    const r2 = PC.Calc.calculateProjectCost(p, st).estimate.revenue_differs;
    p.estimate.applied_to_revenue = false;
    const r3 = PC.Calc.calculateProjectCost(p, st).estimate.revenue_differs;
    eq("estimate applied to revenue: same amount → no flag, estimate changed afterwards → revenue_differs, not applied → no flag", [r1, r2, r3], [false, true, false]);
    eq("input limits: money up to 1,000조, MM up to 100,000, text passes", [PC.inRange(1e15, "num"), PC.inRange(1e16, "num"), PC.inRange(1e5, "mm"), PC.inRange(100001, "mm"), PC.inRange(Infinity, "num"), PC.inRange("abc", "text")], [true, false, true, false, false, true]);
  }
  console.log(`\nUnit: ${pass} / ${pass + fail} passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
