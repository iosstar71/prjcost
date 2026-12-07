// =============================================================================
// 엑셀 출력 오케스트레이션 — 작업용 6시트 · 보고용 회사양식 · 종합보고서 · 프로젝트 내보내기 (js/app-export.js)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || (root.PC = {});

  const simSuffixName = (name, S) => (S && S.sandbox && S.sandbox.active)
    ? String(name).replace(/(\.xlsx)$/i, "_시뮬레이션$1")
    : name;

  async function exportWorkingReview(ctx) {
    PC.UI.toast("작업용 사업검토서 기능은 현재 비활성화되어 있습니다.", "warn");
    return;
    const { Calc, Store, UI, Xlsx: X, Workbook: W, safeId } = PC;
    const { S } = ctx;
    try {
      const calc = Calc.calculateProjectCost(S.proj, S.master);
      const sheets = W.workingReviewSheets(S.proj, calc);
      const blob = X.build(sheets);
      const name = simSuffixName(`${safeId(S.proj.project_id)}_작업용사업검토서_${PC.stamp()}.xlsx`, S);
      UI.download(blob, name);
      if (Store.dir) { try { await Store.saveReport(blob, name); } catch (e) { console.warn("[App] working review copy", e); } }
      UI.toast(`${name} 을(를) 만들었습니다${Store.dir ? " (reports 폴더에도 저장)" : ""} — 시트 편집 후 [엑셀 열기]로 재업로드할 수 있습니다.`, "ok");
    } catch (e) { console.error(e); UI.toast(`작업용 사업검토서를 만들지 못했습니다: ${e.message}`, "error"); }
  }

  async function exportTemplate(ctx) {
    const { Calc, Store, UI } = PC;
    const { S, isDirty } = ctx;
    let names = [];
    try { if (Store.dir) { await Store.ensureTemplates(); names = await Store.listTemplates(); } else names = Object.keys(PC.BUILTIN_TEMPLATES || {}); } catch (e) { console.warn("[App] templates", e); }
    const calc = (S.calc && S.calcRev === S.rev) ? S.calc : Calc.calculateProjectCost(S.proj, S.master);
    const hasRateChange = (calc.details.internal_labor || []).concat(calc.details.external_labor || []).some(r => {
      const s = r.effective_snapshot;
      return s && (s.chg1_ym || s.chg2_ym);
    });
    const smartTpl = hasRateChange
      ? (names.find(n => /단가변경/.test(n)) || names[0] || "")
      : (names.find(n => /단가고정/.test(n)) || names[0] || "");
    const defaultTpl = S.lastTemplate && names.includes(S.lastTemplate) ? S.lastTemplate : smartTpl;

    const choice = await PC.AppModals.openReviewChoiceModal({
      names, defaultTpl, hasRateChange, storeLabel: Store.dir ? Store.label : ""
    });
    if (!choice) return;
    if (choice.mode === "working") return exportWorkingReview(ctx);
    if (choice.mode === "report") return exportReport(ctx);

    const tplName = choice.tpl;
    if (!tplName) return UI.toast("templates 폴더에 보고서 양식(xlsx)이 없습니다.", "error");
    S.lastTemplate = tplName;
    try {
      let src = Store.dir ? await Store.templateFile(tplName) : null;
      if (!src) { const b = atob((PC.BUILTIN_TEMPLATES || {})[tplName] || ""); src = Uint8Array.from(b, ch => ch.charCodeAt(0)); }
      const lastSaved = S.file && S.mtime && !isDirty() ? new Date(S.mtime) : new Date();
      const r = await PC.Template.fill(src, PC.Template.values(S.proj, calc, { lastSaved }));
      const name = simSuffixName(PC.Template.outName(tplName, S.proj, lastSaved), S);
      UI.download(r.blob, name);
      if (Store.dir) { try { await Store.saveReport(r.blob, name); } catch (e) { console.warn("[App] report copy", e); } }
      const notes = [], ck = r.check;
      if (r.unknown.length) {
        notes.push(`구버전/호환되지 않는 양식 항목 ${r.unknown.length}건이 감지되어 빈칸 처리되었습니다 — [최신 양식 업데이트] 후 기본 양식(단가고정 · 단가변경)을 사용해 주세요`);
      }
      if (r.empty.length) {
        const preview = r.empty.length > 5 ? `${r.empty.slice(0, 5).join(", ")} 외 ${r.empty.length - 5}건` : r.empty.join(", ");
        notes.push(`미입력 항목: ${preview}`);
      }
      if (ck.items.length && !ck.failed.length) notes.push(`합계 수식 검증 ${ck.items.length}개 항목 일치`);
      if (ck.problems.length) notes.push(`계산해 보지 못한 수식 ${ck.problems.length}개 (${ck.problems.slice(0, 3).map(x => `${x.sheet}!${x.ref} ${x.reason}`).join(", ")}) — Excel 에서는 계산됨`);
      UI.toast(`${name} 을(를) 만들었습니다${Store.dir ? " (reports 폴더에도 저장)" : ""}.${notes.length ? " " + notes.join(" · ") : ""}`, r.unknown.length ? "error" : "ok");
      if (ck.failed.length) {
        const show = v => (typeof v === "number" ? (Math.abs(v) >= 1000 ? PC.pyRound(v, 2).toLocaleString("ko-KR") : String(PC.pyRound(v, 4))) : v === null || v === "" ? "빈칸" : String(v));
        await UI.choose("사업검토서 수식 검증", `파일은 만들었지만, 양식의 수식으로 계산한 값이 프로그램 값과 다른 항목이 있습니다. 양식(templates 폴더)의 합계 수식 범위 · 참조를 확인해 주세요.\n\n${ck.failed.slice(0, 10).map(x => `· ${x.name}: 양식 ${show(x.sheet)} / 프로그램 ${show(x.program)}`).join("\n")}${ck.failed.length > 10 ? `\n… 외 ${ck.failed.length - 10}개` : ""}`, [{ id: "ok", label: "확인", cls: "primary" }]);
      }
    } catch (e) { console.error(e); UI.toast(`양식을 채우지 못했습니다: ${e.message}`, "error"); }
  }

  async function buildBuiltinTemplates() {
    const { Store, UI } = PC;
    if (!Store.dir) return UI.toast("먼저 [폴더 연결]로 고친 양식이 든 자료 폴더를 연결하세요.", "error");
    const names = await Store.listTemplates();
    if (!names.length) return UI.toast("templates 폴더에 보고서 양식(xlsx)이 없습니다.", "error");
    if (!(await UI.confirm("배포용 기본 양식 만들기 (관리자용)", `연결한 폴더(${Store.label}/templates)의 양식 ${names.length}개를 프로그램 기본 양식으로 담은 builtin-templates.js 를 내려받습니다.\n\n${names.join("\n")}\n\n받은 파일로 프로그램 폴더의 static/js/report/builtin-templates.js 를 바꾼 뒤 배포하세요. 폴더를 연결하기 전이나 새 자료 폴더에서도 이 양식들이 기본 양식이 됩니다 (이미 같은 이름의 양식이 있는 자료 폴더는 그대로).`, "내려받기"))) return;
    const b64 = async f => { const u = new Uint8Array(await f.arrayBuffer()); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
    const items = [];
    for (const n of names) items.push(`    ${JSON.stringify(n)}: "${await b64(await Store.templateFile(n))}"`);
    const js = "// 기본 보고서 양식 (tools/make_templates.py 또는 [배포용 기본 양식 만들기]가 만듦 — 고치지 말 것). 자료 폴더 templates 에 없으면 처음 연결할 때 넣어 줌\n"
      + "(function (root) {\n  \"use strict\";\n  const PC = root.PC || (root.PC = {});\n  PC.BUILTIN_TEMPLATES = {\n" + items.join(",\n") + "\n  };\n})(typeof window !== \"undefined\" ? window : globalThis);\n";
    UI.download(new Blob([js], { type: "text/javascript;charset=utf-8" }), "builtin-templates.js");
    UI.toast(`builtin-templates.js 를 내려받았습니다 (양식 ${names.length}개) — 프로그램 폴더의 static/js/report/ 에 있는 같은 파일과 바꾸세요.`, "ok");
  }

  function exportProject(ctx) {
    const { Calc, UI, Xlsx: X, Workbook: W, safeId } = PC;
    const { S, isDirty } = ctx;
    const name = `${safeId(S.proj.project_id)}_${PC.stamp()}.xlsx`;
    const calc = (S.calc && S.calcRev === S.rev) ? S.calc : Calc.calculateProjectCost(S.proj, S.master);
    UI.download(X.build(W.projectSheets(S.proj, calc, [])), name);
    UI.toast(`프로젝트 파일을 내려받았습니다 — ${name}${isDirty() ? " (저장하지 않은 고침 포함)" : ""}`, "ok");
  }

  async function exportReport(ctx) {
    const { Calc, Store, UI, Xlsx: X, safeId } = PC;
    const { S } = ctx;
    const calc = (S.calc && S.calcRev === S.rev) ? S.calc : Calc.calculateProjectCost(S.proj, S.master);
    const sheets = PC.Report.sheets(S.proj, calc), chk = PC.Report.check(sheets);
    if (chk.failed.length || chk.problems.length) {
      const show = v => (typeof v === "number" ? (Math.abs(v) >= 100 ? Math.round(v).toLocaleString("ko-KR") : String(PC.pyRound(v, 4))) : String(v === undefined || v === null ? "-" : v));
      const mmOnly = chk.failed.length && chk.failed.every(x => x.tol < 0.01 && x.tol > 0.001);
      const lines = chk.failed.slice(0, 8).map(x => `· ${x.sheet} ${x.ref} — 화면 ${show(x.want)} / 수식 ${show(x.got)}`).concat(chk.problems.slice(0, 3).map(x => `· ${x.sheet} ${x.ref} — 계산 못 함 (${x.reason})`));
      const more = chk.failed.length + chk.problems.length - lines.length;
      const c = await UI.choose("합계 수식이 화면과 다릅니다", `수식 ${chk.total}개 중 ${chk.failed.length + chk.problems.length}개가 화면 값과 다릅니다.${mmOnly ? " 모두 MM 칸 — 소수 셋째 자리까지 들어간 MM(예전 파일)의 반올림 차이입니다." : ""}\n${lines.join("\n")}${more > 0 ? `\n· 그 밖에 ${more}개` : ""}`,
        [{ id: "cancel", label: "취소" }, { id: "ok", label: "그래도 내보내기", cls: "primary" }]);
      if (c !== "ok") return;
    }
    const blob = X.build(sheets);
    const name = simSuffixName(`${safeId(S.proj.project_id)}_원가보고서_${PC.stamp()}.xlsx`, S);
    UI.download(blob, name);
    if (Store.dir) { try { await Store.saveReport(blob, name); } catch (e) { console.warn("[App] report copy", e); } }
    UI.toast(`보고서를 내려받았습니다 — ${name}${Store.dir ? " (reports 폴더에도 저장)" : ""} · 합계 수식 ${chk.total}개${chk.failed.length || chk.problems.length ? "" : " 모두 화면과 같음"}`, "ok");
  }

  PC.AppExport = { exportWorkingReview, exportTemplate, buildBuiltinTemplates, exportProject, exportReport };
})(typeof window !== "undefined" ? window : globalThis);
