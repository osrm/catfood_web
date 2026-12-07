import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, test } from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from './vite-ssr-test-build.mjs'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'

const dom = new JSDOM('<div id="root"></div>', { url: 'https://catfood.test/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const nativeFetch = globalThis.fetch
let app, root, temp, handler

const target = {
  product_id: 'product_editorial0001',
  brand: 'Test Brand',
  canonical_name: '아주 긴 제품 이름도 줄임표 없이 모두 보여 주는 테스트용 고양이 사료',
  feed_type: '습식',
  life_stage: 'all_life_stages',
  display_image_url: null,
  representative_variant_id: null,
  representative_package_size_text: null,
  representative_package_weight_g: null,
  representative_units_per_sale: null,
  representative_sale_total_weight_g: null,
  variant_count: 2,
  has_variants: true,
  ingredient_declaration_count: 1,
  full_ingredient_declaration_count: 1,
  has_ingredient_details: true,
  has_full_ingredient_declaration: true,
  nutrition_panel_count: 1,
  has_nutrition_details: true,
  manufacturing_observation_count: 1,
  has_manufacturing_details: true,
  manufacturing_country_codes: ['TH'],
  market_observation_count: 1,
  has_market_details: true,
  assessed_market_country_codes: ['JP'],
  current_market_country_codes: ['JP'],
  formula_match_market_country_codes: [],
  ingredient_term_result_count: 2,
  confirmed_present_ingredient_terms: ['chicken'],
  direct_evidence_ingredient_terms: ['chicken'],
  flavor_associated_ingredient_terms: ['tuna'],
  reviewed_not_found_ingredient_terms: [],
  insufficient_evidence_ingredient_terms: [],
  official_targets: ['indoor'],
  features: ['digestive'],
  recipe_families: ['fish'],
  recipe_details: ['tuna'],
  official_recipe_traits: ['grain_free'],
}

const variants = [
  {
    product_id: target.product_id,
    variant_id: 'variant_bundle',
    package_size_text: '85 g × 6',
    package_weight_g: 85,
    units_per_sale: 6,
    sale_total_weight_g: 510,
    sales_bundle_status: 'official_sales_bundle',
    display_rank: 1,
    variant_count: 2,
    formula_evidence_status: 'confirmed',
    recipe_families: [], recipe_details: [], official_recipe_traits: [],
    ingredient_term_result_count: 0,
    confirmed_present_ingredient_terms: [], direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [], reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
  },
  {
    product_id: target.product_id,
    variant_id: 'variant_unknown',
    package_size_text: null,
    package_weight_g: null,
    units_per_sale: null,
    sale_total_weight_g: null,
    sales_bundle_status: null,
    display_rank: 2,
    variant_count: 2,
    formula_evidence_status: 'unresolved',
    recipe_families: [], recipe_details: [], official_recipe_traits: [],
    ingredient_term_result_count: 0,
    confirmed_present_ingredient_terms: [], direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [], reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
  },
]

const nutrition = {
  product_id: target.product_id,
  variant_id: 'variant_bundle',
  observation_scope: 'variant',
  market_code: 'KR',
  panel_type: 'source_declaration',
  protein_pct: 10,
  protein_qualifier: 'min',
  fat_pct: 4.5,
  fat_qualifier: 'min',
  fiber_pct: 1,
  fiber_qualifier: 'max',
  moisture_pct: 80,
  moisture_qualifier: 'max',
  ash_pct: null,
  ash_qualifier: null,
  kcal_per_kg: null,
  kcal_per_100g: 97,
  energy_basis: 'direct_label',
  is_korea_market_observation: true,
  is_current_resolved_formula: false,
  additional_nutrients: [
    { nutrient_key: 'taurine', raw_name: '타우린', amount: 800, unit: 'mg/kg', qualifier: 'typical' },
  ],
  supplemental_nutrition_fields: ['ash'],
  supplemental_is_current_resolved_formula: true,
  basis_specific_nutrition_basis: null,
  basis_specific_nutrition_values: [],
}

const ingredients = {
  product_id: target.product_id,
  variant_id: 'variant_bundle',
  observation_scope: 'variant',
  market_code: 'KR',
  completeness_status: 'partial',
  raw_text: '참치, 닭고기, 기타 원료',
  ingredient_names: ['참치', '닭고기'],
  ingredient_count: 2,
  is_korea_market_observation: true,
  is_current_resolved_formula: false,
  supplemental_full_raw_text: 'Tuna, chicken, broth, vitamins and minerals',
  supplemental_full_ingredient_names: ['참치', '닭고기', '육수', '비타민·미네랄'],
  supplemental_full_ingredient_count: 4,
  supplemental_market_code: 'JP',
  supplemental_observation_scope: 'formula',
  supplemental_is_current_resolved_formula: true,
}

async function bundle() {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.VITE_DECISION_INTAKE_ENABLED': '"false"',
      'import.meta.env.VITE_SUPABASE_URL': '"https://api.test"',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"test-key"',
    },
    build: { ssr: 'tests/entry.ts', write: false, minify: false },
  })
  const chunk = result.output.find((item) => item.type === 'chunk' && item.isEntry)
  const file = resolve(temp, 'product-detail-editorial.mjs')
  await writeFile(file, chunk.code)
  return import(pathToFileURL(file).href)
}

before(async () => {
  await mkdir('node_modules/.cache', { recursive: true })
  temp = await mkdtemp(resolve('node_modules/.cache/catfood-detail-editorial-'))
  app = await bundle()
})

after(async () => {
  globalThis.fetch = nativeFetch
  dom.window.close()
  await rm(temp, { recursive: true })
})

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>'
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json([nutrition])
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([ingredients])
    if (url.pathname.endsWith('/product_detail_manufacturing')) return Response.json([{
      product_id: target.product_id,
      observation_scope: 'variant',
      country_code: 'TH',
      manufacturer: null,
      plant: 'Test Plant',
    }])
    if (url.pathname.endsWith('/product_detail_markets')) return Response.json([{
      product_id: target.product_id,
      country_code: 'JP',
      distribution_status: 'current_product_confirmed',
      formula_correspondence_status: 'different_generation',
      counterpart_name: 'Local Full Name',
      assessed_at: '2026-09-01',
      display_rank: 1,
    }])
    return Response.json([])
  }
  globalThis.fetch = window.fetch = async (input, init = {}) => handler(new URL(input instanceof Request ? input.url : String(input)), init)
  root = createRoot(document.getElementById('root'))
})

afterEach(async () => {
  await act(async () => root.unmount())
})

async function render(props = {}) {
  await act(async () => {
    root.render(createElement(app.ProductDetail, { product: target, onClose() {}, ...props }))
    await Promise.resolve()
  })
}

async function click(text) {
  const node = [...document.querySelectorAll('button')].find((item) => item.textContent.includes(text))
  assert.ok(node, `missing button: ${text}`)
  await act(async () => {
    node.click()
    await Promise.resolve()
  })
}

test('ingredient question copy keeps the sourced draft selected when the clipboard is blocked or missing', async (t) => {
  const descriptor = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard')
  t.after(() => {
    if (descriptor) Object.defineProperty(window.navigator, 'clipboard', descriptor)
    else delete window.navigator.clipboard
  })
  await render({ initialTab: 'ingredients' })
  await click('확인할 질문 정리하기')
  const field = document.querySelector('textarea[aria-label="복사할 제품 확인 질문"]')
  const copy = [...document.querySelectorAll('button')].find(button => button.textContent === '질문 복사')
  const draft = field.value
  assert.match(draft, /질문 작성 때 살펴본 자료: .+/)
  assert.match(draft, /답변이나 원료가 없음을 확인한 기록은 아닙니다/)
  for (const clipboard of [{ async writeText() { throw new Error('blocked') } }, undefined]) {
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: clipboard })
    copy.focus()
    field.setSelectionRange(0, 0)
    await click('질문 복사')
    assert.ok(document.activeElement === field, 'focus moves to the draft for manual copying')
    assert.equal(field.value.slice(field.selectionStart, field.selectionEnd), draft)
    assert.match(field.closest('dialog').querySelector('[role="status"]').textContent, /직접 복사/)
  }
  let copied
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { async writeText(text) { copied = text } } })
  copy.focus()
  await click('질문 복사')
  assert.equal(copied, draft)
  assert.ok(document.activeElement === copy)
  assert.match(field.closest('dialog').querySelector('[role="status"]').textContent, /질문을 복사했습니다/)
})

for (const latestSucceeds of [true, false]) {
  test(`ingredient question copy preserves the latest ${latestSucceeds ? 'success' : 'failure'} when an earlier request settles last`, async (t) => {
    const writes = []
    const descriptor = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard')
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: {
      writeText(text) {
        return new Promise((resolve, reject) => writes.push({ text, resolve, reject }))
      },
    } })
    t.after(() => {
      if (descriptor) Object.defineProperty(window.navigator, 'clipboard', descriptor)
      else delete window.navigator.clipboard
    })
    await render({ initialTab: 'ingredients' })
    await click('확인할 질문 정리하기')
    const field = document.querySelector('textarea[aria-label="복사할 제품 확인 질문"]')
    const dialog = field.closest('dialog')
    const copy = [...dialog.querySelectorAll('button')].find(button => button.textContent === '질문 복사')
    copy.focus()
    await click('질문 복사')
    await click('질문 복사')
    assert.deepEqual(writes.map(write => write.text), [field.value, field.value])

    const [first, latest] = writes
    const denied = new Error('clipboard permission denied')
    await act(async () => { if (latestSucceeds) latest.resolve(); else latest.reject(denied) })
    const expectedStatus = dialog.querySelector('[role="status"]').textContent
    assert.match(expectedStatus, latestSucceeds ? /질문을 복사했습니다/ : /직접 복사/)
    const expectedFocus = latestSucceeds ? copy : field
    assert.ok(document.activeElement === expectedFocus)
    if (!latestSucceeds) assert.equal(field.value.slice(field.selectionStart, field.selectionEnd), field.value)

    await act(async () => { if (latestSucceeds) first.reject(denied); else first.resolve() })
    assert.equal(dialog.querySelector('[role="status"]').textContent, expectedStatus)
    assert.ok(document.activeElement === expectedFocus)
  })
}

test('product link copies only public identity and offers a selected manual fallback', async () => {
  window.history.replaceState(null, '', '/catfood_web/?view=workspace&mode=explore&compare=private&avoidIngredients=fish&q=personal&detailTab=nutrition#session')
  const copied = []
  const descriptor = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard')
  let denied = false
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: {
    async writeText(text) {
      if (denied) throw new Error('blocked')
      copied.push(text)
    },
  } })
  try {
    await render()
    assert.deepEqual(copied, [], 'nothing copies without user action')
    await click('제품 링크 복사')
    const expected = 'https://catfood.test/catfood_web/?view=workspace&mode=lookup&detail=' + target.product_id
    assert.deepEqual(copied, [expected])
    assert.equal(document.querySelector('.public-link-status').textContent,'제품 링크를 복사했습니다.')
    assert.equal(document.querySelector('link[rel=canonical]').href, expected)
    denied = true
    document.querySelector('.public-link-copy button').focus()
    await click('제품 링크 복사')
    const input = document.querySelector('.public-link-manual input')
    assert.equal(input.value, expected)
    assert.equal(input.readOnly, true)
    assert.ok(document.activeElement === input, 'manual fallback focuses the link when the copy button still has focus')
    await render({ embedded: true })
    assert.equal([...document.querySelectorAll('button')].some(b=>b.textContent==='제품 링크 복사'),false)
  } finally {
    if (descriptor) Object.defineProperty(window.navigator,'clipboard',descriptor)
    else delete window.navigator.clipboard
    window.history.replaceState(null, '', '/')
  }
})

test('editorial detail preserves long identity, bundle SKU facts, partial ingredients and source layers', async () => {
  await render()
  assert.match(document.querySelector('.detail-identity h1').textContent, /아주 긴 제품 이름도 줄임표 없이 모두 보여 주는 테스트용 고양이 사료/)
  assert.match(document.body.textContent, /이미지 없음/)
  assert.equal(document.querySelector('.detail-identity-copy > .detail-package-summary').textContent, '한국 판매 규격 · 85 g × 6 · 규격 표기 미확인')
  assert.equal(document.querySelector('.detail-package-summary').querySelector('button, a, input, select'), null)
  assert.equal(document.querySelector('.detail-overview .detail-size-list'), null)
  assert.match(document.body.textContent, /습식 · 전연령/)
  assert.equal([...document.querySelectorAll('.detail-fact')].filter((node) => /사료 형태|대상 연령|레시피 종류|주요 레시피/.test(node.textContent)).length, 0)
  assert.match(document.body.textContent, /제품 특징소화/)
  assert.match(document.body.textContent, /제품 표기 대상실내묘/)
  assert.match(document.body.textContent, /직접 확인 원료닭/)
  assert.match(document.body.textContent, /향미 연관 원료참치/)
  assert.match(document.body.textContent, /일부 목록 · 2개/)
  assert.match(document.querySelector('.detail-summary-meta')?.textContent ?? '', /일부 목록 · 2개/)
  assert.match(document.body.textContent, /Grain-Free제품에 표기됨/)
  assert.match(document.body.textContent, /원재료 보기 →/)
  assert.doesNotMatch(document.body.textContent, /원재료와 출처 원문 →|전체 원재료와 출처 원문 →/)
  const packageDisclosure = [...document.querySelectorAll('summary')].find((node) => node.textContent.includes('판매 단위와 총중량'))
  assert.ok(packageDisclosure)
  packageDisclosure.parentElement.open = true
  assert.match(packageDisclosure.parentElement.textContent, /6개/)
  assert.match(packageDisclosure.parentElement.textContent, /510 g/)
  assert.match(packageDisclosure.parentElement.textContent, /미확인/)

  await click('원재료')
  const text = document.body.textContent
  assert.match(text, /목록에 없는 원료도 포함될 수 있습니다/)
  assert.match(document.querySelector('.detail-ingredient-list-compact')?.textContent ?? '', /참치닭고기/)
  assert.doesNotMatch(text, /정규화 목록|출처 원문|보조 전체 목록/)
  const summaries = [...document.querySelectorAll('summary')].map((node) => node.textContent)
  assert.deepEqual(summaries.filter((value) => /원문 보기|확인 원료 정보|다른 자료의 전체 원재료/.test(value)), [
    '원문 보기',
    '확인 원료 정보',
    '다른 자료의 전체 원재료',
  ])
  const source = [...document.querySelectorAll('summary')].find((node) => node.textContent === '원문 보기')
  assert.equal(source.parentElement.open, false)
  source.parentElement.open = true
  assert.match(source.parentElement.textContent, /참치, 닭고기, 기타 원료/)
  const evidence = [...document.querySelectorAll('summary')].find((node) => node.textContent === '확인 원료 정보')
  evidence.parentElement.open = true
  assert.match(evidence.parentElement.textContent, /직접 확인 원료닭/)
  assert.match(evidence.parentElement.textContent, /향미 연관 원료참치/)
  const supplemental = [...document.querySelectorAll('summary')].find((node) => node.textContent === '다른 자료의 전체 원재료')
  supplemental.parentElement.open = true
  assert.match(supplemental.parentElement.textContent, /일본 확인 · 현재 확인 배합 기준 · 전체 목록/)
  assert.match(supplemental.parentElement.textContent, /Tuna, chicken, broth, vitamins and minerals/)
})


test('ingredient tab applies only reviewed exact reading-help names while preserving raw source and order', async () => {
  const sourceNames = [
    'De-boned duck', 'duck meal', 'whole dried egg', 'peas', 'lentils', 'pea flour', 'tapioca', 'chickpeas',
    'chicken fat (preserved with mixed tocopherols)', 'flaxseed', 'natural flavour', 'salt', 'calcium carbonate',
    'dried chicory root', 'phosphoric acid', 'choline chloride', 'potassium chloride', 'vitamins', 'minerals', 'taurine', 'dried rosemary',
  ]
  const expectedDisplay = [
    '뼈를 제거한 오리', 'duck meal', '건조 전란', '완두콩', '렌틸콩', '완두콩 가루', '타피오카', '병아리콩',
    '닭 지방(혼합 토코페롤로 보존)', '아마씨', 'natural flavour', '소금', '탄산칼슘',
    '말린 치커리 뿌리', '인산', '염화콜린', '염화칼륨', '비타민', '미네랄', '타우린', '말린 로즈마리',
  ]
  const rawText = sourceNames.join(', ')
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{
      ...ingredients,
      variant_id: null,
      observation_scope: 'formula',
      market_code: null,
      completeness_status: 'full',
      raw_text: rawText,
      ingredient_names: sourceNames,
      ingredient_count: sourceNames.length,
      is_korea_market_observation: false,
      is_current_resolved_formula: true,
      supplemental_full_raw_text: null,
      supplemental_full_ingredient_names: [],
      supplemental_full_ingredient_count: 0,
    }])
    return Response.json([])
  }
  await act(async () => {
    root.render(createElement(app.ProductDetail, { key: 'ingredients-reading-help', product: target, onClose() {}, initialTab: 'ingredients' }))
    await Promise.resolve()
  })

  const list = document.querySelector('.detail-ingredient-list-compact')
  assert.ok(list)
  const displayed = [...list.querySelectorAll('span')].map((node) => node.textContent)
  assert.deepEqual(displayed, expectedDisplay)
  assert.equal(displayed.length, sourceNames.length)
  assert.equal(displayed[1], 'duck meal')
  assert.equal(displayed[10], 'natural flavour')
  assert.equal(document.querySelector('.detail-ingredient-reading-help')?.textContent, '한국어 읽기 도움')
  assert.doesNotMatch(document.body.textContent, /검토용/)

  const source = [...document.querySelectorAll('summary')].find((node) => node.textContent === '원문 보기')
  assert.ok(source)
  assert.equal(source.parentElement.open, false)
  source.parentElement.open = true
  assert.equal(source.parentElement.querySelector('.detail-ingredient-copy')?.textContent, rawText)
})

test('ingredient reading help never translates partial string matches', async () => {
  const sourceNames = ['chicken fat', 'pea flour concentrate', 'natural flavour']
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{
      ...ingredients,
      completeness_status: 'full',
      raw_text: sourceNames.join(', '),
      ingredient_names: sourceNames,
      ingredient_count: sourceNames.length,
      supplemental_full_raw_text: null,
      supplemental_full_ingredient_names: [],
      supplemental_full_ingredient_count: 0,
    }])
    return Response.json([])
  }
  await act(async () => {
    root.render(createElement(app.ProductDetail, { key: 'ingredients-exact-only', product: target, onClose() {}, initialTab: 'ingredients' }))
    await Promise.resolve()
  })
  const displayed = [...document.querySelectorAll('.detail-ingredient-list-compact span')].map((node) => node.textContent)
  assert.deepEqual(displayed, sourceNames)
  assert.equal(document.querySelector('.detail-ingredient-reading-help'), null)
})

test('ingredient tab uses normalized names as the primary body when source raw text is absent', async () => {
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{
      ...ingredients,
      completeness_status: 'full',
      raw_text: null,
      ingredient_names: ['De-boned duck', 'duck meal', 'natural flavour'],
      supplemental_full_raw_text: null,
      supplemental_full_ingredient_names: [],
      supplemental_full_ingredient_count: 0,
    }])
    return Response.json([])
  }
  await act(async () => {
    root.render(createElement(app.ProductDetail, { key: 'ingredients-no-raw', product: target, onClose() {}, initialTab: 'ingredients' }))
    await Promise.resolve()
  })
  assert.equal(document.querySelector('.detail-ingredient-list-compact')?.textContent ?? '', 'De-boned duckduck mealnatural flavour')
  assert.equal(document.querySelector('.detail-ingredient-reading-help'), null)
  assert.equal([...document.querySelectorAll('summary')].some((node) => node.textContent === '원문 보기'), false)
  assert.doesNotMatch(document.body.textContent, /출처 원문/)
})

test('detail keeps unmatched supplemental ingredient names separate from domestic label evidence', async () => {
  handler = async url => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{
      ...ingredients,
      raw_text: ' ',
      supplemental_full_raw_text: null,
      supplemental_full_ingredient_names: ['참치', '닭고기', '육수'],
      supplemental_full_ingredient_count: 3,
      supplemental_is_current_resolved_formula: false,
    }])
    return Response.json([])
  }
  await render()
  const summary = [...document.querySelectorAll('.detail-fact')].find(node => node.textContent.includes('참고 전체 목록'))
  assert.ok(summary, 'the overview does not present unverified international evidence as filling the domestic list')
  assert.match(summary.textContent, /한국 판매 제품과 같은 배합인지 미확인/)
  assert.doesNotMatch(document.body.textContent, /전체 목록 보완/)
  await click('원재료')
  assert.equal(document.querySelector('.detail-ingredient-list-compact')?.textContent, '참치닭고기')
  assert.equal(document.querySelector('.detail-ingredient-names-only')?.textContent, '원료명 목록 (원문 미확인)')
  const supplemental = [...document.querySelectorAll('summary')].find(node => node.textContent === '다른 자료의 전체 원재료')
  assert.ok(supplemental)
  await act(async () => { supplemental.parentElement.open = true })
  assert.match(supplemental.parentElement.textContent, /일본 확인.*한국 판매 제품과 같은 배합인지 미확인/)
  assert.match(supplemental.parentElement.textContent, /원료명 목록 \(원문 미확인\)/)
  assert.match(supplemental.parentElement.textContent, /참치, 닭고기, 육수/)
  assert.doesNotMatch(supplemental.parentElement.textContent, /출처 원문/)
})

test('ingredient tab falls back to source text when structured ingredient names are absent', async () => {
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{
      ...ingredients,
      completeness_status: 'full',
      raw_text: '참치 70% (원문 한정 표현), 미네랄',
      ingredient_names: [],
      supplemental_full_raw_text: null,
      supplemental_full_ingredient_names: [],
      supplemental_full_ingredient_count: 0,
    }])
    return Response.json([])
  }
  await act(async () => {
    root.render(createElement(app.ProductDetail, { key: 'ingredients-raw-only', product: target, onClose() {}, initialTab: 'ingredients' }))
    await Promise.resolve()
  })
  assert.match(document.querySelector('.detail-ingredient-copy')?.textContent ?? '', /참치 70% \(원문 한정 표현\), 미네랄/)
  assert.equal([...document.querySelectorAll('summary')].some((node) => node.textContent === '원문 보기'), false)
})

test('overview nutrition reuses the existing read, preserves qualifiers and missing values, and opens the full nutrition tab', async () => {
  let nutritionReads = 0
  const baseHandler = handler
  handler = async (url) => {
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) {
      nutritionReads += 1
      return Response.json([{ ...nutrition, fat_pct: null, fat_qualifier: null }])
    }
    return baseHandler(url)
  }
  await render()
  const glance = document.querySelector('.detail-nutrition-glance')
  assert.ok(glance)
  assert.deepEqual([...glance.querySelectorAll('dd')].map((node) => node.textContent), ['97 kcal/100g', '10% 이상'])
  assert.equal(nutritionReads, 1)
  await click('영양 보기 →')
  assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, '영양')
  assert.match(document.querySelector('.detail-nutrition-list').textContent, /조단백질10% 이상/)
  assert.equal(nutritionReads, 1, 'opening the complete values does not trigger a second read')
})

test('overview shortcuts move focus to the new tab before the originating button disappears', async () => {
  await render()
  for (const [label, key] of [['영양 보기 →', 'nutrition'], ['원재료 보기 →', 'ingredients']]) {
    const shortcut = [...document.querySelectorAll('button')].find((button) => button.textContent === label)
    assert.ok(shortcut)
    shortcut.focus()
    assert.equal(document.activeElement, shortcut)
    await click(label)
    const tab = document.getElementById(`detail-tab-${key}`)
    assert.equal(tab.getAttribute('aria-selected'), 'true')
    assert.equal(document.activeElement, tab)
    assert.equal(document.getElementById(tab.getAttribute('aria-controls')).hidden, false)
    await click('개요')
  }
})

test('overview omits repeated package facts for a confirmed single unit and omits an empty optional fact section', async () => {
  const single = {
    ...target,
    official_targets: [],
    features: [],
    official_recipe_traits: [],
  }
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json([{
      ...variants[0],
      variant_id: 'variant_single',
      package_size_text: '80 g',
      package_weight_g: 80,
      units_per_sale: 1,
      sale_total_weight_g: 80,
      sales_bundle_status: 'not_a_bundle',
    }])
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{ ...ingredients, completeness_status: 'full' }])
    return Response.json([])
  }
  await act(async () => {
    root.render(createElement(app.ProductDetail, { product: single, onClose() {} }))
    await Promise.resolve()
  })
  assert.equal(document.querySelector('.detail-package-summary').textContent, '한국 판매 규격 · 80 g')
  assert.equal([...document.querySelectorAll('.detail-overview h2')].some(node => node.textContent === '한국 판매 규격'), false)
  assert.equal([...document.querySelectorAll('summary')].some((node) => node.textContent.includes('판매 단위와 총중량')), false)
  assert.equal(document.querySelector('.detail-section-overview-facts'), null)
  assert.match(document.querySelector('.detail-summary-meta')?.textContent ?? '', /원료 표기:/)
  assert.match(document.body.textContent, /직접 확인 원료닭/)
  assert.match(document.body.textContent, /향미 연관 원료참치/)
})

test('overview falls back to a full ingredient count when no summary facts exist and leaves no empty fact wrapper', async () => {
  const product = {
    ...target,
    confirmed_present_ingredient_terms: [],
    direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [],
  }
  const names = Array.from({ length: 36 }, (_, index) => `ingredient-${index + 1}`)
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{
      ...ingredients,
      completeness_status: 'full',
      raw_text: names.join(', '),
      ingredient_names: names,
      ingredient_count: names.length,
      supplemental_full_raw_text: null,
      supplemental_full_ingredient_names: [],
      supplemental_full_ingredient_count: 0,
    }])
    return Response.json([])
  }
  await act(async () => {
    root.render(createElement(app.ProductDetail, { product, onClose() {} }))
    await Promise.resolve()
  })

  const summarySection = [...document.querySelectorAll('.detail-section')].find((node) => node.querySelector('h2')?.textContent === '원재료 요약')
  assert.ok(summarySection)
  assert.equal(summarySection.querySelector('.detail-summary-meta')?.textContent, '전체 원재료 36개 확인')
  assert.equal(summarySection.querySelector('.detail-fact-lines'), null)
  assert.match(summarySection.textContent, /원재료 보기 →/)
})

test('overview keeps package details unless the API confirms a matching single unit', async () => {
  const cases = [
    { key: 'bundle', package_size_text: '81 g × 6', sales_bundle_status: 'official_sales_bundle', package_weight_g: 81, units_per_sale: 6, sale_total_weight_g: 486 },
    { key: 'conflict', package_size_text: '81 g × 6', sales_bundle_status: 'official_sales_bundle', package_weight_g: 81, units_per_sale: 12, sale_total_weight_g: 972 },
    { key: 'unknown-status', package_size_text: '82 g', sales_bundle_status: null, package_weight_g: 82, units_per_sale: 1, sale_total_weight_g: 82 },
    { key: 'unknown-weight', package_size_text: '83 g', sales_bundle_status: 'not_a_bundle', package_weight_g: null, units_per_sale: 1, sale_total_weight_g: 83 },
    { key: 'mismatched-weight', package_size_text: '84 g', sales_bundle_status: 'not_a_bundle', package_weight_g: 84, units_per_sale: 1, sale_total_weight_g: 94 },
  ]
  for (const values of cases) {
    handler = async (url) => {
      if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json([{ ...variants[0], ...values, variant_id: `variant_${values.key}` }])
      return Response.json([])
    }
    await act(async () => {
      root.render(createElement(app.ProductDetail, { key: values.key, product: target, onClose() {} }))
      await Promise.resolve()
    })
    const conflict = values.key === 'conflict'
    assert.equal(document.querySelector('.detail-package-summary')?.textContent, `한국 판매 규격 · ${values.package_size_text}${conflict ? ' · 묶음 수량 확인 필요' : ''}`)
    assert.ok([...document.querySelectorAll('summary')].some((node) => node.textContent.includes('판매 단위와 총중량')))
    if (conflict) {
      const row = document.querySelector('.detail-variant-row')
      assert.match(row.textContent, /81 g × 6.*12개 · 표기와 다름.*묶음 수량 확인 후 판단/s)
      assert.doesNotMatch(row.textContent, /972 g/)
    }
  }
})

test('returning to overview aligns its actual first content and reselecting overview preserves scroll', async () => {
  await render()
  const stage = document.querySelector('.detail-stage')
  const topbar = document.querySelector('.detail-topbar')
  const tabs = document.querySelector('.detail-tabs')
  Object.defineProperties(stage, { scrollHeight: { value: 2000, configurable: true }, clientHeight: { value: 600, configurable: true } })
  stage.getBoundingClientRect = () => ({ top: 0, height: 600 })
  topbar.getBoundingClientRect = () => ({ top: 0, height: 40 })
  tabs.getBoundingClientRect = () => ({ top: 40, height: 40 })
  const nativeComputedStyle = window.getComputedStyle
  window.getComputedStyle = (node) => node === topbar ? { top: '0px' } : node === tabs ? { top: '40px' } : nativeComputedStyle(node)

  const nativeRect = window.HTMLElement.prototype.getBoundingClientRect
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this === stage) return { top: 0, height: 600 }
    if (this === topbar) return { top: 0, height: 40 }
    if (this === tabs) return { top: 40, height: 40 }
    if (this.classList?.contains('detail-section-heading')) return { top: 300 }
    if (this.classList?.contains('detail-section')) return { top: 240 }
    return nativeRect.call(this)
  }

  await click('영양')
  stage.scrollTop = 120
  await click('개요')
  assert.equal(stage.scrollTop, 280)

  stage.scrollTop = 333
  await click('개요')
  assert.equal(stage.scrollTop, 333)
  window.getComputedStyle = nativeComputedStyle
  window.HTMLElement.prototype.getBoundingClientRect = nativeRect
})
test('detail distinguishes equal unit weights from different sale-pack counts in exact evidence', async () => {
  const normal = handler
  const packs = [
    { ...variants[0], variant_id: 'variant_single', package_size_text: '85 g', units_per_sale: 1, sale_total_weight_g: 85 },
    { ...variants[0], package_size_text: '85 g' },
    { ...variants[0], variant_id: 'variant_written', package_size_text: '85 g × 12', units_per_sale: 12, sale_total_weight_g: 1020 },
  ]
  handler = async (url, init) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(packs)
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json([{
      ...nutrition, supplemental_nutrition_fields: ['energy'], supplemental_observation_scope: 'variant',
      supplemental_market_code: 'CA', supplemental_is_current_resolved_formula: false,
    }])
    if (url.pathname.endsWith('/product_detail_manufacturing_scope')) return Response.json([
      { product_id: target.product_id, variant_id: 'variant_single', observation_scope: 'variant', country_code: 'US' },
      { product_id: target.product_id, variant_id: 'variant_bundle', observation_scope: 'variant', country_code: 'TH' },
    ])
    return normal(url, init)
  }
  await render()
  assert.equal(document.querySelector('.detail-package-summary')?.textContent, '한국 판매 규격 · 85 g · 85 g × 6 · 85 g × 12')
  const overviewScope = document.querySelector('.detail-overview-nutrition-source')
  assert.match(overviewScope.textContent, /85 g × 6 제품에서 확인/)
  assert.doesNotMatch(overviewScope.textContent, /85 g × 12|85 g 제품에서 확인/)
  const supplementalNote = document.querySelector('.detail-nutrition-glance-energy .detail-nutrition-exception')
  assert.match(supplementalNote.textContent, /추가 자료 · 캐나다 · 별도 포장 기준 \(용량 미확인\) · 한국 판매 제품 적용 미확인/)
  assert.doesNotMatch(supplementalNote.textContent, /85 g/)
  assert.equal(document.querySelectorAll('.detail-nutrition-glance .detail-nutrition-exception').length, 1)
  const overviewIngredientScope = document.querySelector('.ingredient-source-scope')
  assert.match(overviewIngredientScope.textContent, /한국 자료 · 85 g × 6 제품에서 확인/)
  assert.doesNotMatch(overviewIngredientScope.textContent, /85 g × 12|85 g 제품에서 확인/)
  await click('영양')
  assert.equal(document.querySelector('#detail-panel-nutrition > .detail-section > .detail-nutrition-exception').textContent, supplementalNote.textContent)
  assert.match(document.querySelector('.detail-nutrition-source-disclosure').textContent, /85 g × 6 제품에서 확인/)
  await click('원재료')
  assert.match(document.querySelector('.detail-body').textContent, /85 g × 6 제품에서 확인/)
  await click('제조 · 유통')
  const observed = [...document.querySelectorAll('.detail-manufacturing-country-value')].map(el => el.textContent)
  assert.ok(observed.some(x => x.includes('미국85 g 포장에서 확인')))
  assert.ok(observed.some(x => x.includes('태국85 g × 6 포장에서 확인')))
})

test('nutrition keeps kcal per 100g, qualifiers, units and true unknowns', async () => {
  await render()
  await click('영양')
  const text = document.body.textContent
  assert.match(text, /97 kcal\/100g/)
  assert.match(text, /조단백질10% 이상/)
  assert.match(text, /조지방4\.5% 이상/)
  assert.match(text, /조섬유1% 이하/)
  assert.match(text, /수분80% 이하/)
  assert.equal([...document.querySelectorAll('.detail-nutrition-row')].some(row => row.querySelector('span')?.textContent === '조회분'), false)
  assert.match(text, /타우린800 mg\/kg 평균값/)
  assert.equal((text.match(/한국 확인 · 85 g × 6 제품에서 확인/g) ?? []).length, 1)
  assert.equal((text.match(/조회분 · 현재 확인 배합 기준으로 보완/g) ?? []).length, 1)
  assert.doesNotMatch(text, /자료 기준과 보완 범위|최소·최대·평균 등 출처의 한정자/)
  const record = document.querySelector('#detail-panel-nutrition .detail-nutrition-source-disclosure')
  assert.ok(record)
  assert.equal(record.open, false)
  assert.equal(document.querySelector('#detail-panel-nutrition > .detail-section > .detail-evidence-context'), null)
  assert.equal(record.querySelectorAll('.detail-nutrition-row').length, 0)
})

test('nutrition describes dry matter only for the dry-matter basis', async () => {
  const cases = [
    {
      key: 'dry',
      basis: 'dry_matter',
      expected: /수분을 뺀 비율입니다/,
      absent: /일반 표시값과 다른 기준의 자료입니다/,
    },
    {
      key: 'other',
      basis: 'as_fed_reference',
      expected: /일반 표시값과 다른 기준의 자료입니다/,
      absent: /수분을 뺀 비율입니다/,
    },
  ]

  for (const item of cases) {
    handler = async (url) => {
      if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json([{
        ...nutrition,
        supplemental_nutrition_fields: [],
        basis_specific_nutrition_basis: item.basis,
        basis_specific_nutrition_values: [{ nutrient_key: 'protein', raw_name: null, amount: 42, unit: '%', qualifier: 'reported' }],
      }])
      if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
      if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([ingredients])
      return Response.json([])
    }
    await act(async () => {
      root.render(createElement(app.ProductDetail, { key: item.key, product: target, onClose() {}, initialTab: 'nutrition' }))
      await Promise.resolve()
    })
    const text = document.querySelector('#detail-panel-nutrition')?.textContent ?? ''
    assert.match(text, item.expected)
    assert.doesNotMatch(text, item.absent)
    assert.match(text, /단백질42%/)
  }
})

test('detail leads with available dry-matter numbers without inventing standard values or missing rows', async () => {
  const official = {
    ...nutrition, protein_pct: null, protein_qualifier: null, fat_pct: null, fat_qualifier: null,
    fiber_pct: null, fiber_qualifier: null, moisture_pct: null, moisture_qualifier: null,
    ash_pct: null, ash_qualifier: null, additional_nutrients: [], supplemental_nutrition_fields: [],
    basis_specific_nutrition_basis: 'dry_matter',
    basis_specific_nutrition_values: [
      { nutrient_key: 'protein', amount: 39.4, unit: '%', qualifier: 'reported' },
      { nutrient_key: 'fat', amount: 11.9, unit: '%', qualifier: 'reported' },
      { nutrient_key: 'fiber', amount: 6, unit: '%', qualifier: 'reported' },
    ],
  }
  const normal = handler
  handler = async url => url.pathname.endsWith('/compare_product_nutrition_scoped') ? Response.json([official]) : normal(url)
  await render()
  assert.deepEqual([...document.querySelectorAll('.detail-nutrition-glance dd')].map(node => node.textContent), ['97 kcal/100g', '39.4%', '11.9%'])
  assert.match(document.querySelector('.detail-overview-nutrition').textContent, /수분을 제외한 값/)
  await click('영양 보기 →')
  const panel = document.querySelector('#detail-panel-nutrition')
  assert.deepEqual([...panel.querySelectorAll('.detail-nutrition-row strong')].map(node => node.textContent), ['39.4%', '11.9%', '6%'])
  assert.equal(panel.querySelectorAll('.detail-nutrition-list').length, 1, 'no empty standard-value list')
  assert.match(panel.querySelector('h3').textContent, /수분을 제외한 영양성분/)
  assert.doesNotMatch(panel.textContent, /건물 기준 자료만 확인|조회분미확인|수분미확인/)
  assert.equal(official.protein_pct, null, 'presentation never copies DM into the source row')
})

test('detail distinguishes request failure from an empty 200 response and retries only the failed resource', async () => {
  const calls = new Map()
  let failNutrition = true
  handler = async (url) => {
    const key = url.pathname.split('/').at(-1)
    calls.set(key, (calls.get(key) ?? 0) + 1)
    if (key === 'compare_product_nutrition_scoped' && failNutrition) {
      return new Response('temporary', { status: 503 })
    }
    return Response.json([])
  }

  await render()
  assert.match(document.querySelector('.detail-overview-nutrition [role="alert"]').textContent, /영양 정보를 불러오지 못했습니다/ )
  assert.equal(document.querySelector('.detail-nutrition-glance'), null, 'failed overview read is not presented as missing or zero')
  await click('영양')
  assert.ok(document.querySelector('[role="alert"]'))
  assert.match(document.querySelector('[role="alert"]').textContent, /영양 정보를 불러오지 못했습니다\.다시 시도/)
  assert.doesNotMatch(document.body.textContent, /확인된 영양 정보가 없습니다/)

  failNutrition = false
  await click('다시 시도')
  assert.equal(document.querySelector('[role="alert"]'), null)
  assert.match(document.body.textContent, /확인된 영양 정보가 없습니다/)
  for (const key of [
    'switch_current_variant_options',
    'compare_product_nutrition_scoped',
    'compare_product_ingredients_scoped',
  ]) assert.equal(calls.get(key), key === 'compare_product_nutrition_scoped' ? 2 : 1, `${key} only retries when it failed`)
  assert.equal(calls.has('product_detail_manufacturing'), false)
  assert.equal(calls.has('product_detail_markets'), false)
})

for (const [tab, expected] of [
  ['overview', ['switch_current_variant_options', 'compare_product_nutrition_scoped', 'compare_product_ingredients_scoped', 'effective_product_catalog_summary']],
  ['nutrition', ['switch_current_variant_options', 'compare_product_nutrition_scoped']],
  ['ingredients', ['switch_current_variant_options', 'compare_product_ingredients_scoped', 'effective_product_catalog_summary']],
  ['context', ['switch_current_variant_options', 'product_detail_manufacturing', 'product_detail_manufacturing_scope', 'product_detail_markets']],
]) {
  test('detail direct ' + tab + ' entry requests only visible resources and reuses them', async () => {
    const calls = [], normal = handler
    handler = async (url, init) => {
      calls.push(url.pathname.split('/').at(-1))
      return normal(url, init)
    }
    await render({ initialTab: tab, product: { ...target, ingredient_term_result_count: undefined } })
    assert.deepEqual([...calls].sort(), [...expected].sort())
    assert.equal(document.querySelector('.detail-package-summary').textContent, '한국 판매 규격 · 85 g × 6 · 규격 표기 미확인')
    const selectedLabel = document.querySelector('.detail-tabs [aria-selected="true"]').textContent
    await click('제조 · 유통')
    await click('영양')
    await click('원재료')
    await click('개요')
    await click(selectedLabel)
    assert.equal(document.querySelector('.detail-package-summary').textContent, '한국 판매 규격 · 85 g × 6 · 규격 표기 미확인')
    assert.equal(new Set(calls).size, calls.length, 'each resource is fetched once across tab round trips')
    assert.equal(calls.length, 7)
  })
}

test('detail package failure preserves only the known representative label until a successful retry', async () => {
  const known = { ...target, representative_package_size_text: '85 g × 12', variant_count: 2 }
  const unknown = { ...target, product_id: 'product_editorial_unknown_pack', representative_package_size_text: null }
  let reads = 0
  handler = async (url) => {
    if (!url.pathname.endsWith('/switch_current_variant_options')) return Response.json([])
    reads += 1
    if (url.searchParams.get('product_id') === 'eq.' + unknown.product_id || reads === 1) return new Response('fixture unavailable', { status: 503 })
    return Response.json([{ ...variants[0], package_size_text: '70 g', package_weight_g: 70, units_per_sale: 1, sale_total_weight_g: 70, sales_bundle_status: 'not_a_bundle' }, { ...variants[1], package_size_text: '100 g', package_weight_g: 100 }])
  }
  const summary = () => document.querySelector('.detail-package-summary')
  const alert = () => document.querySelector('.detail-identity [role="alert"]')
  await render({ product: known, initialTab: 'overview' })
  assert.match(alert().textContent, /판매 규격을 불러오지 못했습니다/)
  assert.equal(summary()?.textContent, '대표 판매 규격 · 85 g × 12')
  assert.equal(document.querySelector('.detail-variant-list'), null)
  await click('다시 시도')
  assert.equal(summary().textContent, '한국 판매 규격 · 70 g · 100 g')
  assert.equal(alert(), null)
  assert.equal(reads, 2)
  await render({ product: unknown, initialTab: 'overview' })
  assert.match(alert().textContent, /판매 규격을 불러오지 못했습니다/)
  assert.equal(summary(), null)
  assert.doesNotMatch(document.querySelector('.detail-identity').textContent, /85 g|70 g|100 g/)
  assert.equal(reads, 3)
})

test('shared package summary preserves API order, wraps long lists and resets during product changes', async () => {
  const nextProduct = { ...target, product_id: 'product_editorial0002', canonical_name: '다음 제품' }
  const finalProduct = { ...target, product_id: 'product_editorial0003', canonical_name: '규격 없는 제품' }
  const rows = Array.from({ length: 12 }, (_, index) => ({
    ...variants[0], variant_id: 'variant_long_' + index,
    package_size_text: index === 0 ? '120 g × 12' : (100 - index) + ' g',
    package_weight_g: index === 0 ? 120 : 100 - index,
    units_per_sale: index === 0 ? 12 : 1,
    sale_total_weight_g: index === 0 ? 1440 : 100 - index,
    sales_bundle_status: index === 0 ? 'official_sales_bundle' : 'not_a_bundle',
    display_rank: index + 1,
  }))
  let resolveNext, nextSignal, variantCalls = 0
  const pending = new Promise(resolve => { resolveNext = resolve })
  handler = async (url, init) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) {
      assert.equal(url.searchParams.get('order'), 'display_rank.asc,variant_id.asc')
      variantCalls++
      if (url.searchParams.get('product_id') === 'eq.' + nextProduct.product_id) { nextSignal = init.signal; return pending }
      if (url.searchParams.get('product_id') === 'eq.' + finalProduct.product_id) return Response.json([])
      return Response.json(rows)
    }
    return Response.json([])
  }
  await render({ initialTab: 'nutrition' })
  assert.equal(document.querySelector('.detail-package-summary').textContent, '한국 판매 규격 · ' + rows.map(row => row.package_size_text).join(' · '))
  await click('원재료')
  assert.equal(variantCalls, 1)
  await render({ product: nextProduct, initialTab: 'overview' })
  assert.equal(document.querySelector('.detail-package-summary').textContent, '판매 규격을 불러오는 중입니다.')
  assert.equal(document.querySelector('.detail-variant-list'), null)
  await render({ product: finalProduct, initialTab: 'context' })
  assert.equal(nextSignal.aborted, true)
  assert.equal(document.querySelector('.detail-package-summary').textContent, '확인된 판매 규격이 없습니다.')
  await act(async () => { resolveNext(Response.json([{ ...variants[0], product_id: nextProduct.product_id, package_size_text: '999 g' }])); await Promise.resolve() })
  assert.equal(document.querySelector('.detail-package-summary').textContent, '확인된 판매 규격이 없습니다.')
  assert.equal(variantCalls, 3)
})

test('detail retains pending reads across tab changes without treating unrequested data as empty', async () => {
  const normal = handler, calls = []
  let resolveNutrition, signal
  const pending = new Promise((resolve) => { resolveNutrition = resolve })
  handler = async (url, init) => {
    const endpoint = url.pathname.split('/').at(-1)
    calls.push(endpoint)
    if (endpoint === 'compare_product_nutrition_scoped') { signal = init.signal; return pending }
    return normal(url, init)
  }
  await render({ initialTab: 'context' })
  assert.equal(calls.includes('compare_product_nutrition_scoped'), false)
  await click('영양')
  assert.match(document.body.textContent, /영양 정보를 불러오는 중/)
  assert.doesNotMatch(document.body.textContent, /확인된 영양 정보가 없습니다/)
  await click('제조 · 유통')
  await click('영양')
  assert.equal(signal.aborted, false)
  assert.equal(calls.filter((item) => item === 'compare_product_nutrition_scoped').length, 1)
  await act(async () => { resolveNutrition(Response.json([nutrition])); await Promise.resolve() })
  assert.match(document.body.textContent, /97 kcal\/100g/)
})

test('detail product change requests the new initial tab rather than the previous product tab', async () => {
  const normal = handler, calls = []
  handler = async (url, init) => { calls.push(url.pathname.split('/').at(-1)); return normal(url, init) }
  await render({ initialTab: 'context' })
  calls.length = 0
  await render({ product: { ...target, product_id: 'product_editorial0002' }, initialTab: 'nutrition' })
  assert.deepEqual(calls.sort(), ['compare_product_nutrition_scoped', 'switch_current_variant_options'])
  assert.equal(document.querySelector('.detail-tabs [aria-selected="true"]').textContent, '영양')
})


test('comparison keeps supplemental nutrition and ingredient source layers behind non-empty disclosures', async () => {
  const nutritionWithBasis = {
    ...nutrition,
    basis_specific_nutrition_basis: 'dry_matter',
    basis_specific_nutrition_values: [
      { nutrient_key: 'protein', raw_name: '단백질', amount: 42, unit: '%', qualifier: 'min' },
    ],
  }
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json([nutritionWithBasis])
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([ingredients])
    return Response.json([])
  }

  await act(async () => {
    root.render(createElement(app.CompareView, {
      items: [{ product: target }],
      onClose() {},
      onRemove() {},
    }))
    await Promise.resolve()
  })

  const nutritionTab = [...document.querySelectorAll('.compare-tabs button')].find((node) => node.textContent.trim() === '영양')
  await act(async () => {
    nutritionTab.click()
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 20))
  })

  assert.match(document.body.textContent, /10% 이상/)
  assert.match(document.body.textContent, /4\.5% 이상/)
  assert.match(document.body.textContent, /1% 이하/)
  assert.match(document.body.textContent, /800 mg\/kg 평균값/)
  assert.match(document.body.textContent, /보완 자료 포함/)
  const nutritionDisclosure = [...document.querySelectorAll('.compare-evidence-disclosure')].find((node) => node.querySelector('summary')?.textContent.trim() === '원래 표기 보기')
  assert.ok(nutritionDisclosure)
  assert.equal(nutritionDisclosure.open, false)
  nutritionDisclosure.open = true
  assert.match(nutritionDisclosure.textContent, /추가 자료로 확인한 항목조회분/)
  assert.match(nutritionDisclosure.textContent, /추가 자료의 적용 범위/)
  assert.match(document.body.textContent, /수분을 제외한 영양성분단백질42% 이상/)

  const ingredientsTab = [...document.querySelectorAll('.compare-tabs button')].find((node) => node.textContent.trim() === '원재료')
  await act(async () => {
    ingredientsTab.click()
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 20))
  })

  assert.match(document.body.textContent, /일부 원료표 확인/)
  const scopeRow = [...document.querySelectorAll('.compare-row')].find((row) => row.querySelector('.compare-row-label')?.textContent.trim() === '적용 범위')
  assert.equal(scopeRow, undefined, 'routine source context belongs inside the source disclosure')
  const sourceDisclosure = [...document.querySelectorAll('.compare-evidence-disclosure')].find((node) => node.querySelector('summary')?.textContent.trim() === '출처 원문 보기')
  assert.ok(sourceDisclosure)
  assert.equal(sourceDisclosure.open, false)
  sourceDisclosure.open = true
  assert.match(sourceDisclosure.textContent, /한국 판매 제품 자료/)
  assert.match(sourceDisclosure.textContent, /85 g × 6 제품에서 확인/)
  assert.match(sourceDisclosure.textContent, /현재 확인 배합 전체 목록 보완/)
  assert.match(sourceDisclosure.textContent, /대표 확인 자료 · 출처 원문참치, 닭고기, 기타 원료/)
  assert.match(sourceDisclosure.textContent, /현재 확인 배합 전체 목록 · 출처 원문Tuna, chicken, broth, vitamins and minerals/)
})

test('ingredient comparison distinguishes ingredient names from source text in each evidence layer', async () => {
  const other = { ...target, product_id: 'product_other', canonical_name: '다른 사료' }
  const rows = [
    { ...ingredients, raw_text: '  ', supplemental_full_raw_text: null, supplemental_observation_scope: 'variant', supplemental_is_current_resolved_formula: false },
    { ...ingredients, product_id: other.product_id, supplemental_full_raw_text: null, supplemental_is_current_resolved_formula: false },
  ]
  handler = async url => Response.json(url.pathname.endsWith('/compare_product_ingredients_scoped') ? rows : [])
  await act(async () => {
    root.render(createElement(app.CompareView, { items: [target, other].map(product => ({ product })), initialTab: 'ingredients', onClose() {}, onRemove() {} }))
  })
  const [namesOnly, mixed] = document.querySelectorAll('.compare-table .compare-source-layers')
  assert.equal(namesOnly.closest('details').querySelector('summary').textContent, '원료명 목록 보기')
  assert.match(namesOnly.textContent, /대표 확인 자료 · 원료명 목록 \(원문 미확인\)참치, 닭고기/)
  assert.doesNotMatch(namesOnly.textContent, /출처 원문/)
  assert.equal(mixed.closest('details').querySelector('summary').textContent, '출처 원문 보기')
  assert.match(mixed.textContent, /대표 확인 자료 · 출처 원문참치, 닭고기, 기타 원료/)
  for (const layer of [namesOnly, mixed]) {
    assert.match(layer.textContent, /보조 전체 목록 · 원료명 목록 \(원문 미확인\)참치, 닭고기, 육수, 비타민·미네랄/)
    assert.match(layer.lastElementChild.textContent, /일본 자료.*한국 판매 제품과 같은 배합인지 미확인/)
  }
  assert.match(namesOnly.lastElementChild.textContent, /일본 자료 · 특정 포장 자료 \(용량 미확인\)/)
  assert.match(mixed.lastElementChild.textContent, /일본 자료 · 배합 자료/)
  assert.doesNotMatch(mixed.lastElementChild.textContent, /특정 포장 자료/)

})

test('comparison labels non-current supplemental ingredient sources as supporting material inside the source disclosure', async () => {
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([{
      ...ingredients,
      supplemental_is_current_resolved_formula: false,
    }])
    return Response.json([])
  }

  await act(async () => {
    root.render(createElement(app.CompareView, {
      items: [{ product: target }],
      onClose() {},
      onRemove() {},
      initialTab: 'ingredients',
    }))
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 20))
  })

  const sourceDisclosure = [...document.querySelectorAll('.compare-evidence-disclosure')].find((node) => node.querySelector('summary')?.textContent.trim() === '출처 원문 보기')
  assert.ok(sourceDisclosure)
  assert.equal(sourceDisclosure.open, false)
  sourceDisclosure.open = true
  assert.match(sourceDisclosure.textContent, /별도 참고 전체 목록/)
  assert.doesNotMatch(sourceDisclosure.textContent, /현재 확인 배합 전체 목록 보완/)
  assert.match(sourceDisclosure.textContent, /보조 전체 목록 · 출처 원문Tuna, chicken, broth, vitamins and minerals/)
  assert.doesNotMatch(sourceDisclosure.textContent, /현재 확인 배합 전체 목록 · 출처 원문/)
})

test('comparison renders provided-energy evidence without inventing an empty ingredient source disclosure', async () => {
  const noSupplementNutrition = { ...nutrition, supplemental_nutrition_fields: [] }
  const noSourceIngredients = {
    ...ingredients,
    raw_text: null,
    ingredient_names: [],
    supplemental_full_raw_text: null,
    supplemental_full_ingredient_names: [],
    supplemental_full_ingredient_count: 0,
  }
  handler = async (url) => {
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json(variants)
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json([noSupplementNutrition])
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([noSourceIngredients])
    return Response.json([])
  }

  await act(async () => {
    root.render(createElement(app.CompareView, {
      items: [{ product: target }],
      onClose() {},
      onRemove() {},
      initialTab: 'nutrition',
    }))
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 20))
  })
  const nutritionEvidence = [...document.querySelectorAll('.compare-evidence-disclosure')].find((node) => node.querySelector('summary')?.textContent.trim() === '원래 표기 보기')
  assert.ok(nutritionEvidence)
  assert.match(nutritionEvidence.textContent, /원래 열량 표기/)
  assert.match(nutritionEvidence.textContent, /97 kcal\/100g/)
  assert.doesNotMatch(nutritionEvidence.textContent, /추가 자료로 확인한 항목|추가 자료의 적용 범위/)

  const ingredientsTab = [...document.querySelectorAll('.compare-tabs button')].find((node) => node.textContent.trim() === '원재료')
  await act(async () => {
    ingredientsTab.click()
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 20))
  })
  assert.equal([...document.querySelectorAll('summary')].some((node) => node.textContent.trim() === '출처 원문 보기'), false)
  assert.match(document.body.textContent, /확인된 목록 없음/)
})


for (const [resource, endpoint, tab] of [
  ['nutrition', 'compare_product_nutrition_scoped', '개요'],
  ['ingredients', 'compare_product_ingredients_scoped', '원재료'],
  ['variants', 'switch_current_variant_options', '개요'],
  ['manufacturing', 'product_detail_manufacturing', '제조 · 유통'],
  ['markets', 'product_detail_markets', '제조 · 유통'],
]) {
  test('detail retry only reloads failed ' + resource + ' and preserves successful information', async () => {
    const normal = handler, calls = new Map()
    let resolveRetry
    const pending = new Promise((resolve) => { resolveRetry = resolve })
    handler = async (url) => {
      const key = url.pathname.split('/').at(-1)
      calls.set(key, (calls.get(key) ?? 0) + 1)
      if (key === endpoint && calls.get(key) === 1) return new Response('temporary server failure', { status: 500 })
      if (key === endpoint && calls.get(key) === 2) return pending
      return normal(url)
    }
    await render()
    if (tab !== '개요') await click(tab)
    const error = [...document.querySelectorAll('[role="alert"]')].find((node) => node.querySelector('button'))
    assert.ok(error, 'failed data offers a manual retry')
    const selectedTab = document.querySelector('.detail-tabs [aria-selected="true"]').textContent
    const firstCalls = new Map(calls)
    const trigger = error.querySelector('button')
    const focusAnchor = resource === 'variants' ? document.querySelector('.detail-identity h1') : document.querySelector('.detail-body')
    trigger.focus()
    await act(async () => { trigger.click(); trigger.click() })
    assert.ok(document.activeElement === focusAnchor, 'focus stays in the detail section when the retry button unmounts')
    assert.equal(document.querySelector('.detail-tabs [aria-selected="true"]').textContent, selectedTab)
    for (const [key, count] of firstCalls) {
      const retried = key === endpoint || (resource === 'manufacturing' && key === 'product_detail_manufacturing_scope')
      assert.equal(calls.get(key), count + (retried ? 1 : 0), key + ' request count during retry')
    }
    await click('개요')
    if (resource !== 'nutrition') assert.match(document.body.textContent, /97 kcal\/100g/, 'loaded nutrition stays visible')
    if (resource !== 'ingredients') assert.match(document.body.textContent, /일부 목록 · 2개/, 'loaded ingredients stay visible')
    const movedFocus = document.querySelector('.detail-tabs [aria-selected="true"]')
    movedFocus.focus()
    await act(async () => { resolveRetry(await normal(new URL('https://api.test/' + endpoint))); await Promise.resolve() })
    assert.ok(document.activeElement === movedFocus, 'a late response does not move focus back')
    assert.equal(document.querySelectorAll('[role="alert"]').length, 0)
    if (resource === 'nutrition') assert.match(document.body.textContent, /97 kcal\/100g/)
    assert.equal(calls.get(endpoint), 2, 'no automatic or duplicate retries')
  })
}

test('overview keeps the sourced ingredient label when independent classification fails', async () => {
  const normal = handler
  const product = { ...target, ingredient_term_result_count: null }
  let resolveFacts
  const heldFacts = new Promise(resolve => { resolveFacts = resolve })
  let factReads = 0, labelReads = 0
  handler = async (url) => {
    if (url.pathname.endsWith('/effective_product_catalog_summary')) {
      factReads += 1
      return factReads === 1 ? heldFacts : Response.json([target])
    }
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) labelReads += 1
    return normal(url)
  }
  await render({ product })
  const overview = () => [...document.querySelectorAll('.detail-section')].find(section => section.querySelector('h2')?.textContent === '원재료 요약')
  assert.match(overview().textContent, /원료 표기:.*자료 범위/s, 'the scoped label can render before classification')
  assert.doesNotMatch(overview().textContent, /직접 확인 원료|향미 연관 원료/)
  await act(async () => { resolveFacts(new Response('temporary failure', { status: 503 })); await Promise.resolve() })
  assert.match(overview().querySelector('[role="alert"]').textContent, /원료 확인 정보를 불러오지 못했습니다/)
  assert.match(overview().textContent, /일부 목록 · 2개.*원료 표기:.*자료 범위/s)
  await click('원재료 보기')
  assert.equal(document.querySelector('.detail-tabs [aria-selected="true"]').textContent, '원재료')
  await click('개요')
  await act(async () => overview().querySelector('[role="alert"] button').click())
  assert.match(overview().textContent, /직접 확인 원료.*향미 연관 원료/s)
  assert.equal(factReads, 2)
  assert.equal(labelReads, 1, 'the successfully loaded label is reused during tab changes and retry')
})

test('detail retry ignores a late previous-product response after product change', async () => {
  const normal = handler
  let nutritionCalls = 0, resolveOld, oldSignal
  const pending = new Promise((resolve) => { resolveOld = resolve })
  const nextProduct = { ...target, product_id: 'product_editorial0002', canonical_name: '다음 제품' }
  handler = async (url, init) => {
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) {
      if ((url.searchParams.get('p_product_ids') ?? '').includes(nextProduct.product_id)) return Response.json([{ ...nutrition, product_id: nextProduct.product_id, kcal_per_100g: 188 }])
      nutritionCalls += 1
      if (nutritionCalls === 1) return new Response('temporary failure', { status: 500 })
      oldSignal = init.signal
      return pending
    }
    return normal(url)
  }
  await render()
  await click('다시 시도')
  await act(async () => { root.render(createElement(app.ProductDetail, { product: nextProduct, onClose() {} })); await Promise.resolve() })
  assert.equal(oldSignal.aborted, true)
  assert.match(document.body.textContent, /188 kcal\/100g/)
  await act(async () => { resolveOld(Response.json([{ ...nutrition, kcal_per_100g: 999 }])); await Promise.resolve() })
  assert.match(document.body.textContent, /188 kcal\/100g/)
  assert.doesNotMatch(document.body.textContent, /999 kcal/)
})
