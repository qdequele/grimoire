import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { printText } from '@/writing/print'
import type { CharacterRow } from '@/characters/api'
import { Avatar } from '@/characters/Avatar'
import { PREGENS, pregenData } from '@/characters/pregens/pregens'
import { portraitUrl } from '@/characters/pregens/portrait'
import { NativeSelect } from '@/components/ui/native-select'
import { skillName, useT } from '@/i18n/t'
import { FitAdvice } from './FirstGamePage'
import { skillsFor, suggestParty, type Draft } from './model'
import { PlayerCount } from './SetupQuestions'
import type { KeeperStory } from './story'
import type { Edit } from './useDraftEditor'

export function Party({ draft, story, characters, edit }: {
  draft: Draft; story: KeeperStory; characters: CharacterRow[]; edit: Edit
}) {
  const t = useT()
  const [blocked, block] = useState(false)
  const requested = skillsFor(story)
  const { party, settings } = draft
  const info = PREGENS.map((p) => ({ p, key: `p:${p.id}`, data: pregenData(p, t.lang) }))
  const changeParty = (seats: string[]) => edit({
    party: seats, settings: { ...settings, players: seats.length },
    checked: draft.checked.filter((key) => key !== 'party'),
  })
  return (
    <section className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-3xl">{t('Ton équipe')}</h2>
        <PlayerCount value={party.length} onChange={(size) => changeParty(suggestParty(story, size, party))} />
      </div>
      <FitAdvice story={story} settings={settings} />
      <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
        {t('Les prétirés sont choisis selon les compétences de l’enquête. Tu peux les remplacer par tes propres personnages. Les nouvelles fiches seront créées au lancement.')}
      </p>
      {party.map((seat, i) => {
        const ready = info.find((item) => item.key === seat)
        const owned = characters.find((c) => c.id === seat)
        const sheet = ready?.data ?? owned?.data
        const occupied = (key: string) => key !== seat && party.includes(key)
        const copy = ready && characters.find((c) => c.name === ready.p.name)
        const best = Object.entries(sheet?.skills ?? {})
          .filter(([, value]) => Number.isFinite(value))
          .sort(([a, x], [b, y]) => Number(requested.has(b.split(':')[0])) - Number(requested.has(a.split(':')[0])) || y - x)
          .slice(0, 3)
        return (
          <section key={i} className="flex min-w-0 items-start gap-3 border-t border-gold/40 pt-5 sm:gap-5">
            <Avatar className="size-14 sm:size-20" name={sheet?.name ?? '?'} photo={owned?.photo}
              url={ready ? portraitUrl(ready.p.id) : null} />
            <div className="flex min-w-0 flex-1 flex-col gap-2 wrap-anywhere">
              <p className="eyebrow">{t('Place {n}', { n: i + 1 })} · {ready ? t('Prétiré') : t('Mes personnages')}</p>
              <NativeSelect className="w-full [&>select]:h-10 [&>select]:text-base"
                aria-label={t('Investigateur {n}', { n: i + 1 })} value={seat}
                onChange={(event) => changeParty(party.map((id, j) => i === j ? event.target.value : id))}>
                {!sheet && <option value={seat} disabled>{t('Personnage introuvable')}</option>}
                {characters.length > 0 && (
                  <optgroup label={t('Mes personnages')}>
                    {characters.map((row) => <option key={row.id} value={row.id} disabled={occupied(row.id)}>
                      {row.name}{row.player ? ` · ${row.player.name}` : ''}
                    </option>)}
                  </optgroup>
                )}
                <optgroup label={t('Prétirés')}>
                  {info.map(({ p, key, data }) => <option key={key} value={key} disabled={occupied(key)}>
                    {p.name} · {t(data.occupation ?? '')}
                  </option>)}
                </optgroup>
              </NativeSelect>
              {ready && <p className="font-serif text-lg leading-snug">{ready.p.text[t.lang].hook}</p>}
              {owned?.data.occupation && <p>{t(owned.data.occupation)}</p>}
              {best.length > 0 && (
                <p className="text-sm text-gold">{best.map(([id, value]) => {
                  const [skill, specialty] = id.split(':')
                  return `${skillName(t, skill, specialty)} ${value}%`
                }).join(' · ')}</p>
              )}
              {copy && <p className="text-sm text-muted-foreground">{t('Tu possèdes déjà une fiche à ce nom. Sélectionne-la dans « Mes personnages » pour garder sa progression.')}</p>}
              {!sheet && <p role="alert">{t('Remplace cet investigateur pour pouvoir jouer.')}</p>}
            </div>
          </section>
        )
      })}
      {!!story.investigation?.roles.length && <h3 className="font-heading text-2xl">{t('Motivations personnelles')}</h3>}
      {story.investigation?.roles.map((role) => {
        const seat = draft.roles?.[role.id] ?? ''
        const bound = party.includes(seat)
        const text = [role.connection, role.secret, role.goal].filter(Boolean).join('\n\n')
        return <section key={role.id} className="space-y-3 border-l border-gold/40 pl-4">
          <label className="block font-medium">{role.title}
            <NativeSelect className="w-full" value={bound ? seat : ''}
              onChange={(e) => edit({ roles: { ...draft.roles, [role.id]: e.target.value } })}>
              <option value="">{t("Rôle non attribué")}</option>
              {party.map((key) => <option key={key} value={key}>
                {info.find((p) => p.key === key)?.data.name ?? characters.find((c) => c.id === key)?.name ?? t('Personnage introuvable')}
              </option>)}
            </NativeSelect>
          </label>
          {!bound && role.required && <p role="alert" className="text-sm text-gold">{t("Rôle essentiel. Choisis un investigateur ou prévois un témoin.")}</p>}
          <details>
            <summary className="cursor-pointer">{t('Secret personnel')}</summary>
            <p className="my-3 font-serif text-lg whitespace-pre-wrap">{text}</p>
            <Button variant="outline" onClick={() => block(!printText(role.title, text))}>{t("Imprimer ce rôle seul")}</Button>
          </details>
        </section>
      })}
      {blocked && <p role="alert">{t('Autorise la fenêtre d’impression pour ce site.')}</p>}
    </section>
  )
}
