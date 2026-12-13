<?php

namespace App\Enums;

use Carbon\CarbonImmutable;
use DateTimeInterface;

enum TicketPriority: string
{
    case LOW = 'Low';
    case MEDIUM = 'Medium';
    case HIGH = 'High';
    case CRITICAL = 'Critical';

    /**
     * SLA duration in hours, based on REQUIREMENTS.md FR-03.
     * Critical is an additional escalation level above High.
     */
    public function slaHours(): int
    {
        return match ($this) {
            self::CRITICAL => 2,
            self::HIGH => 4,
            self::MEDIUM => 12,
            self::LOW => 24,
        };
    }

    /**
     * Calculate the SLA deadline from a given starting point.
     * All calculations are performed in UTC, matching the database standard.
     */
    public function slaDeadline(?DateTimeInterface $from = null): CarbonImmutable
    {
        $start = $from === null
            ? CarbonImmutable::now('UTC')
            : CarbonImmutable::instance($from)->utc();

        return $start->addHours($this->slaHours());
    }

    public function label(): string
    {
        return $this->value;
    }

    /**
     * @return array<int, string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
