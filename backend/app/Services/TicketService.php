<?php

namespace App\Services;

use App\Enums\TicketCategory;
use App\Enums\TicketPriority;
use App\Enums\TicketStatus;
use App\Models\Ticket;
use App\Models\TicketAuditLog;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class TicketService
{
    /**
     * Role-aware listing. Pelapor is hard-scoped to their own reports.
     *
     * @param  array{status?: string|null, priority?: string|null, search?: string|null}  $filters
     * @return Collection<int, Ticket>
     */
    public function listFor(User $user, array $filters = []): Collection
    {
        $query = Ticket::query()
            ->with(['reporter', 'technician'])
            ->orderByDesc('created_at')
            ->orderByDesc('id');

        if ($user->isPelapor()) {
            $query->where('reporter_id', $user->id);
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['priority'])) {
            $query->where('priority', $filters['priority']);
        }

        if (! empty($filters['search'])) {
            $term = '%'.$filters['search'].'%';
            $query->where(function ($inner) use ($term): void {
                $inner->where('ticket_code', 'like', $term)
                    ->orWhere('title', 'like', $term)
                    ->orWhere('location', 'like', $term);
            });
        }

        return $query->get();
    }

    /**
     * Create the ticket, derive the SLA deadline, and write the initial audit
     * row as one atomic unit.
     *
     * @param  array<string, mixed>  $data
     */
    public function createTicket(User $reporter, array $data): Ticket
    {
        return DB::transaction(function () use ($reporter, $data): Ticket {
            $now = Carbon::now('UTC');

            $priority = $data['priority'] instanceof TicketPriority
                ? $data['priority']
                : TicketPriority::from($data['priority']);

            $category = $data['category'] instanceof TicketCategory
                ? $data['category']
                : TicketCategory::from($data['category']);

            $ticket = Ticket::create([
                'ticket_code' => 'TMP-'.Str::upper(Str::random(8)),
                'reporter_id' => $reporter->id,
                'technician_id' => null,
                'title' => $data['title'],
                'description' => $data['description'],
                'category' => $category,
                'priority' => $priority,
                'location' => $data['location'],
                'status' => TicketStatus::OPEN,
                'sla_deadline' => $priority->slaDeadline($now),
                'resolved_at' => null,
                'version' => 1,
            ]);

            // The human-friendly code is derived from the auto-increment id,
            // which is already unique and race-free.
            $ticket->forceFill([
                'ticket_code' => sprintf('TKT-%s-%04d', $now->format('Y'), $ticket->id),
            ])->save();

            TicketAuditLog::create([
                'ticket_id' => $ticket->id,
                'actor_id' => $reporter->id,
                'action' => 'TICKET_CREATED',
                'old_status' => null,
                'new_status' => TicketStatus::OPEN,
                'version_after' => 1,
                'notes' => 'Tiket dibuat oleh pelapor.',
                'created_at' => $now,
            ]);

            return $ticket->load(['reporter', 'technician', 'auditLogs.actor']);
        });
    }
}
