import { currentLanguage, type Language } from './language'

const generic: Record<Exclude<Language, 'en'>, string> = {
  sq: 'Kërkesa nuk u përfundua. Provo përsëri ose kontrollo detajet e planit.',
  de: 'Die Anfrage konnte nicht abgeschlossen werden. Versuche es erneut oder prüfe die Plandetails.',
}

const messages: Record<string, { sq: string; de: string }> = {
  NOT_FOUND: { sq: 'Nuk u gjet.', de: 'Nicht gefunden.' },
  TRIP_NOT_FOUND: { sq: 'Udhëtimi nuk u gjet.', de: 'Reise nicht gefunden.' },
  DAY_NOT_FOUND: { sq: 'Dita e udhëtimit nuk u gjet.', de: 'Reisetag nicht gefunden.' },
  UNAUTHORIZED: { sq: 'Hyr përsëri për të vazhduar.', de: 'Melde dich erneut an, um fortzufahren.' },
  FORBIDDEN: { sq: 'Nuk ke leje për këtë veprim.', de: 'Du hast keine Berechtigung für diese Aktion.' },
  INTERNAL_ERROR: { sq: 'Ndodhi një gabim i papritur. Provo përsëri.', de: 'Ein unerwarteter Fehler ist aufgetreten. Versuche es erneut.' },
  AI_NOT_CONFIGURED: { sq: 'Udhërrëfyesi AI nuk është konfiguruar ende.', de: 'Der KI-Reiseführer ist noch nicht eingerichtet.' },
  AI_DAILY_LIMIT: { sq: 'U arrit kufiri ditor i AI. Provo nesër.', de: 'Das tägliche KI-Limit ist erreicht. Versuche es morgen.' },
  AI_CONCURRENT_LIMIT: { sq: 'Një përgjigje AI është në përgatitje. Provo së shpejti.', de: 'Eine KI-Antwort wird bereits vorbereitet. Versuche es gleich erneut.' },
  AI_USAGE_UNAVAILABLE: { sq: 'AI nuk është përkohësisht i disponueshëm. Provo së shpejti.', de: 'Die KI ist vorübergehend nicht verfügbar. Versuche es gleich erneut.' },
  JOURNEY_UNAVAILABLE: { sq: 'Nuk u kontrollua ecuria e udhëtimit. Provo përsëri.', de: 'Der Reisefortschritt konnte nicht geprüft werden. Versuche es erneut.' },
  JOURNEY_CHANGED: { sq: 'Udhëtimi ndryshoi. Shiko Planin dhe vazhdo udhëtimin.', de: 'Die Reise wurde geändert. Prüfe den Plan und setze die Reise fort.' },
  JOURNEY_COMPLETE: { sq: 'Kjo ditë ka përfunduar. Zgjidh një ditë tjetër.', de: 'Dieser Tag ist abgeschlossen. Wähle einen anderen Tag.' },
  AI_REVISION_STALE: { sq: 'Udhëtimi ndryshoi. Përgatit një rishikim të ri.', de: 'Die Reise wurde geändert. Erstelle eine neue Überarbeitung.' },
  AI_REVISION_EXPIRED: { sq: 'Rishikimi skadoi. Përgatit një të ri.', de: 'Die Überarbeitung ist abgelaufen. Erstelle eine neue.' },
  SAVED_PLAN_EXPIRED: { sq: 'Ky propozim skadoi. Përgatit një shqyrtim të ri.', de: 'Dieser Vorschlag ist abgelaufen. Erstelle eine neue Prüfung.' },
  SAVED_DAY_CLARIFICATION: { sq: 'Çfarë lloj ndalese do të shtosh? Mund të shkruash edhe orën.', de: 'Welche Art von Stopp möchtest du hinzufügen? Du kannst auch eine Uhrzeit angeben.' },
  SAVED_DAY_EXISTING_SCHEDULE_CONFLICT: { sq: 'Ndalesat nuk përshtaten me oraret ekzistuese. Ndrysho kërkesën ose kontrollo oraret në Plan.', de: 'Die Stopps passen nicht zu den bestehenden Zeiten. Ändere die Anfrage oder prüfe die Zeiten im Plan.' },
  SAVED_DAY_INFEASIBLE: { sq: 'Këto ndalesa nuk përshtaten me vizitat dhe ecjen e planifikuar. Provo më pak ndalesa.', de: 'Diese Stopps passen nicht zu Besuchen und Fußweg. Versuche weniger Stopps.' },
  SAVED_DAY_NOT_ENOUGH_PLACES: { sq: 'Nuk ka mjaft vende të verifikuara. Provo më pak ndalesa ose interesa të tjera.', de: 'Es gibt nicht genug geprüfte Orte. Versuche weniger Stopps oder andere Interessen.' },
  DESTINATIONS_UNAVAILABLE: { sq: 'Kërkimi i destinacionit nuk është përkohësisht i disponueshëm.', de: 'Die Zielsuche ist vorübergehend nicht verfügbar.' },
  DESTINATION_UNRESOLVED: { sq: 'Destinacioni nuk u verifikua. Kontrollo qytetin dhe shtetin.', de: 'Das Reiseziel konnte nicht geprüft werden. Prüfe Stadt und Land.' },
}

export function localizedApiError(message: string, code?: string, language = currentLanguage()): string {
  if (language === 'en') return message
  return code && messages[code] ? messages[code][language] : generic[language]
}
