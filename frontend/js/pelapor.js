import { apiFetch } from './api.js';
import { logout, requireRole } from './auth.js';
import { applySlaToElement, slaChipHtml, startSlaTicker } from './sla.js';
import {
    bindDialog,
    categoryBadge,
    escapeHtml,
    formatDateTime,
    initials,
    openDialog,
    priorityBadge,
    renderAuditTimeline,
    setButtonBusy,
    showToast,
    statusBadge,
    versionChip,
} from './ui.js';

const elements = {
    userName: document.getElementById('user-name'),
    userEmail: document.getElementById('user-email'),
    userAvatar: document.getElementById('user-avatar'),
    welcomeName: document.getElementById('welcome-name'),
    logout: document.getElementById('logout-button'),
    refresh: document.getElementById('refresh-button'),
    lastUpdated: document.getElementById('last-updated'),
    list: document.getElementById('ticket-list'),
    count: document.getElementById('ticket-count'),
    statTotal: document.getElementById('stat-total'),
    statOpen: document.getElementById('stat-open'),
    statProgress: document.getElementById('stat-progress'),
    statResolved: document.getElementById('stat-resolved'),
    form: document.getElementById('ticket-form'),
    formError: document.getElementById('ticket-form-error'),
    title: document.getElementById('ticket-title'),
    category: document.getElementById('ticket-category'),
    priority: document.getElementById('ticket-priority'),
    location: document.getElementById('ticket-location'),
    description: document.getElementById('ticket-description'),
    submit: document.getElementById('ticket-submit'),
    auditDialog: document.getElementById('audit-dialog'),
    auditCode: document.getElementById('audit-code'),
    auditTitle: document.getElementById('audit-title'),
    auditBadges: document.getElementById('audit-badges'),
    auditSummary: document.getElementById('audit-summary'),
    auditTimeline: document.getElementById('audit-timeline'),
    auditLoading: document.getElementById('audit-loading'),
};

let currentUser = null;
let ticketsState = [];
let isLoading = false;

function skeletonCard() {
    return `<div class="animate-pulse rounded-2xl border border-slate-200 bg-white p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-black/65 dark:shadow-none">
        <div class="flex items-center justify-between gap-3">
            <div class="h-3 w-28 rounded bg-slate-200 dark:bg-white/10"></div>
            <div class="h-5 w-20 rounded-full bg-slate-200 dark:bg-white/10"></div>
        </div>
        <div class="mt-4 h-5 w-3/4 rounded bg-slate-200 dark:bg-white/10"></div>
        <div class="mt-3 h-3 w-full rounded bg-slate-100 dark:bg-white/5"></div>
        <div class="mt-2 h-3 w-5/6 rounded bg-slate-100 dark:bg-white/5"></div>
        <div class="mt-5 h-8 w-40 rounded-lg bg-slate-100 dark:bg-white/5"></div>
    </div>`;
}

function renderLoading() {
    if (ticketsState.length === 0) {
        elements.list.innerHTML = [skeletonCard(), skeletonCard(), skeletonCard()].join('');
    }
}

function renderEmpty() {
    elements.list.innerHTML = `<div class="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-black/60 dark:shadow-none">
        <span class="mx-auto grid h-12 w-12 place-items-center rounded-full bg-cyan-500/10 text-cyan-600 ring-1 ring-cyan-500/20 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/30">
            <svg class="h-6 w-6" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M4.5 2A1.5 1.5 0 0 0 3 3.5v13A1.5 1.5 0 0 0 4.5 18h11a1.5 1.5 0 0 0 1.5-1.5V7.621a1.5 1.5 0 0 0-.44-1.06l-4.12-4.122A1.5 1.5 0 0 0 11.378 2H4.5Zm2.25 8.5a.75.75 0 0 0 0 1.5h6.5a.75.75 0 0 0 0-1.5h-6.5Zm0 3a.75.75 0 0 0 0 1.5h6.5a.75.75 0 0 0 0-1.5h-6.5Z" clip-rule="evenodd"/></svg>
        </span>
        <h3 class="mt-4 text-sm font-semibold text-slate-900 dark:text-white">Belum ada tiket</h3>
        <p class="mx-auto mt-1 max-w-sm text-sm text-slate-600 dark:text-slate-400">Gunakan formulir di samping untuk mengirim laporan kerusakan pertama Anda.</p>
    </div>`;
}

function renderErrorState() {
    elements.list.innerHTML = `<div class="rounded-2xl border border-rose-300 bg-rose-50 px-6 py-10 text-center backdrop-blur-xl dark:border-rose-400/30 dark:bg-rose-500/10">
        <p class="text-sm font-semibold text-rose-700 dark:text-rose-300">Gagal memuat daftar tiket</p>
        <p class="mt-1 text-sm text-rose-600 dark:text-rose-200/80">Periksa koneksi ke backend lalu tekan “Muat ulang”.</p>
    </div>`;
}

function ticketCard(ticket) {
    return `<article class="group relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm backdrop-blur-xl transition hover:border-cyan-400/60 hover:shadow-lg dark:border-white/10 dark:bg-black/65 dark:shadow-lg dark:shadow-black/40 dark:hover:border-cyan-400/30 dark:hover:shadow-[0_0_35px_-12px_rgba(34,211,238,0.65)]">
        <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">${escapeHtml(ticket.ticket_code)}</span>
                    ${versionChip(ticket.version)}
                </div>
                <h3 class="mt-1.5 text-base font-semibold leading-6 text-slate-900 dark:text-white">${escapeHtml(ticket.title)}</h3>
            </div>
            ${statusBadge(ticket.status)}
        </div>

        <div class="mt-3 flex flex-wrap items-center gap-2">
            ${categoryBadge(ticket.category)}
            ${priorityBadge(ticket.priority)}
            ${slaChipHtml(ticket)}
        </div>

        <p class="mt-3 line-clamp-2 text-sm leading-6 text-slate-600 dark:text-slate-300">${escapeHtml(ticket.description)}</p>

        <dl class="mt-4 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
            <div class="flex min-w-0 gap-2"><dt class="shrink-0 text-slate-500">Lokasi</dt><dd class="truncate font-medium text-slate-700 dark:text-slate-200">${escapeHtml(ticket.location)}</dd></div>
            <div class="flex min-w-0 gap-2"><dt class="shrink-0 text-slate-500">Teknisi</dt><dd class="truncate font-medium text-slate-700 dark:text-slate-200">${escapeHtml(ticket.technician?.name ?? 'Belum ditangani')}</dd></div>
            <div class="flex gap-2"><dt class="text-slate-500">Dibuat</dt><dd class="font-medium text-slate-700 dark:text-slate-200">${escapeHtml(formatDateTime(ticket.created_at))}</dd></div>
            <div class="flex gap-2"><dt class="text-slate-500">Selesai</dt><dd class="font-medium text-slate-700 dark:text-slate-200">${ticket.resolved_at ? escapeHtml(formatDateTime(ticket.resolved_at)) : '—'}</dd></div>
        </dl>

        <div class="mt-4 flex items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
            <span class="text-xs text-slate-500">SLA berakhir ${escapeHtml(formatDateTime(ticket.sla_deadline))}</span>
            <button type="button" data-action="audit" data-ticket-id="${Number(ticket.id)}"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-cyan-500/50 hover:bg-cyan-50 hover:text-cyan-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-cyan-400/40 dark:hover:bg-cyan-500/10 dark:hover:text-cyan-200">
                <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V5Z" clip-rule="evenodd"/></svg>
                Audit Trail
            </button>
        </div>
    </article>`;
}

function renderStats() {
    const counts = ticketsState.reduce(
        (accumulator, ticket) => {
            accumulator.total += 1;

            if (ticket.status === 'Open') accumulator.open += 1;
            if (ticket.status === 'In Progress') accumulator.progress += 1;
            if (ticket.status === 'Resolved') accumulator.resolved += 1;

            return accumulator;
        },
        { total: 0, open: 0, progress: 0, resolved: 0 },
    );

    elements.statTotal.textContent = String(counts.total);
    elements.statOpen.textContent = String(counts.open);
    elements.statProgress.textContent = String(counts.progress);
    elements.statResolved.textContent = String(counts.resolved);
    elements.count.textContent = `${counts.total} tiket`;
}

function renderTickets() {
    renderStats();

    if (ticketsState.length === 0) {
        renderEmpty();

        return;
    }

    elements.list.innerHTML = ticketsState.map(ticketCard).join('');
}

function updateSlaIndicators() {
    document.querySelectorAll('[data-sla-ticket]').forEach((chip) => {
        const ticket = ticketsState.find((item) => String(item.id) === chip.dataset.slaTicket);

        if (ticket) {
            applySlaToElement(chip, ticket);
        }
    });
}

function setLastUpdated() {
    if (!elements.lastUpdated) {
        return;
    }

    elements.lastUpdated.textContent = `Diperbarui ${new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
    }).format(new Date())}`;
    elements.lastUpdated.classList.remove('hidden');
}

async function fetchTickets() {
    if (isLoading) {
        return;
    }

    isLoading = true;
    renderLoading();

    try {
        const response = await apiFetch('/tickets');
        ticketsState = Array.isArray(response?.data) ? response.data : [];
        renderTickets();
        setLastUpdated();
    } catch (error) {
        showToast({ variant: 'error', title: 'Gagal memuat tiket', message: error.message });
        renderErrorState();
    } finally {
        isLoading = false;
    }
}

function hydrateUser() {
    const name = currentUser?.name ?? 'Pelapor';

    if (elements.userName) elements.userName.textContent = name;
    if (elements.userEmail) elements.userEmail.textContent = currentUser?.email ?? '—';
    if (elements.userAvatar) elements.userAvatar.textContent = initials(name);
    if (elements.welcomeName) elements.welcomeName.textContent = name.split(/\s+/)[0] ?? name;
}

function showFormError(message) {
    if (!elements.formError) {
        return;
    }

    if (!message) {
        elements.formError.classList.add('hidden');
        elements.formError.textContent = '';

        return;
    }

    elements.formError.textContent = message;
    elements.formError.classList.remove('hidden');
}

function auditSummaryItem(label, value) {
    return `<div class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-white/10 dark:bg-white/5">
        <dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">${escapeHtml(label)}</dt>
        <dd class="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">${escapeHtml(value ?? '—')}</dd>
    </div>`;
}

function fillAuditHeader(ticket) {
    elements.auditCode.textContent = ticket.ticket_code ?? 'TKT-—';
    elements.auditTitle.textContent = ticket.title ?? 'Detail tiket';
    elements.auditBadges.innerHTML = [
        statusBadge(ticket.status),
        categoryBadge(ticket.category),
        priorityBadge(ticket.priority),
        versionChip(ticket.version),
    ].join('');
}

function renderAuditSummary(ticket) {
    elements.auditSummary.innerHTML = [
        auditSummaryItem('Lokasi', ticket.location),
        auditSummaryItem('Teknisi', ticket.technician?.name ?? 'Belum ditangani'),
        auditSummaryItem('Dibuat', formatDateTime(ticket.created_at)),
        auditSummaryItem('Batas SLA', formatDateTime(ticket.sla_deadline)),
        auditSummaryItem('Diselesaikan', ticket.resolved_at ? formatDateTime(ticket.resolved_at) : '—'),
        auditSummaryItem('Versi tiket', `v${ticket.version}`),
        `<div class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-white/10 dark:bg-white/5 sm:col-span-2">
            <dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Deskripsi</dt>
            <dd class="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700 dark:text-slate-300">${escapeHtml(ticket.description)}</dd>
        </div>`,
    ].join('');
}

async function openAudit(ticketId) {
    const cached = ticketsState.find((ticket) => ticket.id === Number(ticketId));

    if (!cached) {
        return;
    }

    fillAuditHeader(cached);
    elements.auditSummary.innerHTML = '';
    elements.auditTimeline.innerHTML = '';
    elements.auditLoading.classList.remove('hidden');
    openDialog(elements.auditDialog);

    try {
        const response = await apiFetch(`/tickets/${Number(ticketId)}`);
        const ticket = response.data;

        fillAuditHeader(ticket);
        renderAuditSummary(ticket);
        elements.auditTimeline.innerHTML = renderAuditTimeline(ticket.audit_logs);
    } catch (error) {
        showToast({ variant: 'error', title: 'Gagal memuat audit', message: error.message });
        elements.auditTimeline.innerHTML = '<p class="text-sm text-rose-600 dark:text-rose-300">Riwayat audit tidak dapat dimuat.</p>';
    } finally {
        elements.auditLoading.classList.add('hidden');
    }
}

async function handleCreateTicket(event) {
    event.preventDefault();
    showFormError('');

    const payload = {
        title: elements.title?.value.trim() ?? '',
        category: elements.category?.value ?? '',
        priority: elements.priority?.value ?? '',
        location: elements.location?.value.trim() ?? '',
        description: elements.description?.value.trim() ?? '',
    };

    if (Object.values(payload).some((value) => !value)) {
        showFormError('Semua field wajib diisi sebelum laporan dikirim.');

        return;
    }

    setButtonBusy(elements.submit, true, 'Mengirim laporan…');

    try {
        const response = await apiFetch('/tickets', { method: 'POST', body: payload });
        const created = response.data;

        elements.form.reset();
        showToast({
            variant: 'success',
            title: 'Laporan berhasil dikirim',
            message: `${created.ticket_code} tercatat sebagai ${created.status}. SLA ${created.priority} berakhir ${formatDateTime(created.sla_deadline)}.`,
            duration: 8000,
        });

        await fetchTickets();
    } catch (error) {
        const validationMessage = error.isValidation
            ? Object.values(error.errors ?? {}).flat().join(' ')
            : '';

        showFormError(validationMessage || error.message);
        showToast({ variant: 'error', title: 'Gagal mengirim laporan', message: error.message });
    } finally {
        setButtonBusy(elements.submit, false);
    }
}

async function init() {
    try {
        currentUser = await requireRole('pelapor');
    } catch (error) {
        showToast({ variant: 'error', title: 'Gagal memverifikasi sesi', message: error.message });

        return;
    }

    if (!currentUser) {
        return;
    }

    hydrateUser();
    bindDialog(elements.auditDialog);

    elements.logout?.addEventListener('click', () => {
        // logout() wipes localStorage + sessionStorage first, fires the API
        // revoke request without blocking, then redirects to ./index.html.
        elements.logout.disabled = true;
        logout();
    });

    // If this dashboard is restored from bfcache after a logout attempt, make
    // sure the logout button is usable again.
    window.addEventListener('pageshow', () => {
        if (elements.logout) {
            elements.logout.disabled = false;
        }
    });
    elements.refresh?.addEventListener('click', () => fetchTickets());
    elements.form?.addEventListener('submit', handleCreateTicket);

    elements.list?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action="audit"]');

        if (button) {
            openAudit(button.dataset.ticketId);
        }
    });

    await fetchTickets();
    startSlaTicker(updateSlaIndicators);
}

init();
