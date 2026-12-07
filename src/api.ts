import temporarilyHiddenProducts from '../data/temporarily-hidden-products.json'

// Explicit, reversible UI exclusions. Other products with missing facts remain visible.
const hiddenProductIds = new Set(temporarilyHiddenProducts)

export interface CatalogProduct {
  product_id: string
  brand: string
  canonical_name: string
  feed_type: string | null
  life_stage: string | null
  display_image_url: string | null
  representative_variant_id: string | null
  representative_package_size_text: string | null
  representative_package_weight_g: number | null
  representative_units_per_sale?: number | null
  representative_sale_total_weight_g?: number | null
  available_package_labels?: string[]
  variant_count: number
  has_variants: boolean
  ingredient_declaration_count: number
  full_ingredient_declaration_count: number
  has_ingredient_details: boolean
  has_full_ingredient_declaration: boolean
  nutrition_panel_count?: number
  has_nutrition_details?: boolean
  manufacturing_observation_count: number
  has_manufacturing_details: boolean
  manufacturing_country_codes: string[]
  manufacturing_has_variant_scope?: boolean
  market_observation_count?: number
  has_market_details?: boolean
  assessed_market_country_codes?: string[]
  current_market_country_codes?: string[]
  formula_match_market_country_codes?: string[]
  ingredient_term_result_count: number | null
  confirmed_present_ingredient_terms: string[] | null
  direct_evidence_ingredient_terms: string[] | null
  flavor_associated_ingredient_terms: string[] | null
  reviewed_not_found_ingredient_terms: string[] | null
  insufficient_evidence_ingredient_terms: string[] | null
  official_targets: string[]
  features: string[]
  recipe_families: string[]
  recipe_details: string[]
  official_recipe_traits: string[]
}

export type FormulaEvidenceStatus = 'confirmed' | 'conflicting' | 'unresolved' | 'not_observed'

export interface ProductVariant {
  product_id: string
  variant_id: string
  package_size_text: string | null
  package_weight_g: number | null
  units_per_sale: number | null
  sale_total_weight_g: number | null
  sales_bundle_status: string | null
  display_rank: number
  variant_count: number
  formula_evidence_status: FormulaEvidenceStatus
  recipe_families: string[]
  recipe_details: string[]
  official_recipe_traits: string[]
  ingredient_term_result_count: number
  confirmed_present_ingredient_terms: string[]
  direct_evidence_ingredient_terms: string[]
  flavor_associated_ingredient_terms: string[]
  reviewed_not_found_ingredient_terms: string[]
  insufficient_evidence_ingredient_terms: string[]
}

interface CatalogPackageOption {
  product_id: string
  variant_id: string
  package_size_text?: string | null
  package_weight_g?: number | string | null
  units_per_sale?: number | string | null
}

export interface AdditionalNutrient {
  nutrient_key: string
  raw_name: string | null
  amount: number | null
  unit: string | null
  qualifier: string | null
}

export interface CompareNutrition {
  product_id: string
  variant_id: string | null
  observation_scope: string
  market_code: string | null
  panel_type: string | null
  protein_pct: number | null
  protein_qualifier: string | null
  fat_pct: number | null
  fat_qualifier: string | null
  fiber_pct: number | null
  fiber_qualifier: string | null
  moisture_pct: number | null
  moisture_qualifier: string | null
  ash_pct: number | null
  ash_qualifier: string | null
  kcal_per_kg: number | null
  kcal_per_100g: number | null
  energy_basis: string | null
  is_korea_market_observation: boolean
  is_current_resolved_formula: boolean
  additional_nutrients?: AdditionalNutrient[]
  additional_nutrient_count?: number
  supplemental_nutrition_fields?: string[]
  supplemental_observation_scope?: string | null
  supplemental_market_code?: string | null
  supplemental_is_current_resolved_formula?: boolean
  basis_specific_nutrition_basis?: string | null
  basis_specific_nutrition_values?: AdditionalNutrient[]
}

// Only the energy value and its own evidence; no full nutrition prefetch.
export type ExploreEnergy = Pick<CompareNutrition,
  'product_id' | 'variant_id' | 'observation_scope' | 'market_code' |
  'kcal_per_kg' | 'kcal_per_100g' | 'energy_basis' | 'is_current_resolved_formula' |
  'supplemental_nutrition_fields' | 'supplemental_observation_scope' |
  'supplemental_market_code' | 'supplemental_is_current_resolved_formula'>

export type EnergyPackage = Pick<ProductVariant, 'product_id' | 'variant_id' | 'package_size_text' | 'package_weight_g' | 'units_per_sale'>

export interface CompareIngredients {
  product_id: string
  variant_id: string | null
  observation_scope: string
  market_code: string | null
  declaration_scope: string | null
  completeness_status: string | null
  raw_text: string | null
  ingredient_names: string[]
  ingredient_count: number
  is_korea_market_observation: boolean
  is_current_resolved_formula: boolean
  supplemental_full_raw_text?: string | null
  supplemental_full_ingredient_names?: string[]
  supplemental_full_ingredient_count?: number
  supplemental_observation_scope?: string | null
  supplemental_market_code?: string | null
  supplemental_is_current_resolved_formula?: boolean
  is_manufacturer_source?: boolean
}

export type ListIngredientSource = Pick<CompareIngredients, 'product_id' | 'variant_id' | 'raw_text' | 'completeness_status' | 'observation_scope' | 'market_code' | 'is_current_resolved_formula' | 'is_manufacturer_source'>

export interface ProductManufacturingDetail {
  product_id: string
  observation_scope: string
  country_code: string | null
  manufacturer: string | null
  plant: string | null
  is_current_resolved_formula: boolean
}

export interface ProductManufacturingScopeDetail {
  product_id: string
  variant_id: string | null
  observation_scope: string
  country_code: string | null
  manufacturer: string | null
  plant: string | null
  is_current_resolved_formula: boolean
  display_rank: number
}

export interface ProductMarketDetail {
  product_id: string
  country_code: string
  distribution_status: string
  formula_correspondence_status: string
  counterpart_name: string | null
  assessed_at: string | null
  is_current_product_confirmed: boolean
  is_formula_match_confirmed: boolean
  display_rank: number
  country_observation_count: number
}

const CATALOG_INGREDIENT_FIELDS = [
  'ingredient_term_result_count', 'confirmed_present_ingredient_terms',
  'direct_evidence_ingredient_terms', 'flavor_associated_ingredient_terms',
  'reviewed_not_found_ingredient_terms', 'insufficient_evidence_ingredient_terms',
] as const
export type CatalogIngredientFacts = { product_id: string; ingredient_term_result_count: number } & Record<Exclude<typeof CATALOG_INGREDIENT_FIELDS[number], 'ingredient_term_result_count'>, string[]>

const CATALOG_FIELDS = [
  'product_id',
  'brand',
  'canonical_name',
  'feed_type',
  'life_stage',
  'display_image_url',
  'representative_variant_id',
  'representative_package_size_text',
  'representative_package_weight_g',
  'representative_units_per_sale',
  'representative_sale_total_weight_g',
  'variant_count',
  'has_variants',
  'ingredient_declaration_count',
  'full_ingredient_declaration_count',
  'has_ingredient_details',
  'has_full_ingredient_declaration',
  'manufacturing_observation_count',
  'has_manufacturing_details',
  'manufacturing_country_codes',
  'manufacturing_has_variant_scope',
  'official_targets',
  'features',
  'recipe_families',
  'recipe_details',
  'official_recipe_traits',
].join(',')

const VARIANT_FIELDS = [
  'product_id',
  'variant_id',
  'package_size_text',
  'package_weight_g',
  'units_per_sale',
  'sale_total_weight_g',
  'sales_bundle_status',
  'display_rank',
  'variant_count',
  'formula_evidence_status',
  'recipe_families',
  'recipe_details',
  'official_recipe_traits',
  'ingredient_term_result_count',
  'confirmed_present_ingredient_terms',
  'direct_evidence_ingredient_terms',
  'flavor_associated_ingredient_terms',
  'reviewed_not_found_ingredient_terms',
  'insufficient_evidence_ingredient_terms',
].join(',')

const CATALOG_PACKAGE_FIELDS = [
  'product_id',
  'variant_id',
  'package_size_text',
  'package_weight_g',
  'units_per_sale',
  'sale_total_weight_g',
  'display_rank',
].join(',')

const COMPARE_NUTRITION_FIELDS = [
  'product_id',
  'variant_id',
  'observation_scope',
  'market_code',
  'panel_type',
  'protein_pct',
  'protein_qualifier',
  'fat_pct',
  'fat_qualifier',
  'fiber_pct',
  'fiber_qualifier',
  'moisture_pct',
  'moisture_qualifier',
  'ash_pct',
  'ash_qualifier',
  'kcal_per_kg',
  'kcal_per_100g',
  'energy_basis',
  'is_korea_market_observation',
  'is_current_resolved_formula',
  'additional_nutrients',
  'additional_nutrient_count',
  'supplemental_nutrition_fields',
  'supplemental_observation_scope',
  'supplemental_market_code',
  'supplemental_is_current_resolved_formula',
  'basis_specific_nutrition_basis',
  'basis_specific_nutrition_values',
].join(',')

const COMPARE_INGREDIENT_FIELDS = [
  'product_id',
  'variant_id',
  'observation_scope',
  'market_code',
  'declaration_scope',
  'completeness_status',
  'raw_text',
  'ingredient_names',
  'ingredient_count',
  'is_korea_market_observation',
  'is_current_resolved_formula',
  'supplemental_full_raw_text',
  'supplemental_full_ingredient_names',
  'supplemental_full_ingredient_count',
  'supplemental_observation_scope',
  'supplemental_market_code',
  'supplemental_is_current_resolved_formula',
].join(',')

const PRODUCT_MANUFACTURING_FIELDS = [
  'product_id',
  'observation_scope',
  'country_code',
  'manufacturer',
  'plant',
  'is_current_resolved_formula',
].join(',')

const PRODUCT_MANUFACTURING_SCOPE_FIELDS = [
  'product_id',
  'variant_id',
  'observation_scope',
  'country_code',
  'manufacturer',
  'plant',
  'is_current_resolved_formula',
  'display_rank',
].join(',')

const PRODUCT_MARKET_FIELDS = [
  'product_id',
  'country_code',
  'distribution_status',
  'formula_correspondence_status',
  'counterpart_name',
  'assessed_at',
  'is_current_product_confirmed',
  'is_formula_match_confirmed',
  'display_rank',
  'country_observation_count',
].join(',')

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string')
}

function asAdditionalNutrients(value: unknown): AdditionalNutrient[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is AdditionalNutrient => Boolean(item) && typeof item === 'object' && 'nutrient_key' in item)
}

function normalizeProduct(value: CatalogProduct): CatalogProduct {
  return {
    ...value,
    available_package_labels: asStringArray(value.available_package_labels),
    manufacturing_country_codes: asStringArray(value.manufacturing_country_codes),
    manufacturing_has_variant_scope: value.manufacturing_has_variant_scope === true,
    confirmed_present_ingredient_terms: value.confirmed_present_ingredient_terms == null ? null : asStringArray(value.confirmed_present_ingredient_terms),
    direct_evidence_ingredient_terms: value.direct_evidence_ingredient_terms == null ? null : asStringArray(value.direct_evidence_ingredient_terms),
    flavor_associated_ingredient_terms: value.flavor_associated_ingredient_terms == null ? null : asStringArray(value.flavor_associated_ingredient_terms),
    reviewed_not_found_ingredient_terms: value.reviewed_not_found_ingredient_terms == null ? null : asStringArray(value.reviewed_not_found_ingredient_terms),
    insufficient_evidence_ingredient_terms: value.insufficient_evidence_ingredient_terms == null ? null : asStringArray(value.insufficient_evidence_ingredient_terms),
    official_targets: asStringArray(value.official_targets),
    features: asStringArray(value.features),
    recipe_families: asStringArray(value.recipe_families),
    recipe_details: asStringArray(value.recipe_details),
    official_recipe_traits: asStringArray(value.official_recipe_traits),
  }
}

function normalizeVariant(value: ProductVariant): ProductVariant {
  return {
    ...value,
    recipe_families: asStringArray(value.recipe_families),
    recipe_details: asStringArray(value.recipe_details),
    official_recipe_traits: asStringArray(value.official_recipe_traits),
    confirmed_present_ingredient_terms: asStringArray(value.confirmed_present_ingredient_terms),
    direct_evidence_ingredient_terms: asStringArray(value.direct_evidence_ingredient_terms),
    flavor_associated_ingredient_terms: asStringArray(value.flavor_associated_ingredient_terms),
    reviewed_not_found_ingredient_terms: asStringArray(value.reviewed_not_found_ingredient_terms),
    insufficient_evidence_ingredient_terms: asStringArray(value.insufficient_evidence_ingredient_terms),
  }
}

function normalizeCompareNutrition(value: CompareNutrition): CompareNutrition {
  return {
    ...value,
    supplemental_nutrition_fields: asStringArray(value.supplemental_nutrition_fields),
    basis_specific_nutrition_values: asAdditionalNutrients(value.basis_specific_nutrition_values),
  }
}

function normalizeCompareIngredients(value: CompareIngredients): CompareIngredients {
  return {
    ...value,
    ingredient_names: asStringArray(value.ingredient_names),
    supplemental_full_ingredient_names: asStringArray(value.supplemental_full_ingredient_names),
  }
}

function apiConfig() {
  const baseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

  if (!baseUrl || !publishableKey) {
    throw new Error(
      'Supabase 연결 정보가 없습니다. .env.local에 VITE_SUPABASE_URL과 VITE_SUPABASE_PUBLISHABLE_KEY를 설정하십시오.',
    )
  }

  return { baseUrl: baseUrl.replace(/\/$/, ''), publishableKey }
}

function requestHeaders(publishableKey: string) {
  return {
    apikey: publishableKey,
    'Accept-Profile': 'api',
  }
}

async function fetchRead(url: URL, options: RequestInit) {
  const response = await fetch(url, options)
  const fields = url.searchParams.get('select')?.split(',')
  if (response.status !== 400 || !fields?.includes('is_manufacturer_source')) return response
  const error = await response.clone().json().catch(() => null)
  if (!['42703', 'PGRST204'].includes(error?.code) || typeof error?.message !== 'string' || !error.message.includes('is_manufacturer_source')) return response
  // Older API deployments can still provide the label without its publisher.
  const compatibleUrl = new URL(url)
  compatibleUrl.searchParams.set('select', fields.filter(field => field !== 'is_manufacturer_source').join(','))
  return fetch(compatibleUrl, options)
}

async function isStatementTimeout(response: Response) {
  if (response.status !== 500) return false
  const error = await response.clone().json().catch(() => null)
  return error?.code === '57014' && typeof error.message === 'string' && /statement timeout/i.test(error.message)
}

async function fetchAfterStatementTimeout(url: URL, options: RequestInit) {
  const response = await fetchRead(url, options)
  if (!await isStatementTimeout(response)) return response

  // Give a timed-out read one more chance while the current screen stays open.
  options.signal?.throwIfAborted()
  await new Promise(resolve => setTimeout(resolve, 300))
  options.signal?.throwIfAborted()
  return fetchRead(url, options)
}

async function fetchRows<T>(
  view: string,
  fields: string,
  productFilter: string,
  signal?: AbortSignal,
  order?: string,
  limit = '20',
): Promise<T[]> {
  const { baseUrl, publishableKey } = apiConfig()
  const url = new URL(`${baseUrl}/rest/v1/${view}`)
  url.searchParams.set('select', fields)
  url.searchParams.set('product_id', productFilter)
  if (order) url.searchParams.set('order', order)
  url.searchParams.set('limit', limit)

  const read = view === 'compare_product_ingredients' || view === 'switch_current_variant_options'
    ? fetchAfterStatementTimeout
    : fetchRead
  const response = await read(url, {
    signal,
    headers: requestHeaders(publishableKey),
  })

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    throw new Error(`Data API ${response.status}: ${detail || response.statusText}`)
  }

  return (await response.json()) as T[]
}

async function fetchCompareRows<T>(
  view: 'compare_product_nutrition_scoped' | 'compare_product_ingredients_scoped',
  fields: string,
  productIds: string[],
  signal?: AbortSignal,
): Promise<T[]> {
  if (productIds.length === 0) return []
  const { baseUrl, publishableKey } = apiConfig()
  const url = new URL(`${baseUrl}/rest/v1/rpc/${view}`)
  url.searchParams.set('select', fields)
  url.searchParams.set('p_product_ids', `{${productIds.map((id) => JSON.stringify(id)).join(',')}}`)
  url.searchParams.set('limit', '5')

  const response = await fetchAfterStatementTimeout(url, {
    signal,
    headers: requestHeaders(publishableKey),
  })
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 240)
    throw new Error(`Data API ${response.status}: ${detail || response.statusText}`)
  }
  return (await response.json()) as T[]
}

function fallbackPackageLabel(product: CatalogProduct): string {
  const size = product.representative_package_size_text?.trim()
  if (!size) return '판매 규격 미확인'
  const units = product.representative_units_per_sale ?? null
  return units && units > 1 ? `${size} × ${units}` : size
}

function packageOptionLabel(option: CatalogPackageOption): string | null {
  const size = option.package_size_text?.trim()
    || (option.package_weight_g != null ? `${Number(option.package_weight_g).toLocaleString('ko-KR')} g` : null)
  if (!size) return null
  const units = Number(option.units_per_sale)
  return units > 1 ? `${size} × ${units}` : size
}

function packageLabelsByProduct(rows: CatalogPackageOption[]): Map<string, string[]> {
  const result = new Map<string, string[]>()
  for (const row of rows) {
    const label = packageOptionLabel(row)
    if (!label) continue
    const current = result.get(row.product_id) ?? []
    if (!current.includes(label)) current.push(label)
    result.set(row.product_id, current)
  }
  return result
}

export function productPackageOptionsLabel(product: CatalogProduct): string {
  return product.available_package_labels?.length
    ? product.available_package_labels.join(' · ')
    : fallbackPackageLabel(product)
}

function isPackageOption(value: unknown): value is CatalogPackageOption {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  const numeric = (field: unknown) => typeof field === 'number'
    || (typeof field === 'string' && field.trim().length > 0)
  return typeof row.product_id === 'string' && row.product_id.trim().length > 0
    && typeof row.variant_id === 'string' && row.variant_id.trim().length > 0
    && (row.package_size_text == null || typeof row.package_size_text === 'string')
    && (row.package_weight_g == null || (numeric(row.package_weight_g) && Number.isFinite(Number(row.package_weight_g))))
    && (row.units_per_sale == null || (numeric(row.units_per_sale) && Number.isSafeInteger(Number(row.units_per_sale))))
}

async function fetchCatalogPackageOptions(signal?: AbortSignal): Promise<CatalogPackageOption[]> {
  const { baseUrl, publishableKey } = apiConfig()
  const url = new URL(`${baseUrl}/rest/v1/catalog_package_options`)
  url.searchParams.set('select', CATALOG_PACKAGE_FIELDS)
  url.searchParams.set('order', 'product_id.asc,display_rank.asc,variant_id.asc')
  // The public API caps each response at 1,000 rows, even with a larger limit.
  const pageSize = 1000
  url.searchParams.set('limit', String(pageSize))
  const rows: CatalogPackageOption[] = []
  const seen = new Set<string>()
  for (let offset = 0; ; offset += pageSize) {
    url.searchParams.set('offset', String(offset))
    const response = await fetch(url, {
      signal,
      headers: requestHeaders(publishableKey),
    })
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 240)
      throw new Error(`Package API ${response.status}: ${detail || response.statusText}`)
    }
    const page: unknown = await response.json()
    if (!Array.isArray(page) || page.length > pageSize || !page.every(isPackageOption)) {
      throw new Error('Invalid package options response')
    }
    // An overlapping page can hide later valid sizes. Never treat the shortened
    // apparent list as evidence that the user-entered size does not exist.
    for (const option of page) {
      const key = JSON.stringify([option.product_id, option.variant_id])
      if (seen.has(key)) throw new Error('Invalid package options: overlapping rows')
      seen.add(key)
      rows.push(option)
    }
    if (page.length < pageSize) return rows
  }
}

async function readCatalogSummary(url: URL, headers: HeadersInit, signal?: AbortSignal): Promise<unknown> {
  const retryDelays = [750, 1500]
  for (let attempt = 0; ; attempt += 1) {
    signal?.throwIfAborted()
    const timeout = AbortSignal.timeout(5500)
    const attemptSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
    const delay = retryDelays[attempt]
    try {
      const response = await fetch(url, { headers, signal: attemptSignal })
      if (response.ok) return response.json()
      if (delay === undefined || !await isStatementTimeout(response)) {
        const detail = (await response.text()).slice(0, 240)
        throw new Error(`Catalog API ${response.status}: ${detail || response.statusText}`)
      }
    } catch (error) {
      signal?.throwIfAborted()
      if (delay === undefined || (!timeout.aborted && !(error instanceof TypeError))) throw error
    }
    // Stagger read retries so simultaneous reloads don't immediately repeat the same burst.
    await new Promise(resolve => setTimeout(resolve, delay + Math.random() * 250))
  }
}

export async function fetchCatalog(signal?: AbortSignal): Promise<CatalogProduct[]> {
  const { baseUrl, publishableKey } = apiConfig()
  const url = new URL(`${baseUrl}/rest/v1/effective_product_catalog_summary`)
  url.searchParams.set('select', CATALOG_FIELDS)
  url.searchParams.set('order', 'brand.asc,canonical_name.asc,product_id.asc')
  const pageSize = 1000
  url.searchParams.set('limit', String(pageSize))

  const headers = requestHeaders(publishableKey)
  const rawProducts: CatalogProduct[] = []
  const seen = new Set<string>()
  for (let offset = 0; ; offset += pageSize) {
    url.searchParams.set('offset', String(offset))
    const page = await readCatalogSummary(url, headers, signal)
    signal?.throwIfAborted()
    if (!Array.isArray(page) || page.length > pageSize) throw new Error('Invalid catalog response')
    for (const row of page) {
      if (!row || typeof row.product_id !== 'string' || !row.product_id || seen.has(row.product_id)) {
        throw new Error('Incomplete catalog response')
      }
      seen.add(row.product_id)
      rawProducts.push(row)
    }
    if (page.length < pageSize) break
  }
  return rawProducts.filter(value => !hiddenProductIds.has(value.product_id)).map((value) => normalizeProduct({
    ...value,
    ingredient_term_result_count: null,
    confirmed_present_ingredient_terms: null,
    direct_evidence_ingredient_terms: null,
    flavor_associated_ingredient_terms: null,
    reviewed_not_found_ingredient_terms: null,
    insufficient_evidence_ingredient_terms: null,
    available_package_labels: [],
  }))
}

// Keep this optional enrichment separate so it cannot delay product names or
// publish a partial set after a later page fails.
export async function fetchCatalogPackageLabels(signal?: AbortSignal): Promise<Map<string, string[]>> {
  const timeout = AbortSignal.timeout(6000)
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  const rows = await fetchCatalogPackageOptions(requestSignal)
  requestSignal.throwIfAborted()
  return packageLabelsByProduct(rows)
}

// Shared validation keeps incomplete reads distinct from loaded empty facts.
async function fetchIngredientFacts(productIds: string[], signal?: AbortSignal, productId?: string): Promise<CatalogIngredientFacts[]> {
  const { baseUrl, publishableKey } = apiConfig()
  const url = new URL(`${baseUrl}/rest/v1/effective_product_catalog_summary`)
  url.searchParams.set('select', ['product_id', ...CATALOG_INGREDIENT_FIELDS].join(','))
  url.searchParams.set('order', 'product_id.asc')
  const pageSize = productId ? 1 : 1000
  url.searchParams.set('limit', String(pageSize))
  if (productId) url.searchParams.set('product_id', `eq.${productId}`)
  const headers = requestHeaders(publishableKey)
  const expected = new Set(productIds)
  const seen = new Set<string>()
  const rows: Array<Record<string, unknown>> = []
  for (let offset = 0; ; offset += pageSize) {
    signal?.throwIfAborted()
    if (!productId) url.searchParams.set('offset', String(offset))
    const response = await fetchAfterStatementTimeout(url, { signal, headers })
    if (!response.ok) throw new Error(`Ingredient facts API ${response.status}`)
    const page: unknown = await response.json()
    signal?.throwIfAborted()
    if (!Array.isArray(page) || page.length > pageSize) throw new Error('Invalid ingredient facts response')
    for (const row of page) {
      // Ignore only known hidden identities; no visible row may be missing or repeated.
      if (hiddenProductIds.has(row?.product_id)) continue
      if (!row || typeof row !== 'object' || !expected.has(row.product_id) || seen.has(row.product_id)
        || !Number.isInteger(row.ingredient_term_result_count) || row.ingredient_term_result_count < 0
        || CATALOG_INGREDIENT_FIELDS.slice(1).some(field => !Array.isArray(row[field]) || row[field].some((value: unknown) => typeof value !== 'string'))) {
        throw new Error('Incomplete ingredient facts response')
      }
      seen.add(row.product_id)
      rows.push(row)
    }
    if (productId || page.length < pageSize) break
  }
  if (seen.size !== expected.size) throw new Error('Catalog changed or ingredient facts are incomplete')
  return rows.map(row => Object.fromEntries(['product_id', ...CATALOG_INGREDIENT_FIELDS].map(field => [field, row[field]])) as CatalogIngredientFacts)
}

// Catalog-wide completeness is required by filtering and comparison criteria.
export function fetchCatalogIngredientFacts(productIds: string[], signal?: AbortSignal) {
  return fetchIngredientFacts(productIds, signal)
}

export async function fetchProductIngredientFacts(productId: string, signal?: AbortSignal): Promise<CatalogIngredientFacts> {
  const rows = await fetchIngredientFacts([productId], signal, productId)
  return rows[0]
}

export async function fetchProductVariants(
  productId: string,
  signal?: AbortSignal,
): Promise<ProductVariant[]> {
  // Restored SWITCH sessions can request variants before catalog sanitization.
  if (hiddenProductIds.has(productId)) return []
  const data = await fetchRows<ProductVariant>(
    'switch_current_variant_options',
    VARIANT_FIELDS,
    `eq.${productId}`,
    signal,
    'display_rank.asc,variant_id.asc',
    '100',
  )
  return data.map(normalizeVariant)
}

export async function fetchExploreEnergy(signal?: AbortSignal): Promise<ExploreEnergy[]> {
  const { baseUrl, publishableKey } = apiConfig()
  const url = new URL(baseUrl + '/rest/v1/compare_product_nutrition')
  url.searchParams.set('select', 'product_id,variant_id,observation_scope,market_code,kcal_per_kg,kcal_per_100g,energy_basis,is_current_resolved_formula,supplemental_nutrition_fields,supplemental_observation_scope,supplemental_market_code,supplemental_is_current_resolved_formula')
  url.searchParams.set('order', 'product_id.asc')
  url.searchParams.set('limit', '1000')
  const rows: ExploreEnergy[] = []
  const ids = new Set<string>()
  for (let offset = 0; ; offset += 1000) {
    url.searchParams.set('offset', String(offset))
    const response = await fetchAfterStatementTimeout(url, { signal, headers: requestHeaders(publishableKey) })
    if (!response.ok) throw new Error('Energy API ' + response.status)
    const page = await response.json() as ExploreEnergy[]
    for (const row of page) {
      if (!row.product_id || ids.has(row.product_id)) throw new Error('Incomplete energy response')
      ids.add(row.product_id)
      rows.push({ ...row, supplemental_nutrition_fields: asStringArray(row.supplemental_nutrition_fields) })
    }
    if (page.length < 1000) return rows
  }
}

// Resolve only the evidence packages currently shown in the candidate list.
export async function fetchEnergyPackages(variantIds: string[], signal?: AbortSignal): Promise<EnergyPackage[]> {
  const ids = [...new Set(variantIds)]
  const { baseUrl, publishableKey } = apiConfig()
  const rows: EnergyPackage[] = []
  for (let start = 0; start < ids.length; start += 80) {
    const batch = ids.slice(start, start + 80)
    const url = new URL(baseUrl + '/rest/v1/switch_current_variant_options')
    url.searchParams.set('select', 'product_id,variant_id,package_size_text,package_weight_g,units_per_sale')
    url.searchParams.set('variant_id', `in.(${batch.map(id => JSON.stringify(id)).join(',')})`)
    url.searchParams.set('limit', String(batch.length))
    const response = await fetch(url, { signal, headers: requestHeaders(publishableKey) })
    if (!response.ok) throw new Error('Energy package API ' + response.status)
    const page = await response.json() as EnergyPackage[]
    rows.push(...page.filter(row => batch.includes(row.variant_id) && !hiddenProductIds.has(row.product_id)))
  }
  return rows
}

// Selected-source wording and scope only; variant identity prevents package equivalence claims.
export async function fetchListIngredientSources(
  productIds: string[],
  signal?: AbortSignal,
  onBatch?: (ids: readonly string[], rows: readonly ListIngredientSource[]) => void,
): Promise<ListIngredientSource[]> {
  const ids = [...new Set(productIds)].filter(id => !hiddenProductIds.has(id))
  if (!ids.length) return []
  const { baseUrl, publishableKey } = apiConfig()
  const fields = 'product_id,variant_id,raw_text,completeness_status,observation_scope,market_code,is_current_resolved_formula,is_manufacturer_source'
  const rows: ListIngredientSource[] = []
  let useLegacyView = false
  for (let start = 0; start < ids.length; start += 80) {
    const batch = ids.slice(start, start + 80)
    const encodedIds = batch.map(id => JSON.stringify(id)).join(',')
    const limit = String(batch.length)
    let page: ListIngredientSource[] | undefined
    if (!useLegacyView) {
      const url = new URL(`${baseUrl}/rest/v1/rpc/list_product_ingredient_sources`)
      url.search = new URLSearchParams({ select: fields, p_product_ids: `{${encodedIds}}`, order: 'product_id.asc', limit }).toString()
      const response = await fetchAfterStatementTimeout(url, { signal, headers: requestHeaders(publishableKey) })
      if (response.ok) page = await response.json() as ListIngredientSource[]
      else {
        const error = response.status === 404 ? await response.clone().json().catch(() => null) : null
        if (error?.code !== 'PGRST202') {
          const detail = (await response.text()).slice(0, 240)
          throw new Error(`Data API ${response.status}: ${detail || response.statusText}`)
        }
        // The existing view keeps working while the database migration is rolled out.
        useLegacyView = true
      }
    }
    if (!page) {
      signal?.throwIfAborted()
      page = await fetchRows<ListIngredientSource>('compare_product_ingredients', fields, `in.(${encodedIds})`, signal, 'product_id.asc', limit)
    }
    if (page.some(row => !batch.includes(row.product_id)) || new Set(page.map(row => row.product_id)).size !== page.length) throw new Error('Ambiguous ingredient sources')
    signal?.throwIfAborted()
    onBatch?.(batch, page)
    rows.push(...page)
  }
  return rows
}

export async function fetchCompareNutrition(
  productIds: string[],
  signal?: AbortSignal,
): Promise<CompareNutrition[]> {
  const data = await fetchCompareRows<CompareNutrition>(
    'compare_product_nutrition_scoped',
    COMPARE_NUTRITION_FIELDS,
    productIds,
    signal,
  )
  return data.map(normalizeCompareNutrition)
}

export async function fetchCompareIngredients(
  productIds: string[],
  signal?: AbortSignal,
): Promise<CompareIngredients[]> {
  const data = await fetchCompareRows<CompareIngredients>(
    'compare_product_ingredients_scoped', COMPARE_INGREDIENT_FIELDS + ',is_manufacturer_source', productIds, signal,
  )
  return data.map(normalizeCompareIngredients)
}

export async function fetchProductManufacturing(
  productId: string,
  signal?: AbortSignal,
): Promise<ProductManufacturingDetail | null> {
  const rows = await fetchRows<ProductManufacturingDetail>(
    'product_detail_manufacturing',
    PRODUCT_MANUFACTURING_FIELDS,
    `eq.${productId}`,
    signal,
    undefined,
    '1',
  )
  return rows[0] ?? null
}

export async function fetchProductManufacturingScope(
  productId: string,
  signal?: AbortSignal,
): Promise<ProductManufacturingScopeDetail[]> {
  return fetchRows<ProductManufacturingScopeDetail>(
    'product_detail_manufacturing_scope',
    PRODUCT_MANUFACTURING_SCOPE_FIELDS,
    `eq.${productId}`,
    signal,
    'display_rank.asc',
    '100',
  )
}

export async function fetchProductMarkets(
  productId: string,
  signal?: AbortSignal,
): Promise<ProductMarketDetail[]> {
  return fetchRows<ProductMarketDetail>(
    'product_detail_markets',
    PRODUCT_MARKET_FIELDS,
    `eq.${productId}`,
    signal,
    'display_rank.asc,country_code.asc',
    '50',
  )
}
