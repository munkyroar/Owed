/* ================================================================
   Owed — refund & subscription accountability tracker
   Client-side prototype. All data lives in localStorage.
   ================================================================ */
(() => {
  'use strict';

  /* ---------------- constants ---------------- */
  const STORE_KEY = 'owed:v2';
  const DAY = 86400000;
  const ESCALATE_AFTER_DAYS = 14; // second deadline: promised date + 14 days
  const UNUSED_AFTER_DAYS = 60;
  const RENEW_SOON_DAYS = 7;

  const REASON_LABELS = {
    return: 'Return',
    cancellation: 'Cancellation',
    dispute: 'Dispute',
    overcharge: 'Overcharge',
  };
  const CYCLE_LABELS = { monthly: 'month', yearly: 'year', weekly: 'week' };
  const CYCLE_SHORT = { monthly: '/mo', yearly: '/yr', weekly: '/wk' };

  // Validated categorical slots (fixed order — color follows the entity).
  // Resolved via CSS variables so light/dark supply their own steps.
  const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];

  // status → dot color
  const DOT = {
    promised: '#94a3b8',
    pending: '#eab308',
    overdue: '#ef4444',
    escalated: '#f97316',
    resolved: '#22c55e',
  };

  /* ---------------- tiny utils ---------------- */
  const $ = (sel, el = document) => el.querySelector(sel);
  const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);
  const uid = () => 'id-' + Math.random().toString(36).slice(2, 10);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const toISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fromISO = (s) => new Date(s + 'T00:00:00');
  const isoDaysFromNow = (n) => toISO(new Date(today().getTime() + n * DAY));
  const daysUntil = (isoStr) => Math.round((fromISO(isoStr) - today()) / DAY); // negative = past
  const fmtDate = (isoStr) => fromISO(isoStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const fmtDateShort = (isoStr) => fromISO(isoStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const avatarHTML = (name, small) =>
    `<div class="avatar${small ? ' sm' : ''}" aria-hidden="true">${esc(initials(name))}</div>`;

  /* ---------------- icons ---------------- */
  const I = {
    up: '<svg viewBox="0 0 24 24"><path d="m23 6-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="m23 18-9.5-9.5-5 5L1 6"/><path d="M17 18h6v-6"/></svg>',
    clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
    alert: '<svg viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
    cal: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    flag: '<svg viewBox="0 0 24 24"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7"/></svg>',
    zap: '<svg viewBox="0 0 24 24"><path d="M13 2 3 14h9l-1 8 10-12h-9z"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>',
  };

  /* ---------------- theme ---------------- */
  const THEME_KEY = 'owed:theme';
  function applyTheme(t, persist = true) {
    document.documentElement.dataset.theme = t;
    // persist only explicit choices — otherwise keep following the OS setting
    if (persist) { try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* ignore */ } }
    const meta = $('#metaTheme');
    if (meta) meta.content = t === 'dark' ? '#1a1a1e' : '#ffffff';
    const btn = $('#themeToggle');
    if (btn) {
      btn.innerHTML = t === 'dark' ? I.sun : I.moon;
      btn.setAttribute('aria-label', t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
      btn.title = btn.getAttribute('aria-label');
    }
  }
  const currentTheme = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');

  /* ---------------- state & persistence ---------------- */
  let state = null;
  let memoryOnly = false; // fallback if localStorage is unavailable
  let claimFilter = 'all';

  function seedData() {
    return {
      claims: [
        {
          id: uid(), merchant: 'Zara', amount: 89.99, reason: 'return',
          promisedDate: isoDaysFromNow(-6), paymentMethod: 'Visa •• 4821',
          status: 'promised', createdAt: isoDaysFromNow(-18), escalatedAt: null, resolvedAt: null,
          note: 'Returned jacket, order #Z-104382',
        },
        {
          id: uid(), merchant: 'Airbnb', amount: 312.00, reason: 'cancellation',
          promisedDate: isoDaysFromNow(-21), paymentMethod: 'Mastercard •• 3310',
          status: 'escalated', createdAt: isoDaysFromNow(-35), escalatedAt: isoDaysFromNow(-4), resolvedAt: null,
          note: 'Host cancelled 2 days before check-in',
        },
        {
          id: uid(), merchant: 'Adobe Creative Cloud', amount: 54.99, reason: 'overcharge',
          promisedDate: isoDaysFromNow(8), paymentMethod: 'Amex •• 1005',
          status: 'pending', createdAt: isoDaysFromNow(-3), escalatedAt: null, resolvedAt: null,
          note: 'Billed after cancellation was confirmed',
        },
        {
          id: uid(), merchant: 'Uber Eats', amount: 24.99, reason: 'dispute',
          promisedDate: isoDaysFromNow(12), paymentMethod: 'Apple Pay',
          status: 'promised', createdAt: isoDaysFromNow(-1), escalatedAt: null, resolvedAt: null,
          note: 'Order never delivered',
        },
        {
          id: uid(), merchant: 'Amazon', amount: 32.50, reason: 'return',
          promisedDate: isoDaysFromNow(-8), paymentMethod: 'Visa •• 4821',
          status: 'resolved', createdAt: isoDaysFromNow(-19), escalatedAt: null, resolvedAt: isoDaysFromNow(-5),
          note: 'Returned USB hub',
        },
      ],
      subs: [
        {
          id: uid(), name: 'Spotify', amount: 11.99, cycle: 'monthly',
          renewalDate: isoDaysFromNow(8), lastUsed: isoDaysFromNow(-1),
          priceHistory: [{ amount: 10.99, date: isoDaysFromNow(-200) }, { amount: 11.99, date: isoDaysFromNow(-75) }],
        },
        {
          id: uid(), name: 'ChatGPT Plus', amount: 20.00, cycle: 'monthly',
          renewalDate: isoDaysFromNow(15), lastUsed: isoDaysFromNow(-2),
          priceHistory: [{ amount: 20.00, date: isoDaysFromNow(-160) }],
        },
        {
          id: uid(), name: 'Xbox Game Pass', amount: 14.99, cycle: 'monthly',
          renewalDate: isoDaysFromNow(5), lastUsed: isoDaysFromNow(-74),
          priceHistory: [{ amount: 14.99, date: isoDaysFromNow(-240) }],
        },
      ],
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { memoryOnly = true; }
    return null;
  }
  function save() {
    if (memoryOnly) return;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { memoryOnly = true; }
  }

  /* ---------------- derived: claims ---------------- */
  // Effective status: resolved/escalated stick; otherwise auto-flag Overdue past the promised date.
  function claimStatus(c) {
    if (c.status === 'resolved') return 'resolved';
    if (c.status === 'escalated') return 'escalated';
    if (daysUntil(c.promisedDate) < 0) return 'overdue';
    return c.status; // 'promised' | 'pending'
  }
  const isOpenClaim = (c) => claimStatus(c) !== 'resolved';
  const daysOverdue = (c) => Math.max(0, -daysUntil(c.promisedDate));
  const secondDeadline = (c) => toISO(new Date(fromISO(c.promisedDate).getTime() + ESCALATE_AFTER_DAYS * DAY));
  const pastSecondDeadline = (c) => daysOverdue(c) > ESCALATE_AFTER_DAYS;
  const canEscalate = (c) => claimStatus(c) === 'overdue' && pastSecondDeadline(c);

  const totalOwed = () => state.claims.filter(isOpenClaim).reduce((s, c) => s + c.amount, 0);

  function claimUrgency(c) {
    const s = claimStatus(c);
    // overdue outranks escalated: overdue still needs the user's action,
    // escalated is waiting on the merchant
    if (s === 'overdue') return (canEscalate(c) ? 2000 : 1500) + daysOverdue(c);
    if (s === 'escalated') return 900 + Math.min(daysOverdue(c), 90);
    if (s === 'resolved') return -1;
    return 300 - daysUntil(c.promisedDate); // due sooner = more urgent
  }

  /* ---------------- derived: subscriptions ---------------- */
  function monthlyCost(s) {
    if (s.cycle === 'yearly') return s.amount / 12;
    if (s.cycle === 'weekly') return (s.amount * 52) / 12;
    return s.amount;
  }
  const daysSinceUsed = (s) => (s.lastUsed ? -daysUntil(s.lastUsed) : null);
  const isUnused = (s) => daysSinceUsed(s) !== null && daysSinceUsed(s) >= UNUSED_AFTER_DAYS;
  function priceHike(s) {
    const h = s.priceHistory || [];
    if (h.length < 2) return null;
    const prev = h[h.length - 2].amount, cur = h[h.length - 1].amount;
    if (cur <= prev) return null;
    return { from: prev, to: cur, pct: Math.round(((cur - prev) / prev) * 100), date: h[h.length - 1].date };
  }
  const monthlyLeak = () => state.subs.reduce((sum, s) => sum + monthlyCost(s), 0);

  function subUrgency(s) {
    let u = 10;
    if (isUnused(s)) u = 700 + (daysSinceUsed(s) - UNUSED_AFTER_DAYS);
    const hike = priceHike(s);
    if (hike && -daysUntil(hike.date) <= 30) u = Math.max(u, 600);
    const dr = daysUntil(s.renewalDate);
    if (dr >= 0 && dr <= RENEW_SOON_DAYS) u = Math.max(u, 400 + (RENEW_SOON_DAYS - dr) * 10);
    return u;
  }

  /* ---------------- message templates ---------------- */
  function followUpMessage(c) {
    const overdueDays = daysOverdue(c);
    const reason = REASON_LABELS[c.reason].toLowerCase();
    return `Subject: Overdue refund of ${money(c.amount)} — ${reason} (promised by ${fmtDate(c.promisedDate)})

Hello ${c.merchant} team,

I'm following up on a refund of ${money(c.amount)} that your team committed to return to my ${c.paymentMethod} by ${fmtDate(c.promisedDate)}, following a ${reason}. As of today (${fmtDate(toISO(today()))}), the refund is ${overdueDays} day${overdueDays === 1 ? '' : 's'} past the date you promised and has not appeared on my account.

Please confirm within 5 business days that the refund has been processed, and provide the transaction or ARN reference number so I can trace it with my bank.

Claim details for your reference:
- Merchant: ${c.merchant}
- Amount owed: ${money(c.amount)}
- Reason: ${REASON_LABELS[c.reason]}${c.note ? `\n- Details: ${c.note}` : ''}
- Refund promised by: ${fmtDate(c.promisedDate)}
- Original payment method: ${c.paymentMethod}

If the refund has already been issued, please reply with the date it was processed and the reference number. Otherwise, I expect this to be resolved without further delay.

Thank you,
[Your name]`;
  }

  function escalationMessage(c) {
    const overdueDays = daysOverdue(c);
    const reason = REASON_LABELS[c.reason].toLowerCase();
    return `Subject: FORMAL DISPUTE NOTICE — unrefunded ${money(c.amount)}, ${overdueDays} days past your promised date

To whom it may concern at ${c.merchant},

This is a formal notice regarding a refund of ${money(c.amount)} that ${c.merchant} committed to return to my ${c.paymentMethod} by ${fmtDate(c.promisedDate)}, in connection with a ${reason}. Despite the passing of that date and my earlier follow-up, the refund remains outstanding — now ${overdueDays} days past your own promised date and beyond the ${ESCALATE_AFTER_DAYS}-day grace period I allowed (${fmtDate(secondDeadline(c))}).

If the full amount is not returned to my original payment method within 7 calendar days of this notice, I will take the following steps:

1. File a formal dispute (chargeback) with my card issuer for the full amount, citing this correspondence as evidence of a promised and unfulfilled refund;
2. Report the matter to the relevant consumer protection authority;
3. Share a factual account of this experience in public reviews.

Claim details:
- Merchant: ${c.merchant}
- Amount owed: ${money(c.amount)}
- Reason: ${REASON_LABELS[c.reason]}${c.note ? `\n- Details: ${c.note}` : ''}
- Refund promised by: ${fmtDate(c.promisedDate)}
- Grace period ended: ${fmtDate(secondDeadline(c))}
- Original payment method: ${c.paymentMethod}
- Days outstanding: ${overdueDays}

I would prefer to resolve this directly and promptly. Please treat this notice as the final opportunity to do so.

Regards,
[Your name]`;
  }

  /* ---------------- badge / status helpers ---------------- */
  function statusBadge(c, compact) {
    const s = claimStatus(c);
    if (compact) {
      const cls = { promised: 'gray', pending: 'yellow', overdue: 'red', escalated: 'orange', resolved: 'green' }[s];
      const label = s[0].toUpperCase() + s.slice(1);
      return `<span class="badge ${cls}">${label}</span>`;
    }
    switch (s) {
      case 'promised': return `<span class="badge gray">${I.cal} Promised</span>`;
      case 'pending': return `<span class="badge yellow">${I.clock} Pending</span>`;
      case 'overdue': return `<span class="badge red">${I.alert} Overdue ${daysOverdue(c)}d</span>`;
      case 'escalated': return `<span class="badge orange">${I.flag} Escalated</span>`;
      case 'resolved': return `<span class="badge green">${I.check} Resolved</span>`;
    }
  }
  const statusDot = (c) => `<span class="dot" style="background:${DOT[claimStatus(c)]}" aria-hidden="true"></span>`;

  function pipelineHTML(c) {
    const s = claimStatus(c);
    const wasEscalated = s === 'escalated' || !!c.escalatedAt;
    const stages = ['promised', 'pending', 'overdue'];
    if (wasEscalated) stages.push('escalated');
    stages.push('resolved');
    const labels = { promised: 'Promised', pending: 'Pending', overdue: 'Overdue', escalated: 'Escalated', resolved: 'Resolved' };
    let cur = stages.indexOf(s);
    if (s === 'resolved') cur = stages.length - 1;
    return `<ol class="pipe" aria-label="Claim status pipeline">` + stages.map((st, i) => {
      let cls = '';
      if (i < cur) cls = 'done';
      else if (i === cur) cls = 'now' + (st === 'overdue' ? ' bad' : st === 'escalated' ? ' warn' : st === 'resolved' ? ' good' : '');
      return `<li class="${cls}">${labels[st]}</li>`;
    }).join('') + `</ol>`;
  }

  /* ---------------- rendering: overview ---------------- */
  function renderHome() {
    const owed = totalOwed();
    const leak = monthlyLeak();
    const openClaims = state.claims.filter(isOpenClaim);
    const attnCount = state.claims.filter((c) => ['overdue', 'escalated'].includes(claimStatus(c))).length;
    const unused = state.subs.filter(isUnused);
    const recentClaims = [...state.claims].sort((a, b) => claimUrgency(b) - claimUrgency(a)).slice(0, 4);
    const subs = [...state.subs].sort((a, b) => subUrgency(b) - subUrgency(a));

    $('#view-home').innerHTML = `
      <div class="kpis">
        <div class="kpi owed">
          <div class="kpi-label">${I.up} Owed to you</div>
          <div class="kpi-value" data-countup="${owed}">${money(owed)}</div>
          <div class="kpi-sub">${openClaims.length} open claim${openClaims.length === 1 ? '' : 's'}</div>
        </div>
        <div class="kpi leak">
          <div class="kpi-label">${I.down} Monthly leak</div>
          <div class="kpi-value" data-countup="${leak}">${money(leak)}</div>
          <div class="kpi-sub">${money(leak * 12)} per year</div>
        </div>
      </div>

      ${attnCount > 0 ? `
        <button class="banner red" data-action="goto-claim">
          ${I.alert}<span>${attnCount} refund${attnCount === 1 ? ' needs' : 's need'} your attention</span><span class="arrow">${I.arrow}</span>
        </button>` : ''}
      ${unused.length > 0 ? `
        <button class="banner amber" data-action="goto-sub">
          ${I.moon}<span>${unused.length} subscription${unused.length === 1 ? ' looks' : 's look'} unused — ${money(unused.reduce((t, s) => t + monthlyCost(s) * 12, 0))}/yr at stake</span><span class="arrow">${I.arrow}</span>
        </button>` : ''}

      <div class="osec"><h2>Recent claims</h2><button class="view-all" data-action="goto-claim">View all</button></div>
      ${recentClaims.length ? recentClaims.map(overviewClaimRow).join('') : `
        <div class="empty"><h3>No claims yet</h3><p>When a company owes you money, log it here.</p>
        <button class="btn primary sm" data-action="add-claim">${I.plus} Add claim</button></div>`}

      <div class="osec"><h2>Subscriptions</h2><button class="view-all" data-action="goto-sub">View all</button></div>
      ${subs.length ? subs.map(overviewSubRow).join('') : `
        <div class="empty"><h3>No subscriptions yet</h3><p>Log what you pay for — Owed watches the renewals.</p>
        <button class="btn primary sm" data-action="add-sub">${I.plus} Add subscription</button></div>`}
    `;
    animateCountups($('#view-home'));
  }

  function overviewClaimRow(c) {
    return `
      <button class="orow" data-action="goto-claim" data-id="${c.id}" aria-label="${esc(c.merchant)} refund claim">
        ${statusDot(c)}
        <span class="orow-name">${esc(c.merchant)}</span>
        <span class="orow-right">${statusBadge(c, true)}<span class="amt">${money(c.amount)}</span></span>
      </button>`;
  }

  function overviewSubRow(s) {
    const flags = [];
    if (isUnused(s)) flags.push(`<span class="badge yellow">${I.moon} Unused ${daysSinceUsed(s)}d</span>`);
    const hike = priceHike(s);
    if (hike && -daysUntil(hike.date) <= 30) flags.push(`<span class="badge red">${I.up} +${hike.pct}%</span>`);
    return `
      <button class="orow" data-action="goto-sub" data-id="${s.id}" aria-label="${esc(s.name)} subscription">
        ${avatarHTML(s.name, true)}
        <span class="orow-name">${esc(s.name)}</span>
        <span class="orow-right">${flags.join('')}<span class="amt">${money(s.amount)}<i class="per">${CYCLE_SHORT[s.cycle]}</i></span></span>
      </button>`;
  }

  /* ---------------- rendering: refunds ---------------- */
  function renderClaims() {
    const all = [...state.claims].sort((a, b) => claimUrgency(b) - claimUrgency(a));
    const counts = {
      all: all.length,
      open: all.filter(isOpenClaim).length,
      overdue: all.filter((c) => ['overdue', 'escalated'].includes(claimStatus(c))).length,
      resolved: all.filter((c) => claimStatus(c) === 'resolved').length,
    };
    const list = all.filter((c) => {
      const s = claimStatus(c);
      if (claimFilter === 'open') return isOpenClaim(c);
      if (claimFilter === 'overdue') return s === 'overdue' || s === 'escalated';
      if (claimFilter === 'resolved') return s === 'resolved';
      return true;
    });

    $('#view-claims').innerHTML = `
      <div class="section-head">
        <h2>Refunds</h2>
        <button class="btn primary sm" data-action="add-claim">${I.plus} Add claim</button>
      </div>
      <div class="chips" role="tablist">
        ${['all', 'open', 'overdue', 'resolved'].map((f) => `
          <button class="chip ${claimFilter === f ? 'is-active' : ''}" data-action="filter-claims" data-filter="${f}">
            ${f[0].toUpperCase() + f.slice(1)}<span class="count">${counts[f]}</span>
          </button>`).join('')}
      </div>
      ${list.length ? list.map(claimCard).join('') : `
        <div class="empty">
          <h3>No claims here</h3>
          <p>When a company owes you money, log it — Owed keeps the receipts.</p>
          <button class="btn primary" data-action="add-claim">${I.plus} Add your first claim</button>
        </div>`}
    `;
  }

  function claimCard(c) {
    const s = claimStatus(c);
    const due = daysUntil(c.promisedDate);
    let meta, metaAlert = false;
    if (s === 'resolved') {
      meta = `${I.check} Resolved${c.resolvedAt ? ` on ${fmtDate(c.resolvedAt)}` : ''} — promised by ${fmtDate(c.promisedDate)}`;
    } else if (s === 'escalated') {
      meta = `${I.flag} Escalated on ${c.escalatedAt ? fmtDate(c.escalatedAt) : '—'} · ${daysOverdue(c)} days past promise`;
      metaAlert = true;
    } else if (s === 'overdue') {
      meta = pastSecondDeadline(c)
        ? `${I.alert} ${daysOverdue(c)} days overdue — second deadline (${fmtDate(secondDeadline(c))}) has passed`
        : `${I.alert} ${daysOverdue(c)} days overdue — escalates after ${fmtDate(secondDeadline(c))}`;
      metaAlert = true;
    } else {
      meta = `${I.cal} Refund promised by ${fmtDate(c.promisedDate)} · ${due === 0 ? 'due today' : `in ${due} day${due === 1 ? '' : 's'}`}`;
    }

    const actions = [];
    if (s === 'overdue') {
      if (canEscalate(c)) actions.push(`<button class="btn danger sm" data-action="escalate" data-id="${c.id}">${I.flag} Escalate</button>`);
      actions.push(`<button class="btn ${canEscalate(c) ? '' : 'primary'} sm" data-action="follow-up" data-id="${c.id}">${I.mail} Follow up</button>`);
      actions.push(`<button class="btn success sm" data-action="resolve" data-id="${c.id}">${I.check} Got refund</button>`);
    } else if (s === 'escalated') {
      actions.push(`<button class="btn primary sm" data-action="escalation-letter" data-id="${c.id}">${I.mail} View dispute letter</button>`);
      actions.push(`<button class="btn success sm" data-action="resolve" data-id="${c.id}">${I.check} Got refund</button>`);
    } else if (s === 'resolved') {
      actions.push(`<button class="btn sm" data-action="reopen" data-id="${c.id}">Reopen</button>`);
    } else {
      if (s === 'promised') actions.push(`<button class="btn sm" data-action="mark-pending" data-id="${c.id}">${I.clock} Merchant confirmed</button>`);
      actions.push(`<button class="btn success sm" data-action="resolve" data-id="${c.id}">${I.check} Got refund</button>`);
    }

    return `
      <article class="card">
        <div class="card-top">
          <div class="card-title">
            <h3>${statusDot(c)}<span class="name">${esc(c.merchant)}</span></h3>
            <div class="subline">${REASON_LABELS[c.reason]} · ${esc(c.paymentMethod)}${c.note ? ` · ${esc(c.note)}` : ''}</div>
          </div>
          <div class="card-amount">
            <span class="amt">${money(c.amount)}</span>
            ${statusBadge(c)}
          </div>
        </div>
        ${pipelineHTML(c)}
        <div class="meta-line ${metaAlert ? 'alert' : ''}">${meta}</div>
        <div class="actions">
          ${actions.join('')}
          <span class="spacer"></span>
          <button class="iconbtn" data-action="edit-claim" data-id="${c.id}" title="Edit claim" aria-label="Edit claim">${I.edit}</button>
          <button class="iconbtn danger-hover" data-action="delete-claim" data-id="${c.id}" title="Delete claim" aria-label="Delete claim">${I.trash}</button>
        </div>
      </article>`;
  }

  /* ---------------- rendering: subscriptions ---------------- */
  function renderSubs() {
    const leak = monthlyLeak();
    const sorted = [...state.subs].sort((a, b) => subUrgency(b) - subUrgency(a));
    const unusedTotal = state.subs.filter(isUnused).reduce((s, x) => s + monthlyCost(x), 0);

    // spend share bar — color follows the entity (stable by creation order), never re-ranked
    const segs = state.subs.map((s, i) => ({ s, color: SERIES[i % SERIES.length], m: monthlyCost(s) }));

    $('#view-subs').innerHTML = `
      <div class="section-head">
        <h2>Subscriptions</h2>
        <button class="btn primary sm" data-action="add-sub">${I.plus} Add subscription</button>
      </div>

      <div class="card spend-card">
        <div class="kpi-label">${I.down} Monthly leak</div>
        <div class="spend-nums">
          <span class="big" data-countup="${leak}">${money(leak)}<small> /month</small></span>
          <span class="alt">${money(leak * 12)} per year</span>
          ${unusedTotal > 0 ? `<span class="alt" style="color:var(--yellow-ink)">${money(unusedTotal * 12)}/yr unused</span>` : ''}
        </div>
        ${segs.length ? `
          <div class="spend-bar" role="img" aria-label="Monthly spend share by subscription">
            ${segs.map((g) => `<i style="flex:${g.m.toFixed(2)};background:${g.color}" title="${esc(g.s.name)} — ${money(g.m)}/mo"></i>`).join('')}
          </div>
          <div class="spend-legend">
            ${segs.map((g) => `<span><i style="background:${g.color}"></i>${esc(g.s.name)} · ${money(g.m)}/mo</span>`).join('')}
          </div>` : ''}
      </div>

      ${sorted.length ? sorted.map(subCard).join('') : `
        <div class="empty">
          <h3>No subscriptions logged</h3>
          <p>Log what you pay for — Owed will flag what you've stopped using.</p>
          <button class="btn primary" data-action="add-sub">${I.plus} Add a subscription</button>
        </div>`}
    `;
    animateCountups($('#view-subs'));
  }

  function subCard(s) {
    const dr = daysUntil(s.renewalDate);
    const used = daysSinceUsed(s);
    const hike = priceHike(s);
    const badges = [];
    if (isUnused(s)) badges.push(`<span class="badge yellow">${I.moon} Unused ${used} days</span>`);
    if (hike) badges.push(`<span class="badge red">${I.up} Price ↑ ${hike.pct}% (${money(hike.from)} → ${money(hike.to)})</span>`);
    if (dr >= 0 && dr <= RENEW_SOON_DAYS) badges.push(`<span class="badge blue">${I.cal} Renews ${dr === 0 ? 'today' : `in ${dr}d`}</span>`);
    if (!badges.length) badges.push(`<span class="badge gray">${I.check} In use</span>`);

    const renewTxt = dr < 0 ? `renewed ${fmtDateShort(s.renewalDate)}` : `renews ${fmtDateShort(s.renewalDate)}`;
    const usedTxt = used === null ? 'usage untracked' : used === 0 ? 'used today' : `last used ${used}d ago`;

    return `
      <article class="card">
        <div class="card-top">
          ${avatarHTML(s.name)}
          <div class="card-title">
            <h3><span class="name">${esc(s.name)}</span></h3>
            <div class="subline">${renewTxt} · ${usedTxt}</div>
          </div>
          <div class="card-amount">
            <span class="amt">${money(s.amount)}<i class="per">${CYCLE_SHORT[s.cycle]}</i></span>
            ${s.cycle !== 'monthly' ? `<span class="amt-sub">≈ ${money(monthlyCost(s))}/mo</span>` : `<span class="amt-sub">${money(s.amount * 12)}/yr</span>`}
          </div>
        </div>
        <div class="badges">${badges.join('')}</div>
        <div class="actions">
          <button class="btn sm" data-action="used-today" data-id="${s.id}">${I.zap} Used it today</button>
          <span class="spacer"></span>
          <button class="iconbtn" data-action="edit-sub" data-id="${s.id}" title="Edit subscription" aria-label="Edit subscription">${I.edit}</button>
          <button class="iconbtn danger-hover" data-action="delete-sub" data-id="${s.id}" title="Cancel & remove" aria-label="Cancel and remove subscription">${I.trash}</button>
        </div>
      </article>`;
  }

  /* ---------------- rendering: shell ---------------- */
  function renderAll() {
    renderHome();
    renderClaims();
    renderSubs();
    const overdueCount = state.claims.filter((c) => ['overdue', 'escalated'].includes(claimStatus(c))).length;
    $('#claimsDot').hidden = overdueCount === 0;
  }

  function switchView(name) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('is-active', v.id === `view-${name}`));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.view === name));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function animateCountups(root) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.querySelectorAll('[data-countup]').forEach((el) => {
      const target = parseFloat(el.dataset.countup);
      const suffix = el.querySelector('small')?.outerHTML || '';
      const t0 = performance.now(), dur = 650;
      function tick(t) {
        const p = Math.min(1, (t - t0) / dur);
        const eased = 1 - Math.pow(1 - p, 3);
        el.innerHTML = money(target * eased) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.innerHTML = `${I.check}<span>${esc(msg)}</span>`;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  /* ---------------- modals ---------------- */
  const modalRoot = $('#modal-root');
  function closeModal() { modalRoot.innerHTML = ''; }
  function openModal(html) {
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="backdrop"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
    const first = modalRoot.querySelector('input, select, textarea, button.btn');
    if (first) setTimeout(() => first.focus(), 60);
  }

  function claimFormModal(claim) {
    const c = claim || { merchant: '', amount: '', reason: 'return', promisedDate: isoDaysFromNow(14), paymentMethod: '', note: '', status: 'promised' };
    openModal(`
      <div class="modal-head">
        <div><h2>${claim ? 'Edit claim' : 'Add a refund claim'}</h2><p>Log what they owe you. Owed tracks the deadline.</p></div>
        <button class="iconbtn" data-action="close-modal" aria-label="Close">${I.x}</button>
      </div>
      <form id="claimForm" data-id="${claim ? claim.id : ''}">
        <div class="field"><label for="cf-merchant">Merchant / company</label>
          <input id="cf-merchant" name="merchant" required placeholder="e.g. Airbnb" value="${esc(c.merchant)}" /></div>
        <div class="field-row">
          <div class="field"><label for="cf-amount">Amount owed (USD)</label>
            <input id="cf-amount" name="amount" required type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" value="${c.amount}" /></div>
          <div class="field"><label for="cf-reason">Reason</label>
            <select id="cf-reason" name="reason">
              ${Object.entries(REASON_LABELS).map(([k, v]) => `<option value="${k}" ${c.reason === k ? 'selected' : ''}>${v}</option>`).join('')}
            </select></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="cf-date">Refund promised by</label>
            <input id="cf-date" name="promisedDate" required type="date" value="${c.promisedDate}" />
            <div class="fhint">Past this date, the claim auto-flags as Overdue.</div></div>
          <div class="field"><label for="cf-pay">Payment method used</label>
            <input id="cf-pay" name="paymentMethod" required placeholder="e.g. Visa •• 4821" value="${esc(c.paymentMethod)}" /></div>
        </div>
        <div class="field"><label for="cf-note">Details <span style="font-weight:500;color:var(--muted)">(optional)</span></label>
          <input id="cf-note" name="note" placeholder="Order number, what happened…" value="${esc(c.note || '')}" /></div>
        <div class="actions">
          <button type="submit" class="btn primary block">${claim ? 'Save changes' : 'Track this claim'}</button>
        </div>
      </form>
    `);
  }

  function subFormModal(sub) {
    const s = sub || { name: '', amount: '', cycle: 'monthly', renewalDate: isoDaysFromNow(30), lastUsed: toISO(today()) };
    openModal(`
      <div class="modal-head">
        <div><h2>${sub ? 'Edit subscription' : 'Add a subscription'}</h2><p>${sub ? 'Raise the amount and Owed flags the price hike.' : 'Log it once — Owed watches the renewals.'}</p></div>
        <button class="iconbtn" data-action="close-modal" aria-label="Close">${I.x}</button>
      </div>
      <form id="subForm" data-id="${sub ? sub.id : ''}">
        <div class="field"><label for="sf-name">Service name</label>
          <input id="sf-name" name="name" required placeholder="e.g. Spotify" value="${esc(s.name)}" /></div>
        <div class="field-row">
          <div class="field"><label for="sf-amount">Amount (USD)</label>
            <input id="sf-amount" name="amount" required type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" value="${s.amount}" /></div>
          <div class="field"><label for="sf-cycle">Billing cycle</label>
            <select id="sf-cycle" name="cycle">
              ${Object.keys(CYCLE_LABELS).map((k) => `<option value="${k}" ${s.cycle === k ? 'selected' : ''}>${k[0].toUpperCase() + k.slice(1)}</option>`).join('')}
            </select></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="sf-renew">Next renewal</label>
            <input id="sf-renew" name="renewalDate" required type="date" value="${s.renewalDate}" /></div>
          <div class="field"><label for="sf-used">Last used</label>
            <input id="sf-used" name="lastUsed" type="date" value="${s.lastUsed || ''}" />
            <div class="fhint">Unused for ${UNUSED_AFTER_DAYS}+ days gets flagged.</div></div>
        </div>
        <div class="actions">
          <button type="submit" class="btn primary block">${sub ? 'Save changes' : 'Track this subscription'}</button>
        </div>
      </form>
    `);
  }

  function messageModal(title, subtitle, body) {
    openModal(`
      <div class="modal-head">
        <div><h2>${esc(title)}</h2><p>${esc(subtitle)}</p></div>
        <button class="iconbtn" data-action="close-modal" aria-label="Close">${I.x}</button>
      </div>
      <div class="field">
        <textarea id="msgBody" class="msg-textarea" spellcheck="false">${esc(body)}</textarea>
        <div class="fhint">Feel free to tweak the wording before sending. Replace [Your name] with yours.</div>
      </div>
      <div class="actions">
        <button class="btn primary" data-action="copy-msg">${I.copy} Copy message</button>
        <button class="btn" data-action="mail-msg">${I.mail} Open in email</button>
      </div>
    `);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { /* ignore */ }
    ta.remove();
    return ok;
  }

  /* ---------------- actions ---------------- */
  const findClaim = (id) => state.claims.find((c) => c.id === id);
  const findSub = (id) => state.subs.find((s) => s.id === id);

  const handlers = {
    'nav': (el) => switchView(el.dataset.view),
    'toggle-theme': () => applyTheme(currentTheme() === 'dark' ? 'light' : 'dark'),
    'backdrop': (el, e) => { if (e.target === el) closeModal(); },
    'close-modal': () => closeModal(),
    'reset-demo': () => {
      if (!confirm('Reset the demo? This replaces all data with fresh sample data.')) return;
      state = seedData(); save(); renderAll(); toast('Demo data reset');
    },

    'add-claim': () => claimFormModal(null),
    'edit-claim': (el) => claimFormModal(findClaim(el.dataset.id)),
    'delete-claim': (el) => {
      const c = findClaim(el.dataset.id);
      if (!c || !confirm(`Delete the ${money(c.amount)} claim against ${c.merchant}?`)) return;
      state.claims = state.claims.filter((x) => x.id !== c.id);
      save(); renderAll(); toast('Claim deleted');
    },
    'mark-pending': (el) => {
      const c = findClaim(el.dataset.id); if (!c) return;
      c.status = 'pending'; save(); renderAll(); toast(`${c.merchant} marked as pending`);
    },
    'resolve': (el) => {
      const c = findClaim(el.dataset.id); if (!c) return;
      c.status = 'resolved'; c.resolvedAt = toISO(today());
      save(); renderAll(); toast(`${money(c.amount)} recovered from ${c.merchant} 🎉`);
    },
    'reopen': (el) => {
      const c = findClaim(el.dataset.id); if (!c) return;
      c.status = c.escalatedAt ? 'escalated' : 'promised'; c.resolvedAt = null;
      save(); renderAll(); toast('Claim reopened');
    },
    'follow-up': (el) => {
      const c = findClaim(el.dataset.id); if (!c) return;
      messageModal('Follow-up message', `Ready to send to ${c.merchant} — firm but polite.`, followUpMessage(c));
    },
    'escalate': (el) => {
      const c = findClaim(el.dataset.id); if (!c) return;
      if (c.status !== 'escalated') { c.status = 'escalated'; c.escalatedAt = toISO(today()); save(); renderAll(); }
      messageModal('Formal dispute letter', `${c.merchant} had two deadlines. Claim marked as Escalated.`, escalationMessage(c));
    },
    'escalation-letter': (el) => {
      const c = findClaim(el.dataset.id); if (!c) return;
      messageModal('Formal dispute letter', `Escalation letter for your ${money(c.amount)} claim against ${c.merchant}.`, escalationMessage(c));
    },
    'goto-claim': () => { switchView('claims'); },
    'filter-claims': (el) => { claimFilter = el.dataset.filter; renderClaims(); },

    'add-sub': () => subFormModal(null),
    'edit-sub': (el) => subFormModal(findSub(el.dataset.id)),
    'delete-sub': (el) => {
      const s = findSub(el.dataset.id);
      if (!s || !confirm(`Remove ${s.name}? That's ${money(monthlyCost(s))}/mo back in your pocket once you cancel it.`)) return;
      state.subs = state.subs.filter((x) => x.id !== s.id);
      save(); renderAll(); toast(`${s.name} removed — ${money(monthlyCost(s) * 12)}/yr reclaimed`);
    },
    'used-today': (el) => {
      const s = findSub(el.dataset.id); if (!s) return;
      s.lastUsed = toISO(today()); save(); renderAll(); toast(`${s.name} marked as used today`);
    },
    'goto-sub': () => { switchView('subs'); },

    'copy-msg': async () => {
      const ta = $('#msgBody'); if (!ta) return;
      const ok = await copyText(ta.value);
      toast(ok ? 'Message copied to clipboard' : 'Copy failed — select the text manually');
    },
    'mail-msg': () => {
      const ta = $('#msgBody'); if (!ta) return;
      const text = ta.value;
      const m = text.match(/^Subject:\s*(.+)\n+([\s\S]*)$/);
      const subject = m ? m[1] : 'Regarding my refund';
      const body = m ? m[2] : text;
      window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    },
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = handlers[el.dataset.action];
    if (fn) fn(el, e);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });

  /* ---------------- form submits ---------------- */
  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target;
    const data = Object.fromEntries(new FormData(form).entries());

    if (form.id === 'claimForm') {
      const payload = {
        merchant: data.merchant.trim(),
        amount: Math.round(parseFloat(data.amount) * 100) / 100,
        reason: data.reason,
        promisedDate: data.promisedDate,
        paymentMethod: data.paymentMethod.trim(),
        note: data.note.trim(),
      };
      if (!payload.merchant || !(payload.amount > 0) || !payload.promisedDate) return;
      const existing = findClaim(form.dataset.id);
      if (existing) {
        Object.assign(existing, payload);
        toast('Claim updated');
      } else {
        state.claims.push({ id: uid(), ...payload, status: 'promised', createdAt: toISO(today()), escalatedAt: null, resolvedAt: null });
        toast(`Tracking ${money(payload.amount)} owed by ${payload.merchant}`);
      }
      save(); renderAll(); closeModal();
    }

    if (form.id === 'subForm') {
      const amount = Math.round(parseFloat(data.amount) * 100) / 100;
      if (!data.name.trim() || !(amount > 0) || !data.renewalDate) return;
      const existing = findSub(form.dataset.id);
      if (existing) {
        const prev = existing.amount;
        Object.assign(existing, { name: data.name.trim(), amount, cycle: data.cycle, renewalDate: data.renewalDate, lastUsed: data.lastUsed || null });
        if (amount !== prev) {
          existing.priceHistory = existing.priceHistory || [];
          existing.priceHistory.push({ amount, date: toISO(today()) });
          if (amount > prev) toast(`Price increase flagged: ${money(prev)} → ${money(amount)} (+${Math.round(((amount - prev) / prev) * 100)}%)`);
          else toast('Price drop logged — nice.');
        } else {
          toast('Subscription updated');
        }
      } else {
        state.subs.push({
          id: uid(), name: data.name.trim(), amount, cycle: data.cycle,
          renewalDate: data.renewalDate, lastUsed: data.lastUsed || null,
          priceHistory: [{ amount, date: toISO(today()) }],
        });
        toast(`${data.name.trim()} added — ${money(amount)}${CYCLE_SHORT[data.cycle]} tracked`);
      }
      save(); renderAll(); closeModal();
    }
  });

  /* ---------------- boot ---------------- */
  applyTheme(currentTheme(), false); // theme already stamped in <head>; sync icon + meta
  state = load();
  if (!state) { state = seedData(); save(); }
  renderAll();
})();
