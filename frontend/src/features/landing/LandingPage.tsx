import { useQuery } from '@tanstack/react-query';
import { listDropPoints } from '@/features/donor/donation-api';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Building2, Check, Heart, LockKeyhole, MapPin, PackageCheck, QrCode, ShieldCheck, Snowflake, Truck, Users } from 'lucide-react';
import { DROP_LOCATIONS } from '@/lib/constants';
import { WinterHero } from './WinterHero';
import { QuickTrackCard } from './QuickTrackCard';
import { Footer } from './Footer';
import { WinterElement } from './WinterElement';
import BadgeStripFooter from '@/components/ui/BadgeStripFooter';

const steps = [
  { character: 'mittens' as const, icon: QrCode, title: 'A small act. A fresh start.', text: 'Bring clean, usable clothes to a campus bin. Scan its QR code, add a photo, and save your private tracking token.', label: 'You drop it off' },
  { character: 'family' as const, icon: PackageCheck, title: 'Good hands, every step.', text: 'Student volunteers collect your donation, check each garment, and prepare it for a second life.', label: 'We collect & check' },
  { character: 'children' as const, icon: Heart, title: 'Your kindness goes further.', text: 'Partner NGOs receive verified clothing to share with the people who need it. Follow your drop along the way.', label: 'Warmth finds a home' },
];
export function LandingPage() {
  const locations = useQuery({
    queryKey: ['drop-points'],
    queryFn: ({ signal }) => listDropPoints(signal),
    retry: false,
    refetchOnMount: 'always',
  });
  return <div className="winter-page">
    <WinterHero />
    <div className="trust-ribbon"><span><MapPin /> 3 campus drop points</span><i /><span><ShieldCheck /> Every garment checked</span><i /><span><LockKeyhole /> Always anonymous</span><i /><span><Truck /> Delivered through partner NGOs</span></div>
    <section id="how-it-works" className="winter-section how-section">
      <div className="section-heading"><span className="eyebrow">A SIMPLE WAY TO GIVE</span><h2>From your wardrobe.<br /><em>To someone’s winter.</em></h2><p>A few minutes for you. A little more comfort for someone else.</p></div>
      <div className="steps-grid">{steps.map((step, i) => <article className="journey-card" key={step.label}><div className="step-top"><WinterElement character={step.character} className="journey-character" /><span className="step-number">0{i + 1}</span></div><span className="step-label">{step.label}</span><h3>{step.title}</h3><p>{step.text}</p>{i < 2 && <ArrowRight className="journey-arrow" size={19} aria-hidden="true" />}</article>)}</div>
      <p className="kindness-note"><Check size={15} /> Blankets, sweaters, jackets, shawls & more. Clean, wearable, and ready to be loved again.</p>
    </section>
    <section className="wardrobe-section winter-section" aria-labelledby="wardrobe-title">
      <div className="wardrobe-art"><div className="wardrobe-orbit" aria-hidden="true" /><img src="/images/winter-wardrobe-3d.webp" alt="Ivory cable-knit sweater, sage wool blanket, terracotta scarf, blue mittens, and a knitted beanie, ready for a second winter." width="1024" height="1024" loading="lazy" /><span className="wardrobe-stamp"><Heart size={14} /> Still full of warmth.</span></div>
      <div className="wardrobe-copy"><WinterElement character="mittens" className="wardrobe-doodle" /><span className="eyebrow">GOOD CLOTHES DESERVE ANOTHER WINTER</span><h2 id="wardrobe-title">Outgrown.<br />Never <em>out of kindness.</em></h2><p>A spare blanket. That cosy sweater. The jacket at the back of your wardrobe. If it’s clean and wearable, someone can make it their own.</p><div className="garment-tags">{['Blankets', 'Sweaters', 'Jackets', 'Shawls', 'Kids’ wear'].map(item => <span key={item}><Check size={12} />{item}</span>)}</div><a href="#drop-points" className="wardrobe-link">Give it a second season <ArrowUpRight size={17} /></a><p className="wardrobe-care"><ShieldCheck size={15} /> A little care before you share: wash, dry, and fold.</p></div>
    </section>
    <section id="drop-points" className="locations-section"><div className="winter-section">
      <div className="section-heading heading-row"><div><span className="eyebrow">SOMEWHERE CLOSE TO YOU</span><h2>Your next stop.<br /><em>Someone’s warmer start.</em></h2></div><p>Find your nearest campus bin.<br />Drop in a little kindness on your way.</p></div>
      <div className="mb-4"><Link to="/donate" className="inline-flex rounded-lg border border-frost bg-surface px-4 py-2 text-sm font-semibold text-pine hover:bg-frost-soft">Scan a drop-point QR code</Link></div><div className="locations-grid">{DROP_LOCATIONS.map((loc, i) => { const current = locations.data?.find((row) => row.locationId === loc.locationId); const active = locations.data ? Boolean(current) : undefined; const target = current?.qrReference ? `/donate/${encodeURIComponent(current.qrReference)}` : '/donate'; return <article className="location-card" key={loc.locationId}><div className={`location-art location-art-${i}`} aria-hidden="true"><WinterElement character={(["cottage", "village", "family"] as const)[i]} className="drop-point-character" /><span className="little-snow" /><span className="location-index">0{i + 1}</span><Snowflake className="location-snowflake" size={22} strokeWidth={1} /></div><div className="location-info"><div className="location-meta"><span>CAMPUS DROP POINT</span><span className="active-dot">{active === undefined ? loc.locationId : active ? 'Active' : 'Paused'}</span></div><h3>{loc.locationName}</h3><p><MapPin size={14} /> {loc.landmark}</p>{active === false ? <p>Donations paused</p> : <Link to={target}>{current?.qrReference ? 'Donate at this point' : 'Scan QR to donate'} <ArrowUpRight size={17} /></Link>}</div></article>; })}</div>
      <p className="location-note"><QrCode size={16} /> At the bin already? Scan the QR tag to open your donation form.</p>
    </div></section>
    <section id="track" className="winter-section tracking-section"><QuickTrackCard /></section>
    <section id="portals" className="team-section winter-section"><div><span className="eyebrow">IT TAKES A CAMPUS</span><h2>Be the hands<br /><em>behind the warmth.</em></h2><p>Collect, coordinate, or connect clothing with the people who need it.</p><Link to="/signup" className="wardrobe-link">Request a team account <ArrowUpRight size={17} /></Link></div><div className="team-links">{[{icon: Users, title:'Student volunteers', text:'Help collect, check, and deliver.', role:'volunteer'}, {icon: Building2, title:'Partner NGOs', text:'Find clothing for your community.', role:'ngo'}, {icon: ShieldCheck, title:'Campus administrators', text:'Keep the winter drive moving.', role:'admin'}].map(item => <Link to={`/login?role=${item.role}`} key={item.role}><span className="team-icon"><item.icon size={21} strokeWidth={1.5} /></span><span><strong>{item.title}</strong><small>{item.text}</small></span><ArrowUpRight size={19} /></Link>)}</div></section>
    <BadgeStripFooter />
    <Footer />
  </div>;
}
