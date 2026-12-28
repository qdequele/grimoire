import { publicAction } from '@/lib/analytics'
import { Maximize2 } from 'lucide-react'
import { useState } from 'react'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'

// 1440 × 820 captures of play.html with a fictional harbour scene and three pregens.
// Focus the read-aloud passage and the party without loading another image or a game.
export function KeeperPreview() {
  const t = useT()
  const [focus, setFocus] = useState(0)
  const src = `/landing/keeper-${t.lang}.webp`
  const views = [
    { id: 'all', label: t('Aperçu'), crop: '' },
    { id: 'scene', label: t('Scène en cours'), crop: 'origin-top-left -translate-x-[33%] -translate-y-[62%] scale-[1.87]' },
    { id: 'party', label: t('Investigateurs'), crop: 'origin-top-left -translate-x-[258%] -translate-y-[30%] scale-[3.6]' },
  ]
  const title = t('Écran du gardien')
  const alt = t('Le vieux port avec le texte à lire, le test pour trouver la clé et les fiches des trois investigateurs.')

  return (
    <figure className="flex min-w-0 flex-col gap-3">
      <Dialog onOpenChange={(open) => { if (open) publicAction('keeper_preview') }}>
        <DialogTrigger className="group relative cursor-zoom-in border border-gold/60 bg-card p-1.5 hover:border-gold" aria-label={t('Agrandir l’écran du gardien')}>
          <span className="block overflow-hidden">
            <img src={src} width={1440} height={820} fetchPriority="high" alt={alt}
              className={cn('w-full motion-safe:transition-transform motion-safe:duration-500', views[focus].crop)} />
          </span>
          <span className="absolute right-2 bottom-2 border border-gold/40 bg-background p-2 text-gold group-hover:border-gold">
            <Maximize2 size={16} aria-hidden="true" />
          </span>
        </DialogTrigger>
        <DialogContent className="max-w-[96vw] gap-2 p-3 sm:max-w-[min(96vw,1480px)]">
          <DialogTitle className="text-gold">{title}</DialogTitle>
          <div className="max-h-[80dvh] overflow-auto" tabIndex={0}
            ref={(el) => {
              if (el) el.scrollLeft = el.scrollWidth * [0, 0.18, 0.72][focus]
            }}>
            <img src={src} alt={alt} width={1440} height={820} className="mx-auto w-full min-w-[1100px]" />
          </div>
        </DialogContent>
      </Dialog>
      <figcaption className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span className="text-xs tracking-[0.14em] text-muted-foreground uppercase">{title}</span>
        <span role="group" aria-label={title} className="flex flex-wrap gap-3">
          {views.map(({ id, label }, index) => (
            <button type="button" key={id} aria-pressed={focus === index} onClick={() => setFocus(index)}
              className="py-1 text-sm text-muted-foreground hover:text-gold aria-pressed:text-gold aria-pressed:underline aria-pressed:underline-offset-4">
              {label}
            </button>
          ))}
        </span>
      </figcaption>
    </figure>
  )
}
