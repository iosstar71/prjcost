// =============================================================================
// 공통 도구 — 숫자 · 반올림 · 월 계산 · 화면 문자열 이스케이프
//  브라우저(<script>)와 Node 시험(require) 양쪽에서 쓰도록 전역 PC 에 붙임 (file:// 에서 ES 모듈은 막히므로 일반 스크립트)
// =============================================================================
(function (root) {
  "use strict";

  // 숫자로: 빈 값 · 숫자가 아닌 값은 0 (원본 파이썬의 float(x or 0) 와 같은 결과)
  // 입력 숫자 상한: 금액 1,000조 · MM 10만 — 잘못 친 큰 수(1e3 뒤에 숫자를 더 쳐서 1e312345 등)가 계산을 넘치게(무한대) 하지 않게
  const IN_MAX = { mm: 1e5, num: 1e15 };
  const inRange = (v, t) => typeof v !== "number" || Math.abs(v) <= (t === "mm" ? IN_MAX.mm : IN_MAX.num);
  function num(v) {
    if (v === null || v === undefined || v === "" || v === false) return 0;
    const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : 0;
  }

  // 값이 비었는지 (원본의 `x is not None and str(x).strip() != ""` 의 반대)
  function isBlank(v) { return v === null || v === undefined || String(v).trim() === ""; }

  // 파이썬 round(x, d) 와 같은 반올림 — 정확히 한가운데(…5)일 때만 짝수 쪽으로 (은행가 반올림)
  //  금액 계산 결과가 파이썬 원본과 한 원 단위까지 같도록 (시험: tests/run.js 가 원본 계산 결과와 비교)
  function pyRound(x, d) {
    d = d === undefined ? 2 : d;
    if (!Number.isFinite(x)) return x;
    if (x === 0) return 0;
    if (Number.isInteger(x) && d >= 0) return x;   // 정수(원 단위 금액)는 그대로
    // 빠른 길: x×10^d 의 소수부가 한가운데(0.5)에서 확실히 멀면 toFixed 와 같음 (곱셈 오차보다 넉넉히 떨어진 경우만)
    const ax = Math.abs(x), y = ax * Math.pow(10, d);
    if (y < 4e15) {
      const fr = y - Math.floor(y);
      if (Math.abs(fr - 0.5) > y * 1e-15 + 1e-9) { const r0 = Number(ax.toFixed(d)); return x < 0 ? -r0 : r0; }
    }
    const exact = Math.abs(x).toFixed(Math.min(100, d + 60));   // 2진 값의 정확한 10진 전개 (금액 규모에서는 60자리면 끝남)
    const tail = exact.slice(exact.indexOf(".") + 1 + d);
    if (/^50*$/.test(tail)) {   // 정확히 한가운데 → 짝수 쪽
      const base = Math.abs(x).toFixed(d + 1).slice(0, -1);       // 버림한 값 (문자열)
      const lastDigit = Number(base.replace(".", "").slice(-1));
      const down = Number(base);
      const up = Number((down + Math.pow(10, -d)).toFixed(d));
      const r = lastDigit % 2 === 0 ? down : up;
      return x < 0 ? -r : r;
    }
    const r = Number(Math.abs(x).toFixed(d));
    return x < 0 ? -r : r;
  }

  // 'YYYY-MM-DD' · 'YYYY-MM' → 'YYYY-MM' (아니면 fallback)
  function normalizeYm(v, fallback) {
    const s = String(v === null || v === undefined ? "" : v).trim();
    return s.length >= 7 && s[4] === "-" ? s.slice(0, 7) : fallback;
  }

  // 시작 ~ 종료 월 목록 (최대 121개 — 원본과 같음)
  function monthRange(startVal, endVal) {
    const s = normalizeYm(startVal, "2026-01"), e = normalizeYm(endVal, "2026-06");
    const sy = Number(s.slice(0, 4)), sm = Number(s.slice(5, 7)), ey = Number(e.slice(0, 4)), em = Number(e.slice(5, 7));
    if (![sy, sm, ey, em].every(Number.isInteger) || sm < 1 || sm > 12 || em < 1 || em > 12) return ["2026-01", "2026-02", "2026-03"];
    if (sy * 12 + sm > ey * 12 + em) return [s];
    const out = [];
    let y = sy, m = sm;
    while (y * 12 + m <= ey * 12 + em) {
      out.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
      if (m === 12) { y += 1; m = 1; } else m += 1;
      if (out.length > 120) break;
    }
    return out;
  }

  // 화면 표시
  const esc = s => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  // 숫자 표시: 형식 도구를 한 번 만들어 씀 (toLocaleString 은 부를 때마다 새로 만들어 큰 표에서 느림 — 결과는 같음)
  const NF0 = new Intl.NumberFormat("ko-KR"), NF2 = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
  const won = v => NF0.format(Math.round(num(v)));
  const man = v => NF0.format(Math.round(num(v) / 10000));   // 만 원 단위 (좁은 보조 설명 전용)   // 만 원 단위 (좁은 보조 설명 전용)
  const pct = v => `${num(v).toFixed(1)}%`;
  const mmFmt = v => num(v).toFixed(2);
  const CURRENCIES = [
    { code: "KRW", sym: "₩", name: "원 (KRW)", dec: 0, defRate: 1 },
    { code: "USD", sym: "$", name: "달러 (USD)", dec: 2, defRate: 1400 },
    { code: "EUR", sym: "€", name: "유로 (EUR)", dec: 2, defRate: 1520 },
    { code: "JPY", sym: "¥", name: "엔 (JPY)", dec: 0, defRate: 9.5 },
    { code: "CNY", sym: "¥", name: "위안 (CNY)", dec: 2, defRate: 195 }
  ];
  const DEFAULT_FX_RATES = { KRW: 1, USD: 1400, EUR: 1520, JPY: 9.5, CNY: 195 };
  const fxMeta = code => CURRENCIES.find(c => c.code === code) || CURRENCIES[0];
  const fxSym = code => fxMeta(code).sym;
  const fxFmt = (v, code) => {
    const m = fxMeta(code);
    const n = num(v);
    return m.dec === 0 ? Math.round(n).toLocaleString("ko-KR") : n.toLocaleString("ko-KR", { minimumFractionDigits: m.dec, maximumFractionDigits: m.dec });
  };
  const fxAmt = (v, code, showKrwSym) => {
    const c = code || "KRW";
    if (c === "KRW") return showKrwSym ? `₩${won(v)}` : won(v);
    return `${fxSym(c)}${fxFmt(v, c)}`;
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  const stamp = (d = new Date()) => {
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  };
  const nowText = (d = new Date()) => {
    const p = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  // 파일 이름에 쓸 수 있는 ID (원본과 같은 규칙: 영문 · 숫자 · 한글 · - _ 만)
  const dotYm = s => String(s || "").slice(0, 10).replace(/-/g, ".");
  const lastDayYm = ym => {
    const [y, m] = String(ym || "").split("-").map(Number);
    if (!y || !m) return String(ym || "");
    return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  };
  const DIST_MODE_LABEL = { equal_total: "총액 균등", equal_active: "투입월 균등", mm_prop: "투입공수 비례", fill_all: "매달 같은 금액", manual: "월별 직접", by_phase: "회차별 금액", pct_revenue: "매출 비율 (%)", pct_cost: "직접원가 비율 (%)" };
  const textHeight = (text, width, opts = {}) => {
    const pad = opts.pad ?? 2, lh = opts.lh ?? 16, extra = opts.extra ?? 6, min = opts.min ?? 20, max = opts.max ?? 400;
    const lines = String(text || "").split(/\r?\n/).reduce((n, l) => n + Math.max(1, Math.ceil([...l].reduce((w, ch) => w + (ch.charCodeAt(0) > 255 ? 2 : 1), 0) / Math.max(10, width - pad))), 0);
    return Math.max(min, Math.min(max, lines * lh + extra));
  };
  const safeId = id => String(id || "PRJ-NEW").split("").filter(c => /[\p{L}\p{N}_-]/u.test(c)).join("") || "PRJ-NEW";

  const PC = root.PC = Object.assign(root.PC || {}, { NF2, num, inRange, isBlank, pyRound, normalizeYm, monthRange, esc, won, man, pct, mmFmt, CURRENCIES, DEFAULT_FX_RATES, fxMeta, fxSym, fxFmt, fxAmt, clone, stamp, nowText, safeId, dotYm, lastDayYm, DIST_MODE_LABEL, textHeight });
  if (typeof module !== "undefined" && module.exports) module.exports = PC;
})(typeof window !== "undefined" ? window : globalThis);
