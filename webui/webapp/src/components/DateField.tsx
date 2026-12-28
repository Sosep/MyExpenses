import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { t } from '@lingui/core/macro'
import {
  autoFormatDateInput,
  autoFormatTimeInput,
  calendarDays,
  formatDateInput,
  formatTimeInput,
  isoFromDate,
  parseDateInput,
  parseTimeInput,
  weekdayHeaders,
} from '../dateInput'
import { nowTime, pad2, parseIsoDate, todayIso, uiLocale } from '../format'
import { IconCalendar, IconChevronLeft, IconChevronRight, IconClock } from './Icons'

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

interface PopupRect {
  top?: number
  bottom?: number
  left: number
  width: number
}

/** Fixed position under (or above) the field, kept inside the viewport. */
function usePopupPosition(
  open: boolean,
  anchorRef: RefObject<HTMLDivElement | null>,
  minWidth: number,
) {
  const [rect, setRect] = useState<PopupRect | null>(null)
  useEffect(() => {
    if (!open) return
    const update = () => {
      const box = anchorRef.current?.getBoundingClientRect()
      if (!box) return
      const width = Math.max(box.width, minWidth)
      const spaceBelow = window.innerHeight - box.bottom
      const openAbove = spaceBelow < 320 && box.top > spaceBelow
      setRect({
        left: Math.max(8, Math.min(box.left, window.innerWidth - width - 8)),
        width,
        ...(openAbove ? { bottom: window.innerHeight - box.top + 4 } : { top: box.bottom + 4 }),
      })
    }
    update()
    const onLayout = () => update()
    window.addEventListener('resize', onLayout)
    window.addEventListener('scroll', onLayout, true)
    return () => {
      window.removeEventListener('resize', onLayout)
      window.removeEventListener('scroll', onLayout, true)
    }
  }, [open, anchorRef, minWidth])
  return rect
}

/**
 * Date as typed text (dd/mm/yyyy) with a calendar popup: digits get their
 * slashes automatically, localized or ISO dates can be pasted, and only a real
 * date within [min] and [max] is emitted. While the text is incomplete or
 * impossible the field stays marked invalid and the parent sees an empty value,
 * like a cleared field.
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
  const [open, setOpen] = useState(false)
  const [viewMonth, setViewMonth] = useState(() => {
    const base = parseDateInput(formatDateInput(value)) ?? todayIso()
    const [year, month] = base.split('-').map(Number)
    return new Date(year, month - 1, 1)
  })
  const [cursor, setCursor] = useState(() => parseDateInput(formatDateInput(value)) ?? todayIso())
  const wrapperRef = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const skipOpen = useRef(false)
  const rect = usePopupPosition(open, wrapperRef, 264)

  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value
      setText(formatDateInput(value))
      setInvalid(false)
    }
  }, [value])

  useEffect(() => {
    if (!open) return
    const onDocument = (event: MouseEvent) => {
      const target = event.target as Node
      if (wrapperRef.current?.contains(target) || popupRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDocument)
    return () => document.removeEventListener('mousedown', onDocument)
  }, [open])

  const locale = uiLocale()
  const today = todayIso()
  const monthKey = `${viewMonth.getFullYear()}-${pad2(viewMonth.getMonth() + 1)}`
  const days = useMemo(() => calendarDays(viewMonth), [viewMonth])
  const weekdays = useMemo(() => weekdayHeaders(locale), [locale])
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
  }).format(viewMonth)
  const isDisabled = (iso: string) =>
    (min !== undefined && iso < min) || (max !== undefined && iso > max)

  function emit(next: string) {
    emitted.current = next
    onChange(next)
  }

  function openCalendar() {
    const current = parseDateInput(text) ?? value
    const base = current || todayIso()
    const [year, month] = base.split('-').map(Number)
    setViewMonth(new Date(year, month - 1, 1))
    setCursor(base)
    setOpen(true)
  }

  function closeAndFocus() {
    setOpen(false)
    skipOpen.current = true
    inputRef.current?.focus()
  }

  function selectDate(iso: string) {
    if (!iso || isDisabled(iso)) return
    setText(formatDateInput(iso))
    setInvalid(false)
    if (emitted.current !== iso) emit(iso)
    closeAndFocus()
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
    const [year, month] = iso.split('-').map(Number)
    setViewMonth(new Date(year, month - 1, 1))
    setCursor(iso)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open) return
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      return
    }
    const delta =
      event.key === 'ArrowLeft'
        ? -1
        : event.key === 'ArrowRight'
          ? 1
          : event.key === 'ArrowUp'
            ? -7
            : event.key === 'ArrowDown'
              ? 7
              : null
    if (delta !== null) {
      event.preventDefault()
      const [year, month, day] = (cursor || today).split('-').map(Number)
      const next = new Date(year, month - 1, day + delta)
      const iso = isoFromDate(next)
      setCursor(iso)
      setViewMonth(new Date(next.getFullYear(), next.getMonth(), 1))
      return
    }
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault()
      const direction = event.key === 'PageUp' ? -1 : 1
      setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + direction, 1))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      selectDate(cursor)
    }
  }

  const invalidClass = invalid || externalInvalid

  const popup =
    open && rect
      ? createPortal(
          <div
            ref={popupRef}
            className="picker-popup picker-calendar"
            role="dialog"
            aria-label={t`Choose date`}
            style={{
              position: 'fixed',
              left: rect.left,
              width: rect.width,
              top: rect.top,
              bottom: rect.bottom,
              zIndex: 200,
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                closeAndFocus()
              }
            }}
          >
            <div className="picker-head">
              <button
                type="button"
                className="picker-nav"
                aria-label={t`Previous month`}
                onClick={() =>
                  setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))
                }
              >
                <IconChevronLeft />
              </button>
              <span className="picker-month">{monthLabel}</span>
              <button
                type="button"
                className="picker-nav"
                aria-label={t`Next month`}
                onClick={() =>
                  setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))
                }
              >
                <IconChevronRight />
              </button>
            </div>
            <div className="picker-grid">
              {weekdays.map((label, index) => (
                <span key={index} className="picker-weekday">
                  {label}
                </span>
              ))}
              {days.map((iso) => {
                const classes = ['picker-day']
                if (iso.slice(0, 7) !== monthKey) classes.push('dim')
                if (iso === today) classes.push('today')
                if (iso === value) classes.push('selected')
                if (iso === cursor) classes.push('cursor')
                return (
                  <button
                    key={iso}
                    type="button"
                    className={classes.join(' ')}
                    disabled={isDisabled(iso)}
                    aria-label={new Intl.DateTimeFormat(locale, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    }).format(parseIsoDate(iso))}
                    aria-pressed={iso === value}
                    aria-current={iso === today ? 'date' : undefined}
                    onClick={() => selectDate(iso)}
                  >
                    {Number(iso.slice(-2))}
                  </button>
                )
              })}
            </div>
            <div className="picker-foot">
              <button
                type="button"
                className="link"
                disabled={isDisabled(today)}
                onClick={() => selectDate(today)}
              >
                {t`Today`}
              </button>
            </div>
          </div>,
          document.body,
        )
      : null

  return (
    <div ref={wrapperRef} className="picker-field">
      <input
        ref={inputRef}
        type="text"
        className={`input ${invalidClass ? 'invalid' : ''} ${className ?? ''}`.trim()}
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-invalid={invalidClass || undefined}
        placeholder={placeholder ?? t`dd/mm/yyyy`}
        value={text}
        disabled={disabled}
        onFocus={() => {
          if (skipOpen.current) {
            skipOpen.current = false
            return
          }
          if (!open) openCalendar()
        }}
        onClick={() => {
          if (!open) openCalendar()
        }}
        onKeyDown={onKeyDown}
        onChange={(event) => handleChange(event.target.value)}
      />
      <button
        type="button"
        className="picker-toggle"
        aria-label={open ? t`Close calendar` : t`Open calendar`}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (open) setOpen(false)
          else openCalendar()
        }}
      >
        <IconCalendar size={15} />
      </button>
      {popup}
    </div>
  )
}

/** Time as typed text (HH:MM) with a 24-hour popup picker. */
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
  const [open, setOpen] = useState(false)
  const [hour, setHour] = useState(() => {
    const time = parseTimeInput(formatTimeInput(value)) ?? nowTime()
    return Number(time.slice(0, 2))
  })
  const [minute, setMinute] = useState(() => {
    const time = parseTimeInput(formatTimeInput(value)) ?? nowTime()
    return Number(time.slice(3, 5))
  })
  const wrapperRef = useRef<HTMLDivElement>(null)
  const popupRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const skipOpen = useRef(false)
  const rect = usePopupPosition(open, wrapperRef, 176)

  useEffect(() => {
    if (value !== emitted.current) {
      emitted.current = value
      setText(formatTimeInput(value))
      setInvalid(false)
    }
  }, [value])

  useEffect(() => {
    if (!open) return
    const onDocument = (event: MouseEvent) => {
      const target = event.target as Node
      if (wrapperRef.current?.contains(target) || popupRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDocument)
    return () => document.removeEventListener('mousedown', onDocument)
  }, [open])

  useEffect(() => {
    if (!open) return
    popupRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'center' })
  }, [open])

  function emit(next: string) {
    emitted.current = next
    onChange(next)
  }

  function openPicker() {
    const time = parseTimeInput(text) ?? value ?? nowTime()
    setHour(Number(time.slice(0, 2)))
    setMinute(Number(time.slice(3, 5)))
    setOpen(true)
  }

  function closeAndFocus() {
    setOpen(false)
    skipOpen.current = true
    inputRef.current?.focus()
  }

  function commit(nextHour: number, nextMinute: number) {
    const next = `${pad2(nextHour)}:${pad2(nextMinute)}`
    setText(formatTimeInput(next))
    setInvalid(false)
    if (emitted.current !== next) emit(next)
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
    setHour(Number(time.slice(0, 2)))
    setMinute(Number(time.slice(3, 5)))
  }

  const invalidClass = invalid || externalInvalid
  const hours = useMemo(() => Array.from({ length: 24 }, (_, index) => index), [])
  const minutes = useMemo(() => Array.from({ length: 60 }, (_, index) => index), [])

  const popup =
    open && rect
      ? createPortal(
          <div
            ref={popupRef}
            className="picker-popup picker-time"
            role="dialog"
            aria-label={t`Choose time`}
            style={{
              position: 'fixed',
              left: rect.left,
              width: rect.width,
              top: rect.top,
              bottom: rect.bottom,
              zIndex: 200,
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                closeAndFocus()
              }
            }}
          >
            <div className="picker-time-columns">
              <div className="picker-time-column" role="listbox" aria-label={t`Hours`}>
                {hours.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={option === hour}
                    data-selected={option === hour ? 'true' : undefined}
                    className={`picker-time-option ${option === hour ? 'active' : ''}`}
                    onClick={() => {
                      setHour(option)
                      commit(option, minute)
                    }}
                  >
                    {pad2(option)}
                  </button>
                ))}
              </div>
              <div className="picker-time-column" role="listbox" aria-label={t`Minutes`}>
                {minutes.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="option"
                    aria-selected={option === minute}
                    data-selected={option === minute ? 'true' : undefined}
                    className={`picker-time-option ${option === minute ? 'active' : ''}`}
                    onClick={() => {
                      setMinute(option)
                      commit(hour, option)
                      closeAndFocus()
                    }}
                  >
                    {pad2(option)}
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body,
        )
      : null

  return (
    <div ref={wrapperRef} className="picker-field">
      <input
        ref={inputRef}
        type="text"
        className={`input ${invalidClass ? 'invalid' : ''} ${className ?? ''}`.trim()}
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        aria-invalid={invalidClass || undefined}
        placeholder={placeholder ?? 'HH:MM'}
        value={text}
        disabled={disabled}
        onFocus={() => {
          if (skipOpen.current) {
            skipOpen.current = false
            return
          }
          if (!open) openPicker()
        }}
        onClick={() => {
          if (!open) openPicker()
        }}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            event.preventDefault()
            setOpen(false)
          }
        }}
        onChange={(event) => handleChange(event.target.value)}
      />
      <button
        type="button"
        className="picker-toggle"
        aria-label={open ? t`Close time picker` : t`Open time picker`}
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          if (open) setOpen(false)
          else openPicker()
        }}
      >
        <IconClock size={15} />
      </button>
      {popup}
    </div>
  )
}
