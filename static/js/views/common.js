// =============================================================================
// 화면 공통 헬퍼 · 그리드 · 인력 탭 빌더 · 비교표 (js/views/common.js)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { esc, won, man, num, icon, mmFmt, CURRENCIES, fxSym, fxAmt, fxFmt } = PC;
  const M = PC.Model;

  const args = (...a) => esc(JSON.stringify(a));
  const btn = (label, act, a, cls, title, ic) => `<button class="btn ${cls || ""}" data-act="${act}" data-args="${args(...(a || []))}"${title ? ` title="${esc(title)}"` : ""}>${ic ? icon(ic) : ""}${label}</button>`;
  const foldChip = (label, act, a, isOpen, title) => `<button type="button" class="fold-chip${isOpen ? " on" : ""}" data-act="${act}" data-args="${args(...(a || []))}" aria-pressed="${isOpen ? "true" : "false"}"${title ? ` title="${esc(title)}"` : ""}>${icon(isOpen ? "chevDown" : "chevRight", "ic-xs")}<span>${esc(label)}</span></button>`;
  const del = (list, i) => `<button class="btn ghost-danger icon-only" data-act="removeRow" data-args="${args(list, i)}" title="이 줄 지우기" aria-label="이 줄 지우기">${icon("trash")}</button>`;
  // 금액은 쉼표를 넣어 보여 줌 (숫자 칸은 쉼표를 못 보여서 글자 칸 + 숫자 키패드). 빈 값은 그대로 빈 칸
  const money = v => {
    if (v === "" || v === null || v === undefined) return "";
    const n = Number(String(v).replace(/,/g, ""));
    return Number.isFinite(n) ? PC.NF2.format(n) : v;
  };
  function inp(path, value, o = {}) {
    if (!o.money && (o.type === "date" || o.type === "month")) {
      const dpKind = o.type;
      const v = value === null || value === undefined ? "" : value;
      const ph = o.ph !== undefined ? o.ph : (dpKind === "month" ? "YYYY-MM" : "YYYY-MM-DD");
      const cls = ["dp-inp", o.cls || ""].join(" ").trim();
      const wrapCls = ["dp-wrap", dpKind === "month" ? "dp-month" : "dp-date", o.cls ? `${o.cls}-wrap` : ""].join(" ").trim();
      return `<span class="${wrapCls}"><input type="text" inputmode="numeric" autocomplete="off" data-bind="${esc(path)}" data-type="${o.kind || "text"}" data-dp="${dpKind}" value="${esc(v)}" class="${cls}" placeholder="${esc(ph)}"${o.label ? ` aria-label="${esc(o.label)}"` : ""}><button type="button" class="dp-btn" data-dp-open="1" tabindex="-1" aria-label="${dpKind === "month" ? "월 선택 달력 열기" : "날짜 선택 달력 열기"}" title="${dpKind === "month" ? "월 선택 (YYYY-MM · YYYY/MM · YYYYMM 입력 가능)" : "날짜 선택 (YYYY-MM-DD · YYYY/MM/DD · YYYYMMDD 입력 가능)"}">${icon("calendar", "ic-xs")}</button></span>`;
    }
    const type = o.money ? "text" : (o.type || "text");
    const kind = o.kind || (o.money || type === "number" ? "num" : "text");
    const v = o.money ? money(value) : value === null || value === undefined ? "" : value;
    const cls = [o.money ? "money" : "", o.cls || ""].join(" ").trim();
    return `<input type="${type}"${o.money ? ' inputmode="decimal"' : ""} data-bind="${esc(path)}" data-type="${kind}" value="${esc(v)}"${cls ? ` class="${cls}"` : ""}${o.ph !== undefined ? ` placeholder="${esc(o.ph)}"` : ""}${o.step ? ` step="${o.step}"` : ""}${o.list ? ` list="${o.list}"` : ""}${o.label ? ` aria-label="${esc(o.label)}"` : ""}>`;
  }
  const mmValStr = v => (v === "" || v === null || v === undefined || num(v) === 0 ? "" : mmFmt(v));
  const mmInp = (path, value, label, cls) => inp(path, mmValStr(value), { type: "number", step: "0.01", kind: "mm", cls: cls || "mm", ph: "0.00", label });
  const fxBadge = (p, list, i, r) => {
    if (!p || !p.fx_enabled) return "";
    const baseCur = p.base_currency || "KRW", cur = (r && r.currency) || baseCur;
    return `<button type="button" class="fx-chip${cur !== baseCur ? " foreign" : ""}" data-act="openFxEditor" data-args="${args(list, i)}" title="외환 편집기 (${esc(cur)})">${esc(fxSym(cur))}</button>`;
  };
  const baseAmt = (v, p) => (p && p.fx_enabled && p.base_currency && p.base_currency !== "KRW") ? fxAmt(v, p.base_currency) : won(v);
  const shortPeriod = txt => {
    const m = /^(\d{4})-(\d{2})\s*~\s*(\d{4})-(\d{2})\s*\((\d+개월)\)$/.exec(String(txt || "").trim());
    return m ? `${m[1].slice(2)}.${m[2]}~${m[3].slice(2)}.${m[4]}<span class="sim-period-sub">${esc(m[5])}</span>` : esc(txt);
  };
  const fxBreakdownLine = (map, forceForeign) => {
    if (!map) return "";
    const entries = Object.entries(map).filter(([, v]) => num(v) !== 0);
    if (!entries.length) return "";
    if (!forceForeign && entries.length < 2) return "";
    if (forceForeign && entries.length === 1 && entries[0][0] === "KRW") return "";
    return entries.map(([c, v]) => fxAmt(v, c, true)).join(" + ");
  };
  const fxInpWrap = (isFx, cur, html) => isFx ? `<div class="fx-inp-wrap"><span class="fx-prefix">${esc(fxSym(cur))}</span>${html}</div>` : html;
  const fxFootLine = (rows, baseCur, fxOn, m) => {
    if (!fxOn || !rows || !rows.length) return "";
    const byCur = {};
    rows.forEach(r => {
      const cur = r.currency || baseCur;
      const v = m
        ? (r.orig_monthly ? num(r.orig_monthly[m]) : num((r.calc_monthly || {})[m]))
        : (r.orig_total_cost !== undefined ? num(r.orig_total_cost) : num(r.total_cost !== undefined ? r.total_cost : r.amount));
      if (v) byCur[cur] = PC.pyRound((byCur[cur] || 0) + v, 2);
    });
    const keys = Object.keys(byCur).filter(k => num(byCur[k]) !== 0);
    if (!keys.some(k => k !== baseCur)) return "";
    return `<span class="fx-subline">${keys.map(k => esc(fxAmt(byCur[k], k, true))).join(" + ")}</span>`;
  };
  // 제안 등급 목록: 그 직무에서 [사용 안 함]인 등급은 빼고, 이미 고른 값이 막힌 칸이면 표시를 붙여 남김
  function levelOpts(st, role, cur, blank) {
    const list = [{ v: "", t: blank }].concat(M.usableLevels(st, role));
    if (cur && M.isLevelOff(st, role, cur)) list.push({ v: cur, t: `${cur} (사용 안 함)` });
    return list;
  }
  function sel(path, value, options, o = {}) {
    const opts = options.map(x => (typeof x === "object" ? x : { v: x, t: x }));
    const unknown = value !== undefined && value !== "" && !opts.some(x => String(x.v) === String(value));
    if (unknown) opts.unshift({ v: value, t: `${value} (목록에 없음)` });
    const cls = [o.cls || "", unknown ? "invalid" : ""].join(" ").trim();
    return `<select data-bind="${esc(path)}" data-type="${o.kind || "text"}"${cls ? ` class="${cls}"` : ""}${unknown ? ` title="기준정보에 없는 값입니다"` : ""}${o.label ? ` aria-label="${esc(o.label)}"` : ""}>${opts.map(x => `<option value="${esc(x.v)}"${String(x.v) === String(value) ? " selected" : ""}>${esc(x.t)}</option>`).join("")}</select>`;
  }
  const chk = (path, on, label) => `<input type="checkbox" data-bind="${esc(path)}" data-type="bool"${on ? " checked" : ""}${label ? ` aria-label="${esc(label)}"` : ""}>`;
  const field = (label, control, o = {}) => `<label class="field${o.full ? " full" : ""}${o.span2 ? " span-2" : ""}"><span>${esc(label)}</span>${control}${o.help ? `<small class="help">${esc(o.help)}</small>` : ""}</label>`;
  // 머리 ? : 매뉴얼의 이 화면 절을 새 창으로 (app.js openHelp — 탭 · 기준정보 하위메뉴로 절을 고름)
  const head = (ic, title, desc, right) => `<div class="panel-head"><div class="ph-title">${icon(ic)}<h2>${esc(title)}</h2><button type="button" class="ph-help" data-act="openHelp" title="이 화면 도움말 — 매뉴얼의 이 절을 새 창으로" aria-label="이 화면 도움말">?</button>${desc ? `<span class="ph-desc">${esc(desc)}</span>` : ""}</div><div class="bar-group">${right || ""}</div></div>`;
  const subHead = (title, desc, right) => `<div class="sec-head"><h3>${esc(title)}</h3>${desc ? `<span class="ph-desc">${esc(desc)}</span>` : ""}<div class="bar-group">${right || ""}</div></div>`;
  const empty = (cols, text) => `<tr><td class="empty" colspan="${cols}">${esc(text)}</td></tr>`;
  const sumBy = (rows, f) => rows.reduce((a, r) => a + num(f(r)), 0);
  // 원가 구조 1줄 정렬: 금액 + 우측 고정 58px 비율 슬롯 (금액만 있는 행도 빈 58px 슬롯 유지)
  const amtPct = (mainHtml, pctHtml = "", pctCls = "") => `<span class="amt-pct-row"><span class="amt-main">${mainHtml}</span><span class="pct-slot${pctCls ? ` ${pctCls}` : ""}">${pctHtml}</span></span>`;
  const GRID_HINT = "화살표 · Enter 이동 · 엑셀 붙여넣기 · Ctrl+R 오른쪽 채우기 · Ctrl+Z 되돌리기";

  // ---------- 엑셀처럼 쓰는 표 ----------
  //  cols: [{ b: 행 안의 자료 경로, t: 붙여넣을 때 값 읽는 법, l: 머리글 이름, th, cell(row, base, i), fill: 오른쪽 채우기 대상 }]
  //  칸 하나 = 열 하나 (첫 칸은 지우기) → grid.js 는 칸 위치로 열을 찾음
  //  60줄이 넘으면 보이는 줄만 그리고 칸은 편집할 때만 입력칸 (common/vgrid.js) — 열 정의 · 칸 HTML 은 같음
  function gridTable(o) {
    const meta = o.cols.map(x => ({ b: x.b, t: x.t, l: x.l, fill: !!x.fill, ps: !!x.ps }));
    const mv = i => (o.order ? `<span class="mv">${btn("", "moveRow", [o.list, i, -1], "icon-only ghost", "위로", "up")}${btn("", "moveRow", [o.list, i, 1], "icon-only ghost", "아래로", "down")}</span>` : "");
    const ins = i => btn("", "insertRow", [o.list, i], "icon-only ghost ins", "이 줄 아래에 새 줄 넣기", "plus");
    const addRs = (tdHtml, rs) => rs ? tdHtml.replace(/^<td(\b[^>]*)>/, `<td$1 rowspan="${rs}">`) : tdHtml;
    const V = !o.folded && PC.VGrid && PC.VGrid.on(o) ? PC.VGrid : null;
    const lz = V ? V.lazify : (h => h);
    const rs = o.twoRow ? 2 : 0;
    const cellHtml = (i, k) => { const x = o.cols[k]; return addRs(x.cell(o.rows[i], `${o.list}.${i}`, i), rs && !x.noRowspan ? rs : 0); };
    const rowHtml = i => {
      const r = o.rows[i];
      const actTd = `<td class="c nowrap-cell"${rs ? ' rowspan="2"' : ""}><div class="cell-flex">${o.fixed ? "" : mv(i) + ins(i) + (o.rowBtn ? o.rowBtn(r, i) : "") + del(o.list, i)}</div></td>`;
      const cells = lz(o.cols.map((x, k) => cellHtml(i, k)).join(""));
      const trCls = o.rowCls ? o.rowCls(r, i) : "";
      return `<tr data-row="${i}"${trCls ? ` class="${trCls}"` : ""}>${actTd}${cells}${o.tail ? o.tail(r) : ""}</tr>${o.after ? o.after(r, i, o.cols.length + 1 + (o.tail ? 1 : 0)) : ""}`;
    };
    const newRow = `<tr class="new-row"><td></td><td class="l"><input type="text" data-new="${o.list}"${o.newKey ? ` data-new-key="${o.newKey}"` : ""} placeholder="＋ ${esc(o.newLabel)}" aria-label="${esc(o.newLabel)}"></td>${o.cols.length - 1 + (o.tail ? 1 : 0) > 0 ? `<td class="l hint-cell" colspan="${o.cols.length - 1 + (o.tail ? 1 : 0)}">값을 넣으면 한 줄이 추가됩니다 · 엑셀에서 복사한 영역을 붙여 넣어도 됩니다</td>` : ""}</tr>`;
    const tailHtml = (o.fixed ? "" : newRow) + (o.foot || "");
    // 왼쪽 고정: o.freezeTo 열(성명 · 항목)까지 — 맨 앞 버튼 칸 포함 칸 수 (가로로 달을 넘겨도 보임, Grid.freeze)
    const fz = o.freezeTo ? o.cols.findIndex(x => x.b === o.freezeTo) + 2 : 0;
    let tbody, find = "";
    if (V) {
      // 변경만 보기로 숨긴 줄(sim-diff-hidden)은 줄 목록에서 뺌
      const order = o.rows.map((r, i) => i).filter(i => !(o.rowCls && / sim-diff-hidden|^sim-diff-hidden/.test(o.rowCls(o.rows[i], i))));
      const txtCols = o.cols.filter(x => x.b && x.b[0] !== "@" && /^(text|dept)$/.test(x.t) && !/\./.test(x.b));
      tbody = V.body({ list: o.list, order, data: o.rows.length, hasNew: !o.fixed, twoRow: !!o.twoRow, span: o.cols.length + 1 + (o.tail ? 1 : 0), rowHtml, cellHtml, tailHtml,
        findText: i => txtCols.map(x => o.rows[i][x.b] === undefined || o.rows[i][x.b] === null ? "" : String(o.rows[i][x.b])).concat(o.rows[i].emp_id || "", o.rows[i].staff_id || "").join(" ") });
      if (o.rows.length > 30) find = `<div class="vfind">${icon("search", "ic-xs")}<input type="search" data-vfind="${esc(o.list)}" placeholder="찾기 — ${esc(txtCols.map(x => x.l).slice(0, 4).join(" · "))}" aria-label="표에서 찾기 (Enter 다음 · Shift+Enter 이전)" title="화면 밖 줄도 찾음 — Enter 다음 · Shift+Enter 이전 · Esc 지우기" autocomplete="off"><span class="vfind-n" aria-live="polite"></span><span class="vfind-hint">${o.rows.length.toLocaleString("ko-KR")}줄 — 보이는 줄만 그림 · 칸을 누르면 입력칸</span></div>`;
    } else if (o.folded) tbody = o.foot || "";   // 접힌 표: 머리글 + 합계 줄만 (월 칸 위치 맞춤은 그대로)
    else tbody = o.rows.map((r, i) => rowHtml(i)).join("") + tailHtml;
    return `${find}<div class="tbl-wrap${V ? " v-wrap" : ""}"><table class="grid"${fz > 1 ? ` data-freeze="${fz}"` : ""}${V ? ' data-v="1"' : ""} data-list="${o.list}" data-cols="${esc(JSON.stringify(meta))}"><thead><tr><th class="w-del"></th>${o.cols.map(x => x.th).join("")}${o.tailHead || ""}</tr></thead>
      <tbody>${tbody}</tbody></table></div>`;
  }
  const monthCols = (months, path, cellFn) => months.map((m, k) => ({ b: `${path}.${m}`, t: "mm", l: m, fill: true, th: `<th class="m">${esc(m.slice(2).replace("-", "."))}</th>`, cell: cellFn(m, k) }));

  const APPROVER_TITLES = ["기안(PM)", "검토", "사업팀장", "영업팀장", "본부장"];

  // ---------------- 프로젝트 정보 + 원가 구성 ----------------

  const systemCol = p => ({ b: "system", t: "text", l: "시스템", th: `<th>시스템</th>`, cell: (r, base) => `<td>${sel(`${base}.system`, r.system || "", [{ v: "", t: "-" }].concat(p.settings.systems || []), { label: "시스템", cls: "s-md" })}</td>` });
  const siteCol = p => ({ b: "site", t: "text", l: "근무지", th: `<th>근무지</th>`, cell: (r, base) => `<td>${sel(`${base}.site`, r.site || "", [{ v: "", t: "-" }].concat(p.settings.work_sites || []), { label: "근무지", cls: "s-sm" })}</td>` });
  const propCols = p => [
    { b: "prop_role", t: "text", l: "제안직무", th: `<th class="prop" title="고객 제안 직무 — 견적서의 인건비를 만들 때 씀">제안 직무</th>`, cell: (r, base) => `<td class="prop">${sel(`${base}.prop_role`, r.prop_role || "", [{ v: "", t: "-" }].concat((p.settings.proposal_roles || []).map(x => x.role)), { label: "제안 직무", cls: "s-md" })}</td>` },
    { b: "prop_level", t: "text", l: "제안등급", th: `<th class="prop" title="고객 제안 등급">제안 등급</th>`, cell: (r, base) => `<td class="prop">${sel(`${base}.prop_level`, r.prop_level || "", levelOpts(p.settings, r.prop_role, r.prop_level, "-"), { label: "제안 등급", cls: "s-ko5" })}</td>` }
  ];

  // 부서 칸: 부서가 2개 이상일 때만 (하나 이하면 지금과 같은 화면)
  const deptChoices = p => (p.settings.departments || []).filter(d => String(d).trim());
  // 꺼진 사용 기능의 열: 숨기지 않고 흐린 좁은 열로 (입력 없음 · 붙여넣기 · 지우기에서 건너뜀) — 누르면 켜는 곳 안내 (app.js featureOff)
  const offCol = (id, label) => {
    const a = `data-act="featureOff" data-args="${esc(JSON.stringify([id]))}"`, t = `${label} — 꺼진 사용 기능 (누르면 켜는 곳 안내)`;
    return { b: `@off_${id}`, t: "skip", l: `${label}(꺼짐)`, ps: true,
      th: `<th class="feat-off" ${a} title="${esc(t)}">${esc(label)}</th>`, cell: () => `<td class="feat-off" ${a} title="${esc(t)}"></td>` };
  };
  const deptColumn = p => (!M.multiDept(p) ? [offCol("depts", "부서")] : [{ b: "dept", t: "text", l: "부서", th: `<th>부서</th>`, cell: (r, base) => `<td>${sel(`${base}.dept`, r.dept || "", [{ v: "", t: "-" }].concat(deptChoices(p)), { label: "부서", cls: "s-md" })}</td>` }]);

  // 기준정보 순서로 줄을 다시 세움 (인력: 영역 → 등급(외주는 업체 → 등급), 경비: 계정)
  const sortBtn = list => btn("기준정보 순서로", "sortRows", [list], "sm", "담당 영역 · 등급 · 업체 · 계정을 기준정보에 등록한 순서대로 줄 세우기", "sort");

  // 매입단가 칸: 단가가 바뀌는 사람이 있으면 제목을 '최초 / 변경'으로 하고 칸 아래에 변경 단가 · 달 (없으면 지금 모양 그대로)
  const rateChanges = (c, list) => { const out = (c.details[list] || []).map(r => PC.Calc.rateChange(r, c.months)); return out.some(x => x.changed !== null) ? out : null; };
  const rateTitle = (label, chg, title) => `<th title="${esc(title)}">${chg ? `${esc(label)}<small class="th-sub">최초 / 변경</small>` : esc(label)}</th>`;
  const rateNote = (chg, i) => (chg && chg[i] ? chg[i].steps.map(x => `<span class="cell-note rate-change">→ ${won(x.rate)} (${x.ym.slice(2).replace("-", ".")}~)</span>`).join("") : "");
  const rateNotes = (baseText, chg, i, fixed) => {
    const parts = [];
    if (baseText) parts.push(`<span class="cell-note">${esc(baseText)}</span>`);
    if (fixed) parts.push(`<span class="cell-note rate-fixed">전기간 고정</span>`);
    else if (chg && chg[i]) chg[i].steps.forEach(x => parts.push(`<span class="cell-note rate-change">→ ${won(x.rate)} (${x.ym.slice(2).replace("-", ".")}~)</span>`));
    return parts.length ? `<div class="cell-notes">${parts.join("")}</div>` : "";
  };

  // 사번/ID 칸 (성명 뒤 — 왼쪽 고정 폭을 늘리지 않게). 임시 ID 는 흐리게
  //  ps: 붙여넣기에서 건너뜀 (엑셀 원가상세 순서 영역 · 시스템 · 역할 · 성명 · 직급 … 를 그대로 붙여 넣게) — 이 칸에서 시작하거나 머리글째 붙이면 받음
  const empCol = (p, label, title) => ({ b: "emp_id", t: "text", l: label, ps: true, th: `<th class="l" title="${esc(title)}">${esc(label)}</th>`,
    cell: (r, base) => `<td class="l">${inp(`${base}.emp_id`, r.emp_id, { cls: `w-md${M.isTempEmp(p, r.emp_id) ? " temp-id" : ""}`, label, ph: "사번" })}</td>` });

  // 사번/ID 안내: 임시 ID 인 사람 수(내부만) · 같은 사번인데 이름이 다른 줄
  function empNotes(list, p) {
    const out = [];
    if (list === "internal_labor") {
      const temp = (p.internal_labor || []).filter(r => M.isTempEmp(p, r.emp_id)).length;
      if (temp) out.push(`<span>${icon("info")}사번이 임시 ID 인 줄 ${temp}개 — 사번을 넣으면 다른 프로젝트 · 연도의 같은 사람과 이어집니다</span>`);
    }
    M.empNameConflicts(p).forEach(([id, names]) => out.push(`<span class="bad">${icon("info")}사번/ID ${esc(id)} 에 이름이 여러 개입니다: ${esc(names.join(" · "))}</span>`));
    return out.length ? `<div class="emp-notes">${out.join("")}</div>` : "";
  }

  // 사번별 보기 (읽기 전용): 같은 사번/ID 의 줄(승진 · 여러 업무)을 한 사람으로 합쳐 달별 MM · 금액. 한 달 MM 합이 1 을 넘으면 주의 색
  function empView(list, p, c) {
    const months = c.months, groups = PC.Calc.byEmp(c.details[list], months, list === "external_labor" ? "external" : "internal");
    const ym = m => (m ? m.slice(2).replace("-", ".") : "");
    const parts = g => g.parts.map(x => `<div class="emp-part">${esc(x.grade || "-")}${x.role ? ` · ${esc(x.role)}` : ""}<small>${x.from ? `${ym(x.from)}~${ym(x.to)}` : "투입 없음"} · ${mmFmt(x.total_mm)} MM</small></div>`).join("");
    const body = groups.map(g => `<tr><td class="l${M.isTempEmp(p, g.emp_id) ? " temp-id" : ""}">${esc(g.emp_id)}</td><td class="l">${esc(g.names.join(" · "))}</td><td class="l">${parts(g)}</td>
      <td class="num"><b>${mmFmt(g.total_mm)} MM</b><span class="cell-cost">${won(g.total_cost)}</span></td>
      ${months.map(m => `<td class="num${g.over.includes(m) ? " over" : g.mm[m] ? "" : " muted"}"${g.over.includes(m) ? ` title="${esc(m)} MM 합 ${mmFmt(g.mm[m])} — 1 을 넘음 (겹친 줄 확인)"` : ""}>${g.mm[m] ? mmFmt(g.mm[m]) : "-"}${g.cost[m] ? `<span class="cell-cost">${won(g.cost[m])}</span>` : ""}</td>`).join("")}</tr>`).join("");
    const over = groups.filter(g => g.over.length);
    const merged = groups.filter(g => g.parts.length > 1).length;
    const note = `<div class="emp-notes"><span>${icon("info")}${groups.length}명 (줄 ${c.details[list].length}개 · 여러 줄을 합친 사람 ${merged}명) — 읽기 전용, 고치려면 [줄별 보기]</span>${over.map(g => `<span class="bad">${icon("info")}${esc(g.emp_id)} ${esc(g.names.join(" · "))}: ${esc(g.over.join(", "))} 에 MM 합이 1 을 넘습니다</span>`).join("")}</div>`;
    const foot = groups.length ? `<tr class="total"><td colspan="3" class="l">합계 · ${mmFmt(sumBy(groups, g => g.total_mm))} MM</td><td class="num">${won(sumBy(groups, g => g.total_cost))}</td>${months.map(m => { const mMm = sumBy(groups, g => g.mm[m]); const mCost = sumBy(groups, g => g.cost[m]); return `<td class="num">${mMm ? mmFmt(mMm) : (mCost ? mmFmt(0) : "-")}${mCost ? `<span class="cell-cost">${won(mCost)}</span>` : ""}</td>`; }).join("")}</tr>` : "";
    return note + `<div class="tbl-wrap"><table class="grid emp-view" data-freeze="2"><thead><tr><th class="l">${list === "external_labor" ? "사번/ID" : "사번"}</th><th class="l">성명</th><th class="l">${list === "external_labor" ? "업체 · 기술등급 · 역할 (기간)" : "직급 · 역할 (기간)"}</th><th>합계</th>${months.map(m => `<th class="m">${esc(ym(m))}</th>`).join("")}</tr></thead><tbody>${body}${foot}</tbody></table></div>`;
  }

  const ymShort = m => (m ? String(m).slice(2).replace("-", ".") : "");

  // 인력별 fx 수식 표시줄 — 어느 열/행(2행 포함)을 클릭·포커스해도 경량 갱신
  function renderFormulaBar(list, p, c, selIdx) {
    const rows = (c && c.details && c.details[list]) || [];
    if (!rows.length) {
      return `<div class="fx-main"><span class="fx-badge">Info</span><span class="muted">인력을 추가하면 선택 행의 최종원가 · 투입원가 · 평균단가 및 단가 변경 이력이 표시됩니다.</span></div>`;
    }
    const idx = Math.max(0, Math.min(rows.length - 1, Number.isInteger(selIdx) ? selIdx : 0));
    const r = rows[idx];
    const isExt = list === "external_labor";
    const snap = r.effective_snapshot || { base: num(r.base_rate || r.default_rate), chg1_ym: "", chg1_rate: 0, chg2_ym: "", chg2_rate: 0 };
    const meta = isExt
      ? [r.vendor, r.grade, `${mmFmt(r.total_mm)} MM`].filter(Boolean)
      : [r.grade, r.tech_grade, `${mmFmt(r.total_mm)} MM`].filter(Boolean);
    const adj = num(r.adj_amount);
    const hasAdj = Math.abs(adj) >= 0.5;
    const diffHtml = hasAdj ? `<span class="fx-diff">(${adj > 0 ? "+" : ""}${won(adj)})</span>` : "";

    const stepParts = [`<span class="fx-step">최초 ${won(snap.base)}</span>`];
    if (snap.chg1_ym) stepParts.push(`<span class="fx-arrow">→</span><span class="fx-step s1">1차(${esc(ymShort(snap.chg1_ym))}~) ${won(snap.chg1_rate)}</span>`);
    if (snap.chg2_ym) stepParts.push(`<span class="fx-arrow">→</span><span class="fx-step s2">2차(${esc(ymShort(snap.chg2_ym))}~) ${won(snap.chg2_rate)}</span>`);
    if (r.rate_overridden) stepParts.push(`<span class="tag warn" title="${esc(r.override_memo || "기준정보 단가와 다른 개별 단가 — [최신 기준단가 불러오기]에서 기본으로 빠짐")}">${isExt ? "개별단가" : "내부 개별단가"}</span>`);

    const acts = `<div class="fx-acts">${isExt && hasAdj && M.feat(p, "costAdj") ? btn("최종원가 보정 초기화", "resetFinalCost", [idx], "sm", "수기 최종원가를 지우고 투입원가(자동)로 되돌립니다", "reset") : ""}${btn("기준단가·변경월 수정", "openRateOverrideModal", [idx, isExt ? "external_labor" : "internal_labor"], "sm", `이 ${isExt ? "외주" : "내부"} 인력의 최초 단가 및 1·2차 변경월/단가를 개별 수정합니다`, "settings")}</div>`;

    return `<div class="fx-main">
      <span class="fx-badge">Info</span>
      <span class="fx-who">${esc(r.name || "(이름 없음)")}<small>(${esc(meta.join(" · "))})</small></span>
      <span class="fx-kpis">
        <span class="fx-kpi">최종원가<b class="${hasAdj ? "is-adj" : ""}">${won(r.total_cost)}</b>${diffHtml}</span>
        <span class="fx-kpi">투입원가<b>${won(r.base_total_cost)}</b></span>
        <span class="fx-kpi">평균단가<b>${r.total_mm > 0 ? won(r.avg_rate) : "-"}</b></span>
      </span>
      <span class="fx-sep">|</span>
      <span class="fx-steps"><span>단가변경 :</span>${stepParts.join("")}</span>
    </div>${acts}`;
  }

  function renderSyncBanner(list, p, dismissed) {
    if (dismissed) return "";
    const isExt = list === "external_labor";
    const d = M.countRateSyncDiffs ? M.countRateSyncDiffs(p, isExt) : { diffCnt: 0, ovCnt: 0 };
    const total = (d.diffCnt || 0) + (d.ovCnt || 0);
    if (!d.diffCnt && !d.ovCnt) return "";
    if (!d.diffCnt) return "";   // 개별 수정만 있는 경우는 정상 커스터마이즈이므로 배너 생략
    const detail = d.ovCnt ? `표준 ${d.diffCnt}명 (개별수정 ${d.ovCnt}명 별도)` : `${d.diffCnt}명`;
    return `<div class="sync-banner">
      <span class="sb-msg">${icon("warn", "ic-xs")}<span>[기준정보] 단가와 다른 인력이 ${esc(detail)} 있습니다. 최신 기준단가를 반영하거나 현재 단가를 유지할 수 있습니다.</span></span>
      <span class="sb-acts">${btn("최신 기준단가 불러오기", "openRateSyncModal", [list], "sm primary", "기준정보 단가를 현재 탭 인력에 반영", "reset")}${btn("유지", "dismissSyncBanner", [list], "sm", "현재 단가를 유지하고 안내 닫기")}</span>
    </div>`;
  }

  // 직접 시뮬레이션(샌드박스) 원본 대비 변경된 행 인덱스 집합 계산 (순수 비교 — 원본 배열 인덱스 불변)
  function sandboxDiffSet(list, p, sandbox) {
    const out = new Set();
    if (!sandbox || !sandbox.active || !sandbox.baseSnap) return out;
    const curRows = (p && p[list]) || [];
    const baseRows = (sandbox.baseSnap && sandbox.baseSnap[list]) || [];
    const eqMap = (a, b) => {
      const ma = a || {}, mb = b || {};
      const keys = new Set([...Object.keys(ma), ...Object.keys(mb)]);
      for (const k of keys) {
        if (Math.abs(num(ma[k]) - num(mb[k])) >= 0.0005) return false;
      }
      return true;
    };
    const isLabor = list === "internal_labor" || list === "external_labor";
    const baseById = isLabor ? new Map(baseRows.filter(x => x && x.id).map(x => [x.id, x])) : null;
    curRows.forEach((r, i) => {
      if (!r) return;
      if (r._sim_virtual || r._sim_src === "ai") { out.add(i); return; }
      const b = isLabor ? (r.id && baseById.has(r.id) ? baseById.get(r.id) : (!r.id ? baseRows[i] : null)) : baseRows[i];
      if (!b) { out.add(i); return; }
      if (isLabor) {
        const sameScalar =
          String(r.name || "") === String(b.name || "") &&
          String(r.role || "") === String(b.role || "") &&
          String(r.area || "") === String(b.area || "") &&
          String(r.system || "") === String(b.system || "") &&
          String(r.dept || "") === String(b.dept || "") &&
          String(r.grade || "") === String(b.grade || "") &&
          String(r.tech_grade || "") === String(b.tech_grade || "") &&
          String(r.vendor || "") === String(b.vendor || "") &&
          String(r.site || "") === String(b.site || "") &&
          String(r.prop_role || "") === String(b.prop_role || "") &&
          String(r.prop_level || "") === String(b.prop_level || "") &&
          !!r.overhead_eligible === !!b.overhead_eligible &&
          String(r.currency || "") === String(b.currency || "") &&
          String(r.manual_final_cost === undefined || r.manual_final_cost === null ? "" : r.manual_final_cost) === String(b.manual_final_cost === undefined || b.manual_final_cost === null ? "" : b.manual_final_cost) &&
          !!r.rate_overridden === !!b.rate_overridden &&
          JSON.stringify(r.rate_snapshot || null) === JSON.stringify(b.rate_snapshot || null);
        if (!sameScalar || !eqMap(r.mm, b.mm)) out.add(i);
      } else if (list === "materials") {
        const sameScalar =
          String(r.category || "") === String(b.category || "") &&
          String(r.content || "") === String(b.content || "") &&
          String(r.dist_mode || "equal_total") === String(b.dist_mode || "equal_total") &&
          Math.abs(num(r.amount) - num(b.amount)) < 0.005 &&
          String(r.currency || "") === String(b.currency || "");
        if (!sameScalar || !eqMap(r.monthly, b.monthly)) out.add(i);
      } else {
        const sameScalar =
          String(r.name || "") === String(b.name || "") &&
          String(r.dept || "") === String(b.dept || "") &&
          String(r.dist_mode || "equal_total") === String(b.dist_mode || "equal_total") &&
          Math.abs(num(r.total_input) - num(b.total_input)) < 0.005 &&
          Math.abs(num(r.unit_input) - num(b.unit_input)) < 0.005 &&
          Math.abs(num(r.rate_input) - num(b.rate_input)) < 0.0005 &&
          String(r.currency || "") === String(b.currency || "");
        if (!sameScalar || !eqMap(r.monthly, b.monthly)) out.add(i);
      }
    });
    return out;
  }

  function sandboxDiffChip(changedCnt, diffOnly) {
    const active = !!diffOnly && changedCnt > 0;
    const tip = changedCnt > 0
      ? "시뮬레이션에서 변경·추가된 항목만 모아 보거나 전체 항목을 봅니다"
      : "이 표에는 원본 대비 변경된 항목이 없습니다";
    return `<button type="button" class="fold-chip sim-diff-chip${active ? " is-on" : ""}" data-act="toggleSandboxDiffFilter"${changedCnt === 0 ? " disabled" : ""} aria-pressed="${active ? "true" : "false"}" title="${esc(tip)}">변경 항목만 보기 (${changedCnt}건)</button>`;
  }

  function laborTab(list, p, c, cfg, o) {
    const months = c.months, rows = c.details[list];
    const isExt = list === "external_labor";
    const viewBtn = btn(o.byEmp ? "줄별 보기" : "사번별 보기", "toggleEmpView", [list], "sm", o.byEmp ? "줄마다 고치는 표로 돌아가기" : "같은 사번/ID 의 줄(승진 · 여러 업무)을 한 사람으로 합쳐 보기 (읽기 전용)", "users");
    if (o.byEmp) return head(o.icon, o.title, "사번별 보기 — 같은 사번/ID 의 줄을 합친 달별 MM · 금액", viewBtn) + empView(list, p, c);

    const cg = o.colGroups || { orgRole: true, propMeta: false, rateCols: false, monthlyAmt: false };
    const showOrg = cg.orgRole !== false;
    const showProp = !!cg.propMeta;
    const showRates = !!cg.rateCols;
    const showMa = !!cg.monthlyAmt;
    const baseCur = p.base_currency || "KRW";
    const selIdx = rows.length ? Math.max(0, Math.min(rows.length - 1, Number.isInteger(o.selRow) ? o.selRow : 0)) : -1;

    const diff = M.countRateSyncDiffs ? M.countRateSyncDiffs(p, isExt) : { diffCnt: 0, ovCnt: 0 };
    const syncBtn = btn(
      diff.diffCnt ? `최신 기준단가 불러오기 (${diff.diffCnt})` : "최신 기준단가 불러오기",
      "openRateSyncModal", [list], diff.total ? "sm" : "sm",
      "[기준정보]의 단가 · 변경월을 이 탭 인력 단가에 동기화합니다", "reset"
    );

    const grpBtns = `<span class="fold-group" role="group" aria-label="항목 접기/펼치기"><span class="fold-lbl">표시</span>`
      + foldChip("소속·역할", "toggleColGroup", [list, "orgRole"], showOrg, "영역 · 시스템 · 역할(· 부서) 열 접기/펼치기")
      + foldChip("제안·부가정보", "toggleColGroup", [list, "propMeta"], showProp, "제안 직무 · 제안 등급 · 근무지 · 인비례 · 사번 열 접기/펴기 (기술등급 다음에 표시 · 브라우저에 기억)")
      + foldChip("기준단가", "toggleColGroup", [list, "rateCols"], showRates, "최초 단가 및 1·2차 변경 단가 열 접기/펼치기")
      + foldChip("월별 금액", "toggleColGroup", [list, "monthlyAmt"], showMa, "각 인력 아래 2번째 행으로 월별 금액(읽기 전용)을 펼치거나 접습니다")
      + `</span>`;

    // 기본 상시 원가 3열: 최종원가 · 투입원가 · 평균단가
    const adjOn = M.feat(p, "costAdj");
    const costCols = [
      {
        b: isExt && adjOn ? "manual_final_cost" : "@final_cost", t: isExt && adjOn ? "blank-num" : "skip", l: "최종원가",
        th: `<th title="${isExt ? "외주 인력 최종 계약 원가 — 직접 수정 시 차액(최종원가−투입원가)을 마지막 투입월에 자동 보정합니다" : "내부 인력 최종원가 (읽기 전용 · 투입원가와 동일)"}">최종원가</th>`,
        cell: (r, base, i) => {
          const isFx = p.fx_enabled && r.currency && r.currency !== baseCur;
          if (!isExt || !adjOn) {   // 내부 인력 · 사용 기능 '원가 보정'을 끈 외주 인력: 읽기만
            const mainAmt = isFx ? fxAmt(r.orig_total_cost !== undefined ? r.orig_total_cost : r.total_cost, r.currency) : won(r.total_cost);
            return `<td class="num cost-cell-ro cost-final-ro">${mainAmt}${isFx ? `<span class="cell-cost">${won(r.total_cost)}</span>` : ""}</td>`;
          }
          const hasAdj = Math.abs(num(r.adj_amount)) >= 0.5;
          const inpVal = isFx && r.orig_total_cost !== undefined ? fxFmt(r.orig_total_cost, r.currency) : money(r.total_cost);
          const adjTitle = hasAdj
            ? `수기 보정 (${num(r.adj_amount) > 0 ? "+" : ""}${won(r.adj_amount)} · ${r.total_mm > 0 ? `마지막 투입월 ${r.last_active_ym || "-"}` : `투입 MM 0 · 마지막 월 ${r.last_active_ym || "-"}`} 반영) — 비우거나 투입원가와 같게 입력하면 자동 복원`
            : `최종원가 직접 입력${isFx ? ` (${r.currency} 기준)` : ""} — 비우면 투입원가 자동 적용`;
          const inpHtml = `<input type="text" inputmode="decimal" class="final-cost-inp money${hasAdj ? " cost-adj" : ""}" data-ext-final="${i}" value="${esc(inpVal)}" title="${esc(adjTitle)}" aria-label="${esc(r.name || "")} 최종원가">`;
          return `<td class="num final-cost-cell">${fxInpWrap(isFx, r.currency, inpHtml)}${isFx ? `<span class="cell-cost">${won(r.total_cost)}</span>` : ""}</td>`;
        }
      },
      {
        b: "@base_cost", t: "skip", l: "투입원가",
        th: `<th title="월별 투입 MM × 해당 월 적용 기준단가의 합계 (자동 계산)">투입원가</th>`,
        cell: r => `<td class="num cost-cell-ro cost-base-ro">${won(r.base_total_cost)}</td>`
      },
      {
        b: "@avg_rate", t: "skip", l: "평균단가",
        th: `<th title="투입원가 ÷ 총 MM (자동 계산)">평균단가</th>`,
        cell: r => `<td class="num cost-cell-ro">${r.total_mm > 0 ? won(r.avg_rate) : "-"}</td>`
      }
    ];

    // [기준단가] 접기/펼치기 동적 1~3열 (최초 / 1차 변경 / 2차 변경)
    const rateCols = [];
    if (showRates) {
      const hasStep1 = rows.some(r => r.effective_snapshot && r.effective_snapshot.chg1_ym);
      const hasStep2 = rows.some(r => r.effective_snapshot && r.effective_snapshot.chg2_ym);
      const makeRateCell = (r, i, stage) => {
        const snap = r.effective_snapshot || { base: 0, chg1_ym: "", chg1_rate: 0, chg2_ym: "", chg2_rate: 0 };
        const val = stage === 0 ? snap.base : stage === 1 ? (snap.chg1_ym ? snap.chg1_rate : null) : (snap.chg2_ym ? snap.chg2_rate : null);
        const ym = stage === 1 ? snap.chg1_ym : stage === 2 ? snap.chg2_ym : "";
        const body = val !== null
          ? `<span>${won(val)}</span>${ym ? `<span class="rate-ym">${esc(ymShort(ym))}~</span>` : ""}`
          : `<span class="muted">-</span>`;
        if (!isExt) return `<td class="num rate-ro-cell">${body}</td>`;
        return `<td class="num rate-edit-td"><button type="button" class="rate-chip-btn${r.rate_overridden ? " is-ov" : ""}" data-act="openRateOverrideModal" data-args="${args(i)}" title="클릭하여 기준단가 및 1·2차 변경월 수정">${body}</button></td>`;
      };
      rateCols.push({ b: "@rate0", t: "skip", l: "기준단가(최초)", th: `<th title="${isExt ? "클릭하여 기준단가 및 변경월 수정" : "내부 기준단가 (읽기 전용 · 기준정보에서 관리)"}">기준단가</th>`, cell: (r, _b, i) => makeRateCell(r, i, 0) });
      if (hasStep1) rateCols.push({ b: "@rate1", t: "skip", l: "기준단가(변경1)", th: `<th>기준단가(변경1)</th>`, cell: (r, _b, i) => makeRateCell(r, i, 1) });
      if (hasStep2) rateCols.push({ b: "@rate2", t: "skip", l: "기준단가(변경2)", th: `<th>기준단가(변경2)</th>`, cell: (r, _b, i) => makeRateCell(r, i, 2) });
    }

    // 제안 · 부가정보 열은 기술등급 다음(총 MM 앞) — 달별 열 뒤에 있으면 찾기 어려움
    //  붙여넣기에서는 건너뜀(ps) — 엑셀 원가상세 순서(… 성명 · 직급 · 총 MM …)를 그대로 붙여 넣게
    const propShown = showProp ? cfg.propCols.map(x => Object.assign({}, x, { ps: true })) : [];
    const coreCols = cfg.coreCols.slice(0, -1).concat(propShown, cfg.coreCols.slice(-1));
    const leadCols = (showOrg ? cfg.orgCols : []).concat(coreCols, costCols, rateCols);

    // 월별 MM 열 — 헤더에는 변경선 없음; tbody 셀에만 인력별 실제 변경월 4px 연한 색띠 적용
    const stepClassOf = (r, m) => {
      const snap = r.effective_snapshot;
      if (!snap) return "";
      if (snap.chg2_ym && m === snap.chg2_ym) return "rate-step-2";
      if (snap.chg1_ym && m === snap.chg1_ym) return "rate-step-1";
      return "";
    };
    const mCols = monthCols(months, "mm", (m) => (r, base) => {
      const stCls = stepClassOf(r, m);
      const curWon = won(r.calc[m].rate);
      const title = stCls === "rate-step-2"
        ? `${m}부터 2차 변경단가 ${curWon}`
        : stCls === "rate-step-1" ? `${m}부터 1차 변경단가 ${curWon}` : "";
      return `<td${stCls ? ` class="${stCls}" title="${esc(title)}"` : ""}>${mmInp(`${base}.mm.${m}`, r.calc[m].mm || "", `${m} MM`)}</td>`;
    }).map(mc => Object.assign(mc, { noRowspan: true }));

    const all = leadCols.concat(mCols);

    const isSb = !!(o.sandbox && o.sandbox.active);
    const diffSet = isSb ? sandboxDiffSet(list, p, o.sandbox) : new Set();
    const filterOn = isSb && !!o.sbDiffOnly && diffSet.size > 0;
    const sbChipHtml = isSb ? sandboxDiffChip(diffSet.size, !!o.sbDiffOnly) : "";

    // 통합 읽기 전용 월별 금액 2행 (내부 · 외주 공통) — 변경 필터 클래스 1·2행 동기화
    const afterRow = showMa ? (r, i) => {
      const cls2 = ["labor-amt-row", i === selIdx ? "row-selected" : "", diffSet.has(i) ? "sim-diff-row" : "", filterOn && !diffSet.has(i) ? "sim-diff-hidden" : ""].filter(Boolean).join(" ");
      return `<tr class="${cls2}" data-row="${i}">
        ${months.map(m => {
          const cell = r.calc[m] || { cost: 0, diff_amt: 0 };
          const stCls = stepClassOf(r, m);
          const hasDiff = Math.abs(num(cell.diff_amt)) >= 0.5;
          const cls = ["num", stCls, hasDiff ? "adj-month" : ""].filter(Boolean).join(" ");
          const tip = hasDiff ? ` title="${esc(m)} 투입원가 ${won(cell.raw_cost)} + 최종원가 보정 ${cell.diff_amt > 0 ? "+" : ""}${won(cell.diff_amt)}"` : "";
          return `<td class="${cls}"${tip}>${num(cell.cost) ? won(cell.cost) : "-"}</td>`;
        }).join("")}
      </tr>`;
    } : o.after;

    const totalMm = sumBy(rows, r => r.total_mm);
    const totalBaseCost = sumBy(rows, r => r.base_total_cost);
    const totalAvgRate = totalMm > 0 ? PC.pyRound(totalBaseCost / totalMm, 0) : 0;
    const preCostSpan = (showOrg ? cfg.orgCols.length : 0) + coreCols.length;
    const foot = rows.length
      ? `<tr class="total"><td></td><td colspan="${preCostSpan}" class="l">합계 · ${mmFmt(totalMm)} MM${list === "internal_labor" && num(p.ot_cost) ? ` (OT비용 ${won(p.ot_cost)} 포함${showMa ? " · 월별 금액은 OT 제외" : ""})` : ""}</td>`
        + `<td class="num">${won(o.total)}${list === "internal_labor" && num(p.ot_cost) ? `<span class="cell-cost">OT 포함</span>` : ""}</td>`
        + `<td class="num">${won(totalBaseCost)}</td>`
        + `<td class="num">${totalMm > 0 ? won(totalAvgRate) : "-"}</td>`
        + (rateCols.length ? `<td colspan="${rateCols.length}"></td>` : "")
        + months.map(m => {
          const mMm = sumBy(rows, r => r.calc[m].mm);
          const mCost = sumBy(rows, r => r.calc[m].cost);
          const mmTxt = mMm ? mmFmt(mMm) : (showMa && mCost ? mmFmt(0) : "-");
          const costSub = showMa ? `<span class="cell-cost">${mCost ? won(mCost) : "-"}</span>` : "";
          return `<td class="num">${mmTxt}${costSub}</td>`;
        }).join("")
        + `</tr>`
      : "";

    const fxBarHtml = `<div class="formula-bar" id="laborFormulaBar" data-list="${esc(list)}">${renderFormulaBar(list, p, c, selIdx)}</div>`;
    const syncBannerHtml = renderSyncBanner(list, p, !!o.syncDismissed);

    return head(o.icon, o.title, GRID_HINT, sbChipHtml + grpBtns + syncBtn + (o.extraBtns || "") + viewBtn + sortBtn(list) + btn(o.addLabel, "addRow", [list], "primary sm", "", "plus"))
      + (o.top || "")
      + syncBannerHtml
      + fxBarHtml
      + empNotes(list, p)
      + gridTable({
          list, rows, cols: all, newLabel: "이름 입력", newKey: "name", foot,
          after: afterRow, twoRow: showMa, freezeTo: "name",
          rowCls: (_r, i) => [i === selIdx ? "row-selected" : "", diffSet.has(i) ? "sim-diff-row" : "", filterOn && !diffSet.has(i) ? "sim-diff-hidden" : ""].filter(Boolean).join(" "),
          rowBtn: (r, i) => btn("", "splitRow", [list, i], "icon-only ghost", "이 달부터 나누기 — 승진 · 직급 변경: 고른 달부터의 MM 을 새 줄로 (사번/ID 는 같음)", "split")
        });
  }

  const mmTarget = (list, r, base, i) => `<td class="c nowrap-cell"><div class="cell-flex">${mmInp(`${base}.target_mm`, r.target_mm !== undefined ? r.target_mm : r.total_mm, "총 MM")}<button class="btn sm icon-only" data-act="distribute" data-args="${args(list, i)}" title="총 MM 을 전체 기간에 고르게 나눔" aria-label="고르게 배분">${icon("distribute")}</button><button class="btn sm icon-only" data-act="distributeRange" data-args="${args(list, i)}" title="기간을 골라 그 기간에만 나눔" aria-label="기간 배분">${icon("range")}</button></div></td>`;

  function ratioBanner(c) {
    const ir = c.summary && c.summary.internal_ratio;
    if (!ir || !(ir.target > 0) || ir.met) return "";
    const unit = ir.basis === "cost" ? "인건비" : "공수(MM)";
    const extra = ir.basis === "mm" && ir.convert_mm > 0 ? ` — 외주→내부 약 ${ir.convert_mm} MM 전환 필요` : "";
    return `<p class="note-warn">내부인력 최소 비율 미달 (${unit} 기준 ${ir.actual.toFixed(1)}% / 목표 ${ir.target}%, ${ir.gap.toFixed(1)}%p 부족${extra})</p>`;
  }

  function renderTopDownCmpRows(p, aCalc, bCalc, cmp, openMap, scopeKey, isSim, s, editBtn, editMode) {
    const aSum = aCalc.summary, bSum = bCalc.summary;
    const aIr = aSum.internal_ratio || {}, bIr = bSum.internal_ratio || {};
    const byKey = Object.fromEntries((cmp.summary || []).map(x => [x.key, x]));
    const dcls = (d, goodPos) => (!d ? "muted" : (d > 0) === goodPos ? "up-good" : "up-bad");
    const dWon = (d, goodPos) => (!d ? '<span class="muted">-</span>' : `<span class="${dcls(d, goodPos)}">${d > 0 ? "+" : "-"}${baseAmt(Math.abs(d), p)}</span>`);
    const dPp = (d, goodPos = true) => (Math.abs(num(d)) < 0.05 ? '<span class="muted">-</span>' : `<span class="${dcls(d, goodPos)}">${d > 0 ? "+" : ""}${num(d).toFixed(1)}%p</span>`);
    const dMm = (d, goodPos = true) => (Math.abs(num(d)) < 0.005 ? '<span class="muted">-</span>' : `<span class="${dcls(d, goodPos)}">${d > 0 ? "+" : ""}${mmFmt(d)} MM</span>`);
    const actTd = key => isSim ? `<td class="col-sim sim-act-cell">${editBtn ? editBtn(key) : ""}</td>` : "";
    const colSpan = isSim ? 5 : 4;

    const aCostPct = aSum.revenue > 0 ? `${((aSum.total_cost / aSum.revenue) * 100).toFixed(1)}%` : "-";
    const bCostPct = bSum.revenue > 0 ? `${((bSum.total_cost / bSum.revenue) * 100).toFixed(1)}%` : "-";
    const aMarg = aSum.revenue > 0 ? `${aSum.margin_rate.toFixed(1)}%` : "-";
    const bMarg = bSum.revenue > 0 ? `${bSum.margin_rate.toFixed(1)}%` : "-";
    const dProf = PC.pyRound(bSum.profit - aSum.profit, 2);
    const dMarg = PC.pyRound(bSum.margin_rate - aSum.margin_rate, 2);
    const dCost = PC.pyRound(bSum.total_cost - aSum.total_cost, 2);
    const dRev = PC.pyRound(bSum.revenue - aSum.revenue, 2);
    const dGap = PC.pyRound(bSum.hurdle_gap - aSum.hurdle_gap, 2);
    const editMap = { revenue: "rev", internal_labor: "int", external_labor: "ext", expense: "exp" };

    // Top 5-line P&L + Hurdle
    let html = `
      <tr class="rev-row${isSim && editMode === "rev" ? " sim-editing" : ""}">
        <td class="l"><b>계약 매출</b></td>
        <td class="num col-base sim-val-col">${amtPct(`<b>${baseAmt(aSum.revenue, p)}</b>`)}</td>
        <td class="num col-sim sim-val-col">${amtPct(`<b>${baseAmt(bSum.revenue, p)}</b>`)}</td>
        ${actTd("revenue")}
        <td class="num sim-diff-col">${amtPct(dWon(dRev, true))}</td>
      </tr>
      <tr class="em">
        <td class="l"><b>총 원가</b></td>
        <td class="num col-base sim-val-col">${amtPct(`<b>${baseAmt(aSum.total_cost, p)}</b>`, aCostPct !== "-" ? `(${aCostPct})` : "", "muted")}</td>
        <td class="num col-sim sim-val-col">${amtPct(`<b>${baseAmt(bSum.total_cost, p)}</b>`, bCostPct !== "-" ? `(${bCostPct})` : "", "muted")}</td>
        ${actTd("")}
        <td class="num sim-diff-col">${amtPct(dWon(dCost, false))}</td>
      </tr>
      <tr class="profit-row">
        <td class="l"><b>예상 이익 · 이익률</b></td>
        <td class="num col-base sim-val-col">${amtPct(`<b>${baseAmt(aSum.profit, p)}</b>`, aMarg !== "-" ? `(${aMarg})` : "")}</td>
        <td class="num col-sim sim-val-col">${amtPct(`<b>${baseAmt(bSum.profit, p)}</b>`, bMarg !== "-" ? `(${bMarg})` : "", bSum.revenue > 0 ? (bSum.hurdle_met ? "ok" : "bad") : "")}</td>
        ${actTd("")}
        <td class="num sim-diff-col">${amtPct(dWon(dProf, true), dPp(dMarg, true))}</td>
      </tr>
      <tr>
        <td class="l">목표 허들률${bSum.revenue > 0 && bSum.hurdle_rate > 0 ? ` <span class="tag ${bSum.hurdle_met ? "ok" : "bad"}">${bSum.hurdle_met ? "달성" : "미달"}</span>` : ""}</td>
        <td class="num col-base sim-val-col">${aSum.hurdle_rate.toFixed(1)}%</td>
        <td class="num col-sim sim-val-col">${isSim ? `<div class="sim-inp-grp"><input type="number" step="0.1" class="sim-inline-inp" data-sim-bind="target_hurdle_rate" value="${esc(!PC.isBlank(s.target_hurdle_rate) ? s.target_hurdle_rate : bSum.hurdle_rate)}" aria-label="목표 허들률"><span class="sim-unit">%</span></div>` : `${bSum.hurdle_rate.toFixed(1)}%`}</td>
        ${actTd("")}
        <td class="num sim-diff-col">${dPp(bSum.hurdle_rate - aSum.hurdle_rate, false)}</td>
      </tr>
      <tr>
        <td class="l">허들 대비 차이</td>
        <td class="num col-base sim-val-col">${aSum.hurdle_gap >= 0 ? "+" : ""}${aSum.hurdle_gap.toFixed(1)}%p</td>
        <td class="num col-sim sim-val-col"><b>${bSum.hurdle_gap >= 0 ? "+" : ""}${bSum.hurdle_gap.toFixed(1)}%p</b></td>
        ${actTd("")}
        <td class="num sim-diff-col">${dPp(dGap, true)}</td>
      </tr>
      <tr class="sec-divider"><td colspan="${colSpan}">원가 세부 내역 (통화 자동 분리)</td></tr>`;

    // Middle: 5 cost categories with expandable children
    const catKeys = ["internal_labor", "external_labor", "material", "expense", "custom_cost"];
    catKeys.forEach(k => {
      const x = byKey[k];
      if (!x) return;
      const canToggle = !!(x.children && x.children.length);
      const isOpen = !!openMap[k];
      const chev = canToggle ? `<span class="comp-chev">${isOpen ? icon("chevDown", "ic-xs") : icon("chevRight", "ic-xs")}</span>` : "";
      const cntTag = canToggle ? `<span class="comp-cnt">${x.children.length}</span>` : "";
      const editing = isSim && editMap[k] && editMode === editMap[k];
      const trCls = [editing ? "sim-editing" : "", canToggle ? "cg clickable" : "cg"].filter(Boolean).join(" ");
      const trAttr = ` class="${trCls}"${canToggle ? ` data-act="toggleCompGroup" data-args="${args(scopeKey, k)}" title="클릭하여 세부 항목 ${isOpen ? "접기" : "펼치기"}"` : ""}`;
      html += `<tr${trAttr}>
        <td class="l">${chev}${esc(x.label)}${cntTag}</td>
        <td class="num col-base sim-val-col">${amtPct(baseAmt(x.a, p))}</td>
        <td class="num col-sim sim-val-col">${amtPct(baseAmt(x.b, p))}</td>
        ${actTd(k)}
        <td class="num sim-diff-col">${amtPct(dWon(x.diff, false))}</td>
      </tr>`;
      if (canToggle && isOpen) {
        x.children.forEach(ch => {
          html += `<tr class="ci">
            <td class="l">${esc(ch.name)}</td>
            <td class="num col-base sim-val-col">${amtPct(baseAmt(ch.a, p))}</td>
            <td class="num col-sim sim-val-col">${amtPct(baseAmt(ch.b, p))}</td>
            ${actTd("")}
            <td class="num sim-diff-col">${amtPct(dWon(ch.diff, false))}</td>
          </tr>`;
        });
      }
    });

    // Bottom: 인력 구성 (공수 MM 기준, 총 투입 → 내부 → 외주 → 내부인력 목표)
    const aTot = num(aIr.total_mm), bTot = num(bIr.total_mm);
    const aInt = num(aIr.internal_mm), bInt = num(bIr.internal_mm);
    const aExt = num(aIr.external_mm), bExt = num(bIr.external_mm);
    const aIntP = aTot > 0 ? (aInt / aTot) * 100 : 0, bIntP = bTot > 0 ? (bInt / bTot) * 100 : 0;
    const aExtP = aTot > 0 ? (aExt / aTot) * 100 : 0, bExtP = bTot > 0 ? (bExt / bTot) * 100 : 0;
    const aTgtP = num(aIr.target), bTgtP = num(bIr.target);
    const aTgtMm = aTot > 0 && aTgtP > 0 ? PC.pyRound((aTot * aTgtP) / 100, 2) : 0;
    const bTgtMm = bTot > 0 && bTgtP > 0 ? PC.pyRound((bTot * bTgtP) / 100, 2) : 0;
    const bMmMet = bTgtP <= 0 || bIntP >= bTgtP;

    html += `
      <tr class="sec-divider"><td colspan="${colSpan}">인력 구성 (공수 MM 기준)</td></tr>
      <tr class="em">
        <td class="l"><b>총 투입</b></td>
        <td class="num col-base sim-val-col"><b>${mmFmt(aTot)} MM</b></td>
        <td class="num col-sim sim-val-col"><b>${mmFmt(bTot)} MM</b></td>
        ${actTd("")}
        <td class="num sim-diff-col">${dMm(bTot - aTot, false)}</td>
      </tr>
      <tr>
        <td class="l">내부 인력</td>
        <td class="num col-base sim-val-col">${amtPct(`${mmFmt(aInt)} MM`, `(${aIntP.toFixed(1)}%)`, "muted")}</td>
        <td class="num col-sim sim-val-col">${amtPct(`${mmFmt(bInt)} MM`, `(${bIntP.toFixed(1)}%)`, "muted")}</td>
        ${actTd("")}
        <td class="num sim-diff-col">${amtPct(dMm(bInt - aInt, true), dPp(bIntP - aIntP, true))}</td>
      </tr>
      <tr>
        <td class="l">외주 인력</td>
        <td class="num col-base sim-val-col">${amtPct(`${mmFmt(aExt)} MM`, `(${aExtP.toFixed(1)}%)`, "muted")}</td>
        <td class="num col-sim sim-val-col">${amtPct(`${mmFmt(bExt)} MM`, `(${bExtP.toFixed(1)}%)`, "muted")}</td>
        ${actTd("")}
        <td class="num sim-diff-col">${amtPct(dMm(bExt - aExt, false), dPp(bExtP - aExtP, false))}</td>
      </tr>
      ${(isSim || aTgtP > 0 || bTgtP > 0) ? `<tr>
        <td class="l">내부인력 목표${bTgtP > 0 ? ` <span class="tag ${bMmMet ? "ok" : "bad"}">${bMmMet ? "달성" : "미달"}</span>` : ""}</td>
        <td class="num col-base sim-val-col">${aTgtP > 0 ? `<span class="stack-main">${mmFmt(aTgtMm)} MM</span><span class="stack-pct">${aTgtP.toFixed(1)}%</span>` : "-"}</td>
        <td class="num col-sim sim-val-col">${isSim
          ? `<div class="sim-inp-grp"><input type="number" step="0.1" min="0" max="100" class="sim-inline-inp" data-sim-bind="min_internal_ratio" value="${esc(!PC.isBlank(s.min_internal_ratio) ? s.min_internal_ratio : bTgtP)}" aria-label="내부인력 목표율"><span class="sim-unit">%</span></div>${bTgtP > 0 ? `<span class="sub-fx-val">목표 ${mmFmt(bTgtMm)} MM</span>` : ""}`
          : (bTgtP > 0 ? `<span class="stack-main">${mmFmt(bTgtMm)} MM</span><span class="stack-pct">${bTgtP.toFixed(1)}%</span>` : "-")}</td>
        ${actTd("")}
        <td class="num sim-diff-col">${dPp(bTgtP - aTgtP, false)}</td>
      </tr>` : ""}`;
    return html;
  }


  PC._V = {
    views: {},
    args, btn, foldChip, del, money, inp, mmValStr, mmInp, fxBadge, baseAmt, shortPeriod,
    fxBreakdownLine, fxInpWrap, fxFootLine, sel, chk, field, head, subHead,
    empty, sumBy, amtPct, GRID_HINT, gridTable, monthCols, APPROVER_TITLES, levelOpts,
    systemCol, siteCol, offCol, propCols, deptChoices, deptColumn, sortBtn,
    rateChanges, rateTitle, rateNote, rateNotes, empCol, empNotes, empView,
    sandboxDiffSet, sandboxDiffChip, laborTab, renderFormulaBar, mmTarget, ratioBanner, renderTopDownCmpRows
  };
})(typeof window !== "undefined" ? window : globalThis);
