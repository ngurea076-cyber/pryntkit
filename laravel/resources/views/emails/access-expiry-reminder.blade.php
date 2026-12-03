@extends('emails.layout')
@section('content')
  <h1 style="margin:0 0 12px;font-size:25px">Your access expires tomorrow</h1>
  <p>Hi {{ $user->name }}, your access to <strong>{{ $template->title }}</strong> expires in about 24 hours, on {{ $expiresAt }}.</p>
  <p>Your saved design will stay in your account. Renew access if you need more time to edit or download.</p>
  <p style="margin:26px 0"><a href="{{ rtrim(config('app.frontend_url'), '/') }}/templates/{{ $template->slug }}" style="display:inline-block;padding:13px 22px;border-radius:999px;background:#0754d8;color:#fff;text-decoration:none;font-weight:700">View template</a></p>
@endsection
