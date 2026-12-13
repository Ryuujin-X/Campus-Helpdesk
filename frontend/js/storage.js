/**
 * Thin, failure-tolerant wrapper around localStorage/sessionStorage so
 * private-mode browsers do not break the whole app.
 */

import { STORAGE_KEYS } from './config.js';

/** Namespace for every app-scoped session key (e.g. "campus_helpdesk."). */
const SESSION_PREFIX = `${STORAGE_KEYS.TOKEN.split('.')[0]}.`;

/**
 * Legacy/alternate auth keys that older builds may have written directly.
 * They are removed alongside the namespaced keys so a failed or aborted login
 * can never leave a stale token behind for the next attempt.
 */
const LEGACY_AUTH_KEYS = [
    'token',
    'authToken',
    'auth_token',
    'access_token',
    'accessToken',
    'user',
    'currentUser',
    'role',
];

function read(key) {
    return safeGetItem(key);
}

/**
 * Read one storage entry without ever throwing (private mode, disabled
 * storage, or a blocked origin all make localStorage throw).
 */
export function safeGetItem(key, storage = window.localStorage) {
    try {
        return storage?.getItem(key) ?? null;
    } catch {
        return null;
    }
}

/**
 * Parse JSON defensively. Values such as the literal strings "undefined" and
 * "null" (written by older builds) are treated as missing, and malformed JSON
 * never propagates an exception into a module's top-level code.
 */
export function safeParseJson(rawValue, fallback = null) {
    if (typeof rawValue !== 'string') {
        return fallback;
    }

    const trimmed = rawValue.trim();

    if (!trimmed || trimmed === 'undefined' || trimmed === 'null') {
        return fallback;
    }

    try {
        const parsed = JSON.parse(trimmed);

        return parsed === null || parsed === undefined ? fallback : parsed;
    } catch {
        return fallback;
    }
}

/**
 * Convenience helper for `JSON.parse(localStorage.getItem(key))`.
 */
export function readStoredJson(key, fallback = null) {
    return safeParseJson(safeGetItem(key), fallback);
}

function write(key, value) {
    try {
        window.localStorage.setItem(key, value);
    } catch {
        // Storage unavailable: the session simply becomes in-memory-free.
    }
}

function removeFrom(storage, key) {
    try {
        storage.removeItem(key);
    } catch {
        // Ignore.
    }
}

function remove(key) {
    removeFrom(window.localStorage, key);
    removeFrom(window.sessionStorage, key);
}

/**
 * Delete every auth-related entry from a single storage area: the app's
 * namespaced keys, any legacy auth keys, and all remaining keys that share
 * the app namespace (e.g. an older role key). Unrelated preferences such as
 * "theme" are intentionally preserved.
 */
function clearStorageArea(storage) {
    try {
        const keysToRemove = [];

        for (let index = 0; index < storage.length; index += 1) {
            const key = storage.key(index);

            if (!key) {
                continue;
            }

            if (key.startsWith(SESSION_PREFIX) || LEGACY_AUTH_KEYS.includes(key)) {
                keysToRemove.push(key);
            }
        }

        keysToRemove.forEach((key) => storage.removeItem(key));
    } catch {
        // Storage unavailable: there is nothing else to clear.
    }
}

export function getToken() {
    return read(STORAGE_KEYS.TOKEN);
}

export function setToken(token) {
    if (token) {
        write(STORAGE_KEYS.TOKEN, token);
    } else {
        remove(STORAGE_KEYS.TOKEN);
    }
}

export function getStoredUser() {
    const user = safeParseJson(read(STORAGE_KEYS.USER), null);

    return user && typeof user === 'object' ? user : null;
}

export function setStoredUser(user) {
    if (user) {
        write(STORAGE_KEYS.USER, JSON.stringify(user));

        if (user.role) {
            write(STORAGE_KEYS.ROLE, String(user.role));
        }
    } else {
        remove(STORAGE_KEYS.USER);
        remove(STORAGE_KEYS.ROLE);
    }
}

export function saveSession(token, user) {
    // Always overwrite any previous session: the newest login wins.
    setToken(token);
    setStoredUser(user);
}

/**
 * Fully clear the local session from both localStorage and sessionStorage
 * before a logout redirect, so a second login always starts clean.
 */
export function clearSession() {
    // Remove the known keys explicitly first, then sweep the namespace so a
    // partial/corrupted storage cannot keep the old token alive.
    remove(STORAGE_KEYS.TOKEN);
    remove(STORAGE_KEYS.USER);
    remove(STORAGE_KEYS.ROLE);

    clearStorageArea(window.localStorage);
    clearStorageArea(window.sessionStorage);
}

/**
 * Hard reset used by logout: wipe every local and session entry before the
 * API call so a second login can never inherit anything from the old session.
 */
export function clearAllStorage() {
    try {
        window.localStorage.clear();
    } catch {
        // Storage unavailable: nothing to clear.
    }

    try {
        window.sessionStorage.clear();
    } catch {
        // Storage unavailable: nothing to clear.
    }
}
