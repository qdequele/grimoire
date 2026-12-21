import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { characterKeys, useCharacters } from '@/characters/api'
import { currentSkills, lastingChanges, progressSummary, skillKeyLabel } from '@/characters/character'
import { LastingChanges } from '@/characters/LastingChanges'
import { progressKey } from '@/games/progress'
import { skillText, useT } from '@/i18n/t'
import { supabase } from '@/lib/supabase'
import { Points } from '@/sessions/Points'
import { Section } from '@/sessions/Common'
import { useChronicle } from './api'
import type { ChangeKind, Development, Review } from './model'

function HistorySheet({ data, title }: { data: Development['before']; title: string }) {
  const t = useT()
  const progress = progressSummary(data)
  return (
    <div className="space-y-2 border-l border-gold/30 pl-3 text-sm">
      <h5 className="eyebrow">{title}</h5>
      <p>
        {t('SAN')} · {progress.san ?? data.san ?? '—'}
      </p>
      {progress.improved.map(([key, n]) => (
        <p key={key}>
          {skillText(t, key)} · {n}
        </p>
      ))}
      <LastingChanges data={data} />
    </div>
  )
}

export function Progress({ review }: { review: Review }) {
  const t = useT()
  const qc = useQueryClient()
  const sheets = useCharacters()
  const { run, busy, error, refresh } = useChronicle()
  const history = useQuery({
    queryKey: ['development', review.id],
    gcTime: 0,
    queryFn: async () => {
      const { data } = await supabase.rpc('session_development', { p_session: review.id }).throwOnError()
      return data as unknown as Development[]
    },
  })
  const [picked, choose] = useState(review.checkpoint.seats[0]?.character)
  const live = useQuery({
    queryKey: ['review-points', review.game, picked],
    enabled: !!picked,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      (
        await supabase
          .from('game_points')
          .select('san, updated_at')
          .eq('game_id', review.game)
          .eq('character_id', picked)
          .maybeSingle()
          .throwOnError()
      ).data,
  })
  const [kind, select] = useState<ChangeKind>('san')
  const [text, type] = useState('')
  const [amount, edit] = useState<number>()
  const [confirm, ask] = useState<string>()
  const [why, reason] = useState('')
  const [base, set] = useState('')
  const [pointsBase, setPointsBase] = useState('')
  const version = live.data?.updated_at ?? 'sheet'
  const member = review.checkpoint.seats.find((s) => s.character === picked)
  const sheet = sheets.data?.find((s) => s.id === picked)
  const progress = sheet && progressSummary(sheet.data)
  const kinds: Record<ChangeKind, string> = {
    san: t('SAN'),
    skill: t('Compétence'),
    wound: t('Blessure persistante'),
    recovery: t('Rétablissement'),
    bond: t('Lien personnel'),
    possession: t('Possession'),
  }
  if (!member) return <p>{t('Aucune fiche attribuée à cette séance.')}</p>
  const numbered = kind === 'skill' || kind === 'san'
  const tableSan = live.data?.san ?? progress?.san ?? sheet?.data.san ?? member.stats.san
  const value = amount ?? (kind === 'san' ? tableSan : undefined)
  const wounds = lastingChanges(sheet?.data).filter((row) => row.kind === 'wound')
  const skills = currentSkills(sheet?.data.skills, Object.fromEntries(progress?.improved ?? []))
  const options = new Map(Object.entries(skills).map(([id, value]) => [skillKeyLabel(id), value]))
  const choices = [...new Set([...(progress?.checks ?? []), ...options.keys()])]
  const label =
    kind === 'san'
      ? kinds.san
      : kind === 'recovery'
        ? (wounds.find((row) => row.id === text)?.label ?? '')
        : text.trim()
  const before = kind === 'san' ? tableSan : options.get(label)
  const changed =
    sheet &&
    member.updated !== sheet.updated_at &&
    progressKey([member.sheet.progress, member.sheet.continuity]) !==
      progressKey([sheet.data.progress, sheet.data.continuity])
  const changes = history.data?.filter((d) => d.character === member.character) ?? []
  const canApply =
    sheet &&
    (kind !== 'san' || live.isSuccess) &&
    label &&
    (!numbered || (value !== undefined && Number.isInteger(value) && value >= 0 && value <= 99))
  function reset() {
    ask(undefined)
    type('')
    edit(undefined)
    reason('')
    set('')
  }
  async function send(id?: string) {
    if (!sheet || sheet.updated_at !== base || pointsBase !== version) return
    if (
      await run('develop', {
        session: review.id,
        character: sheet.id,
        kind: id ? 'correction' : kind,
        updated: base,
        pointsVersion: pointsBase,
        label: id ? why : label,
        value: numbered ? value : undefined,
        reverses: id,
        wound: kind === 'recovery' ? text : undefined,
      })
    ) {
      reset()
      await Promise.all([
        live.refetch(),
        history.refetch(),
        qc.invalidateQueries({ queryKey: characterKeys.all }),
      ])
    }
  }
  return (
    <Section title={t('Après la séance')}>
      <NativeSelect
        className="w-full"
        aria-label={t('Investigateurs')}
        value={picked}
        onChange={(e) => {
          choose(e.target.value)
          reset()
        }}
      >
        {review.checkpoint.seats.map((s) => (
          <option key={s.id} value={s.character}>
            {s.name}
          </option>
        ))}
      </NativeSelect>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="border border-gold/30 p-4">
          <p className="eyebrow">{t('À la clôture')}</p>
          <p className="font-heading text-2xl">{member.name}</p>
          <Points initial={member.initial} stats={member.stats} />
          {member.stats.pv < (member.sheet.hp ?? 0) && (
            <p className="mt-2 text-gold">{t('Vérifie si une blessure persiste.')}</p>
          )}
        </div>
        <div className="border border-gold/30 p-4">
          <p className="eyebrow">{t('Fiche actuelle')}</p>
          <p className="font-heading text-2xl">{sheet?.name ?? t('Personnage introuvable')}</p>
          {sheet && (
            <p>
              {t('SAN')} {progress?.san ?? sheet.data.san} · {t('PV')} {sheet.data.hp}
            </p>
          )}
          {sheet && live.isSuccess && (
            <p>
              {t('SAN en jeu')} · {tableSan}
            </p>
          )}
          <LastingChanges data={sheet?.data} />
        </div>
      </div>
      {changed && (
        <p className="text-sm text-gold">
          {t(
            'La progression a changé depuis la séance. Vérifie la fiche actuelle avant d’appliquer un changement.',
          )}
        </p>
      )}
      {(error || live.isError) && (
        <div role="alert">
          <p>
            {error === 'later_session'
              ? t('Une autre séance a commencé. Ajuste la SAN dans la séance la plus récente.')
              : error === 'points_changed' || live.isError
                ? t('Les points ont changé. Vérifie les valeurs avant de recommencer.')
                : t('Fiche modifiée ailleurs. Recharge-la pour comparer.')}
          </p>
          <Button
            onClick={() => {
              reset()
              refresh()
              void sheets.refetch()
              void live.refetch()
              void history.refetch()
            }}
          >
            {t('Actualiser')}
          </Button>
        </div>
      )}
      {sheet && (
        <div className="space-y-3">
          {!!progress?.checks.length && (
            <div className="flex flex-wrap gap-2">
              {progress.checks.map((key, i) => (
                <Button
                  key={i}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    reset()
                    select('skill')
                    type(key)
                  }}
                >
                  {skillText(t, key)}
                </Button>
              ))}
            </div>
          )}
          <NativeSelect
            aria-label={t('Type de progression')}
            value={kind}
            onChange={(e) => {
              reset()
              select(e.target.value as ChangeKind)
            }}
          >
            {Object.entries(kinds).map(([v, name]) => (
              <option key={v} value={v}>
                {name}
              </option>
            ))}
          </NativeSelect>
          {kind === 'skill' && (
            <label className="block text-sm">
              {t('Compétence')}
              <NativeSelect
                className="w-full"
                value={text}
                onChange={(e) => {
                  type(e.target.value)
                  ask(undefined)
                  edit(undefined)
                }}
              >
                <option value="">{t('Choisir une compétence de la fiche')}</option>
                {choices.map((key) => (
                  <option value={key} key={key}>
                    {skillText(t, key)} · {options.get(key) ?? '—'}
                  </option>
                ))}
              </NativeSelect>
            </label>
          )}
          {kind === 'recovery' && (
            <label className="block text-sm">
              {t('Blessure guérie')}
              <NativeSelect
                className="w-full"
                value={text}
                onChange={(e) => {
                  type(e.target.value)
                  ask(undefined)
                }}
              >
                <option value="">
                  {wounds.length ? t('Choisir une blessure') : t('Aucune blessure en cours')}
                </option>
                {wounds.map((row) => (
                  <option value={row.id} key={row.id}>
                    {row.label}
                  </option>
                ))}
              </NativeSelect>
            </label>
          )}
          {!numbered && kind !== 'recovery' && (
            <label className="block text-sm">
              {t('À inscrire dans l’historique')}
              <Input
                value={text}
                onChange={(e) => {
                  type(e.target.value)
                  ask(undefined)
                }}
                maxLength={240}
              />
            </label>
          )}
          {numbered && (
            <label className="block text-sm">
              {t('Nouvelle valeur')}
              <Input
                type="number"
                value={value ?? ''}
                min={0}
                max={99}
                onChange={(e) => {
                  edit(e.target.value === '' ? undefined : Number(e.target.value))
                  ask(undefined)
                }}
              />
            </label>
          )}
          {confirm === 'new' ? (
            <>
              <p className="font-serif text-xl">
                {kind === 'skill' ? skillText(t, label) : label} ·{' '}
                {numbered
                  ? (before ?? '—') + ' → ' + value
                  : kind === 'recovery'
                    ? t('Retirer des blessures en cours')
                    : t('Ajout au journal de la fiche')}
              </p>
              <Button
                disabled={!canApply || busy || base !== sheet.updated_at || pointsBase !== version}
                onClick={() => send()}
              >
                {t('Appliquer à la fiche')}
              </Button>
              <Button variant="ghost" onClick={reset}>
                {t('Annuler')}
              </Button>
            </>
          ) : (
            <Button
              disabled={!canApply || busy}
              onClick={() => {
                ask('new')
                set(sheet.updated_at)
                setPointsBase(version)
              }}
            >
              {t('Vérifier la progression')}
            </Button>
          )}
        </div>
      )}
      {changes.map((row) => (
        <article key={row.id} className="space-y-2 border-t border-gold/25 pt-4">
          <h4 className="font-heading text-xl">
            {row.kind !== 'correction' && kinds[row.kind] + ' · '}
            {row.kind === 'skill' ? skillText(t, row.label) : row.label} · {t.date(row.at)}
          </h4>
          <details>
            <summary className="cursor-pointer text-sm">{t('Avant et après')}</summary>
            <div className="my-3 grid gap-3 sm:grid-cols-2">
              <HistorySheet data={row.before} title={t('Avant')} />
              <HistorySheet data={row.after} title={t('Après')} />
            </div>
          </details>
          {row.corrected && <p>{t('Changement corrigé')}</p>}
          {!row.corrected &&
            !row.reverses &&
            sheet &&
            row.current &&
            (confirm === row.id ? (
              <div className="space-y-2">
                <Input
                  aria-label={t('Motif de la correction')}
                  maxLength={240}
                  value={why}
                  onChange={(e) => reason(e.target.value)}
                />
                <Button
                  variant="destructive"
                  disabled={!why.trim() || busy || base !== sheet.updated_at || pointsBase !== version}
                  onClick={() => send(row.id)}
                >
                  {t('Enregistrer la correction')}
                </Button>
                <Button variant="ghost" onClick={reset}>
                  {t('Annuler')}
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                onClick={() => {
                  ask(row.id)
                  set(sheet.updated_at)
                  setPointsBase(version)
                }}
              >
                {t('Corriger ce changement')}
              </Button>
            ))}
        </article>
      ))}
    </Section>
  )
}
