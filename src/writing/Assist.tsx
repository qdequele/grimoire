import { useContext, useEffect, useRef, useState } from 'react'
import { Dialog, DialogTitle, DialogContent, DialogDescription } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { useT } from '@/i18n/t'
import { track } from '@/lib/analytics'
import { supabase } from '@/lib/supabase'
import { excerptFrom, SavedDraft } from './excerpt'
import { workshop } from './api'

type Suggestion = { text: string; reason: string }
export function Assist({
  value,
  set,
  selection,
}: {
  value: string
  set: (v: string) => void
  selection: () => HTMLTextAreaElement | null
}) {
  const t = useT()
  const draft = useContext(SavedDraft)
  const [picked, pick] = useState<ReturnType<typeof excerptFrom> & { base: string; version: number }>()
  const [job, choose] = useState('revise')
  const [offer, show] = useState<Suggestion>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const stale = !draft || picked?.base !== value || picked?.version !== draft.version
  const finish = () => {
    abort.current?.abort()
    wait(false)
    show(undefined)
    pick(undefined)
    warn('')
  }
  async function send() {
    if (!picked || stale) return
    const controller = new AbortController()
    abort.current = controller
    wait(true)
    warn('')
    try {
      const { data, error } = await supabase.functions.invoke<Suggestion>('writing-assist', {
        signal: controller.signal,
        body: { job, excerpt: picked.text, lang: t.lang, consent: true },
      })
      if (controller.signal.aborted) return
      if (error || !data?.text)
        warn(
          error?.context?.status === 429
            ? t('Limite de suggestions atteinte.')
            : t('Suggestion indisponible. Ton texte est intact.'),
        )
      else show(data)
    } catch {
      if (!controller.signal.aborted) warn(t('Suggestion indisponible. Ton texte est intact.'))
    } finally {
      if (!controller.signal.aborted) wait(false)
    }
  }
  async function accept() {
    if (stale || !offer || !picked || !draft) return
    wait(true)
    const controller = new AbortController()
    abort.current = controller
    const latest = await workshop('get', { id: draft.id }).catch(() => null)
    if (controller.signal.aborted) return
    wait(false)
    if (latest?.version !== picked.version) {
      warn(t('Le brouillon a changé. Recharge-le avant de réessayer.'))
      return
    }
    set(value.slice(0, picked.start) + offer.text + value.slice(picked.end))
    track('writing_assist_accepted', { job })
    finish()
  }
  if (!value.trim() || import.meta.env.VITE_WRITING_ASSIST_ENABLED === 'false') return null
  return (
    <>
      <button
        className="mt-1 cursor-pointer text-xs text-muted-foreground underline-offset-4 hover:underline disabled:opacity-50"
        type="button"
        disabled={!draft}
        onClick={() => {
          const el = selection()
          if (el && draft)
            pick({
              ...excerptFrom(value, el.selectionStart, el.selectionEnd),
              version: draft.version,
              base: value,
            })
        }}
      >
        {t('Revoir un extrait avec l’IA')}
      </button>
      <Dialog
        open={!!picked}
        onOpenChange={(open) => {
          if (!open) finish()
        }}
      >
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
          <DialogTitle>{t('Un second regard')}</DialogTitle>
          <DialogDescription>
            {t(
              'Seul l’extrait ci-dessous sera transmis à Anthropic, avec la consigne et la langue. En l’envoyant, tu confirmes avoir le droit de le partager. Un essai compte dans ton quota d’idées.',
            )}
          </DialogDescription>
          <NativeSelect
            className="w-full"
            disabled={busy || !!offer}
            value={job}
            onChange={(e) => choose(e.target.value)}
            aria-label={t('Consigne')}
          >
            <option value="revise">{t('Clarifier le passage')}</option>
            <option value="fallback">{t('Trouver une piste de secours')}</option>
            <option value="motive">{t('Préciser le mobile')}</option>
            <option value="consistency">{t('Vérifier la cohérence')}</option>
            <option value="handout">{t('Rédiger un document')}</option>
          </NativeSelect>
          <div className="grid gap-3 font-serif text-lg whitespace-pre-wrap wrap-anywhere">
            <div className="border-l-2 border-muted-foreground pl-3">{picked?.text}</div>
            {offer && (
              <>
                <div className="border-l-2 border-gold pl-3">{offer.text}</div>
                <p className="text-sm">{offer.reason}</p>
              </>
            )}
          </div>
          {picked && picked.text.length > 4000 && (
            <p>{t('Sélectionne au plus 4 000 caractères dans le champ.')}</p>
          )}
          {error && <p role="alert">{error}</p>}
          {offer ? (
            <Button disabled={busy || stale || !!error} onClick={accept}>
              {t('Remplacer la sélection')}
            </Button>
          ) : (
            <Button disabled={busy || stale || !picked?.text.trim() || picked.text.length > 4000} onClick={send}>
              {busy ? t('Recherche en cours…') : t('Autoriser et envoyer cet extrait')}
            </Button>
          )}
          <Button variant="outline" onClick={finish}>
            {t('Annuler')}
          </Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
