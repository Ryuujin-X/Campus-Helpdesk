<?php

namespace App\Http\Resources;

use App\Models\Ticket;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin Ticket
 */
class TicketResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'ticket_code' => $this->ticket_code,
            'title' => $this->title,
            'description' => $this->description,
            'category' => $this->category->value,
            'priority' => $this->priority->value,
            'location' => $this->location,
            'status' => $this->status->value,
            'sla_deadline' => $this->sla_deadline?->toIso8601ZuluString(),
            'resolved_at' => $this->resolved_at?->toIso8601ZuluString(),
            'is_overdue' => $this->sla_deadline !== null
                && $this->resolved_at === null
                && $this->sla_deadline->isPast(),
            'version' => $this->version,
            'reporter' => new UserResource($this->whenLoaded('reporter')),
            'technician' => $this->whenLoaded('technician', fn () => $this->technician === null
                ? null
                : new UserResource($this->technician)),
            'audit_logs' => TicketAuditLogResource::collection($this->whenLoaded('auditLogs')),
            'created_at' => $this->created_at?->toIso8601ZuluString(),
            'updated_at' => $this->updated_at?->toIso8601ZuluString(),
        ];
    }
}
