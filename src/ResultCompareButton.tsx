import { COMPARE_SELECTION_LIMIT } from './comparison-selection'
import type { CatalogProduct } from './api'

type Props = {
  surface: 'lookup' | 'explore' | 'switch'
  product: Pick<CatalogProduct, 'product_id' | 'canonical_name'>
  selected: boolean
  disabled: boolean
  onToggle: (productId: string) => void
}

// Keep the result cards' existing hooks while sharing one accessible basket control.
export default function ResultCompareButton({ surface, product, selected, disabled, onToggle }: Props) {
  const isSwitch = surface === 'switch'
  const buttonClass = isSwitch ? 'switch-candidate-compare' : 'research-result-compare'
  return <button
    className={selected ? `${buttonClass} is-added` : buttonClass}
    type="button"
    data-compare-product-id={isSwitch ? undefined : product.product_id}
    data-switch-compare-product-id={isSwitch ? product.product_id : undefined}
    aria-pressed={selected}
    aria-label={`${product.canonical_name} ${selected ? '비교에서 제거' : '비교에 추가'}`}
    disabled={disabled}
    onClick={() => onToggle(product.product_id)}
  >
    <span>{selected ? '비교에서' : '비교에'}</span><strong>{selected ? '제거' : disabled ? `${COMPARE_SELECTION_LIMIT}/${COMPARE_SELECTION_LIMIT}` : '추가'}</strong>
    {surface === 'lookup' ? <span className="research-result-compare-mobile" aria-hidden="true">{selected ? '✓ 담김' : disabled ? `${COMPARE_SELECTION_LIMIT}/${COMPARE_SELECTION_LIMIT}` : '＋ 비교'}</span> : null}
  </button>
}
