// =============================================================================
// 분석 · 비교 탭 — OLAP 다차원 분석 · 부서별 손익 · 버전 비교 (js/views/analytics.js)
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
    renderTopDownCmpRows
  } = V;

  const OLAP_RECOMMENDED = [
    { id: "rec_area",   label: "영역별 월별",    r1: "area",     r2: "none",  c1: "month", c2: "none",  metric: "mm" },
    { id: "rec_sys",    label: "시스템별 월별",              r1: "system",   r2: "none",  c1: "month", c2: "none",  metric: "mm" },
    { id: "rec_site",   label: "근무지별 월별",              r1: "site",     r2: "none",  c1: "month", c2: "none",  metric: "mm" },
    { id: "rec_grade",  label: "직급·기술등급별 월별",       r1: "grade",    r2: "none",  c1: "month", c2: "none",  metric: "mm" },
    { id: "rec_prop",   label: "제안 직무·등급별 월별",      r1: "proposal", r2: "none",  c1: "month", c2: "none",  metric: "mm" },
    { id: "rec_role",   label: "역할별 월별",                r1: "role",     r2: "none",  c1: "month", c2: "none",  metric: "mm" },
    { id: "rec_vendor", label: "업체별 월별 (내부/외주)",    r1: "vendor",   r2: "none",  c1: "month", c2: "none",  metric: "mm" },
    { id: "rec_2d_qm",  label: "구분×영역 / 분기×월 (MM)",   r1: "kind",     r2: "area",  c1: "q",     c2: "month", metric: "mm" },
    { id: "rec_2d_pm",  label: "영역×등급 / 회차×월 (인건비)", r1: "area",   r2: "grade", c1: "phase", c2: "month", metric: "cost" },
    { id: "rec_2d_gr",  label: "등급×구분 / 역할 (MM)",      r1: "grade",    r2: "kind",  c1: "role",  c2: "none",  metric: "mm" }
  ];
  function stats(p, c, ctx) {
    const o = ctx.olap || { r1: "kind", r2: "area", c1: "q", c2: "month", metric: "mm", scope: "all", mode: "flat", heat: false, collapsed: {} };
    const dims = PC.Calc.OLAP_DIMS.filter(d => (d.id !== "dept" || M.multiDept(p)) && (d.id !== "site" || M.feat(p, "sites")));
    const dimLabel = Object.fromEntries(dims.map(d => [d.id, d.label]));
    const hiddenDims = PC.Calc.OLAP_DIMS.filter(d => !dims.includes(d)).map(d => d.id);   // 끈 사용 기능의 차원 (부서 · 근무지)
    const optDims = (cur, withNone) => (withNone ? `<option value="none"${cur === "none" ? " selected" : ""}>없음 (1단계)</option>` : "")
      + dims.map(d => `<option value="${d.id}"${cur === d.id ? " selected" : ""}>${esc(d.label)}</option>`).join("");

    const saved = ctx.olapSaved || [];
    const curSig = `${o.r1}|${o.r2}|${o.c1}|${o.c2}|${o.metric}`;
    const recOpts = `<option value="">추천 조합 선택…</option>` + OLAP_RECOMMENDED.filter(r => ![r.r1, r.r2, r.c1, r.c2].some(x => hiddenDims.includes(x))).map(r => { const sig = `${r.r1}|${r.r2}|${r.c1}|${r.c2}|${r.metric}`; return `<option value="${r.id}"${sig === curSig ? " selected" : ""}>${esc(r.label)}</option>`; }).join("");
    const myChips = saved.map((sp, idx) => {
      const sig = `${sp.r1}|${sp.r2}|${sp.c1}|${sp.c2}|${sp.metric}`;
      return `<span class="olap-chip${sig === curSig ? " active" : ""}">
        <button type="button" class="olap-chip-btn" data-act="applyOlapPreset" data-args="${args("saved", idx)}" title="이 조합으로 보기">${esc(sp.name)}</button>
        <button type="button" class="olap-chip-del" data-act="delOlapPreset" data-args="${args(idx)}" title="내 조합에서 제거" aria-label="${esc(sp.name)} 제거">${icon("close", "ic-xs")}</button>
      </span>`;
    }).join("");

    const pv = PC.Calc.olapPivot(p, c, o);
    const fmtCell = v => !v ? '<span class="muted">-</span>' : o.metric === "mm" ? mmFmt(v) : o.metric === "cost" ? won(v) : `${v}명`;

    let bodyHtml = "";
    if (!pv.valid) {
      bodyHtml = `<div class="olap-warn">
        <div>
          <div class="olap-warn-title">${icon("warn", "ic-xs")} ${esc(pv.error.title)}</div>
          <div class="olap-warn-desc">${esc(pv.error.desc)}</div>
        </div>
        ${btn(pv.error.fixLabel, "fixOlapAxes", [pv.error.code], "primary sm")}
      </div>`;
    } else if (!pv.rowTree.length) {
      bodyHtml = `<div class="olap-tbl-wrap"><table class="olap-tbl"><tbody>${empty(4, "이 조건에 맞는 투입 인력이 없습니다.")}</tbody></table></div>`;
    } else {
      const mode = o.mode || "flat";
      const leadCols = mode === "flat" && o.r2 !== "none" ? 2 : 1;
      // Heatmap max
      let maxV = 0;
      if (o.heat) {
        pv.rowTree.forEach(g => (g.children.length ? g.children : [g]).forEach(t => t.cells.forEach(v => { if (v > maxV) maxV = v; })));
      }
      const heatAttr = v => (o.heat && maxV > 0 && v > 0 ? ` style="background:rgba(var(--heat-rgb),${(0.08 + (v / maxV) * 0.28).toFixed(2)})"` : "");

      // Group boundary flags for 2-level columns
      const grpStartIdx = new Set();
      if (o.c2 !== "none") {
        let acc = 0;
        pv.colGroups.forEach((cg, gi) => { if (gi > 0) grpStartIdx.add(acc); acc += cg.span; });
      }

      const thead = o.c2 === "none"
        ? `<thead><tr class="olap-h1 single">
            <th class="olap-dim-col${leadCols === 1 ? " olap-dim-last" : ""}">${esc(dimLabel[o.r1] || o.r1)}</th>
            ${leadCols === 2 ? `<th class="olap-dim-col olap-dim-last olap-dim-col2">${esc(dimLabel[o.r2] || o.r2)}</th>` : ""}
            ${pv.colSpecs.map(cs => `<th>${esc(cs.k1)}</th>`).join("")}
            <th class="olap-tot-col">합계</th>
            <th class="olap-tot-col">비중</th>
          </tr></thead>`
        : `<thead>
            <tr class="olap-h1">
              <th class="olap-dim-col${leadCols === 1 ? " olap-dim-last" : ""}" rowspan="2">${esc(dimLabel[o.r1] || o.r1)}</th>
              ${leadCols === 2 ? `<th class="olap-dim-col olap-dim-last olap-dim-col2" rowspan="2">${esc(dimLabel[o.r2] || o.r2)}</th>` : ""}
              ${pv.colGroups.map((cg, gi) => `<th colspan="${cg.span}"${gi > 0 ? ' class="col-grp-start"' : ""}>${esc(cg.k1)}</th>`).join("")}
              <th class="olap-tot-col" rowspan="2">합계</th>
              <th class="olap-tot-col" rowspan="2">비중</th>
            </tr>
            <tr class="olap-h2">
              ${pv.colSpecs.map((cs, ci) => `<th${grpStartIdx.has(ci) ? ' class="col-grp-start"' : ""}>${esc(cs.k2)}</th>`).join("")}
            </tr>
          </thead>`;

      const topTotal = `<tr class="olap-total-top">
        <td class="olap-dim-col olap-dim-last" colspan="${leadCols}">전체 합계 (${pv.totalPeople}명)</td>
        ${pv.grandCells.map((v, ci) => `<td class="num${grpStartIdx.has(ci) ? " col-grp-start" : ""}">${fmtCell(v)}</td>`).join("")}
        <td class="num olap-tot-col">${fmtCell(pv.grandTotal)}</td>
        <td class="num olap-tot-col">${pv.grandTotal > 0 ? "100.0%" : "-"}</td>
      </tr>`;

      let rowsHtml = "";
      const colMap = o.collapsed || {};
      if (mode === "flat") {
        pv.rowTree.forEach(g => {
          if (o.r2 === "none") {
            rowsHtml += `<tr>
              <td class="olap-dim-col olap-dim-last">${esc(g.k1)}</td>
              ${g.cells.map((v, ci) => `<td class="num${grpStartIdx.has(ci) ? " col-grp-start" : ""}"${heatAttr(v)}>${fmtCell(v)}</td>`).join("")}
              <td class="num olap-tot-col">${fmtCell(g.total)}</td>
              <td class="num olap-tot-col">${g.share.toFixed(1)}%</td>
            </tr>`;
          } else {
            g.children.forEach((ch, idx) => {
              rowsHtml += `<tr>
                <td class="olap-dim-col">${idx === 0 ? esc(g.k1) : `<span class="muted">${esc(g.k1)}</span>`}</td>
                <td class="olap-dim-col olap-dim-last olap-dim-col2">${esc(ch.k2)}</td>
                ${ch.cells.map((v, ci) => `<td class="num${grpStartIdx.has(ci) ? " col-grp-start" : ""}"${heatAttr(v)}>${fmtCell(v)}</td>`).join("")}
                <td class="num olap-tot-col">${fmtCell(ch.total)}</td>
                <td class="num olap-tot-col">${ch.share.toFixed(1)}%</td>
              </tr>`;
            });
            rowsHtml += `<tr class="olap-subtotal">
              <td class="olap-dim-col olap-dim-last" colspan="2">${esc(g.k1)} 소계</td>
              ${g.cells.map((v, ci) => `<td class="num${grpStartIdx.has(ci) ? " col-grp-start" : ""}">${fmtCell(v)}</td>`).join("")}
              <td class="num olap-tot-col">${fmtCell(g.total)}</td>
              <td class="num olap-tot-col">${g.share.toFixed(1)}%</td>
            </tr>`;
          }
        });
      } else {
        pv.rowTree.forEach(g => {
          const isCol = !!colMap[g.k1];
          const caret = o.r2 !== "none" ? `<span class="comp-chev">${isCol ? "▶" : "▼"}</span>` : "";
          const rowAct = o.r2 !== "none" ? ` data-act="toggleOlapGroup" data-args="${args(g.k1)}"` : "";
          rowsHtml += `<tr class="olap-grp${o.r2 !== "none" ? " row-click" : ""}"${rowAct}>
            <td class="olap-dim-col olap-dim-last">${caret}${esc(g.k1)}</td>
            ${g.cells.map((v, ci) => `<td class="num${grpStartIdx.has(ci) ? " col-grp-start" : ""}"${o.r2 === "none" ? heatAttr(v) : ""}>${fmtCell(v)}</td>`).join("")}
            <td class="num olap-tot-col">${fmtCell(g.total)}</td>
            <td class="num olap-tot-col">${g.share.toFixed(1)}%</td>
          </tr>`;
          if (o.r2 !== "none" && !isCol) {
            g.children.forEach(ch => {
              rowsHtml += `<tr>
                <td class="olap-dim-col olap-dim-last pl-indent">${esc(ch.k2)}</td>
                ${ch.cells.map((v, ci) => `<td class="num${grpStartIdx.has(ci) ? " col-grp-start" : ""}"${heatAttr(v)}>${fmtCell(v)}</td>`).join("")}
                <td class="num olap-tot-col">${fmtCell(ch.total)}</td>
                <td class="num olap-tot-col">${ch.share.toFixed(1)}%</td>
              </tr>`;
            });
          }
        });
      }
      bodyHtml = `<div class="olap-tbl-wrap"><table class="olap-tbl">${thead}<tbody>${topTotal}${rowsHtml}</tbody></table></div>`;
    }

    const headerActions = `<div class="seg"><button class="seg-btn${(o.mode || "flat") === "flat" ? " active" : ""}" data-act="setOlap" data-args="${args("mode", "flat")}">표형 (플랫)</button><button class="seg-btn${o.mode === "tree" ? " active" : ""}" data-act="setOlap" data-args="${args("mode", "tree")}">트리형</button></div>`
      + btn("행 ↔ 열 전환", "swapOlapAxes", [], "sm")
      + btn("히트맵", "toggleOlapHeat", [], o.heat ? "primary sm" : "sm");

    return head("chart", "투입현황 분석", "행 2단계 × 열 2단계 자유 교차 분석 · 합계 상단 고정 · 부적합 조합 자동 검증", headerActions)
      + `<div class="olap-bar">
          <div class="olap-row">
            <span class="olap-ctrl"><label>행 1</label><select data-change-act="setOlap" data-key="r1">${optDims(o.r1, false)}</select></span>
            <span class="olap-ctrl"><label>행 2</label><select data-change-act="setOlap" data-key="r2">${optDims(o.r2, true)}</select></span>
            <span class="muted">${icon("close", "ic-xs")}</span>
            <span class="olap-ctrl"><label>열 1</label><select data-change-act="setOlap" data-key="c1">${optDims(o.c1, false)}</select></span>
            <span class="olap-ctrl"><label>열 2</label><select data-change-act="setOlap" data-key="c2">${optDims(o.c2, true)}</select></span>
            <span class="muted">|</span>
            <span class="olap-ctrl"><label>집계</label><select data-change-act="setOlap" data-key="metric">
              <option value="mm"${o.metric === "mm" ? " selected" : ""}>공수 (MM)</option>
              <option value="cost"${o.metric === "cost" ? " selected" : ""}>인건비 (원)</option>
              <option value="people"${o.metric === "people" ? " selected" : ""}>투입 인원 (명)</option>
            </select></span>
            <span class="olap-ctrl"><label>대상</label><select data-change-act="setOlap" data-key="scope">
              <option value="all"${o.scope === "all" ? " selected" : ""}>전체 인력</option>
              <option value="internal"${o.scope === "internal" ? " selected" : ""}>내부만</option>
              <option value="external"${o.scope === "external" ? " selected" : ""}>외주만</option>
            </select></span>
          </div>
          <div class="olap-presets">
            <span class="olap-ctrl"><label>추천 조합</label><select data-change-act="applyOlapRec" data-key="id">${recOpts}</select></span>
            <span class="muted">|</span>
            <span class="lbl-xs">내 조합</span>
            ${myChips || '<span class="muted fs-xs">저장된 조합 없음</span>'}
            ${btn("+ 내 조합", "saveOlapPreset", [], "sm", "현재 행·열·집계 조합을 내 조합 칩으로 저장합니다")}${((o.r1 === "phase" || o.r2 === "phase" || o.c1 === "phase" || o.c2 === "phase") && !(p.phases || []).some(ph => ph.start_ym && ph.end_ym)) ? `<span class="tag warn">분할계약 회차 기간 미설정 — 전체 '미배정' 표시</span>` : ""}
          </div>
        </div>`
      + bodyHtml;
  }

  // ---------------- 부서별 손익 (부서 2개 이상) ----------------
  //  r: Calc.deptSummary 결과, revPath: 부서 매출 입력 경로 앞부분 (프로젝트: dept_revenue / 회차: phases.i.dept_revenue)
  //  매출 · 공통경비는 기준이 '직접 입력'일 때만 칸 (공통경비 경로는 revPath 의 dept_revenue → dept_common)
  function deptTable(p, c, r, revPath, revenueOf, totalLabel) {
    const t = r.total, revIn = r.revenue_basis === "manual", comIn = r.basis === "manual";
    const comPath = revPath.replace(/dept_revenue$/, "dept_common"), comOf = comPath.split(".").reduce((o, k) => (o || {})[k], p) || {};
    const row = (g, editable) => `<tr${editable ? "" : ' class="total"'}><td class="l"><b>${esc(g.dept)}</b></td>
      <td class="num">${editable && revIn && g.dept !== "(미지정)" ? inp(`${revPath}.${g.dept}`, revenueOf[g.dept], { money: true, cls: "w-lg", ph: "0", label: `${g.dept} 매출` }) : won(g.revenue)}</td>
      <td class="num">${won(g.internal_labor)}</td><td class="num">${won(g.external_labor)}</td><td class="num">${won(g.overhead)}</td><td class="num">${won(g.expense)}</td>
      <td class="num">${editable && comIn && g.dept !== "(미지정)" ? inp(`${comPath}.${g.dept}`, comOf[g.dept], { money: true, cls: "w-lg", ph: "0", label: `${g.dept} 공통경비` }) : won(g.common)}</td>
      <td class="num"><b>${won(g.cost)}</b></td><td class="num">${won(g.profit)}</td><td class="num">${g.revenue > 0 ? `<span class="tag ${g.margin_rate >= c.summary.hurdle_rate ? "ok" : "bad"}">${g.margin_rate.toFixed(1)}%</span>` : "-"}</td>
      <td class="num">${g.mm.toFixed(2)}</td><td class="c">${g.people}</td></tr>`;
    return `<div class="tbl-wrap"><table class="dept-tbl"><thead><tr><th class="l">부서</th><th>계약 매출</th><th>내부 인건비</th><th>외주 인건비</th><th>인비례 경비</th><th>직접 경비</th><th>${comIn ? "공통경비 (입력)" : "공통경비 배분"}</th><th>총 원가</th><th>예상 이익</th><th>이익률</th><th>MM</th><th>인원</th></tr></thead>
      <tbody>${r.rows.map(g => row(g, true)).join("")}${row(Object.assign({ dept: totalLabel || "합계 (통합)" }, t), false)}</tbody></table></div>`;
  }
  const deptWarn = (r, what, target) => {
    const w = [];
    if (r.common_gap) w.push(`부서 공통경비 입력 합 ${won(r.common)}원이 공통경비 합계 ${won(r.common_total)}원보다 ${won(Math.abs(r.common_gap))}원 ${r.common_gap > 0 ? "적습니다" : "많습니다"}.`);
    if (r.revenue_gap) w.push(`부서 매출 합 ${won(r.total.revenue)}원이 ${what} ${won(target)}원보다 ${won(Math.abs(r.revenue_gap))}원 ${r.revenue_gap > 0 ? "적습니다" : "많습니다"}.`);
    if (r.unassigned) w.push("부서를 고르지 않은 인력이 있습니다 — (미지정) 줄을 확인하세요.");
    if (r.overridden) w.push("이 회차는 별도 원가를 넣어서, 계산한 부서 비율대로 별도 원가에 맞췄습니다.");
    return w.length ? `<p class="note-warn">${w.map(esc).join("<br>")}</p>` : "";
  };
  // [부서별매출] 탭: 기간에서 '전체' 또는 분할계약 회차를 고름
  function dept(p, c, ctx) {
    const pi = Number((ctx.deptPhase) || 0), ph = c.phases[pi - 1];
    const r = ph ? PC.Calc.phaseDeptSummary(p, c)[pi - 1] : PC.Calc.deptSummary(p, c), t = r.total;
    const phaseSel = `<select data-change-act="setDeptPhase" data-key="phase" aria-label="기간"><option value="0">전체 기간 (${c.months[0] || ""} ~ ${c.months[c.months.length - 1] || ""})</option>${c.phases.map((x, i) => `<option value="${i + 1}"${pi === i + 1 ? " selected" : ""}>${esc(x.title)} (${x.start_ym} ~ ${x.end_ym})</option>`).join("")}</select>`;
    const kpi = (a, b) => `<div class="mini-kpi"><span>${esc(a)}</span><b>${b}</b></div>`;
    return head("building", "부서별 매출 · 손익", "인건비 · 인비례는 인력의 부서, 경비는 항목의 부서(공통은 기준에 따라 나눔), 매출은 기준에 따라 나누거나 부서마다 입력", "")
      + `<div class="stat-bar"><label class="field"><span>기간 (분할계약)</span>${phaseSel}</label><label class="field"><span>매출 나누는 기준</span>${sel("settings.dept_revenue_basis", p.settings.dept_revenue_basis || "cost", PC.Calc.DEPT_REV_BASIS, { label: "매출 기준" })}</label><label class="field"><span>공통경비 나누는 기준</span>${sel("settings.dept_common_basis", p.settings.dept_common_basis || "cost", PC.Calc.DEPT_BASIS, { label: "공통경비 기준" })}</label></div>
      <div class="mini-kpis">${kpi(ph ? "회차 부서 매출 합" : "부서 매출 합", `${won(t.revenue)}원`)}${kpi(ph ? "회차 원가" : "통합 원가", `${won(t.cost)}원`)}${kpi("공통경비", `${won(r.common)}원`)}${kpi("이익률", `${t.margin_rate.toFixed(1)}%`)}</div>
      ${deptWarn(r, ph ? "회차 매출" : "계약 매출", ph ? ph.revenue : c.summary.revenue)}
      ${ph ? deptTable(p, c, r, `phases.${pi - 1}.dept_revenue`, p.phases[pi - 1].dept_revenue || {}, "회차 합계") : deptTable(p, c, r, "dept_revenue", p.dept_revenue || {})}`;
  }
  // 분할계약 탭 아래: 회차마다 부서별 손익 (부서 2개 이상일 때)
  function phaseDepts(p, c) {
    if (!M.multiDept(p) || !c.phases.length) return "";
    return `<section>${subHead("회차별 부서 손익", (p.settings.dept_revenue_basis === "manual" ? "회차 매출을 부서마다 한 번 넣으면 됩니다" : "회차 매출을 [부서별매출]의 매출 기준대로 나눕니다") + " · 기간은 회차 기간 그대로")}`
      + PC.Calc.phaseDeptSummary(p, c).map((r, i) => `<div class="phase-dept"><h4>${esc(r.phase.title)} <span class="muted">${esc(r.phase.start_ym)} ~ ${esc(r.phase.end_ym)} · 회차 매출 ${won(r.phase.revenue)}원</span></h4>
        ${deptWarn(r, "회차 매출", r.phase.revenue)}${deptTable(p, c, r, `phases.${i}.dept_revenue`, p.phases[i].dept_revenue || {}, "회차 합계")}</div>`).join("") + `</section>`;
  }

  // ---------------- 버전 (기준선) ----------------
  //  ctx.cmp = { a: 비교 기준(버전 번호), b: 비교 대상(0 = 지금 화면) }

  // ---------------- 공통 Top-Down 원가 구성 + 인력 구성 비교표 (버전 · 시뮬레이션 100% 통일) ----------------

  const _verSnapCache = new WeakMap();
  function versions(p, c, ctx) {
    const list = p.versions || [];
    let fallbackSig = null;
    const calcOf = v => {
      const d = v && v.data;
      if (d && typeof d === "object") {
        const hasOwn = !!(d.settings && Object.keys(d.settings).length);
        const sig = hasOwn ? "self" : (fallbackSig === null ? (fallbackSig = JSON.stringify(p.settings || null)) : fallbackSig);
        const hit = _verSnapCache.get(d);
        if (hit && hit.sig === sig) return hit.calc;
        const calc = PC.Calc.calculateProjectCost(M.normalize(PC.clone(d), p.settings), p.settings);
        _verSnapCache.set(d, { sig, calc });
        return calc;
      }
      return PC.Calc.calculateProjectCost(M.normalize(PC.clone(d || {}), p.settings), p.settings);
    };
    const vc = list.map(calcOf);
    const rows = list.map((v, i) => { const s = vc[i].summary; return `<tr><td class="c"><span class="tag${v.is_baseline ? " baseline" : ""}">V${v.no}${v.is_baseline ? " 기준선" : ""}</span></td>
      <td class="l">${inp(`versions.${i}.name`, v.name, { cls: "w-md", label: "버전명" })}</td><td class="nowrap">${esc(v.saved_at || "")}</td>
      <td class="l">${inp(`versions.${i}.memo`, v.memo, { cls: "w-xl", ph: "메모", label: "메모" })}</td>
      <td class="num">${won(s.revenue)}</td><td class="num">${won(s.total_cost)}</td><td class="num">${s.margin_rate.toFixed(1)}%</td>
      <td class="nowrap">${btn(v.is_baseline ? "기준선 해제" : "기준선", "toggleVersionBaseline", [i], v.is_baseline ? "primary sm" : "sm", "이 버전을 프로젝트 기준선(Baseline)으로 지정/해제합니다")}${btn("덮어쓰기", "overwriteVersion", [i], "sm", "이 버전을 지금 자료로 덮어쓰고 저장")}${btn("불러오기", "restoreVersion", [i], "sm", "이 버전의 자료를 지금 화면으로 (저장해야 파일에 반영)")}${btn("", "removeVersion", [i], "ghost-danger icon-only", "이 버전 지우기", "trash")}</td></tr>`; }).join("");
    const listHtml = `<div class="tbl-wrap ver-list-wrap"><table class="ver-list"><thead><tr><th>번호</th><th class="l">버전명</th><th>저장 일시</th><th class="l">메모</th><th>계약 매출</th><th>총 원가</th><th>예상 이익률</th><th></th></tr></thead>
      <tbody>${rows || empty(8, "저장한 버전이 없습니다. 위의 [버전 저장]으로 지금 자료를 이름(초기 계획 · 실계약 · 수정계약 …)과 메모를 붙여 남기세요.")}</tbody></table></div>`;
    let cmpHtml = "";
    if (list.length) {
      const cmp = ctx.cmp || {}, ai = list.some(v => v.no === cmp.a) ? cmp.a : list[list.length - 1].no;
      const bi = cmp.b === 0 || list.some(v => v.no === cmp.b) ? (cmp.b || 0) : 0;
      const pick = no => (no ? vc[list.findIndex(v => v.no === no)] : c);
      const nameOf = no => (no ? `V${no}. ${(list.find(v => v.no === no) || {}).name || ""}` : "지금 화면");
      const opt = (cur, withNow) => (withNow ? [`<option value="0"${cur === 0 ? " selected" : ""}>지금 화면 (저장 안 한 변경 포함)</option>`] : []).concat(list.map(v => `<option value="${v.no}"${v.no === cur ? " selected" : ""}>V${v.no}. ${esc(v.name)}${v.is_baseline ? " [기준선]" : ""} (${esc(String(v.saved_at || "").slice(0, 10))})</option>`)).join("");
      const calcA = pick(ai), calcB = pick(bi), bSum = calcB.summary;
      const r = PC.Calc.compareVersions(calcA, calcB);
      const fmt = (v, u) => (u === "text" ? esc(v) : u === "pct" ? `${num(v).toFixed(1)}%` : u === "pp" ? `${num(v) >= 0 ? "+" : ""}${num(v).toFixed(1)}%p` : u === "mm" ? mmFmt(v) : won(v));
      const dcls = (d, key) => (!d ? "muted" : (key === "revenue" || key === "profit" || key === "margin_rate" || key === "hurdle_gap" || key === "internal_ratio") === d > 0 ? "up-good" : "up-bad");
      const dtxt = (d, u) => (d === null ? "" : !d ? "-" : `${d > 0 ? "+" : ""}${u === "pct" || u === "pp" ? `${num(d).toFixed(1)}%p` : fmt(d, u)}`);
      const verOpen = (ctx.compOpen && ctx.compOpen.ver) || {};
      const verHasDetails = r.summary.some(x => x.children && x.children.length > 0);
      const verAnyOpen = r.summary.some(x => x.children && x.children.length > 0 && verOpen[x.key]);
      const sumRows = renderTopDownCmpRows(p, calcA, calcB, r, verOpen, "ver", false, {}, null, "");
      const staffRows = r.staff.map(x => `<tr><td class="c">${esc(x.kind)}</td><td class="l">${esc(x.name)}</td><td>${esc(x.area)}</td><td>${esc(x.grade)}</td>
        <td class="num col-base">${mmFmt(x.a_mm)}</td><td class="num col-sim">${mmFmt(x.b_mm)}</td><td class="num ${x.d_mm ? (x.d_mm > 0 ? "up-bad" : "up-good") : "muted"}">${x.d_mm ? `${x.d_mm > 0 ? "+" : ""}${mmFmt(x.d_mm)}` : "-"}</td>
        <td class="num col-base">${won(x.a_cost)}</td><td class="num col-sim">${won(x.b_cost)}</td><td class="num ${x.d_cost ? (x.d_cost > 0 ? "up-bad" : "up-good") : "muted"}">${x.d_cost ? `${x.d_cost > 0 ? "+" : ""}${won(x.d_cost)}` : "-"}</td></tr>`).join("");
      // [인력 변경]: 사람별 투입 계획 변경 — 흐름은 저장 순서대로 버전들 → 지금 화면
      const planHtml = () => {
        const steps = list.map((v, i) => ({ label: `V${v.no}`, calc: vc[i], notes: (v.data && v.data.change_notes) || {} })).concat([{ label: "지금", calc: c, notes: p.change_notes || {} }]);
        const notesB = bi ? (((list.find(v => v.no === bi) || {}).data || {}).change_notes || {}) : p.change_notes;
        return V.planDiff(p, calcA, calcB, cmp, bi === 0, steps, notesB);
      };
      cmpHtml = `${subHead("버전 비교", "기준(A)과 대상(B)의 손익 · 원가 구성 · 인력 구성을 시뮬레이션과 동일한 Top-Down 구조로 비교합니다")}
        <div class="stat-bar"><label class="field"><span>기준 (A)</span><select data-change-act="setCompare" data-key="a" aria-label="비교 기준">${opt(ai, false)}</select></label>
        <label class="field"><span>비교 대상 (B)</span><select data-change-act="setCompare" data-key="b" aria-label="비교 대상">${opt(bi, true)}</select></label>
        <div class="seg" role="tablist">${[["amount", "금액 비교"], ["staff", "인력 변경"]].map(([id, l]) => `<button type="button" class="seg-btn${(cmp.view || "amount") === id ? " active" : ""}" data-act="setPlanView" data-args="${PC.esc(JSON.stringify([id]))}">${l}</button>`).join("")}</div></div>
        ${cmp.view === "staff" ? planHtml() : `<div class="ver-cmp ver-split">
          <div class="sub-card">
            <div class="cmp-card-hd"><h3>원가 구성 비교 (A vs B)</h3>${verHasDetails ? foldChip(verAnyOpen ? "모두 접기" : "모두 펼치기", "toggleCompAll", ["ver"], verAnyOpen, "원가 분류 세부 항목 전체 펼치기/접기") : ""}</div>
            <div class="tbl-wrap"><table class="sim-sum-tbl"><thead><tr><th class="l">항목</th><th class="col-base sim-val-col"><div class="sim-th-stack"><span class="sim-role-tag base">기준 A</span><span>${esc(nameOf(ai))}</span></div></th><th class="col-sim sim-val-col"><div class="sim-th-stack"><span class="sim-role-tag target">대상 B</span><span>${esc(nameOf(bi))}</span></div></th><th class="sim-diff-col">차이<br><span class="th-sub">B − A</span></th></tr></thead><tbody>${sumRows}</tbody></table></div>
          </div>
          <div class="sub-card">
            <div class="cmp-card-hd"><h3>인력별 투입 · 인건비 비교</h3></div>
            <div class="tbl-wrap"><table><thead><tr><th>구분</th><th class="l">성명</th><th>영역</th><th>등급</th><th class="col-base">MM (기준)</th><th class="col-sim">MM (대상)</th><th>차이</th><th class="col-base">인건비 (기준)</th><th class="col-sim">인건비 (대상)</th><th>차이</th></tr></thead>
            <tbody>${staffRows || empty(10, "인력이 없습니다.")}</tbody></table></div>
          </div>
        </div>`}`;
    }
    return head("flag", "버전", "초기 계획 · 실계약 · 수정계약처럼 이름을 붙여 남긴 자료 — 프로젝트 파일 안에 함께 저장됩니다",
      btn("버전 저장", "saveVersion", [], "primary sm", "지금 자료를 이름 · 메모를 붙여 남기고 저장", "flag"))
      + listHtml + cmpHtml;
  }


  // ---------------- 시뮬레이션 스튜디오 (풀와이드 · 표준 컬럼 · Light/Dark · 영역별 원래대로) ----------------

  V.phaseDepts = phaseDepts;
  Object.assign(V.views, { stats, dept, versions });
})(typeof window !== "undefined" ? window : globalThis);
