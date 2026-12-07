// =============================================================================
// 시뮬레이션 스튜디오 탭 (js/views/sim.js)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { esc, won, man, num, icon, mmFmt, CURRENCIES, fxSym, fxAmt, fxFmt } = PC;
  const M = PC.Model;
  const V = PC._V;
  const {
    args, btn, del, money, inp, mmValStr, mmInp, fxBadge, baseAmt, shortPeriod,
    fxBreakdownLine, fxInpWrap, fxFootLine, sel, chk, field, head, subHead,
    empty, sumBy, amtPct, GRID_HINT, gridTable, monthCols,
    sandboxDiffSet, renderTopDownCmpRows
  } = V;

  const _simSnapCache = new WeakMap();
  function _cachedSnapCalc(data, settings) {
    if (!data || typeof data !== "object") return PC.Calc.calculateProjectCost(M.normalize({}, settings), settings);
    const hit = _simSnapCache.get(data);
    const hasOwn = !!(data.settings && Object.keys(data.settings).length);
    const sig = hasOwn ? "self" : JSON.stringify(settings || null);
    if (hit && hit.sig === sig) return hit.calc;
    const calc = PC.Calc.calculateProjectCost(M.normalize(PC.clone(data), settings), settings);
    _simSnapCache.set(data, { settings, sig, calc });
    return calc;
  }

  function sim(p, c, ctx) {
    const s = ctx.sim || {};
    const st = s.studio || {};
    const scList = p.scenarios || [], verList = p.versions || [];
    const sb = ctx.sandbox && ctx.sandbox.active ? ctx.sandbox : null;
    const scCmp = ctx.simCmp || { a: "now", b: "draft", tab: "cmp", goal: "margin", detailFilter: "changed", expanded: {} };
    const activeTab = sb ? "cmp" : (scCmp.tab === "direct" ? "cmp" : (scCmp.tab || "cmp"));
    const activeGoal = scCmp.goal || "margin";
    const expanded = scCmp.expanded || {};
    const detailFilter = scCmp.detailFilter || "changed";

    const calcOf = data => _cachedSnapCalc(data, p.settings);
    const scCalcCache = new Map(), verCalcCache = new Map();
    const scCalcAt = idx => { if (!scCalcCache.has(idx)) scCalcCache.set(idx, calcOf(scList[idx].data)); return scCalcCache.get(idx); };
    const verCalcAt = idx => { if (!verCalcCache.has(idx)) verCalcCache.set(idx, calcOf(verList[idx].data)); return verCalcCache.get(idx); };

    const resolveA = key => {
      if (key && key.startsWith("ver:")) {
        const no = Number(key.slice(4)), idx = verList.findIndex(v => v.no === no);
        if (idx >= 0) return { key, name: `버전 V${verList[idx].no}. ${verList[idx].name}`, calc: verCalcAt(idx) };
      }
      if (key && key.startsWith("sc:")) {
        const no = Number(key.slice(3)), idx = scList.findIndex(x => x.no === no);
        if (idx >= 0) return { key, name: `시나리오 ${scList[idx].no}. ${scList[idx].name}`, calc: scCalcAt(idx) };
      }
      return { key: "now", name: "현재 정식 예산", calc: c };
    };
    const resolveB = key => {
      if (key && key.startsWith("sc:")) {
        const no = Number(key.slice(3)), idx = scList.findIndex(x => x.no === no);
        if (idx >= 0) {
          const baseP = M.normalize(PC.clone(scList[idx].data), p.settings);
          return { key, idx, sc: scList[idx], name: `시나리오 ${scList[idx].no}. ${scList[idx].name}`, baseProj: baseP, baseCalc: scCalcAt(idx) };
        }
      }
      return { key: "draft", idx: -1, sc: null, name: "임시 시뮬레이션", baseProj: p, baseCalc: c };
    };

    const aRef = sb ? { key: "sb_base", name: "시뮬레이션 시작 전 원본", calc: calcOf(sb.baseSnap) } : resolveA(scCmp.a);
    const bRef = sb ? { key: "sb_draft", idx: -1, sc: null, name: "진행 중 시뮬레이션(샌드박스)", baseProj: p, baseCalc: c } : resolveB(scCmp.b);
    const res = sb ? { simProject: p, simCalc: c, baselineCalc: aRef.calc, funnel: { afterAi: {}, afterSwap: {}, clamps: { swap: {}, vrep: {} } } } : PC.Calc.simulateProject(bRef.baseProj, s, ctx.master);
    const bCalc = res.simCalc, bProj = bRef.baseProj;
    const funnel = res.funnel || { afterAi: {}, afterSwap: {}, clamps: { swap: {}, vrep: {} } };
    const cmp = PC.Calc.compareVersions(aRef.calc, bCalc);
    const aSum = aRef.calc.summary, bSum = bCalc.summary;
    const aBk = aSum.breakdown, bBk = bSum.breakdown;
    const aIr = aSum.internal_ratio || {}, bIr = bSum.internal_ratio || {};

    const vRep = st.vendor_replaces || {};
    const vEdits = st.virtual_vendor_edits || {};
    const swaps = st.swaps || {};
    const aiCuts = st.ai_cuts || {};
    const estMmOv = st.est_mm_overrides || {};
    const ov = s.staff_overrides || {}, vgDeltas = s.vendor_grade_deltas || {}, expOv = s.expense_overrides || {};

    const secCnt = {
      vrep: Object.values(vRep).filter(x => num(x && x.move_mm) > 0).length + Object.values(vEdits).filter(x => x && (x.manual || !PC.isBlank(x.mm) || !PC.isBlank(x.rate))).length,
      swap: Object.values(swaps).filter(x => num(x && x.move_mm) > 0).length,
      ai: Object.values(aiCuts).filter(x => num(x && x.cut_mm) > 0).length + (num(st.ai_license_won) > 0 ? 1 : 0),
      exp: Object.keys(expOv).length + (num(s.expense_pct) || num(s.expense_delta_won) ? 1 : 0),
      rev: Object.keys(estMmOv).length + (num(s.revenue_delta_won) || num(s.revenue_delta_pct) || s.use_estimate_discounts ? 1 : 0),
      direct: Object.keys(ov).length + Object.keys(vgDeltas).length + (num(s.internal_mm_pct) || num(s.external_mm_pct) || num(s.external_rate_pct) ? 1 : 0)
    };
    const totalChanges = secCnt.vrep + secCnt.swap + secCnt.ai + secCnt.exp + secCnt.rev + secCnt.direct
      + (!PC.isBlank(s.target_hurdle_rate) ? 1 : 0) + (!PC.isBlank(s.min_internal_ratio) ? 1 : 0)
      + (Array.isArray(s.virtual_internal) ? s.virtual_internal.length : 0)
      + (Array.isArray(s.virtual_external) ? s.virtual_external.length : 0)
      + (Array.isArray(s.virtual_expenses) ? s.virtual_expenses.length : 0);
    const hasChanges = totalChanges > 0;

    // 델타 포맷 헬퍼 (금융형 ▲/▼)
    const fmtDeltaWon = (d, goodPos) => {
      if (Math.abs(num(d)) < 1) return `<span class="sim-dpill flat">-</span>`;
      const cls = (d > 0) === goodPos ? "up-good" : "up-bad";
      const arr = d > 0 ? "▲" : "▼";
      return `<span class="sim-dpill ${cls}">${arr} ${baseAmt(Math.abs(d), p)}</span>`;
    };
    const fmtDeltaPp = (d, goodPos = true) => {
      if (Math.abs(num(d)) < 0.05) return `<span class="sim-dpill flat">-</span>`;
      const cls = (d > 0) === goodPos ? "up-good" : "up-bad";
      const arr = d > 0 ? "▲" : "▼";
      return `<span class="sim-dpill ${cls}">${arr} ${Math.abs(num(d)).toFixed(1)}%p</span>`;
    };
    const dCls = (val, goodPos) => (!val ? "muted" : (val > 0) === goodPos ? "up-good" : "up-bad");
    const dWonTxt = (val, goodPos) => (!val ? '<span class="muted">-</span>' : `<span class="${dCls(val, goodPos)}">${val > 0 ? "+" : "-"}${baseAmt(Math.abs(val), p)}</span>`);

    // 1) 기존 예전 디자인 복원: 우측 상단 초컴팩트 배너 (.sim-hero-deck, 최소 높이 + 현행→시뮬 & ▲/▼)
    const dRev = PC.pyRound(bSum.revenue - aSum.revenue, 2);
    const dCost = PC.pyRound(bSum.total_cost - aSum.total_cost, 2);
    const dProf = PC.pyRound(bSum.profit - aSum.profit, 2);
    const dMarg = PC.pyRound(bSum.margin_rate - aSum.margin_rate, 2);
    const aIntP = num(aIr.total_mm) > 0 ? (num(aIr.internal_mm) / num(aIr.total_mm)) * 100 : 0;
    const bIntP = num(bIr.total_mm) > 0 ? (num(bIr.internal_mm) / num(bIr.total_mm)) * 100 : 0;
    const dIntP = PC.pyRound(bIntP - aIntP, 2);
    const dIntCost = PC.pyRound(bBk.internal_labor - aBk.internal_labor, 2);
    const dExtCost = PC.pyRound(bBk.external_labor - aBk.external_labor, 2);
    const aExpAll = aBk.general_expense + aBk.internal_overhead + aBk.external_overhead + aBk.custom_cost + (aBk.material || 0);
    const bExpAll = bBk.general_expense + bBk.internal_overhead + bBk.external_overhead + bBk.custom_cost + (bBk.material || 0);
    const dExpAll = PC.pyRound(bExpAll - aExpAll, 2);
    const needCut = num(bSum.hurdle_need_cut);
    const bridgeChip = (lbl, d, goodPos) => `<span class="sim-br-pill">${lbl} <b class="${Math.abs(d) < 1 ? "muted" : ((d > 0) === goodPos ? "up-good" : "up-bad")}">${Math.abs(d) < 1 ? "-" : `${d > 0 ? "+" : "-"}${baseAmt(Math.abs(d), p)}`}</b></span>`;
    const mProgW = bSum.hurdle_rate > 0 ? Math.min(100, Math.max(0, (bSum.margin_rate / bSum.hurdle_rate) * 100)) : 0;
    const rProgW = num(bIr.target) > 0 ? Math.min(100, Math.max(0, (bIntP / num(bIr.target)) * 100)) : Math.min(100, bIntP);

    const kpiBanner = `<div class="sim-hero-deck">
      <div class="sim-hero-row">
        <div class="sim-hero-kpis">
          <div class="sim-hk">
            <div class="sim-hk-lbl"><span>계약 매출</span>${fmtDeltaWon(dRev, true)}</div>
            <div class="sim-hk-val"><b>${baseAmt(bSum.revenue, p)}</b><span class="sim-hk-base">현행 ${baseAmt(aSum.revenue, p)}</span></div>
          </div>
          <div class="sim-hk">
            <div class="sim-hk-lbl"><span>총 원가 (${mmFmt(bIr.total_mm)} MM)</span>${fmtDeltaWon(dCost, false)}</div>
            <div class="sim-hk-val"><b>${baseAmt(bSum.total_cost, p)}</b><span class="sim-hk-base">현행 ${baseAmt(aSum.total_cost, p)}</span></div>
          </div>
          <div class="sim-hk">
            <div class="sim-hk-lbl"><span>예상 이익률 (허들 ${bSum.hurdle_rate.toFixed(1)}%)</span>${fmtDeltaPp(dMarg, true)}</div>
            <div class="sim-hk-val"><b>${bSum.revenue > 0 ? `${bSum.margin_rate.toFixed(1)}%` : "-"}</b><span class="sim-hk-base">현행 ${aSum.revenue > 0 ? `${aSum.margin_rate.toFixed(1)}%` : "-"}</span></div>
            <div class="sim-prog-track"><div class="sim-prog-fill ${bSum.hurdle_met ? "ok" : "bad"}" style="width:${mProgW.toFixed(1)}%"></div></div>
          </div>
          <div class="sim-hk">
            <div class="sim-hk-lbl"><span>내부 비율${num(bIr.target) > 0 ? ` (목표 ${num(bIr.target).toFixed(0)}%)` : ""}</span>${fmtDeltaPp(dIntP, true)}</div>
            <div class="sim-hk-val"><b>${bIntP.toFixed(1)}%</b><span class="sim-hk-base">내 ${mmFmt(bIr.internal_mm)} / 외 ${mmFmt(bIr.external_mm)}</span></div>
            <div class="sim-prog-track"><div class="sim-prog-fill ${num(bIr.target) <= 0 || bIntP >= num(bIr.target) ? "ok" : "warn"}" style="width:${rProgW.toFixed(1)}%"></div></div>
          </div>
        </div>
        ${sb ? "" : `<div class="sim-hero-actions">
          <button type="button" class="btn primary sm" data-act="commitScenario" data-args="[-1]"${hasChanges || bRef.idx >= 0 ? "" : " disabled"} title="시뮬레이션 결과를 직접 시뮬레이션(샌드박스)으로 불러와 각 탭에서 변경 항목을 검토·수정한 뒤 정식 예산에 반영합니다">${icon("save")}직접 시뮬레이션에서 검토 · 반영</button>
          ${btn("시나리오 저장", "saveScenario", [], "sm", "현재 시뮬레이션 결과를 시나리오로 저장합니다", "flag")}
        </div>`}
      </div>
      <div class="sim-bridge-row">
        <span class="sim-br-pill">현행이익 <b>${baseAmt(aSum.profit, p)}</b></span>
        <span class="sim-br-arr">→</span>
        ${bridgeChip("매출", dRev, true)}
        ${bridgeChip("내부", dIntCost, false)}
        ${bridgeChip("외주", dExtCost, false)}
        ${bridgeChip("경비", dExpAll, false)}
        <span class="sim-br-arr">→</span>
        <span class="sim-br-pill end">시뮬이익 <b>${baseAmt(bSum.profit, p)}</b> (${bSum.revenue > 0 ? `${bSum.margin_rate.toFixed(1)}%` : "-"})</span>
        ${bSum.revenue > 0 && bSum.hurdle_rate > 0 ? (bSum.hurdle_met ? `<span class="sim-br-gap ok">허들 달성 (+${bSum.hurdle_gap.toFixed(1)}%p)</span>` : `<span class="sim-br-gap bad">허들 미달 — 원가 ${baseAmt(needCut, p)} 더 줄여야 함</span>`) : ""}
      </div>
    </div>`;

    // 2) 좌측 사이드바 (.sim-side — 기존 Sim_Final_Prototype 구조 그대로 복원)
    const baseExtCost = num(aBk.external_labor);
    const GOALS = [
      {
        id: "margin", label: "이익율 개선", order: ["vrep", "swap", "ai"],
        targetLabel: "목표 이익률", unit: "%", step: 0.5, min: 0, max: 90,
        defVal: Number(Math.max(num(aSum.hurdle_rate), Math.ceil((num(aSum.margin_rate) + 3) * 2) / 2).toFixed(1)),
        curText: `현재 ${num(aSum.margin_rate).toFixed(1)}% · 허들 ${num(aSum.hurdle_rate).toFixed(1)}%`,
        orderText: "<b>추천1</b> 외주 단가 → <b>추천2</b> 내부↔외주 전환 → <b>추천3</b> AI 공수 절감"
      },
      {
        id: "rev", label: "매출 극대화", order: ["rev"],
        targetLabel: "목표 계약 매출", unit: "백만원", step: 5, min: 0, max: 99999,
        defVal: Math.max(1, Math.round((num(aSum.revenue) * 1.1) / 1000000)),
        curText: `현재 ${Math.round(num(aSum.revenue) / 1000000).toLocaleString("ko-KR")}백만원`,
        orderText: "<b>추천1</b> 제안공수 · 매출 조정으로 증액분 반영"
      },
      {
        id: "ratio", label: "자사 투입비율", order: ["swap"],
        targetLabel: "목표 자사 투입비율", unit: "%", step: 1, min: 0, max: 100,
        defVal: Math.min(100, Math.round(aIntP + 10)),
        curText: `현재 ${aIntP.toFixed(1)}% (${mmFmt(aIr.internal_mm)}/${mmFmt(aIr.total_mm)}MM)`,
        orderText: "<b>추천1</b> 외주↔내부 공수 전환으로 비율 일치"
      },
      {
        id: "ai", label: "AI 도입", order: ["ai", "exp"],
        targetLabel: "목표 공수 절감률", unit: "%", step: 1, min: 1, max: 40,
        defVal: 15,
        curText: `현재 총 ${mmFmt(aIr.total_mm)} MM`,
        orderText: "<b>추천1</b> AI 공수 절감 → <b>추천2</b> AI 라이선스 경비 반영"
      },
      {
        id: "vendor", label: "외주업체 조정", order: ["vrep", "swap"],
        targetLabel: "목표 외주비 절감률", unit: "%", step: 1, min: 1, max: 50,
        defVal: 10,
        curText: `현재 ${(baseExtCost / 1000000).toFixed(1)}백만원`,
        orderText: "<b>추천1</b> 저단가 협력사 교체 → <b>추천2</b> 부족분 내부 전환"
      },
      { id: "free", label: "자유 조정", order: [] }
    ];
    const curGoalObj = GOALS.find(g => g.id === activeGoal) || GOALS[0];
    const goalTargets = scCmp.goalTargets || {};
    const curTargetVal = goalTargets[curGoalObj.id] !== undefined && goalTargets[curGoalObj.id] !== "" ? goalTargets[curGoalObj.id] : curGoalObj.defVal;
    const swapClampCnt = Object.keys((funnel.clamps && funnel.clamps.swap) || {}).length;
    const vrepClampCnt = Object.keys((funnel.clamps && funnel.clamps.vrep) || {}).length;
    const LEVER_NAV = [
      { id: "ai",   label: "1. AI 도입 · 공수 절감", sub: "총 공수 축소 + AI 추가 라이선스비", cnt: secCnt.ai, locked: !!sb },
      { id: "swap", label: "2. 내부/외주 비율 조정",  sub: "1단계 잔여 공수 내 내부↔외주 전환",  cnt: secCnt.swap, clamp: swapClampCnt, locked: !!sb },
      { id: "vrep", label: "3. 외주업체 · 단가 조정", sub: "2단계 확정 외주 공수 업체·단가",     cnt: secCnt.vrep, clamp: vrepClampCnt, locked: !!sb },
      { id: "exp",  label: "4. 경비 · 재료비 조정",   sub: "일반·기타경비 · 재료비 독립 조정",   cnt: secCnt.exp, locked: !!sb },
      { id: "rev",  label: "5. 제안공수 · 매출 조정", sub: "견적 공수·할인율·매출 독립 연동",    cnt: secCnt.rev, locked: !!sb }
    ];
    const navBtn = t => {
      const rank = curGoalObj.order.indexOf(t.id) + 1;
      return `<button type="button" class="sim-nav-item${activeTab === t.id ? " active" : ""}${rank > 0 && activeTab !== t.id && !t.locked ? " recommended" : ""}${t.cnt && activeTab !== t.id ? " edited" : ""}" data-act="setSimTab" data-args="${args(t.id)}"${t.locked ? " disabled" : ""}>
      <span class="sim-ni-main"><span class="sim-ni-title">${esc(t.label)}</span><span class="sim-ni-sub">${esc(t.sub)}</span></span>
      <span class="sim-ni-right">${!t.locked && rank > 0 ? `<span class="sim-ni-rec rank-${Math.min(rank, 3)}">추천 ${rank}</span>` : ""}${t.clamp ? `<span class="sim-clamp-tag">자동보정</span>` : ""}${t.cnt ? `<span class="sim-ni-edited">수정중 ${t.cnt}</span>` : ""}</span>
    </button>`;
    };

    const sbNavBtn = `<div class="sim-sb-sep"><span>직접 편집 모드</span></div>` + (sb
      ? `<div class="sim-nav-item sb-active-card" role="status">
          <span class="sim-ni-main"><span class="sim-ni-title">직접 시뮬레이션 진행중</span><span class="sim-ni-sub">상단 [종료]에서 저장·복귀 선택</span></span>
          <span class="sim-ni-right"><span class="tag bad">진행중</span></span>
        </div>`
      : `<button type="button" class="sim-nav-item sim-sb-cta" data-act="startSandbox">
          <span class="sim-ni-main"><span class="sim-ni-title">${icon("sliders", "ic-xs")}직접 시뮬레이션 시작</span><span class="sim-ni-sub">전체 화면 자유 편집 · 원본 보호</span></span>
          <span class="sim-ni-right"><span class="sim-sb-go">시작 →</span></span>
        </button>`);

    const targetBoxHtml = sb ? "" : (activeGoal === "free"
      ? `<div class="sim-free-note">목표값 없이 아래 1~5단계 항목을 직접 선택해 자유롭게 시뮬레이션합니다.</div>`
      : `<div class="sim-target-box">
          <div class="sim-target-top"><span class="sim-target-lbl">${esc(curGoalObj.targetLabel)}</span><span class="sim-target-cur">${esc(curGoalObj.curText)}</span></div>
          <div class="sim-target-inp-wrap"><input type="number" data-sim-goal-target="${esc(curGoalObj.id)}" value="${esc(curTargetVal)}" step="${curGoalObj.step}" min="${curGoalObj.min}" max="${curGoalObj.max}" aria-label="${esc(curGoalObj.targetLabel)}" /><span class="sim-target-unit">${esc(curGoalObj.unit)}</span></div>
          <div class="sim-order-hint">${curGoalObj.orderText}</div>
          <div class="sim-target-acts">
            <button type="button" class="btn primary sm" data-act="runSimGoalSeek">목표 자동 산출</button>
            <button type="button" class="btn sm" data-act="resetSim"${hasChanges ? "" : " disabled"}>초기화</button>
          </div>
        </div>`);

    const sideHtml = `<aside class="sim-side">
      <div class="sim-side-sec">
        <div class="sim-side-lbl"><span>직접 조정 · 비교</span><span class="tag">핵심</span></div>
        <div class="sim-nav-list">
          ${sbNavBtn}
          ${navBtn({ id: "cmp", label: `원가 비교 · 시나리오`, sub: `A vs B 비교 · 저장 ${scList.length}건`, cnt: 0, locked: false })}
        </div>
      </div>
      <div class="sim-side-div"></div>
      <div class="sim-side-sec">
        <div class="sim-side-lbl"><span>시뮬레이션 목표</span><span class="tag">목표 → 역산</span></div>
        <div class="sim-goal-grid">${GOALS.map(g => `<button type="button" class="sim-goal-btn${activeGoal === g.id ? " active" : ""}" data-act="setSimGoal" data-args="${args(g.id)}"${sb ? " disabled" : ""}>${esc(g.label)}</button>`).join("")}</div>
        ${targetBoxHtml}
      </div>
      <div class="sim-side-div"></div>
      <div class="sim-side-sec">
        <div class="sim-side-lbl"><span>조정 항목 선택</span><span class="muted fw-600">순차 · 충돌없음</span></div>
        <div class="sim-nav-list">${LEVER_NAV.map(navBtn).join("")}</div>
      </div>
    </aside>`;

    const secResetBtn = (secId, label) => `${secCnt[secId] ? `<span class="sim-sec-edited">수정중 ${secCnt[secId]}</span>` : ""}<button type="button" class="btn sm" data-act="resetSimSection" data-args="${args(secId)}"${secCnt[secId] ? "" : " disabled"} title="${esc(label)} 영역의 조정 내역만 원래대로 되돌립니다">${icon("reset", "ic-xs")} 원래대로</button>`;

    const baseExt = bRef.baseCalc.details.external_labor || [];
    const baseInt = bRef.baseCalc.details.internal_labor || [];
    const simExt = bCalc.details.external_labor || [];
    const simInt = bCalc.details.internal_labor || [];
    const allRegVendors = [...new Set(((bProj.settings && bProj.settings.vendor_rates) || []).map(v => String(v.vendor || "").trim()).filter(Boolean))];
    const activeBaseVendors = new Set(baseExt.map(r => String(r.vendor || "").trim()).filter(Boolean));
    const intGrades = ((bProj.settings && bProj.settings.internal_grades) || []);
    const extGrades = (bProj.settings && bProj.settings.external_grades) || ["특급", "고급", "중급", "초급"];
    const sysList = (bProj.settings && bProj.settings.systems) || [];
    const findVRate = (vnd, grd) => {
      const hit = ((bProj.settings && bProj.settings.vendor_rates) || []).find(v => String(v.vendor || "").trim() === vnd && String(v.grade || "").trim() === grd);
      return hit ? num(hit.rate) : 0;
    };
    const findIRate = grd => {
      const hit = intGrades.find(g => String(g.grade || "").trim() === grd);
      return hit ? num(hit.rate) : 0;
    };
    const propBadge = (role, lvl) => {
      const r = String(role || "").trim(), l = String(lvl || "").trim();
      if (!r && !l) return `<span class="muted">-</span>`;
      return `${esc(r || "-")}${l ? ` <span class="tag">${esc(l)}</span>` : ""}`;
    };

    // 3) 메인 탭 본문 (전 탭 표준 컬럼 통일: 시스템 | 구분·업체 | 제안 직무·등급 | 직급/기술등급 | 현행 MM | 현행 단가 | [조정] | 증감)
    let mainHtml = "";

    if (activeTab === "vrep") {
      // 시스템 × 업체 × 기술등급 그룹화
      const grpMap = new Map();
      baseExt.forEach((r, i) => {
        const sys = String(r.system || "").trim() || "(미지정)";
        const vnd = String(r.vendor || "").trim() || "(미지정)";
        const grd = String(r.grade || "").trim() || "(미지정)";
        const key = `${sys}|${vnd}|${grd}`;
        if (!grpMap.has(key)) grpMap.set(key, { key, sys, vnd, grd, propRole: r.prop_role || "", propLevel: r.prop_level || "", mm: 0, cost: 0, rate: num(r.applied_rate), people: [] });
        const g = grpMap.get(key);
        g.mm = PC.pyRound(g.mm + num(r.total_mm), 2);
        g.cost = PC.pyRound(g.cost + num(r.total_cost), 2);
        g.people.push({ i, base: r, sim: simExt[i] });
      });

      const grpRows = [...grpMap.values()].map(g => {
        const cfg = vRep[g.key] || {};
        const moveMm = num(cfg.move_mm);
        const defTarget = allRegVendors.find(v => v !== g.vnd) || "__NEW__";
        const tgtV = cfg.target_vendor || defTarget;
        const isNew = tgtV === "__NEW__";
        const isMerge = !isNew && activeBaseVendors.has(tgtV) && baseExt.some(r => (String(r.system || "").trim() || "(미지정)") === g.sys && String(r.vendor || "").trim() === tgtV && (String(r.grade || "").trim() || "(미지정)") === g.grd);
        const effRate = g.mm > 0 ? PC.pyRound(g.cost / g.mm, 0) : g.rate;
        const tgtRate = isNew ? num(cfg.custom_rate || effRate) : (num(cfg.custom_rate) > 0 ? num(cfg.custom_rate) : (findVRate(tgtV, g.grd) || effRate));
        const availMm = funnel.afterSwap && funnel.afterSwap[g.key] !== undefined ? num(funnel.afterSwap[g.key]) : g.mm;
        const clampInfo = funnel.clamps && funnel.clamps.vrep && funnel.clamps.vrep[g.key];
        const effMove = Math.min(moveMm, availMm);
        const deltaCost = effMove > 0 ? PC.pyRound(effMove * (tgtRate - effRate), 0) : 0;
        const isExp = !!expanded[`vrep:${g.key}`];

        const vendorOpts = allRegVendors.filter(v => v !== g.vnd).map(v => `<option value="${esc(v)}"${tgtV === v ? " selected" : ""}>${esc(v)}${activeBaseVendors.has(v) ? " (투입중)" : " (미투입)"}</option>`).join("")
          + `<option value="__NEW__"${isNew ? " selected" : ""}>+ 신규업체 직접입력</option>`;

        const mainTr = `<tr class="${moveMm > 0 ? "sim-row-changed" : ""}">
          <td class="l"><button type="button" class="sim-exp-btn" data-act="toggleSimExpand" data-args="${args(`vrep:${g.key}`)}">${isExp ? icon("chevDown", "ic-xs") : icon("chevRight", "ic-xs")}</button><b>${esc(g.sys)}</b></td>
          <td class="l"><span class="tag ext-tag">외주</span> <b>${esc(g.vnd)}</b> <span class="muted">(${g.people.length}명)</span></td>
          <td class="l">${propBadge(g.propRole, g.propLevel)}</td>
          <td class="c"><span class="tag">${esc(g.grd)}</span></td>
          <td class="num col-base">${mmFmt(g.mm)}</td>
          <td class="num col-base">${won(effRate)}</td>
          <td class="c col-sim"><input type="number" step="0.25" min="0" max="${availMm}" class="sim-num-inp" data-sim-studio="vrep:${esc(g.key)}:move_mm" value="${moveMm || ""}" placeholder="0" title="2단계 후 잔여 외주 공수: ${mmFmt(availMm)} MM">${clampInfo ? `<div class="sim-clamp-tag" title="상위 단계 조정으로 잔여 공수가 ${mmFmt(clampInfo.avail)} MM로 줄어 자동 보정됨">적용 ${mmFmt(clampInfo.applied)}</div>` : (availMm < g.mm ? `<div class="muted fs-xs">잔여 ${mmFmt(availMm)}</div>` : "")}</td>
          <td class="l col-sim">
            <div class="sim-vnd-pick">
              <select class="sim-sel" data-sim-studio="vrep:${esc(g.key)}:target_vendor">${vendorOpts}</select>
              ${isNew ? `<input type="text" class="sim-txt-inp" data-sim-studio="vrep:${esc(g.key)}:custom_vendor_name" value="${esc(cfg.custom_vendor_name || "")}" placeholder="신규업체명">` : ""}
              ${moveMm > 0 ? `<span class="tag ${isMerge ? "ok" : "warn"}">${isMerge ? "기존업체 합산" : "신규 가상행"}</span>` : ""}
            </div>
          </td>
          <td class="num col-sim">${isNew ? `<input type="text" inputmode="decimal" class="sim-money-inp money" data-sim-studio="vrep:${esc(g.key)}:custom_rate" value="${won(tgtRate)}">` : `<b>${won(tgtRate)}</b>`}</td>
          <td class="num">${dWonTxt(deltaCost, false)}</td>
        </tr>`;

        const childTrs = isExp ? g.people.map(x => `<tr class="sim-child-tr">
          <td class="l pl-indent"><span class="muted">└ ${esc(x.base.role || "-")}</span></td>
          <td class="l">${esc(x.base.name || "-")}</td>
          <td class="l">${propBadge(x.base.prop_role, x.base.prop_level)}</td>
          <td class="c">${esc(x.base.grade || "-")}</td>
          <td class="num col-base">${mmFmt(x.base.total_mm)}</td>
          <td class="num col-base">${won(x.base.applied_rate)}</td>
          <td class="num col-sim" colspan="3"><span class="muted">시뮬 MM:</span> <b>${mmFmt(x.sim ? x.sim.total_mm : 0)}</b> <span class="muted">(금액 ${won(x.sim ? x.sim.total_cost : 0)})</span></td>
          <td class="num">${dWonTxt(PC.pyRound((x.sim ? x.sim.total_cost : 0) - x.base.total_cost, 0), false)}</td>
        </tr>`).join("") : "";
        return mainTr + childTrs;
      }).join("");

      // 상단 테이블에 [가상] 미투입/신규 교체 업체 행도 함께 표시하여 공수·단가를 직접 조정 가능하게!
      const virtExtRows = (res.simProject.external_labor || []).map((r, idx) => ({ r, det: simExt[idx], idx })).filter(x => x.r._sim_virtual && x.r._sim_src === "vrep");
      const virtHtml = virtExtRows.map(({ r, det }) => {
        const vKey = r._sim_vkey || `${r.system || "(미지정)"}|${r.vendor}|${r.grade || "(미지정)"}`;
        const curMm = det ? num(det.total_mm) : num(r.target_mm);
        const curRate = det ? num(det.applied_rate) : num(r.custom_rate);
        const curCost = det ? num(det.total_cost) : PC.pyRound(curMm * curRate, 0);
        return `<tr class="sim-virt-tr">
          <td class="l"><b>${esc(r.system || "(미지정)")}</b></td>
          <td class="l"><span class="tag warn">가상 외주</span> <b>${esc(r.vendor)}</b></td>
          <td class="l">${propBadge(r.prop_role, r.prop_level)}</td>
          <td class="c"><span class="tag">${esc(r.grade || "-")}</span></td>
          <td class="num col-base muted">0.00</td>
          <td class="num col-base muted">-</td>
          <td class="c col-sim"><input type="number" step="0.25" min="0" class="sim-num-inp" data-sim-studio="vedit:${esc(vKey)}:mm" value="${mmFmt(curMm)}" aria-label="${esc(r.vendor)} 시뮬 MM"></td>
          <td class="l col-sim"><span class="muted">신규/미투입 업체 — 공수·단가 직접 조정</span> <button type="button" class="btn ghost-danger icon-only sim-mini-del" data-act="delSimVirtualVendor" data-args="${args(vKey)}" title="가상 업체 행 제거">${icon("close", "ic-xs")}</button></td>
          <td class="num col-sim"><input type="text" inputmode="decimal" class="sim-money-inp money" data-sim-studio="vedit:${esc(vKey)}:rate" value="${won(curRate)}" aria-label="${esc(r.vendor)} 단가"></td>
          <td class="num"><span class="up-bad">+${baseAmt(curCost, p)}</span></td>
        </tr>`;
      }).join("");

      mainHtml = `<div class="sim-sec-card">
        <div class="sim-sec-hd">
          <div><h3>3. 외주업체 · 단가 조정</h3><span class="ph-desc">기존 투입업체 선택 시 공수 자동 합산 · 미투입/신규업체 선택 시 아래 [가상 외주] 행이 상단 표에 바로 추가되어 공수·단가 추가 조정 가능</span></div>
          <div class="bar-group">${btn("+ 신규업체 행 추가", "addSimVirtualVendor", [], "sm")}${secResetBtn("vrep", "외주업체 조정")}</div>
        </div>
        <div class="tbl-wrap"><table class="sim-std-tbl">
          <thead><tr>
            <th class="l w-110">시스템</th>
            <th class="l w-170">구분 · 업체</th>
            <th class="l w-130">제안 직무 · 등급</th>
            <th class="w-76">기술등급</th>
            <th class="col-base w-76">현행 MM</th>
            <th class="col-base w-100">현행 단가</th>
            <th class="col-sim w-84">교체/시뮬 MM</th>
            <th class="l col-sim">교체 업체 (기존 투입중 / 미투입 / 신규)</th>
            <th class="col-sim w-110">적용 단가</th>
            <th class="w-110">원가 증감</th>
          </tr></thead>
          <tbody>${grpRows || empty(10, "등록된 외주 인력이 없습니다.")}${virtHtml ? `<tr class="sec-divider"><td colspan="10">교체로 추가된 신규 · 미투입 외주업체 (상단 직접 공수·단가 조정 가능)</td></tr>${virtHtml}` : ""}</tbody>
        </table></div>
      </div>`;
    } else if (activeTab === "swap") {
      const swapGrps = [];
      const addG = (kind, arr) => {
        const m = new Map();
        arr.forEach((r, i) => {
          const sys = String(r.system || "").trim() || "(미지정)";
          const grd = String(r.grade || "").trim() || "(미지정)";
          const key = `${kind}|${sys}|${grd}`;
          if (!m.has(key)) m.set(key, { key, kind, sys, grd, vendor: kind === "ext" ? (r.vendor || "외주") : "내부", propRole: r.prop_role || "", propLevel: r.prop_level || "", mm: 0, cost: 0, cnt: 0 });
          const g = m.get(key);
          g.mm = PC.pyRound(g.mm + num(r.total_mm), 2);
          g.cost = PC.pyRound(g.cost + num(r.total_cost), 2);
          g.cnt += 1;
        });
        m.forEach(v => swapGrps.push(v));
      };
      addG("ext", baseExt);
      addG("int", baseInt);

      const rowsHtml = swapGrps.map(g => {
        const cfg = swaps[g.key] || {};
        const moveMm = num(cfg.move_mm);
        const effRate = g.mm > 0 ? PC.pyRound(g.cost / g.mm, 0) : 0;
        if (g.kind === "ext") {
          const tgtG = cfg.target_grade || (intGrades[0] ? intGrades[0].grade : "과장");
          const tgtR = !PC.isBlank(cfg.target_rate) ? num(cfg.target_rate) : findIRate(tgtG);
          const diff = moveMm > 0 ? PC.pyRound(moveMm * (tgtR - effRate), 0) : 0;
          return `<tr class="${moveMm > 0 ? "sim-row-changed" : ""}">
            <td class="l"><b>${esc(g.sys)}</b></td>
            <td class="l"><span class="tag ext-tag">외주→내부</span> ${esc(g.vendor)} <span class="muted">(${g.cnt}명)</span></td>
            <td class="l">${propBadge(g.propRole, g.propLevel)}</td>
            <td class="c"><span class="tag">${esc(g.grd)}</span></td>
            <td class="num col-base">${mmFmt(g.mm)}</td>
            <td class="num col-base">${won(effRate)}</td>
            <td class="c col-sim"><input type="number" step="0.25" min="0" max="${funnel.afterAi && funnel.afterAi[g.key] !== undefined ? num(funnel.afterAi[g.key]) : g.mm}" class="sim-num-inp" data-sim-studio="swap:${esc(g.key)}:move_mm" value="${moveMm || ""}" placeholder="0">${funnel.clamps && funnel.clamps.swap && funnel.clamps.swap[g.key] ? `<div class="sim-clamp-tag">적용 ${mmFmt(funnel.clamps.swap[g.key].applied)}</div>` : (funnel.afterAi && funnel.afterAi[g.key] !== undefined && num(funnel.afterAi[g.key]) < g.mm ? `<div class="muted fs-xs">잔여 ${mmFmt(funnel.afterAi[g.key])}</div>` : "")}</td>
            <td class="l col-sim"><select class="sim-sel" data-sim-studio="swap:${esc(g.key)}:target_grade">${intGrades.map(ig => `<option value="${esc(ig.grade)}"${tgtG === ig.grade ? " selected" : ""}>${esc(ig.grade)} (${won(ig.rate)})</option>`).join("")}</select></td>
            <td class="num col-sim"><b>${won(tgtR)}</b></td>
            <td class="num">${dWonTxt(diff, false)}</td>
          </tr>`;
        }
        const tgtV = cfg.target_vendor || allRegVendors[0] || "대체협력사";
        const tgtG = cfg.target_grade || extGrades[0] || "고급";
        const tgtR = !PC.isBlank(cfg.target_rate) ? num(cfg.target_rate) : (findVRate(tgtV, tgtG) || 9000000);
        const diff = moveMm > 0 ? PC.pyRound(moveMm * (tgtR - effRate), 0) : 0;
        return `<tr class="${moveMm > 0 ? "sim-row-changed" : ""}">
          <td class="l"><b>${esc(g.sys)}</b></td>
          <td class="l"><span class="tag int-tag">내부→외주</span> 내부 <span class="muted">(${g.cnt}명)</span></td>
          <td class="l">${propBadge(g.propRole, g.propLevel)}</td>
          <td class="c"><span class="tag">${esc(g.grd)}</span></td>
          <td class="num col-base">${mmFmt(g.mm)}</td>
          <td class="num col-base">${won(effRate)}</td>
          <td class="c col-sim"><input type="number" step="0.25" min="0" max="${funnel.afterAi && funnel.afterAi[g.key] !== undefined ? num(funnel.afterAi[g.key]) : g.mm}" class="sim-num-inp" data-sim-studio="swap:${esc(g.key)}:move_mm" value="${moveMm || ""}" placeholder="0">${funnel.clamps && funnel.clamps.swap && funnel.clamps.swap[g.key] ? `<div class="sim-clamp-tag">적용 ${mmFmt(funnel.clamps.swap[g.key].applied)}</div>` : (funnel.afterAi && funnel.afterAi[g.key] !== undefined && num(funnel.afterAi[g.key]) < g.mm ? `<div class="muted fs-xs">잔여 ${mmFmt(funnel.afterAi[g.key])}</div>` : "")}</td>
          <td class="l col-sim"><div class="sim-vnd-pick">
            <select class="sim-sel w-116" data-sim-studio="swap:${esc(g.key)}:target_vendor">${allRegVendors.map(v => `<option value="${esc(v)}"${tgtV === v ? " selected" : ""}>${esc(v)}</option>`).join("")}</select>
            <select class="sim-sel w-76" data-sim-studio="swap:${esc(g.key)}:target_grade">${extGrades.map(eg => `<option value="${esc(eg)}"${tgtG === eg ? " selected" : ""}>${esc(eg)}</option>`).join("")}</select>
          </div></td>
          <td class="num col-sim"><b>${won(tgtR)}</b></td>
          <td class="num">${dWonTxt(diff, false)}</td>
        </tr>`;
      }).join("");

      mainHtml = `<div class="sim-sec-card">
        <div class="sim-sec-hd">
          <div><h3>2. 내부/외주 비율 조정 (양방향)</h3><span class="ph-desc">제안등급은 동일하게 유지하면서 외주→내부(${intGrades.length}단계 직급) 또는 내부→외주 전환 시뮬레이션</span></div>
          <div class="bar-group">${secResetBtn("swap", "내부/외주 비율 조정")}</div>
        </div>
        <div class="tbl-wrap"><table class="sim-std-tbl">
          <thead><tr>
            <th class="l w-110">시스템</th>
            <th class="l w-170">치환 방향 · 소속</th>
            <th class="l w-130">제안 직무 · 등급</th>
            <th class="w-84">현행 등급</th>
            <th class="col-base w-76">현행 MM</th>
            <th class="col-base w-100">현행 단가</th>
            <th class="col-sim w-84">전환 MM</th>
            <th class="l col-sim">투입 대상 (내부 직급 / 외주 업체·등급)</th>
            <th class="col-sim w-104">전환 단가</th>
            <th class="w-110">원가 증감</th>
          </tr></thead>
          <tbody>${rowsHtml || empty(10, "등록된 인력이 없습니다.")}</tbody>
        </table></div>
      </div>`;
    } else if (activeTab === "ai") {
      const aiGrps = [];
      const addA = (kind, arr) => {
        const m = new Map();
        arr.forEach(r => {
          const sys = String(r.system || "").trim() || "(미지정)";
          const grd = String(r.grade || "").trim() || "(미지정)";
          const key = `${kind}|${sys}|${grd}`;
          if (!m.has(key)) m.set(key, { key, kind, sys, grd, propRole: r.prop_role || "", propLevel: r.prop_level || "", mm: 0, cost: 0, cnt: 0 });
          const g = m.get(key);
          g.mm = PC.pyRound(g.mm + num(r.total_mm), 2);
          g.cost = PC.pyRound(g.cost + num(r.total_cost), 2);
          g.cnt += 1;
        });
        m.forEach(v => aiGrps.push(v));
      };
      addA("int", baseInt);
      addA("ext", baseExt);

      const aiRows = aiGrps.map(g => {
        const cutMm = num((aiCuts[g.key] || {}).cut_mm);
        const effRate = g.mm > 0 ? PC.pyRound(g.cost / g.mm, 0) : 0;
        const diff = cutMm > 0 ? -PC.pyRound(cutMm * effRate, 0) : 0;
        return `<tr class="${cutMm > 0 ? "sim-row-changed" : ""}">
          <td class="l"><b>${esc(g.sys)}</b></td>
          <td class="l"><span class="tag ${g.kind === "int" ? "int-tag" : "ext-tag"}">${g.kind === "int" ? "내부" : "외주"}</span> <span class="muted">${g.cnt}명</span></td>
          <td class="l">${propBadge(g.propRole, g.propLevel)}</td>
          <td class="c"><span class="tag">${esc(g.grd)}</span></td>
          <td class="num col-base">${mmFmt(g.mm)}</td>
          <td class="num col-base">${won(effRate)}</td>
          <td class="c col-sim"><input type="number" step="0.25" min="0" max="${g.mm}" class="sim-num-inp" data-sim-studio="ai:${esc(g.key)}:cut_mm" value="${cutMm || ""}" placeholder="0"></td>
          <td class="num col-sim"><b>${mmFmt(Math.max(0, g.mm - cutMm))}</b></td>
          <td class="num">${dWonTxt(diff, false)}</td>
        </tr>`;
      }).join("");

      const AI_LIC_RE = /AI.*(라이선스|툴|도구|구독)|라이선스.*AI/i;
      const existAiLic = [];
      [["materials", "재료비"], ["general_expenses", "일반경비"], ["custom_costs", "기타경비"]].forEach(([k, catLbl]) => {
        ((bRef.baseCalc && bRef.baseCalc.details && bRef.baseCalc.details[k]) || []).forEach(r => {
          const nm = String(r.name || r.item_name || r.content || r.category || "").trim();
          if (nm && AI_LIC_RE.test(nm) && num(r.total_cost) > 0) existAiLic.push({ cat: catLbl, name: nm, cost: num(r.total_cost) });
        });
      });
      const aiExistBanner = existAiLic.length
        ? `<div class="sim-seek-banner warn sim-ai-exist-banner"><div><b>기존 AI 라이선스 항목 감지: ${existAiLic.map(x => `[${esc(x.cat)}] ${esc(x.name)} (${won(x.cost)}원)`).join(", ")}</b><span>우측 <b>AI 추가 라이선스비</b>는 기존 항목과 별도로 <b>[가상] AI 추가 라이선스비</b>로 분리 계산됩니다. 정식 예산 반영 후 기존 AI 라이선스 항목과 계정 통합을 권장합니다.</span></div></div>`
        : "";
      mainHtml = `<div class="sim-sec-card">
        <div class="sim-sec-hd">
          <div><h3>1. AI 도입 · 공수 절감</h3><span class="ph-desc">업무(시스템) × 내/외부 × 등급별로 절감 MM을 지정하고 AI 추가 라이선스 비용을 함께 반영</span></div>
          <div class="bar-group">
            <label class="sim-inline-field"><span>AI 추가 라이선스비</span><input type="text" inputmode="decimal" class="sim-money-inp money" data-sim-studio="ai_lic" value="${num(st.ai_license_won) ? won(st.ai_license_won) : ""}" placeholder="0"></label>
            ${secResetBtn("ai", "AI 도입")}
          </div>
        </div>
        ${aiExistBanner}
        <div class="tbl-wrap"><table class="sim-std-tbl">
          <thead><tr>
            <th class="l w-110">시스템</th>
            <th class="l w-120">구분 · 인원</th>
            <th class="l w-140">제안 직무 · 등급</th>
            <th class="w-90">직급/기술등급</th>
            <th class="col-base w-84">현행 MM</th>
            <th class="col-base w-104">현행 단가</th>
            <th class="col-sim w-96">절감 MM</th>
            <th class="col-sim w-96">조정 후 MM</th>
            <th class="w-116">원가 절감액</th>
          </tr></thead>
          <tbody>${aiRows || empty(9, "등록된 인력이 없습니다.")}</tbody>
        </table></div>
      </div>`;
    } else if (activeTab === "exp") {
      const expRows = [
        ...(bRef.baseCalc.details.general_expenses || []).map((r, i) => ({ kind: "general_expenses", kLabel: "일반경비", i, base: r, sim: (bCalc.details.general_expenses || [])[i] })),
        ...(bRef.baseCalc.details.custom_costs || []).map((r, i) => ({ kind: "custom_costs", kLabel: "기타경비", i, base: r, sim: (bCalc.details.custom_costs || [])[i] })),
        ...(bRef.baseCalc.details.materials || []).map((r, i) => ({ kind: "materials", kLabel: "재료비", i, base: r, sim: (bCalc.details.materials || [])[i] }))
      ].map(x => {
        const isPct = x.base.dist_mode === "pct_revenue" || x.base.dist_mode === "pct_cost";
        const diff = PC.pyRound((x.sim ? x.sim.total_cost : 0) - x.base.total_cost, 2);
        const mod = expOv[`${x.kind}:${x.i}`] !== undefined;
        return `<tr class="${mod || diff ? "sim-row-changed" : ""}">
          <td class="c"><span class="tag">${x.kLabel}</span></td>
          <td class="l"><b>${esc(x.base.name || [x.base.category, x.base.content].filter(Boolean).join(" · ") || "-")}</b>${isPct ? ` <span class="muted">(${x.base.dist_mode === "pct_revenue" ? "매출" : "직접원가"} ${x.base.rate_input || 0}%)</span>` : ""}</td>
          <td class="num col-base">${won(x.base.total_cost)}</td>
          <td class="c col-sim">${isPct ? '<span class="muted">자동 연동</span>' : `<div class="sim-inp-grp"><input type="text" inputmode="decimal" class="sim-money-inp money" data-sim-exp="${x.kind}:${x.i}" value="${esc(won(x.sim ? x.sim.total_cost : 0))}">${mod ? `<button type="button" class="btn sim-row-reset" data-act="resetSimExp" data-args="${args(x.kind, x.i)}" title="원래대로">${icon("reset", "ic-xs")}</button>` : ""}</div>`}</td>
          <td class="num col-sim"><b>${won(x.sim ? x.sim.total_cost : 0)}</b></td>
          <td class="num">${dWonTxt(diff, false)}</td>
        </tr>`;
      }).join("");

      const mmOvStore = (p.mm_overhead_overrides && typeof p.mm_overhead_overrides === "object") ? p.mm_overhead_overrides : {};
      const mmOvMonths = (bRef.baseCalc.months || []);
      const mmOvCnt = Object.values(mmOvStore).reduce((acc, mMap) => acc + mmOvMonths.filter(m => mMap && !PC.isBlank(mMap[m])).length, 0);
      const mmOvNotice = mmOvCnt ? `<div class="emp-notes"><span>${icon("info")}인비례 경비 수기 조정 ${mmOvCnt}개월은 공수 변동 시뮬레이션과 무관하게 고정 금액으로 반영됩니다.</span></div>` : "";
      mainHtml = `<div class="sim-sec-card">
        <div class="sim-sec-hd">
          <div><h3>4. 경비 · 재료비 조정</h3><span class="ph-desc">일반·기타경비 및 재료비 직접 수정 또는 일괄 증감 (%) — 1단계 AI 추가 라이선스비는 제외, 비율 예비비는 자동 재계산</span></div>
          <div class="bar-group">
            <div class="sim-qchips">${[-20, -10, -5, 0, 10].map(pct => `<button type="button" class="sim-qchip${num(s.expense_pct) === pct ? " active" : ""}" data-act="simExpPct" data-args="${args(pct)}">${pct > 0 ? `+${pct}%` : `${pct}%`}</button>`).join("")}</div>
            ${secResetBtn("exp", "경비 조정")}
          </div>
        </div>
        ${mmOvNotice}
        <div class="tbl-wrap"><table class="sim-std-tbl">
          <thead><tr><th class="w-96">구분</th><th class="l">계정 / 항목명</th><th class="col-base w-124">현행 금액</th><th class="col-sim w-150">시뮬레이션 금액</th><th class="col-sim w-124">조정 후 금액</th><th class="w-120">원가 증감</th></tr></thead>
          <tbody>${expRows || empty(6, "등록된 경비 항목이 없습니다.")}</tbody>
        </table></div>
      </div>`;
    } else if (activeTab === "rev") {
      const bEst = bRef.baseCalc.estimate, simEst = bCalc.estimate;
      const curStage = s.est_stage || bEst.apply_stage || "purchase";
      const estItems = (bProj.estimate && bProj.estimate.items) || [];
      const estRows = estItems.map((it, idx) => {
        const baseQ = num(it.qty);
        const simQ = !PC.isBlank(estMmOv[idx]) ? num(estMmOv[idx]) : baseQ;
        const unitP = (bEst.items && bEst.items[idx]) ? num(bEst.items[idx].unit_price) : num(it.unit_price);
        const baseAmtIt = PC.pyRound(baseQ * unitP, 0);
        const simAmtIt = PC.pyRound(simQ * unitP, 0);
        const diffIt = simAmtIt - baseAmtIt;
        return `<tr class="${diffIt ? "sim-row-changed" : ""}">
          <td class="l"><b>${esc(it.item_name || it.role || "-")}</b></td>
          <td class="l">${propBadge(it.role || it.item_name, it.level || it.spec)}</td>
          <td class="num col-base">${mmFmt(baseQ)}</td>
          <td class="num col-base">${won(unitP)}</td>
          <td class="c col-sim"><input type="number" step="0.25" min="0" class="sim-num-inp" data-sim-studio="est_mm:${idx}" value="${mmFmt(simQ)}"></td>
          <td class="num col-sim"><b>${won(simAmtIt)}</b></td>
          <td class="num">${dWonTxt(diffIt, true)}</td>
        </tr>`;
      }).join("");

      mainHtml = `<div class="sim-sec-card">
        <div class="sim-sec-hd">
          <div><h3>5. 제안공수 · 계약 매출 조정</h3><span class="ph-desc">제안 직무·등급별 공수(MM) 및 견적 할인율 조정 시 계약 매출 자동 연동</span></div>
          <div class="bar-group">
            <label class="sim-inline-field"><span>PR할인</span><input type="number" step="0.5" class="sim-num-inp w-64" data-sim-bind="est_discount1" value="${esc(!PC.isBlank(s.est_discount1) ? s.est_discount1 : num(bEst.discount_rate))}"><span>%</span></label>
            <label class="sim-inline-field"><span>구매할인</span><input type="number" step="0.5" class="sim-num-inp w-64" data-sim-bind="est_discount2" value="${esc(!PC.isBlank(s.est_discount2) ? s.est_discount2 : num(bEst.discount2_rate))}"><span>%</span></label>
            <label class="sim-inline-field"><span>직접증감</span><input type="text" inputmode="decimal" class="sim-money-inp money" data-sim-bind="revenue_delta_won" value="${num(s.revenue_delta_won) ? won(s.revenue_delta_won) : ""}" placeholder="0"></label>
            ${secResetBtn("rev", "제안공수·매출")}
          </div>
        </div>
        ${estItems.length ? `<div class="tbl-wrap"><table class="sim-std-tbl">
          <thead><tr>
            <th class="l">품목 / 역할</th>
            <th class="l w-160">제안 직무 · 등급</th>
            <th class="col-base w-84">현행 MM</th>
            <th class="col-base w-110">제안 단가</th>
            <th class="col-sim w-96">시뮬 MM</th>
            <th class="col-sim w-124">시뮬 견적가</th>
            <th class="w-120">매출 증감</th>
          </tr></thead>
          <tbody>${estRows}</tbody>
        </table></div>` : `<div class="sim-empty-box">등록된 견적서 품목이 없습니다. 상단 [직접증감] 입력칸으로 계약 매출을 조정하거나 [견적서] 탭에서 품목을 등록하세요.</div>`}
      </div>`;
    } else if (activeTab === "direct") {
      // 하→상 개별 인력 직접 조정 (표준 컬럼 통일)
      const allStaffRows = [
        ...baseInt.map((r, i) => ({ kind: "internal_labor", kLabel: "내부", i, base: r, sim: simInt[i] })),
        ...baseExt.map((r, i) => ({ kind: "external_labor", kLabel: "외주", i, base: r, sim: simExt[i] }))
      ].map(x => {
        const o = ov[`${x.kind}:${x.i}`] || {};
        const mod = Object.keys(o).length > 0;
        const baseRate = x.base.total_mm > 0 ? PC.pyRound(x.base.total_cost / x.base.total_mm, 0) : num(x.base.applied_rate);
        const simCost = x.sim ? num(x.sim.total_cost) : 0;
        const simMm = x.sim ? num(x.sim.total_mm) : 0;
        const diff = PC.pyRound(simCost - x.base.total_cost, 0);
        return `<tr class="${mod || diff ? "sim-row-changed" : ""}">
          <td class="l"><b>${esc(x.base.system || "-")}</b></td>
          <td class="l"><span class="tag ${x.kind === "internal_labor" ? "int-tag" : "ext-tag"}">${x.kLabel}</span> <b>${esc(x.base.name || "-")}</b>${x.kind === "external_labor" ? ` <span class="muted">(${esc(x.base.vendor || "-")})</span>` : ""}</td>
          <td class="l">${propBadge(x.base.prop_role, x.base.prop_level)}</td>
          <td class="c"><span class="tag">${esc(x.base.grade || "-")}</span></td>
          <td class="num col-base">${mmFmt(x.base.total_mm)}</td>
          <td class="num col-base">${won(baseRate)}</td>
          <td class="c col-sim"><input type="number" step="0.25" min="0" class="sim-num-inp" data-sim-staff="${x.kind}:${x.i}:target_mm" value="${mmFmt(!PC.isBlank(o.target_mm) ? o.target_mm : simMm)}"></td>
          <td class="num col-sim">${x.kind === "external_labor" ? `<input type="text" inputmode="decimal" class="sim-money-inp money" data-sim-staff="${x.kind}:${x.i}:rate" value="${!PC.isBlank(o.rate) ? won(o.rate) : ""}" placeholder="${won(baseRate)}">` : `<span class="muted">고정</span>`}</td>
          <td class="num">${dWonTxt(diff, false)}${mod ? ` <button type="button" class="btn sim-row-reset" data-act="resetSimStaff" data-args="${args(x.kind, x.i)}" title="원래대로">${icon("reset", "ic-xs")}</button>` : ""}</td>
        </tr>`;
      }).join("");

      mainHtml = `<div class="sim-sec-card">
        <div class="sim-sec-hd">
          <div><h3>직접 시뮬레이션 (개별 인력 공수·단가 조정)</h3><span class="ph-desc">목적 프리셋 없이 개별 인력의 공수(MM)와 외주 단가를 직접 수정해 상단 원가·이익률에 실시간 반영</span></div>
          <div class="bar-group">${secResetBtn("direct", "직접 시뮬레이션")}</div>
        </div>
        <div class="tbl-wrap"><table class="sim-std-tbl">
          <thead><tr>
            <th class="l w-110">시스템</th>
            <th class="l w-185">구분 · 성명 (업체)</th>
            <th class="l w-130">제안 직무 · 등급</th>
            <th class="w-84">직급/기술등급</th>
            <th class="col-base w-76">현행 MM</th>
            <th class="col-base w-100">현행 단가</th>
            <th class="col-sim w-88">시뮬 MM</th>
            <th class="col-sim w-110">시뮬 단가</th>
            <th class="w-120">원가 증감</th>
          </tr></thead>
          <tbody>${allStaffRows || empty(9, "등록된 인력이 없습니다.")}</tbody>
        </table></div>
      </div>`;
    } else {
      // 원가 구성 비교 (A vs B) + 저장된 시나리오 관리
      const optA = [
        `<option value="now"${aRef.key === "now" ? " selected" : ""}>현재 정식 예산</option>`,
        ...verList.map(v => `<option value="ver:${v.no}"${aRef.key === `ver:${v.no}` ? " selected" : ""}>버전 V${v.no}. ${esc(v.name)}</option>`),
        ...scList.map(x => `<option value="sc:${x.no}"${aRef.key === `sc:${x.no}` ? " selected" : ""}>시나리오 ${x.no}. ${esc(x.name)}</option>`)
      ].join("");
      const optB = [
        `<option value="draft"${bRef.key === "draft" ? " selected" : ""}>임시 시뮬레이션</option>`,
        ...scList.map(x => `<option value="sc:${x.no}"${bRef.key === `sc:${x.no}` ? " selected" : ""}>시나리오 ${x.no}. ${esc(x.name)}</option>`)
      ].join("");
      const simOpen = (ctx.compOpen && ctx.compOpen.sim) || {};
      const sumRows = renderTopDownCmpRows(p, aRef.calc, bCalc, cmp, simOpen, "sim", true, s, null, "");
      const scRows = scList.map((x, i) => {
        const xs = scCalcAt(i).summary;
        const isB = bRef.key === `sc:${x.no}`;
        return `<tr${isB ? ' class="sim-row-changed"' : ""}><td class="c">${x.no}</td>
          <td class="l">${inp(`scenarios.${i}.name`, x.name, { cls: "w-md", label: "시나리오명" })}</td>
          <td class="nowrap">${esc(x.saved_at || "")}</td>
          <td class="num">${won(xs.revenue)}</td><td class="num">${won(xs.total_cost)}</td>
          <td class="num">${xs.margin_rate.toFixed(1)}% <span class="tag ${xs.hurdle_met ? "ok" : "bad"}">${xs.hurdle_met ? "달성" : "미달"}</span></td>
          <td class="nowrap">${sb ? '<span class="muted fs-xs">샌드박스 중 잠금</span>' : btn(isB ? "편집 중" : "열기", "setSimCompare", ["b", `sc:${x.no}`], isB ? "primary sm" : "sm") + btn("검토 · 반영", "commitScenario", [i], "sm", "직접 시뮬레이션(샌드박스)으로 불러와 변경 항목을 검토한 뒤 정식 예산에 반영") + btn("", "removeScenario", [i], "ghost-danger icon-only", "삭제", "trash")}</td></tr>`;
      }).join("");
      const sbJumpBar = sb ? (() => {
        const cInt = sandboxDiffSet("internal_labor", p, sb).size;
        const cExt = sandboxDiffSet("external_labor", p, sb).size;
        const cExp = sandboxDiffSet("general_expenses", p, sb).size + sandboxDiffSet("materials", p, sb).size + sandboxDiffSet("custom_costs", p, sb).size;
        return `<div class="sb-jump-bar">
          <span class="sb-jump-lbl">변경 항목 바로가기</span>
          <button type="button" class="btn sm sb-jump-btn${cInt ? " has-diff" : ""}" data-act="showTab" data-args="${args("internal")}">내부 인력 (${cInt}건)</button>
          <button type="button" class="btn sm sb-jump-btn${cExt ? " has-diff" : ""}" data-act="showTab" data-args="${args("external")}">외주 인력 (${cExt}건)</button>
          <button type="button" class="btn sm sb-jump-btn${cExp ? " has-diff" : ""}" data-act="showTab" data-args="${args("expense")}">경비·재료비 (${cExp}건)</button>
        </div>`;
      })() : "";
      const sbBanner = sb ? `<div class="sb-lock-banner"><span><b>직접 시뮬레이션(샌드박스) 진행 중</b>${sb.sourceLabel ? ` · 불러온 안: <b>${esc(sb.sourceLabel)}</b>` : ""} — 각 탭에서 변경 항목을 검토·수정한 뒤 상단 <b>[종료]</b>에서 시나리오 저장·원본 복귀·정식 예산 반영을 선택하세요.</span>${sbJumpBar}</div>` : "";
      mainHtml = sbBanner + `<div class="sim-sec-card">
        <div class="sim-sec-hd">
          <div><h3>원가 구성 비교 (A vs B) · 시나리오</h3><span class="ph-desc">${sb ? "시뮬레이션 시작 전 원본(A)과 현재 샌드박스 작업본(B)의 실시간 비교" : "버전 비교와 동일한 1줄 정렬 원가 구조표로 기준(A)과 시뮬레이션(B) 비교"}</span></div>
          <div class="bar-group">
            <label class="sim-inline-field"><span>기준 A</span><select data-change-act="setSimCompare" data-key="a">${optA}</select></label>
            <label class="sim-inline-field"><span>대상 B</span><select data-change-act="setSimCompare" data-key="b">${optB}</select></label>
          </div>
        </div>
        <div class="tbl-wrap"><table class="sim-sum-tbl">
          <thead><tr><th class="l">항목</th><th class="col-base sim-val-col">기준 A (${esc(aRef.name)})</th><th class="col-sim sim-val-col" colspan="2">대상 B (${esc(bRef.name)})</th><th class="sim-diff-col">차이 (B − A)</th></tr></thead>
          <tbody>${sumRows}</tbody>
        </table></div>
        <div class="mt-12">
          <div class="sim-sec-hd mb-6"><h3>저장된 시나리오 (${scList.length})</h3></div>
          <div class="tbl-wrap"><table class="ver-list"><thead><tr><th>#</th><th class="l">시나리오명</th><th>저장 일시</th><th>매출</th><th>원가</th><th>이익률</th><th></th></tr></thead><tbody>${scRows || empty(7, "저장된 시나리오가 없습니다.")}</tbody></table></div>
        </div>
      </div>`;
    }

    // 4) 하단 누적 시뮬레이션 상세 내역 (변경 행 · 기존업체 합산 · [가상] 신규 행 실시간 통합)
    const detailItems = [];
    simInt.forEach((sr, i) => {
      const br = baseInt[i];
      const raw = (res.simProject.internal_labor || [])[i] || {};
      const isVirt = !!raw._sim_virtual;
      const dMm = PC.pyRound(num(sr.total_mm) - (br ? num(br.total_mm) : 0), 2);
      const dC = PC.pyRound(num(sr.total_cost) - (br ? num(br.total_cost) : 0), 0);
      if (isVirt || Math.abs(dMm) >= 0.005 || Math.abs(dC) >= 1) {
        detailItems.push({ sys: sr.system || "-", badge: isVirt ? "가상 내부" : "내부 변경", badgeCls: isVirt ? "warn" : "int-tag", name: sr.name || "-", prop: propBadge(sr.prop_role, sr.prop_level), grade: sr.grade || "-", baseMm: br ? num(br.total_mm) : 0, simMm: num(sr.total_mm), rate: num(sr.applied_rate), diff: dC, isVirt });
      }
    });
    simExt.forEach((sr, i) => {
      const br = baseExt[i];
      const raw = (res.simProject.external_labor || [])[i] || {};
      const isVirt = !!raw._sim_virtual;
      const isMerged = num(raw._sim_merged_mm) > 0;
      const dMm = PC.pyRound(num(sr.total_mm) - (br ? num(br.total_mm) : 0), 2);
      const dC = PC.pyRound(num(sr.total_cost) - (br ? num(br.total_cost) : 0), 0);
      if (isVirt || isMerged || Math.abs(dMm) >= 0.005 || Math.abs(dC) >= 1) {
        detailItems.push({ sys: sr.system || "-", badge: isVirt ? "가상 외주" : isMerged ? "기존업체 합산" : "외주 변경", badgeCls: isVirt ? "warn" : isMerged ? "ok" : "ext-tag", name: `${sr.name || "-"} (${sr.vendor || "-"})`, prop: propBadge(sr.prop_role, sr.prop_level), grade: sr.grade || "-", baseMm: br ? num(br.total_mm) : 0, simMm: num(sr.total_mm), rate: num(sr.applied_rate), diff: dC, isVirt });
      }
    });
    (bCalc.details.general_expenses || []).forEach((sr, i) => {
      const br = (bRef.baseCalc.details.general_expenses || [])[i];
      const raw = (res.simProject.general_expenses || [])[i] || {};
      const isVirt = !!raw._sim_virtual;
      const dC = PC.pyRound(num(sr.total_cost) - (br ? num(br.total_cost) : 0), 0);
      if (isVirt || Math.abs(dC) >= 1) {
        detailItems.push({ sys: "공통", badge: isVirt ? "가상 경비" : "경비 변경", badgeCls: isVirt ? "warn" : "", name: sr.name || "-", prop: '<span class="muted">-</span>', grade: "경비", baseMm: 0, simMm: 0, rate: 0, diff: dC, isVirt });
      }
    });
    const filteredDetails = detailFilter === "virtual" ? detailItems.filter(x => x.isVirt) : detailItems;
    const detailRowsHtml = filteredDetails.map(it => `<tr class="${it.isVirt ? "sim-virt-tr" : ""}">
      <td class="l"><b>${esc(it.sys)}</b></td>
      <td class="l"><span class="tag ${it.badgeCls}">${esc(it.badge)}</span> <b>${esc(it.name)}</b></td>
      <td class="l">${it.prop}</td>
      <td class="c"><span class="tag">${esc(it.grade)}</span></td>
      <td class="num col-base">${it.grade === "경비" ? "-" : mmFmt(it.baseMm)}</td>
      <td class="num col-sim"><b>${it.grade === "경비" ? "-" : mmFmt(it.simMm)}</b></td>
      <td class="num col-sim">${it.rate ? won(it.rate) : "-"}</td>
      <td class="num">${dWonTxt(it.diff, false)}</td>
    </tr>`).join("");

    const detailPanel = activeTab === "cmp" ? "" : `<div class="sim-sec-card sim-detail-panel">
      <div class="sim-sec-hd">
        <div><h3>누적 시뮬레이션 변경 상세 (${detailItems.length}건)</h3><span class="ph-desc">모든 탭의 변경 행 · 기존업체 합산 · [가상] 신규 행이 실시간 누적 표시됩니다</span></div>
        <div class="bar-group">
          <div class="seg">
            <button type="button" class="seg-btn${detailFilter !== "virtual" ? " active" : ""}" data-act="setSimDetailFilter" data-args="${args("changed")}">변경 전체 (${detailItems.length})</button>
            <button type="button" class="seg-btn${detailFilter === "virtual" ? " active" : ""}" data-act="setSimDetailFilter" data-args="${args("virtual")}">가상 행만 (${detailItems.filter(x => x.isVirt).length})</button>
          </div>
        </div>
      </div>
      <div class="tbl-wrap"><table class="sim-std-tbl">
        <thead><tr>
          <th class="l w-110">시스템</th>
          <th class="l">구분 · 성명 / 항목</th>
          <th class="l w-140">제안 직무 · 등급</th>
          <th class="w-84">등급</th>
          <th class="col-base w-84">현행 MM</th>
          <th class="col-sim w-84">시뮬 MM</th>
          <th class="col-sim w-104">적용 단가</th>
          <th class="w-120">원가 증감</th>
        </tr></thead>
        <tbody>${detailRowsHtml || empty(8, "아직 변경된 시뮬레이션 항목이 없습니다. 위 레버 탭에서 공수·업체·경비를 조정하세요.")}</tbody>
      </table></div>
    </div>`;

    const topActions = `<button type="button" class="btn sm" data-act="resetSim"${hasChanges ? "" : " disabled"} title="모든 탭의 시뮬레이션 조정을 원래대로 되돌립니다">↺ 전체 원래대로${hasChanges ? ` (${totalChanges})` : ""}</button>`;

    const seekBannerHtml = !sb && scCmp.seekBanner ? `<div class="sim-seek-banner ${esc(scCmp.seekBanner.cls || "ok")}"><div class="sim-seek-title">${esc(scCmp.seekBanner.title)}</div><div class="sim-seek-desc">${esc(scCmp.seekBanner.desc)}</div></div>` : "";
    return head("calc", "시뮬레이션", "좌측 목표·조정 항목 선택 → 우측 상단 편집 · 하단 변경 내역 실시간 연동 (정식 예산 반영 전까지 안전 보존)", topActions)
      + `<div class="sim-wrap">${sideHtml}<div class="sim-main">${kpiBanner}${seekBannerHtml}${mainHtml}${detailPanel}</div></div>`;
  }


  V.views.sim = sim;
})(typeof window !== "undefined" ? window : globalThis);
