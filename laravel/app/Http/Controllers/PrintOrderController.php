<?php

namespace App\Http\Controllers;

use App\Models\PrintOrder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Throwable;

class PrintOrderController extends Controller
{
    private const STATUSES = [
        'REQUESTED', 'QUOTED', 'PAYMENT_PENDING', 'IN_PRODUCTION',
        'READY_FOR_DELIVERY', 'COMPLETED', 'CANCELLED',
    ];

    public function mine(Request $request): JsonResponse
    {
        $orders = PrintOrder::query()->where('user_id', $request->user()->id)
            ->orderByDesc('created_at')->get();

        return response()->json($orders->map(fn (PrintOrder $order) => $this->customerRow($order))->all());
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'designTitle' => ['nullable', 'string', 'max:150'],
            'printSize' => ['required', 'string', 'max:80'],
            'quantity' => ['required', 'integer', 'min:1', 'max:5000'],
            'instructions' => ['nullable', 'string', 'max:2000'],
            'attachment' => ['nullable', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192'],
        ]);

        $attachmentPath = $request->file('attachment')?->store('support-attachments/print-orders', 'local');
        $order = PrintOrder::create([
            'user_id' => $request->user()->id,
            'reference' => 'PKP-'.now()->format('ymd').'-'.Str::upper(Str::random(6)),
            'design_title' => $data['designTitle'] ?? null,
            'print_size' => $data['printSize'],
            'quantity' => $data['quantity'],
            'instructions' => $data['instructions'] ?? null,
            'status' => 'REQUESTED',
            'attachment_path' => $attachmentPath,
        ]);

        $emailSent = true;
        try {
            Mail::raw(implode("\n", [
                'A customer submitted a print order request.',
                'Reference: '.$order->reference,
                'Customer: '.$request->user()->name.' ('.$request->user()->email.')',
                'Design: '.($order->design_title ?: 'Not specified'),
                'Size: '.$order->print_size,
                'Quantity: '.$order->quantity,
                'Instructions: '.($order->instructions ?: 'None'),
            ]), function ($message) use ($order, $request, $attachmentPath) {
                $message->to(config('mail.support_address'))
                    ->replyTo($request->user()->email, $request->user()->name)
                    ->subject('New print request '.$order->reference);

                if ($attachmentPath) {
                    $message->attach(Storage::disk('local')->path($attachmentPath), [
                        'as' => basename($attachmentPath),
                        'mime' => Storage::disk('local')->mimeType($attachmentPath) ?: 'application/octet-stream',
                    ]);
                }
            });
        } catch (Throwable $error) {
            report($error);
            $emailSent = false;
        }

        return response()->json([
            'order' => $this->customerRow($order),
            'emailSent' => $emailSent,
        ], 201);
    }

    public function adminIndex(): JsonResponse
    {
        $orders = PrintOrder::query()->with('user')->orderByDesc('created_at')->limit(300)->get();

        return response()->json($orders->map(fn (PrintOrder $order) => [
            ...$this->customerRow($order),
            'staffNote' => $order->staff_note,
            'attachmentUrl' => $order->attachment_path ? "/api/admin/print-orders/{$order->id}/attachment" : null,
            'user' => ['name' => $order->user->name, 'email' => $order->user->email],
        ])->all());
    }

    public function adminAttachment(PrintOrder $printOrder)
    {
        abort_if(! $printOrder->attachment_path || ! Storage::disk('local')->exists($printOrder->attachment_path), 404);

        return Storage::disk('local')->response(
            $printOrder->attachment_path,
            basename($printOrder->attachment_path),
            ['Cache-Control' => 'private, no-store'],
            'inline',
        );
    }

    public function adminUpdate(Request $request, PrintOrder $printOrder): JsonResponse
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(self::STATUSES)],
            'quoteCents' => ['nullable', 'integer', 'min:0', 'max:100000000'],
            'staffNote' => ['nullable', 'string', 'max:2000'],
        ]);

        if (array_key_exists('quoteCents', $data) && ! $request->user()->hasPermission(['printOrder' => ['quote']])) {
            abort(403);
        }

        $printOrder->update([
            'status' => $data['status'],
            'quote_cents' => array_key_exists('quoteCents', $data) ? $data['quoteCents'] : $printOrder->quote_cents,
            'staff_note' => $data['staffNote'] ?? null,
        ]);

        return response()->json($this->customerRow($printOrder->fresh()));
    }

    private function customerRow(PrintOrder $order): array
    {
        return [
            'id' => $order->id,
            'reference' => $order->reference,
            'designTitle' => $order->design_title,
            'printSize' => $order->print_size,
            'quantity' => $order->quantity,
            'instructions' => $order->instructions,
            'status' => $order->status,
            'quoteCents' => $order->quote_cents,
            'staffNote' => $order->staff_note,
            'hasAttachment' => (bool) $order->attachment_path,
            'createdAt' => $order->created_at?->toIso8601String(),
            'updatedAt' => $order->updated_at?->toIso8601String(),
        ];
    }
}
