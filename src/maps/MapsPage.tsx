import { Plus, Save, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { tMsg, useT } from '@/i18n/t'
import { functionErrorMessage } from '@/lib/functions'
import { useLang } from '@/settings/lang'
import { useComposeMap } from './api'
import { MapEditor } from './editor/MapEditor'
import { MAP_KIND_LABEL } from './editor/labels'
import type { Original } from '@/lib/creations'
import { useMapCollection } from './collection'
import { emptyMap, MAP_KINDS, type MapDoc, type MapKind } from './kit/model.ts'

// Ressources → Plans (/resources/maps): the map editor, plus "describe the place and Grimoire draws it".

const DESCRIPTION_MAX = 1500

function Describe({ load }: { load: (doc: MapDoc) => void }) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState<MapKind | ''>('')
  const compose = useComposeMap()

  async function go() {
    try {
      const { map, problems } = await compose.mutateAsync({ description: description.trim(), kind: kind || undefined, lang })
      load(map)
      if (problems.length) toast(t('Plan dessiné. Quelques détails ont été corrigés : vérifie les portes et les objets.'))
      else toast.success(t('Plan dessiné. Retouche-le à ta guise.'))
    } catch (e) {
      toast.error(tMsg(t, await functionErrorMessage(e, 'Plan impossible. Réessaie.')))
    }
  }

  return (
    <section className="flex flex-col gap-3 border border-gold/40 bg-card p-4" aria-labelledby="describe-map">
      <h2 id="describe-map" className="flex items-center gap-2 font-heading text-2xl"><Sparkles className="size-5 text-gold" /> {t('Décris le lieu, Grimoire dessine le plan')}</h2>
      <p className="font-serif text-muted-foreground">
        {t('Quelques phrases suffisent : le genre de lieu, ses pièces ou ses parties, ce qu’on y trouve, et ce qui doit rester secret. Le plan s’ouvre ensuite ici pour être retouché.')}
      </p>
      <Textarea
        value={description}
        maxLength={DESCRIPTION_MAX}
        rows={4}
        onChange={(e) => setDescription(e.target.value)}
        placeholder={t('Ex. : le presbytère d’un village, un rez-de-chaussée avec cuisine, salon, bureau du curé et une petite chapelle ; une trappe secrète sous le tapis du bureau.')}
        aria-label={t('Description du lieu')}
      />
      <div className="flex flex-wrap items-center gap-3">
        <NativeSelect value={kind} onChange={(e) => setKind(e.target.value as MapKind | '')} aria-label={t('Type de lieu')}>
          <NativeSelectOption value="">{t('Type de lieu : au choix de l’IA')}</NativeSelectOption>
          {MAP_KINDS.map((k) => (
            <NativeSelectOption key={k} value={k}>{t(MAP_KIND_LABEL[k])}</NativeSelectOption>
          ))}
        </NativeSelect>
        <Button onClick={go} disabled={compose.isPending || description.trim().length < 10}>
          {compose.isPending ? <Spinner /> : <Sparkles />} {compose.isPending ? t('Dessin du plan… (jusqu’à une minute)') : t('Dessiner le plan')}
        </Button>
        <span className="text-xs text-muted-foreground">{description.length}/{DESCRIPTION_MAX}</span>
      </div>
    </section>
  )
}

export function MapsPage() {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const { entries, change, error, storageKey } = useMapCollection()
  const [active, select] = useState<Original<MapDoc>>()
  const [removing, confirm] = useState(false)

  function save(doc: MapDoc, original?: Original<MapDoc>) {
    const body = { ...doc, title: doc.title.trim() }
    change.mutate({ body, original }, {
      onSuccess: row => {
        select({ ...row, body })
        confirm(false)
        toast.success(t('Plan enregistré.'))
      },
    })
  }
  return (
    <MapEditor lang={lang} storageKey={storageKey} legacyStorageKey="grimoire-map-app" header={(load, doc) => (
      <div className="space-y-4 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto font-heading text-2xl">{t('Mes plans')}</h2>
          <Button variant="outline" disabled={change.isPending} onClick={() => {
            select(undefined)
            confirm(false)
            load(emptyMap(doc.kind))
          }}><Plus />{t('Créer un plan')}</Button>
          <Button disabled={!doc.title.trim() || change.isPending} onClick={() => save(doc, active)}>
            <Save />{active ? t('Enregistrer les modifications') : t('Ajouter à mes plans')}
          </Button>
        </div>
        {!!entries.length && (
          <div className="flex flex-wrap gap-2">
            {entries.map(row => (
              <Button key={row.id} variant="outline" aria-pressed={row.id === active?.id}
                className="max-w-full aria-pressed:border-gold aria-pressed:text-gold"
                disabled={change.isPending} onClick={() => {
                  confirm(false)
                  select(row)
                  load(row.body)
                }}>
                <span className="truncate">{row.body.title}</span>
                <span className="text-xs opacity-70">{row.body.cols} × {row.body.rows}</span>
              </Button>
            ))}
          </div>
        )}
        {!doc.title.trim() && <p className="text-sm text-gold">{t('Donne un titre au plan pour l’enregistrer.')}</p>}
        {active && <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="mr-auto wrap-anywhere">{active.body.title}</span>
          <Button variant="ghost" disabled={!doc.title.trim() || change.isPending} onClick={() => save(doc)}>
            {t('Enregistrer une copie')}
          </Button>
          {removing ? <>
            <Button variant="destructive" disabled={change.isPending} onClick={() =>
              change.mutate({ remove: active }, { onSuccess: () => { select(undefined); confirm(false) } })
            }>{t('Confirmer la suppression')}</Button>
            <Button variant="ghost" onClick={() => confirm(false)}>{t('Annuler')}</Button>
          </> : <Button variant="ghost" onClick={() => confirm(true)}>{t('Supprimer')}</Button>}
        </div>}
        {(error || change.error) && <p role="alert">{t('Collection indisponible ou modifiée. Recharge avant de réessayer.')}</p>}
        <details>
          <summary className="cursor-pointer text-sm text-gold">{t('Générer avec l’IA')}</summary>
          <Describe load={load} />
        </details>
      </div>
    )} />
  )
}
