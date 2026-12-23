// The keeper's private messages and roll requests on a player's sheet: a notice above every tab
// while something waits, and the messages already read in the Carnet tab.
import { Dices, MailOpen } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'
import { checkDice } from './dice3d/dice'
import { DiceTray } from './dice3d/DiceTray'
import { meets, useAnswerRequest, useInbox, useReadMessage, type PrivateMessage, type RollRequest } from './inbox'
import { RollResult, useThrow } from './RollResult'
import { effectText, keptTens, netLabel, subjectName, type Roll } from './rolls'

const DIFFICULTY = { 1: 'Réussite', 2: 'Réussite majeure', 5: 'Réussite extrême' } as const

function RequestDialog({ token, characterId, request, onClose }: {
  token: string; characterId: string; request: RollRequest; onClose: () => void
}) {
  const t = useT()
  const answer = useAnswerRequest(token, characterId)
  const throwing = useThrow()
  const [roll, setRoll] = useState<Roll | null>(null)
  const pending = answer.isPending
  const shown = throwing.revealed(roll, pending)
  const dice = pending
    ? checkDice(1 + Math.abs(request.net), null)
    : roll?.kind === 'check' ? checkDice(roll.tens.length, { tens: roll.tens, units: roll.units, kept: keptTens(roll) }) : null
  const cost = roll?.kind === 'check' ? roll.effect : undefined
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="gap-5 rounded-none border border-gold/40 bg-background">
        <DialogTitle className="font-heading text-2xl">{subjectName(t, request.subject)}</DialogTitle>
        <DialogDescription className="font-serif text-base text-foreground/90">
          {request.note || t('Le gardien te demande ce jet.')}
        </DialogDescription>
        <p className="text-center text-sm text-muted-foreground">
          {[request.subject !== 'san' && t('{level} demandée', { level: t(DIFFICULTY[request.difficulty]) }), netLabel(t, request.net)].filter(Boolean).join(' · ')}
        </p>
        {!roll && (
          <Button size="lg" disabled={pending} onClick={() => answer.mutate(request.id, { onSuccess: (r) => { setRoll(r); throwing.received(r) } })}>
            <Dices data-icon="inline-start" />
            {t('Lancer 1D100')}
          </Button>
        )}
        {dice && <DiceTray dice={dice} throwKey={pending ? null : throwing.fresh} onSettled={throwing.onSettled} />}
        {shown && roll && (
          <>
            <RollResult roll={roll} />
            {request.subject !== 'san' && request.difficulty > 1 && (
              <p className={cn('text-center font-serif text-lg', meets(roll, request.difficulty) ? 'text-gold' : 'text-destructive')}>
                {meets(roll, request.difficulty) ? t('C’est assez.') : t('Ce n’est pas assez.')}
              </p>
            )}
            {cost && <p className={cn('text-center font-mono text-sm', cost.delta < 0 && 'text-destructive')}>{effectText(t, cost)}</p>}
            <Button variant="outline" onClick={onClose}>{t('Fermer')}</Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function MessageDialog({ message, onClose }: { message: PrivateMessage; onClose: () => void }) {
  const t = useT()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85svh] gap-4 overflow-y-auto rounded-none border border-gold/40 bg-background">
        <p className="eyebrow">{t('Pour toi seul')}</p>
        <DialogTitle className="font-heading text-2xl wrap-anywhere">{message.title}</DialogTitle>
        <DialogDescription className="font-serif text-lg whitespace-pre-wrap text-foreground wrap-anywhere">{message.body}</DialogDescription>
      </DialogContent>
    </Dialog>
  )
}

/** What waits for this player: rolls asked, unread messages. Nothing when all is done. */
export function InboxNotice({ token, characterId, className }: { token: string; characterId: string; className?: string }) {
  const t = useT()
  const box = useInbox(token, characterId).data
  const read = useReadMessage(token, characterId)
  // Kept while open: an answered request leaves the inbox before its result has been read.
  const [rolling, setRolling] = useState<RollRequest | null>(null)
  const [reading, setReading] = useState<PrivateMessage | null>(null)
  const unread = box?.messages.filter((m) => !m.read) ?? []
  const requests = box?.requests ?? []
  return (
    <>
      {(requests.length > 0 || unread.length > 0) && (
        <section aria-label={t('Du gardien')} aria-live="polite" className={cn('flex flex-col gap-2 border border-gold bg-gold/10 p-3', className)}>
          <h2 className="eyebrow">{t('Du gardien')}</h2>
          {requests.map((q) => (
            <Button key={q.id} className="h-auto min-h-11 justify-start text-left whitespace-normal" onClick={() => setRolling(q)}>
              <Dices data-icon="inline-start" />
              {t('Jet demandé : {subject}', { subject: subjectName(t, q.subject) })}
            </Button>
          ))}
          {unread.map((m) => (
            <Button key={m.id} variant="outline" className="h-auto min-h-11 justify-start text-left whitespace-normal" onClick={() => { setReading(m); read.mutate(m.id) }}>
              <MailOpen data-icon="inline-start" />
              {t('Message : {title}', { title: m.title })}
            </Button>
          ))}
        </section>
      )}
      {rolling && <RequestDialog key={rolling.id} token={token} characterId={characterId} request={rolling} onClose={() => setRolling(null)} />}
      {reading && <MessageDialog message={reading} onClose={() => setReading(null)} />}
    </>
  )
}

/** Carnet tab: the messages already read, to find them again. */
export function OldMessages({ token, characterId }: { token: string; characterId: string }) {
  const t = useT()
  const read = useInbox(token, characterId).data?.messages.filter((m) => m.read) ?? []
  if (!read.length) return null
  return (
    <section className="flex flex-col gap-2">
      <h2 className="eyebrow">{t('Messages du gardien')}</h2>
      {read.map((m) => (
        <details key={m.id} className="border-l-2 border-gold/50 bg-card px-3 py-2">
          <summary className="cursor-pointer font-serif text-lg wrap-anywhere">{m.title}</summary>
          <p className="pt-2 font-serif text-lg whitespace-pre-wrap wrap-anywhere">{m.body}</p>
        </details>
      ))}
    </section>
  )
}
