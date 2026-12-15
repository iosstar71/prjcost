# IOSTAR-PM Prism — IOSTAR-PM 제품군 표준 · Cost 연동 약속 (다른 AI 작업용 참조 문서)

> **이 문서를 받은 AI 에게**
> - Prism 을 고치거나 기능을 더할 때 **먼저 이 문서를 끝까지 읽고** 규칙을 지키세요.
> - 이 문서만으로 작업할 수 있게 썼습니다. Cost · SimpleL 소스는 볼 수 없다고 가정합니다. 필요한 값(색 · 시트 열 이름)은 모두 아래에 있습니다.
> - **반드시** = 어기면 안 됨, **권장** = 이유가 있으면 달리 해도 됨.
> - 규칙과 사용자의 지시가 다르면 **사용자의 지시**를 따르고, 어긋나는 점을 한 줄로 알리세요.
> - 이 문서의 내용이 Prism 코드와 다르면 코드를 바로 바꾸지 말고, 다른 점을 사용자에게 알린 뒤 정하게 하세요.
>
> 기준: IOSTAR-PM Cost v1.13.1 · SimpleL v1.9.21 (2026-12) / Prism 확인본: **v0.23.1** (저장소 `iosstar71/iostar-pm-prism`, 2026-12-15 갱신)
> Prism 쪽 원본 규칙은 Prism 저장소의 `CLAUDE.md` · `docs/ROADMAP_1.0.md` 입니다. **Cost 와의 연동은 §6A 가 최신 약속**이고, §2 · §3 · §8 · §11 의 '맞출 모양' 중 Prism 이 다르게 정한 것은 §11 에 적었습니다.

---

## 0. 제품군과 Prism 의 위치

| 제품 | 구조 유형 | 자료 | 테마 |
|---|---|---|---|
| SimpleL · Workgroup (IOSTAR-PM) | **A형** — 모듈이 많은 큰 프로그램 | JSON | Light · Dark · **Pop** |
| **Cost** (IOSTAR-PM Cost) | **B형** — 작은 단일 화면 프로그램 | 엑셀(xlsx) | Light · Dark |
| **Prism** (IOSTAR-PM Prism) | **B형** (Cost 와 같은 틀) | 엑셀 · CSV 를 읽어 분석 | Light · Dark |

- Prism 은 **Cost 가 저장한 프로젝트 엑셀을 모아 분석**하는 연계 프로그램입니다. 그래서 Cost 와 **겉모습(테마 · 꾸밈)** 과 **자료 형식(§6)** 을 반드시 맞춥니다.
- **Pop 테마는 SimpleL 계열의 고유 테마입니다. Prism 에 넣지 않습니다.** Prism 의 테마는 Light · Dark 두 가지뿐입니다.
- 규칙은 두 층입니다: **1층 = 제품군 공통**(§1 · §4 · §7~§10), **2층 = B형 구조**(§2 · §3 · §5).

---

## 1. 제품군 공통 — 동작 · 보안

| | 규칙 |
|---|---|
| **반드시** | 서버 없이 브라우저만으로 동작. `index.html` 을 더블클릭(file://)해도 열림 |
| **반드시** | 인터넷 없이 동작 (보안 PC). CDN · 외부 글꼴 · 외부 API 호출 금지 |
| **반드시** | 외부 라이브러리는 `vendor/<이름>/` 에 파일로 두고 `legal/THIRD_PARTY_NOTICES.txt` 에 라이선스를 적음 (Prism 의 ECharts 가 이 경우). 새 라이브러리는 사용자 허락을 받은 뒤에만 |
| **반드시** | `index.html` 머리에 아래 보안 정책(CSP)을 그대로 넣음 — **Prism v0.9.10 에는 없음 → 넣어야 함** |
| **반드시** | 글꼴은 Pretendard 한 가지 (`fonts/` 의 부분 글꼴 woff2 + 라이선스 파일). 숫자는 `font-variant-numeric: tabular-nums` |

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self' blob:; frame-src 'self' blob:" />
```

- CSP 를 넣으면 **인라인 `<script>` · `onclick=""` 속성 · `eval` · `new Function`** 이 막힙니다. 모두 `.js` 파일과 `addEventListener` 로 옮기세요. ECharts 는 CSP 아래에서 동작합니다 (Canvas 렌더러).

---

## 2. B형 구조 — 폴더

Cost 의 지금 틀입니다. Prism 은 아래 **목표 틀**로 차례로 옮깁니다 (한 번에 옮기지 않아도 됨 — §11 순서).

```
index.html
conf/app.ini                 이름 · 버전 · 기본 테마 (배포 묶음에는 안 들어감)
static/css/                  base.css · themes.css · layout.css  (3개만)
static/fonts/                Pretendard 부분 글꼴 + 라이선스
static/img/                  로고 · 그림
static/vendor/echarts/       외부 라이브러리 (Prism 만)
static/js/config/            app-config.js — conf/app.ini 로 자동 생성, 직접 고치지 않음
static/js/common/            공통 도구 (숫자 · 이스케이프 · 알림 창 · 아이콘 · 테마 복원)
static/js/core/              계산 · 엑셀 읽기 · 자료 모델 (화면 없는 코드)
static/js/views/             화면 (HTML 문자열을 만들기만, 상태를 바꾸지 않음)
static/js/app/               흐름 · 상태 · 처리기 · 저장 · 전용 창
manual/index.html, img/      사용자 매뉴얼 (머리줄 ? 단추로 엶)
docs/                        DATA_MODEL.md · HANDOFF.md · 이 문서
tools/                       app_config.py · make_release.py · make_manual_shots.js
tools/tests/                 load.js · unit/ · e2e/ · fixtures/
CLAUDE.md (또는 AGENTS.md)   작업 규칙 + "무엇 → 어디" 위치 지도
legal/THIRD_PARTY_NOTICES.txt       제3자 라이선스 고지 (제품군 공통 위치)
RELEASE_NOTES.md · README.txt
```

| | 규칙 |
|---|---|
| **반드시** | 계산 · 자료(core)와 화면(views)을 나눔. views 는 HTML 만 돌려주고 상태를 바꾸지 않음 |
| **반드시** | 작업 규칙 파일(`CLAUDE.md` 또는 `AGENTS.md`)에 위치 지도를 두고, 파일을 옮기면 함께 고침 |
| 권장 | 한 파일 1,000줄을 넘으면 기능 단위로 나눔 |

## 3. B형 구조 — 자바스크립트

| | 규칙 |
|---|---|
| **반드시** | ES 모듈(`import`/`export`) 금지 — file:// 에서 막힘. 일반 `<script src>` 로 불러옴 |
| **반드시** | 파일 하나 = 즉시 실행 함수. 엄격 모드 |
| **반드시** | **전역 이름은 하나만**: Prism 은 `Prism` (v0.19 에서 정함 — 처음 안의 `PR` 대신. Cost 엔진은 `PC` 그대로). 처음 안: 파일마다 `PR.이름` 에 붙임 (`PR.Config` · `PR.Store` · `PR.Ui` · `PR.Views.dashboard` …). 지금의 `window.PrismXxx` · `var PrismXxx` 여러 개를 차례로 옮김 |
| **반드시** | Node 시험에서도 불러오도록 `module.exports` 를 둠. 시험의 불러오기는 `tools/tests/load.js` 한 곳 |
| **반드시** | 이벤트는 앱 파일 한 곳에서 문서 전체 위임으로 받음. 화면 HTML 은 속성만: 단추 · 체크 `data-act="처리기" data-args='["JSON 배열"]'`, 입력칸 `data-bind="상태.경로" data-type="num|text|…"` |
| **반드시** | 상태는 `S`, 처리기는 `A` (`A[이름](...args)`). 바꾸기 전에 되돌리기 기록 → 바꾸고 → `render()` |
| **반드시** | 숫자는 `num()` (빈 값 · 문자 → 0, 쉼표 허용), 빈 값 확인 `isBlank()`, 화면 문자열은 반드시 `esc()` 로 이스케이프 (엑셀에서 읽은 글자도) |
| **반드시** | 반올림은 파이썬 `round` 와 같은 은행가 반올림(`pyRound`) — Cost 와 금액이 한 원까지 같아야 함 |

```js
// 파일 틀 (예: static/js/core/olap.js)
(function (root) {
  "use strict";
  const PR = root.PR = root.PR || {};
  function build(rows, dims) { /* … */ }
  PR.Olap = { build };
  if (typeof module !== "undefined" && module.exports) module.exports = PR.Olap;
})(typeof window !== "undefined" ? window : globalThis);
```

```html
<!-- 화면: 속성만, 처리는 app 한 곳 -->
<button type="button" class="btn primary" data-act="ingestFiles" data-args='[]'><i data-icon="upload"></i>파일 올리기</button>
<input data-bind="filter.minMargin" data-type="num">
```

---

## 4. 제품군 공통 — 화면 · UI

| | 규칙 |
|---|---|
| **반드시** | 브라우저 `alert` · `confirm` · `prompt` 금지 (덮어쓰기도 금지). 자체 창을 씀: 알림 `toast(문구, "ok"\|"error"\|"warn"\|"info")`, 확인 `confirm(제목, 문구, 확인단추, 위험여부) → Promise<boolean>`, 고르기 `choose(제목, 문구, [{id, label, cls}]) → Promise<id>`, 입력 `form(제목, 문구, [칸], 확인단추) → Promise<값\|null>` |
| **반드시** | 알림은 한 번에 하나(새 알림이 앞 알림을 바꿈), 줄바꿈 허용. 오류는 `role="alert"` |
| **반드시** | 전용 창: 포커스를 창 안에 가둠, Esc = 취소, Enter = 확인, 바깥 누르면 취소 |
| **반드시** | 아이콘은 선 아이콘(SVG, 24×24 viewBox, stroke 2, `currentColor`) — **이모지 금지**. HTML 은 `<i data-icon="이름">`, 코드는 `icon(이름)` |
| **반드시** | 단축키: Ctrl+S 저장(저장이 있으면), Ctrl+Z / Ctrl+Y 되돌리기 · 다시, Esc 창 닫기 |
| **반드시** | 큰 표 · 큰 파일: 읽는 동안 진행 표시, 한계(행 수 · 칸 수)는 설정 한 곳(`PR.Config.LIMITS`)에서 |
| 권장 | 표는 엑셀처럼: 방향키 이동 · 붙여넣기(TSV) · 머리글 고정 · 열 너비 끌기 |

## 5. B형 — 꾸밈 (CSS)

| | 규칙 |
|---|---|
| **반드시** | CSS 파일 3개: `base.css` · `themes.css` · `layout.css` |
| **반드시** | 레이어 순서를 Cost 와 같게: `base.css` 첫 줄 `@layer base, layout, theme, grid, state;` (Prism 의 `components` → `layout`, `utils` → `state` 로 합침) |
| **반드시** | **색은 `themes.css` 의 변수만** (§7 이름). `#fff` · `rgb()` 같은 고정 색 금지 — 차트 색도 변수에서 읽음 (`getComputedStyle(document.documentElement).getPropertyValue("--c1")`) |
| **반드시** | 새 코드에 인라인 `style=""` · `!important` 금지 → `layout.css` 의 클래스 |
| **반드시** | 크기 · 둥글기 · 그림자 · 겹침 순서도 변수 (`--fs-sm` · `--radius` · `--shadow` · `--z-modal` …) |
| **반드시** | `@media print` — Dark 여도 흰 바탕 · 검은 글자로 인쇄 |
| 권장 | 클래스 이름을 Cost 와 같게: `btn` · `btn primary` · `btn sm` · `btn ghost` · `tag ok\|warn\|bad` · `card` · `sub-card` · `seg` · `muted` · `fs-sm` · `mt` · `num`(숫자 오른쪽 정렬) |

---

## 6A. Cost ↔ Prism 연동 약속 (2026-12, Prism v0.20 ~ 0.23 에서 사용자와 정함) — **가장 중요**

| | 약속 |
|---|---|
| **반드시** | **계산은 Cost 엔진 하나.** Prism 은 Cost 의 `static/js` 파일 8개(`common/util.js` · `core/xlsx.js` · `model.js` · `calc.js` · `calc-sim.js` · `workbook.js` · `formula.js` · `report/working.js`)를 `prism/vendor/cost/` 로 **그대로 복사**해 씀 (Prism `tools/sync_cost_engine.py`, 고치지 않음). 같은 자료면 Cost 와 Prism 의 원가 · 이익률이 같음 — Prism 계약 시험(`tools/tests/contract_cost.js`) |
| **반드시** | Cost 는 위 8개 파일의 **바깥 사용법**(함수 이름 · 인자 · 돌려주는 모양)을 바꾸면 `RELEASE_NOTES.md` 에 적음. Prism 은 다음 동기화 때 계약 시험으로 확인 |
| **반드시** | **Prism 은 Cost 파일을 쓰지 않음.** Prism 에서 바꾼 계획(가상 프로젝트 · 시뮬레이션 · 실적 반영 계획 수정안)은 **Cost 작업용 사업검토서**(`PC.Working.build`)로 내보내고, Cost [엑셀 열기]가 미리 보기 · '엑셀 반영 전' 버전 저장 후 반영 |
| **반드시** | Prism 은 `State_Master` 를 **Cost 엔진으로만** 읽어 보관(`meta.costState`)하고 시뮬레이션 · 작업용 사업검토서에 씀. 분석 숫자는 지금처럼 통합용 시트(§6). Prism 코드가 `State_Master` 를 따로 해석하거나 고쳐 쓰지 않음 |
| **반드시** | 실적은 Prism 자료 (Prism 폴더 `actuals/<프로젝트ID>_실적.xlsx`). Cost 에는 실적을 넣지 않음. 경비 계정 집행 방식(매월 · 적립형 · 일괄)도 Prism 설정(`prism_설정.xlsx`) — Cost 에 넣지 않음 (단일 프로젝트 PM 에게 쓸모없는 항목) |
| **반드시** | **분할계약 구분** `contract_type` (Cost v1.13.0, 프로젝트 하나): `advance` 선투자(기본) · `contract` 고객 분할계약. Cost 는 표시만(계산 그대로), Prism 은 선투자 회차를 인식 이익 0 · 고객 계약은 진행 기준으로 표시. Cost 파일에 값이 없으면(예전 파일) Prism 설정 → 선투자, Prism 에서 고른 값은 작업용 사업검토서 [사업개요] '분할계약 구분'으로 Cost 에 전달 |
| **반드시** | 작업용 사업검토서 반영 규칙(Cost v1.13.1): 경비의 달별 금액과 회차 금액이 모두 바뀌었을 때 회차 칸이 **새 달별 금액의 회차 몫과 같으면 달별 금액**을 씀 (Prism 시뮬레이션 파일), 다르면 회차 금액 + 경고 |
| 권장 | Cost 가 화면 · 양식만 바꾸는 버전은 Prism 동기화가 필요 없음. 8개 엔진 파일이 바뀐 버전은 Prism 에서 `sync_cost_engine.py` → 계약 시험 → 화면 시험 |

## 6. Cost 연계 자료 형식 (Prism 이 읽는 것)

Cost 는 프로젝트를 저장할 때마다 아래 **통합용 시트**를 다시 만듭니다. Prism 의 **분석 숫자는 이 시트에서만** 읽습니다. 숨김 시트 `State_Master`(예전 `State_JSON`)는 §6A 대로 Cost 엔진으로만 읽어 보관하고, 보이는 v4 시트(`01_Project_Info` …)는 읽지 않습니다.

- 형식 확인: `00_Export_Meta` 의 `format = PMHubCost.Project`, `schema_version` (지금 **1.6**)
- 모든 표의 첫 열 = 프로젝트ID, 한 줄 = 한 건 (세로로 긴 표)

| | 읽는 규칙 |
|---|---|
| **반드시** | **열은 머리글 이름으로 찾음** (위치로 찾지 않음). 모르는 열은 무시 — Cost 는 열을 끝에 더하기만 함 |
| **반드시** | `schema_version` 이 Prism 이 아는 것보다 높으면 읽되 알림 한 줄 ("새 형식 1.x — 일부 열을 쓰지 않습니다") |
| **반드시** | 사번/ID · 인력ID · 프로젝트ID 는 **문자열**로 (0 으로 시작하는 사번 그대로) |
| **반드시** | 임시 사번 `<프로젝트ID>-I01` · `<프로젝트ID>-E01` (프로젝트ID + `-I`/`-E` + 두 자리 이상 숫자)은 **프로젝트 사이에 같은 사람으로 묶지 않음** |
| **반드시** | 같은 사람 = 사번/ID, 인력 한 줄 = 프로젝트ID + 인력ID |
| **반드시** | `14_Cost_Monthly` 의 금액을 모두 더하면 그 프로젝트의 총원가 (= `11_Summary` 총원가). 다르면 경고 |
| **반드시** | 월은 `YYYY-MM` 문자열, 금액은 원 단위 숫자, MM 은 소수 2자리 |

### 시트와 열 (Cost v1.7.1, 형식 1.6)

**`00_Export_Meta`** (key · value)
`format` · `schema_version` · `app_version` · `exported_at` · `project_id` · `master_name` · `master_date` · `currency` · `fx_enabled` · `scenarios_count` · `mm_unit` · `first_month` · `last_month` · `emp_id_rule` + 시트 설명 줄

**`11_Summary`** — 프로젝트 1건 = 1줄
프로젝트ID · 프로젝트명 · 고객사 · 사업유형 · PM · 영업대표 · 시작월 · 종료월 · 개월수 · 계약매출 · 총원가 · 이익 · 이익률(%) · 허들(%) · 허들대비(%p) · 허들충족 · 내부인건비 · OT비용 · 외주인건비 · 재료비 · 일반경비 · 인비례(내부) · 인비례(외주) · 기타경비 · 내부MM · 외주MM · 내부인원 · 외주인원 · 견적금액 · 회차수 · 버전수 · 최근버전 · 최근버전일시 · 최소내부비율(%) · 내부인력비율(%) · 내부비율충족 · PR할인율(%) · 구매할인율(%) · 비할인고정비 · 기준정보이름 · 기준정보일자 · 부서 · 저장일시 · 외화사용 · 기준통화 · 시나리오수

**`12_Ref_Master`** — 이 프로젝트가 쓴 기준정보
프로젝트ID · 기준정보이름 · 구분 · 이름 · 등급/세부 · 단가 · 1차변경월 · 1차단가 · 2차변경월 · 2차단가 · 순서 · 비고
(구분: 내부직급 · 기술등급 · 외주업체단가(이름=업체, 등급/세부=등급) · 제안단가 · 부서 · 영역 · 시스템 · 근무지 · 경비계정)

**`13_Staff_Monthly`** — 인력 × 월
프로젝트ID · 인력ID · 사번/ID · 연월 · 내부/외주 · 성명 · 역할 · 영역 · 시스템 · 부서 · 근무지 · 제안직무 · 제안등급 · 직급 · 기술등급 · 외주업체 · MM · 단가 · 금액 · 통화 · 수기월액 · **인비례대상**
(MM · 금액이 모두 0 인 달은 없음. 인비례대상 = `Y`/`N`, 형식 1.6 부터 — 내부는 [인비례]에 체크한 사람, 외주는 체크를 끄지 않은 사람. 인력 한 줄의 값이라 그 사람의 모든 달에 같음)

**`14_Cost_Monthly`** — 원가 구분 × 항목 × 월
프로젝트ID · 연월 · 원가구분 · 항목 · 인력ID · 부서 · 금액
(원가구분: 내부인건비 · OT비용 · 외주인건비 · 인비례(내부) · 인비례(외주) · 재료비 · 일반경비 · 기타경비. 0 은 없음. 인력ID 는 인건비 줄만)

**`15_Dept_PnL`** — 부서별 손익 (부서를 쓰는 프로젝트만 줄이 있음)
프로젝트ID · 부서 · 매출 · 내부인건비 · 외주인건비 · 인비례경비 · 경비 · 공통경비배분 · 원가 · 이익 · 이익률(%) · MM · 인원

- 부서 · 근무지 칸은 Cost 의 "사용 기능"을 끈 프로젝트에서 비어 있을 수 있음 → 빈 값은 "(미지정)" 으로 묶음
- **인비례 대상 (인비례 제외 계산)**
  - `인비례대상` 열이 **있으면** 그 값으로: 인비례 경비 = 대상(`Y`) 인력의 MM × 기준금액. `14_Cost_Monthly` 의 인비례(내부) · 인비례(외주) 금액과 같아야 함
  - 열이 **없으면**(형식 1.5 이하 — Cost v1.7.0 이하로 저장한 파일) 인비례 제외 계산을 하지 않고 알림 한 줄: "인비례 대상 정보가 없는 파일 n개 — Cost v1.7.1 이상에서 열어 저장하면 정확해집니다". 모든 인력을 대상으로 가정하지 않음 (내부 인력은 기본이 대상 아님)
  - `State_Master` 에서 `overhead_eligible` 을 대신 읽지 않음 (예외 없음). `14_Cost_Monthly` 금액에서 거꾸로 추정하지도 않음 — 같은 달 여러 명이면 누가 빠졌는지 알 수 없음
  - 통합 시트는 Cost 에서 저장할 때마다 다시 만들어지므로, 예전 파일도 한 번 열어 저장하면 열이 생김
- 형식이 바뀌면 Cost 쪽에서 `schema_version` 을 올리고 이 표를 고칩니다. **Prism 이 Cost 파일 형식을 정하지 않습니다** — 필요한 열이 있으면 사용자에게 요청

---

## 7. 테마 — Light · Dark (Cost 와 같은 값)

| | 규칙 |
|---|---|
| **반드시** | 테마는 2개: `light` · `dark`. `<html data-theme="light\|dark">` |
| **반드시** | 저장 열쇠 `prism.theme` (localStorage). **첫 그림 전에** 복원하는 작은 스크립트를 `<head>` 에 (`theme-init.js` — 인라인 금지) |
| **반드시** | 아래 변수 이름 · 값을 그대로 씀. 새 색이 필요하면 **두 테마 모두**에 같은 이름으로 더함 |
| **반드시** | Pop 테마 · 예전 테마(Urban Slate · Walnut · Navy · Classic · Electric)는 넣지 않음. 저장 값이 모르는 테마면 `light` |

```js
// static/js/common/theme-init.js
try { const t = localStorage.getItem("prism.theme"); document.documentElement.dataset.theme = ["light", "dark"].includes(t) ? t : "light"; } catch (e) {}
```

```css
/* static/css/themes.css — IOSTAR-PM Cost 와 같은 값 */
@layer theme {
:root {
  --bg: #EFEFF1; --card: #FFFFFF; --sub: #F6F6F8; --line: #DCDDE2; --line-strong: #9CA0AB;
  --text: #111318; --text-sub: #363A45; --muted: #646975;
  --primary: #1F5185; --primary-hover: #173E68; --primary-tint: #E6EFF9; --on-primary: #FFFFFF; --heat-rgb: 31, 81, 133;
  --ok: #1E6B52; --ok-bg: #E4F2EC; --warn: #8A5A1C; --warn-bg: #F7ECDC; --bad: #B83A3A; --bad-bg: #F9E6E6;
  --chip: #EAEBED; --focus: rgba(31, 81, 133, 0.34);
  --c1: #1F5185; --c2: #4E79A7; --c3: #94601E; --c5: #8E95A2;   /* 차트 계열 색 */
  --shadow: 0 1px 2px rgba(17, 19, 24, 0.07);
  --card-shadow: 0 1px 3px rgba(17, 19, 24, 0.08), 0 4px 12px rgba(17, 19, 24, 0.04);
  --overlay-bg: rgba(15, 23, 42, 0.45);
  --shadow-dialog: 0 20px 40px rgba(15, 23, 42, 0.25);
  --shadow-toast: 0 6px 18px rgba(15, 23, 42, 0.14);
  --radius-xs: 4px; --radius-sm: 6px; --radius: 10px; --radius-lg: 12px; --radius-pill: 999px;
  --z-cell: 3; --z-head: 5; --z-sticky: 30; --z-modal: 100; --z-popover: 150; --z-toast: 200;
  --btn-bg: linear-gradient(180deg, #FFFFFF 0%, #F6F7F9 100%); --btn-border: #9CA0AB;
  --btn-shadow: 0 1px 2px rgba(17, 19, 24, 0.10), inset 0 -1px 0 rgba(17, 19, 24, 0.09);
  --btn-hover-bg: #F0F2F6; --btn-hover-border: #1F5185;
  --btn-primary-bg: linear-gradient(180deg, #255D96 0%, #1B4878 100%); --btn-primary-border: #173E68;
  --btn-primary-hover: linear-gradient(180deg, #1F5185 0%, #153960 100%);
  --btn-primary-shadow: 0 1px 3px rgba(23, 62, 104, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.18);
  --inp-border: #858A95; --nav-bg: #FFFFFF; --tab-hover-bg: #F4F5F7; --tab-active-bg: color-mix(in srgb, var(--primary) 6%, transparent);
  --info-bg: #F3F4F6;
  --fs-scale: 1; --fs-2xs: calc(10px * var(--fs-scale)); --fs-xs: calc(11px * var(--fs-scale)); --fs-sm: calc(12px * var(--fs-scale));
  --fs-base: calc(13px * var(--fs-scale)); --fs-lg: calc(16px * var(--fs-scale)); --fs-xl: calc(18px * var(--fs-scale));
  color-scheme: light;
}
@media screen {
[data-theme="dark"] {
  --bg: #0E1116; --card: #161A22; --sub: #1F2530; --line: #2F3644; --line-strong: #475266;
  --text: #F0F2F5; --text-sub: #BCC5D3; --muted: #8692A6;
  --primary: #5899D6; --primary-hover: #70ACE3; --primary-tint: #1B2A3D; --on-primary: #0B121E; --heat-rgb: 88, 153, 214;
  --ok: #8FD3B3; --ok-bg: #1B2A24; --warn: #E3C35A; --warn-bg: #2C2618; --bad: #FCA5A5; --bad-bg: #2E1D1F;
  --chip: #252C38; --focus: rgba(88, 153, 214, 0.42);
  --c1: #5899D6; --c2: #4474A3; --c3: #D9AE3F; --c5: #64748B;
  --shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
  --card-shadow: 0 1px 3px rgba(0, 0, 0, 0.38), inset 0 1px 0 rgba(255, 255, 255, 0.04);
  --overlay-bg: rgba(0, 0, 0, 0.68);
  --shadow-dialog: 0 20px 40px rgba(0, 0, 0, 0.60);
  --shadow-toast: 0 6px 18px rgba(0, 0, 0, 0.50);
  --btn-bg: linear-gradient(180deg, #272F3D 0%, #202632 100%); --btn-border: #475266;
  --btn-shadow: 0 1px 2px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.07);
  --btn-hover-bg: #2D3647; --btn-hover-border: #5899D6;
  --btn-primary-bg: linear-gradient(180deg, #64A5E0 0%, #4E8EC9 100%); --btn-primary-border: #4481BA;
  --btn-primary-hover: linear-gradient(180deg, #74B1E8 0%, #5899D6 100%);
  --btn-primary-shadow: 0 1px 3px rgba(0, 0, 0, 0.40), inset 0 1px 0 rgba(255, 255, 255, 0.22);
  --inp-border: #66738A; --nav-bg: #161A22; --tab-hover-bg: #1F2530; --tab-active-bg: color-mix(in srgb, var(--primary) 12%, transparent);
  --info-bg: #1C2330;
  color-scheme: dark;
}
}
}
```

- 차트(ECharts)는 테마가 바뀔 때 다시 그려 변수 색을 다시 읽음. 축 · 격자는 `--line`, 글자는 `--text-sub`, 계열은 `--c1 · --c2 · --c3 · --c5`, 좋음/주의/나쁨은 `--ok · --warn · --bad`
- 변수 이름의 뜻: `bg` 바탕 · `card` 카드 · `sub` 옅은 칸 · `line` 선 · `text` 글자 · `text-sub` 보조 글자 · `muted` 흐린 글자 · `primary` 강조 · `ok/warn/bad` 상태 (`-bg` 는 그 바탕)

---

## 8. 이름 · 버전

| | 규칙 |
|---|---|
| **반드시** | 이름 · 버전은 `conf/app.ini` 한 곳 → 도구(`tools/app_config.py`)가 `static/js/config/app-config.js` 와 README · 매뉴얼 머리의 버전을 맞춤. 코드에 버전 숫자를 따로 적지 않음 (지금 `PrismConfig.VERSION` 과 파일 머리 주석의 버전) |
| **반드시** | 버전 이력은 코드 주석이 아니라 `RELEASE_NOTES.md` 맨 위에 `## vX.Y.Z (YYYY-MM-DD) — 한 줄 요약` |
| **반드시** | 버전 번호: 기능 추가 = 둘째 자리, 고침 = 셋째 자리 |
| **반드시** | 제품 이름 · 배포 파일 이름을 바꾸는 것은 사용자가 정할 때만 (제품군 규칙은 `IOSTAR-PM-<제품>_v<버전>.zip`) |

```ini
; conf/app.ini (예)
[app]
brand=IOSTAR-PM
display_name=IOSTAR-PM Prism
edition_name=Prism
version = 0.9.11
default_lang=ko
[ui]
default_theme=light
```

## 9. 문구

| | 규칙 |
|---|---|
| **반드시** | 화면 · 매뉴얼은 **한국어**, 쉬운 말 ("고르세요", "저장 안 됨", "읽지 못했습니다: 이유"). 커밋 메시지 · 시험 이름 · 도구 출력은 **영어** |
| **반드시** | 단추는 `[단추 이름]`, 위치는 `[탭 › 하위]` 로 화면 · 매뉴얼에서 같게 |
| **반드시** | 알림은 한 줄: 무엇이 되었는지 + 다음에 할 일 (예: "자료 3건이 있어 끌 수 없습니다 — 지우거나 기본값으로 바꾸면 끌 수 있습니다") |
| 권장 | 나열은 가운뎃점 `·`, 덧붙임은 대시 `—` |

## 10. 시험 · 문서 · 배포

| | 규칙 |
|---|---|
| **반드시** | 단위 시험 `node tools/tests/unit/run_unit.js` — 엑셀 읽기 · 계산 · OLAP. 시험 자료는 `tools/tests/fixtures/` 의 고정 파일 (Cost 가 만든 프로젝트 엑셀 몇 개 포함) |
| **반드시** | 화면 시험(Playwright, `tools/tests/e2e/`) — 화면을 바꾸면. **실패 0** 이어야 배포 |
| **반드시** | 고치는 동안은 `node --check <파일>` + 단위 시험, 화면 시험은 버전을 마칠 때 1회 |
| **반드시** | 새 기능마다 시험을 넣고 `RELEASE_NOTES.md` 에 늘어난 시험 수를 적음 |
| **반드시** | 화면 · 기능을 바꾸면 `manual/index.html` 글과 그림을 함께 (그림은 도구로 찍음, 배율 1) |
| **반드시** | `docs/HANDOFF.md`: 지금 버전 · 시험 기준 · 사용자가 정한 것 · 다음 할 일 — 새 작업은 이 파일부터 읽음 |
| **반드시** | 배포는 도구(`tools/make_release.py <폴더>`)로 zip. `conf/` · `tools/` · `docs/` 는 묶음에서 뺌. 작업을 마치면 zip 을 사용자에게 전달 |

---

## 11. Prism 지금 상태 (v0.23.1) — 맞춘 것 · 다르게 정한 것

| 항목 | 지금 |
|---|---|
| CSP · 외부 통신 | 맞춤 — `connect-src 'none'`, 인라인 스크립트 없음, file:// 실행 |
| 폴더 | 맞춤 — `prism/static/{css,js,fonts,img}`, `manual/`, `legal/` (저장소 바깥 틀은 `prism/` · `editions/ai/` · `tools/` · `docs/`) |
| 전역 이름 | **다르게 정함** — `Prism.*` 하나 (`PR` 아님) |
| 버전 | **다르게 정함** — `prism/static/js/config/app-config.js` 의 `VERSION` + `tools/build.py` 가 index · README · 매뉴얼 표기를 검사 (`conf/app.ini` 아님). 사용자에게 줄 때마다 번호가 다름 |
| 이벤트 | 일부 — 상단 · 모달은 `data-act` 중앙 위임(`GLOBAL_ACTIONS`), 화면 안은 화면 모듈의 위임 |
| 계산 | Cost 엔진(§6A) — Prism 고유 계산은 실적 · 착지예측 · 인식 매출 · 집행 점검 · 집계뿐 |
| 시험 | 단위 `tools/tests/unit_prism.js` · Cost 계약 `contract_cost.js` · 화면 `e2e/run_e2e.js` (기준 비교) — 빌드 전 자동 |
| 지표 정의 | `docs/METRICS.md` · 매뉴얼 9장 (원본 `tools/metrics.json`) |
| AI판 | `editions/ai/` — 최종 연동 환경 정리 때까지 보류 (사용자 결정) |

- 계산 결과(금액 · MM · 이익률)가 바뀌는 변경은 따로 버전을 내고, 바뀐 숫자를 시험으로 보여 줌

---

## 12. 하지 말 것 (요약)

- 외부 CDN · 인터넷 호출 · 새 라이브러리 (허락 없이)
- ES 모듈 · 인라인 스크립트 · `onclick=""` · `eval`
- 브라우저 `alert` · `confirm` · `prompt` (덮어쓰기 포함)
- 고정 색 · 인라인 `style=""` · `!important` · 이모지 아이콘
- Pop 등 Light · Dark 이외의 테마
- Cost 파일을 열 위치로 읽기, `State_Master` 를 Cost 엔진 없이 해석 · 고치기, Prism 에서 Cost 파일 쓰기, Cost 파일 형식을 Prism 쪽에서 정하기
- `prism/vendor/cost/` 의 Cost 엔진 파일을 Prism 에서 고치기 (고칠 것은 Cost 에서 고치고 다시 가져옴)
- 임시 사번(`<프로젝트ID>-I01`)을 프로젝트 사이에 같은 사람으로 묶기
- 사용자 자료를 묻지 않고 지우기 · 덮어쓰기
- 시험 없이 배포, 실패한 시험을 빼거나 건너뛰기

## 13. 작업 전후 점검표

- [ ] 이 문서와 `docs/HANDOFF.md` 를 읽었음
- [ ] file:// 로 열리고 인터넷 없이 동작, CSP 아래에서 콘솔 오류 없음
- [ ] 전역 `PR` 하나 + `module.exports`, 이벤트는 앱 한 곳
- [ ] 색은 §7 변수만, Light · Dark · 인쇄에서 확인
- [ ] 아이콘은 선 아이콘, 알림 · 확인은 자체 창
- [ ] Cost 시트는 머리글 이름으로 읽고, 형식 버전 · 총원가 합 확인
- [ ] 단위 · 화면 시험 통과 (실패 0)
- [ ] `conf/app.ini` 버전, `RELEASE_NOTES.md`, 매뉴얼, `HANDOFF.md` 갱신
- [ ] 배포 zip 을 만들어 사용자에게 전달
