// =============================================================================
// 작업용 사업검토서 — 프로그램 밖(엑셀)에서 고친 뒤 다시 올리는 파일
//  내려받기 build(project, calc, meta) → 시트 목록 (Xlsx.build), 올리기 read(wb) → 칸 값, plan(project, data) → 바꿀 내용 · 새 프로젝트
//  칸 색: 노랑 = 고쳐도 되는 칸(시트 보호에서 잠금 해제), 회색 = 수식, 진회색 = 프로그램이 관리(올려도 무시)
//  다시 읽을 때는 머리글 이름으로 열을, 인력ID · 경비ID 로 줄을 찾음 — 열 순서가 바뀌거나 모르는 열 · 시트가 있어도 견딤
//  원가의 기준은 프로그램 계산 — 엑셀 수식은 고치는 동안 보는 참고값(검증 시트에서 차이 확인)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { num, isBlank, pyRound, normalizeYm } = PC;

  const FORMAT = "PMHubCost.WorkingReview", SCHEMA = 1;
  const CTYPE = [{ v: "advance", t: "선투자" }, { v: "contract", t: "고객 분할계약" }];   // 사업개요 '분할계약 구분' (Model.CONTRACT_TYPES 와 같은 값, 칸에는 짧은 이름)
  const ctLabel = v => (v === "contract" ? "고객 분할계약" : "선투자");
  const SH = { guide: "안내", info: "사업개요", staff: "원가상세", exp: "경비", phase: "분할계약", pexp: "분할계약_경비", check: "검증", lists: "_목록", meta: "_정보" };
  const HEAD = 4, FIRST = 5, SPARE = 10, MAX_PHASES = 5;
  const YELLOW = "FFF4C2", GRAY = "E8EDF3", DARK = "CBD5E1";
  const ST = {
    in: { fill: YELLOW, border: "light", lock: 0 },
    inMoney: { fill: YELLOW, border: "light", lock: 0, fmt: 3 },
    inDec: { fill: YELLOW, border: "light", lock: 0, fmt: 4 },
    inText: { fill: YELLOW, border: "light", lock: 0, fmt: 49 },
    fx: { fill: GRAY, border: "light", fmt: 3 },
    fxDec: { fill: GRAY, border: "light", fmt: 4 },
    fxPct: { fill: GRAY, border: "light", fmt: "0.0%" },
    fxInt: { fill: GRAY, border: "light", fmt: 3 },
    fxTot: { fill: "E2E8F0", border: "light", fmt: 3, font: { b: 1 } },
    fxIntTot: { fill: "E2E8F0", border: "light", fmt: 3, font: { b: 1 } },
    fxDecTot: { fill: "E2E8F0", border: "light", fmt: 4, font: { b: 1 } },
    fxPctTot: { fill: "E2E8F0", border: "light", fmt: "0.0%", font: { b: 1 } },
    pg: { fill: DARK, border: "light" },
    pgMoney: { fill: DARK, border: "light", fmt: 3 },
    label: "label",
    head: { font: { b: 1, color: "FFFFFF" }, fill: "334155", border: "light", h: "center", v: "center", wrap: 1 },   // 머리글은 두 줄까지 (칸에 잘리지 않게)
    title: { font: { b: 1, sz: 14, color: "0F172A" }, v: "center" },
    note: { font: { color: "475569" }, wrap: 1, v: "top" },
    group: { font: { b: 1, color: "334155" } },
    side: { font: { color: "475569" } }
  };
  // 꾸밈 이름(in · fx · pg …) → 꾸밈 객체. Xlsx 는 head · label 같은 공통 이름만 알아서, 이름 그대로 넘기면 색 · 서식 · 잠금 해제가 빠짐
  const styleOf = s => (typeof s === "string" && ST[s] && typeof ST[s] === "object" ? ST[s] : s);
  const c = (v, s) => ({ v: v === undefined ? "" : v, s: styleOf(s) });
  const f = (formula, s) => ({ f: formula, v: null, s: styleOf(s || "fx") });
  const col = i => PC.Xlsx.colName(i);
  const at = (sheet, ci, r, abs) => `'${sheet}'!${abs ? "$" : ""}${col(ci)}${abs ? "$" : ""}${r}`;
  const KIND = { internal_labor: "내부", external_labor: "외주" };
  const EXP_KIND = { general_expenses: "일반경비", custom_costs: "기타경비" };
  const isPct = e => e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost";
  const expKey = (list, i) => `${list === "general_expenses" ? "G" : "C"}${String(i + 1).padStart(2, "0")}`;
  const dateMode = p => p.date_mode === "date";
  const phStart = (p, ph) => (dateMode(p) && String(ph.start_date || "").length === 10 ? ph.start_date : ph.start_ym || "");
  const phEnd = (p, ph) => (dateMode(p) && String(ph.end_date || "").length === 10 ? ph.end_date : ph.end_ym || "");

  // 인력 한 줄의 단가 3단계 (계산 결과의 달별 단가에서) — 바뀌는 달이 둘을 넘거나 외화 · 최종원가 보정 · 달별 단가가 있으면 프로그램 관리
  function rateInfo(project, row, det, months) {
    const rates = months.map(m => num(((det.calc || {})[m] || {}).rate));
    const steps = [];
    rates.forEach((r, i) => { if (i && r !== rates[i - 1]) steps.push([months[i], r]); });
    const fxOn = project.fx_enabled && row.currency && row.currency !== (project.base_currency || "KRW");
    const why = fxOn ? "외화 단가" : !isBlank(row.manual_final_cost) ? "최종원가 보정"
      : Object.keys(row.monthly_rates || {}).some(k => !isBlank(row.monthly_rates[k])) || Object.keys(row.monthly_amounts || {}).some(k => !isBlank(row.monthly_amounts[k])) ? "달별 단가 · 금액"
      : steps.length > 2 ? "단가 변경 3번 이상" : "";
    return { base: rates[0] || 0, s1: steps[0] || ["", ""], s2: steps[1] || ["", ""], managed: why };
  }

  // ---------------- 내려받기 ----------------
  //  meta: { file, stamp(내려받은 프로젝트의 저장 시각), app_version, downloaded_at }
  function build(project, calc, meta = {}) {
    const p = project, st = p.settings || {}, months = calc.months || [], n = months.length;
    const people = [];
    ["internal_labor", "external_labor"].forEach(list => (p[list] || []).forEach((r, i) => people.push({ list, r, det: calc.details[list][i] || {} })));
    const spare = people.length ? SPARE : SPARE * 2;
    // ----- 목록 (숨김) — 드롭다운
    const L = [
      ["L_kind", "구분", ["내부", "외주"]],
      ["L_grade", "직급 · 등급", [...new Set((st.internal_grades || []).map(g => g.grade).concat(st.external_grades || []))]],
      ["L_vendor", "협력사", [...new Set((st.vendor_rates || []).map(v => v.vendor))]],
      ["L_area", "영역", st.areas || []],
      ["L_system", "시스템", st.systems || []],
      ["L_dept", "부서", st.departments || []],
      ["L_expkind", "경비 구분", ["일반경비", "기타경비"]],
      ["L_yn", "인비례", ["Y", "N"]],
      ["L_account", "경비 계정", (st.expense_accounts || []).filter(a => a.category === "general").map(a => a.account)],
      ["L_ctype", "분할계약 구분", CTYPE.map(x => x.t)]
    ].map(([name, t, vals]) => ({ name, t, vals: vals.map(String).filter(Boolean) }));
    const listRows = Math.max(1, ...L.map(x => x.vals.length));
    const listSheet = { name: SH.lists, hidden: true, rows: [{ cells: L.map(x => c(x.t)) }].concat(Array.from({ length: listRows }, (_, k) => ({ cells: L.map(x => c(x.vals[k] === undefined ? "" : x.vals[k])) }))) };
    const definedNames = L.filter(x => x.vals.length).map((x, k) => ({ name: x.name, formula: `'${SH.lists}'!$${col(L.indexOf(x))}$2:$${col(L.indexOf(x))}$${x.vals.length + 1}` }));
    const has = name => definedNames.some(d => d.name === name);
    const dv = (name, ref) => (has(name) ? { sqref: ref, formula: name } : null);

    // ----- 원가상세: 사람 · 단가 · 달별 MM(입력) · 달별 원가(수식)
    const SC = { id: 0, kind: 1, name: 2, role: 3, area: 4, system: 5, dept: 6, grade: 7, vendor: 8, base: 9, c1: 10, r1: 11, c2: 12, r2: 13, mm: 14, cost: 15, oh: 16, ohKey: 17, note: 18, m0: 19 };
    const cm0 = SC.m0 + n;   // 달별 원가 시작 열
    const staffHead = ["인력ID", "구분", "성명", "역할", "영역", "시스템", "부서", "직급 · 등급", "협력사", "기준단가", "1차 변경월", "1차 단가", "2차 변경월", "2차 단가", "총 MM", "원가", "인비례", "인비례 키", "비고 (프로그램 관리)"].concat(months, months);
    const staffRows = [];
    const lastStaff = FIRST + people.length + spare - 1, staffTotal = lastStaff + 1;
    const staffRow = (x, rIdx) => {
      const r = x ? x.r : {}, ri = x ? rateInfo(p, r, x.det, months) : { base: "", s1: ["", ""], s2: ["", ""], managed: "" };
      const rate = (v, s) => (ri.managed ? c(v, s === "inText" ? "pg" : "pgMoney") : c(v, s));
      const mmCell = m => c(x ? (num((r.mm || {})[m]) || "") : "", "inDec");
      const costCell = (m, k) => (x && ri.managed ? c(pyRound(num(((x.det.calc || {})[m] || {}).cost), 2), "pgMoney")
        : f(`${col(SC.m0 + k)}${rIdx}*IF(AND($${col(SC.c2)}${rIdx}<>"",${col(cm0 + k)}$${HEAD}>=$${col(SC.c2)}${rIdx}),$${col(SC.r2)}${rIdx},IF(AND($${col(SC.c1)}${rIdx}<>"",${col(cm0 + k)}$${HEAD}>=$${col(SC.c1)}${rIdx}),$${col(SC.r1)}${rIdx},$${col(SC.base)}${rIdx}))`));
      return { cells: [
        c(x ? r.staff_id || "" : "", "pg"), c(x ? KIND[x.list] : "", x ? "pg" : "in"), c(r.name || "", "in"), c(r.role || "", "in"), c(r.area || "", "in"), c(r.system || "", "in"), c(r.dept || "", "in"),
        c(r.grade || "", "in"), c(x && x.list === "external_labor" ? r.vendor || "" : "", x && x.list === "internal_labor" ? "pg" : "in"),
        rate(x ? ri.base : "", "inMoney"), rate(ri.s1[0], "inText"), rate(ri.s1[1], "inMoney"), rate(ri.s2[0], "inText"), rate(ri.s2[1], "inMoney"),
        f(`SUM(${col(SC.m0)}${rIdx}:${col(SC.m0 + n - 1)}${rIdx})`, "fxDec"), f(`SUM(${col(cm0)}${rIdx}:${col(cm0 + n - 1)}${rIdx})`),
        c(x ? ((x.list === "external_labor" ? x.r.overhead_eligible !== false : !!x.r.overhead_eligible) ? "Y" : "N") : "", "in"),
        f(`IF(OR(${col(SC.name)}${rIdx}="",${col(SC.oh)}${rIdx}="N"),"",IF(${col(SC.kind)}${rIdx}="외주","외주Y","내부Y"))`, "fx"),
        c(ri.managed ? `${ri.managed} — 원가는 프로그램 값` : "", "pg")
      ].concat(months.map(mmCell), months.map(costCell)) };
    };
    people.forEach((x, k) => staffRows.push(staffRow(x, FIRST + k)));
    for (let k = 0; k < spare; k++) staffRows.push(staffRow(null, FIRST + people.length + k));
    const sumCol = (ci, s) => f(`SUM(${col(ci)}${FIRST}:${col(ci)}${lastStaff})`, s);
    staffRows.push({ cells: [c("", "total"), c("", "total"), c("합계", "total")].concat(Array.from({ length: 11 }, () => c("", "total")), [sumCol(SC.mm, "fxDec"), sumCol(SC.cost), c("", "total"), c("", "total"), c("", "total")], months.map((_, k) => sumCol(SC.m0 + k, "fxDec")), months.map((_, k) => sumCol(cm0 + k))) });
    const staffSheet = {
      name: SH.staff, protect: true, freeze: { x: 3, y: HEAD },
      cols: [9, 6, 10, 10, 10, 10, 10, 10, 11, 12, 9, 12, 9, 12, 8, 14, 7, 9, 22].concat(months.map(() => 7), months.map(() => 12)),
      rows: [
        { cells: [c("원가상세 — 사람마다 한 줄", "title")] },
        { cells: [c("노랑 = 고쳐도 되는 칸 · 회색 = 수식 · 진회색 = 프로그램 관리. 새 사람은 아래 빈 줄에(인력ID 는 비움), 줄을 지우면 그 사람이 지워집니다. 단가를 고치면 그 사람은 '개별단가'가 됩니다. 인비례(Y/N): 인비례 경비를 매길 사람 — 비우면 Y. 일부 달만 빼려면 달을 나눠 두 줄로 넣고 한 줄만 N.", "note")] },
        { cells: Array.from({ length: SC.m0 }, () => c("")).concat([c("달별 MM (입력)", "group")], months.slice(1).map(() => c("")), [c("달별 원가 (수식 — 고치지 않음)", "group")]) },
        { cells: staffHead.map(h => c(h, "head")) }
      ].concat(staffRows),
      validations: [
        dv("L_kind", `${col(SC.kind)}${FIRST + people.length}:${col(SC.kind)}${lastStaff}`),
        dv("L_area", `${col(SC.area)}${FIRST}:${col(SC.area)}${lastStaff}`),
        dv("L_system", `${col(SC.system)}${FIRST}:${col(SC.system)}${lastStaff}`),
        dv("L_dept", `${col(SC.dept)}${FIRST}:${col(SC.dept)}${lastStaff}`),
        dv("L_grade", `${col(SC.grade)}${FIRST}:${col(SC.grade)}${lastStaff}`),
        dv("L_vendor", `${col(SC.vendor)}${FIRST}:${col(SC.vendor)}${lastStaff}`),
        dv("L_yn", `${col(SC.oh)}${FIRST}:${col(SC.oh)}${lastStaff}`)
      ].filter(Boolean)
    };

    // ----- 경비: 일반 · 기타경비 달별 금액 (비율 · 회차별 금액 경비는 프로그램 관리)
    const exps = [];
    ["general_expenses", "custom_costs"].forEach(list => (p[list] || []).forEach((e, i) => exps.push({ list, i, e, det: calc.details[list][i] || {} })));
    const EC = { id: 0, kind: 1, name: 2, dept: 3, mode: 4, total: 5, m0: 6 };
    const lastExp = FIRST + exps.length + SPARE - 1, expTotal = lastExp + 1;
    const expRows = exps.map((x, k) => {
      const rr = FIRST + k, managed = isPct(x.e) || x.e.dist_mode === "by_phase";
      return { cells: [c(expKey(x.list, x.i), "pg"), c(EXP_KIND[x.list], "pg"), c(x.e.name || "", "in"), c(x.e.dept || "", "in"), c((PC.DIST_MODE_LABEL || {})[x.e.dist_mode || "equal_total"] || x.e.dist_mode || "", "pg"),
        f(`SUM(${col(EC.m0)}${rr}:${col(EC.m0 + n - 1)}${rr})`)].concat(months.map(m => { const v = pyRound(num((x.det.calc_monthly || {})[m]), 2); return managed ? c(v, "pgMoney") : c(v || "", "inMoney"); })) };
    });
    for (let k = 0; k < SPARE; k++) { const rr = FIRST + exps.length + k; expRows.push({ cells: [c("", "pg"), c("", "in"), c("", "in"), c("", "in"), c("월별 직접", "pg"), f(`SUM(${col(EC.m0)}${rr}:${col(EC.m0 + n - 1)}${rr})`)].concat(months.map(() => c("", "inMoney"))) }); }
    expRows.push({ cells: [c("", "total"), c("", "total"), c("합계", "total"), c("", "total"), c("", "total"), f(`SUM(${col(EC.total)}${FIRST}:${col(EC.total)}${lastExp})`)].concat(months.map((_, k) => f(`SUM(${col(EC.m0 + k)}${FIRST}:${col(EC.m0 + k)}${lastExp})`))) });
    // 인비례: 계정마다 달별 = 기준금액 × 인비례 인력 MM 합 (원가상세의 인비례 키로 SUMIF) — 외화 계정은 프로그램 값
    const ohs = (calc.details.mm_overheads || []).map(o => ({ o, acc: (st.expense_accounts || [])[o.acc_idx] || {} }));
    const OH0 = expTotal + 4, ohLast = OH0 + Math.max(ohs.length, 1) - 1, ohTotal = ohLast + 1;
    const keyRng = `'${SH.staff}'!$${col(SC.ohKey)}$${FIRST}:$${col(SC.ohKey)}$${lastStaff}`;
    const ohRows = ohs.map(({ o, acc }, k) => {
      const rr = OH0 + k, fxAcc = !!(p.fx_enabled && acc.currency && acc.currency !== (p.base_currency || "KRW"));
      const cells = [c(o.account, "pg"), c(o.category === "mm_internal" ? "내부" : "외주", "pg"), c(num(o.unit_amount), fxAcc ? "pgMoney" : "inMoney"), c("", "pg"), c(fxAcc ? "외화 — 프로그램 값" : "수식", "pg"), f(`SUM(${col(EC.m0)}${rr}:${col(EC.m0 + n - 1)}${rr})`)];
      return { cells: cells.concat(months.map((m, j) => fxAcc ? c(pyRound(num((o.calc_monthly || {})[m]), 2), "pgMoney")
        : f(`$C${rr}*SUMIF(${keyRng},IF($B${rr}="외주","외주Y","내부Y"),'${SH.staff}'!${col(SC.m0 + j)}$${FIRST}:${col(SC.m0 + j)}$${lastStaff})`))) };
    });
    if (!ohRows.length) ohRows.push({ cells: [c("(인비례 계정 없음)", "note")] });
    const expSheet = {
      name: SH.exp, protect: true, freeze: { x: 3, y: HEAD },
      cols: [8, 9, 18, 10, 14, 14].concat(months.map(() => 12)),
      rows: [
        { cells: [c("경비 — 일반경비 · 기타경비의 달별 금액", "title")] },
        { cells: [c("달별 금액을 고치면 그 경비는 '월별 직접'으로 바뀝니다. 비율 · 회차별 금액 경비(진회색)는 프로그램이 계산 — 회차별 금액은 [분할계약_경비] 시트에서. 인비례 경비는 아래 표(수식), 재료비는 프로그램에서.", "note")] },
        { cells: [] },
        { cells: ["경비ID", "구분", "계정 · 항목", "부서 (비우면 공통)", "분배", "합계"].concat(months).map(h => c(h, "head")) }
      ].concat(expRows, [
        { cells: [] },
        { cells: [c("인비례 경비 — 달별 = 기준금액 × 인비례(Y) 인력 MM 합 (수식). 조정은 [원가상세]의 인비례 Y/N · MM 으로. 기준금액을 고치면 프로젝트 기준정보의 계정 기준금액이 바뀝니다.", "group")] },
        { cells: ["인비례 계정", "대상", "기준금액 (/MM)", "", "계산", "합계"].concat(months).map(h => c(h, "head")) }
      ], ohRows, [{ cells: [c("", "total"), c("합계", "total"), c("", "total"), c("", "total"), c("", "total"), ohs.length ? f(`SUM(${col(EC.total)}${OH0}:${col(EC.total)}${ohLast})`) : c(0, "fx")].concat(months.map((_, k) => ohs.length ? f(`SUM(${col(EC.m0 + k)}${OH0}:${col(EC.m0 + k)}${ohLast})`) : c(0, "fx"))) }]),
      validations: [dv("L_expkind", `${col(EC.kind)}${FIRST + exps.length}:${col(EC.kind)}${lastExp}`), dv("L_dept", `${col(EC.dept)}${FIRST}:${col(EC.dept)}${lastExp}`)].filter(Boolean)
    };

    // ----- 분할계약_경비: 경비 × 회차 금액 (고치면 그 경비는 '회차별 금액')
    const phases = (p.phases || []).slice(0, MAX_PHASES), P = phases.length;
    const pexpList = exps.filter(x => !isPct(x.e));
    const PE = { id: 0, kind: 1, name: 2, total: 3, p0: 4 };
    const lastPexp = FIRST + pexpList.length - 1, pexpTotal = lastPexp + 1;
    const pexpRows = pexpList.map((x, k) => {
      const rr = FIRST + k, amts = x.e.dist_mode === "by_phase" ? phases.map((_, j) => pyRound(num((x.e.phase_amounts || [])[j]), 2)) : PC.Calc.phaseAmountsOf(p, x.det.calc_monthly || {});
      return { cells: [c(expKey(x.list, x.i), "pg"), c(EXP_KIND[x.list], "pg"), c(x.e.name || "", "pg"), f(`SUMIF('${SH.exp}'!$A$${FIRST}:$A$${lastExp},A${rr},'${SH.exp}'!$${col(EC.total)}$${FIRST}:$${col(EC.total)}$${lastExp})`)]
        .concat(phases.map((_, j) => c(amts[j] || 0, "inMoney")), [f(`SUM(${col(PE.p0)}${rr}:${col(PE.p0 + Math.max(P, 1) - 1)}${rr})`), f(`${col(PE.total)}${rr}-${col(PE.p0 + P)}${rr}`)]) };
    });
    if (pexpList.length) pexpRows.push({ cells: [c("", "total"), c("", "total"), c("합계", "total"), f(`SUM(D${FIRST}:D${lastPexp})`)].concat(phases.map((_, j) => f(`SUM(${col(PE.p0 + j)}${FIRST}:${col(PE.p0 + j)}${lastPexp})`)), [f(`SUM(${col(PE.p0 + P)}${FIRST}:${col(PE.p0 + P)}${lastPexp})`), f(`SUM(${col(PE.p0 + P + 1)}${FIRST}:${col(PE.p0 + P + 1)}${lastPexp})`)]) });
    const pexpSheet = {
      name: SH.pexp, protect: true, freeze: { x: 3, y: HEAD },
      cols: [8, 9, 18, 14].concat(phases.map(() => 14), [14, 12]),
      rows: [
        { cells: [c("분할계약_경비 — 경비 × 회차 금액", "title")] },
        { cells: [c(P ? "회차 칸을 고치면 그 경비는 '회차별 금액'으로 바뀌고 회차 달에 똑같이 나뉩니다 ([경비] 시트의 달별 금액보다 우선). 차이가 0 이 아니면 경비 합계가 회차 합으로 바뀝니다." : "분할계약 회차가 없습니다 — [분할계약] 시트에 회차를 넣고 올린 뒤 다시 내려받으면 이 표가 생깁니다.", "note")] },
        { cells: [] },
        { cells: ["경비ID", "구분", "계정 · 항목", "경비 합계"].concat(phases.map((_, j) => `${j + 1}회차`), ["회차 합", "차이"]).map(h => c(h, "head")) }
      ].concat(pexpRows)
    };

    // ----- 분할계약 통합: 회차 기간 · 몫 · 매출(입력), 인건비 = 달별 원가 × 회차 몫(수식), 경비 = 분할계약_경비
    const PH = { no: 0, title: 1, start: 2, end: 3, share: 4, rev: 5, ovr: 6, labor: 7, exp: 8, other: 9, cost: 10, profit: 11, rate: 12 };
    const wHead = FIRST + MAX_PHASES + 2, wLabor = wHead + 1, wOh = wHead + 2, w0 = wHead + 3, M0 = 2;   // 월별 몫 표: 머리 · 달 인건비 · 회차별 몫
    const lastM = col(M0 + n - 1);
    const phRows = Array.from({ length: MAX_PHASES }, (_, i) => {
      const ph = phases[i], rr = FIRST + i;
      return { cells: [
        c(i + 1, "pg"), c(ph ? ph.title || "" : "", "in"), c(ph ? phStart(p, ph) : "", "inText"), c(ph ? phEnd(p, ph) : "", "inText"), c(ph && !isBlank(ph.end_share) ? num(ph.end_share) : "", "inDec"),
        c(ph ? num(ph.revenue) || "" : "", "inMoney"), c(ph && !isBlank(ph.override_cost) ? num(ph.override_cost) : "", "inMoney"),
        f(`SUMPRODUCT($${col(M0)}$${wLabor}:$${lastM}$${wLabor},${col(M0)}${w0 + i}:${lastM}${w0 + i})`),
        f(`${P && pexpList.length && i < P ? `'${SH.pexp}'!${col(PE.p0 + i)}${pexpTotal}+` : ""}SUMPRODUCT($${col(M0)}$${wOh}:$${lastM}$${wOh},${col(M0)}${w0 + i}:${lastM}${w0 + i})`),
        c(0, "pgMoney"),
        f(`IF(${col(PH.ovr)}${rr}<>"",${col(PH.ovr)}${rr},${col(PH.labor)}${rr}+${col(PH.exp)}${rr}+${col(PH.other)}${rr})`),
        f(`${col(PH.rev)}${rr}-${col(PH.cost)}${rr}`), f(`IF(${col(PH.rev)}${rr}>0,${col(PH.profit)}${rr}/${col(PH.rev)}${rr},0)`, "fxPct")
      ] };
    });
    const weight = (i, k) => {
      const m = `${col(M0 + k)}$${wHead}`, S = `$${col(PH.start)}$${FIRST + i}`, E = `$${col(PH.end)}$${FIRST + i}`, SHr = `$${col(PH.share)}$${FIRST + i}`;
      const prev = i ? `IF(AND(${m}=LEFT(${S},7),$${col(PH.end)}$${FIRST + i - 1}<>"",${m}=LEFT($${col(PH.end)}$${FIRST + i - 1},7),$${col(PH.share)}$${FIRST + i - 1}<>""),1-$${col(PH.share)}$${FIRST + i - 1},1)` : "1";
      return f(`IF(OR(${S}="",${E}=""),0,IF(AND(${m}>=LEFT(${S},7),${m}<=LEFT(${E},7)),IF(AND(${m}=LEFT(${E},7),${SHr}<>""),${SHr},${prev}),0))`, "fxDec");
    };
    const phSheet = {
      name: SH.phase, protect: true, freeze: { x: 2, y: HEAD },
      cols: [6, 14, 12, 12, 9, 15, 14, 15, 14, 14, 15, 15, 9].concat(months.slice(13).map(() => 10)),
      rows: [
        { cells: [c("분할계약 통합", "title")] },
        { cells: [c(`시작 · 종료는 ${dateMode(p) ? "일자(2026-03-10)" : "월(2026-03)"}로. 끝 달 몫(0~1): 다음 회차와 같은 달에 끝나면 그 달의 이 회차 몫(나머지는 다음 회차), 마지막 회차가 프로젝트보다 먼저 끝나면 그 달의 몫(나머지는 미배정). 별도 원가를 넣으면 그 금액이 회차 원가. 경비 = 분할계약_경비 + 인비례(수식), 기타 원가 = 재료비 · OT · 비율 경비 (프로그램 값).`, "note")] },
        { cells: [] },
        { cells: ["회차", "제목", "시작", "종료", "끝 달 몫", "매출", "별도 원가", "인건비", "경비 (인비례 포함)", "기타 원가", "원가", "이익", "이익률"].map(h => c(h, "head")) }
      ].concat(phRows, [
        { cells: [] },
        { cells: [c("달별 회차 몫 (수식 — 회차 기간 · 끝 달 몫으로 계산)", "group")] },
        { cells: [c("", "head"), c("", "head")].concat(months.map(m => c(m, "head"))) },
        { cells: [c("달 인건비", "label"), c("", "label")].concat(months.map((_, k) => f(`'${SH.staff}'!${col(cm0 + k)}${staffTotal}`))) },
        { cells: [c("달 인비례", "label"), c("", "label")].concat(months.map((_, k) => f(`'${SH.exp}'!${col(EC.m0 + k)}${ohTotal}`))) }
      ], Array.from({ length: MAX_PHASES }, (_, i) => ({ cells: [c(`${i + 1}회차`, "label"), c("", "label")].concat(months.map((_, k) => weight(i, k))) })))
    };
    // 달 인건비 표가 시작 열(M0)부터: 위 회차 표와 열을 같이 쓰므로 너비는 회차 표 기준

    // ----- 사업개요
    const b = calc.summary.breakdown || {};
    const infoRows = [
      ["프로젝트 ID", c(p.project_id || "", "pg")], ["프로젝트명", c(p.project_name || "", "in")], ["고객사", c(p.client_name || "", "in")], ["PM", c(p.pm_name || "", "in")], ["영업대표", c(p.sales_rep || "", "in")],
      ["시작", c(p.start_date || "", "inText")], ["종료", c(p.end_date || "", "inText")], ["계약 매출", c(num(p.contract_revenue), "inMoney")],
      ["분할계약 구분", c(ctLabel(p.contract_type), "in")]
    ];
    const R0 = 4, iRev = R0 + 7, iCost = R0 + infoRows.length + 2;
    const costRows = [
      ["내부 인건비", f(`SUMIF('${SH.staff}'!$B$${FIRST}:$B$${lastStaff},"내부",'${SH.staff}'!$${col(SC.cost)}$${FIRST}:$${col(SC.cost)}$${lastStaff})`)],
      ["외주 인건비", f(`SUMIF('${SH.staff}'!$B$${FIRST}:$B$${lastStaff},"외주",'${SH.staff}'!$${col(SC.cost)}$${FIRST}:$${col(SC.cost)}$${lastStaff})`)],
      ["OT비용", c(pyRound(num(b.ot_cost), 2), "pgMoney")],
      ["인비례 경비", f(`'${SH.exp}'!${col(EC.total)}${ohTotal}`)],
      ["재료비", c(pyRound(num(b.material), 2), "pgMoney")],
      ["일반 · 기타경비", f(`'${SH.exp}'!${col(EC.total)}${expTotal}`)]
    ];
    const iSum = iCost + costRows.length;
    const infoSheet = {
      name: SH.info, protect: true, freeze: false, cols: [18, 30],
      validations: [dv("L_ctype", `B${R0 + infoRows.findIndex(([l]) => l === "분할계약 구분")}`)].filter(Boolean),
      rows: [
        { cells: [c("사업개요", "title")] },
        { cells: [c("노랑 칸만 고칩니다. 원가는 시트 수식으로 본 참고값 — 올리면 프로그램이 다시 계산합니다.", "note")] },
        { cells: [] }
      ].concat(infoRows.map(([l, v]) => ({ cells: [c(l, "label"), v] })), [{ cells: [] }], [{ cells: [c("원가 (참고)", "group")] }],
        costRows.map(([l, v]) => ({ cells: [c(l, "label"), v] })), [
          { cells: [c("총 원가", "label"), f(`SUM(B${iCost}:B${iSum - 1})`)] },
          { cells: [c("이익", "label"), f(`B${iRev}-B${iSum}`)] },
          { cells: [c("이익률", "label"), f(`IF(B${iRev}>0,B${iSum + 1}/B${iRev},0)`, "fxPct")] }
        ])
    };

    // 투입 통계 (사업개요 오른쪽 D~J열, 원가상세 수식 — 사람을 고치면 같이 바뀜. 올릴 때는 읽지 않음)
    {
      const rng = ci => `'${SH.staff}'!$${col(ci)}$${FIRST}:$${col(ci)}$${lastStaff}`;
      const put = (r, ci, cell) => { const row = infoSheet.rows[r - 1] || (infoSheet.rows[r - 1] = { cells: [] }); while (row.cells.length < ci) row.cells.push(c("")); row.cells[ci] = cell; };
      const D = 3, H0 = R0;   // 머리글 줄 = 프로젝트 ID 줄
      put(H0 - 1, D, c("투입 통계 (원가상세 수식 — 참고)", "group"));
      ["구분", "인원", "총 MM", "MM 비중", "인비례 대상 인원", "인비례 대상 MM", "인건비"].forEach((h, k) => put(H0, D + k, c(h, "head")));
      [["내부", "내부Y"], ["외주", "외주Y"]].forEach(([k, key], j) => {
        const r = H0 + 1 + j;
        put(r, D, c(k, "label"));
        put(r, D + 1, f(`COUNTIF(${rng(SC.kind)},"${k}")`, "fxInt"));
        put(r, D + 2, f(`SUMIF(${rng(SC.kind)},"${k}",${rng(SC.mm)})`, "fxDec"));
        put(r, D + 3, f(`IF(${col(D + 2)}${H0 + 3}>0,${col(D + 2)}${r}/${col(D + 2)}${H0 + 3},0)`, "fxPct"));
        put(r, D + 4, f(`COUNTIF(${rng(SC.ohKey)},"${key}")`, "fxInt"));
        put(r, D + 5, f(`SUMIF(${rng(SC.ohKey)},"${key}",${rng(SC.mm)})`, "fxDec"));
        put(r, D + 6, f(`SUMIF(${rng(SC.kind)},"${k}",${rng(SC.cost)})`));
      });
      const T = H0 + 3;
      put(T, D, c("합계", "total"));
      [[1, "fxIntTot"], [2, "fxDecTot"], [3, "fxPctTot"], [4, "fxIntTot"], [5, "fxDecTot"], [6, "fxTot"]].forEach(([k, st]) =>
        put(T, D + k, f(k === 3 ? `IF(${col(D + 2)}${T}>0,1,0)` : `SUM(${col(D + k)}${H0 + 1}:${col(D + k)}${H0 + 2})`, st)));
      put(T + 2, D, c("· 인비례 대상 = 원가상세의 인비례가 Y(비우면 Y)인 사람", "side"));
      put(T + 3, D, c("· 인비례 경비 = 대상 MM × 계정 기준금액 ([경비] 시트 아래 표)", "side"));
    }

    // ----- 검증: 엑셀 수식 값 vs 프로그램 값 (내려받을 때)
    const chk = [
      ["내부 인건비", `'${SH.info}'!B${iCost}`, num(b.internal_labor) - num(b.ot_cost)],   // 프로그램의 내부 인건비에는 OT 가 들어 있음
      ["외주 인건비", `'${SH.info}'!B${iCost + 1}`, num(b.external_labor)],
      ["인비례 경비", `'${SH.info}'!B${iCost + 3}`, num(b.internal_overhead) + num(b.external_overhead)],
      ["일반 · 기타경비", `'${SH.info}'!B${iCost + 5}`, num(b.general_expense) + num(b.custom_cost)],
      ["총 원가", `'${SH.info}'!B${iSum}`, num(calc.summary.total_cost)]
    ].concat(phases.map((ph, i) => [`${i + 1}회차 원가`, `'${SH.phase}'!${col(PH.cost)}${FIRST + i}`, num(((calc.phases || [])[i] || {}).cost)]));
    const checkSheet = {
      name: SH.check, protect: true, cols: [18, 16, 16, 12],
      rows: [{ cells: ["항목", "엑셀 (수식)", "프로그램 (내려받을 때)", "차이"].map(h => c(h, "head")) }]
        .concat(chk.map(([l, ref, v], k) => ({ cells: [c(l, "label"), f(ref), c(pyRound(v, 2), "pgMoney"), f(`B${k + 2}-C${k + 2}`)] })),
          [{ cells: [] }, { cells: [c("차이가 나면 프로그램 값이 기준입니다. 회차 원가는 경계 달 금액을 원 단위로 나누는 차이(몇 원)가 날 수 있습니다.", "note")] }])
    };

    // ----- 안내 · 정보(숨김)
    const guide = {
      name: SH.guide, freeze: false, cols: [4, 110],
      rows: [
        { cells: [c(""), c(`작업용 사업검토서 — ${p.project_id || ""} ${p.project_name || ""}`, "title")] },
        { cells: [] },
        { cells: [c("", ST.in), c("고쳐도 되는 칸 (시트를 보호해도 고칠 수 있음)")] },
        { cells: [c("", ST.fx), c("수식 칸 — 고치지 않습니다")] },
        { cells: [c("", ST.pg), c("프로그램이 관리하는 칸 — 고쳐도 올릴 때 무시합니다")] },
        { cells: [] },
        ...[
          "1. 이 파일은 프로그램 밖에서 투입 계획 · 경비 · 분할계약을 고친 뒤 다시 올리기 위한 파일입니다. 결재용 사업검토서는 [사업검토서 > 보고용]으로 따로 만듭니다.",
          "2. 원본은 프로젝트 파일입니다. 이 엑셀은 '변경 요청서'이고, PM 이 프로그램의 [엑셀 열기]로 올려 미리보기를 보고 반영합니다. 반영 전 자료는 버전 '엑셀 반영 전'으로 자동 저장됩니다.",
          "3. 사람 · 경비 더하기: 표 아래의 빈 줄(노랑)에 씁니다. ID 칸은 비워 둡니다. 빈 줄이 모자라면 [검토 > 시트 보호 해제] 뒤, 마지막 빈 줄을 복사해 그 위에 [복사한 셀 삽입]으로 늘립니다.",
          "4. 지우기: 그 줄을 통째로 지우면(행 삭제) 올릴 때 그 사람 · 경비가 지워집니다. 줄을 지우는 대신 MM 을 0 으로 두어도 됩니다.",
          "5. 직급 · 영역 · 부서 · 협력사 · 경비 구분은 목록에서 고릅니다. 목록에 없는 값은 올릴 때 저장 확인 창에서 비우거나 기준정보에 더합니다.",
          "6. 단가를 고친 사람은 '개별단가'가 되어 이후 [최신 기준단가 불러오기]에서 기본으로 빠집니다.",
          "7. 인력ID · 경비ID · 구분(이미 있는 줄)은 고치지 않습니다 — 올릴 때 이것으로 줄을 찾습니다. 열 순서를 바꾸거나 열을 더해도 머리글 이름이 같으면 읽습니다.",
          "8. 내려받은 뒤 프로그램에서 프로젝트를 다시 저장했다면, 올릴 때 알려 줍니다 (그 사이 바뀐 내용이 덮일 수 있음).",
          "9. 시트 보호는 암호가 없습니다. 실수로 수식을 고치지 않게 하는 장치이며 [검토 > 시트 보호 해제]로 풀 수 있습니다."
        ].map(t => ({ cells: [c(""), c(t, "wrap")] }))
      ]
    };
    const metaSheet = {
      name: SH.meta, hidden: true,
      rows: [["format", FORMAT], ["schema", SCHEMA], ["project_id", p.project_id || ""], ["file", meta.file || ""], ["stamp", meta.stamp || ""], ["app_version", meta.app_version || ""], ["downloaded_at", meta.downloaded_at || ""], ["date_mode", p.date_mode || "month"], ["months", months.join(",")], ["phases", P]]
        .map(([k, v]) => ({ cells: [c(k), c(v)] }))
    };
    const out = [guide, infoSheet, staffSheet, expSheet, phSheet, pexpSheet, checkSheet, listSheet, metaSheet];
    out.definedNames = definedNames;
    fillValues(out);
    // 기타 원가 = 프로그램 회차 원가 − 시트의 인건비 · 경비 (OT · 재료비 · 비율 경비 등) — 시트 값을 본 뒤 채우고 다시 계산
    phases.forEach((ph, i) => {
      const cells = phSheet.rows[FIRST - 1 + i].cells, cp = (calc.phases || [])[i] || {};
      cells[PH.other].v = pyRound(num(cp.calc_cost) - num(cells[PH.labor].v) - num(cells[PH.exp].v), 2);
    });
    fillValues(out);
    out.forEach(polish);
    return out;
  }

  // ---------------- 보기 좋게 (열 너비 · 머리글 높이 · 안내문 줄바꿈) ----------------
  //  열 너비 = 머리글 · 값이 잘리지 않는 너비 (한글 2칸, 머리글은 두 줄까지), 안내문은 표 너비만큼 칸을 합쳐 줄바꿈
  const textW = t => [...String(t)].reduce((a, ch) => a + (ch.codePointAt(0) >= 0x1100 ? 1.9 : 1.05), 0);
  function shownText(x) {
    const v = x && typeof x === "object" ? x.v : x;
    if (v === null || v === undefined || v === "") return "";
    if (typeof v !== "number") return String(v);
    const fmt = x && x.s && typeof x.s === "object" ? x.s.fmt : 3;
    if (fmt === 4) return v.toFixed(2);
    if (fmt === "0.0%") return `${(v * 100).toFixed(1)}%`;
    return Math.round(v).toLocaleString("en-US");
  }
  function polish(sh) {
    if (sh.hidden || !sh.rows) return;
    const rows = sh.rows, nCols = Math.max(0, ...rows.map(r => ((r && r.cells) || []).length));
    const isNote = r => r && r.cells && r.cells[0] && r.cells[0].s === ST.note && r.cells.slice(1).every(x => !x || x.v === "" || x.v === undefined);
    const headAt = rows.findIndex(r => r && r.cells && r.cells.some(x => x && x.s === ST.head));
    const w = Array.from({ length: nCols }, (_, i) => (sh.cols || [])[i] || 8);
    rows.forEach((r, ri) => {
      if (!r || !r.cells || isNote(r) || (headAt >= 0 && ri < headAt)) return;
      const cellsN = r.cells.filter(x => x && x.v !== "" && x.v !== undefined).length;
      if (cellsN < 2) return;   // 제목 · 묶음 글 한 칸은 옆 칸으로 넘쳐 보임
      r.cells.forEach((x, ci) => {
        if (!x || x.s === ST.side || (x.s && typeof x.s === "object" && x.s.wrap && x.s !== ST.head)) return;
        const t = shownText(x); if (!t) return;
        const need = x.s === ST.head && textW(t) > 10 ? Math.ceil(textW(t) / 2) + 1 : textW(t);
        w[ci] = Math.max(w[ci], Math.min(Math.ceil(need + 2), 40));
      });
    });
    sh.cols = w;
    rows.forEach(r => { if (r && r.cells && r.cells.some(x => x && x.s === ST.head)) r.ht = 32; });
    if (rows[0] && rows[0].cells && rows[0].cells[0] && rows[0].cells[0].s === ST.title) rows[0].ht = 24;
    rows.forEach(r => {
      if (!isNote(r)) return;
      let last = 0, width = w[0] || 8;   // 안내문: 표 너비(최대 약 120칸)만큼 합침
      while (last + 1 < nCols && width < 120) { last++; width += w[last]; }
      if (last > 0) r.merge = [0, last];
      const lines = Math.max(1, Math.ceil(textW(r.cells[0].v) / Math.max(width - 2, 10)));
      r.ht = Math.max(16, lines * 15 + 3);
    });
  }

  // 수식 칸에 미리 계산한 값 (파일을 열자마자 보이게 — 열 때 Excel 이 다시 계산)
  function fillValues(list) {
    const book = {}, refs = [];
    list.forEach(sh => {
      const cells = book[sh.name] = {};
      (sh.rows || []).forEach((row, ri) => ((row && row.cells) || []).forEach((x, ci) => {
        if (!x) return;
        const ref = col(ci) + (ri + 1);
        if (x.f) { cells[ref] = { f: x.f, v: null }; refs.push([sh.name, ref, x]); }
        else if (x.v !== "" && x.v !== undefined && x.v !== null) cells[ref] = { v: x.v };
      }));
    });
    const ev = PC.Formula.evaluate(book);
    refs.forEach(([sh, ref, x]) => { const v = (ev.values[sh] || {})[ref]; x.v = typeof v === "number" ? pyRound(v, 6) : typeof v === "string" ? v : 0; });
    return ev.problems;
  }

  // ---------------- 올리기 ----------------
  const isBook = wb => !!(wb && wb.sheet && wb.sheet(SH.meta) && String(((wb.sheet(SH.meta).rows || [])[0] || [])[1] || "") === FORMAT);
  const txt = v => (v === null || v === undefined ? "" : String(v).trim());
  // 엑셀이 날짜로 바꾼 칸(일련번호) → 2026-03-10
  const dateText = v => {
    if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return d.toISOString().slice(0, 10); }
    return txt(v);
  };
  const numOrBlank = v => (txt(v) === "" ? "" : num(v));
  // 머리글 줄(첫 칸 = key)을 찾아 { head: {이름: 열}, rows: [[...]] } — 합계 줄 전까지, 빈 줄은 건너뜀
  function table(sheet, key, months) {
    const rows = (sheet && sheet.rows) || [];
    const hi = rows.findIndex(r => txt((r || [])[0]) === key);
    if (hi < 0) return null;
    const head = {}, monthCols = [];
    (rows[hi] || []).forEach((h, i) => {
      const t = txt(h);
      if (/^\d{4}-\d{2}$/.test(t)) { if (!monthCols.some(x => x[0] === t)) monthCols.push([t, i]); }
      else if (t && head[t] === undefined) head[t] = i;
    });
    const out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      if (r.some(v => txt(v) === "합계") && !txt(r[0])) break;
      if (!r.some(v => txt(v) !== "")) continue;
      out.push(r);
    }
    return { head, months: monthCols.filter(([m]) => !months.length || months.includes(m)), rows: out };
  }
  function read(wb) {
    const meta = {};
    ((wb.sheet(SH.meta) || {}).rows || []).forEach(r => { if (r && txt(r[0])) meta[txt(r[0])] = r[1]; });
    const months = txt(meta.months) ? txt(meta.months).split(",") : [];
    const info = {};
    ((wb.sheet(SH.info) || {}).rows || []).forEach(r => { if (r && txt(r[0])) info[txt(r[0])] = r[1]; });
    return { meta, info, months, staff: table(wb.sheet(SH.staff), "인력ID", months), exp: table(wb.sheet(SH.exp), "경비ID", months), oh: table(wb.sheet(SH.exp), "인비례 계정", months), phase: table(wb.sheet(SH.phase), "회차", []), pexp: table(wb.sheet(SH.pexp), "경비ID", []) };
  }

  // 올린 칸 → 바꿀 내용. project 는 그대로 두고 next(새 자료)와 changes · warnings 를 돌려줌
  //  o.stamp: 지금 프로젝트의 저장 시각 (내려받을 때와 다르면 알림), o.calc: 지금 계산 결과
  function plan(project, data, o = {}) {
    const p = project, next = PC.clone(p), changes = [], warnings = [];
    const add = (area, kind, text) => changes.push({ area, kind, text });
    if (txt(data.meta.project_id) && txt(data.meta.project_id) !== txt(p.project_id)) warnings.push(`다른 프로젝트(${txt(data.meta.project_id)})에서 내려받은 파일입니다.`);
    if (o.stamp && txt(data.meta.stamp) && txt(data.meta.stamp) !== txt(o.stamp)) warnings.push(`내려받은 뒤(${txt(data.meta.downloaded_at)}) 프로젝트가 다시 저장되었습니다 — 그 사이 바뀐 내용이 이 파일 값으로 덮일 수 있습니다.`);
    const calc = o.calc || PC.Calc.calculateProjectCost(p, p.settings);
    const months = data.months.length ? data.months : calc.months;

    // 사업개요
    // 분할계약 구분 (선투자 · 고객 분할계약 — 프로젝트 하나)
    if ("분할계약 구분" in data.info) {
      const raw = txt(data.info["분할계약 구분"]), hit = CTYPE.find(x => x.t === raw || x.v === raw || x.t.startsWith(raw));
      const cur = next.contract_type === "contract" ? "contract" : "advance";
      if (raw && !hit) warnings.push(`분할계약 구분 '${raw}' 을(를) 알 수 없어 그대로 둡니다 (선투자 · 고객 분할계약 중 하나).`);
      else if (hit && hit.v !== cur) { next.contract_type = hit.v; add("개요", "change", `분할계약 구분: ${ctLabel(cur)} → ${hit.t}`); }
    }
    const IF = [["프로젝트명", "project_name"], ["고객사", "client_name"], ["PM", "pm_name"], ["영업대표", "sales_rep"], ["시작", "start_date"], ["종료", "end_date"], ["계약 매출", "contract_revenue", true]];
    IF.forEach(([label, key, isNum]) => {
      if (!(label in data.info)) return;
      const v = isNum ? num(data.info[label]) : (key === "start_date" || key === "end_date" ? dateText(data.info[label]) : txt(data.info[label]));
      const cur = isNum ? num(p[key]) : txt(p[key]);
      if (v !== cur && !(isNum && Math.abs(v - cur) < 0.5)) { next[key] = v; add("개요", "change", `${label}: ${cur === "" ? "(빈칸)" : isNum ? PC.won(cur) : cur} → ${v === "" ? "(빈칸)" : isNum ? PC.won(v) : v}`); }
    });
    if (next.start_date !== p.start_date || next.end_date !== p.end_date) warnings.push("프로젝트 기간이 바뀌었습니다 — 기간 밖 달의 MM · 경비는 계산에서 빠집니다.");

    // 원가상세 (사람)
    const S = data.staff;
    if (S) {
      const h = S.head, g = (r, k) => (h[k] === undefined ? undefined : r[h[k]]);
      const byId = new Map();
      ["internal_labor", "external_labor"].forEach(list => (next[list] || []).forEach((r, i) => byId.set(txt(r.staff_id), { list, r, det: calc.details[list][i] || {} })));
      const seen = new Set();
      const FIELDS = [["성명", "name"], ["역할", "role"], ["영역", "area"], ["시스템", "system"], ["부서", "dept"], ["직급 · 등급", "grade"], ["협력사", "vendor"]];
      S.rows.forEach(r => {
        const id = txt(g(r, "인력ID")), name = txt(g(r, "성명"));
        let hit = id ? byId.get(id) : null;
        if (id && !hit) warnings.push(`모르는 인력ID ${id} (${name}) — 새 사람으로 더합니다.`);
        if (!hit) {
          if (!name) return;
          const kind = txt(g(r, "구분"));
          if (!kind) warnings.push(`${name}: 구분이 비어 내부 인력으로 더합니다.`);
          const list = kind === "외주" ? "external_labor" : "internal_labor";
          const row = { name, mm: {}, overhead_eligible: true };
          next[list] = (next[list] || []).concat([row]);
          hit = { list, r: row, det: null, isNew: true };
        }
        seen.add(hit.r);
        const diffs = [];
        FIELDS.forEach(([label, key]) => {
          if (h[label] === undefined || (key === "vendor" && hit.list === "internal_labor")) return;
          const v = txt(g(r, label));
          if (v !== txt(hit.r[key])) { if (!hit.isNew) diffs.push(`${label} ${txt(hit.r[key]) || "-"} → ${v || "-"}`); hit.r[key] = v; }
        });
        if (h["인비례"] !== undefined) {
          const yn = txt(g(r, "인비례")).toUpperCase(), on = yn !== "N";
          const cur = hit.list === "external_labor" ? hit.r.overhead_eligible !== false : !!hit.r.overhead_eligible;
          if (on !== cur) { if (!hit.isNew) diffs.push(`인비례 ${cur ? "Y" : "N"} → ${on ? "Y" : "N"}`); hit.r.overhead_eligible = on; }
        }
        // 달별 MM
        let mmChanged = 0;
        S.months.forEach(([m, ci]) => {
          const v = pyRound(num(r[ci]), 2), cur = pyRound(num((hit.r.mm || {})[m]), 2);
          if (v !== cur) { hit.r.mm = Object.assign({}, hit.r.mm, { [m]: v }); mmChanged++; if (!hit.isNew && diffs.length < 6) diffs.push(`${m} MM ${cur} → ${v}`); }
        });
        if (mmChanged) hit.r.target_mm = pyRound(Object.values(hit.r.mm || {}).reduce((a, v) => a + num(v), 0), 2);
        // 단가 (프로그램 관리 줄은 무시)
        const managed = txt(g(r, "비고 (프로그램 관리)"));
        if (!managed && h["기준단가"] !== undefined) {
          const want = { base: num(g(r, "기준단가")), chg1_ym: normalizeYm(dateText(g(r, "1차 변경월")), ""), chg1_rate: numOrBlank(g(r, "1차 단가")), chg2_ym: normalizeYm(dateText(g(r, "2차 변경월")), ""), chg2_rate: numOrBlank(g(r, "2차 단가")) };
          const now = hit.det ? rateInfo(p, hit.r, hit.det, calc.months) : null;
          const same = now && num(now.base) === want.base && (now.s1[0] || "") === want.chg1_ym && (now.s1[0] ? num(now.s1[1]) : "") === (want.chg1_ym ? num(want.chg1_rate) : "") && (now.s2[0] || "") === want.chg2_ym && (now.s2[0] ? num(now.s2[1]) : "") === (want.chg2_ym ? num(want.chg2_rate) : "");
          if (!same && (want.base || !hit.isNew)) {
            hit.r.rate_snapshot = Object.assign({}, want, { chg1_rate: want.chg1_ym ? want.chg1_rate : "", chg2_rate: want.chg2_ym ? want.chg2_rate : "" });
            hit.r.rate_overridden = true;
            if (hit.list === "external_labor") hit.r.custom_rate = want.base;
            else hit.r.base_rate = want.base;
            if (!hit.isNew) diffs.push(`단가 → 개별단가 ${PC.won(want.base)}${want.chg1_ym ? ` · ${want.chg1_ym} ${PC.won(want.chg1_rate)}` : ""}${want.chg2_ym ? ` · ${want.chg2_ym} ${PC.won(want.chg2_rate)}` : ""}`);
          }
        }
        if (hit.isNew) add("인력", "add", `${KIND[hit.list]} ${name} 추가 (${pyRound(Object.values(hit.r.mm || {}).reduce((a, v) => a + num(v), 0), 2)} MM)`);
        else if (diffs.length) add("인력", "change", `${hit.r.name}: ${diffs.join(", ")}${mmChanged > 6 ? ` 외 ${mmChanged - 6}개월` : ""}`);
      });
      ["internal_labor", "external_labor"].forEach(list => {
        const gone = (next[list] || []).filter(r => !seen.has(r));
        gone.forEach(r => add("인력", "remove", `${KIND[list]} ${r.name || r.staff_id} 삭제`));
        next[list] = (next[list] || []).filter(r => seen.has(r));
      });
      PC.Model.ensureStaffIds(next);
    }

    // 경비 · 분할계약_경비
    const E = data.exp, PEX = data.pexp;
    const keyed = new Map();
    ["general_expenses", "custom_costs"].forEach(list => (next[list] || []).forEach((e, i) => keyed.set(expKey(list, i), { list, e, det: calc.details[list][i] || {} })));
    const keepExp = new Set();
    if (E) {
      const h = E.head, g = (r, k) => (h[k] === undefined ? undefined : r[h[k]]);
      E.rows.forEach(r => {
        const id = txt(g(r, "경비ID")), name = txt(g(r, "계정 · 항목"));
        let hit = id ? keyed.get(id) : null;
        if (id && !hit) warnings.push(`모르는 경비ID ${id} (${name}) — 새 경비로 더합니다.`);
        const monthly = {};
        E.months.forEach(([m, ci]) => { const v = pyRound(num(r[ci]), 2); if (v) monthly[m] = v; });
        if (!hit) {
          if (!name) return;
          const list = txt(g(r, "구분")) === "기타경비" ? "custom_costs" : "general_expenses";
          const e = { name, dept: txt(g(r, "부서 (비우면 공통)")), dist_mode: "manual", total_input: 0, unit_input: 0, rate_input: 0, monthly, memo: "" };
          next[list] = (next[list] || []).concat([e]);
          keepExp.add(e);
          add("경비", "add", `${EXP_KIND[list]} ${name} 추가 (${PC.won(Object.values(monthly).reduce((a, v) => a + v, 0))})`);
          return;
        }
        keepExp.add(hit.e);
        const diffs = [];
        if (name !== txt(hit.e.name)) { diffs.push(`이름 ${txt(hit.e.name)} → ${name}`); hit.e.name = name; }
        const dept = txt(g(r, "부서 (비우면 공통)"));
        if (h["부서 (비우면 공통)"] !== undefined && dept !== txt(hit.e.dept)) { diffs.push(`부서 ${txt(hit.e.dept) || "공통"} → ${dept || "공통"}`); hit.e.dept = dept; }
        if (!isPct(hit.e) && hit.e.dist_mode !== "by_phase") {
          const cur = hit.det.calc_monthly || {};
          const moved = E.months.some(([m]) => Math.abs(num(monthly[m]) - num(cur[m])) >= 0.5);
          if (moved) { hit.e.dist_mode = "manual"; hit.e.monthly = monthly; diffs.push(`달별 금액 ${PC.won(Object.values(cur).reduce((a, v) => a + num(v), 0))} → ${PC.won(Object.values(monthly).reduce((a, v) => a + v, 0))} (월별 직접)`); hit.monthsMoved = true; }
        }
        if (diffs.length) add("경비", "change", `${hit.e.name}: ${diffs.join(", ")}`);
      });
    }
    if (PEX && (p.phases || []).length) {
      const h = PEX.head, P = Math.min(MAX_PHASES, (p.phases || []).length);
      PEX.rows.forEach(r => {
        const hit = keyed.get(txt(r[h["경비ID"]]));
        if (!hit || isPct(hit.e) || (E && !keepExp.has(hit.e))) return;
        const amts = Array.from({ length: P }, (_, j) => (h[`${j + 1}회차`] === undefined ? null : pyRound(num(r[h[`${j + 1}회차`]]), 2)));
        if (amts.some(v => v === null)) return;
        const cur = hit.e.dist_mode === "by_phase" ? Array.from({ length: P }, (_, j) => pyRound(num((hit.e.phase_amounts || [])[j]), 2)) : PC.Calc.phaseAmountsOf(p, hit.det.calc_monthly || {});
        if (amts.every((v, j) => Math.abs(v - num(cur[j])) < 0.5)) return;
        if (hit.monthsMoved) {
          // 회차 칸이 새 달별 금액의 회차 몫과 같으면(달별 금액을 고치고 회차 표를 그에 맞춘 파일 — 예: IOSTAR-PM Prism 시뮬레이션) 달별 금액 그대로
          const fromMonthly = PC.Calc.phaseAmountsOf(p, hit.e.monthly || {});
          if (amts.every((v, j) => Math.abs(v - num(fromMonthly[j])) < 1)) return;
          warnings.push(`${hit.e.name}: 달별 금액과 회차 금액을 모두 고쳤습니다 — 회차 금액을 씁니다.`);
        }
        hit.e.dist_mode = "by_phase"; hit.e.phase_amounts = amts;
        add("경비", "change", `${hit.e.name}: 회차별 금액 ${amts.map((v, j) => `${j + 1}회차 ${PC.won(v)}`).join(" · ")}`);
      });
    }
    if (E) ["general_expenses", "custom_costs"].forEach(list => {
      (next[list] || []).filter(e => !keepExp.has(e)).forEach(e => add("경비", "remove", `${EXP_KIND[list]} ${e.name} 삭제`));
      next[list] = (next[list] || []).filter(e => keepExp.has(e));
    });

    // 인비례 계정 기준금액 (외화 계정 · 모르는 계정은 무시)
    if (data.oh) {
      const h = data.oh.head, accs = (next.settings || {}).expense_accounts || [];
      data.oh.rows.forEach(r => {
        const name = txt(r[h["인비례 계정"]]), cat = txt(r[h["대상"]]) === "외주" ? "mm_external" : "mm_internal";
        const acc = accs.find(a => a && a.category === cat && txt(a.account) === name);
        if (!acc || (p.fx_enabled && acc.currency && acc.currency !== (p.base_currency || "KRW")) || h["기준금액 (/MM)"] === undefined) return;
        const v = num(r[h["기준금액 (/MM)"]]);
        if (Math.abs(v - num(acc.unit_amount)) >= 0.5) { add("인비례", "change", `${name} 기준금액 ${PC.won(acc.unit_amount)} → ${PC.won(v)} (이 프로젝트 기준정보)`); acc.unit_amount = v; }
      });
    }

    // 분할계약 회차
    const PHT = data.phase;
    if (PHT) {
      const h = PHT.head, g = (r, k) => (h[k] === undefined ? undefined : r[h[k]]);
      const rows = PHT.rows.filter(r => /^\d+$/.test(txt(g(r, "회차")))).slice(0, MAX_PHASES);
      const list = [];
      rows.forEach((r, i) => {
        const S0 = dateText(g(r, "시작")), E0 = dateText(g(r, "종료"));
        const title = txt(g(r, "제목")), rev = num(g(r, "매출"));
        if (!S0 && !E0 && !title && !rev) return;
        const old = (p.phases || [])[list.length], ph = PC.clone(old || { title: "", revenue: 0, override_cost: "", dept_revenue: {} });
        ph.title = title;
        ph.start_ym = normalizeYm(S0, ""); ph.end_ym = normalizeYm(E0, "");
        if (dateMode(p)) { ph.start_date = S0.length === 10 ? S0 : ph.start_ym ? `${ph.start_ym}-01` : ""; ph.end_date = E0.length === 10 ? E0 : ph.end_ym ? PC.lastDayYm(ph.end_ym) : ""; }
        const sh = numOrBlank(g(r, "끝 달 몫"));
        ph.end_share = sh === "" ? "" : Math.min(1, Math.max(0, pyRound(sh, 2)));
        ph.revenue = rev;
        ph.override_cost = numOrBlank(g(r, "별도 원가"));
        const d = [];
        if (!old) d.push(`추가 ${phStart(p, ph)} ~ ${phEnd(p, ph)}`);
        else {
          if (txt(old.title) !== ph.title) d.push(`제목 ${txt(old.title) || "-"} → ${ph.title || "-"}`);
          if (phStart(p, old) !== phStart(p, ph) || phEnd(p, old) !== phEnd(p, ph)) d.push(`기간 ${phStart(p, old)}~${phEnd(p, old)} → ${phStart(p, ph)}~${phEnd(p, ph)}`);
          if (txt(old.end_share) !== txt(ph.end_share)) d.push(`끝 달 몫 ${txt(old.end_share) || "-"} → ${txt(ph.end_share) || "-"}`);
          if (Math.abs(num(old.revenue) - ph.revenue) >= 0.5) d.push(`매출 ${PC.won(old.revenue)} → ${PC.won(ph.revenue)}`);
          if (txt(old.override_cost) !== txt(ph.override_cost)) d.push(`별도 원가 ${txt(old.override_cost) || "-"} → ${txt(ph.override_cost) || "-"}`);
        }
        if (d.length) add("분할계약", old ? "change" : "add", `${list.length + 1}회차: ${d.join(", ")}`);
        list.push(ph);
      });
      (p.phases || []).slice(list.length).forEach((ph, k) => add("분할계약", "remove", `${list.length + k + 1}회차 삭제 (${phStart(p, ph)} ~ ${phEnd(p, ph)})`));
      if (list.length < (p.phases || []).length) ["general_expenses", "custom_costs"].forEach(l => (next[l] || []).forEach(e => { if (e.dist_mode === "by_phase") e.phase_amounts = (e.phase_amounts || []).slice(0, list.length); }));
      next.phases = list;
    }
    return { next, changes, warnings };
  }

  PC.Working = { build, read, plan, isBook, fillValues, SH, FORMAT };
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Working;
})(typeof window !== "undefined" ? window : globalThis);
