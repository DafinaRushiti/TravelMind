import request from 'supertest'
import { app } from './app'

describe('GET /api/health', () => {
  it('returns the API health status', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('allows only the configured browser origin and preflight authorization header', async () => {
    const prior = process.env.CLIENT_URL
    process.env.CLIENT_URL = 'https://travelmind.example'
    try {
      const allowed = await request(app).options('/api/health')
        .set('Origin', 'https://travelmind.example')
        .set('Access-Control-Request-Method', 'GET')
        .set('Access-Control-Request-Headers', 'authorization')
      expect(allowed.headers['access-control-allow-origin']).toBe('https://travelmind.example')
      expect(allowed.headers['access-control-allow-headers']).toContain('authorization')
      const denied = await request(app).get('/api/health').set('Origin', 'https://other.example')
      expect(denied.headers['access-control-allow-origin']).toBeUndefined()
    } finally {
      if (prior === undefined) delete process.env.CLIENT_URL
      else process.env.CLIENT_URL = prior
    }
  })
})

describe('API errors', () => {
  it('requires authentication for AI chat', async () => {
    const priorUrl = process.env.SUPABASE_URL
    const priorKey = process.env.SUPABASE_PUBLISHABLE_KEY
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_PUBLISHABLE_KEY = 'test-key'
    try {
      const response = await request(app).post('/api/ai/chat').send({ message: 'Hello' })
      expect(response.status).toBe(401)
    } finally {
      if (priorUrl === undefined) delete process.env.SUPABASE_URL
      else process.env.SUPABASE_URL = priorUrl
      if (priorKey === undefined) delete process.env.SUPABASE_PUBLISHABLE_KEY
      else process.env.SUPABASE_PUBLISHABLE_KEY = priorKey
    }
  })
  it('returns a stable error envelope with a matching request ID', async () => {
    const response = await request(app).get('/api/missing')
    expect(response.status).toBe(404)
    expect(response.body).toEqual({ error: {
      code: 'NOT_FOUND', message: 'Endpoint not found.', requestId: response.headers['x-request-id'],
    } })
  })

  it('does not expose malformed JSON details', async () => {
    const response = await request(app).put('/api/profile').set('Content-Type', 'application/json').send('{bad')
    expect(response.status).toBe(400)
    expect(response.body.error).toEqual({
      code: 'INVALID_JSON', message: 'Request body must be valid JSON.', requestId: response.headers['x-request-id'],
    })
  })

  it('rejects oversized JSON with the common error shape', async () => {
    const response = await request(app).put('/api/profile').send({ large: 'x'.repeat(110_000) })
    expect(response.status).toBe(413)
    expect(response.body.error).toEqual({
      code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.', requestId: response.headers['x-request-id'],
    })
  })
})
