// =============================================================================
// 버전 비교 [인력 변경] — 투입 계획이 버전 사이에 어떻게 바뀌었나 (js/views/plan-diff.js)
//  계산은 PC.Calc.compareStaffPlans (짝짓기 · 변경 유형 · 원인별 인건비 차이), 여기는 그리기만
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { esc, won, num, mmFmt } = PC;
  const V = PC._V;
  const { args, foldChip, inp, sel, subHead, empty } = V;

  const SHORT = { mm: "공수", period: "기간", rate: "단가", replace: "대체", new: "신규", out: "철수", role: "역할 · 소속" };
  const GANTT_MAX = 200;   // 겹쳐 보기는 앞 200명까지 (표가 너무 길어지지 않게)
  const ym2 = ym => (ym ? `${ym.slice(2, 4)}.${ym.slice(5, 7)}` : "");
  const period = s => (s && s.start ? `${ym2(s.start)}~${ym2(s.end)}` : "-");
  const sgn = (v, f) => (Math.abs(num(v)) < 0.005 ? "-" : `${v > 0 ? "+" : ""}${f(v)}`);
  const costCls = v => (Math.abs(num(v)) < 1 ? "muted" : v > 0 ? "up-bad" : "up-good");
  const shiftTxt = (n, what) => (n ? `${what} ${n > 0 ? "+" : ""}${n}개월` : "");
  const sideName = s => (s ? esc(s.name || s.staff_id || "-") : "-");

  function headLine(r) {
    const h = r.head, dm = h.margin_b - h.margin_a;
    const rev = h.same_revenue
      ? `<span class="tag">계약 내 계획 변경</span><span>계약 매출 ${won(h.revenue_b)} (변동 없음)</span>`
      : `<span class="tag warn">매출 변경</span><span>계약 매출 ${won(h.revenue_a)} → ${won(h.revenue_b)} (${sgn(h.revenue_b - h.revenue_a, won)})</span>`;
    return `<div class="plan-head">${rev}<span>이익률 ${h.margin_a.toFixed(1)}% → ${h.margin_b.toFixed(1)}% (${sgn(dm, v => `${v.toFixed(1)}%p`)})</span>
      <span>인건비 <b class="${costCls(r.total.cost)}">${sgn(r.total.cost, won)}</b></span><span>총 MM ${sgn(r.total.mm, mmFmt)}</span></div>`;
  }

  function summaryTable(r, filter) {
    const base = Math.abs(r.total.cost) >= 1 ? r.total.cost : 0;
    const rows = r.summary.map(x => {
      const on = filter === x.id, share = x.cost === null || !base || Math.abs(x.cost) < 1 ? "" : `${(x.cost / base * 100).toFixed(0)}%`;
      return `<tr class="plan-sum-row${on ? " on" : ""}${x.count ? "" : " zero"}" data-act="setPlanFilter" data-args="${args(x.id)}">
        <td class="l"><button type="button" class="plan-type-btn" data-act="setPlanFilter" data-args="${args(x.id)}" aria-pressed="${on}">${esc(x.label)}</button></td>
        <td class="num">${x.count ? `${x.count}명` : "-"}</td><td class="num">${x.mm === null ? "–" : sgn(x.mm, mmFmt)}</td>
        <td class="num ${x.cost === null ? "muted" : costCls(x.cost)}">${x.cost === null ? "–" : sgn(x.cost, won)}</td><td class="num">${share || "–"}</td></tr>`;
    }).join("");
    return `<div class="tbl-wrap"><table class="plan-sum"><thead><tr><th class="l">변경 유형</th><th>인원</th><th>MM 차이</th><th>인건비 차이</th><th>비중</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr class="total"><td class="l">합계 (B − A) · 바뀐 인력</td><td class="num">${r.total.count}명</td><td class="num">${sgn(r.total.mm, mmFmt)}</td>
      <td class="num ${costCls(r.total.cost)}">${sgn(r.total.cost, won)}</td><td class="num">${base ? "100%" : "–"}</td></tr></tfoot></table></div>`;
  }

  // 한 사람의 달별 MM (A · B 두 줄, 바뀐 달 표시)
  function monthDetail(e, cols) {
    const all = Object.keys((e.a && e.a.mm) || {}).concat(Object.keys((e.b && e.b.mm) || {})).sort();
    if (!all.length) return `<tr class="plan-detail"><td colspan="${cols}" class="muted">투입 MM 이 없습니다.</td></tr>`;
    const ms = PC.monthRange ? PC.monthRange(all[0], all[all.length - 1]) : all;
    const v = (s, m) => num(s && s.mm[m]);
    const cell = (s, m) => { const x = v(s, m); return `<td class="num${v(e.a, m) !== v(e.b, m) ? " plan-chg" : ""}">${x ? mmFmt(x) : ""}</td>`; };
    return `<tr class="plan-detail"><td colspan="${cols}"><div class="tbl-wrap"><table class="plan-months"><thead><tr><th></th>${ms.map(m => `<th>${ym2(m)}</th>`).join("")}<th>합계</th></tr></thead><tbody>
      <tr><th class="l">A</th>${ms.map(m => cell(e.a, m)).join("")}<td class="num">${mmFmt(e.a ? e.a.total_mm : 0)}</td></tr>
      <tr><th class="l">B</th>${ms.map(m => cell(e.b, m)).join("")}<td class="num">${mmFmt(e.b ? e.b.total_mm : 0)}</td></tr></tbody></table></div></td></tr>`;
  }

  function staffTable(p, r, st, live, notesB) {
    const filter = st.filter || "", open = st.open || {};
    const list = r.entries.filter(e => (filter ? e.types.includes(filter) : (st.all || e.types.length)));
    const notes = live ? (p.change_notes || {}) : (notesB || {});
    const outs = r.entries.filter(e => e.a && (e.types.includes("out") || e.types.includes("replace")));
    const repOpts = [{ v: "", t: "자동" }, { v: "none", t: "대체 아님" }].concat(outs.map(e => ({ v: e.a.staff_id, t: `${e.a.name} (${e.a.staff_id}) ~${ym2(e.a.end)}` })));
    const COLS = 11;
    const body = list.map(e => {
      const a = e.a, b = e.b, isOpen = !!open[e.key];
      const tags = e.types.map(ty => `<span class="tag">${SHORT[ty]}${ty === "replace" && e.auto ? " (추정)" : ""}${ty === "replace" && e.cross ? ` · ${esc(a.kind)}→${esc(b.kind)}` : ""}</span>`).join("") || `<span class="muted">변경 없음</span>`;
      const name = e.types.includes("replace") ? `${sideName(a)} → ${sideName(b)}` : sideName(b || a);
      const roleTxt = e.role_changes.length ? e.role_changes.map(x => `${esc(x.label)} ${esc(x.a || "-")} → ${esc(x.b || "-")}`).join("<br>") : esc([(b || a).role, (b || a).area].filter(Boolean).join(" · "));
      const grade = a && b && a.grade !== b.grade ? `${esc(a.grade || "-")} → ${esc(b.grade || "-")}` : esc((b || a).grade);
      const per = a && b && (a.start !== b.start || a.end !== b.end)
        ? `${period(a)} → ${period(b)}<div class="muted">${[shiftTxt(e.start_shift, "착수"), shiftTxt(e.end_shift, "종료")].filter(Boolean).join(" · ")}</div>` : period(b || a);
      const canRep = live && b && (e.types.includes("new") || e.types.includes("replace"));
      const rep = canRep ? sel(`${b.list}.${b.idx}.replaces`, b.replaces || "", repOpts, { label: "대체 대상", cls: "s-md" }) : "";
      const note = live ? inp(`change_notes.${e.key}`, notes[e.key] || "", { cls: "w-xl", ph: "변경 사유", label: "변경 사유" }) : esc(notes[e.key] || "");
      return `<tr${isOpen ? ` class="open"` : ""}><td class="c"><button type="button" class="btn icon-only sm" data-act="togglePlanRow" data-args="${args(e.key)}" aria-expanded="${isOpen}" aria-label="달별 MM 보기">${PC.icon(isOpen ? "chevDown" : "chevRight", "ic-xs")}</button></td>
        <td class="l plan-tags">${tags}</td><td class="c">${esc((b || a).kind)}</td><td class="l">${name}</td><td class="l">${roleTxt}</td><td>${grade}</td><td class="nowrap">${per}</td>
        <td class="num">${mmFmt(a ? a.total_mm : 0)} → ${mmFmt(b ? b.total_mm : 0)}</td><td class="num ${costCls(e.d_cost)}">${sgn(e.d_cost, won)}</td><td>${rep}</td><td class="l">${note}</td></tr>`
        + (isOpen ? monthDetail(e, COLS) : "");
    }).join("");
    const right = foldChip(st.all ? "바뀐 인력만" : "변경 없는 인력도 보기", "setPlanAll", [!st.all], !!st.all, "변경 없는 인력까지 표에 보이기")
      + (filter ? ` <button type="button" class="btn sm" data-act="setPlanFilter" data-args="${args(filter)}">유형 거르기 풀기</button>` : "");
    return `${subHead("인력 변경", `${filter ? `「${(r.summary.find(x => x.id === filter) || {}).label}」만 · ` : ""}${list.length}명 · ▸ 를 누르면 달별 MM (A · B)${live ? " · 대체 대상 · 변경 사유는 [저장]으로 기록" : " · 대체 대상 · 변경 사유는 대상(B)이 지금 화면일 때 고침"}`, right)}
      <div class="tbl-wrap"><table class="plan-staff"><thead><tr><th></th><th class="l">변경</th><th>구분</th><th class="l">성명 (A → B)</th><th class="l">역할 · 영역</th><th>등급</th><th>투입 기간 (A → B)</th><th>MM (A → B)</th><th>인건비 차이</th><th>대체 대상</th><th class="l">변경 사유</th></tr></thead>
      <tbody>${body || empty(COLS, "바뀐 인력이 없습니다.")}</tbody></table></div>`;
  }

  // 투입 기간 겹쳐 보기 — 칸: A 만 · B 만 · 둘 다 · 둘 다인데 MM 이 바뀜
  function gantt(r, st) {
    const filter = st.filter || "";
    const list = r.entries.filter(e => (filter ? e.types.includes(filter) : e.types.length)).slice(0, GANTT_MAX);
    if (!list.length || !r.months.length) return "";
    const years = [];
    r.months.forEach(m => { const y = m.slice(0, 4), last = years[years.length - 1]; if (last && last.y === y) last.n++; else years.push({ y, n: 1 }); });
    const cell = (e, m) => {
      const x = num(e.a && e.a.mm[m]), y = num(e.b && e.b.mm[m]);
      const cls = x && y ? (x !== y ? "pg-chg" : "pg-ab") : x ? "pg-a" : y ? "pg-b" : "";
      return `<td class="pg ${cls}"${cls ? ` title="${m} · A ${mmFmt(x)} / B ${mmFmt(y)}"` : ""}></td>`;
    };
    const rows = list.map(e => `<tr><th class="l">${e.types.includes("replace") ? `${sideName(e.a)} → ${sideName(e.b)}` : sideName(e.b || e.a)}</th>${r.months.map(m => cell(e, m)).join("")}</tr>`).join("");
    return `${subHead("투입 기간 겹쳐 보기", `바뀐 인력 ${list.length}명${list.length >= GANTT_MAX ? ` (앞 ${GANTT_MAX}명)` : ""} · 칸에 마우스를 올리면 그달 MM`,
      `<span class="pg-legend"><i class="pg pg-ab"></i>둘 다 <i class="pg pg-chg"></i>둘 다 (MM 바뀜) <i class="pg pg-a"></i>A 에만 (빠짐) <i class="pg pg-b"></i>B 에만 (늘어남)</span>`)}
      <div class="tbl-wrap"><table class="plan-gantt"><thead><tr><th></th>${years.map(y => `<th colspan="${y.n}">${y.y}</th>`).join("")}</tr>
      <tr><th></th>${r.months.map(m => `<th>${+m.slice(5, 7)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  // 월별 총 MM — A · B 선 그림 + 숫자 표
  function monthlyChart(r) {
    const ms = r.months;
    if (!ms.length) return "";
    const a = ms.map(m => num(r.monthly.a[m])), b = ms.map(m => num(r.monthly.b[m]));
    const max = Math.max(1, ...a, ...b), W = Math.max(1200, ms.length * 32), H = 200, L = 44, T = 10, B = 24;
    const x = i => L + (ms.length === 1 ? (W - L) / 2 : i * (W - L - 12) / (ms.length - 1));
    const y = v => T + (H - T - B) * (1 - v / max);
    const pts = arr => arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const step = Math.ceil(ms.length / 18);
    const labels = ms.map((m, i) => (i % step ? "" : `<text x="${x(i).toFixed(1)}" y="${H - 6}" class="pc-lbl">${ym2(m)}</text>`)).join("");
    const grid = [0, 0.5, 1].map(f => `<line x1="${L}" x2="${W}" y1="${y(max * f).toFixed(1)}" y2="${y(max * f).toFixed(1)}" class="pc-grid"/><text x="${L - 4}" y="${(y(max * f) + 4).toFixed(1)}" class="pc-axis">${mmFmt(max * f)}</text>`).join("");
    const svg = `<svg class="plan-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="월별 총 MM: A 와 B">${grid}<polyline class="pc-a" points="${pts(a)}"/><polyline class="pc-b" points="${pts(b)}"/>${labels}</svg>`;
    const row = (label, arr, cls) => `<tr><th class="l">${label}</th>${arr.map(v => `<td class="num ${cls ? cls(v) : ""}">${cls ? sgn(v, mmFmt) : mmFmt(v)}</td>`).join("")}</tr>`;
    const diff = ms.map((m, i) => PC.pyRound(b[i] - a[i], 2));
    return `${subHead("월별 총 MM", "어느 달에 인력이 몰리거나 빠졌는지", `<span class="pg-legend"><i class="pc-key pc-a"></i>A <i class="pc-key pc-b"></i>B</span>`)}
      <div class="plan-chart-wrap">${svg}</div>
      <div class="tbl-wrap"><table class="plan-months"><thead><tr><th></th>${ms.map(m => `<th>${ym2(m)}</th>`).join("")}</tr></thead><tbody>
      ${row("A", a)}${row("B", b)}${row("차이", diff, v => (Math.abs(v) < 0.005 ? "muted" : v > 0 ? "up-bad" : "up-good"))}</tbody></table></div>`;
  }

  // 여러 버전 흐름 — 단계마다 유형별 인원 · 인건비, 한 사람의 버전별 기간 · MM
  function flow(p, steps, st) {
    if (steps.length < 3) return "";
    const cmps = steps.slice(1).map((s, i) => PC.Calc.compareStaffPlans(steps[i].calc, s.calc));
    const types = PC.Calc.PLAN_TYPES.filter(t => t.id !== "role");
    const headCells = steps.slice(1).map((s, i) => `<th>${esc(steps[i].label)} → ${esc(s.label)}</th>`).join("");
    const cell = x => (x.count ? `${x.count}명<div class="${costCls(x.cost)}">${sgn(x.cost, won)}</div>` : "-");
    const body = types.map(t => `<tr><td class="l">${esc(t.label)}</td>${cmps.map(r => `<td class="num">${cell(r.summary.find(x => x.id === t.id))}</td>`).join("")}</tr>`).join("")
      + `<tr class="total"><td class="l">인건비 차이 합계</td>${cmps.map(r => `<td class="num ${costCls(r.total.cost)}">${sgn(r.total.cost, won)}</td>`).join("")}</tr>`;
    // 사람 고르기: 어느 버전에든 있던 줄 (구분 · 인력ID · 이름이 같으면 한 번)
    const people = new Map();
    steps.forEach(s => PC.Calc.staffPlanRows(s.calc).forEach(r0 => { const k = `${r0.list}|${r0.sid}|${r0.name}`; if (!people.has(k)) people.set(k, r0); }));
    const opts = [{ v: "", t: "사람 고르기 …" }].concat([...people.entries()].map(([k, r0]) => ({ v: k, t: `${r0.name || "-"} (${r0.kind} ${r0.sid})` })));
    const ref = people.get(st.person || "");
    let hist = "";
    if (ref) {
      const rows = steps.map(s => {
        const hit = PC.Calc.findStaffRow(PC.Calc.staffPlanRows(s.calc), ref);
        const note = hit ? ((s.notes || {})[hit.sid] || "") : "";
        return `<tr><td class="l">${esc(s.label)}</td><td>${hit ? esc(hit.name) : "-"}</td><td>${hit ? esc(hit.grade) : ""}</td><td class="nowrap">${hit && hit.start ? `${ym2(hit.start)}~${ym2(hit.end)}` : "-"}</td>
          <td class="num">${hit ? mmFmt(hit.total_mm) : "-"}</td><td class="num">${hit ? won(hit.total_cost) : "-"}</td><td class="l">${esc(note)}</td></tr>`;
      }).join("");
      hist = `<div class="tbl-wrap"><table class="plan-hist"><thead><tr><th class="l">버전</th><th>성명</th><th>등급</th><th>투입 기간</th><th>MM</th><th>인건비</th><th class="l">변경 사유</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    }
    const pick = `<select data-change-act="setPlanPerson" data-key="person" aria-label="변경 이력을 볼 사람">${opts.map(o => `<option value="${esc(o.v)}"${o.v === (st.person || "") ? " selected" : ""}>${esc(o.t)}</option>`).join("")}</select>`;
    return `${subHead("버전 흐름", "버전을 저장한 순서대로 단계마다 바뀐 인원 · 인건비 — 사람을 고르면 버전마다의 투입")}
      <div class="tbl-wrap"><table class="plan-flow"><thead><tr><th class="l">변경 유형</th>${headCells}</tr></thead><tbody>${body}</tbody></table></div>
      <div class="stat-bar plan-person"><label class="field"><span>사람별 변경 이력</span>${pick}</label></div>${hist}`;
  }

  // calcA · calcB: 비교할 두 계산 결과, live: 대상(B)이 지금 화면, steps: 흐름 [{label, calc, notes}], notesB: B 의 변경 사유
  function planDiff(p, calcA, calcB, st, live, steps, notesB) {
    const r = PC.Calc.compareStaffPlans(calcA, calcB);
    return `<div class="plan-diff">${headLine(r)}
      <div class="sub-card">${subHead("변경 요약", "한 사람이 여러 유형에 들 수 있음 · 인건비는 원인별로 나눠 합이 전체 차이와 같음 · 줄을 누르면 아래 표가 그 유형만")}${summaryTable(r, st.filter || "")}</div>
      <div class="sub-card">${staffTable(p, r, st, live, notesB)}</div>
      <div class="sub-card">${gantt(r, st) || subHead("투입 기간 겹쳐 보기", "바뀐 인력이 없습니다.")}</div>
      <div class="sub-card">${monthlyChart(r)}</div>
      ${steps && steps.length >= 3 ? `<div class="sub-card">${flow(p, steps, st)}</div>` : ""}</div>`;
  }

  V.planDiff = planDiff;
})(typeof window !== "undefined" ? window : globalThis);
