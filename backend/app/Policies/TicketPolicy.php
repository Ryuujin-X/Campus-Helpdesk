<?php

namespace App\Policies;

use App\Models\Ticket;
use App\Models\User;

class TicketPolicy
{
    /**
     * Both roles may list tickets, but the service narrows the query for pelapor.
     */
    public function viewAny(User $user): bool
    {
        return true;
    }

    /**
     * Pelapor only sees their own tickets; teknisi sees every ticket.
     */
    public function view(User $user, Ticket $ticket): bool
    {
        return $user->isTeknisi() || $ticket->reporter_id === $user->id;
    }

    /**
     * Only pelapor may open a new ticket.
     */
    public function create(User $user): bool
    {
        return $user->isPelapor();
    }

    /**
     * Only teknisi may move a ticket through the state machine.
     */
    public function updateStatus(User $user, Ticket $ticket): bool
    {
        return $user->isTeknisi();
    }
}
