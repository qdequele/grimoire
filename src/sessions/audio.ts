import { AMBIENCE_FILE, soundUrls } from '@/screen/ambiance'
import { effectFile } from './stage'

interface Track {
  source: AudioBufferSourceNode
  gain: GainNode
  started: string
}
export function loopOffset(at: string, now: number, duration: number) {
  return Math.max(0, (now - Date.parse(at)) / 1000) % duration
}

/** One mixer per consenting listener. Opening a session never fetches a sound.
 * Late buffers are ignored after a mute, pause, scene change or disconnect. */
export class TableAudio {
  private context = new AudioContext()
  private volume = this.context.createGain()
  private compressed = new Map<string, Promise<ArrayBuffer>>()
  private buffers = new Map<string, Promise<AudioBuffer>>()
  private loops = new Map<string, Track>()
  private effect?: AudioBufferSourceNode
  private cueAt?: string
  private version = 0
  private closed = false
  private controller = new AbortController()
  constructor() {
    this.volume.connect(this.context.destination)
  }

  async unlock(level: number) {
    this.setVolume(level)
    await this.context.resume()
    if (this.closed) return
    const tone = this.context.createOscillator()
    const envelope = this.context.createGain()
    tone.connect(envelope).connect(this.volume)
    tone.frequency.value = 392
    const now = this.context.currentTime
    envelope.gain.setValueAtTime(0, now)
    envelope.gain.linearRampToValueAtTime(0.1, now + 0.035)
    envelope.gain.linearRampToValueAtTime(0, now + 0.35)
    tone.start()
    tone.stop(now + 0.4)
  }
  setVolume(level: number) {
    this.volume.gain.value = Math.min(1, Math.max(0, level))
  }
  private fetchSound(url: string) {
    let file = this.compressed.get(url)
    if (!file) {
      file = fetch(url, { signal: this.controller.signal }).then((response) => {
        if (!response.ok) throw Error('sound_unavailable')
        return response.arrayBuffer()
      })
      this.compressed.set(url, file)
      file.catch(() => this.compressed.delete(url))
    }
    return file
  }
  // Download the same small public library on every consenting device. A
  // request for a particular file must never foreshadow a Keeper's next cue.
  async preload() {
    const urls = [
      ...soundUrls(Object.keys(AMBIENCE_FILE)),
      ...Object.values(effectFile).map((id) => '/sons/fx-' + id + '.mp3'),
    ]
    const loadNext = async () => {
      while (!this.closed && urls.length) {
        const url = urls.shift()!
        if (!this.buffers.has(url)) await this.fetchSound(url)
      }
    }
    await Promise.all([loadNext(), loadNext()])
  }
  private load(url: string) {
    let entry = this.buffers.get(url)
    if (!entry) {
      entry = this.fetchSound(url).then((data) => this.context.decodeAudioData(data.slice(0)))
      this.buffers.set(url, entry)
      entry.catch(() => this.buffers.delete(url))
    }
    return entry
  }
  async mix(ids: string[], at: string | null, offset: number) {
    const version = ++this.version
    const urls = soundUrls(ids)
    const now = this.context.currentTime
    for (const [url, track] of this.loops) {
      if (urls.includes(url) && at === track.started) continue
      track.gain.gain.cancelScheduledValues(now)
      track.gain.gain.setValueAtTime(track.gain.gain.value, now)
      track.gain.gain.linearRampToValueAtTime(0, now + 0.55)
      track.source.stop(now + 0.6)
      this.loops.delete(url)
    }
    if (!at) return
    await Promise.all(
      urls.map(async (url) => {
        if (this.loops.has(url)) return
        const buffer = await this.load(url)
        if (this.closed || version !== this.version) return
        const gain = this.context.createGain()
        const source = this.context.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.connect(gain).connect(this.volume)
        gain.gain.setValueAtTime(0, this.context.currentTime)
        gain.gain.linearRampToValueAtTime(0.55 / Math.sqrt(urls.length), this.context.currentTime + 0.75)
        source.start(0, loopOffset(at, Date.now() + offset, buffer.duration))
        this.loops.set(url, { source, gain, started: at })
      }),
    )
  }
  async cue(id: string, at: string, offset: number) {
    if (this.cueAt === at || !Object.hasOwn(effectFile, id)) return
    this.cueAt = at
    const stale = () => this.closed || this.cueAt !== at || Date.now() + offset - Date.parse(at) > 5000
    if (stale()) return
    const buffer = await this.load('/sons/fx-' + effectFile[id] + '.mp3')
    if (stale()) return
    this.effect?.stop()
    this.effect = this.context.createBufferSource()
    this.effect.buffer = buffer
    this.effect.connect(this.volume)
    this.effect.start()
  }
  silence() {
    this.version++
    this.cueAt = undefined
    for (const track of this.loops.values()) track.source.stop()
    this.loops.clear()
    this.effect?.stop()
    this.effect = undefined
  }
  close() {
    this.closed = true
    this.controller.abort()
    this.compressed.clear()
    this.buffers.clear()
    this.silence()
    void this.context.close()
  }
}
