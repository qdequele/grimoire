import { useState } from 'react'
import { Link2, Pencil, Printer, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useT, type T } from '@/i18n/t'
import { printText } from '@/writing/print'
import { boardSpace, nextPin, type BoardItem, type NoteKind } from './stage'
import type { Room } from './api'
import { Section, Tabs } from './Common'

function kinds(t: T): Record<NoteKind, string> {
  return {
    hypothesis: t('Hypothèse'),
    fact: t('Fait établi'),
    person: t('Personne'),
    place: t('Lieu'),
    evidence: t('Pièce à conviction'),
  }
}

type Draft = Pick<BoardItem, 'kind' | 'title' | 'note' | 'linked' | 'x' | 'y'> & {
  id?: string
  version?: number
  source?: string
}
function fresh(rows: BoardItem[]): Draft {
  return { title: '', note: '', kind: 'hypothesis', linked: null, ...nextPin(rows) }
}
function Pinboard({
  rows,
  select,
  focus,
}: {
  rows: BoardItem[]
  select: (row: BoardItem) => void
  focus?: string
}) {
  const t = useT()
  const labels = kinds(t)
  const { width, height } = boardSpace(rows)
  const x = (r: BoardItem) => 84 + ((width - 168) * r.x) / 100
  const y = (r: BoardItem) => 54 + ((height - 108) * r.y) / 100
  const focused = rows.find((row) => row.id === focus)
  return (
    <div
      className="overflow-auto border border-gold/30 bg-black/20"
      tabIndex={0}
      role="group"
      aria-label={t('Liens entre les indices')}
    >
      <div
        className="relative mx-auto"
        style={{
          width,
          height,
          background:
            'radial-gradient(color-mix(in srgb,var(--gold) 32%, transparent) 0.85px, transparent 1px) 0 0/20px 20px',
        }}
      >
        <svg width={width} height={height} aria-hidden="true" className="absolute inset-0">
          {rows.map((row) => {
            const to = rows.find((x) => x.id === row.linked)
            if (!to) return null
            const active = focused && (focused === to || focused === row)
            const sx = x(row),
              sy = y(row) - 31,
              tx = x(to),
              ty = y(to) - 31
            return (
              <path
                key={row.id}
                d={`M${sx} ${sy} Q${(sx + tx) / 2} ${(sy + ty) / 2 + 18} ${tx} ${ty}`}
                fill="none"
                stroke={active ? '#ecc46c' : '#bc6448'}
                opacity={focused && !active ? 0.32 : 1}
                strokeWidth={active ? 3 : 2}
                strokeDasharray={row.kind === 'hypothesis' ? '5 5' : undefined}
              />
            )
          })}
        </svg>
        {rows.map((r) => (
          <button
            type="button"
            aria-pressed={focus === r.id}
            key={r.id}
            onClick={() => select(r)}
            style={{ left: x(r), top: y(r), transform: `translate(-50%,-50%) rotate(${(r.x % 5) - 2}deg)` }}
            className="absolute h-[84px] w-36 cursor-pointer border border-gold/50 bg-card px-3 pt-3 pb-2 text-left shadow-lg hover:z-10 hover:border-gold focus-visible:z-10 aria-pressed:z-10 aria-pressed:ring-2 aria-pressed:ring-gold"
          >
            <span
              aria-hidden="true"
              className={
                r.kind === 'hypothesis'
                  ? 'absolute left-1/2 top-1 size-2.5 -translate-x-1/2 rounded-full border border-gold bg-background'
                  : 'absolute left-1/2 top-1 size-2.5 -translate-x-1/2 rounded-full border border-[#e29779] bg-[#a0442d] shadow-md'
              }
            />
            <span className="block truncate text-[10px] uppercase tracking-wider text-gold">{labels[r.kind]}</span>
            <span className="line-clamp-2 font-serif text-base leading-tight wrap-anywhere">{r.title}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function Board({ rows, room }: { rows: BoardItem[]; room?: Room }) {
  const t = useT()
  const labels = kinds(t)
  const [mode, view] = useState<'list' | 'map'>('list')
  const [selected, select] = useState('')
  const [draft, set] = useState<Draft>()
  const [remove, ask] = useState('')
  const [confirm, preview] = useState(false)
  const [blocked, warn] = useState(false)
  const canWrite = room?.session.phase === 'live'
  const source = room?.session.cards?.filter((c) => !c.recipient)
  const current = rows.find((r) => r.id === draft?.id)
  const conflict = draft?.id && current?.version !== draft.version
  const focused = rows.find((r) => r.id === selected)
  const patch = (data: Partial<Draft>) => {
    if (draft) set({ ...draft, ...data })
    preview(false)
  }
  const start = (d?: Draft) => {
    set(d)
    preview(false)
    ask('')
  }
  const print = () =>
    warn(
      !printText(
        t('Tableau des indices'),
        rows
          .map((r) => {
            const linked = rows.find((a) => a.id === r.linked)
            return [labels[r.kind] + ' · ' + r.title, r.note, linked ? '→ ' + linked.title : '']
              .filter(Boolean)
              .join('\n')
          })
          .join('\n\n'),
      ),
    )
  async function save() {
    if (!draft || conflict || !confirm) return
    if (await room?.act('board', { ...draft, action: draft.id ? 'edit' : 'add' })) start()
  }
  return (
    <Section title={t('Tableau des indices')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Tabs
          choices={[
            ['list', t('Liste')],
            ['map', t('Connexions')],
          ]}
          value={mode}
          set={view}
        />
        <div className="flex flex-wrap gap-2">
          {canWrite && !draft && <Button onClick={() => start(fresh(rows))}>{t('Épingler une note')}</Button>}
          <Button
            size="icon"
            aria-label={t('Imprimer le tableau')}
            disabled={!rows.length}
            variant="outline"
            onClick={print}
          >
            <Printer />
          </Button>
        </div>
      </div>
      {blocked && <p role="alert">{t('Autorise la fenêtre d’impression pour ce site.')}</p>}
      {draft && room && (
        <section className="space-y-3 border border-gold/40 bg-muted/20 p-4">
          <h4 className="font-heading text-xl">{t('Toute la table')}</h4>
          {confirm ? (
            <div className="space-y-2 font-serif text-lg whitespace-pre-wrap">
              <p>
                {labels[draft.kind]} · {draft.title}
              </p>
              <p>{draft.note}</p>
              {draft.linked && <p>→ {rows.find((x) => x.id === draft.linked)?.title}</p>}
            </div>
          ) : (
            <>
              {room.keeper && !draft.id && (
                <div className="flex flex-wrap gap-3">
                  <NativeSelect
                    aria-label={t('Nature de la note')}
                    value={draft.kind}
                    onChange={(e) => patch({ kind: e.target.value as NoteKind })}
                  >
                    {Object.entries(labels).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </NativeSelect>
                  {!!source?.length && (
                    <NativeSelect
                      aria-label={t('Document partagé')}
                      value={draft.source ?? ''}
                      onChange={(e) => {
                        const item = source.find((c) => c.id === e.target.value)
                        patch(
                          item
                            ? {
                                title: item.title.slice(0, 90),
                                note: item.body.slice(0, 1000),
                                source: item.id,
                                kind: 'evidence',
                              }
                            : { source: undefined, title: '', note: '' },
                        )
                      }}
                    >
                      <option value="">{t('Document partagé')}</option>
                      {source.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </div>
              )}
              <label className="block text-sm">
                {t('Titre de la note')}
                <Input value={draft.title} maxLength={90} onChange={(e) => patch({ title: e.target.value })} />
              </label>
              <Textarea
                aria-label={t('Détails à partager')}
                maxLength={1000}
                value={draft.note}
                onChange={(e) => patch({ note: e.target.value })}
              />
              <label className="block text-sm">
                {t('Relier à')}
                <NativeSelect
                  value={draft.linked ?? ''}
                  className="w-full"
                  onChange={(e) => patch({ linked: e.target.value || null })}
                >
                  <option value="">—</option>
                  {rows
                    .filter((x) => x.id !== draft.id)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.title}
                      </option>
                    ))}
                </NativeSelect>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {(['x', 'y'] as const).map((axis) => (
                  <label key={axis} className="text-sm">
                    {axis === 'x' ? t('Gauche à droite') : t('Haut en bas')} · {draft[axis]}
                    <input
                      className="block min-h-8 w-full accent-gold"
                      type="range"
                      min="0"
                      max="100"
                      value={draft[axis]}
                      onChange={(e) => patch({ [axis]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </div>
            </>
          )}
          {conflict && (
            <div role="alert" className="space-y-2 text-sm text-gold">
              <p>{t('La note a été modifiée ou retirée. Ta version reste dans le formulaire.')}</p>
              {current && (
                <>
                  <p>
                    {current.title} · {current.note}
                  </p>
                  <Button variant="outline" onClick={() => start(current)}>
                    {t('Charger la version distante')}
                  </Button>
                  <Button variant="outline" onClick={() => patch({ version: current.version })}>
                    {t('Revoir mes modifications')}
                  </Button>
                </>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!canWrite || !draft.title.trim() || !!conflict || room.busy}
              onClick={() => (confirm ? void save() : preview(true))}
            >
              {confirm ? t('Envoyer à tout le monde') : t('Vérifier avant l’envoi')}
            </Button>
            {confirm && (
              <Button variant="outline" onClick={() => preview(false)}>
                {t('Modifier')}
              </Button>
            )}
            <Button variant="ghost" onClick={() => start()}>
              {t('Annuler')}
            </Button>
          </div>
        </section>
      )}
      {!rows.length && (
        <p className="text-muted-foreground">{t('Rassemblez les faits et reliez vos hypothèses.')}</p>
      )}
      {mode === 'map' && !!rows.length && (
        <Pinboard rows={rows} focus={selected} select={(r) => select(r.id === selected ? '' : r.id)} />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {(mode === 'map' && focused ? [focused] : rows).map((r) => {
          const linked = rows.find((x) => x.id === r.linked)
          return (
            <article key={r.id} className="space-y-2 border-l-2 border-gold/40 px-4 py-2">
              <p className="eyebrow">{labels[r.kind]}</p>
              <h4 className="font-heading text-xl">{r.title}</h4>
              <p className="font-serif text-lg leading-snug whitespace-pre-wrap">{r.note}</p>
              {linked && (
                <button
                  className="flex cursor-pointer items-center gap-2 text-sm text-gold"
                  type="button"
                  onClick={() => {
                    view('map')
                    select(linked.id)
                  }}
                >
                  <Link2 className="size-4" />
                  {linked.title}
                </button>
              )}
              {canWrite && room && !draft && (
                <div className="flex flex-wrap gap-2">
                  {(r.mine || r.kind === 'hypothesis') && (
                    <Button size="sm" variant="outline" onClick={() => start(r)}>
                      <Pencil />
                      {t('Modifier')}
                    </Button>
                  )}
                  {r.undo && (
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={t('Annuler la modification')}
                      disabled={room.busy}
                      onClick={() => room.act('board', { id: r.id, version: r.version, action: 'undo' })}
                    >
                      <RotateCcw />
                    </Button>
                  )}
                  {r.mine &&
                    (remove === r.id ? (
                      <>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={room.busy}
                          onClick={() => room.act('board', { id: r.id, version: r.version, action: 'hide' })}
                        >
                          {t('Confirmer le retrait')}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => ask('')}>
                          {t('Annuler')}
                        </Button>
                      </>
                    ) : (
                      <Button size="icon" variant="ghost" aria-label={t('Retirer')} onClick={() => ask(r.id)}>
                        <X />
                      </Button>
                    ))}
                </div>
              )}
            </article>
          )
        })}
      </div>
    </Section>
  )
}
