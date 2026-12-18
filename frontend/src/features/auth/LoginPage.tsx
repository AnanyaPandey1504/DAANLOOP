import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { authProvider, isDemoAuthEnabled } from '@/lib/auth-provider';
import { beginCognitoSignIn, cognitoConfigured } from '@/lib/cognito';
import type { StaffRole } from '@/lib/auth';
import { PortalShell } from '@/components/shared/PortalShell';
import { Button } from '@/components/ui/Button';

const choices: { role: StaffRole; label: string; description: string }[] = [
  { role: 'VOLUNTEER', label: 'Volunteer', description: 'Collect and verify donations.' },
  { role: 'NGO', label: 'NGO', description: 'Request clothes and confirm delivery.' },
  { role: 'ADMIN', label: 'Admin', description: 'Review requests and assign deliveries.' },
];

export function LoginPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [params] = useSearchParams();
  const preferred = params.get('role')?.toUpperCase();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return (
    <PortalShell section="Sign in">
      <section className="portal-panel mx-auto max-w-xl space-y-5">
        <div>
          <h1 className="portal-title">Staff &amp; NGO sign in</h1>
          <p className="mt-2 text-pine-body">{isDemoAuthEnabled() ? 'Sign in with your local account, or explore the workspace with a demo role.' : cognitoConfigured() ? 'Sign in with your campus staff or partner NGO account.' : 'Cognito sign-in requires the user pool configuration.'}</p>
        </div>
        {!isDemoAuthEnabled() && cognitoConfigured() && <Button variant="pine" className="w-full" disabled={pending} onClick={async () => {
          setPending(true);
          setError('');
          try { await beginCognitoSignIn(); }
          catch (error) { setError(error instanceof Error ? error.message : 'Sign-in failed.'); setPending(false); }
        }}>Continue to sign-in</Button>}
        {!isDemoAuthEnabled() && error && <p role="alert" className="portal-error">{error}</p>}
        {isDemoAuthEnabled() && <>
          <form className="space-y-3 border-b border-frost pb-5" onSubmit={async (event) => {
            event.preventDefault();
            setPending(true);
            setError('');
            try {
              const session = await authProvider.loginLocal?.(email, password);
              if (!session) throw new Error('Local sign-in is unavailable.');
              client.clear();
              navigate('/' + session.role.toLowerCase(), { replace: true });
            } catch (error) {
              setError(error instanceof Error ? error.message : 'Sign-in failed.');
            } finally {
              setPassword('');
              setPending(false);
            }
          }}>
            <label className="block text-sm font-semibold">Email<input className="portal-field mt-1" type="email" autoComplete="username" value={email} required onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="block text-sm font-semibold">Password<input className="portal-field mt-1" type="password" autoComplete="current-password" value={password} required onChange={(event) => setPassword(event.target.value)} /></label>
            {error && <p role="alert" className="portal-error">{error}</p>}
            <Button type="submit" variant="pine" className="w-full" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</Button>
          </form>
          <ul className="grid gap-3">
          {choices.map(({ role, label, description }) => <li key={role} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-frost bg-snow p-3">
            <p className="text-sm text-pine-body">{description}</p>
            <Button variant={role === preferred ? 'pine' : 'secondary'} onClick={() => {
              client.clear();
              authProvider.loginDemo?.(role);
              navigate('/' + role.toLowerCase(), { replace: true });
            }}>Continue as Demo {label}</Button>
          </li>)}
          </ul>
        </>}
      </section>
    </PortalShell>
  );
}
