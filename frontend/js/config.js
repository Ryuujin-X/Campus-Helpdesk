/**
 * Central configuration for the Campus Helpdesk client app.
 * All values that could change between environments live here.
 */

const runtimeConfig = typeof window !== 'undefined' ? window : {};

export const API_BASE_URL = String(
    runtimeConfig.HELPDESK_API_BASE || 'http://127.0.0.1/heldesk/backend/public/api',
).replace(/\/+$/, '');

export const STORAGE_KEYS = {
    TOKEN: 'campus_helpdesk.token',
    USER: 'campus_helpdesk.user',
    ROLE: 'campus_helpdesk.role',
};

export const PAGES = {
    LOGIN: './index.html',
    PELAPOR: './pelapor.html',
    TEKNISI: './teknisi.html',
};

export const DEMO_ACCOUNTS = [
    {
        label: 'Pelapor',
        description: 'Buat & pantau laporan',
        email: 'pelapor@kampus.ac.id',
        password: 'password',
        role: 'pelapor',
    },
    {
        label: 'Teknisi 1',
        description: 'Gedung & fasilitas',
        email: 'teknisi1@kampus.ac.id',
        password: 'password',
        role: 'teknisi',
    },
    {
        label: 'Teknisi 2',
        description: 'Jaringan & IT',
        email: 'teknisi2@kampus.ac.id',
        password: 'password',
        role: 'teknisi',
    },
];

/** SLA duration per priority, mirroring REQUIREMENTS.md FR-03. */
export const SLA_HOURS = {
    Critical: 2,
    High: 4,
    Medium: 12,
    Low: 24,
};

/** Remaining time at or below 25% of the SLA window becomes "Warning". */
export const SLA_WARNING_RATIO = 0.25;

export const SLA_TICK_INTERVAL_MS = 30_000;

export const STATUS_OPTIONS = ['All', 'Open', 'In Progress', 'Resolved'];

export const CATEGORY_OPTIONS = ['All', 'Gedung', 'IT'];

export const PRIORITY_OPTIONS = ['All', 'Low', 'Medium', 'High', 'Critical'];
