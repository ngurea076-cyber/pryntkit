<?php

namespace App\Support;

use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

/**
 * Admin-editable site settings. Each key has a built-in default (used until an admin saves one),
 * the permission needed to read it in the admin panel and to change it, and validation rules.
 * All keys are publicly readable through GET /settings/{key}.
 */
class SiteSettings
{
    public const PRINT_ICONS = ['posters', 'flyers', 'business-cards', 'invitations', 'certificates', 'banners', 'menus', 'stickers', 'other'];

    public const TOOL_ICONS = ['eraser', 'sparkles', 'image', 'wand', 'scissors', 'palette', 'qr', 'type', 'crop', 'layers'];

    /** key => [read permission, write permission] */
    public const PERMISSIONS = [
        'print.catalog' => ['read' => ['printCatalog' => ['read']], 'write' => ['printCatalog' => ['manage']]],
        'nav.tools' => ['read' => ['campaign' => ['read']], 'write' => ['campaign' => ['manage']]],
        'home.hero' => ['read' => ['campaign' => ['read']], 'write' => ['campaign' => ['manage']]],
    ];

    public static function isKey(string $key): bool
    {
        return array_key_exists($key, self::PERMISSIONS);
    }

    public static function readPermission(string $key): array
    {
        return self::PERMISSIONS[$key]['read'];
    }

    public static function writePermission(string $key): array
    {
        return self::PERMISSIONS[$key]['write'];
    }

    /** The built-in default used until an admin saves a value. */
    public static function default(string $key): array
    {
        return match ($key) {
            'print.catalog' => self::defaultPrintCatalog(),
            'nav.tools' => ['tools' => [
                ['id' => 'knockout', 'label' => 'Knockout', 'description' => 'Remove photo backgrounds in one click', 'icon' => 'eraser', 'href' => null],
            ]],
            'home.hero' => ['logo' => null, 'left' => null, 'center' => null, 'right' => null, 'categories' => []],
            default => [],
        };
    }

    /** Validate and normalise a value for a key, or throw a 422. */
    public static function validate(string $key, mixed $value): array
    {
        $value = is_array($value) ? $value : [];

        $rules = match ($key) {
            'print.catalog' => [
                'items' => ['present', 'array', 'max:40'],
                'items.*.id' => ['required', 'string', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', 'max:60'],
                'items.*.name' => ['required', 'string', 'max:60'],
                'items.*.description' => ['nullable', 'string', 'max:120'],
                'items.*.icon' => ['nullable', 'in:'.implode(',', self::PRINT_ICONS)],
                'items.*.sizes' => ['required', 'array', 'min:1', 'max:12'],
                'items.*.sizes.*.label' => ['required', 'string', 'max:40'],
                'items.*.sizes.*.unitPrice' => ['required', 'integer', 'min:0', 'max:10000000'],
                'items.*.quantities' => ['required', 'array', 'min:1', 'max:8'],
                'items.*.quantities.*' => ['integer', 'min:1', 'max:100000'],
                'items.*.minQuantity' => ['required', 'integer', 'min:1', 'max:100000'],
                'items.*.templateCategory' => ['nullable', 'string'],
                'items.*.active' => ['boolean'],
                'discounts' => ['present', 'array', 'max:10'],
                'discounts.*.minQuantity' => ['required', 'integer', 'min:1', 'max:100000'],
                'discounts.*.percentOff' => ['required', 'numeric', 'min:0', 'max:90'],
                'designFee' => ['required', 'integer', 'min:0', 'max:1000000'],
            ],
            'nav.tools' => [
                'tools' => ['present', 'array', 'max:12'],
                'tools.*.id' => ['required', 'string', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', 'max:60'],
                'tools.*.label' => ['required', 'string', 'max:40'],
                'tools.*.description' => ['nullable', 'string', 'max:120'],
                'tools.*.icon' => ['nullable', 'in:'.implode(',', self::TOOL_ICONS)],
                'tools.*.href' => ['nullable', 'string', 'max:500'],
            ],
            'home.hero' => [
                'logo' => ['nullable', 'string', 'max:500'],
                'left' => ['nullable', 'string', 'max:500'],
                'center' => ['nullable', 'string', 'max:500'],
                'right' => ['nullable', 'string', 'max:500'],
                'categories' => ['present', 'array', 'max:8'],
                'categories.*.id' => ['required', 'string', 'in:posters,flyers,business-cards,invitations,social-media,certificates,menus,stickers'],
                'categories.*.label' => ['required', 'string', 'max:40'],
                'categories.*.image' => ['nullable', 'string', 'max:500'],
            ],
            default => throw ValidationException::withMessages(['key' => ['Unknown setting']]),
        };

        $validated = Validator::make($value, $rules)->validate();

        if ($key === 'print.catalog') {
            $ids = array_column($validated['items'] ?? [], 'id');
            if (count($ids) !== count(array_unique($ids))) {
                throw ValidationException::withMessages(['items' => ['Each product needs a unique ID']]);
            }
        }

        return $validated;
    }

    private static function defaultPrintCatalog(): array
    {
        $item = fn ($id, $name, $desc, $icon, $sizes, $qty, $min, $cat) => [
            'id' => $id, 'name' => $name, 'description' => $desc, 'icon' => $icon,
            'sizes' => $sizes, 'quantities' => $qty, 'minQuantity' => $min,
            'templateCategory' => $cat, 'active' => true,
        ];
        $s = fn ($label, $price) => ['label' => $label, 'unitPrice' => $price];

        return [
            'items' => [
                $item('posters', 'Posters', 'Events, church services and promotions', 'posters', [$s('A4', 60), $s('A3', 150), $s('A2', 450), $s('A1', 900)], [10, 25, 50, 100], 1, 'posters'),
                $item('flyers', 'Flyers', 'Handouts for shops, salons and services', 'flyers', [$s('A6', 10), $s('A5', 15), $s('A4', 25)], [100, 250, 500, 1000], 50, 'flyers'),
                $item('business-cards', 'Business cards', 'Standard 85 × 55 mm on thick card', 'business-cards', [$s('Single-sided', 8), $s('Double-sided', 12)], [100, 200, 500, 1000], 100, 'business-cards'),
                $item('invitations', 'Invitations', 'Weddings, ruracio, birthdays and more', 'invitations', [$s('A6', 40), $s('5 × 7 in', 60), $s('A5', 70)], [50, 100, 200, 300], 20, 'invitations'),
                $item('certificates', 'Certificates', 'Awards, completion and appreciation', 'certificates', [$s('A4', 80), $s('A3', 180)], [10, 25, 50, 100], 1, 'certificates'),
                $item('banners', 'Banners', 'Roll-up and landscape banners', 'banners', [$s('Roll-up 85 × 200 cm', 6500), $s('Landscape 2 × 1 m', 3500), $s('Landscape 3 × 1 m', 5000)], [1, 2, 3, 5], 1, 'banners'),
                $item('menus', 'Menus', 'Restaurant, café and event menus', 'menus', [$s('A4', 120), $s('A3', 220)], [5, 10, 20, 50], 1, 'menus'),
                $item('stickers', 'Stickers & labels', 'Product labels and branding stickers', 'stickers', [$s('5 cm round', 10), $s('A4 sheet', 120)], [50, 100, 250, 500], 20, null),
            ],
            'discounts' => [
                ['minQuantity' => 1000, 'percentOff' => 25],
                ['minQuantity' => 500, 'percentOff' => 20],
                ['minQuantity' => 250, 'percentOff' => 15],
                ['minQuantity' => 100, 'percentOff' => 10],
                ['minQuantity' => 50, 'percentOff' => 5],
            ],
            'designFee' => 1500,
        ];
    }
}
