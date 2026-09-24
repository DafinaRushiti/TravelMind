import { extractPlanningContext, validatePlanningContext } from './planning-context-service'

const valid = { destination: 'Paris', start_date: '2026-10-02', end_date: '2026-10-06', interests: ['art'], pace: 'relaxed', commitments: [{ date: '2026-10-03', time: '14:00', place_name: 'Louvre' }] }

afterEach(() => { jest.restoreAllMocks(); delete process.env.OPENROUTER_API_KEY; delete process.env.OPENROUTER_MODEL })

it('accepts stated facts and asks only for missing essentials', () => {
  expect(validatePlanningContext(valid).questions).toEqual([])
  expect(validatePlanningContext({ ...valid, start_date: null, end_date: null, commitments: [{ date: null, time: null, place_name: 'Louvre' }] }).questions).toEqual([
    'What are your exact arrival and departure dates, including the year?', 'What date and local time are your fixed plans?',
  ])
})

it('rejects invented-looking malformed dates and reversed ranges', () => {
  expect(() => validatePlanningContext({ ...valid, start_date: '2026-02-30' })).toThrow()
  expect(() => validatePlanningContext({ ...valid, end_date: '2026-09-30' })).toThrow()
  expect(() => validatePlanningContext({ ...valid, commitments: [{ date: '2026-10-03', time: '25:00', place_name: 'Louvre' }] })).toThrow()
})

it('extracts a bounded structured preview through the backend provider', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }) } as Response)
  expect(await extractPlanningContext('Paris October 2 to 6 2026, relaxed art trip')).toEqual({ context: valid, questions: [] })
  expect(fetchMock).toHaveBeenCalledWith('https://openrouter.ai/api/v1/chat/completions', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-key' }) }))
})

it('does not return unvalidated provider output', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"destination":"Paris"}' } }] }) } as Response)
  await expect(extractPlanningContext('Paris')).rejects.toMatchObject({ code: 'UNAVAILABLE' })
})

it('does not let the model invent a year missing from the message', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }) } as Response)
  const preview = await extractPlanningContext('Paris October 2 to 6, Louvre on October 3')
  expect(preview.context.start_date).toBeNull()
  expect(preview.context.end_date).toBeNull()
  expect(preview.context.commitments[0].date).toBeNull()
  expect(preview.questions).toContain('What are your exact arrival and departure dates, including the year?')
})
