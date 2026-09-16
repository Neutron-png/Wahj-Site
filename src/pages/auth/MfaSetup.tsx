import { useEffect, useState } from 'react';
import type { Factor } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/AuthContext';
import { usePageTitle } from '../../hooks/usePageTitle';
import { Badge, Button, Card, CardContent, Field, Input } from '../../components/ui';
import { Wordmark } from '../../components/Wordmark';

/**
 * Gate bta3 el MFA enrollment / challenge.
 *
 * El roles el 2emtiyazeya (super_admin, ceo, hr_manager, finance_manager) el worker
 * by-rafod-ha bel 403 MFA_REQUIRED le7ad ma el session bta3hom te-wesel AAL2. El screen
 * dah by-tekallem Supabase Auth 3ala tool (el worker ma-d5al4 fel 7aga dee):
 *   - lesa ma-fe4 factor → TOTP enrollment (secret + verify)
 *   - el factor mawgood → challenge & verify
 * Ba3d el verification el na7a7a el session by-t-3adda refresh (el token by-7amel
 * aal2) w el app by-load 3ady.
 */
export default function MfaSetupPage() {
  usePageTitle('Two-Factor Authentication');
  const { refreshMe, signOut } = useAuth();
  const [phase, setPhase] = useState<'loading' | 'enroll' | 'challenge'>('loading');
  const [factorId, setFactorId] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const { data, error: err } = await supabase.auth.mfa.listFactors();
      if (err) {
        setError(err.message);
        setPhase('challenge');
        return;
      }
      const totp = (data?.all ?? []).find((f: Factor) => f.status === 'verified' || f.factor_type === 'totp');
      if (totp) {
        setFactorId(totp.id);
        setPhase('challenge'); // enroll 5alas men 2abl — verify 3ashan nerfa3 el session lel AAL2
      } else {
        setPhase('enroll');
      }
    })();
  }, []);

  const startEnrollment = async () => {
    setBusy(true);
    setError(null);
    try {
      const { data, error: err } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'WAHJ Portal',
      });
      if (err) throw err;
      setFactorId(data.id);
      if (data.totp) {
        setQr(data.totp.qr_code ?? null);
        setSecret(data.totp.secret ?? null);
      }
      setPhase('enroll'); // bet-fdal 3ala enroll le7ad ma el verify ta7t ye5los
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enrollment failed.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!factorId || code.trim().length < 6) return;
    setBusy(true);
    setError(null);
    try {
      // challengeAndVerify: رحلة واحدة — أضمن طريقة عند GoTrue، وبتعمل
      // challenge+verify بنفس الـ IP في نفس اللحظة (الـ mismatch مستحيل)
      const { error: vErr } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
      if (vErr) throw vErr;
      // nerfa3 el session: bn-refresh w bn-verify en el token el gedid be-wasel
      // aal2 fe3lan — GoTrue ahyanan by-ta5ood moment y-nashr el aal, fa bn-3eed
      // el refresh bel retry el s8eir 3ashan el gate may-t3ale2sh
      for (let attempt = 0; attempt < 5; attempt++) {
        await supabase.auth.refreshSession();
        const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal?.currentLevel === 'aal2') break;
        await new Promise((r) => setTimeout(r, 400));
      }
      await refreshMe();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed. Check the code and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <Wordmark className="mb-8" />
      <Card className="w-full max-w-md">
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold">Two-Factor Authentication</h1>
            <Badge variant="accent">Required</Badge>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Your role carries elevated privileges — the system refuses access until a TOTP authenticator is enrolled and verified.
          </p>

          {error && <p className="mt-4 rounded-[3px] bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">{error}</p>}

          {phase === 'loading' && <p className="mt-6 text-sm text-muted-foreground">Checking authenticators…</p>}

          {phase === 'enroll' && !secret && (
            <div className="mt-6 space-y-4">
              <ol className="list-inside list-decimal space-y-1.5 text-sm text-muted-foreground">
                <li>Install Google Authenticator / Authy / 1Password.</li>
                <li>Click start — you'll get a secret key.</li>
                <li>Add it, then enter the 6-digit code here.</li>
              </ol>
              <Button variant="accent" className="w-full" onClick={startEnrollment} loading={busy}>
                Start Enrollment
              </Button>
            </div>
          )}

          {phase === 'enroll' && secret && (
            <form onSubmit={verify} className="mt-6 space-y-4">
              {qr && (
                <div className="grid place-items-center rounded-[3px] border border-[var(--line)] bg-white p-3" style={{ width: 200, margin: '0 auto' }}>
                  <img src={qr} alt="TOTP QR code" width={170} height={170} />
                </div>
              )}
              <Field label="Or enter this secret manually" hint="Type-sensitive — keep spaces as shown">
                <Input readOnly value={secret!.replace(/(.{4})/g, '$1 ').trim()} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
              </Field>
              <Field label="6-digit code from your authenticator" required>
                <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={8} placeholder="000000" autoFocus />
              </Field>
              <Button type="submit" variant="accent" className="w-full" loading={busy} disabled={code.trim().length < 6}>
                Verify & Continue
              </Button>
            </form>
          )}

          {phase === 'challenge' && (
            <form onSubmit={verify} className="mt-6 space-y-4">
              <Field label="Enter the 6-digit code from your authenticator" required>
                <Input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={8} placeholder="000000" autoFocus />
              </Field>
              <Button type="submit" variant="accent" className="w-full" loading={busy} disabled={code.trim().length < 6}>
                Verify & Continue
              </Button>
            </form>
          )}

          <div className="mt-6 border-t border-[var(--line-2)] pt-4">
            <button onClick={() => void signOut()} className="text-xs text-muted-foreground transition-colors hover:text-foreground">
              ← Sign out instead
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
