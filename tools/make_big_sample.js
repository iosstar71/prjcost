// 국내 차세대(금융권 코어 교체급) 규모 속도 시험 자료 — 36개월 · 내부 120 · 외주 380 · 경비 105 · 견적 70줄
//  node tools/make_big_sample.js [출력 폴더]  → PRJ-2026-NG01.xlsx ([엑셀 열기]로 엶) + PRJ-2026-NG01.json
//  이름 · 금액은 임의 (고정 시드라 매번 같은 자료)
const load = require("./tests/load.js");
const PC = load(["calc", "model", "xlsx", "workbook"]);
const fs = require("fs");
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
const SUR = "김이박최정강조윤장임한오서신권황안송류홍".split(""), GIV = ["민준","서연","도윤","지우","하준","서윤","예준","지민","시우","수아","주원","하은","지호","윤서","준서","채원","현우","지아","건우","다은","우진","소율","선우","예린","연우","수빈","유준","지유","정우","가은"];
const names = new Set(); const nm = () => { let n; do n = pick(SUR) + pick(GIV); while (names.has(n) && names.size < 590); if (names.has(n)) n += names.size; names.add(n); return n; };
const p = PC.Model.sampleProject();
const months = []; for (let y = 2026; y <= 2028; y++) for (let m = 1; m <= 12; m++) months.push(`${y}-${String(m).padStart(2, "0")}`);
Object.assign(p, { project_id: "PRJ-2026-NG01", project_name: "OO은행 차세대 시스템 구축 (샘플)", client_name: "OO은행", description: "계정계 · 정보계 · 대외계 · 채널 전면 재구축, 36개월", start_date: "2026-01", end_date: "2028-12", contract_revenue: 145000000000 });
const st = p.settings;
st.areas = ["PMO", "계정계", "정보계", "대외계", "채널", "데이터이관", "테스트", "인프라"];
st.systems = ["PMO", "수신", "여신", "외환", "카드", "회계", "EDW", "대외연계", "인터넷뱅킹", "모바일", "영업점", "이관", "통합테스트", "인프라"];
st.departments = ["금융1사업부", "금융2사업부", "디지털사업부", "기술지원본부"];
st.work_sites = ["본사", "고객사", "원격"];
st.vendor_rates = [];
["한빛정보", "누리시스템", "다온솔루션", "새롬IT", "가람테크", "미르소프트"].forEach((v, i) => [["특급", 11000000], ["고급", 9000000], ["중급", 7300000], ["초급", 5600000]].forEach(([g, r]) => st.vendor_rates.push({ vendor: v, grade: g, rate: r - i * 200000 })));
st.proposal_roles = [["PMO", 16000000], ["업무분석가", 14000000], ["아키텍트", 15000000], ["개발자", 11000000], ["UI개발자", 10000000], ["DBA", 13000000], ["테스터", 8500000], ["이관전문가", 12000000]].map(([role, b]) => ({ role, rates: Object.fromEntries(st.proposal_levels.map((l, i) => [l, Math.round(b * (1 - i * 0.12) / 100000) * 100000])), off: [] }));
const areaSys = { PMO: ["PMO"], 계정계: ["수신", "여신", "외환", "카드", "회계"], 정보계: ["EDW"], 대외계: ["대외연계"], 채널: ["인터넷뱅킹", "모바일", "영업점"], 데이터이관: ["이관"], 테스트: ["통합테스트"], 인프라: ["인프라"] };
const areaRole = { PMO: "PMO", 계정계: "개발자", 정보계: "개발자", 대외계: "개발자", 채널: "UI개발자", 데이터이관: "이관전문가", 테스트: "테스터", 인프라: "아키텍트" };
// 영역별 투입 구간(월 번호 0~35)과 인원 (내부 / 외주)
const plan = [["PMO", 0, 35, 10, 6], ["계정계", 2, 31, 40, 140], ["정보계", 4, 31, 12, 50], ["대외계", 4, 31, 10, 40], ["채널", 6, 31, 18, 80], ["데이터이관", 12, 33, 8, 25], ["테스트", 20, 33, 10, 30], ["인프라", 0, 35, 12, 9]];
const deptOf = a => ({ PMO: "금융1사업부", 계정계: "금융1사업부", 정보계: "금융2사업부", 대외계: "금융2사업부", 채널: "디지털사업부", 데이터이관: "금융2사업부", 테스트: "디지털사업부", 인프라: "기술지원본부" })[a];
const mmOf = (s, e) => { const a = s + Math.floor(rnd() * 4), b = e - Math.floor(rnd() * 4), o = {}; for (let i = a; i <= b; i++) o[months[i]] = (i === a || i === b) && rnd() < 0.4 ? 0.5 : 1; return o; };
p.internal_labor = []; p.external_labor = [];
const IG = st.internal_grades.map(g => g.grade);
plan.forEach(([area, s, e, nIn, nEx]) => {
  for (let k = 0; k < nIn; k++) {
    const g = k === 0 ? IG[0] : IG[1 + Math.floor(rnd() * 7)];
    p.internal_labor.push({ name: nm(), role: k === 0 ? `${area} 리더` : areaRole[area], area, system: pick(areaSys[area]), dept: deptOf(area), prop_role: k === 0 && area !== "PMO" ? "아키텍트" : areaRole[area], prop_level: pick(st.proposal_levels.slice(0, 4)), site: pick(["고객사", "고객사", "본사"]), tech_grade: pick(["특급", "고급", "중급"]), grade: g, base_rate: st.internal_grades.find(x => x.grade === g).rate, overhead_eligible: true, target_mm: "", mm: mmOf(s, e) });
  }
  for (let k = 0; k < nEx; k++) {
    const vr = pick(st.vendor_rates);
    p.external_labor.push({ name: nm(), role: areaRole[area], area, system: pick(areaSys[area]), dept: deptOf(area), prop_role: areaRole[area], prop_level: pick(st.proposal_levels), site: pick(["고객사", "고객사", "원격"]), vendor: vr.vendor, grade: vr.grade, custom_rate: "", overhead_eligible: true, target_mm: "", mm: mmOf(s, e) });
  }
});
const ge = (name, mode, amt, extra) => Object.assign({ name, dist_mode: mode, total_input: mode === "fill_all" ? 0 : amt, unit_input: mode === "fill_all" ? amt : 0, monthly: {}, memo: "", dept: "" }, extra || {});
p.general_expenses = [];
for (let i = 0; i < 60; i++) p.general_expenses.push(ge(`${pick(["출장비", "회의·식대", "장비·SW임차", "교육비", "사무실 임차", "통신비", "소모품"])} ${i + 1}`, pick(["equal_total", "equal_active", "mm_prop", "fill_all"]), pick([3000000, 12000000, 40000000, 120000000]), { dept: rnd() < 0.5 ? pick(st.departments) : "" }));
p.custom_costs = [];
for (let i = 0; i < 25; i++) p.custom_costs.push(ge(`${pick(["사전심의·인증비", "예비비", "보안 점검", "품질 감리", "성능 테스트 도구"])} ${i + 1}`, pick(["equal_total", "equal_active"]), pick([20000000, 80000000, 300000000])));
p.materials = [];
for (let i = 0; i < 20; i++) p.materials.push({ category: pick(["SW 라이선스", "HW", "DB 라이선스", "보안 솔루션"]), content: `${pick(["DBMS", "WAS", "APM", "보안 모듈", "서버", "스토리지"])} ${i + 1}`, dist_mode: "equal_total", amount: pick([50000000, 200000000, 800000000]) });
const ph = [["1차 분석", 0, 5], ["2차 설계", 6, 11], ["3차 개발", 12, 23], ["4차 테스트", 24, 29], ["5차 이행·안정화", 30, 35]];
p.phases = ph.map(([title, a, b], i) => ({ title, start_ym: months[a], end_ym: months[b], revenue: [0.12, 0.15, 0.38, 0.2, 0.15][i] * 145000000000, override_cost: "", dept_revenue: {}, dept_common: {} }));
p.dept_revenue = {}; p.dept_common = {};
st.dept_revenue_basis = "cost";
p.estimate.labor = []; p.estimate.stage_rates = { pr: {}, purchase: {} };
p.versions = []; p.scenarios = [];
const n = PC.Model.normalize(p);
// 견적: 인력 계획에서 가져오기와 같게 (제안 직무 · 등급 · 근무지별 MM 합)
{ const r = PC.Calc.estimateFromPlan(PC.Calc.calculateProjectCost(n, n.settings)); n.estimate.labor = (Array.isArray(r) ? r : r.lines || r.labor || []).map(l => ({ role: l.role, level: l.level, site: l.site || "", mm: l.mm, unit_price: "", memo: "" })); }
const t0 = Date.now(); const c = PC.Calc.calculateProjectCost(n, n.settings); const tCalc = Date.now() - t0;
const path = require("path"), dir = path.resolve(process.argv[2] || "."); fs.mkdirSync(dir, { recursive: true });
const out = path.join(dir, "PRJ-2026-NG01.xlsx");
(async () => { const t1 = Date.now(); const book = await PC.Xlsx.build(PC.Workbook.projectSheets(n, c, [])); const tBuild = Date.now() - t1;
fs.writeFileSync(out, Buffer.from(await book.arrayBuffer()));
fs.writeFileSync(out.replace(".xlsx", ".json"), JSON.stringify(n));
const mm = Math.round(n.internal_labor.concat(n.external_labor).reduce((a, r) => a + Object.values(r.mm).reduce((x, y) => x + y, 0), 0));
console.log(JSON.stringify({ internal: n.internal_labor.length, external: n.external_labor.length, gen: n.general_expenses.length, custom: n.custom_costs.length, mat: n.materials.length, est: n.estimate.labor.length, months: c.months.length,
  mm, revenue: c.summary.revenue, cost: c.summary.total_cost, margin: c.summary.margin_rate, nodeCalcMs: tCalc, nodeBuildMs: tBuild, xlsxKB: Math.round(fs.statSync(out).size / 1024), jsonKB: Math.round(fs.statSync(out.replace(".xlsx", ".json")).size / 1024) })); })();
