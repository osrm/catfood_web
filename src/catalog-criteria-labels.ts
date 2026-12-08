export const FEED_TYPES = [
  ['건식', '건식'],
  ['습식', '습식'],
  ['동결건조', '동결건조'],
] as const

export const LIFE_STAGES = [
  ['kitten', '키튼'],
  ['adult', '성묘'],
  ['senior', '시니어'],
  ['all_life_stages', '전연령'],
  ['gestation_lactation_and_kitten', '임신·수유·키튼'],
] as const

export const TARGETS = [
  ['indoor', '실내묘'],
  ['sterilized', '중성화묘'],
] as const

export const FEATURES = [
  ['weight_management', '체중 관리'],
  ['stool', '변 상태'],
  ['hairball', '헤어볼'],
  ['digestive', '소화'],
  ['urinary', '요로'],
  ['skin_coat', '피부·피모'],
  ['dental', '덴탈'],
] as const

export const RECIPE_FAMILIES = [
  ['poultry', '가금류'],
  ['meat', '육류'],
  ['fish', '생선'],
] as const

export const FEED_TYPE_LABELS = Object.fromEntries(FEED_TYPES)
export const LIFE_STAGE_LABELS = Object.fromEntries(LIFE_STAGES)
export const TARGET_LABELS = Object.fromEntries(TARGETS)
export const FEATURE_LABELS = Object.fromEntries(FEATURES)
export const RECIPE_FAMILY_LABELS = Object.fromEntries(RECIPE_FAMILIES)


export function optionLabel(value: string, labels: Record<string, string>): string {
  return labels[value] ?? value.replaceAll('_', ' ')
}

export function compactList(values: string[], labels: Record<string, string>, max = 3): string {
  if (!values.length) return ''
  const shown = values.slice(0, max).map(value => optionLabel(value, labels))
  return values.length > max ? `${shown.join(' · ')} +${values.length - max}` : shown.join(' · ')
}
