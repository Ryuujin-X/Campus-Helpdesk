<?php

namespace Database\Seeders;

use App\Enums\TicketCategory;
use App\Enums\TicketPriority;
use App\Enums\TicketStatus;
use App\Enums\UserRole;
use App\Models\Ticket;
use App\Models\TicketAuditLog;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        DB::transaction(function (): void {
            $now = Carbon::now('UTC')->startOfSecond();

            $pelapor1 = User::updateOrCreate(
                ['email' => 'pelapor@kampus.ac.id'],
                [
                    'name' => 'Rani Pelapor',
                    'password' => 'password',
                    'role' => UserRole::PELAPOR,
                ],
            );

            $pelapor2 = User::updateOrCreate(
                ['email' => 'pelapor2@kampus.ac.id'],
                [
                    'name' => 'Budi Pelapor',
                    'password' => 'password',
                    'role' => UserRole::PELAPOR,
                ],
            );

            $teknisi1 = User::updateOrCreate(
                ['email' => 'teknisi1@kampus.ac.id'],
                [
                    'name' => 'Agus Teknisi Gedung',
                    'password' => 'password',
                    'role' => UserRole::TEKNISI,
                ],
            );

            $teknisi2 = User::updateOrCreate(
                ['email' => 'teknisi2@kampus.ac.id'],
                [
                    'name' => 'Dewi Teknisi IT',
                    'password' => 'password',
                    'role' => UserRole::TEKNISI,
                ],
            );

            // Tiket 1: Open + Critical, bahan uji race condition (version = 1).
            $openCreatedAt = $now->copy()->subMinutes(30);
            $openTicket = $this->createTicket([
                'ticket_code' => 'TKT-2026-0001',
                'reporter_id' => $pelapor1->id,
                'technician_id' => null,
                'title' => 'Panel listrik Gedung C mengeluarkan percikan api',
                'description' => 'Panel listrik di koridor lantai 3 mengeluarkan percikan api dan bau terbakar. Area sekitar sudah dikosongkan sementara.',
                'category' => TicketCategory::GEDUNG,
                'priority' => TicketPriority::CRITICAL,
                'location' => 'Gedung C - Lantai 3, dekat Ruang 302',
                'status' => TicketStatus::OPEN,
                'sla_deadline' => TicketPriority::CRITICAL->slaDeadline($openCreatedAt),
                'resolved_at' => null,
                'version' => 1,
            ], $openCreatedAt);

            $this->writeAuditLog(
                ticket: $openTicket,
                actor: $pelapor1,
                action: 'TICKET_CREATED',
                oldStatus: null,
                newStatus: TicketStatus::OPEN,
                notes: 'Tiket dibuat oleh pelapor.',
                at: $openCreatedAt,
                versionAfter: 1,
            );

            // Tiket 2: In Progress, ditangani Teknisi 1, mendekati batas SLA.
            $progressCreatedAt = $now->copy()->subHours(3);
            $progressClaimedAt = $now->copy()->subMinutes(150);
            $progressTicket = $this->createTicket([
                'ticket_code' => 'TKT-2026-0002',
                'reporter_id' => $pelapor2->id,
                'technician_id' => $teknisi1->id,
                'title' => 'AC Ruang 204 tidak dingin',
                'description' => 'AC di Ruang 204 hanya mengeluarkan angin panas sejak pagi. Mahasiswa mengeluh ruangan tidak nyaman untuk perkuliahan.',
                'category' => TicketCategory::GEDUNG,
                'priority' => TicketPriority::HIGH,
                'location' => 'Gedung A - Ruang 204',
                'status' => TicketStatus::IN_PROGRESS,
                'sla_deadline' => TicketPriority::HIGH->slaDeadline($progressCreatedAt),
                'resolved_at' => null,
                'version' => 2,
            ], $progressCreatedAt, $progressClaimedAt);

            $this->writeAuditLog(
                ticket: $progressTicket,
                actor: $pelapor2,
                action: 'TICKET_CREATED',
                oldStatus: null,
                newStatus: TicketStatus::OPEN,
                notes: 'Tiket dibuat oleh pelapor.',
                at: $progressCreatedAt,
                versionAfter: 1,
            );

            $this->writeAuditLog(
                ticket: $progressTicket,
                actor: $teknisi1,
                action: 'TICKET_CLAIMED',
                oldStatus: TicketStatus::OPEN,
                newStatus: TicketStatus::IN_PROGRESS,
                notes: 'Teknisi menuju lokasi untuk pengecekan unit AC.',
                at: $progressClaimedAt,
                versionAfter: 2,
            );

            // Tiket 3: Resolved, dengan riwayat audit lengkap.
            $resolvedCreatedAt = $now->copy()->subDays(2);
            $resolvedClaimedAt = $resolvedCreatedAt->copy()->addHour();
            $resolvedAt = $resolvedCreatedAt->copy()->addHours(5);
            $resolvedTicket = $this->createTicket([
                'ticket_code' => 'TKT-2026-0003',
                'reporter_id' => $pelapor1->id,
                'technician_id' => $teknisi2->id,
                'title' => 'Jaringan Wi-Fi Laboratorium Komputer terputus',
                'description' => 'Seluruh komputer di Laboratorium Komputer tidak dapat terhubung ke jaringan Wi-Fi kampus sejak pagi.',
                'category' => TicketCategory::IT,
                'priority' => TicketPriority::MEDIUM,
                'location' => 'Gedung B - Laboratorium Komputer 1',
                'status' => TicketStatus::RESOLVED,
                'sla_deadline' => TicketPriority::MEDIUM->slaDeadline($resolvedCreatedAt),
                'resolved_at' => $resolvedAt,
                'version' => 3,
            ], $resolvedCreatedAt, $resolvedAt);

            $this->writeAuditLog(
                ticket: $resolvedTicket,
                actor: $pelapor1,
                action: 'TICKET_CREATED',
                oldStatus: null,
                newStatus: TicketStatus::OPEN,
                notes: 'Tiket dibuat oleh pelapor.',
                at: $resolvedCreatedAt,
                versionAfter: 1,
            );

            $this->writeAuditLog(
                ticket: $resolvedTicket,
                actor: $teknisi2,
                action: 'TICKET_CLAIMED',
                oldStatus: TicketStatus::OPEN,
                newStatus: TicketStatus::IN_PROGRESS,
                notes: 'Teknisi melakukan pemeriksaan switch dan access point laboratorium.',
                at: $resolvedClaimedAt,
                versionAfter: 2,
            );

            $this->writeAuditLog(
                ticket: $resolvedTicket,
                actor: $teknisi2,
                action: 'TICKET_RESOLVED',
                oldStatus: TicketStatus::IN_PROGRESS,
                newStatus: TicketStatus::RESOLVED,
                notes: 'Access point diganti dan koneksi Wi-Fi telah diuji normal kembali.',
                at: $resolvedAt,
                versionAfter: 3,
            );
        });
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function createTicket(array $attributes, Carbon $createdAt, ?Carbon $updatedAt = null): Ticket
    {
        $ticket = Ticket::create($attributes);

        // Preserve deterministic demo timestamps without triggering automatic
        // timestamp overwrites. Version is intentionally set explicitly above.
        $ticket->timestamps = false;
        $ticket->forceFill([
            'created_at' => $createdAt,
            'updated_at' => $updatedAt ?? $createdAt,
        ])->saveQuietly();
        $ticket->timestamps = true;

        return $ticket->refresh();
    }

    private function writeAuditLog(
        Ticket $ticket,
        User $actor,
        string $action,
        ?TicketStatus $oldStatus,
        TicketStatus $newStatus,
        ?string $notes,
        Carbon $at,
        ?int $versionAfter = null,
    ): void {
        TicketAuditLog::create([
            'ticket_id' => $ticket->id,
            'actor_id' => $actor->id,
            'action' => $action,
            'old_status' => $oldStatus,
            'new_status' => $newStatus,
            'version_after' => $versionAfter,
            'notes' => $notes,
            'created_at' => $at,
        ]);
    }
}
