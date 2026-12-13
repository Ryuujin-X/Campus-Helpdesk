<?php

namespace App\Exceptions;

use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Thrown when a status change violates the ticket state machine or when a
 * technician tries to resolve a ticket that is handled by someone else.
 */
class InvalidStateTransitionException extends Exception
{
    public function __construct(
        string $message = 'Perubahan status tiket tidak diizinkan.',
        protected string $errorCode = 'INVALID_STATE_TRANSITION',
    ) {
        parent::__construct($message);
    }

    public function errorCode(): string
    {
        return $this->errorCode;
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json([
            'success' => false,
            'message' => $this->getMessage(),
            'error_code' => $this->errorCode,
        ], 422);
    }
}
