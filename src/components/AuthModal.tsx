import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api, setAuthToken } from '../lib/api';
import type { Subscription, User } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (payload: { user: User; subscription: Subscription | null }) => void;
}

export function AuthModal({ open, initialMode = 'login', onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result =
        mode === 'register'
          ? await api.register({ name, email, password })
          : await api.login({ email, password });

      setAuthToken(result.token);
      onAuthenticated({ user: result.user, subscription: result.subscription });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161618]/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-[#DCD8CE] bg-[#FFFFFF] p-6 sm:p-8">
        <div className="flex items-center justify-between gap-4 border-b border-[#DCD8CE] pb-4">
          <div className="flex items-center gap-3">
            <span className="h-9 w-9 overflow-hidden rounded-lg shrink-0">
              <img
                src="/assets/aistudio/Gemini_Generated_Image_d2db4cb6044f465a_e38970e6.png"
                alt="FOODGEN logo"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-[50%_38%] scale-[2.3] mix-blend-multiply"
              />
            </span>
            <h2 id="auth-modal-title" className="fg-text-heading text-[#161618]">
              {mode === 'login' ? 'Sign in to FoodGen' : 'Create FoodGen Account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] text-[#161618] transition-all duration-150 hover:border-[#161618] active:translate-y-px active:scale-[0.985]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2 rounded-lg border border-[#DCD8CE] bg-[#EFECE6] p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg px-4 py-2 fg-text-body font-medium transition-all duration-150 active:translate-y-px active:scale-[0.985] whitespace-nowrap ${
              mode === 'login' ? 'bg-[#FFFFFF] text-[#161618] border border-[#DCD8CE]' : 'text-[#4E4E54]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`min-h-[40px] rounded-lg px-4 py-2 fg-text-body font-medium transition-all duration-150 active:translate-y-px active:scale-[0.985] whitespace-nowrap ${
              mode === 'register' ? 'bg-[#FFFFFF] text-[#161618] border border-[#DCD8CE]' : 'text-[#4E4E54]'
            }`}
          >
            Register
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-name" className="block fg-text-body font-medium text-[#161618]">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Aarav Sharma"
                className="mt-2 w-full rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-3 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block fg-text-body font-medium text-[#161618]">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-2 w-full rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-3 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block fg-text-body font-medium text-[#161618]">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="mt-2 w-full rounded-lg border border-[#DCD8CE] bg-[#F7F6F3] px-4 py-3 fg-text-body text-[#161618] focus:border-[#9A5B0E] focus:outline-none"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-[#991B1B] bg-[#FEF2F2] px-4 py-3 fg-text-body text-[#991B1B]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[48px] rounded-lg bg-[#D48B28] px-6 py-3 fg-text-body font-semibold text-[#161618] transition-all duration-150 hover:bg-[#BF791B] active:translate-y-px active:scale-[0.985] disabled:opacity-60"
          >
            {loading ? 'Please wait...' : mode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
