// =============================================================================
// 화면 공통 — 알림(toast) · 확인 대화상자 · 파일 내려받기
//  브라우저 기본 alert / confirm 은 쓰지 않는다 (모양이 다르고 화면을 멈춤)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { esc } = PC;

  const NOTICE_SVG = {
    info: `<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>`,
    ok: `<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>`,
    warn: `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>`,
    error: `<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>`
  };
  let _noticeCur = null;
  let _dlgSeq = 0;

  // action = { label, run } — 알림 안에 단추 하나 (예: 되돌리기). 단추가 있으면 조금 더 오래 보임
  function toast(msg, kind, action) {
    const box = document.getElementById("toasts");
    if (!box) return;
    const k = kind === "error" ? "error" : kind === "ok" ? "ok" : kind === "warn" ? "warn" : "info";
    if (_noticeCur) { clearTimeout(_noticeCur.timer); _noticeCur.el.remove(); _noticeCur = null; }
    const el = document.createElement("div");
    el.className = `notice-box notice-${k}`;
    el.setAttribute("role", k === "error" ? "alert" : "status");
    const ico = document.createElement("span");
    ico.className = "notice-ico";
    ico.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NOTICE_SVG[k]}</svg>`;
    const txt = document.createElement("span");
    txt.className = "notice-text";
    txt.textContent = String(msg == null ? "" : msg);
    const btnX = document.createElement("button");
    btnX.type = "button";
    btnX.className = "notice-x";
    btnX.title = "닫기";
    btnX.textContent = "✕";
    const close = () => {
      if (_noticeCur && _noticeCur.el === el) { clearTimeout(_noticeCur.timer); _noticeCur = null; }
      el.remove();
    };
    btnX.addEventListener("click", close);
    el.append(ico, txt);
    if (action && typeof action.run === "function") {
      const act = document.createElement("button");
      act.type = "button";
      act.className = "notice-act";
      act.textContent = action.label || "되돌리기";
      act.addEventListener("click", () => { close(); action.run(); });
      el.append(act);
    }
    el.append(btnX);
    // 위치: 머리줄(저장 · 되돌리기 메뉴) 바로 아래 가운데 — 머리줄이 스크롤로 올라가 있으면 화면 맨 위
    const bar = document.querySelector(".topbar");
    const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) : 0;
    box.style.top = `${Math.round(top + 8)}px`;
    box.appendChild(el);
    const cur = { el, kind: k, timer: 0 };
    if (k !== "error") cur.timer = setTimeout(close, action ? 6000 : 3500);
    _noticeCur = cur;
  }

  // 모달 키보드 포커스 트랩 (최상단 .overlay 가드 + Tab/Shift+Tab 순환 제한 + 닫힘 시 원래 요소로 포커스 복구)
  const FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
  function trapFocus(ov) {
    const prev = document.activeElement;
    const onTab = e => {
      if (e.key !== "Tab") return;
      const overlays = document.querySelectorAll(".overlay");
      if (overlays.length && overlays[overlays.length - 1] !== ov) return;
      const items = [...ov.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !ov.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
      } else {
        if (document.activeElement === last || !ov.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onTab, true);
    return () => {
      document.removeEventListener("keydown", onTab, true);
      if (prev && prev.isConnected && typeof prev.focus === "function") { try { prev.focus(); } catch (e) {} }
    };
  }

  // 버튼 여러 개 중 하나를 고르는 창 → 고른 버튼의 id (Esc · 바깥 = cancel)
  function choose(title, message, buttons) {
    return new Promise(resolve => {
      const tid = `dlgTitle_${++_dlgSeq}`;
      const ov = document.createElement("div");
      ov.className = "overlay";
      ov.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="${tid}"><h3 id="${tid}">${esc(title)}</h3><p>${esc(message)}</p>
        <div class="actions">${buttons.map(b => `<button type="button" class="btn ${b.cls || ""}" data-id="${esc(b.id)}">${esc(b.label)}</button>`).join("")}</div></div>`;
      let release = () => {};
      const done = id => { document.removeEventListener("keydown", onKey, true); release(); ov.remove(); resolve(id); };
      const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); done("cancel"); } };
      ov.addEventListener("click", e => { const b = e.target.closest("button[data-id]"); if (b) done(b.dataset.id); else if (e.target === ov) done("cancel"); });
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(ov);
      release = trapFocus(ov);
      const primary = ov.querySelector(".btn.primary") || ov.querySelector("button");
      if (primary) primary.focus();
    });
  }
  const confirm = async (title, message, okLabel, danger) =>
    (await choose(title, message, [{ id: "cancel", label: "취소" }, { id: "ok", label: okLabel || "확인", cls: danger ? "danger" : "primary" }])) === "ok";

  // 입력 칸이 있는 창 → { key: 값 } (취소 = null). fields: [{ key, label, value, ph, options(골라 쓰는 값), choices([{v, t}] 고르기), multiline }]
  //  o.validate(값) → 오류 글(있으면 창을 닫지 않고 빨간 글로 보임)
  function form(title, message, fields, okLabel, o = {}) {
    return new Promise(resolve => {
      const tid = `dlgTitle_${++_dlgSeq}`;
      const ov = document.createElement("div");
      ov.className = "overlay";
      const ctl = (f, i) => f.check
        ? `<input type="checkbox" data-key="${esc(f.key)}"${f.value ? " checked" : ""}>`
        : f.choices
        ? `<select data-key="${esc(f.key)}">${f.choices.map(o => `<option value="${esc(o.v)}"${String(o.v) === String(f.value) ? " selected" : ""}>${esc(o.t)}</option>`).join("")}</select>`
        : f.multiline
        ? `<textarea rows="3" data-key="${esc(f.key)}" placeholder="${esc(f.ph || "")}">${esc(f.value || "")}</textarea>`
        : `<input type="text" data-key="${esc(f.key)}" value="${esc(f.value || "")}" placeholder="${esc(f.ph || "")}"${f.options ? ` list="dlgList${_dlgSeq}_${i}"` : ""}>${f.options ? `<datalist id="dlgList${_dlgSeq}_${i}">${f.options.map(o => `<option value="${esc(o)}"></option>`).join("")}</datalist>` : ""}`;
      ov.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="${tid}"><h3 id="${tid}">${esc(title)}</h3>${message ? `<p>${esc(message)}</p>` : ""}
        <div class="dialog-form">${fields.map((f, i) => f.check
          ? `<label class="field check-field">${ctl(f, i)}<span>${esc(f.label)}${f.hint ? `<small>${esc(f.hint)}</small>` : ""}</span></label>`
          : `<label class="field"><span>${esc(f.label)}</span>${ctl(f, i)}</label>`).join("")}</div><p class="form-err" role="alert"></p>
        <div class="actions"><button type="button" class="btn" data-id="cancel">취소</button><button type="button" class="btn primary" data-id="ok">${esc(okLabel || "확인")}</button></div></div>`;
      let release = () => {};
      const done = ok => {
        const out = {};
        ov.querySelectorAll("[data-key]").forEach(el => { out[el.dataset.key] = el.type === "checkbox" ? el.checked : el.value.trim(); });
        const err = ok && o.validate ? o.validate(out) : "";
        if (err) { const p = ov.querySelector(".form-err"); p.textContent = err; return; }
        document.removeEventListener("keydown", onKey, true); release(); ov.remove();
        resolve(ok ? out : null);
      };
      const onKey = e => {
        if (e.key === "Escape") { e.stopPropagation(); done(false); }
        else if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && e.target.tagName === "INPUT" && ov.contains(e.target)) { e.preventDefault(); e.stopPropagation(); done(true); }
      };
      // o.onChange(key, value, set): 칸이 바뀔 때 다른 칸을 채움 — set(key, value)
      const setField = (k, v) => { const el = ov.querySelector(`[data-key="${k}"]`); if (!el) return; if (el.type === "checkbox") el.checked = !!v; else el.value = v; };
      if (o.onChange) ov.addEventListener("change", e => { const el = e.target.closest("[data-key]"); if (el) o.onChange(el.dataset.key, el.type === "checkbox" ? el.checked : el.value, setField); });
      ov.addEventListener("click", e => { const b = e.target.closest("button[data-id]"); if (b) done(b.dataset.id === "ok"); else if (e.target === ov) done(false); });
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(ov);
      release = trapFocus(ov);
      const first = ov.querySelector("[data-key]");
      if (first) { first.focus(); first.select && first.select(); }
    });
  }

  async function download(blob, name) {
    blob = await blob;   // Xlsx.build() 의 Promise 도 받음
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  PC.UI = { toast, choose, confirm, form, download, trapFocus };
})(window);
