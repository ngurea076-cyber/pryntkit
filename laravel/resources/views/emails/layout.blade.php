<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f4f7fb;color:#172033;font-family:Arial,Helvetica,sans-serif;line-height:1.55">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px;background:#f4f7fb">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#fff;border:1px solid #e4eaf2;border-radius:16px;overflow:hidden">
        <tr><td style="padding:24px 32px;border-bottom:1px solid #edf0f5"><a href="{{ config('app.url') }}" style="display:inline-block;text-decoration:none"><img src="{{ asset('images/main-logo.png') }}" width="160" alt="PryntKit" style="display:block;width:160px;max-width:100%;height:auto;border:0"></a></td></tr>
        <tr><td style="padding:30px 32px">@yield('content')</td></tr>
        <tr><td style="padding:20px 32px;background:#f8faff;color:#6b7280;font-size:12px">PryntKit &middot; Create something worth sharing.<br>Questions? Reply to this email or contact <a href="mailto:{{ config('mail.support_address') }}" style="color:#0754d8">{{ config('mail.support_address') }}</a>.</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>
