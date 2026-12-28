import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Minus,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import type {
  Category,
  NotificationItem,
  PaymentMethod,
  Product,
  SaleRecord,
  Supplier,
  UndoAction,
  UserPublic,
} from '../types';
import { api, downloadCsv, formatDateTime, formatMoney, formatShortDate } from '../lib/api';

interface AdminProduct extends Product {
  isExpired: boolean;
  isExpiringSoon: boolean;
  isLowStock: boolean;
}

/* ==================== POINT OF SALE (POS) ==================== */
export const PosView: React.FC<{
  products: AdminProduct[];
  onCompleted: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ products, onCompleted, onToast }) => {
  const [query, setQuery] = useState('');
  const [cart, setCart] = useState<{ product: AdminProduct; qty: number }[]>([]);
  const [discountPct, setDiscountPct] = useState('0');
  const [taxPct, setTaxPct] = useState('5');
  const [payment, setPayment] = useState<PaymentMethod>('Cash');
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [receipt, setReceipt] = useState<SaleRecord | null>(null);
  const [history, setHistory] = useState<SaleRecord[]>([]);
  const [busy, setBusy] = useState(false);

  async function loadPosHistory() {
    try {
      const res = await api<{ sales: SaleRecord[] }>('/api/admin/sales?period=all');
      setHistory(res.sales.filter((s) => s.source === 'pos').slice(0, 12));
    } catch {
      // ignore initial quiet failure
    }
  }

  useEffect(() => {
    loadPosHistory();
  }, []);

  const filtered = products.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      String(p.id) === q
    );
  });

  function addItem(p: AdminProduct) {
    if (p.isExpired) { onToast(`${p.name} is expired and blocked from sale.`, 'error'); return; }
    if (p.quantity <= 0) { onToast(`${p.name} is out of stock.`, 'error'); return; }
    setCart((prev) => {
      const found = prev.find((i) => i.product.id === p.id);
      const next = (found?.qty || 0) + 1;
      if (next > p.quantity) {
        onToast(`Only ${p.quantity} available.`, 'error');
        return prev;
      }
      if (found) return prev.map((i) => (i.product.id === p.id ? { ...i, qty: next } : i));
      return [...prev, { product: p, qty: 1 }];
    });
  }

  function changeQty(pid: number, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== pid) return i;
          const next = i.qty + delta;
          if (next > i.product.quantity) return i;
          return { ...i, qty: next };
        })
        .filter((i) => i.qty > 0)
    );
  }

  const subtotal = cart.reduce((s, i) => s + i.product.price * i.qty, 0);
  const discAmt = (subtotal * Math.min(100, Math.max(0, Number(discountPct) || 0))) / 100;
  const taxAmt = ((subtotal - discAmt) * Math.min(50, Math.max(0, Number(taxPct) || 0))) / 100;
  const total = subtotal - discAmt + taxAmt;

  async function completeSale() {
    if (cart.length === 0) return;
    setBusy(true);
    try {
      const res = await api<{ sale: SaleRecord; message: string }>('/api/admin/pos/checkout', {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map((i) => ({ productId: i.product.id, quantity: i.qty })),
          discountPercent: Number(discountPct) || 0,
          taxPercent: Number(taxPct) || 0,
          paymentMethod: payment,
          customerName,
        }),
      });
      setReceipt(res.sale);
      setCart([]);
      onToast(res.message);
      onCompleted();
      loadPosHistory();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'POS checkout failed.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="no-print">
        <h1 className="text-2xl font-bold text-slate-900">Point of Sale</h1>
        <p className="text-sm text-slate-500 mt-0.5">Search by name, ID, or barcode/SKU. Sales deduct inventory immediately.</p>
      </div>

      <div className="no-print grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Scan SKU / barcode or type product name..."
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <div className="grid sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
            {filtered.map((p) => {
              const blocked = p.isExpired || p.quantity === 0;
              return (
                <button
                  key={p.id}
                  disabled={blocked}
                  onClick={() => addItem(p)}
                  className="text-left p-3.5 rounded-lg border border-slate-200 hover:border-blue-600 hover:bg-blue-50/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-sm font-semibold text-slate-900 line-clamp-1">{p.name}</span>
                    <span className="text-xs font-mono font-bold text-slate-900 shrink-0">{formatMoney(p.price)}</span>
                  </div>
                  <p className="text-xs text-slate-500 font-mono mt-1">
                    {p.sku} · {p.isExpired ? 'Expired' : `${p.quantity} in stock`}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Current Receipt</h2>
          <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
            {cart.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">Click products on the left to add them to the cart.</p>
            ) : (
              cart.map((item) => (
                <div key={item.product.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{item.product.name}</p>
                    <p className="font-mono text-slate-500">{formatMoney(item.product.price * item.qty)}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button onClick={() => changeQty(item.product.id, -1)} className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center"><Minus className="w-3 h-3" /></button>
                    <span className="w-5 text-center font-mono font-semibold">{item.qty}</span>
                    <button onClick={() => changeQty(item.product.id, 1)} className="w-6 h-6 rounded border border-slate-200 flex items-center justify-center"><Plus className="w-3 h-3" /></button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs pt-2 border-t border-slate-100">
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Discount (%)</label>
              <input type="number" min="0" max="100" value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded" />
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Tax (%)</label>
              <input type="number" min="0" max="50" value={taxPct} onChange={(e) => setTaxPct(e.target.value)} className="w-full px-2.5 py-1.5 font-mono border border-slate-200 rounded" />
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Payment</label>
              <select value={payment} onChange={(e) => setPayment(e.target.value as PaymentMethod)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded bg-white">
                <option value="Cash">Cash</option>
                <option value="Card">Card</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Customer</label>
              <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-200 rounded" />
            </div>
          </div>

          <div className="space-y-1 text-xs pt-3 border-t border-slate-100 font-mono tabular-nums">
            <div className="flex justify-between text-slate-600"><span>Subtotal</span><span>{formatMoney(subtotal)}</span></div>
            <div className="flex justify-between text-slate-600"><span>Discount</span><span>-{formatMoney(discAmt)}</span></div>
            <div className="flex justify-between text-slate-600"><span>Tax</span><span>+{formatMoney(taxAmt)}</span></div>
            <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200"><span>Total</span><span>{formatMoney(total)}</span></div>
          </div>

          <button
            disabled={cart.length === 0 || busy}
            onClick={completeSale}
            className="w-full py-2.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-semibold disabled:opacity-50"
          >
            {busy ? 'Processing...' : 'Complete Sale & Generate Receipt'}
          </button>
        </div>
      </div>

      {/* Printable Receipt Card */}
      {receipt && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-md">
          <div className="flex justify-between items-start border-b border-slate-200 pb-3">
            <div>
              <h3 className="font-bold text-slate-900">Smart Shop Receipt</h3>
              <p className="text-xs font-mono text-slate-500">Invoice #{receipt.invoiceNo} · {receipt.orderRef}</p>
              <p className="text-xs text-slate-500">{formatDateTime(receipt.dateTime)}</p>
            </div>
            <button onClick={() => window.print()} className="no-print px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
          <div className="divide-y divide-slate-100 text-xs py-2">
            {receipt.items.map((item) => (
              <div key={item.productId} className="py-1.5 flex justify-between">
                <span>{item.name} × {item.quantity}</span>
                <span className="font-mono tabular-nums">{formatMoney(item.lineTotal)}</span>
              </div>
            ))}
          </div>
          <div className="pt-2 border-t border-slate-200 text-xs font-mono space-y-1">
            <div className="flex justify-between"><span>Subtotal</span><span>{formatMoney(receipt.subtotal)}</span></div>
            <div className="flex justify-between"><span>Discount</span><span>-{formatMoney(receipt.discount)}</span></div>
            <div className="flex justify-between"><span>Tax</span><span>{formatMoney(receipt.tax)}</span></div>
            <div className="flex justify-between font-bold text-sm pt-1"><span>Total ({receipt.paymentMethod})</span><span>{formatMoney(receipt.total)}</span></div>
          </div>
        </div>
      )}

      {/* Recent POS Transactions */}
      <div className="no-print bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Recent POS Transactions</h3>
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Invoice</th>
              <th className="py-2.5 px-4 font-semibold">Customer</th>
              <th className="py-2.5 px-4 font-semibold">Method</th>
              <th className="py-2.5 px-4 font-semibold text-right">Total</th>
              <th className="py-2.5 px-4 font-semibold">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {history.map((s) => (
              <tr key={s.id} onClick={() => setReceipt(s)} className="hover:bg-slate-50 cursor-pointer">
                <td className="py-2.5 px-4 font-mono font-semibold text-[#1d4ed8]">#{s.invoiceNo}</td>
                <td className="py-2.5 px-4">{s.customerName}</td>
                <td className="py-2.5 px-4">{s.paymentMethod}</td>
                <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatMoney(s.total)}</td>
                <td className="py-2.5 px-4 font-mono text-slate-500">{formatDateTime(s.dateTime)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ==================== SALES & REPORTS ==================== */
interface SalesReport {
  totalRevenue: number;
  transactionCount: number;
  onlineRevenue: number;
  posRevenue: number;
  onlineCount: number;
  posCount: number;
  bestSelling: { name: string; sku: string; qty: number; revenue: number }[];
  leastSelling: { name: string; sku: string; qty: number; revenue: number }[];
  categoryBreakdown: { category: string; revenue: number }[];
  sales: SaleRecord[];
}

export const ReportsView: React.FC<{ onToast: (msg: string, type?: 'success' | 'error') => void }> = ({ onToast }) => {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<SalesReport | null>(null);

  async function load() {
    try {
      const qs = new URLSearchParams({ period, from, to });
      const data = await api<SalesReport>(`/api/admin/sales?${qs.toString()}`);
      setReport(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load reports.', 'error');
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, from, to]);

  async function handleCsv() {
    try {
      const qs = new URLSearchParams({ period, from, to });
      await downloadCsv(`/api/admin/sales/export-csv?${qs.toString()}`, `smart-shop-sales-${period}.csv`);
      onToast('CSV report downloaded.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  }

  const maxCat = Math.max(1, ...(report?.categoryBreakdown.map((c) => c.revenue) || [1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Sales & Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">Filter by timeframe, compare Online vs POS revenue, and export CSV or PDF.</p>
        </div>
        <div className="no-print flex items-center gap-2">
          <button onClick={handleCsv} className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button onClick={() => window.print()} className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5">
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-3">
        <div className="flex p-1 bg-slate-200/70 rounded-lg">
          {(['daily', 'weekly', 'monthly', 'all'] as const).map((p) => (
            <button
              key={p}
              onClick={() => { setPeriod(p); setFrom(''); setTo(''); }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize ${period === p ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'}`}
            >
              {p === 'all' ? 'All Time' : p}
            </button>
          ))}
        </div>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" />
        <span className="text-xs text-slate-400">to</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg" />
      </div>

      {report && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">Total Revenue</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-2">{formatMoney(report.totalRevenue)}</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">Transactions</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-2">{report.transactionCount}</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">Online Orders</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-2 text-[#1d4ed8]">{formatMoney(report.onlineRevenue)}</p>
              <p className="text-xs text-slate-400 mt-1 tabular-nums">{report.onlineCount} transactions</p>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <p className="text-xs text-slate-500">POS Sales</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-2 text-slate-900">{formatMoney(report.posRevenue)}</p>
              <p className="text-xs text-slate-400 mt-1 tabular-nums">{report.posCount} transactions</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Best-Selling Products</h3>
              <div className="space-y-2 text-xs">
                {report.bestSelling.length === 0 ? <p className="text-slate-500">No sales in range.</p> : report.bestSelling.map((b) => (
                  <div key={b.sku} className="flex justify-between gap-2">
                    <span className="truncate font-medium text-slate-800">{b.name}</span>
                    <span className="font-mono tabular-nums shrink-0 text-slate-600">{b.qty} sold · {formatMoney(b.revenue)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Least-Selling Products</h3>
              <div className="space-y-2 text-xs">
                {report.leastSelling.length === 0 ? <p className="text-slate-500">No sales in range.</p> : report.leastSelling.map((b) => (
                  <div key={b.sku} className="flex justify-between gap-2">
                    <span className="truncate font-medium text-slate-800">{b.name}</span>
                    <span className="font-mono tabular-nums shrink-0 text-slate-600">{b.qty} sold</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-3">Revenue by Category</h3>
              <div className="space-y-3 text-xs">
                {report.categoryBreakdown.map((c) => (
                  <div key={c.category}>
                    <div className="flex justify-between mb-1">
                      <span className="font-medium text-slate-800">{c.category}</span>
                      <span className="font-mono tabular-nums">{formatMoney(c.revenue)}</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div style={{ width: `${(c.revenue / maxCat) * 100}%` }} className="h-full bg-[#1d4ed8]" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Invoice</th>
                  <th className="py-3 px-4 font-semibold">Source</th>
                  <th className="py-3 px-4 font-semibold">Customer</th>
                  <th className="py-3 px-4 font-semibold">Payment</th>
                  <th className="py-3 px-4 font-semibold text-right">Total</th>
                  <th className="py-3 px-4 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.sales.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">#{s.invoiceNo}</td>
                    <td className="py-2.5 px-4 uppercase font-medium text-slate-600">{s.source}</td>
                    <td className="py-2.5 px-4">{s.customerName}</td>
                    <td className="py-2.5 px-4">{s.paymentMethod}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">{formatMoney(s.total)}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{formatDateTime(s.dateTime)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

/* ==================== NOTIFICATIONS ==================== */
export const NotificationsView: React.FC<{
  onChanged: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ onChanged, onToast }) => {
  const [items, setItems] = useState<NotificationItem[]>([]);

  async function load() {
    try {
      const list = await api<NotificationItem[]>('/api/admin/notifications');
      setItems(list);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load notifications.', 'error');
    }
  }

  useEffect(() => { load(); }, []);

  async function markAllRead() {
    await api('/api/admin/notifications/read-all', { method: 'PATCH' });
    load();
    onChanged();
    onToast('All alerts marked read.');
  }

  async function markRead(id: number) {
    await api(`/api/admin/notifications/${id}/read`, { method: 'PATCH' });
    load();
    onChanged();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-500 mt-0.5">Low stock, out-of-stock, expiry warnings, new orders, and sales alerts.</p>
        </div>
        <button onClick={markAllRead} className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold">
          Mark All Read
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
        {items.length === 0 ? (
          <p className="p-10 text-center text-sm text-slate-500">No notifications right now.</p>
        ) : (
          items.map((n) => (
            <div key={n.id} className={`p-4 flex items-start justify-between gap-4 ${n.read ? 'opacity-65' : 'bg-blue-50/20'}`}>
              <div>
                <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                <p className="text-[11px] font-mono text-slate-400 mt-1">{formatDateTime(n.createdAt)}</p>
              </div>
              {!n.read && (
                <button onClick={() => markRead(n.id)} className="px-2.5 py-1 rounded border border-slate-200 bg-white text-xs font-semibold text-slate-700 flex items-center gap-1 shrink-0">
                  <Check className="w-3 h-3" /> Read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ==================== DSA EXPLORER (Viva-Ready) ==================== */
export const DsaLabView: React.FC<{ onToast: (msg: string, type?: 'success' | 'error') => void }> = ({ onToast }) => {
  const [status, setStatus] = useState<{
    arrayLength: number;
    undoStack: UndoAction[];
    undoPeek: UndoAction | null;
    orderQueue: string[];
    orderQueuePeek: string | null;
    hashSetSize: number;
    sampleSkus: string[];
  } | null>(null);

  const [linQ, setLinQ] = useState('Milk');
  const [linRes, setLinRes] = useState<{ checkedCount: number; matches: Product[] } | null>(null);

  const [binId, setBinId] = useState('5');
  const [binRes, setBinRes] = useState<{
    found: Product | null;
    sortedIndex: number;
    steps: { step: number; low: number; mid: number; high: number; midId: number; comparison: string }[];
  } | null>(null);

  const [sortAlgo, setSortAlgo] = useState<'bubble' | 'selection' | 'insertion'>('bubble');
  const [sortBy, setSortBy] = useState<'price' | 'name'>('price');
  const [sortRes, setSortRes] = useState<{ comparisons: number; swapsOrShifts: number; items: Product[] } | null>(null);

  const [hashId, setHashId] = useState('3');
  const [hashRes, setHashRes] = useState<{ bucket: number; exists: boolean; product: Product | null } | null>(null);

  const [skuInput, setSkuInput] = useState('DRY-1001');
  const [skuRes, setSkuRes] = useState<{ exists: boolean; size: number } | null>(null);

  async function loadStatus() {
    try {
      const s = await api<NonNullable<typeof status>>('/api/admin/dsa/status');
      setStatus(s);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load DSA state.', 'error');
    }
  }

  useEffect(() => { loadStatus(); }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">DSA Explorer</h1>
        <p className="text-sm text-slate-500 mt-0.5">Live demonstration of all beginner-friendly data structures and manual algorithms running on the backend.</p>
      </div>

      {status && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-slate-500">Product Array Length</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{status.arrayLength}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-slate-500">Undo Stack (LIFO)</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{status.undoStack.length}</p>
            <p className="text-slate-500 mt-1 truncate">Top: {status.undoPeek?.label || 'Empty'}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-slate-500">Order Queue (FIFO)</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{status.orderQueue.length}</p>
            <p className="text-slate-500 mt-1 truncate">Front: {status.orderQueuePeek || 'Empty'}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-slate-500">SKU HashSet Size</p>
            <p className="text-2xl font-bold font-mono tabular-nums mt-1">{status.hashSetSize}</p>
            <p className="text-slate-500 mt-1">Prevents duplicate SKUs</p>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Binary Search */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Binary Search by Product ID</h2>
          <p className="text-xs text-slate-500">Array is sorted by ID first, then halved each step.</p>
          <div className="flex gap-2">
            <input type="number" value={binId} onChange={(e) => setBinId(e.target.value)} className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg" />
            <button
              onClick={async () => {
                try { setBinRes(await api(`/api/admin/dsa/binary-search?id=${binId}`)); }
                catch (err) { onToast(err instanceof Error ? err.message : 'Search failed.', 'error'); }
              }}
              className="px-4 py-2 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
            >
              Run Binary Search
            </button>
          </div>
          {binRes && (
            <div className="text-xs space-y-1.5 font-mono bg-slate-50 p-3 rounded-lg border border-slate-200">
              {binRes.steps.map((st) => (
                <div key={st.step}>
                  Step {st.step}: low={st.low}, mid={st.mid} (ID {st.midId}), high={st.high} → {st.comparison}
                </div>
              ))}
              <div className="font-semibold text-slate-900 pt-1">
                Result: {binRes.found ? `${binRes.found.name} (sorted idx ${binRes.sortedIndex})` : 'Not found'}
              </div>
            </div>
          )}
        </div>

        {/* Linear Search */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Linear Search (Name, SKU, or ID)</h2>
          <p className="text-xs text-slate-500">Checks each array element one by one from index 0.</p>
          <div className="flex gap-2">
            <input value={linQ} onChange={(e) => setLinQ(e.target.value)} className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <button
              onClick={async () => {
                try { setLinRes(await api(`/api/admin/dsa/linear-search?q=${encodeURIComponent(linQ)}`)); }
                catch (err) { onToast(err instanceof Error ? err.message : 'Search failed.', 'error'); }
              }}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
            >
              Run Linear Search
            </button>
          </div>
          {linRes && (
            <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-1">
              <p className="font-mono">Checked {linRes.checkedCount} elements · Found {linRes.matches.length} match(es)</p>
              <p className="text-slate-700">{linRes.matches.map((m) => m.name).join(', ') || 'No matches'}</p>
            </div>
          )}
        </div>

        {/* Manual Sorting Comparison */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Sorting Algorithms (Manual Loops)</h2>
          <div className="flex flex-wrap gap-2">
            <select value={sortAlgo} onChange={(e) => setSortAlgo(e.target.value as 'bubble' | 'selection' | 'insertion')} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="bubble">Bubble Sort</option>
              <option value="selection">Selection Sort</option>
              <option value="insertion">Insertion Sort</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'price' | 'name')} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="price">By Price</option>
              <option value="name">By Name</option>
            </select>
            <button
              onClick={async () => {
                try { setSortRes(await api(`/api/admin/dsa/sort?algorithm=${sortAlgo}&by=${sortBy}&order=asc`)); }
                catch (err) { onToast(err instanceof Error ? err.message : 'Sort failed.', 'error'); }
              }}
              className="px-4 py-2 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold"
            >
              Run Sort
            </button>
          </div>
          {sortRes && (
            <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-2">
              <p className="font-mono font-semibold text-slate-900">
                Comparisons: {sortRes.comparisons} · Swaps/Shifts: {sortRes.swapsOrShifts}
              </p>
              <div className="divide-y divide-slate-200">
                {sortRes.items.slice(0, 5).map((p) => (
                  <div key={p.id} className="py-1 flex justify-between">
                    <span>{p.name}</span>
                    <span className="font-mono">{formatMoney(p.price)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* HashMap & HashSet */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="space-y-2">
            <h2 className="text-sm font-bold text-slate-900">HashMap Lookup by ID</h2>
            <div className="flex gap-2">
              <input type="number" value={hashId} onChange={(e) => setHashId(e.target.value)} className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg" />
              <button
                onClick={async () => {
                  try { setHashRes(await api(`/api/admin/dsa/hashmap?id=${hashId}`)); }
                  catch (err) { onToast(err instanceof Error ? err.message : 'Lookup failed.', 'error'); }
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                get(id)
              </button>
            </div>
            {hashRes && (
              <p className="text-xs font-mono text-slate-700">
                bucket={hashRes.bucket} · containsKey={String(hashRes.exists)} · {hashRes.product?.name || 'null'}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <h2 className="text-sm font-bold text-slate-900">HashSet Duplicate SKU Check</h2>
            <div className="flex gap-2">
              <input value={skuInput} onChange={(e) => setSkuInput(e.target.value)} className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg" />
              <button
                onClick={async () => {
                  try { setSkuRes(await api(`/api/admin/dsa/hashset?sku=${encodeURIComponent(skuInput)}`)); }
                  catch (err) { onToast(err instanceof Error ? err.message : 'Check failed.', 'error'); }
                }}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                contains(sku)
              </button>
            </div>
            {skuRes && (
              <p className="text-xs font-mono text-slate-700">
                contains(&quot;{skuInput}&quot;) = {String(skuRes.exists)} ({skuRes.exists ? 'Duplicate blocked' : 'Available'})
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ==================== CATEGORIES, SUPPLIERS & CUSTOMERS ==================== */
export const MetaView: React.FC<{
  onChanged: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}> = ({ onChanged, onToast }) => {
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [customers, setCustomers] = useState<Array<UserPublic & { orderCount: number }>>([]);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supEmail, setSupEmail] = useState('');

  async function load() {
    const [c, s, u] = await Promise.all([
      api<Category[]>('/api/admin/categories'),
      api<Supplier[]>('/api/admin/suppliers'),
      api<Array<UserPublic & { orderCount: number }>>('/api/admin/customers'),
    ]);
    setCategories(c);
    setSuppliers(s);
    setCustomers(u);
  }

  useEffect(() => { load(); }, []);

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name: catName, description: catDesc }) });
      setCatName(''); setCatDesc('');
      load(); onChanged(); onToast('Category added.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed.', 'error');
    }
  }

  async function addSupplier(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/api/admin/suppliers', { method: 'POST', body: JSON.stringify({ name: supName, contact: supContact, email: supEmail }) });
      setSupName(''); setSupContact(''); setSupEmail('');
      load(); onChanged(); onToast('Supplier added.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed.', 'error');
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Suppliers, Categories & Customers</h1>
        <p className="text-sm text-slate-500 mt-0.5">Persisted to categories.json, suppliers.json, and customers.json.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Categories</h2>
          <form onSubmit={addCategory} className="flex gap-2">
            <input required placeholder="Category name" value={catName} onChange={(e) => setCatName(e.target.value)} className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input placeholder="Short note" value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <button type="submit" className="px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">Add</button>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {categories.map((c) => (
              <div key={c.id} className="py-2 flex justify-between items-center">
                <div><span className="font-semibold text-slate-900">{c.name}</span> <span className="text-slate-500">— {c.description}</span></div>
                <button onClick={async () => { await api(`/api/admin/categories/${c.id}`, { method: 'DELETE' }); load(); onChanged(); }} className="text-slate-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Suppliers</h2>
          <form onSubmit={addSupplier} className="grid grid-cols-3 gap-2">
            <input required placeholder="Supplier name" value={supName} onChange={(e) => setSupName(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <input placeholder="Phone" value={supContact} onChange={(e) => setSupContact(e.target.value)} className="px-3 py-2 text-xs border border-slate-200 rounded-lg" />
            <div className="flex gap-1.5">
              <input placeholder="Email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="flex-1 min-w-0 px-2.5 py-2 text-xs border border-slate-200 rounded-lg" />
              <button type="submit" className="px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold shrink-0">Add</button>
            </div>
          </form>
          <div className="divide-y divide-slate-100 text-xs">
            {suppliers.map((s) => (
              <div key={s.id} className="py-2 flex justify-between items-center">
                <div><span className="font-semibold text-slate-900">{s.name}</span> <span className="text-slate-500">· {s.contact}</span></div>
                <button onClick={async () => { await api(`/api/admin/suppliers/${s.id}`, { method: 'DELETE' }); load(); onChanged(); }} className="text-slate-400 hover:text-red-600"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <div className="px-5 py-3 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">Registered Customers ({customers.length})</h2>
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Name</th>
              <th className="py-2.5 px-4 font-semibold">Email</th>
              <th className="py-2.5 px-4 font-semibold">Phone</th>
              <th className="py-2.5 px-4 font-semibold text-right">Orders</th>
              <th className="py-2.5 px-4 font-semibold">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {customers.length === 0 ? (
              <tr><td colSpan={5} className="py-8 text-center text-slate-500">No customers registered yet.</td></tr>
            ) : (
              customers.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{c.name}</td>
                  <td className="py-2.5 px-4 text-slate-600">{c.email}</td>
                  <td className="py-2.5 px-4 text-slate-600">{c.phone || '—'}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{c.orderCount}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-500">{formatShortDate(c.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
