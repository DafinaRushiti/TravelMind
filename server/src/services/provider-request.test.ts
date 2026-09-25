import { fetchProvider } from './provider-request'

describe('provider request limits', () => {
  afterEach(() => jest.restoreAllMocks())

  it('retries one transient server failure using the same deadline', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: false, status: 503 } as Response)
      .mockResolvedValueOnce({ ok: true, status: 200 } as Response)
    await expect(fetchProvider(new URL('https://example.com/places'))).resolves.toMatchObject({ status: 200 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(fetchMock.mock.calls[1][1]?.signal)
  })

  it('does not retry bad requests or exceed two attempts', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 429 } as Response)
    await expect(fetchProvider(new URL('https://example.com/places'))).resolves.toMatchObject({ status: 429 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockClear().mockResolvedValue({ ok: false, status: 503 } as Response)
    await expect(fetchProvider(new URL('https://example.com/places'))).resolves.toMatchObject({ status: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('logs provider usage without URL queries or tokens', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200 } as Response)
    const log = jest.spyOn(console, 'info').mockImplementation(() => undefined)
    await fetchProvider(new URL('https://api.example.com/places?apiKey=secret-value'))
    expect(log).toHaveBeenCalledWith(expect.stringContaining('"provider":"api.example.com"'))
    expect(log.mock.calls[0][0]).not.toContain('secret-value')
    expect(log.mock.calls[0][0]).not.toContain('/places')
  })
})
