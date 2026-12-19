<?php

use App\Support\DesignSchema;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        foreach (DB::table('templates')->where('slug', 'like', 'cv-%')->whereNull('deleted_at')->get() as $template) {
            foreach (DB::table('template_versions')->where('template_id', $template->id)->get() as $version) {
                $document = json_decode($version->document, true) ?: [];
                $fields = json_decode($version->fields, true) ?: [];
                if (! $this->complete($document, $fields)) continue;
                DB::table('template_versions')->where('id', $version->id)->update([
                    'document' => json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'content_hash' => DesignSchema::contentHash($document, $fields),
                ]);

                DB::table('designs')->where('template_version_id', $version->id)->orderBy('id')->chunk(100, function ($designs) {
                    foreach ($designs as $design) {
                        $values = json_decode($design->values, true) ?: [];
                        if (array_key_exists('location', $values)) {
                            $values['address'] = $values['address'] ?? $values['location'];
                            unset($values['location']);
                        }
                        $legacyName = $values['full_name'] ?? $values['name'] ?? '';
                        if ($legacyName !== '' && empty($values['first_name']) && empty($values['last_name'])) {
                            $nameParts = preg_split('/\s+/', trim((string) $legacyName), 2) ?: [];
                            $values['first_name'] = $nameParts[0] ?? '';
                            $values['last_name'] = $nameParts[1] ?? '';
                        }
                        unset($values['full_name'], $values['name']);
                        DB::table('designs')->where('id', $design->id)->update([
                            'values' => json_encode($values, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                        ]);
                    }
                });
            }

            if ($template->draft_document && $template->draft_fields) {
                $document = json_decode($template->draft_document, true) ?: [];
                $fields = json_decode($template->draft_fields, true) ?: [];
                if ($this->complete($document, $fields)) DB::table('templates')->where('id', $template->id)->update([
                    'draft_document' => json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'draft_fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                ]);
            }
        }
    }

    private function complete(array &$document, array &$fields): bool
    {
        if (! isset($document['pages'][0]['elements']) || ! is_array($document['pages'][0]['elements'])) return false;
        $elements = &$document['pages'][0]['elements'];
        $changed = false;
        $findField = static function (array $fields, string $key): ?int {
            foreach ($fields as $index => $field) if (($field['key'] ?? '') === $key) return $index;
            return null;
        };
        $findElement = static function (array $elements, string $id): ?int {
            foreach ($elements as $index => $element) if (($element['id'] ?? '') === $id) return $index;
            return null;
        };

        // Upgrade the legacy one-piece location field without discarding customer-entered addresses.
        $locationIndex = $findField($fields, 'location');
        $addressIndex = $findField($fields, 'address');
        if ($locationIndex !== null && $addressIndex === null) {
            $fields[$locationIndex]['key'] = 'address';
            $fields[$locationIndex]['label'] = 'Address';
            $fields[$locationIndex]['default'] = '';
            $fields[$locationIndex]['group'] = 'Additional information';
            $fields[$locationIndex]['step'] = 1;
            $addressIndex = $locationIndex;
            $changed = true;
        }

        // Older ATS layouts use static name/title element ids instead of editable field ids.
        $nameIndex = $findElement($elements, 'name') ?? $findElement($elements, 'field-name');
        $titleIndex = $findElement($elements, 'title') ?? $findElement($elements, 'field-title');
        $nameElement = $nameIndex !== null ? $elements[$nameIndex] : ($elements[0] ?? []);
        $canvasWidth = (float) ($document['canvas']['width'] ?? 600);
        $photo = null;
        foreach ($elements as $element) if (($element['type'] ?? '') === 'image' && preg_match('/profile|photo|portrait|avatar/i', $element['id'] ?? '')) { $photo = $element; break; }
        $photoRight = $photo ? (float) $photo['x'] + (float) $photo['width'] + 18 : 32;
        $nameTop = (float) ($nameElement['y'] ?? 35);
        $nameHeight = (float) ($nameElement['height'] ?? 32);
        $remainingWidth = max(180, $canvasWidth - $photoRight - 32);
        $halfWidth = ($remainingWidth - 10) / 2;

        foreach ([['first_name', 'First name', $photoRight, $nameTop, $halfWidth], ['last_name', 'Last name', $photoRight + $halfWidth + 10, $nameTop, $halfWidth]] as [$key, $label, $x, $y, $width]) {
            if ($findField($fields, $key) !== null) continue;
            $id = "field-{$key}";
            $fields[] = $this->textField($key, $label, $id, 'Contacts');
            $elements[] = $this->cloneTextElement($nameElement, $id, $x, $y, $width, $nameHeight, '');
            $changed = true;
        }
        if ($nameIndex !== null && ($elements[$nameIndex]['text'] ?? '') !== '') {
            $elements[$nameIndex]['text'] = '';
            $changed = true;
        }

        if ($findField($fields, 'profession') === null) {
            $titleId = $titleIndex !== null ? ($elements[$titleIndex]['id'] ?? 'title') : 'field-profession';
            $fields[] = $this->textField('profession', 'Desired job title', $titleId, 'Contacts');
            if ($titleIndex === null) {
                $titleStyle = $nameElement;
                $elements[] = $this->cloneTextElement($titleStyle, $titleId, $photoRight, $nameTop + $nameHeight + 4, $remainingWidth, 24, '');
            } else {
                $elements[$titleIndex]['text'] = '';
            }
            $changed = true;
        } else {
            $professionIndex = $findField($fields, 'profession');
            $fields[$professionIndex]['label'] = 'Desired job title';
            $fields[$professionIndex]['group'] = 'Contacts';
            $fields[$professionIndex]['step'] = 1;
        }

        $contactDefaults = [
            'phone' => ['Phone', 'Contacts'],
            'email' => ['Email *', 'Contacts'],
            'address' => ['Address', 'Additional information'],
            'city' => ['City', 'Additional information'],
            'country' => ['Country', 'Additional information'],
            'post_code' => ['Post code', 'Additional information'],
        ];
        $addressElement = null;
        if ($addressIndex !== null) {
            $targetId = $fields[$addressIndex]['targets'][0]['elementId'] ?? '';
            $addressElementIndex = $findElement($elements, $targetId);
            if ($addressElementIndex !== null) $addressElement = $elements[$addressElementIndex];
        }
        if (! $addressElement) {
            $phoneIndex = $findField($fields, 'phone');
            $targetId = $phoneIndex !== null ? ($fields[$phoneIndex]['targets'][0]['elementId'] ?? '') : '';
            $phoneElementIndex = $findElement($elements, $targetId);
            $addressElement = $phoneElementIndex !== null ? $elements[$phoneElementIndex] : $nameElement;
        }
        $addressX = (float) ($addressElement['x'] ?? 32);
        $addressY = (float) ($addressElement['y'] ?? ($nameTop + 72));
        $addressWidth = (float) ($addressElement['width'] ?? ($canvasWidth - 64));
        $addressHeight = max(18, (float) ($addressElement['height'] ?? 22));
        $columns = $canvasWidth >= 480 ? 2 : 1;
        $gap = 24;
        $half = $columns === 2 ? ($canvasWidth - 2 * $addressX - $gap) / 2 : $addressWidth;
        $positions = [
            'address' => [$addressX, $addressY, $half, $addressElement['id'] ?? 'field-address'],
            'city' => [$columns === 2 ? $addressX + $half + $gap : $addressX, $addressY, $half, 'field-city'],
            'country' => [$addressX, $addressY + $addressHeight + 3, $half, 'field-country'],
            'post_code' => [$columns === 2 ? $addressX + $half + $gap : $addressX, $addressY + $addressHeight + 3, $half, 'field-post_code'],
        ];

        foreach ($contactDefaults as $key => [$label, $group]) {
            $fieldIndex = $findField($fields, $key);
            if ($fieldIndex === null && $key !== 'phone' && $key !== 'email') {
                [$x, $y, $width, $id] = $positions[$key];
                if ($key === 'address' && $locationIndex !== null) {
                    $id = $fields[$locationIndex]['targets'][0]['elementId'] ?? $id;
                    $elementIndex = $findElement($elements, $id);
                    if ($elementIndex !== null) {
                        $elements[$elementIndex]['text'] = '';
                        $elements[$elementIndex]['width'] = $width;
                        $elements[$elementIndex]['y'] = $y;
                    }
                } else {
                    $elements[] = $this->cloneTextElement($addressElement, $id, $x, $y, $width, $addressHeight, '');
                }
                $fields[] = $this->textField($key, $label, $id, $group);
                $changed = true;
                continue;
            }
            if ($fieldIndex === null) continue;
            $fields[$fieldIndex]['label'] = $label;
            $fields[$fieldIndex]['default'] = '';
            $fields[$fieldIndex]['group'] = $group;
            $fields[$fieldIndex]['step'] = 1;
            if ($key === 'email') $fields[$fieldIndex]['required'] = true;
        }

        foreach ($fields as &$field) {
            if (($field['key'] ?? '') === 'profile_photo') {
                $field['label'] = 'Profile photo (optional)';
                $field['group'] = 'Contacts';
                $field['step'] = 1;
            }
            if (in_array($field['key'] ?? '', ['linkedin', 'portfolio'], true)) {
                $field['group'] = 'Websites and social media';
                $field['step'] = 6;
            }
        }
        unset($field);

        $rank = ['profile_photo' => 0, 'first_name' => 1, 'last_name' => 2, 'profession' => 3, 'phone' => 4, 'email' => 5, 'address' => 10, 'city' => 11, 'country' => 12, 'post_code' => 13];
        $before = array_column($fields, 'key');
        usort($fields, fn ($a, $b) => ($rank[$a['key'] ?? ''] ?? 50) <=> ($rank[$b['key'] ?? ''] ?? 50));
        if ($before !== array_column($fields, 'key')) $changed = true;

        return $changed;
    }

    private function textField(string $key, string $label, string $elementId, string $group): array
    {
        return ['key' => $key, 'label' => $label, 'type' => 'text', 'targets' => [['elementId' => $elementId, 'property' => 'text']], 'default' => '', 'defaultAsCanvasPlaceholder' => true, 'required' => $key === 'email', 'group' => $group, 'step' => 1];
    }

    private function cloneTextElement(array $style, string $id, float $x, float $y, float $width, float $height, string $text): array
    {
        return [...$style, 'id' => $id, 'type' => 'text', 'x' => $x, 'y' => $y, 'width' => $width, 'height' => $height, 'text' => $text];
    }

    public function down(): void
    {
        // Preserve template and customer edits when rolling back.
    }
};
