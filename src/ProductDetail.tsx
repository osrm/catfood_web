import { packageCountConflicts, variantSaleLabel, variantSizeLabel } from './package-evidence'
import { IngredientCompositionValue } from './IngredientComposition'
import { ingredientComposition } from './ingredient-composition'
import { ingredientDisclosureSummary, ingredientSourceScope } from './ingredient-disclosure'
import IngredientDisclosure from './IngredientDisclosure'
import IngredientQuestionsButton from './IngredientQuestions'
import { CatalogIngredientNotice, type CatalogIngredientLoad } from './catalog-ingredients'
import { nutritionInterpretationNote, type NutritionField } from './nutrition-reading'
import PublicLinkCopy from './PublicLinkCopy'
import { publicProductUrl, setProductMetadata } from './product-metadata'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  fetchCompareIngredients,
  fetchProductIngredientFacts,
  fetchCompareNutrition,
  fetchProductManufacturing,
  fetchProductManufacturingScope,
  fetchProductMarkets,
  fetchProductVariants,
  type AdditionalNutrient,
  type CatalogProduct,
  type CatalogIngredientFacts,
  type CompareIngredients,
  type CompareNutrition,
  type ProductManufacturingDetail,
  type ProductManufacturingScopeDetail,
  type ProductMarketDetail,
  type ProductVariant,
} from './api'
import SiteHeader, { type BrowseMode } from './SiteHeader'
import type { DetailTab } from './navigation-state'

export type SwitchDetailNavigation = {
  onHome: () => void
  onModeChange: (mode: Exclude<BrowseMode, 'switch'>) => void
  onRestart: () => void
}

type DetailResource = 'facts' | 'variants' | 'nutrition' | 'ingredients' | 'manufacturing' | 'markets'

const TABS: Array<[DetailTab, string]> = [
  ['overview', '개요'],
  ['nutrition', '영양'],
  ['ingredients', '원재료'],
  ['context', '제조 · 유통'],
]
const INITIAL_LOADING: Record<DetailResource, boolean> = { facts: true, variants: true, nutrition: true, ingredients: true, manufacturing: true, markets: true }
const INITIAL_ERRORS: Record<DetailResource, string | null> = { facts: null, variants: null, nutrition: null, ingredients: null, manufacturing: null, markets: null }
const TAB_RESOURCES: Record<DetailTab, DetailResource[]> = {
  overview: ['facts', 'variants', 'nutrition', 'ingredients'],
  nutrition: ['variants', 'nutrition'],
  ingredients: ['facts', 'variants', 'ingredients'],
  context: ['variants', 'manufacturing', 'markets'],
}
const LIFE_STAGE_LABELS: Record<string, string> = { kitten: '키튼', adult: '성묘', senior: '시니어', all_life_stages: '전연령', gestation_lactation_and_kitten: '임신·수유·키튼' }
const TARGET_LABELS: Record<string, string> = { indoor: '실내묘', sterilized: '중성화묘' }
const FEATURE_LABELS: Record<string, string> = { weight_management: '체중 관리', stool: '변 상태', hairball: '헤어볼', digestive: '소화', urinary: '요로', skin_coat: '피부·피모', dental: '덴탈' }
const RECIPE_LABELS: Record<string, string> = {
  carp: '잉어', crab: '게', duck_liver: '오리 간', pollock: '폴락', rockfish: '볼락류', sole: '가자미류(Sole)', squid: '오징어',
  eel: '장어', possum: '주머니쥐', veal: '송아지', beef_heart: '소 심장', lamb_heart: '양 심장', scallop: '가리비',
  poultry: '가금류', poultry_unspecified: '가금류(종류 미상)', meat: '육류', fish: '생선', chicken: '닭',
  duck: '오리', turkey: '칠면조', goose: '거위', quail: '메추리', beef: '소', lamb: '양', goat: '염소',
  boar: '멧돼지', rabbit: '토끼', salmon: '연어', tuna: '참치', herring: '청어', mackerel: '고등어',
  trout: '송어', cod: '대구', sardine: '정어리', anchovy: '멸치', menhaden: '멘헤이든', whitefish: '흰살생선',
  pork: '돼지', venison: '사슴', egg: '계란', beef_liver: '소 간', bonito: '보니토(Bonito)', bream: '도미류(Bream)',
  cheese: '치즈', chicken_liver: '닭 간', coconut_oil: '코코넛오일', green_mussel: '초록홍합', haddock: '해덕대구',
  hoki: '호키', kahawai: 'Kahawai', mussel: '홍합류', mutton: '양고기(Mutton)', pheasant: '꿩',
  poultry_hearts: '가금류 심장', poultry_liver: '가금류 간', pumpkin: '호박', rice: '쌀', rooster: '수탉',
  sea_bass: '농어류(Sea bass)', sea_bream: '도미류(Sea bream)', shirasu: '치어(Shirasu)', shrimp: '새우',
  skipjack_tuna: '가다랑어(Skipjack tuna)', southern_blue_whiting: '남방청대구', tuna_roe: '참치알', wallaby: '왈라비',
  wild_boar: '야생 멧돼지',
}
const COUNTRY_LABELS: Record<string, string> = { KR: '한국', US: '미국', CA: '캐나다', GB: '영국', AU: '호주', NZ: '뉴질랜드', NL: '네덜란드', TH: '태국', DE: '독일', FR: '프랑스', IT: '이탈리아', CZ: '체코', AT: '오스트리아', JP: '일본', ES: '스페인' }
const ADDITIONAL_NUTRIENT_LABELS: Record<string, string> = { calcium: '칼슘', phosphorus: '인', magnesium: '마그네슘', taurine: '타우린' }
const BASIS_NUTRIENT_LABELS: Record<string, string> = { protein: '단백질', fat: '지방', fiber: '조섬유', moisture: '수분', ash: '조회분' }
const SUPPLEMENTAL_NUTRITION_LABELS: Record<string, string> = { energy: '열량', protein: '조단백질', fat: '조지방', fiber: '조섬유', moisture: '수분', ash: '조회분', additional_nutrients: '추가 영양성분' }
const INGREDIENT_READING_HELP: Readonly<Record<string, string>> = {
  'De-boned duck': '뼈를 제거한 오리',
  'whole dried egg': '건조 전란',
  peas: '완두콩',
  lentils: '렌틸콩',
  'pea flour': '완두콩 가루',
  tapioca: '타피오카',
  chickpeas: '병아리콩',
  'chicken fat (preserved with mixed tocopherols)': '닭 지방(혼합 토코페롤로 보존)',
  flaxseed: '아마씨',
  salt: '소금',
  'calcium carbonate': '탄산칼슘',
  'dried chicory root': '말린 치커리 뿌리',
  'phosphoric acid': '인산',
  'choline chloride': '염화콜린',
  'potassium chloride': '염화칼륨',
  vitamins: '비타민',
  minerals: '미네랄',
  taurine: '타우린',
  'dried rosemary': '말린 로즈마리',
}

function valueLabel(value: string, map: Record<string, string>) { return map[value] ?? value.replaceAll('_', ' ') }
function listLabel(values: string[], map: Record<string, string>) { return values.map((value) => valueLabel(value, map)).join(' · ') }
function countryLabel(value: string | null) { return value ? COUNTRY_LABELS[value] ?? value : '미확인' }
function completenessLabel(status: string | null) {
  if (status === 'full') return '전체 목록 확인'
  if (status === 'partial') return '일부 목록'
  if (status === 'summary') return '요약 정보'
  return '목록 상태 미확인'
}
function fullIngredientSummaryLabel(detail: CompareIngredients) {
  const count = detail.ingredient_count > 0 ? detail.ingredient_count : detail.ingredient_names.length
  if (count > 0) return `전체 원재료 ${count}개 확인`
  if (detail.raw_text?.trim()) return '전체 원재료 원문 확인'
  return completenessLabel(detail.completeness_status)
}
function scopeLabel(scope: string) {
  if (scope === 'variant') return '제품 포장에서 확인한 자료'
  if (scope === 'formula') return '배합 자료'
  if (scope === 'product') return '제품 자료'
  return '자료 적용 범위 미확인'
}
function distributionLabel(status: string) {
  if (status === 'current_product_confirmed') return '현재 제품 유통 확인'
  if (status === 'gate_confirmed_product_not_found') return '브랜드는 유통되지만 이 제품은 확인하지 못했습니다'
  if (status === 'distribution_not_confirmed') return '공식 유통 미확인'
  return '판매 여부 미확인'
}
function formulaMarketLabel(status: string) {
  if (status === 'exact_same') return '동일 배합 확인'
  if (status === 'same_formula_different_package') return '동일 배합 · 다른 패키지'
  if (status === 'different_generation') return '다른 세대 확인'
  if (status === 'not_found') return '동일 배합 미확인'
  return '같은 배합인지 확인하지 못했습니다'
}
function qualifierLabel(value: string | null) {
  if (value === 'min') return ' 이상'
  if (value === 'max') return ' 이하'
  if (value === 'typical') return ' 평균값'
  if (!value || value === 'reported' || value === 'exact') return ''
  return ` ${value}`
}
function nutrientValue(value: number | null, qualifier: string | null, unit = '%') {
  if (value == null) return '미확인'
  return `${Number(value).toLocaleString('ko-KR')}${unit}${qualifierLabel(qualifier)}`
}
function additionalNutrientLabel(value: AdditionalNutrient) { return ADDITIONAL_NUTRIENT_LABELS[value.nutrient_key] ?? value.raw_name ?? value.nutrient_key.replaceAll('_', ' ') }
function additionalNutrientValue(value: AdditionalNutrient) {
  const unit = value.unit ?? ''
  return nutrientValue(value.amount, value.qualifier, unit === '%' ? '%' : unit ? ` ${unit}` : '')
}
function basisValues(row: CompareNutrition | null) { return row?.basis_specific_nutrition_values ?? [] }
function basisLabel(row: CompareNutrition | null) { return row?.basis_specific_nutrition_basis === 'dry_matter' ? '건물 기준(Dry Matter)' : row?.basis_specific_nutrition_basis?.replaceAll('_', ' ') ?? '다른 기준' }
function energyValue(row: CompareNutrition | null) {
  if (!row) return '미확인'
  if (row.kcal_per_kg != null) return `${Number(row.kcal_per_kg).toLocaleString('ko-KR')} kcal/kg`
  if (row.kcal_per_100g != null) return `${Number(row.kcal_per_100g).toLocaleString('ko-KR')} kcal/100g`
  return '미확인'
}
function hasStructuredNutrition(row: CompareNutrition | null) {
  if (!row) return false
  return [row.protein_pct, row.fat_pct, row.fiber_pct, row.moisture_pct, row.ash_pct, row.kcal_per_kg, row.kcal_per_100g].some((value) => value != null)
    || (row.additional_nutrients ?? []).some((value) => value.amount != null)
    || basisValues(row).some((value) => value.amount != null)
}
function weightLabel(value: number | null) {
  if (value == null) return '미확인'
  const numeric = Number(value)
  return numeric >= 1000 ? `${Number((numeric / 1000).toFixed(3)).toLocaleString('ko-KR')} kg` : `${numeric.toLocaleString('ko-KR')} g`
}
function evidencePackageScope(variantId: string | null | undefined, variants: ProductVariant[], failed: boolean, loading: boolean) {
  const variant = variantId ? variants.find(item => item.variant_id === variantId) ?? null : null
  const size = variantSaleLabel(variant)
  return size ? `${size} 제품에서 확인` : loading ? '포장 용량 확인 중' : failed ? '포장 용량 조회 실패' : '확인한 포장 용량 정보 없음'
}
function evidenceContext(detail: CompareNutrition | CompareIngredients | null, variants: ProductVariant[], variantFailed = false, variantLoading = false) {
  if (!detail) return '자료 미확인'
  const market = detail.market_code === 'KR' ? '한국 확인' : detail.market_code ? `${countryLabel(detail.market_code)} 확인` : ''
  let scope = scopeLabel(detail.observation_scope)
  if (detail.observation_scope === 'variant') {
    scope = evidencePackageScope(detail.variant_id, variants, variantFailed, variantLoading)
  } else if (detail.observation_scope === 'formula') {
    scope = detail.is_current_resolved_formula ? '같은 배합으로 확인된 제품 자료' : '한국 판매 제품과 배합이 같은지 확인되지 않은 자료'
  }
  return [market, scope].filter(Boolean).join(' · ')
}
function detailNutritionFieldSource(detail: CompareNutrition, field: NutritionField) {
  const formulaNote = nutritionInterpretationNote(detail, field)
  if (!detail.supplemental_nutrition_fields?.includes(field)) return formulaNote
  const market = detail.supplemental_market_code
  const matched = detail.supplemental_is_current_resolved_formula
  const scope = detail.supplemental_observation_scope
  // The representative panel's package ID never identifies a supplemental value.
  const supplementalScope = scope === 'variant' ? '별도 포장 기준 (용량 미확인)'
    : scope === 'formula' && matched ? '현재 확인 배합 기준' : scopeLabel(scope ?? '')
  return [
    '추가 자료',
    market ? countryLabel(market) : '국가 미확인',
    supplementalScope,
    formulaNote ?? (market && market !== 'KR' && !matched ? '한국 판매 제품 적용 미확인' : null),
  ].filter(Boolean).join(' · ')
}
function supplementalNutritionContext(detail: CompareNutrition | null) {
  const fields = detail?.supplemental_nutrition_fields ?? []
  if (!fields.length) return null
  const labels = fields.map((field) => SUPPLEMENTAL_NUTRITION_LABELS[field] ?? field.replaceAll('_', ' ')).join(' · ')
  return `${labels} · ${detail?.supplemental_is_current_resolved_formula ? '현재 확인 배합 기준' : '다른 영양 자료 기준'}으로 보완`
}
function basisContext(detail: CompareNutrition | null) {
  if (detail?.basis_specific_nutrition_basis === 'dry_matter') return '수분을 뺀 비율입니다. 포장 표시값과 기준이 다릅니다.'
  return '일반 표시값과 다른 기준의 자료입니다. 기준이 달라 합치거나 환산하지 않습니다.'
}
function BasisNutrition({ row }: { row: CompareNutrition }) {
  return <div className="detail-basis-block">
    <h3>{row.basis_specific_nutrition_basis === 'dry_matter' ? '수분을 제외한 영양성분' : `${basisLabel(row)} 자료`}</h3>
    <p>{basisContext(row)}</p>
    <div className="detail-nutrition-list">
      {basisValues(row).filter(value => value.amount != null).map((value, index) => <div className="detail-nutrition-row" key={`basis-${value.nutrient_key}-${index}`}><span>{BASIS_NUTRIENT_LABELS[value.nutrient_key] ?? additionalNutrientLabel(value)}</span><strong>{additionalNutrientValue(value)}</strong></div>)}
    </div>
  </div>
}
const UNCONFIRMED_DOMESTIC_INGREDIENT_SCOPE = '한국 판매 제품과 같은 배합인지 미확인'
const INGREDIENT_NAMES_ONLY = '원료명 목록 (원문 미확인)'
function supplementalIngredientContext(detail: CompareIngredients | null, needsScopeCheck: boolean) {
  if (!detail?.supplemental_full_raw_text?.trim() && !detail?.supplemental_full_ingredient_names?.length) return null
  const market = detail.supplemental_market_code === 'KR' ? '한국 확인' : detail.supplemental_market_code ? `${countryLabel(detail.supplemental_market_code)} 확인` : ''
  const scope = detail.supplemental_is_current_resolved_formula ? '현재 확인 배합 기준' : scopeLabel(detail.supplemental_observation_scope ?? '')
  return [market, scope, '전체 목록', needsScopeCheck ? UNCONFIRMED_DOMESTIC_INGREDIENT_SCOPE : ''].filter(Boolean).join(' · ')
}
function ProductImage({ product }: { product: CatalogProduct }) {
  if (!product.display_image_url) return <div className="detail-image-placeholder">이미지 없음</div>
  return <img className="detail-product-image" src={product.display_image_url} alt="" />
}
function Fact({ label, value }: { label: string; value: string }) { return <div className="detail-fact"><span>{label}</span><strong>{value}</strong></div> }
function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="detail-state is-error" role="alert"><p>{message}</p><button type="button" onClick={(event) => {
    const trigger = event.currentTarget
    if (document.activeElement === trigger) {
      // The retry button unmounts while loading. Move focus now, not when the
      // response arrives, so a later tab change or navigation isn't interrupted.
      const anchor = trigger.closest<HTMLElement>('[role="tabpanel"]')
        ?? trigger.closest('.detail-identity')?.querySelector<HTMLElement>('h1')
      anchor?.focus({ preventScroll: true })
    }
    onRetry()
  }}>다시 시도</button></div>
}

export default function ProductDetail({ product, onClose, backLabel = '← 돌아가기 · 제품 목록', initialTab = 'overview', onTabChange, onHome, switchNavigation, onToggleCompare, onFindAlternatives, compared = false, compareFull = false, embedded = false, focusBackOnOpen = false, selectionContext, reviewActions, reviewSummary }: {
  selectionContext?: (selectTab: (tab: DetailTab) => void) => ReactNode
  reviewActions?: ReactNode
  reviewSummary?: ReactNode
  embedded?: boolean
  focusBackOnOpen?: boolean
  product: CatalogProduct
  onClose: () => void
  onHome?: () => void
  switchNavigation?: SwitchDetailNavigation
  onToggleCompare?: () => void
  onFindAlternatives?: () => void
  compared?: boolean
  compareFull?: boolean
  backLabel?: string
  initialTab?: DetailTab
  onTabChange?: (tab: DetailTab) => void
}) {
  const [tab, setTab] = useState<DetailTab>(initialTab)
  const canShare = !embedded && !switchNavigation
  useEffect(() => {
    if (!embedded) return setProductMetadata(product)
  }, [embedded, product.product_id, product.brand, product.canonical_name])
  const [ingredientFacts, setIngredientFacts] = useState<CatalogIngredientFacts | null>(null)
  const [variants, setVariants] = useState<ProductVariant[]>([])
  const [nutrition, setNutrition] = useState<CompareNutrition | null>(null)
  const [ingredients, setIngredients] = useState<CompareIngredients | null>(null)
  const [manufacturing, setManufacturing] = useState<ProductManufacturingDetail | null>(null)
  const [manufacturingScope, setManufacturingScope] = useState<ProductManufacturingScopeDetail[]>([])
  const [markets, setMarkets] = useState<ProductMarketDetail[]>([])
  const [loading, setLoading] = useState<Record<DetailResource, boolean>>(INITIAL_LOADING)
  const [errors, setErrors] = useState<Record<DetailResource, string | null>>(INITIAL_ERRORS)
  const stageRef = useRef<HTMLElement | null>(null)
  const topbarRef = useRef<HTMLElement | null>(null)
  const tabsRef = useRef<HTMLElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])
  const pendingTabChangeRef = useRef<{ tab: DetailTab; focus: boolean; productId: string } | null>(null)
  const resourceRequests = useRef<Partial<Record<DetailResource, AbortController>>>({})
  const startedResources = useRef(new Set<DetailResource>())
  const resourceProductId = useRef<string | null>(null)

  useEffect(() => { setTab(initialTab) }, [initialTab, product.product_id])
  useLayoutEffect(() => {
    const pending = pendingTabChangeRef.current
    if (!pending || pending.tab !== tab || pending.productId !== product.product_id) return
    pendingTabChangeRef.current = null

    const stage = stageRef.current
    const panel = panelRef.current
    const topbar = topbarRef.current
    const tabs = tabsRef.current
    const target = tab === 'overview'
      ? panel?.querySelector<HTMLElement>('.detail-section') ?? null
      : panel?.querySelector<HTMLElement>('.detail-section-heading') ?? null
    if (stage && target && topbar && tabs) {
      const stageRect = stage.getBoundingClientRect()
      const topbarStyle = window.getComputedStyle(topbar)
      const tabsStyle = window.getComputedStyle(tabs)
      const topbarTop = Number.parseFloat(topbarStyle.top) || 0
      const tabsTop = Number.parseFloat(tabsStyle.top) || 0
      const stickyBottom = Math.max(
        topbarTop + topbar.getBoundingClientRect().height,
        tabsTop + tabs.getBoundingClientRect().height,
      )
      const targetTop = target.getBoundingClientRect().top - stageRect.top
      const maxScrollTop = Math.max(0, stage.scrollHeight - stage.clientHeight)
      stage.scrollTop = Math.max(0, Math.min(maxScrollTop, stage.scrollTop + targetTop - stickyBottom))
    }

    if (pending.focus) {
      tabRefs.current[TABS.findIndex(([key]) => key === tab)]?.focus({ preventScroll: true })
    }
  }, [tab, product.product_id])

  function selectTab(next: DetailTab, focus = false) {
    if (next === tab) {
      onTabChange?.(next)
      if (focus) {
        const tabButton = tabRefs.current[TABS.findIndex(([key]) => key === next)]
        tabButton?.focus({ preventScroll: true })
        tabButton?.scrollIntoView?.({ block: 'nearest' })
      }
      return
    }
    pendingTabChangeRef.current = { tab: next, focus, productId: product.product_id }
    setTab(next)
    onTabChange?.(next)
  }
  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = TABS.length - 1
    else return
    event.preventDefault()
    selectTab(TABS[next][0], true)
  }

  function loadResource(resource: DetailResource) {
    startedResources.current.add(resource)
    if (resource === 'facts' && product.ingredient_term_result_count != null) {
      setLoading((current) => ({ ...current, facts: false }))
      return
    }
    if (resourceRequests.current[resource]) return
    const controller = new AbortController()
    resourceRequests.current[resource] = controller
    const active = () => resourceRequests.current[resource] === controller && !controller.signal.aborted
    setLoading((current) => ({ ...current, [resource]: true }))
    setErrors((current) => ({ ...current, [resource]: null }))
    function load<T>(request: Promise<T>, apply: (value: T) => void, fallback: string) {
      request.then((value) => { if (active()) apply(value) }).catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        if (active()) setErrors((current) => ({ ...current, [resource]: fallback }))
      }).finally(() => {
        if (!active()) return
        delete resourceRequests.current[resource]
        setLoading((current) => ({ ...current, [resource]: false }))
      })
    }
    switch (resource) {
      case 'facts':
        load(fetchProductIngredientFacts(product.product_id, controller.signal), setIngredientFacts, '원료 확인 정보를 불러오지 못했습니다.')
        break
      case 'variants':
        load(fetchProductVariants(product.product_id, controller.signal), setVariants, '판매 규격을 불러오지 못했습니다.')
        break
      case 'nutrition':
        load(fetchCompareNutrition([product.product_id], controller.signal), (rows) => setNutrition(rows[0] ?? null), '영양 정보를 불러오지 못했습니다.')
        break
      case 'ingredients':
        load(fetchCompareIngredients([product.product_id], controller.signal), (rows) => setIngredients(rows[0] ?? null), '원재료 정보를 불러오지 못했습니다.')
        break
      case 'manufacturing':
        load(Promise.all([
          fetchProductManufacturing(product.product_id, controller.signal),
          fetchProductManufacturingScope(product.product_id, controller.signal),
        ]), ([detail, scopeRows]) => { setManufacturing(detail); setManufacturingScope(scopeRows) }, '제조 정보를 불러오지 못했습니다.')
        break
      case 'markets':
        load(fetchProductMarkets(product.product_id, controller.signal), setMarkets, '유통 정보를 불러오지 못했습니다.')
        break
    }
  }

  useEffect(() => {
    setLoading(INITIAL_LOADING); setErrors(INITIAL_ERRORS); setIngredientFacts(null); setVariants([]); setNutrition(null); setIngredients(null); setManufacturing(null); setManufacturingScope([]); setMarkets([])
    startedResources.current.clear()
    return () => {
      for (const controller of Object.values(resourceRequests.current)) controller?.abort()
      resourceRequests.current = {}
    }
  }, [product.product_id])

  useEffect(() => {
    // A new product uses its incoming tab before the tab state has synchronized.
    const requestedTab = resourceProductId.current === product.product_id ? tab : initialTab
    resourceProductId.current = product.product_id
    for (const resource of TAB_RESOURCES[requestedTab]) {
      if (!startedResources.current.has(resource)) loadResource(resource)
    }
  }, [product.product_id, tab])

  const manufacturingCountryRows = manufacturingScope.filter((row) => row.country_code)
  const manufacturingVariantRows = manufacturingCountryRows.filter((row) => row.observation_scope === 'variant')
  const manufacturingVariantGroups = Array.from(new Set(manufacturingVariantRows.map((row) => row.variant_id))).map((variantId) => ({
    variantId,
    variant: variantId ? variants.find((item) => item.variant_id === variantId) ?? null : null,
    countries: Array.from(new Set(manufacturingVariantRows.filter((row) => row.variant_id === variantId).map((row) => row.country_code).filter((code): code is string => Boolean(code)))),
  }))
  // The primary detail row must not decide how other observations are scoped.
  const primaryCountry = manufacturing?.country_code ?? null
  const primaryScope = manufacturing?.observation_scope
  const productCountries = new Set(manufacturingCountryRows.filter(row => row.observation_scope === 'product').map(row => row.country_code))
  const otherCountries = new Set(manufacturingCountryRows.filter(row => row.observation_scope !== 'product' && row.observation_scope !== 'variant').map(row => row.country_code))
  if (primaryCountry && primaryScope === 'product') productCountries.add(primaryCountry)
  if (primaryCountry && primaryScope !== 'product' && primaryScope !== 'variant') otherCountries.add(primaryCountry)
  if (primaryCountry && primaryScope === 'variant' && !manufacturingVariantGroups.some(group => group.countries.includes(primaryCountry))) {
    const unlinked = manufacturingVariantGroups.find(group => group.variantId === null)
    if (unlinked) unlinked.countries.push(primaryCountry)
    else manufacturingVariantGroups.push({ variantId: null, variant: null, countries: [primaryCountry] })
  }
  const hasVariantCountries = manufacturingVariantGroups.length > 0 || primaryScope === 'variant'
  const mixedCountryScopes = Number(productCountries.size > 0) + Number(hasVariantCountries) + Number(otherCountries.size > 0) > 1
  const manufacturingHasUnmatchedVariant = manufacturingVariantGroups.some(({ variant }) => !variant)
  const hasManufacturing = Boolean(manufacturing || manufacturingCountryRows.length)
  const hasAdditionalManufacturing = Boolean(manufacturing?.manufacturer?.trim() || manufacturing?.plant?.trim())

  const nutritionStructured = hasStructuredNutrition(nutrition)
  const alternateNutritionValues = basisValues(nutrition).filter((value) => value.amount != null)
  const additionalNutritionValues = (nutrition?.additional_nutrients ?? []).filter(value => value.amount != null)
  const nutritionSupplementContext = supplementalNutritionContext(nutrition)
  const primaryIngredientNames = ingredients?.ingredient_names ?? []
  const canShowIngredientReadingHelp = Boolean(ingredients?.raw_text?.trim() && primaryIngredientNames.length)
  const displayedPrimaryIngredientNames = canShowIngredientReadingHelp
    ? primaryIngredientNames.map((ingredient) => INGREDIENT_READING_HELP[ingredient] ?? ingredient)
    : primaryIngredientNames
  const hasIngredientReadingHelp = canShowIngredientReadingHelp
    && displayedPrimaryIngredientNames.some((ingredient, index) => ingredient !== primaryIngredientNames[index])
  const supplementalIngredientNames = ingredients?.supplemental_full_ingredient_names ?? []
  const supplementalIngredientRaw = ingredients?.supplemental_full_raw_text?.trim()
  const hasSupplementalFullIngredients = Boolean(supplementalIngredientRaw) || supplementalIngredientNames.length > 0
  const supplementalIngredientsNeedScopeCheck = hasSupplementalFullIngredients && ingredientSourceScope({
    market_code: ingredients?.supplemental_market_code,
    observation_scope: ingredients?.supplemental_observation_scope ?? undefined,
    is_current_resolved_formula: ingredients?.supplemental_is_current_resolved_formula,
  }).needsCheck
  const ingredientSupplementContext = supplementalIngredientContext(ingredients, supplementalIngredientsNeedScopeCheck)
  const supplementalIngredientSummary = supplementalIngredientsNeedScopeCheck
    ? [UNCONFIRMED_DOMESTIC_INGREDIENT_SCOPE, supplementalIngredientRaw ? '출처 원문 확인' : ''].filter(Boolean).join(' · ')
    : supplementalIngredientNames.length ? `${ingredients?.supplemental_full_ingredient_count ?? supplementalIngredientNames.length}개 확인` : '출처 원문 확인'
  const summaryFacts = product.ingredient_term_result_count != null ? product : ingredientFacts?.product_id === product.product_id ? ingredientFacts : null
  const ingredientLoad: CatalogIngredientLoad = {
    status: summaryFacts ? 'loaded' : errors.facts ? 'error' : 'loading',
    onRequest: () => loadResource('facts'),
    onRetry: () => loadResource('facts'),
  }
  const directIngredientLabel = summaryFacts?.direct_evidence_ingredient_terms?.length ? listLabel(summaryFacts.direct_evidence_ingredient_terms, RECIPE_LABELS) : null
  const flavorIngredientLabel = summaryFacts?.flavor_associated_ingredient_terms?.length ? listLabel(summaryFacts.flavor_associated_ingredient_terms, RECIPE_LABELS) : null
  const hasIngredientSummaryFacts = Boolean(directIngredientLabel || flavorIngredientLabel || hasSupplementalFullIngredients)
  const showComposition = !product.recipe_details.length && Object.values(ingredientComposition(ingredients)).some(values => values.length > 0)
  const fullIngredientSummaryFallback = ingredients?.completeness_status === 'full' && !hasIngredientSummaryFacts
    ? fullIngredientSummaryLabel(ingredients)
    : null
  const overviewFacts = [
    product.features.length ? ['제품 특징', listLabel(product.features, FEATURE_LABELS)] : null,
    product.official_targets.length ? ['제품 표기 대상', listLabel(product.official_targets, TARGET_LABELS)] : null,
    product.official_recipe_traits.includes('grain_free') ? ['Grain-Free', '제품에 표기됨'] : null,
  ].filter((item): item is [string, string] => item !== null)
  const packageSummaryLoading = resourceProductId.current !== product.product_id || loading.variants
  const representativePackageSize = product.representative_package_size_text?.trim()
  const showPackageDetails = !packageSummaryLoading && !errors.variants && variants.some((variant) =>
    variant.sales_bundle_status !== 'not_a_bundle'
    || variant.units_per_sale !== 1
    || variant.package_weight_g == null
    || variant.sale_total_weight_g == null
    || variant.package_weight_g !== variant.sale_total_weight_g
  )
  const contextStatus = loading.manufacturing || loading.markets ? '불러오는 중' : errors.manufacturing && errors.markets ? '조회 실패' : errors.manufacturing || errors.markets ? '일부 조회 실패' : hasManufacturing || markets.length ? '확인된 정보 있음' : '확인된 정보 없음'
  const standardRows = [
    ['조단백질', 'protein', nutrition?.protein_pct ?? null, nutrition?.protein_qualifier ?? null],
    ['조지방', 'fat', nutrition?.fat_pct ?? null, nutrition?.fat_qualifier ?? null],
    ['조섬유', 'fiber', nutrition?.fiber_pct ?? null, nutrition?.fiber_qualifier ?? null],
    ['수분', 'moisture', nutrition?.moisture_pct ?? null, nutrition?.moisture_qualifier ?? null],
    ['조회분', 'ash', nutrition?.ash_pct ?? null, nutrition?.ash_qualifier ?? null],
  ] as const
  const confirmedStandardRows = standardRows.filter(([, , value]) => value != null)
  const basisFirst = confirmedStandardRows.length === 0 && alternateNutritionValues.length > 0
  const glanceRows = basisFirst
    ? alternateNutritionValues.filter(value => ['protein', 'fat'].includes(value.nutrient_key)).map(value => [BASIS_NUTRIENT_LABELS[value.nutrient_key] ?? additionalNutrientLabel(value), value.nutrient_key === 'protein' ? 'protein' : 'fat', value.amount, value.qualifier] as const)
    : confirmedStandardRows.filter(([, key]) => key === 'protein' || key === 'fat')
  const panelId = `detail-panel-${tab}`
  const tabId = `detail-tab-${tab}`

  return <main className={`detail-stage${switchNavigation ? ' is-switch-detail' : ''}`} ref={stageRef}>
    {embedded ? <nav className="detail-topbar detail-return-bar" aria-label="상세 화면 복귀" ref={topbarRef}>
      <button className="detail-return-action" type="button" autoFocus={focusBackOnOpen} onClick={onClose}>{backLabel}</button>
    </nav> : <SiteHeader className={`detail-topbar${switchNavigation ? ' switch-detail-header' : ''}`} headerRef={topbarRef} onHome={switchNavigation?.onHome ?? onHome} active={switchNavigation ? 'switch' : undefined} onModeChange={switchNavigation ? (mode) => { if (mode !== 'switch') switchNavigation.onModeChange(mode) } : undefined}>
      <button className="detail-return-action" type="button" autoFocus={focusBackOnOpen} onClick={onClose}>{backLabel}</button>
      {switchNavigation ? <button className="detail-restart-action" type="button" onClick={switchNavigation.onRestart}>처음부터 시작</button> : null}
    </SiteHeader>}
    <div className="detail-layout">
      <aside className="detail-identity">
        <div className="detail-identity-copy">
          <span>{product.brand}</span>
          <h1 tabIndex={-1}>{product.canonical_name}</h1>
          <p>{product.feed_type ?? '형태 미확인'} · {product.life_stage ? valueLabel(product.life_stage, LIFE_STAGE_LABELS) : '대상 연령 미확인'}</p>
          {packageSummaryLoading ? <p className="detail-package-summary">판매 규격을 불러오는 중입니다.</p> : errors.variants ? <>
            {representativePackageSize ? <p className="detail-package-summary">대표 판매 규격 · {representativePackageSize}</p> : null}
            <LoadError message={errors.variants} onRetry={() => loadResource('variants')} />
          </> : <p className="detail-package-summary">{variants.length ? <>한국 판매 규격 · {variants.map((variant) => variantSaleLabel(variant) ?? '규격 표기 미확인').join(' · ')}</> : '확인된 판매 규격이 없습니다.'}</p>}
          {canShare ? <PublicLinkCopy key={product.product_id} getUrl={() => publicProductUrl(product.product_id).href} title="제품 링크 복사" linkLabel="제품 링크" copiedMessage="제품 링크를 복사했습니다." /> : null}
        </div>
        <ProductImage product={product} />
        {!selectionContext && (onToggleCompare || onFindAlternatives) ? <div className="detail-identity-actions">{onFindAlternatives ? <button className="primary-action" type="button" onClick={onFindAlternatives}>이 사료에서 후보 찾기 →</button> : null}{onToggleCompare ? <button className={compared || onFindAlternatives ? 'secondary-action' : 'primary-action'} type="button" disabled={compareFull && !compared} onClick={onToggleCompare}>{compared ? '비교에서 제거' : compareFull ? '비교는 최대 5개' : '비교에 추가'}</button> : null}</div> : null}
      </aside>
      <section className="detail-document">
        {selectionContext?.((next) => selectTab(next, true))}
        {onToggleCompare && selectionContext ? <div className="detail-context-actions"><button className="detail-inline-link" type="button" disabled={compareFull && !compared} onClick={onToggleCompare}>{compared ? '비교에서 제거' : compareFull ? '비교는 최대 5개' : '비교에 추가'}</button></div> : null}
        <nav className="detail-tabs" aria-label="제품 상세 항목" role="tablist" ref={tabsRef}>
          {TABS.map(([key, label], index) => <button key={key} id={`detail-tab-${key}`} role="tab" aria-selected={tab === key} aria-controls={`detail-panel-${key}`} tabIndex={tab === key ? 0 : -1} className={tab === key ? 'is-active' : ''} type="button" ref={(node) => { tabRefs.current[index] = node }} onKeyDown={(event) => onTabKeyDown(event, index)} onClick={() => selectTab(key)}>{label}</button>)}
        </nav>
        {TABS.filter(([key]) => key !== tab).map(([key]) => <div key={`hidden-${key}`} id={`detail-panel-${key}`} role="tabpanel" aria-labelledby={`detail-tab-${key}`} hidden />)}
        <div className="detail-body" id={panelId} role="tabpanel" aria-labelledby={tabId} tabIndex={0} ref={panelRef}>
          {tab === 'overview' ? <div className="detail-overview">
            {overviewFacts.length ? <section className="detail-section detail-section-overview-facts">
              <div className="detail-fact-lines detail-fact-lines-compact">
                {overviewFacts.map(([label, value]) => <Fact key={label} label={label} value={value} />)}
              </div>
            </section> : null}
            <section className="detail-section detail-overview-nutrition">
              <div className="detail-section-heading"><h2>열량 · 영양</h2></div>
              <div className="detail-section-content">
                {loading.nutrition ? <div className="detail-state">영양 정보를 불러오는 중입니다.</div> : errors.nutrition ? <LoadError message={errors.nutrition} onRetry={() => loadResource('nutrition')} /> : nutrition && nutritionStructured ? <>
                  <dl className="detail-nutrition-glance">
                    <div className="detail-nutrition-glance-energy"><dt>열량</dt><dd>{energyValue(nutrition)}{(nutrition.kcal_per_kg != null || nutrition.kcal_per_100g != null) && detailNutritionFieldSource(nutrition, 'energy') ? <small className="detail-nutrition-exception">{detailNutritionFieldSource(nutrition, 'energy')}</small> : null}</dd></div>
                    {glanceRows.map(([label, key, value, qualifier]) => <div key={key}><dt>{label}</dt><dd>{nutrientValue(value, qualifier)}{!basisFirst && detailNutritionFieldSource(nutrition, key) ? <small className="detail-nutrition-exception">{detailNutritionFieldSource(nutrition, key)}</small> : null}</dd></div>)}
                  </dl>
                  {basisFirst && glanceRows.length ? <p className="detail-evidence-context">{nutrition?.basis_specific_nutrition_basis === 'dry_matter' ? '영양 비율은 수분을 제외한 값입니다.' : basisContext(nutrition)}</p> : null}
                  {nutrition.observation_scope === 'variant' || nutrition.observation_scope === 'formula' || (nutrition.market_code && nutrition.market_code !== 'KR') ? <p className="detail-evidence-context detail-overview-nutrition-source">
                    {nutrition.supplemental_nutrition_fields?.length ? '기본 영양 자료' : '영양 자료'} · {evidenceContext(nutrition, variants, Boolean(errors.variants), loading.variants)}
                  </p> : null}
                  <button className="detail-inline-link" type="button" onClick={() => selectTab('nutrition', true)}>영양 보기 →</button>
                </> : <div className="detail-empty">확인된 영양 정보가 없습니다.</div>}
              </div>
            </section>
            {showPackageDetails ? <section className="detail-section">
              <div className="detail-section-heading"><h2>한국 판매 규격</h2></div>
              <div className="detail-section-content">
                <details className="detail-disclosure">
                  <summary>판매 단위와 총중량</summary>
                  <div className="detail-variant-list">{variants.map((variant) => {
                    const countConflicts = packageCountConflicts(variant.package_size_text, variant.units_per_sale)
                    return <div className="detail-variant-row" key={variant.variant_id}>
                      <div><span>판매 규격</span><strong>{variantSizeLabel(variant) ?? '규격 표기 미확인'}</strong></div>
                      <div><span>판매 단위</span><strong>{variant.units_per_sale != null ? `${variant.units_per_sale}개${countConflicts ? ' · 표기와 다름' : ''}` : '미확인'}</strong></div>
                      <div><span>총 판매 중량</span><strong>{countConflicts ? '묶음 수량 확인 후 판단' : weightLabel(variant.sale_total_weight_g)}</strong></div>
                    </div>
                  })}</div>
                </details>
              </div>
            </section> : null}
            <section className="detail-section">
              <div className="detail-section-heading"><h2>원재료 요약</h2></div>
              <div className="detail-section-content">
                <CatalogIngredientNotice load={ingredientLoad} />
                {loading.ingredients ? <div className="detail-state">원재료 정보를 불러오는 중입니다.</div> : null}
                {errors.ingredients ? <LoadError message={errors.ingredients} onRetry={() => loadResource('ingredients')} /> : null}
                {!loading.ingredients && !errors.ingredients && ingredients ? <>
                  {ingredients.completeness_status !== 'full' ? <p className="detail-summary-meta">{completenessLabel(ingredients.completeness_status)}{ingredients.ingredient_count > 0 ? ` · ${ingredients.ingredient_count}개` : ''}</p> : fullIngredientSummaryFallback ? <p className="detail-summary-meta">{fullIngredientSummaryFallback}</p> : null}
                  {showComposition ? <IngredientCompositionValue row={ingredients} /> : null}
                  <p className="detail-summary-meta">원료 표기: {ingredientDisclosureSummary(ingredients)}</p>
                  <p className="detail-summary-meta ingredient-source-scope">자료 범위 · {ingredientSourceScope(ingredients, ingredients.observation_scope === 'variant' ? evidencePackageScope(ingredients.variant_id, variants, Boolean(errors.variants), loading.variants) : undefined).label}</p>
                  {hasIngredientSummaryFacts && (!showComposition || hasSupplementalFullIngredients) ? <div className="detail-fact-lines detail-fact-lines-compact">
                    {directIngredientLabel && !showComposition ? <Fact label="직접 확인 원료" value={directIngredientLabel} /> : null}
                    {flavorIngredientLabel && !showComposition ? <Fact label="향미 연관 원료" value={flavorIngredientLabel} /> : null}
                    {hasSupplementalFullIngredients ? <Fact label={supplementalIngredientsNeedScopeCheck ? "참고 전체 목록" : "전체 목록 보완"} value={supplementalIngredientSummary} /> : null}
                  </div> : null}
                  <button className="detail-inline-link" type="button" onClick={() => selectTab('ingredients', true)}>원재료 보기 →</button>
                </> : null}
                {ingredientLoad.status === 'loaded' && !loading.ingredients && !errors.ingredients && !ingredients ? <div className="detail-empty">확인된 원재료 정보가 없습니다.</div> : null}
              </div>
            </section>
          </div> : null}
          {tab === 'nutrition' ? <section className="detail-section">
            <div className="detail-section-heading"><h2>영양 · 열량</h2></div>
            {loading.nutrition ? <div className="detail-state">영양 정보를 불러오는 중입니다.</div> : null}
            {errors.nutrition ? <LoadError message={errors.nutrition} onRetry={() => loadResource('nutrition')} /> : null}
            {!loading.nutrition && !errors.nutrition && nutrition ? <>
              {nutritionStructured ? <>
                <div className="detail-energy">
                  <span>열량</span>
                  <strong>{energyValue(nutrition)}</strong>
                </div>
                {(nutrition.kcal_per_kg != null || nutrition.kcal_per_100g != null) && detailNutritionFieldSource(nutrition, 'energy') ? <p className="detail-evidence-context detail-nutrition-exception">{detailNutritionFieldSource(nutrition, 'energy')}</p> : null}
                {basisFirst ? <BasisNutrition row={nutrition} /> : null}
                {confirmedStandardRows.length || additionalNutritionValues.length ? <div className="detail-nutrition-list">
                  {confirmedStandardRows.map(([label, key, value, qualifier]) => <div className="detail-nutrition-row" key={key}><span>{label}</span><strong>{nutrientValue(value, qualifier)}</strong>{detailNutritionFieldSource(nutrition, key) ? <small className="detail-nutrition-exception">{detailNutritionFieldSource(nutrition, key)}</small> : null}</div>)}
                  {additionalNutritionValues.map((value, index) => <div className="detail-nutrition-row" key={`${value.nutrient_key}-${index}`}><span>{additionalNutrientLabel(value)}</span><strong>{additionalNutrientValue(value)}</strong>{detailNutritionFieldSource(nutrition, 'additional_nutrients') ? <small className="detail-nutrition-exception">{detailNutritionFieldSource(nutrition, 'additional_nutrients')}</small> : null}</div>)}
                </div> : null}
                <details className="detail-disclosure detail-nutrition-source-disclosure">
                  <summary>원래 표기 보기</summary>
                  <div className="detail-fact-lines detail-fact-lines-compact">
                    <Fact label="자료 범위" value={evidenceContext(nutrition, variants, Boolean(errors.variants), loading.variants)} />
                    <Fact label="원래 열량 표기" value={energyValue(nutrition)} />
                    {nutritionSupplementContext ? <><Fact label="추가 자료로 확인한 항목" value={nutritionSupplementContext} /><Fact label="추가 자료의 적용 범위" value={nutrition.supplemental_observation_scope === 'product' ? '제품' : nutrition.supplemental_observation_scope === 'formula' ? '배합' : nutrition.supplemental_observation_scope === 'variant' ? '포장' : '미확인'} /></> : null}
                  </div>
                </details>
                {!basisFirst && alternateNutritionValues.length ? <BasisNutrition row={nutrition} /> : null}
              </> : <div className="detail-empty">확인된 영양 정보가 없습니다.</div>}
            </> : null}
            {!loading.nutrition && !errors.nutrition && !nutrition ? <div className="detail-empty">확인된 영양 정보가 없습니다.</div> : null}
          </section> : null}
          {tab === 'ingredients' ? <section className="detail-section">
            <div className="detail-section-heading"><h2>원재료</h2></div>
            <CatalogIngredientNotice load={ingredientLoad} />
            {loading.ingredients ? <div className="detail-state">원재료 정보를 불러오는 중입니다.</div> : null}
            {errors.ingredients ? <LoadError message={errors.ingredients} onRetry={() => loadResource('ingredients')} /> : null}
            {!loading.ingredients && !errors.ingredients && ingredients ? <>
              <IngredientDisclosure row={ingredients} sourceContext={evidenceContext(ingredients, variants, Boolean(errors.variants), loading.variants)} />
              {ingredients.raw_text?.trim() && ingredients.ingredient_names.length ? <details className="detail-disclosure detail-source-disclosure">
                <summary>원문 보기</summary>
                <div className="detail-ingredient-copy">{ingredients.raw_text}</div>
              </details> : null}
              {hasIngredientReadingHelp ? <p className="detail-ingredient-reading-help">한국어 읽기 도움</p> : null}
              {primaryIngredientNames.length && !ingredients.raw_text?.trim() ? <p className="detail-evidence-context detail-ingredient-names-only">{INGREDIENT_NAMES_ONLY}</p> : null}
              {primaryIngredientNames.length
                ? <div className="detail-ingredient-list detail-ingredient-list-compact">{displayedPrimaryIngredientNames.map((ingredient, index) => <span key={`primary-${primaryIngredientNames[index]}-${index}`}>{ingredient}</span>)}</div>
                : ingredients.raw_text?.trim()
                  ? <div className="detail-ingredient-copy">{ingredients.raw_text}</div>
                  : <div className="detail-empty">확인된 원재료 목록이 없습니다.</div>}
              {directIngredientLabel || flavorIngredientLabel ? <details className="detail-disclosure">
                <summary>확인 원료 정보</summary>
                <div className="detail-fact-lines detail-fact-lines-compact">
                  {directIngredientLabel ? <Fact label="직접 확인 원료" value={directIngredientLabel} /> : null}
                  {flavorIngredientLabel ? <Fact label="향미 연관 원료" value={flavorIngredientLabel} /> : null}
                </div>
              </details> : null}
              {hasSupplementalFullIngredients ? <details className="detail-disclosure detail-source-disclosure">
                <summary>다른 자료의 전체 원재료</summary>
                <p className="detail-evidence-context">{ingredientSupplementContext}</p>
                {!supplementalIngredientRaw ? <p className="detail-evidence-context">{INGREDIENT_NAMES_ONLY}</p> : null}
                <div className="detail-ingredient-copy">{supplementalIngredientRaw || supplementalIngredientNames.join(', ')}</div>
              </details> : null}
            </> : null}
            {!loading.ingredients && !errors.ingredients && !ingredients ? <div className="detail-empty">확인된 원재료 정보가 없습니다.</div> : null}
            {!loading.ingredients && !errors.ingredients ? <IngredientQuestionsButton product={{productId:product.product_id,brand:product.brand,name:product.canonical_name}} source={ingredients} /> : null}
          </section> : null}
          {tab === 'context' ? <>
            <section className="detail-section">
              <div className="detail-section-heading"><h2>제조 정보</h2></div>
              {loading.manufacturing ? <div className="detail-state">제조 정보를 불러오는 중입니다.</div> : null}
              {errors.manufacturing ? <LoadError message={errors.manufacturing} onRetry={() => loadResource('manufacturing')} /> : null}
              {!loading.manufacturing && !errors.manufacturing && hasManufacturing ? <>
                <div className="detail-fact-lines">
                  {productCountries.size ? <Fact label={mixedCountryScopes ? '제조국 · 제품 자료' : '제조국'} value={Array.from(productCountries, countryLabel).join(' · ')} /> : null}
                  {hasVariantCountries ? <div className="detail-fact detail-manufacturing-country-fact">
                    <span>{mixedCountryScopes ? '제조국 · 포장 자료' : '제조국'}</span>
                    <div className="detail-manufacturing-country-values">
                      {manufacturingVariantGroups.length ? manufacturingVariantGroups.map(({ variantId, variant, countries }) => <div className="detail-manufacturing-country-value" key={variantId ?? 'unlinked'}>
                        <strong>{countries.map(countryLabel).join(' · ')}</strong>
                        <small>{variant ? `${variantSaleLabel(variant) ?? '확인한 포장'} 포장에서 확인` : loading.variants ? '포장 규격 확인 중' : errors.variants ? '포장 규격 조회 실패' : '연결된 포장 규격을 확인하지 못했습니다'}</small>
                      </div>) : <div className="detail-manufacturing-country-value">
                        <strong>미확인</strong>
                        <small>{loading.variants ? '포장 규격 확인 중' : errors.variants ? '포장 규격 조회 실패' : '확인한 포장 기준'}</small>
                      </div>}
                    </div>
                  </div> : null}
                  {otherCountries.size ? <Fact label="제조국 · 제품·포장 적용 범위 미확인" value={Array.from(otherCountries, countryLabel).join(' · ')} /> : null}
                  {!productCountries.size && !hasVariantCountries && !otherCountries.size ? <Fact label="제조국" value="미확인" /> : null}
                </div>
                {hasVariantCountries ? <p className="detail-note">확인되지 않은 다른 규격에는 적용하지 않습니다.{manufacturingHasUnmatchedVariant ? ' 일부 포장 규격은 연결 정보를 확인하지 못했습니다.' : ''}</p> : null}
                {hasAdditionalManufacturing ? <details className="detail-disclosure detail-manufacturing-disclosure">
                  <summary>추가 제조 정보 보기</summary>
                  <div className="detail-fact-lines detail-fact-lines-compact">
                    {manufacturing?.manufacturer?.trim() ? <Fact label="제조 업체" value={manufacturing.manufacturer} /> : null}
                    {manufacturing?.plant?.trim() ? <Fact label="제조 공장" value={manufacturing.plant} /> : null}
                  </div>
                </details> : null}
              </> : null}
              {!loading.manufacturing && !errors.manufacturing && !hasManufacturing ? <div className="detail-empty">확인된 제조 정보가 없습니다.</div> : null}
            </section>
            <section className="detail-section">
              {loading.markets || errors.markets || markets.length === 0 ? <div className="detail-section-heading"><h2>해외 판매 · 배합</h2></div> : null}
              {loading.markets ? <div className="detail-state">유통 정보를 불러오는 중입니다.</div> : null}
              {errors.markets ? <LoadError message={errors.markets} onRetry={() => loadResource('markets')} /> : null}
              {!loading.markets && !errors.markets && markets.length ? <details className="detail-disclosure detail-market-disclosure">
                <summary>해외 판매 · 배합 보기</summary>
                <div className="detail-market-list">{markets.map((market) => <div className="detail-market-row" key={`${market.country_code}-${market.display_rank}`}>
                  <div><strong>{countryLabel(market.country_code)}</strong><span>{market.assessed_at ? `${market.assessed_at} 확인` : '확인일 정보 없음'}</span></div>
                  <div><span>유통</span><strong>{distributionLabel(market.distribution_status)}</strong></div>
                  <div><span>한국 제품과의 배합 비교</span><strong>{formulaMarketLabel(market.formula_correspondence_status)}</strong></div>
                  {market.counterpart_name ? <div><span>현지 제품명</span><strong>{market.counterpart_name}</strong></div> : null}
                </div>)}</div>
              </details> : null}
              {!loading.markets && !errors.markets && markets.length === 0 ? <div className="detail-empty">확인된 해외 유통 정보가 없습니다.</div> : null}
            </section>
          </> : null}
        </div>
        {reviewActions || reviewSummary ? <div className="detail-review">{reviewActions}{reviewSummary}</div> : null}
      </section>
    </div>
  </main>
}
