# Catfood Web

Catfood의 **public frontend repository**다. 사용자에게 배포되는 React/Vite UI의 source of truth이며, private core repository인 `osrm/catfood`의 데이터·research·Supabase 구현과 분리해서 운영한다.

현재 milestone은 **Stage 6 — UI 구현**이다. Supabase의 curated browser-facing read model을 읽는 SWITCH / EXPLORE / LOOKUP, 후보 Inspector, 최대 5개 제품 비교와 제품 상세를 구현한다.

## Repository boundary

- `osrm/catfood`: private core — data, research/strategy/internal docs, Supabase schema/migrations, normalization, internal scripts, evidence/provenance
- `osrm/catfood_web`: public frontend — React/Vite UI, frontend build, GitHub Pages preview, 이후 Vercel production 배포

이 repository는 private `catfood`를 build-time/runtime에 직접 읽지 않는다. 브라우저는 Supabase의 공개 `api` read model만 사용한다. `service_role`, secret key, private repository token, raw private data와 internal evidence는 넣지 않는다.

## Frontend documentation

현재 구현 계약과 읽는 순서는 [문서 안내](docs/README.md)에 정리한다. UI 참고 원칙, 현재 시각 체계, 기능별 동작 계약을 구분하며, 과거 시안이나 조사 기록을 새로운 구현 지시로 취급하지 않는다.

## Local development

개발·CI 검증 기준은 `.nvmrc`의 Node.js 22.23.2다. 지원 하한은 22.12지만 다른 버전의 동작을 모두 검증한 것은 아니다.

```bash
cp .env.example .env.local
npm ci
npm run dev
```

`.env.example`에는 브라우저 공개용 Supabase URL과 `sb_publishable_...` key가 들어 있다. 이 publishable key는 공개 client용이며 `service_role`/secret key와 다르다. `.env.local`에는 필요할 때 로컬 override만 두고 commit하지 않는다.

`VITE_DECISION_INTAKE_ENABLED`의 기본값은 `false`다. 사용자 안내, 보존기간과 production endpoint가 승인·배포되기 전에는 이 값을 켜지 않는다.

`?demo=1`, `?realpreview=1`, `?stresspreview=1`은 `npm run dev`에서만 검증용 데이터를 제공한다. 이 모드에서는 decision intake 설정이 켜져 있어도 수집하지 않는다. `npm run build` 결과에는 검증용 데이터 모듈이 포함되지 않으며 같은 query로 데이터를 전환할 수 없다.

## Current API contract

- read model: `api.effective_product_catalog_summary`
- catalog database에는 read-only 요청만 수행하며 browser direct INSERT/RPC는 하지 않는다.
- 카탈로그 summary는 최대 1000행을 읽고 브라우저에서 현재 검색 조건을 적용한다. 현재 snapshot의 제품 수를 영구적인 전체 크기로 가정하지 않는다.
- 전체 판매 규격은 `api.switch_current_variant_options`를 1000행씩 나누어 조회한다. API의 응답 상한 때문에 더 큰 limit 한 번으로 전체를 읽었다고 간주하지 않는다. 중간 페이지 실패 시 부분 목록을 전체 규격처럼 표시하지 않고 대표 규격으로 fallback한다.
- 빈 normalized array나 미확인 상태를 `없음`으로 추론하지 않는다.
- 사료 형태와 생애주기는 확인된 값이 선택값과 명백히 충돌할 때만 후보에서 제외한다. 값이 미확인이면 후보에 남긴다.
- `official_target`, `feature`, `recipe_family`, Grain-Free는 positive 탐색 조건이다. 선택값이 확인되면 confirmed match로 기록하고, 확인되지 않았으면 false로 만들지 않고 unknown으로 남긴다.
- 위 positive 조건은 각 confirmed match를 독립적으로 세어 확인된 조건이 많은 후보를 먼저 보여준다. boolean OR/AND로 미확인 후보를 탈락시키지 않는다.
- `recipe_detail`의 추가 좁히기는 선택한 세부 레시피 중 하나 이상이 확인된 제품만 남기는 OR refine이다.
- [원료 제외](docs/explore-ingredient-exclusion.md)는 선택 원료가 확인된 제품을 제외하며, 검토 자료에서 미발견과 근거 부족을 구분해 유지한다. 레시피 이름과 실제 원료 확인은 별개다.
- [복수 브랜드](docs/explore-brand-refinement.md)는 선택한 브랜드 중 하나에 해당하는 제품만 남기는 OR refine이다.
- [열량](docs/explore-energy-refinement.md)은 사료 형태와 체중 관리 표기를 선택한 맥락에서 최대 kcal/100g를 직접 입력한다. 해당 기능을 열거나 유효한 URL을 복원할 때만 기존 공개 영양 view를 읽으며, 미확인 제품도 남긴다. 일반 자유 영양 범위나 건강 판단을 제공하지 않는다.
- CompareView는 개요에서 영양·원재료·제품별 규격 추가 조회를 하지 않는다. 각 비교 탭에서 필요한 자료를 읽고, 로딩·오류·미확인을 구분한다.
- 결과 0건이어도 조건을 자동 완화하지 않는다.

선택적으로 활성화되는 decision intake는 범용 clickstream이 아니다. SWITCH/EXPLORE 결과 생성 시 최초 40개 presentation과 명시적인 상세 열기·비교 추가만 Edge Function으로 보고한다. LOOKUP은 수집하지 않으며 intake 실패가 제품 탐색 UI를 막지 않는다. intake 계약에 energy 축이 없어 열량 조건이 적용된 일반 탐색/고려 이벤트도 기록하지 않는다.

SWITCH/EXPLORE는 최초 40개 이후에도 `제품 더 보기`로 40개씩 나머지 후보를 탐색·비교할 수 있다. 이후 후보는 V1 consideration 수집 대상에 포함하지 않는다. LOOKUP은 120개씩 표시한다. 같은 기본 조건을 재적용하면 브랜드·레시피·열량의 추가 좁히기와 비교 목록을 유지한다. 기본 조건을 실제로 바꾸어 적용하면 표시 범위·추가 좁히기·일반 비교를 초기화한다. 결과에서 브랜드·레시피·열량만 변경하면 비교 목록은 유지하며, 비교·상세에서 결과로 돌아올 때는 펼친 목록을 유지한다.

EXPLORE↔LOOKUP 이동에서는 마지막 적용 조건과 비교 순서를 보존한다. Home에서 새 일반 탐색을 시작하면 이전 일반 조건과 비교를 지운다. SWITCH는 현재 사료·사용 규격·후보를 별도 session으로 관리하며, 화면의 처음부터 시작 동작으로 새 작업을 만든다.

현재 UI는 제품에 저장된 canonical `life_stage`를 그대로 사용하며 사용자 나이에서 생애주기를 추론하지 않는다.

## Build and preview

```bash
npm test
npm run build
npm run preview
```

Vite는 상대 asset base를 사용해 GitHub Pages project site와 root 배포 양쪽에서 정적 asset 경로가 동작하도록 구성한다.

GitHub Pages preview:

https://osrm.github.io/catfood_web/

Pages workflow는 이 public repository만 checkout/build하며 private `catfood` 접근 token을 사용하지 않는다. 배포에 필요한 Supabase client 설정도 브라우저 공개용 URL과 publishable key만 사용한다.

향후 production 배포는 이 repository를 Vercel에 직접 연결하는 방향을 사용한다.

`npm test`는 Node 내장 테스트 러너와 jsdom에서 실제 React를 렌더링한다. 후보 더 보기, 비교·복귀·초기화, 최초 40개 수집 경계, 미확인 유지, LOOKUP, 검증용 데이터와 공개 번들의 분리를 검사한다. 운영 API 요청은 하지 않는다. 실제 브라우저의 레이아웃·포커스·스크롤 검수를 대체하지는 않는다. PR에서 테스트와 타입·빌드를 검사하고 Pages 배포 전에도 같은 테스트를 실행한다.

바꾼 기능만 먼저 확인하려면 아래 파일부터 본다. 그다음 `npm test`와 `npm run build`로 전체를 확인한다.

| 바꾸려는 부분 | 구현 | 먼저 실행할 테스트 |
| --- | --- | --- |
| 조건 탐색·제품 검색 | [App](src/App.tsx), [검색 규칙](src/search.ts) | [exploration](tests/exploration.test.mjs), [navigation](tests/navigation.test.mjs) |
| 현재 사료·교체 후보 | [SwitchFlow](src/SwitchFlow.tsx), [선택 복원](src/switch-session.ts) | [switch-session-navigation](tests/switch-session-navigation.test.mjs) |
| 비교·제품 상세 | [CompareView](src/CompareView.tsx), [ProductDetail](src/ProductDetail.tsx) | [switch-compare-overview](tests/switch-compare-overview.test.mjs), [product-detail-editorial](tests/product-detail-editorial.test.mjs) |
| 로딩 실패·재시도 | [App](src/App.tsx), [API 읽기](src/api.ts) | [recovery-ui](tests/recovery-ui.test.mjs) |

예: `node --test --test-force-exit tests/recovery-ui.test.mjs`. [Frontend checks](.github/workflows/check.yml)는 모든 PR에서 실행된다. 브라우저 검수는 [선택 흐름](.github/workflows/switch-results-candidate-review.yml)과 [fixture 검수](.github/workflows/manufacturing-package-scope-review.yml)로 나뉘며 관련 파일을 바꿨을 때 실행된다. [Pages](.github/workflows/pages.yml)는 `main`에서 실제 배포할 결과를 다시 검증한다.

2026-09-07 Windows 로컬 Node 24.13.0에서 기존 `dist`를 정리하는 빌드가 `0xC0000409`로 종료됐다. 같은 코드와 출력 폴더는 Node 22.23.2에서 빌드된다. 같은 증상이 있으면 먼저 검증 기준 Node 버전으로 재현한다. `emptyOutDir: false`를 영구 설정해 오래된 산출물을 남기는 방식으로 우회하지 않는다.

### GitHub Actions에서 막힌 위치 찾기

1. **PR 검사:** 해당 PR의 Checks에서 최신 커밋을 확인한다. `queued`는 실행 대기다. 실패했다면 먼저 실패한 단계 이름을 확인하고, 아래 Artifacts의 `report.json`에서 `sourceSha`가 검사한 커밋과 같은지 확인한다.

   | [SWITCH 브라우저 검사](.github/workflows/switch-results-candidate-review.yml) 단계 | 확인할 Artifacts |
   | --- | --- |
   | Ingredient source consistency QA | `ingredient-source-consistency` |
   | Selected ingredient verdict priority QA | `ingredient-verdict-priority-review` |

   화면 요소를 기다리다 실패했다면 같은 화면 폭의 실패 요청을 먼저 본다. 실패 응답 목록(`requests` 또는 `failedResponses`)에서 `statementTimeout: true`와 HTTP 500·`57014`가 함께 기록되면 조회 제한 시간 초과를 뜻한다. 의도적으로 주입한 `intentional_fixture_outage`와 구분한다. API가 정상 응답했는데도 같은 화면 요소나 문구가 틀리면 테스트를 다시 돌리는 대신 코드와 검증 조건을 확인한다.
2. **공개 배포:** PR 검사가 통과해도 사이트 배포가 끝난 것은 아니다. [Pages Preview](.github/workflows/pages.yml)에서 병합된 `main` 커밋의 실행을 찾아 `build`와 `deploy` 결과를 본 뒤 공개 사이트를 확인한다.
3. **워크플로우와 실행 기록:** Actions에 남아 있는 과거 실행은 현재 검사 개수와 별개다. 각 검사의 정의는 [워크플로우 파일](.github/workflows/)에서 확인한다.
