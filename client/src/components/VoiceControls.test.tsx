import { act, fireEvent, render, screen } from '@testing-library/react'
import { ReadAloudButton, VoiceInputButton } from './VoiceControls'

const start = jest.fn()
const stop = jest.fn()
const abort = jest.fn()
let recognition: { lang: string; onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null } | null = null
const Recognition = jest.fn().mockImplementation(() => {
  recognition = { lang: '', onresult: null, onerror: null, onend: null }
  return { ...recognition, start, stop, abort, set lang(value: string) { if (recognition) recognition.lang = value }, get lang() { return recognition?.lang ?? '' }, set onresult(value) { if (recognition) recognition.onresult = value }, get onresult() { return recognition?.onresult ?? null }, set onerror(value) { if (recognition) recognition.onerror = value }, get onerror() { return recognition?.onerror ?? null }, set onend(value) { if (recognition) recognition.onend = value }, get onend() { return recognition?.onend ?? null } }
})
const speak = jest.fn()
const cancel = jest.fn()
const pause = jest.fn()
const resume = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  recognition = null
  Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: Recognition })
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak, cancel, pause, resume, getVoices: () => [{ name: 'German voice', lang: 'de-DE', voiceURI: 'de', default: true }], addEventListener: jest.fn(), removeEventListener: jest.fn() } })
  Object.defineProperty(global, 'SpeechSynthesisUtterance', { configurable: true, value: jest.fn().mockImplementation(text => ({ text })) })
})

it('dictates into the composer in the selected language and leaves sending to the traveler', () => {
  const onTranscript = jest.fn()
  render(<VoiceInputButton language="sq" onTranscript={onTranscript} />)
  fireEvent.click(screen.getByRole('button', { name: 'Fol' }))
  expect(Recognition).toHaveBeenCalled()
  expect(recognition?.lang).toBe('sq-AL')
  act(() => recognition?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'Ku ndodhet muzeu?' } }] }))
  expect(onTranscript).toHaveBeenCalledWith('Ku ndodhet muzeu?')
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Ndalo dëgjimin' }))
  expect(stop).toHaveBeenCalled()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

it('shows a microphone icon instead of the Speak label while remaining accessible', () => {
  render(<VoiceInputButton language="en" onTranscript={jest.fn()} />)
  const button = screen.getByRole('button', { name: 'Speak' })
  expect(button.querySelector('svg')).toBeInTheDocument()
  expect(button.textContent?.trim()).toBe('')
  fireEvent.click(button)
  const listeningButton = screen.getByRole('button', { name: 'Stop listening' })
  expect(listeningButton).toHaveAttribute('aria-pressed', 'true')
  expect(listeningButton).toHaveClass('motion-safe:animate-pulse')
  expect(listeningButton.querySelector('svg')).toBeInTheDocument()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  fireEvent.click(listeningButton)
  expect(screen.getByRole('button', { name: 'Speak' })).toHaveAttribute('aria-pressed', 'false')
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

it('reports a blocked microphone without sending a chat message', () => {
  render(<VoiceInputButton language="en" onTranscript={jest.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Speak' }))
  act(() => recognition?.onerror?.({ error: 'not-allowed' }))
  expect(screen.getByRole('status')).toHaveTextContent('Microphone access was denied')
})

it('distinguishes a blocked speech service from denied microphone access', () => {
  render(<VoiceInputButton language="en" onTranscript={jest.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: 'Speak' }))
  act(() => recognition?.onerror?.({ error: 'service-not-allowed' }))
  expect(screen.getByRole('status')).toHaveTextContent('Speech recognition is unavailable or blocked')
})

it('ignores callbacks from a stopped recording after a new one starts', () => {
  type Session = { onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onerror: ((event: { error: string }) => void) | null; onend: (() => void) | null; stop: jest.Mock }
  const sessions: Session[] = []
  Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: jest.fn().mockImplementation(() => {
    const session: Session & { start: jest.Mock; abort: jest.Mock; lang: string; interimResults: boolean; continuous: boolean } = { lang: '', interimResults: false, continuous: false, onresult: null, onerror: null, onend: null, start: jest.fn(), stop: jest.fn(), abort: jest.fn() }
    sessions.push(session)
    return session
  }) })
  const onTranscript = jest.fn()
  render(<VoiceInputButton language="en" onTranscript={onTranscript} />)
  fireEvent.click(screen.getByRole('button', { name: 'Speak' }))
  fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }))
  fireEvent.click(screen.getByRole('button', { name: 'Speak' }))
  expect(sessions).toHaveLength(2)
  act(() => sessions[0].onend?.())
  expect(screen.getByRole('button', { name: 'Stop listening' })).toHaveAttribute('aria-pressed', 'true')
  act(() => sessions[0].onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'old message' } }] }))
  act(() => sessions[1].onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'new message' } }] }))
  expect(onTranscript).toHaveBeenCalledTimes(1)
  expect(onTranscript).toHaveBeenCalledWith('new message')
  fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }))
  expect(sessions[1].stop).toHaveBeenCalledTimes(1)
})

it('reads an assistant message aloud in the selected language and can stop playback', () => {
  render(<ReadAloudButton language="de" text={'Visit **the museum**. [Details](https://example.com)'} />)
  fireEvent.click(screen.getByRole('button', { name: 'Vorlesen' }))
  expect(speak).toHaveBeenCalled()
  expect(speak.mock.calls[0][0]).toMatchObject({ text: 'Visit the museum. Details', lang: 'de-DE', voice: { name: 'German voice' } })
  fireEvent.click(screen.getByRole('button', { name: 'Vorlesen stoppen' }))
  expect(cancel).toHaveBeenCalled()
})
