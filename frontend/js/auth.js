/**
 * Session lifecycle: login, current-user lookup, page guards, and logout.
 */

import { API_BASE_URL, PAGES } from './config.js';
import { apiFetch } from './api.js';
import {
    clearAllStorage,
    clearSession,
    getStoredUser,
    getToken,
    saveSession,
} from './storage.js';

function normalizeRole(role) {
    return String(role ?? '').trim().toLowerCase();
}

export async function login(email, password) {
    const response = await apiFetch('/auth/login', {
        method: 'POST',
        body: {
            email,
            password,
            device_name: 'campus-helpdesk-web',
        },
        skipAuthRedirect: true,
    });

    const token = response?.data?.token;
    const user = response?.data?.user;

    if (!token || !user) {
        throw new Error('Respons login tidak valid dari server. Token atau data pengguna tidak ditemukan.');
    }

    saveSession(token, user);

    return user;
}

/**
 * Fetch the authenticated profile. The backend is the source of truth for
 * the role, which is what page redirects are based on.
 */
export async function fetchCurrentUser({ force = false } = {}) {
    if (!force) {
        const cached = getStoredUser();

        if (cached) {
            return cached;
        }
    }

    const response = await apiFetch('/me', { skipAuthRedirect: true });

    saveSession(getToken(), response.data);

    return response.data;
}

export function redirectToDashboard(role) {
    const normalized = normalizeRole(role);

    if (normalized === 'teknisi') {
        window.location.replace(PAGES.TEKNISI);

        return;
    }

    if (normalized === 'pelapor') {
        window.location.replace(PAGES.PELAPOR);

        return;
    }

    // Unknown role: never bounce between dashboards. Drop the stale session
    // and return to the login screen instead of causing a redirect loop.
    clearSession();
    window.location.replace(PAGES.LOGIN);
}

/**
 * Page guard. Redirects guests to the login page and users whose role does
 * not match the dashboard they opened.
 */
export async function requireRole(expectedRole) {
    if (!getToken()) {
        window.location.replace(PAGES.LOGIN);

        return null;
    }

    const expected = normalizeRole(expectedRole);

    try {
        const user = await fetchCurrentUser({ force: true });
        const role = normalizeRole(user?.role);

        if (!role) {
            clearSession();
            window.location.replace(PAGES.LOGIN);

            return null;
        }

        if (role !== expected) {
            redirectToDashboard(role);

            return null;
        }

        return user;
    } catch (error) {
        if (error?.status === 401) {
            window.location.replace(PAGES.LOGIN);

            return null;
        }

        throw error;
    }
}

/**
 * Fire the revoke request without blocking navigation. `keepalive` lets the
 * browser finish the POST after the page unloads; if the browser cannot keep
 * it alive the local session is already gone, so logout still succeeds.
 */
async function revokeServerSession(token) {
    if (!token) {
        return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);

    try {
        await fetch(`${API_BASE_URL}/auth/logout`, {
            method: 'POST',
            headers: {
                Accept: 'application/json',
                Authorization: `Bearer ${token}`,
            },
            signal: controller.signal,
        });
    } catch {
        // Sesi lokal sudah dihapus; abaikan jika jaringan lambat/offline.
    } finally {
        window.clearTimeout(timer);
    }
}

export async function logout() {
    let token = null;

    try {
        token = getToken();
    } catch {
        token = null;
    }

    clearAllStorage();
    await revokeServerSession(token);
    window.location.replace(PAGES.LOGIN);
}
