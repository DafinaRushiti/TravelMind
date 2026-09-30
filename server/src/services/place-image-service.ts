import { z } from 'zod'
import { fetchProvider } from './provider-request'
import { PlaceProviderError } from './place-service'

const detailSchema = z.object({ features: z.array(z.object({ properties: z.object({
  feature_type: z.string(),
  name: z.string().max(200).optional(),
  lat: z.number().finite().min(-90).max(90).optional(), lon: z.number().finite().min(-180).max(180).optional(),
  wiki_and_media: z.object({ image: z.string().url().optional(), wikidata: z.string().max(200).optional() }).optional(),
}) })).max(10) })
const wikidataSchema = z.object({ entities: z.record(z.object({ claims: z.object({
  P18: z.array(z.object({ rank: z.string().optional(), mainsnak: z.object({ datavalue: z.object({ value: z.string() }).optional() }) })).max(20).optional(),
  P625: z.array(z.object({ mainsnak: z.object({ datavalue: z.object({ value: z.object({ latitude: z.number().finite(), longitude: z.number().finite() }) }).optional() }) })).max(20).optional(),
}).passthrough() })) })
const metadataValue = z.object({ value: z.string() })
const imageInfoSchema = z.object({ query: z.object({ pages: z.record(z.object({
  title: z.string(), imageinfo: z.array(z.object({
    thumburl: z.string().url().optional(), mime: z.string().optional(),
    descriptionurl: z.string().url().optional(),
    extmetadata: z.object({ LicenseShortName: metadataValue.optional(), Artist: metadataValue.optional(), LicenseUrl: metadataValue.optional() }),
  })).optional(),
})) }) })

export interface PlaceImage { url: string; alt: string; label: string; credit: string; creditUrl: string; sourceUrl: string; sourceName: 'Wikimedia Commons'; license: string; licenseUrl: string }
const cache = new Map<string, { value: PlaceImage | null; expires: number }>()
const maxCacheEntries = 200
const wikimediaHeaders = { 'User-Agent': 'TravelMind/0.1 (https://github.com/DafinaRushiti/TravelMind)' }

function commonsFile(urlText: string): string | null {
  const url = new URL(urlText)
  if (url.protocol !== 'https:' || url.hostname !== 'upload.wikimedia.org') return null
  const filename = decodeURIComponent(url.pathname.split('/').at(-1) ?? '')
  if (!/\.(jpe?g|png|webp)$/i.test(filename) || filename.length > 240) return null
  // Thumbnails use a width prefix; the original name is the penultimate path segment.
  const original = url.pathname.includes('/thumb/') ? decodeURIComponent(url.pathname.split('/').at(-2) ?? '') : filename
  return /\.(jpe?g|png|webp)$/i.test(original) ? original : null
}

function plainText(value: string): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, 240)
}

function safeFilename(value: string): string | null {
  return value.length <= 240 && !/[\\/:#?]/.test(value) && /\.(?:jpe?g|png|webp)$/i.test(value) ? value : null
}

function wikidataId(value: string | undefined): string | null {
  if (!value) return null
  const match = /^(?:https:\/\/(?:www\.)?wikidata\.org\/wiki\/)?(Q[1-9]\d{0,14})$/.exec(value)
  return match?.[1] ?? null
}

function metersBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180
  const latitude = (b.latitude - a.latitude) * rad
  const longitude = (b.longitude - a.longitude) * rad
  const value = Math.sin(latitude / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(longitude / 2) ** 2
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(value)))
}

async function wikidataImage(id: string, location: { latitude: number; longitude: number }): Promise<string | null> {
  const url = new URL('https://www.wikidata.org/w/api.php')
  for (const [key, value] of Object.entries({ action: 'wbgetentities', format: 'json', props: 'claims', ids: id, maxlag: '5' })) url.searchParams.set(key, value)
  const response = await fetchProvider(url, { headers: wikimediaHeaders })
  if (!response.ok) throw new Error('Wikidata lookup failed')
  const entity = wikidataSchema.parse(await response.json() as unknown).entities[id]
  const coordinates = entity?.claims.P625?.[0]?.mainsnak.datavalue?.value
  if (!coordinates || metersBetween(location, coordinates) > 500) return null
  const image = entity.claims.P18?.find(value => value.rank !== 'deprecated')?.mainsnak.datavalue?.value
  return image ? safeFilename(image) : null
}

async function commonsImage(filename: string, placeName: string): Promise<PlaceImage | null> {
  const commonsUrl = new URL('https://commons.wikimedia.org/w/api.php')
  commonsUrl.searchParams.set('action', 'query')
  commonsUrl.searchParams.set('format', 'json')
  commonsUrl.searchParams.set('prop', 'imageinfo')
  commonsUrl.searchParams.set('iiprop', 'url|mime|extmetadata')
  commonsUrl.searchParams.set('iiurlwidth', '640')
  commonsUrl.searchParams.set('iiextmetadatafilter', 'Artist|LicenseShortName|LicenseUrl')
  commonsUrl.searchParams.set('titles', `File:${filename}`)
  commonsUrl.searchParams.set('maxlag', '5')
  const response = await fetchProvider(commonsUrl, { headers: wikimediaHeaders })
  if (!response.ok) throw new Error('Commons image lookup failed')
  const parsed = imageInfoSchema.parse(await response.json() as unknown)
  const info = Object.values(parsed.query.pages)[0]?.imageinfo?.[0]
  const artist = plainText(info?.extmetadata.Artist?.value ?? '')
  const license = plainText(info?.extmetadata.LicenseShortName?.value ?? '')
  const sourceUrl = info?.descriptionurl
  const licenseUrl = info?.extmetadata.LicenseUrl?.value
  if (info?.thumburl && info.mime?.startsWith('image/') && artist && /^(?:CC BY(?:-SA)?(?: [0-9.]+)?|CC0(?: [0-9.]+)?|Public domain)$/i.test(license) && sourceUrl && licenseUrl &&
    new URL(info.thumburl).hostname === 'upload.wikimedia.org' &&
    new URL(sourceUrl).hostname === 'commons.wikimedia.org' &&
    new URL(licenseUrl).protocol === 'https:') {
    return { url: info.thumburl, alt: `Photo of ${placeName}`, label: `Matched photo of ${placeName}`, credit: artist, creditUrl: sourceUrl, sourceUrl, sourceName: 'Wikimedia Commons', license, licenseUrl }
  }
  return null
}

export async function getPlaceImage(placeId: string): Promise<PlaceImage | null> {
  const cached = cache.get(placeId)
  if (cached && cached.expires > Date.now()) return cached.value
  const key = process.env.GEOAPIFY_API_KEY
  if (!key) throw new PlaceProviderError('NOT_CONFIGURED')
  const detailsUrl = new URL('https://api.geoapify.com/v2/place-details')
  detailsUrl.searchParams.set('id', placeId)
  detailsUrl.searchParams.set('features', 'details')
  detailsUrl.searchParams.set('apiKey', key)
  let value: PlaceImage | null = null
  try {
    const response = await fetchProvider(detailsUrl)
    if (!response.ok) throw new Error('Geoapify image lookup failed')
    const details = detailSchema.parse(await response.json() as unknown)
    const place = details.features.find(feature => feature.properties.feature_type === 'details')?.properties
    const direct = place?.wiki_and_media?.image
    const directFilename = direct ? commonsFile(direct) : null
    const placeName = place?.name?.trim() || 'this place'
    if (directFilename) value = await commonsImage(directFilename, placeName).catch(() => null)
    if (!value && place?.lat !== undefined && place.lon !== undefined) {
      const id = wikidataId(place.wiki_and_media?.wikidata)
      const filename = id ? await wikidataImage(id, { latitude: place.lat, longitude: place.lon }).catch(() => null) : null
      if (filename && filename !== directFilename) value = await commonsImage(filename, placeName).catch(() => null)
    }
  } catch { throw new PlaceProviderError('UNAVAILABLE') }
  if (cache.size >= maxCacheEntries) cache.delete(cache.keys().next().value ?? '')
  cache.set(placeId, { value, expires: Date.now() + (value ? 24 : 1) * 60 * 60 * 1000 })
  return value
}
