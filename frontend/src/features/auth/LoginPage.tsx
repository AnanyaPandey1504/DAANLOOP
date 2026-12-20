import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { authProvider, isDemoAuthEnabled } from '@/lib/auth-provider';
import { storeSession } from '@/lib/auth';
import { cognitoConfigured, confirmPasswordReset, requestPasswordReset, respondToCognitoChallenge, signInWithPassword, type CognitoChallenge, type CognitoSignInResult } from '@/lib/cognito';
import { AuthLayout, RoleSelector, useAuthRole } from './AuthLayout';

type ResetStep = 'request' | 'confirm' | null;

function authenticationError(error: unknown) {
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  switch (name) {
    case 'NotAuthorizedException':
      if (message.includes('disabled')) {
        return 'Your account is currently awaiting administrator approval or paused.';
      }
      return 'Your email or password is incorrect, or your account has not been activated.';
    case 'UserNotFoundException':
    case 'UserNotConfirmedException': return 'Your email or password is incorrect, or your account has not been activated.';
    case 'InvalidPasswordException': return 'Use at least 10 characters, including uppercase, lowercase, a number and a symbol.';
    case 'CodeMismatchException': return 'The verification code is incorrect. Please try again.';
    case 'ExpiredCodeException': return 'The code has expired. Request a new code and try again.';
    case 'LimitExceededException':
    case 'TooManyRequestsException':
    case 'TooManyFailedAttemptsException': return 'Too many attempts. Please wait a few minutes and try again.';
    case 'InvalidParameterException': return 'This request could not be completed. Check the information you entered or contact your administrator.';
    case 'Error': return error instanceof Error && (error.message.startsWith('Your account has no active') || error.message.startsWith('This account requires an authentication step')) ? error.message : 'Sign-in could not be completed. Please try again.';
    default: return 'Sign-in could not be completed. Please try again.';
  }
}

export function LoginPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const { choice, selectRole } = useAuthRole();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [code, setCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [challenge, setChallenge] = useState<CognitoChallenge | null>(null);
  const [resetStep, setResetStep] = useState<ResetStep>(null);
  const demo = isDemoAuthEnabled();
  const configured = cognitoConfigured();
  const newPassword = challenge?.name === 'NEW_PASSWORD_REQUIRED' || resetStep === 'confirm';
  const needsCode = resetStep === 'confirm' || Boolean(challenge && challenge.name !== 'NEW_PASSWORD_REQUIRED');
  const ordinaryLogin = !challenge && !resetStep;
  const session = authProvider.getSession();
  if (session && (!window.location.search || session.role === choice.role)) {
    return <Navigate to={'/' + session.role.toLowerCase()} replace />;
  }

  function complete(result: CognitoSignInResult) {
    if ('challenge' in result) {
      setChallenge(result.challenge);
      setCode('');
      return;
    }
    client.clear();
    storeSession(result.session);
    navigate('/' + result.session.role.toLowerCase(), { replace: true });
  }

  function backToLogin() {
    setChallenge(null);
    setResetStep(null);
    setPassword('');
    setConfirmation('');
    setCode('');
    setError('');
    setNotice('');
    setShowPassword(false);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (newPassword && password !== confirmation) {
      setError('Your passwords do not match.');
      return;
    }
    setPending(true);
    try {
      if (demo) {
        const session = await authProvider.loginLocal?.(email, password);
        if (!session) throw new Error('Local sign-in is unavailable.');
        client.clear();
        navigate('/' + session.role.toLowerCase(), { replace: true });
      } else if (resetStep === 'request') {
        try { await requestPasswordReset(email); }
        catch (reason) { if (!(reason instanceof Error) || reason.name !== 'UserNotFoundException') throw reason; }
        setResetStep('confirm');
        setNotice('If an eligible account exists, a verification code has been sent to its registered email.');
      } else if (resetStep === 'confirm') {
        await confirmPasswordReset(email, code, password);
        backToLogin();
        setNotice('Password updated. You can now sign in.');
      } else if (challenge) {
        complete(await respondToCognitoChallenge(challenge, challenge.name === 'NEW_PASSWORD_REQUIRED' ? password : code));
      } else {
        complete(await signInWithPassword(email, password));
      }
    } catch (reason) {
      if (reason instanceof Error && reason.name === 'PasswordResetRequiredException') {
        setResetStep('request');
        setNotice('Your account requires a password reset before signing in.');
      } else {
        setError(demo && reason instanceof Error ? reason.message : authenticationError(reason));
      }
    } finally {
      setPassword('');
      setConfirmation('');
      setPending(false);
    }
  }

  const heading = resetStep ? 'Reset your password' : newPassword ? 'Choose a new password' : challenge ? 'Verify your sign-in' : 'Team sign in';
  const description = resetStep === 'request' ? 'We’ll send an email verification code to your registered address.' : resetStep === 'confirm' ? 'Enter the verification code and choose a new password.' : newPassword ? 'Set your own password to finish activating your account.' : challenge ? 'Enter the verification code to continue.' : '';
  const actionLabel = resetStep === 'request' ? 'Send verification code' : resetStep === 'confirm' ? 'Reset password' : challenge ? 'Complete sign-in' : `Sign in as ${choice.label}`;

  return <AuthLayout mode="login" role={choice.role}>
    <div className="auth-form-heading">
      <h1 id="auth-title">{heading}<span>.</span></h1>
      {description && <p>{description}</p>}
    </div>
    {ordinaryLogin && <>
      <RoleSelector selected={choice.role} onSelect={(role) => { selectRole(role); setError(''); }} disabled={pending} />
      <p className="auth-role-description">{choice.description}</p>
    </>}
    <form onSubmit={signIn} className="auth-form">
      <label className="auth-label">Email address<span className="auth-input-wrap"><Mail size={18} aria-hidden="true" /><input type="email" placeholder="you@example.com" autoComplete="username" required value={email} disabled={pending || Boolean(challenge) || resetStep === 'confirm'} onChange={(event) => setEmail(event.target.value)} /></span></label>
      {needsCode && <label className="auth-label">Verification code<input className="auth-input" autoComplete="one-time-code" inputMode="numeric" required value={code} disabled={pending} onChange={(event) => setCode(event.target.value)} /></label>}
      {(ordinaryLogin || newPassword) && <>
        <label className="auth-label">{newPassword ? 'New password' : 'Password'}<span className="auth-input-wrap"><LockKeyhole size={18} aria-hidden="true" /><input type={showPassword ? 'text' : 'password'} placeholder={newPassword ? 'Create your password' : 'Enter your password'} autoComplete={newPassword ? 'new-password' : 'current-password'} required disabled={pending} minLength={newPassword ? 10 : undefined} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} /><button type="button" className="auth-password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={19} /> : <Eye size={19} />}</button></span></label>
        {newPassword && <><label className="auth-label">Confirm password<input className="auth-input" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required disabled={pending} minLength={10} maxLength={128} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label><p className="auth-review-note">At least 10 characters, including uppercase, lowercase, a number and a symbol.</p></>}
      </>}
      {!demo && ordinaryLogin && configured && <button type="button" className="auth-text-action" disabled={pending} onClick={() => { backToLogin(); setResetStep('request'); }}>Forgot password?</button>}
      {notice && <p className="auth-secure-note" role="status">{notice}</p>}
      {error && <p className="auth-error" role="alert">{error}</p>}
      {!demo && !configured && <p className="auth-error" role="status">Team sign-in is currently unavailable.</p>}
      <button type="submit" className="auth-primary" disabled={pending || (!demo && !configured)}>{pending ? 'Please wait…' : actionLabel} <ArrowUpRight size={19} aria-hidden="true" /></button>
      {!ordinaryLogin && <button type="button" className="auth-demo" disabled={pending} onClick={backToLogin}>Back to sign in</button>}
      {resetStep === 'confirm' && <button type="button" className="auth-text-action" disabled={pending} onClick={() => { backToLogin(); setResetStep('request'); }}>Request another code</button>}
      {demo && <button type="button" className="auth-demo" disabled={pending} onClick={() => {
        client.clear(); authProvider.loginDemo?.(choice.role); navigate('/' + choice.role.toLowerCase(), { replace: true });
      }}>Explore as demo {choice.label}</button>}
    </form>
  </AuthLayout>;
}
