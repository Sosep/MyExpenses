import { useEffect, useRef } from 'react'
import { plural, t } from '@lingui/core/macro'
import type { BreakdownItem, Transaction } from '../types'
import { describeError, getAccountTransactions, getReportTransactions } from '../api'
import { isTopPanel, useFocusTrap } from '../useFocusTrap'
import { formatDate } from '../format'
import { Money } from '../privacy'
import { useAsync } from '../hooks'
import { breakdownLabel } from './reports/shared'
import { IconX } from './Icons'

interface ReportPanelProps {
  accountId: number
  by?: 'category' | 'payee' | 'tag' | 'method'
  type: 'expense' | 'income' | 'both'
  from: string
  to: string
  item?: BreakdownItem
  /** Lists every movement of the account in the range instead of one group. */
  accountRangeLabel?: string
  onClose: () => void
}

function description(transaction: Transaction): string {
  return (
    transaction.payee?.label ||
    transaction.comment ||
    transaction.category?.path ||
    t`Transaction`
  )
}

export function ReportPanel({
  accountId,
  by,
  type,
  from,
  to,
  item,
  accountRangeLabel,
  onClose,
}: ReportPanelProps) {
  const panelRef = useRef<HTMLElement>(null)
  useFocusTrap(panelRef)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !isTopPanel(panelRef.current)) return
      onClose()
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])
  const page = useAsync(
    () =>
      accountRangeLabel !== undefined || by === undefined || item === undefined
        ? getAccountTransactions(accountId, type, from, to)
        : getReportTransactions(accountId, by, item.id, type, from, to),
    [
      'report-transactions',
      accountId,
      by,
      item?.id,
      accountRangeLabel,
      type,
      from,
      to,
    ],
  )
  const items = page.data?.items ?? []
  const title = item ? breakdownLabel(item.label) : (accountRangeLabel ?? '')

  return (
    <>
      <div className="overlay" onClick={onClose} />
      <aside
        ref={panelRef}
        className="panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="panel-head">
          <div>
            <div className="panel-kicker">{t`Drill-down`}</div>
            <h2>{title}</h2>
            <p className="card-note">
              {t`${plural(page.data?.total ?? item?.count ?? 0, {
                one: '# transaction',
                other: '# transactions',
              })}`}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t`Close details`}>
            <IconX />
          </button>
        </div>
        <div className="panel-body">
          {page.loading ? <p className="card-note">{t`Loading…`}</p> : null}
          {page.error ? (
            <div className="banner">{describeError(page.error, t`Could not load the detail.`)}</div>
          ) : null}
          {items.length > 0 ? (
            <table className="table">
              <thead>
                <tr>
                  <th>{t`Date`}</th>
                  <th>{t`Description`}</th>
                  <th className="num">{t`Amount`}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((transaction) => (
                  <tr key={transaction.id}>
                    <td className="date">{formatDate(transaction.date)}</td>
                    <td className="desc">{description(transaction)}</td>
                    <td className="num">
                      <Money
                        amountMinor={transaction.amountMinor}
                        currency={transaction.currency}
                        fractionDigits={transaction.fractionDigits}
                        showSign
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </div>
      </aside>
    </>
  )
}
