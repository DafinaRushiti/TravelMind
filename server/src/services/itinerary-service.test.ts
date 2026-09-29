import type { SupabaseClient } from '@supabase/supabase-js'
import { addPlaceToDay } from './itinerary-service'
import { getTrip } from './trip-service'
import { getPlaceDetails } from './place-service'
import { resolveDestinationCenter } from './destination-service'

jest.mock('./trip-service', () => ({ ...jest.requireActual('./trip-service'), getTrip: jest.fn() }))
jest.mock('./place-service')
jest.mock('./destination-service')

it('uses re-verified POI coordinates for duplicate city names and rejects distant stops before writing', async () => {
  const lookup = { select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), maybeSingle: jest.fn().mockResolvedValue({ data: { trip_id: 'trip' }, error: null }) }
  const rpc = jest.fn()
  const db = { from: jest.fn().mockReturnValue(lookup), rpc } as unknown as SupabaseClient
  jest.mocked(getTrip).mockResolvedValue({ destination_name: 'Milan', destination_country: 'Italy' } as never)
  jest.mocked(getPlaceDetails).mockResolvedValue({ external_place_id: 'verified', name: 'Museum', longitude: 9.19, latitude: 45.46, category: 'tourism.sights', address: null })
  jest.mocked(resolveDestinationCenter).mockResolvedValue({ longitude: 12.17, latitude: 45.46 })
  await expect(addPlaceToDay(db, 'owner', 'day', 1, 'verified')).rejects.toMatchObject({ code: 'OUTSIDE_DESTINATION' })
  expect(resolveDestinationCenter).toHaveBeenCalledWith('Milan', 'Italy', { longitude: 9.19, latitude: 45.46 })
  expect(rpc).not.toHaveBeenCalled()
})
