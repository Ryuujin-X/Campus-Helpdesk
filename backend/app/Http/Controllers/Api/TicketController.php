<?php

namespace App\Http\Controllers\Api;

use App\Enums\TicketPriority;
use App\Enums\TicketStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\StoreTicketRequest;
use App\Http\Requests\UpdateTicketStatusRequest;
use App\Http\Resources\TicketResource;
use App\Models\Ticket;
use App\Services\TicketService;
use App\Services\TicketStatusService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TicketController extends Controller
{
    public function __construct(
        private readonly TicketService $tickets,
        private readonly TicketStatusService $statuses,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('viewAny', Ticket::class);

        $filters = $request->validate([
            'status' => ['nullable', Rule::enum(TicketStatus::class)],
            'priority' => ['nullable', Rule::enum(TicketPriority::class)],
            'search' => ['nullable', 'string', 'max:150'],
        ]);

        $tickets = $this->tickets->listFor($request->user(), $filters);

        return response()->json([
            'success' => true,
            'message' => 'Daftar tiket berhasil diambil.',
            'data' => TicketResource::collection($tickets),
        ]);
    }

    public function store(StoreTicketRequest $request): JsonResponse
    {
        $ticket = $this->tickets->createTicket($request->user(), $request->validated());

        return response()->json([
            'success' => true,
            'message' => 'Tiket berhasil dibuat.',
            'data' => new TicketResource($ticket),
        ], 201);
    }

    public function show(Ticket $ticket): JsonResponse
    {
        $this->authorize('view', $ticket);

        $ticket->load(['reporter', 'technician', 'auditLogs.actor']);

        return response()->json([
            'success' => true,
            'message' => 'Detail tiket berhasil diambil.',
            'data' => new TicketResource($ticket),
        ]);
    }

    public function updateStatus(UpdateTicketStatusRequest $request, Ticket $ticket): JsonResponse
    {
        $this->authorize('updateStatus', $ticket);

        $validated = $request->validated();

        $ticket = $this->statuses->transitionStatus(
            ticket: $ticket,
            technician: $request->user(),
            newStatus: TicketStatus::from($validated['status']),
            expectedVersion: (int) $validated['version'],
            notes: $validated['notes'] ?? null,
        );

        return response()->json([
            'success' => true,
            'message' => sprintf('Status tiket berhasil diperbarui menjadi %s.', $ticket->status->value),
            'data' => new TicketResource($ticket),
        ]);
    }
}
