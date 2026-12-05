import { useEffect, useId, useRef, useState } from 'react'

export default function PublicLinkCopy({ getUrl, title, linkLabel, copiedMessage, hint }: {
  getUrl: () => string
  title: string
  linkLabel: string
  copiedMessage: string
  hint?: string
}) {
  const [feedback, setFeedback] = useState<{ kind: 'copied' | 'manual'; url: string } | null>(null)
  const [copying, setCopying] = useState(false)
  const button = useRef<HTMLButtonElement | null>(null)
  const hintId = useId()
  const input = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    // An asynchronous denial must not move focus away from another control.
    if (feedback?.kind === 'manual' && document.activeElement === button.current) {
      input.current?.focus()
      input.current?.select()
    }
  }, [feedback])
  async function copyLink() {
    if (copying) return
    const url = getUrl()
    setCopying(true)
    setFeedback(null)
    try {
      await window.navigator.clipboard.writeText(url)
      setFeedback({ kind: 'copied', url })
    } catch {
      setFeedback({ kind: 'manual', url })
    } finally {
      setCopying(false)
    }
  }
  return <div className="public-link-copy">
    {hint ? <p id={hintId} className="public-link-hint">{hint}</p> : null}
    <button ref={button} className="secondary-action" type="button" aria-disabled={copying || undefined} aria-describedby={hint ? hintId : undefined} onClick={copyLink}>{title}</button>
    <span className={feedback?.kind === 'copied' ? 'public-link-status' : 'visually-hidden'} role="status">{feedback?.kind === 'copied' ? copiedMessage : feedback?.kind === 'manual' ? '자동으로 복사할 수 없습니다. 아래 링크를 직접 복사해 주세요.' : ''}</span>
    {feedback?.kind === 'manual' ? <label className="public-link-manual">
      {linkLabel} · 직접 복사해 주세요.
      <input type="url" value={feedback.url} readOnly ref={input} />
    </label> : null}
  </div>
}
