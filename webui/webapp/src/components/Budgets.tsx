import { useEffect, useMemo, useState } from 'react'
import { useHistoryPanel } from '../navigation'
import { t } from '@lingui/core/macro'
import type { Account, Budget, BudgetProgress } from '../types'
import { describeError, getBudgetProgress, getBudgets } from '../api'
import { readBudgetMonth, rememberBudgetMonth } from '../preferences'
import { budgetPeriodLabel, budgetState, daysLeft, groupingLabel, progressRatio } from '../budgetUi'
import { addMonths, currentMonth, formatMonthKey, formatPercent } from '../format'
import { Money, useMoney } from '../privacy'
import { useAsync } from '../hooks'
import { BudgetDetailPanel } from './BudgetDetailPanel'
import { BudgetEditor } from './BudgetEditor'
import { IconChevronLeft, IconChevronRight } from './Icons'

interface BudgetEntry {
  budget: Budget
  progress: BudgetProgress
}

interface BudgetsProps {
  accounts: Account[]
  defaultAccountId: number
  onDataChanged: (message: string) => void
  onNavigate: (url: string) => void
}

function summaryPercent(spent: number, allocated: number): number {
  return allocated > 0 ? Math.round((spent / allocated) * 100) : 0
}

export function Budgets({
  accounts,
  defaultAccountId,
  onDataChanged,
  onNavigate,
}: BudgetsProps) {
  // One state for the side panel: detail and editor share a single history
  // entry, so going from one to the other does not leave a dead "back" step.
  const [panel, setPanel] = useState<
    { kind: 'detail'; entry: BudgetEntry } | { kind: 'create' } | { kind: 'edit'; entry: BudgetEntry } | null
  >(null)
  const closePanel = useHistoryPanel(panel !== null, () => setPanel(null))
  const summaryMoney = useMoney('totals')
  const cardMoney = useMoney('transactions')
  // The month the user was looking at survives a reload, like the other
  // screen-level selections.
  const [month, setMonth] = useState(() => readBudgetMonth(currentMonth()))
  useEffect(() => {
    rememberBudgetMonth(month)
  }, [month])
  const current = currentMonth()
  const atCurrentMonth = month >= current
  const [year, monthNumber] = month.split('-').map(Number)
  const entries = useAsync<BudgetEntry[]>(async () => {
    const budgets = await getBudgets()
    const progress = await Promise.all(
      budgets.map((budget) =>
        budget.grouping === 'MONTH'
          ? getBudgetProgress(budget.id, year, monthNumber - 1)
          : getBudgetProgress(budget.id),
      ),
    )
    return budgets
      .map((budget, index) => ({ budget, progress: progress[index] }))
      .filter((entry) => Boolean(entry.progress))
  }, ['budgets', month])

  const items = entries.data ?? []
  const loading = entries.loading && !entries.data

  const summary = useMemo(() => {
    if (items.length === 0) return null
    const currency = items[0].progress.currency
    const period = budgetPeriodLabel(items[0].progress)
    const periodKey = (progress: BudgetProgress) =>
      `${progress.grouping}|${progress.periodYear}|${progress.periodSecond}|${progress.periodStart}|${progress.periodEnd}`
    const comparable = items.every(
      (entry) =>
        entry.progress.currency === currency &&
        periodKey(entry.progress) === periodKey(items[0].progress),
    )
    if (!comparable) return null
    return items.reduce(
      (total, entry) => ({
        currency,
        fractionDigits: items[0].progress.fractionDigits,
        period,
        allocated: total.allocated + entry.progress.allocatedMinor,
        spent: total.spent + entry.progress.spentMinor,
        remaining: total.remaining + entry.progress.remainingMinor,
      }),
      {
        currency,
        fractionDigits: items[0].progress.fractionDigits,
        period,
        allocated: 0,
        spent: 0,
        remaining: 0,
      },
    )
  }, [items])

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t`Budgets`}</h1>
          <p>
            {items.length === 0
              ? t`Spending limits per account and period`
              : t`${items.length} budgets · ${formatMonthKey(month)}`}
          </p>
        </div>
        <div className="page-actions">
          <div className="month-nav">
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMonth(addMonths(month, -1))}
              aria-label={t`Previous month`}
            >
              <IconChevronLeft />
            </button>
            <span>{formatMonthKey(month)}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setMonth(addMonths(month, 1))}
              aria-label={t`Next month`}
              title={atCurrentMonth ? t`There is no later period` : undefined}
              disabled={atCurrentMonth}
            >
              <IconChevronRight />
            </button>
          </div>
          <button
            type="button"
            className="btn ghost"
            onClick={entries.reload}
            disabled={entries.loading}
          >
            {entries.loading ? t`Refreshing…` : t`Refresh`}
          </button>
          <button type="button" className="btn primary" onClick={() => setPanel({ kind: 'create' })}>
            {t`New budget`}
          </button>
        </div>
      </div>

      {entries.error ? (
        <div className="banner" role="alert">
          <span>{describeError(entries.error, t`Could not load the budgets.`)}</span>
          <button type="button" className="btn ghost" onClick={entries.reload}>
            {t`Try again`}
          </button>
        </div>
      ) : null}

      {loading ? (
        <div className="card">
          <p className="card-note">{t`Loading budgets…`}</p>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-page">
          <div className="card empty-card">
            <h2>{t`No budgets yet`}</h2>
            <p>
              {t`Create a budget in the Android app. Its progress for the current period will show up here.`}
            </p>
          </div>
        </div>
      ) : (
        <>
          {summary ? (
            <div className="budget-summary">
              <div className="budget-summary-head">
                <span>{summary.period}</span>
                <span className="muted">{t`All budgets`}</span>
              </div>
              <div className="budget-summary-figures">
                <span>
                  <strong>
                    <Money
                      scope="totals"
                      amountMinor={summary.spent}
                      currency={summary.currency}
                      fractionDigits={summary.fractionDigits}
                    />
                  </strong>{' '}
                  {t`spent`}
                </span>
                <span>
                  <strong>
                    <Money
                      scope="totals"
                      amountMinor={summary.allocated}
                      currency={summary.currency}
                      fractionDigits={summary.fractionDigits}
                    />
                  </strong>{' '}
                  {t`allocated`}
                </span>
                <span className={summary.remaining < 0 ? 'over' : 'positive'}>
                  {summary.remaining < 0
                    ? t`${summaryMoney(
                        Math.abs(summary.remaining),
                        summary.currency,
                        summary.fractionDigits,
                      )} over`
                    : t`${summaryMoney(
                        summary.remaining,
                        summary.currency,
                        summary.fractionDigits,
                      )} left`}
                </span>
              </div>
              <div className="budget-summary-bar">
                <div className="budget-bar">
                  <div
                    className={`budget-fill ${budgetState(summary.spent, summary.allocated)}`}
                    style={{
                      width: `${Math.min(
                        summary.allocated > 0 ? (summary.spent / summary.allocated) * 100 : 0,
                        100,
                      )}%`,
                    }}
                  />
                </div>
                <span className="budget-summary-pct">
                  {formatPercent(summaryPercent(summary.spent, summary.allocated), 0)}
                </span>
              </div>
            </div>
          ) : null}

          <div className="budget-grid">
            {items.map(({ budget, progress }) => {
              const ratio = progressRatio(progress)
              const over = progress.remainingMinor < 0
              const days = daysLeft(progress)
              return (
                <article key={budget.id} className="card budget-card" data-budget-id={budget.id}>
                  <header className="budget-card-head">
                    <div>
                      <h2>{budget.title}</h2>
                      <p>
                        {budget.accountName ?? t`Account`} · {groupingLabel(budget.grouping)}
                      </p>
                    </div>
                    {over ? <span className="budget-chip over">{t`Over`}</span> : null}
                  </header>

                  <div className="budget-period">{budgetPeriodLabel(progress)}</div>

                  <div className="budget-figures">
                    <span>
                      <Money
                        amountMinor={progress.spentMinor}
                        currency={progress.currency}
                        fractionDigits={progress.fractionDigits}
                      />{' '}
                      {t`of`}{' '}
                      <Money
                        amountMinor={progress.allocatedMinor}
                        currency={progress.currency}
                        fractionDigits={progress.fractionDigits}
                      />
                    </span>
                    <span className={over ? 'over' : 'positive'}>
                      {over
                        ? t`Over by ${cardMoney(
                            Math.abs(progress.remainingMinor),
                            progress.currency,
                            progress.fractionDigits,
                          )}`
                        : t`${cardMoney(
                            progress.remainingMinor,
                            progress.currency,
                            progress.fractionDigits,
                          )} left`}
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
                    <div
                      className={`budget-fill ${budgetState(progress.spentMinor, progress.allocatedMinor)}`}
                      style={{ width: `${Math.round(ratio * 100)}%` }}
                    />
                  </div>

                  <footer className="budget-card-foot">
                    <span>{t`${formatPercent(ratio * 100, 0)} used`}</span>
                    {days !== null ? (
                      <span>
                        {t`${days} days left`}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="btn ghost budget-detail-btn"
                      data-action="budget-detail"
                      onClick={() => setPanel({ kind: 'detail', entry: { budget, progress } })}
                    >
                      {t`Detail`}
                    </button>
                    <button
                      type="button"
                      className="btn ghost budget-edit"
                      onClick={() => setPanel({ kind: 'edit', entry: { budget, progress } })}
                    >
                      {t`Edit`}
                    </button>
                  </footer>

                  {budget.description ? (
                    <p className="budget-description">{budget.description}</p>
                  ) : null}
                </article>
              )
            })}
          </div>

          {!summary ? (
            <p className="budget-note">
              {t`Budgets with different currencies or periods are shown separately.`}
            </p>
          ) : null}
        </>
      )}

      {panel?.kind === 'detail' ? (
        <BudgetDetailPanel
          budget={panel.entry.budget}
          progress={panel.entry.progress}
          onEdit={() => setPanel({ kind: 'edit', entry: panel.entry })}
          onClose={closePanel}
          onNavigate={onNavigate}
        />
      ) : null}

      {panel?.kind === 'create' || panel?.kind === 'edit' ? (
        <BudgetEditor
          mode={panel.kind === 'create' ? 'create' : 'edit'}
          budget={panel.kind === 'edit' ? panel.entry.budget : undefined}
          progress={panel.kind === 'edit' ? panel.entry.progress : undefined}
          accounts={accounts}
          defaultAccountId={
            panel.kind === 'edit' ? panel.entry.budget.accountId : defaultAccountId
          }
          onClose={closePanel}
          onSaved={(message) => {
            closePanel()
            onDataChanged(message)
          }}
        />
      ) : null}
    </>
  )
}
