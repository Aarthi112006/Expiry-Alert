(() => {
  "use strict";

  const STORAGE = {
    products: "expiryAlert.products.v1",
    notifications: "expiryAlert.notifications.v1",
    reminders: "expiryAlert.reminders.v1",
    preferences: "expiryAlert.preferences.v1",
    users: "expiryAlert.users.v1",
    rememberedSession: "expiryAlert.auth.remembered",
    tabSession: "expiryAlert.auth.session"
  };
  const CATEGORIES = ["Food & Groceries", "Cosmetics", "Personal Care", "Household Products", "Medicines", "Other"];
  const DEFAULT_PREFERENCES = { notificationsEnabled: false, alarmEnabled: true };
  const CATEGORY_ICONS = {
    "Food & Groceries": "◍", Cosmetics: "✿", "Personal Care": "✳",
    "Household Products": "⌂", Medicines: "＋", Other: "▦"
  };
  const state = {
    user: null,
    products: [],
    notifications: [],
    reminders: [],
    preferences: { ...DEFAULT_PREFERENCES },
    imageData: "",
    currentPage: "dashboard"
  };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  function readStore(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      if (value === null) return fallback;
      const parsed = JSON.parse(value);
      if (Array.isArray(fallback) && !Array.isArray(parsed)) throw new TypeError("Expected a list");
      if (!Array.isArray(fallback) && (!parsed || typeof parsed !== "object" || Array.isArray(parsed))) throw new TypeError("Expected an object");
      return parsed;
    } catch (error) {
      console.warn(`ExpiryAlert could not read saved data (${key}). Starting with an empty value.`, error);
      try { localStorage.removeItem(key); } catch (removeError) { console.warn("Could not remove corrupted saved data.", removeError); }
      return fallback;
    }
  }

  function userStorageKey(key, userId = state.user?.id) {
    return userId ? `${key}.user.${userId}` : null;
  }

  function loadUserData(userId) {
    state.products = readStore(userStorageKey(STORAGE.products, userId), []);
    state.notifications = readStore(userStorageKey(STORAGE.notifications, userId), []);
    state.reminders = readStore(userStorageKey(STORAGE.reminders, userId), []);
    state.preferences = { ...DEFAULT_PREFERENCES, ...readStore(userStorageKey(STORAGE.preferences, userId), {}) };
  }

  function saveStore(key, value) {
    const scopedKey = userStorageKey(key);
    if (!scopedKey) return false;
    try {
      localStorage.setItem(scopedKey, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error(`ExpiryAlert could not save data (${scopedKey}).`, error);
      showToast("Couldn't save your changes. Your browser storage may be full or unavailable.", "error");
      return false;
    }
  }

  function saveGlobalStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error(`ExpiryAlert could not save data (${key}).`, error);
      showAuthMessage("Your browser couldn't save this information. Check available storage and try again.", "error", "registerMessage");
      return false;
    }
  }

  function getRegisteredUsers() {
    return readStore(STORAGE.users, []).filter(user =>
      user && typeof user.id === "string" && typeof user.name === "string" &&
      typeof user.email === "string" && typeof user.passwordHash === "string" &&
      typeof user.passwordSalt === "string"
    );
  }

  function readSession() {
    for (const storage of [localStorage, sessionStorage]) {
      try {
        const value = storage.getItem(storage === localStorage ? STORAGE.rememberedSession : STORAGE.tabSession);
        if (!value) continue;
        const session = JSON.parse(value);
        const user = getRegisteredUsers().find(item => item.id === session.userId);
        if (user) return user;
        storage.removeItem(storage === localStorage ? STORAGE.rememberedSession : STORAGE.tabSession);
      } catch (error) {
        console.warn("ExpiryAlert could not restore the saved login session.", error);
      }
    }
    return null;
  }

  function saveSession(user, remember) {
    clearSession();
    const storage = remember ? localStorage : sessionStorage;
    const key = remember ? STORAGE.rememberedSession : STORAGE.tabSession;
    try {
      storage.setItem(key, JSON.stringify({ userId: user.id }));
      return true;
    } catch (error) {
      console.error("ExpiryAlert could not save the login session.", error);
      showToast("Couldn't keep you signed in. Check your browser storage.", "error");
      return false;
    }
  }

  function clearSession() {
    for (const [storage, key] of [[localStorage, STORAGE.rememberedSession], [sessionStorage, STORAGE.tabSession]]) {
      try { storage.removeItem(key); }
      catch (error) { console.warn("ExpiryAlert could not clear a saved login session.", error); }
    }
  }

  async function hashPassword(password, salt) {
    if (!window.crypto?.subtle) throw new Error("Secure password hashing is unavailable in this browser context.");
    const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${password}`));
    return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  }

  function showAuthMessage(message, type = "", target = "loginMessage") {
    const element = $(`#${target}`);
    element.textContent = message;
    element.className = `auth-message ${type}`;
  }

  function clearAuthErrors(formId) {
    $$(".auth-error", $(`#${formId}`)).forEach(element => { element.textContent = ""; });
    $$(".auth-field input", $(`#${formId}`)).forEach(input => input.removeAttribute("aria-invalid"));
    showAuthMessage("", "", formId === "loginForm" ? "loginMessage" : "registerMessage");
  }

  function setAuthError(inputId, message) {
    const input = $(`#${inputId}`);
    const error = $(`#${inputId}Error`);
    if (input) input.setAttribute("aria-invalid", "true");
    if (error) error.textContent = message;
  }

  function setAuthView(view) {
    $("#appShell").hidden = true;
    $("#authShell").hidden = false;
    $("#loginPanel").hidden = view !== "login";
    $("#registerPanel").hidden = view !== "register";
    if (view === "login") $("#loginEmail").focus();
    else $("#registerName").focus();
  }

  function getInitials(name) {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length > 1) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toLocaleUpperCase();
    return (parts[0] || "?").slice(0, 2).toLocaleUpperCase();
  }

  function showAuthenticatedApp(user, page = "dashboard", updateHistory = true) {
    state.user = { id: user.id, name: user.name, email: user.email };
    loadUserData(user.id);
    $("#authShell").hidden = true;
    $("#appShell").hidden = false;
    $("#profileInitials").textContent = getInitials(user.name);
    $("#profileName").textContent = user.name;
    $("#greetingName").textContent = user.name.trim().split(/\s+/)[0];
    renderAll();
    navigate(page, updateHistory);
    checkReminders();
  }

  function routeAfterHistoryChange() {
    if (!state.user) {
      clearSession();
      const requested = window.location.hash.slice(1);
      setAuthView(requested === "register" ? "register" : "login");
      history.replaceState({ view: requested === "register" ? "register" : "login" }, "", `#${requested === "register" ? "register" : "login"}`);
      return;
    }
    const requested = window.location.hash.slice(1);
    const allowed = ["dashboard", "products", "expiring", "expired", "notifications", "settings"];
    navigate(allowed.includes(requested) ? requested : "dashboard", false);
  }

  async function registerAccount(event) {
    event.preventDefault();
    clearAuthErrors("registerForm");
    const name = $("#registerName").value.trim();
    const email = $("#registerEmail").value.trim().toLocaleLowerCase();
    const password = $("#registerPassword").value;
    const confirmation = $("#confirmPassword").value;
    let valid = true;
    if (!name) { setAuthError("registerName", "Enter your full name."); valid = false; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthError("registerEmail", "Enter a valid email address."); valid = false; }
    if (password.length < 8) { setAuthError("registerPassword", "Use at least 8 characters."); valid = false; }
    if (!confirmation) { setAuthError("confirmPassword", "Confirm your password."); valid = false; }
    else if (password !== confirmation) { setAuthError("confirmPassword", "Passwords do not match."); valid = false; }
    if (!valid) return;

    const users = getRegisteredUsers();
    if (users.some(user => user.email.toLocaleLowerCase() === email)) {
      setAuthError("registerEmail", "An account with this email already exists.");
      return;
    }
    try {
      const salt = window.crypto.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
      const passwordHash = await hashPassword(password, salt);
      const user = {
        id: window.crypto.randomUUID ? window.crypto.randomUUID() : `user-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        name,
        email,
        passwordSalt: salt,
        passwordHash,
        createdAt: new Date().toISOString()
      };
      if (!saveGlobalStore(STORAGE.users, [...users, user])) return;
      $("#loginEmail").value = email;
      $("#loginPassword").value = "";
      setAuthView("login");
      showAuthMessage("Your account is ready. Sign in to continue.", "success");
      history.replaceState({ view: "login" }, "", "#login");
    } catch (error) {
      console.error("ExpiryAlert could not create the account.", error);
      showAuthMessage("Account creation needs browser cryptography. Open ExpiryAlert on localhost or HTTPS and try again.", "error", "registerMessage");
    }
  }

  async function loginAccount(event) {
    event.preventDefault();
    clearAuthErrors("loginForm");
    const email = $("#loginEmail").value.trim().toLocaleLowerCase();
    const password = $("#loginPassword").value;
    let valid = true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setAuthError("loginEmail", "Enter a valid email address."); valid = false; }
    if (!password) { setAuthError("loginPassword", "Enter your password."); valid = false; }
    if (!valid) return;

    const user = getRegisteredUsers().find(item => item.email.toLocaleLowerCase() === email);
    if (!user) {
      showAuthMessage("Email or password is incorrect.", "error");
      return;
    }
    try {
      const passwordHash = await hashPassword(password, user.passwordSalt);
      if (passwordHash !== user.passwordHash) {
        showAuthMessage("Email or password is incorrect.", "error");
        return;
      }
      if (!saveSession(user, $("#rememberMe").checked)) return;
      $("#loginPassword").value = "";
      showAuthenticatedApp(user, "dashboard", true);
    } catch (error) {
      console.error("ExpiryAlert could not verify the account password.", error);
      showAuthMessage("Secure sign-in is unavailable. Open ExpiryAlert on localhost or HTTPS and try again.", "error");
    }
  }

  function logout() {
    if (!window.confirm("Log out of ExpiryAlert? Your account and saved products will stay on this device.")) return;
    clearSession();
    state.user = null;
    state.products = [];
    state.notifications = [];
    state.reminders = [];
    state.preferences = { ...DEFAULT_PREFERENCES };
    $("#appShell").hidden = true;
    $("#loginPassword").value = "";
    $("#loginEmail").value = "";
    setAuthView("login");
    showAuthMessage("", "");
    history.replaceState({ view: "login" }, "", "#login");
  }

  function persistProducts() { return saveStore(STORAGE.products, state.products); }
  function persistNotifications() { return saveStore(STORAGE.notifications, state.notifications); }
  function persistReminders() { return saveStore(STORAGE.reminders, state.reminders); }
  function persistPreferences() { return saveStore(STORAGE.preferences, state.preferences); }

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function localDateString(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function getDaysUntilExpiry(product, now = new Date()) {
    if (!product || !/^\d{4}-\d{2}-\d{2}$/.test(product.expiryDate || "")) return Number.NaN;
    const [year, month, day] = product.expiryDate.split("-").map(Number);
    const expiry = Date.UTC(year, month - 1, day);
    const today = localDateString(now).split("-").map(Number);
    const todayUTC = Date.UTC(today[0], today[1] - 1, today[2]);
    return Math.round((expiry - todayUTC) / 86400000);
  }

  function getStatus(product, now = new Date()) {
    const days = getDaysUntilExpiry(product, now);
    if (!Number.isFinite(days)) return { key: "unknown", label: "Date unavailable", days };
    if (days < 0) return { key: "expired", label: "Expired", days };
    if (days === 0) return { key: "today", label: "Expires today", days };
    if (days === 1) return { key: "tomorrow", label: "Expires tomorrow", days };
    if (days <= 7) return { key: "soon", label: "Expiring soon", days };
    return { key: "safe", label: "Safe", days };
  }

  function formatDate(dateString) {
    if (!dateString || !/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return "—";
    const [year, month, day] = dateString.split("-").map(Number);
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(year, month - 1, day));
  }

  function relativeExpiry(product) {
    const { days, key } = getStatus(product);
    if (key === "today") return "Today";
    if (key === "tomorrow") return "Tomorrow";
    if (key === "expired") return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} ago`;
    if (key === "unknown") return "Date unavailable";
    return `In ${days} days`;
  }

  function statusBadge(product) {
    const status = getStatus(product);
    const labels = { today: "Expires today", tomorrow: "Tomorrow", soon: "Expiring soon", safe: "Safe", expired: "Expired", unknown: "Unknown" };
    return `<span class="status-badge status-${status.key}">${escapeHTML(labels[status.key] || status.label)}</span>`;
  }

  function showToast(message, type = "success") {
    const region = $("#toastRegion");
    if (!region) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type === "error" ? "error" : type === "warning" ? "warning" : ""}`;
    toast.textContent = message;
    region.append(toast);
    window.setTimeout(() => toast.remove(), 4200);
  }

  function emptyState(title, message, icon = "✳") {
    return `<div class="empty-state"><span class="empty-state-icon">${icon}</span><strong>${escapeHTML(title)}</strong><p>${escapeHTML(message)}</p></div>`;
  }

  function getProductImage(product, compact = false) {
    if (product.image) return `<img src="${escapeHTML(product.image)}" alt="">`;
    return CATEGORY_ICONS[product.category] || (compact ? "▦" : "◍");
  }

  function sortedByExpiry(products, direction = 1) {
    return [...products].sort((a, b) => {
      const diff = (a.expiryDate || "").localeCompare(b.expiryDate || "");
      return diff === 0 ? (a.name || "").localeCompare(b.name || "") : diff * direction;
    });
  }

  function renderStats() {
    const counts = { total: state.products.length, safe: 0, soon: 0, expired: 0 };
    for (const product of state.products) {
      const status = getStatus(product).key;
      if (status === "safe") counts.safe++;
      else if (status === "soon" || status === "tomorrow" || status === "today") counts.soon++;
      else if (status === "expired") counts.expired++;
    }
    $("#statTotal").textContent = counts.total;
    $("#statSafe").textContent = counts.safe;
    $("#statSoon").textContent = counts.soon;
    $("#statExpired").textContent = counts.expired;
    $("#navProductCount").textContent = counts.total;
    $("#navExpiringDot").classList.toggle("visible", counts.soon > 0);
    const unread = state.notifications.filter(item => !item.read).length;
    $("#navUnreadCount").textContent = unread;
    $("#navUnreadCount").style.display = unread ? "grid" : "none";
    $("#bellDot").classList.toggle("visible", unread > 0);
  }

  function renderDashboard() {
    renderStats();
    const tomorrowProducts = state.products.filter(product => getDaysUntilExpiry(product) === 1);
    $("#dashboardUrgent").innerHTML = tomorrowProducts.length
      ? `<div class="urgent-banner" role="alert"><span>!</span><div><strong>Use soon: ${tomorrowProducts.map(product => escapeHTML(product.name)).join(", ")} expire${tomorrowProducts.length === 1 ? "s" : ""} tomorrow.</strong><p>We've added an urgent reminder to your notification history.</p></div></div>`
      : "";
    const recent = [...state.products].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")).slice(0, 4);
    $("#recentProducts").innerHTML = recent.length ? recent.map(product => `
      <div class="product-row list-row">
        <div class="product-thumb">${getProductImage(product, true)}</div>
        <div class="product-row-copy"><strong>${escapeHTML(product.name)}</strong><small>${escapeHTML(product.category)} · ${escapeHTML(product.quantity)} ${escapeHTML(product.unit)}</small></div>
        ${statusBadge(product)}
      </div>`).join("") : emptyState("Nothing on your list yet", "Add your first product and we'll help you keep an eye on it.");

    const upcoming = sortedByExpiry(state.products.filter(product => {
      const days = getDaysUntilExpiry(product);
      return days >= 0 && days <= 7;
    })).slice(0, 4);
    $("#dashboardSoon").innerHTML = upcoming.length ? upcoming.map(product => `
      <div class="product-row list-row">
        <div class="product-thumb">${getProductImage(product, true)}</div>
        <div class="product-row-copy"><strong>${escapeHTML(product.name)}</strong><small>${escapeHTML(product.category)}</small></div>
        <span class="row-expiry">${escapeHTML(relativeExpiry(product))}</span>
      </div>`).join("") : emptyState("All clear for now", "Products expiring within the next week will show up here.", "✓");

    const enabled = state.preferences.notificationsEnabled;
    $("#notificationCalloutTitle").textContent = enabled ? "Reminders are switched on" : "A gentle nudge, right on time";
    $("#notificationCalloutText").textContent = enabled
      ? "We'll check for expiry reminders while this website is open."
      : "Enable reminders to get a heads-up while ExpiryAlert is open.";
    $("#notificationCalloutButton").textContent = enabled ? "Manage settings →" : "Set up reminders →";
  }

  function buildProductCard(product, options = {}) {
    const status = getStatus(product);
    const urgent = status.key === "tomorrow" || status.key === "today";
    const useFirst = options.useFirst ? `<span class="use-first">USE FIRST</span>` : "";
    const expiryNote = status.key === "expired"
      ? `${Math.abs(status.days)} day${Math.abs(status.days) === 1 ? "" : "s"} ago`
      : escapeHTML(relativeExpiry(product));
    const disposed = product.disposed ? `<span class="use-first">DISPOSED</span>` : "";
    const canDispose = status.key === "expired" && !product.disposed;
    return `<article class="product-card ${urgent ? "urgent-card" : ""}">
      <div class="product-card-top">
        <div class="product-thumb">${getProductImage(product)}</div>
        <div class="product-card-main"><h3>${escapeHTML(product.name)}</h3><span class="product-category">${escapeHTML(product.category)}</span></div>
        <button class="card-menu" data-action="edit" data-id="${escapeHTML(product.id)}" aria-label="Edit ${escapeHTML(product.name)}">···</button>
      </div>
      ${statusBadge(product)}
      <div class="card-details">
        <div><div class="card-detail-label">QUANTITY</div><div class="card-detail-value">${escapeHTML(product.quantity)} ${escapeHTML(product.unit)}</div></div>
        <div><div class="card-detail-label">PURCHASED</div><div class="card-detail-value">${escapeHTML(formatDate(product.purchaseDate))}</div></div>
        <div><div class="card-detail-label">EXPIRES</div><div class="card-detail-value">${escapeHTML(formatDate(product.expiryDate))}</div></div>
        <div><div class="card-detail-label">EXPIRY IN</div><div class="card-detail-value">${expiryNote}</div></div>
      </div>
      <div class="card-footer">${useFirst || disposed}<span class="card-actions">
        ${canDispose ? `<button class="icon-action" data-action="dispose" data-id="${escapeHTML(product.id)}" title="Mark as disposed">Mark disposed</button>` : ""}
        <button class="icon-action" data-action="edit" data-id="${escapeHTML(product.id)}" title="Edit product">Edit</button>
        <button class="icon-action delete" data-action="delete" data-id="${escapeHTML(product.id)}" title="Delete product">Delete</button>
      </span></div>
    </article>`;
  }

  function renderProductList() {
    const search = $("#productSearch").value.trim().toLocaleLowerCase();
    const category = $("#categoryFilter").value;
    const statusFilter = $("#statusFilter").value;
    const sort = $("#sortProducts").value;
    let products = state.products.filter(product => {
      if (!String(product.name || "").toLocaleLowerCase().includes(search)) return false;
      if (category && product.category !== category) return false;
      if (statusFilter && getStatus(product).key !== statusFilter) return false;
      return true;
    });
    if (sort === "expiry-desc") products.sort((a, b) => (b.expiryDate || "").localeCompare(a.expiryDate || ""));
    else if (sort === "name-asc") products.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    else if (sort === "name-desc") products.sort((a, b) => (b.name || "").localeCompare(a.name || ""));
    else products = sortedByExpiry(products);
    $("#productResultLabel").textContent = `Showing ${products.length} of ${state.products.length} product${state.products.length === 1 ? "" : "s"}`;
    $("#allProductsGrid").innerHTML = products.length ? products.map(product => buildProductCard(product)).join("") : emptyState(
      state.products.length ? "No matching products" : "Your inventory is empty",
      state.products.length ? "Try changing the search or filters." : "Add a product to start building your inventory."
    );
  }

  function renderExpiring() {
    const products = sortedByExpiry(state.products.filter(product => {
      const days = getDaysUntilExpiry(product);
      return days >= 0 && days <= 7;
    }));
    $("#expiringTotal").textContent = products.length;
    const urgent = products.filter(product => {
      const days = getDaysUntilExpiry(product);
      return days === 0 || days === 1;
    });
    $("#expiringUrgent").innerHTML = urgent.length ? `<div class="urgent-banner"><span>!</span><div><strong>${urgent.length} product${urgent.length === 1 ? "" : "s"} need${urgent.length === 1 ? "s" : ""} your attention soon</strong><p>${urgent.map(product => `${escapeHTML(product.name)} (${getDaysUntilExpiry(product) === 0 ? "today" : "tomorrow"})`).join(" · ")}</p></div></div>` : "";
    const nearest = products[0]?.id;
    $("#expiringProducts").innerHTML = products.length ? products.map(product => buildProductCard(product, { useFirst: product.id === nearest })).join("") : emptyState(
      "Nothing expiring this week",
      "Products expiring within the next 7 days will appear here.",
      "✓"
    );
  }

  function renderExpired() {
    const products = sortedByExpiry(state.products.filter(product => getDaysUntilExpiry(product) < 0));
    $("#expiredTotal").textContent = products.length;
    $("#expiredProducts").innerHTML = products.length ? products.map(product => buildProductCard(product)).join("") : emptyState(
      "No expired products",
      "That's one less thing to worry about. We'll keep checking your list.",
      "✓"
    );
  }

  function renderNotifications() {
    const items = [...state.notifications].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    const unread = items.filter(item => !item.read).length;
    $("#notificationListSummary").textContent = `${items.length} reminder${items.length === 1 ? "" : "s"}${unread ? ` · ${unread} unread` : ""}`;
    $("#markAllReadButton").disabled = unread === 0;
    $("#markAllReadButton").style.opacity = unread ? "1" : ".55";
    $("#notificationList").innerHTML = items.length ? items.map(item => {
      const date = new Date(item.createdAt);
      const dateLabel = Number.isNaN(date.getTime()) ? "Date unavailable" : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
      return `<div class="notification-item">
        <span class="notification-icon ${item.reminderType === "1-day" ? "urgent" : ""}">${item.reminderType === "1-day" ? "!" : "◷"}</span>
        <div class="notification-copy"><strong>${escapeHTML(item.productName)} — ${escapeHTML(item.message)}</strong>
          <p>${escapeHTML(item.reminderType === "1-day" ? "Tomorrow reminder" : `${escapeHTML(item.days)}-day reminder`)}</p>
          <div class="notification-meta">${!item.read ? '<span class="unread-indicator"></span><span>Unread</span><span>·</span>' : "<span>Read</span><span>·</span>"}<span>${escapeHTML(dateLabel)}</span></div>
        </div>
        <span class="notification-actions">${!item.read ? `<button class="text-button" data-action="read-notification" data-id="${escapeHTML(item.id)}">Mark read</button>` : ""}<button class="icon-action delete" data-action="delete-notification" data-id="${escapeHTML(item.id)}" aria-label="Delete notification">×</button></span>
      </div>`;
    }).join("") : emptyState("No reminders yet", "When a product is nearing expiry, its reminder will appear here.", "♧");
  }

  function renderSettings() {
    $("#notificationsToggle").checked = Boolean(state.preferences.notificationsEnabled);
    $("#alarmToggle").checked = Boolean(state.preferences.alarmEnabled);
    const permission = ("Notification" in window) ? Notification.permission : "unsupported";
    $("#permissionStatus").textContent = permission === "unsupported" ? "Not supported" : permission[0].toUpperCase() + permission.slice(1);
    $("#permissionIndicator").className = `permission-indicator ${permission === "granted" ? "allowed" : permission === "denied" ? "denied" : permission === "default" ? "default" : ""}`;
    $("#permissionButton").textContent = permission === "granted" ? "Permission granted" : permission === "denied" ? "Permission denied" : "Request permission";
    $("#permissionButton").disabled = permission === "granted" || permission === "denied" || permission === "unsupported";
  }

  function renderAll() {
    renderDashboard();
    renderProductList();
    renderExpiring();
    renderExpired();
    renderNotifications();
    renderSettings();
  }

  function navigate(page, updateHistory = true) {
    if (!state.user) {
      $("#appShell").hidden = true;
      setAuthView("login");
      return;
    }
    if (!$("#page-" + page)) return;
    state.currentPage = page;
    if (updateHistory && window.location.hash !== `#${page}`) history.pushState({ page }, "", `#${page}`);
    $$(".page").forEach(section => section.classList.toggle("active", section.id === `page-${page}`));
    $$(".nav-item[data-nav]").forEach(button => button.classList.toggle("active", button.dataset.nav === page));
    $("#pageBreadcrumb").textContent = ({ dashboard: "Dashboard", products: "All Products", expiring: "Expiring Soon", expired: "Expired Products", notifications: "Notifications", settings: "Settings" })[page] || page;
    $("#sidebar").classList.remove("open");
    $("#mobileBackdrop").classList.remove("show");
    if (page === "notifications") renderNotifications();
    if (page === "settings") renderSettings();
  }

  function openProductDialog(product = null) {
    const form = $("#productForm");
    form.reset();
    clearFormErrors();
    state.imageData = product?.image || "";
    $("#productId").value = product?.id || "";
    $("#formTitle").textContent = product ? "Edit product" : "Add a product";
    $("#formEyebrow").textContent = product ? "UPDATE YOUR INVENTORY" : "ADD TO YOUR INVENTORY";
    $("#saveProductButton").textContent = product ? "Save changes" : "Save product";
    $("#productName").value = product?.name || "";
    $("#productCategory").value = product?.category || "";
    $("#productQuantity").value = product?.quantity ?? "";
    $("#productUnit").value = product?.unit || "item(s)";
    $("#purchaseDate").value = product?.purchaseDate || localDateString();
    $("#expiryDate").value = product?.expiryDate || "";
    $("#imageUploadText").textContent = product?.image ? "Choose a different image" : "Choose an image from your device";
    $("#imagePreviewWrap").innerHTML = product?.image ? `<img class="image-preview" src="${escapeHTML(product.image)}" alt="Product preview">` : "";
    $("#productDialog").showModal();
    $("#productName").focus();
  }

  function clearFormErrors() {
    $$(".field-error").forEach(error => { error.textContent = ""; });
    $$(".form-field input, .form-field select").forEach(input => input.removeAttribute("aria-invalid"));
  }

  function setFieldError(fieldId, message) {
    const error = $(`#${fieldId}Error`);
    const inputId = fieldId === "quantity" ? "productQuantity" : fieldId === "name" ? "productName" : fieldId === "category" ? "productCategory" : fieldId;
    if (error) error.textContent = message;
    const input = $(`#${inputId}`);
    if (input) input.setAttribute("aria-invalid", "true");
  }

  function validateProductForm() {
    clearFormErrors();
    const name = $("#productName").value.trim();
    const category = $("#productCategory").value;
    const quantity = Number($("#productQuantity").value);
    const purchaseDate = $("#purchaseDate").value;
    const expiryDate = $("#expiryDate").value;
    let valid = true;
    if (!name) { setFieldError("name", "Enter a product name."); valid = false; }
    if (!CATEGORIES.includes(category)) { setFieldError("category", "Choose a category."); valid = false; }
    if (!Number.isFinite(quantity) || quantity <= 0) { setFieldError("quantity", "Enter a quantity greater than zero."); valid = false; }
    if (!purchaseDate) { setFieldError("purchaseDate", "Choose a purchase date."); valid = false; }
    if (!expiryDate) { setFieldError("expiryDate", "Choose an expiry date."); valid = false; }
    if (purchaseDate && expiryDate && expiryDate < purchaseDate) { setFieldError("expiryDate", "Expiry date cannot be before the purchase date."); valid = false; }
    return valid;
  }

  function saveProduct(event) {
    event.preventDefault();
    if (!validateProductForm()) return;
    const id = $("#productId").value || (crypto.randomUUID ? crypto.randomUUID() : `product-${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const existing = state.products.find(product => product.id === id);
    const product = {
      id,
      name: $("#productName").value.trim(),
      category: $("#productCategory").value,
      purchaseDate: $("#purchaseDate").value,
      expiryDate: $("#expiryDate").value,
      quantity: Number($("#productQuantity").value),
      unit: $("#productUnit").value,
      image: state.imageData || "",
      createdAt: existing?.createdAt || new Date().toISOString(),
      isDemo: Boolean(existing?.isDemo),
      disposed: Boolean(existing?.disposed)
    };
    const updated = existing
      ? state.products.map(item => item.id === id ? product : item)
      : [...state.products, product];
    const oldProducts = state.products;
    state.products = updated;
    if (!persistProducts()) { state.products = oldProducts; return; }
    $("#productDialog").close();
    renderAll();
    showToast(existing ? "Product details updated." : "Product added to your inventory.");
  }

  function findProduct(id) { return state.products.find(product => product.id === id); }

  function deleteProduct(id) {
    const product = findProduct(id);
    if (!product || !window.confirm(`Delete "${product.name}" from your products? This cannot be undone.`)) return;
    const previous = state.products;
    state.products = state.products.filter(item => item.id !== id);
    if (!persistProducts()) { state.products = previous; return; }
    renderAll();
    showToast("Product deleted.");
  }

  function disposeProduct(id) {
    const product = findProduct(id);
    if (!product || product.disposed) return;
    product.disposed = true;
    if (!persistProducts()) { product.disposed = false; return; }
    renderAll();
    showToast(`${product.name} marked as disposed.`);
  }

  function addNotification(product, days) {
    const tomorrow = days === 1;
    const message = tomorrow
      ? `${product.name} expires tomorrow! Please use it soon.`
      : `${product.name} will expire in ${days} days.`;
    const entry = {
      id: crypto.randomUUID ? crypto.randomUUID() : `notice-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      productId: product.id,
      productName: product.name,
      message,
      days,
      reminderType: tomorrow ? "1-day" : `${days}-day`,
      createdAt: new Date().toISOString(),
      read: false
    };
    state.notifications.unshift(entry);
    state.notifications = state.notifications.slice(0, 250);
    persistNotifications();
    renderStats();
    renderNotifications();

    if (state.preferences.notificationsEnabled && "Notification" in window && Notification.permission === "granted") {
      try { new Notification("ExpiryAlert reminder", { body: message, tag: `expiry-${product.id}-${days}` }); }
      catch (error) { console.warn("Could not show browser notification.", error); showToast(message, tomorrow ? "warning" : "success"); }
    } else {
      showToast(message, tomorrow ? "warning" : "success");
    }
    if (tomorrow && state.preferences.alarmEnabled) playAlarm();
  }

  function checkReminders() {
    if (!state.user || !state.preferences.notificationsEnabled) return;
    const todayKey = localDateString();
    let changed = false;
    for (const product of state.products) {
      const days = getDaysUntilExpiry(product);
      if (days < 1 || days > 7) continue;
      const key = `${product.id}:${todayKey}:${days}`;
      if (state.reminders.includes(key)) continue;
      state.reminders.push(key);
      changed = true;
      addNotification(product, days);
    }
    if (changed) {
      state.reminders = state.reminders.slice(-2000);
      persistReminders();
      renderStats();
    }
  }

  function playAlarm() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) { showToast("This browser does not support alarm sound.", "warning"); return; }
      const context = new AudioContextClass();
      const master = context.createGain();
      master.gain.setValueAtTime(0.0001, context.currentTime);
      master.gain.exponentialRampToValueAtTime(0.18, context.currentTime + 0.03);
      master.gain.setValueAtTime(0.18, context.currentTime + 1.15);
      master.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 1.3);
      master.connect(context.destination);
      [0, 0.42, 0.84].forEach((offset, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = index % 2 === 0 ? 880 : 660;
        gain.gain.value = 0.6;
        oscillator.connect(gain);
        gain.connect(master);
        oscillator.start(context.currentTime + offset);
        oscillator.stop(context.currentTime + offset + 0.28);
      });
      window.setTimeout(() => context.close().catch(error => console.warn("Could not close alarm audio context.", error)), 1600);
    } catch (error) {
      console.warn("Could not play alarm sound.", error);
      showToast("The alarm couldn't be played. Check your browser's audio settings.", "warning");
    }
  }

  async function enableNotifications() {
    state.preferences.notificationsEnabled = true;
    persistPreferences();
    if ("Notification" in window && Notification.permission === "default") {
      try {
        const permission = await Notification.requestPermission();
        showToast(permission === "granted" ? "Browser reminders enabled." : "In-app reminders are enabled; browser permission was not granted.", permission === "granted" ? "success" : "warning");
      } catch (error) {
        console.warn("Browser notification permission request failed.", error);
        showToast("In-app reminders are enabled, but browser permission could not be requested.", "warning");
      }
    } else if (!("Notification" in window)) {
      showToast("Browser notifications aren't supported. In-app reminders will still appear.", "warning");
    } else if (Notification.permission === "denied") {
      showToast("Browser notifications are blocked. In-app reminders will still appear.", "warning");
    }
    renderSettings();
    renderDashboard();
    checkReminders();
  }

  function markNotificationRead(id) {
    const item = state.notifications.find(notification => notification.id === id);
    if (!item) return;
    item.read = true;
    persistNotifications();
    renderAll();
  }

  function clearNotifications() {
    if (!state.notifications.length) { showToast("Notification history is already empty.", "warning"); return; }
    if (!window.confirm("Clear all notification history? This cannot be undone.")) return;
    state.notifications = [];
    persistNotifications();
    renderAll();
    showToast("Notification history cleared.");
  }

  function loadDemoData() {
    const today = new Date();
    const plusDays = count => {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + count);
      return localDateString(date);
    };
    const samples = [
      { name: "Fresh strawberries", category: "Food & Groceries", quantity: 1, unit: "pack(s)", days: 1 },
      { name: "Oat milk", category: "Food & Groceries", quantity: 2, unit: "bottle(s)", days: 4 },
      { name: "Daily moisturizer", category: "Cosmetics", quantity: 1, unit: "item(s)", days: 18 },
      { name: "Herbal tea", category: "Food & Groceries", quantity: 1, unit: "box(es)", days: -2 },
      { name: "Hand soap", category: "Personal Care", quantity: 2, unit: "item(s)", days: 45 }
    ];
    const existingDemoNames = new Set(state.products.filter(product => product.isDemo).map(product => product.name));
    const now = new Date().toISOString();
    for (const sample of samples) {
      if (existingDemoNames.has(sample.name)) continue;
      state.products.push({
        id: crypto.randomUUID ? crypto.randomUUID() : `demo-${Date.now()}-${Math.random().toString(16).slice(2)}`,
        name: sample.name, category: sample.category, quantity: sample.quantity, unit: sample.unit,
        purchaseDate: plusDays(-20), expiryDate: plusDays(sample.days), image: "", createdAt: now, isDemo: true, disposed: false
      });
    }
    if (!persistProducts()) return;
    renderAll();
    showToast("Demo products added. You can remove them from Settings.");
  }

  function removeDemoData() {
    const demos = state.products.filter(product => product.isDemo);
    if (!demos.length) { showToast("There are no demo products to remove.", "warning"); return; }
    if (!window.confirm(`Remove ${demos.length} demo product${demos.length === 1 ? "" : "s"}? Your own products will stay.`)) return;
    const removedIds = new Set(demos.map(product => product.id));
    const oldProducts = state.products;
    const oldReminders = state.reminders;
    state.products = state.products.filter(product => !product.isDemo);
    state.reminders = state.reminders.filter(key => ![...removedIds].some(id => key.startsWith(`${id}:`)));
    if (!persistProducts() || !persistReminders()) { state.products = oldProducts; state.reminders = oldReminders; return; }
    renderAll();
    showToast("Demo products removed.");
  }

  function clearAllProductData() {
    if (!state.products.length && !state.reminders.length) { showToast("There is no product data to clear.", "warning"); return; }
    if (!window.confirm("Clear all products and reminder history? This cannot be undone.")) return;
    const oldProducts = state.products;
    const oldReminders = state.reminders;
    state.products = [];
    state.reminders = [];
    if (!persistProducts() || !persistReminders()) { state.products = oldProducts; state.reminders = oldReminders; return; }
    renderAll();
    showToast("All product data and reminder history cleared.");
  }

  function initializeSelects() {
    $("#productCategory").insertAdjacentHTML("beforeend", CATEGORIES.map(category => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join(""));
    $("#categoryFilter").insertAdjacentHTML("beforeend", CATEGORIES.map(category => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join(""));
  }

  function initialize() {
    initializeSelects();
    $("#todayLabel").textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date());
    document.addEventListener("click", event => {
      const authView = event.target.closest("[data-auth-view]");
      if (authView) {
        const view = authView.dataset.authView;
        setAuthView(view);
        history.pushState({ view }, "", `#${view}`);
        return;
      }
      const passwordToggle = event.target.closest("[data-toggle-password]");
      if (passwordToggle) {
        const input = $(`#${passwordToggle.dataset.togglePassword}`);
        const showing = input.type === "password";
        input.type = showing ? "text" : "password";
        passwordToggle.textContent = showing ? "Hide" : "Show";
        return;
      }
      const nav = event.target.closest("[data-nav]");
      if (nav) { event.preventDefault(); navigate(nav.dataset.nav); return; }
      const action = event.target.closest("[data-action]");
      if (!action) return;
      if (action.dataset.action === "quick-add") openProductDialog();
      else if (action.dataset.action === "edit") {
        const product = findProduct(action.dataset.id);
        if (product) openProductDialog(product);
      } else if (action.dataset.action === "delete") deleteProduct(action.dataset.id);
      else if (action.dataset.action === "dispose") disposeProduct(action.dataset.id);
      else if (action.dataset.action === "read-notification") markNotificationRead(action.dataset.id);
      else if (action.dataset.action === "delete-notification") {
        state.notifications = state.notifications.filter(item => item.id !== action.dataset.id);
        persistNotifications();
        renderAll();
        showToast("Notification removed.");
      } else if (action.dataset.action === "notification-setup") navigate("settings");
    });

    $("#menuButton").addEventListener("click", () => {
      $("#sidebar").classList.add("open");
      $("#mobileBackdrop").classList.add("show");
    });
    $("#mobileBackdrop").addEventListener("click", () => {
      $("#sidebar").classList.remove("open");
      $("#mobileBackdrop").classList.remove("show");
    });
    $("#productForm").addEventListener("submit", saveProduct);
    $("#loginForm").addEventListener("submit", loginAccount);
    $("#registerForm").addEventListener("submit", registerAccount);
    $("#logoutButton").addEventListener("click", logout);
    $("#closeDialogButton").addEventListener("click", () => $("#productDialog").close());
    $("#cancelDialogButton").addEventListener("click", () => $("#productDialog").close());
    $("#productDialog").addEventListener("click", event => {
      if (event.target === $("#productDialog")) $("#productDialog").close();
    });
    $("#productImage").addEventListener("change", event => {
      const file = event.target.files?.[0];
      $("#imageError").textContent = "";
      if (!file) return;
      if (!file.type.startsWith("image/")) { $("#imageError").textContent = "Choose a valid image file."; event.target.value = ""; return; }
      if (file.size > 2 * 1024 * 1024) { $("#imageError").textContent = "Image must be 2 MB or smaller."; event.target.value = ""; return; }
      const reader = new FileReader();
      reader.onload = () => {
        state.imageData = String(reader.result);
        $("#imagePreviewWrap").innerHTML = `<img class="image-preview" src="${escapeHTML(state.imageData)}" alt="Product preview">`;
        $("#imageUploadText").textContent = file.name;
      };
      reader.onerror = () => { $("#imageError").textContent = "Couldn't read that image. Try another file."; };
      reader.readAsDataURL(file);
    });
    ["productName", "productCategory", "productQuantity", "purchaseDate", "expiryDate"].forEach(id => {
      $(`#${id}`).addEventListener("input", () => {
        const errorId = id === "productName" ? "nameError" : id === "productCategory" ? "categoryError" : id === "productQuantity" ? "quantityError" : `${id}Error`;
        const error = $(`#${errorId}`);
        if (error) error.textContent = "";
        $(`#${id}`).removeAttribute("aria-invalid");
      });
    });
    $("#productSearch").addEventListener("input", renderProductList);
    $("#categoryFilter").addEventListener("change", renderProductList);
    $("#statusFilter").addEventListener("change", renderProductList);
    $("#sortProducts").addEventListener("change", renderProductList);
    $("#notificationsToggle").addEventListener("change", event => {
      if (event.target.checked) enableNotifications();
      else {
        state.preferences.notificationsEnabled = false;
        persistPreferences();
        renderSettings();
        renderDashboard();
        showToast("Expiry reminders disabled.", "warning");
      }
    });
    $("#alarmToggle").addEventListener("change", event => {
      state.preferences.alarmEnabled = event.target.checked;
      persistPreferences();
      showToast(event.target.checked ? "Alarm sound enabled." : "Alarm sound muted.");
    });
    $("#permissionButton").addEventListener("click", async () => {
      if (!("Notification" in window)) return;
      try { await Notification.requestPermission(); renderSettings(); }
      catch (error) { console.warn("Browser notification permission request failed.", error); showToast("Couldn't request browser notification permission.", "error"); }
    });
    $("#testAlarmButton").addEventListener("click", playAlarm);
    $("#clearProductsButton").addEventListener("click", clearAllProductData);
    $("#loadDemoButton").addEventListener("click", loadDemoData);
    $("#removeDemoButton").addEventListener("click", removeDemoData);
    $("#clearNotificationsButton").addEventListener("click", clearNotifications);
    $("#settingsClearNotificationsButton").addEventListener("click", clearNotifications);
    $("#markAllReadButton").addEventListener("click", () => {
      state.notifications.forEach(item => { item.read = true; });
      persistNotifications();
      renderAll();
      showToast("All notifications marked as read.");
    });
    window.addEventListener("focus", checkReminders);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) checkReminders(); });
    window.addEventListener("popstate", routeAfterHistoryChange);
    window.addEventListener("hashchange", routeAfterHistoryChange);
    window.setInterval(checkReminders, 60_000);
    const savedUser = readSession();
    if (savedUser) {
      const allowedPages = ["dashboard", "products", "expiring", "expired", "notifications", "settings"];
      const requestedPage = window.location.hash.slice(1);
      showAuthenticatedApp(savedUser, allowedPages.includes(requestedPage) ? requestedPage : "dashboard", false);
      if (!allowedPages.includes(requestedPage)) history.replaceState({ page: "dashboard" }, "", "#dashboard");
    } else {
      const requestedView = window.location.hash.slice(1) === "register" ? "register" : "login";
      setAuthView(requestedView);
      history.replaceState({ view: requestedView }, "", `#${requestedView}`);
    }
  }

  initialize();
})();
