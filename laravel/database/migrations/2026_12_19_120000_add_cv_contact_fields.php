<?php

use App\Support\DesignSchema;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $templates = DB::table('templates')->where('slug', 'like', 'cv-%')->whereNull('deleted_at')->get();

        foreach ($templates as $template) {
            $versions = DB::table('template_versions')->where('template_id', $template->id)->get();
            foreach ($versions as $version) {
                $document = json_decode($version->document, true) ?: [];
                $fields = json_decode($version->fields, true) ?: [];
                [$document, $fields, $changed] = $this->upgrade($document, $fields);
                if (! $changed) continue;

                DB::table('template_versions')->where('id', $version->id)->update([
                    'document' => json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'content_hash' => DesignSchema::contentHash($document, $fields),
                ]);

                // Existing saved CV content moves from the single Location field into Address.
                DB::table('designs')->where('template_version_id', $version->id)->orderBy('id')->chunk(100, function ($designs) {
                    foreach ($designs as $design) {
                        $values = json_decode($design->values, true) ?: [];
                        if (array_key_exists('location', $values)) {
                            $values['address'] = $values['address'] ?? $values['location'];
                            unset($values['location']);
                            DB::table('designs')->where('id', $design->id)->update(['values' => json_encode($values, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)]);
                        }
                    }
                });
            }

            if ($template->draft_document && $template->draft_fields) {
                $draftDocument = json_decode($template->draft_document, true) ?: [];
                $draftFields = json_decode($template->draft_fields, true) ?: [];
                [$draftDocument, $draftFields, $changed] = $this->upgrade($draftDocument, $draftFields);
                if ($changed) DB::table('templates')->where('id', $template->id)->update([
                    'draft_document' => json_encode($draftDocument, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'draft_fields' => json_encode($draftFields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                ]);
            }
        }
    }

    /** @return array{array, array, bool} */
    private function upgrade(array $document, array $fields): array
    {
        $keys = array_column($fields, 'key');
        if (in_array('first_name', $keys, true)) return [$document, $fields, false];

        $pages = $document['pages'] ?? [];
        if (! isset($pages[0]['elements']) || ! is_array($pages[0]['elements'])) return [$document, $fields, false];
        $elements = &$document['pages'][0]['elements'];
        $locationIndex = null;
        foreach ($elements as $index => $element) {
            if (($element['id'] ?? '') === 'field-location-1' && ($element['type'] ?? '') === 'text') {
                $locationIndex = $index;
                break;
            }
        }
        if ($locationIndex === null) return [$document, $fields, false];

        $location = $elements[$locationIndex];
        $heading = collect($elements)->first(fn ($element) => ($element['type'] ?? '') === 'text' && preg_match('/^(section-|main-)/', $element['id'] ?? ''));
        $canvasWidth = (float) ($document['canvas']['width'] ?? 600);
        $mainX = (float) ($heading['x'] ?? 36);
        $mainWidth = min((float) ($heading['width'] ?? ($canvasWidth - $mainX - 36)), $canvasWidth - $mainX - 24);
        $nameColor = $heading['color'] ?? '#1F2937';
        $nameFont = $heading['fontFamily'] ?? 'sans';
        $nameSize = max(22, min(30, $mainWidth * 0.055));
        $gap = 8;
        $half = ($mainWidth - $gap) / 2;

        $elements[] = $this->textElement('field-first_name-1', $mainX, 18, $half, 34, 'First name', $nameSize, $nameColor, $nameFont, 700);
        $elements[] = $this->textElement('field-last_name-1', $mainX + $half + $gap, 18, $half, 34, 'Last name', $nameSize, $nameColor, $nameFont, 700);
        $elements[] = $this->textElement('field-profession-1', $mainX, 54, $mainWidth, 20, 'Profession', max(12, min(16, $nameSize * 0.5)), $nameColor, $nameFont, 500);

        $lineHeight = max(16, (float) ($location['height'] ?? 17));
        $lineGap = 2;
        $elements[$locationIndex]['id'] = 'field-address-1';
        $elements[$locationIndex]['text'] = 'Address';
        $elements[$locationIndex]['height'] = $lineHeight;
        foreach ([['city', 'City'], ['country', 'Country'], ['post_code', 'Post code']] as $index => [$key, $label]) {
            $node = $location;
            $node['id'] = "field-{$key}-1";
            $node['text'] = $label;
            $node['y'] = (float) $location['y'] + ($index + 1) * ($lineHeight + $lineGap);
            $node['height'] = $lineHeight;
            $elements[] = $node;
        }

        $extraHeight = 3 * ($lineHeight + $lineGap);
        foreach ($elements as &$element) {
            if (in_array($element['id'] ?? '', ['field-address-1', 'field-city-1', 'field-country-1', 'field-post_code-1'], true)) continue;
            $overlapsColumn = (float) ($element['x'] ?? 0) < (float) $location['x'] + (float) $location['width']
                && (float) ($element['x'] ?? 0) + (float) ($element['width'] ?? 0) > (float) $location['x'];
            if ($overlapsColumn && (float) ($element['y'] ?? 0) > (float) $location['y']) $element['y'] = (float) $element['y'] + $extraHeight;
        }
        unset($element);

        foreach ($fields as &$field) {
            if (($field['key'] ?? '') === 'location') {
                $field['key'] = 'address';
                $field['label'] = 'Address';
                $field['targets'] = [['elementId' => 'field-address-1', 'property' => 'text']];
                $field['default'] = '';
                $field['defaultAsCanvasPlaceholder'] = true;
                $field['group'] = 'Additional information';
                $field['step'] = 1;
            }
        }
        unset($field);

        $fields = array_values(array_filter($fields, fn ($field) => ! in_array($field['key'] ?? '', ['first_name', 'last_name', 'profession', 'city', 'country', 'post_code'], true)));
        $newFields = [
            ['key' => 'first_name', 'label' => 'First name', 'type' => 'text', 'targets' => [['elementId' => 'field-first_name-1', 'property' => 'text']], 'default' => '', 'defaultAsCanvasPlaceholder' => true, 'required' => false, 'group' => 'Contacts', 'step' => 1],
            ['key' => 'last_name', 'label' => 'Last name', 'type' => 'text', 'targets' => [['elementId' => 'field-last_name-1', 'property' => 'text']], 'default' => '', 'defaultAsCanvasPlaceholder' => true, 'required' => false, 'group' => 'Contacts', 'step' => 1],
            ['key' => 'profession', 'label' => 'Profession', 'type' => 'text', 'targets' => [['elementId' => 'field-profession-1', 'property' => 'text']], 'default' => '', 'defaultAsCanvasPlaceholder' => true, 'required' => false, 'group' => 'Contacts', 'step' => 1],
            ['key' => 'city', 'label' => 'City', 'type' => 'text', 'targets' => [['elementId' => 'field-city-1', 'property' => 'text']], 'default' => '', 'defaultAsCanvasPlaceholder' => true, 'required' => false, 'group' => 'Additional information', 'step' => 1],
            ['key' => 'country', 'label' => 'Country', 'type' => 'text', 'targets' => [['elementId' => 'field-country-1', 'property' => 'text']], 'default' => '', 'defaultAsCanvasPlaceholder' => true, 'required' => false, 'group' => 'Additional information', 'step' => 1],
            ['key' => 'post_code', 'label' => 'Post code', 'type' => 'text', 'targets' => [['elementId' => 'field-post_code-1', 'property' => 'text']], 'default' => '', 'defaultAsCanvasPlaceholder' => true, 'required' => false, 'group' => 'Additional information', 'step' => 1],
        ];
        foreach ($fields as &$field) {
            if (in_array($field['key'] ?? '', ['linkedin', 'portfolio'], true)) {
                $field['group'] = 'Additional information';
                $field['step'] = 1;
            }
            if (($field['key'] ?? '') === 'email') {
                $field['label'] = 'Email *';
                $field['required'] = true;
                $field['group'] = 'Contacts';
                $field['step'] = 1;
            }
            if (($field['key'] ?? '') === 'phone') {
                $field['label'] = 'Phone';
                $field['group'] = 'Contacts';
                $field['step'] = 1;
            }
            if (($field['key'] ?? '') === 'profile_photo') $field['label'] = 'Profile photo (optional)';
        }
        unset($field);
        array_push($fields, ...$newFields);

        $rank = ['profile_photo' => 0, 'first_name' => 1, 'last_name' => 2, 'profession' => 3, 'phone' => 4, 'email' => 5, 'address' => 10, 'city' => 11, 'country' => 12, 'post_code' => 13, 'linkedin' => 14, 'portfolio' => 15];
        usort($fields, fn ($a, $b) => ($rank[$a['key']] ?? 50) <=> ($rank[$b['key']] ?? 50));

        return [$document, $fields, true];
    }

    private function textElement(string $id, float $x, float $y, float $width, float $height, string $text, float $fontSize, string $color, string $fontFamily, int $fontWeight): array
    {
        return [
            'id' => $id, 'type' => 'text', 'x' => $x, 'y' => $y, 'width' => $width, 'height' => $height, 'text' => $text,
            'fontFamily' => $fontFamily, 'fontSize' => $fontSize, 'fontWeight' => $fontWeight, 'italic' => false,
            'color' => $color, 'align' => 'left', 'verticalAlign' => 'middle', 'lineHeight' => 1.15,
            'letterSpacing' => 0, 'uppercase' => false, 'semicolonNewLines' => false,
        ];
    }

    public function down(): void
    {
        // Keep CV edits and customer resume content intact if this migration is rolled back.
    }
};
