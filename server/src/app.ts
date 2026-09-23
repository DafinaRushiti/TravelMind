import cors from 'cors'
import express from 'express'
import { profilesRouter } from './profiles'
import { handleError, notFound, requestId } from './errors'

export const app = express()

app.use(requestId)
app.use(cors({ exposedHeaders: ['X-Request-ID'] }))
app.use(express.json())

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' })
})

app.use('/api/profile', profilesRouter)
app.use('/api', notFound)
app.use(handleError)
