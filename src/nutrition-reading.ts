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
