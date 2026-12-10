<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('designs', function (Blueprint $table): void {
            $table->string('slug', 160)->nullable()->after('title');
        });

        $used = [];
        DB::table('designs')->select(['id', 'user_id', 'title'])->orderBy('id')->chunkById(500, function ($designs) use (&$used): void {
            foreach ($designs as $design) {
                $base = Str::limit(Str::slug($design->title) ?: 'design', 140, '');
                $owner = (string) $design->user_id;
                $number = ($used[$owner][$base] ?? 0) + 1;
                $used[$owner][$base] = $number;
                $suffix = $number > 1 ? '-'.$number : '';
                $slug = Str::limit($base, 160 - strlen($suffix), '').$suffix;
                DB::table('designs')->where('id', $design->id)->update(['slug' => $slug]);
            }
        }, 'id');

        Schema::table('designs', function (Blueprint $table): void {
            $table->string('slug', 160)->nullable(false)->change();
            $table->unique(['user_id', 'slug']);
        });
    }

    public function down(): void
    {
        Schema::table('designs', function (Blueprint $table): void {
            $table->dropUnique(['user_id', 'slug']);
            $table->dropColumn('slug');
        });
    }
};
