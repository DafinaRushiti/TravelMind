import { fireEvent, render, screen } from '@testing-library/react'
import { FixedCommitmentResolver, resolvedFixedStops } from './FixedCommitmentResolver'
import type { TripBriefValue } from './TripBrief'
import type { DiscoveryPlace } from './TripPlaceDiscovery'

jest.mock('../services/authenticated-api', () => ({ authenticatedRequest: jest.fn() }))

const brief: TripBriefValue = { destination: 'Barcelona', start_date: '2028-02-28', end_date: '2028-03-01', selected_day: '2028-02-28', interests: [], pace: null, commitments: [{ date: '2028-02-28', time: '10:00', place_name: 'Museum booking' }] }
const places: DiscoveryPlace[] = [{ id: 'geo-1', name: 'Museum', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona', provider: 'Geoapify', attribution: '© OpenStreetMap contributors · Geoapify' }]

it('requires an explicit verified place and duration for a reported commitment', () => {
  expect(resolvedFixedStops(brief, places, [])).toBeNull()
  expect(resolvedFixedStops(brief, places, [{ index: 0, placeId: 'invented', durationMinutes: 90 }])).toBeNull()
  expect(resolvedFixedStops(brief, places, [{ index: 0, placeId: 'geo-1', durationMinutes: 90 }])).toEqual([{ day_date: '2028-02-28', place_id: 'geo-1', start_time: '10:00', duration_minutes: 90 }])
  expect(resolvedFixedStops({ ...brief, commitments: [{ ...brief.commitments[0], date: null }] }, places, [{ index: 0, placeId: 'geo-1', durationMinutes: 90 }])).toBeNull()
  const change = jest.fn()
  render(<FixedCommitmentResolver brief={brief} places={places} choices={[]} onChange={change} />)
  expect(screen.getByText(/not verified bookings/)).toBeInTheDocument()
  fireEvent.change(screen.getByRole('combobox', { name: /Fixed plan 1 verified place/i }), { target: { value: 'geo-1' } })
  expect(change).toHaveBeenCalledWith([{ index: 0, placeId: 'geo-1', durationMinutes: null }])
})
