import { Check, Copy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'

/** A titled block of a page. */
export function Panel({
  title,
  children,
  className,
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('min-w-0 space-y-4 border-t border-gold/40 pt-4 wrap-anywhere', className)}>
      <h3 className="font-heading text-2xl leading-tight">{title}</h3>
      {children}
    </section>
  )
}

export function CopyText({ value, label }: { value: string; label?: string }) {
  const t = useT()
  const [state, set] = useState<'copied' | 'failed'>()
  return (
    <>
      <Button
        variant="outline"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set('copied')
          } catch {
            set('failed')
          }
        }}
      >
        {state === 'copied' ? <Check /> : <Copy />}
        {state === 'copied' ? t('Copié') : (label ?? t('Copier'))}
      </Button>
      {state === 'failed' && (
        <code className="block max-w-full select-all whitespace-pre-wrap wrap-anywhere">{value}</code>
      )}
    </>
  )
}

export function Tabs<T extends string>({
  choices,
  value,
  set,
  compact = false,
}: {
  choices: [T, string][]
  value: T
  set: (key: T) => void
  compact?: boolean
}) {
  return (
    <div
      role="group"
      className={cn(
        'flex flex-wrap gap-1 border-y border-gold/35 py-1.5 print:hidden',
        compact && 'grid grid-cols-3 gap-0 border-t-0 py-0 sm:grid-cols-6',
        compact && choices.length === 5 && 'sm:grid-cols-5',
      )}
    >
      {choices.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => set(key)}
          className={cn(
            'min-h-10 cursor-pointer px-3 text-sm font-medium hover:text-gold aria-pressed:bg-gold/10 aria-pressed:text-gold',
            compact && 'min-h-11 px-1',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
