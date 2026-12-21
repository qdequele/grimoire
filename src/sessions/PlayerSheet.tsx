import { targetFor } from '@/engine/dice'
import { skillName, useT } from '@/i18n/t'
import { CHARACTERISTICS, CHARACTERISTIC_INFO } from '@/rules/d100'
import type { Session } from './model'

function Targets({ label, rows }: { label: string; rows: Array<[string, number]> }) {
  const t = useT()
  if (!rows.length) return null
  return (
    <section className="space-y-2 border-t border-gold/40 pt-4">
      <h3 className="font-heading text-2xl">{label}</h3>
      <table aria-label={label} className="w-full table-fixed text-right">
        <thead className="text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-[39%]">
              <span className="sr-only">{label}</span>
            </th>
            {[t('Normale'), t('Majeure'), t('Extrême')].map((name) => (
              <th key={name} scope="col" className="py-2 font-medium">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, value], i) => (
            <tr key={name + i} className="border-t border-gold/15">
              <th scope="row" className="py-2 text-left font-medium">
                {name}
              </th>
              {([1, 2, 5] as const).map((difficulty) => (
                <td
                  key={difficulty}
                  className={difficulty === 1 ? 'font-mono font-semibold text-gold' : 'font-mono tabular-nums'}
                >
                  {targetFor(value, difficulty) || '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function PlayerSheet({ sheet }: { sheet: NonNullable<Session['sheet']> }) {
  const t = useT()
  const characteristics = Object.entries(sheet.characteristics ?? {}).map(([id, value]): [string, number] => {
    const code = CHARACTERISTICS.find((c) => c === id)
    return [code ? t(CHARACTERISTIC_INFO[code].name) : id, value]
  })
  const skills = Object.entries(sheet.skills ?? {})
    .map(([key, value]): [string, number] => {
      const [id, ...specialty] = key.split(':')
      return [skillName(t, id, specialty.join(':')), value]
    })
    .sort(([a], [b]) => a.localeCompare(b, t.lang))
  return (
    <>
      {sheet.occupation && <p className="text-sm text-gold">{t(sheet.occupation)}</p>}
      <p className="text-sm text-muted-foreground">
        {t('Avec tes dés, fais ce score ou moins au d100. Un tiret indique qu’aucun résultat ne suffit.')}
      </p>
      <Targets label={t('Caractéristiques')} rows={characteristics} />
      <Targets label={t('Compétences')} rows={skills} />
    </>
  )
}
