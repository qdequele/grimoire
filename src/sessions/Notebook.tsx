import { useEffect, useEffectEvent, useState } from 'react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { rollFormula } from '@/engine/dice'
import { useT } from '@/i18n/t'
import type { Room } from './api'
import { Section, CopyText } from './Common'

export interface LocalNotes {
  seat: string
  body: string
}

export function ClosingNotes({ notes, clear }: { notes: LocalNotes; clear: () => void }) {
  const t = useT()
  return (
    <details className="space-y-3 rounded-lg border border-gold/40 p-4">
      <summary className="cursor-pointer font-heading text-lg text-gold">
        {t('Récupérer mes notes privées')}
      </summary>
      <p>{t('Ce texte vient de cet onglet. Copie-le avant de fermer ou de recharger la page.')}</p>
      <p className="select-all font-serif text-lg whitespace-pre-wrap">{notes.body}</p>
      <div className="flex flex-wrap gap-2">
        <CopyText value={notes.body} label={t('Copier mes notes')} />
        <Button variant="outline" onClick={clear}>
          {t('Effacer de cet onglet')}
        </Button>
      </div>
    </details>
  )
}

export function Notebook({ room, retain }: { room: Room; retain: (copy?: LocalNotes) => void }) {
  const t = useT()
  const { session: s } = room
  const journal = s.journal!
  const [draft, set] = useState<typeof journal>()
  const [die, choose] = useState('1D100')
  const [result, roll] = useState<number>()
  const conflict = draft && draft.version !== journal.version
  const body = (draft ?? journal).body
  // Only the already open tab keeps these words on close. A revoked
  // device never gets a matching end receipt and cannot open this view.
  const leave = useEffectEvent(() => retain(body ? { body, seat: s.me!.id } : undefined))
  useEffect(() => () => leave(), [])
  return (
    <>
      <Section title={t('Mon carnet privé')}>
        <p className="text-sm">
          {t('Ce carnet est lié à ta place pour cette séance. Copie tes notes avant la fin.')}
        </p>
        <Textarea
          className="min-h-36"
          maxLength={16000}
          aria-label={t('Mon carnet privé')}
          value={body}
          onChange={(e) => set({ ...(draft ?? journal), body: e.target.value })}
        />
        {conflict && (
          <div role="alert" className="space-y-2">
            <p className="whitespace-pre-wrap">{journal.body}</p>
            <Button onClick={() => set(undefined)}>{t('Charger la version distante')}</Button>
            <Button variant="outline" onClick={() => set({ ...draft, version: journal.version })}>
              {t('Revoir mes modifications')}
            </Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!draft || conflict || room.busy}
            onClick={async () => {
              if (draft && (await room.act('journal', draft))) {
                // Preserve any further typing while the write was in flight.
                set((current) =>
                  current === draft
                    ? undefined
                    : current?.version === draft.version
                      ? { ...current, version: draft.version + 1 }
                      : current,
                )
              }
            }}
          >
            {t('Enregistrer')}
          </Button>
          {body && <CopyText label={t('Copier mes notes')} value={body} />}
        </div>
      </Section>
      <Section title={t('Dés sur cet appareil')}>
        <div className="flex items-center gap-3">
          <NativeSelect
            aria-label={t('Dé')}
            value={die}
            onChange={(e) => {
              choose(e.target.value)
              roll(undefined)
            }}
          >
            {[100, 4, 6, 8, 10, 12, 20].map((n) => (
              <option key={n} value={'1D' + n}>
                d{n}
              </option>
            ))}
          </NativeSelect>
          <Button variant="outline" onClick={() => roll(rollFormula(die)?.total)}>
            {t('Lancer les dés')}
          </Button>
          <output className="font-heading text-3xl text-gold">{result}</output>
        </div>
      </Section>
      {!!s.items?.length && (
        <Section title={t('Mes objets')}>
          {s.items.map((item) => (
            <div key={item.id}>
              <h4 className="font-heading text-xl">
                {item.name}
                {item.uses != null ? ' · ' + item.uses : ''}
              </h4>
              <p className="font-serif text-lg whitespace-pre-wrap">{item.description}</p>
            </div>
          ))}
        </Section>
      )}
    </>
  )
}
