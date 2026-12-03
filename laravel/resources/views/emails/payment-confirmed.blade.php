@extends('emails.layout')
@section('content')
  <h1 style="margin:0 0 12px;font-size:25px">Payment confirmed</h1>
  <p>Thanks, {{ $order->user?->name ?? 'there' }}. Your payment was confirmed and your template access is ready.</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="margin:20px 0;border-collapse:collapse">
    @foreach ($items as $item)
      <tr><td style="border-bottom:1px solid #edf0f5">{{ $item['description'] }}</td><td align="right" style="border-bottom:1px solid #edf0f5">Access until {{ $item['expiresAt'] }}</td></tr>
    @endforeach
    <tr><td style="padding-top:14px;font-weight:700">Total paid</td><td align="right" style="padding-top:14px;font-weight:700">{{ $order->currency }} {{ number_format($order->total_cents / 100, 2) }}</td></tr>
  </table>
  <p style="margin:26px 0"><a href="{{ rtrim(config('app.frontend_url'), '/') }}/dashboard/purchases" style="display:inline-block;padding:13px 22px;border-radius:999px;background:#0754d8;color:#fff;text-decoration:none;font-weight:700">View your purchases</a></p>
  <p style="font-size:13px;color:#6b7280">Order reference: {{ $order->id }}</p>
@endsection
