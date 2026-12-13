<?php

use App\Exceptions\InvalidStateTransitionException;
use App\Exceptions\StaleTicketVersionException;
use App\Http\Middleware\EnsureUserHasRole;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'role' => EnsureUserHasRole::class,
        ]);

        // API routes are JSON-only: never try to resolve a "login" web route
        // when an unauthenticated request arrives without an Accept header.
        $middleware->redirectGuestsTo(
            fn (Request $request) => $request->is('api/*') ? null : '/',
        );
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        // Never leak an HTML error page to the JSON client.
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );

        $exceptions->render(
            fn (StaleTicketVersionException $e, Request $request) => $e->render($request),
        );

        $exceptions->render(
            fn (InvalidStateTransitionException $e, Request $request) => $e->render($request),
        );

        $exceptions->render(fn (ValidationException $e) => response()->json([
            'success' => false,
            'message' => 'Data yang dikirim tidak valid.',
            'error_code' => 'VALIDATION_ERROR',
            'errors' => $e->errors(),
        ], 422));

        $exceptions->render(fn (AuthenticationException $e) => response()->json([
            'success' => false,
            'message' => 'Sesi tidak valid atau token telah kedaluwarsa. Silakan login kembali.',
            'error_code' => 'UNAUTHENTICATED',
        ], 401));

        $exceptions->render(fn (AccessDeniedHttpException $e) => response()->json([
            'success' => false,
            'message' => $e->getMessage() !== '' ? $e->getMessage() : 'Anda tidak memiliki hak akses untuk aksi ini.',
            'error_code' => 'FORBIDDEN',
        ], 403));

        $exceptions->render(fn (NotFoundHttpException $e) => response()->json([
            'success' => false,
            'message' => 'Data yang diminta tidak ditemukan.',
            'error_code' => 'NOT_FOUND',
        ], 404));
    })->create();
