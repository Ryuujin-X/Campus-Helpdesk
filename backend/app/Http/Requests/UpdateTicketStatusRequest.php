<?php

namespace App\Http\Requests;

use App\Enums\TicketStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateTicketStatusRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isTeknisi() ?? false;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            // version is mandatory: without it optimistic locking is impossible.
            'version' => ['required', 'integer', 'min:1'],
            'status' => ['required', Rule::enum(TicketStatus::class)],
            // REQUIREMENTS.md FR-04: a resolution must carry a note.
            'notes' => [
                'nullable',
                'string',
                'max:1000',
                Rule::requiredIf($this->input('status') === TicketStatus::RESOLVED->value),
            ],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'version.required' => 'Versi tiket (version) wajib dikirim untuk mencegah konflik data.',
            'version.integer' => 'Versi tiket harus berupa bilangan bulat.',
            'version.min' => 'Versi tiket tidak valid.',
            'status.required' => 'Status baru wajib diisi.',
            'status.enum' => 'Status harus salah satu dari: Open, In Progress, Resolved.',
            'notes.required' => 'Catatan penyelesaian wajib diisi saat menandai tiket Resolved.',
            'notes.max' => 'Catatan maksimal 1000 karakter.',
        ];
    }
}
