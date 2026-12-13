<?php

namespace App\Models;

use App\Enums\TicketStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use RuntimeException;

#[Fillable([
    'ticket_id',
    'actor_id',
    'action',
    'old_status',
    'new_status',
    'version_after',
    'notes',
    'created_at',
])]
class TicketAuditLog extends Model
{
    /**
     * Append-only: the table only has created_at.
     */
    public $timestamps = false;

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'old_status' => TicketStatus::class,
            'new_status' => TicketStatus::class,
            'version_after' => 'integer',
            'created_at' => 'datetime',
        ];
    }

    /**
     * Immutability guard: audit records can never be updated or deleted
     * through the application layer.
     */
    protected static function booted(): void
    {
        static::updating(function (): void {
            throw new RuntimeException('Ticket audit logs are append-only and cannot be updated.');
        });

        static::deleting(function (): void {
            throw new RuntimeException('Ticket audit logs are append-only and cannot be deleted.');
        });
    }

    public function ticket(): BelongsTo
    {
        return $this->belongsTo(Ticket::class);
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
