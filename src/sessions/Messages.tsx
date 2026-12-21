import { Picture } from './Picture'
import { Handout } from '@/writing/Handout'
import { packFolder, type PackRow } from '@/stories/packStorage'
import { supabase } from '@/lib/supabase'
import { useEffect, useState } from 'react'
import { Eye, MailOpen, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '@/i18n/t'
import type { KeeperStory } from '@/preparation/story'
import type { Room } from './api'
import { Section } from './Common'
import type { Delivery } from './model'

type Materials = {
  pack?: PackRow
  story?: KeeperStory
  draft?: import('@/preparation/model').Draft
  party?: Array<{ characterId: string }>
}

function Compose({ room, story, draft, party, pack }: { room: Room } & Materials) {
  const t = useT()
  const [recipient, to] = useState('')
  const [title, name] = useState('')
  const [body, write] = useState('')
  const [kind, choose] = useState<Delivery['kind']>('evidence')
  const [preview, show] = useState(false)
  const [template, present] = useState<Delivery['template']>()
  const [doc, attach] = useState('')
  const [alt, describe] = useState('')
  const [image, src] = useState<string>()
  const [broken, warn] = useState(false)
  const asset = story?.handouts.find((h) => h.id === doc)?.image
  const path = asset && pack?.pack_files.includes(asset) ? packFolder(pack) + '/' + asset : undefined
  useEffect(() => {
    if (!path) return
    let current: string | undefined
    let active = true
    void supabase.storage
      .from('story-packs')
      .download(path)
      .then(({ data }) => {
        if (!active) return
        if (!data) {
          warn(true)
          return
        }
        current = URL.createObjectURL(data)
        src(current)
      })
    return () => {
      active = false
      if (current) URL.revokeObjectURL(current)
    }
  }, [path])
  const clearImage = () => {
    attach('')
    src(undefined)
    describe('')
    warn(false)
  }
  const clear = () => {
    clearImage()
    present(undefined)
  }
  const seats = room.session.seats?.filter((s) => s.status === 'active') ?? []
  const seat = seats.find((s) => s.id === recipient)
  const group = recipient === 'all'
  const destination = group ? t('Toute la table') : seat?.name
  const types = {
    evidence: t('Pièce à conviction'),
    whisper: t('Aparté'),
    vision: t('Hallucination'),
    role: t('Secret personnel'),
    fact: t('Fait établi'),
  }
  async function send() {
    if (!destination || !preview) return
    const sent = await room.act(doc ? 'picture' : 'send', {
      title,
      body,
      template,
      kind,
      document: doc || undefined,
      alt,
      recipient: seat?.id ?? null,
      confirmGroup: group,
    })
    if (sent) {
      clear()
      show(false)
      write('')
      name('')
      to('')
    }
  }
  return (
    <Section title={t('Remettre un indice')}>
      {preview ? (
        <>
          <div className="space-y-2 border border-gold/40 bg-gold/5 p-4">
            <p className="eyebrow">
              {t('Destinataire')} · {destination ?? t('Place indisponible')}
            </p>
            <Handout title={title} body={body} template={template} />
            {image && (
              <figure>
                <img alt={alt} src={image} className="max-h-64 object-contain" />
                <figcaption>{alt}</figcaption>
              </figure>
            )}
          </div>
          <p className="text-sm">{t('Les destinataires peuvent conserver une copie après le retrait.')}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={send} disabled={!destination || room.busy}>
              <Send />
              {group ? t('Envoyer à tout le monde') : t('Envoyer en privé')}
            </Button>
            <Button variant="outline" onClick={() => show(false)}>
              {t('Modifier')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <label className="block">
            {t('Destinataire')}
            <NativeSelect className="w-full" value={recipient} onChange={(e) => to(e.target.value)}>
              <option value="">{t('Choisir qui peut lire')}</option>
              {seats.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · {s.nickname}
                </option>
              ))}
              <option value="all">{t('Toute la table')}</option>
            </NativeSelect>
          </label>
          <NativeSelect
            className="w-full"
            aria-label={t('Type de message')}
            value={kind}
            onChange={(e) => {
              clear()
              choose(e.target.value as Delivery['kind'])
            }}
          >
            {Object.entries(types).map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </NativeSelect>
          {!!story?.handouts.length && (
            <NativeSelect
              className="w-full"
              aria-label={t('Documents')}
              value=""
              onChange={(e) => {
                const card = story.handouts.find((h) => h.id === e.target.value)
                clear()
                if (card) {
                  present(story.investigation?.props.find((prop) => prop.handout === card.id)?.style)
                  name(card.title.slice(0, 150))
                  write((card.text ?? '').slice(0, 20000))
                  choose('evidence')
                }
              }}
            >
              <option value="">{t('Reprendre le texte d’un document…')}</option>
              {story.handouts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.title}
                </option>
              ))}
            </NativeSelect>
          )}
          {!!story?.investigation?.roles.length && (
            <NativeSelect
              className="w-full"
              aria-label={t('Secret personnel')}
              value=""
              onChange={(e) => {
                const role = story.investigation?.roles.find((r) => r.id === e.target.value)
                if (!role) return
                clear()
                const index = draft?.party.findIndex((key) => key === draft.roles?.[role.id])
                const bound = party?.[index ?? -1]?.characterId
                to(seats.find((a) => a.character === bound)?.id ?? '')
                name(role.title.slice(0, 150))
                write([role.connection, role.secret, role.goal].filter(Boolean).join('\n\n').slice(0, 20000))
                choose('role')
              }}
            >
              <option value="">{t('Préparer un secret personnel…')}</option>
              {story.investigation.roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </NativeSelect>
          )}
          {kind === 'evidence' && story?.handouts.some((h) => h.image) && (
            <NativeSelect
              className="w-full"
              aria-label={t('Image à joindre')}
              value={doc}
              onChange={(e) => {
                clearImage()
                attach(e.target.value)
              }}
            >
              <option value="">{t('Sans image')}</option>
              {story.handouts
                .filter(
                  (h) => h.image && pack?.pack_files.includes(h.image) && /\.(png|jpe?g|webp)$/i.test(h.image),
                )
                .map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title}
                  </option>
                ))}
            </NativeSelect>
          )}
          {doc && (
            <label className="block text-sm">
              {t('Description de l’image')}
              <Input value={alt} onChange={(e) => describe(e.target.value)} maxLength={320} />
            </label>
          )}
          {broken && <p role="alert">{t('Image indisponible.')}</p>}
          <Input
            value={title}
            aria-label={t('Titre du message')}
            placeholder={t('Titre du message')}
            maxLength={150}
            onChange={(e) => name(e.target.value)}
          />
          <Textarea
            value={body}
            className="min-h-36"
            aria-label={t('Texte à montrer')}
            placeholder={t('Texte à montrer')}
            maxLength={20000}
            onChange={(e) => write(e.target.value)}
          />
          <Button
            disabled={
              !title.trim() ||
              !body.trim() ||
              !destination ||
              (group && kind === 'role') ||
              (!!doc && (!alt.trim() || !image))
            }
            onClick={() => show(true)}
          >
            <Eye />
            {t('Vérifier avant l’envoi')}
          </Button>
        </>
      )}
    </Section>
  )
}

export function Messages(room: Room & Materials & { quiet?: boolean }) {
  const t = useT()
  const { session: s, keeper, act, busy } = room
  const list = (s.cards ?? []).filter((c) => !room.quiet || !c.read.includes(s.me!.id))
  const [confirm, set] = useState<string>()
  if (room.quiet && !list.length) return null
  return (
    <div className={keeper ? 'grid gap-7 md:grid-cols-2' : 'space-y-4'}>
      {keeper && <Compose room={room} story={room.story} draft={room.draft} party={room.party} pack={room.pack} />}
      <Section title={keeper ? t('Envois') : t('Boîte de réception')}>
        {!list.length && !s.documents?.length && (
          <p className="text-muted-foreground">{t('Aucun message pour le moment.')}</p>
        )}
        {!room.quiet &&
          s.documents?.map((doc) => (
            <article key={doc.id} className="space-y-2 border-b border-gold/25 pb-4">
              <p className="eyebrow">{t('Toute la table')}</p>
              <h4 className="font-heading text-xl">{doc.title}</h4>
              <p className="font-serif text-lg whitespace-pre-wrap">{doc.text}</p>
            </article>
          ))}
        {list.map((c) => (
          <article key={c.id} className="space-y-2 border-b border-gold/25 pb-4">
            <p className="eyebrow">
              {c.recipient
                ? (s.seats?.find((a) => a.id === c.recipient)?.name ?? t('Privé'))
                : t('Toute la table')}
            </p>
            <Handout title={c.title} body={c.body} template={c.template} />
            {s.pictures?.[c.id] && <Picture card={c.id} identity={room.identity} alt={s.pictures[c.id]} />}
            {keeper ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                <span>{t('Lu par {n}', { n: c.read.length })}</span>
                {confirm === c.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={() => act('withdraw', { card: c.id })}
                    >
                      {t('Confirmer le retrait')}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => set(undefined)}>
                      {t('Annuler')}
                    </Button>
                  </>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => set(c.id)}>
                    {t('Retirer')}
                  </Button>
                )}
              </div>
            ) : (
              !c.read.includes(s.me!.id) && (
                <Button
                  variant="outline"
                  className="min-h-11"
                  onClick={() => act('read', { card: c.id })}
                  disabled={busy}
                >
                  <MailOpen />
                  {t('Marquer comme lu')}
                </Button>
              )
            )}
          </article>
        ))}
      </Section>
    </div>
  )
}
