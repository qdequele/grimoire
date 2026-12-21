import type { Paper } from './print'
import './paper.css'

export function Handout({ title, body, template }: { title: string; body: string; template?: Paper | null }) {
  if (!template)
    return (
      <>
        <h4 className="font-heading text-xl">{title}</h4>
        <p className="font-serif text-lg leading-relaxed whitespace-pre-wrap">{body}</p>
      </>
    )
  return (
    <div className="evidence-paper" data-template={template}>
      <h4>{title}</h4>
      <p>{body}</p>
    </div>
  )
}
