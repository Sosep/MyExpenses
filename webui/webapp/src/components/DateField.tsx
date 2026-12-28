import { useEffect, useRef, useState } from 'react'
import { t } from '@lingui/core/macro'
import {
  autoFormatDateInput,
  autoFormatTimeInput,
  formatDateInput,
  formatTimeInput,
  parseDateInput,
  parseTimeInput,
} from '../dateInput'

interface DateFieldProps {
  value: string
  onChange: (iso: string) => void
  ariaLabel: string
  min?: string
  max?: string
  placeholder?: string
  className?: string
  disabled?: boolean
  /** Error coming from the parent (e.g. a failed save) shown on the field. */
  invalid?: boolean
}

interface TimeFieldProps {
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  placeholder?: string
  className?: string
  disabled?: boolean
  invalid?: boolean
}

/**
 * Date as typed text (dd/mm/yyyy): digits get their slashes automatically,
 * localized or ISO dates can be pasted, and only a real date within [min] and
 * [max] is emitted. While the text is incomplete or impossible the field stays
 * marked invalid and the parent sees an empty value, like a cleared field.
 */
export function DateField({
  value,
  onChange,
  ariaLabel,
  min,
  max,
  placeholder,
  className,
  disabled,
  invalid: externalInvalid,
}: DateFieldProps) {
  const [text, setText] = useState(() => formatDateInput(value))
  const [invalid, setInvalid] = useState(false)
  const emitted = useRef(value)

  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value
      setText(formatDateInput(value))
      setInvalid(false)
    }
  }, [value])

  function emit(next: string) {
    emitted.current = next
    onChange(next)
  }

  function handleChange(raw: string) {
    const formatted = autoFormatDateInput(raw)
    setText(formatted)
    if (!formatted.trim()) {
      setInvalid(false)
      if (emitted.current !== '') emit('')
      return
    }
    const iso = parseDateInput(formatted)
    const outOfRange =
      iso !== null && ((min !== undefined && iso < min) || (max !== undefined && iso > max))
    if (iso === null || outOfRange) {
      setInvalid(true)
      if (emitted.current !== '') emit('')
      return
    }
    setInvalid(false)
    if (emitted.current !== iso) emit(iso)
  }

  const invalidClass = invalid || externalInvalid

  return (
    <input
      type="text"
      className={`input ${invalidClass ? 'invalid' : ''} ${className ?? ''}`.trim()}
      inputMode="numeric"
      autoComplete="off"
      aria-label={ariaLabel}
      aria-invalid={invalidClass || undefined}
      placeholder={placeholder ?? t`dd/mm/yyyy`}
      value={text}
      disabled={disabled}
      onChange={(event) => handleChange(event.target.value)}
    />
  )
}

/** Time as typed text (HH:MM) with the same contract as [DateField]. */
export function TimeField({
  value,
  onChange,
  ariaLabel,
  placeholder,
  className,
  disabled,
  invalid: externalInvalid,
}: TimeFieldProps) {
  const [text, setText] = useState(() => formatTimeInput(value))
  const [invalid, setInvalid] = useState(false)
  const emitted = useRef(value)

  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value
      setText(formatTimeInput(value))
      setInvalid(false)
    }
  }, [value])

  function emit(next: string) {
    emitted.current = next
    onChange(next)
  }

  function handleChange(raw: string) {
    const formatted = autoFormatTimeInput(raw)
    setText(formatted)
    if (!formatted.trim()) {
      setInvalid(false)
      if (emitted.current !== '') emit('')
      return
    }
    const time = parseTimeInput(formatted)
    if (time === null) {
      setInvalid(true)
      if (emitted.current !== '') emit('')
      return
    }
    setInvalid(false)
    if (emitted.current !== time) emit(time)
  }

  const invalidClass = invalid || externalInvalid

  return (
    <input
      type="text"
      className={`input ${invalidClass ? 'invalid' : ''} ${className ?? ''}`.trim()}
      inputMode="numeric"
      autoComplete="off"
      aria-label={ariaLabel}
      aria-invalid={invalidClass || undefined}
      placeholder={placeholder ?? 'HH:MM'}
      value={text}
      disabled={disabled}
      onChange={(event) => handleChange(event.target.value)}
    />
  )
}
