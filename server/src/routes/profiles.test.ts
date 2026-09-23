import request from 'supertest'
import { createClient } from '@supabase/supabase-js'
import { app } from '../app'

jest.mock('@supabase/supabase-js', () => ({ createClient: jest.fn() }))
const mockCreateClient = jest.mocked(createClient)
const issuer = 'https://example.supabase.co/auth/v1'
const expires = Math.floor(Date.now() / 1000) + 3600

function mockUser(userId: string) {
  const maybeSingle = jest.fn().mockResolvedValue({ data: { id: userId, full_name: 'Traveler' }, error: null })
  const single = jest.fn().mockResolvedValue({ data: { id: userId, full_name: 'Updated' }, error: null })
  const eq = jest.fn().mockReturnValue({ maybeSingle })
  const select = jest.fn().mockReturnValue({ eq, single })
  const upsert = jest.fn().mockReturnValue({ select })
  const from = jest.fn().mockReturnValue({ select, upsert })
  const client = { auth: { getClaims: jest.fn().mockResolvedValue({ data: { claims: { sub: userId, iss: issuer, aud: 'authenticated', exp: expires } }, error: null }) }, from }
  mockCreateClient.mockReturnValue(client as never)
  return { client, from, eq, upsert }
}

describe('/api/profile authorization', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
    mockCreateClient.mockReset()
  })

  it('rejects requests without a bearer token', async () => {
    expect((await request(app).get('/api/profile')).status).toBe(401)
    expect(mockCreateClient).not.toHaveBeenCalled()
  })

  it('rejects a token with an invalid issuer', async () => {
    const { client } = mockUser('user-a')
    // Configure the client returned on the next call, but with incorrect claims.
    mockCreateClient.mockImplementationOnce(() => ({ ...client, auth: { getClaims: jest.fn().mockResolvedValue({ data: { claims: { sub: 'user-a', iss: 'https://other.example/auth/v1', aud: 'authenticated', exp: expires } }, error: null }) } } as never))
    expect((await request(app).get('/api/profile').set('Authorization', 'Bearer invalid')).status).toBe(401)
  })

  it('reads only the verified user ID and uses a request-scoped bearer client', async () => {
    const db = mockUser('user-a')
    const result = await request(app).get('/api/profile').set('Authorization', 'Bearer token-a')
    expect(result.status).toBe(200)
    expect(db.eq).toHaveBeenCalledWith('id', 'user-a')
    expect(mockCreateClient).toHaveBeenCalledWith('https://example.supabase.co', 'sb_publishable_test', expect.objectContaining({ global: { headers: { Authorization: 'Bearer token-a' } } }))
  })

  it('ignores a client-supplied ID when saving a profile', async () => {
    const db = mockUser('user-b')
    expect((await request(app).put('/api/profile').set('Authorization', 'Bearer token-b').send({ id: 'user-a', full_name: 'Updated' })).status).toBe(400)
    expect((await request(app).put('/api/profile').set('Authorization', 'Bearer token-b').send({ full_name: 'Updated' })).status).toBe(200)
    expect(db.upsert).toHaveBeenCalledWith({ id: 'user-b', full_name: 'Updated' }, { onConflict: 'id' })
  })

  it('keeps simultaneous users in separate bearer-scoped clients', async () => {
    const first = mockUser('user-a').client
    const second = mockUser('user-b').client
    mockCreateClient.mockImplementation((_url, _key, options) =>
      (options?.global?.headers?.Authorization === 'Bearer token-a' ? first : second) as never)
    const [a, b] = await Promise.all([
      request(app).get('/api/profile').set('Authorization', 'Bearer token-a'),
      request(app).get('/api/profile').set('Authorization', 'Bearer token-b'),
    ])
    expect(a.body.profile.id).toBe('user-a')
    expect(b.body.profile.id).toBe('user-b')
    expect(mockCreateClient).toHaveBeenCalledTimes(2)
  })
})
