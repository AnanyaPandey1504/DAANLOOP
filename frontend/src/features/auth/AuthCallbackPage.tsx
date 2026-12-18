import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { finishCognitoSignIn } from '@/lib/cognito';
import { storeSession } from '@/lib/auth';
import { PortalShell } from '@/components/shared/PortalShell';

// React can mount the callback twice in development. Deduplicate only per callback query string.
let pendingCallback: { query: string; promise: ReturnType<typeof finishCognitoSignIn> } | undefined;

export function AuthCallbackPage() {
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const client = useQueryClient();
  useEffect(() => {
    let active = true;
    const query = window.location.search;
    if (!pendingCallback || pendingCallback.query !== query) {
      pendingCallback = { query, promise: finishCognitoSignIn() };
    }
    void pendingCallback.promise.then((session) => {
      pendingCallback = undefined;
      if (active) {
        client.clear();
        storeSession({ ...session, authMode: 'cognito' });
        navigate('/' + session.role.toLowerCase(), { replace: true });
      }
    }).catch((err: unknown) => {
      pendingCallback = undefined;
      if (active) {
        const reason = err instanceof Error && err.message.includes('active Blanket Run role')
          ? err.message
          : 'Sign-in could not be completed. Start a new sign-in.';
        setError(reason);
      }
    });
    return () => { active = false; };
  }, [navigate, client]);
  return <PortalShell section="Sign in"><div className="portal-panel mx-auto max-w-xl space-y-3">
    <h1 className="portal-title">Completing sign-in</h1>
    {error ? <><p role="alert" className="portal-error">{error}</p><Link to="/login" className="font-semibold text-verified underline">Back to sign-in</Link></> : <p role="status">Checking your account…</p>}
  </div></PortalShell>;
}
