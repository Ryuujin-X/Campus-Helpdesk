<?php

namespace Tests\Feature;

use Tests\TestCase;

class CorsTest extends TestCase
{
    public function test_cors_preflight_allows_any_frontend_origin(): void
    {
        $response = $this->call('OPTIONS', '/api/auth/login', [], [], [], [
            'HTTP_ORIGIN' => 'http://127.0.0.1:5501',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'content-type, authorization',
        ]);

        $response->assertNoContent();

        $this->assertSame('*', $response->headers->get('Access-Control-Allow-Origin'));
        $this->assertSame('POST', $response->headers->get('Access-Control-Allow-Methods'));
        $this->assertSame(
            'content-type, authorization',
            $response->headers->get('Access-Control-Allow-Headers'),
        );
    }

    public function test_cors_headers_are_added_to_actual_api_requests(): void
    {
        $response = $this->withHeader('Origin', 'http://127.0.0.1:5501')
            ->postJson('/api/auth/login', []);

        $response->assertStatus(422);

        $this->assertSame('*', $response->headers->get('Access-Control-Allow-Origin'));
    }
}
