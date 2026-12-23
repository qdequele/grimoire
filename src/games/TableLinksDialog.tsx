import { Copy, Link2Off, Plus, QrCode, RefreshCw, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Avatar } from '@/characters/Avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { useT } from '@/i18n/t'
import type { KeeperStory } from '@/preparation/story'
import { Tabs } from '@/theme/Panel'
import type { RollPreset } from './authored'
import { linkUrl, useCreateLink, useGameLinks, useRevokeLink, type TableLink } from './links'
import { MessagesTab, RollsTab } from './TableTalk'

export interface TableMember { id: string; name: string; player?: string; photo?: string | null }

/** QR code on a light ground (phones read dark-on-light best), with the link under it. */
function LinkQr({ link }: { link: TableLink }) {
  const url = linkUrl(link.token)
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="border border-gold/60 bg-[#efe6cf] p-3">
        <QRCodeSVG value={url} size={176} bgColor="#efe6cf" fgColor="#0a0907" marginSize={0} />
      </div>
      <code className="max-w-full font-mono text-[0.7rem] break-all text-muted-foreground">{url}</code>
    </div>
  )
}

function useLinkActions(gameId: string) {
  const t = useT()
  const create = useCreateLink()
  const revoke = useRevokeLink()
  const fail = (e: unknown) => toast.error(t((e as Error).message))
  return {
    busy: create.isPending || revoke.isPending,
    create: (characterId?: string) => create.mutateAsync({ gameId, characterId }).catch(fail),
    revoke: (link: TableLink) => revoke.mutateAsync({ linkId: link.id, gameId }).catch(fail),
    replace: async (link: TableLink) => {
      try {
        await revoke.mutateAsync({ linkId: link.id, gameId })
        await create.mutateAsync({ gameId })
      } catch (e) {
        fail(e)
      }
    },
    copy: async (link: TableLink) => {
      try {
        await navigator.clipboard.writeText(linkUrl(link.token))
        toast.success(t('Lien copié.'))
      } catch {
        toast.error(t('Impossible de copier le lien.'))
      }
    },
  }
}

/** One investigator: their personal link (only their sheet), created on demand. */
function MemberRow({ gameId, member, link }: { gameId: string; member: TableMember; link: TableLink | undefined }) {
  const t = useT()
  const a = useLinkActions(gameId)
  const [shown, setShown] = useState(false)
  return (
    <li className="flex flex-col gap-3 border-t border-border py-2.5 first:border-t-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Avatar name={member.name} photo={member.photo} className="size-7 text-[0.625rem]" />
        <span className="font-heading text-base">{member.name}</span>
        {member.player && <span className="text-sm text-muted-foreground">{member.player}</span>}
        <span className="ml-auto flex gap-1">
          {link ? (
            <>
              <Button size="icon-sm" variant="ghost" aria-pressed={shown} aria-label={t('QR code de {name}', { name: member.name })}
                title={t('QR code')} onClick={() => setShown((v) => !v)}>
                <QrCode />
              </Button>
              <Button size="icon-sm" variant="ghost" aria-label={t('Copier le lien de {name}', { name: member.name })}
                title={t('Copier')} onClick={() => a.copy(link)}>
                <Copy />
              </Button>
              <Button size="icon-sm" variant="ghost" disabled={a.busy} aria-label={t('Révoquer le lien de {name}', { name: member.name })}
                title={t('Révoquer')} onClick={() => a.revoke(link).then(() => setShown(false))}>
                <Link2Off />
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" disabled={a.busy} aria-label={t('Créer le lien de {name}', { name: member.name })}
              onClick={() => a.create(member.id).then(() => setShown(true))}>
              <Plus /> {t('Créer')}
            </Button>
          )}
        </span>
      </div>
      {link && shown && <LinkQr link={link} />}
    </li>
  )
}

type Tab = 'links' | 'messages' | 'rolls'
/** A tab to open on, with the roll a scene proposes. */
export interface TableOpening { tab: Tab; preset?: RollPreset }

/**
 * "Joueurs à la table": the table link and the personal links, private messages, rolls to ask for.
 */
export function TableLinksDialog({ gameId, party, story, opening, onOpenChange }: {
  gameId: string
  party: TableMember[]
  story: KeeperStory | null
  /** Null: closed. */
  opening: TableOpening | null
  onOpenChange: (opening: TableOpening | null) => void
}) {
  const t = useT()
  const tab = opening?.tab ?? 'links'
  return (
    <Dialog open={!!opening} onOpenChange={(open) => !open && onOpenChange(null)}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100svh-2rem)] gap-5 overflow-y-auto border border-gold/50 bg-card p-6 font-serif ring-0 sm:max-w-md"
      >
        <header className="flex flex-col gap-2">
          <DialogTitle className="font-heading text-2xl font-normal">{t('Joueurs à la table')}</DialogTitle>
          <DialogDescription className="sr-only">{t('Liens, messages privés et jets demandés aux joueurs.')}</DialogDescription>
          <DialogClose render={<Button variant="ghost" size="icon-sm" className="absolute top-3 right-3" aria-label={t('Fermer')} />}>
            <X />
          </DialogClose>
        </header>
        <Tabs<Tab>
          choices={[['links', t('Liens')], ['messages', t('Messages')], ['rolls', t('Jets')]]}
          value={tab}
          set={(next) => onOpenChange({ tab: next })}
        />
        {tab === 'links' ? <LinksTab gameId={gameId} party={party} />
          : !party.length ? <p className="text-lg text-muted-foreground italic">{t('Aucun investigateur de ton compte dans cette partie.')}</p>
          : tab === 'messages' ? <MessagesTab gameId={gameId} party={party} story={story} />
          : <RollsTab key={JSON.stringify(opening?.preset ?? null)} gameId={gameId} party={party} preset={opening?.preset} />}
      </DialogContent>
    </Dialog>
  )
}

function LinksTab({ gameId, party }: { gameId: string; party: TableMember[] }) {
  const t = useT()
  const links = useGameLinks(gameId, true)
  const a = useLinkActions(gameId)
  const tableLink = links.data?.find((l) => l.character_id === null)
  const personal = (id: string) => links.data?.find((l) => l.character_id === id)
  return (
    <>
      {links.isError && <Button variant="outline" onClick={() => void links.refetch()}>{t('Réessayer')}</Button>}
      <section className="flex flex-col gap-3">
        <h3 className="eyebrow">{t('Lien de la table')}</h3>
        <p className="text-sm text-muted-foreground">{t('Chacun ouvre ce lien sur son téléphone, puis choisit ou crée son investigateur.')}</p>
        {links.isPending ? (
          <Skeleton className="mx-auto size-52" />
        ) : links.isError ? null : tableLink ? (
          <>
            <LinkQr link={tableLink} />
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => a.copy(tableLink)}><Copy /> {t('Copier')}</Button>
              <Button variant="ghost" disabled={a.busy} onClick={() => a.replace(tableLink)}><RefreshCw /> {t('Révoquer et remplacer')}</Button>
              <Button variant="ghost" disabled={a.busy} onClick={() => void a.revoke(tableLink)}><Link2Off /> {t('Révoquer le lien')}</Button>
            </div>
          </>
        ) : (
          <Button className="self-center" disabled={a.busy} onClick={() => a.create()}><Plus /> {t('Créer le lien de la table')}</Button>
        )}
      </section>
      <section className="flex flex-col gap-1">
        <h3 className="eyebrow">{t('Liens personnels')}</h3>
        <p className="text-sm text-muted-foreground">{t('Un lien par investigateur : il ne montre que sa fiche.')}</p>
        {links.isPending || links.isError ? null : party.length ? (
          <ul className="mt-1 flex flex-col">
            {party.map((m) => <MemberRow key={m.id} gameId={gameId} member={m} link={personal(m.id)} />)}
          </ul>
        ) : (
          <p className="text-sm italic text-muted-foreground">{t('Aucun investigateur de ton compte dans cette partie.')}</p>
        )}
      </section>
    </>
  )
}
