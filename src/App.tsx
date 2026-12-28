import { useState } from 'react';
import type { UserPublic, UserRole } from './types';
import { api, setAuthToken } from './lib/api';
import { AuthModal } from './components/AuthModal';
import { Storefront } from './components/Storefront';
import { AdminPortal } from './components/AdminPortal';

interface ToastState {
  message: string;
  type: 'success' | 'error';
}

export default function App() {
  const [user, setUser] = useState<UserPublic | null>(null);
  const [surface, setSurface] = useState<'store' | 'admin'>('store');
  const [authModalRole, setAuthModalRole] = useState<UserRole | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  function showToast(message: string, type: 'success' | 'error' = 'success') {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3200);
  }

  function handleAuthSuccess(authenticated: UserPublic) {
    setUser(authenticated);
    setAuthModalRole(null);
    if (authenticated.role === 'admin') {
      setSurface('admin');
      showToast(`Signed in as Admin (${authenticated.name}).`);
    } else {
      setSurface('store');
      showToast(`Welcome back, ${authenticated.name}.`);
    }
  }

  async function handleLogout() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear client session regardless
    }
    setAuthToken(null);
    setUser(null);
    setSurface('store');
    showToast('Signed out.');
  }

  return (
    <>
      {surface === 'admin' && user?.role === 'admin' ? (
        <AdminPortal
          user={user}
          onBackToStore={() => setSurface('store')}
          onLogout={handleLogout}
          onToast={showToast}
        />
      ) : (
        <Storefront
          user={user}
          onOpenAuth={(role) => setAuthModalRole(role)}
          onOpenAdmin={() => {
            if (user?.role === 'admin') setSurface('admin');
            else setAuthModalRole('admin');
          }}
          onLogout={handleLogout}
          onUserUpdated={setUser}
          onToast={showToast}
        />
      )}

      {authModalRole && (
        <AuthModal
          initialRole={authModalRole}
          onClose={() => setAuthModalRole(null)}
          onSuccess={handleAuthSuccess}
        />
      )}

      {toast && (
        <div
          role="status"
          className={`no-print fixed right-5 bottom-5 z-[60] px-4 py-3 rounded-lg text-xs font-semibold shadow-lg transition-all ${
            toast.type === 'error'
              ? 'bg-red-700 text-white'
              : 'bg-slate-900 text-white'
          }`}
        >
          {toast.message}
        </div>
      )}
    </>
  );
}
