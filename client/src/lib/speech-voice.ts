const femaleNames = /\b(?:aria|jenny|ava|samantha|zira|susan|sonia|libby|joanna|salli|kimberly|kendra|emma|olivia|victoria|karen|moira|tessa|fiona|serena|heather)\b/i

export function chooseGuideVoice(voices: SpeechSynthesisVoice[], language = 'en'): SpeechSynthesisVoice | null {
  const locale = new RegExp(`^${language}(?:-|_)`, 'i')
  const matching = voices.filter(voice => locale.test(voice.lang) || voice.lang.toLowerCase() === language.toLowerCase())
  const ranked = [...matching].sort((a, b) => {
    const score = (voice: SpeechSynthesisVoice) =>
      (femaleNames.test(voice.name) ? 100 : 0) +
      (/natural|neural|online/i.test(voice.name) ? 20 : 0) +
      (language === 'en' && /^en[-_]us$/i.test(voice.lang) ? 5 : 0) +
      (voice.default ? 1 : 0)
    return score(b) - score(a)
  })
  return ranked[0] ?? null
}
