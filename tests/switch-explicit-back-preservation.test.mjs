import { catalogProductFixture as product, chickenPackageVariantFixture as variant, packageSizeOptionFixture } from './catalog-product-fixture.mjs'
import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, test } from 'node:test'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { loadAppFixture } from './vite-ssr-test-build.mjs'
import { installReactTestDom, waitForSwitchUi as waitForUi, setNativeInputValue, clickButtonWithNativeBack as click } from './react-test-dom.mjs'
import { act, createElement } from 'react'

const BASE = 'https://catfood.test/catfood_web/'
const dom = installReactTestDom({ url: BASE, sessionStorage: true })
const { createRoot } = await import('react-dom/client')
const nativeFetch = globalThis.fetch
let app, root, temp

const current = product('product_current_back', '현재 건식 사료', {
  brand: '현재브랜드',
  feed_type: '건식',
  life_stage: 'adult',
  variant_count: 2,
  has_variants: true,
  official_targets: ['indoor'],
  features: ['digestive'],
  recipe_families: ['poultry'],
  recipe_details: ['chicken'],
  confirmed_present_ingredient_terms: ['chicken'],
  direct_evidence_ingredient_terms: ['chicken'],
})
const candidate = product('product_candidate_back', '전환 습식 사료', {
  brand: '새브랜드',
  feed_type: '습식',
  life_stage: 'adult',
  official_targets: ['indoor'],
  features: ['digestive'],
  recipe_families: ['fish'],
  recipe_details: ['salmon'],
  reviewed_not_found_ingredient_terms: ['chicken'],
})
const variants = [
  variant(current.product_id, 'variant_current_back_1', '1 kg', 1),
  variant(current.product_id, 'variant_current_back_2', '2 kg', 2),
]


before(async () => {
  await mkdir('node_modules/.cache', { recursive: true })
  temp = await mkdtemp(resolve('node_modules/.cache/catfood-switch-explicit-back-'))
  app = await loadAppFixture(temp, 'switch-explicit-back-preservation.mjs', { decisionIntake: false })
})

after(async () => {
  globalThis.fetch = nativeFetch
  dom.window.close()
  if (temp) await rm(temp, { recursive: true })
})

beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, '', `${BASE}?view=workspace&mode=switch`)
  document.body.innerHTML = '<div id="root"></div>'
  globalThis.fetch = window.fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input))
    assert.equal(url.origin, 'https://api.test')
    if (url.pathname.endsWith('/effective_product_catalog_summary')) return Response.json([current, candidate])
    if (url.pathname.endsWith('/switch_current_variant_options')) {
      const filter = url.searchParams.get('product_id')
      if (filter === `eq.${current.product_id}`) return Response.json(variants)
      return Response.json(variants.map(packageSizeOptionFixture))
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

const all = (selector) => [...document.querySelectorAll(selector)]
const exactButton = (text) => all('button').find((node) => node.textContent.trim() === text)
const skuButton = (size) => all('.switch-sku-option').find((node) => node.textContent.includes(size))

async function inputValue(element, value) {
  assert.ok(element)
  await setNativeInputValue(element, value)
}

async function renderApp() {
  root = createRoot(document.getElementById('root'))
  await act(async () => root.render(createElement(app.App)))
  await waitForUi(() => document.body.textContent.includes('제품 2개'), 'catalog settles')
}

async function chooseCurrentAndReachChange() {
  const input = document.querySelector('.switch-find-search input')
  await inputValue(input, current.canonical_name)
  await waitForUi(() => all('.switch-find-result').some((node) => node.textContent.includes(current.canonical_name)), 'current search result')
  await click(all('.switch-find-result').find((node) => node.textContent.includes(current.canonical_name)))
  await waitForUi(() => document.querySelector('.switch-sku-list') !== null, 'SKU step')
  await waitForUi(() => skuButton('1 kg'), '1 kg SKU')
  await click(skuButton('1 kg'))
  await click(exactButton('다음 →'))
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'CHANGE step')
}

function session() {
  const value = app.readSwitchSession(sessionStorage)
  assert.ok(value, 'expected SWITCH session snapshot')
  return value
}

test('returning from package selection preserves CHANGE, KEEP, ingredient avoidance and the selected package', async () => {
  await renderApp()
  await chooseCurrentAndReachChange()
  await click(exactButton('습식'))
  await click(exactButton('현재브랜드 유지'))
  await click(exactButton('실내묘'))
  assert.equal(session().keepBrand, true)
  const ingredient = document.querySelector('.switch-current-ingredients button')
  assert.ok(ingredient, 'expected current ingredient control')
  await click(ingredient)
  assert.equal(session().variantSelection.variantId, 'variant_current_back_1')
  assert.equal(session().change.feedType, '습식')
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])

  await click('← 현재 사료와 포장')
  await waitForUi(() => document.querySelector('.switch-sku-list') !== null, 'explicit back to SKU')
  assert.equal(session().variantSelection.variantId, 'variant_current_back_1')
  assert.equal(skuButton('1 kg')?.getAttribute('aria-pressed'), 'true')
  assert.match(skuButton('1 kg')?.textContent ?? '', /선택됨/)

  await click(exactButton('다음 →'))
  await waitForUi(() => document.body.textContent.includes('무엇을 바꾸고 싶나요?'), 'CHANGE re-entry')
  assert.equal(session().change.feedType, '습식')
  assert.deepEqual(session().ingredientAvoidTerms, ['chicken'])
  assert.equal(exactButton('습식')?.getAttribute('aria-pressed'), 'true')
  assert.equal(session().keepBrand, true)
  assert.equal(exactButton('현재브랜드 유지')?.getAttribute('aria-pressed'), 'true')
  assert.match(document.querySelector('.switch-ingredient-selected')?.textContent ?? '', /닭/)
  assert.deepEqual(session().keep.officialTargets, ['indoor'])
  await click(exactButton('다른 브랜드로 보기'))
  assert.equal(session().keepBrand, false, 'same-axis brand KEEP must clear')
  assert.deepEqual(session().keep.officialTargets, ['indoor'], 'unrelated KEEP must remain')
  assert.match(document.body.textContent, /브랜드 유지 조건을 해제했습니다/)

  await waitForUi(() => document.querySelector('.switch-inline-keep'), 'KEEP after conflict resolution')
  assert.equal(exactButton('현재브랜드 유지'), undefined)
  assert.equal(exactButton('실내묘')?.getAttribute('aria-pressed'), 'true')
})
