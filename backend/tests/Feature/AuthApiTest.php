<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->seed();
    }

    public function test_login_returns_sanctum_token_and_user(): void
    {
        $response = $this->postJson('/api/auth/login', [
            'email' => 'pelapor@kampus.ac.id',
            'password' => 'password',
        ]);

        $response->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure([
                'data' => [
                    'token',
                    'token_type',
                    'user' => ['id', 'name', 'email', 'role'],
                ],
            ]);

        $this->assertSame('Bearer', $response->json('data.token_type'));
        $this->assertNotEmpty($response->json('data.token'));
    }

    public function test_login_with_wrong_password_returns_401(): void
    {
        $this->postJson('/api/auth/login', [
            'email' => 'pelapor@kampus.ac.id',
            'password' => 'salah',
        ])->assertStatus(401)
            ->assertJsonPath('success', false)
            ->assertJsonPath('error_code', 'INVALID_CREDENTIALS');
    }

    public function test_token_grants_access_to_me_and_can_be_revoked(): void
    {
        $token = $this->postJson('/api/login', [
            'email' => 'teknisi1@kampus.ac.id',
            'password' => 'password',
        ])->json('data.token');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/me')
            ->assertOk()
            ->assertJsonPath('data.role', 'teknisi');

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->postJson('/api/logout')
            ->assertOk()
            ->assertJsonPath('success', true);

        // Simulate a brand-new request lifecycle so the cached guard user
        // cannot mask the revoked token.
        $this->app['auth']->forgetGuards();

        $this->withHeader('Authorization', 'Bearer '.$token)
            ->getJson('/api/me')
            ->assertStatus(401);
    }

    public function test_guest_cannot_read_tickets(): void
    {
        $this->getJson('/api/tickets')
            ->assertStatus(401)
            ->assertJsonPath('error_code', 'UNAUTHENTICATED');
    }

    public function test_login_requires_valid_payload(): void
    {
        $this->postJson('/api/login', [])
            ->assertStatus(422)
            ->assertJsonPath('error_code', 'VALIDATION_ERROR');
    }
}
