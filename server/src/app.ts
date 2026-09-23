import cors from 'cors'
import express from 'express'
import { profilesRouter } from './routes/profiles'
import { handleError, notFound, requestId } from './middleware/errors'
import { tripsRouter } from './routes/trips'
import { itineraryRouter } from './routes/itinerary'
import { placesRouter } from './routes/places'
import { destinationsRouter } from './routes/destinations'
import { favoritesRouter } from './routes/favorites'

export const app = express()

app.use(requestId)
app.use(cors({ exposedHeaders: ['X-Request-ID'] }))
app.use(express.json())

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.use('/api/profile', profilesRouter)
app.use('/api/trips', tripsRouter)
app.use('/api', itineraryRouter)
app.use('/api/places', placesRouter)
app.use('/api/destinations', destinationsRouter)
app.use('/api/favorites', favoritesRouter)
app.use('/api', notFound)
app.use(handleError)
