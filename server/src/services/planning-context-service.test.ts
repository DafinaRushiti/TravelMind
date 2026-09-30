import { extractPlanningContext, invalidStatedDate, validatePlanningContext } from './planning-context-service'

const valid = { destination: 'Paris', start_date: '2026-10-02', end_date: '2026-10-06', selected_day: '2026-10-03', interests: ['art'], pace: 'relaxed' as const, commitments: [{ date: '2026-10-03', time: '14:00', place_name: 'Louvre', duration_minutes: 90 }] }

afterEach(() => { jest.restoreAllMocks(); delete process.env.OPENROUTER_API_KEY; delete process.env.OPENROUTER_MODEL })

it('retains a whole-trip total without multiplying it by the number of days', () => {
  const result = validatePlanningContext({ ...valid, commitments: [], total_stops: 6, stops_per_day: 6 })
  expect(result.context).toMatchObject({ total_stops: 6 })
  expect(result.context.stops_per_day).toBeNull()
  expect(result.questions.join(' ')).toMatch(/6 stops.*whole trip.*split/i)
})
it('accepts a resolved daily distribution and asks about an unresolved total', () => {
  const trip = { ...valid, commitments: [], start_date: '2027-05-20', end_date: '2027-05-22', selected_day: null }
  expect(validatePlanningContext({ ...trip, total_stops: 6, stops_per_day: 2 }).questions).not.toEqual(expect.arrayContaining([expect.stringMatching(/split/)]))
  expect(validatePlanningContext({ ...trip, total_stops: 7, stops_per_day: null }).questions.join(' ')).toMatch(/7 stops.*split/i)
  expect(validatePlanningContext({ ...trip, stops_per_day: 6 }).context.stops_per_day).toBe(6)
})
it('keeps an explicit daily correction separate from a model-calculated total', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, commitments: [], stops_per_day: 6, total_stops: 30 }) } }] }) } as Response)
  const result = await extractPlanningContext('Six stops each day please', { ...valid, commitments: [] })
  expect(result.context).toMatchObject({ stops_per_day: 6, total_stops: null })
})

it.each([
  ['from 30 october to 01 november this year', '2026-10-30', '2026-11-01'],
  ['from October 30 to November 1 this year', '2026-10-30', '2026-11-01'],
  ['from 30 December to 2 January this year', '2026-12-30', '2027-01-02'],
  ['from 30 December to 2 January 2027', '2026-12-30', '2027-01-02'],
  ['from 10 March to 12 March next year', '2027-03-10', '2027-03-12'],
])('preserves a stated range without a numeric year: %s', async (message, start, end) => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'))
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: null, end_date: null, selected_day: null, commitments: [] }) } }] }) } as Response)
  try {
    const result = await extractPlanningContext(`Plan Tirana ${message}`)
    expect(result.context).toMatchObject({ start_date: start, end_date: end })
    expect(result.questions).not.toContain('When does your trip start, and how many days will you be there?')
  } finally { jest.useRealTimers() }
})

it('does not turn day-specific Barcelona interests into an invented whole-trip count', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: '2027-05-15', end_date: '2027-05-17', selected_day: null, commitments: [], total_stops: 4, stops_per_day: null }) } }] }) } as Response)
  const result = await extractPlanningContext('two sights on day one, food and art on day two, relaxed pace')
  expect(result.context.total_stops).toBeNull()
  expect(result.questions.join(' ')).not.toMatch(/split.*stops/i)
})

it('accepts two per day as the answer to a six-stop split', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  const trip = { ...valid, start_date: null, end_date: null, selected_day: null, duration_days: 3, commitments: [], total_stops: 6, stops_per_day: null }
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(trip) } }] }) } as Response)
  const result = await extractPlanningContext('two per day', trip)
  expect(result.context).toMatchObject({ total_stops: 6, stops_per_day: 2 })
  expect(result.questions.join(' ')).not.toMatch(/split.*stops/i)
})

it('does not turn a sightseeing window into a booked commitment', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, commitments: [{ date: '2026-10-03', time: '12:00', place_name: 'sights', duration_minutes: 120 }] }) } }] }) } as Response)
  const result = await extractPlanningContext('Ten sights in one day, no walking, start at noon and finish at 14:00')
  expect(result.context.commitments).toEqual([])
})

it('keeps a requested start-time window in the preferences sent to planning', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, destination: 'Florence, Italy', start_date: '2027-06-08', end_date: '2027-06-08', selected_day: '2027-06-08', duration_days: 1, interests: ['art sights'], commitments: [] }) } }] }) } as Response)
  const result = await extractPlanningContext('Florence Italy 8 June 2027 for one day. Start after 11 am, two art sights.')
  expect(result.context.interests).toContain('start after 11 am')
})

it('keeps a visit-time window even when the user does not say start', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, destination: 'Florence, Italy', start_date: '2027-06-08', end_date: '2027-06-08', selected_day: '2027-06-08', duration_days: 1, interests: ['art sights'], commitments: [] }) } }] }) } as Response)
  const result = await extractPlanningContext('Florence Italy 8 June 2027 for one day. Help me choose two art sights after 11 am.')
  expect(result.context.interests).toContain('Visit after 11 am')
})

it('treats a repeated sightseeing wish as an interest rather than a fixed booking', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: '2027-06-08', end_date: '2027-06-09', selected_day: null, duration_days: 2, commitments: [{ date: '2027-06-08', time: null, place_name: 'Eiffel Tower', duration_minutes: null }] }) } }] }) } as Response)
  const result = await extractPlanningContext('Paris France 8 to 9 June 2027. See the Eiffel Tower on both days and add two sights each day.')
  expect(result.context.commitments).toEqual([])
  expect(result.context.stops_per_day).toBe(3)
})

it('retains a named visit when the user says they have a ticket', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: '2027-06-08', end_date: '2027-06-08', selected_day: '2027-06-08', duration_days: 1, commitments: [{ date: '2027-06-08', time: '10:00', place_name: 'Duomo', duration_minutes: 60 }] }) } }] }) } as Response)
  const result = await extractPlanningContext('Milan Italy 8 June 2027 for one day. I have a Duomo ticket at 10:00.')
  expect(result.context.commitments).toHaveLength(1)
  expect(result.context.commitments[0]).toMatchObject({ place_name: 'Duomo', time: '10:00', duration_minutes: null })
  expect(result.questions.join(' ')).toMatch(/how many minutes/i)
})

it('asks before changing exact dates on a bare next-month reply', async () => {
  const fetchMock = jest.spyOn(global, 'fetch')
  const trip = { ...valid, commitments: [] }
  const result = await extractPlanningContext('next month', trip)
  expect(result.context).toMatchObject({ start_date: trip.start_date, end_date: trip.end_date })
  expect(result.questions[0]).toMatch(/exact arrival and departure dates/i)
  expect(fetchMock).not.toHaveBeenCalled()
})

it.each([
  ['2 october to 3 october', '2026-10-02', '2026-10-03'],
  ['I am going to visit Paris France on October 1 till October 3', '2026-10-01', '2026-10-03'],
  ['October 1 till October 2', '2026-10-01', '2026-10-02'],
  ['01.10 to 2.10', '2026-10-01', '2026-10-02'],
  ['30.12 to 02.01.2027', '2026-12-30', '2027-01-02'],
  ['30 December to 2 January 2027', '2026-12-30', '2027-01-02'],
])('parses a date range without requiring the word from or an explicit year: %s', async (message, start, end) => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'))
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: null, end_date: null, selected_day: null, commitments: [] }) } }] }) } as Response)
  try {
    const result = await extractPlanningContext(message, { ...valid, start_date: null, end_date: null, selected_day: null, commitments: [] })
    expect(result.context).toMatchObject({ start_date: start, end_date: end })
    expect(result.questions).not.toContain('When does your trip start, and how many days will you be there?')
  } finally { jest.useRealTimers() }
})

it.each(['September 25 to 31 2026', '31 September 2026', '2026-02-30', 'February 29 2026'])('asks about impossible input dates instead of silently correcting %s', async message => {
  const fetchMock = jest.spyOn(global, 'fetch')
  const result = await extractPlanningContext(message, valid)
  expect(result.context.end_date).toBeNull()
  expect(result.questions[0]).toMatch(/date/)
  expect(fetchMock).not.toHaveBeenCalled()
})

it('accepts real leap dates and derives a five-day sightseeing range', async () => {
  expect(invalidStatedDate('February 29 2028')).toBeNull()
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: '2026-09-25', end_date: null, selected_day: null, commitments: [] }) } }] }) } as Response)
  const result = await extractPlanningContext('I arrive September 25 2026', { ...valid, start_date: null, end_date: null, selected_day: null, commitments: [], duration_days: 5 })
  expect(result.context.end_date).toBe('2026-09-29')
  expect(result.context.proposed_end_date).toBeNull()
})

it('clarifies a six-day range when the user previously requested five days', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: '2026-09-25', end_date: '2026-09-30', selected_day: null, commitments: [] }) } }] }) } as Response)
  const result = await extractPlanningContext('September 25 to 30 2026', { ...valid, duration_days: 5 })
  expect(result.context.end_date).toBeNull()
  expect(result.questions[0]).toContain('6 calendar days')
})

it('accepts stated facts and asks only for missing essentials', () => {
  expect(validatePlanningContext(valid).questions).toEqual([])
  expect(validatePlanningContext({ ...valid, start_date: null, end_date: null, selected_day: null, commitments: [{ date: null, time: null, place_name: 'Louvre' }] }).questions).toEqual([
    'When does your trip start, and how many days will you be there?', 'Which trip date is your fixed plan on?', 'What local time is your fixed plan?', 'How many minutes should I reserve for your fixed plan?',
  ])
})

it('rejects invented-looking malformed dates and reversed ranges', () => {
  expect(() => validatePlanningContext({ ...valid, start_date: '2026-02-30' })).toThrow()
  expect(() => validatePlanningContext({ ...valid, end_date: '2026-09-30' })).toThrow()
  expect(() => validatePlanningContext({ ...valid, commitments: [{ date: '2026-10-03', time: '25:00', place_name: 'Louvre' }] })).toThrow()
  expect(() => validatePlanningContext({ ...valid, selected_day: '2026-10-07' })).toThrow()
  expect(validatePlanningContext({ ...valid, selected_day: null }).questions).toContain('Which trip day would you like to plan first?')
  expect(validatePlanningContext({ ...valid, commitments: [{ date: '2026-10-07', time: '14:00', place_name: 'Louvre' }] }).questions).toContain('Which trip date is your fixed plan on?')
})

it('extracts a bounded structured preview through the backend provider', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }) } as Response)
  const bookedContext = { ...valid, commitments: [{ ...valid.commitments[0], place_name: 'Louvre appointment' }] }
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(bookedContext) } }] }) } as Response)
  expect(await extractPlanningContext('Paris October 2 to 6 2026, relaxed art trip. Louvre appointment on October 3 at 14:00 for 90 minutes.')).toEqual({ context: bookedContext, questions: [] })
  expect(fetchMock).toHaveBeenCalledWith('https://openrouter.ai/api/v1/chat/completions', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-key' }) }))
})

it('accepts a provider brief that omits empty optional facts', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"destination":"Milan","start_date":"2026-09-25"}' } }] }) } as Response)
  const result = await extractPlanningContext('Milan from September 25, 2026')
  expect(result.context).toMatchObject({ destination: 'Milan', start_date: '2026-09-25', end_date: null, selected_day: null, interests: [], pace: null, commitments: [] })
  expect(result.questions).toContain('When does your trip start, and how many days will you be there?')
})

it('uses an explicit one-day date and discards an AI-selected day outside that trip', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: '2026-10-15', end_date: null, selected_day: '2026-10-03', commitments: [] }) } }] }) } as Response)
  const result = await extractPlanningContext('Plan a one-day trip on October 15, 2026')
  expect(result.context).toMatchObject({ start_date: '2026-10-15', end_date: '2026-10-15', selected_day: '2026-10-15' })
  expect(result.questions).toEqual([])
})

it('lets an explicit one-day correction replace an earlier multi-day duration', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: '2026-10-15', end_date: null, selected_day: null, commitments: [] }) } }] }) } as Response)
  const result = await extractPlanningContext('Change the whole trip to a one-day trip on October 15, 2026', { ...valid, duration_days: 5 })
  expect(result.context).toMatchObject({ start_date: '2026-10-15', end_date: '2026-10-15', selected_day: '2026-10-15', duration_days: 1 })
  expect(result.questions).toEqual([])
})

it('recognizes balanced walking inside a complete trip description', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }) } as Response)
  const result = await extractPlanningContext('Plan Paris October 2 to 6, 2026. Balanced walking. No bookings.')
  expect(result.context.max_walking_km).toBe(4)
})

it('requests explicit stop counts and keeps an AI-interpreted count correction', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, stops_per_day: 3 }) } }] }) } as Response)
  const result = await extractPlanningContext('Exactly three stops, please.', { ...valid, stops_per_day: 5 })
  expect(result.context.stops_per_day).toBe(3)
  const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { messages: { content: string }[] }
  expect(request.messages[0].content).toContain('stops_per_day')
  expect(request.messages[0].content).toContain('max_walking_km')
})

it('does not return unvalidated provider output', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"destination":42}' } }] }) } as Response)
  await expect(extractPlanningContext('Paris')).rejects.toMatchObject({ code: 'UNAVAILABLE' })
})

it('defaults a missing trip year to the current year rather than trusting the model', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'))
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }) } as Response)
  try {
    const preview = await extractPlanningContext('Paris from October 2 to October 6, Louvre appointment on October 3')
    expect(preview.context.start_date).toBe('2026-10-02')
    expect(preview.context.end_date).toBe('2026-10-06')
    expect(preview.context.selected_day).toBeNull()
    expect(preview.context.commitments[0].date).toBeNull()
    expect(preview.questions).not.toContain('When does your trip start, and how many days will you be there?')
  } finally { jest.useRealTimers() }
})

it.each([['less walking please', 2.5], ['walking up to 2 km', 2]])('distinguishes the relaxed preset from an exact walking limit: %s', async (message, limit) => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, max_walking_km: 4 }) } }] }) } as Response)
  const result = await extractPlanningContext(message, valid)
  expect(result.context.max_walking_km).toBe(limit)
})

it('keeps an omitted year in the current year even when that month and day have passed', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-29T12:00:00Z'))
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, start_date: null, end_date: null, selected_day: null, commitments: [] }) } }] }) } as Response)
  try {
    const result = await extractPlanningContext('Paris from 10 March to 12 March')
    expect(result.context).toMatchObject({ start_date: '2026-03-10', end_date: '2026-03-12' })
  } finally { jest.useRealTimers() }
})

it.each([
  'I want to go from first October to 3rd October.',
  'I want to go from October first to October third.',
  'I want to go from twenty-first October to 23rd October.',
])('recognizes spoken ordinal dates in a trip range: %s', async message => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-30T12:00:00Z'))
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, destination: 'Milan, Italy', start_date: null, end_date: null, selected_day: null, commitments: [] }) } }] }) } as Response)
  try {
    const previous = { ...valid, destination: 'Milan, Italy', start_date: null, end_date: null, selected_day: null, commitments: [] }
    const result = await extractPlanningContext(message, previous)
    expect(result.context).toMatchObject({ start_date: message.includes('twenty-first') ? '2026-10-21' : '2026-10-01', end_date: message.includes('twenty-first') ? '2026-10-23' : '2026-10-03' })
    expect(result.questions).not.toContain('When does your trip start, and how many days will you be there?')
  } finally { jest.useRealTimers() }
})

it('infers an upcoming year and three sightseeing days while retaining five places per day', async () => {
  jest.useFakeTimers().setSystemTime(new Date('2026-09-27T12:00:00Z'))
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ destination: 'Berlin, Germany', start_date: '2025-09-29', end_date: null, selected_day: null, interests: [], pace: null, commitments: [] }) } }] }) } as Response)
  try {
    const result = await extractPlanningContext('im going to berlin,germany for 3 days from 29 september, i want 5 places a day')
    expect(result.context).toMatchObject({ start_date: '2026-09-29', end_date: '2026-10-01', duration_days: 3, stops_per_day: 5 })
    expect(result.questions).not.toContain('When does your trip start, and how many days will you be there?')
  } finally { jest.useRealTimers() }
})

it('carries a corrected brief into a follow-up clarification', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const next = { ...valid, destination: 'Lyon', selected_day: '2026-10-04' }
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(next) } }] }) } as Response)
  expect(await extractPlanningContext('Plan October 4 first', { ...valid, destination: 'Lyon', selected_day: null })).toEqual({ context: next, questions: [] })
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { messages: { content: string }[] }
  expect(body.messages[1].content).toContain('"destination":"Lyon"')
})

it('does not let a follow-up invent a year when the prior brief still lacks trip dates', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }) } as Response)
  const previous = { ...valid, start_date: null, end_date: null, selected_day: null, commitments: [] }
  const result = await extractPlanningContext('Make it relaxed', previous)
  expect(result.context.start_date).toBeNull()
  expect(result.context.end_date).toBeNull()
  expect(result.context.selected_day).toBeNull()
  expect(result.questions).toContain('When does your trip start, and how many days will you be there?')
})

it('retains a seven-stop request and an explicit walking budget from natural chat', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(valid) } }] }) } as Response)
  const result = await extractPlanningContext('I want seven stops a day and walking up to 3 km', valid)
  expect(result.context).toMatchObject({ stops_per_day: 7, max_walking_km: 3 })
})

it('keeps a written three-day duration from a follow-up with explicit dates', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, destination: 'Munich', start_date: '2027-08-30', end_date: '2027-09-01', selected_day: null, commitments: [] }) } }] }) } as Response)
  const result = await extractPlanningContext('From 30 August to 1 September 2027, three days, cafes and shopping', { ...valid, destination: 'Munich', start_date: null, end_date: null, selected_day: null, commitments: [] })
  expect(result.context.duration_days).toBe(3)
})

it('instructs the model to keep meal preferences out of fixed bookings', async () => {
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ ...valid, commitments: [] }) } }] }) } as Response)
  await extractPlanningContext('Paris from 3 June to 5 June 2027, breakfast, dinner and coffee at 3pm')
  const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { messages: { content: string }[] }
  expect(body.messages[0].content).toMatch(/generic meals and coffee.*interests.*commitments only for named places/i)
})
