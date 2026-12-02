<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Admin overview, sales reports with CSV export, and the orders list. A port of the old
 * admin/reports and admin/commerce controllers. Dates are calendar days in Nairobi time;
 * grouping happens in PHP so the same code runs on MySQL (production) and SQLite (local).
 */
class AdminReportController extends Controller
{
    private const TZ = 'Africa/Nairobi';

    private const PAGE_SIZE = 25;

    /** Headline numbers for the admin overview (last 30 days). */
    public function overview(): JsonResponse
    {
        $since = now()->subDays(30);

        return response()->json([
            'totalUsers' => DB::table('users')->count(),
            'newUsers30d' => DB::table('users')->where('created_at', '>=', $since)->count(),
            'revenue30dCents' => (int) DB::table('orders')->where('status', 'PAID')->where('paid_at', '>=', $since)->sum('total_cents'),
            'paidOrders30d' => DB::table('orders')->where('status', 'PAID')->where('paid_at', '>=', $since)->count(),
            'pendingCheckouts24h' => DB::table('orders')->where('status', 'PENDING')->where('created_at', '>=', now()->subDay())->count(),
            'designs30d' => DB::table('designs')->where('created_at', '>=', $since)->count(),
            'newContactMessages' => DB::table('contact_messages')->where('status', 'NEW')->count(),
            'publishedTemplates' => DB::table('templates')->where('status', 'PUBLISHED')->whereNull('owner_id')->count(),
            // Kept for older clients.
            'templates' => [
                'total' => DB::table('templates')->whereNull('owner_id')->count(),
                'published' => DB::table('templates')->where('status', 'PUBLISHED')->whereNull('owner_id')->count(),
            ],
        ]);
    }

    /** Orders with their latest payment, newest first. */
    public function orders(Request $request): JsonResponse
    {
        $data = $request->validate([
            'status' => ['sometimes', 'nullable', 'in:PENDING,PAID,FAILED,CANCELLED,REFUNDED'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        $page = (int) ($data['page'] ?? 1);
        $query = DB::table('orders as o')->join('users as u', 'u.id', '=', 'o.user_id');
        if (! empty($data['status'])) {
            $query->where('o.status', $data['status']);
        }
        if ($q = trim($data['q'] ?? '')) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], mb_strtolower($q)).'%';
            $query->where(fn ($w) => $w->whereRaw('lower(u.email) like ?', [$like])
                ->orWhereExists(fn ($e) => $e->from('payments')->whereColumn('payments.order_id', 'o.id')->where('payments.reference', 'like', $like))
                ->orWhereExists(fn ($e) => $e->from('order_items')->whereColumn('order_items.order_id', 'o.id')->whereRaw('lower(order_items.description) like ?', [$like])));
        }
        $total = (clone $query)->count();
        $rows = $query->orderByDesc('o.created_at')->forPage($page, self::PAGE_SIZE)
            ->get(['o.id', 'o.kind', 'o.status', 'o.total_cents', 'o.discount_cents', 'o.coupon_code', 'o.currency', 'o.created_at', 'o.paid_at', 'u.name', 'u.email']);

        $ids = $rows->pluck('id');
        $items = DB::table('order_items')->whereIn('order_id', $ids)->get(['order_id', 'description'])->groupBy('order_id');
        $payments = DB::table('payments')->whereIn('order_id', $ids)->orderByDesc('created_at')
            ->get(['order_id', 'reference', 'status', 'channel', 'fees_cents', 'failure_reason'])->groupBy('order_id');

        return response()->json([
            'data' => $rows->map(fn ($o) => [
                'id' => $o->id,
                'kind' => $o->kind,
                'status' => $o->status,
                'totalCents' => (int) $o->total_cents,
                'discountCents' => (int) $o->discount_cents,
                'couponCode' => $o->coupon_code,
                'currency' => $o->currency,
                'createdAt' => $this->iso($o->created_at),
                'paidAt' => $this->iso($o->paid_at),
                'user' => ['name' => $o->name, 'email' => $o->email],
                'items' => ($items[$o->id] ?? collect())->map(fn ($i) => ['description' => $i->description])->values(),
                'payment' => ($p = ($payments[$o->id] ?? collect())->first()) ? [
                    'reference' => $p->reference, 'status' => $p->status, 'channel' => $p->channel,
                    'feesCents' => $p->fees_cents !== null ? (int) $p->fees_cents : null, 'failureReason' => $p->failure_reason,
                ] : null,
            ])->all(),
            'pagination' => ['page' => $page, 'pageSize' => self::PAGE_SIZE, 'total' => $total, 'totalPages' => max(1, (int) ceil($total / self::PAGE_SIZE))],
        ]);
    }

    /** Sales and engagement for a date range (default: last 30 days). */
    public function report(Request $request): JsonResponse
    {
        return response()->json($this->build($this->range($request)));
    }

    /** CSV export: daily totals, orders (customer emails: needs customer:export) or templates. */
    public function export(Request $request): Response
    {
        $type = $request->query('type', 'daily');
        abort_unless(in_array($type, ['daily', 'orders', 'templates'], true), 422, 'Unknown export type');
        abort_if($type === 'orders' && ! $request->user()->hasPermission(['customer' => ['export']]), 403, 'Exporting customer emails needs the customer export permission.');
        $range = $this->range($request);
        $r = $this->build($range);

        if ($type === 'daily') {
            $csv = $this->csv(['date', 'revenue_kes', 'paid_orders', 'new_users', 'designs_created'],
                array_map(fn ($d) => [$d['day'], number_format($d['revenueCents'] / 100, 2, '.', ''), $d['orders'], $d['newUsers'], $d['designs']], $r['series']));
        } elseif ($type === 'templates') {
            $csv = $this->csv(['template', 'access', 'views_all_time', 'designs_in_range', 'purchases_in_range', 'revenue_kes'],
                array_map(fn ($t) => [$t['title'], $t['access'], $t['viewsAllTime'], $t['designsInRange'], $t['purchasesInRange'], number_format($t['revenueCents'] / 100, 2, '.', '')], $r['templates']));
        } else {
            $orders = DB::table('orders as o')->join('users as u', 'u.id', '=', 'o.user_id')
                ->where('o.created_at', '>=', $range['start'])->where('o.created_at', '<', $range['end'])->orderBy('o.created_at')
                ->get(['o.id', 'o.status', 'o.kind', 'o.subtotal_cents', 'o.discount_cents', 'o.total_cents', 'o.coupon_code', 'o.created_at', 'o.paid_at', 'u.email']);
            $items = DB::table('order_items')->whereIn('order_id', $orders->pluck('id'))->get(['order_id', 'description'])->groupBy('order_id');
            $payments = DB::table('payments')->whereIn('order_id', $orders->pluck('id'))->orderByDesc('created_at')->get(['order_id', 'reference', 'channel', 'fees_cents'])->groupBy('order_id');
            $kes = fn ($c) => number_format(((int) $c) / 100, 2, '.', '');
            $csv = $this->csv(
                ['order_id', 'created_at', 'paid_at', 'status', 'kind', 'customer_email', 'items', 'subtotal_kes', 'discount_kes', 'total_kes', 'coupon', 'payment_reference', 'channel', 'fees_kes'],
                $orders->map(function ($o) use ($items, $payments, $kes) {
                    $p = ($payments[$o->id] ?? collect())->first();

                    return [$o->id, $this->iso($o->created_at), $this->iso($o->paid_at) ?? '', $o->status, $o->kind, $o->email,
                        ($items[$o->id] ?? collect())->pluck('description')->join('; '), $kes($o->subtotal_cents), $kes($o->discount_cents),
                        $kes($o->total_cents), $o->coupon_code ?? '', $p->reference ?? '', $p->channel ?? '', $p && $p->fees_cents ? $kes($p->fees_cents) : ''];
                })->all(),
            );
        }

        return response($csv, 200, [
            'Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => "attachment; filename=\"pryntkit-{$type}-{$range['from']}-to-{$range['to']}.csv\"",
        ]);
    }

    // ── Internals ────────────────────────────────────────────────

    /** Calendar dates in Nairobi time → UTC instants [start, end). */
    private function range(Request $request): array
    {
        $data = $request->validate([
            'from' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'to' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
        ]);
        $to = $data['to'] ?? CarbonImmutable::now(self::TZ)->format('Y-m-d');
        $from = $data['from'] ?? CarbonImmutable::parse($to, self::TZ)->subDays(29)->format('Y-m-d');
        if ($from > $to) {
            throw ValidationException::withMessages(['from' => ['The start date must be before the end date']]);
        }
        $start = CarbonImmutable::parse($from, self::TZ)->startOfDay();
        $end = CarbonImmutable::parse($to, self::TZ)->startOfDay()->addDay();
        $days = (int) $start->diffInDays($end);
        if ($days > 366) {
            throw ValidationException::withMessages(['from' => ['Choose a range of at most one year']]);
        }

        return ['from' => $from, 'to' => $to, 'start' => $start->utc(), 'end' => $end->utc(), 'days' => $days];
    }

    private function build(array $r): array
    {
        ['start' => $start, 'end' => $end] = $r;
        $paid = fn () => DB::table('orders')->where('status', 'PAID')->where('paid_at', '>=', $start)->where('paid_at', '<', $end);

        $revenue = (int) $paid()->sum('total_cents');
        $orders = $paid()->count();
        $fees = (int) DB::table('payments')->where('status', 'SUCCESS')->where('paid_at', '>=', $start)->where('paid_at', '<', $end)->sum('fees_cents');

        // Daily series (filled with zeros so charts have no gaps).
        $day = fn ($ts) => CarbonImmutable::parse($ts, 'UTC')->setTimezone(self::TZ)->format('Y-m-d');
        $dRev = $paid()->get(['paid_at', 'total_cents'])->groupBy(fn ($o) => $day($o->paid_at));
        $dUsers = DB::table('users')->where('created_at', '>=', $start)->where('created_at', '<', $end)->pluck('created_at')->countBy($day);
        $dDesigns = DB::table('designs')->where('created_at', '>=', $start)->where('created_at', '<', $end)->pluck('created_at')->countBy($day);
        $series = [];
        for ($i = 0; $i < $r['days']; $i++) {
            $d = CarbonImmutable::parse($r['from'], 'UTC')->addDays($i)->format('Y-m-d');
            $series[] = [
                'day' => $d,
                'revenueCents' => (int) ($dRev[$d] ?? collect())->sum('total_cents'),
                'orders' => ($dRev[$d] ?? collect())->count(),
                'newUsers' => (int) ($dUsers[$d] ?? 0),
                'designs' => (int) ($dDesigns[$d] ?? 0),
            ];
        }

        // Revenue by product (templates and bundles) and category.
        $byItem = DB::table('order_items as oi')->join('orders as o', 'o.id', '=', 'oi.order_id')
            ->leftJoin('templates as t', 't.id', '=', 'oi.template_id')
            ->leftJoin('categories as c', 'c.id', '=', 't.category_id')
            ->leftJoin('template_bundles as b', 'b.id', '=', 'oi.bundle_id')
            ->where('o.status', 'PAID')->where('o.paid_at', '>=', $start)->where('o.paid_at', '<', $end)
            ->groupBy('oi.template_id', 'oi.bundle_id', 't.title', 'b.title', 'c.name')
            ->selectRaw('oi.template_id, oi.bundle_id, coalesce(t.title, b.title) as title, c.name as category, sum(o.total_cents) as revenue, count(*) as units')
            ->orderByDesc('revenue')->get();

        $byCategory = $byItem->groupBy(fn ($row) => $row->category ?? ($row->bundle_id ? 'Bundles' : 'Other'))
            ->map(fn (Collection $g, $k) => ['category' => $k, 'revenueCents' => (int) $g->sum('revenue'), 'units' => (int) $g->sum('units')])
            ->sortByDesc('revenueCents')->values();

        $byChannel = DB::table('payments')->where('status', 'SUCCESS')->where('paid_at', '>=', $start)->where('paid_at', '<', $end)
            ->groupBy('channel')->selectRaw('channel, sum(amount_cents) as revenue, count(*) as orders')->orderByDesc('revenue')->get()
            ->map(fn ($c) => ['channel' => $c->channel ?? 'unknown', 'revenueCents' => (int) $c->revenue, 'orders' => (int) $c->orders]);

        $byKind = $paid()->groupBy('kind')->selectRaw('kind, sum(total_cents) as revenue, count(*) as orders')->get()
            ->map(fn ($k) => ['kind' => $k->kind, 'revenueCents' => (int) $k->revenue, 'orders' => (int) $k->orders]);

        $campaigns = DB::table('campaign_redemptions as r')->join('campaigns as c', 'c.id', '=', 'r.campaign_id')->join('orders as o', 'o.id', '=', 'r.order_id')
            ->where('r.created_at', '>=', $start)->where('r.created_at', '<', $end)
            ->groupBy('c.id', 'c.name', 'c.code')
            ->selectRaw('c.id, c.name, c.code, count(r.id) as redemptions, coalesce(sum(r.discount_cents), 0) as discount, coalesce(sum(o.total_cents), 0) as revenue')
            ->orderByDesc('discount')->get()
            ->map(fn ($c) => ['id' => $c->id, 'name' => $c->name, 'code' => $c->code, 'redemptions' => (int) $c->redemptions, 'discountCents' => (int) $c->discount, 'revenueCents' => (int) $c->revenue]);

        $topCustomers = DB::table('orders as o')->join('users as u', 'u.id', '=', 'o.user_id')
            ->where('o.status', 'PAID')->where('o.paid_at', '>=', $start)->where('o.paid_at', '<', $end)
            ->groupBy('u.id', 'u.name', 'u.email')->selectRaw('u.name, u.email, count(o.id) as orders, sum(o.total_cents) as spent')
            ->orderByDesc('spent')->limit(10)->get()
            ->map(fn ($c) => ['name' => $c->name, 'email' => $c->email, 'orders' => (int) $c->orders, 'spentCents' => (int) $c->spent]);

        // Template engagement: views are all-time counters; designs and purchases are in range.
        $designCounts = DB::table('designs')->where('created_at', '>=', $start)->where('created_at', '<', $end)
            ->groupBy('template_id')->selectRaw('template_id, count(*) as n')->pluck('n', 'template_id');
        $revenueBy = $byItem->whereNotNull('template_id')->keyBy('template_id');
        $templateIds = $revenueBy->keys()->merge($designCounts->keys())->unique()->values();
        $templates = DB::table('templates')->whereIn('id', $templateIds)->get(['id', 'title', 'slug', 'view_count', 'access'])
            ->map(fn ($t) => [
                'title' => $t->title, 'slug' => $t->slug, 'access' => $t->access, 'viewsAllTime' => (int) $t->view_count,
                'designsInRange' => (int) ($designCounts[$t->id] ?? 0),
                'purchasesInRange' => (int) ($revenueBy[$t->id]->units ?? 0),
                'revenueCents' => (int) ($revenueBy[$t->id]->revenue ?? 0),
            ])
            ->sortBy([['revenueCents', 'desc'], ['designsInRange', 'desc']])->take(20)->values();

        return [
            'range' => ['from' => $r['from'], 'to' => $r['to'], 'days' => $r['days'], 'timezone' => self::TZ],
            'summary' => [
                'revenueCents' => $revenue,
                'grossCents' => (int) $paid()->sum('subtotal_cents'),
                'discountCents' => (int) $paid()->sum('discount_cents'),
                'feesCents' => $fees,
                'netAfterFeesCents' => $revenue - $fees,
                'paidOrders' => $orders,
                'averageOrderCents' => $orders ? (int) round($revenue / $orders) : 0,
                'unpaidCheckouts' => DB::table('orders')->whereIn('status', ['PENDING', 'FAILED'])->where('created_at', '>=', $start)->where('created_at', '<', $end)->count(),
                'newUsers' => DB::table('users')->where('created_at', '>=', $start)->where('created_at', '<', $end)->count(),
                'designsCreated' => DB::table('designs')->where('created_at', '>=', $start)->where('created_at', '<', $end)->count(),
            ],
            'series' => $series,
            'byProduct' => $byItem->map(fn ($row) => [
                'kind' => $row->template_id ? 'template' : 'bundle', 'title' => $row->title ?? '(deleted)', 'category' => $row->category,
                'revenueCents' => (int) $row->revenue, 'units' => (int) $row->units,
            ])->values(),
            'byCategory' => $byCategory,
            'byChannel' => $byChannel,
            'byKind' => $byKind,
            'campaigns' => $campaigns,
            'topCustomers' => $topCustomers,
            'templates' => $templates->all(),
        ];
    }

    private function iso(?string $ts): ?string
    {
        return $ts ? CarbonImmutable::parse($ts, 'UTC')->toIso8601String() : null;
    }

    /** CSV with spreadsheet formula-injection protection. */
    private function csv(array $header, array $rows): string
    {
        $cell = function ($v): string {
            $s = $v === null ? '' : (string) $v;
            if (preg_match('/^[=+\-@\t\r]/', $s)) {
                $s = "'".$s;
            }

            return preg_match('/[",\n\r]/', $s) ? '"'.str_replace('"', '""', $s).'"' : $s;
        };

        return implode("\r\n", array_map(fn ($r) => implode(',', array_map($cell, $r)), [$header, ...$rows]))."\r\n";
    }
}
