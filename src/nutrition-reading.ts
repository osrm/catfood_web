import type { ExploreEnergy } from './api'

const COMPARABLE_ENERGY_FEED_TYPES: readonly string[] = ['건식', '습식', '동결건조']
export function supportsEnergyComparison(feedType: string | null | undefined) {
  return COMPARABLE_ENERGY_FEED_TYPES.includes(feedType ?? '')
}

export type NutritionField = 'energy' | 'protein' | 'fat' | 'fiber' | 'moisture' | 'ash' | 'additional_nutrients'

export const BASIS_NUTRIENT_LABELS: Readonly<Record<string, string>> = { protein: '단백질', fat: '지방', fiber: '조섬유', moisture: '수분', ash: '조회분' }
const SUPPLEMENTAL_NUTRITION_LABELS: Record<string, string> = {
  energy: '열량', protein: '조단백질', fat: '조지방', fiber: '조섬유', moisture: '수분', ash: '조회분', additional_nutrients: '추가 영양성분',
}

export function supplementalNutritionFieldLabels(fields: readonly string[]) {
  return fields.map((field) => SUPPLEMENTAL_NUTRITION_LABELS[field] ?? field.replaceAll('_', ' ')).join(' · ')
}

// A supplemental field follows its own source, not the representative panel's scope.
export function nutritionEvidenceSource(detail: ExploreEnergy | null | undefined, field: NutritionField) {
  const supplemental = detail?.supplemental_nutrition_fields?.includes(field) ?? false
  return {
    supplemental,
    scope: supplemental ? detail?.supplemental_observation_scope : detail?.observation_scope,
    market: supplemental ? detail?.supplemental_market_code : detail?.market_code,
    currentFormula: supplemental ? detail?.supplemental_is_current_resolved_formula : detail?.is_current_resolved_formula,
  }
}

export function nutritionInterpretationNote(detail: ExploreEnergy | null | undefined, field: NutritionField) {
  if (!detail) return null
  const { scope, currentFormula } = nutritionEvidenceSource(detail, field)
  return scope === 'formula' && !currentFormula ? '현재 판매 제품과 같은 배합인지 미확인' : null
}

export function energyReferenceNote(detail: ExploreEnergy | null | undefined) {
  if (!detail) return null
  const formulaNote = nutritionInterpretationNote(detail, 'energy')
  if (formulaNote) return formulaNote
  const { scope, market, currentFormula } = nutritionEvidenceSource(detail, 'energy')
  if (!['variant', 'product', 'formula'].includes(scope ?? '')) return '자료 범위 미확인 · 참고 표기'
  return market && market !== 'KR' && !currentFormula ? '한국 판매 제품에 적용되는지 미확인 · 참고 표기' : null
}

const ADDITIONAL_NUTRIENT_LABELS: Record<string, string> = { calcium: '칼슘', phosphorus: '인', magnesium: '마그네슘', taurine: '타우린' }

export function nutritionNutrientLabel(key: string, rawName?: string | null) {
  return ADDITIONAL_NUTRIENT_LABELS[key] ?? rawName ?? key.replaceAll('_', ' ')
}

export function nutritionUnitSuffix(unit?: string | null) {
  return unit === '%' ? '%' : unit ? ` ${unit}` : ''
}

export function formatNutritionAmount(value: number | null | undefined, suffix: string, qualifier?: string | null) {
  if (value == null) return '미확인'
  const label = qualifier === 'min' ? ' 이상' : qualifier === 'max' ? ' 이하' : qualifier === 'typical' ? ' 평균값' : qualifier && qualifier !== 'reported' && qualifier !== 'exact' ? ` ${qualifier}` : ''
  return `${Number(value).toLocaleString('ko-KR')}${suffix}${label}`
}
