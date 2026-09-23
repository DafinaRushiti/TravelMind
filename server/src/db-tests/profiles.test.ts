import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { app } from '../app'

function localConfig() {
  const apiUrl = process.env.LOCAL_SUPABASE_URL
  const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY
  if (!apiUrl || !anonKey || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(apiUrl)) {
    throw new Error('Database tests require LOCAL_SUPABASE_URL (loopback only) and LOCAL_SUPABASE_ANON_KEY from `npx supabase status`.')
  }
  return { apiUrl, anonKey }
}
const { apiUrl, anonKey } = localConfig()

type Signup = { access_token?: string; user?: { id: string }; error?: string; msg?: string }
type Profile = { id: string; full_name: string }

async function signup(label: string) {
  const response = await fetch(`${apiUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `travelmind-${label}-${randomUUID()}@example.test`, password: `LocalTest-${randomUUID()}!` }),
  })
  const data = await response.json() as Signup
  if (!response.ok || !data.user?.id || !data.access_token) {
    throw new Error(`Local signup failed (${response.status}): ${data.error ?? data.msg ?? 'missing session'}`)
  }
  return { id: data.user.id, token: data.access_token }
}

async function profiles(method: string, token?: string, body?: object, query = '?select=id,full_name') {
  return fetch(`${apiUrl}/rest/v1/profiles${query}`, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token ?? anonKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

describe('profiles Data API grants and RLS (local Supabase)', () => {
  it('allows own profile operations but rejects anonymous and cross-user access', async () => {
    const [alice, bob] = await Promise.all([signup('alice'), signup('bob')])

    const anonRead = await profiles('GET')
    expect(anonRead.status).toBe(401)

    const aliceCreate = await profiles('POST', alice.token, { id: alice.id, full_name: 'Alice' })
    expect(aliceCreate.status).toBe(201)
    const bobCreate = await profiles('POST', bob.token, { id: bob.id, full_name: 'Bob' })
    expect(bobCreate.status).toBe(201)

    const aliceRead = await profiles('GET', alice.token)
    expect(aliceRead.status).toBe(200)
    expect(await aliceRead.json()).toEqual([{ id: alice.id, full_name: 'Alice' }])

    const bobRead = await profiles('GET', bob.token)
    expect(bobRead.status).toBe(200)
    expect(await bobRead.json()).toEqual([{ id: bob.id, full_name: 'Bob' }])

    const crossInsert = await profiles('POST', alice.token, { id: bob.id, full_name: 'Wrong owner' })
    expect(crossInsert.status).toBe(403)

    const crossUpdate = await profiles('PATCH', alice.token, { full_name: 'Wrong owner' }, `?id=eq.${bob.id}&select=id,full_name`)
    expect(crossUpdate.status).toBe(200)
    expect(await crossUpdate.json()).toEqual([])

    const bobAfter = await profiles('GET', bob.token)
    expect(await bobAfter.json()).toEqual([{ id: bob.id, full_name: 'Bob' } satisfies Profile])

    const deleteOwn = await profiles('DELETE', alice.token, undefined, `?id=eq.${alice.id}`)
    expect(deleteOwn.status).toBe(403)
  })

  it('verifies real bearer tokens and isolates concurrent Express profile requests', async () => {
    const [alice, bob] = await Promise.all([signup('api-alice'), signup('api-bob')])
    process.env.SUPABASE_URL = apiUrl
    process.env.SUPABASE_PUBLISHABLE_KEY = anonKey

    expect((await request(app).get('/api/profile')).status).toBe(401)
    const [aliceCreate, bobCreate] = await Promise.all([
      request(app).put('/api/profile').set('Authorization', `Bearer ${alice.token}`).send({ full_name: 'Alice API' }),
      request(app).put('/api/profile').set('Authorization', `Bearer ${bob.token}`).send({ full_name: 'Bob API' }),
    ])
    expect(aliceCreate.status).toBe(200)
    expect(bobCreate.status).toBe(200)
    expect(aliceCreate.body.profile.id).toBe(alice.id)
    expect(bobCreate.body.profile.id).toBe(bob.id)

    const [aliceRead, bobRead] = await Promise.all([
      request(app).get('/api/profile').set('Authorization', `Bearer ${alice.token}`),
      request(app).get('/api/profile').set('Authorization', `Bearer ${bob.token}`),
    ])
    expect(aliceRead.body.profile).toMatchObject({ id: alice.id, full_name: 'Alice API' })
    expect(bobRead.body.profile).toMatchObject({ id: bob.id, full_name: 'Bob API' })
  })
})
