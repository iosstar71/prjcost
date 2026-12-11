// =============================================================================
// 원가 계산 — v4 calculator.py 를 옮기고, 인비례 경비를 계정별 MM × 기준금액으로 바꿈. 화면 · 저장과 무관한 순수 계산
//  회귀 시험: tests/run.js 가 tests/golden.json(저장해 둔 결과)과 비교. 규칙을 일부러 바꾸면 `node tools/make_golden.js` 로 기준을 다시 만든다
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || require("./util.js");
  const { num, isBlank, pyRound, normalizeYm, monthRange, nowText } = PC;

  // 단가변경 (최대 2번): 단가표 한 줄(내부 직급 · 외주 업체×등급)의 { chg1_ym, chg1_rate, chg2_ym, chg2_rate }
  //  → [[달, 단가] …]. 1차는 달 · 단가가 모두 있어야 쓰고, 2차는 1차가 있고 1차보다 뒤일 때만
  function rateSteps(r) {
    const out = [];
    const y1 = r ? normalizeYm(r.chg1_ym, "") : "";
    if (!y1 || isBlank(r.chg1_rate)) return out;
    out.push([y1, num(r.chg1_rate)]);
    const y2 = normalizeYm(r.chg2_ym, "");
    if (y2 && y2 > y1 && !isBlank(r.chg2_rate)) out.push([y2, num(r.chg2_rate)]);
    return out;
  }
  // 단가표 한 줄의 입력 문제 (화면 안내용): "" 이면 문제 없음
  //  변경월만 있고 단가가 비어 있는 것은 문제가 아님 (일괄 등록 뒤 단가를 넣기 전 — 변경 없음으로 계산)
  function rateStepIssue(r) {
    if (!r) return "";
    const y1 = normalizeYm(r.chg1_ym, ""), y2 = normalizeYm(r.chg2_ym, ""), r1 = !isBlank(r.chg1_rate), r2 = !isBlank(r.chg2_rate);
    if (r1 && !y1) return "1차 단가만 있고 변경월이 없음 (변경 없음으로 계산)";
    if (r2 && !y2) return "2차 단가만 있고 변경월이 없음 (2차는 쓰지 않음)";
    if (r2 && !(y1 && r1)) return "1차 변경 없이 2차만 — 1차부터 넣으세요 (2차는 쓰지 않음)";
    if (r2 && y2 <= y1) return "2차 변경월이 1차보다 늦어야 함 (2차는 쓰지 않음)";
    return "";
  }
  // 그 달의 단가: 시작 단가 → 변경월이 지난 단가
  const stepRate = (steps, ym, rate) => steps.reduce((v, [y, x]) => (ym >= y ? x : v), rate);
  const findGrade = (settings, grade) => (settings.internal_grades || []).find(g => g && String(g.grade || "").trim() === String(grade || "").trim());

  // 내부 인력의 그 달 단가: 비우거나 직급 기준단가와 같으면 직급 1·2차 변경월 반영, 개별 단가를 직접 다르게 입력했으면 그대로 유지
  function resolveInternalRate(member, ym, settings) {
    const own = findGrade(settings, member.grade);
    const hasBase = !isBlank(member.base_rate);
    const ownRate = num(own && own.rate);
    const rate = hasBase ? num(member.base_rate) : ownRate;
    if (hasBase && own && num(member.base_rate) !== ownRate) return pyRound(rate, 2);
    return pyRound(stepRate(rateSteps(own), ym, rate), 2);
  }

  // 인력 한 줄의 단가 변경: 투입한 첫 달의 단가(최초)와 그 뒤 바뀐 단가들
  //  → { first, steps: [{ ym, rate, mm }](바뀐 차례대로, 최대 2), changed(마지막 단가, 없으면 null), changeYm(첫 변경월), mmFirst, mmChanged(바뀐 단가들의 MM 합) }
  //  사업검토서 원가상세 · 인력 표가 같이 씀
  function rateChange(row, months) {
    const used = months.filter(m => num(row.calc[m].mm)), list = used.length ? used : months.slice(0, 1);
    if (!list.length) return { first: 0, steps: [], changed: null, changeYm: "", mmFirst: 0, mmChanged: 0 };
    const first = row.calc[list[0]].rate, steps = [];
    list.forEach((m, i) => { if (i && row.calc[m].rate !== row.calc[list[i - 1]].rate) steps.push({ ym: m, rate: row.calc[m].rate, mm: 0 }); });
    const mmSum = f => pyRound(used.filter(f).reduce((a, m) => a + num(row.calc[m].mm), 0), 2);
    steps.forEach((x, i) => { const end = steps[i + 1] ? steps[i + 1].ym : "9999-99"; x.mm = mmSum(m => m >= x.ym && m < end); });
    const mmFirst = mmSum(m => !steps.length || m < steps[0].ym);
    return { first, steps, changed: steps.length ? steps[steps.length - 1].rate : null, changeYm: steps.length ? steps[0].ym : "", mmFirst, mmChanged: steps.length ? pyRound(mmSum(m => m >= steps[0].ym), 2) : 0 };
  }

  // ---------- 기준정보 순서 ----------
  //  목록에 있는 값은 그 순서, 없는 값은 뒤(나온 순서대로), 빈 값 · (미지정)은 맨 뒤
  function rankOf(list) {
    const m = new Map();
    (list || []).forEach((v, i) => { const k = String(v === null || v === undefined ? "" : v).trim(); if (k && !m.has(k)) m.set(k, i); });
    return v => { const k = String(v === null || v === undefined ? "" : v).trim(); return m.has(k) ? m.get(k) : k && k !== "(미지정)" ? 1e6 : 2e6; };
  }
  // 여러 기준으로 차례로 비교 (같으면 원래 순서 — 안정 정렬)
  const sortByRanks = (rows, ranks) => rows.map((r, i) => [r, i]).sort((x, y) => {
    for (const f of ranks) { const d = f(x[0]) - f(y[0]); if (d) return d; }
    return x[1] - y[1];
  }).map(x => x[0]);
  const gradeNames = st => (st.internal_grades || []).map(g => g.grade);
  const vendorNames = st => [...new Set((st.vendor_rates || []).map(v => v.vendor))];
  // 목록(인력 · 경비)을 기준정보 순서로: 내부 = 영역 → 등급, 외주 = 영역 → 업체 → 등급, 경비 = 계정
  function orderRows(list, rows, st) {
    const area = rankOf(st.areas), acc = rankOf((st.expense_accounts || []).map(a => a.account));
    if (list === "internal_labor") { const g = rankOf(gradeNames(st)); return sortByRanks(rows, [r => area(r.area), r => g(r.grade)]); }
    if (list === "external_labor") { const v = rankOf(vendorNames(st)), g = rankOf(st.external_grades); return sortByRanks(rows, [r => area(r.area), r => v(r.vendor), r => g(r.grade)]); }
    return sortByRanks(rows, [r => acc(r.name)]);
  }

  // 달별 금액을 원 단위로: 누적액을 반올림해 달마다 나누고 원 미만은 마지막 달에 (합계는 그대로)
  function wonCarry(map, months) {
    const out = {};
    let cum = 0, prev = 0;
    months.forEach((m, i) => {
      cum = pyRound(cum + num(map[m]), 2);
      const r = i === months.length - 1 ? cum : Math.round(cum);
      out[m] = pyRound(r - prev, 2);
      prev = r;
    });
    return out;
  }

  // 경비를 달마다 나눔: 총액 균등 · 투입월 균등 · 투입공수 비례 · 매달 같은 금액 · 직접 입력 · 매출/직접원가 비율 자동
  function distributeMonthly(item, months, autoTotal, totalMmByMonth, phaseMonths) {
    const out = {};
    if (!months.length) return out;
    const mode = item.dist_mode || "equal_total";
    const isKrw = !item.currency || item.currency === "KRW";
    const spreadEqual = (total, targets) => {
      months.forEach(m => { out[m] = 0; });
      const n = targets.length;
      if (!n) return;
      const per = isKrw ? Math.trunc(total / n) : pyRound(total / n, 2);
      let acc = 0;
      targets.forEach((m, idx) => {
        if (idx === n - 1) out[m] = pyRound(total - acc, 2);
        else { out[m] = per; acc = pyRound(acc + per, 2); }
      });
    };
    if (mode === "pct_revenue" || mode === "pct_cost") {
      spreadEqual(pyRound(num(autoTotal), 2), months);
    } else if (mode === "equal_total") {
      spreadEqual(pyRound(num(item.total_input), 2), months);
    } else if (mode === "equal_active") {
      const total = pyRound(num(item.total_input), 2);
      const active = months.filter(m => num((totalMmByMonth || {})[m]) > 0);
      spreadEqual(total, active.length ? active : months);
    } else if (mode === "mm_prop") {
      const total = pyRound(num(item.total_input), 2);
      const active = months.filter(m => num((totalMmByMonth || {})[m]) > 0);
      const sumMm = active.reduce((a, m) => a + num(totalMmByMonth[m]), 0);
      if (!active.length || !(sumMm > 0)) {
        spreadEqual(total, months);
      } else {
        months.forEach(m => { out[m] = 0; });
        let acc = 0;
        active.forEach((m, idx) => {
          if (idx === active.length - 1) {
            out[m] = pyRound(total - acc, 2);
          } else {
            const raw = (total * num(totalMmByMonth[m])) / sumMm;
            const v = isKrw ? Math.round(raw) : pyRound(raw, 2);
            out[m] = v;
            acc = pyRound(acc + v, 2);
          }
        });
      }
    } else if (mode === "by_phase") {   // 회차별 금액: 회차마다 넣은 금액을 그 회차 달에 똑같이 (경계 달은 두 회차 몫을 더함)
      months.forEach(m => { out[m] = 0; });
      const byPh = (phaseMonths || []).map((pm, i) => {
        const own = {}, amt = pyRound(num((item.phase_amounts || [])[i]), 2), ts = pm.filter(m => m in out);
        if (!amt || !ts.length) return own;
        const per = isKrw ? Math.trunc(amt / ts.length) : pyRound(amt / ts.length, 2);
        ts.forEach((m, idx) => { own[m] = idx === ts.length - 1 ? pyRound(amt - per * (ts.length - 1), 2) : per; out[m] = pyRound(out[m] + own[m], 2); });
        return own;
      });
      Object.defineProperty(out, "phase_monthly", { value: byPh, enumerable: false });   // 회차마다 제 몫 (경계 달 몫 비율 대신)
    } else if (mode === "fill_all") {
      const unit = pyRound(num(item.unit_input), 2);
      months.forEach(m => { out[m] = unit; });
    } else {
      const monthly = item.monthly || {};
      months.forEach(m => { out[m] = pyRound(num(monthly[m]), 2); });
    }
    return out;
  }

  const sumValues = obj => Object.values(obj).reduce((a, b) => a + b, 0);

  // 근무지별 제안 단가 가중치(%): 비우거나 0 이하이면 100%
  function siteRateFactor(settings, site) {
    const s = String(site || "").trim();
    if (!s) return 100;
    const raw = ((settings || {}).site_rate_factors || {})[s];
    return !isBlank(raw) && num(raw) > 0 ? pyRound(num(raw), 2) : 100;
  }
  // 근무지별 견적 할인율(%): 견적가에서 추가로 깎는 비율 (프로젝트 설정 > 제안 단가). 비우면 0, 0~100
  function siteDiscountRate(settings, site) {
    const raw = ((settings || {}).site_discount_rates || {})[String(site || "").trim()];
    return isBlank(raw) ? 0 : Math.min(100, Math.max(0, pyRound(num(raw), 2)));
  }
  // 제안 단가: 기준정보의 제안 직무 × 등급 표 × 근무지 가중치(%)
  const proposalRate = (settings, role, level, site) => {
    const r = ((settings || {}).proposal_roles || []).find(x => x && x.role === role);
    const base = r && r.rates ? num(r.rates[level]) : 0;
    const factor = siteRateFactor(settings, site);
    return factor === 100 ? base : pyRound((base * factor) / 100, 2);
  };
  // 견적: 인건비(제안 직무 · 등급 · 근무지 × 견적 MM × 제안 단가) + 기타 항목(할인 대상 / 비할인 고정비)
  //  3단계 독립 비교 (모두 최초 견적의 할인 대상 합계 기준):
  //   - 최초 견적(initial): 할인 0% → 절사 + 비할인 고정비
  //   - PR단계 견적(pr): discount_rate(%) 적용 → 절사 + 비할인 고정비
  //   - 구매 견적(purchase): discount2_rate(%) 적용 (1차+2차 복리가 아닌 최초 견적 기준) → 절사 + 비할인 고정비
  // 견적을 매출에 적용한 뒤 견적(또는 매출)이 바뀌면 적용한 금액과 지금 계약 매출이 달라짐 — 화면에서 '다시 적용'을 보이게
  function estimateWithRevenue(est, project) {
    est.revenue_differs = !!est.applied_to_revenue && Math.abs(num(project.contract_revenue) - num(est.supply_total)) >= 1;
    return est;
  }
  function calculateEstimate(estimate, settings) {
    let laborTotal = 0;
    const labor = (estimate.labor || []).map(l => {
      const mm = num(l.mm), site = String(l.site || "").trim();
      const factor = siteRateFactor(settings, site);
      const master = proposalRate(settings, l.role, l.level, site);
      const unit = isBlank(l.unit_price) ? master : num(l.unit_price);
      const amount = pyRound(mm * unit, 2);
      laborTotal = pyRound(laborTotal + amount, 2);
      return Object.assign({}, l, { site, site_factor: factor, mm, master_rate: master, applied_rate: unit, amount, missing: !l.role || !l.level });
    });
    let discountableItemsTotal = 0, fixedItemsTotal = 0;
    const items = (estimate.items || []).map(it => {
      const qty = num(it.qty), unit = num(it.unit_price), noDiscount = !!it.no_discount;
      const amount = pyRound(qty * unit, 2);
      if (noDiscount) fixedItemsTotal = pyRound(fixedItemsTotal + amount, 2);
      else discountableItemsTotal = pyRound(discountableItemsTotal + amount, 2);
      return Object.assign({}, it, { qty, unit_price: unit, no_discount: noDiscount, amount });
    });
    const itemsTotal = pyRound(discountableItemsTotal + fixedItemsTotal, 2);
    const subtotal = pyRound(laborTotal + itemsTotal, 2);
    const discountableSubtotal = pyRound(laborTotal + discountableItemsTotal, 2);
    // 할인 묶음: 근무지별 인건비 + 할인 항목(SW · HW 등). PR단계 · 구매 견적은 묶음마다 할인율 (최초 견적은 할인 없음)
    //  묶음 할인율 = 견적서에서 넣은 값(stage_rates[단계][열쇠]) → 비우면 근무지 견적 할인율(프로젝트 설정) → 그것도 없으면 예전 공통 할인율(discount_rate · discount2_rate)
    //  override_rates[단계] 가 있으면 모든 묶음에 그 값 (시뮬레이션)
    const siteMap = new Map();
    labor.forEach(l => { const g = siteMap.get(l.site) || { site: l.site, base: 0 }; g.base = pyRound(g.base + l.amount, 2); siteMap.set(l.site, g); });
    const siteOrder = ((settings || {}).work_sites || []).concat([""]);
    const groups = [...siteMap.values()].sort((a, b) => (siteOrder.indexOf(a.site) + 1 || 999) - (siteOrder.indexOf(b.site) + 1 || 999))
      .map(g => ({ key: g.site || "-", site: g.site, base: g.base, items: false }));
    if (discountableItemsTotal) groups.push({ key: "_items", site: "", base: discountableItemsTotal, items: true });
    const sr = estimate.stage_rates || {}, ov = estimate.override_rates || {};
    const clampR = v => Math.min(100, Math.max(0, pyRound(num(v), 2)));
    const common = { pr: estimate.discount_rate, purchase: estimate.discount2_rate };
    const defaultRate = (k, g) => (!g.items && siteDiscountRate(settings, g.site) > 0 ? siteDiscountRate(settings, g.site) : clampR(common[k]));
    const rateOf = (k, g) => {
      if (k === "initial") return 0;
      if (!isBlank(ov[k])) return clampR(ov[k]);
      const v = (sr[k] || {})[g.key];
      return isBlank(v) ? defaultRate(k, g) : clampR(v);
    };
    const unit = num(estimate.round_unit) > 1 ? num(estimate.round_unit) : 0;
    const calcStage = (key, label) => {
      const rows = groups.map(g => { const r = rateOf(key, g), d = pyRound((g.base * r) / 100, 2); return { key: g.key, site: g.site, items: g.items, base: g.base, rate: r, default_rate: key === "initial" ? 0 : defaultRate(key, g), discount: d, amount: pyRound(g.base - d, 2) }; });
      const disc = pyRound(rows.reduce((a, x) => a + x.discount, 0), 2);
      const after = pyRound(discountableSubtotal - disc, 2);
      const rounded = unit ? Math.floor(after / unit) * unit : after;
      const trunc = pyRound(after - rounded, 2);
      const supply = pyRound(rounded + fixedItemsTotal, 2);
      const eff = discountableSubtotal ? pyRound((disc / discountableSubtotal) * 100, 2) : 0;   // 묶음 할인을 합친 실효 할인율
      return { key, label, rate: eff, discount: disc, after_discount: after, truncation: trunc, supply_total: supply, groups: rows };
    };
    const stInitial = calcStage("initial", "최초 견적");
    const stPr = calcStage("pr", "PR단계 견적");
    const stPurchase = calcStage("purchase", "구매 견적");
    const ratePr = stPr.rate, ratePurchase = stPurchase.rate;
    const stages = { initial: stInitial, pr: stPr, purchase: stPurchase };
    const requested = String(estimate.apply_stage || "");
    const activeStage = stages[requested] ? requested : (ratePurchase > 0 ? "purchase" : ratePr > 0 ? "pr" : "initial");
    const active = stages[activeStage];
    return {
      estimate_no: String(estimate.estimate_no || ""),
      estimate_date: String(estimate.estimate_date || ""),
      note: String(estimate.note || ""),
      applied_to_revenue: !!estimate.applied_to_revenue,
      apply_stage: activeStage,
      stages,
      labor, labor_total: laborTotal, items, items_total: itemsTotal,
      discountable_items_total: discountableItemsTotal, fixed_items_total: fixedItemsTotal,
      subtotal, discountable_subtotal: discountableSubtotal,
      groups: groups.map(g => ({ key: g.key, site: g.site, items: g.items, base: g.base })),
      discount_rate: ratePr, discount1: stPr.discount,
      discount2_rate: ratePurchase, discount2: stPurchase.discount,
      after_discount1: stPr.after_discount, after_discount2: stPurchase.after_discount,
      discount: active.discount, effective_discount_rate: active.rate,
      round_unit: unit || 1, truncation: active.truncation,
      supply_total: active.supply_total   // 견적에는 부가세를 넣지 않음
    };
  }

  // 외환 환율 계수: fromCur 1단위 → toCur 환산 배수 (fx_enabled 가 꺼져 있으면 항상 1)
  function fxRateBetween(project, fromCur, toCur, customRate) {
    if (!project || !project.fx_enabled) return 1;
    const baseCur = project.base_currency || "KRW";
    const src = fromCur || baseCur, dst = toCur || baseCur;
    if (src === dst) return 1;
    if (!isBlank(customRate) && num(customRate) > 0) return num(customRate);
    const rates = Object.assign({ KRW: 1, USD: 1400, EUR: 1520, JPY: 9.5, CNY: 195 }, project.fx_rates || {});
    const rSrc = num(rates[src]) || 1, rDst = num(rates[dst]) || 1;
    return rSrc / rDst;
  }

  // 다중 통화 원금 집계 (예산 편성 기준 통화별 분리 합계 — 외환 사용 ON 일 때만 의미)
  function fxSummary(project, calc) {
    const enabled = !!(project && project.fx_enabled);
    const baseCur = (project && project.base_currency) || "KRW";
    const rates = Object.assign({ KRW: 1, USD: 1400, EUR: 1520, JPY: 9.5, CNY: 195 }, (project && project.fx_rates) || {});
    if (!enabled) {
      return { enabled: false, base_currency: baseCur, rates, by_currency: { [baseCur]: calc.summary.total_cost }, group_by_currency: {}, used_currencies: [baseCur], multi_currency: false };
    }
    const byCur = {}, grpCur = {};
    const add = (grp, cur, origAmt) => {
      const c = cur || baseCur, v = pyRound(num(origAmt), 2);
      if (!v) return;
      byCur[c] = pyRound((byCur[c] || 0) + v, 2);
      if (!grpCur[grp]) grpCur[grp] = {};
      grpCur[grp][c] = pyRound((grpCur[grp][c] || 0) + v, 2);
    };
    const d = calc.details;
    (d.internal_labor || []).forEach(r => add("internal_labor", r.currency, r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost));
    if (num(calc.summary.breakdown.ot_cost)) add("internal_labor", baseCur, calc.summary.breakdown.ot_cost);
    (d.external_labor || []).forEach(r => add("external_labor", r.currency, r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost));
    (d.materials || []).forEach(r => add("material", r.currency, r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost));
    (d.general_expenses || []).forEach(r => add("expense", r.currency, r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost));
    (d.mm_overheads || []).forEach(r => add("expense", r.currency, r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost));
    (d.custom_costs || []).forEach(r => add("custom_cost", r.currency, r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost));
    const used = Object.keys(byCur).filter(k => num(byCur[k]) !== 0);
    return { enabled: true, base_currency: baseCur, rates, by_currency: byCur, group_by_currency: grpCur, used_currencies: used, multi_currency: used.length >= 2 };
  }

  // 프로젝트 전용 기준정보(project.settings)를 먼저 쓰고, 없으면 기본 기준정보로
  function calculateProjectCost(project, fallbackSettings) {
    const settings = (project.settings && Object.keys(project.settings).length ? project.settings : null) || (fallbackSettings && Object.keys(fallbackSettings).length ? fallbackSettings : null) || {};
    const months = monthRange(String(project.start_date || project.start_ym || "2026-01"), String(project.end_date || project.end_ym || "2026-06"));
    const zero = () => Object.fromEntries(months.map(m => [m, 0]));
    // 인비례 경비 계정: 내부(인비례 대상 인력 MM) · 외주(외주 인력 MM) × 계정별 기준금액(원/MM)
    const mmAccounts = (settings.expense_accounts || []).map((a, idx) => ({ a, idx })).filter(x => x.a && (x.a.category === "mm_internal" || x.a.category === "mm_external"));

    // 내부 직급 · 외주 업체|등급 → O(1) 조회 맵 (+ 단가변경 1차 · 2차)
    const intGradeMap = new Map();
    (settings.internal_grades || []).forEach(g => {
      const k = g && String(g.grade || "").trim();
      if (k && !intGradeMap.has(k)) intGradeMap.set(k, g);
    });
    const extRate = new Map(), extSteps = new Map(), extRowMap = new Map();
    (settings.vendor_rates || []).forEach(r => {
      const v = String(r.vendor || "").trim(), g = String(r.grade || "").trim();
      if (!v || !g) return;
      const k = `${v}|${g}`;
      extRate.set(k, num(r.rate));
      extSteps.set(k, rateSteps(r));
      if (!extRowMap.has(k)) extRowMap.set(k, r);
    });
    Object.entries(settings.external_rates || {}).forEach(([k, v]) => { if (!extRate.has(k)) extRate.set(k, num(v)); });

    const fxOn = !!project.fx_enabled, baseCur = project.base_currency || "KRW";
    // 1. 내부 인건비 (rate_snapshot 우선, 없으면 기준정보 직급 + 1·2차 변경월)
    const internalMonthly = zero(), eligibleMm = zero(), internalAllMm = zero();
    const internalDetails = (project.internal_labor || []).map(mem => {
      const mmMap = mem.mm || {}, eligible = !!mem.overhead_eligible, calc = {};
      const fxF = fxOn ? fxRateBetween(project, mem.currency, baseCur, mem.fx_rate) : 1;
      const snap = mem.rate_snapshot && typeof mem.rate_snapshot === "object" ? mem.rate_snapshot : null;
      const snapSteps = snap ? rateSteps(snap) : null;
      const own = intGradeMap.get(String(mem.grade || "").trim()) || findGrade(settings, mem.grade);
      const effSnap = snap || {
        base: !isBlank(mem.base_rate) ? pyRound(num(mem.base_rate), 2) : pyRound(num(own && own.rate), 2),
        chg1_ym: own ? (normalizeYm(own.chg1_ym, "") || "") : "",
        chg1_rate: own && !isBlank(own.chg1_rate) ? pyRound(num(own.chg1_rate), 2) : "",
        chg2_ym: own ? (normalizeYm(own.chg2_ym, "") || "") : "",
        chg2_rate: own && !isBlank(own.chg2_rate) ? pyRound(num(own.chg2_rate), 2) : ""
      };
      let rowTotal = 0, origTotal = 0, totalMm = 0, lastActiveYm = "";
      months.forEach(m => {
        const mm = num(mmMap[m]);
        const rate = snap ? pyRound(stepRate(snapSteps, m, num(snap.base)), 2) : resolveInternalRate(mem, m, settings);
        const origCost = pyRound(mm * rate, 2);
        const cost = fxOn && fxF !== 1 ? pyRound(origCost * fxF, 2) : origCost;
        calc[m] = { mm, rate, cost, raw_cost: cost, diff_amt: 0 };
        internalMonthly[m] = pyRound(internalMonthly[m] + cost, 2);
        internalAllMm[m] = pyRound(internalAllMm[m] + mm, 4);
        if (eligible) eligibleMm[m] = pyRound(eligibleMm[m] + mm, 4);
        rowTotal = pyRound(rowTotal + cost, 2);
        origTotal = pyRound(origTotal + origCost, 2);
        totalMm = pyRound(totalMm + mm, 4);
        if (mm > 0) lastActiveYm = m;
      });
      const totMm = pyRound(totalMm, 2);
      const avgRate = totMm > 0 ? pyRound(rowTotal / totMm, 0) : 0;
      const res = Object.assign({}, mem, {
        overhead_eligible: eligible, calc, total_mm: totMm,
        base_total_cost: rowTotal, total_cost: rowTotal, adj_amount: 0, avg_rate: avgRate,
        last_active_ym: lastActiveYm, effective_snapshot: effSnap
      });
      if (fxOn) res.orig_total_cost = origTotal;
      return res;
    });

    // 2. 외주 인건비 (3단계 rate_snapshot 우선 > custom_rate > 업체·등급 기준단가; 최종원가 manual_final_cost 차액은 마지막 투입월에 자동 정리)
    const externalMonthly = zero(), externalMm = zero(), extOhMm = zero();   // extOhMm: 외주 인비례 대상(체크를 끄지 않은 사람)의 MM
    const externalDetails = (project.external_labor || []).map(ext => {
      const key = `${String(ext.vendor || "").trim()}|${String(ext.grade || "").trim()}`;
      const defaultRate = extRate.has(key) ? num(extRate.get(key)) : num(ext.base_rate);
      const snap = ext.rate_snapshot && typeof ext.rate_snapshot === "object" ? ext.rate_snapshot : null;
      const snapSteps = snap ? rateSteps(snap) : null;
      const hasCustom = !isBlank(ext.custom_rate);
      const applied = snap ? pyRound(num(snap.base), 2) : (hasCustom ? pyRound(num(ext.custom_rate), 2) : pyRound(defaultRate, 2));
      const vr = extRowMap.get(key) || null;
      const effSnap = snap || {
        base: applied,
        chg1_ym: (!hasCustom && vr) ? (normalizeYm(vr.chg1_ym, "") || "") : "",
        chg1_rate: (!hasCustom && vr && !isBlank(vr.chg1_rate)) ? pyRound(num(vr.chg1_rate), 2) : "",
        chg2_ym: (!hasCustom && vr) ? (normalizeYm(vr.chg2_ym, "") || "") : "",
        chg2_rate: (!hasCustom && vr && !isBlank(vr.chg2_rate)) ? pyRound(num(vr.chg2_rate), 2) : ""
      };
      const mmMap = ext.mm || {}, mRates = ext.monthly_rates || {}, mAmts = ext.monthly_amounts || {}, calc = {};
      const fxF = fxOn ? fxRateBetween(project, ext.currency, baseCur, ext.fx_rate) : 1;
      const hasManualFinal = !isBlank(ext.manual_final_cost);
      let baseOrigTotal = 0, baseTotal = 0, rowTotal = 0, origTotal = 0, totalMm = 0, lastActiveYm = "";
      months.forEach(m => {
        const mm = num(mmMap[m]);
        const rate = !isBlank(mRates[m]) ? pyRound(num(mRates[m]), 2)
          : (snap ? pyRound(stepRate(snapSteps, m, applied), 2)
            : (hasCustom ? applied : stepRate(extSteps.get(key) || [], m, applied)));
        const rawOrig = pyRound(mm * rate, 2);
        const rawCost = fxOn && fxF !== 1 ? pyRound(rawOrig * fxF, 2) : rawOrig;
        const origCost = (!hasManualFinal && !isBlank(mAmts[m])) ? pyRound(num(mAmts[m]), 2) : rawOrig;
        const cost = fxOn && fxF !== 1 ? pyRound(origCost * fxF, 2) : origCost;
        calc[m] = { mm, rate, cost, raw_cost: rawCost, diff_amt: pyRound(cost - rawCost, 2) };
        externalMonthly[m] = pyRound(externalMonthly[m] + cost, 2);
        externalMm[m] = pyRound(externalMm[m] + mm, 4);
        if (ext.overhead_eligible !== false) extOhMm[m] = pyRound(extOhMm[m] + mm, 4);
        baseOrigTotal = pyRound(baseOrigTotal + rawOrig, 2);
        baseTotal = pyRound(baseTotal + rawCost, 2);
        rowTotal = pyRound(rowTotal + cost, 2);
        origTotal = pyRound(origTotal + origCost, 2);
        totalMm = pyRound(totalMm + mm, 4);
        if (mm > 0) lastActiveYm = m;
      });
      if (hasManualFinal) {
        const targetOrig = pyRound(num(ext.manual_final_cost), 2);
        const targetCost = fxOn && fxF !== 1 ? pyRound(targetOrig * fxF, 2) : targetOrig;
        const diffCost = pyRound(targetCost - rowTotal, 2);
        const diffOrig = pyRound(targetOrig - origTotal, 2);
        const reconcileYm = lastActiveYm || (months.length ? months[months.length - 1] : "");
        if (diffCost !== 0 && reconcileYm && calc[reconcileYm]) {
          calc[reconcileYm].cost = pyRound(calc[reconcileYm].cost + diffCost, 2);
          calc[reconcileYm].diff_amt = pyRound(calc[reconcileYm].cost - calc[reconcileYm].raw_cost, 2);
          externalMonthly[reconcileYm] = pyRound(externalMonthly[reconcileYm] + diffCost, 2);
          if (!lastActiveYm) lastActiveYm = reconcileYm;
        }
        rowTotal = targetCost;
        origTotal = pyRound(origTotal + diffOrig, 2);
      }
      const totMm = pyRound(totalMm, 2);
      const avgRate = totMm > 0 ? pyRound(baseTotal / totMm, 0) : 0;
      const adjAmt = pyRound(rowTotal - baseTotal, 2);
      const res = Object.assign({}, ext, {
        default_rate: pyRound(defaultRate, 2), applied_rate: applied,
        is_overridden: !!(hasCustom || ext.rate_overridden),
        calc, total_mm: totMm, base_total_cost: baseTotal, total_cost: rowTotal,
        adj_amount: adjAmt, avg_rate: avgRate, last_active_ym: lastActiveYm, effective_snapshot: effSnap
      });
      if (fxOn) { res.orig_total_cost = origTotal; res.base_orig_total_cost = baseOrigTotal; }
      return res;
    });

    // 3. 일반경비 · 인비례경비(계정별 MM × 기준금액) · 기타비용 (2단계: 고정/월별 경비 먼저 → 매출/직접원가 비율 자동 예비비)
    const isPctMode = exp => exp && (exp.dist_mode === "pct_revenue" || exp.dist_mode === "pct_cost");
    const revenue = pyRound(num(project.contract_revenue), 2);
    const intOvh = zero(), extOvh = zero();
    // 인비례: 계정마다 인비례 대상 인력의 MM × 기준금액 (수기 · 고정값 없음 — 작업용 엑셀 수식과 같은 계산)
    const mmOverheads = mmAccounts.map(({ a: acc, idx: accIdx }) => {
      const internal = acc.category === "mm_internal", base = internal ? eligibleMm : extOhMm, unit = num(acc.unit_amount);
      const isWon = !acc.currency || acc.currency === "KRW";
      const autoRaw = Object.fromEntries(months.map(m => [m, pyRound(base[m] * unit, 2)]));
      const origMap = isWon ? wonCarry(autoRaw, months) : autoRaw;
      const fxF = fxOn ? fxRateBetween(project, acc.currency, baseCur, acc.fx_rate) : 1;
      const mMap = fxOn && fxF !== 1 ? Object.fromEntries(months.map(m => [m, pyRound(origMap[m] * fxF, 2)])) : origMap;
      const target = internal ? intOvh : extOvh;
      months.forEach(m => { target[m] = pyRound(target[m] + mMap[m], 2); });
      const res = { account: String(acc.account || ""), category: acc.category, unit_amount: pyRound(unit, 2),
        mm_monthly: Object.fromEntries(months.map(m => [m, pyRound(base[m], 2)])), calc_monthly: mMap, total_cost: pyRound(sumValues(mMap), 2) };
      if (fxOn) {
        if (acc.currency) res.currency = acc.currency;
        if (!isBlank(acc.fx_rate)) res.fx_rate = num(acc.fx_rate);
        res.orig_monthly = origMap;
        res.orig_total_cost = pyRound(sumValues(origMap), 2);
      }
      Object.defineProperty(res, "acc_idx", { value: accIdx, enumerable: false });
      return res;
    });
    // OT비용: 프로젝트 전체 금액 하나 — 내부 인건비(노무비)에 넣고 달에는 고르게
    const otMonthly = distributeMonthly({ dist_mode: "equal_total", total_input: num(project.ot_cost) }, months);
    months.forEach(m => { internalMonthly[m] = pyRound(internalMonthly[m] + otMonthly[m], 2); });
    const tOt = pyRound(sumValues(otMonthly), 2);
    const totalLaborMmByMonth = Object.fromEntries(months.map(m => [m, pyRound(num(internalAllMm[m]) + num(externalMm[m]), 4)]));
    // 재료비: 구분 · 내용 · 분배방식(총액 균등/투입월 균등/투입공수 비례/월별 직접) · 금액
    const materialMonthly = zero();
    const materialDetails = (project.materials || []).map(x => {
      const mMode = x.dist_mode || "equal_total";
      const origMap = distributeMonthly({ dist_mode: mMode, total_input: num(x.amount), monthly: x.monthly, currency: x.currency }, months, undefined, totalLaborMmByMonth);
      const fxF = fxOn ? fxRateBetween(project, x.currency, baseCur, x.fx_rate) : 1;
      const mMap = fxOn && fxF !== 1 ? Object.fromEntries(months.map(m => [m, pyRound(origMap[m] * fxF, 2)])) : origMap;
      months.forEach(m => { materialMonthly[m] = pyRound(materialMonthly[m] + mMap[m], 2); });
      const res = Object.assign({}, x, { dist_mode: mMode, calc_monthly: mMap, total_cost: pyRound(sumValues(mMap), 2) });
      if (fxOn) { res.orig_monthly = origMap; res.orig_total_cost = pyRound(sumValues(origMap), 2); }
      return res;
    });
    const tMaterial = pyRound(sumValues(materialMonthly), 2);

    // 1차 패스: 비율 자동(pct_revenue · pct_cost)이 아닌 일반·기타경비 먼저 계산
    const generalMonthly = zero(), customMonthly = zero();
    const bpByPhase = [{}, {}, {}, {}, {}], bpAll = {};   // 회차별 금액 경비: 회차마다 제 몫 · 달 합
    const pass1 = (list, monthly) => (list || []).map(exp => {
      if (isPctMode(exp)) return null;
      const origMap = distributeMonthly(exp, months, undefined, totalLaborMmByMonth, phaseSplit(project.phases, project).months);
      const fxF = fxOn ? fxRateBetween(project, exp.currency, baseCur, exp.fx_rate) : 1;
      const mMap = fxOn && fxF !== 1 ? Object.fromEntries(months.map(m => [m, pyRound(origMap[m] * fxF, 2)])) : origMap;
      months.forEach(m => { monthly[m] = pyRound(monthly[m] + mMap[m], 2); });
      const res = Object.assign({}, exp, { calc_monthly: mMap, total_cost: pyRound(sumValues(mMap), 2) });
      if (origMap.phase_monthly) {
        const pmBase = origMap.phase_monthly.map(o => Object.fromEntries(Object.entries(o).map(([m, v]) => [m, fxF !== 1 ? pyRound(v * fxF, 2) : v])));
        Object.defineProperty(res, "phase_monthly", { value: pmBase, enumerable: false });
        pmBase.forEach((o, i) => Object.entries(o).forEach(([m, v]) => { bpByPhase[i][m] = (bpByPhase[i][m] || 0) + v; bpAll[m] = (bpAll[m] || 0) + v; }));
      }
      if (fxOn) { res.orig_monthly = origMap; res.orig_total_cost = pyRound(sumValues(origMap), 2); }
      return res;
    });
    const generalP1 = pass1(project.general_expenses, generalMonthly);
    const customP1 = pass1(project.custom_costs, customMonthly);

    const tInternal = pyRound(sumValues(internalMonthly), 2), tExternal = pyRound(sumValues(externalMonthly), 2);
    const tIntOvh = pyRound(sumValues(intOvh), 2), tExtOvh = pyRound(sumValues(extOvh), 2);
    const baseDirectCost = pyRound(tInternal + tExternal + tMaterial + sumValues(generalMonthly) + tIntOvh + tExtOvh + sumValues(customMonthly), 2);

    // 2차 패스: 매출 비율(pct_revenue) · 직접원가 비율(pct_cost) 자동 산정 경비/예비비 (순환 참조 없음)
    const pass2 = (list, p1, monthly) => (list || []).map((exp, i) => {
      if (p1[i]) return p1[i];
      const rate = Math.max(0, num(exp.rate_input));
      const base = exp.dist_mode === "pct_revenue" ? revenue : baseDirectCost;
      const autoTotal = pyRound((base * rate) / 100, 2);
      const mMap = distributeMonthly(exp, months, autoTotal);
      months.forEach(m => { monthly[m] = pyRound(monthly[m] + mMap[m], 2); });
      return Object.assign({}, exp, { rate_input: rate, auto_base: base, auto_total: autoTotal, calc_monthly: mMap, total_cost: pyRound(sumValues(mMap), 2) });
    });
    const generalDetails = pass2(project.general_expenses, generalP1, generalMonthly);
    const customDetails = pass2(project.custom_costs, customP1, customMonthly);

    const tGeneral = pyRound(sumValues(generalMonthly), 2), tCustom = pyRound(sumValues(customMonthly), 2);
    const totalCost = pyRound(tInternal + tExternal + tMaterial + tGeneral + tIntOvh + tExtOvh + tCustom, 2);
    const profit = pyRound(revenue - totalCost, 2);
    const margin = revenue > 0 ? pyRound((profit / revenue) * 100.0, 2) : 0;
    const hurdle = pyRound(num(project.target_hurdle_rate), 2);

    // 내부인력 투입 비율(%) 및 최소 투입 비율 제약 점검
    const internalMmTotal = pyRound(internalDetails.reduce((a, r) => a + num(r.total_mm), 0), 2);
    const externalMmTotal = pyRound(externalDetails.reduce((a, r) => a + num(r.total_mm), 0), 2);
    const totalLaborMm = pyRound(internalMmTotal + externalMmTotal, 2);
    const totalLaborCost = pyRound(tInternal + tExternal, 2);
    const mmRatio = totalLaborMm > 0 ? pyRound((internalMmTotal / totalLaborMm) * 100, 2) : 0;
    const costRatio = totalLaborCost > 0 ? pyRound((tInternal / totalLaborCost) * 100, 2) : 0;
    const minRatio = Math.min(100, Math.max(0, num(project.min_internal_ratio)));
    const ratioBasis = project.min_internal_basis === "cost" ? "cost" : "mm";
    const actualRatio = ratioBasis === "cost" ? costRatio : mmRatio;
    const ratioMet = minRatio <= 0 || actualRatio >= minRatio;
    const ratioGap = pyRound(actualRatio - minRatio, 2);
    const convertMm = minRatio > 0 && ratioBasis === "mm" && !ratioMet ? pyRound(Math.max(0, (minRatio / 100) * totalLaborMm - internalMmTotal), 2) : 0;
    const internalRatioInfo = {
      target: minRatio, basis: ratioBasis, actual: actualRatio,
      mm_ratio: mmRatio, cost_ratio: costRatio,
      internal_mm: internalMmTotal, external_mm: externalMmTotal, total_mm: totalLaborMm,
      met: ratioMet, gap: ratioGap, convert_mm: convertMm
    };
    const monthCost = m => (internalMonthly[m] || 0) + (externalMonthly[m] || 0) + (materialMonthly[m] || 0) + (generalMonthly[m] || 0) + (intOvh[m] || 0) + (extOvh[m] || 0) + (customMonthly[m] || 0);

    // 원가 구성: 항목별 금액 · 총 원가 대비 비중(%) — 경비는 같은 이름끼리 합침
    const share = v => (totalCost > 0 ? pyRound((v / totalCost) * 100.0, 2) : 0);
    const accRank = rankOf((settings.expense_accounts || []).map(a => a.account));
    const byName = (rows, key) => {   // 같은 이름끼리 합치고 기준정보의 계정 순서로
      const acc = new Map();
      rows.forEach(r => { const n = String(r[key] || "").trim() || "(이름 없음)"; acc.set(n, pyRound((acc.get(n) || 0) + r.total_cost, 2)); });
      return sortByRanks([...acc].map(([name, amount]) => ({ name, amount, share: share(amount) })), [x => accRank(x.name)]);
    };
    // 통화별 자동 분리 헬퍼 (외화가 1건이라도 존재하면 원화/외화 항목별 하위 행 분리)
    const curLabel = c => (c === "KRW" ? "원화" : c);
    const byNameFx = (rows, key, useAccRank) => {
      if (!fxOn) return byName(rows, key);
      const hasFx = rows.some(r => r.currency && r.currency !== baseCur && num(r.total_cost) !== 0);
      if (!hasFx) return byName(rows, key);
      const nameCurs = new Map();
      rows.forEach(r => {
        const n = String(r[key] || "").trim() || "(이름 없음)";
        const cur = r.currency || baseCur;
        if (!nameCurs.has(n)) nameCurs.set(n, new Set());
        nameCurs.get(n).add(cur);
      });
      const acc = new Map();
      rows.forEach(r => {
        const baseN = String(r[key] || "").trim() || "(이름 없음)";
        const cur = r.currency || baseCur;
        const multiForName = (nameCurs.get(baseN) || new Set()).size >= 2;
        const dispName = (cur !== baseCur || multiForName) ? `${baseN} (${curLabel(cur)})` : baseN;
        const mapKey = `${baseN}||${cur}`;
        const prev = acc.get(mapKey) || { baseName: baseN, name: dispName, currency: cur, amount: 0, orig_amount: 0 };
        prev.amount = pyRound(prev.amount + num(r.total_cost), 2);
        prev.orig_amount = pyRound(prev.orig_amount + num(r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost), 2);
        acc.set(mapKey, prev);
      });
      const arr = [...acc.values()].map(x => ({
        name: x.name, amount: x.amount, share: share(x.amount),
        currency: x.currency, orig_amount: x.orig_amount, _base: x.baseName
      }));
      const sorted = useAccRank ? sortByRanks(arr, [x => accRank(x._base), x => (x.currency === baseCur ? 0 : 1)]) : arr;
      return sorted.map(({ _base, ...rest }) => rest);
    };
    const byLaborFx = (rows, labelPrefix, extraItems) => {
      const items = (extraItems || []).slice();
      if (!fxOn) return items;
      const hasFx = rows.some(r => r.currency && r.currency !== baseCur && num(r.total_cost) !== 0);
      if (!hasFx) return items;
      const acc = new Map();
      rows.forEach(r => {
        const cur = r.currency || baseCur;
        const prev = acc.get(cur) || { currency: cur, amount: 0, orig_amount: 0 };
        prev.amount = pyRound(prev.amount + num(r.total_cost), 2);
        prev.orig_amount = pyRound(prev.orig_amount + num(r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost), 2);
        acc.set(cur, prev);
      });
      const ordered = [...acc.values()].filter(x => x.amount !== 0 || x.orig_amount !== 0).sort((a, b) => (a.currency === baseCur ? -1 : b.currency === baseCur ? 1 : a.currency.localeCompare(b.currency)));
      ordered.forEach(x => items.push({
        name: `${labelPrefix} (${curLabel(x.currency)})`,
        amount: x.amount, share: share(x.amount),
        currency: x.currency, orig_amount: x.orig_amount
      }));
      return items;
    };

    // 경비 = 일반경비 + 인비례 경비 (항목은 일반경비 이름별 · 인비례 계정별, 외화 시 통화별 분리), 기타경비는 따로
    const expTotal = pyRound(tGeneral + tIntOvh + tExtOvh, 2);
    const matRows = materialDetails.map(x => ({ name: String(x.category || x.content || "").trim() || "(구분 없음)", total_cost: x.total_cost, orig_total_cost: x.orig_total_cost, currency: x.currency }));
    const expRows = generalDetails.concat(mmOverheads.map(o => ({ name: o.account, total_cost: o.total_cost, orig_total_cost: o.orig_total_cost, currency: o.currency })));
    const composition = [
      { key: "internal_labor", label: "내부 인건비", amount: tInternal, share: share(tInternal), items: byLaborFx(internalDetails, "내부 인건비", tOt ? [{ name: "OT비용", amount: tOt, share: share(tOt) }] : []) },
      { key: "external_labor", label: "외주 인건비", amount: tExternal, share: share(tExternal), items: byLaborFx(externalDetails, "외주 인건비", []) },
      ...(materialDetails.length ? [{ key: "material", label: "재료비", amount: tMaterial, share: share(tMaterial), items: byNameFx(matRows, "name", false) }] : []),
      { key: "expense", label: "경비", amount: expTotal, share: share(expTotal), items: byNameFx(expRows, "name", true) },
      { key: "custom_cost", label: "기타경비", amount: tCustom, share: share(tCustom), items: byNameFx(customDetails, "name", true) }
    ];

    // 4. 분할계약 (최대 5회차): 별도 원가를 넣지 않으면 그 기간 달의 원가 합 — 내부 · 외주 인건비 · 경비(일반 · 인비례 · 기타)로도 나눔
    let cumRev = 0, cumCost = 0;
    const split = phaseSplit(project.phases, project);
    const phases = (project.phases || []).slice(0, 5).map((ph, i) => {
      const idx = i + 1;
      const ps = normalizeYm(ph.start_ym, ""), pe = normalizeYm(ph.end_ym, "");
      const phMonths = split.months[i], part = split.part(i);
      const rev = pyRound(num(ph.revenue), 2);
      const sumOf = f => pyRound(phMonths.reduce((a, m) => a + part(m, f(m)), 0), 2);
      const pInt = sumOf(m => internalMonthly[m] || 0), pExt = sumOf(m => externalMonthly[m] || 0);
      const sumBp = f => pyRound(phMonths.reduce((a, m) => a + part(m, f(m) - (bpAll[m] || 0)) + (bpByPhase[i][m] || 0), 0), 2);   // 회차별 금액 경비는 제 몫 그대로
      const pExp = sumBp(m => (materialMonthly[m] || 0) + (generalMonthly[m] || 0) + (intOvh[m] || 0) + (extOvh[m] || 0) + (customMonthly[m] || 0));   // 경비 열 = 재료비 + 경비
      const calcCost = sumBp(monthCost), overridden = !isBlank(ph.override_cost);
      const cost = overridden ? pyRound(num(ph.override_cost), 2) : calcCost;
      cumRev = pyRound(cumRev + rev, 2);
      cumCost = pyRound(cumCost + cost, 2);
      const pMargin = rev > 0 ? pyRound(((rev - cost) / rev) * 100.0, 2) : 0;
      return {
        phase_no: idx, title: String(ph.title || `${idx}차 계약`), start_ym: ps, end_ym: pe,
        revenue: rev, cost, calc_cost: calcCost, overridden, internal_labor: pInt, external_labor: pExt, expense: pExp, profit: pyRound(rev - cost, 2), margin_rate: pMargin,
        hurdle_met: rev > 0 && hurdle > 0 ? pMargin >= hurdle : false, hurdle_gap: pyRound(pMargin - hurdle, 2),
        cum_revenue: cumRev, cum_cost: cumCost, rem_revenue: pyRound(revenue - cumRev, 2), rem_cost: pyRound(totalCost - cumCost, 2)
      };
    });

    return {
      months,
      summary: {
        revenue, total_cost: totalCost, profit, margin_rate: margin, hurdle_rate: hurdle,
        cost_ratio: revenue > 0 ? pyRound((totalCost / revenue) * 100, 1) : 0,
        hurdle_gap: pyRound(margin - hurdle, 2), hurdle_met: margin >= hurdle,
        hurdle_need_cut: revenue > 0 && hurdle > 0 ? Math.max(0, pyRound(totalCost - revenue * (1 - hurdle / 100), 0)) : 0,
        internal_ratio: internalRatioInfo, composition,
        breakdown: { internal_labor: tInternal, ot_cost: tOt, external_labor: tExternal, material: tMaterial, general_expense: tGeneral, internal_overhead: tIntOvh, external_overhead: tExtOvh, custom_cost: tCustom }
      },
      details: {
        internal_labor: internalDetails, external_labor: externalDetails, general_expenses: generalDetails,
        internal_overhead_monthly: intOvh, external_overhead_monthly: extOvh, mm_overheads: mmOverheads, custom_costs: customDetails,
        ot_monthly: otMonthly, materials: materialDetails, material_monthly: materialMonthly
      },
      phases,
      estimate: estimateWithRevenue(calculateEstimate(project.estimate || {}, settings), project),
      computed_at: nowText()
    };
  }

  // ---------- 인력 투입 현황 (화면 '투입 현황' · 보고서) ----------
  //  calc: calculateProjectCost 결과, o: { by: area|grade|role|vendor|kind, scope: all|internal|external, months: 집계할 달 (없으면 전체) }
  //  → { months, rows: [{ key, mm{달}, total_mm, cost, share(금액 비중 %), people }], total: {...} }
  const BY = {
    area: r => String(r.area || "").trim() || "(미지정)",
    grade: r => String(r.grade || "").trim() || "(미지정)",
    role: r => String(r.role || "").trim() || "(미지정)",
    vendor: r => (r.__kind === "internal" ? "내부" : String(r.vendor || "").trim() || "(미지정)"),
    kind: r => (r.__kind === "internal" ? "내부" : "외주"),
    dept: r => String(r.dept || "").trim() || "(미지정)",
    system: r => String(r.system || "").trim() || "(미지정)",
    site: r => String(r.site || "").trim() || "(미지정)",
    proposal: r => (r.prop_role ? `${r.prop_role} ${r.prop_level || ""}`.trim() : "(미지정)")
  };
  // 인력 계획 → 견적 인건비 줄: 제안 직무 · 등급 · 근무지별 MM 합 (missing: 제안 직무 · 등급이 없는 인력)
  function estimateFromPlan(calc) {
    const groups = new Map(), missing = [];
    calc.details.internal_labor.concat(calc.details.external_labor).forEach(r => {
      if (!num(r.total_mm)) return;
      if (!r.prop_role || !r.prop_level) { missing.push(r.name || "?"); return; }
      const site = String(r.site || "").trim();
      const k = `${r.prop_role}|${r.prop_level}|${site}`;
      const g = groups.get(k) || { role: r.prop_role, level: r.prop_level, site, mm: 0, unit_price: "", memo: "" };
      g.mm = pyRound(g.mm + num(r.total_mm), 2);
      groups.set(k, g);
    });
    return { labor: [...groups.values()], missing };
  }
  // 사번/ID 로 합친 인력 계획: 승진(직급이 바뀐 줄) · 여러 업무로 나눈 줄을 한 사람으로
  //  → [{ emp_id, names, parts: [{ staff_id, grade, role, from, to, total_mm, total_cost }](투입 시작 순), mm{달}, cost{달}, total_mm, total_cost, over: [한 달 MM 합이 1 넘는 달] }]
  //  kind: "internal"(grade = 직급) | "external"(grade = 업체 기술등급). 순서 = 그 사번이 처음 나온 줄 순서
  function byEmp(rows, months, kind) {
    const map = new Map();
    (rows || []).forEach(r => {
      const id = String(r.emp_id || "").trim() || `(${r.staff_id || r.name || "?"})`;
      if (!map.has(id)) map.set(id, { emp_id: id, names: [], parts: [], mm: Object.fromEntries(months.map(m => [m, 0])), cost: Object.fromEntries(months.map(m => [m, 0])), total_mm: 0, total_cost: 0 });
      const g = map.get(id), used = months.filter(m => num(r.calc[m].mm));
      const nm = String(r.name || "").trim();
      if (nm && !g.names.includes(nm)) g.names.push(nm);
      g.parts.push({ staff_id: r.staff_id || "", grade: kind === "external" ? `${r.vendor || ""} ${r.grade || ""}`.trim() : r.grade || "", role: r.role || "",
        from: used[0] || "", to: used[used.length - 1] || "", total_mm: num(r.total_mm), total_cost: num(r.total_cost) });
      months.forEach(m => { g.mm[m] = pyRound(g.mm[m] + num(r.calc[m].mm), 4); g.cost[m] = pyRound(g.cost[m] + num(r.calc[m].cost), 2); });
      g.total_mm = pyRound(g.total_mm + num(r.total_mm), 2);
      g.total_cost = pyRound(g.total_cost + num(r.total_cost), 2);
    });
    return [...map.values()].map(g => {
      g.parts.sort((a, b) => (a.from || "9999") < (b.from || "9999") ? -1 : (a.from || "9999") > (b.from || "9999") ? 1 : 0);
      months.forEach(m => { g.mm[m] = pyRound(g.mm[m], 2); });
      g.over = months.filter(m => g.mm[m] > 1);
      return g;
    });
  }

  function staffStats(calc, o = {}) {   // o.settings 가 있으면 기준정보 순서로
    const months = o.months && o.months.length ? calc.months.filter(m => o.months.includes(m)) : calc.months;
    const scope = o.scope || "all", keyOf = BY[o.by] || BY.area;
    const people = [];
    if (scope !== "external") calc.details.internal_labor.forEach(r => people.push(Object.assign({ __kind: "internal" }, r)));
    if (scope !== "internal") calc.details.external_labor.forEach(r => people.push(Object.assign({ __kind: "external" }, r)));
    const groups = new Map();
    people.forEach(r => {
      const k = keyOf(r);
      if (!groups.has(k)) groups.set(k, { key: k, mm: Object.fromEntries(months.map(m => [m, 0])), total_mm: 0, cost: 0, people: 0 });
      const g = groups.get(k);
      let any = false;
      months.forEach(m => {
        const c = r.calc[m] || { mm: 0, cost: 0 };
        g.mm[m] = pyRound(g.mm[m] + c.mm, 2); g.total_mm = pyRound(g.total_mm + c.mm, 2); g.cost = pyRound(g.cost + c.cost, 2);
        if (c.mm) any = true;
      });
      if (any) g.people += 1;
    });
    const rows = [...groups.values()];
    const totalCost = rows.reduce((a, g) => pyRound(a + g.cost, 2), 0), totalMm = rows.reduce((a, g) => pyRound(a + g.total_mm, 2), 0);
    rows.forEach(g => { g.share = totalCost > 0 ? pyRound((g.cost / totalCost) * 100, 2) : 0; g.mm_share = totalMm > 0 ? pyRound((g.total_mm / totalMm) * 100, 2) : 0; });
    const st = o.settings || {};
    const order = { dept: st.departments, area: st.areas, system: st.systems, site: st.work_sites, proposal: (st.proposal_roles || []).flatMap(r => (st.proposal_levels || []).map(l => `${r.role} ${l}`)), grade: gradeNames(st).concat(st.external_grades || []), vendor: ["내부"].concat(vendorNames(st)), kind: ["내부", "외주"] }[o.by];
    const rank = rankOf(order || []);
    const sorted = sortByRanks(rows, [g => rank(g.key)]);   // 기준정보에 없는 값(역할 등)은 나온 순서
    rows.length = 0; rows.push(...sorted);
    return { months, rows, total: { mm: Object.fromEntries(months.map(m => [m, pyRound(rows.reduce((a, g) => a + g.mm[m], 0), 2)])), total_mm: totalMm, cost: totalCost, people: rows.reduce((a, g) => a + g.people, 0) } };
  }

  // ---------- 부서별 손익 ----------
  //  인건비 · 인비례 경비는 사람의 부서, 일반 · 기타경비는 항목의 부서(비우면 공통 → 기준에 따라 나눔)
  //  매출은 기준(settings.dept_revenue_basis)에 따라 부서 직접 원가 · MM 비율로 나누거나 직접 입력
  //  부서 합계 = 통합 원가 (나눌 때 생기는 1원 단위 끝수는 가장 큰 부서에). 공통경비를 직접 입력하면 입력한 금액 그대로 (차이는 common_gap)
  const DEPT_BASIS = [{ v: "cost", t: "직접 원가 비율" }, { v: "mm", t: "MM 비율" }, { v: "revenue", t: "매출 비율" }, { v: "equal", t: "똑같이" }, { v: "manual", t: "직접 입력" }];
  const DEPT_REV_BASIS = [{ v: "cost", t: "직접 원가 비율" }, { v: "mm", t: "MM 비율" }, { v: "manual", t: "직접 입력" }];
  //  o: { months: 이 달들만 (분할계약 회차), revenue: 부서별 매출 {부서: 원} (없으면 project.dept_revenue), common: 직접 입력한 공통경비 {부서: 원} (없으면 project.dept_common),
  //       override: 회차에 별도 원가를 넣었으면 그 금액 — 계산한 부서 비율대로 맞춤, target_revenue: 비교할 매출 (회차 매출) }
  // 분할계약 회차의 달과 경계 달 나누기: 회차 i 가 다음 회차 시작 달에 끝나고 end_share(0~1)가 있으면
  // 그 달 값의 end_share 만큼은 회차 i, 나머지는 회차 i+1 (금액은 앞 회차를 반올림, 나머지를 뒤 회차에)
// 마지막 회차가 프로젝트보다 먼저 끝나면(끝 달이 앞서거나, 일자 입력에서 같은 달의 앞선 날) end_share 만큼만 그 회차, 나머지는 어느 회차에도 넣지 않음 → 잔액(미배정)
  // 마지막 회차가 끝 달 몫을 가질 수 있는가 — 프로젝트보다 먼저 끝날 때
  function phaseTailOpen(project, ph) {
    const endYm = normalizeYm((project || {}).end_date, ""), e = normalizeYm((ph || {}).end_ym, "");
    if (!endYm || !e) return false;
    if (e < endYm) return true;
    const pe = String(project.end_date || ""), d = String(ph.end_date || "");
    return e === endYm && project.date_mode === "date" && pe.length === 10 && d.length === 10 && d < pe;
  }
  function phaseSplit(rawPhases, project) {
    const list = (rawPhases || []).slice(0, 5);
    const rng = list.map(ph => {
      const s = normalizeYm(ph.start_ym, ""), e = normalizeYm(ph.end_ym, "");
      return s && e ? monthRange(s, e) : [];
    });
    const bounds = {};   // 달 → { s, i }
    list.forEach((ph, i) => {
      const a = rng[i], b = rng[i + 1];
      if (!b && a.length && !isBlank(ph.end_share) && phaseTailOpen(project, ph)) {
        const sh = num(ph.end_share), m = a[a.length - 1];
        if (sh >= 0 && sh <= 1 && !bounds[m]) bounds[m] = { s: sh, i, last: true };
        return;
      }
      if (!b || !a.length || !b.length || isBlank(ph.end_share) || a[a.length - 1] !== b[0]) return;
      const sh = num(ph.end_share);
      if (sh >= 0 && sh <= 1 && !bounds[b[0]]) bounds[b[0]] = { s: sh, i };
    });
    const part = i => (m, v, dec = 0) => {
      const b = bounds[m];
      if (!b || (b.i !== i && b.i + 1 !== i)) return v;
      const first = pyRound(num(v) * b.s, dec);
      return b.i === i ? first : pyRound(num(v) - first, dec);
    };
    return { months: rng, bounds, part };
  }

  // 분배 방식을 바꿀 때 지금 금액(합계)을 새 방식의 입력값으로 — 매달 같은 금액은 합계 ÷ 개월, 비율 방식은 그 금액이 되는 %
  function carryDistInput(project, calc, listKey, idx, mode) {
    const d = ((calc.details || {})[listKey] || [])[idx] || {}, months = calc.months || [];
    const total = d.orig_total_cost !== undefined ? num(d.orig_total_cost) : num(d.total_cost);
    if (listKey === "materials") return { amount: pyRound(total, 2) };
    if (mode === "fill_all") return { unit_input: months.length ? pyRound(total / months.length, 2) : 0 };
    if (mode === "pct_revenue" || mode === "pct_cost") {
      const isPct = e => e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost";
      const rows = (calc.details.general_expenses || []).concat(calc.details.custom_costs || []);
      const pctSum = rows.filter(isPct).reduce((a, e) => a + num(e.total_cost), 0);
      const base = mode === "pct_revenue" ? num(calc.summary.revenue) : num(calc.summary.total_cost) - pctSum - (isPct(d) ? 0 : num(d.total_cost));
      return { rate_input: base > 0 ? pyRound((num(d.total_cost) / base) * 100, 4) : 0 };
    }
    return { total_input: pyRound(total, 2) };
  }
  // 달별 금액을 회차별로 모음 (경계 달은 회차 몫으로) — 회차별 금액(by_phase)으로 바꿀 때의 시작값 · 화면 표시
  function phaseAmountsOf(project, monthly) {
    const sp = phaseSplit(project.phases, project);
    return sp.months.map((ms, i) => { const part = sp.part(i); return pyRound(ms.reduce((a, m) => a + part(m, num((monthly || {})[m])), 0), 2); });
  }
  // 회차 기간 점검: 겹침(경계 달 몫 없이 두 회차) · 한 달에 경계 둘 이상 · 경계 몫 미입력 · 빈 달 · 일자 틈/겹침
  function phaseCheck(project) {
    const list = (project.phases || []).slice(0, 5), sp = phaseSplit(list, project);
    const cnt = {};
    sp.months.forEach(ms => ms.forEach(m => { cnt[m] = (cnt[m] || 0) + 1; }));
    const noShare = [], gaps = [], dateGaps = [], dateOverlaps = [];
    list.forEach((ph, i) => {
      const a = sp.months[i], b = sp.months[i + 1];
      if (!b || !a.length || !b.length) return;
      if (a[a.length - 1] === b[0] && isBlank(ph.end_share)) noShare.push(b[0]);
      if (b[0] > a[a.length - 1]) gaps.push(...monthRange(a[a.length - 1], b[0]).slice(1, -1));
      const e = String(ph.end_date || ""), st = String(list[i + 1].start_date || "");
      if (project.date_mode === "date" && e.length === 10 && st.length === 10) {
        const next = new Date(Date.UTC(+e.slice(0, 4), +e.slice(5, 7) - 1, +e.slice(8, 10) + 1)).toISOString().slice(0, 10);
        if (st > next) dateGaps.push(`${e} ~ ${st}`);
        else if (st < next) dateOverlaps.push(`${st} ~ ${e}`);
      }
    });
    // 마지막 회차 뒤 프로젝트 끝까지 빈 기간 — 그 원가는 미배정(잔액)
    const tail = [], last = list[list.length - 1];
    if (last && phaseTailOpen(project, last)) {
      const de = String(last.end_date || ""), pe = String(project.end_date || "");
      if (project.date_mode === "date" && de.length === 10 && pe.length === 10) tail.push(`${new Date(Date.UTC(+de.slice(0, 4), +de.slice(5, 7) - 1, +de.slice(8, 10) + 1)).toISOString().slice(0, 10)} ~ ${pe}`);
      else tail.push(`${monthRange(last.end_ym, normalizeYm(pe, ""))[1] || ""} ~ ${normalizeYm(pe, "")}`);
    }
    const multi = Object.keys(cnt).filter(m => cnt[m] > 2).sort();
    const overlap = Object.keys(cnt).filter(m => cnt[m] === 2 && !sp.bounds[m] && !noShare.includes(m)).sort();
    return { overlap, multi, noShare, gaps, dateGaps, dateOverlaps, tail };
  }
  // 경계 달 몫 기본값: 회차가 끝나는 날까지의 날수 ÷ 그 달 날수 (3/10 → 10/31 = 0.32)
  //  capDate: 프로젝트 종료일 — 같은 달이면 그 날까지만 센다 (12/4 종료 · 프로젝트 12/28 → 4/28 = 0.14)
  function defaultEndShare(dateStr, capDate) {
    const d = String(dateStr || ""), cap = String(capDate || "");
    if (d.length !== 10) return "";
    const y = +d.slice(0, 4), m = +d.slice(5, 7), day = +d.slice(8, 10);
    const len = cap.length === 10 && cap.slice(0, 7) === d.slice(0, 7) ? +cap.slice(8, 10) : new Date(Date.UTC(y, m, 0)).getUTCDate();
    return day >= len ? "" : pyRound(day / len, 2);
  }

  function deptSummary(project, calc, o = {}) {
    const st = project.settings || {}, depts = [...new Set((st.departments || []).map(d => String(d).trim()).filter(Boolean))];
    const basis = DEPT_BASIS.some(b => b.v === st.dept_common_basis) ? st.dept_common_basis : "cost";
    const revBasis = DEPT_REV_BASIS.some(b => b.v === st.dept_revenue_basis) ? st.dept_revenue_basis : "manual";
    const UNK = "(미지정)", revIn = revBasis === "manual" ? (o.revenue || project.dept_revenue || {}) : {}, comIn = o.common || project.dept_common || {};
    const months = o.months ? calc.months.filter(m => o.months.includes(m)) : calc.months;
    const W = o.part || ((m, v) => num(v));   // 경계 달은 회차 몫만 (금액은 원 단위, MM 은 소수 2자리)
    const sumM = f => pyRound(months.reduce((a, m) => a + num(f(m)), 0), 2);
    const rows = new Map();
    const get = k => {
      if (!rows.has(k)) rows.set(k, { dept: k, revenue: k === UNK ? 0 : pyRound(num(revIn[k]), 2), internal_labor: 0, external_labor: 0, overhead: 0, expense: 0, common: 0, mm: 0, people: 0 });
      return rows.get(k);
    };
    depts.forEach(get);
    const keyOf = d => (depts.includes(String(d || "").trim()) ? String(d).trim() : UNK);
    const add = (g, f, v) => { g[f] = pyRound(g[f] + v, 2); };
    // 끝수 맞추기: 나눈 합이 전체와 다르면 가장 큰 몫에
    const settle = (parts, total, f) => {
      const sum = parts.reduce((a, [g, v]) => a + v, 0), diff = pyRound(total - sum, 2);
      parts.forEach(([g, v]) => add(g, f, v));
      if (diff && parts.length) add(parts.reduce((m, x) => (x[1] > m[1] ? x : m))[0], f, diff);
    };
    // 달마다 나눠서 더함 → 회차(기간)별 부서 금액을 더하면 전체 기간과 같음
    const dm = (g, m, v, f) => { const k = f || "d"; g[k] = g[k] || {}; g[k][m] = (g[k][m] || 0) + v; };   // 부서의 달별 직접 원가(d) · MM(mmM)
    [["internal_labor", calc.details.internal_labor], ["external_labor", calc.details.external_labor]].forEach(([f, list]) => list.forEach(r => {
      const g = get(keyOf(r.dept));
      let mm = 0;
      months.forEach(m => { const c = r.calc[m] || {}, cv = W(m, c.cost), mv = W(m, c.mm, 2); add(g, f, cv); dm(g, m, cv); dm(g, m, mv, "mmM"); if (f === "internal_labor") dm(g, m, cv, "im"); mm += mv; });
      add(g, "mm", pyRound(mm, 2));
      if (mm) g.people += 1;
    }));
    (calc.details.mm_overheads || []).forEach(o => {   // 인비례: 계정 · 달마다 그 사람 MM × 기준금액
      const people = o.category === "mm_internal" ? calc.details.internal_labor.filter(r => r.overhead_eligible) : calc.details.external_labor.filter(r => r.overhead_eligible !== false);
      months.forEach(m => {
        const parts = people.map(r => [get(keyOf(r.dept)), pyRound(W(m, (r.calc[m] || {}).mm, 2) * num(o.unit_amount), 2)]).filter(x => x[1]);
        settle(parts, W(m, o.calc_monthly[m]), "overhead");
        parts.forEach(([g, v]) => dm(g, m, v));
      });
    });
    // OT비용(내부 인건비): 그 달 부서별 내부 인건비 비율로 (없으면 등록된 부서에 똑같이)
    months.forEach(m => {
      const ot = W(m, (calc.details.ot_monthly || {})[m]);
      if (!ot) return;
      const base = depts.map(d => rows.get(d)), w = g => num((g.im || {})[m]);
      const ws = base.reduce((a, g) => a + w(g), 0);
      settle(base.map(g => [g, pyRound(ws > 0 ? (ot * w(g)) / ws : ot / Math.max(1, base.length), 2)]), ot, "internal_labor");
      base.forEach(g => dm(g, m, ws > 0 ? (ot * w(g)) / ws : ot / Math.max(1, base.length)));
    });
    const commonM = {};
    months.forEach(m => { const v = W(m, (calc.details.material_monthly || {})[m]); if (v) commonM[m] = pyRound((commonM[m] || 0) + v, 2); });   // 재료비는 공통
    calc.details.general_expenses.concat(calc.details.custom_costs).forEach(e => {
      const d = String(e.dept || "").trim();
      months.forEach(m => {
        const v = o.phaseIdx !== undefined && e.phase_monthly ? num((e.phase_monthly[o.phaseIdx] || {})[m]) : W(m, e.calc_monthly[m]);
        if (!v) return;
        if (depts.includes(d)) { add(get(d), "expense", v); dm(get(d), m, v); } else commonM[m] = pyRound((commonM[m] || 0) + v, 2);
      });
    });
    const real = depts.map(d => rows.get(d));
    const target = o.target_revenue !== undefined ? o.target_revenue : calc.summary.revenue;
    // 매출 자동 나누기 (등록된 부서에만): 부서 직접 원가(인건비 · 인비례 · 직접 경비) 또는 MM 비율, 둘 다 0 이면 똑같이
    if (revBasis !== "manual" && real.length) {
      const rw = g => (revBasis === "mm" ? g.mm : g.internal_labor + g.external_labor + g.overhead + g.expense);
      const rs = real.reduce((a, g) => a + rw(g), 0), w = rs > 0 ? rw : () => 1, ws = rs > 0 ? rs : real.length;
      real.forEach(g => { g.revenue = 0; });
      settle(real.map(g => [g, pyRound((num(target) * w(g)) / ws, 2)]), pyRound(num(target), 2), "revenue");
    }
    // 공통경비 나누기 (등록된 부서에만, 달마다): 그 달의 직접 원가 · MM 비율, 매출 비율, 똑같이, 또는 부서마다 직접 입력한 금액
    const commonTotal = pyRound(Object.values(commonM).reduce((a, v) => a + v, 0), 2);
    if (basis === "manual") real.forEach(g => { g.common = pyRound(num(comIn[g.dept]), 2); });
    else Object.entries(commonM).forEach(([m, cm]) => {
      if (!cm || !real.length) return;
      const weight = g => (basis === "mm" ? num((g.mmM || {})[m]) : basis === "revenue" ? g.revenue : basis === "equal" ? 1 : num((g.d || {})[m]));
      let wsum = real.reduce((a, g) => a + weight(g), 0);
      const w = wsum > 0 ? weight : () => 1;
      wsum = wsum > 0 ? wsum : real.length;
      settle(real.map(g => [g, pyRound((cm * w(g)) / wsum, 2)]), cm, "common");
    });
    rows.forEach(g => { delete g.d; delete g.mmM; delete g.im; });
    const out = [...rows.values()].filter(g => g.dept !== UNK || g.internal_labor || g.external_labor || g.overhead || g.expense);
    const PARTS = ["internal_labor", "external_labor", "overhead", "expense", "common"];
    const costOf = g => pyRound(PARTS.reduce((a, f) => a + g[f], 0), 2);
    // 별도 원가: 계산한 금액을 같은 비율로 늘이거나 줄여 별도 원가에 맞춤 (끝수는 가장 큰 부서의 공통경비 칸에)
    const calcCost = pyRound(out.reduce((a, g) => a + costOf(g), 0), 2);
    const overridden = o.override !== undefined && o.override !== null && calcCost > 0 && pyRound(o.override, 2) !== calcCost;
    if (overridden) {
      const k = o.override / calcCost;
      out.forEach(g => PARTS.forEach(f => { g[f] = pyRound(g[f] * k, 2); }));
      const diff = pyRound(o.override - out.reduce((a, g) => a + costOf(g), 0), 2);
      if (diff) { const big = out.reduce((m, g) => (costOf(g) > costOf(m) ? g : m)); add(big, "common", diff); }
    }
    out.forEach(g => {
      g.cost = costOf(g);
      g.profit = pyRound(g.revenue - g.cost, 2);
      g.margin_rate = g.revenue > 0 ? pyRound((g.profit / g.revenue) * 100, 2) : 0;
    });
    const sum = f => pyRound(out.reduce((a, g) => a + g[f], 0), 2);
    const total = { revenue: sum("revenue"), internal_labor: sum("internal_labor"), external_labor: sum("external_labor"), overhead: sum("overhead"), expense: sum("expense"), common: sum("common"), cost: sum("cost"), mm: sum("mm"), people: out.reduce((a, g) => a + g.people, 0) };
    total.profit = pyRound(total.revenue - total.cost, 2);
    total.margin_rate = total.revenue > 0 ? pyRound((total.profit / total.revenue) * 100, 2) : 0;
    const commonGap = basis === "manual" ? pyRound(commonTotal - sum("common"), 2) : 0;
    return { rows: out, total, basis, revenue_basis: revBasis, common_total: commonTotal, common_gap: commonGap, common: sum("common"), months, overridden, revenue_gap: pyRound(target - total.revenue, 2), unassigned: out.some(g => g.dept === UNK) };
  }
  // 분할계약 회차마다 부서별 손익 (기간은 회차 기간 그대로, 매출은 회차 × 부서로 입력: phases[i].dept_revenue)
  function phaseDeptSummary(project, calc) {
    const split = phaseSplit(project.phases, project);
    return calc.phases.map((ph, i) => Object.assign({ phase: ph }, deptSummary(project, calc, {
      months: split.months[i] || [], part: split.part(i), phaseIdx: i,
      revenue: ((project.phases || [])[i] || {}).dept_revenue || {}, common: ((project.phases || [])[i] || {}).dept_common || {},
      override: ph.overridden ? ph.cost : undefined, target_revenue: ph.revenue })));
  }

  // 두 계산 결과(버전 · 지금) 비교 — 요약 줄과 사람별 MM · 인건비 (이름 + 내부/외주로 맞춤)
  function compareVersions(a, b) {
    const sa = a.summary, sb = b.summary, comp = (s, k) => ((s.composition.find(g => g.key === k) || {}).amount || 0);
    const compChildren = k => {
      const ga = (sa.composition.find(g => g.key === k) || {}).items || [];
      const gb = (sb.composition.find(g => g.key === k) || {}).items || [];
      const mapA = new Map(ga.map(x => [x.name, num(x.amount)]));
      const mapB = new Map(gb.map(x => [x.name, num(x.amount)]));
      const names = [...new Set(ga.map(x => x.name).concat(gb.map(x => x.name)))];
      return names.map(name => {
        const va = mapA.get(name) || 0, vb = mapB.get(name) || 0;
        return { name, a: va, b: vb, diff: pyRound(vb - va, 2) };
      });
    };
    const mmOf = c => pyRound(c.details.internal_labor.concat(c.details.external_labor).reduce((t, r) => t + num(r.total_mm), 0), 2);
    const row = (key, label, va, vb, unit, children) => ({ key, label, a: va, b: vb, diff: typeof va === "number" ? pyRound(vb - va, 2) : null, unit: unit || "won", ...(children ? { children } : {}) });
    const summary = [
      row("period", "기간", `${a.months[0] || ""} ~ ${a.months[a.months.length - 1] || ""} (${a.months.length}개월)`, `${b.months[0] || ""} ~ ${b.months[b.months.length - 1] || ""} (${b.months.length}개월)`, "text"),
      row("revenue", "계약 매출", sa.revenue, sb.revenue),
      row("internal_labor", "내부 인건비", comp(sa, "internal_labor"), comp(sb, "internal_labor"), "won", compChildren("internal_labor")),
      row("external_labor", "외주 인건비", comp(sa, "external_labor"), comp(sb, "external_labor"), "won", compChildren("external_labor")),
      row("material", "재료비", comp(sa, "material"), comp(sb, "material"), "won", compChildren("material")),
      row("expense", "경비", comp(sa, "expense"), comp(sb, "expense"), "won", compChildren("expense")),
      row("custom_cost", "기타경비", comp(sa, "custom_cost"), comp(sb, "custom_cost"), "won", compChildren("custom_cost")),
      row("total_cost", "총 원가", sa.total_cost, sb.total_cost),
      row("profit", "예상 이익", sa.profit, sb.profit),
      row("margin_rate", "예상 이익률", sa.margin_rate, sb.margin_rate, "pct"),
      row("hurdle_rate", "목표 허들률", sa.hurdle_rate, sb.hurdle_rate, "pct"),
      row("hurdle_gap", "허들 대비 차이", sa.hurdle_gap, sb.hurdle_gap, "pp"),
      row("internal_ratio", "내부인력 비율", (sa.internal_ratio || {}).actual || 0, (sb.internal_ratio || {}).actual || 0, "pct"),
      row("min_internal_ratio", "내부인력 목표율", (sa.internal_ratio || {}).target || 0, (sb.internal_ratio || {}).target || 0, "pct"),
      row("total_mm", "총 MM", mmOf(a), mmOf(b), "mm")
    ];
    const people = new Map();
    const add = (c, side) => [["내부", c.details.internal_labor], ["외주", c.details.external_labor]].forEach(([kind, rows]) => rows.forEach(r => {
      const k = `${kind}|${String(r.name || "").trim()}`;
      const p = people.get(k) || { kind, name: r.name || "", area: "", grade: "", a_mm: 0, b_mm: 0, a_cost: 0, b_cost: 0 };
      p[`${side}_mm`] = pyRound(p[`${side}_mm`] + num(r.total_mm), 2);
      p[`${side}_cost`] = pyRound(p[`${side}_cost`] + num(r.total_cost), 2);
      if (side === "b" || !p.grade) { p.area = r.area || p.area; p.grade = r.grade || p.grade; }
      people.set(k, p);
    }));
    add(a, "a"); add(b, "b");
    const staff = [...people.values()].map(p => Object.assign(p, { d_mm: pyRound(p.b_mm - p.a_mm, 2), d_cost: pyRound(p.b_cost - p.a_cost, 2) }));
    return { summary, staff };
  }


  // ---------- 투입 계획 변경 (버전 A → B): 인력 줄을 짝짓고 변경 유형 · 원인별 인건비 차이 ----------
  // 짝짓기: 인력ID(이름이나 사번이 같을 때 — 지운 번호를 새 사람이 다시 받는 경우를 막음) → 사번/ID → 이름(외주는 + 업체)
  // 원인 분해: 두 버전에 다 있는 달은 공수 효과(MM 차이 × A 의 그달 단가) + 단가 효과(나머지),
  //   한쪽에만 있는 달은 상대 투입 기간 안이면 공수, 밖이면 기간(착수 · 종료) 효과 — 합은 늘 인건비 차이와 같음
  const PLAN_TYPES = [
    { id: "mm", label: "공수 변경" }, { id: "period", label: "기간 변경 (착수 · 종료)" }, { id: "rate", label: "단가 변경" },
    { id: "replace", label: "대체" }, { id: "new", label: "신규 투입" }, { id: "out", label: "철수" }, { id: "role", label: "역할 · 소속 변경" }];
  const PLAN_ROLE_FIELDS = [["role", "역할"], ["area", "영역"], ["system", "시스템"], ["dept", "부서"], ["vendor", "업체"]];
  const ymIdx = ym => { const m = /^(\d{4})-(\d{2})/.exec(String(ym || "")); return m ? (+m[1]) * 12 + (+m[2]) - 1 : null; };
  const tx = v => String(v === undefined || v === null ? "" : v).trim();
  function staffPlanRows(calc) {
    const d = (calc && calc.details) || {};
    return [["내부", "internal_labor"], ["외주", "external_labor"]].flatMap(([kind, list]) => (d[list] || []).map((r, idx) => {
      const mm = {}, cost = {};
      Object.entries(r.calc || {}).forEach(([m, x]) => { if (num(x.mm)) mm[m] = num(x.mm); if (num(x.cost)) cost[m] = num(x.cost); });
      const act = Object.keys(mm).sort();
      return { kind, list, idx, r, sid: tx(r.staff_id), emp: tx(r.emp_id), name: tx(r.name), vendor: list === "external_labor" ? tx(r.vendor) : "",
        grade: tx(r.grade), mm, cost, start: act[0] || "", end: act[act.length - 1] || "", total_mm: num(r.total_mm), total_cost: num(r.total_cost) };
    }));
  }
  const STAFF_MATCH = [
    (a, b) => a.sid && a.sid === b.sid && ((a.name && a.name === b.name) || (a.emp && a.emp === b.emp)),
    (a, b) => a.emp && a.emp === b.emp && (a.name === b.name || !/-[IE]\d{2,}$/.test(a.emp)),   // 임시 ID(<프로젝트>-E01)는 지운 번호를 다시 받으므로 이름도 같아야
    (a, b) => a.name && a.name === b.name && a.vendor === b.vendor
  ];
  // B 줄마다 짝인 A 줄 번호 (같은 구분 — 내부 · 외주 — 안에서만)
  function matchStaffRows(A, B) {
    const usedA = new Set(), pair = new Map();
    STAFF_MATCH.forEach(test => {
      const pool = new Map();   // 구분별 남은 A
      A.forEach((a, i) => { if (!usedA.has(i)) { const k = a.list; if (!pool.has(k)) pool.set(k, []); pool.get(k).push(i); } });
      B.forEach((b, j) => {
        if (pair.has(j)) return;
        const list = pool.get(b.list) || [], at = list.findIndex(i => !usedA.has(i) && test(A[i], b));
        if (at >= 0) { const i = list[at]; usedA.add(i); pair.set(j, i); list.splice(at, 1); }
      });
    });
    return pair;
  }
  // 한 사람(줄)을 다른 버전에서 찾기 — 사람별 변경 이력용
  function findStaffRow(rows, ref) {
    for (const test of STAFF_MATCH) { const hit = rows.find(r => r.list === ref.list && test(r, ref)); if (hit) return hit; }
    return null;
  }
  const sideOf = x => (x ? { kind: x.kind, list: x.list, idx: x.idx, staff_id: x.sid, name: x.name, emp_id: x.emp, role: tx(x.r.role), area: tx(x.r.area),
    system: tx(x.r.system), dept: tx(x.r.dept), vendor: x.vendor, grade: x.grade, start: x.start, end: x.end, total_mm: pyRound(x.total_mm, 2),
    total_cost: pyRound(x.total_cost, 2), mm: x.mm, replaces: tx(x.r.replaces) } : null);
  function planEffects(a, b) {
    const eff = { mm: { mm: 0, cost: 0 }, period: { mm: 0, cost: 0 }, rate: { mm: 0, cost: 0 } };
    const months = [...new Set(Object.keys(a.mm).concat(Object.keys(b.mm), Object.keys(a.cost), Object.keys(b.cost)))];
    const inA = m => a.start && m >= a.start && m <= a.end, inB = m => b.start && m >= b.start && m <= b.end;
    months.forEach(m => {
      const mA = a.mm[m] || 0, mB = b.mm[m] || 0, cA = a.cost[m] || 0, cB = b.cost[m] || 0;
      if (mA > 0 && mB > 0) {
        const mmCost = (mB - mA) * cA / mA;
        eff.mm.mm += mB - mA; eff.mm.cost += mmCost; eff.rate.cost += cB - cA - mmCost;
      } else if (mB > 0) { const e = inA(m) ? eff.mm : eff.period; e.mm += mB; e.cost += cB - cA; }
      else if (mA > 0) { const e = inB(m) ? eff.mm : eff.period; e.mm -= mA; e.cost += cB - cA; }
      else eff.rate.cost += cB - cA;
    });
    // 반올림 차이는 단가 효과에 — 세 효과의 합 = 인건비 차이
    const dCost = pyRound(b.total_cost - a.total_cost, 2);
    eff.mm = { mm: pyRound(eff.mm.mm, 2), cost: pyRound(eff.mm.cost, 0) };
    eff.period = { mm: pyRound(eff.period.mm, 2), cost: pyRound(eff.period.cost, 0) };
    eff.rate = { mm: 0, cost: pyRound(dCost - eff.mm.cost - eff.period.cost, 2) };
    return eff;
  }
  function compareStaffPlans(calcA, calcB) {
    const A = staffPlanRows(calcA), B = staffPlanRows(calcB), pair = matchStaffRows(A, B);
    const matchedA = new Set(pair.values());
    const entries = [];
    const mk = (a, b) => ({ a, b, types: [], eff: {}, d_mm: pyRound((b ? b.total_mm : 0) - (a ? a.total_mm : 0), 2), d_cost: pyRound((b ? b.total_cost : 0) - (a ? a.total_cost : 0), 2) });
    B.forEach((b, j) => entries.push(mk(pair.has(j) ? A[pair.get(j)] : null, b)));
    A.forEach((a, i) => { if (!matchedA.has(i)) entries.push(mk(a, null)); });
    const live = x => !!x && x.total_mm > 0;
    const outs = entries.filter(e => live(e.a) && !live(e.b)), news = entries.filter(e => !live(e.a) && live(e.b));
    // 대체: B 줄의 「대체 대상」(A 의 인력ID)이 먼저, 없으면 역할 · 영역이 같고 착수가 철수자 종료 다음 달 ±1개월
    const usedOut = new Set(), merged = new Set(), reps = [];
    const link = (o, n, auto) => { usedOut.add(o); merged.add(o); merged.add(n); reps.push({ o, n, auto }); };
    news.forEach(n => {
      const want = tx(n.b.r.replaces);
      if (!want || want === "none") return;
      const o = outs.find(x => !usedOut.has(x) && x.a.sid === want);
      if (o) link(o, n, false);
    });
    news.forEach(n => {
      if (merged.has(n) || tx(n.b.r.replaces) === "none") return;
      const key = x => `${tx(x.r.role)}|${tx(x.r.area)}`, kb = key(n.b), sb = ymIdx(n.b.start);
      if (kb === "|" || sb === null) return;
      let best = null, bestGap = 2;
      outs.forEach(o => {
        if (usedOut.has(o) || key(o.a) !== kb) return;
        const ea = ymIdx(o.a.end), gap = ea === null ? 99 : Math.abs(sb - (ea + 1));
        if (gap < bestGap) { best = o; bestGap = gap; }
      });
      if (best) link(best, n, true);
    });
    const out = [];
    entries.forEach(e => {
      if (merged.has(e)) return;
      const { a, b } = e;
      if (live(a) && live(b)) {
        e.eff = planEffects(a, b);
        if (Math.abs(e.eff.mm.mm) >= 0.005 || Math.abs(e.eff.mm.cost) >= 1) e.types.push("mm");
        const sa = ymIdx(a.start), sb = ymIdx(b.start), ea = ymIdx(a.end), eb = ymIdx(b.end);
        e.start_shift = sb - sa; e.end_shift = eb - ea;
        if (e.start_shift || e.end_shift) e.types.push("period");
        else if (e.eff.period.cost || e.eff.period.mm) { e.eff.mm = { mm: pyRound(e.eff.mm.mm + e.eff.period.mm, 2), cost: pyRound(e.eff.mm.cost + e.eff.period.cost, 2) }; e.eff.period = { mm: 0, cost: 0 }; }
        if (Math.abs(e.eff.rate.cost) >= 1) e.types.push("rate");
      } else if (live(b)) { e.types.push("new"); e.eff = { new: { mm: e.d_mm, cost: e.d_cost } }; }
      else if (live(a)) { e.types.push("out"); e.eff = { out: { mm: e.d_mm, cost: e.d_cost } }; }
      else if (Math.abs(e.d_cost) >= 1) { e.types.push("rate"); e.eff = { rate: { mm: 0, cost: e.d_cost } }; }
      if (a && b && PLAN_ROLE_FIELDS.some(([f]) => tx(a.r[f]) !== tx(b.r[f]))) e.types.push("role");
      out.push(e);
    });
    reps.forEach(({ o, n, auto }) => {
      const d_mm = pyRound(o.d_mm + n.d_mm, 2), d_cost = pyRound(o.d_cost + n.d_cost, 2);
      out.push({ a: o.a, b: n.b, types: ["replace"], auto, cross: o.a.kind !== n.b.kind, d_mm, d_cost, eff: { replace: { mm: d_mm, cost: d_cost } },
        start_shift: ymIdx(n.b.start) - ymIdx(o.a.start), end_shift: ymIdx(n.b.end) - ymIdx(o.a.end) });
    });
    const entriesOut = out.map(e => ({
      key: (e.b || e.a).sid || `${(e.b || e.a).list}:${(e.b || e.a).idx}`,
      a: sideOf(e.a), b: sideOf(e.b), types: e.types, auto: !!e.auto, cross: !!e.cross,
      start_shift: e.start_shift || 0, end_shift: e.end_shift || 0, d_mm: e.d_mm, d_cost: e.d_cost,
      eff: e.eff, role_changes: e.a && e.b ? PLAN_ROLE_FIELDS.filter(([f]) => tx(e.a.r[f]) !== tx(e.b.r[f])).map(([f, l]) => ({ field: f, label: l, a: tx(e.a.r[f]), b: tx(e.b.r[f]) })) : []
    }));
    const summary = PLAN_TYPES.map(ty => {
      const list = entriesOut.filter(e => e.types.includes(ty.id));
      const sum = k => pyRound(entriesOut.reduce((s, e) => s + num(((e.eff || {})[ty.id] || {})[k]), 0), 2);
      return { id: ty.id, label: ty.label, count: list.length, mm: ty.id === "role" ? null : sum("mm"), cost: ty.id === "role" ? null : sum("cost") };
    });
    const changed = entriesOut.filter(e => e.types.length);
    const sumAll = (rows, k) => pyRound(rows.reduce((s, x) => s + num(x[k]), 0), 2);
    const total = { count: changed.length, unchanged: entriesOut.length - changed.length,
      mm: pyRound(sumAll(B, "total_mm") - sumAll(A, "total_mm"), 2), cost: pyRound(sumAll(B, "total_cost") - sumAll(A, "total_cost"), 2) };
    const monthsAll = [...new Set(((calcA && calcA.months) || []).concat((calcB && calcB.months) || []))].sort();
    const monthly = side => Object.fromEntries(monthsAll.map(m => [m, pyRound(side.reduce((s, x) => s + (x.mm[m] || 0), 0), 2)]));
    const sa = (calcA && calcA.summary) || {}, sb = (calcB && calcB.summary) || {};
    return {
      entries: entriesOut, summary, total, months: monthsAll, monthly: { a: monthly(A), b: monthly(B) },
      head: { revenue_a: num(sa.revenue), revenue_b: num(sb.revenue), margin_a: num(sa.margin_rate), margin_b: num(sb.margin_rate),
        same_revenue: Math.abs(num(sb.revenue) - num(sa.revenue)) < 1 }
    };
  }

  // ---------- 이익률 저하 요인 자동 진단 (원가 · 할인 · 내부비율 · 단가인상) ----------
  function phaseMatrix(project, calc) {
    const d = calc.details, s = calc.summary;
    const compFull = ["internal_labor", "external_labor", "material", "expense", "custom_cost"].map(k => {
      const hit = (s.composition || []).find(g => g.key === k);
      if (hit) return hit;
      const labels = { internal_labor: "내부 인건비", external_labor: "외주 인건비", material: "재료비", expense: "경비", custom_cost: "기타경비" };
      return { key: k, label: labels[k], amount: 0, share: 0, items: [] };
    });
    const split = phaseSplit(project.phases, project);
    const phaseData = (calc.phases || []).map((x, i) => {
      const phMonths = split.months[i] || [], part = split.part(i);
      const sumM = fn => pyRound(phMonths.reduce((a, m) => a + part(m, fn(m)), 0), 2);
      const rowAmt = (r, m) => (r.phase_monthly ? num((r.phase_monthly[i] || {})[m]) : part(m, num((r.calc_monthly || {})[m])));   // 회차별 금액 경비는 제 몫
      const sumRows = rows => pyRound(phMonths.reduce((a, m) => a + (rows || []).reduce((t, r) => t + rowAmt(r, m), 0), 0), 2);
      const sumItemMap = (rows, nameFn) => {
        const map = {};
        (rows || []).forEach(r => {
          const n = nameFn(r);
          const v = sumRows([r]);
          map[n] = pyRound((map[n] || 0) + v, 2);
        });
        return map;
      };
      const pOt = sumM(m => (d.ot_monthly || {})[m] || 0);
      const pMat = sumM(m => (d.material_monthly || {})[m] || 0);
      const pGenOvh = pyRound(sumRows(d.general_expenses) + sumM(m => num((d.internal_overhead_monthly || {})[m]) + num((d.external_overhead_monthly || {})[m])), 2);
      const pCust = sumRows(d.custom_costs);
      const pMm = pyRound(phMonths.reduce((a, m) => a
        + (d.internal_labor || []).reduce((t, r) => t + part(m, (r.calc[m] || {}).mm, 2), 0)
        + (d.external_labor || []).reduce((t, r) => t + part(m, (r.calc[m] || {}).mm, 2), 0), 0), 2);
      return {
        total_mm: pMm,
        comp: {
          internal_labor: { amount: x.internal_labor, items: num((s.breakdown || {}).ot_cost) ? { "OT비용": pOt } : {} },
          external_labor: { amount: x.external_labor, items: {} },
          material: { amount: pMat, items: sumItemMap(d.materials, r => String(r.category || r.content || "").trim() || "(구분 없음)") },
          expense: { amount: pGenOvh, items: sumItemMap((d.general_expenses || []).concat((d.mm_overheads || []).map(o => ({ name: o.account, calc_monthly: o.calc_monthly }))), r => String(r.name || "").trim() || "(이름 없음)") },
          custom_cost: { amount: pCust, items: sumItemMap(d.custom_costs, r => String(r.name || "").trim() || "(이름 없음)") }
        }
      };
    });
    return { composition: compFull, phases: phaseData, total_mm: num((s.internal_ratio || {}).total_mm) };
  }


  // ---------------- 2단계 행×열 OLAP 엔진 & 조합 검증 ----------------
  const OLAP_DIMS = [
    { id: "kind",     label: "구분 (내/외부)", kind: "person" },
    { id: "dept",     label: "부서",           kind: "person" },
    { id: "area",     label: "영역",           kind: "person" },
    { id: "system",   label: "시스템",         kind: "person" },
    { id: "site",     label: "근무지",         kind: "person" },
    { id: "grade",    label: "직급 · 기술등급", kind: "person" },
    { id: "proposal", label: "제안 직무 · 등급", kind: "person" },
    { id: "role",     label: "역할",           kind: "person" },
    { id: "vendor",   label: "업체 (내부/외주)", kind: "person" },
    { id: "name",     label: "성명",           kind: "leaf_person" },
    { id: "phase",    label: "회차별",         kind: "time", rank: 1 },
    { id: "q",        label: "분기별",         kind: "time", rank: 2 },
    { id: "month",    label: "월별",           kind: "time", rank: 3 }
  ];

  function validateOlapAxes(r1, r2, c1, c2) {
    const active = [r1, r2, c1, c2].filter(v => v && v !== "none");
    if (new Set(active).size !== active.length) {
      return { ok: false, code: "duplicate", title: "동일한 기준이 중복 선택되었습니다", desc: "행과 열 기준에 같은 항목이 2번 이상 들어가면 교차 분석이 성립하지 않습니다.", fixLabel: "중복 축 해제" };
    }
    const byId = Object.fromEntries(OLAP_DIMS.map(d => [d.id, d]));
    const rowDims = [r1, r2].filter(v => v && v !== "none").map(v => byId[v]).filter(Boolean);
    const colDims = [c1, c2].filter(v => v && v !== "none").map(v => byId[v]).filter(Boolean);
    if (r2 && r2 !== "none" && byId[r1] && byId[r2] && byId[r1].kind === "time" && byId[r2].kind === "time" && byId[r1].rank > byId[r2].rank) {
      return { ok: false, code: "swap_row", title: `행 기준 시간 계층 역전 (${byId[r1].label} → ${byId[r2].label})`, desc: "하위 기간 아래에 상위 기간을 두면 1:1로만 분할되어 분석 의미가 없습니다. 상위 기간을 1단계로 두세요.", fixLabel: "행 1↔2 순서 뒤집기" };
    }
    if (c2 && c2 !== "none" && byId[c1] && byId[c2] && byId[c1].kind === "time" && byId[c2].kind === "time" && byId[c1].rank > byId[c2].rank) {
      return { ok: false, code: "swap_col", title: `열 기준 시간 계층 역전 (${byId[c1].label} → ${byId[c2].label})`, desc: "하위 기간 아래에 상위 기간을 두는 것은 불합리한 계층입니다. 상위 기간을 열 1에 배치하세요.", fixLabel: "열 1↔2 순서 뒤집기" };
    }
    if (rowDims.some(d => d.kind === "time") && colDims.some(d => d.kind === "time")) {
      return { ok: false, code: "both_time", title: "기간 기준이 행과 열 양쪽에 동시에 배치되었습니다", desc: "월별·분기별·회차별을 행과 열에 동시에 두면 대각선 칸만 채워집니다. 기간은 한쪽 축으로 모아주세요.", fixLabel: "행을 구분×영역으로 정리" };
    }
    if (r1 === "name" && r2 && r2 !== "none" && byId[r2] && byId[r2].kind === "person") {
      return { ok: false, code: "swap_row", title: `개별 인원(성명) 하위에 '${byId[r2].label}'을 둘 수 없습니다`, desc: "1인은 1개 속성만 가지므로 성명 아래로 세분화해도 의미가 없습니다. 속성을 1단계로 올려주세요.", fixLabel: "행 1↔2 순서 뒤집기" };
    }
    if (c1 === "name" && c2 && c2 !== "none" && byId[c2] && byId[c2].kind === "person") {
      return { ok: false, code: "swap_col", title: `열 기준 성명 하위에 '${byId[c2].label}'을 둘 수 없습니다`, desc: "개별 인원 아래에 1:1 속성을 두는 것은 무의미합니다. 순서를 뒤집어 주세요.", fixLabel: "열 1↔2 순서 뒤집기" };
    }
    return { ok: true };
  }

  function olapPivot(project, calc, opt = {}) {
    const r1 = opt.r1 || "area", r2 = opt.r2 || "none", c1 = opt.c1 || "month", c2 = opt.c2 || "none";
    const metric = opt.metric || "mm", scope = opt.scope || "all";
    const check = validateOlapAxes(r1, r2, c1, c2);
    if (!check.ok) return { valid: false, error: check };

    const months = calc.months || [];
    const phases = calc.phases || [];
    const phaseOf = m => {
      const hit = phases.find(ph => ph.start_ym && ph.end_ym && m >= ph.start_ym && m <= ph.end_ym);
      return hit ? `${hit.phase_no}회차` : "미배정";
    };
    const bounds = phaseSplit(project.phases, project).bounds;   // 경계 달은 두 회차로 나눠 담음
    const quarterOf = m => {
      const [yy, mm] = String(m || "").split("-");
      if (!yy || !mm) return "-";
      return `${yy.slice(2)} Q${Math.ceil(Number(mm) / 3)}`;
    };
    const monthDisp = m => String(m || "").slice(2).replace("-", ".");

    const recs = [];
    const pushRows = (arr, kindCode, kindLabel) => {
      (arr || []).forEach((r, idx) => {
        const pid = `${kindCode}:${idx}:${r.name || ""}`;
        const prop = [r.prop_role || r.proposal_role, r.prop_level || r.proposal_level].filter(Boolean).join(" · ") || "(미지정)";
        months.forEach(m => {
          const cell = (r.calc || {})[m] || { mm: 0, cost: 0 };
          if (!num(cell.mm) && !num(cell.cost)) return;
          const b = bounds[m];
          const cuts = b ? [[b.i, pyRound(num(cell.mm) * b.s, 2), pyRound(num(cell.cost) * b.s, 0)], [b.last ? -1 : b.i + 1]] : [[null, num(cell.mm), num(cell.cost)]];
          if (b) cuts[1].push(pyRound(num(cell.mm) - cuts[0][1], 2), pyRound(num(cell.cost) - cuts[0][2], 0));
          cuts.forEach(([pi, cMm, cCost]) => recs.push({
            pid,
            kind: kindLabel,
            dept: String(r.dept || "").trim() || "(미지정)",
            area: String(r.area || "").trim() || "(미지정)",
            system: String(r.system || "").trim() || "(미지정)",
            site: String(r.site || "").trim() || "(미지정)",
            grade: String(r.grade || "").trim() || "(미지정)",
            proposal: prop,
            role: String(r.role || "").trim() || "(미지정)",
            vendor: kindCode === "internal" ? "내부" : (String(r.vendor || "").trim() || "외주(미지정)"),
            name: String(r.name || "").trim() || `${kindLabel} #${idx + 1}`,
            phase: pi === null ? phaseOf(m) : pi < 0 ? "미배정" : `${pi + 1}회차`,
            q: quarterOf(m),
            month: monthDisp(m),
            _ym: m,
            mm: cMm,
            cost: cCost
          }));
        });
      });
    };
    if (scope !== "external") pushRows(calc.details.internal_labor, "internal", "내부");
    if (scope !== "internal") pushRows(calc.details.external_labor, "external", "외주");

    const uniq = arr => [...new Set(arr)];
    const agg = list => {
      if (!list.length) return 0;
      if (metric === "mm") return pyRound(list.reduce((s, x) => s + x.mm, 0), 2);
      if (metric === "cost") return pyRound(list.reduce((s, x) => s + x.cost, 0), 2);
      return new Set(list.map(x => x.pid)).size;
    };

    // 순서: 기간은 시간 순, 영역 · 직급 · 업체 · 부서 · 시스템은 기준정보 목록 순 (없는 값은 뒤)
    const st = project.settings || {};
    const LIST_OF = {
      area: st.areas, dept: st.departments, system: st.systems, site: st.work_sites,
      grade: gradeNames(st).concat(st.external_grades || []), vendor: ["내부"].concat(vendorNames(st))
    };
    const firstYm = {};
    recs.forEach(x => OLAP_DIMS.forEach(d => { const k = `${d.id}|${x[d.id]}`; if (!(k in firstYm) || x._ym < firstYm[k]) firstYm[k] = x._ym; }));
    const ordered = (dim, keys) => {
      const isTime = (OLAP_DIMS.find(d => d.id === dim) || {}).kind === "time";
      const rank = LIST_OF[dim] ? rankOf(LIST_OF[dim]) : null;
      if (!isTime && !rank) return keys;
      return keys.map((k, i) => [k, i]).sort((a, b) => isTime
        ? String(firstYm[`${dim}|${a[0]}`]).localeCompare(String(firstYm[`${dim}|${b[0]}`])) || a[1] - b[1]
        : rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
    };
    const uniqBy = (dim, list) => ordered(dim, uniq(list.map(x => x[dim])));

    const col1Keys = uniqBy(c1, recs);
    const colSpecs = [], colGroups = [];
    if (c2 === "none") {
      col1Keys.forEach(k1 => { colSpecs.push({ k1, k2: null, key: k1 }); colGroups.push({ k1, span: 1 }); });
    } else {
      col1Keys.forEach(k1 => {
        const k2s = uniqBy(c2, recs.filter(x => x[c1] === k1));
        k2s.forEach(k2 => colSpecs.push({ k1, k2, key: `${k1}||${k2}` }));
        colGroups.push({ k1, span: k2s.length });
      });
    }

    const row1Keys = uniqBy(r1, recs);
    const grandTotal = agg(recs);
    const grandCells = colSpecs.map(cs => agg(recs.filter(x => x[c1] === cs.k1 && (!cs.k2 || x[c2] === cs.k2))));

    const rowTree = row1Keys.map(k1 => {
      const sub = recs.filter(x => x[r1] === k1);
      const total = agg(sub);
      const cells = colSpecs.map(cs => agg(sub.filter(x => x[c1] === cs.k1 && (!cs.k2 || x[c2] === cs.k2))));
      const children = r2 === "none" ? [] : uniqBy(r2, sub).map(k2 => {
        const ch = sub.filter(x => x[r2] === k2);
        const ct = agg(ch);
        return {
          k1, k2, total: ct, share: grandTotal > 0 ? pyRound((ct / grandTotal) * 100, 1) : 0,
          cells: colSpecs.map(cs => agg(ch.filter(x => x[c1] === cs.k1 && (!cs.k2 || x[c2] === cs.k2))))
        };
      });
      return { k1, total, share: grandTotal > 0 ? pyRound((total / grandTotal) * 100, 1) : 0, cells, children };
    });

    return {
      valid: true, r1, r2, c1, c2, metric, scope,
      colGroups, colSpecs, rowTree, grandCells, grandTotal,
      totalPeople: new Set(recs.map(x => x.pid)).size
    };
  }

  // ---------------- 스마트 시뮬레이션: 등급별 마진 구조 + 규칙 기반 추천 엔진 ----------------
  PC.Calc = Object.assign(PC.Calc || {}, {
    OLAP_DIMS, validateOlapAxes, olapPivot, phaseMatrix, fxRateBetween, fxSummary,
    byEmp, rateChange, siteRateFactor, siteDiscountRate, proposalRate, estimateFromPlan, DEPT_BASIS, DEPT_REV_BASIS,
    deptSummary, phaseDeptSummary, phaseSplit, phaseTailOpen, phaseCheck, defaultEndShare, phaseAmountsOf, carryDistInput, orderRows, rankOf, compareVersions,
    PLAN_TYPES, compareStaffPlans, staffPlanRows, findStaffRow,
    calculateProjectCost, calculateEstimate, resolveInternalRate, rateSteps,
    rateStepIssue, distributeMonthly, staffStats
  });
  if (typeof module !== "undefined" && module.exports) {
    require("./calc-sim.js");
    module.exports = PC.Calc;
  }
})(typeof window !== "undefined" ? window : globalThis);
