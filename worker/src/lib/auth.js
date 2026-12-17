/**
 * Auth middleware using Cloudflare Access JWT.
 * Validates CF-Access-JWT-Assertion header and extracts user email.
 * Falls back to allowing unauthenticated access on bypass routes.
 */

const BYPASS_PATHS = [
  '/',
  '/demo',
  '/terms',
  '/privacy',
];

const BYPASS_PREFIXES = [
  '/api/download/results/',
  '/api/callback/',
  '/api/result/',
  '/api/job/',
  '/api/stripe/webhook',
];

function isPublicRoute(pathname) {
  if (BYPASS_PATHS.includes(pathname)) return true;
  for (const prefix of BYPASS_PREFIXES) {
    if (pathname.startsWith(prefix)) return true;
  }
  // Share token access to viewer
  return false;
}

/**
 * Decode and verify Cloudflare Access JWT.
 * In production, you'd verify against the certs endpoint.
 * For now, we trust the JWT payload since Cloudflare Access sets it.
 */
function decodeJWT(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return payload;
  } catch {
    return null;
  }
}

export async function authenticateRequest(request, env) {
  const url = new URL(request.url);

  if (isPublicRoute(url.pathname)) {
    return { authenticated: false, user: null };
  }

  // Check CF-Access-JWT-Assertion header (set by Cloudflare Access)
  const jwt = request.headers.get('CF-Access-JWT-Assertion');
  if (!jwt) {
    // Check for share token on viewer routes
    if (url.pathname.startsWith('/view/')) {
      const token = url.searchParams.get('token');
      if (token) {
        const jobId = url.pathname.split('/')[2];
        const valid = await validateShareToken(env, jobId, token);
        if (valid) return { authenticated: true, user: null, shareAccess: jobId };
      }
    }
    return { authenticated: false, user: null, requiresAuth: true };
  }

  const payload = decodeJWT(jwt);
  if (!payload || !payload.email) {
    return { authenticated: false, user: null, requiresAuth: true };
  }

  // Look up or create user in KV
  let user = await getUser(env, payload.email);
  if (!user) {
    user = await createUser(env, payload.email, payload.name || payload.email.split('@')[0]);
  }

  return { authenticated: true, user };
}

export async function getUser(env, email) {
  if (!env.USERS) return null;
  const data = await env.USERS.get(`user:${email}`);
  return data ? JSON.parse(data) : null;
}

export async function createUser(env, email, name) {
  if (!env.USERS) return { email, name, plan: 'free', createdAt: new Date().toISOString() };
  const user = {
    email,
    name,
    plan: 'free',
    createdAt: new Date().toISOString(),
    onboarded: false,
    notifyEmail: true,
  };
  await env.USERS.put(`user:${email}`, JSON.stringify(user));
  await env.USERS.put(`user-jobs:${email}`, JSON.stringify([]));
  await env.USERS.put(`credits:${email}`, JSON.stringify({
    balance: 1,
    totalPurchased: 0,
    totalUsed: 0,
    freeUsed: false,
    transactions: [{ type: 'grant', amount: 1, reason: 'free_trial', at: new Date().toISOString() }],
  }));
  return user;
}

export async function getUserJobs(env, email) {
  if (!env.USERS) return [];
  const data = await env.USERS.get(`user-jobs:${email}`);
  return data ? JSON.parse(data) : [];
}

export async function addUserJob(env, email, jobId) {
  if (!env.USERS) return;
  const jobs = await getUserJobs(env, email);
  jobs.unshift(jobId);
  await env.USERS.put(`user-jobs:${email}`, JSON.stringify(jobs));
}

export async function getCredits(env, email) {
  if (!env.USERS) return { balance: 999, totalPurchased: 0, totalUsed: 0, transactions: [] };
  const data = await env.USERS.get(`credits:${email}`);
  return data ? JSON.parse(data) : { balance: 0, totalPurchased: 0, totalUsed: 0, transactions: [] };
}

export async function deductCredit(env, email, jobId) {
  const credits = await getCredits(env, email);
  if (credits.balance <= 0) return false;
  credits.balance -= 1;
  credits.totalUsed += 1;
  credits.transactions.push({ type: 'debit', amount: 1, jobId, at: new Date().toISOString() });
  await env.USERS.put(`credits:${email}`, JSON.stringify(credits));
  return true;
}

export async function refundCredit(env, email, jobId, reason) {
  const credits = await getCredits(env, email);
  credits.balance += 1;
  credits.transactions.push({ type: 'refund', amount: 1, jobId, reason, at: new Date().toISOString() });
  await env.USERS.put(`credits:${email}`, JSON.stringify(credits));
}

export async function addCredits(env, email, amount, stripeSessionId) {
  const credits = await getCredits(env, email);
  credits.balance += amount;
  credits.totalPurchased += amount;
  credits.transactions.push({ type: 'purchase', amount, stripeSessionId, at: new Date().toISOString() });
  await env.USERS.put(`credits:${email}`, JSON.stringify(credits));
}

export async function generateShareToken(env, jobId) {
  const token = crypto.randomUUID();
  const key = `shares/${jobId}.json`;
  const existing = await env.BUCKET.get(key);
  const tokens = existing ? JSON.parse(await existing.text()) : [];
  tokens.push({ token, createdAt: new Date().toISOString() });
  await env.BUCKET.put(key, JSON.stringify(tokens), { httpMetadata: { contentType: 'application/json' } });
  return token;
}

export async function validateShareToken(env, jobId, token) {
  const key = `shares/${jobId}.json`;
  const obj = await env.BUCKET.get(key);
  if (!obj) return false;
  const tokens = JSON.parse(await obj.text());
  return tokens.some(t => t.token === token);
}

export async function isJobOwner(env, email, jobId) {
  const jobObj = await env.BUCKET.get(`jobs/${jobId}.json`);
  if (!jobObj) return false;
  const job = JSON.parse(await jobObj.text());
  return job.owner === email;
}
