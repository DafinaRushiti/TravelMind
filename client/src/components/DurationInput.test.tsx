import { fireEvent, render, screen } from '@testing-library/react'
import { DurationInput } from './DurationInput'
it('shows 77 minutes as one hour and seventeen minutes and preserves each part', () => {
  const change = jest.fn()
  render(<DurationInput value="77" onChange={change} />)
  expect(screen.getByLabelText('Duration (hours)')).toHaveValue(1)
  expect(screen.getByLabelText('Duration (minutes)')).toHaveValue(17)
  fireEvent.change(screen.getByLabelText('Duration (hours)'), { target: { value: '2' } })
  expect(change).toHaveBeenLastCalledWith('137')
  fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } })
  expect(change).toHaveBeenLastCalledWith('90')
})
