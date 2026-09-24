import { render, screen } from '@testing-library/react'
import { AssistantReply } from './AssistantReply'

it('formats simple assistant text without treating model HTML or unsafe links as markup', () => {
  const { container } = render(<AssistantReply content={'# Day plan\n- **Museum** at *ten*\n1. `Lunch`\n[Details](https://example.com/plan)\n[bad](javascript:alert) <img src=x onerror=alert(1)>'} />)
  expect(screen.getByText('Museum').tagName).toBe('STRONG')
  expect(screen.getByText('ten').tagName).toBe('EM')
  expect(screen.getByText('Lunch').tagName).toBe('CODE')
  expect(screen.getByRole('link', { name: 'Details' })).toHaveAttribute('href', 'https://example.com/plan')
  expect(screen.queryByRole('link', { name: 'bad' })).not.toBeInTheDocument()
  expect(container.querySelector('img')).toBeNull()
  expect(container).toHaveTextContent('<img src=x onerror=alert(1)>')
})
