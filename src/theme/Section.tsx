import { NewStory } from '@/writing/NewStory'
import { Plus, Sparkles, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Link, NavLink, Outlet, useLocation, useOutletContext, useParams } from 'react-router'
import { useT } from '@/i18n/t'
import { cn } from '@/lib/utils'

export interface SectionTab {
  to: string
  label: string
  /** Match only this exact path (for the section's first tab). */
  end?: boolean
}

/** A main-menu section (Histoires, Investigateurs): its title, its tabs, then the tab's page. */
export function Section({ title, tabs }: { title: string; tabs: SectionTab[] }) {
  const t = useT()
  const location = useLocation()
  const last = useOutletContext<Record<string, string>>()
  const { id } = useParams()
  const stories = title === 'Histoires'
  return (
    <section className="flex flex-col gap-8">
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {id ? <p className="eyebrow">{t(title)}</p> : <h1 className="font-heading text-4xl">{t(title)}</h1>}
          {stories && ['/stories', '/stories/mine'].includes(location.pathname) && (
            <Dialog key={location.pathname}>
              <DialogTrigger render={<Button />}><Plus />{t('Nouvelle histoire')}</DialogTrigger>
              <DialogContent>
                <DialogTitle>{t('Nouvelle histoire')}</DialogTitle>
                <NewStory />
                {[
                  { to: '/stories/create', label: t('Générer avec l’IA'), icon: Sparkles },
                  { to: '/stories/import', label: t('Importer une histoire'), icon: Upload },
                ].map(({ to, label, icon: Icon }) => (
                  <Link key={to} to={to} className="flex items-center gap-3 border border-gold/30 p-4 hover:border-gold hover:text-gold">
                    <Icon className="size-5 text-gold" />{label}
                  </Link>
                ))}
              </DialogContent>
            </Dialog>
          )}
        </div>
        <nav aria-label={t(title)} className="flex flex-wrap gap-1 border-b border-border">
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={last[tab.to] ?? tab.to}
              end={tab.end}
              className={({ isActive }) =>
                cn(
                  '-mb-px border-b-2 border-transparent px-2 py-2 text-xs font-semibold tracking-wide sm:px-3 sm:tracking-[0.14em] whitespace-nowrap text-muted-foreground uppercase hover:text-gold',
                  (isActive || (id && tab.to === '/characters/mine')) && 'border-gold text-gold',
                )
              }
            >
              {t(tab.label)}
            </NavLink>
          ))}
        </nav>
      </header>
      <Outlet />
    </section>
  )
}
