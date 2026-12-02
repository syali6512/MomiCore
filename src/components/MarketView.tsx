import React, { useState, useEffect } from 'react';
import { Product, User, CartItem } from '../types';
import { supabaseService } from '../services/supabaseService';
import { ShoppingBag, ShoppingCart, Search, Star, Wallet, CheckCircle2, CreditCard, AlertCircle, Loader2, Trash2 } from 'lucide-react';

interface MarketViewProps {
  currentUser: User | null;
  onUpdateUser: (user: User) => void;
  onRequireAuth?: () => void;
}

export const MarketView: React.FC<MarketViewProps> = ({ currentUser, onUpdateUser, onRequireAuth }) => {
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
    if (currentUser.coins < Math.floor(total * 10)) {
      showNotice('error', 'Not enough coins in wallet! Deposit via Easypaisa or play games to earn credits.');
      return;
    }
    setSubmitting(true);
    try {
      const newBalance = await supabaseService.checkoutCart();
      onUpdateUser({ ...currentUser, coins: newBalance });
      setCart([]);
      setCheckoutSuccess(true);
      setTimeout(() => setCheckoutSuccess(false), 3000);
    } catch (err: any) {
      showNotice('error', err?.message || 'Checkout failed.');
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
    <div className="w-full max-w-7xl mx-auto px-4 pb-24 pt-2 text-white">
      {/* Market Header Banner */}
      <div className="bg-gradient-to-r from-zinc-900 via-zinc-950 to-black border border-zinc-800 rounded-3xl p-6 mb-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-[#FF2442]/20 text-[#FF2442] text-xs font-semibold rounded-full mb-2">
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>MoMi Official Market & Wallet Topup</span>
          </div>
          <h2 className="text-2xl font-black tracking-tight mb-1">Buy Credits via Easypaisa & Shop Gear</h2>
          <p className="text-xs text-zinc-400">Transfer funds to admin Easypaisa account and get instant wallet credits.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3 flex items-center gap-3">
            <Wallet className="w-5 h-5 text-amber-400" />
            <div>
              <p className="text-[10px] text-zinc-400 uppercase font-medium">Wallet Balance</p>
              <p className="text-sm font-bold text-amber-400">
                Rs. {((currentUser?.coins ?? 0) * 10).toLocaleString()} PKR
              </p>
            </div>
          </div>

          <button
            onClick={() => (currentUser ? setShowDepositModal(true) : onRequireAuth?.())}
            className="px-4 py-3 bg-emerald-600 hover:bg-emerald-500 rounded-2xl flex items-center gap-2 font-semibold text-xs shadow-lg shadow-emerald-600/30 transition-all"
          >
            <CreditCard className="w-4 h-4" />
            <span>Easypaisa Deposit</span>
          </button>

          <button
            onClick={() => (currentUser ? setShowCartModal(true) : onRequireAuth?.())}
            className="relative px-4 py-3 bg-[#FF2442] hover:bg-[#e01d3a] rounded-2xl flex items-center gap-2 font-semibold text-xs shadow-lg shadow-[#FF2442]/30 transition-all"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Cart ({cart.reduce((s, i) => s + i.quantity, 0)})</span>
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`mb-4 p-3 rounded-xl flex items-center gap-2 text-xs font-medium border ${
            statusMessage.type === 'error'
              ? 'bg-red-500/15 border-red-500/40 text-red-300'
              : 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
          }`}
        >
          {statusMessage.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Easypaisa Deposit Modal */}
      {showDepositModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative w-full max-w-md bg-zinc-900 border border-emerald-500/50 rounded-3xl p-6 shadow-2xl">
            <button
              onClick={() => setShowDepositModal(false)}
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700"
            >
              ✕
            </button>

            <div className="text-center mb-6">
              <div className="w-14 h-14 bg-emerald-500/20 text-emerald-400 rounded-2xl mx-auto flex items-center justify-center text-2xl font-bold mb-2">
                ₨
              </div>
              <h3 className="text-xl font-bold">Easypaisa Direct Topup</h3>
              <p className="text-xs text-zinc-400 mt-1">
                Transfer amount to Admin Easypaisa: <strong className="text-white">0300-1234567</strong>
              </p>
            </div>

            {depositSuccess ? (
              <div className="p-4 bg-emerald-500/20 border border-emerald-500/50 rounded-2xl text-emerald-400 text-xs font-medium text-center">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-1" />
                Deposit submitted to Supabase! Admin will verify your TID and credit your wallet.
              </div>
            ) : (
              <form onSubmit={handleDepositSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Amount (PKR)</label>
                  <select
                    value={depositAmount}
                    onChange={e => setDepositAmount(Number(e.target.value))}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value={100}>Rs. 100 PKR</option>
                    <option value={500}>Rs. 500 PKR</option>
                    <option value={1000}>Rs. 1,000 PKR</option>
                    <option value={5000}>Rs. 5,000 PKR</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-400 mb-1">Easypaisa Transaction ID (TID)</label>
                  <input
                    type="text"
                    required
                    value={depositTid}
                    onChange={e => setDepositTid(e.target.value)}
                    placeholder="e.g. TID987654321"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl shadow-lg disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Deposit Request'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Search & Categories */}
      <div className="flex flex-col md:flex-row items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-2 md:pb-0">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${selectedCategory === cat ? 'bg-[#FF2442] text-white shadow-lg shadow-[#FF2442]/30' : 'bg-zinc-900 text-zinc-400 hover:text-white border border-zinc-800'}`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search market products..."
            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-10 pr-4 py-2 text-xs text-white focus:outline-none focus:border-[#FF2442]"
          />
        </div>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-400 text-xs gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-[#FF2442]" />
          <span>Loading products from Supabase...</span>
        </div>
      ) : loadError ? (
        <div className="bg-red-500/10 border border-red-500/30 rounded-3xl p-8 text-center text-xs text-red-300 space-y-2">
          <AlertCircle className="w-6 h-6 mx-auto text-red-400" />
          <p className="font-semibold">Could not load products from Supabase</p>
          <p className="text-red-300/80">{loadError}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-10 text-center text-xs text-zinc-400">
          No products found in Supabase for this filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {filtered.map(product => (
            <div
              key={product.id}
              onClick={() => setActiveProduct(product)}
              className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden cursor-pointer hover:border-zinc-700 transition-all group flex flex-col"
            >
              <div className="relative h-60 bg-black overflow-hidden">
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  referrerPolicy="no-referrer"
                />
                <span className="absolute top-3 left-3 px-2.5 py-1 bg-black/60 backdrop-blur-md rounded-full text-[10px] font-semibold text-white">
                  {product.category}
                </span>
              </div>

              <div className="p-4 flex flex-col justify-between flex-1">
                <div>
                  <h4 className="font-bold text-sm text-zinc-100 line-clamp-2 mb-2">{product.name}</h4>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="flex items-center text-amber-400 text-xs font-bold gap-1">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      <span>{product.rating}</span>
                    </div>
                    <span className="text-zinc-500 text-xs">·</span>
                    <span className="text-xs text-zinc-400">{product.salesCount}+ sold</span>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-zinc-800 mt-auto">
                  <div>
                    <span className="text-base font-black text-[#FF2442]">${product.price.toFixed(2)}</span>
                    <span className="text-xs text-zinc-500 line-through ml-2">${product.oldPrice.toFixed(2)}</span>
                  </div>

                  <button
                    onClick={e => {
                      e.stopPropagation();
                      handleAddToCart(product);
                    }}
                    className="px-3.5 py-2 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-semibold rounded-xl shadow transition-all"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl">
            <h3 className="text-xl font-bold mb-4">Shopping Cart ({cart.length})</h3>

            {checkoutSuccess && (
              <div className="mb-4 p-3 bg-emerald-500/20 border border-emerald-500/50 rounded-xl flex items-center gap-2 text-emerald-400 text-xs font-medium">
                <CheckCircle2 className="w-5 h-5" />
                <span>Order placed successfully! Wallet coins deducted & transaction logged.</span>
              </div>
            )}

            {cart.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-8">Your cart is empty.</p>
            ) : (
              <div className="space-y-3 max-h-60 overflow-y-auto mb-4">
                {cart.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-800 rounded-2xl gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img src={item.product.imageUrl} alt={item.product.name} className="w-12 h-12 rounded-xl object-cover shrink-0" />
                      <div className="min-w-0">
                        <h4 className="text-xs font-bold line-clamp-1">{item.product.name}</h4>
                        <p className="text-[10px] text-zinc-400">
                          Qty: {item.quantity} × ${item.product.price}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-bold text-[#FF2442]">${(item.product.price * item.quantity).toFixed(2)}</span>
                      <button
                        onClick={() => handleRemoveFromCart(item.product.id)}
                        className="p-1.5 rounded-lg bg-zinc-900 hover:bg-red-500/20 text-zinc-400 hover:text-red-400 transition-colors"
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
                <div className="pt-4 border-t border-zinc-800 flex items-center justify-between">
                  <div>
                    <p className="text-xs text-zinc-400">Total Amount</p>
                    <p className="text-lg font-black text-white">${totalUsd.toFixed(2)}</p>
                    <p className="text-[10px] text-amber-400 font-semibold">
                      {totalCoins.toLocaleString()} Coins (Rs. {(totalCoins * 10).toLocaleString()} PKR)
                    </p>
                  </div>
                  <button
                    onClick={handleCheckout}
                    disabled={submitting}
                    className="px-6 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold text-xs rounded-xl shadow-lg shadow-[#FF2442]/30 transition-all disabled:opacity-50"
                  >
                    {submitting ? 'Processing...' : 'Checkout with Wallet'}
                  </button>
                </div>
              );
            })()}

            <button
              onClick={() => setShowCartModal(false)}
              className="mt-4 w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold rounded-xl"
            >
              Close Cart
            </button>
          </div>
        </div>
      )}

      {/* Product Detail Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative w-full max-w-xl bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl">
            <button
              onClick={() => setActiveProduct(null)}
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700"
            >
              ✕
            </button>
            <img src={activeProduct.imageUrl} alt={activeProduct.name} className="w-full h-64 object-cover rounded-2xl mb-4" />
            <h3 className="text-lg font-bold mb-2">{activeProduct.name}</h3>
            <p className="text-xs text-zinc-400 mb-4">{activeProduct.description}</p>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-2xl font-black text-[#FF2442]">${activeProduct.price.toFixed(2)}</span>
                <span className="text-xs text-zinc-500 line-through ml-2">${activeProduct.oldPrice.toFixed(2)}</span>
              </div>
              <button
                onClick={() => {
                  handleAddToCart(activeProduct);
                  setActiveProduct(null);
                }}
                className="px-6 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-semibold rounded-xl shadow"
              >
                Add to Cart
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
