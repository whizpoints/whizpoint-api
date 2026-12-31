# Whizpoint brand assets

Source artwork:
- `logo.png` — transparent full logo (circular W emblem on the left, Whizpoint wordmark and tagline on the right).
- `logo_w.png` — standalone W emblem (used for favicon, Apple touch icon and WhatsApp proof-image headers).
- `wordmark.png` — currently byte-identical to `logo.png` (full logo), so full-logo placements use `logo.png`; if a wordmark-only file is supplied, `npm run brand:build` can be updated to compose it.

Run `npm run brand:build` to regenerate the derived assets in `public/brand/`.

| Placement | Version | Asset |
| --- | --- | --- |
| Website header | Full logo | `/brand/logo.png` |
| Emails | Full logo | `/brand/logo.png` (light backgrounds), `/brand/logo-light.png` (colored headers) |
| Login page | Full logo | `/brand/logo.png` (light), `/brand/logo-light.png` (dark aside) |
| Website footer | Full logo | `/brand/logo-light.png` (dark footer) |
| Browser favicon | W emblem only | `/brand/favicon.ico`, `/brand/emblem-32.png`, `/brand/emblem-180.png` (Apple touch) |
| API documentation | W emblem + wordmark | `/brand/logo.png` in the `/docs` header |
| WhatsApp message templates / proof images | W emblem only | `/brand/emblem-64.png` embedded in the document header |

By default, pages and emails reference these assets from jsDelivr (`BRAND_ASSET_BASE_URL=https://cdn.jsdelivr.net/gh/whizpoints/whizpoint-api@main/public/brand`) so repeat logo/favicon loads do not consume app-host bandwidth. The app also keeps `/brand/*` as a local fallback; set `BRAND_ASSET_BASE_URL=` to use it.

To update the brand: replace `logo.png` / `logo_w.png`, run `npm run brand:build`, commit and push to `main`, then run `npm run test:brand`.
