<?php

use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Web Routes
|--------------------------------------------------------------------------
|
| This project is an API-only backend. The user interface lives entirely in
| the separate frontend/ directory (HTML + Vanilla JS + Tailwind CSS).
| No Blade views are rendered for the application UI.
|
*/

Route::get('/', function () {
    return response()->json([
        'success' => true,
        'message' => 'Campus Helpdesk REST API. Gunakan frontend/ untuk antarmuka.',
        'data' => [
            'api_base_url' => url('/api'),
        ],
    ]);
});
