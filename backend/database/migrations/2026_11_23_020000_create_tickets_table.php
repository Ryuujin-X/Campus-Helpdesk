<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('tickets', function (Blueprint $table) {
            $table->id();
            $table->string('ticket_code', 20)->unique();

            $table->foreignId('reporter_id')
                ->constrained('users')
                ->restrictOnDelete();

            $table->foreignId('technician_id')
                ->nullable()
                ->constrained('users')
                ->restrictOnDelete();

            $table->string('title', 150);
            $table->text('description');
            $table->enum('category', ['Gedung', 'IT'])->index();
            $table->enum('priority', ['Low', 'Medium', 'High', 'Critical'])->index();
            $table->string('location', 150);
            $table->enum('status', ['Open', 'In Progress', 'Resolved'])
                ->default('Open')
                ->index();

            // Explicit DEFAULT CURRENT_TIMESTAMP prevents MariaDB's implicit
            // "ON UPDATE CURRENT_TIMESTAMP" from silently resetting the SLA
            // deadline every time the ticket row is updated.
            $table->timestamp('sla_deadline')->useCurrent()->index();
            $table->timestamp('resolved_at')->nullable();

            // Optimistic locking control column.
            $table->unsignedInteger('version')->default(1);

            $table->timestamps();

            $table->index(['status', 'priority']);
            $table->index(['technician_id', 'status']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('tickets');
    }
};
