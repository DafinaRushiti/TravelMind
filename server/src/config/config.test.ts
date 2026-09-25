import { readConfig } from './config'

describe('server startup configuration', () => {
  const valid = {
    PORT: '3000', CLIENT_URL: 'http://localhost:5173',
    SUPABASE_URL: 'https://example.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  }

  it('accepts a valid environment and parses the port', () => {
    expect(readConfig(valid).PORT).toBe(3000)
  })

  it('fails without required Supabase configuration and never prints values', () => {
    expect(() => readConfig({ ...valid, SUPABASE_PUBLISHABLE_KEY: '' })).toThrow('SUPABASE_PUBLISHABLE_KEY')
    expect(() => readConfig({ ...valid, PORT: '0' })).toThrow('PORT')
    expect(() => readConfig({ ...valid, SUPABASE_URL: 'not-a-url' })).toThrow('SUPABASE_URL')
    expect(() => readConfig({ ...valid, CLIENT_URL: 'https://travelmind.example/path' })).toThrow('CLIENT_URL')
  })
})
