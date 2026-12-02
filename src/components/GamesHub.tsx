import React, { useState, useEffect } from 'react';
import { User, GameScore } from '../types';
import { supabaseService } from '../services/supabaseService';
import { monetagConfig } from '../lib/monetag';
import { LudoMatchComponent } from './LudoMatchComponent';
import { Trophy, Gamepad2, Coins, Play, Dices, Brain, Zap, HelpCircle, ExternalLink, Sparkles } from 'lucide-react';

interface GamesHubProps {
  currentUser: User | null;
  onUpdateUser: (user: User) => void;
  onRequireAuth?: () => void;
}

export const GamesHub: React.FC<GamesHubProps> = ({ currentUser, onUpdateUser, onRequireAuth }) => {
  const [activeGame, setActiveGame] = useState<'hub' | 'memory' | 'speed' | 'quiz' | 'ludo'>('hub');
  const [leaderboard, setLeaderboard] = useState<GameScore[]>([]);

  // Memory Game State
  const [memoryCards, setMemoryCards] = useState<Array<{ id: number; symbol: string; flipped: boolean; matched: boolean }>>([]);
  const [firstSelection, setFirstSelection] = useState<number | null>(null);
  const [isCheckingMatch, setIsCheckingMatch] = useState(false);
  const [memoryMoves, setMemoryMoves] = useState(0);
  const [memoryWon, setMemoryWon] = useState(false);

  // Speed Tap State
  const [tapScore, setTapScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(10);
  const [tapActive, setTapActive] = useState(false);

  // Quiz State
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  const loadLeaderboard = async () => {
    if (!currentUser) {
      setLeaderboard([]);
      return;
    }
    const scores = await supabaseService.getLeaderboard();
    setLeaderboard(scores);
  };

  useEffect(() => {
    loadLeaderboard();
  }, [activeGame, currentUser?.id]);

  // Speed Tap Timer
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (tapActive && timeLeft > 0) {
      timer = setInterval(() => setTimeLeft(t => t - 1), 1000);
    } else if (timeLeft === 0 && tapActive) {
      setTapActive(false);
      const coinsEarned = tapScore * 2;
      if (currentUser && coinsEarned > 0) {
        supabaseService
          .saveGameReward('speed', tapScore, coinsEarned, `Speed Reflex Tap Reward (Score: ${tapScore})`)
          .then(newCoins => {
            onUpdateUser({ ...currentUser, coins: newCoins });
            loadLeaderboard();
          })
          .catch(console.error);
      }
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [tapActive, timeLeft]);

  useEffect(() => {
    if (activeGame === 'ludo' && !currentUser) {
      setActiveGame('hub');
      onRequireAuth?.();
    }
  }, [activeGame, currentUser, onRequireAuth]);

  const requireLogin = () => {
    if (!currentUser) {
      onRequireAuth?.();
      return true;
    }
    return false;
  };

  if (activeGame === 'ludo' && currentUser) {
    return (
      <LudoMatchComponent
        currentUser={currentUser}
        onUpdateUser={onUpdateUser}
        onBack={() => setActiveGame('hub')}
      />
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 pb-24 pt-4 space-y-6 overflow-x-clip">
      {/* Formal Arena Header */}
      <div className="momi-hero rounded-2xl p-4 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold flex items-center gap-2 mb-1.5">
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span>MoMi Royal Arena · PKR Rewards</span>
          </p>
          <h2 className="font-display text-xl md:text-2xl font-bold tracking-wide momi-text mb-1">
            Competitive Arena &amp; Skill Challenges
          </h2>
          <p className="text-xs momi-muted">
            Enter free or 20 Rs Ludo Star tournaments, compete cleanly, and win instant Pakistani Rupee wallet credits.
          </p>
        </div>

        <div className="momi-surface-elevated rounded-xl px-4 py-3 flex items-center gap-3 shrink-0">
          <Coins className="w-5 h-5 momi-gold" />
          <div>
            <p className="text-[10px] momi-muted uppercase tracking-[0.15em] font-medium">Wallet Treasury</p>
            <p className="text-sm font-bold momi-gold font-mono-tabular">
              Rs. {((currentUser?.coins ?? 0) * 10).toLocaleString()} PKR
            </p>
          </div>
        </div>
      </div>

      {activeGame === 'hub' && (
        <div className="space-y-8">
          {/* Game Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Ludo Star Featured */}
            <div
              onClick={() => {
                if (!requireLogin()) setActiveGame('ludo');
              }}
              className="momi-hero rounded-2xl p-6 flex flex-col justify-between hover:border-[var(--momi-gold)] transition-all group cursor-pointer"
            >
              <div>
                <div className="w-11 h-11 rounded-xl momi-surface-elevated flex items-center justify-center mb-4">
                  <Dices className="w-5 h-5 momi-gold" />
                </div>
                <p className="text-[10px] uppercase tracking-[0.2em] momi-gold font-semibold mb-1">Featured Match</p>
                <h3 className="font-display text-lg font-bold mb-1.5 momi-text">Ludo Star Online</h3>
                <p className="text-xs momi-muted mb-6 leading-relaxed">
                  Compete in Free &amp; 20 Rs Paid Rooms. Highest earner wins the PKR prize pool.
                </p>
              </div>
              <button className="w-full min-h-[44px] py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2">
                <Dices className="w-4 h-4" />
                Play Ludo Star
              </button>
            </div>

            <div className="momi-card rounded-2xl p-6 flex flex-col justify-between hover:border-[var(--momi-gold)] transition-all">
              <div>
                <div className="w-11 h-11 rounded-xl momi-surface-elevated flex items-center justify-center mb-4">
                  <Brain className="w-5 h-5 momi-gold" />
                </div>
                <p className="text-[10px] uppercase tracking-[0.2em] momi-muted font-semibold mb-1">Pattern Recall</p>
                <h3 className="font-display text-lg font-bold mb-1.5 momi-text">Memory Match</h3>
                <p className="text-xs momi-muted mb-6 leading-relaxed">
                  Pair royal emblems in sequence to earn Rs. 1,500 PKR credits.
                </p>
              </div>
              <button
                onClick={() => {
                  if (requireLogin()) return;
                  const symbols = ['⚜️', '👑', '💎', '✦'];
                  const deck = [...symbols, ...symbols]
                    .sort(() => Math.random() - 0.5)
                    .map((symbol, idx) => ({ id: idx, symbol, flipped: false, matched: false }));
                  setMemoryCards(deck);
                  setFirstSelection(null);
                  setIsCheckingMatch(false);
                  setMemoryMoves(0);
                  setMemoryWon(false);
                  setActiveGame('memory');
                }}
                className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold text-xs rounded-xl transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                Play Memory Match
              </button>
            </div>

            <div className="momi-card rounded-2xl p-6 flex flex-col justify-between hover:border-[var(--momi-gold)] transition-all">
              <div>
                <div className="w-11 h-11 rounded-xl momi-surface-elevated flex items-center justify-center mb-4">
                  <Zap className="w-5 h-5 momi-gold" />
                </div>
                <p className="text-[10px] uppercase tracking-[0.2em] momi-muted font-semibold mb-1">10-Second Trial</p>
                <h3 className="font-display text-lg font-bold mb-1.5 momi-text">Speed Reflex</h3>
                <p className="text-xs momi-muted mb-6 leading-relaxed">
                  Rapid-tap precision challenge with instant PKR payout per point.
                </p>
              </div>
              <button
                onClick={() => {
                  if (requireLogin()) return;
                  setTapScore(0);
                  setTimeLeft(10);
                  setTapActive(true);
                  setActiveGame('speed');
                }}
                className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold text-xs rounded-xl transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                Play Speed Reflex
              </button>
            </div>

            <div className="momi-card rounded-2xl p-6 flex flex-col justify-between hover:border-[var(--momi-gold)] transition-all">
              <div>
                <div className="w-11 h-11 rounded-xl momi-surface-elevated flex items-center justify-center mb-4">
                  <HelpCircle className="w-5 h-5 momi-gold" />
                </div>
                <p className="text-[10px] uppercase tracking-[0.2em] momi-muted font-semibold mb-1">Knowledge Trial</p>
                <h3 className="font-display text-lg font-bold mb-1.5 momi-text">MoMi Trivia</h3>
                <p className="text-xs momi-muted mb-6 leading-relaxed">
                  Answer studio questions accurately to earn instant wallet credits.
                </p>
              </div>
              <button
                onClick={() => {
                  if (requireLogin()) return;
                  setQuizIndex(0);
                  setQuizFinished(false);
                  setActiveGame('quiz');
                }}
                className="w-full min-h-[44px] py-3 momi-btn-primary font-semibold text-xs rounded-xl transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                Play Trivia
              </button>
            </div>
          </div>

          {monetagConfig.directLinkUrl && (
            <div className="momi-hero rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.2em] momi-gold font-semibold flex items-center gap-1.5 mb-1">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Sponsored Partner Showcase</span>
                </p>
                <h3 className="font-display text-base font-bold momi-text">Explore Featured Partner Offers</h3>
                <p className="text-xs momi-muted mt-0.5">
                  Powered by Monetag direct sponsorship to support free MoMi tournaments.
                </p>
              </div>
              <a
                href={monetagConfig.directLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-5 py-2.5 momi-btn-primary text-xs font-semibold rounded-xl flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <span>Open Offer</span>
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          )}

          {/* Score History / Leaderboard */}
          <div className="momi-card rounded-2xl p-6">
            <div className="flex items-center gap-2.5 mb-4">
              <Trophy className="w-5 h-5 momi-gold" />
              <h3 className="font-display font-bold text-base tracking-wide momi-text">Recent Arena Rewards</h3>
            </div>

            {leaderboard.length === 0 ? (
              <p className="text-xs momi-muted text-center py-6">
                {currentUser ? 'No game rewards recorded yet. Enter a match to earn PKR credits.' : 'Sign in to track your arena rewards.'}
              </p>
            ) : (
              <div className="space-y-3">
                {leaderboard.map((item, idx) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 p-3 sm:p-3.5 momi-surface-elevated rounded-xl min-w-0">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold font-mono-tabular shrink-0 ${
                          idx === 0
                            ? 'bg-amber-400 text-zinc-950'
                            : idx === 1
                            ? 'bg-zinc-300 text-zinc-950'
                            : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'momi-surface momi-muted'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <img src={item.avatar} alt={item.username} className="w-9 h-9 rounded-full object-cover shrink-0" />
                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold text-xs momi-text truncate">{item.username}</h4>
                        <p className="text-[10px] momi-muted uppercase tracking-wider truncate">Arena: {item.gameName}</p>
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <p className="text-xs font-bold momi-gold">+Rs. {(item.coinsEarned * 10).toLocaleString()} PKR</p>
                      <p className="text-[10px] momi-muted">Score: {item.score}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Memory Match Game View */}
      {activeGame === 'memory' && currentUser && (
        <div className="max-w-md mx-auto momi-card rounded-2xl p-6 text-center">
          <h3 className="font-display text-xl font-bold mb-2 momi-text">Memory Match Challenge</h3>
          <p className="text-xs momi-muted mb-6 font-mono-tabular">
            Moves: {memoryMoves} {memoryWon && '· Victory: +Rs. 1,500 PKR'}
          </p>

          <div className="grid grid-cols-4 gap-3 mb-6">
            {memoryCards.map(c => (
              <button
                key={c.id}
                onClick={() => {
                  const clicked = memoryCards.find(card => card.id === c.id);
                  if (!clicked || clicked.flipped || clicked.matched || memoryWon || isCheckingMatch) return;

                  const newCards = memoryCards.map(card => (card.id === c.id ? { ...card, flipped: true } : card));
                  setMemoryCards(newCards);

                  if (firstSelection === null) {
                    setFirstSelection(c.id);
                  } else {
                    setMemoryMoves(m => m + 1);
                    const firstCard = newCards.find(card => card.id === firstSelection);
                    const secondCard = newCards.find(card => card.id === c.id);

                    if (firstCard && secondCard && firstCard.symbol === secondCard.symbol) {
                      const matchedCards = newCards.map(card =>
                        card.symbol === firstCard.symbol ? { ...card, matched: true } : card
                      );
                      setMemoryCards(matchedCards);
                      setFirstSelection(null);
                      if (matchedCards.every(card => card.matched)) {
                        setMemoryWon(true);
                        supabaseService
                          .saveGameReward('memory', 100, 150, 'Memory Match Victory Reward (Score: 100)')
                          .then(newCoins => onUpdateUser({ ...currentUser, coins: newCoins }))
                          .catch(console.error);
                      }
                    } else {
                      const prevFirst = firstSelection;
                      setIsCheckingMatch(true);
                      setTimeout(() => {
                        setMemoryCards(prev =>
                          prev.map(card => (card.id === c.id || card.id === prevFirst ? { ...card, flipped: false } : card))
                        );
                        setFirstSelection(null);
                        setIsCheckingMatch(false);
                      }, 700);
                    }
                  }
                }}
                className={`aspect-square rounded-xl text-2xl flex items-center justify-center border transition-all ${
                  c.flipped || c.matched
                    ? 'momi-hero border-[var(--momi-gold)]'
                    : 'momi-surface-elevated hover:border-[var(--momi-gold)]'
                }`}
              >
                {c.flipped || c.matched ? c.symbol : '?'}
              </button>
            ))}
          </div>

          <button onClick={() => setActiveGame('hub')} className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl">
            Return to Arena
          </button>
        </div>
      )}

      {/* Speed Tap Game View */}
      {activeGame === 'speed' && (
        <div className="max-w-md mx-auto momi-card rounded-2xl p-6 text-center space-y-6">
          <h3 className="font-display text-xl font-bold momi-text">Speed Reflex Trial</h3>
          <div className="flex justify-center gap-6 text-sm font-bold font-mono-tabular">
            <span className="momi-gold">Time: {timeLeft}s</span>
            <span className="text-emerald-400">Score: {tapScore}</span>
          </div>

          <button
            disabled={!tapActive || timeLeft === 0}
            onClick={() => setTapScore(s => s + 1)}
            className="w-36 h-36 rounded-full momi-btn-primary font-display font-bold text-xl shadow-2xl active:scale-95 transition-transform disabled:opacity-50 mx-auto flex items-center justify-center"
          >
            {tapActive ? 'TAP' : 'DONE'}
          </button>

          <button onClick={() => setActiveGame('hub')} className="w-full min-h-[44px] py-3 momi-btn-secondary text-xs font-semibold rounded-xl">
            Return to Arena
          </button>
        </div>
      )}

      {/* Quiz Game View */}
      {activeGame === 'quiz' && currentUser && (
        <div className="max-w-md mx-auto momi-card rounded-2xl p-6">
          <h3 className="font-display text-xl font-bold mb-2 text-center momi-text">MoMi Studio Trivia</h3>

          {!quizFinished ? (
            <div>
              <p className="text-xs momi-muted mb-4 text-center font-mono-tabular">Question {quizIndex + 1} of 1</p>
              <p className="text-sm font-semibold mb-6 text-center momi-text">
                What currency is used in MoMi Ludo Star rooms?
              </p>

              <div className="space-y-3 mb-6">
                {['USD ($)', 'PKR (Pakistani Rupees)', 'EUR (€)'].map((opt, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      if (idx === 1) {
                        supabaseService
                          .saveGameReward('quiz', 300, 100, 'MoMi Trivia Quiz Victory Reward (Score: 300)')
                          .then(newCoins => onUpdateUser({ ...currentUser, coins: newCoins }))
                          .catch(console.error);
                      }
                      setQuizFinished(true);
                    }}
                    className="w-full min-h-[44px] py-3 momi-surface-elevated hover:border-[var(--momi-gold)] rounded-xl text-xs font-medium transition-all text-left px-4 momi-text"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center py-6">
              <p className="font-display text-xl font-bold momi-gold mb-2">Trivia Complete</p>
              <p className="text-xs momi-muted mb-6">Wallet rewarded with PKR credits in Supabase.</p>
              <button onClick={() => setActiveGame('hub')} className="w-full min-h-[44px] py-3 momi-btn-primary text-xs font-semibold rounded-xl">
                Return to Arena
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
