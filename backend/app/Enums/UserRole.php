<?php

namespace App\Enums;

enum UserRole: string
{
    case PELAPOR = 'pelapor';
    case TEKNISI = 'teknisi';

    /**
     * Human readable label for UI and audit messages.
     */
    public function label(): string
    {
        return match ($this) {
            self::PELAPOR => 'Pelapor',
            self::TEKNISI => 'Teknisi',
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
