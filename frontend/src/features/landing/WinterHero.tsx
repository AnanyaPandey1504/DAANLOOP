import { ArrowDown, ArrowUpRight, LockKeyhole, Snowflake } from 'lucide-react';
import { Navbar } from './Navbar';
import { SnowfallCanvas } from './SnowfallCanvas';
import { WinterCampus } from './WinterCampus';
import { WinterElement } from './WinterElement';
import './winter-hero.css';

export function WinterHero() {
  return (
    <div className="winter-hero classic-winter-hero">
      <Navbar />
      <SnowfallCanvas />
      <main id="main-content" className="hero-copy">
        <a href="#drop-points" className="season-pill">
          <Snowflake size={14} aria-hidden="true" /> THE CAMPUS WINTER DRIVE <span>2026</span>
        </a>
        <h1>A little less cold.<br />A lot more <em className="festive-word">warmth</em><span className="hero-headline-period">.</span></h1>
        <p>
          That sweater you’ve outgrown? It could be someone’s favourite.<br className="desktop-break" />
          {' '}Give your winter clothes a second season of keeping someone warm.
        </p>
        <div className="hero-actions">
          <a href="#drop-points" className="winter-button primary">Pass on some warmth <ArrowUpRight size={18} aria-hidden="true" /></a>
          <a href="#how-it-works" className="winter-button secondary">See how it works <ArrowDown size={16} aria-hidden="true" /></a>
        </div>
        <span className="hero-note"><LockKeyhole size={12} aria-hidden="true" /> No account. No personal details. Just kindness.</span>
      </main>
      <div className="hero-winter-stamps" aria-hidden="true">
        <WinterElement character="mittens" className="hero-winter-stamp hero-winter-stamp--mittens" />
        <WinterElement character="snowman" className="hero-winter-stamp hero-winter-stamp--snowman" />
      </div>
      <WinterCampus />
    </div>
  );
}
