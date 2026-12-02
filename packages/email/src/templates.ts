export const BRAND_NAME = "PryntKit";

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

interface LayoutInput {
  preheader: string;
  heading: string;
  paragraphs: string[];
  action?: { label: string; url: string };
  footnote?: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** Shared table-based layout with inline styles for email-client compatibility. */
export function renderLayout(input: LayoutInput): { html: string; text: string } {
  const paragraphsHtml = input.paragraphs
    .map((p) => `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#3f3f46">${escapeHtml(p)}</p>`)
    .join("");
  const actionHtml = input.action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(input.action.url)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">${escapeHtml(input.action.label)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:13px;line-height:20px;color:#71717a">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">${escapeHtml(input.action.url)}</span></p>`
    : "";
  const footnoteHtml = input.footnote
    ? `<p style="margin:16px 0 0;font-size:13px;line-height:20px;color:#71717a">${escapeHtml(input.footnote)}</p>`
    : "";

  const html = `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:Segoe UI,Helvetica,Arial,sans-serif">
<span style="display:none;max-height:0;overflow:hidden">${escapeHtml(input.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:12px;padding:32px" cellpadding="0" cellspacing="0"><tr><td>
<p style="margin:0 0 24px;font-weight:700;font-size:18px;color:#0f766e">${BRAND_NAME}</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;color:#18181b">${escapeHtml(input.heading)}</h1>
${paragraphsHtml}${actionHtml}${footnoteHtml}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;color:#a1a1aa">${BRAND_NAME} - Nairobi, Kenya</p>
</td></tr></table></body></html>`;

  const text = [
    input.heading,
    "",
    ...input.paragraphs,
    ...(input.action ? ["", `${input.action.label}: ${input.action.url}`] : []),
    ...(input.footnote ? ["", input.footnote] : []),
    "",
    `- ${BRAND_NAME}`,
  ].join("\n");

  return { html, text };
}

export function verificationEmail(name: string, url: string): RenderedEmail {
  return {
    subject: `Verify your email for ${BRAND_NAME}`,
    ...renderLayout({
      preheader: "Confirm your email address to finish creating your account.",
      heading: `Welcome, ${name}`,
      paragraphs: ["Confirm your email address to start customizing templates and ordering prints."],
      action: { label: "Verify email", url },
      footnote: "This link expires in 1 hour. If you did not create an account, you can ignore this email.",
    }),
  };
}

export function passwordResetEmail(name: string, url: string): RenderedEmail {
  return {
    subject: `Reset your ${BRAND_NAME} password`,
    ...renderLayout({
      preheader: "Use this link to choose a new password.",
      heading: "Reset your password",
      paragraphs: [`Hi ${name}, we received a request to reset your password.`],
      action: { label: "Choose a new password", url },
      footnote: "This link expires in 1 hour. If you did not request this, your password is unchanged.",
    }),
  };
}

export function deleteAccountEmail(name: string, url: string): RenderedEmail {
  return {
    subject: `Confirm deletion of your ${BRAND_NAME} account`,
    ...renderLayout({
      preheader: "Confirm that you want to permanently delete your account.",
      heading: "Confirm account deletion",
      paragraphs: [
        `Hi ${name}, we received a request to delete your account.`,
        "Deleting your account removes your saved designs and profile. Records we must keep for tax and accounting (orders, payments, invoices) are retained as required by law.",
      ],
      action: { label: "Delete my account", url },
      footnote: "If you did not request this, ignore this email and consider changing your password.",
    }),
  };
}
