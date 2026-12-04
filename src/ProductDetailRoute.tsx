import { useRouteFailureFocus } from './route-failure-focus'
import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from 'react'
import type ProductDetail from './ProductDetail'

// Do not download product-detail code until an actual detail route opens.
const LazyProductDetail = lazy(() => import('./ProductDetail'))

function ProductDetailRoutePanel({ failed, onClose }: { failed?: boolean; onClose: () => void }) {
  const reload = useRouteFailureFocus(failed)
  return <section className="compare-route-panel" aria-label="제품 상세">
    <div className={'compare-state' + (failed ? ' is-error' : '')} role={failed ? 'alert' : 'status'}>
      <p>{failed ? '제품 상세 화면을 불러오지 못했습니다.' : '제품 상세 화면을 여는 중입니다.'}</p>
      {failed ? <a ref={reload} href={window.location.href}>이 화면 다시 불러오기</a> : null}
      <button type="button" className="secondary-action" onClick={onClose}>← 이전 화면으로 돌아가기</button>
    </div>
  </section>
}

class ProductDetailRouteBoundary extends Component<{ children: ReactNode; onClose: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <ProductDetailRoutePanel failed onClose={this.props.onClose} />
      : this.props.children
  }
}

export default function ProductDetailRoute(props: ComponentProps<typeof ProductDetail>) {
  return <ProductDetailRouteBoundary onClose={props.onClose}>
    <Suspense fallback={<ProductDetailRoutePanel onClose={props.onClose} />}>
      <LazyProductDetail {...props} />
    </Suspense>
  </ProductDetailRouteBoundary>
}
