import { useState } from 'react'
import { plural, t } from '@lingui/core/macro'
import type { Account } from '../../types'
import { describeError, getBudgetHistory, getBudgetVariance } from '../../api'
import { formatDateRange, formatPercent } from '../../format'
import { useAsync } from '../../hooks'
import { Money } from '../../privacy'
import { budgetHistoryLabel, budgetPeriodLabel, groupingLabel } from '../../budgetUi'
import { SearchSelect } from '../SearchSelect'
import {
  budgetPercent,
  budgetStateLabel,
  budgetSummary,
  budgetTransactionsSearch,
  loadBudgetProgresses,
} from './budgetProgress'
import { Card, Kpi } from './shared'

export function BudgetsTab({
  accounts,
  range,
  onNavigate,
}: {
  accounts: Account[]
  range: { from: string; to: string }
  onNavigate: (url: string) => void
}) {
  const [grouping, setGrouping] = useState('all')
  const [accountId, setAccountId] = useState('all')
  const [historyBudgetId, setHistoryBudgetId] = useState<string | null>(null)
  const budgets = useAsync(() => loadBudgetProgresses(), ['report-budgets'])
  const variance = useAsync(
    () =>
      getBudgetVariance(
        accountId === 'all' ? 'all' : Number(accountId),
        range.from,
        range.to,
      ),
    ['report-budget-variance', accountId, range.from, range.to],
  )
  const reportAccounts = accounts.filter(
    (account) =>
      account.portfolioRole === 'NONE' && !account.excludeFromTotals && !account.sealed,
  )
  const entries = (budgets.data ?? []).filter(
    (entry) =>
      (grouping === 'all' || entry.budget.grouping === grouping) &&
      (accountId === 'all' || entry.progress.accountId === Number(accountId)),
  )
  const summary = budgetSummary(entries)
  const over = entries.filter((entry) => budgetStateLabel(entry.progress) === 'over')
  const warn = entries.filter((entry) => budgetStateLabel(entry.progress) === 'warn')
  const varianceRows = (variance.data ?? []).filter(
    (entry) => grouping === 'all' || entry.grouping === grouping,
  )
  const historyBudget =
    entries.find((entry) => String(entry.budget.id) === historyBudgetId) ?? entries[0]
  const history = useAsync(
    () =>
      historyBudget
        ? getBudgetHistory(historyBudget.budget.id, 12)
        : Promise.resolve([]),
    ['report-budget-history', historyBudget?.budget.id ?? 'none'],
  )
  const historyMax = Math.max(
    1,
    ...(history.data ?? []).flatMap((point) => [point.allocatedMinor, point.spentMinor]),
  )

  return (
    <>
      {budgets.error ? (
        <div className="banner" role="alert">
          {describeError(budgets.error, t`Could not load the budgets.`)}
        </div>
      ) : null}

      <div className="report-filters budget-filters">
        <label className="field compact-field">
          <span>{t`Frequency`}</span>
          <select value={grouping} onChange={(event) => setGrouping(event.target.value)}>
            <option value="all">{t`All`}</option>
            <option value="DAY">{t`Daily`}</option>
            <option value="WEEK">{t`Weekly`}</option>
            <option value="MONTH">{t`Monthly`}</option>
            <option value="YEAR">{t`Yearly`}</option>
          </select>
        </label>
        <label className="field compact-field">
          <span>{t`Account`}</span>
          <SearchSelect
            ariaLabel={t`Account`}
            value={accountId}
            options={[
              { value: 'all', label: t`All accounts` },
              ...reportAccounts.map((account) => ({
                value: String(account.id),
                label: account.label,
              })),
            ]}
            onChange={setAccountId}
          />
        </label>
        <button
          type="button"
          className="btn ghost"
          onClick={() => onNavigate('?view=budgets')}
        >
          {t`Manage budgets`}
        </button>
      </div>

      <div className="kpis">
        <Kpi
          label={t`Limit for the period`}
          tone="sky"
          value={
            summary ? (
              <Money
                scope="totals"
                amountMinor={summary.allocated}
                currency={summary.currency}
                fractionDigits={summary.fractionDigits}
              />
            ) : (
              '—'
            )
          }
          foot={summary ? `${summary.currency} · ${summary.periodDescription}` : t`No budgets`}
        />
        <Kpi
          label={t`Already spent`}
          tone="rose"
          value={
            summary ? (
              <Money
                scope="totals"
                amountMinor={summary.spent}
                currency={summary.currency}
                fractionDigits={summary.fractionDigits}
              />
            ) : (
              '—'
            )
          }
        />
        <Kpi
          label={t`Still available`}
          tone="mint"
          value={
            summary ? (
              <Money
                scope="totals"
                amountMinor={summary.remaining}
                currency={summary.currency}
                fractionDigits={summary.fractionDigits}
                showSign
              />
            ) : (
              '—'
            )
          }
        />
        <Kpi
          label={t`Consumed`}
          tone="lav"
          value={
            summary && summary.allocated > 0
              ? formatPercent((summary.spent / summary.allocated) * 100)
              : '—'
          }
          foot={
            over.length > 0
              ? t`${plural(over.length, {
                  one: '# budget over the limit',
                  other: '# budgets over the limit',
                })}`
              : t`${plural(warn.length, {
                  one: '# close to the limit',
                  other: '# close to the limit',
                })}`
          }
        />
      </div>

      {entries.length > 0 && !summary ? (
        <p className="banner info">
          {t`Budgets with different currencies or periods are shown separately.`}
        </p>
      ) : null}

      {entries.length === 0 && !budgets.loading ? (
        <Card title={t`Budgets`}>
          <div className="empty">
            <h3>{t`No budgets yet`}</h3>
            <p>{t`Create a budget in the app to follow its spending here.`}</p>
          </div>
        </Card>
      ) : null}

      {warn.length + over.length > 0 ? (
        <Card
          title={t`Needs attention`}
          description={t`Budgets close to or over their limit, marked with text and an icon.`}
        >
          <div className="budget-alerts">
            {[...over, ...warn].map((entry) => {
              const state = budgetStateLabel(entry.progress)
              return (
                <div className={`budget-alert ${state}`} key={entry.budget.id}>
                  <span className="budget-alert-icon" aria-hidden="true">
                    {state === 'over' ? '!' : '≈'}
                  </span>
                  <div>
                    <strong>{entry.budget.title}</strong>
                    <div className="card-note">
                      {state === 'over'
                        ? t`Over the limit by ${formatPercent(
                            budgetPercent(entry.progress) - 100,
                          )}`
                        : t`${formatPercent(budgetPercent(entry.progress))} of the limit used`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="link"
                    onClick={() => onNavigate(budgetTransactionsSearch(entry))}
                  >
                    {t`See operations`}
                  </button>
                </div>
              )
            })}
          </div>
        </Card>
      ) : null}

      <div className="budget-report-list">
        {entries.map((entry) => {
          const state = budgetStateLabel(entry.progress)
          const percent = budgetPercent(entry.progress)
          const account = accounts.find((item) => item.id === entry.progress.accountId)
          return (
            <Card
              key={entry.budget.id}
              title={entry.budget.title}
              description={`${groupingLabel(entry.budget.grouping)} · ${
                account?.label ?? entry.budget.accountName ?? ''
              } · ${budgetPeriodLabel(entry.progress)}`}
              action={
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    onNavigate(`?view=budgets&detail=${entry.budget.id}`)
                  }
                >
                  {t`Open the budget`}
                </button>
              }
            >
              <div className="budget-report-body">
                <div className="budget-report-numbers">
                  <span>
                    {t`Spent`}{' '}
                    <strong>
                      <Money
                        scope="totals"
                        amountMinor={entry.progress.spentMinor}
                        currency={entry.progress.currency}
                        fractionDigits={entry.progress.fractionDigits}
                      />
                    </strong>
                  </span>
                  <span>
                    {t`Limit`}{' '}
                    <strong>
                      <Money
                        scope="totals"
                        amountMinor={entry.progress.allocatedMinor}
                        currency={entry.progress.currency}
                        fractionDigits={entry.progress.fractionDigits}
                      />
                    </strong>
                  </span>
                  <span className={`budget-report-state ${state}`}>
                    {state === 'over'
                      ? t`Over the limit`
                      : state === 'warn'
                        ? t`Close to the limit`
                        : t`Within the limit`}
                  </span>
                </div>
                <div className="budget-report-bar">
                  <div
                    className={`budget-report-fill ${state}`}
                    style={{ width: `${Math.min(percent, 100)}%` }}
                  />
                </div>
                <div className="budget-report-foot">
                  <span>{formatPercent(percent)}</span>
                  <button
                    type="button"
                    className="link"
                    onClick={() => onNavigate(budgetTransactionsSearch(entry))}
                  >
                    {t`See operations`}
                  </button>
                </div>
              </div>
            </Card>
          )
        })}
      </div>

      {variance.error ? (
        <div className="banner" role="alert">
          {describeError(variance.error, t`Could not load the budget comparison.`)}
        </div>
      ) : null}

      {variance.data && varianceRows.length === 0 && entries.length > 0 ? (
        <p className="banner info">
          {t`No complete budget period falls inside this range, so no limit can be compared here. Limits are monthly: try a whole month, quarter or year.`}
        </p>
      ) : null}

      {varianceRows.map((entry) => (
        <Card
          key={entry.budgetId}
          title={entry.title}
          description={t`Assigned against spending by category · ${formatDateRange(
            entry.periodStart,
            entry.periodEnd,
          )}`}
        >
          <div className="summary-rows">
            <div className="summary-row">
              <span>{t`Assigned`}</span>
              <strong>
                {entry.allocatedMinor != null ? (
                  <Money
                    scope="totals"
                    amountMinor={entry.allocatedMinor}
                    currency={entry.currency}
                    fractionDigits={entry.fractionDigits}
                  />
                ) : (
                  '—'
                )}
              </strong>
            </div>
            <div className="summary-row">
              <span>{t`Spent`}</span>
              <strong>
                <Money
                  scope="totals"
                  amountMinor={entry.spentMinor}
                  currency={entry.currency}
                  fractionDigits={entry.fractionDigits}
                />
              </strong>
            </div>
            {entry.unaccountedMinor !== 0 ? (
              <div className="summary-row">
                <span>{t`Unattributed`}</span>
                <strong>
                  <Money
                    scope="totals"
                    amountMinor={entry.unaccountedMinor}
                    currency={entry.currency}
                    fractionDigits={entry.fractionDigits}
                    showSign
                  />
                </strong>
              </div>
            ) : null}
          </div>
          <div className="table-scroll">
            <table className="table report-table">
              <thead>
                <tr>
                  <th>{t`Category`}</th>
                  <th className="num">{t`Assigned`}</th>
                  <th className="num">{t`Spent`}</th>
                  <th className="num">{t`Difference`}</th>
                  <th className="num">{t`Share`}</th>
                </tr>
              </thead>
              <tbody>
                {entry.categories.map((category) => {
                  const overCategory = category.varianceMinor < 0
                  const scale = Math.max(category.allocatedMinor, category.spentMinor, 1)
                  return (
                    <tr key={`${entry.budgetId}-${category.categoryId}`}>
                      <td style={{ paddingLeft: `${category.level * 14 + 8}px` }}>
                        {category.label ?? t`No category`}
                        {overCategory ? (
                          <span className="budget-report-state over"> ! {t`Over the limit`}</span>
                        ) : null}
                        <div className="budget-report-bar" aria-hidden="true">
                          <div
                            className="budget-report-fill assigned"
                            style={{
                              width: `${Math.min((category.allocatedMinor / scale) * 100, 100)}%`,
                            }}
                          />
                        </div>
                        <div className="budget-report-bar" aria-hidden="true">
                          <div
                            className={`budget-report-fill ${overCategory ? 'over' : 'warn'}`}
                            style={{
                              width: `${Math.min((category.spentMinor / scale) * 100, 100)}%`,
                            }}
                          />
                        </div>
                      </td>
                      <td className="num">
                        <Money
                          scope="totals"
                          amountMinor={category.allocatedMinor}
                          currency={entry.currency}
                          fractionDigits={entry.fractionDigits}
                        />
                      </td>
                      <td className="num">
                        <Money
                          scope="totals"
                          amountMinor={category.spentMinor}
                          currency={entry.currency}
                          fractionDigits={entry.fractionDigits}
                        />
                      </td>
                      <td className="num">
                        <Money
                          scope="totals"
                          amountMinor={category.varianceMinor}
                          currency={entry.currency}
                          fractionDigits={entry.fractionDigits}
                          showSign
                        />
                      </td>
                      <td className="num">{formatPercent(category.share)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      {entries.length > 0 ? (
        <Card
          title={t`12-month history`}
          description={t`Assigned against spending, month by month.`}
          action={
            <SearchSelect
              ariaLabel={t`Budget`}
              value={historyBudget ? String(historyBudget.budget.id) : 'all'}
              options={entries.map((entry) => ({
                value: String(entry.budget.id),
                label: entry.budget.title,
              }))}
              onChange={setHistoryBudgetId}
            />
          }
        >
          {history.error ? (
            <div className="banner">{describeError(history.error, t`Could not load the history.`)}</div>
          ) : history.loading && !history.data ? (
            <p className="card-note">{t`Loading…`}</p>
          ) : (
            <div className="summary-rows">
              {(history.data ?? []).map((point, index) => (
                <div className="summary-row" key={`${point.periodYear}-${point.periodSecond}-${index}`}>
                  <span>
                    {budgetHistoryLabel(point, historyBudget?.progress)}
                    <span className="card-note">
                      {' '}
                      ·{' '}
                      <Money
                        scope="totals"
                        amountMinor={point.allocatedMinor}
                        currency={historyBudget?.progress.currency ?? 'EUR'}
                        fractionDigits={historyBudget?.progress.fractionDigits ?? 2}
                      />{' '}
                      /{' '}
                      <Money
                        scope="totals"
                        amountMinor={point.spentMinor}
                        currency={historyBudget?.progress.currency ?? 'EUR'}
                        fractionDigits={historyBudget?.progress.fractionDigits ?? 2}
                      />
                    </span>
                    <span className="budget-report-bar" aria-hidden="true">
                      <span
                        className="budget-report-fill assigned"
                        style={{ width: `${(point.allocatedMinor / historyMax) * 100}%` }}
                      />
                    </span>
                    <span className="budget-report-bar" aria-hidden="true">
                      <span
                        className="budget-report-fill warn"
                        style={{ width: `${(point.spentMinor / historyMax) * 100}%` }}
                      />
                    </span>
                  </span>
                </div>
              ))}
              {(history.data ?? []).length === 0 ? (
                <p className="card-note">{t`No history for this budget yet.`}</p>
              ) : null}
            </div>
          )}
        </Card>
      ) : null}
    </>
  )
}
