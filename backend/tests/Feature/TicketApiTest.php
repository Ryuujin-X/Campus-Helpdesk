<?php

namespace Tests\Feature;

use App\Enums\TicketStatus;
use App\Models\Ticket;
use App\Models\TicketAuditLog;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TicketApiTest extends TestCase
{
    use RefreshDatabase;

    private User $pelapor;

    private User $teknisi1;

    private User $teknisi2;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed();

        $this->pelapor = User::query()->where('email', 'pelapor@kampus.ac.id')->firstOrFail();
        $this->teknisi1 = User::query()->where('email', 'teknisi1@kampus.ac.id')->firstOrFail();
        $this->teknisi2 = User::query()->where('email', 'teknisi2@kampus.ac.id')->firstOrFail();
    }

    private function openTicket(): Ticket
    {
        return Ticket::query()->where('ticket_code', 'TKT-2026-0001')->firstOrFail();
    }

    public function test_pelapor_only_sees_their_own_tickets(): void
    {
        Sanctum::actingAs($this->pelapor);

        $response = $this->getJson('/api/tickets')->assertOk();

        $reporterIds = collect($response->json('data'))->pluck('reporter.id')->unique()->values()->all();

        $this->assertSame([$this->pelapor->id], $reporterIds);
    }

    public function test_teknisi_sees_every_ticket(): void
    {
        Sanctum::actingAs($this->teknisi1);

        $response = $this->getJson('/api/tickets')->assertOk();

        $this->assertCount(3, $response->json('data'));
    }

    public function test_teknisi_can_filter_tickets_by_status(): void
    {
        Sanctum::actingAs($this->teknisi1);

        $response = $this->getJson('/api/tickets?status=Open')->assertOk();

        foreach ($response->json('data') as $ticket) {
            $this->assertSame('Open', $ticket['status']);
        }
    }

    public function test_pelapor_can_create_ticket_with_sla_and_audit_log(): void
    {
        Sanctum::actingAs($this->pelapor);

        $response = $this->postJson('/api/tickets', [
            'title' => 'Lampu koridor mati',
            'description' => 'Lampu di koridor lantai 2 mati sejak semalam.',
            'category' => 'Gedung',
            'priority' => 'Critical',
            'location' => 'Gedung D - Lantai 2',
        ])->assertCreated()
            ->assertJsonPath('data.status', 'Open')
            ->assertJsonPath('data.version', 1)
            ->assertJsonPath('data.priority', 'Critical');

        $ticket = Ticket::query()->findOrFail($response->json('data.id'));

        $this->assertSame($this->pelapor->id, $ticket->reporter_id);
        $this->assertSame(TicketStatus::OPEN, $ticket->status);
        $this->assertMatchesRegularExpression('/^TKT-\d{4}-\d{4}$/', $ticket->ticket_code);

        // Critical SLA is +2 hours from creation.
        $minutes = Carbon::now('UTC')->diffInMinutes($ticket->sla_deadline, false);
        $this->assertEqualsWithDelta(120, $minutes, 2);

        $audit = TicketAuditLog::query()->where('ticket_id', $ticket->id)->sole();
        $this->assertSame('TICKET_CREATED', $audit->action);
        $this->assertSame(1, $audit->version_after);
    }

    public function test_teknisi_cannot_create_ticket(): void
    {
        Sanctum::actingAs($this->teknisi1);

        $this->postJson('/api/tickets', [
            'title' => 'Tidak boleh',
            'description' => 'Teknisi tidak membuat tiket.',
            'category' => 'IT',
            'priority' => 'Low',
            'location' => 'Gedung B',
        ])->assertStatus(403)
            ->assertJsonPath('error_code', 'FORBIDDEN');
    }

    public function test_pelapor_cannot_change_ticket_status(): void
    {
        Sanctum::actingAs($this->pelapor);

        $this->patchJson('/api/tickets/'.$this->openTicket()->id.'/status', [
            'status' => 'In Progress',
            'version' => 1,
        ])->assertStatus(403);
    }

    public function test_pelapor_cannot_view_another_reporters_ticket(): void
    {
        Sanctum::actingAs($this->pelapor);

        // TKT-2026-0002 belongs to pelapor2.
        $other = Ticket::query()->where('ticket_code', 'TKT-2026-0002')->firstOrFail();

        $this->getJson('/api/tickets/'.$other->id)->assertStatus(403);
    }

    public function test_teknisi_can_claim_open_ticket_and_version_increments(): void
    {
        Sanctum::actingAs($this->teknisi1);
        $ticket = $this->openTicket();

        $this->patchJson('/api/tickets/'.$ticket->id.'/status', [
            'status' => 'In Progress',
            'version' => 1,
            'notes' => 'Menuju lokasi.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'In Progress')
            ->assertJsonPath('data.version', 2)
            ->assertJsonPath('data.technician.id', $this->teknisi1->id);

        $ticket->refresh();
        $this->assertSame(2, $ticket->version);
        $this->assertSame($this->teknisi1->id, $ticket->technician_id);

        $audit = TicketAuditLog::query()->where('ticket_id', $ticket->id)->latest('id')->firstOrFail();
        $this->assertSame('TICKET_CLAIMED', $audit->action);
        $this->assertSame(TicketStatus::OPEN, $audit->old_status);
        $this->assertSame(TicketStatus::IN_PROGRESS, $audit->new_status);
        $this->assertSame(2, $audit->version_after);
    }

    public function test_stale_version_returns_409_and_writes_no_duplicate_audit(): void
    {
        Sanctum::actingAs($this->teknisi1);
        $ticket = $this->openTicket();

        $this->patchJson('/api/tickets/'.$ticket->id.'/status', [
            'status' => 'In Progress',
            'version' => 1,
        ])->assertOk();

        $auditCount = TicketAuditLog::query()->where('ticket_id', $ticket->id)->count();

        // Second technician replays the same stale version.
        Sanctum::actingAs($this->teknisi2);

        $this->patchJson('/api/tickets/'.$ticket->id.'/status', [
            'status' => 'In Progress',
            'version' => 1,
        ])->assertStatus(409)
            ->assertJsonPath('error_code', 'STALE_TICKET_VERSION');

        $ticket->refresh();
        $this->assertSame(2, $ticket->version);
        $this->assertSame($this->teknisi1->id, $ticket->technician_id);
        $this->assertSame($auditCount, TicketAuditLog::query()->where('ticket_id', $ticket->id)->count());
    }

    public function test_illegal_transition_is_rejected_with_422(): void
    {
        Sanctum::actingAs($this->teknisi1);
        $ticket = $this->openTicket();

        $this->patchJson('/api/tickets/'.$ticket->id.'/status', [
            'status' => 'Resolved',
            'version' => 1,
            'notes' => 'Mencoba melompati status.',
        ])->assertStatus(422)
            ->assertJsonPath('error_code', 'INVALID_STATE_TRANSITION');

        $this->assertSame(1, $ticket->refresh()->version);
    }

    public function test_non_owner_cannot_resolve_in_progress_ticket(): void
    {
        Sanctum::actingAs($this->teknisi2);

        // TKT-2026-0002 is In Progress and owned by teknisi1, version 2.
        $ticket = Ticket::query()->where('ticket_code', 'TKT-2026-0002')->firstOrFail();

        $this->patchJson('/api/tickets/'.$ticket->id.'/status', [
            'status' => 'Resolved',
            'version' => $ticket->version,
            'notes' => 'Mencoba menyelesaikan tiket orang lain.',
        ])->assertStatus(422)
            ->assertJsonPath('error_code', 'NOT_TICKET_OWNER');

        $this->assertSame(TicketStatus::IN_PROGRESS, $ticket->refresh()->status);
    }

    public function test_owner_can_resolve_and_resolved_at_is_set(): void
    {
        Sanctum::actingAs($this->teknisi1);

        $ticket = Ticket::query()->where('ticket_code', 'TKT-2026-0002')->firstOrFail();

        $this->patchJson('/api/tickets/'.$ticket->id.'/status', [
            'status' => 'Resolved',
            'version' => 2,
            'notes' => 'AC sudah diperbaiki.',
        ])->assertOk()
            ->assertJsonPath('data.status', 'Resolved')
            ->assertJsonPath('data.version', 3);

        $ticket->refresh();
        $this->assertNotNull($ticket->resolved_at);
        $this->assertSame(3, $ticket->version);
    }

    public function test_status_update_requires_version(): void
    {
        Sanctum::actingAs($this->teknisi1);

        $this->patchJson('/api/tickets/'.$this->openTicket()->id.'/status', [
            'status' => 'In Progress',
        ])->assertStatus(422)
            ->assertJsonPath('error_code', 'VALIDATION_ERROR')
            ->assertJsonValidationErrors('version');
    }

    public function test_resolving_requires_a_note(): void
    {
        Sanctum::actingAs($this->teknisi1);

        $ticket = Ticket::query()->where('ticket_code', 'TKT-2026-0002')->firstOrFail();

        $this->patchJson('/api/tickets/'.$ticket->id.'/status', [
            'status' => 'Resolved',
            'version' => $ticket->version,
        ])->assertStatus(422)
            ->assertJsonValidationErrors('notes');

        $this->assertSame(TicketStatus::IN_PROGRESS, $ticket->refresh()->status);
    }

    public function test_ticket_detail_includes_audit_trail(): void
    {
        Sanctum::actingAs($this->teknisi1);

        $ticket = $this->openTicket();

        $response = $this->getJson('/api/tickets/'.$ticket->id)->assertOk();

        $this->assertSame('TKT-2026-0001', $response->json('data.ticket_code'));
        $this->assertNotEmpty($response->json('data.audit_logs'));
        $this->assertSame('TICKET_CREATED', $response->json('data.audit_logs.0.action'));
    }
}
