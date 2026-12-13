<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\TicketController;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Campus Helpdesk REST API
|--------------------------------------------------------------------------
|
| Every route is stateless and returns JSON. Authentication uses Sanctum
| personal access tokens sent as "Authorization: Bearer <token>".
|
| Canonical paths follow ARCHITECTURE.md (/api/auth/*); the short aliases
| (/api/login, /api/logout, /api/me) are kept for the frontend client.
|
*/

Route::middleware('throttle:login')->group(function (): void {
    Route::post('/auth/login', [AuthController::class, 'login']);
    Route::post('/login', [AuthController::class, 'login']);
});

Route::middleware('auth:sanctum')->group(function (): void {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/logout', [AuthController::class, 'logout']);

    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::get('/me', [AuthController::class, 'me']);

    Route::get('/tickets', [TicketController::class, 'index']);

    Route::post('/tickets', [TicketController::class, 'store'])
        ->middleware('role:pelapor');

    Route::get('/tickets/{ticket}', [TicketController::class, 'show'])
        ->whereNumber('ticket');

    // The critical optimistic-locking endpoint (the "30%").
    Route::patch('/tickets/{ticket}/status', [TicketController::class, 'updateStatus'])
        ->whereNumber('ticket')
        ->middleware('role:teknisi');
});
