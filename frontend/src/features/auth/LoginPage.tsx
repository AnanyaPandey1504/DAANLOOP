import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { authProvider, isDemoAuthEnabled } from '@/lib/auth-provider';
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
  return (
    <PortalShell section="Sign in">
      <section className="portal-panel mx-auto max-w-xl space-y-5">
        <div>
          <h1 className="portal-title">Staff &amp; NGO sign in</h1>
          <p className="mt-2 text-pine-body">{isDemoAuthEnabled() ? 'Choose a demo role to use the local workspace.' : 'Cognito sign-in will appear here when the team connects the user pool.'}</p>
        </div>
        {isDemoAuthEnabled() && <ul className="grid gap-3">
          {choices.map(({ role, label, description }) => <li key={role} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-frost bg-snow p-3">
            <p className="text-sm text-pine-body">{description}</p>
            <Button variant={role === preferred ? 'pine' : 'secondary'} onClick={() => {
              client.clear();
              authProvider.loginDemo?.(role);
              navigate('/' + role.toLowerCase(), { replace: true });
            }}>Continue as Demo {label}</Button>
          </li>)}
        </ul>}
      </section>
    </PortalShell>
  );
}
