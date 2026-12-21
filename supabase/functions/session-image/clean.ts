// Old imported packs may still contain EXIF, comments, previews, location
// information or trailing data. Serve only the image stream and rendering
// tables. The phone never receives the original object or a Storage URL.
const invalid = () => new Error('invalid_image')
const ascii = (a: Uint8Array, i: number, n = 4) => String.fromCharCode(...a.subarray(i, i + n))
const dimensions = (w: number, h: number) => {
  if (!w || !h || w * h > 16_777_216) throw invalid()
}

export function cleanPicture(bytes: Uint8Array<ArrayBuffer>, type: string) {
  const reader = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const parts: Uint8Array<ArrayBuffer>[] = []
  const keep = (start: number, end: number) => {
    if (end > bytes.length || start < 0 || start >= end || parts.length >= 16384) throw invalid()
    parts.push(bytes.subarray(start, end))
  }
  let image = false,
    header = false
  if (type === 'image/png' && reader.getUint32(0) === 0x89504e47 && reader.getUint32(4) === 0x0d0a1a0a) {
    keep(0, 8)
    for (let i = 8; i < bytes.length; ) {
      const size = reader.getUint32(i)
      const tag = ascii(bytes, i + 4)
      const end = i + size + 12
      if (tag === 'IHDR') {
        if (i !== 8 || size !== 13) throw invalid()
        dimensions(reader.getUint32(i + 8), reader.getUint32(i + 12))
        header = true
      }
      if (tag === 'IDAT' && size) image = true
      if (['IHDR', 'IDAT', 'PLTE', 'tRNS', 'IEND'].includes(tag)) keep(i, end)
      if (tag === 'IEND' && size === 0 && image && header) return new Blob(parts)
      i = end
    }
  } else if (type === 'image/jpeg' && reader.getUint16(0) === 0xffd8) {
    keep(0, 2)
    for (let i = 2; i < bytes.length; ) {
      if (bytes[i] !== 0xff) throw invalid()
      while (bytes[i + 1] === 0xff) i++
      const tag = bytes[i + 1]
      if (tag === 0xd9 && image && header) {
        keep(i, i + 2)
        return new Blob(parts)
      }
      const size = reader.getUint16(i + 2)
      if (size < 2) throw invalid()
      const end = i + 2 + size
      if ([0xc0, 0xc1, 0xc2].includes(tag)) {
        if (size < 8) throw invalid()
        dimensions(reader.getUint16(i + 5), reader.getUint16(i + 7))
        header = true
      }
      if ([0xc0, 0xc1, 0xc2, 0xc4, 0xda, 0xdb, 0xdd].includes(tag)) keep(i, end)
      i = end
      if (tag === 0xda) {
        // Byte stuffing and restart markers belong to the entropy-coded data.
        while (i < bytes.length) {
          if (bytes[i] !== 0xff) {
            i++
            continue
          }
          const next = bytes[i + 1]
          if (next === 0 || (next >= 0xd0 && next <= 0xd7)) {
            i += 2
            continue
          }
          break
        }
        keep(end, i)
        image = true
      }
    }
  } else if (type === 'image/webp' && ascii(bytes, 0) === 'RIFF' && ascii(bytes, 8) === 'WEBP') {
    const limit = reader.getUint32(4, true) + 8
    if (limit > bytes.length) throw invalid()
    const prefix = bytes.slice(0, 12)
    for (let i = 12; i < limit; ) {
      const tag = ascii(bytes, i)
      const size = reader.getUint32(i + 4, true)
      const end = i + 8 + size + (size % 2)
      if (end > limit) throw invalid()
      if (tag === 'VP8X') {
        if (i !== 12 || size !== 10) throw invalid()
        const flags = bytes.slice(i, end)
        flags[8] &= 0x10 // keep alpha only
        parts.push(flags)
      }
      if (tag === 'VP8 ' || tag === 'VP8L') {
        if (image || size < (tag === 'VP8 ' ? 10 : 5)) throw invalid()
        if (tag === 'VP8 ')
          dimensions(reader.getUint16(i + 14, true) & 0x3fff, reader.getUint16(i + 16, true) & 0x3fff)
        else {
          const bits = reader.getUint32(i + 9, true)
          dimensions((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1)
        }
        image = true
        keep(i, end)
      } else if (tag === 'ALPH') keep(i, end)
      i = end
    }
    if (!image) throw invalid()
    new DataView(prefix.buffer).setUint32(4, 4 + parts.reduce((sum, c) => sum + c.length, 0), true)
    return new Blob([prefix, ...parts])
  }
  throw invalid()
}
