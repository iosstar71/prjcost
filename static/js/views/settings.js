// =============================================================================
// 기준정보 탭 · 전체 탭 레지스트리 (js/views/settings.js)
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC;
  const { esc, won, man, num, icon, mmFmt, CURRENCIES, fxSym, fxAmt, fxFmt } = PC;
  const M = PC.Model;
  const V = PC._V;
  const {
    args, btn, del, money, inp, mmValStr, mmInp, fxBadge, baseAmt, shortPeriod,
    fxBreakdownLine, fxInpWrap, fxFootLine, sel, chk, field, head, subHead,
    empty, sumBy, amtPct, GRID_HINT, gridTable, monthCols, APPROVER_TITLES
  } = V;

  const SETTING_GROUPS = [
    { id: "project", label: "프로젝트 설정", desc: "이 프로젝트에만 적용 — 사용 기능 · 단가 · 금액 · 영역 · 시스템 · 외환", tabs: [
      { id: "features", label: "사용 기능" },
      { id: "rates", label: "인건비 단가" },
      { id: "vendors", label: "외주업체 단가", count: st => (st.vendor_rates || []).length },
      { id: "proposal_rates", label: "제안 단가" },
      { id: "areas", label: "영역 · 시스템", count: st => (st.areas || []).length + (st.systems || []).length },
      { id: "fx", label: "외환 · 통화" },
      { id: "forms", label: "보고서 양식 · 샘플" },
      { id: "transfer", label: "설정 주고받기" }] },
    { id: "master", label: "마스터 (전사 공통)", desc: "전사가 같이 쓰는 목록 — 금액 없음. 고친 뒤 [마스터 파일 > 마스터로 저장]으로 배포", tabs: [
      { id: "grades", label: "직급 · 기술등급", count: st => (st.internal_grades || []).length + (st.external_grades || []).length },
      { id: "proposal", label: "제안 직무 · 등급", count: st => (st.proposal_roles || []).length },
      { id: "sites", label: "근무지 · 부서", count: st => (st.work_sites || []).length + (st.departments || []).length },
      { id: "accounts", label: "경비 계정", count: st => (st.expense_accounts || []).length },
      { id: "approvers", label: "결재자" },
      { id: "masterfile", label: "마스터 파일" }] }
  ];
  const ALL_SETTING_TABS = SETTING_GROUPS.flatMap(g => g.tabs.map(t => Object.assign({ group: g.id }, t)));
  function settings(p, c, ctx) {
    const st = p.settings;
    const ALIAS = { systems: "areas", depts: "sites" };   // v1.7.4: 영역 · 시스템, 근무지 · 부서를 한 화면으로
    const want = ALIAS[ctx.sub] || ctx.sub;
    const sub = ALL_SETTING_TABS.some(t => t.id === want) ? want : "rates";
    const group = SETTING_GROUPS.find(g => g.tabs.some(t => t.id === sub));
    const groupBar = `<div class="set-groups">${SETTING_GROUPS.map(g => `<button class="set-group${g === group ? " active" : ""}" data-act="showSettings" data-args="${args(g.tabs[0].id)}"><b>${esc(g.label)}</b><small>${esc(g.desc)}</small></button>`).join("")}</div>`;
    const subTabs = `<div class="seg" role="tablist">${group.tabs.map(t => `<button class="seg-btn${t.id === sub ? " active" : ""}" data-act="showSettings" data-args="${args(t.id)}">${esc(t.label)}${t.count ? `<span class="cnt">${t.count(st)}</span>` : ""}</button>`).join("")}</div>`;
    const narrow = html => `<div class="narrow">${html}</div>`;
    const text = (b, label, cls) => ({ b, t: "text", l: label, th: `<th class="l">${esc(label)}</th>`, cell: (r, base) => `<td class="l">${inp(b ? `${base}.${b}` : base, b ? r[b] : r, { cls: cls || "w-lg", label })}</td>` });
    const roCol = (b, label) => ({ b: "@ro", t: "skip", l: label, th: `<th class="l">${esc(label)}</th>`, cell: r => `<td class="l ro">${esc(b ? r[b] : r)}</td>` });   // 마스터에서 정한 이름 (여기서는 못 고침)
    const moneyCol = (b, label) => ({ b, t: "num", l: label, th: `<th>${esc(label)}</th>`, cell: (r, base) => `<td>${inp(`${base}.${b}`, r[b], { money: true, cls: "w-md", label })}</td>` });
    const blankMoney = (b, label, ph) => ({ b, t: "blank-num", l: label, th: `<th title="비우면 변경 없음">${esc(label)}</th>`, cell: (r, base) => `<td>${inp(`${base}.${b}`, r[b], { money: true, kind: "blank-num", cls: "w-md", ph: ph || "변경 없음", label })}</td>` });
    const fromMaster = what => `<p class="muted">${esc(what)}의 목록은 [마스터] 쪽에서 더하거나 고칩니다.</p>`;
    // 단가변경 1차 · 2차 (내부 직급 · 외주업체 단가 같은 모양) — 변경월부터 그 단가. 입력 문제는 표 아래에 (Calc.rateStepIssue)
    const monthCol = (b, label) => ({ b, t: "month", l: label, th: `<th title="이 달부터 바뀐 단가">${esc(label)}</th>`, cell: (r, base) => `<td>${inp(`${base}.${b}`, r[b], { type: "month", label })}</td>` });
    const stepCols = () => [monthCol("chg1_ym", "변경1 적용월"), blankMoney("chg1_rate", "기준단가(변경1)"), monthCol("chg2_ym", "변경2 적용월"), blankMoney("chg2_rate", "기준단가(변경2)")];
    const stepNotes = (rows, name) => {
      const bad = rows.map(r => [name(r), PC.Calc.rateStepIssue(r)]).filter(x => x[1]);
      const wait = rows.filter(r => (r.chg1_ym && PC.isBlank(r.chg1_rate)) || (r.chg2_ym && PC.isBlank(r.chg2_rate))).map(name);
      const out = bad.map(([n, t]) => `<span class="bad">${icon("info")}${esc(n)}: ${esc(t)}</span>`)
        .concat(wait.length ? [`<span>${icon("info")}변경월만 있고 단가가 빈 줄 ${wait.length}개 (${esc(wait.slice(0, 6).join(", "))}${wait.length > 6 ? " …" : ""}) — 단가를 넣기 전에는 변경 없음으로 계산</span>`] : []);
      return out.length ? `<div class="emp-notes">${out.join("")}</div>` : "";
    };
    const bulkBtn = list => btn("변경월 일괄 등록", "bulkChangeMonths", [list], "sm", "1차 · 2차 변경월을 모든 줄에 한 번에 넣기 (단가는 줄마다)", "range");
    let body = "";
    // ---- 프로젝트 설정 ----
    if (sub === "rates") body = `<div class="vendor-rates-wrap">${subHead("내부 직급별 월 기준단가 · 단가변경", "직급을 고르면 인력의 기준단가가 이 값으로 들어갑니다 · 단가변경은 변경1 · 변경2까지 (연봉 · 승진 등) · " + GRID_HINT, bulkBtn("internal_grades"))
      + gridTable({ order: true, list: "settings.internal_grades", rows: st.internal_grades || [], newLabel: "직급 입력", cols: [text("grade", "직급"), moneyCol("rate", "기준단가"), ...stepCols()] })
      + stepNotes(st.internal_grades || [], r => r.grade)
      + fromMaster("직급")}</div>`;
    else if (sub === "vendors") {
      const chg = M.feat(p, "vendorRateChange");   // 사용 기능 '외주 단가 변경'을 끄면 변경 차수 · 변경 월 칸을 숨김
      body = `<div class="vendor-rates-wrap">${subHead(chg ? "외주업체별 기술등급 단가 · 단가변경" : "외주업체별 기술등급 단가", "외주 인력의 적용단가를 비워 두면 이 단가 · " + (chg ? "단가변경은 변경1 · 변경2까지 · " : "단가변경은 [사용 기능 > 외주 단가 변경]을 켜면 · ") + GRID_HINT, chg ? bulkBtn("vendor_rates") : "")
      + gridTable({ order: true, list: "settings.vendor_rates", rows: st.vendor_rates || [], newLabel: "업체 입력", cols: [text("vendor", "업체"),
        { b: "grade", t: "text", l: "기술등급", th: `<th>기술등급</th>`, cell: (r, base) => `<td>${sel(`${base}.grade`, r.grade || "", st.external_grades || [], { label: "기술등급", cls: "s-sm" })}</td>` },
        moneyCol("rate", "기준단가"), ...(chg ? stepCols() : [])] })
      + (chg ? stepNotes(st.vendor_rates || [], r => `${r.vendor || ""} ${r.grade || ""}`) : "")}</div>`;
    }
    else if (sub === "proposal_rates") {
      const levels = st.proposal_levels || [], sites = st.work_sites || [], sf = st.site_rate_factors || {}, sd = st.site_discount_rates || {};
      const siteRows = sites.map(s => {
        const f = PC.Calc.siteRateFactor(st, s), d = PC.Calc.siteDiscountRate(st, s);
        const how = [f === 100 ? "" : `제안 단가의 ${f}%`, d ? `견적가에서 ${d}% 추가 할인` : ""].filter(Boolean).join(" · ") || "기본 단가 그대로";
        return `<tr><td class="l ro">${esc(s)}</td><td>${inp(`settings.site_rate_factors.${s}`, sf[s] === undefined ? "" : sf[s], { type: "number", step: "1", kind: "blank-num", cls: "w-sm", ph: "100", label: `${s} 가중치(%)` })} %</td>`
          + `<td>${inp(`settings.site_discount_rates.${s}`, sd[s] === undefined ? "" : sd[s], { type: "number", step: "0.1", kind: "blank-num", cls: "w-sm", ph: "0", label: `${s} 견적 할인율(%)` })} %</td><td class="l muted">${how}</td></tr>`;
      }).join("");
      const ri = base => Number(String(base).split(".").pop());
      const offMode = !!PC._V.propOffMode;
      const modeBtn = offMode ? btn("완료", "setPropOffMode", [false], "sm primary", "사용 안 함 칸 지정을 마칩니다")
        : btn("사용 안 함 칸 지정", "setPropOffMode", [true], "sm", "쓰지 않는 직무 × 등급 칸을 눌러서 지정합니다", "settings");
      const offCell = (r, base, l) => {
        const off = (r.off || []).includes(l), v = (r.rates || {})[l], who = `${r.role} ${l}`;
        if (offMode) return `<td class="prop-pick${off ? " off" : ""}"><button type="button" class="prop-pick-btn" data-act="toggleProposalOff" data-args="${args(ri(base), l)}" aria-pressed="${off}" title="${esc(who)} — 눌러서 ${off ? "다시 사용" : "사용 안 함"}">${off ? "사용 안 함" : (PC.isBlank(v) ? "사용" : esc(won(v)))}</button></td>`;
        if (off) return `<td class="prop-off" title="${esc(who)} 사용 안 함 — [사용 안 함 칸 지정]에서 바꿀 수 있습니다">사용 안 함</td>`;
        return `<td>${inp(`${base}.rates.${l}`, v, { money: true, kind: "blank-num", cls: "w-md", label: who })}</td>`;
      };
      body = subHead("고객 제안 단가 (/MM)", (offMode ? "칸을 누르면 [사용 ↔ 사용 안 함]이 바뀝니다 · 다 되면 [완료]" : "견적서의 인건비 = 견적 MM × 이 단가 × 근무지 가중치(%) · 회색 칸은 사용 안 함 (견적 · 인력의 등급 목록에서 빠짐) · " + GRID_HINT), modeBtn)
        + gridTable({ fixed: true, list: "settings.proposal_roles", rows: st.proposal_roles || [], cols: [roCol("role", "제안 직무"),
          ...levels.map(l => ({ b: `rates.${l}`, t: "blank-num", l, th: `<th>${esc(l)}</th>`, cell: (r, base) => offCell(r, base, l) }))] })
        + fromMaster("제안 직무 · 등급")
        + (M.feat(p, "sites") ? narrow(subHead("근무지별 제안 단가 가중치 · 견적 할인율 (%)", "가중치: 근무지에 따라 제안 단가를 달리함 (비우면 100%) · 견적 할인율: 그 근무지 인건비 견적가에서 추가로 깎음 (비우면 0%) — PR단계 · 구매 할인은 그 뒤 금액에 적용")
          + `<div class="tbl-wrap flat"><table><thead><tr><th class="l">근무지</th><th>가중치 (%)</th><th>견적 할인율 (%)</th><th class="l">적용 설명</th></tr></thead><tbody>${siteRows || empty(4, "등록된 근무지가 없습니다.")}</tbody></table></div>`
          + fromMaster("근무지")) : "");
    }
    else if (sub === "features") {
      const use = M.featureUse(p), f = p.features || {};
      body = narrow(`<section class="sub-card">${subHead("사용 기능", "이 프로젝트에서 쓸 기능만 켭니다 — 끈 기능은 화면에서 숨고, 계산은 늘 자료대로입니다")}
        <div class="feat-list">${M.FEATURES.map(x => {
          const on = !!f[x.id], n = use[x.id], lock = on && n > 0;
          return `<label class="feat-item${lock ? " locked" : ""}" data-feature="${esc(x.id)}"><input type="checkbox" data-act="toggleFeature" data-args="${args(x.id)}"${on ? " checked" : ""}${lock ? " disabled" : ""}><span class="feat-name">${esc(x.label)}</span><span class="muted fs-sm">${esc(x.desc)}</span>${lock ? `<span class="tag warn" title="자료를 지우거나 기본값으로 바꾸면 끌 수 있습니다">사용 중 · 자료 ${n}건</span>` : "<span></span>"}</label>`;
        }).join("")}</div>
        <p class="muted fs-sm mt">파일을 열거나 올릴 때 · 작업용 사업검토서를 반영할 때, 자료가 있는 기능은 자동으로 켜집니다 (끄지는 않음). 새 프로젝트는 모두 꺼진 채로 시작하고 [새 프로젝트] 창에서 고를 수 있습니다.</p></section>`);
    }
    else if (sub === "fx") body = narrow(`<section class="sub-card">${subHead("외환 · 다중 통화 설정", "해외 프로젝트·해외출장비 등 외화가 포함될 때 사용 (기본 OFF)")}
      <p class="muted">외환 사용을 켜면 인력·경비·재료비의 성명/항목 옆에 작은 통화 버튼(예: <b>$</b>)이 표시됩니다. 버튼을 눌러 항목별 통화와 환율을 지정할 수 있으며, 2개 이상 통화가 사용되면 <b>원가 구성</b>과 상단 요약에 통화별 분리 금액과 환율 환산 총액이 함께 표시됩니다.</p>
      <div class="form-grid mt">
        ${field("외환(다중 통화) 사용", `<label class="sim-chk-inline"><input type="checkbox" data-act="toggleFeature" data-args="${args("fx")}" aria-label="외환 사용"${p.fx_enabled ? " checked" : ""}><span>체크 시 인력·경비 항목별 통화 버튼 및 외환 편집기 활성화 — [사용 기능 > 외환 사용]과 같음</span></label>`, { full: true })}
        ${p.fx_enabled ? field("기본 통화", sel("base_currency", p.base_currency || "KRW", CURRENCIES.map(x => ({ v: x.code, t: `${x.sym} ${x.name}` }))), { help: "프로젝트 기본 표시·집계 통화 (예: USD 선택 시 모든 항목에 $ 표시)" }) : ""}
      </div>
      ${p.fx_enabled ? `<div class="fx-rates-box mt">${CURRENCIES.filter(x => x.code !== "KRW").map(x => field(`기준 환율 (${x.code} → 원)`, inp(`fx_rates.${x.code}`, (p.fx_rates || {})[x.code] ?? x.defRate, { money: true, cls: "w-sm", label: `${x.code} 환율` }))).join("")}</div>` : ""}
    </section>`);
    else if (sub === "forms") body = `<div class="forms-split">
      <div class="forms-left"><section class="sub-card">${subHead("보고서 양식", "머리줄 [사업검토서]")}<p class="muted">자료 폴더의 templates 에 있는 엑셀 양식(xlsx)의 {{자리표시}} 칸에 값을 넣어 새 파일로 만듭니다. 양식은 Excel 에서 직접 고치고, 값이 들어갈 칸에 아래 이름을 {{이름}} 으로 적으면 됩니다. 칸에 자리표시 하나만 있으면 숫자는 숫자로 들어가 양식의 통화 · % 서식이 적용됩니다(비율은 0.4667 같은 소수).</p>
        <details class="fold"><summary>자리표시 목록 (${PC.Template.KEYS.length}개) — 눌러서 펼치기 · 접기</summary>
        <div class="tbl-wrap flat"><table class="keys fit"><thead><tr><th class="l">자리표시</th><th class="l">값</th><th class="l">이 프로젝트에서</th></tr></thead><tbody>${(() => { const v = PC.Template.values(p, c, {}); return PC.Template.KEYS.map(([k, t]) => `<tr><td class="l"><code>{{${esc(k)}}}</code></td><td class="l">${esc(t)}</td><td class="l">${esc(typeof v[k] === "number" ? (Math.abs(v[k]) < 1 && v[k] !== 0 ? `${(v[k] * 100).toFixed(2)}%` : won(v[k])) : v[k])}</td></tr>`).join(""); })()}</tbody></table></div></details></section></div>
      <div class="forms-right"><section class="sub-card">${subHead("샘플 프로젝트")}<p class="muted">화면을 익히거나 시연할 때 — 예시 자료가 든 새 프로젝트를 엽니다 (지금 프로젝트는 그대로). 직급 · 직무 · 영역 등 이름은 이 PC 의 마스터 목록으로, 단가 · 금액은 예시 값으로 채웁니다 (결재자도 가짜 이름).</p>${btn("샘플 프로젝트 추가", "addSample", [], "", "예시 자료로 새 프로젝트", "plus")}</section>
      <section class="sub-card admin-card"><div class="sec-head"><h3>배포용 기본 양식 만들기</h3><span class="tag admin-tag">관리자용</span><span class="ph-desc">프로그램을 배포하기 전에 양식을 바꿀 때</span></div>
        <ol class="muted steps-list"><li>고친 양식(xlsx)을 연결한 자료 폴더의 templates 에 넣습니다 (같은 이름이면 기본 양식을 바꾸고, 새 이름이면 기본 양식에 더해짐).</li><li>[배포용 기본 양식 만들기] → builtin-templates.js 를 내려받습니다.</li><li>프로그램 폴더의 static/js/report/builtin-templates.js 를 이 파일로 바꾼 뒤 압축해 배포합니다.</li></ol>
        <p class="muted">폴더를 연결하기 전에는 프로그램 안의 기본 양식으로 출력하므로, 프로그램 폴더의 엑셀만 고쳐서는 바뀌지 않습니다.</p>
        ${btn("배포용 기본 양식 만들기", "buildBuiltinTemplates", [], "", "연결한 폴더의 templates 양식을 담은 static/js/report/builtin-templates.js 를 내려받음", "download")}</section></div></div>`;
    // ---- 마스터 (전사 공통 목록) ----
    else if (sub === "grades") body = `<div class="split-2 even"><div>${subHead("내부 직급", "위에서부터 높은 직급 순서로 — 단가는 [프로젝트 설정 > 인건비 단가]")}${gridTable({ order: true, list: "settings.internal_grades", rows: st.internal_grades || [], newLabel: "직급 입력", cols: [text("grade", "직급", "w-md")] })}</div>
      <div>${subHead("기술등급", "위에서부터 높은 등급 순서로 · 내부 · 외주 인력이 같이 씀 — 업체별 단가는 [프로젝트 설정 > 외주업체 단가]")}${gridTable({ order: true, list: "settings.external_grades", rows: st.external_grades || [], newLabel: "기술등급 입력", cols: [text("", "기술등급", "w-md")] })}</div></div>`;
    else if (sub === "proposal") body = `<div class="split-2 even"><div>${subHead("고객 제안 직무", "단가는 [프로젝트 설정 > 제안 단가]")}${gridTable({ order: true, list: "settings.proposal_roles", rows: st.proposal_roles || [], newLabel: "직무 입력", cols: [text("role", "제안 직무", "w-md")] })}</div>
      <div>${subHead("제안 등급", "모든 직무가 같은 등급 체계 · 위에서부터 높은 등급 순서로 (Lvl1 · 1등급 처럼 번호로만 다르면 순서 상관없음)")}${gridTable({ order: true, list: "settings.proposal_levels", rows: st.proposal_levels || [], newLabel: "등급 입력", cols: [text("", "제안 등급", "w-md")] })}</div></div>`;
    else if (sub === "areas") body = `<div class="split-2 even"><div>${subHead("영역", "인력마다 고르는 영역 (컨설팅 · 개발 …) — [투입 현황]에서 영역별로 MM · 금액을 봅니다")
      + gridTable({ order: true, list: "settings.areas", rows: st.areas || [], newLabel: "영역 입력", cols: [text("", "영역")] })}</div>
      <div>${subHead("시스템", "인력마다 시스템 하나 — [투입 현황]에서 시스템별로 봅니다")
      + gridTable({ order: true, list: "settings.systems", rows: st.systems || [], newLabel: "시스템 입력", cols: [text("", "시스템")] })}</div></div>`;
    else if (sub === "sites") body = `<div class="split-2 even"><div>${subHead("근무지", "인력마다 고르는 근무지 (본사 · 고객사 · 원격 …)")
      + gridTable({ order: true, list: "settings.work_sites", rows: st.work_sites || [], newLabel: "근무지 입력", cols: [text("", "근무지")] })}</div>
      <div>${subHead("부서", "[프로젝트 설정 > 사용 기능 > 복수 부서]를 켜면 인력 · 경비에 부서 칸과 [부서별매출] 탭이 나타납니다")
      + gridTable({ order: true, list: "settings.departments", rows: st.departments || [], newLabel: "부서 입력", cols: [text("", "부서")] })}</div></div>`;
    else if (sub === "accounts") body = subHead("경비 계정", "인비례 계정은 인력 MM × 기준금액(원/MM)으로 자동 계산 — 기준금액은 프로젝트마다 [경비] 탭에서 넣습니다")
      + gridTable({ order: true, list: "settings.expense_accounts", rows: st.expense_accounts || [], newLabel: "계정 입력", cols: [text("account", "계정"),
        { b: "category", t: "cat", l: "구분", th: `<th>구분</th>`, cell: (r, base) => `<td>${sel(`${base}.category`, r.category || "general", M.CATEGORIES, { label: "구분", cls: "s-md" })}</td>` },
        text("desc", "설명", "w-xl")] });
    else if (sub === "transfer") {
      const srcs = (ctx.settingsSources || []);
      body = narrow(`<section class="sub-card">${subHead("다른 프로젝트에서 설정 가져오기", "폴더의 프로젝트 파일 · 설정 파일에서 고른 묶음(단가 · 경비 계정 · 조직 등)을 이 프로젝트에 넣습니다 — 바뀌는 것을 먼저 보여 줌")}
        <div class="sio-src"><select id="sioSource" aria-label="가져올 곳"><option value="">가져올 곳 고르기</option>${srcs.map(f => `<option value="${esc(f)}">${esc(f)}</option>`).join("")}</select>
        ${btn("가져오기", "importSettingsFrom", [], "primary", "고른 파일의 설정을 이 프로젝트에", "download")}${srcs.length ? "" : `<span class="muted fs-sm">폴더를 연결하면 projects 폴더의 파일이 보입니다</span>`}</div></section>
        <section class="sub-card mt">${subHead("설정 엑셀", "엑셀에서 고쳐 올릴 수 있는 설정 파일 — 프로젝트 파일과 같은 폴더(projects)에 <프로젝트ID>_설정.xlsx 로 저장")}
        <div class="bar-group">${btn("설정 엑셀 저장", "exportSettingsXlsx", [], "", "이 프로젝트 설정을 엑셀로 (폴더가 없으면 내려받기)", "report")}
          <label class="btn file-btn" title="설정 엑셀(또는 다른 프로젝트 파일)을 골라 이 프로젝트에 넣습니다">${icon("upload")}설정 엑셀 올리기<input type="file" accept=".xlsx" id="settingsInput"></label></div></section>`);
    }
    else if (sub === "approvers") body = narrow(`<section class="sub-card">${subHead("결재자", "보고서 양식의 {{결재1}} … {{결재5}} — 인사이동이 있을 때만 바꿈")}<div class="approvers">${APPROVER_TITLES.map((t, i) => `<label><small>${esc(t)}</small>${inp(`settings.approvers.${i}`, (st.approvers || [])[i], { ph: "이름", label: t })}</label>`).join("")}</div></section>`);
    else {
      const mv = (ctx.master && ctx.master.master_version) || {}, pv = st.master_version || {};
      const mvText = v => (v && (v.name || v.date) ? `${v.name || "이름 없음"}${v.date ? ` (${v.date})` : ""}` : "이름 없음");
      body = narrow(`<section class="sub-card">${subHead("마스터 파일 (master/master_rates.xlsx)", "직급 · 기술등급 · 제안 직무/등급 · 영역 · 근무지 · 경비 계정 · 부서 · 결재자 — 금액은 넣지 않음")}
        <p class="muted">마스터는 전사가 같이 쓰는 목록을 배포하는 기본값입니다. 새 프로젝트는 마스터의 목록으로 시작하고, 프로젝트에서 항목을 더 넣을 수 있습니다. 단가 · 금액 · 외주업체 · 시스템은 프로젝트마다 [프로젝트 설정]에서 넣습니다.</p>
        <div class="mini-kpis"><div class="mini-kpi"><span>폴더의 마스터</span><b>${esc(mvText(mv))}</b></div><div class="mini-kpi"><span>이 프로젝트가 쓴 마스터</span><b>${esc(mvText(pv))}</b></div></div>
        <div class="bar-group">${btn("마스터를 이 프로젝트에 반영", "applyMaster", [], "primary", "마스터에만 있는 항목을 이 프로젝트에 더함 (이미 있는 항목 · 금액은 그대로)", "download")}
          <label class="btn file-btn${ctx.sandbox && ctx.sandbox.active ? " disabled" : ""}" title="${ctx.sandbox && ctx.sandbox.active ? "시뮬레이션 모드 진행 중에는 마스터를 변경할 수 없습니다" : "본사에서 받은 master_rates.xlsx 로 폴더의 마스터를 바꿉니다"}">${icon("upload")}마스터 파일 올리기<input type="file" accept=".xlsx" id="masterInput"${ctx.sandbox && ctx.sandbox.active ? " disabled" : ""}></label>
          ${ctx.sandbox && ctx.sandbox.active ? `<button type="button" class="btn" disabled title="시뮬레이션 모드 진행 중에는 마스터를 저장할 수 없습니다">${icon("save")}이 목록을 마스터로 저장</button>` : btn("이 목록을 마스터로 저장", "saveDefaults", [], "", "이 프로젝트의 마스터 목록을 폴더의 마스터로 (금액 · 프로젝트 전용 제외)", "save")}${btn("마스터 내보내기", "exportMaster", [], "", "배포용 master_rates.xlsx 내려받기", "report")}</div></section>`);
    }
    return head("settings", "기준정보", group.desc, "") + groupBar + subTabs + `<div class="stack mt">${body}</div>`;
  }

  // ---------------- 투입현황 분석 (2단계 행×열 OLAP + 추천 조합 + 내 조합) ----------------

  V.views.settings = settings;
  const { info, internal, external, expense, phase, estimate, stats, dept, versions, sim } = V.views;

  const TABS = [
    { id: "info", label: "프로젝트 개요", icon: "info", view: info },
    { id: "internal", label: "내부 인력", icon: "users", view: internal, count: p => p.internal_labor.length },
    { id: "external", label: "외주 인력", icon: "partner", view: external, count: p => p.external_labor.length },
    { id: "expense", label: "경비", icon: "wallet", view: expense, count: p => p.general_expenses.length + p.custom_costs.length },
    { id: "dept", label: "부서별매출", icon: "building", view: dept, feature: "depts" },   // 사용 기능이 꺼지면 흐린 탭 (누르면 켜는 곳 안내)
    { id: "phase", label: "분할계약", icon: "split", view: phase, count: p => p.phases.length },
    { id: "estimate", label: "견적서", icon: "receipt", view: estimate, count: p => p.estimate.items.length },
    { id: "stats", label: "투입현황 분석", icon: "chart", view: stats },
    { id: "sim", label: "시뮬레이션", icon: "calc", view: sim, count: p => (p.scenarios || []).length },
    { id: "versions", label: "버전", icon: "flag", view: versions, count: p => (p.versions || []).length },
    { id: "settings", label: "기준정보", icon: "settings", view: settings }
  ];

  PC.Views = { TABS };
})(typeof window !== "undefined" ? window : globalThis);
