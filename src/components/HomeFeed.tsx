import React, { useState, useRef, useMemo } from 'react';
import { Note, Product, User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { getStarterShowcaseNotes } from '../data/showcaseProfiles';
import { FEATURES } from '../config/features';
import { AdsterraNativeBanner } from './AdsterraNativeBanner';
import { CountdownBanner } from './CountdownBanner';
import { LiveVisitorsWidget } from './LiveVisitorsWidget';
import { MomiWatermarkOverlay } from './WatermarkedMedia';
import { VerifiedBadge } from './VerifiedBadge';
import {
  Heart,
  Play,
  Loader2,
  Sparkles,
  Plus,
  Star,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  X,
  Trash2,
  Tv,
  Music2,
} from 'lucide-react';

interface HomeFeedProps {
  notes: Note[];
  products: Product[];
  productsLoading: boolean;
  productsError: string | null;
  externalSearchQuery?: string;
  onSelectNote: (note: Note) => void;
  currentUser: User | null;
  onRefresh: () => Promise<void> | void;
  onRequireAuth?: () => void;
  onOpenCreate?: () => void;
  onOpenVideos?: () => void;
  onOpenLibrary?: () => void;
  onNavigateMarket?: () => void;
}

export const HomeFeed: React.FC<HomeFeedProps> = ({
  notes,
  products,
  productsLoading,
  productsError,
  externalSearchQuery = '',
  onSelectNote,
  currentUser,
  onRefresh,
  onRequireAuth,
  onOpenCreate,
  onOpenVideos,
  onOpenLibrary,
  onNavigateMarket,
}) => {
  const [subTab, setSubTab] = useState<'all' | 'explore' | 'following' | 'videos'>('all');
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

  const searchQuery = externalSearchQuery.trim().toLowerCase();

  const starterShowcaseNotes = useMemo(
    () => getStarterShowcaseNotes().filter(n => !locallyHiddenIds.includes(n.id)),
    [locallyHiddenIds]
  );
  const rawNotes = notes && notes.length > 0 ? notes : starterShowcaseNotes;
  const activeNotes = rawNotes.filter(n => !locallyHiddenIds.includes(n.id));

  const productCategories = ['All', ...Array.from(new Set(products.map(p => p.category)))];

  const filteredProducts = products.filter(p => {
    const matchCategory = selectedCategory === 'All' || p.category === selectedCategory;
    if (!searchQuery) return matchCategory;
    return (
      matchCategory &&
      (p.name.toLowerCase().includes(searchQuery) ||
        p.category.toLowerCase().includes(searchQuery) ||
        p.description.toLowerCase().includes(searchQuery))
    );
  });

  const filteredNotes = activeNotes.filter(n => {
    if (subTab === 'following' && !n.isLiked && !n.isSaved && n.userId !== currentUser?.id) {
      return false;
    }
    if (subTab === 'videos' && !n.videoUrl) {
      return false;
    }
    if (searchQuery) {
      return (
        n.title.toLowerCase().includes(searchQuery) ||
        n.content.toLowerCase().includes(searchQuery) ||
        n.author.name.toLowerCase().includes(searchQuery) ||
        n.tags.some(t => t.toLowerCase().includes(searchQuery))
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
      setPullDistance(Math.min(distance * 0.5, 96));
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
      className="w-full max-w-7xl mx-auto px-3 sm:px-5 pb-24 pt-2.5 sm:pt-4 relative space-y-4 overflow-x-clip"
    >
      {/* Pull-to-Refresh */}
      {(pullDistance > 0 || isRefreshing) && (
        <div
          style={{ height: `${isRefreshing ? 52 : Math.max(pullDistance, 24)}px` }}
          className="flex items-center justify-center overflow-hidden transition-all duration-300"
        >
          <div className="flex items-center gap-2 text-xs momi-muted">
            <Loader2 className="w-4 h-4 animate-spin momi-gold" />
            <span>{isRefreshing ? 'Refreshing feed...' : 'Release to refresh'}</span>
          </div>
        </div>
      )}

      {/* Clean Single-Row Horizontal Filter Rail */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 flex-1">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'explore', label: 'Explore' },
              { id: 'following', label: 'Following' },
              { id: 'videos', label: 'Video Posts' },
            ] as const
          ).map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                subTab === tab.id ? 'momi-btn-primary' : 'momi-btn-secondary'
              }`}
            >
              {tab.label}
            </button>
          ))}

          {onOpenVideos && (
            <button
              type="button"
              onClick={onOpenVideos}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 momi-btn-secondary flex items-center gap-1.5"
            >
              <Tv className="w-3.5 h-3.5 momi-gold" />
              <span>Channels</span>
            </button>
          )}

          {onOpenLibrary && (
            <button
              type="button"
              onClick={onOpenLibrary}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 momi-btn-secondary flex items-center gap-1.5"
            >
              <Music2 className="w-3.5 h-3.5 momi-gold" />
              <span>Creator Kit</span>
            </button>
          )}
        </div>

        {currentUser && onOpenCreate && (
          <button
            type="button"
            onClick={onOpenCreate}
            className="hidden sm:inline-flex min-h-[36px] items-center gap-1.5 px-3.5 py-1.5 momi-btn-primary text-xs font-semibold rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create</span>
          </button>
        )}
      </div>

      {/* Compact Live Event Countdown & Real-Time Daily Visitors Strips */}
      <CountdownBanner currentUser={currentUser} />
      <LiveVisitorsWidget variant="strip" />

      {cartNotice && (
        <div
          className={`p-3 rounded-xl flex items-center gap-2 text-xs font-medium border ${
            cartNotice.type === 'error'
              ? 'bg-red-500/15 border-red-500/40 text-red-400'
              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
          }`}
        >
          {cartNotice.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{cartNotice.text}</span>
        </div>
      )}

      {/* Clean Feed Section */}
      {!currentUser ? (
        <div className="momi-hero rounded-2xl p-7 sm:p-10 text-center space-y-3">
          <Sparkles className="w-7 h-7 momi-gold mx-auto" />
          <h2 className="font-display text-lg font-bold momi-text">Sign In to MomiCore</h2>
          <p className="text-xs momi-muted max-w-md mx-auto leading-relaxed">
            Browse creator dispatches, channels, and the free green-screen &amp; audio kit.
          </p>
          <button
            onClick={onRequireAuth}
            className="min-h-[42px] px-6 py-2.5 momi-btn-primary text-xs font-semibold rounded-xl"
          >
            Sign In / Create Account
          </button>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="momi-card rounded-2xl p-8 text-center space-y-3">
          <Sparkles className="w-7 h-7 momi-gold mx-auto opacity-80" />
          <h3 className="font-display text-base font-bold momi-text">No Dispatches Found</h3>
          <p className="text-xs momi-muted max-w-md mx-auto">
            {searchQuery
              ? `No posts matched "${externalSearchQuery}".`
              : 'Publish a note or video dispatch to see it appear here.'}
          </p>
          {!searchQuery && onOpenCreate && (
            <button
              onClick={onOpenCreate}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-5 py-2 momi-btn-primary text-xs font-semibold rounded-xl"
            >
              <Plus className="w-4 h-4" />
              <span>Create Post</span>
            </button>
          )}
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredNotes.map(note => {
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
              <article
                key={note.id}
                onClick={() => onSelectNote(note)}
                className="cursor-pointer group flex flex-col space-y-2.5"
              >
                {/* Clean 16:9 Media Frame */}
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border momi-border">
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
                            className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold rounded-lg flex items-center gap-1 disabled:opacity-50"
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
                            className="px-2.5 py-1 momi-btn-secondary text-[11px] font-semibold rounded-lg"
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
                          className="w-8 h-8 rounded-xl bg-black/65 hover:bg-red-600/90 backdrop-blur-md text-white flex items-center justify-center transition-colors opacity-85 sm:opacity-0 sm:group-hover:opacity-100"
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
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                        referrerPolicy="no-referrer"
                      />
                      <MomiWatermarkOverlay variant="compact" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
                      {isVideo && (
                        <>
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setPlayingVideoId(note.id);
                            }}
                            aria-label={`Play ${note.title}`}
                            className="absolute inset-0 z-20 flex items-center justify-center"
                          >
                            <span className="w-12 h-12 rounded-full bg-black/70 backdrop-blur-md border border-white/25 flex items-center justify-center group-hover:scale-110 transition-transform">
                              <Play className="w-5 h-5 fill-white text-white ml-0.5" />
                            </span>
                          </button>
                          <span className="absolute bottom-2 right-2 z-20 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-semibold text-white">
                            Video
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>

                {/* Clean YouTube-Style Metadata Row Below Thumbnail */}
                <div className="flex items-start gap-3 px-0.5">
                  <img
                    src={note.author.avatar}
                    alt={note.author.name}
                    className="w-9 h-9 rounded-full object-cover shrink-0 bg-black border momi-border mt-0.5"
                    referrerPolicy="no-referrer"
                  />

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <h3 className="font-semibold text-sm momi-text line-clamp-2 leading-snug">
                      {note.title}
                    </h3>
                    <p className="text-xs momi-muted flex items-center gap-1 truncate">
                      <span className="truncate">{note.author.name}</span>
                      {note.author.isVerified && <VerifiedBadge isVerified mode="icon" />}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular shrink-0">{note.likes} likes</span>
                      {note.tags[0] && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{note.tags[0]}</span>
                        </>
                      )}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={e => handleLikeClick(e, note.id)}
                    aria-label="Like post"
                    className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-white/5 flex items-center justify-center shrink-0 momi-muted transition-colors"
                  >
                    <Heart className={`w-4 h-4 ${note.isLiked ? 'fill-[#e11d48] text-[#e11d48]' : ''}`} />
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Horizontal Featured Store Shelf (if Market Enabled) */}
      {FEATURES.MARKET_ENABLED && (
        <section className="space-y-3 pt-2 border-t momi-border">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-sm sm:text-base font-bold momi-text">
              Featured Store
            </h3>
            {onNavigateMarket && (
              <button
                onClick={onNavigateMarket}
                className="min-h-[34px] inline-flex items-center gap-1 text-xs font-semibold momi-gold hover:underline whitespace-nowrap"
              >
                <span>View all</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {products.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {productCategories.map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                    selectedCategory === cat ? 'momi-btn-primary' : 'momi-btn-secondary'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {productsLoading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs momi-muted">
              <Loader2 className="w-4 h-4 animate-spin momi-gold" />
              <span>Loading store...</span>
            </div>
          ) : productsError ? (
            <p className="text-xs text-red-400">{productsError}</p>
          ) : (
            <div className="flex items-stretch gap-3 overflow-x-auto pb-2">
              {filteredProducts.map(product => (
                <div
                  key={product.id}
                  onClick={() => setActiveProduct(product)}
                  className="w-48 shrink-0 momi-card rounded-2xl overflow-hidden cursor-pointer hover:border-[var(--momi-gold)] transition-all flex flex-col"
                >
                  <div className="h-28 bg-black overflow-hidden">
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <div className="p-3 flex flex-col justify-between flex-1 space-y-2">
                    <h4 className="font-semibold text-xs line-clamp-2 momi-text leading-snug">
                      {product.name}
                    </h4>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold momi-gold font-mono-tabular">
                        ${product.price.toFixed(2)}
                      </span>
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          handleAddToCart(product);
                        }}
                        className="px-2.5 py-1 momi-btn-primary text-[11px] font-semibold rounded-lg"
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
              <span className="text-[11px] momi-gold font-semibold">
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
