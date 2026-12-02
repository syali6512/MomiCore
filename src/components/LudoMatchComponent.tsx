import React, { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { Dices, Users, ArrowLeft, Coins, AlertCircle, Trophy } from 'lucide-react';

interface LudoMatchComponentProps {
  currentUser: User;
  onUpdateUser: (user: User) => void;
  onBack: () => void;
}

export const LudoMatchComponent: React.FC<LudoMatchComponentProps> = ({ currentUser, onUpdateUser, onBack }) => {
  const [step, setStep] = useState<'rooms' | 'matching' | 'playing' | 'result'>('rooms');
  const [selectedRoom, setSelectedRoom] = useState<{ name: string; entryFee: number; prize: number; isPaid: boolean } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [entering, setEntering] = useState(false);

  // Matchmaking
  const [matchmakingTimer, setMatchmakingTimer] = useState(3);

  // Gameplay State
  const [diceRoll, setDiceRoll] = useState<number>(6);
  const [isRolling, setIsRolling] = useState(false);
  const [turnIndex, setTurnIndex] = useState(0);
  const [gameMessage, setGameMessage] = useState('Match started. Roll the dice.');

  const [scores, setScores] = useState({
    red: 0,
    green: 0,
    yellow: 0,
    blue: 0,
  });

  const [tokens, setTokens] = useState<{
    red: number[];
    green: number[];
    yellow: number[];
    blue: number[];
  }>({
    red: [-1, -1, -1, -1],
    green: [-1, -1, -1, -1],
    yellow: [-1, -1, -1, -1],
    blue: [-1, -1, -1, -1],
  });

  const [highestEarner, setHighestEarner] = useState<string | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const gameEndedRef = useRef(false);

  const scheduleTimeout = (fn: () => void, ms: number) => {
    const id = setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  };

  useEffect(() => {
    return () => {
      gameEndedRef.current = true;
      if (intervalRef.current) clearInterval(intervalRef.current);
      timeoutsRef.current.forEach(clearTimeout);
    };
  }, []);

  const rooms = [
    { name: 'Free Practice Room', entryFee: 0, prize: 500, isPaid: false },
    { name: 'Pro PKR Room (20 Rs)', entryFee: 20, prize: 1000, isPaid: true },
  ];

  const handleSelectRoom = async (room: (typeof rooms)[number]) => {
    if (entering || step === 'matching') return;
    setErrorMsg('');
    if (room.isPaid && currentUser.coins < room.entryFee / 10) {
      setErrorMsg(`Insufficient PKR balance. You need Rs. ${room.entryFee} PKR to enter.`);
      return;
    }

    if (room.isPaid) {
      setEntering(true);
      try {
        const newCoins = await supabaseService.enterLudoPaidRoom(room.name, room.entryFee);
        onUpdateUser({ ...currentUser, coins: newCoins });
      } catch (err: any) {
        setErrorMsg(err?.message || 'Could not enter paid room.');
        setEntering(false);
        return;
      } finally {
        setEntering(false);
      }
    }

    gameEndedRef.current = false;
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    setHighestEarner(null);
    setSelectedRoom(room);
    setStep('matching');
    setMatchmakingTimer(3);

    if (intervalRef.current) clearInterval(intervalRef.current);
    intervalRef.current = setInterval(() => {
      setMatchmakingTimer(t => {
        if (t <= 1) {
          if (intervalRef.current) clearInterval(intervalRef.current);
          intervalRef.current = null;
          setStep('playing');
          setTokens({
            red: [-1, -1, -1, -1],
            green: [-1, -1, -1, -1],
            yellow: [-1, -1, -1, -1],
            blue: [-1, -1, -1, -1],
          });
          setScores({ red: 0, green: 0, yellow: 0, blue: 0 });
          setTurnIndex(0);
          setGameMessage('Your turn. Roll the dice to begin.');
          return 0;
        }
        return t - 1;
      });
    }, 1000);
  };

  const handleRollDice = () => {
    if (isRolling || turnIndex !== 0 || highestEarner || gameEndedRef.current) return;
    setIsRolling(true);
    scheduleTimeout(() => {
      if (gameEndedRef.current) return;
      const roll = Math.floor(Math.random() * 6) + 1;
      setDiceRoll(roll);
      setIsRolling(false);
      setGameMessage(`You rolled a ${roll}. Select a red token to advance.`);
    }, 600);
  };

  const handleMoveToken = (tokenIdx: number) => {
    if (turnIndex !== 0 || highestEarner || isRolling || gameEndedRef.current) return;
    const pos = tokens.red[tokenIdx];
    let newPos = pos;

    if (pos === -1) {
      if (diceRoll === 6) {
        newPos = 0;
      } else {
        setGameMessage('You need a 6 to deploy a token from base.');
        return;
      }
    } else {
      newPos = Math.min(pos + diceRoll, 57);
    }

    const updatedRed = [...tokens.red];
    updatedRed[tokenIdx] = newPos;
    const newScore = scores.red + (newPos === 57 ? 100 : diceRoll * 10);
    const nextTokens = { ...tokens, red: updatedRed };
    const nextScores = { ...scores, red: newScore };

    setTokens(nextTokens);
    setScores(nextScores);

    if (updatedRed.every(p => p === 57) || newScore >= 500) {
      finalizeWinner('red');
      return;
    }

    setTurnIndex(1);
    setGameMessage("Green player's turn...");
    scheduleTimeout(() => runBotTurn(1, nextTokens, nextScores), 900);
  };

  const runBotTurn = (botIdx: number, currentTokens: typeof tokens, currentScores: typeof scores) => {
    if (gameEndedRef.current || highestEarner) return;
    const colors = ['green', 'yellow', 'blue'] as const;
    const colorKey = colors[botIdx - 1];
    const roll = Math.floor(Math.random() * 6) + 1;
    setDiceRoll(roll);
    setGameMessage(`${colorKey.toUpperCase()} rolled a ${roll}.`);

    scheduleTimeout(() => {
      if (gameEndedRef.current) return;
      const botArr = [...currentTokens[colorKey]];
      const movable = botArr.findIndex((p: number) => p !== 57 && (p !== -1 || roll === 6));
      if (movable !== -1) {
        if (botArr[movable] === -1 && roll === 6) {
          botArr[movable] = 0;
        } else if (botArr[movable] !== -1) {
          botArr[movable] = Math.min(botArr[movable] + roll, 57);
        }
      }

      const botScoreAdd = roll * 10;
      const updatedScores = { ...currentScores, [colorKey]: currentScores[colorKey] + botScoreAdd };
      const updatedTokens = { ...currentTokens, [colorKey]: botArr };

      setTokens(updatedTokens);
      setScores(updatedScores);

      if (botIdx < 3) {
        const nextIdx = botIdx + 1;
        setTurnIndex(nextIdx);
        setGameMessage(`${colors[nextIdx - 1].toUpperCase()} player's turn...`);
        scheduleTimeout(() => runBotTurn(nextIdx, updatedTokens, updatedScores), 900);
      } else {
        const allScores = [
          { name: 'You (Red)', score: updatedScores.red, color: 'red' },
          { name: 'Bot 1 (Green)', score: updatedScores.green, color: 'green' },
          { name: 'Bot 2 (Yellow)', score: updatedScores.yellow, color: 'yellow' },
          { name: 'Bot 3 (Blue)', score: updatedScores.blue, color: 'blue' },
        ];
        const maxScore = Math.max(...allScores.map(s => s.score));
        if (maxScore >= 450) {
          const topEarner = allScores.find(s => s.score === maxScore)!;
          finalizeWinner(topEarner.color);
        } else {
          setTurnIndex(0);
          setGameMessage('Your turn. Roll the dice.');
        }
      }
    }, 800);
  };

  const finalizeWinner = (color: string) => {
    if (gameEndedRef.current) return;
    gameEndedRef.current = true;
    timeoutsRef.current.forEach(clearTimeout);
    timeoutsRef.current = [];
    setHighestEarner(color);
    setStep('result');
    if (color === 'red') {
      const prizePkr = selectedRoom ? selectedRoom.prize : 500;
      const coinReward = Math.floor(prizePkr / 10);
      supabaseService
        .saveGameReward(
          'ludo',
          2000,
          coinReward,
          `Ludo Star Champion: Highest Earner (${selectedRoom?.name || 'Arena'})`
        )
        .then(newCoins => onUpdateUser({ ...currentUser, coins: newCoins }))
        .catch(console.error);
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 pb-24 pt-4 space-y-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="min-h-[42px] flex items-center gap-2 px-4 py-2 momi-btn-secondary rounded-xl text-xs font-semibold transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Arena
        </button>

        <div className="flex items-center gap-2 px-4 py-2.5 momi-surface-elevated rounded-xl text-xs font-bold momi-gold font-mono-tabular">
          <Coins className="w-4 h-4" />
          <span>Rs. {(currentUser.coins * 10).toLocaleString()} PKR</span>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-400 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1: ROOMS SELECTOR */}
      {step === 'rooms' && (
        <div className="space-y-6 max-w-2xl mx-auto">
          <div className="text-center">
            <p className="text-[10px] uppercase tracking-[0.22em] momi-gold font-semibold mb-1">Royal Ludo Table</p>
            <h2 className="font-display text-2xl font-bold mb-1 momi-text">Ludo Star Online Arena</h2>
            <p className="text-xs momi-muted">Highest earner of the match claims the PKR prize pool.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {rooms.map((room, idx) => (
              <div
                key={idx}
                className="momi-hero rounded-2xl p-6 flex flex-col justify-between hover:border-[var(--momi-gold)] transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-3 text-[11px]">
                    <span className="uppercase tracking-[0.16em] font-bold momi-gold">
                      {room.isPaid ? 'Paid Room · 20 Rs' : 'Free Room'}
                    </span>
                    <span className="momi-muted flex items-center gap-1 font-mono-tabular">
                      <Users className="w-3.5 h-3.5" /> 4 Players
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-bold mb-1 momi-text">{room.name}</h3>
                  <p className="text-xs momi-muted mb-5 font-mono-tabular">
                    Entry Fee: <strong className="momi-text">Rs. {room.entryFee} PKR</strong>
                  </p>
                </div>

                <div className="pt-4 border-t momi-border flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] momi-muted uppercase tracking-wider">Prize Pool</span>
                    <p className="text-base font-bold momi-gold font-mono-tabular">Rs. {room.prize.toLocaleString()} PKR</p>
                  </div>

                  <button
                    onClick={() => handleSelectRoom(room)}
                    disabled={entering}
                    className="min-h-[42px] px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-bold text-xs rounded-xl shadow-lg transition-all disabled:opacity-50 whitespace-nowrap"
                  >
                    Enter Room
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STEP 2: MATCHMAKING */}
      {step === 'matching' && selectedRoom && (
        <div className="max-w-md mx-auto momi-hero rounded-2xl p-8 text-center space-y-6">
          <div className="w-20 h-20 momi-surface-elevated border-2 momi-border-strong rounded-full flex items-center justify-center mx-auto animate-spin">
            <Dices className="w-8 h-8 momi-gold" />
          </div>
          <div>
            <h3 className="font-display text-xl font-bold mb-1 momi-text">Matching Challengers...</h3>
            <p className="text-xs momi-gold font-mono-tabular">
              {selectedRoom.name} · Entry: Rs. {selectedRoom.entryFee} PKR
            </p>
          </div>

          <div className="text-4xl font-bold momi-gold font-mono-tabular">{matchmakingTimer}s</div>

          <p className="text-xs momi-muted">Connecting active players from Lahore, Karachi &amp; Islamabad...</p>
        </div>
      )}

      {/* STEP 3: LUDO BOARD MATCHPLAY */}
      {step === 'playing' && selectedRoom && (
        <div className="space-y-6">
          <div className="momi-card rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
            <div>
              <h3 className="font-display font-bold text-sm momi-gold">{selectedRoom.name}</h3>
              <p className="text-xs momi-text font-medium">{gameMessage}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
              <span className="px-2.5 py-1 bg-red-600/20 border border-red-500/40 text-red-400 rounded-lg">You: {scores.red}</span>
              <span className="px-2.5 py-1 bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 rounded-lg">Green: {scores.green}</span>
              <span className="px-2.5 py-1 bg-amber-600/20 border border-amber-500/40 text-amber-400 rounded-lg">Yellow: {scores.yellow}</span>
              <span className="px-2.5 py-1 bg-sky-600/20 border border-sky-500/40 text-sky-400 rounded-lg">Blue: {scores.blue}</span>
            </div>
          </div>

          <div className="relative w-full max-w-lg mx-auto aspect-square bg-[#0c1017] border-2 momi-border-strong rounded-2xl overflow-hidden shadow-2xl p-2.5 sm:p-4 flex flex-col justify-between gap-2">
            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 h-1/3 min-h-0">
              <div className="bg-emerald-700 rounded-xl p-1.5 sm:p-4 border border-white/20 flex items-center justify-center relative shadow-inner min-h-0">
                <div className="bg-white rounded-lg sm:rounded-xl p-1.5 sm:p-3 grid grid-cols-2 gap-1.5 sm:gap-2 shadow">
                  {tokens.green.map((p, idx) => (
                    <div
                      key={idx}
                      className="w-5 h-5 sm:w-7 sm:h-7 rounded-full bg-emerald-600 border-2 border-white flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-white shadow"
                    >
                      {p === -1 ? '' : p}
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-amber-500 rounded-xl p-1.5 sm:p-4 border border-white/20 flex items-center justify-center relative shadow-inner min-h-0">
                <div className="bg-white rounded-lg sm:rounded-xl p-1.5 sm:p-3 grid grid-cols-2 gap-1.5 sm:gap-2 shadow">
                  {tokens.yellow.map((p, idx) => (
                    <div
                      key={idx}
                      className="w-5 h-5 sm:w-7 sm:h-7 rounded-full bg-amber-500 border-2 border-white flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-white shadow"
                    >
                      {p === -1 ? '' : p}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="relative w-full aspect-[4/1] bg-zinc-950 rounded-xl overflow-hidden border border-zinc-800 flex items-center justify-center shrink-0">
              <img
                src="/assets/aistudio/unnamed_e2efdf1d.png"
                alt="Ludo Board"
                className="absolute inset-0 w-full h-full object-cover opacity-70"
                referrerPolicy="no-referrer"
              />
              <div className="relative z-10 text-center bg-black/75 backdrop-blur-sm px-3 py-1 rounded-lg border border-amber-500/40 max-w-[92%]">
                <span className="text-[10px] sm:text-[11px] font-semibold text-amber-300 tracking-wide truncate block">
                  Live Arena · Highest Earner Wins
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-4 h-1/3 min-h-0">
              <div className="bg-red-700 rounded-xl p-1.5 sm:p-4 border border-white/20 flex items-center justify-center relative shadow-inner min-h-0">
                <div className="bg-white rounded-lg sm:rounded-xl p-1.5 sm:p-3 grid grid-cols-2 gap-1.5 sm:gap-2 shadow">
                  {tokens.red.map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleMoveToken(idx)}
                      disabled={turnIndex !== 0 || isRolling}
                      className="w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-red-600 border-2 border-amber-300 text-white font-bold text-[8px] sm:text-[10px] flex items-center justify-center shadow hover:scale-110 transition-transform disabled:opacity-80"
                    >
                      {p === -1 ? 'R' : p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-sky-600 rounded-xl p-1.5 sm:p-4 border border-white/20 flex items-center justify-center relative shadow-inner min-h-0">
                <div className="bg-white rounded-lg sm:rounded-xl p-1.5 sm:p-3 grid grid-cols-2 gap-1.5 sm:gap-2 shadow">
                  {tokens.blue.map((p, idx) => (
                    <div
                      key={idx}
                      className="w-5 h-5 sm:w-7 sm:h-7 rounded-full bg-sky-500 border-2 border-white flex items-center justify-center text-[9px] sm:text-[10px] font-bold text-white shadow"
                    >
                      {p === -1 ? '' : p}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="momi-card rounded-2xl p-6 flex flex-col items-center justify-center">
            <div className="w-20 h-20 momi-surface-elevated border-2 momi-border-strong rounded-2xl flex items-center justify-center text-4xl font-bold momi-gold font-mono-tabular mb-4">
              {isRolling ? <Dices className="w-8 h-8 animate-spin" /> : diceRoll}
            </div>

            <button
              onClick={handleRollDice}
              disabled={isRolling || turnIndex !== 0}
              className="min-h-[44px] px-8 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-zinc-950 font-bold text-xs rounded-xl shadow-lg transition-all disabled:opacity-50"
            >
              {isRolling ? 'Rolling Dice...' : turnIndex === 0 ? 'Roll Dice (Your Turn)' : "Waiting for Opponent..."}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: RESULT SCREEN */}
      {step === 'result' && selectedRoom && (
        <div className="max-w-md mx-auto momi-hero rounded-2xl p-8 text-center space-y-6">
          <div className="w-20 h-20 momi-surface-elevated border-2 momi-border-strong rounded-full flex items-center justify-center mx-auto">
            <Trophy className="w-9 h-9 momi-gold" />
          </div>
          <div>
            <h3 className="font-display text-2xl font-bold momi-gold mb-1">
              {highestEarner === 'red' ? 'Victory: Highest Earner' : `Match Complete · Winner: ${highestEarner?.toUpperCase()}`}
            </h3>
            <p className="text-xs momi-muted">Prize awarded to the highest earner of the match.</p>
          </div>

          <div className="p-4 momi-surface-elevated rounded-xl">
            <span className="text-[10px] momi-muted uppercase tracking-[0.18em]">Prize Credited</span>
            <p className="text-xl font-bold momi-gold font-mono-tabular mt-1">
              {highestEarner === 'red' ? `+Rs. ${selectedRoom.prize.toLocaleString()} PKR` : 'Rs. 0 PKR'}
            </p>
          </div>

          <button
            onClick={() => setStep('rooms')}
            className="w-full min-h-[44px] py-3.5 bg-gradient-to-r from-amber-500 to-amber-600 text-zinc-950 font-bold text-xs rounded-xl shadow-lg"
          >
            Play Another Match
          </button>
        </div>
      )}
    </div>
  );
};
