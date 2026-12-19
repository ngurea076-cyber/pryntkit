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
                if (! $this->standardize($document, $fields)) continue;
                DB::table('template_versions')->where('id', $version->id)->update([
                    'document' => json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'content_hash' => DesignSchema::contentHash($document, $fields),
                ]);
            }

            if ($template->draft_document && $template->draft_fields) {
                $document = json_decode($template->draft_document, true) ?: [];
                $fields = json_decode($template->draft_fields, true) ?: [];
                if ($this->standardize($document, $fields)) DB::table('templates')->where('id', $template->id)->update([
                    'draft_document' => json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'draft_fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                ]);
            }
        }
    }

    private function standardize(array &$document, array &$fields): bool
    {
        if (! isset($document['pages'][0]['elements']) || ! is_array($document['pages'][0]['elements'])) return false;
        $elements = &$document['pages'][0]['elements'];
        $changed = false;

        foreach ($fields as &$field) {
            $key = $field['key'] ?? '';
            if (in_array($key, ['first_name', 'last_name'], true)) {
                $field['label'] = $key === 'first_name' ? 'First name' : 'Last name';
                $field['group'] = 'Contacts';
                $field['step'] = 1;
                $field['default'] = '';
                $changed = true;
            } elseif ($key === 'profession') {
                $field['label'] = 'Desired job title';
                $field['group'] = 'Contacts';
                $field['step'] = 1;
                $field['default'] = '';
                $changed = true;
            } elseif ($key === 'profile_photo') {
                $field['label'] = 'Profile photo (optional)';
                $field['group'] = 'Contacts';
                $field['step'] = 1;
                $changed = true;
            } elseif ($key === 'phone') {
                $field['label'] = 'Phone';
                $field['group'] = 'Contacts';
                $field['step'] = 1;
                $field['default'] = '';
                $changed = true;
            } elseif ($key === 'email') {
                $field['label'] = 'Email *';
                $field['required'] = true;
                $field['group'] = 'Contacts';
                $field['step'] = 1;
                $field['default'] = '';
                $changed = true;
            } elseif (in_array($key, ['address', 'city', 'country', 'post_code'], true)) {
                $field['label'] = ['address' => 'Address', 'city' => 'City', 'country' => 'Country', 'post_code' => 'Post code'][$key];
                $field['group'] = 'Additional information';
                $field['step'] = 1;
                $field['default'] = '';
                $changed = true;
            }
        }
        unset($field);

        $photoField = null;
        foreach ($fields as $index => $field) if (($field['key'] ?? '') === 'profile_photo') { $photoField = $index; break; }
        if ($photoField === null) {
            $imageId = null;
            foreach ($document['pages'] as $page) foreach ($page['elements'] ?? [] as $element) {
                if (($element['type'] ?? '') === 'image' && preg_match('/profile|photo|portrait|avatar/i', $element['id'] ?? '')) { $imageId = $element['id']; break 2; }
            }

            if (! $imageId) {
                $canvasWidth = (float) ($document['canvas']['width'] ?? 600);
                $imageId = 'cv-profile-photo';
                $elements[] = ['id' => $imageId, 'type' => 'image', 'x' => 24, 'y' => 20, 'width' => 68, 'height' => 82, 'src' => '', 'fit' => 'cover', 'placeholder' => ''];
                foreach ($elements as &$element) {
                    if (! in_array($element['id'] ?? '', ['field-first_name-1', 'field-last_name-1', 'field-profession-1'], true)) continue;
                    if ((float) ($element['x'] ?? 0) < 96) {
                        $oldRight = (float) $element['x'] + (float) $element['width'];
                        $element['x'] = 104;
                        $element['width'] = max(80, min($oldRight - 104, $canvasWidth - 124));
                    }
                }
                unset($element);
            }

            $fields[] = ['key' => 'profile_photo', 'label' => 'Profile photo (optional)', 'type' => 'image', 'targets' => [['elementId' => $imageId, 'property' => 'src']], 'default' => '', 'required' => false, 'group' => 'Contacts', 'step' => 1];
            $changed = true;
        } else {
            $field = &$fields[$photoField];
            $targetId = $field['targets'][0]['elementId'] ?? null;
            $targetExists = false;
            foreach ($document['pages'] as $page) foreach ($page['elements'] ?? [] as $element) if (($element['id'] ?? '') === $targetId && ($element['type'] ?? '') === 'image') $targetExists = true;
            if (! $targetExists) {
                $imageId = 'cv-profile-photo';
                $elements[] = ['id' => $imageId, 'type' => 'image', 'x' => 24, 'y' => 20, 'width' => 68, 'height' => 82, 'src' => '', 'fit' => 'cover', 'placeholder' => ''];
                $field['targets'] = [['elementId' => $imageId, 'property' => 'src']];
                $changed = true;
            }
            $field['label'] = 'Profile photo (optional)';
            $field['group'] = 'Contacts';
            $field['step'] = 1;
            unset($field);
        }

        $rank = ['profile_photo' => 0, 'first_name' => 1, 'last_name' => 2, 'profession' => 3, 'phone' => 4, 'email' => 5, 'address' => 10, 'city' => 11, 'country' => 12, 'post_code' => 13];
        $before = array_column($fields, 'key');
        usort($fields, fn ($a, $b) => ($rank[$a['key'] ?? ''] ?? 50) <=> ($rank[$b['key'] ?? ''] ?? 50));
        if ($before !== array_column($fields, 'key')) $changed = true;

        return $changed;
    }

    public function down(): void
    {
        // Keep standardized CV contact fields and customer content.
    }
};
