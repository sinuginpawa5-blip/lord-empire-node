const TelegramBot = require('node-telegram-bot-api');
const http = require('http');
const mongoose = require('mongoose');

// --- НАСТРОЙКИ ---
const TOKEN = '9234885623:AAEvLxYbgMQ3ZBTNOkSaXWDMSRFMHbbJdGc';
// ТВОЙ КЛЮЧ MONGODB
const MONGO_URI = 'mongodb+srv://sinuginpawa5_db_user:pawa007@cluster0.ssa8mlc.mongodb.net/lord_empire?retryWrites=true&w=majority';

// --- ФЕЙКОВЫЙ СЕРВЕР ДЛЯ RENDER ---
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Bot is running!\n');
});
server.listen(process.env.PORT || 8080, () => console.log('Server is running'));

// --- ПОДКЛЮЧЕНИЕ К БАЗЕ ДАННЫХ ---
mongoose.connect(MONGO_URI)
  .then(() => console.log('✅ Успешно подключено к MongoDB Atlas!'))
  .catch(err => console.error('❌ Ошибка подключения к MongoDB:', err.message));

// --- МОДЕЛИ ДАННЫХ ---
const userSchema = new mongoose.Schema({
  _id: Number, name: String, avatar: String, location: String,
  wood: { type: Number, default: 500 }, stone: { type: Number, default: 500 }, food: { type: Number, default: 500 }, gold: { type: Number, default: 100 },
  population: { type: Number, default: 10 }, houses: { type: Number, default: 0 }, farms: { type: Number, default: 0 }, mines: { type: Number, default: 0 },
  last_update: { type: Number, default: Date.now }, clan_id: { type: mongoose.Schema.Types.ObjectId, default: null }
});
const User = mongoose.model('User', userSchema);

const clanSchema = new mongoose.Schema({ name: String, leader_id: Number });
const Clan = mongoose.model('Clan', clanSchema);

const marketSchema = new mongoose.Schema({ seller_id: Number, item: String, amount: Number, price: Number });
const Market = mongoose.model('Market', marketSchema);

// --- ИГРОВАЯ ЛОГИКА ---
const bot = new TelegramBot(TOKEN, { polling: true });
const activeChats = new Set();
const userStates = {};

process.on('uncaughtException', (err) => console.log('Ошибка (бот продолжает работать):', err.message));
bot.on('polling_error', (error) => console.log('Ошибка Telegram API:', error.code));

// Пассивный доход
setInterval(async () => {
  try {
    const now = Date.now();
    const users = await User.find({});
    for (let u of users) {
      const passed = (now - u.last_update) / 1000;
      if (passed >= 10) {
        const cycles = Math.floor(passed / 10);
        u.gold += (2 + u.houses * 10) * cycles;
        u.food += (5 + u.farms * 5) * cycles;
        u.stone += (5 + u.mines * 5) * cycles;
        u.last_update = now;
        await u.save();
      }
    }
  } catch (e) { console.log("Ошибка дохода:", e.message); }
}, 15000);

// --- МЕНЮ ---
function getMainMenu(u, clanName) {
  const text = `🏰 <b>Владение Лорда ${u.name}</b>\n➖➖➖➖➖➖➖➖➖➖\n👥 Население: ${u.population}\n🪵 Дерево: ${Math.floor(u.wood)} | 🪨 Камень: ${Math.floor(u.stone)}\n🌾 Еда: ${Math.floor(u.food)} | 💰 Золото: ${Math.floor(u.gold)}\n🛡️ Клан: ${clanName || 'Нет'}\n➖➖➖➖➖➖➖➖➖➖`;
  return {
    caption: text, parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [
      [{ text: "👤 Профиль", callback_data: "menu_profile" }, { text: "🏗️ Строительство", callback_data: "menu_build" }],
      [{ text: "🛒 Рынок", callback_data: "menu_market" }, { text: "🛡️ Кланы", callback_data: "menu_clan" }],
      [{ text: "💬 Чат", callback_data: "menu_chat" }]
    ]}
  };
}

// --- СТАРТ ---
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  try {
    let user = await User.findById(chatId);
    if (!user) {
      bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/castle.png', {
        caption: `👑 <b>Добро пожаловать в Эпоху Лордов!</b>\nВыберите свой герб:`,
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [
          [{ text: "🛡️ Рыцарь", callback_data: "avatar_0" }, { text: "🧙‍♂️ Маг", callback_data: "avatar_1" }],
          [{ text: "🏹 Лучник", callback_data: "avatar_2" }, { text: "👑 Король", callback_data: "avatar_3" }]
        ]}
      });
    } else {
      let clan = user.clan_id ? await Clan.findById(user.clan_id) : null;
      bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/castle.png', getMainMenu(user, clan ? clan.name : null));
    }
  } catch (e) { console.log("Ошибка при старте:", e.message); }
});

// --- ОБРАБОТКА КНОПОК ---
bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const msgId = query.message.message_id;
  const data = query.data;

  try {
    if (data.startsWith("avatar_")) {
      const avatarUrl = ['https://img.icons8.com/color/512/knight.png', 'https://img.icons8.com/color/512/wizard.png', 'https://img.icons8.com/color/512/archer.png', 'https://img.icons8.com/color/512/king.png'][parseInt(data.split("_")[1])];
      await User.create({ _id: chatId, name: query.from.first_name, avatar: avatarUrl });
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendMessage(chatId, "Выберите локацию для города:", {
        reply_markup: { inline_keyboard: [[{ text: "🌲 Лес", callback_data: "loc_wood" }], [{ text: "⛰️ Горы", callback_data: "loc_stone" }], [{ text: "🌾 Равнина", callback_data: "loc_food" }]] }
      });
      return;
    }

    if (data.startsWith("loc_")) {
      const loc = data.split("_")[1];
      await User.findByIdAndUpdate(chatId, { $inc: { [loc]: 1000 }, location: loc });
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendMessage(chatId, "✅ Город основан! Напишите /start чтобы войти.", {
        reply_markup: { inline_keyboard: [[{ text: "🏰 Войти", callback_data: "menu_main" }]] }
      });
      return;
    }

    const user = await User.findById(chatId);
    if (!user) {
      return bot.answerCallbackQuery(query.id, { text: "⚠️ Профиль не найден. Напишите /start!", show_alert: true });
    }

    if (data === "menu_main") {
      let clan = user.clan_id ? await Clan.findById(user.clan_id) : null;
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/castle.png', getMainMenu(user, clan ? clan.name : null));
    }
    else if (data === "menu_profile") {
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendPhoto(chatId, user.avatar, { caption: `👤 <b>${user.name}</b>\nЛокация: ${user.location || 'Не выбрана'}\nНаселение: ${user.population}`, reply_markup: { inline_keyboard: [[{ text: "🔙 Назад", callback_data: "menu_main" }]] } });
    }
    else if (data === "menu_build") {
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/construction.png', {
        caption: `🏗️ <b>Строительство</b>\n🏠 Дома: ${user.houses} (100🪵, 50🪨)\n🌾 Фермы: ${user.farms} (150🪵)\n⛏️ Шахты: ${user.mines} (150🪵)`,
        reply_markup: { inline_keyboard: [
          [{ text: "🏠 Дом", callback_data: "build_house" }, { text: "🌾 Ферма", callback_data: "build_farm" }],
          [{ text: "⛏️ Шахта", callback_data: "build_mine" }],
          [{ text: "🔙 Назад", callback_data: "menu_main" }]
        ]}
      });
    }
    else if (data.startsWith("build_")) {
      const type = data.split("_")[1];
      let success = false, msg = "";
      if (type === "house" && user.wood >= 100 && user.stone >= 50) { user.wood -= 100; user.stone -= 50; user.houses += 1; user.population += 5; success = true; msg = "Дом построен!"; }
      else if (type === "farm" && user.wood >= 150) { user.wood -= 150; user.farms += 1; success = true; msg = "Ферма построена!"; }
      else if (type === "mine" && user.wood >= 150) { user.wood -= 150; user.mines += 1; success = true; msg = "Шахта построена!"; }
      
      if (success) { await user.save(); bot.answerCallbackQuery(query.id, { text: msg, show_alert: true }); setTimeout(() => bot.emit('callback_query', { ...query, data: "menu_build" }), 100); }
      else bot.answerCallbackQuery(query.id, { text: "❌ Мало ресурсов!", show_alert: true });
    }
    else if (data === "menu_market") {
      const lots = await Market.find({});
      let text = `🛒 <b>Рынок</b>\n`;
      let kb = [];
      if (lots.length > 0) {
        lots.forEach(l => { text += `📦 #${l._id}: ${l.amount} ${l.item} за ${l.price}💰\n`; kb.push([{ text: `Купить #${l._id}`, callback_data: `buy_${l._id}` }]); });
      } else text += "Пусто.";
      kb.push([{ text: "📤 Продать", callback_data: "market_add" }], [{ text: "🔙 Назад", callback_data: "menu_main" }]);
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/shop.png', { caption: text, reply_markup: { inline_keyboard: kb } });
    }
    else if (data.startsWith("buy_")) {
      const lotId = data.split("_")[1];
      const lot = await Market.findById(lotId);
      if (!lot) return bot.answerCallbackQuery(query.id, { text: "Лот продан!", show_alert: true });
      if (user.gold >= lot.price) {
        user.gold -= lot.price; user[lot.item] += lot.amount; await user.save();
        await User.findByIdAndUpdate(lot.seller_id, { $inc: { gold: lot.price } });
        await Market.findByIdAndDelete(lotId);
        bot.answerCallbackQuery(query.id, { text: "Куплено!", show_alert: true });
        setTimeout(() => bot.emit('callback_query', { ...query, data: "menu_market" }), 100);
      } else bot.answerCallbackQuery(query.id, { text: "Мало золота!", show_alert: true });
    }
    else if (data === "market_add") {
      userStates[chatId] = 'market_item';
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendMessage(chatId, "Напишите ресурс (wood, stone, food):");
    }
    else if (data === "menu_clan") {
      if (user.clan_id) {
        const clan = await Clan.findById(user.clan_id);
        bot.deleteMessage(chatId, msgId).catch(()=>{});
        bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/shield.png', { caption: `🛡️ Вы в клане <b>${clan.name}</b>`, reply_markup: { inline_keyboard: [[{ text: "🔙 Назад", callback_data: "menu_main" }]] } });
      } else {
        bot.deleteMessage(chatId, msgId).catch(()=>{});
        bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/shield.png', { caption: `🛡️ Кланы`, reply_markup: { inline_keyboard: [[{ text: "➕ Создать (500💰)", callback_data: "clan_create" }], [{ text: "🔙 Назад", callback_data: "menu_main" }]] } });
      }
    }
    else if (data === "clan_create") {
      if (user.gold >= 500) {
        user.gold -= 500; await user.save();
        const newClan = await Clan.create({ name: `Клан ${user.name}`, leader_id: chatId });
        user.clan_id = newClan._id; await user.save();
        bot.answerCallbackQuery(query.id, { text: "Клан создан!", show_alert: true });
        setTimeout(() => bot.emit('callback_query', { ...query, data: "menu_clan" }), 100);
      } else bot.answerCallbackQuery(query.id, { text: "Нужно 500 золота!", show_alert: true });
    }
    else if (data === "menu_chat") {
      activeChats.add(chatId);
      bot.deleteMessage(chatId, msgId).catch(()=>{});
      bot.sendPhoto(chatId, 'https://img.icons8.com/color/512/chat.png', { caption: `💬 Чат открыт. Пишите!`, reply_markup: { inline_keyboard: [[{ text: "🚪 Выйти", callback_data: "chat_exit" }]] } });
    }
    else if (data === "chat_exit") {
      activeChats.delete(chatId);
      bot.emit('callback_query', { ...query, data: "menu_main" });
    }
  } catch (e) { console.log("Ошибка в кнопке:", e.message); }
});

// --- ТЕКСТ (РЫНОК И ЧАТ) ---
bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  if (!text || text.startsWith('/')) return;

  try {
    if (userStates[chatId]) {
      const state = userStates[chatId];
      if (state === 'market_item') {
        if (['wood', 'stone', 'food'].includes(text.toLowerCase())) {
          userStates[chatId] = { step: 'amount', item: text.toLowerCase() };
          bot.sendMessage(chatId, `Сколько ${text} продать? (Введите число)`);
        } else bot.sendMessage(chatId, "Ошибка! wood, stone или food.");
      } else if (state.step === 'amount') {
        const amt = parseFloat(text);
        if (!isNaN(amt) && amt > 0) {
          userStates[chatId] = { ...state, amount: amt, step: 'price' };
          bot.sendMessage(chatId, `За сколько золота продать ${amt} ${state.item}?`);
        } else bot.sendMessage(chatId, "Введите число!");
      } else if (state.step === 'price') {
        const price = parseFloat(text);
        if (!isNaN(price) && price > 0) {
          const user = await User.findById(chatId);
          if (user && user[state.item] >= state.amount) {
            user[state.item] -= state.amount; await user.save();
            await Market.create({ seller_id: chatId, item: state.item, amount: state.amount, price: price });
            bot.sendMessage(chatId, "✅ Выставлено на рынок!");
          } else bot.sendMessage(chatId, "❌ Мало ресурсов!");
          delete userStates[chatId];
        } else bot.sendMessage(chatId, "Введите цену!");
      }
      return;
    }

    if (activeChats.has(chatId)) {
      const user = await User.findById(chatId);
      activeChats.forEach(id => bot.sendMessage(id, `💬 <b>${user ? user.name : 'Лорд'}:</b> ${text}`, { parse_mode: 'HTML' }).catch(()=>{}));
    }
  } catch (e) { console.log("Ошибка в тексте:", e.message); }
});

console.log("🔥 Сервер империи (MongoDB Edition) запущен!");
