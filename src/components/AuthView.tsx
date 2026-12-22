import { useId, useState, type FormEvent } from 'react';
import { AlertCircle, Check, Eye, EyeOff } from 'lucide-react';
import { ApiError, api } from '../api';
import type { Theme } from '../hooks/useTheme';
import type { User } from '../types';
import { ThemeToggle } from './ThemeToggle';

export type AuthMode = 'login' | 'signup';

interface AuthViewProps {
  mode: AuthMode;
  onModeChange: (mode: AuthMode) => void;
  onAuthenticated: (user: User) => void;
  theme: Theme;
  onToggleTheme: () => void;
}

interface FieldErrors {
  email?: string;
  password?: string;
  form?: string;
}

export function AuthView({
  mode,
  onModeChange,
  onAuthenticated,
  theme,
  onToggleTheme,
}: AuthViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const headingId = useId();
  const emailId = useId();
  const emailErrorId = useId();
  const passwordId = useId();
  const passwordErrorId = useId();
  const passwordHintId = useId();

  const isSignup = mode === 'signup';

  const switchMode = (nextMode: AuthMode) => {
    setErrors({});
    onModeChange(nextMode);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: FieldErrors = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      nextErrors.email = 'Email or username is required.';
    }
    if (!password) {
      nextErrors.password = 'Password is required.';
    } else if (isSignup && password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }

    if (nextErrors.email || nextErrors.password) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      const response = isSignup
        ? await api.signup(trimmedEmail, password)
        : await api.login(trimmedEmail, password);
      onAuthenticated(response.user);
    } catch (err) {
      if (err instanceof ApiError) {
        const mapped: FieldErrors = {};
        if (err.details.length > 0) {
          for (const detail of err.details) {
            if (detail.field === 'email') mapped.email = detail.message;
            else if (detail.field === 'password') mapped.password = detail.message;
          }
        }
        if (!mapped.email && !mapped.password) {
          mapped.form = err.message;
        } else if (err.code === 'account_exists') {
          mapped.form = err.message;
        }
        setErrors(mapped);
      } else {
        setErrors({
          form: 'Unable to reach the server. Please check your connection and try again.',
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const passwordDescribedBy = [
    errors.password ? passwordErrorId : null,
    isSignup ? passwordHintId : null,
  ]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <div className="brand-mark">
          <span className="brand-icon" aria-hidden="true">
            <Check size={17} strokeWidth={3} />
          </span>
          <span>Checkline</span>
        </div>
        <ThemeToggle theme={theme} onToggle={onToggleTheme} />
      </header>

      <main className="auth-main" id="main-content">
        <section className="auth-card" aria-labelledby={headingId}>
          <div className="auth-header">
            <h1 id={headingId}>
              {isSignup ? 'Create your account' : 'Sign in to Checkline'}
            </h1>
            <p className="auth-subtitle">
              {isSignup
                ? 'Keep your private lists synced across every device.'
                : 'Log in to view and manage your personal to-do lists.'}
            </p>
          </div>

          <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
            <button
              type="button"
              role="tab"
              aria-selected={!isSignup}
              className="auth-tab"
              onClick={() => switchMode('login')}
            >
              Log in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignup}
              className="auth-tab"
              onClick={() => switchMode('signup')}
            >
              Sign up
            </button>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            {errors.form && (
              <div className="alert-banner" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{errors.form}</span>
              </div>
            )}

            <div className="form-field">
              <label htmlFor={emailId}>
                Email or username <span aria-hidden="true">*</span>
              </label>
              <input
                id={emailId}
                name="email"
                type="text"
                className="input"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (errors.email || errors.form) {
                    setErrors((prev) => ({ ...prev, email: undefined, form: undefined }));
                  }
                }}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.email)}
                aria-describedby={errors.email ? emailErrorId : undefined}
                placeholder="you@example.com or alex"
              />
              {errors.email && (
                <p id={emailErrorId} className="field-error" role="alert">
                  {errors.email}
                </p>
              )}
            </div>

            <div className="form-field password-field">
              <label htmlFor={passwordId}>
                Password <span aria-hidden="true">*</span>
              </label>
              <input
                id={passwordId}
                name="password"
                type={showPassword ? 'text' : 'password'}
                className="input"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errors.password || errors.form) {
                    setErrors((prev) => ({ ...prev, password: undefined, form: undefined }));
                  }
                }}
                required
                aria-required="true"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={passwordDescribedBy}
                placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide' : 'Show'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
              </button>
              {isSignup && !errors.password && (
                <p id={passwordHintId} className="field-hint">
                  Use at least 8 characters.
                </p>
              )}
              {errors.password && (
                <p id={passwordErrorId} className="field-error" role="alert">
                  {errors.password}
                </p>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary auth-submit"
              disabled={submitting}
            >
              {submitting
                ? isSignup
                  ? 'Creating account…'
                  : 'Signing in…'
                : isSignup
                  ? 'Create account'
                  : 'Log in'}
            </button>
          </form>

          <p className="auth-switch">
            {isSignup ? 'Already have an account?' : 'New to Checkline?'}{' '}
            <button
              type="button"
              className="link-btn"
              onClick={() => switchMode(isSignup ? 'login' : 'signup')}
            >
              {isSignup ? 'Log in' : 'Sign up'}
            </button>
          </p>
        </section>
      </main>
    </div>
  );
}
