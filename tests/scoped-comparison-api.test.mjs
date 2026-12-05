import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from './vite-ssr-test-build.mjs'

let api, temp
const nativeFetch = globalThis.fetch
before(async () => {
  await mkdir('node_modules/.cache', { recursive: true })
  temp = await mkdtemp(resolve('node_modules/.cache/scoped-api-'))
  const result = await build({ configFile: false, logLevel: 'silent',
    define: { 'import.meta.env.VITE_SUPABASE_URL': '"https://api.test"', 'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': '"test-public-key"' },
    build: { ssr: 'src/api.ts', write: false, minify: false },
  })
  const file = resolve(temp, 'api.mjs')
  await writeFile(file, result.output.find((item) => item.type === 'chunk' && item.isEntry).code)
  api = await import(pathToFileURL(file).href)
})
after(async () => { globalThis.fetch = nativeFetch; if (temp) await rm(temp, { recursive: true }) })

test('catalog packaging uses narrow metadata while selected-product variants retain full facts', async () => {
  const requests = []
  const controller = new AbortController()
  let resolveCatalog
  const catalogResponse = new Promise(resolve => { resolveCatalog = resolve })
  globalThis.fetch = async (input, init) => {
    const url = new URL(input)
    requests.push(url)
    assert.equal(init.signal.aborted, false)
    assert.equal(init.headers['Accept-Profile'], 'api')
    if (url.pathname.endsWith('/effective_product_catalog_summary')) return catalogResponse
    if (url.pathname.endsWith('/catalog_package_options')) return Response.json([
      { product_id: 'product_a', variant_id: 'variant_a', package_size_text: '85 g', package_weight_g: 85, units_per_sale: 12, sale_total_weight_g: 1020, display_rank: 1 },
      { product_id: 'product_a', variant_id: 'variant_b', package_size_text: '2 kg', package_weight_g: 2000, units_per_sale: 1, sale_total_weight_g: 2000, display_rank: 2 },
    ])
    assert.equal(url.pathname, '/rest/v1/switch_current_variant_options')
    assert.equal(init.signal, controller.signal)
    assert.equal(url.searchParams.get('product_id'), 'eq.product_a')
    assert.match(url.searchParams.get('select'), /formula_evidence_status/)
    assert.match(url.searchParams.get('select'), /confirmed_present_ingredient_terms/)
    return Response.json([{ product_id: 'product_a', variant_id: 'variant_a', formula_evidence_status: 'conflicting', confirmed_present_ingredient_terms: ['chicken'] }])
  }
  const loading = api.fetchCatalog(controller.signal)
  const loadingPackages = api.fetchCatalogPackageLabels(controller.signal)
  resolveCatalog(Response.json([{
    product_id: 'product_a', representative_package_size_text: '85 g', representative_units_per_sale: 12,
  }]))
  const catalog = await loading
  assert.deepEqual(catalog[0].available_package_labels, [])
  assert.deepEqual((await loadingPackages).get('product_a'), ['85 g × 12', '2 kg'])
  assert.equal(requests.some((url) => url.pathname.endsWith('/switch_current_variant_options')), false)
  const variants = await api.fetchProductVariants('product_a', controller.signal)
  assert.equal(variants[0].formula_evidence_status, 'conflicting')
  assert.deepEqual(variants[0].confirmed_present_ingredient_terms, ['chicken'])
  assert.equal(requests.filter((url) => url.pathname.endsWith('/switch_current_variant_options')).length, 1)
})

test('aborting catalog packaging propagates cancellation without retry or fallback', async () => {
  const requests = []
  const controller = new AbortController()
  globalThis.fetch = async (input, init) => {
    const url = new URL(input)
    requests.push(url.pathname)
    if (url.pathname.endsWith('/effective_product_catalog_summary')) return Response.json([])
    assert.equal(url.pathname, '/rest/v1/catalog_package_options')
    controller.abort()
    assert.equal(init.signal.aborted, true)
    throw new DOMException('Aborted', 'AbortError')
  }
  await assert.rejects(api.fetchCatalogPackageLabels(controller.signal), { name: 'AbortError' })
  assert.deepEqual(requests, ['/rest/v1/catalog_package_options'])
})

test('ingredient reads keep their neutral source wording on an older API', async () => {
  const selects = []
  globalThis.fetch = async input => {
    const url = new URL(input)
    if (url.pathname.endsWith('/list_product_ingredient_sources')) {
      return Response.json({ code: 'PGRST202' }, { status: 404 })
    }
    const fields = url.searchParams.get('select').split(',')
    selects.push(fields)
    if (fields.includes('is_manufacturer_source')) {
      return Response.json({ code: '42703', message: 'column is_manufacturer_source does not exist' }, { status: 400 })
    }
    return Response.json([{ product_id: 'product_a', raw_text: '어유' }])
  }
  for (const method of ['fetchCompareIngredients', 'fetchListIngredientSources']) {
    const [row] = await api[method](['product_a'])
    assert.equal(row.raw_text, '어유')
    assert.equal(row.is_manufacturer_source, undefined)
  }
  assert.deepEqual(selects.map(fields => fields.includes('is_manufacturer_source')), [true, false, true, false])
})

test('list sources scope GET batches to eighty products and use the view only when the RPC is missing', async () => {
  const ids = ['product_a,b', 'product_"quoted"', 'product_back\\slash', ...Array.from({ length: 78 }, (_, index) => 'product_' + index)]
  const controller = new AbortController()
  for (const missingRpc of [false, true]) {
    const reads = []
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      const isRpc = url.pathname.endsWith('/rpc/list_product_ingredient_sources')
      assert.equal(init.method ?? 'GET', 'GET')
      assert.equal(init.signal, controller.signal)
      assert.equal(init.headers['Accept-Profile'], 'api')
      assert.equal(url.searchParams.get('select').split(',').length, 8)
      const list = isRpc ? url.searchParams.get('p_product_ids').slice(1, -1) : url.searchParams.get('product_id').slice(4, -1)
      const batch = JSON.parse('[' + list + ']')
      assert.equal(+url.searchParams.get('limit'), batch.length)
      reads.push([isRpc, batch])
      if (isRpc && missingRpc) return Response.json({ code: 'PGRST202' }, { status: 404 })
      assert.equal(url.pathname, isRpc ? '/rest/v1/rpc/list_product_ingredient_sources' : '/rest/v1/compare_product_ingredients')
      return Response.json(batch.map(product_id => ({ product_id, raw_text: '어유', is_manufacturer_source: true })))
    }
    const rows = await api.fetchListIngredientSources([...ids, ids[0]], controller.signal)
    assert.deepEqual(rows.map(row => row.product_id), ids)
    assert.deepEqual(reads.map(([isRpc, batch]) => [isRpc, batch.length]), missingRpc ? [[true, 80], [false, 80], [false, 1]] : [[true, 80], [true, 1]])
  }

  globalThis.fetch = async input => {
    assert.ok(new URL(input).pathname.endsWith('/rpc/list_product_ingredient_sources'))
    return Response.json({ code: 'PGRST205' }, { status: 404 })
  }
  await assert.rejects(api.fetchListIngredientSources(ids), /Data API 404.*PGRST205/)
})

test('only completed, validated ingredient source batches can be retained after a later failure', async () => {
  const ids = Array.from({ length: 81 }, (_, i) => 'product_' + i)
  const complete = []
  const run = () => api.fetchListIngredientSources(ids, undefined, (batch, rows) => complete.push([batch, rows]))
  const base = { product_id: ids[0], raw_text: 'Fish Oil', market_code: 'KR', variant_id: null }
  for (const badResponse of [() => new Response('', { status: 503 }), () => Response.json([base])]) {
    complete.length = 0
    globalThis.fetch = async input => new URL(input).searchParams.get('limit') === '80' ? Response.json([base]) : badResponse()
    await assert.rejects(run(), /Data API 503|Ambiguous ingredient sources/)
    assert.deepEqual(complete, [[ids.slice(0, 80), [base]]])
  }
})

const statementTimeout = () => Response.json({
  code: '57014', message: 'canceling statement due to statement timeout',
}, { status: 500 })

test('affected catalog, package and ingredient reads retry a statement timeout once with the same scope', async () => {
  const controller = new AbortController()
  const id = 'product_a'
  const row = { product_id: id, ingredient_term_result_count: 0, confirmed_present_ingredient_terms: [], direct_evidence_ingredient_terms: [],
    flavor_associated_ingredient_terms: [], reviewed_not_found_ingredient_terms: [], insufficient_evidence_ingredient_terms: [] }
  for (const [endpoint, read] of [
    ['effective_product_catalog_summary', () => api.fetchCatalog(controller.signal)],
    ['effective_product_catalog_summary', () => api.fetchCatalogIngredientFacts([id], controller.signal)],
    ['switch_current_variant_options', () => api.fetchProductVariants(id, controller.signal)],
    ['list_product_ingredient_sources', () => api.fetchListIngredientSources([id], controller.signal)],
    ['compare_product_ingredients_scoped', () => api.fetchCompareIngredients([id], controller.signal)],
  ]) {
    const requests = []
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      if (url.pathname.endsWith('/catalog_package_options')) return Response.json([])
      assert.ok(url.pathname.endsWith('/' + endpoint))
      if (endpoint !== 'effective_product_catalog_summary' || url.searchParams.get('select').includes('ingredient_term_result_count')) {
        assert.equal(init.signal, controller.signal)
      } else {
        assert.equal(init.signal.aborted, false)
      }
      requests.push(url.href)
      return requests.length === 1 ? statementTimeout() : Response.json([row])
    }
    assert.deepEqual((await read()).map(item => item.product_id), [id])
    assert.equal(requests.length, 2)
    assert.equal(requests[1], requests[0])
  }
})

test('a repeated ingredient or package timeout surfaces the error after two attempts', async () => {
  const reads = [
    () => api.fetchCompareIngredients(['product_a']),
    () => api.fetchProductVariants('product_a'),
  ]
  for (const read of reads) {
    let calls = 0
    globalThis.fetch = async () => {
      calls++
      return statementTimeout()
    }
    await assert.rejects(read(), /Data API 500/)
    assert.equal(calls, 2)
  }
})

test('a package error unrelated to a statement timeout is returned immediately', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    return Response.json({ code: '57014', message: 'canceling statement due to user request' }, { status: 500 })
  }
  await assert.rejects(api.fetchProductVariants('product_a'), /Data API 500/)
  assert.equal(calls, 1)
})

test('leaving a timed-out ingredient or package read cancels its retry', async () => {
  const reads = [
    signal => api.fetchListIngredientSources(['product_a'], signal),
    signal => api.fetchProductVariants('product_a', signal),
  ]
  for (const read of reads) {
    const controller = new AbortController()
    let calls = 0
    globalThis.fetch = async () => {
      calls++
      setTimeout(() => controller.abort(), 25)
      return statementTimeout()
    }
    await assert.rejects(read(controller.signal), { name: 'AbortError' })
    assert.equal(calls, 1)
  }
})

for (const [resource, method, fields] of [['ingredients', 'fetchCompareIngredients', 18], ['nutrition', 'fetchCompareNutrition', 28]]) {
test(resource + ': empty selection does not make a request', async () => {
  globalThis.fetch = () => { throw new Error('unexpected request') }
  assert.deepEqual(await api[method]([]), [])
})

test(resource + ': GET scopes one, two and five products and preserves source fields', async () => {
  for (const size of [1, 2, 5]) {
    const ids = Array.from({ length: size }, (_, i) => `product_${i}`)
    const controller = new AbortController()
    globalThis.fetch = async (input, init) => {
      const url = new URL(input)
      assert.equal(url.pathname, `/rest/v1/rpc/compare_product_${resource}_scoped`)
      assert.equal(init.method ?? 'GET', 'GET')
      assert.equal(init.body, undefined)
      assert.equal(init.signal, controller.signal)
      assert.equal(init.headers['Accept-Profile'], 'api')
      assert.equal(init.headers.apikey, 'test-public-key')
      assert.equal(url.searchParams.has('product_id'), false)
      assert.deepEqual(JSON.parse(`[${url.searchParams.get('p_product_ids').slice(1, -1)}]`), ids)
      assert.equal(url.searchParams.get('select').split(',').length, fields)
      assert.equal(url.searchParams.get('limit'), '5')
      return Response.json(ids.map((id) => ({ product_id: id, ingredient_names: ['duck meal'], supplemental_full_ingredient_names: null, raw_text: 'Duck meal', observation_scope: 'formula', completeness_status: 'partial', ingredient_count: 1, protein_pct: 31, protein_qualifier: 'min', supplemental_nutrition_fields: null })))
    }
    const rows = await api[method](ids, controller.signal)
    assert.deepEqual(rows.map((row) => row.product_id), ids)
    assert.equal(rows[0].raw_text, 'Duck meal')
    assert.equal(rows[0].observation_scope, 'formula')
    assert.equal(rows[0].completeness_status, 'partial')
    if (resource === 'ingredients') assert.deepEqual(rows[0].supplemental_full_ingredient_names, [])
    else {
      assert.equal(rows[0].protein_pct, 31)
      assert.equal(rows[0].protein_qualifier, 'min')
      assert.deepEqual(rows[0].supplemental_nutrition_fields, [])
    }
  }
})

test(resource + ': IDs are quoted as array elements, not query syntax', async () => {
  const ids = ['product_a,b', 'product_"quoted"', 'product_back\\slash']
  globalThis.fetch = async (input) => {
    const value = new URL(input).searchParams.get('p_product_ids')
    assert.deepEqual(JSON.parse(`[${value.slice(1, -1)}]`), ids)
    return Response.json([])
  }
  await api[method](ids)
})

test(resource + ': other errors stay errors and retry is a new explicit call', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    const error = Response.json({ code: '57014', message: 'canceling statement due to user request' }, { status: 500 })
    return calls === 1 ? error : Response.json([])
  }
  await assert.rejects(api[method](['product_a']), /Data API 500/)
  assert.equal(calls, 1, 'no automatic retry or old-view fallback')
  assert.deepEqual(await api[method](['product_a']), [])
  assert.equal(calls, 2)
})

test(resource + ': request cancellation is propagated', async () => {
  const controller = new AbortController()
  controller.abort()
  globalThis.fetch = async (_, init) => {
    assert.equal(init.signal, controller.signal)
    throw new DOMException('Aborted', 'AbortError')
  }
  await assert.rejects(api[method](['product_a'], controller.signal), { name: 'AbortError' })
})

}

test('catalog-wide energy filtering retains its full-view read', async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(input)
    assert.equal(url.pathname, '/rest/v1/compare_product_nutrition')
    assert.equal(url.searchParams.get('limit'), '1000')
    assert.equal(url.searchParams.has('p_product_ids'), false)
    return Response.json([{ product_id: 'product_a', kcal_per_100g: 350, supplemental_nutrition_fields: [] }])
  }
  const rows = await api.fetchExploreEnergy()
  assert.equal(rows[0].kcal_per_100g, 350)
})

test('full-view energy retries only a timed-out page and keeps its request scope', async () => {
  const controller = new AbortController()
  const urls = []
  globalThis.fetch = async (input, init) => {
    const url = new URL(input)
    assert.equal(url.pathname, '/rest/v1/compare_product_nutrition')
    assert.equal(init.signal, controller.signal)
    urls.push(url.href)
    if (urls.length === 1) {
      return Response.json(Array.from({length: 1000}, (_, i) => ({ product_id: 'test-' + i, kcal_per_100g: 350 })))
    }
    if (urls.length === 2) return statementTimeout()
    return Response.json([{ product_id: 'last', kcal_per_100g: 250 }])
  }
  const rows = await api.fetchExploreEnergy(controller.signal)
  assert.equal(rows.length, 1001)
  assert.equal(rows.at(-1).product_id, 'last')
  assert.deepEqual(urls.map(url => new URL(url).searchParams.get('offset')), ['0', '1000', '1000'])
  assert.equal(urls[1], urls[2])
})

test('full-view energy gives up after one timeout retry, and never retries a different failure', async () => {
  for (const [reply, expected] of [
    [statementTimeout, 2],
    [() => Response.json({ code: '57014', message: 'canceling statement due to user request' }, { status: 500 }), 1],
    [() => new Response('Temporarily unavailable', { status: 503 }), 1],
  ]) {
    let requests = 0
    globalThis.fetch = async () => { requests++; return reply() }
    await assert.rejects(api.fetchExploreEnergy(), /Energy API (500|503)/)
    assert.equal(requests, expected)
  }
})

test('leaving the energy screen before a timeout retry prevents its second request', async () => {
  const controller = new AbortController()
  let requests = 0
  globalThis.fetch = async () => {
    requests++
    controller.abort()
    return statementTimeout()
  }
  await assert.rejects(api.fetchExploreEnergy(controller.signal), { name: 'AbortError' })
  assert.equal(requests, 1)
})


test('scoped nutrition retries a typed timeout on only the failed side and retains observation provenance', async () => {
  const controller = new AbortController()
  const seen = new Map()
  const a = 'product_current', b = 'product_candidate'
  globalThis.fetch = async (input, init) => {
    const url = new URL(input)
    assert.equal(url.pathname, '/rest/v1/rpc/compare_product_nutrition_scoped')
    assert.equal(init.signal, controller.signal)
    const key = url.searchParams.get('p_product_ids')
    const calls = seen.get(key) ?? []
    calls.push(url.href); seen.set(key, calls)
    const id = JSON.parse('[' + key.slice(1,-1) + ']')[0]
    if (id === a && calls.length === 1) return statementTimeout()
    return Response.json([{ product_id: id, variant_id: id + '_sku', market_code: id === a ? 'KR' : 'US',
      observation_scope: 'variant', is_current_resolved_formula: true, kcal_per_100g: id === a ? 370 : 350 }])
  }
  const [[current],[candidate]] = await Promise.all([
    api.fetchCompareNutrition([a], controller.signal),
    api.fetchCompareNutrition([b], controller.signal),
  ])
  assert.deepEqual([current.product_id, current.variant_id, current.market_code, current.observation_scope, current.kcal_per_100g], [a,a+'_sku','KR','variant',370])
  assert.deepEqual([candidate.product_id, candidate.variant_id, candidate.market_code, candidate.observation_scope, candidate.kcal_per_100g], [b,b+'_sku','US','variant',350])
  const [request, retry] = seen.get('{"product_current"}')
  assert.equal(request, retry)
  assert.equal(seen.get('{"product_candidate"}').length, 1)
})

test('scoped nutrition does not hide a second timeout or retry an unavailable gateway', async () => {
  for (const [reply, expected] of [[statementTimeout, 2], [() => new Response('Unavailable', {status:503}), 1]]) {
    let requests = 0
    globalThis.fetch = async () => { requests++; return reply() }
    await assert.rejects(api.fetchCompareNutrition(['product_a']), /Data API (500|503)/)
    assert.equal(requests, expected)
  }
})

test('leaving scoped nutrition before retry aborts without starting a second read', async () => {
  const controller = new AbortController()
  let requests = 0
  globalThis.fetch = async () => {
    requests++
    setTimeout(() => controller.abort(), 20)
    return statementTimeout()
  }
  await assert.rejects(api.fetchCompareNutrition(['product_a'], controller.signal), {name: 'AbortError'})
  assert.equal(requests, 1)
})

test('catalog and ingredient verification keep products beyond the public 1000-row response limit', async () => {
  const ids = Array.from({ length: 1003 }, (_, i) => 'product_' + String(i).padStart(4, '0'))
  const pages = []
  globalThis.fetch = async input => {
    const url = new URL(input)
    const facts = url.searchParams.get('select').includes('ingredient_term_result_count')
    const offset = Number(url.searchParams.get('offset') ?? 0)
    pages.push([facts, offset, url.searchParams.get('order')])
    return Response.json(ids.slice(offset, offset + 1000).map(product_id => facts ? {
      product_id, ingredient_term_result_count: 1, confirmed_present_ingredient_terms: ['chicken'],
      direct_evidence_ingredient_terms: [], flavor_associated_ingredient_terms: [],
      reviewed_not_found_ingredient_terms: [], insufficient_evidence_ingredient_terms: [],
    } : { product_id, brand: 'Same Brand', canonical_name: 'Same Name' }))
  }
  const products = await api.fetchCatalog()
  assert.deepEqual(products.map(p => p.product_id), ids)
  const rows = await api.fetchCatalogIngredientFacts(ids)
  assert.deepEqual(rows.map(r => r.product_id), ids)
  assert.deepEqual(rows.at(-1).confirmed_present_ingredient_terms, ['chicken'])
  assert.deepEqual(pages, [
    [false, 0, 'brand.asc,canonical_name.asc,product_id.asc'], [false, 1000, 'brand.asc,canonical_name.asc,product_id.asc'],
    [true, 0, 'product_id.asc'], [true, 1000, 'product_id.asc'],
  ])
})

test('a failed or overlapping later page is never published as a complete catalog or ingredient verification', async () => {
  const ids = Array.from({ length: 1000 }, (_, i) => 'product_' + String(i).padStart(4, '0'))
  const fact = product_id => ({
    product_id, ingredient_term_result_count: 0, confirmed_present_ingredient_terms: [],
    direct_evidence_ingredient_terms: [], flavor_associated_ingredient_terms: [],
    reviewed_not_found_ingredient_terms: [], insufficient_evidence_ingredient_terms: [],
  })
  for (const duplicate of [false, true]) {
    globalThis.fetch = async input => {
      const search = new URL(input).searchParams
      const facts = search.get('select').includes('ingredient_term_result_count')
      const make = facts ? fact : (product_id => ({ product_id }))
      if (search.get('offset') === '1000') return duplicate
        ? Response.json([make(ids[0])]) : new Response('unavailable', { status: 503 })
      return Response.json(ids.map(make))
    }
    await assert.rejects(api.fetchCatalog(), /Catalog API 503|Incomplete catalog response/)
    await assert.rejects(api.fetchCatalogIngredientFacts(ids), /Ingredient facts API 503|Incomplete ingredient facts response/)
  }
})
