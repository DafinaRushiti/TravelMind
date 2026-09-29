import { chooseGuideVoice } from './speech-voice'

const voice = (name: string, lang: string, voiceURI = name) => ({ name, lang, voiceURI, default: false }) as SpeechSynthesisVoice

it('prefers a natural sounding named female English voice', () => {
  const voices = [voice('Microsoft David', 'en-US'), voice('Microsoft Aria Online (Natural)', 'en-US'), voice('Microsoft Sonia', 'en-GB')]
  expect(chooseGuideVoice(voices)?.name).toContain('Aria')
})

it('uses an English fallback when a preferred voice is unavailable', () => {
  expect(chooseGuideVoice([voice('French', 'fr-FR'), voice('English default', 'en-GB')])?.name).toBe('English default')
  expect(chooseGuideVoice([voice('French', 'fr-FR')])).toBeNull()
})

it('selects a voice matching the app language when one is available', () => {
  expect(chooseGuideVoice([voice('English', 'en-US'), voice('Deutsch', 'de-DE')], 'de')?.name).toBe('Deutsch')
  expect(chooseGuideVoice([voice('Albanian', 'sq-AL')], 'sq')?.name).toBe('Albanian')
})
