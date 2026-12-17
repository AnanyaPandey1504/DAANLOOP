/** Picture-font glyphs selected from the supplied Winter.ttf specimen. */
const glyphs = {
  mittens: 'S',
  family: 'E',
  children: 'G',
  snowman: 'H',
  village: 'Y',
  cottage: 'P',
  bundled: 'B',
  scarf: 'X',
} as const;

export function WinterElement({
  character,
  className = '',
}: {
  character: keyof typeof glyphs;
  className?: string;
}) {
  return (
    <span className={`winter-element ${className}`} aria-hidden="true">
      {glyphs[character]}
    </span>
  );
}
