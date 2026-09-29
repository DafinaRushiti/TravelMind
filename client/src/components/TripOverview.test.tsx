import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { TripOverview } from './TripOverview'
jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('./PlacePhoto', () => ({ PlacePhoto: ({ name }: { name: string }) => <span>Photo: {name}</span> }))
const days = [{ id: 'one', date: '2026-11-01', day_number: 1, items: [{ id: 'stop', title: 'Museum', external_place_id: 'real-place', place_latitude: 42, place_longitude: 19 }] }, { id: 'empty', date: '2026-11-02', day_number: 2, items: [] }]
function show(failure = false, collection = days) {
  global.fetch = jest.fn().mockResolvedValue({ ok: !failure, status: failure ? 503 : 200, json: async () => failure ? { error: { message: 'Provider unavailable' } } : { route: { distanceMeters: 1250, durationSeconds: 960 }, origin: { name: 'Hotel' } } })
  const select = jest.fn()
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><TripOverview session={{ user: { id: 'user' } } as Session} tripId="trip" revision={2} days={collection} selectedDayId="one" onSelectDay={select} /></QueryClientProvider>)
  return select
}
it('shows actual route summaries, photo strips, stop counts and an empty day', async () => {
 const select = show()
 expect(await screen.findByText(/1.3 km/)).toHaveTextContent('16 min')
 expect(screen.getAllByText('Photo: Museum').length).toBeGreaterThan(0)
 expect(screen.getByText('1 stop')).toBeInTheDocument()
 expect(screen.getByText('0 stops')).toBeInTheDocument()
 fireEvent.click(screen.getByRole('button', { name: /Open day 2/ }))
 expect(select).toHaveBeenCalledWith('empty')
})
it('does not invent a zero distance when routing fails', async () => {
 show(true)
 expect(await screen.findByText('Walking route unavailable')).toBeInTheDocument()
 expect(screen.queryByText(/0.0 km/)).not.toBeInTheDocument()
 expect(screen.getByRole('button', { name: 'Retry day 1 route' })).toBeInTheDocument()
})


it('shows four previews and a remaining-stop count that opens the whole day', async () => {
 const many = [{ ...days[0], items: Array.from({ length: 7 }, (_, index) => ({ ...days[0].items[0], id: `stop-${index}`, title: `Place ${index + 1}` })) }]
 const select = show(false, many)
 expect(await screen.findByText(/1.3 km/)).toBeInTheDocument()
 expect(screen.getByLabelText('3 more stops')).toHaveTextContent('+3')
 expect(screen.queryByText('Photo: Place 5')).not.toBeInTheDocument()
 fireEvent.click(screen.getByText('+3'))
 expect(select).toHaveBeenCalledWith('one')
 expect(screen.getByRole('button', { name: 'Open day 1' })).not.toHaveTextContent('Open day')
})
