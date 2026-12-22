import React, { useState, useEffect } from 'react';
import { Product, User, CartItem } from '../types';
import { supabaseService } from '../services/supabaseService';
import { ShoppingBag, ShoppingCart, Search, Star, Wallet, CheckCircle2, CreditCard, AlertCircle, Loader2, Trash2, X, ArrowLeft, LogIn } from 'lucide-react';
import { AdsterraBanner300x250 } from './AdsterraBanner300x250';

interface MarketViewProps {
  currentUser: User | null;
  onUpdateUser: (user: User) => void;
  onRequireAuth?: () => void;
  onBack?: () => void;
}

export const MarketView: React.FC<MarketViewProps> = ({ currentUser, onUpdateUser, onRequireAuth, onBack }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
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

  const categories = ['All', ...Array.from(new Set(['Fashion', 'Tech', 'Lifestyle', ...products.map(p => p.category)]))];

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

  const filtered = products.filter(p => {
    const matchCat = selectedCategory === 'All' || p.category === selectedCategory;
    const matchSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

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
    <div className="min-h-[100dvh] momi-shell">
      {onBack && (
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
      <div className="momi-hero rounded-2xl p-6 md:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold flex items-center gap-2 mb-1.5">
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>MomiCore Official Market · Open to Everyone</span>
          </p>
          <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide momi-text mb-1">
            Curated Atelier &amp; Easypaisa Topup
          </h2>
          <p className="text-xs momi-muted">
            {currentUser
              ? 'Acquire flagship essentials with wallet credits or verify Easypaisa transfers directly.'
              : 'Browse all products publicly. Sign in only when you are ready to add to cart or place an order.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {currentUser ? (
            <div className="momi-surface-elevated rounded-xl px-4 py-2.5 flex items-center gap-3 border momi-border">
              <Wallet className="w-5 h-5 momi-gold shrink-0" />
              <div>
                <p className="text-[10px] momi-muted uppercase tracking-[0.15em] font-medium">Wallet Balance</p>
                <p className="text-sm font-bold momi-gold font-mono-tabular">
                  {currentUser.isAdmin ? '∞ Unlimited (Owner)' : `Rs. ${(currentUser.coins * 10).toLocaleString()} PKR`}
                </p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onRequireAuth?.()}
              className="min-h-[44px] px-4 py-2.5 mc-btn-raised momi-gold rounded-xl flex items-center gap-2 font-semibold text-xs whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In to Order</span>
            </button>
          )}

          <button
            onClick={() => (currentUser ? setShowDepositModal(true) : onRequireAuth?.())}
            className="min-h-[44px] px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xl flex items-center gap-2 font-semibold text-xs shadow-lg transition-all whitespace-nowrap"
          >
            <CreditCard className="w-4 h-4" />
            <span>Easypaisa Deposit</span>
          </button>

          <button
            onClick={() => (currentUser ? setShowCartModal(true) : onRequireAuth?.())}
            className="min-h-[44px] relative px-4 py-2.5 momi-btn-primary rounded-xl flex items-center gap-2 font-semibold text-xs transition-all whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="font-mono-tabular">Cart ({cart.reduce((s, i) => s + i.quantity, 0)})</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`p-3.5 rounded-xl flex items-center gap-2 text-xs font-medium border ${
            statusMessage.type === 'error'
              ? 'bg-red-500/15 border-red-500/40 text-red-400'
              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
          }`}
        >
          {statusMessage.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Easypaisa Deposit Modal */}
      {showDepositModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <button
              onClick={() => setShowDepositModal(false)}
              aria-label="Close deposit modal"
              className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center mb-6">
              <div className="w-14 h-14 bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 rounded-2xl mx-auto flex items-center justify-center text-2xl font-bold mb-3">
                ₨
              </div>
              <h3 className="font-display text-xl font-bold momi-text">Easypaisa Treasury Topup</h3>
              <p className="text-xs momi-muted mt-1">
                Transfer to Admin Easypaisa: <strong className="momi-text font-mono-tabular">0300-1234567</strong>
              </p>
            </div>

            {depositSuccess ? (
              <div className="p-4 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-400 text-xs font-medium text-center">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-1" />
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

      {/* Search & Categories */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-1">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                selectedCategory === cat ? 'momi-btn-primary' : 'momi-btn-secondary'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search atelier products..."
            className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-xs"
          />
        </div>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 momi-muted text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin momi-gold" />
          <span>Loading catalog from Supabase...</span>
        </div>
      ) : loadError ? (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-8 text-center text-xs text-red-400 space-y-2">
          <AlertCircle className="w-6 h-6 mx-auto" />
          <p className="font-semibold">Could not load products from Supabase</p>
          <p className="opacity-80">{loadError}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="momi-card rounded-2xl p-10 text-center text-xs momi-muted">
          No products found in Supabase for this filter.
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

                  <button
                    onClick={e => {
                      e.stopPropagation();
                      handleAddToCart(product);
                    }}
                    className="min-h-[38px] px-4 py-2 momi-btn-primary text-xs font-semibold rounded-xl transition-all whitespace-nowrap shrink-0"
                  >
                    Add to Cart
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Cart Modal */}
      {showCartModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <h3 className="font-display text-xl font-bold mb-4 momi-text">Shopping Cart ({cart.length})</h3>

            {checkoutSuccess && (
              <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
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
                        className="p-2 rounded-lg momi-btn-secondary hover:text-red-400 transition-colors"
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
              <button
                onClick={() => {
                  handleAddToCart(activeProduct);
                  setActiveProduct(null);
                }}
                className="min-h-[44px] px-6 py-3 momi-btn-primary text-xs font-semibold rounded-xl"
              >
                Add to Cart
              </button>
            </div>
          </div>
        </div>
      )}
      <AdsterraBanner300x250 />
      </div>
    </div>
  );
};
