// =============================================================================
// 큰 표 (table.grid 가 60줄 넘을 때) — 보이는 줄만 그리기 + 편집할 때만 입력칸 (SimpleL WbsVirtual · WbsLazyEdit 와 같은 방식)
//  · 줄 목록은 자료에서 만들고(변경만 보기로 숨긴 줄은 빼고), 표 상자(.tbl-wrap)에 보이는 줄 + 위아래 여유(20줄)만 화면 요소로 둠
//    보이는 줄이 그려 둔 범위 안이면 다시 그리지 않음. 위 · 아래 빈 줄(tr.v-pad)이 나머지 높이를 채움
//  · 칸은 평소 글자(span.lz)로 보이고, 누르거나 Tab · 화살표로 들어오면 그 자리에 원래 입력칸 · 고르기를 그려 포커스
//  · 다시 그리기 전에 표 안에서 입력하던 칸은 확정(blur → 저장)하고, 다시 그린 뒤 같은 칸이 보이면 포커스를 돌려줌
//  · 화면 밖 줄을 찾는 칸(이름 · 사번 · 역할 · 업체 …) — 브라우저 찾기(Ctrl+F)는 그려진 줄만 찾음
//  열 정의 · 칸 HTML 은 gridTable(views/common.js) 그대로 — 여기서는 어떤 줄을 그릴지와 글자 칸 ↔ 입력칸만 다룸
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const LIMIT = 60, BUF = 20;
  const reg = {};      // 표 이름(list) → 지금 화면의 표 정보 (gridTable 이 그릴 때마다 새로)
  const saved = {};    // 표 이름 → 다시 그리기 전 스크롤 위치 { top, left, h }
  const est = {};      // 표 이름(+두 줄 보기) → 한 줄(자료 한 건) 높이 추정 (재서 고침)
  const esc = PC.esc || (s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])));

  // ---------- 편집할 때만 입력칸: 칸 HTML 의 입력칸 · 고르기를 글자로 ----------
  const attrs = tag => { const o = {}; tag.replace(/([\w-]+)="([^"]*)"/g, (m, k, v) => { o[k] = v; return m; }); return o; };
  function lazify(html) {
    return html
      .replace(/<select\b([^>]*)>([\s\S]*?)<\/select>/g, (m, a, opts) => {
        const at = attrs(a);
        if (!at["data-bind"]) return m;
        const s = /<option value="([^"]*)" selected>([^<]*)<\/option>/.exec(opts) || /<option value="([^"]*)">([^<]*)<\/option>/.exec(opts) || [null, "", ""];
        return `<span class="lz lz-s${at.class ? " " + at.class : ""}" data-lz="${at["data-bind"]}" data-v="${s[1]}" tabindex="0"${at.title ? ` title="${at.title}"` : ""}>${s[2]}</span>`;
      })
      .replace(/<input\b([^>]*)>/g, (m, a) => {
        const at = attrs(a);
        if (at["data-dp"] !== undefined || (at.type && !/^(text|number)$/.test(at.type))) return m;   // 달력 · 체크 칸은 그대로
        const key = at["data-bind"] !== undefined ? `data-lz="${at["data-bind"]}"` : at["data-ext-final"] !== undefined ? `data-lz-ext="${at["data-ext-final"]}"` : "";
        if (!key) return m;
        return `<span class="lz lz-i${at.class ? " " + at.class : ""}" ${key} tabindex="0"${at.placeholder ? ` data-ph="${at.placeholder}"` : ""}${at.title ? ` title="${at.title}"` : ""}>${at.value || ""}</span>`;
      });
  }

  // ---------- 그리기 ----------
  const keyOf = spec => `${spec.list}${spec.twoRow ? ":2" : ""}`;
  const padRow = (cls, span) => `<tr class="v-pad ${cls}" aria-hidden="true"><td colspan="${span}"></td></tr>`;
  function winHtml(spec, a, b) {
    let s = padRow("v-top", spec.span);
    for (let k = a; k < b; k++) s += spec.rowHtml(spec.order[k]);
    return s + padRow("v-bot", spec.span) + spec.tailHtml;
  }
  // gridTable 이 부름: 표 정보를 등록하고 처음 그릴 줄(지난 스크롤 위치 기준)의 tbody HTML
  function body(spec) {
    reg[spec.list] = spec;
    spec.pos = new Map(spec.order.map((i, k) => [i, k]));
    const sv = saved[spec.list], h = est[keyOf(spec)] || (spec.twoRow ? 70 : 35);
    const first = sv ? Math.max(0, Math.floor((sv.top - 40) / h)) : 0, vis = Math.ceil(((sv && sv.h) || 600) / h);
    spec.a = Math.max(0, first - BUF);
    spec.b = Math.min(spec.order.length, first + vis + BUF);
    return winHtml(spec, spec.a, spec.b);
  }
  const specOf = t => (t && t.dataset && t.dataset.v ? reg[t.dataset.list] : null);
  const headH = t => (t.tHead ? t.tHead.offsetHeight : 0);
  function setPads(t, spec) {
    const h = est[keyOf(spec)] || 35, tb = t.tBodies[0];
    const top = tb.querySelector("tr.v-top > td"), bot = tb.querySelector("tr.v-bot > td");
    if (top) top.style.height = `${spec.a * h}px`;
    if (bot) bot.style.height = `${(spec.order.length - spec.b) * h}px`;
  }
  // 그려진 줄의 실제 높이로 추정값을 고침 (줄 아래 변경 단가 메모 등으로 줄 높이가 다를 수 있음)
  function measure(t, spec) {
    const tb = t.tBodies[0], top = tb.querySelector("tr.v-top"), bot = tb.querySelector("tr.v-bot"), n = spec.b - spec.a;
    if (!top || !bot || n < 1) return;
    const h = (bot.offsetTop - (top.offsetTop + top.offsetHeight)) / n;
    if (h > 10 && Math.abs(h - (est[keyOf(spec)] || 0)) > 0.25) { est[keyOf(spec)] = h; setPads(t, spec); }
  }
  // 보이는 줄 범위 (자료 순서 목록의 위치 k)
  function visible(t, spec) {
    const w = t.closest(".tbl-wrap"), h = est[keyOf(spec)] || 35;
    const y = w.scrollTop - headH(t), first = Math.max(0, Math.floor(y / h));
    return [first, Math.min(spec.order.length, Math.ceil((y + w.clientHeight) / h))];
  }
  // 표 안 포커스: 확정한 뒤 같은 칸으로 돌려주기 위해 기억
  function takeFocus(t) {
    const a = document.activeElement;
    if (!a || !t.contains(a) || a === document.body) return null;
    const f = a.dataset.bind ? { sel: `[data-bind="${a.dataset.bind}"]`, lz: `[data-lz="${a.dataset.bind}"]` } : a.dataset.extFinal !== undefined ? { sel: `[data-ext-final="${a.dataset.extFinal}"]`, lz: `[data-lz-ext="${a.dataset.extFinal}"]` } : null;
    a.blur();   // 바뀐 값이 있으면 change → 저장 (화면 전체를 다시 그릴 수 있음)
    return f;
  }
  function giveFocus(f) {
    if (!f) return;
    const el = document.querySelector(`#panel table.grid ${f.sel}`) || document.querySelector(`#panel table.grid ${f.lz}`);
    if (el) el.focus({ preventScroll: true });
  }
  // a..b 줄을 다시 그림 (표 요소는 그대로, tbody 만)
  function paintWin(t, spec, a, b) {
    spec.a = a; spec.b = b;
    t.tBodies[0].innerHTML = winHtml(spec, a, b);
    setPads(t, spec);
    PC.Grid.freeze(t.parentElement);
    measure(t, spec);
    PC.Grid.paint();
    if (VGrid.afterWindow) VGrid.afterWindow(t);
  }
  // 보이는 줄이 그려 둔 범위를 벗어났으면 다시 그림
  function sync(t, force) {
    const spec = specOf(t);
    if (!spec || !t.isConnected) return t;
    const [f, l] = visible(t, spec);
    if (!force && f >= spec.a && l <= spec.b) return t;
    const list = spec.list, foc = takeFocus(t);
    if (!t.isConnected) {   // 확정하면서 화면 전체를 다시 그림 → 새 표가 지금 스크롤 위치로 그려짐
      giveFocus(foc);
      return document.querySelector(`#panel table.grid[data-list="${list}"]`);
    }
    paintWin(t, spec, Math.max(0, f - BUF), Math.min(spec.order.length, l + BUF));
    giveFocus(foc);
    return t;
  }

  const VGrid = {
    LIMIT, reg, lazify, body,
    afterWindow: null,
    // 60줄 넘는 표, 또는 화면 전체가 큰 경비 탭(vForce)의 10줄 넘는 표
    on: o => !o.noVirtual && (o.rows.length > LIMIT || (!!o.vForce && o.rows.length > 10)),
    // 다시 그리기 전: 큰 표의 스크롤 위치를 기억 (render 가 부름)
    //  위치는 스크롤할 때마다 적어 두므로 여기서는 읽지 않음 (읽으면 그 자리에서 화면 배치를 다시 계산)
    save() {},
    forget(list) { delete saved[list]; },
    // 그린 뒤: 빈 줄 높이 · 스크롤 위치 되돌리기 · 스크롤 따라 다시 그리기 · 열 너비 고정
    mount(rootEl) {
      const items = [...(rootEl || document).querySelectorAll("table.grid[data-v]")].map(t => ({ t, spec: specOf(t), w: t.closest(".tbl-wrap") })).filter(x => x.spec && x.w);
      // 지난번 열 너비를 먼저 넣어 둠 (다시 그려도 열 너비가 그대로 — 재기 전에 쓰므로 배치 계산이 늘지 않음)
      items.forEach(({ t, spec }) => {
        setPads(t, spec);
        const ws = (saved[spec.list] || {}).ws, head = t.tHead && t.tHead.rows[t.tHead.rows.length - 1];
        if (ws && head && ws.length === head.cells.length) [...head.cells].forEach((th, k) => { if (!th.style.minWidth && ws[k]) th.style.minWidth = `${ws[k]}px`; });
      });
      // 재기를 모두 먼저 (화면 배치 계산 한 번): 줄 높이 · 머리글 높이 · 상자 높이 · 열 너비
      items.forEach(x => {
        const tb = x.t.tBodies[0], top = tb.querySelector("tr.v-top"), bot = tb.querySelector("tr.v-bot"), n = x.spec.b - x.spec.a;
        x.h = top && bot && n > 0 ? (bot.offsetTop - (top.offsetTop + top.offsetHeight)) / n : 0;
        x.hh = headH(x.t); x.ch = x.w.clientHeight; x.cw = x.w.clientWidth;
        const head = x.t.tHead && x.t.tHead.rows[x.t.tHead.rows.length - 1];
        x.ths = head ? [...head.cells].map(th => { const wd = th.getBoundingClientRect().width; return [th, Math.round(wd), wd]; }) : [];
      });
      items.forEach(({ t, spec, w, h, hh, ch, cw, ths }) => {
        const sv = saved[spec.list] || (saved[spec.list] = { top: 0, left: 0 });
        if (sv.top || sv.left) { w.scrollTop = sv.top; w.scrollLeft = sv.left; }   // 쓰기 전에 (배치가 그대로일 때) 스크롤
        sv.h = ch; sv.ws = ths.map(x => x[1]);
        if (t.tHead && t.tHead.rows.length === 1) t._fz = { ws: ths.map(x => x[2]), ww: cw };   // 틀 고정이 다시 재지 않게 (너비는 아래에서 지금 값으로 고정)
        if (h > 10 && Math.abs(h - (est[keyOf(spec)] || 0)) > 0.25) { est[keyOf(spec)] = h; setPads(t, spec); }
        // 그린 줄이 바뀌어도 열 너비가 줄었다 늘었다 하지 않게: 지금 너비를 최소 너비로 (열 너비를 직접 정한 열 · 이미 같은 값은 그대로)
        ths.forEach(([th, wd, raw]) => { if (wd && (!th.style.minWidth || (!th.classList.contains("rz-set") && parseFloat(th.style.minWidth) < raw - 0.01))) th.style.minWidth = `${raw}px`; });
        // 스크롤 따라 다시 그리기 — 표 상자에 한 번만 (바뀐 부분만 다시 그리면 상자 · 표가 그대로 남음)
        if (!w._vg) {
          w._vg = true;
          let raf = 0;
          w.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => {
            raf = 0;
            const t2 = w.querySelector("table.grid[data-v]"), s2 = specOf(t2);
            if (!s2) return;
            Object.assign(saved[s2.list] || (saved[s2.list] = {}), { top: w.scrollTop, left: w.scrollLeft });
            sync(t2);
          }); }, { passive: true });
        }
        // 지난 스크롤 위치에서 보이는 줄이 그려 둔 범위 밖이면 (줄 높이 추정이 달랐을 때) 다시 그림
        const eh = est[keyOf(spec)] || 35, y = sv.top - hh, f = Math.max(0, Math.floor(y / eh)), l = Math.min(spec.order.length, Math.ceil((y + ch) / eh));
        if (f < spec.a || l > spec.b) sync(t);
      });
    },
    // 인쇄: 화면에 그리지 않은 줄까지 모두 그림 (칸은 글자 그대로) → 인쇄가 끝나면 보이는 줄만으로
    printAll() { document.querySelectorAll("#panel table.grid[data-v]").forEach(t => { const spec = specOf(t); if (spec) paintWin(t, spec, 0, spec.order.length); }); },
    printDone() { document.querySelectorAll("#panel table.grid[data-v]").forEach(t => sync(t, true)); },
    // 자료 i 번째 줄이 그려져 있게 (화면 밖이면 그 줄로 스크롤해 그림) → 지금 화면의 표
    reveal(t, i) {
      const spec = specOf(t);
      if (!spec) return t;
      const w = t.closest(".tbl-wrap"), h = est[keyOf(spec)] || 35;
      const k = i >= spec.data ? spec.order.length : spec.pos.get(i);
      if (k === undefined) return t;
      const top = headH(t) + k * h, view = w.clientHeight - headH(t);
      if (top < w.scrollTop + headH(t) || top + h > w.scrollTop + w.clientHeight) w.scrollTop = Math.max(0, top - Math.max(h, view / 2));
      return sync(t);
    },
    // 다시 그린 뒤 포커스 되돌리기: 그려진 글자 칸이 있으면 그 칸, 화면 밖이면 그 줄로 스크롤 (app.restoreFocus 가 부름)
    focus(attr, val) {
      const lzSel = attr === "extFinal" ? `[data-lz-ext="${val}"]` : `[data-lz="${val}"]`;
      let el = document.querySelector(`#panel ${lzSel}`);
      if (!el) {
        const m = attr === "extFinal" ? ["", "external_labor", val] : /^(.+?)\.(\d+)\./.exec(val);
        const t = m && document.querySelector(`#panel table.grid[data-v][data-list="${m[1]}"]`);
        if (!t) return null;
        const t2 = this.reveal(t, +m[2]);
        el = t2 && t2.querySelector(lzSel);
        if (!el) { const real = t2 && t2.querySelector(attr === "extFinal" ? `[data-ext-final="${val}"]` : `[data-bind="${val}"]`); if (real) real.focus(); return real || null; }
      }
      VGrid._quiet = true;   // 다시 그린 뒤 되돌리는 포커스: 스크롤은 이미 제자리
      try { el.focus({ preventScroll: true }); } finally { VGrid._quiet = false; }
      return document.activeElement;
    },
    // 줄 이동 (변경만 보기로 숨긴 줄은 건너뜀): 자료 i 에서 step 만큼 → 자료 번호, 없으면 -1 (마지막 다음 = 새 줄)
    step(t, i, step) {
      const spec = specOf(t);
      const k = i >= spec.data ? spec.order.length : spec.pos.get(i), nk = k + step;
      if (nk < 0 || nk > spec.order.length - (spec.hasNew ? 0 : 1)) return -1;
      return nk === spec.order.length ? spec.data : spec.order[nk];
    },
    // 그려지지 않은 줄의 칸 글자 (영역 복사용): 줄을 화면 밖에서 만들어 읽음
    ghostRow(t, i) {
      const spec = specOf(t);
      if (!spec || i >= spec.data) return null;
      const tb = document.createElement("tbody");
      tb.innerHTML = spec.rowHtml(i);
      return tb.rows[0];
    },

    // 글자 칸 → 입력칸 (그 칸만 원래 HTML 로 다시 그림)
    activate(span, byPointer, quiet) {
      const td = span.closest("td"), tr = td && td.parentElement, t = td && td.closest("table.grid"), spec = specOf(t);
      if (!spec || !tr || tr.dataset.row === undefined) return null;
      const want = span.dataset.lz !== undefined ? `[data-bind="${span.dataset.lz}"]` : `[data-ext-final="${span.dataset.lzExt}"]`;
      const tb = document.createElement("tbody");
      tb.innerHTML = `<tr>${spec.cellHtml(+tr.dataset.row, td.cellIndex - 1)}</tr>`;
      const nt = tb.rows[0] && tb.rows[0].cells[0];
      if (!nt) return null;
      td.classList.forEach(c => { if (/^(fz|cell-sel|rate-step)/.test(c)) nt.classList.add(c); });
      td.replaceWith(nt);
      const el = nt.querySelector(want) || nt.querySelector("input[data-bind], select[data-bind], input[data-ext-final]");
      if (!el) return null;
      el.focus({ preventScroll: !!(byPointer || quiet) });   // 키보드로 들어오면 표 상자 안에서 보이게 스크롤
      if (byPointer && el.tagName === "SELECT" && el.showPicker) { try { el.showPicker(); } catch (e) { /* 사용자 동작 밖 */ } }
      return el;
    },

    // ---------- 화면 밖 줄 찾기 ----------
    find(input, back) {
      const list = input.dataset.vfind, t = document.querySelector(`#panel table.grid[data-v][data-list="${list}"]`), spec = specOf(t);
      const out = input.parentElement.querySelector(".vfind-n");
      const q = input.value.trim().toLowerCase();
      if (!spec || !q) { if (out) out.textContent = ""; return; }
      const hits = spec.order.filter(i => spec.findText(i).toLowerCase().includes(q));
      if (!hits.length) { if (out) out.textContent = "없음"; return; }
      const cur = +(input.dataset.at || -1);
      let k = hits.indexOf(cur);
      k = k < 0 ? (back ? hits.length - 1 : 0) : (k + (back ? -1 : 1) + hits.length) % hits.length;
      const i = hits[k];
      input.dataset.at = i;
      if (out) out.textContent = `${k + 1} / ${hits.length}`;
      const t2 = this.reveal(t, i);
      const tr = t2 && t2.querySelector(`tbody tr[data-row="${i}"]:not(.labor-amt-row)`);
      if (!tr) return;
      // 그 줄을 표시(선택 줄) — 입력칸으로 들어가지는 않음 (찾기 칸에서 Enter 를 계속 누를 수 있게)
      t2.querySelectorAll("tbody tr.v-hit").forEach(r => r.classList.remove("v-hit"));
      tr.classList.add("v-hit");
      if (VGrid.onFind) VGrid.onFind(t2, i);
    },

    init() {
      document.addEventListener("pointerdown", e => { const s = e.target.closest && e.target.closest(".lz"); if (s) VGrid._ptr = s; }, true);
      document.addEventListener("focusin", e => {
        const s = e.target;
        if (!s.classList || !s.classList.contains("lz")) return;
        const byPtr = VGrid._ptr === s;
        VGrid._ptr = null;
        VGrid.activate(s, byPtr, VGrid._quiet);
      });
      document.addEventListener("keydown", e => {
        const el = e.target;
        if (!el.dataset || el.dataset.vfind === undefined) return;
        if (e.key === "Enter") { e.preventDefault(); VGrid.find(el, e.shiftKey); }
        else if (e.key === "Escape") { el.value = ""; VGrid.find(el); }
      });
      document.addEventListener("input", e => { const el = e.target; if (el.dataset && el.dataset.vfind !== undefined) { el.dataset.at = -1; VGrid.find(el); } });
    }
  };
  PC.VGrid = VGrid;
})(window);
