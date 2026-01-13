
export enum TransactionType {
  INCOME = 'INCOME',
  EXPENSE = 'EXPENSE',
  LOAN = 'LOAN',        // ให้ผู้อื่นกู้ยืม (เงินออก)
  REPAYMENT = 'REPAYMENT' // ผู้อื่นคืนเงิน (เงินเข้า)
}

export enum Frequency {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY'
}

export interface Transaction {
  id: string;
  date: string;
  description: string;
  memo: string;
  amount: number;
  category: string;
  account: string;
  type: TransactionType;
  imageHash?: string;
  imageUrl?: string;
  createdAt: number;
  isRecurring?: boolean;
  borrowerName?: string; // สำหรับรายการประเภท LOAN และ REPAYMENT
  linkedLoanId?: string; // สำหรับ REPAYMENT เพื่อระบุว่าคืนยอดไหน
}

export interface Loan {
  id: string;
  borrowerName: string;
  totalAmount: number;
  remainingAmount: number;
  startDate: string;
  status: 'ACTIVE' | 'PAID';
  description: string;
}

export interface RecurringRule {
  id: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: string;
  account: string;
  frequency: Frequency;
  startDate: string;
  lastProcessedDate?: string;
  isActive: boolean;
}

export interface ExtractionResult {
  amount: number;
  date: string;
  description: string;
  memo: string;
  category: string;
  type: TransactionType;
  account: string;
}
