@extends('emails.layout')
@section('content')
  <p style="margin:0 0 8px;color:#0754d8;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase">A PryntKit offer</p>
  <h1 style="margin:0 0 12px;font-size:25px">{{ $campaign->name }}</h1>
  <p style="font-size:20px;font-weight:700;color:#0754d8">{{ $campaign->label() }}</p>
  @if ($campaign->description)<p>{{ $campaign->description }}</p>@endif
  @if ($campaign->code)<p>Offer code: <strong style="padding:5px 9px;border-radius:6px;background:#f2f6ff;font-family:monospace">{{ $campaign->code }}</strong></p>@endif
  <p>See the current templates and offers on PryntKit.</p>
  @if ($campaign->ends_at)<p style="font-size:13px;color:#6b7280">Offer ends {{ $campaign->ends_at->timezone('Africa/Nairobi')->format('j M Y, g:i a') }}.</p>@endif
  <p style="margin:26px 0"><a href="{{ rtrim(config('app.frontend_url'), '/') }}/templates" style="display:inline-block;padding:13px 22px;border-radius:999px;background:#0754d8;color:#fff;text-decoration:none;font-weight:700">Explore templates</a></p>
  <p style="font-size:12px;color:#6b7280">You received this because you opted in to PryntKit offers. <a href="{{ $unsubscribeUrl }}" style="color:#0754d8">Unsubscribe</a>.</p>
@endsection
