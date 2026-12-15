// =============================================================================
// 자료 모양 — 기본 기준정보 · 새 프로젝트 · 샘플 · 예전 자료 채우기 · 업로드 양식 읽기
//  자료 정의는 docs/DATA_MODEL.md. 필드를 바꾸면 그 문서와 normalize() 를 함께 고친다
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || require("./util.js");
  const { clone, num, isBlank, pyRound, monthRange } = PC;

  // 경비 계정 구분: 일반경비 · 기타경비 (금액을 직접 넣음) / 인비례 (인력 MM × 기준금액으로 자동)
  const CATEGORIES = [
    { v: "general", t: "일반경비" }, { v: "custom", t: "기타경비" },
    { v: "mm_internal", t: "인비례 · 내부" }, { v: "mm_external", t: "인비례 · 외주" }
  ];
  const isMmCategory = c => c === "mm_internal" || c === "mm_external";

  // 기준정보가 하나도 없을 때(새 폴더) 쓰는 값. 인비례 기준금액(원/MM)은 회사 기준으로 넣어 쓰도록 0
  function defaultSettings() {
    return {
      departments: [],           // 부서 — 2개 이상이면 부서 칸 · [부서별매출] 탭이 나타남
      dept_common_basis: "cost", // 공통경비(부서를 정하지 않은 경비)를 나누는 기준 (manual = 부서마다 금액 입력: dept_common · phases[i].dept_common)
      dept_revenue_basis: "cost", // 부서 매출을 나누는 기준: cost(직접 원가) · mm · manual(dept_revenue · phases[i].dept_revenue 입력)
      approvers: ["", "", "", "", ""],   // 보고서 결재자 (기안(PM) · 검토 · 사업팀장 · 영업팀장 · 본부장) — 인사이동이 있을 때만 바꿈
      areas: ["PMO", "분석 · 설계", "개발", "테스트", "인프라"],   // 인력의 영역 (프로젝트 설정)
      systems: [],                // 시스템 (프로젝트마다) — 인력마다 하나
      work_sites: ["본사", "고객사", "원격"],   // 근무지 (마스터) — 인력마다 고름
      site_rate_factors: {},                     // 근무지별 제안 단가 가중치(%) — 비우면 100% (프로젝트 설정)
      site_discount_rates: {},                   // 근무지별 견적 할인율(%) — 견적가에서 추가로 깎음, 비우면 0 (프로젝트 설정)
      // 고객 제안 직무 × 등급 → 제안 단가 (견적서). L5가 최고 등급
      proposal_levels: ["L5", "L4", "L3", "L2", "L1"],
      proposal_roles: [
        { role: "PMO", rates: { L5: 14000000, L4: 12500000, L3: 11000000, L2: 9500000, L1: 8000000 } },
        { role: "분석가", rates: { L5: 13500000, L4: 12000000, L3: 10500000, L2: 9000000, L1: 7500000 } },
        { role: "개발자", rates: { L5: 12000000, L4: 10500000, L3: 9000000, L2: 7500000, L1: 6200000 } },
        { role: "UI개발자", rates: { L5: 11500000, L4: 10000000, L3: 8600000, L2: 7200000, L1: 6000000 } }
      ],
      master_version: { name: "", date: "" },   // 마스터를 저장 · 배포할 때 붙이는 이름 · 날짜
      // 내부 직급 L1~L10 (L10이 최고 직급)
      internal_grades: [
        { grade: "L10", rate: 10800000 }, { grade: "L9", rate: 10100000 }, { grade: "L8", rate: 9400000 },
        { grade: "L7", rate: 8700000 }, { grade: "L6", rate: 8000000 }, { grade: "L5", rate: 7300000 },
        { grade: "L4", rate: 6600000 }, { grade: "L3", rate: 5900000 }, { grade: "L2", rate: 5200000 },
        { grade: "L1", rate: 4500000 }
      ],
      external_grades: ["특급", "고급", "중급", "초급"],
      vendor_rates: [
        { vendor: "파트너A", grade: "특급", rate: 10200000 }, { vendor: "파트너A", grade: "고급", rate: 8600000 }, { vendor: "파트너A", grade: "중급", rate: 7000000 }, { vendor: "파트너A", grade: "초급", rate: 5500000 },
        { vendor: "파트너B", grade: "특급", rate: 9600000 }, { vendor: "파트너B", grade: "고급", rate: 8100000 }, { vendor: "파트너B", grade: "중급", rate: 6600000 }, { vendor: "파트너B", grade: "초급", rate: 5200000 },
        { vendor: "파트너C", grade: "특급", rate: 9000000 }, { vendor: "파트너C", grade: "고급", rate: 7500000 }, { vendor: "파트너C", grade: "중급", rate: 6100000 }, { vendor: "파트너C", grade: "초급", rate: 4800000 }
      ],
      expense_accounts: [
        { account: "출장비", category: "general", desc: "국내/외 출장 경비" },
        { account: "회의·식대", category: "general", desc: "프로젝트 회의 및 업무추진비" },
        { account: "장비·SW임차", category: "general", desc: "개발장비 및 라이선스" },
        { account: "사전심의·인증비", category: "custom", desc: "외부 심의 및 보안인증 수수료" },
        { account: "예비비", category: "custom", desc: "리스크 대응 예비 비용" },
        { account: "복리후생비", category: "mm_internal", unit_amount: 0, desc: "인비례 대상 내부 인력 MM × 기준금액" },
        { account: "외주 관리비", category: "mm_external", unit_amount: 0, desc: "외주 인력 MM × 기준금액" }
      ]
    };
  }

  // ---------- 마스터 (전사에서 같이 쓰는 기준정보 — master/master_rates.xlsx 로 배포) ----------
  //  마스터 = 전사 공통 목록(이름)뿐 — 금액(직급 단가 · 변경 단가 · 제안 단가 · 인비례 기준금액)과 프로젝트마다 다른 것(외주업체 단가 · 시스템 · 공통경비 기준)은 넣지 않음
  //  raise_month 는 예전 마스터에 남아 있을 수 있어 지울 목록에 둠
  const PROJECT_ONLY = ["vendor_rates", "external_rates", "systems", "areas", "dept_common_basis", "dept_revenue_basis", "raise_month", "site_rate_factors", "site_discount_rates"];
  function masterOf(settings) {
    const m = clone(settings || {});
    PROJECT_ONLY.forEach(k => { delete m[k]; });
    m.internal_grades = (m.internal_grades || []).map(g => ({ grade: g.grade }));
    m.proposal_roles = (m.proposal_roles || []).map(r => ({ role: r.role }));
    m.expense_accounts = (m.expense_accounts || []).map(a => ({ account: a.account, category: a.category, desc: a.desc || "" }));
    return m;
  }
  const RATE_LISTS = [
    ["internal_grades", "grade", "직급", []],
    ["proposal_roles", "role", "제안 직무", []],
    ["expense_accounts", "account", "경비 계정", ["category", "desc"]]
  ];
  // 제안 직무에서 쓸 수 있는 제안 등급 (제안 단가표에서 [사용 안 함]으로 막은 칸은 뺌). 직무를 안 골랐으면 모든 등급
  const usableLevels = (st, role) => { const r = ((st || {}).proposal_roles || []).find(x => x && x.role === role), off = (r && Array.isArray(r.off)) ? r.off : []; return ((st || {}).proposal_levels || []).filter(l => !off.includes(l)); };
  const isLevelOff = (st, role, level) => !!level && !!role && !usableLevels(st, role).includes(level) && ((st || {}).proposal_levels || []).includes(level);
  const NAME_LISTS = [["external_grades", "기술등급"], ["proposal_levels", "제안 등급"], ["departments", "부서"], ["work_sites", "근무지"]];
  const same = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
  const show = v => (v && typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k} ${num(x).toLocaleString("ko-KR")}`).join(", ") : typeof v === "number" ? v.toLocaleString("ko-KR") : String(v === undefined || v === "" ? "-" : v));
  // 마스터 b 를 a 에 맞춰 넣었을 때 바뀌는 것 (목록은 더하고 · 같은 이름은 값을 바꿈 — a 에만 있는 것은 그대로 둠, removed: b 에 없는 것)
  function masterChanges(a, b) {
    const out = [];
    RATE_LISTS.forEach(([k, key, label, fields]) => {
      const al = a[k] || [], bl = b[k] || [];
      bl.forEach(x => {
        const y = al.find(z => z[key] === x[key]);
        if (!y) out.push(`${label} 추가: ${x[key]}`);
        else fields.forEach(f => { if (!same(y[f], x[f]) && !(f === "rates" && same(Object.assign({}, y.rates, x.rates), y.rates))) out.push(`${label} ${x[key]}: ${show(y[f])} → ${show(x[f])}`); });
      });
      al.filter(y => !bl.some(x => x[key] === y[key])).forEach(y => out.push(`(마스터에 없음) ${label}: ${y[key]}`));
    });
    NAME_LISTS.forEach(([k, label]) => {
      const al = a[k] || [], bl = b[k] || [];
      bl.filter(x => !al.includes(x)).forEach(x => out.push(`${label} 추가: ${x}`));
      al.filter(x => !bl.includes(x)).forEach(x => out.push(`(마스터에 없음) ${label}: ${x}`));
    });
    if ((b.approvers || []).some(Boolean) && !same(a.approvers, b.approvers)) out.push(`결재자: ${(a.approvers || []).filter(Boolean).join(" · ") || "-"} → ${(b.approvers || []).filter(Boolean).join(" · ")}`);
    return out;
  }
  // 프로젝트 기준정보에 마스터를 반영: 마스터에만 있는 항목을 더하고 (경비 계정은 구분 · 설명도 마스터대로), 프로젝트의 항목 · 금액 · 프로젝트 전용 정보는 그대로
  function mergeMaster(settings, master) {
    const out = clone(settings || {}), m = master || {};
    RATE_LISTS.forEach(([k, key, , fields]) => {
      const list = out[k] = Array.isArray(out[k]) ? out[k] : [];
      (m[k] || []).forEach(x => {
        const y = list.find(z => z[key] === x[key]);
        if (!y) list.push(Object.assign(k === "proposal_roles" ? { rates: {} } : {}, clone(x)));
        else fields.forEach(f => { if (x[f] !== undefined) y[f] = clone(x[f]); });
      });
    });
    NAME_LISTS.forEach(([k]) => { const list = out[k] = Array.isArray(out[k]) ? out[k] : []; (m[k] || []).forEach(x => { if (!list.includes(x)) list.push(x); }); });
    if ((m.approvers || []).some(Boolean)) out.approvers = clone(m.approvers);
    // 기준정보 이름 · 날짜는 프로젝트 것 그대로 — 금액은 그때 단가이므로 (없을 때만 마스터 것)
    const pv = out.master_version || {};
    if (!(pv.name || pv.date) && m.master_version) out.master_version = clone(m.master_version);
    return out;
  }
  // 프로젝트가 쓴 기준정보와 폴더 마스터가 다른지: 둘 다 이름 · 날짜가 있을 때만 { project, master, older(프로젝트 쪽이 더 오래됨) }
  const mvText = v => `${v.name || "이름 없음"}${v.date ? ` (${v.date})` : ""}`;
  function masterGap(settings, master) {
    const a = (settings && settings.master_version) || {}, b = (master && master.master_version) || {};
    if (!(a.name || a.date) || !(b.name || b.date) || (a.name === b.name && a.date === b.date)) return null;
    return { project: mvText(a), master: mvText(b), older: !!(a.date && b.date && a.date < b.date) };
  }

  // 인비례 계정이 없는 기준정보(예전 v4 파일 등)에 기본 인비례 계정(기준금액 0)을 넣음 — 화면에서 바로 채울 수 있게
  function ensureMmAccounts(settings) {
    const accs = settings.expense_accounts = Array.isArray(settings.expense_accounts) ? settings.expense_accounts : [];
    defaultSettings().expense_accounts.filter(a => isMmCategory(a.category)).forEach(a => {
      if (!accs.some(x => x.category === a.category)) accs.push(Object.assign({}, a));
    });
    return settings;
  }

  // ---- 사용 기능: 프로젝트마다 켠 기능만 화면에 보임 (계산은 늘 자료대로) — project.features ----
  const FEATURES = [
    { id: "fx", label: "외환 사용", desc: "인력 · 경비 항목의 통화 단추와 환율 칸" },
    { id: "sites", label: "복수 근무지", desc: "인력 · 견적의 근무지 열과 근무지별 제안 단가 가중치" },
    { id: "depts", label: "복수 부서 (매출 · 원가 분리)", desc: "인력 · 경비의 부서 열과 [부서별매출] 탭" },
    { id: "vendorRateChange", label: "외주 단가 변경", desc: "외주업체 단가의 변경 차수 · 변경 월 칸" },
    { id: "costAdj", label: "원가 보정", desc: "외주 최종원가 직접 수정과 [보정 초기화] (끄면 읽기만)" },
    { id: "advDist", label: "분배 방식 고도화", desc: "경비 분배의 회차별 금액 · 매출 % · 직접원가 % (끄면 총액 균등 · 투입월 균등 · MM 비례만)" }
  ];
  const FEATURE_IDS = FEATURES.map(f => f.id);
  const allFeatures = on => FEATURE_IDS.reduce((o, k) => { o[k] = !!on; return o; }, {});
  const ADV_DIST = ["by_phase", "pct_revenue", "pct_cost"];
  const BASIC_DIST = ["equal_total", "equal_active", "mm_prop"];
  const feat = (p, id) => !!(p && p.features && p.features[id]);
  const nonKrw = c => !!c && String(c) !== "KRW";
  const filled = v => String(v === undefined || v === null ? "" : v).trim() !== "";
  // 기능마다 쓰고 있는 자료 건수 — 0 이 아니면 그 기능을 끌 수 없고, 열 때 자동으로 켬
  function featureUse(p) {
    p = p || {};
    const st = p.settings || {};
    const rows = k => (Array.isArray(p[k]) ? p[k] : []).filter(r => r && typeof r === "object");
    const labor = rows("internal_labor").concat(rows("external_labor"));
    const exps = rows("general_expenses").concat(rows("custom_costs"));
    const estLabor = ((p.estimate && Array.isArray(p.estimate.labor)) ? p.estimate.labor : []).filter(r => r && typeof r === "object");
    const mmAccs = (Array.isArray(st.expense_accounts) ? st.expense_accounts : []).filter(a => a && isMmCategory(a.category));
    const fx = labor.concat(exps, rows("materials"), mmAccs).filter(r => nonKrw(r.currency)).length + (nonKrw(p.base_currency) ? 1 : 0);
    const siteRows = labor.concat(estLabor).filter(r => filled(r.site));
    const sf = st.site_rate_factors || {};
    const factors = Object.keys(sf).filter(k => filled(k) && !isBlank(sf[k]) && num(sf[k]) > 0 && pyRound(num(sf[k]), 2) !== 100).length;
    const sites = (new Set(siteRows.map(r => String(r.site).trim())).size >= 2 ? siteRows.length : 0) + factors;
    const deptRows = labor.concat(exps).filter(r => filled(r.dept));
    const revs = [p.dept_revenue].concat((Array.isArray(p.phases) ? p.phases : []).map(ph => ph && ph.dept_revenue))
      .flatMap(o => (o && typeof o === "object" ? Object.keys(o).filter(k => filled(k) && num(o[k]) !== 0) : []));
    const depts = new Set(deptRows.map(r => String(r.dept).trim()).concat(revs)).size >= 2 ? deptRows.length + revs.length : 0;
    const vendorRateChange = (Array.isArray(st.vendor_rates) ? st.vendor_rates : [])
      .filter(v => v && (filled(v.chg1_ym) || filled(v.chg2_ym) || num(v.chg1_rate) !== 0 || num(v.chg2_rate) !== 0)).length;
    const costAdj = rows("external_labor").filter(e => !isBlank(e.manual_final_cost)).length;
    const advDist = exps.filter(e => ADV_DIST.includes(e.dist_mode)).length;
    return { fx, sites, depts, vendorRateChange, costAdj, advDist };
  }
  // 열 때 자료를 보고 켠 기능 (normalize 가 남김) → 알림 한 줄 (없으면 "")
  const featureNote = p => {
    const on = (p && p._featuresOn) || [];
    return on.length ? `자료가 있어 사용 기능을 켰습니다: ${on.map(id => FEATURES.find(f => f.id === id).label).join(" · ")}` : "";
  };

  const emptyEstimate = () => ({ estimate_no: "", estimate_date: "", note: "", applied_to_revenue: false, apply_stage: "", labor: [], items: [], discount_rate: 0, discount2_rate: 0, round_unit: 100000, stage_rates: { pr: {}, purchase: {} } });   // PR·구매 할인율(%) · 적용 단계 · 절사 단위(원, 기본 100,000원)

  function newProject(settings, id) {
    const y = new Date().getFullYear();
    const st = ensureMmAccounts(clone(settings || defaultSettings()));
    ["vendor_rates", "systems"].forEach(k => { if (!Array.isArray(st[k])) st[k] = []; });
    return {
      project_id: id || `PRJ-${y}-NEW`, project_name: "신규 프로젝트", client_name: "", pm_name: "", sales_rep: "", description: "",
      date_mode: "month", start_date: `${y}-01`, end_date: `${y}-06`, contract_revenue: 0, target_hurdle_rate: 18.0, contract_type: "advance",
      min_internal_ratio: 0, min_internal_basis: "mm",
      settings: st,
      internal_labor: [], external_labor: [], general_expenses: [], custom_costs: [], phases: [], estimate: emptyEstimate(), versions: [], scenarios: [], change_notes: {}, dept_revenue: {}, dept_common: {},
      project_type: "", ot_cost: 0, materials: [],
      fx_enabled: false, base_currency: "KRW", fx_rates: Object.assign({}, PC.DEFAULT_FX_RATES || { KRW: 1, USD: 1400, EUR: 1520, JPY: 9.5, CNY: 195 }),
      features: allFeatures(false)   // 새 프로젝트는 모두 끔
    };
  }

  // 샘플 프로젝트: 화면 확인 · 교육용 예시 — 이 PC 의 마스터 목록(직급 · 기술등급 · 제안 직무/등급 · 영역 · 근무지 · 경비 계정 · 부서)으로 만듦
  //  마스터에는 금액이 없으므로 금액이 비어 있으면 예시 금액을 넣음 (SAMPLE_RATE):
  //   - 번호로만 다른 이름의 목록(Lvl1 … Lvl5 · 1등급 …)은 모두 같은 금액 (높고 낮음을 정하지 않음)
  //   - 그 밖의 목록은 위쪽이 높은 등급 — 내려갈수록 낮은 금액
  //  결재자는 개인정보라 가짜 이름. 목록이 비면 기본값을 씀. 표시 순서는 마스터에 등록한 순서 그대로
  const SAMPLE_RATE = {
    grade: { top: 9000000, step: 1000000, min: 3000000, flat: 6000000 },
    vendor: { top: 9500000, step: 1600000, min: 3000000, flat: 7000000 },
    level: { top: 13000000, step: 1500000, min: 4000000, flat: 10000000 }
  };
  const SAMPLE_APPROVERS = ["김기안", "이검토", "박사업", "최영업", "정본부"];
  // 번호로만 다른 이름들 (Lvl1 … Lvl5 · 1등급 … 5등급) — 높고 낮음을 정하지 않고 같은 금액
  const numbered = list => list.length > 0 && list.every(x => /\d/.test(String(x))) && new Set(list.map(x => String(x).replace(/\d+/g, "#").trim())).size === 1;
  const sampleRate = (kind, names, i) => { const r = SAMPLE_RATE[kind]; return numbered(names) ? r.flat : Math.max(r.min, r.top - i * r.step); };
  const raised = (v, f) => Math.round((v * (f || 1.035)) / 100000) * 100000;   // 예시 변경 단가 (직급 +3.5% · 외주 +2.5%, 10만 원 단위)
  const at = (list, i) => list[Math.min(i, list.length - 1)];

  function sampleProject(settings) {
    const p = newProject(settings, "PRJ-2026-01");
    const st = p.settings, D = defaultSettings();
    const names = (k, key) => { const l = (st[k] || []).map(x => (key ? x[key] : x)).filter(x => String(x || "").trim()); return l.length ? l : D[k].map(x => (key ? x[key] : x)); };
    const defRateOf = (list, key, val) => { const hit = (list || []).find(x => x[key] === val); return hit ? num(hit.rate) : 0; };

    // 1) 내부 직급 L1~L10 (L10 최고) — 3월(1차 +3.5%) · 5월(2차 +2.0%) 2회 단가 변경
    const gn = names("internal_grades", "grade");
    st.internal_grades = gn.map((g, i) => {
      const y = (st.internal_grades || []).find(x => x.grade === g) || {};
      const baseR = num(y.rate) || defRateOf(D.internal_grades, "grade", g) || sampleRate("grade", gn, i);
      const row = Object.assign({}, y, { grade: g, rate: baseR });
      if (isBlank(row.chg1_rate)) Object.assign(row, { chg1_ym: "2026-03", chg1_rate: raised(row.rate, 1.035) });
      if (isBlank(row.chg2_rate)) Object.assign(row, { chg2_ym: "2026-05", chg2_rate: raised(row.chg1_rate, 1.02) });
      return row;
    });
    const gAt = i => at(st.internal_grades, i);

    // 2) 외주 기술등급(특급~초급) · 협력사 3곳 — 5월(1차 +2.5%) 1회 단가 변경
    const xn = names("external_grades");
    st.external_grades = xn;
    const vendors = [...new Set((st.vendor_rates || []).map(v => v.vendor).filter(Boolean))].slice(0, 3);
    while (vendors.length < 3) vendors.push(`파트너${"ABC"[vendors.length]}`);
    const vr = [];
    vendors.forEach((v, k) => xn.forEach((g, i) => {
      const y = (st.vendor_rates || []).find(x => x.vendor === v && x.grade === g);
      const dHit = D.vendor_rates.find(x => x.vendor === v && x.grade === g);
      const baseR = (y && num(y.rate)) || (dHit && num(dHit.rate)) || Math.max(4500000, 10200000 - i * 1500000 - k * 500000);
      const row = y ? Object.assign({}, y, { rate: baseR }) : { vendor: v, grade: g, rate: baseR };
      if (isBlank(row.chg1_rate)) Object.assign(row, { chg1_ym: "2026-05", chg1_rate: raised(row.rate, 1.025) });
      vr.push(row);
    }));
    st.vendor_rates = vr;

    // 3) 고객 제안 직무(PMO · 분석가 · 개발자 · UI개발자) × 등급(L5~L1, L5 최고)
    const ln = names("proposal_levels"), rn = names("proposal_roles", "role");
    st.proposal_levels = ln;
    st.proposal_roles = rn.map((r, ri) => {
      const y = (st.proposal_roles || []).find(x => x.role === r) || {};
      const dRole = D.proposal_roles.find(x => x.role === r) || D.proposal_roles[ri % D.proposal_roles.length];
      const rates = Object.assign({}, y.rates);
      ln.forEach((l, i) => { if (!num(rates[l])) rates[l] = (dRole && dRole.rates && num(dRole.rates[l])) || Math.max(6000000, 14000000 - i * 1500000); });
      return Object.assign({}, y, { role: r, rates });
    });

    const area = names("areas"), site = names("work_sites");
    st.areas = area; st.work_sites = site;
    st.expense_accounts.forEach(a => {
      if (a.category === "mm_internal" && !num(a.unit_amount)) a.unit_amount = 300000;
      if (a.category === "mm_external" && !num(a.unit_amount)) a.unit_amount = 100000;
    });
    const accsOf = c => st.expense_accounts.filter(a => a.category === c).map(a => a.account);
    const genAccs = accsOf("general"), cusAccs = accsOf("custom");
    st.systems = ["PMO", "원가관리", "공정관리", "포털·UI"];
    st.approvers = SAMPLE_APPROVERS.slice();
    // 샘플은 부서 둘 — 부서 칸(내부 · 외주 인력 · 경비) · 부서별 매출 · [부서별매출] 탭을 바로 볼 수 있게
    if ((st.departments || []).filter(x => String(x || "").trim()).length < 2) st.departments = ["사업1팀", "사업2팀"];
    const depts = (st.departments || []).filter(x => String(x || "").trim());
    const dept = i => (depts.length > 1 ? depts[i % depts.length] : "");

    const mmSpan = (mStart, mEnd, val) => {
      const o = {};
      for (let m = mStart; m <= mEnd; m++) o[`2026-${String(m).padStart(2, "0")}`] = val === undefined ? 1 : val;
      return o;
    };

    const gPM = gAt(0), gBA = gAt(2), gArch = gAt(3), gUI = gAt(4); // L10, L8, L7, L6
    Object.assign(p, {
      project_name: "차세대 ERP·공정 통합 시스템 구축", client_name: "대한정밀(주)", pm_name: "김철수 PM", sales_rep: "박영희 매니저", project_type: "SI",
      description: "1) 1년(12개월) 통합 SI 구축 원가 산정 및 수익성 검토 (내부 4명 · 외주 8명)\n2) 내부 L1~L10 (3월·5월 단가변경), 외주 특급~초급 (5월 단가변경), AI 툴 라이선스(재료비) 반영\n※ 초기 이익률은 허들(18%) 소폭 미달로 구성되어 시뮬레이션 목표 역산 시연에 바로 활용할 수 있습니다",
      start_date: "2026-01", end_date: "2026-12", contract_revenue: 1330000000, target_hurdle_rate: 18.0,
      internal_labor: [
        { name: "김철수", role: "PM", area: at(area, 0), system: "PMO", dept: dept(0), prop_role: at(rn, 0), prop_level: at(ln, 0), site: at(site, 1), tech_grade: at(xn, 0), grade: gPM.grade, base_rate: gPM.rate, overhead_eligible: true, target_mm: 12, mm: mmSpan(1, 12, 1) },
        { name: "이민지", role: "업무분석 리드", area: at(area, 1), system: "원가관리", dept: dept(0), prop_role: at(rn, 1), prop_level: at(ln, 1), site: at(site, 1), tech_grade: at(xn, 0), grade: gBA.grade, base_rate: gBA.rate, overhead_eligible: true, target_mm: 10, mm: mmSpan(1, 10, 1) },
        { name: "박준호", role: "공정 아키텍트", area: at(area, 2), system: "공정관리", dept: dept(1), prop_role: at(rn, 2), prop_level: at(ln, 1), site: at(site, 0), tech_grade: at(xn, 1), grade: gArch.grade, base_rate: gArch.rate, overhead_eligible: true, target_mm: 11, mm: mmSpan(1, 11, 1) },
        { name: "정수진", role: "UI/UX 리드", area: at(area, 2), system: "포털·UI", dept: dept(1), prop_role: at(rn, 3), prop_level: at(ln, 2), site: at(site, 0), tech_grade: at(xn, 1), grade: gUI.grade, base_rate: gUI.rate, overhead_eligible: true, target_mm: 9, mm: mmSpan(2, 10, 1) }
      ],
      external_labor: [
        { name: "외주PMO1", role: "PMO 지원", area: at(area, 0), system: "PMO", dept: dept(0), prop_role: at(rn, 0), prop_level: at(ln, 2), site: at(site, 1), vendor: vendors[0], grade: at(xn, 1), custom_rate: "", target_mm: 10, mm: mmSpan(1, 10, 1) },
        { name: "외주분석1", role: "원가 업무분석", area: at(area, 1), system: "원가관리", dept: dept(0), prop_role: at(rn, 1), prop_level: at(ln, 1), site: at(site, 1), vendor: vendors[0], grade: at(xn, 0), custom_rate: "", target_mm: 8, mm: mmSpan(1, 8, 1) },
        { name: "외주개발1", role: "원가 백엔드", area: at(area, 2), system: "원가관리", dept: dept(0), prop_role: at(rn, 2), prop_level: at(ln, 2), site: at(site, 1), vendor: vendors[0], grade: at(xn, 1), custom_rate: "", target_mm: 10, mm: mmSpan(3, 12, 1) },
        { name: "외주개발2", role: "원가 인터페이스", area: at(area, 2), system: "원가관리", dept: dept(0), prop_role: at(rn, 2), prop_level: at(ln, 3), site: at(site, 0), vendor: vendors[1], grade: at(xn, 2), custom_rate: "", target_mm: 8, mm: mmSpan(4, 11, 1) },
        { name: "외주개발3", role: "공정 백엔드", area: at(area, 2), system: "공정관리", dept: dept(1), prop_role: at(rn, 2), prop_level: at(ln, 2), site: at(site, 1), vendor: vendors[0], grade: at(xn, 1), custom_rate: "", target_mm: 11, mm: mmSpan(2, 12, 1) },
        { name: "외주개발4", role: "공정 배치·연동", area: at(area, 2), system: "공정관리", dept: dept(1), prop_role: at(rn, 2), prop_level: at(ln, 3), site: at(site, 0), vendor: vendors[1], grade: at(xn, 2), custom_rate: "", target_mm: 9, mm: mmSpan(3, 11, 1) },
        { name: "외주UI1", role: "프론트엔드 개발", area: at(area, 2), system: "포털·UI", dept: dept(1), prop_role: at(rn, 3), prop_level: at(ln, 2), site: at(site, 0), vendor: vendors[1], grade: at(xn, 1), custom_rate: "", target_mm: 10, mm: mmSpan(3, 12, 1) },
        { name: "외주QA1", role: "통합 테스트", area: at(area, 3), system: "포털·UI", dept: dept(1), prop_role: at(rn, 3), prop_level: at(ln, 3), site: at(site, 1), vendor: vendors[1], grade: at(xn, 3), custom_rate: "", target_mm: 7, mm: mmSpan(6, 12, 1) }
      ],
      general_expenses: [
        { name: genAccs[0] || "출장비", dist_mode: "equal_total", total_input: 18000000, unit_input: 0, monthly: {}, memo: "고객사·지방 사업장 방문" },
        { name: genAccs[1] || "회의·식대", dist_mode: "fill_all", total_input: 0, unit_input: 1200000, monthly: {}, memo: "주간보고·야근식대·워크숍" },
        { name: genAccs[2] || "장비·SW임차", dist_mode: "fill_all", total_input: 0, unit_input: 1500000, monthly: {}, memo: "개발 노트북·테스트 서버 임차" }
      ],
      custom_costs: [
        { name: cusAccs[0] || "사전심의·인증비", dist_mode: "equal_total", total_input: 12000000, unit_input: 0, monthly: {}, memo: "보안 취약점 점검·품질감리" },
        { name: cusAccs[1] || "예비비", dist_mode: "equal_total", total_input: 15000000, unit_input: 0, monthly: {}, memo: "리스크 대응 예비 비용" }
      ],
      materials: [
        { category: "SW 라이선스", content: "AI 코딩·분석 툴 라이선스 (12명 × 12개월)", amount: 24000000 }
      ],
      phases: [
        { title: "1차 분석·설계", start_ym: "2026-01", end_ym: "2026-04", revenue: 400000000, override_cost: "" },
        { title: "2차 본 구축", start_ym: "2026-05", end_ym: "2026-09", revenue: 600000000, override_cost: "" },
        { title: "3차 테스트·안정화", start_ym: "2026-10", end_ym: "2026-12", revenue: 330000000, override_cost: "" }
      ],
      estimate: {
        estimate_no: "EST-2026-0101", estimate_date: "2026-01-05", note: "공급가액 기준 (계약 매출 일치)", applied_to_revenue: true, discount_rate: 0, round_unit: 100000,
        labor: [
          { role: at(rn, 0), level: at(ln, 0), mm: 12, unit_price: "", memo: "PMO 총괄" },
          { role: at(rn, 0), level: at(ln, 2), mm: 10, unit_price: "", memo: "PMO 지원" },
          { role: at(rn, 1), level: at(ln, 1), mm: 18, unit_price: "", memo: "원가·공정 업무분석" },
          { role: at(rn, 2), level: at(ln, 1), mm: 11, unit_price: "", memo: "아키텍처·공통설계" },
          { role: at(rn, 2), level: at(ln, 2), mm: 38, unit_price: "", memo: "원가·공정 핵심개발" },
          { role: at(rn, 3), level: at(ln, 2), mm: 26, unit_price: "", memo: "포털 UI·테스트" }
        ],
        items: [
          { item_name: "AI 코딩·분석 툴 라이선스", spec: "12 User / 1년", qty: 1, unit_price: 28000000, memo: "생산성 향상 도구" },
          { item_name: "클라우드·테스트 인프라 구축 및 데이터 이관", spec: "1식", qty: 1, unit_price: 98900000, memo: "개발·검증 환경 및 이관 패키지" },
          { item_name: "보안 취약점 점검·품질감리 지원", spec: "1식", qty: 1, unit_price: 28000000, memo: "사전심의·보안성 검토 대응" }
        ]
      }
    });
    // 부서가 2개 이상이면 부서별 매출도 (첫 두 부서)
    if (depts.length > 1) {
      p.settings.dept_revenue_basis = "manual";
      p.dept_revenue = { [depts[0]]: 700000000, [depts[1]]: 630000000 };
      p.phases[0].dept_revenue = { [depts[0]]: 210000000, [depts[1]]: 190000000 };
      p.phases[1].dept_revenue = { [depts[0]]: 310000000, [depts[1]]: 290000000 };
      p.phases[2].dept_revenue = { [depts[0]]: 180000000, [depts[1]]: 150000000 };
    }
    p.features = allFeatures(true);   // 샘플은 모든 기능을 켬
    p.fx_enabled = true;
    return p;
  }

  // 변경월 일괄 등록의 입력(MM 또는 YYYY-MM) → YYYY-MM
  //  MM 만 넣으면 기간(months) 안에서 그 달이 처음 오는 때 (2차는 1차 뒤). 기간 안에 없으면 기간 시작 · 1차 뒤로 처음 오는 그 달
  //  → { ym1, ym2, error } — 빈 칸은 "" (그 차수는 그대로 둠)
  function changeMonths(months, v1, v2) {
    const read = (v, after) => {
      const t = String(v || "").trim();
      if (!t) return "";
      const full = /^(\d{4})[-.\/](\d{1,2})$/.exec(t), mmOnly = /^(\d{1,2})$/.exec(t);
      const mm = full ? full[2].padStart(2, "0") : mmOnly ? mmOnly[1].padStart(2, "0") : "";
      if (!/^(0[1-9]|1[0-2])$/.test(mm)) return null;
      if (full) return `${full[1]}-${mm}`;
      const hit = months.find(m => m.slice(5) === mm && (!after || m > after));
      if (hit) return hit;
      const from = after || months[0] || `${new Date().getFullYear()}-01`;
      const y = Number(from.slice(0, 4));
      return `${(after ? mm > from.slice(5) : mm >= from.slice(5)) ? y : y + 1}-${mm}`;
    };
    const ym1 = read(v1, ""), ym2 = read(v2, ym1 || "");
    if (ym1 === null || ym2 === null) return { ym1: "", ym2: "", error: "변경월은 03 처럼 달(MM)이나 2026-03 처럼 넣으세요." };
    if (ym2 && ym1 && ym2 <= ym1) return { ym1, ym2, error: `2차 변경월(${ym2})이 1차(${ym1})보다 뒤여야 합니다.` };
    return { ym1, ym2, error: "" };
  }

  // 예전 단가 인상(v1.0.12 까지) → 단가변경 1차
  //  내부: 연봉 인상월(raise_month, MM — 모든 직급 같음) + 직급 인상단가(raise_rate) → 직급마다 chg1_ym(그 MM 이 처음 오는 YYYY-MM) · chg1_rate
  //  외주: raise_ym · raise_rate → chg1_ym · chg1_rate
  function migrateRateSteps(st, months) {
    const mm = String(st.raise_month || "").replace(/\D/g, "").padStart(2, "0").slice(-2);
    let ym = "";
    if (/^(0[1-9]|1[0-2])$/.test(mm) && months.length) {
      ym = months.find(m => m.slice(5) === mm) || "";
      if (!ym) { const y = Number(months[0].slice(0, 4)); ym = `${mm >= months[0].slice(5) ? y : y + 1}-${mm}`; }
    }
    const move = (r, y, v) => { if (!isBlank(v) && y && isBlank(r.chg1_rate) && !r.chg1_ym) Object.assign(r, { chg1_ym: y, chg1_rate: num(v) }); };
    (st.internal_grades || []).forEach(g => { if (!g || !("raise_rate" in g)) return; move(g, ym, g.raise_rate); delete g.raise_rate; });
    (st.vendor_rates || []).forEach(v => { if (!v || !("raise_rate" in v || "raise_ym" in v)) return; move(v, PC.normalizeYm(v.raise_ym, ""), v.raise_rate); delete v.raise_rate; delete v.raise_ym; });
    delete st.raise_month;
  }

  // 파일에서 읽은 프로젝트의 빠진 부분을 채움 (원본 v4 파일 · 손으로 고친 파일)
  function normalize(p, master) {
    const base = newProject(master);
    const out = Object.assign(base, p || {});
    const revBasisIn = out.settings ? out.settings.dept_revenue_basis : undefined;
    if (!out.settings || !Object.keys(out.settings).length) out.settings = clone(master || defaultSettings());
    out.settings = Object.assign(defaultSettings(), out.settings);
    ensureMmAccounts(out.settings);
    if (!Array.isArray(out.settings.areas)) out.settings.areas = defaultSettings().areas;
    ["internal_labor", "external_labor", "general_expenses", "custom_costs", "phases"].forEach(k => { if (!Array.isArray(out[k])) out[k] = []; });
    out.contract_type = out.contract_type === "contract" ? "contract" : "advance";   // 분할계약 구분 (프로젝트 하나): 선투자(기본) · 고객 분할계약
    // 단가변경은 기준정보(내부 직급 · 외주업체 단가의 1차 · 2차 변경월 · 단가)뿐
    //  예전 사람별 승진(promotions, v4) · 인상(rate_changes, v0.9.1)은 더 쓰지 않음 — 열 때 알리고(legacyNote) 지움
    const list = v => (Array.isArray(v) ? v : []).filter(r => r && (!isBlank(r.rate) || r.grade));
    out.internal_labor.forEach(m => { delete m.promotions; delete m.rate_changes; });
    ["internal_labor", "external_labor", "general_expenses", "custom_costs"].forEach(k => {
      out[k].forEach(r => { if (r && typeof r === "object") { delete r._sim_virtual; delete r._sim_src; delete r._sim_vkey; delete r._sim_merged_mm; } });
    });
    delete out.settings.default_promotion_month;
    // 총 MM: 달별 계획의 합 (예전 파일에는 따로 넣은 값이 있을 수 있음)
    const months = monthRange(String(out.start_date || "2026-01"), String(out.end_date || "2026-06"));
    out.internal_labor.concat(out.external_labor).forEach(r => { r.target_mm = pyRound(months.reduce((a, m) => a + num((r.mm || {})[m]), 0), 2); });
    migrateRateSteps(out.settings, months);
    out.external_labor.forEach(e => {   // v0.9.1 의 사람별 협상 단가 → 그 업체 · 등급 단가의 1차 변경(비어 있을 때)
      const r0 = list(e.rate_changes)[0], vr = (out.settings.vendor_rates || []).find(v => v.vendor === e.vendor && v.grade === e.grade);
      if (r0 && vr && isBlank(vr.chg1_rate) && !vr.chg1_ym) Object.assign(vr, { chg1_ym: r0.effective_ym || "", chg1_rate: num(r0.rate) });
      delete e.rate_changes;
    });
    if (!Array.isArray(out.versions)) out.versions = [];
    if (!Array.isArray(out.scenarios)) out.scenarios = [];
    ["systems", "proposal_levels", "proposal_roles"].forEach(k => { if (!Array.isArray(out.settings[k])) out.settings[k] = k === "systems" ? [] : clone(defaultSettings()[k]); });
    out.settings.proposal_roles.forEach(r => { if (!r.rates || typeof r.rates !== "object") r.rates = {}; });
    if (!out.settings.master_version) out.settings.master_version = { name: "", date: "" };
    out.internal_labor.concat(out.external_labor).forEach(r => { ["system", "prop_role", "prop_level", "site"].forEach(f => { if (r[f] === undefined) r[f] = ""; }); });
    out.internal_labor.forEach(r => { if (r.tech_grade === undefined) r.tech_grade = ""; });
    // 대체 대상(A 버전 인력ID, "none" = 대체 아님) · 변경 사유(인력ID → 한 줄) — 버전 비교 [인력 변경]
    out.internal_labor.concat(out.external_labor).forEach(r => { if (r.replaces !== undefined) r.replaces = String(r.replaces === null ? "" : r.replaces).trim(); });
    const notes = out.change_notes && typeof out.change_notes === "object" && !Array.isArray(out.change_notes) ? out.change_notes : {};
    out.change_notes = Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, String(v === null || v === undefined ? "" : v)]).filter(([k, v]) => k && v.trim()));   // 내부 인력의 기술등급 (외주와 같은 목록)
    if (!Array.isArray(out.settings.work_sites)) out.settings.work_sites = clone(defaultSettings().work_sites);
    if (!out.settings.site_rate_factors || typeof out.settings.site_rate_factors !== "object") out.settings.site_rate_factors = {};
    if (!out.settings.site_discount_rates || typeof out.settings.site_discount_rates !== "object") out.settings.site_discount_rates = {};
    out.settings.proposal_roles.forEach(r => { r.off = Array.isArray(r.off) ? r.off.filter(l => out.settings.proposal_levels.includes(l)) : []; });
    out.min_internal_ratio = Math.min(100, Math.max(0, num(out.min_internal_ratio)));
    out.min_internal_basis = out.min_internal_basis === "cost" ? "cost" : "mm";
    if (!Array.isArray(out.materials)) out.materials = [];   // 재료비 [{category, content, dist_mode, amount, monthly}]
    out.materials = out.materials.map(x => Object.assign({ category: "", content: "", dist_mode: "equal_total", amount: 0, monthly: {} }, x || {}, {
      dist_mode: (x && x.dist_mode) || "equal_total",
      monthly: (x && x.monthly && typeof x.monthly === "object") ? x.monthly : {}
    }));
    out.ot_cost = num(out.ot_cost);                           // OT비용 (프로젝트 전체, 내부 인건비)
    if (!Array.isArray(out.estimate.labor)) out.estimate.labor = [];   // 견적 인건비 (제안 직무 · 등급 · 견적 MM)
    // 결재자는 기준정보(settings.approvers). v0.9.7 에서 프로젝트에 넣었던 이름은 기준정보가 비어 있으면 옮김
    const ap = i => String(((Array.isArray(out.settings.approvers) ? out.settings.approvers : [])[i]) || "");
    const old = Array.isArray(out.approvers) ? out.approvers : [];
    out.settings.approvers = [0, 1, 2, 3, 4].map(i => ap(i) || String(old[i] || ""));
    delete out.approvers;
    if (typeof out.project_type !== "string") out.project_type = "";
    if (!Array.isArray(out.settings.departments)) out.settings.departments = [];
    if (!out.settings.dept_common_basis) out.settings.dept_common_basis = "cost";
    if (!out.dept_revenue || typeof out.dept_revenue !== "object") out.dept_revenue = {};
    if (!out.dept_common || typeof out.dept_common !== "object") out.dept_common = {};
    out.phases.forEach(ph => { if (!ph.dept_revenue || typeof ph.dept_revenue !== "object") ph.dept_revenue = {}; if (!ph.dept_common || typeof ph.dept_common !== "object") ph.dept_common = {}; });   // 회차 × 부서 매출 · 공통경비(직접 입력)
    // 매출 기준이 없던 예전 파일: 부서 매출을 넣어 두었으면 직접 입력, 아니면 직접 원가 비율
    if (!["cost", "mm", "manual"].includes(revBasisIn)) out.settings.dept_revenue_basis = [out.dept_revenue].concat(out.phases.map(ph => ph.dept_revenue)).some(m => Object.values(m || {}).some(v => Number(v) > 0)) ? "manual" : "cost";
    out.estimate = Object.assign(emptyEstimate(), out.estimate || {});
    if (!["", "initial", "pr", "purchase"].includes(out.estimate.apply_stage)) out.estimate.apply_stage = "";
    out.external_labor.forEach(e => { e.custom_rate_fixed = !!e.custom_rate_fixed; e.monthly_rates = (e.monthly_rates && typeof e.monthly_rates === "object") ? e.monthly_rates : {}; });
    out.internal_labor.forEach(r => { if (r.rate_snapshot) r.rate_snapshot = normalizeSnap(r.rate_snapshot); });
    out.external_labor.forEach(e => {
      if (e.rate_snapshot) e.rate_snapshot = normalizeSnap(e.rate_snapshot);
      if (e.manual_final_cost === undefined) e.manual_final_cost = "";
      e.rate_overridden = !!e.rate_overridden;
      if (e.override_memo === undefined) e.override_memo = "";
    });
    if (!Array.isArray(out.estimate.items)) out.estimate.items = [];
    // 단계별 할인율 (묶음 열쇠: 근무지 이름 · "-"(근무지 없음) · "_items"(할인 항목)) — 시뮬레이션용 override_rates 는 저장하지 않음
    if (!out.estimate.stage_rates || typeof out.estimate.stage_rates !== "object") out.estimate.stage_rates = {};
    ["pr", "purchase"].forEach(k => { if (!out.estimate.stage_rates[k] || typeof out.estimate.stage_rates[k] !== "object") out.estimate.stage_rates[k] = {}; });
    delete out.estimate.override_rates;
    out.estimate.labor.forEach(l => { if (l && l.site === undefined) l.site = ""; });
    out.estimate.items.forEach(it => { if (it && it.no_discount === undefined) it.no_discount = false; });
    delete out.mm_overhead_overrides; delete out.mm_overhead_fixed;   // 인비례는 늘 MM × 기준금액 (예전 수기 · 계획값은 열 때 알리고 지움 — legacyNote)
    ["general_expenses", "custom_costs"].forEach(k => (out[k] || []).forEach(e => {   // 회차별 금액은 회차 순서의 배열
      if (e && e.dist_mode === "by_phase" && !Array.isArray(e.phase_amounts)) e.phase_amounts = [];
    }));
    out.fx_enabled = !!out.fx_enabled;
    out.base_currency = out.base_currency || "KRW";
    out.fx_rates = Object.assign({ KRW: 1, USD: 1400, EUR: 1520, JPY: 9.5, CNY: 195 }, out.fx_rates || {});
    // 사용 기능: 파일에 없으면(v1.6 이전) 외환은 예전 fx_enabled 를 따름. 자료가 있는 기능은 켜기만 함 (끄지 않음)
    const src = p && p.features && typeof p.features === "object" ? p.features : null;
    const f = allFeatures(false);
    if (src) FEATURE_IDS.forEach(k => { f[k] = !!src[k]; }); else f.fx = out.fx_enabled;
    const use = featureUse(out), turned = FEATURE_IDS.filter(k => !f[k] && use[k] > 0);
    turned.forEach(k => { f[k] = true; });
    out.features = f;
    out.fx_enabled = f.fx;   // 계산이 읽는 외환 스위치는 사용 기능과 같이 움직임
    Object.defineProperty(out, "_featuresOn", { value: turned, enumerable: false, configurable: true, writable: true });
    ensureStaffIds(out);
    return out;
  }

  // 인력ID(staff_id): 인력 줄마다 한 번 정하면 바뀌지 않는 번호 (내부 I-001 · 외주 E-001) — 프로젝트 안의 한 줄
  //  없거나 앞 줄과 겹치면(복제 · 붙여넣기) 그 목록의 가장 큰 번호 다음. 줄을 지워도 다른 줄의 번호는 그대로
  // 사번/ID(emp_id): 프로젝트 · 연도가 바뀌어도 같은 사람을 잇는 키 (문자열 — 0 으로 시작하는 사번 그대로)
  //  비어 있으면 임시 ID '<프로젝트ID>-I01'(내부) · '-E01'(외주): 다른 프로젝트와 겹치지 않고, 같은 이름(외주는 + 업체)은 같은 값
  //  프로젝트 ID 를 바꾸면 임시 ID 의 앞부분도 따라 바뀜(renameTempEmp — 화면에서 ID 를 고칠 때). 사람이 넣은 사번은 건드리지 않음
  const STAFF_ID = { internal_labor: "I", external_labor: "E" };
  const PLACEHOLDER = /^(|신규인력|외주인력|tbd.*|미정.*)$/i;   // 이름이 정해지지 않은 줄은 서로 묶지 않음
  const TEMP_EMP = /^(.+)-([IE])(\d{2,})$/;
  const pidOf = p => String((p && p.project_id) || "").trim() || "PRJ";
  const isTempEmp = (p, v) => { const m = TEMP_EMP.exec(String(v || "").trim()); return !!m && m[1] === pidOf(p); };
  const isPlaceholderName = name => PLACEHOLDER.test(String(name || "").trim());   // 이름이 정해지지 않은 줄 (비어 있음 · 신규인력 · TBD · 미정)
  function renameTempEmp(p, oldPid) {
    const from = `${String(oldPid || "").trim() || "PRJ"}-`, to = `${pidOf(p)}-`;
    if (from === to) return;
    Object.entries(STAFF_ID).forEach(([k, pre]) => (p[k] || []).forEach(r => {
      const v = String((r && r.emp_id) || "");
      if (v.startsWith(from) && new RegExp(`^${pre}\\d{2,}$`).test(v.slice(from.length))) r.emp_id = to + v.slice(from.length);
    }));
  }
  // 같은 사번/ID 인데 이름이 다른 줄 (입력 실수 가능) — [[사번, 이름들]], 임시 ID 는 제외
  function empNameConflicts(p) {
    const by = new Map();
    (p.internal_labor || []).concat(p.external_labor || []).forEach(r => {
      const id = String(r.emp_id || "").trim(), name = String(r.name || "").trim();
      if (!id || isTempEmp(p, id) || !name) return;
      if (!by.has(id)) by.set(id, new Set());
      by.get(id).add(name);
    });
    return [...by].filter(([, n]) => n.size > 1).map(([id, n]) => [id, [...n]]);
  }
  // 이 달부터 나누기 (승진 · 직급 변경): from 달부터의 MM 을 새 줄로 — 사번/ID 는 같고 인력ID 는 새로
  function splitRow(p, list, i, from, patch) {
    const row = p[list][i], copy = clone(row);
    delete copy.staff_id;
    const before = {}, after = {};
    Object.entries(row.mm || {}).forEach(([m, v]) => { (m >= from ? after : before)[m] = v; });
    row.mm = before; copy.mm = after;
    const tot = o => PC.pyRound(Object.values(o.mm).reduce((a, v) => a + num(v), 0), 2);
    row.target_mm = tot(row); copy.target_mm = tot(copy);
    Object.assign(copy, patch || {});
    p[list].splice(i + 1, 0, copy);
    ensureStaffIds(p);
    return copy;
  }
  function ensureStaffIds(p) {
    let changed = false;
    const pid = pidOf(p);
    Object.entries(STAFF_ID).forEach(([k, pre]) => {
      const list = (Array.isArray(p[k]) ? p[k] : []).filter(r => r && typeof r === "object"), rx = new RegExp(`^${pre}-(\\d+)$`), seen = new Set();
      let max = list.reduce((a, r) => { const m = rx.exec(String(r.staff_id || "")); return m ? Math.max(a, +m[1]) : a; }, 0);
      list.forEach(r => {
        if (!rx.test(String(r.staff_id || "")) || seen.has(r.staff_id)) { r.staff_id = `${pre}-${String(++max).padStart(3, "0")}`; changed = true; }
        seen.add(r.staff_id);
      });
      // 사번/ID
      const tempNo = r => { const m = TEMP_EMP.exec(String(r.emp_id || "")); return m && m[2] === pre && m[1] === pid ? +m[3] : 0; };
      list.forEach(r => {
        if (r.emp_id === undefined || r.emp_id === null) { r.emp_id = ""; changed = true; }
        else if (typeof r.emp_id !== "string") { r.emp_id = String(r.emp_id); changed = true; }
        if (r.emp_id !== r.emp_id.trim()) { r.emp_id = r.emp_id.trim(); changed = true; }   // 붙여넣기로 섞인 앞뒤 공백
      });
      let emax = list.reduce((a, r) => Math.max(a, tempNo(r)), 0);
      const who = r => `${String(r.name || "").trim()}|${pre === "E" ? String(r.vendor || "").trim() : ""}`;
      list.forEach(r => {
        if (String(r.emp_id).trim()) return;
        const name = String(r.name || "").trim(), mate = PLACEHOLDER.test(name) ? null : list.find(x => x !== r && who(x) === who(r) && isTempEmp(p, x.emp_id));
        r.emp_id = mate ? mate.emp_id : `${pid}-${pre}${String(++emax).padStart(2, "0")}`;
        changed = true;
      });
    });
    return changed;
  }

  // 부서 칸 · [부서별매출] 탭: 사용 기능 '복수 부서'를 켰을 때만
  const multiDept = p => feat(p, "depts");

  // 버전(기준선): 저장할 때 이름 · 메모를 붙여 그때의 자료를 통째로 남김 (초기 계획 · 실계약 · 수정계약 …) — project.versions[]
  const VERSION_NAMES = ["초기 계획", "실계약", "수정계약", "2차 수정계약", "3차 수정계약"];
  const SCENARIO_NAMES = ["외주인력 감축안", "외주 단가 협상안", "내부 공수 조정안", "견적 할인 검토안"];
  function snapshot(p) { const d = clone(p); delete d.versions; delete d.scenarios; return d; }
  function nextVersionName(p) {
    const used = new Set((p.versions || []).map(v => v.name));
    return VERSION_NAMES.find(n => !used.has(n)) || `${(p.versions || []).length + 1}차 수정계약`;
  }
  function nextScenarioName(p) {
    const used = new Set((p.scenarios || []).map(s => s.name));
    return SCENARIO_NAMES.find(n => !used.has(n)) || `시뮬레이션 안 ${(p.scenarios || []).length + 1}`;
  }
  // 버전 자료를 지금 프로젝트로: 자료는 그 버전, 버전 · 시나리오 목록 · 파일 이름(ID)은 지금 것
  function restoreVersion(p, v, master) {
    const out = normalize(clone(v.data), master);
    out.versions = p.versions;
    out.scenarios = p.scenarios || [];
    out.project_id = p.project_id;
    return out;
  }
  function restoreScenario(p, sc, master) {
    const out = normalize(clone(sc.data), master);
    out.versions = p.versions || [];
    out.scenarios = p.scenarios || [];
    out.project_id = p.project_id;
    return out;
  }

  // 파일의 원래 자료(normalize 전)에 더 쓰지 않는 계산이 있었는지 — 열 때 한 번 알림
  //  ① 예전(v4) 비율 방식 인비례 경비 (이제는 계정별 MM × 기준금액) ② 사람별 승진 · 인상 단가 (이제는 기준정보의 직급 단가변경만)
  //  calc: 지금 규칙으로 계산한 결과 — 예전 인비례 수기 · 계획값과 금액이 다른 계정을 알림
  function legacyNote(raw, calc) {
    const st = (raw && raw.settings) || {}, notes = [];
    const ov = (raw && raw.mm_overhead_overrides) || {}, fx = (raw && raw.mm_overhead_fixed) || {};
    const gaps = ((calc && calc.details && calc.details.mm_overheads) || []).map(o => {
      const key = `${o.category}:${o.account}`, now = o.orig_monthly || o.calc_monthly || {};
      const old = Object.keys(now).reduce((t, m) => t + num(!isBlank((ov[key] || {})[m]) ? ov[key][m] : !isBlank((fx[key] || {})[m]) ? fx[key][m] : now[m]), 0);
      const cur = Object.values(now).reduce((t, v) => t + num(v), 0);
      return Math.abs(old - cur) >= 1 ? `${o.account} ${Math.round(old).toLocaleString("ko-KR")} → ${Math.round(cur).toLocaleString("ko-KR")}` : "";
    }).filter(Boolean);
    if (gaps.length) notes.push(`인비례 경비는 이제 늘 '인비례 인력의 MM × 기준금액'으로 계산합니다 (금액 수기 · 고정값은 더 쓰지 않음). 금액이 바뀐 계정: ${gaps.join(", ")}. 조정이 필요하면 인력의 인비례 체크 · MM 또는 기준금액을 고치세요. 저장하면 파일에서도 빠집니다.`);
    const ratios = [["내부", st.internal_overhead_ratio], ["외주", st.external_overhead_ratio]].filter(([, r]) => num(r) > 0);
    const hasUnit = (st.expense_accounts || []).some(a => isMmCategory(a.category) && num(a.unit_amount) > 0);
    if (ratios.length && !hasUnit) notes.push(`인비례 경비: 예전 방식(인건비의 ${ratios.map(([k, r]) => `${k} ${(num(r) * 100).toFixed(1)}%`).join(" · ")})은 더 쓰지 않습니다. [기준정보 > 경비 계정]의 인비례 계정에 기준금액(원/MM)을 넣으세요.`);
    const promos = ((raw && raw.internal_labor) || []).flatMap(m => (m.promotions || []).concat(m.rate_changes || []).filter(r => r && (!isBlank(r.rate) || r.grade)).map(r => `${m.name || "?"} ${r.effective_ym || ""} ${isBlank(r.rate) ? r.grade : `${num(r.rate).toLocaleString("ko-KR")}원`}`));
    if (promos.length) notes.push(`승진 단가(${promos.join(", ")})는 더 쓰지 않아 기준단가로 계산합니다. 단가가 바뀌어야 하면 [기준정보 > 인건비 단가]의 단가변경(1차 · 2차)으로 넣거나, 승진은 [이 달부터 나누기]로 새 줄을 만드세요. 저장하면 파일에서도 빠집니다.`);
    return notes.join("\n\n");
  }

  // 업로드 양식(Project_Upload_Template): 첫 시트의 A열 = 키, B열 = 값
  function fromTemplateRows(rows, master) {
    const kv = {};
    (rows || []).forEach(r => { if (r && r[0] !== undefined && r[0] !== "") kv[String(r[0]).trim()] = r[1]; });
    const p = newProject(master, String(kv.project_id || "PRJ-UPLOAD"));
    p.project_name = String(kv.project_name || `${p.project_id} 프로젝트`);
    ["client_name", "pm_name", "sales_rep", "description"].forEach(k => { p[k] = String(kv[k] || ""); });
    p.start_date = String(kv.start_date || kv.start_ym || p.start_date);
    p.end_date = String(kv.end_date || kv.end_ym || p.end_date);
    if (p.start_date.length > 7 || p.end_date.length > 7) p.date_mode = "date";
    p.contract_revenue = num(kv.contract_revenue);
    p.target_hurdle_rate = kv.target_hurdle_rate === undefined || kv.target_hurdle_rate === "" ? 18.0 : num(kv.target_hurdle_rate);
    return p;
  }


  // ---------- 인력별 기준단가 스냅샷 (3단계 최초·1차·2차 + 기준정보 동기화) ----------
  function normalizeSnap(s) {
    if (!s || typeof s !== "object") return null;
    const y1 = PC.normalizeYm ? PC.normalizeYm(s.chg1_ym, "") : String(s.chg1_ym || "").trim();
    const r1 = !isBlank(s.chg1_rate) && num(s.chg1_rate) > 0 ? pyRound(num(s.chg1_rate), 2) : "";
    const y2 = PC.normalizeYm ? PC.normalizeYm(s.chg2_ym, "") : String(s.chg2_ym || "").trim();
    const r2 = !isBlank(s.chg2_rate) && num(s.chg2_rate) > 0 ? pyRound(num(s.chg2_rate), 2) : "";
    return {
      base: pyRound(num(s.base), 2),
      chg1_ym: (y1 && r1 !== "") ? y1 : "",
      chg1_rate: (y1 && r1 !== "") ? r1 : "",
      chg2_ym: (y1 && r1 !== "" && y2 && y2 > y1 && r2 !== "") ? y2 : "",
      chg2_rate: (y1 && r1 !== "" && y2 && y2 > y1 && r2 !== "") ? r2 : ""
    };
  }
  function masterSnapshotOf(settings, isExternal, row) {
    const st = settings || {};
    if (!isExternal) {
      const g = (st.internal_grades || []).find(x => x && String(x.grade || "").trim() === String((row && row.grade) || "").trim());
      if (!g) return normalizeSnap({ base: num(row && row.base_rate) });
      return normalizeSnap({ base: g.rate, chg1_ym: g.chg1_ym, chg1_rate: g.chg1_rate, chg2_ym: g.chg2_ym, chg2_rate: g.chg2_rate });
    }
    const v = String((row && row.vendor) || "").trim(), g = String((row && row.grade) || "").trim();
    const vr = (st.vendor_rates || []).find(x => x && String(x.vendor || "").trim() === v && String(x.grade || "").trim() === g);
    if (!vr) {
      const fb = (st.external_rates || {})[`${v}|${g}`];
      return normalizeSnap({ base: fb !== undefined ? fb : num(row && row.base_rate) });
    }
    return normalizeSnap({ base: vr.rate, chg1_ym: vr.chg1_ym, chg1_rate: vr.chg1_rate, chg2_ym: vr.chg2_ym, chg2_rate: vr.chg2_rate });
  }
  function snapDiffers(a, b) {
    const na = normalizeSnap(a) || { base: 0, chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
    const nb = normalizeSnap(b) || { base: 0, chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
    return na.base !== nb.base || na.chg1_ym !== nb.chg1_ym || na.chg1_rate !== nb.chg1_rate || na.chg2_ym !== nb.chg2_ym || na.chg2_rate !== nb.chg2_rate;
  }
  function countRateSyncDiffs(project, isExternal) {
    const list = (project && (isExternal ? project.external_labor : project.internal_labor)) || [];
    let diffCnt = 0, ovCnt = 0;
    list.forEach(r => {
      if (!r || !r.rate_snapshot) return;
      const m = masterSnapshotOf(project.settings, isExternal, r);
      if (r.rate_overridden) { ovCnt++; return; }
      if (snapDiffers(r.rate_snapshot, m)) diffCnt++;
    });
    return { diffCnt, ovCnt };
  }
  function syncRateSnapshots(project, isExternal, includeOverridden) {
    const list = (project && (isExternal ? project.external_labor : project.internal_labor)) || [];
    let updated = 0;
    list.forEach(r => {
      if (!r) return;
      if (r.rate_overridden && !includeOverridden) return;   // 개별 단가(외주 협의 · 내부 승진 등)는 기본으로 지킴
      r.rate_snapshot = masterSnapshotOf(project.settings, isExternal, r);
      if (!isExternal) r.base_rate = r.rate_snapshot.base;
      if (includeOverridden) { r.rate_overridden = false; r.override_memo = ""; if (isExternal) r.custom_rate = ""; }
      updated++;
    });
    return updated;
  }
  function ensureRateSnapshots(project) {
    if (!project) return;
    (project.internal_labor || []).forEach(r => {
      if (r && !r.rate_snapshot) r.rate_snapshot = masterSnapshotOf(project.settings, false, r);
    });
    (project.external_labor || []).forEach(r => {
      if (r && !r.rate_snapshot) {
        const ms = masterSnapshotOf(project.settings, true, r);
        if (!isBlank(r.custom_rate)) {
          r.rate_snapshot = normalizeSnap({ base: r.custom_rate, chg1_ym: ms.chg1_ym, chg1_rate: ms.chg1_rate, chg2_ym: ms.chg2_ym, chg2_rate: ms.chg2_rate });
          r.rate_overridden = true;
        } else {
          r.rate_snapshot = ms;
        }
      }
    });
  }

  // 인력 표에서 고르는 칸(드롭다운)에 기준정보 목록에 없는 값 — 붙여넣기 · 예전 파일에서 들어옴. 저장 전에 비우거나 목록에 더함
  //  add: 이름만 있는 목록(영역 · 시스템 · 부서 · 근무지 · 기술등급 · 제안 등급)은 더할 수 있음, 단가가 따르는 목록(직급 · 업체 · 제안 직무)은 비우기만
  const REF_FIELDS = [
    { key: "area", label: "영역", list: st => st.areas, add: true, set: "areas" },
    { key: "system", label: "시스템", list: st => st.systems, add: true, set: "systems" },
    { key: "dept", label: "부서", list: st => st.departments, add: true, set: "departments" },
    { key: "site", label: "근무지", list: st => st.work_sites, add: true, set: "work_sites" },
    { key: "tech_grade", label: "기술등급", list: st => st.external_grades, add: true, set: "external_grades", only: "internal_labor" },
    { key: "grade", label: "직급", list: st => (st.internal_grades || []).map(g => g.grade), only: "internal_labor" },
    { key: "grade", label: "기술등급", list: st => st.external_grades, add: true, set: "external_grades", only: "external_labor" },
    { key: "vendor", label: "협력사", list: st => (st.vendor_rates || []).map(r => r.vendor), only: "external_labor" },
    { key: "prop_role", label: "제안 직무", list: st => (st.proposal_roles || []).map(r => r.role) },
    { key: "prop_level", label: "제안 등급", list: st => st.proposal_levels, add: true, set: "proposal_levels" }
  ];
  function unknownRefs(p) {
    const st = p.settings || {}, out = [];
    ["internal_labor", "external_labor"].forEach(list => (p[list] || []).forEach((r, i) => REF_FIELDS.forEach(f => {
      if (f.only && f.only !== list) return;
      const v = String(r[f.key] === undefined || r[f.key] === null ? "" : r[f.key]).trim();
      if (v && !(f.list(st) || []).map(String).includes(v)) out.push({ list, i, key: f.key, label: f.label, value: v, add: !!f.add, set: f.set });
    })));
    return out;
  }
  // mode: "blank" 모두 비움 · "add" 더할 수 있는 것은 기준정보에 더하고 나머지는 비움
  function fixUnknownRefs(p, refs, mode) {
    const st = p.settings || (p.settings = {});
    refs.forEach(x => {
      if (mode === "add" && x.add) { const arr = st[x.set] || (st[x.set] = []); if (!arr.map(String).includes(x.value)) arr.push(x.value); }
      else p[x.list][x.i][x.key] = "";
    });
  }

  // 분할계약 구분 (프로젝트 하나 — 회차마다 고르지 않음): 선투자 = 자사 선행투자(계약 전, 회차 매출은 예상), 고객 분할계약 = 고객과 맺은 계약을 회차로 나눔
  const CONTRACT_TYPES = [{ v: "advance", t: "선투자 (자사 선행투자)" }, { v: "contract", t: "고객 분할계약" }];
  const isAdvance = p => !p || p.contract_type !== "contract";
  const phaseSheetPrefix = p => (isAdvance(p) ? "선투자" : "분할계약");
  PC.Model = { CONTRACT_TYPES, isAdvance, phaseSheetPrefix, usableLevels, isLevelOff, FEATURES, FEATURE_IDS, ADV_DIST, BASIC_DIST, allFeatures, feat, featureUse, featureNote, unknownRefs, fixUnknownRefs, normalizeSnap, masterSnapshotOf, snapDiffers, countRateSyncDiffs, syncRateSnapshots, ensureRateSnapshots, changeMonths, ensureStaffIds, isTempEmp, isPlaceholderName, renameTempEmp, empNameConflicts, splitRow, masterGap, PROJECT_ONLY, masterOf, masterChanges, mergeMaster, multiDept, VERSION_NAMES, SCENARIO_NAMES, snapshot, nextVersionName, nextScenarioName, restoreVersion, restoreScenario, CATEGORIES, isMmCategory, defaultSettings, newProject, sampleProject, normalize, fromTemplateRows, emptyEstimate, legacyNote };
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Model;
})(typeof window !== "undefined" ? window : globalThis);
