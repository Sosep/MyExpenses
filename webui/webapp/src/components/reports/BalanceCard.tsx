import { useEffect, useState } from 'react'
import { plural, t } from '@lingui/core/macro'
import type { Account, BalanceSeries } from '../../types'
import { describeError, getBalanceSeries } from '../../api'
import { formatDate, formatPercent } from '../../format'
import { useAsync } from '../../hooks'
import { Money } from '../../privacy'
import type { ReportBalanceRange } from '../../preferences'
import { sumLastBalances } from '../../reportUi'
import { MultiPicker } from '../MultiPicker'
import { DateField } from '../DateField'
import { LineChart } from '../LineChart'
import type { LineSeries } from '../LineChart'
import { Card } from './shared'

export type BalanceMode = 'assetsDebts' | 'perAccount'
type Granularity = 'auto' | 'day' | 'week' | 'month'

const COLORS = ['var(--cat-1)', 'var(--cat-2)', 'var(--cat-3)', 'var(--cat-4)', 'var(--cat-5)']

const RANGES: readonly ReportBalanceRange[] = [
  'm1',
  'm3',
  'm6',
  'y1',
  'y2',
  'y5',
  'all',
  'custom',
]

function rangeLabel(range: ReportBalanceRange): string {
  switch (range) {
    case 'm1':
      return t`1 month`
    case 'm3':
      return t`3 months`
    case 'm6':
      return t`6 months`
    case 'y1':
      return t`1 year`
    case 'y2':
      return t`2 years`
    case 'y5':
      return t`5 years`
    case 'all':
      return t`All history`
    default:
      return t`Custom`
  }
}

interface BalanceCardProps {
  accounts: Account[]
  selectedIds: number[]
  onSelectedIds: (ids: number[]) => void
  rangeKey: ReportBalanceRange
  onRangeKey: (range: ReportBalanceRange) => void
  custom: { from: string; to: string }
  onCustom: (range: { from: string; to: string }) => void
  range: { from: string; to: string }
  mode: BalanceMode
  onMode: (mode: BalanceMode) => void
  compact?: boolean
}

export function BalanceCard({
  accounts,
  selectedIds,
  onSelectedIds,
  rangeKey,
  onRangeKey,
  custom,
  onCustom,
  range,
  mode,
  onMode,
  compact = false,
}: BalanceCardProps) {
  const [granularity, setGranularity] = useState<Granularity>('auto')
  const [currency, setCurrency] = useState<string | null>(null)
  const data = useAsync<BalanceSeries | null>(
    () =>
      selectedIds.length === 0
        ? Promise.resolve(null)
        : getBalanceSeries(selectedIds, range.from, range.to, granularity),
    ['balance-series', selectedIds.join(','), range.from, range.to, granularity],
  )

  const reportAccounts = accounts.filter(
    (account) =>
      account.portfolioRole === 'NONE' && !account.excludeFromTotals && !account.sealed,
  )
  // With one account selected, the currency picker must follow it instead of
  // keeping the first currency and hiding the requested line.
  useEffect(() => {
    if (selectedIds.length !== 1 || !data.data) return
    const entry = data.data.accounts.find((account) => account.id === selectedIds[0])
    if (entry) setCurrency(entry.currency)
  }, [selectedIds, data.data])
  const activeCurrency =
    data.data?.currencies.find((entry) => entry.code === currency)?.code ??
    data.data?.currencies[0]?.code ??
    null
  const total = data.data?.totals.find((entry) => entry.currency === activeCurrency)
  const visibleAccounts =
    data.data?.accounts.filter((entry) => entry.currency === activeCurrency) ?? []
  // The summary describes exactly the max six series the chart draws.
  const chartedAccounts = visibleAccounts.slice(0, 6)
  // Assets/debts replaces the old single Total line (decided in
  // SPEC-patrimonio-cuentas): assets and debts are magnitudes, so debts
  // are drawn negated against the same axis and the net is their sum.
  const series: LineSeries[] =
    mode === 'assetsDebts'
      ? total && total.series.some((point) => point.assetsMinor != null)
        ? [
            {
              key: `assets-${total.currency}`,
              label: t`Assets`,
              color: COLORS[0],
              points: total.series.map((point) => ({
                date: point.date,
                valueMinor: point.assetsMinor ?? 0,
              })),
            },
            {
              key: `debts-${total.currency}`,
              label: t`Debts`,
              color: COLORS[2],
              points: total.series.map((point) => ({
                date: point.date,
                valueMinor: -(point.debtsMinor ?? 0),
              })),
            },
            {
              key: `net-${total.currency}`,
              label: t`Net`,
              color: COLORS[1],
              points: total.series.map((point) => ({
                date: point.date,
                valueMinor: point.balanceMinor,
              })),
            },
          ]
        : total
          ? [
              {
                key: `total-${total.currency}`,
                label: t`${plural(visibleAccounts.length, {
                  one: 'Total of # account',
                  other: 'Total of # accounts',
                })}`,
                color: COLORS[0],
                points: total.series.map((point) => ({
                  date: point.date,
                  valueMinor: point.balanceMinor,
                })),
              },
            ]
          : []
      : chartedAccounts.map((entry, index) => ({
          key: String(entry.id),
          label: `${entry.label} (${entry.currency})`,
          color: COLORS[index % COLORS.length],
          points: entry.series.map((point) => ({
            date: point.date,
            valueMinor: point.balanceMinor,
          })),
        }))

  const startBalance =
    mode === 'assetsDebts'
      ? (total?.startBalanceMinor ?? 0)
      : chartedAccounts.reduce((sum, entry) => sum + entry.startBalanceMinor, 0)
  const endBalance =
    mode === 'assetsDebts'
      ? (total?.series.at(-1)?.balanceMinor ?? startBalance)
      : sumLastBalances(chartedAccounts)
  const change = endBalance - startBalance
  const changePercent = startBalance !== 0 ? (change / Math.abs(startBalance)) * 100 : null
  const firstDate = visibleAccounts
    .map((entry) => entry.firstTransactionDate)
    .filter((date): date is string => Boolean(date))
    .sort()[0]
  const firstCurrency = data.data?.currencies.find((entry) => entry.code === activeCurrency)
  const noMovements =
    visibleAccounts.length > 0 &&
    visibleAccounts.every(
      (entry) => entry.periodIncomeMinor === 0 && entry.periodExpensesMinor === 0,
    )

  return (
    <Card
      title={t`How my balances evolve`}
      description={t`See how the money in your accounts has changed over time.`}
      action={
        <div className="segmented" role="group" aria-label={t`Scope`}>
          <button
            type="button"
            className={mode === 'assetsDebts' ? 'active' : ''}
            aria-pressed={mode === 'assetsDebts'}
            onClick={() => onMode('assetsDebts')}
          >
            {t`Assets and debts`}
          </button>
          <button
            type="button"
            className={mode === 'perAccount' ? 'active' : ''}
            aria-pressed={mode === 'perAccount'}
            onClick={() => onMode('perAccount')}
          >
            {t`By account`}
          </button>
        </div>
      }
    >
      <div className={`balance-controls ${compact ? 'compact' : ''}`}>
        <label className="field compact-field">
          <span>{t`Range`}</span>
          <select
            value={rangeKey}
            onChange={(event) => onRangeKey(event.target.value as ReportBalanceRange)}
          >
            {RANGES.map((option) => (
              <option key={option} value={option}>
                {rangeLabel(option)}
              </option>
            ))}
          </select>
        </label>
        {rangeKey === 'custom' ? (
          <>
            <label className="field compact-field">
              <span>{t`From`}</span>
              <DateField
                ariaLabel={t`From`}
                value={custom.from}
                onChange={(iso) => onCustom({ ...custom, from: iso })}
              />
            </label>
            <label className="field compact-field">
              <span>{t`To`}</span>
              <DateField
                ariaLabel={t`To`}
                value={custom.to}
                onChange={(iso) => onCustom({ ...custom, to: iso })}
              />
            </label>
          </>
        ) : null}
        <label className="field compact-field">
          <span>{t`Grouping`}</span>
          <select
            value={granularity}
            onChange={(event) => setGranularity(event.target.value as Granularity)}
          >
            <option value="auto">{t`Automatic`}</option>
            <option value="day">{t`Daily`}</option>
            <option value="week">{t`Weekly`}</option>
            <option value="month">{t`Monthly`}</option>
          </select>
        </label>
        {data.data && data.data.currencies.length > 1 ? (
          <label className="field compact-field">
            <span>{t`Currency`}</span>
            <select
              value={activeCurrency ?? ''}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {data.data.currencies.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.code}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="balance-accounts">
          <span className="field-label">{t`Accounts`}</span>
          <MultiPicker
            ariaLabel={t`Add an account to the chart`}
            options={reportAccounts.map((account) => ({
              value: String(account.id),
              label: `${account.label} (${account.currency})`,
            }))}
            values={selectedIds.map(String)}
            onChange={(values) => onSelectedIds(values.map(Number))}
          />
        </div>
      </div>

      {data.data?.mixedCurrencies ? (
        <p className="banner info" role="status">
          {t`Historical conversion between currencies is not available. Each currency is shown on its own line.`}
        </p>
      ) : null}
      {data.data?.granularityFallback ? (
        <p className="banner info" role="status">
          {t`That grouping would return too many points, so the automatic one was used.`}
        </p>
      ) : null}
      {firstDate && firstDate > range.from ? (
        <p className="card-note report-note">
          {t`Reliable history starts on ${formatDate(firstDate, { day: '2-digit', month: 'short', year: 'numeric' })}.`}
        </p>
      ) : null}
      {noMovements ? (
        <p className="card-note report-note">
          {t`There were no movements in this range; the line keeps the balance known at the start.`}
        </p>
      ) : null}

      {data.error ? (
        <div className="banner" role="alert">
          {describeError(data.error, t`Could not load the balances.`)}
        </div>
      ) : data.loading && !data.data ? (
        <div className="chart-skeleton skeleton" aria-hidden="true" />
      ) : activeCurrency ? (
        <>
          <div className="chart-wrap">
            <LineChart
              series={series}
              currency={activeCurrency}
              fractionDigits={firstCurrency?.fractionDigits ?? 2}
              ariaLabel={t`Historical balance of the selected accounts`}
              granularity={data.data?.granularity}
            />
          </div>
          <div className="balance-summary">
            <div>
              <span className="field-label">{t`Starting balance`}</span>
              <strong>
                <Money
                  scope="totals"
                  amountMinor={startBalance}
                  currency={activeCurrency}
                  fractionDigits={firstCurrency?.fractionDigits ?? 2}
                />
              </strong>
            </div>
            <div>
              <span className="field-label">{t`Ending balance`}</span>
              <strong>
                <Money
                  scope="totals"
                  amountMinor={endBalance}
                  currency={activeCurrency}
                  fractionDigits={firstCurrency?.fractionDigits ?? 2}
                />
              </strong>
            </div>
            <div>
              <span className="field-label">{t`Balance change`}</span>
              <strong>
                <Money
                  scope="totals"
                  amountMinor={change}
                  currency={activeCurrency}
                  fractionDigits={firstCurrency?.fractionDigits ?? 2}
                  showSign
                />
                {changePercent !== null ? (
                  <span className="delta"> · {formatPercent(changePercent)}</span>
                ) : null}
              </strong>
            </div>
          </div>
          {mode === 'perAccount' && visibleAccounts.length > 6 ? (
            <p className="card-note report-note">
              {t`Showing 6 of ${visibleAccounts.length} accounts. Remove one to add another.`}
            </p>
          ) : null}
        </>
      ) : (
        <div className="empty">
          <h3>{t`No accounts selected`}</h3>
          <p>{t`Choose at least one account to draw its balance.`}</p>
        </div>
      )}
    </Card>
  )
}
