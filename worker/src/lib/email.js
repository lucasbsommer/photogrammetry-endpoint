/**
 * Email notifications via Resend API.
 */

export async function sendEmail(env, to, subject, html) {
  if (!env.RESEND_API_KEY) {
    console.log(`Email skipped (no RESEND_API_KEY): to=${to} subject=${subject}`);
    return;
  }

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Boss PDX Scans <scans@bosspdx.com>',
      to: [to],
      subject,
      html,
    }),
  });

  if (!res.ok) {
    console.error(`Resend error: ${res.status} ${await res.text()}`);
  }
}

export async function sendScanReadyEmail(env, to, jobId, origin) {
  const viewerUrl = `${origin}/view/${jobId}`;
  await sendEmail(env, to, 'Your 3D scan is ready', `
    <div style="font-family: -apple-system, sans-serif; max-width: 500px; margin: 0 auto; color: #333;">
      <h2 style="color: #111;">Your 3D scan is ready</h2>
      <p>Your video has been processed into a 3D model. You can now view it, take measurements, and download the files.</p>
      <a href="${viewerUrl}" style="display: inline-block; background: #4a9eff; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; margin: 16px 0;">View your 3D scan</a>
      <p style="color: #888; font-size: 0.85rem;">Or copy this link: ${viewerUrl}</p>
      <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
      <p style="color: #aaa; font-size: 0.8rem;">Boss PDX Scans</p>
    </div>
  `);
}

export async function sendScanFailedEmail(env, to, jobId, errorMessage, origin) {
  const retryUrl = `${origin}/dashboard`;
  await sendEmail(env, to, 'Your scan could not be processed', `
    <div style="font-family: -apple-system, sans-serif; max-width: 500px; margin: 0 auto; color: #333;">
      <h2 style="color: #111;">Scan processing failed</h2>
      <p>We were unable to process your video into a 3D model.</p>
      <p style="background: #fff3f3; border: 1px solid #fcc; border-radius: 8px; padding: 12px; color: #c33;">${errorMessage || 'An unexpected error occurred during processing.'}</p>
      <p><strong>What you can try:</strong></p>
      <ul>
        <li>Record with slower, steadier movement</li>
        <li>Ensure good, even lighting</li>
        <li>Keep at least 60% overlap between frames</li>
        <li>Record for at least 30 seconds</li>
      </ul>
      <a href="${retryUrl}" style="display: inline-block; background: #4a9eff; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; margin: 16px 0;">Try again</a>
      <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;">
      <p style="color: #aaa; font-size: 0.8rem;">Boss PDX Scans</p>
    </div>
  `);
}
