import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { Dashboard } from './Dashboard'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../lib/mapbox-config', () => ({ mapboxToken: 'pk.test' }))
jest.mock('../components/MapboxMap', () => ({ MapboxMap: ({ places, onSelect }: { places: { id: string }[]; onSelect: (id: string) => void }) =>
  places.length > 0 ? <button onClick={() => onSelect(places[0].id)}>Select live map marker</button> : <div>Loading markers</div> }))

it('loads real dashboard map places through Express and shows the selected marker', async () => {
  const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ places: [{
    id: 'poi-1', name: 'Real Barcelona place', longitude: 2.17, latitude: 41.4, address: 'Barcelona, Spain',
  }] }) })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><Dashboard session={session} /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Select live map marker' }))
  expect(screen.getByText('Real Barcelona place')).toBeInTheDocument()
  expect(screen.getByText(/· Barcelona, Spain/)).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/places/search?lon=2.1734&lat=41.3851&category=sights', expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-token' }) }))
})
