import type { ReactNode } from 'react'
import { plural, t } from '@lingui/core/macro'
import type { BreakdownItem, Group } from '../../types'
import { describeError, getGrouped } from '../../api'
import { formatPercent } from '../../format'
import { useAsync } from '../../hooks'
import { Money, useAmounts } from '../../privacy'
import { percentChange } from '../../reportUi'
import { Chart } from '../Chart'
import type { ChartGrouping } from '../Chart'

export function Kpi({
  label,
  value,
  foot,
  tone,
}: {
  label: string
  value: ReactNode
  foot?: ReactNode
  tone?: 'mint' | 'rose' | 'lav' | 'sky'
}) {
  return (
    <div className={`kpi ${tone ?? ''}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {foot ? <div className="kpi-foot">{foot}</div> : null}
    </div>
  )
}

/**
 * The direction is written as an arrow and a percentage, never as color alone.
 * `lowerIsBetter` only changes the copy, not the color.
 */
export function Delta({
  current,
  previous,
  compare,
  lowerIsBetter = false,
}: {
  current: number
  previous: number | null
  compare: boolean
  lowerIsBetter?: boolean
}) {
  if (!compare) return null
  const change = previous === null ? null : percentChange(current, previous)
  if (change === null) {
    return <span className="delta">{t`No previous period to compare`}</span>
  }
  if (change === 0) {
    return <span className="delta">{t`No change vs the previous period`}</span>
  }
  const up = change > 0
  const text = up
    ? t`Up ${formatPercent(Math.abs(change))} vs the previous period`
    : t`Down ${formatPercent(Math.abs(change))} vs the previous period`
  return (
    <span className={`delta ${up ? 'up' : 'down'}`}>
      <span aria-hidden="true">{up ? '↑' : '↓'}</span> {text}
      {lowerIsBetter ? <span className="sr-only">{t`Lower is better`}</span> : null}
    </span>
  )
}

/** Localizes the API's technical labels for the rows without a group value. */
export function breakdownLabel(label: string): string {
  switch (label) {
    case 'No category':
      return t`No category`
    case 'No payee':
      return t`No payee`
    case 'No method':
      return t`No method`
    case 'No tag':
      return t`No tag`
    default:
      return label
  }
}

export function Card({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="card report-card">
      <div className="card-head">
        <div>
          <h2>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
        {action ? <div className="card-head-action">{action}</div> : null}
      </div>
      {children}
    </section>
  )
}

export function EvolutionCard({
  type,
  range,
  previousRange,
  compare,
  grouping,
  homeCurrency,
  accountId = 'all',
}: {
  type: 'income' | 'expense' | 'both'
  range: { from: string; to: string }
  previousRange: { from: string; to: string }
  compare: boolean
  grouping: ChartGrouping
  homeCurrency: string
  accountId?: number | 'all'
}) {
  const current = useAsync(
    () => getGrouped(accountId, grouping, range.from, range.to, type),
    ['report-evolution', accountId, type, grouping, range.from, range.to],
  )
  const previous = useAsync(
    () =>
      compare
        ? getGrouped(accountId, grouping, previousRange.from, previousRange.to, type)
        : Promise.resolve<Group[]>([]),
    [
      'report-evolution-previous',
      accountId,
      type,
      grouping,
      compare,
      previousRange.from,
      previousRange.to,
    ],
  )
  const error = current.error ?? previous.error
  const title =
    type === 'income'
      ? t`How my income evolves`
      : type === 'expense'
        ? t`How my spending evolves`
        : t`Income and expenses over time`
  return (
    <Card
      title={title}
      description={t`${range.from} – ${range.to} · ${homeCurrency}`}
    >
      {error ? (
        <div className="banner" role="alert">
          {describeError(error, t`Could not load the evolution.`)}
        </div>
      ) : current.loading && !current.data ? (
        <p className="card-note">{t`Loading…`}</p>
      ) : (
        <div className="chart-wrap">
          <Chart
            series={current.data ?? []}
            previous={compare ? (previous.data ?? []) : []}
            grouping={grouping}
            currency={homeCurrency}
            fractionDigits={2}
            ariaLabel={title}
          />
        </div>
      )}
    </Card>
  )
}

/** Downloads the visible rows as CSV; amounts travel as minor units. */
export function downloadCsv(filename: string, rows: (string | number)[][]): void {
  const escape = (value: string | number): string => {
    const text = String(value)
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
  }
  const blob = new Blob([rows.map((row) => row.map(escape).join(',')).join('\n')], {
    type: 'text/csv;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/**
 * Export affordance for a report card. While the matching privacy switch
 * hides amounts the button is replaced by a note: an export must never
 * carry masked figures, nor bypass the switch silently.
 */
export function ExportCsvButton({
  filename,
  rows,
  scope = 'totals',
}: {
  filename: string
  rows: (string | number)[][]
  scope?: 'totals' | 'transactions'
}) {
  const hidden = useAmounts()[scope]
  if (hidden) {
    return <span className="card-note">{t`Show amounts to export`}</span>
  }
  if (rows.length < 2) return null
  return (
    <button
      type="button"
      className="btn ghost"
      onClick={() => downloadCsv(filename, rows)}
    >
      {t`Export CSV`}
    </button>
  )
}

export function BreakdownCard({
  title,
  description,
  items,
  currency,
  fractionDigits,
  type,
  onOpen,
  onDrill,
  canDrill,
  drillLabel,
  action,
}: {
  title: string
  description?: ReactNode
  items: BreakdownItem[]
  currency: string
  fractionDigits: number
  type: 'expense' | 'income' | 'both'
  onOpen?: (item: BreakdownItem) => void
  onDrill?: (item: BreakdownItem) => void
  canDrill?: (item: BreakdownItem) => boolean
  drillLabel?: string
  action?: ReactNode
}) {
  return (
    <Card title={title} description={description} action={action}>
      {items.length === 0 ? (
        <p className="card-note report-note">
          {t`Nothing was recorded for this selection. Try another period or clear a filter.`}
        </p>
      ) : (
        <div className="breakdown">
          {items.map((item) => (
            <div key={`${item.id}-${item.label}`} className="breakdown-item">
              <div className="breakdown-row">
                <div className="breakdown-main">
                  <span className="breakdown-label">{breakdownLabel(item.label)}</span>
                  <span className="breakdown-amount">
                    <Money
                      scope="totals"
                      amountMinor={item.amountMinor}
                      currency={currency}
                      fractionDigits={fractionDigits}
                    />
                  </span>
                </div>
                <div className="breakdown-bar">
                  <div
                    className={`breakdown-fill ${type === 'expense' ? 'expense' : 'income'}`}
                    style={{ width: `${Math.max(item.share, 1)}%` }}
                  />
                </div>
                <div className="breakdown-meta">
                  <span>{formatPercent(item.share)}</span>
                  <span>
                    {t`${plural(item.count, {
                      one: '# transaction',
                      other: '# transactions',
                    })}`}
                  </span>
                  {item.previousAmountMinor !== undefined ? (
                    <Delta
                      current={item.amountMinor}
                      previous={item.previousAmountMinor}
                      compare
                      lowerIsBetter={type === 'expense'}
                    />
                  ) : null}
                </div>
              </div>
              {onOpen || onDrill ? (
                <div className="breakdown-actions">
                  {onDrill && item.id > 0 && (!canDrill || canDrill(item)) ? (
                    <button
                      type="button"
                      className="link"
                      onClick={() => onDrill(item)}
                    >
                      {drillLabel ?? t`View subcategories`}
                    </button>
                  ) : null}
                  {onOpen ? (
                    <button type="button" className="link" onClick={() => onOpen(item)}>
                      {t`View operations`}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}
