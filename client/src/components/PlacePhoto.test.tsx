import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { PlacePhoto } from './PlacePhoto'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
function show() { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PlacePhoto session={session} placeId="place-1" name="Small monument" /></QueryClientProvider>) }

it('shows an attributed Pexels travel image', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ image: { url: 'https://images.pexels.com/photo.jpg', alt: 'Barcelona', credit: 'Author', sourceUrl: 'https://www.pexels.com/photo/1', creditUrl: 'https://www.pexels.com/@author', label: 'Travel inspiration for Barcelona Spain' } }) })
  show()
  expect(await screen.findByAltText('Barcelona')).toBeInTheDocument()
  const photo = screen.getByAltText('Barcelona')
  const credits = screen.getByText('Photo credits')
  expect(photo.parentElement).not.toContainElement(credits)
  expect(credits.closest('details')).not.toHaveAttribute('open')
  fireEvent.click(credits)
  expect(screen.getByRole('link', { name: 'Author' })).toHaveAttribute('href', 'https://www.pexels.com/@author')
  expect(screen.getByRole('link', { name: 'Pexels' })).toHaveAttribute('href', 'https://www.pexels.com/photo/1')
})

it('keeps a fallback when no image is returned', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ image: null }) })
  show(); expect(await screen.findByText('Photo unavailable')).toBeInTheDocument()
})


it('keeps thumbnail credits outside a stop summary and reuses the same photo request', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ image: { url: 'https://images.pexels.com/photo.jpg', alt: 'Thumbnail', credit: 'Author', sourceUrl: 'https://www.pexels.com/photo/1', creditUrl: 'https://www.pexels.com/@author', label: 'Destination inspiration' } }) })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><details open><summary><PlacePhoto session={session} placeId="place-1" name="Museum" variant="thumbnail" className="size-12" />Museum</summary><PlacePhoto session={session} placeId="place-1" name="Museum" variant="credits" /></details></QueryClientProvider>)
  const photo = await screen.findByAltText('Thumbnail')
  expect(photo.closest('summary')).toBeInTheDocument()
  expect(photo.closest('summary')).not.toContainElement(screen.getByText('Photo credits'))
  fireEvent.click(screen.getByText('Photo credits'))
  expect(screen.getByRole('link', { name: 'Author' })).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledTimes(1)
})
