import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, test } from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from './vite-ssr-test-build.mjs'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'

const BASE = 'https://catfood.test/catfood_web/'
const dom = new JSDOM('<div id="root"></div>', { url: BASE })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.requestAnimationFrame = (callback) => setTimeout(() => callback(Date.now()), 0)
globalThis.cancelAnimationFrame = (handle) => clearTimeout(handle)
const { createRoot } = await import('react-dom/client')
const nativeFetch = globalThis.fetch
let app, root, temp
let requests = []
let failCurrentNutrition = false
let failCurrentVariants = false
let currentNutritionScope = 'variant'

function product(id, brand, name, overrides = {}) {
  return {
    product_id: id,
    brand,
    canonical_name: name,
    feed_type: '건식',
    life_stage: 'adult',
    display_image_url: null,
    representative_variant_id: null,
    representative_package_size_text: '1 kg',
    representative_package_weight_g: 1000,
    representative_units_per_sale: 1,
    representative_sale_total_weight_g: 1000,
    available_package_labels: ['1 kg'],
    variant_count: 1,
    has_variants: true,
    ingredient_declaration_count: 0,
    full_ingredient_declaration_count: 0,
    has_ingredient_details: false,
    has_full_ingredient_declaration: false,
    nutrition_panel_count: 1,
    has_nutrition_details: true,
    manufacturing_observation_count: 0,
    has_manufacturing_details: false,
    manufacturing_country_codes: [],
    market_observation_count: 0,
    has_market_details: false,
    assessed_market_country_codes: [],
    current_market_country_codes: [],
    formula_match_market_country_codes: [],
    ingredient_term_result_count: 0,
    confirmed_present_ingredient_terms: [],
    direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
    official_targets: [],
    features: [],
    recipe_families: [],
    recipe_details: [],
    official_recipe_traits: [],
    ...overrides,
  }
}

const current = product('product_current', 'AATU', '연어', {
  representative_variant_id: 'variant_current_1kg',
  available_package_labels: ['1 kg', '3 kg'],
})
const candidates = Array.from({ length: 5 }, (_, index) =>
  product(`product_candidate_${index + 1}`, index === 0 ? 'GO! SOLUTIONS' : `후보브랜드${index + 1}`, index === 0 ? 'LID 오리' : `후보 ${index + 1}`)
)
const items = candidates.map((value) => ({ product: value }))

function nutritionRow(productId, overrides = {}) {
  return {
    product_id: productId,
    variant_id: `variant_${productId}`,
    observation_scope: 'variant',
    market_code: 'KR',
    panel_type: 'source_declaration',
    protein_pct: 31,
    protein_qualifier: 'min',
    fat_pct: 15,
    fat_qualifier: 'min',
    fiber_pct: 3.5,
    fiber_qualifier: 'max',
    moisture_pct: 10,
    moisture_qualifier: 'max',
    ash_pct: 7.5,
    ash_qualifier: 'max',
    kcal_per_kg: null,
    kcal_per_100g: 422,
    energy_basis: 'direct_label',
    is_korea_market_observation: true,
    is_current_resolved_formula: false,
    additional_nutrients: [],
    additional_nutrient_count: 0,
    supplemental_nutrition_fields: [],
    supplemental_observation_scope: null,
    supplemental_market_code: null,
    supplemental_is_current_resolved_formula: false,
    basis_specific_nutrition_basis: null,
    basis_specific_nutrition_values: [],
    ...overrides,
  }
}

const currentNutrition = nutritionRow(current.product_id, {
  variant_id: 'variant_current_3kg',
  protein_pct: 33,
  fat_pct: 20,
  fiber_pct: 2,
  moisture_pct: 7,
  ash_pct: 9.5,
  kcal_per_100g: 370,
  additional_nutrients: [{ nutrient_key: 'calcium', raw_name: 'Calcium', amount: 1.6, unit: '%', qualifier: 'min' }],
  additional_nutrient_count: 1,
  supplemental_nutrition_fields: ['protein', 'fat', 'fiber', 'moisture', 'ash', 'additional_nutrients'],
  supplemental_observation_scope: 'product',
  supplemental_market_code: 'KR',
})
const candidateRows = candidates.map((value, index) => nutritionRow(value.product_id, {
  variant_id: index === 0 ? 'variant_candidate_7_26kg' : `variant_candidate_${index + 1}`,
  ash_pct: index === 0 ? null : 7.5,
}))

const currentVariants = [
  {
    product_id: current.product_id,
    variant_id: 'variant_current_1kg',
    package_size_text: '1 kg',
    package_weight_g: 1000,
    units_per_sale: 1,
    sale_total_weight_g: 1000,
    sales_bundle_status: 'not_a_bundle',
    display_rank: 1,
    variant_count: 2,
    formula_evidence_status: 'not_observed',
    recipe_families: [],
    recipe_details: [],
    official_recipe_traits: [],
    ingredient_term_result_count: 0,
    confirmed_present_ingredient_terms: [],
    direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
  },
  {
    product_id: current.product_id,
    variant_id: 'variant_current_3kg',
    package_size_text: '3 kg',
    package_weight_g: 3000,
    units_per_sale: 1,
    sale_total_weight_g: 3000,
    sales_bundle_status: 'not_a_bundle',
    display_rank: 2,
    variant_count: 2,
    formula_evidence_status: 'confirmed',
    recipe_families: [],
    recipe_details: [],
    official_recipe_traits: [],
    ingredient_term_result_count: 0,
    confirmed_present_ingredient_terms: [],
    direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
  },
]
const candidateVariants = Object.fromEntries(candidates.map((value, index) => [value.product_id, [{
  ...currentVariants[0],
  product_id: value.product_id,
  variant_id: index === 0 ? 'variant_candidate_7_26kg' : `variant_candidate_${index + 1}`,
  package_size_text: index === 0 ? '7.26 kg' : '1 kg',
  package_weight_g: index === 0 ? 7260 : 1000,
  variant_count: 1,
  formula_evidence_status: 'confirmed',
}]]))

async function bundle() {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.VITE_SUPABASE_URL': '"https://api.test"',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"test-key"',
    },
    build: { ssr: 'tests/entry.ts', write: false, minify: false },
  })
  const chunk = result.output.find((item) => item.type === 'chunk' && item.isEntry)
  const file = resolve(temp, 'switch-nutrition-comparison.mjs')
  await writeFile(file, chunk.code)
  return import(pathToFileURL(file).href)
}

before(async () => {
  await mkdir('node_modules/.cache', { recursive: true })
  temp = await mkdtemp(resolve('node_modules/.cache/catfood-switch-nutrition-tests-'))
  app = await bundle()
})

after(async () => {
  globalThis.fetch = nativeFetch
  dom.window.close()
  await rm(temp, { recursive: true })
})

beforeEach(() => {
  requests = []
  failCurrentNutrition = false
  failCurrentVariants = false
  currentNutritionScope = 'variant'
  document.body.innerHTML = '<div id="root"></div>'
  globalThis.fetch = window.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    requests.push(url)
    assert.equal(url.origin, 'https://api.test')
    const filter = productFilter(url) ?? ''
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) {
      if (filter === `in.(${current.product_id})`) {
        if (failCurrentNutrition) return new Response('current failed', { status: 500 })
        const row = currentNutritionScope === 'variant'
          ? currentNutrition
          : {
              ...currentNutrition,
              observation_scope: currentNutritionScope,
              variant_id: null,
              is_current_resolved_formula: currentNutritionScope === 'formula' ? false : currentNutrition.is_current_resolved_formula,
            }
        return Response.json([row])
      }
      if (filter === `in.(${candidates.map((value) => value.product_id).join(',')})`) return Response.json(candidateRows)
      if (filter === `in.(${candidates.slice(0, 2).map((value) => value.product_id).join(',')})`) return Response.json(candidateRows.slice(0, 2))
      return Response.json([])
    }
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([])
    if (url.pathname.endsWith('/switch_current_variant_options')) {
      const id = filter.replace(/^eq\./, '')
      if (id === current.product_id) {
        if (failCurrentVariants) return new Response('variant failed', { status: 500 })
        return Response.json(currentVariants)
      }
      return Response.json(candidateVariants[id] ?? [])
    }
    return Response.json([])
  }
})

afterEach(async () => {
  if (root) {
    await act(async () => root.unmount())
    root = null
  }
})

async function settle() {
  await act(async () => { await new Promise((resolvePromise) => setTimeout(resolvePromise, 50)) })
}

async function renderSwitch(overrides = {}) {
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, {
    items,
    currentProduct: current,
    currentVariantId: 'variant_current_1kg',
    currentVariantText: '1 kg',
    initialTab: 'nutrition',
    onClose() {},
    onRemove() {},
    ...overrides,
  })))
  await settle()
}

function mobileCurrentMetric(label) {
  const row = [...document.querySelectorAll('.compare-switch-mobile-nutrition .compare-mobile-two-product-field.is-metric')]
    .find((node) => node.querySelector('.compare-mobile-two-product-row-label')?.textContent.trim() === label)
  assert.ok(row, `mobile metric row missing: ${label}`)
  return row.querySelector('.compare-mobile-two-product-value.is-current')
}
function mobileCandidateMetric(label) {
  const row = [...document.querySelectorAll('.compare-switch-mobile-nutrition .compare-mobile-two-product-field.is-metric')]
    .find((node) => node.querySelector('.compare-mobile-two-product-row-label')?.textContent.trim() === label)
  assert.ok(row, `mobile metric row missing: ${label}`)
  return row.querySelector('.compare-mobile-two-product-value.is-candidate')
}
function mobileRecordValue(kind = 'current') {
  const row = [...document.querySelectorAll('.compare-switch-mobile-nutrition .compare-mobile-two-product-field')]
    .find((node) => node.querySelector('.compare-mobile-two-product-row-label')?.textContent.trim() === '원래 표기·자료')
  assert.ok(row, 'mobile record row missing')
  return row.querySelector(`.compare-mobile-two-product-value.is-${kind}`)
}
function desktopCurrentMetric(label) {
  const row = [...document.querySelectorAll('.compare-switch-nutrition-desktop .compare-row.is-metric')]
    .find((node) => node.querySelector('.compare-row-label')?.textContent.trim() === label)
  assert.ok(row, `desktop metric row missing: ${label}`)
  return row.querySelector('.compare-cell.is-current')
}

test('SWITCH nutrition keeps current evidence separate as the compared candidate changes', async (t) => {
  const candidate = candidateRows[1]
  const original = { kcal_per_100g: candidate.kcal_per_100g, additional_nutrients: candidate.additional_nutrients, additional_nutrient_count: candidate.additional_nutrient_count }
  candidate.kcal_per_100g = 300
  candidate.additional_nutrients = [{ nutrient_key: 'taurine', raw_name: 'Taurine', amount: 0.1, unit: '%', qualifier: 'min' }]
  candidate.additional_nutrient_count = 1
  t.after(() => Object.assign(candidate, original))
  await renderSwitch()

  assert.equal(document.querySelector('.comparison-highlights'), null, 'nutrition uses its primary comparison rather than repeating a summary')
  assert.match(document.querySelector('.compare-switch-mobile-nutrition .compare-energy-difference').textContent, /100g당 52 kcal.*높음/s)

  const nutritionFilters = requests
    .filter((url) => url.pathname.endsWith('/compare_product_nutrition_scoped'))
    .map((url) => productFilter(url))
  assert.ok(nutritionFilters.includes(`in.(${current.product_id})`))
  assert.ok(nutritionFilters.includes(`in.(${candidates.map((value) => value.product_id).join(',')})`))
  assert.equal(nutritionFilters.some((filter) => filter?.includes(current.product_id) && filter?.includes(candidates[0].product_id)), false)

  const mobile = document.querySelector('.compare-switch-mobile-nutrition')
  assert.ok(mobile)
  assert.equal(mobile.querySelectorAll('.compare-mobile-two-product-head').length, 0, 'do not repeat names before the column headers')
  const columns = [...mobile.querySelectorAll('th[scope="col"]')]
  assert.equal(columns.length, 2)
  assert.match(columns[0].textContent, /현재 사료 · 기준.*AATU.*연어/)
  assert.match(columns[1].textContent, /후보.*GO! SOLUTIONS.*LID 오리/)
  assert.equal(mobile.querySelectorAll('thead strong').length, 2, 'each full identity appears once')
  const actions = [...mobile.querySelectorAll('.compare-nutrition-actions td')]
  assert.equal(actions[0].getAttribute('headers'), columns[0].id)
  assert.equal(actions[0].querySelector('button'), null, 'the current food cannot be removed')
  assert.equal(actions[1].getAttribute('headers'), columns[1].id)
  assert.equal(actions[1].querySelectorAll('button').length, 2)
  assert.equal(actions[1].querySelector('button').getAttribute('aria-label'), 'GO! SOLUTIONS LID 오리 상세 보기')
  assert.match(mobile.textContent, /370 kcal\/100g/)
  assert.match(mobile.textContent, /422 kcal\/100g/)
  assert.match(mobile.textContent, /33% 이상/)
  assert.match(mobile.textContent, /31% 이상/)
  assert.equal(mobileCandidateMetric('조회분').textContent, '—')
  assert.equal(mobileCandidateMetric('칼슘').textContent, '—')
  assert.doesNotMatch(mobile.textContent, /타우린/, 'a different candidate must not create an empty row')
  assert.match(mobile.querySelector('.compare-mobile-switch-use-package').textContent, /사용 규격 · 1 kg/)
  assert.equal(mobile.querySelector('.compare-current-nutrition-evidence'), null)
  assert.match(mobile.textContent, /원래 표기 보기/)
  assert.match(mobile.textContent, /자료 범위/)
  assert.match(mobile.textContent, /한국 판매 제품 자료 · 3 kg 제품에서 확인 · 보완 자료 포함/)
  assert.match(mobile.textContent, /한국 판매 제품 자료 · 7.26 kg 제품에서 확인/)
  assert.match(mobile.textContent, /원래 열량 표기/)
  assert.match(mobile.textContent, /칼슘/)
  assert.match(mobile.textContent, /1.6% 이상/)

  const energy = mobileCurrentMetric('열량')
  assert.match(energy.textContent, /370 kcal\/100g/)
  assert.match(energy.textContent, /이 값은 3 kg 포장에서 확인/)

  for (const label of ['조단백질', '조지방', '조섬유', '수분', '조회분', '칼슘']) {
    const metric = mobileCurrentMetric(label)
    assert.equal(metric.querySelector('small'), null, `${label} must not repeat routine supplemental evidence`)
    assert.equal(metric.textContent.includes('3 kg'), false, `${label} must not inherit representative variant evidence`)
    assert.equal(metric.textContent.includes('다른 포장'), false, `${label} must not inherit representative package mismatch`)
  }

  const desktop = document.querySelector('.compare-switch-nutrition-desktop')
  assert.ok(desktop)
  assert.equal(desktop.querySelectorAll('.compare-product-head').length, 6)
  assert.match(desktop.querySelector('.compare-current-product-head').textContent, /AATU/)
  assert.match(desktop.querySelector('.compare-current-product-head').textContent, /연어/)
  assert.equal(desktop.querySelector('.compare-current-nutrition-evidence'), null)
  assert.match(desktopCurrentMetric('열량').textContent, /이 값은 3 kg 포장에서 확인/)
  assert.equal(desktopCurrentMetric('조단백질').querySelector('small'), null)
  assert.equal(desktop.querySelectorAll('.compare-remove').length, 5)
  assert.match(desktop.textContent, /타우린.*0.1% 이상/s, 'the desktop still describes every displayed candidate')

  assert.match(mobileCandidateMetric('열량').querySelector('.compare-energy-difference').textContent, /표시된 값 기준100g당 52 kcal 높음/)
  assert.equal(mobileCandidateMetric('조단백질').querySelector('.compare-energy-difference'), null)
  const desktopEnergy = desktopCurrentMetric('열량').closest('.compare-row')
  assert.match(desktopEnergy.querySelector('.compare-energy-difference').textContent, /52 kcal 높음/)
  await act(async () => document.querySelector('.compare-mobile-candidate-picker>button').click())
  await act(async () => document.querySelector(`.compare-mobile-candidate-options [data-product-id="${candidates[1].product_id}"]`).click())
  assert.match(mobileCandidateMetric('열량').querySelector('.compare-energy-difference').textContent, /100g당 70 kcal 낮음/)
  assert.equal(mobileCurrentMetric('타우린').textContent, '—')
  assert.equal(mobileCandidateMetric('타우린').textContent, '0.1% 이상')
  assert.match(mobileCurrentMetric('열량').textContent, /370 kcal\/100g.*이 값은 3 kg 포장에서 확인/s)
})

test('SWITCH candidate kg energy is normalized while the provided kg value remains in folded record', async () => {
  const row = candidateRows[0]
  const previousKg = row.kcal_per_kg
  const previous100g = row.kcal_per_100g
  row.kcal_per_kg = 3485
  row.kcal_per_100g = null
  try {
    await renderSwitch()
    const candidateEnergy = mobileCandidateMetric('열량')
    assert.equal(candidateEnergy.querySelector('.compare-energy-number').textContent.trim(), '348.5 kcal/100g')

    const candidateRecord = mobileRecordValue('candidate')
    assert.match(candidateRecord.textContent, /원래 표기 보기/)
    assert.match(candidateRecord.textContent, /원래 열량 표기/)
    assert.match(candidateRecord.textContent, /3,485 kcal\/kg/)

    const desktopEnergy = [...document.querySelectorAll('.compare-switch-nutrition-desktop .compare-row.is-metric')]
      .find((node) => node.querySelector('.compare-row-label')?.textContent.trim() === '열량')
    assert.ok(desktopEnergy)
    assert.match([...desktopEnergy.querySelectorAll('.compare-cell')][1].textContent, /348.5 kcal\/100g/)
  } finally {
    row.kcal_per_kg = previousKg
    row.kcal_per_100g = previous100g
  }
})

test('current nutrition failure keeps candidate values and retry, without implying an energy difference', async () => {
  failCurrentNutrition = true
  await renderSwitch()
  const alert = document.querySelector('.compare-switch-nutrition-notices [role="alert"]')
  assert.ok(alert)
  assert.match(alert.textContent, /현재 사료 영양 정보를 불러오지 못했습니다/)
  assert.match(mobileCandidateMetric('열량').textContent, /422 kcal\/100g/)
  assert.match(mobileCurrentMetric('열량').textContent, /조회 실패/)
  assert.equal(document.querySelector('.compare-energy-difference'), null)
  assert.equal(document.querySelector('.comparison-highlights'), null)
  assert.doesNotMatch(document.querySelector('.compare-table-wrap').textContent, /kcal (낮음|높음)/)
  const retry = [...alert.querySelectorAll('button')].find((button) => button.textContent.includes('현재 사료 다시 시도'))
  assert.ok(retry)
})

test('both failed nutrition reads recover independently while preserving the selected package', async () => {
  const fetchRow = window.fetch
  const attempts = { current: 0, candidate: 0 }
  let releaseCandidate
  const candidatePending = new Promise(resolve => { releaseCandidate = resolve })
  globalThis.fetch = window.fetch = async (input, init) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) {
      const side = productFilter(url) === `in.(${current.product_id})` ? 'current' : 'candidate'
      if (++attempts[side] === 1) return new Response('', {status:500})
      if (side === 'candidate') await candidatePending
    }
    return fetchRow(input, init)
  }
  await renderSwitch()
  const notices = document.querySelector('.compare-switch-nutrition-notices')
  assert.equal(notices.querySelectorAll('[role="alert"]').length, 2)
  assert.doesNotMatch(notices.textContent, /계속 표시/)
  assert.match(mobileCurrentMetric('열량').textContent, /조회 실패/)
  assert.match(mobileCandidateMetric('열량').textContent, /조회 실패/)
  await act(async () => notices.querySelector('button').click())
  assert.deepEqual(attempts, {current:2, candidate:1})
  assert.match(mobileCurrentMetric('열량').textContent, /370 kcal/)
  assert.match(mobileCandidateMetric('열량').textContent, /조회 실패/)
  await act(async () => notices.querySelector('button').click())
  assert.match(mobileCurrentMetric('열량').textContent, /370 kcal/)
  assert.match(mobileCandidateMetric('열량').textContent, /조회 중/)
  assert.equal(document.querySelector('.compare-energy-difference'), null)
  await act(async () => releaseCandidate())
  assert.deepEqual(attempts, {current:2, candidate:2})
  assert.match(mobileCandidateMetric('열량').textContent, /422 kcal/)
  assert.match(mobileCurrentMetric('열량').textContent, /3 kg/)
  assert.match(document.querySelector('.compare-switch-mobile-nutrition').textContent, /사용 규격 · 1 kg/)
  assert.match(document.querySelector('.compare-energy-difference').textContent, /52 kcal.*높음/s)
})

test('SWITCH ingredient tab retries only the failed selected current package lookup', async () => {
  failCurrentVariants = true
  const originalFetch = globalThis.fetch
  const currentIngredientReads = () => requests.filter(url => url.pathname.endsWith('/compare_product_ingredients_scoped')).length
  const scopedVariantReads = () => requests.filter(url => url.pathname.endsWith('/switch_current_variant_options') && productFilter(url) === `eq.${current.product_id}`).length
  try {
    await renderSwitch({initialTab:'ingredients', ingredientAvoidTerms:['salmon']})
    const panel=document.getElementById('compare-panel-ingredients')
    const nutritionBefore=requests.filter(url=>url.pathname.endsWith('/compare_product_nutrition_scoped')).length
    assert.equal(nutritionBefore,0)
    assert.match(panel.textContent,/선택한 포장 정보 조회 실패/)
    const retry=[...panel.querySelectorAll('button')].find(b=>b.textContent==='현재 사료 포장 정보 다시 불러오기')
    assert.ok(retry,'ingredient readers should not have to switch to nutrition to retry the package request')
    const ingredientCount=currentIngredientReads()
    const originalCount=scopedVariantReads()
    failCurrentVariants=false
    await act(async()=>{retry.focus();retry.click()})
    await settle()
    assert.equal(currentIngredientReads(),ingredientCount,'do not reread successful candidate or current ingredient data')
    assert.equal(scopedVariantReads(),originalCount+1)
    assert.equal(requests.filter(url=>url.pathname.endsWith('/compare_product_nutrition_scoped')).length,0)
    assert.equal(document.activeElement.id,'compare-tab-ingredients')
    assert.doesNotMatch(panel.textContent,/선택한 포장 정보 조회 실패/)
    assert.equal(panel.querySelector('.compare-current-ingredient-package-error'),null)
    assert.match(panel.textContent,/사용 규격 · 1 kg/)
  } finally {globalThis.fetch=originalFetch}
})

test('unknown current package stays unknown without inventing a package mismatch', async () => {
  await renderSwitch({ currentVariantId: null, currentVariantText: '사용 규격 모름' })
  const mobile = document.querySelector('.compare-switch-mobile-nutrition')
  assert.match(mobile.querySelector('.compare-mobile-switch-use-package').textContent, /사용 규격 · 모름/)
  const energy = mobileCurrentMetric('열량')
  assert.match(energy.textContent, /370 kcal\/100g/)
  assert.equal(energy.querySelector('small'), null)
  assert.match(mobileRecordValue('current').textContent, /3 kg 제품에서 확인/)
  assert.equal(mobileCurrentMetric('조단백질').querySelector('small'), null)
})

test('current variant lookup failure affects only known mismatching representative metric', async () => {
  failCurrentVariants = true
  await renderSwitch()
  const energy = mobileCurrentMetric('열량')
  assert.match(energy.textContent, /370 kcal\/100g/)
  assert.match(energy.textContent, /이 값은 사용 규격과 다른 포장에서 확인 · 포장 용량 조회 실패/)
  const protein = mobileCurrentMetric('조단백질')
  assert.equal(protein.querySelector('small'), null)
  assert.equal(protein.textContent.includes('조회 실패'), false)
  assert.equal(protein.textContent.includes('다른 포장'), false)
  const requests = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    requests.push(new URL(input).pathname)
    return originalFetch(input, init)
  }
  failCurrentVariants = false
  try {
    const retry = [...document.querySelectorAll('button')].find(button => button.textContent === '현재 사료 포장 용량 다시 불러오기')
    assert.ok(retry)
    await act(async () => retry.click())
    assert.deepEqual(requests, ['/rest/v1/switch_current_variant_options'])
    assert.match(energy.textContent, /370 kcal\/100g.*이 값은 3 kg 포장에서 확인/s)
    assert.match(document.querySelector('.compare-switch-mobile-nutrition').textContent,/사용 규격 · 1 kg/)
    assert.equal(document.querySelector('.compare-switch-nutrition-notices [role="alert"]'),null)
  } finally { globalThis.fetch = originalFetch }
})

test('product-scope representative nutrition keeps scope in folded record rather than every value', async () => {
  currentNutritionScope = 'product'
  await renderSwitch()
  assert.equal(mobileCurrentMetric('열량').querySelector('small'), null)
  assert.equal(mobileCurrentMetric('조단백질').querySelector('small'), null)
  assert.match(mobileRecordValue('current').textContent, /제품 자료/)
  assert.equal(mobileCurrentMetric('열량').textContent.includes('다른 포장'), false)
})

test('formula-scope uncertainty stays visible without leaking to product supplemental metrics', async () => {
  currentNutritionScope = 'formula'
  await renderSwitch()
  const energy = mobileCurrentMetric('열량')
  assert.match(energy.textContent, /현재 판매 제품과 같은 배합인지 미확인/)
  assert.equal(document.querySelector('.compare-energy-difference'), null, 'uncertain current formula cannot support a definite current-food difference')
  const protein = mobileCurrentMetric('조단백질')
  assert.equal(protein.querySelector('small'), null)
  assert.equal(protein.textContent.includes('같은 배합인지'), false)
  assert.match(mobileRecordValue('current').textContent, /한국 판매 제품과 배합이 같은지 확인되지 않은 자료/)
})

test('general two-product nutrition comparison keeps non-SWITCH values and full identity', async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = '<div id="root"></div>'
  const generalItems = items.slice(0, 2)
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, {
    items: generalItems,
    initialTab: 'nutrition',
    onClose() {},
    onRemove() {},
  })))
  await settle()
  const mobile = document.querySelector('.compare-mobile-two-product-nutrition')
  assert.ok(mobile)
  assert.match(mobile.querySelector('.compare-mobile-two-product-key').textContent, /GO! SOLUTIONS/)
  assert.match(mobile.querySelector('.compare-mobile-two-product-key').textContent, /LID 오리/)
  assert.match(mobile.textContent, /원래 표기 보기/)
  assert.equal(document.querySelector('.compare-switch-mobile-nutrition'), null)
  assert.equal(document.querySelector('.compare-current-product-head'), null)
  const currentRead = requests.find((url) => url.pathname.endsWith('/compare_product_nutrition_scoped') && productFilter(url) === `in.(${current.product_id})`)
  assert.equal(currentRead, undefined)
})


test('unresolved supplemental formula keeps its warning on supplemental values only', async () => {
  const previous = currentNutrition.supplemental_observation_scope
  currentNutrition.supplemental_observation_scope = 'formula'
  try {
    await renderSwitch()
    assert.match(mobileCurrentMetric('열량').textContent, /이 값은 3 kg 포장에서 확인/)
    assert.doesNotMatch(mobileCurrentMetric('열량').textContent, /같은 배합인지/)
    for (const label of ['조단백질', '칼슘']) {
      assert.match(mobileCurrentMetric(label).textContent, /현재 판매 제품과 같은 배합인지 미확인/)
      assert.doesNotMatch(mobileCurrentMetric(label).textContent, /3 kg/)
    }
    currentNutrition.supplemental_is_current_resolved_formula = true
    await act(async () => root.unmount())
    root = null
    await renderSwitch()
    assert.equal(mobileCurrentMetric('조단백질').querySelector('small'), null)
  } finally {
    currentNutrition.supplemental_observation_scope = previous
    currentNutrition.supplemental_is_current_resolved_formula = false
  }
})

test('candidate formula uncertainty is visible beside applicable numeric fields', async () => {
  const previous = { ...candidateRows[0] }
  Object.assign(candidateRows[0], { observation_scope: 'formula', variant_id: null,
    is_current_resolved_formula: false, supplemental_nutrition_fields: ['protein'],
    supplemental_observation_scope: 'product' })
  try {
    await renderSwitch()
    assert.match(mobileCandidateMetric('열량').textContent, /422 kcal\/100g.*현재 판매 제품과 같은 배합인지 미확인/)
    assert.equal(mobileCandidateMetric('열량').querySelector('.compare-energy-difference'), null)
    assert.match(mobileCandidateMetric('조단백질').textContent, /31% 이상/)
    assert.doesNotMatch(mobileCandidateMetric('조단백질').textContent, /같은 배합인지/)
    assert.match(mobileCandidateMetric('칼슘').textContent, /미확인/)
  } finally { Object.assign(candidateRows[0], previous) }
})

for (const [name, values, expected] of [
  ['kg precedence and decimal subtraction', { kcal_per_kg: 3485, kcal_per_100g: 422 }, '100g당 21.5 kcal 낮음'],
  ['equal provided energy', { kcal_per_kg: null, kcal_per_100g: 370 }, '100g당 표기 열량이 같아요'],
  ['missing candidate energy', { kcal_per_kg: null, kcal_per_100g: null }, null],
  ['invalid negative energy', { kcal_per_kg: null, kcal_per_100g: -1 }, null],
]) test(`current-food energy difference handles ${name}`, async () => {
  const previous = { ...candidateRows[0] }
  Object.assign(candidateRows[0], values)
  try {
    await renderSwitch()
    const difference = mobileCandidateMetric('열량').querySelector('.compare-energy-difference')
    if (expected == null) assert.equal(difference, null)
    else assert.ok(difference.textContent.includes(expected), difference.textContent)
  } finally { Object.assign(candidateRows[0], previous) }
})

for (const [name, isCurrent, patch, amount] of [
  ['unknown candidate source', false, { observation_scope: 'unknown', variant_id: null }, '422 kcal/100g'],
  ['unknown supplemental candidate source', false, { supplemental_nutrition_fields: ['energy'], supplemental_observation_scope: null }, '422 kcal/100g'],
  ['unknown current source', true, { observation_scope: 'unknown', variant_id: null }, '370 kcal/100g'],
]) test(`SWITCH displays ${name} only as reference, not a difference`, async () => {
  const row = isCurrent ? currentNutrition : candidateRows[0]
  const previous = { ...row }
  Object.assign(row, patch)
  try {
    await renderSwitch()
    const metric = isCurrent ? mobileCurrentMetric('열량') : mobileCandidateMetric('열량')
    assert.ok(metric.textContent.includes(amount))
    assert.match(metric.textContent, /자료 범위 미확인 · 참고 표기/)
    await act(async () => document.querySelector('.compare-nutrition-tools-mobile button').click())
    assert.equal(metric.querySelector('.compare-energy-bar'), null)
    assert.equal(mobileCandidateMetric('열량').querySelector('.compare-energy-difference'), null)
    const desktop = [...document.querySelectorAll('.compare-switch-nutrition-desktop .compare-row')]
      .find(row => row.querySelector('.compare-row-label')?.textContent.trim() === '열량')
    if (!isCurrent) assert.equal(desktop.querySelectorAll('.compare-energy-difference').length, candidates.length - 1)
    else assert.equal(desktop.querySelector('.compare-energy-difference'), null)
  } finally { Object.assign(row, previous) }
})

function productFilter(url) {
  const ids = url.searchParams.get('p_product_ids')
  return ids ? `in.(${JSON.parse(`[${ids.slice(1, -1)}]`).join(',')})` : url.searchParams.get('product_id')
}


test('SWITCH keeps current-food standard values separate from candidate dry-matter values', async () => {
  const normal = globalThis.fetch
  globalThis.fetch = window.fetch = async input => {
    const response = await normal(input)
    const url = new URL(String(input))
    if (!url.pathname.endsWith('/compare_product_nutrition_scoped')) return response
    const rows = await response.json()
    return Response.json(rows.map(row => row.product_id === candidates[0].product_id ? {
      ...row, protein_pct: null, fat_pct: null, fiber_pct: null, moisture_pct: null, ash_pct: null,
      additional_nutrients: [], supplemental_nutrition_fields: [],
      basis_specific_nutrition_basis: 'dry_matter',
      basis_specific_nutrition_values: [{ nutrient_key: 'protein', amount: 39.4, unit: '%', qualifier: 'reported' }],
    } : row))
  }
  await renderSwitch()
  assert.match(mobileCurrentMetric('조단백질').textContent, /33% 이상/)
  assert.equal(mobileCandidateMetric('조단백질').textContent, '—')
  assert.equal(mobileCurrentMetric('단백질').textContent, '—')
  assert.equal(mobileCandidateMetric('단백질').textContent, '39.4%')
  assert.equal(desktopCurrentMetric('단백질').textContent, '—')
  const basisRow = [...document.querySelectorAll('.compare-switch-nutrition-desktop .compare-row')].find(row => row.querySelector('.compare-row-label')?.textContent === '단백질')
  assert.match(document.querySelector('.compare-switch-mobile-nutrition').textContent, /수분을 제외한 영양성분/)
  assert.equal(basisRow.querySelectorAll('.compare-cell')[1].textContent, '39.4%')
})

test('comparison distinguishes an equal-weight bundle from the selected single pack in linked evidence', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = window.fetch = async (input, init) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/switch_current_variant_options') && productFilter(url) === `eq.${current.product_id}`) {
      return Response.json(currentVariants.map((pack, index) => ({
        ...pack,
        package_size_text: '85 g',
        package_weight_g: 85,
        units_per_sale: index ? 6 : 1,
        sale_total_weight_g: index ? 510 : 85,
        sales_bundle_status: index ? 'bundle' : 'not_a_bundle',
      })))
    }
    return originalFetch(input, init)
  }
  try {
    await renderSwitch({ currentVariantText: '85 g' })
    assert.match(document.querySelector('.compare-switch-mobile-nutrition').textContent, /사용 규격 · 85 g(?! ×)/)
    assert.match(mobileCurrentMetric('열량').textContent, /370 kcal\/100g.*이 값은 85 g × 6 포장에서 확인/s)
    assert.match(desktopCurrentMetric('열량').textContent, /370 kcal\/100g.*이 값은 85 g × 6 포장에서 확인/s)
    assert.match(mobileRecordValue('current').textContent, /85 g × 6 제품에서 확인/)
    assert.equal(mobileCurrentMetric('조단백질').querySelector('small'), null)
  } finally {
    globalThis.fetch = window.fetch = originalFetch
  }
})
