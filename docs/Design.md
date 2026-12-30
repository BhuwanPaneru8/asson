# Asson — Design System

> **Clean. Minimal. Aesthetic. Classic. Pleasing to the eye. Visual harmony. Perfectionist.**

The clothes are the hero. The interface is a calm, well-lit room: warm paper background, near-black type, one quiet terracotta accent, generous space, editorial photography. Nothing shouts. Everything is aligned.

Tokens live in `src/app/globals.css` (`@theme`). Primitives live in `src/components/ui`. **Never hard-code a hex value or invent a one-off button in feature code.**

---

## 1. Brand

| | |
|---|---|
| **Name** | Asson |
| **Wordmark** | `asson.` set in Fraunces, lowercase, with the full stop in accent terracotta (`components/site/logo.tsx`) |
| **Tagline** | *Classic clothing. Quality fabric. Fair prices.* |
| **Promise** | *You don't need to worry about your clothing sense from now. We'll take care of you.* |
| **Personality** | Calm expert · honest · warm · precise · never pushy |

### Voice and tone

| Do | Don't |
|---|---|
| "Heavyweight cotton that softens with every wash." | "AMAZING premium quality!!! 🔥🔥" |
| "Only 2 left in M." | "Hurry!!! Selling fast!!!" |
| "We couldn't place your order. You have not been charged — please try again." | "Error 500" |
| "Delivery to all 77 districts." | "Fast shipping worldwide" |
| Specific fabric, fit and care facts | Vague superlatives |

Write short sentences. Lead with the benefit. Be precise about money, time and fabric. Use sentence case everywhere except the eyebrow labels, which are uppercase.

## 2. Colour

### 2.1 Core palette

| Token | Hex | Role | Contrast on paper |
|---|---|---|---|
| `ink` | `#141414` | Primary text, primary buttons, active states | 17.7 : 1 |
| `ink-soft` | `#3d3d3d` | Secondary text, body copy in long reads | 10.4 : 1 |
| `muted` | `#666666` | Captions, metadata, placeholders, helper text | 5.5 : 1 on paper, ≥ 4.5 : 1 on cloud, accent-soft and line (was #6f6f6f: under 4.5 on cloud and accent-soft; 12 Nov 2026) |
| `line` | `#e7e5e1` | Borders, dividers, inactive tracks | decorative only |
| `paper` | `#fbfaf8` | Page background (warm off-white) | — |
| `cloud` | `#f3f1ed` | Image placeholders, subtle panels, hovers | — |
| `white` | `#ffffff` | Inputs, cards on paper, summary panels | — |
| `accent` | `#8a3b24` | Terracotta: brand moments, sale prices, eyebrows, the logo dot | 7.4 : 1 |
| `accent-soft` | `#f6e9e3` | Accent backgrounds (coupon applied, selection) | — |

### 2.2 Status colours (reserved; never decorative)

| Token | Hex | Use | Contrast on paper |
|---|---|---|---|
| `success` | `#2f6b45` | Delivered, paid, free delivery unlocked | 6.1 : 1 |
| `warn` | `#8f5a0f` | Low stock, pending payment, attention | 5.5 : 1 |
| `danger` | `#b42318` | Errors, sold out, cancel actions | 6.3 : 1 |
| `info` | `#2f5583` | An order on its way (confirmed, packed, shipped) | 7 : 1 |

Each has a `-soft` background (`success-soft`, `warn-soft`, `danger-soft`, `info-soft`) for pills and notices. Never write these colours as hex in a page.

Status always comes with a **word or icon**, never colour alone ("Only 2 left", "Sold out").

### 2.3 Usage ratio

**Roughly 70% paper and white, 25% ink and greys, 5% accent.** If a screen feels loud, remove accent first. The accent appears at most twice per viewport (e.g. the logo dot plus a sale price).

### 2.4 Product colour swatches

Swatch hexes are product data (`Variant.colorHex`), not UI tokens. Light swatches get a `border-black/10` ring so white and cream stay visible on paper.

## 3. Typography

| Family | Token | Use |
|---|---|---|
| **Fraunces** (variable, optical size) | `font-display` | Headlines, product names on the product page, prices in large display, the wordmark |
| **Inter** | `font-sans` (default) | Everything else: UI, body, forms, admin |
| **Noto Serif / Noto Sans Devanagari** | fall-backs inside `font-display` / `font-sans` | Nepali letters only (Inter and Fraunces have none); loaded on demand, so English pages don't download them |

Nepali text: no letter-spacing (it breaks Devanagari clusters, so tracking is switched off under `lang="ne"`), keep labels short because buttons don't stretch (prefer "पुरुषका लुगा" over a long phrase), and check phone widths in Nepali, which runs about 20–30% longer than English.

### Type scale

| Style | Size / line-height | Weight | Family | Example |
|---|---|---|---|---|
| Display XL | 60 px (`text-6xl`) / 1.05 | 400 | Fraunces | Hero headline |
| Display L | 48 px (`text-5xl`) / 1.1 | 400 | Fraunces | Category title (desktop) |
| H1 | 36–38 px / 1.15 | 400 | Fraunces | Product name, page title |
| H2 | 30–34 px / 1.2 | 400 | Fraunces | Section title ("Best sellers") |
| H3 | 18–20 px / 1.4 | 600 | Inter | Card titles, checkout steps |
| Body | 15 px / 1.6 | 400 | Inter | Paragraphs, descriptions |
| UI | 14–14.5 px / 1.45 | 400–500 | Inter | Nav, buttons, table cells |
| Small | 13 px / 1.4 | 400–500 | Inter | Labels, helper text, metadata |
| Eyebrow | 12 px, uppercase, tracking 0.14–0.2 em | 600 | Inter | "MOST LOVED", "SHOP MEN" |

Rules: one display headline per section · never bold Fraunces · `tabular-nums` for prices, quantities and tables · line length 60–75 characters for reading text.

## 4. Layout and spacing

- **Container:** `container-page`, max width 1440 px; side padding 16 px (mobile), 32 px (≥ 768), 48 px (≥ 1280).
- **Spacing scale:** Tailwind 4 px base. Use 4 · 8 · 12 · 16 · 20 · 24 · 32 · 48 · 64 · 96. Sections are separated by 48–96 px.
- **Grid:** product grid has 2 columns (mobile) · 3 (≥ 768) · 4 (≥ 1280); gaps 12 / 20 px horizontal and 32 px vertical.
- **Product imagery ratio:** **3:4** portrait everywhere (cards, gallery, cart thumbnails).
- **Breakpoints:** `sm` 640 · `md` 768 · `lg` 1024 · `xl` 1280. Design at **375 px first**.
- **Sticky elements:** header (64 px); mobile filter bar; mobile add-to-bag bar; checkout summary on desktop.

## 5. Shape, depth and borders

| | Storefront | Admin |
|---|---|---|
| Corner radius | **0, square.** Tailored, editorial | `rounded-md` / `rounded-lg`, friendlier for dense tools |
| Exceptions | Swatches, the wishlist heart, the quick-add + on card photos, product-row arrow buttons and count badges are round | — |
| Borders | 1 px `line`; hover `ink-soft`; focus or selected `ink` | same |
| Shadows | Only on overlays (drawers, menus, dropdowns, toasts) | Cards are flat with a border |

## 6. Components

| Component | Spec |
|---|---|
| **Button** (`ui/button`) | Variants: `primary` (ink fill), `secondary` (ink outline on white), `ghost`, `danger`, `link`. Sizes: `sm` 36 px · `md` 44 px · `lg` 52 px tall. One primary per view. `loading` shows a spinner and blocks double-submit |
| **Input / Select / Textarea** | 44 px tall, white, 1 px `line`, ink border on focus, `danger` border when `aria-invalid` |
| **Field** | Label (13 px, `ink-soft`) wraps the control, so it is always accessible; error or hint below |
| **Sheet** | Drawer from right (bag, review, address), left (mobile menu) or bottom (mobile filters, sizes on a product). Its footer clears the iPhone home line (`env(safe-area-inset-bottom)`), as does every fixed bottom bar. Backdrop is black at 40%; closes on Escape and locks scroll |
| **Badge** | 11 px uppercase: `accent` (−25%), `dark` (Sold out), `warn` (Few left), neutral (New) |
| **Price** | Selling price in ink and semibold; MRP struck through in `muted`; "% off" in `accent`, left out on cards where the photo's badge already says it (`showOff`) |
| **Stars** | Ink-filled on a `line` background; partial fill supported |
| **Product card** | 3:4 image; second image on hover (never downloaded on phones); opens in the colour searched or filtered for, else the first in stock; badges top-left; heart top-right; quick-add sizes on hover or focus (desktop) and from a round + button on the photo (phones); swatches, brand eyebrow, name, price, rating |
| **Product row** (`ProductRail`) | Fraunces title, "View all" with an arrow; an eyebrow only when it adds a fact ("From real orders"), never as decoration, round 40 px arrow buttons (desktop, hidden when everything fits); swipe on phones; 2.2 / 3 / 4 cards visible |
| **Phone bar** (`site/shop-bar`) | Home, Shop, Wishlist, Account on phones; hidden on pages with their own bottom bar (product, bag, checkout) and sign-in forms. The bag stays in the header |
| **Product bar** (phones) | Name, price and one button at the bottom whenever the page's own button is off screen. With no size chosen it opens the size sheet; it never picks one |
| **Filter and Sort** (phones) | Two equal 44 px buttons that stay under the header; the count sits above them |
| **Order progress** | Down the page with the time of each step on phones, across on wider screens |
| **Empty state** | Icon (1.2 stroke), Fraunces title, one sentence, one action |
| **Toasts** (sonner) | Bottom centre, square, short; success, error, or info with an action |

## 7. Iconography

- **lucide-react** only. Stroke 1.6 (1.8 inside small buttons and at 16 px). Sizes 16, 18, 20 and 21 px.
- One icon, one meaning: no two pages in the staff menu share an icon (a unit test checks it). No emoji, sparkles, or typed symbols (●, ▲, →) standing in for icons. Icons sit on their own, not in tinted circles.
- Icons support labels and never replace them, except universal ones (search, bag, heart, menu, close), which get an `aria-label`.

## 8. Photography and content (the studio upstairs)

The brand promise is quality, and the photo is where customers judge it.

| Rule | Detail |
|---|---|
| **Ratio and resolution** | 3:4 portrait, ≥ 2000 × 2667 px, sRGB, WebP or JPEG < 600 kB uploaded |
| **Set** | 1 on-model front · 1 on-model back or side · 1 flat-lay or hanger · 1 **fabric close-up** (texture and weave) · 1 detail (buttons, stitching, label) |
| **Light** | Soft daylight or large softbox; no hard shadows; consistent white balance across a collection |
| **Background** | Warm off-white or light grey seamless (close to `paper`), or calm natural texture. No busy streets for catalogue shots |
| **Styling** | Classic and minimal. One hero item per photo; neutral complementary pieces |
| **Colour accuracy** | Each colour variant gets its own images, assigned to the colour in the product editor |
| **Video** | 6–10 s vertical clips for TikTok and Reels; fabric movement and fit |

## 9. Motion

| Token | Value | Use |
|---|---|---|
| `fade-in` | 200 ms ease-out | Overlays, menus |
| `slide-in-*` | 280 ms `cubic-bezier(0.2, 0.8, 0.2, 1)` | Drawers |
| `slide-up` | 280 ms | Bottom sheets |
| Image hover | Scale 1.02–1.05 over 700–1500 ms | Editorial tiles, cards |
| Pending | Content dims to 50% opacity during transitions | Filter changes, cart updates |

Motion is quiet and purposeful. Nothing bounces. Respect `prefers-reduced-motion` for any new animation.

## 10. Accessibility

- Text contrast ≥ 4.5 : 1 (all tokens above pass on paper, white and cloud).
- Visible focus: 2 px ink outline with 2 px offset (`:focus-visible`).
- Touch targets ≥ 40 × 40 px; size buttons are 48 px tall.
- Every input has a label; icon buttons have `aria-label`; toggles use `aria-pressed` or `role="switch"`.
- Skip link to `#main`; landmarks (`header`, `nav`, `main`, `footer`); one `h1` per page.

## 11. Formatting standards

| Thing | Format | Helper |
|---|---|---|
| Money | `Rs. 1,49,900` (lakh grouping, no decimals) | `formatPrice(paisa)` |
| Dates | `9 Nov 2026`; with time `9 Nov 2026, 2:39 pm` (Asia/Kathmandu) | `formatDate`, `formatDateTime` |
| Order number | `AS000123` | `formatOrderNumber` |
| Phone | `+977 98XXXXXXXX` | — |
| Address | Tole, landmark / City, District / Province (postal code) | `addressLines()` |

## 12. Admin UI

Same tokens; tuned for density and speed:
- White sidebar and top bar, `canvas` page, white cards with 8 px radius. Ink is kept for the selected choice and the primary button.
- **The menu is data** (`components/admin/nav-items.ts`): a new page is one line in `NAV`, or one in `TABS` when it belongs to a page already in the menu. The sidebar, phone bar, tabs, breadcrumb and "Go to" (⌘K / Ctrl K) all read it. Give an item `words` people might type for it.
- Sections fold; the one you're in is open. People with 12 pages or fewer get a plain list. Phones get a bar with their four main pages and **Menu**.
- Pages of one section are **tabs**, never a row of buttons in the header. Header actions act on this page (`headerLink` for links, one solid at most).
- Figures go in a `stat-strip` (one frame, hairlines), not a wall of cards. "Pick one" links use `choice()` in a `choice-row`; previous/next use `<Step>`; changes against last period use `<Change>`.
- Tables: 12 px uppercase headers, 14 px rows, `tabular-nums`, hover row tint.
- Status pills (rounded-full) for order states; numbers right-aligned.
- Primary action top-right; destructive actions are text-danger and need confirmation.
- Charts: single series in ink, hover in accent, recessive gridlines, tooltip on hover.

## 13. Do and don't

| ✅ Do | ❌ Don't |
|---|---|
| Let photography carry colour | Coloured backgrounds behind products |
| Use whitespace to group | Boxes inside boxes inside boxes |
| One primary button per view | Two competing black buttons |
| Real stock and fit information | Fake urgency timers |
| Consistent 3:4 imagery | Mixed square and landscape crops in a grid |
| Accent for sale, brand and selection | Accent for random decoration |
