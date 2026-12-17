# Spec 7: Landing Page + Onboarding

## Goal
Replace the bare upload form with a marketing landing page that explains the product, shows pricing, and guides first-time users through their first scan.

## Current State
- `upload.bosspdx.com` root serves the upload form directly - no explanation of what the product is.
- No pricing page, no feature list, no examples.
- No onboarding for new users.

## Architecture

### Landing Page Structure
Single-page design served from the Worker (same pattern as current upload/viewer pages - template literal in `index.js`):

1. **Hero section**
   - Headline: "Turn any video into a 3D model"
   - Subhead: "Walk through a room with your phone. Get accurate 3D measurements in minutes."
   - CTA button: "Start your free scan" -> sign up / upload

2. **How it works** (3-step visual)
   - Step 1: "Record a video" - walk around the room with your phone
   - Step 2: "We build your 3D model" - processing animation/graphic
   - Step 3: "Measure anything" - screenshot of viewer with measurements

3. **Example scan**
   - Embedded 3D viewer (iframe or inline) showing a demo scan
   - Interactive: visitors can orbit, zoom, see measurements
   - Use the existing 4-room scan as the demo

4. **Features list**
   - 3D point cloud reconstruction
   - Browser-based viewer (no software to install)
   - Measurement tools with real-unit calibration
   - Auto room dimension detection
   - Multiple output formats (PLY, OBJ, glTF)
   - Share results with a link

5. **Pricing section**
   - Free tier: 1 scan free
   - Per-scan: $9.99
   - 10-pack: $79.99
   - CTA: "Start free"

6. **Use cases**
   - Real estate: room measurements for listings
   - Renovation: measure before you demo
   - Insurance: document property condition
   - Architecture: as-built documentation

7. **Footer**
   - About Boss PDX
   - Contact / support email
   - Terms of service, privacy policy links

### First-Scan Onboarding
After sign-up, guide the user through their first scan:

1. **Welcome modal**: "Let's create your first 3D scan"
2. **Recording tips**: Quick animated guide (10 seconds) showing good technique
3. **Upload**: Drag and drop their video
4. **Processing**: Show estimated wait time, offer to email when done
5. **Results**: Auto-open viewer, trigger calibration flow (Spec 6)
6. **Success**: "Your first scan is ready! Here's what you can do..."

### Demo Mode
- Landing page has "Try the viewer" button
- Opens the demo scan in read-only viewer (no measurement save)
- Shows what customers will get

## Implementation Steps

1. **Design and build landing page HTML/CSS**
   - Dark theme consistent with existing UI (#0a0a0a background, #4a9eff accent)
   - Responsive: mobile-first (most customers will discover this on their phone)
   - Fast: no external CSS frameworks, minimal JS
   - Add as `LANDING_PAGE` template literal in `index.js`

2. **Move upload form to `/upload`**
   - Current `/` becomes the landing page
   - Upload form moves to `/upload` (auth-required, Spec 1)
   - Update all internal links

3. **Create demo scan viewer**
   - Serve existing scan at `/demo` with read-only viewer
   - Remove measurement save capability in demo mode
   - Add "Sign up to scan your own space" CTA overlay

4. **Build onboarding flow**
   - First-visit detection: check KV for `onboarded:{email}` flag
   - Show welcome modal with recording tips
   - Guide through upload -> processing -> viewing
   - Set `onboarded` flag after first scan completes

5. **Add pricing section**
   - Static content on landing page
   - "Start free" buttons link to sign-up
   - Integrate with Stripe Checkout links (Spec 5)

6. **Add basic SEO**
   - Proper `<title>`, `<meta description>`, OpenGraph tags
   - Structured data for the product
   - `robots.txt` and `sitemap.xml` served by the Worker

7. **Add legal pages**
   - `/terms` - Terms of Service
   - `/privacy` - Privacy Policy
   - Minimal but required for a paid product

## Files to Change
- `worker/src/index.js` - landing page, route changes, demo viewer, onboarding, legal pages
- `worker/wrangler.toml` - no changes needed

## Dependencies
- Spec 1 (Auth) for sign-up flow from landing page
- Spec 5 (Billing) for pricing CTAs
- Can be built independently with placeholder sign-up links

## Testing
- Load landing page on mobile, verify responsive layout
- Click "Try the viewer", verify demo scan opens in read-only mode
- Sign up as new user, verify onboarding flow triggers
- Complete first scan, verify onboarding flag set (doesn't show again)
- Check all links work: pricing, sign up, demo, terms, privacy
- Verify page loads fast (< 2s on 3G)
