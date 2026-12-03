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
      departments: [],           // 부서 — 2개 이상이면 부서 칸 · [부서별] 탭이 나타남
      dept_common_basis: "cost", // 공통경비(부서를 정하지 않은 경비)를 나누는 기준
      approvers: ["", "", "", "", ""],   // 보고서 결재자 (기안(PM) · 검토 · 사업팀장 · 영업팀장 · 본부장) — 인사이동이 있을 때만 바꿈
      areas: ["PMO", "분석 · 설계", "개발", "테스트", "인프라"],   // 인력의 영역 (마스터)
      systems: [],                // 시스템 (프로젝트마다) — 인력마다 하나
      work_sites: ["본사", "고객사", "원격"],   // 근무지 (마스터) — 인력마다 고름
      // 고객 제안 직무 × 등급 → 제안 단가 (견적서). 등급 체계는 모든 직무가 같음
      proposal_levels: ["Lvl1", "Lvl2", "Lvl3", "Lvl4", "Lvl5"],
      proposal_roles: [
        { role: "프로젝트관리", rates: { Lvl1: 13000000, Lvl2: 11500000, Lvl3: 10000000, Lvl4: 8500000, Lvl5: 7000000 } },
        { role: "컨설팅", rates: { Lvl1: 14000000, Lvl2: 12000000, Lvl3: 10500000, Lvl4: 9000000, Lvl5: 7500000 } },
        { role: "개발", rates: { Lvl1: 11000000, Lvl2: 9500000, Lvl3: 8000000, Lvl4: 6500000, Lvl5: 5500000 } },
        { role: "테스트", rates: { Lvl1: 9000000, Lvl2: 8000000, Lvl3: 7000000, Lvl4: 6000000, Lvl5: 5000000 } }
      ],
      master_version: { name: "", date: "" },   // 마스터를 저장 · 배포할 때 붙이는 이름 · 날짜
      internal_grades: [{ grade: "수석", rate: 8500000 }, { grade: "책임", rate: 7200000 }, { grade: "선임", rate: 6000000 }, { grade: "전임", rate: 4800000 }],
      external_grades: ["특급", "고급", "중급", "초급"],
      vendor_rates: [
        { vendor: "파트너A", grade: "특급", rate: 9500000 }, { vendor: "파트너A", grade: "고급", rate: 7800000 }, { vendor: "파트너A", grade: "중급", rate: 6200000 },
        { vendor: "파트너B", grade: "특급", rate: 9200000 }, { vendor: "파트너B", grade: "고급", rate: 7500000 }, { vendor: "파트너B", grade: "중급", rate: 6000000 }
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
  const PROJECT_ONLY = ["vendor_rates", "external_rates", "systems", "dept_common_basis", "raise_month"];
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
  const NAME_LISTS = [["external_grades", "기술등급"], ["proposal_levels", "제안 등급"], ["areas", "영역"], ["departments", "부서"], ["work_sites", "근무지"]];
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

  const emptyEstimate = () => ({ estimate_no: "", estimate_date: "", note: "", applied_to_revenue: false, labor: [], items: [], discount_rate: 0, round_unit: 1 });   // 할인율(%) · 절사 단위(원)

  function newProject(settings, id) {
    const y = new Date().getFullYear();
    const st = ensureMmAccounts(clone(settings || defaultSettings()));
    ["vendor_rates", "systems"].forEach(k => { if (!Array.isArray(st[k])) st[k] = []; });
    return {
      project_id: id || `PRJ-${y}-NEW`, project_name: "신규 프로젝트", client_name: "", pm_name: "", sales_rep: "", description: "",
      date_mode: "month", start_date: `${y}-01`, end_date: `${y}-06`, contract_revenue: 0, target_hurdle_rate: 18.0,
      settings: st,
      internal_labor: [], external_labor: [], general_expenses: [], custom_costs: [], phases: [], estimate: emptyEstimate(), versions: [], dept_revenue: {},
      project_type: "", ot_cost: 0, materials: []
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
    // 직급: 마스터 목록 (금액이 없으면 예시) — 인력 1 = 첫째, 인력 2 = 셋째 직급. 둘 다 3월 단가변경(연봉), 첫째 직급은 5월에 한 번 더
    const gn = names("internal_grades", "grade");
    st.internal_grades = gn.map((g, i) => { const y = (st.internal_grades || []).find(x => x.grade === g) || {}; return Object.assign({}, y, { grade: g, rate: num(y.rate) || sampleRate("grade", gn, i) }); });
    const g1 = st.internal_grades[0], g2 = at(st.internal_grades, 2);
    [g1, g2].forEach(g => { if (isBlank(g.chg1_rate)) Object.assign(g, { chg1_ym: "2026-03", chg1_rate: raised(g.rate) }); });
    if (isBlank(g1.chg2_rate)) Object.assign(g1, { chg2_ym: "2026-05", chg2_rate: raised(g1.chg1_rate, 1.02) });
    // 기술등급 · 외주업체 단가 (업체 2곳 × 기술등급 앞 3개). 첫 업체의 둘째 등급은 4월부터 바뀐 단가
    const xn = names("external_grades");
    st.external_grades = xn;
    const vendors = [...new Set((st.vendor_rates || []).map(v => v.vendor).filter(Boolean))].slice(0, 2);
    while (vendors.length < 2) vendors.push(`샘플협력사${"AB"[vendors.length]}`);
    const vr = [];
    vendors.forEach((v, k) => xn.slice(0, 3).forEach((g, i) => {
      const y = (st.vendor_rates || []).find(x => x.vendor === v && x.grade === g);
      vr.push(y ? Object.assign({}, y) : { vendor: v, grade: g, rate: sampleRate("vendor", xn, i) - (numbered(xn) ? 0 : k * 300000) });
    }));
    st.vendor_rates = vr;
    const v2 = vr.find(x => x.vendor === vendors[0] && x.grade === at(xn, 1));
    if (v2 && isBlank(v2.chg1_rate)) Object.assign(v2, { chg1_ym: "2026-04", chg1_rate: raised(v2.rate, 1.025) });
    // 제안 직무 × 등급 → 제안 단가 (비어 있으면 예시)
    const ln = names("proposal_levels"), rn = names("proposal_roles", "role");
    st.proposal_levels = ln;
    st.proposal_roles = rn.map(r => { const y = (st.proposal_roles || []).find(x => x.role === r) || {}; const rates = Object.assign({}, y.rates);
      ln.forEach((l, i) => { if (!num(rates[l])) rates[l] = sampleRate("level", ln, i); }); return Object.assign({}, y, { role: r, rates }); });
    const area = names("areas"), site = names("work_sites");
    st.areas = area; st.work_sites = site;
    // 인비례 기준금액은 채워 자동 계산이 보이게
    st.expense_accounts.forEach(a => { if (a.category === "mm_internal" && !num(a.unit_amount)) a.unit_amount = 300000; if (a.category === "mm_external" && !num(a.unit_amount)) a.unit_amount = 100000; });
    const acc = c => (st.expense_accounts.find(a => a.category === c) || {}).account;
    st.systems = ["원가관리", "공정관리"];
    st.approvers = SAMPLE_APPROVERS.slice();
    const depts = (st.departments || []).filter(x => String(x || "").trim());
    const dept = i => (depts.length > 1 ? depts[i % depts.length] : "");
    Object.assign(p, {
      project_name: "차세대 원가·공정 시스템 구축", client_name: "대한정밀(주)", pm_name: "김철수 PM", sales_rep: "박영희 매니저", project_type: "SI",
      description: "1) 착수 전 원가 산정 및 수익성 검토\n2) 1차 선행 분석/설계 후 2차 본 구축 진행\n※ 샘플 — 기준정보 이름은 이 PC 의 마스터, 단가 · 금액은 예시 값입니다",
      start_date: "2026-01", end_date: "2026-06", contract_revenue: 240000000, target_hurdle_rate: 18.0,
      internal_labor: [
        { name: "김철수", role: "PM", area: at(area, 0), system: "원가관리", dept: dept(0), prop_role: at(rn, 0), prop_level: at(ln, 0), site: at(site, 0), tech_grade: at(xn, 0), grade: g1.grade, base_rate: g1.rate, overhead_eligible: true, target_mm: 6,
          mm: { "2026-01": 1, "2026-02": 1, "2026-03": 1, "2026-04": 1, "2026-05": 1, "2026-06": 1 } },
        { name: "이민지", role: "PL/아키텍트", area: at(area, 1), system: "공정관리", dept: dept(1), prop_role: at(rn, 1), prop_level: at(ln, 1), site: at(site, 1), tech_grade: at(xn, 1), grade: g2.grade, base_rate: g2.rate, overhead_eligible: false, target_mm: 4.5,
          mm: { "2026-01": 0.5, "2026-02": 1, "2026-03": 1, "2026-04": 1, "2026-05": 1, "2026-06": 0 } }
      ],
      external_labor: [{ name: "외주개발1", role: "백엔드 개발", area: at(area, 2), system: "공정관리", dept: dept(1), prop_role: at(rn, 2), prop_level: at(ln, 2), site: at(site, 1), vendor: vendors[0], grade: at(xn, 1), custom_rate: "", target_mm: 4, mm: { "2026-02": 1, "2026-03": 1, "2026-04": 1, "2026-05": 1 } }],
      general_expenses: [{ name: acc("general") || "출장비", dist_mode: "equal_total", total_input: 9000000, unit_input: 0, monthly: {}, memo: "지방 사업장 방문" }],
      custom_costs: [{ name: acc("custom") || "사전심의·인증비", dist_mode: "fill_all", total_input: 0, unit_input: 400000, monthly: {}, memo: "보안 점검" }],
      phases: [
        { title: "1차 선행계약", start_ym: "2026-01", end_ym: "2026-03", revenue: 110000000, override_cost: "" },
        { title: "2차 본계약", start_ym: "2026-04", end_ym: "2026-06", revenue: 130000000, override_cost: "" }
      ],
      estimate: { estimate_no: "EST-2026-0101", estimate_date: "2026-01-05", note: "공급가액 기준", applied_to_revenue: false, discount_rate: 0, round_unit: 1,
        labor: [{ role: at(rn, 0), level: at(ln, 0), mm: 6, unit_price: "", memo: "" }, { role: at(rn, 1), level: at(ln, 1), mm: 5, unit_price: "", memo: "분석 · 설계" }, { role: at(rn, 2), level: at(ln, 2), mm: 8, unit_price: "", memo: "" }],
        items: [{ item_name: "원가관리 SW 라이선스", spec: "1식", qty: 1, unit_price: 30000000, memo: "" }] }
    });
    // 부서가 2개 이상이면 부서별 매출도 (첫 두 부서)
    if (depts.length > 1) {
      p.dept_revenue = { [depts[0]]: 140000000, [depts[1]]: 100000000 };
      p.phases[0].dept_revenue = { [depts[0]]: 70000000, [depts[1]]: 40000000 };
      p.phases[1].dept_revenue = { [depts[0]]: 70000000, [depts[1]]: 60000000 };
    }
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
    if (!out.settings || !Object.keys(out.settings).length) out.settings = clone(master || defaultSettings());
    out.settings = Object.assign(defaultSettings(), out.settings);
    ensureMmAccounts(out.settings);
    if (!Array.isArray(out.settings.areas)) out.settings.areas = defaultSettings().areas;
    ["internal_labor", "external_labor", "general_expenses", "custom_costs", "phases"].forEach(k => { if (!Array.isArray(out[k])) out[k] = []; });
    // 단가변경은 기준정보(내부 직급 · 외주업체 단가의 1차 · 2차 변경월 · 단가)뿐
    //  예전 사람별 승진(promotions, v4) · 인상(rate_changes, v0.9.1)은 더 쓰지 않음 — 열 때 알리고(legacyNote) 지움
    const list = v => (Array.isArray(v) ? v : []).filter(r => r && (!isBlank(r.rate) || r.grade));
    out.internal_labor.forEach(m => { delete m.promotions; delete m.rate_changes; });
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
    ["systems", "proposal_levels", "proposal_roles"].forEach(k => { if (!Array.isArray(out.settings[k])) out.settings[k] = k === "systems" ? [] : clone(defaultSettings()[k]); });
    out.settings.proposal_roles.forEach(r => { if (!r.rates || typeof r.rates !== "object") r.rates = {}; });
    if (!out.settings.master_version) out.settings.master_version = { name: "", date: "" };
    out.internal_labor.concat(out.external_labor).forEach(r => { ["system", "prop_role", "prop_level", "site"].forEach(f => { if (r[f] === undefined) r[f] = ""; }); });
    out.internal_labor.forEach(r => { if (r.tech_grade === undefined) r.tech_grade = ""; });   // 내부 인력의 기술등급 (외주와 같은 목록)
    if (!Array.isArray(out.settings.work_sites)) out.settings.work_sites = clone(defaultSettings().work_sites);
    if (!Array.isArray(out.materials)) out.materials = [];   // 재료비 [{category, content, amount}]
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
    out.phases.forEach(ph => { if (!ph.dept_revenue || typeof ph.dept_revenue !== "object") ph.dept_revenue = {}; });   // 회차 × 부서 매출
    out.estimate = Object.assign(emptyEstimate(), out.estimate || {});
    if (!Array.isArray(out.estimate.items)) out.estimate.items = [];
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

  // 부서가 2개 이상일 때만 부서 칸 · 탭을 보여 줌 (하나 이하면 지금과 같은 화면)
  const multiDept = p => ((p && p.settings && p.settings.departments) || []).filter(d => String(d).trim()).length >= 2;

  // 버전(기준선): 저장할 때 이름 · 메모를 붙여 그때의 자료를 통째로 남김 (초기 계획 · 실계약 · 수정계약 …) — project.versions[]
  const VERSION_NAMES = ["초기 계획", "실계약", "수정계약", "2차 수정계약", "3차 수정계약"];
  function snapshot(p) { const d = clone(p); delete d.versions; return d; }
  function nextVersionName(p) {
    const used = new Set((p.versions || []).map(v => v.name));
    return VERSION_NAMES.find(n => !used.has(n)) || `${(p.versions || []).length + 1}차 수정계약`;
  }
  // 버전 자료를 지금 프로젝트로: 자료는 그 버전, 버전 목록 · 파일 이름(ID)은 지금 것
  function restoreVersion(p, v, master) {
    const out = normalize(clone(v.data), master);
    out.versions = p.versions;
    out.project_id = p.project_id;
    return out;
  }

  // 파일의 원래 자료(normalize 전)에 더 쓰지 않는 계산이 있었는지 — 열 때 한 번 알림
  //  ① 예전(v4) 비율 방식 인비례 경비 (이제는 계정별 MM × 기준금액) ② 사람별 승진 · 인상 단가 (이제는 기준정보의 직급 단가변경만)
  function legacyNote(raw) {
    const st = (raw && raw.settings) || {}, notes = [];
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

  PC.Model = { changeMonths, ensureStaffIds, isTempEmp, isPlaceholderName, renameTempEmp, empNameConflicts, splitRow, masterGap, PROJECT_ONLY, masterOf, masterChanges, mergeMaster, multiDept, VERSION_NAMES, snapshot, nextVersionName, restoreVersion, CATEGORIES, isMmCategory, defaultSettings, newProject, sampleProject, normalize, fromTemplateRows, emptyEstimate, legacyNote };
  if (typeof module !== "undefined" && module.exports) module.exports = PC.Model;
})(typeof window !== "undefined" ? window : globalThis);
