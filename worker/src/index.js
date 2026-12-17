/**
 * Boss PDX Photogrammetry Worker - Main Router
 * Routes requests to page templates and API handlers.
 */

import { corsHeaders, corsResponse } from './lib/cors.js';
import { authenticateRequest } from './lib/auth.js';
import { LANDING_PAGE } from './pages/landing.js';
import { UPLOAD_PAGE } from './pages/upload.js';
import { VIEWER_PAGE } from './pages/viewer.js';
import { DASHBOARD_PAGE } from './pages/dashboard.js';
import { TERMS_PAGE } from './pages/terms.js';
import { PRIVACY_PAGE } from './pages/privacy.js';
import {
  handleDashboard,
  handleUpload,
  handleCallback,
  handleCheckout,
  handleStripeWebhook,
  handleShare,
  handleCredits,
  handleOnboard,
  handleFiles,
  handleScale,
  handleStatus,
  handleDownload,
  handleResultUpload,
  handleJobUpdate,
  handleReprocess,
  handleAnalyze,
  handleRemesh,
  handleRemeshStatus,
} from './api/routes.js';

function html(content) {
  return new Response(content, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...corsHeaders },
  });
}

function unauthorized() {
  return Response.json(
    { error: 'Authentication required', login: '/login' },
    { status: 401, headers: corsHeaders }
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    // CORS preflight
    if (request.method === 'OPTIONS') {
      return corsResponse();
    }

    // Authenticate (checks CF-Access-JWT or share tokens)
    const auth = await authenticateRequest(request, env);

    // ---- Public pages ----
    if (path === '/' && request.method === 'GET') {
      return html(LANDING_PAGE);
    }
    if (path === '/terms' && request.method === 'GET') {
      return html(TERMS_PAGE);
    }
    if (path === '/privacy' && request.method === 'GET') {
      return html(PRIVACY_PAGE);
    }
    if (path === '/demo' && request.method === 'GET') {
      return html(VIEWER_PAGE);
    }
    if (path === '/login' && request.method === 'GET') {
      return html('<html><body style="background:#0a0a0a;color:#e0e0e0;font-family:-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h1>Sign in required</h1><p>This app uses Cloudflare Access for authentication.</p><p><a href="/" style="color:#4a9eff">Back to home</a></p></div></body></html>');
    }

    // ---- Auth-required pages ----
    if (path === '/dashboard' && request.method === 'GET') {
      if (!auth.authenticated || !auth.user) {
        // If no Cloudflare Access, serve dashboard anyway (it will fetch API and get 401)
        // In production with CF Access, users would be redirected to login automatically
      }
      return html(DASHBOARD_PAGE);
    }
    if (path === '/upload' && request.method === 'GET') {
      return html(UPLOAD_PAGE);
    }

    // 3D viewer page
    if (/^\/view\/[0-9a-f-]{36}\/?$/.test(path) && request.method === 'GET') {
      return html(VIEWER_PAGE);
    }

    // ---- API routes requiring auth ----
    if (path === '/api/dashboard' && request.method === 'GET') {
      if (!auth.authenticated || !auth.user) return unauthorized();
      return handleDashboard(request, env, auth.user);
    }
    if (path === '/api/upload' && request.method === 'POST') {
      if (!auth.authenticated || !auth.user) return unauthorized();
      return handleUpload(request, env, auth.user, url);
    }
    if (path === '/api/checkout' && request.method === 'POST') {
      if (!auth.authenticated || !auth.user) return unauthorized();
      return handleCheckout(request, env, auth.user, url);
    }
    if (path.startsWith('/api/share/') && request.method === 'POST') {
      if (!auth.authenticated || !auth.user) return unauthorized();
      return handleShare(request, env, auth.user, url);
    }
    if (path === '/api/credits' && request.method === 'GET') {
      if (!auth.authenticated || !auth.user) return unauthorized();
      return handleCredits(request, env, auth.user);
    }
    if (path === '/api/onboard' && request.method === 'POST') {
      if (!auth.authenticated || !auth.user) return unauthorized();
      return handleOnboard(request, env, auth.user);
    }
    if (path.startsWith('/api/reprocess/') && request.method === 'POST') {
      if (!auth.authenticated || !auth.user) return unauthorized();
      return handleReprocess(request, env, auth.user, url);
    }

    // ---- API routes with their own auth (tokens, webhooks) ----
    if (path.startsWith('/api/callback/') && request.method === 'POST') {
      return handleCallback(request, env, url);
    }
    if (path === '/api/stripe/webhook' && request.method === 'POST') {
      return handleStripeWebhook(request, env);
    }
    if (path.startsWith('/api/result/') && request.method === 'PUT') {
      return handleResultUpload(request, env, url);
    }
    if (path.startsWith('/api/job/') && request.method === 'PUT') {
      return handleJobUpdate(request, env, url);
    }

    // ---- API routes (open or with job-level auth) ----
    if (path.startsWith('/api/files/') && request.method === 'GET') {
      return handleFiles(request, env, url);
    }
    if (path.startsWith('/api/scale/')) {
      return handleScale(request, env, url);
    }
    if (path.startsWith('/api/status/') && request.method === 'GET') {
      return handleStatus(request, env, url);
    }
    if (path.startsWith('/api/download/') && request.method === 'GET') {
      return handleDownload(request, env, url);
    }
    if (path.startsWith('/api/analyze/') && request.method === 'POST') {
      return handleAnalyze(request, env, url);
    }
    if (path.startsWith('/api/remesh/') && request.method === 'POST') {
      return handleRemesh(request, env, url);
    }
    if (path.startsWith('/api/remesh-status/') && request.method === 'GET') {
      return handleRemeshStatus(request, env, url);
    }

    // ---- SEO ----
    if (path === '/robots.txt') {
      return new Response('User-agent: *\nAllow: /\nSitemap: ' + url.origin + '/sitemap.xml', {
        headers: { 'Content-Type': 'text/plain' },
      });
    }
    if (path === '/sitemap.xml') {
      return new Response(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + '<url><loc>' + url.origin + '/</loc></url>'
        + '<url><loc>' + url.origin + '/terms</loc></url>'
        + '<url><loc>' + url.origin + '/privacy</loc></url>'
        + '</urlset>',
        { headers: { 'Content-Type': 'application/xml' } }
      );
    }

    return new Response('Not found', { status: 404, headers: corsHeaders });
  },
};
