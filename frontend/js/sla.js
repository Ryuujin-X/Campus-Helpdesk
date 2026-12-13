/**
 * SLA countdown helpers. The backend stores UTC ISO-8601 deadlines; all
 * comparisons happen in epoch milliseconds so the browser's local timezone
 * never distorts the remaining-time calculation.
 */

import { SLA_HOURS, SLA_TICK_INTERVAL_MS, SLA_WARNING_RATIO } from './config.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const STYLES = {
    ontrack: {
        label: 'On Track',
        className: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
        dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]',
    },
    warning: {
        label: 'Warning',
        className: 'border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300',
        dot: 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]',
    },
    breached: {
        label: 'Breached',
        className: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300',
        dot: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]',
    },
    resolved: {
        label: 'Selesai',
        className: 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-300',
        dot: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]',
    },
    resolvedLate: {
        label: 'Selesai Lewat SLA',
        className: 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300',
        dot: 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]',
    },
    unknown: {
        label: 'Tanpa SLA',
        className: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-400',
        dot: 'bg-slate-500',
    },
};

/**
 * Human-readable duration, e.g. "2 jam 5 menit".
 */
export function formatDuration(milliseconds) {
    const absolute = Math.abs(milliseconds);

    if (absolute < MINUTE) {
        return '<1 menit';
    }

    const totalMinutes = Math.floor(absolute / MINUTE);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;

    if (hours === 0) {
        return `${minutes} menit`;
    }

    if (minutes === 0) {
        return `${hours} jam`;
    }

    return `${hours} jam ${minutes} menit`;
}

/**
 * @param {object} ticket
 * @param {number} [now] epoch milliseconds
 * @returns {{key:string,label:string,className:string,dot:string,remainingText:string,remainingMs:number,isBreached:boolean}}
 */
export function getSlaState(ticket, now = Date.now()) {
    const deadline = Date.parse(ticket?.sla_deadline ?? '');

    const build = (key, remainingText, remainingMs = 0) => ({
        key,
        ...STYLES[key],
        remainingText,
        remainingMs,
        isBreached: key === 'breached' || key === 'resolvedLate',
    });

    if (!Number.isFinite(deadline)) {
        return build('unknown', 'tidak tersedia');
    }

    if (ticket.status === 'Resolved') {
        const resolvedAt = ticket.resolved_at ? Date.parse(ticket.resolved_at) : now;
        const late = Number.isFinite(resolvedAt) && resolvedAt > deadline;

        return build(
            late ? 'resolvedLate' : 'resolved',
            late ? `lewat ${formatDuration(resolvedAt - deadline)}` : 'tepat waktu',
            deadline - resolvedAt,
        );
    }

    const remaining = deadline - now;

    if (remaining <= 0) {
        return build('breached', `lewat ${formatDuration(remaining)}`, remaining);
    }

    const totalWindow = (SLA_HOURS[ticket.priority] ?? 0) * HOUR;
    const ratio = totalWindow > 0 ? remaining / totalWindow : 0;

    return build(
        ratio <= SLA_WARNING_RATIO ? 'warning' : 'ontrack',
        `sisa ${formatDuration(remaining)}`,
        remaining,
    );
}

/**
 * Markup for a live SLA chip. Numeric id only; labels come from constants.
 */
export function slaChipHtml(ticket) {
    const state = getSlaState(ticket);

    return `<span data-sla-ticket="${Number(ticket.id)}" class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${state.className}">
        <span data-sla-dot class="h-1.5 w-1.5 rounded-full ${state.dot}"></span>
        <span data-sla-text>${state.label} &middot; ${state.remainingText}</span>
    </span>`;
}

/**
 * Update an existing chip in place, avoiding a full list re-render.
 */
export function applySlaToElement(element, ticket) {
    if (!element) {
        return;
    }

    const state = getSlaState(ticket);

    element.className = `inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${state.className}`;

    const dot = element.querySelector('[data-sla-dot]');
    const text = element.querySelector('[data-sla-text]');

    if (dot) {
        dot.className = `h-1.5 w-1.5 rounded-full ${state.dot}`;
    }

    if (text) {
        text.textContent = `${state.label} · ${state.remainingText}`;
    }
}

/**
 * Re-run SLA calculations every 30 seconds. Returns a stop function.
 */
export function startSlaTicker(callback, intervalMs = SLA_TICK_INTERVAL_MS) {
    const id = window.setInterval(callback, intervalMs);

    return () => window.clearInterval(id);
}
