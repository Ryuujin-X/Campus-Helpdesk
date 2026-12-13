<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Records the optimistic-lock version that a transition produced, so the
     * audit trail can be correlated with the ticket version history.
     */
    public function up(): void
    {
        Schema::table('ticket_audit_logs', function (Blueprint $table) {
            $table->unsignedInteger('version_after')
                ->nullable()
                ->after('new_status');
        });
    }

    public function down(): void
    {
        Schema::table('ticket_audit_logs', function (Blueprint $table) {
            $table->dropColumn('version_after');
        });
    }
};
