<?php

namespace App\Http\Controllers;

use App\Models\ContactMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ContactController extends Controller
{
    /** Public contact form. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:40'],
            'topic' => ['required', 'string', 'max:80'],
            'message' => ['required', 'string', 'max:2000'],
        ]);

        ContactMessage::create([
            ...$data,
            'user_id' => $request->user()?->id,
            'status' => 'NEW',
            'ip_address' => $request->ip(),
        ]);

        return response()->json(['ok' => true], 201);
    }

    public function index(): JsonResponse
    {
        return response()->json(
            ContactMessage::query()->orderByDesc('created_at')->limit(200)->get()->map(fn (ContactMessage $m) => [
                'id' => $m->id, 'name' => $m->name, 'email' => $m->email, 'phone' => $m->phone,
                'topic' => $m->topic, 'message' => $m->message, 'status' => $m->status,
                'createdAt' => $m->created_at,
            ])->all()
        );
    }

    public function update(Request $request, ContactMessage $message): JsonResponse
    {
        $data = $request->validate(['status' => ['required', Rule::in(['NEW', 'READ', 'ARCHIVED'])]]);
        $message->forceFill($data)->save();

        return response()->json(['ok' => true]);
    }
}
