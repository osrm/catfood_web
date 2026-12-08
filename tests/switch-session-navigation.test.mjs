import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, test } from 'node:test'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from './vite-ssr-test-build.mjs'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { actWithNativeBack, waitForTraversal } from './native-history-act.mjs'

const BASE = 'https://catfood.test/catfood_web/'
const dom = new JSDOM('<div id="root"></div>', { url: BASE })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.sessionStorage = dom.window.sessionStorage
globalThis.requestAnimationFrame = callback => dom.window.setTimeout(() => callback(dom.window.performance.now()), 0)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const nativeFetch = globalThis.fetch
let app, root, temp
let catalogProducts = []
let variantsByProduct = new Map()
let failCatalogCount = 0
let failVariantCount = 0
let searchRuns = []
let considerations = []
let decisions = []
let resourceRequests = []
let holdDecision = null
let failDecisionCount = 0
let energyRows = []
let failEnergyCount = 0
let failEnergyPackages = false
let questionSources = []
let failQuestionSources = false
let sourceRequestIds = []
let sourceBatchFailureId = null

function energyRow(productId, amount, overrides = {}) {
  return { product_id: productId, variant_id: null, observation_scope: 'product', market_code: 'KR', kcal_per_kg: null, kcal_per_100g: amount, energy_basis: 'direct_label', is_current_resolved_formula: false, supplemental_nutrition_fields: [], ...overrides }
}

function product(id, name, overrides = {}) {
  return {
    product_id: id,
    brand: 'Test Brand',
    canonical_name: name,
    feed_type: '건식',
    life_stage: 'adult',
    display_image_url: null,
    representative_variant_id: null,
    representative_package_size_text: null,
    representative_package_weight_g: null,
    representative_units_per_sale: null,
    representative_sale_total_weight_g: null,
    variant_count: 0,
    has_variants: false,
    ingredient_declaration_count: 0,
    full_ingredient_declaration_count: 0,
    has_ingredient_details: false,
    has_full_ingredient_declaration: false,
    nutrition_panel_count: 0,
    has_nutrition_details: false,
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

function variant(productId, variantId, size = '1 kg', rank = 1) {
  return {
    product_id: productId,
    variant_id: variantId,
    package_size_text: size,
    package_weight_g: size === '1 kg' ? 1000 : 2000,
    units_per_sale: 1,
    sale_total_weight_g: size === '1 kg' ? 1000 : 2000,
    sales_bundle_status: null,
    display_rank: rank,
    variant_count: 2,
    formula_evidence_status: 'confirmed',
    recipe_families: ['poultry'],
    recipe_details: ['chicken'],
    official_recipe_traits: [],
    ingredient_term_result_count: 1,
    confirmed_present_ingredient_terms: ['chicken'],
    direct_evidence_ingredient_terms: ['chicken'],
    flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [],
    insufficient_evidence_ingredient_terms: [],
  }
}

const current = product('product_current', '현재 건식 사료', {
  brand: '현재브랜드', feed_type: '건식', life_stage: 'adult', variant_count: 2, has_variants: true,
  official_targets: ['indoor'], features: ['digestive'], recipe_families: ['poultry'], recipe_details: ['chicken'],
  confirmed_present_ingredient_terms: ['chicken'], direct_evidence_ingredient_terms: ['chicken'],
})
const candidateA = product('product_candidate_a', '전환 습식 A', {
  brand: '새브랜드A', feed_type: '습식', life_stage: 'adult', variant_count: 1, has_variants: true,
  official_targets: ['indoor'], features: ['digestive'], recipe_families: ['fish'], recipe_details: ['salmon'],
  reviewed_not_found_ingredient_terms: ['chicken'], manufacturing_country_codes: ['KR'], manufacturing_has_variant_scope: true,
})
const candidateB = product('product_candidate_b', '전환 습식 B', {
  brand: '새브랜드B', feed_type: '습식', life_stage: 'adult', variant_count: 1, has_variants: true,
  official_targets: ['indoor'], features: ['digestive'], recipe_families: ['fish'], recipe_details: ['tuna'],
  reviewed_not_found_ingredient_terms: ['chicken'],
})
const singleSku = product('product_single', '단일 규격 건식', {
  brand: '단일브랜드', feed_type: '건식', life_stage: 'adult', variant_count: 1, has_variants: true,
  official_targets: ['indoor'], recipe_families: ['poultry'], confirmed_present_ingredient_terms: ['chicken'],
})

async function bundle() {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.VITE_DECISION_INTAKE_ENABLED': '"true"',
      'import.meta.env.VITE_SUPABASE_URL': '"https://api.test"',
      'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"test-key"',
    },
    build: { ssr: 'tests/entry.ts', write: false, minify: false },
  })
  const chunk = result.output.find((item) => item.type === 'chunk' && item.isEntry)
  const file = resolve(temp, 'switch-session-navigation.mjs')
  await writeFile(file, chunk.code)
  return import(pathToFileURL(file).href)
}

before(async () => {
  await mkdir('node_modules/.cache', { recursive: true })
  temp = await mkdtemp(resolve('node_modules/.cache/catfood-switch-session-tests-'))
  app = await bundle()
})

after(async () => {
  globalThis.fetch = nativeFetch
  dom.window.close()
  await rm(temp, { recursive: true })
})

beforeEach(() => {
  catalogProducts = [current, candidateA, candidateB, singleSku]
  variantsByProduct = new Map([
    [current.product_id, [variant(current.product_id, 'variant_current_1', '1 kg', 1), variant(current.product_id, 'variant_current_2', '2 kg', 2)]],
    [singleSku.product_id, [variant(singleSku.product_id, 'variant_single_1', '1 kg', 1)]],
    [candidateA.product_id, [variant(candidateA.product_id, 'variant_candidate_a', '85 g', 1)]],
    [candidateB.product_id, [variant(candidateB.product_id, 'variant_candidate_b', '85 g', 1)]],
  ])
  failCatalogCount = 0
  failVariantCount = 0
  searchRuns = []
  considerations = []
  decisions = []
  resourceRequests = []
  holdDecision = null
  failDecisionCount = 0
  energyRows = []
  failEnergyCount = 0
  failEnergyPackages = false
  questionSources = []; failQuestionSources = false
  sourceRequestIds = []; sourceBatchFailureId = null
  sessionStorage.clear()
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  document.body.innerHTML = '<div id="root"></div>'
  installFetch()
})

afterEach(async () => {
  if (root) {
    await act(async () => root.unmount())
    root = null
  }
})

function installFetch() {
  globalThis.fetch = window.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    assert.equal(url.origin, 'https://api.test')
    resourceRequests.push(url.pathname)
    if (url.pathname.endsWith('/effective_product_catalog_summary')) {
      if (failCatalogCount > 0) {
        failCatalogCount -= 1
        return new Response('temporary catalog failure', { status: 503 })
      }
      return Response.json(catalogProducts)
    }
    if (url.pathname.endsWith('/switch_current_variant_options')) {
      if (url.searchParams.has('variant_id') && failEnergyPackages) return new Response('', {status: 503})
      const productFilter = url.searchParams.get('product_id')
      if (productFilter?.startsWith('eq.')) {
        if (failVariantCount > 0) {
          failVariantCount -= 1
          return new Response('temporary variant failure', { status: 503 })
        }
        return Response.json(variantsByProduct.get(productFilter.slice(3)) ?? [])
      }
      return Response.json([...variantsByProduct.values()].flat().map((row) => ({
        product_id: row.product_id,
        variant_id: row.variant_id,
        package_size_text: row.package_size_text,
        package_weight_g: row.package_weight_g,
        units_per_sale: row.units_per_sale,
        sale_total_weight_g: row.sale_total_weight_g,
        display_rank: row.display_rank,
      })))
    }
    if (url.pathname.endsWith('/compare_product_nutrition')) {
      if (failEnergyCount > 0) { failEnergyCount--; return new Response('', {status: 503}) }
      return Response.json(energyRows)
    }
    if (url.pathname.endsWith('/list_product_ingredient_sources') || url.pathname.endsWith('/compare_product_ingredients_scoped')) {
      const raw = url.searchParams.get('p_product_ids') ?? url.searchParams.get('product_id')
      const ids = raw?.startsWith('{') ? JSON.parse(raw.replace('{','[').replace('}',']')) : raw?.startsWith('in.(') ? raw.slice(4,-1).split(',').map(value => value.replace(/^"|"$/g, '')) : null
      sourceRequestIds.push(ids)
      if (sourceBatchFailureId && ids?.includes(sourceBatchFailureId)) return new Response('', {status:503})
      return failQuestionSources ? new Response('',{status:503}) : Response.json(ids ? questionSources.filter(row => ids.includes(row.product_id)) : questionSources)
    }
    if (url.pathname.endsWith('/search-runs')) {
      searchRuns.push(JSON.parse(init.body))
      return Response.json({ search_run_id: `run-${searchRuns.length}` })
    }
    if (url.pathname.endsWith('/considerations')) {
      considerations.push(JSON.parse(init.body))
      return Response.json({ status: 'recorded' })
    }
    if (url.pathname.endsWith('/decisions')) {
      decisions.push(JSON.parse(init.body))
      if (failDecisionCount > 0) { failDecisionCount -= 1; return new Response('', { status: 503 }) }
      if (holdDecision) return holdDecision()
      return Response.json({ status: 'recorded' })
    }
    if (url.pathname.includes('/compare_product_') || url.pathname.includes('/product_')) return Response.json([])
    return Response.json([])
  }
}

const all = (selector) => [...document.querySelectorAll(selector)]
const exactButton = (text) => all('button').find((node) => node.textContent.trim() === text)
const variantButton = (text) => all('.switch-sku-option').find((node) => node.textContent.includes(text))
const button = (text) => all('button').find((node) => node.textContent.includes(text))

async function click(target) {
  const node = typeof target === 'string' ? button(target) : target
  assert.ok(node, `missing button: ${target}`)
  assert.equal(node.disabled, false, `disabled button: ${node.textContent}`)
  await actWithNativeBack(() => node.click())
}

async function inputValue(element, value) {
  assert.ok(element)
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(element, value)
    element.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}

async function waitForUi(predicate, message, timeoutMs = 2500) {
  if (predicate()) return
  await new Promise((resolvePromise, rejectPromise) => {
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      observer.disconnect()
      window.removeEventListener('popstate', check)
      window.clearTimeout(timeout)
      error ? rejectPromise(error) : resolvePromise()
    }
    const check = () => {
      try { if (predicate()) finish() } catch (error) { finish(error) }
    }
    const observer = new window.MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true })
    window.addEventListener('popstate', check)
    const timeout = window.setTimeout(() => finish(new Error(`UI condition not reached: ${message}\n${document.body.textContent.slice(0, 1200)}`)), timeoutMs)
    check()
  })
}

async function renderApp({ preserveHistory = false } = {}) {
  if (!preserveHistory) window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.App)))
  await waitForUi(() => document.body.textContent.includes(`제품 ${catalogProducts.length}개`) || document.body.textContent.includes('연결 오류'), 'catalog settles')
}

async function remountApp(ready = () => document.body.textContent.includes(`제품 ${catalogProducts.length}개`) || document.body.textContent.includes('연결 오류')) {
  await act(async () => root.unmount())
  root = null
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.App)))
  await waitForUi(ready, 'remounted catalog settles')
}

async function chooseCurrent(productName = current.canonical_name) {
  const input = document.querySelector('.switch-find-search input')
  await inputValue(input, productName)
  await waitForUi(() => all('.switch-find-result').some((node) => node.textContent.includes(productName)), 'current product search result')
  await click(all('.switch-find-result').find((node) => node.textContent.includes(productName)))
  await waitForUi(() => document.querySelector('.switch-sku-list') !== null, 'SKU step')
}

async function reachResultsWithConditions({ variantMode = 'variant', avoidIngredient = true } = {}) {
  await chooseCurrent()
  if (variantMode === 'variant') {
    await waitForUi(() => variantButton('1 kg') !== undefined, 'variant option')
    await click(variantButton('1 kg'))
    await click(exactButton('다음 →'))
  } else {
    await click('사용 규격을 모르겠어요')
  }
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'CHANGE step')
  await click(exactButton('습식'))
  const ingredient = document.querySelector('.switch-current-ingredients button')
  if (ingredient && avoidIngredient) await click(ingredient)
  await waitForUi(() => document.querySelector('.switch-inline-keep'), 'KEEP step')
  if (exactButton('실내묘')) await click(exactButton('실내묘'))
  await click('후보 제품 보기')
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'results step')
}

test('ingredient read failure leaves independent results usable and preserves filters', async () => {
  const original = globalThis.fetch
  globalThis.fetch = window.fetch = async (input, init) => {
    if (String(input).includes('/effective_product_catalog_summary') && String(input).includes('ingredient_term_result_count')) return new Response('Temporary failure', { status: 503 })
    return original(input, init)
  }
  await renderApp()
  await chooseCurrent()
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  await waitForUi(() => document.querySelector('.catalog-inline-state[role="alert"]'), 'ingredient error is visible in the edit step')
  assert.match(document.body.textContent, /무엇을 바꾸고 싶나요/)
  assert.equal(document.querySelector('.switch-current-ingredients'), null)
  await click(exactButton('습식'))
  await click('후보 제품 보기')
  await waitForUi(() => document.querySelector('.switch-candidate-list'), 'base results remain available')
  assert.match(document.querySelector('.switch-results-stage').textContent, /원료 확인 정보를 불러오지 못했습니다/)
  assert.doesNotMatch(document.querySelector('.switch-results-stage').textContent, /포함이 확인된 제품은 제외했어요/)
  assert.equal(session().change.feedType, '습식')
  assert.deepEqual(session().ingredientAvoidTerms, [])
  globalThis.fetch = window.fetch = original
  await click(document.querySelector('.catalog-inline-state .state-retry'))
  await waitForUi(() => document.querySelector('.switch-candidate-list'), 'candidate results after successful read')
  assert.equal(session().change.feedType, '습식')
})

test('ingredient read failure blocks only evidence-dependent results and lets the user edit', async () => {
  const original = globalThis.fetch
  await renderApp()
  await reachResultsWithConditions()
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])
  globalThis.fetch = window.fetch = async (input, init) => {
    if (String(input).includes('/effective_product_catalog_summary') && String(input).includes('ingredient_term_result_count')) return new Response('Temporary failure', { status: 503 })
    return original(input, init)
  }
  await remountApp()
  await waitForUi(() => document.querySelector('.catalog-inline-state[role="alert"]'), 'restored results report the failed evidence request')
  assert.equal(document.querySelector('.switch-candidate-list'), null)
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])
  assert.match(document.body.textContent, /원료 정보를 확인하기 전에는 새 후보를 표시하지 않습니다/)
  await click(exactButton('조건 수정'))
  assert.match(document.body.textContent, /무엇을 바꾸고 싶나요/)
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])
  await click(exactButton('닭 ×'))
  await click('후보 제품 보기')
  await waitForUi(() => document.querySelector('.switch-candidate-list'), 'independent criteria work without recovering the ingredient read')
  assert.deepEqual(session().ingredientAvoidTerms, [])
  globalThis.fetch = window.fetch = original
})

test('restoring a general result does not load all ingredient evidence until the editor needs it', async () => {
  await renderApp()
  await reachResultsWithConditions({ avoidIngredient: false })
  assert.deepEqual(session().ingredientAvoidTerms, [])
  const original = globalThis.fetch
  let ingredientReads = 0
  globalThis.fetch = window.fetch = async (input, init) => {
    if (String(input).includes('/effective_product_catalog_summary') && String(input).includes('ingredient_term_result_count')) ingredientReads++
    return original(input, init)
  }
  try {
    await remountApp()
    await waitForUi(() => document.querySelector('.switch-candidate-row'), 'general results restore')
    assert.equal(ingredientReads, 0)
    await click(exactButton('조건 수정'))
    await waitForUi(() => document.querySelector('.switch-current-ingredients button'), 'editing loads ingredient evidence')
    assert.equal(ingredientReads, 1)
    assert.deepEqual(session().ingredientAvoidTerms, [])
  } finally { globalThis.fetch = window.fetch = original }
})

test('already selected comparisons survive an ingredient outage without a new ingredient verdict', async () => {
  const original = globalThis.fetch
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate(candidateA.canonical_name)
  await click('비교에 추가')
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  globalThis.fetch = window.fetch = async (input, init) => {
    if (String(input).includes('/effective_product_catalog_summary') && String(input).includes('ingredient_term_result_count')) return new Response('Temporary failure', { status: 503 })
    return original(input, init)
  }
  try {
    await remountApp()
    await waitForUi(() => document.querySelector('.catalog-inline-state[role="alert"]'), 'failed ingredient evidence')
    assert.equal(document.querySelector('.switch-candidate-list'), null)
    await click(exactButton('담아둔 후보 영양 비교하기'))
    await waitForUi(() => document.querySelector('.compare-stage'), 'saved comparison opens')
    assert.equal(session().compareTab, 'nutrition')
    assert.match(document.querySelector('.compare-stage').textContent, new RegExp(candidateA.canonical_name))
    assert.equal(document.querySelector('.journey-retain'), null)
    await remountApp()
    await waitForUi(() => document.querySelector('.compare-stage'), 'open comparison restores after reload')
    assert.equal(session().compareTab, 'nutrition')
    assert.deepEqual(session().compareIds, [candidateA.product_id])
    await click('후보 화면으로')
    await waitForUi(() => exactButton('조건 수정') && !document.querySelector('.compare-stage'), 'return to truthful results fallback')
  } finally { globalThis.fetch = window.fetch = original }
})

async function selectCandidate(name = candidateA.canonical_name) {
  const row = all('.switch-candidate-row').find((node) => node.textContent.includes(name))
  assert.ok(row, `missing candidate ${name}`)
  await click(row)
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'candidate inspector')
}

async function browserBack(predicate, message) {
  await act(() => waitForTraversal(() => window.history.back()))
  await waitForUi(predicate, message)
}

async function browserForward(predicate, message) {
  await act(() => waitForTraversal(() => window.history.forward()))
  await waitForUi(predicate, message)
}

function session() {
  const value = app.readSwitchSession(sessionStorage)
  assert.ok(value, 'expected SWITCH session snapshot')
  return value
}

test('SWITCH KEEP adult offers explicit all-life-stage candidates with original age labels and session persistence', async () => {
  catalogProducts = [
    current,
    { ...candidateA, life_stage: 'all_life_stages' },
    candidateB,
    { ...singleSku, feed_type: '습식', life_stage: 'senior' },
  ]
  await renderApp()
  await chooseCurrent()
  await waitForUi(() => variantButton('1 kg') !== undefined, 'current variant')
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  await click(exactButton('습식'))
  await click(exactButton('성묘 유지'))
  assert.ok(exactButton('전연령도 함께 보기'), 'only adult KEEP offers explicit extra age')
  await click('후보 제품 보기')
  assert.deepEqual(all('.switch-candidate-row').map(x => x.textContent.includes(candidateB.canonical_name)), [true])
  await click('조건 수정')
  await click(exactButton('전연령도 함께 보기'))
  assert.equal(session().includeAllLifeStages, true)
  await click('후보 제품 보기')
  assert.equal(all('.switch-candidate-row').length, 2, 'adult and all-life-stages are visible; senior stays excluded')
  assert.match(document.querySelector('.switch-session-bar').textContent, /성묘.*전연령/)
  assert.match(document.querySelector('.switch-candidate-pane').textContent, /전연령을 성묘 전용으로 바꾸어 표시하지 않습니다/)
  const allLifeRow = all('.switch-candidate-row').find(x => x.textContent.includes(candidateA.canonical_name))
  assert.ok(allLifeRow)
  assert.match(allLifeRow.textContent, /전연령/)
  assert.doesNotMatch(allLifeRow.textContent, /성묘 표기/)
  await selectCandidate(candidateA.canonical_name)
  assert.match(document.querySelector('.switch-inspector-decision').textContent, /전연령 표기/)
  await remountApp()
  assert.equal(session().includeAllLifeStages, true)
  assert.equal(all('.switch-candidate-row').length, 2, 'the explicit alternative survives reload')
  await click('조건 수정')
  await click(exactButton('전연령도 함께 보기'))
  assert.equal(session().includeAllLifeStages, false)
  await click('후보 제품 보기')
  assert.equal(all('.switch-candidate-row').length, 1)
  assert.ok(all('.switch-candidate-row')[0].textContent.includes(candidateB.canonical_name))
})

test('SWITCH CHANGE adult can include all-life-stage products but resets the alternative when age changes', async () => {
  catalogProducts = [
    { ...current, life_stage: 'senior' },
    { ...candidateA, life_stage: 'all_life_stages' },
    candidateB,
  ]
  await renderApp()
  await chooseCurrent()
  await waitForUi(() => variantButton('1 kg') !== undefined, 'current variant')
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  await click(exactButton('성묘'))
  await click(exactButton('전연령도 함께 보기'))
  assert.equal(session().includeAllLifeStages, true)
  await click('후보 제품 보기')
  assert.equal(all('.switch-candidate-row').length, 2)
  await click('조건 수정')
  await click(exactButton('성묘'))
  assert.equal(session().includeAllLifeStages, false)
  await click(exactButton('키튼'))
  assert.equal(session().change.lifeStage, 'kitten')
  await click('후보 제품 보기')
  assert.equal(all('.switch-candidate-row').length, 0, 'neither adult nor all-life-stage is mislabeled kitten')
})

test('legacy SWITCH snapshots default to age-exact selection and reject stale all-life-stage options', () => {
  const base = app.createInitialSwitchSession()
  const adult = { ...base, currentProductId: current.product_id, keep: { ...base.keep, lifeStage: 'adult' }, includeAllLifeStages: true }
  assert.equal(app.parseSwitchSessionState(adult).includeAllLifeStages, true)
  assert.equal(app.parseSwitchSessionState({ ...adult, includeAllLifeStages: undefined }).includeAllLifeStages, false)
  assert.equal(app.parseSwitchSessionState({ ...adult, keep: { ...base.keep, lifeStage: 'senior' } }).includeAllLifeStages, false)
  assert.equal(app.parseSwitchSessionState({ ...adult, currentProductId: null }).includeAllLifeStages, false)
  assert.notEqual(app.switchSelectionKey(adult), app.switchSelectionKey({ ...adult, includeAllLifeStages: false }))
})

test('versioned SWITCH snapshot rejects corrupt/unknown data and storage failures stay non-fatal', () => {
  sessionStorage.setItem('catfood.switch-session.v1', '{not json')
  assert.equal(app.readSwitchSession(sessionStorage), null)
  sessionStorage.setItem('catfood.switch-session.v1', JSON.stringify({ version: 999, state: {} }))
  assert.equal(app.readSwitchSession(sessionStorage), null)
  const blocked = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }
  assert.equal(app.readSwitchSession(blocked), null)
  assert.doesNotThrow(() => app.writeSwitchSession(app.createInitialSwitchSession('보존'), blocked))
})

test('refresh restores an actual SKU and explicit unknown SKU is not replaced by a single available variant', async () => {
  await renderApp()
  await chooseCurrent()
  await waitForUi(() => variantButton('1 kg') !== undefined, 'actual SKU')
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'change before refresh')
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  await remountApp()
  assert.match(document.body.textContent, /무엇을 바꾸고 싶나요/)
  assert.match(document.querySelector('.switch-context-product').textContent, /사용 규격 · 1 kg/)
  assert.equal(session().variantSelection.variantId, 'variant_current_1')

  await click('현재 사료 다시 선택')
  await waitForUi(() => document.body.textContent.includes('현재 먹이는 사료를 찾으세요'), 'current reset')
  await chooseCurrent(singleSku.canonical_name)
  await waitForUi(() => variantButton('1 kg') !== undefined, 'single SKU auto available')
  await click('사용 규격을 모르겠어요')
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'unknown SKU change')
  assert.equal(session().variantSelection.kind, 'unknown')
  await remountApp()
  assert.match(document.body.textContent, /무엇을 바꾸고 싶나요/)
  assert.match(document.querySelector('.switch-context-product').textContent, /사용 규격 · 사용 규격 모름/)
  assert.equal(session().variantSelection.kind, 'unknown')
})

test('CHANGE KEEP ingredient avoidance and compare selection survive LOOKUP roundtrip and remount without replaying analytics', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate(candidateA.canonical_name)
  await click('비교에 추가')
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  await click(exactButton('제품 찾기'))
  await waitForUi(() => document.querySelector('.lookup-input'), 'LOOKUP mode')
  assert.equal(new URL(window.location.href).searchParams.get('mode'), 'lookup')
  await click(exactButton('교체 비교'))
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'SWITCH results after mode roundtrip')
  const summary = document.querySelector('.switch-session-bar').textContent
  assert.match(summary, /바꿀 점.*습식.*피하고 싶은 원료 · 닭/s)
  assert.match(summary, /유지할 점.*실내묘/s)
  assert.match(document.querySelector('.switch-compare-dock').textContent, /전환 습식 A/)
  const runsBeforeRemount = searchRuns.length
  await remountApp()
  assert.ok(document.querySelector('.switch-results-stage'))
  assert.match(document.querySelector('.switch-session-bar').textContent, /바꿀 점.*습식.*피하고 싶은 원료 · 닭/s)
  assert.equal(searchRuns.length, runsBeforeRemount, 'restoration must not replay an old analytics search run')
})

test('browser back/forward restores SWITCH candidate detail and compare detail entries', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate(candidateA.canonical_name)
  assert.match(document.querySelector('.switch-candidate-inspector').textContent, /한국 \(KR\) · 포장별 자료 포함/)
  assert.doesNotMatch(document.querySelector('.switch-candidate-inspector').textContent, /일부 포장 기준/)
  await click('상세 보기')
  await waitForUi(() => document.querySelector('.detail-stage'), 'candidate detail')
  assert.equal(document.activeElement, document.querySelector('.detail-return-action'))
  await browserBack(() => document.querySelector('.switch-candidate-inspector') && !document.querySelector('.detail-stage'), 'back to candidate parent')
  assert.match(document.activeElement.textContent, /상세 보기/)
  assert.ok(document.activeElement.closest('.switch-candidate-inspector'))
  assert.match(document.querySelector('.switch-candidate-inspector').textContent, /전환 습식 A/)
  await browserForward(() => document.querySelector('.detail-stage'), 'forward to candidate detail')
  await browserBack(() => document.querySelector('.switch-candidate-inspector'), 'back to candidate again')

  await click('비교에 추가')
  await selectCandidate(candidateB.canonical_name)
  await click('비교에 추가')
  await click('현재 사료와 비교')
  await waitForUi(() => document.querySelector('.compare-stage'), 'compare page')
  const baseline = exactButton('기준 제품 상세 보기')
  baseline.focus()
  await click(baseline)
  await waitForUi(() => document.querySelector('.detail-stage'), 'current food detail inside comparison')
  assert.equal(document.querySelector('.detail-identity h1').textContent, current.canonical_name)
  assert.equal(document.activeElement, document.querySelector('.detail-return-action'))
  assert.equal(all('.site-header').length, 1)
  assert.equal(document.querySelector('.journey-retain, .detail-selection-context'), null)
  assert.equal(considerations.some(entry => entry.signal_type === 'detail_open' && entry.product_id === current.product_id), false)
  await browserBack(() => document.querySelector('.compare-stage') && !document.querySelector('.detail-stage'), 'back from current food')
  assert.equal(document.activeElement, exactButton('기준 제품 상세 보기'))
  assert.deepEqual(session().compareIds, [candidateA.product_id, candidateB.product_id])
  const compareDetail = all('.compare-detail-link').find((node) => node.closest('.compare-product-head')?.textContent.includes(candidateA.canonical_name))
  await click(compareDetail)
  await waitForUi(() => document.querySelector('.detail-stage'), 'detail inside compare')
  assert.equal(document.querySelector('.detail-return-action').textContent, '← 비교로 돌아가기')
  assert.equal(all('.site-header').length, 1)
  assert.ok(exactButton('처음부터 시작'))
  assert.ok(exactButton('제품 찾기'))
  await browserBack(() => document.querySelector('.compare-stage') && !document.querySelector('.detail-stage'), 'back from compare detail')
  assert.match(document.querySelector('.compare-stage').textContent, /전환 습식 A/)
  assert.match(document.querySelector('.compare-stage').textContent, /전환 습식 B/)
  await click(all('.compare-detail-link')[0])
  await click('비교로 돌아가기')
  await waitForUi(() => document.querySelector('.compare-stage') && !document.querySelector('.detail-stage'), 'explicit return to SWITCH compare')
  assert.deepEqual(session().compareIds, [candidateA.product_id, candidateB.product_id])
})

test('SWITCH distinguishes a representative package from the full sale list', async () => {
  catalogProducts = [
    { ...current, representative_package_size_text: '1 kg' },
    { ...candidateA, variant_count: 2, representative_package_size_text: '85 g', representative_units_per_sale: 12, representative_sale_total_weight_g: 1020 },
    { ...candidateB, representative_package_size_text: '120 g' },
  ]
  await renderApp()
  const input = document.querySelector('.switch-find-search input')
  await inputValue(input, current.canonical_name)
  const currentResult = () => all('.switch-find-result').find(row => row.textContent.includes(current.canonical_name))
  await waitForUi(currentResult, 'current product search settled')
  assert.match(currentResult().textContent, /1 kg \(대표 규격\)/)
  await reachResultsWithConditions({ avoidIngredient: false })
  const row = id => document.querySelector(`[data-product-id="${id}"]`)
  assert.match(row(candidateA.product_id).textContent, /85 g × 12 · 총 1.02 kg \(대표 규격\)/)
  assert.match(row(candidateB.product_id).textContent, /120 g/)
  assert.doesNotMatch(row(candidateB.product_id).textContent, /대표 규격/)
  await selectCandidate()
  assert.match(document.querySelector('.switch-candidate-inspector').textContent, /85 g × 12 · 총 1.02 kg \(대표 규격\)/)
})

test('SWITCH identifies an unmatched package without losing a known current food name', async () => {
  await renderApp()
  const input = document.querySelector('.switch-find-search input')
  await inputValue(input, current.canonical_name + ' 99kg')
  const resultList = document.querySelector('.switch-find-results-list')
  assert.equal(all('.switch-find-result').length, 0)
  assert.match(resultList.textContent, /입력한 판매 규격을 확인하지 못했습니다/)
  assert.doesNotMatch(resultList.textContent, /검색 결과가 없습니다/)
  assert.equal(session().currentProductId, null)
  await click(exactButton('용량 빼고 검색'))
  assert.equal(input.value, current.canonical_name)
  assert.equal(document.activeElement, input)
  failVariantCount = 1
  await click(all('.switch-find-result')[0])
  await waitForUi(() => document.querySelector('.switch-sku-list .state-retry'), 'package chooser reports a failed read')
  const retry = document.querySelector('.switch-sku-list .state-retry')
  const heading = document.querySelector('.switch-sku-step h2')
  retry.focus()
  await click(retry)
  assert.equal(document.activeElement, heading, 'keyboard retry keeps the user at the package chooser')
  assert.equal(input.value, current.canonical_name)
  await waitForUi(() => all('.switch-sku-option').length === 2, 'actual known options still require deliberate selection')
  assert.equal(exactButton('다음 →').disabled, true)
  assert.ok(all('.switch-sku-option').every(row => row.getAttribute('aria-pressed') === 'false' && !row.textContent.includes('검색한 규격')))
  await inputValue(input, '없는 사료 이름 99kg')
  assert.match(resultList.textContent, /검색 결과가 없습니다/)
  assert.equal(exactButton('용량 빼고 검색'), undefined)
})

test('SWITCH flags the exact searched bundle in the package chooser without selecting it', async () => {
  const pack = (id, units, label = '85 g') => ({...variant(current.product_id, id, label, units), package_weight_g:85, units_per_sale:units, sale_total_weight_g:85*units})
  variantsByProduct.set(current.product_id, [pack('single',1), pack('bundle12',12,'85 g × 12'), pack('bundle24',24)])
  catalogProducts = catalogProducts.map(row => row.product_id === current.product_id ? {...row, representative_package_size_text:'85 g × 12', representative_units_per_sale:12, representative_sale_total_weight_g:1020} : row)
  await renderApp()
  const input = document.querySelector('.switch-find-search input')
  await inputValue(input, current.canonical_name + ' 85g x 12개')
  await waitForUi(() => all('.switch-find-result').length === 1, 'exact named bundle found')
  await click(all('.switch-find-result')[0])
  await waitForUi(() => all('.switch-sku-option').length === 3, 'full list including nonmatching pack choices')
  const marked=all('.switch-sku-option').filter(row=>row.textContent.includes('검색한 규격'))
  assert.equal(marked.length,1)
  assert.match(marked[0].textContent,/85 g × 12 · 총 1.02 kg/)
  assert.equal(marked[0].getAttribute('aria-pressed'),'false')
  assert.equal(exactButton('다음 →').disabled,true)
  await click(marked[0])
  assert.equal(session().variantSelection.variantId,'bundle12')
  assert.equal(exactButton('다음 →').disabled,false)
  await inputValue(input, current.canonical_name)
  await waitForUi(() => all('.switch-find-result').length === 1, 'name-only search found')
  await click(all('.switch-find-result')[0])
  await waitForUi(() => all('.switch-sku-option').length === 3, 'name-only result can still choose every package')
  assert.equal(all('.switch-sku-option').some(row=>row.textContent.includes('검색한 규격')),false)
})

test('a confirmed LOOKUP package match stays marked when detail starts SWITCH without selecting a package', async () => {
  const pack=(id,units)=>({...variant(current.product_id,id,'85 g',units),package_weight_g:85,units_per_sale:units,sale_total_weight_g:85*units})
  const packs=[pack('single',1),pack('bundle12',12),pack('bundle24',24)]
  variantsByProduct.set(current.product_id,packs)
  const mockFetch=globalThis.fetch
  globalThis.fetch=window.fetch=(input,init)=>{
    if(new URL(input instanceof Request ? input.url : String(input)).pathname.endsWith('/catalog_package_options')) return Promise.resolve(Response.json(packs))
    return mockFetch(input,init)
  }
  const q=current.canonical_name+' 85g x 12개'
  window.history.replaceState(null,'',`${BASE}?view=workspace&mode=lookup&q=${encodeURIComponent(q)}`)
  await renderApp({preserveHistory:true})
  await waitForUi(()=>document.querySelector('.research-package-match'),'confirmed LOOKUP package')
  await click(document.querySelector(`[data-product-id="${current.product_id}"]`))
  await click('상세 보기')
  await waitForUi(()=>document.querySelector('.detail-stage'),'product detail')
  await click('이 사료에서 후보 찾기')
  await waitForUi(()=>all('.switch-sku-option').length===3,'package chooser')
  assert.equal(session().query,q)
  assert.equal(session().currentProductId,current.product_id)
  assert.equal(session().variantSelection.kind,'unselected')
  const marked=all('.switch-sku-option').filter(row=>row.textContent.includes('검색한 규격'))
  assert.equal(marked.length,1)
  assert.match(marked[0].textContent,/85 g × 12/)
  assert.equal(marked[0].getAttribute('aria-pressed'),'false')
  assert.equal(exactButton('다음 →').disabled,true)
  await browserBack(()=>document.querySelector('.detail-stage'),'returns to original detail query')
  assert.equal(new URL(window.location.href).searchParams.get('q'),q)
})

test('SWITCH candidate search scans the full evaluated pool and preserves comparison state, paging, and keyboard return focus', async () => {
  const bulk = Array.from({ length: 50 }, (_, index) => product(
    `product_search_${String(index).padStart(2, '0')}`,
    `검색 후보 ${String(index).padStart(2, '0')}`,
    {
      brand: '검색브랜드',
      feed_type: '습식',
      life_stage: 'adult',
      official_targets: ['indoor'],
      features: ['digestive'],
      recipe_families: ['fish'],
      recipe_details: ['salmon'],
      reviewed_not_found_ingredient_terms: ['chicken'],
    },
  ))
  const excluded = product('product_search_excluded', '조건 밖 검색 대상', {
    brand: '검색브랜드',
    feed_type: '건식',
    life_stage: 'adult',
    official_targets: ['indoor'],
    reviewed_not_found_ingredient_terms: ['chicken'],
  })
  catalogProducts = [current, candidateA, candidateB, singleSku, ...bulk, excluded]

  await renderApp()
  await reachResultsWithConditions()
  await act(async () => { await new Promise((resolvePromise) => setTimeout(resolvePromise, 20)) })

  const searchInput = document.querySelector('input[aria-label="후보 제품 검색"]')
  assert.ok(searchInput)
  assert.equal(all('.switch-candidate-row').some((node) => node.textContent.includes('검색 후보 49')), false, 'late candidate must not be in the first page before searching')

  const runsBeforeSearch = searchRuns.length
  await inputValue(searchInput, '검색 후보 49')
  await waitForUi(() => all('.switch-candidate-row').some((node) => node.textContent.includes('검색 후보 49')), 'late candidate found across full evaluated pool')
  assert.equal(all('.switch-candidate-row').length, 1)
  assert.match(document.querySelector('.switch-candidate-heading').textContent, /검색 결과 1개/)
  assert.equal(searchRuns.length, runsBeforeSearch, 'candidate typing must not create a new decision search run')

  await inputValue(searchInput, '검색브랜드')
  await waitForUi(() => all('.switch-candidate-row').length === 40, 'candidate search first page')
  assert.match(document.querySelector('.load-more').textContent, /제품 더 보기 · 10개 남음/)
  assert.equal(session().visibleCandidateCount, 40, 'changing the search resets the visible page size')
  const more = document.querySelector('.load-more')
  more.focus()
  await click(more)
  assert.equal(all('.switch-candidate-row').length, 50)
  assert.equal(document.querySelector('.load-more'), null)
  assert.equal(document.activeElement.dataset.productId, 'product_search_40')

  await inputValue(searchInput, '조건 밖 검색 대상')
  await waitForUi(() => document.querySelector('.switch-candidate-list .switch-state-message'), 'out-of-condition search stays excluded')
  const excludedState = document.querySelector('.switch-candidate-list .switch-state-message')
  assert.match(excludedState.textContent, /이름 검색 결과가 없습니다/)
  assert.doesNotMatch(document.body.textContent, /조건 밖 검색 대상/)
  assert.equal(searchRuns.length, runsBeforeSearch)

  await inputValue(searchInput, '검색 후보 49')
  const targetRow = await (async () => {
    await waitForUi(() => all('.switch-candidate-row').some((node) => node.textContent.includes('검색 후보 49')), 'target search result')
    return all('.switch-candidate-row').find((node) => node.textContent.includes('검색 후보 49'))
  })()
  await click(targetRow)
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'target inspector')
  assert.equal(document.activeElement, document.querySelector('.switch-preview-topline button'))
  await click('비교에 추가')
  assert.deepEqual(session().compareIds, ['product_search_49'])
  const remove = document.querySelector('.switch-inspector-actions button[aria-pressed="true"]')
  remove.focus()
  await act(async () => remove.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
  assert.equal(document.querySelector('.switch-candidate-inspector'), null)
  assert.deepEqual(session().compareIds, ['product_search_49'])
  assert.equal(document.activeElement, targetRow, 'closing quick view restores focus to the searched result row')
  assert.equal(searchInput.value, '검색 후보 49')

  await inputValue(searchInput, '일치하지 않는 검색어')
  await waitForUi(() => /이름 검색 결과가 없습니다/.test(document.querySelector('.switch-candidate-list .switch-state-message')?.textContent ?? ''), 'zero-name-result state')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /검색 후보 49/)
  assert.deepEqual(session().compareIds, ['product_search_49'])

  const clearControls = [...document.querySelectorAll('.switch-candidate-pane button')].filter((node) => node.textContent.trim() === '검색 지우기')
  assert.equal(clearControls.length, 1, 'one explicit clear action works in populated and zero-result search')
  assert.equal(searchInput.getAttribute('role'), 'searchbox')
  assert.equal(searchInput.type, 'text', 'avoid a second browser-native search cancel action')
  const clear = clearControls[0]
  await click(clear)
  assert.equal(searchInput.value, '')
  assert.equal(document.activeElement, searchInput, 'clear action returns focus to candidate search input')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /검색 후보 49/)
  assert.equal(session().visibleCandidateCount, 40)

  await inputValue(searchInput, '검색 후보 49')
  await click(document.querySelector('.switch-compare-dock > button'))
  await waitForUi(() => document.querySelector('.compare-stage'), 'compare opens from searched results')
  await click('후보 화면으로')
  await waitForUi(() => document.querySelector('.switch-results-stage') && !document.querySelector('.compare-stage'), 'return from compare')
  assert.equal(document.querySelector('.switch-candidate-search input').value, '검색 후보 49', 'candidate search survives compare roundtrip')
  assert.equal(document.activeElement, document.querySelector('.switch-compare-dock > button'))

  await browserForward(() => document.querySelector('.compare-stage'), 'reopen comparison with browser Forward')
  await browserBack(() => document.querySelector('.switch-compare-dock'), 'return to searched candidates again')
  assert.equal(document.querySelector('.switch-candidate-search input').value, '검색 후보 49')
  assert.ok(document.activeElement === document.querySelector('.switch-compare-dock > button'), 'browser history restores focus to the comparison button')
  assert.deepEqual(session().compareIds, ['product_search_49'])
  assert.equal(searchRuns.length, runsBeforeSearch)
})

test('SWITCH preserves choices when closing a filtered inspector or recovering a candidate package search', async () => {
  await renderApp()
  await reachResultsWithConditions()

  const searchInput = document.querySelector('input[aria-label="후보 제품 검색"]')
  assert.ok(searchInput)
  await inputValue(searchInput, candidateA.canonical_name)
  await waitForUi(() => all('.switch-candidate-row').some((node) => node.textContent.includes(candidateA.canonical_name)), 'candidate A search result')

  const candidateARow = all('.switch-candidate-row').find((node) => node.textContent.includes(candidateA.canonical_name))
  await click(candidateARow)
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'candidate A inspector')
  await click('비교에 추가')
  assert.deepEqual(session().compareIds, [candidateA.product_id])

  await inputValue(searchInput, '일치하지 않는 검색어')
  await waitForUi(() => /이름 검색 결과가 없습니다/.test(document.querySelector('.switch-candidate-list .switch-state-message')?.textContent ?? ''), 'candidate A filtered out')
  assert.equal(document.body.contains(candidateARow), false, 'candidate A button should no longer be rendered')
  assert.equal(searchInput.value, '일치하지 않는 검색어')
  assert.deepEqual(session().compareIds, [candidateA.product_id])

  const close = document.querySelector('.switch-preview-topline button')
  close.focus()
  assert.equal(document.activeElement, close)
  await click(close)
  assert.equal(document.querySelector('.switch-candidate-inspector'), null)
  assert.equal(document.activeElement, searchInput, 'filtered-out candidate close should fall back to candidate search input')
  assert.equal(searchInput.value, '일치하지 않는 검색어', 'focus fallback must not clear the active query')
  assert.deepEqual(session().compareIds, [candidateA.product_id], 'focus fallback must not clear compared candidates')
  assert.equal(session().currentProductId, current.product_id)
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  assert.equal(session().change.feedType, '습식')
  assert.deepEqual(session().keep.officialTargets, ['indoor'])

  await inputValue(searchInput, candidateA.canonical_name + ' 99kg')
  const list = document.querySelector('.switch-candidate-list')
  assert.equal(all('.switch-candidate-row').length, 0)
  assert.match(list.textContent, /입력한 판매 규격을 확인하지 못했습니다/)
  assert.doesNotMatch(list.textContent, /이름 검색 결과가 없습니다|먹이는 포장을/)
  assert.doesNotMatch(document.querySelector('.switch-browse-count').textContent, /0개/)
  const before = session()
  await click(exactButton('용량 빼고 검색'))
  assert.equal(searchInput.value, candidateA.canonical_name)
  assert.equal(document.activeElement, searchInput)
  assert.deepEqual(all('.switch-candidate-row').map(row => row.dataset.productId), [candidateA.product_id])
  const next = session()
  for (const field of ['currentProductId', 'variantSelection', 'change', 'keep', 'compareIds', 'candidateFeedTypes', 'candidateRecipeFamilies', 'candidateEnergy', 'candidateSource']) {
    assert.deepEqual(next[field], before[field], field)
  }
  await inputValue(searchInput, '없는 후보 이름 99kg')
  assert.match(list.textContent, /이름 검색 결과가 없습니다/)
  assert.equal(exactButton('용량 빼고 검색'), undefined)
})

test('SWITCH list compare toggles directly, stays in sync with quick view/search, and excludes current food from the five-candidate cap', async () => {
  const directCandidates = Array.from({ length: 6 }, (_, index) => product(
    `product_direct_${index}`,
    `직접 비교 후보 ${index + 1}`,
    {
      brand: `직접브랜드${index + 1}`,
      feed_type: '습식',
      life_stage: 'adult',
      official_targets: ['indoor'],
      features: ['digestive'],
      recipe_families: ['fish'],
      recipe_details: ['salmon'],
      reviewed_not_found_ingredient_terms: ['chicken'],
    },
  ))
  catalogProducts = [current, ...directCandidates]

  await renderApp()
  await reachResultsWithConditions()
  const searchInput = document.querySelector('input[aria-label="후보 제품 검색"]')
  assert.ok(searchInput)

  let controls = all('.switch-candidate-compare')
  assert.equal(controls.length, 6)
  const first = controls[0]
  first.focus()
  await click(first)
  await waitForUi(() => considerations.length === 1, 'direct compare consideration recorded')

  assert.equal(document.activeElement, first, 'direct SWITCH compare keeps focus on its own control')
  assert.equal(document.querySelector('.switch-candidate-inspector'), null, 'direct compare does not open quick view')
  assert.equal(session().selectedCandidateId, null)
  assert.deepEqual(session().compareIds, [directCandidates[0].product_id])
  assert.equal(considerations[0].signal_type, 'compare_add')
  assert.equal(considerations[0].product_id, directCandidates[0].product_id)
  assert.equal(considerations.some((entry) => entry.signal_type === 'detail_open'), false)
  assert.equal(searchRuns.length, 1, 'direct compare does not create a new SWITCH search run')
  assert.equal(first.getAttribute('aria-pressed'), 'true')
  assert.ok(first.closest('.switch-candidate-item').classList.contains('is-compared'))

  const firstRow = all('.switch-candidate-row').find((node) => node.textContent.includes(directCandidates[0].canonical_name))
  await click(firstRow)
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'quick view opens separately')
  assert.match(document.querySelector('.switch-inspector-actions').textContent, /비교에서 제거/)
  await click(document.querySelector('.switch-preview-topline button'))

  await inputValue(searchInput, '일치하지 않는 검색어')
  await waitForUi(() => /이름 검색 결과가 없습니다/.test(document.querySelector('.switch-candidate-list .switch-state-message')?.textContent ?? ''), 'zero-result search')
  assert.deepEqual(session().compareIds, [directCandidates[0].product_id])
  assert.match(document.querySelector('.switch-compare-dock').textContent, /직접 비교 후보 1/)

  await click('검색 지우기')
  controls = all('.switch-candidate-compare')
  assert.equal(controls[0].getAttribute('aria-pressed'), 'true', 'compared state returns with the product after clearing search')

  for (let index = 1; index < 5; index += 1) await click(controls[index])
  assert.equal(session().compareIds.length, 5)
  assert.equal(session().compareIds.includes(current.product_id), false, 'current food is not counted as a candidate comparison')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /담은 후보 5\/5/)
  assert.equal(controls[5].disabled, true, 'sixth unselected candidate is disabled at the cap')
  assert.equal(controls[0].disabled, false, 'already compared candidate remains removable at the cap')

  controls[0].focus()
  await click(controls[0])
  assert.equal(document.activeElement, controls[0])
  assert.equal(session().compareIds.length, 4)
  assert.equal(controls[0].getAttribute('aria-pressed'), 'false')
  assert.equal(controls[5].disabled, false)

  await click(controls[5])
  assert.equal(session().compareIds.length, 5)
  const selection = document.querySelector('.switch-compare-selection')
  selection.open = true
  assert.equal(selection.querySelectorAll('li').length, 5)
  assert.match(selection.textContent, /직접브랜드6.*직접 비교 후보 6/s)
  selection.querySelector('summary').focus()
  selection.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  assert.equal(selection.open, false)
  assert.equal(document.activeElement, selection.querySelector('summary'))
  await click(document.querySelector('.switch-compare-dock > button'))
  await waitForUi(() => document.querySelector('.compare-stage'), 'SWITCH compare opens with direct-list selections')
  assert.match(document.querySelector('.compare-stage').textContent, /현재 건식 사료/)
  assert.match(document.querySelector('.compare-stage').textContent, /직접 비교 후보 6/)
  assert.equal(document.activeElement, document.querySelector('.compare-header h1'), 'keyboard compare entry lands on the new screen title')
  const remove = document.querySelector('.compare-mobile-product-head.is-candidate .compare-mobile-head-actions button:last-child')
  remove.focus()
  await click(remove)
  assert.equal(session().compareIds.length, 4)
  assert.equal(document.activeElement, document.querySelector('.compare-mobile-candidate-toggle'), 'SWITCH removal returns to its own candidate picker')
  while (session().compareIds.length > 1) {
    const nextRemove = document.querySelector('.compare-mobile-product-head.is-candidate .compare-mobile-head-actions button:last-child')
    nextRemove.focus()
    await click(nextRemove)
  }
  assert.equal(document.querySelector('.compare-mobile-candidate-toggle'), null)
  assert.equal(document.activeElement, document.querySelector('.compare-tabs [aria-selected="true"]'), 'one remaining candidate falls back to the active tab')
  assert.equal(session().currentProductId, current.product_id)

  assert.doesNotMatch(document.querySelector('.compare-stage').textContent, /직접 비교 후보 1/)
  const lastRemove = document.querySelector('.compare-mobile-product-head.is-candidate .compare-mobile-head-actions button:last-child')
  lastRemove.focus()
  await click(lastRemove)
  await waitForUi(() => document.querySelector('.switch-candidate-search input'), 'last candidate returns to results')
  assert.equal(session().compareIds.length, 0)
  assert.equal(document.querySelector('.switch-compare-dock'), null)
  assert.equal(document.activeElement, document.querySelector('.switch-candidate-search input'), 'empty basket returns focus to candidate search')
  assert.equal(session().currentProductId, current.product_id)

})

test('SWITCH empty candidates use an edit action and KEEP unset wording without relaxing conditions', async () => {
  catalogProducts = [current]
  await renderApp()
  await chooseCurrent()
  await waitForUi(() => variantButton('1 kg') !== undefined, 'variant option for empty candidate fixture')
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'CHANGE step for empty candidate fixture')
  await click('특별히 바꾸고 싶은 점 없음')
  await waitForUi(() => document.querySelector('.switch-inline-keep'), 'KEEP step for empty candidate fixture')
  await click('후보 제품 보기')
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'empty results step')

  assert.match(document.querySelector('.switch-session-bar').textContent, /유지할 점.*따로 고르지 않음/s)
  const empty = document.querySelector('.switch-candidate-list .switch-state-message')
  assert.ok(empty)
  assert.match(empty.textContent, /조건에 맞는 후보가 없습니다\.바꿀 점이나 유지할 점을 수정해 보세요\./)
  assert.doesNotMatch(empty.textContent, /임의로 완화|제약 없음/)
  const edit = [...empty.querySelectorAll('button')].find((node) => node.textContent.includes('조건 수정'))
  await click(edit)
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'empty result edit returns to CHANGE')
})

test('comparison removal survives browser back to results and explicit current-food reselection clears dependents', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate(candidateA.canonical_name)
  await click('비교에 추가')
  await selectCandidate(candidateB.canonical_name)
  await click('비교에 추가')
  await click('현재 사료와 비교')
  await waitForUi(() => document.querySelector('.compare-stage'), 'compare before removal')
  const removeA = document.querySelector(`button[aria-label="${candidateA.canonical_name} 비교에서 제거"]`)
  await click(removeA)
  assert.deepEqual(session().compareIds, [candidateB.product_id])
  await browserBack(() => document.querySelector('.switch-results-stage') && !document.querySelector('.compare-stage'), 'browser back to SWITCH results')
  const dock = document.querySelector('.switch-compare-dock')?.textContent ?? ''
  assert.doesNotMatch(dock, /전환 습식 A/)
  assert.match(dock, /전환 습식 B/)

  await click('조건 수정')
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'return to editable SWITCH conditions')
  await click('현재 사료 다시 선택')
  await waitForUi(() => document.body.textContent.includes('현재 먹이는 사료를 찾으세요'), 'explicit current-food reset')
  const reset = session()
  assert.equal(reset.currentProductId, null)
  assert.equal(reset.step, 'current')
  assert.equal(reset.change.feedType, '')
  assert.deepEqual(reset.keep.officialTargets, [])
  assert.deepEqual(reset.ingredientAvoidTerms, [])
  assert.deepEqual(reset.compareIds, [])
  assert.equal(reset.selectedCandidateId, null)
})

test('browser Back validates older SWITCH history against the successfully loaded catalog', async () => {
  const url = `${BASE}?view=workspace&mode=switch`
  const recent = {
    ...app.createInitialSwitchSession('현재', 'catalog-history'),
    currentProductId: current.product_id, variantSelection: { kind: 'unknown', variantId: null },
    step: 'results', criteriaUndecided: true
  }
  const removed = ['product_hidden_a', 'product_hidden_b', 'product_hidden_c', 'product_hidden_d']
  const older = { ...recent, compareIds: [...removed, candidateA.product_id], compareOpen: true,
    compareCandidateId: removed[0], selectedCandidateId: removed[0], detailProductId: removed[0]
  }
  const obsoleteCurrent = { ...older, currentProductId: 'product_no_longer_public' }
  window.history.replaceState({ catfoodSwitch: app.createSwitchSessionSnapshot(obsoleteCurrent), catfoodSwitchEntry: 'compare' }, '', url)
  window.history.pushState({ catfoodSwitch: app.createSwitchSessionSnapshot(older), catfoodSwitchEntry: 'detail' }, '', url)
  window.history.pushState({ catfoodSwitch: app.createSwitchSessionSnapshot(recent) }, '', url)
  await renderApp({ preserveHistory: true })
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'recent results')
  await browserBack(() => document.querySelector('.compare-stage'), 'older comparison')
  assert.deepEqual(session().compareIds, [candidateA.product_id], 'no phantom entries occupy the five comparison slots')
  assert.equal(session().compareCandidateId, null)
  assert.equal(session().selectedCandidateId, null)
  assert.equal(session().detailProductId, null)
  assert.equal(window.history.state.catfoodSwitchEntry, undefined)
  assert.deepEqual(window.history.state.catfoodSwitch.state.compareIds, [candidateA.product_id])

  await browserBack(() => session().currentProductId !== null || document.querySelector('.switch-find-search input'), 'obsolete current-food entry')
  assert.equal(session().currentProductId, null, 'no unusable empty current-food screen')
  assert.ok(document.querySelector('.switch-find-search input'))
  assert.equal(session().query, '현재')
  assert.equal(window.history.state.catfoodSwitchEntry, undefined)
})

test('catalog failure preserves restored selection until retry, then deleted products and invalid variants are repaired only after successful reads', async () => {
  const restored = app.createInitialSwitchSession('현재')
  restored.currentProductId = current.product_id
  restored.variantSelection = { kind: 'variant', variantId: 'variant_current_1' }
  restored.change = { ...restored.change, feedType: '습식' }
  restored.step = 'results'
  app.writeSwitchSession(restored, sessionStorage)
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  app.writeJourneyRecords({ memo: '복구 전 메모', retained: [], outcome: null })
  failCatalogCount = 1
  await renderApp({ preserveHistory: true })
  assert.match(document.body.textContent, /잠시 후 다시 시도해 주세요/)
  assert.equal(session().currentProductId, current.product_id, 'failed read must not clear restored current product')
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  await click('남겨 둔 검토 기록 보기')
  assert.match(document.querySelector('textarea[aria-label="복사할 검토 기록"]').value, /복구 전 메모/)
  await act(async () => document.querySelector('dialog').dispatchEvent(new window.Event('cancel', { cancelable: true })))
  assert.equal(document.querySelector('dialog'), null)
  button('다시 시도').focus()
  await click('다시 시도')
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'retry restores results')
  assert.equal(document.activeElement, document.querySelector('.switch-task-navigation'))
  assert.equal(session().currentProductId, current.product_id)

  await act(async () => root.unmount()); root = null
  catalogProducts = catalogProducts.filter((item) => item.product_id !== current.product_id)
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  app.writeSwitchSession(restored, sessionStorage)
  await renderApp({ preserveHistory: true })
  await waitForUi(() => document.body.textContent.includes('현재 먹이는 사료를 찾으세요'), 'deleted product reset after successful catalog')
  assert.equal(session().currentProductId, null)
  assert.match(document.querySelector('.switch-find-hero [role="status"]').textContent, /저장된 현재 사료가 목록에 없어/)
  assert.equal(document.querySelector('.switch-find-search input').value, '현재')
  await click('남겨 둔 검토 기록 보기')
  assert.match(document.querySelector('textarea[aria-label="복사할 검토 기록"]').value, /복구 전 메모/)

  await act(async () => root.unmount()); root = null
  catalogProducts = [current, candidateA, candidateB, singleSku]
  const invalidVariant = { ...restored, compareIds: [candidateA.product_id], variantSelection: { kind: 'variant', variantId: 'deleted_variant' }, step: 'results' }
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  app.writeSwitchSession(invalidVariant, sessionStorage)
  await renderApp({ preserveHistory: true })
  await waitForUi(() => document.querySelector('.switch-sku-list') !== null, 'invalid variant returns to SKU step')
  assert.equal(session().currentProductId, current.product_id)
  assert.equal(session().variantSelection.kind, 'unselected')
  assert.equal(session().change.feedType, '습식', 'only invalid SKU choice is cleared')
  const note = document.querySelector('#switch-saved-variant-missing')
  assert.match(note?.textContent, /저장된 사용 규격을 현재 판매 목록에서 찾지 못했습니다/)
  assert.equal(document.activeElement.getAttribute('aria-describedby'), note.id)
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  assert.equal(exactButton('다음 →').disabled, true)
  await click(document.querySelector('.switch-sku-option'))
  assert.equal(exactButton('다음 →').disabled, false)
  assert.equal(document.querySelector('#switch-saved-variant-missing'), null)
})


test('explicit SWITCH previous-step buttons honor their displayed destinations after restored results', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await remountApp()
  assert.ok(document.querySelector('.switch-results-stage'))
  const before = session()

  await click('조건 수정')
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'restored results to CHANGE')
  await click('← 현재 사료와 포장')
  await waitForUi(() => document.querySelector('.switch-sku-list') !== null, 'explicit previous button reaches SKU')
  assert.equal(session().step, 'sku')
  assert.equal(session().variantSelection.variantId, before.variantSelection.variantId)
  assert.equal(session().change.feedType, before.change.feedType)
  assert.deepEqual(session().keep.officialTargets, before.keep.officialTargets)
  assert.deepEqual(session().ingredientAvoidTerms, before.ingredientAvoidTerms)
  assert.equal(document.querySelector('.switch-results-stage'), null)

  await click(exactButton('다음 →'))
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'SKU to CHANGE again')
  await waitForUi(() => document.querySelector('.switch-inline-keep'), 'KEEP is available with CHANGE')
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'explicit previous button reaches CHANGE')
  assert.equal(session().step, 'change')
  assert.equal(session().variantSelection.variantId, before.variantSelection.variantId)
})

test('restored actual SKU reports variant API failure and retries without becoming explicit unknown', async () => {
  const restored = app.createInitialSwitchSession('현재')
  restored.currentProductId = current.product_id
  restored.variantSelection = { kind: 'variant', variantId: 'variant_current_1' }
  restored.change = { ...restored.change, feedType: '습식' }
  restored.keep = { ...restored.keep, officialTargets: ['indoor'] }
  restored.ingredientAvoidTerms = ['chicken']
  restored.compareIds = [candidateA.product_id]
  restored.step = 'results'
  app.writeSwitchSession(restored, sessionStorage)
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  failVariantCount = 1

  await renderApp({ preserveHistory: true })
  await waitForUi(() => document.querySelector('.switch-variant-status[role="alert"]'), 'restored variant error')
  assert.equal(document.querySelector('#switch-saved-variant-missing'), null, 'a request failure never implies a missing saved package')
  const failedSummary = document.querySelector('.switch-session-bar')?.textContent ?? ''
  assert.match(failedSummary, /선택한 규격 확인 실패/)
  assert.doesNotMatch(failedSummary, /사용 규격 모름/)
  assert.equal(session().variantSelection.kind, 'variant')
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  assert.equal(session().change.feedType, '습식')
  assert.deepEqual(session().keep.officialTargets, ['indoor'])
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  assert.match(document.querySelector('.switch-compare-dock')?.textContent ?? '', /전환 습식 A/)

  const retry = document.querySelector('.switch-variant-status .state-retry')
  retry.focus()
  await click(retry)
  assert.equal(document.activeElement, document.querySelector('.switch-results-title h1'))
  await waitForUi(() => (document.querySelector('.switch-session-bar')?.textContent ?? '').includes('1 kg'), 'restored variant retry success')
  assert.equal(document.querySelector('.switch-variant-status[role="alert"]'), null)
  assert.equal(session().variantSelection.kind, 'variant')
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  assert.deepEqual(session().compareIds, [candidateA.product_id])

  // Restoring candidate detail must not hide recovery for the current food.
  app.writeSwitchSession({ ...session(), detailProductId: candidateA.product_id, detailTab: 'ingredients' }, sessionStorage)
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  failVariantCount = 1
  await remountApp(() => document.querySelector('.detail-stage'))
  await waitForUi(() => document.querySelector('.detail-stage .switch-variant-status button'), 'current package retry inside candidate detail')
  const detailRetry = document.querySelector('.detail-stage .switch-variant-status button')
  assert.equal(detailRetry.textContent, '현재 사료 판매 규격 다시 불러오기')
  detailRetry.focus()
  await click(detailRetry)
  assert.equal(document.activeElement, document.querySelector('.detail-identity h1'))
  assert.equal(session().detailProductId, candidateA.product_id)
  assert.equal(session().detailTab, 'ingredients')
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  assert.deepEqual(session().compareIds, [candidateA.product_id])

  // The same saved ID is not enough to advance from the package chooser.
  app.writeSwitchSession({ ...session(), step: 'sku', detailProductId: null }, sessionStorage)
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  failVariantCount = 1
  await remountApp()
  await waitForUi(() => document.querySelector('.switch-sku-list [role="alert"]'), 'saved SKU chooser failure')
  assert.equal(exactButton('다음 →').disabled, true)
  assert.equal(exactButton('사용 규격을 모르겠어요').disabled, false)
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  await click(document.querySelector('.switch-sku-list .state-retry'))
  await waitForUi(() => !exactButton('다음 →').disabled, 'confirmed saved SKU unlocks next step')
  await click(exactButton('다음 →'))
  assert.equal(session().step, 'change')
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
})


async function reachUndecidedResults() {
  await renderApp()
  await chooseCurrent()
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  const browse = document.querySelector('.switch-step-header button')
  assert.equal(browse, exactButton('후보부터 보기 →'))
  assert.equal(browse.disabled, false)
  await click(browse)
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'undecided candidates')
}

test('defer is available before retaining a candidate and shares the same record across screens', async () => {
  await reachUndecidedResults()
  const listAction = () => document.querySelector('.switch-results-title .journey-defer-action')
  assert.equal(listAction().getAttribute('aria-pressed'), 'false')
  assert.equal(document.getElementById('journey-records').open, false)
  const compareControl = id => document.querySelector(`[data-switch-compare-product-id="${id}"]`)
  await click(compareControl(candidateA.product_id))
  await click(compareControl(candidateB.product_id))
  await selectCandidate()
  await click('원재료 비교')
  const compareAction = () => document.querySelector('.compare-header .journey-defer-action')
  const picker = () => document.querySelector('.compare-ingredient-mobile-summary .compare-mobile-candidate-toggle')
  await click(picker())
  await click(document.querySelector(`.compare-ingredient-mobile-summary [data-product-id="${candidateB.product_id}"]`))
  assert.match(picker().textContent, new RegExp(candidateB.canonical_name))
  assert.equal(compareAction().getAttribute('aria-pressed'), 'false')
  await click(compareAction())
  assert.equal(compareAction().getAttribute('aria-pressed'), 'true')
  const saved = journey().outcome
  assert.equal(saved.kind, 'undecided')
  assert.equal(journey().retained.length, 0)
  assert.ok(document.querySelector('.compare-stage'))
  const recorded = [...document.querySelectorAll('.journey-outcome button')].find(node => node.textContent === '아직 못 고름')
  assert.equal(recorded.getAttribute('aria-pressed'), 'true')
  await remountApp()
  await waitForUi(picker, 'restore the open ingredient comparison')
  assert.match(picker().textContent, new RegExp(candidateB.canonical_name))
  await click('후보 화면으로')
  await waitForUi(listAction, 'return to candidate list')
  assert.equal(session().selectedCandidateId, candidateA.product_id, 'viewing a comparison candidate does not change the list inspector')
  assert.equal(listAction().getAttribute('aria-pressed'), 'true')
  await click(listAction())
  assert.equal(journey().outcome.revision, saved.revision)
  await remountApp()
  await waitForUi(listAction, 'restore candidate list')
  assert.equal(listAction().getAttribute('aria-pressed'), 'true')
  assert.equal(journey().outcome.id, saved.id)
  await click(document.querySelector('.switch-compare-dock > button'))
  assert.equal(session().compareTab, 'ingredients')
  assert.match(picker().textContent, new RegExp(candidateB.canonical_name))
  await browserBack(listAction, 'return to list with browser history')
  assert.equal(session().compareCandidateId, candidateB.product_id)
  await click(compareControl(candidateB.product_id))
  assert.equal(session().compareCandidateId, candidateA.product_id)
  await click(document.querySelector('.switch-compare-dock > button'))
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  assert.equal(session().compareTab, 'ingredients')
})

test('written experience offers an explicit keep choice and a direct path to candidates', async () => {
  catalogProducts.push(product('product_dry_alternative', '건식 후보'))
  await renderApp()
  await chooseCurrent()
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  const writing = document.querySelector('.decision-purpose-writing')
  await act(async () => writing.querySelector('summary').click())
  const [reason, positives] = writing.querySelectorAll('textarea')
  await textareaValue(reason, '평소보다 사료를 많이 남겨요')
  assert.equal(exactButton('지금처럼 건식 유지'), undefined)
  await textareaValue(positives, '건식이라 급여하기 편했어요')
  const keep = exactButton('지금처럼 건식 유지')
  assert.equal(keep.getAttribute('aria-pressed'), 'false')
  assert.equal(session().keep.feedType, '')
  await click(keep)
  assert.equal(exactButton('건식 유지').getAttribute('aria-pressed'), 'true')
  await click(exactButton('이대로 후보 보기 →'))
  await waitForUi(() => document.querySelector('.switch-candidate-row'), 'candidate list')
  assert.equal(session().criteriaUndecided, true)
  assert.equal(session().keep.feedType, '건식')
  assert.equal(session().change.feedType, '')
  assert.equal(document.querySelector('.switch-focus-refine').open, false)
  assert.ok(all('.switch-candidate-row').some(row => row.textContent.includes('건식 후보')))
  assert.equal(all('.switch-candidate-row').some(row => row.textContent.includes(candidateA.canonical_name)), false)
  assert.equal(journey().purpose.reason, '평소보다 사료를 많이 남겨요')
  assert.equal(searchRuns.length, 0)
})

test('missing baseline recipe is explained only after a recipe is selected and does not manufacture a classification', async () => {
  catalogProducts = catalogProducts.map(row => row.product_id === current.product_id ? { ...row, recipe_families: [], recipe_details: [] } : row)
  await reachUndecidedResults()
  const note = '지금 사료의 레시피 정보가 없어, 다른 레시피인지 비교하기 어려워요.'
  assert.equal(document.body.textContent.includes(note), false)
  const panel = document.querySelector('.switch-candidate-refinement')
  const fish = [...panel.querySelectorAll('button')].find(node => node.textContent === '생선')
  await click(fish)
  assert.equal([...document.querySelectorAll('[role="note"]')].filter(node => node.textContent === note).length, 1)
  assert.deepEqual(session().candidateRecipeFamilies, ['fish'])
  await click(fish)
  assert.equal(document.body.textContent.includes(note), false)
  assert.deepEqual(catalogProducts.find(row => row.product_id === current.product_id).recipe_families, [])
})

test('undecided criteria are distinct from no change and legacy selection keys remain stable', () => {
  const legacy = app.createInitialSwitchSession('현재')
  legacy.currentProductId = current.product_id
  legacy.step = 'results'
  legacy.noChangeIntent = true
  delete legacy.criteriaUndecided
  const oldKey = app.switchSelectionKey(legacy)
  const parsed = app.parseSwitchSessionSnapshot({ version: 1, state: legacy })
  assert.equal(parsed.criteriaUndecided, false)
  assert.equal(parsed.noChangeIntent, true)
  assert.equal(app.switchSelectionKey(parsed), oldKey)
  const undecided = { ...parsed, noChangeIntent: false, criteriaUndecided: true }
  assert.notEqual(app.switchSelectionKey(undecided), oldKey)
  assert.equal(app.parseSwitchSessionState({ ...undecided, noChangeIntent: true }).criteriaUndecided, false)
})

test('browse refinements restore safely without becoming change or keep criteria', () => {
  const state = { ...app.createInitialSwitchSession(), currentProductId: current.product_id, criteriaUndecided: true }
  const key = app.switchSelectionKey(state)
  const parsed = app.parseSwitchSessionState({ ...state, candidateFeedTypes: ['건식','건식','bad'], candidateRecipeFamilies: ['fish','invalid'] })
  assert.deepEqual(parsed.candidateFeedTypes, ['건식'])
  assert.deepEqual(parsed.candidateRecipeFamilies, ['fish'])
  assert.equal(app.switchSelectionKey(parsed), key, 'list inspection is not a new switching preference')
  assert.deepEqual(app.parseSwitchSessionState({ ...parsed, criteriaUndecided: false }).candidateFeedTypes, [])
  assert.deepEqual(app.parseSwitchSessionState({ ...parsed, noChangeIntent: true }).candidateRecipeFamilies, ['fish'])
  delete state.candidateFeedTypes; delete state.candidateRecipeFamilies
  assert.deepEqual(app.parseSwitchSessionState(state).candidateFeedTypes, [])
})

test('browse refinements use OR within axes, AND between axes and keep unknowns separate without inferring ingredient absence', async () => {
  const dryFish = product('product_dry_fish', '건식 생선', {recipe_families:['fish']})
  const mixed = product('product_mixed', '혼합 레시피', {recipe_families:['poultry','fish'],confirmed_present_ingredient_terms:['chicken']})
  const unknownFeed = product('product_unknown_feed', '형태 모름', {feed_type:null,recipe_families:['poultry']})
  const unknownRecipe = product('product_unknown_recipe', '레시피 모름')
  const bothUnknown = product('product_both_unknown', '모두 모름', {feed_type:null})
  const wetPoultry = product('product_wet_poultry', '습식 가금류', {feed_type:'습식',recipe_families:['poultry']})
  catalogProducts.push(dryFish,mixed,unknownFeed,unknownRecipe,bothUnknown,wetPoultry)
  await reachUndecidedResults()
  const requests = [...resourceRequests]
  await click(exactButton('건식')); await click(exactButton('생선'))
  const names = () => all('.switch-candidate-row strong').map(node => node.textContent)
  assert.deepEqual(new Set(names()), new Set([dryFish.canonical_name,mixed.canonical_name,unknownRecipe.canonical_name,bothUnknown.canonical_name]))
  assert.match(document.querySelector('.switch-browse-count').textContent, /선택한 표기 확인 2개 · 표기 미확인 2개/)
  assert.equal(document.querySelectorAll('.switch-browse-unknown .switch-candidate-row').length,2)
  assert.equal(all('.switch-candidate-row').slice(-2).every(node=>node.closest('.switch-browse-unknown')),true)
  assert.ok(names().includes(mixed.canonical_name), 'fish recipe does not imply chicken absence')
  await click(exactButton('가금류'))
  assert.equal(names().length,6)
  assert.ok(names().includes(unknownFeed.canonical_name))
  await click(exactButton('습식'))
  assert.equal(names().length,9)
  assert.deepEqual(resourceRequests,requests,'narrowing uses already loaded catalog only')
  assert.equal(searchRuns.length,0); assert.equal(considerations.length,0)
  assert.deepEqual(session().ingredientAvoidTerms,[])
  assert.equal(session().keep.feedType,''); assert.equal(session().change.feedType,'')
})

test('hidden comparison candidates and name search survive refinement and refinement-only clearing', async () => {
  await reachUndecidedResults()
  await click(document.querySelector(`[data-switch-compare-product-id="${candidateA.product_id}"]`))
  await click(exactButton('건식'))
  assert.equal(all('.switch-candidate-row').some(node=>node.textContent.includes(candidateA.canonical_name)),false)
  assert.deepEqual(session().compareIds,[candidateA.product_id])
  await click(document.querySelector('.switch-compare-dock>button'))
  await waitForUi(()=>document.querySelector('.compare-stage'),'hidden candidate comparison')
  assert.match(document.querySelector('.compare-stage').textContent,new RegExp(candidateA.canonical_name))
  await click('후보 화면으로')
  await waitForUi(()=>document.querySelector('.switch-candidate-refinement'),'back to refined list')
  assert.deepEqual(session().candidateFeedTypes,['건식'])
  await inputValue(document.querySelector('.switch-candidate-search input'), candidateA.canonical_name)
  assert.equal(all('.switch-candidate-row').length,0)
  assert.match(document.querySelector('.switch-candidate-list').textContent,/좁힌 범위에서 이름 검색 결과가 없습니다/)
  const recovery = exactButton('형태·레시피 좁히기만 해제')
  assert.ok(recovery.closest('.switch-candidate-list'))
  await click(recovery)
  assert.equal(document.activeElement, document.querySelector('.switch-candidate-search input'))
  assert.equal(session().candidateQuery,candidateA.canonical_name)
  assert.equal(all('.switch-candidate-row').length,1)
  assert.deepEqual(session().compareIds,[candidateA.product_id])
  assert.equal(session().variantSelection.variantId,'variant_current_1')
})

test('browse history and reload keep refinements, same criteria preserve them and actual criteria changes clear them', async () => {
  await reachUndecidedResults()
  await click(exactButton('습식')); await click(exactButton('생선'))
  await selectCandidate(); await click(exactButton('제품 상세 보기 →'))
  await waitForUi(()=>document.querySelector('.detail-stage'),'refined candidate detail')
  await browserBack(()=>document.querySelector('.switch-candidate-inspector'),'refined inspector history')
  assert.deepEqual(session().candidateFeedTypes,['습식'])
  await click(document.querySelector('.switch-preview-topline>button'))
  await remountApp()
  await waitForUi(()=>document.querySelector('.switch-candidate-refinement'),'reload browse list')
  assert.deepEqual(session().candidateRecipeFamilies,['fish'])
  assert.match(document.querySelector('.switch-focus-refine > summary').textContent, /습식, 생선/)
  await click('조건 수정'); await click('후보부터 보기')
  assert.deepEqual(session().candidateFeedTypes,['습식'])
  await click('조건 수정'); await click(exactButton('습식')); await click('후보 제품 보기')
  assert.equal(session().criteriaUndecided,false)
  assert.deepEqual(session().candidateFeedTypes,[]);assert.deepEqual(session().candidateRecipeFamilies,[])
  assert.equal(document.querySelector('.switch-candidate-refinement'),null)
})

test('a retained local candidate preserves its inspection context when the list is narrowed differently', async () => {
  await reachUndecidedResults()
  await click(exactButton('습식'));await click(exactButton('생선'))
  await selectCandidate();await click(exactButton('제품 상세 보기 →'));await click('후보로 남기기')
  assert.ok(journey().retained[0].context.labels.includes('목록 좁히기 · 습식 · 생선 레시피'))
  await click(document.querySelector('.detail-return-action'))
  await waitForUi(()=>document.querySelector('.switch-candidate-inspector'),'retained refined inspector')
  await click(document.querySelector('.switch-preview-topline>button'))
  await click(exactButton('좁히기 해제'));await click(exactButton('건식'))
  assert.equal(journey().retained[0].active,true)
  assert.ok(journey().retained[0].context.labels.includes('목록 좁히기 · 습식 · 생선 레시피'))
  assert.equal(searchRuns.length,0);assert.equal(considerations.length,0);assert.equal(decisions.length,0)
})

test('an empty refined list is recoverable without losing current food or creating a preference', async () => {
  await reachUndecidedResults()
  await click(exactButton('동결건조'))
  assert.equal(all('.switch-candidate-row').length,0)
  assert.match(document.querySelector('.switch-candidate-list').textContent,/선택한 표기의 후보가 없습니다/)
  const recovery = exactButton('형태·레시피 좁히기만 해제')
  assert.ok(recovery.closest('.switch-candidate-list'))
  await click(recovery)
  assert.equal(document.activeElement, document.querySelector('.switch-candidate-search input'))
  assert.equal(all('.switch-candidate-row').length,3)
  await click(exactButton('습식'))
  await click('처음부터 시작')
  assert.deepEqual(session().candidateFeedTypes,[])
  assert.equal(session().currentProductId,null)
})

async function reachNoChangeResults() {
  await renderApp();await chooseCurrent();await click(variantButton('1 kg'));await click(exactButton('다음 →'))
  await click('특별히 바꾸고 싶은 점 없음');await click('후보 제품 보기')
  await waitForUi(()=>document.querySelector('.switch-candidate-list'),'explicit no-change browse')
}

test('explicit no change offers the same refinement and direct comparison help without becoming undecided intent', async () => {
  await reachNoChangeResults()
  assert.equal(session().noChangeIntent,true);assert.equal(session().criteriaUndecided,false)
  assert.ok(document.querySelector('.switch-candidate-refinement'))
  await click(exactButton('습식'));await click(exactButton('생선'))
  await selectCandidate();assert.ok(exactButton('열량·영양 비교 →'));assert.ok(exactButton('원재료 비교 →'))
  await click('열량·영양 비교');assert.equal(session().compareTab,'nutrition')
  await click('후보 화면으로');await waitForUi(()=>document.querySelector('.switch-candidate-inspector'),'no-change compare return')
  await click(document.querySelector('.switch-preview-topline>button'));await remountApp()
  assert.equal(session().noChangeIntent,true);assert.equal(session().criteriaUndecided,false)
  assert.deepEqual(session().candidateFeedTypes,['습식']);assert.deepEqual(session().candidateRecipeFamilies,['fish'])
  await click('조건 수정');await click('후보 제품 보기')
  assert.deepEqual(session().candidateFeedTypes,['습식'])
})

test('no-change refinement detaches a delayed old run and never backfills refined local decisions after clearing', async () => {
  let resolveRun
  const fetchImpl=globalThis.fetch
  globalThis.fetch=window.fetch=async(input,init={})=>{
    if(String(input).endsWith('/search-runs')&&!resolveRun){searchRuns.push(JSON.parse(init.body));return new Promise(resolve=>{resolveRun=()=>resolve(Response.json({search_run_id:'delayed-no-change'}))})}
    return fetchImpl(input,init)
  }
  await reachNoChangeResults();await waitForUi(()=>Boolean(resolveRun),'delayed no-change request')
  await click(exactButton('습식'));await selectCandidate();await click(exactButton('제품 상세 보기 →'));await click('후보로 남기기')
  const local=journey().retained[0];assert.equal(local.context.candidateRefined,true);assert.equal(local.context.criteriaUndecided,undefined)
  assert.equal(local.searchRunId,null);assert.equal(local.pendingIntake,undefined)
  await act(async()=>resolveRun());assert.equal(considerations.length,0);assert.equal(decisions.length,0)
  await click(document.querySelector('.detail-return-action'));await waitForUi(()=>document.querySelector('.switch-candidate-inspector'),'refined local return')
  await click(document.querySelector('.switch-preview-topline>button'));await click('좁히기 해제')
  assert.equal(searchRuns.length,1,'identical complete criteria may reconnect the acknowledged run')
  assert.equal(decisions.length,0);await click('남긴 후보에서 제거');assert.equal(decisions.length,0)
  await retainAFromDetail();await waitForUi(()=>decisions.length===1,'new complete retention')
  const normal=journey().retained.find(row=>row.active);assert.equal(normal.context.candidateRefined,undefined)
  assert.notEqual(normal.id,local.id);assert.equal(decisions[0].search_run_id,'delayed-no-change')
})

test('removing a previously acknowledged record during refinement keeps its original context', async () => {
  await reachNoChangeResults();await retainAFromDetail();await waitForUi(()=>decisions.length===1,'original no-change retention')
  const original=journey().retained[0];assert.equal(original.context.candidateRefined,undefined)
  await click(document.querySelector('.detail-return-action'));await waitForUi(()=>document.querySelector('.switch-candidate-inspector'),'normal retention return')
  await click(document.querySelector('.switch-preview-topline>button'));await click(exactButton('습식'))
  await click('남긴 후보에서 제거');await waitForUi(()=>decisions.length===2,'old record removal')
  assert.equal(decisions[1].search_run_id,original.searchRunId)
  assert.equal(decisions[1].kind,'retained_candidate_removed')
})

test('a personal concern can proceed without inventing a change or sending undecided exploration', async () => {
  await renderApp(); await chooseCurrent(); await click(variantButton('1 kg')); await click(exactButton('다음 →'))
  assert.equal(exactButton('유지할 점 고르기 ↓'), undefined)
  await click('메모하기')
  await textareaValue(document.querySelector('dialog textarea'), 'PRIVATE_PRICE 가격이 부담되고 잘 먹는 것은 유지하고 싶음')
  await click('메모 남기기')
  const heading = document.querySelector('#switch-keep-title')
  let scrollOptions
  heading.scrollIntoView = options => { scrollOptions = options }
  await click(exactButton('유지할 점 고르기 ↓'))
  assert.equal(document.activeElement, heading)
  assert.equal(scrollOptions.block, 'start')
  assert.equal(session().keep.feedType, '', 'opening the existing choices does not pick a condition')
  await click('후보부터 보기')
  assert.equal(session().criteriaUndecided, true)
  assert.equal(session().noChangeIntent, false)
  assert.equal(session().changeBrand, false)
  assert.deepEqual(session().change, app.emptySwitchCriteria())
  assert.match(document.querySelector('.switch-prototype-criteria').textContent, /후보를 보며 정하기.*아직 정하지 않음/s)
  assert.equal(searchRuns.length, 0)
  await retainAFromDetail()
  assert.equal(journey().retained[0].context.criteriaUndecided, true)
  assert.match(app.journeyCopyText(journey()), /바꿀 조건은 후보를 보며 정하기/)
  assert.equal(journey().retained[0].pendingIntake, undefined)
  await click(document.querySelector('.detail-return-action'))
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'detail back to undecided inspector')
  await click(document.querySelector('.switch-candidate-inspector .switch-preview-topline button'))
  await remountApp()
  assert.equal(session().criteriaUndecided, true)
  assert.match(journey().memo, /PRIVATE_PRICE/)
  assert.equal(searchRuns.length, 0)
  assert.equal(considerations.length, 0)
  assert.equal(decisions.length, 0)
})

test('undecided inspector offers explicit lazy nutrition and ingredient comparisons with the current food fixed', async () => {
  await reachUndecidedResults()
  await selectCandidate()
  assert.equal(resourceRequests.some(path => /compare_product_(nutrition|ingredients)/.test(path)), false)
  await click('열량·영양 비교')
  assert.equal(session().compareTab, 'nutrition')
  assert.equal(session().currentProductId, current.product_id)
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  assert.ok(resourceRequests.some(path => path.includes('compare_product_nutrition')))
  assert.equal(resourceRequests.some(path => path.includes('compare_product_ingredients')), false)
  await click('후보 화면으로')
  await waitForUi(() => document.querySelector('.switch-candidate-list'), 'comparison back to undecided list')
  await selectCandidate()
  await click('원재료 비교')
  assert.equal(session().compareTab, 'ingredients')
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  assert.ok(resourceRequests.some(path => path.includes('compare_product_ingredients')))
  assert.equal(searchRuns.length, 0)
  assert.equal(considerations.length, 0)
})

test('choosing concrete criteria starts a fresh run without backfilling local undecided decisions', async () => {
  await reachUndecidedResults(); await retainAFromDetail()
  await click(document.querySelector('.detail-return-action'))
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'retained detail back to inspector')
  await click(document.querySelector('.switch-candidate-inspector .switch-preview-topline button'))
  await click('조건 수정')
  await click(exactButton('습식'))
  await click('후보 제품 보기')
  await waitForUi(() => searchRuns.length === 1, 'new concrete run')
  assert.equal(session().criteriaUndecided, false)
  assert.equal(decisions.length, 0)
  assert.equal(journey().retained[0].context.criteriaUndecided, true)
  await click('남긴 후보에서 제거')
  assert.equal(decisions.length, 0, 'removing an old local-only row must not bind it to the new run')
  await retainAFromDetail()
  await waitForUi(() => decisions.length === 1, 'new explicit retention')
  assert.equal(decisions[0].kind, 'candidate_retained')
  assert.equal(journey().retained.filter(row => row.active).length, 1)
  assert.equal(journey().retained.find(row => row.active).context.criteriaUndecided, undefined)
})

test('undecided comparison respects five slots and never adds a sixth silently', async () => {
  catalogProducts = [current, ...Array.from({ length: 6 }, (_, index) => product(`product_browse_${index}`, `둘러볼 후보 ${index}`))]
  await renderApp(); await chooseCurrent(); await click(variantButton('1 kg')); await click(exactButton('다음 →')); await click('후보부터 보기')
  for (const action of all('.switch-candidate-compare').slice(0, 5)) await click(action)
  await selectCandidate('둘러볼 후보 5')
  assert.equal(exactButton('열량·영양 비교 →').disabled, true)
  assert.equal(exactButton('원재료 비교 →').disabled, true)
  assert.equal(session().compareIds.length, 5)
  const full = session().compareIds
  await click(exactButton('비교 목록 정리'))
  const basket = document.querySelector('#switch-compare-selection')
  const removeFirst = basket.querySelector('.switch-basket-remove')
  assert.equal(basket.open, true)
  assert.equal(document.activeElement, removeFirst)
  assert.deepEqual(session().compareIds, full)
  await click(removeFirst)
  assert.deepEqual(session().compareIds, full.slice(1))
  assert.match(document.querySelector('.switch-candidate-inspector h1').textContent, /둘러볼 후보 5/)
  await click('원재료 비교')
  assert.equal(session().compareIds.length, 5)
  assert.equal(session().compareIds.at(-1), 'product_browse_5')
  await browserBack(() => document.querySelector('.switch-results-stage') && !document.querySelector('.compare-stage'), 'return to candidate list')
  await selectCandidate('둘러볼 후보 0')
  await click('상세 보기')
  await waitForUi(() => document.querySelector('.detail-compare-basket'), 'full comparison list available inside detail')
  const detailBasket = document.querySelector('.detail-compare-basket')
  detailBasket.querySelector('summary').click()
  const detailRemove = detailBasket.querySelector('li button')
  detailRemove.focus()
  await click(detailRemove)
  assert.equal(document.activeElement, document.querySelector('.detail-selection-baseline'))
  assert.equal(session().detailProductId, 'product_browse_0')
  assert.equal(session().compareIds.length, 4)
  assert.ok(!session().compareIds.includes('product_browse_0'), 'not added automatically')
  await click(exactButton('비교에 추가'))
  assert.equal(session().compareIds.length, 5)
  assert.equal(session().compareIds.at(-1), 'product_browse_0')
  assert.equal(session().currentProductId, current.product_id)
})

test('a delayed concrete run cannot attach considerations to a later undecided exploration', async () => {
  const originalFetch = globalThis.fetch
  let release
  globalThis.fetch = window.fetch = async (input, init) => {
    if (String(input).endsWith('/search-runs') && !release) return new Promise(resolve => { release = () => resolve(originalFetch(input, init)) })
    return originalFetch(input, init)
  }
  await renderApp(); await reachResultsWithConditions({ avoidIngredient: false })
  await waitForUi(() => release, 'held concrete run')
  await click('조건 수정'); await click(exactButton('습식')); await click('후보부터 보기')
  await selectCandidate()
  await act(async () => { release(); await new Promise(resolve => setTimeout(resolve, 0)) })
  assert.equal(session().criteriaUndecided, true)
  assert.equal(searchRuns.length, 1)
  assert.equal(considerations.length, 0)
  assert.equal(decisions.length, 0)
})

test('candidate list explains common matches once without losing inspector facts or closing focus', async () => {
  await renderApp()
  await reachResultsWithConditions({ avoidIngredient: false })
  const rows = all('.switch-candidate-row')
  assert.equal(rows.length, 2)
  for (const row of rows) {
    assert.equal(row.querySelector('.is-keep'), null)
    assert.equal(row.querySelector('.is-change'), null)
    assert.equal(row.querySelector('.switch-candidate-ingredients'), null)
  }
  assert.match(document.querySelector('.switch-prototype-criteria').textContent, /습식/)
  assert.match(document.querySelector('.switch-prototype-criteria').textContent, /실내묘/)
  await selectCandidate(candidateA.canonical_name)
  const inspector = document.querySelector('.switch-candidate-inspector')
  assert.match(inspector.textContent, /유지할 점.*실내묘/s)
  assert.match(inspector.textContent, /바꿀 점.*습식/s)
  assert.doesNotMatch(inspector.textContent, /규격 수|동일 배합 확인 시장|확인된 유통 시장/)
  assert.equal(all('.switch-inspector-decision dt').some(node => node.textContent === '미확인'), false)
  assert.match(inspector.textContent, /제조국.*포장별 자료 포함/s)
  await click(inspector.querySelector('.switch-preview-topline button'))
  assert.equal(document.activeElement, rows[0])
})

test('candidate-specific matches and requested unknowns stay visible while empty unrequested facts disappear', async () => {
  catalogProducts = [current, candidateA, { ...candidateB, official_targets: [], features: [] }, singleSku]
  await renderApp()
  await reachResultsWithConditions({ avoidIngredient: false })
  const known = all('.switch-candidate-row').find(node => node.textContent.includes(candidateA.canonical_name))
  const unknown = all('.switch-candidate-row').find(node => node.textContent.includes(candidateB.canonical_name))
  assert.match(known.querySelector('.is-keep').textContent, /실내묘/)
  assert.match(unknown.querySelector('.is-unknown').textContent, /실내묘/)
  assert.equal(known.closest('section').getAttribute('aria-label'), '선택한 표기를 확인한 후보')
  assert.equal(unknown.closest('section').getAttribute('aria-label'), '선택한 조건을 확인하지 못한 후보')
  assert.match(unknown.closest('section').querySelector('.switch-candidate-group-heading').textContent, /원료·영양 정보 전체가 부족하다는 뜻은 아닙니다/)
  assert.equal(unknown.querySelector('.is-change'), null, 'shared wet-food match is still shown in the common criteria')
  await selectCandidate(candidateB.canonical_name)
  const inspector = document.querySelector('.switch-candidate-inspector')
  assert.match(inspector.querySelector('.switch-inspector-decision').textContent, /미확인.*실내묘/s)
  const info = [...inspector.querySelectorAll('.switch-inspector-section')].find(node => node.textContent.includes('제품 정보 요약'))
  assert.doesNotMatch(info.textContent, /대상 표기|제품 특징|확인된 값 없음/)
  assert.match(info.textContent, /레시피 표기/)
  const before = session()
  await click(exactButton('현재 사료와 영양 비교 →'))
  await waitForUi(() => document.querySelector('.compare-stage'), 'direct nutrition comparison')
  assert.equal(session().compareTab, 'nutrition')
  assert.deepEqual(session().compareIds, [candidateB.product_id])
  assert.equal(session().currentProductId, before.currentProductId)
  assert.deepEqual(session().variantSelection, before.variantSelection)
  assert.deepEqual(session().change, before.change)
  assert.deepEqual(session().keep, before.keep)
})

test('candidate preview opens an ingredient comparison when an ingredient is excluded', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await click(document.querySelector(`[data-switch-compare-product-id="${candidateA.product_id}"]`))
  await selectCandidate(candidateB.canonical_name)
  const before = session()
  const action = exactButton('현재 사료와 원재료 비교 →')
  assert.ok(action, 'the preview names the evidence it will open')
  await click(action)
  await waitForUi(() => document.querySelector('.compare-stage'), 'direct ingredient comparison')
  assert.equal(session().compareTab, 'ingredients')
  assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent, '원재료')
  assert.deepEqual(session().compareIds, [candidateA.product_id, candidateB.product_id])
  assert.equal(session().compareCandidateId, candidateB.product_id)
  assert.equal(session().currentProductId, before.currentProductId)
  assert.deepEqual(session().variantSelection, before.variantSelection)
  assert.deepEqual(session().ingredientAvoidTerms, before.ingredientAvoidTerms)
  await click('후보 화면으로')
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'return to selected candidate')
  assert.equal(session().selectedCandidateId, candidateB.product_id)
})

test('browsing without chosen criteria does not invent an empty condition comparison', async () => {
  await renderApp()
  await chooseCurrent()
  await waitForUi(() => variantButton('1 kg') !== undefined, 'variant option')
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  await click('특별히 바꾸고 싶은 점 없음')
  await click('후보 제품 보기')
  await selectCandidate(candidateA.canonical_name)
  assert.equal(document.querySelector('.switch-inspector-decision'), null)
  assert.match(document.querySelector('.switch-candidate-inspector').textContent, /제품 정보 요약/)
  assert.deepEqual(session().ingredientAvoidTerms, [])
})

test('candidate inspector keeps full relationships and closing restores selected-row focus', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate(candidateA.canonical_name)

  const selectedRow = all('.switch-candidate-row').find((node) => node.textContent.includes(candidateA.canonical_name))
  assert.ok(selectedRow.classList.contains('is-selected'))
  const inspector = document.querySelector('.switch-candidate-inspector')
  assert.ok(inspector)
  assert.match(inspector.textContent, /선택한 조건과 비교/)
  assert.match(inspector.textContent, /비교 기준.*현재브랜드.*현재 건식 사료.*1 kg/s)
  assert.match(inspector.textContent, /제품 정보 요약/)
  assert.match(selectedRow.closest('.switch-candidate-group').textContent, /확인한 자료에 선택 원료 표기 없음/)
  assert.match(selectedRow.querySelector('.is-ingredient-reviewed').textContent, /확인 자료에 닭 표기 없음/)
  assert.match(inspector.textContent, /확인 자료에 닭 표기 없음/)

  await click(inspector.querySelector('.switch-preview-topline button'))
  assert.equal(document.querySelector('.switch-candidate-inspector'), null)
  assert.equal(document.activeElement, selectedRow)
  assert.ok(selectedRow.classList.contains('is-selected') === false)
  assert.equal(session().selectedCandidateId, null)
})

test('selected ingredient evidence precedes detail tabs and survives comparison-detail navigation', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate()
  await click('상세 보기')
  const context = document.querySelector('.detail-selection-context')
  assert.ok(context)
  assert.match(context.textContent, /현재브랜드.*현재 건식 사료.*1 kg/s)
  assert.match(context.textContent, /피하고 싶은 원료.*닭/s)
  assert.match(context.textContent, /확인 자료에 닭 표기 없음/)
  assert.match(context.textContent, /이 표기만으로는 포함 여부를 알기 어려워요/)
  assert.ok(context.compareDocumentPosition(document.querySelector('.detail-tabs')) & window.Node.DOCUMENT_POSITION_FOLLOWING)
  const ingredientAction = context.querySelector('.primary-action')
  assert.match(ingredientAction.textContent, /원재료 확인/)
  assert.equal([...context.querySelectorAll('button')].find(node => node.textContent.includes('영양도 비교하기')).classList.contains('primary-action'), false)
  await click(ingredientAction)
  assert.equal(document.querySelector('#detail-tab-ingredients').getAttribute('aria-selected'), 'true')
  assert.equal(document.activeElement.id, 'detail-tab-ingredients')
  assert.match(document.querySelector('.detail-selection-context').textContent, /확인 자료에 닭 표기 없음/)
  await click(exactButton('개요'))
  await click(exactButton('비교에 추가'))
  await click('돌아가기')
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'candidate after detail return')
  await click('현재 사료와 비교')
  await click(exactButton('원재료'))
  const verdictRow = [...document.querySelectorAll('.compare-ingredient-wide .compare-switch-overview-row')].find(node => node.querySelector('.compare-row-label')?.textContent === '닭 확인 결과')
  assert.ok(verdictRow, 'SWITCH passes selected ingredient terms into comparison')
  const reviewedVerdict = verdictRow.querySelector('[data-evidence-state="reviewed-not-found"]')
  assert.equal(reviewedVerdict?.textContent, '확인한 원료표에 표기 없음')
  await click(all('.compare-detail-link')[0])
  assert.match(document.querySelector('.detail-selection-context').textContent, /피하고 싶은 원료.*닭.*확인 자료에 닭 표기 없음/s)
})

test('unknown ingredient and chicken in the name stay distinct from reviewed-not-found evidence', async () => {
  const uncertain = { ...candidateB, canonical_name: '닭고기 표기 예시', reviewed_not_found_ingredient_terms: [], insufficient_evidence_ingredient_terms: ['chicken'] }
  catalogProducts = [current, candidateA, uncertain, singleSku]
  await renderApp()
  await reachResultsWithConditions()
  const rows = all('.switch-candidate-row')
  assert.equal(rows.some(row => row.textContent.includes(singleSku.canonical_name)), false)
  const unknown = rows.find(row => row.textContent.includes(uncertain.canonical_name))
  assert.ok(unknown)
  assert.match(unknown.textContent, /닭 포함 여부.*현재 자료로는 포함 여부를 알기 어려워요/)
  assert.match(unknown.textContent, /제품 이름에는 닭고기 표기가 있어요/)
  assert.equal(unknown.querySelector('[data-evidence-state="reviewed-not-found"]'), null)
  await selectCandidate(uncertain.canonical_name)
  await click('원재료부터 확인')
  const context = document.querySelector('.detail-selection-context')
  assert.match(context.textContent, /닭 포함 여부.*현재 자료로는 포함 여부를 알기 어려워요/)
  assert.doesNotMatch(context.textContent, /찾지 못했어요|알레르기 안전|잘 맞아요/)
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])
  assert.equal(document.querySelector('#detail-tab-ingredients').getAttribute('aria-selected'), 'true')
  assert.ok(context.compareDocumentPosition(document.querySelector('.detail-context-actions')) & window.Node.DOCUMENT_POSITION_FOLLOWING)
})


test('fixture: candidate relationship renders 3+ long ingredient evidence items without display truncation', async () => {
  const terms = [
    '닭고기와 닭고기 부산물을 포함한 매우 긴 원료 근거',
    '칠면조 단백질과 장문 원료 근거',
    '오리 단백질과 추가 확인 근거',
    '가수분해 동물성 단백질과 긴 확인 문구',
  ]
  catalogProducts = catalogProducts.map((item) => {
    if (item.product_id === current.product_id) return { ...item, confirmed_present_ingredient_terms: terms, direct_evidence_ingredient_terms: terms }
    if (item.product_id === candidateA.product_id) return { ...item, reviewed_not_found_ingredient_terms: terms }
    return item
  })
  variantsByProduct.set(current.product_id, [
    { ...variant(current.product_id, 'variant_current_1', '1 kg', 1), confirmed_present_ingredient_terms: terms, direct_evidence_ingredient_terms: terms },
    variant(current.product_id, 'variant_current_2', '2 kg', 2),
  ])

  await renderApp()
  await chooseCurrent()
  await waitForUi(() => variantButton('1 kg') !== undefined, 'fixture actual SKU')
  await click(variantButton('1 kg'))
  await click(exactButton('다음 →'))
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'fixture CHANGE')
  await click(exactButton('습식'))
  const ingredientButtons = all('.switch-current-ingredients button')
  assert.ok(ingredientButtons.length >= 4)
  for (const ingredientButton of ingredientButtons) await click(ingredientButton)
  await waitForUi(() => document.querySelector('.switch-inline-keep'), 'fixture KEEP')
  await click('후보 제품 보기')
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'fixture results')

  const row = all('.switch-candidate-row').find((node) => node.textContent.includes(candidateA.canonical_name))
  assert.ok(row)
  await selectCandidate(candidateA.canonical_name)
  const ingredientLines = all('.switch-ingredient-inspector dd')
  assert.equal(ingredientLines.length, terms.length)
  for (const term of terms) {
    assert.ok(ingredientLines.some(line => line.textContent.includes(`확인 자료에 ${term} 표기 없음`)))
  }
})

test('ingredient groups retain exact batch order in search runs and load-more considerations', async () => {
  const rows = Array.from({ length: 45 }, (_, index) => ({ ...candidateA, product_id: `product_group_${index}`, brand: `브랜드${String(index).padStart(2, '0')}`, canonical_name: `그룹 제품 ${index}`, reviewed_not_found_ingredient_terms: index % 2 ? [] : ['chicken'], insufficient_evidence_ingredient_terms: index % 2 ? ['chicken'] : [] }))
  catalogProducts = [current, ...rows]
  await renderApp(); await reachResultsWithConditions()
  await waitForUi(() => searchRuns.length === 1, 'grouped run recorded')
  const renderedIds = all('.switch-candidate-item').map(item => item.querySelector('[data-switch-compare-product-id]').dataset.switchCompareProductId)
  assert.equal(renderedIds.length, 40)
  assert.deepEqual(searchRuns[0].initial_presented_product_ids, renderedIds)
  assert.equal(all('.switch-candidate-group.is-reviewed .switch-candidate-row').length, 23)
  assert.equal(all('.switch-candidate-group.is-unresolved .switch-candidate-row').length, 17)
  const more = button('제품 더 보기')
  more.focus()
  await click(more)
  assert.equal(all('.switch-candidate-row').length, 45)
  const firstNew = all('.switch-candidate-row').find(node => !renderedIds.includes(node.dataset.productId))
  assert.equal(document.activeElement, firstNew)
  const last = all('.switch-candidate-compare').at(-1)
  await click(last)
  await waitForUi(() => considerations.length === 1, 'load-more grouped consideration')
  const record = considerations[0]
  assert.equal(record.context_kind, 'load_more')
  assert.deepEqual(record.presented_product_ids, all('.switch-candidate-compare').slice(40).map(node => node.dataset.switchCompareProductId))
  assert.equal(record.presented_product_ids[record.position], last.dataset.switchCompareProductId)
})

test('candidate groups keep unspecified manufacturer wording separate from an unlisted ingredient name', async () => {
  const confirmed = { ...candidateA, product_id: 'product_confirmed_chicken', canonical_name: '닭이 확인된 후보', confirmed_present_ingredient_terms: ['chicken'], direct_evidence_ingredient_terms: ['chicken'] }
  catalogProducts.push(confirmed)
  questionSources = [candidateA, candidateB].map((candidate, index) => ({
    product_id: candidate.product_id,
    raw_text: index === 0 ? 'Poultry meal, Rice' : 'Herring, Rice',
    completeness_status: 'full', observation_scope: 'product', market_code: 'KR', is_manufacturer_source: true,
  }))
  await renderApp()
  await reachResultsWithConditions()
  const row = product => document.querySelector(`.switch-candidate-row[data-product-id="${product.product_id}"]`)
  await waitForUi(() => row(candidateA)?.querySelector('.is-ingredient-unknown'), 'manufacturer wording is displayed as unresolved')
  assert.match(document.querySelector('.switch-prototype-criteria > summary').textContent, /피하고 싶은 원료 · 닭.*포함이 확인된 제품은 제외했어요/)
  assert.match(row(candidateA).closest('.switch-candidate-group').textContent, /포함 여부를 판단하기 어려운 후보/)
  assert.match(document.getElementById('switch-unresolved-note').textContent, /후보에 남겨뒀어요/)
  assert.match(row(candidateA).textContent, /동물 종류 표시 없음.*Poultry meal/)
  assert.match(row(candidateB).closest('.switch-candidate-group').textContent, /확인한 자료에 선택 원료 표기 없음/)
  assert.match(row(candidateB).textContent, /확인 자료에 닭 표기 없음/)
  assert.equal(row(confirmed), null)
})

test('detail without ingredient avoidance retains a direct current-food comparison action', async () => {
  await renderApp(); await reachResultsWithConditions({ avoidIngredient: false })
  await selectCandidate(candidateA.canonical_name); await click('상세 보기')
  const action = document.querySelector('.detail-selection-context .primary-action')
  assert.match(action.textContent, /현재 사료와 영양 비교/)
  assert.deepEqual(session().ingredientAvoidTerms, [])
  await click(action)
  assert.equal(session().compareTab, 'nutrition')
  assert.deepEqual(session().compareIds, [candidateA.product_id])
})

test('detail nutrition shortcut preserves comparison order and displays the explicitly requested candidate', async () => {
  await renderApp(); await reachResultsWithConditions()
  await click(all('.switch-candidate-compare')[0])
  await selectCandidate(candidateB.canonical_name); await click('상세 보기')
  await click('영양도 비교하기')
  await waitForUi(() => document.querySelector('.compare-stage'), 'nutrition comparison shortcut')
  assert.deepEqual(session().compareIds, [candidateA.product_id, candidateB.product_id])
  assert.equal(session().compareTab, 'nutrition')
  assert.equal(session().currentProductId, current.product_id)
  assert.equal(session().variantSelection.variantId, 'variant_current_1')
  assert.match(document.querySelector('.compare-mobile-candidate-picker>button').textContent, new RegExp(candidateB.canonical_name))
  await click('후보 화면으로')
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'return to candidate from shortcut')
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])
})

test('detail nutrition shortcut respects the existing five-candidate limit', async () => {
  const rows = Array.from({ length: 6 }, (_, index) => ({ ...candidateA, product_id: `product_limit_${index}`, brand: `브랜드${index}`, canonical_name: `한도 제품 ${index}` }))
  catalogProducts = [current, ...rows]
  await renderApp(); await reachResultsWithConditions()
  for (const control of all('.switch-candidate-compare').slice(0, 5)) await click(control)
  const original = [...session().compareIds]
  await selectCandidate(rows[5].canonical_name)
  await click(exactButton('비교 목록 정리'))
  const basket = document.querySelector('#switch-compare-selection')
  assert.equal(basket.open, true)
  assert.equal(document.activeElement, basket.querySelector('.switch-basket-remove'))
  assert.deepEqual(session().compareIds, original)
  await click('상세 보기')
  const shortcut = button('영양도 비교하기')
  assert.equal(shortcut.disabled, true)
  assert.equal(document.querySelector('.detail-selection-context .primary-action').disabled, false, 'ingredient inspection is available even when comparison is full')
  assert.deepEqual(session().compareIds, original)
  assert.equal(session().compareOpen, false)
})

test('SWITCH candidate detail comparison changes survive browser and explicit return without changing current SKU or criteria', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate(candidateA.canonical_name)
  const before = session()
  await click('상세 보기')
  await waitForUi(() => document.querySelector('.detail-context-actions'), 'detail comparison action')
  await click('비교에 추가')
  await browserBack(() => document.querySelector('.switch-candidate-inspector') && !document.querySelector('.detail-stage'), 'candidate detail add return')
  assert.deepEqual(session().compareIds, [candidateA.product_id])
  assert.equal(session().currentProductId, before.currentProductId)
  assert.deepEqual(session().variantSelection, before.variantSelection)
  assert.deepEqual(session().change, before.change)
  assert.deepEqual(session().keep, before.keep)
  await click('상세 보기')
  await click('비교에서 제거')
  await click('돌아가기')
  await waitForUi(() => document.querySelector('.switch-candidate-inspector') && !document.querySelector('.detail-stage'), 'candidate detail remove return')
  assert.deepEqual(session().compareIds, [])
  assert.equal(session().currentProductId, before.currentProductId)
  assert.deepEqual(session().variantSelection, before.variantSelection)
})

test('candidate name search survives Home resume and refresh with the same SWITCH basket', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await click(all('.switch-candidate-compare')[0])
  const before = session()
  await inputValue(document.querySelector('.switch-candidate-search input'), '전환 습식 A')
  await click(exactButton('CATFOOD'))
  await waitForUi(() => document.querySelector('.home-shell'), 'Home with resumable task')
  assert.match(document.querySelector('.home-switch-actions').textContent, /이어서 찾기.*새로 찾기/s)
  assert.match(document.querySelector('.home-entry-route:last-child').textContent, /현재 건식 사료/)
  await click('이어서 찾기')
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'resume candidates')
  assert.equal(document.querySelector('.switch-candidate-search input').value, '전환 습식 A')
  assert.deepEqual(session().compareIds, before.compareIds)
  await remountApp()
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'refresh candidates')
  assert.equal(document.querySelector('.switch-candidate-search input').value, '전환 습식 A')
  assert.deepEqual(session().compareIds, before.compareIds)
})

test('unchanged SWITCH reapply keeps candidates and query; changed criteria clear them at application', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await click(all('.switch-candidate-compare')[0])
  await inputValue(document.querySelector('.switch-candidate-search input'), '전환')
  const before = session()
  await click('조건 수정')
  await click('후보 제품 보기')
  assert.deepEqual(session().compareIds, before.compareIds)
  assert.equal(session().candidateQuery, '전환')
  await click('조건 수정')
  await click(exactButton('습식'))
  await click('특별히 바꾸고 싶은 점 없음')
  await click('후보 제품 보기')
  assert.deepEqual(session().compareIds, [])
  assert.equal(session().candidateQuery, '')
})

test('explicit restart clears queries, choices, overlays and history restoration while ordinary reload still resumes', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await click(all('.switch-candidate-compare')[0])
  await inputValue(document.querySelector('.switch-candidate-search input'), '전환')
  const oldSnapshot = window.history.state
  await remountApp()
  assert.equal(session().currentProductId, current.product_id)
  await click('처음부터 시작')
  const restarted = session()
  assert.ok(restarted.restartId)
  assert.deepEqual(restarted, app.createInitialSwitchSession('', restarted.restartId))
  assert.equal(document.activeElement, document.querySelector('.switch-find-search input'))
  await remountApp()
  assert.deepEqual(session(), restarted)
  // A stale entry at first mount is also ignored in favor of the restarted session.
  window.history.replaceState(oldSnapshot, '', window.location.href)
  await remountApp()
  assert.deepEqual(session(), restarted)
  assert.equal(window.history.state.catfoodSwitchEntry, undefined)
  // A stale browser entry must not resurrect the task after an explicit restart.
  await act(async () => {
    window.history.replaceState(oldSnapshot, '', window.location.href)
    window.dispatchEvent(new window.PopStateEvent('popstate', { state: oldSnapshot }))
  })
  assert.deepEqual(session(), restarted)
  await remountApp()
  assert.deepEqual(session(), restarted)
  await browserBack(() => document.querySelector('.switch-find-search input'), 'back after restart')
  assert.deepEqual(session(), restarted)
})

test('Home new SWITCH task preserves the separate general comparison across mode changes and refresh', async () => {
  const generalUrl = BASE + '?view=workspace&mode=lookup&q=전환&criteria=1&feed=습식&age=adult&compare=product_candidate_a,product_candidate_b'
  window.history.replaceState(null, '', generalUrl)
  await renderApp({ preserveHistory: true })
  await waitForUi(() => document.querySelector('.switch-compare-dock'), 'initial general comparison')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 2\/5/)
  await click(exactButton('교체 비교'))
  assert.equal(new URL(window.location.href).searchParams.has('compare'), false)
  await reachResultsWithConditions()
  await click(all('.switch-candidate-compare')[0])
  await remountApp()
  await click(exactButton('CATFOOD'))
  await click('새로 찾기')
  assert.equal(session().currentProductId, null)
  assert.equal(session().query, '')
  await remountApp()
  await click(exactButton('제품 찾기'))
  const restoredUrl = new URL(window.location.href).searchParams
  assert.equal(restoredUrl.get('q'), '전환')
  assert.equal(restoredUrl.get('feed'), '습식')
  assert.equal(restoredUrl.get('age'), 'adult')
  assert.equal(restoredUrl.get('criteria'), '1')
  assert.equal(restoredUrl.get('compare'), 'product_candidate_a,product_candidate_b')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 2\/5/)
})

test('legacy stored results acquire an applied selection without changing product or variant; key is order independent', () => {
  const legacy = app.createInitialSwitchSession('현재')
  legacy.currentProductId = current.product_id
  legacy.variantSelection = { kind: 'variant', variantId: 'variant_current_1' }
  legacy.step = 'results'
  legacy.change.officialTargets = ['indoor', 'sterilized']
  delete legacy.restartId
  delete legacy.candidateQuery
  delete legacy.appliedCriteriaKey
  const parsed = app.parseSwitchSessionSnapshot({ version: 1, state: legacy })
  assert.equal(parsed.restartId, '')
  assert.equal(parsed.candidateQuery, '')
  assert.equal(parsed.appliedCriteriaKey, app.switchSelectionKey(parsed))
  assert.equal(parsed.variantSelection.variantId, 'variant_current_1')
  assert.equal(app.switchSelectionKey(parsed), app.switchSelectionKey({
    ...parsed, change: { ...parsed.change, officialTargets: ['sterilized', 'indoor'] },
  }))
})

test('restart invalidates an in-flight SKU response and never auto-selects the old variant', async () => {
  const mockFetch = globalThis.fetch
  let releaseVariant
  let pendingSignal
  globalThis.fetch = window.fetch = async (input, init = {}) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/switch_current_variant_options') && url.searchParams.get('product_id')?.startsWith('eq.')) {
      pendingSignal = init.signal
      return new Promise((resolvePromise) => { releaseVariant = () => resolvePromise(Response.json([variant(current.product_id, 'late_variant')])) })
    }
    return mockFetch(input, init)
  }
  await renderApp()
  await chooseCurrent()
  await waitForUi(() => releaseVariant !== undefined, 'SKU request in flight')
  await click('처음부터 시작')
  assert.equal(pendingSignal.aborted, true)
  await act(async () => { releaseVariant(); await Promise.resolve() })
  assert.equal(session().currentProductId, null)
  assert.equal(session().variantSelection.kind, 'unselected')
  assert.equal(document.querySelectorAll('.switch-sku-option').length, 0)
})


test('SWITCH detail header preserves navigation and restart from both candidate and comparison details', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await selectCandidate(candidateA.canonical_name)
  await click('비교에 추가')
  const before = session()
  await click('상세 보기')
  await waitForUi(() => document.querySelector('.detail-stage'), 'candidate detail navigation')
  assert.equal(all('.site-header').length, 1)
  assert.ok(exactButton('← 돌아가기 · 제품 목록'))
  assert.ok(exactButton('CATFOOD'))
  assert.ok(exactButton('처음부터 시작'))
  assert.equal(exactButton('교체 비교').getAttribute('aria-current'), 'page')
  await click(exactButton('교체 비교'))
  assert.ok(document.querySelector('.detail-stage'), 'active mode must not close the detail')
  await click(exactButton('제품 찾기'))
  await waitForUi(() => document.querySelector('.lookup-input'), 'LOOKUP from candidate detail')
  await click(exactButton('교체 비교'))
  await waitForUi(() => document.querySelector('.detail-stage'), 'detail restored on mode return')
  assert.deepEqual(session().compareIds, before.compareIds)
  assert.deepEqual(session().variantSelection, before.variantSelection)
  await click('돌아가기')
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'candidate return')
  await click('현재 사료와 비교')
  await waitForUi(() => document.querySelector('.compare-stage'), 'comparison')
  await click(all('.compare-detail-link')[0])
  await waitForUi(() => document.querySelector('.detail-stage'), 'comparison detail navigation')
  assert.equal(all('.site-header').length, 1)
  await click(exactButton('CATFOOD'))
  await waitForUi(() => document.querySelector('.home-shell'), 'Home from comparison detail')
  await click('이어서 찾기')
  await waitForUi(() => document.querySelector('.detail-stage'), 'resumed comparison detail')
  assert.equal(all('.site-header').length, 1)
  await click('비교로 돌아가기')
  await waitForUi(() => document.querySelector('.compare-stage'), 'comparison return')
  assert.deepEqual(session().compareIds, before.compareIds)
  assert.deepEqual(session().variantSelection, before.variantSelection)
  await click(all('.compare-detail-link')[0])
  await click('처음부터 시작')
  const restarted = session()
  assert.deepEqual(restarted, app.createInitialSwitchSession('', restarted.restartId))
  assert.equal(document.activeElement, document.querySelector('.switch-find-search input'))
  await browserBack(() => document.querySelector('.switch-find-search input'), 'back after detail restart')
  assert.deepEqual(session(), restarted)
})

function journey() { return app.readJourneyRecords() }

test('saved confirmation questions remain local beside a manual note and survive failed refresh, cancellation and reload',async()=>{
 questionSources=[{product_id:candidateA.product_id,raw_text:'Fish Oil, Natural Flavor',completeness_status:'full',observation_scope:'product',market_code:'KR',is_current_resolved_formula:false}]
 await renderApp();await reachResultsWithConditions();await retainAFromDetail()
 await click('후보 메모 쓰기')
 await textareaValue(document.querySelector('dialog textarea'),'PRIVATE_NOTE 남겨둔 이유')
 await click('메모 남기기')
 const readsBeforeQuestions = sourceRequestIds.length
 failQuestionSources = true
 await click(document.querySelector('.saved-ingredient-questions button'))
 assert.equal(sourceRequestIds.length, readsBeforeQuestions, 'use the source already read for the retained product')
 await waitForUi(()=>document.querySelector('.ingredient-question-options'),'questions loaded')
 assert.match(document.querySelector('dialog').textContent,/Fish Oil.*어종/s)
 assert.match(document.querySelector('dialog').textContent,/닭.*포함 여부/s)
 const first=document.querySelector('.ingredient-question-options input');await click(first)
 const storageKey='catfood.switch-review.v1', proto=Object.getPrototypeOf(sessionStorage), write=proto.setItem
 const blockRecordWrites = () => { proto.setItem=function(name,value) {
   if(name===storageKey) throw new window.DOMException('blocked','QuotaExceededError')
   return write.call(this,name,value)
 } }
 const original=JSON.parse(sessionStorage.getItem(storageKey)).retained[0]
 try {
   blockRecordWrites()
   await click('후보 기록에 질문 남기기')
   assert.match(document.querySelector('dialog [role="alert"]').textContent,/질문을 저장하지 못했습니다/)
   assert.equal(first.checked,false,'failed save keeps the chosen draft')
   assert.deepEqual(JSON.parse(sessionStorage.getItem(storageKey)).retained[0],original)
   assert.equal(journey().retained[0].checkQuestions,undefined)
 } finally { proto.setItem=write }
 await click('후보 기록에 질문 남기기')
 assert.equal(document.querySelector('dialog'),null)
 const saved=structuredClone(journey().retained[0].checkQuestions)
 assert.equal(saved.items.length,2)
 assert.equal(journey().retained[0].note,'PRIVATE_NOTE 남겨둔 이유')
 assert.match(app.journeyCopyText(journey()),/확인하려고 남긴 질문/)
 const key=app.switchSelectionKey(session())
 assert.doesNotMatch(window.location.href+JSON.stringify(window.history.state)+JSON.stringify(searchRuns)+JSON.stringify(considerations)+JSON.stringify(decisions),/PRIVATE_NOTE|Natural Flavor|구체적인 원료 구성/)
 await click('저장한 질문 보기·수정')
 assert.match(document.querySelector('dialog').textContent,/Natural Flavor/)
 await click('현재 자료로 질문 다시 만들기')
 await waitForUi(()=>document.querySelector('dialog [role="alert"]'),'question refresh failed')
 assert.match(document.querySelector('dialog').textContent,/기존 질문은 그대로/)
 await act(async()=>document.querySelector('dialog').dispatchEvent(new window.Event('cancel',{cancelable:true})))
 assert.deepEqual(journey().retained[0].checkQuestions,saved)
 await click('돌아가기')
 await waitForUi(()=>document.querySelector('.switch-results-stage'),'return before reload')
 await remountApp()
 assert.deepEqual(journey().retained[0].checkQuestions,saved)
 assert.equal(journey().retained[0].note,'PRIVATE_NOTE 남겨둔 이유')
 assert.equal(app.switchSelectionKey(session()),key)
 const deleteQuestion=exactButton('저장한 질문 지우기')
 deleteQuestion.focus()
 try {
   blockRecordWrites()
   await click(deleteQuestion)
   assert.match(document.querySelector('.saved-ingredient-questions [role="alert"]').textContent,/질문을 지우지 못했습니다/)
   assert.equal(document.activeElement,deleteQuestion)
   assert.deepEqual(journey().retained[0].checkQuestions,saved)
   assert.deepEqual(JSON.parse(sessionStorage.getItem(storageKey)).retained[0].checkQuestions,saved)
 } finally { proto.setItem=write }
 await click(deleteQuestion)
 assert.equal(document.activeElement,exactButton('확인할 질문 정리하기'))
 assert.equal(journey().retained[0].checkQuestions,undefined)
 assert.equal(journey().retained[0].note,'PRIVATE_NOTE 남겨둔 이유')
 await remountApp()
 assert.equal(journey().retained[0].checkQuestions,undefined)
 assert.equal(journey().retained[0].note,'PRIVATE_NOTE 남겨둔 이유')
})
test('a completed empty source read can generate general questions without another request', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await retainAFromDetail()
  const before = sourceRequestIds.length
  failQuestionSources = true
  await click(document.querySelector('.saved-ingredient-questions button'))
  await waitForUi(() => document.querySelector('.ingredient-question-options'), 'questions for missing source')
  assert.equal(sourceRequestIds.length, before)
  assert.match(document.querySelector('dialog textarea').value, /최신 전체 원료표/)
  assert.doesNotMatch(document.querySelector('dialog textarea').value, /Fish Oil/)
})

test('a retained product with an unread source can retry a failed question lookup', async () => {
  await renderApp()
  await reachResultsWithConditions({ avoidIngredient: false })
  await retainAFromDetail()
  failQuestionSources = true
  await click(document.querySelector('.saved-ingredient-questions button'))
  await waitForUi(() => document.querySelector('dialog [role="alert"]'), 'failed lookup for unread source')
  assert.equal(document.querySelector('.ingredient-question-options'), null)
  questionSources = [{product_id:candidateA.product_id,raw_text:'Fish Oil',completeness_status:'full',observation_scope:'product',market_code:'KR',is_current_resolved_formula:false}]
  failQuestionSources = false
  await click('자료 다시 불러오기')
  await waitForUi(() => document.querySelector('.ingredient-question-options'), 'retried question lookup')
  assert.match(document.querySelector('dialog textarea').value, /Fish Oil.*어종/s)
})

async function textareaValue(element, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(element, value)
    element.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}
async function retainAFromDetail() {
  await selectCandidate()
  await click('상세 보기')
  await waitForUi(() => button('후보로 남기기'), 'retention available in full detail')
  await click('후보로 남기기')
}

async function reachSourceResults() {
  await chooseCurrent(); await click(variantButton('1 kg')); await click(exactButton('다음 →'))
  await click('원료가 얼마나 구체적으로'); await click(exactButton('습식')); await click('후보 제품 보기')
  await waitForUi(() => !document.querySelector('.switch-candidate-list .ingredient-reason-status[role="status"]'), 'candidate source reads finished')
}
const sourceButton = key => document.querySelector(`.source-filter-options button:nth-child(${['all','full','partial','missing','wording','scope'].indexOf(key)+1})`)
const candidateIds = () => all('.switch-candidate-row').map(row => row.dataset.productId)

test('source lenses reuse visible candidate sources, cover all candidates and keep hidden comparison selections', async () => {
  const many = Array.from({length:85}, (_,i) => ({...candidateA,product_id:`product_source_${String(i).padStart(3,'0')}`,canonical_name:`후보 ${String(i).padStart(3,'0')}`}))
  catalogProducts = [current,...many]
  questionSources = many.map((p,i) => ({product_id:p.product_id,raw_text:'Chicken, Fish Oil',completeness_status:i===84?'full':'partial',observation_scope:'product',market_code:i===84?'US':'KR',is_current_resolved_formula:false}))
  await renderApp(); await reachSourceResults()
  const baseKey=app.switchSelectionKey(session()), runs=searchRuns.length, signals=considerations.length
  assert.equal(candidateIds().length,40)
  sourceRequestIds=[]
  await click('원료표 상태로 살펴보기')
  await waitForUi(()=>sourceButton('full')?.disabled===false,'all source batches complete')
  assert.deepEqual(sourceRequestIds,[many.slice(40).map(product=>product.product_id)])
  assert.match(sourceButton('all').textContent,/85개/)
  assert.match(sourceButton('partial').textContent,/84개/)
  assert.match(sourceButton('full').textContent,/1개/)
  assert.match(sourceButton('scope').textContent,/1개/)
  await click(document.querySelector(`[data-switch-compare-product-id="${many[0].product_id}"]`))
  await click(sourceButton('full'))
  assert.deepEqual(candidateIds(),[many[84].product_id],'candidate beyond first 40 remains discoverable')
  assert.match(document.querySelector('.candidate-explanation').textContent,/한국 판매 제품 적용 여부 미확인/)
  assert.deepEqual(session().compareIds,[many[0].product_id],'source lens never removes basket members')
  const reads=sourceRequestIds.length
  const search = document.querySelector('[aria-label="후보 제품 검색"]')
  await inputValue(search,'후보 000')
  assert.equal(candidateIds().length,0)
  assert.match(sourceButton('full').textContent,/1개/,'counts describe full source universe, not name search')
  assert.equal(sourceRequestIds.length,reads)
  assert.match(document.querySelector('.switch-state-message').textContent,/검색 결과 중 선택한 원료표 기준에 해당하는 후보가 없습니다/)
  const recover = exactButton('원료표 기준 모두 보기')
  recover.focus()
  await click(recover)
  assert.equal(document.activeElement,search)
  assert.equal(search.value,'후보 000')
  assert.deepEqual(candidateIds(),[many[0].product_id])
  assert.deepEqual(session().compareIds,[many[0].product_id])
  assert.equal(sourceRequestIds.length,reads)
  await click(sourceButton('full')); await click('검색 지우기')
  await click(document.querySelector('.switch-compare-dock > button'))
  assert.match(document.querySelector('.compare-stage > .source-view-context').textContent,/전체 목록이 있는 자료.*품질이나 적합성을 뜻하지 않습니다/)
  await click('후보로 남기기')
  assert.equal(journey().retained[0].candidate.productId,many[0].product_id)
  assert.equal(journey().retained[0].context.candidateRefined,true)
  assert.ok(journey().retained[0].context.labels.includes('원료표 보기 · 전체 목록이 있는 자료'))
  await click('후보 화면으로')
  await waitForUi(()=>document.querySelector('.switch-results-stage'),'return from source comparison')
  await remountApp()
  await waitForUi(()=>sourceButton('full')?.disabled===false,'restored source read complete')
  assert.equal(session().candidateSource,'full')
  assert.deepEqual(candidateIds(),[many[84].product_id])
  assert.equal(app.switchSelectionKey(session()),baseKey)
  await click('조건 수정'); await click('후보 제품 보기')
  assert.equal(session().candidateSource,'full','unchanged conditions preserve explicit source view')
  await click('조건 수정'); await click('다른 브랜드로 보기'); await click('후보 제품 보기')
  assert.equal(session().candidateSource,'off','changed criteria reset source lens')
  assert.equal(journey().retained[0].context.candidateRefined,true,'old snapshot stays local after reset')
  assert.equal(decisions.length,0,'unsupported refinement is never backfilled into intake')
  assert.equal(considerations.length,signals,'refined compare/retain do not masquerade as base signals')
  assert.ok(searchRuns.length>=runs)
})

test('a later failed source batch leaves all candidates visible without partial counts and retries independently', async () => {
  const many=Array.from({length:81},(_,i)=>({...candidateA,product_id:`product_batch_${String(i).padStart(3,'0')}`,canonical_name:`묶음 ${String(i).padStart(3,'0')}`}))
  catalogProducts=[current,...many]
  questionSources=many.map(p=>({product_id:p.product_id,raw_text:'Fish Oil',completeness_status:'full',observation_scope:'product',market_code:'KR',is_current_resolved_formula:false}))
  await renderApp(); await reachSourceResults(); await click('원료표 상태로 살펴보기')
  assert.equal(document.activeElement, document.querySelector('.ingredient-source-filter h2'), 'opening moves focus to the new panel')
  await waitForUi(()=>sourceButton('missing')?.disabled===false,'source status ready')
  await click(sourceButton('missing')); assert.equal(candidateIds().length,0)
  sourceBatchFailureId=many[80].product_id
  await remountApp()
  await waitForUi(()=>document.querySelector('.ingredient-source-filter [role="alert"]'),'later source batch fails')
  assert.equal(candidateIds().length,40,'no source lens applied after failure')
  assert.match(document.querySelector(`[data-product-id="${many[0].product_id}"] .candidate-explanation`).textContent,/Fish Oil.*어종 미표기/,'verified wording remains visible from a successful batch')
  assert.equal(sourceButton('missing').disabled,true)
  assert.equal(sourceButton('all').querySelector('strong'),null,'no counts from a successful partial batch')
  assert.match(document.querySelector('.ingredient-source-filter').textContent,/원료표 조건은 적용하지 않고/)
  await click(document.querySelector(`[data-switch-compare-product-id="${many[0].product_id}"]`))
  await click(document.querySelector('.switch-compare-dock > button')); await click('후보로 남기기')
  const saved=structuredClone(journey().retained[0].context)
  assert.equal(saved.candidateRefined,true)
  assert.ok(saved.labels.some(label=>/원료표 보기.*미적용/.test(label)),'a failed lens is never recorded as applied')
  await click('후보 화면으로')
  await waitForUi(()=>document.querySelector('.ingredient-source-filter [role="alert"]'),'return to failed source view')
  const facts=resourceRequests.filter(p=>p.endsWith('/catalog_ingredient_term_facts')).length
  sourceBatchFailureId=null
  const readsBeforeRetry=sourceRequestIds.length
  await click('원료표 상태 다시 불러오기')
  assert.equal(document.activeElement, document.querySelector('.ingredient-source-filter h2'), 'retry preserves a connected target')
  await waitForUi(()=>sourceButton('missing')?.disabled===false,'source-only retry completes')
  assert.equal(candidateIds().length,0)
  assert.deepEqual(sourceRequestIds.slice(readsBeforeRetry),[[many[80].product_id]],'retry reads only the unresolved candidate')
  assert.equal(resourceRequests.filter(p=>p.endsWith('/catalog_ingredient_term_facts')).length,facts)
  await click('원료표 기준 모두 보기'); assert.equal(candidateIds().length,40)
  await click('원료표 보기 닫기')
  assert.equal(document.activeElement, exactButton('원료표 상태로 살펴보기'), 'closing returns focus to the entry')
  assert.deepEqual(journey().retained[0].context,saved,'retry and closing do not rewrite the historical failure context')
  assert.equal(decisions.length,0)
})

test('source session defaults are compatible and unsupported hidden focus cannot filter restored candidates', async () => {
  const state={...app.createInitialSwitchSession(),currentProductId:current.product_id,step:'results',candidateSource:'full'}
  state.appliedCriteriaKey=app.switchSelectionKey(state)
  assert.equal(app.parseSwitchSessionState({...state,candidateSource:undefined}).candidateSource,'off')
  assert.equal(app.parseSwitchSessionState({...state,candidateSource:'highest_quality'}).candidateSource,'off')
  assert.equal(app.parseSwitchSessionState({...state,currentProductId:null}).candidateSource,'off')
  app.writeSwitchSession(state,sessionStorage)
  await renderApp()
  assert.equal(candidateIds().length,3,'no saved source focus means no invisible lens')
  assert.equal(document.querySelector('.ingredient-source-filter'),null)
  assert.equal(session().candidateSource,'off','orphan source state is cleared')
})

test('changing the reading focus and reselecting the current product clear explicit source lenses', async () => {
  await renderApp(); await reachSourceResults(); await click('원료표 상태로 살펴보기')
  await waitForUi(()=>sourceButton('missing')?.disabled===false,'source view loaded')
  await click(sourceButton('missing'))
  await click('조건 수정'); await click('살펴볼 정보 바꾸기'); await click('지금 사료와 표기 열량이')
  assert.equal(session().candidateSource,'off')
  await click('살펴볼 정보 바꾸기'); await click('원료가 얼마나 구체적으로'); await click('후보 제품 보기')
  await click('원료표 상태로 살펴보기')
  await click('조건 수정'); await click('현재 사료 다시 선택')
  assert.equal(session().candidateSource,'off')
  assert.equal(session().currentProductId,null)
})

test('disclosure-focused dry-food lookup shows a complete named salmon-oil entry without opening quick view', async () => {
  const aatu = { ...current, brand: 'AATU', canonical_name: 'AATU 연어' }
  const lechat = { ...candidateA, brand: '르쳇', canonical_name: '르쳇 엑설런스 어덜트 연어', feed_type: '건식' }
  catalogProducts = [aatu, lechat]
  questionSources = [
    { product_id: aatu.product_id, variant_id: 'variant_current_1', raw_text: '연어, 정어리', completeness_status: 'full', observation_scope: 'variant', market_code: 'KR', is_current_resolved_formula: false },
    { product_id: lechat.product_id, variant_id: 'variant_candidate_a', raw_text: '연어, 천연 항산화제로 보존된 연어 오일(혼합 토코페롤)', completeness_status: 'full', observation_scope: 'variant', market_code: 'KR', is_current_resolved_formula: false },
  ]
  await renderApp()
  await chooseCurrent(aatu.canonical_name)
  await click(variantButton('1 kg')); await click(exactButton('다음 →'))
  await click('원료가 얼마나 구체적으로')
  await click('건식 유지'); await click('후보부터 보기')
  await inputValue(document.querySelector('.switch-candidate-search input'), lechat.canonical_name)
  const selector = '[data-product-id="' + lechat.product_id + '"] .candidate-explanation'
  await waitForUi(() => document.querySelector(selector)?.textContent.includes('연어 오일'), 'full named-oil evidence on candidate')
  assert.equal(document.querySelector(selector).textContent, '천연 항산화제로 보존된 연어 오일(혼합 토코페롤) · 확인한 포장 기준')
  assert.equal(document.querySelectorAll('.switch-candidate-row').length, 1)
  assert.equal(session().keep.feedType, '건식')
  assert.equal(document.querySelector('.switch-candidate-inspector'), null, 'evidence is visible before quick view')
})

test('named-oil card wording keeps generic fish uncertainty, evidence scope and missing-data semantics', () => {
  const id = candidateA.product_id
  const source = { product_id: id, variant_id: null, raw_text: '현미, 천연 항산화제로 보존된 연어 오일(혼합 토코페롤)', completeness_status: 'full', observation_scope: 'product', market_code: 'KR', is_current_resolved_formula: false }
  assert.equal(app.candidateIngredientSummary(source, id), '천연 항산화제로 보존된 연어 오일(혼합 토코페롤)')
  assert.equal(app.candidateIngredientSummary({ ...source, raw_text: '어유, 천연 항산화제로 보존된 연어 오일(혼합 토코페롤)' }, id), '어유 · 어종 미표기')
  assert.equal(app.candidateIngredientSummary({ ...source, raw_text: '어유' }, id), '어유 · 어종 미표기')
  assert.equal(app.candidateIngredientSummary({ ...source, raw_text: '연어 오일 또는 어유' }, id), '연어 오일 또는 어유 · 사용 어종 추가 확인 필요', 'alternatives must not repeat the same entry')
  assert.equal(app.candidateIngredientSummary({ ...source, raw_text: '연어 오일(혼합 토코페롤) 또는 어유, 연어 오일' }, id), '연어 오일(혼합 토코페롤) 또는 어유 · 사용 어종 추가 확인 필요', 'an ambiguous first entry still outranks another named oil')
  const longNamedOil = '천연 항산화제로 보존된 연어 오일(' + '원문한정'.repeat(27) + ')'
  assert.ok(longNamedOil.length > 90)
  assert.equal(app.candidateIngredientSummary({ ...source, raw_text: '현미, ' + longNamedOil }, id), '', 'long new entries are omitted rather than truncated inside parentheses')
  const longExisting = 'Fish Oil ' + 'unidentified '.repeat(12)
  assert.ok(longExisting.length > 90)
  assert.equal(app.candidateIngredientSummary({ ...source, raw_text: longExisting }, id), longExisting.slice(0, 89) + '… · 어종 미표기', 'existing cards retain their original 90-character limit')

  assert.equal(app.candidateIngredientSummary({ ...source, completeness_status: 'partial' }, id), '일부 원료표 확인')
  assert.equal(app.candidateIngredientSummary({ ...source, market_code: 'US' }, id), '한국 판매 제품 적용 여부 미확인')
  assert.equal(app.candidateIngredientSummary({ ...source, observation_scope: 'variant' }, id), '천연 항산화제로 보존된 연어 오일(혼합 토코페롤) · 확인한 포장 기준')
  assert.equal(app.candidateIngredientSummary({ ...source, raw_text: '현미, 귀리' }, id), '')
  assert.equal(app.candidateIngredientSummary(undefined, id), '원료표 미확인')
  assert.equal(app.candidateIngredientSummary(source, 'other-product'), '원료표 미확인')
})

test('reason-led disclosure keeps observation separate, opens relevant comparison and snapshots reasons without navigation or intake text', async () => {
  questionSources = [current, candidateA, candidateB].map((product, index) => ({ product_id: product.product_id, variant_id: null, raw_text: index === 1 ? '닭고기, 어유' : 'chicken, fish oil (herring)', completeness_status: 'full', observation_scope: 'product', market_code: 'KR', ingredient_names: ['닭고기'], ingredient_count: 1, is_current_resolved_formula: false }))
  await renderApp(); await chooseCurrent(); await click(variantButton('1 kg')); await click(exactButton('다음 →'))
  await click('원료가 얼마나 구체적으로')
  assert.equal(document.querySelector('.switch-other-conditions').open, false)
  await textareaValue(document.querySelector('.decision-purpose-writing label:nth-of-type(1) textarea'), 'PRIVATE_REASON 원료를 구체적으로 알고 싶어요')
  await textareaValue(document.querySelector('.decision-purpose-writing label:nth-of-type(2) textarea'), 'PRIVATE_POSITIVE 잘 먹었어요')
  assert.deepEqual(session().change, app.emptySwitchCriteria())
  assert.deepEqual(session().keep, app.emptySwitchCriteria())
  await click(exactButton('후보부터 보기 →'))
  await waitForUi(() => document.querySelector(`[data-product-id="${candidateA.product_id}"] .candidate-explanation`)?.textContent.includes('어유'), 'source wording appears on focused candidates')
  assert.equal(document.querySelector(`[data-product-id="${candidateA.product_id}"] .candidate-explanation`).textContent, '어유 · 어종 미표기')
  assert.match(document.querySelector('.switch-session-bar').textContent, /PRIVATE_REASON/)
  await click(document.querySelector(`[data-switch-compare-product-id="${candidateA.product_id}"]`))
  await click(document.querySelector('.switch-compare-dock > button'))
  assert.equal(session().compareTab, 'ingredients')
  assert.match(document.querySelector('.compare-stage > .decision-purpose-summary').textContent, /PRIVATE_REASON/)
  assert.equal(document.querySelector('.comparison-highlights'), null, 'ingredient comparison has one primary summary')
  assert.equal(document.querySelector('.journey-records-shortcut'), null)
  await click('후보로 남기기')
  const shortcut = document.querySelector('.compare-header .journey-records-shortcut')
  assert.equal(shortcut.textContent, '남긴 후보 1개')
  const panel = document.getElementById('journey-records')
  let scrolled = false
  panel.scrollIntoView = ({ block }) => { scrolled = block === 'start' }
  panel.open = false
  const beforeJump = window.location.href
  await click(shortcut)
  assert.equal(panel.open, true)
  assert.equal(document.activeElement, panel)
  assert.equal(scrolled, true)
  assert.equal(window.location.href, beforeJump)
  assert.match(journey().retained[0].context.purpose.reason, /PRIVATE_REASON/)
  assert.match(app.journeyCopyText(journey()), /PRIVATE_POSITIVE/)
  const oldReason = journey().retained[0].context.purpose.reason
  await click('후보 화면으로'); await waitForUi(() => document.querySelector('.switch-results-stage'), 'return from focused comparison')
  await remountApp()
  assert.equal(journey().purpose.focus, 'disclosure')
  assert.equal(journey().retained[0].context.purpose.reason, oldReason)
  assert.equal(document.querySelector('.switch-results-title .journey-records-shortcut').textContent, '남긴 후보 1개')
  await click('조건 수정')
  await textareaValue(document.querySelector('.decision-purpose-writing label:nth-of-type(1) textarea'), 'PRIVATE_CHANGED 다음 확인 이유')
  assert.equal(journey().retained[0].context.purpose.reason, oldReason, 'saved reasoning is historical')
  assert.doesNotMatch(window.location.href + JSON.stringify(window.history.state), /PRIVATE_/)
  assert.doesNotMatch(JSON.stringify([...searchRuns, ...considerations, ...decisions]), /PRIVATE_/)
})

test('candidate explanations connect explicit keep and wording differences, persist historical gaps and stay out of navigation/intake', async () => {
  catalogProducts=[current,{...candidateA,feed_type:'건식'},{...candidateB,feed_type:'건식'}]
  questionSources=[
    {product_id:current.product_id,variant_id:'variant_current_2',raw_text:'Chicken, Fish Oil',completeness_status:'full',observation_scope:'variant',market_code:'KR',is_current_resolved_formula:false},
    {product_id:candidateA.product_id,variant_id:null,raw_text:'Chicken, fish oil (herring)',completeness_status:'full',observation_scope:'formula',market_code:'US',is_current_resolved_formula:false},
  ]
  await renderApp(); await chooseCurrent(); await click(variantButton('1 kg')); await click(exactButton('다음 →'))
  await click('원료가 얼마나 구체적으로')
  await textareaValue(document.querySelector('.decision-purpose-writing label:nth-of-type(1) textarea'),'PRIVATE_REASON 어종을 알고 싶어요')
  await click('건식 유지'); await click('후보부터 보기')
  await waitForUi(()=>document.querySelector(`[data-product-id="${candidateA.product_id}"] .candidate-explanation`)?.textContent.includes('청어유 표기'),'candidate wording ready')
  const card=document.querySelector(`[data-product-id="${candidateA.product_id}"] .candidate-explanation`)
  assert.match(document.querySelector('.switch-session-bar').textContent,/유지할 점 · 건식/)
  assert.equal(card.textContent,'청어유 표기 · 한국 판매 제품 적용 여부 미확인')
  const missingCard = document.querySelector(`[data-product-id="${candidateB.product_id}"] .candidate-explanation`)
  assert.equal(missingCard.textContent,'원료표 미확인')
  await selectCandidate()
  const inspector = document.querySelector('.switch-candidate-inspector .candidate-explanation')
  assert.match(inspector.querySelector('.is-kept').textContent,/건식.*유지 조건/)
  assert.match(inspector.querySelector('.is-differences').textContent,/현재:.*Fish Oil.*후보:.*herring/)
  assert.match(inspector.querySelector('.is-unknowns').textContent,/사용 규격의 일치 여부 미확인.*한국 판매 제품 적용 여부 미확인/)
  await click('상세 보기'); await waitForUi(()=>document.querySelector('.journey-retain .candidate-explanation'),'explanation reaches detail')
  await click('후보로 남기기')
  const snapshot=structuredClone(journey().retained[0].explanation)
  assert.equal(app.validCandidateExplanation(snapshot),true)
  assert.match(app.journeyCopyText(journey()),/남길 때 확인한 내용.*\n유지되는 점:.*건식/)
  await click('돌아가기'); await waitForUi(()=>document.querySelector('.switch-results-stage'),'return from explained detail')
  questionSources=questionSources.map(row=>({...row,raw_text: row.product_id === candidateA.product_id ? 'Chicken oil, salmon oil' : 'Chicken, salmon oil',observation_scope:'product',market_code:'KR'}))
  await remountApp()
  assert.deepEqual(journey().retained[0].explanation,snapshot,'source updates do not rewrite why the candidate was retained')
  await waitForUi(()=>!document.querySelector('.switch-candidate-list .ingredient-reason-status[role="status"]'),'updated source comparison ready')
  assert.equal(document.querySelector(`[data-product-id="${candidateA.product_id}"] .candidate-explanation`)?.textContent,'Chicken oil','full in-scope named oil is visible on the focused card')
  await click('남긴 후보에서 제거'); await selectCandidate(); await click('상세 보기')
  await waitForUi(()=>document.querySelector('.journey-retain .candidate-explanation')?.textContent.includes('Chicken oil'),'updated label example ready in detail')
  await click('후보로 남기기')
  await click('돌아가기')
  await waitForUi(()=>document.querySelector('.switch-results-stage'),'return to saved candidate list')
  await remountApp()
  const updated=app.readJourneyRecords().retained[0].explanation
  assert.notDeepEqual(updated,snapshot,'explicit re-retention captures what is seen now')
  assert.doesNotMatch(JSON.stringify(updated),/herring|Fish Oil/)
  assert.equal(updated.ingredientLabelExample,'‘Chicken oil’ · ‘salmon oil’')
  await waitForUi(()=>document.querySelector('.saved-candidate-evidence')?.textContent.includes('Chicken oil'),'saved label example visible after reopening')
  assert.match(app.journeyCopyText(journey()),/원료표 표기 예시: ‘Chicken oil’ · ‘salmon oil’/)
  const stored=journey(); stored.retained[0].explanation={...snapshot,unknowns:['x'.repeat(601)]}; app.writeJourneyRecords(stored)
  assert.equal(app.readJourneyRecords().retained[0].explanation,undefined,'corrupt optional explanation is discarded without losing the candidate')
  assert.doesNotMatch(window.location.href+JSON.stringify(window.history.state),/PRIVATE_|Fish Oil|herring/)
  assert.doesNotMatch(JSON.stringify([...searchRuns,...considerations,...decisions]),/PRIVATE_|explanation|herring/)
})

test('current source failure has its own retry and cannot invalidate candidate source counts', async () => {
  sourceBatchFailureId=current.product_id
  questionSources=[candidateA,candidateB].map(p=>({product_id:p.product_id,raw_text:'Chicken, Fish Oil',completeness_status:'full',observation_scope:'product',market_code:'KR',is_current_resolved_formula:false}))
  await renderApp(); await reachSourceResults()
  const row=()=>document.querySelector(`[data-product-id="${candidateA.product_id}"] .candidate-explanation`)
  assert.match(document.querySelector('.switch-candidate-list [role="alert"]').textContent,/불러오지 못해.*미확인/)
  assert.match(row().textContent,/Fish Oil · 어종 미표기/)
  assert.doesNotMatch(row().textContent,/현재: 원료표 미확인/)
  await click('원료표 상태로 살펴보기'); await waitForUi(()=>sourceButton('full')?.disabled===false,'candidate source view independent from baseline failure')
  assert.match(sourceButton('full').textContent,/2개/)
  const key=app.switchSelectionKey(session())
  sourceBatchFailureId=null; questionSources.push({product_id:current.product_id,raw_text:'Chicken, fish oil (herring)',completeness_status:'full',observation_scope:'product',market_code:'KR',is_current_resolved_formula:false})
  const retry = exactButton('현재 사료 원료표 다시 불러오기')
  retry.focus()
  await click(retry)
  assert.equal(document.activeElement, document.querySelector('.switch-candidate-heading [role=heading]'))
  await waitForUi(()=>!button('현재 사료 원료표 다시 불러오기'),'baseline-only retry restores comparison')
  assert.match(row().textContent,/Fish Oil · 어종 미표기/)
  assert.equal(app.switchSelectionKey(session()),key)
  assert.match(sourceButton('full').textContent,/2개/)
})

test('energy focus requests visible energy without selecting lower energy or a weight-management claim', async () => {
  energyRows = [energyRow(current.product_id, 370), energyRow(candidateA.product_id, 350)]
  await renderApp(); await chooseCurrent(); await click(variantButton('1 kg')); await click(exactButton('다음 →'))
  await click('지금 사료와 표기 열량이')
  await click(exactButton('후보부터 보기 →'))
  await waitForUi(() => document.querySelector('.switch-energy-baseline')?.textContent.includes('370'), 'explicit energy focus opens comparison')
  assert.equal(session().candidateEnergy, 'all')
  assert.deepEqual(session().change.features, [])
  assert.equal(document.querySelector('.switch-energy-lower input').checked, false)
  await click(document.querySelector('.switch-energy-lower input'))
  assert.equal(session().candidateEnergy, 'lower')
  await click('조건 수정'); await click(exactButton('습식')); await click('후보 제품 보기')
  assert.equal(session().candidateEnergy, 'all', 'changed criteria clear the earlier lower-only refinement')
  const energyReads = () => resourceRequests.filter(path => path.endsWith('/compare_product_nutrition')).length
  const beforeClose = energyReads()
  await click(exactButton('열량 보기 닫기'))
  const closedExplanation = document.querySelector('.switch-candidate-row .candidate-explanation')
  assert.match(closedExplanation.textContent, /열량 보기가 닫혀 있어 차이를 표시하지 않습니다/)
  assert.doesNotMatch(closedExplanation.textContent, /표기 열량을 확인 중|열량 자료 조회 실패|kcal/)
  assert.equal(energyReads(), beforeClose)
  await click(exactButton('후보 열량 살펴보기'))
  assert.doesNotMatch(document.querySelector('.switch-candidate-row .candidate-explanation').textContent, /열량 보기가 닫혀/)
  assert.equal(energyReads(), beforeClose, 'a successful energy read is reused when reopened')
  await selectCandidate(candidateA.canonical_name)
  const action = exactButton('현재 사료와 영양 비교 →')
  assert.ok(action)
  await click(action)
  assert.equal(session().compareTab, 'nutrition')
})

test('invalid optional purpose is discarded without losing an existing retained candidate', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  const data = journey()
  data.purpose = { focus: 'inferred_health', reason: 'bad', positives: '' }
  data.retained[0].context.purpose = { focus: 'disclosure', reason: 'x'.repeat(201), positives: '' }
  app.writeJourneyRecords(data)
  const restored = app.readJourneyRecords()
  assert.equal(restored.purpose, undefined)
  assert.equal(restored.retained.length, 1)
  assert.equal(restored.retained[0].context.purpose, undefined)
})
test('optional memo preserves applied criteria and never enters navigation or exact intake payloads; cancel keeps saved text', async () => {
  await renderApp(); await reachResultsWithConditions()
  const key = app.switchSelectionKey(session())
  await click(exactButton('내 메모'))
  await textareaValue(document.querySelector('dialog textarea'), 'PRIVATE_MEMO 잘 안 먹어서 알아보는 중')
  await click('메모 남기기')
  assert.equal(journey().memo, 'PRIVATE_MEMO 잘 안 먹어서 알아보는 중')
  assert.equal(app.switchSelectionKey(session()), key)
  assert.doesNotMatch(window.location.href + JSON.stringify(window.history.state) + JSON.stringify(searchRuns) + JSON.stringify(considerations), /PRIVATE_MEMO/)
  await click(exactButton('내 메모'))
  await textareaValue(document.querySelector('dialog textarea'), '저장하지 않은 변경')
  await act(async () => document.querySelector('dialog').dispatchEvent(new window.Event('cancel', { cancelable: true })))
  assert.equal(journey().memo, 'PRIVATE_MEMO 잘 안 먹어서 알아보는 중')
  await remountApp()
  assert.equal(journey().memo, 'PRIVATE_MEMO 잘 안 먹어서 알아보는 중')
  assert.equal(app.switchSelectionKey(session()), key)
})
test('after retaining a candidate the same control opens its exact existing record without a second write', async () => {
  await renderApp(); await reachResultsWithConditions(); await selectCandidate(); await click('상세 보기')
  await waitForUi(() => document.querySelector('.journey-retain button'), 'detail retention action')
  const action = document.querySelector('.journey-retain button')
  action.focus()
  await click(action)
  assert.equal(document.querySelector('.journey-retain button'), action)
  assert.equal(action.textContent, '후보로 남김 · 기록 보기')
  assert.equal(document.activeElement, action)
  const panel = document.getElementById('journey-records')
  panel.open = false
  panel.scrollIntoView = () => {}
  const target = document.getElementById(action.getAttribute('aria-controls'))
  if (target) target.scrollIntoView = () => {}
  const before = structuredClone(journey().retained)
  await waitForUi(() => decisions.length === 1, 'first retention reaches test intake')
  await click(action)
  assert.equal(panel.open, true)
  assert.match(document.activeElement?.textContent ?? '', new RegExp('^'+candidateA.brand+' · '+candidateA.canonical_name+'$'), 'record shortcut targets the candidate title, not the entire panel')
  assert.equal(document.activeElement?.id, action.getAttribute('aria-controls'))
  assert.equal(journey().retained[0].revision, before[0].revision)
  assert.equal(decisions.length, 1)
  assert.match(panel.textContent, new RegExp(candidateA.canonical_name))
  assert.equal(session().detailProductId, candidateA.product_id)
})

test('explicit retained candidate is independent of basket, current reselection and changed conditions; restart alone clears it', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  const original = structuredClone(journey().retained[0].context)
  assert.equal(journey().retained.filter((row) => row.active).length, 1)
  await click('비교에 추가')
  await click('비교에서 제거')
  assert.equal(journey().retained[0].active, true)
  await click('돌아가기')
  await waitForUi(() => document.querySelector('.switch-results-stage') && !document.querySelector('.detail-stage'), 'return from retained detail')
  await click('조건 수정')
  await click('현재 사료 다시 선택')
  assert.equal(session().currentProductId, null)
  assert.deepEqual(journey().retained[0].context, original)
  await click('처음부터 시작')
  assert.ok(document.querySelector('dialog[aria-label="새로 찾아볼까요?"]'))
  await click(exactButton('새로 찾기'))
  assert.equal(journey().retained.length, 0)
  await remountApp()
  assert.equal(journey().retained.length, 0, 'old navigation cannot resurrect separate cleared records')
})
test('rapid retain then remove serializes server revisions on the original run even before first acknowledgement', async () => {
  let release
  let intercepted = false
  holdDecision = () => { if (intercepted) return Response.json({ status: 'recorded' }); intercepted = true; return new Promise((resolve) => { release = resolve }) }
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  await waitForUi(() => decisions.length === 1, 'first retain reaches intake')
  await click('남긴 후보에서 제거')
  assert.equal(journey().retained[0].active, false)
  assert.equal(decisions.length, 1, 'removal waits for retain ack')
  await act(async () => { release(Response.json({ status: 'recorded' })); await new Promise((resolve) => setTimeout(resolve, 30)) })
  assert.equal(decisions.length, 2)
  assert.deepEqual(decisions.map((row) => [row.kind, row.revision, row.expected_previous_revision]), [['candidate_retained',1,0],['retained_candidate_removed',2,1]])
  assert.equal(decisions[0].search_run_id, decisions[1].search_run_id)
  assert.equal(decisions[0].record_id, decisions[1].record_id)
  await click('후보로 남기기')
  await waitForUi(() => decisions.length === 3, 're-retain after removal')
  assert.equal(decisions[2].revision, 3)
  assert.equal(decisions[2].record_id, decisions[0].record_id)
})
test('keep-current and undecided are explicit and serialize on one result record', async () => {
  await renderApp(); await reachResultsWithConditions()
  assert.equal(journey().outcome, null)
  await click('지금 사료 유지')
  await click('아직 못 고름')
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)) })
  assert.equal(journey().outcome.kind, 'undecided')
  assert.deepEqual(decisions.map((row) => [row.kind,row.revision]), [['keep_current',1],['undecided',2]])
  assert.equal(decisions[0].record_id, decisions[1].record_id)
  assert.equal(decisions[0].product_id, null)
  assert.deepEqual(session().compareIds, [])
})
test('self-reported feeding change needs confirmation and stays separate from shortlist and intake', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  await waitForUi(() => decisions.length === 1, 'only shortlist reaches enabled test intake')
  const baselineId = session().currentProductId
  assert.equal(journey().confirmedSwitch, undefined)
  await click(exactButton('이 사료로 바꿨다고 기록'))
  const modal = () => document.querySelector('dialog[aria-label="실제로 사료를 바꿨나요?"]')
  assert.ok(modal())
  assert.match(modal().textContent, /서버로 보내지 않습니다/)
  assert.match(modal().textContent, /교체 전 사용 규격 · 1 kg/)
  await click(modal().querySelector('button[aria-label="닫기"]'))
  assert.equal(journey().confirmedSwitch, undefined)
  await click(exactButton('이 사료로 바꿨다고 기록')); await click(exactButton('실제 교체 기록하기'))
  const recorded = structuredClone(journey().confirmedSwitch)
  assert.equal(recorded.candidate.productId, candidateA.product_id)
  assert.equal(recorded.context.current.productId, baselineId)
  assert.equal(session().currentProductId, baselineId)
  assert.equal(decisions.length, 1)
  assert.doesNotMatch(JSON.stringify(window.history.state), /confirmedSwitch/)
  await click('돌아가기')
  await waitForUi(() => document.querySelector('.switch-results-stage') && !document.querySelector('.detail-stage'), 'return from retained detail')
  await remountApp()
  assert.deepEqual(journey().confirmedSwitch, recorded)
  assert.match(document.querySelector('.journey-switch-confirmation').textContent, /실제 교체 기록/)
  await click(exactButton('기록 복사'))
  const copy = document.querySelector('textarea[aria-label="복사할 검토 기록"]').value
  assert.match(copy, /실제 교체 기록 \(직접 입력\)/)
  assert.match(copy, /교체 전 사료:.*\n교체 전 사용 규격: 1 kg/)
  const copyDialog = document.querySelector('dialog[aria-label="검토 기록 복사"]')
  const copyAction = copyDialog.querySelector('.primary-action')
  const clipboard = Object.getOwnPropertyDescriptor(window.navigator, 'clipboard')
  let deny = false
  let delayed = false
  let rejectCopy
  let copiedText
  try {
    Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (text) => {
      if (delayed) await new Promise((_, reject) => { rejectCopy = reject })
      if (deny) throw new Error('fixture: blocked clipboard')
      copiedText = text
    } } })
    await click(copyAction)
    assert.equal(copyDialog.querySelector('[role="status"]').textContent, '복사했습니다.')
    assert.equal(copiedText, copy)
    deny = true
    await click(copyAction)
    assert.match(copyDialog.querySelector('[role="status"]').textContent, /자동으로 복사하지 못했습니다/)
    assert.equal(document.activeElement, copyDialog.querySelector('textarea'))
    deny = false; delayed = true
    copyAction.focus()
    await click(copyAction)
    const closeCopy = copyDialog.querySelector('button[aria-label="닫기"]')
    closeCopy.focus()
    await act(async () => rejectCopy(new Error('fixture: delayed rejection')))
    assert.equal(document.activeElement, closeCopy)
    assert.match(copyDialog.querySelector('[role="status"]').textContent, /기록을 직접 선택/)
  } finally {
    if (clipboard) Object.defineProperty(window.navigator, 'clipboard', clipboard)
    else delete window.navigator.clipboard
  }
  await click(copyDialog.querySelector('button[aria-label="닫기"]'))
  await click(exactButton('남긴 후보에서 제거'))
  await waitForUi(() => decisions.length === 2, 'only explicit shortlist removal reaches test intake')
  assert.deepEqual(journey().confirmedSwitch, recorded)
  const recordsPanel = document.getElementById('journey-records')
  recordsPanel.scrollIntoView = () => {}
  recordsPanel.open = false
  await click(exactButton('교체 기록 보기'))
  assert.equal(recordsPanel.open, true)
  assert.equal(document.activeElement, recordsPanel)
  assert.match(recordsPanel.querySelector('.journey-switch-confirmation').textContent, /교체 전 사용 규격 · 1 kg/)
  await click(exactButton('교체 기록 지우기'))
  assert.match(document.querySelector('dialog').textContent, /교체 전 사용 규격 · 1 kg/)
  await click(exactButton('실제 교체 기록 지우기'))
  assert.equal(journey().confirmedSwitch, undefined)
  assert.equal(decisions.length, 2)
})

test('blocked tab writes keep a SWITCH memo draft open and the previous memo intact until retry', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  await click('돌아가기')
  await waitForUi(() => exactButton('내 메모'), 'return to SWITCH results')
  const cases = [
    { openLabel:'후보 메모 쓰기', editLabel:'후보 메모 수정', value: () => journey().retained[0].note },
    { openLabel:'내 메모', editLabel:'내 메모', value: () => journey().memo },
  ]
  const storage = Object.getPrototypeOf(sessionStorage)
  const original = storage.setItem
  let writesBlocked = false
  storage.setItem = function (name, value) {
    if (writesBlocked && name === 'catfood.switch-review.v1') throw new window.DOMException('quota', 'QuotaExceededError')
    return original.call(this, name, value)
  }
  try {
    for (const item of cases) {
      await click(exactButton(item.openLabel))
      await textareaValue(document.querySelector('dialog textarea'), '이전에 저장한 메모')
      await click('메모 남기기')
      assert.equal(item.value(), '이전에 저장한 메모')
      await click(exactButton(item.editLabel))
      await textareaValue(document.querySelector('dialog textarea'), '다시 시도할 새 메모')
      writesBlocked = true
      await click('메모 남기기')
      assert.equal(document.querySelector('dialog textarea')?.value, '다시 시도할 새 메모', 'blocked write must not dismiss the draft')
      assert.match(document.querySelector('dialog [role="alert"]').textContent, /메모를 저장하지 못했습니다/)
      assert.equal(item.value(), '이전에 저장한 메모')
      writesBlocked = false
      await click('메모 남기기')
      assert.equal(document.querySelector('dialog'), null)
      assert.equal(item.value(), '다시 시도할 새 메모')
    }
  } finally { storage.setItem = original }
  await remountApp()
  for (const item of cases) assert.equal(item.value(), '다시 시도할 새 메모')
})

test('keeping a candidate distinguishes tab storage from a temporary screen-only choice', async () => {
  await renderApp(); await reachResultsWithConditions()
  const key = 'catfood.switch-review.v1'
  const proto = Object.getPrototypeOf(sessionStorage)
  const original = proto.setItem
  const saved = () => JSON.parse(sessionStorage.getItem(key) ?? '{}').retained?.some(row => row.active) ?? false
  try {
    proto.setItem = function (name, value) {
      if (name === key) throw new window.DOMException('quota', 'QuotaExceededError')
      return original.call(this, name, value)
    }
    await retainAFromDetail()
    const panel = document.getElementById('journey-records')
    const notice = () => panel.previousElementSibling.textContent
    assert.ok(notice().includes(candidateA.canonical_name))
    assert.match(notice(), /현재 화면에만.*새로고침.*사라질/)
    assert.equal(saved(), false)
    assert.ok(panel.querySelector('li'))
    await click(exactButton('남긴 후보에서 제거'))
    assert.match(notice(), /현재 화면에만 있었던 후보를 제거했습니다/)
    assert.equal(panel.querySelector('li'), null)
    proto.setItem = original
    await click(exactButton('후보로 남기기'))
    assert.match(notice(), /이 탭에 남겼습니다/)
    assert.equal(saved(), true)
  } finally {
    proto.setItem = original
  }
})

test('a blocked removal keeps the saved candidate and the same action retryable', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  const panel = document.getElementById('journey-records')
  const notice = () => panel.previousElementSibling.textContent
  const key = 'catfood.switch-review.v1'
  const storedActive = () => JSON.parse(sessionStorage.getItem(key)).retained.some(row => row.active)
  await waitForUi(() => decisions.length === 1, 'retained candidate reaches fixture intake')
  const storage = Object.getPrototypeOf(sessionStorage)
  const original = storage.setItem
  assert.equal(storedActive(), true)
  try {
    storage.setItem = function (name, value) {
      if (name === key) throw new window.DOMException('quota', 'QuotaExceededError')
      return original.call(this, name, value)
    }
    const removal = exactButton('남긴 후보에서 제거')
    removal.focus()
    await click(removal)
    assert.match(notice(), /제거하지 못했습니다.*다시 시도/)
    assert.equal(document.activeElement, removal)
    assert.equal(exactButton('남긴 후보에서 제거'), removal)
    assert.equal(decisions.length, 1)
    assert.ok(notice().includes(candidateA.canonical_name))
    assert.ok(panel.querySelector('li'))
    assert.equal(storedActive(), true)
  } finally {
    storage.setItem = original
  }
  await click(exactButton('남긴 후보에서 제거'))
  assert.match(notice(), /남긴 후보에서 제거했습니다/)
  assert.ok(notice().includes(candidateA.canonical_name))
  assert.doesNotMatch(notice(), /새로고침/)
  assert.equal(storedActive(), false)
  await waitForUi(() => decisions.length === 2, 'only the successful removal reaches fixture intake')
})

test('failed tab writes keep a confirmed feeding change after returning to results and offer a usable copy', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  await waitForUi(() => decisions.length === 1, 'shortlist reaches enabled test intake')
  const proto = Object.getPrototypeOf(sessionStorage)
  const original = proto.setItem
  proto.setItem = function (key, value) {
    if (key === 'catfood.switch-review.v1') throw new window.DOMException('quota', 'QuotaExceededError')
    return original.call(this, key, value)
  }
  try {
    await click(exactButton('이 사료로 바꿨다고 기록'))
    await click(exactButton('실제 교체 기록하기'))
    assert.match(document.body.textContent, /현재 화면에만 남았습니다/)
    await click('돌아가기')
    await waitForUi(() => document.querySelector('.switch-results-stage') && !document.querySelector('.detail-stage'), 'return after blocked storage')
    await remountApp()
    assert.match(document.querySelector('.journey-switch-confirmation').textContent, new RegExp(candidateA.canonical_name))
    await click(exactButton('기록 복사'))
    assert.match(document.querySelector('dialog').textContent, /브라우저에 저장되지 않았습니다/)
    assert.match(document.querySelector('dialog textarea').value, /실제 교체 기록/)
    await click(document.querySelector('dialog button[aria-label="닫기"]'))
    await click(exactButton('교체 기록 지우기'))
    await click(exactButton('실제 교체 기록 지우기'))
    assert.match(document.body.textContent, /현재 화면에만 있었던 실제 교체 기록을 지웠습니다/)
    assert.equal(app.readJourneyRecords().confirmedSwitch, undefined)
    assert.equal(decisions.length, 1)
  } finally {
    proto.setItem = original
    app.clearJourneyRecords()
  }
})

test('five retained records expose a removal path instead of silently dropping one', async () => {
  await renderApp(); await reachResultsWithConditions()
  const context = { selectionKey: 'old', current: { productId: current.product_id, brand: current.brand, name: current.canonical_name }, variantId: null, variantLabel: '사용 규격 모름', criteria: [], labels: [] }
  app.writeJourneyRecords({ memo: '', outcome: null, retained: Array.from({ length: 5 }, (_, i) => ({ id: `saved-${i}`, revision: 1, active: true, candidate: { productId: `saved-product-${i}`, brand: '기존 후보', name: `후보 ${i}` }, context, note: '', createdAt: '2026-10-23', searchRunId: null })) })
  await remountApp(); await selectCandidate(); await click('상세 보기')
  const panel = document.getElementById('journey-records')
  const scrolls = []
  panel.scrollIntoView = ({ block }) => scrolls.push(block)
  panel.open = false
  await click('후보로 남기기')
  assert.equal(journey().retained.filter((row) => row.active).length, 5)
  assert.match(document.body.textContent, /남긴 후보는 최대 5개/)
  assert.equal(panel.open, true)
  assert.equal(document.activeElement, panel)
  panel.open = false
  await click('남긴 후보 정리')
  assert.equal(panel.open, true)
  assert.equal(document.activeElement, panel)
  assert.deepEqual(scrolls, ['start', 'start'])
})

test('a blocked outcome write preserves the recorded choice and keeps the same action retryable', async () => {
  await renderApp(); await reachResultsWithConditions()
  await click(exactButton('지금 사료 유지'))
  await waitForUi(() => decisions.length === 1, 'first outcome reached test intake')
  const key='catfood.switch-review.v1', proto=Object.getPrototypeOf(sessionStorage), write=proto.setItem
  const stored=()=>JSON.parse(sessionStorage.getItem(key)).outcome
  const original=structuredClone(stored())
  const undecided=exactButton('아직 못 고름')
  const panel=document.getElementById('journey-records')
  const notice=()=>panel.previousElementSibling?.textContent
  try {
    proto.setItem=function(name,value) {
      if(name===key) throw new window.DOMException('blocked','QuotaExceededError')
      return write.call(this,name,value)
    }
    undecided.focus()
    await click(undecided)
    assert.match(notice(),/이번 정리를 저장하지 못했습니다.*다시 시도/)
    assert.equal(document.activeElement,undecided)
    assert.equal(exactButton('지금 사료 유지').getAttribute('aria-pressed'),'true')
    assert.equal(undecided.getAttribute('aria-pressed'),'false')
    assert.deepEqual(stored(),original)
    assert.equal(journey().outcome.kind,'keep_current')
    assert.equal(decisions.length,1,'no decision event for a rejected local change')
  } finally { proto.setItem=write }
  await click(undecided)
  await waitForUi(() => decisions.length === 2, 'successful retry reached test intake')
  assert.match(notice(),/이번 정리를 이 탭에 기록했습니다/)
  assert.equal(undecided.getAttribute('aria-pressed'),'true')
  assert.equal(stored().kind,'undecided')
  assert.equal(stored().revision,original.revision+1)
  await click(undecided)
  assert.equal(decisions.length,2)
  await remountApp()
  assert.equal(exactButton('아직 못 고름').getAttribute('aria-pressed'),'true')
})

test('the decision panel separates updated reading purpose from the recorded choice snapshot', async () => {
  await renderApp(); await chooseCurrent(); await click(variantButton('1 kg')); await click(exactButton('다음 →'))
  const reasonInput = () => document.querySelector('.decision-purpose-writing label:nth-of-type(1) textarea')
  await click('원료가 얼마나 구체적으로')
  await textareaValue(reasonInput(), 'PRIVATE_OLD_REASON')
  await click(exactButton('후보부터 보기 →'))
  const shortcut = () => document.querySelector('.switch-results-title .journey-defer-action')
  await click(shortcut())
  assert.equal(shortcut().getAttribute('aria-pressed'), 'true')
  const snapshot = structuredClone(journey().outcome.context)
  const outcomePanel = () => document.querySelector('.journey-outcome')
  const pressed = () => [...outcomePanel().querySelectorAll('.journey-outcome-actions button[aria-pressed="true"]')].map(button=>button.textContent)
  assert.match(outcomePanel().textContent, /PRIVATE_OLD_REASON/)
  assert.equal(outcomePanel().querySelector('.journey-past-outcome'), null)
  assert.deepEqual(pressed(),['아직 못 고름'])

  await click('조건 수정')
  await textareaValue(reasonInput(), 'PRIVATE_NEW_REASON')
  await click(exactButton('후보부터 보기 →'))
  assert.deepEqual(journey().outcome.context, snapshot)
  assert.match(outcomePanel().querySelector(':scope > .decision-purpose-summary').textContent, /PRIVATE_NEW_REASON/)
  assert.doesNotMatch(outcomePanel().querySelector(':scope > .decision-purpose-summary').textContent, /PRIVATE_OLD_REASON/)
  assert.match(outcomePanel().querySelector('.journey-past-outcome').textContent, /앞서 기록한 정리.*PRIVATE_OLD_REASON/s)
  assert.deepEqual(pressed(),[],'the displayed historical outcome cannot still be selected for the new purpose')
  assert.equal(shortcut().getAttribute('aria-pressed'), 'false', 'the quick action must not show an old undecided as current')
  assert.match(app.journeyCopyText(journey()), /PRIVATE_OLD_REASON/)
  await remountApp()
  assert.match(outcomePanel().querySelector(':scope > .decision-purpose-summary').textContent, /PRIVATE_NEW_REASON/)
  assert.match(outcomePanel().querySelector('.journey-past-outcome').textContent, /PRIVATE_OLD_REASON/)
  assert.deepEqual(pressed(),[])
  assert.equal(shortcut().getAttribute('aria-pressed'), 'false')
  await click(shortcut())
  assert.equal(shortcut().getAttribute('aria-pressed'), 'true')
  assert.deepEqual(pressed(),['아직 못 고름'])
  assert.equal(outcomePanel().querySelector('.journey-past-outcome'), null)
  assert.equal(journey().outcome.context.purpose.reason, 'PRIVATE_NEW_REASON')
  await click('지금 사료 유지')
  assert.deepEqual(pressed(),['지금 사료 유지'])
  assert.doesNotMatch(window.location.href + JSON.stringify(window.history.state), /PRIVATE_(?:OLD|NEW)_REASON/)
})

test('outcome reload preserves acknowledged server revision before switching to undecided', async () => {
  await renderApp(); await reachResultsWithConditions(); await click('지금 사료 유지')
  await waitForUi(() => journey().outcome?.intakeRevision === 1, 'keep acknowledged')
  await remountApp(); await click('아직 못 고름')
  await waitForUi(() => journey().outcome?.intakeRevision === 2, 'undecided acknowledged after reload')
  assert.equal(decisions.at(-1).revision, 2)
  assert.equal(decisions.at(-1).expected_previous_revision, 1)
  assert.equal(decisions.at(-1).search_run_id, decisions[0].search_run_id)
  assert.equal(decisions.at(-1).record_id, decisions[0].record_id)
})
test('lost retain acknowledgement replays the exact pending operation before sending removal', async () => {
  failDecisionCount = 2
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  await waitForUi(() => journey().retained[0]?.pendingIntake?.pending, 'unacknowledged retain persisted')
  assert.equal(decisions.length, 2)
  const first = decisions[0]
  await click('남긴 후보에서 제거')
  await waitForUi(() => decisions.length === 4 && journey().retained[0]?.intakeRevision === 2, 'pending retain recovered before removal')
  assert.deepEqual(decisions[2], first)
  assert.equal(decisions[3].kind, 'retained_candidate_removed')
  assert.equal(decisions[3].revision, 2)
  assert.equal(journey().retained[0].active, false)
})

test('changed applied criteria mark retained snapshots as previous context without rewriting them', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  const original = structuredClone(journey().retained[0].context)
  await click('돌아가기')
  await waitForUi(() => document.querySelector('.switch-results-stage') && !document.querySelector('.detail-stage'), 'return to results before criteria edit')
  await click('조건 수정'); await click('다른 브랜드로 보기'); await click('후보 제품 보기')
  assert.notEqual(session().appliedCriteriaKey, original.selectionKey)
  assert.deepEqual(journey().retained[0].context, original)
  assert.match(document.querySelector('.journey-old-context').textContent, /이전 기준/)
  const link = document.querySelector('.journey-record-product-link')
  assert.equal(link.getAttribute('target'), '_blank')
  assert.equal(link.getAttribute('rel'), 'noopener noreferrer')
  assert.deepEqual(Object.fromEntries(new URL(link.href).searchParams), {
    view: 'workspace', mode: 'lookup', detail: candidateA.product_id,
  })
  catalogProducts = catalogProducts.filter(row => row.product_id !== candidateA.product_id)
  await remountApp()
  assert.equal(document.querySelector('.journey-record-product-link'), null)
  assert.match(document.querySelector('.journey-records').textContent, /현재 공개 목록에는 없지만 당시 기록은 그대로/)
  assert.deepEqual(journey().retained[0].context, original)
})

test('a delayed decision acknowledgement cannot resurrect records after explicit new journey', async () => {
  let release
  holdDecision = () => new Promise((resolve) => { release = resolve })
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  await waitForUi(() => decisions.length === 1, 'retained decision pending')
  await click('처음부터 시작'); await click(exactButton('새로 찾기'))
  await waitForUi(() => document.querySelector('.switch-find-search'), 'fresh journey mounted')
  await act(async () => { release(Response.json({ status: 'recorded' })); await new Promise((resolve) => setTimeout(resolve, 30)) })
  assert.equal(journey().retained.length, 0)
  assert.equal(journey().outcome, null)
  assert.equal(session().currentProductId, null)
})

test('SWITCH inspector reads the full animal-source composition beside an advertised duck recipe', async () => {
  catalogProducts = [
    current,
    { ...candidateA, recipe_details: ['duck'], has_ingredient_details: true },
    candidateB,
    singleSku,
  ]
  const originalFetch = globalThis.fetch
  globalThis.fetch = window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) {
      resourceRequests.push(url.pathname)
      return Response.json([{
        product_id: candidateA.product_id,
        ingredient_names: ['De-boned Duck', 'Duck Meal', 'Whole Dried Egg', 'Chicken Fat'],
        raw_text: 'De-boned Duck, Duck Meal, Whole Dried Egg, Chicken Fat',
        completeness_status: 'full',
      }])
    }
    return originalFetch(input, init)
  }
  await renderApp()
  await reachResultsWithConditions({ avoidIngredient: false })
  assert.equal(resourceRequests.filter(path => path.endsWith('/compare_product_ingredients_scoped')).length, 0, 'candidate list has no ingredient prefetch')
  await selectCandidate(candidateA.canonical_name)
  await waitForUi(() => (document.querySelector('.switch-candidate-inspector')?.textContent ?? '').includes('계란·유제품'), 'candidate inspector animal composition')
  const inspector = document.querySelector('.switch-candidate-inspector')
  assert.match(inspector.textContent, /레시피 표기.*오리/s)
  assert.match(inspector.textContent, /원료 구성/)
  assert.match(inspector.textContent, /지방·오일.*닭/s)
  assert.match(inspector.textContent, /계란·유제품.*계란/s)
  assert.equal(resourceRequests.filter(path => path.endsWith('/compare_product_ingredients_scoped')).length, 1)
})

test('candidate energy is opt-in, compares equal feed types, keeps unknowns, and restores lower browsing after comparison and reload', async () => {
  const lower = product('product_lower', '낮은 열량 후보', {brand:'낮은브랜드'})
  const higher = product('product_higher', '높은 열량 후보')
  const equal = product('product_equal', '같은 열량 후보')
  const missing = product('product_missing', '열량 없는 후보')
  const unresolved = product('product_unresolved', '배합 미확인 후보')
  const unknownFeed = product('product_no_feed', '형태 미확인 후보', {feed_type:null})
  catalogProducts = [current, lower, higher, equal, missing, unresolved, unknownFeed, candidateA]
  variantsByProduct.set(current.product_id, [variant(current.product_id, 'variant_current_1'), { ...variant(current.product_id, 'variant_current_2', '2 kg', 2), units_per_sale: 6 }])
  variantsByProduct.set(lower.product_id, [{ ...variant(lower.product_id,'variant_lower','2.4 kg × 4'), units_per_sale: 4 }])
  energyRows = [energyRow(current.product_id,370,{variant_id:'variant_current_2',observation_scope:'variant'}), energyRow(lower.product_id,null,{kcal_per_kg:3480,variant_id:'variant_lower',observation_scope:'variant'}), energyRow(higher.product_id,422), energyRow(equal.product_id,370), energyRow(unresolved.product_id,100,{observation_scope:'formula'}), energyRow(unknownFeed.product_id,50), energyRow(candidateA.product_id,80)]
  await reachUndecidedResults()
  assert.equal(resourceRequests.filter(path => path.endsWith('/compare_product_nutrition')).length,0)
  const selectionKey = app.switchSelectionKey(session())
  exactButton('후보 열량 살펴보기').focus()
  await click('후보 열량 살펴보기')
  assert.equal(document.activeElement,document.querySelector('.switch-energy-heading h2'))
  await waitForUi(() => document.querySelector('.switch-energy-baseline')?.textContent.includes('370'), 'energy baseline')
  await waitForUi(() => document.querySelector('.switch-energy-refinement')?.textContent.includes('열량 확인 포장 · 2 kg'), 'baseline evidence package')
  assert.match(document.querySelector('.switch-energy-refinement').textContent,/열량 확인 포장 · 2 kg × 6/)
  assert.match(document.querySelector('.switch-energy-refinement').textContent,/사용 규격과 다른 포장에서 확인/)
  let lowerRow = all('.switch-candidate-row').find(node => node.textContent.includes(lower.canonical_name))
  assert.match(lowerRow.textContent,/348 kcal\/100g.*22 kcal 낮음.*열량 확인 포장 · 2.4 kg × 4(?! × 4)/s)
  assert.match(all('.switch-candidate-row').find(node => node.textContent.includes(unresolved.canonical_name)).textContent,/열량 비교 미확인.*현재 판매 제품과 같은 배합인지 미확인/s)
  await click(document.querySelector('.switch-energy-lower input'))
  const names = all('.switch-candidate-row').map(node => node.textContent)
  for (const item of [lower,missing,unresolved,unknownFeed]) assert.ok(names.some(text => text.includes(item.canonical_name)),item.canonical_name)
  for (const item of [higher,equal,candidateA]) assert.ok(!names.some(text => text.includes(item.canonical_name)),item.canonical_name)
  assert.equal(session().candidateEnergy,'lower')
  assert.equal(app.switchSelectionKey(session()),selectionKey,'a browse filter does not rewrite change or keep preferences')
  await selectCandidate(lower.canonical_name)
  assert.match(document.querySelector('.switch-candidate-inspector').textContent,/348 kcal\/100g.*22 kcal 낮음/s)
  assert.match(document.querySelector('.switch-candidate-inspector').textContent,/370 kcal\/100g.*열량 확인 포장 · 2 kg × 6.*사용 규격과 다른 포장에서 확인/s)
  await click('열량·영양 비교 →')
  await waitForUi(() => document.querySelector('.compare-stage'), 'comparison opens')
  await click('후보 화면으로')
  await waitForUi(() => document.querySelector('.switch-candidate-inspector'), 'inspector returns')
  assert.equal(document.querySelector('.switch-energy-lower input').checked,true)
  assert.equal(resourceRequests.filter(path => path.endsWith('/compare_product_nutrition')).length,1,'comparison round trip reuses energy-only data')
  await remountApp()
  await waitForUi(() => document.querySelector('.switch-energy-baseline')?.textContent.includes('370'), 'energy restores')
  assert.equal(document.querySelector('.switch-energy-lower input').checked,true)
  assert.equal(session().candidateEnergy,'lower')
  await inputValue(document.querySelector('[aria-label="후보 제품 검색"]'),higher.canonical_name)
  assert.match(document.querySelector('.switch-candidate-list').textContent,/낮은 표기 열량의 후보를 찾지 못했습니다/)
  assert.doesNotMatch(document.querySelector('.switch-candidate-list').textContent,/이름 검색 결과가 없습니다/)
  const readsBeforeClear = resourceRequests.filter(path => path.endsWith('/compare_product_nutrition')).length
  const input = document.querySelector('[aria-label="후보 제품 검색"]')
  await click(exactButton('열량 좁히기만 해제'))
  assert.equal(session().candidateEnergy,'all')
  assert.equal(document.querySelector('.switch-energy-lower input').checked,false)
  assert.equal(input.value,higher.canonical_name)
  assert.equal(document.activeElement,input)
  assert.match(document.querySelector('.switch-candidate-row').textContent,/422 kcal\/100g/)
  assert.equal(resourceRequests.filter(path => path.endsWith('/compare_product_nutrition')).length,readsBeforeClear)
  assert.equal(app.switchSelectionKey(session()),selectionKey)
  await click('검색 지우기')
  exactButton('열량 보기 닫기').focus()
  await click('열량 보기 닫기')
  assert.equal(document.activeElement,exactButton('후보 열량 살펴보기'))
  assert.equal(all('.switch-candidate-row').length,7,'closing lower browsing restores all matching candidates')
  assert.deepEqual(session().compareIds,[lower.product_id],'hidden or restored candidates do not change comparison selection')
})

test('restored lower energy browsing does not filter on API failure or an unresolved current formula', async () => {
  energyRows = [energyRow(current.product_id,370,{observation_scope:'formula'}),energyRow(singleSku.product_id,348)]
  const restored = {...app.createInitialSwitchSession(),currentProductId:current.product_id,variantSelection:{kind:'variant',variantId:'variant_current_1'},criteriaUndecided:true,step:'results',candidateEnergy:'lower'}
  app.writeSwitchSession(restored)
  failEnergyCount = 1
  await renderApp()
  await waitForUi(() => document.querySelector('.switch-energy-refinement [role="alert"]'), 'energy read failure')
  assert.equal(all('.switch-candidate-row').length,3,'failed read leaves all candidates')
  assert.equal(session().candidateEnergy,'lower','failure does not silently discard the saved choice')
  exactButton('열량 다시 불러오기').focus()
  await click('열량 다시 불러오기')
  assert.equal(document.activeElement,document.querySelector('.switch-energy-heading h2'))
  await waitForUi(() => document.querySelector('.switch-energy-lower input')?.disabled, 'unresolved formula prevents narrowing')
  assert.equal(all('.switch-candidate-row').length,3)
  assert.match(document.querySelector('.switch-energy-refinement').textContent,/현재 판매 제품과 같은 배합인지 미확인/)
})

test('package lookup failure keeps energy values and cannot attach a primary package to supplemental energy', async () => {
  energyRows = [energyRow(current.product_id,370,{variant_id:'variant_current_2',observation_scope:'variant'}),energyRow(singleSku.product_id,348,{variant_id:'variant_single_1',observation_scope:'variant',supplemental_nutrition_fields:['energy'],supplemental_observation_scope:'variant'})]
  failEnergyPackages = true
  await reachUndecidedResults()
  await click('후보 열량 살펴보기')
  await waitForUi(() => button('열량 확인 포장 용량 다시 불러오기'), 'package read failure')
  assert.match(document.querySelector('.switch-energy-refinement').textContent,/370 kcal\/100g.*열량 확인 포장 용량 조회 실패/s)
  const singleRow = all('.switch-candidate-row').find(node => node.textContent.includes(singleSku.canonical_name))
  assert.match(singleRow.textContent,/348 kcal\/100g/)
  assert.doesNotMatch(singleRow.querySelector('.switch-energy-evidence').textContent,/1 kg/)
  failEnergyPackages = false
  exactButton('열량 확인 포장 용량 다시 불러오기').focus()
  await click('열량 확인 포장 용량 다시 불러오기')
  assert.equal(document.activeElement,document.querySelector('.switch-energy-heading h2'))
  await waitForUi(() => document.querySelector('.switch-energy-refinement').textContent.includes('열량 확인 포장 · 2 kg'), 'package recovery')
  assert.equal(resourceRequests.filter(path => path.endsWith('/compare_product_nutrition')).length,1)
  assert.match(singleRow.querySelector('.switch-energy-evidence').textContent,/열량 확인 포장 용량 미확인/)
})

test('clearing review records can remove just that key under quota, and a blocked clear keeps the records', () => {
  const key = 'catfood.switch-review.v1'
  const prototype = Object.getPrototypeOf(sessionStorage)
  const put = prototype.setItem, remove = prototype.removeItem
  const data = { ...app.emptyJourneyRecords(), memo: 'test note' }
  assert.equal(app.writeJourneyRecords(data), true)
  sessionStorage.setItem('unrelated-fixture', 'keep')
  let blockDelete = true
  try {
    prototype.setItem = function (k, value) { if (k === key) throw new Error('quota'); return put.call(this, k, value) }
    prototype.removeItem = function (k) { if (k === key && blockDelete) throw new Error('blocked'); return remove.call(this, k) }
    assert.equal(app.clearJourneyRecords(), false)
    assert.equal(app.readJourneyRecords().memo, data.memo)
    assert.equal(JSON.parse(sessionStorage.getItem(key)).memo, data.memo)
    blockDelete = false
    assert.equal(app.clearJourneyRecords(), true)
    assert.equal(sessionStorage.getItem(key), null)
    assert.equal(sessionStorage.getItem('unrelated-fixture'), 'keep')
    assert.deepEqual(app.readJourneyRecords(), app.emptyJourneyRecords())
  } finally {
    prototype.setItem = put
    prototype.removeItem = remove
    sessionStorage.removeItem('unrelated-fixture')
  }
})

test('blocked deletion of a saved feeding change leaves the old record visible and can be retried without touching other choices', async () => {
  await renderApp()
  await reachResultsWithConditions()
  await retainAFromDetail()
  await waitForUi(() => decisions.length === 1, 'only retain is tracked in test')
  await click(exactButton('이 사료로 바꿨다고 기록'))
  await click(exactButton('실제 교체 기록하기'))
  const originalState = structuredClone(journey())
  assert.equal(originalState.confirmedSwitch.candidate.productId, candidateA.product_id)
  const storage = Object.getPrototypeOf(sessionStorage)
  const setItem = storage.setItem
  const modal = () => document.querySelector('dialog[aria-label="교체 기록을 지울까요?"]')
  await click(exactButton('교체 기록 지우기'))
  try {
    storage.setItem = function(key, value) {
      if (key === 'catfood.switch-review.v1') throw new DOMException('blocked', 'QuotaExceededError')
      return setItem.call(this, key, value)
    }
    await click(exactButton('실제 교체 기록 지우기'))
    assert.match(modal()?.querySelector('[role="alert"]')?.textContent ?? '', /저장된 교체 기록은 그대로입니다/)
    assert.deepEqual(journey(), originalState)
    assert.deepEqual(app.readJourneyRecords().confirmedSwitch, originalState.confirmedSwitch)
    assert.match(document.querySelector('.journey-switch-confirmation').textContent, new RegExp(candidateA.canonical_name))
  } finally { storage.setItem = setItem }
  await click(exactButton('실제 교체 기록 지우기'))
  assert.equal(modal(), null)
  assert.equal(journey().confirmedSwitch, undefined)
  assert.deepEqual(journey().retained, originalState.retained)
  assert.equal(journey().memo, originalState.memo)
  assert.equal(decisions.length, 1)
})

test('blocked feeding change replacement leaves the previous record intact and retry saves the same reviewed pair', async () => {
  await renderApp()
  await reachResultsWithConditions({ avoidIngredient: false })
  await retainAFromDetail()
  await waitForUi(() => decisions.length === 1, 'first explicit shortlist action')
  await click(exactButton('이 사료로 바꿨다고 기록'))
  await click(exactButton('실제 교체 기록하기'))
  await click('돌아가기')
  await waitForUi(() => !document.querySelector('.detail-stage'), 'return to the candidate list')
  await selectCandidate(candidateB.canonical_name)
  await click('상세 보기')
  await waitForUi(() => button('후보로 남기기'), 'another candidate can be retained')
  await click('후보로 남기기')
  await waitForUi(() => decisions.length === 2, 'both shortlist actions acknowledged')
  const key = 'catfood.switch-review.v1'
  const stored = () => JSON.parse(sessionStorage.getItem(key))
  const old = stored()
  const storage = Object.getPrototypeOf(sessionStorage)
  const put = storage.setItem
  const confirmation = () => document.querySelector('dialog[aria-label="실제로 사료를 바꿨나요?"]')
  await click(exactButton('이 사료로 바꿨다고 기록'))
  assert.match(confirmation().textContent, new RegExp('기존 교체 기록.*' + candidateA.canonical_name))
  try {
    storage.setItem = function(keyToWrite, value) {
      if (keyToWrite === key) throw new DOMException('blocked', 'QuotaExceededError')
      return put.call(this, keyToWrite, value)
    }
    await click(exactButton('실제 교체 기록하기'))
    assert.match(confirmation()?.querySelector('[role="alert"]')?.textContent ?? '', /기존 교체 기록은 그대로입니다/)
    assert.deepEqual(stored(), old)
    assert.deepEqual(journey().confirmedSwitch, old.confirmedSwitch)
    assert.match(document.querySelector('.journey-switch-confirmation').textContent, new RegExp(candidateA.canonical_name))
    assert.match(confirmation().textContent, new RegExp(candidateB.canonical_name))
  } finally { storage.setItem = put }
  await click(exactButton('실제 교체 기록하기'))
  assert.equal(confirmation(), null)
  const after = stored()
  assert.equal(after.confirmedSwitch.candidate.productId, candidateB.product_id)
  assert.equal(after.confirmedSwitch.context.current.productId, old.confirmedSwitch.context.current.productId)
  assert.deepEqual({ ...after, confirmedSwitch: old.confirmedSwitch }, old)
  assert.equal(decisions.length, 2, 'replacement never becomes a reporting event')
})

test('removing a focused retained row keeps keyboard review at the neighboring entry or summary', async () => {
  await renderApp(); await reachResultsWithConditions(); await retainAFromDetail()
  await click('돌아가기')
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'return to results before reload')
  const key = 'catfood.switch-review.v1'
  const saved = journey()
  const selected = saved.retained[0]
  const older = { ...selected, id: 'retained-neighbor-focus', context: { ...selected.context, selectionKey: selected.context.selectionKey + ':older', variantLabel: '3 kg' }, note: '다른 기준에서 남긴 메모' }
  saved.retained.push(older)
  sessionStorage.setItem(key, JSON.stringify(saved))
  await remountApp()
  const panel = document.getElementById('journey-records')
  const focusedRemove = () => panel.querySelector('.journey-panel-heading .journey-inline-action')
  const first = focusedRemove()
  first.focus()
  await click(first)
  await waitForUi(() => document.activeElement?.id === 'journey-retained-retained-neighbor-focus', 'focus reaches next retained entry')
  assert.equal(journey().retained.find(row => row.id === older.id).note, older.note)
  assert.equal(journey().retained.find(row => row.id === selected.id).active, false)
  const last = focusedRemove()
  last.focus()
  await click(last)
  await waitForUi(() => document.activeElement === panel.querySelector('summary'), 'focus reaches review summary when no entries remain')
  assert.equal(journey().retained.some(row => row.active), false)
})
