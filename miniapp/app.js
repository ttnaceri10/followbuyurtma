let tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

function readInitData() {
  tg = window.Telegram?.WebApp || tg;
  if (typeof tg?.initData === "string" && tg.initData) return tg.initData;
  const launchParams = [
    new URLSearchParams(window.location.search),
    new URLSearchParams(window.location.hash.slice(1)),
  ];
  for (const params of launchParams) {
    const value = params.get("tgWebAppData");
    if (value) return value;
  }
  return "";
}

let initData = readInitData();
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
let contests = [];
let events = [];
let globalSubscriptions = [];
let subscriptionMessage = "";
let subscriptionMessageIsError = false;
let profile = null;
let referralData = null;
let loadError = "";
let notice = "";
let adminData = null;
let adminError = "";
let adminSection = "overview";
let adminContests = [];
let adminEvents = [];
let adminUsers = [];
let adminUserTotal = 0;
let adminUserQuery = "";
let adminUserOffset = 0;
let adminPromoCodes = [];
let adminSubscriptions = null;
let adminRoles = null;

async function api(path, options = {}) {
  initData = readInitData() || initData;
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
    ${renderGlobalSubscriptions(true)}
    <h2 class="section-title">Tadbirlar</h2>
    ${renderEventCards()}
    <h2 class="section-title">Konkurslar</h2>
    ${renderContestCards()}
    <section class="quick-card">
      <h2 class="section-title">Tezkor amallar</h2>
      <p class="form-hint">Jami ${allOrders.length} ta buyurtma · ${completed} tasi yakunlangan</p>
      <button class="primary-button" type="button" data-navigate="create">＋ Buyurtma berish</button>
    </section>
    <h2 class="section-title">So‘nggi buyurtmalar</h2>
    ${renderOrderList(allOrders.slice(0, 3), "Hozircha buyurtmalar yo‘q")}
  `;
}

function renderEventCards() {
  if (!events.length) return `<div class="empty">Hozircha faol tadbir yo‘q.</div>`;
  return `<div class="contest-list">${events.map(event => `
    <article class="contest-card event-card">
      <h3>${escapeHtml(event.title)}</h3>
      <p>${escapeHtml(event.description || "Tadbir haqida qo‘shimcha ma’lumot yo‘q.")}</p>
      <div class="contest-dates">
        <span>Boshlanishi: ${escapeHtml(formatTashkent(event.starts_at))}</span>
        <span>Tugashi: ${escapeHtml(formatTashkent(event.ends_at))}</span>
      </div>
    </article>
  `).join("")}</div>`;
}

function renderContestCards() {
  if (!contests.length) return `<div class="empty">Hozircha tadbir yoki konkurs yo‘q.</div>`;
  return `<div class="contest-list">${contests.map(contest => {
    const requiredChannels = contest.required_channels || [];
    const optionalChannels = contest.optional_channels || [];
    const channels = requiredChannels.length
      ? `<div class="contest-channels"><strong>Majburiy obuna:</strong>${requiredChannels.map(channel =>
        `<a href="https://t.me/${encodeURIComponent(channel.slice(1))}" target="_blank" rel="noopener noreferrer">${escapeHtml(channel)}</a>`
      ).join("")}</div>`
      : `<p class="form-hint">${optionalChannels.length ? "Majburiy obuna talab qilinmaydi" : "Obuna talabi yo‘q"}</p>`;
    const optionalLinks = optionalChannels.length
      ? `<div class="contest-channels"><strong>Ixtiyoriy obuna:</strong>${optionalChannels.map(channel =>
        `<a href="https://t.me/${encodeURIComponent(channel.slice(1))}" target="_blank" rel="noopener noreferrer">${escapeHtml(channel)}</a>`
      ).join("")}</div>`
      : "";
    const buttonText = contest.joined
      ? "Qatnashyapsiz"
      : contest.can_join ? "Konkursda qatnashish" : "Tez kunda boshlanadi";
    return `
      <article class="contest-card" data-contest-id="${escapeHtml(contest.id)}">
        <div class="contest-title-row">
          <h3>${escapeHtml(contest.title)}</h3>
          <span class="contest-count">${Number(contest.participant_count)} qatnashchi</span>
        </div>
        <p>${escapeHtml(contest.description || "Tadbir haqida qo‘shimcha ma’lumot yo‘q.")}</p>
        <div class="contest-dates">
          <span>Boshlanishi: ${escapeHtml(formatTashkent(contest.starts_at))}</span>
          <span>Tugashi: ${escapeHtml(formatTashkent(contest.ends_at))}</span>
        </div>
        ${channels}
        ${optionalLinks}
        <button class="primary-button" type="button" data-join-contest
          ${contest.joined || !contest.can_join ? "disabled" : ""}>
          ${buttonText}
        </button>
        <div class="contest-message" aria-live="polite"></div>
      </article>
    `;
  }).join("")}</div>`;
}

function renderGlobalSubscriptions(includeOptional) {
  const required = globalSubscriptions.filter(channel => channel.subscription_type === "required");
  const optional = includeOptional
    ? globalSubscriptions.filter(channel => channel.subscription_type === "optional")
    : [];
  if (!required.length && !optional.length) return "";
  const channelLinks = channels => channels.map(channel => `
    <a href="https://t.me/${encodeURIComponent(channel.chat_username.slice(1))}"
      target="_blank" rel="noopener noreferrer">${escapeHtml(channel.chat_username)}</a>
  `).join("");
  return `
    <section class="subscription-card">
      <h2>${required.length ? "Xizmat uchun majburiy obuna" : "Ixtiyoriy obunalar"}</h2>
      ${required.length ? `
        <p class="form-hint">Davom etish uchun quyidagi kanal/guruhlarga obuna bo‘ling:</p>
        <div class="subscription-links">${channelLinks(required)}</div>
      ` : ""}
      ${optional.length ? `
        <p class="form-hint">Qo‘llab-quvvatlash uchun ixtiyoriy obuna bo‘ling:</p>
        <div class="subscription-links">${channelLinks(optional)}</div>
      ` : ""}
      ${required.length ? `
        <button class="secondary-button" type="button" data-check-subscriptions>A’zolikni tekshirish</button>
        <div class="subscription-message ${subscriptionMessageIsError ? "error" : ""}" aria-live="polite">${escapeHtml(subscriptionMessage)}</div>
      ` : ""}
    </section>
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
    <section class="referral-card">
      <h2>Do‘st taklif qilish</h2>
      <div class="referral-code"><span>Referral kodingiz</span><strong>${escapeHtml(referralData?.referral_code || "—")}</strong></div>
      <div class="referral-stats">
        ${metric(referralData?.invited_count ?? 0, "Taklif qilingan")}
        ${metric(referralData?.rewarded_count ?? 0, "Birinchi buyurtma")}
        ${metric(referralData?.earned_upcoins ?? 0, "Takliflardan UPcoin")}
        ${metric(referralData?.received_upcoins ?? 0, "Siz olgan bonus")}
      </div>
      <p class="form-hint">Taklif havolasini olish uchun botdagi “Do‘st taklif qilish” tugmasini yoki /referral buyrug‘ini bosing, so‘ng do‘stlaringizga yuboring. U birinchi buyurtmasini yaratganda sizga 2 UPcoin, unga esa tasodifiy 1–5 UPcoin bonus beriladi.</p>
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

function adminSectionNav(active) {
  const permissions = profile?.admin_permissions || [];
  const isSuperAdmin = profile?.admin_role === "super_admin";
  const can = permission => isSuperAdmin || permissions.includes(permission);
  const canManageUsers = can("users.manage");
  const canManageCoins = can("coins.manage");
  const canManageContests = profile?.admin_role === "super_admin" || permissions.includes("contests.manage");
  const canManageEvents = can("events.manage");
  const canManagePromocodes = can("promocodes.manage");
  const canManageRoles = profile?.admin_role === "super_admin" || permissions.includes("roles.manage");
  const canManageSubscriptions = profile?.admin_role === "super_admin" || permissions.includes("subscriptions.manage");
  return `
    <div class="admin-section-nav">
      ${can("dashboard.view") ? `<button class="secondary-button ${active === "overview" ? "active" : ""}" type="button" data-admin-section="overview">Dashboard</button>` : ""}
      ${canManageUsers ? `<button class="secondary-button ${active === "users" ? "active" : ""}" type="button" data-admin-section="users">Foydalanuvchilar</button>` : ""}
      ${canManageCoins ? `<button class="secondary-button ${active === "coins" ? "active" : ""}" type="button" data-admin-section="coins">UPcoin yuborish</button>` : ""}
      ${canManageContests ? `<button class="secondary-button ${active === "contests" ? "active" : ""}" type="button" data-admin-section="contests">Konkurslar</button>` : ""}
      ${canManageEvents ? `<button class="secondary-button ${active === "events" ? "active" : ""}" type="button" data-admin-section="events">Tadbirlar</button>` : ""}
      ${canManagePromocodes ? `<button class="secondary-button ${active === "promocodes" ? "active" : ""}" type="button" data-admin-section="promocodes">Promokodlar</button>` : ""}
      ${canManageSubscriptions ? `<button class="secondary-button ${active === "subscriptions" ? "active" : ""}" type="button" data-admin-section="subscriptions">Obunalar</button>` : ""}
      ${canManageRoles ? `<button class="secondary-button ${active === "roles" ? "active" : ""}" type="button" data-admin-section="roles">Rollar</button>` : ""}
    </div>
  `;
}

function localDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function renderContestForm(contest = null) {
  const id = contest?.id || "";
  return `
    <form class="contest-form form-card" data-contest-id="${escapeHtml(id)}">
      <h3>${contest ? "Konkursni tahrirlash" : "Yangi konkurs"}</h3>
      <label class="field"><span>Nomi</span>
        <input name="title" maxlength="120" value="${escapeHtml(contest?.title || "")}" required>
      </label>
      <label class="field"><span>Tavsif</span>
        <textarea name="description" rows="3" maxlength="4000">${escapeHtml(contest?.description || "")}</textarea>
      </label>
      <label class="field"><span>Majburiy obuna kanallari (@username, har qatorda bittadan)</span>
        <textarea name="required_channels" rows="3" placeholder="@kanal1&#10;@guruh1">${escapeHtml((contest?.required_channels || contest?.channels || []).join("\n"))}</textarea>
      </label>
      <label class="field"><span>Ixtiyoriy obuna kanallari (@username, har qatorda bittadan)</span>
        <textarea name="optional_channels" rows="3" placeholder="@tavsiya">${escapeHtml((contest?.optional_channels || []).join("\n"))}</textarea>
      </label>
      <div class="date-fields">
        <label class="field"><span>Boshlanishi</span><input name="starts_at" type="datetime-local" value="${localDateTime(contest?.starts_at)}"></label>
        <label class="field"><span>Tugashi</span><input name="ends_at" type="datetime-local" value="${localDateTime(contest?.ends_at)}"></label>
      </div>
      <label class="field"><span>Holati</span>
        <select name="status">
          <option value="draft" ${contest?.status === "draft" ? "selected" : ""}>Qoralama</option>
          <option value="active" ${!contest || contest.status === "active" ? "selected" : ""}>Faol</option>
          <option value="completed" ${contest?.status === "completed" ? "selected" : ""}>Yakunlangan</option>
          <option value="cancelled" ${contest?.status === "cancelled" ? "selected" : ""}>Bekor qilingan</option>
        </select>
      </label>
      <div class="form-actions">
        <button class="primary-button" type="submit">${contest ? "O‘zgarishlarni saqlash" : "Konkurs yaratish"}</button>
        ${contest ? `<button class="secondary-button danger-button" type="button" data-delete-contest="${escapeHtml(id)}">O‘chirish</button>` : ""}
      </div>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderAdminContests() {
  const cards = adminContests.map(contest => renderContestForm(contest)).join("");
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    ${adminSectionNav("contests")}
    <h2 class="section-title">Tadbir va konkurslarni boshqarish</h2>
    ${renderContestForm()}
    ${cards || `<div class="empty">Hozircha konkurs yaratilmagan.</div>`}
  `;
}

function renderEventForm(event = null) {
  const id = event?.id || "";
  return `
    <form class="event-form form-card" data-event-id="${escapeHtml(id)}">
      <h3>${event ? "Tadbirni tahrirlash" : "Yangi tadbir"}</h3>
      <label class="field"><span>Nomi</span>
        <input name="title" maxlength="120" value="${escapeHtml(event?.title || "")}" required>
      </label>
      <label class="field"><span>Tavsif</span>
        <textarea name="description" rows="3" maxlength="4000">${escapeHtml(event?.description || "")}</textarea>
      </label>
      <div class="date-fields">
        <label class="field"><span>Boshlanishi</span><input name="starts_at" type="datetime-local" value="${localDateTime(event?.starts_at)}"></label>
        <label class="field"><span>Tugashi</span><input name="ends_at" type="datetime-local" value="${localDateTime(event?.ends_at)}"></label>
      </div>
      <label class="field"><span>Holati</span>
        <select name="status">
          <option value="draft" ${event?.status === "draft" ? "selected" : ""}>Qoralama</option>
          <option value="active" ${!event || event.status === "active" ? "selected" : ""}>Faol</option>
          <option value="completed" ${event?.status === "completed" ? "selected" : ""}>Yakunlangan</option>
          <option value="cancelled" ${event?.status === "cancelled" ? "selected" : ""}>Bekor qilingan</option>
        </select>
      </label>
      <div class="form-actions">
        <button class="primary-button" type="submit">${event ? "O‘zgarishlarni saqlash" : "Tadbir yaratish"}</button>
        ${event ? `<button class="secondary-button danger-button" type="button" data-delete-event="${escapeHtml(id)}">O‘chirish</button>` : ""}
      </div>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderAdminEvents() {
  const cards = adminEvents.map(event => renderEventForm(event)).join("");
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    ${adminSectionNav("events")}
    <h2 class="section-title">Tadbirlarni boshqarish</h2>
    ${renderEventForm()}
    ${cards || `<div class="empty">Hozircha tadbir yaratilmagan.</div>`}
  `;
}

function renderPromoForm(promo = null) {
  const id = promo?.id || "";
  const type = promo?.reward_type || "upcoins";
  return `
    <form class="promo-form form-card" data-promo-id="${escapeHtml(id)}">
      <h3>${promo ? "Promokodni tahrirlash" : "Yangi promokod"}</h3>
      <label class="field"><span>Promokod</span>
        <input name="code" maxlength="32" pattern="[A-Za-z0-9_-]{3,32}"
          value="${escapeHtml(promo?.code || "")}" placeholder="WELCOME100" required>
      </label>
      <label class="field"><span>Mukofot turi</span>
        <select name="reward_type">
          <option value="upcoins" ${type === "upcoins" ? "selected" : ""}>UPcoin</option>
          <option value="discount_percent" ${type === "discount_percent" ? "selected" : ""}>Chegirma foizi</option>
          <option value="gift" ${type === "gift" ? "selected" : ""}>Maxsus sovg‘a</option>
        </select>
      </label>
      <label class="field"><span>Qiymati (UPcoin yoki foiz)</span>
        <input name="reward_value" type="number" min="1" max="1000000000" step="1"
          value="${type === "gift" ? "" : escapeHtml(promo?.reward_value ?? "")}">
      </label>
      <label class="field"><span>Sovg‘a tavsifi (sovg‘a turi uchun)</span>
        <textarea name="gift_description" rows="2" maxlength="200">${escapeHtml(promo?.gift_description || "")}</textarea>
      </label>
      <label class="field"><span>Holati</span>
        <select name="status">
          <option value="active" ${!promo || promo.status === "active" ? "selected" : ""}>Faol</option>
          <option value="disabled" ${promo?.status === "disabled" ? "selected" : ""}>O‘chirilgan</option>
        </select>
      </label>
      <div class="form-actions">
        <button class="primary-button" type="submit">${promo ? "Saqlash" : "Promokod yaratish"}</button>
        ${promo ? `<button class="secondary-button danger-button" type="button" data-delete-promo="${escapeHtml(id)}">O‘chirish</button>` : ""}
      </div>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderAdminPromocodes() {
  const cards = adminPromoCodes.map(promo => renderPromoForm(promo)).join("");
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    ${adminSectionNav("promocodes")}
    <h2 class="section-title">Promokodlarni boshqarish</h2>
    <p class="form-hint">Promokodlar hozircha admin panelda saqlanadi; userlar uchun aktivatsiya yoqilmagan.</p>
    ${renderPromoForm()}
    ${cards || `<div class="empty">Hozircha promokod yaratilmagan.</div>`}
  `;
}

function renderAdminUsers() {
  const isSuperAdmin = profile?.admin_role === "super_admin";
  const canManageCoins = profile?.admin_role === "super_admin" ||
    (profile?.admin_permissions || []).includes("coins.manage");
  const rows = adminUsers.map(user => `
    <article class="admin-user-card">
      <div class="admin-user-heading">
        <strong>${escapeHtml(user.nickname || "Foydalanuvchi")}</strong>
        <span class="user-status ${user.status === "banned" ? "banned" : ""}">${user.status === "banned" ? "Ban qilingan" : "Faol"}</span>
      </div>
      <div class="user-identifiers">
        <span>@${escapeHtml(user.username || "username yo‘q")}</span>
        <span>Ichki ID: ${escapeHtml(user.id)}</span>
        <span>Telegram ID: ${escapeHtml(user.telegram_id)}</span>
        <span>Role: ${escapeHtml(user.role)}</span>
        <span>Balans: ${escapeHtml(user.balance)} UPcoin</span>
      </div>
      <form class="admin-user-edit-form" data-telegram-id="${Number(user.telegram_id)}">
        <label class="field"><span>Nickname</span><input name="nickname" maxlength="64" value="${escapeHtml(user.nickname || "")}" required></label>
        <label class="field"><span>Username ( @ siz )</span><input name="username" maxlength="33" value="${escapeHtml(user.username || "")}"></label>
        <label class="field"><span>Holati</span>
          <select name="status">
            <option value="active" ${user.status === "active" ? "selected" : ""}>Faol</option>
            ${user.role === "super_admin" ? "" : `<option value="banned" ${user.status === "banned" ? "selected" : ""}>Ban qilingan</option>`}
          </select>
        </label>
        <button class="secondary-button" type="submit">Profilni saqlash</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      ${isSuperAdmin && user.role !== "super_admin" ? `
        <form class="admin-user-role-form" data-telegram-id="${Number(user.telegram_id)}">
          <label class="field"><span>Role</span>
            <select name="role">
              <option value="" ${user.role === "user" ? "selected" : ""}>Foydalanuvchi</option>
              ${(adminRoles?.roles || []).map(role => `<option value="${escapeHtml(role.name)}" ${user.role === role.name ? "selected" : ""}>${escapeHtml(role.name)}</option>`).join("")}
            </select>
          </label>
          <button class="secondary-button" type="submit">Rolni saqlash</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
      ` : ""}
      ${canManageCoins ? `
        <form class="admin-user-coins-form" data-telegram-id="${Number(user.telegram_id)}">
          <label class="field"><span>UPcoin yuborish</span><input name="amount" type="number" min="1" step="1" inputmode="numeric" required></label>
          <button class="secondary-button" type="submit">Yuborish</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
      ` : ""}
    </article>
  `).join("");
  const canManageUsers = profile?.admin_role === "super_admin" ||
    (profile?.admin_permissions || []).includes("users.manage");
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    ${adminSectionNav("users")}
    <h2 class="section-title">Foydalanuvchilar · ${Number(adminUserTotal)}</h2>
    <form class="admin-user-search search">
      <input name="query" type="search" placeholder="Ism, username yoki ID bo‘yicha qidirish" value="${escapeHtml(adminUserQuery)}">
      <button class="secondary-button" type="submit">Qidirish</button>
    </form>
    ${canManageUsers ? `
      <form class="admin-user-create-form form-card">
        <h3>Foydalanuvchi qo‘shish</h3>
        <label class="field"><span>Telegram ID</span><input name="telegram_id" type="number" min="1" step="1" required></label>
        <label class="field"><span>Nickname</span><input name="nickname" maxlength="64" required></label>
        <label class="field"><span>Username (ixtiyoriy, @ siz)</span><input name="username" maxlength="33"></label>
        <button class="primary-button" type="submit">Foydalanuvchi qo‘shish</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
    ` : ""}
    ${rows ? `<div class="admin-users">${rows}</div>` : `<div class="empty">Foydalanuvchilar topilmadi.</div>`}
    ${adminUserOffset + adminUsers.length < adminUserTotal
      ? `<button class="secondary-button" type="button" data-load-more-users>Yana yuklash</button>`
      : ""}
  `;
}

function renderAdminCoins() {
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    ${adminSectionNav("coins")}
    <h2 class="section-title">UPcoin yuborish</h2>
    <form class="admin-coins-form form-card">
      <label class="field"><span>Qabul qiluvchining Telegram ID raqami</span><input name="telegram_id" type="number" min="1" step="1" required></label>
      <label class="field"><span>UPcoin miqdori</span><input name="amount" type="number" min="1" max="1000000000" step="1" required></label>
      <button class="primary-button" type="submit">UPcoin yuborish</button>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderAdminSubscriptions() {
  if (!adminSubscriptions) return `<div class="empty">Obunalar yuklanmoqda...</div>`;
  const form = channel => `
    <form class="subscription-form form-card" data-subscription-id="${channel?.id || ""}">
      <h3>${channel ? "Obunani tahrirlash" : "Yangi obuna qo‘shish"}</h3>
      <label class="field"><span>Kanal/guruh username’i</span>
        <input name="chat_username" maxlength="33" pattern="@[A-Za-z0-9_]{5,32}"
          placeholder="@kanal_nomi" value="${escapeHtml(channel?.chat_username || "")}" required>
      </label>
      <label class="field"><span>Obuna turi</span>
        <select name="subscription_type">
          <option value="required" ${!channel || channel.subscription_type === "required" ? "selected" : ""}>Majburiy</option>
          <option value="optional" ${channel?.subscription_type === "optional" ? "selected" : ""}>Ixtiyoriy</option>
        </select>
      </label>
      <div class="form-actions">
        <button class="primary-button" type="submit">${channel ? "Saqlash" : "Qo‘shish"}</button>
        ${channel ? `<button class="secondary-button danger-button" type="button" data-delete-subscription="${Number(channel.id)}">O‘chirish</button>` : ""}
      </div>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
  const channels = adminSubscriptions.map(form).join("");
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    ${adminSectionNav("subscriptions")}
    <h2 class="section-title">Majburiy va ixtiyoriy obunalar</h2>
    <p class="form-hint">Majburiy obuna bot va Mini App amallarini cheklaydi. Ixtiyoriy kanallar faqat tavsiya qilinadi.</p>
    ${form(null)}
    ${channels || `<div class="empty">Hozircha obuna kanallari yo‘q.</div>`}
  `;
}

function renderAdminRoles() {
  if (!adminRoles) return `<div class="empty">Role ma’lumotlari yuklanmoqda...</div>`;
  const isSuperAdmin = profile?.admin_role === "super_admin";
  const permissions = [
    ["dashboard.view", "Dashboardni ko‘rish"],
    ["users.manage", "Foydalanuvchilarni boshqarish"],
    ["coins.manage", "UPcoin yuborish"],
    ["orders.manage", "Buyurtmalarni boshqarish"],
    ["payments.refund", "To‘lovlarni qaytarish"],
    ["contests.manage", "Konkurslarni boshqarish"],
    ["events.manage", "Tadbirlarni boshqarish"],
    ["promocodes.manage", "Promokodlarni boshqarish"],
    ["subscriptions.manage", "Umumiy obunalarni boshqarish"],
    ...(isSuperAdmin ? [["roles.manage", "Role yaratish va boshqarish"]] : []),
  ];
  const roleCards = adminRoles.roles.map(role => `
    <article class="role-card">
      <strong>${escapeHtml(role.name)}</strong>
      <span>${role.permissions.map(permission => escapeHtml(permission)).join(" · ") || "Maxsus ruxsat yo‘q"}</span>
    </article>
  `).join("");
  const adminRows = adminRoles.administrators.map(admin => `
    <div class="profile-row">
      <span>${escapeHtml(admin.first_name || admin.username || admin.telegram_id)} · ${escapeHtml(admin.telegram_id)}</span>
      <strong>${escapeHtml(admin.role)}</strong>
    </div>
  `).join("");
  return `
    <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
    ${adminSectionNav("roles")}
    <h2 class="section-title">Role tizimi</h2>
    <form class="role-form form-card">
      <h3>Yangi role yaratish</h3>
      <label class="field"><span>Role nomi</span><input name="name" maxlength="32" pattern="[a-z][a-z0-9_]{2,31}" placeholder="support_admin" required></label>
      <div class="permission-list">
        ${permissions.map(([value, label]) => `
          <label class="permission-option"><input type="checkbox" name="permissions" value="${value}"><span>${label}</span></label>
        `).join("")}
      </div>
      <button class="primary-button" type="submit">Role yaratish</button>
      <div class="form-message" aria-live="polite"></div>
    </form>
    <h3 class="section-title">Mavjud rollar</h3>
    <div class="role-list">${roleCards || `<div class="empty">Role mavjud emas.</div>`}</div>
    ${isSuperAdmin ? `
      <form class="assign-role-form form-card">
        <h3>Foydalanuvchiga role biriktirish</h3>
        <label class="field"><span>Telegram ID</span><input name="telegram_id" type="number" min="1" step="1" required></label>
        <label class="field"><span>Role</span>
          <select name="role">
            <option value="">Admin huquqini olib tashlash</option>
            ${adminRoles.roles.map(role => `<option value="${escapeHtml(role.name)}">${escapeHtml(role.name)}</option>`).join("")}
          </select>
        </label>
        <button class="primary-button" type="submit">Saqlash</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
    ` : ""}
    <h3 class="section-title">Administratorlar</h3>
    <section class="profile-card">${adminRows || `<p class="form-hint">Administratorlar ro‘yxati bo‘sh.</p>`}</section>
  `;
}

function renderAdminPanel() {
  if (adminError) {
    return `
      <button class="secondary-button" type="button" data-navigate="profile">← Profilga qaytish</button>
      <div class="empty error">${escapeHtml(adminError)}</div>
    `;
  }
  if (adminSection === "users") return renderAdminUsers();
  if (adminSection === "coins") return renderAdminCoins();
  if (adminSection === "contests") return renderAdminContests();
  if (adminSection === "events") return renderAdminEvents();
  if (adminSection === "promocodes") return renderAdminPromocodes();
  if (adminSection === "subscriptions") return renderAdminSubscriptions();
  if (adminSection === "roles") return renderAdminRoles();
  if (!adminData) return `<div class="empty">Admin ma’lumotlari yuklanmoqda...</div>`;
  const totals = adminData.totals;
  const chart = adminData.user_chart || [];
  const maxChartValue = Math.max(1, ...chart.map(item => Number(item.total) || 0));
  const chartBars = chart.map(item => `
    <div class="chart-column" title="${escapeHtml(item.day)}: ${Number(item.total)}">
      <span class="chart-value">${Number(item.total)}</span>
      <i style="height:${Math.max(3, Number(item.total) / maxChartValue * 100)}%"></i>
      <small>${escapeHtml(String(item.day).slice(5))}</small>
    </div>
  `).join("");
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
    ${adminSectionNav("overview")}
    <section class="summary admin-summary">
      ${metric(totals.users, "Barcha userlar")}
      ${metric(totals.online_users, "Online (5 daqiqa)")}
      ${metric(totals.orders, "Buyurtmalar")}
      ${metric(totals.events, "Tadbirlar")}
      ${metric(totals.contests, "Konkurslar")}
      ${metric(totals.stars, "Ishlangan Stars")}
    </section>
    <section class="user-chart-card">
      <h2 class="section-title">Yangi foydalanuvchilar · 30 kun</h2>
      ${chartBars
        ? `<div class="user-chart">${chartBars}</div>`
        : `<div class="empty">Bu davrda yangi foydalanuvchilar yo‘q.</div>`}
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

  const subscriptionPrompt = activeTab !== "home" && activeTab !== "admin"
    ? renderGlobalSubscriptions(false)
    : "";
  if (activeTab === "home") page.innerHTML = renderHome();
  if (activeTab === "orders" || activeTab === "history") {
    page.innerHTML = `${subscriptionPrompt}${renderOrdersTab(activeTab)}`;
  }
  if (activeTab === "create") page.innerHTML = `${subscriptionPrompt}${renderCreateOrder()}`;
  if (activeTab === "profile") page.innerHTML = `${subscriptionPrompt}${renderProfile()}`;
  if (activeTab === "admin") page.innerHTML = renderAdminPanel();

  if (notice) {
    page.insertAdjacentHTML("afterbegin", `<div class="empty">${escapeHtml(notice)}</div>`);
  }
  bindTabActions();
  bindOrderDetails();
  bindSearch();
  bindOrderForm();
  bindAdminForms();
  bindAdminUserForms();
  bindAdminCoinsForms();
  bindEventForms();
  bindPromoForms();
  bindContestJoin();
  bindContestForms();
  bindRoleForms();
  bindSubscriptionForms();
}

function bindTabActions() {
  page.querySelectorAll("[data-navigate]").forEach(button => {
    button.addEventListener("click", () => goTo(button.dataset.navigate));
  });
  page.querySelector("[data-open-admin]")?.addEventListener("click", openAdminPanel);
  page.querySelectorAll("[data-admin-section]").forEach(button => {
    button.addEventListener("click", () => openAdminSection(button.dataset.adminSection));
  });
  page.querySelector("[data-check-subscriptions]")?.addEventListener("click", checkSubscriptions);
}

async function checkSubscriptions() {
  subscriptionMessage = "";
  subscriptionMessageIsError = false;
  render();
  const button = page.querySelector("[data-check-subscriptions]");
  if (button) button.disabled = true;
  try {
    const result = await api("/api/me/subscriptions/check", {
      method: "POST",
      body: "{}",
    });
    subscriptionMessage = result.subscribed
      ? "Majburiy obunalar tasdiqlandi."
      : `Obuna bo‘linmagan kanallar: ${result.missing_channels.join(", ")}`;
    subscriptionMessageIsError = !result.subscribed;
  } catch (error) {
    subscriptionMessage = error.message;
    subscriptionMessageIsError = true;
  }
  render();
  page.querySelector(".subscription-message")?.classList.toggle(
    "error",
    subscriptionMessageIsError,
  );
}

async function openAdminPanel() {
  activeTab = "admin";
  adminData = null;
  adminError = "";
  const permissions = profile?.admin_permissions || [];
  const isSuperAdmin = profile?.admin_role === "super_admin";
  const can = permission => isSuperAdmin || permissions.includes(permission);
  const sections = [
    ["overview", "dashboard.view"],
    ["users", "users.manage"],
    ["coins", "coins.manage"],
    ["events", "events.manage"],
    ["contests", "contests.manage"],
    ["promocodes", "promocodes.manage"],
    ["subscriptions", "subscriptions.manage"],
    ["roles", "roles.manage"],
  ];
  const firstSection = sections.find(([, permission]) => can(permission));
  if (!firstSection) {
    adminSection = "overview";
    adminError = "Admin panel uchun ruxsat topilmadi.";
    render();
    return;
  }
  await openAdminSection(firstSection[0]);
}

async function openAdminSection(section) {
  activeTab = "admin";
  adminSection = section;
  adminError = "";
  render();
  try {
    if (section === "overview") {
      adminData = await api("/api/admin/me/overview");
    } else if (section === "users") {
      adminUserQuery = "";
      adminUserOffset = 0;
      await loadAdminUsers(true);
      if (profile?.admin_role === "super_admin") {
        adminRoles = await api("/api/admin/me/roles");
      }
    } else if (section === "events") {
      adminEvents = (await api("/api/admin/me/events")).events;
    } else if (section === "contests") {
      adminContests = (await api("/api/admin/me/contests")).contests;
    } else if (section === "promocodes") {
      adminPromoCodes = (await api("/api/admin/me/promocodes")).promocodes;
    } else if (section === "subscriptions") {
      adminSubscriptions = (await api("/api/admin/me/subscriptions")).channels;
    } else if (section === "roles") {
      adminRoles = await api("/api/admin/me/roles");
    }
  } catch (error) {
    adminError = error.message;
  }
  render();
}

async function loadAdminUsers(reset = false) {
  if (reset) {
    adminUsers = [];
    adminUserOffset = 0;
  }
  const params = new URLSearchParams({
    q: adminUserQuery,
    offset: String(adminUserOffset),
    limit: "50",
  });
  const result = await api(`/api/admin/me/users?${params}`);
  adminUserTotal = Number(result.total);
  adminUserOffset = Number(result.offset) + result.users.length;
  adminUsers = reset ? result.users : [...adminUsers, ...result.users];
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

function bindAdminUserForms() {
  page.querySelector(".admin-user-search")?.addEventListener("submit", async event => {
    event.preventDefault();
    adminUserQuery = event.currentTarget.elements.query.value.trim();
    try {
      await loadAdminUsers(true);
      render();
    } catch (error) {
      adminError = error.message;
      render();
    }
  });

  page.querySelector("[data-load-more-users]")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await loadAdminUsers();
      render();
    } catch (error) {
      adminError = error.message;
      render();
    }
  });

  page.querySelector(".admin-user-create-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    try {
      await api("/api/admin/me/users", {
        method: "POST",
        body: JSON.stringify({
          telegram_id: Number(form.elements.telegram_id.value),
          nickname: form.elements.nickname.value,
          username: form.elements.username.value,
        }),
      });
      notice = "Foydalanuvchi qo‘shildi.";
      await openAdminSection("users");
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelectorAll(".admin-user-edit-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      try {
        await api(`/api/admin/me/users/${encodeURIComponent(form.dataset.telegramId)}`, {
          method: "PUT",
          body: JSON.stringify({
            nickname: form.elements.nickname.value,
            username: form.elements.username.value,
            status: form.elements.status.value,
          }),
        });
        notice = "Foydalanuvchi yangilandi.";
        await openAdminSection("users");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll(".admin-user-role-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      try {
        await api(`/api/admin/me/admins/${encodeURIComponent(form.dataset.telegramId)}/role`, {
          method: "PUT",
          body: JSON.stringify({ role: form.elements.role.value || null }),
        });
        notice = "Foydalanuvchi roli yangilandi.";
        await loadAdminUsers(true);
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll(".admin-user-coins-form").forEach(form => {
    form.addEventListener("submit", event => {
      event.preventDefault();
      sendAdminCoins(
        form.dataset.telegramId,
        form.elements.amount.value,
        form.querySelector(".form-message"),
        form.querySelector('button[type="submit"]'),
      );
    });
  });
}

async function sendAdminCoins(telegramId, amount, message, button) {
  button.disabled = true;
  message.textContent = "";
  try {
    await api(`/api/admin/me/users/${encodeURIComponent(telegramId)}/upcoins`, {
      method: "POST",
      body: JSON.stringify({ amount: Number(amount) }),
    });
    notice = `${amount} UPcoin yuborildi.`;
    await openAdminSection(adminSection);
  } catch (error) {
    message.textContent = error.message;
    message.className = "form-message error";
    button.disabled = false;
  }
}

function bindAdminCoinsForms() {
  page.querySelector(".admin-coins-form")?.addEventListener("submit", event => {
    event.preventDefault();
    const form = event.currentTarget;
    sendAdminCoins(
      form.elements.telegram_id.value,
      form.elements.amount.value,
      form.querySelector(".form-message"),
      form.querySelector('button[type="submit"]'),
    );
  });
}

function bindEventForms() {
  page.querySelectorAll(".event-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      const payload = {
        title: form.elements.title.value,
        description: form.elements.description.value,
        starts_at: form.elements.starts_at.value
          ? new Date(form.elements.starts_at.value).toISOString()
          : null,
        ends_at: form.elements.ends_at.value
          ? new Date(form.elements.ends_at.value).toISOString()
          : null,
        status: form.elements.status.value,
      };
      const eventId = form.dataset.eventId;
      try {
        await api(eventId
          ? `/api/admin/me/events/${encodeURIComponent(eventId)}`
          : "/api/admin/me/events", {
          method: eventId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        });
        notice = eventId ? "Tadbir yangilandi." : "Tadbir yaratildi.";
        await openAdminSection("events");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll("[data-delete-event]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Tadbir o‘chirilsinmi?")) return;
      button.disabled = true;
      try {
        await api(`/api/admin/me/events/${encodeURIComponent(button.dataset.deleteEvent)}`, {
          method: "DELETE",
        });
        notice = "Tadbir o‘chirildi.";
        await openAdminSection("events");
      } catch (error) {
        const message = button.closest("form").querySelector(".form-message");
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });
}

function bindPromoForms() {
  page.querySelectorAll(".promo-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      const rewardType = form.elements.reward_type.value;
      const payload = {
        code: form.elements.code.value,
        reward_type: rewardType,
        reward_value: rewardType === "gift" ? null : Number(form.elements.reward_value.value),
        gift_description: form.elements.gift_description.value,
        status: form.elements.status.value,
      };
      const promoId = form.dataset.promoId;
      try {
        await api(promoId
          ? `/api/admin/me/promocodes/${encodeURIComponent(promoId)}`
          : "/api/admin/me/promocodes", {
          method: promoId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        });
        notice = promoId ? "Promokod yangilandi." : "Promokod yaratildi.";
        await openAdminSection("promocodes");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll("[data-delete-promo]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Promokod o‘chirilsinmi?")) return;
      button.disabled = true;
      try {
        await api(`/api/admin/me/promocodes/${encodeURIComponent(button.dataset.deletePromo)}`, {
          method: "DELETE",
        });
        notice = "Promokod o‘chirildi.";
        await openAdminSection("promocodes");
      } catch (error) {
        const message = button.closest("form").querySelector(".form-message");
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });
}

function bindContestJoin() {
  page.querySelectorAll("[data-join-contest]").forEach(button => {
    button.addEventListener("click", async () => {
      const card = button.closest(".contest-card");
      const message = card.querySelector(".contest-message");
      button.disabled = true;
      message.textContent = "";
      try {
        await api(`/api/me/contests/${encodeURIComponent(card.dataset.contestId)}/join`, {
          method: "POST",
          body: "{}",
        });
        await loadData();
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "contest-message error";
        button.disabled = false;
      }
    });
  });
}

function confirmDelete(message) {
  if (tg?.showConfirm) {
    return new Promise(resolve => tg.showConfirm(message, resolve));
  }
  return Promise.resolve(window.confirm(message));
}

function bindContestForms() {
  page.querySelectorAll(".contest-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const message = form.querySelector(".form-message");
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      message.textContent = "";
      const dateToIso = value => value ? new Date(value).toISOString() : null;
      const payload = {
        title: form.elements.title.value,
        description: form.elements.description.value,
        required_channels: form.elements.required_channels.value.split(/[\n,]/).map(value => value.trim()).filter(Boolean),
        optional_channels: form.elements.optional_channels.value.split(/[\n,]/).map(value => value.trim()).filter(Boolean),
        starts_at: dateToIso(form.elements.starts_at.value),
        ends_at: dateToIso(form.elements.ends_at.value),
        status: form.elements.status.value,
      };
      const contestId = form.dataset.contestId;
      try {
        await api(
          contestId
            ? `/api/admin/me/contests/${encodeURIComponent(contestId)}`
            : "/api/admin/me/contests",
          {
            method: contestId ? "PUT" : "POST",
            body: JSON.stringify(payload),
          },
        );
        notice = contestId ? "Konkurs yangilandi." : "Konkurs yaratildi.";
        await openAdminSection("contests");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll("[data-delete-contest]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Konkurs va uning kanallari o‘chirilsinmi?")) return;
      button.disabled = true;
      try {
        await api(`/api/admin/me/contests/${encodeURIComponent(button.dataset.deleteContest)}`, {
          method: "DELETE",
        });
        notice = "Konkurs o‘chirildi.";
        await openAdminSection("contests");
      } catch (error) {
        const message = button.closest("form").querySelector(".form-message");
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });
}

function bindSubscriptionForms() {
  page.querySelectorAll(".subscription-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const message = form.querySelector(".form-message");
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      try {
        const subscriptionId = form.dataset.subscriptionId;
        await api(
          subscriptionId
            ? `/api/admin/me/subscriptions/${encodeURIComponent(subscriptionId)}`
            : "/api/admin/me/subscriptions",
          {
            method: subscriptionId ? "PUT" : "POST",
            body: JSON.stringify({
              chat_username: form.elements.chat_username.value,
              subscription_type: form.elements.subscription_type.value,
            }),
          },
        );
        notice = subscriptionId ? "Obuna yangilandi." : "Obuna qo‘shildi.";
        await openAdminSection("subscriptions");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll("[data-delete-subscription]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Obuna kanali o‘chirilsinmi?")) return;
      button.disabled = true;
      try {
        await api(`/api/admin/me/subscriptions/${encodeURIComponent(button.dataset.deleteSubscription)}`, {
          method: "DELETE",
        });
        notice = "Obuna o‘chirildi.";
        await openAdminSection("subscriptions");
      } catch (error) {
        const message = button.closest("form").querySelector(".form-message");
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });
}

function bindRoleForms() {
  const createRoleForm = page.querySelector(".role-form");
  createRoleForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const message = createRoleForm.querySelector(".form-message");
    const button = createRoleForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const permissions = [...createRoleForm.querySelectorAll('input[name="permissions"]:checked')]
        .map(input => input.value);
      await api("/api/admin/me/roles", {
        method: "POST",
        body: JSON.stringify({ name: createRoleForm.elements.name.value, permissions }),
      });
      notice = "Role yaratildi.";
      await openAdminSection("roles");
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  const assignRoleForm = page.querySelector(".assign-role-form");
  assignRoleForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const message = assignRoleForm.querySelector(".form-message");
    const button = assignRoleForm.querySelector('button[type="submit"]');
    const telegramId = assignRoleForm.elements.telegram_id.value;
    button.disabled = true;
    try {
      await api(`/api/admin/me/admins/${encodeURIComponent(telegramId)}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: assignRoleForm.elements.role.value || null }),
      });
      notice = "Administrator roli yangilandi.";
      await openAdminSection("roles");
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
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
      const orderResult = await api("/api/me/orders", {
        method: "POST",
        body: JSON.stringify({
          subscribers,
          per_subscriber_upcoins: perCoin,
        }),
      });
      await loadData();
      activeTab = "orders";
      const referralBonus = orderResult.referral_rewards?.invitee_upcoins;
      notice = referralBonus
        ? `Buyurtma yaratildi. Sizga ${referralBonus} UPcoin referral bonusi berildi.`
        : "Buyurtma yaratildi.";
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "error";
      button.disabled = false;
    }
  });
}

async function loadData() {
  const [ordersData, profileData, referralStats, eventData, contestData, subscriptionsData] = await Promise.all([
    api("/api/me/orders"),
    api("/api/me/profile"),
    api("/api/me/referrals"),
    api("/api/me/events"),
    api("/api/me/contests"),
    api("/api/me/subscriptions"),
  ]);
  allOrders = ordersData.orders;
  profile = profileData.profile;
  referralData = referralStats;
  events = eventData.events;
  contests = contestData.contests;
  globalSubscriptions = subscriptionsData.channels;
}

navItems.forEach(item => {
  item.addEventListener("click", () => goTo(item.dataset.tab));
});

async function start() {
  for (let attempt = 0; attempt < 10 && !initData; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 50));
    initData = readInitData();
  }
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
