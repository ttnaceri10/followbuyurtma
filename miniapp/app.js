const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();
if (tg?.themeParams?.bg_color) document.body.style.background = tg.themeParams.bg_color;

const initData = tg?.initData || "";
let allOrders = [];

async function api(path) {
  const response = await fetch(path, {
    headers: { "X-Telegram-Init-Data": initData }
  });
  if (!response.ok) throw new Error((await response.json()).detail || "Xatolik");
  return response.json();
}

function formatTashkent(value) {
  if (!value) return "Noma'lum";
  return new Intl.DateTimeFormat("uz-UZ", {
    timeZone: "Asia/Tashkent",
    dateStyle: "medium",
    timeStyle: "medium"
  }).format(new Date(value));
}

function renderSummary() {
  const total = allOrders.length;
  const completed = allOrders.filter(order => order.status === "completed").length;
  const progress = allOrders.reduce((sum, order) => sum + Number(order.completed_subscribers || 0), 0);
  document.getElementById("summary").innerHTML = `
    <div class="metric"><strong>${total}</strong><span>Buyurtmalar</span></div>
    <div class="metric"><strong>${completed}</strong><span>Yakunlangan</span></div>
    <div class="metric"><strong>${progress}</strong><span>Bajarilganlar</span></div>
  `;
}

function renderOrders(filter = "") {
  const container = document.getElementById("orders");
  const needle = filter.trim().toLowerCase();
  const visible = allOrders.filter(order =>
    `${order.public_id} ${order.status}`.toLowerCase().includes(needle)
  );
  if (!visible.length) {
    container.innerHTML = `<div class="empty">Buyurtma topilmadi</div>`;
    return;
  }
  container.innerHTML = visible.map(order => `
    <article class="order" data-order-id="${order.id}">
      <button class="order-head" type="button">
        <div class="order-title">
          <strong>${order.public_id}</strong>
          <span>${order.status}</span>
        </div>
        <div class="progress"><i style="width:${order.percentage}%"></i></div>
        <div class="order-meta">
          <span>Jami: ${order.total_subscribers}</span>
          <span>Bajarilgan: ${order.completed_subscribers}</span>
          <span>Qoldi: ${order.remaining_subscribers}</span>
          <span>${order.percentage}%</span>
        </div>
      </button>
      <div class="table-wrap">
        <table>
          <thead><tr><th>№</th><th>Telegram Name</th><th>Telegram ID</th><th>Time</th><th>Verified</th></tr></thead>
          <tbody><tr><td colspan="5">Yuklanmoqda...</td></tr></tbody>
        </table>
      </div>
    </article>
  `).join("");

  container.queryState = "ok";
  document.querySelectorAll(".order-head").forEach(button => {
    button.addEventListener("click", async () => {
      const order = button.closest(".order");
      order.classList.toggle("open");
      if (order.dataset.loaded) return;
      try {
        const data = await api(`/api/me/orders/${order.dataset.orderId}`);
        const rows = data.subscribers.map((subscriber, index) => `
          <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(subscriber.telegram_name)}</td>
            <td>${subscriber.telegram_id ?? "Tasdiqlanmagan"}</td>
            <td>${formatTashkent(subscriber.joined_at)}</td>
            <td>${formatTashkent(subscriber.verified_at)}</td>
          </tr>
        `).join("");
        order.querySelector("tbody").innerHTML = rows ||
          `<tr><td colspan="5" class="empty">Obunachilar yo‘q</td></tr>`;
        order.dataset.loaded = "1";
      } catch (error) {
        order.querySelector("tbody").innerHTML =
          `<tr><td colspan="5" class="error">${escapeHtml(error.message)}</td></tr>`;
      }
    });
  });
}

function escapeHtml(value) {
  const div = document.createElement("div");
  div.textContent = value ?? "";
  return div.innerHTML;
}

document.getElementById("search").addEventListener("input", event => renderOrders(event.target.value));

async function load() {
  try {
    const data = await api("/api/me/orders");
    allOrders = data.orders;
    renderSummary();
    renderOrders();
  } catch (error) {
    document.getElementById("orders").innerHTML =
      `<div class="empty error">${escapeHtml(error.message)}</div>`;
  }
  document.getElementById("statusDot").title = "Backend ulandi";
}
load();
