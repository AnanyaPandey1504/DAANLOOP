# Design System: Blanket Run Operational Portals (v4 Classic)

## 1. Visual Theme & Atmosphere
A calm, architectural **v4 modern classic dashboard** interface derived directly from Blanket Run's winter landing page. **Density: 6/10 (Balanced Operational)**, **Variance: 5/10 (Structured Classic Grid with Asymmetric Splits)**, **Motion: 4/10 (Crisp Fluid GSAP Cascade)**. Clean snow-tinted porcelain canvas, deep spruce typography and navigation anchors, disciplined hairline dividers, and a single warm terracotta alert accent reserved exclusively for items requiring human action. Zero decorative watermarks, zero emojis, zero generic SaaS neon.

## 2. Color Palette & Roles (Synced to Landing Page)
- **Snow Canvas** (`#F4F8F9`) — Primary application workspace background
- **Pure Surface** (`#FFFFFF`) — Elevated bento cards, data tables, and sidebar surface
- **Mist Inset** (`#EFF5F6`) — Subtle table headers, secondary input grounds, and recessed rows
- **Hairline Frost** (`#DCE6E8`) — 1px structural borders and ledger dividers
- **Deep Spruce Ink** (`#214B43`) — Primary headings, brand mark, and high-emphasis data
- **Body Pine** (`#18352F`) — Crisp readable body copy and table content
- **Slate Spruce** (`#59716F`) — Secondary descriptions, metadata, timestamps, muted labels
- **Spruce Primary** (`#28584A`, hover `#173F34`, soft `#EBF3F0`) — Single primary accent for CTAs, active nav states, focus rings, and verified meters (8.3:1 contrast with `#FFFFFF`)
- **Terracotta Alert** (`#92533D`, hover `#7B432F`, soft `#FAF1EC`, border `#E8CFC4`) — Semantic action-required accent matching the landing page hover tone (5.5:1 contrast with `#FFFFFF`)
- **Verified Teal** (`#1E6B5B`, soft `#E8F4F0`) — Semantic completed/verified state
- **Muted Berry** (`#8E2E2B`, soft `#F9ECEB`) — Semantic error, rejection, and discrepancy state

Banned: Pure `#000000`, purple/blue AI gradients, neon outer glows, mixed warm/cool grays, competing rainbow status pills.

## 3. Typography Rules (Strictly Sans + Mono inside Dashboards)
- **Display & Headings:** `Outfit` (500, 600, 700) — Track-tight (`-0.025em`), sentence case, crisp geometric precision for page titles, card headers, and KPI numerals.
- **Body & Forms:** `Source Sans 3` (400, 500, 600) — Relaxed leading (`1.55`), `max-w-[65ch]` prose measure.
- **Data & Tabular Numerals:** `IBM Plex Mono` (400, 500, 600) — `font-variant-numeric: tabular-nums` for IDs, timestamps, counts, badges, and table metrics.
- **Banned inside Portals:** `Inter`, generic system defaults, `Fraunces`/`Merry Cold` script accents (reserved exclusively for the marketing landing page).

## 4. Component Stylings
- **Buttons:** Tactile `active:scale-[0.98]`, flat hairline or solid spruce fill, zero neon outer glow, minimum `40px` height (`44px` on touch controls).
- **KPI Tiles:** Unified hairline-bordered white cards with subtle top-rule indicator for actionable queues, tabular Outfit numerals, and concise context lines.
- **Cards & Bento Panels:** Moderate `12px–14px` corner radius (`rounded-xl`), `1px solid #DCE6E8`, ultra-soft spruce-tinted shadow (`0 1px 2px rgba(33,75,67,0.03), 0 8px 24px -18px rgba(33,75,67,0.12)`). Internal rows separated by `1px` `divide-y` hairlines rather than nested cards-inside-cards.
- **Status Badges:** Compact `rounded-md` subtle bordered tags with consistent semantic fills and zero loud pill noise.
- **Inputs:** Label directly above field, crisp `#CBDCDA` border, spruce focus ring (`#28584A`), inline validation below.
- **Loaders:** Layout-matched skeleton shimmer (`#E7F0F2` → `#F3F8F9`), never circular spinners.
- **Empty States:** Clean composed containers with contextual icon, direct plain-language message, and one actionable CTA.

## 5. Layout Principles
- **Classic v4 Shell:** Fixed `248px` left sidebar rail on desktop (`lg:`) with grouped navigation, live counter badges, and bottom account card; sticky `60px` frosted top header bar; mobile slide-over drawer below `lg:`.
- **Gapless 12-Column Bento Grids:** Every overview grid uses `grid-flow-dense` with exact column sums (`4×3=12`, `8+4=12`, `7+5=12`, `4+4+4=12`).
- **No Horizontal Overflow:** Root shell uses `min-h-[100dvh] w-full max-w-full overflow-x-hidden`.
- **No 3-Equal-Card Feature Rows:** Multi-location status strips render as a single unified divided ledger bar.

## 6. Motion & Interaction
- Powered by **GSAP** (`@gsap/react`, `useGSAP`), animating exclusively `transform` and `opacity`.
- Subtle staggered cascade reveal (`y: 12 → 0`, `opacity: 0 → 1`, `duration: 0.42`, `stagger: 0.04`, `ease: 'power3.out'`) on dashboard mount and tab transitions.
- Respects `prefers-reduced-motion` automatically via `gsap.matchMedia()`.

## 7. Anti-Patterns (Banned)
- No emojis anywhere.
- No `Inter` font or decorative serif/script fonts inside dashboards.
- No pure black `#000000`, purple/neon gradients, or outer glow shadows.
- No cheap meta-labels (`SECTION 01`, `QUESTION 05`, `STEP 01`).
- No watermark glyph backgrounds behind dashboard headers.
- No AI copywriting clichés (`Elevate`, `Seamless`, `Unleash`, `Next-Gen`).
- No generic placeholder names (`John Doe`, `Acme`).
