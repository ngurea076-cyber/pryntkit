@extends('emails.layout')
@section('content')
  <h1 style="margin:0 0 12px;font-size:25px;line-height:1.25">Welcome, {{ $user->name }}!</h1>
  <p>Your PryntKit account is ready. Verify your email address to keep your account secure and get started.</p>
  <p style="margin:26px 0"><a href="{{ $verificationUrl }}" style="display:inline-block;padding:13px 22px;border-radius:999px;background:#0754d8;color:#fff;text-decoration:none;font-weight:700">Verify email address</a></p>
  <p style="font-size:13px;color:#6b7280">If the button does not work, copy this link into your browser:<br><a href="{{ $verificationUrl }}" style="color:#0754d8;word-break:break-all">{{ $verificationUrl }}</a></p>
  <p>We’re glad you’re here.<br>The PryntKit team</p>
@endsection
