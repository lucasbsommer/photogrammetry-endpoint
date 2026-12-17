export const LANDING_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Boss PDX - Turn Any Video Into a 3D Model</title>
<meta name="description" content="Walk through a room with your phone. Get accurate 3D measurements in minutes. No special equipment needed.">
<meta property="og:title" content="Boss PDX - Video to 3D Scanning">
<meta property="og:description" content="Turn any video into a measurable 3D model. Try your first scan free.">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html{scroll-behavior:smooth}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#0a0a0a;color:#e0e0e0;line-height:1.6;overflow-x:hidden}
a{color:#4a9eff;text-decoration:none}
a:hover{text-decoration:underline}

/* Nav */
.nav{position:fixed;top:0;left:0;right:0;z-index:100;background:rgba(10,10,10,0.92);backdrop-filter:blur(12px);border-bottom:1px solid #1a1a1a;padding:0 24px;display:flex;align-items:center;justify-content:space-between;height:56px}
.nav-logo{font-size:1.15rem;font-weight:700;color:#fff;letter-spacing:-0.02em}
.nav-links{display:flex;gap:16px;align-items:center}
.nav-links a{font-size:0.9rem;color:#aaa;transition:color 0.15s}
.nav-links a:hover{color:#fff;text-decoration:none}
.nav-links .btn-sm{background:#4a9eff;color:#fff;padding:6px 16px;border-radius:8px;font-weight:600;font-size:0.85rem}
.nav-links .btn-sm:hover{background:#3b8de6}

/* Sections */
section{padding:96px 24px}
.wrap{max-width:1040px;margin:0 auto}
.section-label{text-transform:uppercase;font-size:0.75rem;letter-spacing:0.1em;color:#4a9eff;font-weight:600;margin-bottom:12px}
.section-title{font-size:clamp(1.5rem,4vw,2.2rem);font-weight:700;color:#fff;margin-bottom:16px;line-height:1.2}
.section-sub{color:#888;font-size:1rem;max-width:560px}

/* Hero */
.hero{padding:140px 24px 96px;text-align:center;position:relative}
.hero::after{content:'';position:absolute;top:0;left:50%;transform:translateX(-50%);width:600px;height:600px;background:radial-gradient(circle,rgba(74,158,255,0.06) 0%,transparent 70%);pointer-events:none}
.hero h1{font-size:clamp(2rem,6vw,3.5rem);font-weight:800;color:#fff;line-height:1.1;margin-bottom:20px;letter-spacing:-0.03em}
.hero p{font-size:clamp(1rem,2.5vw,1.25rem);color:#999;max-width:520px;margin:0 auto 36px}
.btn-primary{display:inline-block;background:#4a9eff;color:#fff;font-weight:700;font-size:1.05rem;padding:14px 36px;border-radius:12px;transition:background 0.15s,transform 0.1s;border:none;cursor:pointer}
.btn-primary:hover{background:#3b8de6;text-decoration:none;transform:translateY(-1px)}
.hero-note{margin-top:16px;font-size:0.85rem;color:#666}

/* Steps */
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:32px;margin-top:48px}
.step{text-align:center;padding:32px 20px;background:#111;border:1px solid #1a1a1a;border-radius:16px;transition:border-color 0.2s}
.step:hover{border-color:#333}
.step-icon{font-size:2.5rem;margin-bottom:16px;display:block}
.step-num{display:inline-block;background:#4a9eff;color:#fff;width:28px;height:28px;border-radius:50%;font-size:0.8rem;font-weight:700;line-height:28px;margin-bottom:12px}
.step h3{color:#fff;font-size:1.05rem;margin-bottom:8px}
.step p{color:#888;font-size:0.88rem}

/* Features */
.features-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:20px;margin-top:48px}
.feature{padding:28px 24px;background:#111;border:1px solid #1a1a1a;border-radius:14px;transition:border-color 0.2s}
.feature:hover{border-color:#333}
.feature-icon{font-size:1.6rem;margin-bottom:12px;display:block}
.feature h3{color:#fff;font-size:1rem;margin-bottom:6px}
.feature p{color:#888;font-size:0.88rem}

/* Pricing */
.pricing-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:24px;margin-top:48px;align-items:start}
.price-card{background:#111;border:1px solid #1a1a1a;border-radius:16px;padding:32px 28px;text-align:center;transition:border-color 0.2s}
.price-card:hover{border-color:#333}
.price-card.featured{border-color:#4a9eff;position:relative}
.price-card.featured::before{content:'Best value';position:absolute;top:-12px;left:50%;transform:translateX(-50%);background:#4a9eff;color:#fff;font-size:0.72rem;font-weight:700;padding:3px 14px;border-radius:20px;text-transform:uppercase;letter-spacing:0.05em}
.price-card h3{color:#fff;font-size:1.15rem;margin-bottom:8px}
.price-amount{font-size:2.2rem;font-weight:800;color:#fff;margin:16px 0 4px}
.price-amount span{font-size:0.9rem;font-weight:400;color:#888}
.price-desc{color:#888;font-size:0.85rem;margin-bottom:24px}
.price-card .btn-primary{width:100%;text-align:center;font-size:0.95rem;padding:12px}
.price-card .btn-outline{display:block;width:100%;text-align:center;padding:12px;border:1px solid #333;border-radius:12px;color:#ccc;font-weight:600;font-size:0.95rem;transition:border-color 0.15s}
.price-card .btn-outline:hover{border-color:#4a9eff;color:#fff;text-decoration:none}

/* Use Cases */
.usecases{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:20px;margin-top:48px}
.usecase{padding:28px 24px;background:#111;border:1px solid #1a1a1a;border-radius:14px}
.usecase-icon{font-size:1.8rem;margin-bottom:12px;display:block}
.usecase h3{color:#fff;font-size:1rem;margin-bottom:6px}
.usecase p{color:#888;font-size:0.85rem}

/* Demo */
.demo-frame{margin-top:40px;border-radius:16px;overflow:hidden;border:1px solid #222;background:#111;aspect-ratio:16/9;position:relative;display:flex;align-items:center;justify-content:center}
.demo-frame iframe{width:100%;height:100%;border:none}
.demo-overlay{position:absolute;bottom:0;left:0;right:0;padding:16px 20px;background:linear-gradient(transparent,rgba(10,10,10,0.95));display:flex;align-items:center;justify-content:space-between}
.demo-overlay span{font-size:0.85rem;color:#aaa}
.demo-overlay a{font-size:0.85rem}

/* Footer */
footer{border-top:1px solid #1a1a1a;padding:48px 24px;text-align:center}
footer .wrap{display:flex;flex-direction:column;align-items:center;gap:16px}
footer .footer-links{display:flex;gap:24px;flex-wrap:wrap;justify-content:center}
footer .footer-links a{color:#666;font-size:0.85rem}
footer .footer-links a:hover{color:#aaa}
footer .copy{color:#444;font-size:0.78rem}

@media(max-width:600px){
  section{padding:64px 16px}
  .hero{padding:100px 16px 64px}
  .nav{padding:0 16px}
  .pricing-grid{grid-template-columns:1fr}
}
</style>
</head>
<body>

<nav class="nav">
  <div class="nav-logo">Boss PDX</div>
  <div class="nav-links">
    <a href="/dashboard">Log in</a>
    <a href="/dashboard" class="btn-sm">Sign up</a>
  </div>
</nav>

<section class="hero">
  <div class="wrap">
    <h1>Turn any video into<br>a 3D model</h1>
    <p>Walk through a room with your phone. Get accurate 3D measurements in minutes. No special equipment needed.</p>
    <a href="/dashboard" class="btn-primary">Start your free scan</a>
    <div class="hero-note">First scan is free, no credit card required</div>
  </div>
</section>

<section id="how">
  <div class="wrap">
    <div class="section-label">How it works</div>
    <div class="section-title">Three steps to a 3D model</div>
    <div class="section-sub">No fancy cameras, no laser scanners. Just your phone.</div>
    <div class="steps">
      <div class="step">
        <span class="step-icon">&#x1F4F1;</span>
        <span class="step-num">1</span>
        <h3>Record a video</h3>
        <p>Walk through the space with your phone. Keep it steady, overlap your shots, and cover every wall.</p>
      </div>
      <div class="step">
        <span class="step-icon">&#x2699;&#xFE0F;</span>
        <span class="step-num">2</span>
        <h3>We build your model</h3>
        <p>Our cloud pipeline reconstructs a full 3D point cloud from your footage in 20 to 60 minutes.</p>
      </div>
      <div class="step">
        <span class="step-icon">&#x1F4CF;</span>
        <span class="step-num">3</span>
        <h3>Measure anything</h3>
        <p>Open the interactive viewer, calibrate with one known measurement, and get real dimensions.</p>
      </div>
    </div>
  </div>
</section>

<section id="demo" style="background:#080808">
  <div class="wrap">
    <div class="section-label">See it in action</div>
    <div class="section-title">Interactive demo</div>
    <div class="section-sub">Explore a real scan. Drag to rotate, scroll to zoom, right-drag to pan.</div>
    <div class="demo-frame">
      <iframe src="/view/ed88d654-5b86-45aa-b8c5-7797250f45bb" loading="lazy" title="Demo 3D scan"></iframe>
      <div class="demo-overlay">
        <span>Live 3D viewer</span>
        <a href="/view/ed88d654-5b86-45aa-b8c5-7797250f45bb" target="_blank">Open full screen</a>
      </div>
    </div>
  </div>
</section>

<section id="features">
  <div class="wrap">
    <div class="section-label">Features</div>
    <div class="section-title">Everything you need to scan and measure</div>
    <div class="features-grid">
      <div class="feature">
        <span class="feature-icon">&#x2601;&#xFE0F;</span>
        <h3>3D point cloud reconstruction</h3>
        <p>Dense photogrammetry pipeline powered by COLMAP. Millions of points from a simple phone video.</p>
      </div>
      <div class="feature">
        <span class="feature-icon">&#x1F310;</span>
        <h3>Browser-based viewer</h3>
        <p>No software to install. View, orbit, and inspect your 3D model right in the browser on any device.</p>
      </div>
      <div class="feature">
        <span class="feature-icon">&#x1F4CF;</span>
        <h3>Measurement tools</h3>
        <p>Click any two points to measure distance. Calibrate with one known length to get real-world units.</p>
      </div>
      <div class="feature">
        <span class="feature-icon">&#x1F4D0;</span>
        <h3>Auto room dimensions</h3>
        <p>Automatic wall, floor, and ceiling detection with computed room dimensions and ceiling height.</p>
      </div>
      <div class="feature">
        <span class="feature-icon">&#x1F4E6;</span>
        <h3>Multiple export formats</h3>
        <p>Download your model as PLY, OBJ, or glTF. Compatible with Blender, SketchUp, and other 3D tools.</p>
      </div>
      <div class="feature">
        <span class="feature-icon">&#x1F517;</span>
        <h3>Shareable links</h3>
        <p>Generate a link to share your 3D scan with clients, contractors, or team members. No login needed.</p>
      </div>
    </div>
  </div>
</section>

<section id="pricing" style="background:#080808">
  <div class="wrap">
    <div class="section-label">Pricing</div>
    <div class="section-title">Simple, transparent pricing</div>
    <div class="section-sub">Start with a free scan. Pay as you go, or save with a pack.</div>
    <div class="pricing-grid">
      <div class="price-card">
        <h3>Free</h3>
        <div class="price-amount">$0</div>
        <div class="price-desc">1 scan included, no credit card required</div>
        <a href="/dashboard" class="btn-outline">Get started</a>
      </div>
      <div class="price-card">
        <h3>Single Scan</h3>
        <div class="price-amount">$9.99</div>
        <div class="price-desc">One scan, full access to viewer and exports</div>
        <a href="/dashboard" class="btn-outline">Buy a scan</a>
      </div>
      <div class="price-card featured">
        <h3>10-Pack</h3>
        <div class="price-amount">$79.99 <span>($8/scan)</span></div>
        <div class="price-desc">10 scans, 20% savings, credits never expire</div>
        <a href="/dashboard" class="btn-primary">Buy 10-Pack</a>
      </div>
    </div>
  </div>
</section>

<section id="usecases">
  <div class="wrap">
    <div class="section-label">Use cases</div>
    <div class="section-title">Built for people who need real measurements</div>
    <div class="usecases">
      <div class="usecase">
        <span class="usecase-icon">&#x1F3E0;</span>
        <h3>Real estate</h3>
        <p>Accurate room measurements for listings, floor plans, and virtual tours. Walk the property once.</p>
      </div>
      <div class="usecase">
        <span class="usecase-icon">&#x1F528;</span>
        <h3>Renovation</h3>
        <p>Measure before you demolish. Get wall-to-wall dimensions, ceiling heights, and window placements.</p>
      </div>
      <div class="usecase">
        <span class="usecase-icon">&#x1F4CB;</span>
        <h3>Insurance</h3>
        <p>Document property condition with a detailed 3D record. Measure and annotate from your desk.</p>
      </div>
      <div class="usecase">
        <span class="usecase-icon">&#x1F3D7;&#xFE0F;</span>
        <h3>Architecture</h3>
        <p>As-built documentation from a quick walkthrough. Export to your CAD tools for design work.</p>
      </div>
    </div>
  </div>
</section>

<footer>
  <div class="wrap">
    <div class="nav-logo">Boss PDX</div>
    <div class="footer-links">
      <a href="/terms">Terms of Service</a>
      <a href="/privacy">Privacy Policy</a>
      <a href="mailto:support@bosspdx.com">Contact</a>
    </div>
    <div class="copy">Boss PDX. All rights reserved.</div>
  </div>
</footer>

</body>
</html>`;
