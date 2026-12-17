import { useEffect, useRef, type CSSProperties, type PointerEvent } from 'react';
import { ArrowUp, Heart, Snowflake } from 'lucide-react';

/** Keep the five gently leaning badge positions from the supplied strip. */
export const tilt = (i: number) => (((i % 5) + 5) % 5 - 2) * 4;
export const MARQUEE_S = 46;
export const urlOf = (src: string) => `url("${src.replace(/["\\\n]/g, '')}")`;

export type BadgeStripFooterProps = {
  badges?: string[];
  copyright?: string;
  signatureLabel?: string;
  backToTopLabel?: string;
  onBackToTop?: () => void;
  height?: string;
  className?: string;
  style?: CSSProperties;
};

// The supplied Winter font gives all eighteen badges a shared illustrated style.
const WINTER_BADGES = ['H', 'S', 'P', 'G', 'Y', 'B', 'E', 'X', 'D', 'M', 'I', 'V', 'Q', 'L', 'N', 'U', 'W', 'O'];

export default function BadgeStripFooter({
  badges,
  copyright = 'Small acts. Warmer winters. A campus full of kindness.',
  signatureLabel = 'Blanket Run',
  backToTopLabel = 'Back to the snow',
  onBackToTop,
  height = '340px',
  className = '',
  style,
}: BadgeStripFooterProps) {
  const cursorRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const customPictures = badges?.length ? badges : undefined;
  const count = customPictures?.length ?? WINTER_BADGES.length;
  const variables: Record<string, string> = { '--strip-duration': `${MARQUEE_S}s` };
  customPictures?.forEach((src, i) => { variables[`--winter-badge-${i}`] = urlOf(src); });

  useEffect(() => () => { cancelAnimationFrame(frameRef.current); }, []);

  function onMove(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const cursor = cursorRef.current;
    if (!cursor) return;
    const target = event.target instanceof Element ? event.target.closest('[data-strip-cursor]') : null;
    cursor.dataset.visible = target ? 'true' : 'false';
    pointerRef.current = { x: event.clientX, y: event.clientY };
    if (!frameRef.current) frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      if (cursorRef.current) cursorRef.current.style.transform = `translate3d(${pointerRef.current.x}px,${pointerRef.current.y}px,0)`;
    });
  }

  function toTop() {
    if (onBackToTop) { onBackToTop(); return; }
    window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  return (
    <section
      className={`winter-badge-strip ${className}`}
      style={{ ...variables, minHeight: height, ...style } as CSSProperties}
      aria-label="A little parade of winter kindness"
      onPointerMove={onMove}
      onPointerLeave={() => { if (cursorRef.current) cursorRef.current.dataset.visible = 'false'; }}
    >
      <div className="badge-strip-intro"><span /><Snowflake size={13} /><p>A little parade of winter kindness</p><span /></div>
      <div className="badge-strip-window" aria-hidden="true" data-strip-cursor>
        {[0, 1].map(copy => (
          <div className="badge-strip-row" key={copy}>
            {Array.from({ length: count }, (_, i) => (
              <i
                key={i}
                className={`winter-round-badge badge-tone-${i % 5}`}
                style={{
                  '--badge-tilt': `${tilt(i)}deg`,
                  '--badge-glyph-scale': ['Y', 'W', 'D', 'E'].includes(WINTER_BADGES[i]) ? '.72' : '1',
                  ...(customPictures ? { backgroundImage: `var(--winter-badge-${i})` } : {}),
                } as CSSProperties}
              >
                {!customPictures && <span className="winter-element">{WINTER_BADGES[i]}</span>}
              </i>
            ))}
          </div>
        ))}
      </div>
      <div className="badge-strip-legal">
        <span className="badge-strip-signature" role="img" aria-label={signatureLabel}>with a little <span>kindness<Heart size={13} /></span></span>
        <p>{copyright}</p>
        <button type="button" className="badge-strip-top" data-strip-cursor onClick={toTop}>{backToTopLabel}<ArrowUp size={14} /></button>
      </div>
      <div ref={cursorRef} className="badge-strip-cursor" aria-hidden="true"><span>Warm & fuzzy ✨</span></div>
    </section>
  );
}
