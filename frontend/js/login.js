import { fetchCurrentUser, login, redirectToDashboard } from './auth.js';
import { getToken } from './storage.js';
import { setButtonBusy, showToast } from './ui.js';

const form = document.getElementById('login-form');
const emailInput = document.getElementById('login-email');
const passwordInput = document.getElementById('login-password');
const submitButton = document.getElementById('login-submit');
const errorBox = document.getElementById('login-error');
const quickLogin = document.getElementById('quick-login');

// Tell the inline guard in index.html (and any cache-restored copy of this
// page) that this module executed. Set immediately, before optional startup
// work, so a slow/aborted auto-login check can never leave the form locked.
window.__HELPDESK_LOGIN_READY__ = true;

if (quickLogin) {
    quickLogin.dataset.enhanced = 'true';
}

// If the module was slow enough that the inline guard already printed its
// "script gagal dimuat" warning, remove it now that the form is actually wired.
if (errorBox && /Script login gagal dimuat|Buka halaman ini lewat server/.test(errorBox.textContent || '')) {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
}

let isSubmitting = false;
let manualLoginStarted = false;

function showError(message) {
    if (!errorBox) {
        return;
    }

    if (!message) {
        errorBox.classList.add('hidden');
        errorBox.textContent = '';

        return;
    }

    errorBox.textContent = message;
    errorBox.classList.remove('hidden');
}

function setSubmitting(submitting) {
    setButtonBusy(submitButton, submitting, 'Memverifikasi…');

    document.querySelectorAll('#quick-login button').forEach((button) => {
        button.disabled = submitting;
    });
}

/**
 * The browser may restore this page from its back-forward cache with the
 * submit button still disabled and `isSubmitting` frozen at true. Reset that
 * state on every pageshow so the second login attempt is never locked out.
 */
function resetLoginState() {
    isSubmitting = false;
    setSubmitting(false);
    showError('');
}

window.addEventListener('pageshow', (event) => {
    resetLoginState();

    if (event.persisted && getToken()) {
        // A token left over from an interrupted login/logout is verified here;
        // apiFetch clears it automatically when the server responds with 401.
        fetchCurrentUser({ force: true }).catch(() => {});
    }
});

async function handleLogin(email, password) {
    if (isSubmitting) {
        return;
    }

    showError('');

    if (!email || !password) {
        showError('Email dan password wajib diisi.');

        return;
    }

    isSubmitting = true;
    manualLoginStarted = true;
    setSubmitting(true);

    try {
        // login() persists the freshly issued token and user over any old
        // session before we navigate to the dashboard.
        const loggedInUser = await login(email, password);

        // Role comes from /api/me so the redirect is authoritative. A transient
        // failure of that extra check must not turn a successful login into a
        // failure, so fall back to the user returned by the login endpoint.
        let user = loggedInUser;

        try {
            user = await fetchCurrentUser({ force: true });
        } catch (error) {
            if (error?.status === 401) {
                throw error;
            }
        }

       redirectToDashboard(loggedInUser?.role);
    } catch (error) {
        const message = error?.status === 429
            ? 'Terlalu banyak percobaan login (HTTP 429). Tunggu sekitar satu menit lalu coba lagi.'
            : error?.status === 401
                ? 'Email atau password salah. Periksa kembali kredensial akun demo.'
                : error?.message ?? 'Login gagal. Coba lagi.';

        showError(message);
        showToast({ variant: 'error', title: 'Login gagal', message });
    } finally {
        // Always re-enable the form so a second attempt can be made, whether the
        // request succeeded, failed, or threw before reaching the catch block.
        isSubmitting = false;
        setSubmitting(false);
    }
}

// Form submission is always intercepted so the browser never performs a
// native GET/refresh that would bypass the API login flow.
form?.addEventListener('submit', (event) => {
    event.preventDefault();

    handleLogin(emailInput?.value.trim() ?? '', passwordInput?.value ?? '');
});

quickLogin?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-demo-email]');

    if (!button) {
        return;
    }

    const email = button.dataset.demoEmail ?? '';
    const password = button.dataset.demoPassword ?? '';

    if (emailInput) {
        emailInput.value = email;
    }

    if (passwordInput) {
        passwordInput.value = password;
    }

    handleLogin(email, password);
});

// Already authenticated? Skip the login screen. This only redirects if the
// user has not already started a fresh login and the token is unchanged, so a
// slow background check cannot hijack a manual login attempt.
const initialToken = getToken();

if (initialToken) {
    fetchCurrentUser({ force: true })
        .then((user) => {
            if (!manualLoginStarted && getToken() === initialToken) {
                redirectToDashboard(user.role);
            }
        })
        .catch(() => {
            // Expired token was cleared by apiFetch; stay on the login page.
        });
} else {
    emailInput?.focus();
}
