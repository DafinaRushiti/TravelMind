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
  constructor(public readonly code: 'NOT_CONFIGURED' | 'UNAVAILABLE' | 'NO_ROUTE' | 'TOO_FAR', public readonly reason?: 'http_error' | 'invalid_response' | 'network_error', public readonly status?: number) { super(code) }
}

export async function walkingRoute(coordinates: [number, number][]): Promise<{ distanceMeters: number; durationSeconds: number; geometry: { type: 'LineString'; coordinates: [number, number][] }; legs: { distanceMeters: number; durationSeconds: number }[] }> {
  const key = process.env.MAPBOX_ACCESS_TOKEN
  if (!key) throw new RoutingProviderError('NOT_CONFIGURED')
  if (coordinates.length < 2 || coordinates.some(value => !point.safeParse(value).success)) throw new RoutingProviderError('UNAVAILABLE')
  if (coordinates.length > 25) {
    const parts: Awaited<ReturnType<typeof walkingRoute>>[] = []
    for (let offset = 0; offset < coordinates.length - 1; offset += 24) {
      parts.push(await walkingRoute(coordinates.slice(offset, offset + 25)))
    }
    return { distanceMeters: parts.reduce((sum, part) => sum + part.distanceMeters, 0),
      durationSeconds: parts.reduce((sum, part) => sum + part.durationSeconds, 0),
      geometry: { type: 'LineString' as const, coordinates: parts.flatMap((part, index) => index ? part.geometry.coordinates.slice(1) : part.geometry.coordinates) },
      legs: parts.flatMap(part => part.legs) }
  }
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

const directionsSchema = z.object({
  code: z.literal('Ok'),
  routes: z.array(z.object({
    distance: z.number().finite().nonnegative(), duration: z.number().finite().nonnegative(),
    geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(point).min(2).max(10000) }),
    legs: z.array(z.object({ steps: z.array(z.object({
      distance: z.number().finite().nonnegative(), duration: z.number().finite().nonnegative(),
      maneuver: z.object({ instruction: z.string().min(1).max(500) }),
    })).min(1).max(100) })).length(1),
  })).min(1).max(1),
})

export async function walkingDirections(from: [number, number], to: [number, number]) {
  const key = process.env.MAPBOX_ACCESS_TOKEN
  if (!key) throw new RoutingProviderError('NOT_CONFIGURED')
  if (!point.safeParse(from).success || !point.safeParse(to).success) throw new RoutingProviderError('UNAVAILABLE')
  const radians = Math.PI / 180
  const separation = Math.sin((to[1] - from[1]) * radians / 2) ** 2 + Math.cos(from[1] * radians) * Math.cos(to[1] * radians) * Math.sin((to[0] - from[0]) * radians / 2) ** 2
  if (2 * 6371000 * Math.asin(Math.sqrt(Math.min(1, separation))) > 100000) throw new RoutingProviderError('TOO_FAR')
  const url = new URL(`https://api.mapbox.com/directions/v5/mapbox/walking/${from.join(',')};${to.join(',')}`)
  url.searchParams.set('geometries', 'geojson')
  url.searchParams.set('overview', 'full')
  url.searchParams.set('steps', 'true')
  url.searchParams.set('access_token', key)
  let receivedResponse = false
  try {
    const response = await fetchProvider(url)
    receivedResponse = true
    if (!response.ok) throw new RoutingProviderError('UNAVAILABLE', 'http_error', response.status)
    const payload: unknown = await response.json()
    const status = z.object({ code: z.string() }).safeParse(payload)
    if (status.success && ['NoRoute', 'NoSegment'].includes(status.data.code)) throw new RoutingProviderError('NO_ROUTE')
    const route = directionsSchema.parse(payload).routes[0]
    return { distanceMeters: route.distance, durationSeconds: route.duration, geometry: route.geometry,
      steps: route.legs[0].steps.map(step => ({ instruction: step.maneuver.instruction, distanceMeters: step.distance, durationSeconds: step.duration })) }
  } catch (cause) {
    if (cause instanceof RoutingProviderError) throw cause
    throw new RoutingProviderError('UNAVAILABLE', receivedResponse ? 'invalid_response' : 'network_error')
  }
}
