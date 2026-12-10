type Props = {
  src: string | null | undefined
  className?: string
  placeholderClassName: string
}

export default function ProductEvidenceImage({ src, className, placeholderClassName }: Props) {
  if (!src) return <div className={placeholderClassName}>이미지 없음</div>
  return <img src={src} alt="" className={className} />
}
