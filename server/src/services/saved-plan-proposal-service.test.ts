import { prepareSavedPlanProposal, getSavedPlanProposal } from './saved-plan-proposal-service'
import * as itinerary from './itinerary-service'
import * as journey from './journey-service'
import * as planning from './saved-day-planning-service'
import type { AuthContext } from '../middleware/auth'

afterEach(() => jest.restoreAllMocks())

it('captures each requested day journey snapshot and excludes earlier additions without applying or advancing a journey', async () => {
  const db = { rpc: jest.fn().mockImplementation(async (_name: string, args: { p_days: unknown }) => ({ data: { id: '00000000-0000-4000-8000-000000000001', trip_id: '00000000-0000-4000-8000-000000000002', base_revision: 4, status: 'pending', expires_at: '2027-01-01', applied_revision: null, days: args.p_days }, error: null })) }
  const auth = { db, userId: 'owner' } as unknown as AuthContext
  jest.spyOn(itinerary, 'getItinerary').mockResolvedValue({ trip: { revision: 4 }, days: [{ id: 'day2' }, { id: 'day3' }] } as never)
  jest.spyOn(journey, 'readJourney').mockImplementation(async (_db, _user, _trip, dayId) => ({ journey: dayId === 'day2' ? { revision: 7, current_item_id: 'current', progress: { completed: 'visited', skipped: 'skipped' } } : null }) as never)
  const advance = jest.spyOn(journey, 'advanceJourney')
  jest.spyOn(planning, 'prepareSavedDayPlan').mockImplementation(async (_auth, _trip, dayId) => ({ base_revision: 4, day_id: dayId, items: [{ place_id: `new-${dayId}` }] }) as never)
  const draft = await prepareSavedPlanProposal(auth, 'trip', ['day2', 'day3'], 'Add two meals, coffee and two sights to each day')
  expect(planning.prepareSavedDayPlan).toHaveBeenNthCalledWith(1, auth, 'trip', 'day2', expect.any(String), undefined, [], 2, true)
  expect(planning.prepareSavedDayPlan).toHaveBeenNthCalledWith(2, auth, 'trip', 'day3', expect.any(String), undefined, ['new-day2'], 2, false)
  expect(draft.days[0].journey).toEqual({ revision: 7, current_item_id: 'current', progress: { completed: 'visited', skipped: 'skipped' } })
  expect(draft.days[1].journey).toBeNull()
  expect(db.rpc).toHaveBeenCalledTimes(1)
  expect(db.rpc.mock.calls[0][0]).toBe('create_saved_plan_proposal')
  expect(advance).not.toHaveBeenCalled()
})

it('does not store a partial multi-day proposal when a requested day cannot fit', async () => {
  const db = { rpc: jest.fn() }
  const auth = { db, userId: 'owner' } as unknown as AuthContext
  jest.spyOn(itinerary, 'getItinerary').mockResolvedValue({ trip: { revision: 4 }, days: [{ id: 'day2' }, { id: 'day3' }] } as never)
  jest.spyOn(journey, 'readJourney').mockResolvedValue({ journey: null } as never)
  jest.spyOn(planning, 'prepareSavedDayPlan').mockResolvedValueOnce({ base_revision: 4, items: [{ place_id: 'new-day2' }] } as never).mockRejectedValueOnce(new planning.SavedDayPlanningError('INFEASIBLE'))
  await expect(prepareSavedPlanProposal(auth, 'trip', ['day2', 'day3'], 'Add meals and coffee')).rejects.toMatchObject({ code: 'INFEASIBLE' })
  expect(db.rpc).not.toHaveBeenCalled()
})


it.each([true, false])('reads only the owned saved-plan snapshot (found=%s) without applying', async found => {
  const snapshot = { id: '00000000-0000-4000-8000-000000000001', trip_id: '00000000-0000-4000-8000-000000000002', base_revision: 4, status: 'applied', expires_at: '2027-01-01', applied_revision: 5, days: [] }
  const query = { select: jest.fn(), eq: jest.fn(), maybeSingle: jest.fn().mockResolvedValue({ data: found ? snapshot : null, error: null }) }
  query.select.mockReturnValue(query); query.eq.mockReturnValue(query)
  const db = { from: jest.fn().mockReturnValue(query), rpc: jest.fn() }
  const auth = { db, userId: 'owner' } as unknown as AuthContext
  if (found) await expect(getSavedPlanProposal(auth, snapshot.id)).resolves.toEqual(snapshot)
  else await expect(getSavedPlanProposal(auth, snapshot.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  expect(db.from).toHaveBeenCalledWith('ai_saved_plan_proposals')
  expect(query.eq).toHaveBeenCalledWith('id', snapshot.id)
  expect(query.eq).toHaveBeenCalledWith('user_id', 'owner')
  expect(db.rpc).not.toHaveBeenCalled()
})
