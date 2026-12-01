// ============================================================================
// VAULT BANK — Routes Module
// ============================================================================
// Handles URL routing, view switching, and page rendering.
// Exports: currentRoute, setView, renderApp, global state used by other modules
// ============================================================================

let currentUser = null;
let balanceVisible = true;
let isAdminLoginMode = false;
let adminUsers = [];
let supportEmail = 'support@vaultbank.com';
let supportPhone = '1-800-555-0199';

// ==================== Helpers ====================

function formatUSD(amount) {
  return '$' + Number(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(isoStr) {
  try {
    const d = new Date(isoStr.replace(' ', 'T'));
    if (isNaN(d.getTime())) return isoStr;
    return (
      d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }) + ' · ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    );
  } catch (e) {
    return isoStr;
  }
}

function maskAmount(amount) {
  return '$' + '•'.repeat(Math.max(4, String(Math.floor(amount)).length));
}

function getStatusBadge(status) {
  switch (status) {
    case 'successful':
      return '<span class="badge-success">Successful</span>';
    case 'failed':
      return '<span class="badge-failed">Failed</span>';
    case 'pending':
      return '<span class="badge-pending">Pending</span>';
    default:
      return '<span class="badge-pending">Pending</span>';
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
  const color =
    tx.type === 'credit'
      ? 'text-emerald-600'
      : 'text-gray-900 dark:text-gray-200';
  return `<span class="${color} font-semibold">${sign}${formatUSD(tx.amount)}</span>`;
}

// ==================== Routing ====================

function currentRoute() {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view') || params.get('page');
  return ['register', 'login', 'dashboard', 'profile'].includes(view) ? view : null;
}

function setView(view, replace = false) {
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

  // Hide all views first
  const views = ['login', 'dashboard', 'profile', 'register'];
  views.forEach((v) => {
    const el = document.querySelector(`[data-view="${v}"]`);
    if (el) el.classList.add('hidden');
  });

  // Show the current view
  if (route) {
    const el = document.querySelector(`[data-view="${route}"]`);
    if (el) el.classList.remove('hidden');
  }

  // Admin-specific rendering
  if (currentUser && currentUser.isAdmin) {
    // Admin panel already rendered by handleAction; ensure UI is visible
    const adminPanel = document.querySelector('[data-view="admin"]');
    if (adminPanel) adminPanel.classList.remove('hidden');
  }
}

// ==================== Exports ====================

// Make state available to other modules
window.__VAULT_STATE__ = {
  currentUser,
  balanceVisible,
  isAdminLoginMode,
  adminUsers,
  supportEmail,
  supportPhone,
  formatUSD,
  formatDate,
  maskAmount,
  getStatusBadge,
  getAmountDisplay,
  currentRoute,
  setView,
  renderApp,
};
