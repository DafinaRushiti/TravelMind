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
})
