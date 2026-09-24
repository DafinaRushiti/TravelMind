import type { ReactNode } from 'react'

const inlinePattern = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[^\]\n]+\]\([^\s)\n]+\))/g

function inline(content: string): ReactNode[] {
  return content.split(inlinePattern).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    if (part.startsWith('*') && part.endsWith('*')) return <em key={index}>{part.slice(1, -1)}</em>
    if (part.startsWith('`') && part.endsWith('`')) return <code key={index} className="rounded bg-slate-200 px-1">{part.slice(1, -1)}</code>
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
    if (link) {
      try {
        const url = new URL(link[2])
        if (url.protocol === 'https:' || url.protocol === 'http:') return <a key={index} href={url.href} target="_blank" rel="noopener noreferrer" className="font-medium text-teal-800 underline">{link[1]}</a>
      } catch { /* Untrusted or incomplete links are shown as text. */ }
    }
    return part
  })
}

export function AssistantReply({ content }: { content: string }) {
  return <div className="space-y-1">{content.split('\n').map((line, index) => {
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line)
    const numbered = /^\s*(\d{1,2})\.\s+(.+)$/.exec(line)
    if (bullet || numbered) return <div key={index} className="flex gap-2"><span aria-hidden="true">{numbered ? `${numbered[1]}.` : '•'}</span><span>{inline((bullet ?? numbered)![bullet ? 1 : 2])}</span></div>
    const heading = /^\s*#{1,3}\s+(.+)$/.exec(line)
    return <div key={index} className={line ? '' : 'min-h-3'}>{heading ? <strong>{inline(heading[1])}</strong> : inline(line)}</div>
  })}</div>
}
