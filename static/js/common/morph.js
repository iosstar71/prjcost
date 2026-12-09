// =============================================================================
// 바뀐 부분만 다시 그리기 — 화면 HTML 을 새로 만든 뒤, 지금 화면 요소와 비교해 다른 곳만 고침
//  · 같은 자리 · 같은 태그(표 줄은 data-row, 그 밖은 id 도 같아야)면 요소를 그대로 두고 속성 · 글자 · 자식만 맞춤
//    다르면 그 요소만 새것으로 바꿈 → 화면 배치를 처음부터 다시 하지 않고, 입력 중인 칸 · 스크롤 · 열 너비가 그대로
//  · 화면을 그린 뒤 프로그램이 붙이는 것은 지우지 않음: style 속성(틀 고정 · 열 너비 · 빈 줄 높이),
//    틀 고정 · 열 너비 표시 class(fz* · rz*), 고른 칸 표시(cell-sel), 열 너비 손잡이(span.col-rz)
//  · 포커스가 있는 입력칸의 값은 건드리지 않음 (치던 글자 그대로)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const KEEP_CLS = /^(fz|fz-last|fz\d+|rz|rz-set|rz-rel|cell-sel)$/;
  const isKeep = n => n.nodeType === 1 && n.classList.contains("col-rz");

  function same(o, n) {
    if (o.nodeType !== n.nodeType) return false;
    if (o.nodeType !== 1) return true;
    if (o.tagName !== n.tagName) return false;
    if (o.tagName === "TR" && o.getAttribute("data-row") !== n.getAttribute("data-row")) return false;
    if (o.id !== n.id) return false;
    // 입력칸 ↔ 글자 칸(큰 표) 같은 바뀜은 bind 가 달라 새것으로
    if ((o.tagName === "INPUT" || o.tagName === "SELECT") && o.getAttribute("data-bind") !== n.getAttribute("data-bind")) return false;
    if (o.tagName === "INPUT" && o.type !== n.type) return false;
    return true;
  }
  function syncClass(o, n) {
    const want = n.getAttribute("class") || "";
    const keep = [...o.classList].filter(c => KEEP_CLS.test(c));
    const next = keep.length ? (want ? want + " " : "") + keep.filter(c => !(" " + want + " ").includes(" " + c + " ")).join(" ") : want;
    if ((o.getAttribute("class") || "") !== next) { if (next) o.setAttribute("class", next); else o.removeAttribute("class"); }
  }
  function syncAttrs(o, n) {
    const oa = o.attributes, na = n.attributes;
    for (let k = oa.length - 1; k >= 0; k--) {
      const nm = oa[k].name;
      if (nm !== "style" && nm !== "class" && !n.hasAttribute(nm)) o.removeAttribute(nm);
    }
    for (let k = 0; k < na.length; k++) {
      const nm = na[k].name, v = na[k].value;
      if (nm === "class" || nm === "style") continue;
      if (o.getAttribute(nm) !== v) o.setAttribute(nm, v);
    }
    syncClass(o, n);
  }
  function syncNode(o, n) {
    if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    const tag = o.tagName;
    if ((tag === "TR" || tag === "TD") && o.isEqualNode(n)) return;   // 그대로인 줄 · 칸은 브라우저 비교로 바로 건너뜀
    syncAttrs(o, n);
    if (tag === "INPUT") {
      if (o !== document.activeElement) {
        if (o.type === "checkbox" || o.type === "radio") { if (o.checked !== n.checked) o.checked = n.checked; }
        else if (o.value !== n.value) o.value = n.value;
      }
      return;
    }
    if (tag === "TEXTAREA") { if (o !== document.activeElement && o.value !== n.value) o.value = n.value; return; }
    if (tag === "SVG" || tag === "svg") { if (!o.isEqualNode(n)) o.replaceWith(n); return; }
    syncChildren(o, n);
    if (tag === "SELECT" && o !== document.activeElement) {
      const sel = n.querySelector("option[selected]") || n.querySelector("option");
      const v = sel ? sel.value : "";
      if (o.value !== v) o.value = v;
    }
  }
  function syncChildren(op, np) {
    let o = op.firstChild, n = np.firstChild;
    while (n) {
      const nNext = n.nextSibling;
      while (o && isKeep(o)) o = o.nextSibling;
      if (!o) { op.appendChild(n); n = nNext; continue; }
      const oNext = o.nextSibling;
      if (same(o, n)) syncNode(o, n);
      else op.replaceChild(n, o);
      o = oNext; n = nNext;
    }
    while (o) { const x = o.nextSibling; if (!isKeep(o)) op.removeChild(o); o = x; }
  }
  // root 의 내용을 html 로 (바뀐 곳만)
  function html(rootEl, str) {
    const tpl = document.createElement("template");
    tpl.innerHTML = str;
    syncChildren(rootEl, tpl.content);
  }
  PC.Morph = { html };
})(window);
