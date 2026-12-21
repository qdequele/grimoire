import { expect, test } from 'vitest'
import { cleanPicture } from '../../supabase/functions/session-image/clean'

function tagged(tag: string) {
  const payload = new TextEncoder().encode('SECRET')
  const block = new Uint8Array(8 + payload.length)
  block.set(new TextEncoder().encode(tag))
  new DataView(block.buffer).setUint32(4, payload.length, true)
  block.set(payload, 8)
  return block
}

test('removes private text chunks and trailing bytes from imported PNG handouts', async () => {
  const base = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
    (c) => c.charCodeAt(0),
  )
  const secret = [0, 0, 0, 6, ...new TextEncoder().encode('tEXtSECRET'), 0, 0, 0, 0]
  const taggedImage = new Uint8Array([...base.slice(0, 33), ...secret, ...base.slice(33), ...secret])
  const file = cleanPicture(taggedImage, 'image/png')
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(base)
  expect(() => cleanPicture(taggedImage.subarray(0, 35), 'image/png')).toThrow()
})

test('drops EXIF and comments between JPEG scans and leaves stuffed bytes and restart markers intact', async () => {
  const start = [255, 216, 255, 192, 0, 8, 8, 0, 1, 0, 1, 1]
  const extra = [255, 225, 0, 8, ...new TextEncoder().encode('SECRET')]
  const scan = [255, 218, 0, 2, 4, 255, 0, 1, 255, 208, 2]
  const data = new Uint8Array([...start, ...extra, ...scan, ...extra, ...scan, 255, 217, ...extra])
  const file = cleanPicture(data, 'image/jpeg')
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array([...start, ...scan, ...scan, 255, 217]))
  expect(() => cleanPicture(data, 'image/png')).toThrow()
})

test('rewrites WebP chunk lengths and omits embedded private metadata', async () => {
  const bytes = new TextEncoder().encode('RIFF0000WEBP')
  const webp = new Uint8Array([...bytes, ...tagged('EXIF'), ...tagged('VP8L').slice(0, 8), 47, 0, 0, 0, 0, 0])
  new DataView(webp.buffer).setUint32(4, webp.length - 8, true)
  const data = await cleanPicture(webp, 'image/webp').arrayBuffer()
  expect(new DataView(data).getUint32(4, true)).toBe(data.byteLength - 8)
  expect(new TextDecoder().decode(data)).not.toContain('SECRET')
})
