// =============================================================================
// 엑셀 파일의 시트 구성 — 원본 v4 와 같은 시트 이름 · 열 (원본 프로그램 · 사람이 Excel 로 열어 봐도 같게)
//  프로젝트: 01_Project_Info … 08_Versions, 99_Audit_Log, State_Master(숨김 — 다시 불러올 때 쓰는 원본 자료; 구버전 State_JSON 읽기 폴백 지원)
//   + 여러 프로젝트를 쌓아 보는 통합용 시트 (00_Export_Meta, 11_ … 15_) — 행마다 프로젝트 ID, 한 줄 = 한 건(세로로 긴 표)
//     기준정보(직급 · 업체 · 단가 …)는 해마다 · 프로젝트마다 다를 수 있어 그 프로젝트가 쓴 값을 그대로 담음
//     읽을 때는 쓰지 않음 (다시 불러오기는 State_Master 1차 / State_JSON 2차 폴백) — 형식: docs/DATA_MODEL.md「통합용 시트」
//  기준정보: Overhead_Config · Internal_Grades · External_Grades · External_Rates · Expense_Accounts, Master_JSON(숨김)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || require("./util.js");
  const X = PC.Xlsx || require("./xlsx.js");
  const { num, nowText } = PC;
  const AUDIT_KEEP = 300;   // 저장 이력은 최근 300줄만 (파일이 끝없이 커지지 않게)

  const head = cells => ({ cells, style: "head" });
  const catName = c => ((PC.Model.CATEGORIES.find(x => x.v === c) || {}).t || c || "일반경비");
  const textHeight = PC.textHeight;
  const widths = (n, w = 16, first) => Array.from({ length: n }, (_, i) => (i === 0 && first ? first : w));

  function projectSheets(project, calc, auditRows) {
    const s = calc.summary, b = s.breakdown, months = calc.months || [], st = project.settings || {};
    const fxRateTxt = project.fx_enabled
      ? (Object.entries(project.fx_rates || {}).filter(([, v]) => num(v) > 0).map(([k, v]) => `${k}=${num(v)}`).join(", ") || "기본환율")
      : "";
    const info = [
      ["프로젝트 ID", project.project_id], ["프로젝트명", project.project_name], ["고객사", project.client_name], ["프로젝트 PM", project.pm_name],
      ["영업대표", project.sales_rep], ["프로젝트 Type", project.project_type || ""], ["시작일/월", project.start_date || project.start_ym], ["종료일/월", project.end_date || project.end_ym],
      ["외화 사용", project.fx_enabled ? "Y" : "N"], ["기본 통화", project.base_currency || "KRW"],
      ...(project.fx_enabled ? [["적용 환율", fxRateTxt]] : []),
      ["프로젝트 설명", { v: project.description || "", s: "wrap" }, textHeight(project.description, 46)],
      ["계약 매출(원)", s.revenue], ["총 원가(원)", s.total_cost], ["예상 이익(원)", s.profit], ["예상 이익률(%)", { v: s.margin_rate, s: "dec" }],
      ["목표 허들(%)", { v: s.hurdle_rate, s: "dec" }], ["허들 대비(%p)", { v: s.hurdle_gap, s: s.hurdle_met ? "ok" : "warn" }],
      ...(s.internal_ratio && s.internal_ratio.target > 0 ? [["최소 내부인력 비율(%)", { v: s.internal_ratio.target, s: "dec" }], ["내부인력 비율(%)", { v: s.internal_ratio.actual, s: s.internal_ratio.met ? "ok" : "warn" }]] : []),
      ["내부 인건비(원)", b.internal_labor], ["OT비용(원)", b.ot_cost || 0], ["외주 인건비(원)", b.external_labor], ["재료비(원)", b.material || 0], ["일반 경비(원)", b.general_expense],
      ["내부 인비례경비(원)", b.internal_overhead], ["외주 인비례경비(원)", b.external_overhead], ["기타 비용(원)", b.custom_cost]
    ].map(([k, v, ht]) => ({ cells: [{ v: k, s: "label" }, v === undefined || v === null ? "" : v], ht }));

    const settingsRows = [
      ...(st.internal_grades || []).map(g => ["내부등급", g.grade || "", "기준단가", num(g.rate)]),
      ...(st.internal_grades || []).flatMap(g => PC.Calc.rateSteps(g).map(([ym, v], i) => ["내부등급단가변경", g.grade || "", `${i + 1}차 ${ym}`, v])),
      ...(st.external_grades || []).map(g => ["외주등급", String(g), "등급목록", ""]),
      ...(st.vendor_rates || []).map(r => ["외주업체단가", r.vendor || "", r.grade || "", num(r.rate)]),
      ...(st.vendor_rates || []).flatMap(r => PC.Calc.rateSteps(r).map(([ym, v], i) => ["외주업체단가변경", `${r.vendor || ""} ${r.grade || ""}`, `${i + 1}차 ${ym}`, v])),
      ...(st.areas || []).map(a => ["영역", String(a), "", ""]),
      ...(st.systems || []).map(a => ["시스템", String(a), "", ""]),
      ...(st.work_sites || []).map(a => ["근무지", String(a), "제안단가가중치(%)", PC.Calc.siteRateFactor(st, a)]),
      ...(st.proposal_roles || []).flatMap(r => (st.proposal_levels || []).map(l => ["제안단가", r.role || "", l, num((r.rates || {})[l])])),
      ...(st.approvers || []).map((a, i) => ["결재자", ["기안(PM)", "검토", "사업팀장", "영업팀장", "본부장"][i] || `결재${i + 1}`, "", String(a || "")]),
      ...(st.departments || []).map(a => ["부서", String(a), "부서매출", num((project.dept_revenue || {})[a])]),
      ...(project.phases || []).flatMap((ph, i) => (st.departments || []).filter(a => num((ph.dept_revenue || {})[a])).map(a => ["회차부서매출", `${i + 1}차 ${ph.title || ""}`, String(a), num(ph.dept_revenue[a])])),
      ...(st.expense_accounts || []).map(a => ["경비계정", a.account || "", catName(a.category), PC.Model.isMmCategory(a.category) ? num(a.unit_amount) : a.desc || ""])
    ].map(cells => ({ cells }));

    const d = calc.details;
    const internal = d.internal_labor.map(m => {
      return { cells: [m.name || "", m.role || "", m.area || "", m.system || "", m.dept || "", m.prop_role || "", m.prop_level || "", m.site || "", m.tech_grade || "", m.grade || "", num(m.base_rate), m.overhead_eligible ? "Y" : "N", { v: m.total_mm, s: "dec" },
        ...months.map(mo => ({ v: m.calc[mo].mm, s: "dec" })), m.total_cost, String(m.emp_id || "")] };
    });
    const external = d.external_labor.map(e => ({ cells: [e.name || "", e.role || "", e.area || "", e.system || "", e.dept || "", e.prop_role || "", e.prop_level || "", e.site || "", e.vendor || "", e.grade || "", e.default_rate, e.applied_rate, { v: e.total_mm, s: "dec" },
      ...months.map(mo => ({ v: e.calc[mo].mm, s: "dec" })), e.total_cost, String(e.emp_id || "")] }));
    const expIn = e => (e.dist_mode === "manual" || e.dist_mode === "by_phase" ? "" : e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost" ? `${num(e.rate_input)}%` : e.dist_mode === "fill_all" ? num(e.unit_input) : num(e.total_input));
    const expenses = [
      ...d.general_expenses.map(e => ["일반경비", e.name || "", e.dist_mode || "", expIn(e), ...months.map(m => e.calc_monthly[m]), e.total_cost, e.dept || ""]),
      ...(d.mm_overheads || []).map(o => [o.category === "mm_internal" ? "인비례(내부)" : "인비례(외주)", o.account, "MM×기준금액", o.unit_amount, ...months.map(m => o.calc_monthly[m]), o.total_cost]),
      ...(d.materials || []).map(x => ["재료비", `${x.category || ""} ${x.content || ""}`.trim(), x.dist_mode || "equal_total", x.dist_mode === "manual" ? "" : num(x.amount), ...months.map(m => x.calc_monthly[m]), x.total_cost, ""]),
      ...d.custom_costs.map(e => ["기타경비", e.name || "", e.dist_mode || "", expIn(e), ...months.map(m => e.calc_monthly[m]), e.total_cost, e.dept || ""])
    ].map(cells => ({ cells }));
    const phases = calc.phases.map(p => ({ cells: [p.phase_no, p.title, p.start_ym, p.end_ym, p.revenue, p.cost, { v: p.margin_rate, s: "dec" }, p.cum_revenue, p.cum_cost, p.rem_revenue, p.rem_cost, p.internal_labor, p.external_labor, p.expense] }));
    const est = calc.estimate;
    const estimate = [
      { cells: [{ v: "견적번호", s: "label" }, est.estimate_no, { v: "견적일자", s: "label" }, est.estimate_date, { v: "매출적용여부", s: "label" }, est.applied_to_revenue ? "Y" : "N"] },
      head(["항목명", "규격/등급", "수량(MM)", "단가", "금액", "비고"]),
      ...est.labor.map(l => ({ cells: [`인건비 · ${l.role || "?"}${l.site ? ` (${l.site})` : ""}`, l.level || "", { v: l.mm, s: "dec" }, l.applied_rate, l.amount, l.memo || ""] })),
      ...est.items.map(it => ({ cells: [it.item_name || "", it.no_discount ? `${it.spec || ""} [할인제외]`.trim() : (it.spec || ""), { v: it.qty, s: "dec" }, it.unit_price, it.amount, it.memo || ""] })),
      { cells: ["합계 (인건비 + 기타)", "", "", "", est.subtotal, ""], style: "total" },
      ...(est.fixed_items_total > 0 ? [{ cells: ["할인 대상 합계", "", "", "", est.discountable_subtotal, ""] }] : []),
      { cells: [`1차 할인 (${est.discount_rate}%)`, "", "", "", -est.discount1, ""] },
      ...(est.discount2_rate > 0 || est.discount2 > 0 ? [{ cells: [`구매 견적 할인 (${est.discount2_rate}%)`, "", "", "", -est.discount2, ""] }] : []),
      { cells: [`절사 (${est.round_unit > 1 ? `${est.round_unit.toLocaleString("ko-KR")}원 단위` : "없음"})`, "", "", "", -est.truncation, ""] },
      ...(est.fixed_items_total > 0 ? [{ cells: ["비할인 고정비 합산", "", "", "", est.fixed_items_total, ""] }] : []),
      { cells: ["견적 금액", "", "", "", est.supply_total, ""], style: "total" }
    ];
    const audit = [head(["일시", "작업자", "프로젝트ID", "계약매출", "총원가", "이익률(%)"]),
      ...(auditRows || []).slice(-(AUDIT_KEEP - 1)).map(r => ({ cells: r })),
      { cells: [nowText(), "local_user", project.project_id || "", s.revenue, s.total_cost, { v: s.margin_rate, s: "dec" }] }];

    // 버전(기준선) 요약 — 자료 전체는 State_Master 의 versions 에 (화면 [버전] 탭과 동일하게 normalize 후 계산)
    const versions = [head(["번호", "이름", "저장일시", "메모", "계약매출", "총원가", "이익률(%)"]),
      ...(project.versions || []).map(v => {
        const normV = PC.Model && PC.Model.normalize ? PC.Model.normalize(PC.clone(v.data || {}), st) : (v.data || {});
        const vs = PC.Calc.calculateProjectCost(normV, st).summary;
        return { cells: [v.no, v.name || "", v.saved_at || "", { v: v.memo || "", s: "wrap" }, vs.revenue, vs.total_cost, { v: vs.margin_rate, s: "dec" }] };
      })];
    const mHead = months.map(m => m);
    return [
      { name: "01_Project_Info", cols: [22, 48], rows: [head(["항목", "내용"]), ...info] },
      { name: "02_Project_Settings", cols: widths(4, 22), rows: [head(["구분", "항목1(업체/등급/키)", "항목2(등급/유형)", "값(단가/비율/설명)"]), ...settingsRows] },
      { name: "03_Internal_Labor", cols: widths(15 + months.length), rows: [head(["성명", "역할", "영역", "시스템", "부서", "제안직무", "제안등급", "근무지", "기술등급", "직급", "기준단가", "인비례포함", "총MM", ...mHead, "합계금액", "사번"]), ...internal] },
      { name: "04_External_Labor", cols: widths(15 + months.length), rows: [head(["성명/구분", "역할", "영역", "시스템", "부서", "제안직무", "제안등급", "근무지", "외주업체", "등급", "기준단가", "적용단가", "총MM", ...mHead, "합계금액", "사번/ID"]), ...external] },
      { name: "05_Expenses", cols: widths(6 + months.length), rows: [head(["구분", "경비계정/항목", "분배방식", "입력금액", ...mHead, "합계금액", "부서(비우면 공통)"]), ...expenses] },
      { name: "06_Phases", cols: widths(14), rows: [head(["회차", "구분", "시작월", "종료월", "회차매출", "회차원가", "회차이익률(%)", "누적매출", "누적원가", "잔여매출", "잔여원가", "내부인건비", "외주인건비", "경비"]), ...phases] },
      { name: "07_Estimate", cols: widths(6, 18), freeze: false, rows: estimate },
      { name: "08_Versions", cols: [8, 16, 20, 40, 16, 16, 12], freeze: false, rows: versions },
      { name: "99_Audit_Log", cols: [20, 12, 16, 16, 16, 12], rows: audit },
      ...integrationSheets(project, calc),
      { name: "State_Master", hidden: true, rows: X.jsonRows(project) }
    ];
  }

  // ---------- 통합용 시트 ----------
  //  값은 calc 결과를 옮겨 적기만 함 (합계 · 비율은 calc.js). 열 이름 · 순서를 바꾸면 SCHEMA 를 올리고 DATA_MODEL.md 를 고침
  const SCHEMA = "1.5";
  const cell = v => (v === undefined || v === null ? "" : v);
  function integrationSheets(project, calc) {
    const pid = project.project_id || "", st = project.settings || {}, mv = st.master_version || {};
    const s = calc.summary, b = s.breakdown, months = calc.months || [], d = calc.details;
    const dec = v => ({ v: num(v), s: "dec" });
    const kinds = PC.Calc.staffStats(calc, { by: "kind" }).rows;
    const kind = k => kinds.find(g => g.key === k) || { total_mm: 0, people: 0 };
    const dept = PC.Calc.deptSummary(project, calc);
    const vers = project.versions || [], lastVer = vers[vers.length - 1] || {};

    const meta = [
      ["format", "PMHubCost.Project"], ["schema_version", SCHEMA], ["app_version", PC.VERSION || ""], ["exported_at", nowText()],
      ["project_id", pid], ["master_name", mv.name || ""], ["master_date", mv.date || ""], ["currency", project.base_currency || "KRW"], ["fx_enabled", project.fx_enabled ? "Y" : "N"], ["scenarios_count", (project.scenarios || []).length], ["mm_unit", "MM (1인 1개월)"],
      ["first_month", months[0] || ""], ["last_month", months[months.length - 1] || ""],
      ["11_Summary", "프로젝트 1건 = 1줄: 기간 · 매출 · 원가 구성 · 이익률 · MM · 인원"],
      ["12_Ref_Master", "이 프로젝트가 쓴 기준정보 (직급 · 기술등급 · 업체 단가 · 제안 단가 · 부서 · 영역 · 시스템 · 근무지 · 경비 계정)"],
      ["13_Staff_Monthly", "인력 × 월: MM · 그 달 단가 · 금액, 인력의 업체 · 등급 · 부서 등 (프로젝트ID + 인력ID = 인력 한 줄, 사번/ID = 같은 사람)"],
      ["emp_id_rule", "사번/ID 가 비었던 줄은 임시 ID '<project_id>-I01'(내부) · '<project_id>-E01'(외주) — 다른 프로젝트와 겹치지 않음. 이 모양의 값은 프로젝트 사이에 같은 사람으로 묶지 말 것"],
      ["14_Cost_Monthly", "원가 구분 × 항목 × 월 금액 — 모두 더하면 총 원가 (인건비 줄은 인력ID)"],
      ["15_Dept_PnL", "부서별 매출 · 원가 · 이익 (공통경비 배분 포함)"]
    ].map(([k, v]) => ({ cells: [{ v: k, s: "label" }, v] }));

    const sumCols = [
      ["프로젝트ID", pid], ["프로젝트명", project.project_name || ""], ["고객사", project.client_name || ""], ["사업유형", project.project_type || ""],
      ["PM", project.pm_name || ""], ["영업대표", project.sales_rep || ""], ["시작월", months[0] || ""], ["종료월", months[months.length - 1] || ""], ["개월수", months.length],
      ["계약매출", s.revenue], ["총원가", s.total_cost], ["이익", s.profit], ["이익률(%)", dec(s.margin_rate)], ["허들(%)", dec(s.hurdle_rate)], ["허들대비(%p)", dec(s.hurdle_gap)], ["허들충족", s.hurdle_met ? "Y" : "N"],
      ["내부인건비", b.internal_labor], ["OT비용", b.ot_cost || 0], ["외주인건비", b.external_labor], ["재료비", b.material || 0], ["일반경비", b.general_expense],
      ["인비례(내부)", b.internal_overhead], ["인비례(외주)", b.external_overhead], ["기타경비", b.custom_cost],
      ["내부MM", dec(kind("내부").total_mm)], ["외주MM", dec(kind("외주").total_mm)], ["내부인원", kind("내부").people], ["외주인원", kind("외주").people],
      ["견적금액", calc.estimate ? calc.estimate.supply_total : ""], ["회차수", (calc.phases || []).length],
      ["버전수", vers.length], ["최근버전", lastVer.name || ""], ["최근버전일시", lastVer.saved_at || ""],
      ["최소내부비율(%)", dec(s.internal_ratio ? s.internal_ratio.target : 0)], ["내부인력비율(%)", dec(s.internal_ratio ? s.internal_ratio.actual : 0)], ["내부비율충족", !s.internal_ratio || s.internal_ratio.met ? "Y" : "N"],
      ["PR할인율(%)", dec(calc.estimate ? calc.estimate.discount_rate : 0)], ["구매할인율(%)", dec(calc.estimate ? calc.estimate.discount2_rate : 0)], ["비할인고정비", calc.estimate ? calc.estimate.fixed_items_total : 0],
      ["기준정보이름", mv.name || ""], ["기준정보일자", mv.date || ""], ["부서", (st.departments || []).join(", ")], ["저장일시", nowText()], ["외화사용", project.fx_enabled ? "Y" : "N"], ["기준통화", project.base_currency || "KRW"], ["시나리오수", (project.scenarios || []).length]
    ];

    // 기준정보: 구분 · 이름 · 등급/세부 · 단가 · 1차 변경월 · 1차 단가 · 2차 변경월 · 2차 단가 · 순서 · 비고 (변경은 계산에 쓰는 것만 — Calc.rateSteps)
    const ref = [];
    const R = (kindName, name, sub, rate, i, note, row) => {
      const steps = row ? PC.Calc.rateSteps(row) : [], at = k => steps[k] || ["", ""];
      ref.push({ cells: [pid, mv.name || "", kindName, cell(name), cell(sub), cell(rate), at(0)[0], cell(at(0)[1]), at(1)[0], cell(at(1)[1]), i + 1, cell(note)] });
    };
    (st.internal_grades || []).forEach((g, i) => R("내부직급", g.grade, "", num(g.rate), i, "", g));
    (st.external_grades || []).forEach((g, i) => R("기술등급", g, "", "", i, ""));
    (st.vendor_rates || []).forEach((r, i) => R("외주업체단가", r.vendor, r.grade, num(r.rate), i, "", r));
    let pi = 0;
    (st.proposal_roles || []).forEach(r => (st.proposal_levels || []).forEach(l => R("제안단가", r.role, l, num((r.rates || {})[l]), pi++, "")));
    (st.departments || []).forEach((a, i) => R("부서", a, "", "", i, ""));
    (st.areas || []).forEach((a, i) => R("영역", a, "", "", i, ""));
    (st.systems || []).forEach((a, i) => R("시스템", a, "", "", i, ""));
    (st.work_sites || []).forEach((a, i) => R("근무지", a, "가중치(%)", PC.Calc.siteRateFactor(st, a), i, ""));
    (st.expense_accounts || []).forEach((a, i) => R("경비계정", a.account, catName(a.category), PC.Model.isMmCategory(a.category) ? num(a.unit_amount) : "", i, a.desc || ""));

    const staff = [];
    [["내부", d.internal_labor], ["외주", d.external_labor]].forEach(([k, list]) => list.forEach(r => months.forEach(m => {
      const c = r.calc[m] || {};
      if (!num(c.mm) && !num(c.cost)) return;
      staff.push({ cells: [pid, r.staff_id || "", String(r.emp_id || ""), m, k, r.name || "", r.role || "", r.area || "", r.system || "", r.dept || "", r.site || "", r.prop_role || "", r.prop_level || "",
        k === "내부" ? r.grade || "" : "", k === "내부" ? r.tech_grade || "" : r.grade || "", k === "외주" ? r.vendor || "" : "", dec(c.mm), num(c.rate), num(c.cost), r.currency || project.base_currency || "KRW", (k === "외주" && r.monthly_amounts && !PC.isBlank(r.monthly_amounts[m])) ? "Y" : ""] });
    })));

    const cost = [];
    const C = (group, item, deptName, monthly, sid) => months.forEach(m => { const v = num((monthly || {})[m]); if (v) cost.push({ cells: [pid, m, group, item || "", sid || "", deptName || "", v] }); });
    const costOf = r => Object.fromEntries(months.map(m => [m, (r.calc[m] || {}).cost]));
    d.internal_labor.forEach(r => C("내부인건비", r.name, r.dept, costOf(r), r.staff_id));
    C("OT비용", "OT", "", d.ot_monthly);
    d.external_labor.forEach(r => C("외주인건비", r.name, r.dept, costOf(r), r.staff_id));
    (d.mm_overheads || []).forEach(o => C(o.category === "mm_internal" ? "인비례(내부)" : "인비례(외주)", o.account, "", o.calc_monthly));
    (d.materials || []).forEach(x => C("재료비", `${x.category || ""} ${x.content || ""}`.trim(), "", x.calc_monthly));
    d.general_expenses.forEach(e => C("일반경비", e.name, e.dept, e.calc_monthly));
    d.custom_costs.forEach(e => C("기타경비", e.name, e.dept, e.calc_monthly));

    const pnl = dept.rows.map(g => ({ cells: [pid, g.dept, g.revenue, g.internal_labor, g.external_labor, g.overhead, g.expense, g.common, g.cost, g.profit, dec(g.margin_rate), dec(g.mm), g.people] }));

    return [
      { name: "00_Export_Meta", cols: [20, 70], freeze: false, rows: [head(["key", "value"]), ...meta] },
      { name: "11_Summary", cols: widths(sumCols.length, 14), rows: [head(sumCols.map(c => c[0])), { cells: sumCols.map(c => cell(c[1])) }] },
      { name: "12_Ref_Master", cols: [16, 20, 14, 18, 14, 14, 11, 14, 11, 14, 8, 30], rows: [head(["프로젝트ID", "기준정보이름", "구분", "이름", "등급/세부", "단가", "1차변경월", "1차단가", "2차변경월", "2차단가", "순서", "비고"]), ...ref] },
      { name: "13_Staff_Monthly", cols: widths(21, 12), rows: [head(["프로젝트ID", "인력ID", "사번/ID", "연월", "내부/외주", "성명", "역할", "영역", "시스템", "부서", "근무지", "제안직무", "제안등급", "직급", "기술등급", "외주업체", "MM", "단가", "금액", "통화", "수기월액"]), ...staff] },
      { name: "14_Cost_Monthly", cols: [16, 10, 14, 24, 10, 14, 16], rows: [head(["프로젝트ID", "연월", "원가구분", "항목", "인력ID", "부서", "금액"]), ...cost] },
      { name: "15_Dept_PnL", cols: widths(13, 14), rows: [head(["프로젝트ID", "부서", "매출", "내부인건비", "외주인건비", "인비례경비", "경비", "공통경비배분", "원가", "이익", "이익률(%)", "MM", "인원"]), ...pnl] }
    ];
  }

  // 저장한 파일의 이전 이력 (머리 줄 제외)
  const auditRowsOf = wb => { const sh = wb && wb.sheet("99_Audit_Log"); return sh ? sh.rows.slice(1).filter(r => r && r.length && r[0] !== "") : []; };

  // 마스터 파일: 전사 공통 목록만 (금액 없음) — 사람이 보는 시트 + Master_JSON(숨김)
  function masterSheets(settings) {
    const st = PC.Model.masterOf(settings || {}), v = st.master_version || {};
    const list = (title, items) => ({ name: title, cols: [24], rows: [head([title]), ...items.map(x => ({ cells: [String(x)] }))] });
    return [
      { name: "Master_Info", cols: [20, 40], rows: [head(["항목", "값"]), { cells: ["마스터 이름", v.name || ""] }, { cells: ["작성일", v.date || ""] }, { cells: ["결재자", (st.approvers || []).filter(Boolean).join(" · ")] }] },
      list("Internal_Grades", (st.internal_grades || []).map(g => g.grade)),
      list("External_Grades", st.external_grades || []),
      list("Proposal_Roles", (st.proposal_roles || []).map(r => r.role)),
      list("Proposal_Levels", st.proposal_levels || []),
      list("Areas", st.areas || []),
      list("Departments", st.departments || []),
      list("Work_Sites", st.work_sites || []),
      { name: "Expense_Accounts", cols: [18, 14, 32], rows: [head(["account", "category", "desc"]), ...(st.expense_accounts || []).map(a => ({ cells: [a.account || "", a.category || "general", a.desc || ""] }))] },
      { name: "Master_JSON", hidden: true, rows: X.jsonRows(st) }
    ];
  }

  // 기준정보 읽기: Master_JSON 이 있으면 그것, 없으면 예전 시트(Overhead_Config · External_Rates)
  function settingsFrom(wb, defaults) {
    const json = X.readJson(wb.sheet("Master_JSON"));
    if (json) return Object.assign({}, defaults, json);
    const st = Object.assign({}, defaults);
    const cfg = wb.sheet("Overhead_Config");
    if (cfg) cfg.rows.slice(1).forEach(r => {
      const k = String(r[0] || "").trim();
      if (k === "internal_overhead_ratio" && r[1] !== "") st.internal_overhead_ratio = num(r[1]);
      else if (k === "external_overhead_ratio" && r[1] !== "") st.external_overhead_ratio = num(r[1]);
    });
    const vr = wb.sheet("External_Rates");
    if (vr) {
      const rows = vr.rows.slice(1).filter(r => r[0] && r[1] && r[2] !== "" && r[2] !== undefined).map(r => ({ vendor: String(r[0]).trim(), grade: String(r[1]).trim(), rate: num(r[2]) }));
      if (rows.length) st.vendor_rates = rows;
    }
    return st;
  }


  // ---------- State_Master 1차 / State_JSON 2차 폴백 읽기 ----------
  function readStateJson(wb) {
    if (!wb || !wb.sheet) return null;
    const sm = wb.sheet("State_Master");
    if (sm) { const j = X.readJson(sm); if (j) return j; }
    const sj = wb.sheet("State_JSON");
    if (sj) { const j = X.readJson(sj); if (j) return j; }
    return null;
  }

  function parseWorkingReview(wb, baseProject) {
    const p = PC.clone(baseProject);
    const ov = wb && wb.sheet && wb.sheet("사업개요");
    if (ov && ov.rows) {
      ov.rows.forEach(r => {
        if (!r) return;
        const k0 = String(r[0] || "").trim(), k2 = String(r[2] || "").trim();
        if (k0 === "계약 매출(원)" && r[1] !== "" && r[1] !== undefined) p.contract_revenue = num(r[1]);
        if (k0 === "내부인력 최소비율(%)" && r[1] !== "" && r[1] !== undefined) p.min_internal_ratio = num(r[1]);
        if (k0 === "고객사" && r[1] !== undefined && String(r[1]).trim()) p.client_name = String(r[1]).trim();
        if (k0 === "수행 PM" && r[1] !== undefined && String(r[1]).trim()) p.pm_name = String(r[1]).trim();
        if (k0 === "비고 / 메모" && r[1] !== undefined) p.memo = String(r[1]);
        if (k2 === "프로젝트명" && r[3] !== undefined && String(r[3]).trim()) p.project_name = String(r[3]).trim();
        if (k2 === "프로젝트 Type" && r[3] !== undefined) p.project_type = String(r[3]).trim();
        if (k2 === "영업 담당" && r[3] !== undefined) p.sales_rep = String(r[3]).trim();
        if (k2 === "목표 허들률(%)" && r[3] !== "" && r[3] !== undefined) p.target_hurdle_rate = num(r[3]);
        if (k0 === "목표 허들률(%)" && r[1] !== "" && r[1] !== undefined) p.target_hurdle_rate = num(r[1]);
        if (["USD", "EUR", "JPY", "CNY"].includes(k0) && num(r[1]) > 0) {
          p.fx_rates = Object.assign({}, p.fx_rates || {}, { [k0]: num(r[1]) });
        }
      });
    }
    const refSh = wb && wb.sheet && wb.sheet("기준정보");
    if (refSh && refSh.rows) {
      refSh.rows.forEach(r => {
        const k = String((r && r[0]) || "").trim();
        if (["USD", "EUR", "JPY", "CNY"].includes(k) && num(r[1]) > 0) {
          p.fx_rates = Object.assign({}, p.fx_rates || {}, { [k]: num(r[1]) });
        }
      });
    }
    const mmSh = wb && wb.sheet && wb.sheet("월별투입(원본)");
    if (mmSh && mmSh.rows && mmSh.rows.length >= 4) {
      const hIdx = mmSh.rows.findIndex(r => r && String(r[0] || "").trim() === "구분");
      if (hIdx >= 0) {
        const hdr = (mmSh.rows[hIdx] || []).map(x => String(x || "").trim());
        const colOf = (...names) => { for (const nm of names) { const i = hdr.indexOf(nm); if (i >= 0) return i; } return -1; };
        const firstMonthCol = hdr.findIndex(x => /^\d{4}-\d{2}$/.test(x));
        const months = firstMonthCol >= 0 ? hdr.slice(firstMonthCol).filter(x => /^\d{4}-\d{2}$/.test(x)) : [];
        const cId    = colOf("인력ID");
        const cName  = colOf("성명");
        const cGrade = colOf("직급(내부)", "직급/업체");
        const cVend  = colOf("외주업체", "직급/업체");
        const cTech  = colOf("기술등급");
        const cDept  = colOf("부서");
        const cArea  = colOf("영역");
        const cSys   = colOf("시스템");
        const cRole  = colOf("역할");
        const cPRole = colOf("제안직무");
        const cPLvl  = colOf("제안등급");
        const cSite  = colOf("근무지");
        const cOv    = colOf("인비례(Y/N)");
        const cCur   = colOf("통화");
        const cRate  = colOf("기준단가");
        const cFinal = colOf("외주최종원가(보정)", "외주최종원가");
        const val = (row, idx) => (idx >= 0 && row[idx] !== undefined && row[idx] !== null ? String(row[idx]).trim() : "");

        const intById = new Map(), extById = new Map();
        (p.internal_labor || []).forEach((r, idx) => {
          const sid = String((r && r.staff_id) || "").trim();
          if (sid) intById.set(sid, r);
          intById.set(`I${String(idx + 1).padStart(2, "0")}`, r);
        });
        (p.external_labor || []).forEach((r, idx) => {
          const sid = String((r && r.staff_id) || "").trim();
          if (sid) extById.set(sid, r);
          extById.set(`E${String(idx + 1).padStart(2, "0")}`, r);
        });
        let intIdx = 0, extIdx = 0;
        for (let i = hIdx + 1; i < mmSh.rows.length; i++) {
          const r = mmSh.rows[i];
          if (!r || !r.length) continue;
          const kind = String(r[0] || "").trim();
          if (kind !== "내부" && kind !== "외주") continue;
          const sid = val(r, cId);
          const name = val(r, cName);
          if (!sid && !name) continue;
          const map = kind === "내부" ? intById : extById;
          const list = kind === "내부" ? (p.internal_labor || (p.internal_labor = [])) : (p.external_labor || (p.external_labor = []));
          let target = (sid && map.get(sid)) || null;
          if (!target && sid) target = list[kind === "내부" ? intIdx : extIdx] || null;
          if (kind === "내부") intIdx++; else extIdx++;
          if (!target && name) {
            target = kind === "내부"
              ? { name, grade: val(r, cGrade), tech_grade: val(r, cTech), site: val(r, cSite), base_rate: cRate >= 0 ? num(r[cRate]) : 0, mm: {}, overhead_eligible: val(r, cOv) !== "N" }
              : { name, vendor: val(r, cVend), grade: val(r, cTech), site: val(r, cSite), base_rate: cRate >= 0 ? num(r[cRate]) : 0, mm: {} };
            if (sid) target.staff_id = sid;
            list.push(target);
          }
          if (!target) continue;
          if (name) target.name = name;
          if (kind === "내부") {
            const g = val(r, cGrade); if (g && g !== "-") target.grade = g;
            const tg = val(r, cTech); if (tg && tg !== "-") target.tech_grade = tg;
            const ovv = val(r, cOv); if (ovv === "Y" || ovv === "N") target.overhead_eligible = ovv !== "N";
          } else {
            const vn = val(r, cVend); if (vn && vn !== "-") target.vendor = vn;
            const gr = val(r, cTech); if (gr && gr !== "-") target.grade = gr;
          }
          if (cDept >= 0)  { const v = val(r, cDept);  if (v) target.dept = v; }
          if (cArea >= 0)  { const v = val(r, cArea);  if (v) target.area = v; }
          if (cSys >= 0)   { const v = val(r, cSys);   if (v) target.system = v; }
          if (cRole >= 0)  { const v = val(r, cRole);  if (v) target.role = v; }
          if (cPRole >= 0) { const v = val(r, cPRole); if (v) target.prop_role = v; }
          if (cPLvl >= 0)  { const v = val(r, cPLvl);  if (v) target.prop_level = v; }
          if (cSite >= 0)  { const v = val(r, cSite);  if (v) target.site = v; }
          if (cCur >= 0)   { const v = val(r, cCur);   if (v) target.currency = v.toUpperCase(); }
          target.mm = Object.assign({}, target.mm || {});
          months.forEach((m, mi) => {
            const v = r[firstMonthCol + mi];
            if (v !== "" && v !== undefined) target.mm[m] = PC.pyRound(Math.max(0, num(v)), 2);
          });
          if (kind === "외주" && cFinal >= 0) {
            const mf = r[cFinal];
            if (mf === "" || mf === undefined || mf === null || mf === "-") target.manual_final_cost = "";
            else target.manual_final_cost = PC.pyRound(Math.max(0, num(mf)), 2);
          }
        }
      }
    }
    return p;
  }

  PC.Workbook = { SCHEMA, projectSheets, integrationSheets, masterSheets, settingsFrom, auditRowsOf, readStateJson, parseWorkingReview };
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Workbook;
})(typeof window !== "undefined" ? window : globalThis);
