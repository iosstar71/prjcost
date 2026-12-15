// =============================================================================
// 종합보고서 (머리줄 [종합보고서]) — 회사 사업검토서와 같은 꼴: 맑은 고딕 · 회색 제목 칸(D9D9D9) · 가는 테두리 · 로마자 소제목
//  01_통합보고   프로젝트 개요 · 수익성 요약 · 원가 구성(세부 항목) · 분할계약 · 인력 투입 · 부서별 손익 (A4 세로 한 장 너비)
//  02_항목별상세  내부 · 외주 인력의 달별 MM · 인건비, 경비의 달별 금액, 달별 원가 합계 (A4 가로)
//  03_투입현황   부서 · 담당 영역 · 등급 · 업체별 달별 MM · 인건비
//  04_부서별손익  부서가 2개 이상일 때 — 전체 기간과 분할계약 회차별
//  05_버전변경   버전이 있을 때 — 기준선(없으면 마지막) 버전 → 지금, 투입 계획 변경 요약 · 인력별 변경
//  값은 모두 calc.js 의 계산 결과를 그대로 씀 (여기서 새로 계산하지 않음 — 비율 표시를 위한 나눗셈만)
//  합계 · 소계 · 이익 · 비율 칸은 Excel 수식 (F(수식, 화면 값)) — 파일에서 사람 · 항목 금액을 고치면 따라 바뀜.
//  사람 · 항목 한 줄의 금액과 달별 인건비는 값 (달마다 단가가 달라 MM × 단가로 다시 만들 수 없음)
//  내보낼 때 check() 가 수식을 직접 계산해 화면 값과 비교 (표시 단위 반 칸 이내 = 같음: 원 0.5 · MM 0.005 · 비율 표시 자릿수)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || require("./util.js");
  const { num, pyRound } = PC;

  const ROMAN = ["Ⅰ", "Ⅱ", "Ⅲ", "Ⅳ", "Ⅴ", "Ⅵ", "Ⅶ", "Ⅷ"];
  const FMT = { won: '#,##0;-#,##0;"-"', mm: '0.00;-0.00;"-"', pct: '0.0%;-0.0%;"-"', pct2: "0.00%", int: '0;-0;"-"' };
  // 꾸밈: 남색 머리글 · 옅은 구분선 · 강조색 하나 (회사 양식보다 가볍고 깔끔하게)
  const NAVY = "1F3A5F", LABEL = "EEF2F7", LIGHT = "F5F7FA", TOTAL = "DDE5F0";
  const ext = (a, b) => Object.assign({}, a, b, a.font || (b && b.font) ? { font: Object.assign({}, a.font, b && b.font) } : {});
  const base = { border: "soft", v: "center" };
  const S = {
    title: { font: { b: 1, sz: 18, color: NAVY }, h: "left", v: "center" },
    subtitle: { font: { sz: 11, color: "4B5563" }, h: "left", v: "center" },
    meta: { font: { sz: 9, color: "8A94A6" }, h: "right", v: "center" },
    note: { font: { sz: 9, color: "8A94A6" }, h: "left", v: "center" },
    sec: { font: { b: 1, sz: 12, color: NAVY }, v: "bottom", border: { b: "accent" } },
    th: ext(base, { fill: NAVY, font: { b: 1, color: "FFFFFF" }, h: "center", wrap: 1 }),
    label: ext(base, { fill: LABEL, font: { color: NAVY }, h: "center", wrap: 1 }),
    text: ext(base, { h: "left", indent: 1 }),
    center: ext(base, { h: "center" }),
    wrapTop: ext(base, { h: "left", v: "top", wrap: 1, indent: 1 }),
    won: ext(base, { h: "right", fmt: FMT.won }),
    mm: ext(base, { h: "right", fmt: FMT.mm }),
    pct: ext(base, { h: "right", fmt: FMT.pct }),
    pct2: ext(base, { h: "right", fmt: FMT.pct2 }),
    int: ext(base, { h: "center", fmt: FMT.int })
  };
  // 줄 꾸밈: 소계(옅은 바탕 · 진하게), 합계(푸른 바탕 · 진하게), 좋음 · 나쁨(글자색)
  const sub = st => ext(st, { fill: LIGHT, font: { b: 1 } });
  const tot = st => ext(st, { fill: TOTAL, font: { b: 1, color: NAVY } });
  const good = (st, ok) => ext(st, { font: { b: 1, color: ok ? "1E7B34" : "C00000" } });
  const ratio = (a, b) => (b ? a / b : 0);
  // 수식 칸: f = Excel 수식("=" 없이), v = 화면(calc) 값 — 파일에 미리 계산한 값으로 들어가고 check() 가 비교. f 는 나중에 채워도 됨 (아래 줄을 가리킬 때)
  const F = (f, v) => ({ f, v });
  const A = (c, r) => `${PC.Xlsx.colName(c - 1)}${r}`;
  const SUM = (c, r1, r2) => (r2 >= r1 ? `SUM(${A(c, r1)}:${A(c, r2)})` : "0");          // 한 열의 줄 r1~r2
  const SUMR = (c1, c2, r) => (c2 >= c1 ? `SUM(${A(c1, r)}:${A(c2, r)})` : "0");        // 한 줄의 열 c1~c2
  const DIV = (a, b) => `IF(${b}=0,0,(${a})/${b})`;
  const PLUS = refs => (refs.length ? refs.join("+") : "0");
  const dot = PC.dotYm, lastDay = PC.lastDayYm;
  const period = (p, months) => {
    const a = String(p.start_date || ""), b = String(p.end_date || "");
    return `${dot(a.length === 7 ? `${a}-01` : a)} ~ ${dot(b.length === 7 ? lastDay(b) : b)} (${months.length}개월)`;
  };
  // 글 길이에 맞춘 줄 높이 (한글은 한 글자에 두 칸)
  const textHeight = (text, width) => PC.textHeight(text, width, { pad: 4, lh: 15, extra: 8, min: 22, max: 300 });

  // 칸 놓기 도구 (줄 · 열 1부터, B = 2)
  function Canvas() {
    const rows = [], merges = [], heights = {};
    const col = c => PC.Xlsx.colName(c - 1);
    const put = (r, c, v, s) => {
      const row = rows[r - 1] || (rows[r - 1] = { cells: [] });
      if (v && typeof v === "object" && "f" in v) { v.s = s; row.cells[c - 1] = v; }   // 수식 칸은 그 물건 그대로 (f 를 나중에 채울 수 있게)
      else row.cells[c - 1] = { v: v === undefined || v === null ? "" : v, s };
    };
    return {
      put,
      // 여러 칸을 합쳐 값 하나 (테두리가 끊기지 않게 모든 칸에 같은 꾸밈)
      box(r1, c1, r2, c2, v, s) {
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) put(r, c, r === r1 && c === c1 ? v : "", s);
        if (r2 > r1 || c2 > c1) merges.push(`${col(c1)}${r1}:${col(c2)}${r2}`);
      },
      ht(r, h) { heights[r] = h; },
      sheet(name, o) {
        const n = Math.max(rows.length, ...Object.keys(heights).map(Number));
        const out = [];
        for (let i = 0; i < n; i++) out.push({ cells: (rows[i] && rows[i].cells) || [], ht: heights[i + 1] });
        return Object.assign({ name, rows: out, merges, gridLines: false, rowHeight: 20 }, o);
      }
    };
  }
  // 열 묶음으로 표 한 줄: spans = [[첫 열, 끝 열] …], vals = [[값, 꾸밈] …]
  const line = (C, r, spans, vals) => spans.forEach(([a, b], i) => C.box(r, a, r, b, vals[i][0], vals[i][1]));
  const header = (C, r, spans, titles) => line(C, r, spans, titles.map(t => [t, S.th]));
  // 제목 세 줄 (제목 · 프로젝트 · 작성일)
  function heading(C, last, title, p) {
    C.box(1, 2, 1, last, title, S.title); C.ht(1, 36);
    C.box(2, 2, 2, last, `${p.project_name || ""}${p.project_id ? `  ·  ${p.project_id}` : ""}${p.client_name ? `  ·  ${p.client_name}` : ""}`, S.subtitle);
    C.box(3, 2, 3, last, `작성일 ${dot(new Date().toISOString())}  ·  금액 단위: 원 (VAT 별도)`, ext(S.meta, { border: { b: "accent" } }));
    SEC_LAST = last;
  }
  let SEC_LAST = 10;
  const sec = (C, r, i, t) => { C.box(r, 2, r, SEC_LAST, `${ROMAN[i]}. ${t}`, S.sec); C.ht(r, 26); };

  // ---------------- 01_통합보고 ----------------
  function summarySheet(p, c) {
    const C = Canvas(), s = c.summary, b = s.breakdown, est = c.estimate, st = p.settings || {};
    const rev = s.revenue, cost = s.total_cost;
    const depts = (st.departments || []).filter(x => String(x).trim()), multi = PC.Model.multiDept(p);
    heading(C, 10, "프로젝트 원가 분석 보고서", p);
    let r = 5, k = 0;

    // Ⅰ. 프로젝트 개요: 이름 B · 값 C:E · 이름 F · 값 G:J
    sec(C, r++, k++, "프로젝트 개요");
    const pair = (a, av, bl, bv, avs, bvs) => { C.put(r, 2, a, S.label); C.box(r, 3, r, 5, av, avs || S.text); C.put(r, 6, bl, S.label); C.box(r, 7, r, 10, bv, bvs || S.text); r++; };
    const wide = (a, v, s2, h) => { C.put(r, 2, a, S.label); C.box(r, 3, r, 10, v, s2 || S.text); if (h) C.ht(r, h); r++; };
    pair("프로젝트 ID", p.project_id || "", "고객사", p.client_name || "-");
    wide("프로젝트명", p.project_name || "");
    pair("프로젝트 PM", p.pm_name || "-", "영업대표", p.sales_rep || "-");
    pair("수행 기간", period(p, c.months), "프로젝트 Type", p.project_type || "-");
    pair("계약 매출", rev, "견적 공급가", est.supply_total || "", ext(S.won, { h: "left", indent: 1 }), ext(S.won, { h: "left", indent: 1 }));
    pair("목표 허들", num(p.target_hurdle_rate) / 100, depts.length ? "부서" : "분할계약", depts.length ? depts.join(" · ") : `${c.phases.length}회차`, ext(S.pct2, { h: "left", indent: 1 }));
    const planMm = pyRound(c.details.internal_labor.concat(c.details.external_labor).reduce((a, x) => a + num(x.total_mm), 0), 2);
    pair("시스템", (st.systems || []).join(" · ") || "-", "투입 MM", `${planMm.toFixed(2)} MM (내부 ${c.details.internal_labor.length}명 · 외주 ${c.details.external_labor.length}명)`);
    wide("프로젝트 설명", p.description || "", S.wrapTop, textHeight(p.description, 8 * 13));
    r++;

    // Ⅱ. 수익성 요약: 구분 B:C · 금액 D:E · 매출 대비 F · 비고 G:J
    sec(C, r++, k++, "수익성 요약");
    const SP = [[2, 3], [4, 5], [6, 6], [7, 10]];
    header(C, r++, SP, ["구분", "금액 · 비율", "매출 대비", "비고"]);
    const gap = ratio(s.profit, rev) - num(p.target_hurdle_rate) / 100;
    const D = row => A(4, row), rRev = r, rCost = r + 1, rProf = r + 2, rMar = r + 3, rHur = r + 4;
    const costCell = F("", cost);   // = Ⅲ 원가 구성의 총 원가 칸 (아래에서 정함)
    const toRev = (row, v) => F(DIV(D(row), D(rRev)), ratio(v, rev));
    [
      ["계약 매출", rev, S.won, toRev(rRev, rev), "VAT 별도"],
      ["총 원가", costCell, S.won, toRev(rCost, cost), `인건비 ${Math.round(ratio(b.internal_labor + b.external_labor, cost) * 100)}% · 경비 ${Math.round(ratio(cost - b.internal_labor - b.external_labor, cost) * 100)}%`],
      ["예상 이익 (매출마진)", F(`${D(rRev)}-${D(rCost)}`, s.profit), sub(S.won), toRev(rProf, s.profit), ""],
      ["이익률 (수주마진율)", F(DIV(D(rProf), D(rRev)), ratio(s.profit, rev)), sub(S.pct2), "", "(매출 − 총 원가) ÷ 매출"],
      ["목표 허들 (H/R)", num(p.target_hurdle_rate) / 100, S.pct2, "", ""],
      ["허들 대비 (Gap)", F(`${D(rMar)}-${D(rHur)}`, gap), good(S.pct2, gap >= 0), "", rev > 0 ? (gap >= 0 ? "목표 달성" : "목표 미달") : "매출 미입력"]
    ].forEach(([a, v, vs, rr, note]) => line(C, r++, SP, [[a, S.center], [v, vs], [rr, S.pct], [note, S.text]]));
    r++;

    // Ⅲ. 원가 구성: 구분 B:C(세로 합침) · 세부 항목 D:F · 금액 G:H · 원가 비중 I · 매출 대비 J
    sec(C, r++, k++, "원가 구성");
    header(C, r++, [[2, 3], [4, 6], [7, 8], [9, 9], [10, 10]], ["구분", "세부 항목", "금액", "원가 비중", "매출 대비"]);
    const byGroup = (scope, by) => PC.Calc.staffStats(c, { by, scope, settings: st }).rows.map(g => ({ name: `${g.key}  (${g.people}명 · ${g.total_mm} MM)`, amount: g.cost }));
    const groups = s.composition.map(g => ({ g, items: g.key === "internal_labor" ? byGroup("internal", "grade").concat(b.ot_cost ? [{ name: "OT비용 (프로젝트 전체)", amount: b.ot_cost }] : []) : g.key === "external_labor" ? byGroup("external", "vendor") : g.items }));
    const G = row => A(7, row), rTot = r + groups.reduce((a, x) => a + 1 + x.items.length, 0), subRefs = [];
    const shares = (row, v, st) => [[F(DIV(G(row), G(rTot)), ratio(v, cost)), st(S.pct)], [F(DIV(G(row), D(rRev)), ratio(v, rev)), st(S.pct)]];
    groups.forEach(({ g, items }) => {
      const r0 = r;
      subRefs.push(G(r0));
      line(C, r++, [[4, 6], [7, 8], [9, 9], [10, 10]], [["소계", sub(S.center)], [items.length ? F(SUM(7, r0 + 1, r0 + items.length), g.amount) : g.amount, sub(S.won)], ...shares(r0, g.amount, sub)]);
      items.forEach(it => { const ri = r; line(C, r++, [[4, 6], [7, 8], [9, 9], [10, 10]], [[it.name, S.text], [it.amount, S.won], ...shares(ri, it.amount, x => x)]); });
      C.box(r0, 2, r - 1, 3, g.label, sub(S.center));
    });
    line(C, r++, [[2, 6], [7, 8], [9, 9], [10, 10]], [["총 원가", tot(S.center)], [F(PLUS(subRefs), cost), tot(S.won)], ...shares(rTot, cost, tot)]);
    costCell.f = G(rTot);
    r++;

    // 견적 (고객 제안): 구분 B:C · 항목 D:F · 견적 MM/수량 G · 단가 H · 금액 I · 공급가 대비 J
    if (est.labor.length || est.items.length) {
      sec(C, r++, k++, "견적 (고객 제안)");
      const ES = [[4, 6], [7, 7], [8, 8], [9, 9], [10, 10]];
      header(C, r++, [[2, 3], ...ES], ["구분", "항목 (제안 직무 · 등급)", "견적 MM · 수량", "단가", "금액", "공급가 대비"]);
      const I = row => A(9, row), later = [], subRefs = [], toSupply = (row, v) => { const x = F("", ratio(v, est.supply_total)); later.push(t => { x.f = DIV(I(row), t); }); return x; };
      let mmRange = null;
      const group = (label, rows, subLabel, subAmt) => {
        if (!rows.length) return;
        const r0 = r;
        rows.forEach(x => { const ri = r; line(C, r++, ES, [[x[0], S.text], [x[1], x[3] ? S.mm : S.int], [x[2], S.won], [x[4], S.won], [toSupply(ri, x[4]), S.pct]]); });
        if (rows[0][3]) mmRange = [r0, r - 1];
        const rs = r;
        subRefs.push(I(rs));
        line(C, r++, ES, [[subLabel, sub(S.center)], ["", sub(S.center)], ["", sub(S.center)], [F(SUM(9, r0, rs - 1), subAmt), sub(S.won)], [toSupply(rs, subAmt), sub(S.pct)]]);
        C.box(r0, 2, r - 1, 3, label, sub(S.center));
      };
      group("인건비", est.labor.map(l => [`${l.role || "?"} · ${l.level || "?"}`, l.mm, l.applied_rate, true, l.amount]), "인건비 소계", est.labor_total);
      group("기타 항목", est.items.map(it => [it.item_name || "", it.qty, it.unit_price, false, it.amount]), "기타 소계", est.items_total);
      let totalF = PLUS(subRefs);
      if (est.discount || est.truncation) {
        const parts = [I(r)];
        line(C, r++, [[2, 8], [9, 9], [10, 10]], [["합계 (인건비 + 기타)", sub(S.center)], [F(PLUS(subRefs), est.subtotal), sub(S.won)], ["", sub(S.center)]]);
        if (est.discount) { parts.push(I(r)); line(C, r++, [[2, 8], [9, 9], [10, 10]], [[`할인 ${est.discount_rate}%${(est.stages[est.apply_stage].groups || []).filter(g => g.rate).length > 1 ? " (근무지별)" : ""}`, S.center], [-est.discount, S.won], ["", S.center]]); }
        if (est.truncation) { parts.push(I(r)); line(C, r++, [[2, 8], [9, 9], [10, 10]], [[`절사 (${est.round_unit.toLocaleString("ko-KR")}원 단위)`, S.center], [-est.truncation, S.won], ["", S.center]]); }
        totalF = PLUS(parts);
      }
      const rT = r;
      later.forEach(fn => fn(I(rT)));
      line(C, r++, [[2, 6], [7, 7], [8, 8], [9, 9], [10, 10]], [["견적 금액", tot(S.center)], [F(mmRange ? SUM(7, mmRange[0], mmRange[1]) : "0", pyRound(est.labor.reduce((a, l) => a + l.mm, 0), 2)), tot(S.mm)], ["", tot(S.center)], [F(totalF, est.supply_total), tot(S.won)], [F(DIV(I(rT), I(rT)), est.supply_total ? 1 : 0), tot(S.pct)]]);
      C.box(r, 2, r, 10, `계약 매출 ${Math.round(rev).toLocaleString("ko-KR")}원 · 견적 대비 ${est.supply_total ? (ratio(rev, est.supply_total) * 100).toFixed(1) : "-"}%${est.applied_to_revenue ? " (견적을 매출에 적용)" : ""}`, S.note); r++;
      r++;
    }

    // Ⅳ. 분할계약: 회차 B:C · 기간 D · 매출 E · 원가 F · 내부 G · 외주 H · 경비 I · 이익률 J
    if (c.phases.length) {
      sec(C, r++, k++, PC.Model.isAdvance(p) ? "분할계약 현황 (선투자 — 회차 매출은 예상 · 미계약)" : "분할계약 현황 (고객 분할계약)");
      const PS = [[2, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10]];
      header(C, r++, PS, ["회차", "기간", "회차 매출", "회차 원가", "내부 인건비", "외주 인건비", "경비", "이익률"]);
      const p0 = r;
      c.phases.forEach(ph => line(C, r++, PS, [[ph.title + (ph.overridden ? " *" : ""), S.text], [`${ph.start_ym.replace("-", ".")}~${ph.end_ym.slice(2).replace("-", ".")}`, S.center], [ph.revenue, S.won], [ph.cost, S.won], [ph.internal_labor, S.won], [ph.external_labor, S.won], [ph.expense, S.won], [ph.margin_rate / 100, good(S.pct, ph.margin_rate >= s.hurdle_rate)]]));
      const sum = f => pyRound(c.phases.reduce((a, ph) => a + num(ph[f]), 0), 2);
      const pt = r, colSum = (col, f) => [F(SUM(col, p0, pt - 1), sum(f)), tot(S.won)];
      line(C, r++, PS, [["합계", tot(S.center)], ["", tot(S.center)], colSum(5, "revenue"), colSum(6, "cost"), colSum(7, "internal_labor"), colSum(8, "external_labor"), colSum(9, "expense"), [F(DIV(`${A(5, pt)}-${A(6, pt)}`, A(5, pt)), ratio(sum("revenue") - sum("cost"), sum("revenue"))), tot(S.pct)]]);
      if (c.phases.some(ph => ph.overridden)) C.box(r++, 2, r - 1, 10, "* 별도 원가를 넣은 회차 — 내부 · 외주 · 경비는 계산한 금액", S.note);
      r++;
    }

    // Ⅴ. 인력 투입: 구분 B:C · 인원 D · 총 MM E · MM 비중 F · 인건비 G:H · 금액 비중 I · 평균 단가 J
    const by = multi ? "dept" : "area";
    const ss = PC.Calc.staffStats(c, { by, settings: st });
    if (ss.rows.length) {
      sec(C, r++, k++, `인력 투입 (${multi ? "부서" : "영역"}별)`);
      const IS = [[2, 3], [4, 4], [5, 5], [6, 6], [7, 8], [9, 9], [10, 10]];
      header(C, r++, IS, [multi ? "부서" : "영역", "인원", "총 MM", "MM 비중", "인건비", "금액 비중", "MM당 단가"]);
      const s0 = r, st0 = r + ss.rows.length, E = row => A(5, row), Gc = row => A(7, row);
      const unit = (row, cst, mm, stl) => [mm ? F(`ROUND(${Gc(row)}/${E(row)},0)`, Math.round(cst / mm)) : "", stl];
      ss.rows.forEach(g => { const ri = r; line(C, r++, IS, [[g.key, S.center], [g.people, S.int], [g.total_mm, S.mm], [F(DIV(E(ri), E(st0)), ratio(g.total_mm, ss.total.total_mm)), S.pct], [g.cost, S.won], [F(DIV(Gc(ri), Gc(st0)), ratio(g.cost, ss.total.cost)), S.pct], unit(ri, g.cost, g.total_mm, S.won)]); });
      line(C, r++, IS, [["합계", tot(S.center)], [ss.total.people, tot(S.int)], [F(SUM(5, s0, st0 - 1), ss.total.total_mm), tot(S.mm)], [F(DIV(E(st0), E(st0)), ss.total.total_mm ? 1 : 0), tot(S.pct)], [F(SUM(7, s0, st0 - 1), ss.total.cost), tot(S.won)], [F(DIV(Gc(st0), Gc(st0)), ss.total.cost ? 1 : 0), tot(S.pct)], unit(st0, ss.total.cost, ss.total.total_mm, tot(S.won))]);
      r++;
    }

    // Ⅵ. 부서별 손익 (부서 2개 이상): 부서 B:C · 매출 D · 내부 E · 외주 F · 경비 G · 원가 H · 이익 I · 이익률 J
    if (multi) {
      const ds = PC.Calc.deptSummary(p, c);
      sec(C, r++, k++, "부서별 손익");
      const DS = [[2, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10]];
      header(C, r++, DS, ["부서", "매출", "내부 인건비", "외주 인건비", "경비", "원가 합", "이익", "이익률"]);
      const d0 = r, dt = r + ds.rows.length;
      // 부서 줄: 원가 합 = 내부 + 외주 + 경비, 이익 = 매출 − 원가, 이익률 = 이익 ÷ 매출 / 합계 줄: 열마다 SUM
      const dl = (g, t) => {
        const ri = r, w = t ? tot(S.won) : S.won, v = (col, x) => (t ? F(SUM(col, d0, dt - 1), x) : x);
        line(C, r++, DS, [[g.dept, t ? tot(S.center) : S.center], [v(4, g.revenue), w], [v(5, g.internal_labor), w], [v(6, g.external_labor), w], [v(7, pyRound(g.overhead + g.expense + g.common, 2)), w],
          [t ? v(8, g.cost) : F(`${A(5, ri)}+${A(6, ri)}+${A(7, ri)}`, g.cost), w], [t ? v(9, g.profit) : F(`${A(4, ri)}-${A(8, ri)}`, g.profit), w],
          [F(DIV(A(9, ri), A(4, ri)), ratio(g.profit, g.revenue)), t ? tot(S.pct) : good(S.pct, g.margin_rate >= s.hurdle_rate)]]);
      };
      ds.rows.forEach(g => dl(g));
      dl(Object.assign({ dept: "합계 (통합)" }, ds.total), true);
      C.box(r, 2, r, 10, `경비 = 인비례 + 직접 경비 + 공통경비 배분(${(PC.Calc.DEPT_BASIS.find(x => x.v === ds.basis) || {}).t || ""}) · 회차별은 04_부서별손익 시트`, S.note); r++;
    }
    return C.sheet("01_통합보고", { cols: [2, 14, 13, 13, 13, 14, 13, 13, 13, 13].map((w, i) => (i === 0 ? { w } : w)), freeze: false, page: { fitWidth: true } });
  }

  // ---------------- 02_항목별상세 ----------------
  const MODE = PC.DIST_MODE_LABEL || { equal_total: "총액 균등", fill_all: "매달 같은 금액", manual: "월별 직접", pct_revenue: "매출 비율 (%)", pct_cost: "직접원가 비율 (%)" };
  function detailSheet(p, c) {
    const C = Canvas(), months = c.months, d = c.details, b = c.summary.breakdown;
    const M0 = 11, last = M0 + months.length - 1;   // B~J: 성명 · 역할 · 영역 · 시스템 · 직급(업체 · 기술등급) · 제안 · 월 단가 · 총 MM · 금액, K 부터 달
    heading(C, Math.max(last, 10), "원가 항목별 상세", p);
    let r = 5, k = 0;
    const mHead = months.map(m => `${m.slice(2, 4)}.${m.slice(5)}`);
    const monthSpans = months.map((m, i) => [M0 + i, M0 + i]);
    const FRONT = [[2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10]];

    // 사람 줄: 총 MM = 달 MM 의 SUM, 인건비는 값 (달마다 단가가 다를 수 있음) / MM 합계 · 월 인건비 합계: SUM. 달별 인건비는 값
    const labor = (title, rows, kind) => {
      sec(C, r++, k++, title);
      header(C, r++, [...FRONT, ...monthSpans], ["성명", "역할", "영역", "시스템", kind === "internal" ? "직급" : "업체 · 기술등급", "제안 직무 · 등급", "월 단가", "총 MM", "인건비", ...mHead]);
      const r0 = r;
      rows.forEach(x => { const ri = r; line(C, r++, [...FRONT, ...monthSpans], [[x.name || "", S.text], [x.role || "", S.text], [x.area || "", S.center], [x.system || "", S.center],
        [kind === "internal" ? x.grade || "" : `${x.vendor || ""} ${x.grade || ""}`.trim(), S.center], [x.prop_role ? `${x.prop_role} ${x.prop_level || ""}` : "", S.center],
        [months.length ? x.calc[months[0]].rate : "", S.won], [F(SUMR(M0, last, ri), x.total_mm), sub(S.mm)], [x.total_cost, sub(S.won)], ...months.map(m => [x.calc[m].mm, S.mm])]); });
      const r1 = r - 1;
      const sumM = (f, m) => pyRound(rows.reduce((a, x) => a + num(x.calc[m][f]), 0), 2);
      const total = pyRound(rows.reduce((a, x) => a + num(x.total_cost), 0), 2), tmm = pyRound(rows.reduce((a, x) => a + num(x.total_mm), 0), 2);
      line(C, r++, [[2, 8], [9, 9], [10, 10], ...monthSpans], [["MM 합계", sub(S.center)], [F(SUM(9, r0, r1), tmm), sub(S.mm)], ["", sub(S.won)], ...months.map((m, i) => [F(SUM(M0 + i, r0, r1), sumM("mm", m)), sub(S.mm)])]);
      const ot = kind === "internal" && b.ot_cost ? d.ot_monthly || {} : null;   // OT비용 (프로젝트 전체 · 내부 인건비)
      const rOt = r;
      if (ot) line(C, r++, [[2, 8], [9, 9], [10, 10], ...monthSpans], [["OT비용 (프로젝트 전체)", S.center], ["", S.won], [b.ot_cost, sub(S.won)], ...months.map(m => [num(ot[m]), S.won])]);
      const rLab = r;
      line(C, r++, [[2, 8], [9, 9], [10, 10], ...monthSpans], [["월 인건비", tot(S.center)], ["", tot(S.won)], [F(SUM(10, r0, r1) + (ot ? `+${A(10, rOt)}` : ""), pyRound(total + (ot ? b.ot_cost : 0), 2)), tot(S.won)], ...months.map(m => [pyRound(sumM("cost", m) + (ot ? num(ot[m]) : 0), 2), tot(S.won)])]);
      r++;
      return rLab;
    };
    const rInt = labor("내부 인력 투입 · 인건비", d.internal_labor, "internal");
    const rExt = labor("외주 인력 투입 · 인건비", d.external_labor, "external");

    sec(C, r++, k++, "재료비 · 경비 (일반 · 인비례 · 기타)");
    const ES = [[2, 2], [3, 5], [6, 7], [8, 8], [9, 9], [10, 10], ...monthSpans];
    header(C, r++, ES, ["구분", "계정 · 항목", "분배 방식", "기준 금액", "", "금액", ...mHead]);
    const exp = [
      ...(d.materials || []).map(x => ["재료비", `${x.category || ""} ${x.content || ""}`.trim(), MODE[x.dist_mode || "equal_total"] || "총액 균등", (x.dist_mode === "manual") ? "" : num(x.amount), x.calc_monthly, x.total_cost]),
      ...d.general_expenses.map(e => ["일반경비", e.name, MODE[e.dist_mode] || "", (e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost") ? `${num(e.rate_input)}%` : e.dist_mode === "fill_all" ? num(e.unit_input) : e.dist_mode === "manual" ? "" : num(e.total_input), e.calc_monthly, e.total_cost]),
      ...(d.mm_overheads || []).map(o => [o.category === "mm_internal" ? "인비례 (내부)" : "인비례 (외주)", o.account, "MM × 기준금액", o.unit_amount, o.calc_monthly, o.total_cost]),
      ...d.custom_costs.map(e => ["기타경비", e.name, MODE[e.dist_mode] || "", (e.dist_mode === "pct_revenue" || e.dist_mode === "pct_cost") ? `${num(e.rate_input)}%` : e.dist_mode === "fill_all" ? num(e.unit_input) : e.dist_mode === "manual" ? "" : num(e.total_input), e.calc_monthly, e.total_cost])
    ];
    const e0 = r;
    exp.forEach(([g, name, mode, basev, monthly, total]) => { const ri = r; line(C, r++, ES, [[g, S.center], [name || "", S.text], [mode, S.center], [basev, S.won], ["", S.center], [F(SUMR(M0, last, ri), total), sub(S.won)], ...months.map(m => [monthly[m], S.won])]); });
    const e1 = r - 1;
    const expTotal = pyRound((b.material || 0) + b.general_expense + b.internal_overhead + b.external_overhead + b.custom_cost, 2);   // 재료비 + 경비
    const expM = m => pyRound(exp.reduce((a, x) => a + num(x[4][m]), 0), 2);
    const rExp = r;
    line(C, r++, [[2, 9], [10, 10], ...monthSpans], [["재료비 · 경비 합계", tot(S.center)], [F(SUM(10, e0, e1), expTotal), tot(S.won)], ...months.map((m, i) => [F(SUM(M0 + i, e0, e1), expM(m)), tot(S.won)])]);
    r++;

    sec(C, r++, k++, "달별 원가 합계");
    header(C, r++, [[2, 9], [10, 10], ...monthSpans], ["구분", "합계", ...mHead]);
    const lab = (list, m) => pyRound(list.reduce((a, x) => a + num(x.calc[m].cost), 0), 2);
    const otM = m => num((d.ot_monthly || {})[m]);
    const monthTotal = m => pyRound(lab(d.internal_labor, m) + otM(m) + lab(d.external_labor, m) + expM(m), 2);
    // 위 표의 합계 줄을 가리킴 → 월 원가 합계 = 세 줄의 합, 누적 = 앞 달 누적 + 이 달
    const k0 = r;
    [["내부 인건비 (OT 포함)", m => pyRound(lab(d.internal_labor, m) + otM(m), 2), b.internal_labor, rInt], ["외주 인건비", m => lab(d.external_labor, m), b.external_labor, rExt], ["재료비 · 경비", expM, expTotal, rExp]]
      .forEach(([name, f, t, src]) => line(C, r++, [[2, 9], [10, 10], ...monthSpans], [[name, S.center], [F(A(10, src), t), sub(S.won)], ...months.map((m, i) => [F(A(M0 + i, src), f(m)), S.won])]));
    const rT = r, three = col => `${A(col, k0)}+${A(col, k0 + 1)}+${A(col, k0 + 2)}`;
    line(C, r++, [[2, 9], [10, 10], ...monthSpans], [["월 원가 합계", tot(S.center)], [F(three(10), c.summary.total_cost), tot(S.won)], ...months.map((m, i) => [F(three(M0 + i), monthTotal(m)), tot(S.won)])]);
    let cum = 0;
    const rC = r;
    line(C, r++, [[2, 9], [10, 10], ...monthSpans], [["누적 원가", sub(S.center)], ["", sub(S.won)], ...months.map((m, i) => { cum = pyRound(cum + monthTotal(m), 2); return [F(i ? `${A(M0 + i - 1, rC)}+${A(M0 + i, rT)}` : A(M0, rT), cum), sub(S.won)]; })]);
    return C.sheet("02_항목별상세", { cols: [{ w: 2 }, 12, 11, 10, 11, 13, 14, 11, 8, 13, ...months.map(() => 11)], freeze: { x: 10 }, page: { landscape: true, fitWidth: true } });
  }

  // ---------------- 03_투입현황 ----------------
  function staffSheet(p, c) {
    const C = Canvas(), months = c.months, st = p.settings || {}, multi = PC.Model.multiDept(p);
    const M0 = 4, cEnd = M0 + months.length;   // B 구분 · C 인원 · D~ 달 · 총 MM · MM 비중 · 인건비 · 금액 비중
    heading(C, cEnd + 3, "인력 투입 현황", p);
    let r = 5, k = 0;
    const mHead = months.map(m => `${m.slice(2, 4)}.${m.slice(5)}`);
    const SP = [[2, 2], [3, 3], ...months.map((m, i) => [M0 + i, M0 + i]), [cEnd, cEnd], [cEnd + 1, cEnd + 1], [cEnd + 2, cEnd + 2], [cEnd + 3, cEnd + 3]];
    (multi ? [["dept", "부서"]] : []).concat([["area", "영역"], ["system", "시스템"], ["grade", "직급 · 기술등급"], ["proposal", "제안 직무 · 등급"], ["vendor", "업체 (내부 / 외주업체)"], ["role", "역할"]]).forEach(([by, title]) => {
      const ss = PC.Calc.staffStats(c, { by, settings: st });
      if (!ss.rows.length) return;
      sec(C, r++, k++, `${title}별`);
      header(C, r++, SP, ["구분", "인원", ...mHead, "총 MM", "MM 비중", "인건비", "금액 비중"]);
      // 구분 줄: 총 MM = 달 MM 의 SUM, 비중 = 합계 줄 대비 / 합계 줄: 열마다 SUM (인원은 사람 수라 값)
      const s0 = r, st0 = r + ss.rows.length, mmC = cEnd, costC = cEnd + 2;
      const share = (col, row, v, t) => F(DIV(A(col, row), A(col, st0)), ratio(v, t));
      ss.rows.forEach(g => { const ri = r; line(C, r++, SP, [[g.key, S.center], [g.people, S.int], ...months.map(m => [g.mm[m], S.mm]), [F(SUMR(M0, cEnd - 1, ri), g.total_mm), S.mm], [share(mmC, ri, g.total_mm, ss.total.total_mm), S.pct], [g.cost, S.won], [share(costC, ri, g.cost, ss.total.cost), S.pct]]); });
      line(C, r++, SP, [["합계", tot(S.center)], [ss.total.people, tot(S.int)], ...months.map((m, i) => [F(SUM(M0 + i, s0, st0 - 1), ss.total.mm[m]), tot(S.mm)]), [F(SUM(mmC, s0, st0 - 1), ss.total.total_mm), tot(S.mm)], [share(mmC, st0, ss.total.total_mm, ss.total.total_mm), tot(S.pct)], [F(SUM(costC, s0, st0 - 1), ss.total.cost), tot(S.won)], [share(costC, st0, ss.total.cost, ss.total.cost), tot(S.pct)]]);
      r++;
    });
    return C.sheet("03_투입현황", { cols: [{ w: 2 }, 16, 7, ...months.map(() => 8.5), 9, 9, 14, 9], freeze: { x: 3 }, page: { landscape: true, fitWidth: true } });
  }

  // ---------------- 04_부서별손익 (부서 2개 이상) ----------------
  function deptSheet(p, c) {
    const C = Canvas();
    heading(C, 13, "부서별 손익", p);
    let r = 5, k = 0;
    const SP = [[2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10], [11, 11], [12, 12], [13, 13]];
    const table = (title, ds, totalLabel, extra) => {
      sec(C, r++, k++, title);
      if (extra) { C.box(r, 2, r, 13, extra, S.note); r++; }
      header(C, r++, SP, ["부서", "매출", "내부 인건비", "외주 인건비", "인비례 경비", "직접 경비", "공통경비 배분", "원가 합", "이익", "이익률", "MM", "인원"]);
      // 부서 줄: 원가 합 = 내부 ~ 공통경비 배분의 SUM, 이익 = 매출 − 원가 합, 이익률 = 이익 ÷ 매출 / 합계 줄: 열마다 SUM (인원은 값)
      const d0 = r, dt = r + ds.rows.length;
      const dl = (g, t) => {
        const ri = r, f = x => (t ? tot(x) : x), v = (col, x) => (t ? F(SUM(col, d0, dt - 1), x) : x);
        line(C, r++, SP, [[g.dept, f(S.center)], [v(3, g.revenue), f(S.won)], [v(4, g.internal_labor), f(S.won)], [v(5, g.external_labor), f(S.won)], [v(6, g.overhead), f(S.won)], [v(7, g.expense), f(S.won)], [v(8, g.common), f(S.won)],
          [t ? v(9, g.cost) : F(SUMR(4, 8, ri), g.cost), f(S.won)], [t ? v(10, g.profit) : F(`${A(3, ri)}-${A(9, ri)}`, g.profit), f(S.won)],
          [F(DIV(A(10, ri), A(3, ri)), ratio(g.profit, g.revenue)), t ? f(S.pct) : good(S.pct, g.margin_rate >= c.summary.hurdle_rate)], [v(12, g.mm), f(S.mm)], [g.people, f(S.int)]]);
      };
      ds.rows.forEach(g => dl(g));
      dl(Object.assign({ dept: totalLabel }, ds.total), true);
      if (ds.revenue_gap) { C.box(r, 2, r, 13, `부서 매출 합이 ${totalLabel === "합계 (통합)" ? "계약" : "회차"} 매출보다 ${Math.abs(ds.revenue_gap).toLocaleString("ko-KR")}원 ${ds.revenue_gap > 0 ? "적음" : "많음"}`, good(S.note, false)); r++; }
      r++;
    };
    const ds = PC.Calc.deptSummary(p, c);
    table("전체 기간", ds, "합계 (통합)", `공통경비 ${Math.round(ds.common).toLocaleString("ko-KR")}원은 ${(PC.Calc.DEPT_BASIS.find(x => x.v === ds.basis) || {}).t || ""}로 나눔`);
    PC.Calc.phaseDeptSummary(p, c).forEach(pr => table(`${pr.phase.title} (${pr.phase.start_ym} ~ ${pr.phase.end_ym})`, pr, "회차 합계", `회차 매출 ${pr.phase.revenue.toLocaleString("ko-KR")}원${pr.overridden ? " · 별도 원가를 부서 비율대로 맞춤" : ""}`));
    return C.sheet("04_부서별손익", { cols: [{ w: 2 }, 14, 14, 13, 13, 12, 12, 13, 14, 14, 9, 8, 7], freeze: false, page: { landscape: true, fitWidth: true } });
  }

  // 05_버전변경: 기준선 버전(없으면 마지막 버전) → 지금 자료의 투입 계획 변경 — 버전 탭 [인력 변경]과 같은 계산 (Calc.compareStaffPlans)
  function planSheet(p, c) {
    const list = p.versions || [], v = list.find(x => x.is_baseline) || list[list.length - 1];
    if (!v || !v.data) return null;
    const cA = PC.Calc.calculateProjectCost(PC.Model.normalize(PC.clone(v.data), p.settings), p.settings);
    const r0 = PC.Calc.compareStaffPlans(cA, c), notes = p.change_notes || {};
    const C = Canvas();
    heading(C, 13, "버전 변경 내역", p);
    let r = 5, k = 0;
    const h = r0.head;
    C.box(r, 2, r, 13, `기준 V${v.no}. ${v.name || ""} (${v.saved_at || ""}) → 지금 자료 · ${h.same_revenue ? "계약 내 계획 변경 (계약 매출 같음)" : `계약 매출 ${Math.round(h.revenue_a).toLocaleString("ko-KR")} → ${Math.round(h.revenue_b).toLocaleString("ko-KR")}원`} · 이익률 ${h.margin_a.toFixed(1)}% → ${h.margin_b.toFixed(1)}%`, S.note); r += 2;
    // Ⅰ 변경 요약: 원인별 인건비 차이 — 합계는 SUM, 비중은 그 줄 ÷ 합계
    sec(C, r++, k++, "변경 요약 (인건비 차이를 원인별로 나눔 — 한 사람이 여러 유형에 들 수 있음)");
    const SP1 = [[2, 4], [5, 6], [7, 8], [9, 11], [12, 13]];
    header(C, r++, SP1, ["변경 유형", "인원", "MM 차이", "인건비 차이", "비중"]);
    const rows = r0.summary.filter(x => x.cost !== null), r1 = r, rt = r + rows.length;
    rows.forEach(x => { const ri = r; line(C, r++, SP1, [[x.label, S.text], [x.count, S.int], [x.mm, S.mm], [x.cost, S.won], [F(DIV(A(9, ri), A(9, rt)), ratio(x.cost, r0.total.cost)), S.pct]]); });
    const role = r0.summary.find(x => x.id === "role");
    line(C, r++, SP1, [["합계 (B − A)", tot(S.text)], [r0.total.count, tot(S.int)], [F(SUM(7, r1, rt - 1), r0.total.mm), tot(S.mm)], [F(SUM(9, r1, rt - 1), r0.total.cost), tot(S.won)], [F(DIV(A(9, rt), A(9, rt)), r0.total.cost ? 1 : 0), tot(S.pct)]]);
    if (role && role.count) C.box(r++, 2, r - 1, 13, `역할 · 소속이 바뀐 인력 ${role.count}명 (금액은 위 원인에 포함)`, S.note);
    r++;
    // Ⅱ 인력 변경: 바뀐 사람만
    sec(C, r++, k++, "인력 변경");
    const SP2 = [[2, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10], [11, 11], [12, 12], [13, 13]];
    header(C, r++, SP2, ["변경", "구분", "성명", "역할 · 영역", "등급", "기간 (A)", "기간 (B)", "MM (A)", "MM (B)", "MM 차이", "인건비 차이", "변경 사유"]);
    const per = x => (x && x.start ? `${x.start}~${x.end}` : "-");
    const ty = e => e.types.map(t => (PC.Calc.PLAN_TYPES.find(y => y.id === t) || {}).label.replace(/ \(.*\)$/, "") + (t === "replace" && e.auto ? "(추정)" : "")).join(", ");
    r0.entries.filter(e => e.types.length).forEach(e => {
      const ri = r, a = e.a, b = e.b, s0 = b || a;
      const name = e.types.includes("replace") ? `${a.name} → ${b.name}` : s0.name;
      const note = notes[e.key] || "";
      line(C, r++, SP2, [[ty(e), S.text], [s0.kind, S.center], [name, S.text], [[s0.role, s0.area].filter(Boolean).join(" · "), S.text], [a && b && a.grade !== b.grade ? `${a.grade} → ${b.grade}` : s0.grade, S.center],
        [per(a), S.center], [per(b), S.center], [a ? a.total_mm : 0, S.mm], [b ? b.total_mm : 0, S.mm], [F(`${A(10, ri)}-${A(9, ri)}`, e.d_mm), S.mm], [e.d_cost, S.won], [note, S.wrapTop]]);
      if (note) C.ht(ri, textHeight(note, 24));
    });
    if (!r0.total.count) C.box(r++, 2, r - 1, 13, "바뀐 인력이 없습니다.", S.note);
    return C.sheet("05_버전변경", { cols: [{ w: 2 }, 16, 7, 18, 18, 8, 14, 14, 9, 9, 9, 14, 24], freeze: false, page: { landscape: true, fitWidth: true } });
  }

  function sheets(project, calc) {
    return [summarySheet(project, calc), detailSheet(project, calc), staffSheet(project, calc), ...(PC.Model.multiDept(project) ? [deptSheet(project, calc)] : []), planSheet(project, calc)].filter(Boolean);
  }

  // 수식 검증: 시트의 수식을 직접 계산(Formula.evaluate)해 화면 값(F 의 v)과 비교
  //  같음 = 표시 단위의 반 이내 (원 0.5 · MM 0.005 · 0.0% 는 0.0005 · 0.00% 는 0.00005) — 원 단위로 보면 같은 값
  //  → { total, failed: [{ sheet, ref, f, want, got }], problems }
  const tolOf = st => { const f = (st && st.fmt) || ""; return (f === FMT.mm ? 0.005 : f === FMT.pct ? 0.0005 : f === FMT.pct2 ? 0.00005 : 0.5) + 1e-9; };
  function check(list) {
    const book = {}, want = [];
    list.forEach(sh => {
      const cells = book[sh.name] = {};
      (sh.rows || []).forEach((row, ri) => ((row && row.cells) || []).forEach((c, ci) => {
        if (!c) return;
        const ref = PC.Xlsx.colName(ci) + (ri + 1);
        if (c.f) { cells[ref] = { f: c.f, v: null }; want.push({ sheet: sh.name, ref, f: c.f, want: c.v, tol: tolOf(c.s) }); }
        else if (c.v !== "" && c.v !== undefined && c.v !== null) cells[ref] = { v: c.v };
      }));
    });
    const ev = PC.Formula.evaluate(book);
    const failed = want.filter(x => { const got = (ev.values[x.sheet] || {})[x.ref]; x.got = typeof got === "number" ? got : got && got.v !== undefined ? got.v : got; return !(typeof got === "number" && typeof x.want === "number" && Math.abs(got - x.want) <= x.tol); });
    return { total: want.length, failed, problems: ev.problems };
  }

  PC.Report = { sheets, check };
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Report;
})(typeof window !== "undefined" ? window : globalThis);
