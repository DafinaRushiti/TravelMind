import cors from 'cors'
import express from 'express'
import { profilesRouter } from './profiles'
import { handleError, notFound, requestId } from './errors'
import { tripsRouter } from './trips'
import { itineraryRouter } from './itinerary'
import { placesRouter } from './places'
import { destinationsRouter } from './destinations'
import { favoritesRouter } from './favorites'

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
