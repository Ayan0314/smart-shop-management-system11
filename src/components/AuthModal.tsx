import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import type { UserPublic, UserRole } from '../types';
import { api, setAuthToken } from '../lib/api';

interface AuthModalProps {
  initialRole: UserRole;
  onClose: () => void;
  onSuccess: (user: UserPublic) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ initialRole, onClose, onSuccess }) => {
  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [adminKeyVerified, setAdminKeyVerified] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [authKey, setAuthKey] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function selectRole(next: UserRole) {
    setRole(next);
    setError('');
    if (next === 'customer') {
      setAdminKeyVerified(false);
      setAuthKey('');
    }
  }

  async function handleVerifyAdminKey(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api('/api/auth/admin/verify-key', {
        method: 'POST',
        body: JSON.stringify({ authKey: authKey.trim() }),
      });
      setAdminKeyVerified(true);
    } catch (err) {
      setAdminKeyVerified(false);
      setError(
        err instanceof Error
          ? err.message
          : 'You are not authorized as admin. Please sign in or sign up as a customer.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = `/api/auth/${role}/${mode}`;
      const payload =
        role === 'admin'
          ? mode === 'login'
            ? { email, password, authKey: authKey.trim() }
            : { name, email, password, authKey: authKey.trim() }
          : mode === 'login'
            ? { email, password }
            : { name, email, password, phone };

      const res = await api<{ token: string; user: UserPublic }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
      if (role === 'admin' && msg.toLowerCase().includes('not authorized as admin')) {
        setAdminKeyVerified(false);
      }
    } finally {
      setBusy(false);
    }
  }

  // Step 1 for Admin: verify authorization key BEFORE sign in or sign up
  const showAdminKeyGate = role === 'admin' && !adminKeyVerified;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white w-full max-w-md rounded-xl border border-slate-200 shadow-xl p-6 sm:p-8 relative">
        <button
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="absolute right-4 top-4 w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <h2 className="text-xl font-bold text-slate-900">
          {showAdminKeyGate
            ? 'Admin Verification'
            : mode === 'login'
              ? role === 'admin'
                ? 'Admin Sign In'
                : 'Sign In'
              : role === 'admin'
                ? 'Create Admin Account'
                : 'Create Account'}
        </h2>
        <p className="text-sm text-slate-500 mt-1">
          {showAdminKeyGate
            ? 'Enter the admin authorization key before signing in or signing up.'
            : role === 'admin'
              ? 'Authorization verified. Manage inventory, orders, POS sales, and reports.'
              : 'Access your profile, saved addresses, and order history.'}
        </p>

        {/* Customer | Admin role switcher inside Sign In window */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mt-5">
          <button
            type="button"
            onClick={() => selectRole('customer')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              role === 'customer' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Customer
          </button>
          <button
            type="button"
            onClick={() => selectRole('admin')}
            className={`py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              role === 'admin' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Admin
          </button>
        </div>

        {showAdminKeyGate ? (
          <form onSubmit={handleVerifyAdminKey} className="space-y-4 mt-5">
            <div>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                Authorization Key
              </label>
              <input
                type="password"
                required
                autoFocus
                value={authKey}
                onChange={(e) => setAuthKey(e.target.value)}
                placeholder="Enter admin authorization key"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            {error && (
              <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium space-y-2">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => selectRole('customer')}
                  className="inline-block font-semibold text-red-800 underline hover:text-red-900"
                >
                  Sign in or sign up as a customer instead
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 px-4 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {busy ? 'Verifying...' : 'Verify Key & Continue'}
            </button>
          </form>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="space-y-4 mt-5">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {mode === 'signup' && role === 'customer' && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone Number (optional)</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+92 300 0000000"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              {error && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-semibold transition-colors disabled:opacity-60"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'login'
                    ? `Sign in as ${role === 'admin' ? 'Admin' : 'Customer'}`
                    : `Create ${role === 'admin' ? 'Admin' : 'Customer'} Account`}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-100 text-center text-xs text-slate-600">
              {mode === 'login' ? (
                <>
                  New here?{' '}
                  <button
                    type="button"
                    onClick={() => { setMode('signup'); setError(''); }}
                    className="font-semibold text-[#1d4ed8] hover:underline"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => { setMode('login'); setError(''); }}
                    className="font-semibold text-[#1d4ed8] hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
