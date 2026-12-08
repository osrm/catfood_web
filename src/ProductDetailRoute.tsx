import { lazy, type ComponentProps } from 'react'
import WorkspaceRoute, { WorkspaceRoutePanel } from './WorkspaceRoute'
import type ProductDetail from './ProductDetail'

// Do not download product-detail code until an actual detail route opens.
const LazyProductDetail = lazy(() => import('./ProductDetail'))

export default function ProductDetailRoute(props: ComponentProps<typeof ProductDetail>) {
  return <WorkspaceRoute renderPanel={failed =>
    <WorkspaceRoutePanel label="제품 상세" screen="제품 상세" failed={failed} exitText="← 이전 화면으로 돌아가기" onExit={props.onClose} />
  }>
    <LazyProductDetail {...props} />
  </WorkspaceRoute>
}
