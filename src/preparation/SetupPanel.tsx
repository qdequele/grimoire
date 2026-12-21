import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Progress } from '@/components/ui/progress'
import { useT, type T } from '@/i18n/t'
import { Notes } from './Briefing'
import { suggestParty, type Draft, type Mode } from './model'
import { Choices, SetupQuestions } from './SetupQuestions'
import type { KeeperStory } from './story'
import type { Edit } from './useDraftEditor'

export function ModePicker({ value, change }: { value: Mode; change: (mode: Mode) => void }) {
  const t = useT()
  return (
    <div className="space-y-2">
      <Choices<Mode> title={t('Aide pendant la partie')} value={value} onChange={change}
        options={[['guided', t('Guidé')], ['standard', t('Standard')], ['expert', t('Expert')]]} />
      <p className="text-sm text-muted-foreground">
        {value === 'guided' ? t('Des conseils pour mener la scène et relancer l’enquête.')
          : value === 'standard' ? t('Les repères de la scène, avec de l’aide à la demande.')
            : t('Accès direct à la recherche. Les conseils restent disponibles.')}
      </p>
    </div>
  )
}

function venueTip(t: T, venue: Draft['settings']['venue']) {
  if (venue === 'online') return t('Dans « Séance », ouvre l’accueil et copie l’invitation dans ton appel vocal. Partage uniquement l’écran d’ambiance.')
  if (venue === 'hybrid') return t('Dans « Séance », ouvre l’accueil. Affiche le QR code sur place et envoie l’invitation aux autres. Garde un seul haut-parleur dans la pièce.')
  return t('Dans « Séance », ouvre l’accueil pour afficher le QR code et approuver chaque place. Les joueurs peuvent aussi garder leurs dés et leurs fiches papier.')
}

interface Props { draft: Draft; edit: Edit; story: KeeperStory }

function AdjustTable({ draft, edit, story }: Props) {
  const t = useT()
  const [settings, setSettings] = useState(draft.settings)
  const [open, setOpen] = useState(false)
  const smaller = settings.players < draft.party.length
  function save() {
    edit({
      settings,
      party: suggestParty(story, settings.players, draft.party),
      checked: draft.checked.filter((key) => key !== 'party' || settings.players === draft.party.length),
      ...(settings.experience !== draft.settings.experience && {
        mode: settings.experience === 'first' ? 'guided' : settings.experience === 'experienced' ? 'expert' : 'standard',
      }),
    })
    setOpen(false)
  }
  return (
    <Dialog open={open} onOpenChange={(value) => { setOpen(value); setSettings(draft.settings) }}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>{t('Modifier la table')}</DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogTitle className="text-2xl">{t('Modifier la table')}</DialogTitle>
        <DialogDescription>{t('Tu conserves cette histoire et tes notes.')}</DialogDescription>
        <SetupQuestions settings={settings} change={(patch) => setSettings({ ...settings, ...patch })} />
        {smaller && <p className="text-gold">{t('Les dernières places seront retirées de cette préparation. Les fiches existantes seront conservées.')}</p>}
        <Button onClick={save}>{t('Enregistrer')}</Button>
      </DialogContent>
    </Dialog>
  )
}

export function SetupPanel({ story, draft, edit }: Props) {
  const t = useT()
  const { checked, settings } = draft
  const list = [
    ['comfort', t('Parler des thèmes sensibles et convenir d’un signal de pause')],
    ['opening', t('Préparer la première scène')],
    ['clues', t('Repérer les indices et une piste de secours')],
    ['party', t('Vérifier l’équipe')],
    ['practice', t('Répéter une scène')],
  ]
  const count = list.filter(([key]) => checked.includes(key)).length
  return (
    <aside tabIndex={-1} id="preflight" className="flex min-w-0 scroll-mt-32 flex-col gap-6 border-t border-gold/40 pt-5 print:hidden lg:border-t-0 lg:border-l lg:pt-0 lg:pl-7">
      <div className="space-y-3">
        <h2 className="eyebrow">{t('Avant de jouer')} · {count} / {list.length}</h2>
        <Progress value={100 * count / list.length} aria-label={t('Préparation')} />
        {list.map(([key, text]) => (
          <label key={key} className="flex cursor-pointer items-start gap-3 text-sm leading-5">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-gold" checked={checked.includes(key)}
              onChange={(e) => edit({ checked: e.target.checked ? [...checked, key] : checked.filter((k) => k !== key) })} />
            <span>{text}</span>
          </label>
        ))}
        <p className="text-sm leading-relaxed text-muted-foreground">
          <strong>{t('Thèmes sensibles')}</strong> · {story.meta.contentWarnings.join(', ') || t('À vérifier avec le groupe.')}
        </p>
      </div>
      {draft.mode === 'guided' && (
        <details className="space-y-3 text-sm leading-relaxed">
          <summary className="cursor-pointer text-gold">{t('Comment mener ma première scène ?')}</summary>
          <ol className="list-decimal space-y-2 pl-4 marker:text-gold">
            <li>{t('Demande aux joueurs de se présenter dans leur rôle. Lis l’ouverture, puis pose une question simple. « Que faites-vous ? »')}</li>
            <li>{t('Écoute leur idée. Si elle est réalisable sans risque, décris le résultat. Sinon, explique le risque avant de demander un jet.')}</li>
            <li>{t('Si le jet échoue, laisse un indice accessible. Fais payer le temps perdu ou attire une attention indésirable.')}</li>
          </ol>
          <p>{t('En jeu, ouvre le Guide avec Ctrl ou ⌘ et K. Tu y retrouveras tes notes et les conseils « Je bloque ».')}</p>
        </details>
      )}
      <Notes label={t('Mes notes privées')} noteKey="general" draft={draft} edit={edit} />
      <ModePicker value={draft.mode} change={(mode) => edit({ mode })} />
      <div className="space-y-3 border-t border-border pt-5">
        <h3 className="eyebrow">{t('À ta table')} · {settings.hours ? t('{n} h', { n: settings.hours }) : t('Plusieurs soirées')}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{venueTip(t, settings.venue)}</p>
        <AdjustTable story={story} draft={draft} edit={edit} />
      </div>
    </aside>
  )
}
