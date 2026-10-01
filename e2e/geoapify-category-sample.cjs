// Bounded, read-only provider sample. Run with server/.env configured.
const path = require('node:path')
require('dotenv').config({ path: path.join(__dirname, '../server/.env') })

const cities = {
  Paris: [2.3522, 48.8566],
  Dublin: [-6.2603, 53.3498],
  Pristina: [21.1629, 42.6629],
  Florence: [11.2558, 43.7696],
}
const categories = [
  'entertainment.museum', 'entertainment.culture',
  'entertainment.escape_game', 'entertainment.bowling_alley',
  'entertainment.activity_park',
]
const coastalCities = {
  Barcelona: [2.1734, 41.3851],
  Ibiza: [1.4323, 38.9088],
  Vlore: [19.4897, 40.4661],
  Dhermi: [19.6387, 40.1515],
}
const coastalCategories = [
  'beach', 'entertainment.aquarium', 'entertainment.zoo',
  'entertainment.miniature_golf', 'entertainment.water_park',
]

async function main() {
  if (!process.env.GEOAPIFY_API_KEY) throw new Error('Configure GEOAPIFY_API_KEY in server/.env')
  const sample = process.env.TM_SAMPLE_COASTAL ? [coastalCities, coastalCategories] : [cities, categories]
  for (const [city, [lon, lat]] of Object.entries(sample[0])) {
    for (const category of sample[1]) {
      const url = new URL('https://api.geoapify.com/v2/places')
      for (const [key, value] of Object.entries({ categories: category, filter: `circle:${lon},${lat},2000`, bias: `proximity:${lon},${lat}`, limit: '20', lang: 'en', apiKey: process.env.GEOAPIFY_API_KEY })) url.searchParams.set(key, value)
      const response = await fetch(url)
      if (!response.ok) throw new Error(`${city} ${category}: HTTP ${response.status}`)
      const body = await response.json()
      const places = body.features.map(feature => feature.properties)
      const named = places.map(place => place.name_international?.en || place.name).filter(Boolean)
      console.log(JSON.stringify({ city, category, returned: places.length, named: named.length, examples: named.slice(0, 3) }))
    }
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })
