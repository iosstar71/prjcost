// =============================================================================
// 시뮬레이션 · 마진 진단 엔진 (calc.js 에서 분리)
//  calc.js 가 먼저 로드되어 PC.Calc 코어 함수가 준비된 뒤 실행됨
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || require("./util.js");
  const { num, isBlank, pyRound, clone } = PC;
  const Calc = PC.Calc || (typeof require === "function" ? require("./calc.js") : {});
  const { calculateProjectCost, calculateEstimate, proposalRate, rateChange } = Calc;

  function diagnoseMarginDrags(project, calc) {
    const s = calc.summary, d = calc.details, est = calc.estimate || {};
    const rev = num(s.revenue), cost = num(s.total_cost), hurdle = num(s.hurdle_rate);
    const maxAllowedCost = rev > 0 ? pyRound(rev * (1 - hurdle / 100), 2) : 0;
    const requiredCostCut = !s.hurdle_met && rev > 0 ? pyRound(Math.max(0, cost - maxAllowedCost), 2) : 0;
    const requiredRevAdd = !s.hurdle_met && hurdle < 100 ? pyRound(Math.max(0, cost / (1 - hurdle / 100) - rev), 2) : 0;
    const items = [];
    const ppOf = wonAmt => (rev > 0 ? pyRound((wonAmt / rev) * 100, 2) : 0);

    // 1) 내부인력 최소 비율 미달
    const ir = s.internal_ratio || {};
    if (ir.target > 0 && !ir.met) {
      items.push({
        id: "internal_ratio", severity: "high", category: "내부비율 제약",
        title: `내부인력 비율 미달 (${ir.actual.toFixed(1)}% / 목표 ${ir.target}%)`,
        detail: ir.basis === "mm" ? `공수 기준 ${Math.abs(ir.gap).toFixed(1)}%p 부족 — 외주→내부 약 ${ir.convert_mm} MM 전환 필요` : `인건비 기준 ${Math.abs(ir.gap).toFixed(1)}%p 부족`,
        impact_won: 0, margin_effect_pp: 0, tab: "internal", sub: ""
      });
    }

    // 2) 견적 과다 할인
    if (num(est.discount) > 0 && num(est.discountable_subtotal) > 0) {
      const eff = num(est.effective_discount_rate);
      if (eff >= 5 || num(est.discount) >= requiredCostCut) {
        const parts = [];
        if (num(est.discount_rate) > 0) parts.push(`PR단계 ${est.discount_rate}%`);
        if (num(est.discount2_rate) > 0) parts.push(`구매 ${est.discount2_rate}%`);
        items.push({
          id: "estimate_discount", severity: eff >= 15 ? "high" : eff >= 8 ? "mid" : "low", category: "견적 할인",
          title: `견적 할인 누적 ${eff.toFixed(1)}% (${parts.join(" → ")})`,
          detail: `할인액 ${Math.round(est.discount).toLocaleString("ko-KR")}원 — 할인 1%p 축소 시 이익 약 ${Math.round(est.discountable_subtotal * 0.01).toLocaleString("ko-KR")}원 개선`,
          impact_won: num(est.discount), margin_effect_pp: ppOf(est.discount), tab: "estimate", sub: ""
        });
      }
    }

    // 3) 외주 인력 고단가 / 고비중
    const avgIntRate = ir.internal_mm > 0 ? (s.breakdown.internal_labor - (s.breakdown.ot_cost || 0)) / ir.internal_mm : 0;
    d.external_labor.forEach((r, idx) => {
      if (!(r.total_cost > 0)) return;
      const share = cost > 0 ? pyRound((r.total_cost / cost) * 100, 1) : 0;
      const avgRate = r.total_mm > 0 ? r.total_cost / r.total_mm : r.applied_rate;
      const pricey = avgIntRate > 0 && avgRate > avgIntRate * 1.1;
      if (share >= 10 || pricey) {
        items.push({
          id: `ext_${idx}`, severity: share >= 20 ? "high" : "mid", category: "외주 인력",
          title: `${r.name || "외주인력"} (${r.vendor || "-"} ${r.grade || ""}) — 원가 비중 ${share}%`,
          detail: `${r.total_mm} MM · 월 ${Math.round(avgRate).toLocaleString("ko-KR")}원${pricey ? " (내부 평균단가 초과)" : ""} — 개별 매입단가 협상 또는 공수 조정 검토`,
          impact_won: r.total_cost, margin_effect_pp: ppOf(r.total_cost), tab: "external", sub: ""
        });
      }
    });

    // 4) 내부 인력 고비중
    d.internal_labor.forEach((r, idx) => {
      if (!(r.total_cost > 0)) return;
      const share = cost > 0 ? pyRound((r.total_cost / cost) * 100, 1) : 0;
      if (share >= 15) {
        items.push({
          id: `int_${idx}`, severity: share >= 25 ? "high" : "mid", category: "내부 인력",
          title: `${r.name || "내부인력"} (${r.grade || "-"}) — 원가 비중 ${share}%`,
          detail: `${r.total_mm} MM · 합계 ${Math.round(r.total_cost).toLocaleString("ko-KR")}원 — 투입 공수 · 등급 믹스 최적화 검토`,
          impact_won: r.total_cost, margin_effect_pp: ppOf(r.total_cost), tab: "internal", sub: ""
        });
      }
    });

    // 5) 고비중 경비 · 재료비
    d.general_expenses.concat(d.custom_costs).forEach((e, idx) => {
      if (!(e.total_cost > 0)) return;
      const share = cost > 0 ? pyRound((e.total_cost / cost) * 100, 1) : 0;
      if (share >= 5) {
        items.push({
          id: `exp_${idx}`, severity: share >= 12 ? "high" : "low", category: "경비",
          title: `${e.name || "경비"} — 원가 비중 ${share}%`,
          detail: `합계 ${Math.round(e.total_cost).toLocaleString("ko-KR")}원 — 집행 규모 또는 비율 조정 검토`,
          impact_won: e.total_cost, margin_effect_pp: ppOf(e.total_cost), tab: "expense", sub: ""
        });
      }
    });
    (d.materials || []).forEach((m, idx) => {
      if (!(m.total_cost > 0)) return;
      const share = cost > 0 ? pyRound((m.total_cost / cost) * 100, 1) : 0;
      if (share >= 5) {
        items.push({
          id: `mat_${idx}`, severity: share >= 12 ? "high" : "low", category: "재료비",
          title: `${m.category || m.content || "재료비"} — 원가 비중 ${share}%`,
          detail: `합계 ${Math.round(m.total_cost).toLocaleString("ko-KR")}원`,
          impact_won: m.total_cost, margin_effect_pp: ppOf(m.total_cost), tab: "expense", sub: ""
        });
      }
    });

    // 6) 단가 변경(인상) 구간 영향
    let stepExtra = 0;
    d.internal_labor.concat(d.external_labor).forEach(r => {
      const rc = rateChange(r, calc.months);
      if (!rc.steps.length) return;
      calc.months.forEach(m => {
        const diff = num(r.calc[m].rate) - rc.first;
        if (diff > 0 && num(r.calc[m].mm) > 0) stepExtra = pyRound(stepExtra + diff * num(r.calc[m].mm), 2);
      });
    });
    if (stepExtra > 0 && rev > 0 && (stepExtra / rev) * 100 >= 0.3) {
      items.push({
        id: "rate_steps", severity: "low", category: "단가 인상",
        title: `기간 중 단가변경(1·2차) 추가 원가`,
        detail: `최초 단가 대비 ${Math.round(stepExtra).toLocaleString("ko-KR")}원 증가 (이익률 −${ppOf(stepExtra).toFixed(2)}%p)`,
        impact_won: stepExtra, margin_effect_pp: ppOf(stepExtra), tab: "settings", sub: "rates"
      });
    }

    const sevRank = { high: 0, mid: 1, low: 2 };
    items.sort((a, b) => (sevRank[a.severity] - sevRank[b.severity]) || (b.impact_won - a.impact_won));
    return { hurdle_met: s.hurdle_met, hurdle_gap: s.hurdle_gap, required_cost_cut: requiredCostCut, required_rev_add: requiredRevAdd, items };
  }

  // ---------- What-If 시뮬레이션 · 공식 예산 확정 ----------
  //  sim: {
  //    revenue_delta_pct, revenue_delta_won,
  //    use_estimate_discounts, est_stage("initial"|"pr"|"purchase"), est_discount1, est_discount2,
  //    internal_mm_pct, internal_rate_pct (legacy), external_mm_pct, external_rate_pct,
  //    expense_pct, expense_delta_won, expense_overrides: { "general_expenses:0": target_won },
  //    vendor_grade_deltas: { "업체|등급": { delta_won, freeze_steps } },
  //    staff_overrides: {
  //      "internal_labor:0": { target_mm, mm_delta, mm_scale, rate(legacy) },
  //      "external_labor:0": { rate, fixed_rate, target_mm, mm_delta, mm_scale }
  //    }
  //  }
  function scaleMonthlyMm(row, months, targetMm, mode) {
    const mMode = mode === "head" || mode === "ratio" ? mode : "tail";
    const curTotal = pyRound(months.reduce((a, m) => a + num((row.mm || {})[m]), 0), 2);
    const tgt = Math.max(0, pyRound(targetMm, 2));
    const nextMm = {};
    if (tgt <= 0) {
      row.mm = {};
      row.target_mm = 0;
      return;
    }
    if (curTotal > 0 && mMode === "ratio") {
      const ratio = tgt / curTotal;
      let acc = 0, lastM = "";
      months.forEach(m => {
        const v = num((row.mm || {})[m]);
        if (v > 0) {
          const nv = pyRound(v * ratio, 2);
          nextMm[m] = nv;
          acc = pyRound(acc + nv, 2);
          lastM = m;
        }
      });
      if (lastM && acc !== tgt) nextMm[lastM] = Math.max(0, pyRound(nextMm[lastM] + (tgt - acc), 2));
    } else if (curTotal > 0 && (mMode === "tail" || mMode === "head")) {
      months.forEach(m => {
        const v = num((row.mm || {})[m]);
        if (v > 0) nextMm[m] = v;
      });
      if (tgt < curTotal) {
        let cut = pyRound(curTotal - tgt, 2);
        const order = mMode === "tail" ? [...months].reverse() : [...months];
        for (const m of order) {
          if (cut <= 0) break;
          const v = num(nextMm[m]);
          if (v <= 0) continue;
          const take = Math.min(v, cut);
          const rem = pyRound(v - take, 2);
          if (rem > 0) nextMm[m] = rem;
          else delete nextMm[m];
          cut = pyRound(cut - take, 2);
        }
      } else if (tgt > curTotal) {
        let add = pyRound(tgt - curTotal, 2);
        const activeIdxs = months.map((m, idx) => num(nextMm[m]) > 0 ? idx : -1).filter(idx => idx >= 0);
        const firstIdx = activeIdxs.length ? activeIdxs[0] : 0;
        const lastIdx = activeIdxs.length ? activeIdxs[activeIdxs.length - 1] : months.length - 1;
        // 1단계: 진행 방향의 빈 달/미만 달부터 최대 1.0 MM씩 채움
        const cand = mMode === "tail"
          ? [...months.slice(lastIdx), ...months.slice(0, lastIdx).reverse()]
          : [...months.slice(0, firstIdx + 1).reverse(), ...months.slice(firstIdx + 1)];
        for (const m of cand) {
          if (add <= 0) break;
          const v = num(nextMm[m]);
          const room = pyRound(Math.max(0, 1 - v), 2);
          if (room <= 0) continue;
          const give = Math.min(room, add);
          nextMm[m] = pyRound(v + give, 2);
          add = pyRound(add - give, 2);
        }
        // 2단계: 전 기간이 이미 1.0 이상으로 가득 찼으면 남은 증분을 마지막/첫 달에 보정
        if (add > 0 && months.length) {
          const edgeM = mMode === "tail" ? months[months.length - 1] : months[0];
          nextMm[edgeM] = pyRound(num(nextMm[edgeM]) + add, 2);
        }
      }
    } else if (months.length) {
      const per = pyRound(tgt / months.length, 2);
      let acc = 0;
      months.forEach((m, idx) => {
        const v = idx === months.length - 1 ? Math.max(0, pyRound(tgt - acc, 2)) : per;
        if (v > 0) nextMm[m] = v;
        acc = pyRound(acc + v, 2);
      });
    }
    row.mm = nextMm;
    row.target_mm = pyRound(months.reduce((a, m) => a + num(nextMm[m]), 0), 2);
  }

  function simulateProject(project, sim, fallbackSettings) {
    const s = sim || {};
    const baseCalc = calculateProjectCost(project, fallbackSettings);
    const p = PC.clone(project);
    const months = baseCalc.months;
    const overrides = s.staff_overrides || {};
    const vgDeltas = s.vendor_grade_deltas || {};

    const scaleRateSnap = (snap, scale) => {
      if (!snap || typeof snap !== "object") return;
      snap.base = pyRound(Math.max(0, num(snap.base) * scale), 2);
      if (!isBlank(snap.chg1_rate)) snap.chg1_rate = pyRound(Math.max(0, num(snap.chg1_rate) * scale), 2);
      if (!isBlank(snap.chg2_rate)) snap.chg2_rate = pyRound(Math.max(0, num(snap.chg2_rate) * scale), 2);
    };
    const buildSnapFromMaster = (kind, r) => {
      if (kind === "int") {
        const ig = ((p.settings && p.settings.internal_grades) || []).find(g => String(g.grade || "").trim() === String(r.grade || "").trim());
        if (ig) return { base: !isBlank(r.base_rate) ? num(r.base_rate) : num(ig.rate), chg1_ym: ig.chg1_ym || "", chg1_rate: ig.chg1_rate !== undefined ? ig.chg1_rate : "", chg2_ym: ig.chg2_ym || "", chg2_rate: ig.chg2_rate !== undefined ? ig.chg2_rate : "" };
        return !isBlank(r.base_rate) ? { base: num(r.base_rate), chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" } : null;
      }
      const vr = ((p.settings && p.settings.vendor_rates) || []).find(v => String(v.vendor || "").trim() === String(r.vendor || "").trim() && String(v.grade || "").trim() === String(r.grade || "").trim());
      if (!isBlank(r.custom_rate)) return { base: num(r.custom_rate), chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
      if (vr) return { base: num(vr.rate), chg1_ym: vr.chg1_ym || "", chg1_rate: vr.chg1_rate !== undefined ? vr.chg1_rate : "", chg2_ym: vr.chg2_ym || "", chg2_rate: vr.chg2_rate !== undefined ? vr.chg2_rate : "" };
      return null;
    };

    // 0) 외주 업체·등급별 일괄 단가 협상 (기준단가 + 1차·2차 단가변경 평행 이동 / 인상 동결 지원 + rate_snapshot 동기화)
    if (Object.keys(vgDeltas).length && p.settings && Array.isArray(p.settings.vendor_rates)) {
      p.settings.vendor_rates.forEach(vr => {
        const key = `${String(vr.vendor || "").trim()}|${String(vr.grade || "").trim()}`;
        const d = vgDeltas[key];
        if (!d) return;
        const delta = num(d.delta_won);
        if (delta !== 0) {
          vr.rate = pyRound(Math.max(0, num(vr.rate) + delta), 2);
          if (!isBlank(vr.chg1_rate)) vr.chg1_rate = pyRound(Math.max(0, num(vr.chg1_rate) + delta), 2);
          if (!isBlank(vr.chg2_rate)) vr.chg2_rate = pyRound(Math.max(0, num(vr.chg2_rate) + delta), 2);
        }
        if (d.freeze_steps) {
          vr.chg1_ym = ""; vr.chg1_rate = "";
          vr.chg2_ym = ""; vr.chg2_rate = "";
        }
      });
      (p.external_labor || []).forEach(r => {
        if (!r || !r.rate_snapshot || r.rate_overridden || !isBlank(r.custom_rate)) return;
        const key = `${String(r.vendor || "").trim()}|${String(r.grade || "").trim()}`;
        const d = vgDeltas[key];
        if (!d) return;
        const delta = num(d.delta_won);
        if (delta !== 0) {
          r.rate_snapshot.base = pyRound(Math.max(0, num(r.rate_snapshot.base) + delta), 2);
          if (!isBlank(r.rate_snapshot.chg1_rate)) r.rate_snapshot.chg1_rate = pyRound(Math.max(0, num(r.rate_snapshot.chg1_rate) + delta), 2);
          if (!isBlank(r.rate_snapshot.chg2_rate)) r.rate_snapshot.chg2_rate = pyRound(Math.max(0, num(r.rate_snapshot.chg2_rate) + delta), 2);
        }
        if (d.freeze_steps) {
          r.rate_snapshot.chg1_ym = ""; r.rate_snapshot.chg1_rate = "";
          r.rate_snapshot.chg2_ym = ""; r.rate_snapshot.chg2_rate = "";
        }
      });
    }

    // 1) 내부 인력 조정 (사내 기준단가 고정 — 공수 MM 조정 및 월별 직접 수정 지원)
    const intMmScale = 1 + num(s.internal_mm_pct) / 100;
    const intRateScale = 1 + num(s.internal_rate_pct) / 100;
    const applyDirectMonthlyMm = (row, monthlyMm) => {
      const nextMm = {};
      months.forEach(m => {
        const v = Math.max(0, pyRound(num(monthlyMm[m]), 2));
        if (v > 0) nextMm[m] = v;
      });
      row.mm = nextMm;
      row.target_mm = pyRound(months.reduce((a, m) => a + num(nextMm[m]), 0), 2);
    };
    (p.internal_labor || []).forEach((r, i) => {
      const ov = overrides[`internal_labor:${i}`] || {};
      const det = baseCalc.details.internal_labor[i];
      const baseR = !isBlank(r.base_rate) ? num(r.base_rate) : (det && months[0] ? num(det.calc[months[0]].rate) : 0);
      if (!isBlank(ov.rate)) {
        r.base_rate = pyRound(Math.max(0, num(ov.rate)), 2);
        delete r.rate_snapshot;
      } else if (num(s.internal_rate_pct) !== 0 && baseR > 0) {
        if (!r.rate_snapshot) r.rate_snapshot = buildSnapFromMaster("int", r);
        if (r.rate_snapshot) scaleRateSnap(r.rate_snapshot, intRateScale);
        else r.base_rate = pyRound(Math.max(0, baseR * intRateScale), 2);
      }
      const curMm = det ? num(det.total_mm) : months.reduce((a, m) => a + num((r.mm || {})[m]), 0);
      const mmMode = ov.mm_mode || s.mm_mode || "tail";
      if (ov.monthly_mm && typeof ov.monthly_mm === "object" && Object.keys(ov.monthly_mm).length) {
        applyDirectMonthlyMm(r, ov.monthly_mm);
      } else if (!isBlank(ov.target_mm)) scaleMonthlyMm(r, months, num(ov.target_mm), mmMode);
      else if (!isBlank(ov.mm_delta) && num(ov.mm_delta) !== 0) scaleMonthlyMm(r, months, curMm + num(ov.mm_delta), mmMode);
      else {
        const scale = !isBlank(ov.mm_scale) ? Math.max(0, num(ov.mm_scale) / 100) : Math.max(0, intMmScale);
        if (scale !== 1) scaleMonthlyMm(r, months, curMm * scale, mmMode);
      }
    });

    // 2) 외주 인력 조정 (업체·등급 협상 + 개별 단가/월별 단가/공수·월별 공수 조정 — 개별·월별 지정값 그대로 유지)
    const extMmScale = 1 + num(s.external_mm_pct) / 100;
    const extRateScale = 1 + num(s.external_rate_pct) / 100;
    (p.external_labor || []).forEach((r, i) => {
      const ov = overrides[`external_labor:${i}`] || {};
      const det = baseCalc.details.external_labor[i];
      const curRate = det ? num(det.applied_rate) : num(r.custom_rate);
      let rateOrAmtOverridden = false;
      if (!isBlank(ov.rate)) {
        r.custom_rate = pyRound(Math.max(0, num(ov.rate)), 2);
        delete r.rate_snapshot;
        rateOrAmtOverridden = true;
      } else if (num(s.external_rate_pct) !== 0 && curRate > 0) {
        if (!r.rate_snapshot) r.rate_snapshot = buildSnapFromMaster("ext", r);
        if (r.rate_snapshot) scaleRateSnap(r.rate_snapshot, extRateScale);
        else r.custom_rate = pyRound(Math.max(0, curRate * extRateScale), 2);
        rateOrAmtOverridden = true;
      }
      if (ov.monthly_rate && typeof ov.monthly_rate === "object") {
        const mr = Object.assign({}, r.monthly_rates || {});
        Object.entries(ov.monthly_rate).forEach(([m, v]) => {
          if (isBlank(v)) delete mr[m];
          else { mr[m] = pyRound(Math.max(0, num(v)), 2); rateOrAmtOverridden = true; }
        });
        r.monthly_rates = mr;
      }
      if (ov.monthly_amount && typeof ov.monthly_amount === "object") {
        const ma = Object.assign({}, r.monthly_amounts || {});
        Object.entries(ov.monthly_amount).forEach(([m, v]) => {
          if (isBlank(v)) delete ma[m];
          else { ma[m] = pyRound(Math.max(0, num(v)), 2); rateOrAmtOverridden = true; }
        });
        r.monthly_amounts = ma;
      }
      if (rateOrAmtOverridden && !isBlank(r.manual_final_cost)) {
        r.manual_final_cost = "";
      }
      const curMm = det ? num(det.total_mm) : months.reduce((a, m) => a + num((r.mm || {})[m]), 0);
      const mmMode = ov.mm_mode || s.mm_mode || "tail";
      let mmChanged = false;
      if (ov.monthly_mm && typeof ov.monthly_mm === "object" && Object.keys(ov.monthly_mm).length) {
        applyDirectMonthlyMm(r, ov.monthly_mm); mmChanged = true;
      } else if (!isBlank(ov.target_mm)) { scaleMonthlyMm(r, months, num(ov.target_mm), mmMode); mmChanged = true; }
      else if (!isBlank(ov.mm_delta) && num(ov.mm_delta) !== 0) { scaleMonthlyMm(r, months, curMm + num(ov.mm_delta), mmMode); mmChanged = true; }
      else {
        const scale = !isBlank(ov.mm_scale) ? Math.max(0, num(ov.mm_scale) / 100) : Math.max(0, extMmScale);
        if (scale !== 1) { scaleMonthlyMm(r, months, curMm * scale, mmMode); mmChanged = true; }
      }
      if (mmChanged && !isBlank(r.manual_final_cost) && curMm > 0) {
        const nextMm = pyRound(months.reduce((a, m) => a + num((r.mm || {})[m]), 0), 2);
        r.manual_final_cost = nextMm <= 0 ? "" : pyRound(num(r.manual_final_cost) * (nextMm / curMm), 0);
      }
    });

    // 3) 가상 인력 · 가상 경비 행 (하위 호환)
    if (Array.isArray(s.virtual_internal) && s.virtual_internal.length) {
      s.virtual_internal.forEach(vr => p.internal_labor.push(PC.clone(vr)));
    }
    if (Array.isArray(s.virtual_external) && s.virtual_external.length) {
      s.virtual_external.forEach(vr => p.external_labor.push(PC.clone(vr)));
    }
    if (Array.isArray(s.virtual_expenses) && s.virtual_expenses.length) {
      s.virtual_expenses.forEach(ve => p.general_expenses.push(PC.clone(ve)));
    }

    // 4) 충돌 없는 단방향 시뮬레이션 파이프라인 (1.AI 절감 → 2.내/외부 비율 → 3.외주업체·단가 → 4.경비·재료비 → 5.제안공수·매출)
    const st = s.studio || {};
    const funnel = { afterAi: {}, afterSwap: {}, clamps: { swap: {}, vrep: {} } };
    const rowMmSum = row => pyRound(months.reduce((a, m) => a + num((row.mm || {})[m]), 0), 2);
    const spreadToMonths = (totalMm, refRow) => {
      const out = {};
      if (!months.length || !(totalMm > 0)) return out;
      const activeMs = refRow ? months.filter(m => num((refRow.mm || {})[m]) > 0) : [];
      const targetMs = activeMs.length ? activeMs : months;
      const per = pyRound(totalMm / targetMs.length, 2);
      let acc = 0;
      targetMs.forEach((m, idx) => {
        if (idx === targetMs.length - 1) out[m] = pyRound(Math.max(0, totalMm - acc), 2);
        else { out[m] = per; acc = pyRound(acc + per, 2); }
      });
      return out;
    };
    const makeRateSnap = (base, mSrc) => ({
      base: pyRound(num(base), 2),
      chg1_ym: mSrc ? (mSrc.chg1_ym || "") : "",
      chg1_rate: mSrc && !isBlank(mSrc.chg1_rate) ? pyRound(num(mSrc.chg1_rate), 2) : "",
      chg2_ym: mSrc ? (mSrc.chg2_ym || "") : "",
      chg2_rate: mSrc && !isBlank(mSrc.chg2_rate) ? pyRound(num(mSrc.chg2_rate), 2) : ""
    });
    const lookupVendorMaster = (vendor, grade) => ((p.settings && p.settings.vendor_rates) || []).find(v => String(v.vendor || "").trim() === String(vendor || "").trim() && String(v.grade || "").trim() === String(grade || "").trim()) || null;
    const lookupInternalMaster = (grade) => ((p.settings && p.settings.internal_grades) || []).find(g => String(g.grade || "").trim() === String(grade || "").trim()) || null;
    const lookupVendorRate = (vendor, grade) => { const vr = lookupVendorMaster(vendor, grade); return vr ? num(vr.rate) : 0; };
    const lookupInternalRate = (grade) => { const ig = lookupInternalMaster(grade); return ig ? num(ig.rate) : 0; };
    const deductFromRows = (rows, idxs, moveMm) => {
      const cands = idxs.map(i => ({ i, row: rows[i], mm: rowMmSum(rows[i]) })).filter(x => x.mm > 0);
      const sumMm = pyRound(cands.reduce((a, x) => a + x.mm, 0), 2);
      const actualMove = Math.min(sumMm, Math.max(0, pyRound(moveMm, 2)));
      if (!(actualMove > 0) || !(sumMm > 0)) return { actualMove: 0, availMm: sumMm };
      let rem = actualMove;
      cands.forEach((x, idx) => {
        const cut = idx === cands.length - 1 ? rem : pyRound((x.mm / sumMm) * actualMove, 2);
        const nextMm = Math.max(0, pyRound(x.mm - cut, 2));
        scaleMonthlyMm(x.row, months, nextMm, s.mm_mode || "tail");
        if (!isBlank(x.row.manual_final_cost) && x.mm > 0) {
          x.row.manual_final_cost = nextMm <= 0 ? "" : pyRound(num(x.row.manual_final_cost) * (nextMm / x.mm), 0);
        }
        rem = pyRound(Math.max(0, rem - (x.mm - nextMm)), 2);
      });
      return { actualMove, availMm: sumMm };
    };

    // 4.1) [1단계] AI 도입 · 공수 절감 (총 공수 먼저 축소 + AI 추가 라이선스비)
    const aiCuts = st.ai_cuts || {};
    Object.entries(aiCuts).forEach(([aKey, cfg]) => {
      const cutMm = num(cfg && cfg.cut_mm);
      if (!(cutMm > 0)) return;
      const [kind, sys, grd] = aKey.split("|");
      const arr = kind === "int" ? (p.internal_labor || []) : (p.external_labor || []);
      const idxs = [];
      arr.forEach((r, i) => {
        if (r._sim_virtual) return;
        if ((String(r.system || "").trim() || "(미지정)") === sys
          && (String(r.grade || "").trim() || "(미지정)") === grd) idxs.push(i);
      });
      if (idxs.length) deductFromRows(arr, idxs, cutMm);
    });
    if (num(st.ai_license_won) > 0) {
      p.general_expenses.push({
        name: "[가상] AI 추가 라이선스비", dist_mode: "equal_total",
        total_input: pyRound(num(st.ai_license_won), 2), unit_input: 0, monthly: {},
        currency: p.base_currency || "KRW", _sim_virtual: true, _sim_src: "ai"
      });
    }
    // 1단계 종료 후 그룹별 잔여 공수 집계 (2단계 입력 상한)
    [["int", p.internal_labor || []], ["ext", p.external_labor || []]].forEach(([kind, arr]) => {
      arr.forEach(r => {
        if (r._sim_virtual) return;
        const k = `${kind}|${String(r.system || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
        funnel.afterAi[k] = pyRound(num(funnel.afterAi[k]) + rowMmSum(r), 2);
      });
    });

    // 4.2) [2단계] 내부/외주 비율 조정 (1단계 잔여 공수 내 양방향 전환 — 총 MM 불변)
    const swaps = st.swaps || {};
    Object.entries(swaps).forEach(([sKey, cfg]) => {
      const reqMm = num(cfg && cfg.move_mm);
      if (!(reqMm > 0)) return;
      const [kind, sys, grd] = sKey.split("|");
      const srcArr = kind === "ext" ? (p.external_labor || []) : (p.internal_labor || []);
      const idxs = [];
      srcArr.forEach((r, i) => {
        if (r._sim_virtual) return;
        if ((String(r.system || "").trim() || "(미지정)") === sys
          && (String(r.grade || "").trim() || "(미지정)") === grd) idxs.push(i);
      });
      if (!idxs.length) return;
      const refRow = srcArr[idxs[0]];
      const { actualMove, availMm } = deductFromRows(srcArr, idxs, reqMm);
      if (reqMm > availMm + 0.001) {
        funnel.clamps.swap[sKey] = { requested: pyRound(reqMm, 2), applied: actualMove, avail: availMm };
      }
      if (!(actualMove > 0)) return;
      if (kind === "ext") {
        const tgtGrade = String(cfg.target_grade || ((p.settings.internal_grades || [])[0] || {}).grade || "과장").trim();
        const igM = lookupInternalMaster(tgtGrade);
        const tgtRate = !isBlank(cfg.target_rate) ? num(cfg.target_rate) : (igM ? num(igM.rate) : 0);
        const isCustom = !isBlank(cfg.target_rate) && (!igM || num(cfg.target_rate) !== num(igM.rate));
        p.internal_labor.push({
          area: refRow.area || "", system: refRow.system || "", role: refRow.role || "",
          name: `[가상] 내부전환 (${tgtGrade})`, grade: tgtGrade, tech_grade: refRow.grade || "",
          prop_role: refRow.prop_role || "", prop_level: refRow.prop_level || "",
          base_rate: tgtRate, rate_snapshot: makeRateSnap(tgtRate, isCustom ? null : igM),
          overhead_eligible: true, currency: p.base_currency || "KRW",
          target_mm: actualMove, mm: spreadToMonths(actualMove, refRow),
          _sim_virtual: true, _sim_src: "swap"
        });
      } else {
        const tgtVendor = String(cfg.target_vendor || ((p.settings.vendor_rates || [])[0] || {}).vendor || "대체협력사").trim();
        const tgtGrade = String(cfg.target_grade || refRow.tech_grade || ((p.settings.external_grades || [])[0]) || "고급").trim();
        const vrM = lookupVendorMaster(tgtVendor, tgtGrade);
        const tgtRate = !isBlank(cfg.target_rate) ? num(cfg.target_rate) : ((vrM ? num(vrM.rate) : 0) || 9000000);
        const isCustom = !isBlank(cfg.target_rate) && (!vrM || num(cfg.target_rate) !== num(vrM.rate));
        p.external_labor.push({
          area: refRow.area || "", system: refRow.system || "", role: refRow.role || "",
          vendor: tgtVendor, name: `[가상] 외주전환 (${tgtVendor})`, grade: tgtGrade,
          prop_role: refRow.prop_role || "", prop_level: refRow.prop_level || "",
          custom_rate: tgtRate, base_rate: tgtRate, rate_snapshot: makeRateSnap(tgtRate, isCustom ? null : vrM),
          currency: p.base_currency || "KRW",
          target_mm: actualMove, mm: spreadToMonths(actualMove, refRow),
          _sim_virtual: true, _sim_src: "swap"
        });
      }
    });
    // 2단계 종료 후 외주 그룹별 잔여 공수 집계 (3단계 입력 상한)
    (p.external_labor || []).forEach(r => {
      if (r._sim_virtual) return;
      const k = `${String(r.system || "").trim() || "(미지정)"}|${String(r.vendor || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
      funnel.afterSwap[k] = pyRound(num(funnel.afterSwap[k]) + rowMmSum(r), 2);
    });

    // 4.3) [3단계] 외주업체 · 단가 조정 (2단계 확정 외주 공수 대상 — 총 MM · 내부비율 불변)
    const vRep = st.vendor_replaces || {};
    const vEdits = st.virtual_vendor_edits || {};
    const activeExtVendors = new Set((p.external_labor || []).filter(r => !r._sim_virtual).map(r => String(r.vendor || "").trim()).filter(Boolean));
    const virtVendorAcc = new Map();
    Object.entries(vRep).forEach(([gKey, cfg]) => {
      const reqMm = num(cfg && cfg.move_mm);
      if (!(reqMm > 0)) return;
      const [sys, vnd, grd] = gKey.split("|");
      const idxs = [];
      (p.external_labor || []).forEach((r, i) => {
        if (r._sim_virtual) return;
        if ((String(r.system || "").trim() || "(미지정)") === sys
          && (String(r.vendor || "").trim() || "(미지정)") === vnd
          && (String(r.grade || "").trim() || "(미지정)") === grd) idxs.push(i);
      });
      if (!idxs.length) return;
      const refRow = p.external_labor[idxs[0]];
      const isNew = cfg.target_vendor === "__NEW__";
      const tgtVendor = isNew ? (String(cfg.custom_vendor_name || "").trim() || "신규협력사") : String(cfg.target_vendor || "").trim();
      if (!tgtVendor || tgtVendor === vnd) return;
      const { actualMove, availMm } = deductFromRows(p.external_labor, idxs, reqMm);
      if (reqMm > availMm + 0.001) {
        funnel.clamps.vrep[gKey] = { requested: pyRound(reqMm, 2), applied: actualMove, avail: availMm };
      }
      if (!(actualMove > 0)) return;
      const rate = isNew
        ? Math.max(0, num(cfg.custom_rate || lookupVendorRate(vnd, grd) || num(refRow.custom_rate)))
        : (num(cfg.custom_rate) > 0 ? num(cfg.custom_rate) : (lookupVendorRate(tgtVendor, grd) || num(refRow.custom_rate)));

      const mergeIdx = !isNew && activeExtVendors.has(tgtVendor)
        ? (p.external_labor || []).findIndex(r => (String(r.system || "").trim() || "(미지정)") === sys && String(r.vendor || "").trim() === tgtVendor && (String(r.grade || "").trim() || "(미지정)") === grd && !r._sim_virtual)
        : -1;
      if (mergeIdx >= 0) {
        const tgtRow = p.external_labor[mergeIdx];
        const curMm = rowMmSum(tgtRow);
        scaleMonthlyMm(tgtRow, months, pyRound(curMm + actualMove, 2), s.mm_mode || "tail");
        tgtRow._sim_merged_mm = pyRound(num(tgtRow._sim_merged_mm) + actualMove, 2);
      } else {
        const vKey = `${sys}|${tgtVendor}|${grd}`;
        if (!virtVendorAcc.has(vKey)) {
          virtVendorAcc.set(vKey, {
            vKey, system: sys === "(미지정)" ? "" : sys, area: refRow.area || "", role: refRow.role || "",
            vendor: tgtVendor, grade: grd === "(미지정)" ? "" : grd,
            prop_role: refRow.prop_role || "", prop_level: refRow.prop_level || "",
            rate, mm: 0, refRow, fromVendor: vnd
          });
        }
        virtVendorAcc.get(vKey).mm = pyRound(virtVendorAcc.get(vKey).mm + actualMove, 2);
      }
    });
    Object.entries(vEdits).forEach(([vKey, ed]) => {
      if (!ed) return;
      if (virtVendorAcc.has(vKey)) {
        const item = virtVendorAcc.get(vKey);
        if (!isBlank(ed.mm)) item.mm = Math.max(0, pyRound(num(ed.mm), 2));
        if (!isBlank(ed.rate)) item.rate = Math.max(0, pyRound(num(ed.rate), 2));
      } else if (ed.manual && num(ed.mm) > 0) {
        const [sys, vnd, grd] = vKey.split("|");
        virtVendorAcc.set(vKey, {
          vKey, system: sys === "(미지정)" ? "" : sys, area: ed.area || "", role: ed.role || "개발",
          vendor: vnd || "신규협력사", grade: grd === "(미지정)" ? "고급" : grd,
          prop_role: ed.prop_role || "", prop_level: ed.prop_level || "",
          rate: Math.max(0, num(ed.rate)), mm: Math.max(0, pyRound(num(ed.mm), 2)), refRow: null, fromVendor: "직접추가"
        });
      }
    });
    virtVendorAcc.forEach(item => {
      if (!(item.mm > 0)) return;
      const vrM = lookupVendorMaster(item.vendor, item.grade);
      const isCustom = !vrM || num(item.rate) !== num(vrM.rate);
      p.external_labor.push({
        area: item.area, system: item.system, role: item.role, vendor: item.vendor,
        name: `[가상] ${item.vendor} (${item.grade || "외주"})`,
        grade: item.grade, prop_role: item.prop_role, prop_level: item.prop_level,
        custom_rate: item.rate, base_rate: item.rate, rate_snapshot: makeRateSnap(item.rate, isCustom ? null : vrM),
        currency: p.base_currency || "KRW",
        target_mm: item.mm, mm: spreadToMonths(item.mm, item.refRow),
        _sim_virtual: true, _sim_src: "vrep", _sim_vkey: item.vKey
      });
    });

    // 4.4) [4단계] 경비 · 재료비 조정 (독립 축 — 1단계 AI 추가 라이선스비는 일괄 % 대상에서 제외)
    const expOv = s.expense_overrides || {};
    const applyExpTarget = (e, curTotal, targetTotal) => {
      const tgt = Math.max(0, pyRound(targetTotal, 2));
      if (e.dist_mode === "by_phase") {   // 회차 금액을 같은 비율로 (금액이 없으면 첫 회차에)
        const pa = (e.phase_amounts || []).map(num), ratio = curTotal > 0 ? tgt / curTotal : 0;
        e.phase_amounts = ratio ? pa.map(v => pyRound(v * ratio, 2)) : [tgt];
      } else if (e.dist_mode === "fill_all") {
        e.unit_input = months.length ? pyRound(tgt / months.length, 2) : 0;
      } else if (e.dist_mode === "manual") {
        const ratio = curTotal > 0 ? tgt / curTotal : 0;
        const nm = {};
        months.forEach(m => { nm[m] = ratio ? pyRound(num((e.monthly || {})[m]) * ratio, 2) : pyRound(tgt / Math.max(1, months.length), 2); });
        e.monthly = nm;
      } else {
        e.total_input = tgt;
      }
    };
    const fxOnSim = !!p.fx_enabled, baseCurSim = p.base_currency || "KRW";
    const fxFactorOf = row => (fxOnSim && row && row.currency && row.currency !== baseCurSim ? Calc.fxRateBetween(p, row.currency, baseCurSim, row.fx_rate) : 1);
    const toOrigAmt = (row, baseAmt) => { const f = fxFactorOf(row); return f > 0 && f !== 1 ? pyRound(baseAmt / f, 2) : baseAmt; };
    const origTotalOf = (row, det, baseTotal) => (det && det.orig_total_cost !== undefined ? num(det.orig_total_cost) : toOrigAmt(row, baseTotal));
    const expScale = Math.max(0, 1 + num(s.expense_pct) / 100);
    [["general_expenses", baseCalc.details.general_expenses], ["custom_costs", baseCalc.details.custom_costs]].forEach(([k, detList]) => {
      (p[k] || []).forEach((e, i) => {
        if (e._sim_src === "ai") return;
        if (e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost") return;
        const det = detList[i];
        const curT = det ? num(det.total_cost) : 0;
        const origCur = origTotalOf(e, det, curT);
        const ovVal = expOv[`${k}:${i}`];
        if (!isBlank(ovVal)) applyExpTarget(e, origCur, toOrigAmt(e, num(ovVal)));
        else if (expScale !== 1) applyExpTarget(e, origCur, origCur * expScale);
      });
    });
    // 재료비(materials)도 4단계 독립 축에 포함 (외화 환산 및 manual 월별 분배 지원)
    const matDet = baseCalc.details.materials || [];
    (p.materials || []).forEach((mRow, i) => {
      const det = matDet[i];
      const curT = det ? num(det.total_cost) : 0;
      const origCur = origTotalOf(mRow, det, curT);
      const ovVal = expOv[`materials:${i}`];
      const applyMat = origTgt => {
        const tgt = Math.max(0, pyRound(origTgt, 2));
        if (mRow.dist_mode === "manual") {
          const ratio = origCur > 0 ? tgt / origCur : 0;
          const nm = {};
          months.forEach(m => { nm[m] = ratio ? pyRound(num((mRow.monthly || {})[m]) * ratio, 2) : pyRound(tgt / Math.max(1, months.length), 2); });
          mRow.monthly = nm;
        } else {
          mRow.amount = tgt;
        }
      };
      if (!isBlank(ovVal)) applyMat(toOrigAmt(mRow, num(ovVal)));
      else if (expScale !== 1 && curT > 0) applyMat(origCur * expScale);
    });
    if (num(s.expense_delta_won) !== 0) {
      const nonPct = (p.general_expenses || []).map((e, i) => {
        const det = baseCalc.details.general_expenses[i];
        return { e, det, t: det ? num(det.total_cost) : 0 };
      }).filter(x => x.e._sim_src !== "ai" && x.e.dist_mode !== "pct_revenue" && x.e.dist_mode !== "pct_cost");
      const baseSum = nonPct.reduce((a, x) => a + x.t, 0);
      if (nonPct.length && baseSum > 0) {
        const nextTotal = Math.max(0, baseSum + num(s.expense_delta_won));
        const ratio = nextTotal / baseSum;
        nonPct.forEach(x => {
          const origCur = origTotalOf(x.e, x.det, x.t);
          applyExpTarget(x.e, origCur, origCur * ratio);
        });
      } else if (nonPct.length) {
        applyExpTarget(nonPct[0].e, 0, toOrigAmt(nonPct[0].e, Math.max(0, num(s.expense_delta_won))));
      }
    }

    // 4.5) [5단계] 제안공수 · 할인율 · 직접증감 통합 매출 조정 (독립 축)
    const estMmOv = st.est_mm_overrides || {};
    const hasEstMm = Object.keys(estMmOv).length > 0 && p.estimate && Array.isArray(p.estimate.items);
    const hasEstDisc = !isBlank(s.est_discount1) || !isBlank(s.est_discount2);
    if (hasEstMm || s.use_estimate_discounts || hasEstDisc) {
      p.estimate = PC.clone(p.estimate || {});
      if (hasEstMm) {
        Object.entries(estMmOv).forEach(([idxStr, qVal]) => {
          const idx = Number(idxStr);
          if (p.estimate.items[idx] && !isBlank(qVal)) {
            p.estimate.items[idx].qty = Math.max(0, pyRound(num(qVal), 2));
          }
        });
      }
      if (!isBlank(s.est_discount1)) p.estimate.discount_rate = Math.min(100, Math.max(0, num(s.est_discount1)));
      if (!isBlank(s.est_discount2)) p.estimate.discount2_rate = Math.min(100, Math.max(0, num(s.est_discount2)));
      if (s.est_stage) p.estimate.apply_stage = s.est_stage;
      const simEst = calculateEstimate(p.estimate, p.settings || fallbackSettings || {});
      if (simEst.supply_total > 0) {
        p.contract_revenue = simEst.supply_total;
        p.estimate.applied_to_revenue = true;
      }
    }
    if (num(s.revenue_delta_won) !== 0) {
      p.contract_revenue = pyRound(Math.max(0, num(p.contract_revenue) + num(s.revenue_delta_won)), 2);
    } else if (num(s.revenue_delta_pct) !== 0) {
      p.contract_revenue = pyRound(Math.max(0, num(p.contract_revenue) * (1 + num(s.revenue_delta_pct) / 100)), 2);
    }

    // 5) 목표 허들률 · 내부인력 목표율 시뮬레이션 수정
    if (!isBlank(s.target_hurdle_rate)) p.target_hurdle_rate = pyRound(num(s.target_hurdle_rate), 1);
    if (!isBlank(s.min_internal_ratio)) p.min_internal_ratio = Math.min(100, Math.max(0, pyRound(num(s.min_internal_ratio), 1)));

    // 인비례 계획값: 시뮬레이션에서는 MM · 기준금액 변화만큼 계획값도 함께 움직임 (계획값 + 다시 계산한 값의 변화)
    const fixStore = p.mm_overhead_fixed;
    if (fixStore && Object.keys(fixStore).length) {
      const pre = calculateProjectCost(p, fallbackSettings);
      const baseAuto = new Map((baseCalc.details.mm_overheads || []).map(o => [`${o.category}:${o.account}`, o.auto_monthly || {}]));
      (pre.details.mm_overheads || []).forEach(o => {
        const key = `${o.category}:${o.account}`, fix = fixStore[key], ba = baseAuto.get(key);
        if (!fix || !ba) return;
        months.forEach(m => { if (!isBlank(fix[m])) fix[m] = pyRound(num(fix[m]) + num((o.auto_monthly || {})[m]) - num(ba[m]), 2); });
      });
    }
    const simCalc = calculateProjectCost(p, fallbackSettings);
    const bs = baseCalc.summary, ss = simCalc.summary;
    const delta = {
      revenue: pyRound(ss.revenue - bs.revenue, 2),
      total_cost: pyRound(ss.total_cost - bs.total_cost, 2),
      profit: pyRound(ss.profit - bs.profit, 2),
      margin_rate: pyRound(ss.margin_rate - bs.margin_rate, 2),
      hurdle_gap: pyRound(ss.hurdle_gap - bs.hurdle_gap, 2),
      internal_mm: pyRound(ss.internal_ratio.internal_mm - bs.internal_ratio.internal_mm, 2),
      external_mm: pyRound(ss.internal_ratio.external_mm - bs.internal_ratio.external_mm, 2)
    };
    return { simProject: p, simCalc, baselineCalc: baseCalc, delta, funnel };
  }

  function applySimulation(project, sim, fallbackSettings) {
    return simulateProject(project, sim, fallbackSettings).simProject;
  }

  // 분할계약 매트릭스 전용 집계 (calculateProjectCost 스키마 비변경, 5대 원가분류 + 세부항목 + 회차별 MM)

  function simGradeMargins(project, calc) {
    const st = project.settings || {};
    const d = calc.details;
    const grades = new Map();
    const ensure = g => {
      const k = String(g || "미지정").trim() || "미지정";
      if (!grades.has(k)) grades.set(k, { grade: k, quoteSum: 0, quoteMm: 0, intCost: 0, intMm: 0, extCost: 0, extMm: 0 });
      return grades.get(k);
    };
    (d.internal_labor || []).forEach(r => {
      const g = ensure(r.tech_grade || r.grade);
      g.intCost += num(r.total_cost); g.intMm += num(r.total_mm);
      const qr = proposalRate(st, r.prop_role || r.proposal_role, r.prop_level || r.proposal_level, r.site);
      if (qr > 0 && num(r.total_mm) > 0) { g.quoteSum += qr * num(r.total_mm); g.quoteMm += num(r.total_mm); }
    });
    (d.external_labor || []).forEach(r => {
      const g = ensure(r.grade);
      g.extCost += num(r.total_cost); g.extMm += num(r.total_mm);
      const qr = proposalRate(st, r.prop_role || r.proposal_role, r.prop_level || r.proposal_level, r.site);
      if (qr > 0 && num(r.total_mm) > 0) { g.quoteSum += qr * num(r.total_mm); g.quoteMm += num(r.total_mm); }
    });
    const avgRevPerMm = num(calc.summary.internal_ratio && calc.summary.internal_ratio.total_mm) > 0
      ? num(calc.summary.revenue) / num(calc.summary.internal_ratio.total_mm) : 0;
    return [...grades.values()].map(g => {
      const intRate = g.intMm > 0 ? pyRound(g.intCost / g.intMm, 0) : 0;
      const extRate = g.extMm > 0 ? pyRound(g.extCost / g.extMm, 0) : 0;
      const quoteRate = g.quoteMm > 0 ? pyRound(g.quoteSum / g.quoteMm, 0) : pyRound(avgRevPerMm, 0);
      const intMargin = quoteRate > 0 && intRate > 0 ? pyRound(((quoteRate - intRate) / quoteRate) * 100, 1) : null;
      const extMargin = quoteRate > 0 && extRate > 0 ? pyRound(((quoteRate - extRate) / quoteRate) * 100, 1) : null;
      return { grade: g.grade, quote_rate: quoteRate, int_rate: intRate, ext_rate: extRate, int_margin: intMargin, ext_margin: extMargin, int_mm: pyRound(g.intMm, 2), ext_mm: pyRound(g.extMm, 2) };
    });
  }



  // 목표 역산(Goal-Seek) 순수 엔진 — 화면과 떼어 단위 시험 가능
  function solveSimGoalSeek(baseP, baseCalc, goal, rawTarget, master, simObj) {
    const g = goal || "margin";
    const sim = simObj || { revenue_delta_won: 0, studio: { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} } };
    if (!sim.studio) sim.studio = { vendor_replaces: {}, virtual_vendor_edits: {}, swaps: {}, ai_cuts: {}, ai_license_won: 0, est_mm_overrides: {} };
    if (g === "free") return { sim, tab: null, seekBanner: null };

    const aSum = (baseCalc && baseCalc.summary) || {};
    const aIr = aSum.internal_ratio || {};
    const basis = aIr.basis || "mm";
    const baseRev = num(aSum.revenue);
    const baseCost = num(aSum.total_cost);
    const baseMargin = num(aSum.margin_rate);
    const baseTotalMM = num(aIr.total_mm);
    const baseIntMM = num(aIr.internal_mm);
    const baseExtMM = num(aIr.external_mm);
    const baseIntP = num(aIr.actual);
    const baseIntCost = num((aSum.breakdown || {}).internal_labor);
    const baseExtCost = num((aSum.breakdown || {}).external_labor);
    const defTargets = {
      margin: Number(Math.max(num(aSum.hurdle_rate), Math.ceil((baseMargin + 3) * 2) / 2).toFixed(1)),
      rev: Math.max(1, Math.round((baseRev * 1.1) / 1000000)),
      ratio: Math.min(100, Math.round(baseIntP + 10)),
      ai: 15,
      vendor: 10
    };
    const target = (rawTarget !== undefined && rawTarget !== "" && !Number.isNaN(Number(rawTarget))) ? Number(rawTarget) : defTargets[g];

    const st = sim.studio;
    const baseExt = (baseCalc && baseCalc.details && baseCalc.details.external_labor) || [];
    const baseInt = (baseCalc && baseCalc.details && baseCalc.details.internal_labor) || [];
    const vrList = (baseP.settings && baseP.settings.vendor_rates) || [];
    const intG = (baseP.settings && baseP.settings.internal_grades) || [];
    const midG = intG.length ? intG[Math.min(Math.floor(intG.length / 2), intG.length - 1)] : null;
    const midIntRate = midG ? num(midG.rate) : 0;

    // 기존 AI 라이선스 항목 탐지 (별도 추가 라이선스비 분리 계산 + 계정 통합 권유 가이드)
    const AI_LIC_RE = /AI.*(라이선스|툴|도구|구독)|라이선스.*AI/i;
    const existingAiItems = [];
    [["materials", "재료비"], ["general_expenses", "일반경비"], ["custom_costs", "기타경비"]].forEach(([k, catLbl]) => {
      ((baseCalc && baseCalc.details && baseCalc.details[k]) || []).forEach(r => {
        const nm = String(r.name || r.item_name || r.content || r.category || "").trim();
        if (nm && AI_LIC_RE.test(nm) && num(r.total_cost) > 0) {
          existingAiItems.push({ cat: catLbl, name: nm, cost: num(r.total_cost) });
        }
      });
    });
    const aiGuideSuffix = existingAiItems.length
      ? ` · 기존 AI 라이선스(${existingAiItems.map(x => `${x.name} ${Math.round(x.cost / 10000).toLocaleString("ko-KR")}만원`).join(", ")})와 별도로 [가상] AI 추가 라이선스비로 분리 계산됨 (정식 예산 반영 후 계정 통합 권장)`
      : "";

    const seekMonths = PC.monthRange(baseP.start_date, baseP.end_date);
    const effVendorRate = (vObj, mmMap) => {
      const baseR = num(vObj.rate);
      const steps = (PC.Calc && PC.Calc.rateSteps) ? PC.Calc.rateSteps(vObj) : [];
      if (!steps.length || !seekMonths.length) return baseR;
      let sumCost = 0, sumMm = 0;
      const hasRowMm = mmMap && seekMonths.some(m => num(mmMap[m]) > 0);
      seekMonths.forEach(m => {
        const w = hasRowMm ? num(mmMap[m]) : 1;
        if (!(w > 0)) return;
        let rAt = baseR;
        for (let i = 0; i < steps.length; i++) {
          if (m >= steps[i][0]) rAt = num(steps[i][1]);
        }
        sumCost += w * rAt;
        sumMm += w;
      });
      return sumMm > 0 ? pyRound(sumCost / sumMm, 0) : baseR;
    };
    const findCheaperVendor = (r) => {
      const curRate = num(r.avg_rate) || num(r.applied_rate);
      let best = null;
      vrList.forEach(v => {
        const vn = String(v.vendor || "").trim();
        if (!vn || vn === String(r.vendor || "").trim()) return;
        if (String(v.grade || "").trim() !== String(r.grade || "").trim()) return;
        const effR = effVendorRate(v, r.mm);
        if (effR > 0 && effR < curRate && (!best || effR < best.effRate)) {
          best = { vendor: vn, rate: num(v.rate), effRate: effR, custom: false };
        }
      });
      if (!best && curRate > 0) {
        const cr = Math.round(curRate * 0.85);
        best = { vendor: "__NEW__", rate: cr, effRate: cr, custom: true };
      }
      return best;
    };

    const roundHalf = v => Math.ceil(v * 2) / 2;
    const steps = [];
    let tab = null, seekBanner = null;

    if (g === "margin") {
      if (baseRev <= 0) {
        return { sim, tab: null, seekBanner: { cls: "warn", title: "계약 매출이 0원이어서 목표 이익률을 역산할 수 없습니다.", desc: "먼저 계약 매출 또는 견적서를 입력하세요." } };
      }
      const targetCost = baseRev * (1 - target / 100);
      let needSave = Math.round(baseCost - targetCost);
      if (needSave <= 0) {
        return { sim, tab: "vrep", seekBanner: { cls: "ok", title: `이미 목표 이익률(${target.toFixed(1)}%)을 달성 중입니다`, desc: `현재 이익률 ${baseMargin.toFixed(1)}%로 추가 원가 절감 없이 목표를 충족합니다.` } };
      }
      const extGroups = {};
      baseExt.forEach(r => {
        const gk = `${String(r.system || "").trim() || "(미지정)"}|${String(r.vendor || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
        if (!extGroups[gk]) extGroups[gk] = { gk, r, mm: 0 };
        extGroups[gk].mm = pyRound(extGroups[gk].mm + num(r.total_mm), 2);
      });
      let vrepTotalMM = 0;
      const usedExtBySk = {};
      Object.values(extGroups).sort((a, b) => num(b.r.applied_rate) - num(a.r.applied_rate)).forEach(eg => {
        if (needSave <= 0 || eg.mm <= 0) return;
        const alt = findCheaperVendor(eg.r);
        if (!alt) return;
        const unitSave = (num(eg.r.avg_rate) || num(eg.r.applied_rate)) - (alt.effRate || alt.rate);
        if (unitSave <= 0) return;
        const mv = Math.min(eg.mm, roundHalf(needSave / unitSave));
        if (mv > 0) {
          st.vendor_replaces[eg.gk] = { move_mm: pyRound(mv, 2), target_vendor: alt.vendor, custom_vendor_name: alt.custom ? "저단가협력사" : "", custom_rate: alt.custom ? alt.rate : 0 };
          vrepTotalMM = pyRound(vrepTotalMM + mv, 2);
          needSave -= Math.round(mv * unitSave);
          const sk = `ext|${String(eg.r.system || "").trim() || "(미지정)"}|${String(eg.r.grade || "").trim() || "(미지정)"}`;
          usedExtBySk[sk] = pyRound((usedExtBySk[sk] || 0) + mv, 2);
        }
      });
      if (vrepTotalMM > 0) steps.push(`추천1 외주 단가 교체 ${vrepTotalMM.toFixed(1)}MM`);

      const swappedExtBySk = {};
      if (needSave > 0 && midG && midIntRate > 0) {
        const swapGroups = {};
        baseExt.forEach(r => {
          const sk = `ext|${String(r.system || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
          if (!swapGroups[sk]) swapGroups[sk] = { sk, r, mm: 0 };
          swapGroups[sk].mm = pyRound(swapGroups[sk].mm + num(r.total_mm), 2);
        });
        let swapTotalMM = 0;
        Object.values(swapGroups).sort((a, b) => num(b.r.applied_rate) - num(a.r.applied_rate)).forEach(sg => {
          if (needSave <= 0) return;
          const avail = Math.max(0, pyRound(sg.mm - (usedExtBySk[sg.sk] || 0), 2));
          const unitSave = num(sg.r.applied_rate) - midIntRate;
          if (avail <= 0 || unitSave <= 0) return;
          const mv = Math.min(avail, roundHalf(needSave / unitSave));
          if (mv > 0) {
            st.swaps[sg.sk] = { move_mm: pyRound(mv, 2), target_grade: midG.grade };
            swappedExtBySk[sg.sk] = pyRound((swappedExtBySk[sg.sk] || 0) + mv, 2);
            swapTotalMM = pyRound(swapTotalMM + mv, 2);
            needSave -= Math.round(mv * unitSave);
          }
        });
        if (swapTotalMM > 0) steps.push(`추천2 내부↔외주 전환 ${swapTotalMM.toFixed(1)}MM`);
      }

      if (needSave > 0 && baseTotalMM > 0) {
        const lic = 3000000;
        const aiGroups = {};
        baseExt.forEach(r => {
          const ak = `ext|${String(r.system || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
          if (!aiGroups[ak]) aiGroups[ak] = { ak, rate: num(r.applied_rate), mm: 0 };
          aiGroups[ak].mm = pyRound(aiGroups[ak].mm + num(r.total_mm), 2);
        });
        Object.keys(aiGroups).forEach(ak => {
          const reserved = pyRound((usedExtBySk[ak] || 0) + (swappedExtBySk[ak] || 0), 2);
          aiGroups[ak].mm = Math.max(0, pyRound(aiGroups[ak].mm - reserved, 2));
        });
        baseInt.forEach(r => {
          const ak = `int|${String(r.system || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
          if (!aiGroups[ak]) aiGroups[ak] = { ak, rate: num(r.avg_rate) || num(r.base_rate), mm: 0 };
          aiGroups[ak].mm = pyRound(aiGroups[ak].mm + num(r.total_mm), 2);
        });
        let aiCap = Math.max(0.5, Math.floor(baseTotalMM * 0.25 * 2) / 2);
        let needWithLic = needSave + lic;
        let aiTotalMM = 0;
        Object.values(aiGroups).sort((a, b) => b.rate - a.rate).forEach(ag => {
          if (needWithLic <= 0 || aiCap <= 0 || ag.rate <= 0 || ag.mm <= 0) return;
          const cut = Math.min(ag.mm, aiCap, roundHalf(needWithLic / ag.rate));
          if (cut > 0) {
            st.ai_cuts[ag.ak] = { cut_mm: pyRound(cut, 2) };
            aiTotalMM = pyRound(aiTotalMM + cut, 2);
            aiCap = pyRound(aiCap - cut, 2);
            needWithLic -= Math.round(cut * ag.rate);
          }
        });
        if (aiTotalMM > 0) {
          st.ai_license_won = lic;
          steps.push(`추천3 AI 공수 절감 ${aiTotalMM.toFixed(1)}MM (+추가 라이선스 300만원)`);
        }
      }
      const simRes = simulateProject(baseP, sim, master);
      const simMargin = num(((simRes.simCalc || {}).summary || {}).margin_rate);
      const met = simMargin >= target - 0.1;
      tab = "vrep";
      seekBanner = {
        cls: met ? "ok" : "warn",
        title: met ? `목표 이익률 ${target.toFixed(1)}% 달성안 산출 완료 (예상 ${simMargin.toFixed(1)}%)` : `최대 한도 조정 시 ${simMargin.toFixed(1)}%까지 도달 (목표 대비 −${(target - simMargin).toFixed(1)}%p)`,
        desc: `${steps.length ? `적용 순서: ${steps.join(" → ")}` : "조정 가능한 인력 항목이 없습니다"}${num(st.ai_license_won) > 0 ? aiGuideSuffix : ""}${met ? "" : " · 추가 달성은 매출 증액(5단계) 협의 필요"}`
      };
    } else if (g === "ratio") {
      let moved = 0;
      if (midG) {
        const swapGroups = {};
        baseExt.forEach(r => {
          const sk = `ext|${String(r.system || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
          if (!swapGroups[sk]) swapGroups[sk] = { sk, r, mm: 0 };
          swapGroups[sk].mm = pyRound(swapGroups[sk].mm + num(r.total_mm), 2);
        });
        const sortedGroups = Object.values(swapGroups).sort((a, b) => num(b.r.applied_rate) - num(a.r.applied_rate));
        if (basis === "cost" && midIntRate > 0) {
          let curIntC = baseIntCost, curExtC = baseExtCost;
          const tgtFrac = Math.min(0.999, Math.max(0, target / 100));
          for (const sg of sortedGroups) {
            const curTot = curIntC + curExtC;
            if (curTot <= 0 || (curIntC / curTot) >= tgtFrac || sg.mm <= 0) break;
            const extR = num(sg.r.applied_rate);
            const denom = midIntRate - tgtFrac * (midIntRate - extR);
            const needMv = denom > 0 ? roundHalf((tgtFrac * curTot - curIntC) / denom) : sg.mm;
            const mv = Math.min(sg.mm, Math.max(0, needMv));
            if (mv > 0) {
              st.swaps[sg.sk] = { move_mm: pyRound(mv, 2), target_grade: midG.grade };
              moved = pyRound(moved + mv, 2);
              curIntC += mv * midIntRate;
              curExtC = Math.max(0, curExtC - mv * extR);
            }
          }
        } else {
          let remain = Math.max(0, Math.min(baseExtMM, roundHalf((target / 100) * baseTotalMM - baseIntMM)));
          sortedGroups.forEach(sg => {
            if (remain <= 0 || sg.mm <= 0) return;
            const mv = Math.min(sg.mm, remain);
            st.swaps[sg.sk] = { move_mm: pyRound(mv, 2), target_grade: midG.grade };
            moved = pyRound(moved + mv, 2);
            remain = pyRound(remain - mv, 2);
          });
        }
      }
      const simRes = simulateProject(baseP, sim, master);
      const simRatio = num((((simRes.simCalc || {}).summary || {}).internal_ratio || {}).actual);
      const basisLbl = basis === "cost" ? "인건비 금액 기준" : "공수 MM 기준";
      tab = "swap";
      seekBanner = {
        cls: simRatio >= target - 0.5 ? "ok" : "warn",
        title: `목표 자사 투입비율 ${target}% 산출 완료 (예상 ${simRatio.toFixed(1)}% · ${basisLbl})`,
        desc: moved > 0 ? `추천1 내부↔외주 전환: 외주 ${moved.toFixed(1)}MM → 내부(${midG.grade}) 전환` : `현재 자사 투입비율(${baseIntP.toFixed(1)}%)이 이미 목표 이상이거나 전환 가능한 외주 공수가 없습니다.`
      };
    } else if (g === "vendor") {
      let needSave = Math.round(baseExtCost * (target / 100));
      const extGroups = {};
      baseExt.forEach(r => {
        const gk = `${String(r.system || "").trim() || "(미지정)"}|${String(r.vendor || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
        if (!extGroups[gk]) extGroups[gk] = { gk, r, mm: 0 };
        extGroups[gk].mm = pyRound(extGroups[gk].mm + num(r.total_mm), 2);
      });
      let moved = 0;
      Object.values(extGroups).sort((a, b) => num(b.r.applied_rate) - num(a.r.applied_rate)).forEach(eg => {
        if (needSave <= 0 || eg.mm <= 0) return;
        const alt = findCheaperVendor(eg.r);
        if (!alt) return;
        const unitSave = (num(eg.r.avg_rate) || num(eg.r.applied_rate)) - (alt.effRate || alt.rate);
        if (unitSave <= 0) return;
        const mv = Math.min(eg.mm, roundHalf(needSave / unitSave));
        if (mv > 0) {
          st.vendor_replaces[eg.gk] = { move_mm: pyRound(mv, 2), target_vendor: alt.vendor, custom_vendor_name: alt.custom ? "저단가협력사" : "", custom_rate: alt.custom ? alt.rate : 0 };
          moved = pyRound(moved + mv, 2);
          needSave -= Math.round(mv * unitSave);
        }
      });
      const simRes = simulateProject(baseP, sim, master);
      const simExtCost = num((((simRes.simCalc || {}).summary || {}).breakdown || {}).external_labor);
      const actualSaved = Math.max(0, baseExtCost - simExtCost);
      const pct = baseExtCost > 0 ? (actualSaved / baseExtCost) * 100 : 0;
      tab = "vrep";
      seekBanner = {
        cls: pct >= target - 0.5 ? "ok" : "warn",
        title: pct >= target - 0.5 ? `외주비 ${pct.toFixed(1)}% (${Math.round(actualSaved / 10000).toLocaleString("ko-KR")}만원) 절감안 산출 완료` : `등록 단가 기준 최대 ${pct.toFixed(1)}% 절감 가능 (목표 ${target}%)`,
        desc: moved > 0 ? `추천1 외주 단가 교체: ${moved.toFixed(1)}MM 저단가 협력사 전환 (예상 이익률 ${num(((simRes.simCalc || {}).summary || {}).margin_rate).toFixed(1)}%)` : "교체 가능한 외주 인력이 없습니다."
      };
    } else if (g === "ai") {
      let remain = Math.min(Math.floor(baseTotalMM * 0.4 * 2) / 2, Math.max(0.5, roundHalf(baseTotalMM * (target / 100))));
      const aiGroups = {};
      baseExt.forEach(r => {
        const ak = `ext|${String(r.system || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
        if (!aiGroups[ak]) aiGroups[ak] = { ak, rate: num(r.applied_rate), mm: 0 };
        aiGroups[ak].mm = pyRound(aiGroups[ak].mm + num(r.total_mm), 2);
      });
      baseInt.forEach(r => {
        const ak = `int|${String(r.system || "").trim() || "(미지정)"}|${String(r.grade || "").trim() || "(미지정)"}`;
        if (!aiGroups[ak]) aiGroups[ak] = { ak, rate: num(r.avg_rate) || num(r.base_rate), mm: 0 };
        aiGroups[ak].mm = pyRound(aiGroups[ak].mm + num(r.total_mm), 2);
      });
      let cutTotal = 0;
      Object.values(aiGroups).sort((a, b) => b.rate - a.rate).forEach(ag => {
        if (remain <= 0 || ag.mm <= 0) return;
        const cut = Math.min(ag.mm, remain);
        st.ai_cuts[ag.ak] = { cut_mm: pyRound(cut, 2) };
        cutTotal = pyRound(cutTotal + cut, 2);
        remain = pyRound(remain - cut, 2);
      });
      if (cutTotal > 0) st.ai_license_won = 3000000;
      const simRes = simulateProject(baseP, sim, master);
      const simMargin = num(((simRes.simCalc || {}).summary || {}).margin_rate);
      tab = "ai";
      seekBanner = {
        cls: "ok",
        title: `AI 공수 ${baseTotalMM > 0 ? ((cutTotal / baseTotalMM) * 100).toFixed(1) : "0.0"}% (${cutTotal.toFixed(1)}MM) 절감안 산출 완료 (예상 이익률 ${simMargin.toFixed(1)}%)`,
        desc: `추천1 AI 공수 절감 ${cutTotal.toFixed(1)}MM → 추천2 AI 추가 라이선스비 300만원 반영${aiGuideSuffix}`
      };
    } else if (g === "rev") {
      const delta = Math.round(target * 1000000 - baseRev);
      tab = "rev";
      if (delta <= 0) {
        sim.revenue_delta_won = 0;
        seekBanner = {
          cls: "ok",
          title: `이미 목표 계약 매출(${target.toLocaleString("ko-KR")}백만원) 이상을 달성 중입니다`,
          desc: `현재 계약 매출 ${Math.round(baseRev / 1000000).toLocaleString("ko-KR")}백만원으로 별도 증액 없이 목표를 충족합니다 (감액 시뮬레이션은 하단 '매출 직접 증감'에 음수로 입력).`
        };
      } else {
        sim.revenue_delta_won = delta;
        const simRes = simulateProject(baseP, sim, master);
        seekBanner = {
          cls: "ok",
          title: `목표 계약 매출 ${target.toLocaleString("ko-KR")}백만원 반영 완료 (예상 이익률 ${num(((simRes.simCalc || {}).summary || {}).margin_rate).toFixed(1)}%)`,
          desc: `추천1 제안공수 · 매출 조정: 계약 매출 +${Math.round(delta / 1000000).toLocaleString("ko-KR")}백만원 증액`
        };
      }
    }
    return { sim, tab, seekBanner };
  }

  PC.Calc = Object.assign(PC.Calc || {}, {
    diagnoseMarginDrags, scaleMonthlyMm, simulateProject, applySimulation, simGradeMargins, solveSimGoalSeek
  });
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Calc;
})(typeof window !== "undefined" ? window : globalThis);
