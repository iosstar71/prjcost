// 프로젝트 설정 주고받기: 다른 프로젝트(또는 설정 엑셀)의 설정을 이 프로젝트에 넣기 · 설정 엑셀 만들기 · 읽기
//  묶음(GROUPS)마다 고르고, 방식은 add(없는 것만 더함) · overwrite(같은 이름은 바꿈) · replace(똑같이 — 쓰는 항목은 남김)
"use strict";
(function (root) {
  const PC = root.PC || require("../common/util.js");
  const { num, isBlank, clone, normalizeYm } = PC;

  const RATE_F = ["rate", "chg1_ym", "chg1_rate", "chg2_ym", "chg2_rate"];
  const GROUPS = [
    { id: "internal", label: "내부 단가", desc: "직급 · 단가 · 1·2차 변경" },
    { id: "external", label: "외주 단가", desc: "기술등급 · 업체 × 등급 단가 · 변경" },
    { id: "proposal", label: "제안 단가", desc: "제안 직무 · 등급 · 단가 · 근무지 가중치" },
    { id: "accounts", label: "경비 계정", desc: "계정 · 구분 · 인비례 기준금액 · 설명" },
    { id: "org", label: "조직 · 분류", desc: "부서 · 공통경비 기준 · 영역 · 시스템 · 근무지" },
    { id: "report", label: "결재자 · 기준정보 이름", desc: "보고서 결재자 · 기준정보 이름 · 날짜" }
  ];
  const MODES = [
    { v: "add", t: "없는 것만 더하기", d: "이 프로젝트에 없는 항목만 넣음 — 있는 항목 · 금액은 그대로" },
    { v: "overwrite", t: "같은 이름은 덮어쓰기", d: "없는 항목은 넣고, 같은 이름은 가져온 값으로 (이 프로젝트에만 있는 항목은 남김)" },
    { v: "replace", t: "똑같이 맞추기", d: "가져온 설정과 같게 — 이 프로젝트에만 있는 항목은 지움 (인력 · 경비가 쓰는 항목은 남김)" }
  ];
  const OFF_TXT = "사용 안 함";   // 제안 단가표에서 쓰지 않는 직무 × 등급 칸
  // 묶음 안의 목록: [필드, 종류, 이름, 열쇠(keyed 일 때), 값 필드]
  const LISTS = {
    internal: [["internal_grades", "keyed", "내부 직급", g => g.grade, RATE_F]],
    external: [["external_grades", "names", "기술등급"], ["vendor_rates", "keyed", "외주업체 단가", v => `${v.vendor} · ${v.grade}`, RATE_F]],
    proposal: [["proposal_levels", "names", "제안 등급"], ["proposal_roles", "keyed", "제안 직무", r => r.role, ["rates", "off"]], ["site_rate_factors", "map", "근무지 가중치(%)"], ["site_discount_rates", "map", "근무지 견적 할인율(%)"]],
    accounts: [["expense_accounts", "keyed", "경비 계정", a => `${a.account} (${catText(a.category)})`, ["unit_amount", "desc"]]],
    org: [["departments", "names", "부서"], ["dept_common_basis", "value", "공통경비 기준"], ["dept_revenue_basis", "value", "매출 기준"], ["areas", "names", "영역"], ["systems", "names", "시스템"], ["work_sites", "names", "근무지"]],
    report: [["approvers", "value", "결재자"], ["master_version", "value", "기준정보 이름 · 날짜"]]
  };
  const CATS = [{ v: "general", t: "일반경비" }, { v: "custom", t: "기타경비" }, { v: "mm_internal", t: "인비례 · 내부" }, { v: "mm_external", t: "인비례 · 외주" }];
  const BASIS = [{ v: "cost", t: "직접 원가 비율" }, { v: "mm", t: "MM 비율" }, { v: "revenue", t: "매출 비율" }, { v: "equal", t: "똑같이" }, { v: "manual", t: "직접 입력" }];
  const REV_BASIS = BASIS.filter(b => ["cost", "mm", "manual"].includes(b.v));
  const catText = c => (CATS.find(x => x.v === c) || CATS[0]).t;
  const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const fmt = v => (v === undefined || v === null || v === "" ? "-" : typeof v === "number" ? v.toLocaleString("ko-KR") : typeof v === "object"
    ? (Array.isArray(v) ? v.filter(Boolean).join(" · ") || "-" : Object.entries(v).filter(([, x]) => !isBlank(x)).map(([k, x]) => `${k} ${typeof x === "number" ? x.toLocaleString("ko-KR") : x}`).join(", ") || "-") : String(v));
  const fieldText = (f, x) => (f === "dept_common_basis" || f === "dept_revenue_basis" ? (BASIS.find(b => b.v === x) || {}).t || x : f === "approvers" ? fmt(x) : f === "master_version" ? `${(x || {}).name || "-"}${(x || {}).date ? ` (${x.date})` : ""}` : fmt(x));
  const blankValue = (f, v) => (f === "approvers" ? !(v || []).some(Boolean) : f === "master_version" ? !(v && (v.name || v.date)) : isBlank(v));

  // 이 프로젝트가 쓰는 항목 (똑같이 맞추기에서 지우지 않음)
  function usage(project) {
    const p = project || {}, people = (p.internal_labor || []).concat(p.external_labor || []), est = ((p.estimate || {}).labor) || [];
    const exps = (p.general_expenses || []).concat(p.custom_costs || []);
    const set = arr => new Set(arr.map(x => String(x || "").trim()).filter(Boolean));
    
    return {
      internal_grades: set((p.internal_labor || []).map(r => r.grade)),
      external_grades: set((p.external_labor || []).map(r => r.grade).concat(people.map(r => r.tech_grade))),
      vendor_rates: set((p.external_labor || []).map(r => `${r.vendor} · ${r.grade}`)),
      proposal_levels: set(people.map(r => r.prop_level).concat(est.map(l => l.level))),
      proposal_roles: set(people.map(r => r.prop_role).concat(est.map(l => l.role))),
      site_rate_factors: new Set(), site_discount_rates: new Set(),
      expense_accounts: new Set((p.settings && p.settings.expense_accounts || []).filter(a => exps.some(e => e.name === a.account)).map(a => `${a.account} (${catText(a.category)})`)),
      departments: set(people.map(r => r.dept).concat(exps.map(e => e.dept)).concat(Object.keys(p.dept_revenue || {}))),
      areas: set(people.map(r => r.area)),
      systems: set(people.map(r => r.system)),
      work_sites: set(people.map(r => r.site).concat(est.map(l => l.site)))
    };
  }

  // src 설정의 고른 묶음을 project 설정에 넣은 결과와 바뀌는 것 (project 는 바꾸지 않음)
  //  → { settings, changes: [{ group, kind: add|change|remove|keep, text }] }
  function importSettings(project, src, o = {}) {
    const mode = MODES.some(m => m.v === o.mode) ? o.mode : "add", groups = o.groups || GROUPS.map(g => g.id);
    const out = clone((project && project.settings) || {}), s = src || {}, used = usage(project), changes = [];
    groups.forEach(gid => (LISTS[gid] || []).forEach(([f, kind, label, keyOf, fields]) => {
      const note = (k, text) => changes.push({ group: gid, kind: k, text });
      if (s[f] === undefined) return;   // 가져온 쪽에 없는 목록(엑셀에서 시트를 지운 경우 등)은 그대로
      if (kind === "names") {
        const cur = Array.isArray(out[f]) ? out[f].slice() : [], from = (s[f] || []).map(x => String(x).trim()).filter(Boolean);
        from.filter(x => !cur.includes(x)).forEach(x => note("add", `${label} 추가: ${x}`));
        if (mode === "replace") {
          const left = cur.filter(x => !from.includes(x));
          left.filter(x => used[f] && used[f].has(x)).forEach(x => note("keep", `${label} ${x}: 사용 중이라 남김`));
          left.filter(x => !(used[f] && used[f].has(x))).forEach(x => note("remove", `${label} 삭제: ${x}`));
          out[f] = from.concat(left.filter(x => used[f] && used[f].has(x)));
        } else out[f] = cur.concat(from.filter(x => !cur.includes(x)));
      } else if (kind === "keyed") {
        const ok = x => x && (f === "vendor_rates" ? x.vendor && x.grade : f === "expense_accounts" ? x.account : f === "proposal_roles" ? x.role : x.grade);
        const cur = Array.isArray(out[f]) ? out[f].map(clone) : [], from = (s[f] || []).filter(ok);
        const next = [];
        from.forEach(x => {
          const y = cur.find(z => keyOf(z) === keyOf(x));
          if (!y) { next.push(clone(x)); note("add", `${label} 추가: ${keyOf(x)}${fields[0] !== "rates" && !isBlank(x[fields[0]]) ? ` (${fmt(x[fields[0]])})` : ""}`); return; }
          if (mode === "add") { next.push(y); return; }
          const diff = fields.filter(k => !same(k === "rates" ? Object.assign({}, y.rates, x.rates) : x[k], y[k]) && !(isBlank(x[k]) && isBlank(y[k])));
          if (diff.length) note("change", `${label} ${keyOf(x)}: ${diff.map(k => `${fmt(y[k])} → ${fmt(k === "rates" ? Object.assign({}, y.rates, x.rates) : x[k])}`).join(" · ")}`);
          next.push(Object.assign(y, ...fields.map(k => ({ [k]: k === "rates" ? Object.assign({}, y.rates, x.rates) : x[k] === undefined ? undefined : clone(x[k]) }))));
        });
        const left = cur.filter(y => !next.includes(y));
        if (mode === "replace") {
          left.filter(y => used[f] && used[f].has(keyOf(y))).forEach(y => { note("keep", `${label} ${keyOf(y)}: 사용 중이라 남김`); next.push(y); });
          left.filter(y => !(used[f] && used[f].has(keyOf(y)))).forEach(y => note("remove", `${label} 삭제: ${keyOf(y)}`));
          out[f] = next;
        } else out[f] = cur.concat(next.filter(x => !cur.includes(x)));   // 이 프로젝트 순서 그대로, 새 항목은 뒤에
      } else if (kind === "map") {
        const cur = Object.assign({}, out[f] || {}), from = s[f] || {};
        Object.entries(from).forEach(([k, v]) => {
          if (!(k in cur) || isBlank(cur[k])) { if (!isBlank(v)) note("add", `${label} 추가: ${k} ${fmt(v)}`); cur[k] = v; }
          else if (mode !== "add" && !same(cur[k], v)) { note("change", `${label} ${k}: ${fmt(cur[k])} → ${fmt(v)}`); cur[k] = v; }
        });
        if (mode === "replace") Object.keys(cur).filter(k => !(k in from)).forEach(k => { note("remove", `${label} 삭제: ${k}`); delete cur[k]; });
        out[f] = cur;
      } else {
        const v = s[f];
        if (blankValue(f, v) || same(out[f], v)) return;
        if (mode === "add" && !blankValue(f, out[f])) return;
        note(blankValue(f, out[f]) ? "add" : "change", `${label}: ${fieldText(f, out[f])} → ${fieldText(f, v)}`);
        out[f] = clone(v);
      }
    }));
    return { settings: out, changes };
  }

  // ---------- 설정 엑셀 (사람이 고쳐 올리는 파일 — 보이는 시트만 읽음) ----------
  const SHEETS = {
    info: "안내", internal: "내부직급", extGrades: "기술등급", vendors: "외주업체단가", proposal: "제안단가", sites: "근무지",
    accounts: "경비계정", org: "분류", etc: "기타", meta: "Settings_Meta"
  };
  const APPROVERS = ["기안(PM)", "검토", "사업팀장", "영업팀장", "본부장"];
  const RATE_HEAD = ["단가", "1차 변경월", "1차 단가", "2차 변경월", "2차 단가"];
  // 엑셀 시트 목록 (meta: { project_id, project_name, version, saved_at })
  function sheets(settings, meta = {}) {
    const st = settings || {}, head = cells => ({ cells, style: "head" });
    const T = v => ({ v: v === undefined || v === null ? "" : String(v), s: "body" });
    const N = v => (isBlank(v) ? { v: "", s: "money" } : { v: num(v), s: "money" });
    const rateCells = x => [N(x.rate), T(x.chg1_ym), N(x.chg1_rate), T(x.chg2_ym), N(x.chg2_rate)];
    const levels = st.proposal_levels || [];
    const org = [st.departments || [], st.areas || [], st.systems || []], orgN = Math.max(0, ...org.map(l => l.length));
    const info = [
      "IOSTAR-PM Cost 프로젝트 설정 파일 — 고친 뒤 [기준정보 > 프로젝트 설정 > 설정 주고받기 > 설정 엑셀 올리기]로 넣습니다.",
      "",
      "■ 고치는 법",
      "· 시트마다 첫 줄은 제목입니다. 둘째 줄부터 한 줄에 한 항목 — 줄을 더하려면 아래에 이어 쓰고, 지우려면 줄을 지웁니다.",
      "· 금액은 숫자로 (쉼표 있어도 됨), 변경월은 2026-07 (2026.07 · 202607 도 됨). 변경이 없으면 비웁니다.",
      "· 제안단가 시트: 첫 줄의 등급 이름(둘째 칸부터)이 제안 등급 목록입니다. 등급을 더하려면 오른쪽에 열을 더합니다.",
      "· 경비계정의 구분: 일반경비 · 기타경비 · 인비례 · 내부 · 인비례 · 외주 중 하나.",
      "· 분류 시트: 부서 · 영역 · 시스템은 열마다 따로인 목록입니다.",
      "· 시트를 통째로 지우면 그 내용은 올릴 때 건드리지 않습니다. 시트 이름은 바꾸지 마세요.",
      "",
      "■ 올릴 때",
      "· 가져올 묶음과 방식(없는 것만 더하기 · 같은 이름은 덮어쓰기 · 똑같이 맞추기)을 고르고, 바뀌는 것을 본 뒤 적용합니다 (Ctrl+Z 로 되돌림).",
      "· 이미 넣은 인력의 단가는 그대로이고, 단가가 바뀌었으면 [단가 불러오기] 알림이 나옵니다.",
      "",
      `프로젝트: ${meta.project_id || ""} ${meta.project_name || ""}`,
      `저장: ${meta.saved_at || ""} · 프로그램 v${meta.version || ""}`
    ];
    return [
      { name: SHEETS.info, cols: [110], freeze: false, gridLines: false, rows: [{ cells: [{ v: "프로젝트 설정", s: "title" }] }, ...info.map(t => ({ cells: [t] }))] },
      { name: SHEETS.internal, cols: [16, 14, 12, 14, 12, 14], rows: [head(["직급", ...RATE_HEAD]), ...(st.internal_grades || []).map(g => ({ cells: [T(g.grade), ...rateCells(g)] }))] },
      { name: SHEETS.extGrades, cols: [16], rows: [head(["기술등급"]), ...(st.external_grades || []).map(g => ({ cells: [T(g)] }))] },
      { name: SHEETS.vendors, cols: [18, 12, 14, 12, 14, 12, 14], rows: [head(["업체", "등급", ...RATE_HEAD]), ...(st.vendor_rates || []).map(v => ({ cells: [T(v.vendor), T(v.grade), ...rateCells(v)] }))] },
      { name: SHEETS.proposal, cols: [18, ...levels.map(() => 14)], rows: [head(["제안 직무", ...levels]), ...(st.proposal_roles || []).map(r => ({ cells: [T(r.role), ...levels.map(l => (r.off || []).includes(l) ? T(OFF_TXT) : N((r.rates || {})[l]))] }))] },
      { name: SHEETS.sites, cols: [16, 22, 20], rows: [head(["근무지", "제안 단가 가중치(%)", "견적 할인율(%)"]), ...(st.work_sites || []).map(w => ({ cells: [T(w), isBlank((st.site_rate_factors || {})[w]) ? T("") : { v: num(st.site_rate_factors[w]), s: "dec" }, isBlank((st.site_discount_rates || {})[w]) ? T("") : { v: num(st.site_discount_rates[w]), s: "dec" }] }))] },
      { name: SHEETS.accounts, cols: [20, 14, 18, 36], rows: [head(["계정", "구분", "기준금액(원/MM)", "설명"]), ...(st.expense_accounts || []).map(a => ({ cells: [T(a.account), T(catText(a.category)), String(a.category || "").startsWith("mm_") ? N(a.unit_amount) : T(""), T(a.desc)] }))] },
      { name: SHEETS.org, cols: [18, 18, 18], rows: [head(["부서", "영역", "시스템"]), ...Array.from({ length: orgN }, (_, i) => ({ cells: org.map(l => T(l[i])) }))] },
      { name: SHEETS.etc, cols: [22, 36], rows: [head(["항목", "값"]),
        { cells: [T("공통경비 기준"), T((BASIS.find(b => b.v === st.dept_common_basis) || BASIS[0]).t)] },
        { cells: [T("매출 기준"), T((REV_BASIS.find(b => b.v === st.dept_revenue_basis) || REV_BASIS[0]).t)] },
        ...APPROVERS.map((t, i) => ({ cells: [T(`결재 ${i + 1} ${t}`), T((st.approvers || [])[i])] })),
        { cells: [T("기준정보 이름"), T((st.master_version || {}).name)] }, { cells: [T("기준정보 날짜"), T((st.master_version || {}).date)] }] },
      { name: SHEETS.meta, hidden: true, rows: [{ cells: ["kind", "prjcost-settings"] }, { cells: ["project_id", meta.project_id || ""] }, { cells: ["version", meta.version || ""] }, { cells: ["saved_at", meta.saved_at || ""] }] }
    ];
  }
  const isSettingsBook = wb => !!(wb && wb.sheet && wb.sheet(SHEETS.meta) && String(((wb.sheet(SHEETS.meta).rows || [])[0] || [])[1]) === "prjcost-settings");

  // 설정 엑셀 읽기 → { settings(있던 시트만), groups(있는 묶음), warnings, meta }
  function fromWorkbook(wb) {
    if (!isSettingsBook(wb)) throw new Error("프로젝트 설정 파일이 아닙니다 (이 프로그램의 [설정 엑셀 저장]으로 만든 파일을 올리세요).");
    const st = {}, warnings = [], groups = new Set();
    const body = name => { const sh = wb.sheet(name); return sh && !sh.hidden ? (sh.rows || []) : null; };
    const txt = v => String(v === undefined || v === null ? "" : v).trim();
    const amount = (v, where) => {
      const t = txt(v).replace(/[,\s원₩]/g, "");
      if (!t) return "";
      if (!/^-?\d+(\.\d+)?$/.test(t)) { warnings.push(`${where}: 금액이 숫자가 아님 (${txt(v)}) — 비움`); return ""; }
      return num(t);
    };
    const ym = (v, where) => {
      const t = txt(v);
      if (!t) return "";
      let n = "";
      if (/^\d{5}(\.\d+)?$/.test(t)) n = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000).toISOString().slice(0, 7);   // 엑셀이 날짜로 바꾼 칸
      else { const m = /^(\d{4})[-./]?(\d{1,2})(?:[-./]\d{1,2})?$/.exec(t); if (m && +m[2] >= 1 && +m[2] <= 12) n = normalizeYm(`${m[1]}-${m[2].padStart(2, "0")}`, ""); }
      if (!n) warnings.push(`${where}: 변경월 모양이 아님 (${t}) — 비움`);
      return n || "";
    };
    const rateOf = (r, at, where) => ({ rate: amount(r[at], where), chg1_ym: ym(r[at + 1], where), chg1_rate: amount(r[at + 2], where), chg2_ym: ym(r[at + 3], where), chg2_rate: amount(r[at + 4], where) });
    const clean = o => { Object.keys(o).forEach(k => { if (o[k] === "" && k !== "rate") delete o[k]; }); return o; };
    let rows;
    if ((rows = body(SHEETS.internal))) {
      groups.add("internal");
      st.internal_grades = rows.slice(1).filter(r => txt(r[0])).map((r, i) => clean(Object.assign({ grade: txt(r[0]) }, rateOf(r, 1, `내부직급 ${i + 2}행`))));
    }
    if ((rows = body(SHEETS.extGrades))) { groups.add("external"); st.external_grades = rows.slice(1).map(r => txt(r[0])).filter(Boolean); }
    if ((rows = body(SHEETS.vendors))) {
      groups.add("external");
      st.vendor_rates = rows.slice(1).filter(r => txt(r[0]) || txt(r[1])).map((r, i) => {
        if (!txt(r[0]) || !txt(r[1])) warnings.push(`외주업체단가 ${i + 2}행: 업체 · 등급이 모두 있어야 함 — 뺌`);
        return clean(Object.assign({ vendor: txt(r[0]), grade: txt(r[1]) }, rateOf(r, 2, `외주업체단가 ${i + 2}행`)));
      }).filter(v => v.vendor && v.grade);
    }
    if ((rows = body(SHEETS.proposal))) {
      groups.add("proposal");
      const levels = (rows[0] || []).slice(1).map(txt).filter(Boolean);
      st.proposal_levels = levels;
      const isOff = v => txt(v).replace(/\s/g, "") === OFF_TXT.replace(/\s/g, "");
      st.proposal_roles = rows.slice(1).filter(r => txt(r[0])).map((r, i) => ({ role: txt(r[0]),
        rates: Object.fromEntries(levels.map((l, k) => [l, isOff(r[k + 1]) ? "" : amount(r[k + 1], `제안단가 ${i + 2}행`)]).filter(([, v]) => v !== "")),
        off: levels.filter((l, k) => isOff(r[k + 1])) }));
    }
    if ((rows = body(SHEETS.sites))) {
      groups.add("org"); groups.add("proposal");
      st.work_sites = rows.slice(1).map(r => txt(r[0])).filter(Boolean);
      st.site_rate_factors = Object.fromEntries(rows.slice(1).filter(r => txt(r[0]) && txt(r[1])).map((r, i) => [txt(r[0]), amount(r[1], `근무지 ${i + 2}행`)]).filter(([, v]) => v !== ""));
      st.site_discount_rates = Object.fromEntries(rows.slice(1).filter(r => txt(r[0]) && txt(r[2])).map((r, i) => [txt(r[0]), amount(r[2], `근무지 ${i + 2}행`)]).filter(([, v]) => v !== ""));
    }
    if ((rows = body(SHEETS.accounts))) {
      groups.add("accounts");
      st.expense_accounts = rows.slice(1).filter(r => txt(r[0])).map((r, i) => {
        const c = CATS.find(x => x.t.replace(/\s/g, "") === txt(r[1]).replace(/\s/g, "") || x.v === txt(r[1]));
        if (!c) warnings.push(`경비계정 ${i + 2}행: 구분을 모름 (${txt(r[1]) || "빈칸"}) — 일반경비로`);
        const cat = c ? c.v : "general", a = { account: txt(r[0]), category: cat, desc: txt(r[3]) };
        if (cat.startsWith("mm_")) a.unit_amount = amount(r[2], `경비계정 ${i + 2}행`) || 0;
        return a;
      });
    }
    if ((rows = body(SHEETS.org))) {
      groups.add("org");
      ["departments", "areas", "systems"].forEach((k, c) => { st[k] = rows.slice(1).map(r => txt(r[c])).filter(Boolean); });
    }
    if ((rows = body(SHEETS.etc))) {
      const val = label => { const r = rows.find(x => txt(x[0]).startsWith(label)); return r ? txt(r[1]) : undefined; };
      const b = val("공통경비 기준");
      if (b !== undefined) { groups.add("org"); const hit = BASIS.find(x => x.t === b || x.v === b); if (hit) st.dept_common_basis = hit.v; else if (b) warnings.push(`기타: 공통경비 기준을 모름 (${b})`); }
      const rb = val("매출 기준");
      if (rb !== undefined) { groups.add("org"); const hit = REV_BASIS.find(x => x.t === rb || x.v === rb); if (hit) st.dept_revenue_basis = hit.v; else if (rb) warnings.push(`기타: 매출 기준을 모름 (${rb})`); }
      if (APPROVERS.some((t, i) => val(`결재 ${i + 1}`) !== undefined)) { groups.add("report"); st.approvers = APPROVERS.map((t, i) => val(`결재 ${i + 1}`) || ""); }
      if (val("기준정보 이름") !== undefined || val("기준정보 날짜") !== undefined) { groups.add("report"); st.master_version = { name: val("기준정보 이름") || "", date: val("기준정보 날짜") || "" }; }
    }
    const metaRows = wb.sheet(SHEETS.meta).rows || [], meta = Object.fromEntries(metaRows.map(r => [txt(r[0]), txt(r[1])]));
    return { settings: st, groups: GROUPS.map(g => g.id).filter(g => groups.has(g)), warnings, meta };
  }

  const SettingsIO = { GROUPS, MODES, usage, importSettings, sheets, fromWorkbook, isSettingsBook, SHEETS };
  PC.SettingsIO = SettingsIO;
  if (typeof module !== "undefined" && module.exports) module.exports = PC;
})(typeof window !== "undefined" ? window : globalThis);
