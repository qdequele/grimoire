// The database selects expired paths by server time. Only Storage can delete their bytes.
const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env
if (!url || !key) throw new Error('Missing Supabase environment')
async function request(path, method, body) {
  const result = await fetch(url + path, {
    method, redirect: 'error', body: JSON.stringify(body),
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  })
  if (!result.ok) throw new Error(`${path} returned ${result.status}`)
  return result.json()
}
let removed = 0
for (;;) {
  const rows = await request('/rest/v1/rpc/expired_import_pages', 'POST', {})
  if (!rows.length) break
  const deleted = await request('/storage/v1/object/import-pages', 'DELETE', { prefixes: rows.map((r) => r.path) })
  if (!deleted.length) throw new Error('Storage made no progress')
  removed += deleted.length
}
console.log(`Removed ${removed} expired import pages`)
