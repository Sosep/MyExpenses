import { fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { todayIso } from '../format'
import { i18n } from '../i18n'
import { DateField, TimeField } from './DateField'

function DateHarness({
  initial,
  min,
  max,
  onChange,
}: {
  initial: string
  min?: string
  max?: string
  onChange?: (value: string) => void
}) {
  const [value, setValue] = useState(initial)
  return (
    <DateField
      ariaLabel="Date"
      value={value}
      min={min}
      max={max}
      onChange={(next) => {
        setValue(next)
        onChange?.(next)
      }}
    />
  )
}

describe('DateField', () => {
  beforeEach(() => {
    i18n.activate('en')
  })

  it('shows the ISO value as dd/mm/yyyy', () => {
    render(<DateField ariaLabel="Date" value="2026-12-31" onChange={() => {}} />)
    expect((screen.getByLabelText('Date') as HTMLInputElement).value).toBe('31/12/2026')
    expect(screen.getByLabelText('Date').getAttribute('type')).toBe('text')
    expect(screen.getByLabelText('Date').getAttribute('inputmode')).toBe('numeric')
  })

  it('auto-formats while typing and emits the ISO date', () => {
    const onChange = vi.fn()
    render(<DateHarness initial="" onChange={onChange} />)
    const input = screen.getByLabelText('Date') as HTMLInputElement
    fireEvent.change(input, { target: { value: '31122026' } })
    expect(input.value).toBe('31/12/2026')
    expect(onChange).toHaveBeenLastCalledWith('2026-12-31')
  })

  it('accepts a pasted ISO date', () => {
    const onChange = vi.fn()
    render(<DateHarness initial="" onChange={onChange} />)
    const input = screen.getByLabelText('Date') as HTMLInputElement
    fireEvent.change(input, { target: { value: '2026-12-31' } })
    expect(input.value).toBe('31/12/2026')
    expect(onChange).toHaveBeenLastCalledWith('2026-12-31')
  })

  it('marks an impossible date invalid and emits nothing', () => {
    const onChange = vi.fn()
    render(<DateHarness initial="2026-12-01" onChange={onChange} />)
    const input = screen.getByLabelText('Date') as HTMLInputElement
    fireEvent.change(input, { target: { value: '31022026' } })
    expect(input.value).toBe('31/02/2026')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.className).toContain('invalid')
    expect(onChange).toHaveBeenLastCalledWith('')
  })

  it('enforces min and max', () => {
    const onChange = vi.fn()
    render(
      <DateHarness initial="2026-12-15" min="2026-12-01" max="2026-12-31" onChange={onChange} />,
    )
    const input = screen.getByLabelText('Date') as HTMLInputElement
    fireEvent.change(input, { target: { value: '15112026' } })
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(onChange).toHaveBeenLastCalledWith('')
    fireEvent.change(input, { target: { value: '15122026' } })
    expect(input.getAttribute('aria-invalid')).toBeNull()
    expect(onChange).toHaveBeenLastCalledWith('2026-12-15')
  })

  it('clears the value when the text is emptied', () => {
    const onChange = vi.fn()
    render(<DateHarness initial="2026-12-31" onChange={onChange} />)
    const input = screen.getByLabelText('Date') as HTMLInputElement
    fireEvent.change(input, { target: { value: '' } })
    expect(input.value).toBe('')
    expect(onChange).toHaveBeenLastCalledWith('')
  })
})

describe('TimeField', () => {
  beforeEach(() => {
    i18n.activate('en')
  })

  it('auto-formats digits and emits HH:MM', () => {
    const onChange = vi.fn()
    function Harness() {
      const [value, setValue] = useState('')
      return (
        <TimeField
          ariaLabel="Time"
          value={value}
          onChange={(next) => {
            setValue(next)
            onChange(next)
          }}
        />
      )
    }
    render(<Harness />)
    const input = screen.getByLabelText('Time') as HTMLInputElement
    fireEvent.change(input, { target: { value: '1230' } })
    expect(input.value).toBe('12:30')
    expect(onChange).toHaveBeenLastCalledWith('12:30')
  })

  it('marks an impossible time invalid', () => {
    const onChange = vi.fn()
    render(<TimeField ariaLabel="Time" value="09:30" onChange={onChange} />)
    const input = screen.getByLabelText('Time') as HTMLInputElement
    fireEvent.change(input, { target: { value: '2460' } })
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(onChange).toHaveBeenLastCalledWith('')
  })
})

describe('DateField calendar popup', () => {
  beforeEach(() => {
    i18n.activate('en')
  })

  it('opens the calendar on focus, navigates months and picks a day', () => {
    const onChange = vi.fn()
    render(<DateHarness initial="2026-12-15" onChange={onChange} />)
    const input = screen.getByLabelText('Date')
    fireEvent.focus(input)
    const dialog = screen.getByRole('dialog', { name: 'Choose date' })
    expect(within(dialog).getByText('December 2026')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Next month' }))
    expect(within(dialog).getByText('January 2027')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Previous month' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Previous month' }))
    expect(within(dialog).getByText('November 2026')).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: /20 November 2026/ }))
    expect(onChange).toHaveBeenLastCalledWith('2026-11-20')
    expect(screen.queryByRole('dialog', { name: 'Choose date' })).toBeNull()
  })

  it('opens from the calendar button and sets today', () => {
    const onChange = vi.fn()
    render(<DateHarness initial="" onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }))
    const dialog = screen.getByRole('dialog', { name: 'Choose date' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Today' }))
    expect(onChange).toHaveBeenLastCalledWith(todayIso())
  })

  it('disables days outside min and max', () => {
    render(<DateHarness initial="2026-12-15" min="2026-12-10" max="2026-12-20" />)
    fireEvent.focus(screen.getByLabelText('Date'))
    const dialog = screen.getByRole('dialog', { name: 'Choose date' })
    expect(within(dialog).getByRole('button', { name: /, 5 December 2026$/ })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: /, 10 December 2026$/ })).toBeEnabled()
    expect(within(dialog).getByRole('button', { name: /, 25 December 2026$/ })).toBeDisabled()
  })

  it('closes with Escape and moves with arrows when open', () => {
    const onChange = vi.fn()
    render(<DateHarness initial="2026-12-15" onChange={onChange} />)
    const input = screen.getByLabelText('Date')
    fireEvent.focus(input)
    expect(screen.getByRole('dialog', { name: 'Choose date' })).toBeInTheDocument()
    fireEvent.keyDown(input, { key: 'ArrowRight' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith('2026-12-16')
    fireEvent.focus(input)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Choose date' })).toBeNull()
  })

  it('jumps to the month of a typed date', () => {
    render(<DateHarness initial="2026-12-15" />)
    const input = screen.getByLabelText('Date')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '03032026' } })
    expect(within(screen.getByRole('dialog', { name: 'Choose date' })).getByText('March 2026')).toBeInTheDocument()
  })
})

describe('TimeField 24h picker', () => {
  beforeEach(() => {
    i18n.activate('en')
  })

  it('offers 00-23 hours and 00-59 minutes and picks a 24h time', () => {
    const onChange = vi.fn()
    function Harness() {
      const [value, setValue] = useState('09:30')
      return (
        <TimeField
          ariaLabel="Time"
          value={value}
          onChange={(next) => {
            setValue(next)
            onChange(next)
          }}
        />
      )
    }
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: 'Open time picker' }))
    const dialog = screen.getByRole('dialog', { name: 'Choose time' })
    const hours = within(dialog).getByRole('listbox', { name: 'Hours' })
    const minutes = within(dialog).getByRole('listbox', { name: 'Minutes' })
    expect(within(hours).getAllByRole('option')).toHaveLength(24)
    expect(within(minutes).getAllByRole('option')).toHaveLength(60)
    expect(dialog.textContent).not.toMatch(/AM|PM/)
    fireEvent.click(within(hours).getByRole('option', { name: '14' }))
    expect(onChange).toHaveBeenLastCalledWith('14:30')
    fireEvent.click(within(minutes).getByRole('option', { name: '05' }))
    expect(onChange).toHaveBeenLastCalledWith('14:05')
    expect(screen.queryByRole('dialog', { name: 'Choose time' })).toBeNull()
    expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('14:05')
  })
})
