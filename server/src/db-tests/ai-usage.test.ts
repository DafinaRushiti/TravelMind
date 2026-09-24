import { randomUUID } from 'node:crypto'

const apiUrl = process.env.LOCAL_SUPABASE_URL
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
if (!apiUrl || !anonKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
  throw new Error('AI usage tests require loopback local Supabase credentials.')
}
const localUrl = apiUrl
const publicKey = anonKey

async function signup() {
  const response = await fetch(`${localUrl}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: publicKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `ai-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as { access_token?: string; user?: { id: string } }
  if (!response.ok || !data.user?.id || !data.access_token) throw new Error('Local AI test signup failed.')
  return { id: data.user.id, token: data.access_token }
}

async function rpc(name: string, token: string, body: object = {}) {
  const response = await fetch(`${localUrl}/rest/v1/rpc/${name}`, {
    method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, body: await response.json() as unknown }
}

describe('AI usage reservation (local Supabase)', () => {
  it('enforces ownership, one active call, and twenty calls per UTC day', async () => {
    const [alice, bob] = await Promise.all([signup(), signup()])
    const [first, second] = await Promise.all([rpc('reserve_ai_request', alice.token), rpc('reserve_ai_request', alice.token)])
    expect([first.body, second.body]).toContainEqual(expect.objectContaining({ message: 'AI_CONCURRENT_LIMIT' }))
    expect([first.status, second.status].sort()).toEqual([200, 400])
    const reservation = first.status === 200 ? first.body : second.body
    const conflict = first.status === 400 ? first.body : second.body
    expect(conflict).toEqual(expect.objectContaining({ message: 'AI_CONCURRENT_LIMIT' }))

    const bobRead = await fetch(`${localUrl}/rest/v1/ai_usage_reservations?select=*`, { headers: { apikey: publicKey, Authorization: `Bearer ${bob.token}` } })
    expect(await bobRead.json()).toEqual([])
    const directInsert = await fetch(`${localUrl}/rest/v1/ai_usage_reservations`, {
      method: 'POST', headers: { apikey: publicKey, Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: bob.id }),
    })
    expect(directInsert.status).toBe(403)
    expect((await rpc('finish_ai_request', bob.token, { p_reservation_id: reservation, p_success: true })).body).toBe(false)
    expect((await rpc('finish_ai_request', alice.token, { p_reservation_id: reservation, p_success: true })).body).toBe(true)

    for (let index = 1; index < 20; index += 1) {
      const next = await rpc('reserve_ai_request', alice.token)
      expect(next.status).toBe(200)
      expect((await rpc('finish_ai_request', alice.token, { p_reservation_id: next.body, p_success: false })).body).toBe(true)
    }
    const overLimit = await rpc('reserve_ai_request', alice.token)
    expect(overLimit.status).toBe(400)
    expect(overLimit.body).toEqual(expect.objectContaining({ message: 'AI_DAILY_LIMIT' }))
    expect((await rpc('reserve_ai_request', publicKey)).status).toBe(401)
  })
})
