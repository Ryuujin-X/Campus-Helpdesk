import { apiFetch } from './api.js';
import { logout, requireRole } from './auth.js';
import { applySlaToElement, slaChipHtml, startSlaTicker } from './sla.js';
import {
    bindDialog,
    categoryBadge,
    closeDialog,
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
    grid: document.getElementById('ticket-grid'),
    count: document.getElementById('ticket-count'),
    statOpen: document.getElementById('stat-open'),
    statProgress: document.getElementById('stat-progress'),
    statResolved: document.getElementById('stat-resolved'),
    statMine: document.getElementById('stat-mine'),
    tabs: document.getElementById('status-tabs'),
    filterCategory: document.getElementById('filter-category'),
    filterPriority: document.getElementById('filter-priority'),
    filterSearch: document.getElementById('filter-search'),
    conflictBanner: document.getElementById('conflict-banner'),
    conflictMessage: document.getElementById('conflict-message'),
    conflictDismiss: document.getElementById('conflict-dismiss'),
    resolveDialog: document.getElementById('resolve-dialog'),
    resolveForm: document.getElementById('resolve-form'),
    resolveCode: document.getElementById('resolve-code'),
    resolveTitle: document.getElementById('resolve-title'),
    resolveVersion: document.getElementById('resolve-version'),
    resolveNotes: document.getElementById('resolve-notes'),
    resolveError: document.getElementById('resolve-error'),
    resolveSubmit: document.getElementById('resolve-submit'),
    detailDialog: document.getElementById('detail-dialog'),
    detailCode: document.getElementById('detail-code'),
    detailTitle: document.getElementById('detail-title'),
    detailBadges: document.getElementById('detail-badges'),
    detailSummary: document.getElementById('detail-summary'),
    detailTimeline: document.getElementById('detail-timeline'),
    detailLoading: document.getElementById('detail-loading'),
};

const TAB_BASE = 'filter-tab inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition';
const TAB_ACTIVE = 'border-transparent bg-blue-600 text-white shadow-lg shadow-blue-950/40';
const TAB_IDLE = 'border-slate-300 bg-white text-slate-600 hover:border-cyan-500/50 hover:bg-cyan-50 hover:text-cyan-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-cyan-400/40 dark:hover:bg-cyan-500/10 dark:hover:text-cyan-200';
const COUNT_ACTIVE = 'rounded-full bg-black/30 px-1.5 py-0.5 text-[11px] font-bold text-white';
const COUNT_IDLE = 'rounded-full bg-slate-200 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-white/10 dark:text-slate-300';

const state = {
    user: null,
    tickets: [],
    filters: {
        status: 'All',
        category: 'All',
        priority: 'All',
        search: '',
    },
    resolveTargetId: null,
    loading: false,
};

function findTicket(ticketId) {
    return state.tickets.find((ticket) => ticket.id === Number(ticketId)) ?? null;
}

function getFilteredTickets() {
    const term = state.filters.search.trim().toLowerCase();

    return state.tickets.filter((ticket) => {
        if (state.filters.status !== 'All' && ticket.status !== state.filters.status) {
            return false;
        }

        if (state.filters.category !== 'All' && ticket.category !== state.filters.category) {
            return false;
        }

        if (state.filters.priority !== 'All' && ticket.priority !== state.filters.priority) {
            return false;
        }

        if (term) {
            const haystack = [
                ticket.ticket_code,
                ticket.title,
                ticket.location,
                ticket.reporter?.name,
                ticket.technician?.name,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            if (!haystack.includes(term)) {
                return false;
            }
        }

        return true;
    });
}

function skeletonCard() {
    return `<div class="animate-pulse rounded-2xl border border-slate-200 bg-white p-5 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-black/65 dark:shadow-none">
        <div class="flex items-center justify-between gap-3">
            <div class="h-3 w-24 rounded bg-slate-200 dark:bg-white/10"></div>
            <div class="h-5 w-20 rounded-full bg-slate-200 dark:bg-white/10"></div>
        </div>
        <div class="mt-4 h-5 w-4/5 rounded bg-slate-200 dark:bg-white/10"></div>
        <div class="mt-3 flex gap-2"><div class="h-5 w-16 rounded-full bg-slate-100 dark:bg-white/5"></div><div class="h-5 w-16 rounded-full bg-slate-100 dark:bg-white/5"></div></div>
        <div class="mt-4 h-3 w-full rounded bg-slate-100 dark:bg-white/5"></div>
        <div class="mt-2 h-3 w-3/4 rounded bg-slate-100 dark:bg-white/5"></div>
        <div class="mt-5 h-9 w-full rounded-xl bg-slate-100 dark:bg-white/5"></div>
    </div>`;
}

function renderLoading() {
    if (state.tickets.length === 0) {
        elements.grid.innerHTML = [skeletonCard(), skeletonCard(), skeletonCard()].join('');
    }
}

function renderEmpty() {
    const hasAnyTicket = state.tickets.length > 0;
    const title = hasAnyTicket ? 'Tidak ada tiket yang cocok' : 'Antrean masih kosong';
    const description = hasAnyTicket
        ? 'Ubah kombinasi filter status, kategori, prioritas, atau kata kunci pencarian.'
        : 'Belum ada tiket yang masuk. Muat ulang halaman ini beberapa saat lagi.';

    elements.grid.innerHTML = `<div class="md:col-span-2 xl:col-span-3 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-black/60 dark:shadow-none">
        <span class="mx-auto grid h-12 w-12 place-items-center rounded-full bg-cyan-500/10 text-cyan-600 ring-1 ring-cyan-500/20 dark:bg-cyan-500/15 dark:text-cyan-300 dark:ring-cyan-400/30">
            <svg class="h-6 w-6" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M4.5 2A1.5 1.5 0 0 0 3 3.5v13A1.5 1.5 0 0 0 4.5 18h11a1.5 1.5 0 0 0 1.5-1.5V7.621a1.5 1.5 0 0 0-.44-1.06l-4.12-4.122A1.5 1.5 0 0 0 11.378 2H4.5Zm2.25 8.5a.75.75 0 0 0 0 1.5h6.5a.75.75 0 0 0 0-1.5h-6.5Zm0 3a.75.75 0 0 0 0 1.5h6.5a.75.75 0 0 0 0-1.5h-6.5Z" clip-rule="evenodd"/></svg>
        </span>
        <h3 class="mt-4 text-sm font-semibold text-slate-900 dark:text-white">${escapeHtml(title)}</h3>
        <p class="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">${escapeHtml(description)}</p>
    </div>`;
}

function actionArea(ticket) {
    if (ticket.status === 'Open') {
        return `<button type="button" data-action="claim" data-ticket-id="${Number(ticket.id)}"
                    class="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-blue-950/50 transition hover:bg-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-zinc-950 disabled:cursor-not-allowed disabled:opacity-70">
                    <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M10 2a.75.75 0 0 1 .75.75v6.5h6.5a.75.75 0 0 1 0 1.5h-6.5v6.5a.75.75 0 0 1-1.5 0v-6.5h-6.5a.75.75 0 0 1 0-1.5h6.5v-6.5A.75.75 0 0 1 10 2Z"/></svg>
                    Ambil &amp; Kerjakan
                </button>`;
    }

    if (ticket.status === 'In Progress') {
        if (ticket.technician?.id === state.user?.id) {
            return `<button type="button" data-action="resolve" data-ticket-id="${Number(ticket.id)}"
                        class="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-emerald-950/50 transition hover:bg-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-zinc-950 disabled:cursor-not-allowed disabled:opacity-70">
                        <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M16.704 4.153a.75.75 0 0 1 .143 1.052l-8 10.5a.75.75 0 0 1-1.127.075l-4.5-4.5a.75.75 0 0 1 1.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 0 1 1.05-.143Z" clip-rule="evenodd"/></svg>
                        Selesaikan Tiket
                    </button>`;
        }

        return `<span class="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-700 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300">
                    <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-7 9a7 7 0 1 1 14 0H3Z" clip-rule="evenodd"/></svg>
                    Ditangani ${escapeHtml(ticket.technician?.name ?? 'teknisi lain')}
                </span>`;
    }

    return `<span class="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.857-9.809a.75.75 0 0 0-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 1 0-1.06 1.061l2.5 2.5a.75.75 0 0 0 1.137-.089l4-5.5Z" clip-rule="evenodd"/></svg>
                Tiket selesai
            </span>`;
}

function ticketCard(ticket) {
    return `<article data-ticket-card="${Number(ticket.id)}" class="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm backdrop-blur-xl transition hover:border-cyan-400/60 hover:shadow-lg dark:border-white/10 dark:bg-black/65 dark:shadow-lg dark:shadow-black/40 dark:hover:border-cyan-400/30 dark:hover:shadow-[0_0_35px_-12px_rgba(34,211,238,0.65)]">
        <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                    <span class="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">${escapeHtml(ticket.ticket_code)}</span>
                    <span class="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 ring-1 ring-slate-300 dark:bg-white/10 dark:text-slate-300 dark:ring-white/15">versi ${Number(ticket.version)}</span>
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

        <dl class="mt-4 grid gap-x-4 gap-y-2 text-xs">
            <div class="flex min-w-0 gap-2"><dt class="shrink-0 text-slate-500">Lokasi</dt><dd class="truncate font-medium text-slate-700 dark:text-slate-200">${escapeHtml(ticket.location)}</dd></div>
            <div class="flex min-w-0 gap-2"><dt class="shrink-0 text-slate-500">Pelapor</dt><dd class="truncate font-medium text-slate-700 dark:text-slate-200">${escapeHtml(ticket.reporter?.name ?? '—')}</dd></div>
            <div class="flex min-w-0 gap-2"><dt class="shrink-0 text-slate-500">Teknisi</dt><dd class="truncate font-medium text-slate-700 dark:text-slate-200">${escapeHtml(ticket.technician?.name ?? 'Belum ditangani')}</dd></div>
            <div class="flex gap-2"><dt class="text-slate-500">Dibuat</dt><dd class="font-medium text-slate-700 dark:text-slate-200">${escapeHtml(formatDateTime(ticket.created_at))}</dd></div>
        </dl>

        <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4 dark:border-white/10">
            <button type="button" data-action="detail" data-ticket-id="${Number(ticket.id)}"
                    class="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-cyan-500/50 hover:bg-cyan-50 hover:text-cyan-700 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-cyan-400/40 dark:hover:bg-cyan-500/10 dark:hover:text-cyan-200">
                <svg class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm.75-13a.75.75 0 0 0-1.5 0v5c0 .414.336.75.75.75h4a.75.75 0 0 0 0-1.5h-3.25V5Z" clip-rule="evenodd"/></svg>
                Detail &amp; Audit
            </button>
            ${actionArea(ticket)}
        </div>
    </article>`;
}

function renderStats() {
    const counts = state.tickets.reduce(
        (accumulator, ticket) => {
            if (ticket.status === 'Open') accumulator.open += 1;
            if (ticket.status === 'In Progress') accumulator.progress += 1;
            if (ticket.status === 'Resolved') accumulator.resolved += 1;

            if (ticket.status === 'In Progress' && ticket.technician?.id === state.user?.id) {
                accumulator.mine += 1;
            }

            return accumulator;
        },
        { open: 0, progress: 0, resolved: 0, mine: 0 },
    );

    elements.statOpen.textContent = String(counts.open);
    elements.statProgress.textContent = String(counts.progress);
    elements.statResolved.textContent = String(counts.resolved);
    elements.statMine.textContent = String(counts.mine);
}

function renderTabs() {
    const counts = {
        All: state.tickets.length,
        Open: state.tickets.filter((ticket) => ticket.status === 'Open').length,
        'In Progress': state.tickets.filter((ticket) => ticket.status === 'In Progress').length,
        Resolved: state.tickets.filter((ticket) => ticket.status === 'Resolved').length,
    };

    elements.tabs?.querySelectorAll('[data-status]').forEach((button) => {
        const status = button.dataset.status;
        const active = state.filters.status === status;

        button.className = `${TAB_BASE} ${active ? TAB_ACTIVE : TAB_IDLE}`;

        const badge = button.querySelector('[data-count]');

        if (badge) {
            badge.textContent = String(counts[status] ?? 0);
            badge.className = active ? COUNT_ACTIVE : COUNT_IDLE;
        }
    });
}

function renderGrid() {
    const filtered = getFilteredTickets();

    if (elements.count) {
        elements.count.textContent = `${filtered.length} tiket`;
    }

    if (filtered.length === 0) {
        renderEmpty();

        return;
    }

    elements.grid.innerHTML = filtered.map(ticketCard).join('');
}

function renderAll() {
    renderStats();
    renderTabs();
    renderGrid();
}

function updateSlaIndicators() {
    document.querySelectorAll('[data-sla-ticket]').forEach((chip) => {
        const ticket = findTicket(chip.dataset.slaTicket);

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
    if (state.loading) {
        return;
    }

    state.loading = true;
    renderLoading();

    try {
        const response = await apiFetch('/tickets');
        state.tickets = Array.isArray(response?.data) ? response.data : [];
        renderAll();
        setLastUpdated();
    } catch (error) {
        showToast({ variant: 'error', title: 'Gagal memuat tiket', message: error.message });
    } finally {
        state.loading = false;
    }
}

function showConflict(message) {
    if (!elements.conflictBanner) {
        return;
    }

    elements.conflictMessage.textContent = message;
    elements.conflictBanner.classList.remove('hidden');
    elements.conflictBanner.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function hideConflict() {
    elements.conflictBanner?.classList.add('hidden');
}

async function handleActionError(error, ticket) {
    if (error.isConflict) {
        showConflict(
            `Tiket ${ticket.ticket_code} baru saja diambil atau diubah oleh teknisi lain. Permintaan Anda dengan versi ${ticket.version} ditolak agar tidak terjadi lost update.`,
        );
        showToast({
            variant: 'warning',
            title: '409 Conflict — data sudah berubah',
            message: error.message,
            duration: 8000,
        });

        // Requirement: automatically resynchronise after a conflict.
        await fetchTickets();

        return;
    }

    if (error.isValidation) {
        const detail = Object.values(error.errors ?? {}).flat().join(' ');

        showToast({
            variant: 'error',
            title: 'Tiket tidak dapat diproses',
            message: detail || error.message,
            duration: 7000,
        });

        if (['INVALID_STATE_TRANSITION', 'NOT_TICKET_OWNER', 'TICKET_ALREADY_ASSIGNED'].includes(error.errorCode)) {
            await fetchTickets();
        }

        return;
    }

    showToast({ variant: 'error', title: 'Aksi gagal', message: error.message });
}

async function claimTicket(ticketId, button) {
    const ticket = findTicket(ticketId);

    if (!ticket) {
        return;
    }

    hideConflict();
    setButtonBusy(button, true, 'Mengambil…');

    try {
        const response = await apiFetch(`/tickets/${ticket.id}/status`, {
            method: 'PATCH',
            body: {
                status: 'In Progress',
                version: ticket.version,
                notes: `Tiket diambil oleh ${state.user?.name ?? 'teknisi'}.`,
            },
        });

        showToast({
            variant: 'success',
            title: 'Tiket berhasil diambil',
            message: `${ticket.ticket_code} kini In Progress · versi ${response.data.version}.`,
            duration: 6000,
        });

        await fetchTickets();
    } catch (error) {
        await handleActionError(error, ticket);
    } finally {
        setButtonBusy(button, false);
    }
}

function showResolveError(message) {
    if (!elements.resolveError) {
        return;
    }

    if (!message) {
        elements.resolveError.classList.add('hidden');
        elements.resolveError.textContent = '';

        return;
    }

    elements.resolveError.textContent = message;
    elements.resolveError.classList.remove('hidden');
}

function openResolve(ticketId) {
    const ticket = findTicket(ticketId);

    if (!ticket) {
        return;
    }

    state.resolveTargetId = ticket.id;

    elements.resolveCode.textContent = ticket.ticket_code;
    elements.resolveTitle.textContent = ticket.title;
    elements.resolveVersion.textContent = `v${ticket.version}`;
    elements.resolveNotes.value = '';
    showResolveError('');
    openDialog(elements.resolveDialog);

    window.setTimeout(() => elements.resolveNotes?.focus(), 60);
}

async function handleResolve(event) {
    event.preventDefault();

    const ticket = findTicket(state.resolveTargetId);

    if (!ticket) {
        closeDialog(elements.resolveDialog);

        return;
    }

    const notes = elements.resolveNotes?.value.trim() ?? '';

    if (notes.length < 3) {
        showResolveError('Catatan perbaikan wajib diisi minimal 3 karakter.');

        return;
    }

    showResolveError('');
    setButtonBusy(elements.resolveSubmit, true, 'Menyelesaikan…');

    try {
        const response = await apiFetch(`/tickets/${ticket.id}/status`, {
            method: 'PATCH',
            body: {
                status: 'Resolved',
                version: ticket.version,
                notes,
            },
        });

        closeDialog(elements.resolveDialog);
        hideConflict();
        showToast({
            variant: 'success',
            title: 'Tiket diselesaikan',
            message: `${ticket.ticket_code} kini Resolved · versi ${response.data.version}.`,
            duration: 6000,
        });

        await fetchTickets();
    } catch (error) {
        if (error.isConflict) {
            closeDialog(elements.resolveDialog);
            await handleActionError(error, ticket);
        } else if (error.isValidation) {
            showResolveError(Object.values(error.errors ?? {}).flat().join(' ') || error.message);
        } else {
            showResolveError(error.message);
            showToast({ variant: 'error', title: 'Gagal menyelesaikan tiket', message: error.message });
        }
    } finally {
        setButtonBusy(elements.resolveSubmit, false);
    }
}

function summaryItem(label, value) {
    return `<div class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-white/10 dark:bg-white/5">
        <dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">${escapeHtml(label)}</dt>
        <dd class="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">${escapeHtml(value ?? '—')}</dd>
    </div>`;
}

function fillDetailHeader(ticket) {
    elements.detailCode.textContent = ticket.ticket_code ?? 'TKT-—';
    elements.detailTitle.textContent = ticket.title ?? 'Detail tiket';
    elements.detailBadges.innerHTML = [
        statusBadge(ticket.status),
        categoryBadge(ticket.category),
        priorityBadge(ticket.priority),
        versionChip(ticket.version),
    ].join('');
}

function renderDetailSummary(ticket) {
    elements.detailSummary.innerHTML = [
        summaryItem('Lokasi', ticket.location),
        summaryItem('Pelapor', ticket.reporter?.name),
        summaryItem('Teknisi', ticket.technician?.name ?? 'Belum ditangani'),
        summaryItem('Dibuat', formatDateTime(ticket.created_at)),
        summaryItem('Batas SLA', formatDateTime(ticket.sla_deadline)),
        summaryItem('Diselesaikan', ticket.resolved_at ? formatDateTime(ticket.resolved_at) : '—'),
        `<div class="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 dark:border-white/10 dark:bg-white/5 sm:col-span-2">
            <dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Deskripsi</dt>
            <dd class="mt-1 whitespace-pre-line text-sm leading-6 text-slate-700 dark:text-slate-300">${escapeHtml(ticket.description)}</dd>
        </div>`,
    ].join('');
}

async function openDetail(ticketId) {
    const cached = findTicket(ticketId);

    if (!cached) {
        return;
    }

    fillDetailHeader(cached);
    elements.detailSummary.innerHTML = '';
    elements.detailTimeline.innerHTML = '';
    elements.detailLoading.classList.remove('hidden');
    openDialog(elements.detailDialog);

    try {
        const response = await apiFetch(`/tickets/${Number(ticketId)}`);
        const ticket = response.data;

        fillDetailHeader(ticket);
        renderDetailSummary(ticket);
        elements.detailTimeline.innerHTML = renderAuditTimeline(ticket.audit_logs);
    } catch (error) {
        showToast({ variant: 'error', title: 'Gagal memuat detail', message: error.message });
        elements.detailTimeline.innerHTML = '<p class="text-sm text-rose-600 dark:text-rose-300">Detail tiket tidak dapat dimuat.</p>';
    } finally {
        elements.detailLoading.classList.add('hidden');
    }
}

function hydrateUser() {
    const name = state.user?.name ?? 'Teknisi';

    if (elements.userName) elements.userName.textContent = name;
    if (elements.userEmail) elements.userEmail.textContent = state.user?.email ?? '—';
    if (elements.userAvatar) elements.userAvatar.textContent = initials(name);
    if (elements.welcomeName) elements.welcomeName.textContent = name;
}

let searchTimer = null;

function bindEvents() {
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

    elements.refresh?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        setButtonBusy(button, true, 'Memuat…');

        try {
            await fetchTickets();
        } finally {
            setButtonBusy(button, false);
        }
    });

    elements.tabs?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-status]');

        if (!button) {
            return;
        }

        state.filters.status = button.dataset.status;
        renderTabs();
        renderGrid();
    });

    elements.filterCategory?.addEventListener('change', (event) => {
        state.filters.category = event.target.value;
        renderGrid();
    });

    elements.filterPriority?.addEventListener('change', (event) => {
        state.filters.priority = event.target.value;
        renderGrid();
    });

    elements.filterSearch?.addEventListener('input', (event) => {
        window.clearTimeout(searchTimer);

        searchTimer = window.setTimeout(() => {
            state.filters.search = event.target.value;
            renderGrid();
        }, 250);
    });

    elements.grid?.addEventListener('click', (event) => {
        const button = event.target.closest('[data-action]');

        if (!button) {
            return;
        }

        const ticketId = Number(button.dataset.ticketId);

        if (button.dataset.action === 'claim') {
            claimTicket(ticketId, button);
        } else if (button.dataset.action === 'resolve') {
            openResolve(ticketId);
        } else if (button.dataset.action === 'detail') {
            openDetail(ticketId);
        }
    });

    elements.resolveForm?.addEventListener('submit', handleResolve);
    elements.conflictDismiss?.addEventListener('click', hideConflict);
}

async function init() {
    try {
        state.user = await requireRole('teknisi');
    } catch (error) {
        showToast({ variant: 'error', title: 'Gagal memverifikasi sesi', message: error.message });

        return;
    }

    if (!state.user) {
        return;
    }

    hydrateUser();
    bindDialog(elements.resolveDialog);
    bindDialog(elements.detailDialog);
    bindEvents();

    await fetchTickets();
    startSlaTicker(updateSlaIndicators);
}

init();
