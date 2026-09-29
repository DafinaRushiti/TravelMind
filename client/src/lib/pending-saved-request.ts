export interface PendingSavedRequest {
  id: number
  tripId: string
  dayIds: string[]
  original: string
  answers: string[]
  phase: 'finding' | 'clarifying' | 'failed' | 'review'
}

export function pendingPreferences(task: PendingSavedRequest) {
  const earlier = task.answers.slice(0, -1)
  const original = task.original + (earlier.length ? ` Additional details: ${earlier.join('; ')}` : '')
  return original + (task.answers.length ? `. Clarification: ${task.answers.at(-1)}` : '')
}

export function pendingReply(message: string): 'cancel' | 'day' | 'answer' | 'other' {
  const text = message.trim().toLowerCase()
  if (/^(?:cancel|never mind|nevermind|stop|forget it)[.!]*$/.test(text)) return 'cancel'
  if (/^(?:(?:actually|instead|no|sorry)[, ]+)?(?:for |on |make it )?days?\s+\d+(?:\s*(?:and|&)\s*\d+)?[.!]*$/.test(text)) return 'day'
  if (/^(?:what|why|where|who|how|tell|explain|is|are|does|can)\b/.test(text)) return 'other'
  if (/\b(?:add|remove|move|change|plan)\b/.test(text)) return 'other'
  if (/\b(?:sights?|museums?|monuments?|cafes?|caffe|coffee|coffe|restaurants?|food|breakfast|lunch|dinner|parks?|nature|shopping|surprise me|choose for me)\b/.test(text) || /^(?:at )?\d{1,2}(?::\d{2})?(?:\s*(?:am|pm|o clock))?[.!]*$/.test(text)) return 'answer'
  return 'other'
}

export function correctPendingDays(task: PendingSavedRequest, dayIds: string[]) {
  // Day routing is explicit; old day references must not conflict with corrections.
  return { ...task, dayIds, original: task.original.replace(/\bdays?\s+\d+(?:\s*(?:and|&)\s*\d+)?/gi, 'the requested day'), answers: task.answers.map(answer => answer.replace(/\bdays?\s+\d+(?:\s*(?:and|&)\s*\d+)?/gi, 'the requested day')) }
}
