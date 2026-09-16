import { useState } from 'react';
import { ExternalLink, Mail, Copy, Users, Shield, Check } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { get } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { usePageTitle } from '../../hooks/usePageTitle';
import { useToast } from '../../hooks/useToast';
import { Button, Card, CardContent, CardHeader, CardTitle, EmptyState, LoadingBlock } from '../../components/ui';

const PURELYMAIL_LOGIN = 'https://purelymail.com/user/login';
const PURELYMAIL_HOME = 'https://purelymail.com';

export default function WebmailPage() {
  usePageTitle('Webmail');
  const { me } = useAuth();
  const { toast } = useToast();
  const canSeeTeam = me?.permissions.includes('employees.view') ?? false;

  const email = me?.profile.email ?? '';
  const isCompanyMail = !/@(gmail|yahoo|hotmail|outlook|icloud)\./i.test(email);

  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      toast({ title: 'Could not copy', variant: 'error' });
    }
  };

  const teamQuery = useQuery({
    queryKey: ['webmail-team'],
    queryFn: () => get<{ items: { id: string; employee_code: string; job_title: string | null; status: string; profile: { email: string; full_name: string; avatar_url: string | null }; departments: { name: string } | null }[] }>('/api/employees?perPage=100&includeDisabled=false'),
    enabled: canSeeTeam,
  });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <Mail size={18} className="text-warm" /> Webmail
        </h1>
        <p className="text-xs text-muted-foreground">Company email — powered by Purelymail.</p>
      </div>

      {/* el mailbox bta3ek */}
      <Card>
        <CardHeader>
          <CardTitle>Your Mailbox</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-mono text-sm">{email || '—'}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {isCompanyMail ? 'Company mailbox' : 'Personal email on file — ask an administrator to issue your company address'}
              </p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Copy email address" onClick={() => copy(email)}>
              {copied === email ? <Check size={14} className="text-success" /> : <Copy size={14} />}
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <a href={PURELYMAIL_LOGIN} target="_blank" rel="noopener noreferrer">
              <Button variant="accent">
                <ExternalLink size={15} /> Open Webmail
              </Button>
            </a>
            <a href={`mailto:${email}`}>
              <Button variant="outline">Compose via mail app</Button>
            </a>
          </div>

          <div className="rounded-sm border border-dashed border-[var(--line-hi)] bg-secondary/40 p-3 text-xs leading-relaxed text-muted-foreground">
            <p className="flex items-center gap-1.5 font-mono uppercase tracking-widest text-ink3">
              <Shield size={12} /> Why a new tab?
            </p>
            <p className="mt-1">
              Purelymail blocks third-party embedding (<code className="font-mono">X-Frame-Options</code>) to protect your
              login from clickjacking — so your inbox opens securely in its own tab. Sign in with your company email
              address and the password from your welcome mail.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* el setup guide */}
      <Card>
        <CardHeader>
          <CardTitle>Connect a Mail App (optional)</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Prefer Outlook, Apple Mail or Thunderbird? Add your mailbox with Purelymail's IMAP/SMTP settings — they publish
            the exact server names, ports and encryption in their{' '}
            <a className="link" href={PURELYMAIL_HOME} target="_blank" rel="noopener noreferrer">
              setup guide
            </a>
            . Your password there is your Purelymail mailbox password (separate from this platform's sign-in).
          </p>
        </CardContent>
      </Card>

      {/* el mailboxes bta3et el team (el admins / el HR) */}
      {canSeeTeam && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users size={14} /> Team Mailboxes
            </CardTitle>
          </CardHeader>
          <CardContent>
            {teamQuery.isLoading ? (
              <LoadingBlock />
            ) : (teamQuery.data?.items.length ?? 0) === 0 ? (
              <EmptyState title="No employees yet" description="Team mailboxes appear here as you add employees." />
            ) : (
              <div className="space-y-1.5">
                {(teamQuery.data?.items ?? []).map((e) => (
                  <div key={e.id} className="flex items-center gap-3 rounded-sm border border-[var(--line-2)] px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{e.profile?.full_name}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">{e.profile?.email}</p>
                    </div>
                    {e.job_title && <span className="hidden text-[11px] text-muted-foreground sm:block">{e.job_title}</span>}
                    <a href={`mailto:${e.profile?.email}`} aria-label={`Email ${e.profile?.full_name}`} className="text-muted-foreground hover:text-foreground">
                      <Mail size={14} />
                    </a>
                    <Button size="icon" variant="ghost" aria-label="Copy address" onClick={() => copy(e.profile?.email ?? '')}>
                      {copied === e.profile?.email ? <Check size={13} className="text-success" /> : <Copy size={13} />}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

