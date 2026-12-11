<?php

namespace App\Support;

/**
 * Server-side rules for design documents and template fields.
 *
 * A PHP port of the old packages/design-schema (Zod), which the frontend still uses as-is
 * (spa/src/packages/design-schema). The browser validates fully; this class enforces the rules
 * that matter for safety and integrity before anything is stored:
 * structure and limits, allowed element types, colours, SVG path data, image sources (no data:
 * or javascript: URLs), field keys/types/targets, and customer values.
 */
final class DesignSchema
{
    public const FIELD_TYPES = ['text', 'multiline', 'richtext', 'date', 'color', 'select', 'checkbox', 'qr', 'image'];

    public const FONT_FAMILIES = [
        'sans', 'serif', 'display', 'arial', 'poppins', 'montserrat', 'roboto', 'openSans', 'playfairDisplay', 'merriweather', 'oswald', 'dmSans',
        'inter', 'lato', 'nunito', 'nunitoSans', 'raleway', 'workSans', 'sourceSans3', 'sourceSerif4', 'ubuntu', 'rubik', 'manrope', 'outfit',
        'plusJakartaSans', 'spaceGrotesk', 'lexend', 'barlow', 'barlowCondensed', 'titilliumWeb', 'bebasNeue', 'anton', 'teko', 'archivo',
        'archivoBlack', 'bigShouldersDisplay', 'sairaCondensed', 'robotoCondensed', 'fjallaOne', 'leagueSpartan', 'archivoNarrow', 'urbanist', 'quicksand', 'comfortaa', 'josefinSans', 'josefinSlab', 'cormorantGaramond', 'libreBaskerville', 'bitter',
        'crimsonText', 'ebGaramond', 'spectral', 'abrilFatface', 'caveat', 'dancingScript', 'pacifico', 'greatVibes',
    ];

    /** Properties a field may write, per element type. */
    public const EDITABLE_PROPERTIES = [
        'text' => ['text', 'color', 'visible'],
        'rect' => ['fill', 'stroke', 'visible'],
        'ellipse' => ['fill', 'stroke', 'visible'],
        'path' => ['fill', 'stroke', 'visible'],
        'qr' => ['content', 'foreground', 'visible'],
        'image' => ['src', 'visible'],
        'calendar' => ['date', 'markerColor', 'visible'],
    ];

    /** Common sizes offered when creating a template (physical size + label). */
    public const SIZE_PRESETS = [
        'A5' => ['width' => 148, 'height' => 210, 'unit' => 'mm', 'label' => 'A5'],
        'A4' => ['width' => 210, 'height' => 297, 'unit' => 'mm', 'label' => 'A4'],
        'A3' => ['width' => 297, 'height' => 420, 'unit' => 'mm', 'label' => 'A3'],
        'A2' => ['width' => 420, 'height' => 594, 'unit' => 'mm', 'label' => 'A2'],
        'A4_LANDSCAPE' => ['width' => 297, 'height' => 210, 'unit' => 'mm', 'label' => 'A4'],
        'BUSINESS_CARD' => ['width' => 85, 'height' => 55, 'unit' => 'mm', 'label' => 'Business card'],
        'INVITATION_5X7' => ['width' => 127, 'height' => 178, 'unit' => 'mm', 'label' => '5 × 7 in'],
        'DL_FLYER' => ['width' => 99, 'height' => 210, 'unit' => 'mm', 'label' => 'DL'],
        'ROLLUP' => ['width' => 850, 'height' => 2000, 'unit' => 'mm', 'label' => 'Roll-up 850 × 2000 mm'],
        'INSTAGRAM_POST' => ['width' => 1080, 'height' => 1080, 'unit' => 'px', 'label' => 'Instagram post'],
        'INSTAGRAM_STORY' => ['width' => 1080, 'height' => 1920, 'unit' => 'px', 'label' => 'Instagram story'],
        'FACEBOOK_POST' => ['width' => 1200, 'height' => 630, 'unit' => 'px', 'label' => 'Facebook post'],
    ];

    private const ID = '/^[a-zA-Z0-9_-]{1,64}$/';
    private const HEX = '/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/';
    private const PATH_D = '/^[MmLlHhVvCcSsQqTtAaZz0-9 .,\-eE]{1,20000}$/';
    private const DASH = '/^[0-9 .,]{1,40}$/';
    private const UPLOAD_REF = '/^upload:[0-9a-f-]{36}$/';
    private const FIELD_KEY = '/^[a-z][a-z0-9_]{0,40}$/';
    private const TARGET_PROPERTIES = ['text', 'color', 'fill', 'stroke', 'content', 'foreground', 'src', 'visible', 'date', 'markerColor'];

    /** Blank document: 600 canvas units across (850 for landscape), proportions matching the paper. */
    public static function blankDocument(array $size, int $pages = 1): array
    {
        $w = $size['width'] > $size['height'] ? 850 : 600;
        $h = round($w * $size['height'] / $size['width'], 2);

        return [
            'schemaVersion' => 1,
            'canvas' => ['width' => $w, 'height' => $h],
            'physical' => ['width' => $size['width'], 'height' => $size['height'], 'unit' => $size['unit']],
            'bleed' => $size['unit'] === 'mm' ? 3 : 0,
            'pages' => array_map(fn ($i) => ['id' => 'page-'.($i + 1), 'background' => '#ffffff', 'elements' => []], range(0, max(1, $pages) - 1)),
        ];
    }

    // ── Documents ────────────────────────────────────────────────

    /** @return list<array{path: string, message: string}> First 10 problems; empty when valid. */
    public static function documentIssues(mixed $doc): array
    {
        $v = new self;
        $v->checkDocument($doc);

        return array_slice($v->issues, 0, 10);
    }

    /** @var list<array{path: string, message: string}> */
    private array $issues = [];

    private function add(string $path, string $message): void
    {
        $this->issues[] = ['path' => $path, 'message' => $message];
    }

    private static function num(mixed $v): bool
    {
        return (is_int($v) || is_float($v)) && is_finite((float) $v);
    }

    private function hex(array $el, string $key, string $path, bool $nullable = false, bool $optional = false): void
    {
        if (! array_key_exists($key, $el)) {
            if (! $optional) {
                $this->add("$path.$key", 'Required');
            }

            return;
        }
        $value = $el[$key];
        if ($value === null && $nullable) {
            return;
        }
        if (! is_string($value) || ! preg_match(self::HEX, $value)) {
            $this->add("$path.$key", 'Use a hex colour like #1a2b3c');
        }
    }

    private function checkDocument(mixed $doc): void
    {
        if (! is_array($doc)) {
            $this->add('document', 'Invalid design');

            return;
        }
        if (($doc['schemaVersion'] ?? null) !== 1) {
            $this->add('schemaVersion', 'Unsupported design version');
        }
        if (isset($doc['variantMode']) && ! in_array($doc['variantMode'], ['SIZES', 'PAGES'], true)) {
            $this->add('variantMode', 'Choose size variations or a fixed-size multi-page layout');
        }
        $canvas = $doc['canvas'] ?? null;
        $physical = $doc['physical'] ?? null;
        if (! is_array($canvas) || ! self::num($canvas['width'] ?? null) || ! self::num($canvas['height'] ?? null) || $canvas['width'] <= 0 || $canvas['height'] <= 0) {
            $this->add('canvas', 'Invalid canvas size');
        }
        if (! is_array($physical) || ! self::num($physical['width'] ?? null) || ! self::num($physical['height'] ?? null)
            || $physical['width'] <= 0 || $physical['height'] <= 0 || ! in_array($physical['unit'] ?? null, ['mm', 'px'], true)) {
            $this->add('physical', 'Invalid physical size');
        } elseif (is_array($canvas) && self::num($canvas['width'] ?? null) && self::num($canvas['height'] ?? null) && $canvas['height'] > 0) {
            $canvasRatio = $canvas['width'] / $canvas['height'];
            $physicalRatio = $physical['width'] / $physical['height'];
            if (abs($canvasRatio - $physicalRatio) / $physicalRatio > 0.005) {
                $this->add('canvas', 'Canvas proportions must match the physical size');
            }
        }
        if (isset($doc['bleed']) && (! self::num($doc['bleed']) || $doc['bleed'] < 0 || $doc['bleed'] > 10)) {
            $this->add('bleed', 'Bleed must be between 0 and 10 mm');
        }
        $pages = $doc['pages'] ?? null;
        if (! is_array($pages) || ! array_is_list($pages) || count($pages) < 1 || count($pages) > 64) {
            $this->add('pages', 'A design needs 1 to 64 pages');

            return;
        }
        $ids = [];
        foreach ($pages as $pi => $page) {
            $pp = "pages.$pi";
            if (! is_array($page)) {
                $this->add($pp, 'Invalid page');

                continue;
            }
            if (! is_string($page['id'] ?? null) || ! preg_match(self::ID, $page['id'])) {
                $this->add("$pp.id", 'Invalid id');
            }
            if (isset($page['name']) && (! is_string($page['name']) || mb_strlen($page['name']) > 60)) {
                $this->add("$pp.name", 'Use at most 60 characters');
            }
            $this->hex($page, 'background', $pp);
            $elements = $page['elements'] ?? null;
            if (! is_array($elements) || ! array_is_list($elements) || count($elements) > 500) {
                $this->add("$pp.elements", 'A page holds up to 500 elements');

                continue;
            }
            foreach ($elements as $ei => $el) {
                $path = "$pp.elements.$ei";
                if (! is_array($el)) {
                    $this->add($path, 'Invalid element');

                    continue;
                }
                $id = $el['id'] ?? null;
                if (! is_string($id) || ! preg_match(self::ID, $id)) {
                    $this->add("$path.id", 'Invalid id');
                } elseif (isset($ids[$id])) {
                    $this->add("$path.id", "Duplicate element id $id");
                } else {
                    $ids[$id] = true;
                }
                $this->checkElement($el, $path);
            }
        }
        $variants = $doc['sizeVariants'] ?? [];
        if (($doc['variantMode'] ?? null) === 'SIZES' && count($pages) !== 1) {
            $this->add('pages', 'A size-variation template must have one page per size');
        }
        if (($doc['variantMode'] ?? null) === 'PAGES' && is_array($variants) && count($variants) > 0) {
            $this->add('sizeVariants', 'Multi-page templates use one fixed size');
        }
        if (! is_array($variants) || ! array_is_list($variants) || count($variants) > 20) {
            $this->add('sizeVariants', 'Up to 20 alternate sizes are allowed');
        } else {
            $variantIds = [];
            foreach ($variants as $vi => $variant) {
                $path = "sizeVariants.$vi";
                if (! is_array($variant) || ! is_string($variant['id'] ?? null) || ! preg_match(self::ID, $variant['id'])
                    || ! is_string($variant['label'] ?? null) || mb_strlen($variant['label']) < 1 || mb_strlen($variant['label']) > 60) {
                    $this->add($path, 'Invalid alternate size');
                    continue;
                }
                if (isset($variantIds[$variant['id']])) $this->add("$path.id", 'Alternate size ids must be unique');
                $variantIds[$variant['id']] = true;
                if (! is_array($variant['pages'] ?? null) || count($variant['pages']) !== 1) $this->add("$path.pages", 'Each size variation contains exactly one designed page');
                $validator = new self;
                $validator->checkDocument([
                    'schemaVersion' => 1,
                    'canvas' => $variant['canvas'] ?? null,
                    'physical' => $variant['physical'] ?? null,
                    'bleed' => $variant['bleed'] ?? 0,
                    'pages' => $variant['pages'] ?? null,
                ]);
                foreach ($validator->issues as $issue) $this->add("$path.{$issue['path']}", $issue['message']);
            }
        }
    }

    private function checkElement(array $el, string $path): void
    {
        foreach (['x', 'y', 'width', 'height'] as $k) {
            if (! self::num($el[$k] ?? null)) {
                $this->add("$path.$k", 'Must be a number');
            } elseif (($k === 'width' || $k === 'height') && $el[$k] < 0) {
                $this->add("$path.$k", 'Must not be negative');
            }
        }
        if (isset($el['rotation']) && ! self::num($el['rotation'])) {
            $this->add("$path.rotation", 'Must be a number');
        }
        if (isset($el['opacity']) && (! self::num($el['opacity']) || $el['opacity'] < 0 || $el['opacity'] > 1)) {
            $this->add("$path.opacity", 'Must be between 0 and 1');
        }
        if (isset($el['blendMode']) && ! in_array($el['blendMode'], ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion'], true)) {
            $this->add("$path.blendMode", 'Unsupported blend mode');
        }
        if (isset($el['visible']) && ! is_bool($el['visible'])) {
            $this->add("$path.visible", 'Must be true or false');
        }
        if (isset($el['locked']) && ! is_bool($el['locked'])) {
            $this->add("$path.locked", 'Must be true or false');
        }
        if (isset($el['repeatOnPages']) && ! is_bool($el['repeatOnPages'])) {
            $this->add("$path.repeatOnPages", 'Must be true or false');
        }
        foreach (['groupId', 'colorLink'] as $k) {
            if (isset($el[$k]) && (! is_string($el[$k]) || ! preg_match(self::ID, $el[$k]))) {
                $this->add("$path.$k", 'Invalid id');
            }
        }
        foreach (['strokeDasharray'] as $k) {
            if (isset($el[$k]) && (! is_string($el[$k]) || ! preg_match(self::DASH, $el[$k]))) {
                $this->add("$path.$k", 'Invalid dash pattern');
            }
        }

        switch ($el['type'] ?? null) {
            case 'rect':
            case 'ellipse':
                $this->hex($el, 'fill', $path, nullable: true);
                $this->hex($el, 'stroke', $path, optional: true);
                break;
            case 'path':
                if (! is_string($el['d'] ?? null) || ! preg_match(self::PATH_D, $el['d'])) {
                    $this->add("$path.d", 'Invalid path data');
                }
                $this->hex($el, 'fill', $path, nullable: true);
                $this->hex($el, 'stroke', $path, optional: true);
                break;
            case 'text':
                if (! is_string($el['text'] ?? null) || mb_strlen($el['text']) > 2000) {
                    $this->add("$path.text", 'Text up to 2000 characters');
                }
                if (! in_array($el['fontFamily'] ?? null, self::FONT_FAMILIES, true)) {
                    $this->add("$path.fontFamily", 'Unknown font');
                }
                if (! self::num($el['fontSize'] ?? null) || $el['fontSize'] <= 0) {
                    $this->add("$path.fontSize", 'Must be a positive number');
                }
                if (isset($el['fontWeight']) && ! in_array($el['fontWeight'], [400, 500, 600, 700, 800], true)) {
                    $this->add("$path.fontWeight", 'Unsupported weight');
                }
                if (isset($el['align']) && ! in_array($el['align'], ['left', 'center', 'right'], true)) {
                    $this->add("$path.align", 'Invalid alignment');
                }
                if (isset($el['verticalAlign']) && ! in_array($el['verticalAlign'], ['top', 'middle', 'bottom'], true)) {
                    $this->add("$path.verticalAlign", 'Invalid vertical alignment');
                }
                if (isset($el['semicolonNewLines']) && ! is_bool($el['semicolonNewLines'])) {
                    $this->add("$path.semicolonNewLines", 'Must be true or false');
                }
                if (isset($el['flexText']) && ! is_bool($el['flexText'])) {
                    $this->add("$path.flexText", 'Must be true or false');
                }
                $this->hex($el, 'color', $path);
                if (isset($el['boxes']) && is_array($el['boxes'])) {
                    $this->hex($el['boxes'], 'fill', "$path.boxes", nullable: true, optional: true);
                    $this->hex($el['boxes'], 'stroke', "$path.boxes", nullable: true, optional: true);
                }
                break;
            case 'qr':
                if (! is_string($el['content'] ?? null) || mb_strlen($el['content']) > 1200) {
                    $this->add("$path.content", 'QR content up to 1200 characters');
                }
                $this->hex($el, 'foreground', $path);
                $this->hex($el, 'background', $path, nullable: true);
                if (isset($el['errorCorrection']) && ! in_array($el['errorCorrection'], ['L', 'M', 'Q', 'H'], true)) {
                    $this->add("$path.errorCorrection", 'Invalid level');
                }
                break;
            case 'image':
                $src = $el['src'] ?? null;
                if (! is_string($src) || mb_strlen($src) > 2048
                    || ! ($src === '' || str_starts_with($src, '/') || str_starts_with($src, 'https://') || preg_match(self::UPLOAD_REF, $src))) {
                    $this->add("$path.src", 'Images must use https, a site path or an upload');
                }
                if (is_string($src) && str_starts_with($src, '//')) {
                    $this->add("$path.src", 'Images must use https, a site path or an upload');
                }
                if (isset($el['fit']) && ! in_array($el['fit'], ['cover', 'contain'], true)) {
                    $this->add("$path.fit", 'Invalid fit');
                }
                if (isset($el['clip']) && is_array($el['clip'])) {
                    $shape = $el['clip']['shape'] ?? null;
                    if (! in_array($shape, ['rect', 'ellipse', 'path'], true)) {
                        $this->add("$path.clip", 'Invalid frame shape');
                    } elseif ($shape === 'path' && (! is_string($el['clip']['d'] ?? null) || ! preg_match(self::PATH_D, $el['clip']['d']))) {
                        $this->add("$path.clip.d", 'Invalid path data');
                    }
                }
                $this->hex($el, 'frameStroke', $path, optional: true);
                if (isset($el['placeholder']) && (! is_string($el['placeholder']) || mb_strlen($el['placeholder']) > 40)) {
                    $this->add("$path.placeholder", 'Up to 40 characters');
                }
                break;
            case 'calendar':
                if (! is_string($el['date'] ?? null) || ! preg_match('/^(?:\d{4}-\d{2}-\d{2})?$/', $el['date'])) {
                    $this->add("$path.date", 'Use a date like 2027-02-14');
                }
                $this->hex($el, 'color', $path);
                foreach (['titleColor', 'weekdayColor', 'gridColor'] as $k) {
                    $this->hex($el, $k, $path, nullable: true, optional: true);
                }
                foreach (['markerColor', 'markerTextColor'] as $k) {
                    $this->hex($el, $k, $path, optional: true);
                }
                if (isset($el['marker']) && ! in_array($el['marker'], ['heart', 'circle', 'square', 'none'], true)) {
                    $this->add("$path.marker", 'Invalid marker');
                }
                break;
            default:
                $this->add("$path.type", 'Unknown element type');
        }
    }

    // ── Fields ───────────────────────────────────────────────────

    /** @return list<array{path: string, message: string}> */
    public static function fieldIssues(mixed $fields): array
    {
        $issues = [];
        $add = function (string $path, string $message) use (&$issues) {
            $issues[] = ['path' => $path, 'message' => $message];
        };
        if (! is_array($fields) || ! array_is_list($fields) || count($fields) > 100) {
            return [['path' => 'fields', 'message' => 'Up to 100 editable fields']];
        }
        foreach ($fields as $i => $f) {
            $p = "fields.$i";
            if (! is_array($f)) {
                $add($p, 'Invalid field');

                continue;
            }
            if (! is_string($f['key'] ?? null) || ! preg_match(self::FIELD_KEY, $f['key'])) {
                $add("$p.key", 'Field keys are lowercase letters, digits and _');
            }
            if (! is_string($f['label'] ?? null) || mb_strlen($f['label']) < 1 || mb_strlen($f['label']) > 60) {
                $add("$p.label", 'Label of 1–60 characters');
            }
            if (! in_array($f['type'] ?? null, self::FIELD_TYPES, true)) {
                $add("$p.type", 'Unknown field type');
            }
            if (! is_string($f['default'] ?? null) || mb_strlen($f['default']) > 2000) {
                $add("$p.default", 'Default up to 2000 characters');
            }
            $targets = $f['targets'] ?? null;
            if (! is_array($targets) || ! array_is_list($targets) || count($targets) < 1 || count($targets) > 20) {
                $add("$p.targets", 'Each field links to 1–20 elements');
            } else {
                foreach ($targets as $ti => $t) {
                    if (! is_array($t) || ! is_string($t['elementId'] ?? null) || ! in_array($t['property'] ?? null, self::TARGET_PROPERTIES, true)) {
                        $add("$p.targets.$ti", 'Invalid target');
                    }
                }
            }
            foreach (['maxLength' => 2000, 'maxLines' => 40] as $k => $max) {
                if (isset($f[$k]) && (! is_int($f[$k]) || $f[$k] < 1 || $f[$k] > $max)) {
                    $add("$p.$k", "Between 1 and $max");
                }
            }
            if (isset($f['step']) && (! is_int($f['step']) || $f['step'] < 1 || $f['step'] > 10)) {
                $add("$p.step", 'Between 1 and 10');
            }
            if (isset($f['group']) && (! is_string($f['group']) || mb_strlen($f['group']) > 40)) {
                $add("$p.group", 'Section name up to 40 characters');
            }
            if (isset($f['layoutColumns']) && (! is_int($f['layoutColumns']) || $f['layoutColumns'] < 1 || $f['layoutColumns'] > 3)) {
                $add("$p.layoutColumns", 'Between 1 and 3 columns');
            }
            if (isset($f['layoutGap']) && (! is_int($f['layoutGap']) || $f['layoutGap'] < 0 || $f['layoutGap'] > 48)) {
                $add("$p.layoutGap", 'Between 0 and 48 pixels');
            }
            if (isset($f['allowLayoutChoice']) && ! is_bool($f['allowLayoutChoice'])) {
                $add("$p.allowLayoutChoice", 'Must be true or false');
            }
            if (isset($f['allowedColors'])) {
                if (! is_array($f['allowedColors']) || count($f['allowedColors']) > 24) {
                    $add("$p.allowedColors", 'Up to 24 colours');
                } else {
                    foreach ($f['allowedColors'] as $c) {
                        if (! is_string($c) || ! preg_match(self::HEX, $c)) {
                            $add("$p.allowedColors", 'Use hex colours');
                        }
                    }
                }
            }
            if (isset($f['options']) && (! is_array($f['options']) || count($f['options']) > 50)) {
                $add("$p.options", 'Up to 50 options');
            }
            if (isset($f['help']) && (! is_string($f['help']) || mb_strlen($f['help']) > 200)) {
                $add("$p.help", 'Up to 200 characters');
            }
            if (isset($f['aiEnabled']) && ! is_bool($f['aiEnabled'])) {
                $add("$p.aiEnabled", 'Must be true or false');
            }
        }

        return array_slice($issues, 0, 10);
    }

    /** Non-blocking builder warnings: fields pointing at missing elements or properties. */
    public static function checkFieldTargets(array $doc, array $fields): array
    {
        $elements = [];
        $documents = [$doc, ...array_map(fn ($variant) => $variant, $doc['sizeVariants'] ?? [])];
        foreach ($documents as $document) {
            foreach ($document['pages'] ?? [] as $page) {
                foreach ($page['elements'] ?? [] as $el) {
                    $elements[$el['id']] = $el;
                }
            }
        }
        $problems = [];
        $keys = [];
        $allKeys = array_column($fields, 'key');
        foreach ($fields as $f) {
            if (isset($keys[$f['key']])) {
                $problems[] = "Duplicate field key \"{$f['key']}\"";
            }
            $keys[$f['key']] = true;
            foreach ($f['targets'] ?? [] as $t) {
                $el = $elements[$t['elementId']] ?? null;
                if (! $el) {
                    $problems[] = "Field \"{$f['key']}\" targets missing element \"{$t['elementId']}\"";

                    continue;
                }
                if (! in_array($t['property'], self::EDITABLE_PROPERTIES[$el['type']] ?? [], true)) {
                    $problems[] = "Field \"{$f['key']}\" cannot edit \"{$t['property']}\" on a {$el['type']} element";
                }
            }
            if (isset($f['visibleWhen']['field']) && ! in_array($f['visibleWhen']['field'], $allKeys, true)) {
                $problems[] = "Field \"{$f['key']}\" depends on unknown field \"{$f['visibleWhen']['field']}\"";
            }
        }

        return $problems;
    }

    // ── Customer values ──────────────────────────────────────────

    /**
     * Validates customer input against the template's fields. Unknown keys are rejected, so a
     * client can never write a property the template designer did not expose.
     *
     * @return array<string, string> field key → error (empty when valid)
     */
    public static function valueErrors(array $fields, array $input): array
    {
        $errors = [];
        $byKey = [];
        foreach ($fields as $f) {
            $byKey[$f['key']] = $f;
        }
        foreach (array_keys($input) as $key) {
            if (! isset($byKey[$key])) {
                $errors[$key] = "This field can't be edited";
            }
        }
        $effective = array_merge(array_map(fn ($f) => $f['default'] ?? '', $byKey), $input);
        foreach ($fields as $f) {
            $key = $f['key'];
            $value = $input[$key] ?? $f['default'] ?? '';
            if (! is_string($value)) {
                $errors[$key] = 'Invalid value';

                continue;
            }
            $plainText = $value;
            if (($f['type'] ?? null) === 'richtext' && str_starts_with(ltrim($value), '{')) {
                $rich = json_decode($value, true);
                if (! is_array($rich) || ! is_string($rich['text'] ?? null) || ! is_array($rich['spans'] ?? null) || ! array_is_list($rich['spans'])) {
                    $errors[$key] = 'Invalid rich text';

                    continue;
                }
                $plainText = $rich['text'];
                foreach ($rich['spans'] as $span) {
                    if (! is_array($span) || ! is_int($span['start'] ?? null) || ! is_int($span['end'] ?? null)
                        || $span['start'] < 0 || $span['end'] <= $span['start'] || $span['end'] > mb_strlen($plainText)
                        || (isset($span['color']) && (! is_string($span['color']) || ! preg_match(self::HEX, $span['color'])))
                        || (isset($span['fontWeight']) && ! in_array($span['fontWeight'], [400, 500, 600, 700, 800], true))
                        || (isset($span['italic']) && ! is_bool($span['italic']))) {
                        $errors[$key] = 'Invalid rich text formatting';
                        break;
                    }
                }
                if (isset($errors[$key])) continue;
            }
            if (isset($f['visibleWhen']['field']) && ($effective[$f['visibleWhen']['field']] ?? null) !== ($f['visibleWhen']['equals'] ?? null)) {
                continue;
            }
            if (! empty($f['required']) && trim($plainText) === '') {
                $errors[$key] = "{$f['label']} is required";

                continue;
            }
            switch ($f['type']) {
                case 'text':
                case 'multiline':
                    if ($f['type'] === 'text' && preg_match('/[\r\n]/', $value)) {
                        $errors[$key] = 'Use a single line';
                    } elseif (! empty($f['maxLength']) && mb_strlen($value) > $f['maxLength']) {
                        $errors[$key] = "Keep it under {$f['maxLength']} characters";
                    } elseif (! empty($f['maxLines']) && count(explode("\n", $value)) > $f['maxLines']) {
                        $errors[$key] = "Use at most {$f['maxLines']} lines";
                    }
                    break;
                case 'richtext':
                    if (! empty($f['maxLength']) && mb_strlen($plainText) > $f['maxLength']) {
                        $errors[$key] = "Keep it under {$f['maxLength']} characters";
                    } elseif (! empty($f['maxLines']) && count(explode("\n", $plainText)) > $f['maxLines']) {
                        $errors[$key] = "Use at most {$f['maxLines']} lines";
                    }
                    break;
                case 'date':
                    if ($value !== '' && (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) || ! checkdate((int) substr($value, 5, 2), (int) substr($value, 8, 2), (int) substr($value, 0, 4)))) {
                        $errors[$key] = 'Choose a valid date';
                    }
                    break;
                case 'color':
                    if (! preg_match(self::HEX, $value)) {
                        $errors[$key] = 'Choose a valid colour';
                    } elseif (! empty($f['allowedColors']) && ! in_array(strtolower($value), array_map('strtolower', $f['allowedColors']), true)) {
                        $errors[$key] = "Choose one of the template's colours";
                    }
                    break;
                case 'select':
                    if (! in_array($value, array_column($f['options'] ?? [], 'value'), true)) {
                        $errors[$key] = 'Choose one of the options';
                    }
                    break;
                case 'checkbox':
                    if ($value !== 'true' && $value !== 'false') {
                        $errors[$key] = 'Invalid value';
                    }
                    break;
                case 'image':
                    if ($value !== '') {
                        $img = json_decode($value, true);
                        if (! is_array($img) || ! is_string($img['upload'] ?? null) || ! preg_match('/^[0-9a-f-]{36}$/', $img['upload'])) {
                            $errors[$key] = 'Choose a valid image';
                        }
                    }
                    break;
                case 'qr':
                    if (mb_strlen($value) > 1200) {
                        $errors[$key] = 'Too long for a QR code';
                    }
                    break;
            }
        }

        return $errors;
    }

    /** @return array<string, string> field key → the template's default value */
    public static function defaultValues(array $fields): array
    {
        $out = [];
        foreach ($fields as $f) {
            if (isset($f['key'])) {
                $out[$f['key']] = (string) ($f['default'] ?? '');
            }
        }

        return $out;
    }

    /** Upload ids referenced by image values (ownership must be checked). */
    public static function referencedUploads(array $fields, array $values): array
    {
        $ids = [];
        foreach ($fields as $f) {
            if (($f['type'] ?? null) === 'image' && ! empty($values[$f['key']])) {
                $img = json_decode($values[$f['key']], true);
                if (is_array($img) && is_string($img['upload'] ?? null)) {
                    $ids[] = $img['upload'];
                }
            }
        }

        return array_values(array_unique($ids));
    }

    /** Stable content hash used to detect unpublished changes. */
    public static function contentHash(mixed $document, mixed $fields): string
    {
        return hash('sha256', json_encode([$document, $fields], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }
}
