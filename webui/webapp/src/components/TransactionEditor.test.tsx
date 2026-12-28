import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { formatDateInput } from '../dateInput'
import { todayIso } from '../format'
import { i18n } from '../i18n'
import type { Account, Meta, Transaction } from '../types'
import { TransactionEditor } from './TransactionEditor'

const getTransaction = vi.fn()
const getCategories = vi.fn()
const getPayees = vi.fn()
const getTags = vi.fn()
const getMethods = vi.fn()
const createTransaction = vi.fn()
const createTransfer = vi.fn()
const createSplit = vi.fn()
const updateTransaction = vi.fn()
const updateTransfer = vi.fn()
const updateSplit = vi.fn()

vi.mock('../api', () => {
  class ApiError extends Error {
    status = 500
    fields?: Record<string, string>
  }
  return {
    ApiError,
    getTransaction: (...args: unknown[]) => getTransaction(...args),
    getCategories: (...args: unknown[]) => getCategories(...args),
    getPayees: (...args: unknown[]) => getPayees(...args),
    getTags: (...args: unknown[]) => getTags(...args),
    getMethods: (...args: unknown[]) => getMethods(...args),
    createTransaction: (...args: unknown[]) => createTransaction(...args),
    createTransfer: (...args: unknown[]) => createTransfer(...args),
    createSplit: (...args: unknown[]) => createSplit(...args),
    updateTransaction: (...args: unknown[]) => updateTransaction(...args),
    updateTransfer: (...args: unknown[]) => updateTransfer(...args),
    updateSplit: (...args: unknown[]) => updateSplit(...args),
    describeError: () => 'error',
  }
})

i18n.activate('en')

const account = (id: number, label: string): Account => ({
  id,
  label,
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
})

const accounts = [account(1, 'Everyday'), account(2, 'Savings')]

const meta: Meta = {
  appVersion: 'test',
  serverTime: '2026-11-21T10:00:00',
  timeZone: 'Europe/Madrid',
  locale: 'en',
  homeCurrency: 'EUR',
  preferences: { timeEnabled: false, valueDateEnabled: false },
}

const base = (over: Partial<Transaction>): Transaction => ({
  id: 10,
  kind: 'SIMPLE',
  accountId: 1,
  amountMinor: -1234,
  currency: 'EUR',
  fractionDigits: 2,
  date: '2020-01-02',
  time: null,
  valueDate: '2020-01-02',
  payee: { id: 5, label: 'Mercadona' },
  category: { id: 12, label: 'Groceries', path: 'Food > Groceries' },
  tags: [{ id: 3, label: 'weekly' }],
  comment: 'shopping',
  method: null,
  referenceNumber: 'REF-1',
  crStatus: 'RECONCILED',
  transferPeerId: null,
  transferAccountId: null,
  splitParts: null,
  ...over,
})

const simple = base({})
const transfer = base({
  id: 20,
  kind: 'TRANSFER',
  amountMinor: -5000,
  category: null,
  payee: null,
  tags: [],
  transferPeerId: 21,
  transferAccountId: 2,
})
const split = base({
  id: 30,
  kind: 'SPLIT',
  amountMinor: -10000,
  category: null,
  splitParts: [
    {
      id: 301,
      amountMinor: -6000,
      payee: null,
      category: { id: 3, label: 'Food', path: 'Food' },
      tags: [],
      comment: 'food part',
      method: null,
      referenceNumber: null,
      transferPeerId: null,
    },
    {
      id: 302,
      amountMinor: -4000,
      payee: { id: 7, label: 'Pharmacy' },
      category: { id: 4, label: 'Health', path: 'Health' },
      tags: [],
      comment: '',
      method: null,
      referenceNumber: null,
      transferPeerId: null,
    },
  ],
})

function renderEditor(mode: 'edit' | 'copy', tx: Transaction) {
  getTransaction.mockResolvedValue(tx)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const onClose = vi.fn()
  const onSaved = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <TransactionEditor
        mode={mode}
        id={tx.id}
        accounts={accounts}
        defaultAccountId={1}
        meta={meta}
        onClose={onClose}
        onSaved={onSaved}
      />
    </QueryClientProvider>,
  )
  return { onClose, onSaved }
}

beforeEach(() => {
  vi.clearAllMocks()
  getCategories.mockResolvedValue([])
  getPayees.mockResolvedValue([])
  getTags.mockResolvedValue([])
  getMethods.mockResolvedValue([])
  createTransaction.mockResolvedValue({})
  createTransfer.mockResolvedValue({})
  createSplit.mockResolvedValue({})
  updateTransaction.mockResolvedValue({})
  updateTransfer.mockResolvedValue({})
  updateSplit.mockResolvedValue({})
})

describe('copying a simple transaction', () => {
  it('opens dated today with the original data and creates instead of updating', async () => {
    renderEditor('copy', simple)

    const date = await screen.findByLabelText('Date')
    expect(date).toHaveValue(formatDateInput(todayIso()))
    expect(screen.getByLabelText('Amount')).toHaveValue('12.34')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(createTransaction).toHaveBeenCalledTimes(1))
    const payload = createTransaction.mock.calls[0][0]
    expect(payload).toMatchObject({
      accountId: 1,
      amountMinor: -1234,
      date: todayIso(),
      payeeId: 5,
      categoryId: 12,
      tagIds: [3],
      comment: 'shopping',
      referenceNumber: 'REF-1',
    })
    expect(payload).not.toHaveProperty('id')
    expect(updateTransaction).not.toHaveBeenCalled()
  })

  it('keeps the original date when editing', async () => {
    renderEditor('edit', simple)

    expect(await screen.findByLabelText('Date')).toHaveValue('02/01/2020')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(updateTransaction).toHaveBeenCalledTimes(1))
    expect(updateTransaction.mock.calls[0][0]).toBe(simple.id)
    expect(createTransaction).not.toHaveBeenCalled()
  })

  it('closes without asking when untouched and asks after a change', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { onClose } = renderEditor('copy', simple)

    await screen.findByLabelText('Date')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(confirm).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.change(screen.getByLabelText('Amount'), { target: { value: '13.00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(confirm).toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('copying a transfer', () => {
  it('opens the transfer form dated today and creates both sides via POST', async () => {
    renderEditor('copy', transfer)

    expect(await screen.findByLabelText('Date')).toHaveValue(formatDateInput(todayIso()))
    expect(screen.getByLabelText('Amount')).toHaveValue('50.00')

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(createTransfer).toHaveBeenCalledTimes(1))
    expect(createTransfer.mock.calls[0][0]).toMatchObject({
      fromAccountId: 1,
      toAccountId: 2,
      amountMinor: 5000,
      date: todayIso(),
    })
    expect(updateTransfer).not.toHaveBeenCalled()
  })
})

describe('copying a split transaction', () => {
  it('creates new parts without the original ids and leaves the account editable', async () => {
    renderEditor('copy', split)

    expect(await screen.findByLabelText('Date')).toHaveValue(formatDateInput(todayIso()))
    expect(screen.getByLabelText('Account')).toBeEnabled()
    expect(screen.getByText('Balanced')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(createSplit).toHaveBeenCalledTimes(1))
    const payload = createSplit.mock.calls[0][0]
    expect(payload).toMatchObject({ accountId: 1, amountMinor: -10000, date: todayIso() })
    expect(payload.parts.map((part: { id?: number }) => part.id)).toEqual([undefined, undefined])
    expect(payload.parts.map((part: { amountMinor: number }) => part.amountMinor)).toEqual([
      -6000, -4000,
    ])
    expect(updateSplit).not.toHaveBeenCalled()
  })

  it('keeps the account fixed when editing a split', async () => {
    renderEditor('edit', split)

    await screen.findByLabelText('Date')
    expect(screen.getByLabelText('Account')).toBeDisabled()
  })
})
