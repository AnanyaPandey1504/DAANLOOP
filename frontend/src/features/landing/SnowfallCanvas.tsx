import { useMemo } from 'react';

// Adapted from designali-in's Snow Flakes on 21st.dev. One shared animation,
// deterministic positions and a reduced-motion fallback keep the effect light.
export function SnowfallCanvas() {
  const flakes = useMemo(() => Array.from({ length: 38 }, (_, i) => ({
    left: `${(i * 37.7) % 100}%`,
    size: 2 + (i % 4) * 1.4,
    duration: `${14 + (i % 9) * 2}s`,
    delay: `${-((i * 3.7) % 30)}s`,
  })), []);
  return <div className="snowfall" aria-hidden="true">{flakes.map((flake, i) => (
    <span key={i} style={{ left: flake.left, width: flake.size, height: flake.size, animationDuration: flake.duration, animationDelay: flake.delay }} />
  ))}</div>;
}
