import * as provider from './ai-provider-request'
import { resolveRequestedPlaceMix } from './requested-place-mix-service'

afterEach(() => jest.restoreAllMocks())
it.each([{ meals: 2, cafes: 1, sights: 2 }, { meals: 0, cafes: 2, sights: 2 }, { meals: 2, cafes: 0, sights: 1 }])('retains explicit mix %j without filling default cafes or meals', async mix => {
  jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ mix }) } }] }) } as Response)
  expect(await resolveRequestedPlaceMix(['requested mix'], mix.meals + mix.cafes + mix.sights)).toEqual(mix)
})
it('rejects count mismatch and invalid provider output after bounded repair', async () => {
  const call = jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"mix":{"meals":2,"cafes":2,"sights":2}}' } }] }) } as Response)
  await expect(resolveRequestedPlaceMix(['five stops'], 5)).rejects.toThrow('Invalid requested mix')
  expect(call).toHaveBeenCalledTimes(2)
})
it('keeps broad interests unconstrained instead of inventing a category mix', async () => {
  jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"mix":null}' } }] }) } as Response)
  expect(await resolveRequestedPlaceMix(['art'], 3)).toBeNull()
})
