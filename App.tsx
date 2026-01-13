
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Plus, 
  Search, 
  Trash2, 
  FileText, 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  Loader2,
  CheckCircle2,
  XCircle,
  Download,
  X,
  PlusCircle,
  Edit3,
  Tags,
  Filter,
  RefreshCw,
  Scan,
  DatabaseBackup,
  FileUp,
  ShieldCheck,
  Settings2,
  Calendar as CalendarIcon,
  LayoutDashboard,
  HandCoins,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronLeft,
  ChevronRight,
  User
} from 'lucide-react';
import { 
  Tooltip, 
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie
} from 'recharts';
import * as XLSX from 'xlsx';
import { Transaction, TransactionType, RecurringRule, Frequency, Loan } from './types';
import { formatCurrency, fileToBase64, generateHash } from './utils/imageUtils';
import { extractReceiptData } from './services/geminiService';
import DashboardCard from './components/DashboardCard';

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];
const DEFAULT_ACCOUNTS = ["เงินสด", "KBank", "SCB", "BBL", "PromptPay", "บัตรเครดิต"];
const DEFAULT_EXPENSE_CATEGORIES = ["อาหาร", "เดินทาง", "ช้อปปิ้ง", "ที่พัก", "บันเทิง", "สุขภาพ", "อื่น ๆ"];
const DEFAULT_INCOME_CATEGORIES = ["เงินเดือน", "โบนัส", "ขายของออนไลน์", "เงินคืน", "อื่น ๆ"];

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'loans' | 'calendar'>('dashboard');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [recurringRules, setRecurringRules] = useState<RecurringRule[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [aiProgress, setAiProgress] = useState({ current: 0, total: 0 });
  const [lastBackup, setLastBackup] = useState<string | null>(localStorage.getItem('smart_expense_last_backup'));
  
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | TransactionType>('ALL');
  const [showFilters, setShowFilters] = useState(false);

  const [accounts, setAccounts] = useState<string[]>(DEFAULT_ACCOUNTS);
  const [expenseCategories, setExpenseCategories] = useState<string[]>(DEFAULT_EXPENSE_CATEGORIES);
  const [incomeCategories, setIncomeCategories] = useState<string[]>(DEFAULT_INCOME_CATEGORIES);

  const [showManualModal, setShowManualModal] = useState(false);
  const [showLoanModal, setShowLoanModal] = useState(false);
  const [showRepaymentModal, setShowRepaymentModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);

  const [manualData, setManualData] = useState({
    date: new Date().toISOString().split('T')[0],
    description: '',
    memo: '',
    amount: '',
    category: '',
    account: '',
    type: TransactionType.EXPENSE
  });

  const [loanData, setLoanData] = useState({
    borrowerName: '',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    description: '',
    account: accounts[0]
  });

  const [repaymentData, setRepaymentData] = useState({
    loanId: '',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    account: accounts[0]
  });

  // Calendar State
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Initial Load & Persistence
  useEffect(() => {
    const savedData = localStorage.getItem('smart_expense_data');
    const savedMeta = localStorage.getItem('smart_expense_meta');
    if (savedData) setTransactions(JSON.parse(savedData));
    if (savedMeta) {
      const meta = JSON.parse(savedMeta);
      setAccounts(meta.accounts || DEFAULT_ACCOUNTS);
      setExpenseCategories(meta.expenseCategories || DEFAULT_EXPENSE_CATEGORIES);
      setIncomeCategories(meta.incomeCategories || DEFAULT_INCOME_CATEGORIES);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('smart_expense_data', JSON.stringify(transactions));
    localStorage.setItem('smart_expense_meta', JSON.stringify({ accounts, expenseCategories, incomeCategories }));
  }, [transactions, accounts, expenseCategories, incomeCategories]);

  // Derived State: Loans
  const loans = useMemo(() => {
    const loanMap = new Map<string, Loan>();
    
    // Process all LOAN transactions to create loan entities
    transactions.filter(t => t.type === TransactionType.LOAN).forEach(t => {
      loanMap.set(t.id, {
        id: t.id,
        borrowerName: t.borrowerName || 'ไม่ระบุชื่อ',
        totalAmount: t.amount,
        remainingAmount: t.amount,
        startDate: t.date,
        status: 'ACTIVE',
        description: t.description
      });
    });

    // Process REPAYMENT transactions to update remaining balances
    transactions.filter(t => t.type === TransactionType.REPAYMENT && t.linkedLoanId).forEach(t => {
      const loan = loanMap.get(t.linkedLoanId!);
      if (loan) {
        loan.remainingAmount -= t.amount;
        if (loan.remainingAmount <= 0) {
          loan.status = 'PAID';
        }
      }
    });

    return Array.from(loanMap.values());
  }, [transactions]);

  const stats = useMemo(() => {
    const income = transactions.filter(t => t.type === TransactionType.INCOME || t.type === TransactionType.REPAYMENT).reduce((s, t) => s + t.amount, 0);
    const expense = transactions.filter(t => t.type === TransactionType.EXPENSE || t.type === TransactionType.LOAN).reduce((s, t) => s + t.amount, 0);
    const totalLent = loans.reduce((s, l) => s + l.remainingAmount, 0);
    return { income, expense, balance: income - expense, totalLent };
  }, [transactions, loans]);

  // Handlers

  // Fix: Implemented handleImageUpload to iterate through selected files, extract data using Gemini, and update transactions.
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setIsProcessingAI(true);
    setAiProgress({ current: 0, total: files.length });
    setError(null);

    try {
      const newTransactions: Transaction[] = [];
      
      for (let i = 0; i < files.length; i++) {
        setAiProgress({ current: i + 1, total: files.length });
        const file = files[i];
        try {
          const base64 = await fileToBase64(file);
          const extracted = await extractReceiptData(base64);
          
          const tx: Transaction = {
            id: crypto.randomUUID(),
            date: extracted.date,
            description: extracted.description,
            memo: extracted.memo,
            amount: extracted.amount,
            category: extracted.category,
            account: extracted.account,
            type: extracted.type,
            createdAt: Date.now()
          };
          newTransactions.push(tx);
        } catch (err) {
          console.error(`Error processing file ${file.name}:`, err);
        }
      }

      if (newTransactions.length > 0) {
        setTransactions(prev => [...newTransactions, ...prev]);
        setSuccess(`สแกนใบเสร็จ ${newTransactions.length} รายการสำเร็จ`);
      } else {
        setError("ไม่สามารถประมวลผลใบเสร็จได้");
      }
    } catch (err) {
      console.error(err);
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อกับ AI");
    } finally {
      setIsProcessingAI(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualData.amount) return;
    const newTx: Transaction = {
      id: editingId || crypto.randomUUID(),
      ...manualData,
      amount: parseFloat(manualData.amount),
      createdAt: Date.now()
    };
    if (editingId) setTransactions(prev => prev.map(t => t.id === editingId ? newTx : t));
    else setTransactions(prev => [newTx, ...prev]);
    setShowManualModal(false);
    setEditingId(null);
  };

  const handleLoanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!loanData.amount || !loanData.borrowerName) return;
    const newTx: Transaction = {
      id: crypto.randomUUID(),
      date: loanData.date,
      description: `ให้กู้ยืม: ${loanData.borrowerName}`,
      memo: loanData.description,
      amount: parseFloat(loanData.amount),
      category: 'เงินกู้',
      account: loanData.account,
      type: TransactionType.LOAN,
      borrowerName: loanData.borrowerName,
      createdAt: Date.now()
    };
    setTransactions(prev => [newTx, ...prev]);
    setShowLoanModal(false);
    setSuccess(`บันทึกการให้กู้ยืมแก่ ${loanData.borrowerName} สำเร็จ`);
  };

  const handleRepaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const loan = loans.find(l => l.id === repaymentData.loanId);
    if (!loan || !repaymentData.amount) return;
    
    const newTx: Transaction = {
      id: crypto.randomUUID(),
      date: repaymentData.date,
      description: `รับคืนเงินจาก: ${loan.borrowerName}`,
      memo: `ชำระคืนสำหรับยอดวันที่ ${loan.startDate}`,
      amount: parseFloat(repaymentData.amount),
      category: 'เงินกู้',
      account: repaymentData.account,
      type: TransactionType.REPAYMENT,
      borrowerName: loan.borrowerName,
      linkedLoanId: loan.id,
      createdAt: Date.now()
    };
    setTransactions(prev => [newTx, ...prev]);
    setShowRepaymentModal(false);
    setSuccess(`บันทึกการรับเงินคืนจาก ${loan.borrowerName} สำเร็จ`);
  };

  const handleBackup = () => {
    const data = { transactions, accounts, expenseCategories, incomeCategories, date: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SmartPay_Backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    setLastBackup(new Date().toLocaleString('th-TH'));
    setSuccess("สำรองข้อมูลสำเร็จ");
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>, mode: 'merge' | 'replace') => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target?.result as string);
        if (mode === 'replace') setTransactions(data.transactions);
        else setTransactions(prev => [...data.transactions.filter((nt: any) => !prev.some(pt => pt.id === nt.id)), ...prev]);
        setSuccess("นำเข้าข้อมูลสำเร็จ");
        setShowImportModal(false);
      } catch { setError("ไฟล์ไม่ถูกต้อง"); }
    };
    reader.readAsText(file);
  };

  // Calendar Helpers
  const daysInMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const firstDayOfMonth = (date: Date) => new Date(date.getFullYear(), date.getMonth(), 1).getDay();

  const getDayTransactions = (day: number) => {
    const dateStr = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return transactions.filter(t => t.date === dateStr);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row text-slate-900 font-['Prompt']">
      {/* AI Processing Overlay */}
      {isProcessingAI && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-white p-10 rounded-3xl shadow-2xl flex flex-col items-center gap-6 max-w-sm w-full animate-in zoom-in-95">
            <Loader2 size={64} className="text-blue-600 animate-spin" />
            <div className="text-center">
              <h3 className="text-xl font-bold">กำลังประมวลผลใบเสร็จ...</h3>
              <p className="text-gray-500 text-sm mt-2">ประมวลผล {aiProgress.current} จาก {aiProgress.total}</p>
            </div>
          </div>
        </div>
      )}

      {/* Manual Entry Modal */}
      {showManualModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowManualModal(false)}></div>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md z-10 overflow-hidden animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-gray-50">
              <h3 className="text-xl font-bold">{editingId ? 'แก้ไขรายการ' : 'เพิ่มรายการ'}</h3>
              <button onClick={() => setShowManualModal(false)}><X /></button>
            </div>
            <form onSubmit={handleManualSubmit} className="p-6 space-y-4">
              <div className="flex bg-gray-100 p-1 rounded-xl">
                <button type="button" onClick={() => setManualData({...manualData, type: TransactionType.EXPENSE})} className={`flex-1 py-2 rounded-lg text-sm font-bold ${manualData.type === TransactionType.EXPENSE ? 'bg-white text-rose-600 shadow-sm' : 'text-gray-500'}`}>รายจ่าย</button>
                <button type="button" onClick={() => setManualData({...manualData, type: TransactionType.INCOME})} className={`flex-1 py-2 rounded-lg text-sm font-bold ${manualData.type === TransactionType.INCOME ? 'bg-white text-emerald-600 shadow-sm' : 'text-gray-500'}`}>รายรับ</button>
              </div>
              <input type="date" required value={manualData.date} onChange={e => setManualData({...manualData, date: e.target.value})} className="w-full p-3 border rounded-xl" />
              <input type="text" placeholder="ชื่อรายการ" required value={manualData.description} onChange={e => setManualData({...manualData, description: e.target.value})} className="w-full p-3 border rounded-xl" />
              <input type="number" step="0.01" placeholder="จำนวนเงิน" required value={manualData.amount} onChange={e => setManualData({...manualData, amount: e.target.value})} className="w-full p-3 border rounded-xl text-right font-bold text-lg" />
              <select value={manualData.category} onChange={e => setManualData({...manualData, category: e.target.value})} className="w-full p-3 border rounded-xl">
                {(manualData.type === TransactionType.EXPENSE ? expenseCategories : incomeCategories).map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <button type="submit" className="w-full py-4 bg-blue-600 text-white rounded-2xl font-bold shadow-lg">บันทึกรายการ</button>
            </form>
          </div>
        </div>
      )}

      {/* Loan Modal */}
      {showLoanModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowLoanModal(false)}></div>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md z-10 animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-purple-50">
              <h3 className="text-xl font-bold text-purple-900 flex items-center gap-2"><HandCoins size={24} /> บันทึกการให้กู้ยืม</h3>
              <button onClick={() => setShowLoanModal(false)}><X /></button>
            </div>
            <form onSubmit={handleLoanSubmit} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-400 uppercase">ชื่อผู้กู้</label>
                <input type="text" required placeholder="ระบุชื่อผู้กู้..." value={loanData.borrowerName} onChange={e => setLoanData({...loanData, borrowerName: e.target.value})} className="w-full p-3 border rounded-xl mt-1" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-400 uppercase">จำนวนเงิน</label>
                  <input type="number" required placeholder="0.00" value={loanData.amount} onChange={e => setLoanData({...loanData, amount: e.target.value})} className="w-full p-3 border rounded-xl mt-1 text-right font-bold" />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 uppercase">วันที่ให้กู้</label>
                  <input type="date" required value={loanData.date} onChange={e => setLoanData({...loanData, date: e.target.value})} className="w-full p-3 border rounded-xl mt-1" />
                </div>
              </div>
              <input type="text" placeholder="คำอธิบายเพิ่มเติม (ถ้ามี)" value={loanData.description} onChange={e => setLoanData({...loanData, description: e.target.value})} className="w-full p-3 border rounded-xl" />
              <button type="submit" className="w-full py-4 bg-purple-600 text-white rounded-2xl font-bold shadow-lg hover:bg-purple-700 transition-all">บันทึกข้อมูลเงินกู้</button>
            </form>
          </div>
        </div>
      )}

      {/* Repayment Modal */}
      {showRepaymentModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowRepaymentModal(false)}></div>
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md z-10 animate-in zoom-in-95">
            <div className="p-6 border-b flex justify-between items-center bg-emerald-50">
              <h3 className="text-xl font-bold text-emerald-900 flex items-center gap-2"><ArrowDownLeft size={24} /> รับคืนเงินกู้</h3>
              <button onClick={() => setShowRepaymentModal(false)}><X /></button>
            </div>
            <form onSubmit={handleRepaymentSubmit} className="p-6 space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-400 uppercase">เลือกรายการเงินกู้</label>
                <select required value={repaymentData.loanId} onChange={e => setRepaymentData({...repaymentData, loanId: e.target.value})} className="w-full p-3 border rounded-xl mt-1">
                  <option value="">เลือกยอดเงินที่ต้องการคืน...</option>
                  {loans.filter(l => l.status === 'ACTIVE').map(l => (
                    <option key={l.id} value={l.id}>{l.borrowerName} (ค้าง {formatCurrency(l.remainingAmount)}) - {l.startDate}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-400 uppercase">จำนวนเงินที่คืน</label>
                  <input type="number" required placeholder="0.00" value={repaymentData.amount} onChange={e => {
                    const l = loans.find(x => x.id === repaymentData.loanId);
                    const val = parseFloat(e.target.value);
                    if (l && val > l.remainingAmount) return; // Prevent overpayment
                    setRepaymentData({...repaymentData, amount: e.target.value});
                  }} className="w-full p-3 border rounded-xl mt-1 text-right font-bold" />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 uppercase">วันที่คืน</label>
                  <input type="date" required value={repaymentData.date} onChange={e => setRepaymentData({...repaymentData, date: e.target.value})} className="w-full p-3 border rounded-xl mt-1" />
                </div>
              </div>
              <button type="submit" className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-bold shadow-lg hover:bg-emerald-700 transition-all">บันทึกการรับคืนเงิน</button>
            </form>
          </div>
        </div>
      )}

      {/* Sidebar */}
      <aside className="w-full md:w-72 bg-white border-r flex flex-col p-6 sticky top-0 h-auto md:h-screen overflow-y-auto z-50">
        <div className="flex items-center gap-3 mb-10">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center text-white shadow-lg"><Wallet size={24} /></div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight">SmartPay AI</h1>
        </div>
        
        <nav className="space-y-2 flex-grow">
          <button onClick={() => setActiveTab('dashboard')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-left transition-all ${activeTab === 'dashboard' ? 'bg-blue-50 text-blue-600 shadow-sm' : 'text-gray-500 hover:bg-gray-50'}`}><LayoutDashboard size={20} /> แดชบอร์ด</button>
          <button onClick={() => setActiveTab('loans')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-left transition-all ${activeTab === 'loans' ? 'bg-purple-50 text-purple-600 shadow-sm' : 'text-gray-500 hover:bg-gray-50'}`}><HandCoins size={20} /> การกู้ยืม</button>
          <button onClick={() => setActiveTab('calendar')} className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-bold text-left transition-all ${activeTab === 'calendar' ? 'bg-amber-50 text-amber-600 shadow-sm' : 'text-gray-500 hover:bg-gray-50'}`}><CalendarIcon size={20} /> ปฏิทิน</button>
          
          <div className="pt-6 pb-2"><span className="px-4 text-[10px] font-bold text-gray-400 uppercase tracking-widest">การจัดการ</span></div>
          <button onClick={() => imageInputRef.current?.click()} className="w-full flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-indigo-600 to-blue-600 text-white rounded-xl font-bold shadow-md hover:scale-[1.02] transition-all"><Scan size={20} /> สแกนใบเสร็จ (AI)</button>
          <button onClick={() => setShowManualModal(true)} className="w-full flex items-center gap-3 px-4 py-3 text-gray-600 hover:bg-gray-50 rounded-xl font-bold transition-all"><PlusCircle size={20} /> ลงรายการเอง</button>
          <button onClick={handleBackup} className="w-full flex items-center gap-3 px-4 py-3 text-emerald-600 hover:bg-emerald-50 rounded-xl font-bold transition-all"><DatabaseBackup size={20} /> สำรองข้อมูล</button>
        </nav>

        <div className="mt-auto pt-6 border-t">
          <div className="p-4 bg-slate-900 rounded-2xl text-white">
            <p className="text-[10px] opacity-60 font-bold uppercase mb-1">ยอดคงเหลือรวม</p>
            <p className="text-xl font-bold">{formatCurrency(stats.balance)}</p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 md:p-8 overflow-auto">
        {/* DashBoard Header Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <DashboardCard title="รายได้รวม" value={formatCurrency(stats.income)} color="text-emerald-600" icon={<TrendingUp size={20} className="text-emerald-600" />} />
          <DashboardCard title="รายจ่ายรวม" value={formatCurrency(stats.expense)} color="text-rose-600" icon={<TrendingDown size={20} className="text-rose-600" />} />
          <DashboardCard title="คงเหลือ" value={formatCurrency(stats.balance)} color="text-blue-600" icon={<Wallet size={20} className="text-blue-600" />} />
          <DashboardCard title="เงินที่คนค้าง" value={formatCurrency(stats.totalLent)} color="text-purple-600" icon={<HandCoins size={20} className="text-purple-600" />} />
        </div>

        {/* Tab Content */}
        {activeTab === 'dashboard' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
             <div className="bg-white rounded-3xl shadow-sm border overflow-hidden">
                <div className="p-6 border-b flex justify-between items-center">
                  <h2 className="text-xl font-bold">รายการล่าสุด</h2>
                  <div className="flex gap-2">
                    <button onClick={() => setShowFilters(!showFilters)} className="p-2 border rounded-xl hover:bg-gray-50"><Filter size={20}/></button>
                  </div>
                </div>
                {/* Transaction List */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-[10px] uppercase font-bold text-gray-400">
                      <tr>
                        <th className="px-6 py-4">ข้อมูลรายการ</th>
                        <th className="px-6 py-4">หมวดหมู่</th>
                        <th className="px-6 py-4 text-right">จำนวนเงิน</th>
                        <th className="px-6 py-4">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {transactions.slice(0, 10).map(t => (
                        <tr key={t.id} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-3">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                                t.type === TransactionType.INCOME ? 'bg-emerald-50 text-emerald-600' : 
                                t.type === TransactionType.EXPENSE ? 'bg-rose-50 text-rose-600' :
                                t.type === TransactionType.LOAN ? 'bg-purple-50 text-purple-600' : 'bg-blue-50 text-blue-600'
                              }`}>
                                {t.type === TransactionType.INCOME ? <ArrowDownLeft size={20}/> : 
                                 t.type === TransactionType.EXPENSE ? <ArrowUpRight size={20}/> : 
                                 <HandCoins size={20}/>}
                              </div>
                              <div>
                                <p className="font-bold text-gray-800">{t.description}</p>
                                <p className="text-[10px] text-gray-400">{t.date} • {t.account}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-6 py-4">
                            <span className="px-2 py-1 rounded-lg bg-slate-100 text-[10px] font-bold text-slate-600">{t.category}</span>
                          </td>
                          <td className={`px-6 py-4 text-right font-bold ${
                            t.type === TransactionType.INCOME || t.type === TransactionType.REPAYMENT ? 'text-emerald-600' : 'text-rose-600'
                          }`}>
                            {t.type === TransactionType.INCOME || t.type === TransactionType.REPAYMENT ? '+' : '-'}{formatCurrency(t.amount)}
                          </td>
                          <td className="px-6 py-4">
                            <button onClick={() => setTransactions(prev => prev.filter(x => x.id !== t.id))} className="text-gray-300 hover:text-rose-500"><Trash2 size={18}/></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
             </div>
          </div>
        )}

        {activeTab === 'loans' && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold flex items-center gap-3"><HandCoins className="text-purple-600" /> การกู้ยืมและคืนเงิน</h2>
              <div className="flex gap-3">
                <button onClick={() => setShowRepaymentModal(true)} className="px-4 py-2 bg-emerald-50 text-emerald-600 rounded-xl font-bold flex items-center gap-2 border border-emerald-100 hover:bg-emerald-100 transition-all"><ArrowDownLeft size={18}/> บันทึกการรับเงินคืน</button>
                <button onClick={() => setShowLoanModal(true)} className="px-4 py-2 bg-purple-600 text-white rounded-xl font-bold flex items-center gap-2 shadow-lg hover:bg-purple-700 transition-all"><Plus size={18}/> ให้กู้ยืมใหม่</button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {loans.map(loan => (
                <div key={loan.id} className={`bg-white rounded-3xl p-6 border shadow-sm relative overflow-hidden ${loan.status === 'PAID' ? 'opacity-60' : ''}`}>
                  {loan.status === 'PAID' && (
                    <div className="absolute top-4 right-4 bg-emerald-100 text-emerald-600 px-3 py-1 rounded-full text-[10px] font-bold flex items-center gap-1"><CheckCircle2 size={12}/> ชำระครบแล้ว</div>
                  )}
                  <div className="flex items-center gap-4 mb-6">
                    <div className="w-12 h-12 bg-purple-50 text-purple-600 rounded-2xl flex items-center justify-center"><User size={24}/></div>
                    <div>
                      <p className="text-xs text-gray-400 font-bold uppercase">ผู้กู้</p>
                      <h4 className="text-lg font-bold text-gray-800">{loan.borrowerName}</h4>
                    </div>
                  </div>
                  
                  <div className="space-y-3 mb-6">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-500">ยอดเงินต้น</span>
                      <span className="font-bold">{formatCurrency(loan.totalAmount)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-500">ยอดค้างชำระ</span>
                      <span className={`font-black ${loan.status === 'ACTIVE' ? 'text-rose-600' : 'text-gray-400'}`}>{formatCurrency(loan.remainingAmount)}</span>
                    </div>
                  </div>

                  <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mb-6">
                    <div 
                      className="bg-emerald-500 h-full transition-all duration-500" 
                      style={{ width: `${((loan.totalAmount - loan.remainingAmount) / loan.totalAmount) * 100}%` }}
                    ></div>
                  </div>

                  <div className="flex justify-between items-center text-[10px] font-bold text-gray-400">
                    <span className="flex items-center gap-1"><CalendarIcon size={12}/> เริ่ม: {loan.startDate}</span>
                    <button className="text-blue-500 hover:underline">ดูประวัติการคืน</button>
                  </div>
                </div>
              ))}
              {loans.length === 0 && (
                <div className="col-span-full py-20 bg-white rounded-3xl border border-dashed flex flex-col items-center justify-center text-gray-400 gap-4">
                  <HandCoins size={48} className="opacity-20" />
                  <p>ยังไม่มีข้อมูลการกู้ยืม</p>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'calendar' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 space-y-8">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold flex items-center gap-3"><CalendarIcon className="text-amber-500" /> ปฏิทินการเงิน</h2>
              <div className="flex items-center gap-4 bg-white p-2 rounded-2xl border">
                <button onClick={() => setCurrentMonth(new Date(currentMonth.setMonth(currentMonth.getMonth() - 1)))} className="p-2 hover:bg-slate-50 rounded-xl"><ChevronLeft/></button>
                <span className="font-bold min-w-[150px] text-center">
                  {currentMonth.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}
                </span>
                <button onClick={() => setCurrentMonth(new Date(currentMonth.setMonth(currentMonth.getMonth() + 1)))} className="p-2 hover:bg-slate-50 rounded-xl"><ChevronRight/></button>
              </div>
            </div>

            <div className="bg-white rounded-3xl border shadow-sm overflow-hidden">
              <div className="grid grid-cols-7 border-b">
                {['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'].map(d => (
                  <div key={d} className="py-4 text-center text-[10px] font-bold text-gray-400 uppercase">{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 h-[600px]">
                {/* Empty days before month start */}
                {Array.from({ length: firstDayOfMonth(currentMonth) }).map((_, i) => (
                  <div key={`empty-${i}`} className="border-r border-b bg-slate-50/30"></div>
                ))}
                {/* Days of month */}
                {Array.from({ length: daysInMonth(currentMonth) }).map((_, i) => {
                  const day = i + 1;
                  const dayTxs = getDayTransactions(day);
                  const income = dayTxs.filter(t => t.type === TransactionType.INCOME || t.type === TransactionType.REPAYMENT).reduce((s, t) => s + t.amount, 0);
                  const expense = dayTxs.filter(t => t.type === TransactionType.EXPENSE || t.type === TransactionType.LOAN).reduce((s, t) => s + t.amount, 0);
                  
                  return (
                    <div key={day} className="border-r border-b p-2 flex flex-col gap-1 hover:bg-slate-50 transition-colors cursor-pointer group">
                      <span className="text-xs font-bold text-gray-400 group-hover:text-blue-600">{day}</span>
                      <div className="flex-grow space-y-1">
                        {income > 0 && (
                          <div className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-1 rounded truncate">+{formatCurrency(income)}</div>
                        )}
                        {expense > 0 && (
                          <div className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1 rounded truncate">-{formatCurrency(expense)}</div>
                        )}
                      </div>
                      <div className="flex gap-1">
                        {dayTxs.some(t => t.type === TransactionType.LOAN) && <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>}
                        {dayTxs.some(t => t.type === TransactionType.REPAYMENT) && <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Inputs (Hidden) */}
      <input type="file" ref={imageInputRef} accept="image/*" multiple onChange={handleImageUpload} className="hidden" />
    </div>
  );
};

export default App;
