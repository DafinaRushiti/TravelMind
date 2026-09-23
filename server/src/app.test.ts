import request from 'supertest'
import { app } from './app'

describe('GET /api/health', () => {
  it('returns the API health status', async () => {
    const response = await request(app).get('/api/health')

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok' })
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/)
  })
})

describe('API errors', () => {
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
