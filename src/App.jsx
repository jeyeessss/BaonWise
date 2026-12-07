import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  LogOut,
  Moon,
  PieChart,
  PiggyBank,
  PlusCircle,
  Receipt,
  ShieldCheck,
  Sun,
  Trash2,
  TrendingDown,
  Wallet
} from 'lucide-react';
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import {
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'firebase/auth';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { auth, googleProvider, db } from './firebase';

ChartJS.register(ArcElement, Tooltip, Legend);

const EXPENSE_CATEGORIES = {
  Food: { color: '#f97316', emoji: '🍔' },
  Transport: { color: '#3b82f6', emoji: '🚌' },
  School: { color: '#8b5cf6', emoji: '📚' },
  Entertainment: { color: '#ec4899', emoji: '🎮' },
  Personal: { color: '#14b8a6', emoji: '🧴' },
  Other: { color: '#64748b', emoji: '📦' }
};

const INCOME_CATEGORIES = {
  'Family / Gift': '🎁 Family / Gift',
  'Side Hustle': '💼 Side Hustle / Gig',
  'Refund / Payback': '🤝 Refund / Payback',
  'Scholarship / Prize': '🎓 Scholarship / Prize',
  'Other Cash': '💵 Other Extra Cash'
};

const TRANSFER_DIRECTIONS = {
  'cash-to-online': '💵 Cash → 📱 Online Wallet',
  'online-to-cash': '📱 Online Wallet → 💵 Cash'
};

const DEFAULT_STATE = {
  allowance: 1500,
  onlineStart: 0,
  cycleDays: 7,
  daysLeft: 5,
  currency: '₱',
  theme: 'light',
  expenses: [],
  incomes: [],
  transfers: [],
  categoryBudgets: {}
};

const LOCAL_SYNC_OWNER_KEY = 'baonwise_sync_owner';

function loadLocalState() {
  try {
    const saved = JSON.parse(localStorage.getItem('baonwise_state'));
    return saved ? { ...DEFAULT_STATE, ...saved } : DEFAULT_STATE;
  } catch {
    return DEFAULT_STATE;
  }
}

function mergeTransactions(localItems, remoteItems) {
  const itemsById = new Map(localItems.map((item) => [item.id, item]));
  remoteItems.forEach((item) => itemsById.set(item.id, item));
  return [...itemsById.values()];
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function currentTime() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function formatTime(time) {
  if (!time) return '';
  const [hour, minute] = time.split(':').map(Number);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const [state, setState] = useState(loadLocalState);
  const [mode, setMode] = useState('expense');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cloudReady, setCloudReady] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [syncRetry, setSyncRetry] = useState(0);
  const stateRef = useRef(state);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', state.theme === 'dark');
  }, [state.theme]);

  useEffect(() => {
    stateRef.current = state;
    localStorage.setItem('baonwise_state', JSON.stringify(state));
  }, [state]);

  useEffect(() => {
    let unsubscribeSnapshot;
    let authGeneration = 0;
    let activeUser;

    const initializeCloud = (signedInUser) => {
      const generation = ++authGeneration;
      setCloudReady(false);
      setSyncError('');
      if (unsubscribeSnapshot) unsubscribeSnapshot();
      unsubscribeSnapshot = undefined;

      if (!signedInUser) return;

      const stateDoc = doc(db, 'users', signedInUser.uid, 'baonwise', 'state');
      const loadCloud = async () => {
        try {
          const remote = await getDoc(stateDoc);
          if (generation !== authGeneration) return;
          if (!remote.exists()) await setDoc(stateDoc, stateRef.current);
          else if (!localStorage.getItem(LOCAL_SYNC_OWNER_KEY)) {
            const remoteState = { ...DEFAULT_STATE, ...remote.data() };
            const localState = stateRef.current;
            const mergedState = {
              ...remoteState,
              expenses: mergeTransactions(localState.expenses, remoteState.expenses),
              incomes: mergeTransactions(localState.incomes, remoteState.incomes),
              transfers: mergeTransactions(localState.transfers, remoteState.transfers)
            };
            if (
              mergedState.expenses.length > remoteState.expenses.length ||
              mergedState.incomes.length > remoteState.incomes.length ||
              mergedState.transfers.length > remoteState.transfers.length
            ) {
              await setDoc(stateDoc, mergedState);
            }
          }
          if (generation !== authGeneration) return;

          unsubscribeSnapshot = onSnapshot(stateDoc, (snapshot) => {
            if (!snapshot.exists()) {
              setCloudReady(false);
              setSyncError('Your cloud data could not be found.');
              return;
            }
            localStorage.setItem(LOCAL_SYNC_OWNER_KEY, signedInUser.uid);
            setState({ ...DEFAULT_STATE, ...snapshot.data() });
            setCloudReady(true);
            setSyncError('');
          }, (error) => {
            setCloudReady(false);
            setSyncError(error.message);
          });
        } catch (error) {
          if (generation === authGeneration) {
            setCloudReady(false);
            setSyncError(error.message);
          }
        }
      };
      void loadCloud();
    };

    const unsubscribeAuth = onAuthStateChanged(auth, (signedInUser) => {
      activeUser = signedInUser;
      setUser(signedInUser);
      setAuthLoading(false);
      initializeCloud(signedInUser);
    }, (error) => {
      setAuthLoading(false);
      setCloudReady(false);
      setSyncError(error.message);
    });
    const retryWhenOnline = () => {
      if (activeUser) initializeCloud(activeUser);
    };
    window.addEventListener('online', retryWhenOnline);

    return () => {
      authGeneration += 1;
      unsubscribeAuth();
      window.removeEventListener('online', retryWhenOnline);
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, [syncRetry]);

  useEffect(() => {
    if (!user || !cloudReady) return;
    const timeout = window.setTimeout(() => {
      setDoc(doc(db, 'users', user.uid, 'baonwise', 'state'), state)
        .then(() => setSyncError(''))
        .catch((error) => setSyncError(error.message));
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [state, user, cloudReady]);

  const balances = useMemo(() => {
    const baseCash = Number(state.allowance) || 0;
    const baseOnline = Number(state.onlineStart) || 0;
    let cashIncome = 0;
    let onlineIncome = 0;
    let cashSpent = 0;
    let onlineSpent = 0;
    let cashToOnline = 0;
    let onlineToCash = 0;

    state.incomes.forEach((item) => {
      if ((item.wallet || 'cash') === 'online') onlineIncome += Number(item.amount) || 0;
      else cashIncome += Number(item.amount) || 0;
    });
    state.expenses.forEach((item) => {
      if ((item.wallet || 'cash') === 'online') onlineSpent += Number(item.amount) || 0;
      else cashSpent += Number(item.amount) || 0;
    });
    state.transfers.forEach((item) => {
      const amount = Number(item.amount) || 0;
      if (item.direction === 'online-to-cash') onlineToCash += amount;
      else cashToOnline += amount;
    });

    const remainingCash = baseCash + cashIncome - cashSpent - cashToOnline + onlineToCash;
    const remainingOnline = baseOnline + onlineIncome - onlineSpent + cashToOnline - onlineToCash;
    const totalBudget = baseCash + baseOnline + cashIncome + onlineIncome;
    const totalSpent = cashSpent + onlineSpent;
    return {
      totalBudget,
      totalSpent,
      remainingCash,
      remainingOnline,
      remainingTotal: remainingCash + remainingOnline,
      totalExtra: cashIncome + onlineIncome
    };
  }, [state]);

  const categoryTotals = useMemo(() => {
    const totals = Object.fromEntries(Object.keys(EXPENSE_CATEGORIES).map((category) => [category, 0]));
    state.expenses.forEach((expense) => {
      totals[expense.category] = (totals[expense.category] || 0) + Number(expense.amount);
    });
    return totals;
  }, [state.expenses]);

  const money = (amount) => `${state.currency}${Number(amount).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

  const addTransaction = (event) => {
    event.preventEvent?.();
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const desc = String(data.get('desc') || '').trim();
    const amount = Number(data.get('amount'));
    if (!desc || !amount || amount <= 0) return;

    const item = {
      id: uid(),
      desc,
      amount,
      date: data.get('date') || today(),
      time: data.get('time') || currentTime()
    };

    setState((previous) => {
      if (mode === 'income') {
        return { ...previous, incomes: [...previous.incomes, { ...item, category: data.get('category'), wallet: data.get('wallet') }] };
      }
      if (mode === 'transfer') {
        return { ...previous, transfers: [...previous.transfers, { ...item, direction: data.get('category') }] };
      }
      return { ...previous, expenses: [...previous.expenses, { ...item, category: data.get('category'), wallet: data.get('wallet') }] };
    });
    event.currentTarget.reset();
  };

  const deleteActivity = (type, id) => {
    setState((previous) => ({
      ...previous,
      [type === 'income' ? 'incomes' : type === 'transfer' ? 'transfers' : 'expenses']:
        (type === 'income' ? previous.incomes : type === 'transfer' ? previous.transfers : previous.expenses)
          .filter((item) => item.id !== id)
    }));
  };

  const activity = useMemo(() => {
    const combined = [
      ...state.expenses.map((item) => ({ ...item, type: 'expense', wallet: item.wallet || 'cash' })),
      ...state.incomes.map((item) => ({ ...item, type: 'income', wallet: item.wallet || 'cash' })),
      ...state.transfers.map((item) => ({ ...item, type: 'transfer' }))
    ];
    return combined
      .filter((item) => {
        if (filter === 'All') return true;
        if (filter === 'WalletCash') return item.type === 'transfer' || item.wallet === 'cash';
        if (filter === 'WalletOnline') return item.type === 'transfer' || item.wallet === 'online';
        if (filter === 'IncomeOnly') return item.type === 'income';
        if (filter === 'ExpenseOnly') return item.type === 'expense';
        if (filter === 'TransferOnly') return item.type === 'transfer';
        return item.type === 'expense' && item.category === filter;
      })
      .filter((item) => item.desc.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => {
        const aTime = Date.parse(`${a.date}T${a.time || '00:00'}`);
        const bTime = Date.parse(`${b.date}T${b.time || '00:00'}`);
        return bTime - aTime;
      });
  }, [state, filter, search]);

  const activeCategories = Object.keys(categoryTotals).filter((category) => categoryTotals[category] > 0);
  const chartData = {
    labels: activeCategories,
    datasets: [{
      data: activeCategories.map((category) => categoryTotals[category]),
      backgroundColor: activeCategories.map((category) => EXPENSE_CATEGORIES[category].color),
      borderWidth: 0
    }]
  };

  const updateBudgetField = (category, value) => {
    setState((previous) => ({
      ...previous,
      categoryBudgets: {
        ...previous.categoryBudgets,
        [category]: Math.max(0, Number(value) || 0)
      }
    }));
  };

  const usedPercent = balances.totalBudget > 0 ? Math.min(100, (balances.totalSpent / balances.totalBudget) * 100) : 0;
  const remainingPercent = Math.max(0, 100 - usedPercent);
  const days = Math.max(1, Number(state.daysLeft) || 1);
  const safeDaily = balances.remainingTotal > 0 ? balances.remainingTotal / days : 0;

  const updateAllowance = (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setState((previous) => ({
      ...previous,
      allowance: Math.max(0, Number(data.get('allowance')) || 0),
      onlineStart: Math.max(0, Number(data.get('onlineStart')) || 0),
      cycleDays: Number(data.get('cycleDays')),
      daysLeft: Math.max(1, Number(data.get('daysLeft')) || 1)
    }));
  };

  const resetCycle = () => {
    if (!window.confirm('Clear all expenses, extra cash, and transfers to start a fresh allowance cycle?')) return;
    setState((previous) => ({
      ...previous,
      onlineStart: balances.remainingOnline > 0 ? Math.max(0, Number(balances.remainingOnline.toFixed(2))) : 0,
      expenses: [],
      incomes: [],
      transfers: [],
      daysLeft: previous.cycleDays
    }));
  };

  const loadSample = () => {
    const date = today();
    setState((previous) => ({
      ...previous,
      allowance: 1200,
      onlineStart: 450,
      cycleDays: 7,
      daysLeft: 4,
      incomes: [{ id: 'inc-1', desc: 'Extra Allowance from Auntie', amount: 300, category: 'Family / Gift', wallet: 'online', date, time: '07:30' }],
      transfers: [{ id: 'trf-1', desc: 'Cash-in to Online Wallet', amount: 200, direction: 'cash-to-online', date, time: '09:00' }],
      expenses: [
        { id: '1', desc: 'Canteen Lunch & Water', amount: 110, category: 'Food', wallet: 'cash', date, time: '12:15' },
        { id: '2', desc: 'Jeepney Roundtrip Fare', amount: 30, category: 'Transport', wallet: 'cash', date, time: '08:05' },
        { id: '3', desc: 'Index Cards & Pen', amount: 45, category: 'School', wallet: 'cash', date, time: '14:20' },
        { id: '4', desc: 'Iced Coffee QR Payment', amount: 95, category: 'Food', wallet: 'online', date, time: '16:45' },
        { id: '5', desc: 'Mobile Data Promo', amount: 99, category: 'Personal', wallet: 'online', date, time: '19:10' }
      ]
    }));
  };

  return (
    <div className="app-shell">
      <header className="navbar">
        <div className="nav-inner">
          <div className="brand">
            <div className="brand-icon"><Wallet /></div>
            <div>
              <h1>BaonWise</h1>
              <p>Smart Student Allowance & Daily Spending Tracker</p>
            </div>
          </div>
          <div className="nav-actions">
            <select aria-label="Currency" value={state.currency} onChange={(event) => setState((p) => ({ ...p, currency: event.target.value }))}>
              {['₱', '$', '€', '£', '¥'].map((currency) => <option key={currency}>{currency}</option>)}
            </select>
            <button className="secondary sample" onClick={loadSample}>Load Sample</button>
            {authLoading ? null : user ? (
              <button className="avatar-button" onClick={() => signOut(auth)} title={user.displayName || 'Sign out'}>
                {user.photoURL ? <img src={user.photoURL} alt="" /> : <span>{user.displayName?.[0] || 'U'}</span>}
                <LogOut size={15} />
              </button>
            ) : (
              <button className="signin" onClick={async () => {
                try {
                  await signInWithPopup(auth, googleProvider);
                } catch (error) {
                  setSyncError(error.message);
                }
              }}>Sign in</button>
            )}
            <button className="icon-button" aria-label="Toggle theme" onClick={() => setState((p) => ({ ...p, theme: p.theme === 'light' ? 'dark' : 'light' }))}>
              {state.theme === 'dark' ? <Sun /> : <Moon />}
            </button>
          </div>
        </div>
      </header>

      <main>
        <section className="card budget-config">
          <form onSubmit={updateAllowance}>
            <div className="config-grid">
              <label>Cash Allowance<div className="input-prefix"><span>{state.currency}</span><input name="allowance" type="number" min="0" step="any" defaultValue={state.allowance} /></div></label>
              <label>Online Wallet Start<div className="input-prefix"><span>{state.currency}</span><input name="onlineStart" type="number" min="0" step="any" defaultValue={state.onlineStart} /></div></label>
              <label>Allowance Cycle<select name="cycleDays" defaultValue={state.cycleDays}><option value="7">Weekly (7 Days)</option><option value="30">Monthly (30 Days)</option></select></label>
              <label>Days Left in Cycle<input name="daysLeft" type="number" min="1" max="31" defaultValue={state.daysLeft} /></label>
            </div>
            <div className="config-actions"><button className="primary" type="submit">Update Budget</button><button className="danger" type="button" onClick={resetCycle}>Reset Cycle</button></div>
          </form>
        </section>

        {!authLoading && <p className={`cloud-status${syncError ? ' error' : ''}`}>
          {syncError
            ? <>{`Sync issue: ${syncError}`} <button className="sync-retry" type="button" onClick={() => setSyncRetry((attempt) => attempt + 1)}>Retry</button></>
            : user
              ? cloudReady ? '✓ Synced to your account' : 'Syncing your account...'
              : 'Sign in with the same Google account on each device to sync your data.'}
        </p>}

        <section className="kpis">
          <div className="card kpi"><div className="kpi-head"><span>Total Budget</span><PiggyBank /></div><strong>{money(balances.totalBudget)}</strong><small>{state.cycleDays === 7 ? 'Weekly' : 'Monthly'} (Cash {money(state.allowance)} • Online {money(state.onlineStart)}{balances.totalExtra > 0 ? ` • +${money(balances.totalExtra)} extra` : ''})</small></div>
          <div className="card kpi"><div className="kpi-head"><span>Total Spent</span><TrendingDown className="rose" /></div><strong className="rose">{money(balances.totalSpent)}</strong><small>{usedPercent.toFixed(0)}% of budget used</small></div>
          <div className="card kpi"><div className="kpi-head"><span>Remaining Balance</span><Coins className="emerald" /></div><strong className={balances.remainingTotal < 0 ? 'rose' : 'emerald'}>{money(balances.remainingTotal)}</strong><small>Cash: {money(balances.remainingCash)} • Online: {money(balances.remainingOnline)}</small><div className="progress"><div className={remainingPercent < 20 ? 'danger-bar' : remainingPercent < 50 ? 'warning-bar' : 'success-bar'} style={{ width: `${remainingPercent}%` }} /></div></div>
          <div className={`daily-card ${balances.remainingTotal < 0 ? 'danger-card' : remainingPercent < 25 ? 'warning-card' : ''}`}><div className="kpi-head"><span>Safe Daily Limit</span><ShieldCheck /></div><strong>{money(safeDaily)}</strong><small>{balances.remainingTotal < 0 ? `Over budget by ${money(Math.abs(balances.remainingTotal))}` : `For ${days} day${days > 1 ? 's' : ''} remaining`}</small></div>
        </section>

        <div className="main-grid">
          <div className="left-column">
            <section className="card">
              <div className="section-heading"><h2><PlusCircle /> {mode === 'expense' ? 'Log Daily Expense' : mode === 'income' ? 'Add Extra Money Received' : 'Transfer Between Wallets'}</h2>
                <div className="tabs"><button className={mode === 'expense' ? 'active expense' : ''} onClick={() => setMode('expense')}>- Expense</button><button className={mode === 'income' ? 'active income' : ''} onClick={() => setMode('income')}>+ Add Cash</button><button className={mode === 'transfer' ? 'active transfer' : ''} onClick={() => setMode('transfer')}>⇄ Transfer</button></div>
              </div>
              <form className="transaction-form" onSubmit={addTransaction}>
                <label>Description<input name="desc" required placeholder={mode === 'expense' ? 'e.g., Lunch at canteen' : mode === 'income' ? 'e.g., Extra cash from Mom' : 'e.g., Cash-in to online wallet'} /></label>
                <label>Amount<input name="amount" type="number" required min="0.01" step="any" placeholder="0.00" /></label>
                <label>{mode === 'expense' ? 'Category' : mode === 'income' ? 'Source' : 'Direction'}<select name="category">{mode === 'expense' ? Object.keys(EXPENSE_CATEGORIES).map((category) => <option key={category} value={category}>{EXPENSE_CATEGORIES[category].emoji} {category}</option>) : mode === 'income' ? Object.entries(INCOME_CATEGORIES).map(([value, label]) => <option key={value} value={value}>{label}</option>) : Object.entries(TRANSFER_DIRECTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                {mode !== 'transfer' && <label>{mode === 'expense' ? 'Paid Using' : 'Received Into'}<select name="wallet"><option value="cash">💵 Cash on Hand</option><option value="online">📱 Online Wallet</option></select></label>}
                <label>Date<input name="date" type="date" required defaultValue={today()} /></label>
                <label>Time<input name="time" type="time" required defaultValue={currentTime()} /></label>
                <button className={`submit full ${mode}`} type="submit">{mode === 'expense' ? '+ Add Expense' : mode === 'income' ? '+ Add to Balance' : '⇄ Record Transfer'}</button>
              </form>
            </section>

            <section className="card activity-card">
              <div className="section-heading activity-heading"><h2><Receipt /> Recent Activity</h2><div className="filters"><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search..." /><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="All">All Activity</option><option value="WalletCash">💵 Cash on Hand</option><option value="WalletOnline">📱 Online Wallet</option><option value="IncomeOnly">💰 Cash Added Only</option><option value="ExpenseOnly">💸 Expenses Only</option><option value="TransferOnly">⇄ Transfers Only</option>{Object.keys(EXPENSE_CATEGORIES).map((category) => <option key={category}>{category}</option>)}</select></div></div>
              <div className="activity-list">
                {activity.length === 0 ? <p className="empty">No matching activity found.</p> : activity.map((item) => {
                  const income = item.type === 'income';
                  const transfer = item.type === 'transfer';
                  const emoji = transfer ? (item.direction === 'online-to-cash' ? '🏧' : '📲') : income ? '💵' : EXPENSE_CATEGORIES[item.category]?.emoji || '📦';
                  return <div className="activity" key={item.id}><div className="activity-main"><span className={`activity-icon ${transfer ? 'sky' : income ? 'emerald-bg' : ''}`}>{emoji}</span><div className="activity-text"><div><strong>{item.desc}</strong><span className="wallet-pill">{transfer ? (item.direction === 'online-to-cash' ? 'Online → Cash' : 'Cash → Online') : item.wallet === 'online' ? 'Online' : 'Cash'}</span></div><small>{transfer ? 'Wallet Transfer' : income ? `Cash Added • ${item.category}` : item.category} • {item.date} • {formatTime(item.time)}</small></div></div><div className="activity-amount"><strong className={income ? 'emerald' : transfer ? 'sky' : ''}>{income ? '+' : !transfer ? '-' : ''}{money(item.amount)}</strong><button aria-label="Delete" onClick={() => deleteActivity(item.type, item.id)}><Trash2 /></button></div></div>;
                })}
              </div>
            </section>
          </div>

          <div className="right-column">
            <section className="card breakdown-card">
              <h2><PieChart /> Spending Breakdown</h2>
              <p className="subtitle">Where your money is going</p>
              {activeCategories.length ? <div className="chart"><Doughnut data={chartData} options={{ responsive: true, maintainAspectRatio: false, cutout: '68%', plugins: { legend: { display: false } } }} /></div> : <div className="chart empty-chart">No expenses logged yet.</div>}
              <div className="category-bars">{Object.keys(EXPENSE_CATEGORIES).map((category) => {
                const value = categoryTotals[category] || 0;
                const percent = balances.totalSpent > 0 ? (value / balances.totalSpent) * 100 : 0;
                return <div className="category-row" key={category}><div><span>{EXPENSE_CATEGORIES[category].emoji} {category}</span><small>{money(value)} ({percent.toFixed(0)}%)</small></div><div className="bar"><span style={{ width: `${percent}%`, background: EXPENSE_CATEGORIES[category].color }} /></div></div>;
              })}</div>
            </section>

            <section className="card budget-card">
              <h2>Category Budgets</h2>
              <p className="subtitle">Set a spending limit for each category</p>
              <div className="category-budget-list">{Object.keys(EXPENSE_CATEGORIES).map((category) => {
                const budget = Number(state.categoryBudgets?.[category] || 0);
                const spent = categoryTotals[category] || 0;
                const percent = budget > 0 ? Math.min(100, (spent / budget) * 100) : 0;
                const warning = budget > 0 && spent >= budget;
                return <div className="budget-row" key={category}><div className="budget-label"><span>{EXPENSE_CATEGORIES[category].emoji} {category}</span><small className={warning ? 'rose' : ''}>{money(spent)} / {budget > 0 ? money(budget) : 'No limit'}</small></div><input aria-label={`${category} budget`} type="number" min="0" step="any" value={budget || ''} placeholder="0.00" onChange={(event) => updateBudgetField(category, event.target.value)} /><div className="bar"><span className={warning ? 'danger-bar' : ''} style={{ width: `${percent}%`, background: warning ? '#ef4444' : EXPENSE_CATEGORIES[category].color }} /></div></div>;
              })}</div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
