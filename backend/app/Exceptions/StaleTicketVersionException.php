<?php

namespace App\Exceptions;

use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Thrown when an optimistic-locking UPDATE affects zero rows because the
 * ticket has already been modified by someone else (Lost Update prevention).
 */
class StaleTicketVersionException extends Exception
{
    public function __construct(
        string $message = 'Konflik pembaruan: tiket ini baru saja diambil atau diubah oleh teknisi lain. Silakan muat ulang data terbaru.',
    ) {
        parent::__construct($message);
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => $this->getMessage(),
            'error_code' => 'STALE_TICKET_VERSION',
        ], 409);
    }
}
