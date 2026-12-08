import type { CatalogProduct, ProductVariant } from './api'

type PackageSize = Pick<ProductVariant, 'package_size_text' | 'package_weight_g'>

export function variantSizeLabel(variant: PackageSize | null) {
  if (!variant) return null
  if (variant.package_size_text?.trim()) return variant.package_size_text.trim()
  return variant.package_weight_g != null ? `${Number(variant.package_weight_g).toLocaleString('ko-KR')}g` : null
}
// The compact identity must distinguish equal-size individual and multi-unit
// packages. Add the confirmed count only to a plain per-unit size.
export function variantSaleLabel(variant: (PackageSize & Pick<ProductVariant, 'units_per_sale'>) | null) {
  const size = variantSizeLabel(variant)
  const units = variant?.units_per_sale
  if (size && packageCountConflicts(size, units)) return `${size} · ${PACKAGE_COUNT_UNVERIFIED}`
  return size && units != null && Number.isInteger(units) && units > 1
    && /^\d+(?:[.,]\d+)?\s*(?:kg|g|ml|l|킬로그램|그램|밀리리터|리터)$/i.test(size)
    ? `${size} × ${units}`
    : size
}

export function evidencePackageScope(variantId: string | null | undefined, variants: ProductVariant[], failed: boolean, loading: boolean) {
  const variant = variantId ? variants.find(item => item.variant_id === variantId) ?? null : null
  const size = variantSaleLabel(variant)
  return size ? `${size} 제품에서 확인` : loading ? '포장 용량 확인 중' : failed ? '포장 용량 조회 실패' : '확인한 포장 용량 정보 없음'
}

// Detail and comparison retain their own wording for market and unscoped data.
export function variantOrFormulaEvidenceScope(
  evidence: { observation_scope: string | null; variant_id?: string | null; is_current_resolved_formula: boolean },
  variants: ProductVariant[],
  failed: boolean,
  loading: boolean,
) {
  if (evidence.observation_scope === 'variant') return evidencePackageScope(evidence.variant_id, variants, failed, loading)
  if (evidence.observation_scope === 'formula') {
    return evidence.is_current_resolved_formula ? '같은 배합으로 확인된 제품 자료' : '한국 판매 제품과 배합이 같은지 확인되지 않은 자료'
  }
  return null
}

export const PACKAGE_COUNT_UNVERIFIED = '묶음 수량 확인 필요'

function writtenPackageCount(size: string) {
  const written = /[×x]\s*([1-9]\d*)(?:\s*개(?:입)?)?(?=\s*(?:$|[·(]))/iu.exec(size)
  return written ? Number(written[1]) : null
}

export function packageCountConflicts(size: string | null | undefined, units: number | string | null | undefined) {
  if (!size || units == null) return false
  const written = writtenPackageCount(size)
  const count = Number(units)
  return written != null && Number.isSafeInteger(count) && count > 0 && written !== count
}

// The stored size label can already contain the same verified sale count.
export function packageLabelWithCount(size: string | null | undefined, units: number | string | null | undefined, total?: string | null) {
  const label = size?.trim()
  if (!label) return null
  const count = Number(units)
  if (packageCountConflicts(label, units)) return `${label} · ${PACKAGE_COUNT_UNVERIFIED}`
  if (!Number.isSafeInteger(count) || count <= 1) return label
  const counted = writtenPackageCount(label) != null ? label : `${label} × ${count}`
  return total && !/총\s*\d|\btotal\b/iu.test(label) ? `${counted} · 총 ${total}` : counted
}

export function hasRepresentativePackageOnly(product: CatalogProduct): boolean {
  return product.variant_count > 1 && !product.available_package_labels?.length && Boolean(product.representative_package_size_text)
}

export function formatPackageWeight(value: number | null | undefined) {
  if (value == null) return null
  return value >= 1000 ? `${Number((value / 1000).toFixed(3)).toLocaleString('ko-KR')} kg` : `${Number(value).toLocaleString('ko-KR')} g`
}
export function representativePackageLabel(product: CatalogProduct) {
  const packageLabels = product.available_package_labels ?? []
  if (packageLabels.length) return packageLabels.join(' · ')
  const size = packageLabelWithCount(product.representative_package_size_text, product.representative_units_per_sale,
    formatPackageWeight(product.representative_sale_total_weight_g)) ?? '판매 규격 미확인'
  return hasRepresentativePackageOnly(product) ? `${size} (대표 규격)` : size
}
