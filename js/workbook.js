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
    const expIn = e => (e.dist_mode === "manual" ? "" : e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost" ? `${num(e.rate_input)}%` : e.dist_mode === "fill_all" ? num(e.unit_input) : num(e.total_input));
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

  // ---------- 작업용 사업검토서 (7시트: 사업개요·원가상세·월별투입·분할계약·견적내용·기준정보·편집가이드 + 숨김 State_Master) ----------
  function workingReviewSheets(project, calc) {
    const s = calc.summary, b = s.breakdown, d = calc.details, months = calc.months || [];
    const st = project.settings || {};
    const baseCur = (project.base_currency || "KRW").toUpperCase();
    const rates = Object.assign({ KRW: 1, USD: 1400, EUR: 1520, JPY: 9.5, CNY: 195 }, project.fx_rates || {});
    const colL = idx => X.colName(idx);
    const fxCurList = ["KRW", "USD", "EUR", "JPY", "CNY"];

    // 표준 4색 팔레트 (헤더 1줄 고정: wrap: false)
    const S_TITLE  = { font: { b: true, sz: 12, color: "FFFFFF" }, fill: "1E293B", h: "left", v: "center" };
    const S_SEC    = { font: { b: true, sz: 10, color: "1E293B" }, fill: "E2E8F0", border: "thin", h: "left", v: "center" };
    const S_HDR    = { font: { b: true, sz: 10, color: "0F172A" }, fill: "E2E8F0", border: "thin", h: "center", v: "center", wrap: false };
    const S_LBL    = { font: { b: true, sz: 10, color: "0F172A" }, fill: "F8FAFC", border: "thin", h: "left", v: "center" };
    const S_EDIT_T = { font: { sz: 10, color: "0F172A" }, fill: "DCFCE7", border: "thin", h: "left", v: "center" };
    const S_EDIT_C = { font: { sz: 10, color: "0F172A" }, fill: "DCFCE7", border: "thin", h: "center", v: "center" };
    const S_EDIT_M = { font: { sz: 10, color: "0F172A" }, fill: "DCFCE7", border: "thin", h: "right", v: "center", fmt: "#,##0" };
    const S_EDIT_D = { font: { sz: 10, color: "0F172A" }, fill: "DCFCE7", border: "thin", h: "right", v: "center", fmt: "0.00" };
    const S_EDIT_P = { font: { sz: 10, color: "0F172A" }, fill: "DCFCE7", border: "thin", h: "right", v: "center", fmt: "0.0" };
    const S_ADD_T  = { font: { sz: 10, color: "0F172A" }, fill: "FEF9C3", border: "thin", h: "left", v: "center" };
    const S_ADD_C  = { font: { sz: 10, color: "0F172A" }, fill: "FEF9C3", border: "thin", h: "center", v: "center" };
    const S_ADD_M  = { font: { sz: 10, color: "0F172A" }, fill: "FEF9C3", border: "thin", h: "right", v: "center", fmt: "#,##0" };
    const S_ADD_D  = { font: { sz: 10, color: "0F172A" }, fill: "FEF9C3", border: "thin", h: "right", v: "center", fmt: "0.00" };
    const S_AUTO_T = { font: { sz: 10, color: "475569" }, fill: "F1F5F9", border: "thin", h: "left", v: "center" };
    const S_AUTO_C = { font: { sz: 10, color: "475569" }, fill: "F1F5F9", border: "thin", h: "center", v: "center" };
    const S_AUTO_M = { font: { sz: 10, color: "0F172A" }, fill: "F1F5F9", border: "thin", h: "right", v: "center", fmt: "#,##0" };
    const S_AUTO_D = { font: { sz: 10, color: "0F172A" }, fill: "F1F5F9", border: "thin", h: "right", v: "center", fmt: "0.00" };
    const S_AUTO_P = { font: { b: true, sz: 10, color: "1E40AF" }, fill: "F1F5F9", border: "thin", h: "right", v: "center", fmt: "0.0%" };
    const S_SUB_T  = { font: { b: true, sz: 10, color: "0F172A" }, fill: "F1F5F9", border: "thin", h: "left", v: "center" };
    const S_SUB_M  = { font: { b: true, sz: 10, color: "0F172A" }, fill: "F1F5F9", border: "thin", h: "right", v: "center", fmt: "#,##0" };
    const S_SUB_D  = { font: { b: true, sz: 10, color: "0F172A" }, fill: "F1F5F9", border: "thin", h: "right", v: "center", fmt: "0.00" };
    const S_TOT_T  = { font: { b: true, sz: 10, color: "1E40AF" }, fill: "DBEAFE", border: "medium", h: "left", v: "center" };
    const S_TOT_M  = { font: { b: true, sz: 10, color: "1E40AF" }, fill: "DBEAFE", border: "medium", h: "right", v: "center", fmt: "#,##0" };
    const S_TOT_D  = { font: { b: true, sz: 10, color: "1E40AF" }, fill: "DBEAFE", border: "medium", h: "right", v: "center", fmt: "0.00" };
    const S_LEG_G  = { font: { b: true, sz: 9, color: "166534" }, fill: "DCFCE7", border: "thin", h: "center", v: "center" };
    const S_LEG_Y  = { font: { b: true, sz: 9, color: "854D0E" }, fill: "FEF9C3", border: "thin", h: "center", v: "center" };
    const S_LEG_A  = { font: { b: true, sz: 9, color: "475569" }, fill: "F1F5F9", border: "thin", h: "center", v: "center" };
    const S_LEG_B  = { font: { b: true, sz: 9, color: "1E40AF" }, fill: "DBEAFE", border: "thin", h: "center", v: "center" };
    const S_NOTE   = { font: { sz: 9, color: "475569" }, fill: "FFFFFF", border: "thin", h: "left", v: "center", wrap: false };

    // -------------------------------------------------------------------------
    // 0) 기준정보 시트 구성 (환율표 A5:B9 + 단가표 + 드롭다운 원본 H~U열 + INDIRECT 이름정의)
    // -------------------------------------------------------------------------
    const uniq = arr => [...new Set((arr || []).map(x => String(x || "").trim()).filter(Boolean))];
    const safeList = (arr, fb) => (arr.length ? arr : fb);
    const allLabor = (project.internal_labor || []).concat(project.external_labor || []);
    const L_INT_G = safeList(uniq((st.internal_grades || []).map(g => g && g.grade)), ["수석", "책임", "선임", "전임"]);
    const L_EXT_G = safeList(uniq(st.external_grades || ["특급", "고급", "중급", "초급"]), ["특급", "고급", "중급", "초급"]);
    const L_VEND  = safeList(uniq((st.vendor_rates || []).map(v => v && v.vendor).concat((project.external_labor || []).map(e => e && e.vendor))), ["파트너A", "파트너B"]);
    const L_DEPT  = safeList(uniq((st.departments || []).concat(allLabor.map(r => r && r.dept))), ["스마트팩토리팀", "플랫폼개발팀", "공통"]);
    const L_AREA  = safeList(uniq((st.areas || []).concat(allLabor.map(r => r && r.area))), ["PMO", "분석 · 설계", "개발", "테스트", "인프라"]);
    const L_SYS   = safeList(uniq((st.systems || []).concat(allLabor.map(r => r && r.system))), ["공통", "원가관리", "공정관리"]);
    const L_PROLE = safeList(uniq((st.proposal_roles || []).map(r => r && r.role)), ["프로젝트관리", "컨설팅", "개발", "테스트"]);
    const L_PLVL  = safeList(uniq(st.proposal_levels || ["Lvl1", "Lvl2", "Lvl3", "Lvl4", "Lvl5"]), ["Lvl1", "Lvl2", "Lvl3", "Lvl4", "Lvl5"]);
    const L_SITE  = safeList(uniq(st.work_sites || ["본사", "고객사", "지방"]), ["본사", "고객사", "지방"]);
    const L_YN    = ["Y", "N"];
    const L_EXP_CAT = ["일반경비", "인비례경비", "기타경비"];
    const expAccs = st.expense_accounts || [];
    const L_EXP_GEN = safeList(uniq(expAccs.filter(a => a && a.category === "general").map(a => a.account).concat((project.general_expenses || []).map(g => g && (g.name || g.account)))), ["출장비", "회의·식대", "장비·SW임차"]);
    const L_EXP_MM  = safeList(uniq(expAccs.filter(a => a && (a.category === "mm_internal" || a.category === "mm_external")).map(a => a.account).concat((d.mm_overheads || []).map(m => m && m.account))), ["복리후생비", "외주 관리비"]);
    const L_EXP_ETC = safeList(uniq(expAccs.filter(a => a && a.category === "custom").map(a => a.account).concat((project.custom_costs || []).map(c => c && c.name))), ["사전심의·인증비", "예비비"]);

    const refRows = [
      { cells: [{ v: "작업용 사업검토서 — 기준정보 (환율 · 단가표 · 드롭다운 원본 · 경비 조건부 INDIRECT)", s: S_TITLE }], merge: [0, 20], ht: 26 },
      {
        cells: [
          { v: "■ 연두: 환율 수정", s: S_LEG_G }, "",
          { v: "■ 회색: 기준정보/드롭다운 원본", s: S_LEG_A }, "",
          { v: "R~U열은 [원가상세] 경비 구분(A열) 선택 시 C열 항목을 조건부(INDIRECT) 필터링하는 원본 목록입니다.", s: S_NOTE }
        ],
        merges: [[0, 1], [2, 3], [4, 20]], ht: 20
      },
      { cells: [] },
      {
        cells: [
          { v: "통화", s: S_HDR }, { v: "적용 환율(→원)", s: S_HDR }, { v: "비고", s: S_HDR }, "", "", "", "",
          { v: "내부직급", s: S_HDR }, { v: "기술등급", s: S_HDR }, { v: "외주업체", s: S_HDR },
          { v: "부서", s: S_HDR }, { v: "영역", s: S_HDR }, { v: "시스템", s: S_HDR },
          { v: "제안직무", s: S_HDR }, { v: "제안등급", s: S_HDR }, { v: "근무지", s: S_HDR }, { v: "여부_YN", s: S_HDR },
          { v: "구분_경비", s: S_HDR }, { v: "일반경비", s: S_HDR }, { v: "인비례경비", s: S_HDR }, { v: "기타경비", s: S_HDR }
        ], ht: 24
      }
    ];
    const ddColsList = [L_INT_G, L_EXT_G, L_VEND, L_DEPT, L_AREA, L_SYS, L_PROLE, L_PLVL, L_SITE, L_YN, L_EXP_CAT, L_EXP_GEN, L_EXP_MM, L_EXP_ETC];
    const ddMax = Math.max(fxCurList.length, ...ddColsList.map(a => a.length), 5);
    const intGrades = st.internal_grades || [];
    const vendRates = st.vendor_rates || [];
    const leftRows = [];
    fxCurList.forEach(cur => {
      leftRows.push([
        { v: cur, s: S_AUTO_C },
        { v: num(rates[cur]), s: cur === "KRW" ? S_AUTO_D : S_EDIT_D },
        { v: cur === "KRW" ? "기준통화(고정 1)" : "환율 수정 시 원가상세 자동 재계산", s: S_NOTE },
        "", "", "", ""
      ]);
    });
    leftRows.push(["", "", "", "", "", "", ""]);
    leftRows.push([
      { v: "내부 직급", s: S_HDR }, { v: "기준단가", s: S_HDR }, { v: "변경1 적용월", s: S_HDR },
      { v: "기준단가(변경1)", s: S_HDR }, { v: "변경2 적용월", s: S_HDR }, { v: "기준단가(변경2)", s: S_HDR }, ""
    ]);
    intGrades.forEach(g => leftRows.push([
      { v: g.grade || "", s: S_AUTO_C }, { v: num(g.rate), s: S_AUTO_M },
      { v: g.chg1_ym || "", s: S_AUTO_C }, { v: g.chg1_rate ? num(g.chg1_rate) : "", s: S_AUTO_M },
      { v: g.chg2_ym || "", s: S_AUTO_C }, { v: g.chg2_rate ? num(g.chg2_rate) : "", s: S_AUTO_M }, ""
    ]));
    leftRows.push(["", "", "", "", "", "", ""]);
    leftRows.push([
      { v: "외주업체", s: S_HDR }, { v: "기술등급", s: S_HDR }, { v: "기준단가", s: S_HDR },
      { v: "변경1 적용월", s: S_HDR }, { v: "기준단가(변경1)", s: S_HDR }, { v: "변경2 적용월", s: S_HDR }, { v: "기준단가(변경2)", s: S_HDR }
    ]);
    vendRates.forEach(v => leftRows.push([
      { v: v.vendor || "", s: S_AUTO_T }, { v: v.grade || "", s: S_AUTO_C }, { v: num(v.rate), s: S_AUTO_M },
      { v: v.chg1_ym || "", s: S_AUTO_C }, { v: v.chg1_rate ? num(v.chg1_rate) : "", s: S_AUTO_M },
      { v: v.chg2_ym || "", s: S_AUTO_C }, { v: v.chg2_rate ? num(v.chg2_rate) : "", s: S_AUTO_M }
    ]));
    const totalRefBody = Math.max(leftRows.length, ddMax);
    for (let idx = 0; idx < totalRefBody; idx++) {
      const L = leftRows[idx] || ["", "", "", "", "", "", ""];
      refRows.push({
        cells: [
          ...L,
          ...ddColsList.map((arr, di) => (arr[idx] !== undefined ? { v: arr[idx], s: (di === 2 || di === 3 || di === 4 || di === 6 || di >= 11) ? S_AUTO_T : S_AUTO_C } : ""))
        ]
      });
    }
    const R_FX      = `기준정보!$A$5:$A$9`;
    const R_INT_G   = `기준정보!$H$5:$H$${4 + L_INT_G.length}`;
    const R_EXT_G   = `기준정보!$I$5:$I$${4 + L_EXT_G.length}`;
    const R_VEND    = `기준정보!$J$5:$J$${4 + L_VEND.length}`;
    const R_DEPT    = `기준정보!$K$5:$K$${4 + L_DEPT.length}`;
    const R_AREA    = `기준정보!$L$5:$L$${4 + L_AREA.length}`;
    const R_SYS     = `기준정보!$M$5:$M$${4 + L_SYS.length}`;
    const R_PROLE   = `기준정보!$N$5:$N$${4 + L_PROLE.length}`;
    const R_PLVL    = `기준정보!$O$5:$O$${4 + L_PLVL.length}`;
    const R_SITE    = `기준정보!$P$5:$P$${4 + L_SITE.length}`;
    const R_YN      = `기준정보!$Q$5:$Q$${4 + L_YN.length}`;
    const R_EXP_CAT = `기준정보!$R$5:$R$${4 + L_EXP_CAT.length}`;
    const R_EXP_GEN = `기준정보!$S$5:$S$${4 + L_EXP_GEN.length}`;
    const R_EXP_MM  = `기준정보!$T$5:$T$${4 + L_EXP_MM.length}`;
    const R_EXP_ETC = `기준정보!$U$5:$U$${4 + L_EXP_ETC.length}`;

    const definedNames = [
      { name: "구분_경비",   formula: R_EXP_CAT },
      { name: "일반경비",    formula: R_EXP_GEN },
      { name: "인비례경비",  formula: R_EXP_MM },
      { name: "기타경비",    formula: R_EXP_ETC }
    ];

    const fxFormula = (curRef, origRef) => `IF(${origRef}="",0,ROUND(${origRef}*IFERROR(VLOOKUP(${curRef},기준정보!$A$5:$B$9,2,FALSE),1),0))`;

    // -------------------------------------------------------------------------
    // 1) 원가상세 시트 (25열 합집합 · 1줄 헤더 · 경비 INDIRECT 조건부 드롭다운 · FX 자동연동)
    // -------------------------------------------------------------------------
    const detailRows = [];
    const detailDvs = [];
    const D_LAST = 24; // Y열(index 24)
    detailRows.push({ cells: [{ v: "작업용 사업검토서 — 원가상세 (내부·외주 전체 항목 합집합 · 경비 조건부 드롭다운 · 환율 연동)", s: S_TITLE }], merge: [0, D_LAST], ht: 26 });
    detailRows.push({
      cells: [
        { v: "■ 연두: 직접 수정", s: S_LEG_G }, "",
        { v: "■ 노랑: 행 추가(빈행)", s: S_LEG_Y }, "",
        { v: "■ 회색: 수식 자동계산", s: S_LEG_A }, "",
        { v: "■ 파랑: 합계 강조", s: S_LEG_B }, "",
        { v: "경비 A열에서 [일반경비/인비례경비/기타경비]를 선택하면 C열 드롭다운에 해당 구분의 항목만 표시됩니다.", s: S_NOTE }
      ],
      merges: [[0, 1], [2, 3], [4, 5], [6, 7], [8, D_LAST]], ht: 20
    });
    const detailHeaders = [
      "구분", "인력ID", "성명/항목", "직급(내부)", "외주업체", "기술등급/분류",
      "부서", "영역", "시스템", "역할", "제안직무", "제안등급", "근무지", "인비례(Y/N)",
      "기준단가", "변경1 적용월", "기준단가(변경1)", "변경2 적용월", "기준단가(변경2)",
      "총MM", "투입원가(원통화)", "조정액", "최종원가(원통화)", "통화", "원화환산(원)"
    ];
    detailRows.push({ cells: detailHeaders.map(v => ({ v, s: S_HDR })), ht: 24 });

    const BLANK_INT = 6, BLANK_EXT = 6, BLANK_MAT = 4, BLANK_EXP = 5;

    // 1-A. 내부 인건비
    const intStart = detailRows.length + 1;
    (d.internal_labor || []).forEach((r, idx) => {
      const rn = detailRows.length + 1;
      const es = r.effective_snapshot || { base: num(r.base_rate), chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
      const cur = (r.currency || baseCur).toUpperCase();
      const origTot = r.orig_total_cost !== undefined ? num(r.orig_total_cost) : num(r.total_cost);
      detailRows.push({ cells: [
        { v: "내부인건비", s: S_AUTO_C }, { v: r.staff_id || `I${String(idx + 1).padStart(2, "0")}`, s: S_AUTO_C },
        { v: r.name || "", s: S_EDIT_T }, { v: r.grade || "", s: S_EDIT_C }, { v: "-", s: S_AUTO_C }, { v: r.tech_grade || "", s: S_EDIT_C },
        { v: r.dept || "", s: S_EDIT_T }, { v: r.area || "", s: S_EDIT_T }, { v: r.system || "", s: S_EDIT_C }, { v: r.role || "", s: S_EDIT_T },
        { v: r.prop_role || "", s: S_EDIT_T }, { v: r.prop_level || "", s: S_EDIT_C }, { v: r.site || "", s: S_EDIT_C },
        { v: r.overhead_eligible === false ? "N" : "Y", s: S_EDIT_C },
        { v: num(es.base), s: S_AUTO_M }, { v: es.chg1_ym || "", s: S_AUTO_C }, { v: es.chg1_rate ? num(es.chg1_rate) : "", s: S_AUTO_M },
        { v: es.chg2_ym || "", s: S_AUTO_C }, { v: es.chg2_rate ? num(es.chg2_rate) : "", s: S_AUTO_M },
        { v: num(r.total_mm), s: S_AUTO_D }, { v: origTot, s: S_AUTO_M },
        { f: `W${rn}-U${rn}`, v: 0, s: S_AUTO_M },
        { f: `U${rn}`, v: origTot, s: S_AUTO_M },
        { v: cur, s: S_EDIT_C },
        { f: fxFormula(`X${rn}`, `W${rn}`), v: num(r.total_cost), s: S_AUTO_M }
      ]});
    });
    for (let k = 0; k < BLANK_INT; k++) {
      const rn = detailRows.length + 1;
      detailRows.push({ cells: [
        { v: "내부인건비", s: S_ADD_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "-", s: S_AUTO_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_T },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C }, { v: "Y", s: S_ADD_C },
        { v: "", s: S_ADD_M }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M },
        { v: "", s: S_ADD_D }, { f: `IF(T${rn}="",0,ROUND(O${rn}*T${rn},0))`, v: 0, s: S_AUTO_M },
        { f: `W${rn}-U${rn}`, v: 0, s: S_AUTO_M }, { f: `U${rn}`, v: 0, s: S_AUTO_M },
        { v: baseCur, s: S_ADD_C }, { f: fxFormula(`X${rn}`, `W${rn}`), v: 0, s: S_AUTO_M }
      ]});
    }
    const intEnd = detailRows.length;
    detailDvs.push({ sqref: `D${intStart}:D${intEnd}`, formula: R_INT_G });
    detailDvs.push({ sqref: `F${intStart}:F${intEnd}`, formula: R_EXT_G });
    detailDvs.push({ sqref: `G${intStart}:G${intEnd}`, formula: R_DEPT });
    detailDvs.push({ sqref: `H${intStart}:H${intEnd}`, formula: R_AREA });
    detailDvs.push({ sqref: `I${intStart}:I${intEnd}`, formula: R_SYS });
    detailDvs.push({ sqref: `K${intStart}:K${intEnd}`, formula: R_PROLE });
    detailDvs.push({ sqref: `L${intStart}:L${intEnd}`, formula: R_PLVL });
    detailDvs.push({ sqref: `M${intStart}:M${intEnd}`, formula: R_SITE });
    detailDvs.push({ sqref: `N${intStart}:N${intEnd}`, formula: R_YN });
    detailDvs.push({ sqref: `X${intStart}:X${intEnd}`, formula: R_FX });

    const padSub = n => Array.from({ length: n }, () => ({ v: "", s: S_SUB_T }));
    const padAuto = n => Array.from({ length: n }, () => ({ v: "", s: S_AUTO_T }));
    const padTot = n => Array.from({ length: n }, () => ({ v: "", s: S_TOT_T }));

    const intSubRow = detailRows.length + 1;
    detailRows.push({ cells: [
      { v: "내부인건비 소계", s: S_SUB_T }, ...padSub(18),
      { f: `SUM(T${intStart}:T${intEnd})`, v: (d.internal_labor || []).reduce((a, r) => a + num(r.total_mm), 0), s: S_SUB_D },
      { f: `SUM(U${intStart}:U${intEnd})`, v: b.internal_labor - num(project.ot_cost), s: S_SUB_M },
      { f: `SUM(V${intStart}:V${intEnd})`, v: 0, s: S_SUB_M },
      { f: `SUM(W${intStart}:W${intEnd})`, v: b.internal_labor - num(project.ot_cost), s: S_SUB_M },
      { v: baseCur, s: S_SUB_T },
      { f: `SUM(Y${intStart}:Y${intEnd})`, v: b.internal_labor - num(project.ot_cost), s: S_SUB_M }
    ]});
    const otRow = detailRows.length + 1;
    detailRows.push({ cells: [
      { v: "OT비용", s: S_LBL }, { v: "", s: S_AUTO_C }, { v: "프로젝트 전체 OT비용", s: S_AUTO_T },
      ...padAuto(17),
      { v: num(project.ot_cost), s: S_EDIT_M }, { v: 0, s: S_AUTO_M },
      { f: `U${otRow}`, v: num(project.ot_cost), s: S_AUTO_M }, { v: baseCur, s: S_AUTO_C },
      { f: fxFormula(`X${otRow}`, `W${otRow}`), v: num(project.ot_cost), s: S_AUTO_M }
    ]});

    // 1-B. 외주 인건비
    const extStart = detailRows.length + 1;
    (d.external_labor || []).forEach((r, idx) => {
      const rn = detailRows.length + 1;
      const es = r.effective_snapshot || { base: num(r.applied_rate), chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
      const cur = (r.currency || baseCur).toUpperCase();
      const baseOrig = r.base_orig_total_cost !== undefined ? num(r.base_orig_total_cost) : num(r.base_total_cost);
      const finalOrig = r.orig_total_cost !== undefined ? num(r.orig_total_cost) : num(r.total_cost);
      detailRows.push({ cells: [
        { v: "외주인건비", s: S_AUTO_C }, { v: r.staff_id || `E${String(idx + 1).padStart(2, "0")}`, s: S_AUTO_C },
        { v: r.name || "", s: S_EDIT_T }, { v: "-", s: S_AUTO_C }, { v: r.vendor || "", s: S_EDIT_C }, { v: r.grade || "", s: S_EDIT_C },
        { v: r.dept || "", s: S_EDIT_T }, { v: r.area || "", s: S_EDIT_T }, { v: r.system || "", s: S_EDIT_C }, { v: r.role || "", s: S_EDIT_T },
        { v: r.prop_role || "", s: S_EDIT_T }, { v: r.prop_level || "", s: S_EDIT_C }, { v: r.site || "", s: S_EDIT_C }, { v: "-", s: S_AUTO_C },
        { v: num(es.base), s: S_EDIT_M }, { v: es.chg1_ym || "", s: S_EDIT_C }, { v: es.chg1_rate ? num(es.chg1_rate) : "", s: S_EDIT_M },
        { v: es.chg2_ym || "", s: S_EDIT_C }, { v: es.chg2_rate ? num(es.chg2_rate) : "", s: S_EDIT_M },
        { v: num(r.total_mm), s: S_AUTO_D }, { v: baseOrig, s: S_AUTO_M },
        { f: `W${rn}-U${rn}`, v: PC.pyRound(finalOrig - baseOrig, 2), s: S_AUTO_M },
        { v: finalOrig, s: S_EDIT_M },
        { v: cur, s: S_EDIT_C },
        { f: fxFormula(`X${rn}`, `W${rn}`), v: num(r.total_cost), s: S_AUTO_M }
      ]});
    });
    for (let k = 0; k < BLANK_EXT; k++) {
      const rn = detailRows.length + 1;
      detailRows.push({ cells: [
        { v: "외주인건비", s: S_ADD_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "-", s: S_AUTO_C }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_T },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C }, { v: "-", s: S_AUTO_C },
        { v: "", s: S_ADD_M }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M },
        { v: "", s: S_ADD_D }, { f: `IF(T${rn}="",0,ROUND(O${rn}*T${rn},0))`, v: 0, s: S_AUTO_M },
        { f: `IF(W${rn}="",0,W${rn}-U${rn})`, v: 0, s: S_AUTO_M }, { v: "", s: S_ADD_M },
        { v: baseCur, s: S_ADD_C }, { f: fxFormula(`X${rn}`, `IF(W${rn}="",U${rn},W${rn})`), v: 0, s: S_AUTO_M }
      ]});
    }
    const extEnd = detailRows.length;
    detailDvs.push({ sqref: `E${extStart}:E${extEnd}`, formula: R_VEND });
    detailDvs.push({ sqref: `F${extStart}:F${extEnd}`, formula: R_EXT_G });
    detailDvs.push({ sqref: `G${extStart}:G${extEnd}`, formula: R_DEPT });
    detailDvs.push({ sqref: `H${extStart}:H${extEnd}`, formula: R_AREA });
    detailDvs.push({ sqref: `I${extStart}:I${extEnd}`, formula: R_SYS });
    detailDvs.push({ sqref: `K${extStart}:K${extEnd}`, formula: R_PROLE });
    detailDvs.push({ sqref: `L${extStart}:L${extEnd}`, formula: R_PLVL });
    detailDvs.push({ sqref: `M${extStart}:M${extEnd}`, formula: R_SITE });
    detailDvs.push({ sqref: `X${extStart}:X${extEnd}`, formula: R_FX });

    const extSubRow = detailRows.length + 1;
    detailRows.push({ cells: [
      { v: "외주인건비 소계", s: S_SUB_T }, ...padSub(18),
      { f: `SUM(T${extStart}:T${extEnd})`, v: (d.external_labor || []).reduce((a, r) => a + num(r.total_mm), 0), s: S_SUB_D },
      { f: `SUM(U${extStart}:U${extEnd})`, v: (d.external_labor || []).reduce((a, r) => a + num(r.base_total_cost), 0), s: S_SUB_M },
      { f: `SUM(V${extStart}:V${extEnd})`, v: (d.external_labor || []).reduce((a, r) => a + num(r.adj_amount), 0), s: S_SUB_M },
      { f: `SUM(W${extStart}:W${extEnd})`, v: b.external_labor, s: S_SUB_M },
      { v: baseCur, s: S_SUB_T },
      { f: `SUM(Y${extStart}:Y${extEnd})`, v: b.external_labor, s: S_SUB_M }
    ]});

    // 1-C. 재료비
    const matStart = detailRows.length + 1;
    (d.materials || []).forEach(r => {
      const rn = detailRows.length + 1;
      const cur = (r.currency || baseCur).toUpperCase();
      const orig = r.orig_total_cost !== undefined ? num(r.orig_total_cost) : num(r.total_cost);
      detailRows.push({ cells: [
        { v: "재료비", s: S_AUTO_C }, { v: "", s: S_AUTO_C }, { v: r.content || "", s: S_EDIT_T }, { v: "", s: S_AUTO_T }, { v: r.vendor || "", s: S_EDIT_T }, { v: r.category || "", s: S_EDIT_C },
        ...padAuto(14),
        { v: orig, s: S_EDIT_M }, { v: 0, s: S_AUTO_M }, { f: `U${rn}`, v: orig, s: S_AUTO_M },
        { v: cur, s: S_EDIT_C }, { f: fxFormula(`X${rn}`, `W${rn}`), v: num(r.total_cost), s: S_AUTO_M }
      ]});
    });
    for (let k = 0; k < BLANK_MAT; k++) {
      const rn = detailRows.length + 1;
      detailRows.push({ cells: [
        { v: "재료비", s: S_ADD_C }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_T }, { v: "", s: S_AUTO_T }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C },
        ...padAuto(14),
        { v: "", s: S_ADD_M }, { v: 0, s: S_AUTO_M }, { f: `IF(U${rn}="",0,U${rn})`, v: 0, s: S_AUTO_M },
        { v: baseCur, s: S_ADD_C }, { f: fxFormula(`X${rn}`, `W${rn}`), v: 0, s: S_AUTO_M }
      ]});
    }
    const matEnd = detailRows.length;
    detailDvs.push({ sqref: `X${matStart}:X${matEnd}`, formula: R_FX });

    const matSubRow = detailRows.length + 1;
    detailRows.push({ cells: [
      { v: "재료비 소계", s: S_SUB_T }, ...padSub(19),
      { f: `SUM(U${matStart}:U${matEnd})`, v: b.material || 0, s: S_SUB_M }, { v: 0, s: S_SUB_M },
      { f: `SUM(W${matStart}:W${matEnd})`, v: b.material || 0, s: S_SUB_M }, { v: baseCur, s: S_SUB_T },
      { f: `SUM(Y${matStart}:Y${matEnd})`, v: b.material || 0, s: S_SUB_M }
    ]});

    // 1-D. 경비 (일반경비 + 인비례경비 + 기타경비 — A열 구분에 따른 C열 INDIRECT 조건부 드롭다운!)
    const expStart = detailRows.length + 1;
    (d.general_expenses || []).forEach(r => {
      const rn = detailRows.length + 1;
      const cur = (r.currency || baseCur).toUpperCase();
      const orig = r.orig_total_cost !== undefined ? num(r.orig_total_cost) : num(r.total_cost);
      detailRows.push({ cells: [
        { v: "일반경비", s: S_EDIT_C }, { v: "", s: S_AUTO_C }, { v: r.name || r.account || "", s: S_EDIT_T }, { v: "", s: S_AUTO_T }, { v: "", s: S_AUTO_T }, { v: r.content || r.memo || "", s: S_EDIT_T },
        { v: r.dept || "", s: S_EDIT_T }, ...padAuto(13),
        { v: orig, s: S_EDIT_M }, { v: 0, s: S_AUTO_M }, { f: `U${rn}`, v: orig, s: S_AUTO_M },
        { v: cur, s: S_EDIT_C }, { f: fxFormula(`X${rn}`, `W${rn}`), v: num(r.total_cost), s: S_AUTO_M }
      ]});
    });
    (d.mm_overheads || []).forEach(r => {
      const rn = detailRows.length + 1;
      const cur = (r.currency || baseCur).toUpperCase();
      const orig = r.orig_total_cost !== undefined ? num(r.orig_total_cost) : num(r.total_cost);
      detailRows.push({ cells: [
        { v: "인비례경비", s: S_EDIT_C }, { v: "", s: S_AUTO_C }, { v: r.account || "", s: S_EDIT_T }, { v: "", s: S_AUTO_T }, { v: "", s: S_AUTO_T }, { v: r.category === "mm_internal" ? "내부인비례" : "외주인비례", s: S_AUTO_C },
        ...padAuto(8), { v: num(r.unit_amount), s: S_AUTO_M }, ...padAuto(5),
        { v: orig, s: S_AUTO_M }, { v: 0, s: S_AUTO_M }, { f: `U${rn}`, v: orig, s: S_AUTO_M },
        { v: cur, s: S_AUTO_C }, { f: fxFormula(`X${rn}`, `W${rn}`), v: num(r.total_cost), s: S_AUTO_M }
      ]});
    });
    (d.custom_costs || []).forEach(r => {
      const rn = detailRows.length + 1;
      const cur = (r.currency || baseCur).toUpperCase();
      const orig = r.orig_total_cost !== undefined ? num(r.orig_total_cost) : num(r.total_cost);
      detailRows.push({ cells: [
        { v: "기타경비", s: S_EDIT_C }, { v: "", s: S_AUTO_C }, { v: r.name || "", s: S_EDIT_T }, { v: "", s: S_AUTO_T }, { v: "", s: S_AUTO_T }, { v: r.mode || r.dist_mode || "", s: S_AUTO_C },
        { v: r.dept || "", s: S_EDIT_T }, ...padAuto(13),
        { v: orig, s: S_EDIT_M }, { v: 0, s: S_AUTO_M }, { f: `U${rn}`, v: orig, s: S_AUTO_M },
        { v: cur, s: S_EDIT_C }, { f: fxFormula(`X${rn}`, `W${rn}`), v: num(r.total_cost), s: S_AUTO_M }
      ]});
    });
    for (let k = 0; k < BLANK_EXP; k++) {
      const rn = detailRows.length + 1;
      detailRows.push({ cells: [
        { v: "", s: S_ADD_C }, { v: "", s: S_AUTO_C }, { v: "", s: S_ADD_T }, { v: "", s: S_AUTO_T }, { v: "", s: S_AUTO_T }, { v: "", s: S_ADD_T },
        { v: "", s: S_ADD_T }, ...padAuto(13),
        { v: "", s: S_ADD_M }, { v: 0, s: S_AUTO_M }, { f: `IF(U${rn}="",0,U${rn})`, v: 0, s: S_AUTO_M },
        { v: baseCur, s: S_ADD_C }, { f: fxFormula(`X${rn}`, `W${rn}`), v: 0, s: S_AUTO_M }
      ]});
    }
    const expEnd = detailRows.length;
    // 경비 구분(A열) = 구분_경비, 경비 항목(C열) = INDIRECT(A행) 조건부 드롭다운!
    detailDvs.push({ sqref: `A${expStart}:A${expEnd}`, formula: "=구분_경비" });
    for (let rr = expStart; rr <= expEnd; rr++) {
      detailDvs.push({ sqref: `C${rr}`, formula: `=INDIRECT(A${rr})` });
    }
    detailDvs.push({ sqref: `G${expStart}:G${expEnd}`, formula: R_DEPT });
    detailDvs.push({ sqref: `X${expStart}:X${expEnd}`, formula: R_FX });

    const expTotal = PC.pyRound(b.general_expense + b.internal_overhead + b.external_overhead + b.custom_cost, 2);
    const expSubRow = detailRows.length + 1;
    detailRows.push({ cells: [
      { v: "경비 소계", s: S_SUB_T }, ...padSub(19),
      { f: `SUM(U${expStart}:U${expEnd})`, v: expTotal, s: S_SUB_M }, { v: 0, s: S_SUB_M },
      { f: `SUM(W${expStart}:W${expEnd})`, v: expTotal, s: S_SUB_M }, { v: baseCur, s: S_SUB_T },
      { f: `SUM(Y${expStart}:Y${expEnd})`, v: expTotal, s: S_SUB_M }
    ]});
    const grandRow = detailRows.length + 1;
    detailRows.push({ cells: [
      { v: "총 원가 합계", s: S_TOT_T }, ...padTot(18),
      { f: `T${intSubRow}+T${extSubRow}`, v: PC.pyRound((d.internal_labor || []).concat(d.external_labor || []).reduce((a, r) => a + num(r.total_mm), 0), 2), s: S_TOT_D },
      { v: "", s: S_TOT_T }, { v: "", s: S_TOT_T }, { v: "", s: S_TOT_T }, { v: baseCur, s: S_TOT_T },
      { f: `Y${intSubRow}+Y${otRow}+Y${extSubRow}+Y${matSubRow}+Y${expSubRow}`, v: s.total_cost, s: S_TOT_M }
    ]});

    // -------------------------------------------------------------------------
    // 2) 사업개요 시트 (프로젝트 개요 전 항목 + UI 순서 원가/손익 요약)
    // -------------------------------------------------------------------------
    const apvs = project.approvers || (st.approvers || []);
    const apvNames = ["기안(PM)", "검토", "사업팀장", "영업팀장", "본부장"];
    const apvText = apvNames.map((t, i) => `${t}: ${(apvs[i] && apvs[i].name) || "-"}`).join("  |  ");
    const intMmTot = PC.pyRound((d.internal_labor || []).reduce((a, r) => a + num(r.total_mm), 0), 2);
    const extMmTot = PC.pyRound((d.external_labor || []).reduce((a, r) => a + num(r.total_mm), 0), 2);
    const allMmTot = PC.pyRound(intMmTot + extMmTot, 2);

    const ovRows = [
      { cells: [{ v: `작업용 사업검토서 — 사업개요 (${project.project_name || project.project_id})`, s: S_TITLE }], merge: [0, 3], ht: 26 },
      { cells: [{ v: "■ 연두: 직접 수정", s: S_LEG_G }, { v: "■ 회색: 자동 수식", s: S_LEG_A }, { v: "■ 파랑: 핵심 합계", s: S_LEG_B }, { v: "환율·단가·드롭다운은 [기준정보] 시트", s: S_NOTE }], ht: 20 },
      { cells: [] },
      { cells: [{ v: "Ⅰ. 프로젝트 개요", s: S_SEC }], merge: [0, 3], ht: 22 },
      { cells: [{ v: "프로젝트 ID", s: S_LBL }, { v: project.project_id || "", s: S_AUTO_T }, { v: "프로젝트명", s: S_LBL }, { v: project.project_name || "", s: S_EDIT_T }] },
      { cells: [{ v: "고객사", s: S_LBL }, { v: project.client_name || "", s: S_EDIT_T }, { v: "프로젝트 Type", s: S_LBL }, { v: project.project_type || "", s: S_EDIT_T }] },
      { cells: [{ v: "수행 PM", s: S_LBL }, { v: project.pm_name || "", s: S_EDIT_T }, { v: "영업 담당", s: S_LBL }, { v: project.sales_rep || "", s: S_EDIT_T }] },
      { cells: [{ v: "계약 기간", s: S_LBL }, { v: `${project.start_date || ""} ~ ${project.end_date || ""} (${months.length}개월)`, s: S_AUTO_T }, { v: "총 투입공수(MM)", s: S_LBL }, { f: `원가상세!T${grandRow}`, v: allMmTot, s: S_AUTO_D }] },
      // Row 9: 계약 매출(B9), 목표 허들률(D9)
      { cells: [{ v: "계약 매출(원)", s: S_LBL }, { v: num(project.contract_revenue), s: S_EDIT_M }, { v: "목표 허들률(%)", s: S_LBL }, { v: num(project.target_hurdle_rate), s: S_EDIT_P }] },
      { cells: [{ v: "내부인력 최소비율(%)", s: S_LBL }, { v: num(project.min_internal_ratio), s: S_EDIT_P }, { v: "기준 통화 / 외환", s: S_LBL }, { v: `${baseCur} (${project.fx_enabled ? "외환 사용" : "단일 통화"})`, s: S_AUTO_C }] },
      { cells: [{ v: "결재선", s: S_LBL }, { v: apvText, s: S_AUTO_T }], merge: [1, 3] },
      { cells: [{ v: "비고 / 메모", s: S_LBL }, { v: project.memo || "", s: S_EDIT_T }], merge: [1, 3] },
      { cells: [] },
      { cells: [{ v: "Ⅱ. 사업원가 및 손익 요약 (UI 원가 구조 순서 · 원가상세 자동 연동)", s: S_SEC }], merge: [0, 3], ht: 22 },
      { cells: [{ v: "항목", s: S_HDR }, { v: "금액(원)", s: S_HDR }, { v: "매출 대비 비중", s: S_HDR }, { v: "비고", s: S_HDR }], ht: 24 },
      { cells: [{ v: "계약 매출", s: S_TOT_T }, { f: "B9", v: s.revenue, s: S_TOT_M }, { f: "IF(B16>0,1,0)", v: s.revenue > 0 ? 1 : 0, s: S_AUTO_P }, { v: "Ⅰ. 프로젝트 개요 연동", s: S_NOTE }] },
      { cells: [{ v: "내부 인건비 (OT 포함)", s: S_LBL }, { f: `원가상세!Y${intSubRow}+원가상세!Y${otRow}`, v: b.internal_labor, s: S_AUTO_M }, { f: "IF(B16>0,B17/B16,0)", v: s.revenue > 0 ? b.internal_labor / s.revenue : 0, s: S_AUTO_P }, { v: `내부 ${intMmTot.toFixed(2)} MM`, s: S_NOTE }] },
      { cells: [{ v: "외주 인건비", s: S_LBL }, { f: `원가상세!Y${extSubRow}`, v: b.external_labor, s: S_AUTO_M }, { f: "IF(B16>0,B18/B16,0)", v: s.revenue > 0 ? b.external_labor / s.revenue : 0, s: S_AUTO_P }, { v: `외주 ${extMmTot.toFixed(2)} MM`, s: S_NOTE }] },
      { cells: [{ v: "재료비", s: S_LBL }, { f: `원가상세!Y${matSubRow}`, v: b.material || 0, s: S_AUTO_M }, { f: "IF(B16>0,B19/B16,0)", v: s.revenue > 0 ? (b.material || 0) / s.revenue : 0, s: S_AUTO_P }, { v: "H/W · S/W · 기자재", s: S_NOTE }] },
      { cells: [{ v: "경비 (일반·인비례·기타)", s: S_LBL }, { f: `원가상세!Y${expSubRow}`, v: expTotal, s: S_AUTO_M }, { f: "IF(B16>0,B20/B16,0)", v: s.revenue > 0 ? expTotal / s.revenue : 0, s: S_AUTO_P }, { v: "일반경비 + 인비례 + 기타", s: S_NOTE }] },
      { cells: [{ v: "총 원가", s: S_TOT_T }, { f: "SUM(B17:B20)", v: s.total_cost, s: S_TOT_M }, { f: "IF(B16>0,B21/B16,0)", v: s.revenue > 0 ? s.total_cost / s.revenue : 0, s: S_AUTO_P }, { v: "원가상세 합계 일치", s: S_NOTE }] },
      { cells: [{ v: "예상 이익", s: S_TOT_T }, { f: "B16-B21", v: s.profit, s: S_TOT_M }, { f: "IF(B16>0,B22/B16,0)", v: s.revenue > 0 ? s.profit / s.revenue : 0, s: S_AUTO_P }, { v: "계약 매출 - 총 원가", s: S_NOTE }] },
      { cells: [{ v: "목표 허들 대비 (%p)", s: S_LBL }, { f: "IF(B16>0,ROUND((B22/B16)*100-D9,1),0)", v: s.revenue > 0 ? PC.pyRound(s.hurdle_gap, 1) : 0, s: S_EDIT_P }, { f: 'IF(B16<=0,"매출 미입력",IF(B23>=0,"달성","미달"))', v: s.revenue > 0 ? (s.hurdle_met ? "달성" : "미달") : "매출 미입력", s: S_AUTO_C }, { v: "예상 이익률(%) - 목표 허들률(%)", s: S_NOTE }] }
    ];

    // -------------------------------------------------------------------------
    // 3) 월별투입(원본) 시트 (22개 고정열 합집합 + 월별 MM · 1줄 헤더 · 재업로드 완벽 반영)
    // -------------------------------------------------------------------------
    const mmRows = [];
    const mmDvs = [];
    const MM_FIXED = 22; // A~V (0..21), months start at W (22)
    const mStartCol = colL(MM_FIXED), mEndCol = colL(MM_FIXED + Math.max(0, months.length - 1));
    const mmLastCol = MM_FIXED + Math.max(0, months.length) - 1;
    mmRows.push({ cells: [{ v: "월별투입(원본) — 내부·외주 전체 등록정보 합집합 (수정·추가 후 [엑셀 열기]로 재업로드 가능)", s: S_TITLE }], merge: [0, mmLastCol], ht: 26 });
    mmRows.push({
      cells: [
        { v: "■ 연두: MM·항목 수정", s: S_LEG_G }, "",
        { v: "■ 노랑: 신규 인력 추가(빈행)", s: S_LEG_Y }, "",
        { v: "■ 회색: 자동 합계/해당없음", s: S_LEG_A }, "",
        { v: "내부 전용(직급·인비례)과 외주 전용(외주업체·외주최종원가)을 분리해 누락 없이 등록·재업로드할 수 있습니다.", s: S_NOTE }
      ],
      merges: [[0, 1], [2, 3], [4, 5], [6, mmLastCol]], ht: 20
    });
    const mmHeaders = [
      "구분", "인력ID", "성명", "직급(내부)", "외주업체", "기술등급",
      "부서", "영역", "시스템", "역할", "제안직무", "제안등급", "근무지", "인비례(Y/N)",
      "통화", "기준단가", "변경1 적용월", "기준단가(변경1)", "변경2 적용월", "기준단가(변경2)",
      "외주최종원가(보정)", "총MM", ...months
    ];
    mmRows.push({ cells: mmHeaders.map(v => ({ v, s: S_HDR })), ht: 24 });

    const mmIntStart = mmRows.length + 1;
    (d.internal_labor || []).forEach((r, idx) => {
      const rn = mmRows.length + 1;
      const es = r.effective_snapshot || { base: num(r.base_rate), chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
      mmRows.push({ cells: [
        { v: "내부", s: S_AUTO_C }, { v: r.staff_id || `I${String(idx + 1).padStart(2, "0")}`, s: S_AUTO_C },
        { v: r.name || "", s: S_EDIT_T }, { v: r.grade || "", s: S_EDIT_C }, { v: "-", s: S_AUTO_C }, { v: r.tech_grade || "", s: S_EDIT_C },
        { v: r.dept || "", s: S_EDIT_T }, { v: r.area || "", s: S_EDIT_T }, { v: r.system || "", s: S_EDIT_C }, { v: r.role || "", s: S_EDIT_T },
        { v: r.prop_role || "", s: S_EDIT_T }, { v: r.prop_level || "", s: S_EDIT_C }, { v: r.site || "", s: S_EDIT_C },
        { v: r.overhead_eligible === false ? "N" : "Y", s: S_EDIT_C },
        { v: (r.currency || baseCur).toUpperCase(), s: S_EDIT_C }, { v: num(es.base), s: S_AUTO_M },
        { v: es.chg1_ym || "", s: S_AUTO_C }, { v: es.chg1_rate ? num(es.chg1_rate) : "", s: S_AUTO_M },
        { v: es.chg2_ym || "", s: S_AUTO_C }, { v: es.chg2_rate ? num(es.chg2_rate) : "", s: S_AUTO_M },
        { v: "-", s: S_AUTO_C },
        { f: months.length ? `SUM(${mStartCol}${rn}:${mEndCol}${rn})` : "0", v: num(r.total_mm), s: S_AUTO_D },
        ...months.map(m => ({ v: num((r.mm || {})[m]), s: S_EDIT_D }))
      ]});
    });
    for (let k = 0; k < BLANK_INT; k++) {
      const rn = mmRows.length + 1;
      mmRows.push({ cells: [
        { v: "내부", s: S_ADD_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "-", s: S_AUTO_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_T },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C }, { v: "Y", s: S_ADD_C },
        { v: baseCur, s: S_ADD_C }, { v: "", s: S_ADD_M },
        { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M },
        { v: "-", s: S_AUTO_C },
        { f: months.length ? `SUM(${mStartCol}${rn}:${mEndCol}${rn})` : "0", v: 0, s: S_AUTO_D },
        ...months.map(() => ({ v: "", s: S_ADD_D }))
      ]});
    }
    const mmIntEnd = mmRows.length;
    mmDvs.push({ sqref: `D${mmIntStart}:D${mmIntEnd}`, formula: R_INT_G });
    mmDvs.push({ sqref: `F${mmIntStart}:F${mmIntEnd}`, formula: R_EXT_G });
    mmDvs.push({ sqref: `G${mmIntStart}:G${mmIntEnd}`, formula: R_DEPT });
    mmDvs.push({ sqref: `H${mmIntStart}:H${mmIntEnd}`, formula: R_AREA });
    mmDvs.push({ sqref: `I${mmIntStart}:I${mmIntEnd}`, formula: R_SYS });
    mmDvs.push({ sqref: `K${mmIntStart}:K${mmIntEnd}`, formula: R_PROLE });
    mmDvs.push({ sqref: `L${mmIntStart}:L${mmIntEnd}`, formula: R_PLVL });
    mmDvs.push({ sqref: `M${mmIntStart}:M${mmIntEnd}`, formula: R_SITE });
    mmDvs.push({ sqref: `N${mmIntStart}:N${mmIntEnd}`, formula: R_YN });
    mmDvs.push({ sqref: `O${mmIntStart}:O${mmIntEnd}`, formula: R_FX });

    const mmExtStart = mmRows.length + 1;
    (d.external_labor || []).forEach((r, idx) => {
      const rn = mmRows.length + 1;
      const es = r.effective_snapshot || { base: num(r.applied_rate), chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
      mmRows.push({ cells: [
        { v: "외주", s: S_AUTO_C }, { v: r.staff_id || `E${String(idx + 1).padStart(2, "0")}`, s: S_AUTO_C },
        { v: r.name || "", s: S_EDIT_T }, { v: "-", s: S_AUTO_C }, { v: r.vendor || "", s: S_EDIT_C }, { v: r.grade || "", s: S_EDIT_C },
        { v: r.dept || "", s: S_EDIT_T }, { v: r.area || "", s: S_EDIT_T }, { v: r.system || "", s: S_EDIT_C }, { v: r.role || "", s: S_EDIT_T },
        { v: r.prop_role || "", s: S_EDIT_T }, { v: r.prop_level || "", s: S_EDIT_C }, { v: r.site || "", s: S_EDIT_C }, { v: "-", s: S_AUTO_C },
        { v: (r.currency || baseCur).toUpperCase(), s: S_EDIT_C }, { v: num(es.base), s: S_EDIT_M },
        { v: es.chg1_ym || "", s: S_EDIT_C }, { v: es.chg1_rate ? num(es.chg1_rate) : "", s: S_EDIT_M },
        { v: es.chg2_ym || "", s: S_EDIT_C }, { v: es.chg2_rate ? num(es.chg2_rate) : "", s: S_EDIT_M },
        { v: !PC.isBlank(r.manual_final_cost) ? num(r.manual_final_cost) : "", s: S_EDIT_M },
        { f: months.length ? `SUM(${mStartCol}${rn}:${mEndCol}${rn})` : "0", v: num(r.total_mm), s: S_AUTO_D },
        ...months.map(m => ({ v: num((r.mm || {})[m]), s: S_EDIT_D }))
      ]});
    });
    for (let k = 0; k < BLANK_EXT; k++) {
      const rn = mmRows.length + 1;
      mmRows.push({ cells: [
        { v: "외주", s: S_ADD_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "-", s: S_AUTO_C }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_T },
        { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C }, { v: "-", s: S_AUTO_C },
        { v: baseCur, s: S_ADD_C }, { v: "", s: S_ADD_M },
        { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_M },
        { v: "", s: S_ADD_M },
        { f: months.length ? `SUM(${mStartCol}${rn}:${mEndCol}${rn})` : "0", v: 0, s: S_AUTO_D },
        ...months.map(() => ({ v: "", s: S_ADD_D }))
      ]});
    }
    const mmExtEnd = mmRows.length;
    mmDvs.push({ sqref: `E${mmExtStart}:E${mmExtEnd}`, formula: R_VEND });
    mmDvs.push({ sqref: `F${mmExtStart}:F${mmExtEnd}`, formula: R_EXT_G });
    mmDvs.push({ sqref: `G${mmExtStart}:G${mmExtEnd}`, formula: R_DEPT });
    mmDvs.push({ sqref: `H${mmExtStart}:H${mmExtEnd}`, formula: R_AREA });
    mmDvs.push({ sqref: `I${mmExtStart}:I${mmExtEnd}`, formula: R_SYS });
    mmDvs.push({ sqref: `K${mmExtStart}:K${mmExtEnd}`, formula: R_PROLE });
    mmDvs.push({ sqref: `L${mmExtStart}:L${mmExtEnd}`, formula: R_PLVL });
    mmDvs.push({ sqref: `M${mmExtStart}:M${mmExtEnd}`, formula: R_SITE });
    mmDvs.push({ sqref: `O${mmExtStart}:O${mmExtEnd}`, formula: R_FX });

    mmRows.push({ cells: [
      { v: "합계", s: S_TOT_T }, ...padTot(20),
      { f: `SUM(V${mmIntStart}:V${mmExtEnd})`, v: allMmTot, s: S_TOT_D },
      ...months.map((m, mi) => {
        const cL = colL(MM_FIXED + mi);
        const mSum = PC.pyRound((d.internal_labor || []).concat(d.external_labor || []).reduce((a, r) => a + num((r.mm || {})[m]), 0), 2);
        return { f: `SUM(${cL}${mmIntStart}:${cL}${mmExtEnd})`, v: mSum, s: S_SUB_D };
      })
    ]});

    // -------------------------------------------------------------------------
    // 4) 분할계약 시트
    // -------------------------------------------------------------------------
    const phRows = [
      { cells: [{ v: "작업용 사업검토서 — 분할계약", s: S_TITLE }], merge: [0, 9], ht: 26 },
      { cells: ["회차", "단계명", "시작월", "종료월", "매출", "원가", "이익", "이익률(%)", "내부인건비", "외주인건비"].map(v => ({ v, s: S_HDR })), ht: 24 }
    ];
    const phStart = phRows.length + 1;
    (calc.phases || []).forEach((ph, idx) => {
      const rn = phRows.length + 1;
      phRows.push({ cells: [
        { v: `${idx + 1}회차`, s: S_AUTO_C }, { v: ph.title || "", s: S_EDIT_T }, { v: ph.start_ym || "", s: S_EDIT_C }, { v: ph.end_ym || "", s: S_EDIT_C },
        { v: num(ph.revenue), s: S_EDIT_M }, { v: num(ph.cost), s: S_AUTO_M },
        { f: `E${rn}-F${rn}`, v: num(ph.profit), s: S_AUTO_M },
        { f: `IF(E${rn}>0,ROUND((G${rn}/E${rn})*100,1),0)`, v: num(ph.margin_rate), s: S_AUTO_D },
        { v: num(ph.internal_labor), s: S_AUTO_M }, { v: num(ph.external_labor), s: S_AUTO_M }
      ]});
    });
    for (let k = 0; k < 5; k++) {
      const rn = phRows.length + 1;
      phRows.push({ cells: [
        { v: "", s: S_ADD_C }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_M }, { v: "", s: S_ADD_M },
        { f: `IF(AND(E${rn}="",F${rn}=""),0,N(E${rn})-N(F${rn}))`, v: 0, s: S_AUTO_M },
        { f: `IF(N(E${rn})>0,ROUND((G${rn}/E${rn})*100,1),0)`, v: 0, s: S_AUTO_D },
        { v: "", s: S_ADD_M }, { v: "", s: S_ADD_M }
      ]});
    }
    const phEnd = phRows.length;
    const phTotR = phRows.length + 1;
    phRows.push({ cells: [
      { v: "합계", s: S_TOT_T }, { v: "", s: S_TOT_T }, { v: "", s: S_TOT_T }, { v: "", s: S_TOT_T },
      { f: `SUM(E${phStart}:E${phEnd})`, v: (calc.phases || []).reduce((a, x) => a + num(x.revenue), 0), s: S_TOT_M },
      { f: `SUM(F${phStart}:F${phEnd})`, v: (calc.phases || []).reduce((a, x) => a + num(x.cost), 0), s: S_TOT_M },
      { f: `E${phTotR}-F${phTotR}`, v: (calc.phases || []).reduce((a, x) => a + num(x.profit), 0), s: S_TOT_M },
      { f: `IF(E${phTotR}>0,ROUND((G${phTotR}/E${phTotR})*100,1),0)`, v: 0, s: S_AUTO_D },
      { f: `SUM(I${phStart}:I${phEnd})`, v: (calc.phases || []).reduce((a, x) => a + num(x.internal_labor), 0), s: S_SUB_M },
      { f: `SUM(J${phStart}:J${phEnd})`, v: (calc.phases || []).reduce((a, x) => a + num(x.external_labor), 0), s: S_SUB_M }
    ]});

    // -------------------------------------------------------------------------
    // 5) 견적내용 시트
    // -------------------------------------------------------------------------
    const est = calc.estimate || { labor: [], items: [] };
    const estRows = [
      { cells: [{ v: "작업용 사업검토서 — 견적내용", s: S_TITLE }], merge: [0, 5], ht: 26 },
      { cells: ["구분", "제안직무 / 항목", "제안등급 / 단위", "근무지 / 수량", "MM / 단가", "금액(원)"].map(v => ({ v, s: S_HDR })), ht: 24 }
    ];
    const estDvs = [];
    const estLabStart = estRows.length + 1;
    (est.labor || []).forEach(r => {
      estRows.push({ cells: [
        { v: "인건비", s: S_AUTO_C }, { v: r.role || "", s: S_EDIT_T }, { v: r.level || "", s: S_EDIT_C },
        { v: r.site || "", s: S_EDIT_C }, { v: num(r.mm), s: S_EDIT_D }, { v: num(r.amount), s: S_AUTO_M }
      ]});
    });
    for (let k = 0; k < 5; k++) {
      estRows.push({ cells: [
        { v: "인건비", s: S_ADD_C }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_C }, { v: "", s: S_ADD_D }, { v: "", s: S_ADD_M }
      ]});
    }
    const estLabEnd = estRows.length;
    estDvs.push({ sqref: `B${estLabStart}:B${estLabEnd}`, formula: R_PROLE });
    estDvs.push({ sqref: `C${estLabStart}:C${estLabEnd}`, formula: R_PLVL });
    estDvs.push({ sqref: `D${estLabStart}:D${estLabEnd}`, formula: R_SITE });

    const estItemStart = estRows.length + 1;
    (est.items || []).forEach(r => {
      const rn = estRows.length + 1;
      estRows.push({ cells: [
        { v: "기타항목", s: S_AUTO_C }, { v: r.name || r.item_name || "", s: S_EDIT_T }, { v: r.unit || r.spec || "식", s: S_EDIT_C },
        { v: num(r.qty), s: S_EDIT_D }, { v: num(r.unit_price), s: S_EDIT_M }, { f: `ROUND(D${rn}*E${rn},0)`, v: num(r.amount), s: S_AUTO_M }
      ]});
    });
    for (let k = 0; k < 5; k++) {
      const rn = estRows.length + 1;
      estRows.push({ cells: [
        { v: "기타항목", s: S_ADD_C }, { v: "", s: S_ADD_T }, { v: "", s: S_ADD_C },
        { v: "", s: S_ADD_D }, { v: "", s: S_ADD_M }, { f: `IF(AND(D${rn}="",E${rn}=""),0,ROUND(N(D${rn})*N(E${rn}),0))`, v: 0, s: S_AUTO_M }
      ]});
    }
    const estItemEnd = estRows.length;
    estRows.push({ cells: [
      { v: "견적 합계 (공급가)", s: S_TOT_T }, { v: "", s: S_TOT_T }, { v: "", s: S_TOT_T }, { v: "", s: S_TOT_T }, { v: "", s: S_TOT_T },
      { f: `SUM(F${estLabStart}:F${estItemEnd})`, v: num(est.supply_total), s: S_TOT_M }
    ]});

    // -------------------------------------------------------------------------
    // 6) 편집가이드 시트
    // -------------------------------------------------------------------------
    const guideRows = [
      { cells: [{ v: "작업용 사업검토서 — 색상 구분 및 편집·재업로드 가이드", s: S_TITLE }], merge: [0, 2], ht: 26 },
      { cells: [{ v: "색상 구분", s: S_HDR }, { v: "의미", s: S_HDR }, { v: "사용 방법", s: S_HDR }], ht: 24 },
      { cells: [{ v: "연두색 (직접 수정)", s: S_LEG_G }, { v: "기존 항목 수정 가능 셀", s: S_LBL }, { v: "계약매출, 허들률, 환율, 월별 MM, 외주 최종원가 등 직접 수정 가능", s: S_NOTE }] },
      { cells: [{ v: "노란색 (행 추가)", s: S_LEG_Y }, { v: "신규 항목 추가용 빈행", s: S_LBL }, { v: "수식·서식·드롭다운이 미리 적용되어 있어 값을 채우면 합계에 자동 반영", s: S_NOTE }] },
      { cells: [{ v: "회색 (자동 수식)", s: S_LEG_A }, { v: "수식 자동계산 / 참조 셀", s: S_LBL }, { v: "직접 수정하지 마세요. 입력값 변경 시 Excel 수식으로 자동 재계산", s: S_NOTE }] },
      { cells: [{ v: "파란색 (핵심 합계)", s: S_LEG_B }, { v: "주요 소계 · 총합계 강조", s: S_LBL }, { v: "사업개요·원가상세·분할계약·견적내용의 핵심 손익 지표", s: S_NOTE }] },
      { cells: [] },
      { cells: [{ v: "시트명", s: S_HDR }, { v: "편집 가능 영역", s: S_HDR }, { v: "재업로드([엑셀 열기]) 반영 규칙", s: S_HDR }], ht: 24 },
      { cells: [{ v: "사업개요", s: S_LBL }, { v: "프로젝트명, 고객사, Type, PM, 영업담당, 계약 매출(B9), 목표 허들률(D9), 내부인력 최소비율(B10), 메모", s: S_NOTE }, { v: "수정된 프로젝트 기본정보와 매출·허들률·최소비율이 앱에 반영됩니다.", s: S_NOTE }] },
      { cells: [{ v: "기준정보", s: S_LBL }, { v: "외환·환율표(B5:B9), 직급·업체 단가 및 드롭다운 기준 목록(경비 조건부 INDIRECT 포함)", s: S_NOTE }, { v: "환율 변경 시 원가상세가 자동 재계산되며 앱 환율에도 반영됩니다.", s: S_NOTE }] },
      { cells: [{ v: "원가상세", s: S_LBL }, { v: "내부·외주 전체 합집합 열 + 경비 조건부(INDIRECT) 드롭다운 + 환율 수식 검산", s: S_NOTE }, { v: "경비 A열 구분(일반경비/인비례경비/기타경비)에 따라 C열 항목이 자동 필터링됩니다.", s: S_NOTE }] },
      { cells: [{ v: "월별투입(원본)", s: S_LBL }, { v: "내부·외주 합집합 전체 등록정보(직급·외주업체·부서·영역·시스템·역할·제안직무/등급·인비례·단가·월별 MM)", s: S_NOTE }, { v: "인력ID 기준 매칭되며 기존 수정·신규 추가 인력의 모든 속성이 누락 없이 앱에 반영됩니다.", s: S_NOTE }] },
      { cells: [{ v: "분할계약 / 견적내용", s: S_LBL }, { v: "분할계약 회차별 매출·기간, 견적 인건비·기타항목(드롭다운 지원)", s: S_NOTE }, { v: "오프라인 검토·시뮬레이션 및 결재 보고서 작성의 기초 자료로 활용합니다.", s: S_NOTE }] },
      { cells: [{ v: "State_Master (숨김)", s: S_LBL }, { v: "삭제·수정 금지 (프로젝트 원본 스냅샷)", s: S_NOTE }, { v: "8,000자 안전 청크로 저장되어 Excel 깨짐 없이 앱에서 원본을 복원합니다.", s: S_NOTE }] }
    ];

    const sheets = [
      { name: "사업개요", cols: [22, 26, 22, 34], rows: ovRows, freeze: { x: 0, y: 3 } },
      {
        name: "원가상세",
        cols: [13, 10, 18, 13, 14, 15, 16, 14, 13, 15, 14, 12, 11, 13, 14, 15, 18, 15, 18, 10, 18, 13, 18, 9, 16],
        rows: detailRows, validations: detailDvs, freeze: { x: 3, y: 3 }
      },
      {
        name: "월별투입(원본)",
        cols: [9, 10, 13, 13, 14, 12, 16, 14, 13, 15, 14, 12, 11, 13, 9, 14, 15, 18, 15, 18, 20, 10, ...months.map(() => 11)],
        rows: mmRows, validations: mmDvs, freeze: { x: 3, y: 3 }
      },
      { name: "분할계약", cols: [10, 20, 12, 12, 16, 16, 16, 13, 16, 16], rows: phRows, freeze: { x: 0, y: 2 } },
      { name: "견적내용", cols: [12, 24, 16, 15, 15, 16], rows: estRows, validations: estDvs, freeze: { x: 0, y: 2 } },
      { name: "기준정보", cols: [14, 16, 26, 18, 15, 18, 18, 12, 12, 14, 16, 14, 13, 15, 12, 11, 11, 14, 16, 15, 16], rows: refRows, freeze: { x: 0, y: 4 } },
      { name: "편집가이드", cols: [22, 46, 60], rows: guideRows, freeze: { x: 0, y: 2 } },
      { name: "State_Master", hidden: true, cols: [100], rows: X.jsonRows(project) }
    ];
    sheets.definedNames = definedNames;
    return sheets;
  }

  // ---------- 작업용 사업검토서 재업로드 파싱 (State_Master 기반 + 시트 수정분 오버레이) ----------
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

  PC.Workbook = { SCHEMA, projectSheets, integrationSheets, masterSheets, settingsFrom, auditRowsOf, readStateJson, workingReviewSheets, parseWorkingReview };
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Workbook;
})(typeof window !== "undefined" ? window : globalThis);
