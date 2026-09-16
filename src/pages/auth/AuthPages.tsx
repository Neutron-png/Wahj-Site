import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { post, get } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { Button, Card, CardContent, Field, Input, Badge, LoadingBlock } from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { usePageTitle } from '../../hooks/usePageTitle';
import { Wordmark } from '../../components/Wordmark';

function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <Wordmark className="mb-8" />
      <Card className="w-full max-w-sm">
        <CardContent className="pt-6">
          <h1 className="text-lg font-semibold">{title}</h1>
          {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
          {!isSupabaseConfigured && (
            <div className="mt-4 rounded-sm border border-dashed border-warm/60 bg-warm/5 p-3 text-xs leading-relaxed text-warm" role="alert">
              <p className="font-mono uppercase tracking-widest">Preview mode</p>
              <p className="mt-1 text-ink2">
                Supabase is not configured, so sign-in and data are disabled. Add your project URL and publishable key to{' '}
                <code className="font-mono">.env.local</code>, and the server secrets to <code className="font-mono">.dev.vars</code> — see{' '}
                <code className="font-mono">docs/supabase-setup.md</code>.
              </p>
            </div>
          )}
          <div className="mt-6">{children}</div>
        </CardContent>
      </Card>
      <p className="mt-6 text-xs text-muted-foreground">
        <Link className="link" to="/">
          ← Back to website
        </Link>
      </p>
    </div>
  );
}

export function LoginPage() {
  usePageTitle('Employee Login');
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = (location.state as { from?: string } | null)?.from ?? '/app';

  if (loading) return <LoadingBlock />;
  if (session) return <Navigate to={from} replace />;

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email')).trim().toLowerCase();
    const password = String(data.get('password'));
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) {
      setError(
        err.message.includes('Invalid login')
          ? 'Invalid email or password.'
          : err.message.includes('not confirmed')
            ? 'Please verify your email address first — check your inbox for the verification link.'
            : err.message,
      );
      // sejjel el mu7awela el fa4ala (el audit trail by-t-sajjel 3and el server)
      void post('/api/auth/login-event', { event: 'failed', email }).catch(() => undefined);
      setBusy(false);
      return;
    }
    try {
      await post('/api/auth/login-event', { event: 'login', email });
    } catch { /* me4 fatal */ }
    toast({ title: 'Welcome back', variant: 'success' });
    navigate(from, { replace: true });
  };

  return (
    <Shell title="Employee Login" subtitle="Use your company credentials (you@wahj.studio).">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Work Email" required>
          <Input name="email" type="email" autoComplete="email" required placeholder="you@wahj.studio" />
        </Field>
        <Field label="Password" required>
          <Input name="password" type="password" autoComplete="current-password" required minLength={8} />
        </Field>
        {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">{error}</p>}
        <Button type="submit" className="w-full" loading={busy}>
          Sign In
        </Button>
        <div className="flex justify-between text-xs text-muted-foreground">
          <Link className="link" to="/forgot-password">
            Forgot password?
          </Link>
          <Link className="link" to="/setup">
            First-time setup
          </Link>
        </div>
      </form>
    </Shell>
  );
}

export function ForgotPasswordPage() {
  usePageTitle('Reset Password');
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const email = String(new FormData(e.currentTarget).get('email')).trim().toLowerCase();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) {
      toast({ title: 'Could not send reset email', description: error.message, variant: 'error' });
      return;
    }
    setSent(true);
  };

  return (
    <Shell title="Forgot Password" subtitle="We'll email you a secure reset link.">
      {sent ? (
        <p className="text-sm text-muted-foreground">
          If an account exists for that address, a reset link is on its way. Check your inbox (and spam folder).
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Work Email" required>
            <Input name="email" type="email" required autoComplete="email" />
          </Field>
          <Button type="submit" className="w-full" loading={busy}>
            Send Reset Link
          </Button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPasswordPage() {
  usePageTitle('Set New Password');
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    // el reset link fih code/PKCE el supabase-js by-exchange-ho 3and el load.
    supabase.auth.getSession().then(({ data }) => {
      setHasSession(!!data.session);
      setSessionChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setHasSession(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // law gehna m3a ?code= bas lesa ma-fe4ash session, ne7awel nel-exchange-ha bel-3alani
  useEffect(() => {
    const code = searchParams.get('code');
    if (code && !hasSession) {
      supabase.auth
        .exchangeCodeForSession(code)
        .then(({ data }) => setHasSession(!!data.session))
        .catch(() => setError('This reset link is invalid or has expired. Request a new one.'));
    }
  }, [searchParams, hasSession]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const password = String(data.get('password'));
    const confirm = String(data.get('confirm'));
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(err.message);
      return;
    }
    void post('/api/auth/login-event', { event: 'password_reset' }).catch(() => undefined);
    toast({ title: 'Password updated', description: 'Sign in with your new password.', variant: 'success' });
    navigate('/login', { replace: true });
  };

  if (!sessionChecked) return <LoadingBlock />;

  return (
    <Shell title="Set a New Password" subtitle="Minimum 12 characters.">
      {!hasSession && !searchParams.get('code') ? (
        <div className="space-y-3 text-sm text-muted-foreground">
          <p>This page requires a valid reset link from your email.</p>
          <Link to="/forgot-password" className="link">
            Request a new reset link →
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="New Password" required hint="12+ characters.">
            <Input name="password" type="password" required minLength={12} autoComplete="new-password" />
          </Field>
          <Field label="Confirm Password" required>
            <Input name="confirm" type="password" required minLength={12} autoComplete="new-password" />
          </Field>
          {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">{error}</p>}
          <Button type="submit" className="w-full" loading={busy}>
            Update Password
          </Button>
        </form>
      )}
    </Shell>
  );
}

/** bootstrap lel awal admin: el Super Admin by-t-claim wa7ed el workspace lesa ma-t-claime4. */
export function SetupPage() {
  usePageTitle('First Admin Setup');
  const { session, me } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [alreadyBootstrapped, setAlreadyBootstrapped] = useState<boolean | null>(null);

  useEffect(() => {
    get<{ bootstrapped: boolean }>('/api/bootstrap/status')
      .then((d) => setAlreadyBootstrapped(d.bootstrapped))
      .catch(() => setAlreadyBootstrapped(null));
  }, []);

  const claim = async () => {
    if (!session?.user) return;
    setBusy(true);
    try {
      await post('/api/bootstrap/claim', { userId: session.user.id });
      toast({ title: 'Super Admin granted', description: 'Complete your profile to continue.', variant: 'success' });
      navigate('/app', { replace: true });
    } catch (err) {
      toast({ title: 'Setup failed', description: err instanceof Error ? err.message : 'Unknown error', variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  if (alreadyBootstrapped === true) {
    return (
      <Shell title="Setup Complete" subtitle="An administrator already exists for this workspace.">
        <p className="text-sm text-muted-foreground">
          For security, first-admin setup is permanently disabled once an admin exists. Additional admins are granted through the Roles & Permissions screen.
        </p>
        <Link to="/login">
          <Button className="mt-4 w-full" variant="outline">
            Go to Login
          </Button>
        </Link>
      </Shell>
    );
  }
  if (!session) {
    return (
      <Shell title="First Admin Setup" subtitle="Sign up first, verify your email, then claim admin.">
        <ol className="list-inside list-decimal space-y-2 text-sm text-muted-foreground">
          <li>
            <Link className="link" to="/login">Sign in</Link> — if you have no account, ask the deployment owner to invite you, or sign up via the login screen after email signup is enabled.
          </li>
          <li>Verify your email address.</li>
          <li>Return here and claim the Super Admin role.</li>
        </ol>
      </Shell>
    );
  }
  if (!session.user.email_confirmed_at && !me) {
    return (
      <Shell title="Verify your email first">
        <p className="text-sm text-muted-foreground">Check your inbox and click the verification link, then reload this page.</p>
      </Shell>
    );
  }
  return (
    <Shell title="Claim Super Admin" subtitle="This is available only while the workspace has no administrator.">
      <p className="text-sm text-muted-foreground">
        You are signed in as <span className="font-medium text-foreground">{session.user.email}</span>. Claiming makes this account the first Super Admin. This action is audit-logged and cannot be repeated.
      </p>
      <Button className="mt-5 w-full" variant="accent" onClick={claim} loading={busy} disabled={alreadyBootstrapped === null}>
        <Badge variant="accent">Step 1 of 1</Badge> Claim Admin Access
      </Button>
    </Shell>
  );
}
