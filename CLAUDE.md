# IOSTAR-PM Cost — 작업 규칙

서버 없는 프로젝트 원가 관리 (브라우저 + 엑셀 파일 = DB). 사용자와는 **한국어**, 커밋 메시지 · 도구 출력은 영어.
**새 대화를 시작하면 `docs/HANDOFF.md` 를 먼저 읽는다** (사용자가 정한 것 · 다음 할 일).
IOSTAR-PM 제품군(SimpleL · Workgroup — 저장소 `ioagent2`)의 자매 프로그램이라 폴더 구조 · 도구 · 문구 습관을 맞춘다.
v1.3.6 은 다른 곳에서 만든 소스를 가져와 기준으로 삼았다 (v1.0.13 의 시험 · 도구를 다시 붙임).

## 사용량 절약 규칙 (2026-12 사용자와 정함 — 먼저 지킴)
- **큰 파일은 통째로 읽지 않는다**: `grep -n` 으로 줄을 찾고 `sed -n 'a,bp'` 로 30~60줄만. `calc.js` · `app.js` · `views/*.js` · `layout.css` · `manual/index.html` 은 특히
- **같은 내용을 다시 읽지 않는다**: 고친 뒤 확인용 재읽기 금지 (`node --check` 로 충분). 여러 곳을 고칠 때는 파이썬 스크립트 한 번
- **시험은 끝에 한 번**: 고치는 동안은 `node --check` + 단위 시험(1초). E2E(약 3분)는 버전을 마칠 때 1회 — 실패하면 그 시험만 고쳐 다시. 엑셀 수식 시험은 양식 · 수식을 고쳤을 때만
- **매뉴얼 그림**은 화면이 바뀐 버전에서만 다시 찍고, 그림 확인은 바뀐 그림만 본다. 화면 캡처는 필요한 영역만, 배율 1
- **검토 · 의견만 원할 때**는 코드를 읽는 범위를 최소로 (원인 확인에 필요한 곳만), 표 · 목록으로 짧게
- **진행 알림은 한 줄**, 최종 보고는 바뀐 것 · 시험 결과 · 사용자가 정할 것만
- 모델은 새 대화를 시작할 때 정하고 대화 중간에는 바꾸지 않는다 (바꾸면 긴 기록 전체를 캐시 없이 다시 읽음). 설계 · 큰 기능은 큰 모델, 문구 · 작은 버그는 Sonnet
- 시험은 위 최소 기준만 하고, 더 필요하면 사용자가 재시험을 요청한다 (요청하면 E2E · 엑셀 수식 시험 전체)
- 사용자 쪽 권장: 버전 하나 = 대화 하나 (새 버전은 새 대화에서 시작 — 긴 대화는 매 턴 이전 내용 전체를 다시 보내 사용량이 커짐). 요청은 한 메시지에 모아서

## 구조 (위치 지도) — 폴더는 SimpleL 과 같은 틀 (`static/` · `conf/` · `tools/tests/`)
| 무엇 | 어디 |
|---|---|
| 이름 · 버전 · 파비콘 | `conf/app.ini` → `python3 tools/app_config.py` 가 `static/js/config/app-config.js` 생성(직접 고치지 않음) + README · 매뉴얼 머리 버전 |
| 원가 계산 | `static/js/core/calc.js` — 회귀 기준 `tools/tests/unit/golden.json` (`node tools/make_golden.js` 로 다시 만듦) |
| 시뮬레이션 5단계 · 목표 역산 | `static/js/core/calc-sim.js` (`simulateProject`, `solveSimGoalSeek`) |
| 반올림 · 월 계산 · 표시 도구 | `static/js/common/util.js` (`pyRound` = 파이썬 round) |
| 기본 기준정보 · 새 프로젝트 · 샘플 · 예전 자료 채우기 · 단가 스냅샷 | `static/js/core/model.js` |
| 엑셀 만들기 · 읽기 (외부 라이브러리 없음) | `static/js/core/xlsx.js` — 저장은 압축(브라우저 `CompressionStream`), `build` · `zip` 은 Promise(await). 읽기는 압축 · 비압축 모두 |
| 엑셀 시트 구성 (v4 시트 + 통합 형식 1.5 + `State_Master`) | `static/js/core/workbook.js` |
| 폴더 저장 (File System Access API) · 백업 · 지우기 | `static/js/core/store.js` |
| 탭 목록 · 화면 | `static/js/views/settings.js` (`TABS`), 공통 표 `views/common.js` (`gridTable`), 탭 화면 `views/core.js` · `analytics.js` · `sim.js` · `settings.js` |
| 엑셀처럼 쓰는 표 (키보드 이동 · 붙여넣기 · 열 고정) | `static/js/common/grid.js` — 열 정의는 각 화면의 열 배열 한 곳 (머리글 · 칸 · 붙여넣기 함께) |
| 큰 표 (60줄 넘음): 보이는 줄만 · 편집할 때만 입력칸 · 찾기 칸 | `static/js/common/vgrid.js` (`VGrid`) — `gridTable` 이 자동으로 씀. 줄 번호는 자료 순서(`data-row`), 칸 HTML 은 열 정의 그대로 |
| 바뀐 부분만 다시 그리기 (내부 · 외주 · 경비 탭) | `static/js/common/morph.js` (`Morph.html`) — `app.js` 의 `render` 가 씀. 그린 뒤 JS 가 붙이는 class · 요소를 새로 만들면 `KEEP_CLS` · `isKeep` 에 추가 |
| 성능 개선 내역 (다른 프로그램 참고용) | `docs/PERFORMANCE.md` |
| 큰 프로젝트 속도 재기 | `node tools/measure_speed.js [--runs 5]` (CPU 4배, 시험 자료 `tools/make_big_sample.js`), 기준은 E2E 끝 「Speed」 |
| 흐름 (상태 `S` · 처리기 `A` · 저장 · 열기 · 단축키) | `static/js/app/app.js`, 전용 창 `app-modals.js`, 내보내기 `app-export.js` |
| 알림 · 확인 창 · 포커스 가두기 | `static/js/common/ui.js` (`toast` · `confirm` · `choose` · `form` · `trapFocus`) |
| 선 아이콘 | `static/js/common/icons.js` (`PC.icon(이름)`, HTML 은 `<i data-icon>`) — 이모지 대신 |
| 첫 그림 전 테마 · 넓게 보기 복원 | `static/js/common/theme-init.js` |
| 종합보고서 엑셀 | `static/js/report/report.js` (`Report.sheets` · `check`), 엑셀 꾸밈 정의는 `core/xlsx.js` (`NAMED` · `Styles`) |
| 사업검토서 양식 채우기 · 자리표시 | `static/js/report/template.js` (`KEYS` · `values` · `fill`), 문서 `docs/TEMPLATE_KEYS.md`. 기본 양식 `data/templates/*.xlsx` → `python3 tools/make_templates.py` → `static/js/report/builtin-templates.js` |
| 엑셀 수식 (칸 참조 옮기기 · 계산 · 검증) | `static/js/core/formula.js` (`mapRefs` · `evaluate`), LibreOffice 비교 시험 `tools/tests/excel/excel_recalc.js` |
| 꾸밈 | `static/css/base.css`(`@layer` 선언 · 글꼴), `themes.css`(Light · Dark 토큰), `layout.css`(나머지 · 인쇄) |
| 사용자 매뉴얼 (머리줄 ? 버튼) | `manual/index.html` — 그림 `manual/img/*.webp`(필요한 영역만) 는 `node tools/make_manual_shots.js`. 화면 · 기능을 바꾸면 매뉴얼 글과 그림도 함께 |
| Node 시험에서 JS 불러오기 | `tools/tests/load.js` 한 곳 (파일을 옮기면 여기만) |

## 규칙
- **계산을 바꾸면** 결과가 맞는지 확인한 뒤 `node tools/make_golden.js` → `node tools/tests/unit/run_unit.js`. 계산은 `core/calc.js` · `calc-sim.js` 에만 (화면에서 비율 · 합계를 새로 만들지 않음, 표 합계 줄 같은 표시용 합만 예외)
- 시험의 계산 자료는 `tools/tests/fixtures/sample_v1013.json`(고정) — 화면 샘플(`Model.sampleProject`)을 바꿔도 시험이 흔들리지 않게
- **파일 형식**: 시트 이름 · 열은 v4 와 같게 유지. 자료를 바꾸면 `docs/DATA_MODEL.md` 와 `Model.normalize` 를 함께
- 일반 `<script>` 로 불러옴 (file:// 에서 ES 모듈이 막힘). 파일마다 `PC.xxx` 에 붙임, Node 시험용 `module.exports`. 엄격 CSP(`script-src 'self'`) — 인라인 스크립트 금지
- 화면: 브라우저 `alert` · `confirm` 금지 (`PC.UI.toast` · `confirm` · `choose`). 새 코드에 인라인 `style=""` · 고정 색 · `!important` 금지 — 색은 `themes.css` 의 변수
- 입력칸은 `data-bind="경로" data-type="…"`, 버튼은 `data-act` + `data-args`(JSON). 이벤트는 `app.js` 한 곳에서 받음
- 버전 · 이력은 코드 주석이 아니라 `RELEASE_NOTES.md` 에. 버전 번호는 `conf/app.ini` 한 곳 (코드에 기본값을 두지 않음)
- 시험: 작은 수정 → `node --check` + `node tools/tests/unit/run_unit.js`, 화면 · 저장 수정 → `node tools/tests/e2e/run_e2e.js` 도, 사업검토서 양식 · 수식 수정 → `node tools/tests/excel/excel_recalc.js` 도. **E2E 는 실패 0**
- 배포: `python3 tools/make_release.py <폴더>` (zip). 작업 후 zip 을 만들어 사용자에게 보낸다. 태블릿 시험판(`--tablet`)은 **사용자가 요청할 때만**
