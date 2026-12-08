# IOSTAR-PM 연계 프로그램 표준 규칙

IOSTAR-PM Cost(이하 **Cost**)와 연계하는 프로그램을 새로 만들거나 고칠 때 지키는 규칙입니다.
Cost 의 구조 · 화면 스타일 · 파일 형식과 같은 틀을 유지해, 사용자는 같은 손놀림으로 쓰고 개발자는 같은 자리에서 찾게 합니다.

- 기준: Cost v1.7.1 (`v5-serverless` 브랜치). 같은 제품군: SimpleL · Workgroup (저장소 `ioagent2`)
- 표기: **반드시** = 어기면 안 됨, **권장** = 이유가 있으면 달리 해도 됨
- 이 문서와 Cost 의 실제 코드가 다르면 **코드가 기준**입니다. 이 문서를 고쳐 맞춥니다

---

## 1. 동작 방식 (서버 없음)

| 규칙 | 내용 |
|---|---|
| **반드시** | 서버 없이 브라우저만으로 동작. `index.html` 을 더블클릭(file://)해도 열려야 함 |
| **반드시** | 자료는 사용자가 고른 폴더의 엑셀 파일(xlsx) = DB. File System Access API 로 읽고 씀 (`Store`) |
| **반드시** | 인터넷 없이 동작 (보안 PC). CDN · 외부 글꼴 · 외부 API 호출 금지. 글꼴은 `static/fonts/` 의 Pretendard 부분 글꼴 |
| **반드시** | 외부 라이브러리 없이 (엑셀 만들기 · 읽기도 자체 `xlsx.js`). 꼭 필요하면 `static/` 에 파일로 넣고 `legal/THIRD_PARTY_NOTICES.txt` 에 적음 |

## 2. 폴더 구조

SimpleL · Workgroup 과 같은 틀입니다. 새 프로그램도 이 이름 · 위치를 그대로 씁니다.

```
index.html                 시작 화면 (CSP 메타 · CSS 3개 · script 목록)
conf/app.ini               이름 · 버전 · 기본 테마 (배포 묶음에는 안 들어감)
static/css/                base.css · themes.css · layout.css
static/fonts/              Pretendard 부분 글꼴 + 라이선스
static/img/                로고 · 아이콘 그림
static/js/config/          app-config.js (자동 생성 — 직접 고치지 않음)
static/js/common/          util · ui · icons · grid · datepicker · theme-init (공통 도구)
static/js/core/            계산 · 모델 · 엑셀 · 저장 (화면 없는 코드)
static/js/views/           탭 화면 (HTML 문자열 만들기만)
static/js/app/             흐름 · 상태 · 처리기 · 전용 창
static/js/report/          보고서 · 양식 채우기
manual/index.html, img/    사용자 매뉴얼 (머리줄 ? 단추)
docs/                      DATA_MODEL.md · HANDOFF.md · 그 밖의 개발 문서
tools/                     app_config.py · make_release.py · make_manual_shots.js …
tools/tests/               load.js · unit/ · e2e/ · excel/ · fixtures/
CLAUDE.md                  작업 규칙 + 위치 지도
RELEASE_NOTES.md           버전 이력
legal/THIRD_PARTY_NOTICES.txt  제3자 라이선스 고지 (제품군 공통 위치 — SimpleL 과 같음)
```

- **반드시** 계산 · 자료(core)와 화면(views)을 나눔. views 는 상태를 바꾸지 않고 HTML 만 돌려줌
- **반드시** `CLAUDE.md` 에 "무엇 → 어디" 위치 지도를 두고, 파일을 옮기면 함께 고침

## 3. 이름 · 버전

| 규칙 | 내용 |
|---|---|
| **반드시** | 이름 · 버전 · 파비콘은 `conf/app.ini` 한 곳. `python3 tools/app_config.py` 가 `app-config.js` · README · 매뉴얼 머리의 버전을 맞춤 |
| **반드시** | 코드에 버전 기본값 · 이력 주석을 두지 않음 → 이력은 `RELEASE_NOTES.md` |
| **반드시** | `brand=IOSTAR-PM`, `display_name=IOSTAR-PM <제품명>`. 배포 파일 이름 `<brand>-<edition_name>_v<버전>.zip` |
| **반드시** | 버전 번호 규칙: 기능 추가 = 둘째 자리(1.7.0), 수정 = 셋째 자리(1.6.1) |
| **반드시** | 브라우저 저장소(localStorage) 열쇠는 `<제품 접두어>.<이름>` (Cost 는 `prjcost.theme` · `prjcost.wide`) — 다른 프로그램과 겹치지 않게 |

## 4. 자바스크립트

| 규칙 | 내용 |
|---|---|
| **반드시** | ES 모듈 금지 (file:// 에서 막힘). 일반 `<script>` 로 불러오고, 파일 하나 = 즉시 실행 함수 `(function (root) { "use strict"; … })(typeof window !== "undefined" ? window : globalThis);` |
| **반드시** | 전역은 `PC` 하나. 파일마다 `PC.이름` 에 붙임 (`PC.Model` · `PC.Calc` · `PC.UI` …). 연계 프로그램은 자기 전역 하나(예: `WG`)를 정해 같은 방식 |
| **반드시** | Node 시험에서도 불러오도록 `module.exports` 를 둠. 시험의 불러오기는 `tools/tests/load.js` 한 곳 |
| **반드시** | 엄격 CSP `script-src 'self'` — 인라인 `<script>` · `onclick=""` · `eval` 금지 |
| **반드시** | 이벤트는 `app.js` 한 곳에서 받음 (문서 전체 위임). 화면 HTML 은 속성만 씀 — 입력칸 `data-bind="경로" data-type="…"`, 단추 · 체크 `data-act="처리기" data-args='[JSON]'` |
| **반드시** | 상태는 `S`, 처리기는 `A` (`A.이름(...args)`). 상태를 바꾸기 전에 `pushUndo()` → 바꾸고 → `render()` (되돌리기 · 저장 안 됨 표시가 따라옴) |
| **반드시** | 숫자는 `PC.num`, 빈 값은 `PC.isBlank`, 반올림은 `PC.pyRound`(파이썬 round 와 같음), 화면 문자열은 `PC.esc` 로 이스케이프 |
| 권장 | 큰 파일(1,000줄 이상)은 기능 단위로 나눔 (`app.js` · `app-modals.js` · `app-export.js` 처럼) |

## 5. 화면 · UI

| 규칙 | 내용 |
|---|---|
| **반드시** | 브라우저 `alert` · `confirm` · `prompt` 금지 → `PC.UI.toast(문구, "ok"\|"error"\|"warn")` · `UI.confirm` · `UI.choose` · `UI.form` |
| **반드시** | 전용 창은 `trapFocus` 로 포커스를 가두고 Esc = 취소, Enter = 확인 |
| **반드시** | 아이콘은 선 아이콘 `PC.icon(이름)` / HTML `<i data-icon="이름">` — 이모지 금지. 새 아이콘은 `icons.js` 에 같은 선 굵기로 추가 |
| **반드시** | 표는 공통 표 `gridTable` + `grid.js` (엑셀처럼 키보드 이동 · 붙여넣기 · 열 고정 · Ctrl+R · Ctrl+Z). 열 정의는 화면의 열 배열 한 곳에서 머리글 · 칸 · 붙여넣기를 함께 |
| **반드시** | 탭 목록은 한 곳(`TABS`)에 `{ id, label, icon, view, count, show }` 로. 숨기는 조건은 `show` 에 |
| **반드시** | 단축키 맞춤: Ctrl+S 저장, Ctrl+Z / Ctrl+Y 되돌리기 · 다시, Esc 창 닫기 |
| **반드시** | 저장 안 됨 표시 · 다른 곳에서 파일이 바뀌면 덮어쓰기 전에 물음 · 저장할 때 이전 파일을 `backups/` 로 |
| **반드시** | 넓게 보기에서도 읽기 좋은 너비 유지(Cost v1.7.2): 상단바 · 탭 · 화면 제목줄(`panel-head`)은 전체 너비, 그 아래 구역은 너비 단계 `--w-narrow` 860 · `--w-mid` 1200 · `--w-wide` 1600 중 하나로 왼쪽 정렬(화면마다 숫자를 따로 쓰지 않음). 월별 표처럼 열이 많은 화면만 상한 없음. 소제목 버튼은 구역 오른쪽 끝 = 표 오른쪽 끝. 화면 전체 상한 1920px(상단바 포함), 월별 표 화면은 제목줄의 [넓게]로 상단바 · 요약 · 탭을 가린 전체 화면, [좁게] · Esc 로 돌아옴 (Cost v1.7.3) |
| 권장 | 프로젝트마다 쓰는 기능만 켜는 "사용 기능" 방식(v1.7.0): 끄면 화면만 숨고 계산은 그대로, 자료가 있으면 끌 수 없음 |

## 6. 꾸밈 (CSS) · 테마

| 규칙 | 내용 |
|---|---|
| **반드시** | CSS 파일 3개만: `base.css`(`@layer base, layout, theme, grid, state;` 선언 · 글꼴), `themes.css`(Light · Dark 색 토큰), `layout.css`(나머지 · 인쇄) |
| **반드시** | 색은 `themes.css` 의 변수만 (`var(--primary)` · `--text` · `--muted` · `--sub` · `--line` · `--card` · `--ok` · `--warn` · `--bad` …). 고정 색(#fff, rgb()) 금지 |
| **반드시** | 새 코드에 인라인 `style=""` · `!important` 금지 → `layout.css` 에 클래스 |
| **반드시** | 테마는 `<html data-theme="light\|dark">`. 첫 그림 전에 `theme-init.js` 가 복원 (깜빡임 없게). Dark 에서 따로 맞출 것은 `[data-theme="dark"]` 아래에 |
| **반드시** | 글꼴 Pretendard. 크기 · 둥글기는 변수(`--fs-xs` · `--fs-sm` · `--radius` · `--radius-sm` …) |
| **반드시** | 인쇄용 꾸밈(`@media print`) — Dark 여도 흰 바탕으로 |
| 권장 | 이미 있는 클래스(`btn` · `tag ok\|warn` · `sub-card` · `seg` · `muted` · `fs-sm` · `mt`)를 먼저 씀 |

## 7. 자료 · 파일 형식 (연계의 핵심)

| 규칙 | 내용 |
|---|---|
| **반드시** | 자료 정의는 `docs/DATA_MODEL.md` 한 곳. 필드를 바꾸면 그 문서와 `Model.normalize` 를 함께 고침 |
| **반드시** | `normalize` 는 예전 파일을 지금 모양으로 채움 (없는 필드 = 기본값 또는 자료를 보고 정함). 예전 파일을 열지 못하게 바꾸지 않음 |
| **반드시** | 엑셀 시트 이름 · 열은 한번 정하면 그대로 (Cost 는 v4 시트 `01_Project_Info` … + `State_Master`). 열을 더할 때는 끝에 |
| **반드시** | 프로그램이 다시 읽는 원본 자료는 숨김 시트 `State_Master`(JSON). 보이는 시트는 사람이 보는 용도 |
| **반드시** | 다른 프로그램과 주고받는 표(통합 형식 `11_Summary` · `12_Ref_Master` · `13_Staff_Monthly` · `14_Cost_Monthly`)는 열 순서 · 이름을 `DATA_MODEL.md` 대로. 바꾸면 형식 번호를 올리고 양쪽을 함께 |
| **반드시** | 사람을 잇는 키: 사번/ID(`emp_id`, 문자열 — 0 으로 시작해도 그대로). 프로젝트 안 한 줄은 인력ID(`staff_id`, I-001 · E-001). 프로젝트는 `project_id` |
| **반드시** | 월은 `YYYY-MM` 문자열, 금액은 원 단위 숫자, MM 은 소수 2자리 |
| **반드시** | 전사 공통 목록(마스터: 직급 · 기술등급 · 영역 · 근무지 · 경비 계정 · 부서 · 결재자)은 `master/master_rates.xlsx`. 금액 · 프로젝트 전용 값은 마스터에 넣지 않음 |
| **반드시** | 자료를 자동으로 지우지 않음. 더 쓰지 않는 예전 값은 열 때 알리고 저장할 때 뺌 |

## 8. 계산

| 규칙 | 내용 |
|---|---|
| **반드시** | 계산은 core 의 계산 파일에만 (Cost: `calc.js` · `calc-sim.js`). 화면에서 비율 · 합계를 새로 만들지 않음 — 표 합계 줄 같은 표시용 합만 예외 |
| **반드시** | 계산을 바꾸면 회귀 기준(`golden.json`)을 확인 후 다시 만듦. 시험용 자료는 고정 파일(`fixtures/`)로 — 화면 샘플을 바꿔도 시험이 흔들리지 않게 |
| **반드시** | 끝수: 나누어 떨어지지 않는 금액은 마지막 칸이 나머지를 받아 합계 = 전체 |

## 9. 문구

| 규칙 | 내용 |
|---|---|
| **반드시** | 화면 · 매뉴얼 · 사용자 문서는 **한국어**, 쉬운 말 (예: "고르세요", "저장 안 됨"). 커밋 메시지 · 도구 출력 · 시험 이름은 **영어** |
| **반드시** | 단추 이름은 화면과 문서에서 같게 `[단추 이름]`, 위치는 `[탭 › 하위]` |
| **반드시** | 알림은 한 줄로, 무엇이 되었는지 + 다음에 할 일 (예: "… 자료 n건이 있어 끌 수 없습니다 — 지우거나 기본값으로 바꾸면 끌 수 있습니다") |
| 권장 | 가운뎃점 `·` 로 나열, 대시 `—` 로 덧붙임 |

## 10. 시험

| 규칙 | 내용 |
|---|---|
| **반드시** | 단위 시험 `node tools/tests/unit/run_unit.js` (1초 안팎) — 계산 · 모델 · 엑셀 읽고 쓰기 |
| **반드시** | 화면 시험 `node tools/tests/e2e/run_e2e.js` (Playwright, 약 3분) — 화면 · 저장을 바꾸면. **실패 0** 이어야 배포 |
| **반드시** | 양식 · 수식을 바꾸면 엑셀 수식 시험 `node tools/tests/excel/excel_recalc.js` (LibreOffice 로 다시 계산해 비교) |
| **반드시** | 고치는 동안은 `node --check` + 단위 시험, E2E 는 버전을 마칠 때 1회 |
| **반드시** | 새 기능마다 시험을 함께 넣고, `RELEASE_NOTES.md` 에 늘어난 시험 수를 적음 |

## 11. 문서 · 매뉴얼

| 규칙 | 내용 |
|---|---|
| **반드시** | 화면 · 기능을 바꾸면 `manual/index.html` 글과 그림을 함께. 그림은 `node tools/make_manual_shots.js` 로 다시 찍음 (손으로 찍지 않음) |
| **반드시** | 버전마다 `RELEASE_NOTES.md` 맨 위에 `## vX.Y.Z (날짜) — 한 줄 요약` + 바뀐 것 · 시험 |
| **반드시** | `docs/HANDOFF.md` 에 지금 버전 · 시험 기준 · 사용자가 정한 것 · 다음 할 일 (새 대화는 이 파일부터 읽음) |

## 12. 배포

| 규칙 | 내용 |
|---|---|
| **반드시** | `python3 tools/make_release.py <폴더>` 로 zip. 개발용(`conf/` · `tools/` · `docs/` 등)은 묶음에 넣지 않음 |
| **반드시** | 작업을 마치면 zip 을 만들어 사용자에게 전달 |
| 권장 | 파일 하나로 여는 태블릿 시험판(`--tablet`)은 사용자가 요청할 때만 |

---

## 연계 프로그램 점검표 (고치기 · 보완 전후)

- [ ] 서버 · 인터넷 없이 file:// 로 열림, 외부 라이브러리 · CDN 없음
- [ ] 폴더 구조 (`static/` · `conf/` · `tools/tests/`) 와 `CLAUDE.md` 위치 지도가 맞음
- [ ] 이름 · 버전은 `conf/app.ini` 한 곳, `app_config.py` 를 돌림
- [ ] ES 모듈 · 인라인 스크립트 · `alert`/`confirm` 없음, 전역 하나 + `module.exports`
- [ ] 이벤트는 `data-bind` / `data-act` + `app.js` 한 곳, 상태 변경은 `pushUndo` → `render`
- [ ] 색은 `themes.css` 변수, 인라인 style · `!important` 없음, Light · Dark · 인쇄 확인
- [ ] 아이콘은 `PC.icon` (이모지 없음), 표는 `gridTable` + `grid.js`
- [ ] 주고받는 시트 · 열 이름이 `DATA_MODEL.md` 와 같음, 키(`project_id` · `emp_id` · `staff_id`) 유지
- [ ] 예전 파일이 열림 (`normalize`), 자료를 자동으로 지우지 않음
- [ ] 계산은 계산 파일에만, golden 확인
- [ ] 단위 · E2E(실패 0) · (양식을 고쳤다면) 엑셀 수식 시험 통과
- [ ] 매뉴얼 글 · 그림, `RELEASE_NOTES.md`, `HANDOFF.md` 갱신
- [ ] `make_release.py` 로 zip 을 만들어 전달
