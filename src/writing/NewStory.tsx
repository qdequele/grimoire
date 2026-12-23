// "Écrire moi-même": a title, then the writing desk. Also the editable example.
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Feather } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/t'
import { workshop, writingKey } from './api'
import { lastTrain } from './lastTrain'

export function NewStory() {
  const t = useT()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const start = useMutation({
    mutationFn: (example: boolean) => example
      ? workshop('example', { id: crypto.randomUUID(), body: lastTrain(t) })
      : workshop('new', { id: crypto.randomUUID(), title: title.trim(), lang: t.lang, act: t('Premier acte'), scene: t('Ouverture') }),
    onSuccess: (m) => {
      void qc.invalidateQueries({ queryKey: writingKey })
      void navigate(`/write/${m.id}`)
    },
    onError: () => toast.error(t('Impossible de créer le brouillon. Réessaie.')),
  })
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><Feather data-icon="inline-start" /> {t('Écrire moi-même')}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogTitle className="font-heading text-2xl">{t('Nouvelle histoire')}</DialogTitle>
          <DialogDescription>{t('Pars d’un détail inquiétant. Écris la vérité, puis cherche comment tes amis pourraient la découvrir.')}</DialogDescription>
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (title.trim()) start.mutate(false) }}>
            <Input autoFocus value={title} maxLength={140} placeholder={t('Titre de l’enquête')} aria-label={t('Titre de l’enquête')} onChange={(e) => setTitle(e.target.value)} />
            <Button type="submit" disabled={!title.trim() || start.isPending}>{t('Commencer à écrire')}</Button>
          </form>
          <Button variant="ghost" disabled={start.isPending} onClick={() => start.mutate(true)}>{t('Ouvrir un exemple à modifier')}</Button>
        </DialogContent>
      </Dialog>
    </>
  )
}
