import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { PlacePhoto } from './PlacePhoto'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../lib/google-photo-config', () => ({ googlePhotosEnabled: true, loadGooglePlaces: jest.fn().mockResolvedValue(undefined) }))
const session = { access_token: 'test', user: { id: 'user' } } as Session
function show(variant: 'photo' | 'credits' = 'photo') {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PlacePhoto session={session} placeId="place" name="Museum" variant={variant} /></QueryClientProvider>)
}
it('renders the matched Google place with media and attribution through the official widget', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ googlePlaceId: 'google-museum' }) })
  const { container } = show()
  await waitFor(() => expect(container.querySelector('gmp-place-details-place-request')).toHaveAttribute('place', 'google-museum'))
  expect(container.querySelector('gmp-place-media')).toHaveAttribute('lightbox-preferred')
  expect(container.querySelector('gmp-place-attribution')).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledTimes(1)
})
it('falls back to Commons if the Google widget cannot load', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/google-photo') ? { googlePlaceId: 'google-museum' } : { image: null } }))
  const { container } = show()
  await waitFor(() => expect(container.querySelector('gmp-place-details-compact')).toBeInTheDocument())
  act(() => { container.querySelector('gmp-place-details-compact')!.dispatchEvent(new Event('gmp-error')) })
  expect(await screen.findByRole('img', { name: 'Travel illustration' })).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/places/place/image'), expect.anything())
})
it('loads saved-stop photos only when the photos section is opened', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ googlePlaceId: 'google-museum' }) })
  const { container } = show('credits')
  expect(global.fetch).not.toHaveBeenCalled()
  const details = screen.getByText('Photos').closest('details')!
  details.open = true; fireEvent(details, new Event('toggle'))
  await waitFor(() => expect(container.querySelector('gmp-place-details-place-request')).toBeInTheDocument())
})
