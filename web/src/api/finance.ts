import http from './http';
import type { PayChannel } from './payment-accounts';

export interface FinanceRange {
  from: string;
  to: string;
}

export interface FinanceExpenseDto {
  id: number;
  name: string;
  amountFen: number;
  date: string;
  note: string | null;
}

export interface IncomeStatementDto {
  from: string;
  to: string;
  grossRevenueFen: number;
  refundRevenueFen: number;
  revenueFen: number;
  grossCogsFen: number;
  refundCogsFen: number;
  cogsFen: number;
  grossProfitFen: number;
  expensesFen: number;
  netProfitFen: number;
  orderCount: number;
  refundCount: number;
  revenueByChannel: Record<PayChannel, number>;
  refundByChannel: Record<PayChannel, number>;
  expenses: FinanceExpenseDto[];
}

export interface BalanceSheetDto {
  asOf: string;
  cashFen: number;
  cashBreakdown: {
    collectionsFen: number;
    refundsFen: number;
    purchasesFen: number;
    expensesFen: number;
  };
  inventoryFen: number;
  totalAssetsFen: number;
  accountsPayableFen: number;
  totalLiabilitiesFen: number;
  ownerEquityFen: number;
}

export interface CashFlowDto {
  from: string;
  to: string;
  operatingInflowFen: number;
  refundOutflowFen: number;
  purchaseOutflowFen: number;
  expenseOutflowFen: number;
  netCashFlowFen: number;
  inflowByChannel: Record<PayChannel, number>;
  refundByChannel: Record<PayChannel, number>;
}

export interface CreateExpensePayload {
  name: string;
  amountFen: number;
  date: string;
  note?: string;
}

export function getIncomeStatement(
  range: FinanceRange,
): Promise<IncomeStatementDto> {
  return http.get('/finance/income-statement', {
    params: range,
  }) as unknown as Promise<IncomeStatementDto>;
}

export function getBalanceSheet(asOf: string): Promise<BalanceSheetDto> {
  return http.get('/finance/balance-sheet', {
    params: { asOf },
  }) as unknown as Promise<BalanceSheetDto>;
}

export function getCashFlow(range: FinanceRange): Promise<CashFlowDto> {
  return http.get('/finance/cash-flow', {
    params: range,
  }) as unknown as Promise<CashFlowDto>;
}

export function listExpenses(
  range: Partial<FinanceRange> = {},
): Promise<FinanceExpenseDto[]> {
  return http.get('/finance/expenses', {
    params: range,
  }) as unknown as Promise<FinanceExpenseDto[]>;
}

export function createExpense(
  payload: CreateExpensePayload,
): Promise<FinanceExpenseDto> {
  return http.post(
    '/finance/expenses',
    payload,
  ) as unknown as Promise<FinanceExpenseDto>;
}
