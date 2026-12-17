# Winter hero layers and animation

Five independently generated image planes live in `public/images/parallax/`.
The forest and foreground prompts are in `parallax-assets.json`. The final photorealistic tree and donation-box prompts are in `parallax-realistic-assets.json`; these match the user’s knitwear reference.
All final assets are local WebP files with alpha preserved.

- GSAP and ScrollTrigger control scroll translation of the five outer image planes.
- A separate GSAP entrance timeline controls the inner reveal wrappers.
- Fine-pointer drift uses a third wrapper, so transforms do not conflict.
- Motion handles spring hover and press states on the two hero links.
- Anime.js handles a finite staggered star glimmer on separate decorative spans.

`gsap.matchMedia()` reverts animations when reduced motion is requested and reduces
parallax depth on mobile. `useGSAP()` and local observers clean up on route changes.
Image decoding and font loading refresh ScrollTrigger measurements. Native scrolling
is preserved; the hero does not pin or capture wheel or touch gestures.

Browser checks cover independent depth at scroll position 420, reduced-motion
reversion, mobile layout, all image loads, text clearance and route cleanup.
Static and motion snapshots are in `snapshots/parallax-hero/`.
