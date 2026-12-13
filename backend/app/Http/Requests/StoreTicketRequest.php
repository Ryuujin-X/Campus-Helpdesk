<?php

namespace App\Http\Requests;

use App\Enums\TicketCategory;
use App\Enums\TicketPriority;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreTicketRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isPelapor() ?? false;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'title' => ['required', 'string', 'max:150'],
            'description' => ['required', 'string', 'max:5000'],
            'category' => ['required', Rule::enum(TicketCategory::class)],
            'priority' => ['required', Rule::enum(TicketPriority::class)],
            'location' => ['required', 'string', 'max:150'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'title.required' => 'Judul tiket wajib diisi.',
            'title.max' => 'Judul tiket maksimal 150 karakter.',
            'description.required' => 'Deskripsi kerusakan wajib diisi.',
            'category.required' => 'Kategori wajib dipilih.',
            'category.enum' => 'Kategori harus salah satu dari: Gedung, IT.',
            'priority.required' => 'Prioritas wajib dipilih.',
            'priority.enum' => 'Prioritas harus salah satu dari: Low, Medium, High, Critical.',
            'location.required' => 'Lokasi wajib diisi.',
        ];
    }
}
