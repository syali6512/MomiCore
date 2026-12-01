import React, { useState } from 'react';
import { User } from '../types';
import { pbService } from '../services/pocketbase';
import { X, Lock, User as UserIcon, Mail } from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoginSuccess: (user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onLoginSuccess }) => {
  const [isSignup, setIsSignup] = useState(false);
  const [isForgot, setIsForgot] = useState(false);
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [stayLoggedIn, setStayLoggedIn] = useState(true);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isForgot) {
      alert('Password reset instructions sent to your email.');
      setIsForgot(false);
      return;
    }

    const users = pbService.getUsers();
    if (isSignup) {
      const newUser: User = {
        id: `user_${Date.now()}`,
        username: username || `user_${Math.floor(Math.random() * 10000)}`,
        name: name || username || 'New Creator',
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80',
        bio: 'Exploring MoMi world ✨',
        isAdmin: false,
        isBanned: false,
        coins: 100,
        followersCount: 1,
        followingCount: 5,
        likesCount: 0,
      };
      users.push(newUser);
      localStorage.setItem('momi_users', JSON.stringify(users));
      pbService.setCurrentUser(newUser);
      onLoginSuccess(newUser);
    } else {
      let found = users.find(u => u.username === username);
      if (!found) {
        // Create demo account on the fly if not found
        found = {
          id: `user_${Date.now()}`,
          username: username || 'demo_user',
          name: name || username || 'Demo User',
          avatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&q=80',
          bio: 'MoMi Creator',
          isAdmin: username === 'momi_admin',
          isBanned: false,
          coins: 200,
          followersCount: 45,
          followingCount: 12,
          likesCount: 300,
        };
        users.push(found);
        localStorage.setItem('momi_users', JSON.stringify(users));
      }
      pbService.setCurrentUser(found);
      onLoginSuccess(found);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="relative w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-3xl p-6 shadow-2xl text-white">
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-zinc-800 flex items-center justify-center hover:bg-zinc-700 transition-colors"
        >
          <X className="w-5 h-5 text-zinc-400" />
        </button>

        <div className="text-center mb-6">
          <img 
            src="/public/assets/aistudio/momi-icon_04bdd4b8.jpg" 
            alt="MoMi Logo" 
            className="w-16 h-16 rounded-2xl object-cover mx-auto mb-3 border border-amber-400/50 shadow-lg shadow-amber-500/20"
            referrerPolicy="no-referrer"
          />
          <h2 className="text-2xl font-bold tracking-tight">
            {isForgot ? 'Reset Password' : isSignup ? 'Join MoMi' : 'Welcome to MoMi'}
          </h2>
          <p className="text-xs text-amber-400/80 mt-1 font-medium">Powered by Momi studio</p>
          <p className="text-xs text-zinc-400 mt-0.5">
            {isForgot ? 'Enter your username to recover' : isSignup ? 'Create your RedNote aesthetic profile' : 'Sign in to your MoMi experience'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isForgot && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Username</label>
              <div className="relative">
                <UserIcon className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                <input
                  type="text"
                  required
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="e.g. chloe_style or momi_admin"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
            </div>
          )}

          {isSignup && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Display Name</label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Chloe 🖤"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
            </div>
          )}

          {!isForgot && (
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1">Password</label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-zinc-500" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#FF2442]"
                />
              </div>
            </div>
          )}

          {!isForgot && (
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stayLoggedIn}
                  onChange={e => setStayLoggedIn(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-950 text-[#FF2442] focus:ring-0"
                />
                Stay logged in
              </label>
              <button
                type="button"
                onClick={() => setIsForgot(true)}
                className="text-[#FF2442] hover:underline"
              >
                Forgot password?
              </button>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-3 bg-[#FF2442] hover:bg-[#e01d3a] text-white font-semibold rounded-xl shadow-lg shadow-[#FF2442]/20 transition-all active:scale-[0.98]"
          >
            {isForgot ? 'Send Reset Link' : isSignup ? 'Create Account' : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 text-center text-xs text-zinc-400">
          {isForgot ? (
            <button onClick={() => setIsForgot(false)} className="text-[#FF2442] font-medium hover:underline">
              Back to Sign In
            </button>
          ) : isSignup ? (
            <p>
              Already have an account?{' '}
              <button onClick={() => setIsSignup(false)} className="text-[#FF2442] font-medium hover:underline">
                Sign In
              </button>
            </p>
          ) : (
            <p>
              New to MoMi?{' '}
              <button onClick={() => setIsSignup(true)} className="text-[#FF2442] font-medium hover:underline">
                Create Account
              </button>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
