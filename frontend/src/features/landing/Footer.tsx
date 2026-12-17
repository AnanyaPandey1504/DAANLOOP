import { WinterElement } from './WinterElement';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Heart, Snowflake } from 'lucide-react';
export function Footer() {
  return <footer className="winter-footer"><div className="footer-callout"><WinterElement character="family" className="footer-winter-family" /><h2>Cold days.<br /><em className="festive-word">Warm hearts</em></h2><a href="#drop-points" className="winter-button primary">Make a little difference <ArrowUpRight size={17} /></a></div><div className="footer-bottom"><Link to="/" className="brand"><Snowflake size={23} strokeWidth={1.5} /><span>blanket<span className="brand-run">run</span></span></Link><span>A DAANLOOP initiative · Winter 2026</span><span>Made for a kinder campus <Heart size={12} /></span><a href="#main-content">Back to top ↑</a></div></footer>;
}
