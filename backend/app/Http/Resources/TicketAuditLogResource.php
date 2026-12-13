<?php

namespace App\Http\Resources;

use App\Models\TicketAuditLog;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin TicketAuditLog
 */
class TicketAuditLogResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'action' => $this->action,
            'old_status' => $this->old_status?->value,
            'new_status' => $this->new_status?->value,
            'version_after' => $this->version_after,
            'notes' => $this->notes,
            'actor' => $this->whenLoaded('actor', fn () => $this->actor === null
                ? null
                : [
                    'id' => $this->actor->id,
                    'name' => $this->actor->name,
                    'role' => $this->actor->role->value,
                ]),
            'created_at' => $this->created_at?->toIso8601ZuluString(),
        ];
    }
}
