/**
 * Central HTTP client. Every REST call in the app goes through apiFetch so
 * bearer injection, JSON parsing, and error normalisation happen in one place.
 */

import { API_BASE_URL as CONFIGURED_API_BASE_URL, PAGES } from './config.js';
import { clearSession, getToken } from './storage.js';

/**
 * Canonical backend endpoint. config.js exposes the same value, but keeping an
 * explicit fallback here guarantees the client always targets
 * http://127.0.0.1:8000/api even if an older cached config.js is served.
 */
const API_BASE_URL = String(
    CONFIGURED_API_BASE_URL || 'http://127.0.0.1/heldesk/backend/public/api',
).replace(/\/+$/, '');

export class ApiError extends Error {
    constructor(message, { status = 0, errorCode = null, errors = null, body = null } = {}) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.errorCode = errorCode;
        this.errors = errors;
        this.body = body;
    }

    get isUnauthorized() {
        return this.status === 401;
    }

    get isForbidden() {
        return this.status === 403;
    }

    get isConflict() {
        return this.status === 409;
    }

    get isValidation() {
        return this.status === 422;
    }

    get isRateLimited() {
        return this.status === 429;
    }
}

const DEFAULT_MESSAGES = {
    0: 'Tidak dapat terhubung ke server. Pastikan backend Laravel sedang berjalan.',
    401: 'Sesi Anda telah berakhir. Silakan login kembali.',
    403: 'Anda tidak memiliki hak akses untuk aksi ini.',
    404: 'Data yang diminta tidak ditemukan.',
    409: 'Tiket baru saja diubah oleh pengguna lain.',
    422: 'Data yang dikirim tidak valid.',
    429: 'Terlalu banyak percobaan. Coba lagi sebentar lagi.',
    500: 'Terjadi kesalahan pada server.',
};

/**
 * Every request is aborted after 30 seconds. A cold local Laravel server can
 * take a moment to boot, and the login POST must not be cut off before the
 * response arrives.
 */
const REQUEST_TIMEOUT_MS = 30_000;

function isOnLoginPage() {
    const path = window.location.pathname;

    return path.endsWith('/') || path.endsWith('/index.html');
}

/**
 * @param {string} path - e.g. "/tickets" or "/tickets/12/status"
 * @param {{ method?: string, body?: unknown, headers?: Record<string,string>,
 *           signal?: AbortSignal, skipAuthRedirect?: boolean }} options
 * @returns {Promise<any>} parsed JSON envelope (or null for empty responses)
 */
export async function apiFetch(path, options = {}) {
    const {
        method = 'GET',
        body,
        headers = {},
        signal: externalSignal,
        skipAuthRedirect = false,
    } = options;

    const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
    const requestHeaders = {
        Accept: 'application/json',
        ...headers,
    };

    if (body !== undefined) {
        requestHeaders['Content-Type'] = 'application/json';
    }

    const token = getToken();

    if (token) {
        requestHeaders.Authorization = `Bearer ${token}`;
    }

    const controller = new AbortController();
    let timedOut = false;

    const timeoutId = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, REQUEST_TIMEOUT_MS);

    const abortFromCaller = () => controller.abort();

    // Bridge an optional caller-provided signal (e.g. a component unmount)
    // into our timeout controller so both cancellation sources work.
    if (externalSignal) {
        if (externalSignal.aborted) {
            controller.abort();
        } else {
            externalSignal.addEventListener('abort', abortFromCaller, { once: true });
        }
    }

    try {
        let response;
        let rawText;

        try {
            response = await fetch(url, {
                method,
                headers: requestHeaders,
                body: body === undefined ? undefined : JSON.stringify(body),
                signal: controller.signal,
            });

            rawText = await response.text();
        } catch (error) {
            if (externalSignal?.aborted) {
                throw error;
            }

            if (timedOut) {
                throw new ApiError(
                    'Permintaan melebihi batas waktu 30 detik. Silakan coba lagi.',
                    { errorCode: 'TIMEOUT' },
                );
            }

            if (error?.name === 'AbortError') {
                throw error;
            }

            // fetch() collapses DNS, connection, and CORS failures into a
            // generic TypeError ("Failed to fetch"). Surface the real cause and
            // the URL so the UI can show something actionable instead of only
            // "network error".
            const cause = error?.message ? ` Detail: ${error.message}.` : '';

            throw new ApiError(
                `${DEFAULT_MESSAGES[0]} (${url}).${cause} Pastikan backend Laravel berjalan di ${API_BASE_URL.replace(/\/api$/, '')} dan origin ${window.location.origin} diizinkan oleh konfigurasi CORS.`,
                {
                    errorCode: 'NETWORK_ERROR',
                    body: {
                        url,
                        origin: window.location.origin,
                        cause: error?.message ?? null,
                    },
                },
            );
        }

        let payload = null;

        if (rawText) {
            try {
                payload = JSON.parse(rawText);
            } catch {
                payload = null;
            }
        }

        if (!response.ok) {
            const trimmedText = typeof rawText === 'string' ? rawText.trim() : '';
            const serverDetail = payload?.message
                || (trimmedText ? trimmedText.slice(0, 300) : '');
            const fallbackMessage = DEFAULT_MESSAGES[response.status]
                ?? `Permintaan gagal dengan status HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}.`;
            const message = serverDetail || fallbackMessage;

            const error = new ApiError(message, {
                status: response.status,
                errorCode: payload?.error_code ?? null,
                errors: payload?.errors ?? null,
                body: payload ?? (trimmedText ? { raw: trimmedText.slice(0, 1000) } : null),
            });

            if (response.status === 401) {
                // Only clear the session if the request that failed used the
                // token that is still active. A delayed 401 from an older
                // request must not wipe a session created by a newer login.
                if (getToken() === token) {
                    clearSession();

                    if (!skipAuthRedirect && !isOnLoginPage()) {
                        window.location.replace(PAGES.LOGIN);
                    }
                }
            }

            throw error;
        }

        return payload;
    } finally {
        window.clearTimeout(timeoutId);
        externalSignal?.removeEventListener?.('abort', abortFromCaller);
    }
}
