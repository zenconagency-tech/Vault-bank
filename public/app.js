    // ==================== Global State ====================
    let currentUser = null;
    let balanceVisible = true;
    let activeModal = null;
    let isAdminLoginMode = false;
    let adminUsers = [];
    let supportEmail = 'support@vaultbank.com';
    let supportPhone = '1-800-555-0199';

    // Helpers
    function formatUSD(amount) { return '$' + Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    function formatDate(isoStr) {
      try {
        const d = new Date(isoStr.replace(' ', 'T'));
        if (isNaN(d.getTime())) return isoStr;
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      } catch (e) { return isoStr; }
    }
    function maskAmount(amount) { return '$' + '•'.repeat(Math.max(4, String(Math.floor(amount)).length)); }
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
      if (tx.status === 'failed') return `<span class="text-gray-400 line-through font-semibold">${sign}${formatUSD(tx.amount)}</span>`;
      if (tx.status === 'pending') return `<span class="text-amber-600 font-semibold">${sign}${formatUSD(tx.amount)}</span>`;
      const color = tx.type === 'credit' ? 'text-emerald-600' : 'text-gray-900 dark:text-gray-200';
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

    function setModalError(message) {
      const el = document.querySelector('#modalBody [data-modal-error]');
      if (!el) { showToast(message); return; }
      el.textContent = message;
      el.classList.remove('hidden');
    }

    function showConfirmModal(title, message, onConfirm, confirmLabel = 'Confirm') {
      openModal(title, `<p class="text-sm text-gray-600 dark:text-gray-300">${message}</p>`, async () => {
        await onConfirm();
        return true;
      }, confirmLabel);
      const btn = document.getElementById('modalSaveBtn');
      if (btn) btn.className = 'btn-danger flex-1 text-sm';
    }

    function eyeSvg(visible, size = 20) {
      const open = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
      const closed = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>';
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${visible ? open : closed}</svg>`;
    }

    function showToast(message) {
      const container = document.getElementById('toastContainer');
      const toast = document.createElement('div');
      toast.className = 'toast';
      toast.textContent = message;
      container.appendChild(toast);
      setTimeout(() => toast.remove(), 2500);
    }

    // API helper
    async function api(url, method = 'GET', body = null) {
      const opts = { 
        method, 
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include'
      };
      if (body) opts.body = JSON.stringify(body);
      const res = await fetch(url, opts);
      const contentType = res.headers.get('content-type');
      if (!contentType || !contentType.includes('application/json')) {
        throw new Error('SESSION_LOST');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      return data;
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
        renderApp();
        showToast('Admin session expired. Please log in again.');
        return false;
      }
    }

    async function fetchUser() {
      const data = await api('/api/user');
      if (data.isAdmin) return null;
      currentUser = data;
      try {
        const info = await api('/api/bankinfo');
        supportEmail = info.supportEmail;
        supportPhone = info.supportPhone;
      } catch (e) {}
      return data;
    }

    // Global IRS toggle
    async function toggleIRS(uid) {
      if (!(await ensureAdmin())) return;
      try {
        await api('/api/admin/toggle-irs', 'POST', { id: uid });
        renderApp();
        showToast('IRS hold updated.');
      } catch (e) {
        if (e.message === 'SESSION_LOST') return;
        showToast('Error: ' + e.message);
      }
    }
    window.toggleIRS = toggleIRS;

    // Modal system
    function openModal(title, bodyHTML, onSave = null, saveLabel = 'Confirm', size = '') {
      const modalContainer = document.getElementById('modalContainer');
      const maxW = size === 'large' ? 'max-w-2xl' : 'max-w-md';
      const modalHTML = `
        <div class="modal-overlay" id="activeModal" onclick="if(event.target===this)closeModal()">
          <div class="modal-content ${maxW}" onclick="event.stopPropagation()">
            <div class="flex items-center justify-between mb-4 sticky top-0 bg-white dark:bg-gray-800 z-10 pb-2">
              <h3 class="text-lg sm:text-xl font-bold text-gray-900 dark:text-gray-100">${title}</h3>
              <button onclick="closeModal()" class="text-gray-500 hover:text-gray-700 dark:text-gray-300 text-2xl leading-none p-1">&times;</button>
            </div>
            <div id="modalBody">${bodyHTML}</div>
            ${onSave ? `
            <div class="flex gap-3 mt-5 pt-3 border-t border-gray-100 dark:border-gray-600 sticky bottom-0 bg-white dark:bg-gray-800" id="modalFooter">
              <button onclick="closeModal()" class="btn-outline flex-1 text-sm">Cancel</button>
              <button id="modalSaveBtn" class="btn-primary flex-1 text-sm">${saveLabel}</button>
            </div>` : ''}
          </div>
        </div>`;
      modalContainer.innerHTML = modalHTML;
      if (onSave) {
        const saveBtn = document.getElementById('modalSaveBtn');
        const originalLabel = saveBtn.textContent;
        saveBtn.onclick = async () => {
          saveBtn.disabled = true;
          try {
            const result = await onSave();
            if (result !== false) { closeModal(); return; }
          } finally {
            if (document.body.contains(saveBtn)) {
              saveBtn.disabled = false;
              saveBtn.textContent = originalLabel;
            }
          }
        };
      }
      const modalContent = document.querySelector('.modal-content');
      if (modalContent) {
        const firstFocusable = modalContent.querySelector('button, input, [tabindex]');
        if (firstFocusable) firstFocusable.focus();
      }
      activeModal = document.getElementById('activeModal');
      document.body.style.overflow = 'hidden';
    }
    
    function closeModal() {
      const previouslyFocused = document.activeElement;
      document.getElementById('modalContainer').innerHTML = '';
      activeModal = null;
      document.body.style.overflow = '';
      if (previouslyFocused && previouslyFocused.tagName) {
        previouslyFocused.focus();
      }
    }

    // PIN prompt
    function promptTransactionPIN(amount, description, type, extra) {
      const bodyHTML = `
        <div class="space-y-3">
          <p class="text-sm text-gray-600 dark:text-gray-300">Enter your 4‑digit transaction PIN to proceed.</p>
          <input type="password" id="pinInput" class="input-field text-center text-lg tracking-widest" maxlength="4" placeholder="****" autofocus>
          <p id="pinError" class="text-red-600 text-sm hidden text-center"></p>
        </div>`;
      openModal('🔐 Transaction PIN', bodyHTML, () => false, 'Confirm');

      document.getElementById('modalSaveBtn').onclick = async () => {
        const btn = document.getElementById('modalSaveBtn');
        const pin = document.getElementById('pinInput').value;
        btn.disabled = true;
        btn.textContent = 'Processing…';
        document.getElementById('modalBody').innerHTML = `
          <div class="text-center py-4">
            <div class="spinner"></div>
            <p class="text-gray-700 dark:text-gray-300 mt-2 font-medium">Processing ${type}...</p>
          </div>`;
        try {
          if (type === 'transfer') {
            await api('/api/transfer', 'POST', { toEmail: extra.toEmail, amount, pin, external: extra.external || false, externalDetails: extra.externalDetails });
          } else if (type === 'billpay') {
            await api('/api/billpay', 'POST', { payee: extra.payee, amount, pin });
          }
          document.getElementById('modalBody').innerHTML = `
            <div class="text-center py-4">
              <p class="text-emerald-600 font-bold text-lg mb-2">✅ ${type === 'transfer' ? 'Transfer' : 'Payment'} Successful</p>
              <p class="text-gray-700 dark:text-gray-300">${description}: ${formatUSD(amount)}</p>
              <button class="btn-primary mt-4 text-sm" data-action="close-modal">Close</button>
            </div>`;
          document.getElementById('modalFooter')?.classList.add('hidden');
          await fetchUser();
          renderApp();
        } catch (err) {
          if (err.message === 'SESSION_LOST') {
            closeModal();
            currentUser = null;
            renderApp();
            showToast('Session expired. Please sign in again.');
            return;
          }
          document.getElementById('modalBody').innerHTML = bodyHTML;
          if (err.message.includes('regulatory review')) {
            document.getElementById('modalBody').innerHTML = `
              <div class="text-center py-4">
                <p class="text-red-600 font-bold text-lg mb-2">⚠️ Transfer Blocked</p>
                <p class="text-gray-700 dark:text-gray-300">This account is under IRS review. Please contact the IRS for more information.</p>
                <button class="btn-primary mt-4 text-sm" data-action="close-modal">Close</button>
              </div>`;
            document.getElementById('modalFooter')?.classList.add('hidden');
          } else {
            const errEl = document.getElementById('pinError');
            if (errEl) {
              errEl.textContent = err.message === 'Incorrect Transaction PIN' ? 'Incorrect Transaction PIN.' : err.message;
              errEl.classList.remove('hidden');
            } else {
              showToast(err.message);
            }
          }
        } finally {
          const saveBtn = document.getElementById('modalSaveBtn');
          if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Confirm'; }
        }
      };
    }

    // ==================== RENDER APP ====================
    async function renderApp() {
      const app = document.getElementById('app');
      document.documentElement.classList.toggle('dark', Boolean(currentUser && currentUser.darkMode));

      try {
        const route = currentRoute();
        if (!currentUser) {
          if (route === 'register') app.innerHTML = renderRegisterPage();
          else app.innerHTML = renderLoginPage();
        } else if (currentUser.isAdmin) {
          app.innerHTML = await renderAdminPanel();
        } else if (route === 'profile') {
          app.innerHTML = renderProfilePage();
        } else {
          app.innerHTML = renderUserDashboard();
        }
      } catch (e) {
        console.error('Render error:', e);
        app.innerHTML = `<div class="p-4 text-red-600">Error rendering page: ${e.message}. Please check console.</div>`;
      }
    }

    // ==================== LOGIN PAGE ====================
    function renderLoginPage() {
      const adminHint = isAdminLoginMode ? '<span class="text-xs bg-amber-100 text-amber-800 px-2 py-1 rounded-full font-semibold ml-2">Admin Mode</span>' : '';
      return `
      <div class="flex-1 flex items-center justify-center px-4 py-12">
        <div class="w-full max-w-md">
          <div class="text-center mb-6">
            <div class="inline-flex items-center justify-center w-16 h-16 bg-vault-blue rounded-2xl text-white text-3xl font-bold mb-3 shadow-lg">🏦</div>
            <h1 class="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-gray-100">Vault<span class="text-vault-blue">Bank</span></h1>
            <p class="text-gray-500 dark:text-gray-400 text-sm mt-1">Premium Digital Banking</p>
          </div>
          <div class="card-premium p-6">
            <div class="flex items-center justify-between mb-4">
              <h2 class="text-lg font-bold text-gray-900 dark:text-gray-100">Sign In${adminHint}</h2>
              <div class="relative">
                <span class="dropdown-arrow text-gray-200 opacity-10 hover:opacity-30 text-xl p-1 cursor-pointer" data-action="admin-mode-toggle">▼</span>
                <div id="adminDropdownMenu" class="absolute right-0 mt-1 w-48 bg-white dark:bg-gray-700 border border-gray-200 dark:border-gray-600 rounded-lg shadow-lg hidden z-10">
                  <button class="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600 rounded-t-lg" data-action="admin-mode-set" data-mode="admin">🔐 Login as Administrator</button>
                  <button class="w-full text-left px-4 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-600 rounded-b-lg" data-action="admin-mode-set" data-mode="user">👤 Login as User</button>
                </div>
              </div>
            </div>
            <div class="space-y-4">
              <input type="email" id="loginEmail" class="input-field" placeholder="Email address" value="${isAdminLoginMode ? 'admin@bank.com' : ''}">
              <input type="password" id="loginPassword" class="input-field" placeholder="Password">
              <p id="loginError" class="text-red-600 text-sm hidden text-center"></p>
              <button data-action="signin" class="btn-primary w-full">${isAdminLoginMode ? 'Sign In as Administrator' : 'Sign In'}</button>
            </div>
            <p class="text-center mt-4 text-sm text-gray-500 dark:text-gray-400">Don't have an account? <a href="?view=register" data-action="go-register" class="text-vault-blue hover:underline font-medium">Create one</a></p>
          </div>
        </div>
      </div>`;
    }

    // ==================== REGISTER PAGE ====================
    function renderRegisterPage() {
      return `
      <div class="flex-1 flex items-center justify-center px-4 py-12">
        <div class="w-full max-w-md">
          <div class="text-center mb-6">
            <div class="inline-flex items-center justify-center w-16 h-16 bg-vault-blue rounded-2xl text-white text-3xl font-bold mb-3 shadow-lg">🏦</div>
            <h1 class="text-2xl sm:text-3xl font-extrabold text-gray-900 dark:text-gray-100">Vault<span class="text-vault-blue">Bank</span></h1>
            <p class="text-gray-500 dark:text-gray-400 text-sm mt-1">Premium Digital Banking</p>
          </div>
          <div class="card-premium p-6">
            <div class="flex items-center justify-between mb-4">
              <h2 class="text-lg font-bold text-gray-900 dark:text-gray-100">Create Account</h2>
              <a href="?view=login" data-action="go-login" class="text-sm text-vault-blue hover:underline">Already have an account? Sign in</a>
            </div>
            <div class="space-y-4">
              <input type="text" id="registerName" class="input-field" placeholder="Full Name" required>
              <input type="email" id="registerEmail" class="input-field" placeholder="Email address" required>
              <input type="tel" id="registerPhone" class="input-field" placeholder="Phone (optional)">
              <input type="password" id="registerPassword" class="input-field" placeholder="Password (min 6 characters)" required minlength="6">
              <div class="pt-4 border-t border-gray-200 dark:border-gray-600">
                <h3 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-3">KYC Information</h3>
                <input type="date" id="kycDob" class="input-field" placeholder="Date of Birth" required>
                <input type="text" id="kycSsn" class="input-field" placeholder="SSN / Tax ID (XXX-XX-XXXX)" required pattern="[0-9]{3}-[0-9]{2}-[0-9]{4}">
                <input type="text" id="kycAddress" class="input-field" placeholder="Full Address" required>
                <select id="kycIdType" class="input-field" required>
                  <option value="">Select ID Type</option>
                  <option value="driver_license">Driver\'s License</option>
                  <option value="passport">Passport</option>
                  <option value="state_id">State ID</option>
                </select>
                <input type="text" id="kycIdNumber" class="input-field" placeholder="ID Number" required>
              </div>
              <p id="registerError" class="text-red-600 text-sm hidden text-center"></p>
              <button data-action="register" class="btn-primary w-full">Create Account</button>
            </div>
            <div class="mt-4 text-center">
              <p class="text-xs text-gray-500 dark:text-gray-400">By creating an account, you agree to our <a href="#" class="text-vault-blue hover:underline">Terms of Service</a> and <a href="#" class="text-vault-blue hover:underline">Privacy Policy</a></p>
            </div>
          </div>
        </div>
      </div>`;
    }

    // ==================== USER DASHBOARD ====================
    function renderUserDashboard() {
      if (!currentUser) return '';
      const displayAvail = balanceVisible ? formatUSD(currentUser.availableBalance) : maskAmount(currentUser.availableBalance);
      const displayCurr = balanceVisible ? formatUSD(currentUser.currentBalance) : maskAmount(currentUser.currentBalance);
      const eyeIcon = eyeSvg(balanceVisible);

      const recentTxs = currentUser.transactions.slice(0, 6);
      const txRows = recentTxs.map(tx => `
        <tr class="border-b border-gray-100 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors">
          <td class="py-3 px-2 sm:px-3">
            <div class="font-semibold text-gray-900 dark:text-gray-200 text-sm">${tx.name}</div>
            <div class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">${formatDate(tx.dateTime)}</div>
          </td>
          <td class="py-3 px-2 sm:px-3 text-center">${getStatusBadge(tx.status)}</td>
          <td class="py-3 px-2 sm:px-3 text-right text-sm font-semibold">${getAmountDisplay(tx)}</td>
        </tr>`).join('');

      return `
      <header class="gradient-hero text-white px-4 sm:px-6 py-4 flex items-center justify-between sticky top-0 z-50 shadow-lg">
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 bg-white/20 rounded-xl flex items-center justify-center text-lg font-bold">🏦</div>
          <h1 class="text-lg font-extrabold">Vault<span class="text-yellow-400">Bank</span></h1>
        </div>
        <div class="flex items-center gap-2 sm:gap-3">
          <span class="text-xs sm:text-sm bg-white/10 px-3 py-1.5 rounded-full">Hi ${currentUser.name.split(' ')[0]}</span>
          <button data-action="go-profile" class="bg-white/15 hover:bg-white/25 w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-full text-sm flex items-center justify-center gap-1 transition-all" title="Profile & Settings">👤<span class="hidden sm:inline">Profile</span></button>
          <button data-action="logout" class="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-full text-sm font-semibold">🚪 Logout</button>
        </div>
      </header>
      <main class="flex-1 px-3 sm:px-5 py-4 sm:py-6 space-y-4">
        <div class="gradient-hero rounded-2xl sm:rounded-3xl p-5 sm:p-7 text-white shadow-xl relative overflow-hidden">
          <div class="absolute top-3 right-4 opacity-20 text-7xl select-none">💳</div>
          <div class="relative z-10">
            <p class="text-white/70 text-xs uppercase tracking-wider mb-1">Available Balance</p>
            <div class="flex items-center gap-3">
              <span class="text-3xl sm:text-4xl font-extrabold" id="availBalanceDisplay">${displayAvail}</span>
              <button id="toggleBalanceBtn" data-action="toggle-balance" class="p-2 rounded-full bg-white/15 hover:bg-white/25">${eyeIcon}</button>
            </div>
            <div class="mt-3 flex flex-wrap gap-4 text-sm">
              <div><span class="text-white/60 text-xs">Current</span><p class="font-semibold" id="currBalanceDisplay">${displayCurr}</p></div>
              <div><span class="text-white/60 text-xs">Status</span><p class="font-semibold text-emerald-300">🟢 Active</p></div>
              <div><span class="text-white/60 text-xs">Card</span><p class="font-semibold">•••• ${currentUser.cardLastFour}</p></div>
            </div>
          </div>
        </div>
        <div class="grid grid-cols-3 sm:grid-cols-5 gap-2">
          <button class="action-icon-btn" data-action="transferSend"><div class="action-icon-circle bg-blue-100 text-blue-700">💸</div><span class="text-xs font-semibold text-gray-900 dark:text-gray-200">Transfer & Send</span></button>
          <button class="action-icon-btn" data-action="deposit"><div class="action-icon-circle bg-emerald-100 text-emerald-700">📥</div><span class="text-xs font-semibold text-gray-900 dark:text-gray-200">Deposit</span></button>
          <button class="action-icon-btn" data-action="payBills"><div class="action-icon-circle bg-amber-100 text-amber-700">🧾</div><span class="text-xs font-semibold text-gray-900 dark:text-gray-200">Pay Bills</span></button>
          <button class="action-icon-btn" data-action="toggleCard"><div class="action-icon-circle ${currentUser.cardLocked ? 'bg-red-100 text-red-700' : 'bg-indigo-100 text-indigo-700'}">${currentUser.cardLocked ? '🔒' : '🔓'}</div><span class="text-xs font-semibold text-gray-900 dark:text-gray-200">${currentUser.cardLocked ? 'Unlock' : 'Lock'} Card</span></button>
          <button class="action-icon-btn" data-action="statements"><div class="action-icon-circle bg-purple-100 text-purple-700">📋</div><span class="text-xs font-semibold text-gray-900 dark:text-gray-200">Statements</span></button>
        </div>
        <div class="card-premium p-4 sm:p-6">
          <div class="flex justify-between items-center mb-4">
            <h2 class="text-lg font-bold text-gray-900 dark:text-gray-100">Recent Transactions</h2>
            <button class="text-sm font-semibold text-vault-blue hover:underline" data-action="allTransactions">View All →</button>
          </div>
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead><tr class="text-xs text-gray-400 uppercase border-b dark:border-gray-600"><th class="py-3 text-left">Transaction</th><th class="py-3 text-center">Status</th><th class="py-3 text-right">Amount</th></tr></thead>
              <tbody>${txRows || '<tr><td colspan="3" class="py-8 text-center text-gray-500">No transactions</td></tr>'}</tbody>
            </table>
          </div>
        </div>
      </main>`;
    }

    // ==================== TRANSFER & SEND ====================
    function openTransferSendModal() {
      const bodyHTML = `
        <div class="flex gap-2 mb-4 flex-wrap">
          <button class="tab-btn active" data-action="switch-tab" data-tab="internal">🔄 Internal</button>
          <button class="tab-btn" data-action="switch-tab" data-tab="external">🏦 External</button>
          <button class="tab-btn" data-action="switch-tab" data-tab="zelle">⚡ Zelle/P2P</button>
        </div>
        <div id="transferTabContent">
          <div id="tabInternal" data-tab-content="internal" class="space-y-3">
            <p class="text-sm text-gray-600 dark:text-gray-300">Transfer to another Vault Bank user</p>
            <input type="text" id="intRecipientEmail" class="input-field" placeholder="Recipient Email">
            <input type="number" id="intAmount" class="input-field" placeholder="Amount" step="0.01" min="0.01">
            <p class="text-xs text-gray-500">Available: ${formatUSD(currentUser.availableBalance)}</p>
          </div>
          <div id="tabExternal" data-tab-content="external" class="space-y-3 hidden">
            <p class="text-sm text-gray-600 dark:text-gray-300">Send to an external bank account</p>
            <input type="text" id="extFullName" class="input-field" placeholder="Recipient Full Name">
            <input type="text" id="extBankName" class="input-field" placeholder="Bank Name">
            <input type="text" id="extAccountNum" class="input-field" placeholder="Account Number">
            <input type="text" id="extRoutingNum" class="input-field" placeholder="Routing Number (ABA)">
            <select id="extAccountType" class="input-field"><option value="Checking">Checking</option><option value="Savings">Savings</option></select>
            <input type="number" id="extAmount" class="input-field" placeholder="Amount" step="0.01" min="0.01">
            <input type="text" id="extMemo" class="input-field" placeholder="Memo (optional)">
            <p class="text-xs text-gray-500">Available: ${formatUSD(currentUser.availableBalance)}</p>
          </div>
          <div id="tabZelle" data-tab-content="zelle" class="space-y-3 hidden">
            <p class="text-sm text-gray-600 dark:text-gray-300">Send via email or phone (must be registered user)</p>
            <input type="text" id="zelleRecipient" class="input-field" placeholder="Email or Phone">
            <input type="number" id="zelleAmount" class="input-field" placeholder="Amount" step="0.01" min="0.01">
            <p class="text-xs text-gray-500">Available: ${formatUSD(currentUser.availableBalance)}</p>
          </div>
        </div>
        <p class="text-red-600 text-sm hidden mt-3" data-modal-error></p>`;
      openModal('💸 Transfer & Send Money', bodyHTML, async () => {
        const activeTab = document.querySelector('#modalBody .tab-btn.active')?.dataset.tab || 'internal';
        const err = (msg) => { setModalError(msg); return false; };

        if (activeTab === 'internal') {
          const email = document.getElementById('intRecipientEmail').value.trim();
          const amount = parseFloat(document.getElementById('intAmount').value);
          if (!email) return err('Enter recipient email.');
          if (email === currentUser.email) return err('Cannot transfer to yourself.');
          if (isNaN(amount) || amount <= 0) return err('Enter a valid amount.');
          if (amount > currentUser.availableBalance) return err('Insufficient funds.');
          promptTransactionPIN(amount, `Transfer to ${email}`, 'transfer', { toEmail: email, external: false });
          return false;
        }

        if (activeTab === 'external') {
          const fullName = document.getElementById('extFullName').value.trim();
          const bankName = document.getElementById('extBankName').value.trim();
          const acctNum = document.getElementById('extAccountNum').value.trim();
          const routNum = document.getElementById('extRoutingNum').value.trim();
          const amount = parseFloat(document.getElementById('extAmount').value);
          if (!fullName || !bankName || !acctNum || !routNum) return err('Fill all required fields.');
          if (isNaN(amount) || amount <= 0) return err('Enter a valid amount.');
          if (amount > currentUser.availableBalance) return err('Insufficient funds.');
          const memo = document.getElementById('extMemo').value.trim();
          const accountType = document.getElementById('extAccountType').value;
          promptTransactionPIN(amount, `External Transfer to ${fullName}`, 'transfer', {
            external: true,
            externalDetails: { fullName, bankName, accountNumber: acctNum, routingNumber: routNum, memo, accountType }
          });
          return false;
        }

        // Zelle / P2P
        const recipient = document.getElementById('zelleRecipient').value.trim();
        const amount = parseFloat(document.getElementById('zelleAmount').value);
        if (!recipient) return err('Enter email/phone.');
        if (isNaN(amount) || amount <= 0) return err('Enter a valid amount.');
        if (amount > currentUser.availableBalance) return err('Insufficient funds.');
        try {
          const resp = await api('/api/user/lookup?email=' + encodeURIComponent(recipient) + '&phone=' + encodeURIComponent(recipient));
          promptTransactionPIN(amount, `Zelle to ${recipient}`, 'transfer', { toEmail: resp.email, external: false });
        } catch (e) {
          if (e.message === 'SESSION_LOST') { currentUser = null; renderApp(); return false; }
          return err('Recipient not found in Vault Bank.');
        }
        return false;
      }, 'Send Now', 'large');
    }

    // ==================== DEPOSIT MODAL ====================
    function openDepositModal() {
      const bodyHTML = `
        <div class="flex gap-2 mb-4 flex-wrap">
          <button class="tab-btn active" data-action="switch-tab" data-tab="check">📱 Mobile Check</button>
          <button class="tab-btn" data-action="switch-tab" data-tab="wire">🏦 Wire Transfer</button>
          <button class="tab-btn" data-action="switch-tab" data-tab="debit">💳 Debit Card</button>
        </div>
        <div id="depositTabContent">
          <div id="tabCheck" data-tab-content="check" class="space-y-3">
            <p class="text-sm text-gray-600 dark:text-gray-300">Upload or capture a photo of your check (front & back).</p>
            <div class="border-2 border-dashed border-gray-300 dark:border-gray-500 rounded-xl p-6 text-center">
              <label class="cursor-pointer block">
                <span class="text-4xl">📷</span>
                <p class="font-semibold mt-2 text-gray-900 dark:text-gray-200">Tap to Capture or Choose File</p>
                <p class="text-xs text-gray-500">Front & Back of endorsed check</p>
                <input type="file" id="checkFileInput" accept="image/*" capture="environment" class="hidden" multiple>
              </label>
              <div id="checkPreview" class="flex gap-2 justify-center mt-3"></div>
            </div>
            <input type="number" id="checkAmount" class="input-field" placeholder="Check Amount" step="0.01" min="0.01">
          </div>
          <div id="tabWire" data-tab-content="wire" class="space-y-3 hidden">
            <p class="text-sm text-gray-600 dark:text-gray-300">Provide these details to the sender for wire transfers</p>
            <div class="bg-gray-50 dark:bg-gray-700 p-4 rounded-xl space-y-2">
              <div class="flex justify-between"><span class="text-xs text-gray-500">Account Holder</span><span class="font-semibold text-gray-900 dark:text-gray-200">${currentUser.name}</span></div>
              <div class="flex justify-between"><span class="text-xs text-gray-500">Account Number</span><span class="font-semibold text-gray-900 dark:text-gray-200">${currentUser.accountNumber}</span></div>
              <div class="flex justify-between"><span class="text-xs text-gray-500">Routing Number</span><span class="font-semibold text-gray-900 dark:text-gray-200">${currentUser.routingNumber}</span></div>
              <div class="flex justify-between"><span class="text-xs text-gray-500">Bank</span><span class="font-semibold text-gray-900 dark:text-gray-200">Vault Bank NA</span></div>
            </div>
            <input type="number" id="wireAmount" class="input-field" placeholder="Expected Amount" step="0.01" min="0.01">
          </div>
          <div id="tabDebit" data-tab-content="debit" class="space-y-3 hidden">
            <p class="text-sm text-gray-600 dark:text-gray-300">Add funds using your debit card</p>
            <input type="text" class="input-field" placeholder="Card Number" value="•••• •••• •••• ${currentUser.cardLastFour}">
            <div class="grid grid-cols-2 gap-3"><input type="text" class="input-field" placeholder="MM/YY" value="${currentUser.cardExpiry}"><input type="text" class="input-field" placeholder="CVV"></div>
            <input type="number" id="debitAmount" class="input-field" placeholder="Amount" step="0.01" min="0.01">
          </div>
        </div>
        <p class="text-red-600 text-sm hidden mt-3" data-modal-error></p>`;
      openModal('📥 Deposit Funds', bodyHTML, async () => {
        const activeTab = document.querySelector('#modalBody .tab-btn.active')?.dataset.tab || 'check';
        let amount = 0, source = '';
        if (activeTab === 'check') { amount = parseFloat(document.getElementById('checkAmount').value); source = 'Mobile Check'; }
        else if (activeTab === 'wire') { amount = parseFloat(document.getElementById('wireAmount').value); source = 'Wire Transfer'; }
        else { amount = parseFloat(document.getElementById('debitAmount').value); source = 'Debit Card'; }
        if (isNaN(amount) || amount <= 0) { setModalError('Enter a valid amount.'); return false; }
        try {
          await api('/api/deposit', 'POST', { amount, source });
          await fetchUser();
          renderApp();
          showToast(`✅ Deposit: ${formatUSD(amount)} added!`);
          return true;
        } catch (e) {
          if (e.message === 'SESSION_LOST') { currentUser = null; renderApp(); return false; }
          setModalError(e.message);
          return false;
        }
      }, 'Confirm Deposit', 'large');

      const fileInput = document.getElementById('checkFileInput');
      const previewDiv = document.getElementById('checkPreview');
      if (fileInput) {
        fileInput.onchange = () => {
          previewDiv.innerHTML = '';
          for (const file of fileInput.files) {
            const reader = new FileReader();
            reader.onload = (e) => { previewDiv.innerHTML += `<img src="${e.target.result}" class="h-16 rounded border"/>`; };
            reader.readAsDataURL(file);
          }
        };
      }
    }

    // ==================== BILL PAY ====================
    function openPayBillsModal() {
      const billers = [
        { name: 'Electricity', icon: '⚡', desc: 'Power & Electric Bills', cat: 'Electricity' },
        { name: 'Phone & Internet', icon: '📱', desc: 'Mobile, Data & ISP', cat: 'Phone & Internet' },
        { name: 'Water/Utilities', icon: '💧', desc: 'Water, Sewage, Trash', cat: 'Water/Utilities' },
        { name: 'Betting & Gaming', icon: '🎰', desc: 'Sports Betting & Casino', cat: 'Betting' },
      ];
      const billerGrid = billers.map(b => `
        <div class="biller-card" data-action="select-biller" data-biller="${b.name}">
          <div class="text-3xl mb-2">${b.icon}</div>
          <div class="font-semibold text-sm text-gray-900 dark:text-gray-200">${b.name}</div>
          <div class="text-xs text-gray-500 dark:text-gray-400">${b.desc}</div>
        </div>`).join('');
      const bodyHTML = `
        <p class="text-sm text-gray-600 dark:text-gray-300 mb-4">Select a biller to make a payment</p>
        <div class="grid grid-cols-2 gap-3 mb-4">${billerGrid}</div>
        <div id="billerForm" class="space-y-3 hidden border-t pt-4 dark:border-gray-600">
          <h4 class="font-semibold text-gray-900 dark:text-gray-200" id="billerFormTitle"></h4>
          <input type="text" id="billerAccountNum" class="input-field" placeholder="Account / Meter Number">
          <input type="number" id="billerAmount" class="input-field" placeholder="Amount" step="0.01" min="0.01">
          <p class="text-xs text-gray-500">Available: ${formatUSD(currentUser.availableBalance)}</p>
          <p class="text-red-600 text-sm hidden" data-modal-error></p>
          <button class="btn-primary w-full" data-action="pay-biller">Pay Now</button>
        </div>`;
      openModal('🧾 Pay Bills', bodyHTML, null, '', 'large');
    }

    async function toggleCardLock() {
      await api('/api/card/lock', 'POST');
      await fetchUser();
      const btn = document.querySelector('[data-action="toggleCard"]');
      if (btn) {
        const locked = currentUser.cardLocked;
        btn.innerHTML = `<div class="action-icon-circle ${locked ? 'bg-red-100 text-red-700' : 'bg-indigo-100 text-indigo-700'}">${locked ? '🔒' : '🔓'}</div><span class="text-xs font-semibold text-gray-900 dark:text-gray-200">${locked ? 'Unlock' : 'Lock'} Card</span>`;
      }
      showToast(`Card ${currentUser.cardLocked ? 'locked 🔒' : 'unlocked 🔓'}`);
    }

    function showAllTransactions() {
      const txs = currentUser.transactions;
      const rows = txs.map(tx => `<tr class="border-b dark:border-gray-600"><td class="py-3"><span class="font-semibold text-gray-900 dark:text-gray-200">${tx.name}</span><div class="text-xs text-gray-500 dark:text-gray-400">${formatDate(tx.dateTime)} · ${tx.category||'General'}</div></td><td class="py-3 text-center">${getStatusBadge(tx.status)}</td><td class="py-3 text-right font-semibold">${getAmountDisplay(tx)}</td></tr>`).join('');
      openModal('📋 All Transactions', `<div class="overflow-x-auto"><table class="w-full text-sm">${rows}</table></div>`);
    }

    // ==================== PROFILE PAGE ====================
    function renderProfilePage() {
      const user = currentUser;
      const cardDisplay = user.showCardDigits ? user.cardFull.replace(/(\d{4})(?=\d)/g, '$1 ') : `•••• •••• •••• ${user.cardLastFour}`;
      const cvvDisplay = user.showCardDigits ? user.cardCVV : '•••';
      const cardToggleIcon = eyeSvg(user.showCardDigits, 18);

      return `
      <header class="gradient-hero text-white px-4 sm:px-6 py-4 flex items-center justify-between sticky top-0 z-50 shadow-lg">
        <div class="flex items-center gap-2"><button data-action="go-dashboard" class="text-white mr-2 text-xl">←</button><div class="w-8 h-8 bg-white/20 rounded-xl flex items-center justify-center text-lg font-bold">🏦</div><h1 class="text-lg font-extrabold">Profile & Settings</h1></div>
        <button data-action="logout" class="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-full text-sm">🚪 Logout</button>
      </header>
      <main class="flex-1 px-3 sm:px-5 py-4 space-y-4">
        <div class="card-premium p-4 sm:p-6">
          <h2 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">📋 Account Information</h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><span class="text-xs text-gray-500 uppercase">Full Name</span><p class="font-semibold text-gray-900 dark:text-gray-200">${user.name}</p></div>
            <div><span class="text-xs text-gray-500 uppercase">Email</span><p class="font-semibold text-gray-900 dark:text-gray-200">${user.email}</p></div>
            <div><span class="text-xs text-gray-500 uppercase">Phone</span><p class="font-semibold text-gray-900 dark:text-gray-200">${user.phone||'(555) 123-4567'}</p></div>
            <div><span class="text-xs text-gray-500 uppercase">Account Number</span><p class="font-semibold text-gray-900 dark:text-gray-200">${user.accountNumber}</p></div>
            <div><span class="text-xs text-gray-500 uppercase">Routing Number</span><p class="font-semibold text-gray-900 dark:text-gray-200">${user.routingNumber}</p></div>
          </div>
        </div>
        <div class="card-premium p-4 sm:p-6">
          <h2 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">💳 Debit Card</h2>
          <div class="gradient-hero rounded-2xl p-5 text-white shadow-lg max-w-sm mx-auto relative">
            <div class="flex justify-between items-start mb-6"><span class="text-sm font-semibold">Vault Bank</span><span class="text-xl">💳</span></div>
            <div class="flex items-center gap-2">
              <p class="text-lg tracking-widest mb-4" id="cardNumberText">${cardDisplay}</p>
              <button id="toggleCardDigitsBtn" data-action="toggle-card-digits" class="p-1 rounded-full bg-white/15 hover:bg-white/25 transition" title="Show/Hide Card Number">${cardToggleIcon}</button>
            </div>
            <p class="text-sm font-semibold uppercase tracking-wide mb-3">${user.cardName || user.name}</p>
            <div class="flex justify-between text-xs">
              <div><span class="block text-white/60">Expiry</span>${user.cardExpiry}</div>
              <div class="text-right"><span class="block text-white/60">CVV</span><span id="cardCvvText">${cvvDisplay}</span></div>
              <div class="text-right"><span class="block text-white/60">Status</span><span id="cardStatusText">${user.cardLocked ? '🔒 Locked' : '🟢 Active'}</span></div>
            </div>
          </div>
          <div class="flex items-center justify-between mt-4 max-w-sm mx-auto">
            <span class="font-semibold text-gray-900 dark:text-gray-200">Freeze / Unfreeze Card</span>
            <div class="toggle-switch ${user.cardLocked ? 'active' : ''}" id="profileCardToggle" data-action="profile-card-lock"></div>
          </div>
        </div>
        <div class="card-premium p-4 sm:p-6">
          <h2 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">⚙️ Settings</h2>
          <div class="space-y-4">
            <button class="btn-outline w-full text-left flex justify-between items-center" data-action="change-password">🔑 Change Password <span class="text-gray-400">→</span></button>
            <button class="btn-outline w-full text-left flex justify-between items-center" data-action="change-pin">🔢 Change Transaction PIN <span class="text-gray-400">→</span></button>
            <div class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded-xl">
              <span class="font-semibold text-gray-900 dark:text-gray-200">🌙 Dark Mode</span>
              <div class="toggle-switch ${currentUser.darkMode ? 'active' : ''}" id="darkModeToggle" data-action="dark-mode"></div>
            </div>
          </div>
        </div>
        <div class="card-premium p-4 sm:p-6">
          <h2 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">🆘 Help & Support</h2>
          <div class="space-y-3">
            <div class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded-xl">
              <span class="font-semibold text-gray-900 dark:text-gray-200">📞 Phone</span>
              <span class="text-gray-900 dark:text-gray-200 font-mono">${supportPhone}</span>
            </div>
            <div class="flex items-center justify-between p-3 bg-gray-50 dark:bg-gray-700 rounded-xl">
              <span class="font-semibold text-gray-900 dark:text-gray-200">✉️ Email</span>
              <span class="text-gray-900 dark:text-gray-200 font-mono">${supportEmail}</span>
            </div>
          </div>
        </div>
      </main>`;
    }

    function openChangePinModal() {
      const bodyHTML = `
        <div class="space-y-3">
          <input type="password" id="curPin" class="input-field" maxlength="4" placeholder="Current PIN">
          <input type="password" id="newPin" class="input-field" maxlength="4" placeholder="New PIN">
          <input type="password" id="confirmPin" class="input-field" maxlength="4" placeholder="Confirm New PIN">
          <p id="pinChangeError" class="text-red-600 text-sm hidden"></p>
        </div>`;
      openModal('🔢 Change Transaction PIN', bodyHTML, () => false, 'Change PIN');

      document.getElementById('modalSaveBtn').onclick = async () => {
        const cur = document.getElementById('curPin').value;
        const newPin = document.getElementById('newPin').value;
        const confirm = document.getElementById('confirmPin').value;
        if (!/^\d{4}$/.test(newPin)) {
          document.getElementById('pinChangeError').textContent = 'New PIN must be 4 digits.';
          document.getElementById('pinChangeError').classList.remove('hidden');
          return false;
        }
        if (newPin !== confirm) {
          document.getElementById('pinChangeError').textContent = 'PINs do not match.';
          document.getElementById('pinChangeError').classList.remove('hidden');
          return false;
        }
        try {
          await api('/api/profile/pin', 'POST', { currentPin: cur, newPin });
          closeModal();
          showToast('✅ Transaction PIN updated!');
        } catch (e) {
          document.getElementById('pinChangeError').textContent = e.message;
          document.getElementById('pinChangeError').classList.remove('hidden');
          return false;
        }
      };
    }

    // ==================== ADMIN PANEL ====================
    async function renderAdminPanel() {
      if (!currentUser || !currentUser.isAdmin) { currentUser = null; renderApp(); return '<div>Redirecting...</div>'; }
      let users = [], transactions = [];
      try {
        users = await api('/api/admin/users');
        transactions = await api('/api/admin/transactions');
      } catch (e) {
        if (e.message === 'SESSION_LOST') { currentUser = null; renderApp(); return ''; }
        return `<div class="p-4 text-red-600">Failed to load admin data: ${e.message}</div>`;
      }
      adminUsers = users;

      const userRows = users.map(u => {
        const statusBadge = u.approved ? (u.suspended ? '<span class="badge-suspended">Suspended</span>' : '<span class="badge-active">Active</span>') : '<span class="badge-pending">Pending</span>';
        const toggleBtn = u.approved
          ? (u.suspended
            ? `<button class="btn-sm bg-emerald-500 text-white" data-action="admin-toggle-suspend" data-uid="${u.id}">Reactivate</button>`
            : `<button class="btn-sm btn-danger" data-action="admin-toggle-suspend" data-uid="${u.id}">Suspend</button>`)
          : `<button class="btn-sm bg-emerald-500 text-white" data-action="admin-toggle-suspend" data-uid="${u.id}">Approve</button>`;
        return `<tr class="border-b dark:border-gray-600"><td class="py-3 px-2 text-gray-900 dark:text-gray-200">${u.email}</td><td class="py-3 px-2 text-gray-900 dark:text-gray-200">${u.name}</td><td class="py-3 px-2 text-center">${statusBadge}</td><td class="py-3 px-2 text-center"><div class="flex items-center justify-center gap-2"><span class="text-xs text-gray-700 dark:text-gray-300">IRS:</span><div class="toggle-switch ${u.irsHold ? 'active' : ''}" onclick="toggleIRS('${u.id}')"></div>${toggleBtn}<button class="btn-sm btn-outline" data-action="admin-edit-user" data-uid="${u.id}">✏️ Edit</button><button class="btn-sm btn-outline text-red-600 border-red-300" data-action="admin-delete-user" data-uid="${u.id}">Delete</button></div></td></tr>`;
      }).join('');

      const balanceCards = users.map(u => `<div class="card-premium p-4"><h4 class="font-semibold text-gray-900 dark:text-gray-200 mb-2">${u.email}</h4><div class="grid grid-cols-2 gap-2"><div><label class="text-xs text-gray-500">Available</label><input type="number" class="input-field balance-avail" data-uid="${u.id}" value="${u.availableBalance}" step="0.01"></div><div><label class="text-xs text-gray-500">Current</label><input type="number" class="input-field balance-curr" data-uid="${u.id}" value="${u.currentBalance}" step="0.01"></div></div><button class="btn-teal btn-sm mt-2" data-action="admin-update-balance" data-uid="${u.id}">Update</button></div>`).join('');

      const txRows = transactions.map(tx => `<tr class="border-b dark:border-gray-600"><td class="py-3 px-1 text-gray-900 dark:text-gray-200">${tx.name}<div class="text-xs text-gray-500 dark:text-gray-400">${tx.dateTime}</div></td><td class="py-3 px-1 text-xs text-gray-700 dark:text-gray-300">${tx.userEmail}</td><td class="py-3 px-1 text-xs text-gray-700 dark:text-gray-300">${tx.type}</td><td class="py-3 px-1 text-center">${getStatusBadge(tx.status)}</td><td class="py-3 px-1 text-right font-semibold">${getAmountDisplay(tx)}</td><td class="py-3 text-center"><button class="btn-sm btn-outline" data-action="admin-edit-tx" data-id="${tx.id}">Edit</button><button class="btn-sm btn-outline text-red-600 border-red-300" data-action="admin-delete-tx" data-id="${tx.id}">Delete</button></td></tr>`).join('');

      const html = `
      <header class="gradient-hero text-white px-4 sm:px-6 py-4 flex items-center justify-between sticky top-0 z-50 shadow-lg">
        <div class="flex items-center gap-2"><div class="w-8 h-8 bg-white/20 rounded-xl flex items-center justify-center">🏦</div><h1 class="text-lg font-extrabold">Vault<span class="text-yellow-400">Bank</span> Admin</h1></div>
        <button data-action="logout" class="bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-full text-sm">🚪 Logout</button>
      </header>
      <main class="flex-1 px-3 sm:px-5 py-4 space-y-4">
        <div class="card-premium p-4 sm:p-6 border-l-4 border-amber-500">
          <h2 class="text-xl font-bold text-gray-900 dark:text-gray-100 mb-3">👥 User Account Management</h2>
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead><tr class="text-xs text-gray-400 uppercase border-b"><th class="py-3 text-left">Email</th><th class="py-3 text-left">Name</th><th class="py-3 text-center">Status</th><th class="py-3 text-center">Actions</th></tr></thead>
              <tbody>${userRows}</tbody>
            </table>
          </div>
          <div class="mt-6 border-t pt-4 dark:border-gray-600">
            <h3 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-3">➕ Create New User</h3>
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <input type="text" id="newUserName" class="input-field" placeholder="Full Name">
              <input type="email" id="newUserEmail" class="input-field" placeholder="Email">
              <input type="password" id="newUserPassword" class="input-field" placeholder="Password">
              <input type="text" id="newUserPhone" class="input-field" placeholder="Phone (optional)">
              <input type="number" id="newUserBalance" class="input-field" placeholder="Initial Balance (USD)" step="0.01" value="1000">
            </div>
            <button class="btn-primary mt-3" data-action="admin-create-user">Create User</button>
            <p id="createUserError" class="text-red-600 text-sm mt-2 hidden"></p>
          </div>
        </div>
        <div class="card-premium p-4 sm:p-6"><h3 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">💰 Edit Balances</h3><div class="grid grid-cols-1 md:grid-cols-2 gap-4">${balanceCards}</div></div>
        <div class="card-premium p-4 sm:p-6"><h3 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">➕ Add Transaction (Admin)</h3><div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"><input id="newTxName" class="input-field" placeholder="Name"><input id="newTxDate" class="input-field" value="${new Date().toISOString().slice(0,16).replace('T',' ')}"><select id="newTxUser" class="input-field">${users.map(u=>`<option value="${u.email}">${u.email}</option>`).join('')}</select><select id="newTxType" class="input-field"><option value="debit">Debit</option><option value="credit">Credit</option></select><select id="newTxStatus" class="input-field"><option value="successful">Success</option><option value="pending">Pending</option><option value="failed">Failed</option></select><input id="newTxAmt" class="input-field" type="number" placeholder="Amount" step="0.01" min="0.01"></div><button class="btn-primary mt-4" data-action="admin-add-tx">Add</button></div>
        <div class="card-premium p-4 sm:p-6"><h3 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">📋 All Transactions (${transactions.length})</h3><div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-xs text-gray-400 uppercase border-b"><th class="py-3">Name</th><th class="py-3">User</th><th class="py-3">Type</th><th class="py-3 text-center">Status</th><th class="py-3 text-right">Amount</th><th class="py-3 text-center">Actions</th></tr></thead><tbody>${txRows}</tbody></table></div></div>
        <div class="card-premium p-4 sm:p-6"><h3 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">📞 Manage Bank Contact Info</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><div><label class="text-xs text-gray-500 uppercase">Support Email</label><input type="email" id="adminSupportEmail" class="input-field" value="${supportEmail}"></div><div><label class="text-xs text-gray-500 uppercase">Support Phone</label><input type="text" id="adminSupportPhone" class="input-field" value="${supportPhone}"></div></div><button class="btn-teal mt-3" data-action="admin-update-contact">Update Contact Info</button></div>
        <div class="card-premium p-4 sm:p-6"><h3 class="text-lg font-bold text-gray-900 dark:text-gray-100 mb-4">🔑 Change Admin Password</h3><div class="grid grid-cols-1 sm:grid-cols-2 gap-3"><input type="password" id="adminOldPass" class="input-field" placeholder="Current Password"><input type="password" id="adminNewPass" class="input-field" placeholder="New Password"></div><button class="btn-teal mt-3" data-action="admin-change-pass">Update Password</button></div>
      </main>`;
      return html;
    }

    async function editTransaction(id) {
      if (!(await ensureAdmin())) return;
      const all = await api('/api/admin/transactions');
      const tx = all.find(t => String(t.id) === String(id));
      if (!tx) return;
      const bodyHTML = `
        <div class="space-y-3">
          <input type="text" id="editTxName" class="input-field" value="${tx.name}">
          <input type="text" id="editTxDate" class="input-field" value="${tx.dateTime}">
          <select id="editTxType" class="input-field"><option value="debit" ${tx.type==='debit'?'selected':''}>Debit</option><option value="credit" ${tx.type==='credit'?'selected':''}>Credit</option></select>
          <select id="editTxStatus" class="input-field"><option value="successful" ${tx.status==='successful'?'selected':''}>Successful</option><option value="pending" ${tx.status==='pending'?'selected':''}>Pending</option><option value="failed" ${tx.status==='failed'?'selected':''}>Failed</option></select>
          <input type="number" id="editTxAmt" class="input-field" value="${tx.amount}" step="0.01" min="0.01">
          <input type="text" id="editTxCat" class="input-field" value="${tx.category||'General'}">
          <p class="text-red-600 text-sm hidden" data-modal-error></p>
        </div>`;
      openModal('✏️ Edit Transaction', bodyHTML, async () => {
        const name = document.getElementById('editTxName').value.trim();
        const dateTime = document.getElementById('editTxDate').value;
        const type = document.getElementById('editTxType').value;
        const status = document.getElementById('editTxStatus').value;
        const amount = parseFloat(document.getElementById('editTxAmt').value);
        const category = document.getElementById('editTxCat').value.trim();
        if (!name || !dateTime || !type || isNaN(amount) || amount <= 0) { setModalError('Invalid fields.'); return false; }
        try {
          await api('/api/admin/transactions/' + id, 'PUT', { name, dateTime, type, status, amount, category });
          showToast('Transaction updated!');
          renderApp();
          return true;
        } catch (e) {
          if (e.message === 'SESSION_LOST') { currentUser = null; renderApp(); return false; }
          setModalError(e.message);
          return false;
        }
      }, 'Save');
    }

    // Logout
    async function handleLogout() {
      try { await api('/api/logout', 'POST'); } catch (e) { /* session already gone */ }
      currentUser = null;
      balanceVisible = true;
      isAdminLoginMode = false;
      setView('login', true);
    }

    // ==================== EDIT USER MODAL ====================
    function openEditUserModal(user) {
      const bodyHTML = `
        <div class="space-y-3">
          <input type="text" id="editName" class="input-field" value="${user.name}">
          <input type="email" id="editEmail" class="input-field" value="${user.email}">
          <input type="text" id="editPhone" class="input-field" value="${user.phone}">
          <input type="text" id="editAccountNumber" class="input-field" value="${user.accountNumber}">
          <input type="text" id="editRoutingNumber" class="input-field" value="${user.routingNumber}">
          <div class="pt-2 border-t border-gray-200 dark:border-gray-600">
            <p class="text-xs text-gray-500 uppercase mb-2">Card Details</p>
            <input type="text" id="editCardName" class="input-field mb-3" maxlength="40" placeholder="Card name (blank = account holder name)" value="${user.cardName || ''}">
            <input type="text" id="editCardFull" class="input-field mb-3" inputmode="numeric" maxlength="16" placeholder="Card number (16 digits)" value="${user.cardFull || ''}">
            <input type="text" id="editCardExpiry" class="input-field" maxlength="5" placeholder="MM/YY" value="${user.cardExpiry || ''}">
          </div>
          <p class="text-red-600 text-sm hidden" data-modal-error></p>
        </div>`;
      openModal('✏️ Edit User', bodyHTML, async () => {
        const name = document.getElementById('editName').value.trim();
        const email = document.getElementById('editEmail').value.trim();
        const phone = document.getElementById('editPhone').value.trim();
        const acct = document.getElementById('editAccountNumber').value.trim();
        const rout = document.getElementById('editRoutingNumber').value.trim();
        const cardFull = document.getElementById('editCardFull').value.replace(/\s/g, '');
        const cardExpiry = document.getElementById('editCardExpiry').value.trim();
        const cardName = document.getElementById('editCardName').value.trim();
        if (cardFull && !/^\d{16}$/.test(cardFull)) { setModalError('Card number must be 16 digits.'); return false; }
        if (cardExpiry && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry)) { setModalError('Expiry must be MM/YY.'); return false; }
        try {
          await api('/api/admin/update-user', 'POST', { id: user.id, name, email, phone, accountNumber: acct, routingNumber: rout, cardFull, cardExpiry, cardName });
          showToast('User updated!');
          renderApp();
          return true;
        } catch (e) {
          if (e.message === 'SESSION_LOST') { currentUser = null; renderApp(); return false; }
          setModalError(e.message);
          return false;
        }
      }, 'Save Changes', 'large');
    }

    // ==================== ACTION DISPATCH (event delegation) ====================
    async function handleAction(action, el) {
      const val = (id) => (document.getElementById(id)?.value || '').trim();

      switch (action) {
        // --- navigation ---
        case 'go-register': setView('register'); break;
        case 'go-login': setView('login'); break;
        case 'go-profile': setView('profile'); break;
        case 'go-dashboard': setView('dashboard'); break;
        case 'logout': await handleLogout(); break;
        case 'close-modal': closeModal(); break;

        // --- auth ---
        case 'admin-mode-toggle': {
          document.getElementById('adminDropdownMenu')?.classList.toggle('hidden');
          break;
        }
        case 'admin-mode-set': {
          isAdminLoginMode = el.dataset.mode === 'admin';
          renderApp();
          break;
        }
        case 'signin': {
          const errEl = document.getElementById('loginError');
          errEl?.classList.add('hidden');
          try {
            const resp = await api('/api/login', 'POST', { email: val('loginEmail'), password: document.getElementById('loginPassword').value });
            if (resp.isAdmin) {
              currentUser = { isAdmin: true };
              renderApp();
            } else {
              await fetchUser();
              setView('dashboard', true);
            }
          } catch (e) {
            if (errEl) { errEl.textContent = e.message; errEl.classList.remove('hidden'); }
            else showToast(e.message);
          }
          break;
        }
        case 'register': {
          const errEl = document.getElementById('registerError');
          errEl?.classList.add('hidden');
          const fail = (msg) => { if (errEl) { errEl.textContent = msg; errEl.classList.remove('hidden'); } else showToast(msg); };
          const name = val('registerName');
          const email = val('registerEmail');
          const phone = val('registerPhone');
          const password = document.getElementById('registerPassword').value;
          const kycDob = val('kycDob');
          const kycSsn = val('kycSsn');
          const kycAddress = val('kycAddress');
          const kycIdType = val('kycIdType');
          const kycIdNumber = val('kycIdNumber');
          if (!name || !email || !password || !kycDob || !kycSsn || !kycAddress || !kycIdType || !kycIdNumber) return fail('Please fill in all required fields, including KYC information.');
          if (!/^\S+@\S+\.\S+$/.test(email)) return fail('Please enter a valid email address.');
          if (password.length < 6) return fail('Password must be at least 6 characters.');
          if (!/^[0-9]{3}-[0-9]{2}-[0-9]{4}$/.test(kycSsn)) return fail('Invalid SSN/Tax ID format. Must be XXX-XX-XXXX.');
          try {
            const resp = await api('/api/register', 'POST', { name, email, password, phone, kyc: { dob: kycDob, ssn: kycSsn, address: kycAddress, idType: kycIdType, idNumber: kycIdNumber } });
            showToast(resp.message);
          } catch (e) {
            fail(e.message);
          }
          break;
        }

        // --- dashboard actions ---
        case 'toggle-balance': {
          balanceVisible = !balanceVisible;
          const avail = document.getElementById('availBalanceDisplay');
          const curr = document.getElementById('currBalanceDisplay');
          const btn = document.getElementById('toggleBalanceBtn');
          if (avail) avail.textContent = balanceVisible ? formatUSD(currentUser.availableBalance) : maskAmount(currentUser.availableBalance);
          if (curr) curr.textContent = balanceVisible ? formatUSD(currentUser.currentBalance) : maskAmount(currentUser.currentBalance);
          if (btn) btn.innerHTML = eyeSvg(balanceVisible);
          break;
        }
        case 'transferSend': openTransferSendModal(); break;
        case 'deposit': openDepositModal(); break;
        case 'payBills': openPayBillsModal(); break;
        case 'toggleCard': await toggleCardLock(); break;
        case 'statements':
        case 'allTransactions': showAllTransactions(); break;

        // --- profile ---
        case 'profile-card-lock': {
          await api('/api/card/lock', 'POST');
          await fetchUser();
          el.classList.toggle('active', currentUser.cardLocked);
          const status = document.getElementById('cardStatusText');
          if (status) status.textContent = currentUser.cardLocked ? '🔒 Locked' : '🟢 Active';
          showToast(`Card ${currentUser.cardLocked ? 'locked 🔒' : 'unlocked 🔓'}`);
          break;
        }
        case 'dark-mode': {
          const newVal = !currentUser.darkMode;
          await api('/api/profile/darkmode', 'POST', { darkMode: newVal });
          currentUser.darkMode = newVal;
          document.documentElement.classList.toggle('dark', newVal);
          el.classList.toggle('active', newVal);
          break;
        }
        case 'change-password': {
          openModal('🔑 Change Password', `
            <div class="space-y-3">
              <input type="password" id="newPasswordInput" class="input-field" placeholder="New password (min 6 characters)" minlength="6">
              <input type="password" id="confirmPasswordInput" class="input-field" placeholder="Confirm new password">
              <p class="text-red-600 text-sm hidden" data-modal-error></p>
            </div>`, async () => {
            const np = document.getElementById('newPasswordInput').value;
            const cp = document.getElementById('confirmPasswordInput').value;
            if (np.length < 6) { setModalError('Password must be at least 6 characters.'); return false; }
            if (np !== cp) { setModalError('Passwords do not match.'); return false; }
            try {
              await api('/api/profile/password', 'POST', { newPassword: np });
              showToast('✅ Password changed!');
              return true;
            } catch (e) {
              if (e.message === 'SESSION_LOST') { currentUser = null; renderApp(); return false; }
              setModalError(e.message);
              return false;
            }
          }, 'Save Password');
          break;
        }
        case 'change-pin': openChangePinModal(); break;
        case 'toggle-card-digits': {
          await api('/api/profile/card/visibility', 'POST');
          await fetchUser();
          const user = currentUser;
          const num = document.getElementById('cardNumberText');
          const cvv = document.getElementById('cardCvvText');
          const btn = document.getElementById('toggleCardDigitsBtn');
          if (num) num.textContent = user.showCardDigits ? user.cardFull.replace(/(\d{4})(?=\d)/g, '$1 ') : `•••• •••• •••• ${user.cardLastFour}`;
          if (cvv) cvv.textContent = user.showCardDigits ? user.cardCVV : '•••';
          if (btn) btn.innerHTML = eyeSvg(user.showCardDigits, 18);
          break;
        }

        // --- modal internals ---
        case 'switch-tab': {
          const modal = el.closest('.modal-content');
          if (!modal) break;
          const tab = el.dataset.tab;
          modal.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b === el));
          modal.querySelectorAll('[data-tab-content]').forEach(c => c.classList.toggle('hidden', c.dataset.tabContent !== tab));
          break;
        }
        case 'select-biller': {
          const modal = el.closest('.modal-content');
          if (!modal) break;
          modal.querySelectorAll('.biller-card').forEach(c => c.classList.toggle('active', c === el));
          const form = document.getElementById('billerForm');
          if (form) {
            form.classList.remove('hidden');
            document.getElementById('billerFormTitle').textContent = `Pay ${el.dataset.biller}`;
            document.getElementById('billerAccountNum').value = '';
            document.getElementById('billerAmount').value = '';
          }
          break;
        }
        case 'pay-biller': {
          const modal = el.closest('.modal-content');
          const selected = modal?.querySelector('.biller-card.active')?.dataset.biller;
          if (!selected) { setModalError('Select a biller first.'); break; }
          const acct = val('billerAccountNum');
          const amount = parseFloat(document.getElementById('billerAmount').value);
          if (!acct) { setModalError('Enter account number.'); break; }
          if (isNaN(amount) || amount <= 0) { setModalError('Enter a valid amount.'); break; }
          if (amount > currentUser.availableBalance) { setModalError('Insufficient funds.'); break; }
          promptTransactionPIN(amount, `${selected} Bill Payment`, 'billpay', { payee: selected });
          break;
        }

        // --- admin ---
        case 'admin-toggle-suspend': {
          if (!(await ensureAdmin())) return;
          await api('/api/admin/toggle-suspend', 'POST', { id: el.dataset.uid });
          renderApp();
          showToast('User status updated.');
          break;
        }
        case 'admin-delete-user': {
          if (!(await ensureAdmin())) return;
          const user = adminUsers.find(u => u.id === el.dataset.uid);
          showConfirmModal('Delete User', `Permanently delete ${user ? user.email : 'this user'}? This cannot be undone.`, async () => {
            await api('/api/admin/delete-user', 'POST', { id: el.dataset.uid });
            renderApp();
            showToast('User deleted.');
          }, 'Delete');
          break;
        }
        case 'admin-edit-user': {
          if (!(await ensureAdmin())) return;
          const user = adminUsers.find(u => u.id === el.dataset.uid);
          if (user) openEditUserModal(user);
          break;
        }
        case 'admin-create-user': {
          if (!(await ensureAdmin())) return;
          const errorP = document.getElementById('createUserError');
          errorP?.classList.add('hidden');
          const fail = (msg) => { if (errorP) { errorP.textContent = msg; errorP.classList.remove('hidden'); } else showToast(msg); };
          const name = val('newUserName');
          const email = val('newUserEmail');
          const password = document.getElementById('newUserPassword').value;
          const phone = val('newUserPhone');
          const balance = parseFloat(document.getElementById('newUserBalance').value);
          if (!name || !email || !password) return fail('All fields required.');
          if (isNaN(balance) || balance < 0) return fail('Invalid balance.');
          try {
            await api('/api/admin/create-user', 'POST', { name, email, password, phone, balance });
            showToast('User created!');
            renderApp();
          } catch (e) {
            if (e.message === 'SESSION_LOST') return;
            fail('Error: ' + e.message);
          }
          break;
        }
        case 'admin-update-balance': {
          if (!(await ensureAdmin())) return;
          const uid = el.dataset.uid;
          const avail = parseFloat(document.querySelector(`.balance-avail[data-uid="${uid}"]`).value);
          const curr = parseFloat(document.querySelector(`.balance-curr[data-uid="${uid}"]`).value);
          if (isNaN(avail) || isNaN(curr)) { showToast('Enter valid balance amounts.'); break; }
          try {
            await api('/api/admin/update-balance', 'POST', { id: uid, availableBalance: avail, currentBalance: curr });
            renderApp();
            showToast('Balance updated!');
          } catch (e) {
            if (e.message !== 'SESSION_LOST') showToast(e.message);
          }
          break;
        }
        case 'admin-update-contact': {
          if (!(await ensureAdmin())) return;
          const email = val('adminSupportEmail');
          const phone = val('adminSupportPhone');
          await api('/api/admin/update-contact', 'POST', { supportEmail: email, supportPhone: phone });
          supportEmail = email;
          supportPhone = phone;
          renderApp();
          showToast('Contact info updated!');
          break;
        }
        case 'admin-change-pass': {
          if (!(await ensureAdmin())) return;
          try {
            await api('/api/admin/change-password', 'POST', { currentPassword: document.getElementById('adminOldPass').value, newPassword: document.getElementById('adminNewPass').value });
            showToast('Admin password updated.');
          } catch (e) {
            if (e.message !== 'SESSION_LOST') showToast(e.message);
          }
          break;
        }
        case 'admin-add-tx': {
          if (!(await ensureAdmin())) return;
          const name = val('newTxName');
          const dateTime = document.getElementById('newTxDate').value;
          const userEmail = document.getElementById('newTxUser').value;
          const type = document.getElementById('newTxType').value;
          const status = document.getElementById('newTxStatus').value;
          const amount = parseFloat(document.getElementById('newTxAmt').value);
          if (!name || !dateTime || !userEmail || !type || !amount || isNaN(amount) || amount <= 0) { showToast('All fields required with a valid amount.'); break; }
          try {
            await api('/api/admin/transactions', 'POST', { userEmail, name, dateTime, type, status, amount, category: 'General' });
            showToast('Transaction added!');
            renderApp();
          } catch (e) {
            if (e.message !== 'SESSION_LOST') showToast(e.message);
          }
          break;
        }
        case 'admin-edit-tx': {
          if (!(await ensureAdmin())) return;
          await editTransaction(el.dataset.id);
          break;
        }
        case 'admin-delete-tx': {
          if (!(await ensureAdmin())) return;
          showConfirmModal('Delete Transaction', 'This transaction will be permanently removed.', async () => {
            await api('/api/admin/transactions/' + el.dataset.id, 'DELETE');
            renderApp();
            showToast('Transaction deleted.');
          }, 'Delete');
          break;
        }
      }
    }

    // Single delegated click handler — works no matter when elements were rendered
    document.addEventListener('click', (e) => {
      const menu = document.getElementById('adminDropdownMenu');
      if (menu && !menu.classList.contains('hidden')
          && !e.target.closest('#adminDropdownMenu')
          && !e.target.closest('[data-action="admin-mode-toggle"]')) {
        menu.classList.add('hidden');
      }

      const el = e.target.closest('[data-action]');
      if (!el) return;
      if (el.tagName === 'A') e.preventDefault();

      handleAction(el.dataset.action, el).catch(err => {
        if (err && err.message === 'SESSION_LOST') {
          currentUser = null;
          renderApp();
          showToast('Session expired. Please sign in again.');
          return;
        }
        console.error('Action error:', err);
        showToast('Something went wrong. Please try again.');
      });
    });

    // Browser back/forward re-renders from the URL
    window.addEventListener('popstate', () => { renderApp(); });

    // Escape closes the topmost modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && activeModal) closeModal();
    });

    // Initial load
    (async () => {
      try {
        const res = await fetch('/api/user', { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          if (!data.isAdmin) {
            currentUser = data;
            try { const info = await api('/api/bankinfo'); supportEmail = info.supportEmail; supportPhone = info.supportPhone; } catch(e) {}
          } else {
            currentUser = { isAdmin: true };
          }
        }
      } catch (e) {}
      renderApp();
    })();

    window.closeModal = closeModal;
