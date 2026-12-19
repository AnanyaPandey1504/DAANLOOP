import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  EyeOff,
  FileBadge2,
  Hash,
  LockKeyhole,
  Mail,
  MapPin,
  Phone,
  User,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '@/lib/api-client';
import { DROP_LOCATIONS } from '@/lib/constants';
import { AuthLayout, RoleSelector, useAuthRole } from './AuthLayout';

interface PasswordCheck {
  label: string;
  met: boolean;
}

function evaluatePassword(password: string): PasswordCheck[] {
  return [
    { label: '10+ chars', met: password.length >= 10 },
    { label: 'Uppercase', met: /[A-Z]/.test(password) },
    { label: 'Lowercase', met: /[a-z]/.test(password) },
    { label: 'Number', met: /\d/.test(password) },
    { label: 'Symbol', met: /[^a-zA-Z0-9]/.test(password) },
  ];
}

export function SignupPage() {
  const { choice, selectRole } = useAuthRole();
  const role = choice.role === 'ADMIN' ? 'VOLUNTEER' : choice.role;
  const ngo = role === 'NGO';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [error, setError] = useState('');

  const checks = evaluatePassword(password);
  const passwordStrong = checks.every((item) => item.met);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!passwordStrong) {
      setError('Password must be at least 10 characters and include uppercase, lowercase, a number, and a symbol.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Your password confirmation does not match.');
      return;
    }

    const data = new FormData(event.currentTarget);
    const email = String(data.get('email') ?? '').trim().toLowerCase();

    const payload = {
      role,
      name: String(data.get('name') ?? '').trim(),
      email,
      phone: String(data.get('phone') ?? '').trim(),
      affiliation: String(data.get('affiliation') ?? '').trim(),
      password,
      campusId: ngo ? '' : String(data.get('campusId') ?? '').trim(),
      preferredLocation: ngo ? '' : String(data.get('preferredLocation') ?? '').trim(),
      availability: ngo ? '' : String(data.get('availability') ?? '').trim(),
      registrationNumber: ngo ? String(data.get('registrationNumber') ?? '').trim() : '',
      address: ngo ? String(data.get('address') ?? '').trim() : '',
      message: String(data.get('message') ?? '').trim(),
    };

    setPending(true);
    try {
      await apiFetch('/registration-requests', { method: 'POST', body: payload });
      setSubmittedEmail(email);
      setPassword('');
      setConfirmPassword('');
      setSubmitted(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Your request could not be sent. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout mode="signup" role={role}>
      {submitted ? (
        <div className="auth-submitted" role="status">
          <div className="auth-submitted-badge">
            <CheckCircle2 size={36} strokeWidth={1.6} aria-hidden="true" />
          </div>
          <h1 id="auth-title">Request sent for review.</h1>
          <p>
            Your <strong>{ngo ? 'partner NGO' : 'student volunteer'}</strong> account request for{' '}
            <span className="font-mono text-sm font-medium text-pine">{submittedEmail}</span> is now visible on the campus
            administrator dashboard.
          </p>
          <div className="auth-secure-note">
            <Clock3 size={18} aria-hidden="true" />
            <div>
              <strong>What happens next</strong>
              <p>
                Once an administrator approves your request, sign in right away using your email and the password you just
                created.
              </p>
            </div>
          </div>
          <Link className="auth-primary" to={`/login?role=${role.toLowerCase()}`}>
            Go to sign in <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <>
          <div className="auth-form-heading">
            <h1 id="auth-title">
              Join the winter drive<span>.</span>
            </h1>
            <p>
              {ngo
                ? 'Register your organisation to request verified winter clothing and coordinate deliveries.'
                : 'Sign up as a student volunteer to collect, inspect, and deliver campus donations.'}
            </p>
          </div>

          <RoleSelector
            selected={role}
            onSelect={(selected) => {
              selectRole(selected);
              setError('');
            }}
            signup
            disabled={pending}
          />

          <form key={role} className="auth-form auth-signup-form" onSubmit={submit}>
            {ngo ? (
              <>
                <label className="auth-label">
                  NGO / organisation name
                  <span className="auth-input-wrap">
                    <Building2 size={17} aria-hidden="true" />
                    <input
                      name="affiliation"
                      placeholder="e.g. Warmth Foundation Delhi"
                      autoComplete="organization"
                      required
                      minLength={2}
                      maxLength={150}
                      disabled={pending}
                    />
                  </span>
                </label>

                <div className="auth-two-col">
                  <label className="auth-label">
                    Contact person’s name
                    <span className="auth-input-wrap">
                      <User size={17} aria-hidden="true" />
                      <input
                        name="name"
                        placeholder="Primary coordinator"
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={100}
                        disabled={pending}
                      />
                    </span>
                  </label>
                  <label className="auth-label">
                    Contact phone
                    <span className="auth-input-wrap">
                      <Phone size={17} aria-hidden="true" />
                      <input
                        name="phone"
                        type="tel"
                        placeholder="+91 98765 43210"
                        autoComplete="tel"
                        required
                        minLength={7}
                        maxLength={20}
                        disabled={pending}
                      />
                    </span>
                  </label>
                </div>

                <label className="auth-label">
                  Organisation email
                  <span className="auth-input-wrap">
                    <Mail size={17} aria-hidden="true" />
                    <input
                      name="email"
                      type="email"
                      placeholder="contact@organisation.org"
                      autoComplete="email"
                      required
                      maxLength={254}
                      disabled={pending}
                    />
                  </span>
                </label>

                <div className="auth-two-col">
                  <label className="auth-label">
                    Registration / Darpan ID
                    <span className="auth-input-wrap">
                      <FileBadge2 size={17} aria-hidden="true" />
                      <input
                        name="registrationNumber"
                        placeholder="80G / 12A / Trust ID"
                        required
                        minLength={2}
                        maxLength={80}
                        disabled={pending}
                      />
                    </span>
                  </label>
                  <label className="auth-label">
                    Service area / address
                    <span className="auth-input-wrap">
                      <MapPin size={17} aria-hidden="true" />
                      <input
                        name="address"
                        placeholder="City, district or locality"
                        autoComplete="street-address"
                        required
                        minLength={3}
                        maxLength={200}
                        disabled={pending}
                      />
                    </span>
                  </label>
                </div>
              </>
            ) : (
              <>
                <div className="auth-two-col">
                  <label className="auth-label">
                    Full name
                    <span className="auth-input-wrap">
                      <User size={17} aria-hidden="true" />
                      <input
                        name="name"
                        placeholder="Your full name"
                        autoComplete="name"
                        required
                        minLength={2}
                        maxLength={100}
                        disabled={pending}
                      />
                    </span>
                  </label>
                  <label className="auth-label">
                    Mobile number
                    <span className="auth-input-wrap">
                      <Phone size={17} aria-hidden="true" />
                      <input
                        name="phone"
                        type="tel"
                        placeholder="+91 98765 43210"
                        autoComplete="tel"
                        required
                        minLength={7}
                        maxLength={20}
                        disabled={pending}
                      />
                    </span>
                  </label>
                </div>

                <label className="auth-label">
                  Email address
                  <span className="auth-input-wrap">
                    <Mail size={17} aria-hidden="true" />
                    <input
                      name="email"
                      type="email"
                      placeholder="you@campus.edu"
                      autoComplete="email"
                      required
                      maxLength={254}
                      disabled={pending}
                    />
                  </span>
                </label>

                <div className="auth-two-col">
                  <label className="auth-label">
                    College / department
                    <span className="auth-input-wrap">
                      <Building2 size={17} aria-hidden="true" />
                      <input
                        name="affiliation"
                        placeholder="e.g. B.Tech CSE · 3rd Year"
                        required
                        minLength={2}
                        maxLength={150}
                        disabled={pending}
                      />
                    </span>
                  </label>
                  <label className="auth-label">
                    Roll No. / Campus ID
                    <span className="auth-input-wrap">
                      <Hash size={17} aria-hidden="true" />
                      <input
                        name="campusId"
                        placeholder="e.g. 2428CSE1292"
                        required
                        minLength={2}
                        maxLength={60}
                        disabled={pending}
                      />
                    </span>
                  </label>
                </div>

                <div className="auth-two-col">
                  <label className="auth-label">
                    Preferred drop point
                    <select name="preferredLocation" className="auth-input auth-select" defaultValue="ANY" disabled={pending}>
                      <option value="ANY">Any campus drop point</option>
                      {DROP_LOCATIONS.map((point) => (
                        <option key={point.locationId} value={point.locationId}>
                          {point.locationName} ({point.locationId})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="auth-label">
                    Availability
                    <span className="auth-input-wrap">
                      <CalendarClock size={17} aria-hidden="true" />
                      <input
                        name="availability"
                        placeholder="e.g. Evenings & weekends"
                        maxLength={120}
                        disabled={pending}
                      />
                    </span>
                  </label>
                </div>
              </>
            )}

            <div className="auth-two-col">
              <label className="auth-label">
                Create password
                <span className="auth-input-wrap">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Choose password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    value={password}
                    disabled={pending}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </span>
              </label>

              <label className="auth-label">
                Confirm password
                <span className="auth-input-wrap">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Repeat password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    value={confirmPassword}
                    disabled={pending}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </span>
              </label>
            </div>

            <ul className="auth-password-rules" aria-label="Password requirements">
              {checks.map((check) => (
                <li key={check.label} data-met={check.met}>
                  <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                  {check.label}
                </li>
              ))}
            </ul>

            <label className="auth-label">
              {ngo ? 'Community served & winter clothing needs' : 'How would you like to help?'}{' '}
              <span className="auth-optional">(optional)</span>
              <textarea
                name="message"
                className="auth-input"
                rows={2}
                placeholder={
                  ngo
                    ? 'Tell us about your beneficiaries and typical winter distribution needs'
                    : 'Share any prior drive experience or collection preferences'
                }
                maxLength={500}
                disabled={pending}
              />
            </label>

            <div className="auth-review-note">
              <Clock3 size={16} aria-hidden="true" />
              <span>Your password is secured immediately; sign-in unlocks as soon as an admin approves your request.</span>
            </div>

            {error && (
              <p className="auth-error" role="alert">
                {error}
              </p>
            )}

            <button type="submit" className="auth-primary" disabled={pending}>
              {pending ? 'Submitting request…' : `Request ${ngo ? 'NGO' : 'volunteer'} account`}{' '}
              <ArrowUpRight size={18} aria-hidden="true" />
            </button>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
