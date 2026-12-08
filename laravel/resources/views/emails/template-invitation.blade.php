@extends('emails.layout')
@section('content')
  <h1 style="margin:0 0 12px;font-size:25px;line-height:1.25">A design was shared with you</h1>
  <p>{{ $inviterName }} invited you to view and use <strong>{{ $template->title }}</strong> on PryntKit.</p>
  <p style="margin:26px 0"><a href="{{ $invitationUrl }}" style="display:inline-block;padding:13px 22px;border-radius:12px;background:#0754d8;color:#fff;text-decoration:none;font-weight:700">Open invitation</a></p>
  <p style="font-size:13px;color:#6b7280">If the button does not work, copy this link into your browser:<br><a href="{{ $invitationUrl }}" style="color:#0754d8;word-break:break-all">{{ $invitationUrl }}</a></p>
@endsection
