import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '../i18n'
import type { Account, Transaction } from '../types'
import { TransactionPanel } from './TransactionPanel'

const getTransaction = vi.fn()
const deleteTransaction = vi.fn()

vi.mock('../api', () => ({
  getTransaction: (...args: unknown[]) => getTransaction(...args),
  deleteTransaction: (...args: unknown[]) => deleteTransaction(...args),
  describeError: () => 'error',
}))

i18n.activate('en')

const account: Account = {
  id: 1,
  label: 'Everyday',
  type: '2',
  typeName: 'BANK',
  currency: 'EUR',
  fractionDigits: 2,
  openingBalanceMinor: 0,
  currentBalanceMinor: 0,
  totalMinor: 0,
  incomeMinor: 0,
  expensesMinor: 0,
  excludeFromTotals: false,
  sealed: false,
  color: 0,
  parentId: null,
  portfolioRole: 'NONE',
  dynamicExchangeRates: false,
  valuationMinor: null,
}

const transaction: Transaction = {
  id: 10,
  kind: 'SIMPLE',
  accountId: 1,
  amountMinor: -1234,
  currency: 'EUR',
  fractionDigits: 2,
  date: '2026-12-10',
  time: null,
  valueDate: '2026-12-10',
  payee: { id: 5, label: 'Mercadona' },
  category: { id: 12, label: 'Groceries', path: 'Food > Groceries' },
  tags: [],
  comment: '',
  method: null,
  referenceNumber: null,
  crStatus: 'UNRECONCILED',
  transferPeerId: null,
  transferAccountId: null,
  splitParts: null,
}

function renderPanel() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onClose = vi.fn()
  const onEdit = vi.fn()
  const onCopy = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <TransactionPanel
        id={10}
        account={account}
        onClose={onClose}
        onEdit={onEdit}
        onCopy={onCopy}
        onDeleted={() => {}}
      />
    </QueryClientProvider>,
  )
  return { onClose, onEdit, onCopy }
}

beforeEach(() => {
  vi.clearAllMocks()
  getTransaction.mockResolvedValue(transaction)
})

describe('transaction detail actions', () => {
  it('offers Copy between Edit and Delete and reports the id', async () => {
    const { onCopy } = renderPanel()

    const copy = await screen.findByRole('button', { name: 'Copy' })
    const labels = Array.from(document.querySelectorAll('.panel-actions button')).map((button) =>
      button.textContent?.trim(),
    )
    expect(labels).toEqual(['Edit', 'Copy', 'Delete'])

    fireEvent.click(copy)
    expect(onCopy).toHaveBeenCalledWith(10)
  })

  it('ignores Escape while another panel is stacked on top', async () => {
    const { onClose } = renderPanel()
    await screen.findByRole('button', { name: 'Copy' })

    const above = document.createElement('aside')
    above.className = 'panel'
    above.setAttribute('role', 'dialog')
    document.body.appendChild(above)

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()

    above.remove()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})
