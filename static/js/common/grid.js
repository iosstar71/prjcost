// =============================================================================
// 엑셀처럼 쓰는 표 (table.grid — 내부 · 외주 인력) — 키보드 이동 · 붙여넣기 · 새 줄 · 오른쪽 채우기
//  표의 열 정의는 views.js 가 data-cols 에 넣어 둠 [{ b: 행 안의 자료 경로, t: 값 읽는 법, l: 머리글 이름 }]
//  자료를 바꾸는 일은 app.js 가 넘겨준 함수(h)로만: pushUndo · setValue · newRow · render
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { num } = PC;

  const MONTH = /^(\d{4})\s*[-./년]\s*(\d{1,2})/;
  const TRUE = /^(y|yes|true|1|o|v|✓|✔|예|포함)$/i;
  // 경비 분배 방식: 화면 이름 · 줄인 말 · 코드 모두 받음
  const MODE_OF = v => (/pct_revenue|매출\s*비율/.test(v) ? "pct_revenue" : /pct_cost|직접원가\s*비율|원가\s*비율/.test(v) ? "pct_cost" : /equal_active|투입월\s*균등/.test(v) ? "equal_active" : /mm_prop|투입공수|공수\s*비례/.test(v) ? "mm_prop" : /fill|매달|월별\s*동일|같은/.test(v) ? "fill_all" : /manual|직접|달마다/.test(v) ? "manual" : "equal_total");
  const parse = (t, raw) => {
    const v = String(raw === undefined || raw === null ? "" : raw).trim();
    if (t === "num") return v === "" ? 0 : num(v);
    if (t === "mm") return v === "" ? 0 : PC.pyRound(num(v), 2);   // MM 은 소수 둘째 자리까지 (0.25)
    if (t === "mode") return MODE_OF(v);
    if (t === "dept") return v === "공통" ? "" : v;
    if (t === "cat") return /외주/.test(v) || v === "mm_external" ? "mm_external" : /인비례|내부/.test(v) || v === "mm_internal" ? "mm_internal" : /기타|custom/.test(v) ? "custom" : "general";
    if (t === "blank-num") return v === "" ? "" : num(v);
    if (t === "bool") return TRUE.test(v);
    if (t === "month") { if (PC.DatePicker) { const pm = PC.DatePicker.parseMonth(v); return pm || ""; } const m = MONTH.exec(v); return m ? `${m[1]}-${m[2].padStart(2, "0")}` : ""; }
    return v;
  };
  // 엑셀이 복사한 글: 탭 = 칸, 줄바꿈 = 줄. 따옴표로 묶인 칸 안의 줄바꿈 · 탭도 처리
  function parseTsv(text) {
    const rows = [[]];
    let cur = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"' && cur === "") q = true;
      else if (ch === "\t") { rows[rows.length - 1].push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        rows[rows.length - 1].push(cur); cur = ""; rows.push([]);
      } else cur += ch;
    }
    rows[rows.length - 1].push(cur);
    while (rows.length && rows[rows.length - 1].every(c => c === "")) rows.pop();   // 끝 빈 줄
    return rows;
  }
  // 머리글째 복사했는지: 첫 줄의 칸이 표의 머리글 이름(성명 · 등급 · 2026-03 …)과 맞으면 그 열로
  function headerMap(first, cols) {
    const norm = s => String(s || "").replace(/\s|\(.*?\)/g, "").replace(/MM$/i, "").toLowerCase();
    const monthKey = s => { const m = MONTH.exec(String(s)); return m ? `${m[1]}-${m[2].padStart(2, "0")}` : null; };
    const idx = first.map(h => {
      const mk = monthKey(h);
      if (mk) return cols.findIndex(c => c.l === mk);
      const n = norm(h);
      return n ? cols.findIndex(c => norm(c.l) === n || (n.length >= 2 && norm(c.l).startsWith(n))) : -1;
    });
    return idx.filter(i => i >= 0).length >= Math.max(2, Math.ceil(first.filter(Boolean).length / 2)) ? idx : null;
  }

  const Grid = {
    h: null,
    init(h) {
      this.h = h;
      document.addEventListener("keydown", e => this.onKey(e), true);
      document.addEventListener("paste", e => this.onPaste(e));
      // 칸에 들어가면 값 전체를 골라 바로 덮어쓸 수 있게
      document.addEventListener("focusin", e => {
        const el = e.target;
        if (el.closest && el.closest("table.grid") && el.tagName === "INPUT" && /^(text|number)$/.test(el.type)) setTimeout(() => { try { if (document.activeElement === el) el.select(); } catch (er) { /* 이미 다시 그려짐 */ } }, 0);   // 그새 다른 칸으로 옮겼으면 그대로 (select 가 포커스를 되돌림)
      });
      document.addEventListener("change", e => this.onNewRow(e), true);
      // 칸 글자를 끌어 다른 칸에 놓는 브라우저 기본 동작은 막음 (잘못 끌면 값이 바뀜)
      ["dragstart", "drop"].forEach(t => document.addEventListener(t, e => { if (this.table(e.target)) e.preventDefault(); }, true));
      // 영역 고르기: Shift+화살표 · Shift+클릭 · 마우스로 끌기 → Ctrl+C 는 엑셀용 탭 글, Delete 는 영역 지우기
      document.addEventListener("pointerdown", e => this.onDown(e), true);
      document.addEventListener("pointerover", e => this.onOver(e));
      document.addEventListener("pointerup", () => { this.dragging = false; });
      document.addEventListener("copy", e => this.onCopy(e));
      if (PC.VGrid) PC.VGrid.init();   // 큰 표: 글자 칸 → 입력칸 · 찾기 칸
    },
    table: el => (el && el.closest ? el.closest("table.grid") : null),
    rows: tbl => [...tbl.tBodies[0].rows].filter(r => (r.dataset.row !== undefined && !r.classList.contains("labor-amt-row")) || r.classList.contains("new-row")),
    ctrl: td => (td ? td.querySelector("input[data-bind], select[data-bind], input[data-ext-final], input[data-new], .lz") : null),
    // 줄 번호 = 자료 순서 (새 줄 = 자료 수). 큰 표(data-v)는 보이는 줄만 그려져 있으므로 화면 순서가 아니라 data-row 로
    virt: tbl => !!(tbl && tbl.dataset.v),
    rowIdx(tbl, tr) {
      if (!this.virt(tbl)) return this.rows(tbl).indexOf(tr);
      if (!tr) return -1;
      if (tr.classList.contains("new-row")) return PC.VGrid.reg[tbl.dataset.list].data;
      return tr.dataset.row !== undefined && !tr.classList.contains("labor-amt-row") ? +tr.dataset.row : -1;
    },
    rowAt(tbl, r) {
      if (!this.virt(tbl)) return this.rows(tbl)[r];
      const n = PC.VGrid.reg[tbl.dataset.list].data;
      return r === n ? tbl.tBodies[0].querySelector("tr.new-row") : tbl.tBodies[0].querySelector(`tr[data-row="${r}"]:not(.labor-amt-row)`);
    },
    count(tbl) { if (!this.virt(tbl)) return this.rows(tbl).length; const v = PC.VGrid.reg[tbl.dataset.list]; return v.data + (v.hasNew ? 1 : 0); },
    cols: tbl => (tbl && tbl.dataset && tbl.dataset.cols ? JSON.parse(tbl.dataset.cols) : []),
    // 열 = 칸 위치 (첫 칸은 지우기 버튼). 입력칸이 없는 칸(자동 계산된 달 금액 등)이 있어도 열이 어긋나지 않음
    pos(el) {
      const tbl = this.table(el), tr = el.closest("tr"), td = el.closest("td");
      return { tbl, r: this.rowIdx(tbl, tr), c: td ? td.cellIndex - 1 : -1 };
    },
    // r 줄의 c 열로. 그 칸에 입력칸이 없으면 dir 방향(없으면 왼쪽)으로 가장 가까운 칸
    focusAt(tbl, r, c, dir) {
      if (r < 0 || r >= this.count(tbl)) return false;
      if (this.virt(tbl) && !this.rowAt(tbl, r)) tbl = PC.VGrid.reveal(tbl, r);   // 화면 밖 줄: 그 줄로 스크롤해 그림
      const row = tbl && this.rowAt(tbl, r);
      if (!row) return false;
      const cells = row.cells;
      const at = k => this.ctrl(cells[k + 1]);
      const step = dir || -1;
      for (let k = c; k >= 0 && k < cells.length - 1; k += step) { const el = at(k); if (el) { el.focus(); return true; } }
      for (let k = c; k >= 0; k--) { const el = at(k); if (el) { el.focus(); return true; } }
      return false;
    },

    // ---- 영역 (sel: 같은 표 안의 시작 칸 a · 끝 칸 b, 줄 r · 열 c) ----
    sel: null,
    dragging: false,
    cellAt(e) {
      const td = e.target && e.target.closest ? e.target.closest("td") : null, tbl = this.table(td);
      if (!td || !tbl || td.cellIndex < 1) return null;
      const r = this.rowIdx(tbl, td.parentElement);
      return r < 0 ? null : { tbl, r, c: td.cellIndex - 1 };
    },
    // 그린 뒤 붙이는 class(cell-sel · fz* · rz*)를 새로 만들면 common/morph.js 의 KEEP_CLS 에도 (바뀐 부분만 다시 그릴 때 지우지 않게)
    paint() {
      document.querySelectorAll("table.grid td.cell-sel").forEach(td => td.classList.remove("cell-sel"));
      const s = this.sel;
      if (!s || !s.tbl.isConnected || this.single()) return;
      const [r0, r1, c0, c1] = this.box();
      for (let r = r0; r <= r1; r++) { const row = this.rowAt(s.tbl, r); if (row) for (let c = c0; c <= c1; c++) { const td = row.cells[c + 1]; if (td) td.classList.add("cell-sel"); } }
    },
    box() { const { a, b } = this.sel; return [Math.min(a.r, b.r), Math.max(a.r, b.r), Math.min(a.c, b.c), Math.max(a.c, b.c)]; },
    single() { const s = this.sel; return !s || (s.a.r === s.b.r && s.a.c === s.b.c); },
    onDown(e) {
      const at = this.cellAt(e);
      if (!at) { if (this.sel && !(e.target.closest && e.target.closest(".modal, .toast"))) { this.sel = null; this.paint(); } return; }
      if (e.target.closest("button")) return;
      if (e.shiftKey && this.sel && this.sel.tbl === at.tbl) { this.sel.b = at; e.preventDefault(); this.paint(); return; }
      this.sel = { tbl: at.tbl, a: at, b: at };
      this.dragging = e.button === 0;
      this.paint();
    },
    onOver(e) {
      if (!this.dragging || !this.sel) return;
      const at = this.cellAt(e);
      if (!at || at.tbl !== this.sel.tbl || (at.r === this.sel.b.r && at.c === this.sel.b.c)) return;
      this.sel.b = at;
      this.paint();
    },
    cellText(td) {
      const el = this.ctrl(td);
      if (!el) return (td ? td.textContent : "").replace(/\s+/g, " ").trim();
      if (el.classList.contains("lz")) return el.dataset.v !== undefined ? el.dataset.v : el.textContent;   // 큰 표의 글자 칸
      if (el.type === "checkbox") return el.checked ? "Y" : "";
      return String(el.value === undefined ? "" : el.value);
    },
    rangeTsv() {
      const t = this.sel.tbl, [r0, r1, c0, c1] = this.box(), out = [];
      for (let r = r0; r <= r1; r++) {
        const row = this.rowAt(t, r) || (this.virt(t) ? PC.VGrid.ghostRow(t, r) : null);   // 화면 밖 줄은 따로 만들어 읽음
        if (!row || row.classList.contains("new-row")) continue;
        const line = [];
        for (let c = c0; c <= c1; c++) line.push(this.cellText(row.cells[c + 1]).replace(/[\t\r\n]+/g, " "));
        out.push(line.join("\t"));
      }
      return out.join("\r\n");
    },
    onCopy(e) {
      if (this.single() || !this.sel.tbl.isConnected) return;
      e.preventDefault();
      e.clipboardData.setData("text/plain", this.rangeTsv());
      const [r0, r1, c0, c1] = this.box();
      PC.UI.toast(`${r1 - r0 + 1}줄 × ${c1 - c0 + 1}칸을 복사했습니다 — 엑셀이나 다른 칸에 붙여 넣으세요.`);
    },
    clearRange() {
      const tbl = this.sel.tbl, cols = this.cols(tbl), list = tbl.dataset.list, n = this.h.listAt(list).length, [r0, r1, c0, c1] = this.box();
      let cells = 0;
      this.h.pushUndo();
      for (let r = r0; r <= Math.min(r1, n - 1); r++) for (let c = c0; c <= c1; c++) {
        const col = cols[c];
        if (!col || ["skip", "mode", "cat"].includes(col.t)) continue;   // 읽기 칸 · 고르는 방식은 그대로
        this.h.setCell(list, r, col.b, parse(col.t, ""));
        cells++;
      }
      this.sel = null;
      this.h.render();
      PC.UI.toast(`${cells}칸을 지웠습니다. Ctrl+Z 로 되돌릴 수 있습니다.`);
    },

    onKey(e) {
      if (e.isComposing || e.keyCode === 229) return;   // 한글 조합 중: 칸을 옮기면 글자가 두 번 들어가고 화면이 깜빡임
      const el = e.target, tbl = this.table(el);
      if (!tbl || !(el.matches("input, select"))) return;
      const { r, c } = this.pos(el);
      if (r < 0 || c < 0) return;
      const caretAt = (end) => { try { return el.selectionStart === el.selectionEnd && el.selectionStart === (end ? el.value.length : 0); } catch (er) { return true; } };
      const textLike = el.tagName === "INPUT" && /^(text|number)$/.test(el.type);
      const allSel = () => { try { return el.selectionStart === 0 && el.selectionEnd === el.value.length; } catch (er) { return true; } };
      if ((e.key === "Delete" || e.key === "Backspace") && !this.single() && this.sel.tbl === tbl) { e.preventDefault(); e.stopPropagation(); return this.clearRange(); }
      if (e.shiftKey && /^Arrow/.test(e.key) && (!textLike || /Up|Down/.test(e.key) || allSel() || el.type === "number")) {   // 영역 넓히기
        if (!this.sel || this.sel.tbl !== tbl) this.sel = { tbl, a: { tbl, r, c }, b: { tbl, r, c } };
        const b = this.sel.b, max = this.count(tbl) - 1;
        const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
        this.sel.b = { tbl, r: Math.max(0, Math.min(max, b.r + d[0])), c: Math.max(0, Math.min(this.cols(tbl).length - 1, b.c + d[1])) };
        e.preventDefault(); e.stopPropagation();
        this.paint();
        return;
      }
      if (!e.shiftKey && !e.ctrlKey && !e.metaKey && this.sel && !/^(Shift|Control|Meta|Alt)$/.test(e.key)) { this.sel = null; this.paint(); }
      let to = null;
      const nextVisRow = (from, step) => {
        if (this.virt(tbl)) return PC.VGrid.step(tbl, from, step);
        const allRows = this.rows(tbl);
        for (let nr = from + step; nr >= 0 && nr < allRows.length; nr += step) {
          if (!allRows[nr].classList.contains("sim-diff-hidden")) return nr;
        }
        return -1;
      };
      if (e.key === "ArrowDown" || (e.key === "Enter" && !e.shiftKey)) to = [nextVisRow(r, 1), c, -1];
      else if (e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey)) to = [nextVisRow(r, -1), c, -1];
      else if (e.key === "ArrowLeft" && (el.type === "checkbox" || el.tagName === "SELECT" || (textLike && (el.type === "number" || caretAt(false))))) to = [r, c - 1, -1];
      else if (e.key === "ArrowRight" && (el.type === "checkbox" || el.tagName === "SELECT" || (textLike && (el.type === "number" || caretAt(true))))) to = [r, c + 1, 1];
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") { e.preventDefault(); e.stopPropagation(); return this.fillRight(el); }
      if (!to) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter" && el.dataset.new) { el.blur(); return; }   // 새 줄: 값이 있으면 change 로 추가됨
      if (!this.focusAt(tbl, to[0], to[1], to[2]) && e.key === "Enter") el.blur();   // 마지막 줄에서 Enter = 확정만
    },

    // 새 줄의 이름 칸: 값을 넣으면 한 줄 추가하고 그 줄의 다음 칸으로
    onNewRow(e) {
      const el = e.target;
      if (!el.dataset || !el.dataset.new) return;
      e.stopPropagation();
      const name = el.value.trim();
      if (!name) return;
      const list = el.dataset.new, cols = this.cols(this.table(el));
      if (!cols.length) return;
      this.h.pushUndo();
      const i = this.h.newRow(list);
      const k = Math.max(0, cols.findIndex(c => c.b === (el.dataset.newKey || cols[0].b)));   // 새 줄에 친 글이 들어갈 열 (보통 첫 열, 인력 표는 성명)
      this.h.setCell(list, i, cols[k].b, parse(cols[k].t, name));
      const next = cols[k + 1];
      this.h.render(next ? `${list}.${i}.${next.b}` : `${list}.${i}${cols[k].b ? "." + cols[k].b : ""}`);
    },

    // 오른쪽 채우기: 이 달 값을 뒤의 모든 달에 (Ctrl+R) — 인력 MM · 경비 월별 금액
    fillRight(el) {
      const tbl = this.table(el), { r, c } = this.pos(el), cols = this.cols(tbl), list = tbl && tbl.dataset ? tbl.dataset.list : "";
      if (!list || !cols[c] || !cols[c].fill || r >= this.h.listAt(list).length) return;
      const v = parse(cols[c].t, el.value);
      if (!PC.inRange(v, cols[c].t)) return PC.UI.toast("숫자가 너무 커서 채우지 않았습니다.", "error");
      this.h.pushUndo();
      for (let k = c; k < cols.length; k++) if (cols[k].fill) this.h.setCell(list, r, cols[k].b, v);
      this.h.render(el.dataset.bind);
      PC.UI.toast(`${cols[c].l} 부터 끝 달까지 ${v.toLocaleString("ko-KR")} 으로 채웠습니다.`);
    },

    // 엑셀에서 복사한 영역 붙여넣기: 고른 칸부터 (머리글째 복사했으면 머리글 이름으로 열을 맞춤), 모자라는 줄은 추가
    onPaste(e) {
      const el = e.target, tbl = this.table(el);
      if (!tbl) return;
      const text = (e.clipboardData || window.clipboardData).getData("text/plain") || "";
      if (!/[\t\n\r]/.test(text.replace(/[\r\n]+$/, ""))) return;   // 한 칸 값은 브라우저가 그대로 붙여넣음
      if (this.pos(el).r < 0) return;
      e.preventDefault();
      this.paste(tbl, el, parseTsv(text));
    },
    paste(tbl, el, data) {
      const cols = this.cols(tbl), list = tbl && tbl.dataset ? tbl.dataset.list : "", { r, c } = this.pos(el);
      if (!list || !cols.length) return;
      let colIdx = null, lines = data;
      const hm = headerMap(data[0] || [], cols);
      if (hm) { colIdx = hm; lines = data.slice(1); }
      if (!lines.length) return;
      this.h.pushUndo();
      // 머리글 없이 붙일 때 열 순서: 고른 칸부터, 붙여넣기에서 건너뛰는 칸(ps — 사번/ID)은 빼고 (고른 칸이면 그대로)
      const seq = cols.map((x, i) => i).filter(i => i >= c && (i === c || !cols[i].ps));
      let cells = 0, added = 0, unknown = 0, tooBig = 0;
      lines.forEach((line, i) => {
        const row = r + i;
        if (row >= this.h.listAt(list).length) { this.h.newRow(list); added++; }
        line.forEach((raw, j) => {
          const ci = colIdx ? colIdx[j] : seq[j];
          const col = cols[ci];
          if (ci === undefined || ci < 0 || !col) return;
          if (col.t === "skip") return;   // 읽기만 하는 칸 (마스터에서 정한 이름 등)
          const v = parse(col.t, raw);
          if (!PC.inRange(v, col.t)) { tooBig++; return; }   // 너무 큰 수는 그 칸만 건너뜀
          this.h.setCell(list, row, col.b, v);
          cells++;
          if (["grade", "vendor", "area", "dept", "site", "tech_grade"].includes(col.b)) unknown += this.h.known(list, col.b, v) ? 0 : 1;
        });
      });
      const fb = cols[colIdx ? Math.max(0, colIdx.find(x => x >= 0)) : c].b;
      this.h.render(fb ? `${list}.${r}.${fb}` : `${list}.${r}`);
      PC.UI.toast(`${lines.length}줄 · ${cells}칸을 붙여 넣었습니다${added ? ` (새 인력 ${added}명)` : ""}${unknown ? ` — 기준정보에 없는 등급 · 업체 · 영역 ${unknown}칸은 빨갛게 표시` : ""}${tooBig ? ` — 너무 큰 숫자 ${tooBig}칸은 건너뜀` : ""}. Ctrl+Z 로 되돌릴 수 있습니다.`, unknown || tooBig ? "error" : "ok");
    },
    _test: { parseTsv, headerMap, parse }
  };

  // 왼쪽 열 고정: table[data-freeze=N] 의 앞 N 칸을 가로 스크롤해도 제자리에 (칸마다 왼쪽 위치는 머리 줄 너비로)
  //  합친 칸(colspan)이 고정 범위를 넘으면 그 칸은 함께 움직임 (합계 줄 제목 등)
  //  너비는 모든 표를 먼저 다 재고 나서 씀 (재기 · 쓰기를 섞으면 표마다 화면 배치를 다시 계산함), 값이 같으면 쓰지 않음
  Grid.freeze = root => [...(root || document).querySelectorAll("table[data-freeze]")].map(t => {
    const n = +t.dataset.freeze, head = t.tHead && t.tHead.rows[0];
    if (!head || !n) return null;
    const left = [0], pre = t._fz;   // 큰 표: 방금 잰 너비 (vgrid.mount) — 한 번만 씀
    t._fz = null;
    for (let k = 0; k < n && k < head.cells.length; k++) left.push(left[k] + (pre ? pre.ws[k] : head.cells[k].getBoundingClientRect().width));
    const wrap = t.closest(".tbl-wrap");
    return { t, n, left, wrap, ww: pre ? pre.ww : wrap ? wrap.clientWidth : 0 };
  }).filter(Boolean).forEach(({ t, n, left, wrap, ww }) => {
    const setVar = (k, v) => { if (t.style.getPropertyValue(k) !== v) t.style.setProperty(k, v); };
    const tooWide = !wrap || left[left.length - 1] > ww * 0.75;
    // 좁은 화면(태블릿 등)에서 앞 열 전체가 75%를 넘으면 고정을 끄지 않고 마지막 고정 열(성명) 1칸만 단독 고정
    const singleCol = tooWide && n >= 2 && wrap && (left[n] - left[n - 1]) < ww * 0.5 ? n - 1 : -1;
    const off = tooWide && singleCol < 0;
    left.forEach((v, k) => setVar(`--fz${k}`, k === 0 && singleCol >= 0 ? "0px" : `${v}px`));
    [...t.rows].forEach(row => {
      if (row.classList.contains("labor-amt-row")) return;   // rowspan="2" 하단 월별 금액 행은 좌측 고정 열이 없음
      let col = 0;
      for (const cell of row.cells) {
        if (col >= n) break;   // 고정 범위 뒤 칸은 고정 표시가 붙지 않음 (큰 표에서 칸마다 훑지 않게)
        const span = cell.colSpan || 1;
        const isSingle = singleCol >= 0 && col === singleCol && span === 1;
        const inside = singleCol >= 0 ? isSingle : (!off && col + span <= n);
        cell.classList.toggle("fz", inside);
        cell.classList.toggle("fz-last", singleCol >= 0 ? isSingle : (inside && col + span === n));
        for (let k = 0; k < n; k++) {
          const activeK = singleCol >= 0 ? (isSingle && k === 0) : (inside && col === k);
          cell.classList.toggle(`fz${k}`, activeK);
        }
        // 고정 범위에서 시작해 넘어가는 칸(합계 줄 제목): 칸은 움직이고 글자만 제자리에
        if (!off && singleCol < 0 && !inside && col < n && span > 1 && cell.textContent.trim() && !cell.querySelector(".fz-text")) {
          const t2 = document.createElement("span");
          t2.className = `fz-text fz${col}`;
          while (cell.firstChild) t2.appendChild(cell.firstChild);
          cell.appendChild(t2);
        }
        col += span;
      }
    });
  });
  // 열 너비: 머리글 칸 오른쪽 경계를 끌어 넓히거나 좁힘, 두 번 누르면 기본(내용에 맞춤)으로
  //  너비는 이 브라우저에만 기억 (화면 설정 — 프로젝트 파일에는 넣지 않음). 표 열쇠 = 탭 + 표 이름, 열 열쇠 = 머리글 글자
  const RZ_KEY = "prjcost.colWidths";
  const rzLoad = () => { try { return JSON.parse(localStorage.getItem(RZ_KEY) || "{}") || {}; } catch (e) { return {}; } };
  const rzSave = all => { try { localStorage.setItem(RZ_KEY, JSON.stringify(all)); } catch (e) {} };
  const rzTableKey = (t, scope, i) => `${scope}:${t.dataset.list || [...t.classList].filter(c => c !== "grid" && c !== "rz").join(".") || "t"}:${i}`;
  const rzColKey = (th, seen) => {
    const base = (th.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40) || "#";
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] > 1 ? `${base}#${seen[base]}` : base;
  };
  // 내용 너비 재기: 입력칸 · 고르기는 글자 너비(값 또는 안내 글자), 나머지는 그려진 너비
  let fitCtx = null;
  const textW = (el, txt) => {
    const cs = getComputedStyle(el);
    fitCtx = fitCtx || document.createElement("canvas").getContext("2d");
    fitCtx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    return fitCtx.measureText(txt || "").width + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderLeftWidth) || 0) * 2;
  };
  const cellNeed = cell => {
    const cs = getComputedStyle(cell), pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const ctrls = [...cell.querySelectorAll("input:not([type=checkbox]):not([type=hidden]), select")];
    if (!ctrls.length) {
      const r = document.createRange(); r.selectNodeContents(cell);
      const kids = [...cell.querySelectorAll(".col-rz")];
      return Math.ceil(r.getBoundingClientRect().width + pad - kids.reduce((a, k) => a + k.getBoundingClientRect().width, 0));
    }
    // 입력칸이 있는 칸: 입력칸은 글자 너비로, 옆의 버튼 · 표시는 그려진 너비 그대로
    const others = [...cell.querySelectorAll("button, .cell-cost, .tag, .fx-chip, input[type=checkbox]")].filter(x => !ctrls.some(c => c.contains(x)));
    const ctrlW = ctrls.reduce((a, el) => a + Math.max(textW(el, el.tagName === "SELECT" ? ((el.selectedOptions[0] || {}).text || "") : (el.value || el.placeholder || "")) + (el.tagName === "SELECT" ? 22 : 4), 28), 0);
    return Math.ceil(ctrlW + others.reduce((a, x) => a + x.getBoundingClientRect().width + 4, 0) + pad + 6 * (ctrls.length - 1));
  };
  // 표의 모든 열(한 칸짜리 머리글)을 내용에 맞춘 너비: [th, 열 열쇠, 너비]
  const fitAll = t => {
    const ths = [...t.tHead.rows[t.tHead.rows.length - 1].cells], seen = {}, out = [];
    let col = 0;
    const colOf = new Map();
    ths.forEach(th => { colOf.set(th, col); col += th.colSpan || 1; });
    const need = {};
    [...t.tBodies].forEach(tb => [...tb.rows].forEach(row => {
      let c = 0;
      [...row.cells].forEach(cell => { if ((cell.colSpan || 1) === 1) need[c] = Math.max(need[c] || 0, cellNeed(cell)); c += cell.colSpan || 1; });
    }));
    [...t.tHead.querySelectorAll("th")].forEach(th => {
      if ((th.colSpan || 1) > 1) return;
      const key = rzColKey(th, seen);
      if (!colOf.has(th)) return;
      const w = Math.min(480, Math.max(40, cellNeed(th) + 8, need[colOf.get(th)] || 0));
      out.push([th, key, w]);
    });
    return out;
  };
  Grid.resizable = (root, scope, onDone) => {
    const all = rzLoad(), adds = [];
    let applied = false;
    (root || document).querySelectorAll("table").forEach((t, i) => {
      if (!t.tHead) return;
      const tk = rzTableKey(t, scope || "", i), saved = all[tk] || {}, seen = {};
      t.classList.add("rz");
      [...t.tHead.querySelectorAll("th")].forEach(th => {
        if ((th.colSpan || 1) > 1 || th.querySelector(".col-rz")) return;
        const ck = rzColKey(th, seen);
        if (saved[ck]) { th.style.width = `${saved[ck]}px`; th.style.minWidth = `${saved[ck]}px`; th.classList.add("rz-set"); applied = true; }
        const h = document.createElement("span");
        h.className = "col-rz";
        h.title = "끌어서 열 너비 조절 · 두 번 누르면 표의 모든 열(고정 열 포함)을 내용에 맞춤 · Shift + 두 번은 처음 너비로";
        h.setAttribute("aria-hidden", "true");
        h.addEventListener("click", e => e.stopPropagation());
        h.addEventListener("dblclick", e => {   // 엑셀의 전체 선택 + 경계 두 번 누르기처럼: 이 표의 모든 열(고정 열 포함)을 내용에 맞춤
          e.preventDefault(); e.stopPropagation();
          if (e.shiftKey) {   // Shift + 두 번: 이 표의 모든 열을 처음 너비로
            const cur = rzLoad(); delete cur[tk]; rzSave(cur);
            t.querySelectorAll("thead th").forEach(x => { x.style.width = ""; x.style.minWidth = ""; x.classList.remove("rz-set"); });
            if (onDone) onDone();
            return;
          }
          const cur = rzLoad(), fit = fitAll(t), mine = cur[tk] || (cur[tk] = {});
          fit.forEach(([cth, key, w]) => { cth.style.width = `${w}px`; cth.style.minWidth = `${w}px`; cth.classList.add("rz-set"); mine[key] = w; });
          rzSave(cur);
          if (onDone) onDone();
        });
        h.addEventListener("pointerdown", e => {
          if (e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();
          const x0 = e.clientX, w0 = th.getBoundingClientRect().width;
          h.setPointerCapture(e.pointerId);
          document.body.classList.add("col-resizing");
          // 끄는 동안에도 고정 열 위치(--fz*)를 다시 매겨 본문 줄이 머리글과 함께 움직이게 (한 화면에 한 번)
          const tbl = th.closest("table"); let raf = 0;
          const refreeze = () => { raf = 0; if (tbl && tbl.dataset.freeze && tbl.parentElement) Grid.freeze(tbl.parentElement); };
          const move = ev => { const w = Math.max(32, Math.round(w0 + ev.clientX - x0)); th.style.width = `${w}px`; th.style.minWidth = `${w}px`; if (!raf) raf = requestAnimationFrame(refreeze); };
          const up = () => {
            h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up);
            document.body.classList.remove("col-resizing");
            const w = Math.round(th.getBoundingClientRect().width);
            if (Math.abs(w - w0) < 2) return;
            const cur = rzLoad();
            (cur[tk] || (cur[tk] = {}))[ck] = w;
            rzSave(cur);
            th.classList.add("rz-set");
            if (onDone) onDone();
          };
          h.addEventListener("pointermove", move); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
        });
        adds.push([th, h]);
      });
    });
    // 위치를 모두 읽은 뒤 손잡이를 붙임 (칸마다 읽고 붙이면 그때마다 스타일을 다시 계산)
    adds.map(([th, h]) => [th, h, getComputedStyle(th).position === "static"]).forEach(([th, h, st]) => { if (st) th.classList.add("rz-rel"); th.appendChild(h); });
    if (applied && onDone) onDone();   // 기억한 너비를 넣었으면 고정 열 위치를 다시 잼
  };
  // 여러 표의 월 칸 시작 위치 맞추기 (경비 화면): 월 칸(th.m) 앞 너비가 가장 넓은 표에 맞춰, 좁은 표는 항목 칸(둘째 칸)을 그만큼 넓힘
  Grid.alignMonths = root => {
    const tbls = [...(root || document).querySelectorAll("table.grid")].filter(t => t.tHead && t.tHead.querySelector("th.m"));
    if (!tbls.length) return;
    const front = t => { const m = t.tHead.querySelector("th.m"); return m.getBoundingClientRect().left - t.getBoundingClientRect().left; };
    const growTh = t => t.tHead.querySelector("th.exp-grow") || t.tHead.rows[0].cells[1];   // 남는 너비를 가질 칸 (항목 · 내용 · 계정)
    tbls.forEach(t => { const th = growTh(t); if (th && !th.classList.contains("rz-set")) { th.style.width = ""; th.style.minWidth = ""; } });
    // 월 칸이 다 들어가면 남는 너비까지 항목 칸이 가져 표가 화면 너비를 채움 (월 칸은 표 맨 오른쪽)
    //  모두 잰 뒤에 씀 (표마다 재고 쓰면 그때마다 화면 배치를 다시 계산)
    const t0 = tbls[0], monthsW = t0.getBoundingClientRect().right - t0.tHead.querySelector("th.m").getBoundingClientRect().left;
    const avail = Math.floor((t0.parentElement ? t0.parentElement.clientWidth : 0) - monthsW - 2);
    const fronts = tbls.map(front), target = Math.max(avail, ...fronts);
    tbls.map((t, i) => {
      const th = growTh(t), d = Math.round(target - fronts[i]);
      if (!th || d < 1 || th.classList.contains("rz-set")) return null;
      return [th, Math.round(th.getBoundingClientRect().width + d)];
    }).forEach(x => { if (x) { x[0].style.width = `${x[1]}px`; x[0].style.minWidth = `${x[1]}px`; } });
  };
  Grid.resetWidths = () => { try { localStorage.removeItem(RZ_KEY); } catch (e) {} };

  PC.Grid = Grid;
})(window);
