/**
 * Theme manager for the Campus Helpdesk client.
 *
 * The `dark` class itself is applied by a tiny inline script in the <head> of
 * every page so the correct theme is painted before first render. This module
 * handles persistence, toggle buttons, and cross-tab synchronisation.
 */

const STORAGE_KEY = 'theme';
const DEFAULT_THEME = 'dark';
const VALID_THEMES = new Set(['dark', 'light']);

function readStoredTheme() {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);

        return VALID_THEMES.has(stored) ? stored : DEFAULT_THEME;
    } catch {
        return DEFAULT_THEME;
    }
}

export function getTheme() {
    return readStoredTheme();
}

function updateColorScheme(theme) {
    document.documentElement.style.colorScheme = theme;

    const meta = document.querySelector('meta[name="color-scheme"]');

    if (meta) {
        meta.setAttribute('content', theme);
    }
}

function updateToggles(theme) {
    const dark = theme === 'dark';
    const actionLabel = dark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap';
    const actionText = dark ? 'Terang' : 'Gelap';
    const visibleIcon = dark ? 'light' : 'dark';

    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
        button.setAttribute('aria-label', actionLabel);
        button.setAttribute('aria-pressed', String(dark));
        button.setAttribute('title', actionLabel);

        button.querySelectorAll('[data-theme-icon]').forEach((icon) => {
            icon.classList.toggle('hidden', icon.dataset.themeIcon !== visibleIcon);
        });

        button.querySelectorAll('[data-theme-label]').forEach((label) => {
            label.textContent = actionText;
        });
    });
}

export function applyTheme(theme) {
    const next = VALID_THEMES.has(theme) ? theme : DEFAULT_THEME;

    document.documentElement.classList.toggle('dark', next === 'dark');
    updateColorScheme(next);
    updateToggles(next);
    document.dispatchEvent(new CustomEvent('themechange', { detail: { theme: next } }));

    return next;
}

export function setTheme(theme) {
    const next = applyTheme(theme);

    try {
        window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
        // Storage unavailable (private mode): the theme still applies for this page.
    }

    return next;
}

export function toggleTheme() {
    return setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

function bindToggles() {
    document.querySelectorAll('[data-theme-toggle]').forEach((button) => {
        if (button.dataset.themeBound === 'true') {
            return;
        }

        button.dataset.themeBound = 'true';
        button.addEventListener('click', toggleTheme);
    });

    updateToggles(getTheme());
}

// Apply once on load (the inline <head> script already avoids the flash) and
// turn every toggle button into a real control.
applyTheme(readStoredTheme());

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindToggles, { once: true });
} else {
    bindToggles();
}

window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
        applyTheme(readStoredTheme());
    }
});
