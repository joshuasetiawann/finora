export type Account = { id: string; name: string; type: string; currency: string; initialBalance: number; archived: boolean }
export type Category = { id: string; name: string; type: string; icon: string; parentId: string }
export type Transaction = { id: string; description: string; amount: number; type: string; currency: string; accountId: string; categoryId: string; date: string; createdAt?: string; notes: string; destinationId: string; receivedAmount: number; rates: Record<string, number>; rateDate: string }
export type Budget = { id: string; categoryId: string; amount: number; currency: string; start: string; end: string; period: string }
export type State = { version: number; profile: { name: string; currency: string; timezone: string; theme: string; onboarded: boolean; rates: Record<string, number>; rateDate: string }; accounts: Account[]; categories: Category[]; transactions: Transaction[]; budgets: Budget[] }
export type User = { id: string; email: string | null; demo: boolean }
export type Action = { type: string; payload: Record<string, unknown> }
export type Modal = { kind: string; item?: Account | Category | Transaction | Budget; entity?: string }
export type Save = (action: Action) => Promise<void>
