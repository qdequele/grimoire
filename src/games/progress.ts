// One writer per investigator. Coalesce successive engine snapshots while a save is in flight.
export function progressWriter(
  confirmed: Map<string, string>,
  send: (id: string, value: string) => Promise<void>,
  failed: (error: unknown) => void,
) {
  const latest = new Map<string, string>()
  const running = new Set<string>()
  async function drain(id: string) {
    running.add(id)
    let failures = 0
    try {
      while (latest.has(id)) {
        const value = latest.get(id)!
        if (confirmed.get(id) === value) break
        try {
          await send(id, value)
          confirmed.set(id, value)
          failures = 0
        } catch (error) {
          if (++failures > 3) {
            failed(error)
            break
          }
          await new Promise((resolve) => setTimeout(resolve, 1000 * failures))
        }
      }
    } finally {
      running.delete(id)
      latest.delete(id)
    }
  }
  return (id: string, value: string) => {
    latest.set(id, value)
    if (!running.has(id)) void drain(id)
  }
}

// JSONB can reorder object keys. Compare account values independently of serialization order.
export function progressKey(value: unknown): string {
  return JSON.stringify(value ?? null, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((key) => [key, v[key]]))
      : v)
}
