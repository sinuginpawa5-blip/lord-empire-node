const TelegramBot = require('node-telegram-bot-api');
const http = require('http');
const sqlite3 = require('sqlite3').verbose();

// --- ФЕЙКОВЫЙ СЕРВЕР ДЛЯ RENDER ---
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is running!\n');
});
const PORT = process.env.PORT || 8080;
server.listen(PORT, () => console.log(`Server is running on port ${PORT}`));

// --- ТВОЙ ИСПРАВЛЕННЫЙ ТОКЕН ---
const TOKEN = '9234885623:AAEvLxYbgMQ3ZBTNOkSaXWDMSRFMHbbJdGc';
const bot = new TelegramBot(TOKEN, { polling: true });

// --- БАЗА ДАННЫХ ---
const db = new sqlite3.Database('./empire.db');
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, name TEXT, avatar TEXT, location TEXT,
    wood REAL DEFAULT 500, stone REAL DEFAULT 500, food REAL DEFAULT 500, gold REAL DEFAULT 100,
    population INTEGER DEFAULT 10, houses INTEGER DEFAULT 0, farms INTEGER DEFAULT 0, mines INTEGER DEFAULT 0,
    last_update INTEGER, clan_id INTEGER DEFAULT 0
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS clans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, leader_id INTEGER
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS market (
    id INTEGER PRIMARY KEY AUTOINCREMENT, seller_id INTEGER, item TEXT, amount REAL, price REAL
  )`);
});

// --- КАРТИНКИ ДЛЯ ИГРЫ ---
const IMG = {
  main: 'https://img.icons8.com/color/512/castle.png',
  profile: 'https://img.icons8.com/color/512/lord.png',
  build: 'https://img.icons8.com/color/512/construction.png',
  market: 'https://img.icons8.com/color/512/shop.png',
  clan: 'https://img.icons8.com/color/512/shield.png',
  chat: 'https://img.icons8.com/color/512/chat.png',
  avatars: [
    'https://img.icons8.com/color/512/knight.png',
    'https://img.icons8.com/color/512/wizard.png',
    'https://img.icons8.com/color/512/archer.png',
    'https://img.icons8.com/color/512/king.png'
  ]
};

// Переменные для чата и ввода
const activeChats = new Set();
const userStates = {};

// --- ПАССИВНЫЙ ДОХОД (КАЖДЫЕ 10 СЕКУНД) ---
setInterval(() => {
  const now = Date.now();
  db.all("SELECT * FROM users", [], (err, rows) => {
    if (!rows) return;
    rows.forEach(u => {
      const passed = (now - u.last_update) / 1000;
      if (passed >= 10) {
        const cycles = Math.floor(passed / 10);
        db.run("UPDATE users SET gold = gold + ?, food = food + ?, stone = stone + ?, last_update = ? WHERE id = ?",
               [(2 + u.houses * 10) * cycles, (5 + u.farms * 5) * cycles, (5 + u.mines * 5) * cycles, now, u.id]);
      }
    });
  });
}, 10000);

// --- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ДЛЯ МЕНЮ ---
function getMainMenuText(u, clanName) {
  return `🏰 <b>Владение Лорда ${u.name}</b>\n` +
         `➖➖➖➖➖➖➖➖➖➖\n` +
         `👥 Население: ${u.population} чел.\n` +
         `🪵 Дерево: ${Math.floor(u.wood)} | 🪨 Камень: ${Math.floor(u.stone)}\n` +
         `🌾 Еда: ${Math.floor(u.food)} | 💰 Золото: ${Math.floor(u.gold)}\n` +
         `🛡️ Клан: ${clanName || 'Нет'}\n` +
         `➖➖➖➖➖➖➖➖➖➖\n` +
         `<i>Используй кнопки ниже для управления.</i>`;
}

function getMainMenuKeyboard() {// --- РЕГИСТРАЦИЯ И СТАРТ ---
bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  db.get("SELECT * FROM users WHERE id=?", [chatId], (err, user) => {
    if (!user) {
      // Новый игрок — просим выбрать аватарку
      bot.sendPhoto(chatId, IMG.main, {
        caption: `👑 <b>Добро пожаловать в Эпоху Лордов!</b>\n\nВы изгнаны из столицы. Вам предстоит основать новое государство.\n\nВыберите свой герб (аватарку):`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: "🛡️ Рыцарь", callback_data: "avatar_0" }],
            [{ text: "🧙‍♂️ Маг", callback_data: "avatar_1" }],
            [{ text: "🏹 Лучник", callback_data: "avatar_2" }],
            [{ text: "👑 Король", callback_data: "avatar_3" }]
          ]
        }
      });
    } else {
      // Старый игрок — показываем меню
      db.get("SELECT name FROM clans WHERE id=?", [user.clan_id], (err, clan) => {
        bot.sendPhoto(chatId, IMG.main, {
          caption: getMainMenuText(user, clan ? clan.name : null),
          parse_mode: 'HTML',
          reply_markup: getMainMenuKeyboard()
        });
      });
    }
  });
});

// --- ОБРАБОТКА ВЫБОРА АВАТАРКИ И ЛОКАЦИИ ---
bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;
  
  // Если это не наши кнопки — пропускаем
  if (!data.startsWith("avatar_") && !data.startsWith("loc_") && data !== "menu_main" && data !== "menu_profile") return;

  if (data.startsWith("avatar_")) {
    const avatarIndex = parseInt(data.split("_")[1]);
    const avatarUrl = IMG.avatars[avatarIndex];
    const playerName = query.from.first_name || "Лорд";

    db.run("INSERT INTO users (id, name, avatar, last_update) VALUES (?, ?, ?, ?)", 
           [chatId, playerName, avatarUrl, Date.now()], (err) => {
      if (err) console.log(err);
      bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
      bot.sendPhoto(chatId, IMG.main, {
        caption: `👑 <b>Добро пожаловать, Лорд ${playerName}!</b>\n\nГде вы заложите свой первый город?`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: "🌲 Лес (Дерево)", callback_data: "loc_wood" }],
            [{ text: "⛰️ Горы (Камень)", callback_data: "loc_stone" }],
            [{ text: "🌾 Равнина (Еда)", callback_data: "loc_food" }]
          ]
        }
      });
    });
  }
  
  else if (data.startsWith("loc_")) {
    const loc = data.split("_")[1];
    let bonus = "";
    if (loc === "wood") { db.run("UPDATE users SET wood = wood + 1000, location = 'Лес' WHERE id = ?", [chatId]); bonus = "🌲 +1000 Дерева"; }
    if (loc === "stone") { db.run("UPDATE users SET stone = stone + 1000, location = 'Горы' WHERE id = ?", [chatId]); bonus = "🪨 +1000 Камня"; }
    if (loc === "food") { db.run("UPDATE users SET food = food + 1000, location = 'Равнина' WHERE id = ?", [chatId]); bonus = "🌾 +1000 Еды"; }
    
    bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
    bot.sendMessage(chatId, `✅ Город основан! Ваш бонус: ${bonus}`, {
      reply_markup: { inline_keyboard: [[{ text: "🏰 Войти в город", callback_data: "menu_main" }]] }
    });
    bot.answerCallbackQuery(query.id);
  }
  
  else if (data === "menu_main") {
    db.get("SELECT * FROM users WHERE id=?", [chatId], (err, user) => {
      db.get("SELECT name FROM clans WHERE id=?", [user.clan_id], (err, clan) => {
        bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
        bot.sendPhoto(chatId, IMG.main, {
          caption: getMainMenuText(user, clan ? clan.name : null),
          parse_mode: 'HTML',
          reply_markup: getMainMenuKeyboard()
        });
        bot.answerCallbackQuery(query.id);
      });
    });
  }

  else if (data === "menu_profile") {
    db.get("SELECT * FROM users WHERE id=?", [chatId], (err, user) => {
      bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
      bot.sendPhoto(chatId, user.avatar, {
        caption: `👤 <b>Профиль Лорда</b>\n\n` +
                 `Имя: ${user.name}\n` +
                 `Родина: ${user.location || 'Не выбрана'}\n` +
                 `Население: ${user.population}\n` +
                 `Зданий: 🏠 ${user.houses} | 🌾 ${user.farms} | ⛏️ ${user.mines}\n\n` +
                 `<i>Совет: Улучшайте здания для роста дохода.</i>`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [[{ text: "🔙 Назад", callback_data: "menu_main" }]] }
      });
      bot.answerCallbackQuery(query.id);
    });
  }
});
  return {
    inline_keyboard: [
      [{ text: "👤 Профиль", callback_data: "menu_profile" }, { text: "🏗️ Строительство", callback_data: "menu_build" }],
      [{ text: "🛒 Рынок", callback_data: "menu_market" }, { text: "🛡️ Кланы", callback_data: "menu_clan" }],
      [{ text: "💬 Мировой чат", callback_data: "menu_chat" }]
    ]
  };
}// --- ЧАСТЬ 3: ИГРОВЫЕ ДЕЙСТВИЯ (КНОПКИ) ---
bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;

  // Если это не наши кнопки — пропускаем
  if (!['menu_build', 'menu_market', 'menu_clan', 'menu_chat', 'chat_exit', 'clan_create'].includes(data) &&
      !data.startsWith('build_') && !data.startsWith('market_')) return;

  // 1. СТРОИТЕЛЬСТВО
  if (data === "menu_build") {
    db.get("SELECT * FROM users WHERE id=?", [chatId], (err, user) => {
      bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
      bot.sendPhoto(chatId, IMG.build, {
        caption: `🏗️ <b>Строительство</b>\n➖➖➖➖➖➖➖➖➖➖\n` +
                 `🏠 Дома: ${user.houses} шт. (100🪵, 50🪨) — Дают золото\n` +
                 `🌾 Фермы: ${user.farms} шт. (150🪵) — Дают еду\n` +
                 `⛏️ Шахты: ${user.mines} шт. (150🪵) — Дают камень\n` +
                 `➖➖➖➖➖➖➖➖➖➖\n`,
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: "🏠 Построить Дом", callback_data: "build_house" }],
            [{ text: "🌾 Построить Ферму", callback_data: "build_farm" }],
            [{ text: "⛏️ Построить Шахту", callback_data: "build_mine" }],
            [{ text: "🔙 Назад", callback_data: "menu_main" }]
          ]
        }
      });
      bot.answerCallbackQuery(query.id);
    });
  }
  else if (data.startsWith("build_")) {
    const type = data.split("_")[1];
    db.get("SELECT * FROM users WHERE id=?", [chatId], (err, u) => {
      let success = false;
      let msg = "";
      if (type === "house" && u.wood >= 100 && u.stone >= 50) {
        db.run("UPDATE users SET wood=wood-100, stone=stone-50, houses=houses+1, population=population+5 WHERE id=?", [chatId]);
        success = true; msg = "🏠 Дом построен!";
      } else if (type === "farm" && u.wood >= 150) {
        db.run("UPDATE users SET wood=wood-150, farms=farms+1 WHERE id=?", [chatId]);
        success = true; msg = "🌾 Ферма построена!";
      } else if (type === "mine" && u.wood >= 150) {
        db.run("UPDATE users SET wood=wood-150, mines=mines+1 WHERE id=?", [chatId]);
        success = true; msg = "⛏️ Шахта построена!";
      }

      if (success) {
        bot.answerCallbackQuery(query.id, { text: msg, show_alert: true });
        setTimeout(() => {
          bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
          bot.emit('callback_query', { ...query, data: "menu_build" });
        }, 100);
      } else {
        bot.answerCallbackQuery(query.id, { text: "❌ Недостаточно ресурсов!", show_alert: true });
      }
    });
  }

  // 2. РЫНОК
  else if (data === "menu_market") {
    db.all("SELECT * FROM market", [], (err, rows) => {
      let text = `🛒 <b>Мировой Рынок</b>\n➖➖➖➖➖➖➖➖➖➖\n`;
      let kb = [];
      if (rows && rows.length > 0) {
        rows.forEach(lot => {
          text += `📦 Лот #${lot.id}: ${Math.floor(lot.amount)} ${lot.item} за ${Math.floor(lot.price)} 💰\n`;
          kb.push([{ text: `Купить лот #${lot.id}`, callback_data: `market_buy_${lot.id}` }]);
        });
      } else {
        text += `<i>Рынок пуст. Станьте первым продавцом!</i>\n`;
      }
      kb.push([{ text: "📤 Выставить лот", callback_data: "market_add" }]);
      kb.push([{ text: "🔙 Назад", callback_data: "menu_main" }]);

      bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
      bot.sendPhoto(chatId, IMG.market, { caption: text, parse_mode: 'HTML', reply_markup: { inline_keyboard: kb } });
      bot.answerCallbackQuery(query.id);
    });
  }
  else if (data.startsWith("market_buy_")) {
    const lotId = data.split("_")[2];
    db.get("SELECT * FROM market WHERE id=?", [lotId], (err, lot) => {
      if (!lot) return bot.answerCallbackQuery(query.id, { text: "Лот уже продан!", show_alert: true });
      
      db.get("SELECT * FROM users WHERE id=?", [chatId], (err, buyer) => {
        if (buyer.gold >= lot.price) {
          db.run("UPDATE users SET gold=gold-? WHERE id=?", [lot.price, chatId]);
          db.run("UPDATE users SET " + lot.item + "=" + lot.item + "+? WHERE id=?", [lot.amount, lot.seller_id]);
          db.run("UPDATE users SET gold=gold+? WHERE id=?", [lot.price, lot.seller_id]);
          db.run("DELETE FROM market WHERE id=?", [lotId]);
          bot.answerCallbackQuery(query.id, { text: "✅ Покупка совершена!", show_alert: true });
          setTimeout(() => {
            bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
            bot.emit('callback_query', { ...query, data: "menu_market" });
          }, 100);
        } else {
          bot.answerCallbackQuery(query.id, { text: "❌ Недостаточно золота!", show_alert: true });
        }
      });
    });
  }
  else if (data === "market_add") {
    userStates[chatId] = 'market_item';
    bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
    bot.sendMessage(chatId, "Введите, что хотите продать (напишите ровно одно слово: wood, stone или food):");
    bot.answerCallbackQuery(query.id);
  }

  // 3. КЛАНЫ
  else if (data === "menu_clan") {
    db.get("SELECT * FROM users WHERE id=?", [chatId], (err, user) => {
      if (user.clan_id > 0) {
        db.get("SELECT * FROM clans WHERE id=?", [user.clan_id], (err, clan) => {
          bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
          bot.sendPhoto(chatId, IMG.clan, {
            caption: `🛡️ <b>Ваш Клан: ${clan.name}</b>\n➖➖➖➖➖➖➖➖➖➖\nВы верный вассал этого государства.`,
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: [[{ text: "🔙 Назад", callback_data: "menu_main" }]] }
          });
        });
      } else {
        bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
        bot.sendPhoto(chatId, IMG.clan, {
          caption: `🛡️ <b>Кланы</b>\nВы не состоите в клане. Создайте свой (500 💰).`,
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [{ text: "➕ Создать клан (500 💰)", callback_data: "clan_create" }],
              [{ text: "🔙 Назад", callback_data: "menu_main" }]
            ]
          }
        });
      }
      bot.answerCallbackQuery(query.id);
    });
  }
  else if (data === "clan_create") {
    db.get("SELECT * FROM users WHERE id=?", [chatId], (err, user) => {
      if (user.gold >= 500) {
        db.run("UPDATE users SET gold=gold-500 WHERE id=?", [chatId]);
        db.run("INSERT INTO clans (name, leader_id) VALUES (?, ?)", [`Клан Лорда ${user.name}`, chatId], function(err) {
          const clanId = this.lastID;
          db.run("UPDATE users SET clan_id=? WHERE id=?", [clanId, chatId]);
          bot.answerCallbackQuery(query.id, { text: "✅ Клан создан! Вы Лидер.", show_alert: true });
          setTimeout(() => {
            bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
            bot.emit('callback_query', { ...query, data: "menu_clan" });
          }, 100);
        });
      } else {
        bot.answerCallbackQuery(query.id, { text: "❌ Нужно 500 золота!", show_alert: true });
      }
    });
  }

  // 4. ЧАТ
  else if (data === "menu_chat") {
    activeChats.add(chatId);
    bot.deleteMessage(chatId, query.message.message_id).catch(()=>{});
    bot.sendPhoto(chatId, IMG.chat, {
      caption: `💬 <b>Мировой чат</b>\nВы вошли в общий чат. Просто напишите сообщение, и его увидят все Лорды онлайн.`,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: "🚪 Выйти из чата", callback_data: "chat_exit" }]] }
    });
    bot.answerCallbackQuery(query.id);
  }
  else if (data === "chat_exit") {
    activeChats.delete(chatId);
    bot.answerCallbackQuery(query.id);
    bot.emit('callback_query', { ...query, data: "menu_main" });
  }
});// --- ЧАСТЬ 4: ОБРАБОТКА ТЕКСТА (ЧАТ И РЫНОК) ---
bot.on('message', (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;

  // Игнорируем команды (например, /start), их обрабатывают другие функции
  if (!text || text.startsWith('/')) return;

  // 1. Логика ввода для Рынка (пошагово)
  if (userStates[chatId]) {
    const state = userStates[chatId];

    // Шаг 1: Выбор ресурса
    if (state === 'market_item') {
      const item = text.toLowerCase().trim();
      if (['wood', 'stone', 'food'].includes(item)) {
        userStates[chatId] = { step: 'market_amount', item: item };
        bot.sendMessage(chatId, `Вы продаете: ${item}. Сколько единиц хотите выставить? (Введите число)`);
      } else {
        bot.sendMessage(chatId, "❌ Ошибка! Напишите ровно одно слово: wood, stone или food.");
      }
    } 
    // Шаг 2: Количество
    else if (state.step === 'market_amount') {
      const amount = parseFloat(text);
      if (!isNaN(amount) && amount > 0) {
        userStates[chatId] = { ...state, amount: amount, step: 'market_price' };
        bot.sendMessage(chatId, `Вы продаете ${amount} ${state.item}. За сколько золота хотите это продать? (Введите общую цену)`);
      } else {
        bot.sendMessage(chatId, "❌ Ошибка! Введите нормальное число (например, 100).");
      }
    } 
    // Шаг 3: Цена и создание лота
    else if (state.step === 'market_price') {
      const price = parseFloat(text);
      if (!isNaN(price) && price > 0) {
        db.get("SELECT * FROM users WHERE id=?", [chatId], (err, user) => {
          if (user[state.item] >= state.amount) {
            // Списываем ресурсы у продавца и создаем лот
            db.run(`UPDATE users SET ${state.item} = ${state.item} - ? WHERE id=?`, [state.amount, chatId]);
            db.run("INSERT INTO market (seller_id, item, amount, price) VALUES (?, ?, ?, ?)", [chatId, state.item, state.amount, price]);
            
            bot.sendMessage(chatId, "✅ Лот успешно выставлен на рынок!", {
              reply_markup: { inline_keyboard: [[{ text: "🛒 Перейти на рынок", callback_data: "menu_market" }]] }
            });
            delete userStates[chatId]; // Очищаем состояние
          } else {
            bot.sendMessage(chatId, "❌ У вас недостаточно этого ресурса!");
            delete userStates[chatId];
          }
        });
      } else {
        bot.sendMessage(chatId, "❌ Ошибка! Введите нормальную цену числом.");
      }
    }
    return; // Прерываем выполнение, чтобы сообщение не ушло в чат
  }

  // 2. Логика Мирового Чата
  if (activeChats.has(chatId)) {
    db.get("SELECT name FROM users WHERE id=?", [chatId], (err, user) => {
      const senderName = user ? user.name : "Лорд";
      const chatMessage = `💬 <b>${senderName}:</b> ${text}`;

      // Рассылаем всем, кто сейчас в чате
      activeChats.forEach(id => {
        bot.sendMessage(id, chatMessage, { parse_mode: 'HTML' }).catch(()=>{});
      });
    });
  }
});

console.log("🔥 Сервер империи (FULL VERSION) успешно запущен!");
