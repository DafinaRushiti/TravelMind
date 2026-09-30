import { useEffect, useRef, useState } from 'react'
import { chooseGuideVoice } from '../lib/speech-voice'
import type { Language } from '../lib/language'
import { Button } from './ui/button'

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } }
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> }
type RecognitionError = { error: string }
type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionError) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type SpeechWindow = Window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }

const speechLocale: Record<Language, string> = { en: 'en-US', sq: 'sq-AL', de: 'de-DE' }
const voiceCopy: Record<Language, { speak: string; stopListening: string; blocked: string; serviceUnavailable: string; failed: string; couldNotStart: string; unavailable: string; read: string; stopReading: string; playbackError: string }> = {
  en: { speak: 'Speak', stopListening: 'Stop listening', blocked: 'Microphone access was denied. Allow this site to use the microphone in your browser and phone settings, then try again.', serviceUnavailable: 'Speech recognition is unavailable or blocked in this browser. You can use keyboard dictation instead.', failed: 'Voice input stopped. You can type your message instead.', couldNotStart: 'Could not start voice input. Check microphone access and try again.', unavailable: 'Voice input is not available in this browser.', read: 'Read aloud', stopReading: 'Stop reading', playbackError: 'Audio could not play. You can still read this message.' },
  sq: { speak: 'Fol', stopListening: 'Ndalo dëgjimin', blocked: 'Mikrofoni nuk u lejua. Lejojeni për këtë faqe te cilësimet e shfletuesit dhe telefonit, pastaj provoni sërish.', serviceUnavailable: 'Njohja e të folurit nuk ofrohet ose është bllokuar në këtë shfletues. Mund të përdorni diktimin e tastierës.', failed: 'Dëgjimi u ndal. Mund ta shkruani mesazhin.', couldNotStart: 'Dëgjimi nuk nisi. Kontrolloni mikrofonin dhe provoni sërish.', unavailable: 'Dëgjimi me zë nuk ofrohet në këtë shfletues.', read: 'Lexo me zë', stopReading: 'Ndalo leximin', playbackError: 'Audioja nuk u luajt. Mund ta lexoni mesazhin.' },
  de: { speak: 'Sprechen', stopListening: 'Aufnahme beenden', blocked: 'Der Mikrofonzugriff wurde verweigert. Erlauben Sie ihn für diese Website im Browser und in den Telefoneinstellungen und versuchen Sie es erneut.', serviceUnavailable: 'Spracherkennung ist in diesem Browser nicht verfügbar oder blockiert. Sie können die Diktierfunktion der Tastatur verwenden.', failed: 'Spracherkennung beendet. Sie können Ihre Nachricht auch tippen.', couldNotStart: 'Spracherkennung konnte nicht starten. Prüfen Sie den Mikrofonzugriff.', unavailable: 'Spracheingabe ist in diesem Browser nicht verfügbar.', read: 'Vorlesen', stopReading: 'Vorlesen stoppen', playbackError: 'Audio konnte nicht abgespielt werden. Sie können die Nachricht lesen.' },
}
function recognitionConstructor(): SpeechWindow['SpeechRecognition'] | SpeechWindow['webkitSpeechRecognition'] {
  if (typeof window === 'undefined') return undefined
  const speechWindow = window as SpeechWindow
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
}

export function VoiceInputButton({ language, disabled = false, onTranscript }: { language: Language; disabled?: boolean; onTranscript: (transcript: string) => void }) {
  const [listening, setListening] = useState(false)
  const [status, setStatus] = useState('')
  const copy = voiceCopy[language]
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  const Constructor = recognitionConstructor()

  useEffect(() => () => { recognition.current?.abort(); recognition.current = null }, [])
  useEffect(() => { if (disabled && listening) { recognition.current?.stop(); setListening(false); setStatus('') } }, [disabled, listening])

  function toggle() {
    if (listening) { recognition.current?.stop(); setListening(false); setStatus(''); return }
    if (!Constructor) { setStatus(copy.unavailable); return }
    const active = new Constructor()
    active.lang = speechLocale[language]
    active.interimResults = false
    active.continuous = true
    active.onresult = event => {
      if (recognition.current !== active) return
      const transcript = Array.from(event.results).slice(event.resultIndex).filter(result => result.isFinal).map(result => result[0].transcript.trim()).filter(Boolean).join(' ')
      if (transcript) onTranscript(transcript)
    }
    active.onerror = event => {
      if (recognition.current !== active) return
      setListening(false)
      setStatus(event.error === 'not-allowed' ? copy.blocked : event.error === 'service-not-allowed' ? copy.serviceUnavailable : copy.failed)
    }
    active.onend = () => {
      if (recognition.current !== active) return
      setListening(false); recognition.current = null
    }
    recognition.current = active
    setStatus('')
    setListening(true)
    try { active.start() } catch { if (recognition.current === active) recognition.current = null; setListening(false); setStatus(copy.couldNotStart) }
  }

  return <div className="flex shrink-0 flex-col items-end gap-1">
    <Button type="button" size="icon" variant={listening ? 'secondary' : 'outline'} className={listening ? 'ring-2 ring-teal-500 motion-safe:animate-pulse' : undefined} aria-label={listening ? copy.stopListening : copy.speak} aria-pressed={listening} title={listening ? copy.stopListening : copy.speak} disabled={disabled} onClick={toggle}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5"><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8" /></svg>
    </Button>
    {status && <span role="status" className="max-w-48 text-right text-[10px] leading-tight text-slate-600">{status}</span>}
  </div>
}

function speechText(content: string) {
  return content
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/[>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function ReadAloudButton({ text, language }: { text: string; language: Language }) {
  const [speaking, setSpeaking] = useState(false)
  const [status, setStatus] = useState('')
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const copy = voiceCopy[language]
  const utterance = useRef<SpeechSynthesisUtterance | null>(null)
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'

  useEffect(() => {
    if (!supported) return
    const synthesis = window.speechSynthesis
    const refresh = () => setVoices(synthesis.getVoices())
    refresh()
    synthesis.addEventListener?.('voiceschanged', refresh)
    return () => {
      synthesis.removeEventListener?.('voiceschanged', refresh)
      if (utterance.current) synthesis.cancel()
    }
  }, [supported])

  function toggle() {
    if (!supported) { setStatus('Read aloud is not available in this browser.'); return }
    if (speaking) { window.speechSynthesis.cancel(); utterance.current = null; setSpeaking(false); return }
    window.speechSynthesis.cancel()
    const next = new SpeechSynthesisUtterance(speechText(text))
    const voice = chooseGuideVoice(voices, language)
    if (voice) next.voice = voice
    next.lang = voice?.lang ?? ({ en: 'en-US', sq: 'sq-AL', de: 'de-DE' } satisfies Record<Language, string>)[language]
    next.rate = 0.96
    next.onend = () => { utterance.current = null; setSpeaking(false) }
    next.onerror = () => { utterance.current = null; setSpeaking(false); setStatus(copy.playbackError) }
    utterance.current = next
    setStatus('')
    setSpeaking(true)
    window.speechSynthesis.speak(next)
  }

  if (!supported) return null
  return <div className="mt-2 flex items-center gap-2">
    <Button type="button" size="sm" variant="outline" aria-label={speaking ? copy.stopReading : copy.read} onClick={toggle}>{speaking ? copy.stopReading : copy.read}</Button>
    {status && <span role="status" className="text-xs text-slate-600">{status}</span>}
  </div>
}
