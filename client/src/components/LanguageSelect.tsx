import { useLanguage } from '../lib/language'

export function LanguageSelect({ compact = false }: { compact?: boolean }) {
  const { language, setLanguage, t } = useLanguage()
  return <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
    {!compact && <span>{t('language')}</span>}
    <select aria-label={t('language')} value={language} onChange={event => setLanguage(event.target.value as typeof language)} className="min-h-10 rounded-lg border border-slate-200 bg-white px-2 text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-700">
      <option value="en">English</option><option value="sq">Shqip</option><option value="de">Deutsch</option>
    </select>
  </label>
}
