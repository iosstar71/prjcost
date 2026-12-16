// =============================================================================
// 핵심 입력 탭 — 프로젝트 정보 · 내부/외주 인력 · 경비 · 분할계약 · 견적서 (js/views/core.js)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { esc, won, man, num, icon, mmFmt, CURRENCIES, fxSym, fxAmt, fxFmt } = PC;
  const M = PC.Model;
  const V = PC._V;
  const {
    args, btn, foldChip, del, money, inp, mmValStr, mmInp, fxBadge, baseAmt, shortPeriod,
    fxBreakdownLine, fxInpWrap, fxFootLine, sel, chk, field, head, subHead,
    empty, sumBy, amtPct, GRID_HINT, gridTable, monthCols,
    systemCol, siteCol, offCol, propCols, deptChoices, deptColumn, sortBtn,
    rateChanges, rateTitle, rateNote, rateNotes, empCol, empNotes, empView,
    sandboxDiffSet, sandboxDiffChip, laborTab, mmTarget, ratioBanner, levelOpts
  } = V;

  function info(p, c, ctx) {
    const dateType = p.date_mode === "date" ? "date" : "month";
    const toMode = v => (dateType === "date" ? (String(v || "").length === 7 ? `${v}-01` : v) : String(v || "").slice(0, 7));
    const fileText = ctx.file ? `projects/${ctx.file}` : "저장 전 — 처음 저장할 때 프로젝트 ID 로 파일 이름이 정해집니다";
    const s = c.summary, fx = PC.Calc.fxSummary(p, c);
    const ir = s.internal_ratio || { actual: 0, target: 0, met: true, basis: "mm" };
    const compOpen = (ctx.compOpen && ctx.compOpen.info) || {};
    const compList = PC.Calc.phaseMatrix(p, c).composition;
    const anyOpen = compList.some(g => g.items.length > 0 && compOpen[g.key]);
    const hasDetails = compList.some(g => g.items.length > 0);
    const periodText = c.months.length ? `${c.months[0].slice(2).replace("-", ".")}~${c.months[c.months.length - 1].slice(2).replace("-", ".")} (${c.months.length}개월)` : "-";
    const foreignCurs = fx.enabled ? (fx.used_currencies || []).filter(cur => cur !== "KRW") : [];
    const hasForeign = foreignCurs.length > 0;
    const comp = compList.map(g => {
      const fxLine = hasForeign ? fxBreakdownLine(fx.group_by_currency[g.key], true) : "";
      const isOpen = !!compOpen[g.key];
      const canToggle = g.items.length > 0;
      const chev = canToggle ? `<span class="comp-chev">${isOpen ? icon("chevDown", "ic-xs") : icon("chevRight", "ic-xs")}</span>` : `<span class="comp-chev muted">·</span>`;
      const cntTag = canToggle ? `<span class="comp-cnt">${g.items.length}</span>` : "";
      const rowAttr = canToggle ? ` class="cg clickable" data-act="toggleCompGroup" data-args="${args("info", g.key)}" title="클릭하여 세부 항목 ${isOpen ? "접기" : "펼치기"}"` : ` class="cg"`;
      return `
      <tr${rowAttr}><td class="l">${chev}<b>${esc(g.label)}</b>${cntTag}</td><td class="num"><b>${baseAmt(g.amount, p)}</b>${fxLine ? `<span class="fx-subline">${esc(fxLine)}</span>` : ""}</td><td class="num"><b>${g.share.toFixed(1)}%</b></td><td class="bar-cell"><span class="bar"><i class="k-${g.key}" style="width:${Math.min(100, g.share)}%"></i></span></td></tr>
      ${isOpen ? g.items.map(it => {
        const origTxt = it.currency && it.currency !== (p.base_currency || "KRW") && it.orig_amount !== undefined
          ? `${fxAmt(it.orig_amount, it.currency, true)}<span class="sub-fx-val">${baseAmt(it.amount, p)}</span>`
          : baseAmt(it.amount, p);
        return `<tr class="ci"><td class="l">${esc(it.name)}</td><td class="num">${origTxt}</td><td class="num">${it.share.toFixed(1)}%</td><td class="bar-cell"><span class="bar thin"><i class="k-${g.key}" style="width:${Math.min(100, it.share)}%"></i></span></td></tr>`;
      }).join("") : ""}`;
    }).join("");

    const marginTxt = s.revenue > 0 ? `${s.margin_rate.toFixed(1)}%` : "-";
    const costPctTxt = s.revenue > 0 ? `${num(s.cost_ratio).toFixed(1)}%` : "-";
    const costBarW = s.revenue > 0 ? Math.min(100, (s.total_cost / s.revenue) * 100) : 0;
    const profBarW = s.revenue > 0 && s.margin_rate > 0 ? Math.min(100, s.margin_rate) : 0;
    const fxAllLine = hasForeign ? `${won(fx.by_currency.KRW || 0)} + ${foreignCurs.map(cur => fxAmt(fx.by_currency[cur] || 0, cur, true)).join(" + ")}` : "";
    const fxSubTotalRows = hasForeign ? `
      <tr class="fx-sub-total"><td class="l">원화 원가 합계</td><td class="num">${won(fx.by_currency.KRW || 0)}</td><td class="num muted">KRW</td><td></td></tr>
      ${foreignCurs.map(cur => {
        const cm = PC.fxMeta(cur), r = (fx.rates && fx.rates[cur]) ? fx.rates[cur] : cm.defRate;
        return `<tr class="fx-sub-total"><td class="l">${esc(cm.name)} 원가 합계</td><td class="num">${esc(fxAmt(fx.by_currency[cur] || 0, cur, true))}</td><td class="num muted">환율 ${esc(won(r))}</td><td></td></tr>`;
      }).join("")}` : "";

    const totMm = num(ir.total_mm), intMm = num(ir.internal_mm), extMm = num(ir.external_mm);
    const intMmPct = totMm > 0 ? (intMm / totMm) * 100 : 0;
    const extMmPct = totMm > 0 ? (extMm / totMm) * 100 : 0;
    const tgtPct = num(ir.target);
    const tgtMm = totMm > 0 && tgtPct > 0 ? PC.pyRound((totMm * tgtPct) / 100, 2) : 0;
    const mmMet = tgtPct <= 0 || intMmPct >= tgtPct;

    return head("info", "프로젝트 개요", fileText,
      ctx.file ? btn("프로젝트 지우기", "deleteProject", [], "sm danger", "파일은 backups/deleted 로 옮겨집니다", "trash") : "")
      + `<div class="info-layout"><div class="form-grid">
      ${ctx.file
        ? field("프로젝트 ID", `<div class="cell-flex"><input type="text" value="${esc(p.project_id)}" readonly aria-label="프로젝트 ID" class="readonly-inp">${btn("ID 변경", "changeProjectId", [], "sm", "새 파일로 복사하거나 파일 이름도 바꿔 바로 저장")}</div>`, { help: "저장한 프로젝트는 [ID 변경]으로 — 파일 이름과 함께 바뀝니다" })
        : field("프로젝트 ID", inp("project_id", p.project_id))}
      ${field("프로젝트명", inp("project_name", p.project_name), { span2: true })}
      ${field("고객사", inp("client_name", p.client_name))}
      ${field("프로젝트 PM", inp("pm_name", p.pm_name, { ph: "예: 김철수 PM" }))}
      ${field("영업대표", inp("sales_rep", p.sales_rep, { ph: "예: 박영희 매니저" }))}
      ${field("기간 입력 단위", sel("date_mode", p.date_mode || "month", [{ v: "month", t: "월 (YYYY-MM)" }, { v: "date", t: "일자 (YYYY-MM-DD)" }]))}
      ${field("시작", inp("start_date", toMode(p.start_date), { type: dateType }))}
      ${field("종료", inp("end_date", toMode(p.end_date), { type: dateType }), { help: `${c.months.length}개월 · ${c.months[0] || ""} ~ ${c.months[c.months.length - 1] || ""}` })}
      ${field("계약 매출", inp("contract_revenue", p.contract_revenue, { money: true }))}
      ${field("목표 허들률 (%)", inp("target_hurdle_rate", p.target_hurdle_rate, { type: "number", step: "0.1" }))}
      ${field("내부인력 목표율 (%)", inp("min_internal_ratio", p.min_internal_ratio || "", { type: "number", step: "0.1", ph: "0 (제한 없음)" }), { help: "공수(MM) 기준 내부인력 의무 투입 목표" })}
      ${field("프로젝트 Type", inp("project_type", p.project_type, { ph: "예: SI-AD" }))}
      ${field("프로젝트 설명", `<textarea rows="4" data-bind="description" data-type="text" placeholder="배경 · 범위 · 특이사항">${esc(p.description)}</textarea>`, { full: true })}
    </div>
    <section class="sub-card comp-card">${subHead("원가 구성", `기간 ${periodText}${fx.multi_currency ? " · 설정 환율 적용" : ""}`, hasDetails ? foldChip(anyOpen ? "모두 접기" : "모두 펼치기", "toggleCompAll", ["info"], anyOpen, "원가 구성 세부 항목 전체 펼치기/접기") : "")}
      <table class="comp">
      <thead>
        <tr><th class="l">항목</th><th class="num">금액</th><th class="num">비율</th><th class="bar-cell">비중</th></tr>
      </thead>
      <tbody>
        <tr class="rev-row"><td class="l"><b>계약 매출</b></td><td class="num"><b>${baseAmt(s.revenue, p)}</b></td><td class="num muted">${s.revenue > 0 ? "100.0%" : "-"}</td><td></td></tr>
        <tr class="em"><td class="l"><b>${hasForeign ? "원화기준 총 원가" : "총 원가"}</b>${hasForeign ? '<span class="fx-subline">기준환율 적용</span>' : ""}</td><td class="num"><b>${baseAmt(s.total_cost, p)}</b>${fxAllLine ? `<span class="fx-subline">${esc(fxAllLine)}</span>` : ""}</td><td class="num"><b>${costPctTxt}</b></td><td class="bar-cell"><span class="bar"><i class="k-internal_labor" style="width:${costBarW.toFixed(1)}%"></i></span></td></tr>
        <tr class="profit-row"><td class="l"><b>예상 이익 · 이익률</b>${hasForeign ? '<span class="fx-subline">기준환율 적용</span>' : ""}</td><td class="num"><b>${baseAmt(s.profit, p)}</b></td><td class="num ${s.revenue > 0 ? (s.hurdle_met ? "ok" : "bad") : ""}"><b>${marginTxt}</b></td><td class="bar-cell"><span class="bar"><i class="k-expense" style="width:${profBarW.toFixed(1)}%"></i></span></td></tr>
        <tr><td class="l">목표 허들률${s.revenue > 0 && s.hurdle_rate > 0 ? ` <span class="tag ${s.hurdle_met ? "ok" : "bad"}">${s.hurdle_met ? "달성" : "미달"}</span>` : ""}</td><td></td><td class="num"><b>${s.hurdle_rate.toFixed(1)}%</b></td><td></td></tr>
        <tr class="${s.revenue > 0 ? (s.hurdle_met ? "ok" : "bad") : ""}"><td class="l">허들 대비 차이</td><td></td><td class="num"><b>${s.hurdle_gap >= 0 ? "+" : ""}${s.hurdle_gap.toFixed(1)}%p</b></td><td></td></tr>
        <tr class="sec-divider"><td colspan="4">원가 세부 내역 (총 원가 대비 비중${hasForeign ? " · 통화 자동 분리" : ""})</td></tr>
        ${comp}
        ${fxSubTotalRows}
        <tr class="sec-divider"><td colspan="4">인력 구성 (공수 MM 기준)</td></tr>
        <tr class="em"><td class="l"><b>총 투입</b></td><td class="num"><b>${mmFmt(totMm)} MM</b></td><td class="num"><b>${totMm > 0 ? "100.0%" : "-"}</b></td><td class="bar-cell"><span class="bar"><i class="k-internal_labor" style="width:${totMm > 0 ? 100 : 0}%"></i></span></td></tr>
        <tr><td class="l">내부 인력</td><td class="num">${mmFmt(intMm)} MM</td><td class="num">${intMmPct.toFixed(1)}%</td><td class="bar-cell"><span class="bar thin"><i class="k-internal_labor" style="width:${Math.min(100, intMmPct).toFixed(1)}%"></i></span></td></tr>
        <tr><td class="l">외주 인력</td><td class="num">${mmFmt(extMm)} MM</td><td class="num">${extMmPct.toFixed(1)}%</td><td class="bar-cell"><span class="bar thin"><i class="k-external_labor" style="width:${Math.min(100, extMmPct).toFixed(1)}%"></i></span></td></tr>
        ${tgtPct > 0 ? `<tr><td class="l">내부인력 목표 <span class="tag ${mmMet ? "ok" : "bad"}">${mmMet ? "달성" : "미달"}</span></td><td class="num">${mmFmt(tgtMm)} MM</td><td class="num"><b>${tgtPct.toFixed(1)}%</b></td><td class="bar-cell"><span class="bar thin"><i class="k-custom_cost" style="width:${Math.min(100, tgtPct).toFixed(1)}%"></i></span></td></tr>` : ""}
      </tbody></table>
    </section></div>`;
  }

  // ---------------- 인력 표 (내부 · 외주 공통) ----------------
  // 시스템(프로젝트 기준정보) · 고객 제안 직무 · 등급(마스터 — 견적서에 씀, 인력 표에서는 부가정보)

  function internal(p, c, ctx) {
    const grades = (p.settings.internal_grades || []).map(g => g.grade), areas = p.settings.areas || [];
    return laborTab("internal_labor", p, c, {
      orgCols: [
        { b: "area", t: "text", l: "영역", th: `<th>영역</th>`, cell: (r, base) => `<td>${sel(`${base}.area`, r.area || "", [{ v: "", t: "-" }].concat(areas), { label: "영역", cls: "s-md" })}</td>` },
        systemCol(p),
        { b: "role", t: "text", l: "역할", th: `<th class="l">역할</th>`, cell: (r, base) => `<td class="l">${inp(`${base}.role`, r.role, { cls: "w-sm", ph: "PM/PL/개발", label: "역할" })}</td>` },
        ...deptColumn(p)
      ],
      coreCols: [
        { b: "name", t: "text", l: "성명", th: `<th class="l">성명</th>`, cell: (r, base, i) => `<td class="l"><div class="name-fx-wrap">${inp(`${base}.name`, r.name, { cls: "w-ko5", label: "성명" })}${r._sim_virtual ? '<span class="sim-virt-tag" title="시나리오 시뮬레이션에서 자동 생성된 행">시뮬생성</span>' : ""}${fxBadge(p, "internal_labor", i, r)}</div></td>` },
        { b: "grade", t: "text", l: "직급", th: `<th>직급</th>`, cell: (r, base) => `<td>${sel(`${base}.grade`, r.grade || "", grades, { label: "직급", cls: "s-ko5" })}</td>` },
        { b: "tech_grade", t: "text", l: "기술등급", th: `<th>기술등급</th>`, cell: (r, base) => `<td>${sel(`${base}.tech_grade`, r.tech_grade || "", [{ v: "", t: "-" }].concat(p.settings.external_grades || []), { label: "기술등급", cls: "s-ko5" })}</td>` },
        { b: "target_mm", t: "mm", l: "총MM", th: `<th>총 MM</th>`, cell: (r, base, i) => mmTarget("internal_labor", r, base, i) }
      ],
      propCols: [
        ...propCols(p),
        ...(M.feat(p, "sites") ? [siteCol(p)] : [offCol("sites", "근무지")]),
        { b: "overhead_eligible", t: "bool", l: "인비례", th: `<th title="내부 인비례 경비(MM × 기준금액)를 매길 인력 — 같은 사람의 일부 달만 빼려면 [이 달부터 나누기]로 나눠 한 줄만 체크">인비례</th>`, cell: (r, base) => `<td class="c">${chk(`${base}.overhead_eligible`, r.overhead_eligible, "인비례")}</td>` },
        empCol(p, "사번", "사번 — 비우면 임시 ID(프로젝트ID-I01). 프로젝트 · 연도가 바뀌어도 같은 사람을 잇는 키")
      ]
    }, {
      icon: "users", title: "내부 인력 투입 계획", addLabel: "내부 인력",
      total: c.summary.breakdown.internal_labor,
      byEmp: !!(ctx.empView || {}).internal_labor,
      colGroups: (ctx.colGroups || {}).internal_labor,
      selRow: (ctx.selRow || {}).internal_labor,
      syncDismissed: !!(ctx.syncDismissed || {}).internal_labor,
      sandbox: ctx.sandbox,
      sbDiffOnly: !!ctx.sbDiffOnly,
      top: ratioBanner(c) + `<div class="form-grid compact raise-bar">${field("OT비용 (프로젝트 전체)", inp("ot_cost", p.ot_cost || "", { money: true, ph: "0", label: "OT비용" }), { help: "내부 인건비(노무비)에 들어가고 달에는 고르게 나눔" })}</div>`
    });
  }

  function external(p, c, ctx) {
    const vendors = [...new Set((p.settings.vendor_rates || []).map(v => v.vendor))];
    const grades = p.settings.external_grades || [], areas = p.settings.areas || [];
    return laborTab("external_labor", p, c, {
      orgCols: [
        { b: "area", t: "text", l: "영역", th: `<th>영역</th>`, cell: (r, base) => `<td>${sel(`${base}.area`, r.area || "", [{ v: "", t: "-" }].concat(areas), { label: "영역", cls: "s-md" })}</td>` },
        systemCol(p),
        { b: "role", t: "text", l: "역할", th: `<th class="l">역할</th>`, cell: (r, base) => `<td class="l">${inp(`${base}.role`, r.role, { cls: "w-sm", ph: "개발/디자인", label: "역할" })}</td>` },
        ...deptColumn(p)
      ],
      coreCols: [
        { b: "name", t: "text", l: "성명", th: `<th class="l">성명</th>`, cell: (r, base, i) => `<td class="l"><div class="name-fx-wrap">${inp(`${base}.name`, r.name, { cls: "w-ko5", label: "성명" })}${r._sim_virtual ? '<span class="sim-virt-tag" title="시나리오 시뮬레이션에서 자동 생성된 행">시뮬생성</span>' : ""}${fxBadge(p, "external_labor", i, r)}</div></td>` },
        { b: "vendor", t: "text", l: "협력사", th: `<th>협력사</th>`, cell: (r, base) => `<td>${sel(`${base}.vendor`, r.vendor || "", vendors, { label: "외주업체", cls: "s-md" })}</td>` },
        { b: "grade", t: "text", l: "기술등급", th: `<th>기술등급</th>`, cell: (r, base) => `<td>${sel(`${base}.grade`, r.grade || "", grades, { label: "기술등급", cls: "s-ko5" })}</td>` },
        { b: "target_mm", t: "mm", l: "총MM", th: `<th>총 MM</th>`, cell: (r, base, i) => mmTarget("external_labor", r, base, i) }
      ],
      propCols: [
        ...propCols(p),
        ...(M.feat(p, "sites") ? [siteCol(p)] : [offCol("sites", "근무지")]),
        { b: "overhead_eligible", t: "bool", l: "인비례", th: `<th title="외주 인비례 경비(MM × 기준금액)를 매길 인력 — 기본 체크">인비례</th>`, cell: (r, base) => `<td class="c">${chk(`${base}.overhead_eligible`, r.overhead_eligible !== false, "인비례")}</td>` },
        empCol(p, "사번/ID", "외부 ID (선택) — 비우면 임시 ID(프로젝트ID-E01)")
      ]
    }, {
      icon: "partner", title: "외주 인력 투입 계획", addLabel: "외주 인력",
      total: c.summary.breakdown.external_labor,
      byEmp: !!(ctx.empView || {}).external_labor,
      colGroups: (ctx.colGroups || {}).external_labor,
      selRow: (ctx.selRow || {}).external_labor,
      syncDismissed: !!(ctx.syncDismissed || {}).external_labor,
      sandbox: ctx.sandbox,
      sbDiffOnly: !!ctx.sbDiffOnly,
      top: ratioBanner(c)
    });
  }

  // ---------------- 경비 (일반 · 인비례 · 기타) ----------------
  const MODES = [{ v: "equal_total", t: "총액 균등 분배" }, { v: "equal_active", t: "투입월 균등 분배" }, { v: "mm_prop", t: "투입공수 비례" }, { v: "fill_all", t: "매달 같은 금액" }, { v: "manual", t: "월별 직접 입력" }, { v: "by_phase", t: "회차별 금액 (분할계약)" }, { v: "pct_revenue", t: "매출 비율 (%)" }, { v: "pct_cost", t: "직접원가 비율 (%)" }];
  // 사용 기능 '분배 방식 고도화'를 끄면 기본 3가지만 (지금 고른 방식은 그대로 보여 줌)
  const modesOf = (p, r) => (M.feat(p, "advDist") ? MODES : MODES.filter(m => M.BASIC_DIST.includes(m.v) || m.v === ((r && r.dist_mode) || "equal_total")));
  const MAT_MODES = [{ v: "equal_total", t: "총액 균등 분배" }, { v: "equal_active", t: "투입월 균등 분배" }, { v: "mm_prop", t: "투입공수 비례" }, { v: "manual", t: "월별 직접 입력" }];
  // 경비 표 접기 (경비 화면 합계가 60줄을 넘으면 처음에 모두 접힘 — 접힌 표는 머리글 + 합계 줄만)
  const expFolded = (fx, list, n, filterOn) => !!(fx && fx.fold && fx.fold[list] && n > 0 && !filterOn);
  const foldLabel = (list, label, n, folded) => folded
    ? `<button type="button" class="fold-row-btn" data-act="toggleExpFold" data-args="${args(list)}" title="눌러서 상세 ${n}건 펼치기">${icon("chevRight", "ic-xs")}<span>${esc(label)} 합계</span><span class="fold-n">상세 ${n.toLocaleString("ko-KR")}건 · 펼치기</span></button>`
    : `${esc(label)} 합계`;
  const expFoldChip = (fx, list, n, filterOn) => (fx && n > 0 && !filterOn ? foldChip(expFolded(fx, list, n, filterOn) ? `펼치기 · ${n.toLocaleString("ko-KR")}건` : "접기", "toggleExpFold", [list], !expFolded(fx, list, n, filterOn), "이 표의 상세 줄 펼치기 / 접기 (합계 줄은 늘 보임)") : "");
  function expenseGrid(list, p, c, label, diffSet, filterOn, fx) {
    const months = c.months, rows = c.details[list], baseCur = p.base_currency || "KRW";
    const cat = list === "general_expenses" ? "general" : "custom";
    const modesFor = r => modesOf(p, r);
    const accounts = (p.settings.expense_accounts || []).filter(a => a.category === cat).map(a => `<option value="${esc(a.account)}"></option>`).join("");
    const leftCols = [
      { b: "name", t: "text", l: "계정", th: `<th class="l exp-grow">계정 / 항목</th>`, cell: (r, base, i) => `<td class="l"><div class="name-fx-wrap">${inp(`${base}.name`, r.name, { cls: "w-lg", list: `acc_${list}`, label: "계정" })}${r._sim_src === "ai" || r._sim_virtual ? '<span class="sim-virt-tag" title="시나리오 시뮬레이션에서 자동 생성된 행">시뮬생성</span>' : ""}${(r.dist_mode === "pct_revenue" || r.dist_mode === "pct_cost") ? "" : fxBadge(p, list, i, r)}</div></td>` },
      ...(!M.multiDept(p) ? [offCol("depts", "부서")] : [{ b: "dept", t: "dept", l: "부서", th: `<th class="exp-dept" title="비우면 공통 — 부서별 손익에서 기준에 따라 나눔">부서</th>`, cell: (r, base) => `<td>${sel(`${base}.dept`, r.dept || "", [{ v: "", t: "공통" }].concat(deptChoices(p)), { label: "부서", cls: "s-md" })}</td>` }]),
      { b: "dist_mode", t: "mode", l: "분배", th: `<th class="exp-mode">분배 방식</th>`, cell: (r, base) => `<td>${sel(`${base}.dist_mode`, r.dist_mode || "equal_total", modesFor(r), { label: "분배 방식", cls: "s-mode" })}</td>` },
      { b: "@amount", t: "num", l: "금액", th: `<th class="exp-amt" title="총액 균등: 전체 금액 / 매달 같은 금액: 한 달 금액 / 비율(%): 매출·직접원가 대비 %">입력 금액 · 비율</th>`, cell: (r, base) => {
        if (r.dist_mode === "manual") return `<td class="c"><span class="tag">달마다</span></td>`;
        if (r.dist_mode === "by_phase") return `<td class="c"><button type="button" class="tag tag-link" data-act="showTab" data-args="${args("phase")}" title="[분할계약]의 회차별 경비 표에서 회차마다 금액을 넣습니다">회차별</button></td>`;
        if (r.dist_mode === "pct_revenue" || r.dist_mode === "pct_cost") return `<td>${inp(`${base}.rate_input`, r.rate_input || "", { type: "number", step: "0.1", kind: "num", cls: "w-sm", ph: "0", label: "비율(%)" })}<span class="cell-cost">${r.dist_mode === "pct_revenue" ? "매출 %" : "직접원가 %"}</span></td>`;
        const isFx = p.fx_enabled && r.currency && r.currency !== baseCur;
        return `<td>${fxInpWrap(isFx, r.currency, inp(r.dist_mode === "fill_all" ? `${base}.unit_input` : `${base}.total_input`, r.dist_mode === "fill_all" ? r.unit_input : r.total_input, { money: true, cls: "w-md", label: "입력 금액" }))}</td>`;
      } },
      { b: "@total", t: "skip", l: "합계", th: `<th class="exp-tot">합계</th>`, cell: r => {
        const isPct = r.dist_mode === "pct_revenue" || r.dist_mode === "pct_cost";
        const isFx = !isPct && p.fx_enabled && r.currency && r.currency !== baseCur;
        const mainAmt = isFx ? fxAmt(r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost, r.currency) : won(r.total_cost);
        return `<td class="num exp-total-cell"><b>${mainAmt}</b>${isFx ? `<span class="cell-cost">${won(r.total_cost)}</span>` : ""}</td>`;
      } }
    ];
    const mCols = months.map(m => ({ b: `monthly.${m}`, t: "num", l: m, fill: true, th: `<th class="m">${esc(m.slice(2).replace("-", "."))}</th>`,
      cell: (r, base) => {
        const isPct = r.dist_mode === "pct_revenue" || r.dist_mode === "pct_cost";
        const isFx = !isPct && p.fx_enabled && r.currency && r.currency !== baseCur;
        const origV = isFx && r.orig_monthly ? r.orig_monthly[m] : r.calc_monthly[m];
        const isAuto = (r.dist_mode || "equal_total") !== "manual";
        return `<td>${fxInpWrap(isFx, r.currency, inp(`${base}.monthly.${m}`, origV || "", { money: true, cls: isAuto ? "w-sm exp-auto-m" : "w-sm", ph: "0", label: `${m} 금액` }))}</td>`;
      } }));
    const cols = leftCols.concat(mCols);
    const folded = expFolded(fx, list, rows.length, filterOn);
    const foot = rows.length ? `<tr class="total${folded ? " fold-total" : ""}"><td></td><td colspan="${leftCols.length - 1}" class="l">${foldLabel(list, label, rows.length, folded)}</td><td class="num">${won(sumBy(rows, r => r.total_cost))}${fxFootLine(rows, baseCur, !!p.fx_enabled)}</td>${months.map(m => `<td class="num">${won(sumBy(rows, r => r.calc_monthly[m]))}${fxFootLine(rows, baseCur, !!p.fx_enabled, m)}</td>`).join("")}</tr>` : "";
    const rowCls = diffSet ? (_r, i) => [diffSet.has(i) ? "sim-diff-row" : "", filterOn && !diffSet.has(i) ? "sim-diff-hidden" : ""].filter(Boolean).join(" ") : null;
    return `<datalist id="acc_${list}">${accounts}</datalist>` + gridTable({ list, rows, cols, newLabel: "계정 입력", foot, freezeTo: "name", rowCls, folded, vForce: !!(fx && fx.big) });
  }
  function expense(p, c, ctx) {
    const months = c.months, d = c.details, b = c.summary.breakdown, baseCur = p.base_currency || "KRW";
    const isSb = !!(ctx && ctx.sandbox && ctx.sandbox.active);
    const sbOnly = !!(ctx && ctx.sbDiffOnly);
    const fx = (ctx && ctx.expFold) || null;   // { fold: 표마다 접힘, big: 큰 경비 화면 } — app.js expView
    const genDiff = isSb ? sandboxDiffSet("general_expenses", p, ctx.sandbox) : new Set();
    const matDiff = isSb ? sandboxDiffSet("materials", p, ctx.sandbox) : new Set();
    const cusDiff = isSb ? sandboxDiffSet("custom_costs", p, ctx.sandbox) : new Set();
    const genFilter = isSb && sbOnly && genDiff.size > 0;
    const matFilter = isSb && sbOnly && matDiff.size > 0;
    const cusFilter = isSb && sbOnly && cusDiff.size > 0;
    const accs = p.settings.expense_accounts || [];
    const baseAccs = (isSb && ctx.sandbox.baseSnap && ctx.sandbox.baseSnap.settings && ctx.sandbox.baseSnap.settings.expense_accounts) || [];
    const mmDiff = new Set();
    if (isSb) {
      (d.mm_overheads || []).forEach((o, rIdx) => {
        const curAcc = (typeof o.acc_idx === "number" && accs[o.acc_idx]) ? accs[o.acc_idx] : null;
        const baseAcc = baseAccs.find(a => a && a.account === o.account && a.category === o.category);
        if (!baseAcc || !curAcc || Math.abs(num(curAcc.unit_amount) - num(baseAcc.unit_amount)) >= 0.005) mmDiff.add(rIdx);
      });
    }
    const mmFilter = isSb && sbOnly && mmDiff.size > 0;
    const mmRows = (d.mm_overheads || []).map((o, rIdx) => {
      const i = (typeof o.acc_idx === "number" && accs[o.acc_idx]) ? o.acc_idx : accs.findIndex(a => a && a.account === o.account && a.category === o.category);
      const accObj = i >= 0 ? accs[i] : null;
      const cur = (accObj && accObj.currency) || baseCur;
      const isFx = !!(p.fx_enabled && cur !== baseCur);
      const mainTotal = isFx ? fxAmt(o.orig_total_cost !== undefined ? o.orig_total_cost : o.total_cost, cur) : won(o.total_cost);
      const unitInp = i >= 0 ? fxInpWrap(isFx, cur, inp(`settings.expense_accounts.${i}.unit_amount`, o.unit_amount, { money: true, cls: "mm-unit-inp", label: "기준금액(/MM)" })) : won(o.unit_amount);
      const accCell = i >= 0 ? inp(`settings.expense_accounts.${i}.account`, o.account, { cls: "w-md", label: "인비례 계정" }) : `<b>${esc(o.account)}</b>`;
      const catCell = i >= 0 ? sel(`settings.expense_accounts.${i}.category`, o.category, [{ v: "mm_internal", t: "내부 · 인비례 대상" }, { v: "mm_external", t: "외주" }], { label: "대상 인력", cls: "s-md" }) : `<span class="tag">${o.category === "mm_internal" ? "내부 · 인비례 대상" : "외주"}</span>`;
      const rCls = [isSb && mmDiff.has(rIdx) ? "sim-diff-row" : "", mmFilter && !mmDiff.has(rIdx) ? "sim-diff-hidden" : ""].filter(Boolean).join(" ");
      return `<tr data-row="${rIdx}"${rCls ? ` class="${rCls}"` : ""}><td class="c nowrap-cell"><div class="cell-flex">${i >= 0 ? btn("", "insertMmOverhead", [i], "icon-only ghost ins", "이 줄 아래에 새 줄 넣기", "plus") + del("settings.expense_accounts", i) : ""}</div></td><td class="l"><div class="name-fx-wrap">${accCell}${i >= 0 ? fxBadge(p, "settings.expense_accounts", i, accObj) : ""}</div></td>
        <td>${catCell}</td>
        <td>${unitInp}</td>
        <td class="num exp-total-cell"><b>${mainTotal}</b>${isFx ? `<span class="cell-cost">${won(o.total_cost)}</span>` : ""}</td>
        ${months.map(m => {
          const v = num(((isFx ? o.orig_monthly : o.calc_monthly) || {})[m]);
          return `<td class="num">${isFx ? fxFmt(v, cur) : won(v)}<span class="cell-cost">${mmFmt(o.mm_monthly[m])} MM</span></td>`;
        }).join("")}</tr>`;
    }).join("");
    const matFold = expFolded(fx, "materials", (d.materials || []).length, matFilter);
    const mmFold = expFolded(fx, "mm_overheads", (d.mm_overheads || []).length, mmFilter);
    const mmHead = `<tr><th class="w-del"></th><th class="l exp-grow">계정</th><th class="exp-mode">대상 인력</th><th class="exp-amt">기준금액 (/MM)</th><th class="exp-tot">합계</th>${months.map(m => `<th class="m">${esc(m.slice(2).replace("-", "."))}</th>`).join("")}</tr>`;
    const totalAll = b.general_expense + b.internal_overhead + b.external_overhead + b.custom_cost;
    return head("wallet", "경비 · 재료비", `${b.material ? `재료 ${won(b.material)} · ` : ""}일반 ${won(b.general_expense)} · 인비례 ${won(b.internal_overhead + b.external_overhead)} · 기타 ${won(b.custom_cost)} = ${won(totalAll + b.material)}`, fx ? (Object.values(fx.fold).some(v => v) ? foldChip("모두 펼치기", "toggleExpFoldAll", [false], false, "경비 표 네 개의 상세 줄을 모두 펼침") : foldChip("모두 접기", "toggleExpFoldAll", [true], true, "경비 표 네 개를 합계 줄만 남기고 접음")) : "")
      + `<div class="stack">
      <section>${subHead("일반경비", "금액을 넣고 달에 나누는 방식을 고릅니다 · " + GRID_HINT, (isSb ? sandboxDiffChip(genDiff.size, sbOnly) : "") + expFoldChip(fx, "general_expenses", (p.general_expenses || []).length, genFilter) + btn("일반경비", "addRow", ["general_expenses"], "sm", "", "plus"))}${expenseGrid("general_expenses", p, c, "일반경비", isSb ? genDiff : null, genFilter, fx)}</section>
      <section>${subHead("재료비", "구분 · 내용 · 분배 방식 · 금액 — 총액 균등/투입월/공수 비례 또는 월별 직접 입력 · " + GRID_HINT, (isSb ? sandboxDiffChip(matDiff.size, sbOnly) : "") + expFoldChip(fx, "materials", (d.materials || []).length, matFilter) + btn("재료비", "addRow", ["materials"], "sm", "", "plus"))}
        ${gridTable({ list: "materials", rows: d.materials || [], newLabel: "구분 입력", freezeTo: "content", folded: matFold, vForce: !!(fx && fx.big), rowCls: isSb ? (_r, i) => [matDiff.has(i) ? "sim-diff-row" : "", matFilter && !matDiff.has(i) ? "sim-diff-hidden" : ""].filter(Boolean).join(" ") : null, cols: [
          { b: "category", t: "text", l: "구분", th: `<th class="l exp-cat">구분</th>`, cell: (r, base, i) => `<td class="l"><div class="name-fx-wrap">${inp(`${base}.category`, r.category, { cls: "w-md", label: "구분" })}${fxBadge(p, "materials", i, r)}</div></td>` },
          { b: "content", t: "text", l: "내용", th: `<th class="l exp-grow">내용</th>`, cell: (r, base) => `<td class="l">${inp(`${base}.content`, r.content, { cls: "w-lg", label: "내용" })}</td>` },
          { b: "dist_mode", t: "mode", l: "분배", th: `<th class="exp-mode">분배 방식</th>`, cell: (r, base) => `<td>${sel(`${base}.dist_mode`, r.dist_mode || "equal_total", MAT_MODES, { label: "분배 방식", cls: "s-mode" })}</td>` },
          { b: "@amount", t: "num", l: "금액", th: `<th class="exp-amt">입력 금액</th>`, cell: (r, base) => {
            if (r.dist_mode === "manual") return `<td class="c"><span class="tag">달마다</span></td>`;
            const isFx = p.fx_enabled && r.currency && r.currency !== baseCur;
            return `<td>${fxInpWrap(isFx, r.currency, inp(`${base}.amount`, r.amount, { money: true, cls: "w-md", label: "금액" }))}</td>`;
          } },
          { b: "@total", t: "skip", l: "합계", th: `<th class="exp-tot">합계</th>`, cell: r => {
            const isFx = p.fx_enabled && r.currency && r.currency !== baseCur;
            const mainAmt = isFx ? fxAmt(r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost, r.currency) : won(r.total_cost);
            return `<td class="num exp-total-cell"><b>${mainAmt}</b>${isFx ? `<span class="cell-cost">${won(r.total_cost)}</span>` : ""}</td>`;
          } },
          ...months.map(m => ({ b: `monthly.${m}`, t: "num", l: m, fill: true, th: `<th class="m">${esc(m.slice(2).replace("-", "."))}</th>`,
            cell: (r, base) => {
              const isFx = p.fx_enabled && r.currency && r.currency !== baseCur;
              const origV = isFx && r.orig_monthly ? r.orig_monthly[m] : (r.calc_monthly || {})[m];
              const isAuto = (r.dist_mode || "equal_total") !== "manual";
              return `<td>${fxInpWrap(isFx, r.currency, inp(`${base}.monthly.${m}`, origV || "", { money: true, cls: isAuto ? "w-sm exp-auto-m" : "w-sm", ph: "0", label: `${m} 금액` }))}</td>`;
            } }))
        ],
          foot: (d.materials || []).length ? `<tr class="total${matFold ? " fold-total" : ""}"><td></td><td colspan="4" class="l">${foldLabel("materials", "재료비", (d.materials || []).length, matFold)}</td><td class="num">${won(b.material)}${fxFootLine(d.materials || [], baseCur, !!p.fx_enabled)}</td>${months.map(m => `<td class="num">${won(sumBy(d.materials || [], r => (r.calc_monthly || {})[m]))}${fxFootLine(d.materials || [], baseCur, !!p.fx_enabled, m)}</td>`).join("")}</tr>` : "" })}</section>
      <section>${subHead("인비례 경비", "달마다 인비례 인력의 MM × 기준금액 (내부 · 외주 인력 표에서 인비례로 체크한 사람, 외주는 기본 체크). 조정하려면 인비례 체크 · MM 또는 기준금액을 고칩니다 — 같은 사람의 일부 달만 빼려면 [이 달부터 나누기]로 줄을 나눠 한 줄만 체크", (isSb ? sandboxDiffChip(mmDiff.size, sbOnly) : "") + expFoldChip(fx, "mm_overheads", (d.mm_overheads || []).length, mmFilter) + btn("인비례 경비", "addMmOverhead", [], "sm", "", "plus"))}
        <div class="tbl-wrap"><table class="grid mm-oh-grid" data-freeze="2"><thead>${mmHead}</thead><tbody>${mmFold ? "" : mmRows || empty(months.length + 5, "인비례 계정이 없습니다. 우측 [+ 인비례 경비] 버튼으로 추가하세요.")}
        ${mmRows ? `<tr class="total${mmFold ? " fold-total" : ""}"><td></td><td colspan="3" class="l">${foldLabel("mm_overheads", "인비례", (d.mm_overheads || []).length, mmFold)}</td><td class="num exp-total-cell">${won(b.internal_overhead + b.external_overhead)}${fxFootLine(d.mm_overheads || [], baseCur, !!p.fx_enabled)}</td>${months.map(m => `<td class="num">${won(num(d.internal_overhead_monthly[m]) + num(d.external_overhead_monthly[m]))}${fxFootLine(d.mm_overheads || [], baseCur, !!p.fx_enabled, m)}</td>`).join("")}</tr>` : ""}</tbody></table></div></section>
      <section>${subHead("기타경비", "", (isSb ? sandboxDiffChip(cusDiff.size, sbOnly) : "") + expFoldChip(fx, "custom_costs", (p.custom_costs || []).length, cusFilter) + btn("기타경비", "addRow", ["custom_costs"], "sm", "", "plus"))}${expenseGrid("custom_costs", p, c, "기타경비", isSb ? cusDiff : null, cusFilter, fx)}</section>
    </div>`;
  }

  // ---------------- 분할계약 (매트릭스형 예산 배정표: 원가 구성 트리(행) × [전체 예산 | 잔액 | 1~5회차](열)) ----------------
  function phase(p, c, ctx) {
    const phases = p.phases || [], s = c.summary;
    const pm = PC.Calc.phaseMatrix(p, c);
    const compList = pm.composition, pmPhases = pm.phases;
    const compOpen = (ctx.compOpen && ctx.compOpen.phase) || {};
    const hiddenMap = ctx.phaseHidden || {};
    const visIdx = phases.map((_, i) => i).filter(i => !hiddenMap[i]);
    const hiddenIdx = phases.map((_, i) => i).filter(i => !!hiddenMap[i]);
    const hasDetails = compList.some(g => g.items.length > 0);
    const anyOpen = compList.some(g => g.items.length > 0 && compOpen[g.key]);

    const revSum = phases.reduce((a, x) => a + num(x.revenue), 0);
    const revBal = PC.pyRound(s.revenue - revSum, 2);
    const costSum = c.phases.reduce((a, x) => a + num(x.cost), 0);
    const costBal = PC.pyRound(s.total_cost - costSum, 2);
    const profSum = c.phases.reduce((a, x) => a + num(x.profit), 0);
    const profBal = PC.pyRound(s.profit - profSum, 2);
    const mmSum = PC.pyRound(pmPhases.reduce((a, x) => a + num(x.total_mm), 0), 2);
    const mmBal = PC.pyRound(num(pm.total_mm) - mmSum, 2);
    const full = phases.length >= 5;

    const balCell = (v, isMm) => {
      const neg = v < -0.005;
      const zero = Math.abs(v) < 0.005;
      const cls = neg ? "num phase-bal phase-neg" : zero ? "num phase-bal muted" : "num phase-bal";
      const txt = isMm ? (zero ? "0.00 MM" : `${v > 0 ? "" : "-"}${mmFmt(Math.abs(v))} MM`) : (zero ? "0" : `${v < 0 ? "-" : ""}${baseAmt(Math.abs(v), p)}`);
      return `<td class="${cls}"${neg ? ' title="전체 예산을 초과 배정했습니다"' : ""}>${amtPct(txt)}</td>`;
    };

    const chipsHtml = phases.length ? `<div class="phase-chips">
      <span class="muted fs-sm">회차 표시:</span>
      ${phases.map((ph, i) => {
        const on = !hiddenMap[i];
        return `<button type="button" class="phase-chip${on ? " active" : ""}" data-act="togglePhaseVis" data-args="${args(i)}" title="${on ? "클릭하여 열 숨기기" : "클릭하여 열 다시 표시"}">${i + 1}회차 ${on ? "✓" : ""}</button>`;
      }).join("")}
      ${hiddenIdx.length ? `<span class="tag warn">숨긴 회차 ${hiddenIdx.length}개 (${hiddenIdx.map(i => `${i + 1}회차`).join("·")}) — 잔액은 전체 ${phases.length}회차 합계 기준</span>` : ""}
      ${(() => {
        const ck = PC.Calc.phaseCheck(p), list = (a, n = 4) => `${a.slice(0, n).join(", ")}${a.length > n ? "…" : ""}`;
        return [
          ck.overlap.length ? `<span class="tag bad">기간 겹침 ${ck.overlap.length}개월 (${list(ck.overlap)}) — 중복 월 원가가 복수 회차에 합산됩니다</span>` : "",
          ck.multi.length ? `<span class="tag bad">한 달에 경계가 둘 이상 (${list(ck.multi)}) — 한 달은 두 회차까지만 나눌 수 있습니다</span>` : "",
          ck.noShare.length ? `<span class="tag warn">경계 달 몫 미입력 (${list(ck.noShare)}) — 그 달 원가가 두 회차에 모두 합산됩니다</span>` : "",
          ck.gaps.length ? `<span class="tag warn">회차 사이 빈 달 ${ck.gaps.length}개월 (${list(ck.gaps)})</span>` : "",
          ck.dateGaps.length ? `<span class="tag warn">회차 사이 빈 날 (${list(ck.dateGaps, 2)})</span>` : "",
          ck.dateOverlaps.length ? `<span class="tag bad">회차 일자 겹침 (${list(ck.dateOverlaps, 2)})</span>` : "",
          ck.tail.length ? `<span class="tag warn">마지막 회차 뒤 프로젝트 끝까지 빈 기간 (${esc(ck.tail[0])}) — 그 원가는 잔액(미배정)</span>` : ""
        ].join("");
      })()}
    </div>` : "";

    const byDate = p.date_mode === "date";
    // 끝 달 몫: 다음 회차와 같은 달에 끝날 때, 또는 마지막 회차가 프로젝트 끝 달보다 앞서 끝날 때 (일자 입력에서 그 달 말일에 끝나면 나눌 것이 없음)
    const shareShown = i => {
      const ph = phases[i], nx = phases[i + 1];
      if (!ph.end_ym) return false;
      if (nx ? ph.end_ym !== nx.start_ym : !PC.Calc.phaseTailOpen(p, ph)) return false;
      return !(byDate && String(ph.end_date || "").length === 10 && ph.end_date === PC.lastDayYm(ph.end_ym));
    };
    const phHeadCols = visIdx.map(i => {
      const ph = phases[i];
      return `<th class="phase-col-th"><div class="phase-th-top"><b>${i + 1}회차</b><button type="button" class="btn ghost-danger icon-only" data-act="removePhase" data-args="${args(i)}" title="${i + 1}회차 삭제" aria-label="${i + 1}회차 삭제">${icon("trash")}</button></div>
        <div class="phase-ym-stack">
          ${byDate ? `<div class="phase-ym-line"><span>시작</span>${inp(`phases.${i}.start_date`, ph.start_date || (ph.start_ym ? `${ph.start_ym}-01` : ""), { type: "date", cls: "phase-ym-inp", label: `${i + 1}회차 시작일` })}</div>
          <div class="phase-ym-line"><span>종료</span>${inp(`phases.${i}.end_date`, ph.end_date || (ph.end_ym ? PC.lastDayYm(ph.end_ym) : ""), { type: "date", cls: "phase-ym-inp", label: `${i + 1}회차 종료일` })}</div>`
          : `<div class="phase-ym-line"><span>시작</span>${inp(`phases.${i}.start_ym`, ph.start_ym, { type: "month", cls: "phase-ym-inp", label: `${i + 1}회차 시작월` })}</div>
          <div class="phase-ym-line"><span>종료</span>${inp(`phases.${i}.end_ym`, ph.end_ym, { type: "month", cls: "phase-ym-inp", label: `${i + 1}회차 종료월` })}</div>`}
          ${i > 0 && shareShown(i - 1) ? `<div class="phase-ym-line" title="${esc(`${phases[i - 1].end_ym} 한 달 원가·MM 중 ${i + 1}회차 몫 = 1 − ${i}회차 끝 달 몫. 고치면 ${i}회차 몫도 함께 바뀝니다`)}"><span class="phase-start-lbl">시작 달 몫</span>${inp(`phases.${i}.start_share`, PC.isBlank(phases[i - 1].end_share) ? "" : PC.pyRound(1 - num(phases[i - 1].end_share), 2), { type: "number", step: "0.01", kind: "blank-num", cls: "phase-share-inp", ph: "0.00", label: `${i + 1}회차 시작 달 몫` })}</div>` : ""}
          ${shareShown(i) ? `<div class="phase-ym-line" title="${esc(`${ph.end_ym} 한 달 원가·MM 중 ${i + 1}회차 몫 (0~1). 나머지는 ${phases[i + 1] ? `${i + 2}회차로` : "미배정 — 잔액 열에 표시"} — 금액은 원 단위로 반올림하고 끝수는 뒤쪽에`)}"><span class="phase-share-lbl">끝 달 몫</span>${inp(`phases.${i}.end_share`, ph.end_share, { type: "number", step: "0.01", kind: "blank-num", cls: "phase-share-inp", ph: "0.00", label: `${i + 1}회차 끝 달 몫` })}</div>` : ""}
        </div></th>`;
    }).join("");

    const adv = M.isAdvance(p);   // 선투자: 회차 매출은 예상(미계약)
    const revRow = `<tr class="rev-row">
      <td class="l"><b>계약 매출</b>${adv && phases.length ? '<div class="muted fs-xs">회차 = 예상 매출 (미계약)</div>' : ""}</td>
      <td class="num col-base">${amtPct(`<b>${baseAmt(s.revenue, p)}</b>`)}</td>
      
      ${visIdx.map(i => `<td class="phase-edit-cell">${inp(`phases.${i}.revenue`, phases[i].revenue, { money: true, cls: "phase-rev-inp", label: `${i + 1}회차 매출` })}</td>`).join("")}
    ${balCell(revBal, false)}</tr>`;

    const compRows = compList.map(g => {
      const isOpen = !!compOpen[g.key];
      const canToggle = g.items.length > 0;
      const chev = canToggle ? `<span class="comp-chev">${isOpen ? icon("chevDown", "ic-xs") : icon("chevRight", "ic-xs")}</span>` : `<span class="comp-chev muted">·</span>`;
      const cntTag = canToggle ? `<span class="comp-cnt">${g.items.length}</span>` : "";
      const rowAttr = canToggle ? ` class="cg clickable" data-act="toggleCompGroup" data-args="${args("phase", g.key)}" title="클릭하여 세부 항목 ${isOpen ? "접기" : "펼치기"}"` : ` class="cg"`;
      const gSum = pmPhases.reduce((a, x) => a + num(((x.comp || {})[g.key] || {}).amount), 0);
      const gBal = PC.pyRound(g.amount - gSum, 2);
      const mainRow = `<tr${rowAttr}>
        <td class="l">${chev}<b>${esc(g.label)}</b>${cntTag}</td>
        <td class="num col-base">${amtPct(`<b>${baseAmt(g.amount, p)}</b>`)}</td>
        
        ${visIdx.map(i => {
          const v = num((((pmPhases[i] || {}).comp || {})[g.key] || {}).amount);
          return `<td class="num">${amtPct(v ? baseAmt(v, p) : '<span class="muted">0</span>')}</td>`;
        }).join("")}
      ${balCell(gBal, false)}</tr>`;
      const childRows = isOpen ? g.items.map(it => {
        const itSum = pmPhases.reduce((a, x) => a + num((((x.comp || {})[g.key] || {}).items || {})[it.name]), 0);
        const itBal = PC.pyRound(it.amount - itSum, 2);
        return `<tr class="ci">
          <td class="l">${esc(it.name)}</td>
          <td class="num col-base">${amtPct(baseAmt(it.amount, p))}</td>
          
          ${visIdx.map(i => {
            const v = num(((((pmPhases[i] || {}).comp || {})[g.key] || {}).items || {})[it.name]);
            return `<td class="num">${amtPct(v ? baseAmt(v, p) : '<span class="muted">0</span>')}</td>`;
          }).join("")}
        ${balCell(itBal, false)}</tr>`;
      }).join("") : "";
      return mainRow + childRows;
    }).join("");

    const topSummaryRows = `
      <tr class="em"><td class="l"><b>총 원가</b></td><td class="num col-base">${amtPct(`<b>${baseAmt(s.total_cost, p)}</b>`)}</td>${visIdx.map(i => `<td class="num">${amtPct(`<b>${baseAmt((c.phases[i] || {}).cost || 0, p)}</b>`)}</td>`).join("")}${balCell(costBal, false)}</tr>
      <tr class="profit-row"><td class="l"><b>예상 이익 · 이익률</b></td><td class="num col-base">${amtPct(baseAmt(s.profit, p), s.revenue > 0 ? `(${s.margin_rate.toFixed(1)}%)` : "-", s.revenue > 0 ? (s.hurdle_met ? "ok" : "bad") : "")}</td>${visIdx.map(i => {
        const x = c.phases[i] || { profit: 0, margin_rate: 0, revenue: 0 };
        const pCls = x.revenue > 0 && s.hurdle_rate > 0 ? (x.hurdle_met ? "ok" : "bad") : "";
        return `<td class="num">${amtPct(baseAmt(x.profit, p), x.revenue > 0 ? `(${x.margin_rate.toFixed(1)}%)` : "-", pCls)}</td>`;
      }).join("")}${balCell(profBal, false)}</tr>
      <tr><td class="l">목표 허들률 (${s.hurdle_rate.toFixed(1)}%)</td><td class="num col-base">${amtPct(s.revenue > 0 && s.hurdle_rate > 0 ? `<span class="tag ${s.hurdle_met ? "ok" : "bad"}">${s.hurdle_met ? "달성" : "미달"}</span>` : "-")}</td>${visIdx.map(i => {
        const x = c.phases[i] || { margin_rate: 0, revenue: 0 };
        return `<td class="num">${amtPct(x.revenue > 0 && s.hurdle_rate > 0 ? `<span class="tag ${x.margin_rate >= s.hurdle_rate ? "ok" : "bad"}">${x.margin_rate >= s.hurdle_rate ? "달성" : "미달"}</span>` : '<span class="muted">-</span>')}</td>`;
      }).join("")}<td class="num phase-bal muted">${amtPct("-")}</td></tr>
      <tr><td class="l">허들 대비 차이</td><td class="num col-base ${s.revenue > 0 ? (s.hurdle_met ? "up-good" : "up-bad") : "muted"}">${amtPct(`<b>${s.revenue > 0 ? `${s.hurdle_gap >= 0 ? "+" : ""}${s.hurdle_gap.toFixed(1)}%p` : "-"}</b>`)}</td>${visIdx.map(i => {
        const x = c.phases[i] || { margin_rate: 0, revenue: 0 };
        const g = num(x.hurdle_gap);
        return `<td class="num ${x.revenue > 0 ? (g >= 0 ? "up-good" : "up-bad") : "muted"}">${amtPct(x.revenue > 0 ? `${g >= 0 ? "+" : ""}${g.toFixed(1)}%p` : "-")}</td>`;
      }).join("")}<td class="num phase-bal muted">${amtPct("-")}</td></tr>
      <tr class="sec-divider"><td colspan="${visIdx.length + 3}">원가 세부 내역</td></tr>`;
    const staffFootRows = `
      <tr class="sec-divider"><td colspan="${visIdx.length + 3}">인력 구성 (공수 MM)</td></tr>
      <tr class="em"><td class="l"><b>총 투입</b></td><td class="num col-base">${amtPct(`<b>${mmFmt(pm.total_mm || 0)} MM</b>`)}</td>${visIdx.map(i => `<td class="num">${amtPct(`<b>${mmFmt((pmPhases[i] || {}).total_mm || 0)} MM</b>`)}</td>`).join("")}${balCell(mmBal, true)}</tr>`;
    const periodSummary = c.months.length ? `${c.months[0].slice(2).replace("-", ".")}~${c.months[c.months.length - 1].slice(2).replace("-", ".")} (${c.months.length}개월)` : "-";
    const matrixHtml = phases.length
      ? `<div class="tbl-wrap"><table class="phase-matrix"><thead><tr>
          <th class="l phase-item-th">항목 <span class="th-sub">원가 구성 계층</span></th>
          <th class="col-base phase-num-th">전체 예산<br><span class="th-sub">${esc(periodSummary)}</span></th>
          ${phHeadCols}
          <th class="phase-bal-th">잔액 (미배정)<br><span class="th-sub">전체 − 회차 합계</span></th>
        </tr></thead><tbody>${revRow}${topSummaryRows}${compRows}${staffFootRows}</tbody></table></div>`
      : `<div class="tbl-wrap"><table class="phase-matrix"><tbody>${empty(3, "우측 상단 [+ 회차 추가]를 눌러 1~5회차 분할계약을 등록하세요. 시작월·종료월 기준으로 경비·인건비가 자동 집계됩니다.")}</tbody></table></div>`;

    // 경비 × 회차: 회차별 금액(by_phase) 줄은 회차마다 입력, 다른 분배 방식은 계산된 회차 몫을 보여 주고 바꾸기 버튼
    const expRows = [["general_expenses", "일반경비"], ["custom_costs", "기타경비"]].flatMap(([list, kind]) => (p[list] || []).map((e, i) => ({ list, kind, i, e, d: (c.details[list] || [])[i] })))
      .filter(x => x.d && x.e.dist_mode !== "pct_revenue" && x.e.dist_mode !== "pct_cost");
    const expBody = expRows.map(({ list, kind, i, e, d }) => {
      const isFx = p.fx_enabled && e.currency && e.currency !== (p.base_currency || "KRW");
      const byPh = e.dist_mode === "by_phase";
      const amts = byPh ? null : PC.Calc.phaseAmountsOf(p, d.orig_monthly || d.calc_monthly);
      const tot = isFx && d.orig_total_cost !== undefined ? d.orig_total_cost : d.total_cost;
      return `<tr><td class="l">${esc(e.name || "(이름 없음)")} <span class="muted fs-xs">${kind}${isFx ? ` · ${esc(e.currency)}` : ""}</span></td>
        <td class="c">${byPh ? `<button type="button" class="tag ok tag-link" data-act="showTab" data-args="${args("expense")}" title="해제는 [경비] 탭에서 이 경비의 분배 방식을 바꿉니다">회차별</button>` : btn("회차별 금액배정", "setExpByPhase", [list, i], "sm ghost", `지금 금액(${esc(PC.DIST_MODE_LABEL[e.dist_mode || "equal_total"] || "")})을 회차마다 모아 회차별 금액으로 바꿉니다 — 해제는 [경비] 탭의 분배 방식에서`)}</td>
        <td class="num">${isFx ? fxAmt(tot, e.currency) : won(tot)}</td>
        ${phases.map((_, k) => `<td class="${byPh ? "phase-edit-cell" : "num muted"}">${byPh ? inp(`${list}.${i}.phase_amounts.${k}`, (e.phase_amounts || [])[k] || "", { money: true, kind: "blank-num", cls: "phase-rev-inp", ph: "0", label: `${e.name || ""} ${k + 1}회차 금액` }) : (isFx ? fxAmt(amts[k], e.currency) : won(amts[k]))}</td>`).join("")}</tr>`;
    }).join("");
    const expTable = phases.length && expRows.length && M.feat(p, "advDist") ? `<section class="mt">${subHead("회차별 경비", "분배 방식이 '회차별 금액'인 경비는 회차마다 금액을 넣으면 그 회차의 달에 똑같이 나눕니다 (인비례 · 비율 경비 제외)")}
      <p class="phase-exp-note">${icon("info")}<b>회차별 금액배정을 해제하려면 [경비] 탭에서 그 경비의 분배 방식을 바꾸세요.</b> 이 화면에서는 해제할 수 없습니다.</p>
      <div class="tbl-wrap"><table class="phase-exp"><thead><tr><th class="l">경비</th><th>분배</th><th>합계</th>${phases.map((_, k) => `<th>${k + 1}회차</th>`).join("")}</tr></thead><tbody>${expBody}</tbody></table></div></section>` : "";

    const typeSel = `<label class="phase-type" title="선투자: 계약 전 자사 선행투자 — 회차 매출은 예상(미계약). 고객 분할계약: 고객과 맺은 계약을 회차로 나눔. 사업검토서 회차 시트 이름이 「선투자 n차」 · 「분할계약 n차」로 바뀝니다">분할계약 구분 ${sel("contract_type", p.contract_type || "advance", M.CONTRACT_TYPES, { label: "분할계약 구분" })}</label>`;
    const actions = typeSel + (hasDetails && phases.length ? foldChip(anyOpen ? "모두 접기" : "모두 펼치기", "toggleCompAll", ["phase"], anyOpen, "원가 구성 세부 항목 전체 펼치기/접기") : "")
      + (full ? `<button class="btn primary sm" disabled title="최대 5회차">${icon("plus")}회차 추가</button>` : btn("회차 추가", "addRow", ["phases"], "primary sm", "", "plus"));

    return head("split", "분할계약", revBal && phases.length ? `회차 매출 합이 계약 매출보다 ${baseAmt(Math.abs(revBal), p)} ${revBal > 0 ? "적습니다" : "많습니다"}` : "최대 5회차 · 원가 구성 계층 × [전체 예산 | 회차별 | 잔액(미배정)] 자동 연동 (경비 수기 조정·이월은 [경비] 탭 반영)", actions)
      + `<div class="stack">${chipsHtml}${matrixHtml}${expTable}${V.phaseDepts(p, c)}</div>`;
  }

  // ---------------- 견적서 ----------------
  const ROUND_UNITS = [{ v: "1", t: "절사 안 함" }, { v: "10", t: "10원 단위" }, { v: "100", t: "100원 단위" }, { v: "1000", t: "1,000원 단위" }, { v: "10000", t: "10,000원 단위" }, { v: "100000", t: "100,000원 단위" }, { v: "1000000", t: "1,000,000원 단위" }];
  function estimate(p, c) {
    const est = c.estimate, st = p.settings;
    const roles = (st.proposal_roles || []).map(x => x.role), levels = st.proposal_levels || [], sites = st.work_sites || [];
    const showSite = M.feat(p, "sites");   // 사용 기능: 복수 근무지
    const estView = V.estView === "matrix" ? "matrix" : "list";
    const planMm = sumBy(c.details.internal_labor.concat(c.details.external_labor), r => r.total_mm), estMm = sumBy(est.labor, l => l.mm);
    const missing = est.labor.filter(l => l.missing).length;
    const stageNames = { initial: "최초 견적", pr: "PR단계 견적", purchase: "구매 견적" };
    const activeStage = est.apply_stage || "initial";
    const isOff = l => M.isLevelOff(st, l.role, l.level);

    // ---- 인건비 목록 (표준 그리드) ----
    const laborCols = [
      { b: "role", t: "text", l: "제안 직무", th: `<th class="l">제안 직무</th>`, cell: (r, base) => `<td>${sel(`${base}.role`, r.role || "", [{ v: "", t: "고르세요" }].concat(roles), { label: "제안 직무", cls: "s-md" })}</td>` },
      { b: "level", t: "text", l: "제안 등급", th: `<th>제안 등급</th>`, cell: (r, base) => `<td>${sel(`${base}.level`, r.level || "", levelOpts(st, r.role, r.level, "고르세요"), { label: "제안 등급", cls: "s-ko5" })}</td>` },
      ...(!showSite ? [offCol("sites", "근무지")] : [{ b: "site", t: "text", l: "근무지", th: `<th title="근무지별 단가 가중치 · 견적 할인율은 [프로젝트 설정 > 제안 단가]">근무지</th>`, cell: (r, base) => `<td>${sel(`${base}.site`, r.site || "", [{ v: "", t: "기본(100%)" }].concat(sites), { label: "근무지", cls: "s-sm" })}</td>` }]),
      { b: "mm", t: "mm", l: "견적 MM", th: `<th class="est-mm-th">견적 MM</th>`, cell: (r, base) => `<td>${mmInp(`${base}.mm`, r.mm || "", "견적 MM")}</td>` },
      { b: "unit_price", t: "blank-num", l: "제안 단가", th: `<th class="est-money-th" title="비우면 제안 단가표 × 근무지 가중치">제안 단가 (/MM)</th>`, cell: (r, base) => `<td>${inp(`${base}.unit_price`, r.unit_price, { money: true, kind: "blank-num", cls: "w-md", ph: won(r.master_rate), label: "제안 단가" })}${r.site_factor !== 100 ? `<span class="cell-cost">근무지 ×${r.site_factor}%</span>` : ""}</td>` },
      { b: "@amount", t: "skip", l: "금액", th: `<th class="est-amt-th">금액</th>`, cell: r => `<td class="num"><b>${won(r.amount)}</b></td>` },
      { b: "memo", t: "text", l: "비고", th: `<th class="l">비고</th>`, cell: (r, base) => `<td class="l">${inp(`${base}.memo`, r.memo, { cls: "w-lg", label: "비고" })}</td>` }
    ];
    const mmAt = 3;   // 직무 · 등급 · 근무지(꺼지면 흐린 열)
    const laborFoot = est.labor.length ? `<tr class="total"><td></td><td class="l" colspan="${mmAt}">인건비 소계</td><td class="num">${estMm.toFixed(2)}</td><td></td><td class="num">${won(est.labor_total)}</td><td></td></tr>` : "";
    const laborList = gridTable({ list: "estimate.labor", rows: est.labor, cols: laborCols, newLabel: "제안 직무 입력", newKey: "role", foot: laborFoot,
      rowCls: l => (l.missing || isOff(l) ? "bad-row" : "") });

    // ---- 인건비 매트릭스 (근무지 × 제안 직무 × 제안 등급 → 견적 MM). 근무지 칸은 줄마다 두고 화면에서만 합쳐 보임 (칸 위치로 이동하는 표라)
    // 매트릭스 보기 (읽기 전용): 근무지 × 직무(MM 이 있는 줄만) × 등급 — 칸 = 견적 MM 과 제안 단가, 합계 = MM 과 금액
    const matrix = () => {
      const groups = showSite ? sites.concat(est.labor.some(l => !l.site || !sites.includes(l.site)) ? [""] : []) : [null];
      const mmTxt = v => (v ? v.toFixed(2) : "");
      const pair = (mm, sub, cls) => (mm ? `<b class="est-mx-mm">${mm.toFixed(2)}</b><span class="${cls}">${sub}</span>` : "");
      const allMm = {}, allAmt = {};
      const parts = groups.map(g => {
        const inG = l => g === null || (g === "" ? (!l.site || !sites.includes(l.site)) : l.site === g);
        const lvMm = {}, lvAmt = {};
        const gl = g === null ? "인건비" : (g || "근무지 미지정");
        const badge = g && PC.Calc.siteRateFactor(st, g) !== 100 ? `<span>단가 ×${PC.Calc.siteRateFactor(st, g)}%</span>` : "";
        const roles = (st.proposal_roles || []).map(r => r.role).concat(est.labor.filter(inG).map(l => l.role)).filter((x, i, a) => x && a.indexOf(x) === i);
        const rows = roles.map(role => {
          const r = (st.proposal_roles || []).find(x => x.role === role) || { role, off: [] };
          let rMm = 0, rAmt = 0;
          const cells = levels.map(lv => {
            const hit = est.labor.filter(l => inG(l) && l.role === role && l.level === lv);
            const mm = hit.reduce((a, l) => a + num(l.mm), 0), amt = hit.reduce((a, l) => a + num(l.amount), 0);
            rMm += mm; rAmt += amt; lvMm[lv] = (lvMm[lv] || 0) + mm; lvAmt[lv] = (lvAmt[lv] || 0) + amt;
            const off = (r.off || []).includes(lv);
            if (!mm) return `<td class="${off ? "est-mx-off" : ""}"${off ? ` title="${esc(`${role} ${lv}`)}: 사용 안 함"` : ""}></td>`;
            // 제안 단가: 그 칸 줄에 적용된 단가 (줄이 둘 이상이면 금액 ÷ MM), 목록에서 직접 넣은 단가는 파란 글자
            const own = hit.some(l => !PC.isBlank(l.unit_price)), rate = hit.length > 1 ? amt / mm : num(hit[0].applied_rate);
            return `<td class="num est-mx-cell${off ? " est-mx-bad" : ""}"${off ? ` title="${esc(`${role} ${lv}`)}: 사용 안 함 등급 — [목록]에서 고치세요"` : hit.length > 1 ? ` title="줄 ${hit.length}개 (평균 단가)"` : ""}>${pair(mm, won(rate), `est-mx-rate${own ? " own" : ""}`)}</td>`;
          }).join("");
          return rMm ? { html: `${cells}<td class="num est-mx-cell">${mmTxt(rMm)}</td><td class="num est-mx-cell">${won(rAmt)}</td>`, role } : null;
        }).filter(Boolean);
        if (!rows.length) return "";
        levels.forEach(lv => { allMm[lv] = (allMm[lv] || 0) + (lvMm[lv] || 0); allAmt[lv] = (allAmt[lv] || 0) + (lvAmt[lv] || 0); });
        const tMm = Object.values(lvMm).reduce((a, b) => a + b, 0), tAmt = Object.values(lvAmt).reduce((a, b) => a + b, 0);
        return rows.map((x, i) => `<tr><td class="est-mx-site${i === 0 ? " first" : ""}">${i === 0 ? `<b>${esc(gl)}</b>${badge}` : ""}</td><td class="l est-mx-role">${esc(x.role)}</td>${x.html}</tr>`).join("")
          + `<tr class="est-mx-sum"><td class="est-mx-site"></td><td class="l">합계</td>${levels.map(lv => `<td class="num est-mx-cell">${pair(lvMm[lv] || 0, won(lvAmt[lv] || 0), "est-mx-amt")}</td>`).join("")}<td class="num est-mx-cell">${pair(tMm, "", "")}</td><td class="num est-mx-cell"><span class="est-mx-amt">${won(tAmt)}</span></td></tr>`;
      }).filter(Boolean);
      const allT = Object.values(allMm).reduce((a, b) => a + b, 0);
      const grand = parts.length > 1 ? `<tr class="est-mx-sum est-mx-grand"><td class="est-mx-site first"><b>전체</b></td><td class="l">합계</td>${levels.map(lv => `<td class="num est-mx-cell">${pair(allMm[lv] || 0, won(allAmt[lv] || 0), "est-mx-amt")}</td>`).join("")}<td class="num est-mx-cell">${pair(allT, "", "")}</td><td class="num est-mx-cell"><span class="est-mx-amt">${won(est.labor_total)}</span></td></tr>` : "";
      return `<div class="tbl-wrap"><table class="grid est-mx"><thead><tr><th class="l">${showSite ? "근무지" : ""}</th><th class="l">직무 / 등급</th>${levels.map(l => `<th>${esc(l)}</th>`).join("")}<th>MM 합계</th><th class="est-amt-th">금액</th></tr></thead><tbody>${parts.length ? parts.join("") + grand : empty(levels.length + 4, "견적 MM 이 있는 줄이 없습니다 — [목록]에서 넣으세요.")}</tbody></table></div>`
        + `<div class="est-mx-foot muted fs-sm">보기 전용 — 고치려면 [목록]에서. 칸 = 견적 MM · 그 아래 제안 단가 (파란 글자 = 목록에서 직접 넣은 단가), 합계 줄 = MM · 금액. 인건비 소계 ${won(est.labor_total)} · 견적 MM ${estMm.toFixed(2)}</div>`;
    };
    const viewSeg = `<div class="seg est-view-seg" role="tablist" aria-label="견적 인건비 보기">${[["list", "목록"], ["matrix", "매트릭스 보기"]].map(([v, t]) => `<button type="button" class="seg-btn${estView === v ? " active" : ""}" data-act="setEstView" data-args="${args(v)}">${t}</button>`).join("")}</div>`;

    // ---- 기타 항목 (표준 그리드) ----
    const itemCols = [
      { b: "item_name", t: "text", l: "항목명", th: `<th class="l">항목명</th>`, cell: (r, base) => `<td class="l">${inp(`${base}.item_name`, r.item_name, { cls: "w-xl", label: "항목명" })}</td>` },
      { b: "@no_discount", t: "skip", l: "할인 제외", th: `<th title="체크하면 PR단계 · 구매 할인과 절사 없이 합산">할인 제외</th>`, cell: (r, base) => `<td class="c">${chk(`${base}.no_discount`, !!r.no_discount, "할인 제외(고정비)")}</td>` },
      { b: "qty", t: "num", l: "수량", th: `<th class="est-mm-th">수량</th>`, cell: (r, base) => `<td>${inp(`${base}.qty`, r.qty, { type: "number", step: "0.01", cls: "w-xs", label: "수량" })}</td>` },
      { b: "unit_price", t: "num", l: "단가", th: `<th class="est-money-th">단가</th>`, cell: (r, base) => `<td>${inp(`${base}.unit_price`, r.unit_price, { money: true, cls: "w-md", label: "단가" })}</td>` },
      { b: "@amount", t: "skip", l: "금액", th: `<th class="est-amt-th">금액</th>`, cell: r => `<td class="num"><b>${won(r.amount)}</b></td>` },
      { b: "memo", t: "text", l: "비고", th: `<th class="l">비고</th>`, cell: (r, base) => `<td class="l">${inp(`${base}.memo`, r.memo, { cls: "w-lg", label: "비고" })}</td>` }
    ];
    const itemFoot = est.items.length ? `<tr class="total"><td></td><td colspan="4" class="l">기타 항목 소계${est.fixed_items_total ? ` (비할인 고정비 ${won(est.fixed_items_total)}원 포함)` : ""}</td><td class="num">${won(est.items_total)}</td><td></td></tr>` : "";
    const itemList = gridTable({ list: "estimate.items", rows: est.items, cols: itemCols, newLabel: "항목명 입력", foot: itemFoot });

    // ---- 단계별 견적 금액 비교: 묶음(근무지 · 할인 항목)마다 PR단계 · 구매 견적 할인율 ----
    const SK = ["initial", "pr", "purchase"];
    const stCls = k => (k === "initial" ? "col-base" : activeStage === k ? "col-sim" : "");
    const gName = g => (g.items ? "할인 항목 (SW · HW 등)" : !showSite ? "인건비" : (g.site || "근무지 미지정"));
    // PR단계 · 구매 견적은 [할인율 | 금액] 두 열 (금액이 할인율 아래로 내려가 줄이 높아지지 않게)
    const C = (k, amt, rate, cls) => (k === "initial" ? `<td class="num ${stCls(k)}${cls ? ` ${cls}` : ""}">${amt}</td>`
      : `<td class="num est-rate-td ${stCls(k)}">${rate || ""}</td><td class="num ${stCls(k)}${cls ? ` ${cls}` : ""}">${amt}</td>`);
    const rateInp = (k, gi) => {
      const g = est.stages[k].groups[gi], label = `${gName(g)} ${stageNames[k]} 할인율(%)`, cur = ((p.estimate.stage_rates || {})[k] || {})[g.key];
      return `<span class="est-disc-inp">${inp(`estimate.stage_rates.${k}.${g.key}`, cur === undefined ? "" : cur, { type: "number", step: "0.1", kind: "blank-num", cls: "w-xs", ph: String(g.default_rate), label })} %</span>`;
    };
    const groupRows = est.stages.initial.groups.map((g, gi) => `<tr class="est-grp"><td class="l">${esc(gName(g))}${!g.items && showSite && g.site && PC.Calc.siteDiscountRate(st, g.site) ? ` <span class="muted fs-xs">기본 할인 ${PC.Calc.siteDiscountRate(st, g.site)}%</span>` : ""}</td>${SK.map(k => C(k, won(k === "initial" ? g.base : est.stages[k].groups[gi].amount), k === "initial" ? "" : rateInp(k, gi))).join("")}</tr>`).join("");
    const stageTable = `<div class="tbl-wrap"><table class="est-3col"><thead><tr>
        <th class="l">견적 단계</th>
        ${SK.map(k => `${k === "initial" ? "" : `<th class="est-rate-td ${stCls(k)}">할인율</th>`}<th class="${stCls(k)}"><div class="est-stage-hd"><span>${stageNames[k]}</span>${activeStage === k ? '<span class="tag ok">선택</span>' : ""}</div></th>`).join("")}
      </tr></thead><tbody>
        <tr><td class="l">할인 대상 합계 (인건비 + 할인 항목)</td>${SK.map(k => C(k, won(est.discountable_subtotal))).join("")}</tr>
        ${groupRows}
        <tr><td class="l">할인 금액</td>${SK.map(k => C(k, est.stages[k].discount ? `− ${won(est.stages[k].discount)}` : "-", est.stages[k].rate ? `<span class="muted fs-xs" title="전체 할인 대상 합계 기준 실효 할인율">실효 ${est.stages[k].rate}%</span>` : "")).join("")}</tr>
        <tr><td class="l">절사 ${sel("estimate.round_unit", String(p.estimate.round_unit || 100000), ROUND_UNITS, { kind: "num", label: "절사 단위", cls: "s-md" })}</td>${SK.map(k => C(k, est.stages[k].truncation ? `− ${won(est.stages[k].truncation)}` : "-")).join("")}</tr>
        ${est.fixed_items_total > 0 ? `<tr class="auto"><td class="l">비할인 고정비 합산 (해외 출장비 등)</td>${SK.map(k => C(k, `+ ${won(est.fixed_items_total)}`)).join("")}</tr>` : ""}
        <tr class="total"><td class="l">단계별 견적 금액 (공급가액)</td>${SK.map(k => C(k, won(est.stages[k].supply_total), "", "est-stage-amt")).join("")}</tr>
        <tr><td class="l">계약 매출 반영</td>${SK.map(k => `<td class="num ${stCls(k)}"${k === "initial" ? "" : ' colspan="2"'}>${btn(activeStage === k && est.applied_to_revenue ? (est.revenue_differs ? "다시 적용" : "적용 중") : `${{ initial: "최초 견적", pr: "PR단계", purchase: "구매 견적" }[k]} 적용`, "applyEstimate", [k], activeStage === k ? "primary sm" : "sm", `${stageNames[k]} 금액을 계약 매출에 반영`)}</td>`).join("")}</tr>
      </tbody></table></div>`;

    return head("receipt", "견적서", est.revenue_differs ? `${stageNames[activeStage] || "견적"} 금액을 계약 매출에 적용했지만 지금 매출(${won(p.contract_revenue)})과 다릅니다 (적용 뒤 견적 또는 매출이 바뀜) — [다시 적용]으로 맞춤` : est.applied_to_revenue ? `${stageNames[activeStage] || "견적"} 금액이 계약 매출에 적용됨` : "근무지별 제안 단가 · 최초 / PR단계 / 구매 견적 3단계 비교 · 비할인 고정비",
      btn(`${stageNames[activeStage] || "선택 단계"} → 계약 매출`, "applyEstimate", [activeStage], "primary sm", "선택된 단계의 견적 금액을 계약 매출로 씁니다"))
      + `<div class="form-grid compact">${field("견적번호", inp("estimate.estimate_no", p.estimate.estimate_no, { ph: "EST-2026-001" }))}${field("견적일자", inp("estimate.estimate_date", p.estimate.estimate_date, { type: "date" }))}${field("비고", inp("estimate.note", p.estimate.note, { ph: "조건 · 유효기간" }))}</div>
      <section class="mt">${subHead("인건비 (고객 제안 직무 · 등급 · 근무지)", `견적 MM ${estMm.toFixed(2)} · 인력 계획 MM ${planMm.toFixed(2)}${missing ? ` · 직무 · 등급이 빠진 줄 ${missing}개` : ""} · ${GRID_HINT}`,
        viewSeg + btn("인력 계획에서 가져오기", "estimateFromPlan", [], "sm", "인력의 제안 직무 · 등급 · 근무지별로 MM 을 모아 줄을 만듭니다", "users"))}
      ${estView === "matrix" ? matrix() : laborList}</section>
      <section class="mt">${subHead("기타 항목 (SW · HW · 해외 출장비 등)", "할인 제외(고정비)에 체크하면 PR단계 · 구매 할인과 절사 없이 최종 견적 금액에 그대로 합산됩니다",
        btn("해외 출장비 (고정비)", "addFixedEstimateItem", [], "sm", "할인율과 무관한 비할인 고정비 항목 추가", "plus"))}
      ${itemList}</section>
      <section class="mt">${subHead("단계별 견적 금액 비교 (최초 견적 · PR단계 견적 · 구매 견적)", `PR단계 · 구매 견적은 ${showSite ? "근무지 · " : ""}할인 항목마다 할인율을 넣습니다 (최초 견적 기준 독립 계산). 비우면 ${showSite ? "[프로젝트 설정 > 제안 단가]의 근무지 견적 할인율 · " : ""}기본값. 비할인 고정비는 할인 없이 합산`)}
      ${stageTable}</section>`;
  }

  Object.assign(V.views, { info, internal, external, expense, phase, estimate });
})(typeof window !== "undefined" ? window : globalThis);
