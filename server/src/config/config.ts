import { z } from 'zod'

const configSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CLIENT_URL: z.string().url().refine(value => {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash
  }),
  SUPABASE_URL: z.string().url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
})

export function readConfig(environment: NodeJS.ProcessEnv = process.env) {
  const result = configSchema.safeParse(environment)
  if (!result.success) {
    const names = result.error.issues.map(issue => issue.path.join('.')).join(', ')
    throw new Error(`Invalid server environment: ${names}. Check server/.env against server/.env.example.`)
  }
  return result.data
}
