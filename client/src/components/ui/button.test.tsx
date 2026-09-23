import { render, screen } from '@testing-library/react'
import { Button } from './button'

describe('Button', () => {
  it('renders an accessible button and respects disabled state', () => {
    render(<Button disabled>Save trip</Button>)
    expect(screen.getByRole('button', { name: 'Save trip' })).toBeDisabled()
  })
})
