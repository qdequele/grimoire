import { useEffect, useState } from 'react'
import { useT } from '@/i18n/t'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { packFolder, type PackRow } from '@/stories/packStorage'
import { Choice } from './Fields'

export function Upload({ send, disabled }: { send: (file: File) => void; disabled: boolean }) {
  const t = useT()
  return (
    <div className="space-y-2 border-l border-gold/40 pl-4">
      <label className="block space-y-2 text-sm">
        <span>{t('Ajouter une image au brouillon')}</span>
        <Input
          disabled={disabled}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) send(file)
            event.target.value = ''
          }}
        />
      </label>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t(
          'PNG, JPEG ou WebP, 12 Mo et 16 mégapixels maximum. Choisis ensuite l’image dans un document ou un lieu.',
        )}
      </p>
    </div>
  )
}

function Thumbnail({ src, alt }: { src: string; alt: string }) {
  const t = useT()
  const [url, set] = useState<string>()
  const [failed, fail] = useState(false)
  useEffect(() => {
    let current: string | undefined
    let cancelled = false
    async function read() {
      const { data, error } = await supabase.storage.from('story-packs').download(src)
      if (cancelled) return
      if (error || !data) throw Error('missing_asset')
      current = URL.createObjectURL(data)
      set(current)
    }
    void read().catch(() => {
      if (!cancelled) fail(true)
    })
    return () => {
      cancelled = true
      if (current) URL.revokeObjectURL(current)
    }
  }, [src])
  return failed ? (
    <p role="alert">{t('Image indisponible.')}</p>
  ) : url ? (
    <img className="max-h-64 max-w-full object-contain" src={url} alt={alt} onError={() => fail(true)} />
  ) : null
}

export function ImageChoice({
  label,
  value,
  alt,
  pack,
  set,
}: {
  label: string
  value?: string
  alt: string
  pack: PackRow
  set: (path: string) => void
}) {
  const t = useT()
  const paths = pack.pack_files.filter((f) => /^images\/[a-z0-9._/-]+\.(png|jpe?g|webp)$/i.test(f))
  const src = value && paths.includes(value) ? packFolder(pack) + '/' + value : undefined
  if (!paths.length && !value) return null
  return (
    <>
      <Choice
        label={label}
        optional
        value={value}
        options={paths.map((path, i) => [
          path,
          t('Image {n}', { n: i + 1 }) + ' · ' + path.split('/').pop()!.slice(0, 20),
        ])}
        set={set}
      />
      {src && <Thumbnail key={src} src={src} alt={alt} />}
    </>
  )
}
