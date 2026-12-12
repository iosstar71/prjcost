// =============================================================================
// 프로그램 흐름 — 지금 프로젝트 · 입력 반영 · 저장 / 열기 / 지우기 · 폴더 연결
//  자료가 바뀔 때마다 그 자리에서 다시 계산하고 다시 그림 (서버 없음). 저장은 [저장] 또는 Ctrl+S 를 눌러야 기록
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { Calc, Model: M, Store, UI, Views, Xlsx: X, Workbook: W, clone, won, esc, num, safeId } = PC;
  const CFG = PC.CONFIG || {};
  const APP_NAME = CFG.APP_NAME || "IOSTAR-PM Cost", VERSION = CFG.VERSION;
  const FAV_COLOR = CFG.FAV_COLOR || "";
  const FAV_MONO = CFG.FAV_MONO || "";
  PC.VERSION = VERSION;   // 엑셀 00_Export_Meta 에 적음

  const S = {
    master: M.defaultSettings(),   // 폴더의 기준정보 (새 프로젝트 기본값)
    proj: null,
    file: null,                    // projects 폴더 안의 파일 이름 (저장 전이면 null)
    mtime: null,                   // 불러온 때의 파일 수정 시각 (다른 곳에서 바뀌었는지 확인)
    saved: "",                     // 마지막으로 저장 · 불러온 자료 (바뀌었는지 비교)
    calc: null,
    tab: "info",
    list: [],
    past: [], future: [],
    noted: new Set(),
    settingsTab: "rates",          // 기준정보 안의 작은 탭
    stats: { by: "area", scope: "all", phase: 0 },
    olap: { r1: "kind", r2: "area", c1: "q", c2: "month", metric: "mm", scope: "all", mode: "flat", heat: false, collapsed: {} },
    olapSaved: (() => {
      try {
        const raw = localStorage.getItem("prjcost.olapSaved");
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return [
        { name: "영역별 월별 (MM)", r1: "area", r2: "none", c1: "month", c2: "none", metric: "mm" },
        { name: "구분×영역 / 분기×월", r1: "kind", r2: "area", c1: "q", c2: "month", metric: "mm" }
      ];
    })(),
    deptPhase: 0,                   // 부서별 탭의 기간 (0 = 전체, n = n 회차)
    cmp: { a: null, b: 0 },         // 버전 비교: 기준 버전 번호 · 비교 대상 (0 = 지금 화면)
    compOpen: { info: {}, phase: {}, ver: {}, sim: {} },
    phaseHidden: {},
    kpiCollapsed: (() => { try { return localStorage.getItem("prjcost.kpiCollapsed") === "1"; } catch (e) { return false; } })(),
    colGroups: (() => {   // 인력 표 열 묶음 접기/펴기 — 브라우저에 기억
      const def = { internal_labor: { orgRole: true, propMeta: false, rateCols: false, monthlyAmt: false }, external_labor: { orgRole: true, propMeta: false, rateCols: false, monthlyAmt: false } };
      try { const saved = JSON.parse(localStorage.getItem("prjcost.colGroups") || "{}"); Object.keys(def).forEach(k => Object.assign(def[k], saved[k] || {})); } catch (e) {}
      return def;
    })(),
    selRow: { internal_labor: 0, external_labor: 0 },
    syncDismissed: { internal_labor: false, external_labor: false },
    masterChanged: false,
    sandbox: null,
    sbDiffOnly: false,
    simCmp: { a: "now", b: "draft", tab: "cmp", edit: "goal", goal: "margin", goalTargets: {}, seekBanner: null, detailFilter: "changed", expanded: {}, vendor: "", area: "__ALL__", detailInt: false, detailExt: false, showScList: false, showVgCards: false, hideLeft: false },
    sim: { mm_mode: "tail", revenue_delta_pct: 0, revenue_delta_won: 0, use_estimate_discounts: false, est_stage: "", est_discount1: "", est_discount2: "", internal_mm_pct: 0, internal_rate_pct: 0, external_mm_pct: 0, external_rate_pct: 0, expense_pct: 0, expense_delta_won: 0, target_hurdle_rate: "", min_internal_ratio: "", vendor_grade_deltas: {}, staff_overrides: {}, expense_overrides: {}, virtual_internal: [], virtual_external: [], virtual_expenses: [], studio: { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} } }
  };
  const UNDO_KEEP = 100;
  const $ = id => document.getElementById(id);
  S.rev = 0; S.savedRev = 0; S.calcRev = -1;
  const curCalc = () => (S.calc && S.calcRev === S.rev ? S.calc : (S.calc = Calc.calculateProjectCost(S.proj, S.master), S.calcRev = S.rev, S.calc));
  const isDirty = () => S.rev !== S.savedRev;
  const markSaved = () => { S.savedRev = S.rev; S.saved = ""; };
  const emptySim = () => ({ mm_mode: "tail", revenue_delta_pct: 0, revenue_delta_won: 0, use_estimate_discounts: false, est_stage: "", est_discount1: "", est_discount2: "", internal_mm_pct: 0, internal_rate_pct: 0, external_mm_pct: 0, external_rate_pct: 0, expense_pct: 0, expense_delta_won: 0, target_hurdle_rate: "", min_internal_ratio: "", vendor_grade_deltas: {}, staff_overrides: {}, expense_overrides: {}, virtual_internal: [], virtual_external: [], virtual_expenses: [], studio: { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} } });
  // 자료를 바꾸기 직전에 부름 — 일반 편집은 versions·scenarios 제외(경량), 버전/시나리오 변경 시(includeMeta=true) 함께 보존
  const undoSnap = (p, includeMeta) => JSON.stringify(includeMeta ? { _meta: true, proj: p } : { _meta: false, proj: Object.assign({}, p, { versions: undefined, scenarios: undefined }) });
  function restoreUndoSnap(snap) {
    const entry = JSON.parse(snap);
    if (entry && entry._meta) { S.proj = entry.proj; return; }
    const prevVers = S.proj.versions || [], prevScens = S.proj.scenarios || [];
    S.proj = Object.assign(entry.proj || entry, { versions: prevVers, scenarios: prevScens });
  }
  function pushUndo(includeMeta) {
    const cur = undoSnap(S.proj, !!includeMeta);
    if (!S.past.length || S.past[S.past.length - 1].s !== cur) {
      S.past.push({ s: cur, r: S.rev });
      if (S.past.length > UNDO_KEEP) S.past.shift();
    }
    S.future = [];
    S.rev++;
  }
  function undo() {
    if (!S.past.length) return;
    const prev = S.past.pop();
    const isMeta = prev.s.startsWith('{"_meta":true');
    S.future.push({ s: undoSnap(S.proj, isMeta), r: S.rev });
    restoreUndoSnap(prev.s);
    S.rev = prev.r;
    render();
  }
  function redo() {
    if (!S.future.length) return;
    const next = S.future.pop();
    const isMeta = next.s.startsWith('{"_meta":true');
    S.past.push({ s: undoSnap(S.proj, isMeta), r: S.rev });
    restoreUndoSnap(next.s);
    S.rev = next.r;
    render();
  }

  // ---------------- 그리기 ----------------
  const renderTimes = [];
  const FULL_TABS = ["internal", "external", "expense"];
  function render(focusBind) {
    const now = Date.now();
    // 그리기가 그리기를 부르는 반복(몇 ms 간격)만 잡음 — 빠른 입력 · 자동 시험(20ms 간격)은 해당 없음
    while (renderTimes.length && now - renderTimes[0] > 400) renderTimes.shift();
    renderTimes.push(now);
    const storm = renderTimes.length > 40;
    if (storm && !render.warned) { render.warned = true; console.error("[App] render storm — focus restore paused"); UI.toast("화면이 너무 자주 다시 그려져 커서 되돌리기를 잠시 멈췄습니다. 칸을 다시 눌러 주세요.", "error"); setTimeout(() => { render.warned = false; }, 3000); }
    const keep = render.keepCalc && S.calc && S.calcRev === S.rev && S.calcProj === S.proj;
    render.keepCalc = false;
    if (!keep) {
      M.ensureStaffIds(S.proj);   // 새 줄 · 복제 · 붙여넣기 줄에 인력ID, 빈 사번/ID 에 임시 ID
      if (M.ensureRateSnapshots) M.ensureRateSnapshots(S.proj);
      S.calc = Calc.calculateProjectCost(S.proj, S.master);
      S.calcRev = S.rev; S.calcProj = S.proj;
    }
    const focus = storm ? null : focusBind ? { attr: "bind", val: focusBind } : captureFocus();
    renderKpis();
    renderTabs();
    const tab = shownTabs().find(t => t.id === S.tab) || Views.TABS[0];
    $("panel").dataset.view = S.tab === "settings" ? `set-${S.settingsTab}` : S.tab;
    if (!FULL_TABS.includes(S.tab)) S.full = false;
    if (S.full) document.documentElement.dataset.full = "1"; else delete document.documentElement.dataset.full;
    if (PC.VGrid) PC.VGrid.save($("panel"));   // 큰 표: 다시 그린 뒤 같은 스크롤 위치로
    const html = tab.view(S.proj, S.calc, { file: S.file, sub: S.settingsTab, stats: S.stats, olap: S.olap, olapSaved: S.olapSaved, cmp: S.cmp, deptPhase: S.deptPhase, master: S.master, settingsSources: (S.list || []).map(x => x.file).filter(f => f !== S.file).concat(S.settingsFiles || []), empView: S.empView, compactCols: S.compactCols, colGroups: S.colGroups, compOpen: S.compOpen, phaseHidden: S.phaseHidden, selRow: S.selRow, syncDismissed: S.syncDismissed, sim: S.sim, simCmp: S.simCmp, sandbox: S.sandbox, sbDiffOnly: S.sbDiffOnly, expFold: S.tab === "expense" ? expView() : null });
    // 인력 · 경비 탭에서 같은 화면을 다시 그릴 때: 바뀐 부분만 (탭 · 프로젝트 · 넓게 보기가 바뀌면 처음부터)
    const vkey = `${$("panel").dataset.view}|${S.full ? 1 : 0}|${S.proj.project_id || ""}|${S.file || ""}`;
    if (PC.Morph && FULL_TABS.includes(S.tab) && render.vkey === vkey && $("panel").firstChild) PC.Morph.html($("panel"), html);
    else $("panel").innerHTML = html;
    render.vkey = vkey;
    $("panel").querySelectorAll("input.mm-unit-inp, input.mm-ov-inp, input.sim-money-inp").forEach(el => { if (el.value.length > 15) el.style.minWidth = `${el.value.length + 2}ch`; });
    syncSandboxUI();
    renderProjVerBadge();
    const fullBar = FULL_TABS.includes(S.tab) && $("panel").querySelector(".panel-head > .bar-group");
    if (fullBar) fullBar.insertAdjacentHTML("beforeend", S.full
      ? `<button class="btn sm full-btn is-active" data-act="toggleFull" title="원래 화면으로 (Esc)" aria-label="좁게">${PC.icon("wide")}<span>좁게</span></button>`
      : `<button class="btn sm full-btn" data-act="toggleFull" title="상단 요약 · 탭을 가리고 이 화면을 전체 화면으로" aria-label="넓게">${PC.icon("wide")}<span>넓게</span></button>`);
    // 열 너비(기억한 너비 · 경비 월 칸 맞춤)를 모두 넣은 뒤 고정 열 위치를 한 번만 잼 (잴 때마다 화면 배치를 다시 계산)
    let inRender = true;
    PC.Grid.resizable($("panel"), S.tab === "settings" ? `settings.${S.settingsTab}` : S.tab, () => { if (!inRender) PC.Grid.freeze($("panel")); });
    inRender = false;
    if (S.tab === "expense") PC.Grid.alignMonths($("panel"));   // 경비: 표마다 월 칸이 같은 위치에서 시작
    if (PC.VGrid) PC.VGrid.mount($("panel"));   // 큰 표: 너비 · 스크롤 (고정 열을 재기 전에 — 고정 열 표시는 너비를 바꾸지 않음)
    PC.Grid.freeze($("panel"));
    if (PC.DatePicker) PC.DatePicker.close();
    renderSaveState();
    renderUndo();
    restoreFocus(focus);
  }
  // 경비 표 접힘 상태 — 프로그램을 켜 둔 동안 프로젝트마다 기억 (파일을 다시 열면 기본값).
  //  기본값: 처음 [경비] 탭을 열 때 경비 화면이 큰 화면(합계 줄 수 > VGrid.LIMIT)이면 모두 접힘
  //  화면에는 { fold: 표마다 접힘, big: 큰 화면 } 으로 넘김 (큰 화면이면 경비 표도 보이는 줄만 — 판단은 여기 한 곳)
  const expRows = () => (S.proj.general_expenses || []).length + (S.proj.materials || []).length + (S.calc.details.mm_overheads || []).length + (S.proj.custom_costs || []).length;
  const expView = () => ({ fold: expFoldOf(), big: expRows() > PC.VGrid.LIMIT });
  function unfoldExp(list) { const f = S.expFold && S.proj && S.expFold[S.proj.project_id || "_"]; if (f && list in f) f[list] = false; }
  function expFoldOf() {
    const k = S.proj.project_id || "_", m = S.expFold || (S.expFold = {});
    if (!m[k]) {
      const big = expRows() > PC.VGrid.LIMIT;
      m[k] = { general_expenses: big, materials: big, mm_overheads: big, custom_costs: big };
    }
    return m[k];
  }
  function renderUndo() { $("btnUndo").disabled = !S.past.length; $("btnRedo").disabled = !S.future.length; }
  function renderProjVerBadge() {
    const el = $("projVerBadge");
    if (!el || !S.proj) return;
    const vs = S.proj.versions || [];
    if (!vs.length) {
      el.textContent = "초안 · 버전 미저장";
      el.className = "proj-ver-badge draft";
      return;
    }
    const latest = vs.reduce((a, b) => ((b.no || 0) >= (a.no || 0) ? b : a), vs[0]);
    const vKey = `${S.proj.project_id}|${latest.no}|${latest.saved_at || ""}`;
    if (renderProjVerBadge._k !== vKey) { renderProjVerBadge._k = vKey; renderProjVerBadge._s = JSON.stringify(latest.data || {}); }
    const same = JSON.stringify(M.snapshot(S.proj)) === renderProjVerBadge._s;
    el.textContent = same ? `V${latest.no} · ${latest.name}` : `V${latest.no} 기반 · 수정 중`;
    el.className = same ? "proj-ver-badge" : "proj-ver-badge dirty";
  }

  function renderKpis() {
    const p = S.proj, s = S.calc.summary, b = s.breakdown, est = S.calc.estimate;
    const months = S.calc.months || [];
    const intMm = (S.calc.details.internal_labor || []).reduce((t, r) => t + num(r.total_mm), 0);
    const extMm = (S.calc.details.external_labor || []).reduce((t, r) => t + num(r.total_mm), 0);
    const totMm = PC.pyRound(intMm + extMm, 2);
    const pName = String(p.project_name || p.project_id || "이름 없는 프로젝트").trim();
    const pPeriod = (p.start_date && p.end_date) ? `${p.start_date} ~ ${p.end_date} (${months.length}개월)` : `${months.length}개월`;
    const mmTitle = `내부 ${PC.pyRound(intMm, 2).toFixed(2)} MM · 외주 ${PC.pyRound(extMm, 2).toFixed(2)} MM`;
    if ($("kProjName")) {
      $("kProjName").textContent = pName;
      $("kProjName").title = pName;
      $("kProjPeriod").textContent = pPeriod;
      $("kProjPeriod").title = pPeriod;
      $("kProjMm").textContent = `총 ${totMm.toFixed(2)} MM`;
      $("kProjMm").title = mmTitle;
    }
    if ($("ksProjName")) {
      $("ksProjName").textContent = pName;
      $("ksProjName").title = pName;
      $("ksProjMeta").textContent = `${pPeriod} · ${totMm.toFixed(2)} MM`;
      $("ksProjMeta").title = `${pPeriod} · ${mmTitle}`;
    }
    const fxSum = Calc.fxSummary(S.proj, S.calc);
    const baseCur = fxSum.base_currency || "KRW";
    const amt = v => baseCur === "KRW" ? won(v) : PC.fxAmt(v, baseCur);
    $("kRev").textContent = amt(s.revenue);
    $("kRevSub").textContent = est.supply_total > 0 ? `견적 공급가 ${amt(est.supply_total)}${est.revenue_differs ? " · 매출과 다름 (다시 적용)" : est.applied_to_revenue ? " · 매출 적용" : ""}` : "견적 미등록";
    $("kRevSub").classList.toggle("is-warn", !!est.revenue_differs);
    $("kCost").textContent = amt(s.total_cost);
    const labor = b.internal_labor + b.external_labor, exp = b.general_expense + b.internal_overhead + b.external_overhead + b.custom_cost;
    const nonLabor = exp + (b.material || 0);
    if (fxSum.multi_currency) {
      const curParts = Object.entries(fxSum.by_currency).map(([cur, v]) => PC.fxAmt(v, cur));
      $("kCostSub").textContent = `통화별 ${curParts.join(" + ")} · 설정 환율 환산`;
    } else {
      $("kCostSub").textContent = `내부 ${amt(b.internal_labor)} · 외주 ${amt(b.external_labor)}${b.material ? ` · 재료 ${amt(b.material)}` : ""} · 경비 ${amt(exp)}`;
    }
    const mix = $("kMix");
    mix.innerHTML = `<i class="m1"></i><i class="m2"></i><i class="m3"></i>`;
    const tot = s.total_cost || 1;
    [b.internal_labor, b.external_labor, nonLabor].forEach((v, i) => { mix.children[i].style.width = `${Math.max(0, (v / tot) * 100)}%`; });
    mix.title = `인건비 ${amt(labor)} · 재료비·경비 ${amt(nonLabor)}`;
    const marginTxt = s.revenue > 0 ? `${s.margin_rate.toFixed(1)}%` : "-";
    const hurdleTxt = s.revenue > 0 ? `${s.hurdle_gap >= 0 ? "+" : ""}${s.hurdle_gap.toFixed(1)}%p` : "-";
    const hurdleState = s.revenue > 0 ? (s.hurdle_met ? "달성" : "미달") : "매출 미입력";
    const statusCls = s.revenue > 0 ? (s.hurdle_met ? "ok" : "bad") : "";
    $("kMargin").textContent = marginTxt;
    $("kProfit").textContent = `이익 ${amt(s.profit)}${fxSum.multi_currency ? " (기준환율 적용)" : ""}`;
    $("kMarginCard").className = `kpi ${statusCls}`;
    $("kHurdle").textContent = hurdleTxt;
    $("kHurdleSub").textContent = `목표 ${s.hurdle_rate.toFixed(1)}% · ${hurdleState}`;
    $("kHurdleCard").className = `kpi ${statusCls}`;
    // 1줄 접힘 요약 스트립 동기화
    if ($("ksRev")) {
      $("ksRev").textContent = amt(s.revenue);
      $("ksCost").textContent = amt(s.total_cost);
      $("ksProfit").textContent = amt(s.profit);
      $("ksMargin").textContent = marginTxt;
      $("ksMarginWrap").className = `ks-item ${statusCls}`;
      $("ksHurdle").textContent = s.revenue > 0 ? `${hurdleTxt} (${hurdleState})` : "-";
      $("ksHurdleWrap").className = `ks-item ${statusCls}`;
    }
    const wrap = $("kpisWrap"), tbtn = $("btnToggleKpi");
    if (wrap && tbtn) {
      wrap.classList.toggle("collapsed", !!S.kpiCollapsed);
      tbtn.textContent = S.kpiCollapsed ? "요약 펼치기 ▾" : "요약 접기 ▴";
      tbtn.setAttribute("aria-expanded", String(!S.kpiCollapsed));
    }
  }
  const tabOff = t => !!t.feature && !M.feat(S.proj, t.feature);   // 사용 기능이 꺼진 탭 (부서별매출 — 복수 부서)
  const shownTabs = () => Views.TABS.filter(t => (!t.show || t.show(S.proj)) && !tabOff(t));
  function renderTabs() {
    $("tabs").innerHTML = Views.TABS.filter(t => !t.show || t.show(S.proj)).map(t => {
      if (tabOff(t)) return `<button class="tab feat-off" data-act="featureOff" data-args="${esc(JSON.stringify([t.feature]))}" title="꺼진 사용 기능 — 누르면 켜는 곳 안내" aria-label="${esc(t.label)} (꺼진 기능)">${PC.icon(t.icon)}${esc(t.label)}</button>`;
      const n = t.count ? t.count(S.proj) : 0;
      return `<button class="tab${t.id === S.tab ? " active" : ""}" role="tab" aria-selected="${t.id === S.tab}" data-act="showTab" data-args="${esc(JSON.stringify([t.id]))}">${PC.icon(t.icon)}${esc(t.label)}${n ? `<span class="cnt">${n}</span>` : ""}</button>`;
    }).join("");
  }
  // 저장한 뒤 바뀐 건수 = 고친 횟수(되돌리면 줄어듦). 아직 폴더에 없는 새 파일은 건수 없이
  const changeCount = () => (S.savedRev < 0 ? 0 : Math.abs(S.rev - S.savedRev));
  function renderSaveState() {
    const el = $("saveState"), dirty = isDirty(), n = dirty ? changeCount() : 0;
    el.textContent = dirty ? (n ? `● 저장 안 됨 · ${n}건` : "● 저장 안 됨") : "";   // 저장된 상태는 글씨 없음 (바뀐 것이 있을 때만 알림)
    el.className = `save-state${dirty ? " dirty" : ""}`;
    const sb = $("btnSave");
    if (sb) {
      sb.classList.toggle("dirty", dirty);
      let b = sb.querySelector(".save-cnt");
      if (dirty && n) { if (!b) { b = document.createElement("span"); b.className = "save-cnt"; sb.appendChild(b); } b.textContent = n > 99 ? "99+" : String(n); }
      else if (b) b.remove();
      sb.title = dirty ? `저장 안 된 변경 ${n ? `${n}건 ` : ""}— 저장 (Ctrl+S)` : "저장 (Ctrl+S)";
    }
    document.title = `${dirty ? "● " : ""}${S.proj.project_name || S.proj.project_id} — ${APP_NAME}`;
  }
  const SANDBOX_LS_KEY = "prjcost.sandbox.v1";
  const SANDBOX_SKIP_KEY = "prjcost.sandbox.skipIntro";
  function guardSandbox() {
    if (S.sandbox && S.sandbox.active) {
      UI.toast("시뮬레이션 모드 진행 중에는 사용할 수 없습니다. 먼저 [종료]를 눌러 시뮬레이션을 마무리하세요.", "warn");
      return false;
    }
    return true;
  }
  function syncSandboxUI() {
    const isSb = !!(S.sandbox && S.sandbox.active);
    document.body.classList.toggle("sandbox-mode", isSb);
    const sbEl = $("sandboxStatus");
    if (sbEl) sbEl.hidden = !isSb;
    ["folderChip", "projectSelect", "btnNew", "btnExport"].forEach(id => {
      const el = $(id);
      if (el) el.disabled = isSb;
    });
    const up = $("uploadInput"), upWrap = $("btnOpenWrap");
    if (up) up.disabled = isSb;
    if (upWrap) upWrap.classList.toggle("disabled", isSb);
    const saveBtn = $("btnSave");
    if (saveBtn) {
      const lbl = saveBtn.querySelector(".lbl");
      if (lbl) lbl.textContent = isSb ? "시뮬 임시저장" : "저장";
      saveBtn.title = isSb ? "시뮬레이션 임시저장 (Ctrl+S — 원본 파일은 변경되지 않음)" : "Ctrl+S";
    }
  }
  async function checkSandboxRecovery() {
    if (S.sandbox && S.sandbox.active) return;
    let raw = null;
    try { raw = localStorage.getItem(SANDBOX_LS_KEY); } catch (e) {}
    if (!raw) return;
    let rec = null;
    try { rec = JSON.parse(raw); } catch (e) { try { localStorage.removeItem(SANDBOX_LS_KEY); } catch (_) {} return; }
    if (!rec || !rec.draftSnap || !rec.baseSnap) return;
    if (rec.projId && S.proj && rec.projId !== S.proj.project_id) return;
    const ch = await UI.choose(
      "임시 저장된 시뮬레이션 복구",
      `이전 직접 시뮬레이션(샌드박스) 임시저장본(${rec.savedAt || ""})이 남아 있습니다.\n어떻게 처리할까요?`,
      [
        { id: "discard", label: "임시저장 삭제 (원본 유지)" },
        { id: "resume", label: "시뮬레이션 이어서 진행", cls: "primary" }
      ]
    );
    if (ch === "resume") {
      S.sandbox = {
        active: true, projId: S.proj.project_id, file: S.file,
        baseSnap: rec.baseSnap, startedAt: rec.savedAt || PC.nowText(),
        savedPast: S.past, savedFuture: S.future, savedRev: S.rev, savedSavedRev: S.savedRev
      };
      S.proj = M.normalize(PC.clone(rec.draftSnap), S.master);
      S.past = []; S.future = []; S.rev = 0; S.savedRev = 0;
      S.sim = emptySim();
      render();
      UI.toast("임시저장된 직접 시뮬레이션을 복구했습니다.", "ok");
    } else {
      try { localStorage.removeItem(SANDBOX_LS_KEY); } catch (e) {}
    }
  }

  function renderFolder() {
    const chip = $("folderChip");
    chip.classList.toggle("off", !Store.dir);
    chip.querySelector(".name").textContent = Store.dir ? Store.label : "폴더 연결";
    chip.hidden = !Store.supported;
  }
  function renderList() {
    const sel = $("projectSelect");
    const opts = S.list.map(x => `<option value="${esc(x.file)}">${esc(x.id)} · ${esc(new Date(x.mtime).toLocaleDateString("ko-KR"))}</option>`);
    if (!S.file) opts.unshift(`<option value="">${esc(S.proj.project_id)} (저장 전)</option>`);
    if (!opts.length) opts.push(`<option value="">저장된 프로젝트 없음</option>`);
    sel.innerHTML = opts.join("");
    sel.value = S.file || "";
    sel.disabled = !Store.dir;
  }
  // 지금 테마의 반대로 바꾸는 버튼: 밝을 때 [Dark], 어두울 때 [Light]
  const THEMES = [
    { id: "light", label: "Light", icon: "sun" },
    { id: "dark", label: "Dark", icon: "moon" }
  ];
  const renderTheme = () => {
    const cur = document.documentElement.dataset.theme || "light";
    const curMeta = THEMES.find(t => t.id === cur) || THEMES[0];
    const nextMeta = THEMES.find(t => t.id !== curMeta.id) || THEMES[1];
    $("btnTheme").innerHTML = `${PC.icon(nextMeta.icon)}<span class="lbl">${nextMeta.label}</span>`;
    $("btnTheme").title = `테마 전환 (현재: ${curMeta.label} → 클릭 시 ${nextMeta.label})`;
    $("btnTheme").setAttribute("aria-label", `테마 전환: ${nextMeta.label}`);
    const fav = $("appFavicon");
    if (fav) fav.href = cur === "light" ? FAV_MONO : FAV_COLOR;
  };
  function notice(html) { const n = $("noticeBox"); n.hidden = !html; n.innerHTML = html || ""; }

  // 다시 그려도 입력 중이던 칸을 잃지 않게
  function captureFocus() {
    const a = document.activeElement;
    if (!a || !a.dataset) return null;
    for (const attr of ["bind", "extFinal", "simBind", "simStaff", "simExp", "simStudio"]) {
      if (a.dataset[attr]) {
        let start = null, end = null;
        try { start = a.selectionStart; end = a.selectionEnd; } catch (e) { /* number · month · select */ }
        return { attr, val: a.dataset[attr], start, end };
      }
    }
    return null;
  }
  function restoreFocus(f) {
    if (!f) return;
    const selMap = { bind: "[data-bind]", extFinal: "[data-ext-final]", simBind: "[data-sim-bind]", simStaff: "[data-sim-staff]", simExp: "[data-sim-exp]", simStudio: "[data-sim-studio]" };
    let el = [...document.querySelectorAll(selMap[f.attr] || "[data-bind]")].find(e => e.dataset[f.attr] === f.val);
    if (!el && PC.VGrid && (f.attr === "bind" || f.attr === "extFinal")) el = PC.VGrid.focus(f.attr, f.val);   // 큰 표: 글자 칸이거나 화면 밖 줄
    if (!el) return;
    if (document.activeElement !== el) el.focus();
    try { if (f.start !== null && f.start !== undefined) el.setSelectionRange(f.start, f.end); } catch (e) { /* number · month 칸은 커서 위치가 없음 */ }
  }

  // ---------------- 입력 반영 ----------------
  function setPath(obj, path, value) {
    const keys = path.split(".");
    let o = obj;
    keys.slice(0, -1).forEach((k, i) => {
      if (o[k] === undefined || o[k] === null || typeof o[k] !== "object") o[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
      o = o[k];
    });
    o[keys[keys.length - 1]] = value;
  }
  function valueOf(el) {
    const t = el.dataset.type;
    if (t === "bool") return el.checked;
    const v = el.value;
    if (t === "num") return v === "" ? 0 : num(v);
    if (t === "mm") return v === "" ? 0 : PC.pyRound(num(v), 2);   // MM 은 소수 둘째 자리까지
    if (t === "blank-num") return v === "" ? "" : num(v);
    if (t === "pct") return num(v) / 100;
    if (t === "month2") return String(v || "03").replace(/\D/g, "").padStart(2, "0").slice(-2);
    return el.tagName === "TEXTAREA" ? v : v.trim();
  }
  // 값을 넣은 뒤 함께 바꿀 것 (원본과 같은 동작)
  function afterBind(path, value) {
    if (path === "target_hurdle_rate" || path === "min_internal_ratio") { if (S.sim) S.sim[path] = ""; }
    const p = S.proj;
    let m;
    // 부서 이름은 자료 경로(dept_revenue.<부서>)에 쓰여서 '.' 대신 '·'
    if (/^settings\.proposal_levels\.\d+$/.test(path) && /\./.test(value)) { const v2 = String(value).replace(/\./g, "·"); setPath(p, path, v2); renameRefs(path, value, v2); }   // 등급 이름도 자료 경로(rates.<등급>)에 쓰임
    if (/^settings\.departments\.\d+$/.test(path) && /\./.test(value)) { const v2 = String(value).replace(/\./g, "·"); setPath(p, path, v2); renameRefs(path, value, v2); }
    if (/^settings\.work_sites\.\d+$/.test(path) && /\./.test(value)) { const v2 = String(value).replace(/\./g, "·"); setPath(p, path, v2); renameRefs(path, value, v2); }
    // 부서가 2개가 되는 순간: 부서가 비어 있는 인력은 첫 부서로 (그전까지 모두 한 부서였으므로). 경비의 빈 부서는 '공통' 그대로
    if (/^settings\.departments\.\d+$/.test(path) && M.multiDept(p)) p.internal_labor.concat(p.external_labor).forEach(r => { if (!r.dept) r.dept = p.settings.departments[0]; });
    if ((m = /^internal_labor\.(\d+)\.grade$/.exec(path))) {   // 등급을 바꾸면 기준단가 스냅샷도 그 등급 단가로
      const row = p.internal_labor[+m[1]];
      if (row) {
        const g = (p.settings.internal_grades || []).find(x => x.grade === value);
        if (g) row.base_rate = num(g.rate);
        if (M.masterSnapshotOf) row.rate_snapshot = M.masterSnapshotOf(p.settings, false, row);
      }
    } else if ((m = /^external_labor\.(\d+)\.(vendor|grade)$/.exec(path))) {
      const row = p.external_labor[+m[1]];
      if (row && !row.rate_overridden && M.masterSnapshotOf) row.rate_snapshot = M.masterSnapshotOf(p.settings, true, row);
    } else if ((m = /^external_labor\.(\d+)\.manual_final_cost$/.exec(path)) && !PC.isBlank(value)) {
      const idx = +m[1], row = p.external_labor[idx];
      const det = S.calc && S.calc.details && S.calc.details.external_labor && S.calc.details.external_labor[idx];
      if (row && det) {
        const isFx = !!(p.fx_enabled && row.currency && row.currency !== (p.base_currency || "KRW"));
        const autoBase = isFx && det.base_orig_total_cost !== undefined ? num(det.base_orig_total_cost) : Math.round(num(det.base_total_cost));
        if (Math.abs(num(value) - autoBase) < (isFx ? 0.005 : 0.5)) row.manual_final_cost = "";
      }
    } else if (/^settings\.(internal_grades|vendor_rates|internal_rate_change|external_rate_change|rate_change)/.test(path)) {
      S.masterChanged = true;
      S.syncDismissed = { internal_labor: false, external_labor: false };
    } else if ((m = /^(internal_labor|external_labor)\.(\d+)\.emp_id$/.exec(path)) && String(value).trim() && !M.isTempEmp(p, value)) {
      // 사번을 넣으면: 같은 이름(외주는 + 업체)인데 사번이 임시인 줄에도 넣을지 묻기 (승진 · 역할로 나뉜 줄)
      //  이름이 정해지지 않은 줄(비어 있음 · 신규인력 · TBD)은 같은 사람으로 보지 않음 (Model.ensureStaffIds 와 같은 규칙)
      const list = p[m[1]], row = list[+m[2]], same = x => x !== row && !M.isPlaceholderName(row.name) && String(x.name || "").trim() === String(row.name || "").trim() && (m[1] === "internal_labor" || x.vendor === row.vendor) && M.isTempEmp(p, x.emp_id);
      const others = list.filter(same);
      if (others.length) setTimeout(async () => {
        if (!(await UI.confirm("같은 이름에도 넣기", `${row.name} 의 다른 줄 ${others.length}개도 사번/ID 가 임시입니다. 같은 값(${value})을 넣을까요?`, "넣기"))) return;
        pushUndo(); list.filter(same).forEach(x => { x.emp_id = String(value); }); render();
      }, 0);
    } else if ((m = /^(internal_labor|external_labor)\.(\d+)\.mm\./.exec(path))) {   // 달별 MM 을 고치면 총 MM 은 그 합
      syncTotal(p[m[1]][+m[2]]);

    } else if ((m = /^phases\.(\d+)\.(start_date|end_date)$/.exec(path))) {   // 회차 일자 → 계산에 쓰는 월, 끝나는 날로 경계 몫 기본값
      const ph = p.phases[+m[1]], v = String(value || "");
      if (ph && v.length >= 7) {
        if (m[2] === "start_date") ph.start_ym = v.slice(0, 7);
        else { ph.end_ym = v.slice(0, 7); ph.end_share = PC.Calc.defaultEndShare(v, p.end_date); }
      }
    } else if ((m = /^phases\.(\d+)\.(start_ym|end_ym)$/.exec(path))) {   // 월로 고치면 그 회차 일자도 그 달 첫날 · 말일로
      const ph = p.phases[+m[1]], v = String(value || "");
      if (ph && m[2] === "start_ym" && ph.start_date && ph.start_date.slice(0, 7) !== v) ph.start_date = v ? `${v}-01` : "";
      if (ph && m[2] === "end_ym" && ph.end_date && ph.end_date.slice(0, 7) !== v) ph.end_date = v ? PC.lastDayYm(v) : "";
    } else if ((m = /^phases\.(\d+)\.end_share$/.exec(path)) && !PC.isBlank(value)) {
      const ph = p.phases[+m[1]];
      if (ph) ph.end_share = Math.min(1, Math.max(0, PC.pyRound(num(value), 2)));
    } else if (path === "start_date" || path === "end_date") {
      const mSet = new Set(PC.monthRange(p.start_date, p.end_date));
      let outCnt = 0;
      ["general_expenses", "custom_costs", "materials"].forEach(k => (p[k] || []).forEach(r => {
        if (r && r.dist_mode === "manual" && r.monthly) {
          if (Object.entries(r.monthly).some(([ym, v]) => !mSet.has(ym) && num(v) > 0)) outCnt++;
        }
      }));
      if (outCnt > 0) UI.toast(`기간 밖 월에 입력된 수기 경비 항목 ${outCnt}건은 합계에서 제외됩니다.`, "info");
    } else if (path === "date_mode") {   // 월 ↔ 일자: 값 모양만 바꿈
      const toDate = (v, end) => (String(v || "").length === 7 ? `${v}-${end ? "28" : "01"}` : v);
      p.start_date = value === "date" ? toDate(p.start_date, false) : String(p.start_date || "").slice(0, 7);
      p.end_date = value === "date" ? toDate(p.end_date, true) : String(p.end_date || "").slice(0, 7);
      (p.phases || []).forEach(ph => {   // 회차 일자는 월과 어긋나면 월에 맞춤 (첫날 · 말일)
        if (value !== "date") return;
        if (String(ph.start_date || "").slice(0, 7) !== ph.start_ym) ph.start_date = ph.start_ym ? `${ph.start_ym}-01` : "";
        if (String(ph.end_date || "").slice(0, 7) !== ph.end_ym) ph.end_date = ph.end_ym ? PC.lastDayYm(ph.end_ym) : "";
      });
    }
  }
  // 기준정보의 담당 영역 · 부서 이름을 바꾸면 그 이름을 쓰던 인력 · 경비 · 부서 매출도 함께
  function renameRefs(path, oldV, newV) {
    const p = S.proj;
    if (!oldV || oldV === newV) return;
    const people = p.internal_labor.concat(p.external_labor);
    if (/^settings\.systems\.\d+$/.test(path)) return people.forEach(r => { if (r.system === oldV) r.system = newV; });
    if (/^settings\.work_sites\.\d+$/.test(path)) {
      people.forEach(r => { if (r.site === oldV) r.site = newV; });
      (p.estimate.labor || []).forEach(l => { if (l.site === oldV) l.site = newV; });
      [p.settings.site_rate_factors, p.settings.site_discount_rates, ...Object.values((p.estimate && p.estimate.stage_rates) || {})].forEach(sf => { if (sf && oldV in sf) { sf[newV] = sf[oldV]; delete sf[oldV]; } });
      return;
    }
    if (/^settings\.proposal_levels\.\d+$/.test(path)) {
      (p.settings.proposal_roles || []).forEach(r => { if (r.rates && oldV in r.rates) { r.rates[newV] = r.rates[oldV]; delete r.rates[oldV]; } if (Array.isArray(r.off)) r.off = r.off.map(l => (l === oldV ? newV : l)); });
      people.forEach(r => { if (r.prop_level === oldV) r.prop_level = newV; });
      return (p.estimate.labor || []).forEach(l => { if (l.level === oldV) l.level = newV; });
    }
    if (/^settings\.proposal_roles\.\d+\.role$/.test(path)) {
      people.forEach(r => { if (r.prop_role === oldV) r.prop_role = newV; });
      return (p.estimate.labor || []).forEach(l => { if (l.role === oldV) l.role = newV; });
    }
    if (/^settings\.internal_grades\.\d+\.grade$/.test(path)) return p.internal_labor.forEach(r => { if (r.grade === oldV) r.grade = newV; });
    if (/^settings\.external_grades\.\d+$/.test(path)) { p.external_labor.forEach(r => { if (r.grade === oldV) r.grade = newV; }); p.internal_labor.forEach(r => { if (r.tech_grade === oldV) r.tech_grade = newV; }); return (p.settings.vendor_rates || []).forEach(v => { if (v.grade === oldV) v.grade = newV; }); }
    if (/^settings\.expense_accounts\.\d+\.account$/.test(path)) {
      p.general_expenses.concat(p.custom_costs).forEach(e => { if (e.name === oldV) e.name = newV; });
      return;
    }
    const m = /^settings\.(areas|departments)\.\d+$/.exec(path);
    if (!m) return;
    const f = m[1] === "areas" ? "area" : "dept";
    const lists = f === "area" ? [p.internal_labor, p.external_labor] : [p.internal_labor, p.external_labor, p.general_expenses, p.custom_costs];
    lists.forEach(l => l.forEach(r => { if (r[f] === oldV) r[f] = newV; }));
    if (f === "dept") [p.dept_revenue, p.dept_common].concat(p.phases.map(ph => ph.dept_revenue), p.phases.map(ph => ph.dept_common)).forEach(m => { if (m && oldV in m) { m[newV] = m[oldV]; delete m[oldV]; } });
  }
  // 총 MM = 프로젝트 기간 달별 MM 의 합
  function syncTotal(row) {
    const months = (S.calc && S.calc.months) || [];
    row.target_mm = PC.pyRound(months.reduce((a, mo) => a + num((row.mm || {})[mo]), 0), 2);
  }
  // 총 MM 을 고른 달들에 나눔: 0.01 단위로 내리고 남는 것은 마지막 달에
  function spread(total, months) {
    const per = Math.floor((total / months.length) * 100) / 100;
    const rest = Math.round((total - per * months.length) * 100) / 100;
    return Object.fromEntries(months.map((m, k) => [m, k === months.length - 1 ? Math.round((per + rest) * 100) / 100 : per]));
  }
  function onInput(e) {
    const el = e.target.closest("[data-bind]");
    if (!el) return;
    const path = el.dataset.bind;
    const v = valueOf(el);
    const cur = path.split(".").reduce((o, k) => (o === undefined || o === null ? undefined : o[k]), S.proj);
    if (!PC.inRange(v, el.dataset.type)) {   // 너무 큰 수는 받지 않고 예전 값으로
      UI.toast(el.dataset.type === "mm" ? "MM 이 너무 큽니다 (100,000 까지)." : "숫자가 너무 큽니다 (1,000조까지).", "error");
      el.value = cur === undefined || cur === null ? "" : String(cur);
      return;
    }

    // 1) 일반·기타경비·재료비 분배 방식 변경: 수기(manual) 전환은 직전 자동분배 값 승계, 그 외 변경은 기존 배분 금액 초기화 경고
    let dm = /^(general_expenses|custom_costs|materials)\.(\d+)\.dist_mode$/.exec(path);
    if (dm) {
      const listKey = dm[1], idx = +dm[2];
      const r = (S.proj[listKey] || [])[idx];
      const prevMode = (r && r.dist_mode) || "equal_total";
      if (!r || prevMode === v) return;
      const prev = S.calc && S.calc.details && S.calc.details[listKey] && S.calc.details[listKey][idx];
      if (v === "manual") {
        pushUndo();
        const srcMap = prev ? (prev.orig_monthly || prev.calc_monthly || {}) : {};
        r.monthly = Object.assign({}, srcMap);
        r.dist_mode = "manual";
        delete r.phase_amounts;
        clearTimeout(onInput.t);
        onInput.t = setTimeout(render, 0);
        return;
      }
      if (v === "by_phase") {   // 회차별 금액: 지금 달별 금액을 회차마다 모아 시작값으로 (금액 그대로)
        pushUndo();
        r.phase_amounts = PC.Calc.phaseAmountsOf(S.proj, prev ? (prev.orig_monthly || prev.calc_monthly) : {});
        r.dist_mode = "by_phase";
        if (!(S.proj.phases || []).length) UI.toast("분할계약 회차가 없습니다 — [분할계약]에서 회차를 먼저 등록하세요.", "warn");
        render();
        return;
      }
      const hasVal = prev && num(prev.total_cost) > 0;
      const label = (PC.DIST_MODE_LABEL || {})[v] || v;
      const apply = () => {   // 지금 합계를 새 방식의 규칙으로 다시 나눔
        pushUndo();
        const carry = hasVal ? PC.Calc.carryDistInput(S.proj, S.calc, listKey, idx, v) : {};
        r.monthly = {}; r.total_input = 0; r.unit_input = 0; r.rate_input = 0; delete r.phase_amounts;
        if (listKey === "materials") r.amount = 0;
        if (v === "pct_revenue" || v === "pct_cost") { delete r.currency; delete r.fx_rate; }
        Object.assign(r, carry);
        r.dist_mode = v;
        render();
      };
      if (!hasVal) { apply(); return; }
      UI.confirm("분배 방식 변경", `분배 방식을 '${label}'(으)로 바꾸면 지금 합계 ${PC.won(prev.orig_total_cost !== undefined ? prev.orig_total_cost : prev.total_cost)}을(를) 그 규칙으로 다시 나눕니다.\n달별 금액이 바뀝니다 (Ctrl+Z 로 되돌림).`, "바꾸기").then(ok => {
        if (ok) apply();
        else { el.value = prevMode; render(); }
      });
      return;
    }

    // 1-1) 뒤 회차의 '시작 달 몫'은 앞 회차 끝 달 몫의 나머지 — 앞 회차 end_share 하나만 저장
    const ss = /^phases\.(\d+)\.start_share$/.exec(path);
    if (ss) {
      const prevPh = (S.proj.phases || [])[+ss[1] - 1];
      if (prevPh) {
        pushUndo();
        prevPh.end_share = PC.isBlank(v) ? "" : PC.pyRound(1 - Math.min(1, Math.max(0, num(v))), 2);
        render();
      }
      return;
    }

    // 2) 일반·기타경비·재료비 자동 분배 상태에서 월별 칸 직접 수정 → 직전 자동분배 값 승계하며 즉시 수기(manual) 전환
    let mmEdit = /^(general_expenses|custom_costs|materials)\.(\d+)\.monthly\.(.+)$/.exec(path);
    if (mmEdit) {
      const listKey = mmEdit[1], idx = +mmEdit[2], ym = mmEdit[3];
      const r = (S.proj[listKey] || [])[idx];
      const prevMode = (r && r.dist_mode) || "equal_total";
      if (r && prevMode !== "manual") {
        const prev = S.calc && S.calc.details && S.calc.details[listKey] && S.calc.details[listKey][idx];
        const srcMap = prev ? (prev.orig_monthly || prev.calc_monthly || {}) : {};
        if (num(srcMap[ym]) === num(v)) return;
        pushUndo();
        r.monthly = Object.assign({}, srcMap);
        r.monthly[ym] = v;
        r.dist_mode = "manual";
        if (prevMode === "pct_revenue" || prevMode === "pct_cost") {
          UI.toast("비율 자동 연동이 해제되어 월별 직접 입력으로 전환되었습니다. (Ctrl+Z 되돌리기)", "info");
        }
        clearTimeout(onInput.t);
        onInput.t = setTimeout(render, 0);
        return;
      }
    }

    if (cur === v || (cur === undefined && (v === "" || v === 0 || v === false))) return;   // 값이 그대로 (다시 그리며 사라진 칸의 늦은 change 등)
    pushUndo();
    setPath(S.proj, path, v);
    renameRefs(path, cur, v);
    if (path === "project_id") M.renameTempEmp(S.proj, cur);   // 임시 사번/ID 의 앞부분도 새 ID 로
    afterBind(path, v);
    // Tab · 클릭으로 다음 칸에 갈 때: 포커스가 옮겨진 뒤에 다시 그려야 그 칸을 잃지 않음
    clearTimeout(onInput.t);
    onInput.t = setTimeout(render, 0);
  }

  // ---------------- 동작 ----------------
  const ROW = {
    internal_labor: p => {
      const g0 = (p.settings.internal_grades || [])[0] || { grade: "선임", rate: 6000000 };
      const r = { name: "신규인력", role: "개발", area: "", system: "", prop_role: "", prop_level: "", site: "", tech_grade: "", dept: firstDept(p), grade: g0.grade, base_rate: num(g0.rate), overhead_eligible: true, target_mm: 0, mm: {} };
      if (M.masterSnapshotOf) r.rate_snapshot = M.masterSnapshotOf(p.settings, false, r);
      return r;
    },
    external_labor: p => {
      const v0 = (p.settings.vendor_rates || [])[0] || { vendor: "파트너A", grade: "고급" };
      const r = { name: "외주인력", role: "개발", area: "", system: "", prop_role: "", prop_level: "", site: "", dept: firstDept(p), vendor: v0.vendor, grade: v0.grade, custom_rate: "", manual_final_cost: "", rate_overridden: false, override_memo: "", target_mm: 0, mm: {} };
      if (M.masterSnapshotOf) r.rate_snapshot = M.masterSnapshotOf(p.settings, true, r);
      return r;
    },
    general_expenses: p => expenseRow(p, "general", "일반경비"),
    custom_costs: p => expenseRow(p, "custom", "기타비용"),
    phases: p => {
      const existing = p.phases || [];
      const n = existing.length + 1;
      const pStart = String(p.start_date || "").slice(0, 7), pEnd = String(p.end_date || "").slice(0, 7);
      const allMs = pStart && pEnd ? PC.monthRange(pStart, pEnd) : [];
      const used = new Set();
      existing.forEach(ph => {
        if (ph.start_ym && ph.end_ym) PC.monthRange(ph.start_ym, ph.end_ym).forEach(m => used.add(m));
      });
      const firstFree = allMs.find(m => !used.has(m));
      if (!firstFree) return { title: `${n}회차`, start_ym: "", end_ym: "", revenue: 0, override_cost: "" };
      let endFree = firstFree;
      for (let idx = allMs.indexOf(firstFree); idx < allMs.length; idx++) {
        if (used.has(allMs[idx])) break;
        endFree = allMs[idx];
      }
      return { title: `${n}회차`, start_ym: firstFree, end_ym: endFree, revenue: 0, override_cost: "" };
    },
    "estimate.items": () => ({ item_name: "신규 품목", spec: "", qty: 1, unit_price: 0, no_discount: false, memo: "" }),
    "estimate.labor": () => ({ role: "", level: "", site: "", mm: 0, unit_price: "", memo: "" }),
    "settings.proposal_levels": () => "새 등급",
    "settings.proposal_roles": () => ({ role: "새 직무", rates: {}, off: [] }),
    "settings.systems": () => "새 시스템",
    "settings.work_sites": () => "새 근무지",
    materials: () => ({ category: "재료", content: "", dist_mode: "equal_total", amount: 0, monthly: {} }),
    "settings.internal_grades": () => ({ grade: "신규등급", rate: 5000000 }),
    "settings.external_grades": () => "신규등급",
    "settings.vendor_rates": p => ({ vendor: "신규업체", grade: (p.settings.external_grades || [])[0] || "고급", rate: 7500000 }),
    "settings.expense_accounts": () => ({ account: "신규계정", category: "general", desc: "" }),
    "settings.areas": () => "새 영역",
    "settings.departments": () => "새 부서"
  };
  const firstDept = p => (M.multiDept(p) ? p.settings.departments[0] : "");
  function nextUniqueMmName(accs, cat, base = "신규 인비례") {
    const used = new Set((accs || []).filter(a => a && a.category === cat).map(a => String(a.account || "").trim()));
    if (!used.has(base)) return base;
    let n = 2;
    while (used.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  }
  function expenseRow(p, cat, fallback) {
    const acc = (p.settings.expense_accounts || []).find(a => a.category === cat);
    return { name: acc ? acc.account : fallback, dist_mode: "equal_total", total_input: 0, unit_input: 0, rate_input: 0, monthly: {}, memo: "" };
  }
  const listAt = path => path.split(".").reduce((o, k) => o[k], S.proj);

  const HELP_SEC = { info: "project", internal: "labor", external: "labor-ext", expense: "expense", dept: "dept", phase: "phase", estimate: "estimate", stats: "stats", sim: "sim", versions: "version" };   // 탭 → 매뉴얼 절 id
  const modCtx = () => ({ S, pushUndo, render, listAt, isDirty });

  const A = {
    async showTab(id) {
      S.tab = id;
      render.keepCalc = true;   // 탭만 바꿈: 자료가 그대로면 지난 계산 결과를 씀
      render();
      if (S.masterChanged && (id === "internal" || id === "external") && M.countRateSyncDiffs) {
        const isExt = id === "external";
        const list = isExt ? "external_labor" : "internal_labor";
        const diff = M.countRateSyncDiffs(S.proj, isExt);
        if (diff.diffCnt > 0) {
          S.masterChanged = false;
          const choice = await UI.choose(
            "기준정보 단가 변경 감지",
            `[기준정보]의 단가 또는 변경월이 수정되어 현재 탭 표준 인력 ${diff.diffCnt}명${diff.ovCnt ? ` (개별수정 ${diff.ovCnt}명 별도)` : ""}의 적용 단가와 다릅니다.\n\n최신 기준단가를 바로 반영할까요, 아니면 현재 단가를 유지하며 수동 조정할까요?`,
            [
              { id: "keep", label: "현재 단가 유지" },
              { id: "sync", label: "최신 기준단가 반영 (표준 인력)", cls: "primary" }
            ]
          );
          if (choice === "sync") {
            pushUndo();
            const n = M.syncRateSnapshots(S.proj, isExt, false);
            S.syncDismissed[list] = false;
            render();
            UI.toast(`최신 기준단가를 ${n}명에게 반영했습니다 (Ctrl+Z로 되돌릴 수 있습니다).`, "ok");
          }
        }
      }
    },
    showSettings(id) { S.settingsTab = id; render(); },
    // 꺼진 사용 기능(흐린 탭 · 열)을 누름 → 켜는 곳 안내 + 바로 가기
    async featureOff(id) {
      const def = M.FEATURES.find(x => x.id === id);
      if (!def) return;
      const go = await UI.choose("꺼진 기능", `'${def.label}' 기능이 꺼져 있습니다 — ${def.desc}.\n\n켜려면 [기준정보 > 프로젝트 설정 > 사용 기능]에서 켜세요.`,
        [{ id: "close", label: "닫기" }, { id: "go", label: "사용 기능 열기", cls: "primary" }]);
      if (go !== "go") return;
      S.tab = "settings"; S.settingsTab = "features"; render();
      const row = document.querySelector(`#panel .feat-item[data-feature="${id}"]`);
      if (row) { row.classList.add("feat-hl"); row.scrollIntoView({ block: "center" }); const c = row.querySelector("input"); if (c) c.focus(); }
    },
    // 화면 머리의 ? → 매뉴얼의 그 절 (새 창)
    openHelp() {
      const sub = { features: "features", transfer: "transfer" };
      const sec = S.tab === "settings" ? (sub[S.settingsTab] || "settings") : (HELP_SEC[S.tab] || "screen");
      window.open(`manual/index.html#${sec}`, "_blank", "noopener");
    },
    setOlap(key, v) {
      S.olap[key] = v;
      if (key === "r1" || key === "r2") S.olap.collapsed = {};
      render();
    },
    swapOlapAxes() {
      const o = S.olap;
      [o.r1, o.c1] = [o.c1, o.r1];
      [o.r2, o.c2] = [o.c2, o.r2];
      o.collapsed = {};
      render();
    },
    toggleOlapHeat() { S.olap.heat = !S.olap.heat; render(); },
    toggleOlapGroup(k) {
      S.olap.collapsed = S.olap.collapsed || {};
      if (S.olap.collapsed[k]) delete S.olap.collapsed[k];
      else S.olap.collapsed[k] = true;
      render();
    },
    fixOlapAxes(code) {
      const o = S.olap;
      if (code === "swap_row") [o.r1, o.r2] = [o.r2, o.r1];
      else if (code === "swap_col") [o.c1, o.c2] = [o.c2, o.c1];
      else if (code === "both_time") { o.r1 = "kind"; o.r2 = "area"; }
      else {
        if (o.r2 === o.r1) o.r2 = "none";
        if (o.c1 === o.r1 || o.c1 === o.r2) o.c1 = "month";
        if (o.c2 === o.c1 || o.c2 === o.r1 || o.c2 === o.r2) o.c2 = "none";
      }
      o.collapsed = {};
      render();
    },
    applyOlapRec(key, id) {
      if (!id) return;
      const map = {
        rec_area:   { r1: "area",     r2: "none",  c1: "month", c2: "none",  metric: "mm" },
        rec_sys:    { r1: "system",   r2: "none",  c1: "month", c2: "none",  metric: "mm" },
        rec_site:   { r1: "site",     r2: "none",  c1: "month", c2: "none",  metric: "mm" },
        rec_grade:  { r1: "grade",    r2: "none",  c1: "month", c2: "none",  metric: "mm" },
        rec_prop:   { r1: "proposal", r2: "none",  c1: "month", c2: "none",  metric: "mm" },
        rec_role:   { r1: "role",     r2: "none",  c1: "month", c2: "none",  metric: "mm" },
        rec_vendor: { r1: "vendor",   r2: "none",  c1: "month", c2: "none",  metric: "mm" },
        rec_2d_qm:  { r1: "kind",     r2: "area",  c1: "q",     c2: "month", metric: "mm" },
        rec_2d_pm:  { r1: "area",     r2: "grade", c1: "phase", c2: "month", metric: "cost" },
        rec_2d_gr:  { r1: "grade",    r2: "kind",  c1: "role",  c2: "none",  metric: "mm" }
      };
      if (map[id]) { Object.assign(S.olap, map[id], { collapsed: {} }); render(); }
    },
    applyOlapPreset(kind, idx) {
      const sp = (S.olapSaved || [])[idx];
      if (!sp) return;
      Object.assign(S.olap, { r1: sp.r1, r2: sp.r2, c1: sp.c1, c2: sp.c2, metric: sp.metric || "mm", collapsed: {} });
      render();
    },
    async saveOlapPreset() {
      const o = S.olap;
      const dimLbl = Object.fromEntries(Calc.OLAP_DIMS.map(d => [d.id, d.label]));
      const defName = `${dimLbl[o.r1] || o.r1}${o.r2 !== "none" ? "×" + (dimLbl[o.r2] || o.r2) : ""} / ${dimLbl[o.c1] || o.c1}${o.c2 !== "none" ? "×" + (dimLbl[o.c2] || o.c2) : ""}`;
      const f = await UI.form("내 조합 저장", "현재 행·열·집계 조합을 1클릭 칩으로 저장합니다.", [{ key: "name", label: "조합 이름", value: defName }], "저장");
      if (!f || !String(f.name || "").trim()) return;
      S.olapSaved = (S.olapSaved || []).concat([{ name: String(f.name).trim(), r1: o.r1, r2: o.r2, c1: o.c1, c2: o.c2, metric: o.metric }]);
      try { localStorage.setItem("prjcost.olapSaved", JSON.stringify(S.olapSaved)); } catch (e) {}
      render();
      UI.toast(`'${f.name}' 조합을 내 조합에 추가했습니다.`, "ok");
    },
    delOlapPreset(idx) {
      const prev = (S.olapSaved || []).slice(), gone = prev[idx];
      if (!gone) return;
      const keep = list => { S.olapSaved = list; try { localStorage.setItem("prjcost.olapSaved", JSON.stringify(list)); } catch (e) {} render(); };
      keep(prev.filter((_, i) => i !== idx));
      UI.toast(`'${gone.name}' 조합을 내 조합에서 뺐습니다.`, "info", { label: "되돌리기", run: () => keep(prev) });
    },
    setSimGoal(id) {
      if (S.sandbox && S.sandbox.active) return;
      const GOAL_ORDER = { margin: ["vrep", "swap", "ai"], rev: ["rev"], ratio: ["swap"], ai: ["ai", "exp"], vendor: ["vrep", "swap"], free: [] };
      S.simCmp.goal = id;
      S.simCmp.seekBanner = null;
      const ord = GOAL_ORDER[id] || [];
      if (ord.length) S.simCmp.tab = ord[0];
      render();
    },
    toggleSandboxDiffFilter() {
      if (!S.sandbox || !S.sandbox.active) return;
      S.sbDiffOnly = !S.sbDiffOnly;
      render();
    },
    async startSandbox(initialDraft, sourceLabel) {
      if (S.sandbox && S.sandbox.active) return A.endSandbox();
      const fromScenario = !!(initialDraft && typeof initialDraft === "object");
      if (!fromScenario) {
        let skip = false;
        try { skip = localStorage.getItem(SANDBOX_SKIP_KEY) === "1"; } catch (e) {}
        if (!skip) {
          const res = await PC.AppModals.openSandboxIntroModal();
          if (!res || !res.ok) return;
          if (res.skip) { try { localStorage.setItem(SANDBOX_SKIP_KEY, "1"); } catch (e) {} }
        }
      }
      const baseSnap = M.snapshot(S.proj);
      S.sim = emptySim();
      S.sandbox = {
        active: true, projId: S.proj.project_id, file: S.file,
        baseSnap, sourceLabel: sourceLabel || "", startedAt: PC.nowText(),
        savedPast: S.past, savedFuture: S.future, savedRev: S.rev, savedSavedRev: S.savedRev
      };
      if (fromScenario) S.proj = initialDraft;
      S.sbDiffOnly = fromScenario;
      S.past = []; S.future = []; S.rev = 0; S.savedRev = 0;
      S.tab = "sim";
      S.simCmp.tab = "cmp";
      render();
      UI.toast(
        fromScenario
          ? `[${sourceLabel || "시나리오"}] 결과를 직접 시뮬레이션에 불러왔습니다. 각 탭에서 변경 항목을 검토·수정한 뒤 상단 [종료]에서 정식 예산에 반영하세요.`
          : "직접 시뮬레이션(샌드박스) 모드를 시작했습니다. 모든 화면에서 자유롭게 수정할 수 있습니다.",
        "ok"
      );
    },
    async endSandbox() {
      if (!S.sandbox || !S.sandbox.active) return;
      const sb = S.sandbox;
      const baseProj = M.normalize(PC.clone(sb.baseSnap), S.master);
      const baseCalc = Calc.calculateProjectCost(baseProj, S.master);
      const draftCalc = Calc.calculateProjectCost(S.proj, S.master);
      const scNames = [...new Set((baseProj.scenarios || []).map(x => x.name).concat(M.SCENARIO_NAMES))];
      const res = await PC.AppModals.openSandboxExitModal({
        baseSum: baseCalc.summary,
        draftSum: draftCalc.summary,
        nextName: sb.sourceLabel || M.nextScenarioName(baseProj),
        defaultNames: scNames
      });
      if (!res) return;
      const cleanSimMeta = obj => {
        ["internal_labor", "external_labor", "general_expenses", "custom_costs", "materials"].forEach(k => {
          (obj[k] || []).forEach(r => { if (r && typeof r === "object") { delete r._sim_virtual; delete r._sim_src; delete r._sim_vkey; delete r._sim_merged_mm; } });
        });
        return obj;
      };
      const draftSnap = cleanSimMeta(M.snapshot(S.proj));
      try { localStorage.removeItem(SANDBOX_LS_KEY); } catch (e) {}
      S.sandbox = null;
      S.sbDiffOnly = false;
      S.past = sb.savedPast || [];
      S.future = sb.savedFuture || [];
      S.rev = sb.savedRev || 0;
      S.savedRev = sb.savedSavedRev || 0;

      if (res.action === "discard") {
        S.proj = baseProj;
        UI.toast("시뮬레이션을 폐기하고 원본으로 복귀했습니다.", "ok");
      } else if (res.action === "save_revert") {
        S.proj = baseProj;
        pushUndo(true);
        const no = (S.proj.scenarios || []).reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
        const scName = res.name || M.nextScenarioName(S.proj);
        S.proj.scenarios = (S.proj.scenarios || []).concat([{ no, name: scName, memo: res.memo || "직접 시뮬레이션(샌드박스)", saved_at: PC.nowText(), data: draftSnap }]);
        S.simCmp.a = "now"; S.simCmp.b = `sc:${no}`;
        UI.toast(`시나리오 ${no}. ${scName} 을(를) 저장하고 원본으로 복귀했습니다.`, "ok");
      } else if (res.action === "save_adopt") {
        S.proj = baseProj;
        pushUndo(true);
        const scList = (baseProj.scenarios || []).slice();
        const bakNo = scList.reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
        scList.push({ no: bakNo, name: `[자동백업] 반영 전 원본 (${PC.nowText().slice(5, 16)})`, memo: "직접 시뮬레이션 정식 예산 반영 전 자동 백업", saved_at: PC.nowText(), data: PC.clone(sb.baseSnap) });
        const scNo = bakNo + 1;
        const scName = res.name || M.nextScenarioName(baseProj);
        scList.push({ no: scNo, name: scName, memo: res.memo || "직접 시뮬레이션 정식 예산 반영", saved_at: PC.nowText(), data: draftSnap });
        const adopted = cleanSimMeta(M.normalize(PC.clone(draftSnap), S.master));
        M.ensureStaffIds(adopted);
        if (M.ensureRateSnapshots) M.ensureRateSnapshots(adopted);
        adopted.scenarios = scList;
        const verNo = (baseProj.versions || []).reduce((m, v) => Math.max(m, v.no || 0), 0) + 1;
        adopted.versions = PC.clone(baseProj.versions || []).concat([{ no: verNo, name: `반영 전 백업 (${scName})`, memo: "시뮬레이션 정식 예산 반영 직전 자동 백업", saved_at: PC.nowText(), data: PC.clone(sb.baseSnap) }]);
        S.proj = adopted;
        S.simCmp.a = `sc:${bakNo}`; S.simCmp.b = `sc:${scNo}`;
        UI.toast(`직전 원본을 버전·시나리오에 자동 백업하고 「${scName}」을(를) 정식 예산에 반영했습니다.`, "ok");
      }
      if (res.goCmp) { S.tab = "sim"; S.simCmp.tab = "cmp"; }
      render();
    },
    setDeptPhase(key, v) { S.deptPhase = Number(v) || 0; render(); },
    setCompare(key, v) { S.cmp[key] = Number(v) || 0; render(); },
    // 버전 비교 [인력 변경]: 하위 탭 · 유형 거르기 · 변경 없는 인력 · 달별 펼치기 · 이력 볼 사람
    setPlanView(v) { S.cmp.view = v === "staff" ? "staff" : "amount"; render(); },
    setPlanFilter(id) { S.cmp.filter = S.cmp.filter === id ? "" : id; render(); },
    setPlanAll(on) { S.cmp.all = !!on; render(); },
    togglePlanRow(key) { S.cmp.open = Object.assign({}, S.cmp.open, { [key]: !(S.cmp.open || {})[key] }); render(); },
    setPlanPerson(key, v) { S.cmp.person = v || ""; render(); },
    // 버전 저장: 이름 · 메모를 받아 지금 자료를 버전으로 남기고 파일에 저장 (저장을 못 하면 버전도 되돌림)
    async saveVersion() {
      if (!guardSandbox()) return;
      const p = S.proj;
      const names = (p.versions || []).map(v => v.name);
      const nextNo = (p.versions || []).reduce((m, v) => Math.max(m, v.no || 0), 0) + 1;
      const f = await UI.form(`버전 저장 (V${nextNo})`, `새 버전 번호 V${nextNo} 이(가) 자동으로 부여되어 상단에 표시됩니다. 이미 있는 버전 이름을 고르면 그 버전을 지금 자료로 덮어씁니다.`,
        [{ key: "name", label: "버전 이름", value: M.nextVersionName(p), options: [...new Set(names.concat(M.VERSION_NAMES))] }, { key: "memo", label: "메모", ph: "예: 고객 요청으로 2차 범위 축소, 외주 1명 감축 (덮어쓸 때 비우면 원래 메모)", multiline: true }], "버전 저장");
      if (!f) return;
      if (!f.name) return UI.toast("버전 이름을 넣으세요.", "error");
      const i = (p.versions || []).findIndex(v => v.name === f.name);
      if (i >= 0) return A.overwriteVersion(i, f.memo);
      pushUndo(true);
      const no = (p.versions || []).reduce((m, v) => Math.max(m, v.no || 0), 0) + 1;
      p.versions = (p.versions || []).concat([{ no, name: f.name, memo: f.memo, saved_at: PC.nowText(), data: M.snapshot(p) }]);
      S.cmp = Object.assign({}, S.cmp, { a: no, b: 0 });
      if (await save(false)) UI.toast(`V${no}. ${f.name} 버전을 생성하고 저장했습니다.`, "ok");
      else { p.versions = p.versions.filter(v => v.no !== no); S.past.pop(); render(); }
    },
    // 버전 덮어쓰기: 번호 · 이름은 그대로, 자료 · 저장 일시(· 메모)를 지금 것으로 바꾸고 파일에 저장
    async overwriteVersion(i, memo) {
      if (!guardSandbox()) return;
      const p = S.proj, v = p.versions[i];
      if (!(await UI.confirm("버전 덮어쓰기", `${v.no}. ${v.name} (${v.saved_at}) 을(를) 지금 자료로 덮어쓰고 저장합니다.\n예전 자료는 backups 폴더의 이전 파일에 남습니다.`, "덮어쓰기", true))) return;
      pushUndo(true);
      const before = PC.clone(v);
      Object.assign(v, { saved_at: PC.nowText(), data: M.snapshot(p) }, memo ? { memo } : {});
      S.cmp = Object.assign({}, S.cmp, { a: v.no, b: 0 });
      if (await save(false)) UI.toast(`버전 ${v.no}. ${v.name} 을(를) 지금 자료로 덮어썼습니다.`, "ok");
      else { p.versions[i] = before; S.past.pop(); render(); }
    },
    async restoreVersion(i) {
      const v = S.proj.versions[i];
      if (!(await UI.confirm("버전 불러오기", `${v.no}. ${v.name} (${v.saved_at}) 의 자료로 지금 화면을 바꿉니다.\n버전 목록은 그대로이고, [저장]을 눌러야 파일에 반영됩니다. Ctrl+Z 로 되돌릴 수 있습니다.`, "불러오기"))) return;
      pushUndo();
      S.proj = M.restoreVersion(S.proj, v, S.master);
      render();
      UI.toast(`${v.no}. ${v.name} 을(를) 불러왔습니다 — 저장해야 파일에 반영됩니다.`);
    },
    toggleVersionBaseline(i) {
      const vs = S.proj.versions || [];
      const v = vs[i];
      if (!v) return;
      pushUndo();
      const next = !v.is_baseline;
      vs.forEach(x => { x.is_baseline = false; });
      v.is_baseline = next;
      render();
      UI.toast(next ? `V${v.no}. ${v.name} 을(를) 프로젝트 기준선(Baseline)으로 지정했습니다.` : `V${v.no}. ${v.name} 기준선 지정을 해제했습니다.`, "ok");
    },
    toggleCompGroup(scope, key) {
      const sc = scope || "info";
      const cur = (S.compOpen && S.compOpen[sc]) || {};
      S.compOpen = Object.assign({}, S.compOpen, { [sc]: Object.assign({}, cur, { [key]: !cur[key] }) });
      render();
    },
    toggleCompAll(scope) {
      const sc = scope || "info";
      const cur = (S.compOpen && S.compOpen[sc]) || {};
      const keys = ["internal_labor", "external_labor", "material", "expense", "custom_cost"];
      const anyOpen = keys.some(k => !!cur[k]);
      const next = {};
      if (!anyOpen) keys.forEach(k => { next[k] = true; });
      S.compOpen = Object.assign({}, S.compOpen, { [sc]: next });
      render();
    },
    togglePhaseVis(idx) {
      S.phaseHidden = Object.assign({}, S.phaseHidden, { [idx]: !(S.phaseHidden || {})[idx] });
      render();
    },
    toggleKpiBar() {
      S.kpiCollapsed = !S.kpiCollapsed;
      try { localStorage.setItem("prjcost.kpiCollapsed", S.kpiCollapsed ? "1" : "0"); } catch (e) {}
      renderKpis();
    },
    // [기준정보 > 프로젝트 설정 > 사용 기능] 켜기 · 끄기 — 자료가 있으면 끄지 않음 (자료를 자동으로 지우지 않음)
    toggleFeature(id) {
      const p = S.proj, def = M.FEATURES.find(x => x.id === id);
      if (!def) return;
      if (!p.features) p.features = M.allFeatures(false);
      if (p.features[id]) {
        const n = M.featureUse(p)[id];
        if (n > 0) { render(); return UI.toast(`${def.label}: 자료 ${n}건이 있어 끌 수 없습니다 — 지우거나 기본값으로 바꾸면 끌 수 있습니다.`, "error"); }
      }
      pushUndo();
      p.features[id] = !p.features[id];
      if (id === "fx") p.fx_enabled = p.features.fx;   // 계산이 읽는 외환 스위치
      if (id === "depts" && p.features.depts && M.multiDept(p)) {   // 켜면 부서가 없는 인력은 첫 부서로 (부서를 넣을 때와 같음)
        const d0 = (p.settings.departments || []).find(d => String(d).trim());
        if (d0) p.internal_labor.concat(p.external_labor).forEach(r => { if (!r.dept) r.dept = d0; });
      }
      render();
      UI.toast(`${def.label}을(를) ${p.features[id] ? "켰습니다" : "껐습니다"}.`, "ok");
    },
    setPropOffMode(on) { PC._V.propOffMode = !!on; render(); },
    setEstView(v) { PC._V.estView = v === "matrix" ? "matrix" : "list"; render(); },
    toggleProposalOff(i, level) {   // 제안 단가표: 쓰지 않는 직무 × 등급 칸 (견적 · 인력의 등급 목록에서 빠짐)
      const r = (S.proj.settings.proposal_roles || [])[i];
      if (!r) return;
      pushUndo();
      const off = Array.isArray(r.off) ? r.off : (r.off = []);
      const k = off.indexOf(level);
      if (k >= 0) off.splice(k, 1); else off.push(level);
      render();
    },
    resetFinalCost(i) {
      const row = (S.proj.external_labor || [])[i];
      if (!row || PC.isBlank(row.manual_final_cost)) return;
      pushUndo();
      row.manual_final_cost = "";
      render();
      UI.toast(`${row.name || "외주 인력"}의 최종원가 수기 보정을 초기화했습니다 (투입원가 자동 복원).`, "ok");
    },
    dismissSyncBanner(list) {
      S.syncDismissed[list] = true;
      render();
    },
    async openRateSyncModal(list) {
      const isExt = list === "external_labor";
      const diff = M.countRateSyncDiffs ? M.countRateSyncDiffs(S.proj, isExt) : { diffCnt: 0, ovCnt: 0 };
      const tot = (diff.diffCnt || 0) + (diff.ovCnt || 0);
      const label = isExt ? "외주 인력" : "내부 인력";
      const btns = [{ id: "cancel", label: "취소" }];
      if (diff.ovCnt > 0) btns.push({ id: "all", label: `개별 수정 포함 전체 초기화 (${tot}명)` });
      btns.push({ id: "std", label: diff.diffCnt ? `표준 인력만 최신 반영 (${diff.diffCnt}명)` : "최신 기준단가 다시 맞추기", cls: "primary" });
      const msg = tot
        ? `${label} 중 [기준정보]와 다른 인력이 표준 ${diff.diffCnt}명${diff.ovCnt ? ` · 개별 수정 ${diff.ovCnt}명` : ""} 있습니다.\n\n반영 후에도 Ctrl+Z로 되돌릴 수 있습니다.`
        : `현재 ${label} 전원이 [기준정보] 최신 단가와 일치합니다. 다시 동기화할까요?`;
      const c = await UI.choose("최신 기준단가 불러오기", msg, btns);
      if (!c || c === "cancel") return;
      pushUndo();
      const n = M.syncRateSnapshots(S.proj, isExt, c === "all");
      S.syncDismissed[list] = false;
      render();
      UI.toast(`${label} ${n}명의 기준단가를 최신 [기준정보]로 반영했습니다.`, "ok");
    },
    openRateOverrideModal(i, list) { PC.AppModals.openRateOverrideModal(modCtx(), i, list); },
    openFxEditor(list, i) { PC.AppModals.openFxEditor(modCtx(), list, i); },
    async removeVersion(i) {
      const v = S.proj.versions[i];
      if (!(await UI.confirm("버전 지우기", `${v.no}. ${v.name} 을(를) 지울까요? [저장]을 눌러야 파일에서도 빠집니다.`, "지우기", true))) return;
      pushUndo(true);
      S.proj.versions.splice(i, 1);
      render();
    },
    addRow(list) {
      if (list === "phases" && S.proj.phases.length >= 5) return UI.toast("분할계약은 5회차까지 넣을 수 있습니다.", "error");
      pushUndo();
      listAt(list).push(ROW[list](S.proj));
      unfoldExp(list);
      render();
    },
    toggleExpFold(list) { const f = expFoldOf(); f[list] = !f[list]; render.keepCalc = true; render(); },
    toggleExpFoldAll(fold) { const f = expFoldOf(); Object.keys(f).forEach(k => { f[k] = !!fold; }); render.keepCalc = true; render(); },
    // 이 달부터 나누기: 승진 · 직급 변경 — 고른 달부터의 MM 을 새 줄로 (사번/ID 같음, 인력ID 새로, 새 직급 단가)
    // 단가변경 1차 · 2차 변경월을 단가표(내부 직급 · 외주업체 단가)의 모든 줄에 한 번에 — 단가는 줄마다 넣음
    // 인력 표 ↔ 사번별 보기 (사번/ID 로 합친 읽기 전용 표)
    goInfo() { S.tab = "info"; render(); },
    setExpByPhase(list, i) {   // [분할계약 > 회차별 경비]: 그 경비를 회차별 금액으로 (지금 금액을 회차마다 모아)
      const r = (S.proj[list] || [])[i], d = ((S.calc.details || {})[list] || [])[i];
      if (!r) return;
      pushUndo();
      r.phase_amounts = PC.Calc.phaseAmountsOf(S.proj, d ? (d.orig_monthly || d.calc_monthly) : {});
      r.dist_mode = "by_phase";
      render();
      UI.toast(`${r.name || "경비"} — 회차별 금액배정으로 바꿨습니다. 해제는 [경비] 탭의 분배 방식에서 (지금은 Ctrl+Z 로 되돌림).`, "info");
    },
    // 저장한 프로젝트의 ID 변경: 새 ID · 파일 처리(이름 바꾸기 / 새 파일로 복사)를 고르면 바로 저장 — 파일 이름과 ID 가 어긋나지 않게
    async changeProjectId() {
      if (!S.file) return;
      const cur = S.proj.project_id, taken = new Set((S.list || []).map(x => x.file));
      const r = await UI.form("프로젝트 ID 변경", `지금 ID: ${cur} (파일 ${S.file})\n고르면 바로 저장합니다. 임시 사번/ID(${cur}-I01 …)도 새 ID 로 바뀝니다.`, [
        { key: "id", label: "새 ID", value: cur },
        { key: "mode", label: "파일", value: "rename", choices: [{ v: "rename", t: "파일 이름도 바꾸기 — ID 오타 고침 (예전 파일은 backups/renamed 로)" }, { v: "copy", t: "새 파일로 복사 — 지금 파일은 그대로 두고 새 프로젝트로" }] }
      ], "바꾸고 저장", {
        validate: o => {
          if (!o.id) return "새 ID 를 넣으세요.";
          if (o.id === cur) return "지금 ID 와 같습니다.";
          if (safeId(o.id) !== o.id) return "파일 이름에 쓸 수 없는 글자(\\ / : * ? \" < > | 등)가 있습니다.";
          const f = Store.fileFor({ project_id: o.id });
          return f !== S.file && taken.has(f) ? `이미 있는 프로젝트입니다: ${f}` : "";
        }
      });
      if (!r) return;
      const oldFile = S.file;
      pushUndo();
      S.proj.project_id = r.id;
      M.renameTempEmp(S.proj, cur);
      const newFile = Store.fileFor(S.proj);
      S.renameFrom = r.mode === "rename" && newFile !== oldFile ? oldFile : null;
      S.file = null; S.mtime = null;
      render();
      if (await save(false)) UI.toast(r.mode === "rename" ? `${newFile} 로 저장하고 예전 파일은 backups/renamed 로 옮겼습니다.` : `새 파일 ${newFile} 로 저장했습니다 (${oldFile} 은 그대로).`, "ok");
    },
    goVersions() {
      S.tab = "versions";
      render();
    },
    toggleColGroup(list, grp) {
      const cg = S.colGroups || (S.colGroups = { internal_labor: { orgRole: true, propMeta: false }, external_labor: { orgRole: true, propMeta: false } });
      if (!cg[list]) cg[list] = { orgRole: true, propMeta: false };
      cg[list][grp] = !cg[list][grp];
      try { localStorage.setItem("prjcost.colGroups", JSON.stringify(cg)); } catch (e) {}
      render();
    },
    async removePhase(i) {
      const ph = (S.proj.phases || [])[i] || {};
      const hasAmt = num(ph.revenue) > 0 || !PC.isBlank(ph.override_cost) || Object.values(ph.dept_revenue || {}).some(v => num(v) > 0);
      if (hasAmt && !(await UI.confirm("회차 삭제", `${i + 1}회차에 매출 · 원가가 들어 있습니다. 삭제하시겠습니까? (되돌리기 가능)`, "삭제", true))) return;
      A.removeRow("phases", i);
    },
    setSimTab(tab) { S.simCmp.tab = tab || "vrep"; render(); },
    toggleSimExpand(key) {
      const ex = S.simCmp.expanded || (S.simCmp.expanded = {});
      ex[key] = !ex[key];
      render();
    },
    setSimDetailFilter(f) { S.simCmp.detailFilter = f || "changed"; render(); },
    async addSimVirtualVendor() {
      const st = S.sim.studio || (S.sim.studio = { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} });
      const sysList = (S.proj.settings && S.proj.settings.systems) || [];
      const extGrades = (S.proj.settings && S.proj.settings.external_grades) || ["특급", "고급", "중급", "초급"];
      const f = await UI.form("신규 외주업체 가상 행 추가", "상단 표에 신규 외주업체 행을 바로 추가해 공수·단가를 시뮬레이션합니다.", [
        { key: "sys", label: "시스템", choices: [{ v: "(미지정)", t: "(미지정)" }].concat(sysList.map(x => ({ v: x, t: x }))), value: sysList[0] || "(미지정)" },
        { key: "vendor", label: "업체명", value: "신규협력사" },
        { key: "grade", label: "기술등급", choices: extGrades.map(g => ({ v: g, t: g })), value: extGrades[1] || extGrades[0] || "고급" },
        { key: "mm", label: "투입 MM", value: "3" },
        { key: "rate", label: "월 단가 (원)", value: "8500000" }
      ], "추가");
      if (!f || !String(f.vendor || "").trim()) return;
      const vKey = `${f.sys || "(미지정)"}|${String(f.vendor).trim()}|${f.grade || "고급"}`;
      st.virtual_vendor_edits = st.virtual_vendor_edits || {};
      st.virtual_vendor_edits[vKey] = { manual: true, mm: Math.max(0, PC.pyRound(num(f.mm), 2)), rate: Math.max(0, Math.round(num(f.rate))) };
      render();
    },
    delSimVirtualVendor(vKey) {
      const st = S.sim.studio || {};
      if (st.virtual_vendor_edits) delete st.virtual_vendor_edits[vKey];
      // Also clear any vendor_replaces pointing to this virtual vendor
      const [sys, vnd, grd] = String(vKey || "").split("|");
      Object.entries(st.vendor_replaces || {}).forEach(([gk, cfg]) => {
        if (!cfg) return;
        const [gs, , gg] = gk.split("|");
        const tv = cfg.target_vendor === "__NEW__" ? (String(cfg.custom_vendor_name || "").trim() || "신규협력사") : String(cfg.target_vendor || "").trim();
        if (gs === sys && gg === grd && tv === vnd) delete st.vendor_replaces[gk];
      });
      render();
    },
    runSimGoalSeek() {
      if (S.sandbox && S.sandbox.active) return;
      const g = S.simCmp.goal || "margin";
      if (g === "free") return;
      const bKey = S.simCmp.b || "draft";
      const bSc = bKey.startsWith("sc:") ? (S.proj.scenarios || []).find(x => x.no === Number(bKey.slice(3))) : null;
      const baseP = bSc ? M.normalize(PC.clone(bSc.data), S.proj.settings) : S.proj;
      const baseCalc = bSc ? Calc.calculateProjectCost(baseP, S.master) : S.calc;
      const rawT = (S.simCmp.goalTargets || {})[g];
      const out = Calc.solveSimGoalSeek(baseP, baseCalc, g, rawT, S.master, emptySim());
      S.sim = out.sim;
      if (out.tab) S.simCmp.tab = out.tab;
      S.simCmp.seekBanner = out.seekBanner;
      render();
    },
    toggleEmpView(list) { S.empView = Object.assign({}, S.empView, { [list]: !(S.empView || {})[list] }); render(); },
    async bulkChangeMonths(list) {
      const internal = list === "internal_grades", rows = S.proj.settings[list] || [], months = S.calc.months;
      const vendors = internal ? [] : [...new Set(rows.map(r => r.vendor).filter(Boolean))];
      const f = await UI.form("변경월 일괄 등록", `${internal ? "모든 직급" : "고른 업체의 모든 등급"}에 1차 · 2차 변경월을 넣습니다. 03 처럼 달만 넣으면 프로젝트 기간(${months[0] || ""} ~ ${months[months.length - 1] || ""}) 안에서 그 달이 처음 오는 때로 정합니다 (2차는 1차 뒤). 비운 차수는 그대로 둡니다.`, [
        ...(internal ? [] : [{ key: "vendor", label: "업체", choices: [{ v: "", t: "모든 업체" }].concat(vendors.map(v => ({ v, t: v }))), value: "" }]),
        { key: "m1", label: "1차 변경월", value: internal ? "03" : "", ph: "03 또는 2026-03" },
        { key: "m2", label: "2차 변경월", value: internal ? "05" : "", ph: "05 또는 2026-05" }], "등록");
      if (!f) return;
      const x = M.changeMonths(months, f.m1, f.m2);
      if (x.error) return UI.toast(x.error, "error");
      if (!x.ym1 && !x.ym2) return UI.toast("넣은 변경월이 없습니다.", "error");
      const target = rows.filter(r => internal || !f.vendor || r.vendor === f.vendor);
      pushUndo();
      target.forEach(r => { if (x.ym1) r.chg1_ym = x.ym1; if (x.ym2) r.chg2_ym = x.ym2; });
      render();
      UI.toast(`${target.length}줄에 변경월을 넣었습니다 — ${[x.ym1 && `1차 ${x.ym1}`, x.ym2 && `2차 ${x.ym2}`].filter(Boolean).join(" · ")}. 줄마다 변경 단가를 넣으세요.`, "ok");
    },
    async splitRow(list, i) {
      const row = S.proj[list][i], months = S.calc.months.filter(m => num((row.mm || {})[m]));
      if (months.length < 2) return UI.toast("MM 이 들어간 달이 2개 이상이어야 나눌 수 있습니다.", "error");
      const internal = list === "internal_labor";
      const grades = internal ? (S.proj.settings.internal_grades || []).map(g => g.grade) : S.proj.settings.external_grades || [];
      const f = await UI.form("이 달부터 나누기", `${row.name || ""} — 고른 달부터의 MM 을 새 줄로 옮깁니다. 사번/ID 는 같고 인력ID 는 새로 받습니다.`, [
        { key: "from", label: "새 줄이 시작하는 달", choices: months.slice(1).map(m => ({ v: m, t: m })), value: months[Math.floor(months.length / 2)] },
        { key: "grade", label: internal ? "새 직급" : "새 기술등급", choices: grades.map(g => ({ v: g, t: g })), value: row.grade || grades[0] },
        { key: "role", label: "역할 (바뀌면)", value: row.role || "" }], "나누기");
      if (!f) return;
      pushUndo();
      const patch = { grade: f.grade, role: f.role };
      if (internal) { const g = (S.proj.settings.internal_grades || []).find(x => x.grade === f.grade); if (g && f.grade !== row.grade) patch.base_rate = num(g.rate); }
      const copy = M.splitRow(S.proj, list, i, f.from, patch);
      render();
      UI.toast(`${f.from} 부터 새 줄로 나눴습니다 — ${copy.staff_id} (${copy.grade}), 사번/ID ${copy.emp_id}. Ctrl+Z 로 되돌릴 수 있습니다.`, "ok");
    },
    removeRow(list, i) {
      pushUndo();
      const arr = listAt(list);
      const removed = arr[i];
      arr.splice(i, 1);
      if (list === "phases") {
        S.phaseHidden = {};
        ["general_expenses", "custom_costs"].forEach(k => (S.proj[k] || []).forEach(e => { if (Array.isArray(e.phase_amounts)) e.phase_amounts.splice(i, 1); }));   // 회차별 금액도 같은 칸을 지움
      }
      if ((list === "general_expenses" || list === "custom_costs" || list === "materials") && S.sim && S.sim.expense_overrides) {
        const nextOv = {};
        Object.entries(S.sim.expense_overrides).forEach(([k, val]) => {
          const prefix = `${list}:`;
          if (!k.startsWith(prefix)) { nextOv[k] = val; return; }
          const idx = Number(k.slice(prefix.length));
          if (idx < i) nextOv[k] = val;
          else if (idx > i) nextOv[`${prefix}${idx - 1}`] = val;
        });
        S.sim.expense_overrides = nextOv;
      }
      if (S.selRow && S.selRow[list] !== undefined) {
        S.selRow[list] = Math.max(0, Math.min(arr.length - 1, S.selRow[list]));
      }
      render();
    },
    undo, redo,
    // 총 MM 을 기간에 고르게 (끝자리는 마지막 달에)
    distribute(list, i) {   // 총 MM 을 전체 기간에 고르게
      const row = S.proj[list][i], months = S.calc.months, total = num(row.target_mm);
      if (!PC.inRange(total, "mm")) return UI.toast("총 MM 이 너무 큽니다 (100,000 까지).", "error");
      if (!months.length) return;
      pushUndo();
      row.mm = spread(total, months);
      syncTotal(row);
      render();
    },
    // 기간을 골라 그 기간에만 나눔 (기간 밖의 달: 0 으로 / 그대로)
    async distributeRange(list, i) {
      const row = S.proj[list][i], months = S.calc.months;
      if (!months.length) return;
      const ch = months.map(m => ({ v: m, t: m }));
      const f = await UI.form("기간 배분", `${row.name || ""} — 고른 기간의 달에 MM 을 고르게 나눕니다.`, [
        { key: "from", label: "시작월", choices: ch, value: months[0] }, { key: "to", label: "종료월", choices: ch, value: months[months.length - 1] },
        { key: "mm", label: "이 기간에 넣을 MM", value: String(num(row.target_mm) || "") },
        { key: "rest", label: "기간 밖의 달", choices: [{ v: "zero", t: "0 으로 비움" }, { v: "keep", t: "지금 값 그대로" }], value: "zero" }], "배분");
      if (!f) return;
      const sel = months.filter(m => m >= (f.from < f.to ? f.from : f.to) && m <= (f.from < f.to ? f.to : f.from)), total = PC.pyRound(num(f.mm), 2);
      if (!sel.length || !(total > 0) || !PC.inRange(total, "mm")) return UI.toast("기간과 MM 을 확인하세요.", "error");
      pushUndo();
      row.mm = Object.assign(f.rest === "keep" ? Object.assign({}, row.mm) : {}, spread(total, sel));
      syncTotal(row);
      render();
      UI.toast(`${sel[0]} ~ ${sel[sel.length - 1]} (${sel.length}개월)에 ${total} MM 을 나눴습니다 — 총 MM ${row.target_mm}`, "ok");
    },
    addMmOverhead() {
      pushUndo();
      const accs = S.proj.settings.expense_accounts || (S.proj.settings.expense_accounts = []);
      const name = nextUniqueMmName(accs, "mm_internal");
      accs.push({ account: name, category: "mm_internal", unit_amount: 0, desc: "" });
      unfoldExp("mm_overheads");
      render(`settings.expense_accounts.${accs.length - 1}.account`);
    },
    insertMmOverhead(i) {
      pushUndo();
      const accs = S.proj.settings.expense_accounts || (S.proj.settings.expense_accounts = []);
      const ref = accs[i];
      const cat = (ref && (ref.category === "mm_internal" || ref.category === "mm_external")) ? ref.category : "mm_internal";
      const pos = Math.min(accs.length, Math.max(0, Number(i) + 1));
      const name = nextUniqueMmName(accs, cat);
      accs.splice(pos, 0, { account: name, category: cat, unit_amount: 0, desc: "" });
      render(`settings.expense_accounts.${pos}.account`);
    },
    sortRows(list) {   // 기준정보 순서로 줄 세우기
      pushUndo();
      S.proj[list] = Calc.orderRows(list, S.proj[list], S.proj.settings);
      render();
      UI.toast("기준정보에 등록한 순서로 줄을 세웠습니다. Ctrl+Z 로 되돌릴 수 있습니다.");
    },
    insertRow(list, i) {   // 이 줄 아래에 새 줄 (위아래로 여러 번 옮기지 않아도 되게)
      const l = listAt(list), row = ROW[list](S.proj);
      pushUndo();
      const pos = i + 1;
      l.splice(pos, 0, row);
      if ((list === "general_expenses" || list === "custom_costs" || list === "materials") && S.sim && S.sim.expense_overrides) {
        const nextOv = {};
        const prefix = `${list}:`;
        Object.entries(S.sim.expense_overrides).forEach(([k, val]) => {
          if (!k.startsWith(prefix)) { nextOv[k] = val; return; }
          const idx = Number(k.slice(prefix.length));
          nextOv[idx >= pos ? `${prefix}${idx + 1}` : k] = val;
        });
        S.sim.expense_overrides = nextOv;
      }
      render(typeof row === "object" && row ? `${list}.${pos}.${Object.keys(row)[0]}` : `${list}.${pos}`);
    },
    moveRow(list, i, dir) {   // 기준정보 목록의 순서 바꾸기
      const l = listAt(list), j = i + dir;
      if (j < 0 || j >= l.length) return;
      pushUndo();
      [l[i], l[j]] = [l[j], l[i]];
      render();
    },
    addFixedEstimateItem() {
      pushUndo();
      S.proj.estimate.items.push({ item_name: "해외 출장비", spec: "실비/고정", qty: 1, unit_price: 0, no_discount: true, memo: "할인 제외 고정비" });
      render();
    },
    setSimCompare(key, val) {
      if (key === "b" && S.simCmp.b !== val) {
        S.sim = emptySim();
      }
      S.simCmp[key] = val;
      render();
    },
    resetSimSection(sec) {
      const st = S.sim.studio || (S.sim.studio = { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} });
      if (sec === "vrep") {
        st.vendor_replaces = {}; st.virtual_vendor_edits = {};
      } else if (sec === "swap") {
        st.swaps = {};
      } else if (sec === "ai") {
        st.ai_cuts = {}; st.ai_license_won = 0;
      } else if (sec === "rev") {
        st.est_mm_overrides = {};
        Object.assign(S.sim, { revenue_delta_pct: 0, revenue_delta_won: 0, use_estimate_discounts: false, est_stage: "", est_discount1: "", est_discount2: "" });
      } else if (sec === "exp") {
        S.sim.expense_pct = 0; S.sim.expense_delta_won = 0; S.sim.expense_overrides = {};
      } else if (sec === "direct") {
        S.sim.internal_mm_pct = 0; S.sim.internal_rate_pct = 0; S.sim.external_mm_pct = 0; S.sim.external_rate_pct = 0;
        S.sim.vendor_grade_deltas = {}; S.sim.staff_overrides = {};
      } else if (sec === "ext") {
        S.sim.external_mm_pct = 0; S.sim.external_rate_pct = 0; S.sim.vendor_grade_deltas = {};
        Object.keys(S.sim.staff_overrides || {}).forEach(k => { if (k.startsWith("external_labor:")) delete S.sim.staff_overrides[k]; });
      } else if (sec === "int") {
        S.sim.internal_mm_pct = 0; S.sim.internal_rate_pct = 0;
        Object.keys(S.sim.staff_overrides || {}).forEach(k => { if (k.startsWith("internal_labor:")) delete S.sim.staff_overrides[k]; });
      }
      render();
    },
    resetSimStaff(kind, idx) {
      if (S.sim.staff_overrides) delete S.sim.staff_overrides[`${kind}:${idx}`];
      render();
    },
    resetSimExp(kind, idx) {
      if (S.sim.expense_overrides) delete S.sim.expense_overrides[`${kind}:${idx}`];
      render();
    },
    async saveScenario() {
      const p = S.proj;
      const bKey = S.simCmp.b || "draft";
      const bSc = bKey.startsWith("sc:") ? (p.scenarios || []).find(x => x.no === Number(bKey.slice(3))) : null;
      const baseP = bSc ? M.normalize(PC.clone(bSc.data), p.settings) : p;
      const res = Calc.simulateProject(baseP, S.sim, S.master);
      const names = (p.scenarios || []).map(x => x.name);
      const f = await UI.form("시뮬레이션 시나리오 저장", "현재 시뮬레이션 결과(대상 B)에 이름을 붙여 저장합니다. 이미 있는 이름을 고르면 덮어씁니다.",
        [{ key: "name", label: "시나리오 이름", value: M.nextScenarioName(p), options: [...new Set(names.concat(M.SCENARIO_NAMES))] },
         { key: "memo", label: "메모", ph: "예: 외주 1명 감축 + 테크파트너 단가 30만원 인하", multiline: true }], "시나리오 저장");
      if (!f) return;
      if (!f.name) return UI.toast("시나리오 이름을 넣으세요.", "error");
      const existIdx = (p.scenarios || []).findIndex(x => x.name === f.name);
      if (existIdx >= 0) return A.overwriteScenario(existIdx, f.memo);
      pushUndo(true);
      const no = (p.scenarios || []).reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
      p.scenarios = (p.scenarios || []).concat([{ no, name: f.name, memo: f.memo, saved_at: PC.nowText(), data: M.snapshot(res.simProject) }]);
      S.simCmp.b = `sc:${no}`;
      S.sim = emptySim();
      render();
      UI.toast(`시나리오 ${no}. ${f.name} 을(를) 저장했습니다. [저장]을 눌러야 파일에 기록됩니다.`, "ok");
    },
    async overwriteScenario(i, memo) {
      const p = S.proj, sc = (p.scenarios || [])[i];
      if (!sc) return;
      if (!(await UI.confirm("시나리오 덮어쓰기", `${sc.no}. ${sc.name} (${sc.saved_at}) 을(를) 현재 시뮬레이션 결과로 덮어씁니다.`, "덮어쓰기", true))) return;
      const bKey = S.simCmp.b || "draft";
      const bSc = bKey.startsWith("sc:") ? (p.scenarios || []).find(x => x.no === Number(bKey.slice(3))) : null;
      const baseP = bSc ? M.normalize(PC.clone(bSc.data), p.settings) : p;
      const res = Calc.simulateProject(baseP, S.sim, S.master);
      pushUndo(true);
      Object.assign(sc, { saved_at: PC.nowText(), data: M.snapshot(res.simProject) }, memo ? { memo } : {});
      S.simCmp.b = `sc:${sc.no}`;
      S.sim = emptySim();
      render();
      UI.toast(`시나리오 ${sc.no}. ${sc.name} 을(를) 덮어썼습니다.`, "ok");
    },
    async removeScenario(i) {
      const sc = (S.proj.scenarios || [])[i];
      if (!sc) return;
      if (!(await UI.confirm("시나리오 지우기", `${sc.no}. ${sc.name} 을(를) 지울까요? Ctrl+Z 로 되돌릴 수 있습니다.`, "지우기", true))) return;
      pushUndo(true);
      S.proj.scenarios.splice(i, 1);
      if (S.simCmp.a === `sc:${sc.no}`) S.simCmp.a = "now";
      if (S.simCmp.b === `sc:${sc.no}`) S.simCmp.b = "draft";
      render();
    },
    async commitScenario(i) {
      if (S.sandbox && S.sandbox.active) return A.endSandbox();
      const p = S.proj;
      let targetProj, label;
      if (i >= 0 && (p.scenarios || [])[i]) {
        targetProj = M.restoreScenario(p, p.scenarios[i], S.master);
        label = `시나리오 ${p.scenarios[i].no}. ${p.scenarios[i].name}`;
      } else {
        const bKey = S.simCmp.b || "draft";
        const bSc = bKey.startsWith("sc:") ? (p.scenarios || []).find(x => x.no === Number(bKey.slice(3))) : null;
        const baseP = bSc ? M.normalize(PC.clone(bSc.data), p.settings) : p;
        const res = Calc.simulateProject(baseP, S.sim, S.master);
        targetProj = res.simProject;
        targetProj.versions = p.versions || [];
        targetProj.scenarios = p.scenarios || [];
        targetProj.project_id = p.project_id;
        label = bSc ? `시나리오 ${bSc.no}. ${bSc.name} (수정본)` : "현재 정식 예산 (수정본)";
      }
      M.ensureStaffIds(targetProj);
      if (M.ensureRateSnapshots) M.ensureRateSnapshots(targetProj);
      S.simCmp.b = "draft";
      await A.startSandbox(targetProj, label);
    },
    resetSim() {
      S.sim = emptySim();
      S.simCmp.seekBanner = null;
      render();
    },
    simExpPct(pct) { S.sim.expense_pct = num(pct); S.sim.expense_delta_won = 0; render(); },
    applyEstimate(stage) {
      const stKey = stage || S.calc.estimate.apply_stage || "initial";
      const stObj = (S.calc.estimate.stages || {})[stKey] || S.calc.estimate;
      const sup = num(stObj.supply_total);
      if (sup <= 0) return UI.toast("선택한 단계의 견적 공급가액이 0원입니다. 품목을 먼저 넣으세요.", "error");
      pushUndo();
      S.proj.contract_revenue = sup;
      S.proj.estimate.apply_stage = stKey;
      S.proj.estimate.applied_to_revenue = true;
      render();
      UI.toast(`${stObj.label || "견적"} 공급가액 ${won(sup)}원을 계약 매출로 넣었습니다.`, "ok");
    },
    // 샘플 프로젝트 추가: 예시 자료로 새 프로젝트(저장 전)를 엶 — 지금 프로젝트 파일은 그대로
    async addSample() {
      if (!(await UI.confirm("샘플 프로젝트 추가", "예시 자료가 든 새 프로젝트를 엽니다. 지금 프로젝트 파일은 그대로이고, 샘플은 [저장]해야 파일로 남습니다.", "추가"))) return;
      if (!(await guardDirty())) return;
      setProject(M.sampleProject(S.master), null, null);
      UI.toast("샘플 프로젝트를 열었습니다 — 저장 전입니다.");
    },
    // 마스터를 이 프로젝트에 반영: 무엇이 바뀌는지 보여 주고 (항목 더하기 · 같은 이름은 마스터 값으로)
    async applyMaster() {
      const changes = M.masterChanges(S.proj.settings, S.master).filter(x => !x.startsWith("(마스터에 없음)"));
      if (!changes.length) return UI.toast("이 프로젝트의 기준정보가 이미 마스터와 같습니다.");
      if (!(await UI.confirm("마스터 반영", `${changes.length}가지가 바뀝니다 (이미 있는 항목의 금액 · 프로젝트에서 더한 항목 · 외주업체 단가 · 시스템은 그대로):\n\n${changes.slice(0, 15).join("\n")}${changes.length > 15 ? `\n… 외 ${changes.length - 15}가지` : ""}`, "반영"))) return;
      pushUndo();
      S.proj.settings = M.mergeMaster(S.proj.settings, S.master);
      render();
      UI.toast("마스터를 반영했습니다 (기준정보 이름 · 날짜는 이 프로젝트 것 그대로). Ctrl+Z 로 되돌릴 수 있습니다.", "ok");
    },
    // 이 프로젝트의 기준정보(프로젝트 전용 제외)를 폴더의 마스터로 — 이름 · 날짜를 붙여 (이전 마스터는 backups 에)
    async saveDefaults() {
      if (!guardSandbox()) return;
      if (!(await needFolder())) return;
      const gap = M.masterGap(S.proj.settings, S.master);
      if (gap && gap.older && !(await UI.confirm("더 오래된 기준정보입니다", `이 프로젝트의 기준정보 「${gap.project}」 는 폴더 마스터 「${gap.master}」 보다 오래됐습니다.\n계속하면 폴더 마스터의 목록을 이 프로젝트의 예전 목록으로 덮어씁니다 (지금 마스터는 backups 폴더에 남음).`, "그래도 덮어쓰기", true))) return;
      const today = new Date().toISOString().slice(0, 10);
      const f = await UI.form("마스터로 저장", "이 프로젝트의 마스터 목록(직급 · 기술등급 · 제안 직무/등급 · 영역 · 경비 계정 · 부서 · 결재자)을 폴더의 마스터(master_rates.xlsx)로 저장합니다. 금액 · 외주업체 · 시스템은 넣지 않습니다. 이전 마스터는 backups 폴더에 남습니다.",
        [{ key: "name", label: "마스터 이름 (배포 구분용)", value: ((S.master || {}).master_version || {}).name || `${today.slice(0, 7)} 전사 기준정보` }], "저장");
      if (!f) return;
      const st = M.masterOf(S.proj.settings);
      st.master_version = { name: f.name, date: today };
      await Store.saveMaster(st);
      S.master = clone(st);
      pushUndo();
      S.proj.settings.master_version = clone(st.master_version);
      render();
      UI.toast(`마스터로 저장했습니다 — ${f.name} (master/master_rates.xlsx)`, "ok");
    },
    // 배포용 마스터 파일 내려받기
    exportMaster() {
      const m = S.master || M.masterOf(S.proj.settings);
      UI.download(X.build(W.masterSheets(M.masterOf(m))), `master_rates_${(m.master_version && m.master_version.date) || new Date().toISOString().slice(0, 10)}.xlsx`);
    },
    // 본사에서 받은 마스터 파일로 폴더의 마스터를 바꿈 (바뀌는 것을 먼저 보여 줌)
    async uploadMaster(fileObj) {
      if (!guardSandbox()) return;
      if (!(await needFolder())) return;
      let next;
      try { next = W.settingsFrom(await X.read(fileObj), M.defaultSettings()); } catch (e) { return UI.toast(`마스터 파일을 읽지 못했습니다: ${e.message}`, "error"); }
      next = M.masterOf(next);
      const changes = M.masterChanges(M.masterOf(S.master || {}), next);
      const v = next.master_version || {};
      if (!(await UI.confirm("마스터 파일 올리기", `${fileObj.name}${v.name ? ` — ${v.name}${v.date ? ` (${v.date})` : ""}` : ""}\n폴더의 마스터를 이 파일로 바꿉니다 (지금 마스터는 backups 에 남음).\n\n${changes.length ? changes.slice(0, 15).join("\n") + (changes.length > 15 ? `\n… 외 ${changes.length - 15}가지` : "") : "바뀌는 것이 없습니다."}\n\n이미 만든 프로젝트는 그대로이고, 필요하면 [마스터를 이 프로젝트에 반영]을 누르세요.`, "바꾸기"))) return;
      await Store.saveMaster(next);
      S.master = clone(next);
      render();
      UI.toast("폴더의 마스터를 바꿨습니다.", "ok");
    },
    // 인력 계획의 제안 직무 · 등급별 MM 으로 견적 인건비 줄 만들기 (견적 MM 은 뒤에 고쳐도 됨)
    async estimateFromPlan() {
      const r = Calc.estimateFromPlan(S.calc);
      if (!r.labor.length) return UI.toast("제안 직무 · 등급을 넣은 인력이 없습니다. 내부 · 외주 인력 표의 [제안 직무] · [제안 등급]을 먼저 고르세요.", "error");
      if ((S.proj.estimate.labor || []).length && !(await UI.confirm("인력 계획에서 가져오기", "지금 인건비 줄을 인력 계획으로 바꿉니다.", "바꾸기"))) return;
      pushUndo();
      S.proj.estimate.labor = r.labor;
      render();
      UI.toast(`${r.labor.length}줄을 만들었습니다${r.missing.length ? ` — 제안 직무 · 등급이 없는 인력 ${r.missing.length}명(${r.missing.slice(0, 3).join(", ")}${r.missing.length > 3 ? " …" : ""})은 빠짐` : ""}.`, r.missing.length ? "error" : "ok");
    },
    toggleTheme() {
      const cur = document.documentElement.dataset.theme || "light";
      const idx = THEMES.findIndex(t => t.id === cur);
      const next = THEMES[(idx + 1) % THEMES.length].id;
      document.documentElement.dataset.theme = next;
      renderTheme();
      try { localStorage.setItem("prjcost.theme", next); } catch (e) { /* 저장 못 해도 이번 화면은 바뀜 */ }
    },
    toggleFull() {   // 월별 표 화면(내부 · 외주 · 경비): 상단바 · 요약 · 탭을 가리고 제목줄부터 화면 전체로
      S.full = !S.full;
      render();
      window.scrollTo(0, 0);
    },
    async connectFolder() {
      if (!guardSandbox()) return;
      if (!(await guardDirty())) return;
      try { await Store.connect(); } catch (e) { if (e.name !== "AbortError") UI.toast(`폴더를 열지 못했습니다: ${e.message}`, "error"); return; }
      await afterConnect(true);
    },
    async reconnect() {
      const r = await Store.restore(true);
      if (r.ok) await afterConnect(false); else UI.toast("폴더 사용을 허락하지 않았습니다.", "error");
    },
    async newProject() {
      if (!guardSandbox()) return;
      if (!(await guardDirty())) return;
      const srcs = (S.list || []).map(x => x.file).concat(S.settingsFiles || []);
      // 사용 기능 6개를 고름 (새 프로젝트는 모두 끔). 설정을 복사할 프로젝트를 고르면 그 프로젝트의 선택을 처음 값으로
      const fields = (srcs.length ? [{ key: "from", label: "설정 복사할 프로젝트", value: "", choices: [{ v: "", t: "복사 안 함 (기본값)" }].concat(srcs.map(f => ({ v: f, t: f }))) }] : [])
        .concat(M.FEATURES.map(x => ({ key: `f_${x.id}`, label: x.label, hint: x.desc, check: true, value: false })));
      let pickSeq = 0;
      const onChange = async (key, value, set) => {
        if (key !== "from") return;
        const seq = ++pickSeq;
        let f = M.allFeatures(false);
        if (value) { try { f = (await Store.readSettingsSource(value)).features || f; } catch (e) { console.warn("[App] features of", value, e); } }
        if (seq === pickSeq) M.FEATURE_IDS.forEach(id => set(`f_${id}`, !!f[id]));
      };
      const r = await UI.form("새 프로젝트", `${srcs.length ? "다른 프로젝트의 설정(단가 · 경비 계정 · 조직 · 결재자)을 복사해 시작할 수 있습니다. 비우면 마스터 기본값으로 시작합니다.\n" : ""}사용 기능: 켠 기능만 화면에 보입니다 — 나중에 [기준정보 > 프로젝트 설정 > 사용 기능]에서 바꿀 수 있습니다.`, fields, "만들기", { onChange });
      if (!r) return;
      const from = r.from || "";
      const p = M.newProject(S.master);
      M.FEATURE_IDS.forEach(id => { p.features[id] = !!r[`f_${id}`]; });
      let copied = !!from;
      if (from) {
        try {
          const src = await Store.readSettingsSource(from);
          p.settings = PC.SettingsIO.importSettings(p, src.settings, { mode: "replace", groups: src.groups }).settings;
        } catch (e) { UI.toast(`설정을 읽지 못해 기본값으로 시작합니다: ${e.message}`, "error"); copied = false; }
      }
      const use = M.featureUse(p);   // 복사한 설정에 자료(외주 단가 변경 · 근무지 가중치 등)가 있으면 켜기만
      M.FEATURE_IDS.forEach(id => { if (use[id] > 0) p.features[id] = true; });
      p.fx_enabled = p.features.fx;
      setProject(p, null, null);
      if (from && copied) UI.toast(`${from} 의 설정을 복사해 새 프로젝트를 만들었습니다.`, "ok");
    },
    // [기준정보 > 설정 주고받기]
    async importSettingsFrom() {
      if (!guardSandbox()) return;
      const f = ($("sioSource") || {}).value;
      if (!f) return UI.toast("가져올 파일을 고르세요.", "error");
      try { await applySettingsSource(await Store.readSettingsSource(f)); } catch (e) { UI.toast(e.message, "error"); }
    },
    async exportSettingsXlsx() {
      const p = S.proj, blob = await X.build(PC.SettingsIO.sheets(p.settings, { project_id: p.project_id, project_name: p.project_name, version: PC.CONFIG.VERSION, saved_at: PC.nowText ? PC.nowText() : new Date().toISOString() }));
      const name = Store.settingsFileFor(p);
      if (Store.dir) {
        try { await Store.saveSettingsFile(name, blob); await refreshList(); render(); return UI.toast(`설정 엑셀을 저장했습니다 — projects/${name}`, "ok"); }
        catch (e) { UI.toast(`폴더에 저장하지 못해 내려받습니다: ${e.message}`, "error"); }
      }
      UI.download(blob, name);
    },
    async uploadSettings(fileObj) {
      if (!guardSandbox()) return;
      try { await applySettingsSource(await Store.settingsFromFile(fileObj)); } catch (e) { UI.toast(`설정 파일을 읽지 못했습니다: ${e.message}`, "error"); }
    },
    async openSelected() {
      if (!guardSandbox()) { const sel = $("projectSelect"); if (sel) sel.value = S.file || ""; return; }
      const sel = $("projectSelect"), file = sel.value;
      if (!file || file === S.file) return;
      if (!(await guardDirty())) { sel.value = S.file || ""; return; }
      await openFile(file);
    },
    async deleteProject() {
      if (!guardSandbox()) return;
      if (!S.file) return;
      if (!(await UI.confirm("프로젝트 지우기", `${S.file} 을(를) 지웁니다.\n파일은 backups/deleted 폴더로 옮겨지므로 되살릴 수 있습니다.`, "지우기", true))) return;
      try {
        const where = await Store.deleteProject(S.file);
        UI.toast(`지웠습니다 (보관: ${where})`, "ok");
        setProject(M.newProject(S.master), null, null);
        await refreshList();
      } catch (e) { UI.toast(e.message, "error"); }
    },
    save: () => save(false),
    exportTemplate() { return PC.AppExport.exportTemplate(modCtx()); },
    buildBuiltinTemplates() { return PC.AppExport.buildBuiltinTemplates(modCtx()); },
    exportProject() { if (!guardSandbox()) return; return PC.AppExport.exportProject(modCtx()); },
    exportReport() { return PC.AppExport.exportReport(modCtx()); }
  };

  // ---------------- 열기 · 저장 ----------------
  function setProject(p, file, mtime) {
    S.proj = p; S.file = file; S.mtime = mtime;
    S.past = []; S.future = [];
    S.expFold = {};
    S.simCmp = { a: "now", b: "draft", tab: "cmp", edit: "goal", goal: "margin", goalTargets: {}, seekBanner: null, detailFilter: "changed", expanded: {}, vendor: "", area: "__ALL__", detailInt: false, detailExt: false, showScList: false, showVgCards: false, showLeftOverride: false };
    S.sim = emptySim();
    M.ensureStaffIds(p);   // 예전 파일 · 샘플: 열 때 채운 번호는 '고침'으로 치지 않음
    if (M.ensureRateSnapshots) M.ensureRateSnapshots(p);
    S.selRow = { internal_labor: 0, external_labor: 0 };
    S.syncDismissed = { internal_labor: false, external_labor: false };
    S.masterChanged = false;
    markSaved();
    render();
    renderList();
    setTimeout(() => checkSandboxRecovery(), 120);
  }
  // 열 때 한 줄 알림: 프로젝트는 자기 기준정보(그때 단가)로 계산하고 폴더 마스터는 그대로
  const masterGapText = g => `이 프로젝트는 「${g.project}」 기준정보로 만들어졌습니다 (폴더 마스터: ${g.master}) — 프로젝트의 기준정보로 계산하며, 마스터는 바뀌지 않습니다.`;
  async function openFile(file) {
    try {
      const r = await Store.loadProject(file, S.master);
      setProject(r.project, file, r.mtime);
      const note = S.noted.has(file) ? "" : M.legacyNote(r.raw, curCalc());
      S.noted.add(file);
      const gap = M.masterGap(r.project.settings, S.master);
      const fnote = M.featureNote(r.project);
      if (note) { UI.choose("계산 방식이 바뀐 자료가 있습니다", note, [{ id: "ok", label: "확인", cls: "primary" }]); if (fnote) UI.toast(fnote, "ok"); }
      else UI.toast(`${r.project.project_id} 을(를) 열었습니다.${gap ? ` ${masterGapText(gap)}` : ""}${fnote ? `\n${fnote}` : ""}`);
    } catch (e) { UI.toast(e.message, "error"); await refreshList(); }
  }
  // 가져온 설정 → 고르기 창 → 적용 (단가가 바뀌면 [단가 불러오기] 알림)
  async function applySettingsSource(src) {
    const pick = await PC.AppModals.openSettingsImportModal(S.proj, src);
    if (!pick) return;
    const r = PC.SettingsIO.importSettings(S.proj, src.settings, pick);
    pushUndo();
    S.proj.settings = r.settings;
    S.masterChanged = true;
    S.syncDismissed = { internal_labor: false, external_labor: false };
    render();
    UI.toast(`설정을 가져왔습니다 — ${r.changes.filter(c => c.kind !== "keep").length}가지 바뀜 (Ctrl+Z 로 되돌림)`, "ok");
  }
  async function refreshList() {
    S.list = Store.dir ? await Store.listProjects() : [];
    S.settingsFiles = Store.dir ? await Store.listSettingsFiles() : [];
    renderList();
  }
  // 바뀐 내용이 있으면 먼저 묻기: 저장 / 버리기 / 취소 → 계속해도 되면 true
  async function guardDirty() {
    if (!isDirty()) return true;
    const c = await UI.choose("저장하지 않은 변경", `${S.proj.project_id} 에 저장하지 않은 변경이 있습니다.`,
      [{ id: "cancel", label: "취소" }, { id: "discard", label: "버리기", cls: "danger" }, { id: "save", label: "저장하고 계속", cls: "primary" }]);
    if (c === "save") return save(false);
    return c === "discard";
  }
  async function needFolder() {
    if (Store.dir) return true;
    if (!Store.supported) { UI.toast("이 브라우저는 폴더 저장을 지원하지 않습니다. 크롬이나 엣지로 여세요.", "error"); return false; }
    const ok = await UI.confirm("폴더 연결", "프로젝트 엑셀을 저장할 폴더를 먼저 고르세요.\n예전에 쓰던 data 폴더를 고르면 그 프로젝트들을 그대로 씁니다.", "폴더 고르기");
    if (!ok) return false;
    try { await Store.connect(); } catch (e) { return false; }
    await afterConnect(false);
    return true;
  }
  async function save(force) {
    if (S.sandbox && S.sandbox.active) {
      try {
        localStorage.setItem(SANDBOX_LS_KEY, JSON.stringify({
          projId: S.proj.project_id, file: S.file,
          baseSnap: S.sandbox.baseSnap, draftSnap: M.snapshot(S.proj), savedAt: PC.nowText()
        }));
        S.sandbox.tempSavedAt = PC.nowText();
        markSaved(); renderSaveState();
        UI.toast("시뮬레이션 임시저장을 완료했습니다 (원본 파일은 변경되지 않음).", "ok");
        return true;
      } catch (e) {
        UI.toast(`시뮬레이션 임시저장에 실패했습니다: ${e.message}`, "error");
        return false;
      }
    }
    // 기준정보 목록에 없는 값(붙여넣기 등): 비우고 저장 / 기준정보에 더하고 저장 / 취소
    const refs = M.unknownRefs(S.proj);
    if (refs.length) {
      const addable = refs.filter(x => x.add).length;
      const sample = [...new Set(refs.map(x => `${x.label} '${x.value}'`))].slice(0, 6).join(", ");
      const pick = await UI.choose("목록에 없는 값", `인력 표에 기준정보 목록에 없는 값이 ${refs.length}칸 있습니다 (빨간 칸).\n${sample}${refs.length > 6 ? " …" : ""}\n\n기준정보에 더할 수 있는 것: ${addable}칸 (영역 · 시스템 · 부서 · 근무지 · 기술등급 · 제안 등급). 직급 · 협력사 · 제안 직무는 단가가 따르므로 비웁니다.`,
        [{ id: "cancel", label: "취소" }, { id: "blank", label: "빈값으로 저장" }].concat(addable ? [{ id: "add", label: "기준정보에 추가하고 저장", cls: "primary" }] : []));
      if (pick !== "blank" && pick !== "add") return false;
      pushUndo();
      M.fixUnknownRefs(S.proj, refs, pick);
      render();
    }
    if (!Store.dir && !Store.supported) {   // 폴더를 못 쓰는 브라우저: 파일로 내려받기
      UI.download(X.build(W.projectSheets(S.proj, curCalc(), [])), `${safeId(S.proj.project_id)}.xlsx`);
      markSaved(); renderSaveState();
      return true;
    }
    if (!(await needFolder())) return false;
    const file = S.file || Store.fileFor(S.proj);
    if (!S.file && await Store.exists(file)) {
      const ok = await UI.confirm("같은 ID 의 파일이 있습니다", `projects/${file} 이(가) 이미 있습니다. 덮어쓸까요?\n지금 파일은 backups 폴더에 남습니다. 다른 프로젝트라면 [취소] 후 프로젝트 ID 를 바꾸세요.`, "덮어쓰기", true);
      if (!ok) return false;
    }
    // 더 쓰지 않는 예전 비율 방식 인비례 값은 저장할 때 지움 (열 때 이미 알림)
    ["internal_overhead_ratio", "external_overhead_ratio"].forEach(k => { delete S.proj.settings[k]; });
    try {
      S.mtime = await Store.saveProject(S.proj, curCalc(), file, force ? null : S.mtime);
    } catch (e) {
      if (e.code !== "CHANGED") { UI.toast(`저장하지 못했습니다: ${e.message}`, "error"); return false; }
      const c = await UI.choose("파일이 바뀌었습니다", `${e.message}\n\n[덮어쓰기]를 누르면 바뀐 파일은 backups 폴더에 남기고 지금 내용으로 저장합니다.`,
        [{ id: "cancel", label: "취소" }, { id: "reload", label: "다시 불러오기" }, { id: "force", label: "덮어쓰기", cls: "danger" }]);
      if (c === "reload") { await openFile(file); return false; }
      return c === "force" ? save(true) : false;
    }
    S.file = file;
    if (S.renameFrom && S.renameFrom !== file) {   // ID 를 바꾸며 '파일 이름도 바꾸기'를 고른 경우: 예전 파일은 backups 로
      try { await Store.retireFile(S.renameFrom); } catch (e) { console.warn("[App] old file move", e); UI.toast(`예전 파일을 옮기지 못했습니다: ${e.message}`, "error"); }
    }
    S.renameFrom = null;
    markSaved();
    await refreshList();
    render();
    UI.toast(`저장했습니다 — projects/${file} (이전 파일은 backups 에)`, "ok");
    return true;
  }
  async function afterConnect(announce) {
    S.master = await Store.loadMaster();
    const fresh = !S.file && !isDirty();
    if (fresh) setProject(M.newProject(S.master), null, null);
    await refreshList();
    renderFolder();
    notice("");
    if (announce) UI.toast(`${Store.label} 폴더를 연결했습니다 — 프로젝트 ${S.list.length}개`, "ok");
    await checkTemplates();
  }
  // 기본 사업검토서 양식: 프로그램을 바꾼 뒤 폴더의 양식과 내용이 다르면 업데이트할지 물음 (같은 버전에서는 한 번만)
  async function checkTemplates() {
    let r;
    try { r = await Store.ensureTemplates(); } catch (e) { console.warn("[App] templates", e); return; }
    if (!r.pending.length) return;
    const pick = await UI.choose("사업검토서 기본 양식 업데이트",
      `새 프로그램(v${r.version})의 기본 양식이 폴더(${Store.label}/templates)의 양식과 다릅니다.\n\n${r.pending.map(n => `· ${n}`).join("\n")}\n\n[업데이트]: 지금 양식은 backups 폴더에 보관하고 새 양식으로 바꿉니다.\n[그대로 두기]: 회사에서 고친 양식이면 고르세요. 사업검토서 창에 '새 양식 있음'이 표시되고, 나중에 [최신 양식 업데이트]로 바꿀 수 있습니다.`,
      [{ id: "keep", label: "그대로 두기" }, { id: "update", label: "업데이트", cls: "primary" }]);
    try {
      if (pick === "update") { const u = await Store.updateTemplates(r.pending); UI.toast(`기본 양식 ${u.updated}개를 새 양식으로 바꿨습니다 (이전 양식은 backups 폴더).`, "ok"); }
      else await Store.markTemplateVersion();
    } catch (e) { UI.toast(`양식 업데이트 실패: ${e.message}`, "error"); }
  }
  // 작업용 사업검토서 올리기: 같은 프로젝트 → 바뀐 내용 미리보기 → 버전 '엑셀 반영 전' 저장 후 반영, 다른 · 새 ID → 새 프로젝트로
  async function applyWorking(data, fileName) {
    const id = String(data.meta.project_id || "").trim();
    const same = id && id === String(S.proj.project_id || "").trim();
    let base = S.proj;
    if (!same) {
      const pick = await UI.choose("작업용 사업검토서", `이 파일은 ${id ? `프로젝트 ${id}` : "빈 양식"}에서 내려받았습니다. 지금 연 프로젝트(${S.proj.project_id || "새 프로젝트"})와 다릅니다.\n그 프로젝트에 반영하려면 그 프로젝트를 먼저 연 뒤 다시 올리세요.`,
        [{ id: "cancel", label: "취소" }, { id: "new", label: "새 프로젝트로 만들기", cls: "primary" }]);
      if (pick !== "new" || !(await guardDirty())) return;
      base = M.newProject(S.master);
      if (id) base.project_id = id;
      if (data.meta.date_mode) base.date_mode = String(data.meta.date_mode);
    }
    const r = PC.Working.plan(base, data, { stamp: same && S.mtime ? String(S.mtime) : "", calc: same ? curCalc() : null });
    if (same && !r.changes.length) return UI.toast(`${fileName}: 바뀐 내용이 없습니다.`, "ok");
    const before = same ? curCalc().summary : null, after = Calc.calculateProjectCost(r.next, S.master).summary;
    const money = v => `${PC.won(v)}원`;
    const head = before
      ? `총 원가 ${money(before.total_cost)} → ${money(after.total_cost)} · 이익 ${money(before.profit)} → ${money(after.profit)}`
      : `총 원가 ${money(after.total_cost)} · 이익 ${money(after.profit)}`;
    const MARK = { add: "+", change: "~", remove: "−" };
    const lines = r.changes.slice(0, 30).map(x => `${MARK[x.kind]} [${x.area}] ${x.text}`);
    const msg = `${head}\n\n${lines.join("\n")}${r.changes.length > 30 ? `\n… 외 ${r.changes.length - 30}건` : ""}${r.warnings.length ? `\n\n주의\n${r.warnings.map(w => `· ${w}`).join("\n")}` : ""}`;
    const ok = await UI.choose(`작업용 사업검토서 반영 — 바뀐 내용 ${r.changes.length}건`, same ? `${msg}\n\n반영하기 전 자료는 버전 '엑셀 반영 전'으로 남습니다.` : msg,
      [{ id: "cancel", label: "취소" }, { id: "ok", label: same ? "버전 저장 후 반영" : "새 프로젝트로 열기", cls: "primary" }]);
    if (ok !== "ok") return;
    if (!same) {
      const np = M.normalize(r.next, S.master), fnote = M.featureNote(np);
      setProject(np, null, null);
      S.savedRev = -1;
      renderSaveState();
      return UI.toast(`${fileName} 로 새 프로젝트를 만들었습니다. [저장]하면 projects 폴더에 기록합니다.${fnote ? `\n${fnote}` : ""}`, "ok");
    }
    pushUndo(true);
    const p = S.proj, no = (p.versions || []).reduce((m, v) => Math.max(m, v.no || 0), 0) + 1;
    const versions = (p.versions || []).concat([{ no, name: "엑셀 반영 전", memo: fileName, saved_at: PC.nowText(), data: M.snapshot(p) }]);
    S.proj = M.normalize(Object.assign(r.next, { versions }), S.master);
    const fnote = M.featureNote(S.proj);
    render();
    const fline = fnote ? `\n${fnote}` : "";
    if (S.file) { if (await save(false)) UI.toast(`${fileName} 을(를) 반영하고 저장했습니다 (반영 전 자료는 V${no}. 엑셀 반영 전).${fline}`, "ok"); }
    else UI.toast(`${fileName} 을(를) 반영했습니다 — 반영 전 자료는 V${no}. 엑셀 반영 전. [저장]을 눌러 기록하세요.${fline}`, "ok");
  }
  async function upload(fileObj) {
    if (!fileObj) return;
    try {
      const p = await Store.readUpload(fileObj, S.master);
      if (p.working) return applyWorking(p.working, fileObj.name);   // 지금 프로젝트에 반영 — 저장 안 한 변경도 그대로 둠
      if (!(await guardDirty())) return;
      setProject(p, null, null);
      S.savedRev = -1;   // 아직 폴더에 없음 → 저장 안 됨
      renderSaveState();
      const gap = M.masterGap(p.settings, S.master);
      const fnote = M.featureNote(p);
      UI.toast(`${fileObj.name} 을(를) 열었습니다. [저장]하면 projects 폴더에 새 파일로 기록합니다.${gap ? ` ${masterGapText(gap)}` : ""}${fnote ? `\n${fnote}` : ""}`);
    } catch (e) { UI.toast(`열지 못했습니다: ${e.message}`, "error"); }
  }

  // ---------------- 시작 ----------------
  async function start() {
    $("verBadge").textContent = VERSION;
    PC.fillIcons();
    // 상단 고정 쉘(.sticky-shell) 높이를 실시간 반영 — 토스트 · 좌측 고정 패널 위치 자동 맞춤
    const bar = document.querySelector(".topbar"), shell = $("stickyShell");
    const setBarH = () => {
      if (bar) document.documentElement.style.setProperty("--topbar-h", `${bar.getBoundingClientRect().height}px`);
      if (shell) document.documentElement.style.setProperty("--sticky-h", `${shell.getBoundingClientRect().height}px`);
    };
    setBarH();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(setBarH);
      if (bar) ro.observe(bar);
      if (shell) ro.observe(shell);
    }
    let rzT = null;
    window.addEventListener("resize", () => { clearTimeout(rzT); rzT = setTimeout(() => PC.Grid.freeze($("panel")), 80); });
    S.proj = M.newProject(S.master);
    markSaved();
    document.addEventListener("input", e => {
      if (e.target && e.target.dataset && e.target.dataset.simGoalTarget) {
        S.simCmp.goalTargets = S.simCmp.goalTargets || {};
        S.simCmp.goalTargets[e.target.dataset.simGoalTarget] = e.target.value;
      }
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Enter" && e.target && e.target.dataset && e.target.dataset.simGoalTarget) {
        e.preventDefault();
        S.simCmp.goalTargets = S.simCmp.goalTargets || {};
        S.simCmp.goalTargets[e.target.dataset.simGoalTarget] = e.target.value;
        A.runSimGoalSeek();
      }
    });
    document.addEventListener("change", e => { try {
      if (e.target.id === "uploadInput") { upload(e.target.files[0]); e.target.value = ""; return; }
      if (e.target.dataset.act === "openSelected") return A.openSelected();
      if (e.target.type === "checkbox" && e.target.dataset.act && A[e.target.dataset.act]) { A[e.target.dataset.act].apply(null, e.target.dataset.args ? JSON.parse(e.target.dataset.args) : []); return; }
      if (e.target.dataset.changeAct) return A[e.target.dataset.changeAct](e.target.dataset.key, e.target.value);
      if (e.target.id === "settingsInput") { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) A.uploadSettings(f); return; }
      if (e.target.id === "masterInput") { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) A.uploadMaster(f); return; }
      if (e.target.dataset && e.target.dataset.simGoalTarget) {
        S.simCmp.goalTargets = S.simCmp.goalTargets || {};
        S.simCmp.goalTargets[e.target.dataset.simGoalTarget] = e.target.value;
        return;
      }
      if (e.target.dataset && e.target.dataset.simBind) {
        const key = e.target.dataset.simBind;
        if (e.target.dataset.simType === "bool") S.sim[key] = e.target.checked;
        else if (e.target.dataset.simUnit === "won") {
          if (key === "revenue_delta_won") S.sim.revenue_delta_pct = 0;
          S.sim[key] = e.target.value.trim() === "" ? 0 : Math.round(num(e.target.value));
        } else if (key === "target_hurdle_rate" || key === "min_internal_ratio") {
          const val = e.target.value.trim() === "" ? "" : num(e.target.value);
          if (S.sandbox && S.sandbox.active) {
            pushUndo();
            S.proj[key] = val === "" ? 0 : val;
            S.sim[key] = "";
          } else {
            S.sim[key] = val;
          }
        } else if (key.startsWith("est_discount")) {
          S.sim[key] = e.target.value.trim() === "" ? "" : num(e.target.value);
          S.sim.use_estimate_discounts = !PC.isBlank(S.sim.est_discount1) || !PC.isBlank(S.sim.est_discount2);
        } else {
          S.sim[key] = e.target.value.trim() === "" ? 0 : num(e.target.value);
        }
        render();
        return;
      }
      if (e.target.dataset && e.target.dataset.simStaff) {
        const [kind, idx, fld] = e.target.dataset.simStaff.split(":");
        const k = `${kind}:${idx}`;
        const ovs = S.sim.staff_overrides || (S.sim.staff_overrides = {});
        const cur = Object.assign({}, ovs[k]);
        if (fld === "target_mm") {
          delete cur.monthly_mm; delete cur.mm_delta; delete cur.mm_scale;
          if (e.target.value.trim() === "") delete cur.target_mm;
          else cur.target_mm = Math.max(0, PC.pyRound(num(e.target.value), 2));
        } else if (e.target.value.trim() === "") delete cur[fld];
        else cur[fld] = fld === "rate" ? Math.round(Math.max(0, num(e.target.value))) : PC.pyRound(num(e.target.value), 2);
        if (!Object.keys(cur).length) delete ovs[k];
        else ovs[k] = cur;
        render();
        return;
      }
      if (e.target.dataset && e.target.dataset.simStudio) {
        const spec = e.target.dataset.simStudio;
        const st = S.sim.studio || (S.sim.studio = { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} });
        const rawVal = e.target.value;
        if (spec === "ai_lic") {
          st.ai_license_won = rawVal.trim() === "" ? 0 : Math.max(0, Math.round(num(rawVal)));
        } else if (spec.startsWith("est_mm:")) {
          const idx = spec.slice(7);
          st.est_mm_overrides = st.est_mm_overrides || {};
          if (rawVal.trim() === "") delete st.est_mm_overrides[idx];
          else st.est_mm_overrides[idx] = Math.max(0, PC.pyRound(num(rawVal), 2));
        } else if (spec.startsWith("vrep:")) {
          const parts = spec.slice(5).split(":");
          const fld = parts.pop();
          const gKey = parts.join(":");
          st.vendor_replaces = st.vendor_replaces || {};
          const cur = Object.assign({}, st.vendor_replaces[gKey]);
          if (fld === "move_mm") cur.move_mm = rawVal === "" ? 0 : Math.max(0, PC.pyRound(num(rawVal), 2));
          else if (fld === "custom_rate") cur.custom_rate = rawVal.trim() === "" ? 0 : Math.max(0, Math.round(num(rawVal)));
          else cur[fld] = rawVal.trim();
          if (!(num(cur.move_mm) > 0) && fld === "move_mm") delete st.vendor_replaces[gKey];
          else st.vendor_replaces[gKey] = cur;
        } else if (spec.startsWith("vedit:")) {
          const parts = spec.slice(6).split(":");
          const fld = parts.pop();
          const vKey = parts.join(":");
          st.virtual_vendor_edits = st.virtual_vendor_edits || {};
          const cur = Object.assign({}, st.virtual_vendor_edits[vKey]);
          if (fld === "mm") cur.mm = rawVal === "" ? 0 : Math.max(0, PC.pyRound(num(rawVal), 2));
          else if (fld === "rate") cur.rate = rawVal.trim() === "" ? 0 : Math.max(0, Math.round(num(rawVal)));
          st.virtual_vendor_edits[vKey] = cur;
        } else if (spec.startsWith("swap:")) {
          const parts = spec.slice(5).split(":");
          const fld = parts.pop();
          const sKey = parts.join(":");
          st.swaps = st.swaps || {};
          const cur = Object.assign({}, st.swaps[sKey]);
          if (fld === "move_mm") cur.move_mm = rawVal === "" ? 0 : Math.max(0, PC.pyRound(num(rawVal), 2));
          else cur[fld] = rawVal.trim();
          if (!(num(cur.move_mm) > 0) && fld === "move_mm") delete st.swaps[sKey];
          else st.swaps[sKey] = cur;
        } else if (spec.startsWith("ai:")) {
          const parts = spec.slice(3).split(":");
          parts.pop();
          const aKey = parts.join(":");
          st.ai_cuts = st.ai_cuts || {};
          const v = rawVal === "" ? 0 : Math.max(0, PC.pyRound(num(rawVal), 2));
          if (!(v > 0)) delete st.ai_cuts[aKey];
          else st.ai_cuts[aKey] = { cut_mm: v };
        }
        render();
        return;
      }
      if (e.target.dataset && e.target.dataset.simExp) {
        const k = e.target.dataset.simExp;
        const eo = S.sim.expense_overrides || (S.sim.expense_overrides = {});
        if (e.target.value.trim() === "") delete eo[k];
        else eo[k] = Math.round(Math.max(0, num(e.target.value)));
        render();
        return;
      }
      if (e.target.dataset && e.target.dataset.extFinal !== undefined) {
        e.target.style.minWidth = e.target.value.length > 15 ? `${e.target.value.length + 2}ch` : "";
        const idx = +e.target.dataset.extFinal;
        const row = (S.proj.external_labor || [])[idx];
        const det = S.calc && S.calc.details && S.calc.details.external_labor && S.calc.details.external_labor[idx];
        if (row) {
          const raw = e.target.value.trim();
          pushUndo();
          if (raw === "") {
            row.manual_final_cost = "";
          } else {
            const isFx = !!(S.proj.fx_enabled && row.currency && row.currency !== (S.proj.base_currency || "KRW"));
            const val = isFx ? PC.pyRound(Math.max(0, num(raw)), 2) : Math.max(0, Math.round(num(raw)));
            const autoBase = det
              ? (isFx && det.base_orig_total_cost !== undefined ? num(det.base_orig_total_cost) : Math.round(num(det.base_total_cost)))
              : -1;
            row.manual_final_cost = (autoBase >= 0 && Math.abs(val - autoBase) < (isFx ? 0.005 : 0.5)) ? "" : val;
          }
          render();
        }
        return;
      }
      onInput(e);
    } catch (err) { oops(err && err.message ? err.message : err); } });
    document.addEventListener("input", e => {
      const t = e.target;
      if (!t || t.tagName !== "INPUT") return;
      if ((t.dataset && t.dataset.extFinal !== undefined) || t.classList.contains("mm-unit-inp") || t.classList.contains("mm-ov-inp") || t.classList.contains("sim-money-inp")) {
        t.style.minWidth = t.value.length > 15 ? `${t.value.length + 2}ch` : "";
      }
    });
    document.addEventListener("click", e => { try {
      const b = e.target.closest("button[data-act], tr[data-act], span[data-act]");
      if (!b || b.disabled) return;
      if (b.tagName === "TR" && e.target.closest("button, input, select, textarea, a")) return;
      const fn = A[b.dataset.act];
      if (fn) fn.apply(null, b.dataset.args ? JSON.parse(b.dataset.args) : []);
    } catch (err) { oops(err && err.message ? err.message : err); } });
    // 인력 표 어느 열/입력칸/2행을 클릭·포커스해도 테이블 재렌더 없이 fx 수식 표시줄만 경량 갱신
    const syncLaborFx = e => {
      const tr = e.target && e.target.closest ? e.target.closest('table.grid[data-list="internal_labor"] tbody tr[data-row], table.grid[data-list="external_labor"] tbody tr[data-row]') : null;
      if (!tr) return;
      const tbl = tr.closest("table.grid");
      const list = tbl && tbl.dataset.list;
      const idx = Number(tr.dataset.row);
      if (!list || !Number.isInteger(idx)) return;
      if (S.selRow[list] === idx) return;
      S.selRow[list] = idx;
      tbl.querySelectorAll("tbody tr.row-selected").forEach(el => el.classList.remove("row-selected"));
      tbl.querySelectorAll(`tbody tr[data-row="${idx}"]`).forEach(el => el.classList.add("row-selected"));
      const bar = $("laborFormulaBar");
      if (bar && bar.dataset.list === list && PC._V && PC._V.renderFormulaBar) {
        bar.innerHTML = PC._V.renderFormulaBar(list, S.proj, S.calc, idx);
      }
    };
    $("panel").addEventListener("click", syncLaborFx);
    // 큰 표: 줄을 새로 그린 뒤 고른 줄 표시를 지금 값으로 (그릴 때 넘긴 값은 그 뒤 클릭으로 바뀌었을 수 있음)
    if (PC.VGrid) {
      PC.VGrid.afterWindow = t => {
        const list = t.dataset.list, idx = S.selRow[list];
        if (!/^(internal|external)_labor$/.test(list)) return;
        t.querySelectorAll("tbody tr.row-selected").forEach(el => el.classList.remove("row-selected"));
        t.querySelectorAll(`tbody tr[data-row="${idx}"]`).forEach(el => el.classList.add("row-selected"));
      };
      PC.VGrid.onFind = (t, i) => { const tr = t.querySelector(`tbody tr[data-row="${i}"]`); if (tr) syncLaborFx({ target: tr }); };
    }
    $("panel").addEventListener("focusin", syncLaborFx);
    // 전체 화면에서 Esc = 원래 화면 (창이 열려 있거나 칸에 치던 중이면 그쪽 몫)
    document.addEventListener("keydown", e => {
      if (e.key !== "Escape" || !S.full || document.querySelector(".overlay")) return;
      const a = document.activeElement;
      if (a && a.matches && a.matches("input, select, textarea") && a.value !== a.defaultValue) return;
      A.toggleFull();
    });
    // Enter = 칸 확정 (다음 계산), Ctrl+S = 저장
    document.addEventListener("keydown", e => {
      if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중 키는 입력기 몫
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      // 되돌리기: 칸에 치던 중(아직 확정 전)이면 브라우저의 글자 되돌리기, 아니면 자료 되돌리기
      if (mod && (k === "z" || k === "y")) {
        const a = document.activeElement, typing = a && a.matches && a.matches("input[data-bind], textarea[data-bind], input[data-new]") && a.value !== a.defaultValue;
        if (!typing) { e.preventDefault(); if (k === "y" || e.shiftKey) redo(); else undo(); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); const a = document.activeElement; if (a && a.dataset && (a.dataset.bind || a.dataset.extFinal !== undefined)) a.blur(); save(false); }
      else if (e.key === "Enter" && e.target.matches("input[data-bind], input[data-ext-final], input[data-sim-bind], input[data-sim-staff], input[data-sim-exp], input[data-sim-studio]")) e.target.dispatchEvent(new Event("change", { bubbles: true }));
    });
    PC.Grid.init({
      proj: () => S.proj, pushUndo, render,
      listAt,
      newRow: list => { const l = listAt(list); l.push(ROW[list](S.proj)); return l.length - 1; },
      setValue: (path, v) => { setPath(S.proj, path, v); afterBind(path, v); },
      // 표의 한 칸에 값: 경비의 입력 금액(@amount)은 분배 방식에 따라 총액 · 한 달 금액으로, 달별 금액을 넣으면 '월별 직접 입력'으로
      setCell: (list, row, b, v) => {
        if (!b) {   // 글자 목록 (외주 등급 · 담당 영역 · 부서)
          const old = listAt(list)[row];
          setPath(S.proj, `${list}.${row}`, v);
          renameRefs(`${list}.${row}`, old, v);
          afterBind(`${list}.${row}`, v);
          return;
        }
        const r = listAt(list)[row];
        if (b === "@amount") { if (r.dist_mode === "manual" || r.dist_mode === "by_phase") return; b = list === "materials" ? "amount" : (r.dist_mode === "pct_revenue" || r.dist_mode === "pct_cost") ? "rate_input" : r.dist_mode === "fill_all" ? "unit_input" : "total_input"; }
        if (/^monthly\./.test(b) && r.dist_mode !== "manual") {
          const det = (curCalc().details[list] || [])[row];
          r.monthly = Object.assign({}, (det && (det.orig_monthly || det.calc_monthly)) || {});
          r.dist_mode = "manual";
        }
        setPath(S.proj, `${list}.${row}.${b}`, v);
        afterBind(`${list}.${row}.${b}`, v);
      },
      known: (list, key, v) => !v || (key === "site" ? (S.proj.settings.work_sites || []).includes(v) : key === "tech_grade" ? (S.proj.settings.external_grades || []).includes(v) : key === "dept" ? (S.proj.settings.departments || []).includes(v) : key === "area" ? (S.proj.settings.areas || []).includes(v) : key === "grade"
        ? (list === "internal_labor" ? (S.proj.settings.internal_grades || []).some(g => g.grade === v) : (S.proj.settings.external_grades || []).includes(v))
        : (S.proj.settings.vendor_rates || []).some(r => r.vendor === v))
    });
    const oops = msg => { console.error(msg); if (!oops.shown) { oops.shown = true; UI.toast(`프로그램 오류가 났습니다: ${String(msg).slice(0, 120)} — 저장 후 새로 고침(F5)을 권합니다.`, "error"); setTimeout(() => { oops.shown = false; }, 5000); } };
    window.addEventListener("error", e => oops(e.message || e.error));
    window.addEventListener("unhandledrejection", e => oops((e.reason && e.reason.message) || e.reason));
    window.addEventListener("beforeunload", e => { if (isDirty()) { e.preventDefault(); e.returnValue = ""; } });
    // 인쇄: 가장 넓은 표가 A4 가로(여백 10mm) 한 쪽에 들어오도록 줄임
    window.addEventListener("beforeprint", () => {
      if (PC.VGrid) PC.VGrid.printAll();   // 큰 표: 보이는 줄만 그려 두었으므로 모든 줄을 그린 뒤 인쇄
      const PAGE_W = 1040;
      const widest = Math.max(PAGE_W, ...[...document.querySelectorAll(".workspace table")].map(t => t.scrollWidth));
      document.documentElement.style.setProperty("--print-zoom", String(Math.round((PAGE_W / widest) * 1000) / 1000));
    });
    window.addEventListener("afterprint", () => { document.documentElement.style.removeProperty("--print-zoom"); if (PC.VGrid) PC.VGrid.printDone(); });
    if (PC.DatePicker) PC.DatePicker.init();
    render();
    renderFolder();
    renderList();
    renderTheme();
    if (!Store.supported) {
      notice(`<b>이 브라우저는 폴더 저장을 지원하지 않습니다.</b> 크롬 또는 엣지로 여세요. 지금은 [저장]을 누르면 엑셀 파일을 내려받습니다.`);
      return;
    }
    const r = await Store.restore(false);
    if (r.ok) return afterConnect(false);
    notice(r.needsClick
      ? `지난번 폴더 <b>${esc(r.name)}</b> 에 다시 연결하려면 눌러 주세요. <button class="btn sm primary" data-act="reconnect">${PC.icon("folder")}폴더 다시 연결</button>`
      : `프로젝트 엑셀을 저장할 <b>폴더를 연결</b>하세요. 예전 버전에서 쓰던 <b>data</b> 폴더를 고르면 그 프로젝트들을 그대로 씁니다. <button class="btn sm primary" data-act="connectFolder">${PC.icon("folder")}폴더 연결</button>`);
  }

  PC.App = { S, A, render, save, openFile, afterConnect, setProject, undo, redo };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(window);
