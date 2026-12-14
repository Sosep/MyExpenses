import { useState } from 'react'
import { plural, t } from '@lingui/core/macro'
import type { Account } from '../../types'
import { getBalanceSeries, getInvestments } from '../../api'
import { useAsync } from '../../hooks'
import { useHistoryPanel } from '../../navigation'
import { Money } from '../../privacy'
import type { ReportBalanceRange } from '../../preferences'
import { ReportPanel } from '../ReportPanel'
import { BalanceCard } from './BalanceCard'
import type { BalanceMode } from './BalanceCard'
import { Card, ExportCsvButton } from './shared'

interface AccountsTabProps {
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
  onOpenInvestments?: () => void
}

export function AccountsTab({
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
  onOpenInvestments,
}: AccountsTabProps) {
  const [panelAccount, setPanelAccount] = useState<{ id: number; label: string } | null>(null)
  const closePanel = useHistoryPanel(panelAccount !== null, () => setPanelAccount(null))
  const reportAccounts = accounts.filter(
    (account) =>
      account.portfolioRole === 'NONE' && !account.excludeFromTotals && !account.sealed,
  )
  const balances = useAsync(
    () =>
      selectedIds.length === 0
        ? Promise.resolve(null)
        : getBalanceSeries(selectedIds, range.from, range.to, 'auto'),
    ['balance-series', selectedIds.join(','), range.from, range.to, 'auto'],
  )
  const byCurrency = new Map<string, number>()
  reportAccounts.forEach((account) => {
    byCurrency.set(
      account.currency,
      (byCurrency.get(account.currency) ?? 0) + account.currentBalanceMinor,
    )
  })
  const rows = (balances.data?.accounts ?? []).map((entry) => {
    const start = entry.startBalanceMinor
    const end = entry.series[entry.series.length - 1]?.balanceMinor ?? start
    const current =
      reportAccounts.find((account) => account.id === entry.id)?.currentBalanceMinor ?? end
    return { ...entry, start, end, current, change: end - start }
  })
  const investments = useAsync(() => getInvestments(), ['report-investments'])
  // Assets/debts KPIs come from the totals series when the server splits
  // them; before that (or on an older server) only the net is shown.
  const totalsWithSplit = (balances.data?.totals ?? []).filter((entry) =>
    entry.series.some((point) => point.assetsMinor != null),
  )

  return (
    <>
      <div className="kpis">
        {totalsWithSplit.length > 0
          ? totalsWithSplit.flatMap((entry) => {
              const last = entry.series.at(-1)
              const cards = [
                {
                  key: 'assets',
                  label: t`Assets (${entry.currency})`,
                  tone: 'mint',
                  value: last?.assetsMinor ?? 0,
                },
                {
                  key: 'debts',
                  label: t`Debts (${entry.currency})`,
                  tone: 'rose',
                  value: last?.debtsMinor ?? 0,
                },
                {
                  key: 'net',
                  label: t`Net (${entry.currency})`,
                  tone: 'lav',
                  value: last?.balanceMinor ?? entry.startBalanceMinor,
                },
              ]
              return cards.map((card) => (
                <div className={`kpi ${card.tone}`} key={`${entry.currency}-${card.key}`}>
                  <div className="kpi-label">{card.label}</div>
                  <div className="kpi-value">
                    <Money
                      scope="totals"
                      amountMinor={card.value}
                      currency={entry.currency}
                      fractionDigits={entry.fractionDigits}
                      showSign={card.key === 'net'}
                    />
                  </div>
                  <div className="kpi-foot">
                    {t`${plural(
                      reportAccounts.filter((account) => account.currency === entry.currency)
                        .length,
                      { one: '# account', other: '# accounts' },
                    )}`}
                  </div>
                </div>
              ))
            })
          : [...byCurrency.entries()].map(([currency, value], index) => (
          <div className={`kpi ${index === 0 ? 'mint' : index === 1 ? 'sky' : 'lav'}`} key={currency}>
            <div className="kpi-label">{t`Money available (${currency})`}</div>
            <div className="kpi-value">
              <Money
                scope="totals"
                amountMinor={value}
                currency={currency}
                fractionDigits={
                  reportAccounts.find((account) => account.currency === currency)
                    ?.fractionDigits ?? 2
                }
              />
            </div>
            <div className="kpi-foot">
              {t`${plural(
                reportAccounts.filter((account) => account.currency === currency).length,
                { one: '# account', other: '# accounts' },
              )}`}
            </div>
          </div>
        ))}
      </div>

      <BalanceCard
        accounts={reportAccounts}
        selectedIds={selectedIds}
        onSelectedIds={onSelectedIds}
        rangeKey={rangeKey}
        onRangeKey={onRangeKey}
        custom={custom}
        onCustom={onCustom}
        range={range}
        mode={mode}
        onMode={onMode}
      />

      <Card
        title={t`Accounts`}
        description={t`The current balance and the movement of the selected period. Accounts only, without portfolios.`}
        action={
          <ExportCsvButton
            filename={`informes-patrimonio-accounts-${range.from}-${range.to}.csv`}
            rows={[
              [
                t`Account`,
                t`Currency`,
                t`Current balance (minor units)`,
                t`Money in (minor units)`,
                t`Money out (minor units)`,
                t`Balance change (minor units)`,
              ],
              ...rows.map((entry) => [
                entry.label,
                entry.currency,
                entry.current,
                entry.periodIncomeMinor,
                entry.periodExpensesMinor,
                entry.change,
              ]),
            ]}
          />
        }
      >
        <div className="table-scroll">
          <table className="table report-table">
            <thead>
              <tr>
                <th>{t`Account`}</th>
                <th className="num">{t`Current balance`}</th>
                <th className="num">{t`Money in`}</th>
                <th className="num">{t`Money out`}</th>
                <th className="num">{t`Balance change`}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id}>
                  <td>
                    <strong>{entry.label}</strong>
                    <div className="card-note">{entry.currency}</div>
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={entry.current}
                      currency={entry.currency}
                      fractionDigits={entry.fractionDigits}
                    />
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={entry.periodIncomeMinor}
                      currency={entry.currency}
                      fractionDigits={entry.fractionDigits}
                    />
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={entry.periodExpensesMinor}
                      currency={entry.currency}
                      fractionDigits={entry.fractionDigits}
                    />
                  </td>
                  <td className="num">
                    <Money
                      scope="totals"
                      amountMinor={entry.change}
                      currency={entry.currency}
                      fractionDigits={entry.fractionDigits}
                      showSign
                    />
                  </td>
                  <td className="num">
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        onSelectedIds([entry.id])
                        onMode('perAccount')
                      }}
                    >
                      {t`Show in chart`}
                    </button>{' '}
                    <button
                      type="button"
                      className="link"
                      onClick={() => setPanelAccount({ id: entry.id, label: entry.label })}
                    >
                      {t`View movements`}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 ? (
          <p className="card-note report-note">{t`Choose one or more accounts to compare them.`}</p>
        ) : null}
      </Card>

      {investments.data && investments.data.totals.length > 0 ? (
        <Card
          title={t`Portfolios`}
          description={t`Valued with the last price you entered. Kept apart from the accounts above.`}
          action={
            onOpenInvestments ? (
              <button type="button" className="link" onClick={onOpenInvestments}>
                {t`See investments`}
              </button>
            ) : null
          }
        >
          <div className="summary-rows">
            {investments.data.totals.map((entry) => (
              <div className="summary-row" key={entry.currency}>
                <span>{entry.currency}</span>
                <strong>
                  <Money
                    scope="totals"
                    amountMinor={entry.valuationMinor}
                    currency={entry.currency}
                    fractionDigits={entry.fractionDigits}
                  />
                </strong>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {panelAccount ? (
        <ReportPanel
          accountId={panelAccount.id}
          type="both"
          from={range.from}
          to={range.to}
          accountRangeLabel={panelAccount.label}
          onClose={closePanel}
        />
      ) : null}
    </>
  )
}
