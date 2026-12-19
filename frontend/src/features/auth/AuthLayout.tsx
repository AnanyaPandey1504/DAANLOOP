import type { ReactNode } from 'react';
import { ArrowLeft, Building2, ShieldCheck, Snowflake, Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import type { StaffRole } from '@/lib/auth';
import { SnowfallCanvas } from '@/features/landing/SnowfallCanvas';
import './auth.css';

export const roles = [
  { role: 'VOLUNTEER', label: 'Volunteer', icon: Users, description: 'Collect, inspect and deliver clothing on campus.' },
  { role: 'NGO', label: 'NGO', icon: Building2, description: 'Request clothing and connect it with your community.' },
  { role: 'ADMIN', label: 'Admin', icon: ShieldCheck, description: 'Coordinate donations, volunteers and partner organisations.' },
] as const;

export function useAuthRole() {
  const [params, setParams] = useSearchParams();
  const choice = roles.find((item) => item.role.toLowerCase() === params.get('role')?.toLowerCase()) ?? roles[0];
  return { choice, selectRole: (role: StaffRole) => setParams({ role: role.toLowerCase() }, { replace: true }) };
}

export function RoleSelector({ selected, onSelect, signup = false, disabled = false }: {
  selected: StaffRole; onSelect: (role: StaffRole) => void; signup?: boolean; disabled?: boolean;
}) {
  return <fieldset className="auth-role-picker" disabled={disabled}>
    <legend>{signup ? 'I want to join as' : 'Sign in as'}</legend>
    <div className="auth-role-options" data-signup={signup}>
      {roles.filter(({ role }) => !signup || role !== 'ADMIN').map(({ role, label, icon: Icon }) => <label key={role} className="auth-role-option">
        <input type="radio" name="staff-role" value={role} checked={selected === role} onChange={() => onSelect(role)} />
        <span><Icon size={21} strokeWidth={1.7} aria-hidden="true" />{label}</span>
      </label>)}
    </div>
  </fieldset>;
}

export function AuthLayout({ mode, role, children }: { mode: 'login' | 'signup'; role: StaffRole; children: ReactNode }) {
  const other = mode === 'login' ? 'signup' : 'login';
  const targetRole = other === 'signup' && role === 'ADMIN' ? 'volunteer' : role.toLowerCase();
  return <div className="winter-page auth-page">
    <header className="auth-header">
      <Link to="/" className="brand" aria-label="Blanket Run home"><Snowflake size={29} strokeWidth={1.5} aria-hidden="true" /><span>blanket<span className="brand-run">run</span><small>BY DAANLOOP</small></span></Link>
      <Link to="/" className="auth-home"><ArrowLeft size={16} aria-hidden="true" /> <span>Back to home</span></Link>
    </header>
    <main className="auth-frame">
      <aside className="auth-illustration" aria-label="Blanket Run campus winter drive">
        <SnowfallCanvas />
        <div className="auth-scene-copy">
          <span className="season-pill"><Snowflake size={13} aria-hidden="true" /> CAMPUS WINTER DRIVE <span>2026</span></span>
          <h2>{mode === 'login' ? 'Good to have you' : 'Be the hands'}<br /><em className="festive-word">{mode === 'login' ? 'back.' : 'behind the warmth.'}</em></h2>
          <p>{mode === 'login' ? 'Every collection, every coat and every delivery makes winter a little kinder.' : 'A campus working together can make someone’s winter a little warmer.'}</p>
        </div>
        <img className="auth-campus-art" src="/images/winter-campus-3d.webp" alt="" width="1536" height="1024" />
        <div className="auth-scene-caption"><Snowflake size={15} aria-hidden="true" /> A second season of warmth.</div>
      </aside>
      <section className="auth-form-panel" aria-labelledby="auth-title">
        <div className="auth-form-inner">{children}
          <p className="auth-switch">{mode === 'login' ? 'New to the team?' : 'Already have an account?'} <Link to={`/${other}?role=${targetRole}`}>{mode === 'login' ? 'Request an account' : 'Sign in'}</Link></p>
        </div>
      </section>
    </main>
    <footer className="auth-footer"><span>BLANKET RUN · DAANLOOP</span><Link to="/donate">Just donating? No account needed.</Link></footer>
  </div>;
}
