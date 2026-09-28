export function placesForGuidedDay<T extends { id: string }>(places: T[], selectedDate: string, dates: string[], plannedDates: string[], fixedStops: { day_date: string; place_id: string }[] = []) {
  const openDays = dates.filter(date => !plannedDates.includes(date))
  if (!openDays.includes(selectedDate)) return []
  const reserved = fixedStops.filter(stop => stop.day_date === selectedDate).map(stop => stop.place_id)
  const free = places.filter(place => !fixedStops.some(stop => stop.place_id === place.id))
  const quota = Math.ceil(free.length / openDays.length)
  return [...places.filter(place => reserved.includes(place.id)), ...free.slice(0, quota)]
}
