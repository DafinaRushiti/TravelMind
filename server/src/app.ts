import cors from 'cors'
import express from 'express'
import { profilesRouter } from './routes/profiles'
import { handleError, notFound, requestId } from './middleware/errors'
import { tripsRouter } from './routes/trips'
import { itineraryRouter } from './routes/itinerary'
import { placesRouter } from './routes/places'
import { destinationsRouter } from './routes/destinations'
import { favoritesRouter } from './routes/favorites'
import { routingRouter } from './routes/routing'
import { aiRouter } from './routes/ai'
import { aiItineraryRouter } from './routes/ai-itinerary'
import { aiNewTripRouter } from './routes/ai-new-trip'
import { aiDayRevisionRouter } from './routes/ai-day-revision'
import { requestLog } from './middleware/request-log'
import { journeyRouter } from './routes/journey'
import { tripOriginRouter } from './routes/trip-origin'

export const app = express()

app.use(requestId)
app.use(requestLog)
app.use(cors({
  origin(origin, callback) {
    if (!origin) return callback(null, false)
    const allowed = process.env.CLIENT_URL
    callback(null, Boolean(allowed && origin === new URL(allowed).origin))
  },
  exposedHeaders: ['X-Request-ID'],
}))
app.use(express.json())

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.use('/api/profile', profilesRouter)
app.use('/api/trips', tripsRouter)
app.use('/api', itineraryRouter)
app.use('/api', routingRouter)
app.use('/api', journeyRouter)
app.use('/api', tripOriginRouter)
app.use('/api/places', placesRouter)
app.use('/api/destinations', destinationsRouter)
app.use('/api/favorites', favoritesRouter)
app.use('/api/ai', aiRouter)
app.use('/api/ai/itinerary', aiItineraryRouter)
app.use('/api/ai/new-trip', aiNewTripRouter)
app.use('/api/ai/day-revision', aiDayRevisionRouter)
app.use('/api', notFound)
app.use(handleError)
