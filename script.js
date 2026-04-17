const STORAGE_KEY = "controleDespesasMensal_v2";
const LEGACY_STORAGE_KEY = "controleDespesasMensal_v1";

const defaultState = {
  userId: "",
  salary: 0,
  month: getMonthKey(),
  accounts: [],
  recurringAccounts: []
};

const state = loadState();

const refs = {
  currentMonth: document.getElementById("currentMonth"),
  salaryInput: document.getElementById("salaryInput"),
  saveSalaryBtn: document.getElementById("saveSalaryBtn"),
  salaryDisplay: document.getElementById("salaryDisplay"),
  totalExpensesDisplay: document.getElementById("totalExpensesDisplay"),
  paidDisplay: document.getElementById("paidDisplay"),
  pendingDisplay: document.getElementById("pendingDisplay"),
  balanceDisplay: document.getElementById("balanceDisplay"),
  balanceAlert: document.getElementById("balanceAlert"),
  committedPercent: document.getElementById("committedPercent"),
  progressFill: document.getElementById("progressFill"),
  expenseForm: document.getElementById("expenseForm"),
  expenseName: document.getElementById("expenseName"),
  expenseValue: document.getElementById("expenseValue"),
  expenseStatus: document.getElementById("expenseStatus"),
  expenseRecurring: document.getElementById("expenseRecurring"),
  expensesList: document.getElementById("expensesList"),
  emptyState: document.getElementById("emptyState"),
  resetBtn: document.getElementById("resetBtn"),
  toastContainer: document.getElementById("toastContainer")
};

let lastPaidId = null;

init();

function init() {
  refs.currentMonth.textContent = new Date().toLocaleDateString("pt-BR", {
    month: "long",
    year: "numeric"
  });

  refs.salaryInput.value = state.salary ? state.salary.toFixed(2) : "";

  refs.saveSalaryBtn.addEventListener("click", saveSalary);
  refs.expenseForm.addEventListener("submit", addAccount);
  refs.resetBtn.addEventListener("click", resetMonth);
  refs.expensesList.addEventListener("click", handleListActions);

  setupInteractionLocks();
  ensureCurrentMonth();
  render();
}

function getMonthKey() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${now.getFullYear()}-${month}`;
}

function loadState() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return sanitizeState(parsed);
    } catch {
      return bootstrapFreshState();
    }
  }

  const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
  if (legacyRaw) {
    try {
      const legacy = JSON.parse(legacyRaw);
      return migrateLegacyState(legacy);
    } catch {
      return bootstrapFreshState();
    }
  }

  return bootstrapFreshState();
}

function bootstrapFreshState() {
  return {
    ...structuredClone(defaultState),
    userId: crypto.randomUUID()
  };
}

function migrateLegacyState(legacy) {
  const migrated = bootstrapFreshState();
  migrated.salary = Number(legacy.salary) || 0;
  migrated.accounts = Array.isArray(legacy.expenses)
    ? legacy.expenses.map((item) => normalizeAccount(item, false)).filter(Boolean)
    : [];
  return migrated;
}

function sanitizeState(raw) {
  const normalized = {
    userId: isValidString(raw.userId) ? raw.userId : crypto.randomUUID(),
    salary: Number(raw.salary) || 0,
    month: isValidString(raw.month) ? raw.month : getMonthKey(),
    accounts: Array.isArray(raw.accounts) ? raw.accounts.map((a) => normalizeAccount(a, false)).filter(Boolean) : [],
    recurringAccounts: Array.isArray(raw.recurringAccounts)
      ? raw.recurringAccounts.map((a) => normalizeAccount(a, true)).filter(Boolean)
      : []
  };
  return normalized;
}

function normalizeAccount(item, forceRecurring) {
  const name = String(item.name || "").trim();
  const value = Number(item.value);
  if (!name || Number.isNaN(value) || value <= 0) return null;

  return {
    id: isValidString(item.id) ? item.id : crypto.randomUUID(),
    name,
    value,
    status: item.status === "pago" ? "pago" : "pendente",
    recurring: forceRecurring ? true : Boolean(item.recurring)
  };
}

function persistState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function ensureCurrentMonth() {
  const currentMonth = getMonthKey();
  if (state.month === currentMonth) {
    persistState();
    return;
  }

  state.month = currentMonth;
  state.accounts = state.recurringAccounts.map((item) => ({
    id: crypto.randomUUID(),
    name: item.name,
    value: item.value,
    status: "pendente",
    recurring: true
  }));

  persistState();
  showToast("Novo mês detectado. Contas recorrentes recriadas.", "warn");
}

function formatCurrency(value) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

function saveSalary() {
  const value = Number(refs.salaryInput.value);
  if (Number.isNaN(value) || value < 0) {
    alert("Informe um salário válido (maior ou igual a zero).");
    return;
  }

  state.salary = value;
  persistState();
  render();
  showToast("Salário atualizado com sucesso.", "success");
}

function addAccount(event) {
  event.preventDefault();

  const name = refs.expenseName.value.trim();
  const value = Number(refs.expenseValue.value);
  const status = refs.expenseStatus.value;
  const recurring = refs.expenseRecurring.checked;

  if (!name) {
    alert("Digite o nome da conta.");
    return;
  }

  if (Number.isNaN(value) || value <= 0) {
    alert("Informe um valor de conta maior que zero.");
    return;
  }

  const account = {
    id: crypto.randomUUID(),
    name,
    value,
    status: status === "pago" ? "pago" : "pendente",
    recurring
  };

  state.accounts.push(account);

  if (recurring) {
    upsertRecurringAccount(account);
  }

  persistState();
  refs.expenseForm.reset();
  refs.expenseStatus.value = "pendente";
  refs.expenseName.focus();
  render();
  showToast("Conta adicionada.", "success");
}

function upsertRecurringAccount(account) {
  const existingIndex = state.recurringAccounts.findIndex(
    (item) => item.name.toLowerCase() === account.name.toLowerCase()
  );

  const recurringPayload = {
    id: existingIndex > -1 ? state.recurringAccounts[existingIndex].id : crypto.randomUUID(),
    name: account.name,
    value: account.value,
    status: "pendente",
    recurring: true
  };

  if (existingIndex > -1) {
    state.recurringAccounts[existingIndex] = recurringPayload;
  } else {
    state.recurringAccounts.push(recurringPayload);
  }
}

function handleListActions(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const { id, action } = button.dataset;
  if (!id || !action) return;

  if (action === "delete") {
    const account = state.accounts.find((item) => item.id === id);
    if (!account) return;

    const confirmed = confirm(`Excluir a conta "${account.name}"?`);
    if (!confirmed) return;
    const listItem = refs.expensesList.querySelector(`li[data-id="${id}"]`);
    if (listItem) {
      listItem.classList.add("removing");
    }

    setTimeout(() => {
      state.accounts = state.accounts.filter((item) => item.id !== id);
      persistState();
      render();
      showToast("Conta excluída.", "warn");
    }, 260);
  }

  if (action === "pay") {
    state.accounts = state.accounts.map((item) => {
      if (item.id !== id) return item;
      return { ...item, status: "pago" };
    });
    lastPaidId = id;
    persistState();
    render();
    showToast("Conta marcada como paga.", "success");
    setTimeout(() => {
      lastPaidId = null;
    }, 450);
  }
}

function resetMonth() {
  const confirmed = confirm(
    "Tem certeza que deseja resetar o mês? Isso apagará salário e contas do mês."
  );

  if (!confirmed) return;

  state.salary = 0;
  state.accounts = [];
  refs.salaryInput.value = "";

  persistState();
  render();
  showToast("Mês resetado com sucesso.", "error");
}

function calculateTotals() {
  const totalExpenses = state.accounts.reduce((sum, item) => sum + item.value, 0);
  const totalPaid = state.accounts
    .filter((item) => item.status === "pago")
    .reduce((sum, item) => sum + item.value, 0);
  const totalPending = totalExpenses - totalPaid;
  const balance = state.salary - totalExpenses;
  const committedPercent = state.salary > 0 ? (totalExpenses / state.salary) * 100 : 0;

  return {
    totalExpenses,
    totalPaid,
    totalPending,
    balance,
    committedPercent
  };
}

function render() {
  const totals = calculateTotals();

  refs.salaryDisplay.textContent = formatCurrency(state.salary);
  refs.totalExpensesDisplay.textContent = formatCurrency(totals.totalExpenses);
  refs.paidDisplay.textContent = formatCurrency(totals.totalPaid);
  refs.pendingDisplay.textContent = formatCurrency(totals.totalPending);
  refs.balanceDisplay.textContent = formatCurrency(totals.balance);

  const safePercent = Math.max(0, totals.committedPercent);
  refs.committedPercent.textContent = `Você já comprometeu ${safePercent.toFixed(1)}% do salário`;
  refs.progressFill.style.width = `${Math.min(safePercent, 100)}%`;

  refs.committedPercent.classList.remove("committed-safe", "committed-alert", "committed-over");
  if (safePercent < 60) {
    refs.committedPercent.classList.add("committed-safe");
  } else if (safePercent <= 100) {
    refs.committedPercent.classList.add("committed-alert");
  } else {
    refs.committedPercent.classList.add("committed-over");
  }

  refs.balanceDisplay.classList.remove("positive", "negative");
  if (totals.balance >= 0) {
    refs.balanceDisplay.classList.add("positive");
    refs.balanceAlert.classList.add("hidden");
  } else {
    refs.balanceDisplay.classList.add("negative");
    refs.balanceAlert.classList.remove("hidden");
  }

  renderAccounts();
}

function renderAccounts() {
  refs.expensesList.innerHTML = "";

  if (state.accounts.length === 0) {
    refs.emptyState.classList.remove("hidden");
    return;
  }

  refs.emptyState.classList.add("hidden");

  const sortedAccounts = [...state.accounts].sort((a, b) => {
    if (a.status === b.status) return a.name.localeCompare(b.name, "pt-BR");
    return a.status === "pendente" ? -1 : 1;
  });

  for (const account of sortedAccounts) {
    const li = document.createElement("li");
    li.className = "expense-item";
    li.dataset.id = account.id;
    if (account.id === lastPaidId) li.classList.add("just-paid");

    li.innerHTML = `
      <div class="expense-main">
        <span class="expense-name">${escapeHtml(account.name)}</span>
        <span class="expense-value">${formatCurrency(account.value)}</span>
      </div>

      <span class="badge ${account.status}">${account.status.toUpperCase()}${account.recurring ? " • RECORRENTE" : ""}</span>

      <div class="expense-actions">
        ${
          account.status === "pendente"
            ? `<button class="action-btn action-pay" data-action="pay" data-id="${account.id}">Marcar como pago</button>`
            : ""
        }
        <button class="action-btn action-delete" data-action="delete" data-id="${account.id}">Excluir</button>
      </div>
    `;

    refs.expensesList.appendChild(li);
  }
}

function setupInteractionLocks() {
  document.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  document.addEventListener("copy", (event) => {
    event.preventDefault();
    showToast("Cópia desabilitada nesta página.", "warn");
  });

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey && event.key.toLowerCase() === "c") {
      event.preventDefault();
      showToast("Atalho Ctrl+C bloqueado.", "warn");
    }
  });
}

function showToast(message, type = "success") {
  if (!refs.toastContainer) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  refs.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(6px)";
  }, 1700);

  setTimeout(() => {
    toast.remove();
  }, 2100);
}

function isValidString(value) {
  return typeof value === "string" && value.trim() !== "";
}

function escapeHtml(text) {
  const map = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  };

  return text.replace(/[&<>"']/g, (char) => map[char]);
}
