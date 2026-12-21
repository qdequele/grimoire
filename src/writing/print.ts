import paperStyles from './paper.css?inline'
import type { Graph } from './graph'

export type Paper = Graph['props'][number]['style']

/** Print a separate plain document. No hidden controls, other cards, URLs or
 * private interpretation are copied into the print tree. */
export function printText(title: string, text: string, template?: Paper | null) {
  const windowRef = window.open('', '_blank')
  if (!windowRef) return false
  windowRef.opener = null
  const doc = windowRef.document
  doc.title = title
  const h = doc.createElement('h1')
  h.textContent = title
  const body = doc.createElement('article')
  body.style.cssText = 'white-space:pre-wrap;overflow-wrap:anywhere;font:18px/1.6 Georgia,serif'
  body.textContent = text
  if (template) {
    const sheet = doc.createElement('style')
    sheet.textContent = paperStyles
    doc.head.append(sheet)
    const page = doc.createElement('main')
    page.className = 'evidence-paper'
    page.dataset.template = template
    const copy = doc.createElement('p')
    copy.textContent = text
    page.append(h, copy)
    doc.body.append(page)
  } else doc.body.append(h, body)
  windowRef.print()
  return true
}
