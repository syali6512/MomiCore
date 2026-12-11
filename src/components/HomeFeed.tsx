import React, { useState, useRef, useMemo } from 'react';
import { Note, Product, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { getStarterShowcaseNotes } from '../data/showcaseProfiles';
import { FEATURES } from '../config/features';
import { AdsterraNativeBanner } from './AdsterraNativeBanner';
import { CountdownBanner } from './CountdownBanner';
import { MomiWatermarkOverlay } from './WatermarkedMedia';
import { VerifiedBadge } from './VerifiedBadge';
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
  Trash2,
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
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState<string | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [locallyHiddenIds, setLocallyHiddenIds] = useState<string[]>(() =>
    supabaseService.getDeletedStarterNoteIds()
  );

  // Pull to refresh state
  const [isPulling, setIsPulling] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const startY = useRef(0);

  const starterShowcaseNotes = useMemo(
    () => getStarterShowcaseNotes().filter(n => !locallyHiddenIds.includes(n.id)),
    [locallyHiddenIds]
  );
  const rawNotes = notes && notes.length > 0 ? notes : starterShowcaseNotes;
  const activeNotes = rawNotes.filter(n => !locallyHiddenIds.includes(n.id));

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

  const filteredNotes = activeNotes.filter(n => {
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

  const handleDeleteNote = async (e: React.MouseEvent, noteId: string) => {
    e.stopPropagation();
    setDeletingNoteId(noteId);
    try {
      await supabaseService.deleteNote(noteId);
      setLocallyHiddenIds(prev => (prev.includes(noteId) ? prev : [...prev, noteId]));
      setConfirmDeleteNoteId(null);
      setCartNotice({ type: 'success', text: 'Post deleted.' });
      setTimeout(() => setCartNotice(null), 2500);
      await onRefresh();
    } catch (err: any) {
      setCartNotice({ type: 'error', text: err?.message || 'Failed to delete post.' });
      setTimeout(() => setCartNotice(null), 3500);
    } finally {
      setDeletingNoteId(null);
    }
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
      className="w-full max-w-7xl mx-auto px-3 sm:px-4 pb-24 pt-3 sm:pt-4 relative space-y-5 sm:space-y-6 overflow-x-clip"
    >
      {/* Pull-to-Refresh Indicator */}
      {(pullDistance > 0 || isRefreshing) && (
        <div
          style={{ height: `${isRefreshing ? 68 : Math.max(pullDistance, 24)}px` }}
          className="flex items-center justify-center overflow-hidden transition-all duration-300 momi-card rounded-2xl backdrop-blur-md"
        >
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin momi-gold" />
            <div className="flex flex-col text-left">
              <span className="text-xs font-semibold momi-text">
                {isRefreshing ? 'Synchronizing Ledger & Feed...' : pullDistance > 55 ? 'Release to Refresh' : 'Pull down to refresh'}
              </span>
              <span className="text-[10px] momi-muted font-mono-tabular">
                {isRefreshing ? 'Supabase live stream' : `${Math.round((pullDistance / 55) * 100)}%`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Top Editorial Feed Navigation & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b momi-border pb-3">
        <div className="flex items-center gap-6">
          {(['following', 'explore', 'nearby'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setSubTab(tab)}
              className={`min-h-[40px] text-xs sm:text-sm font-semibold tracking-wide capitalize transition-colors pb-1 border-b-2 whitespace-nowrap ${
                subTab === tab
                  ? 'momi-text border-[var(--momi-gold)]'
                  : 'momi-muted border-transparent hover:opacity-90'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative flex-1 sm:max-w-xs">
          <Search className="absolute left-3.5 top-3 w-4 h-4 momi-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder={FEATURES.MARKET_ENABLED ? 'Search atelier, notes & tags...' : 'Search notes & tags...'}
            className="w-full momi-input rounded-xl pl-10 pr-4 py-2.5 text-xs"
          />
        </div>
      </div>

      {/* Live Event Countdown Banner */}
      <CountdownBanner currentUser={currentUser} />

      {cartNotice && (
        <div
          className={`p-3.5 rounded-xl flex items-center gap-2 text-xs font-medium border ${
            cartNotice.type === 'error'
              ? 'bg-red-500/15 border-red-500/40 text-red-400'
              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
          }`}
        >
          {cartNotice.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{cartNotice.text}</span>
        </div>
      )}

      {/* Supabase Live Products Section */}
      {FEATURES.MARKET_ENABLED && (
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl momi-hero flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4 momi-gold" />
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold">Live Catalog</p>
              <h3 className="font-display text-base md:text-lg font-bold tracking-wide momi-text">
                MomiCore Featured Store
              </h3>
            </div>
          </div>

          {onNavigateMarket && (
            <button
              onClick={onNavigateMarket}
              className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold momi-gold hover:underline whitespace-nowrap"
            >
              <span>Enter Full Market</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {products.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {productCategories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[38px] px-4 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'momi-btn-primary'
                    : 'momi-btn-secondary'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}

        {productsLoading ? (
          <div className="momi-card rounded-2xl p-10 flex items-center justify-center gap-2.5 text-xs momi-muted">
            <Loader2 className="w-5 h-5 animate-spin momi-gold" />
            <span>Loading products from Supabase...</span>
          </div>
        ) : productsError ? (
          <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-6 text-center space-y-2 text-xs text-red-400">
            <AlertCircle className="w-6 h-6 mx-auto" />
            <p className="font-semibold">Could not load products from Supabase</p>
            <p className="opacity-80">{productsError}</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="momi-card rounded-2xl p-8 text-center text-xs momi-muted">
            {products.length === 0
              ? 'No products found in Supabase yet. Run supabase_schema.sql in your Supabase SQL Editor.'
              : 'No products matched your filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-5">
            {filteredProducts.map(product => (
              <div
                key={product.id}
                onClick={() => setActiveProduct(product)}
                className="momi-card rounded-2xl overflow-hidden cursor-pointer hover:border-[var(--momi-gold)] transition-all group flex flex-col min-w-0"
              >
                <div className="relative h-36 sm:h-44 md:h-52 bg-black overflow-hidden">
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                </div>

                <div className="p-2.5 sm:p-3.5 flex flex-col justify-between flex-1 min-w-0">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-[0.12em] sm:tracking-[0.16em] momi-muted font-semibold mb-1 truncate">
                      {product.category} · <span className="momi-gold">{product.rating.toFixed(1)} ★</span>
                    </p>
                    <h4 className="font-semibold text-xs md:text-sm line-clamp-2 mb-2.5 leading-snug momi-text">
                      {product.name}
                    </h4>
                  </div>

                  <div className="flex flex-wrap items-center justify-between pt-2 border-t momi-border mt-auto gap-1.5">
                    <div className="flex flex-wrap items-baseline gap-1 font-mono-tabular min-w-0">
                      <span className="text-xs sm:text-sm font-bold momi-gold">${product.price.toFixed(2)}</span>
                      {product.oldPrice > product.price && (
                        <span className="text-[10px] momi-muted line-through">${product.oldPrice.toFixed(2)}</span>
                      )}
                    </div>

                    <button
                      onClick={e => {
                        e.stopPropagation();
                        handleAddToCart(product);
                      }}
                      className="min-h-[32px] px-2.5 sm:px-3 py-1 momi-btn-primary text-[11px] font-semibold rounded-lg transition-all shrink-0 whitespace-nowrap"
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
      )}

      {subTab === 'nearby' && (
        <div className="p-3.5 momi-surface rounded-xl flex items-center gap-3 text-xs momi-text">
          <MapPin className="w-4 h-4 momi-gold shrink-0" />
          <span>Displaying curated notes synchronized from Supabase.</span>
        </div>
      )}

      {/* Community Notes Feed */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 momi-gold" />
            <h3 className="font-display text-base md:text-lg font-bold tracking-wide momi-text">
              Creator Dispatches
            </h3>
          </div>
          {currentUser && onOpenCreate && (
            <button
              onClick={onOpenCreate}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 momi-btn-secondary text-xs font-semibold rounded-xl whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 momi-gold" />
              <span>Compose Note</span>
            </button>
          )}
        </div>

        {!currentUser ? (
          <div className="momi-hero rounded-2xl p-8 md:p-10 text-center space-y-3.5">
            <Sparkles className="w-8 h-8 momi-gold mx-auto" />
            <h3 className="font-display text-lg font-bold tracking-wide momi-text">
              Sign In to MomiCore
            </h3>
            <p className="text-xs momi-muted max-w-md mx-auto leading-relaxed">
              {FEATURES.MARKET_ENABLED
                ? 'The storefront is open for browsing. Sign in to unlock private creator dispatches, your PKR wallet ledger, and video channels.'
                : 'Sign in to unlock creator dispatches, likes, comments, and video channels.'}
            </p>
            <button
              onClick={onRequireAuth}
              className="min-h-[44px] px-6 py-2.5 momi-btn-primary text-xs font-semibold tracking-wide rounded-xl"
            >
              Sign In / Create Account
            </button>
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="momi-card rounded-2xl p-8 text-center space-y-3">
            <Sparkles className="w-8 h-8 momi-gold mx-auto" />
            <h3 className="font-display text-base font-bold momi-text">No Dispatches Yet</h3>
            <p className="text-xs momi-muted max-w-md mx-auto">
              {searchQuery
                ? 'No notes matched your search query.'
                : 'Publish your first studio note to see it live across your Supabase feed.'}
            </p>
            {!searchQuery && onOpenCreate && (
              <button
                onClick={onOpenCreate}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 momi-btn-primary text-xs font-semibold rounded-xl"
              >
                <Plus className="w-4 h-4" />
                Create First Note
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 md:gap-5">
            {filteredNotes.map((note, index) => {
              const isTall = index % 3 === 0;
              const isVideo = Boolean(note.videoUrl);
              const canDelete = Boolean(
                currentUser &&
                  (currentUser.isAdmin ||
                    currentUser.id === note.userId ||
                    note.id.startsWith('local_') ||
                    note.id.startsWith('starter_'))
              );
              const isConfirmingDelete = confirmDeleteNoteId === note.id;
              const isDeleting = deletingNoteId === note.id;

              return (
                <div
                  key={note.id}
                  onClick={() => onSelectNote(note)}
                  className="momi-card rounded-2xl overflow-hidden cursor-pointer hover:border-[var(--momi-gold)] transition-all group flex flex-col"
                >
                  <div className={`relative w-full ${isTall ? 'h-64 md:h-80' : 'h-48 md:h-60'} bg-black overflow-hidden`}>
                    {canDelete && (
                      <div
                        onClick={e => e.stopPropagation()}
                        className="absolute top-2.5 right-2.5 z-30 flex items-center gap-1"
                      >
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1 bg-black/85 backdrop-blur-md p-1 rounded-xl border border-red-500/40">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={e => handleDeleteNote(e, note.id)}
                              className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white text-[10px] font-bold rounded-lg flex items-center gap-1 disabled:opacity-50"
                            >
                              {isDeleting && <Loader2 className="w-3 h-3 animate-spin" />}
                              <span>Delete</span>
                            </button>
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                setConfirmDeleteNoteId(null);
                              }}
                              className="px-2 py-1 momi-btn-secondary text-[10px] font-semibold rounded-lg"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            title="Delete Post"
                            onClick={e => {
                              e.stopPropagation();
                              setConfirmDeleteNoteId(note.id);
                            }}
                            className="w-8 h-8 rounded-xl bg-black/65 hover:bg-red-600/90 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors shadow-md"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {isVideo && playingVideoId === note.id ? (
                      <>
                        <video
                          src={note.videoUrl}
                          autoPlay
                          controls
                          className="w-full h-full object-cover"
                          onEnded={() => setPlayingVideoId(null)}
                        />
                        <MomiWatermarkOverlay variant="video" />
                      </>
                    ) : (
                      <>
                        <img
                          src={note.images?.[0] || '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg'}
                          alt={note.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                          referrerPolicy="no-referrer"
                        />
                        <MomiWatermarkOverlay variant="compact" />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                        {isVideo && (
                          <div className="absolute inset-0 z-20 flex items-center justify-center">
                            <button
                              onClick={e => {
                                e.stopPropagation();
                                setPlayingVideoId(note.id);
                              }}
                              className="w-12 h-12 rounded-full momi-btn-primary flex items-center justify-center shadow-xl hover:scale-110 transition-transform"
                            >
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="p-3.5 flex flex-col justify-between flex-1">
                    <h4 className="font-semibold text-xs md:text-sm line-clamp-2 mb-2.5 leading-snug momi-text">
                      {note.title}
                    </h4>

                    <div className="flex items-center justify-between pt-2.5 border-t momi-border mt-auto">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <img src={note.author.avatar} alt={note.author.name} className="w-5 h-5 rounded-full object-cover shrink-0" />
                        <span className="text-[11px] momi-muted truncate">{note.author.name}</span>
                        {note.author.isVerified && <VerifiedBadge isVerified mode="icon" />}
                      </div>

                      <button
                        onClick={e => handleLikeClick(e, note.id)}
                        className="flex items-center gap-1 text-xs momi-muted hover:momi-accent transition-colors shrink-0"
                      >
                        <Heart className={`w-4 h-4 ${note.isLiked ? 'fill-[#e11d48] text-[#e11d48]' : ''}`} />
                        <span className="font-mono-tabular font-medium">{note.likes}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <AdsterraNativeBanner />

      {/* Product Detail Modal */}
      {FEATURES.MARKET_ENABLED && activeProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4">
          <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto momi-modal rounded-2xl p-5 sm:p-6">
            <button
              onClick={() => setActiveProduct(null)}
              aria-label="Close product modal"
              className="absolute top-4 right-4 w-9 h-9 rounded-xl momi-btn-secondary flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
            <img
              src={activeProduct.imageUrl}
              alt={activeProduct.name}
              className="w-full h-60 object-cover rounded-xl mb-4"
              referrerPolicy="no-referrer"
            />
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] uppercase tracking-[0.18em] momi-gold font-semibold">
                {activeProduct.category}
              </span>
              <div className="flex items-center gap-1 momi-gold text-xs font-semibold font-mono-tabular">
                <Star className="w-3.5 h-3.5 fill-current" />
                <span>{activeProduct.rating.toFixed(1)}</span>
              </div>
            </div>
            <h3 className="font-display text-lg font-bold mb-2 momi-text">{activeProduct.name}</h3>
            <p className="text-xs momi-muted mb-5 leading-relaxed">{activeProduct.description}</p>
            <div className="flex items-center justify-between pt-3 border-t momi-border">
              <div className="font-mono-tabular">
                <span className="text-xl font-bold momi-gold">${activeProduct.price.toFixed(2)}</span>
                {activeProduct.oldPrice > activeProduct.price && (
                  <span className="text-xs momi-muted line-through ml-2">${activeProduct.oldPrice.toFixed(2)}</span>
                )}
              </div>
              <button
                onClick={() => {
                  handleAddToCart(activeProduct);
                  setActiveProduct(null);
                }}
                className="min-h-[44px] px-6 py-2.5 momi-btn-primary text-xs font-semibold rounded-xl"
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
