<?php

namespace App\Services;

use App\Enums\TicketStatus;
use App\Exceptions\InvalidStateTransitionException;
use App\Exceptions\StaleTicketVersionException;
use App\Models\Ticket;
use App\Models\TicketAuditLog;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Owns the state-machine transition and the optimistic-locking UPDATE.
 *
 * The whole unit of work runs inside a single DB transaction: either the
 * ticket row changes AND its audit record is written, or nothing changes.
 */
class TicketStatusService
{
    public function transitionStatus(
        Ticket $ticket,
        User $technician,
        TicketStatus $newStatus,
        int $expectedVersion,
        ?string $notes = null,
    ): Ticket {
        return DB::transaction(function () use ($ticket, $technician, $newStatus, $expectedVersion, $notes): Ticket {
            /** @var Ticket $current */
            $current = Ticket::query()->whereKey($ticket->getKey())->firstOrFail();

            // A stale client must get 409 before any state-machine feedback,
            // otherwise a lost update would be misreported as a 422.
            if ($current->version !== $expectedVersion) {
                throw new StaleTicketVersionException;
            }

            if (! $current->status->canTransitionTo($newStatus)) {
                throw new InvalidStateTransitionException(sprintf(
                    'Transisi status dari "%s" ke "%s" tidak diizinkan.',
                    $current->status->value,
                    $newStatus->value,
                ));
            }

            if ($newStatus === TicketStatus::IN_PROGRESS
                && $current->technician_id !== null
                && $current->technician_id !== $technician->id) {
                throw new InvalidStateTransitionException(
                    'Tiket ini sedang ditangani oleh teknisi lain.',
                    'TICKET_ALREADY_ASSIGNED',
                );
            }

            if ($newStatus === TicketStatus::RESOLVED
                && $current->technician_id !== $technician->id) {
                throw new InvalidStateTransitionException(
                    'Hanya teknisi yang menangani tiket ini yang boleh menyelesaikannya.',
                    'NOT_TICKET_OWNER',
                );
            }

            $now = Carbon::now('UTC');
            $versionAfter = $expectedVersion + 1;

            // Atomic conditional UPDATE: the WHERE clause is the lock.
            // If another technician already bumped the version, 0 rows match.
            $affectedRows = Ticket::query()
                ->whereKey($current->getKey())
                ->where('version', $expectedVersion)
                ->where('status', $current->status->value)
                ->update([
                    'status' => $newStatus->value,
                    'technician_id' => $technician->id,
                    'resolved_at' => $newStatus === TicketStatus::RESOLVED ? $now : null,
                    'version' => DB::raw('version + 1'),
                    'updated_at' => $now,
                ]);

            if ($affectedRows === 0) {
                throw new StaleTicketVersionException;
            }

            // Same transaction: a failure here rolls the ticket update back.
            TicketAuditLog::create([
                'ticket_id' => $current->getKey(),
                'actor_id' => $technician->id,
                'action' => $this->actionFor($current->status, $newStatus),
                'old_status' => $current->status,
                'new_status' => $newStatus,
                'version_after' => $versionAfter,
                'notes' => $notes,
                'created_at' => $now,
            ]);

            return Ticket::query()
                ->with(['reporter', 'technician', 'auditLogs.actor'])
                ->findOrFail($current->getKey());
        });
    }

    private function actionFor(TicketStatus $from, TicketStatus $to): string
    {
        return match (true) {
            $from === TicketStatus::OPEN && $to === TicketStatus::IN_PROGRESS => 'TICKET_CLAIMED',
            $from === TicketStatus::IN_PROGRESS && $to === TicketStatus::RESOLVED => 'TICKET_RESOLVED',
            default => 'TICKET_STATUS_CHANGED',
        };
    }
}
