import type { RequestHandler } from 'express'

export const requestLog: RequestHandler = (request, response, next) => {
  const started = process.hrtime.bigint()
  response.on('finish', () => {
    const route = request.route?.path
    const operation = typeof route === 'string' ? `${request.baseUrl}${route}` : 'unmatched'
    console.info(JSON.stringify({
      event: 'http_request',
      requestId: response.locals.requestId as string,
      method: request.method,
      operation,
      status: response.statusCode,
      durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1_000_000),
    }))
  })
  next()
}
