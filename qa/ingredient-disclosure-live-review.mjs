import assert from 'node:assert/strict'
import { captureRestFailureDetails } from './rest-failure-details.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core')
const BASE = process.env.CANDIDATE_URL || 'http://127.0.0.1:4173/'
const OUT = process.env.OUT_DIR || 'ingredient-disclosure-live-output'
await mkdir(OUT, { recursive: true })
const products = [
  { id: 'product_5b13354ad9792881', key: 'royalcanin', expected: /어유[\s\S]*세부 어종 미표기/, scope: '한국 자료 · 제품 자료' },
  { id: 'product_2bd53155d56271cf', key: 'alleva', expected: /fish oil \(herring\) — 청어를 명시한 오일/i, scope: '국내 동일 배합 확인 자료 · 배합 자료' },
  { id: 'product_3bbce42b94471540', key: 'feline', expected: /일부 원료표 확인/, scope: '한국 자료 · 확인한 포장 기준' },
  { id: 'product_072fbf975f493006', key: 'inaba', expected: /일부 원료표 확인/, scope: '한국 자료 · 제품 자료' },
]
const report = { base: BASE, sourceSha: process.env.CANDIDATE_SHA, realPublicData: true, blockedWrites: [], errors: [], requests: [], catalogRecoveries: [], ingredientRecoveries: [], sources: {}, views: {} }
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome' })
let activePage
const responseReads = []
try {
  for (const [width, height] of [[390, 844], [1440, 1000]]) {
    const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' })
    const page = await context.newPage()
    activePage = page
    page.on('pageerror', e => report.errors.push(String(e)))
    page.on('response', res => {
      if (!res.url().includes('/rest/v1/')) return
      const url = new URL(res.url())
      const request = { width, path: url.pathname, status: res.status() }
      report.requests.push(request)
      if (request.status >= 400) {
        responseReads.push(captureRestFailureDetails(res, request))
      } else if (url.pathname.endsWith('/compare_product_ingredients_scoped')) {
        responseReads.push(res.json().then(rows => {
          for (const row of rows) report.sources[row.product_id] = row
        }).catch(() => {}))
      }
    })
    await page.route('**/*', async route => {
      const req = route.request(), url = req.url()
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method()) || /functions\/v1|analytics|telemetry|search-runs|considerations/.test(url)) {
        report.blockedWrites.push({ method: req.method(), url }); return route.abort()
      }
      if (url.startsWith(BASE) || url.startsWith('https://gnosbstdatkytsyxuapt.supabase.co/rest/v1/') || url.startsWith('https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/') || req.resourceType() === 'image') return route.continue()
      return route.abort()
    })
    async function capture(key, selector) {
      await page.evaluate(() => document.fonts.ready)
      await page.locator(selector).first().waitFor()
      await page.locator(selector).first().evaluate(el => el.scrollIntoView({ block: 'start' }))
      await page.locator(selector).first().evaluate(async root => {
        await Promise.all([...root.querySelectorAll('img')].map(img => img.decode().catch(() => {})))
      })
      const geometry = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }))
      assert.ok(geometry.documentWidth <= width + 1, key + ': page overflow')
      report.views[width + '-' + key] = { geometry, text: (await page.locator(selector).first().innerText()).slice(0, 9000) }
      await page.screenshot({ path: `${OUT}/${width}-${key}.png`, fullPage: true })
    }
    async function waitForDisclosure(view) {
      const evidence = page.getByRole('group', { name: '원료 정보 확인 범위' }).filter({ visible: true })
      const catalogFailure = page.getByRole('alert').filter({ hasText: '제품 데이터를 불러오지 못했습니다.' }).getByRole('button', { name: '다시 시도', exact: true }).filter({ visible: true })
      const detailIngredientFailure = page.getByRole('alert').filter({ has: page.getByText('원재료 정보를 불러오지 못했습니다.', { exact: true }) })
      const quickIngredientFailure = page.locator('.ingredient-composition-inspector').filter({ hasText: '원재료를 불러오지 못했습니다.' })
      const ingredientFailure = detailIngredientFailure.or(quickIngredientFailure).getByRole('button', { name: '다시 시도', exact: true }).filter({ visible: true })
      const disclosureOrSourceFailure = evidence.or(ingredientFailure)
      await disclosureOrSourceFailure.or(catalogFailure).first().waitFor({ timeout: 45000 })
      if (await catalogFailure.isVisible()) {
        // Exercise the actual user recovery once; keep the exact deep link and later assertions.
        report.catalogRecoveries.push({ width, view })
        await catalogFailure.click()
        await disclosureOrSourceFailure.first().waitFor({ timeout: 45000 })
      }
      if (await ingredientFailure.isVisible()) {
        report.ingredientRecoveries.push({ width, view })
        await ingredientFailure.click()
      }
      await evidence.waitFor({ timeout: 45000 })
    }
    for (const product of products) {
      await page.goto(`${BASE}?view=workspace&mode=lookup&detail=${product.id}&detailTab=ingredients`, { waitUntil: 'domcontentloaded' })
      await waitForDisclosure(product.key + '-detail')
      assert.match(await page.locator('.ingredient-disclosure').innerText(), product.expected)
      assert.equal(await page.locator('.ingredient-disclosure .ingredient-source-scope strong').innerText(), product.scope)
      if (product.key === 'royalcanin' || product.key === 'alleva') {
        assert.match(await page.locator('.ingredient-disclosure > :first-child').innerText(), product.expected)
        const help = page.locator('.ingredient-disclosure-help')
        await help.locator('summary').click()
        assert.match(await help.locator('.ingredient-disclosure-note').first().innerText(), /한국 확인|같은 배합으로 확인/)
        await help.locator('summary').click()
      }
      await capture(product.key + '-detail', '.detail-document')
      if (product.key === 'feline') {
        // A source heading explicitly naming chicken must not claim the species was omitted.
        assert.doesNotMatch(await page.locator('.ingredient-disclosure').innerText(), /세부 동물 종류 미표기/)
      }
    }
    await page.goto(`${BASE}?view=workspace&mode=lookup&q=${encodeURIComponent('로얄캐닌')}&selected=${products[0].id}`, { waitUntil: 'domcontentloaded' })
    await waitForDisclosure('quick-view')
    assert.match(await page.locator('.ingredient-disclosure').innerText(), /세부 어종 미표기/)
    assert.equal(await page.locator('.ingredient-disclosure .ingredient-source-scope strong').innerText(), products[0].scope)
    await capture('quick-view', '.ingredient-composition-inspector')
    await page.goto(`${BASE}?view=workspace&mode=lookup&compare=${products[0].id},${products[1].id}&compareOpen=1&compareTab=ingredients`, { waitUntil: 'domcontentloaded' })
    if (width === 390) {
      const header = page.locator('.compare-mobile-aligned-ingredients:visible thead')
      await header.scrollIntoViewIfNeeded()
      for (const name of await header.locator('th strong').all()) {
        assert.ok(await name.evaluate(node => {
          const box = node.getBoundingClientRect()
          return node.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
        }), 'each product name is painted above its ingredient column')
      }
      const columns = page.locator('.compare-mobile-aligned-ingredients:visible tbody td').filter({ has: page.getByText('세부 원료 표시', { exact: true }) })
      for (let index = 0; index < 2; index++) {
        await columns.nth(index).getByText('세부 원료 표시', { exact: true }).click()
      }
    }
    await page.getByText(/어유.*세부 어종 미표기/).filter({ visible: true }).first().waitFor({ timeout: 45000 })
    assert.equal(await page.locator('.compare-stage .ingredient-source-scope').filter({ visible: true }).count(), 0)
    const sources = page.locator('.compare-stage .compare-evidence-disclosure').filter({ visible: true })
    assert.equal(await sources.count(), 2)
    for (const details of await sources.all()) {
      assert.equal(await details.getAttribute('open'), null)
      await details.locator('summary').click()
    }
    assert.match(await sources.nth(0).innerText(), /한국 판매 제품 자료/)
    assert.match(await sources.nth(1).innerText(), /같은 배합으로 확인된 제품 자료/)
    assert.equal(await page.locator('.comparison-highlights').count(), 0, 'ingredients uses the primary comparison')
    assert.match(await page.locator('.compare-stage').innerText(), /fish oil \(herring\)/i)
    assert.match(await page.locator('.compare-stage').innerText(), /청어를 명시한 오일/)
    await capture('compare', '.compare-stage')
    await page.getByRole('tab', { name: '개요', exact: true }).click()
    const highlights = page.locator('.comparison-highlights').filter({ visible: true })
    await highlights.getByRole('heading', { name: '제품 비교 요약' }).waitFor()
    const paired = highlights.locator('.highlight-paired-table').first()
    const productHeads = paired.locator('thead th[data-product-id]')
    assert.deepEqual(await productHeads.evaluateAll(nodes => nodes.map(node => node.dataset.productId)), [products[0].id, products[1].id])
    assert.match(await productHeads.nth(0).innerText(), /로얄캐닌/)
    assert.match(await productHeads.nth(1).innerText(), /Alleva/)
    const brandRow = highlights.locator('.highlight-paired-table tbody tr').filter({ has: page.getByRole('rowheader', { name: '브랜드', exact: true, includeHidden: true }) }).first()
    assert.deepEqual(await brandRow.locator('td').allTextContents(), ['로얄캐닌', 'Alleva'], 'brand values stay in their product columns')
    assert.doesNotMatch(await highlights.innerText(), /사료 형태: 건식 → 건식/)
    await capture('compare-overview', '.compare-stage')
    if (width === 390) {
      await page.goto(`${BASE}?view=workspace&mode=lookup&compare=${products.slice(0, 3).map(product => product.id).join(',')}&compareOpen=1&compareTab=overview`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('combobox', { name: '표시 제품 1 선택' }).selectOption(products[2].id)
      const reference = highlights.locator('.highlight-cards article').first().getByRole('heading')
      assert.match(await reference.innerText(), /Feline Natural/)
      assert.doesNotMatch(await reference.innerText(), /로얄캐닌/)
      await capture('compare-pair-changed', '.compare-stage')
    }
    await context.close()
  }
  await Promise.all(responseReads)
  assert.deepEqual(report.errors, [])
  assert.deepEqual(report.blockedWrites, [])
} catch (error) {
  report.failure = String(error)
  if (activePage && !activePage.isClosed()) {
    report.failureText = await activePage.locator('body').innerText()
    await activePage.screenshot({ path: `${OUT}/failure.png`, fullPage: true })
  }
  throw error
} finally {
  await Promise.all(responseReads)
  await browser.close()
  await writeFile(`${OUT}/report.json`, JSON.stringify(report, null, 2))
}
console.log(`Live public-data disclosure QA passed: ${Object.keys(report.views).length} views`)

