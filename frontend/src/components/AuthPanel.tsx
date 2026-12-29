import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api.ts';
import type { User } from '../types.ts';

interface AuthPanelProps {
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('shopper@quickbasket.local');
  const [password, setPassword] = useState('Shopper@123');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res =
        mode === 'login'
          ? await api.login(email, password)
          : await api.register(email, password, fullName);
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPassword: string) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPassword);
    setError(null);
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-badge">10 MIN</span>
          <div>
            <h1>QuickBasket</h1>
            <div className="brand-sub">Dark-Store Grocery & Smart Substitution Engine</div>
          </div>
        </div>

        <div className="auth-tabs">
          <button
            type="button"
            className={`btn ${mode === 'login' ? 'btn-primary' : ''}`}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`btn ${mode === 'register' ? 'btn-primary' : ''}`}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
          >
            Register Shopper
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div className="form-field">
              <label htmlFor="fullName">Full Name</label>
              <input
                id="fullName"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                minLength={2}
                placeholder="Maya Singh"
              />
            </div>
          )}

          <div className="form-field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              placeholder="shopper@quickbasket.local"
            />
          </div>

          <div className="form-field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === 'register' ? 8 : 1}
              placeholder="Minimum 8 characters"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%' }}
            disabled={submitting}
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : 'Create Shopper Account'}
          </button>
        </form>

        <div className="demo-box">
          <p>Quick-fill seeded Sprint 1 demo roles:</p>
          <div className="demo-grid">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fillDemo('shopper@quickbasket.local', 'Shopper@123')}
            >
              Shopper
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fillDemo('picker@quickbasket.local', 'Picker@123')}
            >
              Picker
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => fillDemo('admin@quickbasket.local', 'Admin@123')}
            >
              Admin
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
