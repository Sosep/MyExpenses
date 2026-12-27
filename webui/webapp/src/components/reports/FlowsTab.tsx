import { useState } from 'react'
import { plural, t } from '@lingui/core/macro'
import type { BreakdownItem } from '../../types'
import { describeError, getBreakdown, getCategories, getReportSummary } from '../../api'
import { formatPercent } from '../../format'
import { useAsync } from '../../hooks'
import { useHistoryPanel } from '../../navigation'
import { Money } from '../../privacy'
import type { ReportFlowType } from '../../preferences'
import type { ChartGrouping } from '../Chart'
import { MultiPicker } from '../MultiPicker'
import { ReportPanel } from '../ReportPanel'
import { BreakdownCard, Card, Delta, EvolutionCard, ExportCsvButton, Kpi } from './shared'

type BreakdownBy = 'category' | 'payee' | 'method' | 'tag'

interface FlowsTabProps {
  flowType: ReportFlowType
  onFlowTypeChange: (type: ReportFlowType) => void
  accountId: number | 'all'
  range: { from: string; to: string }
  previousRange: { from: string; to: string }
  compare: boolean
  grouping: ChartGrouping
  homeCurrency: string
  categoryIds: number[]
  onCategoryIds: (ids: number[]) => void
}

function daysBetween(from: string, to: string): number {
  return (
    Math.round(
      (new Date(`${to}T00:00:00`).getTime() - new Date(`${from}T00:00:00`).getTime()) /
        86400000,
    ) + 1
  )
}

export function FlowsTab({
  flowType,
  onFlowTypeChange,
  accountId,
  range,
  previousRange,
  compare,
  grouping,
  homeCurrency,
  categoryIds,
  onCategoryIds,
}: FlowsTabProps) {
  const [selected, setSelected] = useState<BreakdownItem | null>(null)
  // One grouping for the whole screen, whichever side is showing.
  const [by, setBy] = useState<BreakdownBy>('category')
  const closeSelected = useHistoryPanel(selected !== null, () => setSelected(null))
  const reportAccountId = accountId === 'all' ? 0 : accountId
  // The category filter narrows the KPI too, but only in category grouping:
  // the other groupings have no category criterion in the breakdown.
  const summaryFilters =
    by === 'category' && categoryIds.length > 0 ? { categoryIds } : {}
  const categories = useAsync(() => getCategories(), ['report-categories'])
  const summary = useAsync(
    () => getReportSummary(reportAccountId, range.from, range.to, summaryFilters),
    [
      'report-summary',
      reportAccountId,
      range.from,
      range.to,
      summaryFilters.categoryIds?.join(',') ?? '',
    ],
  )
  const previous = useAsync(
    () =>
      compare
        ? getReportSummary(
            reportAccountId,
            previousRange.from,
            previousRange.to,
            summaryFilters,
          )
        : Promise.resolve(null),
    [
      'report-summary-previous',
      reportAccountId,
      compare,
      previousRange.from,
      previousRange.to,
      summaryFilters.categoryIds?.join(',') ?? '',
    ],
  )
  const breakdown = useAsync(
    () =>
      getBreakdown(
        accountId,
        by,
        flowType,
        range.from,
        range.to,
        by === 'category' ? categoryIds : [],
        undefined,
        compare,
      ),
    [
      'report-breakdown',
      accountId,
      by,
      flowType,
      range.from,
      range.to,
      by === 'category' ? categoryIds.join(',') : '',
      compare,
    ],
  )

  const totals = summary.data
  const returns = totals?.returnsMinor ?? 0
  const netExpenses = totals ? Math.abs(totals.expensesMinor) - returns : 0
  const netIncome = totals ? totals.incomeMinor - returns : 0
  const total =
    flowType === 'expense' ? netExpenses : flowType === 'income' ? netIncome : netIncome - netExpenses
  const previousNetIncome = previous.data
    ? previous.data.incomeMinor - previous.data.returnsMinor
    : null
  const previousNetExpenses = previous.data
    ? Math.abs(previous.data.expensesMinor) - previous.data.returnsMinor
    : null
  const previousTotal = previous.data
    ? flowType === 'expense'
      ? previousNetExpenses
      : flowType === 'income'
        ? previousNetIncome
        : previousNetIncome !== null && previousNetExpenses !== null
          ? previousNetIncome - previousNetExpenses
          : null
    : null
  const days = Math.max(1, daysBetween(range.from, range.to) || 0)
  const average = total / days
  const useMonthlyAverage = days > 31
  const monthly = total / (days / 30.44)
  const currency = totals?.currency ?? homeCurrency
  const fractionDigits = totals?.fractionDigits ?? 2
  const error = summary.error ?? breakdown.error

  const sideLabel =
    flowType === 'expense' ? t`Spent` : flowType === 'income' ? t`Income` : t`Period balance`
  const byLabel =
    by === 'category'
      ? t`category`
      : by === 'payee'
        ? t`payee`
        : by === 'method'
          ? t`method`
          : t`tag`
  const title =
    flowType === 'expense'
      ? t`Spending by ${byLabel}`
      : flowType === 'income'
        ? t`Income by ${byLabel}`
        : t`Flows by ${byLabel}`
  const categoryOptions =
    categories.data?.map((category) => ({
      value: String(category.id),
      label: category.label,
    })) ?? []
  const childrenOf = (id: number) =>
    (categories.data ?? []).some((category) => category.parentId === id)
  const canDrill = (item: BreakdownItem) =>
    by === 'category' &&
    childrenOf(item.id) &&
    !(categoryIds.length === 1 && categoryIds[0] === item.id)
  const noGroupLabel =
    by === 'category'
      ? t`No category`
      : by === 'payee'
        ? t`No payee`
        : by === 'method'
          ? t`No method`
          : t`No tag`
  const breakdownItems = (breakdown.data?.items ?? []).map((item) =>
    item.id === 0 ? { ...item, label: noGroupLabel } : item,
  )
  const previousComparable =
    compare && previous.data != null && previous.data.count > 0
  const movers = previousComparable
    ? breakdownItems
        .filter((item) => item.previousAmountMinor !== undefined)
        .map((item) => ({
          item,
          delta: item.amountMinor - (item.previousAmountMinor ?? 0),
        }))
        .filter((entry) => entry.delta !== 0)
        .sort((a, b) =>
          flowType === 'both' ? Math.abs(b.delta) - Math.abs(a.delta) : b.delta - a.delta,
        )
        .slice(0, 3)
    : []
  const operationCount =
    flowType === 'expense'
      ? (totals?.expenseCount ?? totals?.count ?? 0)
      : flowType === 'income'
        ? (totals?.incomeCount ?? totals?.count ?? 0)
        : (totals?.count ?? 0)

  return (
    <>
      {error ? (
        <div className="banner" role="alert">
          {describeError(error, t`Could not load this report.`)}
        </div>
      ) : null}

      <div className="segmented flow-side-toggle" role="group" aria-label={t`Flow side`}>
        {(
          [
            ['expense', t`Spending`],
            ['income', t`Income`],
            ['both', t`Both`],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={flowType === value ? 'active' : ''}
            aria-pressed={flowType === value}
            onClick={() => onFlowTypeChange(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="kpis">
        <Kpi
          label={sideLabel}
          tone={flowType === 'expense' ? 'rose' : 'mint'}
          value={
            <Money
              scope="totals"
              amountMinor={total}
              currency={currency}
              fractionDigits={fractionDigits}
              showSign={flowType === 'both'}
            />
          }
          foot={
            <Delta
              current={total}
              previous={previousTotal}
              compare={compare}
              lowerIsBetter={flowType === 'expense'}
            />
          }
        />
        {flowType === 'both' ? (
          <Kpi
            label={t`Income`}
            tone="mint"
            value={
              <Money
                scope="totals"
                amountMinor={netIncome}
                currency={currency}
                fractionDigits={fractionDigits}
              />
            }
            foot={<Delta current={netIncome} previous={previousNetIncome} compare={compare} />}
          />
        ) : (
          <Kpi
            label={useMonthlyAverage ? t`Monthly average` : t`Daily average`}
            tone="sky"
            value={
              <Money
                scope="totals"
                amountMinor={useMonthlyAverage ? monthly : average}
                currency={currency}
                fractionDigits={fractionDigits}
              />
            }
            foot={t`${plural(days, {
              one: '# day in the period',
              other: '# days in the period',
            })}`}
          />
        )}
        <Kpi
          label={t`Operations`}
          tone="lav"
          value={operationCount}
          foot={t`${range.from} – ${range.to}`}
        />
        {flowType === 'expense' ? (
          <Kpi
            label={t`Refunds`}
            tone="lav"
            value={
              <Money
                scope="totals"
                amountMinor={returns}
                currency={currency}
                fractionDigits={fractionDigits}
              />
            }
            foot={t`Already subtracted from what you spent`}
          />
        ) : flowType === 'income' ? (
          <Kpi
            label={t`Share of total`}
            tone="lav"
            value={
              breakdown.data && totals && totals.incomeMinor + totals.expensesMinor !== 0
                ? formatPercent(
                    (netIncome / Math.max(netIncome + Math.abs(netExpenses), 1)) * 100,
                  )
                : '—'
            }
            foot={t`Income compared with spending`}
          />
        ) : (
          <Kpi
            label={t`Spent`}
            tone="rose"
            value={
              <Money
                scope="totals"
                amountMinor={netExpenses}
                currency={currency}
                fractionDigits={fractionDigits}
              />
            }
            foot={
              <Delta
                current={netExpenses}
                previous={previousNetExpenses}
                compare={compare}
                lowerIsBetter
              />
            }
          />
        )}
      </div>

      <EvolutionCard
        type={flowType}
        range={range}
        previousRange={previousRange}
        compare={compare}
        grouping={grouping}
        homeCurrency={accountId === 'all' ? homeCurrency : currency}
        accountId={accountId}
      />

      <Card title={t`Filters`}>
        <div className="report-filters flows-filters">
          <label className="field compact-field">
            <span>{t`Group by`}</span>
            <select value={by} onChange={(event) => setBy(event.target.value as BreakdownBy)}>
              <option value="category">{t`Category`}</option>
              <option value="payee">{t`Payee`}</option>
              <option value="method">{t`Method`}</option>
              <option value="tag">{t`Tag`}</option>
            </select>
          </label>
          {by === 'category' ? (
            <MultiPicker
              ariaLabel={t`Filter by category`}
              options={categoryOptions}
              values={categoryIds.map(String)}
              onChange={(values) => onCategoryIds([...new Set(values.map(Number))])}
            />
          ) : null}
          {by === 'category' && categoryIds.length > 0 ? (
            <button type="button" className="btn ghost" onClick={() => onCategoryIds([])}>
              {t`Reset filters`}
            </button>
          ) : null}
        </div>
      </Card>

      <BreakdownCard
        title={title}
        description={
          breakdown.data
            ? t`${plural(breakdown.data.items.length, {
                one: '# group',
                other: '# groups',
              })} · ${range.from} – ${range.to} · percentages on the filtered total`
            : by === 'category'
              ? t`Grouped by category, including split parts`
              : t`Grouped for the selected period`
        }
        items={breakdownItems}
        currency={breakdown.data?.currency ?? currency}
        fractionDigits={breakdown.data?.fractionDigits ?? fractionDigits}
        type={flowType}
        canDrill={canDrill}
        onOpen={setSelected}
        onDrill={by === 'category' ? (item) => onCategoryIds([item.id]) : undefined}
        action={
          <ExportCsvButton
            filename={`informes-flows-${flowType}-${by}-${range.from}-${range.to}.csv`}
            rows={[
              [
                t`Label`,
                t`Amount (minor units)`,
                t`Currency`,
                t`Share (%)`,
                t`Transactions`,
                ...(compare ? [t`Previous amount (minor units)`] : []),
              ],
              ...breakdownItems.map((item) => [
                item.label,
                item.amountMinor,
                breakdown.data?.currency ?? currency,
                item.share,
                item.count,
                ...(compare ? [item.previousAmountMinor ?? 0] : []),
              ]),
            ]}
          />
        }
      />

      {compare && breakdown.data && !previous.loading ? (
        <Card
          title={t`Biggest changes`}
          description={t`The groups that moved most against the previous period.`}
        >
          {movers.length > 0 ? (
            <div className="summary-rows">
              {movers.map(({ item, delta }) => (
                <div className="summary-row" key={`${item.id}-${item.label}`}>
                  <span>{item.label}</span>
                  <strong>
                    <Money
                      scope="totals"
                      amountMinor={delta}
                      currency={breakdown.data?.currency ?? currency}
                      fractionDigits={breakdown.data?.fractionDigits ?? fractionDigits}
                      showSign
                    />
                  </strong>
                  <button type="button" className="link" onClick={() => setSelected(item)}>
                    {t`View operations`}
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="card-note report-note">
              {previousComparable
                ? t`No change vs the previous period`
                : t`No previous period to compare`}
            </p>
          )}
        </Card>
      ) : null}

      {selected ? (
        <ReportPanel
          accountId={reportAccountId}
          by={by}
          type={flowType}
          from={range.from}
          to={range.to}
          item={selected}
          onClose={closeSelected}
        />
      ) : null}
    </>
  )
}
