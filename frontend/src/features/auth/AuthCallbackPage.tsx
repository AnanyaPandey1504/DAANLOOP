import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { finishCognitoSignIn } from '@/lib/cognito';
import { storeSession } from '@/lib/auth';
import { PortalShell } from '@/components/shared/PortalShell';

// React can mount the callback twice in development. Exchange its one-use code only once.
let completion: ReturnType<typeof finishCognitoSignIn> | undefined;
export function AuthCallbackPage() {
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const client = useQueryClient();
  useEffect(() => {
    let active = true;
    completion ??= finishCognitoSignIn();
    void completion.then((session) => {
      if (active) {
        client.clear();
        storeSession({ ...session, authMode: 'cognito' });
        navigate('/' + session.role.toLowerCase(), { replace: true });
      }
    }).catch(() => { if (active) setError('Sign-in could not be completed. Start a new sign-in.'); });
    return () => { active = false; };
  }, [navigate, client]);
  return <PortalShell section="Sign in"><div className="portal-panel mx-auto max-w-xl space-y-3">
    <h1 className="portal-title">Completing sign-in</h1>
    {error ? <><p role="alert" className="portal-error">{error}</p><Link to="/login" className="font-semibold text-verified underline">Back to sign-in</Link></> : <p role="status">Checking your account…</p>}
  </div></PortalShell>;
}
