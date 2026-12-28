import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  Cpu,
  LayoutDashboard,
  LogOut,
  Menu,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingCart,
  Store,
  Trash2,
  Truck,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type {
  Category,
  DashboardSummary,
  InventoryHistoryEntry,
  Order,
  OrderStatus,
  Product,
  Supplier,
  UserPublic,
} from '../types';
import { api, formatDateTime, formatMoney, formatShortDate } from '../lib/api';
import { ProductVisual } from './ProductVisual';
import { DsaLabView, MetaView, NotificationsView, PosView, ReportsView } from './AdminOperations';

interface AdminProduct extends Product {
  isExpired: boolean;
  isExpiringSoon: boolean;
  isLowStock: boolean;
}

type AdminTab =
  | 'overview'
  | 'inventory'
  | 'orders'
  | 'pos'
  | 'reports'
  | 'notifications'
  | 'dsa'
  | 'meta';

const ORDER_STATUSES: OrderStatus[] = [
  'Pending',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
];

const INVENTORY_TABS = [
  { key: 'all', label: 'All Products' },
  { key: 'available', label: 'Available' },
  { key: 'low_stock', label: 'Low Stock' },
  { key: 'out_of_stock', label: 'Out of Stock' },
  { key: 'expired', label: 'Expired' },
  { key: 'expiring_soon', label: 'Expiring Soon' },
];

interface AdminPortalProps {
  user: UserPublic;
  onBackToStore: () => void;
  onLogout: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({
  user,
  onBackToStore,
  onLogout,
  onToast,
}) => {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [mobileMenu, setMobileMenu] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [invTab, setInvTab] = useState('all');
  const [invSearch, setInvSearch] = useState('');
  const [invSort, setInvSort] = useState<'id' | 'name' | 'price' | 'quantity'>('id');
  const [invOrder, setInvOrder] = useState<'asc' | 'desc'>('asc');
  const [invAlgo, setInvAlgo] = useState<'bubble' | 'selection' | 'insertion'>('bubble');
  const [invHistory, setInvHistory] = useState<InventoryHistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  // Product Form Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('');
  const [pCategory, setPCategory] = useState('Dairy & Eggs');
  const [pDesc, setPDesc] = useState('');
  const [pPurchase, setPPurchase] = useState('0');
  const [pPrice, setPPrice] = useState('0');
  const [pQty, setPQty] = useState('0');
  const [pLow, setPLow] = useState('5');
  const [pSupplier, setPSupplier] = useState('');
  const [pBatch, setPBatch] = useState('');
  const [pMfg, setPMfg] = useState('');
  const [pExp, setPExp] = useState('');
  const [pImage, setPImage] = useState('');
  const [uploading, setUploading] = useState(false);

  // Orders state
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderQueue, setOrderQueue] = useState<string[]>([]);
  const [orderFilter, setOrderFilter] = useState('All');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [hoveredBar, setHoveredBar] = useState<number | null>(null);

  async function refreshDashboard() {
    try {
      const data = await api<DashboardSummary>('/api/admin/dashboard');
      setDashboard(data);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load dashboard.', 'error');
    }
  }

  async function refreshProducts() {
    try {
      const qs = new URLSearchParams({
        tab: invTab,
        search: invSearch,
        sortBy: invSort,
        sortOrder: invOrder,
        algorithm: invAlgo,
      });
      const [prods, cats, sups, hist] = await Promise.all([
        api<AdminProduct[]>(`/api/admin/products?${qs.toString()}`),
        api<Category[]>('/api/admin/categories'),
        api<Supplier[]>('/api/admin/suppliers'),
        api<InventoryHistoryEntry[]>('/api/admin/inventory-history'),
      ]);
      setProducts(prods);
      setCategories(cats);
      setSuppliers(sups);
      setInvHistory(hist);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load inventory.', 'error');
    }
  }

  async function refreshOrders() {
    try {
      const qs = new URLSearchParams({ status: orderFilter, search: orderSearch });
      const res = await api<{ orders: Order[]; queue: string[] }>(`/api/admin/orders?${qs.toString()}`);
      setOrders(res.orders);
      setOrderQueue(res.queue);
      if (selectedOrder) {
        const updated = res.orders.find((o) => o.id === selectedOrder.id);
        if (updated) setSelectedOrder(updated);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load orders.', 'error');
    }
  }

  useEffect(() => {
    refreshDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab === 'inventory' || tab === 'pos') refreshProducts();
    if (tab === 'orders') refreshOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, invTab, invSearch, invSort, invOrder, invAlgo, orderFilter, orderSearch]);

  function openAddProduct() {
    setEditing(null);
    setPName('');
    setPSku(`SKU-${Math.floor(1000 + Math.random() * 8999)}`);
    setPCategory(categories[0]?.name || 'Dairy & Eggs');
    setPDesc('');
    setPPurchase('0');
    setPPrice('0');
    setPQty('10');
    setPLow('5');
    setPSupplier(suppliers[0] ? String(suppliers[0].id) : '');
    setPBatch('');
    setPMfg(new Date().toISOString().slice(0, 10));
    setPExp('');
    setPImage('');
    setFormOpen(true);
  }

  function openEditProduct(p: AdminProduct) {
    setEditing(p);
    setPName(p.name);
    setPSku(p.sku);
    setPCategory(p.category);
    setPDesc(p.description);
    setPPurchase(String(p.purchasePrice));
    setPPrice(String(p.price));
    setPQty(String(p.quantity));
    setPLow(String(p.lowStockThreshold));
    setPSupplier(p.supplierId ? String(p.supplierId) : '');
    setPBatch(p.batchNo);
    setPMfg(p.mfgDate);
    setPExp(p.expiryDate);
    setPImage(p.imageUrl);
    setFormOpen(true);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onToast('Image must be smaller than 2 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await api<{ url: string }>('/api/admin/upload-image', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setPImage(res.url);
      onToast('Image uploaded.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      name: pName,
      sku: pSku,
      category: pCategory,
      description: pDesc,
      purchasePrice: Number(pPurchase),
      price: Number(pPrice),
      quantity: Number(pQty),
      lowStockThreshold: Number(pLow),
      supplierId: pSupplier ? Number(pSupplier) : null,
      batchNo: pBatch,
      mfgDate: pMfg,
      expiryDate: pExp,
      imageUrl: pImage,
    };
    try {
      if (editing) {
        const res = await api<{ message: string }>(`/api/admin/products/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        onToast(res.message);
      } else {
        const res = await api<{ message: string }>('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onToast(res.message);
      }
      setFormOpen(false);
      await refreshProducts();
      await refreshDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save product.', 'error');
    }
  }

  async function deleteProduct(p: AdminProduct) {
    if (!window.confirm(`Delete "${p.name}" from inventory?`)) return;
    try {
      const res = await api<{ message: string }>(`/api/admin/products/${p.id}`, { method: 'DELETE' });
      onToast(res.message);
      await refreshProducts();
      await refreshDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  }

  async function handleUndo() {
    try {
      const res = await api<{ message: string }>('/api/admin/undo', { method: 'POST' });
      onToast(res.message);
      await refreshProducts();
      await refreshDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Nothing to undo.', 'error');
    }
  }

  async function updateOrderStatus(orderId: number, status: OrderStatus) {
    try {
      const res = await api<{ message: string }>(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onToast(res.message);
      await refreshOrders();
      await refreshDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  }

  async function dequeueNextOrder() {
    try {
      const res = await api<{ message: string }>('/api/admin/orders/dequeue', { method: 'POST' });
      onToast(res.message);
      await refreshOrders();
      await refreshDashboard();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Queue is empty.', 'error');
    }
  }

  const navItems: { key: AdminTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
    { key: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { key: 'inventory', label: 'Inventory', Icon: Boxes },
    { key: 'orders', label: 'Orders', Icon: ShoppingCart },
    { key: 'pos', label: 'Point of Sale', Icon: Store },
    { key: 'reports', label: 'Sales & Reports', Icon: BarChart3 },
    { key: 'notifications', label: 'Notifications', Icon: Bell },
    { key: 'dsa', label: 'DSA Explorer', Icon: Cpu },
    { key: 'meta', label: 'Suppliers & Users', Icon: Truck },
  ];

  const maxChartVal = Math.max(
    1,
    ...(dashboard?.salesChart.map((d) => d.total) || [1])
  );

  return (
    <div className="min-h-screen flex bg-[#f8fafc] text-slate-900">
      {/* Sidebar */}
      <aside
        className={`${
          mobileMenu ? 'fixed inset-y-0 left-0 z-40 flex' : 'hidden lg:flex'
        } no-print w-60 shrink-0 bg-[#0f172a] text-slate-200 flex-col border-r border-slate-800`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <span className="font-display text-base font-extrabold text-white tracking-tight">Smart Shop Admin</span>
          <button onClick={() => setMobileMenu(false)} className="lg:hidden text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map(({ key, label, Icon }) => (
            <button
              key={key}
              onClick={() => { setTab(key); setMobileMenu(false); }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                tab === key
                  ? 'bg-[#1e3a8a] text-white'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </span>
              {key === 'notifications' && (dashboard?.unreadNotifications || 0) > 0 && (
                <span className="text-xs font-mono tabular-nums text-amber-300">
                  {dashboard?.unreadNotifications}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1">
          <button
            onClick={onBackToStore}
            className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white text-left flex items-center gap-2.5"
          >
            <Store className="w-4 h-4" />
            View Storefront
          </button>
          <button
            onClick={onLogout}
            className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-white text-left flex items-center gap-2.5"
          >
            <LogOut className="w-4 h-4" />
            Sign Out ({user.name})
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenu(true)}
              className="lg:hidden p-2 rounded-lg hover:bg-slate-100 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm text-slate-500 whitespace-nowrap">
              Admin <span className="mx-1.5 text-slate-300">/</span>{' '}
              <span className="font-semibold text-slate-900">
                {navItems.find((n) => n.key === tab)?.label}
              </span>
            </p>
          </div>
          <button
            onClick={onBackToStore}
            className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            Open Shop
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">
          {/* OVERVIEW */}
          {tab === 'overview' && dashboard && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Dashboard Overview</h1>
                <p className="text-sm text-slate-500 mt-0.5">Live metrics synced from JSON files on the server.</p>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  { label: 'Total Products', value: dashboard.totalProducts, sub: `${dashboard.totalStockUnits} stock units` },
                  { label: 'Inventory Value', value: formatMoney(dashboard.totalInventoryValue), sub: 'At selling price' },
                  { label: 'Total Revenue', value: formatMoney(dashboard.totalRevenue), sub: `Online ${formatMoney(dashboard.onlineRevenue)} · POS ${formatMoney(dashboard.posRevenue)}` },
                  { label: 'Orders', value: dashboard.totalOrders, sub: `${dashboard.pendingOrders} active · ${dashboard.completedOrders} delivered` },
                  { label: 'Registered Customers', value: dashboard.totalCustomers, sub: 'Saved accounts' },
                  { label: 'Low Stock Alerts', value: dashboard.lowStockCount, sub: `${dashboard.outOfStockCount} out of stock` },
                  { label: 'Expired Products', value: dashboard.expiredCount, sub: 'Blocked from sale' },
                  { label: 'Expiring Soon', value: dashboard.expiringSoonCount, sub: 'Within 14 days' },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white rounded-xl border border-slate-200 p-5">
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">{kpi.value}</p>
                    <p className="text-xs text-slate-500 mt-1 tabular-nums truncate">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid lg:grid-cols-12 gap-6">
                {/* 7-Day Sales Chart */}
                <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6">
                  <div className="flex items-center justify-between mb-6">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">7-Day Sales Trend</h2>
                      <p className="text-xs text-slate-500 mt-0.5">Hover any bar for daily Online vs POS breakdown</p>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-600">
                      <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#1d4ed8] rounded-xs inline-block" />Online</span>
                      <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 bg-[#0f172a] rounded-xs inline-block" />POS</span>
                    </div>
                  </div>

                  <div className="h-56 flex items-end gap-3 px-1">
                    {dashboard.salesChart.map((d, i) => {
                      const totalH = Math.max(4, (d.total / maxChartVal) * 180);
                      const posH = d.total > 0 ? (d.pos / d.total) * totalH : 0;
                      const onlineH = d.total > 0 ? (d.online / d.total) * totalH : 0;
                      return (
                        <div
                          key={d.date}
                          onMouseEnter={() => setHoveredBar(i)}
                          onMouseLeave={() => setHoveredBar(null)}
                          className="flex-1 flex flex-col items-center justify-end relative h-full"
                        >
                          {hoveredBar === i && (
                            <div className="absolute -top-2 -translate-y-full z-10 bg-slate-900 text-white text-xs rounded-lg px-2.5 py-1.5 whitespace-nowrap shadow-lg font-mono tabular-nums">
                              <div>{d.date.slice(5)}</div>
                              <div>Total: {formatMoney(d.total)}</div>
                              <div>POS: {formatMoney(d.pos)} · Web: {formatMoney(d.online)}</div>
                            </div>
                          )}
                          <div className="w-full max-w-[42px] flex flex-col justify-end rounded-t overflow-hidden bg-slate-100">
                            {onlineH > 0 && <div style={{ height: `${onlineH}px` }} className="bg-[#1d4ed8]" />}
                            {posH > 0 && <div style={{ height: `${posH}px` }} className="bg-[#0f172a]" />}
                            {d.total === 0 && <div style={{ height: '4px' }} className="bg-slate-200" />}
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 mt-2">{d.date.slice(5)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Recent Activity */}
                <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-base font-bold text-slate-900">Recent Activity</h2>
                    <button onClick={() => setTab('notifications')} className="text-xs font-semibold text-[#1d4ed8] hover:underline">
                      View all
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {dashboard.recentActivity.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6">No recent activity yet.</p>
                    ) : (
                      dashboard.recentActivity.map((n) => (
                        <div key={n.id} className="py-2.5">
                          <p className="text-xs font-semibold text-slate-900">{n.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{n.message}</p>
                          <p className="text-[11px] font-mono text-slate-400 mt-0.5">{formatDateTime(n.createdAt)}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* INVENTORY MANAGEMENT */}
          {tab === 'inventory' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Inventory Management</h1>
                  <p className="text-sm text-slate-500 mt-0.5">Batch tracking, expiry detection, HashSet SKU uniqueness, and LIFO Undo Stack.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleUndo}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo Last Action
                  </button>
                  <button
                    onClick={() => setShowHistory((v) => !v)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {showHistory ? 'Hide History' : 'Inventory History'}
                  </button>
                  <button
                    onClick={openAddProduct}
                    className="px-4 py-2 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    Add Product
                  </button>
                </div>
              </div>

              {/* Inventory Filter Tabs */}
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
                {INVENTORY_TABS.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setInvTab(t.key)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                      invTab === t.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Search & Manual DSA Sort Controls */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-2.5 items-center">
                <input
                  value={invSearch}
                  onChange={(e) => setInvSearch(e.target.value)}
                  placeholder="Linear search name, SKU, or ID..."
                  className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <select value={invSort} onChange={(e) => setInvSort(e.target.value as 'id' | 'name' | 'price' | 'quantity')} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
                  <option value="id">Sort by ID</option>
                  <option value="name">Sort by Name</option>
                  <option value="price">Sort by Price</option>
                  <option value="quantity">Sort by Quantity</option>
                </select>
                <select value={invOrder} onChange={(e) => setInvOrder(e.target.value as 'asc' | 'desc')} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
                  <option value="asc">Ascending</option>
                  <option value="desc">Descending</option>
                </select>
                <select value={invAlgo} onChange={(e) => setInvAlgo(e.target.value as 'bubble' | 'selection' | 'insertion')} className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white">
                  <option value="bubble">Bubble Sort</option>
                  <option value="selection">Selection Sort</option>
                  <option value="insertion">Insertion Sort</option>
                </select>
              </div>

              {showHistory ? (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-5 py-3 border-b border-slate-200 flex justify-between items-center">
                    <h2 className="text-sm font-bold text-slate-900">Inventory Change Log</h2>
                    <span className="text-xs text-slate-500 tabular-nums">{invHistory.length} records</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">Time</th>
                          <th className="py-2.5 px-4 font-semibold">Product</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Change</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Stock</th>
                          <th className="py-2.5 px-4 font-semibold">Reason</th>
                          <th className="py-2.5 px-4 font-semibold">By</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {invHistory.map((h) => (
                          <tr key={h.id}>
                            <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">{formatDateTime(h.createdAt)}</td>
                            <td className="py-2.5 px-4 font-medium text-slate-900">{h.productName} <span className="text-slate-400 font-mono">{h.sku}</span></td>
                            <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold ${h.change >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                              {h.change >= 0 ? `+${h.change}` : h.change}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums">{h.previousQty} → {h.newQty}</td>
                            <td className="py-2.5 px-4 text-slate-600">{h.reason}</td>
                            <td className="py-2.5 px-4 text-slate-500">{h.actor}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Product</th>
                          <th className="py-3 px-4 font-semibold">SKU / Batch</th>
                          <th className="py-3 px-4 font-semibold text-right">Buy / Sell</th>
                          <th className="py-3 px-4 font-semibold text-right">Stock</th>
                          <th className="py-3 px-4 font-semibold">Expiry</th>
                          <th className="py-3 px-4 font-semibold">Status</th>
                          <th className="py-3 px-4 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {products.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-10 text-center text-slate-500">No products in this tab.</td>
                          </tr>
                        ) : (
                          products.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-3">
                                  <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 border border-slate-200">
                                    <ProductVisual imageUrl={p.imageUrl} name={p.name} category={p.category} className="w-10 h-10" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 truncate max-w-[200px]">{p.name}</p>
                                    <p className="text-slate-500">{p.category} · #{p.id}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                                <div>{p.sku}</div>
                                <div className="text-slate-400">{p.batchNo}</div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                <div className="font-semibold text-slate-900">{formatMoney(p.price)}</div>
                                <div className="text-slate-400">{formatMoney(p.purchasePrice)}</div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                                <span className="font-semibold text-slate-900">{p.quantity}</span>
                                <span className="text-slate-400"> / min {p.lowStockThreshold}</span>
                              </td>
                              <td className="py-3 px-4 font-mono whitespace-nowrap">
                                <span className={p.isExpired ? 'text-red-600 font-semibold' : p.isExpiringSoon ? 'text-amber-700 font-semibold' : 'text-slate-600'}>
                                  {formatShortDate(p.expiryDate)}
                                </span>
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap font-semibold">
                                {p.isExpired ? (
                                  <span className="text-red-700">Expired</span>
                                ) : p.quantity === 0 ? (
                                  <span className="text-slate-500">Out of stock</span>
                                ) : p.isLowStock ? (
                                  <span className="text-amber-700">Low stock</span>
                                ) : (
                                  <span className="text-emerald-700">Available</span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button onClick={() => openEditProduct(p)} className="p-1.5 rounded hover:bg-slate-200 text-slate-600" title="Edit product">
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button onClick={() => deleteProduct(p)} className="p-1.5 rounded hover:bg-red-50 text-red-600" title="Delete product">
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ORDERS MANAGEMENT */}
          {tab === 'orders' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Orders Management</h1>
                  <p className="text-sm text-slate-500 mt-0.5">Process incoming orders via FIFO Queue and restore stock once on cancellation.</p>
                </div>
                <button
                  onClick={dequeueNextOrder}
                  disabled={orderQueue.length === 0}
                  className="px-4 py-2 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold disabled:opacity-50"
                >
                  Process Next in Queue ({orderQueue.length})
                </button>
              </div>

              {orderQueue.length > 0 && (
                <div className="bg-white rounded-xl border border-slate-200 px-5 py-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-slate-700 mr-1">FIFO Queue Front → Rear:</span>
                  {orderQueue.map((ref, idx) => (
                    <span key={ref} className="font-mono text-slate-800">
                      {idx === 0 ? `→ ${ref}` : ref}{idx < orderQueue.length - 1 ? ' ·' : ''}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap gap-2.5">
                <input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search order ref, customer, or phone..."
                  className="flex-1 min-w-[200px] px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                />
                <select value={orderFilter} onChange={(e) => setOrderFilter(e.target.value)} className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg">
                  <option value="All">All Statuses</option>
                  {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>

              <div className="grid lg:grid-cols-12 gap-6 items-start">
                <div className={`${selectedOrder ? 'lg:col-span-7' : 'lg:col-span-12'} bg-white rounded-xl border border-slate-200 overflow-x-auto`}>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Order</th>
                        <th className="py-3 px-4 font-semibold">Customer</th>
                        <th className="py-3 px-4 font-semibold">Status</th>
                        <th className="py-3 px-4 font-semibold text-right">Total</th>
                        <th className="py-3 px-4 font-semibold">Update</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {orders.length === 0 ? (
                        <tr><td colSpan={5} className="py-10 text-center text-slate-500">No orders placed yet. Place one from the Storefront to test the queue!</td></tr>
                      ) : (
                        orders.map((o) => (
                          <tr key={o.id} onClick={() => setSelectedOrder(o)} className="hover:bg-slate-50 cursor-pointer">
                            <td className="py-3 px-4 font-mono font-semibold text-[#1d4ed8] whitespace-nowrap">
                              {o.orderRef}
                              <div className="text-[11px] font-sans text-slate-400 font-normal">{o.isGuest ? 'Guest' : 'Member'}</div>
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-slate-900">{o.customerName}</div>
                              <div className="text-slate-500">{o.customerPhone}</div>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-800 whitespace-nowrap">{o.status}</td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">{formatMoney(o.total)}</td>
                            <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={o.status}
                                onChange={(e) => updateOrderStatus(o.id, e.target.value as OrderStatus)}
                                className="px-2 py-1 text-xs border border-slate-200 rounded bg-white"
                              >
                                {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                              </select>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {selectedOrder && (
                  <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-mono text-xs text-slate-500">{selectedOrder.orderRef}</p>
                        <h2 className="text-lg font-bold text-slate-900">{selectedOrder.customerName}</h2>
                      </div>
                      <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-slate-800">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-600">{selectedOrder.shippingAddress} · {selectedOrder.customerPhone}</p>
                    <p className="text-xs text-slate-500">
                      Payment: {selectedOrder.paymentMethod} · Stock restored: {selectedOrder.stockRestored ? 'Yes' : 'No'}
                    </p>
                    <div className="divide-y divide-slate-100 text-xs pt-2 border-t border-slate-100">
                      {selectedOrder.items.map((item) => (
                        <div key={item.productId} className="py-2 flex justify-between">
                          <span>{item.name} × {item.quantity}</span>
                          <span className="font-mono tabular-nums">{formatMoney(item.lineTotal)}</span>
                        </div>
                      ))}
                      <div className="pt-2 flex justify-between font-bold text-sm">
                        <span>Total</span>
                        <span className="font-mono tabular-nums">{formatMoney(selectedOrder.total)}</span>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-slate-100">
                      <h3 className="text-xs font-bold text-slate-700 mb-2">Timeline</h3>
                      <ol className="space-y-2 border-l border-slate-200 ml-2 pl-4 text-xs">
                        {selectedOrder.timeline.map((t, idx) => (
                          <li key={idx}>
                            <span className="font-semibold text-slate-900">{t.status}</span> — {t.note}
                            <div className="font-mono text-slate-400">{formatDateTime(t.timestamp)}</div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'pos' && <PosView products={products} onCompleted={() => { refreshProducts(); refreshDashboard(); }} onToast={onToast} />}
          {tab === 'reports' && <ReportsView onToast={onToast} />}
          {tab === 'notifications' && <NotificationsView onChanged={refreshDashboard} onToast={onToast} />}
          {tab === 'dsa' && <DsaLabView onToast={onToast} />}
          {tab === 'meta' && <MetaView onChanged={refreshProducts} onToast={onToast} />}
        </main>
      </div>

      {/* Add / Edit Product Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={saveProduct}
            className="bg-white w-full max-w-2xl rounded-xl border border-slate-200 shadow-2xl p-6 sm:p-8 space-y-4 my-8"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{editing ? 'Edit Product' : 'Add New Product'}</h2>
              <button type="button" onClick={() => setFormOpen(false)} className="text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Product Name</label>
                <input required value={pName} onChange={(e) => setPName(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">SKU / Barcode</label>
                <input required value={pSku} onChange={(e) => setPSku(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Category</label>
                <select value={pCategory} onChange={(e) => setPCategory(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                  {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Supplier</label>
                <select value={pSupplier} onChange={(e) => setPSupplier(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white">
                  <option value="">Direct</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Purchase Price (Rs.)</label>
                <input type="number" min="0" step="0.01" required value={pPurchase} onChange={(e) => setPPurchase(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Selling Price (Rs.)</label>
                <input type="number" min="0" step="0.01" required value={pPrice} onChange={(e) => setPPrice(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Quantity</label>
                <input type="number" min="0" required value={pQty} onChange={(e) => setPQty(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Low-Stock Threshold</label>
                <input type="number" min="0" required value={pLow} onChange={(e) => setPLow(e.target.value)} className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Batch Number</label>
                <input value={pBatch} onChange={(e) => setPBatch(e.target.value)} placeholder="e.g. MLK-26A" className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Mfg Date</label>
                  <input type="date" value={pMfg} onChange={(e) => setPMfg(e.target.value)} className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Expiry Date</label>
                  <input type="date" value={pExp} onChange={(e) => setPExp(e.target.value)} className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-lg" />
                </div>
              </div>
            </div>

            <div className="text-xs">
              <label className="font-semibold text-slate-700 block mb-1">Description</label>
              <textarea rows={2} value={pDesc} onChange={(e) => setPDesc(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg" />
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700">
                <Upload className="w-4 h-4" />
                {uploading ? 'Uploading...' : 'Upload Image'}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleImageUpload} className="hidden" />
              </label>
              <input
                value={pImage}
                onChange={(e) => setPImage(e.target.value)}
                placeholder="Or paste image URL"
                className="flex-1 min-w-[180px] px-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700">
                Cancel
              </button>
              <button type="submit" className="px-5 py-2 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-semibold">
                {editing ? 'Save Changes' : 'Create Product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
