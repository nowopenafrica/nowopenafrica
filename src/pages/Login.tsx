import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { AtSign, Lock } from 'lucide-react';
import PasswordToggle from '../components/PasswordToggle';
import { useAuth } from '../contexts/AuthContext';
import toast from 'react-hot-toast';
import { authErrorText } from '../lib/authErrors';
import { applySeo } from '../lib/seo';
import { authRedirectTarget } from '../lib/safeNext';
import { takePendingIntent } from '../lib/universalCreate/pendingIntent';
import { LimitedModeNotice } from '../components/LimitedModeBanner';

export default function Login() {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    return applySeo({
      title: 'Login — NowOpen Africa',
      description: 'Sign in to manage your NowOpen Africa business listing, studio and dashboard.',
      path: '/login',
      robots: 'noindex, nofollow',
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      await signIn(identifier, password);
      toast.success('Welcome back!');
      /*
       * Two ways to arrive here, and both have to work.
       *
       * ProtectedRoute redirects with `state.from`. But a link — "Sign in to
       * claim" on a business profile — cannot carry router state through a
       * plain href, so it passes ?next=. That parameter was being ignored, so
       * anyone signing in to claim a business was returned to the home page
       * instead of the profile they were claiming: the highest-intent moment in
       * the funnel, dropped silently.
       *
       * ?next= is only honoured for same-site paths. Accepting an absolute URL
       * would make this an open redirect — a sign-in page that forwards to
       * wherever an attacker's link says is a credible phishing hop.
       */
      /*
       * A creation the person started before we interrupted them to sign in.
       *
       * Passed as the FALLBACK, not ahead of ?next=: somebody who clicked a
       * specific "sign in to claim this business" link meant that link, and a
       * remembered intent from earlier must not hijack it.
       */
      const pending = takePendingIntent();
      const target = authRedirectTarget(
        location.search,
        location.state as { from?: { pathname?: string; search?: string } } | null,
        pending?.destination ?? '/',
      );
      navigate(target, { replace: true });
    } catch (error: any) {
      console.error('Login error:', error);
      toast.error(authErrorText(error, 'login'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 to-indigo-50 dark:from-gray-900 dark:to-gray-900 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8 bg-white dark:bg-gray-800 p-8 rounded-xl shadow-lg">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Sign in to your account</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Or{' '}
            <Link to="/register" className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-500">
              create a new account
            </Link>
          </p>
        </div>

        <LimitedModeNotice action="Signing in" />
        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="space-y-4">
            <div>
              <label htmlFor="identifier" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                Email or phone number
              </label>
              <div className="mt-1 relative">
                <input
                  id="identifier"
                  name="identifier"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="appearance-none block w-full px-3 py-2 pl-10 border border-gray-300 dark:border-gray-600 rounded-lg placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  placeholder="you@email.com or +234 801 234 5678"
                />
                <AtSign className="absolute left-3 top-2.5 h-5 w-5 text-gray-400" />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="mt-1 relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="appearance-none block w-full px-3 py-2 pl-10 pr-10 border border-gray-300 dark:border-gray-600 rounded-lg placeholder-gray-400 focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                  placeholder="Enter your password"
                />
                <Lock className="absolute left-3 top-2.5 h-5 w-5 text-gray-400" />
                <PasswordToggle shown={showPassword} onToggle={() => setShowPassword(!showPassword)} />
              </div>
            </div>
          </div>

          <div>
            <button
              type="submit"
              disabled={loading}
              className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-lg text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
