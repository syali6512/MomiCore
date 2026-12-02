import React, { useState, useEffect } from 'react';
import { User, GameScore } from '../types';
import { supabaseService } from '../services/supabaseService';
import { LudoMatchComponent } from './LudoMatchComponent';
import { Trophy, Gamepad2, Coins, Play, Dices } from 'lucide-react';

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
    <div className="w-full max-w-7xl mx-auto px-4 pb-24 pt-2 text-white">
      {/* Header */}
      <div className="bg-gradient-to-r from-zinc-900 via-zinc-950 to-black border border-zinc-800 rounded-3xl p-6 mb-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-500/20 text-amber-400 text-xs font-semibold rounded-full mb-2">
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>MoMi Game Hub & PKR Rewards</span>
          </div>
          <h2 className="text-2xl font-black tracking-tight mb-1">Play Online Games & Win PKR Credits</h2>
          <p className="text-xs text-zinc-400">
            Play Ludo Star online with free & paid rooms, win matches, and earn wallet credits in Pakistani Rupees (PKR).
          </p>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl px-4 py-3 flex items-center gap-3">
          <Coins className="w-6 h-6 text-amber-400" />
          <div>
            <p className="text-[10px] text-zinc-400 uppercase font-medium">Wallet Balance (PKR)</p>
            <p className="text-sm font-bold text-amber-400">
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
              className="bg-gradient-to-br from-amber-950/60 via-zinc-900 to-zinc-950 border border-amber-500/50 rounded-3xl p-6 flex flex-col justify-between hover:border-amber-400 transition-all group cursor-pointer shadow-xl"
            >
              <div>
                <span className="text-3xl mb-3 block">🎲</span>
                <span className="text-[10px] font-bold px-2.5 py-0.5 bg-amber-500/20 text-amber-400 rounded-full">REAL LUDO STAR</span>
                <h3 className="text-lg font-bold mt-2 mb-1">Ludo Star Online</h3>
                <p className="text-xs text-zinc-400 mb-6">Play online with Free & 20 Rs Paid Rooms, roll dice, and win PKR cash rewards!</p>
              </div>
              <button className="w-full py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-emerald-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/30 transition-all flex items-center justify-center gap-2">
                <Dices className="w-4 h-4" />
                Play Ludo Star
              </button>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 flex flex-col justify-between hover:border-[#FF2442] transition-all group">
              <div>
                <span className="text-3xl mb-3 block">🧠</span>
                <h3 className="text-lg font-bold mb-1">Memory Match</h3>
                <p className="text-xs text-zinc-400 mb-6">Match aesthetic symbols and win Rs. 1,500 PKR credits.</p>
              </div>
              <button
                onClick={() => {
                  if (requireLogin()) return;
                  const symbols = ['🖤', '⚡', '🔥', '✨'];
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
                className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold text-xs rounded-xl shadow-lg shadow-[#FF2442]/30 transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                Play Memory Match
              </button>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 flex flex-col justify-between hover:border-[#FF2442] transition-all group">
              <div>
                <span className="text-3xl mb-3 block">⚡</span>
                <h3 className="text-lg font-bold mb-1">Speed Tap</h3>
                <p className="text-xs text-zinc-400 mb-6">Tap fast in 10s to win instant PKR cash rewards.</p>
              </div>
              <button
                onClick={() => {
                  if (requireLogin()) return;
                  setTapScore(0);
                  setTimeLeft(10);
                  setTapActive(true);
                  setActiveGame('speed');
                }}
                className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold text-xs rounded-xl shadow-lg shadow-[#FF2442]/30 transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                Play Speed Tap
              </button>
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 flex flex-col justify-between hover:border-[#FF2442] transition-all group">
              <div>
                <span className="text-3xl mb-3 block">❓</span>
                <h3 className="text-lg font-bold mb-1">MoMi Trivia Quiz</h3>
                <p className="text-xs text-zinc-400 mb-6">Test your app knowledge and win wallet credits.</p>
              </div>
              <button
                onClick={() => {
                  if (requireLogin()) return;
                  setQuizIndex(0);
                  setQuizFinished(false);
                  setActiveGame('quiz');
                }}
                className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold text-xs rounded-xl shadow-lg shadow-[#FF2442]/30 transition-all flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                Play Quiz
              </button>
            </div>
          </div>

          {/* Score History / Leaderboard */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6">
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="w-5 h-5 text-amber-400" />
              <h3 className="font-bold text-base">Your Recent Game Rewards</h3>
            </div>

            {leaderboard.length === 0 ? (
              <p className="text-xs text-zinc-500 text-center py-6">
                {currentUser ? 'No game rewards recorded yet. Play a match to earn PKR credits!' : 'Sign in to track your game rewards.'}
              </p>
            ) : (
              <div className="space-y-3">
                {leaderboard.map((item, idx) => (
                  <div key={item.id} className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-800 rounded-2xl">
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                          idx === 0
                            ? 'bg-amber-400 text-black'
                            : idx === 1
                            ? 'bg-zinc-300 text-black'
                            : idx === 2
                            ? 'bg-amber-700 text-white'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <img src={item.avatar} alt={item.username} className="w-9 h-9 rounded-full object-cover" />
                      <div>
                        <h4 className="font-bold text-xs">{item.username}</h4>
                        <p className="text-[10px] text-zinc-400 uppercase">Game: {item.gameName}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-bold text-amber-400">+Rs. {(item.coinsEarned * 10).toLocaleString()} PKR</p>
                      <p className="text-[10px] text-zinc-500">Score: {item.score}</p>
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
        <div className="max-w-md mx-auto bg-zinc-900 border border-zinc-800 rounded-3xl p-6 text-center">
          <h3 className="text-xl font-bold mb-2">Memory Match Challenge</h3>
          <p className="text-xs text-zinc-400 mb-6">
            Moves: {memoryMoves} {memoryWon && '• 🎉 You Won Rs. 1,500 PKR!'}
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
                className={`aspect-square rounded-2xl text-2xl flex items-center justify-center border transition-all ${
                  c.flipped || c.matched ? 'bg-zinc-950 border-[#FF2442]' : 'bg-zinc-800 border-zinc-700 hover:bg-zinc-700'
                }`}
              >
                {c.flipped || c.matched ? c.symbol : '?'}
              </button>
            ))}
          </div>

          <button onClick={() => setActiveGame('hub')} className="w-full py-3 bg-[#FF2442] text-xs font-semibold rounded-xl">
            Back to Hub
          </button>
        </div>
      )}

      {/* Speed Tap Game View */}
      {activeGame === 'speed' && (
        <div className="max-w-md mx-auto bg-zinc-900 border border-zinc-800 rounded-3xl p-6 text-center space-y-6">
          <h3 className="text-xl font-bold">Speed Reflex Tap</h3>
          <div className="flex justify-center gap-6 text-sm font-bold">
            <span className="text-amber-400">Time: {timeLeft}s</span>
            <span className="text-emerald-400">Score: {tapScore}</span>
          </div>

          <button
            disabled={!tapActive || timeLeft === 0}
            onClick={() => setTapScore(s => s + 1)}
            className="w-36 h-36 rounded-full bg-gradient-to-br from-[#FF2442] to-amber-500 text-white font-black text-xl shadow-2xl active:scale-95 transition-transform disabled:opacity-50 mx-auto flex items-center justify-center"
          >
            {tapActive ? 'TAP!' : 'DONE'}
          </button>

          <button onClick={() => setActiveGame('hub')} className="w-full py-3 bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold rounded-xl">
            Back to Hub
          </button>
        </div>
      )}

      {/* Quiz Game View */}
      {activeGame === 'quiz' && currentUser && (
        <div className="max-w-md mx-auto bg-zinc-900 border border-zinc-800 rounded-3xl p-6">
          <h3 className="text-xl font-bold mb-2 text-center">MoMi Trivia Quiz</h3>

          {!quizFinished ? (
            <div>
              <p className="text-xs text-zinc-400 mb-4 text-center">Question {quizIndex + 1} of 1</p>
              <p className="text-sm font-semibold mb-6 text-center">What currency is used in MoMi Ludo Star rooms?</p>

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
                    className="w-full py-3 bg-zinc-950 border border-zinc-800 hover:border-[#FF2442] rounded-xl text-xs font-medium transition-all text-left px-4"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center py-6">
              <p className="text-xl font-bold text-amber-400 mb-2">Quiz Completed! 🎉</p>
              <p className="text-xs text-zinc-400 mb-6">Wallet rewarded with PKR credits in Supabase!</p>
              <button onClick={() => setActiveGame('hub')} className="w-full py-3 bg-[#FF2442] text-xs font-semibold rounded-xl">
                Back to Hub
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
