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
            foreach (DB::table('template_versions')->where('template_id', $template->id)->get() as $version) {
                $document = json_decode($version->document, true) ?: [];
                $fields = json_decode($version->fields, true) ?: [];
                if (! $this->clearSampleContent($document, $fields)) continue;

                DB::table('template_versions')->where('id', $version->id)->update([
                    'document' => json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'content_hash' => DesignSchema::contentHash($document, $fields),
                ]);
            }

            if ($template->draft_document && $template->draft_fields) {
                $document = json_decode($template->draft_document, true) ?: [];
                $fields = json_decode($template->draft_fields, true) ?: [];
                if ($this->clearSampleContent($document, $fields)) {
                    DB::table('templates')->where('id', $template->id)->update([
                        'draft_document' => json_encode($document, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                        'draft_fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    ]);
                }
            }
        }
    }

    private function clearSampleContent(array &$document, array &$fields): bool
    {
        $elements = [];
        foreach ($document['pages'] ?? [] as $pageIndex => $page) {
            foreach ($page['elements'] ?? [] as $elementIndex => $element) {
                if (isset($element['id'])) $elements[$element['id']] = [$pageIndex, $elementIndex];
            }
        }

        $changed = false;
        foreach ($fields as &$field) {
            if (! in_array($field['type'] ?? '', ['text', 'multiline', 'richtext'], true)) continue;

            if (($field['default'] ?? null) !== '') {
                $field['default'] = '';
                $changed = true;
            }

            foreach ($field['targets'] ?? [] as $target) {
                if (($target['property'] ?? '') !== 'text') continue;
                $elementId = $target['elementId'] ?? null;
                if (! $elementId || ! isset($elements[$elementId])) continue;
                [$pageIndex, $elementIndex] = $elements[$elementId];
                if (($document['pages'][$pageIndex]['elements'][$elementIndex]['text'] ?? null) !== '') {
                    $document['pages'][$pageIndex]['elements'][$elementIndex]['text'] = '';
                    $changed = true;
                }
            }
        }
        unset($field);

        return $changed;
    }

    public function down(): void
    {
        // Sample CV content is intentionally removed and cannot be restored safely.
    }
};
