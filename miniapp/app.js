const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const launchParams = new URLSearchParams(window.location.hash.slice(1));
const initData = tg?.initData || launchParams.get("tgWebAppData") || "";
const page = document.getElementById("page");
const pageTitle = document.getElementById("pageTitle");
const navItems = [...document.querySelectorAll(".nav-item[data-tab]")];
const tabTitles = {
  home: "Asosiy",
  orders: "Buyurtmalar",
  create: "Buyurtma berish",
  history: "Buyurtmalar tarixi",
  profile: "Profil",
  admin: "Admin Panel",
};
const languageNames = { uz: "O‘zbekcha", rus: "Русский", eng: "English" };
const statusNames = {
  pending: "Kutilmoqda",
  processing: "Jarayonda",
  completed: "Yakunlangan",
  cancelled: "Bekor qilingan",
};

let activeTab = "home";
let allOrders = [];
let profile = null;
let loadError = "";
let notice = "";
let adminData = null;
let adminError = "";

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
      "X-Telegram-Init-Data": initData,
    },
  });
  let data;
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    throw new Error(data.error || data.detail || `Server xatosi (${response.status})`);
  }
  return data;
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value ?? "";
  return div.innerHTML;
}

function formatTashkent(value) {
  if (!value) return "Noma'lum";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Noma'lum";
  return new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function goTo(tab) {
  if (!tabTitles[tab]) return;
  activeTab = tab;
  notice = "";
  render();
}

function metric(value, label) {
  return `<div class="metric"><strong>${escapeHtml(value)}</strong><span>${label}</span></div>`;
}

function renderHome() {
  const active = allOrders.filter(order => ["pending", "processing"].includes(order.status));
  const completed = allOrders.filter(order => order.status === "completed").length;
  const doneSubscribers = allOrders.reduce(
    (sum, order) => sum + Number(order.completed_subscribers || 0),
    0,
  );
  return `
    <section class="hero">
      <h2>Buyurtmalaringizni boshqaring</h2>
      <p>Buyurtma holatini kuzating, UPcoin balansingizni tekshiring va yangi buyurtma yarating.</p>
    </section>
    <section class="summary">
      ${metric(profile?.balance ?? 0, "UPcoin balans")}
      ${metric(active.length, "Faol buyurtma")}
      ${metric(doneSubscribers, "Bajarilgan")}
    </section>
    <section class="quick-card">
      <h2 class="section-title">Tezkor amallar</h2>
      <p class="form-hint">Jami ${allOrders.length} ta buyurtma · ${completed} tasi yakunlangan</p>
      <button class="primary-button" type="button" data-navigate="create">＋ Buyurtma berish</button>
    </section>
    <h2 class="section-title">So‘nggi buyurtmalar</h2>
    ${renderOrderList(allOrders.slice(0, 3), "Hozircha buyurtmalar yo‘q")}
  `;
}

function renderOrderList(orders, emptyMessage, filter = "") {
  const needle = filter.trim().toLowerCase();
  const visible = orders.filter(order =>
    `${order.public_id} ${statusNames[order.status] || order.status}`.toLowerCase().includes(needle)
  );
  if (!visible.length) return `<div class="empty">${escapeHtml(emptyMessage)}</div>`;

  return `<div class="orders">${visible.map(order => {
    const percentage = Math.max(0, Math.min(100, Number(order.percentage) || 0));
    return `
      <article class="order" data-order-id="${Number(order.id)}">
        <button class="order-head" type="button" data-order-open aria-expanded="false">
          <div class="order-title">
            <strong>${escapeHtml(order.public_id)}</strong>
            <span>${escapeHtml(statusNames[order.status] || order.status)}</span>
          </div>
          <div class="progress"><i style="width:${percentage}%"></i></div>
          <div class="order-meta">
            <span>Jami: ${Number(order.total_subscribers)}</span>
            <span>Bajarilgan: ${Number(order.completed_subscribers)}</span>
            <span>Qoldi: ${Number(order.remaining_subscribers)}</span>
            <span>${percentage}%</span>
          </div>
        </button>
        <div class="table-wrap">
          <table>
            <thead><tr><th>№</th><th>Telegram Name</th><th>Telegram ID</th><th>Obuna vaqti</th><th>Tekshiruv</th></tr></thead>
            <tbody><tr><td colspan="5">Yuklanmoqda...</td></tr></tbody>
          </table>
        </div>
      </article>
    `;
  }).join("")}</div>`;
}

function renderOrdersTab(mode) {
  const isHistory = mode === "history";
  const selected = isHistory
    ? allOrders.filter(order => ["completed", "cancelled"].includes(order.status))
    : allOrders.filter(order => ["pending", "processing"].includes(order.status));
  const heading = isHistory ? "Yakunlangan va bekor qilingan buyurtmalar" : "Faol buyurtmalar";
  const empty = isHistory ? "Buyurtmalar tarixi hozircha bo‘sh." : "Faol buyurtmalar yo‘q.";
  return `
    <h2 class="section-title">${heading}</h2>
    <label class="search">
      <input id="search" type="search" placeholder="Buyurtma raqami bo‘yicha izlash" aria-label="Buyurtmalarni qidirish">
    </label>
    <div id="orderList">${renderOrderList(selected, empty)}</div>
  `;
}

function renderCreateOrder() {
  return `
    <section class="hero">
      <h2>Yangi buyurtma</h2>
      <p>Obunachilar soni va har bir obunachi uchun UPcoin miqdorini kiriting.</p>
    </section>
    <form id="orderForm" class="form-card">
      <label class="field">
        <span>Obunachilar soni</span>
        <input name="subscribers" type="number" min="1" step="1" inputmode="numeric" placeholder="Masalan, 100" required>
      </label>
      <label class="field">
        <span>Har bir obunachi uchun UPcoin</span>
        <input name="per_subscriber_upcoins" type="number" min="1" step="1" inputmode="numeric" placeholder="Masalan, 2" required>
      </label>
      <p class="total-box">Jami: <strong id="orderTotal">0</strong> UPcoin</p>
      <p class="form-hint">Buyurtma tasdiqlanganda UPcoin balansdan yechiladi.</p>
      <button class="primary-button" type="submit">Buyurtmani yaratish</button>
      <div id="formMessage" aria-live="polite"></div>
    </form>
  `;
}

function renderProfile() {
  if (!profile) return `<div class="empty">Profil ma’lumotlari yuklanmoqda...</div>`;
  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(" ");
  return `
    <section class="hero">
      <h2>${escapeHtml(fullName || "Foydalanuvchi")}</h2>
      <p>Hisobingiz va UPcoin balansingiz haqidagi ma’lumotlar.</p>
    </section>
    <section class="profile-card">
      <div class="profile-row"><span>Telegram username</span><strong>${escapeHtml(profile.username ? `@${profile.username}` : "Ko‘rsatilmagan")}</strong></div>
      <div class="profile-row"><span>Telegram ID</span><strong>${escapeHtml(profile.telegram_id)}</strong></div>
      <div class="profile-row"><span>UPcoin balans</span><strong>${escapeHtml(profile.balance)} UPcoin</strong></div>
      <div class="profile-row"><span>Til</span><strong>${escapeHtml(languageNames[profile.language] || "Tanlanmagan")}</strong></div>
      <div class="profile-row"><span>Ro‘yxatdan o‘tgan</span><strong>${escapeHtml(formatTashkent(profile.registered_at))}</strong></div>
    </section>
    ${profile.is_admin ? `
      <section class="admin-access">
        <div>
          <h2>Admin Panel</h2>
          <p>Buyurtmalar va platforma ko‘rsatkichlarini boshqarish</p>
        </div>
        <button class="primary-button" type="button" data-open-admin>Admin Paneliga kirish</button>
      </section>
    ` : ""}
  `;
}

function renderAdminPanel() {
  if (adminError) {
    return `
      <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
      <div class="empty error">${escapeHtml(adminError)}</div>
    `;
  }
  if (!adminData) return `<div class="empty">Admin ma’lumotlari yuklanmoqda...</div>`;
  const totals = adminData.totals;
  const rows = adminData.orders.map(order => `
    <form class="admin-order-form" data-order-id="${Number(order.id)}">
      <div class="order-title">
        <strong>${escapeHtml(order.public_id)}</strong>
        <span>${escapeHtml(order.first_name || order.username || order.telegram_id)}</span>
      </div>
      <p class="form-hint">${Number(order.completed_subscribers)} / ${Number(order.total_subscribers)} bajarilgan · ${Number(order.total_upcoins)} UPcoin</p>
      <label class="field">
        <span>Bajarilgan obunachilar</span>
        <input name="completed" type="number" min="0" max="${Number(order.total_subscribers)}" step="1" value="${Number(order.completed_subscribers)}" required>
      </label>
      <label class="field">
        <span>Buyurtma holati</span>
        <select name="status">
          ${Object.entries(statusNames).map(([value, label]) =>
            `<option value="${value}" ${order.status === value ? "selected" : ""}>${label}</option>`
          ).join("")}
        </select>
      </label>
      <button class="secondary-button" type="submit">Saqlash</button>
      <div class="admin-order-message" aria-live="polite"></div>
    </form>
  `).join("");
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    <section class="summary admin-summary">
      ${metric(totals.users, "Foydalanuvchilar")}
      ${metric(totals.orders, "Buyurtmalar")}
      ${metric(totals.payments, "To‘lovlar")}
    </section>
    <h2 class="section-title">So‘nggi buyurtmalar</h2>
    ${rows ? `<div class="admin-orders">${rows}</div>` : `<div class="empty">Buyurtmalar mavjud emas.</div>`}
  `;
}

function render() {
  pageTitle.textContent = tabTitles[activeTab];
  navItems.forEach(item => {
    const active = item.dataset.tab === activeTab;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });

  if (!initData) {
    page.innerHTML = `<div class="empty">Mini App’ni Telegram ichidan oching. Shunda profilingiz va buyurtmalaringiz xavfsiz yuklanadi.</div>`;
    return;
  }
  if (loadError) {
    page.innerHTML = `<div class="empty error">${escapeHtml(loadError)}</div>`;
    return;
  }

  if (activeTab === "home") page.innerHTML = renderHome();
  if (activeTab === "orders" || activeTab === "history") page.innerHTML = renderOrdersTab(activeTab);
  if (activeTab === "create") page.innerHTML = renderCreateOrder();
  if (activeTab === "profile") page.innerHTML = renderProfile();
  if (activeTab === "admin") page.innerHTML = renderAdminPanel();

  if (notice) {
    page.insertAdjacentHTML("afterbegin", `<div class="empty">${escapeHtml(notice)}</div>`);
  }
  bindTabActions();
  bindOrderDetails();
  bindSearch();
  bindOrderForm();
  bindAdminForms();
}

function bindTabActions() {
  page.querySelectorAll("[data-navigate]").forEach(button => {
    button.addEventListener("click", () => goTo(button.dataset.navigate));
  });
  page.querySelector("[data-open-admin]")?.addEventListener("click", openAdminPanel);
}

async function openAdminPanel() {
  activeTab = "admin";
  adminData = null;
  adminError = "";
  render();
  try {
    adminData = await api("/api/admin/me/overview");
  } catch (error) {
    adminError = error.message;
  }
  render();
}

function bindAdminForms() {
  page.querySelectorAll(".admin-order-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const message = form.querySelector(".admin-order-message");
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      message.textContent = "";
      try {
        const completed = Number(form.elements.completed.value);
        await api(`/api/admin/me/orders/${form.dataset.orderId}/progress`, {
          method: "POST",
          body: JSON.stringify({
            completed,
            status: form.elements.status.value,
          }),
        });
        notice = "Buyurtma yangilandi.";
        await openAdminPanel();
      } catch (error) {
        message.textContent = error.message;
        message.className = "admin-order-message error";
        button.disabled = false;
      }
    });
  });
}

function bindOrderDetails() {
  page.querySelectorAll("[data-order-open]").forEach(button => {
    button.addEventListener("click", async () => {
      const card = button.closest(".order");
      const isOpen = card.classList.toggle("open");
      button.setAttribute("aria-expanded", String(isOpen));
      if (!isOpen || card.dataset.loaded) return;
      try {
        const data = await api(`/api/me/orders/${card.dataset.orderId}`);
        const rows = data.subscribers.map((subscriber, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(subscriber.telegram_name)}</td>
            <td>${escapeHtml(subscriber.telegram_id ?? "Tasdiqlanmagan")}</td>
            <td>${escapeHtml(formatTashkent(subscriber.joined_at))}</td>
            <td>${escapeHtml(formatTashkent(subscriber.verified_at))}</td>
          </tr>
        `).join("");
        card.querySelector("tbody").innerHTML = rows ||
          `<tr><td colspan="5" class="empty">Obunachilar yo‘q</td></tr>`;
        card.dataset.loaded = "1";
      } catch (error) {
        card.querySelector("tbody").innerHTML =
          `<tr><td colspan="5" class="error">${escapeHtml(error.message)}</td></tr>`;
      }
    });
  });
}

function bindSearch() {
  const search = page.querySelector("#search");
  if (!search) return;
  search.addEventListener("input", () => {
    const selected = activeTab === "history"
      ? allOrders.filter(order => ["completed", "cancelled"].includes(order.status))
      : allOrders.filter(order => ["pending", "processing"].includes(order.status));
    const empty = activeTab === "history" ? "Buyurtmalar tarixi hozircha bo‘sh." : "Faol buyurtmalar yo‘q.";
    page.querySelector("#orderList").innerHTML = renderOrderList(selected, empty, search.value);
    bindOrderDetails();
  });
}

function bindOrderForm() {
  const form = page.querySelector("#orderForm");
  if (!form) return;
  const count = form.elements.subscribers;
  const perSubscriber = form.elements.per_subscriber_upcoins;
  const total = page.querySelector("#orderTotal");
  const updateTotal = () => {
    total.textContent = String((Number(count.value) || 0) * (Number(perSubscriber.value) || 0));
  };
  count.addEventListener("input", updateTotal);
  perSubscriber.addEventListener("input", updateTotal);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector("#formMessage");
    const subscribers = Number(count.value);
    const perCoin = Number(perSubscriber.value);
    if (!Number.isSafeInteger(subscribers) || subscribers < 1 ||
        !Number.isSafeInteger(perCoin) || perCoin < 1) {
      message.textContent = "Musbat butun sonlarni kiriting.";
      message.className = "error";
      return;
    }
    button.disabled = true;
    message.textContent = "";
    try {
      await api("/api/me/orders", {
        method: "POST",
        body: JSON.stringify({
          subscribers,
          per_subscriber_upcoins: perCoin,
        }),
      });
      await loadData();
      activeTab = "orders";
      notice = "Buyurtma yaratildi.";
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "error";
      button.disabled = false;
    }
  });
}

async function loadData() {
  const [ordersData, profileData] = await Promise.all([
    api("/api/me/orders"),
    api("/api/me/profile"),
  ]);
  allOrders = ordersData.orders;
  profile = profileData.profile;
}

navItems.forEach(item => {
  item.addEventListener("click", () => goTo(item.dataset.tab));
});

async function start() {
  if (!initData) {
    document.getElementById("statusDot").classList.add("offline");
    render();
    return;
  }
  try {
    await loadData();
    document.getElementById("statusDot").classList.add("online");
  } catch (error) {
    loadError = error.message;
    document.getElementById("statusDot").classList.add("offline");
  }
  render();
}

start();
