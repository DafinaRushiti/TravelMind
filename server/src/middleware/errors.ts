import { randomUUID } from 'node:crypto'
import type { ErrorRequestHandler, RequestHandler, Response } from 'express'

export function sendError(response: Response, status: number, code: string, message: string, details?: Record<string, unknown>) {
  response.status(status).json({ error: { code, message, requestId: response.locals.requestId as string, ...(details ? { details } : {}) } })
}

export const requestId: RequestHandler = (_request, response, next) => {
  const id = randomUUID()
  response.locals.requestId = id
  response.setHeader('X-Request-ID', id)
  next()
}

export const notFound: RequestHandler = (_request, response) => {
  sendError(response, 404, 'NOT_FOUND', 'Endpoint not found.')
}

export const handleError: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (response.headersSent) return
  if (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.parse.failed') {
    sendError(response, 400, 'INVALID_JSON', 'Request body must be valid JSON.')
    return
  }
  if (typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.too.large') {
    sendError(response, 413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.')
    return
  }
  sendError(response, 500, 'INTERNAL_ERROR', 'An unexpected server error occurred.')
}
