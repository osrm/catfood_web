import type { ProductVariant } from './api'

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
