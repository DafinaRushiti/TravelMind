import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { PlacePhoto } from './PlacePhoto'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
function show() { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PlacePhoto session={session} placeId="place-1" name="Small monument" /></QueryClientProvider>) }

it('shows a matched Commons place image with its author and license', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ image: { url: 'https://upload.wikimedia.org/photo.jpg', alt: 'Photo of Small monument', credit: 'Author', sourceUrl: 'https://commons.wikimedia.org/wiki/File:photo.jpg', creditUrl: 'https://commons.wikimedia.org/wiki/File:photo.jpg', sourceName: 'Wikimedia Commons', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', label: 'Matched photo of Small monument' } }) })
  show()
  expect(await screen.findByAltText('Photo of Small monument')).toBeInTheDocument()
  const photo = screen.getByAltText('Photo of Small monument')
  const credits = screen.getByText('Photo credits')
  expect(photo.parentElement).not.toContainElement(credits)
  expect(credits.closest('details')).not.toHaveAttribute('open')
  fireEvent.click(credits)
  expect(screen.getByRole('link', { name: 'Author' })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:photo.jpg')
  expect(screen.getByRole('link', { name: 'Wikimedia Commons' })).toHaveAttribute('href', 'https://commons.wikimedia.org/wiki/File:photo.jpg')
  expect(screen.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/')
})

it('keeps a fallback when no image is returned', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ image: null }) })
  show(); expect(await screen.findByRole('img', { name: 'Travel illustration' })).toBeInTheDocument()
})


it('keeps thumbnail credits outside a stop summary and reuses the same photo request', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ image: { url: 'https://upload.wikimedia.org/photo.jpg', alt: 'Thumbnail', credit: 'Author', sourceUrl: 'https://commons.wikimedia.org/wiki/File:photo.jpg', creditUrl: 'https://commons.wikimedia.org/wiki/File:photo.jpg', sourceName: 'Wikimedia Commons', license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', label: 'Matched photo of Museum' } }) })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><details open><summary><PlacePhoto session={session} placeId="place-1" name="Museum" variant="thumbnail" className="size-12" />Museum</summary><PlacePhoto session={session} placeId="place-1" name="Museum" variant="credits" /></details></QueryClientProvider>)
  const photo = await screen.findByAltText('Thumbnail')
  expect(photo.closest('summary')).toBeInTheDocument()
  expect(photo.closest('summary')).not.toContainElement(screen.getByText('Photo credits'))
  fireEvent.click(screen.getByText('Photo credits'))
  expect(screen.getByRole('link', { name: 'Author' })).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledTimes(1)
})

it('keeps Pexels destination imagery on a trip cover', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ image: { url: 'https://images.pexels.com/photo.jpg', alt: 'Travel inspiration for Paris', credit: 'Author', sourceUrl: 'https://www.pexels.com/photo/1', creditUrl: 'https://www.pexels.com/@author', label: 'Travel inspiration for Paris' } }) })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PlacePhoto session={session} tripId="trip-1" name="Paris" /></QueryClientProvider>)
  expect(await screen.findByAltText('Travel inspiration for Paris')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Photo credits'))
  expect(screen.getByRole('link', { name: 'Pexels' })).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledWith(expect.stringContaining('/api/trips/trip-1/image'), expect.anything())
})
