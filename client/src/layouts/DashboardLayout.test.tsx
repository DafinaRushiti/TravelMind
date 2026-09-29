import { act, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DashboardLayout } from './DashboardLayout'

jest.mock('../components/Header', () => ({ Header: () => <header>Header</header> }))
jest.mock('../components/Sidebar', () => ({ Sidebar: () => <aside>Sidebar</aside> }))

it('follows keyboard viewport size and panning, then restores page scrolling', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'visualViewport')
  const viewport = Object.assign(new EventTarget(), { height: 650, offsetTop: 0, scale: 1 })
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport })
  const previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'auto'
  const { container, unmount } = render(<MemoryRouter initialEntries={['/ai-guide']}><DashboardLayout>Chat</DashboardLayout></MemoryRouter>)
  const shell = container.firstElementChild as HTMLElement
  try {
    expect(shell.style.height).toBe('650px')
    expect(document.body.style.overflow).toBe('hidden')
    act(() => { viewport.height = 330; viewport.offsetTop = 40; viewport.dispatchEvent(new Event('resize')) })
    expect(shell.style.height).toBe('330px')
    expect(shell.dataset.keyboardOpen).toBe('true')
    expect(shell.style.top).toBe('40px')
    act(() => { viewport.offsetTop = 10; viewport.dispatchEvent(new Event('scroll')) })
    expect(shell.style.top).toBe('10px')
    act(() => { viewport.height = 650; viewport.offsetTop = 0; viewport.dispatchEvent(new Event('resize')) })
    expect(shell.style.height).toBe('650px')
    unmount()
    expect(document.body.style.overflow).toBe('auto')
    expect(shell.style.height).toBe('')
    expect(document.documentElement.style.overflow).not.toBe('hidden')
  } finally {
    unmount()
    document.body.style.overflow = previousOverflow
    if (original) Object.defineProperty(window, 'visualViewport', original)
    else Reflect.deleteProperty(window, 'visualViewport')
  }
})

it('leaves ordinary pages scrollable', () => {
  const before = document.body.style.overflow
  const { container } = render(<MemoryRouter initialEntries={['/trips']}><DashboardLayout>Trips</DashboardLayout></MemoryRouter>)
  expect(document.body.style.overflow).toBe(before)
  expect(container.firstElementChild).not.toHaveClass('fixed')
})
