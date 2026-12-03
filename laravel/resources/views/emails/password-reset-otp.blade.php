@extends('emails.layout')
@section('content')
  <h1 style="margin:0 0 12px;font-size:25px">Reset your password</h1>
  <p>Enter this one-time code on the password reset page. It expires in 10 minutes.</p>
  <p style="margin:26px 0;padding:18px;border-radius:12px;background:#f2f6ff;text-align:center;font-size:32px;font-weight:700;letter-spacing:9px;color:#0754d8">{{ $code }}</p>
  <p>If you did not request a password reset, you can ignore this email. Your password will not change.</p>
@endsection
