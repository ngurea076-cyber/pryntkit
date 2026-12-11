<?php

namespace App\Http\Controllers;

use App\Models\ContactMessage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Throwable;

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

    /** Signed-in support form with a private image attachment and support mailbox delivery. */
    public function support(Request $request): JsonResponse
    {
        $data = $request->validate([
            'type' => ['required', Rule::in(['ENQUIRY', 'REQUEST', 'COMPLAINT'])],
            'subject' => ['required', 'string', 'max:60'],
            'message' => ['required', 'string', 'min:10', 'max:4000'],
            'attachment' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192'],
        ]);

        $attachmentPath = $request->file('attachment')?->store('support-attachments', 'local');
        $user = $request->user();
        $topic = $data['type'].': '.$data['subject'];
        $record = ContactMessage::create([
            'user_id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'topic' => $topic,
            'message' => $data['message'],
            'status' => 'NEW',
            'ip_address' => $request->ip(),
            'attachment_path' => $attachmentPath,
        ]);

        $emailSent = true;
        try {
            Mail::raw(implode("\n\n", [
                'Type: '.$data['type'],
                'Subject: '.$data['subject'],
                'Customer: '.$user->name.' <'.$user->email.'>',
                'Message:',
                $data['message'],
                'Support message ID: '.$record->id,
            ]), function ($mail) use ($data, $user, $attachmentPath) {
                $mail->to(config('mail.support_address'))
                    ->replyTo($user->email, $user->name)
                    ->subject('PryntKit '.$data['type'].': '.$data['subject']);

                if ($attachmentPath) {
                    $mail->attach(Storage::disk('local')->path($attachmentPath), [
                        'as' => basename($attachmentPath),
                        'mime' => Storage::disk('local')->mimeType($attachmentPath) ?: 'application/octet-stream',
                    ]);
                }
            });
        } catch (Throwable $error) {
            report($error);
            $emailSent = false;
        }

        return response()->json(['ok' => true, 'emailSent' => $emailSent], 201);
    }

    public function index(): JsonResponse
    {
        return response()->json(
            ContactMessage::query()->orderByDesc('created_at')->limit(200)->get()->map(function (ContactMessage $m) {
                $isSupportRequest = preg_match('/^(ENQUIRY|REQUEST|COMPLAINT):\s*(.*)$/', $m->topic, $match) === 1;

                return [
                    'id' => $m->id,
                    'name' => $m->name,
                    'email' => $m->email,
                    'phone' => $m->phone,
                    'type' => $isSupportRequest ? $match[1] : null,
                    'subject' => $isSupportRequest ? $match[2] : $m->topic,
                    'topic' => $m->topic,
                    'message' => $m->message,
                    'status' => $m->status,
                    'attachmentUrl' => $m->attachment_path ? "/api/admin/contact-messages/{$m->id}/attachment" : null,
                    'createdAt' => $m->created_at,
                ];
            })->all()
        );
    }

    public function attachment(ContactMessage $message)
    {
        abort_if(! $message->attachment_path || ! Storage::disk('local')->exists($message->attachment_path), 404);

        return Storage::disk('local')->response(
            $message->attachment_path,
            basename($message->attachment_path),
            ['Cache-Control' => 'private, no-store'],
            'inline',
        );
    }

    public function update(Request $request, ContactMessage $message): JsonResponse
    {
        $data = $request->validate(['status' => ['required', Rule::in(['NEW', 'READ', 'ARCHIVED'])]]);
        $message->forceFill($data)->save();

        return response()->json(['ok' => true]);
    }
}
