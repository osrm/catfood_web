import { useLayoutEffect, useRef, type MouseEvent } from 'react'

/** Keyboard activation moves focus into the inserted rows, in their rendered order. */
export function useListExpansionFocus(
  visibleCount: number,
  rows: () => ArrayLike<HTMLElement> | undefined,
  focus: (row: HTMLElement) => void,
) {
  const pending = useRef<{ trigger: HTMLButtonElement; added: Set<string> } | null>(null)

  useLayoutEffect(() => {
    const request = pending.current
    if (!request) return
    pending.current = null
    if (document.activeElement !== request.trigger && document.activeElement !== document.body) return
    const rendered = rows()
    const first = rendered && Array.from(rendered).find(row => request.added.has(row.dataset.productId ?? ''))
    if (first) focus(first)
  }, [visibleCount])

  return (event: MouseEvent<HTMLButtonElement>, addedIds: () => string[]) => {
    if (event.detail === 0) pending.current = { trigger: event.currentTarget, added: new Set(addedIds()) }
  }
}
