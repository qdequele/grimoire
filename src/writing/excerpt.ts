import { createContext } from 'react'

export const SavedDraft = createContext<{ id: string; version: number } | null>(null)

export function excerptFrom(text: string, start: number, end: number) {
  if (end <= start) return { start: 0, end: text.length, text }
  return { start, end, text: text.slice(start, end) }
}
