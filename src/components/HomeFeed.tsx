import React, { useState, useRef } from 'react';
import { Note, Product, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { PWAInstallButton } from './PWAInstallButton';
import {
  Heart,
  Search,
  Play,
  MapPin,
  Loader2,
  Sparkles,
  Plus,
  ShoppingBag,
  Star,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  X,
} from 'lucide-react';

interface HomeFeedProps {
  notes: Note[];
  products: Product[];
  productsLoading: boolean;
  productsError: string | null;
  onSelectNote: (note: Note) => void;
  currentUser: User | null;
  onRefresh: () => Promise<void> | void;
  onRequireAuth?: () => void;
  onOpenCreate?: () => void;
  onNavigateMarket?: () => void;
}

export const HomeFeed: React.FC<HomeFeedProps> = ({
  notes,
  products,
  productsLoading,
  productsError,
  onSelectNote,
  currentUser,
  onRefresh,
  onRequireAuth,
  onOpenCreate,
  onNavigateMarket,
}) => {
  const [subTab, setSubTab] = useState<'following' | 'explore' | 'nearby'>('explore');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [cartNotice, setCartNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Pull to refresh state
  const [isPulling, setIsPulling] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startY = useRef(0);

  const productCategories = ['All', ...Array.from(new Set(products.map(p => p.category)))];

  const filteredProducts = products.filter(p => {
    const matchCategory = selectedCategory === 'All' || p.category === selectedCategory;
    if (!searchQuery.trim()) return matchCategory;
    const q = searchQuery.toLowerCase();
    return (
      matchCategory &&
      (p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q))
    );
  });

  const filteredNotes = notes.filter(n => {
    if (subTab === 'following' && !n.isLiked && !n.isSaved && n.userId !== currentUser?.id) {
      return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q) ||
        n.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    return true;
  });

  const handleLikeClick = async (e: React.MouseEvent, noteId: string) => {
    e.stopPropagation();
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    await supabaseService.toggleLikeNote(noteId);
    await onRefresh();
  };

  const handleAddToCart = async (product: Product) => {
    if (!currentUser) {
      onRequireAuth?.();
      return;
    }
    try {
      await supabaseService.addToCart(currentUser.id, product);
      setCartNotice({ type: 'success', text: `Added "${product.name}" to your cart.` });
      setTimeout(() => setCartNotice(null), 3000);
    } catch (err: any) {
      setCartNotice({ type: 'error', text: err?.message || 'Failed to add product to cart.' });
      setTimeout(() => setCartNotice(null), 3500);
    }
  };

  // Touch handlers for pull to refresh
  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY === 0) {
      startY.current = e.touches[0].clientY;
      setIsPulling(true);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isPulling) return;
    const currentY = e.touches[0].clientY;
    const distance = currentY - startY.current;
    if (distance > 0 && window.scrollY === 0) {
      setPullDistance(Math.min(distance * 0.5, 110));
    }
  };

  const handleTouchEnd = async () => {
    if (!isPulling) return;
    if (pullDistance > 55) {
      setIsRefreshing(true);
      await onRefresh();
      setIsRefreshing(false);
      setPullDistance(0);
      setIsPulling(false);
    } else {
      setPullDistance(0);
      setIsPulling(false);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="w-full max-w-7xl mx-auto px-4 pb-24 pt-2 relative"
    >
      {/* Prominent Pull-to-Refresh Visual Spinner & Progress Indicator */}
      {(pullDistance > 0 || isRefreshing) && (
        <div
          style={{ height: `${isRefreshing ? 70 : Math.max(pullDistance, 20)}px` }}
          className="flex flex-col items-center justify-center overflow-hidden transition-all duration-300 bg-zinc-900/80 border border-zinc-800 rounded-2xl mb-4 shadow-lg backdrop-blur-md"
        >
          <div className="flex items-center gap-3 text-[#FF2442]">
            <div className="p-2 bg-[#FF2442]/10 rounded-full">
              <Loader2 className="w-6 h-6 animate-spin text-[#FF2442]" />
            </div>
            <div className="flex flex-col text-left">
              <span className="text-xs font-bold text-white">
                {isRefreshing ? 'Reloading Latest Feed...' : pullDistance > 55 ? 'Release to Reload Feed' : 'Pull down further to reload'}
              </span>
              <span className="text-[10px] text-zinc-400">
                {isRefreshing ? 'Syncing with Supabase...' : `${Math.round((pullDistance / 55) * 100)}% progress`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 1-Tap Install Button on Home Screen Top */}
      <div className="mb-4">
        <PWAInstallButton />
      </div>

      {/* Top Header Tabs & Search Bar */}
      <div className="flex items-center justify-between mb-5 gap-4">
        <div className="flex items-center gap-6">
          <button
            onClick={() => setSubTab('following')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${subTab === 'following' ? 'border-[#FF2442]' : 'border-transparent text-zinc-400 hover:opacity-80'}`}
          >
            Following
          </button>
          <button
            onClick={() => setSubTab('explore')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${subTab === 'explore' ? 'border-[#FF2442]' : 'border-transparent text-zinc-400 hover:opacity-80'}`}
          >
            Explore
          </button>
          <button
            onClick={() => setSubTab('nearby')}
            className={`text-sm font-semibold transition-colors pb-1 border-b-2 ${subTab === 'nearby' ? 'border-[#FF2442]' : 'border-transparent text-zinc-400 hover:opacity-80'}`}
          >
            Nearby
          </button>
        </div>

        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-zinc-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search products, notes & tags..."
            className="w-full bg-zinc-900/40 border border-zinc-800 rounded-full pl-10 pr-4 py-2 text-xs focus:outline-none focus:border-[#FF2442]"
          />
        </div>
      </div>

      {cartNotice && (
        <div
          className={`mb-4 p-3 rounded-xl flex items-center gap-2 text-xs font-medium border ${
            cartNotice.type === 'error'
              ? 'bg-red-500/15 border-red-500/40 text-red-300'
              : 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
          }`}
        >
          {cartNotice.type === 'error' ? <AlertCircle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{cartNotice.text}</span>
        </div>
      )}

      {/* Supabase Live Products Section */}
      <section className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#FF2442]/15 text-[#FF2442] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm md:text-base font-bold leading-tight">MoMi Featured Store</h3>
              <p className="text-[11px] text-zinc-400">Loaded live from Supabase products table</p>
            </div>
          </div>

          {onNavigateMarket && (
            <button
              onClick={onNavigateMarket}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF2442] hover:underline"
            >
              <span>Open Full Market</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {products.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-3 mb-2">
            {productCategories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-[#FF2442] text-white shadow-md shadow-[#FF2442]/25'
                    : 'bg-zinc-900/70 text-zinc-400 hover:text-white border border-zinc-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {productsLoading ? (
          <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <Loader2 className="w-5 h-5 animate-spin text-[#FF2442]" />
            <span>Loading products from Supabase...</span>
          </div>
        ) : productsError ? (
          <div className="bg-red-500/10 border border-red-500/30 rounded-3xl p-6 text-center space-y-2 text-xs text-red-300">
            <AlertCircle className="w-6 h-6 mx-auto text-red-400" />
            <p className="font-bold">Could not load products from Supabase</p>
            <p className="text-red-300/80">{productsError}</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-8 text-center text-xs text-zinc-400">
            {products.length === 0
              ? 'No products found in Supabase yet. Run the products SQL seed in your Supabase SQL Editor.'
              : 'No products matched your filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
            {filteredProducts.map(product => (
              <div
                key={product.id}
                onClick={() => setActiveProduct(product)}
                className="bg-zinc-900/70 border border-zinc-800/90 rounded-2xl overflow-hidden cursor-pointer hover:border-zinc-700 transition-all group flex flex-col shadow-sm"
              >
                <div className="relative h-44 md:h-52 bg-black overflow-hidden">
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    referrerPolicy="no-referrer"
                  />
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 bg-black/70 backdrop-blur-md rounded-full text-[10px] font-semibold text-white">
                    {product.category}
                  </span>
                </div>

                <div className="p-3 flex flex-col justify-between flex-1">
                  <div>
                    <h4 className="font-bold text-xs md:text-sm line-clamp-2 mb-1.5 leading-snug text-white">
                      {product.name}
                    </h4>
                    <div className="flex items-center gap-1.5 text-[11px] text-amber-400 font-semibold mb-2">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      <span>{product.rating.toFixed(1)}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-800/70 mt-auto gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-sm font-black text-[#FF2442]">${product.price.toFixed(2)}</span>
                      {product.oldPrice > product.price && (
                        <span className="text-[10px] text-zinc-500 line-through">${product.oldPrice.toFixed(2)}</span>
                      )}
                    </div>

                    <button
                      onClick={e => {
                        e.stopPropagation();
                        handleAddToCart(product);
                      }}
                      className="px-2.5 py-1.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-[11px] font-semibold rounded-lg shadow transition-all shrink-0"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {subTab === 'nearby' && (
        <div className="mb-4 p-3 bg-zinc-900/50 border border-zinc-800 rounded-2xl flex items-center gap-3 text-xs">
          <MapPin className="w-4 h-4 text-[#FF2442] shrink-0" />
          <span>Showing your saved notes synced from Supabase.</span>
        </div>
      )}

      {/* Community Notes Feed */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#FF2442]" />
            <h3 className="text-sm md:text-base font-bold">Creator Notes</h3>
          </div>
          {currentUser && onOpenCreate && (
            <button
              onClick={onOpenCreate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-semibold rounded-xl text-white"
            >
              <Plus className="w-3.5 h-3.5 text-[#FF2442]" />
              <span>New Note</span>
            </button>
          )}
        </div>

        {!currentUser ? (
          <div className="bg-zinc-900/70 border border-zinc-800 rounded-3xl p-8 text-center space-y-3">
            <Sparkles className="w-8 h-8 text-[#FF2442] mx-auto" />
            <h3 className="text-base font-bold text-white">Sign in for Private Notes, Wallet & Ludo</h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Products above are publicly readable, while your personal notes, wallet balance, messages, and transactions stay protected with Row-Level Security.
            </p>
            <button
              onClick={onRequireAuth}
              className="px-6 py-2.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl shadow-lg shadow-[#FF2442]/30"
            >
              Sign In / Create Account
            </button>
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="bg-zinc-900/70 border border-zinc-800 rounded-3xl p-8 text-center space-y-3">
            <Sparkles className="w-8 h-8 text-amber-400 mx-auto" />
            <h3 className="text-base font-bold text-white">No notes yet</h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              {searchQuery
                ? 'No notes matched your search query.'
                : 'Create your first note to see it stored live in your Supabase database.'}
            </p>
            {!searchQuery && onOpenCreate && (
              <button
                onClick={onOpenCreate}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-bold rounded-xl shadow-lg"
              >
                <Plus className="w-4 h-4" />
                Create Your First Note
              </button>
            )}
          </div>
        ) : (
          /* 2-Column Masonry Grid */
          <div className="grid grid-cols-2 gap-3 md:gap-4">
            {filteredNotes.map((note, index) => {
              const isTall = index % 3 === 0;
              const isVideo = Boolean(note.videoUrl);

              return (
                <div
                  key={note.id}
                  onClick={() => onSelectNote(note)}
                  className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl overflow-hidden cursor-pointer hover:border-zinc-700 transition-all group flex flex-col shadow-sm"
                >
                  <div className={`relative w-full ${isTall ? 'h-72 md:h-96' : 'h-48 md:h-64'} bg-black overflow-hidden`}>
                    {isVideo && playingVideoId === note.id ? (
                      <video
                        src={note.videoUrl}
                        autoPlay
                        controls
                        className="w-full h-full object-cover"
                        onEnded={() => setPlayingVideoId(null)}
                      />
                    ) : (
                      <>
                        <img
                          src={note.images?.[0] || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg'}
                          alt={note.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                        />
                        {isVideo && (
                          <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                            <button
                              onClick={e => {
                                e.stopPropagation();
                                setPlayingVideoId(note.id);
                              }}
                              className="w-12 h-12 rounded-full bg-[#FF2442] text-white flex items-center justify-center shadow-lg hover:scale-110 transition-transform"
                            >
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="p-3 flex flex-col justify-between flex-1">
                    <h4 className="font-bold text-xs md:text-sm line-clamp-2 mb-2 leading-snug">
                      {note.title}
                    </h4>

                    <div className="flex items-center justify-between pt-2 border-t border-zinc-800/60 mt-auto">
                      <div className="flex items-center gap-2">
                        <img src={note.author.avatar} alt={note.author.name} className="w-5 h-5 rounded-full object-cover" />
                        <span className="text-[11px] opacity-80 truncate max-w-[90px] md:max-w-[120px]">{note.author.name}</span>
                      </div>

                      <button
                        onClick={e => handleLikeClick(e, note.id)}
                        className="flex items-center gap-1 text-xs opacity-80 hover:text-[#FF2442] transition-colors"
                      >
                        <Heart className={`w-4 h-4 ${note.isLiked ? 'fill-[#FF2442] text-[#FF2442]' : ''}`} />
                        <span className="tabular-nums font-medium">{note.likes}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Product Detail Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="relative w-full max-w-lg bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl text-white">
            <button
              onClick={() => setActiveProduct(null)}
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={activeProduct.imageUrl}
              alt={activeProduct.name}
              className="w-full h-60 object-cover rounded-2xl mb-4"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="px-2.5 py-1 bg-zinc-800 rounded-full text-[10px] font-semibold text-zinc-300">
                {activeProduct.category}
              </span>
              <div className="flex items-center gap-1 text-amber-400 text-xs font-bold">
                <Star className="w-3.5 h-3.5 fill-amber-400" />
                <span>{activeProduct.rating.toFixed(1)}</span>
              </div>
            </div>
            <h3 className="text-lg font-bold mb-2">{activeProduct.name}</h3>
            <p className="text-xs text-zinc-400 mb-5">{activeProduct.description}</p>
            <div className="flex items-center justify-between">
              <div>
                <span className="text-2xl font-black text-[#FF2442]">${activeProduct.price.toFixed(2)}</span>
                {activeProduct.oldPrice > activeProduct.price && (
                  <span className="text-xs text-zinc-500 line-through ml-2">${activeProduct.oldPrice.toFixed(2)}</span>
                )}
              </div>
              <button
                onClick={() => {
                  handleAddToCart(activeProduct);
                  setActiveProduct(null);
                }}
                className="px-6 py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white text-xs font-semibold rounded-xl shadow"
              >
                {currentUser ? 'Add to Cart' : 'Sign In to Buy'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
