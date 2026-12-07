// =============================================================================
// 한국어 달력 · 월 피커 — 외부 라이브러리 없음 · 오프라인 100%
//  · OS/브라우저 언어와 무관하게 월(1월~12월) · 요일(일~토) 한글 고정
//  · 기본 표준 형식: 일자 YYYY-MM-DD, 월 YYYY-MM (내부 저장 스키마와 1:1 일치)
//  · 수기 입력 호환: YYYY/MM/DD, YYYY.MM.DD, YYYYMMDD, YYYY년 M월 D일, YYYY/MM, YYYY.MM, YYYYMM 등 자동 정규화
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || (root.PC = {});

  const pad2 = n => String(n).padStart(2, "0");
  const daysInMonth = (y, m) => new Date(y, m, 0).getDate();
  const validYear = y => Number.isInteger(y) && y >= 1900 && y <= 2199;

  function parseDate(raw) {
    const s = String(raw === undefined || raw === null ? "" : raw).trim();
    if (!s) return "";
    let y, m, d;
    let m1 = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/.exec(s);
    if (m1) {
      y = +m1[1]; m = +m1[2]; d = +m1[3];
    } else if (/^\d{8}$/.test(s)) {
      y = +s.slice(0, 4); m = +s.slice(4, 6); d = +s.slice(6, 8);
    } else {
      return null;
    }
    if (!validYear(y) || m < 1 || m > 12) return null;
    if (d < 1 || d > daysInMonth(y, m)) return null;
    return `${y}-${pad2(m)}-${pad2(d)}`;
  }

  function parseMonth(raw) {
    const s = String(raw === undefined || raw === null ? "" : raw).trim();
    if (!s) return "";
    // 일자 형식(YYYY-MM-DD, YYYY/MM/DD, YYYYMMDD 등)이 들어온 경우에도 앞 YYYY-MM 추출
    const full = parseDate(s);
    if (full) return full.slice(0, 7);
    let y, m;
    const m1 = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*월?$/.exec(s);
    if (m1) {
      y = +m1[1]; m = +m1[2];
    } else if (/^\d{6}$/.test(s)) {
      y = +s.slice(0, 4); m = +s.slice(4, 6);
    } else {
      return null;
    }
    if (!validYear(y) || m < 1 || m > 12) return null;
    return `${y}-${pad2(m)}`;
  }

  // 다국어 로캘 사전: <html lang="ko|en"> 자동 연동 (향후 영문판 전환 시 setLocale 또는 html[lang] 변경만으로 즉시 대응)
  const LOCALES = {
    ko: {
      weekdays: ["일", "월", "화", "수", "목", "금", "토"],
      months: ["1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월"],
      yearTitle: y => `${y}년`,
      ymTitle: (y, m) => `${y}년 ${m}월`,
      today: "오늘", thisMonth: "이번 달", clear: "지우기",
      prevYear: "이전 연도", nextYear: "다음 연도", prevMonth: "이전 달", nextMonth: "다음 달",
      switchMonth: "월 선택으로 전환", dialogMonth: "월 선택", dialogDate: "날짜 선택",
      errMonth: "올바른 월 형식이 아닙니다. (예: 2026-03, 2026/03, 202603)",
      errDate: "올바른 날짜 형식이 아닙니다. (예: 2026-03-15, 2026/03/15, 20260315)"
    },
    en: {
      weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
      yearTitle: y => `${y}`,
      ymTitle: (y, m) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`,
      today: "Today", thisMonth: "This Month", clear: "Clear",
      prevYear: "Previous year", nextYear: "Next year", prevMonth: "Previous month", nextMonth: "Next month",
      switchMonth: "Switch to month picker", dialogMonth: "Select month", dialogDate: "Select date",
      errMonth: "Invalid month format. (e.g. 2026-03, 2026/03, 202603)",
      errDate: "Invalid date format. (e.g. 2026-03-15, 2026/03/15, 20260315)"
    }
  };
  let forcedLocale = "";
  function getLocale() {
    const raw = forcedLocale || (typeof document !== "undefined" && document.documentElement && document.documentElement.lang) || "ko";
    const key = String(raw).toLowerCase().slice(0, 2);
    return LOCALES[key] ? key : "ko";
  }
  function setLocale(lang) {
    forcedLocale = lang ? String(lang).toLowerCase().slice(0, 2) : "";
    if (pop) renderPop();
  }
  const L = () => LOCALES[getLocale()] || LOCALES.ko;

  let pop = null;
  let activeInput = null;
  let viewMode = "date";     // "date" | "month" (현재 팝오버 화면)
  let inputKind = "date";    // "date" | "month" (입력 칸 종류)
  let viewY = 2026;
  let viewM = 1;
  let inited = false;

  function todayParts() {
    const now = new Date();
    return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
  }

  function close() {
    if (!pop) return;
    pop.remove();
    pop = null;
    activeInput = null;
  }

  function commitValue(val) {
    if (!activeInput) return;
    const target = activeInput;
    const prev = target.value;
    target.value = val;
    target.dataset.dpPrev = val;
    close();
    try { target.focus(); } catch (e) {}
    if (prev !== val) {
      target.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }

  function positionPop() {
    if (!pop || !activeInput) return;
    const rect = activeInput.getBoundingClientRect();
    const pw = pop.offsetWidth || 252;
    const ph = pop.offsetHeight || 260;
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;
    let left = rect.left;
    if (left + pw > vw - 8) left = Math.max(8, vw - pw - 8);
    if (left < 8) left = 8;
    let top = rect.bottom + 4;
    if (top + ph > vh - 8 && rect.top - ph - 4 >= 8) {
      top = rect.top - ph - 4;
    }
    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function renderPop() {
    if (!pop || !activeInput) return;
    const curVal = inputKind === "month" ? parseMonth(activeInput.value) : parseDate(activeInput.value);
    const td = todayParts();
    const todayStr = `${td.y}-${pad2(td.m)}-${pad2(td.d)}`;
    const thisYm = `${td.y}-${pad2(td.m)}`;

    const loc = L();
    if (viewMode === "month") {
      const cells = [];
      for (let m = 1; m <= 12; m++) {
        const ym = `${viewY}-${pad2(m)}`;
        const isSel = curVal && curVal.slice(0, 7) === ym;
        const isNow = ym === thisYm;
        const cls = ["dp-m-cell", isSel ? "is-sel" : "", isNow ? "is-today" : ""].filter(Boolean).join(" ");
        cells.push(`<button type="button" class="${cls}" data-dp-m="${m}">${loc.months[m - 1]}</button>`);
      }
      pop.innerHTML = `
        <div class="dp-hd">
          <button type="button" class="dp-nav" data-dp-nav="-1" aria-label="${loc.prevYear}">◀</button>
          <span class="dp-title">${loc.yearTitle(viewY)}</span>
          <button type="button" class="dp-nav" data-dp-nav="1" aria-label="${loc.nextYear}">▶</button>
        </div>
        <div class="dp-m-grid">${cells.join("")}</div>
        <div class="dp-ft">
          <button type="button" class="dp-act" data-dp-today="1">${inputKind === "month" ? loc.thisMonth : loc.today}</button>
          <button type="button" class="dp-act" data-dp-clear="1">${loc.clear}</button>
        </div>`;
    } else {
      const firstDow = new Date(viewY, viewM - 1, 1).getDay();
      const dim = daysInMonth(viewY, viewM);
      const prevY = viewM === 1 ? viewY - 1 : viewY;
      const prevM = viewM === 1 ? 12 : viewM - 1;
      const prevDim = daysInMonth(prevY, prevM);
      const nextY = viewM === 12 ? viewY + 1 : viewY;
      const nextM = viewM === 12 ? 1 : viewM + 1;

      const cells = [];
      for (let i = 0; i < 42; i++) {
        let cy, cm, cd, out = false;
        if (i < firstDow) {
          cy = prevY; cm = prevM; cd = prevDim - firstDow + i + 1; out = true;
        } else if (i >= firstDow + dim) {
          cy = nextY; cm = nextM; cd = i - firstDow - dim + 1; out = true;
        } else {
          cy = viewY; cm = viewM; cd = i - firstDow + 1;
        }
        const ds = `${cy}-${pad2(cm)}-${pad2(cd)}`;
        const dow = i % 7;
        const cls = [
          "dp-d-cell",
          out ? "is-out" : "",
          ds === curVal ? "is-sel" : "",
          ds === todayStr ? "is-today" : "",
          dow === 0 ? "is-sun" : dow === 6 ? "is-sat" : ""
        ].filter(Boolean).join(" ");
        cells.push(`<button type="button" class="${cls}" data-dp-d="${ds}">${cd}</button>`);
      }

      pop.innerHTML = `
        <div class="dp-hd">
          <button type="button" class="dp-nav" data-dp-nav="-1" aria-label="${loc.prevMonth}">◀</button>
          <button type="button" class="dp-title-btn" data-dp-switch="month" title="${loc.switchMonth}">${loc.ymTitle(viewY, viewM)}</button>
          <button type="button" class="dp-nav" data-dp-nav="1" aria-label="${loc.nextMonth}">▶</button>
        </div>
        <div class="dp-wk">${loc.weekdays.map((w, i) => `<span class="${i === 0 ? "is-sun" : i === 6 ? "is-sat" : ""}">${w}</span>`).join("")}</div>
        <div class="dp-d-grid">${cells.join("")}</div>
        <div class="dp-ft">
          <button type="button" class="dp-act" data-dp-today="1">${loc.today}</button>
          <button type="button" class="dp-act" data-dp-clear="1">${loc.clear}</button>
        </div>`;
    }
    positionPop();
  }

  function open(inputEl) {
    if (!inputEl || inputEl.disabled || inputEl.readOnly) return;
    if (pop && activeInput === inputEl) { close(); return; }
    close();
    activeInput = inputEl;
    inputKind = inputEl.dataset.dp === "month" ? "month" : "date";
    viewMode = inputKind;
    const td = todayParts();
    const cur = inputKind === "month" ? parseMonth(inputEl.value) : parseDate(inputEl.value);
    if (cur) {
      viewY = +cur.slice(0, 4);
      viewM = +cur.slice(5, 7);
    } else {
      viewY = td.y;
      viewM = td.m;
    }
    pop = document.createElement("div");
    pop.className = "dp-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", inputKind === "month" ? L().dialogMonth : L().dialogDate);
    pop.addEventListener("mousedown", e => { e.preventDefault(); });
    pop.addEventListener("click", e => {
      const nav = e.target.closest("[data-dp-nav]");
      if (nav) {
        const delta = +nav.dataset.dpNav;
        if (viewMode === "month") {
          viewY = Math.max(1900, Math.min(2199, viewY + delta));
        } else {
          viewM += delta;
          if (viewM < 1) { viewM = 12; viewY = Math.max(1900, viewY - 1); }
          else if (viewM > 12) { viewM = 1; viewY = Math.min(2199, viewY + 1); }
        }
        renderPop();
        return;
      }
      if (e.target.closest("[data-dp-switch]")) {
        viewMode = "month";
        renderPop();
        return;
      }
      const mBtn = e.target.closest("[data-dp-m]");
      if (mBtn) {
        const m = +mBtn.dataset.dpM;
        if (inputKind === "month") {
          commitValue(`${viewY}-${pad2(m)}`);
        } else {
          viewM = m;
          viewMode = "date";
          renderPop();
        }
        return;
      }
      const dBtn = e.target.closest("[data-dp-d]");
      if (dBtn) {
        commitValue(dBtn.dataset.dpD);
        return;
      }
      if (e.target.closest("[data-dp-today]")) {
        const t = todayParts();
        commitValue(inputKind === "month" ? `${t.y}-${pad2(t.m)}` : `${t.y}-${pad2(t.m)}-${pad2(t.d)}`);
        return;
      }
      if (e.target.closest("[data-dp-clear]")) {
        commitValue("");
      }
    });
    document.body.appendChild(pop);
    renderPop();
  }

  function init() {
    if (inited || typeof document === "undefined") return;
    inited = true;

    document.addEventListener("focusin", e => {
      const el = e.target;
      if (el && el.matches && el.matches("input[data-dp]")) {
        el.dataset.dpPrev = el.value;
      }
    }, true);

    // 수기 입력 정규화 (app.js change 핸들러보다 먼저 실행)
    document.addEventListener("change", e => {
      const el = e.target;
      if (!el || !el.matches || !el.matches("input[data-dp]")) return;
      const kind = el.dataset.dp === "month" ? "month" : "date";
      const parsed = kind === "month" ? parseMonth(el.value) : parseDate(el.value);
      if (parsed === null) {
        const prev = el.dataset.dpPrev !== undefined ? el.dataset.dpPrev : (el.defaultValue || "");
        el.value = prev;
        e.stopImmediatePropagation();
        if (PC.UI && PC.UI.toast) {
          PC.UI.toast(kind === "month" ? L().errMonth : L().errDate, "error");
        }
        return;
      }
      el.value = parsed;
      el.dataset.dpPrev = parsed;
    }, true);

    document.addEventListener("click", e => {
      const btn = e.target && e.target.closest ? e.target.closest("[data-dp-open]") : null;
      if (btn) {
        e.preventDefault();
        e.stopPropagation();
        const wrap = btn.closest(".dp-wrap");
        const inp = wrap && wrap.querySelector("input[data-dp]");
        if (inp) open(inp);
        return;
      }
      if (pop && e.target.isConnected && !pop.contains(e.target) && e.target !== activeInput) {   // 달력 안 단추는 누르면 다시 그려져 문서에서 빠짐 → 바깥 클릭이 아님
        close();
      }
    });

    document.addEventListener("keydown", e => {
      if (pop && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        const target = activeInput;
        close();
        if (target) { try { target.focus(); } catch (_) {} }
        return;
      }
      const el = e.target;
      if (el && el.matches && el.matches("input[data-dp]") && (e.key === "F4" || (e.altKey && e.key === "ArrowDown"))) {
        e.preventDefault();
        open(el);
      }
    }, true);

    window.addEventListener("resize", () => { if (pop) positionPop(); });
    window.addEventListener("scroll", e => {
      if (pop && (!e.target || !pop.contains(e.target))) close();
    }, true);
  }

  PC.DatePicker = { parseDate, parseMonth, open, close, init, getLocale, setLocale, LOCALES };
})(typeof window !== "undefined" ? window : globalThis);
