import type { EmailConfig } from "next-auth/providers";

/*
 * Custom sendVerificationRequest for the Resend provider.
 *
 * Sends both a tappable magic-link URL *and* the plaintext OTP code to
 * the user. The OTP path is what iOS PWA users rely on — Mail opens links
 * in Safari (not the installed app), and the installed app's cookie jar
 * is partitioned separately from Safari's, so the link path silently
 * strands PWA users signed in on the wrong surface. Typing the code
 * into /signin/check-email keeps the session inside the PWA context.
 *
 * Why we render our own HTML + call Resend's REST API directly instead
 * of extending the default: the default template shows only a link and
 * has no slot for an OTP. Reaching into Auth.js internals for html/text
 * helpers is brittle; a 20-line template is not.
 */

type Params = {
  identifier: string;
  url: string;
  token: string;
  provider: EmailConfig;
  expires: Date;
};

export async function sendVerificationRequest(params: Params): Promise<void> {
  const { identifier: to, url, token, provider } = params;
  const { host } = new URL(url);

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.apiKey ?? ""}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: provider.from,
      to,
      subject: `Sign in to Disciplina — code ${token}`,
      html: renderHtml({ url, host, token }),
      text: renderText({ url, host, token }),
    }),
  });

  if (!res.ok) {
    throw new Error(`Resend error: ${JSON.stringify(await res.json().catch(() => ({})))}`);
  }
}

function renderHtml({ url, host, token }: { url: string; host: string; token: string }): string {
  // Inline styles only — most email clients strip <style> blocks and don't
  // load remote fonts. Palette values match src/lib/design/colors.ts.
  return `<!doctype html>
<html>
<head><meta charset="utf-8" /><title>Sign in to Disciplina</title></head>
<body style="margin:0;padding:0;background:#0d0c0a;color:#d8d1c2;font-family:Georgia,'Times New Roman',serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0d0c0a;padding:48px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;width:100%;">
          <tr><td style="font-family:'Helvetica Neue',Arial,sans-serif;font-size:10px;font-weight:500;letter-spacing:0.18em;text-transform:uppercase;color:#f5efde;padding-bottom:32px;">DISCIPLINA</td></tr>
          <tr><td style="font-size:28px;font-style:italic;font-weight:300;line-height:1.2;color:#d8d1c2;padding-bottom:20px;">Your sign-in code.</td></tr>
          <tr><td style="font-size:15px;font-style:italic;line-height:1.6;color:#a39d8e;padding-bottom:28px;">Enter this code in the Disciplina app. It expires in ten minutes.</td></tr>
          <tr><td style="font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:600;letter-spacing:0.15em;color:#f5efde;background:#161511;border:1px solid #2a2822;padding:20px 24px;text-align:center;">${token}</td></tr>
          <tr><td style="font-size:14px;font-style:italic;line-height:1.6;color:#6f6b60;padding-top:32px;padding-bottom:10px;">Already signed in on this device? Tap the link below.</td></tr>
          <tr><td style="padding-bottom:40px;"><a href="${url}" style="color:#b8b09c;text-decoration:underline;font-size:14px;">Sign in to ${host}</a></td></tr>
          <tr><td style="font-family:'Helvetica Neue',Arial,sans-serif;font-size:10px;letter-spacing:0.1em;color:#6f6b60;border-top:1px solid #2a2822;padding-top:20px;">If you didn't request this, you can ignore it.</td></tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderText({ url, host, token }: { url: string; host: string; token: string }): string {
  return [
    `Your Disciplina sign-in code: ${token}`,
    ``,
    `Enter this code in the Disciplina app. It expires in ten minutes.`,
    ``,
    `Or sign in directly on this device: ${url}`,
    ``,
    `(If you didn't request this, you can ignore it. Sent from ${host}.)`,
  ].join("\n");
}
