import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '@lingui/core/macro'
import type { Budget, BudgetBreakdown, BudgetProgress } from '../types'
import {
  describeError,
  getBudgetBreakdown,
  getBudgetHistory,
  getBudgetRangeBreakdown,
} from '../api'
import {
  budgetDrilldownSearch,
  budgetPeriodLabel,
  daysLeft,
  groupingLabel,
  progressRatio,
} from '../budgetUi'
import { useFocusTrap } from '../useFocusTrap'
import {
  formatDateRange,
  formatMonthShort,
  formatPercent,
  lastDaysRange,
  statusLabel,
} from '../format'
import { useMoney } from '../privacy'
import { useAsync } from '../hooks'
import { loadReferences } from '../references'
import { DateField } from './DateField'
import { IconX } from './Icons'

interface BudgetDetailPanelProps {
  budget: Budget
  progress: BudgetProgress
  onEdit: () => void
  onClose: () => void
  /** Push a URL the SPA router understands (the movements of a category). */
  onNavigate: (url: string) => void
}

type Tab = 'budget' | 'range'
type RangeChoice = 'period' | 'last7' | 'custom'

/**
 * Read-only view of a budget: progress, where the money went and the 12-month
 * series, plus a range tab (last 7 days or custom dates) to see how the
 * budget's filter is doing in an arbitrary range without touching the budget
 * itself. The figure on the card is the same one shown here; the rows of the
 * breakdown add up to their own total, never to a second one.
 */
export function BudgetDetailPanel({
  budget,
  progress,
  onEdit,
  onClose,
  onNavigate,
}: BudgetDetailPanelProps) {
  const panelRef = useRef<HTMLElement>(null)
  useFocusTrap(panelRef)
  const [tab, setTab] = useState<Tab>('budget')
  const [choice, setChoice] = useState<RangeChoice>('last7')
  const [custom, setCustom] = useState(() => lastDaysRange(7))
  const lastWeek = lastDaysRange(7)
  const rangeFrom =
    choice === 'period' ? progress.periodStart : choice === 'last7' ? lastWeek.from : custom.from
  const rangeTo =
    choice === 'period' ? progress.periodEnd : choice === 'last7' ? lastWeek.to : custom.to

  const periodBreakdown = useAsync(
    () =>
      getBudgetBreakdown(
        budget.id,
        progress.periodYear ?? undefined,
        progress.periodSecond ?? undefined,
      ),
    ['budget-breakdown', budget.id, progress.periodYear, progress.periodSecond],
  )
  const rangeBreakdown = useAsync(
    () =>
      tab === 'range' && choice !== 'period'
        ? getBudgetRangeBreakdown(budget.id, rangeFrom, rangeTo)
        : Promise.resolve(null),
    [
      'budget-breakdown-range',
      budget.id,
      tab,
      choice === 'period' ? 'period' : 'range',
      rangeFrom,
      rangeTo,
    ],
  )
  const history = useAsync(() => getBudgetHistory(budget.id, 12), [
    'budget-history',
    budget.id,
  ])
  const references = useAsync(loadReferences, ['references'])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const totalsMoney = useMoney('totals')
  const money = (value: number) =>
    totalsMoney(value, progress.currency, progress.fractionDigits)
  const over = progress.remainingMinor < 0
  const ratio = progressRatio(progress)
  const days = daysLeft(progress)
  const state = over ? 'over' : ratio >= 0.8 ? 'warn' : ''

  const active: BudgetBreakdown | undefined =
    tab === 'budget'
      ? periodBreakdown.data
      : choice === 'period'
        ? periodBreakdown.data
        : rangeBreakdown.data ?? undefined
  const activeLoading =
    tab === 'budget'
      ? periodBreakdown.loading
      : choice === 'period'
        ? periodBreakdown.loading
        : rangeBreakdown.loading
  const activeError =
    tab === 'budget'
      ? periodBreakdown.error
      : choice === 'period'
        ? periodBreakdown.error
        : rangeBreakdown.error
  const activeFrom = tab === 'budget' ? progress.periodStart : rangeFrom
  const activeTo = tab === 'budget' ? progress.periodEnd : rangeTo

  const categories = active?.categories ?? []
  const totalSpent = active?.totalSpentMinor ?? progress.spentMinor

  const historyItems = history.data ?? []
  const historyMax = historyItems.reduce(
    (max, point) => Math.max(max, point.allocatedMinor, point.spentMinor),
    0,
  )

  // The filter line: the same labels the editor offers, so "why these numbers"
  // has an answer without opening it.
  const filterText = useMemo(() => {
    const criteria = budget.criteria
    if (!criteria) {
      return budget.criteriaUnsupported
        ? t`Filter set in the Android app`
        : t`No filter: the whole account`
    }
    const names = (ids: number[], list: { id: number; label: string }[]) =>
      ids.map((id) => list.find((item) => item.id === id)?.label ?? String(id))
    const parts: string[] = []
    if (criteria.categoryIds.length > 0) {
      parts.push(names(criteria.categoryIds, references.data?.categories ?? []).join(', '))
    }
    if (criteria.payeeIds.length > 0) {
      parts.push(
        criteria.payeeIds
          .map(
            (id) =>
              references.data?.payees.find((payee) => payee.id === id)?.name ?? String(id),
          )
          .join(', '),
      )
    }
    if (criteria.methodIds.length > 0) {
      parts.push(names(criteria.methodIds, references.data?.methods ?? []).join(', '))
    }
    if (criteria.tagIds.length > 0) {
      parts.push(names(criteria.tagIds, references.data?.tags ?? []).join(', '))
    }
    if (criteria.statuses.length > 0) {
      parts.push(criteria.statuses.map((status) => statusLabel(status)).join(', '))
    }
    return parts.length > 0 ? t`Filter: ${parts.join(' · ')}` : t`No filter: the whole account`
  }, [budget.criteria, budget.criteriaUnsupported, references.data])

  /**
   * The row links to its branch; the API expands the category to its subtree.
   * The account is the budget's own, so a budget of another account does not
   * open the list on whatever account the topbar happens to show.
   */
  const drilldownUrl = (categoryId: number, from: string, to: string): string => {
    const search = budgetDrilldownSearch({
      accountId: active?.accountId ?? budget.accountId,
      from,
      to,
      categoryId,
      criteria: budget.criteria,
    })
    return `${window.location.pathname}${search}`
  }

  /** The transactions of the whole budget filter in the active period or range. */
  const allTransactionsUrl = (from: string, to: string): string => {
    const search = budgetDrilldownSearch({
      accountId: active?.accountId ?? budget.accountId,
      from,
      to,
      categoryId: null,
      criteria: budget.criteria,
    })
    return `${window.location.pathname}${search}`
  }

  // A filter the web cannot express would open the list without it, so the
  // whole-filter link is hidden instead of lying; per-row drill-downs are kept.
  const canSeeAll = !budget.criteriaUnsupported

  const categoryRows = (from: string, to: string) => {
    if (categories.length === 0) {
      return from !== progress.periodStart || to !== progress.periodEnd ? (
        <p className="budget-detail-note">{t`Nothing spent in this range.`}</p>
      ) : null
    }
    return categories.map((category) => {
      // A split covered as a whole can leave a negative reconciliation
      // bucket; keep the bar and share non-negative, the amount shows it.
      const percent =
        totalSpent > 0
          ? Math.max(0, Math.round((category.spentMinor / totalSpent) * 100))
          : 0
      const indent = Math.max(category.level - 1, 0) * 14
      const url = drilldownUrl(category.categoryId, from, to)
      const label = category.label ?? t`Uncategorized`
      return (
        <a
          key={category.categoryId}
          className="budget-cat-link"
          href={url}
          aria-label={t`Movements of ${label}`}
          onClick={(event) => {
            event.preventDefault()
            onNavigate(url)
          }}
        >
          <div className="budget-cat-row" style={{ paddingLeft: `${indent}px` }}>
            <span className="budget-cat-label">{label}</span>
            <span className="budget-cat-pct">{formatPercent(percent, 0)}</span>
            <span className="budget-cat-amount">{money(category.spentMinor)}</span>
          </div>
          <div className="budget-bar budget-cat-bar" style={{ marginLeft: `${indent}px` }}>
            <div className="budget-fill" style={{ width: `${percent}%` }} />
          </div>
        </a>
      )
    })
  }

  const allTransactionsLink = (from: string, to: string, count: number) => {
    if (!canSeeAll) return null
    const url = allTransactionsUrl(from, to)
    return (
      <a
        className="link"
        style={{ display: 'inline-block', marginTop: 8 }}
        href={url}
        onClick={(event) => {
          event.preventDefault()
          onNavigate(url)
        }}
      >
        {count > 0
          ? t`See the ${count} transactions of the filter`
          : t`See the budget's transactions`}
      </a>
    )
  }

  const defaultAllocation = budget.allocationMinor
  const periodAllocation = progress.periodAllocationMinor
  const inherited =
    periodAllocation === null &&
    defaultAllocation !== null &&
    progress.allocatedMinor !== defaultAllocation

  return (
    <>
      <div className="overlay" onClick={onClose} />
      <aside
        ref={panelRef}
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-label={t`Budget detail`}
      >
        <div className="panel-head">
          <div>
            <div className="panel-kicker">{t`Budget`}</div>
            <h2>{budget.title}</h2>
            <p className="panel-date">
              {budget.accountName ?? t`Account`} · {groupingLabel(budget.grouping)}
            </p>
            <p className="budget-detail-filter">{filterText}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t`Close details`}>
            <IconX />
          </button>
        </div>

        <div className="panel-body">
          <div className="segmented" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={tab === 'budget' ? 'active' : ''}
              onClick={() => setTab('budget')}
            >
              {t`Budget`}
            </button>
            <button
              type="button"
              className={tab === 'range' ? 'active' : ''}
              onClick={() => setTab('range')}
            >
              {t`Range view`}
            </button>
          </div>

          {tab === 'budget' ? (
            <>
              <div>
                <div className="budget-period">{budgetPeriodLabel(progress)}</div>
                <div className="budget-detail-hero">
                  <span className="budget-detail-amount">
                    {money(progress.spentMinor)} <small>{t`of`} {money(progress.allocatedMinor)}</small>
                  </span>
                  <span className={over ? 'over' : 'positive'}>
                    {over
                      ? t`Over by ${money(Math.abs(progress.remainingMinor))}`
                      : t`${money(progress.remainingMinor)} left`}
                  </span>
                </div>
                <div
                  className="budget-bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(ratio * 100)}
                  aria-label={t`${budget.title} spent`}
                >
                  <div className={`budget-fill ${state}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
                </div>
                <div className="budget-figures">
                  <span>{t`${formatPercent(ratio * 100, 0)} used`}</span>
                  {days !== null ? <span>{t`${days} days left`}</span> : null}
                </div>
                {allTransactionsLink(
                  progress.periodStart,
                  progress.periodEnd,
                  periodBreakdown.data?.operationCount ?? 0,
                )}
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  display: 'flex',
                  gap: 10,
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  marginBottom: 10,
                }}
              >
                <div className="segmented">
                  <button
                    type="button"
                    className={choice === 'period' ? 'active' : ''}
                    onClick={() => setChoice('period')}
                  >
                    {t`Period`}
                  </button>
                  <button
                    type="button"
                    className={choice === 'last7' ? 'active' : ''}
                    onClick={() => setChoice('last7')}
                  >
                    {t`Last 7 days`}
                  </button>
                  <button
                    type="button"
                    className={choice === 'custom' ? 'active' : ''}
                    onClick={() => setChoice('custom')}
                  >
                    {t`Dates…`}
                  </button>
                </div>
                {choice === 'custom' ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <DateField
                      ariaLabel={t`From`}
                      value={custom.from}
                      max={custom.to || undefined}
                      onChange={(iso) =>
                        setCustom((previous) => ({ ...previous, from: iso || previous.from }))
                      }
                    />
                    <span className="budget-detail-note">→</span>
                    <DateField
                      ariaLabel={t`To`}
                      value={custom.to}
                      min={custom.from || undefined}
                      onChange={(iso) =>
                        setCustom((previous) => ({ ...previous, to: iso || previous.to }))
                      }
                    />
                  </div>
                ) : null}
              </div>

              {choice !== 'period' ? (
                // The budget's own period right above the range, so both totals
                // can be compared at a glance.
                <section className="budget-detail-section">
                  <div className="panel-kicker">
                    {t`Budget period`} · {budgetPeriodLabel(progress)}
                  </div>
                  <div className="budget-detail-hero">
                    <span className="budget-detail-amount">
                      {money(progress.spentMinor)} <small>{t`of`} {money(progress.allocatedMinor)}</small>
                    </span>
                    <span className={over ? 'over' : 'positive'}>
                      {over
                        ? t`Over by ${money(Math.abs(progress.remainingMinor))}`
                        : t`${money(progress.remainingMinor)} left`}
                    </span>
                  </div>
                  <div
                    className="budget-bar budget-cat-bar"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(ratio * 100)}
                    aria-label={t`${budget.title} spent`}
                  >
                    <div className={`budget-fill ${state}`} style={{ width: `${Math.round(ratio * 100)}%` }} />
                  </div>
                </section>
              ) : null}

              <section className="budget-detail-section">
                <div className="panel-kicker">
                  {t`Range`} · {formatDateRange(rangeFrom, rangeTo)}
                </div>
                <div className="budget-detail-hero">
                  <span className="budget-detail-amount">
                    {money(active?.totalSpentMinor ?? 0)}
                  </span>
                  <span className="budget-detail-note">
                    {t`${active?.operationCount ?? 0} operations`}
                  </span>
                </div>
                {allTransactionsLink(rangeFrom, rangeTo, active?.operationCount ?? 0)}
              </section>
            </>
          )}

          {activeError ? (
            <div className="banner" role="alert">
              <span>
                {describeError(
                  activeError,
                  tab === 'range' && choice !== 'period'
                    ? t`Could not load the range breakdown.`
                    : t`Could not load the breakdown.`,
                )}
              </span>
              <button
                type="button"
                className="btn ghost"
                onClick={() =>
                  tab === 'range' && choice !== 'period'
                    ? rangeBreakdown.reload()
                    : periodBreakdown.reload()
                }
              >
                {t`Try again`}
              </button>
            </div>
          ) : null}

          {activeLoading && !active ? (
            <p className="budget-detail-note">{t`Loading…`}</p>
          ) : null}

          <section className="budget-detail-section">
            <div className="panel-kicker">{t`Spending by category`}</div>
            {categoryRows(activeFrom, activeTo)}
          </section>

          <section className="budget-detail-section">
            <div className="panel-kicker">{t`Period amount`}</div>
            <div className="budget-detail-total">{money(progress.allocatedMinor)}</div>
            <p className="budget-detail-note">
              {periodAllocation !== null
                ? t`Set for this period`
                : inherited
                  ? t`Carried over from an earlier period`
                  : t`Default amount`}
              {defaultAllocation !== null && (inherited || periodAllocation !== null)
                ? ` · ${t`default`} ${money(defaultAllocation)}`
                : ''}
            </p>
          </section>

          <section className="budget-detail-section">
            <div className="panel-kicker">{t`Last 12 months`}</div>
            {history.error ? (
              <div className="banner" role="alert">
                {describeError(history.error, t`Could not load the history.`)}
              </div>
            ) : null}
            {historyItems.length === 0 && !history.loading ? (
              <p className="budget-detail-note">{t`No history yet.`}</p>
            ) : null}
            <div className="budget-history">
              {historyItems.map((point) => {
                const pointOver = point.remainingMinor < 0
                const pointRatio =
                  point.allocatedMinor > 0
                    ? Math.min(point.spentMinor / point.allocatedMinor, 1)
                    : point.spentMinor > 0
                      ? 1
                      : 0
                const scale =
                  historyMax > 0 ? Math.max(point.allocatedMinor, point.spentMinor) / historyMax : 0
                const label =
                  point.periodYear != null && point.periodSecond != null
                    ? `${formatMonthShort(point.periodYear, point.periodSecond)} ${String(
                        point.periodYear,
                      ).slice(2)}`
                    : budgetPeriodLabel(progress)
                const percent =
                  point.allocatedMinor > 0
                    ? Math.round((point.spentMinor / point.allocatedMinor) * 100)
                    : 0
                return (
                  <div key={`${point.periodDescription}-${point.periodYear}-${point.periodSecond}`}>
                    <div className="budget-history-head">
                      <span className="budget-history-label">
                        {label}
                        <span className="budget-history-pct">{formatPercent(percent, 0)}</span>
                      </span>
                      {pointOver ? <span className="budget-chip over">{t`Over`}</span> : null}
                      <span className={pointOver ? 'over' : 'positive'}>
                        {money(point.spentMinor)} / {money(point.allocatedMinor)}
                      </span>
                    </div>
                    <div
                      className="budget-history-track"
                      style={{ width: `${Math.max(scale * 100, 2)}%` }}
                    >
                      <div
                        className={`budget-history-fill ${
                          pointOver ? 'over' : percent >= 80 ? 'warn' : ''
                        }`}
                        style={{ width: `${Math.round(pointRatio * 100)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        </div>

        <div className="panel-footer">
          <div className="panel-actions">
            <button type="button" className="btn ghost" onClick={onClose}>
              {t`Close`}
            </button>
            <button type="button" className="btn primary" onClick={onEdit}>
              {t`Edit`}
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}
