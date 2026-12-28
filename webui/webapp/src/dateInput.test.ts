import { describe, expect, it } from 'vitest'
import {
  autoFormatDateInput,
  autoFormatTimeInput,
  formatDateInput,
  formatTimeInput,
  parseDateInput,
  parseTimeInput,
} from './dateInput'

describe('date text input', () => {
  it('shows an ISO date as dd/mm/yyyy', () => {
    expect(formatDateInput('2026-12-31')).toBe('31/12/2026')
    expect(formatDateInput('')).toBe('')
    expect(formatDateInput('nope')).toBe('')
  })

  it('parses local, ISO and compact dates into ISO', () => {
    expect(parseDateInput('31/12/2026')).toBe('2026-12-31')
    expect(parseDateInput('3/5/2026')).toBe('2026-05-03')
    expect(parseDateInput('31.12.2026')).toBe('2026-12-31')
    expect(parseDateInput('31-12-2026')).toBe('2026-12-31')
    expect(parseDateInput('31122026')).toBe('2026-12-31')
    expect(parseDateInput('2026-12-31')).toBe('2026-12-31')
    expect(parseDateInput('2026-5-3')).toBe('2026-05-03')
  })

  it('rejects impossible dates and junk', () => {
    expect(parseDateInput('31022026')).toBeNull()
    expect(parseDateInput('31/02/2026')).toBeNull()
    expect(parseDateInput('29022025')).toBeNull()
    expect(parseDateInput('00012026')).toBeNull()
    expect(parseDateInput('13/13/2026')).toBeNull()
    expect(parseDateInput('123')).toBeNull()
    expect(parseDateInput('')).toBeNull()
  })

  it('accepts leap days only in leap years', () => {
    expect(parseDateInput('29022024')).toBe('2024-02-29')
    expect(parseDateInput('29022025')).toBeNull()
  })

  it('auto-formats digits while typing', () => {
    expect(autoFormatDateInput('3')).toBe('3')
    expect(autoFormatDateInput('31')).toBe('31')
    expect(autoFormatDateInput('311')).toBe('31/1')
    expect(autoFormatDateInput('3112')).toBe('31/12')
    expect(autoFormatDateInput('311220')).toBe('31/12/20')
    expect(autoFormatDateInput('31122026')).toBe('31/12/2026')
    expect(autoFormatDateInput('3112202699')).toBe('31/12/2026')
  })

  it('normalizes pasted dates with separators', () => {
    expect(autoFormatDateInput('2026-12-31')).toBe('31/12/2026')
    expect(autoFormatDateInput('3/5/2026')).toBe('03/05/2026')
    expect(autoFormatDateInput('31/12/2026')).toBe('31/12/2026')
    expect(autoFormatDateInput('31/02/2026')).toBe('31/02/2026')
  })
})

describe('time text input', () => {
  it('shows a time as HH:MM', () => {
    expect(formatTimeInput('09:30')).toBe('09:30')
    expect(formatTimeInput('9:5')).toBe('09:05')
    expect(formatTimeInput('')).toBe('')
  })

  it('parses typed and pasted times', () => {
    expect(parseTimeInput('12:30')).toBe('12:30')
    expect(parseTimeInput('9:5')).toBe('09:05')
    expect(parseTimeInput('12.30')).toBe('12:30')
    expect(parseTimeInput('1230')).toBe('12:30')
    expect(parseTimeInput('930')).toBe('09:30')
    expect(parseTimeInput('0000')).toBe('00:00')
    expect(parseTimeInput('2359')).toBe('23:59')
  })

  it('rejects impossible times and junk', () => {
    expect(parseTimeInput('2400')).toBeNull()
    expect(parseTimeInput('12:60')).toBeNull()
    expect(parseTimeInput('12')).toBeNull()
    expect(parseTimeInput('')).toBeNull()
  })

  it('auto-formats digits while typing', () => {
    expect(autoFormatTimeInput('1')).toBe('1')
    expect(autoFormatTimeInput('12')).toBe('12')
    expect(autoFormatTimeInput('123')).toBe('1:23')
    expect(autoFormatTimeInput('1230')).toBe('12:30')
    expect(autoFormatTimeInput('0930')).toBe('09:30')
    expect(autoFormatTimeInput('12:30')).toBe('12:30')
    expect(autoFormatTimeInput('123099')).toBe('12:30')
  })
})
