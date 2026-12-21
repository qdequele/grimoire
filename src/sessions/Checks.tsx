import { useState } from 'react'
import { Dices, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { useCharacters } from '@/characters/api'
import type { StoryRoll } from '@/tools/scenarios/stories'
import { characteristicName, skillOf } from '@/tools/scenarios/rollText'
import { checkDefaults, checkGoal } from './authored'
import { targetFor } from '@/engine/dice'
import { skillName, useT } from '@/i18n/t'
import { netLabel, subjectName } from '@/companion/rolls'
import { Section } from './Common'
import { canRetry, groupResult, type Audience, type CheckKind, type Point, type Request } from './model'
import type { Room } from './api'

type Preset = { preset?: StoryRoll; clearPreset?: () => void }

function Ask({ session, act, busy, preset, clearPreset }: Room & Preset) {
  const t = useT()
  const seats = session.seats?.filter((s) => s.status !== 'waiting') ?? []
  const initial = preset && checkDefaults(t, preset)
  const sheets = useCharacters()
  const [option, chooseOption] = useState(preset?.options?.[0])
  const [confirm, ask] = useState(false)
  const [kind, setKind] = useState<CheckKind>(initial?.kind ?? 'single')
  const [label, setLabel] = useState(initial?.label ?? '')
  const [audience, setAudience] = useState<Audience>('seat')
  const [selection, select] = useState<string[]>(() =>
    initial?.kind === 'group' ? seats.map((s) => s.id) : preset && seats.length === 1 ? [seats[0].id] : [],
  )
  const [values, change] = useState<Record<string, number>>({})
  const [difficulty, setDifficulty] = useState(initial?.difficulty ?? 1)
  const [net, setNet] = useState(initial?.net ?? 0)
  const [cost, setCost] = useState(initial?.cost ?? 0)
  const [field, setField] = useState<Point>('san')
  const npc = kind === 'opposed' && !!preset?.against?.npc
  const multi = (kind === 'opposed' && !npc) || kind === 'group'
  const targets = seats
    .filter((s) => selection.includes(s.id))
    .map((s) => ({
      seat: s.id,
      goal:
        values[s.id] ??
        (preset && kind === initial?.kind
          ? (checkGoal(preset, s, sheets.data?.find((c) => c.id === s.character)?.data, option) ?? 0)
          : kind === 'san'
            ? s.stats.san
            : kind === 'luck'
              ? s.stats.chance
              : 50),
    }))
  const valid =
    (npc
      ? targets.length === 1
      : kind === 'opposed'
        ? targets.length === 2
        : multi
          ? targets.length >= 2
          : targets.length === 1) && targets.every((r) => r.goal > 0 && r.goal <= 200)
  const skills = [...new Set(seats.flatMap((s) => Object.keys(s.skills ?? {})))].sort()
  const kinds: Record<CheckKind, string> = {
    single: t('Compétence'),
    group: t('Jet de groupe'),
    opposed: t('Opposition'),
    san: t('SAN'),
    luck: t('Chance'),
  }
  if (session.requestsEnabled === false)
    return (
      <>
        <p>{t('Les demandes sont suspendues. Le journal reste disponible.')}</p>
        <Button variant="outline" disabled={busy} onClick={() => act('requests', { enabled: true })}>
          {t('Réactiver les demandes')}
        </Button>
      </>
    )
  return (
    <>
      {session.phase !== 'live' ? (
        <p>{t('Commence ou reprends la séance pour demander un jet.')}</p>
      ) : !seats.length ? (
        <p>{t('Attribue au moins une place, sur téléphone ou papier.')}</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (
              valid &&
              (await act('request', {
                targets,
                kind: npc ? 'single' : kind,
                label: label.trim() || kinds[kind],
                difficulty,
                net,
                audience,
                cost: audience === 'keeper' ? 0 : cost,
                consequence: field,
              }))
            ) {
              setLabel('')
              clearPreset?.()
            }
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              {t('Jet')}
              <NativeSelect
                className="w-full"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as CheckKind)
                  setCost(e.target.value === initial?.kind ? initial.cost : 0)
                  select([])
                  change({})
                  setLabel('')
                }}
              >
                {Object.entries(kinds).map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <label>
              {t('Visibilité du jet')}
              <NativeSelect
                className="w-full"
                value={audience}
                onChange={(e) => setAudience(e.target.value as Audience)}
              >
                <option value="seat">{t('Chaque joueur et le gardien')}</option>
                <option value="table">{t('Toute la table')}</option>
                <option value="keeper">{t('Réservé au gardien')}</option>
              </NativeSelect>
            </label>
          </div>
          {kind === 'san' && initial?.manualLoss && (
            <p>{t('Résous cette perte de SAN sur papier et reporte-la une seule fois sur la fiche.')}</p>
          )}
          {npc && (
            <p>
              {t(
                'Lance les dés du PNJ sur papier. La demande concerne uniquement l’investigateur. Compare les deux résultats.',
              )}
            </p>
          )}
          {preset && preset.options && preset.options.length > 1 && kind === initial?.kind && (
            <NativeSelect
              aria-label={t('Action proposée')}
              value={option}
              onChange={(e) => {
                const key = e.target.value
                chooseOption(key)
                setLabel(preset.type === 'characteristic' ? characteristicName(t, key) : skillOf(t, key))
                change({})
              }}
            >
              {preset.options.map((key) => (
                <option value={key} key={key}>
                  {preset.type === 'characteristic' ? characteristicName(t, key) : skillOf(t, key)}
                </option>
              ))}
            </NativeSelect>
          )}
          {kind !== 'san' && kind !== 'luck' && skills.length > 0 && (
            <NativeSelect
              className="w-full"
              aria-label={t('Compétence')}
              value=""
              onChange={(e) => {
                const key = e.target.value
                if (!key) return
                setLabel(skillName(t, key.split(':')[0], key.split(':')[1]))
                change(Object.fromEntries(seats.map((s) => [s.id, s.skills?.[key] ?? 1])))
              }}
            >
              <option value="">{t('Utiliser les valeurs des fiches…')}</option>
              {skills.map((id) => (
                <option key={id} value={id}>
                  {skillName(t, id.split(':')[0], id.split(':')[1])}
                </option>
              ))}
            </NativeSelect>
          )}
          <label className="block">
            {t('Intention du jet')}
            <Input
              value={label}
              placeholder={kinds[kind]}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={100}
            />
          </label>
          <fieldset className="space-y-1">
            <legend className="eyebrow">{t('Investigateurs et seuils')}</legend>
            {seats.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2">
                <label className="flex min-h-11 flex-1 items-center gap-2">
                  <input
                    type={multi ? 'checkbox' : 'radio'}
                    className="size-4 accent-gold"
                    name="seat"
                    checked={selection.includes(s.id)}
                    onChange={(e) =>
                      select(
                        !multi
                          ? [s.id]
                          : e.target.checked
                            ? [...selection, s.id]
                            : selection.filter((id) => id !== s.id),
                      )
                    }
                  />
                  {s.name}
                </label>
                {selection.includes(s.id) && (
                  <Input
                    type="number"
                    aria-label={t('Seuil de {name}', { name: s.name })}
                    min={1}
                    max={200}
                    required
                    className="w-20"
                    value={targets.find((r) => r.seat === s.id)?.goal || ''}
                    onChange={(e) => change({ ...values, [s.id]: Number(e.target.value) })}
                  />
                )}
              </div>
            ))}
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <NativeSelect
              aria-label={t('Difficulté')}
              className="w-full"
              value={difficulty}
              onChange={(e) => setDifficulty(Number(e.target.value))}
            >
              <option value="1">{t('Normale')}</option>
              <option value="2">{t('Majeure')}</option>
              <option value="5">{t('Extrême')}</option>
            </NativeSelect>
            <NativeSelect
              aria-label={t('Dé bonus ou malus')}
              className="w-full"
              value={net}
              onChange={(e) => setNet(Number(e.target.value))}
            >
              {[-2, -1, 0, 1, 2].map((n) => (
                <option key={n} value={n}>
                  {n ? netLabel(t, n) : t('Sans modificateur')}
                </option>
              ))}
            </NativeSelect>
          </div>
          {audience !== 'keeper' && (
            <div className="flex flex-wrap items-end gap-3">
              <label>
                {t('Perte en cas d’échec')}
                <Input
                  type="number"
                  min={0}
                  max={99}
                  className="w-20"
                  value={cost}
                  onChange={(e) => setCost(Number(e.target.value))}
                />
              </label>
              <NativeSelect
                aria-label={t('Points à retirer')}
                value={field}
                onChange={(e) => setField(e.target.value as Point)}
              >
                <option value="san">{t('SAN')}</option>
                <option value="pv">{t('PV')}</option>
                <option value="pm">{t('PM')}</option>
              </NativeSelect>
            </div>
          )}
          <Button type="submit" disabled={!valid || busy}>
            <Send /> {t('Demander le jet')}
          </Button>
        </form>
      )}
      {confirm ? (
        <div className="flex flex-wrap gap-2">
          <p>
            {t('Les jets en attente seront annulés. Les résultats et les points déjà appliqués seront conservés.')}
          </p>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              if (await act('requests', { enabled: false })) ask(false)
            }}
          >
            {t('Confirmer la suspension')}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => ask(false)}>
            {t('Annuler')}
          </Button>
        </div>
      ) : (
        <Button variant="ghost" onClick={() => ask(true)}>
          {t('Suspendre les demandes de jet')}
        </Button>
      )}
    </>
  )
}

function Row({ room, check: r, reply }: { room: Room; check: Request; reply?: (id?: string) => void }) {
  const t = useT()
  const { session: s, act, busy, keeper } = room
  const [manual, setManual] = useState('')
  const [reason, setReason] = useState('')
  const [fix, setFix] = useState(false)
  const all = s.checks ?? []
  const allowed = keeper || s.me?.id === r.seat
  const stats = keeper ? s.seats?.find((a) => a.id === r.seat)?.stats : s.sheet?.stats
  const active = s.phase === 'live' && allowed
  const limit = targetFor(r.goal, r.difficulty)
  const cost = (r.answer?.result ?? 0) - limit
  const group = groupResult(r, all)
  const replaced = all.some((c) => c.previous === r.id)
  const status = {
    pending: t('À lancer'),
    resolved: t('Résolu'),
    declined: t('Refusé'),
    expired: t('Expiré'),
    cancelled: t('Annulé'),
  }
  const fields: Record<Point, string> = { pv: t('PV'), pm: t('PM'), san: t('SAN'), chance: t('Chance') }
  const physical = (
    <Input
      type="number"
      min={1}
      max={100}
      value={manual}
      placeholder="1–100"
      aria-label={t('Résultat des dés physiques')}
      inputMode="numeric"
      className="min-h-11 w-24"
      onChange={(e) => setManual(e.target.value)}
    />
  )
  const valid = Number.isInteger(Number(manual)) && Number(manual) >= 1 && Number(manual) <= 100
  const roll = async (result?: number) => {
    if (await act('roll', { check: r.id, result })) reply?.(r.id)
  }
  return (
    <article className="space-y-2 border-b border-gold/25 pb-4">
      <p className="eyebrow">
        {r.name} ·{' '}
        {r.audience === 'keeper'
          ? t('Réservé au gardien')
          : r.audience === 'table'
            ? t('Toute la table')
            : t('Privé')}
      </p>
      <h4 className="font-serif text-xl">
        {r.label} · ≤ {limit}
        {!!r.net && ' · ' + netLabel(t, r.net)}
      </h4>
      {r.cost > 0 && (
        <p className="text-sm">
          {t('Perte en cas d’échec')} · −{r.cost} {fields[r.consequence]}
        </p>
      )}
      {r.answer ? (
        <p className="text-gold" role="status">
          <b className="text-lg">{r.answer.result}</b> · {r.answer.passed ? t('Réussite') : t('Échec')}
          {r.answer.effect &&
            ` · ${fields[r.answer.effect.field]} ${r.answer.effect.from} → ${r.answer.effect.to}`}
          {r.correction && ` · ${r.correction}`}
        </p>
      ) : (
        !reply && <p>{status[r.status]}</p>
      )}
      {r.previous && (
        <p className="text-xs">
          {t('Suite du jet précédent')} · {all.find((c) => c.id === r.previous)?.label}
        </p>
      )}
      {group && !replaced && (
        <p>
          {'winner' in group
            ? group.winner
              ? t('Avantage à {name}', { name: group.winner })
              : t('À départager par le gardien')
            : t('Groupe · {n} réussites sur {total}', { n: group.count, total: group.total })}
        </p>
      )}
      {active && r.status === 'pending' && (
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11 grow" disabled={busy} onClick={() => roll()}>
            <Dices />
            {t('Lancer le d100')}
          </Button>
          <Button
            className="min-h-11"
            variant="ghost"
            disabled={busy}
            onClick={() => act(keeper ? 'cancel' : 'decline', { check: r.id })}
          >
            {keeper ? t('Annuler') : t('Refuser')}
          </Button>
          <div className="flex w-full flex-wrap gap-2">
            {physical}
            <Button
              className="min-h-11 grow"
              variant="outline"
              disabled={busy || !valid}
              onClick={() => roll(Number(manual))}
            >
              {t('Valider les dés')}
            </Button>
          </div>
        </div>
      )}
      {active && s.requestsEnabled !== false && canRetry(r, all, s.serverNow) && !fix && (
        <div className="flex flex-wrap gap-2">
          <Input
            aria-label={t('Nouvelle approche')}
            placeholder={t('Que fais-tu autrement ?')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={100}
          />
          <Button
            disabled={!reason.trim() || busy}
            variant="outline"
            onClick={() => act('push', { check: r.id, approach: reason })}
          >
            {t('Jet redoublé')}
          </Button>
          {stats && cost > 0 && limit > 0 && stats.chance >= cost && (
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => act('luck', { check: r.id, spend: cost, version: stats.version })}
            >
              {t('Dépenser {n} points de Chance', { n: cost })}
            </Button>
          )}
        </div>
      )}
      {reply && r.answer && (
        <Button variant="outline" className="min-h-11" onClick={() => reply()}>
          {t('Masquer le résultat')}
        </Button>
      )}
      {keeper && active && !replaced && r.answer && (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              setFix(!fix)
              setReason('')
              setManual('')
            }}
          >
            {fix ? t('Annuler') : t('Corriger le jet')}
          </Button>
          {fix && (
            <>
              {physical}
              <Input
                placeholder={t('Motif de la correction')}
                aria-label={t('Motif de la correction')}
                value={reason}
                maxLength={240}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button
                disabled={busy || !valid || !reason.trim()}
                onClick={() =>
                  act('correct', { check: r.id, result: Number(manual), reason, version: stats?.version })
                }
              >
                {t('Appliquer la correction')}
              </Button>
            </>
          )}
        </div>
      )}
    </article>
  )
}

export function Checks(room: Room & Preset & { quiet?: boolean }) {
  const t = useT()
  const [recent, remember] = useState<string>()
  const list = (room.session.checks ?? []).filter(
    (c) => !room.quiet || ((c.status === 'pending' || c.id === recent) && c.seat === room.session.me?.id),
  )
  if (room.quiet && !list.length) {
    const unread = room.session.cards?.some((c) => !c.read.includes(room.session.me!.id))
    return unread || room.session.phase !== 'live' ? null : (
      <p role="status" className="py-6 text-center font-serif text-lg text-muted-foreground">
        {t('Rien en attente. Tu peux poser ton téléphone.')}
      </p>
    )
  }
  return (
    <div className={room.keeper ? 'grid gap-7 md:grid-cols-2' : 'space-y-4'}>
      {room.keeper && (
        <Section title={t('Nouveau jet')}>
          <Ask {...room} />
        </Section>
      )}
      <Section
        className={room.quiet ? 'space-y-2 border-0 pt-0' : undefined}
        title={
          room.quiet
            ? list.some((c) => c.status === 'pending')
              ? t('À toi de jouer')
              : t('Ton résultat')
            : t('Journal des jets')
        }
      >
        {!list.length && !room.session.tableRolls?.length && (
          <p className="text-muted-foreground">{t('Aucun jet pour l’instant.')}</p>
        )}
        {list.map((r) => (
          <Row room={room} check={r} key={r.id} reply={room.quiet ? remember : undefined} />
        ))}
        {!room.quiet &&
          room.session.tableRolls?.map((row) => (
            <p key={row.id} className="border-t border-gold/20 pt-2">
              {row.name} · {row.label ? subjectName(t, row.label) : row.kind} · <strong>{row.result}</strong>
            </p>
          ))}
      </Section>
    </div>
  )
}
