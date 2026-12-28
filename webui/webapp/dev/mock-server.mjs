/*
 * Dev-only server for the web app.
 *
 * Serves the built SPA from ../src/main/assets/webapp and an in-memory API
 * that follows the v1 contract. It is not part of the APK and it is not a
 * replacement for testing against the phone; it exists so UI work can be
 * checked without a device.
 *
 *   npm run build && npm run mock
 *   open http://localhost:4173/app/
 *
 * QA switches (query string):
 *   ?login=1            show the login screen instead of bypassing auth
 *   ?view=transactions  open the transactions screen
 *   ?view=budgets       open the budgets screen
 *   ?view=budgets&detail=3  open that budget's detail (1 is the first one)
 *   ?view=reports       open the reports screen
 *   ?view=reports&tab=expenses&period=quarter  reports QA state
 *   ?view=reports&mixedCurrency=1              two balance currencies
 *   ?view=reports&noHistory=1                  almost no balance history
 *   ?view=reports&costUnknown=1                investments without cost
 *   ?view=reports&emptyInvestments=1           no portfolios
 *   ?view=reports&overBudget=1                 a budget over its limit
 *   ?panel=split        open the split transaction detail panel
 *   ?copy=simple|transfer|split  open the copy editor for that kind
 *   ?theme=dark         toggle dark mode
 *   ?hidden=1           hide totals and transaction amounts (`totals`, `transactions`)
 *   ?hidden=totals      hide only the headline figures
 *   ?hidden=transactions hide only the amounts of the rows
 *   ?prefs=seed         serve fixed UI preferences from the API (server wins)
 *   ?metrics=1          show scroll/row metrics in a corner badge
 */

import { createServer } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const webapp = join(root, 'src/main/assets/webapp')
const favicon = join(root, 'src/main/assets/favicon.ico')
const port = Number(process.env.MOCK_PORT || 4173)

// Page QA switches that change the fixture served by the API. The SPA does not
// forward the page query to every request, so the mock remembers the ones it
// was opened with. A switch only ever turns a flag on.
const qaFlags = {
  mixedCurrency: false,
  noHistory: false,
  costUnknown: false,
  emptyInvestments: false,
  overBudget: false,
}

const now = new Date()
const year = now.getFullYear()
const month = now.getMonth() + 1
const pad = (value) => String(value).padStart(2, '0')
const iso = (day) => `${year}-${pad(month)}-${pad(day)}`

/** ISO date `monthsAgo` months back, so grouping by month has history to show. */
const isoMonthsAgo = (monthsAgo, day) => {
  const date = new Date(year, month - 1 - monthsAgo, day)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

const accounts = [
  {
    id: 1,
    label: 'Everyday',
    type: '2',
    typeName: 'BANK',
    currency: 'EUR',
    fractionDigits: 2,
    openingBalanceMinor: 0,
    currentBalanceMinor: 421080,
    totalMinor: 421080,
    incomeMinor: 312000,
    expensesMinor: -277790,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: null,
    portfolioRole: 'NONE',
    dynamicExchangeRates: false,
    valuationMinor: null,
  },
  {
    id: 2,
    label: 'Joint',
    type: '2',
    typeName: 'BANK',
    currency: 'EUR',
    fractionDigits: 2,
    openingBalanceMinor: 0,
    currentBalanceMinor: 712055,
    totalMinor: 712055,
    incomeMinor: 180000,
    expensesMinor: -120000,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: null,
    portfolioRole: 'NONE',
    dynamicExchangeRates: false,
    valuationMinor: null,
  },
  {
    id: 3,
    label: 'Savings',
    type: '4',
    typeName: 'ASSET',
    currency: 'EUR',
    fractionDigits: 2,
    openingBalanceMinor: 0,
    currentBalanceMinor: 114900,
    totalMinor: 114900,
    incomeMinor: 0,
    expensesMinor: 0,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: null,
    portfolioRole: 'NONE',
    dynamicExchangeRates: false,
    valuationMinor: null,
  },
  // A portfolio: the container holds the hub splits, the cash sub-account the
  // liquid money and each asset sub-account the quantity of one commodity.
  {
    id: 7,
    label: 'Investments',
    type: '6',
    typeName: 'INVESTMENT',
    currency: 'EUR',
    fractionDigits: 2,
    openingBalanceMinor: 0,
    currentBalanceMinor: -2500,
    totalMinor: -2500,
    incomeMinor: 0,
    expensesMinor: 0,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: null,
    portfolioRole: 'CONTAINER',
    dynamicExchangeRates: false,
    valuationMinor: 110000,
  },
  {
    id: 8,
    label: 'Trading',
    type: '6',
    typeName: 'INVESTMENT',
    currency: 'USD',
    fractionDigits: 2,
    openingBalanceMinor: 0,
    currentBalanceMinor: 0,
    totalMinor: 0,
    incomeMinor: 0,
    expensesMinor: 0,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: null,
    portfolioRole: 'CONTAINER',
    dynamicExchangeRates: true,
    valuationMinor: 0,
  },
  {
    id: 9,
    label: 'Cash',
    type: '1',
    typeName: 'CASH',
    currency: 'EUR',
    fractionDigits: 2,
    openingBalanceMinor: 0,
    currentBalanceMinor: 25000,
    totalMinor: 25000,
    incomeMinor: 0,
    expensesMinor: 0,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: 7,
    portfolioRole: 'CASH',
    dynamicExchangeRates: false,
    valuationMinor: null,
  },
  {
    id: 10,
    label: 'Apple Inc.',
    type: '6',
    typeName: 'INVESTMENT',
    currency: 'AAPL',
    fractionDigits: 4,
    openingBalanceMinor: 0,
    currentBalanceMinor: 30000,
    totalMinor: 30000,
    incomeMinor: 0,
    expensesMinor: 0,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: 7,
    portfolioRole: 'ASSET',
    dynamicExchangeRates: true,
    valuationMinor: null,
  },
  {
    id: 11,
    label: 'Bitcoin',
    type: '6',
    typeName: 'INVESTMENT',
    currency: 'BTC',
    fractionDigits: 8,
    openingBalanceMinor: 0,
    currentBalanceMinor: 20000000,
    totalMinor: 20000000,
    incomeMinor: 0,
    expensesMinor: 0,
    excludeFromTotals: false,
    sealed: false,
    color: -16776961,
    parentId: 7,
    portfolioRole: 'ASSET',
    dynamicExchangeRates: true,
    valuationMinor: null,
  },
]

// Valuation of each portfolio at the latest stored prices: cash plus every
// asset quantity converted, plus the container's own hub balance.
const portfolioAssets = {
  7: {
    portfolioId: 7,
    label: 'Investments',
    currency: 'EUR',
    fractionDigits: 2,
    cashAccountId: 9,
    cashMinor: 25000,
    valuationMinor: 110000,
    assets: [
      {
        id: 10,
        label: 'Apple Inc.',
        symbol: 'AAPL',
        fractionDigits: 4,
        quantityMinor: 30000,
        priceMinor: 0.05,
        valuationMinor: 1500,
      },
      {
        id: 11,
        label: 'Bitcoin',
        symbol: 'BTC',
        fractionDigits: 8,
        quantityMinor: 20000000,
        priceMinor: 0.0043,
        valuationMinor: 86000,
      },
    ],
  },
  8: {
    portfolioId: 8,
    label: 'Trading',
    currency: 'USD',
    fractionDigits: 2,
    cashAccountId: null,
    cashMinor: 0,
    valuationMinor: 0,
    assets: [],
  },
}

// Operations of the portfolio, the same five kinds the Android app offers.
// `price` is the real (major to major) rate as a string; deposits and
// withdrawals carry the portfolio currency as the asset symbol.
const portfolioTrades = [
  {
    id: 705,
    type: 'TRANSFER_OUT',
    accountId: 7,
    currency: 'EUR',
    date: iso(15),
    time: null,
    comment: 'Al fondo del otro bróker',
    assetSymbol: 'BTC',
    fractionDigits: 8,
    quantityMinor: 1000000,
    price: '4300.0',
    principalMinor: 4300,
    feeMinor: null,
    peerAccountId: 8,
    peerAccountLabel: 'Trading',
  },
  {
    id: 704,
    type: 'WITHDRAW',
    accountId: 7,
    currency: 'EUR',
    date: iso(20),
    time: null,
    comment: 'Vacaciones',
    assetSymbol: 'EUR',
    fractionDigits: 2,
    quantityMinor: 15000,
    price: '1',
    principalMinor: 15000,
    feeMinor: null,
    peerAccountId: null,
    peerAccountLabel: null,
  },
  {
    id: 703,
    type: 'DEPOSIT',
    accountId: 7,
    currency: 'EUR',
    date: iso(13),
    time: null,
    comment: 'Aportación mensual',
    assetSymbol: 'EUR',
    fractionDigits: 2,
    quantityMinor: 40000,
    price: '1',
    principalMinor: 40000,
    feeMinor: null,
    peerAccountId: 1,
    peerAccountLabel: 'Everyday',
  },
  {
    id: 701,
    type: 'BUY',
    accountId: 7,
    currency: 'EUR',
    date: iso(12),
    time: null,
    comment: '',
    assetSymbol: 'AAPL',
    fractionDigits: 4,
    quantityMinor: 30000,
    price: '5.0',
    principalMinor: 1500,
    feeMinor: 500,
    peerAccountId: 9,
    peerAccountLabel: 'Cash',
  },
  {
    id: 702,
    type: 'SELL',
    accountId: 7,
    currency: 'EUR',
    date: iso(9),
    time: null,
    comment: 'Tomar beneficios',
    assetSymbol: 'AAPL',
    fractionDigits: 4,
    quantityMinor: 10000,
    price: '5.2',
    principalMinor: 520,
    feeMinor: 300,
    peerAccountId: 1,
    peerAccountLabel: 'Everyday',
  },
].sort((left, right) => right.date.localeCompare(left.date))

const portfolioTradesByPortfolio = {
  7: portfolioTrades,
  8: [],
}

let nextAccountId = 20
let nextDataId = 500

const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(
  new Date(year, month - 1, 1),
)
const periodStart = `${year}-${pad(month)}-01`
const periodEnd = `${year}-${pad(month)}-${pad(new Date(year, month, 0).getDate())}`
const totalDays = new Date(year, month, 0).getDate()

const budgets = [
  {
    id: 1,
    accountId: 1,
    title: 'Groceries',
    description: null,
    currency: 'EUR',
    fractionDigits: 2,
    grouping: 'MONTH',
    color: 0,
    start: null,
    end: null,
    accountName: 'Everyday',
    isDefault: false,
    uuid: 'budget-groceries',
    allocationMinor: 40000,
    criteria: { categoryIds: [2, 5], payeeIds: [], methodIds: [], tagIds: [], statuses: [] },
    criteriaUnsupported: false,
  },
  {
    id: 2,
    accountId: 1,
    title: 'Restaurants',
    description: null,
    currency: 'EUR',
    fractionDigits: 2,
    grouping: 'MONTH',
    color: 0,
    start: null,
    end: null,
    accountName: 'Everyday',
    isDefault: false,
    uuid: 'budget-restaurants',
    allocationMinor: 12000,
    criteria: { categoryIds: [5], payeeIds: [], methodIds: [], tagIds: [], statuses: [] },
    criteriaUnsupported: false,
  },
  {
    id: 3,
    accountId: 2,
    title: 'Fuel',
    description: 'Both cars',
    currency: 'EUR',
    fractionDigits: 2,
    grouping: 'MONTH',
    color: 0,
    start: null,
    end: null,
    accountName: 'Joint',
    isDefault: false,
    uuid: 'budget-fuel',
    allocationMinor: 18000,
    criteria: null,
    criteriaUnsupported: false,
  },
  {
    id: 4,
    accountId: 1,
    title: 'Household',
    description: null,
    currency: 'EUR',
    fractionDigits: 2,
    grouping: 'MONTH',
    color: 0,
    start: null,
    end: null,
    accountName: 'Everyday',
    isDefault: false,
    uuid: 'budget-household',
    allocationMinor: 25000,
    criteria: null,
    criteriaUnsupported: false,
  },
]

const budgetProgresses = {
  1: { allocated: 40000, spent: 31200 },
  2: { allocated: 12000, spent: 14600 },
  3: { allocated: 18000, spent: 9630 },
  4: { allocated: 25000, spent: 12400 },
}
let nextBudgetId = 5

// One row per category with spend. Budget 1 keeps a parent with its children so
// the detail panel can show the indentation and the rolled-up figure.
const budgetBreakdowns = {
  1: [
    { categoryId: 1, label: 'Food', level: 1, parentId: null, allocatedMinor: 0, spentMinor: 31200, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
    { categoryId: 2, label: 'Groceries', level: 2, parentId: 1, allocatedMinor: 30000, spentMinor: 24000, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
    { categoryId: 5, label: 'Restaurants', level: 2, parentId: 1, allocatedMinor: 10000, spentMinor: 7200, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
  2: [
    { categoryId: 5, label: 'Restaurants', level: 1, parentId: null, allocatedMinor: 12000, spentMinor: 14600, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
  3: [
    { categoryId: 4, label: 'Transport', level: 1, parentId: null, allocatedMinor: 18000, spentMinor: 9630, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
  4: [
    { categoryId: 8, label: 'Household', level: 1, parentId: null, allocatedMinor: 25000, spentMinor: 12400, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
}

const budgetAllocations = {
  1: [
    { categoryId: 2, label: 'Groceries', level: 1, parentId: 1, allocatedMinor: 30000, spentMinor: 24000, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
    { categoryId: 5, label: 'Restaurants', level: 1, parentId: 1, allocatedMinor: 10000, spentMinor: 7200, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
  2: [
    { categoryId: 5, label: 'Restaurants', level: 1, parentId: 1, allocatedMinor: 12000, spentMinor: 14600, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
  3: [
    { categoryId: 4, label: 'Transport', level: 0, parentId: null, allocatedMinor: 18000, spentMinor: 9630, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
  4: [
    { categoryId: 8, label: 'Household', level: 1, parentId: 6, allocatedMinor: 25000, spentMinor: 12400, rolloverPreviousMinor: 0, rolloverNextMinor: 0 },
  ],
}

const files = [
  {
    name: 'myexpenses-2026-11-17.backup',
    size: 482913,
    modified: Date.now() - 1000 * 60 * 60 * 3,
    link: '/api/v1/files/myexpenses-2026-11-17.backup',
  },
  {
    name: 'myexpenses-2026-11-10.backup',
    size: 471380,
    modified: Date.now() - 1000 * 60 * 60 * 24 * 7,
    link: '/api/v1/files/myexpenses-2026-11-10.backup',
  },
  {
    name: 'expenses-november-2026.csv',
    size: 18422,
    modified: Date.now() - 1000 * 60 * 60 * 26,
    link: '/api/v1/files/expenses-november-2026.csv',
  },
]

const meta = {
  appVersion: 'dev',
  serverTime: `${year}-${pad(month)}-17T10:00:00`,
  timeZone: 'Europe/Madrid',
  locale: 'en-GB',
  homeCurrency: 'EUR',
  preferences: { timeEnabled: false, valueDateEnabled: false },
}

/* ---- Web UI preferences (serialized on the phone, in-memory here) ------- */

const UI_PREFERENCE_FIELDS = [
  'theme',
  'locale',
  'accountId',
  'grouping',
  'hideTotals',
  'hideTransactions',
  'reportMonth',
  'reportRange',
  'reportBreakdown',
  'reportType',
  'reportAllAccounts',
  'reportTab',
  'reportFlowType',
  'reportPeriod',
  'reportCustomFrom',
  'reportCustomTo',
  'reportCompare',
  'reportBalanceRange',
  'reportBalanceFrom',
  'reportBalanceTo',
  'reportAccountIds',
  'budgetMonth',
  'transactionType',
]

const EMPTY_UI_PREFERENCES = Object.fromEntries(
  UI_PREFERENCE_FIELDS.map((field) => [field, null]),
)

let uiPreferences = { ...EMPTY_UI_PREFERENCES }

const UI_PREFERENCE_ENUMS = {
  theme: ['light', 'dark'],
  locale: ['en', 'es'],
  grouping: ['NONE', 'DAY', 'WEEK', 'MONTH', 'YEAR'],
  reportRange: ['month', 'last3', 'year'],
  reportBreakdown: ['category', 'payee', 'tag', 'method'],
  reportType: ['expense', 'income', 'both'],
  reportTab: ['summary', 'flows', 'expenses', 'income', 'accounts', 'investments', 'budgets'],
  reportFlowType: ['expense', 'income', 'both'],
  reportPeriod: ['week', 'month', 'quarter', 'year', 'lastYear', 'custom'],
  reportCompare: ['none', 'previous'],
  reportBalanceRange: ['m1', 'm3', 'm6', 'y1', 'y2', 'y5', 'all', 'custom'],
  transactionType: ['all', 'expense', 'income'],
}

const UI_MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/
const UI_DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

function validateUiPreferences(body) {
  const fields = {}
  for (const [name, allowed] of Object.entries(UI_PREFERENCE_ENUMS)) {
    const value = body[name]
    if (value !== undefined && value !== null && !allowed.includes(value)) {
      fields[name] = `Must be one of: ${allowed.join(', ')}`
    }
  }
  if (body.accountId !== undefined && body.accountId !== null) {
    if (!Number.isInteger(body.accountId) || body.accountId <= 0) {
      fields.accountId = 'Must be a positive number'
    }
  }
  for (const name of ['reportMonth', 'budgetMonth']) {
    const value = body[name]
    if (value !== undefined && value !== null && !UI_MONTH_PATTERN.test(value)) {
      fields[name] = 'Must be YYYY-MM'
    }
  }
  for (const name of [
    'reportCustomFrom',
    'reportCustomTo',
    'reportBalanceFrom',
    'reportBalanceTo',
  ]) {
    const value = body[name]
    if (value !== undefined && value !== null && !UI_DATE_PATTERN.test(value)) {
      fields[name] = 'Must be YYYY-MM-DD'
    }
  }
  if (body.reportAccountIds !== undefined && body.reportAccountIds !== null) {
    if (
      !Array.isArray(body.reportAccountIds) ||
      body.reportAccountIds.some((id) => !Number.isInteger(id) || id <= 0)
    ) {
      fields.reportAccountIds = 'Must be a list of positive numbers'
    }
  }
  return fields
}

/** `?prefs=seed`: fixed values that must override whatever localStorage has. */
function seedUiPreferencesFromQuery(url) {
  if (url.searchParams.get('prefs') !== 'seed') return
  uiPreferences = {
    ...uiPreferences,
    theme: 'dark',
    locale: 'es',
    grouping: 'YEAR',
    hideTotals: true,
    hideTransactions: false,
    reportRange: 'last3',
    reportBreakdown: 'payee',
    reportType: 'both',
    reportTab: 'expenses',
    reportPeriod: 'quarter',
    reportCompare: 'previous',
    reportBalanceRange: 'y1',
  }
}


const categories = [
  { id: 1, parentId: null, label: 'Food', level: 0, color: null, type: 1 },
  { id: 2, parentId: 1, label: 'Groceries', level: 1, color: null, type: 1 },
  { id: 3, parentId: null, label: 'Income', level: 0, color: null, type: 2 },
  { id: 4, parentId: null, label: 'Transport', level: 0, color: null, type: 1 },
  { id: 5, parentId: 1, label: 'Restaurants', level: 1, color: null, type: 1 },
  { id: 6, parentId: null, label: 'Home', level: 0, color: null, type: 1 },
  { id: 7, parentId: 6, label: 'Utilities', level: 1, color: null, type: 1 },
  { id: 8, parentId: 6, label: 'Household', level: 1, color: null, type: 1 },
  { id: 9, parentId: 1, label: 'Treats', level: 1, color: null, type: 1 },
  { id: 10, parentId: null, label: 'Leisure', level: 0, color: null, type: 1 },
]

/** The app's category mask: 1 expense, 2 income, 3 neutral; a child inherits. */
function isExpenseCategory(id) {
  let current = categories.find((entry) => entry.id === id)
  const seen = new Set()
  while (current && !seen.has(current.id)) {
    seen.add(current.id)
    if (current.type === 1) return true
    if (current.type !== null && current.type !== undefined) return false
    current = categories.find((entry) => entry.id === current.parentId)
  }
  return false
}

const currencies = [
  { code: 'EUR', label: 'Euro', symbol: '€', fractionDigits: 2, commodityType: 'FIAT' },
  { code: 'USD', label: 'US dollar', symbol: '$', fractionDigits: 2, commodityType: 'FIAT' },
  { code: 'AAPL', label: 'Apple Inc.', symbol: 'AAPL', fractionDigits: 4, commodityType: 'SECURITY' },
  { code: 'BTC', label: 'Bitcoin', symbol: 'BTC', fractionDigits: 8, commodityType: 'CRYPTO' },
]

/** Fraction digits as the app resolves them; an unknown code falls back to 2. */
function currencyFractionDigits(code) {
  return currencies.find((entry) => entry.code === code)?.fractionDigits ?? 2
}

let prices = [
  { commodity: 'AAPL', currency: 'EUR', date: iso(19), value: 5.0, source: 'USER' },
  { commodity: 'AAPL', currency: 'EUR', date: iso(12), value: 4.8, source: 'USER' },
  { commodity: 'BTC', currency: 'EUR', date: iso(18), value: 4300, source: 'USER' },
]

const payees = [
  { id: 1, name: 'Mercadona' },
  { id: 2, name: 'Employer' },
  { id: 3, name: 'Renfe' },
  { id: 4, name: 'Pizzeria Antonella' },
  { id: 5, name: 'Electricity' },
  { id: 6, name: 'Bookshop' },
  { id: 20, name: 'Cafe' },
  { id: 21, name: 'Supermarket' },
  { id: 22, name: 'Pharmacy' },
  { id: 23, name: 'Cinema' },
  { id: 24, name: 'Fuel' },
]

const tags = [
  { id: 1, label: 'weekly', color: null },
  { id: 2, label: 'commute', color: null },
  { id: 3, label: 'family', color: null },
  { id: 4, label: 'gift', color: null },
  { id: 5, label: 'home', color: null },
  { id: 10, label: 'daily', color: null },
]

const methods = [
  { id: 1, label: 'Card', isNumbered: false, type: 0, accountTypes: ['1', '2'] },
  { id: 2, label: 'Cash', isNumbered: false, type: 0, accountTypes: ['1'] },
]

const tx = (over) => ({
  id: 0,
  kind: 'SIMPLE',
  accountId: 1,
  amountMinor: 0,
  currency: 'EUR',
  fractionDigits: 2,
  date: iso(1),
  time: null,
  valueDate: iso(1),
  payee: null,
  category: null,
  tags: [],
  comment: '',
  method: null,
  referenceNumber: null,
  crStatus: 'UNRECONCILED',
  transferPeerId: null,
  transferAccountId: null,
  splitParts: null,
  ...over,
})

const special = [
  tx({
    id: 10,
    amountMinor: -6420,
    date: iso(14),
    valueDate: iso(14),
    payee: { id: 1, label: 'Mercadona' },
    category: { id: 2, label: 'Groceries', path: 'Food > Groceries' },
    tags: [{ id: 1, label: 'weekly' }],
    comment: 'Weekly shop',
    method: { id: 1, label: 'Card' },
    crStatus: 'RECONCILED',
  }),
  tx({
    id: 11,
    amountMinor: 295000,
    date: iso(13),
    valueDate: iso(13),
    payee: { id: 2, label: 'Employer' },
    category: { id: 3, label: 'Income', path: 'Income' },
    crStatus: 'CLEARED',
  }),
  tx({
    id: 12,
    kind: 'TRANSFER',
    amountMinor: -50000,
    date: iso(12),
    valueDate: iso(12),
    comment: 'Savings transfer',
    transferPeerId: 22,
    transferAccountId: 2,
  }),
  tx({
    id: 22,
    kind: 'TRANSFER',
    accountId: 2,
    amountMinor: 50000,
    date: iso(12),
    valueDate: iso(12),
    comment: 'Savings transfer',
    transferPeerId: 12,
    transferAccountId: 1,
  }),
  tx({
    id: 13,
    kind: 'SPLIT',
    amountMinor: -10000,
    date: iso(11),
    valueDate: iso(11),
    payee: { id: 1, label: 'Mercadona' },
    comment: 'Weekly shop',
    tags: [{ id: 1, label: 'weekly' }],
    method: { id: 1, label: 'Card' },
  }),
  tx({
    id: 14,
    amountMinor: -3850,
    date: iso(10),
    valueDate: iso(10),
    payee: { id: 3, label: 'Renfe' },
    category: { id: 4, label: 'Transport', path: 'Transport' },
    tags: [{ id: 2, label: 'commute' }],
  }),
  tx({
    id: 15,
    amountMinor: -4630,
    date: iso(8),
    valueDate: iso(8),
    payee: { id: 4, label: 'Pizzeria Antonella' },
    category: { id: 5, label: 'Restaurants', path: 'Food > Restaurants' },
    tags: [{ id: 3, label: 'family' }],
  }),
  tx({
    id: 16,
    amountMinor: -7140,
    date: iso(5),
    valueDate: iso(5),
    payee: { id: 5, label: 'Electricity' },
    category: { id: 7, label: 'Utilities', path: 'Home > Utilities' },
  }),
  tx({
    id: 17,
    amountMinor: -2290,
    date: iso(2),
    valueDate: iso(2),
    payee: { id: 6, label: 'Bookshop' },
    category: { id: 10, label: 'Leisure', path: 'Leisure' },
    tags: [{ id: 4, label: 'gift' }],
  }),
]

const fillerNames = ['Cafe', 'Supermarket', 'Pharmacy', 'Cinema', 'Fuel']
const fillerCategories = [
  { id: 2, label: 'Groceries', path: 'Food > Groceries' },
  { id: 5, label: 'Restaurants', path: 'Food > Restaurants' },
  { id: 8, label: 'Household', path: 'Home > Household' },
  { id: 4, label: 'Transport', path: 'Transport' },
]
const fillers = Array.from({ length: 52 }, (_, index) =>
  tx({
    id: 100 + index,
    amountMinor: -(1000 + (index % 9) * 137),
    date: iso((index % 27) + 1),
    valueDate: iso((index % 27) + 1),
    payee: { id: 20 + (index % 5), label: fillerNames[index % 5] },
    category: fillerCategories[index % 4],
    tags: index % 3 === 0 ? [{ id: 10, label: 'daily' }] : [],
    crStatus: index % 4 === 0 ? 'RECONCILED' : 'UNRECONCILED',
  }),
)

const history = [
  { monthsAgo: 1, day: 3, amountMinor: -4200, name: 'Supermarket', category: fillerCategories[0] },
  { monthsAgo: 1, day: 17, amountMinor: -1850, name: 'Cafe', category: fillerCategories[1] },
  { monthsAgo: 1, day: 28, amountMinor: 295000, name: 'Salary', category: null },
  { monthsAgo: 2, day: 9, amountMinor: -78000, name: 'Rent', category: fillerCategories[2] },
  { monthsAgo: 2, day: 21, amountMinor: -3600, name: 'Fuel', category: fillerCategories[3] },
  { monthsAgo: 3, day: 12, amountMinor: -9900, name: 'Pharmacy', category: fillerCategories[2] },
].map((entry, index) =>
  tx({
    id: 300 + index,
    amountMinor: entry.amountMinor,
    date: isoMonthsAgo(entry.monthsAgo, entry.day),
    valueDate: isoMonthsAgo(entry.monthsAgo, entry.day),
    payee: entry.category ? { id: 30 + index, label: entry.name } : null,
    category: entry.category,
    comment: entry.name,
    crStatus: 'CLEARED',
  }),
)

// A handful of expenses in the current week (Monday onwards), so the budget
// range view has data under “This week” whenever the mock runs.
const weekStart = (() => {
  const date = new Date(year, month - 1, now.getDate())
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return date
})()
const weekDay = (offset) => {
  const date = new Date(weekStart)
  date.setDate(weekStart.getDate() + offset)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}
const weekDate = (offset) => ({ date: weekDay(offset), valueDate: weekDay(offset) })
const thisWeek = [
  tx({
    id: 500,
    amountMinor: -3845,
    ...weekDate(0),
    payee: { id: 21, label: 'Supermarket' },
    category: { id: 2, label: 'Groceries', path: 'Food > Groceries' },
    comment: 'Compra semanal',
    method: { id: 1, label: 'Card' },
  }),
  tx({
    id: 501,
    amountMinor: -1950,
    ...weekDate(0),
    payee: { id: 20, label: 'Cafe' },
    category: { id: 5, label: 'Restaurants', path: 'Food > Restaurants' },
    comment: 'Café y cruzado',
    method: { id: 1, label: 'Card' },
  }),
  tx({
    id: 502,
    amountMinor: -1230,
    ...weekDate(1),
    payee: { id: 21, label: 'Supermarket' },
    category: { id: 2, label: 'Groceries', path: 'Food > Groceries' },
    comment: 'Frutería',
  }),
  tx({
    id: 503,
    amountMinor: -1250,
    ...weekDate(2),
    payee: { id: 4, label: 'Pizzeria Antonella' },
    category: { id: 5, label: 'Restaurants', path: 'Food > Restaurants' },
    comment: 'Menú del día',
    method: { id: 1, label: 'Card' },
  }),
  tx({
    id: 504,
    amountMinor: -4210,
    ...weekDate(3),
    payee: { id: 21, label: 'Supermarket' },
    category: { id: 2, label: 'Groceries', path: 'Food > Groceries' },
    comment: 'Fruta y verdura',
  }),
  tx({
    id: 505,
    amountMinor: -2890,
    ...weekDate(3),
    payee: { id: 4, label: 'Pizzeria Antonella' },
    category: { id: 5, label: 'Restaurants', path: 'Food > Restaurants' },
    comment: 'Cena con Ana',
  }),
  tx({
    id: 506,
    amountMinor: -980,
    ...weekDate(2),
    payee: { id: 22, label: 'Pharmacy' },
    category: { id: 8, label: 'Household', path: 'Home > Household' },
    comment: 'Detergente',
  }),
  tx({
    id: 507,
    amountMinor: -1590,
    ...weekDate(2),
    payee: { id: 23, label: 'Cinema' },
    category: { id: 10, label: 'Leisure', path: 'Leisure' },
    comment: 'Cine',
  }),
  tx({
    id: 508,
    accountId: 2,
    amountMinor: -5200,
    ...weekDate(1),
    payee: { id: 24, label: 'Fuel' },
    category: { id: 4, label: 'Transport', path: 'Transport' },
    comment: 'Gasolina',
  }),
  tx({
    id: 509,
    accountId: 2,
    amountMinor: -1870,
    ...weekDate(2),
    payee: { id: 24, label: 'Fuel' },
    category: { id: 4, label: 'Transport', path: 'Transport' },
    comment: 'Peaje',
  }),
]

/* ---- QA seed ------------------------------------------------------------
 * MOCK_QA_SEED=1 replaces the fixtures with six months of mixed transactions
 * (categories, payees, methods, tags, states, transfers and splits with their
 * own parts) so grouping, filters, reports and paging have volume. It is
 * deterministic: the same seed gives the same data on every run.
 */
function buildQaSeed() {
  const seedCategories = [
    { id: 11, parentId: null, label: 'Health', level: 0, color: null, type: -1 },
    { id: 12, parentId: 11, label: 'Pharmacy', level: 1, color: null, type: -1 },
    { id: 13, parentId: 10, label: 'Subscriptions', level: 1, color: null, type: -1 },
    { id: 14, parentId: 6, label: 'Rent', level: 1, color: null, type: -1 },
    { id: 15, parentId: 6, label: 'Insurance', level: 1, color: null, type: -1 },
  ]
  const seedPayees = [
    { id: 30, name: 'Landlord' },
    { id: 31, name: 'Streaming' },
    { id: 32, name: 'Dentist' },
    { id: 33, name: 'Gym' },
    { id: 34, name: 'Bakery' },
    { id: 35, name: 'Petrol' },
    { id: 36, name: 'Train Co' },
    { id: 37, name: 'Cinema Club' },
    { id: 38, name: 'Employer' },
  ]
  const seedTags = [
    { id: 11, label: 'monthly', color: null },
    { id: 12, label: 'work', color: null },
  ]
  categories.push(...seedCategories)
  payees.push(...seedPayees)
  tags.push(...seedTags)

  const category = (id) => {
    const row = categories.find((entry) => entry.id === id)
    const parent = row.parentId ? categories.find((entry) => entry.id === row.parentId) : null
    return { id: row.id, label: row.label, path: parent ? `${parent.label} > ${row.label}` : row.label }
  }
  const payee = (id) => {
    const row = payees.find((entry) => entry.id === id)
    return row ? { id: row.id, label: row.name } : null
  }
  const method = (id) => methods.find((entry) => entry.id === id) ?? null
  const tag = (id) => tags.find((entry) => entry.id === id) ?? null

  let nextId = 1000
  const rows = []
  const parts = []
  let seed = 424242
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  const between = (min, max) => min + Math.floor(random() * (max - min + 1))
  const pick = (list) => list[Math.floor(random() * list.length)]

  const statuses = ['UNRECONCILED', 'CLEARED', 'RECONCILED']
  const comments = [
    'Compra semanal', 'Cafe con Ana', 'Cena fuera', 'Gasolina', 'Farmacia',
    'Cine', 'Libro', 'Tren a Valencia', 'Factura luz', 'Supermercado',
    'Panaderia', 'Revision coche', 'Regalo cumple', 'Peluqueria', 'Merienda',
    'Parking centro', 'Suscripcion musica', 'Material oficina', 'Lavadora',
    'Salida con amigos', 'Dentista', 'Ropa', 'Mercado', 'Cafeteria estacion',
  ]

  const add = (over) => {
    nextId += 1
    rows.push(tx({ id: nextId, ...over }))
    return rows[rows.length - 1]
  }

  const addSplit = (monthsAgo, day, splitIndex) => {
    const parent = add({
      id: nextId + 1,
      kind: 'SPLIT',
      accountId: 1,
      date: isoMonthsAgo(monthsAgo, day),
      valueDate: isoMonthsAgo(monthsAgo, day),
      payee: payee(1),
      comment: splitIndex === 0 ? 'Compra grande' : 'Casa y ocio',
      method: method(1),
      tags: [tag(1)],
      crStatus: 'CLEARED',
    })
    const combos = [
      [[2, -6000], [8, -2500], [9, -1500]],
      [[5, -4000], [10, -3000]],
      [[2, -5000], [5, -3500], [4, -1500]],
    ][(monthsAgo + splitIndex) % 3]
    const splitParts = combos.map(([categoryId, amountMinor], index) => {
      nextId += 1
      const part = {
        id: nextId,
        amountMinor,
        payee: index === 0 ? payee(1) : null,
        category: category(categoryId),
        tags: index === 0 ? [tag(1)] : [],
        comment: index === 0 ? 'Comida' : index === 1 ? 'Casa' : 'Extras',
        method: null,
        referenceNumber: null,
        transferPeerId: null,
        transferAccountId: null,
      }
      parts.push(part)
      return part
    })
    parent.amountMinor = splitParts.reduce((total, part) => total + part.amountMinor, 0)
    parent.splitParts = splitParts
  }

  for (let monthsAgo = 5; monthsAgo >= 0; monthsAgo -= 1) {
    const day = (value) => isoMonthsAgo(monthsAgo, Math.min(value, 28))

    add({ amountMinor: -75000, date: day(1), valueDate: day(1), payee: payee(30), category: category(14), comment: 'Alquiler', method: method(1), tags: [tag(11)], crStatus: 'CLEARED' })
    add({ amountMinor: -between(3800, 6200), date: day(5), valueDate: day(5), payee: payee(5), category: category(7), comment: 'Factura luz', method: method(1), crStatus: 'RECONCILED' })
    add({ amountMinor: -between(990, 1590), date: day(7), valueDate: day(7), payee: payee(31), category: category(13), comment: 'Suscripcion musica', method: method(1), tags: [tag(11)], crStatus: 'CLEARED' })

    for (const groceryDay of [3, 11, 19]) {
      add({ amountMinor: -between(2800, 9500), date: day(groceryDay), valueDate: day(groceryDay), payee: pick([payee(1), payee(34)]), category: category(2), comment: pick(comments), method: method(pick([1, 2])), tags: random() < 0.5 ? [tag(1)] : [], crStatus: pick(statuses) })
    }
    for (const outDay of [8, 22]) {
      add({ amountMinor: -between(1600, 5200), date: day(outDay), valueDate: day(outDay), payee: pick([payee(4), payee(20)]), category: category(5), comment: pick(comments), method: method(1), tags: random() < 0.4 ? [tag(3)] : [], crStatus: pick(statuses) })
    }
    add({ amountMinor: -between(1200, 3900), date: day(6), valueDate: day(6), payee: payee(36), category: category(4), comment: 'Tren', method: method(1), tags: [tag(2)], crStatus: 'CLEARED' })
    add({ amountMinor: -between(3000, 7000), date: day(17), valueDate: day(17), payee: payee(35), category: category(4), comment: 'Gasolina', method: method(1), crStatus: 'UNRECONCILED' })

    if (random() < 0.7) {
      add({ amountMinor: -between(800, 4200), date: day(12), valueDate: day(12), payee: pick([payee(22), payee(32)]), category: category(12), comment: 'Farmacia', method: method(pick([1, 2])), crStatus: 'CLEARED' })
    }
    add({ amountMinor: -between(900, 2600), date: day(15), valueDate: day(15), payee: pick([payee(23), payee(37)]), category: category(10), comment: pick(comments), method: method(1), tags: random() < 0.3 ? [tag(4)] : [], crStatus: pick(statuses) })
    add({ amountMinor: -between(1500, 4800), date: day(21), valueDate: day(21), payee: payee(33), category: category(10), comment: 'Gimnasio', method: method(1), tags: [tag(11)], crStatus: 'RECONCILED' })

    // One row without category and one without payee, so "No category" and
    // "No payee" buckets exist in the reports.
    add({ amountMinor: -between(500, 1800), date: day(23), valueDate: day(23), payee: null, category: null, comment: 'Gasto suelto', method: method(2) })
    add({ amountMinor: -between(600, 2200), date: day(24), valueDate: day(24), payee: payee(6), category: null, comment: 'Sin clasificar', method: null })

    // A voided row: every total must ignore it.
    add({ amountMinor: -9999, date: day(26), valueDate: day(26), payee: payee(34), category: category(2), comment: 'Anulada', method: method(1), crStatus: 'VOID' })

    add({ amountMinor: between(195000, 215000), date: day(25), valueDate: day(25), payee: payee(38), category: category(3), comment: 'Nomina', method: method(1), tags: [tag(12)], crStatus: 'CLEARED' })
    if (random() < 0.5) {
      add({ amountMinor: between(1500, 8900), date: day(between(9, 20)), valueDate: day(between(9, 20)), payee: null, category: null, comment: 'Devolucion', method: null })
    }

    // A transfer leg: counted as transfers, never as income or expense.
    const transferId = nextId + 1
    add({ id: transferId, kind: 'TRANSFER', amountMinor: -between(20000, 40000), date: day(10), valueDate: day(10), comment: 'Ahorro', transferPeerId: transferId + 50000, transferAccountId: 2 })

    addSplit(monthsAgo, day(13).slice(-2), 0)
    addSplit(monthsAgo, day(27).slice(-2), 1)
  }

  return {
    transactions: rows.sort((left, right) => right.date.localeCompare(left.date)),
    splitParts: parts,
  }
}

const qaSeed = process.env.MOCK_QA_SEED === '1' ? buildQaSeed() : null
const defaultTransactions = [...special, ...fillers, ...history, ...thisWeek]
const transactions = (qaSeed ? qaSeed.transactions : defaultTransactions).sort((a, b) =>
  b.date.localeCompare(a.date),
)

const defaultSplitParts = [
  {
    id: 131,
    amountMinor: -6000,
    payee: { id: 1, label: 'Mercadona' },
    category: { id: 2, label: 'Groceries', path: 'Food > Groceries' },
    tags: [{ id: 1, label: 'weekly' }],
    comment: 'Food',
    method: null,
    referenceNumber: null,
    transferPeerId: null,
    transferAccountId: null,
  },
  {
    id: 132,
    amountMinor: -2500,
    payee: null,
    category: { id: 8, label: 'Household', path: 'Home > Household' },
    tags: [{ id: 5, label: 'home' }],
    comment: 'Cleaning supplies',
    method: null,
    referenceNumber: null,
    transferPeerId: null,
    transferAccountId: null,
  },
  {
    id: 133,
    amountMinor: -1500,
    payee: null,
    category: { id: 9, label: 'Treats', path: 'Food > Treats' },
    tags: [],
    comment: '',
    method: null,
    referenceNumber: null,
    transferPeerId: null,
    transferAccountId: null,
  },
]

const splitParts = qaSeed ? qaSeed.splitParts : defaultSplitParts

/**
 * The default fixtures keep the split's parts in the shared `splitParts`
 * constant, while QA-seeded splits carry their own. Reads and writes must see
 * the same parts either way.
 */
function transactionSplitParts(item) {
  if (item.splitParts) return item.splitParts
  return item.kind === 'SPLIT' ? splitParts : []
}

// Same set the summary uses: a transfer's leg is not income or expense, it is
// `transfersMinor`. Counting it here made the chart's current month disagree
// with /reports/summary by the transfer amount.
const bookable = transactions.filter((item) => !item.transferPeerId)
const currentExpenses = bookable
  .filter((item) => item.amountMinor < 0)
  .reduce((total, item) => total + item.amountMinor, 0)
const currentIncome = bookable
  .filter((item) => item.amountMinor > 0)
  .reduce((total, item) => total + item.amountMinor, 0)

const incomes = [280000, 295000, 310000, 290000, 305000, 312000, 298000, 301000, 320000, 309000, 315000]
const expenses = [-240000, -255000, -268000, -250000, -262000, -271000, -259000, -266000, -280000, -272000, -266000]
const groups = []
for (let index = 11; index >= 0; index -= 1) {
  const date = new Date(year, month - 1 - index, 1)
  groups.push({
    year: date.getFullYear(),
    second: date.getMonth(),
    incomeMinor: index === 0 ? currentIncome : incomes[11 - index],
    expensesMinor: index === 0 ? currentExpenses : expenses[11 - index],
    transfersMinor: 0,
  })
}

function send(response, status, body, type = 'application/json') {
  response.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  response.end(body)
}

function serveAppIndex(response) {
  let index = readFileSync(join(webapp, 'index.html'), 'utf8')
  index = index.replace(
    '<head>',
    `<head><script>
      (function(){
        var q = new URLSearchParams(location.search)
        if (q.get('login') === '1') {
          document.cookie = 'myexpenses_session=; path=/; max-age=0'
        } else {
          document.cookie = 'myexpenses_session=mock; path=/'
        }
        if (q.has('portfolioLimit')) {
          document.cookie = q.get('portfolioLimit') === '1'
            ? 'mock_portfolio_limit=1; path=/'
            : 'mock_portfolio_limit=; path=/; max-age=0'
        }
        // A QA switch only touches what it names. Without the parameter the
        // browser keeps the theme, language and privacy switches the user
        // picked, so a plain reload proves that they survive.
        if (q.has('locale')) localStorage.setItem('myexpenses.locale', q.get('locale'))
        if (q.has('theme')) localStorage.setItem('myexpenses.theme', q.get('theme') === 'dark' ? 'dark' : 'light')
        if (q.has('hidden')) {
          var hidden = q.get('hidden')
          localStorage.setItem('myexpenses.hideTotals', hidden === '1' || hidden === 'totals' ? '1' : '0')
          localStorage.setItem('myexpenses.hideTransactions', hidden === '1' || hidden === 'transactions' ? '1' : '0')
        }
        window.addEventListener('load', function(){
          if (q.get('view') === 'reports') {
            setTimeout(function(){ document.querySelector('button[data-view="reports"]')?.click() }, 250)
            if (q.get('allAccounts') === '1') {
              setTimeout(function(){
                document.querySelector('[data-action="all-accounts"]')?.click()
              }, 1100)
            }
            if (q.get('reportDrill') === '1') {
              setTimeout(function(){ document.querySelector('.breakdown-row.clickable')?.click() }, 1300)
            }
            ;[['reportBy', 900], ['reportType', 1000]].forEach(function(entry){
              var value = q.get(entry[0])
              if (!value) return
              setTimeout(function(){
                var buttons = document.querySelectorAll('.segmented button')
                for (var i = 0; i < buttons.length; i++) {
                  if (buttons[i].textContent && buttons[i].textContent.trim().toLowerCase() === value.toLowerCase()) {
                    buttons[i].click()
                    break
                  }
                }
              }, entry[1])
            })
          }
          if (q.get('view') === 'budgets') {
            setTimeout(function(){ document.querySelector('button[data-view="budgets"]')?.click() }, 250)
            if (q.get('budgetMonth') === '-1') {
              setTimeout(function(){
                document.querySelector('.month-nav button')?.click()
              }, 1000)
            }
            if (q.get('new') === '1') {
              setTimeout(function(){
                document.querySelector('.page-actions .btn.primary')?.click()
              }, 900)
            }
            if (q.get('edit') === '1') {
              setTimeout(function(){
                document.querySelector('.budget-edit')?.click()
              }, 900)
            }
            var detail = q.get('detail') || (q.get('history') === '1' ? '1' : null)
            if (detail) {
              setTimeout(function(){
                var card = document.querySelector('[data-budget-id="' + detail + '"]')
                card?.querySelector('[data-action="budget-detail"]')?.click()
              }, 1000)
            }
            if (q.get('periodOverride') === '1') {
              setTimeout(function(){ document.querySelector('.budget-edit')?.click() }, 900)
              setTimeout(function(){
                document.querySelector('[data-action="period-override"]')?.click()
              }, 1500)
              setTimeout(function(){
                var input = document.querySelector('[data-role="period-amount"]')
                var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
                if (!input) return
                if (setter) setter.call(input, '500')
                input.dispatchEvent(new Event('input', { bubbles: true }))
              }, 1800)
              setTimeout(function(){
                document.querySelector('.editor-actions .btn.primary')?.click()
              }, 2200)
            }
          }
          if (q.get('view') === 'files') {
            setTimeout(function(){ document.querySelector('button[data-view="files"]')?.click() }, 250)
          }
          if (q.get('view') === 'datos') {
            setTimeout(function(){ document.querySelector('button[data-view="datos"]')?.click() }, 250)
            var tab = q.get('tab')
            if (tab) {
              setTimeout(function(){
                var buttons = document.querySelectorAll('.app-data-tabs button')
                for (var i = 0; i < buttons.length; i++) {
                  if (buttons[i].textContent && buttons[i].textContent.trim().toLowerCase() === tab.toLowerCase()) {
                    buttons[i].click()
                    break
                  }
                }
              }, 700)
            }
            if (q.get('new') === '1') {
              setTimeout(function(){ document.querySelector('.card-head .btn.primary')?.click() }, 700)
            }
          }
          if (q.get('view') === 'transactions') {
            setTimeout(function(){ document.querySelector('button[data-view="transactions"]')?.click() }, 250)
            if (q.get('filter') === 'groceries') {
              setTimeout(function(){
                var input = document.querySelector('.transaction-filters input[role="combobox"]')
                var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
                if (!input) return
                input.focus()
                if (setter) setter.call(input, 'Grocer')
                input.dispatchEvent(new Event('input', { bubbles: true }))
              }, 1100)
              setTimeout(function(){
                document.querySelector('.search-select-menu .search-select-option')?.click()
              }, 1500)
            }
            var panel = q.get('panel')
            if (panel) {
              setTimeout(function(){
                var kind = panel === 'transfer' ? 'TRANSFER' : 'SPLIT'
                var target = document.querySelector('tbody tr[data-kind="' + kind + '"]')
                ;(target || document.querySelectorAll('tbody tr')[Number(panel) - 1])?.click()
              }, 900)
            }
          }
          if (q.get('combo') === '1') {
            setTimeout(function(){ document.querySelector('.kind-choice[data-kind="SIMPLE"]')?.click() }, 800)
            setTimeout(function(){
              var combos = document.querySelectorAll('input[role="combobox"]')
              var payee = combos[1]
              if (!payee) return
              var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
              payee.focus()
              if (setter) setter.call(payee, 'Ren')
              payee.dispatchEvent(new Event('input', { bubbles: true }))
            }, 1500)
          }
          var kind = q.get('kind')
          if (kind === 'portfolio' && q.get('new') === '1') {
            // The `+` opens the dual editor; it presets the portfolio kind
            // itself from the same query parameter.
            setTimeout(function(){
              document.querySelector('[data-action="new-account"]')?.click()
            }, 350)
          } else if (q.get('new') === '1') {
            setTimeout(function(){
              document.querySelector('button.btn.primary')?.click()
            }, 350)
            if (kind) {
              setTimeout(function(){
                var value = kind === 'transfer' ? 'TRANSFER' : kind === 'split' ? 'SPLIT' : 'SIMPLE'
                document.querySelector('.kind-choice[data-kind="' + value + '"]')?.click()
              }, 700)
            }
          }
          var copy = q.get('copy')
          if (copy) {
            setTimeout(function(){ document.querySelector('button[data-view="transactions"]')?.click() }, 250)
            setTimeout(function(){
              var kind = copy === 'transfer' ? 'TRANSFER' : copy === 'split' ? 'SPLIT' : 'SIMPLE'
              document.querySelector('tbody tr[data-kind="' + kind + '"] [data-action="copy-transaction"]')?.click()
            }, 1000)
          }
          var edit = q.get('edit')
          if (edit) {
            if (edit === 'simple') {
              setTimeout(function(){
                document.querySelector('tbody tr')?.click()
              }, 900)
            }
            setTimeout(function(){
              var buttons = document.querySelectorAll('.panel-footer button')
              for (var i = 0; i < buttons.length; i++) {
                if (buttons[i].textContent && buttons[i].textContent.trim() === 'Edit') {
                  buttons[i].click()
                  break
                }
              }
            }, 1400)
          }
          if (q.get('save') === '1' && (!kind || kind === 'simple')) {
            if (!kind) {
              setTimeout(function(){
                document.querySelector('.kind-choice[data-kind="SIMPLE"]')?.click()
              }, 700)
            }
            setTimeout(function(){
              var input = document.querySelector('input.amount-input')
              if (!input) return
              var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
              if (setter) setter.call(input, '12.34')
              input.dispatchEvent(new Event('input', { bubbles: true }))
              setTimeout(function(){
                document.querySelector('.editor-actions .btn.primary')?.click()
              }, 300)
            }, 1800)
          }
          if (q.get('metrics') === '1') {
            setTimeout(function(){
              var main = document.querySelector('.main')
              var doc = document.scrollingElement
              var card = document.querySelector('.table-card')
              var el = document.createElement('div')
              el.id = 'qa-metrics'
              el.textContent = 'main ' + main.scrollHeight + '/' + main.clientHeight +
                ' · doc ' + doc.scrollHeight + '/' + doc.clientHeight +
                ' · card ' + (card ? Math.round(card.getBoundingClientRect().height) : '-') +
                ' · rows ' + document.querySelectorAll('tbody tr').length
              el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;background:#000;color:#fff;font:12px monospace;padding:4px 6px;border-radius:4px;pointer-events:none'
              document.body.appendChild(el)
            }, 700)
          }
        })
      })()
    </script>`,
  )
  send(response, 200, index, 'text/html; charset=utf-8')
}

const mime = {
  '.js': 'text/javascript; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
}

let nextId = 1000

function categoryRef(id) {
  const category = categories.find((item) => item.id === id)
  if (!category) return null
  const parent = category.parentId ? categoryRef(category.parentId) : null
  return {
    id: category.id,
    label: category.label,
    path: parent ? `${parent.path} > ${category.label}` : category.label,
  }
}

function payeeRef(id) {
  const payee = payees.find((item) => item.id === id)
  return payee ? { id: payee.id, label: payee.name } : null
}

function methodRef(id) {
  const method = methods.find((item) => item.id === id)
  return method ? { id: method.id, label: method.label } : null
}

function tagRefs(ids) {
  return (ids ?? [])
    .map((id) => tags.find((item) => item.id === id))
    .filter(Boolean)
    .map((tag) => ({ id: tag.id, label: tag.label }))
}

function accountFor(id) {
  return accounts.find((item) => item.id === id) ?? accounts[0]
}

/** Android creates the cash sub-account on the first operation that needs it. */
function ensureCashAccount(portfolioId) {
  const assets = portfolioAssets[portfolioId]
  if (!assets) return null
  if (assets.cashAccountId !== null) return assets.cashAccountId
  const portfolio = accounts.find((item) => item.id === portfolioId)
  const cash = {
    id: nextAccountId++,
    label: 'Cash',
    type: '1',
    typeName: 'CASH',
    currency: assets.currency,
    fractionDigits: currencyFractionDigits(assets.currency),
    openingBalanceMinor: 0,
    currentBalanceMinor: assets.cashMinor,
    totalMinor: assets.cashMinor,
    incomeMinor: 0,
    expensesMinor: 0,
    excludeFromTotals: false,
    sealed: false,
    color: portfolio?.color ?? 0,
    parentId: portfolioId,
    portfolioRole: 'CASH',
    dynamicExchangeRates: false,
    valuationMinor: null,
  }
  accounts.push(cash)
  assets.cashAccountId = cash.id
  return cash.id
}

function adjustBalance(accountId, delta) {
  const account = accounts.find((item) => item.id === accountId)
  if (account) account.currentBalanceMinor += delta
}


/** Applies (or reverts, with sign -1) one operation to the portfolio state. */
function applyTradeEffect(portfolioId, trade, sign) {
  const assets = portfolioAssets[portfolioId]
  if (!assets) return
  assets.cashMinor += sign * cashDelta(trade, assets)
  if (trade.type !== 'DEPOSIT' && trade.type !== 'WITHDRAW') {
    let asset = assets.assets.find((item) => item.symbol === trade.assetSymbol)
    if (!asset) {
      asset = {
        id: nextAccountId++,
        label: trade.assetSymbol,
        symbol: trade.assetSymbol,
        fractionDigits: trade.fractionDigits,
        quantityMinor: 0,
        priceMinor: null,
        valuationMinor: 0,
      }
      assets.assets.push(asset)
    }
    const quantityDelta =
      trade.type === 'SELL' || trade.type === 'TRANSFER_OUT'
        ? -trade.quantityMinor
        : trade.quantityMinor
    asset.quantityMinor += sign * quantityDelta
    const realPrice = trade.price === null ? 0 : Number(trade.price)
    if (realPrice > 0) {
      // Raw price: portfolio minor units per asset minor unit.
      asset.priceMinor = realPrice * Math.pow(10, assets.fractionDigits - trade.fractionDigits)
    }
  }
  refreshValuation(portfolioId)
}

function cashDelta(trade, assets) {
  if (trade.type === 'DEPOSIT') return trade.principalMinor
  if (trade.type === 'WITHDRAW') return -trade.principalMinor
  if (trade.type !== 'BUY' && trade.type !== 'SELL') return 0
  // Only a trade funded by the portfolio cash moves it.
  if (trade.peerAccountId !== assets.cashAccountId) return 0
  const fee = trade.feeMinor ?? 0
  return trade.type === 'BUY'
    ? -(trade.principalMinor + fee)
    : trade.principalMinor - fee
}

function refreshValuation(portfolioId) {
  const assets = portfolioAssets[portfolioId]
  if (!assets) return
  for (const asset of assets.assets) {
    asset.valuationMinor = Math.round(asset.quantityMinor * (asset.priceMinor ?? 0))
  }
  const assetValuation = assets.assets.reduce((total, asset) => total + asset.valuationMinor, 0)
  const account = accounts.find((item) => item.id === portfolioId)
  // Same identity as the server: the container's own balance plus the cash
  // sub-account plus every asset at the latest stored price.
  assets.valuationMinor = (account?.currentBalanceMinor ?? 0) + assets.cashMinor + assetValuation
  if (account) account.valuationMinor = assets.valuationMinor
}

function sortTransactions() {
  transactions.sort((left, right) => right.date.localeCompare(left.date))
}

function recomputeTotals() {
  const group = groups[groups.length - 1]
  group.incomeMinor = transactions
    .filter((item) => item.amountMinor > 0)
    .reduce((total, item) => total + item.amountMinor, 0)
  group.expensesMinor = transactions
    .filter((item) => item.amountMinor < 0)
    .reduce((total, item) => total + item.amountMinor, 0)
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let data = ''
    request.on('data', (chunk) => {
      data += chunk
    })
    request.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {})
      } catch (error) {
        reject(error)
      }
    })
    request.on('error', reject)
  })
}

function transactionFromBody(body, id, previous) {
  const account = accountFor(Number(body.accountId))
  return {
    ...(previous ?? tx({})),
    id,
    kind: 'SIMPLE',
    accountId: account.id,
    amountMinor: Number(body.amountMinor),
    currency: account.currency,
    fractionDigits: account.fractionDigits,
    date: body.date,
    time: body.time ?? previous?.time ?? null,
    valueDate: body.valueDate ?? body.date,
    payee: payeeRef(body.payeeId),
    category: categoryRef(body.categoryId),
    tags: tagRefs(body.tagIds),
    comment: body.comment ?? '',
    method: methodRef(body.methodId),
    referenceNumber: body.referenceNumber ?? null,
    crStatus: previous?.crStatus ?? 'UNRECONCILED',
    splitParts: null,
  }
}

function sendJson(response, status, value, extraHeaders = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  })
  response.end(JSON.stringify(value))
}

/**
 * Rows the transaction list shows for the range, type and filter criteria. The
 * grouped period sums use the same function so a header never totals movements
 * the list is hiding.
 */
function matchingTransactions(url) {
  const from = url.searchParams.get('from') || '0000-01-01'
  const to = url.searchParams.get('to') || '9999-12-31'
  const type = url.searchParams.get('type') ?? 'both'
  const ids = (name) =>
    url.searchParams
      .getAll(name)
      .flatMap((value) => value.split(','))
      .map(Number)
      .filter((value) => Number.isInteger(value) && value > 0)
  const categoryIds = ids('categoryId')
  const payeeIds = ids('payeeId')
  const tagIds = ids('tagId')
  const methodIds = ids('methodId')
  const statuses = url.searchParams
    .getAll('status')
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().toUpperCase())
    .filter(Boolean)
  const fold = (value) =>
    String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
  const text = fold(url.searchParams.get('q') ?? '').trim()
  const amountMin = Number(url.searchParams.get('amountMin')) || null
  const amountMax = Number(url.searchParams.get('amountMax')) || null
  const transfer = url.searchParams.get('transfer')

  // A category filter means the category and everything below it, like the
  // Android CategoryCriterion. A split counts when one of its parts falls
  // in the branch.
  const categoryBranch = new Set()
  for (const id of categoryIds) {
    const pending = [id]
    while (pending.length) {
      const current = pending.pop()
      if (categoryBranch.has(current)) continue
      categoryBranch.add(current)
      for (const entry of categories) {
        if (entry.parentId === current) pending.push(entry.id)
      }
    }
  }
  const inCategoryBranch = (item) =>
    item.category
      ? categoryBranch.has(item.category.id)
      : (item.splitParts ?? []).some((part) => categoryBranch.has(part.category?.id))

  return transactions.filter((item) => {
    if (item.date < from || item.date > to) return false
    if (type === 'income' && item.amountMinor <= 0) return false
    if (type === 'expense' && item.amountMinor >= 0) return false
    if (url.searchParams.get('uncategorized') === 'true' && item.category) return false
    if (categoryBranch.size && !inCategoryBranch(item)) return false
    if (payeeIds.length && !payeeIds.includes(item.payee?.id)) return false
    if (methodIds.length && !methodIds.includes(item.method?.id)) return false
    if (tagIds.length && !(item.tags ?? []).some((tag) => tagIds.includes(tag.id))) {
      return false
    }
    if (statuses.length && !statuses.includes(item.crStatus)) return false
    if (transfer === 'true' && !item.transferPeerId) return false
    if (transfer === 'false' && item.transferPeerId) return false
    if (amountMin !== null && Math.abs(item.amountMinor) < amountMin) return false
    if (amountMax !== null && Math.abs(item.amountMinor) > amountMax) return false
    if (text) {
      const haystack = fold(
        [item.comment, item.payee?.label, item.referenceNumber].filter(Boolean).join(' '),
      )
      if (!haystack.includes(text)) return false
    }
    return true
  })
}

/**
 * Spending of a budget (its saved filter, categories rolled up to the filter
 * roots or to the top level) between two dates: the range view of the budget
 * detail. Mirrors the JVM datasource: rows are attributed by split parts and
 * `operationCount` counts whole operations of the filter.
 */
function budgetRangeData(budget, from, to) {
  const params = new URLSearchParams()
  params.set('from', from)
  params.set('to', to)
  const criteria = budget.criteria
  if (criteria) {
    for (const id of criteria.categoryIds ?? []) params.append('categoryId', String(id))
    for (const id of criteria.payeeIds ?? []) params.append('payeeId', String(id))
    for (const id of criteria.methodIds ?? []) params.append('methodId', String(id))
    for (const id of criteria.tagIds ?? []) params.append('tagId', String(id))
    for (const status of criteria.statuses ?? []) params.append('status', status)
  }
  const matches = matchingTransactions({ searchParams: params }).filter(
    (item) => item.accountId === budget.accountId,
  )
  const categoryById = new Map(categories.map((entry) => [entry.id, entry]))
  const roots = criteria?.categoryIds ?? []
  const parentOf = (id) => categoryById.get(id)?.parentId ?? null
  const rootOf = (id) => {
    let current = id
    for (let guard = 0; current && guard < 30; guard += 1) {
      if (roots.length > 0 ? roots.includes(current) : parentOf(current) == null) return current
      current = parentOf(current)
    }
    return null
  }
  const rows = new Map()
  const add = (categoryId, spentMinor) => {
    const root = categoryId > 0 ? rootOf(categoryId) : null
    const key = root ?? 0
    const entry = rows.get(key) ?? {
      categoryId: key,
      label: root ? categoryById.get(root)?.label ?? String(root) : null,
      level: root && parentOf(root) != null ? 2 : 1,
      parentId: root ? parentOf(root) : null,
      allocatedMinor: 0,
      spentMinor: 0,
      rolloverPreviousMinor: 0,
      rolloverNextMinor: 0,
    }
    entry.spentMinor += spentMinor
    rows.set(key, entry)
  }
  let totalSpentMinor = 0
  for (const item of matches) {
    const parts = (item.splitParts ?? []).length
      ? item.splitParts
      : [{ category: item.category, amountMinor: item.amountMinor }]
    for (const part of parts) {
      const spentMinor = -part.amountMinor
      totalSpentMinor += spentMinor
      add(part.category?.id ?? 0, spentMinor)
    }
  }
  return {
    totalSpentMinor,
    operationCount: matches.length,
    categories: [...rows.values()].sort(
      (left, right) => Math.abs(right.spentMinor) - Math.abs(left.spentMinor),
    ),
  }
}

/* ---- Informes: historical balances and the investment overview ---------- */

const isoToDate = (value) => {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const dateToIso = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const addDays = (date, days) => {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}
const addMonthsDate = (date, months) => {
  const next = new Date(date.getFullYear(), date.getMonth() + months, 1)
  return next
}

function autoGranularity(from, to) {
  const days = Math.round((isoToDate(to) - isoToDate(from)) / 86400000) + 1
  if (days <= 70) return 'day'
  if (days <= 930) return 'week'
  return 'month'
}

function balanceBucketDates(from, to, granularity) {
  const start = isoToDate(from)
  const end = isoToDate(to)
  const points = []
  if (start > end) return points
  if (from === to) return [to]
  if (granularity === 'day') {
    for (let date = start; date <= end; date = addDays(date, 1)) points.push(dateToIso(date))
    return points
  }
  if (granularity === 'week') {
    const dayOfWeek = (start.getDay() + 6) % 7 // Monday = 0
    let date = addDays(start, (7 - dayOfWeek) % 7)
    while (date < end) {
      points.push(dateToIso(date))
      date = addDays(date, 7)
    }
    points.push(to)
    return points
  }
  let month = new Date(start.getFullYear(), start.getMonth(), 1)
  for (;;) {
    const monthEnd = new Date(month.getFullYear(), month.getMonth() + 1, 0)
    if (monthEnd > end) break
    points.push(dateToIso(monthEnd))
    month = addMonthsDate(month, 1)
  }
  if (points[points.length - 1] !== to) points.push(to)
  return points
}

function movementsForAccount(accountId) {
  return transactions
    .filter((item) => item.accountId === accountId && item.crStatus !== 'VOID')
    .map((item) => ({
      date: item.date,
      amount: item.amountMinor,
      transfer: Boolean(item.transferPeerId),
      income: !item.transferPeerId && item.amountMinor > 0 ? item.amountMinor : 0,
      expense: !item.transferPeerId && item.amountMinor < 0 ? item.amountMinor : 0,
    }))
}

function balanceSeriesFor(account, from, to, granularity) {
  const movements = movementsForAccount(account.id)
  const days = new Map()
  const prior = movements
    .filter((item) => item.date < from)
    .reduce((sum, item) => sum + item.amount, 0)
  let income = 0
  let expense = 0
  for (const item of movements) {
    if (item.date < from || item.date > to) continue
    const current = days.get(item.date) ?? { amount: 0, income: 0, expense: 0 }
    current.amount += item.amount
    current.income += item.income
    current.expense += item.expense
    days.set(item.date, current)
    income += item.income
    expense += item.expense
  }
  // The fixture's `currentBalanceMinor` is the authoritative account balance.
  // Anchor the series to it when the range ends today, so the last point
  // reconciles exactly like the provider does; historical ranges keep the
  // movements that predate `from` as their opening balance.
  const today = iso(now.getDate())
  const inRange = movements
    .filter((item) => item.date >= from && item.date <= to)
    .reduce((sum, item) => sum + item.amount, 0)
  const start = to >= today ? account.currentBalanceMinor - inRange : account.openingBalanceMinor + prior
  let balance = start
  const points = []
  const dates = balanceBucketDates(from, to, granularity)
  let cursor = isoToDate(from)
  for (const point of dates) {
    const pointDate = isoToDate(point)
    while (cursor <= pointDate) {
      const day = days.get(dateToIso(cursor))
      if (day) balance += day.amount
      cursor = addDays(cursor, 1)
    }
    points.push({ date: point, balanceMinor: balance })
  }
  const first = movements.map((item) => item.date).sort()[0] ?? null
  return {
    id: account.id,
    label: account.label,
    color: account.color,
    currency: account.currency,
    fractionDigits: account.fractionDigits,
    startBalanceMinor: start,
    firstTransactionDate: first,
    periodIncomeMinor: income,
    periodExpensesMinor: expense,
    series: points,
  }
}

function lastPrice(symbol) {
  return prices
    .filter((entry) => entry.commodity === symbol)
    .sort((left, right) => right.date.localeCompare(left.date))[0]
}

function mockInvestments(url) {
  if (url.searchParams.get('emptyInvestments') === '1' || qaFlags.emptyInvestments) {
    return { homeCurrency: 'EUR', portfolios: [], totals: [] }
  }
  const unknownCost =
    url.searchParams.get('costUnknown') === '1' || qaFlags.costUnknown
  const portfolios = Object.values(portfolioAssets).map((portfolio) => {
    const trades = portfolioTradesByPortfolio[portfolio.portfolioId] ?? []
    const assets = portfolio.assets.map((asset) => {
      const price = lastPrice(asset.symbol)
      const portfolioDigits = currencyFractionDigits(portfolio.currency)
      const assetDigits = currencyFractionDigits(asset.symbol)
      const priceMinor = price
        ? price.value * Math.pow(10, portfolioDigits - assetDigits)
        : null
      const valuationMinor =
        priceMinor === null ? 0 : Math.round(asset.quantityMinor * priceMinor)
      const buys = trades.filter(
        (trade) => trade.assetSymbol === asset.symbol && trade.type === 'BUY',
      )
      const sells = trades.filter(
        (trade) => trade.assetSymbol === asset.symbol && trade.type === 'SELL',
      )
      const transfers = trades.filter(
        (trade) =>
          trade.assetSymbol === asset.symbol &&
          (trade.type === 'TRANSFER_IN' || trade.type === 'TRANSFER_OUT'),
      )
      const bought = buys.reduce(
        (sum, trade) => sum + trade.principalMinor + (trade.feeMinor ?? 0),
        0,
      )
      const boughtQuantity = buys.reduce((sum, trade) => sum + trade.quantityMinor, 0)
      const soldQuantity = sells.reduce((sum, trade) => sum + trade.quantityMinor, 0)
      const soldCost =
        boughtQuantity > 0 ? Math.round((bought / boughtQuantity) * soldQuantity) : 0
      const costKnown = !unknownCost && transfers.every((trade) => trade.type !== 'TRANSFER_IN') && boughtQuantity > 0
      const costMinor = costKnown ? Math.max(0, bought - soldCost) : null
      return {
        symbol: asset.symbol,
        label: asset.label,
        fractionDigits: asset.fractionDigits,
        quantityMinor: asset.quantityMinor,
        priceMinor,
        lastPriceDate: price?.date ?? null,
        valuationMinor,
        costKnown,
        costMinor,
        resultMinor: costMinor === null ? null : valuationMinor - costMinor,
      }
    })
    const costKnown = assets.every((asset) => asset.costKnown)
    const costMinor = costKnown
      ? assets.reduce((sum, asset) => sum + (asset.costMinor ?? 0), 0)
      : null
    const assetValuationMinor = assets.reduce(
      (sum, asset) => sum + asset.valuationMinor,
      0,
    )
    const valuationMinor = assetValuationMinor + portfolio.cashMinor
    const lastValuationDate =
      assets.map((asset) => asset.lastPriceDate).filter(Boolean).sort().at(-1) ?? null
    return {
      id: portfolio.portfolioId,
      label: portfolio.label,
      currency: portfolio.currency,
      fractionDigits: portfolio.fractionDigits,
      cashMinor: portfolio.cashMinor,
      valuationMinor,
      costKnown,
      costMinor,
      // Cash is part of the portfolio value but not of the purchase cost, so
      // it must not turn into an investment result.
      resultMinor: costMinor === null ? null : assetValuationMinor - costMinor,
      lastValuationDate,
      assets,
    }
  })
  const totals = [...new Set(portfolios.map((portfolio) => portfolio.currency))].map(
    (currency) => {
      const matching = portfolios.filter((portfolio) => portfolio.currency === currency)
      const costKnown = matching.every((portfolio) => portfolio.costKnown)
      const costMinor = costKnown
        ? matching.reduce((sum, portfolio) => sum + (portfolio.costMinor ?? 0), 0)
        : null
      const valuationMinor = matching.reduce(
        (sum, portfolio) => sum + portfolio.valuationMinor,
        0,
      )
      return {
        currency,
        fractionDigits: currencyFractionDigits(currency),
        valuationMinor,
        costKnown,
        costMinor,
        resultMinor: costKnown
          ? matching.reduce((sum, portfolio) => sum + (portfolio.resultMinor ?? 0), 0)
          : null,
      }
    },
  )
  return { homeCurrency: 'EUR', portfolios, totals }
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', `http://localhost:${port}`)
    const path = decodeURIComponent(url.pathname)
    if (request.method === 'GET' && path.startsWith('/app')) {
      for (const flag of Object.keys(qaFlags)) {
        if (url.searchParams.get(flag) === '1') qaFlags[flag] = true
      }
    }
    const isSession = path === '/api/v1/session'

    if (isSession && request.method === 'POST') {
      await readJson(request)
      response.writeHead(204, {
        'Set-Cookie': 'myexpenses_session=mock; Path=/; HttpOnly; SameSite=Strict',
        'Cache-Control': 'no-store',
      })
      return response.end()
    }
    if (isSession && request.method === 'DELETE') {
      response.writeHead(204, {
        'Set-Cookie': 'myexpenses_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict',
        'Cache-Control': 'no-store',
      })
      return response.end()
    }
    if (path.startsWith('/api/v1/') && path !== '/api/v1/session') {
      const cookie = request.headers.cookie ?? ''
      if (!cookie.includes('myexpenses_session=mock')) {
        return sendJson(response, 401, {
          error: 'unauthorized',
          message: 'Sign in required',
        })
      }
    }

    if (path === '/app' || path === '/app/') {
      seedUiPreferencesFromQuery(url)
      return serveAppIndex(response)
    }

    if (path.startsWith('/app/')) {
      const file = join(webapp, path.slice('/app/'.length))
      if (existsSync(file)) {
        return send(response, 200, readFileSync(file), mime[extname(file)] ?? 'application/octet-stream')
      }
      seedUiPreferencesFromQuery(url)
      return serveAppIndex(response)
    }

    if (path === '/favicon.ico') {
      return send(response, 200, readFileSync(favicon), 'image/x-icon')
    }

    if (path === '/api/v1/meta') return send(response, 200, JSON.stringify(meta))
    if (path === '/api/v1/ui-preferences') {
      if (request.method === 'GET') return sendJson(response, 200, uiPreferences)
      if (request.method === 'PUT') {
        const body = await readJson(request)
        const fields = validateUiPreferences(body)
        if (Object.keys(fields).length > 0) {
          return sendJson(response, 422, {
            error: 'validation_failed',
            message: 'Invalid preferences',
            fields,
          })
        }
        const next = { ...uiPreferences }
        for (const field of UI_PREFERENCE_FIELDS) {
          if (body[field] !== undefined && body[field] !== null) next[field] = body[field]
        }
        uiPreferences = next
        return sendJson(response, 200, uiPreferences)
      }
      return sendJson(response, 405, { error: 'method_not_allowed', message: 'Method not allowed' })
    }
    if (path === '/api/v1/account-types') {
      return sendJson(response, 200, [
        { id: 1, name: 'CASH', isAsset: true, supportsReconciliation: false },
        { id: 2, name: 'BANK', isAsset: true, supportsReconciliation: true },
        { id: 4, name: 'ASSET', isAsset: true, supportsReconciliation: false },
        { id: 6, name: 'INVESTMENT', isAsset: true, supportsReconciliation: false },
      ])
    }
    if (path === '/api/v1/portfolios' && request.method === 'POST') {
      const body = await readJson(request)
      if (!body.label || !body.type || !body.currency) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'label, type and currency are required',
        })
      }
      const portfolioCurrency = currencies.find((entry) => entry.code === body.currency)
      if (!portfolioCurrency || portfolioCurrency.commodityType !== 'FIAT') {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'A portfolio needs a fiat currency',
        })
      }
      if (
        body.currency !== meta.homeCurrency &&
        !body.dynamicExchangeRates &&
        !(Number(body.exchangeRate) > 0)
      ) {
        return sendJson(response, 422, {
          error: 'missing_exchangeRate',
          message: 'A fixed exchange rate above zero is required for a foreign currency',
        })
      }
      if ((request.headers.cookie ?? '').includes('mock_portfolio_limit=1')) {
        return sendJson(response, 409, {
          error: 'portfolio_limit_reached',
          message: 'A licence is needed for more than one portfolio',
        })
      }
      const typeName = { 1: 'CASH', 2: 'BANK', 4: 'ASSET', 6: 'INVESTMENT' }[Number(body.type)] ?? 'BANK'
      const portfolio = {
        id: nextAccountId++,
        label: body.label,
        type: String(body.type),
        typeName,
        currency: body.currency,
        fractionDigits: currencyFractionDigits(body.currency),
        openingBalanceMinor: 0,
        currentBalanceMinor: 0,
        totalMinor: 0,
        incomeMinor: 0,
        expensesMinor: 0,
        excludeFromTotals: false,
        sealed: false,
        color: body.color ?? 0,
        parentId: null,
        portfolioRole: 'CONTAINER',
        dynamicExchangeRates: body.dynamicExchangeRates ?? false,
        valuationMinor: 0,
      }
      accounts.push(portfolio)
      portfolioAssets[portfolio.id] = {
        portfolioId: portfolio.id,
        label: portfolio.label,
        currency: portfolio.currency,
        fractionDigits: portfolio.fractionDigits,
        cashAccountId: null,
        cashMinor: 0,
        valuationMinor: 0,
        assets: [],
      }
      portfolioTradesByPortfolio[portfolio.id] = []
      return sendJson(response, 201, portfolio, {
        Location: `/api/v1/accounts/${portfolio.id}`,
      })
    }
    const portfolioMatch = path.match(/^\/api\/v1\/portfolios\/(\d+)$/)
    if (portfolioMatch && request.method === 'PUT') {
      const portfolio = accounts.find(
        (item) => item.id === Number(portfolioMatch[1]) && item.portfolioRole === 'CONTAINER',
      )
      if (!portfolio) {
        return sendJson(response, 404, {
          error: 'portfolio_not_found',
          message: 'Portfolio not found',
        })
      }
      const body = await readJson(request)
      if (body.label) portfolio.label = body.label
      if (body.color !== undefined) portfolio.color = body.color
      if (body.dynamicExchangeRates !== undefined) {
        portfolio.dynamicExchangeRates = body.dynamicExchangeRates
      }
      return sendJson(response, 200, portfolio)
    }
    const assetsMatch = path.match(/^\/api\/v1\/portfolios\/(\d+)\/assets$/)
    if (assetsMatch) {
      const assets = portfolioAssets[Number(assetsMatch[1])]
      if (!assets) {
        return sendJson(response, 404, {
          error: 'portfolio_not_found',
          message: 'Portfolio not found',
        })
      }
      return sendJson(response, 200, assets)
    }
    const tradesMatch = path.match(/^\/api\/v1\/portfolios\/(\d+)\/trades$/)
    if (tradesMatch && request.method === 'POST') {
      const portfolioId = Number(tradesMatch[1])
      const tradeAssets = portfolioAssets[portfolioId]
      if (!tradeAssets) {
        return sendJson(response, 404, {
          error: 'portfolio_not_found',
          message: 'Portfolio not found',
        })
      }
      const body = await readJson(request)
      if (!body.type || !body.date) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'type and date are required',
        })
      }
      if (
        (body.type === 'DEPOSIT' || body.type === 'WITHDRAW') &&
        body.fundingSource === 'PORTFOLIO'
      ) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'Deposits and withdrawals cannot be funded by the portfolio cash',
        })
      }
      const quantity = Number(String(body.quantity).replace(',', '.'))
      const price = body.type === 'DEPOSIT' || body.type === 'WITHDRAW'
        ? 1
        : Number(String(body.price).replace(',', '.'))
      if (!(quantity > 0)) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'Quantity must be positive',
        })
      }
      const assetSymbol =
        body.type === 'DEPOSIT' || body.type === 'WITHDRAW'
          ? tradeAssets.currency
          : String(body.assetSymbol).toUpperCase()
      const assetFd = currencyFractionDigits(assetSymbol)
      const isCashMovement = body.type === 'DEPOSIT' || body.type === 'WITHDRAW'
      if (
        !isCashMovement &&
        !currencies.some(
          (entry) => entry.code === assetSymbol && entry.commodityType !== 'FIAT',
        )
      ) {
        return sendJson(response, 422, {
          error: 'unknown_asset',
          message: 'The asset is not defined in the app',
        })
      }
      const isBuySell = body.type === 'BUY' || body.type === 'SELL'
      if (isCashMovement || (isBuySell && body.fundingSource === 'PORTFOLIO')) {
        ensureCashAccount(portfolioId)
      }
      if (
        tradeAssets.assets.every((asset) => asset.symbol !== assetSymbol) &&
        assetSymbol !== tradeAssets.currency
      ) {
        tradeAssets.assets.push({
          id: nextAccountId++,
          label: assetSymbol,
          symbol: assetSymbol,
          fractionDigits: assetFd,
          quantityMinor: 0,
          priceMinor: null,
          valuationMinor: 0,
        })
      }
      const trade = {
        id: nextId++,
        type: body.type,
        accountId: portfolioId,
        currency: tradeAssets.currency,
        date: body.date,
        time: body.time ?? null,
        comment: body.comment ?? '',
        assetSymbol,
        fractionDigits: assetFd,
        quantityMinor: Math.round(quantity * Math.pow(10, assetFd)),
        price: String(price),
        principalMinor: Math.round(quantity * price * Math.pow(10, tradeAssets.fractionDigits)),
        feeMinor: body.feeMinor ? Number(body.feeMinor) : null,
        peerAccountId:
          body.fundingSource === 'PORTFOLIO' && isBuySell
            ? tradeAssets.cashAccountId
            : body.peerAccountId ?? null,
        peerAccountLabel: (() => {
          const peer =
            body.fundingSource === 'PORTFOLIO' && isBuySell
              ? tradeAssets.cashAccountId
              : body.peerAccountId ?? null
          return peer === null ? null : accountFor(Number(peer)).label
        })(),
      }
      portfolioTradesByPortfolio[portfolioId].push(trade)
      portfolioTradesByPortfolio[portfolioId].sort((left, right) =>
        right.date.localeCompare(left.date),
      )
      applyTradeEffect(portfolioId, trade, 1)
      return sendJson(response, 201, trade, {
        Location: `/api/v1/portfolios/${portfolioId}/trades/${trade.id}`,
      })
    }
    if (tradesMatch && request.method === 'GET') {
      const portfolioId = Number(tradesMatch[1])
      if (!portfolioTradesByPortfolio[portfolioId]) {
        return sendJson(response, 404, {
          error: 'portfolio_not_found',
          message: 'Portfolio not found',
        })
      }
      const limit = Number(url.searchParams.get('limit') ?? 50)
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const rows = portfolioTradesByPortfolio[portfolioId]
      return sendJson(response, 200, {
        items: rows.slice(offset, offset + limit),
        total: rows.length,
        limit,
        offset,
      })
    }
    const tradeMatch = path.match(/^\/api\/v1\/portfolios\/(\d+)\/trades\/(\d+)$/)
    if (tradeMatch) {
      const portfolioId = Number(tradeMatch[1])
      const rows = portfolioTradesByPortfolio[portfolioId] ?? []
      const index = rows.findIndex((item) => item.id === Number(tradeMatch[2]))
      const trade = index >= 0 ? rows[index] : null
      if (!trade) {
        return sendJson(response, 404, { error: 'trade_not_found', message: 'Trade not found' })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        const quantity = Number(String(body.quantity).replace(',', '.'))
        if (!(quantity > 0)) {
          return sendJson(response, 422, {
            error: 'validation_failed',
            message: 'Quantity must be positive',
          })
        }
        const price =
          body.type === 'DEPOSIT' || body.type === 'WITHDRAW'
            ? 1
            : Number(String(body.price).replace(',', '.'))
        const previous = rows[index]
        const nextType = body.type ?? trade.type
        const kindOf = (value) =>
          value === 'BUY' || value === 'SELL'
            ? 'ASSET'
            : value === 'DEPOSIT' || value === 'WITHDRAW'
              ? 'CASH'
              : 'TRANSFER'
        if (kindOf(nextType) !== kindOf(trade.type)) {
          return sendJson(response, 422, {
            error: 'unsupported_trade_change',
            message: 'Changing the kind of an operation is not supported',
          })
        }
        const nextAssetSymbol = body.assetSymbol
          ? String(body.assetSymbol).toUpperCase()
          : trade.assetSymbol
        const assetFd = currencyFractionDigits(nextAssetSymbol)
        const funding = body.fundingSource
        const isBuySell = nextType === 'BUY' || nextType === 'SELL'
        const isCashMovement = nextType === 'DEPOSIT' || nextType === 'WITHDRAW'
        if (
          !isCashMovement &&
          !currencies.some(
            (entry) => entry.code === nextAssetSymbol && entry.commodityType !== 'FIAT',
          )
        ) {
          return sendJson(response, 422, {
            error: 'unknown_asset',
            message: 'The asset is not defined in the app',
          })
        }
        if (isCashMovement || (isBuySell && funding === 'PORTFOLIO')) {
          ensureCashAccount(portfolioId)
        }
        // The counterpart depends on the funding, not on what the form kept:
        // portfolio cash for a cash-funded buy, the account for bank funding,
        // the target portfolio for a transfer, nothing for external funding.
        const peerAccountId =
          funding === 'PORTFOLIO' && isBuySell
            ? portfolioAssets[portfolioId].cashAccountId
            : funding === 'ACCOUNT' || nextType.startsWith('TRANSFER')
              ? body.peerAccountId ?? null
              : null
        const updated = {
          ...trade,
          type: nextType,
          date: body.date ?? trade.date,
          time: body.time ?? null,
          comment: body.comment ?? trade.comment,
          assetSymbol: nextAssetSymbol,
          fractionDigits: assetFd,
          quantityMinor: Math.round(quantity * Math.pow(10, assetFd)),
          price: String(price),
          principalMinor: Math.round(
            quantity * price * Math.pow(10, portfolioAssets[portfolioId].fractionDigits),
          ),
          feeMinor: body.feeMinor ?? trade.feeMinor,
          peerAccountId,
          peerAccountLabel:
            peerAccountId === null ? null : accountFor(Number(peerAccountId)).label,
        }
        rows[index] = updated
        // Sorting may move the row: keep the reference, a changing date must
        // not make the revert/apply hit another operation.
        rows.sort((left, right) => right.date.localeCompare(left.date))
        applyTradeEffect(portfolioId, previous, -1)
        applyTradeEffect(portfolioId, updated, 1)
        return sendJson(response, 200, updated)
      }
      if (request.method === 'DELETE') {
        rows.splice(index, 1)
        applyTradeEffect(portfolioId, trade, -1)
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
      return sendJson(response, 200, trade)
    }
    if (path === '/api/v1/accounts' && request.method === 'POST') {
      const body = await readJson(request)
      if (!body.label || !body.type || !body.currency) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'label, type and currency are required',
        })
      }
      const typeName = { 1: 'CASH', 2: 'BANK', 4: 'ASSET' }[Number(body.type)] ?? 'BANK'
      const account = {
        id: nextAccountId++,
        label: body.label,
        type: String(body.type),
        typeName,
        currency: body.currency,
        fractionDigits: 2,
        openingBalanceMinor: body.openingBalanceMinor ?? 0,
        currentBalanceMinor: body.openingBalanceMinor ?? 0,
        totalMinor: body.openingBalanceMinor ?? 0,
        incomeMinor: 0,
        expensesMinor: 0,
        excludeFromTotals: body.excludeFromTotals ?? false,
        sealed: false,
        color: body.color ?? 0,
        parentId: null,
        portfolioRole: 'NONE',
        dynamicExchangeRates: false,
        valuationMinor: null,
      }
      accounts.push(account)
      return sendJson(response, 201, account, { Location: `/api/v1/accounts/${account.id}` })
    }
    const accountMatch = path.match(/^\/api\/v1\/accounts\/(\d+)$/)
    if (accountMatch) {
      const account = accounts.find((item) => item.id === Number(accountMatch[1]))
      if (!account) {
        return sendJson(response, 404, { error: 'account_not_found', message: 'Account not found' })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        account.label = body.label ?? account.label
        if (body.openingBalanceMinor !== undefined) {
          account.openingBalanceMinor = body.openingBalanceMinor
          account.currentBalanceMinor = body.openingBalanceMinor
        }
        if (body.excludeFromTotals !== undefined) account.excludeFromTotals = body.excludeFromTotals
        if (body.color !== undefined) account.color = body.color
        return sendJson(response, 200, account)
      }
      if (request.method === 'DELETE') {
        const index = accounts.findIndex((item) => item.id === account.id)
        accounts.splice(index, 1)
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
      return sendJson(response, 200, account)
    }
    if (path === '/api/v1/accounts') return send(response, 200, JSON.stringify(accounts))
    if (path === '/api/v1/categories' && request.method === 'GET') {
      return send(response, 200, JSON.stringify(categories))
    }
    if (path === '/api/v1/methods' && request.method === 'POST') {
      const body = await readJson(request)
      if (!body.label) {
        return sendJson(response, 422, { error: 'validation_failed', message: 'label is required' })
      }
      const method = {
        id: nextDataId++,
        label: body.label,
        isNumbered: body.isNumbered ?? false,
        type: body.type ?? 0,
        accountTypes: body.accountTypes ?? [],
      }
      methods.push(method)
      return sendJson(response, 201, method, { Location: `/api/v1/methods/${method.id}` })
    }
    if (path === '/api/v1/tags' && request.method === 'POST') {
      const body = await readJson(request)
      if (!body.label) {
        return sendJson(response, 422, { error: 'validation_failed', message: 'label is required' })
      }
      const tag = { id: nextDataId++, label: body.label, color: null }
      tags.push(tag)
      return sendJson(response, 201, tag, { Location: `/api/v1/tags/${tag.id}` })
    }
    if (path === '/api/v1/currencies' && request.method === 'GET') {
      const withPrices = currencies.map((currency) => ({
        ...currency,
        priceMinor:
          prices
            .filter((price) => price.commodity === currency.code)
            .sort((left, right) => right.date.localeCompare(left.date))[0]
            ?.value ?? null,
      }))
      return sendJson(response, 200, withPrices)
    }
    if (path === '/api/v1/currencies' && request.method === 'POST') {
      const body = await readJson(request)
      if (!body.code) {
        return sendJson(response, 422, { error: 'validation_failed', message: 'code is required' })
      }
      if (currencies.some((currency) => currency.code === body.code)) {
        return sendJson(response, 409, {
          error: 'currency_already_defined',
          message: 'The currency is already defined',
        })
      }
      const currency = {
        code: String(body.code).toUpperCase(),
        label: body.label ?? null,
        symbol: body.symbol ?? String(body.code).toUpperCase(),
        fractionDigits: body.fractionDigits ?? 2,
        commodityType: body.commodityType ?? 'FIAT',
      }
      currencies.push(currency)
      return sendJson(response, 201, { ...currency, priceMinor: null }, {
        Location: `/api/v1/currencies/${currency.code}`,
      })
    }
    const currencyMatch = path.match(/^\/api\/v1\/currencies\/([^/]+)$/)
    if (currencyMatch) {
      const currency = currencies.find((entry) => entry.code === currencyMatch[1])
      if (!currency) {
        return sendJson(response, 404, {
          error: 'currency_not_found',
          message: 'Currency not found',
        })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        if (body.symbol) currency.symbol = body.symbol
        if (body.label !== undefined) currency.label = body.label
        if (body.fractionDigits !== undefined) currency.fractionDigits = body.fractionDigits
        if (body.commodityType) currency.commodityType = body.commodityType
        return sendJson(response, 200, { ...currency, priceMinor: null })
      }
      if (request.method === 'DELETE') {
        const used =
          accounts.some((account) => account.currency === currency.code) ||
          transactions.some((item) => item.currency === currency.code)
        if (used) {
          return sendJson(response, 409, {
            error: 'currency_still_used',
            message: 'The currency is still used by an account or a transaction',
          })
        }
        currencies.splice(currencies.indexOf(currency), 1)
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
      return sendJson(response, 200, { ...currency, priceMinor: null })
    }
    if (path === '/api/v1/prices' && request.method === 'GET') {
      const commodity = (url.searchParams.get('commodity') ?? '').toUpperCase()
      return sendJson(
        response,
        200,
        prices
          .filter((price) => price.commodity === commodity)
          .sort((left, right) => right.date.localeCompare(left.date)),
      )
    }
    if (path === '/api/v1/prices' && request.method === 'POST') {
      const body = await readJson(request)
      if (!body.commodity || !body.date || !(Number(body.value) > 0)) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'commodity, date and a positive value are required',
        })
      }
      const commodity = String(body.commodity).toUpperCase()
      prices = prices.filter(
        (price) => !(price.commodity === commodity && price.date === body.date && price.source === 'USER'),
      )
      const price = {
        commodity,
        currency: meta.homeCurrency,
        date: body.date,
        value: Number(body.value),
        source: 'USER',
      }
      prices.push(price)
      return sendJson(response, 201, price)
    }
    const priceMatch = path.match(/^\/api\/v1\/prices\/([^/]+)\/(\d{4}-\d{2}-\d{2})$/)
    if (priceMatch) {
      const commodity = priceMatch[1].toUpperCase()
      const date = priceMatch[2]
      if (request.method === 'PUT') {
        const body = await readJson(request)
        const existing = prices.find(
          (price) => price.commodity === commodity && price.date === date && price.source === 'USER',
        )
        if (!existing) {
          return sendJson(response, 404, { error: 'price_not_found', message: 'Price not found' })
        }
        existing.value = Number(body.value ?? existing.value)
        return sendJson(response, 200, existing)
      }
      if (request.method === 'DELETE') {
        const before = prices.length
        prices = prices.filter(
          (price) => !(price.commodity === commodity && price.date === date && price.source === 'USER'),
        )
        if (prices.length === before) {
          return sendJson(response, 404, { error: 'price_not_found', message: 'Price not found' })
        }
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
    }
    const categoryMatch = path.match(/^\/api\/v1\/categories\/(\d+)$/)
    if (categoryMatch) {
      const category = categories.find((entry) => entry.id === Number(categoryMatch[1]))
      if (!category) {
        return sendJson(response, 404, {
          error: 'category_not_found',
          message: 'Category not found',
        })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        if (body.label) category.label = body.label
        if (body.color !== undefined) category.color = body.color
        if (body.type !== undefined) category.type = body.type
        return sendJson(response, 200, category)
      }
      if (request.method === 'DELETE') {
        const remapTo = url.searchParams.get('remapTo')
        const branch = [category.id]
        for (let index = 0; index < branch.length; index += 1) {
          categories
            .filter((entry) => entry.parentId === branch[index])
            .forEach((child) => branch.push(child.id))
        }
        const inUse = transactions.some(
          (item) =>
            branch.includes(item.category?.id) ||
            transactionSplitParts(item).some((part) =>
              branch.includes(part.category?.id),
            ),
        )
        if (inUse && !remapTo) {
          return sendJson(response, 409, {
            error: 'category_in_use',
            message: 'The category has movements; choose a category to move them to',
          })
        }
        if (inUse && branch.includes(Number(remapTo))) {
          return sendJson(response, 422, {
            error: 'invalid_remapTo',
            message: 'Movements cannot be moved into the category being deleted',
          })
        }
        if (inUse) {
          for (const item of transactions) {
            if (branch.includes(item.category?.id)) {
              item.category = categoryRef(Number(remapTo))
            }
            for (const part of transactionSplitParts(item)) {
              if (branch.includes(part.category?.id)) {
                part.category = categoryRef(Number(remapTo))
              }
            }
          }
        }
        categories.splice(categories.indexOf(category), 1)
        for (let index = categories.length - 1; index >= 0; index -= 1) {
          if (branch.includes(categories[index].id)) categories.splice(index, 1)
        }
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
    }
    const methodMatch = path.match(/^\/api\/v1\/methods\/(\d+)$/)
    if (methodMatch) {
      const method = methods.find((entry) => entry.id === Number(methodMatch[1]))
      if (!method) {
        return sendJson(response, 404, { error: 'method_not_found', message: 'Method not found' })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        if (body.label) method.label = body.label
        if (body.type !== undefined) method.type = body.type
        if (body.isNumbered !== undefined) method.isNumbered = body.isNumbered
        if (body.accountTypes !== undefined) method.accountTypes = body.accountTypes
        return sendJson(response, 200, method)
      }
      if (request.method === 'DELETE') {
        methods.splice(methods.indexOf(method), 1)
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
    }
    const tagMatch = path.match(/^\/api\/v1\/tags\/(\d+)$/)
    if (tagMatch) {
      const tag = tags.find((entry) => entry.id === Number(tagMatch[1]))
      if (!tag) {
        return sendJson(response, 404, { error: 'tag_not_found', message: 'Tag not found' })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        if (body.label) tag.label = body.label
        return sendJson(response, 200, tag)
      }
      if (request.method === 'DELETE') {
        tags.splice(tags.indexOf(tag), 1)
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
    }
    const categoryPost = path === '/api/v1/categories' && request.method === 'POST'
    if (categoryPost) {
      const body = await readJson(request)
      if (!body.label) {
        return sendJson(response, 422, { error: 'validation_failed', message: 'label is required' })
      }
      const parent = body.parentId
        ? categories.find((entry) => entry.id === Number(body.parentId))
        : null
      const category = {
        id: nextDataId++,
        parentId: parent ? parent.id : null,
        label: body.label,
        level: parent ? (parent.level ?? 0) + 1 : 0,
        color: body.color ?? null,
        type: parent ? parent.type : body.type ?? 1,
      }
      categories.push(category)
      return sendJson(response, 201, category, {
        Location: `/api/v1/categories/${category.id}`,
      })
    }
    if (path === '/api/v1/tags' && request.method === 'GET') {
      return send(response, 200, JSON.stringify(tags))
    }
    if (path === '/api/v1/methods' && request.method === 'GET') {
      return send(response, 200, JSON.stringify(methods))
    }
    if (path === '/api/v1/categories' && request.method === 'GET') {
      return send(response, 200, JSON.stringify(categories))
    }
    if (path === '/api/v1/payees' && request.method === 'GET') {
      return send(response, 200, JSON.stringify(payees))
    }
    if (path === '/api/v1/payees' && request.method === 'POST') {
      // Find or create by trimmed exact name, like the app's requireParty.
      const body = await readJson(request)
      const name = String(body.name ?? '').trim()
      if (!name) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'Missing name',
          fields: { name: 'Required' },
        })
      }
      const existing = payees.find((payee) => payee.name === name)
      if (existing) return sendJson(response, 200, existing)
      const created = { id: Math.max(...payees.map((payee) => payee.id)) + 1, name }
      payees.push(created)
      return sendJson(response, 201, created, { Location: `/api/v1/payees/${created.id}` })
    }
    if (path === '/api/v1/tags') return send(response, 200, JSON.stringify(tags))
    if (path === '/api/v1/methods') return send(response, 200, JSON.stringify(methods))

    const duplicateMatch = path.match(/^\/api\/v1\/budgets\/(\d+)\/duplicate$/)
    if (duplicateMatch) {
      const original = budgets.find((item) => item.id === Number(duplicateMatch[1]))
      if (!original) {
        return sendJson(response, 404, { error: 'budget_not_found', message: 'Budget not found' })
      }
      const copy = {
        ...original,
        id: nextBudgetId++,
        title: `${original.title} (copy)`,
        isDefault: false,
        uuid: `budget-${nextBudgetId}`,
        allocationMinor: original.allocationMinor ?? 0,
      }
      budgets.push(copy)
      budgetProgresses[copy.id] = {
        allocated: copy.allocationMinor ?? 0,
        spent: 0,
      }
      return sendJson(response, 201, copy, {
        Location: `/api/v1/budgets/${copy.id}`,
      })
    }

    const historyMatch = path.match(/^\/api\/v1\/budgets\/(\d+)\/history$/)
    if (historyMatch) {
      const id = Number(historyMatch[1])
      const values = budgetProgresses[id]
      if (!values) {
        return sendJson(response, 404, { error: 'budget_not_found', message: 'Budget not found' })
      }
      const count = Math.min(Math.max(Number(url.searchParams.get('months')) || 12, 1), 24)
      const points = []
      for (let offset = count - 1; offset >= 0; offset -= 1) {
        const date = new Date(year, month - 1 - offset, 1)
        const allocated = values.allocated
        const spent =
          offset === 0
            ? values.spent
            : Math.round(allocated * (0.55 + ((offset * 7) % 35) / 100))
        points.push({
          periodYear: date.getFullYear(),
          periodSecond: date.getMonth(),
          periodDescription: new Intl.DateTimeFormat('en-GB', {
            month: 'long',
            year: 'numeric',
          }).format(date),
          allocatedMinor: allocated,
          spentMinor: spent,
          remainingMinor: allocated - spent,
        })
      }
      return sendJson(response, 200, points)
    }

    const breakdownMatch = path.match(/^\/api\/v1\/budgets\/(\d+)\/breakdown$/)
    if (breakdownMatch) {
      const id = Number(breakdownMatch[1])
      const budget = budgets.find((item) => item.id === id)
      const values = budgetProgresses[id]
      if (!budget || !values) {
        return sendJson(response, 404, { error: 'budget_not_found', message: 'Budget not found' })
      }
      const fromParam = url.searchParams.get('from')
      const toParam = url.searchParams.get('to')
      if ((fromParam === null) !== (toParam === null)) {
        return sendJson(response, 400, {
          error: 'invalid_range',
          message: 'from and to must be sent together',
        })
      }
      if (fromParam !== null && toParam !== null) {
        if (fromParam > toParam) {
          return sendJson(response, 400, {
            error: 'invalid_range',
            message: 'from must be on or before to',
          })
        }
        const range = budgetRangeData(budget, fromParam, toParam)
        return sendJson(response, 200, {
          budgetId: budget.id,
          accountId: budget.accountId,
          title: budget.title,
          currency: budget.currency,
          fractionDigits: budget.fractionDigits,
          grouping: budget.grouping,
          periodYear: null,
          periodSecond: null,
          periodDescription: `${fromParam} – ${toParam}`,
          periodStart: fromParam,
          periodEnd: toParam,
          totalAllocatedMinor: 0,
          totalSpentMinor: range.totalSpentMinor,
          operationCount: range.operationCount,
          categories: range.categories,
        })
      }
      const qYear = Number(url.searchParams.get('year')) || year
      const rawSecond = url.searchParams.get('second')
      const qSecond = rawSecond === null ? month - 1 : Number(rawSecond)
      const qMonthNumber = qSecond + 1
      const override = (values.periodAllocated ?? {})[`${qYear}-${qSecond}`] ?? null
      const periodStart = `${qYear}-${pad(qMonthNumber)}-01`
      const periodEnd = `${qYear}-${pad(qMonthNumber)}-${pad(
        new Date(qYear, qMonthNumber, 0).getDate(),
      )}`
      const periodCount = budgetRangeData(budget, periodStart, periodEnd).operationCount
      return sendJson(response, 200, {
        budgetId: budget.id,
        accountId: budget.accountId,
        title: budget.title,
        currency: budget.currency,
        fractionDigits: budget.fractionDigits,
        grouping: budget.grouping,
        periodYear: qYear,
        periodSecond: qSecond,
        periodDescription: new Intl.DateTimeFormat('en-GB', {
          month: 'long',
          year: 'numeric',
        }).format(new Date(qYear, qSecond, 1)),
        periodStart,
        periodEnd,
        totalAllocatedMinor: override ?? values.allocated,
        totalSpentMinor: values.spent,
        operationCount: periodCount,
        categories: budgetBreakdowns[id] ?? [],
      })
    }

    const allocationMatch = path.match(/^\/api\/v1\/budgets\/(\d+)\/allocations$/)
    if (allocationMatch) {
      const id = Number(allocationMatch[1])
      if (!budgets.some((item) => item.id === id)) {
        return sendJson(response, 404, { error: 'budget_not_found', message: 'Budget not found' })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        const rows = budgetAllocations[id] ?? []
        for (const allocation of body.allocations ?? []) {
          const row = rows.find((item) => item.categoryId === allocation.categoryId)
          if (row) row.allocatedMinor = allocation.amountMinor
          else {
            rows.push({
              categoryId: allocation.categoryId,
              label: `Category ${allocation.categoryId}`,
              level: 1,
              parentId: null,
              allocatedMinor: allocation.amountMinor,
              spentMinor: 0,
              rolloverPreviousMinor: 0,
              rolloverNextMinor: 0,
            })
          }
        }
        for (const allocation of body.allocations ?? []) {
          if (allocation.categoryId !== 0) continue
          const overrides = (budgetProgresses[id].periodAllocated ??= {})
          const key = `${body.year}-${body.second}`
          if (allocation.amountMinor === null) delete overrides[key]
          else overrides[key] = allocation.amountMinor
        }
        for (const rollover of body.rollover ?? []) {
          const row = rows.find((item) => item.categoryId === rollover.categoryId)
          if (row) row.rolloverNextMinor = rollover.amountMinor
        }
        budgetAllocations[id] = rows
        return sendJson(response, 200, rows)
      }
      return sendJson(response, 200, budgetAllocations[id] ?? [])
    }

    if (path === '/api/v1/budgets' && request.method === 'GET') {
      return sendJson(response, 200, budgets)
    }
    if (path === '/api/v1/budgets' && request.method === 'POST') {
      const body = await readJson(request)
      const account = accounts.find((item) => item.id === body.accountId)
      if (!account || !body.title || !body.amountMinor || !body.grouping) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'accountId, title, grouping and amountMinor are required',
        })
      }
      if (!['DAY', 'WEEK', 'MONTH', 'YEAR', 'NONE'].includes(body.grouping)) {
        return sendJson(response, 422, { error: 'invalid_grouping', message: 'Invalid grouping' })
      }
      if (body.grouping === 'NONE' && (!body.start || !body.end)) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'One-time budgets need start and end',
        })
      }
      const budget = {
        id: nextBudgetId++,
        accountId: account.id,
        title: body.title,
        description: body.description ?? null,
        currency: account.currency,
        fractionDigits: account.fractionDigits,
        grouping: body.grouping,
        color: 0,
        start: body.grouping === 'NONE' ? body.start : null,
        end: body.grouping === 'NONE' ? body.end : null,
        accountName: account.label,
        isDefault: body.isDefault ?? false,
        uuid: `budget-${nextBudgetId}`,
        allocationMinor: body.amountMinor,
        criteria: body.criteria ?? null,
        criteriaUnsupported: false,
      }
      budgets.push(budget)
      budgetProgresses[budget.id] = { allocated: body.amountMinor, spent: 0 }
      return sendJson(response, 201, budget, {
        Location: `/api/v1/budgets/${budget.id}`,
      })
    }
    const budgetMatch = path.match(/^\/api\/v1\/budgets\/(\d+)$/)
    if (budgetMatch) {
      const budget = budgets.find((item) => item.id === Number(budgetMatch[1]))
      const values = budgetProgresses[budgetMatch[1]]
      if (!budget || !values) {
        return sendJson(response, 404, { error: 'budget_not_found', message: 'Budget not found' })
      }
      if (request.method === 'PUT') {
        const body = await readJson(request)
        if (body.grouping && body.grouping !== budget.grouping) {
          return sendJson(response, 422, {
            error: 'unsupported_grouping_change',
            message: 'Changing the period type is not supported',
          })
        }
        budget.title = body.title ?? budget.title
        budget.description = body.description ?? null
        budget.isDefault = body.isDefault ?? budget.isDefault
        if (body.criteria) {
          const empty = !['categoryIds', 'payeeIds', 'methodIds', 'tagIds', 'statuses'].some(
            (key) => (body.criteria[key] ?? []).length > 0,
          )
          budget.criteria = empty ? null : body.criteria
        }
        if (body.amountMinor !== undefined) {
          budget.allocationMinor = body.amountMinor
          values.allocated = body.amountMinor
        }
        return sendJson(response, 200, budget)
      }
      if (request.method === 'DELETE') {
        budgets.splice(budgets.indexOf(budget), 1)
        delete budgetProgresses[budget.id]
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
      const qYear = Number(url.searchParams.get('year')) || year
      // The API numbers months 0-11; `month` above is the UI's 1-12 value.
      const rawSecond = url.searchParams.get('second')
      const qSecond = rawSecond === null ? month - 1 : Number(rawSecond)
      const qMonthNumber = qSecond + 1
      const qMonthName = new Intl.DateTimeFormat('en-GB', {
        month: 'long',
        year: 'numeric',
      }).format(new Date(qYear, qSecond, 1))
      const qStart = `${qYear}-${pad(qMonthNumber)}-01`
      const qEnd = `${qYear}-${pad(qMonthNumber)}-${pad(new Date(qYear, qMonthNumber, 0).getDate())}`
      const qTotalDays = new Date(qYear, qMonthNumber, 0).getDate()
      const qIsCurrent = qYear === year && qSecond === month - 1
      const qIsPast = qYear < year || (qYear === year && qSecond < month - 1)
      const qCurrentDay = qIsCurrent ? now.getDate() : qIsPast ? qTotalDays + 1 : 0
      const override = (values.periodAllocated ?? {})[`${qYear}-${qSecond}`] ?? null
      const allocated = override ?? values.allocated
      // QA: force the first budget over its limit without touching the fixture.
      const spent =
        (url.searchParams.get('overBudget') === '1' || qaFlags.overBudget) &&
        budget.id === 1
          ? allocated + 5000
          : values.spent
      return sendJson(response, 200, {
        budgetId: budget.id,
        accountId: budget.accountId,
        title: budget.title,
        currency: budget.currency,
        fractionDigits: budget.fractionDigits,
        grouping: budget.grouping,
        periodYear: qYear,
        periodSecond: qSecond,
        periodStart: qStart,
        periodEnd: qEnd,
        periodDescription: qMonthName,
        allocatedMinor: allocated,
        spentMinor: spent,
        remainingMinor: allocated - spent,
        totalDays: qTotalDays,
        currentDay: qCurrentDay,
        periodAllocationMinor: override,
      })
    }

    if (path === '/api/v1/reports/transactions') {
      const from = url.searchParams.get('from') ?? ''
      const to = url.searchParams.get('to') ?? ''
      const by = url.searchParams.get('by') ?? 'category'
      const type = url.searchParams.get('type') ?? 'expense'
      const groupId = Number(url.searchParams.get('id') ?? 0)
      // No group: the movements of one account in the range, transfers
      // included (the Patrimonio drill-down), like the real API.
      if (!url.searchParams.has('by') && !url.searchParams.has('id')) {
        const accountRaw = url.searchParams.get('accountId')
        const accountId = Number(accountRaw)
        if (accountRaw === 'all' || !Number.isInteger(accountId) || accountId <= 0) {
          return sendJson(response, 400, {
            error: 'invalid_filter',
            message: 'accountId must be a specific account without by/id',
          })
        }
        const rangeType = url.searchParams.get('type') ?? 'both'
        const rangeMatches = (item) =>
          rangeType === 'both' ||
          (rangeType === 'income' ? item.amountMinor > 0 : item.amountMinor < 0)
        const limit = Number(url.searchParams.get('limit') ?? 100)
        const offset = Number(url.searchParams.get('offset') ?? 0)
        const rangeRows = transactions
          .filter(
            (item) =>
              item.accountId === accountId &&
              item.date >= from &&
              item.date <= to &&
              item.crStatus !== 'VOID' &&
              rangeMatches(item),
          )
          .map((item) => ({ ...item, splitParts: null }))
        return sendJson(response, 200, {
          items: rangeRows.slice(offset, offset + limit),
          total: rangeRows.length,
          limit,
          offset,
        })
      }
      const matchesType = (item) =>
        type === 'both' || (type === 'income' ? item.amountMinor > 0 : item.amountMinor < 0)
      const parents = transactions.filter(
        (item) =>
          item.date >= from &&
          item.date <= to &&
          !item.transferPeerId &&
          matchesType(item),
      )
      const rows = []
      for (const item of parents) {
        if (by === 'category' && item.kind === 'SPLIT') {
          for (const part of item.splitParts ?? splitParts) {
            if (part.category?.id !== groupId || !matchesType(part)) continue
            rows.push({
              ...item,
              id: part.id,
              kind: 'SIMPLE',
              amountMinor: part.amountMinor,
              payee: part.payee,
              category: part.category,
              tags: part.tags,
              comment: part.comment,
              method: part.method,
              splitParts: null,
            })
          }
          continue
        }
        const matches =
          by === 'category'
            ? item.category?.id === groupId
            : by === 'payee'
              ? (item.payee?.id ?? 0) === groupId
              : by === 'method'
                ? (item.method?.id ?? 0) === groupId
                : (item.tags ?? []).some((tag) => tag.id === groupId)
        if (matches) rows.push({ ...item, splitParts: null })
      }
      return sendJson(response, 200, {
        items: rows,
        total: rows.length,
        limit: 100,
        offset: 0,
      })
    }

    if (path === '/api/v1/reports/balance-series') {
      const ids = url.searchParams
        .getAll('accountIds')
        .flatMap((value) => value.split(','))
        .map(Number)
        .filter((value) => Number.isInteger(value) && value > 0)
      if (!ids.length) {
        return sendJson(response, 400, {
          error: 'missing_accountIds',
          message: "Query parameter 'accountIds' is required",
        })
      }
      const from = url.searchParams.get('from')
      const to = url.searchParams.get('to')
      if (!from || !to) {
        return sendJson(response, 400, {
          error: 'missing_from',
          message: 'from and to are required',
        })
      }
      const requested = (url.searchParams.get('granularity') ?? 'auto').toLowerCase()
      if (!['auto', 'day', 'week', 'month'].includes(requested)) {
        return sendJson(response, 400, {
          error: 'invalid_granularity',
          message: 'granularity must be auto, day, week or month',
        })
      }
      const selected = []
      for (const id of ids) {
        const account = accounts.find((item) => item.id === id)
        if (!account) {
          return sendJson(response, 404, {
            error: 'account_not_found',
            message: 'Account not found',
          })
        }
        selected.push(account)
      }
      const auto = autoGranularity(from, to)
      let granularity = requested === 'auto' ? auto : requested
      let granularityFallback = false
      if (
        requested !== 'auto' &&
        balanceBucketDates(from, to, granularity).length > 400
      ) {
        granularity = auto
        granularityFallback = true
      }
      const series = selected.map((account) =>
        balanceSeriesFor(account, from, to, granularity),
      )
      const totals = [...new Set(series.map((entry) => entry.currency))].map((currency) => {
        const matching = series.filter((entry) => entry.currency === currency)
        const points = new Map()
        const assets = new Map()
        const debts = new Map()
        for (const entry of matching) {
          for (const point of entry.series) {
            points.set(point.date, (points.get(point.date) ?? 0) + point.balanceMinor)
            if (point.balanceMinor >= 0) {
              assets.set(point.date, (assets.get(point.date) ?? 0) + point.balanceMinor)
              if (!debts.has(point.date)) debts.set(point.date, 0)
            } else {
              debts.set(point.date, (debts.get(point.date) ?? 0) - point.balanceMinor)
              if (!assets.has(point.date)) assets.set(point.date, 0)
            }
          }
        }
        return {
          currency,
          fractionDigits: matching[0].fractionDigits,
          startBalanceMinor: matching.reduce((sum, entry) => sum + entry.startBalanceMinor, 0),
          periodIncomeMinor: matching.reduce((sum, entry) => sum + entry.periodIncomeMinor, 0),
          periodExpensesMinor: matching.reduce((sum, entry) => sum + entry.periodExpensesMinor, 0),
          series: [...points.entries()].map(([date, balanceMinor]) => ({
            date,
            balanceMinor,
            assetsMinor: assets.get(date) ?? 0,
            debtsMinor: debts.get(date) ?? 0,
          })),
        }
      })
      if (url.searchParams.get('mixedCurrency') === '1' || qaFlags.mixedCurrency) {
        const usd = selected[0]
        totals.push({
          currency: 'USD',
          fractionDigits: 2,
          startBalanceMinor: 50000,
          periodIncomeMinor: 10000,
          periodExpensesMinor: -5000,
          series: series[0].series.map((point) => {
            const balanceMinor = Math.round(point.balanceMinor * 104) / 100 + 50000
            return {
              date: point.date,
              balanceMinor,
              assetsMinor: Math.max(balanceMinor, 0),
              debtsMinor: Math.max(-balanceMinor, 0),
            }
          }),
        })
        if (!series.some((entry) => entry.currency === 'USD')) {
          series.push({
            ...series[0],
            id: -1,
            label: usd.label + ' (USD)',
            currency: 'USD',
            startBalanceMinor: 50000,
            periodIncomeMinor: 10000,
            periodExpensesMinor: -5000,
            series: totals.at(-1).series,
          })
        }
      }
      if (url.searchParams.get('noHistory') === '1' || qaFlags.noHistory) {
        // The total series is what the default "Total" view draws, so it must
        // be shortened too; otherwise the empty-history QA state contradicts
        // its own summary.
        for (const entry of [...series, ...totals]) {
          entry.series = [entry.series[0]]
          entry.periodIncomeMinor = 0
          entry.periodExpensesMinor = 0
        }
      }
      return sendJson(response, 200, {
        from,
        to,
        granularity: granularity.toUpperCase(),
        granularityFallback,
        mixedCurrencies: totals.length > 1,
        currencies: totals.map((entry) => ({
          code: entry.currency,
          fractionDigits: entry.fractionDigits,
        })),
        accounts: series,
        totals,
      })
    }

    if (path === '/api/v1/reports/budget-variance') {
      const from = url.searchParams.get('from') ?? ''
      const to = url.searchParams.get('to') ?? ''
      const accountRaw = url.searchParams.get('accountId')
      const accountId =
        accountRaw === null || accountRaw === 'all' ? null : Number(accountRaw)
      const parseDay = (iso) => {
        const [y, m, d] = iso.split('-').map(Number)
        return new Date(Date.UTC(y, m - 1, d))
      }
      const formatDay = (date) => date.toISOString().slice(0, 10)
      // Complete calendar months inside the range; partial months never
      // prorate a budget (the real API follows the same rule).
      const completeMonths = []
      if (from && to && from <= to) {
        let cursor = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1, 1))
        if (formatDay(cursor) < from) cursor.setUTCMonth(cursor.getUTCMonth() + 1)
        while (true) {
          const monthStart = new Date(cursor)
          const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0))
          if (formatDay(monthEnd) > to) break
          completeMonths.push({ start: formatDay(monthStart), end: formatDay(monthEnd) })
          cursor.setUTCMonth(cursor.getUTCMonth() + 1)
        }
      }
      if (completeMonths.length === 0) return sendJson(response, 200, [])
      const multiplier = completeMonths.length
      const result = []
      for (const budget of budgets) {
        if (budget.grouping !== 'MONTH') continue
        if (accountId !== null && budget.accountId !== accountId) continue
        const progress = budgetProgresses[budget.id] ?? {
          allocated: budget.allocationMinor ?? 0,
          spent: 0,
        }
        const fixtureRows = budgetBreakdowns[budget.id] ?? []
        const leavesSpent = fixtureRows
          .filter((row) => !fixtureRows.some((other) => other.parentId === row.categoryId))
          .reduce((total, row) => total + row.spentMinor, 0)
        const spentTotal = progress.spent * multiplier
        result.push({
          budgetId: budget.id,
          title: budget.title,
          accountId: budget.accountId,
          currency: budget.currency,
          fractionDigits: budget.fractionDigits,
          grouping: budget.grouping,
          periodStart: completeMonths[0].start,
          periodEnd: completeMonths.at(-1).end,
          allocatedMinor: progress.allocated * multiplier,
          spentMinor: spentTotal,
          remainingMinor: (progress.allocated - progress.spent) * multiplier,
          unaccountedMinor: spentTotal - leavesSpent * multiplier,
          categories: fixtureRows.map((row) => ({
            categoryId: row.categoryId,
            label: row.label,
            level: row.level,
            parentId: row.parentId,
            allocatedMinor: row.allocatedMinor * multiplier,
            spentMinor: row.spentMinor * multiplier,
            varianceMinor:
              (row.allocatedMinor - row.spentMinor) * multiplier,
            share:
              spentTotal > 0
                ? Math.round((row.spentMinor * multiplier * 10000) / spentTotal) / 100
                : 0,
          })),
        })
      }
      return sendJson(response, 200, result)
    }

    if (path === '/api/v1/reports/annual') {
      const to = url.searchParams.get('to') ?? ''
      const accountRaw = url.searchParams.get('accountId')
      const all = accountRaw === 'all' || accountRaw === null || Number(accountRaw) === 0
      const endDate = to ? new Date(`${to}T00:00:00`) : new Date()
      const first = new Date(endDate.getFullYear(), endDate.getMonth() - 11, 1)
      const months = []
      let totalIncome = 0
      let totalExpenses = 0
      let totalCount = 0
      let totalBudget = 0
      let anyBudget = false
      for (let index = 0; index < 12; index++) {
        const monthStart = new Date(first.getFullYear(), first.getMonth() + index, 1)
        const monthEnd = new Date(first.getFullYear(), first.getMonth() + index + 1, 0)
        const startIso = `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}-01`
        const endIso = `${monthEnd.getFullYear()}-${String(monthEnd.getMonth() + 1).padStart(2, '0')}-${String(monthEnd.getDate()).padStart(2, '0')}`
        const monthItems = transactions.filter(
          (item) =>
            item.date >= startIso &&
            item.date <= endIso &&
            !item.transferPeerId &&
            item.crStatus !== 'VOID' &&
            (all || item.accountId === Number(accountRaw)),
        )
        const flowRows = monthItems.flatMap((item) =>
          item.kind === 'SPLIT' ? transactionSplitParts(item) : [item],
        )
        const income = flowRows
          .filter((item) => item.amountMinor > 0)
          .reduce((total, item) => total + item.amountMinor, 0)
        const expenses = flowRows
          .filter((item) => item.amountMinor < 0)
          .reduce((total, item) => total + item.amountMinor, 0)
        const monthly = budgets.filter(
          (budget) =>
            budget.grouping === 'MONTH' &&
            budget.currency === 'EUR' &&
            (all || budget.accountId === Number(accountRaw)),
        )
        const budgetAllocated =
          monthly.length > 0
            ? monthly.reduce((total, budget) => total + (budget.allocationMinor ?? 0), 0)
            : null
        if (budgetAllocated !== null) {
          anyBudget = true
          totalBudget += budgetAllocated
        }
        totalIncome += income
        totalExpenses += expenses
        totalCount += monthItems.length
        months.push({
          month: startIso.slice(0, 7),
          incomeMinor: income,
          expensesMinor: expenses,
          netMinor: income + expenses,
          count: monthItems.length,
          ...(budgetAllocated !== null ? { budgetAllocatedMinor: budgetAllocated } : {}),
        })
      }
      return sendJson(response, 200, {
        accountId: all ? 0 : Number(accountRaw),
        from: `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}-01`,
        to,
        currency: 'EUR',
        fractionDigits: 2,
        months,
        totals: {
          incomeMinor: totalIncome,
          expensesMinor: totalExpenses,
          netMinor: totalIncome + totalExpenses,
          count: totalCount,
          avgMonthlyIncomeMinor: Math.trunc(totalIncome / 12),
          avgMonthlyExpensesMinor: Math.trunc(totalExpenses / 12),
          avgMonthlyNetMinor: Math.trunc((totalIncome + totalExpenses) / 12),
          ...(anyBudget ? { budgetAllocatedMinor: totalBudget } : {}),
        },
      })
    }

    if (path === '/api/v1/reports/investments') {
      return sendJson(response, 200, mockInvestments(url))
    }

    if (path === '/api/v1/reports/summary') {
      const from = url.searchParams.get('from') ?? ''
      const to = url.searchParams.get('to') ?? ''
      const accountId = url.searchParams.get('accountId')
      const all = accountId === 'all' || accountId === null || Number(accountId) === 0
      // Same criteria as the transaction list: branch for categories, OR
      // inside a dimension and AND across, applied before aggregating so
      // the KPI narrows with the visible filter.
      const idSet = (name) =>
        new Set(
          url.searchParams
            .getAll(name)
            .flatMap((value) => value.split(','))
            .map(Number)
            .filter((value) => Number.isInteger(value) && value > 0),
        )
      const categorySelection = idSet('categoryId')
      const branch = new Set()
      for (const id of categorySelection) {
        const pending = [id]
        while (pending.length) {
          const current = pending.pop()
          if (branch.has(current)) continue
          branch.add(current)
          for (const entry of categories) {
            if (entry.parentId === current) pending.push(entry.id)
          }
        }
      }
      const payeeIds = idSet('payeeId')
      const methodIds = idSet('methodId')
      const tagIds = idSet('tagId')
      const statuses = new Set(
        url.searchParams
          .getAll('status')
          .flatMap((value) => value.split(','))
          .map((value) => value.trim().toUpperCase())
          .filter(Boolean),
      )
      const inSet = (set, value) => set.size === 0 || set.has(value)
      const wholeMatches = (item) =>
        inSet(
          branch,
          item.category?.id ??
            (item.kind === 'SPLIT'
              ? transactionSplitParts(item).find((part) => branch.has(part.category?.id))
                  ?.category?.id
              : undefined),
        ) &&
        (branch.size === 0 ||
          item.category?.id !== undefined ||
          (item.kind === 'SPLIT' &&
            transactionSplitParts(item).some((part) => branch.has(part.category?.id))) ||
          branch.has(item.category?.id)) &&
        inSet(payeeIds, item.payee?.id ?? 0) &&
        inSet(methodIds, item.method?.id ?? 0) &&
        (tagIds.size === 0 || (item.tags ?? []).some((tag) => tagIds.has(tag.id))) &&
        inSet(statuses, item.crStatus)
      const items = transactions.filter(
        (item) =>
          item.date >= from &&
          item.date <= to &&
          !item.transferPeerId &&
          item.crStatus !== 'VOID' &&
          (all || item.accountId === Number(accountId)) &&
          wholeMatches(item),
      )
      // Flows use split parts, the same rule as the Kotlin aggregate: a parent
      // is only the technical total and would count the parts twice. The
      // operation count still counts whole transactions.
      const flowEntries = items.flatMap((item) =>
        (item.kind === 'SPLIT' ? transactionSplitParts(item) : [item]).map((row) => ({
          row,
          parent: item,
        })),
      )
      const flowMatches = ({ row, parent }) =>
        inSet(branch, row.category?.id ?? parent.category?.id) &&
        inSet(payeeIds, row.payee?.id ?? parent.payee?.id ?? 0) &&
        inSet(methodIds, row.method?.id ?? parent.method?.id ?? 0) &&
        (tagIds.size === 0 ||
          (row.tags ?? parent.tags ?? []).some((tag) => tagIds.has(tag.id))) &&
        inSet(statuses, parent.crStatus)
      const flowRows = flowEntries.filter(flowMatches).map((entry) => entry.row)
      const income = flowRows
        .filter((item) => item.amountMinor > 0)
        .reduce((total, item) => total + item.amountMinor, 0)
      const expenses = flowRows
        .filter((item) => item.amountMinor < 0)
        .reduce((total, item) => total + item.amountMinor, 0)
      const flowSideMatches = (row, side) => {
        if (side === 'both') return true
        if (side === 'expense') {
          return (
            row.amountMinor < 0 ||
            (row.amountMinor > 0 && isExpenseCategory(row.category?.id))
          )
        }
        return row.amountMinor > 0 && !isExpenseCategory(row.category?.id)
      }
      const operationCount = (side) =>
        new Set(
          flowEntries
            .filter((entry) => flowMatches(entry) && flowSideMatches(entry.row, side))
            .map((entry) => entry.parent.id),
        ).size
      // Refunds: positive amounts on expense categories. Split parts carry
      // their own category, so they are counted one by one.
      const returnsMinor = flowRows.reduce(
        (total, part) =>
          part.amountMinor > 0 && isExpenseCategory(part.category?.id)
            ? total + part.amountMinor
            : total,
        0,
      )
      return sendJson(response, 200, {
        accountId: all ? 0 : Number(accountId),
        from,
        to,
        currency: 'EUR',
        fractionDigits: 2,
        incomeMinor: income,
        expensesMinor: expenses,
        netMinor: income + expenses,
        count: items.length,
        expenseCount: operationCount('expense'),
        incomeCount: operationCount('income'),
        returnsMinor,
      })
    }

    if (path === '/api/v1/reports/breakdown') {
      const from = url.searchParams.get('from') ?? ''
      const to = url.searchParams.get('to') ?? ''
      const by = url.searchParams.get('by') ?? 'category'
      const type = url.searchParams.get('type') ?? 'expense'
      // A refund is a positive amount on an expense category: it nets the
      // expense rows and is never part of the income rows.
      const matchesType = (item, categoryId = item.category?.id) => {
        if (type === 'both') return true
        if (type === 'expense') {
          return (
            item.amountMinor < 0 ||
            (item.amountMinor > 0 && isExpenseCategory(categoryId))
          )
        }
        return item.amountMinor > 0 && !isExpenseCategory(categoryId)
      }
      const accountId = url.searchParams.get('accountId')
      const all = accountId === 'all' || accountId === null || Number(accountId) === 0
      const categoryIds = url.searchParams
        .getAll('categoryId')
        .flatMap((value) => value.split(','))
        .map(Number)
        .filter((value) => Number.isInteger(value) && value > 0)
      const branch = new Set()
      for (const id of categoryIds) {
        const pending = [id]
        while (pending.length) {
          const current = pending.pop()
          if (branch.has(current)) continue
          branch.add(current)
          for (const entry of categories) {
            if (entry.parentId === current) pending.push(entry.id)
          }
        }
      }
      const inBranch = (id) => branch.size === 0 || branch.has(id)
      const compare = url.searchParams.get('compare') ?? ''
      if (compare && compare !== 'previous') {
        return sendJson(response, 400, {
          error: 'invalid_compare',
          message: 'compare must be previous',
        })
      }
      const computeBreakdown = (rangeFrom, rangeTo) => {
        const parents = transactions.filter(
          (item) =>
            item.date >= rangeFrom &&
            item.date <= rangeTo &&
          !item.transferPeerId &&
          item.crStatus !== 'VOID' &&
          (all || item.accountId === Number(accountId)),
      )
      const entries = []
      if (by === 'category') {
        for (const item of parents) {
          if (item.kind === 'SPLIT') {
            for (const part of transactionSplitParts(item)) {
              if (!matchesType(part, part.category?.id)) continue
              entries.push({
                id: part.category?.id ?? 0,
                label: part.category?.path ?? 'No category',
                amountMinor: part.amountMinor,
                operationId: item.id,
              })
            }
          } else if (item.category && matchesType(item)) {
            entries.push({
              id: item.category.id,
              label: item.category.path ?? item.category.label,
              amountMinor: item.amountMinor,
              operationId: item.id,
            })
          }
        }
      } else if (by === 'payee') {
        for (const item of parents) {
          if (!matchesType(item)) continue
          entries.push({
            id: item.payee?.id ?? 0,
            label: item.payee?.label ?? 'No payee',
            amountMinor: item.amountMinor,
            operationId: item.id,
          })
        }
      } else if (by === 'method') {
        for (const item of parents) {
          if (!matchesType(item)) continue
          entries.push({
            id: item.method?.id ?? 0,
            label: item.method?.label ?? 'No method',
            amountMinor: item.amountMinor,
            operationId: item.id,
          })
        }
      } else {
        for (const item of parents) {
          if (!matchesType(item)) continue
          const list = item.tags?.length ? item.tags : []
          for (const tag of list) {
            entries.push({
              id: tag.id,
              label: tag.label,
              amountMinor: item.amountMinor,
              operationId: item.id,
            })
          }
        }
      }
      const grouped = new Map()
      for (const entry of entries) {
        const key = `${entry.id}-${entry.label}`
        const current =
          grouped.get(key) ?? { id: entry.id, label: entry.label, amountMinor: 0, operations: new Set() }
        current.operations.add(entry.operationId)
        current.amountMinor += entry.amountMinor
        grouped.set(key, current)
      }
      const items = [...grouped.values()]
        .filter((item) => by !== 'category' || inBranch(item.id))
        .map((item) => ({
          id: item.id,
          label: item.label,
          amountMinor: Math.abs(item.amountMinor),
          count: item.operations.size,
        }))
      const total = items.reduce((sum, item) => sum + item.amountMinor, 0)
      const result = items
        .map((item) => ({
          ...item,
          share: total > 0 ? Math.round((item.amountMinor * 10000) / total) / 100 : 0,
        }))
        .sort((a, b) => b.amountMinor - a.amountMinor || a.label.localeCompare(b.label))
        return { total, items: result }
      }
      const currentBreakdown = computeBreakdown(from, to)
      let mergedItems = currentBreakdown.items
      let previousTotalMinor
      if (compare === 'previous') {
        const parseDay = (iso) => {
          const [y, m, d] = iso.split('-').map(Number)
          return Date.UTC(y, m - 1, d)
        }
        const formatDay = (ms) => {
          const date = new Date(ms)
          const y = date.getUTCFullYear()
          const m = String(date.getUTCMonth() + 1).padStart(2, '0')
          const d = String(date.getUTCDate()).padStart(2, '0')
          return `${y}-${m}-${d}`
        }
        const days = Math.round((parseDay(to) - parseDay(from)) / 86400000) + 1
        const previousTo = formatDay(parseDay(from) - 86400000)
        const previousFrom = formatDay(parseDay(previousTo) - (days - 1) * 86400000)
        const previousBreakdown = computeBreakdown(previousFrom, previousTo)
        previousTotalMinor = previousBreakdown.total
        const previousById = new Map(previousBreakdown.items.map((item) => [item.id, item]))
        const withPrevious = currentBreakdown.items.map((item) => {
          const prev = previousById.get(item.id)
          return {
            ...item,
            previousAmountMinor: prev?.amountMinor ?? 0,
            previousCount: prev?.count ?? 0,
            previousShare:
              previousBreakdown.total > 0
                ? Math.round(((prev?.amountMinor ?? 0) * 10000) / previousBreakdown.total) / 100
                : 0,
          }
        })
        const currentIds = new Set(currentBreakdown.items.map((item) => item.id))
        const onlyPrevious = previousBreakdown.items
          .filter((item) => !currentIds.has(item.id))
          .map((item) => ({
            ...item,
            amountMinor: 0,
            count: 0,
            share: 0,
            previousAmountMinor: item.amountMinor,
            previousCount: item.count,
            previousShare: item.share,
          }))
        mergedItems = [...withPrevious, ...onlyPrevious].sort(
          (a, b) =>
            b.amountMinor - a.amountMinor ||
            (b.previousAmountMinor ?? 0) - (a.previousAmountMinor ?? 0) ||
            a.label.localeCompare(b.label),
        )
      }
      return sendJson(response, 200, {
        accountId: url.searchParams.get('accountId') === 'all' ? 0 : Number(url.searchParams.get('accountId')),
        from,
        to,
        by,
        type,
        currency: 'EUR',
        fractionDigits: 2,
        totalMinor: currentBreakdown.total,
        items: mergedItems,
        ...(compare === 'previous' ? { previousTotalMinor } : {}),
      })
    }

    if (path === '/api/v1/files') return sendJson(response, 200, files)
    const fileMatch = path.match(/^\/api\/v1\/files\/([^/]+)$/)
    if (fileMatch) {
      const name = fileMatch[1]
      const file = files.find((item) => item.name === name)
      if (!file) return send(response, 404, 'File not found', 'text/plain')
      response.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${name}"`,
        'Cache-Control': 'no-store',
      })
      return response.end(`Mock file ${name}\n`)
    }

    if (path === '/api/v1/reports/grouped') {
      // Same shape as the API: groups carry the first date of the period, so the
      // SPA can bucket rows without doing month or week arithmetic.
      const grouping = (url.searchParams.get('grouping') ?? 'MONTH').toUpperCase()
      const dayOfYear = (iso) => {
        const date = new Date(`${iso}T00:00:00`)
        const start = new Date(date.getFullYear(), 0, 1)
        return Math.floor((date - start) / 86400000) + 1
      }
      const weekNumber = (iso) => Math.floor((dayOfYear(iso) - 1) / 7) + 1
      const keyFor = (iso) => {
        if (grouping === 'NONE') return 'all'
        if (grouping === 'DAY') return iso
        if (grouping === 'WEEK') return `${iso.slice(0, 4)}-W${weekNumber(iso)}`
        if (grouping === 'YEAR') return iso.slice(0, 4)
        return iso.slice(0, 7)
      }
      const accountId = url.searchParams.get('accountId')
      const all = accountId === 'all' || accountId === null || Number(accountId) === 0
      const buckets = new Map()
      for (const item of matchingTransactions(url)) {
        if (!all && item.accountId !== Number(accountId)) continue
        const key = keyFor(item.date)
        const entry = buckets.get(key) ?? {
          year: Number(item.date.slice(0, 4)),
          second: 0,
          incomeMinor: 0,
          expensesMinor: 0,
          transfersMinor: 0,
          firstDate: item.date,
        }
        if (grouping === 'MONTH') entry.second = Number(item.date.slice(5, 7)) - 1
        if (grouping === 'DAY') entry.second = dayOfYear(item.date)
        if (grouping === 'WEEK') entry.second = weekNumber(item.date)
        if (item.date < entry.firstDate) entry.firstDate = item.date
        if (item.transferPeerId) entry.transfersMinor += item.amountMinor
        else if (item.amountMinor > 0) entry.incomeMinor += item.amountMinor
        else entry.expensesMinor += item.amountMinor
        buckets.set(key, entry)
      }
      const result = [...buckets.values()].sort((left, right) =>
        left.firstDate.localeCompare(right.firstDate),
      )
      return sendJson(response, 200, result)
    }

    if (path === '/api/v1/transactions' && request.method === 'GET') {
      // No range means the whole history, newest first.
      const limit = Number(url.searchParams.get('limit') ?? 50)
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const matches = matchingTransactions(url)

      const items = matches
        .slice(offset, offset + limit)
        .map((item) => ({ ...item, splitParts: null }))
      return sendJson(response, 200, {
        items,
        total: matches.length,
        limit,
        offset,
      })
    }

    if (path === '/api/v1/transactions' && request.method === 'POST') {
      const body = await readJson(request)
      if (!body.accountId || !body.amountMinor || !body.date) {
        return sendJson(response, 422, {
          error: 'validation_failed',
          message: 'accountId, amountMinor and date are required',
          fields: { amountMinor: 'Required' },
        })
      }
      const item = transactionFromBody(body, nextId++)
      transactions.push(item)
      adjustBalance(item.accountId, item.amountMinor)
      sortTransactions()
      recomputeTotals()
      return sendJson(response, 201, item, {
        Location: `/api/v1/transactions/${item.id}`,
      })
    }

    const match = path.match(/^\/api\/v1\/transactions\/(\d+)$/)
    if (match) {
      const id = Number(match[1])
      const index = transactions.findIndex((item) => item.id === id)
      if (index < 0) {
        // Portfolio operations are not in the plain transaction list; the
        // editor deletes them through the same endpoint the app uses.
        for (const portfolioId of Object.keys(portfolioTradesByPortfolio)) {
          const rows = portfolioTradesByPortfolio[portfolioId]
          const tradeIndex = rows.findIndex((item) => item.id === id)
          if (tradeIndex < 0) continue
          if (request.method === 'DELETE') {
            const [removed] = rows.splice(tradeIndex, 1)
            applyTradeEffect(Number(portfolioId), removed, -1)
            response.writeHead(204, { 'Cache-Control': 'no-store' })
            return response.end()
          }
          return sendJson(response, 200, rows[tradeIndex])
        }
        return sendJson(response, 404, { error: 'not_found', message: 'Not found' })
      }
      if (request.method === 'GET') {
        const transaction = transactions[index]
        return sendJson(response, 200, {
          ...transaction,
          splitParts: transaction.kind === 'SPLIT' ? transaction.splitParts ?? splitParts : null,
        })
      }
      if (request.method === 'PUT') {
        const previous = transactions[index]
        if (previous.kind !== 'SIMPLE') {
          return sendJson(response, 409, {
            error: 'unsupported_kind',
            message: 'Transfers and split transactions need their own endpoint',
          })
        }
        const body = await readJson(request)
        const updated = transactionFromBody(body, id, previous)
        transactions[index] = updated
        adjustBalance(previous.accountId, -previous.amountMinor)
        adjustBalance(updated.accountId, updated.amountMinor)
        sortTransactions()
        recomputeTotals()
        return sendJson(response, 200, updated)
      }
      if (request.method === 'DELETE') {
        const [removed] = transactions.splice(index, 1)
        adjustBalance(removed.accountId, -removed.amountMinor)
        recomputeTotals()
        response.writeHead(204, { 'Cache-Control': 'no-store' })
        return response.end()
      }
      return sendJson(response, 405, { error: 'method_not_allowed', message: 'Method not allowed' })
    }

    send(response, 404, 'Not found', 'text/plain')
  } catch (error) {
    sendJson(response, 400, {
      error: 'bad_request',
      message: error instanceof Error ? error.message : 'Invalid request',
    })
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`mock web server on http://localhost:${port}/app/`)
  console.log('QA: ?login=1 ?view=transactions ?view=budgets ?view=files ?panel=split ?new=1 ?edit=split ?copy=simple ?theme=dark ?prefs=seed ?metrics=1')
})
