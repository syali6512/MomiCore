import React, { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { supabaseService } from '../services/supabaseService';
import { Dices, Users, ArrowLeft, Coins, AlertCircle } from 'lucide-react';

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
  const [turnIndex, setTurnIndex] = useState(0); // 0: You (Red), 1: Green, 2: Yellow, 3: Blue
  const [gameMessage, setGameMessage] = useState('Match started! Roll the dice.');

  // Scores / Earnings per player for highest earner determination
  const [scores, setScores] = useState({
    red: 0,
    green: 0,
    yellow: 0,
    blue: 0,
  });

  // Tokens position (-1: base, 0-51: main track, 52-56: home stretch, 57: home goal)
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
      setErrorMsg(`Insufficient PKR balance! You need Rs. ${room.entryFee} PKR to enter. Please deposit via Easypaisa.`);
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
          setGameMessage('Your turn! Roll the dice to begin.');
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
      setGameMessage(`You rolled a ${roll}! Click one of your red tokens to move.`);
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
        setGameMessage('You need a 6 to open a token from base!');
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
    setGameMessage(`${colorKey.toUpperCase()} rolled a ${roll}!`);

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
          setGameMessage('Your turn! Roll the dice.');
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
    <div className="w-full max-w-4xl mx-auto px-4 pb-24 pt-2 text-white">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="flex items-center gap-2 px-4 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs font-semibold hover:bg-zinc-800 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Hub
        </button>

        <div className="flex items-center gap-2 px-4 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs font-bold text-amber-400">
          <Coins className="w-4 h-4" />
          <span>Wallet: Rs. {(currentUser.coins * 10).toLocaleString()} PKR</span>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-xl flex items-center gap-2 text-red-300 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1: TWO ROOMS SELECTOR */}
      {step === 'rooms' && (
        <div className="space-y-6 max-w-2xl mx-auto">
          <div className="text-center">
            <h2 className="text-2xl font-black mb-1">Real Ludo Star Online Arena 🎲</h2>
            <p className="text-xs text-zinc-400">Highest earner of the match wins the PKR prize pool!</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {rooms.map((room, idx) => (
              <div
                key={idx}
                className="bg-zinc-900 border border-amber-500/30 rounded-3xl p-6 flex flex-col justify-between shadow-xl hover:border-amber-400 transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span
                      className={`px-3 py-1 rounded-full text-[10px] font-bold uppercase ${
                        room.isPaid ? 'bg-amber-500/20 text-amber-400 border border-amber-500/40' : 'bg-emerald-500/20 text-emerald-400'
                      }`}
                    >
                      {room.isPaid ? 'Paid Room (20 Rs)' : 'Free Room'}
                    </span>
                    <span className="text-xs text-zinc-400 flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> 4 Players
                    </span>
                  </div>

                  <h3 className="text-lg font-bold mb-1">{room.name}</h3>
                  <p className="text-xs text-zinc-400 mb-4">
                    Entry Fee: <strong className="text-white">Rs. {room.entryFee} PKR</strong>
                  </p>
                </div>

                <div className="pt-4 border-t border-zinc-800 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-zinc-400">Prize for Highest Earner</span>
                    <p className="text-base font-black text-amber-400">Rs. {room.prize.toLocaleString()} PKR</p>
                  </div>

                  <button
                    onClick={() => handleSelectRoom(room)}
                    disabled={entering}
                    className="px-6 py-3 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-emerald-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/30 transition-all disabled:opacity-50"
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
        <div className="max-w-md mx-auto bg-zinc-900 border border-amber-500/40 rounded-3xl p-8 text-center shadow-2xl space-y-6">
          <div className="w-20 h-20 bg-amber-500/20 border-2 border-amber-500 rounded-full flex items-center justify-center mx-auto text-3xl animate-spin">
            🎲
          </div>
          <div>
            <h3 className="text-xl font-bold mb-1">Finding Online Opponents...</h3>
            <p className="text-xs text-amber-400">
              {selectedRoom.name} • Entry: Rs. {selectedRoom.entryFee} PKR
            </p>
          </div>

          <div className="text-4xl font-black text-amber-400">{matchmakingTimer}s</div>

          <p className="text-xs text-zinc-400">Matching with live players from Lahore, Karachi & Islamabad...</p>
        </div>
      )}

      {/* STEP 3: REAL LUDO BOARD MATCHPLAY */}
      {step === 'playing' && selectedRoom && (
        <div className="space-y-6">
          {/* Status & Scores Bar */}
          <div className="bg-zinc-900 border border-amber-500/40 rounded-3xl p-4 flex flex-col md:flex-row items-center justify-between gap-4 shadow-lg">
            <div>
              <h3 className="font-bold text-sm text-amber-400">{selectedRoom.name}</h3>
              <p className="text-xs text-zinc-300 font-medium">{gameMessage}</p>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="px-2.5 py-1 bg-red-600/20 border border-red-500/40 text-red-400 rounded-lg">You: {scores.red} pts</span>
              <span className="px-2.5 py-1 bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 rounded-lg">Green: {scores.green} pts</span>
              <span className="px-2.5 py-1 bg-amber-600/20 border border-amber-500/40 text-amber-400 rounded-lg">Yellow: {scores.yellow} pts</span>
              <span className="px-2.5 py-1 bg-sky-600/20 border border-sky-500/40 text-sky-400 rounded-lg">Blue: {scores.blue} pts</span>
            </div>
          </div>

          {/* Authentic Ludo Board */}
          <div className="relative w-full max-w-lg mx-auto aspect-square bg-[#0c1017] border-4 border-amber-500/60 rounded-3xl overflow-hidden shadow-2xl p-4 flex flex-col justify-between">
            <div className="grid grid-cols-2 gap-4 h-1/3">
              <div className="bg-emerald-600 rounded-2xl p-4 border-2 border-white/20 flex items-center justify-center relative shadow-inner">
                <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-2 shadow">
                  {tokens.green.map((p, idx) => (
                    <div
                      key={idx}
                      className="w-7 h-7 rounded-full bg-emerald-600 border-2 border-white flex items-center justify-center text-[10px] font-bold shadow"
                    >
                      {p === -1 ? '' : p}
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-amber-400 rounded-2xl p-4 border-2 border-white/20 flex items-center justify-center relative shadow-inner">
                <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-2 shadow">
                  {tokens.yellow.map((p, idx) => (
                    <div
                      key={idx}
                      className="w-7 h-7 rounded-full bg-amber-500 border-2 border-white flex items-center justify-center text-[10px] font-bold shadow"
                    >
                      {p === -1 ? '' : p}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="relative w-full aspect-[4/1] bg-zinc-950 rounded-xl overflow-hidden border border-zinc-800 flex items-center justify-center">
              <img
                src="/assets/aistudio/unnamed_e2efdf1d.png"
                alt="Ludo Board"
                className="absolute inset-0 w-full h-full object-cover opacity-70"
                referrerPolicy="no-referrer"
              />
              <div className="relative z-10 text-center bg-black/70 backdrop-blur-sm px-4 py-1.5 rounded-full border border-amber-500/40">
                <span className="text-xs font-bold text-amber-300">Live Online Ludo Arena • Highest Earner Wins</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 h-1/3">
              <div className="bg-red-600 rounded-2xl p-4 border-2 border-white/20 flex items-center justify-center relative shadow-inner">
                <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-2 shadow">
                  {tokens.red.map((p, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleMoveToken(idx)}
                      disabled={turnIndex !== 0 || isRolling}
                      className="w-8 h-8 rounded-full bg-red-600 border-2 border-amber-300 text-white font-bold text-[10px] flex items-center justify-center shadow hover:scale-110 transition-transform disabled:opacity-80"
                    >
                      {p === -1 ? 'Red' : p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-sky-500 rounded-2xl p-4 border-2 border-white/20 flex items-center justify-center relative shadow-inner">
                <div className="bg-white rounded-xl p-3 grid grid-cols-2 gap-2 shadow">
                  {tokens.blue.map((p, idx) => (
                    <div
                      key={idx}
                      className="w-7 h-7 rounded-full bg-sky-500 border-2 border-white flex items-center justify-center text-[10px] font-bold shadow"
                    >
                      {p === -1 ? '' : p}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 flex flex-col items-center justify-center shadow-xl">
            <div className="w-20 h-20 bg-zinc-950 border-2 border-amber-500 rounded-3xl flex items-center justify-center text-4xl font-black text-amber-400 shadow-inner mb-4">
              {isRolling ? '🎲' : diceRoll}
            </div>

            <button
              onClick={handleRollDice}
              disabled={isRolling || turnIndex !== 0}
              className="px-8 py-3.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-emerald-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/30 transition-all disabled:opacity-50"
            >
              {isRolling ? 'Rolling Dice...' : turnIndex === 0 ? 'Roll Dice (Your Turn)' : "Waiting for Opponent's Turn..."}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: RESULT SCREEN */}
      {step === 'result' && selectedRoom && (
        <div className="max-w-md mx-auto bg-zinc-900 border border-amber-500/50 rounded-3xl p-8 text-center shadow-2xl space-y-6">
          <div className="w-20 h-20 bg-amber-500/20 border-2 border-amber-500 rounded-full flex items-center justify-center mx-auto text-4xl">
            🏆
          </div>
          <div>
            <h3 className="text-2xl font-black text-amber-400 mb-1">
              {highestEarner === 'red' ? 'Victory! You are the Highest Earner!' : `Match Ended! Winner: ${highestEarner?.toUpperCase()}`}
            </h3>
            <p className="text-xs text-zinc-300">Prize awarded to the highest earner of the match.</p>
          </div>

          <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-2xl">
            <span className="text-[10px] text-zinc-400 uppercase">Prize Credited to Wallet</span>
            <p className="text-xl font-black text-amber-400">
              {highestEarner === 'red' ? `+Rs. ${selectedRoom.prize.toLocaleString()} PKR` : 'Rs. 0 PKR (Better luck next time!)'}
            </p>
          </div>

          <button
            onClick={() => setStep('rooms')}
            className="w-full py-3.5 bg-gradient-to-r from-amber-500 to-amber-600 text-emerald-950 font-bold text-xs rounded-xl shadow-lg shadow-amber-500/30"
          >
            Play Another Match
          </button>
        </div>
      )}
    </div>
  );
};
