# 자료 정의

프로젝트 파일의 숨은 시트 `State_JSON`(A열, 3만 자마다 다음 줄로 나눔)에 아래 JSON 이 들어간다. v4 는 A1 한 칸 — 읽을 때 둘 다 받음.
기준정보 파일 `master_rates.xlsx` 의 숨은 시트 `Master_JSON` 에는 `settings` 와 같은 모양이 들어간다.

## project
| 필드 | 뜻 |
|---|---|
| project_id · project_name · client_name · pm_name · sales_rep · description | 기본 정보 (ID 가 처음 저장할 때 파일 이름) |
| date_mode | `month`(YYYY-MM) / `date`(YYYY-MM-DD) — 화면 입력 단위만 바뀜, 계산은 월 단위 |
| start_date · end_date | 기간 (예전 자료의 start_ym · end_ym 도 읽음) |
| contract_revenue · target_hurdle_rate | 계약 매출(원) · 목표 이익률(%) |
| features | 사용 기능 (v1.7.0) `{ fx, sites, depts, vendorRateChange, costAdj, advDist }` — 켠 기능만 화면에 보임, **계산은 늘 자료대로**. 새 프로젝트는 모두 false, 샘플은 모두 true. 기능마다 쓰는 자료 건수는 `Model.featureUse` (fx: 원화가 아닌 항목 · 기본 통화 / sites: 근무지 2곳 이상 쓰인 줄 + 가중치 ≠ 100% / depts: 부서 2개 이상 쓰인 줄 · 부서 매출 / vendorRateChange: 변경 차수가 있는 외주업체 단가 / costAdj: 최종원가 보정(manual_final_cost)이 있는 외주 인력 / advDist: 회차별 · 매출 % · 직접원가 % 경비) — 0 이 아니면 끌 수 없음. `Model.normalize`: 없으면(예전 파일) fx 는 fx_enabled 를 따르고, 자료가 있는 기능은 켜기만 함 (켠 것은 `featureNote` 로 알림). 엑셀 01 정보 시트에 '사용 기능' 줄 |
| fx_enabled · base_currency · fx_rates | 외환 — fx_enabled 는 features.fx 와 늘 같음 (계산이 읽는 스위치) · 기본 통화 · 통화별 환율 |
| settings | 이 프로젝트 전용 기준정보 (아래) — 비어 있으면 폴더의 기준정보 |
| internal_labor[] | staff_id(인력ID `I-001` — 줄 하나, 한 번 정하면 그대로, 없거나 겹치면 `Model.ensureStaffIds` 가 다음 번호) · emp_id(사번 — 문자열, 프로젝트 · 연도가 바뀌어도 같은 사람. 비면 임시 ID `<project_id>-I01`, 같은 이름은 같은 값) · name · role(직접 입력) · area(영역, 마스터) · system(시스템) · dept(부서) · prop_role · prop_level(고객 제안 직무 · 등급 — 견적용 부가정보) · site(근무지, 마스터 목록) · tech_grade(기술등급 — 외주와 같은 목록) · grade(직급) · base_rate(비우면 등급 단가) · overhead_eligible(인비례 대상) · target_mm(총 MM — 달별 MM 을 고치면 그 합) · mm{YYYY-MM: MM} · replaces(대체 대상 — 외주와 같음) |
| external_labor[] | staff_id(인력ID `E-001`) · emp_id(사번/외부 ID, 선택 — 비면 임시 ID `<project_id>-E01`, 같은 이름 + 업체는 같은 값) · name · role · area · system · dept · prop_role · prop_level · site · vendor · grade · custom_rate(적용단가, 비우면 업체 · 등급 단가) · base_rate(단가표에 없을 때) · target_mm · mm{} · replaces(대체 대상 — 비교 기준 버전의 인력ID, "none" = 대체 아님, 없으면 자동 추정) |
| (인력 공통) rate_snapshot · rate_overridden · rate_override_memo | 단가 스냅샷 {base, chg1_ym, chg1_rate, chg2_ym, chg2_rate}(줄을 만들 때의 단가 — 기준정보를 바꿔도 그대로, [단가 불러오기]로 맞춤). rate_overridden = 개별단가(내부 · 외주 모두) — 단가 불러오기에서 기본으로 빠지고, 함께 맞추기를 고르면 표시 · 메모를 지움 |
| dept_revenue | 부서별 매출 {부서 이름: 원} — 사용 기능 '복수 부서'를 켜면 [부서별매출] 탭에서 입력 (매출 기준 `settings.dept_revenue_basis` 가 `manual` 일 때만 씀, `cost` · `mm` 이면 자동) |
| dept_common | 부서별 공통경비 {부서 이름: 원} — 공통경비 기준이 `manual`(직접 입력)일 때만 씀. 회차는 phases[i].dept_common |
| project_type | 보고서 양식용 프로젝트 Type |
| ot_cost | OT비용 (프로젝트 전체, 원) — 내부 인건비에 포함, 달에는 고르게 |
| materials[] | 재료비 {category(구분), content(내용), amount(원)} — 총 원가에 포함, 달에는 고르게 |
| versions[] | 버전(기준선): no · name(초기 계획 · 실계약 …) · memo · saved_at · data(그때의 프로젝트 자료 — versions 는 빼고) |
| change_notes | 버전 비교 [인력 변경]의 변경 사유 — { 인력ID: 한 줄 } (빈 값은 지움). 버전을 저장하면 그 버전의 data 에도 함께 |
| general_expenses[] · custom_costs[] | name · dept(비우면 공통) · dist_mode(`equal_total` 총액 균등 / `fill_all` 매달 같은 금액 / `manual` 달마다 / `by_phase` 회차별 금액) · total_input · unit_input · monthly{} · phase_amounts[](by_phase — 회차 순서의 금액, 회차를 지우면 같은 칸도 지움) · memo |
| contract_type | 분할계약 구분 (v1.13.0, 프로젝트 하나 — 회차마다 고르지 않음): `advance` 선투자(자사 선행투자 · 계약 전, 기본) · `contract` 고객 분할계약. 없거나 다른 값이면 `advance`. 계산에는 쓰지 않음 — 화면 · 사업검토서 회차 시트 이름(「선투자 n차」 · 「분할계약 n차」) · 종합보고서 · 작업용 사업검토서(사업개요 `분할계약 구분`)의 표시. Prism 은 선투자 회차를 인식 이익 0 으로 봄 |
| phases[] (최대 5) | title · start_ym · end_ym(계산은 월) · start_date · end_date(date_mode 가 `date` 일 때 입력 — 고치면 월도 맞춤) · end_share(0~1, 다음 회차가 같은 달에 시작할 때 그 달의 이 회차 몫 — 비우면 예전처럼 두 회차 모두 그 달 전체. 뒤 회차 화면의 '시작 달 몫'은 1 − 이 값으로 보여 주고 따로 저장하지 않음. 마지막 회차가 프로젝트 끝 달보다 앞선 달에 끝나면 그 달의 몫 — 나머지는 미배정) · revenue · override_cost(비우면 기간 원가 합) · dept_revenue{부서: 원}(회차 × 부서 매출) |
| estimate | estimate_no · estimate_date · note · applied_to_revenue · labor[{role, level, site, mm(견적 MM), unit_price(비우면 제안 단가), memo}] · items[{item_name, spec, qty, unit_price, no_discount, memo}] (SW · HW 등) · discount_rate · discount2_rate(%, 공통 기본값) · stage_rates{pr|purchase: {근무지 또는 `-`(근무지 없음) · `_items`(할인 항목): %}}(단계 할인율 — 비우면 근무지 견적 할인율, 그다음 공통 할인율. 최초 견적은 할인 없음) · round_unit(절사 단위, 1 = 안 함) |

## settings
internal_grades[{grade, rate, chg1_ym, chg1_rate, chg2_ym, chg2_rate}] · external_grades["특급", …] · vendor_rates[{vendor, grade, rate, chg1_ym, chg1_rate, chg2_ym, chg2_rate}] · external_rates{"업체|등급": 단가}(예전 형식) ·
areas["PMO", …](영역) · work_sites["본사", …](근무지) · systems[](시스템, 프로젝트 전용) · proposal_levels["Lvl1", …] · proposal_roles[{role, rates{등급: 원/MM}, off[등급]}](고객 제안 직무 × 등급 단가, off = 그 직무에서 쓰지 않는 등급 — 프로젝트 설정) · site_rate_factors{근무지: %}(제안 단가 가중치) · site_discount_rates{근무지: %}(견적 할인율 — 견적 PR단계 · 구매 단계 근무지 할인율의 기본값, 프로젝트 전용) · master_version{name, date} · approvers[5](보고서 결재자 이름: 기안(PM) · 검토 · 사업팀장 · 영업팀장 · 본부장) · departments["SI사업부", …](부서 — 사용 기능 '복수 부서'를 켜면 부서 화면, 이름에 '.' 대신 '·') · dept_common_basis(`cost` 직접 원가 비율 / `mm` / `revenue` / `equal` / `manual` 직접 입력 — 공통경비 나누는 기준) · dept_revenue_basis(`cost` 직접 원가 비율 / `mm` / `manual` 직접 입력 — 부서 매출 나누는 기준, 예전 파일은 부서 매출이 있으면 manual) ·
expense_accounts[{account, category, unit_amount, desc}] — category: `general` 일반경비 · `custom` 기타경비 · `mm_internal` 인비례(내부) · `mm_external` 인비례(외주), unit_amount = 인비례 기준금액(원/MM)
- 예전 internal_overhead_ratio · external_overhead_ratio(인건비의 %)는 더 쓰지 않음 — 열 때 알리고, 저장할 때 지움
- **단가변경** (내부 직급 · 외주업체 단가 같은 모양, 최대 2번): chg1_ym · chg1_rate(1차 변경월 YYYY-MM · 단가), chg2_ym · chg2_rate(2차). 1차는 달 · 단가가 모두 있어야 쓰고, 2차는 1차가 있고 1차보다 뒤일 때만 (`Calc.rateSteps`). 변경월만 있고 단가가 비면 변경 없음
  - 예전(v1.0.12 까지) settings.raise_month(MM, 모든 직급 같음) + internal_grades[].raise_rate → 직급마다 chg1_ym(기간 안에서 그 MM 이 처음 오는 달, 없으면 시작 뒤 처음 오는 그 달) · chg1_rate, vendor_rates[].raise_ym · raise_rate → chg1_ym · chg1_rate. 열 때 바꾸고(`Model.normalize` → migrateRateSteps) 예전 필드는 지움

- 마스터(master_rates.xlsx) = settings 의 목록만 (Model.masterOf): 금액(internal_grades 의 단가 · 단가변경, proposal_roles.rates, expense_accounts.unit_amount)과 프로젝트 전용(vendor_rates · external_rates · systems · dept_common_basis, 예전 raise_month)은 뺌. 프로젝트에 반영 = Model.mergeMaster (마스터에만 있는 항목을 더함, 경비 계정의 구분 · 설명은 마스터대로, 금액은 그대로)

## 계산 (static/js/core/calc.js)
- 내부 인건비 = MM × 그 달 단가, 외주 인건비 = MM × 그 달 단가
- 내부 그 달 단가 = 매입단가(base_rate, 비우면 직급 단가) → 직급의 1차 변경월부터 1차 단가 → 2차 변경월부터 2차 단가 (매입단가를 넣은 사람도 — `Calc.resolveInternalRate`)
- 분할계약(phases) = 회차 원가(cost — 별도 원가가 있으면 그 값, calc_cost 는 계산값)와 그 기간의 internal_labor · external_labor · expense(일반 + 인비례 + 기타)
  - 경계 달(`Calc.phaseSplit`): 회차 i 의 끝 달 = 회차 i+1 의 시작 달이고 end_share 가 있으면 그 달의 모든 원가 · MM 을 나눔 — 금액은 앞 회차 몫을 원 단위로 반올림하고 나머지를 뒤 회차에, MM 은 소수 2자리. 회차 원가 · 부서별 회차 손익 · 회차 원가 구성(phaseMatrix) · 투입현황 회차 축이 같은 몫을 씀. 기본 몫은 끝나는 날 ÷ 그 달 날수(`Calc.defaultEndShare`, 3/10 → 0.32). 마지막 회차의 끝 달 몫은 `phaseSplit(phases, 프로젝트 끝 달)` 이 `{ s, i, last: true }` 로 두고, 나머지는 어느 회차에도 넣지 않음(잔액 열 · 투입현황 "미배정")
  - 회차별 금액 경비(by_phase): 회차 금액을 그 회차 달에 똑같이 나누고(경계 달은 두 회차 몫을 더함), 회차 원가에는 입력한 금액 그대로 (경계 몫 비율을 쓰지 않음)
  - 점검(`Calc.phaseCheck`): 겹침 · 한 달에 경계 둘 이상 · 경계 몫 미입력 · 빈 달 · 일자 틈 · 일자 겹침
- 부서별 손익(Calc.deptSummary) = 인건비 · 인비례(계정마다 그 사람 MM × 기준금액)는 인력의 dept, 일반 · 기타경비는 항목의 dept(비거나 목록에 없으면 공통 → dept_common_basis 로 나눔), 매출은 dept_revenue(회차는 phases[i].dept_revenue — Calc.phaseDeptSummary). 인비례 · 공통경비는 달마다 나눠 더함(회차 합 = 전체). 회차에 별도 원가가 있으면 부서 비율대로 맞춤. 부서를 고르지 않은 인력은 '(미지정)' 줄. 끝수는 가장 큰 부서에 → 합계 = 통합
- 기준정보 순서(Calc.rankOf · orderRows) = 목록에 있는 값은 그 순서, 없는 값은 뒤, 빈 값은 맨 뒤. 투입 현황 · 원가 구성 경비 항목 · [기준정보 순서로] 줄 세우기에 씀
- 외주 그 달 단가 = 적용단가(비우면 업체 · 등급 단가) → 업체 · 등급의 1차 · 2차 변경월부터 그 단가
- 단가 변경 표시(`Calc.rateChange`) = 투입한 첫 달의 단가(first)와 그 뒤 바뀐 단가들(steps: 달 · 단가 · 그 단가의 MM) — 인력 표 매입단가 칸 · 사업검토서 `_단가변경`
- 사번별 보기(`Calc.byEmp`) = 같은 사번/ID 의 줄(승진으로 나눈 줄 · 외주 한 사람의 여러 업무)을 한 사람으로: 직급(업체 · 등급) · 역할 · 기간별 줄, 달별 MM · 금액 합, 한 달 MM 합이 1 을 넘는 달(over) — 읽기 전용 화면
- 버전 비교(Calc.compareVersions) = 두 계산 결과의 요약(매출 · 인건비 · 경비 · 기타경비 · 총 원가 · 이익 · 이익률 · MM)과 사람별(내부/외주 + 이름) MM · 인건비 차이
- 예전 자료 변환(Model.normalize): 사람별 승진(promotions, v4) · 인상(rate_changes, v0.9.1)은 지움(열 때 Model.legacyNote 로 알림), 외주 rate_changes 는 그 업체 · 등급 단가의 인상(비어 있을 때), settings.default_promotion_month 지움, target_mm = 달별 MM 합
- 인비례 경비 = 계정마다 인비례 대상 인력(내부 · 외주 모두 `overhead_eligible` — 내부는 체크한 사람, 외주는 끄지 않은 사람)의 MM 합 × 기준금액, 달마다. 수기 · 고정값 없음 (예전 `mm_overhead_overrides` · `mm_overhead_fixed` 는 열 때 `Model.legacyNote` 로 알리고 지움)
- 원가 구성(summary.composition) = internal_labor · external_labor · expense(일반경비 이름별 + 인비례 계정별) · custom_cost(기타경비 이름별)의 금액 · 총 원가 대비 비중
- 투입 현황(Calc.staffStats) = 인력 계획을 area · grade · role · vendor · kind 로 묶은 인원 · 달별 MM · 인건비 (months 를 주면 그 달만 — 분할계약 기간)
- 이익률 = (매출 − 총 원가) ÷ 매출 × 100. 반올림은 파이썬 round(…, 2) 와 같음 (한가운데는 짝수 쪽)
- 견적: 인건비 = 견적 MM × (직접 넣은 단가 또는 제안 직무 × 등급 단가), 기타 항목 = 수량 × 단가 → 합계 − 할인(합계 × 할인율) → 절사(절사 단위 아래 버림) = 견적 금액 (부가세는 넣지 않음). 인력 계획에서 가져오기 = Calc.estimateFromPlan (제안 직무 · 등급별 MM 합)

## 통합용 시트 (프로젝트 파일, 형식 버전 1.6 — `Workbook.SCHEMA`)
여러 프로젝트를 모아 보는 프로그램이 쌓아 쓰도록 저장 · [엑셀 내보내기] 때마다 다시 만드는 시트. **읽을 때는 쓰지 않는다**(다시 불러오기는 `State_JSON`).
값은 calc 결과를 옮겨 적기만 함. 모든 표의 첫 열 = 프로젝트 ID, 한 줄 = 한 건(세로로 긴 표). 열 이름 · 순서를 바꾸면 `SCHEMA` 를 올린다.

| 시트 | 열 |
|---|---|
| `00_Export_Meta` | key · value: format(`PMHubCost.Project`) · schema_version · app_version · exported_at · project_id · master_name · master_date · currency(KRW) · fx_enabled · scenarios_count · mm_unit · first_month · last_month, 시트 설명 |
| `11_Summary` | 프로젝트ID · 프로젝트명 · 고객사 · 사업유형 · PM · 영업대표 · 시작월 · 종료월 · 개월수 · 계약매출 · 총원가 · 이익 · 이익률(%) · 허들(%) · 허들대비(%p) · 허들충족 · 내부인건비 · OT비용 · 외주인건비 · 재료비 · 일반경비 · 인비례(내부) · 인비례(외주) · 기타경비 · 내부MM · 외주MM · 내부인원 · 외주인원 · 견적금액 · 회차수 · 버전수 · 최근버전 · 최근버전일시 · 최소내부비율(%) · 내부인력비율(%) · 내부비율충족 · PR할인율(%) · 구매할인율(%) · 비할인고정비 · 기준정보이름 · 기준정보일자 · 부서 · 저장일시 · 외화사용 · 기준통화 · 시나리오수 |
| `12_Ref_Master` | 프로젝트ID · 기준정보이름 · 구분 · 이름 · 등급/세부 · 단가 · 1차변경월 · 1차단가 · 2차변경월 · 2차단가 · 순서 · 비고 (12열). 변경은 계산에 쓰는 것만 (`Calc.rateSteps` — 변경월만 있고 단가가 빈 것은 뺌). 구분: 내부직급(이름=직급) · 기술등급 · 외주업체단가(이름=업체, 등급/세부=등급) · 제안단가(직무 × 등급) · 부서 · 영역 · 시스템 · 근무지 · 경비계정(등급/세부=분류, 단가=인비례 기준금액, 비고=설명) |
| `13_Staff_Monthly` | 프로젝트ID · 인력ID · 사번/ID(텍스트) · 연월 · 내부/외주 · 성명 · 역할 · 영역 · 시스템 · 부서 · 근무지 · 제안직무 · 제안등급 · 직급(내부) · 기술등급(내부 tech_grade, 외주 grade) · 외주업체 · MM · 단가(그 달 적용) · 금액 · 통화 · 수기월액(외주 월 금액을 직접 넣은 달 Y) · 인비례대상(Y/N — 내부는 [인비례] 체크한 사람, 외주는 체크를 끄지 않은 사람. 인력 한 줄의 값이라 달마다 같음) (22열). MM · 금액이 모두 0 인 달은 뺌. 프로젝트ID + 인력ID = 인력 한 줄 (같은 이름 · 같은 사람 두 줄도 구분), 사번/ID = 같은 사람 (승진으로 나뉜 줄 · 다른 프로젝트) |
| `14_Cost_Monthly` | 프로젝트ID · 연월 · 원가구분(내부인건비 · OT비용 · 외주인건비 · 인비례(내부) · 인비례(외주) · 재료비 · 일반경비 · 기타경비) · 항목(성명 · 계정 · 경비 이름) · 인력ID(인건비 줄만) · 부서 · 금액. 0 은 뺌, 모두 더하면 총 원가 |
| `15_Dept_PnL` | `Calc.deptSummary` 의 행: 프로젝트ID · 부서 · 매출 · 내부인건비 · 외주인건비 · 인비례경비 · 경비 · 공통경비배분 · 원가 · 이익 · 이익률(%) · MM · 인원 |

형식 버전 이력: 1.0 (v1.0.7) → 1.1 (v1.0.8): `13_Staff_Monthly` 둘째 열 · `14_Cost_Monthly` 다섯째 열에 인력ID → 1.2 (v1.0.11): `13_Staff_Monthly` 셋째 열 사번/ID (19열), `03_Internal_Labor` 맨 끝 「사번」 · `04_External_Labor` 맨 끝 「사번/ID」 (v4 열 위치는 그대로), `00_Export_Meta` 의 `emp_id_rule` → 1.3 (v1.0.13): `12_Ref_Master` 의 인상단가 · 인상월(2열)이 1차변경월 · 1차단가 · 2차변경월 · 2차단가(4열)로 — 내부 직급의 변경월이 MM 이 아니라 YYYY-MM → 1.5 (v1.1.0): `00_Export_Meta` 에 currency · fx_enabled · scenarios_count, `11_Summary` 에 외화사용 · 기준통화 · 시나리오수, `13_Staff_Monthly` 끝에 통화 · 수기월액 (21열) → 1.6 (v1.7.1): `13_Staff_Monthly` 맨 끝에 인비례대상 (22열) — 연계 프로그램(Prism)이 인비례 제외를 정확히 계산하도록.
- 임시 사번/ID: `<project_id>-I01` · `<project_id>-E01` (프로젝트 ID 가 앞부분과 같고 뒤가 I/E + 두 자리 이상 숫자) — 다른 프로젝트와 겹치지 않음. 통합할 때 프로젝트 사이에 같은 사람으로 묶지 않음
- 예전 파일(사번 없음)은 열 때 임시 ID 를 채움 (열기만 해서는 '저장 안 됨' 아님), 저장하면 통합 시트가 지금 형식(1.3)으로 다시 만들어짐

## 기준정보 이름 (settings.master_version)
- 프로젝트는 자기 settings(그때 단가)로 계산하고, 파일을 열거나 올려도 폴더 마스터는 바뀌지 않는다
- 열 때 프로젝트의 기준정보 이름 · 날짜가 폴더 마스터와 다르면 한 줄 알림 (`Model.masterGap`)
- [마스터를 이 프로젝트에 반영]은 이름 · 날짜를 바꾸지 않음 (프로젝트에 없을 때만 마스터 것)
- [이 목록을 마스터로 저장]은 프로젝트 쪽 날짜가 마스터보다 이르면 한 번 더 확인

## 설정 파일 (`projects/<project_id>_설정.xlsx` — `SettingsIO`)
- 프로젝트 settings 를 묶음별 시트로 (`SettingsIO.SHEETS` · `sheets` · `fromWorkbook`), 머리 시트에 프로젝트 ID · 이름 · 프로그램 버전 · 저장 시각. 이름이 `_설정.xlsx` 로 끝나면 프로젝트 목록에서 뺌 (`Store.SETTINGS_RE`)
- 가져오기 `SettingsIO.importSettings(project, 설정, { groups, mode })` — mode: `add`(없는 것만 더함) · `overwrite`(같은 이름은 바꾸고 더함) · `replace`(묶음 통째로, 단 인력 · 견적에서 쓰는 이름은 남김). 프로젝트 파일도 출처가 될 수 있음(State_Master 의 settings)
- 저장할 때 같은 이름의 설정 파일이 있으면 `backups/` 로 먼저 복사

## 파일 압축 (v1.8.3)
- 저장하는 엑셀은 zip 압축(DEFLATE — 브라우저 내장 `CompressionStream`, 외부 라이브러리 없음). 1KB 미만 · 줄지 않는 부분은 압축 없이(STORE). 시트 이름 · 열 · 내용은 그대로
- 읽기는 압축 · 비압축 모두 — 예전(v1.8.2 까지) 파일 · v4 파일 · Excel 이 다시 저장한 파일 그대로 열림
- 차세대 규모(500명 · 36개월) 파일 28MB → 1.4MB

## 폴더의 보관 위치
- `backups/renamed/<예전 파일>_<시각>.xlsx` — 프로젝트 ID 를 바꾸며 [파일 이름도 바꾸기]를 고르고 저장했을 때의 예전 파일 (`Store.retireFile`)

## 인력 표의 목록에 없는 값
- `Model.unknownRefs(project)` 가 내부 · 외주 인력의 영역 · 시스템 · 부서 · 근무지 · 기술등급 · 직급 · 협력사 · 제안 직무 · 제안 등급 중 기준정보 목록에 없는 값을 찾음. 저장 전에 `Model.fixUnknownRefs(project, refs, "blank" | "add")` — add 는 이름만 있는 목록에 더하고 단가가 따르는 목록(직급 · 협력사 · 제안 직무)은 비움

## 작업용 사업검토서 (`static/js/report/working.js` — `PC.Working`)
- 숨김 시트 `_정보`: `format` = `PMHubCost.WorkingReview`, `schema` 1, `project_id`, `file`, `stamp`(내려받을 때 프로젝트 파일의 저장 시각), `app_version`, `downloaded_at`, `date_mode`, `months`(쉼표로 이은 달), `phases`
- 읽기(`read`)는 시트 이름과 머리글 이름으로 — 원가상세 `인력ID` · 경비/분할계약_경비 `경비ID` · 분할계약 `회차` 가 첫 칸인 줄이 머리글, `YYYY-MM` 머리글이 달 열(같은 달이 두 번이면 앞의 것 = MM 입력), "합계" 줄에서 멈춤
- 줄 찾기: 인력 = `staff_id`(I-001 · E-001), 경비 = `G01`(일반경비 순서) · `C01`(기타경비 순서). ID 가 빈 줄 = 새로 더함, 파일에 없는 줄 = 삭제
- 반영(`plan`): 사람 정보 · 달별 MM(`target_mm` 다시 합산) · 단가(바뀌면 `rate_snapshot` + `rate_overridden`), 경비 달별 금액(바뀌면 `dist_mode` manual) · 회차 금액(바뀌면 by_phase + `phase_amounts`), 회차(제목 · 기간 · `end_share` · 매출 · 별도 원가), 개요(이름 · 고객사 · PM · 영업대표 · 기간 · 계약 매출)
- 작업용 사업검토서의 인비례: 원가상세 `인비례`(Y/N) · `인비례 키`(수식 — 내부Y/외주Y), 경비 시트 아래 인비례 표(계정 · 대상 · 기준금액 · 달별 수식 = 기준금액 × SUMIF(인비례 키, 달 MM)). 올리면 사람의 `overhead_eligible` 과 계정 `unit_amount`(이 프로젝트 기준정보)를 반영
