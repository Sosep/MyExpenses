import { useState } from 'react'
import { t } from '@lingui/core/macro'
import { describeError, getAnnual } from '../../api'
import { formatDate, formatPercent, todayIso } from '../../format'
import { useAsync } from '../../hooks'
import { Money } from '../../privacy'
import { Chart } from '../Chart'
import type { Group } from '../../types'
import { Card, ExportCsvButton } from './shared'

interface AnnualSectionProps {
  accountId: number | 'all'
  onOpenMonth: (range: { from: string; to: string }) => void
}

function monthRange(month: string): { from: string; to: string } {
  const [yearText, monthText] = month.split('-')
  const year = Number(yearText)
  const monthIndex = Number(monthText) - 1
  const lastDay = new Date(year, monthIndex + 1, 0).getDate()
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  }
}

export function AnnualSection({ accountId, onOpenMonth }: AnnualSectionProps) {
  const [today] = useState(todayIso)
  const annual = useAsync(
    () => getAnnual(accountId, today),
    ['report-annual', accountId, today],
  )
  const data = annual.data
  const chartSeries: Group[] = (data?.months ?? []).map((month) => ({
    year: Number(month.month.slice(0, 4)),
    second: Number(month.month.slice(5, 7)) - 1,
    incomeMinor: month.incomeMinor,
    expensesMinor: month.expensesMinor,
    transfersMinor: 0,
    firstDate: `${month.month}-01`,
  }))
  const savingsRate = (net: number, income: number): string =>
    income > 0 ? formatPercent((net / income) * 100) : '—'

  return (
    <Card
      title={t`Last 12 months`}
      description={
        data
          ? t`${formatDate(data.from, { day: '2-digit', month: 'short', year: 'numeric' })} – ${formatDate(data.to, { day: '2-digit', month: 'short', year: 'numeric' })} · ${data.currency}`
          : t`Income, spending and budgets month by month.`
      }
      action={
        data ? (
          <ExportCsvButton
            filename={`informes-annual-${data.from}-${data.to}.csv`}
            rows={[
              [
                t`Month`,
                t`Income (minor units)`,
                t`Spending (minor units)`,
                t`Net (minor units)`,
                t`Budgets assigned (minor units)`,
                t`Operations`,
              ],
              ...data.months.map((month) => [
                month.month,
                month.incomeMinor,
                month.expensesMinor,
                month.netMinor,
                month.budgetAllocatedMinor ?? '',
                month.count,
              ]),
              [
                t`Total`,
                data.totals.incomeMinor,
                data.totals.expensesMinor,
                data.totals.netMinor,
                data.totals.budgetAllocatedMinor ?? '',
                data.totals.count,
              ],
            ]}
          />
        ) : null
      }
    >
      {annual.error ? (
        <div className="banner" role="alert">
          {describeError(annual.error, t`Could not load the last 12 months.`)}
        </div>
      ) : annual.loading && !data ? (
        <p className="card-note">{t`Loading…`}</p>
      ) : data ? (
        <>
          <div className="chart-wrap">
            <Chart
              series={chartSeries}
              grouping="MONTH"
              currency={data.currency}
              fractionDigits={data.fractionDigits}
              ariaLabel={t`Income and spending by month`}
            />
          </div>
          <div className="table-scroll">
            <table className="table report-table">
              <thead>
                <tr>
                  <th>{t`Month`}</th>
                  <th className="num">{t`Income`}</th>
                  <th className="num">{t`Spending`}</th>
                  <th className="num">{t`Net`}</th>
                  <th className="num">{t`Savings rate`}</th>
                  <th className="num">{t`Budgets assigned`}</th>
                  <th className="num">{t`Operations`}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.months.map((month) => (
                  <tr key={month.month}>
                    <td>
                      {formatDate(`${month.month}-01`, {
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="num">
                      <Money
                        scope="totals"
                        amountMinor={month.incomeMinor}
                        currency={data.currency}
                        fractionDigits={data.fractionDigits}
                      />
                    </td>
                    <td className="num">
                      <Money
                        scope="totals"
                        amountMinor={Math.abs(month.expensesMinor)}
                        currency={data.currency}
                        fractionDigits={data.fractionDigits}
                      />
                    </td>
                    <td className="num">
                      <Money
                        scope="totals"
                        amountMinor={month.netMinor}
                        currency={data.currency}
                        fractionDigits={data.fractionDigits}
                        showSign
                      />
                    </td>
                    <td className="num">
                      {savingsRate(month.netMinor, month.incomeMinor)}
                    </td>
                    <td className="num">
                      {month.budgetAllocatedMinor !== undefined ? (
                        <Money
                          scope="totals"
                          amountMinor={month.budgetAllocatedMinor}
                          currency={data.currency}
                          fractionDigits={data.fractionDigits}
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="num">{month.count}</td>
                    <td className="num">
                      <button
                        type="button"
                        className="link"
                        onClick={() => onOpenMonth(monthRange(month.month))}
                      >
                        {t`Open month`}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th>{t`Total`}</th>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={data.totals.incomeMinor}
                      currency={data.currency}
                      fractionDigits={data.fractionDigits}
                    />
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={Math.abs(data.totals.expensesMinor)}
                      currency={data.currency}
                      fractionDigits={data.fractionDigits}
                    />
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={data.totals.netMinor}
                      currency={data.currency}
                      fractionDigits={data.fractionDigits}
                      showSign
                    />
                  </td>
                  <td className="num">
                    {savingsRate(data.totals.netMinor, data.totals.incomeMinor)}
                  </td>
                  <td className="num">
                    {data.totals.budgetAllocatedMinor !== undefined ? (
                      <Money
                        scope="totals"
                        amountMinor={data.totals.budgetAllocatedMinor}
                        currency={data.currency}
                        fractionDigits={data.fractionDigits}
                      />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="num">{data.totals.count}</td>
                  <td />
                </tr>
                <tr>
                  <th>{t`Monthly average`}</th>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={data.totals.avgMonthlyIncomeMinor}
                      currency={data.currency}
                      fractionDigits={data.fractionDigits}
                    />
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={Math.abs(data.totals.avgMonthlyExpensesMinor)}
                      currency={data.currency}
                      fractionDigits={data.fractionDigits}
                    />
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={data.totals.avgMonthlyNetMinor}
                      currency={data.currency}
                      fractionDigits={data.fractionDigits}
                      showSign
                    />
                  </td>
                  <td className="num">
                    {savingsRate(
                      data.totals.avgMonthlyNetMinor,
                      data.totals.avgMonthlyIncomeMinor,
                    )}
                  </td>
                  <td className="num">
                    {data.totals.budgetAllocatedMinor !== undefined ? (
                      <Money
                        scope="totals"
                        amountMinor={Math.trunc(data.totals.budgetAllocatedMinor / 12)}
                        currency={data.currency}
                        fractionDigits={data.fractionDigits}
                      />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="num">{Math.trunc(data.totals.count / 12)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      ) : null}
    </Card>
  )
}
