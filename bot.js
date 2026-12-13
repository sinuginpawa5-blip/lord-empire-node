const TelegramBot = require('node-telegram-bot-api');
const http = require('http');

// Фейковый сервер для Render, чтобы он не выключал бота
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is running!\n');
});
const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});

// ТВОЙ НОВЫЙ ТОКЕН
const TOKEN = '9234885623:AAEvLxYbgMQ3ZBTNOkSaXWDMSRFMHbbJdGc';
const bot = new TelegramBot(TOKEN, { polling: true });

const players = {};
const chatUsers = new Set();

function getPlayer(id, name) {
  if (!players[id]) {
    players[id] = {
      name: name, location: null,
      wood: 500, stone: 500, food: 500, gold: 100,
      population: 10, houses: 0, farms: 0, mines: 0,
      lastUpdate: Date.now()
    };
  }
  return players[id];
}

// Пассивный доход каждые 10 секунд
setInterval(() => {
  const now = Date.now();
  for (const id in players) {
    const p = players[id];
    const passed = (now - p.lastUpdate) / 1000;
    if (passed >= 10) {
      const cycles = Math.floor(passed / 10);
      p.gold += (2 + p.houses * 10) * cycles;
      p.food += (5 + p.farms * 5) * cycles;
      p.stone += (5 + p.mines * 5) * cycles;
      p.lastUpdate = now;
    }
  }
}, 1000);

function getMainMenu(chatId, p, edit = false) {
  let clanStatus = p.clan ? p.clan : "Нет";
  const text = `🏰 <b>Владение Лорда ${p.name}</b>\n➖➖➖➖➖➖➖➖➖➖\n👥 Население: ${p.population} чел.\n🪵 Дерево: ${Math.floor(p.wood)} | 🪨 Камень: ${Math.floor(p.stone)}\n🌾 Еда: ${Math.floor(p.food)} | 💰 Золото: ${Math.floor(p.gold)}\n🛡️ Клан: ${clanStatus}\n➖➖➖➖➖➖➖➖➖➖`;
  
  const keyboard = {
    inline_keyboard: [
      [{ text: "🏗️ Строительство", callback_data: "menu_build" }],
      [{ text: "💬 Мировой чат", callback_data: "menu_chat" }, { text: "🛡️ Кланы", callback_data: "menu_clan" }],
      [{ text: "🔄 Обновить", callback_data: "menu_main" }]
    ]
  };

  if (edit) {
    bot.editMessageText(text, { chat_id: chatId, message_id: p.msgId, parse_mode: 'HTML', reply_markup: keyboard }).catch(()=>{});
  } else {
    bot.sendMessage(chatId, text, { parse_mode: 'HTML', reply_markup: keyboard }).then(msg => {
      p.msgId = msg.message_id;
    });
  }
}

bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  const p = getPlayer(chatId, msg.from.first_name || "Лорд");

  if (!p.location) {
    const text = `👑 <b>Добро пожаловать, Лорд ${p.name}!</b>\n\nГде вы заложите свой первый город?`;
    const keyboard = {
      inline_keyboard: [
        [{ text: "🌲 Лес (Дерево)", callback_data: "loc_wood" }],
        [{ text: "⛰️ Горы (Камень)", callback_data: "loc_stone" }],
        [{ text: "🌾 Равнина (Еда)", callback_data: "loc_food" }]
      ]
    };
    bot.sendMessage(chatId, text, { parse_mode: 'HTML', reply_markup: keyboard });
  } else {
    getMainMenu(chatId, p);
  }
});

bot.on('callback_query', (query) => {
  const chatId = query.message.chat.id;
  const msgId = query.message.message_id;
  const data = query.data;
  const p = getPlayer(chatId, query.from.first_name || "Лорд");
  p.msgId = msgId;

  if (data.startsWith("loc_")) {
    const loc = data.split("_")[1];
    p.location = loc;
    if (loc === "wood") p.wood += 1000;
    if (loc === "stone") p.stone += 1000;
    if (loc === "food") p.food += 1000;
    bot.answerCallbackQuery(query.id, { text: "✅ Город основан!" });
    getMainMenu(chatId, p, true);
  } 
  else if (data === "menu_main") {
    bot.answerCallbackQuery(query.id);
    getMainMenu(chatId, p, true);
  }
  else if (data === "menu_build") {
    const text = `🏗️ <b>Строительство</b>\n➖➖➖➖➖➖➖➖➖➖\n🏠 Дома: ${p.houses} шт. (100🪵, 50🪨)\n🌾 Фермы: ${p.farms} шт. (150🪵)\n⛏️ Шахты: ${p.mines} шт. (150🪵)`;
    const keyboard = {
      inline_keyboard: [
        [{ text: "🏠 Дом", callback_data: "build_house" }],
        [{ text: "🌾 Ферма", callback_data: "build_farm" }],
        [{ text: "⛏️ Шахта", callback_data: "build_mine" }],
        [{ text: "🔙 Назад", callback_data: "menu_main" }]
      ]
    };
    bot.editMessageText(text, { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', reply_markup: keyboard }).catch(()=>{});
    bot.answerCallbackQuery(query.id);
  }
  else if (data.startsWith("build_")) {
    const type = data.split("_")[1];
    let success = false;

    if (type === "house" && p.wood >= 100 && p.stone >= 50) { p.wood -= 100; p.stone -= 50; p.houses++; p.population += 5; success = true; }
    else if (type === "farm" && p.wood >= 150) { p.wood -= 150; p.farms++; success = true; }
    else if (type === "mine" && p.wood >= 150) { p.wood -= 150; p.mines++; success = true; }

    if (success) {
      bot.answerCallbackQuery(query.id, { text: "✅ Построено!" });
      const text = `🏗️ <b>Строительство</b>\n➖➖➖➖➖➖➖➖➖➖\n🏠 Дома: ${p.houses} шт. (100🪵, 50🪨)\n🌾 Фермы: ${p.farms} шт. (150🪵)\n⛏️ Шахты: ${p.mines} шт. (150🪵)`;
      bot.editMessageText(text, { chat_id: chatId, message_id: msgId, parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: "🔙 Назад", callback_data: "menu_main" }]] } }).catch(()=>{});
    } else {
      bot.answerCallbackQuery(query.id, { text: "❌ Мало ресурсов!", show_alert: true });
    }
  }
  else if (data === "menu_chat") {
    chatUsers.add(chatId);
    bot.editMessageText(`💬 <b>Мировой чат</b>\nНапиши сообщение, его увидят все Лорды!`, {
      chat_id: chatId, message_id: msgId, parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: "🚪 Выйти", callback_data: "chat_exit" }]] }
    }).catch(()=>{});
    bot.answerCallbackQuery(query.id);
  }
  else if (data === "chat_exit") {
    chatUsers.delete(chatId);
    getMainMenu(chatId, p, true);
    bot.answerCallbackQuery(query.id);
  }
  else if (data === "menu_clan") {
    bot.answerCallbackQuery(query.id, { text: "Кланы появятся в следующем обновлении!", show_alert: true });
  }
});

bot.on('message', (msg) => {
  const chatId = msg.chat.id;
  if (chatUsers.has(chatId) && msg.text && !msg.text.startsWith('/')) {
    const p = getPlayer(chatId, msg.from.first_name || "Лорд");
    const text = `💬 <b>${p.name}:</b> ${msg.text}`;
    chatUsers.forEach(id => {
      if (id !== chatId) bot.sendMessage(id, text, { parse_mode: 'HTML' }).catch(()=>{});
    });
    bot.sendMessage(chatId, text, { parse_mode: 'HTML' });
  }
});

console.log("Сервер империи запущен!");
