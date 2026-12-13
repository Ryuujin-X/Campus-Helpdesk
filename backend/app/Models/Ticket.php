<?php

namespace App\Models;

use App\Enums\TicketCategory;
use App\Enums\TicketPriority;
use App\Enums\TicketStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

#[Fillable([
    'ticket_code',
    'reporter_id',
    'technician_id',
    'title',
    'description',
    'category',
    'priority',
    'location',
    'status',
    'sla_deadline',
    'resolved_at',
    'version',
])]
class Ticket extends Model
{
    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'category' => TicketCategory::class,
            'priority' => TicketPriority::class,
            'status' => TicketStatus::class,
            'sla_deadline' => 'datetime',
            'resolved_at' => 'datetime',
            'version' => 'integer',
        ];
    }

    public function reporter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reporter_id');
    }

    public function technician(): BelongsTo
    {
        return $this->belongsTo(User::class, 'technician_id');
    }

    /**
     * Full, append-only audit trail for this ticket.
     */
    public function auditLogs(): HasMany
    {
        return $this->hasMany(TicketAuditLog::class)->latest('created_at');
    }

    public function isResolved(): bool
    {
        return $this->status === TicketStatus::RESOLVED;
    }
}
