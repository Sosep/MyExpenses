import { pad2 } from './format'

/** Display text of an ISO date (`YYYY-MM-DD`): dd/mm/yyyy in both UI locales. */
export function formatDateInput(iso: string): string {
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return ''
  return `${match[3]}/${match[2]}/${match[1]}`
}

function isRealDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false
  if (year < 1 || month < 1 || month > 12 || day < 1) return false
  return day <= new Date(year, month, 0).getDate()
}

/**
 * Parses a typed or pasted date into ISO (`YYYY-MM-DD`), or null. Accepts the
 * local format (`31/12/2026`, `3/5/2026`, also with `.` or `-`), ISO
 * (`2026-12-31`) and compact digits (`31122026`). Rejects impossible dates.
 */
export function parseDateInput(text: string): string | null {
  const value = text.trim()
  if (!value) return null
  let year: number
  let month: number
  let day: number
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (match) {
    year = Number(match[1])
    month = Number(match[2])
    day = Number(match[3])
  } else if ((match = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) {
    day = Number(match[1])
    month = Number(match[2])
    year = Number(match[3])
  } else if ((match = value.match(/^(\d{2})(\d{2})(\d{4})$/))) {
    day = Number(match[1])
    month = Number(match[2])
    year = Number(match[3])
  } else {
    return null
  }
  if (!isRealDate(year, month, day)) return null
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
}

/**
 * Formats what is being typed: a complete pasted date (local or ISO) keeps its
 * localized form, otherwise digits are grouped as dd/mm/yyyy while typing.
 */
export function autoFormatDateInput(raw: string): string {
  const value = raw.trim()
  if (/[/.-]/.test(value)) {
    const parsed = parseDateInput(value)
    if (parsed) return formatDateInput(parsed)
  }
  const digits = raw.replace(/\D/g, '').slice(0, 8)
  if (digits.length <= 2) return digits
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`
}

/** Display text of a `HH:MM` time, or '' when empty. */
export function formatTimeInput(value: string): string {
  return value ? parseTimeInput(value) ?? '' : ''
}

/**
 * Parses a typed or pasted time into `HH:MM`, or null. Accepts `12:30`, `9:5`,
 * `12.30` and compact `1230` / `930`; validates 00–23 h and 00–59 min.
 */
export function parseTimeInput(text: string): string | null {
  const value = text.trim()
  if (!value) return null
  let hour: number
  let minute: number
  let match = value.match(/^(\d{1,2})[:.](\d{1,2})$/)
  if (match) {
    hour = Number(match[1])
    minute = Number(match[2])
  } else if ((match = value.match(/^(\d{1,2})(\d{2})$/))) {
    hour = Number(match[1])
    minute = Number(match[2])
  } else {
    return null
  }
  if (hour > 23 || minute > 59) return null
  return `${pad2(hour)}:${pad2(minute)}`
}

/** Formats what is being typed as HH:MM (digits only, colon inserted). */
export function autoFormatTimeInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4)
  if (digits.length <= 2) return digits
  if (digits.length === 3) return `${digits.slice(0, 1)}:${digits.slice(1)}`
  return `${digits.slice(0, 2)}:${digits.slice(2)}`
}

/** ISO date (`YYYY-MM-DD`) of a local Date. */
export function isoFromDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

/**
 * 42 ISO days (six weeks, Monday first) covering the month of [monthDate],
 * including trailing days of the previous and leading days of the next month.
 */
export function calendarDays(monthDate: Date): string[] {
  const first = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
  const offset = (first.getDay() + 6) % 7
  const start = new Date(first)
  start.setDate(first.getDate() - offset)
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start)
    day.setDate(start.getDate() + index)
    return isoFromDate(day)
  })
}

/** Short weekday names Monday first in the active locale. */
export function weekdayHeaders(locale: string): string[] {
  // Monday 1 January 2024 is a Monday.
  return Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(new Date(2024, 0, 1 + index)),
  )
}
