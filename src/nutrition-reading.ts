import type { ExploreEnergy } from './api'

export type NutritionField = 'energy' | 'protein' | 'fat' | 'fiber' | 'moisture' | 'ash' | 'additional_nutrients'

// A supplemental field follows its own source, not the representative panel's scope.
export function nutritionInterpretationNote(detail: ExploreEnergy | null | undefined, field: NutritionField) {
  if (!detail) return null
  const supplemental = detail.supplemental_nutrition_fields?.includes(field)
  const scope = supplemental ? detail.supplemental_observation_scope : detail.observation_scope
  const currentFormula = supplemental ? detail.supplemental_is_current_resolved_formula : detail.is_current_resolved_formula
  return scope === 'formula' && !currentFormula ? '현재 판매 제품과 같은 배합인지 미확인' : null
}

export function energyReferenceNote(detail: ExploreEnergy | null | undefined) {
  if (!detail) return null
  const formulaNote = nutritionInterpretationNote(detail, 'energy')
  if (formulaNote) return formulaNote
  const supplemental = detail.supplemental_nutrition_fields?.includes('energy')
  const scope = supplemental ? detail.supplemental_observation_scope : detail.observation_scope
  if (!['variant', 'product', 'formula'].includes(scope ?? '')) return '자료 범위 미확인 · 참고 표기'
  const market = supplemental ? detail.supplemental_market_code : detail.market_code
  const matched = supplemental ? detail.supplemental_is_current_resolved_formula : detail.is_current_resolved_formula
  return market && market !== 'KR' && !matched ? '한국 판매 제품에 적용되는지 미확인 · 참고 표기' : null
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
