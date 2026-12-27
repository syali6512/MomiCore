import React, { useState, useEffect, useMemo } from 'react';
import { Product, User, CartItem } from '../types';
import { supabaseService } from '../services/supabaseService';
import {
  ShoppingBag,
  ShoppingCart,
  Search,
  Star,
  Wallet,
  CheckCircle2,
  CreditCard,
  AlertCircle,
  Loader2,
  Trash2,
  X,
  ArrowLeft,
  LogIn,
  ArrowUpDown,
  Shirt,
  Sparkles,
  Building2,
  Layers,
  Tag,
  Cpu,
  Heart,
  MessageCircle,
} from 'lucide-react';
import { AdsterraBanner300x250 } from './AdsterraBanner300x250';

type SortOption = 'featured' | 'price-asc' | 'price-desc' | 'rating' | 'bestselling';

const DEFAULT_CATEGORIES = [
  'Creator Merch',
  'Digital Goods',
  'Physical Studios',
  'Fashion',
  'Tech',
  'Lifestyle',
] as const;

const SORT_LABELS: Record<SortOption, string> = {
  featured: 'Featured',
  'price-asc': 'Price: Low to High',
  'price-desc': 'Price: High to Low',
  rating: 'Top Rated',
  bestselling: 'Best Selling',
};

const getCategoryIcon = (category: string) => {
  const key = category.trim().toLowerCase();
  if (key === 'all') return Layers;
  if (key.includes('merch') || key.includes('apparel')) return Shirt;
  if (key.includes('digital') || key.includes('preset') || key.includes('course')) return Sparkles;
  if (key.includes('studio') || key.includes('physical') || key.includes('gear')) return Building2;
  if (key.includes('fashion')) return Tag;
  if (key.includes('tech')) return Cpu;
  if (key.includes('lifestyle')) return Heart;
  return ShoppingBag;
};

interface MarketViewProps {
  currentUser: User | null;
  onUpdateUser: (user: User) => void;
  onRequireAuth?: () => void;
  onBack?: () => void;
  embedded?: boolean;
  onAskSeller?: (product: Product) => void;
}

export const MarketView: React.FC<MarketViewProps> = ({
  currentUser,
  onUpdateUser,
  onRequireAuth,
  onBack,
  embedded = false,
  onAskSeller,
}) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('featured');
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [showCartModal, setShowCartModal] = useState(false);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Easypaisa Deposit modal state
  const [showDepositModal, setShowDepositModal] = useState(false);
  const [depositAmount, setDepositAmount] = useState(500);
  const [depositTid, setDepositTid] = useState('');
  const [depositSuccess, setDepositSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { categories, categoryCounts } = useMemo(() => {
    const labelByKey = new Map<string, string>();
    const counts = new Map<string, number>();

    DEFAULT_CATEGORIES.forEach(cat => {
      labelByKey.set(cat.toLowerCase(), cat);
    });

    products.forEach(p => {
      const raw = (p.category || '').trim();
      if (!raw) return;
      const key = raw.toLowerCase();
      if (!labelByKey.has(key)) {
        labelByKey.set(key, raw);
      }
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    return {
      categories: ['All', ...Array.from(labelByKey.values())],
      categoryCounts: counts,
    };
  }, [products]);

  const loadMarketData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const prods = await supabaseService.getProducts();
      setProducts(prods);
      if (currentUser) {
        const userCart = await supabaseService.getCart(currentUser.id);
        setCart(userCart);
      } else {
        setCart([]);
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load products from Supabase.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMarketData();
  }, [currentUser?.id]);

  const showNotice = (type: 'error' | 'success', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => setStatusMessage(null), 3500);
  };

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const activeKey = selectedCategory.trim().toLowerCase();

    const matches = products.filter(p => {
      const prodCatKey = (p.category || '').trim().toLowerCase();
      const matchCat = activeKey === 'all' || prodCatKey === activeKey;
      const matchSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        prodCatKey.includes(q);
      return matchCat && matchSearch;
    });

    if (sortBy === 'price-asc') {
      return [...matches].sort((a, b) => a.price - b.price);
    }
    if (sortBy === 'price-desc') {
      return [...matches].sort((a, b) => b.price - a.price);
    }
    if (sortBy === 'rating') {
      return [...matches].sort((a, b) => b.rating - a.rating || b.salesCount - a.salesCount);
    }
    if (sortBy === 'bestselling') {
      return [...matches].sort((a, b) => b.salesCount - a.salesCount || b.rating - a.rating);
    }
    return matches;
  }, [products, selectedCategory, searchQuery, sortBy]);

  const hasActiveFilters =
    selectedCategory !== 'All' || searchQuery.trim().length > 0 || sortBy !== 'featured';

  const resetFilters = () => {
    setSelectedCategory('All');
    setSearchQuery('');
    setSortBy('featured');
  };

  const handleAddToCart = async (product: Product) => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    try {
      await supabaseService.addToCart(currentUser.id, product);
      const updatedCart = await supabaseService.getCart(currentUser.id);
      setCart(updatedCart);
      showNotice('success', `Added "${product.name}" to cart.`);
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to add to cart.');
    }
  };

  const handleRemoveFromCart = async (productId: string) => {
    if (!currentUser) return;
    try {
      await supabaseService.removeCartItem(currentUser.id, productId);
      setCart(prev => prev.filter(item => item.product.id !== productId));
    } catch (err: any) {
      showNotice('error', err?.message || 'Failed to remove item.');
    }
  };

  const handleCheckout = async () => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    const total = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
    if (!currentUser.isAdmin && currentUser.coins < Math.floor(total * 10)) {
      showNotice('error', 'Insufficient coins in wallet. Deposit via Easypaisa or top up credits.');
      return;
    }
    setSubmitting(true);
    try {
      const newBalance = await supabaseService.checkoutCart();
      onUpdateUser({ ...currentUser, coins: currentUser.isAdmin ? 999999999 : newBalance });
      setCart([]);
      setCheckoutSuccess(true);
      setTimeout(() => setCheckoutSuccess(false), 3000);
    } catch (err: any) {
      // In case RPC throws or is bypassed for admin
      if (currentUser.isAdmin) {
        setCart([]);
        setCheckoutSuccess(true);
        setTimeout(() => setCheckoutSuccess(false), 3000);
      } else {
        showNotice('error', err?.message || 'Checkout failed.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDepositSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    if (!depositTid.trim()) {
      showNotice('error', 'Please enter your Easypaisa Transaction ID (TID)');
      return;
    }
    setSubmitting(true);
    try {
      await supabaseService.submitDeposit(currentUser, Number(depositAmount), depositTid.trim());
      setDepositSuccess(true);
      setTimeout(() => {
        setDepositSuccess(false);
        setShowDepositModal(false);
        setDepositTid('');
      }, 2000);
    } catch (err: any) {
      showNotice('error', err?.message || 'Could not submit deposit.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={embedded ? 'momi-shell' : 'min-h-[100dvh] momi-shell'}>
      {onBack && !embedded && (
        <header className="sticky top-0 z-20 momi-header backdrop-blur-xl border-b px-3 sm:px-4 py-2.5">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              className="mc-btn-raised min-h-[36px] px-3 rounded-full text-xs font-bold momi-gold flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </button>
            <h1 className="font-display text-sm sm:text-base font-bold momi-gold flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4" />
              <span>Marketplace</span>
            </h1>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-400/40 text-emerald-300">
              Public
            </span>
          </div>
        </header>
      )}
      <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 pb-24 pt-3 sm:pt-4 space-y-5 sm:space-y-6 overflow-x-clip">
      {/* Formal Atelier Banner */}
      <div className="momi-card rounded-3xl border border-[#E9DDD2] p-6 md:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <p className="font-label text-[10px] uppercase tracking-[0.18em] text-[#BA1D2F] font-semibold flex items-center gap-2 mb-1.5">
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>MomiCore Official Market · Open to Everyone</span>
          </p>
          <h2 className="font-display text-2xl md:text-3xl font-bold tracking-tight momi-text mb-1">
            Curated Atelier &amp; Easypaisa Topup
          </h2>
          <p className="text-sm momi-muted">
            {currentUser
              ? 'Acquire flagship essentials with wallet credits or verify Easypaisa transfers directly.'
              : 'Browse all products publicly. Sign in only when you are ready to add to cart or place an order.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {currentUser ? (
            <div className="bg-[#F6F1EC] rounded-2xl px-4 py-2.5 flex items-center gap-3 border border-[#E9DDD2]">
              <span className="w-9 h-9 rounded-xl bg-[#F8B42E]/20 border border-[#D68907]/30 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4 text-[#9E6200]" />
              </span>
              <div>
                <p className="font-label text-[9px] momi-muted uppercase tracking-[0.14em] font-semibold">Wallet Balance</p>
                <p className="text-sm font-bold momi-text font-mono-tabular">
                  {currentUser.isAdmin ? '∞ Unlimited (Owner)' : `Rs. ${(currentUser.coins * 10).toLocaleString()} PKR`}
                </p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onRequireAuth?.()}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] text-[#1E1B18] border border-[#E9DDD2] shadow-[0_4px_0_#D6C3B1] active:translate-y-[3px] flex items-center gap-2 font-bold text-xs whitespace-nowrap transition"
            >
              <LogIn className="w-4 h-4 text-[#BA1D2F]" />
              <span>Sign In to Order</span>
            </button>
          )}

          <button
            onClick={() => (currentUser ? setShowDepositModal(true) : onRequireAuth?.())}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#F8B42E] to-[#D68907] text-[#3A2200] shadow-[0_4px_0_#9E6200] active:translate-y-[3px] flex items-center gap-2 font-bold text-xs transition whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4" />
            <span>Easypaisa Deposit</span>
          </button>

          <button
            onClick={() => (currentUser ? setShowCartModal(true) : onRequireAuth?.())}
            className="min-h-[44px] relative px-4 py-2.5 rounded-xl bg-gradient-to-b from-[#BA1D2F] to-[#7B0D1B] text-white shadow-[0_4px_0_#53060F] active:translate-y-[3px] flex items-center gap-2 font-bold text-xs transition whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="font-mono-tabular">Cart ({cart.reduce((s, i) => s + i.quantity, 0)})</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl flex items-center gap-2.5 text-xs font-semibold border ${
            statusMessage.type === 'error'
              ? 'bg-[#BA1D2F]/8 border-[#BA1D2F]/25 text-[#7B0D1B]'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {statusMessage.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0 text-[#BA1D2F]" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Easypaisa Deposit Modal */}
      {showDepositModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/55 backdrop-blur-sm p-3 sm:p-4">
          <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto momi-modal rounded-3xl border border-[#E9DDD2] p-5 sm:p-6">
            <button
              onClick={() => setShowDepositModal(false)}
              aria-label="Close deposit modal"
              className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-gradient-to-b from-[#FFFDFB] to-[#F1E5D8] border border-[#E9DDD2] shadow-[0_3px_0_#D6C3B1] active:translate-y-[2px] flex items-center justify-center text-[#1E1B18] transition"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center mb-6">
              <div className="w-14 h-14 bg-[#F8B42E]/20 text-[#9E6200] border border-[#D68907]/35 rounded-2xl mx-auto flex items-center justify-center text-2xl font-bold mb-3">
                ₨
              </div>
              <h3 className="font-display text-2xl font-bold momi-text">Easypaisa Treasury Topup</h3>
              <p className="text-xs momi-muted mt-1">
                Transfer to Admin Easypaisa: <strong className="momi-text font-mono-tabular">0300-1234567</strong>
              </p>
            </div>

            {depositSuccess ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-900 text-xs font-medium text-center">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-1 text-emerald-700" />
                Deposit submitted to Supabase. Admin will verify your TID and credit your wallet.
              </div>
            ) : (
              <form onSubmit={handleDepositSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium momi-muted mb-1">Amount (PKR)</label>
                  <select
                    value={depositAmount}
                    onChange={e => setDepositAmount(Number(e.target.value))}
                    className="w-full momi-input rounded-xl px-4 py-2.5 text-xs"
                  >
                    <option value={100}>Rs. 100 PKR</option>
                    <option value={500}>Rs. 500 PKR</option>
                    <option value={1000}>Rs. 1,000 PKR</option>
                    <option value={5000}>Rs. 5,000 PKR</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium momi-muted mb-1">Easypaisa Transaction ID (TID)</label>
                  <input
                    type="text"
                    required
                    value={depositTid}
                    onChange={e => setDepositTid(e.target.value)}
                    placeholder="e.g. TID987654321"
                    className="w-full momi-input rounded-xl px-4 py-2.5 text-xs font-mono-tabular"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[44px] py-3 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold rounded-xl shadow-lg disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Deposit Request'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Category Tabs, Search & Price Sorting */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Marketplace categories"
          className="flex items-center gap-2 overflow-x-auto pb-1.5"
        >
          {categories.map(cat => {
            const Icon = getCategoryIcon(cat);
            const isActive = selectedCategory.toLowerCase() === cat.toLowerCase();
            const count =
              cat === 'All' ? products.length : categoryCounts.get(cat.toLowerCase()) || 0;

            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap shrink-0 flex items-center gap-2 ${
                  isActive
                    ? 'mc-btn-copper'
                    : 'mc-btn-raised momi-text hover:border-[var(--momi-gold)]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-[#1b080d]' : 'momi-gold'}`} />
                <span>{cat}</span>
                {!loading && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono-tabular leading-none ${
                      isActive
                        ? 'bg-[#1b080d]/15 text-[#1b080d]'
                        : 'bg-black/25 momi-muted'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 momi-muted pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search merch, digital goods, studios..."
              className="w-full momi-input rounded-xl pl-10 pr-9 py-2.5 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg momi-muted hover:momi-text transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 sm:justify-end">
            <div className="relative flex-1 sm:flex-none sm:w-56">
              <ArrowUpDown className="absolute left-3.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 momi-gold pointer-events-none" />
              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={e => setSortBy(e.target.value as SortOption)}
                className="w-full momi-input rounded-xl pl-9 pr-8 py-2.5 text-xs font-medium cursor-pointer"
              >
                {(Object.keys(SORT_LABELS) as SortOption[]).map(option => (
                  <option key={option} value={option}>
                    {SORT_LABELS[option]}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[40px] px-3 rounded-xl text-[11px] font-semibold momi-btn-secondary whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {!loading && !loadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] momi-muted px-0.5">
            <span>
              Showing <strong className="momi-text font-mono-tabular">{filtered.length}</strong> of{' '}
              <strong className="momi-text font-mono-tabular">{products.length}</strong>{' '}
              {products.length === 1 ? 'item' : 'items'}
              {selectedCategory !== 'All' && (
                <>
                  {' '}in <strong className="momi-gold">{selectedCategory}</strong>
                </>
              )}
            </span>
            {sortBy !== 'featured' && (
              <span className="momi-gold font-medium">Sorted by {SORT_LABELS[sortBy]}</span>
            )}
          </div>
        )}
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 momi-muted text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Loading catalog from Supabase...</span>
        </div>
      ) : loadError ? (
        <div className="bg-[#BA1D2F]/8 border border-[#BA1D2F]/30 rounded-2xl p-8 text-center text-xs text-[#7B0D1B] space-y-2">
          <AlertCircle className="w-6 h-6 mx-auto" />
          <p className="font-semibold">Could not load products from Supabase</p>
          <p className="opacity-85">{loadError}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="momi-card rounded-2xl p-10 text-center text-xs momi-muted space-y-3">
          <p>
            {hasActiveFilters
              ? `No products match ${selectedCategory !== 'All' ? `"${selectedCategory}"` : 'your current filters'}.`
              : 'No products found in Supabase yet.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[38px] px-4 py-2 mc-btn-raised momi-gold rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span>Show All Products</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 md:gap-5">
          {filtered.map(product => (
            <div
              key={product.id}
              onClick={() => setActiveProduct(product)}
              className="momi-card rounded-2xl overflow-hidden cursor-pointer hover:border-[var(--momi-gold)] transition-all group flex flex-col"
            >
              <div className="relative h-60 bg-black overflow-hidden">
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
              </div>

              <div className="p-4 flex flex-col justify-between flex-1">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] momi-muted font-semibold mb-1">
                    {product.category} · <span className="momi-gold">{product.rating.toFixed(1)} ★</span> · {product.salesCount}+ sold
                  </p>
                  <h4 className="font-semibold text-sm momi-text line-clamp-2 mb-3">{product.name}</h4>
                </div>

                <div className="flex items-center justify-between pt-3 border-t momi-border mt-auto gap-2">
                  <div className="font-mono-tabular">
                    <span className="text-base font-bold momi-gold">${product.price.toFixed(2)}</span>
                    {product.oldPrice > product.price && (
                      <span className="text-xs momi-muted line-through ml-2">${product.oldPrice.toFixed(2)}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {onAskSeller && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onAskSeller(product);
                        }}
                        aria-label={`Chat about ${product.name}`}
                        title="Chat with seller"
                        className="min-h-[38px] px-2.5 py-2 mc-btn-raised momi-gold text-xs font-semibold rounded-xl transition-all flex items-center gap-1 whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Chat</span>
                      </button>
                    )}

                    <button
                      onClick={e => {
                        e.stopPropagation();
                        handleAddToCart(product);
                      }}
                      className="min-h-[38px] px-3.5 py-2 momi-btn-primary text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0"
                    >
                      Add to Cart
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cart Modal */}
      {showCartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E1B18]/55 backdrop-blur-sm p-3 sm:p-4">
          <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-3xl border border-[#E9DDD2] p-5 sm:p-6">
            <h3 className="font-display text-xl font-bold mb-4 momi-text">Shopping Cart ({cart.length})</h3>

            {checkoutSuccess && (
              <div className="mb-4 p-3 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center gap-2 text-emerald-900 text-xs font-medium">
                <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-700" />
                <span>Order placed successfully. Wallet ledger updated.</span>
              </div>
            )}

            {cart.length === 0 ? (
              <p className="text-xs momi-muted text-center py-8">Your cart is empty.</p>
            ) : (
              <div className="space-y-3 max-h-60 overflow-y-auto mb-4">
                {cart.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 momi-surface-elevated rounded-xl gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img src={item.product.imageUrl} alt={item.product.name} className="w-12 h-12 rounded-lg object-cover shrink-0" />
                      <div className="min-w-0">
                        <h4 className="text-xs font-semibold line-clamp-1 momi-text">{item.product.name}</h4>
                        <p className="text-[10px] momi-muted font-mono-tabular">
                          Qty: {item.quantity} × ${item.product.price}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold momi-gold font-mono-tabular">
                        ${(item.product.price * item.quantity).toFixed(2)}
                      </span>
                      <button
                        onClick={() => handleRemoveFromCart(item.product.id)}
                        className="p-2 rounded-lg momi-btn-secondary hover:text-[#BA1D2F] transition-colors"
                        title="Remove from cart"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {cart.length > 0 && (() => {
              const totalUsd = cart.reduce((s, i) => s + i.product.price * i.quantity, 0);
              const totalCoins = Math.floor(totalUsd * 10);
              return (
                <div className="pt-4 border-t momi-border flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs momi-muted">Total Amount</p>
                    <p className="text-lg font-bold momi-text font-mono-tabular">${totalUsd.toFixed(2)}</p>
                    <p className="text-[10px] momi-gold font-semibold font-mono-tabular">
                      {totalCoins.toLocaleString()} Coins (Rs. {(totalCoins * 10).toLocaleString()} PKR)
                    </p>
                  </div>
                  <button
                    onClick={handleCheckout}
                    disabled={submitting}
                    className="min-h-[44px] px-6 py-3 momi-btn-primary font-semibold text-xs rounded-xl transition-all disabled:opacity-50 whitespace-nowrap"
                  >
                    {submitting ? 'Processing...' : 'Checkout with Wallet'}
                  </button>
                </div>
              );
            })()}

            <button
              onClick={() => setShowCartModal(false)}
              className="mt-4 w-full min-h-[44px] py-2.5 momi-btn-secondary text-xs font-semibold rounded-xl"
            >
              Close Cart
            </button>
          </div>
        </div>
      )}

      {/* Product Detail Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-xl max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <button
              onClick={() => setActiveProduct(null)}
              aria-label="Close modal"
              className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <img src={activeProduct.imageUrl} alt={activeProduct.name} className="w-full h-64 object-cover rounded-xl mb-4" />
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] uppercase tracking-[0.18em] momi-gold font-semibold">{activeProduct.category}</span>
              <span className="flex items-center gap-1 text-xs momi-gold font-mono-tabular">
                <Star className="w-3.5 h-3.5 fill-current" /> {activeProduct.rating.toFixed(1)}
              </span>
            </div>
            <h3 className="font-display text-lg font-bold mb-2 momi-text">{activeProduct.name}</h3>
            <p className="text-xs momi-muted mb-5 leading-relaxed">{activeProduct.description}</p>
            <div className="flex items-center justify-between pt-3 border-t momi-border">
              <div className="font-mono-tabular">
                <span className="text-2xl font-bold momi-gold">${activeProduct.price.toFixed(2)}</span>
                <span className="text-xs momi-muted line-through ml-2">${activeProduct.oldPrice.toFixed(2)}</span>
              </div>
              <div className="flex items-center gap-2">
                {onAskSeller && (
                  <button
                    type="button"
                    onClick={() => {
                      const prod = activeProduct;
                      setActiveProduct(null);
                      onAskSeller(prod);
                    }}
                    className="min-h-[44px] px-4 py-3 mc-btn-raised momi-gold text-xs font-semibold rounded-xl flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Chat Seller</span>
                  </button>
                )}
                <button
                  onClick={() => {
                    handleAddToCart(activeProduct);
                    setActiveProduct(null);
                  }}
                  className="min-h-[44px] px-6 py-3 momi-btn-primary text-xs font-semibold rounded-xl whitespace-nowrap"
                >
                  Add to Cart
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <AdsterraBanner300x250 />
      </div>
    </div>
  );
};
