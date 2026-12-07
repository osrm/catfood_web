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
  return size && units != null && Number.isInteger(units) && units > 1
    && /^\d+(?:[.,]\d+)?\s*(?:kg|g|ml|l|킬로그램|그램|밀리리터|리터)$/i.test(size)
    ? `${size} × ${units}`
    : size
}

// The stored size label can already contain the same verified sale count.
export function packageLabelWithCount(size: string | null | undefined, units: number | string | null | undefined, total?: string | null) {
  const label = size?.trim()
  if (!label) return null
  const count = Number(units)
  const writtenCount = /[×x]\s*([1-9]\d*)(?:\s*개(?:입)?)?(?=\s*(?:$|[·(]))/iu.exec(label)
  if (writtenCount && units != null && Number.isSafeInteger(count) && count > 0 && Number(writtenCount[1]) !== count) {
    return `${label} · 묶음 수량 확인 필요`
  }
  if (!Number.isSafeInteger(count) || count <= 1) return label
  const counted = writtenCount ? label : `${label} × ${count}`
  return total && !/총\s*\d|\btotal\b/iu.test(label) ? `${counted} · 총 ${total}` : counted
}
