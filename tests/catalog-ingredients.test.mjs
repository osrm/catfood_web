import assert from 'node:assert/strict'
import { before, after, beforeEach, afterEach, test } from 'node:test'
import { mkdir, mkdtemp, writeFile, readFile, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from './vite-ssr-test-build.mjs'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
const dom = new JSDOM('<div id="root"></div>', {url:'https://catfood.test/'})
globalThis.window=dom.window; globalThis.document=dom.window.document; globalThis.sessionStorage=dom.window.sessionStorage
window.HTMLElement.prototype.scrollIntoView=function(){}
globalThis.IS_REACT_ACT_ENVIRONMENT=true
const {createRoot}=await import('react-dom/client')
const nativeFetch=globalThis.fetch
const hiddenIds=JSON.parse(await readFile(resolve('data/temporarily-hidden-products.json'),'utf8'))
let app,root,temp,rows,requests,factsHandler,sourceRows,sourceHandler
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

function deferred(){let resolve;const promise=new Promise(r=>{resolve=r});return {promise,resolve}}
before(async()=>{
 await mkdir(resolve('node_modules/.cache'),{recursive:true})
 temp=await mkdtemp(resolve('node_modules/.cache/catalog-facts-'))
 const result=await build({configFile:false,logLevel:'silent',define:{'import.meta.env.DEV':'false','import.meta.env.VITE_DECISION_INTAKE_ENABLED':'"false"','import.meta.env.VITE_SUPABASE_URL':'"https://api.test"','import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':'"test-key"'},build:{ssr:'tests/entry.ts',write:false,minify:false}})
 const file=resolve(temp,'entry.mjs');await writeFile(file,result.output.find(x=>x.type==='chunk'&&x.isEntry).code);app=await import(pathToFileURL(file).href)
})
after(async()=>{globalThis.fetch=nativeFetch;dom.window.close();if(temp)await rm(temp,{recursive:true})})
beforeEach(()=>{
 dom.reconfigure({url:'https://catfood.test/'});sessionStorage.clear();document.getElementById('root').replaceChildren()
 rows=[product('product_0000000000000001','Alpha',{confirmed_present_ingredient_terms:['chicken'],direct_evidence_ingredient_terms:['chicken'],ingredient_term_result_count:2}),product('product_0000000000000002','Beta',{reviewed_not_found_ingredient_terms:['chicken'],ingredient_term_result_count:2})]
 requests=[];factsHandler=async(url)=>Response.json(url.searchParams.has('product_id') ? rows.filter(row=>'eq.'+row.product_id===url.searchParams.get('product_id')) : rows)
 sourceRows=[];sourceHandler=async()=>Response.json(sourceRows)
 globalThis.fetch=window.fetch=async(input,init={})=>{
   const url=new URL(String(input));assert.equal(url.origin,'https://api.test');requests.push({url,signal:init.signal})
   if(url.pathname.endsWith('/effective_product_catalog_summary'))return url.searchParams.get('select').split(',').includes('ingredient_term_result_count')?factsHandler(url,init):Response.json(rows)
   if(url.pathname.endsWith('/list_product_ingredient_sources'))return sourceHandler(url,init)
   if(url.pathname.endsWith('/compare_product_ingredients_scoped'))return Response.json(rows.map(row=>({product_id:row.product_id,ingredient_names:['chicken','peas'],raw_text:'chicken, peas',ingredient_count:2,completeness_status:'full',declaration_scope:'product'})))
   return Response.json([])
 };root=createRoot(document.getElementById('root'))
})
afterEach(async()=>{await act(async()=>root.unmount())})
const text=()=>document.body.textContent
const facts=()=>requests.filter(x=>x.url.pathname.endsWith('/effective_product_catalog_summary') && x.url.searchParams.get('select')?.split(',').includes('ingredient_term_result_count'))
async function mount(query=''){window.history.replaceState(null,'','/'+query);await act(async()=>root.render(createElement(app.App)))}
async function click(label){const button=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(label));assert.ok(button,'missing '+label);await act(async()=>button.click())}
async function settle(p,body){await act(async()=>p.resolve(Response.json(body)))}

test('basic catalog skips detail-only statistics and keeps unfetched facts null, not empty',async()=>{
 const products=await app.fetchCatalog();const q=requests[0].url.searchParams.get('select').split(',')
 assert.equal(q.length,26)
 for(const field of ['confirmed_present_ingredient_terms','nutrition_panel_count','has_nutrition_details','market_observation_count','has_market_details','assessed_market_country_codes','current_market_country_codes','formula_match_market_country_codes']) assert.ok(!q.includes(field),field)
 assert.equal(products[0].ingredient_term_result_count,null);assert.equal(products[0].confirmed_present_ingredient_terms,null)
 assert.equal(products[0].direct_evidence_ingredient_terms,null);assert.equal(products[0].canonical_name,'Alpha');assert.equal(facts().length,0)
})

test('catalog retries a statement timeout and transport failure without changing the read scope',async()=>{
 const fallback=globalThis.fetch
 const attempts=[]
 globalThis.fetch=window.fetch=async(input,init)=>{
   if(!new URL(input).pathname.endsWith('/effective_product_catalog_summary'))return fallback(input,init)
   attempts.push(String(input))
   assert.equal(init.signal.aborted,false)
   if(attempts.length===1)return Response.json({code:'57014',message:'canceling statement due to statement timeout'},{status:500})
   if(attempts.length===2)throw new TypeError('Failed to fetch')
   return Response.json(rows)
 }
 assert.deepEqual((await app.fetchCatalog()).map(row=>row.product_id),rows.map(row=>row.product_id))
 assert.equal(attempts.length,3)
 assert.deepEqual(attempts,Array(3).fill(attempts[0]))
})

test('catalog does not retry a schema error or hide products when package options time out',async(t)=>{
 const fallback=globalThis.fetch
 let attempts=0
 globalThis.fetch=window.fetch=async(input,init)=>{
   if(!new URL(input).pathname.endsWith('/effective_product_catalog_summary'))return fallback(input,init)
   attempts+=1
   return Response.json({code:'PGRST106'},{status:406})
 }
 await assert.rejects(app.fetchCatalog(),/Catalog API 406/)
 assert.equal(attempts,1)

 const originalTimeout=AbortSignal.timeout
 t.mock.method(AbortSignal,'timeout',ms=>ms===6000
   ?AbortSignal.abort(new DOMException('Package read timed out','TimeoutError'))
   :originalTimeout.call(AbortSignal,ms))
 globalThis.fetch=window.fetch=async(input,init)=>{
   init.signal?.throwIfAborted()
   return fallback(input,init)
 }
 await assert.rejects(app.fetchCatalogPackageLabels(), { name: 'TimeoutError' })
 const products=await app.fetchCatalog()
 assert.equal(products.length,rows.length)
 assert.ok(products.every(row=>row.available_package_labels.length===0))
})

test('fact API accepts loaded empty facts but rejects missing, duplicate, foreign and malformed rows',async()=>{
 const ids=rows.map(x=>x.product_id);const loaded=await app.fetchCatalogIngredientFacts(ids);assert.equal(loaded.length,2);assert.equal('brand' in loaded[0],false)
 assert.equal(facts()[0].url.searchParams.get('select').split(',').length,7)
 for(const invalid of [[rows[0]],[rows[0],rows[0]],[rows[0],{...rows[1],product_id:'foreign'}],[rows[0],{...rows[1],reviewed_not_found_ingredient_terms:null}],[rows[0],{...rows[1],confirmed_present_ingredient_terms:['chicken',1]}]]){
   factsHandler=async()=>Response.json(invalid);await assert.rejects(app.fetchCatalogIngredientFacts(ids))
 }
})
test('HOME and pure name search do not start a fact read',async()=>{
 await mount();assert.equal(facts().length,0)
 const input=document.querySelector('.home-entry-search input');await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'Alpha');input.dispatchEvent(new window.Event('input',{bubbles:true}))})
 assert.equal(facts().length,0)
 await act(async()=>input.closest('form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true})))
 assert.match(text(),/Alpha/);assert.equal(facts().length,0)
})
test('ingredient exclusion deep link waits, then excludes confirmed products without calling pending evidence unknown',async()=>{
 const p=deferred();factsHandler=()=>p.promise
 await mount('?view=workspace&mode=explore&applied=1&feed=건식&age=adult&avoidIngredients=chicken')
 assert.equal(facts().length,1);assert.match(text(),/원료 확인 정보를 불러오는 중/);assert.doesNotMatch(text(),/검색 결과가 없습니다|원료 미확인|확인 자료에 표기 없음/)
 await settle(p,rows)
 const cards=[...document.querySelectorAll('[data-product-id]')];assert.ok(cards.some(x=>x.dataset.productId===rows[1].product_id));assert.ok(!cards.some(x=>x.dataset.productId===rows[0].product_id))
 assert.equal(facts().length,1)
})
test('an exclusion outage never relaxes a condition until the person requests it',async()=>{
 const p=deferred();factsHandler=()=>p.promise
 const shortlist=rows[1].product_id
 await mount('?view=workspace&mode=explore&applied=1&feed=건식&age=adult&avoidIngredients=chicken&compare='+shortlist)
 assert.doesNotMatch(text(),/원료 조건만 빼고 보기/)
 await act(async()=>p.resolve(Response.json({code:'fixture_outage'},{status:503})))
 assert.equal(document.querySelectorAll('.research-result-card').length,0)
 assert.match(text(),/피하려던 원료가 포함된 제품도 나올 수 있습니다/)
 assert.match(window.location.search,/avoidIngredients=chicken/)
 await click('원료 조건만 빼고 보기')
 const conditions=new URLSearchParams(window.location.search)
 assert.equal(conditions.has('avoidIngredients'),false)
 assert.equal(conditions.get('feed'),'건식')
 assert.equal(conditions.get('age'),'adult')
 assert.equal(conditions.get('compare'),shortlist)
 assert.equal(document.querySelectorAll('.research-result-card').length,2)
 assert.equal(facts().length,1,'showing other conditions does not retry or rely on missing evidence')
 assert.doesNotMatch(text(),/선택한 원료가 확인된 제품은 제외했습니다/)
})

test('detail summary retries only its product and does not mark catalog-wide facts loaded',async()=>{
 let p=deferred();factsHandler=()=>p.promise
 await mount('?view=workspace&mode=lookup&q=Alpha&detail='+rows[0].product_id)
 assert.match(text(),/Alpha/);assert.match(text(),/원료 확인 정보를 불러오는 중/);assert.doesNotMatch(text(),/직접 확인 원료/)
 await act(async()=>p.resolve(new Response('failure',{status:503})));assert.match(text(),/원료 확인 정보를 불러오지 못했습니다/);assert.match(text(),/Alpha/)
 factsHandler=async()=>Response.json([rows[0]]);const beforeRetry=requests.length;await click('다시 시도');assert.match(text(),/육류·어류/);assert.match(text(),/닭/);assert.equal(facts().length,2);assert.equal(requests.length,beforeRetry+1)
 await click('돌아가기');await click('Alpha');await click('상세 보기');assert.equal(facts().length,3)
 assert.ok(facts().every(request=>request.url.searchParams.get('product_id')==='eq.'+rows[0].product_id))
})
test('aborted catalog generation cannot apply an old ingredient response after unmount',async()=>{
 const p=deferred();factsHandler=()=>p.promise
 await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=chicken');const signal=facts()[0].signal
 await act(async()=>root.unmount());assert.equal(signal.aborted,true)
 root=createRoot(document.getElementById('root'));factsHandler=async()=>Response.json(rows)
 await mount('?view=workspace&mode=lookup&q=Alpha');await settle(p,rows);assert.match(text(),/Alpha/);assert.equal(facts().length,1)
})

test('comparison overview and nutrition skip facts; ingredients and detail reuse the completed read',async()=>{
 await mount('?view=workspace&mode=lookup&q=Alpha&compare='+rows.map(r=>r.product_id).join(',')+'&compareOpen=1')
 assert.equal(facts().length,0)
 await click('영양');assert.equal(facts().length,0)
 const p=deferred();factsHandler=()=>p.promise;await click('원재료');assert.equal(facts().length,1)
 assert.match(text(),/원료 확인 정보를 불러오는 중/);assert.match(text(),/chicken, peas/)
 await settle(p,rows);assert.match(text(),/직접 확인 원료/)
 await click('개요');await click('원재료');assert.equal(facts().length,1)
 await click('상세 보기');await click('비교로 돌아가기');assert.equal(facts().length,1)
 assert.match(window.location.search,/compare=/)
})

test('mobile name-lookup ingredient comparison exposes failed facts once and retries without losing pair or source', async()=>{
 rows=[
  product('product_0000000000000001','AATU 연어',{brand:'AATU',representative_package_size_text:'1 kg',ingredient_term_result_count:2,confirmed_present_ingredient_terms:['salmon'],direct_evidence_ingredient_terms:['salmon']}),
  product('product_0000000000000002','노르웨이 숲 어덜트',{brand:'로얄캐닌',representative_package_size_text:'2 kg',ingredient_term_result_count:4,confirmed_present_ingredient_terms:['chicken','duck','pork','turkey'],direct_evidence_ingredient_terms:['chicken','duck','pork','turkey']}),
 ]
 let failed=true
 factsHandler=async()=>failed?new Response('failed',{status:503}):Response.json(rows)
 const originalFetch=globalThis.fetch
 globalThis.fetch=window.fetch=async(input,init={})=>{
  const url=new URL(String(input))
  if(url.pathname.endsWith('/compare_product_ingredients_scoped')){
   requests.push({url,signal:init.signal})
   return Response.json(rows.map((row,index)=>({
    product_id:row.product_id,variant_id:null,observation_scope:'product',market_code:'KR',
    completeness_status:'full',raw_text:index===0?'연어, 연어 오일':'닭, 오리, 돼지, 칠면조',
    ingredient_names:index===0?['연어','연어 오일']:['닭','오리','돼지','칠면조'],ingredient_count:index===0?2:4,
    is_current_resolved_formula:false,
   })))
  }
  return originalFetch(input,init)
 }
 await mount('?view=workspace&mode=lookup&q=AATU&compare='+rows.map(row=>row.product_id).join(',')+'&compareOpen=1&compareTab=ingredients')
 const mobile=document.querySelector('.compare-ingredient-mobile-summary')
 const pair=mobile.querySelector('.compare-ingredient-pair-summary')
 assert.ok(pair)
 assert.deepEqual([...pair.querySelectorAll('.compare-ingredient-summary-values p')].map(p=>p.textContent),[],'facts must not silently become empty values')
 assert.match(pair.textContent,/AATU.*AATU 연어/s)
 assert.match(pair.textContent,/로얄캐닌.*노르웨이 숲 어덜트/s)
 assert.match(pair.textContent,/1 kg.*2 kg/s)
 assert.match(pair.textContent,/연어, 연어 오일/)
 assert.match(pair.textContent,/닭, 오리, 돼지, 칠면조/)
 assert.match(pair.textContent,/한국 판매 제품 자료 · 제품 자료/)
 assert.equal(mobile.querySelectorAll('.catalog-inline-state[role="alert"]').length,1)
 assert.equal(mobile.querySelectorAll('.catalog-inline-state button').length,1)
 assert.equal(facts().length,1)
 const beforeUrl=window.location.href
 const beforeSource=pair.querySelectorAll('.compare-ingredient-text')
 const sourceText=[...beforeSource].map(node=>node.textContent)
 const scopeText=[...pair.querySelectorAll('.compare-evidence-disclosure .compare-muted')].map(node=>node.textContent)
 assert.equal(scopeText.filter(value=>value.includes('한국 판매 제품 자료 · 제품 자료')).length,2,'both source scopes remain visible in the raw-source disclosures')
 const sourceReads=()=>requests.filter(row=>row.url.pathname.endsWith('/compare_product_ingredients_scoped')).length
 const sourceCount=sourceReads()
 failed=false
 await act(async()=>mobile.querySelector('.catalog-inline-state button').click())
 assert.equal(mobile.querySelector('.catalog-inline-state'),null,'loaded facts need no new notice')
 assert.equal(facts().length,2,'retry fetches facts once')
 assert.equal(sourceReads(),sourceCount,'retry does not reread successful source declarations')
 assert.equal(window.location.href,beforeUrl,'tab and two selected products stay in place')
 assert.equal(document.querySelector('[role="tab"][aria-selected="true"]').textContent,'원재료')
 assert.deepEqual([...pair.querySelectorAll('.compare-ingredient-text')].map(node=>node.textContent),sourceText)
 assert.deepEqual([...pair.querySelectorAll('.compare-evidence-disclosure .compare-muted')].map(node=>node.textContent),scopeText)
 const values=[...pair.querySelectorAll('.compare-ingredient-summary-values')].map(node=>node.textContent)
 assert.match(values[0],/연어/)
 assert.match(values[1],/닭.*오리.*돼지.*칠면조/)
 assert.equal(document.querySelectorAll('.compare-ingredient-mobile-summary .catalog-inline-state button').length,0)
})

test('empty ingredient summaries disappear while the actual declaration remains readable', async()=>{
 rows=rows.map(row=>({...row,direct_evidence_ingredient_terms:[],confirmed_present_ingredient_terms:[],flavor_associated_ingredient_terms:[]}))
 await mount('?view=workspace&mode=lookup&q=Alpha&compare='+rows.map(r=>r.product_id).join(',')+'&compareOpen=1&compareTab=ingredients')
 assert.doesNotMatch(text(),/확인된 값 없음/)
 assert.equal(document.querySelectorAll('.compare-ingredient-summary-values p').length,0)
 assert.equal([...document.querySelectorAll('.compare-row-label')].some(n=>/직접 확인 원료|향미 연관 원료/.test(n.textContent)),false)
 assert.match(text(),/chicken, peas/)
 const source=document.querySelector('.compare-source-layers')?.closest('details')
 assert.ok(source,'raw declaration is still available')
 source.open=true
 assert.match(source.textContent,/chicken, peas/)
})

test('mobile ingredient summary keeps full identities and only populated facts, without inferring an absence', async(t)=>{
 window.matchMedia = query => Object.assign(new window.EventTarget(), { matches: query === '(max-width: 760px)' })
 t.after(() => { delete window.matchMedia })
 await mount('?view=workspace&mode=lookup&q=Alpha&compare='+rows.map(r=>r.product_id).join(',')+'&compareOpen=1&compareTab=ingredients')
 const summary=document.querySelector('.compare-ingredient-pair-summary')
 assert.ok(summary)
 assert.match(summary.textContent,/Test BrandAlpha/)
 assert.match(summary.querySelector('.compare-ingredient-summary-values').textContent,/닭/)
 assert.match(summary.textContent,/Test BrandBeta/)
 assert.equal(summary.querySelectorAll('.compare-ingredient-summary-values')[1].querySelector('p'),null)
 assert.doesNotMatch(summary.querySelector('.compare-ingredient-summary-values').textContent,/없음|미확인|미포함|제외|원료 없음/)
 const tab = document.getElementById('compare-tab-ingredients')
 const panel = document.getElementById(tab.getAttribute('aria-controls'))
 assert.equal(panel.getAttribute('role'), 'tabpanel')
 assert.equal(panel.getAttribute('aria-labelledby'), tab.id)
 assert.ok(panel.contains(summary), 'the selected tab owns the visible mobile ingredients')
 assert.equal(document.querySelectorAll('[role="tabpanel"]:not([hidden])').length, 1)
 assert.equal(summary.closest('.compare-table-wrap'),null,'summary stays outside horizontal panning')
 assert.match(text(),/chicken, peas/)
})

test('consecutive arrow keys follow the focused comparison tab', async () => {
  await mount('?view=workspace&mode=lookup&compare=' + rows.map(row => row.product_id).join(',') + '&compareOpen=1&compareTab=ingredients')
  const ingredients = document.getElementById('compare-tab-ingredients')
  ingredients.focus()
  for (const [key, id] of [['ArrowLeft', 'nutrition'], ['ArrowRight', 'ingredients']]) {
    await act(() => {
      document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true }))
      assert.equal(document.activeElement.id, 'compare-tab-' + id)
    })
    assert.equal(document.activeElement.getAttribute('aria-selected'), 'true')
  }
})

test('quick view hides empty optional facts without hiding facts that are available', async()=>{
 await mount('?view=workspace&mode=lookup&q=Alpha')
 const first=document.querySelector('button[data-product-id]')
 assert.ok(first)
 await act(async()=>first.click())
 const quick=document.querySelector('.research-quick-view')
 assert.ok(quick)
 assert.doesNotMatch(quick.textContent,/확인된 값 없음/)
 assert.equal([...quick.querySelectorAll('dt')].some(node=>/제품 표기 대상|제품 특징|레시피 종류|주요 레시피|레시피 특성/.test(node.textContent)),false)
 assert.match(quick.textContent,/판매 규격/)
})
test('restored SWITCH current and SKU skip facts; ingredient-filtered results recover without losing selections',async()=>{
 const session=app.createInitialSwitchSession('Alpha');session.currentProductId=rows[0].product_id;session.variantSelection={kind:'unknown',variantId:null};session.step='sku';session.compareIds=[rows[1].product_id]
 app.writeSwitchSession(session,window.sessionStorage)
 await mount('?view=workspace&mode=switch');assert.equal(facts().length,0)
 await act(async()=>root.unmount());root=createRoot(document.getElementById('root'))
 session.step='results';session.ingredientAvoidTerms=['salmon'];app.writeSwitchSession(session,window.sessionStorage);factsHandler=async()=>new Response('failure',{status:503})
 await mount('?view=workspace&mode=switch');assert.match(text(),/원료 확인 정보를 불러오지 못했습니다/)
 let saved=app.readSwitchSession(window.sessionStorage);assert.equal(saved.currentProductId,rows[0].product_id);assert.equal(saved.variantSelection.kind,'unknown');assert.deepEqual(saved.compareIds,[rows[1].product_id])
 factsHandler=async()=>Response.json(rows);await click('다시 시도');assert.match(text(),/Beta/);assert.equal(facts().length,2)
 saved=app.readSwitchSession(window.sessionStorage);assert.deepEqual(saved.compareIds,[rows[1].product_id]);assert.equal(saved.step,'results')
})

test('focused SWITCH ingredient chooser keeps one retry beside the affected controls after repeated failures',async()=>{
 const session=app.createInitialSwitchSession('Alpha')
 session.currentProductId=rows[0].product_id
 session.variantSelection={kind:'unknown',variantId:null}
 session.step='change'
 session.ingredientAvoidTerms=['salmon']
 session.compareIds=[rows[1].product_id]
 app.writeSwitchSession(session,window.sessionStorage)
 window.sessionStorage.setItem('catfood.switch-review.v1',JSON.stringify({memo:'',retained:[],outcome:null,purpose:{focus:'ingredients',reason:'',positives:''}}))
 factsHandler=async()=>new Response('failure',{status:503})
 await mount('?view=workspace&mode=switch')
 const chooser=()=>document.querySelector('.switch-ingredient-selected').parentElement
 const retry=()=>chooser().querySelector('[role="alert"] button')
 assert.ok(retry(),'show the retry in the selected ingredient section')
 assert.equal(document.querySelectorAll('.catalog-inline-state[role="alert"]').length,1)
 assert.doesNotMatch(text(),/원료 확인 자료를 불러오기 전입니다/)
 assert.equal(chooser().querySelector('.switch-ingredient-search'),null)
 await act(async()=>retry().click())
 assert.ok(retry(),'an additional failure still offers recovery')
 assert.equal(facts().length,2)
 assert.match(chooser().textContent,/연어/)
 const recovered=deferred()
 factsHandler=()=>recovered.promise
 await act(async()=>retry().click())
 assert.ok(chooser().querySelector('.catalog-inline-state[role="status"]'))
 await settle(recovered,rows)
 assert.equal(facts().length,3)
 assert.equal(document.querySelector('.catalog-inline-state'),null)
 assert.match(chooser().querySelector('.switch-current-ingredients').textContent,/닭/)
 assert.deepEqual(app.readSwitchSession(window.sessionStorage).compareIds,[rows[1].product_id])
 assert.deepEqual(app.readSwitchSession(window.sessionStorage).ingredientAvoidTerms,['salmon'])
})

test('restored SWITCH basket shows a candidate excluded by newly loaded condition evidence',async()=>{
 rows[1]={...rows[1],confirmed_present_ingredient_terms:['salmon'],direct_evidence_ingredient_terms:['salmon'],reviewed_not_found_ingredient_terms:[]}
 const eligible=product('product_0000000000000003','Gamma',{ingredient_term_result_count:1,reviewed_not_found_ingredient_terms:['salmon']})
 rows.push(eligible)
 const session=app.createInitialSwitchSession('Alpha')
 session.currentProductId=rows[0].product_id
 session.variantSelection={kind:'unknown',variantId:null}
 session.step='results'
 session.ingredientAvoidTerms=['salmon']
 session.compareIds=[rows[1].product_id]
 session.compareCandidateId=rows[1].product_id
 app.writeSwitchSession(session,window.sessionStorage)
 await mount('?view=workspace&mode=switch')
 const dock=()=>document.querySelector('.switch-compare-dock')
 const compare=()=>dock().querySelector(':scope > button')
 assert.match(dock().textContent,/Beta.*현재 조건에서 제외/)
 assert.equal(compare().disabled,true,'never open a comparison with zero eligible candidates')
 assert.deepEqual(app.readSwitchSession(window.sessionStorage).compareIds,[rows[1].product_id])
 const search=document.querySelector('input[aria-label="후보 제품 검색"]')
 await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(search,'Gamma');search.dispatchEvent(new window.Event('input',{bubbles:true}))})
 const details=dock().querySelector('details');details.open=true
 const remove=details.querySelector('button[aria-label*="Beta"]')
 assert.ok(remove);remove.focus()
 await act(async()=>remove.click())
 const saved=app.readSwitchSession(window.sessionStorage)
 assert.equal(dock(),null)
 assert.deepEqual(saved.compareIds,[])
 assert.deepEqual(saved.ingredientAvoidTerms,['salmon'])
 assert.equal(search.value,'Gamma')
 assert.equal(document.activeElement.getAttribute('aria-label'),'후보 제품 검색')
})

test('SWITCH basket removes comparison candidates hidden by search without changing the search or current food', async () => {
 const first=rows[1]
 const second=product('product_0000000000000003','Gamma')
 rows.push(second)
 const session=app.createInitialSwitchSession('Alpha')
 session.currentProductId=rows[0].product_id
 session.variantSelection={kind:'unknown',variantId:null}
 session.step='results'
 session.compareIds=[first.product_id,second.product_id]
 session.compareCandidateId=first.product_id
 session.candidateQuery='검색과 일치하지 않는 이름'
 app.writeSwitchSession(session,window.sessionStorage)
 await mount('?view=workspace&mode=switch')
 const search=document.querySelector('input[aria-label="후보 제품 검색"]')
 assert.equal(document.querySelectorAll('.switch-candidate-row').length,0)
 const details=document.querySelector('.switch-compare-selection')
 details.open=true
 const remove=details.querySelector('button[aria-label*="Beta"]')
 assert.ok(remove,'a still-comparable candidate must be removable even when its result row is hidden')
 remove.focus()
 await act(async()=>remove.click())
 assert.equal(document.activeElement,details.querySelector('summary'))
 assert.equal(details.open,true,'the remaining basket stays open for editing')
 assert.equal(document.querySelector('.compare-stage'),null,'editing does not open comparison')
 const afterFirst=app.readSwitchSession(window.sessionStorage)
 assert.deepEqual(afterFirst.compareIds,[second.product_id])
 assert.equal(afterFirst.compareCandidateId,second.product_id)
 const last=details.querySelector('button[aria-label*="Gamma"]')
 last.focus()
 await act(async()=>last.click())
 const saved=app.readSwitchSession(window.sessionStorage)
 assert.deepEqual(saved.compareIds,[])
 assert.equal(document.querySelector('.switch-compare-dock'),null)
 assert.equal(document.activeElement,search)
 assert.equal(search.value,session.candidateQuery)
 assert.equal(saved.currentProductId,session.currentProductId)
 assert.deepEqual(saved.variantSelection,session.variantSelection)
})

test('name lookup carrying applied ingredient conditions stays usable without a phantom loading notice',async()=>{
 await mount('?view=workspace&mode=lookup&q=Alpha&applied=1&avoidIngredients=chicken')
 await click('Alpha');assert.match(text(),/Alpha/);assert.equal(facts().length,0);assert.doesNotMatch(text(),/원료 확인 정보를 불러오는 중/)
 await click('비교에 추가');await click('닫기');await click('비교 보기');assert.equal(facts().length,1)
})


test('product fact API filters exactly one product and rejects incomplete or unrelated results', async () => {
 const id=rows[0].product_id
 const loaded=await app.fetchProductIngredientFacts(id)
 assert.deepEqual(loaded.direct_evidence_ingredient_terms,['chicken'])
 assert.equal(facts()[0].url.searchParams.get('product_id'),'eq.'+id)
 assert.equal(facts()[0].url.searchParams.get('limit'),'1')
 for(const invalid of [[],[rows[1]],[rows[0],rows[0]],[{...rows[0],direct_evidence_ingredient_terms:null}]]){
  factsHandler=async()=>Response.json(invalid)
  await assert.rejects(app.fetchProductIngredientFacts(id))
 }
 factsHandler=async()=>Response.json([{...rows[0],ingredient_term_result_count:0,confirmed_present_ingredient_terms:[],direct_evidence_ingredient_terms:[]}])
 assert.equal((await app.fetchProductIngredientFacts(id)).ingredient_term_result_count,0)
})

test('comparison detail uses one product without starting its hidden ingredients tab global load', async () => {
 const products=await app.fetchCatalog();let globalRequests=0
 const props={items:products.map(product=>({product})),initialTab:'ingredients',onClose(){},onRemove(){},ingredientLoad:{status:'idle',onRequest(){globalRequests++},onRetry(){}}}
 await act(async()=>root.render(createElement(app.CompareView,{...props,detailProductId:rows[0].product_id})))
 assert.equal(facts().length,1)
 assert.equal(facts()[0].url.searchParams.get('product_id'),'eq.'+rows[0].product_id)
 assert.match(text(),/육류·어류/)
 assert.equal(globalRequests,0)
 await act(async()=>root.render(createElement(app.CompareView,{...props,detailProductId:null})))
 assert.equal(globalRequests,1,'the visible comparison ingredients tab still requests complete facts')
})

test('scoped detail response never substitutes for the complete exclusion read after return', async () => {
 await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=chicken&detail='+rows[1].product_id)
 assert.equal(facts().length,1)
 assert.equal(facts()[0].url.searchParams.get('product_id'),'eq.'+rows[1].product_id)
 assert.match(text(),/전체 원재료 2개 확인/)
 await click('돌아가기')
 assert.equal(facts().length,2)
 assert.equal(facts()[1].url.searchParams.get('product_id'),null)
 const cards=[...document.querySelectorAll('[data-product-id]')]
 assert.ok(cards.some(x=>x.dataset.productId===rows[1].product_id))
 assert.ok(!cards.some(x=>x.dataset.productId===rows[0].product_id))
})

test('scoped facts retry deduplicates active clicks and ignores a late previous product response', async () => {
 const products=await app.fetchCatalog(),first=deferred(),retry=deferred()
 factsHandler=()=>first.promise
 await act(async()=>root.render(createElement(app.ProductDetail,{product:products[0],onClose(){}})))
 assert.equal(facts().length,1)
 const oldSignal=facts()[0].signal
 factsHandler=async()=>new Response('failed',{status:503})
 await act(async()=>root.render(createElement(app.ProductDetail,{product:products[1],onClose(){}})))
 assert.equal(oldSignal.aborted,true)
 assert.match(text(),/원료 확인 정보를 불러오지 못했습니다/)
 factsHandler=()=>retry.promise
 const button=[...document.querySelectorAll('button')].find(x=>x.textContent==='다시 시도')
 await act(async()=>{button.click();button.click()})
 assert.equal(facts().length,3)
 await settle(first,[rows[0]])
 assert.match(text(),/Beta.*원료 확인 정보를 불러오는 중.*전체 원재료 2개 확인/s)
 assert.doesNotMatch(text(),/직접 확인 원료/)
 await settle(retry,[rows[1]])
 assert.match(text(),/Beta.*전체 원재료 2개 확인/s)
 assert.doesNotMatch(text(),/원료 확인 정보를 불러오는 중|직접 확인 원료/)
})

test('restored SWITCH detail skips global facts and retains current product and comparison session', async () => {
 const session=app.createInitialSwitchSession('Alpha')
 session.currentProductId=rows[0].product_id;session.variantSelection={kind:'unknown',variantId:null};session.step='results';session.compareIds=[rows[1].product_id];session.detailProductId=rows[1].product_id
 app.writeSwitchSession(session,window.sessionStorage)
 await mount('?view=workspace&mode=switch')
 assert.equal(facts().length,1)
 assert.equal(facts()[0].url.searchParams.get('product_id'),'eq.'+rows[1].product_id)
 const saved=app.readSwitchSession(window.sessionStorage)
 assert.equal(saved.currentProductId,rows[0].product_id)
 assert.deepEqual(saved.compareIds,[rows[1].product_id])
 assert.equal(saved.variantSelection.kind,'unknown')
})

test('restored SWITCH candidate detail does not save before the selected ingredient evidence recovers', async () => {
 const session=app.createInitialSwitchSession('Alpha')
 session.currentProductId=rows[0].product_id
 session.variantSelection={kind:'unknown',variantId:null}
 session.step='results'
 session.compareIds=[rows[1].product_id]
 session.detailProductId=rows[1].product_id
 session.ingredientAvoidTerms=['chicken']
 app.writeSwitchSession(session,window.sessionStorage)
 const recovery=deferred()
 let globalReads=0
 factsHandler=async url=>{
   if(url.searchParams.has('product_id'))return Response.json([rows[1]])
   return ++globalReads === 1 ? new Response('failed',{status:503}) : recovery.promise
 }
 await mount('?view=workspace&mode=switch')
 const area=()=>document.querySelector('.detail-review')
 const retain=()=>[...area().querySelectorAll('button')].find(b=>b.textContent==='후보로 남기기')
 assert.equal(globalReads,0,'opening detail still starts no catalog-wide check')
 assert.equal(Boolean(retain()),false,'detail must not bypass comparison evidence before retaining')
 const check=area().querySelector('.journey-retain button')
 assert.match(check.textContent,/원료 조건 확인/)
 await act(async()=>check.click())
 assert.equal(globalReads,1)
 assert.equal(Boolean(retain()),false)
 const retry=area().querySelector('.journey-retain [role="alert"] button')
 assert.ok(retry)
 await act(async()=>retry.click())
 assert.equal(Boolean(retain()),false)
 assert.ok(area().querySelector('.journey-retain [role="status"]'))
 await settle(recovery,rows)
 assert.equal(globalReads,2)
 assert.match(area().querySelector('.journey-retain').textContent,/닭.*표기 없음/)
 await act(async()=>retain().click())
 const saved=JSON.parse(window.sessionStorage.getItem('catfood.switch-review.v1'))
 assert.equal(saved.retained[0].candidate.productId,rows[1].product_id)
 assert.deepEqual(app.readSwitchSession(window.sessionStorage).compareIds,[rows[1].product_id])
 assert.deepEqual(app.readSwitchSession(window.sessionStorage).ingredientAvoidTerms,['chicken'])
})

test('restored SWITCH detail cannot retain a candidate that loaded evidence excludes', async () => {
 rows[1]={...rows[1],confirmed_present_ingredient_terms:['chicken'],direct_evidence_ingredient_terms:['chicken'],reviewed_not_found_ingredient_terms:[]}
 const session=app.createInitialSwitchSession('Alpha')
 session.currentProductId=rows[0].product_id
 session.variantSelection={kind:'unknown',variantId:null}
 session.step='results'
 session.detailProductId=rows[1].product_id
 session.ingredientAvoidTerms=['chicken']
 app.writeSwitchSession(session,window.sessionStorage)
 await mount('?view=workspace&mode=switch')
 assert.match(document.querySelector('.detail-identity h1').textContent,/Beta/)
 await click('원료 조건 확인')
 const detail=document.querySelector('.detail-stage')
 const hasAction=(label)=>[...detail.querySelectorAll('button')].some(button=>button.textContent.trim()===label)
 assert.match(detail.textContent,/현재 조건에서 제외된 제품/)
 assert.equal(hasAction('후보로 남기기'),false)
 assert.equal(hasAction('비교에 추가'),false)
 assert.equal(facts().filter(req=>!req.url.searchParams.has('product_id')).length,1)
 assert.deepEqual(app.readSwitchSession(window.sessionStorage).compareIds,[])
 assert.equal(app.readSwitchSession(window.sessionStorage).detailProductId,rows[1].product_id)
 assert.deepEqual(app.readSwitchSession(window.sessionStorage).ingredientAvoidTerms,['chicken'])
 assert.equal((JSON.parse(window.sessionStorage.getItem('catfood.switch-review.v1'))?.retained ?? []).length,0)
})

function includeHiddenProducts() {
 rows.push(...hiddenIds.map((id,index)=>product(id,`Hidden product ${index}`)))
}

test('the temporary exclusion covers exactly 18 identities without excluding products merely missing facts',async()=>{
 assert.equal(hiddenIds.length,18);assert.equal(new Set(hiddenIds).size,18)
 assert.ok(hiddenIds.every(id=>/^product_[a-f0-9]{16}$/.test(id)))
 assert.ok(!hiddenIds.includes('product_0d4af19a80b521c1'),'the now-filled Thrive product remains available')
 includeHiddenProducts()
 const catalog=await app.fetchCatalog()
 assert.deepEqual(catalog.map(p=>p.product_id),rows.slice(0,2).map(p=>p.product_id))
 assert.equal(catalog[1].has_nutrition_details,false,'missing facts alone are not a visibility rule')
})

test('global ingredient reads skip the hidden cohort and still validate every visible product',async()=>{
 includeHiddenProducts();const visible=(await app.fetchCatalog()).map(p=>p.product_id)
 assert.deepEqual((await app.fetchCatalogIngredientFacts(visible)).map(p=>p.product_id),visible)
 factsHandler=async()=>Response.json(rows.filter(p=>p.product_id!==visible[1]))
 await assert.rejects(app.fetchCatalogIngredientFacts(visible),/incomplete/)
})

test('name lookup and ingredient exclusion do not reintroduce hidden catalog rows',async()=>{
 includeHiddenProducts()
 await mount('?view=workspace&mode=lookup&q=Test%20Brand')
 assert.match(text(),/Alpha/);assert.match(text(),/Beta/);assert.doesNotMatch(text(),/Hidden product/)
 assert.equal(document.querySelectorAll('[data-product-id]').length,2)
 await act(async()=>root.unmount());root=createRoot(document.getElementById('root'))
 await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=chicken')
 assert.match(text(),/Beta/);assert.doesNotMatch(text(),/Hidden product|불러오지 못했습니다/)
 assert.ok(![...document.querySelectorAll('[data-product-id]')].some(n=>hiddenIds.includes(n.dataset.productId)))
})

test('restored detail and comparison URLs remove hidden IDs while preserving an available comparison product',async()=>{
 includeHiddenProducts();const visible=rows[0].product_id,hidden=hiddenIds[0]
 await mount('?view=workspace&mode=lookup&q=Alpha&detail='+hidden+'&compare='+hidden+','+visible+'&compareOpen=1')
 assert.doesNotMatch(text(),/Hidden product/)
 assert.ok(!window.location.search.includes(hidden))
 assert.equal(new URLSearchParams(window.location.search).get('compare'),visible)
 assert.ok(requests.every(r=>!hiddenIds.some(id=>r.url.search.includes(id))))
})

test('restored SWITCH keeps its visible current product and candidates but removes a hidden detail and candidate',async()=>{
 includeHiddenProducts();const session=app.createInitialSwitchSession('Alpha')
 session.currentProductId=rows[0].product_id;session.variantSelection={kind:'unknown',variantId:null};session.step='results'
 session.compareIds=[hiddenIds[0],rows[1].product_id];session.detailProductId=hiddenIds[0]
 app.writeSwitchSession(session,window.sessionStorage)
 await mount('?view=workspace&mode=switch')
 const saved=app.readSwitchSession(window.sessionStorage)
 assert.equal(saved.currentProductId,rows[0].product_id);assert.deepEqual(saved.compareIds,[rows[1].product_id])
 assert.equal(saved.detailProductId,null);assert.equal(saved.variantSelection.kind,'unknown')
 assert.doesNotMatch(text(),/Hidden product|불러오지 못했습니다/)
})

test('a hidden saved SWITCH current product returns to selection without requesting its details',async()=>{
 includeHiddenProducts();const session=app.createInitialSwitchSession('Hidden')
 session.currentProductId=hiddenIds[0];session.variantSelection={kind:'unknown',variantId:null};session.step='results';session.compareIds=[rows[1].product_id]
 app.writeSwitchSession(session,window.sessionStorage)
 await mount('?view=workspace&mode=switch')
 const saved=app.readSwitchSession(window.sessionStorage)
 assert.equal(saved.currentProductId,null);assert.equal(saved.step,'current')
 assert.doesNotMatch(text(),/Hidden product/)
 assert.ok(requests.every(r=>!hiddenIds.some(id=>r.url.search.includes(id))))
})

function listSource(id,raw,overrides={}){return {product_id:id,raw_text:raw,completeness_status:'full',observation_scope:'product',market_code:'KR',is_current_resolved_formula:false,...overrides}}

test('avoidance list explains generic wording without changing verdicts or prefetching sources for ordinary lookup',async()=>{
 rows=rows.map(row=>({...row,confirmed_present_ingredient_terms:row.canonical_name==='Alpha'?['salmon']:[],direct_evidence_ingredient_terms:[],reviewed_not_found_ingredient_terms:row.canonical_name==='Beta'?['salmon']:[]}))
 const unknown=product('product_0000000000000003','Gamma',{insufficient_evidence_ingredient_terms:['salmon'],ingredient_term_result_count:1})
 const generic = product('product_0000000000000004', 'Delta', {reviewed_not_found_ingredient_terms:['salmon'], ingredient_term_result_count:1})
 const derivatives = product('product_0000000000000005', 'Epsilon', {reviewed_not_found_ingredient_terms:['salmon'], ingredient_term_result_count:1})
 rows.push(unknown, generic, derivatives)
 sourceRows=[
   listSource(rows[1].product_id, 'Peas, Fish Oil, Natural Flavor'),
   listSource(unknown.product_id, '동물성 단백질원: 닭고기', {completeness_status:'summary'}),
   listSource(generic.product_id, '쌀, 어유', {is_manufacturer_source:true}),
   listSource(derivatives.product_id, 'Meat and animal derivatives, fish and fish derivatives, Natural Flavor', {market_code:null, observation_scope:'formula', is_current_resolved_formula:true, is_manufacturer_source:true}),
 ]
 await mount('?view=workspace&mode=lookup&q=Test%20Brand')
 assert.equal(requests.filter(r=>r.url.pathname.endsWith('/list_product_ingredient_sources')).length,0)
 await act(async()=>root.unmount());root=createRoot(document.getElementById('root'))
 const pendingSource=deferred()
 sourceHandler=()=>pendingSource.promise
 await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=salmon')
 const cards=[...document.querySelectorAll('.research-result-card')]
 assert.equal(cards.length,4)
 const beta=cards.find(card=>card.textContent.includes('Beta')),gamma=cards.find(card=>card.textContent.includes('Gamma'))
 assert.match(gamma.querySelector('.is-ingredient-verdict').textContent,/연어 포함 여부.*원료표 확인 중/s)
 assert.doesNotMatch(gamma.textContent,/포장 확인 필요/)
 await click('Gamma')
 assert.match(document.querySelector('.research-quick-view').textContent,/연어 포함 여부.*원료표 확인 중/s)
 await settle(pendingSource,sourceRows)
 assert.match(document.querySelector('.research-quick-view').textContent,/연어 포함 여부.*원료표 일부만 확인/s)
 await click('닫기')
 const delta=document.querySelector(`.research-result-card[data-product-id="${generic.product_id}"]`)
 assert.match(delta.textContent, /연어 포함 여부.*어유 · 어종 미표기/s)
 assert.equal(delta.closest('.result-evidence-group').getAttribute('aria-label'), '포함 여부를 판단하기 어려운 후보')
 assert.ok(delta.querySelector('.is-ingredient-verdict.is-unknown'))
 assert.equal(delta.querySelector('.ingredient-list-reason'), null)
 assert.equal(delta.textContent.match(/어유/g)?.length, 1)
 const epsilon=document.querySelector(`.research-result-card[data-product-id="${derivatives.product_id}"]`)
 assert.match(epsilon.querySelector('.is-ingredient-verdict').textContent,/연어 포함 여부.*fish and fish derivatives · 어종 미표기/s)
 assert.equal(epsilon.textContent.match(/fish and fish derivatives/g)?.length,1)
 assert.match(epsilon.querySelector('.ingredient-list-reason').textContent,/Natural Flavor — 향료 세부 구성 미표기/)
 assert.doesNotMatch(epsilon.textContent,/어유/)
 assert.equal(epsilon.closest('.result-evidence-group').getAttribute('aria-label'),'포함 여부를 판단하기 어려운 후보')
 assert.match(beta.textContent,/Fish Oil — 세부 어종 미표기/)
 assert.match(beta.textContent,/Natural Flavor — 향료 세부 구성 미표기/)
 assert.match(beta.textContent,/연어 포함 여부.*확인한 원료표에 표기 없음/s)
 assert.equal(beta.closest('.result-evidence-group').getAttribute('aria-label'), '확인한 자료에 선택 원료 표기 없음')
 assert.match(gamma.textContent,/일부 원료표 확인/)
 assert.match(gamma.textContent,/연어 포함 여부.*원료표 일부만 확인/s)
 assert.doesNotMatch(text(),/연어 없음|연어가 없다고 확인|세부 동물 종류 미표기/)
 await click('Delta')
 assert.match(document.querySelector('.research-quick-view').textContent,/연어 포함 여부.*어유 · 어종 미표기/s)
 await click('닫기')
 const sourceRequests=requests.filter(r=>r.url.pathname.endsWith('/list_product_ingredient_sources'))
 assert.equal(sourceRequests.length,1,'one batched read covers the visible list')
 assert.equal(sourceRequests[0].url.searchParams.get('select').split(',').length,8)
 assert.ok(sourceRequests[0].url.searchParams.get('select').split(',').includes('is_manufacturer_source'))
 assert.ok(!sourceRequests[0].url.search.includes(rows[0].product_id),'excluded products do not get a raw source read')
 await click('Beta');await click('비교에 추가');await click('닫기');await click('비교 보기');await click('원재료')
 const result=[...document.querySelectorAll('.compare-row')].find(node=>node.querySelector('.compare-row-label')?.textContent==='연어 확인 결과')
 assert.ok(result,'applied avoidance terms reach general comparison')
 assert.equal(result.querySelector('[data-evidence-state="reviewed-not-found"]')?.textContent,'확인한 원료표에 표기 없음')
})

test('mobile two-product avoidance rows separate verified original phrases from verdicts and preserve other evidence',async()=>{
 rows=[
   product('product_0000000000000001','Alpha',{representative_package_size_text:'85 g',reviewed_not_found_ingredient_terms:['salmon'],direct_evidence_ingredient_terms:['chicken'],confirmed_present_ingredient_terms:['chicken'],ingredient_term_result_count:2}),
   product('product_0000000000000002','Beta',{representative_package_size_text:'2 kg',insufficient_evidence_ingredient_terms:['salmon'],ingredient_term_result_count:1}),
 ]
 const normal=globalThis.fetch
 globalThis.fetch=window.fetch=async(input,init={})=>{
   const url=new URL(String(input))
   if(url.pathname.endsWith('/compare_product_ingredients_scoped'))return Response.json(rows.map((row,index)=>({...listSource(row.product_id,index?'쌀, 어유':'fish and fish derivatives, chicken',{is_manufacturer_source:index===0}),ingredient_names:index?['쌀','어유']:['fish and fish derivatives','chicken'],ingredient_count:2})))
   return normal(input,init)
 }
 await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=salmon,chicken&compare='+rows.map(row=>row.product_id).join(',')+'&compareOpen=1&compareTab=ingredients')
 const table=document.querySelector('.compare-mobile-aligned-ingredients table')
 assert.ok(table)
 const groups=[...table.querySelectorAll('tbody.compare-mobile-two-product-field')]
 const fields=groups.map(group=>group.querySelector('th').textContent)
 assert.deepEqual(fields,['연어 포함 여부','관련 원료 원문','닭 포함 여부','판매 규격'])
 const cells=group=>[...group.querySelectorAll('td')].map(td=>td.textContent)
 assert.deepEqual(cells(groups[0]),['어종 미표기','어종 미표기'])
 assert.deepEqual(cells(groups[1]),['제조사 표기fish and fish derivatives','확인한 원료표어유'])
 assert.deepEqual(cells(groups[2]),['확인됨','포장 확인 필요'])
 assert.deepEqual(cells(groups[3]),['85 g','2 kg'])
 assert.equal(table.querySelectorAll('.compare-source-layers').length,2)
 assert.equal(table.querySelectorAll('.compare-ingredient-summary-values p').length,1)
 assert.equal(table.querySelectorAll('thead th[scope="col"]').length,2)
 assert.equal(table.querySelectorAll('thead tr').length,1)
 assert.equal(table.querySelector('thead button'),null)
 assert.equal(table.tFoot,table.lastElementChild)
 assert.equal(table.tFoot.querySelectorAll('button').length,4)
 for(const cell of table.tFoot.querySelectorAll('td'))assert.ok(document.getElementById(cell.getAttribute('headers')))
 for(const group of groups)for(const cell of group.querySelectorAll('td'))for(const id of cell.getAttribute('headers').split(' '))assert.ok(document.getElementById(id))
 assert.equal(document.querySelectorAll('.compare-ingredient-wide .compare-row-label').length>0,true,'desktop original comparison remains')
})

test('a single-product ingredient link identifies the product without moving focus', async () => {
  await mount('?view=workspace&mode=lookup&compareOpen=1&compareTab=ingredients&compare=' + rows[0].product_id)
  const summary = document.querySelector('.compare-ingredient-pair-summary')
  assert.equal(document.querySelector('.compare-header h1').textContent, '담은 제품 정보')
  assert.equal(summary.getAttribute('aria-label'), 'Test Brand Alpha 원재료')
  assert.notEqual(document.activeElement, summary)
})

test('removing one of two products focuses the remaining mobile ingredient summary', async () => {
  await mount('?view=workspace&mode=lookup&compareOpen=1&compareTab=ingredients&compare=' + rows.map(row => row.product_id).join(','))
  const pair = document.querySelector('.compare-mobile-aligned-ingredients table')
  const remove = pair.querySelector('tfoot button[aria-label*="제거"]')
  remove.focus()
  await act(async () => remove.click())
  const summary = document.querySelector('.compare-ingredient-pair-summary')
  assert.equal(summary.getAttribute('aria-label'), 'Test Brand Beta 원재료')
  assert.equal(document.activeElement, summary)
  assert.equal(summary.querySelector('[data-compare-detail]').dataset.compareDetail, rows[1].product_id)
})

test('a larger basket keeps ingredient source phrases aligned with the selected mobile pair', async () => {
  const third = product('product_0000000000000003', 'Gamma', { insufficient_evidence_ingredient_terms: ['salmon'], ingredient_term_result_count: 1 })
  rows.push(third)
  const normalFetch = globalThis.fetch
  globalThis.fetch = window.fetch = async (input, init = {}) => {
    if (!new URL(String(input)).pathname.endsWith('/compare_product_ingredients_scoped')) return normalFetch(input, init)
    return Response.json([
      listSource(rows[0].product_id, 'chicken', { ingredient_names: ['chicken'] }),
      listSource(rows[1].product_id, 'rice', { ingredient_names: ['rice'] }),
      listSource(third.product_id, '쌀, 어유', { ingredient_names: ['쌀', '어유'], is_manufacturer_source: true }),
    ])
  }
  await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=salmon&compareOpen=1&compareTab=ingredients&compare=' + rows.map(row => row.product_id).join(','))
  const select = document.querySelector('.compare-mobile-general-pair-picker select')
  await act(async () => {
    select.value = third.product_id
    select.dispatchEvent(new window.Event('change', { bubbles: true }))
  })
  const table = document.querySelector('.compare-mobile-aligned-ingredients table')
  assert.ok(table)
  assert.deepEqual([...table.querySelectorAll('thead strong')].map(node => node.textContent), ['Gamma', 'Beta'])
  const sources = table.querySelector('#compare-mobile-two-row-ingredient-source-salmon').closest('tbody')
  assert.deepEqual([...sources.querySelectorAll('td')].map(node => node.textContent), ['제조사 표기어유', '—'])
  assert.deepEqual([...table.querySelectorAll('tfoot [data-compare-detail]')].map(button => button.dataset.compareDetail), [third.product_id, rows[1].product_id])
})

test('source explanation failure preserves avoidance results and retries separately from term facts',async()=>{
 sourceHandler=async()=>new Response('',{status:503})
 await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=chicken')
 assert.equal(document.querySelectorAll('.research-result-card').length,1)
 assert.match(text(),/원료표의 추가 안내를 불러오지 못했습니다/)
 assert.match(text(),/이미 불러온 원료 정보와 후보 목록은 그대로/)
 assert.match(text(),/확인한 원료표에 표기 없음/)
 assert.equal(document.querySelector('.ingredient-list-reason'),null,'failed fetch is not displayed as a missing source')
 const factReads=facts().length
 sourceRows=[listSource(rows[1].product_id,'Peas, Animal Fat')];sourceHandler=async()=>Response.json(sourceRows)
 await click('추가 확인 사항 다시 불러오기')
 assert.match(document.querySelector('.ingredient-list-reason').textContent,/Animal Fat — 세부 동물 종류 미표기/)
 assert.equal(facts().length,factReads)
 assert.equal(document.querySelectorAll('.research-result-card').length,1)
})

test('showing more products reads only new sources and keeps loaded wording during a failed read and retry',async()=>{
 rows=Array.from({length:41},(_,index)=>product(
   'product_'+String(index+1).padStart(16,'0'), '후보 '+String(index).padStart(2,'0'),
   {insufficient_evidence_ingredient_terms:['salmon'],ingredient_term_result_count:1}
 ))
 sourceRows=[listSource(rows[0].product_id,'닭, 어유',{is_manufacturer_source:true})]
 await mount('?view=workspace&mode=explore&applied=1&avoidIngredients=salmon')
 const verdict=index=>document.querySelector(`[data-product-id="${rows[index].product_id}"] .is-ingredient-verdict`)?.textContent
 const sourceReads=()=>requests.filter(r=>r.url.pathname.endsWith('/list_product_ingredient_sources'))
 assert.equal(sourceReads()[0].url.searchParams.get('limit'),'40')
 assert.match(verdict(0),/어유 · 어종 미표기/)
 assert.match(verdict(1),/포장 확인 필요/)

 const pending=deferred()
 sourceHandler=()=>pending.promise
 await click('제품 더 보기')
 assert.equal(sourceReads().length,2)
 assert.equal(sourceReads()[1].url.searchParams.get('p_product_ids'),`{"${rows[40].product_id}"}`)
 assert.match(verdict(0),/어유 · 어종 미표기/)
 assert.match(verdict(1),/포장 확인 필요/)
 assert.match(verdict(40),/원료표 확인 중/)
 await act(async()=>pending.resolve(new Response('',{status:503})))
 assert.match(verdict(0),/어유 · 어종 미표기/)
 assert.match(text(),/원료표의 추가 안내를 불러오지 못했습니다/)

 sourceHandler=async()=>Response.json([])
 await click('추가 확인 사항 다시 불러오기')
 assert.equal(sourceReads().length,3)
 assert.equal(sourceReads()[2].url.searchParams.get('p_product_ids'),sourceReads()[1].url.searchParams.get('p_product_ids'))
 assert.match(verdict(40),/포장 확인 필요/)
 assert.match(verdict(0),/어유 · 어종 미표기/)
})

test('list source cautions distinguish unresolved applicability, missing raw text and a full named source',async()=>{
 const row=listSource('product_scope','Fish Oil',{market_code:'US',observation_scope:'formula',is_current_resolved_formula:false})
 await act(async()=>root.render(createElement(app.IngredientListReason,{row})))
 assert.match(text(),/자료 적용 확인 필요.*같은 배합인지 미확인/s)
 assert.doesNotMatch(text(),/Fish Oil|세부 어종 미표기/)
 await act(async()=>root.render(createElement(app.IngredientListReason,{row:{...row,raw_text:null,market_code:'KR',observation_scope:'product'}})))
 assert.match(text(),/원료표 미확인/)
 await act(async()=>root.render(createElement(app.IngredientListReason,{row:{...row,raw_text:'fish oil (herring)',is_current_resolved_formula:true}})))
 assert.equal(document.querySelector('.ingredient-list-reason'),null,'a complete applicable source needs no routine list guidance')
})

test('overlapping package pages are not presented as a complete size search and retry starts at page one', async()=>{
 const fallback=globalThis.fetch
 const first=Array.from({length:1000},(_,index)=>({
   product_id:rows[0].product_id, variant_id:'fixture-'+index, package_size_text:'100 g',
   package_weight_g:100, units_per_sale:1, display_rank:index,
 }))
 const requested=[]
 let repaired=false
 globalThis.fetch=window.fetch=async(input,init)=>{
   const url=new URL(input)
   if(!url.pathname.endsWith('/catalog_package_options'))return fallback(input,init)
   const offset=Number(url.searchParams.get('offset'))
   requested.push(offset)
   if(offset===0)return Response.json(first)
   assert.equal(offset,1000)
   return Response.json(repaired?[{...first[0],variant_id:'only-on-page-2',package_size_text:'2 kg',package_weight_g:2000}]:[first[999]])
 }
 await mount('?view=workspace&mode=lookup&q=Alpha%202kg')
 assert.match(text(),/판매 규격을 불러오지 못했습니다/)
 assert.doesNotMatch(text(),/입력한 판매 규격을 확인하지 못했습니다/)
 assert.deepEqual(requested,[0,1000])
 repaired=true
 await click('판매 규격 다시 불러오기')
 assert.equal(document.querySelector('.research-package-match')?.textContent,'2 kg')
 assert.doesNotMatch(text(),/판매 규격을 불러오지 못했습니다/)
 assert.deepEqual(requested,[0,1000,0,1000])
})

test('package enrichment accepts loaded empty results but rejects malformed list shape or package identity',async()=>{
 const fallback=globalThis.fetch
 const valid={product_id:rows[0].product_id,variant_id:'variant-fixture',package_size_text:null,package_weight_g:null}
 for(const [body,invalid] of [[[],false],['',true],[[{...valid,variant_id:''}],true],[[{...valid,package_size_text:32}],true],[[{...valid,package_weight_g:'broken'}],true],[[valid],false]]){
   globalThis.fetch=window.fetch=async(input,init)=>new URL(input).pathname.endsWith('/catalog_package_options')?Response.json(body):fallback(input,init)
   if(invalid)await assert.rejects(app.fetchCatalogPackageLabels(),/Invalid package options/)
   else assert.equal((await app.fetchCatalogPackageLabels()).size,0)
 }
})
