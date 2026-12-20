import { Minus, Plus } from 'lucide-react'
import { useId } from 'react'
import { PREGENS } from '@/characters/pregens/pregens'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/t'
import type { Settings } from './model'

export function PlayerCount({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const t = useT()
  return (
    <div className="flex items-center border border-gold/40">
      <Button variant="ghost" size="icon" aria-label={t('Un joueur de moins')} disabled={value <= 1}
        onClick={() => onChange(value - 1)}><Minus /></Button>
      <output className="min-w-9 text-center font-heading text-xl" aria-label={t('Nombre de joueurs')}>{value}</output>
      <Button variant="ghost" size="icon" aria-label={t('Un joueur de plus')} disabled={value >= PREGENS.length}
        onClick={() => onChange(value + 1)}><Plus /></Button>
    </div>
  )
}

/** Native grouped radios keep the whole choice one tab stop. */
export function Choices<T extends string | number>({ title, options, value, onChange }: {
  title: string
  options: [T, string][]
  value: T
  onChange: (value: T) => void
}) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold">{title}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([key, label]) => (
          <label key={key} className="cursor-pointer">
            <input type="radio" name={name} checked={value === key} className="peer sr-only" onChange={() => onChange(key)} />
            <span className="inline-flex min-h-10 items-center border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:border-gold/60 peer-checked:border-gold peer-checked:bg-gold/10 peer-checked:text-gold peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background">
              {label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function SetupQuestions({ settings, change }: { settings: Settings; change: (patch: Partial<Settings>) => void }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{t('Combien de joueurs ?')}</p>
          <p className="text-sm text-muted-foreground">{t('Sans te compter, gardien.')}</p>
        </div>
        <PlayerCount value={settings.players} onChange={(players) => change({ players })} />
      </div>
      <Choices<Settings['hours']> title={t('De combien de temps disposes-tu ?')}
        options={[[2, t('2 h')], [3, t('3 h')], [4, t('4 h')], [0, t('Plusieurs soirées')]]}
        value={settings.hours} onChange={(hours) => change({ hours })} />
      <Choices<Settings['experience']> title={t('As-tu déjà mené une partie ?')}
        options={[['first', t('Jamais')], ['some', t('Quelques fois')], ['experienced', t('Souvent')]]}
        value={settings.experience} onChange={(experience) => change({ experience })} />
      <Choices<Settings['venue']> title={t('Où allez-vous jouer ?')}
        options={[['table', t('Autour de la table')], ['online', t('En ligne')], ['hybrid', t('Les deux')]]}
        value={settings.venue} onChange={(venue) => change({ venue })} />
      <Choices<Settings['tone']> title={t('Quelle ambiance te tente ?')}
        options={[['classic', t('Enquête classique')], ['gothic', t('Gothique')], ['folk', t('Folklorique')], ['cosmic', t('Horreur cosmique')]]}
        value={settings.tone} onChange={(tone) => change({ tone })} />
    </div>
  )
}
