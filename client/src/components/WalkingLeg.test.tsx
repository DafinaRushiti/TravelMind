import { fireEvent, render, screen } from '@testing-library/react'
import { findWalkingLeg, WalkingLeg, type WalkingRouteData } from './WalkingLeg'

const legs = [{ distanceMeters: 100, durationSeconds: 60 }, { distanceMeters: 500, durationSeconds: 300 }, { distanceMeters: 900, durationSeconds: 540 }]
const origin = { name: 'Hotel', latitude: 45, longitude: 9, return_to_origin: true }
const route: WalkingRouteData = { distanceMeters: 1500, durationSeconds: 900, stopIds: ['a', 'b'], legs, provider: 'Mapbox' }

it('maps hotel, between-stop, and return legs without shifting their metrics', () => {
  expect(findWalkingLeg(route, origin, 'origin', 'a')).toEqual(legs[0])
  expect(findWalkingLeg(route, origin, 'a', 'b')).toEqual(legs[1])
  expect(findWalkingLeg(route, origin, 'b', 'origin')).toEqual(legs[2])
})
it('handles a single-stop hotel round trip and does not imply a return when disabled', () => {
  const single = { ...route, stopIds: ['a'], legs: legs.slice(0, 2) }
  expect(findWalkingLeg(single, origin, 'a', 'origin')).toEqual(legs[1])
  expect(findWalkingLeg(single, { ...origin, return_to_origin: false }, 'a', 'origin')).toBeUndefined()
})
it('uses the first leg between stops without a hotel and rejects skipped/unknown connections', () => {
  expect(findWalkingLeg({ ...route, legs: [legs[1]] }, null, 'a', 'b')).toEqual(legs[1])
  expect(findWalkingLeg(route, origin, 'a', 'unmapped')).toBeUndefined()
  expect(findWalkingLeg(null, origin, 'a', 'b')).toBeUndefined()
})
it('does not show provider numbers for a connection with a missing location', () => {
  render(<WalkingLeg leg={legs[1]} missingLocation loading={false} failed={false} onRetry={jest.fn()} />)
  expect(screen.getByText(/a stop has no mapped location/)).toBeInTheDocument()
  expect(screen.queryByText(/Walk 5 min/)).not.toBeInTheDocument()
})
it('shows retry for failed routing and no invented time when a leg is unavailable', () => {
  const retry = jest.fn()
  const { rerender } = render(<WalkingLeg missingLocation={false} loading={false} failed onRetry={retry} />)
  fireEvent.click(screen.getByRole('button', { name: 'Retry route' }))
  expect(retry).toHaveBeenCalledTimes(1)
  rerender(<WalkingLeg missingLocation={false} loading={false} failed={false} onRetry={retry} />)
  expect(screen.getByText(/unavailable for this connection/)).toBeInTheDocument()
})
