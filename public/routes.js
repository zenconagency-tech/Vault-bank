// ============================================================================
// VAULT BANK — Routes Module (corrected)
// ============================================================================
// Handles URL routing, view switching, and page rendering.
// Exports LIVE state via window.__VAULT_STATE__ (getters/setters).
// ============================================================================

let currentUser = null;
let balanceVisible = true;
let isAdminLoginMode = false;
let adminUsers = [];
const supportEmail = 'support@vaultbank.com';
const supportPhone = '1-800-555-0199';

// ==================== Helpers ====================

function formatUSD(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return '$0.00';
  return '$' + n.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(isoStr) {
  try {
    const d = isoStr instanceof Date
      ? isoStr
      : new Date(String(isoStr).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(isoStr);
    return (
      d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' · ' +
      d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    );
  } catch (e) {
    return String(isoStr);
  }
}

function maskAmount(amount) {
  const n = Number(amount);
  const digits = Number.isFinite(n) ? String(Math.floor(Math.abs(n))).length : 4;
  return '$' + '•'.repeat(Math.max(4, digits));
}

function getStatusBadge(status) {
  switch (status) {
    case 'successful': return '<span class="badge-success">Successful</span>';
    case 'failed':     return '<span class="badge-failed">Failed</span>';
    case 'pending':    return '<span class="badge-pending">Pending</span>';
    default:           return '<span class="badge-pending">Pending</span>';
  }
}

function getAmountDisplay(tx) {
  const sign = tx.type === 'credit' ? '+' : '−';
  if (tx.status === 'failed') {
    return `<span class="text-gray-400 line-through font-semibold">${sign}${formatUSD(tx.amount)}</span>`;
  }
  if (tx.status === 'pending') {
    return `<span class="text-amber-600 font-semibold">${sign}${formatUSD(tx.amount)}</span>`;
  }
  const color = tx.type === 'credit'
    ? 'text-emerald-600'
    : 'text-gray-900 dark:text-gray-200';
  return `<span class="${color} font-semibold">${sign}${formatUSD(tx.amount)}</span>`;
}

// ==================== Routing ====================

const KNOWN_VIEWS = ['register', 'login', 'dashboard', 'profile', 'admin'];

function currentRoute() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view') || params.get('page');
  return KNOWN_VIEWS.includes(view) ? view : null;
}

function setView(view, replace = false) {
  if (!KNOWN_VIEWS.includes(view)) {
    console.warn(`setView: unknown view "${view}"`);
    return;
  }
  const url = new URL(window.location.href);
  url.searchParams.set('view', view);
  url.searchParams.delete('page');
  if (replace) history.replaceState({ view }, '', url);
  else history.pushState({ view }, '', url);
  renderApp();
}

// ==================== Rendering ====================

function renderApp() {
  const route = currentRoute();
  const appEl = document.getElementById('app');
  if (!appEl) return;

  // Guard: /?view=admin requires an authenticated admin.
  if (route === 'admin' && (!currentUser || !currentUser.isAdmin)) {
    const url = new URL(window.location.href);
    url.searchParams.set('view', 'login');
    history.replaceState({ view: 'login' }, '', url);
    return renderApp();
  }

  // Hide every known view first.
  KNOWN_VIEWS.forEach((v) => {
    const el = document.querySelector(`[data-view="${v}"]`);
    if (el) el.classList.add('hidden');
  });

  // Show only the active view.
  if (route) {
    const el = document.querySelector(`[data-view="${route}"]`);
    if (el) el.classList.remove('hidden');
  }

  // Notify other modules so they can refresh their data.
  // NOTE: renderApp() only toggles visibility — it does NOT re-fetch.
  // Modules that want to repaint after a mutation should listen to this
  // event and reload their own data.
  document.dispatchEvent(new CustomEvent('vault:render', { detail: { route } }));
}

// ==================== Browser navigation ====================

window.addEventListener('popstate', () => renderApp());

// ==================== Exports (LIVE state, not snapshots) ====================

// The old version exported snapshots of currentUser/balanceVisible/etc., so
// writes from auth.js/admin.js updated the window object but not the module
// locals — renderApp() always saw stale data. Getters/setters fix that.
window.__VAULT_STATE__ = {
  get currentUser()       { return currentUser; },
  set currentUser(v)      { currentUser = v; },

  get balanceVisible()    { return balanceVisible; },
  set balanceVisible(v)   { balanceVisible = v; },

  get isAdminLoginMode()  { return isAdminLoginMode; },
  set isAdminLoginMode(v) { isAdminLoginMode = v; },

  get adminUsers()        { return adminUsers; },
  set adminUsers(v)       { adminUsers = v; },

  get supportEmail()      { return supportEmail; },
  get supportPhone()      { return supportPhone; },

  formatUSD,
  formatDate,
  maskAmount,
  getStatusBadge,
  getAmountDisplay,
  currentRoute,
  setView,
  renderApp,

  // Convenience helper — updates currentUser AND immediately re-renders.
  setCurrentUser(user) {
    currentUser = user;
    renderApp();
  },
};
