import type { SupabaseClient } from '@supabase/supabase-js'
import { finishAiUsage, reserveAiUsage } from './ai-usage-service'

const previous = {
  NODE_ENV: process.env.NODE_ENV,
  CLIENT_URL: process.env.CLIENT_URL,
  AI_DEV_UNLIMITED_EMAIL: process.env.AI_DEV_UNLIMITED_EMAIL,
}

afterEach(() => {
  for (const [name, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

it('lets only the verified development account bypass the exhausted daily quota while preserving concurrency', async () => {
  process.env.NODE_ENV = 'development'
  process.env.CLIENT_URL = 'http://localhost:5173'
  process.env.AI_DEV_UNLIMITED_EMAIL = 'developer@example.test'
  const rpc = jest.fn().mockResolvedValue({ data: null, error: { message: 'AI_DAILY_LIMIT' } })
  const db = { rpc } as unknown as SupabaseClient
  const owner = { userId: 'owner-id', email: 'Developer@Example.test' }

  const first = await reserveAiUsage(db, owner)
  expect(first).toMatch(/^dev:/)
  expect(rpc).not.toHaveBeenCalled()
  await expect(reserveAiUsage(db, owner)).rejects.toMatchObject({ code: 'CONCURRENT_LIMIT' })
  await finishAiUsage(db, first, false)
  const second = await reserveAiUsage(db, owner)
  expect(second).toMatch(/^dev:/)
  await finishAiUsage(db, second, true)
  expect(rpc).not.toHaveBeenCalled()

  await expect(reserveAiUsage(db, { userId: 'other-id', email: 'other@example.test' })).rejects.toMatchObject({ code: 'DAILY_LIMIT' })
  expect(rpc).toHaveBeenCalledWith('reserve_ai_request')
})

it('uses the database quota outside an explicitly local development server', async () => {
  process.env.AI_DEV_UNLIMITED_EMAIL = 'developer@example.test'
  const rpc = jest.fn().mockResolvedValue({ data: null, error: { message: 'AI_DAILY_LIMIT' } })
  const db = { rpc } as unknown as SupabaseClient
  const owner = { userId: 'owner-id', email: 'developer@example.test' }

  process.env.NODE_ENV = 'production'
  process.env.CLIENT_URL = 'http://localhost:5173'
  await expect(reserveAiUsage(db, owner)).rejects.toMatchObject({ code: 'DAILY_LIMIT' })

  process.env.NODE_ENV = 'development'
  process.env.CLIENT_URL = 'https://travelmind.example'
  await expect(reserveAiUsage(db, owner)).rejects.toMatchObject({ code: 'DAILY_LIMIT' })
  expect(rpc).toHaveBeenCalledTimes(2)
})
