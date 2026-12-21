import { alternatives, links, type Repair } from './links'
import { Assist } from './Assist'
import { useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import type { Book } from './graph'
import type { Change } from './useManuscript'

export type Fields = { book: Book; change: Change; files: string[] }

export function Text({
  label,
  value,
  set,
  long = false,
  hint,
  anchor,
}: {
  label: string
  value?: string
  set: (value: string) => void
  long?: boolean
  hint?: string
  anchor?: string
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const props = {
    value: value ?? '',
    onChange: (e: { target: { value: string } }) => set(e.target.value),
    placeholder: hint,
  }
  return (
    <div>
      <label id={anchor} className="block min-w-0 scroll-mt-44 space-y-1.5 text-sm">
        <span>{label}</span>
        {long ? (
          <Textarea ref={area} className="min-h-24 font-serif text-lg leading-relaxed md:text-lg" {...props} />
        ) : (
          <Input {...props} />
        )}
      </label>
      {long && <Assist value={value ?? ''} set={set} selection={() => area.current} />}
    </div>
  )
}

export function Choice({
  label,
  value,
  options,
  set,
  optional,
}: {
  label: string
  value?: string
  options: Array<[string, string]>
  set: (id: string) => void
  optional?: boolean
}) {
  return (
    <label className="block min-w-0 space-y-1.5 text-sm">
      <span>{label}</span>
      <NativeSelect className="w-full [&>select]:h-10" value={value ?? ''} onChange={(e) => set(e.target.value)}>
        {(optional || !value) && <option value="">—</option>}
        {value && !options.some(([k]) => k === value) && <option value={value}>{value} ?</option>}
        {options.map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </NativeSelect>
    </label>
  )
}

export function Toggle({
  label,
  checked,
  set,
}: {
  label: string
  checked?: boolean
  set: (value: boolean) => void
}) {
  return (
    <label className="flex min-h-10 items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="size-4 accent-gold"
        checked={!!checked}
        onChange={(e) => set(e.target.checked)}
      />
      {label}
    </label>
  )
}

export function Block({
  id,
  title,
  children,
  remove,
  shift,
  repair,
}: {
  id: string
  title: string
  children: ReactNode
  remove?: (replacement?: string) => void
  repair?: Repair
  shift?: (step: -1 | 1) => void
}) {
  const t = useT()
  const [confirm, ask] = useState(false)
  const [replacement, select] = useState('')
  const count = confirm && repair ? links(repair.book, repair) : 0
  const options = count && repair ? alternatives(repair) : []
  return (
    <section
      tabIndex={-1}
      id={id}
      className="min-w-0 scroll-mt-44 space-y-4 border border-gold/35 bg-card p-4 wrap-anywhere sm:p-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/25 pb-3">
        <h3 className="font-heading text-xl">{title}</h3>
        <div className="flex gap-1">
          {shift && (
            <>
              <Button size="icon" variant="ghost" aria-label={t('Monter')} onClick={() => shift(-1)}>
                <ArrowUp />
              </Button>
              <Button size="icon" variant="ghost" aria-label={t('Descendre')} onClick={() => shift(1)}>
                <ArrowDown />
              </Button>
            </>
          )}
          {remove && (
            <Button
              size="icon"
              variant="ghost"
              aria-label={t('Supprimer')}
              onClick={() => {
                ask(!confirm)
                select('')
              }}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </header>
      {confirm && remove && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">
            {t('Supprimer cet élément ? Les références à réparer apparaîtront dans les vérifications.')}
          </p>
          {count > 0 && (
            <div className="w-full space-y-3">
              <p role="status">{t('{n} références seront touchées.', { n: count })}</p>
              {!!options.length && (
                <Choice
                  label={t('Rediriger les références vers')}
                  value={replacement}
                  options={options}
                  set={select}
                  optional
                />
              )}
            </div>
          )}
          <Button
            variant="destructive"
            onClick={() => {
              ask(false)
              remove(replacement)
            }}
          >
            {replacement ? t('Rediriger et supprimer') : t('Supprimer')}
          </Button>
          <Button variant="ghost" onClick={() => ask(false)}>
            {t('Annuler')}
          </Button>
        </div>
      )}
      {children}
    </section>
  )
}
