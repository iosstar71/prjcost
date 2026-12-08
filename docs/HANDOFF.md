# 작업 인계 메모 (PM Hub Cost)

새 대화에서 이어 갈 때 먼저 읽는다. 규칙은 `CLAUDE.md`, 여기는 사용자가 정한 것 · 다음 할 일.

## 지금 상태
- 버전 **1.7.3** — 브랜치 `v5-serverless`
- 시험 기준: 단위 178 · 엑셀 수식 20 · E2E 80 (모두 통과)

## 다음 할 일
- (사용자가 정함) — v1.7.0 "사용 기능"을 써 보고 의견
- v1.7.2 넓게 보기 너비 단계를 써 보고 의견 (이상하면 되돌리기는 나중에 정하기로 함)

## v1.7.2 에서 정한 것 (넓게 보기)
- 너비 단계는 `layout.css` 의 `--w-narrow` · `--w-mid` · `--w-wide` + `#panel[data-view]` 줄 한 곳 (`data-view` = 탭 id, 기준정보는 `set-하위메뉴`). 화면마다 숫자를 따로 쓰지 않음
- 제목줄(`panel-head`)은 카드 전체 너비 — 공통 버튼 자리 고정. 월별 표 화면(내부 · 외주 · 경비)은 상한 없음
- v1.7.3: 화면 상한 1920px(상단바 포함), 넓게 보기 버튼 없앰. 월별 표 화면만 [넓게] = 제목줄부터 전체 화면(`S.full`, `:root[data-full]`, 탭 목록 `FULL_TABS` in `app.js`), Esc 로 돌아옴
- 12~24개월 프로젝트 위주 (사용자). 인력 표 앞 열(소속 · 역할 펼침 1260px)을 줄일지 — A 처음부터 접기 / B 열 너비 축소 — 는 아직 안 정함

## 제품군 표준 (2026-12 사용자와 정함)
- 연계 프로그램 규칙 `docs/LINKED_APP_STANDARD.md`, Prism(Gemini 에서 작업) 전달용 `docs/PRISM_STANDARD.md` — 통합 시트 열을 바꾸면 PRISM_STANDARD §6 도 함께
- Pop 테마는 SimpleL 계열 고유 (Cost · Prism 은 Light · Dark)
- 고지문은 `legal/THIRD_PARTY_NOTICES.txt` (v1.7.1)
- 색 변수 이름 = Cost 이름이 제품군 표준 (`--text` · `--bg` · `--line` · `--ok` · `--warn` · `--bad` …). SimpleL 은 예전 이름을 별명으로 남기고 맞춤 (SimpleL v1.9.22 에서)
- 테마 저장 값 = `light` · `dark` · `pop` (SimpleL 의 urban-slate → light, electric → pop). Cost 는 이미 light · dark

## v1.7.0 에서 정한 것 (사용 기능)
- 기능 6개 · 숨는 것 · 자동 켜기 조건은 `Model.FEATURES` · `featureUse`, 문서는 `docs/DATA_MODEL.md` 의 features 줄
- '분배 방식 고도화'를 끄면 경비 분배는 총액 균등 · 투입월 균등 · MM 비례만 (매달 같은 금액 · 월별 직접 입력도 숨음 — 지금 고른 방식은 보임). 잠금 · 자동 켜기는 회차별 · 매출 % · 직접원가 % 만 셈
- '복수 부서'를 켜면 부서가 없는 인력은 첫 부서로 (부서를 넣을 때와 같음)
