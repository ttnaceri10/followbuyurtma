const phrases = [
  ["Asosiy", "Главная", "Home"],
  ["Buyurtmalar", "Заказы", "Orders"],
  ["Buyurtma berish", "Создать заказ", "Create order"],
  ["Buyurtmalar tarixi", "История заказов", "Order history"],
  ["Profil", "Профиль", "Profile"],
  ["UPcoin narxlari", "Цены UPcoin", "UPcoin prices"],
  ["Admin Panel", "Панель администратора", "Admin panel"],
  ["Telegram user", "Пользователь Telegram", "Telegram user"],
  ["Buyurtmalaringizni boshqaring", "Управляйте своими заказами", "Manage your orders"],
  ["Buyurtma holatini kuzating, UPcoin balansingizni tekshiring va yangi buyurtma yarating.", "Отслеживайте заказы, проверяйте баланс UPcoin и создавайте новые.", "Track orders, check your UPcoin balance, and create new orders."],
  ["UPcoin balans", "Баланс UPcoin", "UPcoin balance"],
  ["Faol buyurtma", "Активные заказы", "Active orders"],
  ["Bajarilgan", "Выполнено", "Completed"],
  ["Tadbirlar", "События", "Events"],
  ["Konkurslar", "Конкурсы", "Contests"],
  ["O‘yin va testlar", "Игры и викторины", "Games and quizzes"],
  ["Tezkor amallar", "Быстрые действия", "Quick actions"],
  ["Jami", "Всего", "Total"],
  ["ta buyurtma", "заказов", "orders"],
  ["tasi yakunlangan", "завершено", "completed"],
  ["＋ Buyurtma berish", "＋ Создать заказ", "＋ Create order"],
  ["So‘nggi buyurtmalar", "Последние заказы", "Recent orders"],
  ["Hozircha buyurtmalar yo‘q", "Пока нет заказов", "No orders yet"],
  ["Hozircha faol tadbir yo‘q.", "Пока нет активных событий.", "No active events yet."],
  ["Hozircha tadbir yoki konkurs yo‘q.", "Пока нет событий или конкурсов.", "No events or contests yet."],
  ["Obuna talabi yo‘q", "Подписка не требуется", "No subscription required"],
  ["Majburiy obuna:", "Обязательная подписка:", "Required subscription:"],
  ["Tugash vaqti:", "Время окончания:", "Ends:"],
  ["Boshlanishi:", "Начало:", "Starts:"],
  ["G‘oliblar:", "Победители:", "Winners:"],
  ["qatnashchi", "участников", "participants"],
  ["Konkursda qatnashish", "Участвовать в конкурсе", "Join contest"],
  ["Qatnashyapsiz", "Вы участвуете", "You joined"],
  ["Konkursda qatnashish", "Участвовать в конкурсе", "Join contest"],
  ["Qatnashchilar soni to‘ldi", "Лимит участников достигнут", "Participant limit reached"],
  ["Tez kunda boshlanadi", "Скоро начнётся", "Starting soon"],
  ["Yakunlangan", "Завершён", "Finished"],
  ["Admin yakunlaydi", "Завершит администратор", "Admin will finish it"],
  ["Tasodifiy tanlangan g‘oliblar", "Победители выбраны случайно", "Randomly selected winners"],
  ["G‘olib aniqlanmadi", "Победитель не определён", "No winner selected"],
  ["Hozircha faol test yo‘q.", "Пока нет активных викторин.", "No active quizzes yet."],
  ["Mukofot olingan", "Награда получена", "Reward claimed"],
  ["Javobni tekshirish", "Проверить ответ", "Check answer"],
  ["Buyurtma raqami bo‘yicha izlash", "Поиск по номеру заказа", "Search by order number"],
  ["Kanal nomi yoki username", "Название канала или username", "Channel name or username"],
  ["Buyurtmalarni qidirish", "Поиск заказов", "Search orders"],
  ["Mening buyurtmalarim", "Мои заказы", "My orders"],
  ["Obuna bo‘lish", "Подписаться", "Subscribe"],
  ["Obuna bo‘ling", "Подпишитесь", "Subscribe"],
  ["Tekshirish", "Проверить", "Verify"],
  ["Kanalga obuna bo‘ling va “Tekshirish”ni bosing. Mukofot tasdiqlangach balansga tushadi.", "Подпишитесь на канал и нажмите «Проверить». Награда поступит после подтверждения.", "Subscribe to the channel and tap “Verify”. The reward is credited after confirmation."],
  ["Faol buyurtmalar topilmadi.", "Активных заказов нет.", "No active orders found."],
  ["Buyurtmalar tarixi hozircha bo‘sh.", "История заказов пока пуста.", "Order history is empty."],
  ["Yangi buyurtma", "Новый заказ", "New order"],
  ["Kanalni tanlang, kerakli obunachilar sonini kiriting va har bir tasdiqlangan obuna uchun mukofotni belgilang.", "Укажите канал, число подписчиков и награду за каждую подтверждённую подписку.", "Enter a channel, subscriber count, and reward per verified subscription."],
  ["Ochiq Telegram kanal havolasi", "Ссылка на открытый Telegram-канал", "Public Telegram channel link"],
  ["Obunachilar soni", "Количество подписчиков", "Number of subscribers"],
  ["Har bir obunachi uchun UPcoin", "UPcoin за каждого подписчика", "UPcoin per subscriber"],
  ["Masalan, 100", "Например, 100", "For example, 100"],
  ["Masalan, 2", "Например, 2", "For example, 2"],
  ["To‘lanadi:", "К оплате:", "Due:"],
  ["Bot tekshiruvi uchun reklama qilinadigan kanalda admin bo‘lishi kerak. Buyurtma @FollowBuyurtmalar kanalida ham e’lon qilinadi.", "Для проверки бот должен быть администратором рекламируемого канала. Заказ также публикуется в @FollowBuyurtmalar.", "The bot must be an admin in the promoted channel to verify subscriptions. The order is also posted in @FollowBuyurtmalar."],
  ["Buyurtma joylanganda UPcoin balansdan yechiladi; haqiqiy obunachiga tasdiqdan keyin mukofot beriladi.", "При размещении заказа UPcoin списываются с баланса; награда начисляется после подтверждения подписки.", "UPcoin are deducted when the order is placed; rewards are credited after subscriptions are verified."],
  ["Buyurtmani yaratish", "Создать заказ", "Create order"],
  ["Foydalanuvchi", "Пользователь", "User"],
  ["Hisobingiz va UPcoin balansingiz haqidagi ma’lumotlar.", "Информация о вашем аккаунте и балансе UPcoin.", "Your account and UPcoin balance information."],
  ["Telegram username", "Имя пользователя Telegram", "Telegram username"],
  ["Telegram ID", "Telegram ID", "Telegram ID"],
  ["Til", "Язык", "Language"],
  ["Ro‘yxatdan o‘tgan", "Дата регистрации", "Registered"],
  ["Tanlanmagan", "Не выбран", "Not selected"],
  ["Til sozlamasi", "Настройка языка", "Language preference"],
  ["Tilni saqlash", "Сохранить язык", "Save language"],
  ["Til saqlandi. Bot keyingi xabarlarda shu tildan foydalanadi.", "Язык сохранён. Бот будет использовать его в следующих сообщениях.", "Language saved. The bot will use it in future messages."],
  ["Promokoddan foydalanish", "Использовать промокод", "Redeem a promo code"],
  ["Promokod", "Промокод", "Promo code"],
  ["Promokodni qo‘llash", "Применить промокод", "Apply promo code"],
  ["Keyingi buyurtmaga", "На следующий заказ", "For your next order"],
  ["chegirma saqlangan.", "сохранена скидка.", "discount is available."],
  ["Promokod sovg‘alari", "Награды по промокодам", "Promo code rewards"],
  ["UPcoin yuborish", "Перевести UPcoin", "Send UPcoin"],
  ["Qabul qiluvchining Telegram ID raqami", "Telegram ID получателя", "Recipient Telegram ID"],
  ["UPcoin miqdori", "Количество UPcoin", "UPcoin amount"],
  ["Do‘st taklif qilish", "Пригласить друга", "Invite a friend"],
  ["Referral kodingiz", "Ваш реферальный код", "Your referral code"],
  ["Taklif qilingan", "Приглашено", "Invited"],
  ["Birinchi buyurtma", "Первый заказ", "First order"],
  ["Takliflardan UPcoin", "UPcoin за приглашения", "UPcoin from invites"],
  ["Siz olgan bonus", "Ваш бонус", "Your bonus"],
  ["Taklif havolasini olish uchun botdagi “Do‘st taklif qilish” tugmasini yoki /referral buyrug‘ini bosing. Referral mukofoti do‘stingiz birinchi buyurtmasini yaratganda beriladi.", "Чтобы получить ссылку, нажмите «Пригласить друга» в боте или отправьте /referral. Награда начисляется, когда друг создаст первый заказ.", "To get your invite link, tap “Invite a friend” in the bot or send /referral. The reward is granted when your friend creates their first order."],
  ["Premium", "Премиум", "Premium"],
  ["kuniga", "в день", "per day"],
  ["Birinchi buyurtmaga", "На первый заказ", "On the first order"],
  ["Stars bilan olish", "Купить за Stars", "Buy with Stars"],
  ["To‘lov turi", "Способ оплаты", "Payment method"],
  ["Kartangizning oxirgi 4 raqami", "Последние 4 цифры карты", "Last 4 digits of your card"],
  ["Izoh yoki qo‘shimcha detal (ixtiyoriy)", "Комментарий или детали (необязательно)", "Note or extra details (optional)"],
  ["To‘lov so‘rovini yuborish", "Отправить запрос на оплату", "Submit payment request"],
  ["Hozircha Premium tarifi mavjud emas.", "Пока нет тарифов Premium.", "No Premium plans available yet."],
  ["Xavfli zona", "Опасная зона", "Danger zone"],
  ["Telegram ID o‘zgartirish", "Изменить Telegram ID", "Change Telegram ID"],
  ["Akkauntni o‘chirish", "Удалить аккаунт", "Delete account"],
  ["Yangi Telegram ID", "Новый Telegram ID", "New Telegram ID"],
  ["UPcoin xarid qilish", "Купить UPcoin", "Buy UPcoin"],
  ["UPcoin yoki to‘lov miqdorini kiriting. Narxlar admin belgilagan tarif asosida hisoblanadi.", "Укажите количество UPcoin или сумму оплаты. Цена рассчитывается по тарифу администратора.", "Enter UPcoin or payment amount. Prices use the rate set by the administrator."],
  ["Admin narxni sozlamagan", "Администратор не настроил цену", "Price not configured by admin"],
  ["UPcoin miqdori", "Количество UPcoin", "UPcoin amount"],
  ["To‘lov miqdori", "Сумма оплаты", "Payment amount"],
  ["To‘lov uchun karta", "Карта для оплаты", "Payment card"],
  ["Kartangiz oxirgi 4 raqami", "Последние 4 цифры карты", "Last 4 digits of your card"],
  ["Izoh yoki qo‘shimcha ma’lumot (ixtiyoriy)", "Комментарий или дополнительная информация (необязательно)", "Note or additional details (optional)"],
  ["So‘rov kutilmoqda", "Запрос ожидает рассмотрения", "Request pending"],
  ["Davom etish", "Продолжить", "Continue"],
  ["Stars", "Stars", "Stars"],
  ["To‘lov usuli", "Способ оплаты", "Payment method"],
  ["So‘nggi 4 raqam", "Последние 4 цифры", "Last 4 digits"],
  ["Yuklanmoqda...", "Загрузка...", "Loading..."],
  ["Hozircha ma’lumot yo‘q.", "Пока нет данных.", "No data yet."],
  ["Profil ma’lumotlari yuklanmoqda...", "Загрузка профиля...", "Loading profile..."],
  ["Mini App’ni Telegram ichidan oching. Shunda profilingiz va buyurtmalaringiz xavfsiz yuklanadi.", "Откройте Mini App в Telegram, чтобы безопасно загрузить профиль и заказы.", "Open the Mini App in Telegram to securely load your profile and orders."],
  ["Majburiy obunalar tasdiqlandi.", "Обязательные подписки подтверждены.", "Required subscriptions confirmed."],
  ["Xizmat uchun majburiy obuna", "Обязательная подписка для сервиса", "Required service subscription"],
  ["Ixtiyoriy obunalar", "Дополнительные подписки", "Optional subscriptions"],
  ["Davom etish uchun quyidagi kanal/guruhlarga obuna bo‘ling:", "Подпишитесь на следующие каналы/группы, чтобы продолжить:", "Subscribe to these channels/groups to continue:"],
  ["Qo‘llab-quvvatlash uchun ixtiyoriy obuna bo‘ling:", "Подпишитесь дополнительно, чтобы поддержать проект:", "Follow these optional channels to support us:"],
  ["A’zolikni tekshirish", "Проверить подписку", "Check subscription"],
  ["Buyurtma raqami bo‘yicha izlash", "Поиск по номеру заказа", "Search by order number"],
  ["Kanal nomi yoki username", "Название канала или username", "Channel name or username"],
  ["Buyurtma raqami bo‘yicha izlash", "Поиск по номеру заказа", "Search by order number"],
  ["Buyurtmani cho'zish (qo'shimcha obunachilar)", "Продлить заказ (дополнительные подписчики)", "Extend order (additional subscribers)"],
  ["Buyurtmani kengaytirish", "Расширить заказ", "Extend order"],
  ["Chiqib ketish jarimasini yoqish", "Включить штраф за отписку", "Enable unsubscribe penalty"],
  ["Jarima (%)", "Штраф (%)", "Penalty (%)"],
  ["Qaytarilgan UPcoin", "Возвращённые UPcoin", "Returned UPcoin"],
  ["Mening balansimga qaytarish", "Вернуть на мой баланс", "Return to my balance"],
  ["Jarima sozlamalarini saqlash", "Сохранить настройки штрафа", "Save penalty settings"],
  ["Obunalarni qayta tekshirish", "Повторно проверить подписки", "Recheck subscriptions"],
  ["№", "№", "No."],
  ["Obuna vaqti", "Время подписки", "Subscription time"],
  ["Tekshiruv", "Проверка", "Verification"],
  ["Hozircha faol buyurtmalar yo‘q.", "Пока нет активных заказов.", "No active orders yet."],
  ["Jami:", "Всего:", "Total:"],
  ["Bajarilgan:", "Выполнено:", "Completed:"],
  ["Qoldi:", "Осталось:", "Remaining:"],
  ["Har obuna:", "За подписку:", "Per subscription:"],
  ["Telegram kanali rasmi", "Изображение Telegram-канала", "Telegram channel image"],
  ["Kanal havolasi", "Ссылка на канал", "Channel link"],
  ["So‘rov", "Запрос", "Request"],
  ["Tasdiqlash", "Подтвердить", "Approve"],
  ["Rad etish", "Отклонить", "Reject"],
  ["So‘rov kutilmoqda", "Запрос ожидает рассмотрения", "Request pending"],
  ["Foydalanuvchi", "Пользователь", "User"],
  ["Ko‘rsatilmagan", "Не указано", "Not provided"],
  ["Yakunlangan", "Завершён", "Completed"],
  ["Jarayonda", "В процессе", "In progress"],
  ["Kutilmoqda", "Ожидает", "Pending"],
  ["Bekor qilingan", "Отменён", "Cancelled"],
  ["Mukofot olingan", "Награда получена", "Reward claimed"],
  ["Javobni tekshirish", "Проверить ответ", "Check answer"],
  ["Tadbir haqida qo‘shimcha ma’lumot yo‘q.", "Дополнительная информация о событии отсутствует.", "No additional event details."],
  ["Tugashi:", "Окончание:", "Ends:"],
  ["Qatnashchilar bo‘lmagani uchun g‘olib aniqlanmadi", "Победитель не выбран: нет участников", "No winner selected because there were no participants"],
  ["Tugash vaqti:", "Время окончания:", "End time:"],
  ["Maqsad:", "Цель:", "Target:"],
  ["Hozircha faol test yo‘q.", "Пока нет активных викторин.", "No active quizzes yet."],
  ["Premium", "Премиум", "Premium"],
  ["Faol tarif:", "Активный тариф:", "Active plan:"],
  ["gacha", "до", "until"],
  ["Premium to‘lov so‘rovingiz tasdiqlanishi kutilmoqda.", "Ожидается подтверждение вашего платежа за Premium.", "Your Premium payment request is awaiting approval."],
  ["kun", "дней", "days"],
  ["Referral:", "Реферальная программа:", "Referral:"],
  ["sizga", "вам", "you"],
  ["do‘stingizga", "вашему другу", "your friend"],
  ["Mavjud emas", "Недоступно", "Unavailable"],
  ["Xavfli zona", "Опасная зона", "Danger zone"],
  ["Yangi Telegram akkaunt botda /start bosgan bo‘lishi kerak. Tasdiqlash havolasi o‘rniga yangi akkauntdan botga yuboriladigan bir martalik buyruq beriladi.", "Новый аккаунт Telegram должен запустить бота командой /start. Вместо ссылки вы получите одноразовую команду для отправки боту.", "The new Telegram account must start the bot with /start. You will receive a one-time command to send from that account."],
  ["Profil ma’lumotlari o‘chiriladi; buyurtma va moliyaviy tarix saqlanadi. Bu amalni ortga qaytarib bo‘lmaydi.", "Данные профиля будут удалены, история заказов и платежей сохранится. Это действие нельзя отменить.", "Profile data will be deleted, but order and payment history will remain. This action cannot be undone."],
  ["Buyurtma va moliyaviy tarix saqlanadi.", "История заказов и платежей сохранится.", "Order and payment history will remain."],
  ["Narxlar admin belgilagan tarif asosida hisoblanadi.", "Цена рассчитывается по тарифу администратора.", "Prices use the rate set by the administrator."],
  ["UZS · karta", "UZS · карта", "UZS · card"],
  ["USD · karta", "USD · карта", "USD · card"],
  ["Sizda", "У вас", "You have"],
  ["bo‘yicha to‘lov so‘rovi kutilyapti.", "ожидает платёжный запрос.", "payment request is pending."],
  ["Admin tasdiqlashi yoki rad etishigacha yangisini yubora olmaysiz.", "Нельзя отправить новый запрос, пока администратор не одобрит или не отклонит текущий.", "You cannot submit another request until an admin approves or rejects it."],
  ["To‘lov amalga oshmadi. Qayta urinib ko‘ring.", "Платёж не выполнен. Попробуйте ещё раз.", "Payment failed. Please try again."],
  ["To‘lov bajarildi. Balans yangilanmoqda.", "Платёж выполнен. Баланс обновляется.", "Payment complete. Updating your balance."],
  ["To‘lov miqdori tarifga mos, musbat qiymat bo‘lishi kerak.", "Сумма платежа должна соответствовать тарифу и быть положительной.", "Payment amount must match the rate and be positive."],
  ["Telegram Stars to‘lovini Mini App ichida ochib bo‘lmadi.", "Не удалось открыть оплату Telegram Stars в Mini App.", "Could not open Telegram Stars checkout in the Mini App."],
  ["UPcoin va to‘lov miqdori tarifga mos, musbat qiymat bo‘lishi kerak.", "Количество UPcoin и сумма платежа должны соответствовать тарифу и быть положительными.", "UPcoin and payment amount must match the rate and be positive."],
  ["Buyurtma yaratildi.", "Заказ создан.", "Order created."],
  ["Buyurtma yaratilmadi. Balansni va kanal ochiqligini tekshiring; bot kanalda admin bo‘lsin.", "Заказ не создан. Проверьте баланс и доступность канала; бот должен быть администратором.", "Order was not created. Check your balance and channel access; the bot must be an admin."],
  ["Musbat butun sonlarni kiriting.", "Введите положительные целые числа.", "Enter positive whole numbers."],
  ["Obuna tasdiqlandi:", "Подписка подтверждена:", "Subscription verified:"],
  ["UPcoin balansingizga qo‘shildi.", "UPcoin зачислены на ваш баланс.", "UPcoin were added to your balance."],
  ["Siz bu Kanalga Allaqachon Obuna bo‘lgansiz!", "Вы уже подписаны на этот канал!", "You have already subscribed to this channel!"],
  ["Profil ma’lumotlari yuklanmoqda...", "Загрузка профиля...", "Loading profile..."],
  ["Admin Paneliga kirish", "Открыть панель администратора", "Open admin panel"],
  ["Buyurtmalar va platforma ko‘rsatkichlarini boshqarish", "Управление заказами и статистикой платформы", "Manage orders and platform metrics"],
  ["O‘zbekcha", "Узбекский", "Uzbek"],
  ["Русский", "Русский", "Russian"],
  ["English", "English", "English"],
];

const phrasesByLength = [...phrases].sort((left, right) => right[0].length - left[0].length);

function replacePhrase(text, phrase, replacement) {
  const escapedPhrase = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const leftBoundary = /^[\p{L}\p{N}_]/u.test(phrase) ? "(?<![\\p{L}\\p{N}_])" : "";
  const rightBoundary = /[\p{L}\p{N}_]$/u.test(phrase) ? "(?![\\p{L}\\p{N}_])" : "";
  return text.replace(new RegExp(`${leftBoundary}${escapedPhrase}${rightBoundary}`, "gu"), replacement);
}

export function translateText(value, language = "uz") {
  const normalizedLanguage = language === "ru" ? "rus" : language === "en" ? "eng" : language;
  let source = value;
  for (const [uzbek, russian, english] of phrasesByLength) {
    source = replacePhrase(source, russian, uzbek);
    source = replacePhrase(source, english, uzbek);
  }
  if (normalizedLanguage === "uz") return source;
  let result = source;
  for (const [uzbek, russian, english] of phrasesByLength) {
    result = replacePhrase(result, uzbek, normalizedLanguage === "rus" ? russian : english);
  }
  return result;
}

function translateTextNode(node, language) {
  const original = node.nodeValue || "";
  const trimmed = original.trim();
  if (!trimmed) return;
  const translated = translateText(trimmed, language);
  if (translated !== trimmed) {
    const leading = original.match(/^\s*/)?.[0] || "";
    const trailing = original.match(/\s*$/)?.[0] || "";
    node.nodeValue = `${leading}${translated}${trailing}`;
  }
}

export function translatePage(root, language = "uz") {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) translateTextNode(node, language);

  root.querySelectorAll?.("[placeholder], [aria-label], [title]").forEach(element => {
    for (const attribute of ["placeholder", "aria-label", "title"]) {
      const value = element.getAttribute(attribute);
      if (value) element.setAttribute(attribute, translateText(value, language));
    }
  });
}
