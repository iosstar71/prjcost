// =============================================================================
// 보고서 양식(템플릿) 채우기 — 회사 양식 엑셀의 {{자리표시}} 칸에 값만 넣고 서식은 그대로 (외부 라이브러리 없음)
//  양식: 자료 폴더의 templates/*.xlsx (Excel 에서 직접 고침). 칸에 {{매출액}} 처럼 적어 둠
//   - 칸에 자리표시 하나만 있으면 값 그대로 (숫자는 숫자로 → 양식의 통화 · % 서식이 적용됨, 비율은 0.4667 같은 소수)
//   - 글과 섞여 있으면 글자로 바꿔 넣음 (숫자는 1,234 꼴)
//  칸의 꾸밈 · 병합 · 열 너비 · 인쇄 설정은 그대로. 수식은 반복 줄에 맞춰 칸 참조만 옮기고, 계산한 값도 넣음 (열 때 Excel 이 다시 계산)
//  12개월 초과 프로젝트는 5Tier 월 열(월13 … 월N)과 검증 시트 행을 자동 확장
//  숨긴 시트 「검증」이 있으면 양식 수식 값과 프로그램 값을 맞춰 봄 (fill 결과의 check)
//  쓸 수 있는 값: KEYS (docs/TEMPLATE_KEYS.md 와 같게)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || require("./util.js");
  const X = PC.Xlsx || require("./xlsx.js");
  const Fm = PC.Formula || require("./formula.js");
  const { num, pyRound } = PC;
  const dec = new TextDecoder();

  // 자리표시 이름 → 설명 (화면의 값 목록 · 문서)
  const KEYS = [
    ["프로젝트ID", "프로젝트 ID"], ["과제명", "프로젝트명"], ["과제내용", "프로젝트 설명"], ["고객사", "고객사"], ["PM", "프로젝트 PM"], ["영업대표", "영업대표"],
    ["프로젝트Type", "프로젝트 Type (프로젝트 개요)"], ["결재1", "결재자 1 (기안 · PM)"], ["결재2", "결재자 2 (검토)"], ["결재3", "결재자 3 (사업팀장)"], ["결재4", "결재자 4 (영업팀장)"], ["결재5", "결재자 5 (본부장)"],
    ["매출액", "계약 매출 (원)"], ["시작일", "시작일 YYYY.MM.DD"], ["종료일", "종료일 YYYY.MM.DD"], ["개월수", "기간 개월 수"], ["귀속부서", "매출 귀속부서 (첫 부서)"],
    ["노무비", "내부 인건비 (OT비용 포함)"], ["OT비용", "OT비용 (프로젝트 전체)"], ["재료비", "재료비 합계"], ["재료비율", "재료비 ÷ 총 원가"], ["외주비", "외주 인건비"], ["경비", "일반 · 인비례 · 기타경비 (AI예비비 제외)"], ["AI예비비", "경비 중 이름이 AI예비비인 항목"], ["총원가", "총 원가"],
    ["노무비율", "노무비 ÷ 총 원가 (소수)"], ["외주비율", "외주비 ÷ 총 원가"], ["경비율", "경비 ÷ 총 원가"], ["AI예비비율", "AI예비비 ÷ 총 원가"], ["총원가율", "1 (100%)"],
    ["매출마진", "매출 − 총 원가"], ["수주마진율", "매출마진 ÷ 매출 (소수)"], ["허들", "목표 허들 이익률 (소수)"], ["Gap", "수주마진율 − 허들 (소수)"],
    ["최근버전이름", "가장 최근 저장한 버전 이름"], ["최근버전매출", "그 버전의 계약 매출"], ["최근버전마진율", "그 버전의 수주마진율 (소수)"],
    ["견적합계", "견적 합계 (인건비 + 기타, 할인 전)"], ["견적할인율", "견적 할인율 (소수)"], ["견적할인액", "할인 금액"], ["견적절사액", "절사 금액"], ["견적공급가", "견적 금액 (할인 · 절사 후)"],
    ["작성일", "출력한 날 YYYY.MM.DD"], ["최종작성일", "프로젝트를 마지막으로 저장한 날 YYYY.MM.DD"],
    // 원가상세 · 5Tier (12개월 초과 시 월13 … 월N 자동 확장)
    ["월1 … 월N", "달 머리글 (예: 26.01) — 기간 밖은 빈칸, 12개월 초과 시 자동 확장"],
    ["내부인력.이름", "반복 줄: 성명 · 인비례(Y/N) · 역할 · 영역 · 시스템 · 부서 · 직급 · 제안직무 · 제안등급 · 단가 · 최초단가 · 1차변경단가 · 1차변경월 · 2차변경단가 · 2차변경월 · 변경단가 · 변경월 · MM최초 · MM1차변경 · MM2차변경 · MM변경 · 총MM · 투입원가 · 보정원가 · 최종원가 · 평균단가 · 금액 · M1 … MN(MM)"],
    ["외주인력.이름", "반복 줄: 성명 · 인비례(Y/N) · 역할 · 영역 · 시스템 · 부서 · 업체 · 기술등급 · 제안직무 · 제안등급 · 단가 · 최초단가 · 1차변경단가 · 1차변경월 · 2차변경단가 · 2차변경월 · 변경단가 · 변경월 · MM최초 · MM1차변경 · MM2차변경 · MM변경 · 총MM · 투입원가 · 보정원가 · 최종원가 · 평균단가 · 금액 · M1 … MN(MM)"],
    ["경비항목.이름", "반복 줄: 구분 · 항목 · 설명(기준정보 계정 설명) · 방식 · 기준금액 · 금액 · M1 … MN(금액)"],
    ["내부합계.이름 · 외주합계.이름 · 인건비합계.이름", "인원수 · 총MM · 표시MM · 금액 · M1 … MN(MM) · C1 … CN(인건비) — 내부 · 전체 금액은 OT비용 포함"],
    ["재료비항목.이름", "반복 줄: 구분 · 내용 · 금액"],
    ["재료비합계.이름", "금액 · M1 … MN"],
    ["경비합계.이름 · 월원가.이름 · 누적원가.이름", "금액 · M1 … MN (원가: 내부 · 외주 인건비 + 경비)"],
    // 「선투자」 시트 → 출력할 때 회차마다 「선투자 1차」 … 로 복제 (회차가 없으면 시트를 뺌)
    ["회차.이름", "선투자 시트: 차수 · 제목 · 시작 · 종료 · 매출 · OT비용 · 열1 … 열5(요약표 머리글 — 뒤 회차는 빈칸 → 열 숨김) · 내부인건비1 … · 외주인건비1 … · 재료비1 … · 경비1 … · 내부공수1 … · 외주공수1 …"],
    ["회차내부인력.이름 · 회차외주인력.이름", "선투자 시트 반복 줄: 그 회차 기간에 투입한 사람 — 내부인력 · 외주인력과 같은 이름 (총MM · 보정원가 = 회차 몫, 단가 = 회차 평균 단가)"],
    ["회차재료비항목.이름 · 회차경비항목.이름", "선투자 시트 반복 줄: 재료비항목 · 경비항목과 같은 이름 (금액 = 회차 몫)"]
  ];
  const BASE_MONTHS = 12;   // 기본 템플릿 달 열 개수 (월1 … 월12); 초과 시 동적 확장
  const MODE = PC.DIST_MODE_LABEL;
  const AI_RESERVE = "AI예비비";

  const dot = PC.dotYm, lastDay = PC.lastDayYm;
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  // 프로젝트 · 계산 결과 → 자리표시 값. o: { lastSaved: Date (마지막 저장), today: Date }
  function values(project, calc, o = {}) {
    const s = calc.summary, b = s.breakdown, d = calc.details;
    const ai = pyRound(d.general_expenses.concat(d.custom_costs).filter(e => String(e.name || "").replace(/\s/g, "") === AI_RESERVE).reduce((a, e) => a + num(e.total_cost), 0), 2);
    const expense = pyRound(b.general_expense + b.internal_overhead + b.external_overhead + b.custom_cost - ai, 2);
    const total = s.total_cost, ratio = v => (total > 0 ? v / total : 0);
    const months = calc.months, start = String(project.start_date || ""), end = String(project.end_date || "");
    const margin = pyRound(s.revenue - total, 2), mRate = s.revenue > 0 ? margin / s.revenue : 0, hurdle = num(project.target_hurdle_rate) / 100;
    // 가장 최근 저장한 버전 (저장 일시 → 번호 순)
    const vers = (project.versions || []).slice().sort((x, y) => String(x.saved_at || "").localeCompare(String(y.saved_at || "")) || (x.no || 0) - (y.no || 0));
    const last = vers[vers.length - 1];
    let lastRev = "", lastRate = "";
    if (last && last.data) {
      const vc = PC.Calc.calculateProjectCost(PC.Model.normalize(PC.clone(last.data), project.settings), project.settings).summary;
      lastRev = vc.revenue;
      lastRate = vc.revenue > 0 ? (vc.revenue - vc.total_cost) / vc.revenue : 0;
    }
    const ap = (project.settings || {}).approvers || [];
    const today = o.today || new Date(), saved = o.lastSaved || today;
    return {
      프로젝트ID: project.project_id || "", 과제명: project.project_name || "", 과제내용: project.description || "", 고객사: project.client_name || "", PM: project.pm_name || "", 영업대표: project.sales_rep || "",
      프로젝트Type: project.project_type || "", 결재1: ap[0] || "", 결재2: ap[1] || "", 결재3: ap[2] || "", 결재4: ap[3] || "", 결재5: ap[4] || "",
      매출액: s.revenue, 시작일: dot(start.length === 7 ? `${start}-01` : start), 종료일: dot(end.length === 7 ? lastDay(end) : end), 개월수: months.length,
      귀속부서: ((project.settings || {}).departments || []).filter(x => String(x).trim())[0] || "",
      노무비: b.internal_labor, OT비용: b.ot_cost || "", 재료비: b.material || "", 재료비율: b.material ? ratio(b.material) : "", 외주비: b.external_labor, 경비: expense, AI예비비: ai || "", 총원가: total,
      노무비율: ratio(b.internal_labor), 외주비율: ratio(b.external_labor), 경비율: ratio(expense), AI예비비율: ai ? ratio(ai) : "", 총원가율: total > 0 ? 1 : 0,
      매출마진: margin, 수주마진율: mRate, 허들: hurdle, Gap: mRate - hurdle,
      최근버전이름: last ? last.name || "" : "", 최근버전매출: lastRev, 최근버전마진율: lastRate,
      견적합계: calc.estimate.subtotal, 견적할인율: calc.estimate.discount_rate / 100, 견적할인액: calc.estimate.discount, 견적절사액: calc.estimate.truncation, 견적공급가: calc.estimate.supply_total,
      작성일: dot(ymd(today)), 최종작성일: dot(ymd(saved)),
      ...detailValues(project, calc)
    };
  }

  // 원가상세: 사람 · 경비 줄(반복)과 달별 합계 — 첫 달부터 M1 … MN (12개월 초과 시 자동 확장)
  function detailValues(project, calc) {
    const d = calc.details, months = calc.months, M = Math.max(BASE_MONTHS, months.length), out = {};
    const fxOn = !!project.fx_enabled, baseCur = project.base_currency || "KRW";
    for (let i = 1; i <= M; i++) out[`월${i}`] = months[i - 1] ? `${months[i - 1].slice(2, 4)}.${months[i - 1].slice(5)}` : "";
    const perMonth = (f, prefix) => Object.fromEntries(Array.from({ length: M }, (_, i) => [`${prefix || "M"}${i + 1}`, months[i] ? f(months[i]) : ""]));
    // 최초 · 변경 단가: 투입한 첫 달의 단가와 1차 · 2차 변경단가
    const dotYm = ym => ym ? `${ym.slice(2, 4)}.${ym.slice(5)}` : "";
    const rateSplit = r => {
      const x = PC.Calc.rateChange(r, calc.months), has = !!months.length;
      const s1 = x.steps[0] || null, s2 = x.steps[1] || null;
      return {
        최초단가: has ? x.first : "",
        변경단가: x.changed === null ? "" : x.changed,
        변경월: x.steps.map(t => dotYm(t.ym)).join("/"),
        MM최초: x.mmFirst || "",
        MM변경: x.mmChanged || "",
        MM1차변경: s1 ? (s1.mm || "") : "",
        MM2차변경: s2 ? (s2.mm || "") : "",
        "1차변경단가": s1 ? s1.rate : "",
        "2차변경단가": s2 ? s2.rate : "",
        "1차변경월": s1 ? dotYm(s1.ym) : "",
        "2차변경월": s2 ? dotYm(s2.ym) : ""
      };
    };
    const person = (r, kind) => {
      const rs = rateSplit(r);
      const firstRate = months.length ? r.calc[months[0]].rate : "";
      const formulaFixed = Math.round(num(r.total_mm) * num(firstRate));
      const formulaStep = Math.round(num(rs.MM최초) * num(rs.최초단가) + num(rs.MM1차변경) * num(rs["1차변경단가"]) + num(rs.MM2차변경) * num(rs["2차변경단가"]));
      const isFx = fxOn && !!r.currency && r.currency !== baseCur;
      const hasAdj = Math.abs(num(r.adj_amount)) > 1e-6;
      return Object.assign({
        성명: r.name || "", 역할: r.role || "", 영역: r.area || "", 시스템: r.system || "", 부서: r.dept || "", 제안직무: r.prop_role || "", 제안등급: r.prop_level || "",
        단가: firstRate, 총MM: r.total_mm,
        투입원가: r.base_total_cost !== undefined ? r.base_total_cost : r.total_cost,
        보정원가: r.total_cost, 최종원가: r.total_cost, 금액: r.total_cost,
        평균단가: r.avg_rate !== undefined ? r.avg_rate : (r.total_mm > 0 ? pyRound(r.total_cost / r.total_mm, 0) : ""),
        근무지: r.site || "",
        인비례: (kind === "internal" ? !!r.overhead_eligible : r.overhead_eligible !== false) ? "Y" : "N",   // 인비례 대상: 내부는 체크한 사람, 외주는 끄지 않은 사람 (calc 와 같음)
        _formulaFixed: formulaFixed, _formulaStep: formulaStep, _isFx: isFx, _hasAdj: hasAdj
      }, rs, kind === "internal" ? { 직급: r.grade || "", 기술등급: r.tech_grade || "" } : { 업체: r.vendor || "", 기술등급: r.grade || "" }, perMonth(m => r.calc[m].mm || ""));
    };
    out.내부인력 = d.internal_labor.map(r => person(r, "internal"));
    out.외주인력 = d.external_labor.map(r => person(r, "external"));
    const sum = (rows, f) => pyRound(rows.reduce((a, r) => a + num(f(r)), 0), 2);
    const shownMM = rows => pyRound(months.reduce((a, m) => a + sum(rows, r => r.calc[m].mm), 0), 2);
    const laborTotal = rows => Object.assign({ 총MM: sum(rows, r => r.total_mm), 표시MM: shownMM(rows), 금액: sum(rows, r => r.total_cost) }, perMonth(m => sum(rows, r => r.calc[m].mm)), perMonth(m => sum(rows, r => r.calc[m].cost), "C"));
    const people = rows => rows.filter(r => num(r.total_mm)).length;
    const ot = d.ot_monthly || {};
    out.내부합계 = Object.assign(laborTotal(d.internal_labor), { 인원수: people(d.internal_labor), 금액: calc.summary.breakdown.internal_labor }, perMonth(m => pyRound(sum(d.internal_labor, r => r.calc[m].cost) + num(ot[m]), 2), "C"));   // 금액 · 월 인건비는 OT비용 포함
    out.외주합계 = Object.assign(laborTotal(d.external_labor), { 인원수: people(d.external_labor) });
    const all = d.internal_labor.concat(d.external_labor);
    out.인건비합계 = Object.assign({ 인원수: people(all), 총MM: sum(all, r => r.total_mm), 표시MM: shownMM(all), 금액: pyRound(calc.summary.breakdown.internal_labor + calc.summary.breakdown.external_labor, 2) }, perMonth(m => sum(all, r => r.calc[m].mm)), perMonth(m => pyRound(sum(all, r => r.calc[m].cost) + num(ot[m]), 2), "C"));
    out.재료비항목 = (d.materials || []).map(x => ({ 구분: x.category || "", 내용: x.content || "", 금액: x.total_cost }));
    out.재료비합계 = Object.assign({ 금액: calc.summary.breakdown.material || 0 }, perMonth(m => num((d.material_monthly || {})[m])));
    // 계정 설명: 기준정보(마스터)의 경비 계정 설명 — 같은 구분의 같은 이름, 없으면 이름만 같은 계정
    const accs = (project.settings || {}).expense_accounts || [];
    const descOf = (name, cat) => { const n = String(name || "").trim(), a = accs.find(x => x.account === n && x.category === cat) || accs.find(x => x.account === n); return (a && a.desc) || ""; };
    // 인비례 경비 칸 수식 = ROUND(기준금액 × SUMIF(인비례 열 "Y", MM 열), 0) — 수식 값이 프로그램 값과 같을 때만 수식 (fill)
    const ovhMm = rows => pyRound(rows.reduce((a, x) => a + (x.인비례 === "Y" ? num(x.총MM) : 0), 0), 2);
    const exp = [
      ...d.general_expenses.map(e => ({ 구분: "일반경비", 항목: e.name || "", 설명: descOf(e.name, "general"), 방식: MODE[e.dist_mode] || "", 기준금액: (e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost") ? `${num(e.rate_input)}%` : e.dist_mode === "fill_all" ? num(e.unit_input) : e.dist_mode === "manual" ? "" : num(e.total_input), 금액: e.total_cost, m: e.calc_monthly })),
      ...(d.mm_overheads || []).map(o => ({ 구분: o.category === "mm_internal" ? "인비례(내부)" : "인비례(외주)", 항목: o.account, 설명: descOf(o.account, o.category), 방식: "MM × 기준금액", 기준금액: o.unit_amount, 금액: o.total_cost, m: o.calc_monthly,
        _ovh: o.category === "mm_internal" ? "in" : "ex", _ovhFx: fxOn && !!o.currency && o.currency !== baseCur, _ovhMm: ovhMm(o.category === "mm_internal" ? out.내부인력 : out.외주인력) })),
      ...d.custom_costs.map(e => ({ 구분: "기타경비", 항목: e.name || "", 설명: descOf(e.name, "custom"), 방식: MODE[e.dist_mode] || "", 기준금액: (e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost") ? `${num(e.rate_input)}%` : e.dist_mode === "fill_all" ? num(e.unit_input) : e.dist_mode === "manual" ? "" : num(e.total_input), 금액: e.total_cost, m: e.calc_monthly }))
    ];
    out.경비항목 = exp.map(e => Object.assign({ 구분: e.구분, 항목: e.항목, 설명: e.설명, 방식: e.방식, 기준금액: e.기준금액, 금액: e.금액 }, e._ovh ? { _ovh: e._ovh, _ovhFx: e._ovhFx, _ovhMm: e._ovhMm } : {}, perMonth(m => num(e.m[m]))));
    const expM = m => sum(exp, e => e.m[m]);
    out.경비합계 = Object.assign({ 금액: sum(exp, e => e.금액) }, perMonth(expM));
    const monthCost = m => pyRound(sum(d.internal_labor, r => r.calc[m].cost) + num(ot[m]) + sum(d.external_labor, r => r.calc[m].cost) + num((d.material_monthly || {})[m]) + expM(m), 2);
    out.월원가 = Object.assign({ 금액: calc.summary.total_cost }, perMonth(monthCost));
    let cum = 0;
    out.누적원가 = Object.assign({ 금액: "" }, perMonth(m => (cum = pyRound(cum + monthCost(m), 2))));
    out.기간초과 = "";   // 12개월 초과 시 5Tier 열을 동적 확장하므로 잘림 없음
    Object.assign(out, phaseValues(project, calc, exp, out.내부인력, out.외주인력));
    return out;
  }

  // 분할계약 회차 시트 값: 회차_k · 회차내부인력_k · 회차외주인력_k · 회차재료비항목_k · 회차경비항목_k (k = 1 … 회차 수)
  //  양식의 「선투자」 시트를 회차마다 복제할 때 자리표시 회차… → 회차…_k 로 바꿈 (clonePhaseSheets). 금액은 calc.phaseMatrix 와 같은 몫 계산
  const MAX_PHASE_COLS = 5;
  const stripMonths = o => Object.fromEntries(Object.entries(o).filter(([k]) => !/^(M\d+|_.*|MM.*|최초단가|변경단가|변경월|[12]차변경.*)$/.test(k)));   // 사람의 글 정보만 (달 · 단가 변경은 전기간 값이라 뺌)
  function phaseValues(project, calc, exp, inBase, exBase) {
    const d = calc.details, phs = (calc.phases || []).slice(0, MAX_PHASE_COLS);
    if (!phs.length || !PC.Calc.phaseSplit) return { _phaseCount: 0 };
    const out = { _phaseCount: 0, __in: inBase.map(stripMonths), __ex: exBase.map(stripMonths) };
    const split = PC.Calc.phaseSplit(project.phases, project);
    const R2 = v => pyRound(v, 2);
    const own = (r, i) => r.phase_monthly || (r.calc_monthly && r.calc_monthly.phase_monthly);   // 회차별 금액 경비: 회차마다 제 몫
    const expRows = d.general_expenses.concat(d.mm_overheads || [], d.custom_costs);   // exp 와 같은 순서
    const per = phs.map((ph, i) => {
      const ms = split.months[i] || [], part = split.part(i);
      const over = f => ms.reduce((a, m) => a + part(m, num(f(m))), 0);
      const amt = r => R2(own(r, i) ? ms.reduce((a, m) => a + num((own(r, i)[i] || {})[m]), 0) : over(m => (r.calc_monthly || {})[m]));
      // 단가 변경: 사람의 최초 · 1차 · 2차 변경 단가와 변경월은 원가상세와 같게, MM 은 이 회차 기간의 몫을 단계별로
      const staff = (rows, base) => rows.map((r, k) => {
        const mmIn = f => R2(ms.filter(f).reduce((a, m) => a + part(m, num((r.calc[m] || {}).mm), 2), 0));
        const mm = mmIn(() => true), cost = R2(over(m => (r.calc[m] || {}).cost));
        const x = PC.Calc.rateChange(r, calc.months), s1 = x.steps[0] || null, s2 = x.steps[1] || null;
        const step = { MM최초: mmIn(m => !s1 || m < s1.ym), MM1차변경: s1 ? mmIn(m => m >= s1.ym && (!s2 || m < s2.ym)) : 0, MM2차변경: s2 ? mmIn(m => m >= s2.ym) : 0 };
        const dotYm = ym => (ym ? `${ym.slice(2, 4)}.${ym.slice(5)}` : "");
        return Object.assign({}, base[k], { 총MM: mm, 표시MM: mm, 단가: mm ? pyRound(cost / mm, 0) : "", 평균단가: mm ? pyRound(cost / mm, 0) : "", 보정원가: cost, 최종원가: cost, 금액: cost, 투입원가: cost,
          MM최초: step.MM최초 || "", MM1차변경: step.MM1차변경 || "", MM2차변경: step.MM2차변경 || "", 최초단가: calc.months.length ? x.first : "",
          "1차변경단가": s1 ? s1.rate : "", "1차변경월": s1 ? dotYm(s1.ym) : "", "2차변경단가": s2 ? s2.rate : "", "2차변경월": s2 ? dotYm(s2.ym) : "",
          _changes: [step.MM최초, step.MM1차변경, step.MM2차변경].filter(v => v).length > 1 });
      }).filter(x => x.총MM);
      const inn = staff(d.internal_labor, out.__in), ext = staff(d.external_labor, out.__ex);
      const mats = (d.materials || []).map(r => ({ 구분: r.category || "", 내용: r.content || "", 금액: amt(r) })).filter(x => x.금액);
      const yMm = rows => R2(rows.reduce((a, x) => a + (x.인비례 === "Y" ? num(x.총MM) : 0), 0));
      const exps = expRows.map((r, k) => Object.assign({}, exp[k], { 금액: amt(r) }, exp[k]._ovh ? { _ovhMm: yMm(exp[k]._ovh === "in" ? inn : ext) } : {})).filter(x => x.금액);
      const ot = R2(over(m => (d.ot_monthly || {})[m]));
      const sum = (rows, k) => R2(rows.reduce((a, x) => a + num(x[k]), 0));
      return { ph, inn, ext, mats, exps, ot, changed: inn.concat(ext).some(x => x._changes), 내부인건비: R2(sum(inn, "보정원가") + ot), 외주인건비: sum(ext, "보정원가"), 재료비: sum(mats, "금액"), 경비: sum(exps, "금액"), 내부공수: sum(inn, "총MM"), 외주공수: sum(ext, "총MM") };
    });
    per.forEach((x, i) => {
      const k = i + 1, h = { 차수: k, 제목: x.ph.title || `${k}차`, 시작: dot(x.ph.start_ym || ""), 종료: dot(x.ph.end_ym || ""), 매출: num(x.ph.revenue), OT비용: x.ot || "" };
      for (let j = 1; j <= MAX_PHASE_COLS; j++) {
        const y = j <= k ? per[j - 1] : null;
        h[`열${j}`] = y ? `${j}차${j === k ? " (이번)" : ""}` : "";
        ["내부인건비", "외주인건비", "재료비", "경비", "내부공수", "외주공수"].forEach(n => { h[`${n}${j}`] = y ? y[n] : ""; });
      }
      out[`회차_${k}`] = h;
      out[`회차내부인력_${k}`] = x.inn; out[`회차외주인력_${k}`] = x.ext; out[`회차재료비항목_${k}`] = x.mats; out[`회차경비항목_${k}`] = x.exps;
    });
    out._phaseCount = per.length;
    out._phaseChanged = per.map(x => x.changed);
    out._phasePrefix = PC.Model.phaseSheetPrefix(project);   // 회차 시트 이름: 「선투자 1차」 또는 「분할계약 1차」 (프로젝트의 분할계약 구분)   // 회차 기간 안에 단가가 바뀌는 사람이 있으면 「선투자(단가변경)」 틀로
    delete out.__in; delete out.__ex;
    return out;
  }

  const PH = /\{\{\s*([^{}]+?)\s*\}\}/g;
  const asText = v => (typeof v === "number" ? v.toLocaleString("ko-KR", { maximumFractionDigits: 2 }) : String(v === undefined || v === null ? "" : v));
  const cellText = (cXml, type, shared) => {
    if (type === "s") { const m = /<v>(\d+)<\/v>/.exec(cXml); return m ? shared[Number(m[1])] : null; }
    if (type === "inlineStr") return X.xmlUnesc((cXml.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/^<t\b[^>]*>|<\/t>$/g, "")).join(""));
    if (type === "str") { const m = /<v>([\s\S]*?)<\/v>/.exec(cXml); return m ? X.xmlUnesc(m[1]) : null; }
    return null;
  };
  const CELL = /<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;
  const ROW = /<row\b[^>]*\/>|<row\b[^>]*>[\s\S]*?<\/row>/g;
  const colNo = ref => [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  const colName = n => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; };

  // 12개월 초과 시 5Tier 시트의 월 열({{월12}} 뒤) 동적 확장
  function expandMonthCols(xml, extra, shared) {
    if (extra <= 0) return { xml, afterCol: 0 };
    // {{월12}} 칸의 열 번호 찾기 (예: S = 19)
    let afterCol = 0;
    for (const cXml of xml.match(CELL) || []) {
      const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], t = cellText(cXml, (/\st="([^"]*)"/.exec(tag) || [])[1], shared);
      if (t && /^\s*\{\{\s*월12\s*\}\}\s*$/.test(t)) {
        const ref = (/\br="([A-Z]+)\d+"/.exec(tag) || [])[1];
        if (ref) { afterCol = colNo(ref); break; }
      }
    }
    if (!afterCol) return { xml, afterCol: 0 };
    const lastMonthCol = colName(afterCol + extra);

    // 1) <cols> 확장: afterCol 뒤 열을 +extra 밀고, afterCol+1..afterCol+extra에 월 열 너비 삽입
    const cm = /<cols>([\s\S]*?)<\/cols>/.exec(xml);
    if (cm) {
      const entries = cm[1].match(/<col\b[^>]*\/>/g) || [];
      let monthWidth = "8", monthAttrs = ' width="8" customWidth="1"';
      const out = [];
      const attrOf = (t, a) => Number((new RegExp(`\\b${a}="(\\d+)"`).exec(t) || [])[1]);
      entries.forEach(t => {
        const a = attrOf(t, "min"), b = attrOf(t, "max");
        if (a <= afterCol && afterCol <= b) {
          const wm = /\bwidth="([^"]+)"/.exec(t);
          if (wm) { monthWidth = wm[1]; monthAttrs = ` width="${monthWidth}" customWidth="1"`; }
        }
        if (b <= afterCol) out.push([a, t]);
        else if (a > afterCol) out.push([a + extra, t.replace(/\bmin="\d+"/, `min="${a + extra}"`).replace(/\bmax="\d+"/, `max="${b + extra}"`)]);
        else {
          out.push([a, t.replace(/\bmax="\d+"/, `max="${afterCol}"`)]);
          out.push([afterCol + extra + 1, t.replace(/\bmin="\d+"/, `min="${afterCol + extra + 1}"`).replace(/\bmax="\d+"/, `max="${b + extra}"`)]);
        }
      });
      out.push([afterCol + 1, `<col min="${afterCol + 1}" max="${afterCol + extra}"${monthAttrs}/>`]);
      xml = xml.replace(cm[0], `<cols>${out.sort((x, y) => x[0] - y[0]).map(x => x[1]).join("")}</cols>`);
    }

    // 2) <sheetData> 각 행: afterCol 뒤 칸을 +extra 밀고, afterCol 칸을 복제해 월13..월N · M13..MN · 합계 수식 삽입
    const afterName = colName(afterCol);
    xml = xml.replace(/<sheetData>([\s\S]*?)<\/sheetData>/, (m, body) => `<sheetData>${body.replace(ROW, rowXml => {
      const r = rowNo(rowXml);
      if (!r || /\/>$/.test(rowXml)) return rowXml;
      const openTag = /^<row\b[^>]*>/.exec(rowXml)[0];
      const cells = rowXml.slice(openTag.length, -6).match(CELL) || [];
      const newCells = [];
      cells.forEach(cXml => {
        const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0];
        const rm = /\br="([A-Z]+)(\d+)"/.exec(tag);
        if (!rm) return newCells.push([0, cXml]);
        const c = colNo(rm[1]), row = rm[2];
        // 행 안의 SUM(H5:S5) 같은 가로 합계 수식 범위 확장
        let cur = cXml;
        if (/<f\b/.test(cur)) {
          cur = cur.replace(/(<f\b[^>]*>)([\s\S]*?)(<\/f>)/, (fm, a, f, z) => {
            const uf = X.xmlUnesc(f);
            const nf = uf.replace(new RegExp(`(:\\$?)${afterName}(\\$?${row})\\b`, "g"), `$1${lastMonthCol}$2`);
            return a + X.xmlEsc(nf) + z;
          });
        }
        if (c > afterCol) {
          const nc = colName(c + extra);
          cur = cur.replace(/^<c\b([^>]*?)\br="[A-Z]+\d+"/, `<c$1r="${nc}${row}"`);
          newCells.push([c + extra, cur]);
          return;
        }
        newCells.push([c, cur]);
        if (c === afterCol) {
          const sAttr = (/\bs="(\d+)"/.exec(tag) || [])[1];
          const sPart = sAttr !== undefined ? ` s="${sAttr}"` : "";
          const t = cellText(cXml, (/\st="([^"]*)"/.exec(tag) || [])[1], shared);
          const fMatch = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(cXml);
          for (let k = 1; k <= extra; k++) {
            const nc = colName(afterCol + k), mIdx = BASE_MONTHS + k;
            if (t && /^\s*\{\{\s*월12\s*\}\}\s*$/.test(t)) {
              newCells.push([afterCol + k, `<c r="${nc}${row}"${sPart} t="inlineStr"><is><t>{{월${mIdx}}}</t></is></c>`]);
            } else if (t && /^\s*\{\{\s*([^.{}\s]+)\.M12\s*\}\}\s*$/.test(t)) {
              const prefix = /^\s*\{\{\s*([^.{}\s]+)\.M12\s*\}\}\s*$/.exec(t)[1];
              newCells.push([afterCol + k, `<c r="${nc}${row}"${sPart} t="inlineStr"><is><t>{{${prefix}.M${mIdx}}}</t></is></c>`]);
            } else if (fMatch) {
              const nf = Fm.offset(X.xmlUnesc(fMatch[1]), 0, k);
              newCells.push([afterCol + k, `<c r="${nc}${row}"${sPart}><f>${X.xmlEsc(nf)}</f></c>`]);
            } else {
              newCells.push([afterCol + k, `<c r="${nc}${row}"${sPart}/>`]);
            }
          }
        }
      });
      newCells.sort((x, y) => x[0] - y[0]);
      return `${openTag}${newCells.map(x => x[1]).join("")}</row>`;
    })}</sheetData>`);

    // 3) <mergeCells> 중 afterCol 뒤 열 참조 이동
    xml = xml.replace(/<mergeCell\b([^>]*?)\bref="([^"]+)"([^>]*?)\/>/g, (m, a, ref, b) => {
      const nref = ref.replace(/([A-Z]+)(\d+)/g, (cm, col, row) => {
        const cn = colNo(col);
        return `${cn > afterCol ? colName(cn + extra) : col}${row}`;
      });
      return `<mergeCell${a}ref="${nref}"${b}/>`;
    });
    xml = xml.replace(/<dimension\b[^>]*\/>/, "");
    return { xml, afterCol };
  }

  // 12개월 초과 시 「검증」 시트 하단에 5Tier 13번째~N번째 달 검증 행 추가
  function expandCheckMonths(xml, extra, shared, fiveTierAfterCol) {
    if (extra <= 0 || !fiveTierAfterCol) return xml;
    const rows = xml.match(ROW) || [];
    let tplRow = null, tplRowNo = 0;
    for (const rXml of rows) {
      for (const cXml of rXml.match(CELL) || []) {
        const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], t = cellText(cXml, (/\st="([^"]*)"/.exec(tag) || [])[1], shared);
        if (t && /\{\{\s*인건비합계\.M12\s*\}\}/.test(t)) { tplRow = rXml; tplRowNo = rowNo(rXml); break; }
      }
      if (tplRow) break;
    }
    if (!tplRow || !tplRowNo) return xml;
    const extraRows = [];
    for (let k = 1; k <= extra; k++) {
      const nr = tplRowNo + k, mIdx = BASE_MONTHS + k, mCol = colName(fiveTierAfterCol + k);
      let rXml = renumber(tplRow, nr);
      rXml = rXml.replace(CELL, cXml => {
        const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0];
        const col = (/\br="([A-Z]+)\d+"/.exec(tag) || [])[1];
        const sAttr = (/\bs="(\d+)"/.exec(tag) || [])[1];
        const sPart = sAttr !== undefined ? ` s="${sAttr}"` : "";
        if (col === "A") return `<c r="A${nr}"${sPart} t="inlineStr"><is><t>5Tier ${mIdx}번째 달 MM</t></is></c>`;
        if (col === "B") return `<c r="B${nr}"${sPart}><f>'인력투입계획 점검(5Tier)'!${mCol}7</f></c>`;
        if (col === "C") return `<c r="C${nr}"${sPart} t="inlineStr"><is><t>{{인건비합계.M${mIdx}}}</t></is></c>`;
        if (col === "D") return `<c r="D${nr}"${sPart}><f>B${nr}-C${nr}</f></c>`;
        return cXml;
      });
      extraRows.push(rXml);
    }
    return xml.replace(tplRow, tplRow + extraRows.join("")).replace(/<dimension\b[^>]*\/>/, "");
  }

  // 열 숨기기: <cols> 의 범위를 열 하나씩 나눠 hidden 을 붙임 (없는 열은 새로)
  function hideCols(xml, set) {
    const m = /<cols>([\s\S]*?)<\/cols>/.exec(xml);
    const entries = m ? m[1].match(/<col\b[^>]*\/>/g) || [] : [];
    const out = [], covered = new Set();
    const attrOf = (t, a) => Number((new RegExp(`\\b${a}="(\\d+)"`).exec(t) || [])[1]);
    entries.forEach(t => {
      const a = attrOf(t, "min"), b = attrOf(t, "max");
      let overlap = false;
      for (let c = a; c <= b; c++) { covered.add(c); if (set.has(c)) overlap = true; }
      if (!overlap) return out.push([a, t]);
      for (let c = a; c <= b; c++) {
        let one = t.replace(/\bmin="\d+"/, `min="${c}"`).replace(/\bmax="\d+"/, `max="${c}"`);
        if (set.has(c)) one = one.replace(/\s+hidden="[^"]*"/, "").replace(/\/>$/, ' hidden="1"/>');
        out.push([c, one]);
      }
    });
    set.forEach(c => { if (!covered.has(c)) out.push([c, `<col min="${c}" max="${c}" width="9" customWidth="1" hidden="1"/>`]); });
    const cols = `<cols>${out.sort((x, y) => x[0] - y[0]).map(x => x[1]).join("")}</cols>`;
    return m ? xml.replace(m[0], cols) : xml.replace("<sheetData", `${cols}<sheetData`);
  }
  const rowNo = rowXml => Number((/^<row\b[^>]*\br="(\d+)"/.exec(rowXml) || [])[1] || 0);
  // 줄 번호 바꾸기: 줄 · 칸의 r 속성 (A5 → A7)
  const renumber = (rowXml, n) => rowXml.replace(/^<row\b([^>]*?)\br="\d+"/, `<row$1r="${n}"`).replace(/(<c\b[^>]*?\br=")([A-Z]+)\d+"/g, `$1$2${n}"`);

  // 반복 줄로 줄이 늘어난 시트의 줄 번호 바꾸기. grow: [[템플릿 줄, 늘어난 줄 수]]
  const newRowOf = grow => old => old + grow.filter(([r]) => r < old).reduce((a, [, k]) => a + k, 0);
  // 수식의 칸 참조 옮기기 (sheet 의 원래 r 줄, 반복 j 번째 복사본에 있는 수식)
  function shiftFormula(f, sheet, r0, j, growOf) {
    return Fm.mapRefs(f, t => {
      const target = t.sheet === null ? sheet : Object.keys(growOf).find(n => n.toLowerCase() === String(t.sheet).toLowerCase());
      const grow = growOf[target] || [];
      const own = target === sheet;
      if (!grow.length && !(own && j)) return null;
      const nr = newRowOf(grow), extra = q => (grow.find(([r]) => r === q) || [0, 0])[1];
      const sameRow = x => own && j && x.r === r0 && !x.ra;
      const mv = (x, r) => x && { ca: x.ca, c: x.c, ra: x.ra, r };
      if (!t.b) return { a: mv(t.a, nr(t.a.r) + (sameRow(t.a) ? j : 0)) };
      if (own && t.a.r === r0 && t.b.r === r0) return { a: mv(t.a, nr(r0) + (sameRow(t.a) ? j : 0)), b: mv(t.b, nr(r0) + (sameRow(t.b) ? j : 0)) };
      const lo = Math.min(t.a.r, t.b.r), hi = Math.max(t.a.r, t.b.r), first = t.a.r <= t.b.r;
      const nlo = nr(lo), nhi = nr(hi) + extra(hi);
      return { a: mv(t.a, first ? nlo : nhi), b: mv(t.b, first ? nhi : nlo) };
    });
  }
  // 공유 수식(끌어 채운 칸 — 첫 칸에만 식이 있음)을 칸마다 보통 수식으로 풂 (줄이 늘면 공유 범위가 어긋나므로)
  function unshare(xml) {
    const masters = {};
    (xml.match(CELL) || []).forEach(cXml => {
      const f = /<f\b([^>]*)>([\s\S]*?)<\/f>/.exec(cXml);
      if (!f || !/\bt="shared"/.test(f[1])) return;
      const si = (/\bsi="(\d+)"/.exec(f[1]) || [])[1], ref = /\br="([A-Z]+)(\d+)"/.exec(cXml);
      if (si !== undefined && ref) masters[si] = { f: X.xmlUnesc(f[2]), c: colNo(ref[1]), r: Number(ref[2]) };
    });
    if (!Object.keys(masters).length) return xml;
    return xml.replace(CELL, cXml => {
      const f = /<f\b([^>]*?)(?:\/>|>[\s\S]*?<\/f>)/.exec(cXml);
      if (!f || !/\bt="shared"/.test(f[1])) return cXml;
      const m = masters[(/\bsi="(\d+)"/.exec(f[1]) || [])[1]], ref = /\br="([A-Z]+)(\d+)"/.exec(cXml);
      if (!m || !ref) return cXml;
      return cXml.replace(f[0], `<f>${X.xmlEsc(Fm.offset(m.f, Number(ref[2]) - m.r, colNo(ref[1]) - m.c))}</f>`);
    });
  }
  // ---- 분할계약 회차 시트: 양식의 「선투자」 시트를 회차마다 「선투자 1차」 … 로 복제 (채우기 전에) ----
  //  틀: 「선투자」(단순 열), 「선투자(단가변경)」(있으면 — 원가상세처럼 최초 · 1차 · 2차 변경 열, 그 회차 기간 안에 단가가 바뀌는 사람이 있을 때)
  //  자리표시 {{회차….이름}} → {{회차…_k.이름}}, 요약표에서 이번 회차 열(머리글 {{회차.열k}} 의 열)은 배경색, 회차가 없으면 틀 시트를 뺌
  const PHASE_SHEET = "선투자", PHASE_SPLIT_SHEET = "선투자(단가변경)";
  const HI_FILL = { head: "FFBDD7EE", body: "FFDDEBF7" };   // 이번 회차 열 (머리글 · 칸)
  function clonePhaseSheets(files, names, vals, find, text, shared) {
    const enc = x => new TextEncoder().encode(x);
    const wbName = find("xl/workbook.xml"), relName = find("xl/_rels/workbook.xml.rels"), ctName = find("[Content_Types].xml");
    if (!wbName || !relName) return;
    let wb = text(wbName), rels = text(relName), ct = ctName ? text(ctName) : "";
    const tags = wb.match(/<sheet\b[^>]*\/>/g) || [], relTags = rels.match(/<Relationship\b[^>]*\/>/g) || [];
    const cellsOf = xml => (xml.match(CELL) || []).map(cXml => {
      const ctag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], ref = /\br="([A-Z]+)(\d+)"/.exec(ctag);
      return { cXml, ctag, col: ref ? ref[1] : "", row: ref ? Number(ref[2]) : 0, t: cellText(cXml, (/\st="([^"]*)"/.exec(ctag) || [])[1], shared) };
    });
    const tplOf = name => {
      const idx = tags.findIndex(t => X.xmlUnesc((/\bname="([^"]*)"/.exec(t) || [])[1] || "") === name);
      if (idx < 0) return null;
      const tag = tags[idx], rid = (/\br:id="([^"]+)"/.exec(tag) || [])[1];
      const relTag = relTags.find(r => (/\bId="([^"]+)"/.exec(r) || [])[1] === rid);
      const target = relTag ? (/\bTarget="([^"]+)"/.exec(relTag) || [])[1] || "" : "";
      const sheetPath = relTag && find(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
      if (!sheetPath) return null;
      const src = text(sheetPath), all = cellsOf(src), head = all.find(c => c.t && /^\s*\{\{\s*회차\.열1\s*\}\}\s*$/.test(c.t));
      const col0 = head ? colNo(head.col) : 0;
      return { idx, tag, relTag, sheetPath, src, all, col0, remCol: col0 + MAX_PHASE_COLS };   // 요약표: 회차 열 col0 … col0+4, 그다음 열 = 잔액
    };
    const base = tplOf(PHASE_SHEET);
    if (!base) return;
    const split = tplOf(PHASE_SPLIT_SHEET), tpls = [base, split].filter(Boolean);
    const n = Math.max(0, Math.min(MAX_PHASE_COLS, num(vals._phaseCount)));
    // 꾸밈: 원래 칸 꾸밈(s)에 배경만 바꾼 꾸밈을 styles.xml 에 더함 (같은 것은 한 번)
    const stName = find("xl/styles.xml");
    let st = stName ? text(stName) : "";
    const made = {};
    const XF = /<xf\b[^>]*\/>|<xf\b[^>]*>[\s\S]*?<\/xf>/g;
    const hiStyle = (sId, kind) => {
      const key = `${sId}:${kind}`;
      if (made[key] !== undefined || !st) return made[key];
      const fm = /<fills\b[^>]*>([\s\S]*?)<\/fills>/.exec(st), xm = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st);
      if (!fm || !xm) return undefined;
      const fills = fm[1].match(/<fill\b[^>]*\/>|<fill\b[^>]*>[\s\S]*?<\/fill>/g) || [], xfs = xm[1].match(XF) || [];
      const fillXml = `<fill><patternFill patternType="solid"><fgColor rgb="${HI_FILL[kind]}"/><bgColor indexed="64"/></patternFill></fill>`;
      let fillId = fills.indexOf(fillXml);
      if (fillId < 0) { fillId = fills.length; fills.push(fillXml); st = st.replace(fm[0], `<fills count="${fills.length}">${fills.join("")}</fills>`); }
      const xf = (xfs[Number(sId) || 0] || "<xf/>").replace(/\s+fillId="\d+"/, "").replace(/\s+applyFill="\d+"/, "").replace(/^<xf\b/, `<xf fillId="${fillId}" applyFill="1"`);
      const xm2 = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(st), list = xm2[1].match(XF) || [];
      list.push(xf);
      st = st.replace(xm2[0], `<cellXfs count="${list.length}">${list.join("")}</cellXfs>`);
      return (made[key] = list.length - 1);
    };
    const clone = (k, T) => {
      const { all, col0, remCol } = T;
      const hc = col0 ? col0 + k - 1 : 0;
      const rs = hc ? all.filter(c => colNo(c.col) === hc && c.t && /\{\{\s*회차\./.test(c.t)).map(c => c.row) : [];
      const r0 = rs.length ? Math.min(...rs) : 0, r1 = rs.length ? Math.max(...rs) : -1;
      const sumEnd = r1 >= 0 ? Math.max(r1, ...all.filter(c => colNo(c.col) === hc && c.row > r1 && /<f\b/.test(c.cXml) && c.row <= r1 + 3).map(c => c.row)) : -1;   // 요약표 바로 아래 합계 줄까지
      return T.src.replace(CELL, cXml => {
        const ctag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], ref = /\br="([A-Z]+)(\d+)"/.exec(ctag), type = (/\st="([^"]*)"/.exec(ctag) || [])[1];
        let out = cXml;
        const t = cellText(cXml, type, shared);
        if (t && /\{\{\s*회차/.test(t)) {
          const nt = t.replace(/\{\{\s*(회차[^.{}\s]*)\./g, `{{$1_${k}.`);
          out = `${ctag.replace(/\s+t="[^"]*"/, "").replace(/\/?>$/, "")} t="inlineStr"><is><t xml:space="preserve">${X.xmlEsc(nt)}</t></is></c>`;
        }
        // 요약표(r0 ~ sumEnd 줄): 뒤 회차 칸은 빼고, 마지막 열(잔액)은 이번 회차 바로 옆으로 — 열을 숨기면 아래 상세 표의 같은 열도 숨으므로 칸을 옮김
        const rr = ref ? Number(ref[2]) : 0, cc = ref ? colNo(ref[1]) : 0;
        if (hc && rr >= r0 && rr <= sumEnd && cc > hc && cc < remCol) return "";
        if (hc && rr >= r0 && rr <= sumEnd && cc === remCol && remCol !== hc + 1) {
          const to = colName(hc + 1);
          out = out.replace(/\br="[A-Z]+(\d+)"/, `r="${to}$1"`).replace(/(<f\b[^>]*>)([\s\S]*?)(<\/f>)/, (m, a, fx, z) => a + X.xmlEsc(Fm.mapRefs(X.xmlUnesc(fx), tk => {
            const cl = x => x && Object.assign({}, x, { c: x.c === remCol ? hc + 1 : x.c >= hc + 1 && x.c < remCol ? hc : x.c });   // SUM(F:J) → SUM(F:이번 회차), 잔액 열 합계는 옮긴 열
            return { a: cl(tk.a), b: cl(tk.b) };
          })) + z).replace(/<v>[\s\S]*?<\/v>/, "");
        }
        if (hc && cc === hc && rr >= r0 && rr <= sumEnd) {
          const sId = (/\bs="(\d+)"/.exec(out) || [])[1] || "0", ns = hiStyle(sId, rr === r0 ? "head" : "body");
          if (ns !== undefined) out = /\bs="\d+"/.test(out) ? out.replace(/\bs="\d+"/, `s="${ns}"`) : out.replace(/^<c\b/, `<c s="${ns}"`);
        }
        return out;
      }).replace(/\s+tabSelected="[01]"/g, "");
    };
    // 새 시트 파일 · 관계 · 시트 목록: 첫 틀 자리에 회차 시트를 넣고 틀은 모두 뺌
    const changed = vals._phaseChanged || [];
    const dir = base.sheetPath.replace(/[^/]+$/, ""), ids = (wb.match(/\bsheetId="(\d+)"/g) || []).map(x => Number(x.replace(/\D/g, "")));
    let maxId = Math.max(0, ...ids);
    const newTags = [], newRels = [], newCt = [];
    for (let k = 1; k <= n; k++) {
      const T = split && changed[k - 1] ? split : base;
      const file = `${dir}phase_${k}.xml`, id = `rIdPhase${k}`, nm = `${vals._phasePrefix || PHASE_SHEET} ${k}차`;
      files[file] = enc(clone(k, T)); names.push(file);
      newTags.push(base.tag.replace(/\bname="[^"]*"/, `name="${X.xmlEsc(nm)}"`).replace(/\bsheetId="\d+"/, `sheetId="${++maxId}"`).replace(/\br:id="[^"]+"/, `r:id="${id}"`).replace(/\s+state="[^"]*"/, ""));
      newRels.push(base.relTag.replace(/\bId="[^"]+"/, `Id="${id}"`).replace(/\bTarget="[^"]+"/, `Target="/${file}"`));
      newCt.push(`<Override PartName="/${file}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    }
    const first = Math.min(...tpls.map(T => T.idx)), gone = new Set(tpls.map(T => T.idx));
    tpls.forEach(T => { wb = wb.replace(T.tag, T.idx === first ? "\u0000PH\u0000" : ""); });
    wb = wb.replace("\u0000PH\u0000", newTags.join(""));
    // 시트 번호(localSheetId)로 붙은 이름(인쇄 영역 등): 틀 시트 것은 빼고, 뒤 시트는 번호를 옮김
    wb = wb.replace(/<definedName\b[^>]*>[\s\S]*?<\/definedName>/g, dn => {
      const m = /\blocalSheetId="(\d+)"/.exec(dn);
      if (!m) return dn;
      const L = Number(m[1]);
      if (gone.has(L)) return "";
      if (L < first) return dn;
      return dn.replace(m[0], `localSheetId="${L - [...gone].filter(g => g < L).length + n}"`);
    }).replace(/<definedNames>\s*<\/definedNames>/, "");
    files[wbName] = enc(wb);
    tpls.forEach(T => { rels = rels.replace(T.relTag, T === base ? newRels.join("") : ""); });
    files[relName] = enc(rels);
    if (ctName) {
      tpls.forEach(T => {
        const ov = (ct.match(/<Override\b[^>]*\/>/g) || []).find(o => o.toLowerCase().includes(`partname="/${T.sheetPath.toLowerCase()}"`));
        ct = ov ? ct.replace(ov, T === base ? newCt.join("") : "") : T === base ? ct.replace("</Types>", `${newCt.join("")}</Types>`) : ct;
      });
      files[ctName] = enc(ct);
    }
    if (stName && st) files[stName] = enc(st);
    tpls.forEach(T => { delete files[T.sheetPath]; names.splice(names.indexOf(T.sheetPath), 1); });
  }

  // 시트 칸 읽기 → { "A1": { v, f } } (수식 계산용)
  function sheetCells(xml, shared) {
    const out = {};
    (xml.match(CELL) || []).forEach(cXml => {
      const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], ref = (/\br="([A-Z]+\d+)"/.exec(tag) || [])[1];
      if (!ref) return;
      const type = (/\st="([^"]*)"/.exec(tag) || [])[1], f = /<f\b[^>]*>([\s\S]*?)<\/f>/.exec(cXml), v = /<v>([\s\S]*?)<\/v>/.exec(cXml);
      const c = {};
      if (f) c.f = X.xmlUnesc(f[1]);
      if (type === "s" || type === "inlineStr" || type === "str") c.v = cellText(cXml, type, shared);
      else if (type === "b") c.v = v ? v[1] === "1" : null;
      else if (type === "e") c.v = null;
      else c.v = v ? Number(v[1]) : null;
      if (c.f !== undefined || c.v !== null) out[ref] = c;
    });
    return out;
  }
  // 수식 칸에 계산한 값을 넣음 (Excel 은 열 때 다시 계산하지만, 다시 계산하지 않는 미리보기에서도 숫자가 보이게)
  const withValue = (cXml, v) => {
    const tag = /^<c\b[^>]*?>/.exec(cXml)[0], body = cXml.slice(tag.length).replace(/<v>[\s\S]*?<\/v>|<v\/>/g, "");
    const head = tag.replace(/\s+t="[^"]*"/, "").replace(/>$/, "");
    if (Fm.isErr(v)) return `${head} t="e">${body.replace("</c>", `<v>${X.xmlEsc(v.v)}</v></c>`)}`;
    if (typeof v === "boolean") return `${head} t="b">${body.replace("</c>", `<v>${v ? 1 : 0}</v></c>`)}`;
    if (typeof v === "string") return `${head} t="str">${body.replace("</c>", `<v>${X.xmlEsc(v)}</v></c>`)}`;
    if (typeof v === "number" && Number.isFinite(v)) return `${head}>${body.replace("</c>", `<v>${v}</v></c>`)}`;
    return `${head}>${body}`;
  };
  // 검증: 숨긴 시트 「검증」의 줄마다 A 항목 · B 양식 수식 값 · C 프로그램 값({{자리표시}}) → 같은지
  const CHECK_SHEET = "검증";
  const near = (a, b) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-9);

  // 양식(xlsx)을 채워 새 파일(Blob)로. → { blob, used, unknown(모르는 이름), empty(값이 없는 이름), check }
  async function fill(src, vals) {
    src = await src;
    const buf = src instanceof ArrayBuffer ? src : ArrayBuffer.isView(src) ? src.buffer.slice(src.byteOffset, src.byteOffset + src.byteLength) : await src.arrayBuffer();
    const files = await X.unzip(buf);
    const names = Object.keys(files);
    const text = n => dec.decode(files[n]);
    const find = n => names.find(x => x.toLowerCase() === n.toLowerCase());
    const ssName = find("xl/sharedStrings.xml");
    const shared = ssName ? (text(ssName).match(/<si\b[\s\S]*?<\/si>/g) || []).map(si => X.xmlUnesc((si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/^<t\b[^>]*>|<\/t>$/g, "")).join(""))) : [];
    clonePhaseSheets(files, names, vals, find, text, shared);   // 「선투자」 → 회차마다 「선투자 1차」 …
    const used = new Set(), unknown = new Set(), empty = new Set();
    const has = (o, k) => o && Object.prototype.hasOwnProperty.call(o, k);
    let quiet = false;   // 검증 시트: 값이 없는 칸 알림에서 뺌
    // 자리표시 이름 → 값 (item: 반복 줄의 항목)
    const resolve = (key, list, item) => {
      used.add(key);
      const dotAt = key.indexOf(".");
      let v, known = true;
      if (dotAt > 0) {
        const a = key.slice(0, dotAt), b = key.slice(dotAt + 1);
        if (list && a === list) { known = !item || has(item, b) || has((vals[list] || [])[0], b) || !(vals[list] || []).length; v = item ? item[b] : ""; }
        else if (has(vals, a) && vals[a] && typeof vals[a] === "object" && !Array.isArray(vals[a])) { known = has(vals[a], b); v = vals[a][b]; }
        else known = false;
      } else if (has(vals, key)) v = vals[key];
      else known = false;
      if (!known) { unknown.add(key); return ""; }
      if (!quiet && (v === "" || v === null || v === undefined) && !(list && key.startsWith(list + ".")) && !/^월\d+$|\.[MC]\d+$|^기간초과$/.test(key)) empty.add(key);
      return v === null || v === undefined ? "" : v;
    };
    // 칸 하나 채우기 (수식 칸은 칸 참조만 옮김; 보정원가 칸은 일반 행이면 좌측 투입원가 수식 참조)
    let lay = null;   // 지금 채우는 시트의 인비례 수식 자리 (layoutOf)
    const fillCell = (cXml, list, item, moveF, tRow) => {
      const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0];
      if (/<f\b/.test(cXml)) return moveF ? cXml.replace(/(<f\b[^>]*>)([\s\S]*?)(<\/f>)/, (m, a, f, z) => a + X.xmlEsc(moveF(X.xmlUnesc(f))) + z) : cXml;
      const type = (/\st="([^"]*)"/.exec(tag) || [])[1];
      const t = cellText(cXml, type, shared);
      if (t === null || t === undefined || !t.includes("{{")) return cXml;
      const head = tag.replace(/\s+t="[^"]*"/, "").replace(/\/?>$/, "");   // r · s 등 나머지 속성은 그대로
      const only = /^\s*\{\{\s*([^{}]+?)\s*\}\}\s*$/.exec(t);
      if (only && /^(내부인력|외주인력)\.보정원가$/.test(only[1])) {
        const refM = /\br="([A-Z]+)(\d+)"/.exec(tag);
        const v = resolve(only[1], list, item);
        if (refM) {
          const prevCol = colName(colNo(refM[1]) - 1), row = refM[2];
          if (!item) return `${head}><f>${prevCol}${row}</f></c>`;
          const expVal = lay && lay.step ? item._formulaStep : item._formulaFixed;
          if (!item._isFx && !item._hasAdj && Math.abs(expVal - num(v)) < 0.005) {
            return `${head}><f>${prevCol}${row}</f></c>`;
          }
        }
        if (typeof v === "number" && Number.isFinite(v)) return `${head}><v>${v}</v></c>`;
        return `${head}/>`;
      }
      // 인비례 경비 금액: 기준금액 × 인비례 대상(Y) 사람의 MM — 내부 계정은 내부 표, 외주 계정은 외주 표. 외화 계정 · 인비례 열이 없는 양식 · 값이 다르면 프로그램 값
      if (only && item && item._ovh && moveF && tRow && lay && lay.base && /^(경비항목|회차경비항목(_\d+)?)\.금액$/.test(only[1])) {
        const tb = lay[item._ovh], v = resolve(only[1], list, item);
        if (tb && !item._ovhFx && typeof v === "number" && Math.abs(Math.round(num(item.기준금액) * num(item._ovhMm)) - v) < 0.5) {
          const f = `ROUND(${lay.base}${tRow}*SUMIF(${tb.col}${tb.row}:${tb.col}${tb.row},"Y",${tb.mm}${tb.row}:${tb.mm}${tb.row}),0)`;
          return `${head}><f>${X.xmlEsc(moveF(f))}</f></c>`;
        }
      }
      const v = only ? resolve(only[1], list, item) : t.replace(PH, (m, k) => asText(resolve(k, list, item)));
      if (v === "" || v === null || v === undefined) return `${head}/>`;
      if (typeof v === "number" && Number.isFinite(v)) return `${head}><v>${v}</v></c>`;
      return `${head} t="inlineStr"><is><t xml:space="preserve">${X.xmlEsc(v)}</t></is></c>`;
    };
    // 시트의 인비례 수식 자리 (양식 좌표): 인비례 열 · MM 열(총MM 칸, 단가변경 양식은 「통합 MM」 열) · 반복 줄 — 내부 · 외주 표마다, 경비 기준금액 열
    const layoutOf = xml => {
      const cells = [];
      (xml.match(CELL) || []).forEach(cXml => {
        const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], ref = /\br="([A-Z]+)(\d+)"/.exec(tag), t = cellText(cXml, (/\st="([^"]*)"/.exec(tag) || [])[1], shared);
        if (ref && t) cells.push({ col: ref[1], row: Number(ref[2]), t: t.trim() });
      });
      const step = cells.some(c => c.t === "통합 MM"), sumCol = (cells.find(c => c.t === "통합 MM") || {}).col;
      const table = kind => {
        const c = cells.find(x => new RegExp(`^\\{\\{\\s*(회차)?${kind}(_\\d+)?\\.인비례\\s*\\}\\}$`).test(x.t));
        if (!c) return null;
        const mmCell = cells.find(x => x.row === c.row && /\.총MM\s*\}\}$/.test(x.t));
        const mm = mmCell ? mmCell.col : step ? sumCol : null;
        return mm ? { col: c.col, row: c.row, mm } : null;
      };
      const b = cells.find(x => /^\{\{\s*(회차)?경비항목(_\d+)?\.기준금액\s*\}\}$/.test(x.t));
      return { step, in: table("내부인력"), ex: table("외주인력"), base: b ? b.col : null };
    };
    // 이 줄이 반복 줄인가: {{목록.이름}} 의 목록이 배열인 자리표시가 있으면 그 목록 이름
    const repeatList = rowXml => {
      for (const cXml of rowXml.match(CELL) || []) {
        const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], t = cellText(cXml, (/\st="([^"]*)"/.exec(tag) || [])[1], shared);
        if (!t) continue;
        for (const m of t.matchAll(PH)) { const a = m[1].split(".")[0]; if (m[1].includes(".") && Array.isArray(vals[a])) return a; }
      }
      return null;
    };

    // 시트 파일 ↔ 시트 이름 (인쇄 영역 · 다른 시트를 가리키는 수식을 옮길 때)
    const wbName = find("xl/workbook.xml"), relName = find("xl/_rels/workbook.xml.rels");
    const rels = {};
    if (relName) (text(relName).match(/<Relationship\b[^>]*>/g) || []).forEach(r => { const id = (/\bId="([^"]+)"/.exec(r) || [])[1], tg = (/\bTarget="([^"]+)"/.exec(r) || [])[1]; if (id && tg) rels[id] = tg.replace(/^\/?xl\//, ""); });
    const sheetOf = {};
    let firstSheetFile = null;
    if (wbName) (text(wbName).match(/<sheet\b[^>]*>/g) || []).forEach((t, idx) => {
      const nm = X.xmlUnesc((/\bname="([^"]*)"/.exec(t) || [])[1] || ""), id = (/\br:id="([^"]+)"/.exec(t) || [])[1];
      if (id && rels[id]) {
        const sf = `xl/${rels[id]}`.toLowerCase();
        sheetOf[sf] = nm;
        if (idx === 0) firstSheetFile = sf;
      }
    });
    const sheetFiles = names.filter(n => /^xl\/worksheets\/[^/]+\.xml$/i.test(n));
    const nameOf = n => sheetOf[n.toLowerCase()] || n;
    const listOf = r => (vals[r] || []).length;

    // 0) 12개월 초과 시 5Tier 월 열 및 검증 시트 동적 확장
    const monthCount = Object.keys(vals).filter(k => /^월\d+$/.test(k) && vals[k] !== "" && vals[k] !== null && vals[k] !== undefined).length;
    const extraMonths = Math.max(0, monthCount - BASE_MONTHS);
    const colShiftOf = {};
    let fiveTierAfterCol = 0;
    if (extraMonths > 0) {
      sheetFiles.forEach(n => {
        const sname = nameOf(n);
        if (sname === CHECK_SHEET) return;
        const xml0 = unshare(text(n));
        const res = expandMonthCols(xml0, extraMonths, shared);
        if (res.afterCol) {
          files[n] = new TextEncoder().encode(res.xml);
          colShiftOf[sname] = { after: res.afterCol, extra: extraMonths };
          fiveTierAfterCol = res.afterCol;
        }
      });
      if (fiveTierAfterCol) {
        const ckFile = sheetFiles.find(n => nameOf(n) === CHECK_SHEET);
        if (ckFile) files[ckFile] = new TextEncoder().encode(expandCheckMonths(text(ckFile), extraMonths, shared, fiveTierAfterCol));
      }
    }

    // 1) 시트마다 반복 줄과 늘어날 줄 수 (다른 시트의 수식이 가리키는 칸을 옮기려면 먼저 모두 알아야 함)
    const growOf = {};
    sheetFiles.forEach(n => {
      const g = [];
      (text(n).match(ROW) || []).forEach(rowXml => { const list = repeatList(rowXml); if (list) g.push([rowNo(rowXml), Math.max(listOf(list), 1) - 1]); });
      growOf[nameOf(n)] = g;
    });
    // 2) 채우기
    sheetFiles.forEach(n => {
      const sname = nameOf(n), grow = growOf[sname];
      quiet = sname === CHECK_SHEET;
      let xml = unshare(text(n));
      lay = layoutOf(xml);
      // 첫 번째 시트(사업개요)만 선택 상태로 강제
      xml = xml.replace(/\s+tabSelected="[01]"/g, "");
      if (firstSheetFile && n.toLowerCase() === firstSheetFile) {
        xml = xml.replace(/<sheetView\b/, '<sheetView tabSelected="1"');
      }
      // 기간 밖의 달: 머리글 칸이 {{월N}} 이고 값이 없으면 그 열을 숨김
      const hide = new Set();
      (xml.match(CELL) || []).forEach(cXml => {
        const tag = /^<c\b[^>]*?\/?>/.exec(cXml)[0], t = cellText(cXml, (/\st="([^"]*)"/.exec(tag) || [])[1], shared);
        const m = t && /^\s*\{\{\s*(월\d+)\s*\}\}\s*$/.exec(t), ref = (/\br="([A-Z]+)\d+"/.exec(tag) || [])[1];
        if (m && ref && has(vals, m[1]) && (vals[m[1]] === "" || vals[m[1]] === null)) hide.add(colNo(ref));
      });
      if (hide.size) xml = hideCols(xml, hide);
      const newRow = newRowOf(grow);
      xml = xml.replace(/<sheetData>([\s\S]*?)<\/sheetData>/, (m, body) => `<sheetData>${body.replace(ROW, rowXml => {
        const r = rowNo(rowXml), list = repeatList(rowXml);
        if (!list) return renumber(rowXml, newRow(r)).replace(CELL, c => fillCell(c, null, null, f => shiftFormula(f, sname, r, 0, growOf), r));
        const items = vals[list].length ? vals[list] : [null];   // 항목이 없으면 빈 줄 하나 (양식의 테두리는 남김)
        return items.map((it, j) => renumber(rowXml, newRow(r) + j).replace(CELL, c => fillCell(c, list, it, f => shiftFormula(f, sname, r, j, growOf), r))).join("");
      })}</sheetData>`);
      const csh = colShiftOf[sname];
      const shiftRef = ref => ref.replace(/(\$?)([A-Z]+)(\$?)(\d+)/g, (m, ca, col, ra, row) => {
        const cn = colNo(col);
        const ncol = csh && cn > csh.after ? colName(cn + csh.extra) : col;
        return `${ca}${ncol}${ra}${newRow(Number(row))}`;
      });
      if (grow.some(([, k]) => k > 0)) {
        // 병합: 반복 줄 안의 병합은 줄마다 복사, 아래 병합은 밀기
        xml = xml.replace(/<mergeCells\b[^>]*>([\s\S]*?)<\/mergeCells>/, (m, body) => {
          const refs = (body.match(/<mergeCell\b[^>]*\bref="([^"]+)"/g) || []).map(t => /ref="([^"]+)"/.exec(t)[1]);
          const out = [];
          refs.forEach(ref => {
            const [a, b] = ref.split(":"), ra = Number(/\d+/.exec(a)[0]), rb = Number(/\d+/.exec(b || a)[0]);
            const g = grow.find(([r]) => r === ra && ra === rb);
            if (g) for (let j = 0; j <= g[1]; j++) out.push(`${a.replace(/\d+/, newRow(ra) + j)}:${(b || a).replace(/\d+/, newRow(ra) + j)}`);
            else {
              const end = grow.find(([r]) => r === rb && ra !== rb);
              out.push(`${a.replace(/\d+/, newRow(ra))}:${(b || a).replace(/\d+/, newRow(rb) + (end ? end[1] : 0))}`);
            }
          });
          return `<mergeCells count="${out.length}">${out.map(r => `<mergeCell ref="${r}"/>`).join("")}</mergeCells>`;
        });
        xml = xml.replace(/<dimension\b[^>]*\/>/, "").replace(/\b(sqref|activeCell)="([^"]+)"/g, (m, k, v) => `${k}="${shiftRef(v)}"`);   // 선택 칸과 선택 범위를 함께 (어긋나면 Excel 이 복구 창을 띄움)
      }
      growOf[sname].shiftRef = shiftRef;
      files[n] = new TextEncoder().encode(xml);
    });
    // 3) 수식 계산 → 수식 칸에 값 · 검증 시트 비교
    const book = {};
    sheetFiles.forEach(n => { book[nameOf(n)] = sheetCells(text(n), shared); });
    const ev = Fm.evaluate(book);
    sheetFiles.forEach(n => {
      const got = ev.values[nameOf(n)];
      if (!got) return;
      files[n] = new TextEncoder().encode(text(n).replace(CELL, cXml => {
        const ref = (/^<c\b[^>]*?\br="([A-Z]+\d+)"/.exec(cXml) || [])[1];
        return ref && has(got, ref) && /<f\b/.test(cXml) ? withValue(cXml, got[ref]) : cXml;
      }));
    });
    const items = [];
    const cs = book[CHECK_SHEET];
    if (cs) Object.keys(cs).filter(ref => /^B\d+$/.test(ref) && cs[ref].f !== undefined).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))).forEach(ref => {
      const row = ref.slice(1), got = (ev.values[CHECK_SHEET] || {})[ref], want = (cs[`C${row}`] || {}).v;
      const name = String((cs[`A${row}`] || {}).v || ref), prog = typeof want === "number" ? want : 0;
      const ok = typeof got === "number" && (want === null || want === undefined || want === "" || typeof want === "number") && near(got, prog);
      items.push({ name, sheet: got === undefined ? null : Fm.isErr(got) ? got.v : got, program: want === undefined ? null : want, ok });
    });
    const check = { items, failed: items.filter(x => !x.ok), problems: ev.problems };
    // 통합 문서: 반복 줄/확장 열로 밀린 시트의 인쇄 영역 · 첫 시트(사업개요) 활성화 · 열 때 수식 다시 계산
    if (wbName) {
      let w = text(wbName);
      w = w.replace(/\s+activeTab="\d+"/g, "").replace(/<workbookView\b/, '<workbookView activeTab="0"');
      w = w.replace(/(<definedName\b[^>]*>)([\s\S]*?)(<\/definedName>)/g, (m, a, body, c) => {
        const val = X.xmlUnesc(body).replace(/('?)([^'!,]+)\1!([^,]+)/g, (mm, q, sh, ref) => (growOf[sh] && growOf[sh].shiftRef ? `${q}${sh}${q}!${growOf[sh].shiftRef(ref)}` : mm));
        return `${a}${X.xmlEsc(val)}${c}`;
      });
      if (/<calcPr\b/.test(w)) w = w.replace(/<calcPr\b([^>]*?)(\/?)>/, (m, a, sl) => `<calcPr${a.replace(/\s+fullCalcOnLoad="[^"]*"/, "")} fullCalcOnLoad="1"${sl}>`);
      else if (/<\/definedNames>/.test(w)) w = w.replace("</definedNames>", `</definedNames><calcPr fullCalcOnLoad="1"/>`);
      else w = w.replace("</sheets>", `</sheets><calcPr fullCalcOnLoad="1"/>`);
      files[wbName] = new TextEncoder().encode(w);
    }
    // 예전 계산 결과 목록(calcChain)은 칸 위치가 바뀌어 맞지 않으므로 뺌 — Excel 이 다시 만듦
    const chain = find("xl/calcChain.xml");
    const keep = names.filter(n => n !== chain);
    if (chain) {
      const ct = find("[Content_Types].xml"), rl = relName;
      if (ct) files[ct] = new TextEncoder().encode(text(ct).replace(/<Override\b[^>]*calcChain[^>]*\/>/, ""));
      if (rl) files[rl] = new TextEncoder().encode(text(rl).replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, ""));
    }
    return { blob: await X.zip(keep.map(n => ({ name: n, data: files[n] }))), used: [...used], unknown: [...unknown], empty: [...empty], check };
  }

  // 출력 파일 이름: <양식 이름>_<프로젝트ID>_<프로젝트명>_<최종작성일 YYYYMMDD>.xlsx
  const clean = s => String(s || "").replace(/[\\/:*?"<>|\r\n\t]+/g, "_").replace(/\s+/g, " ").trim();
  const outName = (templateFile, project, lastSaved) =>
    `${clean(String(templateFile).replace(/\.xlsx$/i, ""))}_${clean(project.project_id)}_${clean(project.project_name)}_${ymd(lastSaved || new Date()).replace(/-/g, "")}.xlsx`;
  // 업로드 양식(프로젝트 올리기)은 보고서 양식 목록에서 뺌
  const isReportTemplate = name => /\.xlsx$/i.test(name) && !/^~\$/.test(name) && !/^project_upload_template/i.test(name);

  PC.Template = { KEYS, values, fill, outName, isReportTemplate, CHECK_SHEET };
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Template;
})(typeof window !== "undefined" ? window : globalThis);
