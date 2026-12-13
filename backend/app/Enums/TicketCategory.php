<?php

namespace App\Enums;

enum TicketCategory: string
{
    case GEDUNG = 'Gedung';
    case IT = 'IT';

    public function label(): string
    {
        return match ($this) {
            self::GEDUNG => 'Gedung',
            self::IT => 'IT',
        };
    }

    /**
     * @return array<int, string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
