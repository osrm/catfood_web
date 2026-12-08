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

export function optionListLabel(values: readonly string[], labels: Record<string, string>): string {
  return values.map(value => optionLabel(value, labels)).join(' · ')
}

export function compactList(values: string[], labels: Record<string, string>, max = 3): string {
  if (!values.length) return ''
  const shown = optionListLabel(values.slice(0, max), labels)
  return values.length > max ? `${shown} +${values.length - max}` : shown
}

export const RECIPE_DETAIL_LABELS: Record<string, string> = {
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

// Comparison and evidence summaries also render families and these additional terms.
export const RECIPE_LABELS: Record<string, string> = {
  ...RECIPE_DETAIL_LABELS,
  ...RECIPE_FAMILY_LABELS,
  poultry_unspecified: '가금류(종류 미상)',
  boar: '멧돼지',
  menhaden: '멘헤이든',
}

// Country labels shared by SWITCH and product evidence; each surface owns its display format.
export const COUNTRY_LABELS: Readonly<Record<string, string>> = {
  KR: '한국',
  US: '미국',
  CA: '캐나다',
  GB: '영국',
  AU: '호주',
  NZ: '뉴질랜드',
  NL: '네덜란드',
  TH: '태국',
  DE: '독일',
  FR: '프랑스',
  IT: '이탈리아',
  CZ: '체코',
  AT: '오스트리아',
  JP: '일본',
}
