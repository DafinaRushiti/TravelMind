import { prepareSavedDayPlan } from './saved-day-planning-service'
import * as itinerary from './itinerary-service'
import * as destination from './destination-service'
import * as places from './place-service'
import * as origin from './trip-origin-service'
import * as ai from './ai-provider-request'
import * as schedule from './new-trip-day-service'
import * as routing from './routing-service'
import type { AuthContext } from '../middleware/auth'
const candidates = ['breakfast', 'sight1', 'coffee', 'sight2', 'dinner'].map((id, index) => ({ id, name: id, address: 'Pristina', latitude: 42.66, longitude: 21.16, category: index === 2 ? 'catering.cafe' : index === 0 || index === 4 ? 'catering.restaurant' : 'tourism.sights', provider: 'Geoapify' as const, attribution: 'fixture' }))
const times = ['08:00', '10:00', '15:00', '16:00', '19:00']
const roles = ['breakfast', 'sight', 'coffee', 'sight', 'dinner']
function fixture(choices = candidates.map(place => place.id), mismatch = false) {
  jest.spyOn(itinerary, 'getItinerary').mockResolvedValue({ trip: { destination_name: 'Pristina', destination_country: 'Kosovo', revision: 3 }, days: [{ id: 'day', date: '2026-09-29', items: [] }] } as never)
  jest.spyOn(destination, 'resolveDestinationCenter').mockResolvedValue({ latitude: 42.66, longitude: 21.16 })
  jest.spyOn(places, 'searchPlaces').mockResolvedValue({ places: candidates, nextOffset: null } as never)
  jest.spyOn(places, 'getPlaceDetails').mockImplementation(async id => { const place = candidates.find(value => value.id === id)!; return { external_place_id: id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude, category: mismatch ? 'catering.cafe' : place.category } })
  jest.spyOn(origin, 'getTripOrigin').mockResolvedValue(null)
  const response = (value: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) }) as Response
  jest.spyOn(ai, 'fetchAiProvider').mockResolvedValueOnce(response({ slots: roles.map((role, index) => ({ role, time: index === 2 ? '15:00' : null })) })).mockResolvedValue(response({ place_ids: choices }))
  jest.spyOn(schedule, 'generateNewTripDay').mockResolvedValue(candidates.map((place, index) => ({ placeId: place.id, place, startTime: times[index], durationMinutes: 45 })))
  jest.spyOn(routing, 'walkingRoute').mockResolvedValue({ distanceMeters: 2000, durationSeconds: 1200, geometry: { type: 'LineString', coordinates: [[21.16, 42.66], [21.17, 42.67]] }, legs: Array.from({ length: 4 }, () => ({ distanceMeters: 500, durationSeconds: 300 })) })
}
const auth = { db: {}, userId: 'user' } as AuthContext
afterEach(() => jest.restoreAllMocks())
it('prepares five verified scheduled stops with the requested meal mix and coffee time without favorites or saving', async () => {
  fixture()
  const draft = await prepareSavedDayPlan(auth, 'trip', 'day', 'One cafe at 3 pm, two sights, breakfast and dinner')
  expect(draft.items).toHaveLength(5)
  expect(draft.items.map(item => item.role)).toEqual(roles)
  expect(draft.items.find(item => item.role === 'coffee')?.start_time).toBe('15:00')
  expect(places.getPlaceDetails).toHaveBeenCalledTimes(5)
  expect(draft).toMatchObject({ saved: false, day_id: 'day', base_revision: 3, schedule_review: { status: 'feasible' } })
})
it.each([
  ['unknown', 'sight1', 'coffee', 'sight2', 'dinner'],
  ['breakfast', 'sight1', 'coffee', 'sight1', 'dinner'],
  ['breakfast', 'sight1', 'coffee', 'dinner'],
])('rejects invented, duplicated or incomplete selections: %j', (...ids) => {
  fixture(ids)
  return expect(prepareSavedDayPlan(auth, 'trip', 'day', 'Five stops')).rejects.toMatchObject({ code: 'INVALID_OUTPUT' })
})
it('rejects details that do not verify a selected restaurant as a restaurant', async () => {
  fixture(undefined, true)
  await expect(prepareSavedDayPlan(auth, 'trip', 'day', 'Breakfast and dinner')).rejects.toMatchObject({ code: 'INVALID_OUTPUT' })
  expect(schedule.generateNewTripDay).not.toHaveBeenCalled()
})
it('repairs a model schedule that moves explicitly requested coffee time', async () => {
  fixture()
  jest.mocked(schedule.generateNewTripDay).mockResolvedValue(candidates.map((place, index) => ({ placeId: place.id, place, startTime: index === 2 ? '14:00' : times[index], durationMinutes: 45 })))
  const draft = await prepareSavedDayPlan(auth, 'trip', 'day', 'Coffee at 3 pm')
  expect(draft.items.find(item => item.role === 'coffee')?.start_time).toBe('15:00')
})
it('rejects a day outside the owned trip before any provider call', async () => {
  fixture()
  await expect(prepareSavedDayPlan(auth, 'trip', 'other-day', 'Five stops')).rejects.toMatchObject({ code: 'DAY_NOT_FOUND' })
  expect(ai.fetchAiProvider).not.toHaveBeenCalled()
})
it('recovers invalid AI scheduling with verified places, fixed meal times and an untimed existing visit', async () => {
  fixture()
  jest.mocked(itinerary.getItinerary).mockResolvedValue({ trip: { destination_name: 'Pristina', destination_country: 'Kosovo', revision: 3 }, days: [{ id: 'day', date: '2026-09-29', items: [{ id: 'existing', external_place_id: 'park', title: 'Existing park', place_address: 'Pristina', place_latitude: 42.66, place_longitude: 21.16, place_category: 'leisure.park', start_time: null, duration_minutes: null, is_fixed: false }] }] } as never)
  jest.mocked(schedule.generateNewTripDay).mockRejectedValue(new schedule.NewTripDayError('INVALID_OUTPUT'))
  jest.mocked(routing.walkingRoute).mockResolvedValue({ distanceMeters: 600, durationSeconds: 300, geometry: { type: 'LineString', coordinates: [] }, legs: Array.from({ length: 5 }, () => ({ distanceMeters: 120, durationSeconds: 60 })) })
  const result = await prepareSavedDayPlan(auth, 'trip', 'day', '2 food places, 1 coffe, 2 sights')
  expect(result.items).toHaveLength(5)
  expect(result.full_schedule.find(item => item.item_id === 'existing')).toMatchObject({ name: 'Existing park' })
  expect(result.items.find(item => item.role === 'breakfast')?.start_time).toBe('08:00')
  expect(result.items.find(item => item.role === 'dinner')?.start_time).toBe('19:00')
})
it('keeps the existing journey visits first when the model inserts new stops before them', async () => {
  fixture()
  const existing = { id: 'existing', external_place_id: 'park', title: 'Current park', place_address: 'Pristina', place_latitude: 42.66, place_longitude: 21.16, place_category: 'leisure.park', start_time: '07:00', duration_minutes: 30, is_fixed: false }
  jest.mocked(itinerary.getItinerary).mockResolvedValue({ trip: { destination_name: 'Pristina', destination_country: 'Kosovo', revision: 3 }, days: [{ id: 'day', date: '2026-09-29', items: [existing] }] } as never)
  jest.mocked(routing.walkingRoute).mockResolvedValue({ distanceMeters: 600, durationSeconds: 300, geometry: { type: 'LineString', coordinates: [] }, legs: Array.from({ length: 5 }, () => ({ distanceMeters: 120, durationSeconds: 60 })) })
  const draft = await prepareSavedDayPlan(auth, 'trip', 'day', 'Keep existing visits and add breakfast, dinner, coffee and two sights', undefined, [], 1, true)
  expect(draft.full_schedule[0]).toMatchObject({ item_id: 'existing', start_time: '07:00', duration_minutes: 30 })
  expect(draft.items).toHaveLength(5)
  expect(draft.items.find(item => item.role === 'coffee')?.start_time).toBe('15:00')
})
it('accepts untimed requested roles without converting them to invalid time strings', async () => {
  fixture()
  const response = (value: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) }) as Response
  jest.mocked(ai.fetchAiProvider).mockReset().mockResolvedValueOnce(response({ slots: roles.map(role => ({ role, time: '' })) })).mockResolvedValueOnce(response({ place_ids: candidates.map(place => place.id) }))
  const draft = await prepareSavedDayPlan(auth, 'trip', 'day', 'One cafe, two sights, breakfast and dinner')
  expect(draft.items).toHaveLength(5)
})
it('asks AI to repair an invalid place mapping before scheduling or saving', async () => {
  fixture()
  const response = (value: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) }) as Response
  jest.mocked(ai.fetchAiProvider).mockReset()
    .mockResolvedValueOnce(response({ slots: roles.map(role => ({ role, time: null })) }))
    .mockResolvedValueOnce(response({ place_ids: ['p1', 'p2', 'p3', 'p2', 'p5'] }))
    .mockResolvedValueOnce(response({ place_ids: ['p1', 'p2', 'p3', 'p4', 'p5'] }))
  const draft = await prepareSavedDayPlan(auth, 'trip', 'day', 'One cafe, two sights, breakfast and dinner')
  expect(draft.items).toHaveLength(5)
  expect(ai.fetchAiProvider).toHaveBeenCalledTimes(3)
  const repair = JSON.parse(jest.mocked(ai.fetchAiProvider).mock.calls[2][0].body as string) as { messages: { content: string }[] }
  expect(repair.messages.at(-1)?.content).toMatch(/distinct|duplicate/i)
})
it('gives AI an explicit per-slot allowlist for one day and repairs a cafe chosen for a restaurant meal', async () => {
  fixture()
  const response = (value: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) }) as Response
  jest.mocked(ai.fetchAiProvider).mockReset()
    .mockResolvedValueOnce(response({ slots: roles.map(role => ({ role, time: null })) }))
    .mockResolvedValueOnce(response({ place_ids: ['p3', 'p2', 'p1', 'p4', 'p5'] }))
    .mockResolvedValueOnce(response({ place_ids: ['p1', 'p2', 'p3', 'p4', 'p5'] }))
  const draft = await prepareSavedDayPlan(auth, 'trip', 'day', 'Add breakfast, dinner, coffee and two sights to day 2 and day 3', undefined, [], 2)
  expect(draft.items).toHaveLength(5)
  const request = JSON.parse(jest.mocked(ai.fetchAiProvider).mock.calls[1][0].body as string) as { messages: { content: string }[] }
  const data = JSON.parse(request.messages[1].content) as { slots: { allowedReferences: string[] }[] }
  expect(data.slots[0].allowedReferences).toEqual(['p1', 'p5'])
  expect(data.slots[2].allowedReferences).toEqual(['p3'])
  expect(data.slots[1].allowedReferences).toEqual(['p2', 'p4'])
  expect(request.messages[0].content).toMatch(/ONE day/)
})
it('returns available stops and an explicit shortfall without substituting cafe for dinner', async () => {
  fixture()
  const available = candidates.filter(place => place.id !== 'dinner')
  jest.mocked(places.searchPlaces).mockResolvedValue({ places: available } as never)
  const response = (value: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) }) as Response
  jest.mocked(ai.fetchAiProvider).mockReset().mockResolvedValueOnce(response({ slots: roles.map((role,index)=>({role,time:index===2?'15:00':null})) })).mockResolvedValueOnce(response({place_ids:available.map(place=>place.id)}))
  jest.mocked(schedule.generateNewTripDay).mockResolvedValue(available.map((place,index)=>({placeId:place.id,place,startTime:times[index],durationMinutes:45})))
  jest.mocked(routing.walkingRoute).mockResolvedValue({ distanceMeters:300,durationSeconds:180,geometry:{type:'LineString',coordinates:[]},legs:Array.from({length:3},()=>({distanceMeters:100,durationSeconds:60})) })
  const draft=await prepareSavedDayPlan(auth,'trip','day','One cafe, two sights, breakfast and dinner')
  expect(draft.items).toHaveLength(4)
  expect(draft.availability_notice).toMatch(/4 of 5.*dinner/)
  expect(draft.items.some(item=>item.role==='dinner')).toBe(false)
})
it('asks a clarification before searching when the kind of stop is unclear', async () => {
 fixture()
 jest.mocked(ai.fetchAiProvider).mockReset().mockResolvedValue({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({slots:[],clarification:'Would you like a cafe or a sight?'})}}]})} as Response)
 await expect(prepareSavedDayPlan(auth,'trip','day','Can we add a stop?')).rejects.toMatchObject({code:'CLARIFICATION',feedback:'Would you like a cafe or a sight?'})
 expect(places.searchPlaces).not.toHaveBeenCalled()
})
it('asks for another option if no requested verified places are available', async () => {
 fixture()
 jest.mocked(places.searchPlaces).mockResolvedValue({places:[]} as never)
 await expect(prepareSavedDayPlan(auth,'trip','day','Add a cafe')).rejects.toMatchObject({code:'CLARIFICATION',feedback:expect.stringContaining('different kind of stop')})
})
it('rejects breakfast additions that would require moving an existing late journey visit', async () => {
  fixture()
  jest.mocked(itinerary.getItinerary).mockResolvedValue({ trip: { destination_name: 'Pristina', destination_country: 'Kosovo', revision: 3 }, days: [{ id: 'day', date: '2026-09-29', items: [{ id: 'existing', external_place_id: 'park', title: 'Current park', place_address: 'Pristina', place_latitude: 42.66, place_longitude: 21.16, place_category: 'leisure.park', start_time: '18:00', duration_minutes: 30, is_fixed: true }] }] } as never)
  await expect(prepareSavedDayPlan(auth, 'trip', 'day', 'Add breakfast and dinner', undefined, [], 1, true)).rejects.toMatchObject({ code: 'INFEASIBLE' })
})

it('reports an existing overlap before spending provider calls for another cafe', async () => {
  fixture()
  const place = { external_place_id: 'old', place_address: 'Vlore', place_latitude: 40.46, place_longitude: 19.49, place_category: 'tourism.sights', is_fixed: false }
  jest.mocked(itinerary.getItinerary).mockResolvedValue({ trip: { revision: 3 }, days: [{ id: 'day', date: '2026-11-02', items: [
    { ...place, id: 'one', title: 'Esmiani', start_time: '09:00', duration_minutes: 77 },
    { ...place, id: 'two', title: 'Isa Boletini', start_time: '09:10', duration_minutes: 30 },
  ] }] } as never)
  await expect(prepareSavedDayPlan(auth, 'trip', 'day', 'Add a cafe at 08:00')).rejects.toMatchObject({ code: 'EXISTING_SCHEDULE_CONFLICT', feedback: expect.stringContaining('Esmiani'), dayId: 'day' })
  expect(ai.fetchAiProvider).not.toHaveBeenCalled()
})

it('searches parks after a park clarification and preserves the verified park role', async () => {
 fixture()
 const park={...candidates[1],id:'park-new',category:'leisure.park'}
 jest.mocked(places.searchPlaces).mockImplementation(async (_lon,_lat,category)=>({places:category==='parks'?[park]:[]}))
 jest.mocked(places.getPlaceDetails).mockResolvedValue({...park,external_place_id:park.id})
 const response=(value:unknown)=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(value)}}]})}) as Response
 jest.mocked(ai.fetchAiProvider).mockReset().mockResolvedValueOnce(response({slots:[{role:'park',time:null}]})).mockResolvedValue(response({place_ids:['p1']}))
 jest.mocked(schedule.generateNewTripDay).mockResolvedValue([{placeId:park.id,place:park,startTime:'10:00',durationMinutes:45}])
 jest.mocked(routing.walkingRoute).mockResolvedValue({distanceMeters:0,durationSeconds:0,geometry:{type:'LineString',coordinates:[]},legs:[]})
 const result=await prepareSavedDayPlan(auth,'trip','day','add a place. Clarification: sight. Clarification: park')
 expect(places.searchPlaces).toHaveBeenCalledWith(21.16,42.66,'parks')
 expect(result.items[0]).toMatchObject({place_id:'park-new',role:'park'})
 const extraction = JSON.parse(jest.mocked(ai.fetchAiProvider).mock.calls[0][0].body as string).messages
 expect(extraction[0].content).toContain('latest Clarification overrides')
 expect(JSON.parse(extraction[1].content)).toEqual({request:'park',original_request:'add a place.'})
})

it('checks more discovery pages when all first-page places are already in the itinerary', async () => {
 fixture()
 jest.mocked(places.searchPlaces).mockImplementation(async (_lon,_lat,_category,offset)=>({places:offset===20?candidates:[]}))
 await prepareSavedDayPlan(auth,'trip','day','Add mixed stops')
 expect(places.searchPlaces).toHaveBeenCalledWith(21.16,42.66,'sights',20)
})

it.each(['sight', 'park', 'shopping'] as const)('recovers an active journey with its final untimed visit and a new %s without reordering existing stops', async role => {
 fixture()
 const category = role === 'park' ? 'leisure.park' : role === 'shopping' ? 'commercial.shopping_mall' : 'tourism.sights'
 const newPlace = {...candidates[1], category}
 const existing = ['first', 'second', 'untimed'].map((id,index)=>({id,external_place_id:id,title:id,place_address:'Pristina',place_latitude:42.66,place_longitude:21.16,place_category:'tourism.sights',start_time:index===0?'08:00':index===1?'11:15':null,duration_minutes:index===2?null:60,is_fixed:false}))
 jest.mocked(itinerary.getItinerary).mockResolvedValue({trip:{destination_name:'Pristina',destination_country:'Kosovo',revision:3},days:[{id:'day',date:'2026-09-29',items:existing}]} as never)
 jest.mocked(places.searchPlaces).mockResolvedValue({places:[newPlace]})
 jest.mocked(places.getPlaceDetails).mockResolvedValue({...newPlace,external_place_id:newPlace.id})
 const response=(value:unknown)=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(value)}}]})}) as Response
 jest.mocked(ai.fetchAiProvider).mockReset().mockResolvedValueOnce(response({slots:[{role,time:null}]})).mockResolvedValue(response({place_ids:[newPlace.id]}))
 jest.mocked(schedule.generateNewTripDay).mockRejectedValue(new schedule.NewTripDayError('INVALID_OUTPUT'))
 jest.mocked(routing.walkingRoute).mockResolvedValue({distanceMeters:1500,durationSeconds:900,geometry:{type:'LineString',coordinates:[]},legs:Array.from({length:3},()=>({distanceMeters:500,durationSeconds:300}))})
 const result=await prepareSavedDayPlan(auth,'trip','day','add a stop',undefined,[],1,true)
 expect(result.full_schedule.map(stop=>stop.item_id)).toEqual(['first','second','untimed',null])
 expect(result.full_schedule.slice(0,2).map(stop=>stop.start_time)).toEqual(['08:00','11:15'])
 expect(result.full_schedule[2].start_time).toBe('12:20')
 expect(result.items[0]).toMatchObject({role,place_id:newPlace.id,start_time:'13:25'})
 expect(result.schedule_review.status).toBe('feasible')
})


it('CHAT-01 prepares exactly one verified sight after the Day 1 clarification', async () => {
  fixture()
  const sight = candidates[1]
  const response = (value: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(value) } }] }) }) as Response
  jest.mocked(ai.fetchAiProvider).mockReset().mockResolvedValueOnce(response({ slots: [{ role: 'sight', time: null }] })).mockResolvedValue(response({ place_ids: [sight.id] }))
  jest.mocked(places.searchPlaces).mockResolvedValue({ places: [sight], nextOffset: null } as never)
  jest.mocked(schedule.generateNewTripDay).mockResolvedValue([{ placeId: sight.id, place: sight, startTime: '10:00', durationMinutes: 45 }])
  jest.mocked(routing.walkingRoute).mockResolvedValue({ distanceMeters: 0, durationSeconds: 0, geometry: { type: 'LineString', coordinates: [] }, legs: [] })
  const result = await prepareSavedDayPlan(auth, 'trip', 'day', 'i want to add a new place for day 1. Clarification: sight')
  expect(result).toMatchObject({ day_id: 'day', saved: false, base_revision: 3 })
  expect(result.items).toHaveLength(1)
  expect(result.items[0]).toMatchObject({ place_id: sight.id, role: 'sight', category: 'tourism.sights' })
  expect(places.searchPlaces).toHaveBeenCalledWith(21.16, 42.66, 'sights')
  const extraction = JSON.parse(jest.mocked(ai.fetchAiProvider).mock.calls[0][0].body as string).messages
  expect(JSON.parse(extraction[1].content)).toEqual({ request: 'sight', original_request: 'i want to add a new place for day 1.' })
})
