import assert from 'node:assert/strict'
import { after, before, afterEach, test } from 'node:test'
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from './vite-ssr-test-build.mjs'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { actWithNativeBack, waitForTraversal } from './native-history-act.mjs'

const dom = new JSDOM('<div id="root"></div>', { url: 'https://catfood.test/catfood_web/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.sessionStorage = dom.window.sessionStorage
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = await import('react-dom/client')
const nativeFetch = globalThis.fetch
let temp, app, root

function product(id, name) {
  return {
    product_id: id, brand: 'Test Brand', canonical_name: name, feed_type: '건식', life_stage: 'adult', display_image_url: null,
    representative_variant_id: null, representative_package_size_text: '1 kg', representative_package_weight_g: 1000,
    representative_units_per_sale: 1, representative_sale_total_weight_g: 1000, variant_count: 1, has_variants: true,
    ingredient_declaration_count: 0, full_ingredient_declaration_count: 0, has_ingredient_details: false, has_full_ingredient_declaration: false,
    nutrition_panel_count: 0, has_nutrition_details: false, manufacturing_observation_count: 0, has_manufacturing_details: false,
    market_observation_count: 0, has_market_details: false, ingredient_term_result_count: 0,
    manufacturing_country_codes: [], assessed_market_country_codes: [], current_market_country_codes: [], formula_match_market_country_codes: [],
    confirmed_present_ingredient_terms: [], direct_evidence_ingredient_terms: [], flavor_associated_ingredient_terms: [], reviewed_not_found_ingredient_terms: [], insufficient_evidence_ingredient_terms: [],
    official_targets: [], features: [], recipe_families: [], recipe_details: [], official_recipe_traits: [],
  }
}
const products = Array.from({ length: 130 }, (_, index) => product(`product_${String(index).padStart(16, '0')}`, `Product ${String(index).padStart(3, '0')}`))

async function bundle() {
  const result = await build({
    configFile: false, logLevel: 'silent',
    define: {
      'import.meta.env.DEV': 'false', 'import.meta.env.VITE_DECISION_INTAKE_ENABLED': '"false"',
      'import.meta.env.VITE_SUPABASE_URL': '"https://api.test"', 'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"test-key"',
    },
    build: { ssr: 'tests/entry.ts', write: false, minify: false },
  })
  const chunk = result.output.find((item) => item.type === 'chunk' && item.isEntry)
  const file = resolve(temp, 'navigation.mjs')
  await writeFile(file, chunk.code)
  return import(pathToFileURL(file).href)
}

before(async () => {
  await mkdir('node_modules/.cache', { recursive: true })
  temp = await mkdtemp(resolve('node_modules/.cache/catfood-navigation-tests-'))
  app = await bundle()
})
after(async () => { globalThis.fetch = nativeFetch; dom.window.close(); await rm(temp, { recursive: true }) })
afterEach(async () => {
  if (root) { await act(async () => root.unmount()); root = null }
  window.history.replaceState(null, '', 'https://catfood.test/catfood_web/')
})

function installFetch() {
  globalThis.fetch = window.fetch = async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/effective_product_catalog_summary')) return Response.json(products)
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json([])
    return Response.json([])
  }
}
async function waitForUi(predicate, message) {
  if (predicate()) return
  await new Promise((resolvePromise, rejectPromise) => {
    let settled = false
    const finish = (error) => {
      if (settled) return
      settled = true
      observer.disconnect()
      document.removeEventListener('focusin', check)
      window.removeEventListener('popstate', check)
      window.clearTimeout(timeout)
      if (error) rejectPromise(error)
      else resolvePromise()
    }
    const check = () => {
      try {
        if (predicate()) finish()
      } catch (error) {
        finish(error)
      }
    }
    const observer = new window.MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true })
    document.addEventListener('focusin', check)
    window.addEventListener('popstate', check)
    const timeout = window.setTimeout(() => finish(new Error(`UI condition not reached: ${message}`)), 1500)
    check()
  })
}
async function renderApp(url) {
  dom.reconfigure({ url })
  installFetch()
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.App)))
  await waitForUi(
    () => !document.body.textContent.includes('제품 데이터를 불러오는 중입니다.')
      && (document.querySelector('.detail-stage') !== null || document.querySelector('.compare-stage') !== null || document.querySelector('.research-results') !== null || document.querySelector('.home-shell') !== null),
    'catalog-backed screen rendered',
  )
}
async function click(text) {
  const button = [...document.querySelectorAll('button')].find((element) => element.textContent.includes(text))
  assert.ok(button, `missing button: ${text}`)
  await actWithNativeBack(() => button.click())
}
async function traverseHistory(action) {
  await act(() => waitForTraversal(action))
}
async function inputValue(element, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(element, value)
    element.dispatchEvent(new window.Event('input', { bubbles: true }))
  })
}
async function selectValue(element, value) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(element, value)
    element.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
}

test('Home offers the unfiltered full catalog and keeps three crawlable label examples in its guide', async () => {
  await renderApp('https://catfood.test/catfood_web/')
  const routes = document.querySelector('.home-explore-route')
  assert.deepEqual([...document.querySelectorAll('.home-header button')].map(node => node.textContent), ['조건으로 찾기', '정보 안내'], 'home header has only the condition and information entries')
  assert.equal(routes.querySelector('button'), null, 'no duplicate condition entry')
  assert.equal(document.querySelectorAll('.home-entry-search').length, 1)
  assert.equal(document.querySelector('.home-entry-search-submit').textContent, '검색')
  assert.equal(document.querySelector('.home-switch-start').textContent, '먹이던 사료와 비교하기 →')
  assert.equal(document.querySelector('.home-switch-start').getAttribute('aria-describedby'), 'home-switch-purpose')
  assert.match(document.getElementById('home-switch-purpose').textContent, /유지할 점과 확인하고 싶은 차이/)
  assert.ok(document.getElementById('home-switch-purpose').classList.contains('visually-hidden'))
  assert.ok(document.querySelector('.home-switch-start').compareDocumentPosition(document.querySelector('.home-entry-search')) & window.Node.DOCUMENT_POSITION_FOLLOWING)
  const browse = [...routes.querySelectorAll('a')].find(link => link.textContent.includes('전체 사료 보기'))
  assert.ok(browse, 'primary catalog link is available from Home')
  assert.equal(new URL(browse.href).pathname, '/catfood_web/')
  assert.equal(new URL(browse.href).search, '?view=workspace&applied=1')
  const guide = [...document.querySelectorAll('details.home-flow-disclosure')]
    .find(node => node.querySelector('summary')?.textContent.includes('사료 정보를 읽는 법'))
  assert.ok(guide)
  assert.equal(guide.open, false, 'example entry remains inside the collapsed reading guide')
  const examples = [...guide.querySelectorAll('a')].find(link => link.textContent.includes('제품 표기 예시 보기'))
  assert.ok(examples)
  assert.equal(new URL(examples.href).pathname, '/catfood_web/foods/')
  assert.equal([...routes.querySelectorAll('a')].some(link => link.href.includes('/foods/')), false)
})

test('Home full-catalog target directly opens unfiltered EXPLORE with first forty comparison actions', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&applied=1')
  const navigation = app.parseNavigationState(window.location.search)
  assert.equal(navigation.screen, 'workspace')
  assert.equal(navigation.mode, 'explore')
  assert.equal(navigation.editingConditions, false)
  assert.deepEqual(navigation.search.feedType, [])
  await waitForUi(() => document.querySelectorAll('.research-result-card').length === 40, 'forty unfiltered products')
  assert.equal(document.querySelectorAll('.research-result-compare').length, 40)
  const first = document.querySelector('.research-result-compare')
  await act(async () => first.click())
  assert.equal(first.getAttribute('aria-pressed'), 'true', 'products can enter comparison immediately')
  await click('제품 더 보기')
  assert.equal(document.querySelectorAll('.research-result-card').length, 80)
})

test('unfiltered EXPLORE preserves long names, keeps 6.8 kg together and keeps quick view and compare as separate controls', async () => {
  const firstProduct = products[0]
  const previousName = firstProduct.canonical_name
  const previousSize = firstProduct.representative_package_size_text
  try {
    firstProduct.canonical_name = '오리지날 울트라 그레인프리 인도어 닭 & 연어 레시피'
    firstProduct.representative_package_size_text = '6.8 kg'
    await renderApp('https://catfood.test/catfood_web/?view=workspace&applied=1')
    await waitForUi(() => document.querySelectorAll('.research-results-list > .research-result-row').length === 40, 'unfiltered full catalog rows')
    const rows = [...document.querySelectorAll('.research-results-list > .research-result-row')]
    const card = rows[0].querySelector('.research-result-card')
    const compare = rows[0].querySelector('.research-result-compare')
    assert.equal(rows[0].querySelectorAll(':scope > button').length, 2, 'quick view and comparison are separate sibling buttons')
    assert.equal(card.querySelector('button'), null, 'no nested button')
    assert.equal(card.querySelector('.research-result-identity strong').textContent, firstProduct.canonical_name)
    assert.equal(card.querySelector('.research-result-link').textContent, '제품 보기 →')
    assert.match(card.querySelector('.research-result-packages').textContent, /6\.8 kg/)
    assert.equal(card.querySelector('.research-package-unit')?.textContent, '6.8 kg', 'the number and unit are one no-wrap display segment')
    assert.equal(compare.getAttribute('aria-pressed'), 'false')
    await act(async () => compare.click())
    assert.equal(compare.getAttribute('aria-pressed'), 'true')
    assert.ok(rows[0].classList.contains('is-compared'))
    await act(async () => card.click())
    assert.ok(document.querySelector('.research-quick-view'), 'clicking the product opens quick view')
    await click('닫기')
    await act(async () => compare.click())
    assert.equal(compare.getAttribute('aria-pressed'), 'false')
    for (const row of rows.slice(0, 5)) await act(async () => row.querySelector('.research-result-compare').click())
    assert.equal(rows[5].querySelector('.research-result-compare').disabled, true, 'five-product cap remains')
    assert.equal(rows[0].querySelector('.research-result-compare').disabled, false, 'selected items can still be removed at capacity')
    await act(async () => rows[0].querySelector('.research-result-compare').click())
    assert.equal(rows[5].querySelector('.research-result-compare').disabled, false)
  } finally {
    firstProduct.canonical_name = previousName
    firstProduct.representative_package_size_text = previousSize
  }
})

test('URL parser rejects unknown filters and tabs, deduplicates compare IDs, caps compare at five, and keeps Home round-trippable', () => {
  const state = app.parseNavigationState('?view=workspace&mode=wat&feed=invalid&age=nope&targets=indoor,bad,indoor&features=hairball,bad&recipes=fish,bad&detailTab=nope&compareTab=nope&compare=a,a,b,c,d,e,f&compareOpen=1')
  assert.equal(state.mode, 'explore')
  assert.deepEqual(state.search.feedType, [])
  assert.deepEqual(state.search.lifeStage, [])
  assert.deepEqual(state.search.officialTargets, ['indoor'])
  assert.deepEqual(state.search.features, ['hairball'])
  assert.deepEqual(state.search.recipeFamilies, ['fish'])
  assert.equal(state.detailTab, 'overview')
  assert.equal(state.compareTab, 'overview')
  assert.deepEqual(state.compareIds, ['a', 'b', 'c', 'd', 'e'])
  const clean = app.sanitizeProductNavigation({ ...state, detailProductId: 'bad', selectedId: 'a' }, new Set(['a', 'c']))
  assert.equal(clean.detailProductId, null)
  assert.equal(clean.selectedId, 'a')
  assert.deepEqual(clean.compareIds, ['a', 'c'])
  const lookupSearch = app.navigationSearch({
    ...state,
    screen: 'workspace',
    mode: 'lookup',
    lookupQuery: 'Product',
    comparisonCriteriaApplied: true,
    editingConditions: false,
    search: { ...state.search, feedType: ['건식'], lifeStage: ['adult'] },
  })
  const restoredLookup = app.parseNavigationState(lookupSearch)
  assert.equal(restoredLookup.mode, 'lookup')
  assert.equal(restoredLookup.lookupQuery, 'Product')
  assert.deepEqual(restoredLookup.search.feedType, ['건식'])
  assert.deepEqual(restoredLookup.search.lifeStage, ['adult'])
  assert.equal(restoredLookup.comparisonCriteriaApplied, true)
  assert.equal(restoredLookup.editingConditions, false)
  assert.equal(new URLSearchParams(lookupSearch).get('criteria'), '1')
  assert.equal(new URLSearchParams(lookupSearch).get('applied'), null)

  const pureLookupSearch = app.navigationSearch({
    ...state,
    screen: 'workspace',
    mode: 'lookup',
    lookupQuery: 'Product',
    comparisonCriteriaApplied: false,
    search: { ...state.search, feedType: ['건식'], lifeStage: ['adult'] },
  })
  const pureLookupParams = new URLSearchParams(pureLookupSearch)
  assert.equal(pureLookupParams.get('criteria'), null)
  assert.equal(pureLookupParams.get('feed'), null)
  assert.equal(pureLookupParams.get('age'), null)

  const legacyLookup = app.parseNavigationState('?view=workspace&mode=lookup&q=Product&applied=1&feed=건식&age=adult')
  assert.equal(legacyLookup.comparisonCriteriaApplied, true)
  assert.deepEqual(legacyLookup.search.lifeStage, ['adult'])

  const homeSearch = app.navigationSearch({ ...state, screen: 'home' })
  assert.equal(homeSearch, '')
  assert.equal(app.parseNavigationState(homeSearch).screen, 'home')
})

test('Home navigation clears workspace query state so refresh remains Home', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=product_0000000000000000')
  await click('CATFOOD')
  assert.equal(window.location.search, '')
  assert.equal(app.parseNavigationState(window.location.search).screen, 'home')
})

test('direct detail URL restores the selected tab and still provides a way back to the product list', async () => {
  const id = products[2].product_id
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&detail=${id}&detailTab=nutrition`)
  assert.match(document.body.textContent, /Product 002/)
  const nutritionTab = document.getElementById('detail-tab-nutrition')
  assert.equal(nutritionTab?.getAttribute('aria-selected'), 'true')
  assert.equal(nutritionTab?.getAttribute('aria-controls'), 'detail-panel-nutrition')
  assert.equal(document.querySelector('[role="tabpanel"]:not([hidden])')?.getAttribute('aria-labelledby'), 'detail-tab-nutrition')
  assert.equal(document.querySelector('.detail-return-action').textContent,'← 돌아가기 · 제품 목록')
  assert.notEqual(document.activeElement, document.querySelector('.detail-return-action'))
  await click('제품 목록')
  assert.equal(document.querySelector('.detail-stage'), null)
  assert.ok(document.querySelector('.research-results'))
})

test('general comparison can copy a clean link with all selected products and no private context', async () => {
  const selected = products.slice(1,4).map(value=>value.product_id)
  const clipboard = Object.getOwnPropertyDescriptor(window.navigator,'clipboard')
  const copies = []
  Object.defineProperty(window.navigator,'clipboard',{configurable:true,value:{async writeText(text){copies.push(text)}}})
  try {
    const ids=selected.join(',')
    await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&compare='+ids+'&compareOpen=1&compareTab=nutrition&criteria=1&avoidIngredients=chicken&q=private#private')
    assert.deepEqual(copies,[])
    await click('담은 제품 비교 링크 복사')
    const url = new URL(copies[0])
    assert.equal(url.pathname,'/catfood_web/')
    assert.equal(url.hash,'')
    assert.deepEqual([...url.searchParams],[['view','workspace'],['mode','lookup'],['compare',ids],['compareOpen','1']])
    assert.match(document.querySelector('.public-link-hint').textContent,/담은 제품 3개만/)
    assert.match(document.querySelector('.public-link-status').textContent,/비교 링크를 복사했습니다/)
    assert.deepEqual(app.parseNavigationState(url.search).compareIds,selected)
  } finally {
    if (clipboard) Object.defineProperty(window.navigator,'clipboard',clipboard)
    else delete window.navigator.clipboard
  }
})

test('detail-only /foods/ entry returns to the unfiltered full catalog with the existing comparison selection', async () => {
  const opened = products[2], previous = products[1]
  // /foods/<slug>/ rewrites its direct entry to this detail-only LOOKUP URL.
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&detail=' + opened.product_id + '&detailTab=ingredients&compare=' + previous.product_id)
  assert.equal(document.querySelector('#detail-tab-ingredients')?.getAttribute('aria-selected'), 'true')
  assert.equal(document.querySelector('.detail-return-action')?.textContent, '전체 사료 보기')
  assert.equal(document.querySelector('.detail-identity-actions button:last-child')?.textContent, '비교에 추가')
  await click('비교에 추가')
  assert.equal(document.querySelector('.detail-identity-actions button:last-child')?.textContent, '비교에서 제거')
  assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, [previous.product_id, opened.product_id])
  await click('전체 사료 보기')
  assert.equal(document.querySelector('.detail-stage'), null)
  assert.ok(document.querySelector('.research-results'))
  assert.equal(document.querySelectorAll('.research-result-card').length, 40, 'full catalog starts with its usual first 40 products')
  assert.match(document.querySelector('.research-results-heading').textContent, new RegExp(String(products.length) + '개 중 40개 표시'))
  const state = app.parseNavigationState(window.location.search)
  assert.equal(state.mode, 'explore')
  assert.equal(state.editingConditions, false)
  assert.equal(state.comparisonCriteriaApplied, true, 'applied=1 is the existing full-list navigation marker, not a selected criterion')
  assert.equal(new URLSearchParams(window.location.search).has('criteria'), false)
  assert.deepEqual(state.search.feedType, [])
  assert.equal(state.lookupQuery, '')
  assert.equal(state.visibleCount, 40)
  assert.equal(state.detailProductId, null)
  assert.equal(new URLSearchParams(window.location.search).get('applied'), '1')
  assert.equal(new URLSearchParams(window.location.search).has('q'), false)
  assert.deepEqual(state.compareIds, [previous.product_id, opened.product_id], 'both the existing and newly added comparison choices survive')
  assert.equal(document.querySelector('[data-compare-product-id="' + previous.product_id + '"]')?.getAttribute('aria-pressed'), 'true')
  assert.equal(document.querySelector('[data-compare-product-id="' + opened.product_id + '"]')?.getAttribute('aria-pressed'), 'true')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 2\/5/)
  await click('비교 보기')
  assert.ok(document.querySelector('.compare-stage'), 'preserved selections are still comparable')
})

test('direct detail with an explicit condition still returns to its original LOOKUP context', async () => {
  const opened = products[3]
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&criteria=1&feed=' + encodeURIComponent('건식') + '&detail=' + opened.product_id)
  assert.equal(document.querySelector('.detail-return-action').textContent, '← 돌아가기 · 제품 목록')
  await click('제품 목록')
  const state = app.parseNavigationState(window.location.search)
  assert.equal(state.mode, 'lookup')
  assert.equal(state.comparisonCriteriaApplied, true)
  assert.deepEqual(state.search.feedType, ['건식'])
  assert.equal(state.detailProductId, null)
})

test('internal unfiltered EXPLORE detail keeps list history, comparison and return focus', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&applied=1')
  const first = document.querySelector('.research-result-row .research-result-card')
  const id = products[0].product_id
  await act(async () => first.click())
  await waitForUi(() => document.querySelector('.research-quick-view') !== null, 'quick view opens from full catalog')
  await click('상세 보기')
  assert.ok(document.querySelector('.detail-stage'))
  assert.equal(document.querySelector('.detail-return-action').textContent, '← 돌아가기 · 제품 정보')
  assert.equal(document.activeElement, document.querySelector('.detail-return-action'))
  assert.equal(window.history.state?.catfoodDetailEntry, true)
  await click('제품 정보')
  await waitForUi(() => document.querySelector('.research-quick-view') !== null && document.querySelector('.detail-stage') === null, 'internal detail returns to quick view')
  assert.equal(app.parseNavigationState(window.location.search).mode, 'explore')
  assert.equal(app.parseNavigationState(window.location.search).selectedId, id)
})

test('direct list compare stays separate from quick view and persists across EXPLORE and LOOKUP', async () => {
  const first = products[0]
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=explore&applied=1&feed=건식&age=adult')

  const scroller = document.querySelector('.research-results-scroll')
  scroller.scrollTop = 91
  const direct = document.querySelector(`[data-compare-product-id="${first.product_id}"]`)
  assert.ok(direct)
  direct.focus()
  await act(async () => direct.click())

  assert.equal(document.activeElement, direct, 'direct compare keeps keyboard focus on the compare control')
  assert.equal(scroller.scrollTop, 91, 'direct compare does not move the result list')
  assert.equal(direct.getAttribute('aria-pressed'), 'true')
  assert.ok(direct.closest('.research-result-row').classList.contains('is-compared'))
  assert.equal(document.querySelector('.research-quick-view'), null, 'direct compare must not open quick view')
  assert.equal(document.querySelector('.detail-stage'), null, 'direct compare must not open detail')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 1\/5/)

  const preview = document.querySelector(`[data-product-id="${first.product_id}"]`)
  await act(async () => preview.click())
  await waitForUi(() => document.querySelector('.research-quick-view') !== null, 'quick view opens independently')
  assert.match(document.querySelector('.quick-view-actions').textContent, /비교에서 제거/)
  await click('닫기 ×')

  await click('제품 찾기')
  assert.equal(new URL(window.location.href).searchParams.get('compare'), first.product_id)
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 1\/5/)

  const input = document.querySelector('.lookup-input')
  await inputValue(input, first.canonical_name)
  await waitForUi(() => document.querySelector(`[data-product-id="${first.product_id}"]`) !== null, 'compared product visible in lookup')
  const lookupDirect = document.querySelector(`[data-compare-product-id="${first.product_id}"]`)
  assert.equal(lookupDirect.getAttribute('aria-pressed'), 'true', 'compared state survives EXPLORE to LOOKUP')
  assert.ok(lookupDirect.closest('.research-result-row').classList.contains('is-compared'))

  lookupDirect.focus()
  await act(async () => lookupDirect.click())
  assert.equal(document.activeElement, lookupDirect)
  assert.equal(lookupDirect.getAttribute('aria-pressed'), 'false')
  assert.equal(document.querySelector('.research-quick-view'), null)
  assert.equal(document.querySelector('.switch-compare-dock'), null)
})


test('general comparison carries applied EXPLORE criteria through LOOKUP, known differences, detail, history, and refresh', async () => {
  const third = products[2]
  const originalLifeStage = third.life_stage
  third.life_stage = 'all_life_stages'
  try {
    await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=explore&applied=1&feed=건식&age=adult')
    const firstTwo = [...document.querySelectorAll('.research-result-compare')].slice(0, 2)
    assert.equal(firstTwo.length, 2)
    for (const control of firstTwo) await act(async () => control.click())
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 2\/5/)

    await click('제품 찾기')
    let params = new URL(window.location.href).searchParams
    assert.equal(params.get('criteria'), '1')
    assert.equal(params.get('feed'), '건식')
    assert.equal(params.get('age'), 'adult')
    assert.equal(params.get('applied'), null)

    const input = document.querySelector('.lookup-input')
    await inputValue(input, third.canonical_name)
    const thirdCompare = document.querySelector(`[data-compare-product-id="${third.product_id}"]`)
    assert.ok(thirdCompare, 'hard-conflict product remains available to LOOKUP')
    await act(async () => thirdCompare.click())
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 3\/5/)
    await click('비교 보기')

    const criteria = document.querySelector('.compare-applied-criteria')
    assert.ok(criteria)
    assert.match(criteria.textContent, /적용 조건/)
    assert.match(criteria.textContent, /사료 형태 · 건식/)
    assert.match(criteria.textContent, /연령 · 성묘/)

    const relationRow = [...document.querySelectorAll('.compare-row')].find((row) => row.querySelector('.compare-row-label')?.textContent.includes('선택한 조건과 비교'))
    assert.ok(relationRow)
    const relationCells = [...relationRow.querySelectorAll('.compare-cell')]
    assert.equal(relationCells.length, 3)
    assert.match(relationCells[0].textContent, /확인됨/)
    assert.match(relationCells[2].textContent, /제품 표기 다름/)
    assert.match(relationCells[2].textContent, /대상 연령 · 전연령 \(선택 성묘\)/)
    assert.doesNotMatch(relationCells[2].textContent, /비교할 검색 조건 없음|부적합|급여 불가|안전/)

    const thirdHead = [...document.querySelectorAll('.compare-product-head')].find((head) => head.textContent.includes(third.canonical_name))
    assert.ok(thirdHead)
    await act(async () => thirdHead.querySelector('.compare-detail-link').click())
    assert.ok(document.querySelector('.detail-stage'))
    await click('비교로 돌아가기')
    await waitForUi(() => document.querySelector('.compare-stage') !== null, 'detail returns to comparison')
    assert.match(document.querySelector('.compare-applied-criteria').textContent, /연령 · 성묘/)

    await click('제품 목록으로')
    await waitForUi(() => document.querySelector('.research-results') !== null, 'comparison returns to lookup list')
    assert.equal(document.querySelector('.lookup-input').value, third.canonical_name)

    await act(async () => {
      window.history.forward()
      await waitForUi(() => document.querySelector('.compare-stage') !== null, 'history forward restores comparison')
    })
    assert.match(document.querySelector('.compare-applied-criteria').textContent, /연령 · 성묘/)
    const refreshUrl = window.location.href

    await act(async () => {
      window.history.back()
      await waitForUi(() => document.querySelector('.research-results') !== null && document.querySelector('.compare-stage') === null, 'history returns to a stable lookup list')
    })

    await act(async () => root.unmount())
    root = null
    await renderApp(refreshUrl)
    assert.ok(document.querySelector('.compare-stage'))
    assert.match(document.querySelector('.compare-applied-criteria').textContent, /사료 형태 · 건식/)
    assert.match(document.querySelector('.compare-stage').textContent, /제품 표기 다름/)
    params = new URL(window.location.href).searchParams
    assert.equal(params.get('criteria'), '1')
    assert.equal(params.get('age'), 'adult')

    await click('제품 목록으로')
    await waitForUi(() => document.querySelector('.research-results') !== null && document.querySelector('.compare-stage') === null, 'refresh scenario finishes on a stable lookup list')
  } finally {
    third.life_stage = originalLifeStage
  }
})

test('general comparison distinguishes unknown facts and does not invent criteria for pure name search', async () => {
  const unknownProduct = products[3]
  const originalLifeStage = unknownProduct.life_stage
  unknownProduct.life_stage = null
  try {
    const contextual = new URL('https://catfood.test/catfood_web/')
    contextual.searchParams.set('view', 'workspace')
    contextual.searchParams.set('mode', 'lookup')
    contextual.searchParams.set('q', unknownProduct.canonical_name)
    contextual.searchParams.set('criteria', '1')
    contextual.searchParams.set('feed', '건식')
    contextual.searchParams.set('age', 'adult')
    contextual.searchParams.set('compare', unknownProduct.product_id)
    contextual.searchParams.set('compareOpen', '1')
    await renderApp(contextual.href)

    assert.match(document.querySelector('.compare-applied-criteria').textContent, /연령 · 성묘/)
    const contextualText = document.querySelector('.compare-stage').textContent
    assert.match(contextualText, /미확인/)
    assert.match(contextualText, /제품 표기 연령/)
    assert.doesNotMatch(contextualText, /제품 표기 다름.*대상 연령/)

    const pure = new URL('https://catfood.test/catfood_web/')
    pure.searchParams.set('view', 'workspace')
    pure.searchParams.set('mode', 'lookup')
    pure.searchParams.set('q', unknownProduct.canonical_name)
    pure.searchParams.set('compare', unknownProduct.product_id)
    pure.searchParams.set('compareOpen', '1')
    await act(async () => root.unmount())
    root = null
    await renderApp(pure.href)

    assert.equal(document.querySelector('.compare-applied-criteria'), null)
    assert.doesNotMatch(document.querySelector('.compare-stage').textContent, /선택한 조건과 비교|비교할 검색 조건 없음/)
  } finally {
    unknownProduct.life_stage = originalLifeStage
  }
})

test('unapplied condition edits keep the last applied comparison basis when moving to LOOKUP', async () => {
  const product = products[4]
  const originalLifeStage = product.life_stage
  product.life_stage = 'all_life_stages'
  try {
    await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=explore&applied=1&feed=건식&age=adult')
    await click('조건 수정')
    await click('키튼')
    assert.match(document.querySelector('.condition-draft-count').textContent, /3개/)

    await click('제품 찾기')
    const params = new URL(window.location.href).searchParams
    assert.equal(params.get('criteria'), '1')
    assert.equal(params.get('age'), 'adult', 'LOOKUP serializes the last applied age, not the unapplied draft')
    assert.equal(params.get('applied'), null)

    const input = document.querySelector('.lookup-input')
    await inputValue(input, product.canonical_name)
    const compare = document.querySelector(`[data-compare-product-id="${product.product_id}"]`)
    await act(async () => compare.click())
    await click('비교 보기')
    const compareText = document.querySelector('.compare-stage').textContent
    assert.match(compareText, /연령 · 성묘/)
    assert.match(compareText, /전연령 \(선택 성묘\)/)
    assert.doesNotMatch(compareText, /선택 키튼|연령 · 키튼/)
  } finally {
    product.life_stage = originalLifeStage
  }
})

test('starting a new lookup from Home clears prior applied comparison criteria', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=explore&applied=1&feed=건식&age=adult')
  await click('CATFOOD')
  assert.equal(window.location.search, '')

  const homeInput = document.querySelector('.home-entry-search input')
  await inputValue(homeInput, products[5].canonical_name)
  await act(async () => homeInput.closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })))
  await waitForUi(() => document.querySelector(`[data-product-id="${products[5].product_id}"]`) !== null, 'fresh Home lookup result')

  const params = new URL(window.location.href).searchParams
  assert.equal(params.get('criteria'), null)
  assert.equal(params.get('feed'), null)
  assert.equal(params.get('age'), null)

  const compare = document.querySelector(`[data-compare-product-id="${products[5].product_id}"]`)
  await act(async () => compare.click())
  await click('비교 보기')
  assert.equal(document.querySelector('.compare-applied-criteria'), null)
  assert.doesNotMatch(document.querySelector('.compare-stage').textContent, /선택한 조건과 비교|비교할 검색 조건 없음/)
})

test('direct list compare caps additions at five while keeping selected products removable', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product')
  const controls = [...document.querySelectorAll('.research-result-compare')]
  assert.ok(controls.length >= 6)

  for (let index = 0; index < 5; index += 1) {
    await act(async () => controls[index].click())
    assert.equal(controls[index].getAttribute('aria-pressed'), 'true')
  }
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 5\/5/)
  assert.equal(controls[5].disabled, true, 'sixth unselected product is disabled at the cap')
  assert.equal(controls[0].disabled, false, 'already compared product remains removable at the cap')

  controls[0].focus()
  await actWithNativeBack(() => controls[0].click())
  assert.equal(document.activeElement, controls[0])
  assert.equal(controls[0].getAttribute('aria-pressed'), 'false')
  assert.equal(controls[5].disabled, false, 'removing one product re-enables another candidate')
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 4\/5/)
})

test('typing a lookup query replaces URL state instead of adding history entries', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product')
  const input = document.querySelector('.lookup-input')
  assert.ok(input)
  const before = window.history.length
  await inputValue(input, 'Product 0')
  await inputValue(input, 'Product 00')
  assert.equal(window.history.length, before)
  assert.equal(new URL(window.location.href).searchParams.get('q'), 'Product 00')
})


test('list expansion, detail navigation, and browser back restore the expanded result list and focus', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product')
  assert.equal(document.querySelectorAll('.research-result-card').length, 120)
  await click('제품 더 보기')
  assert.equal(document.querySelectorAll('.research-result-card').length, 130)
  const cards = [...document.querySelectorAll('.research-result-card')]
  await act(async () => cards[125].click())
  await click('상세 보기')
  assert.ok(document.querySelector('.detail-stage'))
  await act(async () => {
    window.history.back()
    await waitForUi(
      () => document.querySelector('.detail-stage') === null
        && document.querySelectorAll('.research-result-card').length === 130
        && document.activeElement === document.querySelector('.quick-view-topline button'),
      'expanded lookup list and quick view close focus restored after browser back',
    )
  })
  assert.equal(document.querySelectorAll('.research-result-card').length, 130)
  await click('닫기 ×')
  await waitForUi(() => document.activeElement?.dataset.productId === products[125].product_id, 'closing quick view returns focus to expanded list product')
  assert.equal(document.activeElement?.dataset.productId, products[125].product_id)
  assert.equal(new URL(window.location.href).searchParams.get('visible'), '240')
})

test('comparison removals survive returning to the list history entry', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product')
  const cards = [...document.querySelectorAll('.research-result-card')]
  await act(async () => cards[0].click())
  await click('비교에 추가')
  await act(async () => cards[1].click())
  await click('비교에 추가')
  await click('비교 보기')
  assert.ok(document.querySelector('.compare-stage'))
  const removeFirst = document.querySelector(`button[aria-label="${products[0].canonical_name} 비교에서 제거"]`)
  assert.ok(removeFirst)
  await actWithNativeBack(() => removeFirst.click())
  await act(async () => {
    const close = [...document.querySelectorAll('button')].find((element) => element.textContent.includes('제품 목록으로'))
    assert.ok(close)
    close.click()
    await waitForUi(
      () => document.querySelector('.compare-stage') === null && document.querySelector('.switch-compare-dock') !== null,
      'comparison closes to list with updated selection',
    )
  })
  const dockText = document.querySelector('.switch-compare-dock')?.textContent ?? ''
  assert.doesNotMatch(dockText, /Product 000/)
  assert.match(dockText, /Product 001/)
  assert.equal(new URL(window.location.href).searchParams.get('compare'), products[1].product_id)
})


test('two-product overview exposes paired mobile structure and removal falls back to existing layouts', async () => {
  const first = products[0], second = products[1]
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=${first.product_id}%2C${second.product_id}&compareOpen=1`)

  const mobile = document.querySelector('.compare-mobile-two-product-overview')
  assert.ok(mobile)
  assert.equal(mobile.querySelectorAll('.compare-mobile-two-product-head').length, 2)
  assert.match(mobile.textContent, /Product 000/)
  assert.match(mobile.textContent, /Product 001/)
  assert.doesNotMatch(mobile.textContent, /선택한 조건과 비교/)
  assert.equal(mobile.querySelectorAll('.compare-mobile-two-product-actions button').length, 4)
  assert.ok(mobile.querySelector(`button[aria-label="Test Brand Product 000 상세 보기"]`))
  assert.ok(mobile.querySelector(`button[aria-label="Test Brand Product 001 비교에서 제거"]`))

  const productHeaders = [...mobile.querySelectorAll('.compare-mobile-two-product-key th[scope="col"]')]
  assert.equal(productHeaders.length, 2)
  assert.match(productHeaders[0].textContent, /Test Brand/)
  assert.match(productHeaders[0].textContent, /Product 000/)
  assert.match(productHeaders[1].textContent, /Test Brand/)
  assert.match(productHeaders[1].textContent, /Product 001/)

  const packageHeader = mobile.querySelector('#compare-mobile-two-row-packages')
  assert.ok(packageHeader)
  const packageValues = [...packageHeader.closest('tbody').querySelectorAll('td')]
  assert.equal(packageValues.length, 2)
  assert.ok(packageValues.every((cell) => /1 kg/.test(cell.textContent)))
  assert.ok(packageValues[0].getAttribute('headers').includes('compare-mobile-two-row-packages'))
  assert.ok(packageValues[0].getAttribute('headers').includes('compare-mobile-two-product-column-1-'))
  assert.ok(packageValues[1].getAttribute('headers').includes('compare-mobile-two-product-column-2-'))

  const feedHeader = mobile.querySelector('#compare-mobile-two-row-feed-type')
  assert.ok(feedHeader)
  assert.equal(feedHeader.getAttribute('scope'), 'rowgroup')
  assert.ok(productHeaders.every((header) => header.getAttribute('scope') === 'col'))
  const feedValues = [...feedHeader.closest('tbody').querySelectorAll('td')]
  assert.equal(feedValues.length, 2)
  assert.ok(feedValues[0].getAttribute('headers').includes(feedHeader.id))
  assert.ok(feedValues[1].getAttribute('headers').includes(feedHeader.id))

  const removeFirst = mobile.querySelector(`button[aria-label="Test Brand Product 000 비교에서 제거"]`)
  await actWithNativeBack(() => removeFirst.click())
  assert.equal(document.querySelector('.compare-mobile-two-product-overview'), null)
  assert.ok(document.querySelector('.compare-table'), 'one product returns to the existing comparison table')

  const removeLast = document.querySelector(`button[aria-label="Product 001 비교에서 제거"]`)
  assert.ok(removeLast)
  await actWithNativeBack(() => removeLast.click())
  assert.equal(document.querySelector('.compare-stage'), null)
  assert.ok(document.querySelector('.research-results'))
})

test('paired mobile comparison preserves EXPLORE relation semantics and extends from two to three products', async () => {
  const first = products[0], second = products[1], third = products[2]
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=explore&applied=1&feed=%EA%B1%B4%EC%8B%9D&compare=${first.product_id}%2C${second.product_id}&compareOpen=1`)
  let mobile = document.querySelector('.compare-mobile-two-product-overview')
  assert.ok(mobile)
  assert.match(mobile.textContent, /선택한 조건과 비교/)
  assert.match(mobile.textContent, /확인됨/)
  assert.match(mobile.textContent, /건식/)

  assert.ok(document.querySelector('.compare-stage.is-general-compare.is-general-overview'))
  await click('영양')
  assert.equal(document.querySelector('.compare-mobile-two-product-overview'), null)
  assert.ok(document.querySelector('.compare-mobile-two-product-nutrition'))
  assert.ok(document.querySelector('.compare-two-product-nutrition-desktop'))
  assert.ok(document.querySelector('.compare-stage.is-general-compare.is-general-nutrition'))

  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=${first.product_id}%2C${second.product_id}%2C${third.product_id}&compareOpen=1&compareTab=nutrition`)
  const picker = document.querySelector('.compare-mobile-general-pair-picker')
  mobile = document.querySelector('.compare-mobile-two-product-nutrition')
  assert.ok(picker)
  assert.match(picker.textContent, /담은 제품 3개 · 현재 2개 표시/)
  assert.ok(mobile)
  assert.match(mobile.textContent, /Product 000/)
  assert.match(mobile.textContent, /Product 001/)
  assert.doesNotMatch(mobile.textContent, /Product 002/)
  assert.ok(document.querySelector('.compare-two-product-nutrition-desktop'))
})


test('mobile general comparison selects either side from five products, preserves the pair across tabs and detail, and repairs removal boundaries', async () => {
  const compared = products.slice(0, 5)
  const compareParam = compared.map((item) => item.product_id).join('%2C')
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=${compareParam}&compareOpen=1`)

  let picker = document.querySelector('.compare-mobile-general-pair-picker')
  let mobile = document.querySelector('.compare-mobile-two-product-overview')
  assert.ok(picker)
  assert.ok(mobile)
  assert.match(picker.textContent, /담은 제품 5개 · 현재 2개 표시/)
  let selects = [...picker.querySelectorAll('select')]
  assert.equal(selects.length, 2)
  assert.equal(selects[0].value, compared[0].product_id)
  assert.equal(selects[1].value, compared[1].product_id)
  assert.equal(selects[0].querySelector(`option[value="${compared[1].product_id}"]`).disabled, true)
  assert.equal(selects[1].querySelector(`option[value="${compared[0].product_id}"]`).disabled, true)

  const originalCompare = new URL(window.location.href).searchParams.get('compare')
  await selectValue(selects[0], compared[2].product_id)
  picker = document.querySelector('.compare-mobile-general-pair-picker')
  mobile = document.querySelector('.compare-mobile-two-product-overview')
  selects = [...picker.querySelectorAll('select')]
  assert.equal(selects[0].value, compared[2].product_id)
  assert.equal(selects[1].value, compared[1].product_id)
  assert.match(mobile.textContent, /Product 002/)
  assert.match(mobile.textContent, /Product 001/)
  assert.doesNotMatch(mobile.textContent, /Product 000/)
  assert.equal(new URL(window.location.href).searchParams.get('compare'), originalCompare, 'display pair never rewrites the stored compare list')

  await click('영양')
  picker = document.querySelector('.compare-mobile-general-pair-picker')
  selects = [...picker.querySelectorAll('select')]
  assert.equal(selects[0].value, compared[2].product_id)
  assert.equal(selects[1].value, compared[1].product_id)
  assert.ok(document.querySelector('.compare-mobile-two-product-nutrition'))

  await click('개요')
  mobile = document.querySelector('.compare-mobile-two-product-overview')
  const detail = mobile.querySelector(`button[aria-label="Test Brand Product 002 상세 보기"]`)
  assert.ok(detail)
  await act(async () => detail.click())
  await waitForUi(() => document.querySelector('.detail-stage') !== null, 'selected pair detail opens')
  await click('비교로 돌아가기')
  await waitForUi(() => document.querySelector('.compare-mobile-general-pair-picker') !== null, 'pair picker returns after detail')
  picker = document.querySelector('.compare-mobile-general-pair-picker')
  selects = [...picker.querySelectorAll('select')]
  assert.equal(selects[0].value, compared[2].product_id)
  assert.equal(selects[1].value, compared[1].product_id)

  const reloadedUrl = window.location.href
  await act(async () => root.unmount())
  root = null
  await renderApp(reloadedUrl)
  picker = document.querySelector('.compare-mobile-general-pair-picker')
  selects = [...picker.querySelectorAll('select')]
  assert.equal(selects[0].value, compared[0].product_id, 'reload resets display pair to the first stored product')
  assert.equal(selects[1].value, compared[1].product_id, 'reload resets display pair to the second stored product')
  assert.equal(new URL(window.location.href).searchParams.get('compare'), originalCompare)

  await selectValue(selects[0], compared[2].product_id)
  mobile = document.querySelector('.compare-mobile-two-product-overview')
  const removeDisplayed = mobile.querySelector(`button[aria-label="Test Brand Product 002 비교에서 제거"]`)
  assert.ok(removeDisplayed)
  await actWithNativeBack(() => removeDisplayed.click())
  await waitForUi(
    () => document.querySelector('.compare-mobile-general-pair-picker')?.querySelector('select')?.value === compared[0].product_id,
    'removed visible product is replaced by a remaining product',
  )
  picker = document.querySelector('.compare-mobile-general-pair-picker')
  selects = [...picker.querySelectorAll('select')]
  assert.equal(selects[0].value, compared[0].product_id)
  assert.equal(selects[1].value, compared[1].product_id)
  assert.equal(document.activeElement, selects[0], 'focus moves to the repaired display slot after deleting a displayed product')

  const removeHidden = document.querySelector(`.compare-table button[aria-label="${compared[4].canonical_name} 비교에서 제거"]`)
  assert.ok(removeHidden)
  await actWithNativeBack(() => removeHidden.click())
  picker = document.querySelector('.compare-mobile-general-pair-picker')
  selects = [...picker.querySelectorAll('select')]
  assert.equal(selects[0].value, compared[0].product_id)
  assert.equal(selects[1].value, compared[1].product_id, 'removing a hidden product leaves the visible pair unchanged')

  mobile = document.querySelector('.compare-mobile-two-product-overview')
  await act(async () => mobile.querySelector(`button[aria-label="Test Brand Product 000 비교에서 제거"]`).click())
  await waitForUi(() => document.querySelector('.compare-mobile-general-pair-picker') === null, 'two-product boundary removes pair picker')
  mobile = document.querySelector('.compare-mobile-two-product-overview')
  assert.ok(mobile)
  assert.match(mobile.textContent, /Product 001/)
  assert.match(mobile.textContent, /Product 003/)
  assert.equal(document.activeElement, document.getElementById('compare-panel-overview'), 'focus moves to the comparison panel when the picker disappears')

  await act(async () => mobile.querySelector(`button[aria-label="Test Brand Product 001 비교에서 제거"]`).click())
  assert.equal(document.querySelector('.compare-mobile-two-product-overview'), null)
  assert.ok(document.querySelector('.compare-table'), 'one product falls back to the existing single-product table')

  const removeLast = document.querySelector(`button[aria-label="${compared[3].canonical_name} 비교에서 제거"]`)
  assert.ok(removeLast)
  await actWithNativeBack(() => removeLast.click())
  assert.equal(document.querySelector('.compare-stage'), null)
  assert.ok(document.querySelector('.research-results'))
})

test('general comparison preserves repaired pair focus while nutrition refetch is pending without stealing later focus', async () => {
  const compared = products.slice(0, 5)
  const compareParam = compared.map((item) => item.product_id).join('%2C')
  let nutritionRequests = 0
  let releaseNutrition
  const delayedNutrition = new Promise((resolvePromise) => { releaseNutrition = resolvePromise })

  globalThis.fetch = window.fetch = async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/effective_product_catalog_summary')) return Response.json(products)
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) {
      nutritionRequests += 1
      if (nutritionRequests === 1) return Response.json([])
      if (nutritionRequests === 2) return delayedNutrition
      return Response.json([])
    }
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([])
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json([])
    return Response.json([])
  }

  try {
    dom.reconfigure({ url: `https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=${compareParam}&compareOpen=1&compareTab=nutrition` })
    document.body.innerHTML = '<div id="root"></div>'
    root = createRoot(document.getElementById('root'))
    await act(async () => root.render(createElement(app.App)))
    await waitForUi(
      () => document.querySelector('.compare-mobile-two-product-nutrition') !== null,
      'initial five-product nutrition comparison rendered',
    )

    const initialMobile = document.querySelector('.compare-mobile-two-product-nutrition')
    const removeFirst = initialMobile.querySelector(`button[aria-label="Test Brand Product 000 비교에서 제거"]`)
    assert.ok(removeFirst)
    removeFirst.focus()
    await actWithNativeBack(() => removeFirst.click())

    await waitForUi(() => {
      const picker = document.querySelector('.compare-mobile-general-pair-picker')
      const repairedSelect = picker?.querySelector('select') ?? null
      return nutritionRequests >= 2
        && document.body.textContent.includes('영양 정보를 불러오는 중입니다.')
        && picker !== null
        && document.querySelector('.compare-mobile-two-product-nutrition') === null
        && document.activeElement === repairedSelect
    }, 'pair picker stays mounted and repaired slot receives focus while nutrition refetch is pending')

    const compareIds = new URL(window.location.href).searchParams.get('compare')?.split(',') ?? []
    assert.equal(compareIds.length, 4)
    assert.equal(document.querySelectorAll('.compare-mobile-general-pair-picker select').length, 2)

    const nutritionTab = document.getElementById('compare-tab-nutrition')
    assert.ok(nutritionTab)
    nutritionTab.focus()
    await act(async () => releaseNutrition(Response.json([])))
    await waitForUi(
      () => document.querySelector('.compare-mobile-two-product-nutrition') !== null,
      'nutrition comparison remounts after delayed response',
    )
    assert.equal(document.activeElement, nutritionTab, 'late nutrition response does not steal focus after the user moves it')
  } finally {
    if (releaseNutrition) releaseNutrition(Response.json([]))
    installFetch()
  }
})

test('mobile nutrition derives rows and basis evidence only from the displayed pair', async () => {
  const first = products[0], second = products[1], third = products[2]
  const row = (productId, energy, additional = [], basis = []) => ({
    product_id: productId, variant_id: null, observation_scope: 'product', market_code: 'KR', panel_type: 'reported',
    protein_pct: 30, protein_qualifier: 'min', fat_pct: 12, fat_qualifier: 'min', fiber_pct: 3, fiber_qualifier: 'max',
    moisture_pct: 10, moisture_qualifier: 'max', ash_pct: 7, ash_qualifier: 'reported',
    kcal_per_kg: energy, kcal_per_100g: null, energy_basis: 'direct_label', is_korea_market_observation: true, is_current_resolved_formula: false,
    additional_nutrients: additional, additional_nutrient_count: additional.length, supplemental_nutrition_fields: [],
    supplemental_observation_scope: null, supplemental_market_code: null, supplemental_is_current_resolved_formula: false,
    basis_specific_nutrition_basis: basis.length ? 'dry_matter' : null, basis_specific_nutrition_values: basis,
  })
  const nutritionRows = [
    row(first.product_id, 4100, [{ nutrient_key: 'calcium', raw_name: 'Calcium', amount: 1.2, unit: '%', qualifier: 'min' }]),
    row(second.product_id, 3800),
    row(third.product_id, 3600, [{ nutrient_key: 'taurine', raw_name: 'Taurine', amount: 0.12, unit: '%', qualifier: 'min' }], [
      { nutrient_key: 'protein', raw_name: 'Protein', amount: 34, unit: '%', qualifier: 'reported' },
    ]),
  ]

  globalThis.fetch = window.fetch = async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json(nutritionRows)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([])
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json([])
    return Response.json([])
  }

  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, {
    items: [{ product: first }, { product: second }, { product: third }],
    onClose() {},
    onRemove() {},
    initialTab: 'nutrition',
  })))
  await waitForUi(() => document.querySelector('.compare-mobile-two-product-nutrition')?.textContent.includes('410 kcal/100g'), 'three-product paired nutrition rendered')

  let mobile = document.querySelector('.compare-mobile-two-product-nutrition')
  let picker = document.querySelector('.compare-mobile-general-pair-picker')
  assert.ok(mobile)
  assert.ok(picker)
  assert.match(mobile.textContent, /Product 000/)
  assert.match(mobile.textContent, /Product 001/)
  assert.doesNotMatch(mobile.textContent, /Product 002/)
  assert.ok(mobile.querySelector('#compare-mobile-two-row-nutrition-additional-calcium'))
  assert.equal(mobile.querySelector('#compare-mobile-two-row-nutrition-additional-taurine'), null, 'hidden product does not create an empty additional-nutrient row')
  assert.equal(mobile.querySelector('#compare-mobile-two-row-nutrition-basis-dry_matter-protein'), null, 'hidden product does not create basis evidence')

  let selects = [...picker.querySelectorAll('select')]
  await selectValue(selects[1], third.product_id)
  await waitForUi(() => document.querySelector('.compare-mobile-two-product-nutrition')?.textContent.includes('360 kcal/100g'), 'selected hidden product nutrition becomes visible')
  mobile = document.querySelector('.compare-mobile-two-product-nutrition')
  picker = document.querySelector('.compare-mobile-general-pair-picker')
  selects = [...picker.querySelectorAll('select')]
  assert.equal(selects[0].value, first.product_id)
  assert.equal(selects[1].value, third.product_id)
  assert.match(mobile.textContent, /Product 000/)
  assert.match(mobile.textContent, /Product 002/)
  assert.doesNotMatch(mobile.textContent, /Product 001/)
  assert.ok(mobile.querySelector('#compare-mobile-two-row-nutrition-additional-taurine'))
  const taurineValues = [...mobile.querySelector('#compare-mobile-two-row-nutrition-additional-taurine').closest('tbody').querySelectorAll('.compare-mobile-two-product-value')].map((cell) => (cell.querySelector(".compare-energy-number") ?? cell).textContent.trim())
  assert.deepEqual(taurineValues, ['—', '0.12% 이상'])
  assert.match(mobile.querySelector('#compare-mobile-two-row-nutrition-basis-dry_matter-protein').closest('tbody').textContent, /단백질.*34%/)

  installFetch()
})


test('two-product mobile nutrition preserves values, qualifiers, unknowns, and per-product scope', async () => {
  const first = products[0], second = products[1]
  const nutritionRows = [
    {
      product_id: first.product_id, variant_id: 'variant_first', observation_scope: 'variant', market_code: 'KR', panel_type: 'guaranteed',
      protein_pct: 32, protein_qualifier: 'min', fat_pct: 15, fat_qualifier: 'min', fiber_pct: 3, fiber_qualifier: 'max',
      moisture_pct: 10, moisture_qualifier: 'max', ash_pct: null, ash_qualifier: null,
      kcal_per_kg: 4100, kcal_per_100g: null, energy_basis: 'as_fed', is_korea_market_observation: true, is_current_resolved_formula: true,
      additional_nutrients: [{ nutrient_key: 'calcium', raw_name: 'Calcium', amount: 1.2, unit: '%', qualifier: 'min' }],
      additional_nutrient_count: 1, supplemental_nutrition_fields: ['ash'], supplemental_observation_scope: 'formula',
      supplemental_market_code: 'KR', supplemental_is_current_resolved_formula: true, basis_specific_nutrition_basis: null, basis_specific_nutrition_values: [],
    },
    {
      product_id: second.product_id, variant_id: 'variant_second', observation_scope: 'variant', market_code: 'KR', panel_type: 'guaranteed',
      protein_pct: 30, protein_qualifier: 'max', fat_pct: null, fat_qualifier: null, fiber_pct: 4, fiber_qualifier: 'max',
      moisture_pct: 12, moisture_qualifier: 'max', ash_pct: 8, ash_qualifier: 'reported',
      kcal_per_kg: null, kcal_per_100g: 380, energy_basis: 'as_fed', is_korea_market_observation: true, is_current_resolved_formula: true,
      additional_nutrients: [], additional_nutrient_count: 0, supplemental_nutrition_fields: [], supplemental_observation_scope: null,
      supplemental_market_code: null, supplemental_is_current_resolved_formula: false, basis_specific_nutrition_basis: null, basis_specific_nutrition_values: [],
    },
  ]
  const variant = (productId, variantId, size, weight) => ({
    product_id: productId, variant_id: variantId, package_size_text: size, package_weight_g: weight, units_per_sale: 1,
    sale_total_weight_g: weight, sales_bundle_status: null, display_rank: 1, variant_count: 1, formula_evidence_status: 'confirmed',
    recipe_families: [], recipe_details: [], official_recipe_traits: [], ingredient_term_result_count: 0,
    confirmed_present_ingredient_terms: [], direct_evidence_ingredient_terms: [], flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [], insufficient_evidence_ingredient_terms: [],
  })

  globalThis.fetch = window.fetch = async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json(nutritionRows)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([])
    if (url.pathname.endsWith('/switch_current_variant_options')) {
      const filter = url.searchParams.get('product_id') ?? ''
      if (filter.includes(first.product_id)) return Response.json([variant(first.product_id, 'variant_first', '3 kg', 3000)])
      if (filter.includes(second.product_id)) return Response.json([variant(second.product_id, 'variant_second', '7.26 kg', 7260)])
      return Response.json([])
    }
    return Response.json([])
  }

  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, {
    items: [{ product: first }, { product: second }],
    onClose() {},
    onRemove() {},
    initialTab: 'nutrition',
  })))
  await waitForUi(
    () => document.querySelector('.compare-mobile-two-product-nutrition')?.textContent.includes('7.26 kg 제품에서 확인'),
    'two-product mobile nutrition with package scopes rendered',
  )

  const mobile = document.querySelector('.compare-mobile-two-product-nutrition')
  assert.ok(mobile)
  const columnHeads = [...mobile.querySelectorAll('th[scope="col"]')]
  assert.deepEqual(columnHeads.map((node) => node.textContent), [first, second].map((product) => `${product.brand}${product.canonical_name}`))
  assert.equal(mobile.querySelectorAll('.compare-mobile-two-product-head').length, 0, 'each visible identity occurs once, inside the table column header')
  const actionCells = [...mobile.querySelectorAll('.compare-nutrition-actions td')]
  assert.deepEqual(actionCells.map((node) => node.getAttribute('headers')), columnHeads.map((node) => node.id))
  assert.equal(actionCells.flatMap((node) => [...node.querySelectorAll('button')]).length, 4)
  assert.equal(document.querySelector('.compare-mobile-two-product-overview'), null)
  assert.ok(document.querySelector('.compare-two-product-nutrition-desktop'))

  const valuesFor = (id) => [...mobile.querySelector(id).closest('tbody').querySelectorAll('.compare-mobile-two-product-value')].map((cell) => (cell.querySelector(".compare-energy-number") ?? cell).textContent.trim())
  assert.deepEqual(valuesFor('#compare-mobile-two-row-nutrition-energy'), ['410 kcal/100g', '380 kcal/100g'])
  assert.deepEqual(valuesFor('#compare-mobile-two-row-nutrition-protein'), ['32% 이상', '30% 이하'])
  assert.deepEqual(valuesFor('#compare-mobile-two-row-nutrition-fat'), ['15% 이상', '—'])
  assert.deepEqual(valuesFor('#compare-mobile-two-row-nutrition-ash'), ['—', '8%'])

  const calciumValues = valuesFor('#compare-mobile-two-row-nutrition-additional-calcium')
  assert.deepEqual(calciumValues, ['1.2% 이상', '—'])

  const scopeValues = valuesFor('#compare-mobile-two-row-nutrition-scope')
  assert.match(scopeValues[0], /한국 판매 제품 자료.*3 kg 제품에서 확인.*보완 자료 포함/)
  assert.match(scopeValues[0], /원래 표기 보기/)
  assert.match(scopeValues[0], /원래 열량 표기.*4,100 kcal\/kg/)
  assert.match(scopeValues[1], /한국 판매 제품 자료.*7\.26 kg 제품에서 확인/)
  assert.match(scopeValues[1], /원래 표기 보기/)
  assert.match(scopeValues[1], /원래 열량 표기.*380 kcal\/100g/)
  assert.doesNotMatch(scopeValues[1], /보완 자료 포함/)

  const proteinHeader = mobile.querySelector('#compare-mobile-two-row-nutrition-protein')
  const proteinCells = [...proteinHeader.closest('tbody').querySelectorAll('td')]
  assert.ok(proteinCells[0].getAttribute('headers').includes(proteinHeader.id))
  assert.ok(proteinCells[0].getAttribute('headers').includes('compare-mobile-two-product-column-1-'))
  assert.ok(proteinCells[1].getAttribute('headers').includes('compare-mobile-two-product-column-2-'))

  installFetch()
})


test('comparison energy normalizes kg-only, preserves 100g-only, keeps kg priority when both exist, and preserves decimals', async () => {
  const first = products[0], second = products[1], third = products[2], fourth = products[3]
  const rows = [
    {
      product_id: first.product_id, variant_id: null, observation_scope: 'product', market_code: 'KR', panel_type: 'reported',
      protein_pct: null, protein_qualifier: null, fat_pct: null, fat_qualifier: null, fiber_pct: null, fiber_qualifier: null,
      moisture_pct: null, moisture_qualifier: null, ash_pct: null, ash_qualifier: null,
      kcal_per_kg: 3485, kcal_per_100g: null, energy_basis: 'direct_label', is_korea_market_observation: true, is_current_resolved_formula: false,
      additional_nutrients: [], additional_nutrient_count: 0, supplemental_nutrition_fields: [], supplemental_observation_scope: null,
      supplemental_market_code: null, supplemental_is_current_resolved_formula: false, basis_specific_nutrition_basis: null, basis_specific_nutrition_values: [],
    },
    {
      product_id: second.product_id, variant_id: null, observation_scope: 'product', market_code: 'KR', panel_type: 'reported',
      protein_pct: null, protein_qualifier: null, fat_pct: null, fat_qualifier: null, fiber_pct: null, fiber_qualifier: null,
      moisture_pct: null, moisture_qualifier: null, ash_pct: null, ash_qualifier: null,
      kcal_per_kg: null, kcal_per_100g: 370, energy_basis: 'direct_label', is_korea_market_observation: true, is_current_resolved_formula: false,
      additional_nutrients: [], additional_nutrient_count: 0, supplemental_nutrition_fields: [], supplemental_observation_scope: null,
      supplemental_market_code: null, supplemental_is_current_resolved_formula: false, basis_specific_nutrition_basis: null, basis_specific_nutrition_values: [],
    },
    {
      product_id: third.product_id, variant_id: null, observation_scope: 'product', market_code: 'KR', panel_type: 'reported',
      protein_pct: null, protein_qualifier: null, fat_pct: null, fat_qualifier: null, fiber_pct: null, fiber_qualifier: null,
      moisture_pct: null, moisture_qualifier: null, ash_pct: null, ash_qualifier: null,
      kcal_per_kg: 4100, kcal_per_100g: 999, energy_basis: 'calculated', is_korea_market_observation: true, is_current_resolved_formula: false,
      additional_nutrients: [], additional_nutrient_count: 0, supplemental_nutrition_fields: [], supplemental_observation_scope: null,
      supplemental_market_code: null, supplemental_is_current_resolved_formula: false, basis_specific_nutrition_basis: null, basis_specific_nutrition_values: [],
    },
    {
      product_id: fourth.product_id, variant_id: null, observation_scope: 'product', market_code: 'KR', panel_type: 'reported',
      protein_pct: null, protein_qualifier: null, fat_pct: null, fat_qualifier: null, fiber_pct: null, fiber_qualifier: null,
      moisture_pct: null, moisture_qualifier: null, ash_pct: null, ash_qualifier: null,
      kcal_per_kg: null, kcal_per_100g: null, energy_basis: null, is_korea_market_observation: true, is_current_resolved_formula: false,
      additional_nutrients: [], additional_nutrient_count: 0, supplemental_nutrition_fields: [], supplemental_observation_scope: null,
      supplemental_market_code: null, supplemental_is_current_resolved_formula: false, basis_specific_nutrition_basis: null, basis_specific_nutrition_values: [],
    },
  ]
  globalThis.fetch = window.fetch = async (input) => {
    const url = new URL(String(input))
    if (url.pathname.endsWith('/compare_product_nutrition_scoped')) return Response.json(rows)
    if (url.pathname.endsWith('/compare_product_ingredients_scoped')) return Response.json([])
    if (url.pathname.endsWith('/switch_current_variant_options')) return Response.json([])
    return Response.json([])
  }

  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, {
    items: [first, second, third, fourth].map((product) => ({ product })),
    onClose() {},
    onRemove() {},
    initialTab: 'nutrition',
  })))
  await waitForUi(() => document.querySelector('.compare-table')?.textContent.includes('348.5 kcal/100g'), 'normalized comparison energy rendered')

  const energyRow = [...document.querySelectorAll('.compare-table > .compare-row')].find((row) => row.querySelector('.compare-row-label')?.textContent.trim() === '열량')
  assert.ok(energyRow)
  assert.deepEqual([...energyRow.querySelectorAll('.compare-cell')].map((cell) => (cell.querySelector(".compare-energy-number") ?? cell).textContent.trim()), [
    '348.5 kcal/100g',
    '370 kcal/100g',
    '410 kcal/100g',
    '미확인',
  ])

  const scopeRow = [...document.querySelectorAll('.compare-table > .compare-row')].find((row) => row.querySelector('.compare-row-label')?.textContent.trim() === '원래 표기·자료')
  assert.ok(scopeRow)
  const scopes = [...scopeRow.querySelectorAll('.compare-cell')].map((cell) => cell.textContent.replace(/\s+/g, ' ').trim())
  assert.match(scopes[0], /원래 열량 표기.*3,485 kcal\/kg/)
  assert.match(scopes[1], /원래 열량 표기.*370 kcal\/100g/)
  assert.match(scopes[2], /원래 열량 표기.*4,100 kcal\/kg/)
  assert.doesNotMatch(scopes[2], /999 kcal\/100g/, 'kg remains the selected provided value when both fields exist')
  assert.doesNotMatch(scopes[3], /원래 열량 표기/, 'missing energy has no invented provided energy')

  installFetch()
})

test('Escape returns from mobile refinements to the list without clearing the active search or navigating', async () => {
  await renderApp('https://catfood.test/catfood_web/?view=workspace&applied=1&feed=건식')
  const toggle = document.querySelector('.mobile-refine-entry button')
  const url = window.location.href
  assert.equal(toggle.getAttribute('aria-expanded'), 'false')
  await act(async () => toggle.click())
  const field = document.querySelector('#mobile-recipe-refine-panel .recipe-search')
  await waitForUi(() => document.activeElement === field, 'refine search receives focus')
  await inputValue(field, '연어')
  const escape = (options = {}) => field.dispatchEvent(new window.KeyboardEvent('keydown', {
    key: 'Escape', cancelable: true, bubbles: true, ...options,
  }))
  await act(async () => escape({ isComposing: true }))
  assert.equal(toggle.getAttribute('aria-expanded'), 'true', 'Escape must not dismiss active IME input')
  await act(async () => escape())
  assert.equal(toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(document.activeElement, toggle)
  assert.equal(window.location.href, url)
  await act(async () => toggle.click())
  await waitForUi(() => document.activeElement === field, 'search focus returns on reopening')
  assert.equal(field.value, '연어')
})

test('every comparison tab links to a unique panel without exposing inactive content', async () => {
  const ids = products.slice(0, 2).map(product => product.product_id).join(',')
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&compare=${ids}&compareOpen=1&compareTab=nutrition`)
  const checkPanels = (active) => {
    const tabs = [...document.querySelectorAll('.compare-tabs [role="tab"]')]
    assert.equal(tabs.length, 3)
    for (const tab of tabs) {
      const id = tab.getAttribute('aria-controls')
      const matches = document.querySelectorAll('#' + id)
      assert.equal(matches.length, 1, `${tab.id} controls one existing panel`)
      const panel = matches[0]
      assert.equal(panel.getAttribute('role'), 'tabpanel')
      assert.equal(panel.getAttribute('aria-labelledby'), tab.id)
      assert.equal(panel.hidden, tab.id !== 'compare-tab-' + active)
      if (panel.hidden) {
        assert.equal(panel.childElementCount, 0, 'no inactive content or interaction is mounted')
        assert.equal(panel.hasAttribute('tabindex'), false)
      }
    }
    assert.equal(document.querySelectorAll('.compare-stage [role="tabpanel"]:not([hidden])').length, 1)
    assert.equal(document.querySelector('.compare-stage [role="tabpanel"]:not([hidden])').tabIndex, 0)
  }
  checkPanels('nutrition')
  const nutrition = document.getElementById('compare-tab-nutrition')
  nutrition.focus()
  await act(async () => nutrition.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'End', bubbles: true })))
  await waitForUi(() => document.activeElement?.id === 'compare-tab-ingredients', 'ingredients tab receives focus after End')
  checkPanels('ingredients')
  await act(async () => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  await waitForUi(() => document.activeElement?.id === 'compare-tab-overview', 'Right Arrow wraps to overview')
  checkPanels('overview')
})

test('detail tablist supports arrow-key focus movement', async () => {
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&detail=${products[0].product_id}`)
  assert.equal(document.querySelectorAll('.site-header').length, 1, 'standalone detail retains its site header')
  assert.equal(document.querySelector('.detail-return-bar'), null)
  const overview = document.getElementById('detail-tab-overview')
  overview.focus()
  await act(async () => overview.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  await waitForUi(() => document.activeElement?.id === 'detail-tab-nutrition', 'nutrition tab receives focus after ArrowRight')
  assert.equal(document.activeElement?.id, 'detail-tab-nutrition')
  assert.equal(document.activeElement?.getAttribute('aria-selected'), 'true')
})


test('non-SWITCH overview keeps a partly populated row visible and collapses only rows empty for every product', async () => {
  const first = { ...products[0], official_targets: ['indoor'], features: [] }
  const second = { ...products[1], official_targets: [], features: [] }
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, {
    items: [{ product: first }, { product: second }],
    onClose() {},
    onRemove() {},
  })))
  await waitForUi(() => document.querySelector('.compare-stage') !== null, 'comparison rendered')

  const visibleRows = [...document.querySelectorAll('.compare-table > .compare-row')]
  const targetRow = visibleRows.find((row) => row.querySelector('.compare-row-label')?.textContent.trim() === '제품 표기 대상')
  assert.ok(targetRow)
  assert.deepEqual([...targetRow.querySelectorAll('.compare-cell')].map((cell) => (cell.querySelector(".compare-energy-number") ?? cell).textContent.trim()), ['실내묘', '—'])

  const disclosure = document.querySelector('.compare-table > .compare-overview-extra')
  assert.equal(disclosure, null, 'empty optional facts should not create a disclosure')
  assert.equal(visibleRows.some((row) => row.querySelector('.compare-row-label')?.textContent.trim() === '제품 특징'), false)
})

for (const mode of ['lookup', 'explore']) {
  test(mode + ' comparison detail labels its actual parent and returns to the same comparison tab', async () => {
    const ids = products.slice(0, 2).map((product) => product.product_id)
    const params = new URLSearchParams({ view: 'workspace', mode, q: 'Product', applied: '1', compare: ids.join(','), compareOpen: '1', compareTab: 'nutrition' })
    await renderApp('https://catfood.test/catfood_web/?' + params)
    const comparisonUrl = window.location.href
    await click('상세 보기')
    assert.equal(document.querySelectorAll('.site-header').length, 1, 'comparison detail reuses the parent site header')
    assert.ok(document.querySelector('.research-topbar .site-nav'), 'browse navigation remains available')
    assert.ok(document.querySelector('.detail-return-bar'), 'embedded detail keeps a dedicated return action')
    const back = document.querySelector('.detail-topbar button')
    assert.equal(back.textContent, '← 비교로 돌아가기')
    assert.equal(document.activeElement, back)
    const selectedProduct = new URL(window.location.href).searchParams.get('detail')
    assert.ok(ids.includes(selectedProduct))
    await traverseHistory(() => window.history.back())
    assert.ok(document.querySelector('.compare-stage'))
    assert.equal(window.location.href, comparisonUrl)
    await traverseHistory(() => window.history.forward())
    assert.ok(document.querySelector('.detail-stage'))
    assert.equal(new URL(window.location.href).searchParams.get('detail'), selectedProduct)
    await traverseHistory(() => document.querySelector('.detail-return-action').click())
    assert.equal(document.querySelector('.detail-stage'), null)
    assert.ok(document.querySelector('.compare-stage'))
    assert.equal(document.querySelector('.compare-tabs [aria-selected="true"]').textContent, '영양')
    assert.equal(document.querySelectorAll('.compare-product-head').length, 2)
    assert.equal(window.location.href, comparisonUrl)
  })
}

test('removing a product before inspecting another preserves the edited basket through both Back steps', async () => {
  const ids = products.slice(0, 3).map(product => product.product_id)
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=' + ids.join(','))
  await click('비교 보기')
  await click('영양')
  const removed = document.querySelectorAll('.compare-product-head .compare-remove')[2]
  await actWithNativeBack(() => removed.click())
  const remaining = ids.slice(0, 2).join(',')
  const action = document.querySelector('.compare-product-head .compare-detail-link')
  await act(async () => action.click())
  const detailUrl = window.location.href
  await act(async () => root.unmount())
  await renderApp(detailUrl)
  assert.ok(document.querySelector('.detail-stage'))
  await traverseHistory(() => window.history.back())
  assert.ok(document.querySelector('.compare-stage'))
  assert.equal(new URL(window.location.href).searchParams.get('compare'), remaining)
  await traverseHistory(() => window.history.back())
  assert.ok(document.querySelector('.research-results'))
  assert.equal(new URL(window.location.href).searchParams.get('compare'), remaining)
})

test('general comparison survives EXPLORE and LOOKUP roundtrip, zero lookup results, unchanged reapply, and history restoration', async () => {
  const first = products[0], second = products[1], third = products[2]
  const previousLifeStage = third.life_stage
  third.life_stage = 'senior'
  try {
    const params = new URLSearchParams({
      view: 'workspace',
      applied: '1',
      feed: '건식',
      age: 'adult',
      compare: [first.product_id, second.product_id].join(','),
    })
    await renderApp('https://catfood.test/catfood_web/?' + params)
    await waitForUi(() => document.querySelector('.switch-compare-dock') !== null, 'two-product EXPLORE comparison restored')
    assert.equal(new URL(window.location.href).searchParams.get('compare'), [first.product_id, second.product_id].join(','))
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 2\/5/)

    await click('제품 찾기')
    await waitForUi(() => document.querySelector('.lookup-input') !== null, 'LOOKUP opened from EXPLORE')
    assert.equal(new URL(window.location.href).searchParams.get('compare'), [first.product_id, second.product_id].join(','))
    assert.equal(new URL(window.location.href).searchParams.get('feed'), '건식')
    assert.equal(new URL(window.location.href).searchParams.get('age'), 'adult')
    assert.equal(new URL(window.location.href).searchParams.get('criteria'), '1')
    assert.equal(new URL(window.location.href).searchParams.get('applied'), null, 'LOOKUP keeps the applied comparison basis without pretending its condition editor is applied')
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 2\/5/)

    await inputValue(document.querySelector('.lookup-input'), third.canonical_name)
    await waitForUi(() => document.querySelector(`[data-product-id="${third.product_id}"]`) !== null, 'third product lookup result')
    await act(async () => document.querySelector(`[data-product-id="${third.product_id}"]`).click())
    await waitForUi(() => document.querySelector('.research-quick-view') !== null, 'third product quick view')
    await click('비교에 추가')
    const threeIds = [first.product_id, second.product_id, third.product_id]
    assert.equal(new URL(window.location.href).searchParams.get('compare'), threeIds.join(','))
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 3\/5/)

    await click('닫기 ×')
    await inputValue(document.querySelector('.lookup-input'), 'no-such-product-query')
    await waitForUi(() => /검색 결과가 없습니다/.test(document.querySelector('.state-message')?.textContent ?? ''), 'zero-result lookup state')
    assert.equal(document.querySelectorAll('.research-result-card').length, 0)
    assert.equal(new URL(window.location.href).searchParams.get('compare'), threeIds.join(','))
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 3\/5/)
    assert.ok([...document.querySelectorAll('.switch-compare-dock button')].some((node) => node.textContent.includes('비교 보기')))

    await click('조건으로 찾기')
    await waitForUi(() => document.querySelector('.condition-actions') !== null, 'EXPLORE condition editor reopened')
    assert.equal(document.querySelector('.switch-compare-dock'), null, 'compare dock stays hidden while editing conditions')
    assert.equal(new URL(window.location.href).searchParams.get('compare'), threeIds.join(','), 'mode re-entry keeps queued comparison in navigation state')

    await click('이 조건으로 찾기')
    await waitForUi(() => document.querySelector('.switch-compare-dock') !== null, 'unchanged EXPLORE conditions reapplied')
    assert.equal(new URL(window.location.href).searchParams.get('compare'), threeIds.join(','))
    assert.equal(new URL(window.location.href).searchParams.get('feed'), '건식')
    assert.equal(new URL(window.location.href).searchParams.get('age'), 'adult')
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 3\/5/)
    assert.equal(document.querySelector(`.research-result-card[data-product-id="${third.product_id}"]`), null, 'lookup-added senior product is not auto-treated as matching adult EXPLORE results')

    await click('조건 수정')
    await click('이 조건으로 찾기')
    await waitForUi(() => document.querySelector('.switch-compare-dock') !== null, 'same conditions reapplied from explicit editor')
    assert.equal(new URL(window.location.href).searchParams.get('compare'), threeIds.join(','))
    assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 3\/5/)

    await click('비교 보기')
    await waitForUi(() => document.querySelector('.compare-stage') !== null, 'three-product comparison opened')
    const heads = [...document.querySelectorAll('.compare-product-head')].map((node) => node.textContent)
    assert.equal(heads.length, 3)
    assert.match(heads[0], /Product 000/)
    assert.match(heads[1], /Product 001/)
    assert.match(heads[2], /Product 002/)
  } finally {
    third.life_stage = previousLifeStage
  }
})

test('detail comparison action preserves additions and removals through browser back with applied criteria', async () => {
  const [first, second] = products
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&criteria=1&feed=건식&age=adult&compare=${first.product_id}`)
  await act(async () => document.querySelector(`[data-product-id="${second.product_id}"]`).click())
  await click('상세 보기')
  await click('비교에 추가')
  assert.equal(new URL(window.location.href).searchParams.get('compare'), `${first.product_id},${second.product_id}`)
  await act(async () => { window.history.back(); await waitForUi(() => !document.querySelector('.detail-stage'), 'detail return') })
  assert.equal(new URL(window.location.href).searchParams.get('compare'), `${first.product_id},${second.product_id}`)
  assert.equal(new URL(window.location.href).searchParams.get('age'), 'adult')
  await click('상세 보기')
  await click('비교에서 제거')
  await click('돌아가기')
  await waitForUi(() => !document.querySelector('.detail-stage'), 'detail removal return')
  assert.equal(new URL(window.location.href).searchParams.get('compare'), first.product_id)
  assert.equal(new URL(window.location.href).searchParams.get('q'), 'Product')
})

test('detail comparison cap allows removal but prevents a sixth product', async () => {
  const compared = products.slice(0, 5)
  const sixth = products[5]
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=${compared.map(p => p.product_id).join(',')}&detail=${sixth.product_id}`)
  const disabled = [...document.querySelectorAll('.detail-identity-actions button')].find(node => /비교/.test(node.textContent))
  assert.equal(disabled.disabled, true)
  await click('돌아가기')
  await act(async () => document.querySelector(`[data-product-id="${compared[0].product_id}"]`).click())
  await click('상세 보기')
  assert.equal([...document.querySelectorAll('.detail-identity-actions button')].find(node => /비교/.test(node.textContent)).disabled, false)
  await click('비교에서 제거')
  await click('돌아가기')
  await waitForUi(() => !document.querySelector('.detail-stage'), 'cap removal return')
  assert.equal(new URL(window.location.href).searchParams.get('compare').split(',').length, 4)
})

test('direct product detail starts an exact current-food search without a second product search', async () => {
  sessionStorage.clear()
  const chosen = products[7]
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&detail=${chosen.product_id}`)
  assert.ok(document.title.includes(chosen.canonical_name))
  assert.equal(new URL(document.head.querySelector('link[rel="canonical"]').href).searchParams.get('detail'), chosen.product_id)
  await click('이 사료에서 후보 찾기')
  await waitForUi(() => document.querySelector('.switch-sku-list'), 'inline package selection')
  const state = app.readSwitchSession(sessionStorage)
  assert.equal(state.currentProductId, chosen.product_id)
  assert.equal(state.variantSelection.kind, 'unselected', 'representative package is not a usage selection')
  assert.equal(state.step, 'sku')
  assert.equal(document.querySelector('.detail-stage'), null)
  assert.equal(document.head.querySelector('link[rel="canonical"]'), null, 'product canonical must not remain on the current-food workspace')
  await traverseHistory(() => window.history.back())
  await waitForUi(() => document.querySelector('.detail-stage h1')?.textContent === chosen.canonical_name, 'back returns to original exact detail')
  sessionStorage.clear()
})

test('starting from another detail protects an existing search until explicit replacement', async () => {
  sessionStorage.clear()
  const original = app.createInitialSwitchSession('old', 'original-journey')
  original.currentProductId = products[0].product_id
  original.variantSelection = { kind: 'unknown', variantId: null }
  original.changeBrand = true
  original.step = 'results'
  original.appliedCriteriaKey = app.switchSelectionKey(original)
  app.writeSwitchSession(original, sessionStorage)
  const chosen = products[8]
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&detail=${chosen.product_id}`)
  await click('이 사료에서 후보 찾기')
  assert.ok(document.querySelector('dialog[open]'))
  assert.equal(app.readSwitchSession(sessionStorage).currentProductId, original.currentProductId)
  await act(async () => document.querySelector('dialog button[aria-label="닫기"]').click())
  assert.equal(document.querySelector('dialog'), null)
  assert.equal(app.readSwitchSession(sessionStorage).changeBrand, true)
  await click('이 사료에서 후보 찾기')
  await click('이 사료에서 새로 찾기')
  await waitForUi(() => document.querySelector('.switch-sku-list'), 'new exact product package choice')
  const next = app.readSwitchSession(sessionStorage)
  assert.equal(next.currentProductId, chosen.product_id)
  assert.equal(next.changeBrand, false)
  assert.equal(next.variantSelection.kind, 'unselected')
  assert.notEqual(next.restartId, original.restartId)
  sessionStorage.clear()
})

test('the same product detail resumes an existing current-food search without replacing criteria', async () => {
  sessionStorage.clear()
  const state = app.createInitialSwitchSession('', 'resume-existing')
  state.currentProductId = products[9].product_id
  state.variantSelection = { kind: 'unknown', variantId: null }
  state.keep.feedType = '건식'
  state.noChangeIntent = true
  state.step = 'results'
  state.appliedCriteriaKey = app.switchSelectionKey(state)
  app.writeSwitchSession(state, sessionStorage)
  await renderApp(`https://catfood.test/catfood_web/?view=workspace&mode=lookup&detail=${state.currentProductId}`)
  await click('이 사료에서 후보 찾기')
  await waitForUi(() => document.querySelector('.switch-results-stage'), 'same search resumes')
  const resumed = app.readSwitchSession(sessionStorage)
  assert.equal(resumed.restartId, state.restartId)
  assert.deepEqual(resumed.keep, state.keep)
  assert.deepEqual(resumed.variantSelection, state.variantSelection)
  assert.equal(document.querySelector('dialog'), null)
  sessionStorage.clear()
})

async function renderEnergyFixture(rows) {
  document.body.innerHTML = '<div id="root"></div>'
  globalThis.fetch = window.fetch = async input => {
    const url = new URL(String(input))
    return Response.json(url.pathname.endsWith('/compare_product_nutrition_scoped') ? rows : [])
  }
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, {items: rows.map(row => ({product: products.find(p => p.product_id === row.product_id)})), initialTab: 'nutrition', onClose() {}, onRemove() {}})))
  await waitForUi(() => document.querySelectorAll('.compare-state').length === 0 && document.querySelector('.compare-mobile-two-product-nutrition-table'), 'energy comparison loaded')
}
function energyFixture(index, kg, per100g) {
  return {product_id: products[index].product_id, observation_scope: 'product', market_code: null, variant_id: null, kcal_per_kg: kg, kcal_per_100g: per100g, protein_pct: 33, protein_qualifier: 'min', fat_pct: 15, fat_qualifier: 'min', fiber_pct: 2, fiber_qualifier: 'max', moisture_pct: 10, moisture_qualifier: 'max', ash_pct: null, ash_qualifier: null, additional_nutrients: [], supplemental_nutrition_fields: []}
}

test('energy bars compare actual normalized values on a common zero-based axis and keep guarantees as text', async () => {
  await renderEnergyFixture([energyFixture(0, 3485, 999), energyFixture(1, null, 422), energyFixture(2, null, null)])
  await act(async () => document.querySelector('.compare-nutrition-tools > button').click())
  const bars = [...document.querySelectorAll('.compare-energy-bar')]
  assert.equal(bars.length, 4, 'two known energy values in mobile pair and desktop; unknown has no bar')
  assert.ok(bars.every(bar => bar.getAttribute('aria-label').includes('0부터 500 kcal/100g')))
  assert.ok(bars.some(bar => bar.textContent === '' && bar.getAttribute('aria-label').includes('348.5 kcal/100g')))
  assert.ok(bars.some(bar => Math.abs(parseFloat(bar.firstElementChild.style.width) - 69.7) < 1e-9))
  assert.ok(bars.some(bar => Math.abs(parseFloat(bar.firstElementChild.style.width) - 84.4) < 1e-9))
  assert.match(document.body.textContent, /미확인/)
  assert.ok([...document.querySelectorAll('.compare-mobile-two-product-field')].filter(row => row.textContent.includes('조단백질') || row.textContent.includes('조지방')).every(row => !row.querySelector('.compare-energy-bar') && row.textContent.includes('이상')))
})

test('zero energy remains known and values above 500 expand the energy axis without clipping', async () => {
  await renderEnergyFixture([energyFixture(0, null, 0), energyFixture(1, null, 1200)])
  await act(async () => document.querySelector('.compare-nutrition-tools > button').click())
  const bars = [...document.querySelectorAll('.compare-energy-bar')]
  assert.equal(bars.length, 4)
  assert.ok(bars.every(bar => bar.getAttribute('aria-label').includes('0부터 1200 kcal/100g')))
  assert.ok(bars.some(bar => bar.firstElementChild.style.width === '0%' && bar.getAttribute('aria-label').endsWith('0 kcal/100g')))
  assert.ok(bars.some(bar => bar.firstElementChild.style.width === '100%'))
})

test('invalid kg energy cannot silently fall back to a different 100g value or create a zero bar', async () => {
  await renderEnergyFixture([energyFixture(0, -10, 422), energyFixture(1, null, null)])
  assert.equal(document.querySelectorAll('.compare-energy-bar').length, 0)
  assert.match(document.body.textContent, /-1 kcal\/100g/)
  assert.match(document.body.textContent, /미확인/)
  assert.doesNotMatch(document.body.textContent, /422 kcal\/100g/)
})

test('nutrition starts with exact values and preserves values, URL and control focus when graph format changes', async () => {
  await renderEnergyFixture([energyFixture(0, 3485, null), energyFixture(1, null, 422)])
  const toggle = document.querySelector('.compare-nutrition-tools > button')
  const values = () => [...document.querySelectorAll('.compare-energy-number')].map(node => node.textContent)
  const before = values(), url = window.location.href
  assert.equal(toggle.getAttribute('aria-pressed'), 'false')
  assert.equal(toggle.querySelector('.compare-graph-state').textContent, '끔')
  assert.equal(toggle.querySelector('.compare-graph-state').getAttribute('aria-hidden'), 'true')
  assert.equal(document.querySelectorAll('.compare-energy-bar').length, 0)
  toggle.focus()
  await act(async () => toggle.click())
  assert.equal(toggle.getAttribute('aria-pressed'), 'true')
  assert.equal(toggle.querySelector('.compare-graph-state').textContent, '켬')
  assert.equal(document.activeElement, toggle)
  assert.deepEqual(values(), before)
  assert.equal(window.location.href, url)
  await act(async () => toggle.click())
  assert.equal(toggle.querySelector('.compare-graph-state').textContent, '끔')
  assert.equal(document.querySelectorAll('.compare-energy-bar').length, 0)
  assert.deepEqual(values(), before)
})

test('reading explanation follows known min/max amounts rather than absent values or reported qualifiers', async () => {
  const row = energyFixture(0, null, 370)
  row.protein_pct = null; row.fat_pct = null; row.fiber_pct = null; row.moisture_pct = null
  row.ash_pct = 8; row.ash_qualifier = 'reported'
  await renderEnergyFixture([row, { ...row, product_id: products[1].product_id }])
  assert.equal(document.querySelectorAll('.compare-nutrition-tools details').length, 0)
  await act(async () => root.unmount()); root = null
  row.additional_nutrients = [{ nutrient_key: 'calcium', amount: 0, unit: '%', qualifier: 'min' }]
  await renderEnergyFixture([row, { ...row, product_id: products[1].product_id }])
  assert.equal(document.querySelectorAll('.compare-nutrition-tools details').length, 2)
  assert.match(document.querySelector('.compare-nutrition-tools details').textContent, /최소값.*최대값.*실제 함량 차이/)
})

test('a graph is unavailable when only missing or invalid energy is provided', async () => {
  await renderEnergyFixture([energyFixture(0, -10, 422), energyFixture(1, null, null)])
  assert.ok([...document.querySelectorAll('.compare-nutrition-tools > button')].every(button => button.disabled && button.getAttribute('aria-pressed') === 'false'))
  assert.equal(document.querySelectorAll('.compare-energy-bar').length, 0)
  assert.match(document.body.textContent, /-1 kcal\/100g/)
})

test('a pure comparison starts with overview and exposes no nutrition tools before nutrition is requested', async () => {
  document.body.innerHTML = '<div id="root"></div>'
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.CompareView, { items: products.slice(0, 2).map(product => ({ product })), onClose() {}, onRemove() {} })))
  assert.equal(document.querySelector('.compare-tabs [aria-selected="true"]').textContent, '개요')
  assert.equal(document.querySelectorAll('.compare-nutrition-tools').length, 0)
})

test('mobile guarantee help follows the displayed pair rather than a hidden third product', async () => {
  const first = energyFixture(0, null, 370), second = energyFixture(1, null, 348), third = energyFixture(2, null, 422)
  for (const row of [first, second]) {
    row.protein_qualifier = 'reported'; row.fat_qualifier = 'reported'
    row.fiber_qualifier = 'reported'; row.moisture_qualifier = 'reported'
  }
  await renderEnergyFixture([first, second, third])
  assert.ok(document.querySelector('.compare-nutrition-tools-desktop details'))
  assert.equal(document.querySelector('.compare-nutrition-tools-mobile details'), null)
  const select = document.querySelector('.compare-mobile-general-pair-picker select')
  await act(async () => {
    select.value = third.product_id
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  assert.ok(document.querySelector('.compare-nutrition-tools-mobile details'))
})

test('ingredient URL state validates vocabulary and preserves general context while excluding SWITCH', () => {
  const state = app.parseNavigationState('?view=workspace&applied=1&avoidIngredients=chicken,poultry,duck,chicken,natural_flavour')
  assert.deepEqual(state.search.ingredientAvoidTerms, ['chicken', 'duck'])
  const lookup = { ...state, mode: 'lookup', lookupQuery: 'GO!', comparisonCriteriaApplied: true }
  const restored = app.parseNavigationState(app.navigationSearch(lookup))
  assert.deepEqual(restored.search.ingredientAvoidTerms, ['chicken', 'duck'])
  assert.deepEqual(app.parseNavigationState('?view=workspace&mode=switch&avoidIngredients=chicken').search.ingredientAvoidTerms, [])
  assert.equal(app.navigationSearch({ ...state, mode: 'switch' }).includes('avoidIngredients'), false)
  assert.equal(app.navigationSearch({ ...state, screen: 'home' }), '')
})

test('ingredient criteria and manual comparison survive lookup and refresh, while changed criteria and fresh Home start reset', async () => {
  const a = products[0], b = products[1]
  const prevA = a.reviewed_not_found_ingredient_terms, prevB = b.confirmed_present_ingredient_terms
  a.reviewed_not_found_ingredient_terms = ['chicken']
  b.confirmed_present_ingredient_terms = ['chicken']
  try {
    const start = 'https://catfood.test/catfood_web/?view=workspace&applied=1&avoidIngredients=chicken'
    await renderApp(start)
    const checkAvoidanceLabel = (label, count) => {
      const criteria = document.querySelector('.criteria-bar')
      assert.equal(criteria.querySelector('.criteria-chips').textContent, label)
      assert.equal(criteria.querySelector('.criteria-expanded-values').textContent, label)
      assert.equal(criteria.querySelector('.criteria-disclosure summary').textContent, `적용된 조건 ${count}개`)
    }
    checkAvoidanceLabel('피하고 싶은 원료 · 닭', 1)
    const add = document.querySelector('.research-result-compare')
    assert.ok(add)
    await act(async () => add.click())
    await click('제품 찾기')
    await inputValue(document.querySelector('.lookup-input'), b.canonical_name)
    await act(async () => document.querySelector('.research-result-compare').click())
    await click('비교 보기')
    assert.match(document.querySelector('.compare-stage').textContent, /피하려는 원료 확인/)
    assert.match(document.querySelector('.compare-stage').textContent, /닭/)
    const compareIds = app.parseNavigationState(window.location.search).compareIds
    assert.deepEqual(compareIds, [a.product_id, b.product_id], 'manual conflicting product stays in comparison')
    const refreshed = app.parseNavigationState(window.location.search)
    assert.deepEqual(refreshed.search.ingredientAvoidTerms, ['chicken'])
    const url = window.location.href
    await act(async () => root.unmount())
    root = null
    await renderApp(url)
    assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, compareIds)
    await click('목록으로')
    await click('조건으로 찾기')
    await click('이 조건으로 찾기')
    assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, compareIds, 'same conditions preserve basket')
    await click('조건 수정')
    const section = [...document.querySelectorAll('.filter-section')].find(node => node.textContent.includes('피하고 싶은 원료'))
    await act(async () => [...section.querySelectorAll('.choice')].find(node => node.textContent === '오리').click())
    await click('이 조건으로 찾기')
    checkAvoidanceLabel('피하고 싶은 원료 · 닭 · 오리', 2)
    assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, [], 'changed conditions use existing reset policy')
    await click(document.querySelector('.site-wordmark').textContent)
    await click('조건으로 찾기')
    assert.deepEqual(app.parseNavigationState(window.location.search).search.ingredientAvoidTerms, [])
  } finally {
    a.reviewed_not_found_ingredient_terms = prevA
    b.confirmed_present_ingredient_terms = prevB
  }
})

test('brand refine URLs preserve punctuation, general context and reject stale identities only after catalog load', () => {
  const params=new URLSearchParams({view:'workspace',applied:'1'})
  for(const brand of ['Royal Canin','Brand, & + Co.','Royal Canin','   ']) params.append('brands',brand)
  const state=app.parseNavigationState('?'+params)
  assert.deepEqual(state.refine.brands,['Royal Canin','Brand, & + Co.'])
  const lookup=app.parseNavigationState(app.navigationSearch({...state,mode:'lookup',comparisonCriteriaApplied:true}))
  assert.deepEqual(lookup.refine.brands,state.refine.brands)
  assert.equal(app.navigationSearch({...state,mode:'switch'}).includes('brands'),false)
  assert.deepEqual(app.parseNavigationState('?view=workspace&mode=switch&brands=Royal+Canin').refine.brands,[])
  assert.equal(app.navigationSearch({...state,screen:'home'}),'')
  assert.deepEqual(app.sanitizeProductNavigation(state,new Set()).refine.brands,state.refine.brands)
  assert.deepEqual(app.sanitizeProductNavigation(state,new Set(),new Set(['Royal Canin'])).refine.brands,['Royal Canin'])
})

test('brand comparison context survives LOOKUP manual additions, reload and details while fresh Home removes it', async () => {
  const a=products[0],b=products[1],oldA=a.brand,oldB=b.brand
  a.brand='로얄캐닌'; b.brand='파미나'
  try {
    const start=new URL('https://catfood.test/catfood_web/?view=workspace&applied=1')
    start.searchParams.append('brands','로얄캐닌')
    await renderApp(start.href)
    await act(async () => document.querySelector('.research-result-compare').click())
    await click('제품 찾기')
    await inputValue(document.querySelector('.lookup-input'),b.canonical_name)
    await act(async () => document.querySelector('.research-result-compare').click())
    await click('비교 보기')
    assert.match(document.querySelector('.compare-stage').textContent,/브랜드 · 파미나 \(선택 로얄캐닌\)/)
    const expected=app.parseNavigationState(window.location.search)
    assert.deepEqual(expected.compareIds,[a.product_id,b.product_id])
    const url=window.location.href
    await act(async()=>root.unmount());root=null
    await renderApp(url)
    assert.deepEqual(app.parseNavigationState(window.location.search).refine.brands,['로얄캐닌'])
    await act(async () => [...document.querySelectorAll('.compare-stage button')].find(n=>n.textContent==='상세 보기 →').click())
    await waitForUi(()=>document.querySelector('.detail-return-action'),'detail opened')
    await actWithNativeBack(() => document.querySelector('.detail-return-action').click())
    await waitForUi(()=>document.querySelector('.compare-stage'),'comparison returned')
    assert.deepEqual(app.parseNavigationState(window.location.search).compareIds,expected.compareIds)
    assert.deepEqual(app.parseNavigationState(window.location.search).refine.brands,['로얄캐닌'])
    await click('목록으로');await click('조건으로 찾기');await click('이 조건으로 찾기')
    assert.deepEqual(app.parseNavigationState(window.location.search).refine.brands,['로얄캐닌'])
    assert.deepEqual(app.parseNavigationState(window.location.search).compareIds,expected.compareIds)
    await click(document.querySelector('.site-wordmark').textContent);await click('조건으로 찾기')
    assert.deepEqual(app.parseNavigationState(window.location.search).refine.brands,[])
  } finally {a.brand=oldA;b.brand=oldB}
})

test('quick view and detail return restore the document and inner list position captured before inspection', async () => {
  let y = 680
  const descriptor = Object.getOwnPropertyDescriptor(window, 'scrollY')
  const nativeScrollTo = window.scrollTo
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y })
  window.scrollTo = (options) => { y = options.top }
  try {
    await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=' + products[0].product_id)
    const card = document.querySelectorAll('.research-result-card')[9]
    const id = card.dataset.productId
    document.querySelector('.research-results-scroll').scrollTop = 91
    await act(async () => card.click())
    assert.deepEqual(window.history.state.catfoodList, { scrollTop: 91, documentScrollTop: 680, visibleCount: 120, focusId: id })
    y = 0 // A mobile quick view hides the list and clamps its document scroll.
    await click('상세 보기 →')
    assert.equal(window.history.state.catfoodDetailEntry, true)
    assert.equal(document.querySelector('.detail-return-action').textContent,'← 돌아가기 · 제품 정보')
    await click('돌아가기 · 제품 정보')
    await waitForUi(() => document.querySelector('.research-quick-view'), 'detail returned to quick view')
    assert.equal(y, 0, 'do not restore an offscreen list behind quick view')
    await click('닫기 ×')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
    assert.equal(y, 680)
    assert.equal(document.querySelector('.research-results-scroll').scrollTop, 91)
    assert.equal(document.activeElement?.dataset.productId, id)
    assert.equal(new URL(window.location.href).searchParams.get('q'), 'Product')
    assert.equal(new URL(window.location.href).searchParams.get('compare'), products[0].product_id)
  } finally {
    Object.defineProperty(window, 'scrollY', descriptor)
    window.scrollTo = nativeScrollTo
  }
})

test('comparison return uses the current list position after an older quick view was closed', async () => {
  let y = 500
  const descriptor = Object.getOwnPropertyDescriptor(window, 'scrollY')
  const nativeScrollTo = window.scrollTo
  Object.defineProperty(window, 'scrollY', { configurable: true, get: () => y })
  window.scrollTo = (options) => { y = options.top }
  try {
    await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&q=Product&compare=' + products[0].product_id)
    await act(async () => document.querySelectorAll('.research-result-card')[5].click())
    y = 0
    await click('닫기 ×')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
    assert.equal(y, 500)
    y = 900
    await click('비교 보기 →')
    y = 0
    await click('제품 목록으로')
    await waitForUi(() => document.querySelector('.research-results'), 'comparison returned to list')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })
    assert.equal(y, 900, 'comparison entry records the new list position, not the old quick view position')
    assert.equal(document.querySelector('.research-quick-view'), null)
    assert.equal(new URL(window.location.href).searchParams.get('compare'), products[0].product_id)
  } finally {
    Object.defineProperty(window, 'scrollY', descriptor)
    window.scrollTo = nativeScrollTo
  }
})

test('multiple form and age URLs sanitize and round-trip into LOOKUP while retaining legacy single links', () => {
  const state=app.parseNavigationState('?view=workspace&applied=1&feed=건식,습식,건식,bad&age=adult,senior,adult,bad&features=weight_management&energyMax=400')
  assert.deepEqual(state.search.feedType,['건식','습식'])
  assert.deepEqual(state.search.lifeStage,['adult','senior'])
  assert.equal(state.refine.energyMax,undefined,'mixed form selection cannot restore a single-form energy bound')
  const restored=app.parseNavigationState(app.navigationSearch({...state,mode:'lookup',lookupQuery:'Royal Canin'}))
  assert.deepEqual(restored.search,state.search)
  assert.equal(restored.comparisonCriteriaApplied,true)
  const old=app.parseNavigationState('?view=workspace&applied=1&feed=건식&age=adult')
  assert.deepEqual(old.search.feedType,['건식'])
  assert.deepEqual(old.search.lifeStage,['adult'])
  const none=app.parseNavigationState('?view=workspace&feed=bad&age=bad')
  assert.deepEqual(none.search.feedType,[])
  assert.deepEqual(none.search.lifeStage,[])
})


test('nutrition comparison separates available dry-matter numbers from standard rows', async () => {
  const [first, second] = products
  const basis = [{ nutrient_key: 'protein', amount: 39.4, unit: '%', qualifier: 'reported' }]
  const make = (product, standard = false) => ({
    product_id: product.product_id, market_code: 'KR', observation_scope: 'product',
    protein_pct: standard ? 30 : null, protein_qualifier: standard ? 'min' : null,
    fat_pct: null, fiber_pct: null, moisture_pct: null, ash_pct: null,
    kcal_per_kg: 3400, additional_nutrients: [], supplemental_nutrition_fields: [],
    basis_specific_nutrition_basis: standard ? null : 'dry_matter',
    basis_specific_nutrition_values: standard ? [] : basis,
  })
  root = createRoot(document.getElementById('root'))
  for (const mixed of [false, true]) {
    const rows = [make(first, mixed), make(second)]
    globalThis.fetch = window.fetch = async input => new URL(String(input)).pathname.endsWith('/compare_product_nutrition_scoped') ? Response.json(rows) : Response.json([])
    await act(async () => root.render(createElement(app.CompareView, { key: String(mixed), items: [{ product: first }, { product: second }], initialTab: 'nutrition', onClose() {}, onRemove() {} })))
    await waitForUi(() => document.querySelector('#compare-mobile-two-row-nutrition-basis-dry_matter-protein'), 'basis values rendered')
    const mobile = document.querySelector('.compare-mobile-two-product-nutrition')
    const cells = id => [...mobile.querySelector('#compare-mobile-two-row-' + id).closest('tbody').querySelectorAll('.compare-mobile-two-product-value')].map(node => node.textContent)
    assert.deepEqual(cells('nutrition-basis-dry_matter-protein'), mixed ? ['—', '39.4%'] : ['39.4%', '39.4%'])
    if (mixed) assert.deepEqual(cells('nutrition-protein'), ['30% 이상', '—'])
    else assert.equal(mobile.querySelector('#compare-mobile-two-row-nutrition-protein'), null)
    for (const key of ['fat', 'fiber', 'moisture', 'ash']) assert.equal(mobile.querySelector('#compare-mobile-two-row-nutrition-' + key), null)
    assert.match(mobile.textContent, /수분을 제외한 영양성분/)
    assert.equal(rows[1].protein_pct, null)
  }
  installFetch()
})

test('shared comparison preserves the link on missing products and lets users keep the available selections', async () => {
  const ids = products.slice(0, 2).map(product => product.product_id)
  const incoming = [...ids, 'product_unpublished']
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&compareOpen=1&compare=' + incoming.join(','))
  assert.match(document.querySelector('.state-message [role="status"]').textContent, /링크의 제품 3개 중 2개/)
  assert.equal(document.querySelector('.compare-stage'), null)
  assert.equal(document.querySelector('.switch-compare-dock'), null)
  assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, incoming)
  await click('확인되는 제품 2개만 비교하기')
  await waitForUi(() => document.querySelector('.compare-header h1')?.textContent === '제품 비교', 'available products compare')
  assert.equal(document.activeElement, document.querySelector('.compare-header h1'))
  assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, ids)
})

test('unavailable shared comparison recovers to focused search with the remaining selection', async () => {
  const id = products[0].product_id
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&compareOpen=1&compare=' + id + ',product_unpublished')
  await click('제품명으로 다시 찾기')
  assert.equal(document.activeElement, document.querySelector('.lookup-input'))
  assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, [id])
  assert.equal(app.parseNavigationState(window.location.search).compareOpen, false)
  assert.match(document.querySelector('.switch-compare-dock').textContent, /비교 1\/5/)
})

test('expanded results round-trip through navigation beyond the catalog page size', () => {
  for (const mode of ['explore', 'lookup']) {
    const search = '?view=workspace&mode=' + mode + '&applied=1'
    const fallback = mode === 'lookup' ? 120 : 40
    for (const count of [1000, 1040, 1120, Number.MAX_SAFE_INTEGER]) {
      const state = app.parseNavigationState(search + '&visible=' + count)
      assert.equal(state.visibleCount, count)
      assert.equal(app.parseNavigationState(app.navigationSearch(state)).visibleCount, count)
    }
    for (const count of ['', '0', '-100', '1.5', '1000x', '1e4', '9007199254740992']) {
      assert.equal(app.parseNavigationState(search + '&visible=' + count).visibleCount, fallback)
    }
  }
})

test('stale shared comparison links directly to each surviving product without forwarding context', async () => {
  const [first, second] = products
  const incoming = [second.product_id, 'product_unpublished', first.product_id]
  await renderApp('https://catfood.test/catfood_web/?view=workspace&mode=lookup&compareOpen=1&compare=' + incoming.join(',') + '#context')
  const links = [...document.querySelectorAll('.shared-compare-recovery-products a')]
  assert.deepEqual(links.map(link => link.textContent.trim()), [second, first].map(product => `${product.brand} · ${product.canonical_name} 상세 보기`))
  assert.deepEqual(links.map(link => [...new URL(link.href).searchParams]),
    [second, first].map(product => [['view','workspace'],['mode','lookup'],['detail',product.product_id]]))
  assert.deepEqual(links.map(link => new URL(link.href).hash), ['', ''])
  assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, incoming)
  assert.equal(document.querySelector('.switch-compare-dock'), null)
})

test('applied Explore conditions can be removed independently without clearing the comparison', async () => {
  const id = products[0].product_id
  const url = new URL('https://catfood.test/catfood_web/?view=workspace&applied=1')
  url.searchParams.set('feed', '습식')
  url.searchParams.set('brands', 'Test Brand')
  url.searchParams.set('compare', id)
  await renderApp(url.href)
  const criteria = () => document.querySelector('.criteria-bar')
  const remove = (label) => Array.from(criteria().querySelectorAll('.criteria-chips button')).find(button => button.getAttribute('aria-label') === label + ' 조건 해제')
  assert.ok(remove('습식'), 'remove the condition from the result view')
  await act(async () => { remove('습식').click(); await new Promise(resolve => window.setTimeout(resolve, 0)) })
  const first = app.parseNavigationState(window.location.search)
  assert.deepEqual(first.search.feedType, [])
  assert.deepEqual(first.refine.brands, ['Test Brand'])
  assert.deepEqual(first.compareIds, [id])
  assert.ok(document.querySelector('.research-result-card'), 'recover from the no-match filter')
  assert.equal(document.activeElement, remove('Test Brand'))
  await act(async () => { remove('Test Brand').click(); await new Promise(resolve => window.setTimeout(resolve, 0)) })
  assert.equal(criteria().querySelector('.criteria-chips button'), null)
  assert.equal(document.activeElement, criteria().querySelector(':scope > button'))
  assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, [id])
  assert.deepEqual(app.parseNavigationState(window.location.search).refine.brands, [])
  await act(async () => {
    window.history.back()
    await waitForUi(() => Boolean(remove('Test Brand')), 'restore previous applied conditions')
  })
  assert.deepEqual(app.parseNavigationState(window.location.search).refine.brands, ['Test Brand'])
  assert.deepEqual(app.parseNavigationState(window.location.search).compareIds, [id])
})
