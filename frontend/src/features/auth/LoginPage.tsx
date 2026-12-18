import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { authProvider, isDemoAuthEnabled } from '@/lib/auth-provider';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  const roleHint = searchParams.get('role');
  const demoEnabled = isDemoAuthEnabled();

  const handleDemoNgoLogin = () => {
    setError(null);
    try {
      if (!authProvider.loginDemoNgo) {
        throw new Error('Demo login is not available.');
      }
      authProvider.loginDemoNgo();
      navigate('/ngo', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session.');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f4f7fb] px-4 py-12">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="space-y-2 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Staff &amp; NGO Sign In</h1>
          <p className="text-sm text-slate-600">
            {roleHint === 'ngo'
              ? 'Sign in to access the Partner NGO Portal.'
              : 'Amazon Cognito authentication for Volunteers, Partner NGOs, and Campus Administrators.'}
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {demoEnabled ? (
          <div className="space-y-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-800">
              Local Development Mode
            </p>
            <p className="text-sm text-amber-900">
              Demo authentication is enabled locally. No AWS Cognito credentials are required.
            </p>
            <Button
              variant="primary"
              className="w-full"
              onClick={handleDemoNgoLogin}
            >
              Continue as Demo NGO
            </Button>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-600">
            Amazon Cognito Hosted UI sign-in will be enabled here once User Pool configuration is connected.
          </div>
        )}

        <div className="text-center">
          <Link to="/" className="text-sm font-medium text-sky-700 hover:text-sky-800">
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
