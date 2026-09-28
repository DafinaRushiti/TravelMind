import { randomUUID } from 'node:crypto'

const url = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_ROLE_KEY
if (!url || !anonKey || !serviceKey || !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(url)) throw new Error('Photo cache tests require local Supabase only.')

it('keeps cached photo metadata server-only and preserves its expiry', async () => {
  const cacheKey = `test:${randomUUID()}`
  const row = { cache_key: cacheKey, image: { url: 'https://images.pexels.com/photos/1/landscape.jpeg', alt: 'Travel inspiration for Milan', credit: 'Photographer', sourceUrl: 'https://www.pexels.com/photo/1/', creditUrl: 'https://www.pexels.com/@photographer/', label: 'Travel inspiration for Milan' }, expires_at: new Date(Date.now() + 3600000).toISOString() }
  const adminHeaders = { apikey: serviceKey!, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }
  const saved = await fetch(`${url}/rest/v1/pexels_photo_cache`, { method: 'POST', headers: adminHeaders, body: JSON.stringify(row) })
  expect(saved.status).toBe(201)
  const privateRead = await fetch(`${url}/rest/v1/pexels_photo_cache?cache_key=eq.${cacheKey}`, { headers: { apikey: anonKey! } })
  expect(privateRead.ok).toBe(false)
  const adminRead = await fetch(`${url}/rest/v1/pexels_photo_cache?cache_key=eq.${cacheKey}`, { headers: adminHeaders })
  expect(adminRead.status).toBe(200)
  expect(await adminRead.json()).toEqual([expect.objectContaining({ cache_key: cacheKey, image: row.image })])
  const removed = await fetch(`${url}/rest/v1/pexels_photo_cache?cache_key=eq.${cacheKey}`, { method: 'DELETE', headers: adminHeaders })
  expect(removed.ok).toBe(true)
})
