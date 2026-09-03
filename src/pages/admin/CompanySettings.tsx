import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get, put } from '../../lib/api';
import { useAuth } from '../../hooks/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Button, Card, CardContent, CardHeader, CardTitle, ErrorState, Field, Input, LoadingBlock, Switch } from '../../components/ui';
import { usePageTitle } from '../../hooks/usePageTitle';

type Settings = {
  company_name: string;
  logo_url: string | null;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  working_days: number[];
  work_start_time: string;
  work_end_time: string;
  late_grace_minutes: number;
  leave_year_start_month: number;
  notification_settings: { email_enabled: boolean; in_app_enabled: boolean };
  google_calendar_enabled: boolean;
  updated_by_profile: { full_name: string } | null;
  updated_at: string;
};

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function CompanySettingsPage() {
  usePageTitle('Company Settings');
  const { hasPermission, refreshMe } = useAuth();
  const qc = useQueryClient();
  const { toast } = useToast();
  const canEdit = hasPermission('settings.update');
  const [busy, setBusy] = useState(false);
  const [workingDays, setWorkingDays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [emailEnabled, setEmailEnabled] = useState(false);
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['settings'], queryFn: () => get<Settings>('/api/settings') });

  useEffect(() => {
    if (data) {
      setWorkingDays(data.working_days ?? []);
      setEmailEnabled(data.notification_settings?.email_enabled ?? false);
      setInAppEnabled(data.notification_settings?.in_app_enabled ?? true);
      setGoogleEnabled(data.google_calendar_enabled);
    }
  }, [data]);

  if (isLoading) return <LoadingBlock />;
  if (error) return <ErrorState message={error instanceof Error ? error.message : 'Failed to load settings.'} onRetry={() => void refetch()} />;
  if (!data) return null;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    const f = new FormData(e.currentTarget);
    try {
      await put('/api/settings', {
        companyName: String(f.get('companyName')),
        logoUrl: String(f.get('logoUrl')) || null,
        website: String(f.get('website')) || null,
        email: String(f.get('email')) || null,
        phone: String(f.get('phone')) || null,
        address: String(f.get('address')) || null,
        timezone: String(f.get('timezone')),
        currency: String(f.get('currency')).toUpperCase().slice(0, 3),
        workingDays,
        workStartTime: String(f.get('workStartTime')),
        workEndTime: String(f.get('workEndTime')),
        lateGraceMinutes: Number(f.get('lateGraceMinutes')) || 0,
        leaveYearStartMonth: Number(f.get('leaveYearStartMonth')) || 1,
        notificationSettings: { email_enabled: emailEnabled, in_app_enabled: inAppEnabled },
        googleCalendarEnabled: googleEnabled,
      });
      toast({ title: 'Settings saved', description: 'Changes were recorded in the audit log.', variant: 'success' });
      void qc.invalidateQueries({ queryKey: ['settings'] });
      await refreshMe();
    } catch (err) {
      toast({ title: 'Save failed', description: err instanceof Error ? err.message : undefined, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Company Settings</h1>
        <p className="text-xs text-muted-foreground">
          Last updated {new Date(data.updated_at).toLocaleString()} {data.updated_by_profile ? `by ${data.updated_by_profile.full_name}` : ''}
        </p>
      </div>

      <Card>
        <CardHeader><CardTitle>Company Profile</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Company Name" required><Input name="companyName" required maxLength={120} defaultValue={data.company_name} disabled={!canEdit} /></Field>
          <Field label="Logo URL"><Input name="logoUrl" type="url" defaultValue={data.logo_url ?? ''} disabled={!canEdit} /></Field>
          <Field label="Website"><Input name="website" type="url" defaultValue={data.website ?? ''} disabled={!canEdit} /></Field>
          <Field label="Company Email"><Input name="email" type="email" defaultValue={data.email ?? ''} disabled={!canEdit} /></Field>
          <Field label="Phone"><Input name="phone" maxLength={40} defaultValue={data.phone ?? ''} disabled={!canEdit} /></Field>
          <Field label="Address"><Input name="address" maxLength={500} defaultValue={data.address ?? ''} disabled={!canEdit} /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Working Time</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Timezone" hint="IANA timezone used for attendance"><Input name="timezone" defaultValue={data.timezone} disabled={!canEdit} /></Field>
            <Field label="Currency" hint="ISO 4217 code"><Input name="currency" defaultValue={data.currency} maxLength={3} disabled={!canEdit} /></Field>
            <Field label="Work Start"><Input name="workStartTime" type="time" defaultValue={data.work_start_time} disabled={!canEdit} /></Field>
            <Field label="Work End"><Input name="workEndTime" type="time" defaultValue={data.work_end_time} disabled={!canEdit} /></Field>
            <Field label="Late Grace (minutes)"><Input name="lateGraceMinutes" type="number" min={0} max={120} defaultValue={data.late_grace_minutes} disabled={!canEdit} /></Field>
            <Field label="Leave Year Starts (month)"><Input name="leaveYearStartMonth" type="number" min={1} max={12} defaultValue={data.leave_year_start_month} disabled={!canEdit} /></Field>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium text-muted-foreground">Working Days</p>
            <div className="flex flex-wrap gap-2">
              {DAY_NAMES.map((d, i) => (
                <label key={d} className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs ${workingDays.includes(i) ? 'border-accent bg-accent/10' : 'opacity-60'}`}>
                  <input type="checkbox" className="sr-only" checked={workingDays.includes(i)} disabled={!canEdit} onChange={() => setWorkingDays((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]))} />
                  {d.slice(0, 3)}
                </label>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Notifications & Integrations</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <span className="flex items-center justify-between text-sm">
            <span>In-app notifications</span>
            <Switch checked={inAppEnabled} onChange={setInAppEnabled} label="In-app notifications" />
          </span>
          <span className="flex items-center justify-between text-sm">
            <span>Email notifications (requires Resend API key on the server)</span>
            <Switch checked={emailEnabled} onChange={setEmailEnabled} label="Email notifications" />
          </span>
          <span className="flex items-center justify-between text-sm">
            <span>Google Calendar integration available to employees</span>
            <Switch checked={googleEnabled} onChange={setGoogleEnabled} label="Google Calendar" />
          </span>
        </CardContent>
      </Card>

      {canEdit && (
        <div className="flex justify-end">
          <Button type="submit" loading={busy}>Save Settings</Button>
        </div>
      )}
    </form>
  );
}
