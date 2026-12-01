// ============================================================================
// VAULT BANK — Admin Module
// ============================================================================
// Handles all admin panel `handleAction` cases.
// Relies on routes module for rendering, api helper for API calls,
// and auth module for session checks (ensureAdmin).
// ============================================================================

// Admin toggle suspend
case 'admin-toggle-suspend': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-toggle-suspend"][data-uid="${el.dataset.uid}"]`);
  if (!el) break;
  try {
    await api(`/api/users/${el.dataset.uid}/suspend`, 'PATCH', {
      suspended: !u.suspended,
    });
    u.suspended = !u.suspended;
    renderApp();
  } catch (e) {
    showToast('Failed to update suspension status.');
  }
  break;
}

// Admin delete user
case 'admin-delete-user': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-delete-user"][data-uid="${el.dataset.uid}"]`);
  if (!el) break;
  if (!confirm('Are you sure you want to delete this user?')) break;
  try {
    await api(`/api/users/${el.dataset.uid}`, 'DELETE');
    renderApp();
    showToast('User deleted.');
  } catch (e) {
    showToast('Failed to delete user.: ' + e.message);
  }
  break;
}

// Admin edit user
case 'admin-edit-user': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-edit-user"][data-uid="${el.dataset.uid}"]`);
  if (!el) break;
  // Pre-fill edit form with user data and open modal
  document.getElementById('editUserName').value = u.name;
  document.getElementById('editUserEmail').value = u.email;
  document.getElementById('editUserSuspended').checked = u.suspended;
  openModal('Edit User', `<div class="space-y-3"><input id="editUserName" class="input-field" placeholder="Name"><input id="editUserEmail" class="input-field" placeholder="Email"><label class="checkbox-toggle"><span>Suspended</span><input type="checkbox" id="editUserSuspended" class="checkbox-input"></label></div>`, async () => {
    u.name = document.getElementById('editUserName').value;
    u.email = document.getElementById('editUserEmail').value;
    u.suspended = document.getElementById('editUserSuspended').checked;
    try {
      await api(`/api/users/${el.dataset.uid}`, 'PATCH', {
        name: u.name,
        email: u.email,
        suspended: u.suspended,
      });
      showToast('User updated.');
      renderApp();
    } catch (e) {
      showToast('Failed to update user.: ' + e.message);
      return false;
    }
  });
  break;
}

// Admin create user
case 'admin-create-user': {
  if (!ensureAdmin()) break;
  openModal('Create User', `<div class="space-y-3"><input id "newUserName" class="input-field" placeholder="Name"><input id="newUserEmail" class="input-field" placeholder="Email" maxlength="128"><input id="newUserSuspended" class="checkbox-input" type="checkbox"><label class="checkbox-toggle"><span>Suspended</span><input type="checkbox" id="newUserSuspended" class="checkbox-input"></label></div>`, async () => {
    const name = document.getElementById('newUserName').value;
    const email = document.getElementById('newUserEmail').value;
    const suspended = document.getElementById('newUserSuspended').checked;
    try {
      await api('/api/users', 'POST', { name, email, suspended });
      showToast('User created.');
      renderApp();
    } catch (e) {
      showToast('Failed to create user.: ' + e.message);
      return false;
    }
  });
  break;
}

// Admin update balance
case 'admin-update-balance': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-update-balance"][data-uid="${el.dataset.uid}"]`);
  if (!el) break;
  const newBal = prompt('Enter new balance:', u.balance);
  if (newBal === null || isNaN(newBal)) break;
  try {
    await api(`/api/users/${el.dataset.uid}`, 'PATCH', { balance: Number(newBal) });
    u.balance = Number(newBal);
    showToast('Balance updated.');
    renderApp();
  } catch (e) {
    showToast('Failed to update balance.: ' + e.message);
  }
  break;
}

// Admin update contact
case 'admin-update-contact': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-update-contact"][data-uid="${el.dataset.uid}"]`);
  if (!el) break;
  const newContact = prompt('Enter new contact info:', u.contact || '');
  if (newContact === null) break;
  try {
    await api(`/api/users/${el.dataset.uid}`, 'PATCH', { contact: newContact });
    u.contact = newContact;
    showToast('Contact updated.');
    renderApp();
  } catch (e) {
    showToast('Failed to update contact.: ' + e.message);
  }
  break;
}

// Admin change pass
case 'admin-change-pass': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-change-pass"][data-uid="${el.dataset.uid}"]`);
  if (!el) break;
  const newPass = prompt('Enter new password:');
  if (newPass === null || newPass.length < 6) {
    showToast('Password must be at least 6 characters.');
    break;
  }
  try {
    await api(`/api/users/${el.dataset.uid}`, 'PATCH', { password: newPass });
    showToast('Password updated.');
    renderApp();
  } catch (e) {
    showToast('Failed to update password.: ' + e.message);
  }
  break;
}

// Admin add transaction
case 'admin-add-tx': {
  if (!ensureAdmin()) break;
  const name = prompt('Transaction name:');
  if (!name) break;
  const amount = prompt('Amount:');
  if (amount === null || isNaN(amount)) break;
  const type = prompt('Type (debit/credit):') || 'debit';
  try {
    await api('/api/transactions', 'POST', {
      name,
      amount: Number(amount),
      type,
      useremail: currentUser.email,
    });
    showToast('Transaction added.');
    renderApp();
  } catch (e) {
    showToast('Failed to add transaction.: ' + e.message);
  }
  break;
}

// Admin edit transaction
case 'admin-edit-tx': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-edit-tx"][data-tx-id]`);
  if (!el) break;
  const newName = prompt('New transaction name:', el.dataset.txName);
  if (newName === null) break;
  try {
    await api(`/api/transactions/${el.dataset.txId}`, 'PATCH', { name: newName });
    showToast('Transaction updated.');
    renderApp();
  } catch (e) {
    showToast('Failed to update transaction.: ' + e.message);
  }
  break;
}

// Admin delete transaction
case 'admin-delete-tx': {
  if (!ensureAdmin()) break;
  const el = document.querySelector(`[data-action="admin-delete-tx"][data-tx-id]`);
  if (!el) break;
  if (!confirm('Delete this transaction?')) break;
  try {
    await api(`/api/transactions/${el.dataset.txId}`, 'DELETE');
    showToast('Transaction deleted.');
    renderApp();
  } catch (e) {
    showToast('Failed to delete transaction.: ' + e.message);
  }
  break;
}