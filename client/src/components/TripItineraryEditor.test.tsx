import { fireEvent, render, screen } from '@testing-library/react'
import { TripItineraryEditor, validateEditableTripPlans } from './TripItineraryEditor'
import type { DayPlanPreview } from './NewTripDayPreview'

const trip = { destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' as const, timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }, { date: '2028-02-29', day_number: 2 }], saved: false as const }
const plan: DayPlanPreview = { destination: trip.destination, day_date: '2028-02-28', items: [{ place_id: 'geo-1', name: 'Museum', address: 'Barcelona', latitude: 41.4, longitude: 2.17, start_time: '09:00', duration_minutes: 60, duration_is_suggestion: true }], route: null, route_unavailable: false, saved: false }

it('moves a verified stop to another day and exposes editable times', () => {
  const onChange = jest.fn()
  render(<TripItineraryEditor trip={trip} plans={[plan]} onChange={onChange} />)
  expect(screen.getByRole('spinbutton', { name: 'Museum duration' })).toHaveValue(60)
  fireEvent.change(screen.getByRole('combobox', { name: 'Museum day' }), { target: { value: '2028-02-29' } })
  expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ day_date: '2028-02-29', items: [expect.objectContaining({ place_id: 'geo-1' })] })])
  expect(screen.getByRole('button', { name: 'Day 2' })).toHaveAttribute('aria-pressed', 'true')
})

it('shows one day at a time while retaining the other day in the draft', () => {
  const secondDay = { ...plan, day_date: '2028-02-29', items: [{ ...plan.items[0], place_id: 'geo-2', name: 'Cathedral' }] }
  render(<TripItineraryEditor trip={trip} plans={[plan, secondDay]} onChange={jest.fn()} />)
  expect(screen.getByText('Museum')).toBeInTheDocument()
  expect(screen.queryByText('Cathedral')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Day 2' }))
  expect(screen.getByText('Cathedral')).toBeInTheDocument()
  expect(screen.queryByText('Museum')).not.toBeInTheDocument()
})

it('rejects overlaps and duplicate places across days before confirmation', () => {
  expect(validateEditableTripPlans([{ ...plan, items: [...plan.items, { ...plan.items[0], place_id: 'geo-2', start_time: '09:30' }] }], trip)).toMatch(/overlapping/)
  expect(validateEditableTripPlans([plan, { ...plan, day_date: '2028-02-29' }], trip)).toMatch(/only once/)
})

it('requires an explicit choice before moving a fixed plan', () => {
  const onChange = jest.fn()
  const fixedPlan = { ...plan, items: [{ ...plan.items[0], is_fixed: true }] }
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false)
  render(<TripItineraryEditor trip={trip} plans={[fixedPlan]} onChange={onChange} />)
  fireEvent.change(screen.getByRole('combobox', { name: 'Museum day' }), { target: { value: '2028-02-29' } })
  expect(confirm).toHaveBeenCalled()
  expect(onChange).not.toHaveBeenCalled()
  confirm.mockReturnValue(true)
  fireEvent.change(screen.getByRole('combobox', { name: 'Museum day' }), { target: { value: '2028-02-29' } })
  expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ day_date: '2028-02-29', items: [expect.objectContaining({ place_id: 'geo-1', is_fixed: false })] })])
  confirm.mockRestore()
})
