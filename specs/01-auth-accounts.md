# Spec 1: Auth + Accounts

## Goal
Add user authentication and a per-user dashboard so customers can sign up, log in, and manage their scans.

## Current State
- No auth at all. `upload.bosspdx.com` is publicly accessible.
- Job IDs are UUIDs stored in R2 at `jobs/{id}.json`. No user association.
- The Worker (`worker/src/index.js`) serves all routes from a single `fetch` handler.

## Architecture

### Auth Provider: Cloudflare Access + Workers KV
- Use **Cloudflare Access** for identity (email OTP or Google/GitHub social login). No passwords to manage.
- Access sets a `CF-Access-JWT-Assertion` header on every request. The Worker validates it.
- Store user profiles and job ownership in **Workers KV** namespace `USERS`:
  - `user:{email}` -> `{ email, name, createdAt, plan }`
  - `user-jobs:{email}` -> `[jobId1, jobId2, ...]` (list of owned job IDs)
- Each `jobs/{id}.json` in R2 gains an `owner` field (email).

### Routes

| Route | Auth | Description |
|-------|------|-------------|
| `/` | No | Landing page (Spec 7) |
| `/login` | Cloudflare Access | Redirects to Access login flow |
| `/dashboard` | Yes | List user's scans, status, links |
| `/upload` | Yes | Upload page (existing, moved from `/`) |
| `/view/{id}` | Yes (owner) | 3D viewer (existing) |
| `/api/*` | Yes (most) | API endpoints |
| `/api/download/results/{id}/*` | Shareable token | Allow sharing view links without login |

### Share Links
- Owner can generate a share token: `GET /api/share/{jobId}` returns a token
- Viewer accessible at `/view/{id}?token={shareToken}` without login
- Share tokens stored in R2 alongside the job: `shares/{jobId}.json`

## Implementation Steps

1. **Create Cloudflare Access application** for `upload.bosspdx.com`
   - Configure email OTP + Google login
   - Set policy: allow all authenticated users (self-service sign-up)
   - Bypass paths: `/`, `/api/download/results/*` (with token), static assets

2. **Add KV namespace** `USERS` to `wrangler.toml`

3. **Add auth middleware** to the Worker
   - Extract and validate `CF-Access-JWT-Assertion` JWT
   - Look up or create user in KV on first visit
   - Attach `user.email` to request context
   - Skip auth for bypassed routes

4. **Add `owner` field** to job creation (`/api/upload` handler)
   - Write email to `jobs/{id}.json`
   - Append job ID to `user-jobs:{email}` in KV

5. **Build `/dashboard` page**
   - List all jobs for the authenticated user
   - Show: job name (filename), status (polling RunPod), created date, viewer link
   - "Upload new" button

6. **Add share token endpoints**
   - `POST /api/share/{jobId}` - generate share token (owner only)
   - Validate token on `/view/{id}` when no auth present

7. **Lock down existing routes**
   - `/api/upload` requires auth
   - `/api/status/{id}` requires owner or share token
   - `/api/files/{id}` requires owner or share token
   - `/view/{id}` requires owner or share token

## Files to Change
- `worker/wrangler.toml` - add KV binding
- `worker/src/index.js` - auth middleware, dashboard page, share endpoints, owner checks
- Cloudflare dashboard - create Access application (or use Terraform/Wrangler)

## Dependencies
- None (can be built independently)

## Testing
- Sign up with email OTP, verify dashboard shows empty
- Upload a video, verify it appears in dashboard with status updates
- Generate share link, open in incognito, verify viewer works
- Try accessing someone else's scan without token, verify 403
