import { describe, expect, it } from 'vitest'
import { i18n } from './i18n'
import { budgetDrilldownSearch, budgetPeriodLabel, currentWeekRange } from './budgetUi'

describe('budget period label', () => {
  it('formats a monthly period in the active locale instead of the server text', () => {
    i18n.activate('es')
    expect(
      budgetPeriodLabel({
        grouping: 'MONTH',
        periodYear: 2026,
        periodSecond: 11,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      }),
    ).toContain('diciembre')
    i18n.activate('en')
    expect(
      budgetPeriodLabel({
        grouping: 'MONTH',
        periodYear: 2026,
        periodSecond: 11,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      }),
    ).toBe('December 2026')
  })

  it('formats a one-time range without the ambiguous numeric form', () => {
    i18n.activate('en')
    expect(
      budgetPeriodLabel({
        grouping: 'NONE',
        periodYear: null,
        periodSecond: null,
        periodStart: '2026-06-01',
        periodEnd: '2026-06-30',
      }),
    ).toBe('1 Jun 2026 – 30 Jun 2026')
    i18n.activate('es')
    expect(
      budgetPeriodLabel({
        grouping: 'NONE',
        periodYear: null,
        periodSecond: null,
        periodStart: '2026-06-01',
        periodEnd: '2026-06-30',
      }),
    ).toBe('1 jun 2026 – 30 jun 2026')
  })
})

const base = {
  accountId: 2,
  from: '2026-11-01',
  to: '2026-11-30',
  categoryId: 5,
  criteria: null,
}

describe('budget drill-down link', () => {
  it('opens the transactions screen in the budget account and period', () => {
    const params = new URLSearchParams(budgetDrilldownSearch(base))
    expect(params.get('view')).toBe('transactions')
    expect(params.get('preset')).toBe('custom')
    expect(params.get('from')).toBe('2026-11-01')
    expect(params.get('to')).toBe('2026-11-30')
    expect(params.get('accountId')).toBe('2')
    expect(params.get('uncategorized')).toBeNull()
  })

  it('sends the clicked row only: the API expands the branch', () => {
    const params = new URLSearchParams(budgetDrilldownSearch(base))
    expect(params.getAll('categoryId')).toEqual(['5'])
  })

  it('keeps the criteria the list can express', () => {
    const params = new URLSearchParams(
      budgetDrilldownSearch({
        ...base,
        criteria: {
          categoryIds: [5, 9],
          payeeIds: [3],
          methodIds: [4, 7],
          tagIds: [8],
          statuses: ['CLEARED', 'RECONCILED'],
        },
      }),
    )
    expect(params.getAll('payeeId')).toEqual(['3'])
    expect(params.getAll('methodId')).toEqual(['4', '7'])
    expect(params.getAll('tagId')).toEqual(['8'])
    expect(params.getAll('status')).toEqual(['CLEARED', 'RECONCILED'])
  })

  it('points the uncategorized row at its filter', () => {
    const params = new URLSearchParams(budgetDrilldownSearch({ ...base, categoryId: 0 }))
    expect(params.get('uncategorized')).toBe('true')
    expect(params.getAll('categoryId')).toEqual([])
  })

  it('sends every category of the filter when the whole filter is opened', () => {
    const params = new URLSearchParams(
      budgetDrilldownSearch({
        ...base,
        categoryId: null,
        criteria: {
          categoryIds: [2, 5],
          payeeIds: [3],
          methodIds: [],
          tagIds: [],
          statuses: [],
        },
      }),
    )
    expect(params.getAll('categoryId')).toEqual(['2', '5'])
    expect(params.getAll('payeeId')).toEqual(['3'])
    expect(params.get('uncategorized')).toBeNull()
    expect(params.get('from')).toBe('2026-11-01')
    expect(params.get('to')).toBe('2026-11-30')
  })

  it('opens the whole account when an unfiltered budget opens its filter', () => {
    const params = new URLSearchParams(
      budgetDrilldownSearch({ ...base, categoryId: null, criteria: null }),
    )
    expect(params.getAll('categoryId')).toEqual([])
    expect(params.get('uncategorized')).toBeNull()
  })
})

describe('current week range', () => {
  it('runs from Monday to Sunday around the given day', () => {
    // Monday 28 December 2026 belongs to the week 28 Dec – 3 Jan.
    expect(currentWeekRange(new Date(2026, 11, 28))).toEqual({
      from: '2026-12-28',
      to: '2027-01-03',
    })
    // Wednesday 30 December is still in the same week.
    expect(currentWeekRange(new Date(2026, 11, 30))).toEqual({
      from: '2026-12-28',
      to: '2027-01-03',
    })
  })
})
