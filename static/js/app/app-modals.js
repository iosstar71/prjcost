// =============================================================================
// 전용 모달 UI — 외주 3단계 단가 수정 · 외환 편집기 · 통합 사업검토서 선택
//  모든 모달은 PC.UI.trapFocus() 로 키보드 Tab 순환 제한 및 닫힘 후 포커스 복구를 보장
// =============================================================================
(function (root) {
  "use strict";
  const PC = root.PC || (root.PC = {});

  // 외환 편집기에서 내·외부 인건비 단가를 rate_snapshot 과 동기화하는 순수 헬퍼 (단위 테스트 가능)
  function applyFxAmountToRow(row, list, amtField, val, curChanged, settings) {
    const M = PC.Model;
    const isLaborInt = list === "internal_labor";
    const isLaborExt = list === "external_labor";
    let clearedSteps = false;
    if (isLaborInt || isLaborExt) {
      const master = M && M.masterSnapshotOf ? M.masterSnapshotOf(settings, isLaborExt, row) : { base: 0, chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
      const curSnap = (M && M.normalizeSnap && M.normalizeSnap(row.rate_snapshot)) || master;
      const keepSteps = !curChanged;
      if (curChanged && (curSnap.chg1_ym || curSnap.chg2_ym)) clearedSteps = true;
      const nextSnap = M && M.normalizeSnap ? M.normalizeSnap({
        base: val,
        chg1_ym: keepSteps ? curSnap.chg1_ym : "",
        chg1_rate: keepSteps ? curSnap.chg1_rate : "",
        chg2_ym: keepSteps ? curSnap.chg2_ym : "",
        chg2_rate: keepSteps ? curSnap.chg2_rate : ""
      }) : { base: val, chg1_ym: "", chg1_rate: "", chg2_ym: "", chg2_rate: "" };
      row.rate_snapshot = nextSnap;
      if (isLaborInt) {
        row.base_rate = val;
      } else {
        row.custom_rate = "";
        row.rate_overridden = M && M.snapDiffers ? M.snapDiffers(nextSnap, master) : true;
      }
      return { clearedSteps };
    }
    row[amtField] = val;
    return { clearedSteps: false };
  }

  // 사람별 기준단가 · 변경월 (외주 · 내부 모두) — 기준정보와 다르면 개별 단가(rate_overridden)로 표시해 [최신 기준단가 불러오기]에서 기본으로 뺌
  function openRateOverrideModal(ctx, i, list) {
    const { Model: M, UI, esc, won, num } = PC;
    const { S, pushUndo, render } = ctx;
    const p = S.proj;
    const isExt = list !== "internal_labor";
    const who = isExt ? "외주 인력" : "내부 인력";
    const row = ((isExt ? p.external_labor : p.internal_labor) || [])[i];
    if (!row) return;
    const master = M.masterSnapshotOf(p.settings, isExt, row);
    const cur = M.normalizeSnap(row.rate_snapshot) || master;
    const ov = document.createElement("div");
    ov.className = "overlay";
    ov.innerHTML = `<div class="dialog dialog-sm" role="dialog" aria-modal="true" aria-labelledby="rmTitle">
      <h3 id="rmTitle">${isExt ? "외주" : "내부"} 기준단가 · 변경월 수정</h3>
      <p class="muted fs-sm">${esc(row.name || who)} (${esc((isExt ? [row.vendor, row.grade] : [row.grade]).filter(Boolean).join(" · ") || "미지정")})${isExt ? "" : " — 내부 단가는 회사 직급 단가가 기본입니다. 승진 등으로 바꾸면 보고서에 [내부 개별단가]로 표시됩니다."}</p>
      <div class="rate-modal-preview">기준정보 기본: <b>최초 ${won(master.base)}</b>${master.chg1_ym ? ` → 1차(${esc(master.chg1_ym)}~) ${won(master.chg1_rate)}` : ""}${master.chg2_ym ? ` → 2차(${esc(master.chg2_ym)}~) ${won(master.chg2_rate)}` : ""}</div>
      <div class="rate-modal-grid">
        <label class="field full"><span>최초 기준단가 (원/MM)</span><input type="text" inputmode="decimal" id="rmBase" class="money" value="${esc(cur.base ? cur.base.toLocaleString("ko-KR") : "")}" placeholder="${esc(won(master.base))}"></label>
        <div class="rate-modal-sec">1차 단가 변경 (선택)</div>
        <label class="field"><span>1차 시작월</span><span class="dp-wrap dp-month"><input type="text" inputmode="numeric" autocomplete="off" id="rmYm1" data-dp="month" class="dp-inp" value="${esc(cur.chg1_ym || "")}" placeholder="YYYY-MM"><button type="button" class="dp-btn" data-dp-open="1" tabindex="-1" aria-label="1차 시작월 달력 열기">${PC.icon("calendar", "ic-xs")}</button></span></label>
        <label class="field"><span>1차 변경단가 (원/MM)</span><input type="text" inputmode="decimal" id="rmRate1" class="money" value="${esc(cur.chg1_ym && cur.chg1_rate ? cur.chg1_rate.toLocaleString("ko-KR") : "")}" placeholder="예: 9,000,000"></label>
        <div class="rate-modal-sec">2차 단가 변경 (선택)</div>
        <label class="field"><span>2차 시작월</span><span class="dp-wrap dp-month"><input type="text" inputmode="numeric" autocomplete="off" id="rmYm2" data-dp="month" class="dp-inp" value="${esc(cur.chg2_ym || "")}" placeholder="YYYY-MM"><button type="button" class="dp-btn" data-dp-open="1" tabindex="-1" aria-label="2차 시작월 달력 열기">${PC.icon("calendar", "ic-xs")}</button></span></label>
        <label class="field"><span>2차 변경단가 (원/MM)</span><input type="text" inputmode="decimal" id="rmRate2" class="money" value="${esc(cur.chg2_ym && cur.chg2_rate ? cur.chg2_rate.toLocaleString("ko-KR") : "")}" placeholder="예: 9,400,000"></label>
        <label class="field full"><span>개별 단가 메모 (선택)</span><input type="text" id="rmMemo" value="${esc(row.override_memo || "")}" placeholder="예: 협의 단가 인상 반영"></label>
      </div>
      <div class="actions">
        <button type="button" class="btn" id="rmRestore">기준정보로 복원</button>
        <button type="button" class="btn" id="rmCancel">취소</button>
        <button type="button" class="btn primary" id="rmSave">적용</button>
      </div>
    </div>`;
    document.body.appendChild(ov);
    const releaseTrap = UI.trapFocus ? UI.trapFocus(ov) : () => {};
    const close = () => { document.removeEventListener("keydown", onKey, true); releaseTrap(); ov.remove(); };
    const save = () => {
      const base = Math.max(0, Math.round(num(ov.querySelector("#rmBase").value)));
      const pm = PC.DatePicker ? PC.DatePicker.parseMonth : (v => String(v || "").trim());
      const ym1Raw = ov.querySelector("#rmYm1").value.trim();
      const ym1 = pm(ym1Raw);
      if (ym1 === null) { UI.toast("1차 시작월 형식이 올바르지 않습니다. (예: 2026-03)", "error"); ov.querySelector("#rmYm1").focus(); return; }
      const r1 = ym1 ? Math.max(0, Math.round(num(ov.querySelector("#rmRate1").value))) : 0;
      const ym2Raw = ov.querySelector("#rmYm2").value.trim();
      const ym2 = pm(ym2Raw);
      if (ym2 === null) { UI.toast("2차 시작월 형식이 올바르지 않습니다. (예: 2026-07)", "error"); ov.querySelector("#rmYm2").focus(); return; }
      const r2 = ym2 ? Math.max(0, Math.round(num(ov.querySelector("#rmRate2").value))) : 0;
      if (ym1 && r1 <= 0) {
        UI.toast("1차 시작월을 지정한 경우 1차 변경단가(0보다 큰 값)를 입력해 주세요.", "error");
        ov.querySelector("#rmRate1").focus();
        return;
      }
      if (ym2 && !ym1) {
        UI.toast("2차 단가 변경은 1차 단가 변경이 먼저 설정되어 있어야 합니다.", "error");
        ov.querySelector("#rmYm1").focus();
        return;
      }
      if (ym2 && r2 <= 0) {
        UI.toast("2차 시작월을 지정한 경우 2차 변경단가(0보다 큰 값)를 입력해 주세요.", "error");
        ov.querySelector("#rmRate2").focus();
        return;
      }
      if (ym1 && ym2 && ym2 <= ym1) {
        UI.toast("2차 시작월은 1차 시작월보다 뒤여야 합니다.", "error");
        ov.querySelector("#rmYm2").focus();
        return;
      }
      pushUndo();
      const nextSnap = M.normalizeSnap({ base, chg1_ym: ym1, chg1_rate: r1, chg2_ym: ym2, chg2_rate: r2 });
      row.rate_snapshot = nextSnap;
      row.rate_overridden = M.snapDiffers(nextSnap, master);
      if (isExt) row.custom_rate = ""; else row.base_rate = nextSnap.base;
      row.override_memo = ov.querySelector("#rmMemo").value.trim();
      close();
      render();
      UI.toast(`${row.name || who}의 기준단가·변경월을 반영했습니다.`, "ok");
    };
    const onKey = e => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      else if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && e.target.tagName === "INPUT" && ov.contains(e.target)) { e.preventDefault(); e.stopPropagation(); save(); }
    };
    document.addEventListener("keydown", onKey, true);
    ov.addEventListener("click", e => { if (e.target === ov) close(); });
    ov.querySelector("#rmCancel").onclick = close;
    ov.querySelector("#rmRestore").onclick = () => {
      pushUndo();
      row.rate_snapshot = M.normalizeSnap(master);
      row.rate_overridden = false;
      if (isExt) row.custom_rate = ""; else row.base_rate = master.base;
      row.override_memo = "";
      close();
      render();
      UI.toast(`${row.name || who}의 기준단가를 기준정보 기본값으로 복원했습니다.`, "ok");
    };
    ov.querySelector("#rmSave").onclick = save;
    ov.querySelector("#rmBase").focus();
  }

  function openFxEditor(ctx, list, i) {
    const { Calc, Model: M, UI, esc, num } = PC;
    const { S, pushUndo, render, listAt } = ctx;
    const p = S.proj;
    const arr = listAt(list);
    const row = arr && arr[i];
    if (!row) return;
    const baseCur = (p.base_currency || "KRW").toUpperCase();
    const curInit = (row.currency || baseCur).toUpperCase();
    const isLaborInt = list === "internal_labor";
    const isLaborExt = list === "external_labor";
    const isMat = list === "materials";
    const isMmAcc = list === "settings.expense_accounts";
    const label = row.account || row.name || row.content || row.category || "항목";
    const isManualExp = !isLaborInt && !isLaborExt && !isMmAcc && row.dist_mode === "manual";
    const amtField = isLaborInt ? "base_rate" : isLaborExt ? "custom_rate" : isMmAcc ? "unit_amount" : isManualExp ? null : isMat ? "amount" : (row.dist_mode === "fill_all" ? "unit_input" : "total_input");
    const amtFieldLabel = isLaborInt ? "기준 단가 (월)" : isLaborExt ? "기준 단가 (월)" : isMmAcc ? "기준금액 (/MM)" : isManualExp ? "월별 합계 (읽기 전용)" : isMat ? "재료비 금액" : (row.dist_mode === "fill_all" ? "월별 기준 금액" : "총 입력 금액");
    const activeMs = PC.monthRange ? PC.monthRange(p.start_date, p.end_date) : Object.keys(row.monthly || {});
    const curAmtVal = isManualExp
      ? activeMs.reduce((s, m) => s + num((row.monthly || {})[m]), 0)
      : (isLaborInt || isLaborExt)
        ? num((row.rate_snapshot && row.rate_snapshot.base) || row[amtField] || (M && M.masterSnapshotOf ? M.masterSnapshotOf(p.settings, isLaborExt, row).base : 0))
        : num(row[amtField]);
    const initRate = curInit === baseCur ? 1 : (num(row.fx_rate) > 0 ? num(row.fx_rate) : Calc.fxRateBetween(p, curInit, baseCur));
    const ov = document.createElement("div");
    ov.className = "overlay";
    const curOpts = PC.CURRENCIES.map(c => `<option value="${esc(c.code)}"${c.code === curInit ? " selected" : ""}>${esc(c.code)} (${esc(c.sym)} · ${esc(c.name)})</option>`).join("");
    ov.innerHTML = `<div class="dialog dialog-sm" role="dialog" aria-modal="true" aria-labelledby="fxTitle">
      <h3 id="fxTitle">외환 편집기 — ${esc(label)}</h3>
      <p class="muted mb-10">항목의 결제 통화와 환율을 지정합니다. 프로젝트 기본 통화는 <b>${esc(baseCur)}</b>입니다.</p>
      <div class="fx-modal-grid">
        <label class="field"><span>항목 통화</span><select id="fxCurSel">${curOpts}</select></label>
        <label class="field"><span>적용 환율 (<b id="fxRateUnit">1 ${esc(curInit)} → ${esc(baseCur)}</b>)</span><input type="number" step="0.01" id="fxRateInp" value="${esc(initRate)}"></label>
        <label class="field"><span>${esc(amtFieldLabel)} (<b id="fxAmtCur">${esc(curInit)}</b>)</span><input type="number" step="0.01" id="fxForeignInp" value="${esc(curAmtVal || "")}" placeholder="0"${isManualExp ? " disabled" : ""}></label>
        <label class="field"><span>${esc(baseCur)} 환산 보조 계산</span><input type="number" step="0.01" id="fxBaseInp" value="${esc(curAmtVal ? PC.pyRound(curAmtVal * initRate, baseCur === "KRW" ? 0 : 2) : "")}" placeholder="0"${isManualExp ? " disabled" : ""}></label>
      </div>
      <div class="fx-modal-preview" id="fxPreview"></div>
      <div class="actions">
        ${curInit !== baseCur ? `<button type="button" class="btn" id="fxResetBtn">기본 통화(${esc(baseCur)})로 초기화</button>` : ""}
        <button type="button" class="btn" data-id="cancel">취소</button>
        <button type="button" class="btn primary" data-id="ok">적용</button>
      </div>
    </div>`;
    const selCur = ov.querySelector("#fxCurSel");
    const inpRate = ov.querySelector("#fxRateInp");
    const inpFor = ov.querySelector("#fxForeignInp");
    const inpBase = ov.querySelector("#fxBaseInp");
    const elUnit = ov.querySelector("#fxRateUnit");
    const elAmtCur = ov.querySelector("#fxAmtCur");
    const elPrev = ov.querySelector("#fxPreview");
    const updatePreview = () => {
      const c = selCur.value, r = num(inpRate.value) || 1, fv = num(inpFor.value);
      const bv = PC.pyRound(fv * r, baseCur === "KRW" ? 0 : 2);
      elUnit.textContent = `1 ${c} → ${baseCur}`;
      elAmtCur.textContent = c;
      inpRate.disabled = (c === baseCur);
      elPrev.innerHTML = c === baseCur
        ? `기본 통화(<b>${esc(baseCur)}</b>)로 직접 계산됩니다: <b>${esc(PC.fxAmt(fv, baseCur))}</b>`
        : `원화/기준통화 환산: <b>${esc(PC.fxAmt(fv, c))}</b> × ${esc(r)} = <b>${esc(PC.fxAmt(bv, baseCur))}</b>`;
    };
    selCur.addEventListener("change", () => {
      const c = selCur.value;
      const r = c === baseCur ? 1 : Calc.fxRateBetween(p, c, baseCur);
      inpRate.value = r;
      const bv = num(inpBase.value);
      if (bv > 0) {
        inpFor.value = PC.pyRound(bv / r, c === "KRW" || c === "JPY" ? 0 : 2);
      } else {
        const fv = num(inpFor.value);
        inpBase.value = fv ? PC.pyRound(fv * r, baseCur === "KRW" ? 0 : 2) : "";
      }
      updatePreview();
    });
    inpRate.addEventListener("input", () => {
      const r = num(inpRate.value) || 1, fv = num(inpFor.value);
      inpBase.value = fv ? PC.pyRound(fv * r, baseCur === "KRW" ? 0 : 2) : "";
      updatePreview();
    });
    inpFor.addEventListener("input", () => {
      const r = num(inpRate.value) || 1, fv = num(inpFor.value);
      inpBase.value = inpFor.value === "" ? "" : PC.pyRound(fv * r, baseCur === "KRW" ? 0 : 2);
      updatePreview();
    });
    inpBase.addEventListener("input", () => {
      const r = num(inpRate.value) || 1, bv = num(inpBase.value);
      const c = selCur.value;
      inpFor.value = inpBase.value === "" ? "" : PC.pyRound(bv / r, c === "KRW" || c === "JPY" ? 0 : 2);
      updatePreview();
    });
    document.body.appendChild(ov);
    const releaseTrap = UI.trapFocus ? UI.trapFocus(ov) : () => {};
    const close = () => { document.removeEventListener("keydown", onKey, true); releaseTrap(); ov.remove(); };
    const apply = () => {
      const c = selCur.value;
      const r = num(inpRate.value);
      const defR = Calc.fxRateBetween(p, c, baseCur);
      const curChanged = c !== curInit;
      pushUndo();
      if (c === baseCur) {
        delete row.currency;
        delete row.fx_rate;
      } else {
        row.currency = c;
        if (r > 0 && Math.abs(r - defR) > 1e-6) row.fx_rate = r;
        else delete row.fx_rate;
      }
      let clearedSteps = false;
      if (amtField && inpFor.value !== "") {
        const nextVal = PC.pyRound(Math.max(0, num(inpFor.value)), c === "KRW" || c === "JPY" ? 0 : 2);
        const res = applyFxAmountToRow(row, list, amtField, nextVal, curChanged, p.settings);
        clearedSteps = res.clearedSteps;
      }
      close();
      render();
      UI.toast(`${label} 통화를 ${c}(으)로 적용했습니다.${clearedSteps ? " (통화 변경으로 기존 1·2차 변경단가는 초기화됨)" : ""}`, "ok");
    };
    const resetBtn = ov.querySelector("#fxResetBtn");
    if (resetBtn) resetBtn.addEventListener("click", () => {
      pushUndo();
      delete row.currency;
      delete row.fx_rate;
      close();
      render();
      UI.toast(`${label} 통화를 기본 통화(${baseCur})로 초기화했습니다.`, "ok");
    });
    const onKey = e => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
      else if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && e.target.tagName === "INPUT" && ov.contains(e.target)) { e.preventDefault(); e.stopPropagation(); apply(); }
    };
    ov.addEventListener("click", e => {
      const b = e.target.closest("button[data-id]");
      if (b) { if (b.dataset.id === "ok") apply(); else close(); }
      else if (e.target === ov) close();
    });
    document.addEventListener("keydown", onKey, true);
    updatePreview();
    inpFor.focus();
  }

  function openReviewChoiceModal({ names, defaultTpl, hasRateChange, storeLabel }) {
    const { UI, esc } = PC;
    return new Promise(resolve => {
      const ov = document.createElement("div");
      ov.className = "overlay";
      const tplOpts = names.map(n => `<option value="${esc(n)}"${n === defaultTpl ? " selected" : ""}>${esc(n.replace(/\.xlsx$/i, ""))}</option>`).join("");
      ov.innerHTML = `<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="revTitle">
        <h3 id="revTitle">사업검토서 출력</h3>
        <p class="muted fs-sm">용도에 맞는 엑셀 양식을 선택하세요. ${hasRateChange ? "단가 변경 인력이 있어 보고용 기본 양식으로 [단가변경]을 추천합니다." : "단가 변경이 없어 보고용 기본 양식으로 [단가고정]을 추천합니다."}</p>
        <div class="review-modal-list">
          <label class="review-opt-card${names.length ? " active" : ""}" data-opt="template">
            <input type="radio" name="revOpt" value="template"${names.length ? " checked" : " disabled"}>
            <div class="review-opt-body">
              <div class="review-opt-title"><span>보고용 사업검토서 (회사 결재 양식 · 3단계/고정단가)</span>${names.length ? '<span class="tag ok">추천</span>' : ""}</div>
              <div class="review-opt-desc">${names.length ? `회사 양식(${storeLabel ? `${esc(storeLabel)}/templates` : "기본 내장 양식"})의 자리표시에 값을 채워 수식 검증 후 출력합니다.` : "templates 폴더에 보고용 양식(.xlsx)이 없습니다."}</div>
              ${names.length ? `<div class="review-sub-opts"><span class="muted fs-xs">양식 선택</span><select id="revTplSel" aria-label="보고용 사업검토서 양식">${tplOpts}</select>${storeLabel ? `<button type="button" class="btn sm" id="revSyncTpl" title="연결된 폴더의 기본 양식을 앱 최신 버전으로 덮어씁니다">최신 양식 업데이트</button>` : ""}</div>` : ""}
            </div>
          </label>
          <label class="review-opt-card${!names.length ? " active" : ""}" data-opt="report">
            <input type="radio" name="revOpt" value="report"${!names.length ? " checked" : ""}>
            <div class="review-opt-body">
              <div class="review-opt-title"><span>종합보고서 (A4 인쇄용 4시트)</span></div>
              <div class="review-opt-desc">통합보고 · 항목별 상세 · 투입현황(· 부서별 손익)을 A4 인쇄 레이아웃과 Excel 합계 수식으로 출력합니다.</div>
            </div>
          </label>
          <label class="review-opt-card" data-opt="working">
            <input type="radio" name="revOpt" value="working">
            <div class="review-opt-body">
              <div class="review-opt-title"><span>작업용 사업검토서 (엑셀에서 고쳐 다시 올리기)</span></div>
              <div class="review-opt-desc">투입 MM · 단가 · 경비 · 분할계약을 노랑 칸에서 고치고 [엑셀 열기]로 올리면 바뀐 내용을 미리 보고 반영합니다.</div>
            </div>
          </label>
        </div>
        <div class="actions">
          <button type="button" class="btn" id="revCancel">취소</button>
          <button type="button" class="btn primary" id="revOk">내보내기</button>
        </div>
      </div>`;
      document.body.appendChild(ov);
      const releaseTrap = UI.trapFocus ? UI.trapFocus(ov) : () => {};
      const cards = [...ov.querySelectorAll(".review-opt-card")];
      const syncActive = () => cards.forEach(c => c.classList.toggle("active", c.querySelector("input").checked));
      cards.forEach(c => c.addEventListener("change", syncActive));
      const tplSel = ov.querySelector("#revTplSel");
      if (tplSel) tplSel.addEventListener("focus", () => {
        const r = ov.querySelector('input[value="template"]');
        if (r && !r.disabled) { r.checked = true; syncActive(); }
      });
      const syncBtn = ov.querySelector("#revSyncTpl");
      if (syncBtn && PC.Store && PC.Store.dir) {
        syncBtn.onclick = async e => {
          e.preventDefault(); e.stopPropagation();
          try {
            const res = await PC.Store.syncBuiltinTemplates();
            const fresh = await PC.Store.listTemplates();
            if (tplSel && fresh.length) {
              const cur = tplSel.value;
              const pref = hasRateChange ? (fresh.find(n => /단가변경/.test(n)) || fresh[0]) : (fresh.find(n => /단가고정/.test(n)) || fresh[0]);
              tplSel.innerHTML = fresh.map(n => `<option value="${esc(n)}"${n === (fresh.includes(cur) ? cur : pref) ? " selected" : ""}>${esc(n.replace(/\.xlsx$/i, ""))}</option>`).join("");
            }
            UI.toast(`기본 사업검토서 양식 ${res.updated}건을 최신 버전(${res.version})으로 업데이트했습니다.`, "ok");
          } catch (err) { UI.toast(`양식 업데이트 실패: ${err.message}`, "error"); }
        };
      }
      const finish = val => { document.removeEventListener("keydown", onKey, true); releaseTrap(); ov.remove(); resolve(val); };
      const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); finish(null); } };
      document.addEventListener("keydown", onKey, true);
      ov.addEventListener("click", e => { if (e.target === ov) finish(null); });
      ov.querySelector("#revCancel").onclick = () => finish(null);
      ov.querySelector("#revOk").onclick = () => {
        const sel = ov.querySelector('input[name="revOpt"]:checked');
        finish(sel ? { mode: sel.value, tpl: tplSel ? tplSel.value : "" } : null);
      };
      ov.querySelector("#revOk").focus();
    });
  }


  function openSandboxIntroModal() {
    const { UI } = PC;
    return new Promise(resolve => {
      const ov = document.createElement("div");
      ov.className = "overlay";
      ov.innerHTML = `<div class="dialog wide" role="dialog" aria-modal="true" aria-labelledby="sbIntroTitle">
        <h3 id="sbIntroTitle">직접 시뮬레이션 (샌드박스 모드) 안내</h3>
        <p>현재 프로젝트의 <b>원본 데이터를 안전하게 백업</b>한 뒤, 화면 전체를 자유롭게 수정해 볼 수 있는 독립 시뮬레이션 모드로 전환합니다.</p>
        <div class="sb-modal-guide">
          <ul>
            <li><b>화면 표시</b>: 작업 본영역 테두리에 <b>붉은 선</b>이 표시되고, 상단 메뉴 오른쪽에 <b>시뮬레이션 모드 진행중</b> 상태와 <b>[종료]</b> 버튼이 나타납니다.</li>
            <li><b>자유 편집</b>: 프로젝트 개요·내부/외주 인력·경비·재료비·분할계약·견적서·프로젝트 단가 등 모든 등록 항목을 평소처럼 자유롭게 수정할 수 있습니다. (항상 원본 기준으로 깔끔하게 시작)</li>
            <li><b>원본 보호 잠금</b>: 진행 중에는 <b>폴더 연결 · 프로젝트 목록 · 새 프로젝트 · 엑셀 열기/내보내기 · 버전 저장 · 마스터 저장</b>이 비활성화됩니다.</li>
            <li><b>허용 기능</b>: <b>[시뮬 임시저장]</b>(원본 파일에 덮어쓰지 않고 브라우저 임시 버퍼에만 저장), <b>[다크모드]</b>, <b>[사업검토서]</b>(파일명에 <code>_시뮬레이션</code> 자동 표기), 그리고 <b>[시뮬레이션 &gt; 원가 비교·시나리오]</b> 실시간 비교가 가능합니다.</li>
            <li><b>종료 시 선택</b>: <b>[종료]</b> 버튼을 누르면 변경 내용을 시나리오로 저장한 뒤 <b>원본 복귀</b> 또는 <b>정식 예산 반영(직전 원본 자동 백업)</b>을 결정할 수 있습니다.</li>
          </ul>
        </div>
        <div class="actions sb-intro-actions">
          <label class="sb-chk-row"><input type="checkbox" id="sbSkipIntro" /> 다음부터 이 안내 보지 않기</label>
          <div class="bar-group">
            <button type="button" class="btn" id="sbIntroCancel">취소</button>
            <button type="button" class="btn primary" id="sbIntroStart">시뮬레이션 시작</button>
          </div>
        </div>
      </div>`;
      document.body.appendChild(ov);
      const releaseTrap = UI.trapFocus ? UI.trapFocus(ov) : () => {};
      const finish = ok => {
        const skip = !!ov.querySelector("#sbSkipIntro").checked;
        document.removeEventListener("keydown", onKey, true);
        releaseTrap();
        ov.remove();
        resolve(ok ? { ok: true, skip } : null);
      };
      const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); finish(false); } };
      document.addEventListener("keydown", onKey, true);
      ov.addEventListener("click", e => { if (e.target === ov) finish(false); });
      ov.querySelector("#sbIntroCancel").onclick = () => finish(false);
      ov.querySelector("#sbIntroStart").onclick = () => finish(true);
      ov.querySelector("#sbIntroStart").focus();
    });
  }

  function openSandboxExitModal(opts) {
    const { esc, UI, won } = PC;
    const { baseSum, draftSum, nextName, defaultNames } = opts;
    const fmtDiff = (d, goodPos, isPct) => {
      if (Math.abs(d) < (isPct ? 0.05 : 1)) return '<span class="muted">변화 없음</span>';
      const cls = (d > 0) === goodPos ? "up-good" : "up-bad";
      const sgn = d > 0 ? "+" : "-";
      return `<span class="${cls}">${sgn}${isPct ? `${Math.abs(d).toFixed(1)}%p` : won(Math.abs(d))}</span>`;
    };
    const dRev = PC.pyRound(draftSum.revenue - baseSum.revenue, 2);
    const dCost = PC.pyRound(draftSum.total_cost - baseSum.total_cost, 2);
    const dProf = PC.pyRound(draftSum.profit - baseSum.profit, 2);
    const dMarg = PC.pyRound(draftSum.margin_rate - baseSum.margin_rate, 2);
    return new Promise(resolve => {
      const ov = document.createElement("div");
      ov.className = "overlay";
      const dlId = "sbScNamesList";
      ov.innerHTML = `<div class="dialog wide" role="dialog" aria-modal="true" aria-labelledby="sbExitTitle">
        <h3 id="sbExitTitle">시뮬레이션 종료</h3>
        <p>직접 시뮬레이션(샌드박스)을 종료합니다. 아래 원본 대비 변화를 확인하고 저장 및 반영 방식을 선택하세요.</p>
        <div class="sb-modal-diff">
          <div class="sb-diff-card"><span class="lbl">계약 매출</span><span class="val">${won(draftSum.revenue)}</span><span class="sub">${fmtDiff(dRev, true, false)}</span></div>
          <div class="sb-diff-card"><span class="lbl">총 원가</span><span class="val">${won(draftSum.total_cost)}</span><span class="sub">${fmtDiff(dCost, false, false)}</span></div>
          <div class="sb-diff-card"><span class="lbl">예상 이익</span><span class="val">${won(draftSum.profit)}</span><span class="sub">${fmtDiff(dProf, true, false)}</span></div>
          <div class="sb-diff-card"><span class="lbl">예상 이익률</span><span class="val">${draftSum.revenue > 0 ? `${draftSum.margin_rate.toFixed(1)}%` : "-"}</span><span class="sub">${fmtDiff(dMarg, true, true)}</span></div>
        </div>
        <div class="form-grid">
          <div class="field"><label for="sbScName">시뮬레이션 시나리오 이름</label><input id="sbScName" type="text" list="${dlId}" value="${esc(nextName || "")}" placeholder="예: 샌드박스 안A" /><datalist id="${dlId}">${(defaultNames || []).map(n => `<option value="${esc(n)}"></option>`).join("")}</datalist></div>
          <div class="field"><label for="sbScMemo">메모 (선택)</label><input id="sbScMemo" type="text" placeholder="예: 외주 1명 조정 + 경비 10% 절감" /></div>
        </div>
        <div class="mt-8">
          <label class="sb-chk-row"><input type="checkbox" id="sbGoCmp" checked /> 종료 후 [시뮬레이션 &gt; 원가 비교 · 시나리오] 화면으로 이동</label>
        </div>
        <div class="sb-exit-actions">
          <button type="button" class="btn" id="sbKeep">계속 작업</button>
          <button type="button" class="btn sb-discard-btn" id="sbDiscard">저장 없이 폐기 (원본 복귀)</button>
          <button type="button" class="btn" id="sbSaveRevert">시나리오 저장 후 원본 복귀</button>
          <button type="button" class="btn primary" id="sbSaveAdopt">시나리오 저장 + 정식 예산 반영</button>
        </div>
      </div>`;
      document.body.appendChild(ov);
      const releaseTrap = UI.trapFocus ? UI.trapFocus(ov) : () => {};
      const finish = action => {
        const name = (ov.querySelector("#sbScName").value || "").trim();
        const memo = (ov.querySelector("#sbScMemo").value || "").trim();
        const goCmp = !!ov.querySelector("#sbGoCmp").checked;
        document.removeEventListener("keydown", onKey, true);
        releaseTrap();
        ov.remove();
        resolve(action ? { action, name, memo, goCmp } : null);
      };
      const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); finish(null); } };
      document.addEventListener("keydown", onKey, true);
      ov.addEventListener("click", e => { if (e.target === ov) finish(null); });
      ov.querySelector("#sbKeep").onclick = () => finish(null);
      ov.querySelector("#sbDiscard").onclick = () => finish("discard");
      ov.querySelector("#sbSaveRevert").onclick = () => finish("save_revert");
      ov.querySelector("#sbSaveAdopt").onclick = () => finish("save_adopt");
      ov.querySelector("#sbSaveRevert").focus();
    });
  }

  // 인비례 경비 [변경계획 불러오기]: 계정 · 달마다 지금 계획값 → MM 으로 다시 계산한 값, 고른 달만 반영
  //  pending = Calc.mmOverheadPending 결과. 돌려주는 값 = { "구분:계정": ["2026-03", …] } 또는 null(취소)
  function openMmPlanModal(pending) {
    const { esc, UI, won, pyRound } = PC;
    const amt = (v, cur) => (cur && cur !== "KRW" ? `${cur} ${pyRound(v, 2).toLocaleString("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : won(v));
    const sign = (v, cur) => `${v > 0 ? "+" : ""}${amt(v, cur)}`;
    return new Promise(resolve => {
      const ov = document.createElement("div");
      ov.className = "overlay";
      const groups = pending.map((g, gi) => `<tbody class="mmp-group">
          <tr class="mmp-acc"><td class="c"><input type="checkbox" class="mmp-acc-chk" data-g="${gi}" checked aria-label="${esc(g.account)} 모든 달"></td>
            <td class="l" colspan="3"><b>${esc(g.account)}</b> <span class="muted">${g.category === "mm_internal" ? "내부" : "외주"} · ${g.months.length}개월</span></td>
            <td class="num"><b>${sign(g.diff, g.currency)}</b></td></tr>
          ${g.months.map(r => `<tr><td class="c"><input type="checkbox" class="mmp-chk" data-g="${gi}" data-ym="${esc(r.ym)}" checked aria-label="${esc(g.account)} ${esc(r.ym)}"></td>
            <td class="c">${esc(r.ym.slice(2).replace("-", "."))}</td><td class="num">${amt(r.plan, g.currency)}</td><td class="num">${amt(r.auto, g.currency)}</td>
            <td class="num ${r.diff > 0 ? "up-bad" : "up-good"}">${sign(r.diff, g.currency)}</td></tr>`).join("")}
        </tbody>`).join("");
      ov.innerHTML = `<div class="dialog wide" role="dialog" aria-modal="true" aria-labelledby="mmpTitle">
        <h3 id="mmpTitle">인비례 경비 — 변경계획 불러오기</h3>
        <p class="muted fs-sm">인비례 경비는 처음 들어올 때의 금액(계획값)을 지킵니다. MM · 기준금액이 바뀌어 다시 계산한 값과 다른 달입니다. 반영할 달만 고르세요 — 이미 지난 달(실제로 쓴 금액)은 빼 두면 그대로 남습니다. 손으로 고친 달은 목록에 없습니다.</p>
        <label class="mmp-all"><input type="checkbox" id="mmpAll" checked> 모두 선택</label>
        <div class="tbl-wrap mmp-wrap"><table class="mmp-tbl">
          <thead><tr><th class="w-del"></th><th>달</th><th>지금 계획값</th><th>다시 계산한 값</th><th>차이</th></tr></thead>
          ${groups}
        </table></div>
        <div class="actions">
          <span class="muted fs-sm" id="mmpSum"></span>
          <button type="button" class="btn" id="mmpCancel">취소</button>
          <button type="button" class="btn primary" id="mmpOk">고른 달 반영</button>
        </div>
      </div>`;
      document.body.appendChild(ov);
      const releaseTrap = UI.trapFocus ? UI.trapFocus(ov) : () => {};
      const chks = () => [...ov.querySelectorAll(".mmp-chk")];
      const sync = () => {
        const all = chks(), on = all.filter(c => c.checked);
        ov.querySelectorAll(".mmp-acc-chk").forEach(a => {
          const mine = all.filter(c => c.dataset.g === a.dataset.g), n = mine.filter(c => c.checked).length;
          a.checked = n === mine.length; a.indeterminate = n > 0 && n < mine.length;
        });
        const allBox = ov.querySelector("#mmpAll");
        allBox.checked = on.length === all.length; allBox.indeterminate = on.length > 0 && on.length < all.length;
        let tot = 0;
        on.forEach(c => { const g = pending[+c.dataset.g], r = g.months.find(x => x.ym === c.dataset.ym); if (r && (!g.currency || g.currency === "KRW")) tot += r.diff; });
        ov.querySelector("#mmpSum").textContent = `${on.length}개월 선택 · 원화 차이 ${tot > 0 ? "+" : ""}${won(tot)}`;
        ov.querySelector("#mmpOk").disabled = !on.length;
      };
      ov.querySelectorAll(".mmp-chk").forEach(c => c.addEventListener("change", sync));
      ov.querySelectorAll(".mmp-acc-chk").forEach(a => a.addEventListener("change", () => { chks().filter(c => c.dataset.g === a.dataset.g).forEach(c => { c.checked = a.checked; }); sync(); }));
      ov.querySelector("#mmpAll").addEventListener("change", e => { chks().forEach(c => { c.checked = e.target.checked; }); sync(); });
      sync();
      const finish = val => { document.removeEventListener("keydown", onKey, true); releaseTrap(); ov.remove(); resolve(val); };
      const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); finish(null); } };
      document.addEventListener("keydown", onKey, true);
      ov.addEventListener("click", e => { if (e.target === ov) finish(null); });
      ov.querySelector("#mmpCancel").onclick = () => finish(null);
      ov.querySelector("#mmpOk").onclick = () => {
        const picks = {};
        chks().filter(c => c.checked).forEach(c => { const k = pending[+c.dataset.g].key; (picks[k] || (picks[k] = [])).push(c.dataset.ym); });
        finish(picks);
      };
      ov.querySelector("#mmpOk").focus();
    });
  }

  // 프로젝트 설정 가져오기: 묶음 · 방식을 고르면 바뀌는 것을 바로 보여 줌 → { groups, mode } 또는 null
  function openSettingsImportModal(project, src, o = {}) {
    const { esc, UI } = PC, SIO = PC.SettingsIO;
    const has = new Set(src.groups || SIO.GROUPS.map(g => g.id));
    const KIND = { add: ["ok", "추가"], change: ["warn", "변경"], remove: ["bad", "삭제"], keep: ["", "남김"] };
    return new Promise(resolve => {
      const ov = document.createElement("div");
      ov.className = "overlay";
      ov.innerHTML = `<div class="dialog wide" role="dialog" aria-modal="true" aria-labelledby="sioTitle">
        <h3 id="sioTitle">${esc(o.title || "프로젝트 설정 가져오기")}</h3>
        <p class="muted fs-sm">가져올 곳: <b>${esc(src.label || "")}</b> — 이미 넣은 인력은 자기 단가를 지키고, 단가가 바뀌면 [단가 불러오기] 알림이 나옵니다. 적용한 뒤 Ctrl+Z 로 되돌릴 수 있습니다.</p>
        ${(src.warnings || []).length ? `<div class="sio-warn"><b>읽으며 고친 칸 ${src.warnings.length}개</b><ul>${src.warnings.slice(0, 8).map(w => `<li>${esc(w)}</li>`).join("")}${src.warnings.length > 8 ? `<li>… 외 ${src.warnings.length - 8}개</li>` : ""}</ul></div>` : ""}
        <div class="sio-grid">
          <fieldset class="sio-box"><legend>가져올 묶음</legend>${SIO.GROUPS.map(g => `<label class="sio-opt${has.has(g.id) ? "" : " muted"}"><input type="checkbox" class="sio-g" value="${g.id}"${has.has(g.id) ? " checked" : " disabled"}><span><b>${esc(g.label)}</b><small>${esc(has.has(g.id) ? g.desc : "가져올 곳에 없음")}</small></span></label>`).join("")}</fieldset>
          <fieldset class="sio-box"><legend>방식</legend>${SIO.MODES.map(m => `<label class="sio-opt"><input type="radio" name="sioMode" value="${m.v}"${m.v === (o.mode || "add") ? " checked" : ""}><span><b>${esc(m.t)}</b><small>${esc(m.d)}</small></span></label>`).join("")}</fieldset>
        </div>
        <div class="sio-prev" id="sioPrev"></div>
        <div class="actions"><span class="muted fs-sm" id="sioSum"></span><button type="button" class="btn" id="sioCancel">취소</button><button type="button" class="btn primary" id="sioOk">적용</button></div>
      </div>`;
      document.body.appendChild(ov);
      const releaseTrap = UI.trapFocus ? UI.trapFocus(ov) : () => {};
      const pick = () => ({ groups: [...ov.querySelectorAll(".sio-g:checked")].map(c => c.value), mode: (ov.querySelector('input[name="sioMode"]:checked') || {}).value || "add" });
      const sync = () => {
        const r = SIO.importSettings(project, src.settings, pick()), ch = r.changes;
        const cnt = k => ch.filter(c => c.kind === k).length;
        ov.querySelector("#sioPrev").innerHTML = ch.length ? SIO.GROUPS.filter(g => ch.some(c => c.group === g.id)).map(g => `<div class="sio-pg"><b>${esc(g.label)}</b><ul>${ch.filter(c => c.group === g.id).map(c => `<li><span class="tag ${KIND[c.kind][0]}">${KIND[c.kind][1]}</span> ${esc(c.text)}</li>`).join("")}</ul></div>`).join("")
          : `<p class="muted">바뀌는 것이 없습니다.</p>`;
        ov.querySelector("#sioSum").textContent = `추가 ${cnt("add")} · 변경 ${cnt("change")} · 삭제 ${cnt("remove")}${cnt("keep") ? ` · 사용 중이라 남김 ${cnt("keep")}` : ""}`;
        ov.querySelector("#sioOk").disabled = !ch.some(c => c.kind !== "keep");
      };
      ov.querySelectorAll("input").forEach(i => i.addEventListener("change", sync));
      sync();
      const finish = val => { document.removeEventListener("keydown", onKey, true); releaseTrap(); ov.remove(); resolve(val); };
      const onKey = e => { if (e.key === "Escape") { e.stopPropagation(); finish(null); } };
      document.addEventListener("keydown", onKey, true);
      ov.addEventListener("click", e => { if (e.target === ov) finish(null); });
      ov.querySelector("#sioCancel").onclick = () => finish(null);
      ov.querySelector("#sioOk").onclick = () => finish(pick());
      ov.querySelector("#sioOk").focus();
    });
  }

  PC.AppModals = { openMmPlanModal, openSettingsImportModal, openRateOverrideModal, openFxEditor, openReviewChoiceModal, applyFxAmountToRow, openSandboxIntroModal, openSandboxExitModal };
})(typeof window !== "undefined" ? window : globalThis);
