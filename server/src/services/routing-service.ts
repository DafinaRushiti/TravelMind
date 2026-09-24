import { z } from 'zod'
import { fetchProvider } from './provider-request'

const point = z.tuple([z.number().finite().min(-180).max(180), z.number().finite().min(-90).max(90)])
const routeSchema = z.object({
  code: z.literal('Ok'),
  routes: z.array(z.object({
    distance: z.number().finite().nonnegative(), duration: z.number().finite().nonnegative(),
    geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(point).min(2).max(10000) }),
    legs: z.array(z.object({ distance: z.number().finite().nonnegative(), duration: z.number().finite().nonnegative() })).min(1).max(24),
  })).min(1).max(1),
})
export class RoutingProviderError extends Error {
  constructor(public readonly code: 'NOT_CONFIGURED' | 'UNAVAILABLE') { super(code) }
}

export async function walkingRoute(coordinates: [number, number][]) {
  const key = process.env.MAPBOX_ACCESS_TOKEN
  if (!key) throw new RoutingProviderError('NOT_CONFIGURED')
  if (coordinates.length < 2 || coordinates.length > 25 || coordinates.some(value => !point.safeParse(value).success)) throw new RoutingProviderError('UNAVAILABLE')
  const url = new URL(`https://api.mapbox.com/directions/v5/mapbox/walking/${coordinates.map(([lon, lat]) => `${lon},${lat}`).join(';')}`)
  url.searchParams.set('geometries', 'geojson')
  url.searchParams.set('overview', 'full')
  url.searchParams.set('steps', 'false')
  url.searchParams.set('access_token', key)
  try {
    const response = await fetchProvider(url)
    if (!response.ok) throw new Error('Mapbox routing failed')
    const parsed = routeSchema.parse(await response.json() as unknown)
    const route = parsed.routes[0]
    if (route.legs.length !== coordinates.length - 1) throw new Error('Invalid leg count')
    return { distanceMeters: route.distance, durationSeconds: route.duration, geometry: route.geometry, legs: route.legs.map(leg => ({ distanceMeters: leg.distance, durationSeconds: leg.duration })) }
  } catch { throw new RoutingProviderError('UNAVAILABLE') }
}
