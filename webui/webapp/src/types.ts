export type TransactionKind = 'SIMPLE' | 'TRANSFER' | 'SPLIT'

/** Portfolio role of an account, mirroring the app's `is_portfolio` column. */
export type PortfolioRole = 'NONE' | 'CONTAINER' | 'CASH' | 'ASSET'

export interface Meta {
  appVersion: string
  serverTime: string
  timeZone: string
  locale: string
  homeCurrency: string
  preferences: {
    timeEnabled: boolean
    valueDateEnabled: boolean
  }
}

/**
 * The web UI's own selections, stored on the phone. Every field is null until
 * it has been saved. Not the same as `Meta.preferences`, which belong to the
 * Android app.
 */
export interface UiPreferences {
  theme: string | null
  locale: string | null
  accountId: number | null
  grouping: string | null
  hideTotals: boolean | null
  hideTransactions: boolean | null
  reportMonth: string | null
  reportRange: string | null
  reportBreakdown: string | null
  reportType: string | null
  reportAllAccounts: boolean | null
  reportTab: string | null
  reportFlowType: string | null
  reportPeriod: string | null
  reportCustomFrom: string | null
  reportCustomTo: string | null
  reportCompare: string | null
  reportBalanceRange: string | null
  reportBalanceFrom: string | null
  reportBalanceTo: string | null
  reportAccountIds: number[] | null
  budgetMonth: string | null
  transactionType: string | null
}

export interface AccountTypeEntry {
  id: number
  name: string
  isAsset: boolean
  supportsReconciliation: boolean
}

export interface Account {
  id: number
  label: string
  /** Id of the account type; matches `methods[].accountTypes`. */
  type: string
  /** Name the app uses: CASH, BANK, CCARD, ASSET, LIABILITY. */
  typeName: string
  currency: string
  fractionDigits: number
  openingBalanceMinor: number
  currentBalanceMinor: number
  totalMinor: number
  incomeMinor: number
  expensesMinor: number
  excludeFromTotals: boolean
  sealed: boolean
  color: number
  parentId: number | null
  portfolioRole: PortfolioRole
  dynamicExchangeRates: boolean
  /** Containers only: balance plus child valuation at the latest price. */
  valuationMinor: number | null
}

export interface EntityRef {
  id: number
  label: string
}

export interface CategoryRef {
  id: number
  label: string
  path: string | null
}

export interface SplitPart {
  id: number
  amountMinor: number
  payee: EntityRef | null
  category: CategoryRef | null
  tags: EntityRef[]
  comment: string
  method: EntityRef | null
  referenceNumber: string | null
  transferPeerId: number | null
}

export interface Transaction {
  id: number
  kind: TransactionKind
  accountId: number
  amountMinor: number
  currency: string
  fractionDigits: number
  date: string
  time: string | null
  valueDate: string
  payee: EntityRef | null
  category: CategoryRef | null
  tags: EntityRef[]
  comment: string
  method: EntityRef | null
  referenceNumber: string | null
  crStatus: string
  transferPeerId: number | null
  transferAccountId: number | null
  splitParts: SplitPart[] | null
}

export interface Page<T> {
  items: T[]
  total: number
  limit: number
  offset: number
}

export interface Group {
  year: number
  second: number
  incomeMinor: number
  expensesMinor: number
  transfersMinor: number
  /** First transaction date of the period; groups are ordered, so it anchors rows. */
  firstDate?: string | null
}

export interface Category {
  id: number
  parentId: number | null
  label: string
  level: number
  color: number | null
  type: number | null
}

export interface Payee {
  id: number
  name: string
}

export interface Tag {
  id: number
  label: string
  color: number | null
}

export interface Method {
  id: number
  label: string
  isNumbered: boolean
  type: number
  accountTypes: string[]
}

export interface TransactionWrite {
  accountId: number
  amountMinor: number
  date: string
  time?: string | null
  valueDate?: string | null
  payeeId?: number | null
  categoryId?: number | null
  tagIds: number[]
  comment: string
  methodId?: number | null
  referenceNumber?: string | null
}

export interface TransferWrite {
  fromAccountId: number
  toAccountId: number
  amountMinor: number
  date: string
  time?: string | null
  valueDate?: string | null
  payeeId?: number | null
  comment: string
  methodId?: number | null
  referenceNumber?: string | null
  tagIds?: number[] | null
}

export interface SplitPartWrite {
  id?: number
  amountMinor: number
  categoryId?: number | null
  payeeId?: number | null
  tagIds?: number[] | null
  comment?: string
  methodId?: number | null
  referenceNumber?: string | null
}

export interface SplitWrite {
  accountId: number
  amountMinor: number
  date: string
  time?: string | null
  valueDate?: string | null
  payeeId?: number | null
  comment: string
  methodId?: number | null
  referenceNumber?: string | null
  tagIds?: number[] | null
  parts: SplitPartWrite[]
}

export interface FileEntry {
  name: string
  size: number
  modified: number
  link: string
}

export interface BudgetCriteria {
  categoryIds: number[]
  payeeIds: number[]
  methodIds: number[]
  tagIds: number[]
  statuses: string[]
}

export interface Budget {
  id: number
  accountId: number
  title: string
  description: string | null
  currency: string
  fractionDigits: number
  grouping: string
  color: number
  start: string | null
  end: string | null
  accountName: string | null
  isDefault: boolean
  uuid: string | null
  allocationMinor: number | null
  criteria: BudgetCriteria | null
  /** The app stores a filter the web cannot express; do not save over it. */
  criteriaUnsupported: boolean
}

export interface BudgetProgress {
  budgetId: number
  accountId: number
  title: string
  currency: string
  fractionDigits: number
  grouping: string
  periodYear: number | null
  periodSecond: number | null
  periodStart: string
  periodEnd: string
  periodDescription: string
  allocatedMinor: number
  spentMinor: number
  remainingMinor: number
  totalDays: number
  currentDay: number
  periodAllocationMinor: number | null
}

export interface BudgetBreakdownCategory {
  categoryId: number
  label: string | null
  level: number
  parentId: number | null
  allocatedMinor: number
  spentMinor: number
  rolloverPreviousMinor: number
  rolloverNextMinor: number
}

export interface BudgetBreakdown {
  budgetId: number
  accountId: number
  title: string
  currency: string
  fractionDigits: number
  grouping: string
  periodYear: number | null
  periodSecond: number | null
  periodDescription: string
  periodStart: string
  periodEnd: string
  totalAllocatedMinor: number
  totalSpentMinor: number
  /** Whole operations matching the budget's filter in the period or range. */
  operationCount: number
  categories: BudgetBreakdownCategory[]
}

export interface BudgetWrite {
  accountId: number
  title: string
  description?: string | null
  grouping: string
  start?: string | null
  end?: string | null
  isDefault?: boolean
  amountMinor: number
  criteria?: BudgetCriteria
}

export interface ReportSummary {
  accountId: number
  from: string
  to: string
  currency: string
  fractionDigits: number
  incomeMinor: number
  expensesMinor: number
  netMinor: number
  count: number
  /** Whole operations matching the Spending side of Flows. */
  expenseCount: number
  /** Whole operations matching the Income side of Flows. */
  incomeCount: number
  /** Positive amounts on expense categories; nets the expense KPI. */
  returnsMinor: number
}

export interface BalancePoint {
  date: string
  balanceMinor: number
  /** Totals only: positive balances summed, present on currency totals. */
  assetsMinor?: number | null
  /** Totals only: magnitude of the negative balances summed. */
  debtsMinor?: number | null
}

export interface BalanceAccountSeries {
  id: number
  label: string
  color: number
  currency: string
  fractionDigits: number
  startBalanceMinor: number
  firstTransactionDate: string | null
  periodIncomeMinor: number
  periodExpensesMinor: number
  series: BalancePoint[]
}

export interface CurrencyBalanceTotal {
  currency: string
  fractionDigits: number
  startBalanceMinor: number
  periodIncomeMinor: number
  periodExpensesMinor: number
  series: BalancePoint[]
}

export interface CurrencyRef {
  code: string
  fractionDigits: number
}

export type BalanceGranularity = 'DAY' | 'WEEK' | 'MONTH'

export interface BalanceSeries {
  from: string
  to: string
  granularity: BalanceGranularity
  granularityFallback: boolean
  mixedCurrencies: boolean
  currencies: CurrencyRef[]
  accounts: BalanceAccountSeries[]
  totals: CurrencyBalanceTotal[]
}

export interface InvestmentAsset {
  symbol: string
  label: string
  fractionDigits: number
  quantityMinor: number
  priceMinor: number | null
  lastPriceDate: string | null
  valuationMinor: number
  costKnown: boolean
  costMinor: number | null
  resultMinor: number | null
}

export interface InvestmentPortfolio {
  id: number
  label: string
  currency: string
  fractionDigits: number
  cashMinor: number
  valuationMinor: number
  costKnown: boolean
  costMinor: number | null
  resultMinor: number | null
  lastValuationDate: string | null
  assets: InvestmentAsset[]
}

export interface CurrencyInvestmentTotal {
  currency: string
  fractionDigits: number
  valuationMinor: number
  costKnown: boolean
  costMinor: number | null
  resultMinor: number | null
}

export interface Investments {
  homeCurrency: string
  portfolios: InvestmentPortfolio[]
  totals: CurrencyInvestmentTotal[]
}

export interface BreakdownItem {
  id: number
  label: string
  amountMinor: number
  count: number
  share: number
  /** Previous period, only when the breakdown was asked with compare. */
  previousAmountMinor?: number
  previousCount?: number
  previousShare?: number
}

export interface Breakdown {
  accountId: number
  from: string
  to: string
  by: 'category' | 'payee' | 'tag' | 'method'
  type: 'expense' | 'income' | 'both'
  currency: string
  fractionDigits: number
  totalMinor: number
  items: BreakdownItem[]
  previousTotalMinor?: number
}

export interface BudgetVarianceCategory {
  categoryId: number
  label: string | null
  level: number
  parentId: number | null
  allocatedMinor: number
  spentMinor: number
  varianceMinor: number
  share: number
}

export interface BudgetVariance {
  budgetId: number
  title: string
  accountId: number
  currency: string
  fractionDigits: number
  grouping: string
  periodStart: string
  periodEnd: string
  allocatedMinor?: number | null
  spentMinor: number
  remainingMinor?: number | null
  unaccountedMinor: number
  categories: BudgetVarianceCategory[]
}

export interface AnnualMonth {
  month: string
  incomeMinor: number
  expensesMinor: number
  netMinor: number
  count: number
  budgetAllocatedMinor?: number
}

export interface AnnualTotals {
  incomeMinor: number
  expensesMinor: number
  netMinor: number
  count: number
  avgMonthlyIncomeMinor: number
  avgMonthlyExpensesMinor: number
  avgMonthlyNetMinor: number
  budgetAllocatedMinor?: number
}

export interface Annual {
  accountId: number
  from: string
  to: string
  currency: string
  fractionDigits: number
  months: AnnualMonth[]
  totals: AnnualTotals
}

export interface BudgetAllocation {
  categoryId: number
  label: string
  level: number
  parentId: number | null
  allocatedMinor: number
  spentMinor: number
  rolloverPreviousMinor: number
  rolloverNextMinor: number
}

export interface BudgetAllocationWrite {
  categoryId: number
  amountMinor: number | null
  oneTime?: boolean
}

export interface BudgetAllocationsWrite {
  year: number
  second: number
  allocations: BudgetAllocationWrite[]
  rollover?: BudgetAllocationWrite[]
}

export interface BudgetHistoryPoint {
  periodYear: number | null
  periodSecond: number | null
  periodDescription: string
  allocatedMinor: number
  spentMinor: number
  remainingMinor: number
}

export interface PortfolioWrite {
  label: string
  type: string
  currency: string
  color?: number
  dynamicExchangeRates: boolean
  /** Real rate (major to major); required when fixed and the currency is foreign. */
  exchangeRate?: number
}

export interface PortfolioAsset {
  id: number
  label: string
  /** Asset symbol; the "currency" code of the asset sub-account. */
  symbol: string
  fractionDigits: number
  /** Quantity in asset minor units. */
  quantityMinor: number
  /** Raw latest price: portfolio minor units per asset minor unit. */
  priceMinor: number | null
  valuationMinor: number
}

export interface PortfolioAssets {
  portfolioId: number
  label: string
  currency: string
  fractionDigits: number
  cashAccountId: number | null
  cashMinor: number
  valuationMinor: number
  assets: PortfolioAsset[]
}

export interface TradeWrite {
  type: TradeType
  assetSymbol?: string
  quantity: string
  price: string
  principalMinor?: number | null
  feeMinor?: number | null
  feeCategoryId?: number | null
  fundingSource?: 'PORTFOLIO' | 'ACCOUNT' | 'EXTERNAL'
  peerAccountId?: number | null
  comment?: string
  date: string
  time?: string | null
}

export type TradeType = 'BUY' | 'SELL' | 'DEPOSIT' | 'WITHDRAW' | 'TRANSFER_IN' | 'TRANSFER_OUT'

export interface Trade {
  id: number
  type: TradeType
  accountId: number
  currency: string
  date: string
  time: string | null
  comment: string
  assetSymbol: string
  fractionDigits: number
  quantityMinor: number
  /** Major-to-major price as a decimal string, or null when quantity is zero. */
  price: string | null
  principalMinor: number
  feeMinor: number | null
  peerAccountId: number | null
  peerAccountLabel: string | null
}

export interface CategoryWrite {
  parentId?: number | null
  label: string
  color?: number | null
  type?: number | null
}

export interface MethodWrite {
  label: string
  type?: number
  isNumbered?: boolean
  accountTypes?: string[]
}

export interface TagWrite {
  label: string
}

export interface CurrencyEntry {
  code: string
  label: string | null
  symbol: string
  fractionDigits: number
  /** FIAT, SECURITY, CRYPTO or COMMODITY. */
  commodityType: string
  /** Latest raw price to the home currency, if any. */
  priceMinor: number | null
}

export interface CurrencyWrite {
  code?: string
  label?: string | null
  symbol?: string
  fractionDigits?: number
  commodityType?: string
}

export interface Price {
  commodity: string
  currency: string
  date: string
  /** Price of one major commodity unit in major base units. */
  value: number
  source: string
}

export interface PriceWrite {
  commodity: string
  date: string
  value: number
}
