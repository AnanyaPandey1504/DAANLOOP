import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Menu, Snowflake, X } from 'lucide-react';

const links = [ ['How it works', '#how-it-works'], ['Drop points', '#drop-points'], ['Track your donation', '#track'] ];
export function Navbar() {
  const [open, setOpen] = useState(false);
  return <header className="winter-nav">
    <div className="nav-inner">
      <Link to="/" className="brand" aria-label="Blanket Run home"><Snowflake size={29} strokeWidth={1.5} /><span>blanket<span className="brand-run">run</span><small>BY DAANLOOP</small></span></Link>
      <nav className="desktop-links" aria-label="Main navigation">{links.map(([label, href]) => <a key={href} href={href}>{label}</a>)}</nav>
      <Link className="nav-signin" to="/login">Team sign in <ArrowUpRight size={15} /></Link>
      <button className="menu-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
    </div>
    {open && <nav id="mobile-navigation" className="mobile-links" aria-label="Mobile navigation">{links.map(([label, href]) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}<Link to="/login">Team sign in <ArrowUpRight size={15} /></Link></nav>}
  </header>;
}
