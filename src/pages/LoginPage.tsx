import { WorkspaceLoading } from '../components/WorkspaceLoading';
import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../components/AuthContext';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
// Single logo copy lives in public/ (also used by the manifest and
// notifications); importing a second copy from src/assets shipped it twice.
const shuttleSmashersLogo = import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg';
import badmintonBg from '../assets/badminton-bg.jpg';
import { APP_VERSION } from '../version';

export function LoginPage() {
  const { user, signInWithGoogle, signInWithEmail, signUpWithEmail, error, clearError, loading } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (loading) return <WorkspaceLoading />;
  if (user) return <Navigate to="/" replace />;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await signUpWithEmail(email, password, displayName);
      } else {
        await signInWithEmail(email, password);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearError();
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white dark:from-slate-900 dark:to-slate-900">
      {/* Hero background — badminton photo with soft dark overlay for readability */}
      <div className="relative min-h-[40vh] overflow-hidden border-b border-slate-200/60 dark:border-slate-700/60">
        <img src={badmintonBg} alt="" className="absolute inset-0 h-full w-full object-cover" />
        {/* Subtle vignette so the photo's right-side rackets don't compete with content; keeps left clean */}
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/70 via-slate-900/55 to-slate-900/40" />

        <div className="relative z-10 mx-auto flex min-h-[40vh] max-w-5xl flex-col items-center justify-center px-4 py-12 text-center safe-area-pt">
          <img
            src={shuttleSmashersLogo}
            alt="Shuttle Smashers logo"
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-white/70 mb-4 shadow-2xl shadow-black/40 object-cover bg-slate-950/90"
          />
          <h1 className="font-display text-3xl sm:text-5xl font-black text-white mb-2 [text-shadow:0_2px_16px_rgb(0_0_0/0.35)]">
            Shuttle Smashers Tournament
          </h1>
          <p className="text-slate-100/85 text-sm sm:text-base tracking-wide">
            Sign in to manage your tournaments
          </p>
        </div>
      </div>

      {/* Login form */}
      <div className="max-w-md mx-auto px-4 -mt-8 relative z-20 pb-12">
        <Card className="shadow-xl animate-fadeIn">
          <div className="text-center mb-6">
            <h2 className="text-xl font-bold tracking-[-0.02em] text-slate-900">
              {mode === 'login' ? 'Welcome back' : 'Create account'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {mode === 'login' ? 'Use your organizer or club account' : 'Join Shuttle Smashers today'}
            </p>
          </div>

          {/* Google Sign In */}
          <Button
            variant="secondary"
            className="w-full mb-4"
            onClick={handleGoogleSignIn}
            disabled={submitting || loading}
            loading={submitting}
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </Button>

          {/* Divider */}
          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-slate-700" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-white dark:bg-slate-800 text-slate-500 dark:text-slate-500">
                or {mode === 'login' ? 'sign in' : 'sign up'} with email
              </span>
            </div>
          </div>

          {/* Email/Password form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'register' && (
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Display Name *
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Manju"
                  required
                  className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-950 shadow-sm shadow-slate-950/5 outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20 sm:text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Email *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                autoComplete="email"
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-950 shadow-sm shadow-slate-950/5 outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20 sm:text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                Password *
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 6 characters' : 'Your password'}
                required
                minLength={6}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-950 shadow-sm shadow-slate-950/5 outline-none transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20 sm:text-sm"
              />
            </div>

            {/* Error */}
            {error && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-400">
                {error}
              </div>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={submitting || loading}
              loading={submitting}
            >
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          {/* Toggle mode */}
          <div className="text-center mt-5">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}
              <button
                type="button"
                onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); clearError(); }}
                className="ml-1.5 inline-flex min-h-11 items-center rounded px-1 font-semibold text-primary-700 underline-offset-4 hover:text-primary-800 hover:underline"
              >
                {mode === 'login' ? 'Create one' : 'Sign in'}
              </button>
            </p>
          </div>
        </Card>

        {/* Info */}
        <div className="text-center mt-6 space-y-1">
          <p className="text-xs text-slate-400 dark:text-slate-500">
            Shuttle Smashers Tournament v{APP_VERSION}
          </p>
        </div>
      </div>
    </div>
  );
}
