# Winter type and element placement

Source archives supplied by the user: `winter.zip` and `merry_cold.zip`.
Both fonts are self-hosted as WOFF with their original source files retained in `public/fonts`.
The Merry Cold personal-use license note is retained at `public/fonts/MerryCold-README.txt`.

Merry Cold is used for the short landing-page headline words “warmth” and “Warm hearts,” and the themed login/signup illustration headlines.
Body text and longer headings retain their readable typefaces.

## Selected Winter picture glyphs

| Glyph | Illustration | Placement |
| --- | --- | --- |
| H | Waving snowman | Hero kindness note |
| S | Mittens and winter accessories | Donation step and wardrobe accent |
| E | Bundled family | Collection step, residential drop point, footer |
| G | Bundled children | Donation delivery step |
| P | Snowy cottage | Hostel drop point |
| Y | Snowy village | Campus drop point |
| X | Snowman in a scarf | Quiet tracking-card watermark |

Elements inherit muted pine, glacier blue, or terracotta to coordinate with their sections.
They are marked `aria-hidden` so the picture-font source letters are not read as content.

## Snapshots

- `snapshots/desktop-hero.png`
- `snapshots/desktop-full.png`
- `snapshots/mobile-hero.png`
- `snapshots/mobile-full.png`

Verified font loading, responsive layout at 360/390/768/1440 pixels, mobile menu, tracking demo and validation, donation routes, and reduced motion.

## Authentication screens

The login and signup pages reuse the winter landing identity through `src/features/auth/AuthLayout.tsx` and `auth.css`. A responsive split layout pairs snow-blue campus artwork (`public/images/winter-campus-3d.webp`) and subtle snowfall with an accessible pine-green form. The form uses Fraunces headings, Source Sans 3 body text, the same brand mark and Merry Cold accents. The mobile layout reduces the illustration to a compact banner and respects reduced motion.

Role radio choices include Volunteer, NGO and Admin on login; public signup supports Volunteer and NGO. The signup screen changes the affiliation and contact labels for each role. The login form includes password visibility, Cognito first-time password setup, verification-code and password-recovery steps, visible errors and in-page navigation. The approved account's Cognito group determines the actual portal. These pages were published and verified on the live Amplify staging site in December 2026.
