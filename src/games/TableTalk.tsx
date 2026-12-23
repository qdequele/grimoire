// "Joueurs à la table", tabs Messages and Jets: what the keeper sends to one or several players.
import { Dices, Send, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useCharacters } from '@/characters/api'
import { isLoss, netLabel, rollMessage, subjectKey, subjectName } from '@/companion/rolls'
import { Stepper } from '@/companion/RollResult'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { skillName, useT } from '@/i18n/t'
import type { KeeperStory } from '@/preparation/story'
import { CHARACTERISTICS, SKILLS } from '@/rules/d100'
import { targetOf, type Difficulty, type RollPreset } from './authored'
import { useAskRoll, useCancelRequest, useSendMessage, useTableInbox, useWithdrawMessage } from './inbox'
import type { TableMember } from './TableLinksDialog'

/** Who receives it: the party as checkboxes. */
function Recipients({ party, value, set }: { party: TableMember[]; value: string[]; set: (ids: string[]) => void }) {
  const t = useT()
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="eyebrow pb-1">{t('Pour qui ?')}</legend>
      {party.map((m) => (
        <label key={m.id} className="flex min-h-9 items-center gap-2 font-serif text-lg">
          <input type="checkbox" className="size-4 accent-gold" checked={value.includes(m.id)}
            onChange={(e) => set(e.target.checked ? [...value, m.id] : value.filter((id) => id !== m.id))} />
          {m.name}
          {m.player && <span className="text-sm text-muted-foreground">{m.player}</span>}
        </label>
      ))}
    </fieldset>
  )
}

const useFail = () => {
  const t = useT()
  return () => toast.error(t('Envoi impossible. Réessaie.'))
}

export function MessagesTab({ gameId, party, story }: { gameId: string; party: TableMember[]; story: KeeperStory | null }) {
  const t = useT()
  const fail = useFail()
  const box = useTableInbox(gameId, true)
  const send = useSendMessage(gameId)
  const withdraw = useWithdrawMessage(gameId)
  const [to, setTo] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  // Texts the story already has: a personal secret, a document only one investigator reads.
  const texts = useMemo(() => [
    ...(story?.investigation?.roles ?? []).map((r) => ({ id: `role:${r.id}`, title: r.title, body: [r.connection, r.secret, r.goal].filter(Boolean).join('\n\n') })),
    ...(story?.handouts ?? []).map((h) => ({ id: `handout:${h.id}`, title: h.title, body: h.text ?? '' })),
  ].filter((x) => x.body), [story])
  const names = new Map(party.map((m) => [m.id, m.name]))
  const ready = to.length > 0 && !!title.trim() && !!body.trim()
  return (
    <div className="flex flex-col gap-5">
      <form className="flex flex-col gap-3" onSubmit={(e) => {
        e.preventDefault()
        if (!ready) return
        send.mutate({ characterIds: to, title, body }, {
          onSuccess: () => { setTitle(''); setBody(''); setTo([]); toast.success(t('Message envoyé.')) },
          onError: fail,
        })
      }}>
        <Recipients party={party} value={to} set={setTo} />
        {texts.length > 0 && (
          <NativeSelect className="w-full" aria-label={t('Reprendre un texte de l’histoire')} value="" onChange={(e) => {
            const x = texts.find((y) => y.id === e.target.value)
            if (x) { setTitle(x.title.slice(0, 150)); setBody(x.body.slice(0, 8000)) }
          }}>
            <NativeSelectOption value="">{t('Reprendre un texte de l’histoire')}</NativeSelectOption>
            {texts.map((x) => <NativeSelectOption key={x.id} value={x.id}>{x.title}</NativeSelectOption>)}
          </NativeSelect>
        )}
        <Input value={title} maxLength={150} placeholder={t('Titre')} aria-label={t('Titre')} onChange={(e) => setTitle(e.target.value)} />
        <Textarea value={body} maxLength={8000} rows={4} placeholder={t('Ce que ce joueur est seul à savoir…')} aria-label={t('Message')} onChange={(e) => setBody(e.target.value)} />
        <Button type="submit" disabled={!ready || send.isPending}><Send /> {t('Envoyer')}</Button>
        <p className="text-xs text-muted-foreground">
          {t('Avec le lien de la table, un joueur peut ouvrir la fiche d’un autre. Pour un vrai secret, donne des liens personnels.')}
        </p>
      </form>
      {!!box.data?.messages.length && (
        <ul className="flex flex-col">
          {box.data.messages.map((m) => (
            <li key={m.id} className="flex items-center gap-2 border-t border-border py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-lg">{m.title}</span>
                <span className="text-sm text-muted-foreground">{names.get(m.character_id) ?? '—'} · {m.read_at ? t('lu') : t('pas encore lu')}</span>
              </span>
              <Button size="icon-sm" variant="ghost" disabled={withdraw.isPending} aria-label={t('Retirer « {title} »', { title: m.title })}
                onClick={() => withdraw.mutate(m.id, { onError: fail })}><X /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function RollsTab({ gameId, party, preset }: { gameId: string; party: TableMember[]; preset?: RollPreset }) {
  const t = useT()
  const fail = useFail()
  const characters = useCharacters()
  const box = useTableInbox(gameId, true)
  const ask = useAskRoll(gameId)
  const cancel = useCancelRequest(gameId)
  const [to, setTo] = useState<string[]>(() => (preset?.group || party.length === 1 ? party.map((m) => m.id) : []))
  const [subject, setSubject] = useState(preset?.subjects[0] ?? 'skill:spot-hidden')
  const [difficulty, setDifficulty] = useState<Difficulty>(preset?.difficulty ?? 1)
  const [net, setNet] = useState(preset?.net ?? 0)
  const [lossOk, setLossOk] = useState(preset?.lossOk ?? '0')
  const [lossFail, setLossFail] = useState(preset?.lossFail ?? '1D6')
  const [note, setNote] = useState('')
  const sheets = new Map((characters.data ?? []).map((c) => [c.id, c.data]))
  const names = new Map(party.map((m) => [m.id, m.name]))
  // Every skill, with the specialties this party has.
  const skills = [...new Set([...SKILLS.map((s) => s.id), ...party.flatMap((m) => Object.keys(sheets.get(m.id)?.skills ?? {}))])]
    .map((key) => ({ key: subjectKey({ kind: 'skill', key }), name: skillName(t, ...(key.split(/:(.*)/).slice(0, 2) as [string, string?])) }))
    .sort((a, b) => a.name.localeCompare(b.name, t.lang))
  const san = subject === 'san'
  const ready = to.length > 0 && (!san || (isLoss(lossOk) && isLoss(lossFail)))
  return (
    <div className="flex flex-col gap-5">
      <form className="flex flex-col gap-3" onSubmit={(e) => {
        e.preventDefault()
        if (!ready) return
        ask.mutate({
          targets: to.map((characterId) => ({ characterId, target: targetOf(sheets.get(characterId), subject) })),
          subject, difficulty: san ? 1 : difficulty, net, lossOk: san ? lossOk : '0', lossFail: san ? lossFail : '0', note,
        }, { onSuccess: () => { setNote(''); toast.success(t('Jet demandé.')) }, onError: fail })
      }}>
        <Recipients party={party} value={to} set={setTo} />
        <NativeSelect className="w-full" aria-label={t('Jet')} value={subject} onChange={(e) => setSubject(e.target.value)}>
          {preset && preset.subjects.length > 0 && (
            <optgroup label={t('Proposé par la scène')}>
              {preset.subjects.map((s) => <option key={s} value={s}>{subjectName(t, s)}</option>)}
            </optgroup>
          )}
          <optgroup label={t('Points')}>
            <option value="san">{t('Santé mentale (SAN)')}</option>
            <option value="luck">{t('Chance')}</option>
          </optgroup>
          <optgroup label={t('Compétences')}>{skills.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</optgroup>
          <optgroup label={t('Caractéristiques')}>
            {CHARACTERISTICS.map((c) => <option key={c} value={`char:${c}`}>{subjectName(t, `char:${c}`)}</option>)}
          </optgroup>
        </NativeSelect>
        {san ? (
          <div className="grid grid-cols-2 gap-2">
            {([[t('Perte si le jet réussit'), lossOk, setLossOk], [t('Perte si le jet rate'), lossFail, setLossFail]] as const).map(([label, value, set]) => (
              <label key={label} className="flex flex-col gap-1 text-xs text-muted-foreground">
                {label}
                <Input value={value} maxLength={8} className="font-mono" aria-invalid={!isLoss(value)} onChange={(e) => set(e.target.value)} />
              </label>
            ))}
          </div>
        ) : (
          <>
            <NativeSelect className="w-full" aria-label={t('Difficulté')} value={difficulty} onChange={(e) => setDifficulty(Number(e.target.value) as Difficulty)}>
              <NativeSelectOption value={1}>{t('Difficulté normale')}</NativeSelectOption>
              <NativeSelectOption value={2}>{t('Difficulté majeure')}</NativeSelectOption>
              <NativeSelectOption value={5}>{t('Difficulté extrême')}</NativeSelectOption>
            </NativeSelect>
            <Stepper label={t('Dés bonus ou de pénalité')} value={net} text={netLabel(t, net) || t('Ni bonus ni pénalité')} min={-2} max={2} onChange={setNet} />
          </>
        )}
        <Input value={note} maxLength={200} placeholder={t('Pourquoi ce jet ? (facultatif)')} aria-label={t('Pourquoi ce jet ? (facultatif)')} onChange={(e) => setNote(e.target.value)} />
        <Button type="submit" disabled={!ready || ask.isPending}><Dices /> {t('Demander le jet')}</Button>
      </form>
      {!!box.data?.requests.length && (
        <ul className="flex flex-col">
          {box.data.requests.map((r) => (
            <li key={r.id} className="flex items-center gap-2 border-t border-border py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-serif text-lg">{names.get(r.characterId) ?? '—'} · {subjectName(t, r.subject)}</span>
                <span className="text-sm text-muted-foreground">{r.roll ? rollMessage(t, r.roll, '').text : t('En attente du joueur')}</span>
              </span>
              {!r.roll && (
                <Button size="icon-sm" variant="ghost" disabled={cancel.isPending} aria-label={t('Annuler le jet demandé')}
                  onClick={() => cancel.mutate(r.id, { onError: fail })}><X /></Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
