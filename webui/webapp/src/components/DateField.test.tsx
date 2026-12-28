import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
