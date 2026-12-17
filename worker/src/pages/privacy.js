export const PRIVACY_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Privacy Policy - Boss PDX</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0a0a0a; color: #ccc; min-height: 100vh; }
.container { max-width: 680px; margin: 0 auto; padding: 2rem; }
h1 { color: #fff; margin-bottom: 0.5rem; }
.date { color: #888; margin-bottom: 2rem; }
h2 { color: #e0e0e0; margin: 2rem 0 0.5rem; font-size: 1.1rem; }
p, li { line-height: 1.7; margin-bottom: 0.5rem; font-size: 0.95rem; }
ul { padding-left: 1.5rem; }
a { color: #4a9eff; text-decoration: none; }
a:hover { text-decoration: underline; }
nav { padding: 1rem 2rem; border-bottom: 1px solid #1a1a1a; }
nav a { color: #ccc; margin-right: 1.5rem; }
</style>
</head>
<body>
<nav><a href="/">Boss PDX</a><a href="/dashboard">Dashboard</a></nav>
<div class="container">
<h1>Privacy Policy</h1>
<p class="date">Last updated: December 2026</p>

<h2>Information We Collect</h2>
<p>When you create an account, we collect your email address. When you use the service, we collect the video files you upload and the 3D models generated from them.</p>

<h2>How We Use Your Information</h2>
<ul>
<li>To provide the 3D scanning service</li>
<li>To send you notifications about your scan status</li>
<li>To process payments</li>
<li>To improve the service</li>
</ul>

<h2>Data Storage</h2>
<p>Your videos and 3D models are stored on Cloudflare R2 (encrypted at rest). Payment information is handled by Stripe and never stored on our servers.</p>

<h2>Data Sharing</h2>
<p>We do not sell your data. We share data only with:</p>
<ul>
<li>Cloudflare (hosting and storage)</li>
<li>RunPod (GPU processing - videos are processed and deleted from their servers)</li>
<li>Stripe (payment processing)</li>
<li>Resend (email notifications)</li>
</ul>

<h2>Data Retention</h2>
<p>Your uploaded videos and generated 3D models are retained for as long as your account is active. You can request deletion of your data at any time.</p>

<h2>Your Rights</h2>
<p>You can request access to, correction of, or deletion of your personal data by contacting us.</p>

<h2>Cookies</h2>
<p>We use Cloudflare Access cookies for authentication. We do not use tracking cookies or third-party analytics.</p>

<h2>Contact</h2>
<p>Privacy questions: <a href="mailto:support@bosspdx.com">support@bosspdx.com</a></p>
</div>
</body>
</html>`;
