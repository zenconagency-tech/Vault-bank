// ============================================================================
// VAULT BANK — Admin Module (corrected)
// ============================================================================
// Handles all admin panel `handleAction` cases.
// Depends on: ensureAdmin(), api(), renderApp(), showToast(), openModal(),
//             currentUser, and the vault:render event from routes.js.
//
// Signature assumed: handleAdminAction(action, el, u)
//   action — string, one of the `admin-*` cases
//   el     — the DOM element that was clicked
//   u      — the user object for user-scoped actions (may be undefined)
// ============================================================================

async function handleAdminAction(action, el, u) {
  if (!ensureAdmin()) return;
  if (!el) {
    showToast('Action target missing.');
    return;
  }

  switch (action) {

    // ------------------------------------------------------------------
    // USERS
    // ------------------------------------------------------------------

    case 'admin-toggle-suspend': {
      const uid = el.dataset.uid;
      if (!uid) { showToast('Missing user id.'); break; }
      if (!u) { showToast('User data not loaded.'); break; }
      try {
        await api(`/api/users/${uid}/suspend`, 'PATCH', {
          suspended: !u.suspended,
        });
        u.suspended = !u.suspended;
        renderApp();
      } catch (e) {
        showToast('Failed to update suspension status: ' + e.message);
      }
      break;
    }

    case 'admin-delete-user': {
      const uid = el.dataset.uid;
      if (!uid) { showToast('Missing user id.'); break; }
      if (!confirm('Are you sure you want to delete this user?')) break;
      try {
        await api(`/api/users/${uid}`, 'DELETE');
        renderApp();
        showToast('User deleted.');
      } catch (e) {
        showToast('Failed to delete user: ' + e.message);
      }
      break;
    }

    case 'admin-edit-user': {
      const uid = el.dataset.uid;
      if (!uid) { showToast('Missing user id.'); break; }
      if (!u) { showToast('User data not loaded.'); break; }

      const escAttr = (s) =>
        String(s ?? '')
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

      // Prefill happens via the modal HTML — the previous version tried to
      // set .value on inputs before openModal() had injected them.
      openModal(
        'Edit User',
        `<div class="space-y-3">
           <input id="editUserName" class="input-field" placeholder="Name"
                  value="${escAttr(u.name)}">
           <input id="editUserEmail" class="input-field" placeholder="Email"
                  value="${escAttr(u.email)}">
           <label class="checkbox-toggle">
             <span>Suspended</span>
             <input type="checkbox" id="editUserSuspended"
                    class="checkbox-input" ${u.suspended ? 'checked' : ''}>
           </label>
         </div>`,
        async () => {
          const name      = document.getElementById('editUserName').value.trim();
          const email     = document.getElementById('editUserEmail').value.trim();
          const suspended = document.getElementById('editUserSuspended').checked;

          if (!name || !email) {
            showToast('Name and email are required.');
            return false;
          }

          try {
            await api(`/api/users/${uid}`, 'PATCH', { name, email, suspended });
            u.name = name;
            u.email = email;
            u.suspended = suspended;
            showToast('User updated.');
            renderApp();
            return true;
          } catch (e) {
            showToast('Failed to update user: ' + e.message);
            return false;
          }
        }
      );
      break;
    }

    case 'admin-create-user': {
      // Fixed: previous modal HTML had `id "newUserName"` (missing `=`)
      // and a duplicate newUserSuspended input, causing getElementById = null.
      openModal(
        'Create User',
        `<div class="space-y-3">
           <input id="newUserName" class="input-field" placeholder="Name">
           <input id="newUserEmail" class="input-field" placeholder="Email" maxlength="128">
           <label class="checkbox-toggle">
             <span>Suspended</span>
             <input type="checkbox" id="newUserSuspended" class="checkbox-input">
           </label>
         </div>`,
        async () => {
          const name      = document.getElementById('newUserName').value.trim();
          const email     = document.getElementById('newUserEmail').value.trim();
          const suspended = document.getElementById('newUserSuspended').checked;

          if (!name || !email) {
            showToast('Name and email are required.');
            return false;
          }

          try {
            await api('/api/users', 'POST', { name, email, suspended });
            showToast('User created.');
            renderApp();
            return true;
          } catch (e) {
            showToast('Failed to create user: ' + e.message);
            return false;
          }
        }
      );
      break;
    }

    case 'admin-update-balance': {
      const uid = el.dataset.uid;
      if (!uid) { showToast('Missing user id.'); break; }
      if (!u) { showToast('User data not loaded.'); break; }

      const raw = prompt('Enter new balance:', u.balance);
      if (raw === null) break;

      const newBal = Number(raw);
      if (!Number.isFinite(newBal)) {
        showToast('Please enter a valid number.');
        break;
      }

      try {
        await api(`/api/users/${uid}`, 'PATCH', { balance: newBal });
        u.balance = newBal;
        showToast('Balance updated.');
        renderApp();
      } catch (e) {
        showToast('Failed to update balance: ' + e.message);
      }
      break;
    }

    case 'admin-update-contact': {
      const uid = el.dataset.uid;
      if (!uid) { showToast('Missing user id.'); break; }
      if (!u) { showToast('User data not loaded.'); break; }

      const newContact = prompt('Enter new contact info:', u.contact || '');
      if (newContact === null) break;

      try {
        await api(`/api/users/${uid}`, 'PATCH', { contact: newContact });
        u.contact = newContact;
        showToast('Contact updated.');
        renderApp();
      } catch (e) {
        showToast('Failed to update contact: ' + e.message);
      }
      break;
    }

    case 'admin-change-pass': {
      const uid = el.dataset.uid;
      if (!uid) { showToast('Missing user id.'); break; }

      const newPass = prompt('Enter new password:');
      if (newPass === null) break;
      if (newPass.length < 6) {
        showToast('Password must be at least 6 characters.');
        break;
      }

      try {
        await api(`/api/users/${uid}`, 'PATCH', { password: newPass });
        showToast('Password updated.');
        renderApp();
      } catch (e) {
        showToast('Failed to update password: ' + e.message);
      }
      break;
    }

    // ------------------------------------------------------------------
    // TRANSACTIONS
    // ------------------------------------------------------------------

    case 'admin-add-tx': {
      const name = prompt('Transaction name:');
      if (!name || !name.trim()) break;

      const rawAmount = prompt('Amount:');
      if (rawAmount === null) break;
      const amount = Number(rawAmount);
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast('Amount must be a positive number.');
        break;
      }

      const type = (prompt('Type (debit/credit):') || 'debit').toLowerCase();
      if (type !== 'debit' && type !== 'credit') {
        showToast('Type must be "debit" or "credit".');
        break;
      }

      try {
        // NOTE: this still attaches the tx to the admin's own email.
        // If admin-created transactions should belong to a specific user,
        // thread that user's email through el.dataset.uid or a select field.
        await api('/api/transactions', 'POST', {
          name: name.trim(),
          amount,
          type,
          useremail: currentUser.email,
        });
        showToast('Transaction added.');
        renderApp();
      } catch (e) {
        showToast('Failed to add transaction: ' + e.message);
      }
      break;
    }

    case 'admin-edit-tx': {
      // FIX: previous code re-queried with `[data-tx-id]` (no value), which
      // matched the FIRST row's button. Now uses the clicked element directly.
      const txId = el.dataset.txId;
      if (!txId || txId === 'undefined' || txId === 'null') {
        showToast('Missing transaction id — check row markup.');
        break;
      }

      const newName = prompt('New transaction name:', el.dataset.txName || '');
      if (newName === null) break;
      if (!newName.trim()) {
        showToast('Name cannot be empty.');
        break;
      }

      try {
        await api(`/api/transactions/${txId}`, 'PATCH', { name: newName.trim() });
        showToast('Transaction updated.');
        renderApp();
      } catch (e) {
        showToast('Failed to update transaction: ' + e.message);
      }
      break;
    }

    case 'admin-delete-tx': {
      // FIX: same first-row-always bug as admin-edit-tx.
      const txId = el.dataset.txId;
      if (!txId || txId === 'undefined' || txId === 'null') {
        showToast('Missing transaction id — check row markup.');
        break;
      }

      if (!confirm('Delete this transaction?')) break;

      try {
        await api(`/api/transactions/${txId}`, 'DELETE');
        showToast('Transaction deleted.');
        renderApp();
      } catch (e) {
        showToast('Failed to delete transaction: ' + e.message);
      }
      break;
    }

    // ------------------------------------------------------------------
    default:
      return; // not an admin action
  }
}

// Expose globally for classic script use, and as CommonJS export if bundled.
if (typeof window !== 'undefined') {
  window.handleAdminAction = handleAdminAction;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { handleAdminAction };
                  }
