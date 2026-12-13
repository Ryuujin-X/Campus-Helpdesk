/**
 * Shared DOM helpers: escaping, badges, toasts, dialogs, and audit timeline.
 * User-supplied text is always escaped before being placed in a template.
 */

const HTML_ESCAPES = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

export function formatDateTime(isoString) {
    const date = new Date(isoString ?? '');

    if (Number.isNaN(date.getTime())) {
        return '—';
    }

    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    }).format(date);
}

export function initials(name) {
    const parts = String(name ?? '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (parts.length === 0) {
        return 'CH';
    }

    return parts
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('');
}

const STATUS_CLASSES = {
    Open: 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
    'In Progress': 'border-cyan-300 bg-cyan-50 text-cyan-700 dark:border-cyan-400/30 dark:bg-cyan-500/15 dark:text-cyan-300',
    Resolved: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
};

const PRIORITY_CLASSES = {
    Low: 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-400/30 dark:bg-slate-500/15 dark:text-slate-300',
    Medium: 'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-300',
    High: 'border-orange-300 bg-orange-50 text-orange-700 dark:border-orange-400/30 dark:bg-orange-500/15 dark:text-orange-300',
    Critical: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300',
};

const CATEGORY_CLASSES = {
    Gedung: 'border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-300',
    IT: 'border-cyan-300 bg-cyan-50 text-cyan-700 dark:border-cyan-400/30 dark:bg-cyan-500/15 dark:text-cyan-300',
};

const NEUTRAL_BADGE = 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300';

function badge(classes, text) {
    return `<span class="inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${classes}">${escapeHtml(text)}</span>`;
}

export function statusBadge(status) {
    return badge(STATUS_CLASSES[status] ?? NEUTRAL_BADGE, status ?? '—');
}

export function priorityBadge(priority) {
    return badge(PRIORITY_CLASSES[priority] ?? NEUTRAL_BADGE, priority ?? '—');
}

export function categoryBadge(category) {
    return badge(CATEGORY_CLASSES[category] ?? NEUTRAL_BADGE, category ?? '—');
}

export function versionChip(version) {
    return `<span class="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 ring-1 ring-slate-300 dark:bg-white/10 dark:text-slate-300 dark:ring-white/15">v${Number(version) || 1}</span>`;
}

const TOAST_VARIANTS = {
    success: {
        wrapper: 'border-emerald-300 dark:border-emerald-400/30',
        accent: 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]',
        title: 'text-emerald-700 dark:text-emerald-300',
        icon: 'text-emerald-500 dark:text-emerald-400',
    },
    error: {
        wrapper: 'border-rose-300 dark:border-rose-400/30',
        accent: 'bg-rose-400 shadow-[0_0_12px_rgba(251,113,133,0.9)]',
        title: 'text-rose-700 dark:text-rose-300',
        icon: 'text-rose-500 dark:text-rose-400',
    },
    warning: {
        wrapper: 'border-amber-300 dark:border-amber-400/30',
        accent: 'bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)]',
        title: 'text-amber-700 dark:text-amber-300',
        icon: 'text-amber-500 dark:text-amber-400',
    },
    info: {
        wrapper: 'border-cyan-300 dark:border-cyan-400/30',
        accent: 'bg-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.9)]',
        title: 'text-cyan-700 dark:text-cyan-300',
        icon: 'text-cyan-500 dark:text-cyan-400',
    },
};

function toastRoot() {
    let root = document.getElementById('toast-root');

    if (!root) {
        root = document.createElement('div');
        root.id = 'toast-root';
        root.className = 'pointer-events-none fixed right-4 top-4 z-[80] flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-3';
        root.setAttribute('aria-live', 'polite');
        document.body.appendChild(root);
    }

    return root;
}

/**
 * Non-blocking notification. `variant` is one of success | error | warning | info.
 */
export function showToast({ title = '', message = '', variant = 'info', duration = 5000 } = {}) {
    const style = TOAST_VARIANTS[variant] ?? TOAST_VARIANTS.info;
    const toast = document.createElement('div');

    toast.className = `pointer-events-auto relative overflow-hidden rounded-xl border bg-white p-4 pr-10 text-slate-800 shadow-xl shadow-slate-300/60 backdrop-blur-xl dark:bg-zinc-900/95 dark:text-slate-200 dark:shadow-2xl dark:shadow-black/60 ${style.wrapper}`;
    toast.setAttribute('role', variant === 'error' || variant === 'warning' ? 'alert' : 'status');
    toast.innerHTML = `
        <span class="absolute inset-y-0 left-0 w-1 ${style.accent}"></span>
        <p class="text-sm font-semibold ${style.title}">${escapeHtml(title || 'Informasi')}</p>
        <p class="mt-1 text-sm leading-5 text-slate-600 dark:text-slate-300">${escapeHtml(message)}</p>
        <button type="button" data-toast-close class="absolute right-2 top-2 rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-white/10 dark:hover:text-slate-200" aria-label="Tutup notifikasi">
            <svg class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z"/>
            </svg>
        </button>
    `;

    const remove = () => {
        toast.classList.add('opacity-0', 'translate-y-1');
        toast.style.transition = 'opacity 180ms ease, transform 180ms ease';
        window.setTimeout(() => toast.remove(), 200);
    };

    toast.querySelector('[data-toast-close]')?.addEventListener('click', remove);
    toastRoot().appendChild(toast);

    if (duration > 0) {
        window.setTimeout(remove, duration);
    }

    return toast;
}

export function openDialog(dialog) {
    if (!dialog) {
        return;
    }

    if (typeof dialog.showModal === 'function') {
        dialog.showModal();
    } else {
        dialog.setAttribute('open', '');
    }

    document.body.classList.add('overflow-hidden');
}

export function closeDialog(dialog) {
    if (!dialog) {
        return;
    }

    if (typeof dialog.close === 'function') {
        dialog.close();
    } else {
        dialog.removeAttribute('open');
    }
}

/**
 * Wire backdrop clicks, close buttons, and body scroll locking for a dialog.
 */
export function bindDialog(dialog) {
    if (!dialog || dialog.dataset.bound === 'true') {
        return;
    }

    dialog.dataset.bound = 'true';

    dialog.querySelectorAll('[data-dialog-close]').forEach((button) => {
        button.addEventListener('click', () => closeDialog(dialog));
    });

    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) {
            closeDialog(dialog);
        }
    });

    dialog.addEventListener('close', () => {
        document.body.classList.remove('overflow-hidden');
    });
}

const ACTION_LABELS = {
    TICKET_CREATED: 'Tiket dibuat',
    TICKET_CLAIMED: 'Tiket diambil teknisi',
    TICKET_RESOLVED: 'Tiket diselesaikan',
    TICKET_STATUS_CHANGED: 'Status tiket diubah',
};

export function actionLabel(action) {
    return ACTION_LABELS[action] ?? action ?? 'Aktivitas';
}

/**
 * Vertical, newest-last audit timeline (chronological reading order).
 */
export function renderAuditTimeline(logs) {
    const entries = [...(logs ?? [])].sort(
        (a, b) => new Date(a.created_at ?? 0) - new Date(b.created_at ?? 0),
    );

    if (entries.length === 0) {
        return '<p class="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">Belum ada riwayat audit untuk tiket ini.</p>';
    }

    return `<ol class="relative ml-2 border-l border-slate-200 dark:border-white/10">${entries
        .map((log) => {
            const transition = log.old_status
                ? `${escapeHtml(log.old_status)} <span class="mx-1 text-slate-400 dark:text-slate-500">&rarr;</span> ${escapeHtml(log.new_status)}`
                : `Dibuat dengan status ${escapeHtml(log.new_status)}`;

            return `<li class="mb-5 ml-6 last:mb-0">
                <span class="absolute -left-[7px] mt-1.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-fuchsia-400 shadow-[0_0_10px_rgba(232,121,249,0.9)] dark:border-zinc-950"></span>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p class="text-sm font-semibold text-slate-900 dark:text-white">${escapeHtml(actionLabel(log.action))}</p>
                    ${log.version_after ? versionChip(log.version_after) : ''}
                    <span class="text-xs text-slate-500">${escapeHtml(formatDateTime(log.created_at))}</span>
                </div>
                <p class="mt-1 text-xs text-slate-600 dark:text-slate-400">oleh ${escapeHtml(log.actor?.name ?? 'Sistem')}${log.actor?.role ? ` · ${escapeHtml(log.actor.role)}` : ''}</p>
                <p class="mt-1.5 text-sm text-slate-700 dark:text-slate-300">${transition}</p>
                ${log.notes ? `<p class="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm leading-6 text-slate-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">${escapeHtml(log.notes)}</p>` : ''}
            </li>`;
        })
        .join('')}</ol>`;
}

/**
 * Disable a button while a request is in flight, restoring it afterwards.
 */
export function setButtonBusy(button, busy, busyText = 'Memproses…') {
    if (!button) {
        return;
    }

    if (busy) {
        if (!button.dataset.originalHtml) {
            button.dataset.originalHtml = button.innerHTML;
        }

        button.disabled = true;
        button.classList.add('cursor-not-allowed', 'opacity-70');
        button.innerHTML = `<span class="inline-flex items-center gap-2">
            <svg class="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8V0C5.373 0 0 5.373 0 12h4Z"></path>
            </svg>
            ${escapeHtml(busyText)}
        </span>`;
    } else {
        button.disabled = false;
        button.classList.remove('cursor-not-allowed', 'opacity-70');

        if (button.dataset.originalHtml) {
            button.innerHTML = button.dataset.originalHtml;
            delete button.dataset.originalHtml;
        }
    }
}
