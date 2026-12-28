import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  Minus,
  PackageSearch,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { Category, Order, PaymentMethod, Product, SavedAddress, UserPublic } from '../types';
import { api, formatDateTime, formatMoney, formatShortDate } from '../lib/api';
import { ProductVisual } from './ProductVisual';

interface CatalogProduct extends Product {
  isExpired: boolean;
  isExpiringSoon: boolean;
  isLowStock: boolean;
  sellable: boolean;
}

interface CartItem {
  product: CatalogProduct;
  quantity: number;
}

interface StorefrontProps {
  user: UserPublic | null;
  onOpenAuth: (role: 'customer' | 'admin') => void;
  onOpenAdmin: () => void;
  onLogout: () => void;
  onUserUpdated: (user: UserPublic) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

type StoreView = 'home' | 'product' | 'track' | 'account' | 'confirmed';

export const Storefront: React.FC<StorefrontProps> = ({
  user,
  onOpenAuth,
  onOpenAdmin,
  onLogout,
  onUserUpdated,
  onToast,
}) => {
  const [view, setView] = useState<StoreView>('home');
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState<'name' | 'price'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [sortAlgorithm, setSortAlgorithm] = useState<'bubble' | 'selection' | 'insertion'>('bubble');

  const [activeProduct, setActiveProduct] = useState<CatalogProduct | null>(null);
  const [detailQty, setDetailQty] = useState(1);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  // Checkout state
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cPayment, setCPayment] = useState<PaymentMethod>('Cash on Delivery');
  const [checkingOut, setCheckingOut] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  // Guest order tracking state
  const [trackRef, setTrackRef] = useState('');
  const [trackToken, setTrackToken] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [trackError, setTrackError] = useState('');
  const [trackingBusy, setTrackingBusy] = useState(false);

  // Customer account state
  const [myOrders, setMyOrders] = useState<Order[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [profName, setProfName] = useState('');
  const [profPhone, setProfPhone] = useState('');
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [newAddrLabel, setNewAddrLabel] = useState('Home');
  const [newAddrStreet, setNewAddrStreet] = useState('');
  const [newAddrCity, setNewAddrCity] = useState('');
  const [newAddrPostal, setNewAddrPostal] = useState('');

  async function loadCatalog() {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        search,
        category: selectedCategory,
        sortBy,
        sortOrder,
        algorithm: sortAlgorithm,
      });
      const [prods, cats] = await Promise.all([
        api<CatalogProduct[]>(`/api/products?${qs.toString()}`),
        api<Category[]>('/api/categories'),
      ]);
      setProducts(prods);
      setCategories(cats);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load catalog.', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCatalog();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, selectedCategory, sortBy, sortOrder, sortAlgorithm]);

  useEffect(() => {
    if (user?.role === 'customer') {
      setCName(user.name);
      setCEmail(user.email);
      setCPhone(user.phone || '');
      setProfName(user.name);
      setProfPhone(user.phone || '');
      setAddresses(user.addresses || []);
      if (user.addresses && user.addresses.length > 0 && !cAddress) {
        const a = user.addresses[0];
        setCAddress(`${a.street}, ${a.city} ${a.postalCode}`.trim());
      }
      if (view === 'account') {
        loadMyOrders();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, view]);

  async function loadMyOrders() {
    if (user?.role !== 'customer') return;
    try {
      const list = await api<Order[]>('/api/customer/orders');
      setMyOrders(list);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not load orders.', 'error');
    }
  }

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartSubtotal = cart.reduce((sum, i) => sum + i.product.price * i.quantity, 0);
  const cartTax = Math.round(cartSubtotal * 0.05 * 100) / 100;
  const cartTotal = Math.round((cartSubtotal + cartTax) * 100) / 100;

  function addToCart(product: CatalogProduct, qty = 1) {
    if (!product.sellable) {
      onToast(product.isExpired ? 'Expired product cannot be purchased.' : 'Product is out of stock.', 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      const nextQty = (existing?.quantity || 0) + qty;
      if (nextQty > product.quantity) {
        onToast(`Only ${product.quantity} unit(s) available for ${product.name}.`, 'error');
        return prev;
      }
      if (existing) {
        return prev.map((i) => (i.product.id === product.id ? { ...i, quantity: nextQty } : i));
      }
      return [...prev, { product, quantity: qty }];
    });
    onToast(`Added ${product.name} to your bag.`);
  }

  function updateCartQty(productId: number, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== productId) return i;
          const next = i.quantity + delta;
          if (next > i.product.quantity) {
            onToast(`Maximum available stock is ${i.product.quantity}.`, 'error');
            return i;
          }
          return { ...i, quantity: next };
        })
        .filter((i) => i.quantity > 0)
    );
  }

  async function placeOrder(e: React.FormEvent) {
    e.preventDefault();
    if (cart.length === 0) return;
    setCheckingOut(true);
    try {
      const res = await api<{ order: Order; message: string }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map((i) => ({ productId: i.product.id, quantity: i.quantity })),
          customerName: cName,
          customerEmail: cEmail,
          customerPhone: cPhone,
          shippingAddress: cAddress,
          paymentMethod: cPayment,
        }),
      });
      setConfirmedOrder(res.order);
      setCart([]);
      setCartOpen(false);
      setView('confirmed');
      await loadCatalog();
      onToast(res.message);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setCheckingOut(false);
    }
  }

  async function handleTrackOrder(e: React.FormEvent) {
    e.preventDefault();
    setTrackError('');
    setTrackedOrder(null);
    setTrackingBusy(true);
    try {
      const qs = new URLSearchParams({ ref: trackRef.trim(), token: trackToken.trim() });
      const res = await api<{ order: Order }>(`/api/orders/track?${qs.toString()}`);
      setTrackedOrder(res.order);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Order not found.');
    } finally {
      setTrackingBusy(false);
    }
  }

  async function saveProfile(nextAddresses?: SavedAddress[]) {
    try {
      const res = await api<{ user: UserPublic; message: string }>('/api/customer/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: profName,
          phone: profPhone,
          addresses: nextAddresses ?? addresses,
        }),
      });
      onUserUpdated(res.user);
      setAddresses(res.user.addresses || []);
      onToast(res.message);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update profile.', 'error');
    }
  }

  function addAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!newAddrStreet.trim() || !newAddrCity.trim()) return;
    const next: SavedAddress[] = [
      ...addresses,
      {
        id: `addr-${Date.now()}`,
        label: newAddrLabel.trim() || 'Home',
        street: newAddrStreet.trim(),
        city: newAddrCity.trim(),
        postalCode: newAddrPostal.trim(),
        phone: profPhone,
      },
    ];
    setNewAddrStreet('');
    setNewAddrCity('');
    setNewAddrPostal('');
    saveProfile(next);
  }

  function openAccount() {
    if (user?.role === 'customer') {
      setView('account');
      loadMyOrders();
    } else {
      onOpenAuth('customer');
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa] text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <button
            onClick={() => setView('home')}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Smart Shop
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              onClick={() => setView('home')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'home' || view === 'product' ? 'text-slate-900 font-semibold' : ''
              }`}
            >
              Shop
            </button>
            <button
              onClick={() => setView('track')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'track' ? 'text-slate-900 font-semibold' : ''
              }`}
            >
              Track Order
            </button>
            <button
              onClick={openAccount}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 ${
                view === 'account' ? 'text-slate-900 font-semibold' : ''
              }`}
            >
              {user?.role === 'customer' ? 'My Account' : 'Sign In'}
            </button>
          </nav>

          <button
            onClick={() => setCartOpen(true)}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="tabular-nums">Bag ({cartCount})</span>
          </button>
        </div>

        {/* Compact mobile links row */}
        <div className="flex md:hidden items-center justify-around border-t border-slate-100 px-2 h-10 text-xs font-medium text-slate-600">
          <button onClick={() => setView('home')} className="whitespace-nowrap">Shop</button>
          <button onClick={() => setView('track')} className="whitespace-nowrap">Track</button>
          <button onClick={openAccount} className="whitespace-nowrap">
            {user?.role === 'customer' ? 'Account' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* HOME / CATALOGUE */}
        {view === 'home' && (
          <>
            {/* Section 1: Split Hero */}
            <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-12">
              <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-5 flex flex-col justify-center py-4 lg:py-8">
                  <p className="text-xs font-semibold tracking-wider text-[#1d4ed8] uppercase">
                    Daily Essentials · Local Delivery
                  </p>
                  <h1 className="mt-3 text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 leading-[1.1] [text-wrap:balance]">
                    Fresh pantry staples, ready every morning.
                  </h1>
                  <p className="mt-4 text-base text-slate-600 leading-relaxed max-w-md">
                    Browse real-time inventory across dairy, bakery, grains, and household goods. Order as a guest with instant tracking or sign in to save your details.
                  </p>
                  <div className="mt-7 flex flex-wrap items-center gap-4">
                    <a
                      href="#catalogue"
                      className="px-6 py-3 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      Shop Catalogue
                    </a>
                    <button
                      onClick={() => setView('track')}
                      className="px-5 py-3 rounded-lg border border-slate-300 hover:bg-white text-slate-800 text-sm font-semibold transition-colors whitespace-nowrap"
                    >
                      Track an Order
                    </button>
                  </div>
                </div>
                <div className="lg:col-span-7">
                  <div className="h-72 sm:h-96 lg:h-[420px] w-full rounded-xl overflow-hidden bg-slate-200 border border-slate-200/70">
                    <img
                      src="/src/assets/images/storefront_hero_market_1798467526613.jpg"
                      alt="Smart Shop curated pantry counter with fresh milk, sourdough bread, eggs, and citrus fruit"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Catalogue */}
            <section id="catalogue" className="max-w-7xl mx-auto px-4 sm:px-8 pb-16">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-slate-200">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">Product Catalogue</h2>
                  <p className="text-sm text-slate-500 mt-1 tabular-nums">
                    {products.length} item{products.length === 1 ? '' : 's'} shown · Expired items are automatically blocked from checkout
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search name, SKU, or ID..."
                      className="pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg w-56 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <select
                    aria-label="Sort products"
                    value={`${sortBy}-${sortOrder}`}
                    onChange={(e) => {
                      const [by, order] = e.target.value.split('-') as ['name' | 'price', 'asc' | 'desc'];
                      setSortBy(by);
                      setSortOrder(order);
                    }}
                    className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="name-asc">Name: A to Z</option>
                    <option value="name-desc">Name: Z to A</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                  </select>

                  <select
                    aria-label="Sorting algorithm"
                    value={sortAlgorithm}
                    onChange={(e) => setSortAlgorithm(e.target.value as 'bubble' | 'selection' | 'insertion')}
                    className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="bubble">Bubble Sort</option>
                    <option value="selection">Selection Sort</option>
                    <option value="insertion">Insertion Sort</option>
                  </select>
                </div>
              </div>

              {/* Category filter buttons */}
              <div className="flex items-center gap-2 overflow-x-auto py-5">
                {['All', ...categories.map((c) => c.name)].map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategory === cat
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {loading ? (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div key={n} className="bg-white rounded-xl border border-slate-200 overflow-hidden animate-pulse">
                      <div className="aspect-[4/3] bg-slate-200" />
                      <div className="p-5 space-y-2.5">
                        <div className="h-3 w-20 bg-slate-200 rounded" />
                        <div className="h-4 w-44 bg-slate-200 rounded" />
                        <div className="h-4 w-24 bg-slate-200 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : products.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-12 text-center">
                  <p className="text-base font-semibold text-slate-900">No products match your filter</p>
                  <p className="text-sm text-slate-500 mt-1">Try another search term or clear your category filter.</p>
                  <button
                    onClick={() => { setSearch(''); setSelectedCategory('All'); }}
                    className="mt-4 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {products.map((p) => (
                    <article
                      key={p.id}
                      className="group bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col hover:-translate-y-0.5 hover:shadow-md transition-all duration-200"
                    >
                      <button
                        type="button"
                        onClick={() => { setActiveProduct(p); setDetailQty(1); setView('product'); window.scrollTo(0, 0); }}
                        className="aspect-[4/3] w-full overflow-hidden bg-slate-100 block text-left"
                      >
                        <ProductVisual imageUrl={p.imageUrl} name={p.name} category={p.category} />
                      </button>

                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="truncate">{p.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className={p.isExpired ? 'text-red-600 font-semibold' : p.quantity === 0 ? 'text-slate-500 font-semibold' : p.isLowStock ? 'text-amber-700 font-semibold' : 'text-emerald-700'}>
                            {p.isExpired ? 'Expired' : p.quantity === 0 ? 'Out of stock' : p.isLowStock ? `${p.quantity} left` : 'In stock'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => { setActiveProduct(p); setDetailQty(1); setView('product'); window.scrollTo(0, 0); }}
                          className="text-left mt-1.5 text-base font-semibold text-slate-900 group-hover:text-[#1d4ed8] transition-colors line-clamp-1"
                        >
                          {p.name}
                        </button>

                        <div className="mt-auto pt-4 flex items-center justify-between gap-3">
                          <span className="text-base font-bold text-slate-900 font-mono tabular-nums">
                            {formatMoney(p.price)}
                          </span>
                          <button
                            type="button"
                            disabled={!p.sellable}
                            onClick={() => addToCart(p, 1)}
                            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-[#1d4ed8] text-white transition-colors disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed whitespace-nowrap"
                          >
                            {p.isExpired ? 'Unavailable' : p.quantity === 0 ? 'Sold Out' : 'Add to Bag'}
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Section 3: Store Standards */}
            <section className="border-t border-slate-200 bg-white">
              <div className="max-w-7xl mx-auto px-4 sm:px-8 py-14 grid md:grid-cols-3 gap-10">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Verified Freshness</h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Every batch carries tracked manufacturing and expiry dates. Expired items are automatically excluded from sale.
                  </p>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Guest or Member Checkout</h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Order directly as a guest with a private tracking token, or sign in to save delivery addresses and view full order history.
                  </p>
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Live Stock Sync</h3>
                  <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                    Online orders and in-store POS sales share one inventory record, preventing overselling and restoring stock on cancellation.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {/* PRODUCT DETAIL PAGE */}
        {view === 'product' && activeProduct && (
          <section className="max-w-6xl mx-auto px-4 sm:px-8 py-10">
            <button
              onClick={() => setView('home')}
              className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 mb-8"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Catalogue
            </button>

            <div className="grid lg:grid-cols-12 gap-10 items-start">
              <div className="lg:col-span-7 rounded-xl overflow-hidden border border-slate-200 bg-white aspect-[4/3]">
                <ProductVisual
                  imageUrl={activeProduct.imageUrl}
                  name={activeProduct.name}
                  category={activeProduct.category}
                />
              </div>

              <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 sm:p-8">
                <p className="text-xs font-medium text-slate-500">
                  {activeProduct.category} · SKU {activeProduct.sku}
                </p>
                <h1 className="text-2xl font-bold text-slate-900 mt-2">{activeProduct.name}</h1>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-4">
                  {formatMoney(activeProduct.price)}
                </p>

                <p className="text-sm text-slate-600 leading-relaxed mt-5">
                  {activeProduct.description || 'Quality everyday item stocked and verified by Smart Shop.'}
                </p>

                <dl className="mt-6 pt-5 border-t border-slate-100 grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <dt className="text-slate-500">Availability</dt>
                    <dd className={`font-semibold mt-0.5 tabular-nums ${activeProduct.isExpired ? 'text-red-600' : activeProduct.quantity > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                      {activeProduct.isExpired ? 'Expired (Blocked)' : activeProduct.quantity > 0 ? `${activeProduct.quantity} in stock` : 'Out of stock'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Batch Number</dt>
                    <dd className="font-mono font-semibold text-slate-800 mt-0.5">{activeProduct.batchNo}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Manufactured</dt>
                    <dd className="font-medium text-slate-800 mt-0.5">{formatShortDate(activeProduct.mfgDate)}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Expiry Date</dt>
                    <dd className={`font-medium mt-0.5 ${activeProduct.isExpired ? 'text-red-600 font-semibold' : 'text-slate-800'}`}>
                      {formatShortDate(activeProduct.expiryDate)}
                    </dd>
                  </div>
                </dl>

                {activeProduct.sellable && (
                  <div className="mt-6 flex items-center gap-3">
                    <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                      <button
                        type="button"
                        onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                        className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 rounded-l-lg"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-10 text-center text-sm font-mono font-semibold tabular-nums">{detailQty}</span>
                      <button
                        type="button"
                        onClick={() => setDetailQty((q) => Math.min(activeProduct.quantity, q + 1))}
                        className="w-10 h-10 flex items-center justify-center text-slate-700 hover:bg-slate-200/70 rounded-r-lg"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => { addToCart(activeProduct, detailQty); setCartOpen(true); }}
                      className="flex-1 py-2.5 px-5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-semibold transition-colors"
                    >
                      Add to Bag
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ORDER CONFIRMATION */}
        {view === 'confirmed' && confirmedOrder && (
          <section className="max-w-2xl mx-auto px-4 sm:px-8 py-14">
            <div className="bg-white rounded-xl border border-slate-200 p-8">
              <CheckCircle2 className="w-10 h-10 text-emerald-600" />
              <h1 className="text-2xl font-bold text-slate-900 mt-4">Order Confirmed</h1>
              <p className="text-sm text-slate-600 mt-1">
                Thank you, {confirmedOrder.customerName}. Your items are reserved and queued for processing.
              </p>

              <div className="mt-6 grid sm:grid-cols-2 gap-4 p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-500 block">Order Reference</span>
                  <strong className="font-mono text-base text-slate-900 mt-0.5 block">{confirmedOrder.orderRef}</strong>
                </div>
                {confirmedOrder.trackingToken && (
                  <div>
                    <span className="text-slate-500 block">Private Tracking Token</span>
                    <strong className="font-mono text-sm text-[#1d4ed8] mt-0.5 block break-all">
                      {confirmedOrder.trackingToken}
                    </strong>
                  </div>
                )}
              </div>

              <div className="mt-6 divide-y divide-slate-100 text-sm">
                {confirmedOrder.items.map((item) => (
                  <div key={item.productId} className="py-2.5 flex justify-between gap-4">
                    <span className="text-slate-700">{item.name} × {item.quantity}</span>
                    <span className="font-mono tabular-nums font-medium">{formatMoney(item.lineTotal)}</span>
                  </div>
                ))}
                <div className="pt-3 flex justify-between font-bold text-slate-900">
                  <span>Total ({confirmedOrder.paymentMethod})</span>
                  <span className="font-mono tabular-nums">{formatMoney(confirmedOrder.total)}</span>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    setTrackRef(confirmedOrder.orderRef);
                    setTrackToken(confirmedOrder.trackingToken || '');
                    setTrackedOrder(confirmedOrder);
                    setView('track');
                  }}
                  className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold"
                >
                  Track This Order
                </button>
                <button
                  onClick={() => setView('home')}
                  className="px-5 py-2.5 rounded-lg border border-slate-300 text-slate-800 text-sm font-semibold"
                >
                  Continue Shopping
                </button>
              </div>
            </div>
          </section>
        )}

        {/* GUEST ORDER TRACKING */}
        {view === 'track' && (
          <section className="max-w-3xl mx-auto px-4 sm:px-8 py-12">
            <h1 className="text-2xl font-bold text-slate-900">Track Your Order</h1>
            <p className="text-sm text-slate-500 mt-1">
              Enter your unique order reference and private tracking token from your confirmation screen.
            </p>

            <form onSubmit={handleTrackOrder} className="mt-6 bg-white rounded-xl border border-slate-200 p-6 grid sm:grid-cols-12 gap-4 items-end">
              <div className="sm:col-span-4">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Order Reference</label>
                <input
                  required
                  value={trackRef}
                  onChange={(e) => setTrackRef(e.target.value)}
                  placeholder="e.g. ORD-2001"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tracking Token</label>
                <input
                  required
                  value={trackToken}
                  onChange={(e) => setTrackToken(e.target.value)}
                  placeholder="Enter your tracking token"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
              <button
                type="submit"
                disabled={trackingBusy}
                className="sm:col-span-3 py-2.5 px-4 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <PackageSearch className="w-4 h-4" />
                {trackingBusy ? 'Checking...' : 'Track'}
              </button>
            </form>

            {trackError && (
              <div className="mt-4 p-4 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {trackError}
              </div>
            )}

            {trackedOrder && (
              <div className="mt-6 bg-white rounded-xl border border-slate-200 p-6 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <p className="font-mono text-xs text-slate-500">{trackedOrder.orderRef}</p>
                    <h2 className="text-xl font-bold text-slate-900 mt-0.5">{trackedOrder.status}</h2>
                    <p className="text-xs text-slate-500 mt-1">{trackedOrder.customerName} · {trackedOrder.paymentMethod}</p>
                  </div>
                  <span className="font-mono tabular-nums text-lg font-bold text-slate-900">
                    {formatMoney(trackedOrder.total)}
                  </span>
                </div>

                <div>
                  <h3 className="text-xs font-bold text-slate-700 mb-3">Status Timeline</h3>
                  <ol className="space-y-3 border-l border-slate-200 ml-2 pl-4">
                    {trackedOrder.timeline.map((ev, idx) => (
                      <li key={idx} className="text-sm">
                        <p className="font-semibold text-slate-900">{ev.status}</p>
                        <p className="text-xs text-slate-600">{ev.note}</p>
                        <p className="text-xs text-slate-400 font-mono mt-0.5">{formatDateTime(ev.timestamp)}</p>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <h3 className="text-xs font-bold text-slate-700 mb-2">Items</h3>
                  <div className="divide-y divide-slate-100 text-sm">
                    {trackedOrder.items.map((item) => (
                      <div key={item.productId} className="py-2 flex justify-between">
                        <span>{item.name} × {item.quantity}</span>
                        <span className="font-mono tabular-nums">{formatMoney(item.lineTotal)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        )}

        {/* CUSTOMER ACCOUNT DASHBOARD (strictly signed-in customers only) */}
        {view === 'account' && user?.role === 'customer' && (
          <section className="max-w-6xl mx-auto px-4 sm:px-8 py-10 space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">My Account</h1>
                <p className="text-sm text-slate-500 mt-0.5">{user.email} · Private customer dashboard</p>
              </div>
              <button
                onClick={onLogout}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-white"
              >
                Sign Out
              </button>
            </div>

            <div className="grid lg:grid-cols-12 gap-8">
              {/* Profile & Addresses */}
              <div className="lg:col-span-5 space-y-6">
                <div className="bg-white rounded-xl border border-slate-200 p-6">
                  <h2 className="text-base font-bold text-slate-900">Personal Information</h2>
                  <div className="space-y-3 mt-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
                      <input
                        value={profName}
                        onChange={(e) => setProfName(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
                      <input
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => saveProfile()}
                      className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
                    >
                      Save Changes
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-6">
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-slate-500" />
                    Saved Addresses
                  </h2>
                  <div className="space-y-2.5 mt-4">
                    {addresses.length === 0 ? (
                      <p className="text-xs text-slate-500">No saved addresses yet.</p>
                    ) : (
                      addresses.map((addr) => (
                        <div key={addr.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex justify-between gap-2 text-xs">
                          <div>
                            <p className="font-semibold text-slate-900">{addr.label}</p>
                            <p className="text-slate-600 mt-0.5">{addr.street}, {addr.city} {addr.postalCode}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => saveProfile(addresses.filter((x) => x.id !== addr.id))}
                            className="text-slate-400 hover:text-red-600"
                            aria-label="Remove address"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={addAddress} className="mt-4 pt-4 border-t border-slate-100 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        placeholder="Label (Home, Office)"
                        value={newAddrLabel}
                        onChange={(e) => setNewAddrLabel(e.target.value)}
                        className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                      <input
                        placeholder="City"
                        required
                        value={newAddrCity}
                        onChange={(e) => setNewAddrCity(e.target.value)}
                        className="px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                    </div>
                    <input
                      placeholder="Street address"
                      required
                      value={newAddrStreet}
                      onChange={(e) => setNewAddrStreet(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                    />
                    <div className="flex gap-2">
                      <input
                        placeholder="Postal code"
                        value={newAddrPostal}
                        onChange={(e) => setNewAddrPostal(e.target.value)}
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                      />
                      <button type="submit" className="px-4 py-2 rounded-lg bg-[#1d4ed8] text-white text-xs font-semibold">
                        Add
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              {/* Order History */}
              <div className="lg:col-span-7 space-y-6">
                <div className="bg-white rounded-xl border border-slate-200 p-6">
                  <h2 className="text-base font-bold text-slate-900">Order History</h2>
                  {myOrders.length === 0 ? (
                    <p className="text-sm text-slate-500 mt-4">You have not placed any orders yet.</p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="text-xs text-slate-500 border-b border-slate-200">
                          <tr>
                            <th className="py-2 pr-3 font-semibold">Order</th>
                            <th className="py-2 pr-3 font-semibold">Date</th>
                            <th className="py-2 pr-3 font-semibold">Status</th>
                            <th className="py-2 text-right font-semibold">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {myOrders.map((o) => (
                            <tr
                              key={o.id}
                              onClick={() => setSelectedOrder(o)}
                              className="hover:bg-slate-50 cursor-pointer"
                            >
                              <td className="py-3 pr-3 font-mono font-semibold text-[#1d4ed8]">{o.orderRef}</td>
                              <td className="py-3 pr-3 text-xs text-slate-500 tabular-nums">{formatShortDate(o.createdAt)}</td>
                              <td className="py-3 pr-3 font-medium text-slate-800">{o.status}</td>
                              <td className="py-3 text-right font-mono tabular-nums font-semibold">{formatMoney(o.total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {selectedOrder && (
                  <div className="bg-white rounded-xl border border-slate-200 p-6">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="font-mono text-xs text-slate-500">{selectedOrder.orderRef}</p>
                        <h3 className="text-lg font-bold text-slate-900">{selectedOrder.status}</h3>
                      </div>
                      <button onClick={() => setSelectedOrder(null)} className="text-slate-400 hover:text-slate-800">
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 mt-2">Shipping to: {selectedOrder.shippingAddress}</p>
                    <div className="mt-4 divide-y divide-slate-100 text-xs">
                      {selectedOrder.items.map((item) => (
                        <div key={item.productId} className="py-2 flex justify-between">
                          <span>{item.name} × {item.quantity}</span>
                          <span className="font-mono tabular-nums">{formatMoney(item.lineTotal)}</span>
                        </div>
                      ))}
                    </div>
                    <h4 className="text-xs font-bold text-slate-700 mt-5 mb-2">Timeline</h4>
                    <ol className="space-y-2 border-l border-slate-200 ml-2 pl-4 text-xs">
                      {selectedOrder.timeline.map((t, idx) => (
                        <li key={idx}>
                          <span className="font-semibold text-slate-900">{t.status}</span> — {t.note}
                          <div className="text-slate-400 font-mono">{formatDateTime(t.timestamp)}</div>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <span>Smart Shop Management System · Fresh Goods & Essentials</span>
          <div className="flex items-center gap-5">
            <button onClick={() => setView('home')} className="hover:text-slate-900">Catalogue</button>
            <button onClick={() => setView('track')} className="hover:text-slate-900">Track Order</button>
            <button onClick={() => (user?.role === 'admin' ? onOpenAdmin() : onOpenAuth('admin'))} className="hover:text-slate-900">Admin Portal</button>
          </div>
        </div>
      </footer>

      {/* Slide-over Cart & Checkout Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/45">
          <div className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 tabular-nums">Your Bag ({cartCount})</h2>
              <button
                onClick={() => setCartOpen(false)}
                aria-label="Close bag"
                className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              {cart.length === 0 ? (
                <div className="text-center py-12">
                  <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-sm font-medium text-slate-700 mt-3">Your bag is empty</p>
                  <p className="text-xs text-slate-500 mt-1">Browse the catalogue to add items.</p>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100">
                    {cart.map((item) => (
                      <div key={item.product.id} className="py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{item.product.name}</p>
                          <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            {formatMoney(item.product.price)} each
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => updateCartQty(item.product.id, -1)}
                            className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center text-slate-700"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center text-xs font-mono font-semibold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateCartQty(item.product.id, 1)}
                            className="w-7 h-7 rounded border border-slate-200 flex items-center justify-center text-slate-700"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="font-mono tabular-nums">{formatMoney(cartSubtotal)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Tax (5%)</span>
                      <span className="font-mono tabular-nums">{formatMoney(cartTax)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-sm text-slate-900 pt-2 border-t border-slate-200">
                      <span>Total</span>
                      <span className="font-mono tabular-nums">{formatMoney(cartTotal)}</span>
                    </div>
                  </div>

                  <form onSubmit={placeOrder} className="space-y-3 pt-2">
                    <p className="text-xs font-bold text-slate-800">
                      {user?.role === 'customer' ? 'Member Checkout' : 'Guest Checkout (no account required)'}
                    </p>
                    <input
                      required
                      placeholder="Full Name"
                      value={cName}
                      onChange={(e) => setCName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="email"
                        placeholder="Email (optional)"
                        value={cEmail}
                        onChange={(e) => setCEmail(e.target.value)}
                        className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                      <input
                        required
                        placeholder="Phone Number"
                        value={cPhone}
                        onChange={(e) => setCPhone(e.target.value)}
                        className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                    <textarea
                      required
                      rows={2}
                      placeholder="Delivery Address"
                      value={cAddress}
                      onChange={(e) => setCAddress(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <select
                      value={cPayment}
                      onChange={(e) => setCPayment(e.target.value as PaymentMethod)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="Cash on Delivery">Cash on Delivery</option>
                      <option value="Card">Card</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                    <button
                      type="submit"
                      disabled={checkingOut}
                      className="w-full py-3 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-semibold transition-colors disabled:opacity-60"
                    >
                      {checkingOut ? 'Placing order...' : `Place Order · ${formatMoney(cartTotal)}`}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
