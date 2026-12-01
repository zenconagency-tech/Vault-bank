// ============================================================================
// VAULT BANK — Auth Module
// ============================================================================
// Handles authentication: login, logout, session persistence, ensureAdmin.
// Relies on routes module for rendering and api helper for API calls.
// ============================================================================

async function handleLogin() {
  const email = document.getElementById('loginEmail')?.value || '';
  const password = document.getElementById('loginPassword')?.value || '';
  const errEl = document.getElementById('loginError');

  errEl?.classList.add('hidden');

  try {
    const resp = await api('/api/login', 'POST', {
      email,
      password,
    });
    if (resp.isAdmin) {
      currentUser = { isAdmin: true };
      window.__VAULT_STATE__.currentUser = currentUser;
      renderApp();
    } else {
      await fetchUser();
      setView('dashboard', true);
    }
  } catch (e) {
    if (errEl) {
      errEl.textContent = e.message;
      errEl.classList.remove('hidden');
    } else {
      showToast(e.message);
    }
  }
}

async function handleLogout() {
  try {
    await api('/api/logout', 'POST');
  } catch (e) {
    // Session already gone — ignore
  }
  currentUser = null;
  balanceVisible = true;
  isAdminLoginMode = false;
  window.__VAULT_STATE__.currentUser = currentUser;
  window.__VAULT_STATE__.balanceVisible = balanceVisible;
  window.__VAULT_STATE__.isAdminLoginMode = isAdminLoginMode;
  setView('login', true);
}

async function ensureAdmin() {
  try {
    const resp = await fetch('/api/user', { credentials: 'include' });
    if (!resp.ok) throw new Error('Not logged in');
    const data = await resp.json();
    if (!data.isAdmin) throw new Error('Not admin');
    return true;
  } catch (e) {
    currentUser = null;
    window.__VAULT_STATE__.currentUser = currentUser;
    renderApp();
    showToast('Admin session expired. Please log in again.');
    return false;
  }
}

async function fetchUser() {
  try {
    const resp = await fetch('/api/user', { credentials: 'include' });
    if (!resp.ok) throw new Error('Failed to fetch user');
    const data = await resp.json();
    currentUser = data;
    window.__VAULT_STATE__.currentUser = currentUser;
    renderApp();
  } catch (e) {
    showToast('Failed to load user data: ' + e.message);
  }
}

// ==================== Exports ====================

window.handleLogin = handleLogin;
window.handleLogout = handleLogout;
window.ensureAdmin = ensureAdmin;
window.fetchUser = fetchUser;