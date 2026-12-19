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
                $fields = json_decode($version->fields, true) ?: [];
                if (! $this->moveFields($fields)) continue;
                $document = json_decode($version->document, true) ?: [];
                DB::table('template_versions')->where('id', $version->id)->update([
                    'fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    'content_hash' => DesignSchema::contentHash($document, $fields),
                ]);
            }

            if ($template->draft_fields) {
                $fields = json_decode($template->draft_fields, true) ?: [];
                if ($this->moveFields($fields)) {
                    DB::table('templates')->where('id', $template->id)->update([
                        'draft_fields' => json_encode($fields, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    ]);
                }
            }
        }
    }

    private function moveFields(array &$fields): bool
    {
        $changed = false;
        foreach ($fields as &$field) {
            if (! in_array($field['key'] ?? '', ['linkedin', 'portfolio'], true)) continue;
            if (($field['group'] ?? '') !== 'Websites and social media' || ($field['step'] ?? 0) !== 6) {
                $field['group'] = 'Websites and social media';
                $field['step'] = 6;
                $changed = true;
            }
        }
        unset($field);

        return $changed;
    }

    public function down(): void
    {
        // Keep the updated CV form organization.
    }
};
