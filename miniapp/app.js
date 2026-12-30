import { translatePage, translateText } from "./i18n.js";
import { formatCardNumber, formatCardNumberInput } from "./card_number.js";

let tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const WEB_SESSION_KEY = "followbuyurtma.web_session";
let webSession = "";
try {
  webSession = window.localStorage.getItem(WEB_SESSION_KEY) || "";
} catch {
  webSession = "";
}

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
  return webSession;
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
  premium: "Premium",
  campaigns: "UPcoin kampaniyalari",
  "api-keys": "UPcoin API kalitlari",
  settings: "Sozlamalar",
  spinner: "Spinner",
  missions: "Missiyalar",
  topup: "UPcoin sotib olish",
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
let marketOrders = [];
let subscribedOrders = [];
let contests = [];
let events = [];
let games = [];
let missions = [];
let globalSubscriptions = [];
let subscriptionsConfirmedFor = "";
let subscriptionMessage = "";
let subscriptionMessageIsError = false;
let profile = null;
let referralData = null;
let leaderboardData = { order_users: [], invited_users: [] };
let promoData = { redemptions: [], pending_discount: null };
let premiumData = { plans: [], membership: null, pending_request: null };
let loadError = "";
let notice = "";
let adminData = null;
let adminError = "";
let adminSection = "overview";
let adminAiMessages = [];
let adminAiPendingAction = null;
let adminAiError = "";
let adminAiSending = false;
let adminDeveloperData = null;
let adminContests = [];
let adminEvents = [];
let adminUsers = [];
let adminUserTotal = 0;
let adminUserQuery = "";
let adminUserOffset = 0;
let adminUserLastSeenVisible = false;
let adminUserLastSeenFormat = "relative";
let adminPromoCodes = [];
let adminGames = [];
let adminMissions = [];
let adminMissionPromoCodes = [];
let adminAnnouncementRoles = [];
let adminSubscriptions = null;
let adminRoles = null;
let adminOrders = [];
let adminOrderTotal = 0;
let adminOrderQuery = "";
let adminOrderStatus = "";
let adminOrderOffset = 0;
let adminPayments = [];
let adminPaymentRequests = [];
let adminPaymentTotal = 0;
let adminPaymentQuery = "";
let adminPaymentOffset = 0;
let adminPartnerApiKeys = [];
let adminPartnerApiKeySecret = "";
let topupOptions = { prices: {}, cards: [], pending_request: null };
let adminCards = [];
let adminPrices = {};
let adminRewards = { settings: {}, campaigns: [] };
let adminPremium = { plans: [], requests: [] };
let adminSpinners = { rewards: [], settings: {} };
let registrationCampaignData = { campaigns: [], balance: 0 };
let registrationCampaignError = "";
let registrationCampaignLoading = false;
let userApiKeys = [];
let userApiKeySecret = "";
let userApiKeyError = "";
let userApiKeyLoading = false;
let ordersView = "mine";
let realtimeSocket = null;
let realtimeReconnectTimer = null;
let realtimeHeartbeatTimer = null;
let realtimeRefreshTimer = null;
let realtimeReconnectAttempts = 0;
let realtimeConnecting = false;
let realtimeStopped = false;
let languageObserver = null;
let spinnerTicket = new URLSearchParams(window.location.search).get("spinner_ticket") || "";
let webLoginChallenge = "";
let webLoginError = "";
let webLoginBusy = false;
let telegramOAuthReady = false;
let telegramOAuthLoading = false;
let telegramOAuthChecked = false;
let telegramOAuthError = "Telegram orqali kirish sozlamalari tekshirilmoqda.";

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
    if (response.status === 401 && webSession && initData === webSession) {
      webSession = "";
      initData = "";
      try {
        window.localStorage.removeItem(WEB_SESSION_KEY);
      } catch {
        // The expired token is ignored for the rest of this page session.
      }
    }
    const error = new Error(
      data.error || data.detail || `Server xatosi (${response.status})`,
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

async function apiWithTimeout(path, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await api(path, { ...options, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("Admin ma’lumotlarini olish vaqti tugadi. Qayta urinib ko‘ring.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value ?? "";
  return div.innerHTML;
}

function playMiniAppSound(name) {
  if (profile?.sound_enabled === false) return;
  try {
    const audio = new Audio(`/miniapp/sound/${name}.mp3`);
    audio.volume = 0.75;
    void audio.play().catch(() => {});
  } catch {
    // Browser audio is optional and never blocks the UI.
  }
}

function formatTashkent(value) {
  if (!value) return "Noma'lum";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Noma'lum";
  const locale = profile?.language === "rus" ? "ru-RU"
    : profile?.language === "eng" ? "en-US"
      : "uz-UZ";
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Tashkent",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function goTo(tab) {
  if (!tabTitles[tab]) return;
  if (tab !== "api-keys") userApiKeySecret = "";
  activeTab = tab;
  notice = "";
  render();
  if (tab === "campaigns") loadRegistrationCampaigns();
  if (tab === "api-keys") loadUserApiKeys();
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
    ${renderLeaderboards()}
    ${renderGlobalSubscriptions(true)}
    <h2 class="section-title">Tadbirlar</h2>
    ${renderEventCards()}
    <h2 class="section-title">Konkurslar</h2>
    ${renderContestCards()}
    <section class="home-games">
      <h2 class="section-title">O‘yin va testlar</h2>
      ${renderGames()}
    </section>
    <section class="home-missions">
      <div class="section-heading-row">
        <h2 class="section-title">Missiyalar</h2>
        <button class="text-button" type="button" data-navigate="missions">Barchasi</button>
      </div>
      ${renderMissionCards(missions.slice(0, 3))}
    </section>
    <section class="quick-card">
      <h2 class="section-title">Tezkor amallar</h2>
      <p class="form-hint">Jami ${allOrders.length} ta buyurtma · ${completed} tasi yakunlangan</p>
      <button class="primary-button" type="button" data-navigate="create">＋ Buyurtma berish</button>
    </section>
    <h2 class="section-title">So‘nggi buyurtmalar</h2>
    ${renderOrderList(allOrders.slice(0, 3), "Hozircha buyurtmalar yo‘q", "", true)}
    <button class="secondary-button" type="button" data-navigate="orders">Buyurtmalarni boshqarish</button>
    ${renderFooter()}
  `;
}

const missionEventLabels = {
  order_subscribers: "Buyurtmangizda obunachi yig‘ing",
  verified_subscriptions: "Buyurtma kanallariga obuna bo‘ling",
  upcoin_purchases: "UPcoin xarid qiling",
};

function missionRewardLabel(mission) {
  if (mission.reward_type === "upcoins") return `${Number(mission.reward_upcoins)} UPcoin`;
  if (mission.reward_type === "promo") return "Promokod";
  return "Spinner aylanishi";
}

function renderMissionCards(items) {
  if (!items.length) return `<div class="empty">Hozircha faol missiya yo‘q.</div>`;
  return `<div class="mission-list">${items.map(mission => {
    const progress = Math.min(Number(mission.progress_count || 0), Number(mission.target_count));
    const percent = Math.min(100, Math.round(progress * 100 / Number(mission.target_count)));
    const completed = Boolean(mission.completed_at);
    const claimed = Boolean(mission.claimed_at);
    return `
      <article class="mission-card">
        <div class="mission-card-heading">
          <div><h3>${escapeHtml(mission.title)}</h3>
            <p>${escapeHtml(mission.description || missionEventLabels[mission.event_type] || "")}</p>
          </div>
          <span class="mission-reward">${escapeHtml(missionRewardLabel(mission))}</span>
        </div>
        <div class="mission-progress-copy"><span>${escapeHtml(missionEventLabels[mission.event_type] || "Hodisa")}</span>
          <strong>${progress} / ${Number(mission.target_count)}</strong></div>
        <div class="progress mission-progress"><i style="width:${percent}%"></i></div>
        ${completed && !claimed
          ? `<button class="primary-button" type="button" data-claim-mission="${escapeHtml(mission.id)}">Mukofotni olish</button>`
          : claimed
            ? `<div class="mission-claimed">${mission.reward_code
              ? `Mukofot kodi: <code>${escapeHtml(mission.reward_code)}</code>`
              : "Mukofot olindi"}</div>`
            : ""}
        <div class="form-message" aria-live="polite"></div>
      </article>
    `;
  }).join("")}</div>`;
}

function renderMissionsPage() {
  return `
    <section class="admin-page mission-page">
      <button class="admin-back" type="button" data-navigate="home">← Asosiy sahifa</button>
      <section class="hero"><h2>Missiyalar</h2>
        <p>Hodisalarni bajaring, progressni kuzating va mukofotlaringizni oling.</p>
      </section>
      ${renderMissionCards(missions)}
      ${renderFooter()}
    </section>
  `;
}

function renderLeaderboards() {
  const renderList = (users, emptyText) => users.length
    ? `<ol class="leaderboard-list">${users.map((user, index) => `
        <li><span class="leaderboard-rank">${index + 1}</span>
          <strong>${escapeHtml(user.nickname)}</strong>
          <span>${escapeHtml(user.score)}</span></li>
      `).join("")}</ol>`
    : `<p class="form-hint">${emptyText}</p>`;
  return `
    <section class="leaderboards">
      <h2 class="section-title">Leaderboard</h2>
      <article class="leaderboard-card">
        <h3>Eng ko‘p buyurtma berganlar</h3>
        ${renderList(leaderboardData.order_users, "Hozircha buyurtmalar yo‘q.")}
      </article>
      <article class="leaderboard-card">
        <h3>Eng ko‘p do‘st taklif qilganlar</h3>
        ${renderList(leaderboardData.invited_users, "Hozircha takliflar yo‘q.")}
      </article>
    </section>
  `;
}

function renderFooter() {
  return `<footer class="app-footer">© 2026 FollowBuyurtma. UPDATE Inc.</footer>`;
}

function renderEventCards() {
  if (!events.length) return `<div class="empty">Hozircha faol tadbir yo‘q.</div>`;
  return `<div class="contest-list">${events.map(event => `
    <article class="contest-card event-card">
      ${event.image_data ? `<img class="event-image" src="${escapeHtml(event.image_data)}" alt="">` : ""}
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
    const requiredChannels = [
      ...(contest.required_channels || []),
      ...(contest.optional_channels || []),
    ];
    const channels = requiredChannels.length
      ? `<div class="contest-channels"><strong>Majburiy obuna:</strong>${requiredChannels.map(channel =>
        `<a href="https://t.me/${encodeURIComponent(channel.slice(1))}" target="_blank" rel="noopener noreferrer">${escapeHtml(channel)}</a>`
      ).join("")}</div>`
      : `<p class="form-hint">Obuna talabi yo‘q</p>`;
    const isActive = contest.status === "active";
    const participantLimitReached = contest.finish_type === "participants" &&
      Number(contest.participant_count) >= Number(contest.participant_limit);
    const buttonText = !isActive
      ? "Yakunlangan"
      : contest.joined
      ? "Qatnashyapsiz"
      : contest.required_subscribed === false
        ? "Majburiy obunani bajaring"
      : participantLimitReached
        ? "Qatnashchilar soni to‘ldi"
        : contest.can_join ? "Konkursda qatnashish" : "Tez kunda boshlanadi";
    const winnerNames = (contest.winners || []).map((winner, index) =>
      winner.username ? `@${winner.username}` : `G‘olib #${index + 1}`
    );
    const finishDescription = contest.finish_type === "time"
      ? `Tugash vaqti: ${formatTashkent(contest.ends_at)}`
      : contest.finish_type === "participants"
        ? `Maqsad: ${Number(contest.participant_limit)} qatnashchi`
        : "Admin yakunlaydi";
    return `
      <article class="contest-card" data-contest-id="${escapeHtml(contest.id)}">
        <div class="contest-title-row">
          <h3>${escapeHtml(contest.title)}</h3>
          <span class="contest-count">${Number(contest.participant_count)} qatnashchi</span>
        </div>
        <p>${escapeHtml(contest.description || "Tadbir haqida qo‘shimcha ma’lumot yo‘q.")}</p>
        <div class="contest-dates">
          <span>Boshlanishi: ${escapeHtml(formatTashkent(contest.starts_at))}</span>
          <span>${escapeHtml(finishDescription)}</span>
          <span>G‘oliblar: ${Number(contest.winner_count)}</span>
        </div>
        ${channels}
        ${contest.status === "completed" ? `
          <div class="contest-winners">
            <strong>${winnerNames.length ? "Tasodifiy tanlangan g‘oliblar" : "G‘olib aniqlanmadi"}</strong>
            ${winnerNames.length ? `<ol>${winnerNames.map(name => `<li>${escapeHtml(name)}</li>`).join("")}</ol>` : ""}
          </div>
        ` : ""}
        <button class="primary-button" type="button" data-join-contest
          ${!isActive || contest.joined || !contest.can_join ? "disabled" : ""}>
          ${buttonText}
        </button>
        <div class="contest-message" aria-live="polite"></div>
      </article>
    `;
  }).join("")}</div>`;
}

function renderGlobalSubscriptions(includeOptional) {
  const required = globalSubscriptions.filter(channel => channel.subscription_type === "required");
  const requiredKey = required.map(channel => channel.chat_username).sort().join("|");
  const optional = includeOptional
    ? globalSubscriptions.filter(channel => channel.subscription_type === "optional")
    : [];
  if (required.length && subscriptionsConfirmedFor === requiredKey) return "";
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

function renderOrderList(orders, emptyMessage, filter = "", compact = false) {
  const needle = filter.trim().toLowerCase();
  const visible = orders.filter(order =>
    `${order.public_id} ${statusNames[order.status] || order.status}`.toLowerCase().includes(needle)
  );
  if (!visible.length) return `<div class="empty">${escapeHtml(emptyMessage)}</div>`;

  return `<div class="orders">${visible.map(order => {
    const percentage = Math.max(0, Math.min(100, Number(order.percentage) || 0));
    if (compact) {
      return `
        <article class="order compact-order">
          <div class="order-head">
            <div class="order-title">
              <strong>${escapeHtml(order.public_id)}</strong>
              <span>${escapeHtml(statusNames[order.status] || order.status)}</span>
            </div>
            <div class="progress"><i style="width:${percentage}%"></i></div>
            <div class="order-meta">
              <span>Jarayon: ${Number(order.completed_subscribers)} / ${Number(order.total_subscribers)}</span>
              <span>${percentage}%</span>
            </div>
          </div>
        </article>
      `;
    }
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
        ${order.channel_username ? `
          <div class="order-channel-summary">
            <a class="channel-link" href="${escapeHtml(order.target_url || `https://t.me/${encodeURIComponent(order.channel_username.slice(1))}`)}"
              target="_blank" rel="noopener noreferrer">
              ${escapeHtml(order.channel_title || order.channel_username)}
            </a>
            <span>Har obuna: ${Number(order.per_subscriber_upcoins)} UPcoin</span>
          </div>
        ` : ""}
        ${["pending", "processing"].includes(order.status) ? `
          <div class="order-management" data-order-management>
            <form class="order-extend-form form-card">
              <label class="field"><span>Buyurtmani cho'zish (qo'shimcha obunachilar)</span>
                <input name="subscribers" type="number" min="1" step="1" required>
              </label>
              <button class="secondary-button" type="submit">Buyurtmani kengaytirish</button>
              <div class="form-message" aria-live="polite"></div>
            </form>
            <form class="order-penalty-form form-card">
              <label class="check-row">
                <input name="penalty_enabled" type="checkbox" disabled>
                <span>Chiqib ketish jarimasini yoqish</span>
              </label>
              <label class="field"><span>Jarima (%)</span>
                <input name="penalty_percent" type="number" min="100" max="120" value="120" step="0.01" required disabled>
              </label>
              <label class="field"><span>Qaytarilgan UPcoin</span>
                <select name="penalty_destination" disabled>
                  <option value="extend">Buyurtmani kengaytirish</option>
                  <option value="owner">Mening balansimga qaytarish</option>
                </select>
              </label>
              <p class="form-hint" data-penalty-premium-note>Jarima sozlamasini Prime yoki Prime Plus a’zolari ishlata oladi. 30 daqiqa ichida qayta obuna bo‘lmasa, belgilangan UPcoin jarimasi olinadi.</p>
              <button class="secondary-button" type="submit" disabled>Jarima sozlamalarini saqlash</button>
              <button class="secondary-button" type="button" data-check-memberships>Obunalarni qayta tekshirish</button>
              <div class="form-message" aria-live="polite"></div>
            </form>
          </div>
        ` : ""}
        <div class="table-wrap">
          <table>
            <thead><tr><th>№</th><th>Telegram username</th><th>Telegram ID</th><th>Obuna vaqti</th><th>Tekshiruv</th></tr></thead>
            <tbody><tr><td colspan="5">Yuklanmoqda...</td></tr></tbody>
          </table>
        </div>
      </article>
    `;
  }).join("")}</div>`;
}

function renderMarketplaceOrders(filter = "") {
  const needle = filter.trim().toLowerCase();
  const visible = marketOrders.filter(order =>
    `${order.public_id} ${order.channel_title} ${order.channel_username} ${order.target_type}`
      .toLowerCase()
      .includes(needle)
  );
  if (!visible.length) {
    return `<div class="empty">Hozircha faol buyurtmalar yo‘q.</div>`;
  }
  return `<div class="market-orders">${visible.map(order => `
    <article class="market-order" data-market-order="${Number(order.id)}">
      <img class="market-order-image" src="${escapeHtml(order.channel_photo_url)}"
        alt="${escapeHtml(order.channel_title)} kanali rasmi" loading="lazy">
      <div class="market-order-content">
        <div class="market-order-heading">
          <div>
            <span class="eyebrow">${escapeHtml(order.public_id)}</span>
            <h3>${escapeHtml(order.channel_title || order.channel_username)}</h3>
          </div>
          <span class="market-order-reward">+${Number(order.per_subscriber_upcoins)} UPcoin</span>
        </div>
        <a class="channel-link" href="${escapeHtml(order.channel_url)}"
          target="_blank" rel="noopener noreferrer">${escapeHtml(order.channel_username)}</a>
        <div class="progress"><i style="width:${Math.max(0, Math.min(100, Number(order.percentage) || 0))}%"></i></div>
        <div class="order-meta">
          <span>Jami ${Number(order.total_subscribers)} ta</span>
          <span>Qoldi ${Number(order.remaining_subscribers)} ta</span>
        </div>
        <div class="market-order-actions">
          <a class="secondary-button" href="${escapeHtml(order.channel_url)}"
            target="_blank" rel="noopener noreferrer">${order.target_type === "telegram_bot"
              ? "Botni ochish"
              : order.target_type === "website" ? "Saytni ochish" : "Obuna bo‘lish"}</a>
          <button class="primary-button" type="button" data-verify-order="${Number(order.id)}">
            Tekshirish
          </button>
        </div>
        <p class="form-message" aria-live="polite"></p>
      </div>
    </article>
  `).join("")}</div>`;
}

function renderSubscribedOrders(filter = "") {
  const needle = filter.trim().toLowerCase();
  const visible = subscribedOrders.filter(order =>
    `${order.public_id} ${order.channel_title} ${order.channel_username} ${order.target_type}`
      .toLowerCase()
      .includes(needle)
  );
  if (!visible.length) {
    return `<div class="empty">Hali tasdiqlangan obunalaringiz yo‘q.</div>`;
  }
  return `<div class="market-orders">${visible.map(order => `
    <article class="market-order subscribed-order">
      <div class="market-order-content">
        <div class="market-order-heading">
          <div>
            <span class="eyebrow">${escapeHtml(order.public_id)}</span>
            <h3>${escapeHtml(order.channel_title || order.channel_username)}</h3>
          </div>
          <span class="user-status ${order.currently_subscribed ? "" : "banned"}">
            ${order.currently_subscribed ? "Obuna faol" : "Obunadan chiqqan"}
          </span>
        </div>
        <a class="channel-link" href="${escapeHtml(order.channel_url)}"
          target="_blank" rel="noopener noreferrer">${escapeHtml(order.channel_username)}</a>
        <div class="order-meta">
          <span>Bonus: ${Number(order.reward_upcoins)} UPcoin</span>
          <span>Tasdiqlangan: ${escapeHtml(formatTashkent(order.verified_at))}</span>
        </div>
      </div>
    </article>
  `).join("")}</div>`;
}

function renderOrdersTab(mode) {
  const isHistory = mode === "history";
  const selected = isHistory
    ? allOrders.filter(order => ["completed", "cancelled"].includes(order.status))
    : allOrders.filter(order => ["pending", "processing"].includes(order.status));
  const heading = isHistory ? "Buyurtmalar tarixi" : "Buyurtmalar";
  const empty = isHistory ? "Buyurtmalar tarixi hozircha bo‘sh." : "Faol buyurtmalar topilmadi.";
  const selectedView = ["market", "subscribed"].includes(ordersView) ? ordersView : "mine";
  return `
    <h2 class="section-title">${heading}</h2>
    ${!isHistory ? `
      <div class="order-view-switch" role="tablist" aria-label="Buyurtmalar bo‘limi">
        <button type="button" role="tab" data-orders-view="mine" aria-selected="${selectedView === "mine"}"
          class="${selectedView === "mine" ? "active" : ""}">Mening buyurtmalarim <span>${selected.filter(order => ["pending", "processing"].includes(order.status)).length}</span></button>
        <button type="button" role="tab" data-orders-view="market" aria-selected="${selectedView === "market"}"
          class="${selectedView === "market" ? "active" : ""}">Obuna bo‘lish <span>${marketOrders.length}</span></button>
        <button type="button" role="tab" data-orders-view="subscribed" aria-selected="${selectedView === "subscribed"}"
          class="${selectedView === "subscribed" ? "active" : ""}">Obuna bo‘lganlarim <span>${subscribedOrders.length}</span></button>
      </div>
    ` : ""}
    <label class="search">
      <input id="search" type="search"
        placeholder="${isHistory ? "Buyurtma raqami bo‘yicha izlash" : selectedView === "mine" ? "Buyurtma raqami bo‘yicha izlash" : "Kanal nomi yoki username"}"
        aria-label="Buyurtmalarni qidirish">
    </label>
    ${!isHistory && selectedView === "market"
      ? `<p class="form-hint orders-help">Kanalga obuna bo‘ling va “Tekshirish”ni bosing. Mukofot tasdiqlangach balansga tushadi.</p>`
      : ""}
    <div id="orderList">${isHistory
      ? renderOrderList(selected, empty)
      : selectedView === "mine"
        ? renderOrderList(selected, empty)
        : selectedView === "subscribed"
          ? renderSubscribedOrders()
          : renderMarketplaceOrders()}</div>
  `;
}

function renderCreateOrder() {
  return `
    <section class="hero">
      <h2>Yangi buyurtma</h2>
      <p>Maqsad turini tanlang, kerakli odamlar sonini kiriting va har bir tasdiqlangan amal uchun mukofotni belgilang.</p>
    </section>
    <form id="orderForm" class="form-card">
      <label class="field">
        <span>Buyurtma manzili turi</span>
        <select name="target_type">
          <option value="telegram_channel">Telegram kanal</option>
          <option value="telegram_group">Telegram guruh</option>
          <option value="telegram_bot">Telegram bot</option>
          <option value="website">Sayt</option>
        </select>
      </label>
      <label class="field">
        <span class="order-target-label">Ochiq Telegram kanal havolasi</span>
        <input name="target_url" maxlength="500"
          placeholder="@kanal_nomi yoki https://t.me/kanal_nomi" required>
      </label>
      <label class="field order-verification-field" hidden>
        <span>Faqat o‘qish uchun tekshiruv backend URL’i</span>
        <input name="verification_api_url" type="url" maxlength="500"
          placeholder="https://api.example.com/check" autocomplete="url">
        <small class="form-hint order-verification-hint"></small>
      </label>
      <label class="field">
        <span>Obunachilar soni</span>
        <input name="subscribers" type="number" min="1" step="1" inputmode="numeric" placeholder="Masalan, 100" required>
      </label>
      <label class="field">
        <span>Har bir obunachi uchun UPcoin</span>
        <input name="per_subscriber_upcoins" type="number" min="1" step="1" inputmode="numeric" placeholder="Masalan, 2" required>
      </label>
      <label class="field">
        <span>To‘lov usuli</span>
        <select name="payment_method">
          <option value="upcoin" selected>UPcoin</option>
          <option value="stars">Telegram Stars</option>
        </select>
      </label>
      <p class="total-box">To‘lanadi: <strong id="orderTotal">0</strong> <span id="orderUnit">UPcoin</span> <span id="orderDiscount"></span></p>
      <p class="form-hint">Bot tokeni so‘ralmaydi yoki saqlanmaydi. Bot backend faqat GET so‘rovini qabul qilib, telegram_id bo‘yicha {"started":true} qaytarishi kerak; sayt backend esa {"registered":true} qaytaradi. Buyurtma @FollowBuyurtmalar kanalida e’lon qilinadi.</p>
      <p class="form-hint">Buyurtma joylanganda UPcoin balansdan yechiladi; haqiqiy obunachiga tasdiqdan keyin mukofot beriladi.</p>
      <button class="primary-button" type="submit">Buyurtmani yaratish</button>
      <div id="formMessage" aria-live="polite"></div>
    </form>
  `;
}

function renderProfile() {
  if (!profile) return `<div class="empty">Profil ma’lumotlari yuklanmoqda...</div>`;
  const fullName = [profile.first_name, profile.last_name].filter(Boolean).join(" ");
  const rewards = promoData.redemptions.map(redemption => {
    if (redemption.reward_type === "gift") {
      return `<li>${escapeHtml(redemption.gift_description)}</li>`;
    }
    if (redemption.reward_type === "upcoins") {
      return `<li>${escapeHtml(redemption.reward_value)} UPcoin promokod bonusi</li>`;
    }
    return `<li>${escapeHtml(redemption.reward_value)}% chegirma · ${redemption.status === "consumed" ? "ishlatildi" : "keyingi buyurtmaga tayyor"}</li>`;
  }).join("");
  return `
    <section class="hero">
      <h2>${escapeHtml(fullName || "Foydalanuvchi")}</h2>
      <p>Hisobingiz va UPcoin balansingiz haqidagi ma’lumotlar.</p>
    </section>
    <section class="profile-card">
      <div class="profile-row"><span>Telegram username</span><strong>${escapeHtml(profile.username ? `@${profile.username}` : "Ko‘rsatilmagan")}</strong></div>
      <div class="profile-row"><span>ID</span><strong>${escapeHtml(profile.id)}</strong></div>
      <div class="profile-row"><span>Telegram ID</span><strong>${escapeHtml(profile.telegram_id)}</strong></div>
      <div class="profile-row"><span>UPcoin balans</span><strong>${escapeHtml(profile.balance)} UPcoin</strong></div>
      <div class="profile-row"><span>Ro‘yxatdan o‘tgan</span><strong>${escapeHtml(formatTashkent(profile.registered_at))}</strong></div>
    </section>
    <button class="primary-button settings-entry-button" type="button" data-navigate="settings">⚙️ Sozlamalar</button>
    <button class="secondary-button" type="button" data-navigate="premium">Premium tariflari va xaridlar</button>
    <button class="secondary-button" type="button" data-navigate="campaigns">UPcoin kampaniyalari</button>
    <button class="secondary-button" type="button" data-navigate="api-keys">UPcoin API kalitlari</button>
    <section class="profile-tools">
      <form class="promo-redeem-form form-card">
        <h2>Promokoddan foydalanish</h2>
        <label class="field"><span>Promokod</span><input name="code" maxlength="32" autocomplete="off" required></label>
        <button class="primary-button" type="submit">Promokodni qo‘llash</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      ${promoData.pending_discount ? `
        <div class="total-box">Keyingi buyurtmaga ${escapeHtml(promoData.pending_discount.reward_value)}% chegirma saqlangan.</div>
      ` : ""}
      ${rewards ? `<section class="promo-rewards"><h3>Promokod sovg‘alari</h3><ul>${rewards}</ul></section>` : ""}
    </section>
    <form class="transfer-form form-card">
      <h2>UPcoin yuborish</h2>
      <label class="field"><span>Qabul qiluvchining Telegram ID raqami</span><input name="telegram_id" type="number" min="1" step="1" required></label>
      <label class="field"><span>UPcoin miqdori</span><input name="amount" type="number" min="1" max="1000000000" step="1" required></label>
      <button class="primary-button" type="submit">UPcoin yuborish</button>
      <div class="form-message" aria-live="polite"></div>
    </form>
    <section class="referral-card">
      <h2>Do‘st taklif qilish</h2>
      <div class="referral-code"><span>Referral kodingiz</span><strong>${escapeHtml(referralData?.referral_code || "—")}</strong></div>
      <div class="referral-stats">
        ${metric(referralData?.invited_count ?? 0, "Taklif qilingan")}
        ${metric(referralData?.rewarded_count ?? 0, "Birinchi buyurtma")}
        ${metric(referralData?.earned_upcoins ?? 0, "Takliflardan UPcoin")}
        ${metric(referralData?.received_upcoins ?? 0, "Siz olgan bonus")}
      </div>
      <p class="form-hint">Taklif havolasini olish uchun botdagi “Do‘st taklif qilish” tugmasini yoki /referral buyrug‘ini bosing. Referral mukofoti do‘stingiz birinchi buyurtmasini yaratganda beriladi.</p>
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
    ${renderFooter()}
  `;
}

function renderUserApiKeys() {
  const keys = userApiKeys.map(key => `
    <article class="profile-card">
      <div class="profile-row">
        <strong>${escapeHtml(key.name)}</strong>
        <span>${key.active ? "Faol" : "O‘chirilgan"}</span>
      </div>
      <div class="profile-row"><span>Kalit prefiksi</span><code>${escapeHtml(key.key_prefix)}…</code></div>
      <div class="profile-row"><span>Yaratildi</span><span>${escapeHtml(formatTashkent(key.created_at))}</span></div>
      <div class="profile-row"><span>Oxirgi so‘rov</span><span>${key.last_used_at ? escapeHtml(formatTashkent(key.last_used_at)) : "Hali ishlatilmagan"}</span></div>
      ${key.active ? `
        <form class="user-api-key-rename form-card" data-key-id="${escapeHtml(key.id)}">
          <label class="field"><span>Kalit nomi</span><input name="name" maxlength="80" value="${escapeHtml(key.name)}" required></label>
          <button class="secondary-button" type="submit">Nomini saqlash</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
        <div class="form-actions">
          <button class="secondary-button" type="button" data-rotate-user-api-key="${escapeHtml(key.id)}">Kalitni almashtirish</button>
          <button class="secondary-button danger-button" type="button" data-revoke-user-api-key="${escapeHtml(key.id)}">Bekor qilish</button>
        </div>
      ` : ""}
    </article>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      <section class="hero">
        <h2>UPcoin API kalitlari</h2>
        <p>API kalit egasining balansidan UPcoinni avtomatik yechib, mavjud Follow Buyurtma foydalanuvchisiga yuboring.</p>
        <p class="form-hint">Kalit sirini faqat yaratganda yoki almashtirganda ko‘rasiz. Uni faqat o‘z serveringizda saqlang — brauzer kodiga joylamang.</p>
      </section>
      ${userApiKeyLoading ? `<div class="empty">API kalitlari yuklanmoqda...</div>` : ""}
      ${userApiKeyError ? `<div class="empty error">${escapeHtml(userApiKeyError)}</div>` : ""}
      ${userApiKeySecret ? `
        <div class="admin-ai-notice">
          <strong>Yangi API kaliti — hozir nusxalab oling:</strong>
          <code>${escapeHtml(userApiKeySecret)}</code>
          <button class="secondary-button" type="button" data-copy-user-api-key>Nusxalash</button>
        </div>
      ` : ""}
      <form class="user-api-key-create form-card">
        <label class="field"><span>Kalit nomi</span><input name="name" maxlength="80" placeholder="Mening saytim" required></label>
        <button class="primary-button" type="submit">Yangi API kalit yaratish</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      <details class="admin-editor">
        <summary>API ulash qo‘llanmasi</summary>
        <div class="form-card">
          <p><strong>POST</strong> <code>${escapeHtml(window.location.origin)}/api/partner/upcoins/transfer</code></p>
          <p><code>Authorization: Bearer &lt;API kaliti&gt;</code></p>
          <p><code>Content-Type: application/json</code></p>
          <pre>{"user_id": 12580, "upcoins": 500, "reference": "order-2026-001"}</pre>
          <p class="form-hint">Har bir sotib olish uchun o‘zgarmas va takrorlanmas reference yuboring. Takroriy so‘rov UPcoinni qayta yechmaydi. Javobda sender_balance va recipient_balance qaytadi; xatolar HTTP 4xx/5xx kodi bilan beriladi.</p>
        </div>
      </details>
      <h3 class="section-title">Yaratilgan kalitlar</h3>
      ${keys || (!userApiKeyLoading ? `<div class="empty">Hali API kaliti yaratilmagan.</div>` : "")}
      ${renderFooter()}
    </section>
  `;
}

function renderPremiumPage() {
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      <section class="premium-section">
        <h2>Premium</h2>
        ${premiumData.membership ? `<div class="total-box">Faol tarif: <strong>${escapeHtml(premiumData.membership.name)}</strong> · ${escapeHtml(formatTashkent(premiumData.membership.expires_at))} gacha · kuniga ${Number(premiumData.membership.daily_upcoins_min)}–${Number(premiumData.membership.daily_upcoins_max)} UPcoin</div>` : ""}
        ${premiumData.pending_request ? `<div class="total-box">Premium to‘lov so‘rovingiz tasdiqlanishi kutilmoqda.</div>` : ""}
        ${(premiumData.plans || []).map(plan => `
          <article class="profile-card premium-plan-card">
            <h3>${escapeHtml(plan.name)}</h3>
            <p>${Number(plan.duration_days)} kun · kuniga ${Number(plan.daily_upcoins_min)}–${Number(plan.daily_upcoins_max)} UPcoin</p>
            <p>Referral: sizga ${Number(plan.referrer_upcoins)} UPcoin, do‘stingizga ${Number(plan.invitee_upcoins)} UPcoin · birinchi buyurtmaga ${Number(plan.first_order_discount_percent)}% chegirma</p>
            <div class="profile-row"><span>Stars</span><strong>${Number(plan.stars_price) || "Mavjud emas"}</strong></div>
            <div class="profile-row"><span>UZS</span><strong>${Number(plan.uzs_price) || "Mavjud emas"}</strong></div>
            <div class="profile-row"><span>USD</span><strong>${plan.usd_price_minor ? `$${(Number(plan.usd_price_minor) / 100).toFixed(2)}` : "Mavjud emas"}</strong></div>
            ${Number(plan.stars_price) > 0 ? `<button class="primary-button" type="button" data-buy-premium-stars="${escapeHtml(plan.id)}">Stars bilan olish</button>` : ""}
            ${(Number(plan.uzs_price) > 0 || Number(plan.usd_price_minor) > 0) ? `
              <form class="premium-request-form form-card" data-premium-plan="${escapeHtml(plan.id)}">
                <label class="field"><span>To‘lov turi</span>
                  <select name="currency">
                    ${Number(plan.uzs_price) > 0 ? `<option value="UZS">UZS · ${Number(plan.uzs_price)}</option>` : ""}
                    ${Number(plan.usd_price_minor) > 0 ? `<option value="USD">USD · $${(Number(plan.usd_price_minor) / 100).toFixed(2)}</option>` : ""}
                  </select>
                </label>
                <label class="field"><span>Kartangizning oxirgi 4 raqami</span><input name="card_last4" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label>
                <label class="field"><span>Izoh yoki qo‘shimcha detal (ixtiyoriy)</span><input name="details" maxlength="1000"></label>
                <button class="secondary-button" type="submit" ${premiumData.pending_request ? "disabled" : ""}>To‘lov so‘rovini yuborish</button>
                <div class="form-message" aria-live="polite"></div>
              </form>
            ` : ""}
          </article>
        `).join("") || `<div class="empty">Hozircha Premium tarifi mavjud emas.</div>`}
      </section>
      ${renderFooter()}
    </section>
  `;
}

function registrationCampaignLink(campaign) {
  const url = new URL(campaign.target_url);
  if (campaign.integration === "partner_bot") {
    url.searchParams.set("start", `fbc_${campaign.id}`);
  } else {
    url.searchParams.set("campaign_id", campaign.id);
  }
  return url.toString();
}

function renderRegistrationCampaigns() {
  const integrations = registrationCampaignData.integrations || {};
  const campaigns = (registrationCampaignData.campaigns || []).map(campaign => {
    const remaining = Number(campaign.remaining_upcoins || 0);
    const complete = Number(campaign.completed_registrations || 0);
    const target = Number(campaign.target_registrations || 0);
    return `
      <article class="profile-card">
        <div class="profile-row"><strong>${escapeHtml(campaign.title)}</strong><span>${campaign.integration === "website" ? "Sayt" : "Bot"}</span></div>
        <p>${Number(campaign.reward_upcoins)} UPcoin / ro‘yxatdan o‘tish · ${complete}/${target} bajarildi · ${remaining} UPcoin qolgan</p>
        <p class="form-hint">Kampaniya egasi: ${escapeHtml(campaign.owner_name || "Foydalanuvchi")}</p>
        <div class="form-actions">
          <a class="secondary-button" href="${escapeHtml(registrationCampaignLink(campaign))}" target="_blank" rel="noopener noreferrer">Xizmatni ochish</a>
          ${campaign.integration === "website" && !campaign.is_owner
            ? `<button class="primary-button" type="button" data-claim-registration-campaign="${escapeHtml(campaign.id)}">Ro‘yxatdan o‘tishni tekshirish</button>`
            : ""}
          ${campaign.is_owner
            ? `<button class="secondary-button danger-button" type="button" data-cancel-registration-campaign="${escapeHtml(campaign.id)}">Kampaniyani bekor qilish</button>`
            : ""}
        </div>
      </article>
    `;
  }).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      <section class="hero">
        <h2>UPcoin kampaniyalari</h2>
        <p>Sayt yoki botdagi ro‘yxatdan o‘tish uchun mukofot belgilang. Budjet yaratilganda balansdan ajratiladi; bekor qilingan kampaniyaning ishlatilmagan qismi qaytariladi.</p>
        <p class="total-box">Mavjud balans: <strong>${Number(registrationCampaignData.balance || 0)} UPcoin</strong></p>
      </section>
      ${registrationCampaignError ? `<div class="empty error">${escapeHtml(registrationCampaignError)}</div>` : ""}
      ${registrationCampaignLoading ? `<div class="empty">Kampaniyalar yuklanmoqda...</div>` : ""}
      <details class="admin-editor admin-create">
        <summary>＋ Kampaniya yaratish</summary>
        <form class="registration-campaign-form form-card">
          <label class="field"><span>Kampaniya nomi</span><input name="title" maxlength="100" required></label>
          <label class="field"><span>Xizmat turi</span>
            <select name="integration">
              <option value="website" ${integrations.website ? "" : "disabled"}>Sayt</option>
              <option value="partner_bot" ${integrations.partner_bot ? "" : "disabled"}>Telegram bot</option>
            </select>
          </label>
          <label class="field"><span>Sayt yoki bot havolasi</span><input name="target_url" type="url" inputmode="url" placeholder="https://t.me/bot_nomi yoki https://example.com" maxlength="500" required></label>
          <p class="form-hint">Bot callback’ida campaign_id maydoni yuboriladi. Sayt tekshiruvi admin sozlagan API orqali bajariladi.</p>
          ${!integrations.website || !integrations.partner_bot
            ? `<p class="form-hint">Ulanmagan xizmatlar kampaniya turini tanlashda vaqtincha o‘chiq. Admin ularni Bonus va chegirma sahifasidan sozlaydi.</p>`
            : ""}
          <div class="date-fields">
            <label class="field"><span>Har bir ro‘yxatdan o‘tish uchun UPcoin</span><input name="reward_upcoins" type="number" min="1" max="1000000000" step="1" value="1" required></label>
            <label class="field"><span>Maqsadli ro‘yxatdan o‘tishlar</span><input name="target_registrations" type="number" min="1" max="1000000" step="1" value="10" required></label>
          </div>
          <p class="total-box">Ajratiladigan budjet: <strong data-campaign-budget>10 UPcoin</strong></p>
          <button class="primary-button" type="submit">Budjetni ajratib kampaniya yaratish</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
      </details>
      <h3 class="section-title">Faol kampaniyalar va sizniki</h3>
      ${campaigns || (!registrationCampaignLoading ? `<div class="empty">Faol kampaniya topilmadi.</div>` : "")}
      ${renderFooter()}
    </section>
  `;
}

function renderSettings() {
  const lang = profile?.language || "uz";
  const labels = {
    uz: {
      title: "Sozlamalar", language: "Til", sound: "Ovozlar", soundHint: "Mukofot va aylanish ovozlari",
      telegramId: "Telegram ID o‘zgartirish", telegramHint: "Yangi Telegram akkaunt botda /start bosgan bo‘lishi kerak.",
      danger: "Xavfli zona", delete: "Akkauntni o‘chirish",
      deleteHint: "Profil ma’lumotlari o‘chiriladi; buyurtma va moliyaviy tarix saqlanadi.",
      save: "Saqlash", yes: "Yoqilgan", no: "O‘chirilgan",
    },
    rus: {
      title: "Настройки", language: "Язык", sound: "Звуки", soundHint: "Звуки награды и вращения",
      telegramId: "Изменить Telegram ID", telegramHint: "Новый Telegram аккаунт должен был запустить бота командой /start.",
      danger: "Опасная зона", delete: "Удалить аккаунт",
      deleteHint: "Данные профиля удалятся, история заказов и платежей сохранится.",
      save: "Сохранить", yes: "Включено", no: "Выключено",
    },
    eng: {
      title: "Settings", language: "Language", sound: "Sounds", soundHint: "Reward and spinning sounds",
      telegramId: "Change Telegram ID", telegramHint: "The new Telegram account must have started the bot with /start.",
      danger: "Danger Zone", delete: "Delete account",
      deleteHint: "Profile data will be deleted; order and financial history will be kept.",
      save: "Save", yes: "Enabled", no: "Disabled",
    },
  }[lang];
  const soundEnabled = profile?.sound_enabled !== false;
  return `
    <section class="settings-page">
      <button class="admin-back" type="button" data-navigate="profile">← ${lang === "rus" ? "Назад" : lang === "eng" ? "Back" : "Profilga"}</button>
      <section class="settings-hero">
        <span class="admin-kicker">FOLLOW BUYURTMA</span>
        <h2>${labels.title}</h2>
      </section>
      <section class="settings-grid">
        <article class="settings-card">
          <h3>${labels.language}</h3>
          <form class="settings-language-form form-card">
            <label class="field"><span>${labels.language}</span>
              <select name="language">
                <option value="uz" ${lang === "uz" ? "selected" : ""}>🇺🇿 O‘zbekcha</option>
                <option value="rus" ${lang === "rus" ? "selected" : ""}>🇷🇺 Русский</option>
                <option value="eng" ${lang === "eng" ? "selected" : ""}>🇬🇧 English</option>
              </select>
            </label>
            <button class="primary-button" type="submit">${labels.save}</button>
            <div class="form-message" aria-live="polite"></div>
          </form>
        </article>
        <article class="settings-card">
          <div class="settings-toggle-heading">
            <div><h3>${labels.sound}</h3><p>${labels.soundHint}</p></div>
            <label class="toggle">
              <input type="checkbox" name="sound_enabled" ${soundEnabled ? "checked" : ""}>
              <span aria-hidden="true"></span>
            </label>
          </div>
          <strong class="settings-toggle-state">${soundEnabled ? labels.yes : labels.no}</strong>
        </article>
      </section>
      <section class="danger-zone">
        <h2>${labels.danger}</h2>
        <form class="telegram-id-change-form form-card">
          <h3>${labels.telegramId}</h3>
          <p class="form-hint">${labels.telegramHint}</p>
          <label class="field"><span>Telegram ID</span><input name="telegram_id" type="number" min="1" step="1" required></label>
          <button class="secondary-button" type="submit">${labels.save}</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
        <div class="account-delete-card">
          <h3>${labels.delete}</h3>
          <p class="form-hint">${labels.deleteHint}</p>
          <button class="secondary-button danger-button" type="button" data-delete-account>${labels.delete}</button>
        </div>
      </section>
      ${renderFooter()}
    </section>
  `;
}

function renderSpinner() {
  return `
    <section class="spinner-page">
      <section class="spinner-hero">
        <span class="spinner-kicker">✦ FOLLOW BUYURTMA · SPINNER ✦</span>
        <h2>Omad g‘ildiragi</h2>
        <p>G‘ildirakni aylantiring va mukofotingizni qo‘lga kiriting.</p>
      </section>
      <div class="spinner-wheel" aria-label="Mukofot spinneri">
        <div class="spinner-wheel-inner">
          <span class="spinner-wheel-core-mark">✦</span>
          <strong>SPIN</strong>
          <span class="spinner-wheel-core-caption">OMAD</span>
        </div>
        <div class="spinner-pointer" aria-hidden="true"></div>
      </div>
      <button class="primary-button spinner-spin-button" type="button" ${spinnerTicket ? "" : "disabled"}>
        <span aria-hidden="true">✦</span> AYLANTIRISH
      </button>
      <div class="spinner-result" aria-live="polite"></div>
    </section>
  `;
}

function renderTopup() {
  const prices = topupOptions.prices || {};
  const unitPrice = currency => Number(prices[currency] || 0);
  const availableCards = currency => (topupOptions.cards || [])
    .filter(card => card.currency === currency && card.active);
  const pending = topupOptions.pending_request;
  const currencyLabel = { XTR: "Stars", UZS: "UZS", USD: "USD" };
  const priceLabel = currency => {
    const rate = unitPrice(currency);
    if (!rate) return "Admin narxni sozlamagan";
    if (currency === "USD") return `$${(rate / 100).toFixed(2)} / UPcoin`;
    return `${rate} ${currencyLabel[currency]} / UPcoin`;
  };
  return `
    <section class="hero">
      <h2>UPcoin sotib olish</h2>
      <p>UPcoin yoki to‘lov miqdorini kiriting. Narxlar admin belgilagan tarif asosida hisoblanadi.</p>
    </section>
    <section class="topup-prices">
      ${["XTR", "UZS", "USD"].map(currency => `
        <div class="topup-price-row"><span>${currencyLabel[currency]}</span><strong>${escapeHtml(priceLabel(currency))}</strong></div>
      `).join("")}
    </section>
    ${pending ? `
      <div class="total-box">Sizda ${escapeHtml(currencyLabel[pending.currency] || pending.currency)} bo‘yicha to‘lov so‘rovi kutilyapti. Admin tasdiqlashi yoki rad etishigacha yangisini yubora olmaysiz.</div>
    ` : ""}
    <form class="topup-form form-card">
      <label class="field"><span>To‘lov usuli</span>
        <select name="currency">
          <option value="XTR" ${unitPrice("XTR") > 0 ? "" : "disabled"}>Stars</option>
          <option value="UZS" ${unitPrice("UZS") > 0 && availableCards("UZS").length ? "" : "disabled"}>UZS · karta</option>
          <option value="USD" ${unitPrice("USD") > 0 && availableCards("USD").length ? "" : "disabled"}>USD · karta</option>
        </select>
      </label>
      <label class="field"><span>UPcoin miqdori</span>
        <input name="upcoins" type="number" min="1" max="1000000000" step="1" required>
      </label>
      <label class="field"><span>To‘lov miqdori</span>
        <input name="amount" type="number" min="1" step="any" required>
      </label>
      <section class="topup-fiat-details" hidden>
        <h3>To‘lov uchun karta</h3>
        <div class="topup-cards"></div>
        <label class="field"><span>Kartangiz oxirgi 4 raqami</span>
          <input name="card_last4" type="text" inputmode="numeric" maxlength="4" pattern="[0-9]{4}">
        </label>
        <label class="field"><span>Izoh yoki qo‘shimcha ma’lumot (ixtiyoriy)</span>
          <textarea name="details" rows="2" maxlength="500"></textarea>
        </label>
      </section>
      <button class="primary-button" type="submit" ${pending ? "disabled" : ""}>
        ${pending ? "So‘rov kutilmoqda" : "Davom etish"}
      </button>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderGames() {
  if (!games.length) return `<div class="empty">Hozircha faol test yo‘q.</div>`;
  return `<section class="quiz-list">${games.map(game => `
    <form class="quiz-card quiz-play-form" data-game-id="${escapeHtml(game.id)}">
      <div class="quiz-heading">
        <h2>${escapeHtml(game.title)}</h2>
        <span>${escapeHtml(game.reward_upcoins)} UPcoin</span>
      </div>
      <p>${escapeHtml(game.question)}</p>
      ${game.question_image_data
        ? `<img class="quiz-image" src="${escapeHtml(game.question_image_data)}" alt="">`
        : ""}
      <div class="quiz-choices">
        ${game.choices.map((choice, index) => `
          <label class="quiz-choice">
            <input type="radio" name="choice_index" value="${index}" required ${game.already_won ? "disabled" : ""}>
            <span>${escapeHtml(choice.text)}</span>
            ${choice.image_data ? `<img class="quiz-image" src="${escapeHtml(choice.image_data)}" alt="">` : ""}
          </label>
        `).join("")}
      </div>
      <button class="primary-button" type="submit" ${game.already_won ? "disabled" : ""}>
        ${game.already_won ? "Mukofot olingan" : "Javobni tekshirish"}
      </button>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `).join("")}</section>`;
}

function hasAdminPermission(permission) {
  if (profile?.admin_role === "super_admin") return true;
  const permissions = profile?.admin_permissions || [];
  if (permissions.includes(permission)) return true;
  const [resource] = permission.split(".");
  const legacy = {
    spinners: "coins.manage",
    pricing: "coins.manage",
    payment_cards: "coins.manage",
    partner_api_keys: "coins.manage",
  }[resource] || `${resource}.manage`;
  if (permissions.includes(legacy)) return true;
  const [, action] = permission.split(".");
  if (action === "view" &&
      permissions.some(item => ["create", "update", "delete", "credit", "deduct", "approve", "refund"]
        .some(operation => item === `${resource}.${operation}`))) return true;
  if (permission.endsWith(".manage")) {
    return permissions.some(item => item.startsWith(`${resource}.`));
  }
  if (permission === "payments.view") {
    return permissions.includes("payments.refund") || permissions.includes("payments.approve");
  }
  return false;
}

function adminSectionNav(active) {
  const can = hasAdminPermission;
  const isSuperAdmin = profile?.admin_role === "super_admin";
  const canManageUsers = can("users.manage");
  const canManageCoins = can("coins.credit") || can("coins.deduct") || can("coins.view");
  const canManageContests = can("contests.manage");
  const canManageEvents = can("events.manage");
  const canManagePromocodes = can("promocodes.manage");
  const canManageGames = can("games.manage");
  const canManageMissions = can("missions.manage");
  const canManageAnnouncements = can("announcements.manage");
  const canManageRewards = can("rewards.manage");
  const canManagePremium = can("premium.manage");
  const canManageRoles = can("roles.manage");
  const canManageSubscriptions = can("subscriptions.manage");
  const canManageOrders = can("orders.manage");
  const canManagePayments = can("payments.view") || can("payments.refund") || can("payments.approve");
  const canManageCards = can("payment_cards.view");
  const canManagePricing = can("pricing.view");
  const canManagePartnerApiKeys = can("partner_api_keys.view");
  const item = (section, icon, label, allowed) => allowed
    ? `<button class="admin-nav-item ${active === section ? "active" : ""}" type="button"
        data-admin-section="${section}" ${active === section ? 'aria-current="page"' : ""}>
        <span aria-hidden="true">${icon}</span><span>${label}</span>
      </button>`
    : "";
  return `
    <nav class="admin-section-nav" aria-label="Admin bo‘limlari">
      <div class="admin-nav-group">
        <span class="admin-nav-group-title">Asosiy</span>
        <div class="admin-nav-items">
          ${item("overview", "▦", "Dashboard", can("dashboard.view"))}
          ${item("developer", "⌘", "Developer", can("developer.view"))}
          ${item("ai", "✦", "AI yordamchi", isSuperAdmin)}
        </div>
      </div>
      <div class="admin-nav-group">
        <span class="admin-nav-group-title">Foydalanuvchilar</span>
        <div class="admin-nav-items">
          ${item("users", "♙", "Foydalanuvchilar", canManageUsers)}
          ${item("coins", "✦", "UPcoin", canManageCoins)}
          ${item("roles", "⚙", "Rollar", canManageRoles)}
        </div>
      </div>
      <div class="admin-nav-group">
        <span class="admin-nav-group-title">Biznes</span>
        <div class="admin-nav-items">
          ${item("orders", "◷", "Buyurtmalar", canManageOrders)}
          ${item("payments", "◈", "To‘lovlar", canManagePayments)}
          ${item("cards", "▤", "Admin kartalari", canManageCards)}
          ${item("pricing", "¤", "UPcoin narxi", canManagePricing)}
          ${item("partner-api-keys", "⌘", "Hamkor API kalitlari", canManagePartnerApiKeys)}
          ${item("premium", "★", "Premium", canManagePremium)}
          ${item("rewards", "✧", "Bonus va chegirma", canManageRewards)}
          ${item("subscriptions", "◎", "Obunalar", canManageSubscriptions)}
        </div>
      </div>
      <div class="admin-nav-group">
        <span class="admin-nav-group-title">Kontent</span>
        <div class="admin-nav-items">
          ${item("events", "✧", "Tadbirlar", canManageEvents)}
          ${item("contests", "♢", "Konkurslar", canManageContests)}
          ${item("promocodes", "⌁", "Promokodlar", canManagePromocodes)}
          ${item("games", "✓", "O‘yinlar", canManageGames)}
          ${item("missions", "✦", "Missiyalar", canManageMissions)}
          ${item("spinners", "◉", "Spinner", can("spinners.manage"))}
          ${item("announcements", "↗", "E’lon", canManageAnnouncements)}
        </div>
      </div>
    </nav>
  `;
}

function adminPageHeader(title, description) {
  return `
    <header class="admin-page-header">
      <span class="admin-kicker">FOLLOW BUYURTMA · ADMIN</span>
      <h2>${title}</h2>
      <p>${description}</p>
    </header>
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
  const finishType = contest?.finish_type || "time";
  const rewardMode = contest?.reward_mode || "same";
  const commonRewardType = contest?.common_reward_type || "upcoins";
  const prizeLines = (contest?.prizes || []).map(prize =>
    prize.reward_type === "gift"
      ? `gift:${prize.description || ""}`
      : String(prize.reward_upcoins || 0),
  ).join("\n");
  const channelList = [
    ...(contest?.required_channels || contest?.channels || []),
    ...(contest?.optional_channels || []),
  ];
  return `
    <form class="contest-form form-card" data-contest-id="${escapeHtml(id)}">
      <h3>${contest ? "Konkursni tahrirlash" : "Yangi konkurs"}</h3>
      <label class="field"><span>Nomi</span>
        <input name="title" maxlength="120" value="${escapeHtml(contest?.title || "")}" required>
      </label>
      <label class="field"><span>Tavsif</span>
        <textarea name="description" rows="3" maxlength="4000">${escapeHtml(contest?.description || "")}</textarea>
      </label>
      <label class="field"><span>Majburiy obuna kanallari va guruhlari (@username, har qatorda bittadan)</span>
        <textarea name="required_channels" rows="3" placeholder="@kanal1&#10;@guruh1">${escapeHtml(channelList.join("\n"))}</textarea>
      </label>
      <div class="date-fields">
        <label class="field"><span>Boshlanishi</span><input name="starts_at" type="datetime-local" value="${localDateTime(contest?.starts_at)}"></label>
        <label class="field"><span>G‘oliblar soni</span><input name="winner_count" type="number" min="1" max="1000" step="1" value="${Number(contest?.winner_count || 1)}" required></label>
      </div>
      <label class="field"><span>Konkurs qanday tugaydi?</span>
        <select name="finish_type">
          <option value="time" ${finishType === "time" ? "selected" : ""}>Belgilangan sana va vaqtda</option>
          <option value="participants" ${finishType === "participants" ? "selected" : ""}>Qatnashchilar soniga yetganda</option>
          <option value="manual" ${finishType === "manual" ? "selected" : ""}>Faqat admin qo‘lda tugatadi</option>
        </select>
      </label>
      <label class="field contest-time-field" ${finishType === "time" ? "" : "hidden"}>
        <span>Tugash sanasi va vaqti</span>
        <input name="ends_at" type="datetime-local" value="${localDateTime(contest?.ends_at)}" ${finishType === "time" ? "required" : ""}>
      </label>
      <label class="field contest-participant-limit-field" ${finishType === "participants" ? "" : "hidden"}>
        <span>Konkursni tugatadigan qatnashchilar soni</span>
        <input name="participant_limit" type="number" min="1" max="1000000000" step="1" value="${contest?.participant_limit || ""}" ${finishType === "participants" ? "required" : ""}>
      </label>
      <label class="field"><span>Holati</span>
        <select name="status">
          <option value="draft" ${contest?.status === "draft" ? "selected" : ""}>Qoralama</option>
          <option value="active" ${!contest || contest.status === "active" ? "selected" : ""}>Faol</option>
          <option value="cancelled" ${contest?.status === "cancelled" ? "selected" : ""}>Bekor qilingan</option>
        </select>
      </label>
      <label class="field"><span>G‘oliblar mukofoti</span>
        <select name="reward_mode">
          <option value="same" ${rewardMode === "same" ? "selected" : ""}>Barcha o‘rin uchun bir xil</option>
          <option value="per_place" ${rewardMode === "per_place" ? "selected" : ""}>Har bir o‘ringa alohida</option>
        </select>
      </label>
      <div class="contest-common-prize" ${rewardMode === "same" ? "" : "hidden"}>
        <label class="field"><span>Mukofot turi</span>
          <select name="common_reward_type">
            <option value="upcoins" ${commonRewardType === "upcoins" ? "selected" : ""}>UPcoin</option>
            <option value="gift" ${commonRewardType === "gift" ? "selected" : ""}>Maxsus xabar / promokod</option>
          </select>
        </label>
        <label class="field contest-common-amount" ${commonRewardType === "upcoins" ? "" : "hidden"}>
          <span>Har bir g‘olib oladigan UPcoin</span>
          <input name="common_reward_upcoins" type="number" min="0" step="1" value="${Number(contest?.common_reward_upcoins || 0)}">
        </label>
        <label class="field contest-common-description" ${commonRewardType === "gift" ? "" : "hidden"}>
          <span>G‘olibga maxsus xabar (masalan, PROMOKOD)</span>
          <input name="common_reward_description" maxlength="200" value="${escapeHtml(contest?.common_reward_description || "")}">
        </label>
      </div>
      <label class="field contest-place-prizes" ${rewardMode === "per_place" ? "" : "hidden"}>
        <span>Har bir o‘rin uchun mukofot: har qatorda UPcoin miqdori yoki gift:xabar yozing</span>
        <textarea name="prize_lines" rows="4" placeholder="100&#10;gift:PROMOKOD">${escapeHtml(prizeLines)}</textarea>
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
  const cards = adminContests.map(contest => `
    <details class="admin-editor">
      <summary>${escapeHtml(contest.title)} <span>${escapeHtml(statusNames[contest.status] || contest.status)} · ${Number(contest.participant_count || 0)} qatnashchi</span></summary>
      <div class="admin-contest-details">
        <p class="form-hint">G‘oliblar: ${Number(contest.winner_count || 1)} · ${escapeHtml(
          contest.finish_type === "time"
            ? `Sana-vaqt: ${formatTashkent(contest.ends_at)}`
            : contest.finish_type === "participants"
              ? `Maqsad: ${Number(contest.participant_limit)} qatnashchi`
              : "Admin qo‘lda tugatadi",
        )}</p>
        ${contest.status === "active" ? `
          <button class="secondary-button danger-button" type="button" data-finish-contest="${escapeHtml(contest.id)}">
            Konkursni hozir tugatish va g‘oliblarni tanlash
          </button>
        ` : ""}
        ${contest.status === "completed" ? `
          <div class="contest-winners">
            <strong>${contest.winners?.length ? "Tanlangan g‘oliblar" : "Qatnashchilar bo‘lmagani uchun g‘olib aniqlanmadi"}</strong>
            ${contest.winners?.length ? `<ol>${contest.winners.map(winner =>
              `<li>${escapeHtml(winner.username ? `@${winner.username}` : winner.first_name || winner.telegram_id)} · ${escapeHtml(winner.telegram_id)} · ${winner.reward_type === "gift" ? escapeHtml(winner.reward_description) : `${Number(winner.reward_upcoins)} UPcoin`}</li>`
            ).join("")}</ol>` : ""}
          </div>
          <button class="secondary-button danger-button" type="button" data-delete-contest="${escapeHtml(contest.id)}">Konkursni o‘chirish</button>
        ` : renderContestForm(contest)}
        <div class="form-message" aria-live="polite"></div>
      </div>
    </details>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("contests")}
      ${adminPageHeader("Konkurslar", "Konkurslar, obuna shartlari va qatnashchilarni boshqaring.")}
      <details class="admin-editor admin-create">
        <summary>＋ Yangi konkurs yaratish</summary>
        ${renderContestForm()}
      </details>
      ${cards || `<div class="empty">Hozircha konkurs yaratilmagan.</div>`}
    </section>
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
      <div class="field">
        <span>Tadbir rasmi</span>
        ${renderFileUploader(event?.image_data || "")}
      </div>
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

function renderFileUploader(imageData = "") {
  return `
    <div class="file-uploader" data-file-uploader>
      <label class="file-drop-zone" tabindex="0">
        <input class="file-uploader-input" type="file" accept="image/*">
        <strong>Rasmni tanlang yoki shu yerga sudrab qo‘ying</strong>
        <span>Clipboard’dan joylash uchun bu maydonni tanlab Ctrl+V bosing</span>
      </label>
      <div class="file-preview" data-file-preview>
        ${imageData
          ? `<img src="${escapeHtml(imageData)}" alt="Tadbir rasmi">`
          : `<span>Rasm tanlanmagan</span>`}
      </div>
      <input type="hidden" name="image_data" value="${escapeHtml(imageData)}">
      <div class="file-upload-controls">
        <span class="form-hint" data-file-upload-status>JPG, PNG yoki WebP · 256 KB gacha</span>
        <button class="secondary-button" type="button" data-clear-upload>Rasmni olib tashlash</button>
      </div>
    </div>
  `;
}

function renderAdminEvents() {
  const cards = adminEvents.map(event => `
    <details class="admin-editor">
      <summary>${escapeHtml(event.title)} <span>${escapeHtml(statusNames[event.status] || event.status)}</span></summary>
      ${renderEventForm(event)}
    </details>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("events")}
      ${adminPageHeader("Tadbirlar", "Platformadagi tadbirlarni yaratish va tahrirlash.")}
      <details class="admin-editor admin-create">
        <summary>＋ Yangi tadbir yaratish</summary>
        ${renderEventForm()}
      </details>
      ${cards || `<div class="empty">Hozircha tadbir yaratilmagan.</div>`}
    </section>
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
      <label class="field"><span>Jami foydalanish limiti (bo‘sh qoldirilsa — cheksiz)</span>
        <input name="max_uses" type="number" min="1" max="1000000000" step="1"
          value="${promo?.max_uses == null ? "" : Number(promo.max_uses)}">
      </label>
      <label class="field"><span>Amal qilish muddati (bo‘sh qoldirilsa — muddatsiz)</span>
        <input name="expires_at" type="datetime-local" value="${localDateTime(promo?.expires_at)}">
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
  const cards = adminPromoCodes.map(promo => `
    <details class="admin-editor">
      <summary>${escapeHtml(promo.code)} <span>${Number(promo.used_count || 0)} / ${promo.max_uses == null ? "∞" : Number(promo.max_uses)} · ${escapeHtml(promo.status)}</span></summary>
      ${renderPromoForm(promo)}
    </details>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("promocodes")}
      ${adminPageHeader("Promokodlar", "Mukofotlar va chegirma kodlarini yarating va holatini boshqaring.")}
      <details class="admin-editor admin-create">
        <summary>＋ Yangi promokod yaratish</summary>
        ${renderPromoForm()}
      </details>
      ${cards || `<div class="empty">Hozircha promokod yaratilmagan.</div>`}
    </section>
  `;
}

function renderQuizForm(game = null) {
  const choices = game?.choices || [];
  const choiceCount = Math.max(4, choices.length);
  const gameType = game?.game_type || "quiz";
  const imageInput = (name, label, value = "") => `
    <label class="field quiz-image-field"><span>${label}</span>
      <input type="file" accept="image/jpeg,image/png,image/webp" data-image-target="${name}">
      <input type="hidden" name="${name}" value="${escapeHtml(value)}">
      <span class="form-hint" data-image-status="${name}">${value ? "Rasm tanlangan" : "Rasm ixtiyoriy · 256 KB gacha"}</span>
    </label>
  `;
  return `
    <form class="quiz-admin-form form-card" data-game-id="${escapeHtml(game?.id || "")}">
      <h3>${game ? "Testni tahrirlash" : "Yangi test"}</h3>
      <label class="field"><span>Test nomi</span>
        <input name="title" maxlength="120" value="${escapeHtml(game?.title || "")}" required>
      </label>
      <label class="field"><span>Savol</span>
        <textarea name="question" rows="3" maxlength="1000" required>${escapeHtml(game?.question || "")}</textarea>
      </label>
      ${imageInput("question_image_data", "Savol rasmi", game?.question_image_data || "")}
      <label class="field"><span>O‘yin turi</span>
        <select name="game_type">
          <option value="quiz" ${gameType === "quiz" ? "selected" : ""}>Test (variantli)</option>
          <option value="true_false" ${gameType === "true_false" ? "selected" : ""}>To‘g‘ri / Noto‘g‘ri</option>
        </select>
      </label>
      <div class="quiz-option-editors" ${gameType === "true_false" ? "hidden" : ""}>
        ${Array.from({ length: choiceCount }, (_, index) => `
          <fieldset class="quiz-option-editor">
            <legend>Javob varianti ${index + 1}</legend>
            <label class="field"><span>Matn (yoki rasm)</span>
              <input name="choice_${index}_text" maxlength="200"
                value="${escapeHtml(choices[index]?.text || "")}">
            </label>
            ${imageInput(
              `choice_${index}_image_data`,
              "Variant rasmi",
              choices[index]?.image_data || "",
            )}
          </fieldset>
        `).join("")}
      </div>
      <label class="field quiz-correct-answer"><span>To‘g‘ri javob</span>
        <select name="correct_choice_index">
          ${Array.from({ length: choiceCount }, (_, index) => `
            <option value="${index}" ${Number(game?.correct_choice_index || 0) === index ? "selected" : ""}
              ${gameType === "true_false" && index > 1 ? "hidden" : ""}>
              ${gameType === "true_false" ? (index === 0 ? "To‘g‘ri" : "Noto‘g‘ri") : `${index + 1}-variant`}
            </option>
          `).join("")}
        </select>
      </label>
      <label class="field"><span>To‘g‘ri javob uchun UPcoin</span>
        <input name="reward_upcoins" type="number" min="1" max="1000000000" step="1"
          value="${escapeHtml(game?.reward_upcoins || "")}" required>
      </label>
      <label class="field"><span>Holati</span>
        <select name="status">
          <option value="active" ${!game || game.status === "active" ? "selected" : ""}>Faol</option>
          <option value="draft" ${game?.status === "draft" ? "selected" : ""}>Qoralama</option>
        </select>
      </label>
      <div class="form-actions">
        <button class="primary-button" type="submit">${game ? "Saqlash" : "Test yaratish"}</button>
        ${game ? `<button class="secondary-button danger-button" type="button" data-delete-game="${escapeHtml(game.id)}">O‘chirish</button>` : ""}
      </div>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderAdminSpinners() {
  const rewards = (adminSpinners.rewards || []).filter(reward => reward.active === 1);
  const settings = adminSpinners.settings || {};
  const scheduledAt = settings.scheduled_at
    ? new Date(settings.scheduled_at).toISOString().slice(0, 16)
    : "";
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("spinners")}
      ${adminPageHeader("Spinner", "Tasodifiy mukofotlar, yuborish shartlari va aylanish ruxsatlarini boshqarish.")}
      <section class="admin-list-section">
        <h3 class="section-title">Mukofotlar va % ehtimolligi</h3>
        ${rewards.map(reward => `
          <article class="role-card">
            <strong>${escapeHtml(reward.label)}</strong>
            <span>${escapeHtml(reward.reward_type)} · ${Number(reward.weight)} og‘irlik · ${reward.active === 1 ? "Faol" : "Nofaol"}</span>
            <form class="spinner-reward-edit form-card" data-reward-id="${escapeHtml(reward.id)}">
              <label class="field"><span>Nom</span><input name="label" maxlength="120" value="${escapeHtml(reward.label)}" required></label>
              <label class="field"><span>Tushish og‘irligi</span><input name="weight" type="number" min="0.01" max="100000" step="0.01" value="${Number(reward.weight)}" required></label>
              ${reward.reward_type === "upcoins" ? `<label class="field"><span>UPcoin</span><input name="upcoins" type="number" min="1" value="${Number(reward.upcoins)}" required></label>` : ""}
              ${reward.reward_type === "promo" ? `
                <label class="field"><span>Promokod kimga beriladi</span>
                  <select name="promo_mode">
                    <option value="multi" ${reward.promo_mode !== "single" ? "selected" : ""}>Bir nechta foydalanuvchiga</option>
                    <option value="single" ${reward.promo_mode === "single" ? "selected" : ""}>Faqat bitta foydalanuvchiga</option>
                  </select>
                </label>
              ` : ""}
              <div class="form-actions">
                <button class="secondary-button" type="submit">Saqlash</button>
                <button class="secondary-button danger-button" type="button" data-delete-spinner-reward="${escapeHtml(reward.id)}">O‘chirish</button>
              </div>
              <div class="form-message" aria-live="polite"></div>
            </form>
          </article>
        `).join("") || `<p class="form-hint">Spinner mukofoti hali yo‘q.</p>`}
        <details class="admin-editor">
          <summary>＋ Mukofot qo‘shish</summary>
          <form class="spinner-reward-form form-card">
            <label class="field"><span>Nom</span><input name="label" maxlength="120" required></label>
            <label class="field"><span>Turi</span>
              <select name="reward_type">
                <option value="upcoins">UPcoin</option>
                <option value="promo">Promokod</option>
                <option value="spin_again">Yana bir aylanish</option>
              </select>
            </label>
            <label class="field spinner-upcoins-field"><span>UPcoin miqdori</span><input name="upcoins" type="number" min="1" step="1" value="10"></label>
            <label class="field spinner-promo-field"><span>Promokod yoki ID</span><input name="promo_code_id" maxlength="36" placeholder="Masalan, YOUGOT300UPCOINPACK" autocomplete="off"></label>
            <label class="field spinner-promo-field">
              <span>Promokod kimga beriladi</span>
              <select name="promo_mode">
                <option value="multi">Bir nechta foydalanuvchiga</option>
                <option value="single">Faqat bitta foydalanuvchiga</option>
              </select>
            </label>
            <p class="form-hint spinner-promo-field">“Faqat bitta” tanlansa kod g‘olibga darhol biriktiriladi va boshqa foydalanuvchiga ko‘rsatilmaydi.</p>
            <label class="field"><span>Tushish og‘irligi / % nisbati</span><input name="weight" type="number" min="0.01" max="100000" step="0.01" value="10" required></label>
            <button class="primary-button" type="submit">Qo‘shish</button>
            <div class="form-message" aria-live="polite"></div>
          </form>
        </details>
      </section>
      <details class="admin-editor">
        <summary>Spinner yuborish sozlamalari</summary>
        <form class="spinner-settings-form form-card">
          <label class="field"><span>Belgilanagan sanadagi vaqt</span><input name="scheduled_at" type="datetime-local" value="${scheduledAt}"></label>
          <label class="permission-option"><input type="checkbox" name="send_on_new_user" ${settings.send_on_new_user === 1 ? "checked" : ""}><span>Yangi /start foydalanuvchisiga</span></label>
          <label class="permission-option"><input type="checkbox" name="send_on_referral" ${settings.send_on_referral === 1 ? "checked" : ""}><span>Taklif qilingan foydalanuvchiga</span></label>
          <label class="permission-option"><input type="checkbox" name="send_on_premium" ${settings.send_on_premium === 1 ? "checked" : ""}><span>Premium sotib olganlarga</span></label>
          <label class="permission-option"><input type="checkbox" name="allow_repeat" ${settings.allow_repeat !== 0 ? "checked" : ""}><span>Yana aylantirishga ruxsat</span></label>
          <button class="primary-button" type="submit">Saqlash</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
      </details>
      <details class="admin-editor">
        <summary>Foydalanuvchiga qo‘lda yuborish</summary>
        <form class="spinner-issue-form form-card">
          <label class="field"><span>Telegram ID</span><input name="telegram_id" type="number" min="1" required></label>
          <label class="field"><span>Aylanishlar soni</span><input name="spins_remaining" type="number" min="1" max="10" value="1" required></label>
          <button class="primary-button" type="submit">Bot orqali yuborish</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
      </details>
    </section>
  `;
}

function renderAdminGames() {
  const cards = adminGames.map(game => `
    <details class="admin-editor">
      <summary>${escapeHtml(game.title)} <span>${game.status === "active" ? "Faol" : "Qoralama"}</span></summary>
      ${renderQuizForm(game)}
    </details>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("games")}
      ${adminPageHeader("O‘yinlar", "Rasmli savollar va javob variantlari bilan test yarating; to‘g‘ri javob uchun UPcoin belgilang.")}
      <details class="admin-editor admin-create">
        <summary>＋ Yangi test qo‘shish</summary>
        ${renderQuizForm()}
      </details>
      ${cards || `<div class="empty">Hozircha test yaratilmagan.</div>`}
    </section>
  `;
}

function renderMissionAdminForm(mission = null) {
  const id = mission?.id || "";
  const rewardType = mission?.reward_type || "upcoins";
  return `
    <form class="mission-admin-form form-card" ${id ? `data-mission-id="${escapeHtml(id)}"` : ""}>
      <label class="field"><span>Missiya nomi</span>
        <input name="title" maxlength="100" value="${escapeHtml(mission?.title || "")}" required>
      </label>
      <label class="field"><span>Tavsif (ixtiyoriy)</span>
        <textarea name="description" rows="2" maxlength="500">${escapeHtml(mission?.description || "")}</textarea>
      </label>
      <label class="field"><span>Bajariladigan hodisa</span>
        <select name="event_type">
          <option value="order_subscribers" ${mission?.event_type === "order_subscribers" ? "selected" : ""}>Buyurtmamda obunachi yig‘ish</option>
          <option value="verified_subscriptions" ${mission?.event_type === "verified_subscriptions" ? "selected" : ""}>Buyurtma kanallariga obuna bo‘lish</option>
          <option value="upcoin_purchases" ${mission?.event_type === "upcoin_purchases" ? "selected" : ""}>UPcoin xarid qilish</option>
        </select>
      </label>
      <label class="field"><span>Necha marta bajarish kerak</span>
        <input name="target_count" type="number" min="1" max="1000000" step="1" value="${Number(mission?.target_count || 1)}" required>
      </label>
      <label class="field"><span>Mukofot turi</span>
        <select name="reward_type">
          <option value="upcoins" ${rewardType === "upcoins" ? "selected" : ""}>UPcoin</option>
          <option value="spinner" ${rewardType === "spinner" ? "selected" : ""}>Spinner aylantirish</option>
          <option value="promo" ${rewardType === "promo" ? "selected" : ""}>Promokod</option>
        </select>
      </label>
      <label class="field mission-reward-upcoins" ${rewardType === "upcoins" ? "" : "hidden"}>
        <span>UPcoin miqdori</span>
        <input name="reward_upcoins" type="number" min="1" max="1000000000" step="1" value="${Number(mission?.reward_upcoins || 10)}">
      </label>
      <label class="field mission-reward-promo" ${rewardType === "promo" ? "" : "hidden"}>
        <span>Mukofot promokodi</span>
        <select name="reward_promo_code_id">
          <option value="">Promokodni tanlang</option>
          ${adminMissionPromoCodes.map(promo => `
            <option value="${escapeHtml(promo.id)}" ${mission?.reward_promo_code_id === promo.id ? "selected" : ""}>
              ${escapeHtml(promo.code)}
            </option>
          `).join("")}
        </select>
      </label>
      <div class="date-fields">
        <label class="field"><span>Boshlanishi (ixtiyoriy)</span>
          <input name="starts_at" type="datetime-local" value="${localDateTime(mission?.starts_at)}">
        </label>
        <label class="field"><span>Tugashi (ixtiyoriy)</span>
          <input name="ends_at" type="datetime-local" value="${localDateTime(mission?.ends_at)}">
        </label>
      </div>
      <label class="field"><span>Holati</span>
        <select name="status">
          <option value="active" ${mission?.status !== "paused" ? "selected" : ""}>Faol</option>
          <option value="paused" ${mission?.status === "paused" ? "selected" : ""}>To‘xtatilgan</option>
        </select>
      </label>
      <div class="form-actions">
        <button class="primary-button" type="submit">${id ? "Saqlash" : "Missiya yaratish"}</button>
        ${id ? `<button class="secondary-button danger-button" type="button" data-pause-mission="${escapeHtml(id)}">Missiyani to‘xtatish</button>` : ""}
      </div>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderAdminMissions() {
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("missions")}
      ${adminPageHeader("Missiyalar", "Hodisa, takrorlar soni va UPcoin, Spinner yoki promokod mukofotini belgilang.")}
      <details class="admin-editor admin-create">
        <summary>＋ Yangi missiya</summary>
        ${renderMissionAdminForm()}
      </details>
      ${adminMissions.map(mission => `
        <details class="admin-editor">
          <summary>${escapeHtml(mission.title)}
            <span>${mission.status === "active" ? "Faol" : "To‘xtatilgan"} · ${escapeHtml(missionRewardLabel(mission))}</span>
          </summary>
          ${renderMissionAdminForm(mission)}
        </details>
      `).join("") || `<div class="empty">Missiyalar yaratilmagan.</div>`}
    </section>
  `;
}

function renderAdminUsers() {
  const isSuperAdmin = profile?.admin_role === "super_admin";
  const canCreditCoins = hasAdminPermission("coins.credit");
  const canDeductCoins = hasAdminPermission("coins.deduct");
  const canIssueSpinner = hasAdminPermission("spinners.create");
  const formatLastSeen = value => {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    if (adminUserLastSeenFormat === "absolute") {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Tashkent",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(date);
      const valueOf = type => parts.find(part => part.type === type)?.value || "";
      return `${valueOf("day")}.${valueOf("month")}.${valueOf("year")} ${valueOf("hour")}:${valueOf("minute")}`;
    }
    const today = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Tashkent" }));
    const seen = new Date(date.toLocaleString("en-US", { timeZone: "Asia/Tashkent" }));
    today.setHours(0, 0, 0, 0);
    seen.setHours(0, 0, 0, 0);
    const days = Math.max(0, Math.floor((today - seen) / 86400000));
    const locale = profile?.language === "eng" ? "en" : profile?.language === "rus" ? "ru" : "uz";
    return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(-days, "day");
  };
  const rows = adminUsers.map(user => {
    const inactive = ["deleted", "replaced"].includes(user.status);
    const statusLabel = {
      active: "Faol",
      banned: "Ban qilingan",
      deleted: "O‘chirilgan",
      replaced: "ID almashtirilgan",
    }[user.status] || user.status;
    return `
    <tr>
      <td><strong>${escapeHtml(user.nickname || "Foydalanuvchi")}</strong></td>
      <td>${user.username ? `@${escapeHtml(user.username)}` : "—"}</td>
      <td>${escapeHtml(user.id)}</td>
      <td>${escapeHtml(user.telegram_id)}</td>
      <td>${escapeHtml(user.role)}</td>
      <td><span class="user-status ${user.status === "active" ? "" : "banned"}">${escapeHtml(statusLabel)}</span></td>
      <td>${escapeHtml(user.balance)} UPcoin</td>
      ${adminUserLastSeenVisible ? `<td>${escapeHtml(formatLastSeen(user.last_seen_at))}</td>` : ""}
      <td>
        ${inactive ? `<span class="user-status banned">Profil qulflangan</span>` : `
        <details class="admin-editor admin-user-editor">
          <summary>Boshqarish</summary>
          <div class="admin-user-actions">
            <form class="admin-user-edit-form" data-telegram-id="${Number(user.telegram_id)}">
              <label class="field"><span>Nickname</span><input name="nickname" maxlength="64" value="${escapeHtml(user.nickname || "")}" required></label>
              <label class="field"><span>Username (@ siz)</span><input name="username" maxlength="33" value="${escapeHtml(user.username || "")}"></label>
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
            ${canCreditCoins ? `
              <form class="admin-user-coins-form" data-telegram-id="${Number(user.telegram_id)}">
                <label class="field"><span>UPcoin yuborish</span><input name="amount" type="number" min="1" step="1" inputmode="numeric" required></label>
                <button class="secondary-button" type="submit">Yuborish</button>
                <div class="form-message" aria-live="polite"></div>
              </form>
            ` : ""}
            ${canDeductCoins ? `
              <form class="admin-user-coins-deduct-form" data-telegram-id="${Number(user.telegram_id)}">
                <label class="field"><span>UPcoin ayirish</span><input name="amount" type="number" min="1" step="1" inputmode="numeric" required></label>
                <button class="secondary-button danger-button" type="submit">Ayirish</button>
                <div class="form-message" aria-live="polite"></div>
              </form>
            ` : ""}
            ${canIssueSpinner ? `
              <form class="admin-user-spinner-form" data-telegram-id="${Number(user.telegram_id)}">
                <label class="field"><span>Spinner aylanishlari</span><input name="spins_remaining" type="number" min="1" max="10" value="1" required></label>
                <button class="secondary-button" type="submit">Spinner yuborish</button>
                <div class="form-message" aria-live="polite"></div>
              </form>
            ` : ""}
          </div>
        </details>
        `}
      </td>
    </tr>
  `;
  }).join("");
  const canManageUsers = hasAdminPermission("users.create");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("users")}
      ${adminPageHeader("Foydalanuvchilar", `${Number(adminUserTotal)} ta profil · qidirish, role va holatni boshqarish.`)}
      <form class="admin-user-search search">
        <input name="query" type="search" placeholder="Ism, username yoki ID bo‘yicha qidirish" value="${escapeHtml(adminUserQuery)}">
        <button class="secondary-button" type="submit">Qidirish</button>
      </form>
      <div class="admin-user-last-seen-controls">
        <label class="permission-option">
          <input type="checkbox" data-last-seen-visible ${adminUserLastSeenVisible ? "checked" : ""}>
          <span>Oxirgi kirgan vaqtni ko‘rsatish</span>
        </label>
        <label class="field"><span>Ko‘rinish</span>
          <select data-last-seen-format ${adminUserLastSeenVisible ? "" : "disabled"}>
            <option value="relative" ${adminUserLastSeenFormat === "relative" ? "selected" : ""}>Nisbiy vaqt</option>
            <option value="absolute" ${adminUserLastSeenFormat === "absolute" ? "selected" : ""}>Sana va vaqt</option>
          </select>
        </label>
      </div>
      ${canManageUsers ? `
        <details class="admin-editor admin-create">
          <summary>＋ Foydalanuvchi qo‘shish</summary>
          <form class="admin-user-create-form form-card">
            <label class="field"><span>Telegram ID</span><input name="telegram_id" type="number" min="1" step="1" required></label>
            <label class="field"><span>Nickname</span><input name="nickname" maxlength="64" required></label>
            <label class="field"><span>Username (ixtiyoriy, @ siz)</span><input name="username" maxlength="33"></label>
            <button class="primary-button" type="submit">Foydalanuvchi qo‘shish</button>
            <div class="form-message" aria-live="polite"></div>
          </form>
        </details>
      ` : ""}
      ${rows ? `
        <div class="admin-users-table-wrap">
          <table class="admin-users-table" aria-label="Foydalanuvchilar ro‘yxati">
            <thead>
              <tr>
                <th scope="col">Nickname</th>
                <th scope="col">@username</th>
                <th scope="col">Ichki ID</th>
                <th scope="col">Telegram ID</th>
                <th scope="col">Role</th>
                <th scope="col">Status</th>
                <th scope="col">Balans</th>
                ${adminUserLastSeenVisible ? `<th scope="col">Oxirgi kirish</th>` : ""}
                <th scope="col">Amallar</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      ` : `<div class="empty">Foydalanuvchilar topilmadi.</div>`}
      ${adminUserOffset + adminUsers.length < adminUserTotal
        ? `<button class="secondary-button" type="button" data-load-more-users>Yana yuklash</button>`
        : ""}
    </section>
  `;
}

function renderAdminCoins() {
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("coins")}
      ${adminPageHeader("UPcoin", "Foydalanuvchi balansiga qo‘lda UPcoin kiriting.")}
      <form class="admin-coins-form form-card">
        <label class="field"><span>Qabul qiluvchining Telegram ID raqami</span><input name="telegram_id" type="number" min="1" step="1" required></label>
        <label class="field"><span>UPcoin miqdori</span><input name="amount" type="number" min="1" max="1000000000" step="1" required></label>
        <button class="primary-button" type="submit">UPcoin yuborish</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      <form class="admin-coins-deduct-form form-card">
        <h3>UPcoin ayirish</h3>
        <label class="field"><span>Foydalanuvchining Telegram ID raqami</span><input name="telegram_id" type="number" min="1" step="1" required></label>
        <label class="field"><span>UPcoin miqdori</span><input name="amount" type="number" min="1" max="1000000000" step="1" required></label>
        <button class="secondary-button danger-button" type="submit">UPcoin ayirish</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
    </section>
  `;
}

function renderAdminAnnouncements() {
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("announcements")}
      ${adminPageHeader("E’lon yuborish", "E’lon navbatga qo‘yiladi va bot orqali foydalanuvchilarga yuboriladi.")}
      <form class="admin-announcement-form form-card">
        <label class="field"><span>E’lon matni (4096 belgigacha)</span>
          <textarea name="text" rows="6" maxlength="4096" required></textarea>
        </label>
        <div class="field">
          <span>E’lon rasmi (ixtiyoriy)</span>
          ${renderFileUploader()}
          <p class="form-hint">Rasmli e’londa matn Telegram cheklovi sababli 1024 belgidan oshmasin.</p>
        </div>
        <label class="field"><span>Qabul qiluvchilar</span>
          <select name="target_type">
            <option value="all">Barcha faol userlarga</option>
            <option value="telegram_id">Tanlangan Telegram ID’ga</option>
            <option value="role">Tanlangan role dagilarga</option>
          </select>
        </label>
        <label class="field announcement-target-id" hidden>
          <span>Telegram ID’lar (vergul, bo‘sh joy yoki yangi qatordan ajrating; ko‘pi bilan 100 ta)</span>
          <textarea name="telegram_id" rows="3" placeholder="123456789, 987654321"></textarea>
        </label>
        <label class="field announcement-target-role" hidden>
          <span>Role</span>
          <select name="role">${adminAnnouncementRoles.map(role =>
            `<option value="${escapeHtml(role)}">${escapeHtml(role)}</option>`
          ).join("")}</select>
        </label>
        <button class="primary-button" type="submit">E’lonni navbatga qo‘yish</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
    </section>
  `;
}

function renderAdminRewards() {
  const settings = adminRewards.settings || {};
  const campaigns = (adminRewards.campaigns || []).map(campaign => `
    <article class="profile-card">
      <div class="profile-row"><strong>${escapeHtml(campaign.title)}</strong><span>${Number(campaign.discount_percent)}% chegirma</span></div>
      <div class="profile-row"><span>${escapeHtml(formatTashkent(campaign.starts_at))} – ${escapeHtml(formatTashkent(campaign.ends_at))}</span><strong>${escapeHtml(campaign.status)}</strong></div>
      ${campaign.status === "active" ? `<button class="secondary-button danger-button" type="button" data-stop-campaign="${escapeHtml(campaign.id)}">Chegirmani to‘xtatish</button>` : ""}
    </article>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("rewards")}
      ${adminPageHeader("Bonus va chegirmalar", "Referral bonuslari, davriy UPcoin tarqatish va umumiy chegirma kampaniyalarini sozlang.")}
      <form class="reward-settings-form form-card">
        <h3>Referral va davriy bonuslar</h3>
        <label class="field"><span>Taklif qilingan user bonusining eng kami (UPcoin)</span><input name="referral_invitee_min" type="number" min="1" step="1" value="${Number(settings.referral_invitee_min ?? 1)}" required></label>
        <label class="field"><span>Taklif qilingan user bonusining eng ko‘pi (UPcoin)</span><input name="referral_invitee_max" type="number" min="1" step="1" value="${Number(settings.referral_invitee_max ?? 5)}" required></label>
        <label class="field"><span>Taklif qilgan user oladigan bonus (UPcoin)</span><input name="referral_referrer_upcoins" type="number" min="0" step="1" value="${Number(settings.referral_referrer_upcoins ?? 2)}" required></label>
        ${[
          ["daily", "Har kuni faol userlarga"],
          ["weekly", "Har hafta faol userlarga"],
          ["monthly", "Har oy faol userlarga"],
          ["yearly", "Har yili faol userlarga"],
        ].map(([period, label]) => `
          <fieldset class="date-fields">
            <legend>${label} bonus oralig‘i (ikkalasi 0 bo‘lsa — o‘chirilgan)</legend>
            <label class="field"><span>Eng kami</span><input name="periodic_${period}_upcoins_min" type="number" min="0" step="1" value="${Number(settings[`periodic_${period}_upcoins_min`] || 0)}" required></label>
            <label class="field"><span>Eng ko‘pi</span><input name="periodic_${period}_upcoins_max" type="number" min="0" step="1" value="${Number(settings[`periodic_${period}_upcoins_max`] || 0)}" required></label>
          </fieldset>
        `).join("")}
        <h3>Sayt va bot ro‘yxatdan o‘tish kampaniyalari</h3>
        <p class="form-hint">Kampaniya egasi har bir tasdiqlangan ro‘yxatdan o‘tish uchun mukofot va umumiy budjetni Mini App’dagi kampaniya sahifasida belgilaydi. Sayt API manzili admin tomonidan sozlanadi; bot callback uchun maxfiy HMAC secret Worker’da saqlanadi.</p>
        <p class="form-hint">${adminRewards.partner_bot_webhook_configured
          ? "Bot callback ulangan. Callback body’da campaign_id va registered event yuborilishi kerak."
          : "Bot callback ulanmagan. Worker’da PARTNER_BOT_WEBHOOK_SECRET secretini sozlang; sirni Mini App yoki chatga kiritmang."}</p>
        <label class="field"><span>Sayt ro‘yxatdan o‘tish API URL’i (GET ?telegram_id=...&amp;campaign_id=...)</span><input name="website_registration_api_url" type="url" inputmode="url" placeholder="https://example.com/api/telegram-registration" value="${escapeHtml(settings.website_registration_api_url || "")}"></label>
        <p class="form-hint">Javob JSON shaklida {"registered":true} bo‘lishi kerak. API HTTPS va ochiq server domenida joylashgan bo‘lsin. API tokeni kerak bo‘lsa, WEBSITE_REGISTRATION_API_TOKEN sifatida Worker secret qilib sozlang.</p>
        <button class="primary-button" type="submit">Bonus sozlamalarini saqlash</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      <details class="admin-editor admin-create">
        <summary>＋ Chegirma boshlash</summary>
        <form class="discount-campaign-form form-card">
          <label class="field"><span>Nomi</span><input name="title" maxlength="120" required></label>
          <label class="field"><span>Chegirma foizi</span><input name="discount_percent" type="number" min="0.01" max="100" step="0.01" required></label>
          <label class="field"><span>Boshlanish vaqti</span><input name="starts_at" type="datetime-local" required></label>
          <label class="field"><span>Tugash vaqti</span><input name="ends_at" type="datetime-local" required></label>
          <button class="primary-button" type="submit">Chegirmani boshlash</button>
          <div class="form-message" aria-live="polite"></div>
        </form>
      </details>
      <h3 class="section-title">Chegirma kampaniyalari</h3>
      ${campaigns || `<div class="empty">Chegirma kampaniyasi mavjud emas.</div>`}
    </section>
  `;
}

function renderPremiumPlanForm(plan = null) {
  const field = (name, label, min = 0, max = null) => `
    <label class="field"><span>${label}</span>
      <input name="${name}" type="number" min="${min}" ${max == null ? "" : `max="${max}"`}
        step="${name === "first_order_discount_percent" ? "0.01" : "1"}"
        value="${Number(plan?.[name] || 0)}" required>
    </label>
  `;
  return `
    <form class="premium-plan-form form-card" data-plan-id="${escapeHtml(plan?.id || "")}">
      <h3>${plan ? "Premium tarifini tahrirlash" : "Yangi Premium tarifi"}</h3>
      <label class="field"><span>Premium nomi</span><input name="name" maxlength="80" value="${escapeHtml(plan?.name || "")}" required></label>
      ${field("duration_days", "Amal qilish muddati (kun)", 1)}
      ${field("daily_upcoins_min", "Kunlik UPcoin bonusi — eng kami")}
      ${field("daily_upcoins_max", "Kunlik UPcoin bonusi — eng ko‘pi")}
      ${field("referrer_upcoins", "Premium user referral qilganda o‘zi oladigan UPcoin")}
      ${field("invitee_upcoins", "Taklif qilingan user oladigan UPcoin")}
      ${field("stars_price", "Stars narxi")}
      ${field("uzs_price", "UZS narxi")}
      <label class="field"><span>USD narxi</span>
        <input name="usd_price" type="number" min="0" max="10000000" step="0.01"
          value="${(Number(plan?.usd_price_minor || 0) / 100).toFixed(2)}" required>
      </label>
      ${field("first_order_discount_percent", "Birinchi buyurtma chegirmasi (%)", 0, 100)}
      ${plan ? `<label class="permission-option"><input name="active" type="checkbox" ${plan.active ? "checked" : ""}><span>Tarifni sotuvda ko‘rsatish</span></label>` : ""}
      <button class="primary-button" type="submit">${plan ? "Tarifni saqlash" : "Premium qo‘shish"}</button>
      <div class="form-message" aria-live="polite"></div>
    </form>
  `;
}

function renderAdminPremium() {
  const plans = adminPremium.plans || [];
  const requests = (adminPremium.requests || []).map(request => `
    <article class="admin-editor">
      <h3>${escapeHtml(request.plan_name)} · ${Number(request.amount_minor)} ${escapeHtml(request.currency)}</h3>
      <p>${escapeHtml(request.first_name || request.username || request.telegram_id)} · ID ${escapeHtml(request.telegram_id)}</p>
      <p>Karta oxiri: **** ${escapeHtml(request.card_last4)}${request.details ? ` · ${escapeHtml(request.details)}` : ""}</p>
      <div class="form-actions">
        <button class="primary-button" type="button" data-premium-decision="approve" data-premium-request="${escapeHtml(request.id)}">Tasdiqlash</button>
        <button class="secondary-button danger-button" type="button" data-premium-decision="reject" data-premium-request="${escapeHtml(request.id)}">Rad etish</button>
      </div>
    </article>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("premium")}
      ${adminPageHeader("Premium", "Premium tariflari, muddati, bonuslari, referral mukofotlari va to‘lovlarini boshqaring.")}
      <details class="admin-editor admin-create">
        <summary>＋ Premium qo‘shish</summary>
        ${renderPremiumPlanForm()}
      </details>
      ${plans.map(plan => `<details class="admin-editor"><summary>${escapeHtml(plan.name)} <span>${plan.active ? "Faol" : "Yopiq"} · ${Number(plan.duration_days)} kun</span></summary>${renderPremiumPlanForm(plan)}</details>`).join("") || `<div class="empty">Premium tarifi yo‘q.</div>`}
      <h3 class="section-title">Premium to‘lov so‘rovlari</h3>
      ${requests || `<div class="empty">Kutilayotgan to‘lov so‘rovi yo‘q.</div>`}
    </section>
  `;
}

function renderAdminOrders() {
  const cards = adminOrders.map(order => {
    const remaining = Math.max(
      Number(order.total_subscribers) - Number(order.completed_subscribers),
      0,
    );
    const refund = Number(order.refund_upcoins);
    const percentage = order.total_subscribers
      ? Number(order.completed_subscribers) / Number(order.total_subscribers) * 100
      : 0;
    return `
      <article class="admin-order-card">
        <div class="admin-order-heading">
          <div>
            <span class="eyebrow">${escapeHtml(order.public_id)}</span>
            <h3>${escapeHtml(order.channel_title || order.channel_username || "Eski buyurtma")}</h3>
          </div>
          <span class="status-pill status-${escapeHtml(order.status)}">
            ${escapeHtml(statusNames[order.status] || order.status)}
          </span>
        </div>
        <div class="admin-order-details">
          <span>Buyurtmachi: ${escapeHtml(order.first_name || order.username || order.telegram_id)}</span>
          <span>${escapeHtml(order.channel_username || "Kanal havolasi yo‘q")}</span>
          <span>Jami: ${Number(order.total_subscribers)} ta</span>
          <span>Har obuna: ${Number(order.per_subscriber_upcoins)} UPcoin</span>
          <span>Qolgan budjet: ${refund} UPcoin</span>
        </div>
        ${order.channel_username ? `
          <a class="channel-link" href="https://t.me/${encodeURIComponent(order.channel_username.slice(1))}"
            target="_blank" rel="noopener noreferrer">Kanalni ko‘rish ↗</a>
        ` : ""}
        <div class="progress"><i style="width:${Math.max(0, Math.min(100, percentage))}%"></i></div>
        <p class="form-hint">${Number(order.completed_subscribers)} / ${Number(order.total_subscribers)} ta obuna tasdiqlangan · ${escapeHtml(formatTashkent(order.created_at))}</p>
        ${["pending", "processing"].includes(order.status) ? `
          <button class="secondary-button danger-button" type="button"
            data-cancel-order="${Number(order.id)}" data-refund="${refund}">
            Bekor qilish va ${refund} UPcoin qaytarish
          </button>
          <p class="form-message" aria-live="polite"></p>
        ` : ""}
      </article>
    `;
  }).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("orders")}
      ${adminPageHeader("Buyurtmalar", "Faol va yakunlangan buyurtmalarni kuzating; bekor qilinganda qolgan budjet qaytariladi.")}
      <form class="admin-order-search search">
        <input name="query" type="search" placeholder="Buyurtma, kanal yoki user bo‘yicha qidirish" value="${escapeHtml(adminOrderQuery)}">
        <select name="status" aria-label="Holat bo‘yicha saralash">
          <option value="" ${!adminOrderStatus ? "selected" : ""}>Barcha holatlar</option>
          ${Object.entries(statusNames).map(([status, label]) =>
            `<option value="${status}" ${adminOrderStatus === status ? "selected" : ""}>${label}</option>`
          ).join("")}
        </select>
        <button class="secondary-button" type="submit">Filtrlash</button>
      </form>
      <div class="admin-list-caption">${adminOrderTotal} ta buyurtma</div>
      ${cards ? `<div class="admin-order-list">${cards}</div>` : `<div class="empty">Buyurtmalar topilmadi.</div>`}
      ${adminOrderOffset < adminOrderTotal
        ? `<button class="secondary-button" type="button" data-load-more-admin-orders>Yana yuklash</button>`
        : ""}
    </section>
  `;
}

function renderAdminPayments() {
  const pendingRequests = adminPaymentRequests.filter(request => request.status === "pending");
  const requestCards = adminPaymentRequests.filter(request => request.status !== "pending").map(request => `
    <article class="admin-payment-card">
      <div class="admin-order-heading">
        <div>
          <span class="eyebrow">Karta so‘rovi · ${escapeHtml(request.currency)}</span>
          <h3>${escapeHtml(request.first_name || request.username || request.telegram_id)}</h3>
        </div>
        <span class="status-pill status-${escapeHtml(request.status)}">${escapeHtml(request.status)}</span>
      </div>
      <div class="admin-order-details">
        <span>Telegram ID: ${escapeHtml(request.telegram_id)}</span>
        <span>To‘lov: ${request.currency === "USD" ? `$${(Number(request.amount_minor) / 100).toFixed(2)}` : `${Number(request.amount_minor)} UZS`}</span>
        <span>UPcoin: ${Number(request.upcoins)}</span>
        <span>Karta oxiri: ${escapeHtml(request.card_last4)}</span>
        <span>Yuborildi: ${escapeHtml(formatTashkent(request.created_at))}</span>
      </div>
      ${request.details ? `<p class="form-hint">${escapeHtml(request.details)}</p>` : ""}
    </article>
  `).join("");
  const pendingRows = pendingRequests.map(request => `
    <tr>
      <td><input type="checkbox" name="topup_request_ids" value="${escapeHtml(request.id)}" aria-label="${escapeHtml(request.first_name || request.telegram_id)} to‘lovini tanlash"></td>
      <td>${escapeHtml(request.first_name || request.username || request.telegram_id)}<br><small>ID: ${escapeHtml(request.telegram_id)}</small></td>
      <td>${request.currency === "USD" ? `$${(Number(request.amount_minor) / 100).toFixed(2)}` : `${Number(request.amount_minor)} UZS`}</td>
      <td>${Number(request.upcoins)} UPcoin</td>
      <td>**** ${escapeHtml(request.card_last4)}</td>
      <td>${escapeHtml(formatTashkent(request.created_at))}</td>
    </tr>
  `).join("");
  const rows = adminPayments.map(payment => `
    <article class="admin-payment-card">
      <div class="admin-order-heading">
        <div>
          <span class="eyebrow">To‘lov #${Number(payment.id)}</span>
          <h3>${escapeHtml(payment.first_name || payment.username || payment.telegram_id)}</h3>
        </div>
        <span class="status-pill status-${escapeHtml(payment.status)}">${escapeHtml(payment.status)}</span>
      </div>
      <div class="admin-order-details">
        <span>${Number(payment.stars)} Stars</span>
        <span>${Number(payment.upcoins)} UPcoin</span>
        <span>Telegram ID: ${escapeHtml(payment.telegram_id)}</span>
        <span>${escapeHtml(formatTashkent(payment.created_at))}</span>
      </div>
      <p class="form-hint">Tranzaksiya: ${escapeHtml(payment.telegram_charge_id || "Hali tasdiqlanmagan")}</p>
      ${payment.status === "completed" && !payment.refunded && payment.telegram_charge_id ? `
        <button class="secondary-button danger-button" type="button"
          data-refund-payment="${escapeHtml(payment.telegram_charge_id)}">
          UPcoin’ni qaytarish
        </button>
        <p class="form-message" aria-live="polite"></p>
      ` : ""}
    </article>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("payments")}
      ${adminPageHeader("To‘lovlar", "Karta orqali yuborilgan UPcoin so‘rovlarini tasdiqlang yoki rad eting; Stars tarixini ham ko‘ring.")}
      <h3 class="section-title">Kutilayotgan karta to‘lovlari (${pendingRequests.length})</h3>
      ${pendingRows ? `
        <div class="bulk-payment-actions">
          <label class="permission-option"><input type="checkbox" data-select-all-topups><span>Barchasini tanlash</span></label>
          <button class="primary-button" type="button" data-bulk-topup-decision="approve">Tanlanganlarni tasdiqlash</button>
          <button class="secondary-button danger-button" type="button" data-bulk-topup-decision="reject">Tanlanganlarni rad etish</button>
          <p class="form-message" aria-live="polite"></p>
        </div>
        <div class="admin-users-table-wrap">
          <table class="admin-users-table pending-payments-table" aria-label="Kutilayotgan karta to‘lovlari">
            <thead><tr>
              <th scope="col">Tanlash</th><th scope="col">Foydalanuvchi</th>
              <th scope="col">To‘lov</th><th scope="col">UPcoin</th>
              <th scope="col">Karta</th><th scope="col">Yuborilgan</th>
            </tr></thead>
            <tbody>${pendingRows}</tbody>
          </table>
        </div>
      ` : `<div class="empty">Kutilayotgan to‘lov so‘rovlari yo‘q.</div>`}
      ${requestCards ? `<h3 class="section-title">Ko‘rib chiqilgan so‘rovlar</h3><div class="admin-order-list">${requestCards}</div>` : ""}
      <form class="admin-payment-search search">
        <input name="query" type="search" placeholder="User, Telegram ID yoki tranzaksiya bo‘yicha qidirish" value="${escapeHtml(adminPaymentQuery)}">
        <button class="secondary-button" type="submit">Qidirish</button>
      </form>
      <div class="admin-list-caption">${adminPaymentTotal} ta to‘lov</div>
      ${rows ? `<div class="admin-order-list">${rows}</div>` : `<div class="empty">To‘lovlar topilmadi.</div>`}
      ${adminPaymentOffset < adminPaymentTotal
        ? `<button class="secondary-button" type="button" data-load-more-admin-payments>Yana yuklash</button>`
        : ""}
    </section>
  `;
}

function renderAdminCards() {
  const cards = adminCards.map(card => `
    <article class="admin-payment-card">
      <div class="admin-order-heading">
        <h3>${escapeHtml(card.cardholder)}</h3>
        <span class="status-pill">${escapeHtml(card.currency)} · ${card.active ? "Faol" : "O‘chiq"}</span>
      </div>
      <p class="card-number">${escapeHtml(formatCardNumber(card.card_number))}</p>
      <button class="secondary-button" type="button" data-toggle-card="${Number(card.id)}" data-active="${card.active ? "1" : "0"}">
        ${card.active ? "O‘chirish" : "Faollashtirish"}
      </button>
    </article>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("cards")}
      ${adminPageHeader("Admin kartalari", "Karta raqami, egasi va qabul qilinadigan valyutani belgilang.") }
      <form class="admin-card-form form-card">
        <label class="field"><span>Karta raqami (12–19 raqam)</span><input name="card_number" type="text" inputmode="numeric" maxlength="23" autocomplete="cc-number" required></label>
        <label class="field"><span>Karta egasi</span><input name="cardholder" maxlength="100" required></label>
        <label class="field"><span>To‘lov usuli</span>
          <select name="currency"><option value="UZS">UZS</option><option value="USD">USD</option></select>
        </label>
        <button class="primary-button" type="submit">Karta qo‘shish</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      ${cards || `<div class="empty">Admin kartalari kiritilmagan.</div>`}
    </section>
  `;
}

function renderAdminPricing() {
  const prices = adminPrices || {};
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("pricing")}
      ${adminPageHeader("UPcoin narxlari", "Har bir UPcoin uchun Stars, UZS va USD tariflarini o‘rnating. 0 tarif usulni vaqtincha o‘chiradi.") }
      <form class="admin-pricing-form form-card">
        <label class="field"><span>1 UPcoin uchun Stars</span><input name="XTR" type="number" min="0" step="1" value="${Number(prices.XTR || 0)}" required></label>
        <label class="field"><span>1 UPcoin uchun UZS</span><input name="UZS" type="number" min="0" step="1" value="${Number(prices.UZS || 0)}" required></label>
        <label class="field"><span>1 UPcoin uchun USD (sentda, masalan 1 = $0.01)</span><input name="USD" type="number" min="0" step="1" value="${Number(prices.USD || 0)}" required></label>
        <button class="primary-button" type="submit">Narxlarni saqlash</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
    </section>
  `;
}

function renderAdminPartnerApiKeys() {
  const rows = adminPartnerApiKeys.map(key => `
    <article class="profile-card">
      <div class="profile-row">
        <strong>${escapeHtml(key.name)}</strong>
        <span>${key.active ? "Faol" : "O‘chirilgan"}</span>
      </div>
      <div class="profile-row"><span>Kalit prefiksi</span><code>${escapeHtml(key.key_prefix)}…</code></div>
      <div class="profile-row"><span>Yaratildi</span><span>${escapeHtml(formatTashkent(key.created_at))}</span></div>
      <div class="profile-row"><span>Oxirgi so‘rov</span><span>${key.last_used_at ? escapeHtml(formatTashkent(key.last_used_at)) : "Hali ishlatilmagan"}</span></div>
      <form class="partner-api-key-rename form-card" data-key-id="${escapeHtml(key.id)}">
        <label class="field"><span>Hamkor nomi</span><input name="name" maxlength="80" value="${escapeHtml(key.name)}" required></label>
        <button class="secondary-button" type="submit">Nomini saqlash</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      ${key.active ? `
        <div class="form-actions">
          <button class="secondary-button" type="button" data-rotate-partner-key="${escapeHtml(key.id)}">Kalitni almashtirish</button>
          <button class="secondary-button danger-button" type="button" data-revoke-partner-key="${escapeHtml(key.id)}">O‘chirish</button>
        </div>
      ` : ""}
    </article>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("partner-api-keys")}
      ${adminPageHeader("Hamkor API kalitlari", "Tashqi hamkorlarga UPcoin xarididan keyin foydalanuvchi balansini to‘ldirishga ruxsat bering. Kalit sirini faqat yaratganda yoki almashtirganda ko‘rasiz.") }
      ${adminPartnerApiKeySecret ? `
        <div class="admin-ai-notice">
          <strong>Yangi API kaliti — uni hozir nusxalab oling:</strong>
          <code>${escapeHtml(adminPartnerApiKeySecret)}</code>
          <button class="secondary-button" type="button" data-copy-partner-key>Nusxalash</button>
        </div>
      ` : ""}
      <form class="partner-api-key-create form-card">
        <label class="field"><span>Hamkor nomi</span><input name="name" maxlength="80" placeholder="Topit.store" required></label>
        <button class="primary-button" type="submit">Yangi API kalit yaratish</button>
        <div class="form-message" aria-live="polite"></div>
      </form>
      <details class="admin-editor">
        <summary>Topit uchun API shartnomasi</summary>
        <div class="form-card">
          <p><code>${escapeHtml(window.location.origin)}/api/partner/upcoins/credit</code></p>
          <p><code>Authorization: Bearer &lt;API kaliti&gt;</code></p>
          <pre>{"telegram_id": 123456789, "upcoins": 100, "reference": "topit-payment-123"}</pre>
          <p class="form-hint">Topit to‘lovni muvaffaqiyatli qabul qilgandan keyin yuboradi. Har bir to‘lov uchun reference takrorlanmasin; ayni so‘rov takror kelsa UPcoin ikkinchi marta qo‘shilmaydi.</p>
        </div>
      </details>
      <h3 class="section-title">Yaratilgan kalitlar</h3>
      ${rows || `<div class="empty">Hamkor API kalitlari hali yaratilmagan.</div>`}
    </section>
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
  const channels = adminSubscriptions.map(channel => `
    <details class="admin-editor">
      <summary>${escapeHtml(channel.chat_username)}
        <span>${channel.subscription_type === "required" ? "Majburiy" : "Ixtiyoriy"}</span>
      </summary>
      ${form(channel)}
    </details>
  `).join("");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("subscriptions")}
      ${adminPageHeader("Obunalar", "Majburiy obunalar kirishni cheklaydi; ixtiyoriy kanallar tavsiya sifatida ko‘rinadi.")}
      <details class="admin-editor admin-create">
        <summary>＋ Kanal yoki guruh qo‘shish</summary>
        ${form(null)}
      </details>
      ${channels || `<div class="empty">Hozircha obuna kanallari yo‘q.</div>`}
    </section>
  `;
}

function renderAdminRoles() {
  if (!adminRoles) return `<div class="empty">Role ma’lumotlari yuklanmoqda...</div>`;
  const isSuperAdmin = profile?.admin_role === "super_admin";
  const operations = [
    ["view", "Ko‘rish"],
    ["create", "Yaratish"],
    ["update", "O‘zgartirish"],
    ["delete", "O‘chirish"],
  ];
  const permissionGroups = [
    ["Dashboard", [["dashboard.view", "Ko‘rish"]]],
    ["Developer sahifasi", [["developer.view", "Developer sahifasiga kirish"]]],
    ...[
      ["users", "Foydalanuvchilar"],
      ["orders", "Buyurtmalar"],
      ["contests", "Konkurslar"],
      ["events", "Tadbirlar"],
      ["promocodes", "Promokodlar"],
      ["games", "Test va o‘yinlar"],
      ["announcements", "E’lonlar"],
      ["rewards", "Bonus va chegirmalar"],
      ["premium", "Premium tariflari"],
      ["subscriptions", "Obunalar"],
      ["spinners", "Spinner"],
      ["pricing", "UPcoin narxlari"],
      ["payment_cards", "Admin kartalari"],
      ["partner_api_keys", "Hamkor API kalitlari"],
      ...(isSuperAdmin ? [["roles", "Rollar"]] : []),
    ].map(([resource, label]) => [
      label,
      operations.map(([action, actionLabel]) => [
        `${resource}.${action}`,
        actionLabel,
      ]),
    ]),
    ["UPcoin amallari", [
      ["coins.view", "Ko‘rish"],
      ["coins.credit", "Yuborish"],
      ["coins.deduct", "Ayirish"],
    ]],
    ["To‘lovlar", [
      ["payments.view", "Ko‘rish"],
      ["payments.approve", "Tasdiqlash / rad etish"],
      ["payments.refund", "Qaytarish"],
    ]],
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
  const canCreateRoles = hasAdminPermission("roles.create");
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("roles")}
      ${adminPageHeader("Rollar", "Har bir administratorga faqat kerakli amallar uchun ruxsat bering.")}
      ${canCreateRoles ? `
        <details class="admin-editor admin-create">
          <summary>＋ Yangi role yaratish</summary>
          <form class="role-form form-card">
            <label class="field"><span>Role nomi</span><input name="name" maxlength="32" pattern="[a-z][a-z0-9_]{2,31}" placeholder="support_admin" required></label>
            ${permissionGroups.map(([group, items]) => `
              <fieldset class="role-permission-group">
                <legend>${group}</legend>
                <div class="permission-list">
                  ${items.map(([value, label]) => `
                    <label class="permission-option"><input type="checkbox" name="permissions" value="${value}"><span>${label}</span></label>
                  `).join("")}
                </div>
              </fieldset>
            `).join("")}
            <button class="primary-button" type="submit">Role yaratish</button>
            <div class="form-message" aria-live="polite"></div>
          </form>
        </details>
      ` : ""}
      <h3 class="section-title">Mavjud rollar</h3>
      <div class="role-list">${roleCards || `<div class="empty">Role mavjud emas.</div>`}</div>
      ${isSuperAdmin ? `
        <details class="admin-editor">
          <summary>Administratorga role biriktirish</summary>
          <form class="assign-role-form form-card">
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
        </details>
      ` : ""}
      <section class="admin-list-section">
        <h3 class="section-title">Administratorlar</h3>
        ${adminRows || `<p class="form-hint">Administratorlar ro‘yxati bo‘sh.</p>`}
      </section>
    </section>
  `;
}

function renderAdminAi() {
  if (profile?.admin_role !== "super_admin") {
    return `<section class="admin-page"><div class="empty error">Bu bo‘lim faqat super_admin uchun.</div></section>`;
  }
  const messages = adminAiMessages.map(message => `
    <article class="admin-ai-message ${message.role === "user" ? "user" : "assistant"}">
      <strong>${message.role === "user" ? "Siz" : "AI yordamchi"}</strong>
      <p>${escapeHtml(message.content)}</p>
    </article>
  `).join("");
  const pending = adminAiPendingAction;
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("ai")}
      ${adminPageHeader("AI yordamchi", "Admin ishlarini so‘rang. O‘qish amallari bajariladi, o‘zgartirishlar esa faqat siz tasdiqlaganingizdan keyin bajariladi.")}
      <div class="admin-ai-notice">Har bir o‘zgartirishdan oldin amal tafsilotlari ko‘rsatiladi. Tasdiqlash muddati 5 daqiqa.</div>
      ${adminAiError ? `<div class="empty error">${escapeHtml(adminAiError)}</div>` : ""}
      <section class="admin-ai-chat" aria-live="polite">
        ${messages || `<div class="empty">Masalan: “Jami userlar sonini ko‘rsat” yoki “123456 ID userga 10 UPcoin yubor”.</div>`}
        ${adminAiSending ? `<div class="form-hint">AI javob tayyorlamoqda...</div>` : ""}
      </section>
      ${pending ? `
        <section class="admin-ai-confirm">
          <h3>Tasdiqlash kutilmoqda</h3>
          <p>${escapeHtml(pending.method)} ${escapeHtml(pending.path)}</p>
          <pre>${escapeHtml(JSON.stringify(pending.preview, null, 2))}</pre>
          <p class="form-hint">Muddati: ${escapeHtml(formatTashkent(pending.expires_at))}</p>
          <div class="form-actions">
            <button class="primary-button" type="button" data-ai-confirm="${escapeHtml(pending.id)}">Ruxsat</button>
            <button class="secondary-button danger-button" type="button" data-ai-cancel="${escapeHtml(pending.id)}">Rad etish</button>
          </div>
        </section>
      ` : ""}
      <form class="admin-ai-form">
        <label class="field"><span>AI yordamchiga xabar</span>
          <textarea name="message" rows="3" maxlength="4000" placeholder="Nima qilish kerakligini yozing..." required></textarea>
        </label>
        <p class="form-hint">Qisqa yo‘llar: Enter — yuborish · Ctrl+J — tarixni tozalash · Shift+Enter — yangi qator</p>
        <button class="primary-button" type="submit" ${adminAiSending ? "disabled" : ""}>Yuborish</button>
        <button class="secondary-button" type="button" data-ai-clear>Chat tarixini tozalash</button>
      </form>
    </section>
  `;
}

function renderAdminDeveloper() {
  if (!adminDeveloperData) {
    return `<section class="admin-page"><div class="empty">Developer sahifasi yuklanmoqda...</div></section>`;
  }
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("developer")}
      ${adminPageHeader("Developer", "Dasturchilar uchun xavfsiz API integratsiyasi va texnik qo‘llanma.")}
      <section class="admin-list-section">
        <h3 class="section-title">UPcoin o'tkazma API</h3>
        <p>Endpoint: <code>${escapeHtml(window.location.origin)}${escapeHtml(adminDeveloperData.api_endpoint)}</code></p>
        <p>Method: <code>${escapeHtml(adminDeveloperData.api_method)}</code></p>
        <p>Autentifikatsiya: <code>Authorization: Bearer &lt;API kaliti&gt;</code></p>
        <pre>{"user_id": 12580, "upcoins": 500, "reference": "purchase-unique-id"}</pre>
        <p class="form-hint">Reference har bir xarid uchun yagona bo‘lsin. Takroriy so‘rovlar qayta yechim qilmaydi. Kalitni faqat serverda saqlang; mijoz brauzeriga yubormang.</p>
        <p class="form-hint">Developer roli ushbu hujjat sahifasini ko‘rish huquqiga ega. U balans, foydalanuvchi yoki to‘lovlarni tahrirlash vakolatini bermaydi.</p>
      </section>
      <button class="secondary-button" type="button" data-navigate="api-keys">Shaxsiy API kalitlarimni boshqarish</button>
      ${renderFooter()}
    </section>
  `;
}

function renderAdminPanel() {
  const isSuperAdmin = profile?.admin_role === "super_admin";
  if (adminError) {
    return `
      <section class="admin-page">
        <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
        <div class="empty error">${escapeHtml(adminError)}</div>
        <button class="secondary-button" type="button" data-retry-admin-section="${escapeHtml(adminSection)}">Qayta urinish</button>
      </section>
    `;
  }
  if (adminSection === "developer") return renderAdminDeveloper();
  if (adminSection === "ai") return renderAdminAi();
  if (adminSection === "users") return renderAdminUsers();
  if (adminSection === "coins") return renderAdminCoins();
  if (adminSection === "orders") return renderAdminOrders();
  if (adminSection === "payments") return renderAdminPayments();
  if (adminSection === "cards") return renderAdminCards();
  if (adminSection === "pricing") return renderAdminPricing();
  if (adminSection === "partner-api-keys") return renderAdminPartnerApiKeys();
  if (adminSection === "contests") return renderAdminContests();
  if (adminSection === "events") return renderAdminEvents();
  if (adminSection === "promocodes") return renderAdminPromocodes();
  if (adminSection === "games") return renderAdminGames();
  if (adminSection === "missions") return renderAdminMissions();
  if (adminSection === "spinners") return renderAdminSpinners();
  if (adminSection === "announcements") return renderAdminAnnouncements();
  if (adminSection === "rewards") return renderAdminRewards();
  if (adminSection === "premium") return renderAdminPremium();
  if (adminSection === "subscriptions") return renderAdminSubscriptions();
  if (adminSection === "roles") return renderAdminRoles();
  if (!adminData) return `<section class="admin-page"><div class="empty">Admin ma’lumotlari yuklanmoqda...</div></section>`;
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
  const can = hasAdminPermission;
  return `
    <section class="admin-page">
      <button class="admin-back" type="button" data-navigate="profile">← Profilga qaytish</button>
      ${adminSectionNav("overview")}
      ${adminPageHeader("Dashboard", "Platforma holati va asosiy ko‘rsatkichlar.")}
      <section class="summary admin-summary">
        ${metric(totals.users, "Barcha userlar")}
        ${metric(totals.online_users, "Online · 5 daqiqa")}
        ${metric(totals.orders, "Buyurtmalar")}
        ${metric(totals.events, "Tadbirlar")}
        ${metric(totals.contests, "Konkurslar")}
        ${metric(totals.stars, "Ishlangan Stars")}
      </section>
      <section class="user-chart-card">
        <div class="admin-card-heading">
          <div>
            <h2 class="section-title">Foydalanuvchilar</h2>
            <p>Oxirgi 30 kun ichida ro‘yxatdan o‘tganlar</p>
          </div>
          <span class="section-count">${Number(totals.users)}</span>
        </div>
        ${chartBars
          ? `<div class="user-chart">${chartBars}</div>`
          : `<div class="empty">Bu davrda yangi foydalanuvchilar yo‘q.</div>`}
      </section>
      <section class="admin-shortcuts">
        ${can("orders.manage") ? `
          <button class="admin-shortcut" type="button" data-admin-section="orders">
            <span>◷</span><strong>Buyurtmalar</strong><small>${Number(totals.orders)} ta buyurtmani ko‘rish</small>
          </button>
        ` : ""}
        ${can("users.manage") ? `
          <button class="admin-shortcut" type="button" data-admin-section="users">
            <span>♙</span><strong>Foydalanuvchilar</strong><small>Userlarni qidirish va boshqarish</small>
          </button>
        ` : ""}
        ${can("payments.refund") ? `
          <button class="admin-shortcut" type="button" data-admin-section="payments">
            <span>◈</span><strong>To‘lovlar</strong><small>Stars xaridlari va refundlar</small>
          </button>
        ` : ""}
        ${can("announcements.manage") ? `
          <button class="admin-shortcut" type="button" data-admin-section="announcements">
            <span>↗</span><strong>E’lon</strong><small>Userlarga xabar yuborish</small>
          </button>
        ` : ""}
        ${isSuperAdmin ? `
          <button class="admin-shortcut" type="button" data-admin-section="ai">
            <span>✦</span><strong>AI yordamchi</strong><small>Admin ishlarini AI bilan bajarish</small>
          </button>
        ` : ""}
      </section>
    </section>
  `;
}

function renderWebLogin() {
  const message = webLoginError
    ? `<div class="web-login-message error" role="alert">${escapeHtml(webLoginError)}</div>`
    : "";
  const codeStep = webLoginChallenge
    ? `
      <form class="web-login-verify-form">
        <p class="web-login-hint">Telegram hisobingizga 5 xonali kod yuborildi.</p>
        <label class="field"><span>Tasdiqlash kodi</span>
          <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code"
            pattern="[0-9]{5}" maxlength="5" placeholder="00000" required>
        </label>
        <button class="primary-button" type="submit" ${webLoginBusy ? "disabled" : ""}>
          ${webLoginBusy ? "Tekshirilmoqda..." : "Tasdiqlash va kirish"}
        </button>
        <button class="secondary-button" type="button" data-web-login-back>Orqaga</button>
      </form>
    `
    : `
      <div class="telegram-login-option">
        <p>Telegram hisobingiz orqali xavfsiz kiring.</p>
        <button class="primary-button telegram-login-button" type="button"
          data-start-telegram-login ${telegramOAuthReady ? "" : "disabled"}>
          Telegram orqali kirish
        </button>
        <p class="web-login-hint telegram-login-status" aria-live="polite">${escapeHtml(telegramOAuthError)}</p>
      </div>
      <div class="web-login-divider"><span>yoki</span></div>
      <form class="web-login-request-form">
        <label class="field"><span>Telegram ID</span>
          <input name="telegram_id" type="text" inputmode="numeric" autocomplete="off"
            pattern="[0-9]+" placeholder="Masalan: 12580" required>
        </label>
        <button class="primary-button" type="submit" ${webLoginBusy ? "disabled" : ""}>
          ${webLoginBusy ? "Kod yuborilmoqda..." : "5 xonali kod yuborish"}
        </button>
        <p class="web-login-hint">Kod bot orqali yuboriladi. Botda avval /start bosilgan bo‘lishi kerak.</p>
      </form>
    `;
  return `
    <section class="web-login-page">
      <div class="web-login-brand">
        <img class="web-login-logo" src="/miniapp/logo.png" alt="Follow Buyurtma logosi">
        <div><p class="eyebrow">FOLLOW BUYURTMA</p><h2>Hisobingizga kiring</h2></div>
      </div>
      <section class="web-login-card">
        <h3>Telegram orqali kirish</h3>
        <p class="web-login-description">Telegram hisobingiz bilan yoki Telegram ID’ingizga yuborilgan kod yordamida kiring.</p>
        ${message}
        ${codeStep}
        <p class="web-login-security">Tasdiqlash kodini hech kimga bermang.</p>
      </section>
    </section>
  `;
}

async function webAuthRequest(path, body) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let data;
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok) {
    throw new Error(data.error || `Server xatosi (${response.status})`);
  }
  return data;
}

async function finishWebLogin(sessionInitData) {
  webSession = sessionInitData;
  initData = sessionInitData;
  webLoginChallenge = "";
  webLoginError = "";
  try {
    window.localStorage.setItem(WEB_SESSION_KEY, sessionInitData);
  } catch {
    webLoginError = "Brauzer sessiyani saqlay olmadi. Brauzer sozlamalarida saqlashga ruxsat bering.";
    webSession = "";
    initData = "";
    render();
    return;
  }
  await start();
}

async function requestWebLoginCode(telegramId) {
  webLoginBusy = true;
  webLoginError = "";
  render();
  try {
    const result = await webAuthRequest("/api/auth/request-code", { telegram_id: telegramId });
    webLoginChallenge = result.challenge_id;
  } catch (error) {
    webLoginError = error.message;
  } finally {
    webLoginBusy = false;
    render();
  }
}

function bindWebLoginForms() {
  page.querySelector(".web-login-request-form")?.addEventListener("submit", event => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const telegramId = String(formData.get("telegram_id") || "").trim();
    void requestWebLoginCode(telegramId);
  });
  page.querySelector(".web-login-verify-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") || "").trim();
    webLoginBusy = true;
    webLoginError = "";
    render();
    try {
      const result = await webAuthRequest("/api/auth/verify-code", {
        challenge_id: webLoginChallenge,
        code,
      });
      await finishWebLogin(result.init_data);
    } catch (error) {
      webLoginError = error.message;
    } finally {
      webLoginBusy = false;
      render();
    }
  });
  page.querySelector("[data-web-login-back]")?.addEventListener("click", () => {
    webLoginChallenge = "";
    webLoginError = "";
    render();
  });
  page.querySelector("[data-start-telegram-login]")?.addEventListener("click", () => {
    window.location.assign("/auth/telegram/start");
  });
  if (!webLoginChallenge) void loadTelegramOAuthConfig();
}

async function loadTelegramOAuthConfig() {
  if (telegramOAuthChecked || telegramOAuthLoading) return;
  telegramOAuthLoading = true;
  try {
    const response = await fetch("/api/auth/config");
    const config = await response.json();
    if (!response.ok) throw new Error(config.error || "Telegram sozlamalarini olib bo‘lmadi.");
    telegramOAuthReady = config.telegram_oauth_ready === true;
    telegramOAuthError = telegramOAuthReady
      ? ""
      : "Telegram OAuth uchun Worker Secret sozlanmagan. Hozircha kod orqali kiring.";
  } catch (error) {
    telegramOAuthError = error.message;
  } finally {
    telegramOAuthLoading = false;
    telegramOAuthChecked = true;
    const button = page.querySelector("[data-start-telegram-login]");
    if (button) button.disabled = !telegramOAuthReady;
    const status = page.querySelector(".telegram-login-status");
    if (status) status.textContent = telegramOAuthError;
  }
}

function render() {
  const language = profile?.language || "uz";
  document.documentElement.lang = language === "rus" ? "ru" : language === "eng" ? "en" : "uz";
  pageTitle.textContent = translateText(tabTitles[activeTab], language);
  const headerBalance = document.getElementById("headerBalance");
  const balanceText = headerBalance?.querySelector("span");
  if (balanceText) balanceText.textContent = `${Number(profile?.balance || 0)} UPcoin`;
  const headerUsername = document.getElementById("headerUsername");
  if (headerUsername) {
    const username = profile?.username ? `@${profile.username}` : profile?.first_name || "Telegram user";
    headerUsername.textContent = username;
    headerUsername.title = username;
  }
  document.body.classList.toggle("auth-required", !initData);
  const signOutButton = document.getElementById("webSignOut");
  if (signOutButton) signOutButton.hidden = !(webSession && initData === webSession);
  navItems.forEach(item => {
    const active = item.dataset.tab === activeTab;
    item.classList.toggle("active", active);
    if (active) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });

  if (!initData) {
    page.innerHTML = renderWebLogin();
    bindWebLoginForms();
    translatePage(document.body, language);
    return;
  }
  if (loadError) {
    page.innerHTML = `<div class="empty error">${escapeHtml(loadError)}</div>`;
    translatePage(document.body, language);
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
  if (activeTab === "api-keys") page.innerHTML = `${subscriptionPrompt}${renderUserApiKeys()}`;
  if (activeTab === "premium") page.innerHTML = `${subscriptionPrompt}${renderPremiumPage()}`;
  if (activeTab === "campaigns") page.innerHTML = `${subscriptionPrompt}${renderRegistrationCampaigns()}`;
  if (activeTab === "settings") page.innerHTML = renderSettings();
  if (activeTab === "spinner") page.innerHTML = renderSpinner();
  if (activeTab === "missions") page.innerHTML = `${subscriptionPrompt}${renderMissionsPage()}`;
  if (activeTab === "topup") page.innerHTML = `${subscriptionPrompt}${renderTopup()}`;
  if (activeTab === "admin") page.innerHTML = renderAdminPanel();

  if (notice) {
    page.insertAdjacentHTML("afterbegin", `<div class="empty">${escapeHtml(notice)}</div>`);
  }
  translatePage(document.body, language);
  if (!languageObserver && typeof MutationObserver !== "undefined") {
    languageObserver = new MutationObserver(() => {
      translatePage(page, profile?.language || "uz");
    });
    languageObserver.observe(page, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  }
  bindTabActions();
  bindSpinner();
  bindMissionClaims();
  bindOrderDetails();
  bindSearch();
  bindOrderViewSwitch();
  bindTopupForm();
  bindOrderForm();
  bindMarketplaceVerification();
  bindAdminForms();
  bindAdminUserForms();
  bindAdminCoinsForms();
  bindAnnouncementForms();
  bindRewardAndPremiumForms();
  bindSpinnerForms();
  bindPremiumPurchaseForms();
  bindEventForms();
  bindPromoForms();
  bindProfileForms();
  bindWebsiteRegistrationClaim();
  bindRegistrationCampaignForms();
  bindUserApiKeyForms();
  bindQuizForms();
  bindContestJoin();
  bindContestForms();
  bindRoleForms();
  bindSubscriptionForms();
  bindAdminAiForms();
  bindMissionAdminForms();
}

function bindSpinner() {
  const button = page.querySelector(".spinner-spin-button");
  if (!button) return;
  button.addEventListener("click", async () => {
    if (!spinnerTicket) return;
    button.disabled = true;
    const wheel = page.querySelector(".spinner-wheel");
    const result = page.querySelector(".spinner-result");
    result.textContent = "";
    playMiniAppSound("wheelSpinning");
    wheel?.classList.add("spinning");
    try {
      const response = await api("/api/me/spinners/spin", {
        method: "POST",
        body: JSON.stringify({ ticket: spinnerTicket }),
      });
      await new Promise(resolve => setTimeout(resolve, 2600));
      wheel?.classList.remove("spinning");
      const reward = response.reward;
      if (reward.type === "promo") {
        result.innerHTML = `<strong>${escapeHtml(reward.label)}</strong><div class="spinner-promo-code">${escapeHtml(reward.promo_code)}</div>`;
      } else if (reward.type === "spin_again") {
        result.innerHTML = `<strong>${escapeHtml(reward.label)}</strong><p>Yana bir aylanish ruxsat berildi.</p>`;
      } else {
        result.innerHTML = `<strong>${escapeHtml(reward.value)}</strong>`;
      }
      playMiniAppSound("earned");
      await loadData();
      render();
    } catch (error) {
      wheel?.classList.remove("spinning");
      result.textContent = error.message;
      result.className = "spinner-result error";
      button.disabled = false;
    }
  });
}

function bindMissionClaims() {
  page.querySelectorAll("[data-claim-mission]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      const card = button.closest(".mission-card");
      const message = card?.querySelector(".form-message");
      try {
        const result = await api(
          `/api/me/missions/${encodeURIComponent(button.dataset.claimMission)}/claim`,
          { method: "POST", body: "{}" },
        );
        if (result.spinner_ticket) spinnerTicket = result.spinner_ticket;
        await loadData();
        if (result.spinner_ticket) {
          activeTab = "spinner";
        } else if (result.reward_type === "upcoins") {
          notice = `${Number(result.reward_upcoins)} UPcoin missiya mukofoti sifatida balansga qo‘shildi.`;
        }
        render();
      } catch (error) {
        if (message) {
          message.textContent = error.message;
          message.className = "form-message error";
        }
        button.disabled = false;
      }
    });
  });
}

function bindTabActions() {
  page.querySelectorAll("[data-navigate]").forEach(button => {
    button.addEventListener("click", () => goTo(button.dataset.navigate));
  });
  page.querySelector("[data-open-admin]")?.addEventListener("click", openAdminPanel);
  page.querySelectorAll("[data-admin-section]").forEach(button => {
    button.addEventListener("click", () => openAdminSection(button.dataset.adminSection));
  });
  page.querySelector("[data-retry-admin-section]")?.addEventListener("click", () => {
    openAdminSection(page.querySelector("[data-retry-admin-section]").dataset.retryAdminSection);
  });
  page.querySelector("[data-check-subscriptions]")?.addEventListener("click", checkSubscriptions);
}

function bindAdminAiForms() {
  const form = page.querySelector(".admin-ai-form");
  form?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = new FormData(form).get("message")?.toString().trim();
    if (!message || adminAiSending) return;
    adminAiSending = true;
    adminAiError = "";
    const chatScroll = window.scrollY;
    try {
      await api("/api/admin/me/ai-chat", {
        method: "POST",
        body: JSON.stringify({ message }),
      });
      const state = await api("/api/admin/me/ai-chat");
      adminAiMessages = state.messages;
      adminAiPendingAction = state.pending_action;
    } catch (error) {
      adminAiError = error.message;
    } finally {
      adminAiSending = false;
      render();
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: chatScroll, behavior: "auto" });
        const chat = page.querySelector(".admin-ai-chat");
        if (chat) chat.scrollTop = chat.scrollHeight;
      });
    }
  });
  page.querySelector("[data-ai-confirm]")?.addEventListener("click", async event => {
    await submitAdminAiAction("confirm", event.currentTarget.dataset.aiConfirm);
  });
  page.querySelector("[data-ai-cancel]")?.addEventListener("click", async event => {
    await submitAdminAiAction("cancel", event.currentTarget.dataset.aiCancel);
  });
  page.querySelector("[data-ai-clear]")?.addEventListener("click", async () => {
    adminAiError = "";
    try {
      await api("/api/admin/me/ai-chat", {
        method: "POST",
        body: JSON.stringify({ operation: "clear" }),
      });
      adminAiMessages = [];
      adminAiPendingAction = null;
    } catch (error) {
      adminAiError = error.message;
    }
    render();
  });
  form?.elements.message.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.ctrlKey && event.key.toLowerCase() === "j") {
      event.preventDefault();
      page.querySelector("[data-ai-clear]")?.click();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
}

async function submitAdminAiAction(operation, actionId) {
  adminAiError = "";
  try {
    await api("/api/admin/me/ai-chat", {
      method: "POST",
      body: JSON.stringify({ operation, action_id: actionId }),
    });
    const state = await api("/api/admin/me/ai-chat");
    adminAiMessages = state.messages;
    adminAiPendingAction = state.pending_action;
  } catch (error) {
    adminAiError = error.message;
  }
  render();
}

async function checkSubscriptions(renderDuringCheck = true) {
  subscriptionMessage = "";
  subscriptionMessageIsError = false;
  if (renderDuringCheck) render();
  const button = renderDuringCheck
    ? page.querySelector("[data-check-subscriptions]")
    : null;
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
    subscriptionsConfirmedFor = result.subscribed
      ? globalSubscriptions
        .filter(channel => channel.subscription_type === "required")
        .map(channel => channel.chat_username)
        .sort()
        .join("|")
      : "";
  } catch (error) {
    subscriptionMessage = error.message;
    subscriptionMessageIsError = true;
  }
  if (!renderDuringCheck) return;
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
  const can = hasAdminPermission;
  const sections = [
    ["overview", "dashboard.view"],
    ["developer", "developer.view"],
    ["orders", "orders.view"],
    ["payments", "payments.view"],
    ["cards", "payment_cards.view"],
    ["users", "users.view"],
    ["coins", "coins.view"],
    ["pricing", "pricing.view"],
    ["partner-api-keys", "partner_api_keys.view"],
    ["events", "events.view"],
    ["contests", "contests.view"],
    ["promocodes", "promocodes.view"],
    ["games", "games.view"],
    ["spinners", "spinners.view"],
    ["announcements", "announcements.view"],
    ["rewards", "rewards.view"],
    ["premium", "premium.view"],
    ["subscriptions", "subscriptions.view"],
    ["roles", "roles.view"],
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
  if (section === "ai" && profile?.admin_role !== "super_admin") {
    adminError = "AI yordamchidan faqat super_admin foydalana oladi.";
    render();
    return;
  }
  render();
  try {
    if (section === "ai") {
      const state = await api("/api/admin/me/ai-chat");
      adminAiMessages = state.messages;
      adminAiPendingAction = state.pending_action;
      adminAiError = "";
    } else if (section === "developer") {
      adminDeveloperData = await apiWithTimeout("/api/admin/me/developer");
    } else if (section === "overview") {
      adminData = await apiWithTimeout("/api/admin/me/overview");
    } else if (section === "orders") {
      adminOrderQuery = "";
      adminOrderStatus = "";
      await loadAdminOrders(true);
    } else if (section === "payments") {
      adminPaymentQuery = "";
      await loadAdminPayments(true);
    } else if (section === "cards") {
      adminCards = (await api("/api/admin/me/payment-cards")).cards;
    } else if (section === "pricing") {
      adminPrices = (await api("/api/admin/me/upcoin-prices")).prices;
    } else if (section === "partner-api-keys") {
      adminPartnerApiKeys = (await api("/api/admin/me/partner-api-keys")).keys;
      adminPartnerApiKeySecret = "";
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
    } else if (section === "games") {
      adminGames = (await api("/api/admin/me/games")).games;
    } else if (section === "missions") {
      const result = await api("/api/admin/me/missions");
      adminMissions = result.missions;
      adminMissionPromoCodes = result.promocodes;
    } else if (section === "spinners") {
      adminSpinners = await api("/api/admin/me/spinners");
    } else if (section === "announcements") {
      adminAnnouncementRoles = (await api("/api/admin/me/announcements/roles")).roles;
    } else if (section === "rewards") {
      adminRewards = await api("/api/admin/me/rewards");
    } else if (section === "premium") {
      adminPremium = await api("/api/admin/me/premium-plans");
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

async function loadAdminOrders(reset = false) {
  if (reset) {
    adminOrders = [];
    adminOrderOffset = 0;
  }
  const params = new URLSearchParams({
    q: adminOrderQuery,
    status: adminOrderStatus,
    offset: String(adminOrderOffset),
    limit: "50",
  });
  const result = await api(`/api/admin/me/orders?${params}`);
  adminOrderTotal = Number(result.total);
  adminOrderOffset = Number(result.offset) + result.orders.length;
  adminOrders = reset ? result.orders : [...adminOrders, ...result.orders];
}

async function loadAdminPayments(reset = false) {
  if (reset) {
    adminPayments = [];
    adminPaymentOffset = 0;
  }
  const params = new URLSearchParams({
    q: adminPaymentQuery,
    offset: String(adminPaymentOffset),
    limit: "50",
  });
  const [result, requests] = await Promise.all([
    api(`/api/admin/me/payments?${params}`),
    reset ? api("/api/admin/me/upcoin-requests") : Promise.resolve({ requests: adminPaymentRequests }),
  ]);
  adminPaymentTotal = Number(result.total);
  adminPaymentOffset = Number(result.offset) + result.payments.length;
  adminPayments = reset ? result.payments : [...adminPayments, ...result.payments];
  adminPaymentRequests = requests.requests;
}

async function loadTopupOptions() {
  topupOptions = await api("/api/me/upcoin-options");
}

function bindSpinnerForms() {
  const createRewardForm = page.querySelector(".spinner-reward-form");
  if (createRewardForm) {
    const rewardType = createRewardForm.elements.reward_type;
    const upcoinsField = createRewardForm.querySelector(".spinner-upcoins-field");
    const promoFields = createRewardForm.querySelectorAll(".spinner-promo-field");
    const syncRewardFields = () => {
      const isUpcoins = rewardType.value === "upcoins";
      const isPromo = rewardType.value === "promo";
      upcoinsField.hidden = !isUpcoins;
      createRewardForm.elements.upcoins.required = isUpcoins;
      promoFields.forEach(field => { field.hidden = !isPromo; });
      createRewardForm.elements.promo_code_id.required = isPromo;
    };
    rewardType.addEventListener("change", syncRewardFields);
    syncRewardFields();
  }
  page.querySelectorAll(".spinner-reward-edit").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const data = new FormData(form);
      const message = form.querySelector(".form-message");
      try {
        await api(`/api/admin/me/spinners/rewards/${encodeURIComponent(form.dataset.rewardId)}`, {
          method: "PUT",
          body: JSON.stringify({
            label: data.get("label"),
            weight: Number(data.get("weight")),
            upcoins: Number(data.get("upcoins") || 0),
            promo_mode: data.get("promo_mode")?.toString() || "multi",
          }),
        });
        await openAdminSection("spinners");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
      }
    });
  });
  page.querySelectorAll("[data-delete-spinner-reward]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Spinner mukofoti o‘chirilsinmi?")) return;
      try {
        await api(`/api/admin/me/spinners/rewards/${encodeURIComponent(button.dataset.deleteSpinnerReward)}`, {
          method: "DELETE",
        });
        await openAdminSection("spinners");
      } catch (error) {
        notice = error.message;
        render();
      }
    });
  });
  page.querySelector(".spinner-reward-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = form.querySelector(".form-message");
    const data = new FormData(form);
    try {
      await api("/api/admin/me/spinners/rewards", {
        method: "POST",
        body: JSON.stringify({
          label: data.get("label"),
          reward_type: data.get("reward_type"),
          upcoins: Number(data.get("upcoins") || 0),
          promo_code_id: data.get("promo_code_id")?.toString().trim() || undefined,
          promo_mode: data.get("promo_mode")?.toString() || "multi",
          weight: Number(data.get("weight")),
        }),
      });
      await openAdminSection("spinners");
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
    }
  });
  page.querySelector(".spinner-settings-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const message = form.querySelector(".form-message");
    try {
      await api("/api/admin/me/spinners/settings", {
        method: "PUT",
        body: JSON.stringify({
          scheduled_at: data.get("scheduled_at")?.toString() || null,
          send_on_new_user: data.get("send_on_new_user") !== null,
          send_on_referral: data.get("send_on_referral") !== null,
          send_on_premium: data.get("send_on_premium") !== null,
          allow_repeat: data.get("allow_repeat") !== null,
        }),
      });
      notice = "Spinner sozlamalari saqlandi.";
      await openAdminSection("spinners");
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
    }
  });
  page.querySelector(".spinner-issue-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const message = form.querySelector(".form-message");
    try {
      await api("/api/admin/me/spinners/issue", {
        method: "POST",
        body: JSON.stringify({
          telegram_id: Number(data.get("telegram_id")),
          spins_remaining: Number(data.get("spins_remaining")),
          source: "admin",
        }),
      });
      notice = "Spinner bot orqali foydalanuvchiga yuborildi.";
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
    }
  });
}

function bindAdminForms() {
  page.querySelectorAll("[data-decide-topup]").forEach(button => {
    button.addEventListener("click", async () => {
      const card = button.closest(".admin-payment-card");
      const message = card.querySelector(".form-message");
      button.disabled = true;
      message.textContent = "";
      try {
        await api(`/api/admin/me/upcoin-requests/${encodeURIComponent(button.dataset.decideTopup)}`, {
          method: "POST",
          body: JSON.stringify({ decision: button.dataset.decision }),
        });
        notice = button.dataset.decision === "approve"
          ? "UPcoin to‘lovi tasdiqlandi."
          : "To‘lov so‘rovi rad etildi.";
        await loadAdminPayments(true);
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });
  const selectAllTopups = page.querySelector("[data-select-all-topups]");
  selectAllTopups?.addEventListener("change", event => {
    page.querySelectorAll('input[name="topup_request_ids"]')
      .forEach(input => { input.checked = event.currentTarget.checked; });
  });
  page.querySelectorAll("[data-bulk-topup-decision]").forEach(button => {
    button.addEventListener("click", async () => {
      const selected = [...page.querySelectorAll('input[name="topup_request_ids"]:checked')];
      const message = page.querySelector(".bulk-payment-actions .form-message");
      if (!selected.length) {
        message.textContent = "Avval kamida bitta to‘lovni tanlang.";
        message.className = "form-message error";
        return;
      }
      const decision = button.dataset.bulkTopupDecision;
      const verb = decision === "approve" ? "tasdiqlash" : "rad etish";
      if (!await confirmDelete(`${selected.length} ta tanlangan to‘lovni ${verb}ni tasdiqlaysizmi?`)) return;
      const buttons = [...page.querySelectorAll("[data-bulk-topup-decision]")];
      buttons.forEach(item => { item.disabled = true; });
      message.textContent = "Tanlangan to‘lovlar qayta ishlanmoqda...";
      message.className = "form-message";
      const outcomes = await Promise.allSettled(selected.map(input => api(
        `/api/admin/me/upcoin-requests/${encodeURIComponent(input.value)}`,
        { method: "POST", body: JSON.stringify({ decision }) },
      )));
      const succeeded = outcomes.filter(result => result.status === "fulfilled").length;
      const failures = outcomes
        .map((result, index) => result.status === "rejected"
          ? `${selected[index].value}: ${result.reason.message}`
          : "")
        .filter(Boolean);
      notice = `${succeeded} ta to‘lov ${decision === "approve" ? "tasdiqlandi" : "rad etildi"}.`;
      if (failures.length) {
        notice += ` ${failures.length} tasi bajarilmadi: ${failures.join("; ")}`;
      }
      await loadAdminPayments(true);
      render();
    });
  });

  page.querySelector(".partner-api-key-create")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = form.querySelector(".form-message");
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    message.textContent = "";
    try {
      const result = await api("/api/admin/me/partner-api-keys", {
        method: "POST",
        body: JSON.stringify({ name: form.elements.name.value.trim() }),
      });
      adminPartnerApiKeySecret = result.secret;
      adminPartnerApiKeys = (await api("/api/admin/me/partner-api-keys")).keys;
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelectorAll(".partner-api-key-rename").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const message = form.querySelector(".form-message");
      try {
        await api(`/api/admin/me/partner-api-keys/${encodeURIComponent(form.dataset.keyId)}`, {
          method: "PUT",
          body: JSON.stringify({ name: form.elements.name.value.trim() }),
        });
        adminPartnerApiKeys = (await api("/api/admin/me/partner-api-keys")).keys;
        notice = "Hamkor nomi saqlandi.";
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
      }
    });
  });

  page.querySelectorAll("[data-rotate-partner-key]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Eski API kaliti darhol bekor qilinadi. Yangisini yaratamizmi?")) return;
      button.disabled = true;
      try {
        const result = await api(
          `/api/admin/me/partner-api-keys/${encodeURIComponent(button.dataset.rotatePartnerKey)}/rotate`,
          { method: "POST", body: "{}" },
        );
        adminPartnerApiKeySecret = result.secret;
        adminPartnerApiKeys = (await api("/api/admin/me/partner-api-keys")).keys;
        render();
      } catch (error) {
        notice = error.message;
        render();
      }
    });
  });

  page.querySelectorAll("[data-revoke-partner-key]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Bu hamkorning API kalitini bekor qilasizmi?")) return;
      button.disabled = true;
      try {
        await api(
          `/api/admin/me/partner-api-keys/${encodeURIComponent(button.dataset.revokePartnerKey)}`,
          { method: "DELETE" },
        );
        adminPartnerApiKeys = (await api("/api/admin/me/partner-api-keys")).keys;
        adminPartnerApiKeySecret = "";
        notice = "Hamkor API kaliti bekor qilindi.";
        render();
      } catch (error) {
        notice = error.message;
        render();
      }
    });
  });

  page.querySelector("[data-copy-partner-key]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(adminPartnerApiKeySecret);
      notice = "API kaliti nusxalandi.";
    } catch {
      notice = "API kalitini yuqoridagi matndan nusxalang.";
    }
    render();
  });

  const adminCardForm = page.querySelector(".admin-card-form");
  const adminCardNumber = adminCardForm?.elements.card_number;
  adminCardNumber?.addEventListener("input", () => formatCardNumberInput(adminCardNumber));
  adminCardForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = form.querySelector(".form-message");
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    message.textContent = "";
    try {
      await api("/api/admin/me/payment-cards", {
        method: "POST",
        body: JSON.stringify({
          card_number: form.elements.card_number.value.trim(),
          cardholder: form.elements.cardholder.value.trim(),
          currency: form.elements.currency.value,
        }),
      });
      adminCards = (await api("/api/admin/me/payment-cards")).cards;
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelectorAll("[data-toggle-card]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await api(`/api/admin/me/payment-cards/${button.dataset.toggleCard}`, {
          method: "POST",
          body: JSON.stringify({ active: button.dataset.active !== "1" }),
        });
        adminCards = (await api("/api/admin/me/payment-cards")).cards;
        render();
      } catch (error) {
        adminError = error.message;
        render();
      }
    });
  });

  page.querySelector(".admin-pricing-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = form.querySelector(".form-message");
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    message.textContent = "";
    try {
      const prices = Object.fromEntries(["XTR", "UZS", "USD"].map(currency => [
        currency,
        Number(form.elements[currency].value),
      ]));
      await api("/api/admin/me/upcoin-prices", {
        method: "PUT",
        body: JSON.stringify({ prices }),
      });
      adminPrices = prices;
      notice = "UPcoin narxlari saqlandi.";
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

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

  page.querySelector(".admin-order-search")?.addEventListener("submit", async event => {
    event.preventDefault();
    adminOrderQuery = event.currentTarget.elements.query.value.trim();
    adminOrderStatus = event.currentTarget.elements.status.value;
    try {
      await loadAdminOrders(true);
      render();
    } catch (error) {
      adminError = error.message;
      render();
    }
  });

  page.querySelector("[data-load-more-admin-orders]")?.addEventListener("click", async event => {
    event.currentTarget.disabled = true;
    try {
      await loadAdminOrders();
      render();
    } catch (error) {
      adminError = error.message;
      render();
    }
  });

  page.querySelectorAll("[data-cancel-order]").forEach(button => {
    button.addEventListener("click", async () => {
      const refund = Number(button.dataset.refund);
      if (!await confirmDelete(
        `Buyurtmani bekor qilib, qolgan ${refund} UPcoin’ni qaytarasizmi?`,
      )) return;
      button.disabled = true;
      const message = button.closest(".admin-order-card").querySelector(".form-message");
      message.textContent = "";
      try {
        const result = await api(`/api/admin/me/orders/${button.dataset.cancelOrder}/cancel`, {
          method: "POST",
          body: "{}",
        });
        notice = `Buyurtma bekor qilindi; ${result.refunded_upcoins} UPcoin qaytarildi.`;
        await loadAdminOrders(true);
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelector(".admin-payment-search")?.addEventListener("submit", async event => {
    event.preventDefault();
    adminPaymentQuery = event.currentTarget.elements.query.value.trim();
    try {
      await loadAdminPayments(true);
      render();
    } catch (error) {
      adminError = error.message;
      render();
    }
  });

  page.querySelector("[data-load-more-admin-payments]")?.addEventListener("click", async event => {
    event.currentTarget.disabled = true;
    try {
      await loadAdminPayments();
      render();
    } catch (error) {
      adminError = error.message;
      render();
    }
  });

  page.querySelectorAll("[data-refund-payment]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Ushbu to‘lov bo‘yicha UPcoin’ni qaytarasizmi?")) return;
      button.disabled = true;
      const message = button.closest(".admin-payment-card").querySelector(".form-message");
      message.textContent = "";
      try {
        await api(`/api/admin/me/payments/${encodeURIComponent(button.dataset.refundPayment)}/refund`, {
          method: "POST",
          body: "{}",
        });
        notice = "To‘lov qaytarildi.";
        await loadAdminPayments(true);
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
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

  page.querySelectorAll(".admin-user-coins-deduct-form").forEach(form => {
    form.addEventListener("submit", event => {
      event.preventDefault();
      sendAdminCoinsDeduct(
        form.dataset.telegramId,
        form.elements.amount.value,
        form.querySelector(".form-message"),
        form.querySelector('button[type="submit"]'),
      );
    });
  });

  page.querySelectorAll(".admin-user-spinner-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      try {
        await api("/api/admin/me/spinners/issue", {
          method: "POST",
          body: JSON.stringify({
            telegram_id: Number(form.dataset.telegramId),
            spins_remaining: Number(form.elements.spins_remaining.value),
            source: "admin_user_management",
          }),
        });
        notice = "Spinner foydalanuvchiga yuborildi.";
        await openAdminSection("users");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelector("[data-last-seen-visible]")?.addEventListener("change", event => {
    adminUserLastSeenVisible = event.currentTarget.checked;
    render();
  });
  page.querySelector("[data-last-seen-format]")?.addEventListener("change", event => {
    adminUserLastSeenFormat = event.currentTarget.value;
    render();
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

async function sendAdminCoinsDeduct(telegramId, amount, message, button) {
  if (!await confirmDelete(`${amount} UPcoinni ushbu foydalanuvchi balansidan ayirasizmi?`)) return;
  button.disabled = true;
  message.textContent = "";
  try {
    await api(`/api/admin/me/users/${encodeURIComponent(telegramId)}/upcoins/deduct`, {
      method: "POST",
      body: JSON.stringify({ amount: Number(amount) }),
    });
    notice = `${amount} UPcoin foydalanuvchi balansidan ayrildi.`;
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
  page.querySelector(".admin-coins-deduct-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    message.textContent = "";
    try {
      const telegramId = Number(form.elements.telegram_id.value);
      const amount = Number(form.elements.amount.value);
      await api(`/api/admin/me/users/${telegramId}/upcoins/deduct`, {
        method: "POST",
        body: JSON.stringify({ amount }),
      });
      notice = `${amount} UPcoin foydalanuvchi balansidan ayrildi.`;
      await openAdminSection("coins");
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });
}

function bindAnnouncementForms() {
  const form = page.querySelector(".admin-announcement-form");
  if (!form) return;
  bindFileUploader(form);
  const targetType = form.elements.target_type;
  const idField = form.querySelector(".announcement-target-id");
  const roleField = form.querySelector(".announcement-target-role");
  const syncTarget = () => {
    idField.hidden = targetType.value !== "telegram_id";
    roleField.hidden = targetType.value !== "role";
    form.elements.telegram_id.required = targetType.value === "telegram_id";
    form.elements.role.required = targetType.value === "role";
  };
  targetType.addEventListener("change", syncTarget);
  syncTarget();
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    message.textContent = "";
    const body = {
      text: form.elements.text.value,
      target_type: targetType.value,
      target_value: targetType.value === "telegram_id"
        ? form.elements.telegram_id.value
        : targetType.value === "role" ? form.elements.role.value : "",
      image_data: form.elements.image_data.value || null,
    };
    if (body.image_data && body.text.length > 1024) {
      message.textContent = "Rasmli e’lon matni 1024 belgidan oshmasin.";
      message.className = "form-message error";
      button.disabled = false;
      return;
    }
    try {
      const result = await api("/api/admin/me/announcements", {
        method: "POST",
        body: JSON.stringify(body),
      });
      notice = `E’lon ${result.recipient_count} ta faol foydalanuvchiga navbatga qo‘yildi.`;
      await openAdminSection("announcements");
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });
}

function bindRewardAndPremiumForms() {
  const settingsForm = page.querySelector(".reward-settings-form");
  if (settingsForm) {
    settingsForm.addEventListener("submit", async event => {
      event.preventDefault();
      const button = settingsForm.querySelector('button[type="submit"]');
      const message = settingsForm.querySelector(".form-message");
      button.disabled = true;
      const body = Object.fromEntries(
        [...settingsForm.elements]
          .filter(element => element.name)
          .map(element => [
            element.name,
            element.name === "website_registration_api_url"
              ? element.value.trim()
              : Number(element.value),
          ]),
      );
      try {
        await api("/api/admin/me/rewards", { method: "PUT", body: JSON.stringify(body) });
        notice = "Bonus sozlamalari saqlandi.";
        await openAdminSection("rewards");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  }

  const campaignForm = page.querySelector(".discount-campaign-form");
  if (campaignForm) {
    campaignForm.addEventListener("submit", async event => {
      event.preventDefault();
      const button = campaignForm.querySelector('button[type="submit"]');
      const message = campaignForm.querySelector(".form-message");
      button.disabled = true;
      try {
        await api("/api/admin/me/discount-campaigns", {
          method: "POST",
          body: JSON.stringify({
            title: campaignForm.elements.title.value,
            discount_percent: Number(campaignForm.elements.discount_percent.value),
            starts_at: new Date(campaignForm.elements.starts_at.value).toISOString(),
            ends_at: new Date(campaignForm.elements.ends_at.value).toISOString(),
          }),
        });
        notice = "Chegirma kampaniyasi yaratildi.";
        await openAdminSection("rewards");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  }
  page.querySelectorAll("[data-stop-campaign]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await api(`/api/admin/me/discount-campaigns/${encodeURIComponent(button.dataset.stopCampaign)}/stop`, {
          method: "POST",
          body: "{}",
        });
        notice = "Chegirma to‘xtatildi.";
        await openAdminSection("rewards");
      } catch (error) {
        notice = error.message;
        button.disabled = false;
        render();
      }
    });
  });

  page.querySelectorAll(".premium-plan-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      const body = {
        name: form.elements.name.value,
        duration_days: Number(form.elements.duration_days.value),
        daily_upcoins_min: Number(form.elements.daily_upcoins_min.value),
        daily_upcoins_max: Number(form.elements.daily_upcoins_max.value),
        referrer_upcoins: Number(form.elements.referrer_upcoins.value),
        invitee_upcoins: Number(form.elements.invitee_upcoins.value),
        stars_price: Number(form.elements.stars_price.value),
        uzs_price: Number(form.elements.uzs_price.value),
        usd_price_minor: Math.round(Number(form.elements.usd_price.value) * 100),
        first_order_discount_percent: Number(form.elements.first_order_discount_percent.value),
        active: form.elements.active ? form.elements.active.checked : true,
      };
      const planId = form.dataset.planId;
      try {
        await api(planId
          ? `/api/admin/me/premium-plans/${encodeURIComponent(planId)}`
          : "/api/admin/me/premium-plans", {
          method: planId ? "PUT" : "POST",
          body: JSON.stringify(body),
        });
        notice = planId ? "Premium tarifi yangilandi." : "Premium tarifi qo‘shildi.";
        await openAdminSection("premium");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll("[data-premium-decision]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await api(`/api/admin/me/premium-requests/${encodeURIComponent(button.dataset.premiumRequest)}/decision`, {
          method: "POST",
          body: JSON.stringify({ decision: button.dataset.premiumDecision }),
        });
        notice = button.dataset.premiumDecision === "approve"
          ? "Premium to‘lovi tasdiqlandi."
          : "Premium to‘lovi rad etildi.";
        await openAdminSection("premium");
      } catch (error) {
        notice = error.message;
        button.disabled = false;
        render();
      }
    });
  });
}

function bindPremiumPurchaseForms() {
  page.querySelectorAll("[data-buy-premium-stars]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const result = await api("/api/me/premium/stars", {
          method: "POST",
          body: JSON.stringify({ plan_id: button.dataset.buyPremiumStars }),
        });
        if (typeof tg?.openInvoice !== "function") {
          throw new Error("Telegram Stars to‘lovini Mini App ichida ochib bo‘lmadi.");
        }
        tg.openInvoice(result.invoice_url, status => {
          if (status === "paid") {
            notice = "Premium to‘lovi qabul qilindi.";
            void loadData().then(render).catch(error => {
              notice = error.message;
              render();
            });
          } else {
            button.disabled = false;
            if (status === "failed") notice = "Premium to‘lovi amalga oshmadi.";
          }
        });
      } catch (error) {
        notice = error.message;
        button.disabled = false;
        render();
      }
    });
  });
  page.querySelectorAll(".premium-request-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      try {
        await api("/api/me/premium/requests", {
          method: "POST",
          body: JSON.stringify({
            plan_id: form.dataset.premiumPlan,
            currency: form.elements.currency.value,
            card_last4: form.elements.card_last4.value,
            details: form.elements.details.value,
          }),
        });
        notice = "Premium to‘lov so‘rovi yuborildi. Tasdiqlanishini kuting.";
        await loadData();
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });
}

const MAX_EVENT_IMAGE_BYTES = 256 * 1024;

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Rasmni o‘qib bo‘lmadi."));
    });
    reader.addEventListener("error", () => reject(new Error("Rasmni o‘qib bo‘lmadi.")));
    reader.readAsDataURL(blob);
  });
}

async function prepareEventImage(file) {
  if (!file.type.startsWith("image/")) {
    throw new Error("Faqat rasm faylini tanlang.");
  }
  if (file.size > 20 * 1024 * 1024) {
    throw new Error("Rasm 20 MB dan kichik bo‘lishi kerak.");
  }

  const sourceUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.addEventListener("load", resolve, { once: true });
      image.addEventListener("error", reject, { once: true });
      image.src = sourceUrl;
    });
  } catch {
    throw new Error("Rasm faylini ochib bo‘lmadi.");
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }

  const scale = Math.min(1, 1600 / image.width, 1600 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Rasmni qayta ishlash imkoni bo‘lmadi.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.86, 0.76, 0.66, 0.56, 0.46]) {
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(result => {
        if (result) resolve(result);
        else reject(new Error("Rasmni siqib bo‘lmadi."));
      }, "image/jpeg", quality);
    });
    if (blob.size <= MAX_EVENT_IMAGE_BYTES) return readBlobAsDataUrl(blob);
  }
  throw new Error("Rasmni 256 KB dan kichik qilib siqib bo‘lmadi.");
}

function bindFileUploader(form) {
  const uploader = form.querySelector("[data-file-uploader]");
  if (!uploader) return;
  const dropZone = uploader.querySelector(".file-drop-zone");
  const fileInput = uploader.querySelector(".file-uploader-input");
  const imageInput = form.elements.image_data;
  const preview = uploader.querySelector("[data-file-preview]");
  const status = uploader.querySelector("[data-file-upload-status]");

  const showImage = imageData => {
    preview.replaceChildren();
    if (imageData) {
      const image = document.createElement("img");
      image.src = imageData;
      image.alt = "Tadbir rasmi";
      preview.append(image);
    } else {
      const empty = document.createElement("span");
      empty.textContent = "Rasm tanlanmagan";
      preview.append(empty);
    }
  };

  const useFile = async file => {
    if (!file) return;
    status.className = "form-hint";
    status.textContent = "Rasm tayyorlanmoqda...";
    fileInput.disabled = true;
    try {
      const imageData = await prepareEventImage(file);
      imageInput.value = imageData;
      showImage(imageData);
      status.textContent = "Rasm yuklashga tayyor.";
    } catch (error) {
      status.textContent = error.message;
      status.className = "form-hint error";
    } finally {
      fileInput.disabled = false;
      fileInput.value = "";
    }
  };

  fileInput.addEventListener("change", () => useFile(fileInput.files?.[0]));
  dropZone.addEventListener("keydown", event => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fileInput.click();
    }
  });
  for (const eventName of ["dragenter", "dragover"]) {
    dropZone.addEventListener(eventName, event => {
      event.preventDefault();
      dropZone.classList.add("dragging");
    });
  }
  for (const eventName of ["dragleave", "drop"]) {
    dropZone.addEventListener(eventName, event => {
      event.preventDefault();
      dropZone.classList.remove("dragging");
    });
  }
  dropZone.addEventListener("drop", event => useFile(event.dataTransfer.files?.[0]));
  dropZone.addEventListener("paste", event => {
    const clipboard = [...(event.clipboardData?.items || [])];
    const pastedImage = clipboard
      .filter(item => item.kind === "file" && item.type.startsWith("image/"))
      .map(item => item.getAsFile())
      .find(Boolean);
    if (!pastedImage) return;
    event.preventDefault();
    useFile(pastedImage);
  });
  uploader.querySelector("[data-clear-upload]").addEventListener("click", () => {
    imageInput.value = "";
    showImage("");
    status.className = "form-hint";
    status.textContent = "Rasm olib tashlandi.";
  });
}

function bindEventForms() {
  page.querySelectorAll(".event-form").forEach(form => {
    bindFileUploader(form);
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
        image_data: form.elements.image_data.value || null,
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
        max_uses: form.elements.max_uses.value
          ? Number(form.elements.max_uses.value)
          : null,
        expires_at: form.elements.expires_at.value
          ? new Date(form.elements.expires_at.value).toISOString()
          : null,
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
        const message = button.closest("form")?.querySelector(".form-message") ||
          button.closest(".admin-contest-details")?.querySelector(".form-message");
        if (message) {
          message.textContent = error.message;
          message.className = "form-message error";
        }
        button.disabled = false;
      }
    });
  });
}

function bindProfileForms() {
  page.querySelector(".settings-language-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    const language = form.elements.language.value;
    button.disabled = true;
    message.textContent = "";
    try {
      await api("/api/me/settings", {
        method: "PUT",
        body: JSON.stringify({ language }),
      });
      profile.language = language;
      profile.sound_enabled = profile.sound_enabled !== false;
      notice = language === "rus" ? "Язык сохранён." : language === "eng" ? "Language saved." : "Til saqlandi.";
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });
  page.querySelector('.toggle input[name="sound_enabled"]')?.addEventListener("change", async event => {
    const soundEnabled = event.currentTarget.checked;
    try {
      await api("/api/me/settings", {
        method: "PUT",
        body: JSON.stringify({ sound_enabled: soundEnabled }),
      });
      profile.sound_enabled = soundEnabled;
      render();
    } catch (error) {
      event.currentTarget.checked = !soundEnabled;
      notice = error.message;
      render();
    }
  });
  page.querySelector(".language-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    message.textContent = "";
    try {
      const language = form.elements.language.value;
      await api("/api/me/language", {
        method: "PUT",
        body: JSON.stringify({ language }),
      });
      profile.language = language;
      notice = "Til saqlandi. Bot keyingi xabarlarda shu tildan foydalanadi.";
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelector(".promo-redeem-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    message.textContent = "";
    try {
      const result = await api("/api/me/promocodes/redeem", {
        method: "POST",
        body: JSON.stringify({ code: form.elements.code.value }),
      });
      notice = result.reward_type === "upcoins"
        ? `${result.reward_value} UPcoin promokod orqali balansga qo‘shildi.`
        : result.reward_type === "discount_percent"
          ? `${result.reward_value}% chegirma keyingi buyurtmaga saqlandi.`
          : `Sovg‘a faollashtirildi: ${result.gift_description}`;
      await loadData();
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelector(".transfer-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    message.textContent = "";
    try {
      const result = await api("/api/me/upcoins/transfer", {
        method: "POST",
        body: JSON.stringify({
          telegram_id: Number(form.elements.telegram_id.value),
          amount: Number(form.elements.amount.value),
        }),
      });
      notice = `${result.amount} UPcoin ${result.recipient_telegram_id} ID foydalanuvchiga yuborildi.`;
      await loadData();
      render();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelector(".telegram-id-change-form")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    message.textContent = "";
    try {
      const result = await api("/api/me/telegram-id-change", {
        method: "POST",
        body: JSON.stringify({ telegram_id: Number(form.elements.telegram_id.value) }),
      });
      message.textContent =
        `Yangi Telegram akkauntidan botga yuboring: /start link_${result.token}. ` +
        `Kod ${formatTashkent(result.expires_at)} gacha amal qiladi.`;
      button.disabled = false;
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelector("[data-delete-account]")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    if (!await confirmDelete(
      "Profil ma’lumotlari o‘chiriladi, buyurtma va moliyaviy tarix saqlanadi. Davom etasizmi?",
    )) return;
    button.disabled = true;
    try {
      await api("/api/me/account", { method: "DELETE", body: "{}" });
      page.innerHTML = `<div class="empty">Akkaunt o‘chirildi. Buyurtma va moliyaviy tarix saqlanadi.</div>`;
      window.setTimeout(() => tg?.close(), 1200);
    } catch (error) {
      notice = error.message;
      button.disabled = false;
      render();
    }
  });
}

function bindWebsiteRegistrationClaim() {
  const form = page.querySelector(".website-registration-claim");
  if (!form) return;
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    button.disabled = true;
    message.textContent = "";
    try {
      const result = await api("/api/me/integrations/website/claim", {
        method: "POST",
        body: "{}",
      });
      message.className = "form-message";
      message.textContent = result.credited
        ? `${result.amount} UPcoin hisobingizga qo‘shildi.`
        : result.reward_disabled
          ? "Sayt bonusi hozircha admin tomonidan yoqilmagan."
          : "Sayt bonusi allaqachon olingan.";
      if (result.credited) await loadData();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
    } finally {
      button.disabled = false;
    }
  });
}

async function loadRegistrationCampaigns() {
  registrationCampaignLoading = true;
  registrationCampaignError = "";
  if (activeTab === "campaigns") render();
  try {
    registrationCampaignData = await api("/api/me/registration-campaigns");
  } catch (error) {
    registrationCampaignError = error.message;
  } finally {
    registrationCampaignLoading = false;
    if (activeTab === "campaigns") render();
  }
}

async function loadUserApiKeys() {
  userApiKeyLoading = true;
  userApiKeyError = "";
  if (activeTab === "api-keys") render();
  try {
    const result = await api("/api/me/upcoin-api-keys");
    userApiKeys = result.keys;
  } catch (error) {
    userApiKeyError = error.message;
  } finally {
    userApiKeyLoading = false;
    if (activeTab === "api-keys") render();
  }
}

function bindUserApiKeyForms() {
  const createForm = page.querySelector(".user-api-key-create");
  createForm?.addEventListener("submit", async event => {
    event.preventDefault();
    const message = createForm.querySelector(".form-message");
    const button = createForm.querySelector('button[type="submit"]');
    button.disabled = true;
    message.textContent = "";
    try {
      const result = await api("/api/me/upcoin-api-keys", {
        method: "POST",
        body: JSON.stringify({ name: createForm.elements.name.value.trim() }),
      });
      userApiKeySecret = result.secret;
      await loadUserApiKeys();
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });

  page.querySelectorAll(".user-api-key-rename").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const message = form.querySelector(".form-message");
      try {
        await api(`/api/me/upcoin-api-keys/${encodeURIComponent(form.dataset.keyId)}`, {
          method: "PUT",
          body: JSON.stringify({ name: form.elements.name.value.trim() }),
        });
        await loadUserApiKeys();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
      }
    });
  });

  page.querySelectorAll("[data-rotate-user-api-key]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Eski API kaliti darhol bekor qilinadi. Yangisini yaratamizmi?")) return;
      button.disabled = true;
      try {
        const result = await api(
          `/api/me/upcoin-api-keys/${encodeURIComponent(button.dataset.rotateUserApiKey)}/rotate`,
          { method: "POST", body: "{}" },
        );
        userApiKeySecret = result.secret;
        await loadUserApiKeys();
      } catch (error) {
        userApiKeyError = error.message;
        render();
      }
    });
  });

  page.querySelectorAll("[data-revoke-user-api-key]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Bu API kalitini darhol bekor qilasizmi?")) return;
      button.disabled = true;
      try {
        await api(
          `/api/me/upcoin-api-keys/${encodeURIComponent(button.dataset.revokeUserApiKey)}`,
          { method: "DELETE" },
        );
        userApiKeySecret = "";
        await loadUserApiKeys();
      } catch (error) {
        userApiKeyError = error.message;
        render();
      }
    });
  });

  page.querySelector("[data-copy-user-api-key]")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(userApiKeySecret);
      notice = "API kaliti nusxalandi.";
    } catch {
      notice = "API kalitini yuqoridagi matndan nusxalang.";
    }
    render();
  });
}

function bindRegistrationCampaignForms() {
  const form = page.querySelector(".registration-campaign-form");
  if (form) {
    const updateBudget = () => {
      const reward = Number(form.elements.reward_upcoins.value) || 0;
      const target = Number(form.elements.target_registrations.value) || 0;
      const budget = reward * target;
      const output = form.querySelector("[data-campaign-budget]");
      if (output) output.textContent = `${Number.isSafeInteger(budget) ? budget : "—"} UPcoin`;
    };
    form.elements.reward_upcoins.addEventListener("input", updateBudget);
    form.elements.target_registrations.addEventListener("input", updateBudget);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      message.textContent = "";
      try {
        await api("/api/me/registration-campaigns", {
          method: "POST",
          body: JSON.stringify({
            title: form.elements.title.value,
            integration: form.elements.integration.value,
            target_url: form.elements.target_url.value,
            reward_upcoins: Number(form.elements.reward_upcoins.value),
            target_registrations: Number(form.elements.target_registrations.value),
          }),
        });
        notice = "Kampaniya yaratildi va budjet balansdan ajratildi.";
        await loadRegistrationCampaigns();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  }
  page.querySelectorAll("[data-claim-registration-campaign]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const result = await api(
          `/api/me/registration-campaigns/${encodeURIComponent(button.dataset.claimRegistrationCampaign)}/claim`,
          { method: "POST", body: "{}" },
        );
        notice = result.credited
          ? `${result.amount} UPcoin balansingizga qo‘shildi.`
          : "Bu xizmat bonusi avval olingan.";
        await loadData();
        await loadRegistrationCampaigns();
      } catch (error) {
        registrationCampaignError = error.message;
        render();
      }
    });
  });
  page.querySelectorAll("[data-cancel-registration-campaign]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Kampaniyani bekor qilib, qolgan budjetni qaytarasizmi?")) return;
      button.disabled = true;
      try {
        await api(
          `/api/me/registration-campaigns/${encodeURIComponent(button.dataset.cancelRegistrationCampaign)}/cancel`,
          { method: "POST", body: "{}" },
        );
        notice = "Kampaniya bekor qilindi. Ishlatilmagan budjet balansga qaytarildi.";
        await loadRegistrationCampaigns();
      } catch (error) {
        registrationCampaignError = error.message;
        render();
      }
    });
  });
}

function bindMissionAdminForms() {
  page.querySelectorAll(".mission-admin-form").forEach(form => {
    const rewardType = form.elements.reward_type;
    const upcoinsField = form.querySelector(".mission-reward-upcoins");
    const promoField = form.querySelector(".mission-reward-promo");
    const syncRewardFields = () => {
      const needsUpcoins = rewardType.value === "upcoins";
      const needsPromo = rewardType.value === "promo";
      upcoinsField.hidden = !needsUpcoins;
      promoField.hidden = !needsPromo;
      form.elements.reward_upcoins.required = needsUpcoins;
      form.elements.reward_promo_code_id.required = needsPromo;
    };
    rewardType.addEventListener("change", syncRewardFields);
    syncRewardFields();

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const data = new FormData(form);
      const message = form.querySelector(".form-message");
      const missionId = form.dataset.missionId;
      try {
        await api(missionId
          ? `/api/admin/me/missions/${encodeURIComponent(missionId)}`
          : "/api/admin/me/missions", {
          method: missionId ? "PUT" : "POST",
          body: JSON.stringify({
            title: data.get("title"),
            description: data.get("description"),
            event_type: data.get("event_type"),
            target_count: Number(data.get("target_count")),
            reward_type: data.get("reward_type"),
            reward_upcoins: Number(data.get("reward_upcoins") || 0),
            reward_promo_code_id: data.get("reward_promo_code_id") || null,
            starts_at: data.get("starts_at")
              ? new Date(data.get("starts_at")).toISOString()
              : null,
            ends_at: data.get("ends_at")
              ? new Date(data.get("ends_at")).toISOString()
              : null,
            status: data.get("status"),
          }),
        });
        notice = missionId ? "Missiya yangilandi." : "Missiya yaratildi.";
        await openAdminSection("missions");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
      }
    });
  });
  page.querySelectorAll("[data-pause-mission]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Missiya to‘xtatilsinmi? Progress saqlanib qoladi.")) return;
      button.disabled = true;
      try {
        await api(`/api/admin/me/missions/${encodeURIComponent(button.dataset.pauseMission)}`, {
          method: "DELETE",
        });
        notice = "Missiya to‘xtatildi.";
        await openAdminSection("missions");
      } catch (error) {
        const message = button.closest("form")?.querySelector(".form-message");
        if (message) {
          message.textContent = error.message;
          message.className = "form-message error";
        }
        button.disabled = false;
      }
    });
  });
}

function bindQuizForms() {
  page.querySelectorAll(".quiz-play-form").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      button.disabled = true;
      message.textContent = "";
      try {
        const result = await api(
          `/api/me/games/${encodeURIComponent(form.dataset.gameId)}/answer`,
          {
            method: "POST",
            body: JSON.stringify({ choice_index: Number(form.elements.choice_index.value) }),
          },
        );
        if (!result.correct) {
          message.textContent = "Javob noto‘g‘ri. Yana urinib ko‘ring.";
          button.disabled = false;
          return;
        }
        const game = games.find(item => item.id === form.dataset.gameId);
        if (game) game.already_won = true;
        message.textContent = result.reward_granted
          ? `To‘g‘ri! ${result.reward_upcoins} UPcoin balansingizga qo‘shildi.`
          : "To‘g‘ri javob. Bu test uchun mukofotni avval olgansiz.";
        await loadData();
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll(".quiz-admin-form").forEach(form => {
    const gameTypeSelect = form.elements.game_type;
    const optionEditors = form.querySelector(".quiz-option-editors");
    const updateGameType = () => {
      const isBoolean = gameTypeSelect.value === "true_false";
      optionEditors.hidden = isBoolean;
      form.querySelector(".quiz-correct-answer").querySelectorAll("option")
        .forEach((option, index) => {
          option.hidden = isBoolean && index > 1;
        });
      if (isBoolean && Number(form.elements.correct_choice_index.value) > 1) {
        form.elements.correct_choice_index.value = "0";
      }
    };
    gameTypeSelect.addEventListener("change", updateGameType);
    updateGameType();
    form.querySelectorAll("[data-image-target]").forEach(fileInput => {
      fileInput.addEventListener("change", async () => {
        const file = fileInput.files?.[0];
        const targetName = fileInput.dataset.imageTarget;
        const hiddenInput = form.elements[targetName];
        const status = form.querySelector(`[data-image-status="${targetName}"]`);
        if (!file || !hiddenInput || !status) return;
        try {
          hiddenInput.value = await prepareEventImage(file);
          status.textContent = `${file.name} rasm tanlandi.`;
          status.className = "form-hint";
        } catch (error) {
          fileInput.value = "";
          status.textContent = error.message;
          status.className = "form-hint error";
        }
      });
    });

    form.addEventListener("submit", async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = form.querySelector(".form-message");
      const choiceCount = form.querySelectorAll(".quiz-option-editor").length;
      const choices = Array.from({ length: choiceCount }, (_, index) => ({
        text: form.elements[`choice_${index}_text`].value,
        image_data: form.elements[`choice_${index}_image_data`].value || null,
      }));
      if (form.elements.game_type.value === "quiz" &&
          choices.some(choice => !choice.text.trim() && !choice.image_data)) {
        message.textContent = "Har bir javob variantiga matn yoki rasm kiriting.";
        message.className = "form-message error";
        return;
      }
      button.disabled = true;
      message.textContent = "";
      const payload = {
        title: form.elements.title.value,
        game_type: form.elements.game_type.value,
        question: form.elements.question.value,
        question_image_data: form.elements.question_image_data.value || null,
        choices,
        correct_choice_index: Number(form.elements.correct_choice_index.value),
        reward_upcoins: Number(form.elements.reward_upcoins.value),
        status: form.elements.status.value,
      };
      const gameId = form.dataset.gameId;
      try {
        await api(gameId
          ? `/api/admin/me/games/${encodeURIComponent(gameId)}`
          : "/api/admin/me/games", {
          method: gameId ? "PUT" : "POST",
          body: JSON.stringify(payload),
        });
        notice = gameId ? "Test yangilandi." : "Test yaratildi.";
        await openAdminSection("games");
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll("[data-delete-game]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Test va uning mukofot yozuvlari o‘chirilsinmi?")) return;
      button.disabled = true;
      try {
        await api(`/api/admin/me/games/${encodeURIComponent(button.dataset.deleteGame)}`, {
          method: "DELETE",
        });
        notice = "Test o‘chirildi.";
        await openAdminSection("games");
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
        const result = await api(`/api/me/contests/${encodeURIComponent(card.dataset.contestId)}/join`, {
          method: "POST",
          body: "{}",
        });
        notice = result.completed
          ? `Qatnashchilar soni to‘ldi. ${result.winners.length} ta g‘olib tasodifiy tanlandi.`
          : "Konkursda qatnashishingiz tasdiqlandi.";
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

function confirmOrderBotAdmin() {
  const preferenceKey = `followbuyurtma:skip-order-admin-warning:${profile?.telegram_id || "unknown"}`;
  try {
    if (localStorage.getItem(preferenceKey) === "1") return Promise.resolve(true);
  } catch {
    // Continue with the confirmation if browser storage is unavailable.
  }

  const overlay = document.createElement("div");
  overlay.className = "order-admin-warning-overlay";
  overlay.innerHTML = `
    <section class="order-admin-warning" role="dialog" aria-modal="true"
      aria-labelledby="orderAdminWarningTitle" aria-describedby="orderAdminWarningText">
      <h2 id="orderAdminWarningTitle">Bot administrator huquqini tekshiring</h2>
      <p id="orderAdminWarningText">
        Buyurtmani joylashdan oldin botni ushbu kanal yoki guruhga administrator qilganingizga ishonch hosil qiling.
        Aks holda bot obunani tekshira olmaydi va buyurtma ishlamasligi mumkin.
      </p>
      <label class="order-admin-warning-skip">
        <input type="checkbox" name="skip_warning">
        <span>Menga qayta ko‘rsatilmasin</span>
      </label>
      <div class="form-actions">
        <button class="secondary-button" type="button" data-order-admin-cancel>Bekor qilish</button>
        <button class="primary-button" type="button" data-order-admin-confirm>Ha, bot admin</button>
      </div>
    </section>
  `;
  document.body.append(overlay);

  return new Promise(resolve => {
    const finish = confirmed => {
      if (confirmed && overlay.querySelector('[name="skip_warning"]').checked) {
        try {
          localStorage.setItem(preferenceKey, "1");
        } catch {
          // The confirmation still succeeds when persistence is unavailable.
        }
      }
      overlay.remove();
      resolve(confirmed);
    };
    overlay.querySelector("[data-order-admin-cancel]")
      .addEventListener("click", () => finish(false));
    overlay.querySelector("[data-order-admin-confirm]")
      .addEventListener("click", () => finish(true));
    overlay.addEventListener("click", event => {
      if (event.target === overlay) finish(false);
    });
    overlay.addEventListener("keydown", event => {
      if (event.key === "Escape") finish(false);
    });
    overlay.querySelector("[data-order-admin-confirm]").focus();
  });
}

function bindContestForms() {
  page.querySelectorAll(".contest-form").forEach(form => {
    const finishTypeSelect = form.elements.finish_type;
    const timeField = form.querySelector(".contest-time-field");
    const participantLimitField = form.querySelector(".contest-participant-limit-field");
    const rewardModeSelect = form.elements.reward_mode;
    const commonPrize = form.querySelector(".contest-common-prize");
    const placePrizes = form.querySelector(".contest-place-prizes");
    const commonTypeSelect = form.elements.common_reward_type;
    const commonAmount = form.querySelector(".contest-common-amount");
    const commonDescription = form.querySelector(".contest-common-description");
    const updateFinishFields = () => {
      const finishType = finishTypeSelect.value;
      timeField.hidden = finishType !== "time";
      timeField.querySelector("input").required = finishType === "time";
      participantLimitField.hidden = finishType !== "participants";
      participantLimitField.querySelector("input").required = finishType === "participants";
    };
    finishTypeSelect.addEventListener("change", updateFinishFields);
    updateFinishFields();
    const updatePrizeFields = () => {
      const perPlace = rewardModeSelect.value === "per_place";
      commonPrize.hidden = perPlace;
      placePrizes.hidden = !perPlace;
      commonAmount.hidden = commonTypeSelect.value !== "upcoins";
      commonDescription.hidden = commonTypeSelect.value !== "gift";
      form.elements.common_reward_description.required = commonTypeSelect.value === "gift" && !perPlace;
    };
    rewardModeSelect.addEventListener("change", updatePrizeFields);
    commonTypeSelect.addEventListener("change", updatePrizeFields);
    updatePrizeFields();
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
        starts_at: dateToIso(form.elements.starts_at.value),
        ends_at: dateToIso(form.elements.ends_at.value),
        finish_type: form.elements.finish_type.value,
        participant_limit: form.elements.participant_limit.value
          ? Number(form.elements.participant_limit.value)
          : null,
        winner_count: Number(form.elements.winner_count.value),
        status: form.elements.status.value,
        reward_mode: rewardModeSelect.value,
        common_reward_type: commonTypeSelect.value,
        common_reward_upcoins: Number(form.elements.common_reward_upcoins.value || 0),
        common_reward_description: form.elements.common_reward_description.value,
        prizes: rewardModeSelect.value === "per_place"
          ? form.elements.prize_lines.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
            .map(line => line.toLowerCase().startsWith("gift:")
              ? { reward_type: "gift", reward_upcoins: 0, description: line.slice(5).trim() }
              : { reward_type: "upcoins", reward_upcoins: Number(line), description: "" })
          : [],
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
        const message = button.closest("form")?.querySelector(".form-message") ||
          button.closest(".admin-contest-details")?.querySelector(".form-message");
        if (message) {
          message.textContent = error.message;
          message.className = "form-message error";
        }
        button.disabled = false;
      }
    });
  });

  page.querySelectorAll("[data-finish-contest]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!await confirmDelete("Konkursni hozir tugatib, tasodifiy g‘oliblarni aniqlaysizmi?")) return;
      button.disabled = true;
      const message = button.closest(".admin-contest-details").querySelector(".form-message");
      message.textContent = "";
      try {
        const result = await api(
          `/api/admin/me/contests/${encodeURIComponent(button.dataset.finishContest)}/finish`,
          { method: "POST", body: "{}" },
        );
        notice = result.winners.length
          ? `Konkurs yakunlandi. ${result.winners.length} ta g‘olib tasodifiy tanlandi.`
          : "Konkurs yakunlandi, ammo qatnashchilar yo‘q edi.";
        await openAdminSection("contests");
      } catch (error) {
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
  createRoleForm?.querySelectorAll('input[name="permissions"]').forEach(input => {
    input.addEventListener("change", () => {
      if (input.value.endsWith(".create") && input.checked) {
        const viewValue = input.value.replace(/\.create$/, ".view");
        const view = [...createRoleForm.querySelectorAll('input[name="permissions"]')]
          .find(permission => permission.value === viewValue);
        if (view) view.checked = true;
      }
      if (input.value.endsWith(".view") && !input.checked) {
        const createValue = input.value.replace(/\.view$/, ".create");
        const create = [...createRoleForm.querySelectorAll('input[name="permissions"]')]
          .find(permission => permission.value === createValue);
        if (create?.checked) input.checked = true;
      }
    });
  });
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
        const extendForm = card.querySelector(".order-extend-form");
        const penaltyForm = card.querySelector(".order-penalty-form");
        if (penaltyForm) {
          const canConfigurePenalty = Boolean(data.order.can_configure_penalty);
          const canDisableExistingPenalty =
            !canConfigurePenalty && Boolean(data.order.penalty_enabled);
          penaltyForm.elements.penalty_enabled.disabled =
            !canConfigurePenalty && !canDisableExistingPenalty;
          penaltyForm.elements.penalty_percent.disabled = !canConfigurePenalty;
          penaltyForm.elements.penalty_destination.disabled = !canConfigurePenalty;
          penaltyForm.querySelector('button[type="submit"]').disabled =
            !canConfigurePenalty && !canDisableExistingPenalty;
          penaltyForm.elements.penalty_percent.max = "120";
          penaltyForm.querySelector("[data-penalty-premium-note]").textContent =
            canConfigurePenalty
              ? "Siz Prime yoki Prime Plus a’zosisiz. Jarima 100–120% oralig‘ida; 30 daqiqa ichida qayta obuna bo‘lmasa qo‘llanadi."
              : "Jarimani faqat faol Prime yoki Prime Plus a’zolari yoqa oladi. Avval yoqilgan jarimani o‘chirishingiz va obunalarni tekshirishingiz mumkin.";
          penaltyForm.elements.penalty_enabled.checked = Boolean(data.order.penalty_enabled);
          penaltyForm.elements.penalty_percent.value = Math.min(
            Number(data.order.penalty_percent) || 120,
            120,
          );
          penaltyForm.elements.penalty_destination.value =
            data.order.penalty_destination || "extend";
        }
        extendForm?.addEventListener("submit", async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const message = form.querySelector(".form-message");
          const button = form.querySelector('button[type="submit"]');
          button.disabled = true;
          try {
            const result = await api(`/api/me/orders/${card.dataset.orderId}/extend`, {
              method: "POST",
              body: JSON.stringify({ subscribers: Number(form.elements.subscribers.value) }),
            });
            message.className = "form-message";
            message.textContent = `Buyurtma ${result.total_subscribers} obunachiga kengaytirildi. ${result.charged_upcoins} UPcoin yechildi.`;
            await loadData();
            render();
          } catch (error) {
            message.className = "form-message error";
            message.textContent = error.message;
            button.disabled = false;
          }
        });
        penaltyForm?.addEventListener("submit", async event => {
          event.preventDefault();
          const form = event.currentTarget;
          const message = form.querySelector(".form-message");
          const button = form.querySelector('button[type="submit"]');
          button.disabled = true;
          try {
            await api(`/api/me/orders/${card.dataset.orderId}/settings`, {
              method: "PUT",
              body: JSON.stringify({
                penalty_enabled: form.elements.penalty_enabled.checked,
                penalty_percent: Number(form.elements.penalty_percent.value),
                penalty_destination: form.elements.penalty_destination.value,
              }),
            });
            message.className = "form-message";
            message.textContent = "Jarima sozlamalari saqlandi.";
            button.disabled = false;
          } catch (error) {
            message.className = "form-message error";
            message.textContent = error.message;
            button.disabled = false;
          }
        });
        penaltyForm?.querySelector("[data-check-memberships]")?.addEventListener("click", async event => {
          const button = event.currentTarget;
          const message = penaltyForm.querySelector(".form-message");
          button.disabled = true;
          try {
            const result = await api(`/api/me/orders/${card.dataset.orderId}/check-memberships`, {
              method: "POST",
              body: "{}",
            });
            message.className = "form-message";
            message.textContent = `${result.penalties_applied} ta jarima qo'llanildi.`;
            await loadData();
            render();
          } catch (error) {
            message.className = "form-message error";
            message.textContent = error.message;
            button.disabled = false;
          }
        });
        const rows = data.subscribers.map((subscriber, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${subscriber.telegram_username
              ? `@${escapeHtml(subscriber.telegram_username)}`
              : escapeHtml(subscriber.telegram_name)}</td>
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
    page.querySelector("#orderList").innerHTML = activeTab === "history"
      ? renderOrderList(selected, "Buyurtmalar tarixi hozircha bo‘sh.", search.value)
      : ordersView === "market"
        ? renderMarketplaceOrders(search.value)
        : ordersView === "subscribed"
          ? renderSubscribedOrders(search.value)
          : renderOrderList(selected, "Faol buyurtmalar topilmadi.", search.value);
    bindOrderDetails();
    bindMarketplaceVerification();
  });
}

function bindOrderViewSwitch() {
  page.querySelectorAll("[data-orders-view]").forEach(button => {
    button.addEventListener("click", () => {
      ordersView = ["mine", "market", "subscribed"].includes(button.dataset.ordersView)
        ? button.dataset.ordersView
        : "mine";
      render();
    });
  });
}

function bindTopupForm() {
  const form = page.querySelector(".topup-form");
  if (!form) return;
  const currencySelect = form.elements.currency;
  const upcoinsInput = form.elements.upcoins;
  const amountInput = form.elements.amount;
  const fiatDetails = form.querySelector(".topup-fiat-details");
  const cardsContainer = form.querySelector(".topup-cards");
  const unitPrice = currency => Number(topupOptions.prices?.[currency] || 0);
  const updateCurrencyDetails = () => {
    const currency = currencySelect.value;
    const cards = (topupOptions.cards || []).filter(card => card.currency === currency && card.active);
    const isFiat = currency === "UZS" || currency === "USD";
    fiatDetails.hidden = !isFiat;
    cardsContainer.innerHTML = cards.map(card => `
      <div class="topup-card">
        <strong class="card-number">${escapeHtml(formatCardNumber(card.card_number))}</strong>
        <span>${escapeHtml(card.cardholder)} · ${escapeHtml(card.currency)}</span>
      </div>
    `).join("") || `<p class="form-hint">Bu usul uchun faol karta sozlanmagan.</p>`;
    amountInput.step = currency === "USD" ? "0.01" : "1";
    amountInput.min = currency === "USD" ? "0.01" : "1";
    form.elements.card_last4.required = isFiat;
  };
  currencySelect.addEventListener("change", () => {
    updateCurrencyDetails();
    const rate = unitPrice(currencySelect.value);
    if (rate && Number.isSafeInteger(Number(upcoinsInput.value))) {
      updateAmountFromCoins();
    }
  });
  const updateAmountFromCoins = () => {
    const currency = currencySelect.value;
    const rate = unitPrice(currency);
    const count = Number(upcoinsInput.value);
    if (!rate || !Number.isSafeInteger(count) || count < 1) {
      amountInput.value = "";
      return;
    }
    const amountMinor = count * rate;
    amountInput.value = currency === "USD" ? (amountMinor / 100).toFixed(2) : String(amountMinor);
  };
  const updateCoinsFromAmount = () => {
    const currency = currencySelect.value;
    const rate = unitPrice(currency);
    const amount = Number(amountInput.value);
    if (!rate || !Number.isFinite(amount) || amount <= 0) {
      upcoinsInput.value = "";
      return;
    }
    const amountMinor = currency === "USD" ? Math.round(amount * 100) : amount;
    upcoinsInput.value = Number.isSafeInteger(amountMinor) && amountMinor % rate === 0
      ? String(amountMinor / rate)
      : "";
  };
  upcoinsInput.addEventListener("input", updateAmountFromCoins);
  amountInput.addEventListener("input", updateCoinsFromAmount);
  updateCurrencyDetails();
  if (unitPrice(currencySelect.value)) updateAmountFromCoins();

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    const message = form.querySelector(".form-message");
    const currency = currencySelect.value;
    const count = Number(upcoinsInput.value);
    const amount = Number(amountInput.value);
    const rate = unitPrice(currency);
    if (!rate || !Number.isSafeInteger(count) || count < 1 ||
        !Number.isFinite(amount) || amount <= 0 ||
        (currency === "USD" ? Math.round(amount * 100) : amount) !== count * rate) {
      message.textContent = "UPcoin va to‘lov miqdori tarifga mos, musbat qiymat bo‘lishi kerak.";
      message.className = "form-message error";
      return;
    }
    button.disabled = true;
    message.textContent = "";
    try {
      if (currency === "XTR") {
        const result = await api("/api/me/upcoin-stars", {
          method: "POST",
          body: JSON.stringify({ upcoins: count }),
        });
        if (typeof tg?.openInvoice !== "function") {
          throw new Error("Telegram Stars to‘lovini Mini App ichida ochib bo‘lmadi.");
        }
        tg.openInvoice(result.invoice_url, status => {
          if (status === "paid") {
            message.textContent = "To‘lov bajarildi. Balans yangilanmoqda.";
            message.className = "form-message";
            void loadData().then(render).catch(error => {
              message.textContent = error.message;
              message.className = "form-message error";
            });
          } else {
            button.disabled = false;
            if (status === "failed") {
              message.textContent = "To‘lov amalga oshmadi. Qayta urinib ko‘ring.";
              message.className = "form-message error";
            }
          }
        });
      } else {
        const result = await api("/api/me/upcoin-requests", {
          method: "POST",
          body: JSON.stringify({
            currency,
            upcoins: count,
            amount_minor: currency === "USD" ? Math.round(amount * 100) : amount,
            card_last4: form.elements.card_last4.value.trim(),
            details: form.elements.details.value.trim(),
          }),
        });
        topupOptions.pending_request = result.request;
        await loadTopupOptions();
        notice = result.notified_admins > 0
          ? "To‘lov so‘rovi yuborildi va adminlarga Telegram orqali xabar berildi."
          : "So‘rov saqlandi, ammo admin bot xabari yuborilmadi. U admin panelida ko‘rinadi.";
        render();
      }
    } catch (error) {
      message.textContent = error.message;
      message.className = "form-message error";
      button.disabled = false;
    }
  });
}

function bindOrderForm() {
  const form = page.querySelector("#orderForm");
  if (!form) return;
  const targetType = form.elements.target_type;
  const targetInput = form.elements.target_url;
  const targetLabel = form.querySelector(".order-target-label");
  const verificationField = form.querySelector(".order-verification-field");
  const verificationInput = form.elements.verification_api_url;
  const verificationHint = form.querySelector(".order-verification-hint");
  const syncTargetFields = () => {
    const type = targetType.value;
    const labels = {
      telegram_channel: ["Ochiq Telegram kanal havolasi", "@kanal_nomi yoki https://t.me/kanal_nomi"],
      telegram_group: ["Ochiq Telegram guruh havolasi", "@guruh_nomi yoki https://t.me/guruh_nomi"],
      telegram_bot: ["Telegram bot havolasi yoki username’i", "@mening_botim yoki https://t.me/mening_botim"],
      website: ["Saytning HTTPS havolasi", "https://example.com"],
    };
    [targetLabel.textContent, targetInput.placeholder] = labels[type];
    targetInput.type = type === "website" ? "url" : "text";
    targetInput.pattern = type === "telegram_bot"
      ? "(?:@?[A-Za-z0-9_]{5,32}bot|https?://(?:www\\.)?t\\.me/[A-Za-z0-9_]{5,32}bot/?)"
      : type === "website"
        ? ""
        : "(?:@?[A-Za-z0-9_]{5,32}|https?://(?:www\\.)?t\\.me/[A-Za-z0-9_]{5,32}/?)";
    const needsBackend = type === "telegram_bot" || type === "website";
    verificationField.hidden = !needsBackend;
    verificationInput.required = needsBackend;
    verificationHint.textContent = type === "telegram_bot"
      ? "GET ?telegram_id=<id> javobida {\"started\":true} bo‘lishi kerak."
      : "GET ?telegram_id=<id> javobida {\"registered\":true} bo‘lishi kerak. URL’da maxfiy kalit bo‘lmasin.";
  };
  targetType.addEventListener("change", syncTargetFields);
  syncTargetFields();
  const count = form.elements.subscribers;
  const perSubscriber = form.elements.per_subscriber_upcoins;
  const total = page.querySelector("#orderTotal");
  const discount = page.querySelector("#orderDiscount");
  const updateTotal = () => {
    const fullPrice = (Number(count.value) || 0) * (Number(perSubscriber.value) || 0);
    const percent = Number(promoData.pending_discount?.reward_value || 0);
    const saved = Math.floor(fullPrice * percent / 100);
    total.textContent = String(fullPrice - saved);
    page.querySelector("#orderUnit").textContent =
      form.elements.payment_method.value === "stars" ? "Telegram Stars" : "UPcoin";
    discount.textContent = saved
      ? `(${percent}% chegirma · ${saved} UPcoin tejaladi)`
      : "";
  };
  count.addEventListener("input", updateTotal);
  perSubscriber.addEventListener("input", updateTotal);
  form.elements.payment_method.addEventListener("change", updateTotal);
  updateTotal();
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
    if (
      (targetType.value === "telegram_channel" || targetType.value === "telegram_group") &&
      !await confirmOrderBotAdmin()
    ) return;
    button.disabled = true;
    message.textContent = "";
    try {
      const orderData = {
        subscribers,
        per_subscriber_upcoins: perCoin,
        target_type: targetType.value,
        target_url: targetInput.value.trim(),
        verification_api_url: verificationInput.value.trim() || null,
      };
      if (form.elements.payment_method.value === "stars") {
        const invoice = await api("/api/me/orders/stars", {
          method: "POST",
          body: JSON.stringify(orderData),
        });
        if (typeof tg?.openInvoice !== "function") {
          throw new Error("Telegram Stars to‘lovini Mini App ichida ochib bo‘lmadi.");
        }
        tg.openInvoice(invoice.invoice_url, status => {
          if (status === "paid") {
            message.textContent = "Stars to‘lovi qabul qilindi. Buyurtma yangilanmoqda.";
            message.className = "form-message";
            void loadData().then(() => {
              activeTab = "orders";
              notice = "Stars orqali to‘lov muvaffaqiyatli amalga oshdi.";
              render();
            }).catch(error => {
              message.textContent = error.message;
              message.className = "form-message error";
              button.disabled = false;
            });
          } else {
            button.disabled = false;
            if (status === "failed") {
              message.textContent = "Stars to‘lovi amalga oshmadi. Qayta urinib ko‘ring.";
              message.className = "form-message error";
            }
          }
        });
        return;
      }
      const orderResult = await api("/api/me/orders", {
        method: "POST",
        body: JSON.stringify(orderData),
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

function bindMarketplaceVerification() {
  page.querySelectorAll("[data-verify-order]").forEach(button => {
    button.addEventListener("click", async () => {
      const card = button.closest(".market-order");
      const message = card.querySelector(".form-message");
      button.disabled = true;
      message.textContent = "";
      try {
        const result = await api(`/api/me/orders/${button.dataset.verifyOrder}/verify`, {
          method: "POST",
          body: "{}",
        });
        if (result.already_rewarded) {
          if (tg?.showAlert) {
            tg.showAlert("Siz bu Kanalga Allaqachon Obuna bo‘lgansiz!");
          } else {
            window.alert("Siz bu Kanalga Allaqachon Obuna bo‘lgansiz!");
          }
          button.disabled = false;
          return;
        }
        notice = `Obuna tasdiqlandi: +${result.reward_upcoins} UPcoin.`;
        await loadData();
        render();
      } catch (error) {
        message.textContent = error.message;
        message.className = "form-message error";
        button.disabled = false;
      }
    });
  });
}

async function loadData() {
  const [
    ordersData,
    marketplaceData,
    profileData,
    referralStats,
    eventData,
    contestData,
    subscriptionsData,
    leaderboardResult,
    promoResult,
    gameResult,
    missionResult,
    topupResult,
    premiumResult,
  ] = await Promise.all([
    api("/api/me/orders"),
    api("/api/me/marketplace"),
    api("/api/me/profile"),
    api("/api/me/referrals"),
    api("/api/me/events"),
    api("/api/me/contests"),
    api("/api/me/subscriptions"),
    api("/api/me/leaderboards"),
    api("/api/me/promocodes"),
    api("/api/me/games"),
    api("/api/me/missions"),
    api("/api/me/upcoin-options"),
    api("/api/me/premium"),
  ]);
  allOrders = ordersData.orders;
  marketOrders = marketplaceData.orders;
  subscribedOrders = marketplaceData.subscribed_orders || [];
  const previousBalance = Number(profile?.balance || 0);
  profile = profileData.profile;
  if (previousBalance > 0 && Number(profile.balance || 0) > previousBalance) {
    playMiniAppSound("earned");
  }
  const headerBalance = document.getElementById("headerBalance");
  if (headerBalance?.querySelector("span")) {
    headerBalance.querySelector("span").textContent = `${Number(profile.balance || 0)} UPcoin`;
  }
  referralData = referralStats;
  events = eventData.events;
  contests = contestData.contests;
  globalSubscriptions = subscriptionsData.channels;
  leaderboardData = leaderboardResult;
  promoData = promoResult;
  games = gameResult.games;
  missions = missionResult.missions;
  topupOptions = topupResult;
  premiumData = premiumResult;
}

function setRealtimeStatus(online) {
  const statusDot = document.getElementById("statusDot");
  statusDot.classList.toggle("online", online);
  statusDot.classList.toggle("offline", !online);
  statusDot.setAttribute(
    "aria-label",
    online ? "Real-time ulanish faol" : "Real-time ulanish uzilgan; qayta ulanmoqda",
  );
}

function scheduleRealtimeReconnect() {
  if (realtimeStopped || realtimeReconnectTimer !== null) return;
  const delay = Math.min(1000 * (2 ** realtimeReconnectAttempts), 30_000);
  realtimeReconnectAttempts = Math.min(realtimeReconnectAttempts + 1, 5);
  realtimeReconnectTimer = window.setTimeout(() => {
    realtimeReconnectTimer = null;
    void connectRealtime();
  }, delay);
}

function refreshFromRealtime() {
  if (realtimeRefreshTimer !== null) return;
  realtimeRefreshTimer = window.setTimeout(async () => {
    realtimeRefreshTimer = null;
    if (activeTab === "create" && page.querySelector("#orderForm")) return;
    try {
      await loadData();
      if (spinnerTicket) activeTab = "spinner";
      if (activeTab !== "admin") render();
    } catch (error) {
      console.error("Mini App real-time data refresh failed", error);
      if (error.status === 403) {
        loadError = error.message;
        realtimeStopped = true;
        realtimeSocket?.close();
        render();
      }
    }
  }, 100);
}

async function connectRealtime() {
  if (
    realtimeStopped ||
    realtimeConnecting ||
    !initData ||
    typeof WebSocket === "undefined" ||
    realtimeSocket?.readyState === WebSocket.CONNECTING ||
    realtimeSocket?.readyState === WebSocket.OPEN
  ) {
    return;
  }
  realtimeConnecting = true;
  try {
    const { ticket, telegram_id: telegramId } = await api(
      "/api/me/realtime-ticket",
      { method: "POST", body: "{}" },
    );
    const socketUrl = new URL("/api/me/realtime", window.location.href);
    socketUrl.protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    socketUrl.searchParams.set("ticket", ticket);
    socketUrl.searchParams.set("telegram_id", String(telegramId));
    const socket = new WebSocket(socketUrl);
    realtimeSocket = socket;
    socket.addEventListener("open", () => {
      realtimeReconnectAttempts = 0;
      setRealtimeStatus(true);
      realtimeHeartbeatTimer = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) {
          try {
            socket.send('{"type":"ping"}');
          } catch (error) {
            console.error("Mini App realtime heartbeat failed", error);
            socket.close();
          }
        }
      }, 25_000);
    });
    socket.addEventListener("message", event => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch (error) {
        console.error("Invalid Mini App realtime message", error);
        return;
      }
      if (message.type === "refresh") refreshFromRealtime();
    });
    socket.addEventListener("close", () => {
      if (realtimeHeartbeatTimer !== null) {
        window.clearInterval(realtimeHeartbeatTimer);
        realtimeHeartbeatTimer = null;
      }
      if (realtimeSocket === socket) realtimeSocket = null;
      setRealtimeStatus(false);
      scheduleRealtimeReconnect();
    });
    socket.addEventListener("error", () => socket.close());
  } catch (error) {
    console.error("Mini App realtime connection failed", error);
    setRealtimeStatus(false);
    if (error.status === 403) {
      loadError = error.message;
      realtimeStopped = true;
      render();
    } else {
      scheduleRealtimeReconnect();
    }
  } finally {
    realtimeConnecting = false;
  }
}

navItems.forEach(item => {
  item.addEventListener("click", () => goTo(item.dataset.tab));
});

document.getElementById("headerBalance")?.addEventListener("click", () => goTo("topup"));
document.getElementById("webSignOut")?.addEventListener("click", () => {
  try {
    window.localStorage.removeItem(WEB_SESSION_KEY);
  } catch {
    notice = "Sessiyani tozalab bo‘lmadi. Brauzer sozlamalarini tekshiring.";
    render();
    return;
  }
  webSession = "";
  initData = "";
  window.location.reload();
});

async function start() {
  const ticket = new URLSearchParams(window.location.hash.slice(1)).get("telegram_ticket");
  if (ticket) {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    try {
      const result = await webAuthRequest("/api/auth/telegram/exchange", { ticket });
      await finishWebLogin(result.init_data);
      return;
    } catch (error) {
      webLoginError = error.message;
    }
  }
  for (let attempt = 0; attempt < 10 && !initData; attempt += 1) {
    await new Promise(resolve => setTimeout(resolve, 50));
    initData = readInitData();
  }
  if (!initData) {
    setRealtimeStatus(false);
    render();
    return;
  }
  if (spinnerTicket) activeTab = "spinner";
  try {
    await loadData();
    if (globalSubscriptions.some(channel => channel.subscription_type === "required")) {
      await checkSubscriptions(false);
    }
    setRealtimeStatus(false);
    void connectRealtime();
  } catch (error) {
    loadError = error.message;
    setRealtimeStatus(false);
  }
  render();
}

document.addEventListener("visibilitychange", () => {
  if (
    !realtimeStopped &&
    document.visibilityState === "visible" &&
    typeof WebSocket !== "undefined" &&
    (!realtimeSocket || realtimeSocket.readyState > WebSocket.OPEN)
  ) {
    if (realtimeReconnectTimer !== null) {
      window.clearTimeout(realtimeReconnectTimer);
      realtimeReconnectTimer = null;
    }
    void connectRealtime();
  }
});

window.addEventListener("pagehide", () => {
  realtimeStopped = true;
  if (realtimeReconnectTimer !== null) window.clearTimeout(realtimeReconnectTimer);
  if (realtimeHeartbeatTimer !== null) window.clearInterval(realtimeHeartbeatTimer);
  realtimeSocket?.close();
});

window.addEventListener("pageshow", () => {
  realtimeStopped = false;
  void connectRealtime();
});

start();
