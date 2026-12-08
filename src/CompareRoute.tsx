import { lazy, type ComponentProps } from 'react'
import WorkspaceRoute, { WorkspaceRoutePanel } from './WorkspaceRoute'
import type CompareView from './CompareView'

// Most visits begin in search or the current-food picker. Keep their initial
// module graph free of the comparison workspace.
const LazyCompareView = lazy(() => import('./CompareView'))

export default function CompareRoute(props: ComponentProps<typeof CompareView>) {
  return <WorkspaceRoute renderPanel={failed =>
    <WorkspaceRoutePanel label="제품 비교" screen="비교" failed={failed} exitText="← 돌아가기" onExit={props.onClose} />
  }>
    <LazyCompareView {...props} />
  </WorkspaceRoute>
}
