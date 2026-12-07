import { JourneyDialog, JourneyCopy, JourneyClearError } from './JourneyReview'
import { clearJourneyRecords, hasJourneyWork, readJourneyRecords } from './journey-records'
import { CatalogIngredientNotice, useCatalogIngredients, type CatalogIngredientLoad } from './catalog-ingredients'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import type { CompareItem } from './CompareView'
import CompareRoute from './CompareRoute'
import Home from './Home'
import SiteHeader from './SiteHeader'
import ProductDetailRoute from './ProductDetailRoute'
import { publicProductUrl } from './product-metadata'
import SwitchRoute from './SwitchRoute'
import {
  createDecisionSearchRun,
  recordProductConsideration,
  type ConsiderationSignal,
  type DecisionCriterion,
} from './analytics'
import IngredientComposition from './IngredientComposition'
import { useIngredientListReasons, IngredientListReason, IngredientReasonStatus } from './IngredientListReason'
import { hasUnspecifiedAvoidanceIngredient, ingredientAvoidanceWording } from './ingredient-disclosure'
import { fetchCatalog, fetchCatalogPackageLabels, fetchCatalogIngredientFacts, fetchExploreEnergy, type ExploreEnergy, type CatalogProduct } from './api'
import { EnergyRefine, EnergyResult, canRefineEnergy, energyBound, energyText, usableEnergy } from './energy-refine'
import {
  navigationSearch,
  parseNavigationState,
  sanitizeProductNavigation,
  type CompareTab,
  type DetailTab,
  type NavigationState,
} from './navigation-state'
import {
  createInitialSwitchSession,
  createSwitchSessionSnapshot,
  parseSwitchSessionSnapshot,
  readSwitchSession,
  sanitizeSwitchSessionForCatalog,
  writeSwitchSession,
  type SwitchHistoryAction,
  type SwitchHistoryEntry,
  type SwitchSessionSnapshot,
  type SwitchSessionState,
  type SwitchStep,
} from './switch-session'
import {
  INITIAL_REFINE,
  INGREDIENT_AVOID_OPTIONS,
  INGREDIENT_AVOID_LABELS,
  INITIAL_SEARCH,
  countActiveConditions,
  evaluateCatalog,
  evaluateComparisonCriteria,
  lookupCatalog,
  hasRepresentativePackageOnly,
  lookupQueryWithoutPackage,
  matchingPackageLabels,
  matchesBrandQuery,
  toggleValue,
  type CandidateEvaluation,
  type ComparisonCriteriaDifference,
  type RefineState,
  type SearchState,
} from './search'

const FEED_TYPES = [['건식', '건식'], ['습식', '습식'], ['동결건조', '동결건조']] as const
const LIFE_STAGES = [
  ['kitten', '키튼'], ['adult', '성묘'], ['senior', '시니어'], ['all_life_stages', '전연령'],
  ['gestation_lactation_and_kitten', '임신·수유·키튼'],
] as const
const TARGETS = [['indoor', '실내묘'], ['sterilized', '중성화묘']] as const
const FEATURES = [
  ['weight_management', '체중 관리'], ['stool', '변 상태'], ['hairball', '헤어볼'], ['digestive', '소화'],
  ['urinary', '요로'], ['skin_coat', '피부·피모'], ['dental', '덴탈'],
] as const
const RECIPE_FAMILIES = [['poultry', '가금류'], ['meat', '육류'], ['fish', '생선']] as const
const FEED_TYPE_LABELS = Object.fromEntries(FEED_TYPES)
const LIFE_STAGE_LABELS = Object.fromEntries(LIFE_STAGES)
const TARGET_LABELS = Object.fromEntries(TARGETS)
const FEATURE_LABELS = Object.fromEntries(FEATURES)
const RECIPE_FAMILY_LABELS = Object.fromEntries(RECIPE_FAMILIES)

function orderReviewedCandidates(items: CandidateEvaluation[]) {
  const needsReview = (item: CandidateEvaluation) => item.unknowns.length > 0 || Boolean(item.ingredientInsufficient?.length)
  return [...items.filter(item => !needsReview(item)), ...items.filter(needsReview)]
}
const RECIPE_DETAIL_LABELS: Record<string, string> = {
  carp: '잉어', crab: '게', duck_liver: '오리 간', pollock: '폴락', rockfish: '볼락류', sole: '가자미류(Sole)', squid: '오징어',
  eel: '장어', possum: '주머니쥐', veal: '송아지', beef_heart: '소 심장', lamb_heart: '양 심장', scallop: '가리비',
  chicken: '닭', duck: '오리', turkey: '칠면조', beef: '소', lamb: '양', rabbit: '토끼', salmon: '연어',
  tuna: '참치', herring: '청어', mackerel: '고등어', trout: '송어', cod: '대구', pork: '돼지', venison: '사슴',
  anchovy: '멸치', beef_liver: '소 간', bonito: '보니토(Bonito)', bream: '도미류(Bream)', cheese: '치즈',
  chicken_liver: '닭 간', coconut_oil: '코코넛오일', egg: '계란', goat: '염소', goose: '거위', green_mussel: '초록홍합',
  haddock: '해덕대구', hoki: '호키', kahawai: 'Kahawai', mussel: '홍합류', mutton: '양고기(Mutton)', pheasant: '꿩',
  poultry_hearts: '가금류 심장', poultry_liver: '가금류 간', pumpkin: '호박', quail: '메추리', rice: '쌀', rooster: '수탉',
  sardine: '정어리', sea_bass: '농어류(Sea bass)', sea_bream: '도미류(Sea bream)', shirasu: '치어(Shirasu)', shrimp: '새우',
  skipjack_tuna: '가다랑어(Skipjack tuna)', southern_blue_whiting: '남방청대구', tuna_roe: '참치알', wallaby: '왈라비',
  whitefish: '흰살생선', wild_boar: '야생 멧돼지',
}
const RECIPE_TRAIT_LABELS: Record<string, string> = { grain_free: 'Grain-Free 표기' }

type Mode = 'switch' | 'explore' | 'lookup'
type Screen = 'home' | 'workspace'
type ArraySearchField = 'feedType' | 'lifeStage' | 'officialTargets' | 'features' | 'recipeFamilies' | 'ingredientAvoidTerms'
type Option = readonly [string, string]
type ListRestore = { scrollTop: number; documentScrollTop?: number; visibleCount: number; focusId: string | null }
type HistoryPayload = {
  catfoodDetailEntry?: boolean
  catfoodCompareEntry?: boolean
  catfoodComparePair?: string[]
  catfoodCompareEdited?: boolean
  catfoodList?: ListRestore
  catfoodConditionEdit?: { list: ListRestore; fromEmpty: boolean }
  catfoodGeneral?: string
  catfoodSwitch?: SwitchSessionSnapshot
  catfoodSwitchEntry?: SwitchHistoryEntry
  catfoodSwitchParentStep?: SwitchStep
}

function invalidSwitchHistoryEntry(entry: SwitchHistoryEntry | null, before: SwitchSessionState, after: SwitchSessionState) {
  return entry === 'detail' && !after.detailProductId
    || entry === 'compare' && !after.compareOpen
    || entry === 'step' && before.step !== after.step
}

function optionLabel(value: string, labels: Record<string, string>) { return labels[value] ?? value.replaceAll('_', ' ') }
function compactList(values: string[], labels: Record<string, string>, max = 3) {
  if (!values.length) return ''
  const shown = values.slice(0, max).map((value) => optionLabel(value, labels))
  return values.length > max ? `${shown.join(' · ')} +${values.length - max}` : shown.join(' · ')
}
function countAdditionalConditions(search: SearchState) {
  return search.officialTargets.length + search.features.length + search.recipeFamilies.length + Number(search.grainFree)
}
function additionalConditionLabels(search: SearchState) {
  const values = [
    ...search.officialTargets.map((value) => optionLabel(value, TARGET_LABELS)),
    ...search.features.map((value) => optionLabel(value, FEATURE_LABELS)),
    ...search.recipeFamilies.map((value) => optionLabel(value, RECIPE_FAMILY_LABELS)),
  ]
  if (search.grainFree) values.push('Grain-Free 표기')
  return values
}
function isStandaloneSharedCompare(navigation: NavigationState, history: HistoryPayload | null) {
  return navigation.screen === 'workspace' && navigation.mode === 'lookup' && navigation.compareOpen && navigation.compareIds.length > 1
    && !history?.catfoodCompareEntry && !navigation.lookupQuery.trim() && !navigation.comparisonCriteriaApplied
    && !navigation.selectedId && !navigation.detailProductId
}
function avoidanceCriteriaLabel(terms: SearchState['ingredientAvoidTerms']) {
  return terms?.length ? '피하고 싶은 원료 · ' + terms.map(term => optionLabel(term, INGREDIENT_AVOID_LABELS)).join(' · ') : null
}
function packageOptionLabels(product: CatalogProduct): string[] {
  const labels = product.available_package_labels ?? []
  if (labels.length) return labels
  const size = product.representative_package_size_text ?? '판매 규격 미확인'
  const units = product.representative_units_per_sale ?? null
  return [units && units > 1 ? `${size} × ${units}` : size]
}
function catalogPackageHeading(product: CatalogProduct): string {
  return hasRepresentativePackageOnly(product)
    ? '대표 판매 규격'
    : '판매 규격'
}
function packageOptionsLabel(product: CatalogProduct) {
  return packageOptionLabels(product).join(' · ')
}
function relationLabel(value: string) {
  const separator = value.indexOf(':')
  if (separator < 0) return value
  const group = value.slice(0, separator), raw = value.slice(separator + 1)
  if (group === '형태') return optionLabel(raw, FEED_TYPE_LABELS)
  if (group === '생애주기') return optionLabel(raw, LIFE_STAGE_LABELS)
  if (group === '대상') return optionLabel(raw, TARGET_LABELS)
  if (group === '기능') return optionLabel(raw, FEATURE_LABELS)
  if (group === '계열') return optionLabel(raw, RECIPE_FAMILY_LABELS)
  if (group === '세부') return optionLabel(raw, RECIPE_DETAIL_LABELS)
  if (group === '특성' && raw === 'grain_free') return 'Grain-Free 표기'
  return raw.replaceAll('_', ' ')
}
function unknownLabel(value: string) {
  if (value.startsWith('기능:')) return optionLabel(value.slice('기능:'.length), FEATURE_LABELS)
  return value.replace('공식 대상 ·', '제품 표기 대상 ·').replace('레시피 계열 ·', '레시피 종류 ·').replace('제품 표기 생애주기', '제품 표기 연령')
}
function comparisonDifferenceLabel(difference: ComparisonCriteriaDifference) {
  if (difference.kind === 'brand') return `브랜드 · ${difference.productValues.join(' · ')} (선택 ${difference.selectedValues.join(' 또는 ')})`
  if (difference.kind === 'feedType') {
    return `사료 형태 · ${difference.productValues.map((value) => optionLabel(value, FEED_TYPE_LABELS)).join(' · ')} (선택 ${difference.selectedValues.map((value) => optionLabel(value, FEED_TYPE_LABELS)).join(' 또는 ')})`
  }
  if (difference.kind === 'lifeStage') {
    return `대상 연령 · ${difference.productValues.map((value) => optionLabel(value, LIFE_STAGE_LABELS)).join(' · ')} (선택 ${difference.selectedValues.map((value) => optionLabel(value, LIFE_STAGE_LABELS)).join(' 또는 ')})`
  }
  const productValues = difference.productValues.slice(0, 3).map((value) => optionLabel(value, RECIPE_DETAIL_LABELS))
  const productLabel = difference.productValues.length > 3 ? `${productValues.join(' · ')} 외 ${difference.productValues.length - 3}개` : productValues.join(' · ')
  const selectedLabel = difference.selectedValues.map((value) => optionLabel(value, RECIPE_DETAIL_LABELS)).join(' 또는 ')
  return `주요 레시피 · ${productLabel} (선택 ${selectedLabel})`
}
function comparisonCriteriaLabels(search: SearchState, refine: RefineState) {
  const values: string[] = []
  if (search.feedType.length) values.push(`사료 형태 · ${search.feedType.map(value => optionLabel(value, FEED_TYPE_LABELS)).join(' 또는 ')}`)
  if (search.lifeStage.length) values.push(`연령 · ${search.lifeStage.map(value => optionLabel(value, LIFE_STAGE_LABELS)).join(' 또는 ')}`)
  values.push(
    ...search.officialTargets.map((value) => `제품 표기 대상 · ${optionLabel(value, TARGET_LABELS)}`),
    ...search.features.map((value) => `제품 특징 · ${optionLabel(value, FEATURE_LABELS)}`),
    ...search.recipeFamilies.map((value) => `레시피 종류 · ${optionLabel(value, RECIPE_FAMILY_LABELS)}`),
  )
  const avoidanceLabel = avoidanceCriteriaLabel(search.ingredientAvoidTerms)
  if (avoidanceLabel) values.push(avoidanceLabel)
  if (search.grainFree) values.push('레시피 특성 · Grain-Free 표기')
  if (refine.brands?.length) values.push('브랜드 · ' + refine.brands.join(' 또는 '))
  if (energyBound(search, refine) != null) values.push('열량 · ' + energyText(refine.energyMax!) + ' 이하 · 미확인 포함')
  if (refine.recipeDetails.length) values.push(`주요 레시피 · ${refine.recipeDetails.map((value) => optionLabel(value, RECIPE_DETAIL_LABELS)).join(' 또는 ')}`)
  return values
}
function exploreCriteriaSnapshot(search: SearchState, refine: RefineState): DecisionCriterion[] {
  const criteria: DecisionCriterion[] = []
  search.feedType.forEach(value => criteria.push({ axis: 'feed_type', value, role: 'hard_constraint', source: 'user_selected' }))
  search.lifeStage.forEach(value => criteria.push({ axis: 'life_stage', value, role: 'hard_constraint', source: 'user_selected' }))
  search.officialTargets.forEach((value) => criteria.push({ axis: 'official_target', value, role: 'desired', source: 'user_selected' }))
  search.features.forEach((value) => criteria.push({ axis: 'feature', value, role: 'desired', source: 'user_selected' }))
  search.recipeFamilies.forEach((value) => criteria.push({ axis: 'recipe_family', value, role: 'desired', source: 'user_selected' }))
  if (search.grainFree) criteria.push({ axis: 'official_recipe_trait', value: 'grain_free', role: 'desired', source: 'user_selected' })
  search.ingredientAvoidTerms?.forEach((value) => criteria.push({ axis: 'ingredient', value, role: 'ingredient_avoid', source: 'user_selected' }))
  refine.brands?.forEach((value) => criteria.push({ axis: 'brand', value, role: 'hard_constraint', source: 'user_selected' }))
  refine.recipeDetails.forEach((value) => criteria.push({ axis: 'recipe_detail', value, role: 'evidence_required', source: 'user_selected' }))
  return criteria
}
function exploreRunKey(search: SearchState, refine: RefineState): string {
  return JSON.stringify([{ ...search, feedType: [...search.feedType].sort(), lifeStage: [...search.lifeStage].sort(), ingredientAvoidTerms: [...(search.ingredientAvoidTerms ?? [])].sort() }, { ...refine, brands: [...(refine.brands ?? [])].sort() }])
}

function FilterButtons({ options, selected, onToggle }: { options: readonly Option[]; selected: string[]; onToggle: (value: string) => void }) {
  return <div className="choice-grid">{options.map(([value, label]) => <button className={selected.includes(value) ? 'choice is-active' : 'choice'} key={value} onClick={() => onToggle(value)} type="button" aria-pressed={selected.includes(value)}>{label}</button>)}</div>
}
function FilterSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <section className="filter-section"><div className="filter-heading"><span>{title}</span>{hint ? <span className="filter-hint">{hint}</span> : null}</div>{children}</section>
}
function ValueList({ values, labels = {} }: { values: string[]; labels?: Record<string, string> }) {
  if (!values.length) return null
  return <div className="inspector-tags">{values.map((value) => <span className="data-tag" key={value}>{optionLabel(value, labels)}</span>)}</div>
}
function Definition({ label, children }: { label: string; children: ReactNode }) { return <div className="definition"><dt>{label}</dt><dd>{children}</dd></div> }
function SummaryRow({ label, value }: { label: string; value: string }) { return <div className="condition-summary-row"><span>{label}</span><strong>{value}</strong></div> }
function ProductImage({ product, className }: { product: CatalogProduct; className: string }) {
  if (!product.display_image_url) return <div className={`${className} image-placeholder`}>이미지 없음</div>
  return <img alt="" className={className} loading="lazy" src={product.display_image_url} onError={(event) => { event.currentTarget.style.visibility = 'hidden' }} />
}
function RelationSummary({ evaluation, ingredientVerdicts, children }: { evaluation: CandidateEvaluation; ingredientVerdicts: Array<{ term: string } & ReturnType<typeof ingredientAvoidanceWording>>; children?: ReactNode }) {
  const confirmed = evaluation.confirmedMatches.map(relationLabel), unknown = evaluation.unknowns.map(unknownLabel)
  if (!confirmed.length && !unknown.length && !ingredientVerdicts.length) return <p className="result-relation-empty">추가 조건 없음</p>
  return <div className="result-relations">
    {confirmed.length ? <div className="relation-line is-confirmed"><span>확인된 조건</span><strong>{confirmed.slice(0, 3).join(' · ')}{confirmed.length > 3 ? ` 외 ${confirmed.length - 3}개` : ''}</strong></div> : null}
    {unknown.length ? <div className="relation-line is-unknown"><span>미확인 조건</span><strong>{unknown.slice(0, 2).join(' · ')}{unknown.length > 2 ? ` 외 ${unknown.length - 2}개` : ''}</strong></div> : null}
    {ingredientVerdicts.map(({ term, state, summary, sourcePhrase }) => (
      <div className={`relation-line is-ingredient-verdict${state === 'unknown' || sourcePhrase ? ' is-unknown' : ''}`} key={term}>
        <span>{optionLabel(term, INGREDIENT_AVOID_LABELS)} 포함 여부</span><strong>{summary}</strong>
      </div>
    ))}
    {children}
  </div>
}

export default function App() {
  const [restartJourneyOpen, setRestartJourneyOpen] = useState(false)
  const [journeyClearFailed, setJourneyClearFailed] = useState(false)
  const [pendingSwitchProductId, setPendingSwitchProductId] = useState<string | null>(null)
  const [copyJourneyOpen, setCopyJourneyOpen] = useState(false)
  const [initialNavigation] = useState(() => parseNavigationState(typeof window === 'undefined' ? '' : window.location.search))
  const [initialSwitchSession] = useState(() => {
    if (typeof window === 'undefined') return createInitialSwitchSession()
    const fromHistory = parseSwitchSessionSnapshot((window.history.state as HistoryPayload | null)?.catfoodSwitch)
    const saved = readSwitchSession()
    return fromHistory && (!saved || fromHistory.restartId === saved.restartId)
      ? fromHistory
      : saved ?? createInitialSwitchSession()
  })
  const [screen, setScreen] = useState<Screen>(initialNavigation.screen)
  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([])
  const [packageLabels, setPackageLabels] = useState<Map<string, string[]> | null>(null)
  const products = useMemo(() => packageLabels ? catalogProducts.map(product => ({
    ...product,
    available_package_labels: packageLabels.get(product.product_id) ?? [],
  })) : catalogProducts, [catalogProducts, packageLabels])
  const [mode, setMode] = useState<Mode>(initialNavigation.mode)
  const [search, setSearch] = useState<SearchState>(initialNavigation.search)
  const [draftSearch, setDraftSearch] = useState<SearchState>(initialNavigation.search)
  const [refine, setRefine] = useState<RefineState>(initialNavigation.refine)
  const [energyRows, setEnergyRows] = useState<ExploreEnergy[] | null>(null)
  const [energyRequested, setEnergyRequested] = useState(false)
  const [energyLoading, setEnergyLoading] = useState(false)
  const [energyError, setEnergyError] = useState(false)
  const [energyRetry, setEnergyRetry] = useState(0)
  const [comparisonCriteriaApplied, setComparisonCriteriaApplied] = useState(initialNavigation.comparisonCriteriaApplied)
  const [editingConditions, setEditingConditions] = useState(initialNavigation.editingConditions)
  const [lookupQuery, setLookupQuery] = useState(initialNavigation.lookupQuery)
  const [switchSession, setSwitchSession] = useState<SwitchSessionState>(initialSwitchSession)
  const [missingSwitchCurrent, setMissingSwitchCurrent] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(initialNavigation.selectedId)
  const [visibleCount, setVisibleCount] = useState(initialNavigation.visibleCount)
  const [recipeSearch, setRecipeSearch] = useState('')
  const [brandSearch, setBrandSearch] = useState('')
  const [showAllBrands, setShowAllBrands] = useState(false)
  const [showAllRecipes, setShowAllRecipes] = useState(false)
  const [showAllAvoidIngredients, setShowAllAvoidIngredients] = useState(false)
  const [mobileRefineOpen, setMobileRefineOpen] = useState(false)
  const [mobileAdditionalOpen, setMobileAdditionalOpen] = useState(() => countAdditionalConditions(initialNavigation.search) > 0)
  const [compareIds, setCompareIds] = useState<string[]>(initialNavigation.compareIds)
  const [compareOpen, setCompareOpen] = useState(initialNavigation.compareOpen)
  const [compareTab, setCompareTab] = useState<CompareTab>(initialNavigation.compareTab)
  const [detailProductId, setDetailProductId] = useState<string | null>(initialNavigation.detailProductId)
  const [detailTab, setDetailTab] = useState<DetailTab>(initialNavigation.detailTab)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [packageStatus, setPackageStatus] = useState<'loading' | 'loaded' | 'error'>('loading')
  const packageRequest = useRef<AbortController | null>(null)
  const moreResultsFocus = useRef<{ trigger: HTMLButtonElement; added: Set<string> } | null>(null)
  const pendingRestore = useRef<ListRestore | null>(null)
  const conditionApplyFocus = useRef(false)
  const conditionEditFocus = useRef(false)
  const conditionReturnFocus = useRef<'bar' | 'empty' | null>(null)
  const quickViewListRestore = useRef<ListRestore | null>(initialNavigation.selectedId
    ? ((typeof window !== 'undefined' ? window.history.state : null) as HistoryPayload | null)?.catfoodList ?? null : null)
  const pendingCompareReturnIds = useRef<string[] | null>(
    initialNavigation.compareOpen && (window.history.state as HistoryPayload | null)?.catfoodCompareEdited ? initialNavigation.compareIds : null,
  )
  const pendingAvoidanceOverview = useRef(false)
  const compareDockButtonRef = useRef<HTMLButtonElement | null>(null)
  const returnToCompareDock = useRef(false)
  const focusRecoveredCompare = useRef(false)
  const switchSessionRef = useRef<SwitchSessionState>(initialSwitchSession)
  const generalNavigationRef = useRef<NavigationState>(
    initialNavigation.mode !== 'switch' ? initialNavigation
      : parseNavigationState(((typeof window !== 'undefined' ? window.history.state : null) as HistoryPayload | null)?.catfoodGeneral ?? ''),
  )
  const pendingSwitchPopPatch = useRef<Partial<SwitchSessionState> | null>(null)
  const switchHistoryEntryRef = useRef<SwitchHistoryEntry | null>(
    ((typeof window !== 'undefined' ? window.history.state : null) as HistoryPayload | null)?.catfoodSwitchEntry ?? null,
  )
  const exploreRunId = useRef<string | null>(null)
  const exploreRunGeneration = useRef(0)
  const exploreRunTail = useRef<Promise<string | null>>(Promise.resolve(null))
  const exploreRunStateKey = useRef<string | null>(null)
  const mobileRefineToggleRef = useRef<HTMLButtonElement | null>(null)
  const quickViewCloseRef = useRef<HTMLButtonElement | null>(null)
  const quickViewCompareToggleRef = useRef<HTMLButtonElement>(null)
  const quickViewManageCompareRef = useRef<HTMLButtonElement>(null)
  const quickViewCompareReturn = useRef<string | null>(null)
  const quickViewReturnId = useRef<string | null>(null)
  const quickViewFocusReturnPending = useRef(false)
  // The long-lived history listener must use the last successful catalog,
  // not the loading state captured when the listener was registered.
  const loadedCatalogIds = useRef<Set<string> | null>(null)
  const catalogRequestId = useRef(0)
  const catalogRequest = useRef<{ id: number; controller: AbortController } | null>(null)

  const [ingredientStatus, setIngredientStatus] = useState<CatalogIngredientLoad['status']>('idle')
  const ingredientStatusRef = useRef<CatalogIngredientLoad['status']>('idle')
  const ingredientRequest = useRef<AbortController | null>(null)
  function loadIngredientFacts(retry = false) {
    if (loading || error || !products.length || ingredientRequest.current || ingredientStatusRef.current === 'loaded'
      || (ingredientStatusRef.current === 'error' && !retry)) return
    const controller = new AbortController()
    const generation = catalogRequestId.current
    ingredientRequest.current = controller
    ingredientStatusRef.current = 'loading'; setIngredientStatus('loading')
    void fetchCatalogIngredientFacts(products.map(product => product.product_id), controller.signal).then(rows => {
      if (controller.signal.aborted || generation !== catalogRequestId.current || ingredientRequest.current !== controller) return
      const byId = new Map(rows.map(row => [row.product_id, row]))
      setCatalogProducts(current => current.map(product => ({ ...product, ...byId.get(product.product_id)! })))
      ingredientStatusRef.current = 'loaded'; setIngredientStatus('loaded')
    }).catch(() => {
      if (controller.signal.aborted || generation !== catalogRequestId.current || ingredientRequest.current !== controller) return
      ingredientStatusRef.current = 'error'; setIngredientStatus('error')
    }).finally(() => { if (ingredientRequest.current === controller) ingredientRequest.current = null })
  }
  const ingredientLoad: CatalogIngredientLoad = { status: ingredientStatus, onRequest: () => loadIngredientFacts(), onRetry: () => loadIngredientFacts(true) }
  const ingredientConditionsPending = Boolean(search.ingredientAvoidTerms?.length) && ingredientStatus !== 'loaded'
  useCatalogIngredients(ingredientLoad, !loading && !error && screen === 'workspace' && mode !== 'switch' && !detailProductId
    && Boolean(search.ingredientAvoidTerms?.length) && (mode === 'explore' && !editingConditions || compareOpen && comparisonCriteriaApplied))

  function restoreSwitchSession(next: SwitchSessionState) {
    const validIds = loadedCatalogIds.current
    const resolved = validIds ? sanitizeSwitchSessionForCatalog(next, validIds) : next
    if (next.currentProductId && !resolved.currentProductId) setMissingSwitchCurrent(true)
    else if (resolved.currentProductId || resolved.restartId !== switchSessionRef.current.restartId) setMissingSwitchCurrent(false)
    switchSessionRef.current = resolved
    setSwitchSession(resolved)
    writeSwitchSession(resolved)
    return resolved
  }
  function commitSwitchSession(
    update: SwitchSessionState | ((current: SwitchSessionState) => SwitchSessionState),
    action: SwitchHistoryAction = 'replace',
    entry?: SwitchHistoryEntry | null,
  ) {
    const current = switchSessionRef.current
    const next = typeof update === 'function' ? update(current) : update
    if (next === current && action === 'replace' && entry === undefined) return
    if (next.currentProductId || next.restartId !== current.restartId) setMissingSwitchCurrent(false)
    switchSessionRef.current = next
    setSwitchSession(next)
    writeSwitchSession(next)
    const url = `${window.location.pathname}${window.location.search}${window.location.hash}`
    if (action === 'push') {
      const payload: HistoryPayload = { catfoodSwitch: createSwitchSessionSnapshot(next), catfoodGeneral: navigationSearch({ ...generalNavigationRef.current, screen: 'workspace' }) }
      if (entry) payload.catfoodSwitchEntry = entry
      if (entry === 'step') payload.catfoodSwitchParentStep = current.step
      switchHistoryEntryRef.current = entry ?? null
      window.history.pushState(payload, '', url)
      return
    }
    const payload = { ...((window.history.state ?? {}) as HistoryPayload), catfoodSwitch: createSwitchSessionSnapshot(next) }
    if (entry !== undefined) {
      if (entry) payload.catfoodSwitchEntry = entry
      else delete payload.catfoodSwitchEntry
      if (entry !== 'step') delete payload.catfoodSwitchParentStep
      switchHistoryEntryRef.current = entry ?? null
    }
    window.history.replaceState(payload, '', url)
  }
  function backSwitchHistory(fallback: SwitchSessionState, patch?: Partial<SwitchSessionState>) {
    const payload = (window.history.state ?? {}) as HistoryPayload
    const entry = payload.catfoodSwitchEntry
    if (entry === 'step') {
      if (payload.catfoodSwitchParentStep === fallback.step) {
        pendingSwitchPopPatch.current = patch ?? null
        window.history.back()
        return
      }
      commitSwitchSession(patch ? { ...fallback, ...patch } : fallback, 'replace', null)
      return
    }
    if (entry) {
      pendingSwitchPopPatch.current = patch ?? null
      window.history.back()
      return
    }
    commitSwitchSession(patch ? { ...fallback, ...patch } : fallback, 'replace', null)
  }

  function snapshot(overrides: Partial<NavigationState> = {}): NavigationState {
    return { mode, screen, lookupQuery, search, refine, comparisonCriteriaApplied, editingConditions, selectedId, visibleCount, compareIds, compareOpen, compareTab, detailProductId, detailTab, ...overrides }
  }
  function urlFor(next: NavigationState) { return `${window.location.pathname}${navigationSearch(next)}${window.location.hash}` }
  function navigationPayload(next: NavigationState, payload: HistoryPayload): HistoryPayload {
    if (next.mode !== 'switch') generalNavigationRef.current = next
    return {
      ...payload,
      catfoodGeneral: navigationSearch({ ...generalNavigationRef.current, screen: 'workspace' }),
      catfoodSwitch: createSwitchSessionSnapshot(switchSessionRef.current),
    }
  }
  function replaceHistory(next: NavigationState, payload: HistoryPayload = (window.history.state ?? {}) as HistoryPayload) {
    window.history.replaceState(navigationPayload(next, payload), '', urlFor(next))
  }
  function pushHistory(next: NavigationState, payload: HistoryPayload = {}) {
    window.history.pushState(navigationPayload(next, payload), '', urlFor(next))
  }
  function applyNavigation(next: NavigationState, restore?: ListRestore | null) {
    setMode(next.mode); setScreen(next.screen); setLookupQuery(next.lookupQuery); setSearch(next.search); setDraftSearch(next.search); setRefine(next.refine)
    setComparisonCriteriaApplied(next.comparisonCriteriaApplied); setEditingConditions(next.editingConditions); setSelectedId(next.selectedId); setVisibleCount(next.visibleCount); setCompareIds(next.compareIds)
    setCompareOpen(next.compareOpen); setCompareTab(next.compareTab); setDetailProductId(next.detailProductId); setDetailTab(next.detailTab)
    setMobileAdditionalOpen(next.editingConditions && countAdditionalConditions(next.search) > 0)
    quickViewListRestore.current = next.selectedId ? restore ?? null : null
    pendingRestore.current = next.selectedId ? null : restore ?? null
  }
  function loadPackageLabels() {
    if (packageRequest.current) return
    const controller = new AbortController()
    packageRequest.current = controller
    const catalogId = catalogRequestId.current
    setPackageStatus('loading')
    void fetchCatalogPackageLabels(controller.signal).then(labels => {
      if (controller.signal.aborted || catalogId !== catalogRequestId.current) return
      setPackageLabels(labels)
      setPackageStatus('loaded')
    }).catch(() => {
      if (!controller.signal.aborted && catalogId === catalogRequestId.current) setPackageStatus('error')
    }).finally(() => {
      if (packageRequest.current === controller) packageRequest.current = null
    })
  }
  function retryResultPackages() {
    document.getElementById('research-results-title')?.focus()
    loadPackageLabels()
  }
  function retryWorkspaceCatalog(event: MouseEvent<HTMLButtonElement>, headingId: string) {
    // The error button unmounts as soon as the retry starts. Move keyboard
    // focus once, before the read, and never move it on a late response.
    if (event.currentTarget === document.activeElement) {
      document.getElementById(headingId)?.focus({ preventScroll: true })
    }
    loadCatalog()
  }
  function loadCatalog() {
    if (catalogRequest.current) return
    loadedCatalogIds.current = null
    ingredientRequest.current?.abort(); ingredientRequest.current = null
    ingredientStatusRef.current = 'idle'; setIngredientStatus('idle')
    packageRequest.current?.abort(); packageRequest.current = null
    setPackageLabels(null)
    const id = ++catalogRequestId.current
    const controller = new AbortController()
    catalogRequest.current = { id, controller }
    setLoading(true)
    setError(null)
    void fetchCatalog(controller.signal).then((data) => {
      if (catalogRequest.current?.id !== id || controller.signal.aborted) return
      loadedCatalogIds.current = new Set(data.map(product => product.product_id))
      setEnergyRows(null)
      setCatalogProducts(data)
      setError(null)
    }).catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      if (catalogRequest.current?.id === id && !controller.signal.aborted) {
        packageRequest.current?.abort(); packageRequest.current = null
        setError('잠시 후 다시 시도해 주세요.')
      }
    }).finally(() => {
      if (catalogRequest.current?.id !== id) return
      catalogRequest.current = null
      if (!controller.signal.aborted) setLoading(false)
    })
    loadPackageLabels()
  }

  useEffect(() => {
    writeSwitchSession(switchSessionRef.current)
    const previous = (window.history.state ?? {}) as HistoryPayload
    const payload = { ...previous, catfoodSwitch: createSwitchSessionSnapshot(switchSessionRef.current) }
    if (previous.catfoodSwitch && previous.catfoodSwitch.state.restartId !== switchSessionRef.current.restartId) {
      delete payload.catfoodSwitchEntry
      delete payload.catfoodSwitchParentStep
      switchHistoryEntryRef.current = null
    }
    window.history.replaceState(navigationPayload(initialNavigation, payload), '', window.location.href)
  }, [])

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      let payload = (event.state ?? {}) as HistoryPayload
      const incoming = parseSwitchSessionSnapshot(payload.catfoodSwitch)
      const sameWork = !incoming || incoming.restartId === switchSessionRef.current.restartId
      const restored = sameWork ? incoming : switchSessionRef.current
      if (typeof payload.catfoodGeneral === 'string') generalNavigationRef.current = parseNavigationState(payload.catfoodGeneral)
      const previousSwitchEntry = switchHistoryEntryRef.current
      let incomingSwitchEntry = sameWork ? payload.catfoodSwitchEntry ?? null : null
      let patch = sameWork ? pendingSwitchPopPatch.current : null
      pendingSwitchPopPatch.current = null
      if (
        sameWork && !patch
        && (previousSwitchEntry === 'compare' || previousSwitchEntry === 'detail')
        && incomingSwitchEntry !== 'detail'
        && restored
        && !restored.compareOpen
      ) {
        const { compareIds, compareCandidateId, compareTab } = switchSessionRef.current
        patch = { compareIds, compareCandidateId, compareTab }
      }
      if (restored || patch) {
        const snapshot = patch ? { ...(restored ?? switchSessionRef.current), ...patch } : restored ?? switchSessionRef.current
        const next = restoreSwitchSession(snapshot)
        const repaired = next !== snapshot
        if (patch || !sameWork || repaired) {
          payload = { ...payload, catfoodSwitch: createSwitchSessionSnapshot(next) }
          if (!sameWork || repaired && invalidSwitchHistoryEntry(incomingSwitchEntry, snapshot, next)) {
            delete payload.catfoodSwitchEntry
            delete payload.catfoodSwitchParentStep
            incomingSwitchEntry = null
          }
          window.history.replaceState(payload, '', window.location.href)
        }
      }
      switchHistoryEntryRef.current = incomingSwitchEntry
      const restore = payload.catfoodList ?? null
      const parsed = parseNavigationState(window.location.search)
      let next = parsed
      if (pendingCompareReturnIds.current !== null && !parsed.compareOpen) {
        next = { ...parsed, compareIds: pendingCompareReturnIds.current, compareOpen: false, compareTab: 'overview' }
        pendingCompareReturnIds.current = null
      }
      const known = loadedCatalogIds.current
      if (known && next.screen === 'workspace' && next.mode !== 'switch' && !isStandaloneSharedCompare(next, payload)) {
        const compareIds = next.compareIds.filter(id => known.has(id))
        if (compareIds.length !== next.compareIds.length) {
          next = { ...next, compareIds, compareOpen: next.compareOpen && compareIds.length > 0, compareTab: compareIds.length > 0 ? next.compareTab : 'overview' }
        }
      }
      applyNavigation(next, restore)
      if (next !== parsed) replaceHistory(next, payload)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  useEffect(() => {
    if (mode !== 'explore' || editingConditions || selectedId || compareOpen || detailProductId) {
      setMobileRefineOpen(false)
    }
  }, [mode, editingConditions, selectedId, compareOpen, detailProductId])
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(max-width: 980px)')
    const handleChange = (event: MediaQueryListEvent) => {
      const panel = document.getElementById('mobile-recipe-refine-panel')
      const activeElement = document.activeElement
      if (event.matches) {
        if (activeElement instanceof HTMLElement && panel?.contains(activeElement)) {
          setMobileRefineOpen(true)
        }
        return
      }
      setMobileRefineOpen(false)
      if (activeElement === mobileRefineToggleRef.current) {
        window.setTimeout(() => document.querySelector<HTMLInputElement>('#mobile-recipe-refine-panel .recipe-search')?.focus(), 0)
      }
    }
    media.addEventListener('change', handleChange)
    return () => media.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    loadCatalog()
    return () => {
      const request = catalogRequest.current
      catalogRequest.current = null
      loadedCatalogIds.current = null
      catalogRequestId.current += 1
      request?.controller.abort()
      packageRequest.current?.abort(); packageRequest.current = null
      ingredientRequest.current?.abort(); ingredientRequest.current = null
    }
  }, [])
  useEffect(() => {
    if (loading || error) return
    const validIds = new Set(products.map((product) => product.product_id))
    if (products.length) {
      const current = snapshot(), clean = sanitizeProductNavigation(current, validIds, new Set(products.map((product) => product.brand)))
      // Shared detail links need a recoverable unavailable state instead of silently becoming search.
      if (detailWithoutReturnList) clean.detailProductId = current.detailProductId
      if (unavailableSharedCompare) {
        clean.compareIds = current.compareIds
        clean.compareOpen = true
      }
      if (navigationSearch(clean) !== navigationSearch(current)) { applyNavigation(clean); replaceHistory(clean, (window.history.state ?? {}) as HistoryPayload) }
    }
    const currentSwitch = switchSessionRef.current
    const cleanSwitch = sanitizeSwitchSessionForCatalog(currentSwitch, validIds)
    if (cleanSwitch !== currentSwitch) {
      if (currentSwitch.currentProductId && !cleanSwitch.currentProductId) setMissingSwitchCurrent(true)
      const invalidEntry = invalidSwitchHistoryEntry(switchHistoryEntryRef.current, currentSwitch, cleanSwitch)
      commitSwitchSession(cleanSwitch, 'replace', invalidEntry ? null : undefined)
    }
  }, [products, loading, error])
  useEffect(() => {
    if (ingredientConditionsPending || !products.length || mode !== 'explore' || editingConditions || detailProductId || compareOpen) return
    const key = exploreRunKey(search, refine)
    if (exploreRunStateKey.current === key) return
    beginExploreRun(search, refine, 'restored')
  }, [products.length, mode, editingConditions, search, refine, detailProductId, compareOpen, ingredientConditionsPending])

  const energyMax = energyBound(search, refine)
  const energyEligible = screen === 'workspace' && mode !== 'switch' && comparisonCriteriaApplied && canRefineEnergy(search) && (mode === 'lookup' || !editingConditions || compareOpen || Boolean(detailProductId))
  const needsEnergy = energyEligible && (energyRequested || energyMax != null)
  useEffect(() => {
    if (!energyEligible) setEnergyRequested(false)
    if (!needsEnergy || loading || error || !products.length || energyRows != null) { setEnergyLoading(false); return }
    const controller = new AbortController()
    let active = true
    setEnergyLoading(true); setEnergyError(false)
    void fetchExploreEnergy(controller.signal).then(rows => { if (active) setEnergyRows(rows) })
      .catch(() => { if (active && !controller.signal.aborted) setEnergyError(true) })
      .finally(() => { if (active) setEnergyLoading(false) })
    return () => { active = false; controller.abort() }
  }, [needsEnergy, energyEligible, loading, error, products.length, energyRows, energyRetry])
  const energyStatus = energyRows != null ? 'loaded' : energyLoading ? 'loading' : energyError ? 'error' : 'idle'
  const energyByProduct = useMemo(() => new Map((energyRows ?? []).map(row => [row.product_id, row])), [energyRows])
  const baseEvaluated = useMemo(() => ingredientConditionsPending ? [] : evaluateCatalog(products, search, refine), [products, search, refine, ingredientConditionsPending])
  const energyPending = energyMax != null && energyRows == null
  const evaluated = useMemo(() => energyMax == null ? baseEvaluated : energyPending ? [] : baseEvaluated.filter(item => {
    const amount = item.product.feed_type === search.feedType[0] ? usableEnergy(energyByProduct.get(item.product.product_id)) : null
    return amount == null || amount <= energyMax
  }), [baseEvaluated, energyMax, energyPending, energyByProduct, search.feedType])
  const energyKnown = baseEvaluated.filter(item => item.product.feed_type === search.feedType[0] && usableEnergy(energyByProduct.get(item.product.product_id)) != null).length
  const lookupNameOnly = useMemo(() => lookupQueryWithoutPackage(lookupQuery), [lookupQuery])
  const lookupNameMatches = useMemo(() => mode === 'lookup' && lookupNameOnly ? lookupCatalog(products, lookupNameOnly) : [], [mode, lookupNameOnly, products])
  const lookupPackageIncomplete = packageStatus !== 'loaded' && lookupNameMatches.length > 0
  const lookupPackageErrorProduct = packageStatus === 'error' && lookupNameMatches.length === 1 ? lookupNameMatches[0] : null
  const lookupResults = useMemo(() => lookupCatalog(products, lookupQuery), [products, lookupQuery])
  const brandOptions = useMemo(() => {
    const counts = new Map<string, number>()
    products.forEach((product) => { if (product.brand) counts.set(product.brand, (counts.get(product.brand) ?? 0) + 1) })
    return [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b, 'ko-KR'))
  }, [products])
  const visibleBrands = useMemo(() => brandOptions.filter((brand) => matchesBrandQuery(brand, brandSearch)), [brandOptions, brandSearch])
  const displayedBrands = brandSearch.trim() || showAllBrands ? visibleBrands : visibleBrands.filter((brand, index) => index < 8 || refine.brands?.includes(brand))
  const recipeDetails = useMemo(() => {
    const counts = new Map<string, number>()
    products.forEach((product) => new Set(product.recipe_details).forEach((value) => counts.set(value, (counts.get(value) ?? 0) + 1)))
    return [...counts.keys()].sort((a, b) => {
      const frequencyOrder = (counts.get(b) ?? 0) - (counts.get(a) ?? 0)
      if (frequencyOrder) return frequencyOrder
      const displayOrder = optionLabel(a, RECIPE_DETAIL_LABELS).localeCompare(optionLabel(b, RECIPE_DETAIL_LABELS), 'ko-KR')
      return displayOrder || a.localeCompare(b, 'en')
    })
  }, [products])
  const visibleRecipeDetails = useMemo(() => {
    const query = recipeSearch.trim().toLocaleLowerCase('ko-KR')
    return recipeDetails.filter((value) => !query || value.toLocaleLowerCase('en').includes(query) || optionLabel(value, RECIPE_DETAIL_LABELS).toLocaleLowerCase('ko-KR').includes(query))
  }, [recipeDetails, recipeSearch])
  const displayedRecipeDetails = recipeSearch.trim() || showAllRecipes ? visibleRecipeDetails : visibleRecipeDetails.slice(0, 8)
  const unverifiedResultIds = useMemo(() => new Set(evaluated.filter(item =>
    item.unknowns.length > 0 || Boolean(item.ingredientInsufficient?.length)
    || (energyMax != null && (item.product.feed_type !== search.feedType[0] || usableEnergy(energyByProduct.get(item.product.product_id)) == null))
  ).map(item => item.product.product_id)), [evaluated, energyMax, energyByProduct, search.feedType])
  const resultProducts = useMemo(() => mode === 'lookup' ? lookupResults : editingConditions ? [] : [
    ...evaluated.filter(item => !unverifiedResultIds.has(item.product.product_id)),
    ...evaluated.filter(item => unverifiedResultIds.has(item.product.product_id)),
  ].map(item => item.product), [mode, lookupResults, editingConditions, evaluated, unverifiedResultIds])
  const selectedProduct = selectedId ? resultProducts.find((product) => product.product_id === selectedId) ?? null : null
  const selectedEvaluation = selectedProduct && mode === 'explore' ? evaluated.find((item) => item.product.product_id === selectedProduct.product_id) ?? null : null
  const activeConditions = countActiveConditions(search, refine)
  const activeEvidenceConditions = countActiveConditions(search, { recipeDetails: refine.recipeDetails })
  const activeComparisonCriteria = comparisonCriteriaApplied && activeConditions > 0
  const compareCriteria = useMemo(() => activeComparisonCriteria ? comparisonCriteriaLabels(search, refine) : [], [activeComparisonCriteria, search, refine])
  const visibleProducts = resultProducts.slice(0, visibleCount)
  // The same applied avoidance criteria and source wording carry into general
  // comparison from either entry point, but ordinary LOOKUP never preloads them.
  const ingredientSourcesEnabled = screen === 'workspace' && !detailProductId && !loading && !error
    && Boolean(search.ingredientAvoidTerms?.length) && !ingredientConditionsPending
    && (mode === 'explore' && !editingConditions || mode === 'lookup' && compareOpen && activeComparisonCriteria)
  const listReasonsEnabled = ingredientSourcesEnabled && !compareOpen
  const listReasons = useIngredientListReasons(ingredientSourcesEnabled ? compareOpen ? compareIds : [
    ...visibleProducts.map(product => product.product_id),
    ...(selectedProduct ? [selectedProduct.product_id] : []),
  ] : [])
  function resultIngredientVerdict(product: CatalogProduct, term: string) {
    const source = listReasons.byProduct.get(product.product_id)
    const wording = ingredientAvoidanceWording(product, term, source, { compact: 'result' })
    if (!listReasons.isLoaded(product.product_id) && listReasons.status === 'loading' && wording.state === 'unknown') {
      return { ...wording, summary: '원료표 확인 중' }
    }
    return wording
  }
  const compareItems = useMemo<CompareItem[]>(() => compareIds
    .map((id) => products.find((product) => product.product_id === id))
    .filter((product): product is CatalogProduct => Boolean(product))
    .map((product) => {
      if (!activeComparisonCriteria) return { product }
      if (ingredientConditionsPending) return { product }
      const evaluation = evaluateComparisonCriteria(product, search, refine)
      const energyConfirmed: string[] = [], energyUnknown: string[] = [], energyDifferences: string[] = []
      if (energyMax != null) {
        const amount = product.feed_type === search.feedType[0] ? usableEnergy(energyByProduct.get(product.product_id)) : null
        if (product.feed_type !== search.feedType[0]) energyUnknown.push('열량 · 사료 형태가 달라 비교하지 않음')
        else if (energyPending) energyUnknown.push(energyError ? '열량 조회 실패' : '열량 확인 중')
        else if (amount == null) energyUnknown.push('열량 미확인')
        else if (amount <= energyMax) energyConfirmed.push('열량 · ' + energyText(amount) + ' (선택 ' + energyText(energyMax) + ' 이하)')
        else energyDifferences.push('열량 · ' + energyText(amount) + ' (선택 ' + energyText(energyMax) + ' 이하)')
      }
      const brandMatch = '브랜드:' + product.brand
      return {
        product,
        brandMatched: evaluation.confirmedMatches.includes(brandMatch),
        confirmedMatches: [...evaluation.confirmedMatches.filter(value => value !== brandMatch).map(relationLabel), ...energyConfirmed],
        unknowns: [...evaluation.unknowns.map(unknownLabel), ...energyUnknown],
        conditionDifferences: [...evaluation.differences.map(comparisonDifferenceLabel), ...energyDifferences],
        ingredientConflicts: evaluation.ingredientConflicts.map((term) => optionLabel(term, INGREDIENT_AVOID_LABELS)),
        ingredientReviewedNotFound: evaluation.ingredientReviewedNotFound.map((term) => optionLabel(term, INGREDIENT_AVOID_LABELS)),
        ingredientInsufficient: evaluation.ingredientInsufficient.map((term) => optionLabel(term, INGREDIENT_AVOID_LABELS)),
        ingredientReasons: search.ingredientAvoidTerms?.length ? search.ingredientAvoidTerms.map(term => {
          const wording = ingredientAvoidanceWording(product, term, listReasons.byProduct.get(product.product_id), { compact: 'status-first' })
          return { label: optionLabel(term, INGREDIENT_AVOID_LABELS), summary: wording.summary }
        }) : undefined,
      }
    }), [compareIds, products, activeComparisonCriteria, ingredientConditionsPending, search, refine, energyMax, energyByProduct, energyPending, energyError, listReasons.byProduct])
  const detailProduct = detailProductId ? products.find((product) => product.product_id === detailProductId) ?? null : null
  // External /foods/ entries load a detail-only LOOKUP URL without an actual list to return to.
  // Internal detail history and explicit search/condition context retain their normal back path.
  const detailWithoutReturnList = Boolean(detailProductId) && screen === 'workspace' && mode === 'lookup'
    && !(window.history.state as HistoryPayload | null)?.catfoodDetailEntry
    && !lookupQuery.trim() && !comparisonCriteriaApplied && !selectedId && !compareOpen
    && countActiveConditions(search, refine) === 0
  const unavailableSharedDetail = detailWithoutReturnList && !detailProduct && !loading && !error
  const sharedCompareWithoutList = isStandaloneSharedCompare(snapshot(), window.history.state as HistoryPayload | null)
  const unavailableSharedCompare = sharedCompareWithoutList && !loading && !error && compareItems.length < compareIds.length
  const attachRecoveredCompareHeading = useCallback((heading: HTMLHeadingElement | null) => {
    if (!heading || !focusRecoveredCompare.current) return
    focusRecoveredCompare.current = false
    if (document.activeElement === document.body) heading.focus({ preventScroll: true })
  }, [])

  // The comparison lives in a deferred chunk. Focus only after its actual
  // overview node is mounted, not when the navigation state first changes.
  const attachMobileOverview = useCallback((overview: HTMLDivElement | null) => {
    if (!overview || !pendingAvoidanceOverview.current) return
    pendingAvoidanceOverview.current = false
    if (!overview.getClientRects().length) return
    const summary = overview.querySelector<HTMLElement>('.comparison-highlights')
    if (!summary) return
    summary.focus({ preventScroll: true })
    // Start at the pair picker when there are more than two products.
    overview.scrollIntoView({ block: 'start', behavior: 'instant' })
  }, [])
  useLayoutEffect(() => {
    if (editingConditions && conditionEditFocus.current) {
      conditionEditFocus.current = false
      document.querySelector<HTMLElement>('.condition-return')?.focus()
      return
    }
    if (!editingConditions && conditionApplyFocus.current) {
      conditionApplyFocus.current = false
      document.getElementById('research-results-title')?.focus({ preventScroll: true })
      return
    }
    const target = conditionReturnFocus.current
    if (!target || editingConditions) return
    conditionReturnFocus.current = null
    const origin = target === 'empty' ? document.querySelector<HTMLElement>('[data-condition-empty-edit]') : null
    const trigger = origin ?? document.querySelector<HTMLElement>('.criteria-bar > button')
    trigger?.focus({ preventScroll: true })
  }, [editingConditions])

  useLayoutEffect(() => {
    const pending = moreResultsFocus.current
    if (!pending) return
    moreResultsFocus.current = null
    if (document.activeElement !== pending.trigger && document.activeElement !== document.body) return
    // Use rendered order because condition evidence can group results.
    const result = Array.from(document.querySelectorAll<HTMLElement>('.research-result-card[data-product-id]'))
      .find(item => pending.added.has(item.dataset.productId ?? ''))
    result?.focus()
  }, [visibleCount])

  useEffect(() => { if (!compareOpen) pendingAvoidanceOverview.current = false }, [compareOpen])
  useEffect(() => {
    if (compareOpen || !returnToCompareDock.current) return
    returnToCompareDock.current = false
    if (screen !== 'workspace' || mode === 'switch' || selectedId || detailProductId || document.activeElement !== document.body) return
    // The button disappears if the final compared product was removed.
    const target = compareDockButtonRef.current ?? document.getElementById('research-results-title')
    target?.focus({ preventScroll: true })
  }, [compareOpen, screen, mode, selectedId, detailProductId])

  useEffect(() => {
    if (!pendingRestore.current || editingConditions || screen !== 'workspace' || selectedId || detailProductId || compareOpen || loading) return
    const restore = pendingRestore.current
    if (lookupPackageIncomplete && (!lookupPackageErrorProduct || lookupPackageErrorProduct.product_id !== restore.focusId)) return
    if (visibleProducts.length < Math.min(restore.visibleCount, resultProducts.length)) return
    pendingRestore.current = null
    window.setTimeout(() => {
      const scroller = document.querySelector<HTMLElement>('.research-results-scroll')
      if (scroller) scroller.scrollTop = restore.scrollTop
      if (restore.focusId) {
        const focusTarget = Array.from(document.querySelectorAll<HTMLElement>('[data-product-id]'))
          .find((element) => element.dataset.productId === restore.focusId)
        focusTarget?.focus({ preventScroll: true })
      }
      if (restore.documentScrollTop != null && restore.documentScrollTop !== window.scrollY) window.scrollTo({ top: restore.documentScrollTop, behavior: 'instant' })
    }, 0)
  }, [visibleProducts.length, screen, selectedId, detailProductId, compareOpen, loading, lookupPackageIncomplete, lookupPackageErrorProduct?.product_id, editingConditions])

  useEffect(() => {
    if (selectedProduct || !quickViewFocusReturnPending.current || detailProductId || compareOpen) return
    const returnId = quickViewReturnId.current
    quickViewFocusReturnPending.current = false
    quickViewReturnId.current = null
    const timer = window.setTimeout(() => {
      if (!returnId) return
      const focusTarget = Array.from(document.querySelectorAll<HTMLElement>('[data-product-id]'))
        .find((element) => element.dataset.productId === returnId)
      focusTarget?.focus({ preventScroll: true })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [selectedProduct?.product_id, detailProductId, compareOpen, visibleProducts.length])

  useEffect(() => {
    if (compareOpen) return
    const compareOrigin = quickViewCompareReturn.current
    quickViewCompareReturn.current = null
    if (!selectedProduct || detailProductId || screen !== 'workspace') return
    const timer = window.setTimeout(() => {
      if (compareOrigin === selectedProduct.product_id) {
        if (document.activeElement === document.body) {
          (quickViewManageCompareRef.current ?? quickViewCompareToggleRef.current ?? quickViewCloseRef.current)?.focus({ preventScroll: true })
        }
      } else quickViewCloseRef.current?.focus()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [selectedProduct?.product_id, detailProductId, compareOpen, screen])

  function beginExploreRun(nextSearch: SearchState, nextRefine: RefineState, runOrigin: 'submitted' | 'restored' = 'submitted') {
    if (!products.length || (nextSearch.ingredientAvoidTerms?.length && ingredientStatus !== 'loaded')) return
    if (energyBound(nextSearch, nextRefine) != null) {
      // The intake contract has no energy axis. Do not record an incomplete search or attach its actions to an older run.
      resetExploreRun('lookup')
      exploreRunStateKey.current = exploreRunKey(nextSearch, nextRefine)
      return
    }
    exploreRunStateKey.current = exploreRunKey(nextSearch, nextRefine)
    const candidates = orderReviewedCandidates(evaluateCatalog(products, nextSearch, nextRefine)), generation = exploreRunGeneration.current, previous = exploreRunTail.current
    const next = previous.then((previousRunId) => { if (exploreRunGeneration.current !== generation) return null; return createDecisionSearchRun({ parentSearchRunId: previousRunId ?? exploreRunId.current, runOrigin, mode: 'explore', currentProductId: null, currentVariantId: null, criteriaSnapshot: exploreCriteriaSnapshot(nextSearch, nextRefine), candidateCount: candidates.length, initialPresentedProductIds: candidates.slice(0, 40).map((item) => item.product.product_id) }) })
    exploreRunTail.current = next
    void next.then((id) => { if (id && exploreRunGeneration.current === generation) exploreRunId.current = id })
  }
  function recordExploreConsideration(productId: string, signal: ConsiderationSignal, displayedProductIds?: string[]) {
    if (mode !== 'explore' || energyMax != null) return
    const initial = resultProducts.slice(0, 40).map(product => product.product_id)
    const index = resultProducts.findIndex(product => product.product_id === productId)
    if (index < 0) return
    const context = { kind: initial.includes(productId) ? 'initial' as const : 'load_more' as const,
      presentedProductIds: initial.includes(productId) ? initial : resultProducts.slice(Math.floor(index / 40) * 40, Math.floor(index / 40) * 40 + 40).map(product => product.product_id), displayedProductIds }
    const generation = exploreRunGeneration.current
    void exploreRunTail.current.then((id) => { if (generation === exploreRunGeneration.current) return recordProductConsideration(id, productId, signal, context) })
  }

  function resetExploreRun(nextMode?: Mode) { if (nextMode !== 'explore') { exploreRunGeneration.current += 1; exploreRunTail.current = Promise.resolve(null); exploreRunId.current = null; exploreRunStateKey.current = null } }
  function toggleDraftArray(field: ArraySearchField, value: string) { setDraftSearch((current) => ({ ...current, [field]: toggleValue(current[field] ?? [], value) })) }
  function changeBrandRefine(brands: string[], restoreFocus = false) {
    const nextRefine = { ...refine, brands }
    setVisibleCount(40); setRefine(nextRefine); setComparisonCriteriaApplied(true); setSelectedId(null)
    beginExploreRun(search, nextRefine)
    replaceHistory(snapshot({ refine: nextRefine, comparisonCriteriaApplied: true, visibleCount: 40, selectedId: null }))
    if (restoreFocus) window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('.brand-search')
      const target = input && input.getBoundingClientRect().height > 0
        ? input : document.querySelector<HTMLButtonElement>('.mobile-refine-entry button')
      target?.focus({ preventScroll: true })
    }, 0)
  }
  function changeEnergyMax(max?: number) {
    const nextRefine = { ...refine, energyMax: max }
    setEnergyRequested(true); setRefine(nextRefine); setSelectedId(null); setVisibleCount(40)
    beginExploreRun(search, nextRefine)
    replaceHistory(snapshot({ refine: nextRefine, visibleCount: 40, selectedId: null }))
    if (max == null) window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('#energy-max')
      const target = input && input.getClientRects().length ? input : mobileRefineToggleRef.current
      target?.focus()
    }, 0)
  }
  function retryEnergy() { setEnergyRequested(true); setEnergyRetry(value => value + 1) }
  function retryResultEnergy(event: MouseEvent<HTMLButtonElement>) {
    if (event.currentTarget === document.activeElement) {
      document.getElementById('research-results-title')?.focus({ preventScroll: true })
    }
    retryEnergy()
  }
  function changeRecipeRefine(recipeDetails: string[], restoreFocus = false) {
    const nextRefine = { ...refine, recipeDetails }
    setVisibleCount(40); setRefine(nextRefine); setComparisonCriteriaApplied(true); setSelectedId(null)
    beginExploreRun(search, nextRefine)
    replaceHistory(snapshot({ refine: nextRefine, comparisonCriteriaApplied: true, visibleCount: 40, selectedId: null }))
    if (restoreFocus) window.setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>('.recipe-detail-search')
      const target = input && input.getClientRects().length ? input : mobileRefineToggleRef.current
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
    }, 0)
  }
  function toggleRefineRecipe(value: string, restoreFocus = false) { changeRecipeRefine(toggleValue(refine.recipeDetails, value), restoreFocus) }
  function openExploreProduct(productId: string) {
    quickViewListRestore.current = captureListRestore(productId)
    quickViewReturnId.current = productId
    setSelectedId(productId)
    if (mode === 'explore') recordExploreConsideration(productId, 'quick_view_open')
    replaceHistory(snapshot({ selectedId: productId }), { ...(window.history.state ?? {}), catfoodList: quickViewListRestore.current })
  }
  function closeQuickView() {
    pendingRestore.current = quickViewListRestore.current
    quickViewListRestore.current = null
    quickViewReturnId.current = quickViewReturnId.current ?? selectedId
    quickViewFocusReturnPending.current = true
    setSelectedId(null)
    replaceHistory(snapshot({ selectedId: null }))
  }
  function toggleCompare(productId: string) {
    const adding = !compareIds.includes(productId) && compareIds.length < 5
    if (adding && mode === 'explore') recordExploreConsideration(productId, 'compare_add')
    const nextIds = compareIds.includes(productId) ? compareIds.filter((value) => value !== productId) : compareIds.length >= 5 ? compareIds : [...compareIds, productId]
    if (detailProductId && (window.history.state as HistoryPayload | null)?.catfoodDetailEntry) pendingCompareReturnIds.current = nextIds
    setCompareIds(nextIds); const nextOpen = compareOpen && nextIds.length > 0; setCompareOpen(nextOpen); replaceHistory(snapshot({ compareIds: nextIds, compareOpen: nextOpen }))
  }
  function removeCompare(productId: string) {
    const nextIds = compareIds.filter((value) => value !== productId)
    const state = (window.history.state ?? {}) as HistoryPayload
    if (compareOpen && state.catfoodCompareEntry) {
      pendingCompareReturnIds.current = nextIds
      if (!nextIds.length) { window.history.back(); return }
    }
    const nextOpen = compareOpen && nextIds.length > 0
    setCompareIds(nextIds); setCompareOpen(nextOpen)
    replaceHistory(snapshot({ compareIds: nextIds, compareOpen: nextOpen }), state.catfoodCompareEntry ? { ...state, catfoodCompareEdited: true } : state)
  }
  function openCompare() {
    if (!compareIds.length) return
    returnToCompareDock.current = document.activeElement === compareDockButtonRef.current
    pendingCompareReturnIds.current = null
    pendingAvoidanceOverview.current = mode === 'explore' && activeComparisonCriteria && Boolean(search.ingredientAvoidTerms?.length)
    const restore = selectedId && quickViewListRestore.current ? quickViewListRestore.current : captureListRestore(null)
    replaceHistory(snapshot(), { ...(window.history.state ?? {}), catfoodList: restore })
    const next = snapshot({ compareOpen: true, compareTab: 'overview' }); setCompareOpen(true); setCompareTab('overview'); pushHistory(next, { catfoodCompareEntry: true })
  }
  function closeCompare() {
    focusRecoveredCompare.current = false
    const state = (window.history.state ?? {}) as HistoryPayload
    if (state.catfoodCompareEntry) { pendingCompareReturnIds.current = compareIds; window.history.back(); return }
    setCompareOpen(false); setCompareTab('overview'); replaceHistory(snapshot({ compareOpen: false, compareTab: 'overview' }))
  }
  function changeCompareTab(nextTab: CompareTab) { setCompareTab(nextTab); replaceHistory(snapshot({ compareTab: nextTab })) }
  function captureListRestore(focusId: string | null): ListRestore { return { scrollTop: document.querySelector<HTMLElement>('.research-results-scroll')?.scrollTop ?? 0, documentScrollTop: window.scrollY, visibleCount, focusId } }
  function openComparisonDetail(productId: string, pair: string[], tab: DetailTab) {
    setDetailProductId(productId)
    setDetailTab(tab)
    pushHistory(snapshot({ detailProductId: productId, detailTab: tab }), { catfoodDetailEntry: true, catfoodComparePair: pair, catfoodCompareEdited: pendingCompareReturnIds.current !== null })
  }
  function openDetail(productId: string) {
    const restore = quickViewListRestore.current ?? captureListRestore(productId)
    replaceHistory(snapshot(), { ...(window.history.state ?? {}), catfoodList: restore })
    const next = snapshot({ detailProductId: productId, detailTab: 'overview', selectedId: productId, screen: 'workspace' })
    setDetailProductId(productId); setDetailTab('overview'); setSelectedId(productId); pushHistory(next, { catfoodDetailEntry: true })
  }
  function closeDetail() {
    const state = (window.history.state ?? {}) as HistoryPayload
    if (state.catfoodDetailEntry) { window.history.back(); return }
    if (detailWithoutReturnList) {
      const next = snapshot({
        screen: 'workspace', mode: 'explore', lookupQuery: '',
        search: INITIAL_SEARCH, refine: INITIAL_REFINE,
        comparisonCriteriaApplied: false, editingConditions: false,
        selectedId: null, visibleCount: 40, compareOpen: false, compareTab: 'overview',
        detailProductId: null, detailTab: 'overview',
      })
      applyNavigation(next)
      replaceHistory(next)
      return
    }
    const next = snapshot({ detailProductId: null, detailTab: 'overview', screen: 'workspace' })
    setDetailProductId(null); setDetailTab('overview'); setScreen('workspace'); replaceHistory(next)
  }
  function changeDetailTab(nextTab: DetailTab) { setDetailTab(nextTab); replaceHistory(snapshot({ detailTab: nextTab })) }
  function applyConditions() {
    conditionApplyFocus.current = true
    const nextSearch = draftSearch
    const sameAppliedConditions = exploreRunKey(nextSearch, INITIAL_REFINE) === exploreRunKey(search, INITIAL_REFINE)
    const nextRefine = sameAppliedConditions ? refine : INITIAL_REFINE
    const nextCompareIds = sameAppliedConditions ? compareIds : []
    setVisibleCount(40); setSearch(nextSearch); setRefine(nextRefine); setComparisonCriteriaApplied(true); setRecipeSearch(''); setShowAllRecipes(false); setEditingConditions(false); setSelectedId(null); setCompareIds(nextCompareIds); setCompareOpen(false); setDetailProductId(null)
    beginExploreRun(nextSearch, nextRefine)
    window.setTimeout(() => {
      document.documentElement.scrollTop = 0
      document.body.scrollTop = 0
      const shell = document.querySelector<HTMLElement>('.research-shell')
      if (shell) shell.scrollTop = 0
    }, 0)
    pushHistory(snapshot({ screen: 'workspace', mode: 'explore', search: nextSearch, refine: nextRefine, comparisonCriteriaApplied: true, editingConditions: false, selectedId: null, visibleCount: 40, compareIds: nextCompareIds, compareOpen: false, compareTab: 'overview', detailProductId: null, detailTab: 'overview' }))
  }
  function continueWithoutAvoidance() {
    const nextSearch: SearchState = { ...search, ingredientAvoidTerms: [] }
    setSearch(nextSearch); setDraftSearch(nextSearch); setVisibleCount(40)
    beginExploreRun(nextSearch, refine)
    pushHistory(snapshot({ search: nextSearch, visibleCount: 40 }))
    window.setTimeout(() => document.getElementById('research-results-title')?.focus(), 0)
  }
  function editConditions(event: MouseEvent<HTMLButtonElement>) {
    const payload = (window.history.state ?? {}) as HistoryPayload
    const list = captureListRestore(null)
    conditionEditFocus.current = true
    setDraftSearch(search); setSelectedId(null); setEditingConditions(true)
    setMobileAdditionalOpen(countAdditionalConditions(search) > 0)
    replaceHistory(snapshot({ selectedId: null, editingConditions: true }), {
      ...payload, catfoodConditionEdit: { list, fromEmpty: event.currentTarget.hasAttribute('data-condition-empty-edit') },
    })
  }
  function cancelConditionEdit() {
    const { catfoodConditionEdit, ...payload } = (window.history.state ?? {}) as HistoryPayload
    pendingRestore.current = catfoodConditionEdit?.list ?? null
    conditionReturnFocus.current = catfoodConditionEdit?.fromEmpty ? 'empty' : 'bar'
    setDraftSearch(search); setEditingConditions(false)
    replaceHistory(snapshot({ editingConditions: false }), payload)
  }
  function resetDraft() { setDraftSearch(INITIAL_SEARCH) }
  function restartSwitch(confirmed = false) {
    if (!confirmed && hasJourneyWork()) { setJourneyClearFailed(false); setRestartJourneyOpen(true); return }
    if (!clearJourneyRecords() && confirmed) { setJourneyClearFailed(true); return }
    setJourneyClearFailed(false)
    setRestartJourneyOpen(false)
    pendingSwitchPopPatch.current = null
    switchHistoryEntryRef.current = null
    commitSwitchSession(createInitialSwitchSession('', crypto.randomUUID()), 'replace', null)
    if (screen === 'home' || mode !== 'switch') changeMode('switch')
  }
  function startSwitchFromProduct(product: CatalogProduct, confirmed = false) {
    const current = switchSessionRef.current
    if (current.currentProductId === product.product_id) {
      setPendingSwitchProductId(null)
      changeMode('switch')
      return
    }
    if (!confirmed && (current.currentProductId || hasJourneyWork())) {
      setJourneyClearFailed(false)
      setPendingSwitchProductId(product.product_id)
      return
    }
    if (!clearJourneyRecords() && confirmed) { setJourneyClearFailed(true); return }
    setJourneyClearFailed(false)
    pendingSwitchPopPatch.current = null
    switchHistoryEntryRef.current = null
    const next = createInitialSwitchSession('', crypto.randomUUID())
    next.currentProductId = product.product_id
    // Preserve a verified LOOKUP package cue, without turning it into a usage selection.
    const matchedLookupPackage = mode === 'lookup' && packageStatus === 'loaded'
      && lookupResults.some(row => row.product_id === product.product_id)
      && matchingPackageLabels(product.available_package_labels ?? [], lookupQuery).size > 0
    next.query = matchedLookupPackage ? lookupQuery : `${product.brand} ${product.canonical_name}`
    next.step = 'sku'
    restoreSwitchSession(next)
    setPendingSwitchProductId(null)
    changeMode('switch')
  }
  function changeMode(nextMode: Mode) {
    focusRecoveredCompare.current = false
    if (mode === 'switch' && nextMode !== 'switch') {
      resetExploreRun(nextMode)
      const restored = !loading && !error
        ? sanitizeProductNavigation(generalNavigationRef.current, new Set(products.map((product) => product.product_id)), new Set(products.map((product) => product.brand)))
        : generalNavigationRef.current
      const next = { ...restored, mode: nextMode, screen: 'workspace' as const, selectedId: null, compareOpen: false, compareTab: 'overview' as const, detailProductId: null, detailTab: 'overview' as const, editingConditions: nextMode === 'explore', visibleCount: nextMode === 'lookup' ? 120 : 40 }
      applyNavigation(next)
      pushHistory(next)
      return
    }
    resetExploreRun(nextMode); const count = nextMode === 'lookup' ? 120 : 40
    const preserveGeneralCompare = mode !== 'switch' && nextMode !== 'switch'
    const availableCompareIds = unavailableSharedCompare ? compareItems.map(({ product }) => product.product_id) : compareIds
    const nextCompareIds = preserveGeneralCompare ? availableCompareIds : []
    const nextComparisonCriteriaApplied = preserveGeneralCompare ? comparisonCriteriaApplied : false
    setMode(nextMode); setScreen('workspace'); setVisibleCount(count); setSelectedId(null); setCompareIds(nextCompareIds); setComparisonCriteriaApplied(nextComparisonCriteriaApplied); setCompareOpen(false); setDetailProductId(null)
    if (nextMode === 'explore') {
      setEditingConditions(true)
      setMobileAdditionalOpen(countAdditionalConditions(search) > 0)
    }
    pushHistory(snapshot({ mode: nextMode, screen: 'workspace', comparisonCriteriaApplied: nextComparisonCriteriaApplied, visibleCount: count, selectedId: null, compareIds: nextCompareIds, compareOpen: false, compareTab: 'overview', detailProductId: null, detailTab: 'overview', editingConditions: nextMode === 'explore' ? true : editingConditions, lookupQuery: nextMode === 'lookup' ? lookupQuery : '' }))
  }
  function startFromHome(nextMode: Mode, query = '') {
    if (nextMode === 'switch') { changeMode('switch'); return }
    const nextEditingConditions = nextMode === 'explore'
    if (nextMode === 'lookup') setLookupQuery(query)
    resetExploreRun(nextMode); const count = nextMode === 'lookup' ? 120 : 40
    setSearch(INITIAL_SEARCH); setDraftSearch(INITIAL_SEARCH); setRefine(INITIAL_REFINE); setComparisonCriteriaApplied(false); setBrandSearch(''); setShowAllBrands(false); setRecipeSearch(''); setShowAllRecipes(false); setShowAllAvoidIngredients(false)
    setEditingConditions(nextEditingConditions); setMobileAdditionalOpen(false)
    setVisibleCount(count); setMode(nextMode); setSelectedId(null); setCompareIds([]); setCompareOpen(false); setDetailProductId(null); setScreen('workspace')
    pushHistory(snapshot({ screen: 'workspace', mode: nextMode, lookupQuery: nextMode === 'lookup' ? query : '', search: INITIAL_SEARCH, refine: INITIAL_REFINE, comparisonCriteriaApplied: false, editingConditions: nextEditingConditions, selectedId: null, visibleCount: count, compareIds: [], compareOpen: false, compareTab: 'overview', detailProductId: null, detailTab: 'overview' }))
  }
  function goHome() { focusRecoveredCompare.current = false; pendingCompareReturnIds.current = null; setScreen('home'); setSelectedId(null); setCompareOpen(false); setDetailProductId(null); pushHistory(snapshot({ screen: 'home', selectedId: null, compareOpen: false, detailProductId: null, detailTab: 'overview' })) }
  function recoverSharedCompare(open: boolean, query = '') {
    focusRecoveredCompare.current = open
    const next = snapshot({
      lookupQuery: query, visibleCount: 120, compareIds: compareItems.map(({ product }) => product.product_id),
      compareOpen: open, compareTab: 'overview',
    })
    applyNavigation(next)
    replaceHistory(next)
    if (!open) focusLookupInput()
  }
  function changeLookupQuery(value: string) {
    if (unavailableSharedCompare) { recoverSharedCompare(false, value); return }
    pendingRestore.current = null
    setLookupQuery(value); setVisibleCount(120); setSelectedId(null)
    const detailReset = unavailableSharedDetail ? { detailProductId: null, detailTab: 'overview' as const } : {}
    if (unavailableSharedDetail) { setDetailProductId(null); setDetailTab('overview') }
    replaceHistory(snapshot({ screen: 'workspace', mode: 'lookup', lookupQuery: value, visibleCount: 120, selectedId: null, ...detailReset }))
  }
  function loadMore(event: MouseEvent<HTMLButtonElement>) {
    const nextCount = visibleCount + (mode === 'explore' ? 40 : 120)
    // The newly shown cards are before the trigger in tab order. Only a
    // non-pointer activation should advance focus into that new segment.
    if (event.detail === 0) moreResultsFocus.current = {
      trigger: event.currentTarget,
      added: new Set(resultProducts.slice(visibleCount, nextCount).map(product => product.product_id)),
    }
    setVisibleCount(nextCount)
    replaceHistory(snapshot({ visibleCount: nextCount }))
  }
  function focusLookupInput() { document.querySelector<HTMLInputElement>('.lookup-input')?.focus() }

  function activeCriteria() {
    const values: Array<{ id: string; label: string; searchPatch?: Partial<SearchState>; refinePatch?: Partial<RefineState> }> = []
    if (search.feedType.length) values.push({ id: 'feed', label: search.feedType.map(value => optionLabel(value, FEED_TYPE_LABELS)).join(' 또는 '), searchPatch: { feedType: [] } })
    if (search.lifeStage.length) values.push({ id: 'age', label: search.lifeStage.map(value => optionLabel(value, LIFE_STAGE_LABELS)).join(' 또는 '), searchPatch: { lifeStage: [] } })
    for (const [field, labels] of [['officialTargets', TARGET_LABELS], ['features', FEATURE_LABELS], ['recipeFamilies', RECIPE_FAMILY_LABELS]] as const) {
      for (const value of search[field]) values.push({
        id: `${field}:${value}`, label: optionLabel(value, labels),
        searchPatch: { [field]: search[field].filter(item => item !== value) },
      })
    }
    if (search.grainFree) values.push({ id: 'grain', label: 'Grain-Free 표기', searchPatch: { grainFree: false } })
    const avoidanceLabel = avoidanceCriteriaLabel(search.ingredientAvoidTerms)
    if (avoidanceLabel) values.push({ id: 'avoid', label: avoidanceLabel, searchPatch: { ingredientAvoidTerms: [] } })
    if (energyMax != null) values.push({ id: 'energy', label: '열량 · ' + energyText(energyMax) + ' 이하 · 미확인 포함', refinePatch: { energyMax: undefined } })
    if (refine.brands?.length) values.push({ id: 'brands', label: refine.brands.join(' 또는 '), refinePatch: { brands: [] } })
    if (refine.recipeDetails.length) values.push({
      id: 'recipeDetails', label: refine.recipeDetails.map(value => optionLabel(value, RECIPE_DETAIL_LABELS)).join(' 또는 '), refinePatch: { recipeDetails: [] },
    })
    return values
  }

  function removeAppliedCriterion(criterion: ReturnType<typeof activeCriteria>[number], index: number, event: MouseEvent<HTMLButtonElement>) {
    const nextSearch = { ...search, ...criterion.searchPatch }
    const nextRefine = { ...refine, ...criterion.refinePatch }
    nextRefine.energyMax = energyBound(nextSearch, nextRefine)
    const source = event.currentTarget.closest('.criteria-expanded-values') ? '.criteria-expanded-values' : '.criteria-chips'
    setSearch(nextSearch); setDraftSearch(nextSearch); setRefine(nextRefine); setSelectedId(null); setVisibleCount(40)
    beginExploreRun(nextSearch, nextRefine)
    pushHistory(snapshot({ search: nextSearch, refine: nextRefine, selectedId: null, visibleCount: 40 }))
    window.setTimeout(() => {
      const remaining = document.querySelectorAll<HTMLButtonElement>(`${source} .criteria-remove`)
      const next = remaining[index] ?? remaining[remaining.length - 1] ?? document.querySelector<HTMLButtonElement>('.criteria-bar > button')
      next?.focus()
    }, 0)
  }

  function renderConditionEditor() {
    const additionalCount = countAdditionalConditions(draftSearch)
    const additionalLabels = additionalConditionLabels(draftSearch)
    const avoidOptions = INGREDIENT_AVOID_OPTIONS.filter(([term], index) => showAllAvoidIngredients || index < 8 || draftSearch.ingredientAvoidTerms?.includes(term))
    return <div className="condition-editor">
      <div className="condition-basics">
        <FilterSection title="사료 형태" hint="여러 개 선택 가능"><FilterButtons options={FEED_TYPES} selected={draftSearch.feedType} onToggle={(value) => toggleDraftArray('feedType', value)} /></FilterSection>
        <FilterSection title="대상 연령" hint="여러 개 선택 가능"><FilterButtons options={LIFE_STAGES} selected={draftSearch.lifeStage} onToggle={(value) => toggleDraftArray('lifeStage', value)} /><p className="field-note">성묘와 전연령은 서로 다른 제품 표기입니다. 둘 다 보려면 두 항목을 선택하세요.</p>{draftSearch.lifeStage.includes('adult') && !draftSearch.lifeStage.includes('all_life_stages') ? <button className="recipe-list-toggle" type="button" onClick={() => toggleDraftArray('lifeStage', 'all_life_stages')}>전연령도 함께 선택</button> : null}</FilterSection>
      </div>
      <p className="field-note condition-policy-note">여러 개 고르면 그중 하나에 해당하는 제품을 찾습니다. 표기가 없는 제품도 함께 봅니다.</p>
      <div className="condition-avoid">
        <FilterSection title="피하고 싶은 원료" hint="여러 개 선택 가능">
          <FilterButtons options={avoidOptions} selected={draftSearch.ingredientAvoidTerms ?? []} onToggle={(value) => toggleDraftArray('ingredientAvoidTerms', value)} />
          <button className="recipe-list-toggle" type="button" aria-expanded={showAllAvoidIngredients} onClick={() => setShowAllAvoidIngredients((current) => !current)}>{showAllAvoidIngredients ? '원료 접어두기' : `원료 전체 보기 · ${INGREDIENT_AVOID_OPTIONS.length}개`}</button>
          <p className="field-note">선택한 원료가 확인된 제품을 제외합니다. 자료가 부족한 제품은 남으며, 원료가 없다는 보장은 아닙니다.</p>
        </FilterSection>
      </div>
      <div className="mobile-additional-disclosure condition-additional-disclosure">
        <button className="mobile-additional-toggle" type="button" aria-expanded={mobileAdditionalOpen} aria-controls="explore-additional-conditions" onClick={() => setMobileAdditionalOpen((current) => !current)}>
          <span className="condition-additional-label"><strong>제품 특징과 레시피</strong><span className="condition-additional-preview">실내묘 · 중성화묘 · 헤어볼 · 체중 관리 등</span></span>{additionalCount ? <small>{additionalCount}개 선택</small> : null}<span className="mobile-additional-chevron" aria-hidden="true">{mobileAdditionalOpen ? '접기 −' : '펼치기 +'}</span>
        </button>
        {!mobileAdditionalOpen && additionalLabels.length ? <div className="mobile-additional-summary" aria-label="선택한 제품 특징과 레시피">{additionalLabels.map((value) => <span key={value}>{value}</span>)}</div> : null}
      </div>
      <div className={mobileAdditionalOpen ? 'additional-condition-sections is-open' : 'additional-condition-sections'} id="explore-additional-conditions" hidden={!mobileAdditionalOpen}>
        <p className="field-note condition-priority-note">아래 조건은 더 많이 확인된 제품을 먼저 보여줍니다.</p>
        <FilterSection title="제품에 표시된 대상" hint="여러 개 선택 가능"><FilterButtons options={TARGETS} selected={draftSearch.officialTargets} onToggle={(value) => toggleDraftArray('officialTargets', value)} /></FilterSection>
        <FilterSection title="제품 특징" hint="여러 개 선택 가능"><FilterButtons options={FEATURES} selected={draftSearch.features} onToggle={(value) => toggleDraftArray('features', value)} /></FilterSection>
        <FilterSection title="레시피 종류" hint="여러 개 선택 가능"><FilterButtons options={RECIPE_FAMILIES} selected={draftSearch.recipeFamilies} onToggle={(value) => toggleDraftArray('recipeFamilies', value)} /></FilterSection>
        <FilterSection title="레시피 특성"><button className={draftSearch.grainFree ? 'choice wide is-active' : 'choice wide'} type="button" aria-pressed={draftSearch.grainFree} onClick={() => setDraftSearch((current) => ({ ...current, grainFree: !current.grainFree }))}>Grain-Free 표기</button><p className="field-note">Grain-Free 표기가 없다고 해서 곡물이 들어 있다고 판단하지 않습니다.</p></FilterSection>
      </div>
    </div>
  }

  function renderConditionSummary() {
    const hasPrimary = countActiveConditions(search) > 0
    return <><div className="condition-summary">
      {search.feedType.length ? <SummaryRow label="형태" value={search.feedType.join(" 또는 ")} /> : null}
      {search.lifeStage.length ? <SummaryRow label="연령" value={search.lifeStage.map(value => optionLabel(value, LIFE_STAGE_LABELS)).join(" 또는 ")} /> : null}
      {search.officialTargets.length ? <SummaryRow label="제품 표기 대상" value={compactList(search.officialTargets, TARGET_LABELS)} /> : null}
      {search.features.length ? <SummaryRow label="제품 특징" value={compactList(search.features, FEATURE_LABELS)} /> : null}
      {search.recipeFamilies.length ? <SummaryRow label="레시피" value={compactList(search.recipeFamilies, RECIPE_FAMILY_LABELS)} /> : null}
      {search.grainFree ? <SummaryRow label="특성" value="Grain-Free 표기" /> : null}
      {search.ingredientAvoidTerms?.length ? <SummaryRow label="피하고 싶은 원료" value={search.ingredientAvoidTerms.map((term) => optionLabel(term, INGREDIENT_AVOID_LABELS)).join(' · ')} /> : null}
      {!hasPrimary ? <p className="summary-empty">기본 조건은 선택하지 않았습니다.</p> : null}
    </div><div className="summary-actions"><button className="primary-action compact-action" type="button" onClick={editConditions}>조건 수정</button></div>
      <div className="refine-title">더 좁혀보기</div>
      {energyEligible && !ingredientConditionsPending ? <EnergyRefine max={energyMax} status={energyStatus} known={energyKnown} unknown={baseEvaluated.length - energyKnown} onOpen={() => setEnergyRequested(true)} onRetry={retryEnergy} onChange={changeEnergyMax} /> : null}
      <FilterSection title="브랜드" hint="여러 개 선택 가능">
        <p className="field-note">선택한 브랜드의 제품만 봅니다.</p>
        {refine.brands?.length ? <div className="selected-refinements brand-refine-selection">{refine.brands.map((brand) => <button className="selected-refinement" key={brand} type="button" aria-label={brand + ' 선택 해제'} onClick={() => changeBrandRefine(toggleValue(refine.brands ?? [], brand), true)}>{brand} ×</button>)}<button className="selected-refinement" type="button" onClick={() => changeBrandRefine([], true)}>브랜드 선택 지우기</button></div> : null}
        <input className="recipe-search brand-search" type="search" value={brandSearch} aria-label="브랜드 이름 검색" placeholder="예: 로얄캐닌, royal canin" onChange={(event) => setBrandSearch(event.target.value)} />
        <div className="recipe-detail-grid brand-refine-grid">{displayedBrands.map((brand) => <button className={refine.brands?.includes(brand) ? 'choice is-active' : 'choice'} key={brand} type="button" aria-pressed={refine.brands?.includes(brand) ?? false} onClick={() => changeBrandRefine(toggleValue(refine.brands ?? [], brand))}>{brand}</button>)}</div>
        {!brandSearch.trim() && brandOptions.length > 8 ? <button className="recipe-list-toggle" type="button" aria-expanded={showAllBrands} onClick={() => setShowAllBrands((current) => !current)}>{showAllBrands ? '브랜드 접어두기' : '브랜드 전체 보기 · ' + brandOptions.length + '개'}</button> : null}
        {brandSearch.trim() && !visibleBrands.length ? <p className="field-note" role="status">이 이름의 브랜드가 없습니다. 다른 이름으로 찾아보세요.</p> : null}
      </FilterSection>
      <FilterSection title="주요 레시피" hint="확인된 레시피로 좁히기"><p className="field-note">선택한 레시피 중 하나 이상이 확인된 제품만 봅니다.</p>
        {refine.recipeDetails.length ? <div className="selected-refinements">{refine.recipeDetails.map((value) => <button className="selected-refinement" key={value} type="button" aria-label={optionLabel(value, RECIPE_DETAIL_LABELS) + ' 선택 해제'} onClick={() => toggleRefineRecipe(value, true)}>{optionLabel(value, RECIPE_DETAIL_LABELS)} ×</button>)}</div> : null}
        <input className="recipe-search recipe-detail-search" type="search" value={recipeSearch} aria-label="레시피 이름 검색" placeholder="예: 닭, 연어, 오리" onChange={(event) => setRecipeSearch(event.target.value)} />
        <div className="recipe-detail-grid">{displayedRecipeDetails.map((value) => <button className={refine.recipeDetails.includes(value) ? 'choice is-active' : 'choice'} key={value} type="button" aria-pressed={refine.recipeDetails.includes(value)} onClick={() => toggleRefineRecipe(value)}>{optionLabel(value, RECIPE_DETAIL_LABELS)}</button>)}</div>
        {!recipeSearch.trim() && recipeDetails.length > 8 ? <button className="recipe-list-toggle" type="button" aria-expanded={showAllRecipes} onClick={() => setShowAllRecipes((current) => !current)}>{showAllRecipes ? '접어두기' : `레시피 전체 보기 · ${recipeDetails.length}개`}</button> : null}
        {recipeSearch.trim() && !visibleRecipeDetails.length ? <p className="field-note" role="status">이 이름으로 확인된 레시피가 없습니다. 다른 이름으로 찾아보세요.</p> : null}
      </FilterSection></>
  }
  function renderLeftPane() {
    if (mode === 'lookup') return <><div className="mode-intro"><strong>제품 찾기</strong><span>브랜드나 제품명을 검색합니다.</span></div><FilterSection title="브랜드 / 제품명"><input className="lookup-input" type="search" aria-label="브랜드 또는 제품명 검색" value={lookupQuery} placeholder="예: 오리젠 식스 피쉬" onChange={(event) => changeLookupQuery(event.target.value)} /></FilterSection></>
    return editingConditions ? renderConditionEditor() : renderConditionSummary()
  }
  function closeMobileRefine() {
    setMobileRefineOpen(false)
    mobileRefineToggleRef.current?.focus()
  }
  function renderMobileRefineEntry() {
    if (mode !== 'explore' || editingConditions || selectedProduct || compareOpen || detailProductId) return null
    const togglePanel = () => {
      if (mobileRefineOpen) {
        closeMobileRefine()
        return
      }
      setMobileRefineOpen(true)
      window.setTimeout(() => document.querySelector<HTMLInputElement>('#mobile-recipe-refine-panel .recipe-search')?.focus(), 0)
    }
    return <div className="mobile-refine-entry"><button ref={mobileRefineToggleRef} className="secondary-action" type="button" aria-expanded={mobileRefineOpen} aria-controls="mobile-recipe-refine-panel" onClick={togglePanel}>{mobileRefineOpen ? '목록으로 돌아가기' : energyEligible ? '브랜드·레시피·열량으로 좁히기' : '브랜드·레시피로 좁히기'}</button></div>
  }
  function renderCriteriaBar() {
    if (mode !== 'explore' || editingConditions) return null
    const criteria = activeCriteria()
    const removeButton = (criterion: typeof criteria[number], index: number) => {
      const dropsEnergy = energyMax != null && criterion.searchPatch && energyBound({ ...search, ...criterion.searchPatch }, refine) == null
      return <button className="criteria-remove" key={criterion.id} type="button"
        aria-label={`${criterion.label} 조건 해제${dropsEnergy ? ' (열량 조건도 해제)' : ''}`}
        onClick={(event) => removeAppliedCriterion(criterion, index, event)}>{criterion.label}{dropsEnergy ? <small> · 열량도 해제</small> : null}</button>
    }
    return <div className="criteria-bar">
      <span className="criteria-label">적용된 조건</span>
      <div className="criteria-chips">{criteria.length ? criteria.map((criterion, index) => removeButton(criterion, index)) : <span>추가 조건 없음</span>}</div>
      {criteria.length ? <details className="criteria-disclosure">
        <summary>적용된 조건 {countActiveConditions(search, refine)}개</summary>
        <ul className="criteria-expanded-values" aria-label="적용된 조건 전체">{criteria.map((criterion, index) => <li key={criterion.id}>{removeButton(criterion, index)}</li>)}</ul>
      </details> : <span className="criteria-empty">적용된 조건 없음</span>}
      <button type="button" onClick={editConditions}>조건 수정</button>
    </div>
  }
  function renderResultList() {
    if (mode === 'explore' && ingredientConditionsPending && !loading && !error) return <CatalogIngredientNotice load={ingredientLoad} onContinueWithoutAvoidance={continueWithoutAvoidance} />
    if (error) return <div className="state-message error-message" role="alert"><strong>제품 데이터를 불러오지 못했습니다.</strong><span>{error}</span><button className="state-retry" type="button" onClick={event => retryWorkspaceCatalog(event, 'research-results-title')}>다시 시도</button></div>
    if (loading) return <div className="state-message" role="status"><strong>제품 데이터를 불러오는 중입니다.</strong></div>
    if (mode === 'explore' && editingConditions) return <div className="state-message"><strong>조건을 골라 주세요.</strong><span>조건을 선택한 뒤 ‘이 조건으로 찾기’를 눌러 주세요.</span></div>
    if (mode === 'explore' && energyPending) return <div className="state-message" role={energyError ? 'alert' : 'status'}><strong>{energyError ? '열량을 불러오지 못했습니다.' : '열량을 확인하고 있습니다.'}</strong><span>선택한 조건과 비교 목록은 유지됩니다.</span>{energyError ? <button className="state-retry" type="button" onClick={retryResultEnergy}>열량 다시 불러오기</button> : null}<button className="state-retry" type="button" onClick={() => changeEnergyMax()}>열량 조건 지우기</button></div>
    if (unavailableSharedDetail) return <div className="state-message" role="status">
      <strong>링크의 제품을 찾을 수 없습니다.</strong>
      <span>현재 공개 제품 목록에서 확인할 수 없는 링크입니다.</span>
      <button className="state-retry" type="button" onClick={focusLookupInput}>제품명으로 다시 찾기</button>
    </div>
    if (unavailableSharedCompare) return <div className="state-message">
      <div role="status">
        <strong>링크에 공개 목록에서 찾을 수 없는 제품이 있습니다.</strong>
        <p className="field-note">링크의 제품 {compareIds.length}개 중 {compareItems.length}개를 찾았습니다.</p>
      </div>
      {compareItems.length ? <ul className="shared-compare-recovery-products" aria-label="링크에서 확인한 제품">
        {compareItems.map(({ product }) => <li key={product.product_id}>
          <a className="state-retry" href={publicProductUrl(product.product_id).href}>
            {product.brand} · {product.canonical_name} 상세 보기
          </a>
        </li>)}
      </ul> : null}
      {compareItems.length >= 2 ? <button className="state-retry" type="button" onClick={() => recoverSharedCompare(true)}>확인되는 제품 {compareItems.length}개만 비교하기</button> : null}
      <button className="state-retry" type="button" onClick={() => recoverSharedCompare(false)}>제품명으로 다시 찾기</button>
    </div>
    if (mode === 'lookup' && !lookupQuery.trim()) return <div className="state-message"><strong>브랜드 또는 제품명을 입력해 주세요.</strong><span>일부만 입력해도 검색할 수 있습니다.</span></div>
    if (lookupPackageIncomplete && lookupNameOnly) return <div className="state-message">
        <strong>{packageStatus === 'error' ? '판매 규격을 불러오지 못했습니다.' : '판매 규격을 확인하고 있습니다.'}</strong>
        <span>{packageStatus === 'error' ? '아직 입력한 규격의 검색 결과를 확인할 수 없습니다.' : '이름만으로는 지금 검색할 수 있습니다.'}</span>
        {lookupPackageErrorProduct ? <div className="lookup-package-alternative">
          <span>제품명으로 확인한 제품</span>
          <strong>{lookupPackageErrorProduct.brand} · {lookupPackageErrorProduct.canonical_name}</strong>
          <button className="state-retry" type="button" data-product-id={lookupPackageErrorProduct.product_id} onClick={() => openDetail(lookupPackageErrorProduct.product_id)}>제품 상세 보기</button>
        </div> : null}
        {packageStatus === 'error' ? <button className="state-retry" type="button" onClick={retryResultPackages}>판매 규격 다시 불러오기</button> : null}
        <button className="state-retry" type="button" onClick={() => { changeLookupQuery(lookupNameOnly); focusLookupInput() }}>용량 빼고 검색</button>
      </div>
    if (mode === 'lookup' && !resultProducts.length && lookupNameOnly && lookupNameMatches.length) {
      const nameQuery = lookupNameOnly
      // Do not attach one product's packs to an ambiguous name-only search.
      const product = lookupNameMatches.length === 1 ? lookupNameMatches[0] : null
      const packages = product && (product.available_package_labels?.length || product.representative_package_size_text?.trim())
        ? packageOptionLabels(product).filter(label => label.trim() && label !== '판매 규격 미확인') : []
      const correctPackage = (query: string) => {
        changeLookupQuery(query)
        focusLookupInput()
      }
      return <div className="state-message">
        <strong>입력한 판매 규격을 확인하지 못했습니다.</strong>
        {product ? <div className="lookup-package-alternative">
          <strong>{product.brand} · {product.canonical_name}</strong>
          {packages.length ? <>
            <span>{catalogPackageHeading(product)}</span>
            <ul className="lookup-package-options" aria-label="확인한 판매 규격">
              {packages.slice(0, 4).map(label => {
                const corrected = `${nameQuery} ${label}`
                const searchable = matchingPackageLabels([label], corrected).has(label) && lookupCatalog([product], corrected).length > 0
                return <li key={label}>{searchable
                  ? <button className="state-retry" type="button" aria-label={`${label}로 다시 검색`} onClick={() => correctPackage(corrected)}>{label}</button>
                  : <span>{label}</span>}</li>
              })}
            </ul>
            {packages.length > 4 ? <span>외 {packages.length - 4}개</span> : null}
          </> : <span>검색 목록에 표시된 판매 규격이 없습니다.</span>}
          <button className="state-retry" type="button" data-product-id={product.product_id} onClick={() => openDetail(product.product_id)}>제품 상세 보기</button>
        </div> : <span>제품명만으로 다시 찾아 제품별 판매 규격을 확인할 수 있습니다.</span>}
        <button className="state-retry" type="button" onClick={() => { changeLookupQuery(nameQuery); focusLookupInput() }}>용량 빼고 검색</button>
        <button className="state-retry" type="button" onClick={focusLookupInput}>검색어 수정</button>
      </div>
    }
    if (!resultProducts.length) return mode === 'lookup'
      ? <div className="state-message"><strong>검색 결과가 없습니다.</strong><span>검색어를 바꾸거나 제품명을 더 짧게 입력해 보세요.</span><span>정보 확인 중인 일부 제품은 현재 검색 결과에서 제외되어 있어, 제품명을 정확히 입력해도 보이지 않을 수 있습니다.</span><button className="state-retry" type="button" onClick={focusLookupInput}>검색어 수정</button></div>
      : <div className="state-message"><strong>조건에 맞는 제품이 없습니다.</strong><span>조건을 바꾸어 다시 찾아보세요.</span>{energyMax != null ? <button className="state-retry" type="button" onClick={() => changeEnergyMax()}>열량 조건 지우기</button> : null}{refine.brands?.length ? <button className="state-retry" type="button" onClick={() => changeBrandRefine([], true)}>브랜드 선택 지우기</button> : null}{refine.recipeDetails.length ? <button className="state-retry" type="button" onClick={() => changeRecipeRefine([], true)}>레시피 선택 지우기</button> : null}<button className="state-retry" type="button" data-condition-empty-edit onClick={editConditions}>조건 수정</button></div>
    const renderProduct = (product: CatalogProduct) => {
      const evaluation = mode === 'explore' ? evaluated.find((item) => item.product.product_id === product.product_id) ?? null : null
      const hasExploreCriteria = mode === 'explore' && activeEvidenceConditions > 0
      const source = listReasons.byProduct.get(product.product_id)
      const ingredientVerdicts = [...(evaluation?.ingredientReviewedNotFound ?? []), ...(evaluation?.ingredientInsufficient ?? [])]
        .map(term => ({ term, ...resultIngredientVerdict(product, term) }))
      const shownPhrases = ingredientVerdicts.flatMap(verdict => verdict.sourcePhrase ? [verdict.sourcePhrase] : [])
      const ingredientNote = listReasonsEnabled && listReasons.isLoaded(product.product_id)
        ? <IngredientListReason row={source} shownPhrases={shownPhrases} />
        : null
      const isCompared = compareIds.includes(product.product_id)
      const compareDisabled = compareIds.length >= 5 && !isCompared
      const cardClass = ['research-result-card', product.product_id === selectedId ? 'is-selected' : '', evaluation && !hasExploreCriteria ? 'is-unfiltered' : ''].filter(Boolean).join(' ')
      const packageLabels = packageOptionLabels(product)
      const packageLabel = packageLabels.join(' · ')
      const matchedPackages = mode === 'lookup' ? matchingPackageLabels(packageLabels, lookupQuery) : null
      const packages = matchedPackages?.size
        ? packageLabels.map((label, index) => <Fragment key={index}>{index > 0 ? ' · ' : ''}{matchedPackages.has(label) ? <span className="research-package-match">{label}</span> : label}</Fragment>)
        : mode === 'explore' && activeConditions === 0
        ? packageLabel.split(/(\d+(?:[.,]\d+)?\s+(?:kg|g|ml|l)\b)/gi).map((part, index) =>
          /^\d+(?:[.,]\d+)?\s+(?:kg|g|ml|l)$/i.test(part)
            ? <span className="research-package-unit" key={index}>{part}</span> : part)
        : packageLabel
      const shownPackages = packageLabel !== '판매 규격 미확인' ? <>{catalogPackageHeading(product)} · {packages}</>
        : packageStatus === 'loading' ? '판매 규격 확인 중'
        : mode === 'lookup' && packageStatus === 'error' ? '판매 규격 조회 실패'
        : packages
      return <div className={isCompared ? 'research-result-row is-compared' : 'research-result-row'} key={product.product_id}>
        <button
          data-product-id={product.product_id}
          className={cardClass}
          type="button"
          aria-label={`${product.brand} ${product.canonical_name} 빠른 보기`}
          onClick={() => openExploreProduct(product.product_id)}
        >
          <ProductImage className="research-result-image" product={product} />
          <span className="research-result-identity">
            <span className="research-result-brand">{product.brand}</span>
            <strong>{product.canonical_name}</strong>
            <span className="research-result-meta">{product.feed_type ?? '형태 미확인'} · {product.life_stage ? optionLabel(product.life_stage, LIFE_STAGE_LABELS) : '연령 미확인'}</span>
            <span className="research-result-packages">{shownPackages}</span>
            {!ingredientVerdicts.length ? ingredientNote : null}
          </span>
          {evaluation ? hasExploreCriteria ? <RelationSummary evaluation={evaluation} ingredientVerdicts={ingredientVerdicts}>
            {ingredientVerdicts.length ? ingredientNote : null}
          </RelationSummary> : null : product.official_targets.length || product.recipe_details.length ? <span className="research-result-facts">{product.official_targets.length ? <><span>제품 표기 대상</span><strong>{compactList(product.official_targets, TARGET_LABELS)}</strong></> : null}{product.recipe_details.length ? <><span>레시피</span><strong>{compactList(product.recipe_details, RECIPE_DETAIL_LABELS)}</strong></> : null}</span> : null}
          <span className="research-result-link">제품 보기 →</span>
        </button>
        <button
          className={isCompared ? 'research-result-compare is-added' : 'research-result-compare'}
          type="button"
          data-compare-product-id={product.product_id}
          aria-pressed={isCompared}
          aria-label={`${product.canonical_name} ${isCompared ? '비교에서 제거' : '비교에 추가'}`}
          disabled={compareDisabled}
          onClick={() => toggleCompare(product.product_id)}
        >
          <span>{isCompared ? '비교에서' : '비교에'}</span><strong>{isCompared ? '제거' : compareDisabled ? '5/5' : '추가'}</strong>
          {mode === 'lookup' ? <span className="research-result-compare-mobile" aria-hidden="true">{isCompared ? '✓ 담김' : compareDisabled ? '5/5' : '＋ 비교'}</span> : null}
        </button>
        {mode === 'explore' && energyEligible && needsEnergy && energyRows != null ? <EnergyResult row={energyByProduct.get(product.product_id)} sameFeed={product.feed_type === search.feedType[0]} /> : null}
      </div>
    }
    const grouped = mode === 'explore' && activeConditions > 0
    const avoidTerms = search.ingredientAvoidTerms ?? []
    const ingredientOnly = avoidTerms.length > 0 && activeEvidenceConditions === avoidTerms.length && energyMax == null
    const unverifiedHeading = ingredientOnly ? '포함 여부를 판단하기 어려운 후보' : '선택한 조건을 확인하지 못한 제품'
    const unverified = visibleProducts.filter(product => unverifiedResultIds.has(product.product_id)
      || hasUnspecifiedAvoidanceIngredient(product, avoidTerms, listReasons.byProduct.get(product.product_id)))
    const unverifiedIds = new Set(unverified.map(product => product.product_id))
    const confirmed = visibleProducts.filter(product => !unverifiedIds.has(product.product_id))
    return <div className="research-results-list">{mode === 'lookup' && packageStatus === 'error' ? <div className="catalog-inline-state is-error">
      <strong role="status">판매 규격을 불러오지 못했습니다.</strong>
      <span>제품 검색 결과와 비교 목록은 그대로 유지됩니다.</span>
      <button className="state-retry" type="button" onClick={retryResultPackages}>판매 규격 다시 불러오기</button>
    </div> : null}{listReasonsEnabled ? <IngredientReasonStatus status={listReasons.status} onRetry={listReasons.retry} /> : null}{grouped ? <>
      {confirmed.length ? <section className="result-evidence-group" aria-label={search.ingredientAvoidTerms?.length ? '확인한 자료에 선택 원료 표기 없음' : '선택한 표기를 확인한 제품'}>
        <div className="result-evidence-heading"><h2>{search.ingredientAvoidTerms?.length ? '확인한 자료에 선택 원료 표기 없음' : '선택한 표기를 확인한 제품'}</h2>{search.ingredientAvoidTerms?.length ? <p>이 표기만으로는 선택한 원료가 들어 있는지 알기 어려워요.</p> : null}</div>
        {confirmed.map(renderProduct)}
      </section> : null}
      {unverified.length ? <section className="result-evidence-group is-unverified" aria-label={unverifiedHeading}>
        <div className="result-evidence-heading"><h2>{unverifiedHeading}</h2><p>{ingredientOnly ? '원료표에 세부 종류가 표시되지 않았거나 확인한 자료가 일부일 수 있어요.' : '고른 조건의 표기나 근거를 확인하지 못했습니다. 제품의 원료·영양 정보 전체가 부족하다는 뜻은 아닙니다.'}</p></div>
        {unverified.map(renderProduct)}
      </section> : null}
    </> : visibleProducts.map(renderProduct)}{visibleCount < resultProducts.length ? <button className="load-more" type="button" onClick={loadMore}>제품 더 보기 · {resultProducts.length - visibleProducts.length}개 남음</button> : null}</div>
  }
  function renderQuickView() {
    if (!selectedProduct) return null
    const isCompared = compareIds.includes(selectedProduct.product_id)
    const basketFull = compareIds.length >= 5 && !isCompared
    const lookupMatches = mode === 'lookup' ? [...matchingPackageLabels(packageOptionLabels(selectedProduct), lookupQuery)] : []
    const packageReadPending = packageStatus !== 'loaded'
    const hasRepresentative = Boolean(selectedProduct.representative_package_size_text?.trim())
    const packageHeading = packageReadPending && hasRepresentative ? '대표 판매 규격' : catalogPackageHeading(selectedProduct)
    return <aside
      className="research-quick-view is-editorial"
      aria-label={selectedProduct.canonical_name}
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.defaultPrevented) {
          event.preventDefault()
          closeQuickView()
        }
      }}
    ><div className="quick-view-topline"><span>제품 정보</span><button ref={quickViewCloseRef} type="button" onClick={closeQuickView}>닫기 ×</button></div><div className="quick-view-scroll"><section className="quick-view-identity"><ProductImage className="quick-view-image" product={selectedProduct} /><div><span>{selectedProduct.brand}</span><h1>{selectedProduct.canonical_name}</h1><p>{selectedProduct.feed_type ?? '형태 미확인'} · {selectedProduct.life_stage ? optionLabel(selectedProduct.life_stage, LIFE_STAGE_LABELS) : '연령 미확인'}</p></div></section><div className="quick-view-actions"><button ref={quickViewCompareToggleRef} className={isCompared ? 'switch-compare-action is-added' : 'switch-compare-action'} type="button" disabled={basketFull} onClick={() => toggleCompare(selectedProduct.product_id)}>{isCompared ? '비교에서 제거' : compareIds.length >= 5 ? '비교는 최대 5개까지 가능합니다' : `비교에 추가 · ${compareIds.length}/5`}</button><button className="switch-compare-action" type="button" onClick={() => { if (mode === 'explore') recordExploreConsideration(selectedProduct.product_id, 'detail_open'); openDetail(selectedProduct.product_id) }}>상세 보기 →</button></div>
      {basketFull && compareItems.length > 0 ? <button ref={quickViewManageCompareRef} className="journey-inline-action" type="button" onClick={() => {
        quickViewCompareReturn.current = selectedProduct.product_id
        openCompare()
      }}>비교 목록 정리</button> : null}
      {mode === 'explore' && ingredientConditionsPending ? <CatalogIngredientNotice load={ingredientLoad} /> : null}{!ingredientConditionsPending && selectedEvaluation && activeEvidenceConditions > 0 ? <section className="quick-view-section"><h2>선택한 조건과 비교</h2><dl className="definition-list">{!search.ingredientAvoidTerms?.length || selectedEvaluation.confirmedMatches.length || selectedEvaluation.unknowns.length ? <>{selectedEvaluation.confirmedMatches.length ? <Definition label="확인된 조건">{selectedEvaluation.confirmedMatches.map(relationLabel).join(' · ')}</Definition> : null}{selectedEvaluation.unknowns.length ? <Definition label="미확인 조건">{selectedEvaluation.unknowns.map(unknownLabel).join(' · ')}</Definition> : null}</> : null}{[...(selectedEvaluation.ingredientReviewedNotFound ?? []), ...(selectedEvaluation.ingredientInsufficient ?? [])].map(term => {
      const wording = resultIngredientVerdict(selectedProduct, term)
      return <Definition key={term} label={optionLabel(term, INGREDIENT_AVOID_LABELS) + ' 포함 여부'}>{wording.summary}</Definition>
    })}{energyMax != null ? <Definition label="열량 조건"><EnergyResult row={energyByProduct.get(selectedProduct.product_id)} sameFeed={selectedProduct.feed_type === search.feedType[0]} max={energyMax} /></Definition> : null}</dl></section> : null}<section className="quick-view-section"><h2>핵심 정보</h2><dl className="definition-list">{lookupMatches.length ? <Definition label="검색 규격과 일치">{lookupMatches.join(' · ')}</Definition> : null}<div className="definition"><dt id="quick-view-package-label" tabIndex={-1}>{packageHeading}</dt><dd>
      {!packageReadPending || hasRepresentative ? <span>{packageOptionsLabel(selectedProduct)}</span> : null}
      {packageReadPending ? <p className="field-note" role={packageStatus === 'error' ? 'alert' : 'status'}>{packageStatus === 'error' ? '전체 판매 규격을 불러오지 못했습니다.' : '전체 판매 규격을 확인하고 있습니다.'}</p> : null}
      {packageStatus === 'error' ? <button className="state-retry" type="button" onClick={() => {
        document.getElementById('quick-view-package-label')?.focus({ preventScroll: true })
        loadPackageLabels()
      }}>판매 규격 다시 불러오기</button> : null}
    </dd></div>{selectedProduct.official_targets.length ? <Definition label="제품 표기 대상"><ValueList values={selectedProduct.official_targets} labels={TARGET_LABELS} /></Definition> : null}{selectedProduct.features.length ? <Definition label="제품 특징"><ValueList values={selectedProduct.features} labels={FEATURE_LABELS} /></Definition> : null}{selectedProduct.recipe_families.length ? <Definition label="레시피 종류"><ValueList values={selectedProduct.recipe_families} labels={RECIPE_FAMILY_LABELS} /></Definition> : null}{selectedProduct.recipe_details.length ? <Definition label="주요 레시피"><ValueList values={selectedProduct.recipe_details} labels={RECIPE_DETAIL_LABELS} /></Definition> : null}{selectedProduct.has_ingredient_details ? <Definition label="원료 구성"><IngredientComposition productId={selectedProduct.product_id} product={selectedProduct} avoidLabels={(search.ingredientAvoidTerms ?? []).map(term => INGREDIENT_AVOID_LABELS[term] ?? term)} /></Definition> : null}{selectedProduct.official_recipe_traits.length ? <Definition label="레시피 특성"><ValueList values={selectedProduct.official_recipe_traits} labels={RECIPE_TRAIT_LABELS} /></Definition> : null}</dl></section></div></aside>
  }

  const restartJourneyDialog = restartJourneyOpen ? <JourneyDialog title="새로 찾아볼까요?" onClose={() => setRestartJourneyOpen(false)}><p>탐색 메모, 남긴 후보와 교체 기록이 지워집니다. 필요하면 먼저 복사해 두세요.</p>{journeyClearFailed ? <JourneyClearError /> : null}<button className="secondary-action" type="button" onClick={() => setCopyJourneyOpen(true)}>기록 복사</button><button className="primary-action" type="button" onClick={() => restartSwitch(true)}>새로 찾기</button></JourneyDialog> : null
  const pendingSwitchProduct = products.find((product) => product.product_id === pendingSwitchProductId)
  const replaceSwitchDialog = pendingSwitchProduct ? <JourneyDialog title="이 사료에서 새로 찾아볼까요?" onClose={() => setPendingSwitchProductId(null)}><p>진행하던 탐색, 남긴 후보와 교체 기록이 지워집니다. 필요하면 먼저 복사해 두세요.</p>{journeyClearFailed ? <JourneyClearError /> : null}<button className="secondary-action" type="button" onClick={() => setCopyJourneyOpen(true)}>기록 복사</button><button className="primary-action" type="button" onClick={() => startSwitchFromProduct(pendingSwitchProduct, true)}>이 사료에서 새로 찾기</button></JourneyDialog> : null
  const journeyOverlays = <>{restartJourneyDialog}{replaceSwitchDialog}{copyJourneyOpen ? <JourneyCopy records={readJourneyRecords()} onClose={() => setCopyJourneyOpen(false)} /> : null}</>
  if (detailProduct && !(compareOpen && compareIds.includes(detailProduct.product_id))) return <>{journeyOverlays}<ProductDetailRoute product={detailProduct} focusBackOnOpen={Boolean((window.history.state as HistoryPayload | null)?.catfoodDetailEntry)} backLabel={selectedProduct ? '← 돌아가기 · 제품 정보' : detailWithoutReturnList ? '전체 사료 보기' : undefined} onHome={goHome} compared={compareIds.includes(detailProduct.product_id)} compareFull={compareIds.length >= 5} onToggleCompare={() => toggleCompare(detailProduct.product_id)} onFindAlternatives={() => startSwitchFromProduct(detailProduct)} onClose={closeDetail} initialTab={detailTab} onTabChange={changeDetailTab} /></>
  const resumableCurrent = products.find((product) => product.product_id === switchSession.currentProductId)
  const switchProgress = switchSession.currentProductId
    ? resumableCurrent ? resumableCurrent.brand + ' · ' + resumableCurrent.canonical_name : '이전 작업'
    : switchSession.query ? '현재 사료 검색 중' : null
  if (screen === 'home') return <>{journeyOverlays}<Home products={products} productCount={products.length} loading={loading} error={Boolean(error)} onRetryCatalog={loadCatalog} onStart={startFromHome} switchProgress={switchProgress} onRestartSwitch={() => restartSwitch()} /></>
  if (mode === 'switch') return <>{journeyOverlays}<SwitchRoute ingredientLoad={ingredientLoad} key={switchSession.restartId} products={products} loading={loading} error={error} missingCurrent={missingSwitchCurrent} packageStatus={packageStatus} onRetryPackages={loadPackageLabels} session={switchSession} onSessionChange={commitSwitchSession} onHistoryBack={backSwitchHistory} onHome={goHome} onModeChange={changeMode} onRetryCatalog={loadCatalog} onRestart={() => restartSwitch()} /></>

  const paneTitle = mode === 'explore' ? '조건으로 찾기' : '제품 찾기'
  const paneDescription = mode === 'explore' ? '필요한 항목만 골라주세요. 선택하지 않아도 전체 제품을 볼 수 있습니다.' : null
  const waitingForConditions = mode === 'explore' && editingConditions
  const canReturnToResults = waitingForConditions && (comparisonCriteriaApplied
    || (typeof window !== 'undefined' && Boolean((window.history.state as HistoryPayload | null)?.catfoodConditionEdit)))
  const resultCountText = visibleProducts.length < resultProducts.length ? `${resultProducts.length}개 중 ${visibleProducts.length}개 표시` : `${resultProducts.length}개의 제품`
  function resultSummary() {
    if (error || loading || (mode === 'lookup' && !lookupQuery.trim())) return null
    if (lookupPackageIncomplete) return packageStatus === 'error' ? '판매 규격 조회 실패' : '판매 규격 확인 중'
    if (mode === 'lookup' && !resultProducts.length && lookupNameMatches.length) return '입력한 판매 규격 미확인'
    if (mode === 'explore' && ingredientConditionsPending) return ingredientStatus === 'error' ? '원료 정보 조회 실패' : '원료 정보 확인 중'
    if (mode === 'explore' && energyPending) return energyError ? '열량 조회 실패 · 조건 유지 중' : '열량 확인 중'
    if (mode === 'explore' && activeConditions > 0 && !search.ingredientAvoidTerms?.length && resultProducts.length > 0) {
      return `표기 확인 ${resultProducts.length - unverifiedResultIds.size}개 · 조건 미확인 ${unverifiedResultIds.size}개`
    }
    return resultCountText
  }
  const resultSummaryText = resultSummary()
  const priorityLabels = additionalConditionLabels(search)
  const resultPriorityText = mode === 'explore' && countActiveConditions(search) > 0 && (priorityLabels.length > 0 || search.feedType.length || search.lifeStage.length)
    ? (priorityLabels.length === 1
      ? priorityLabels[0].replace(/ 표기$/, '') + (search.feedType.length || search.lifeStage.length ? ' 등 고른 조건이 더 많이 확인된 제품부터 보여줍니다.' : ' 표기가 있는 제품부터 보여줍니다.')
      : priorityLabels.length > 1
        ? '고른 조건이 더 많이 확인된 제품부터 보여줍니다.'
        : '선택한 형태·연령이 확인된 제품부터 보여줍니다.') + ' 표기가 없는 제품도 함께 봅니다.'
    : null
  const comparedNames = compareItems.map((item) => item.product.canonical_name)
  const showMobileRefine = mobileRefineOpen && mode === 'explore' && !editingConditions && !selectedProduct && !compareOpen && !detailProductId
  const shellClassName = ['research-shell', selectedProduct ? 'is-inspecting' : 'is-browsing', showMobileRefine ? 'is-mobile-refining' : ''].filter(Boolean).join(' ')
  return <div className={shellClassName} data-catalog-mode={mode}><SiteHeader className="research-topbar" onHome={goHome} onModeChange={changeMode} active={mode} status={error ? <span className="is-error">연결 오류</span> : loading ? '불러오는 중' : `제품 ${products.length}개`} />{compareOpen && !unavailableSharedCompare && compareItems.length ? <CompareRoute energyCriteriaLoad={activeComparisonCriteria && energyPending ? { failed: energyError, onRetry: retryEnergy } : undefined} catalogPackages={{ status: packageStatus, onRetry: loadPackageLabels }} generalHeadingRef={attachRecoveredCompareHeading} mobileOverviewRef={attachMobileOverview} onDisplayedCandidates={(ids) => ids.forEach((id) => recordExploreConsideration(id, 'compare_view', ids))} ingredientConditionsPending={activeComparisonCriteria && ingredientConditionsPending} ingredientLoad={ingredientLoad} ingredientAvoidTerms={activeComparisonCriteria ? search.ingredientAvoidTerms : undefined} items={compareItems} initialPairIds={(window.history.state as HistoryPayload | null)?.catfoodComparePair} detailProductId={detailProductId} detailTab={detailTab} onDetailOpen={openComparisonDetail} onDetailClose={closeDetail} onDetailTabChange={changeDetailTab} criteriaLabels={compareCriteria} onClose={closeCompare} onRemove={removeCompare} initialTab={compareTab} onTabChange={changeCompareTab} /> : <>{renderCriteriaBar()}{renderMobileRefineEntry()}<main className="research-workspace">{!selectedProduct ? <aside className="research-filters" id={mode === 'explore' && !editingConditions ? 'mobile-recipe-refine-panel' : undefined}
    onKeyDown={showMobileRefine ? (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return
      event.preventDefault()
      closeMobileRefine()
    } : undefined}><div className="research-pane-heading"><div>{canReturnToResults ? <button className="condition-return" type="button" onClick={cancelConditionEdit}>← 이전 결과로 돌아가기</button> : null}{waitingForConditions ? <div className="condition-heading-line"><strong id="research-condition-title" role="heading" aria-level={1} tabIndex={-1}>{paneTitle}</strong>{countActiveConditions(draftSearch) > 0 ? <span className="condition-draft-count">선택한 조건 {countActiveConditions(draftSearch)}개</span> : null}</div> : <strong>{paneTitle}</strong>}{paneDescription ? <span>{paneDescription}</span> : null}</div></div><div className="research-filter-scroll">{waitingForConditions && loading ? <div className="catalog-inline-state" role="status"><strong>제품 목록을 불러오는 중입니다.</strong><span>조건은 먼저 고를 수 있습니다.</span></div> : null}{waitingForConditions && error ? <div className="catalog-inline-state is-error" role="alert"><strong>제품 목록을 불러오지 못했습니다.</strong><span>선택한 조건은 그대로 유지됩니다.</span><button className="state-retry" type="button" onClick={event => retryWorkspaceCatalog(event, 'research-condition-title')}>다시 시도</button></div> : null}{renderLeftPane()}</div>{waitingForConditions ? <div className="condition-actions"><button className="secondary-action" type="button" onClick={resetDraft}>초기화</button><button className="primary-action" type="button" onClick={applyConditions}>이 조건으로 찾기</button></div> : null}</aside> : null}{!waitingForConditions ? <section className="research-results"><div className="research-results-heading"><div><strong id="research-results-title" role="heading" aria-level={1} tabIndex={-1}>제품 목록</strong><span role="status" aria-atomic="true" className={resultSummaryText ? undefined : 'visually-hidden'}>{resultSummaryText}</span>{!loading && !error && resultProducts.length > 0 && resultPriorityText ? <p className="result-priority-note">{resultPriorityText}</p> : null}{mode === 'explore' && !loading && !error && search.lifeStage.includes('adult') && !search.lifeStage.includes('all_life_stages') ? <p className="field-note" role="note">전연령 표기 제품은 현재 연령 조건에서 제외됩니다. 함께 보려면 조건 수정에서 전연령을 추가하세요. 연령 미확인 제품은 표시될 수 있습니다.</p> : null}</div></div><div className="research-results-scroll">{mode === 'explore' && !ingredientConditionsPending && !loading && !error && resultProducts.length > 0 && search.ingredientAvoidTerms?.length ? <p className="field-note" role="note">선택한 원료가 확인된 제품은 제외했습니다. 원료표만으로 포함 여부를 판단하기 어려운 제품은 목록에 남겨 두었어요.</p> : null}{renderResultList()}</div></section> : null}{renderQuickView()}</main>{compareIds.length && !waitingForConditions && !unavailableSharedCompare && !(sharedCompareWithoutList && (loading || error)) ? <div className="switch-compare-dock" role="status"><strong>비교 {compareIds.length}/5</strong><div className="switch-compare-dock-list">{comparedNames.join(' · ')}</div><button ref={compareDockButtonRef} type="button" onClick={openCompare}>비교 보기 →</button></div> : null}</>}</div>
}
