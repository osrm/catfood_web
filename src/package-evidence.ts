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
