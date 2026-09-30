import { fireEvent, render, screen } from '@testing-library/react'
import { TripBrief, type TripBriefValue } from './TripBrief'

it('offers optional walking choices without imposing a five-stop input cap', () => {
  const value: TripBriefValue = { destination: 'Prizren', start_date: '2026-09-29', end_date: '2026-10-01', selected_day: null, interests: [], pace: null, commitments: [] }
  const onChange = jest.fn()
  render(<TripBrief value={value} onChange={onChange} onDiscard={jest.fn()} />)
  expect(screen.getByRole('spinbutton', { name: 'Brief places per day' })).not.toHaveAttribute('max')
  expect(screen.getByRole('button', { name: 'Balanced' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Less walking' }))
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ max_walking_km: 2.5 }))
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Brief places per day' }), { target: { value: '9' } })
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ stops_per_day: 9 }))
})
