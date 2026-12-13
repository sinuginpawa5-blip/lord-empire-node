
const TelegramBot = require('node-telegram-bot-api');
const http = require('http');
const mongoose = require('mongoose');

const {
  REGIONS,
  getRegion,
  getAllRegions,
  getAvailableHoldings
} = require('./world');

const TOKEN = process.env.BOT_TOKEN;
const MONGO_URI = process.env.MONGO_URI;
const PORT = process.env.PORT || 8080;

if (!TOKEN || !MONGO_URI) {
  console.error('Не заданы BOT_TOKEN или MONGO_URI в Environment Render');
  process.exit(1);
}

// --------------------------------------------------
// RENDER HEALTH SERVER
// --------------------------------------------------

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Westeros game is running');
});

server.listen(PORT, () => {
  console.log(`HTTP server listening on ${PORT}`);
});

// --------------------------------------------------
// DATABASE MODELS
// --------------------------------------------------

const userSchema = new mongoose.Schema({
  _id: Number,
  name: String,
  avatar: String,
  location: String,

  // Старые ресурсы — сохраняем
  wood: { type: Number, default: 500 },
  stone: { type: Number, default: 500 },
  food: { type: Number, default: 500 },
  gold: { type: Number, default: 100 },

  population: { type: Number, default: 10 },
  houses: { type: Number, default: 0 },
  farms: { type: Number, default: 0 },
  mines: { type: Number, default: 0 },

  last_update: { type: Number, default: Date.now },
  clan_id: {
    type: mongoose.Schema.Types.ObjectId,
    default: null
  },

  // Новая система Вестероса
  houseName: { type: String, default: null },
  regionId: { type: String, default: null },
  regionName: { type: String, default: null },
  holdingId: { type: String, default: null },
  holdingName: { type: String, default: null },
  liegeHouse: { type: String, default: null },
  title: { type: String, default: 'Малый лорд' },

  onboardingStep: { type: String, default: null },
  selectedRegion: { type: String, default: null },

  last_event_at: { type: Number, default: 0 },
  foundedAt: { type: Number, default: null }
}, {
  strict: false
});

const User = mongoose.models.User ||
  mongoose.model('User', userSchema);

const clanSchema = new mongoose.Schema({
  name: String,
  leader_id: Number
});

const Clan = mongoose.models.Clan ||
  mongoose.model('Clan', clanSchema);

const marketSchema = new mongoose.Schema({
  seller_id: Number,
  item: String,
  amount: Number,
  price: Number
});

const Market = mongoose.models.Market ||
  mongoose.model('Market', marketSchema);

// Один замок может принадлежать только одному игроку
const holdingClaimSchema = new mongoose.Schema({
  holdingId: { type: String, required: true, unique: true },
  ownerId: { type: Number, required: true, unique: true },
  regionId: { type: String, required: true },
  claimedAt: { type: Number, default: Date.now }
});

const HoldingClaim = mongoose.models.HoldingClaim ||
  mongoose.model('HoldingClaim', holdingClaimSchema);

// --------------------------------------------------
// BOT
// --------------------------------------------------

let bot;
const activeChats = new Set();
const userStates = {};

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

function number(value) {
  return Math.floor(Number(value) || 0);
}

async function getUser(chatId) {
  return User.findById(chatId);
}

// --------------------------------------------------
// ASYNC ECONOMY
// --------------------------------------------------

async function updateEconomy(user) {
  const now = Date.now();
  const last = Number(user.last_update || now);
  const passed = Math.max(0, now - last);

  // Один игровой цикл — 10 минут реального времени.
  const cycleMs = 10 * 60 * 1000;
  const cycles = Math.floor(passed / cycleMs);

  if (cycles <= 0) return;

  // Ограничиваем начисление, чтобы не было бесконечного накопления.
  const safeCycles = Math.min(cycles, 24 * 7 * 6);

  user.gold = number(user.gold) + (2 + number(user.houses) * 10) * safeCycles;
  user.food = number(user.food) + (5 + number(user.farms) * 5) * safeCycles;
  user.stone = number(user.stone) + (5 + number(user.mines) * 5) * safeCycles;

  user.last_update = last + safeCycles * cycleMs;
  await user.save();
}

// --------------------------------------------------
// HOLDING ASSIGNMENT
// --------------------------------------------------

async function assignHolding(user, regionId) {
  const region = getRegion(regionId);

  if (!region) {
    throw new Error('Регион не найден');
  }

  const existingClaim = await HoldingClaim.findOne({
    ownerId: user._id
  });

  if (existingClaim) {
    const existing = region.holdings.find(
      item => item.id === existingClaim.holdingId
    );

    if (existing) return existing;
  }

  const claims = await HoldingClaim.find({
    regionId
  }).select('holdingId');

  const claimedIds = claims.map(item => item.holdingId);
  const available = getAvailableHoldings(regionId, claimedIds);

  if (!available.length) {
    throw new Error('В этом регионе больше нет свободных владений');
  }

  // Пробуем занять свободное владение.
  // Уникальный индекс не даст двум игрокам получить один замок.
  for (const holding of available) {
    try {
      await HoldingClaim.create({
        holdingId: holding.id,
        ownerId: user._id,
        regionId
      });

      return holding;
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
  }

  throw new Error('Не удалось выделить владение. Попробуй другой регион.');
}

// --------------------------------------------------
// MENUS
// --------------------------------------------------

function mainMenu(user) {
  const text =
    `🏰 <b>Дом ${escapeHtml(user.houseName || user.name)}</b>\n` +
    `👑 ${escapeHtml(user.title || 'Малый лорд')}\n` +
    `📍 ${escapeHtml(user.holdingName || 'Владение не выбрано')}\n` +
    `⚜️ ${escapeHtml(user.regionName || 'Регион не выбран')}\n\n` +
    `👥 Население: ${number(user.population)}\n` +
    `🪵 Дерево: ${number(user.wood)}\n` +
    `🪨 Камень: ${number(user.stone)}\n` +
    `🌾 Еда: ${number(user.food)}\n` +
    `💰 Казна: ${number(user.gold)}`;

  return {
    text,
    options: {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [
            { text: '👤 Мой дом', callback_data: 'menu_profile' },
            { text: '🗺️ Регион', callback_data: 'menu_region' }
          ],
          [
            { text: '🏗️ Развитие', callback_data: 'menu_build' },
            { text: '🛒 Рынок', callback_data: 'menu_market' }
          ],
          [
            { text: '🛡️ Дипломатия', callback_data: 'menu_diplomacy' },
            { text: '📜 Летопись', callback_data: 'menu_chronicle' }
          ]
        ]
      }
    }
  };
}

async function showMainMenu(chatId) {
  const user = await getUser(chatId);
  if (!user) return;

  await updateEconomy(user);

  const menu = mainMenu(user);
  await bot.sendMessage(chatId, menu.text, menu.options);
}

async function showRegions(chatId) {
  const regions = getAllRegions();

  const keyboard = regions.map(region => [{
    text: `${region.name} — ${region.greatHouse}`,
    callback_data: `choose_region:${region.id}`
  }]);

  await bot.sendMessage(
    chatId,
    '🗺️ <b>Выбери регион Вестероса.</b>\n\n' +
    'Твой дом станет вассалом великого дома, правящего выбранными землями.',
    {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: keyboard }
    }
  );
}

// --------------------------------------------------
// START AND ONBOARDING
// --------------------------------------------------

bot = new TelegramBot(TOKEN, { polling: false });

bot.onText(/\/start/, async msg => {
  const chatId = msg.chat.id;

  try {
    let user = await User.findById(chatId);

    if (!user) {
      user = await User.create({
        _id: chatId,
        name: msg.from.first_name || 'Лорд',
        wood: 500,
        stone: 500,
        food: 500,
        gold: 100,
        population: 10,
        houses: 0,
        farms: 0,
        mines: 0,
        last_update: Date.now(),
        onboardingStep: 'region'
      });
    }

    if (user.holdingId && user.houseName) {
      await updateEconomy(user);
      return showMainMenu(chatId);
    }

    user.name = user.name || msg.from.first_name || 'Лорд';
    user.onboardingStep = 'region';
    await user.save();

    await bot.sendMessage(
      chatId,
      '⚔️ <b>Добро пожаловать в Вестерос!</b>\n\n' +
      'Ты — младший представитель благородного рода. ' +
      'Тебе предстоит основать собственный дом, получить земли ' +
      'и добиться признания среди великих домов.\n\n' +
      'Сначала выбери регион, в котором начнётся история твоего дома.',
      { parse_mode: 'HTML' }
    );

    await showRegions(chatId);

  } catch (error) {
    console.error('Ошибка /start:', error.message);
    bot.sendMessage(chatId, 'Не удалось начать игру. Попробуй ещё раз.');
  }
});

// --------------------------------------------------
// CALLBACKS
// --------------------------------------------------

bot.on('callback_query', async query => {
  const chatId = query.message.chat.id;
  const data = query.data || '';

  try {
    await bot.answerCallbackQuery(query.id);

    let user = await getUser(chatId);

    // Выбор региона
    if (data.startsWith('choose_region:')) {
      if (!user) return;

      const regionId = data.split(':')[1];
      const region = getRegion(regionId);

      if (!region) {
        return bot.sendMessage(chatId, 'Такого региона нет.');
      }

      const claims = await HoldingClaim.find({ regionId })
        .select('holdingId');

      const available = getAvailableHoldings(
        regionId,
        claims.map(item => item.holdingId)
      );

      if (!available.length) {
        return bot.sendMessage(
          chatId,
          'В этом регионе уже нет свободных владений. Выбери другой регион.'
        );
      }

      user.selectedRegion = regionId;
      user.regionId = regionId;
      user.regionName = region.name;
      user.onboardingStep = 'house_name';

      await user.save();

      return bot.sendMessage(
        chatId,
        `⚜️ Ты выбрал регион <b>${escapeHtml(region.name)}</b>.\n\n` +
        `Верховный правитель: ${escapeHtml(region.greatHouse)}.\n\n` +
        'Теперь придумай название своего благородного дома.\n' +
        'Например: Дом Серебряного Волка.',
        { parse_mode: 'HTML' }
      );
    }

    if (!user) {
      return bot.sendMessage(chatId, 'Напиши /start для начала игры.');
    }

    // Главное меню
    if (data === 'menu_main') {
      return showMainMenu(chatId);
    }

    // Профиль дома
    if (data === 'menu_profile') {
      await updateEconomy(user);

      const clan = user.clan_id
        ? await Clan.findById(user.clan_id)
        : null;

      return bot.sendMessage(
        chatId,
        `👑 <b>${escapeHtml(user.houseName || user.name)}</b>\n\n` +
        `Титул: ${escapeHtml(user.title || 'Малый лорд')}\n` +
        `Владение: ${escapeHtml(user.holdingName || 'Нет')}\n` +
        `Регион: ${escapeHtml(user.regionName || 'Нет')}\n` +
        `Сюзерен: ${escapeHtml(user.liegeHouse || 'Не назначен')}\n` +
        `Клан: ${escapeHtml(clan ? clan.name : 'Нет')}\n\n` +
        `Население: ${number(user.population)}\n` +
        `Дома: ${number(user.houses)}\n` +
        `Фермы: ${number(user.farms)}\n` +
        `Шахты: ${number(user.mines)}`,
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[
              { text: '🔙 Назад', callback_data: 'menu_main' }
            ]]
          }
        }
      );
    }

    // Информация о регионе
    if (data === 'menu_region') {
      const region = user.regionId
        ? getRegion(user.regionId)
        : null;

      if (!region) {
        return showRegions(chatId);
      }

      return bot.sendMessage(
        chatId,
        `🗺️ <b>${escapeHtml(region.name)}</b>\n\n` +
        `${escapeHtml(region.description || '')}\n\n` +
        `Великий дом: ${escapeHtml(region.greatHouse)}\n` +
        `Правитель: ${escapeHtml(region.ruler || region.greatHouse)}\n` +
        `Столица: ${escapeHtml(region.capital || 'Неизвестна')}\n` +
        `Твоё владение: ${escapeHtml(user.holdingName || 'Нет')}`,
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[
              { text: '🔙 Назад', callback_data: 'menu_main' }
            ]]
          }
        }
      );
    }

    // Развитие владения
    if (data === 'menu_build') {
      return bot.sendMessage(
        chatId,
        '🏗️ <b>Развитие владения</b>\n\n' +
        `Дома: ${number(user.houses)}\n` +
        `Фермы: ${number(user.farms)}\n` +
        `Шахты: ${number(user.mines)}\n\n` +
        'Выбери, что построить:',
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🏠 Дом (100🪵, 50🪨)', callback_data: 'build_house' }
              ],
              [
                { text: '🌾 Ферма (150🪵)', callback_data: 'build_farm' }
              ],
              [
                { text: '⛏️ Шахта (150🪵)', callback_data: 'build_mine' }
              ],
              [
                { text: '🔙 Назад', callback_data: 'menu_main' }
              ]
            ]
          }
        }
      );
    }

    if (data.startsWith('build_')) {
      const type = data.replace('build_', '');
      let success = false;
      let message = '';

      if (
        type === 'house' &&
        user.wood >= 100 &&
        user.stone >= 50
      ) {
        user.wood -= 100;
        user.stone -= 50;
        user.houses += 1;
        user.population += 5;
        success = true;
        message = 'Построен новый дом. Население увеличилось.';
      }

      if (type === 'farm' && user.wood >= 150) {
        user.wood -= 150;
        user.farms += 1;
        success = true;
        message = 'Новая ферма построена.';
      }

      if (type === 'mine' && user.wood >= 150) {
        user.wood -= 150;
        user.mines += 1;
        success = true;
        message = 'Новая шахта построена.';
      }

      if (!success) {
        return bot.sendMessage(
          chatId,
          'Недостаточно ресурсов или неизвестный тип постройки.'
        );
      }

      await user.save();

      return bot.sendMessage(
        chatId,
        `✅ ${message}`,
        {
          reply_markup: {
            inline_keyboard: [[
              { text: 'К развитию', callback_data: 'menu_build' }
            ], [
              { text: 'Главное меню', callback_data: 'menu_main' }
            ]]
          }
        }
      );
    }

    // Рынок
    if (data === 'menu_market') {
      const lots = await Market.find({})
        .sort({ _id: -1 })
        .limit(10);

      let text = '🛒 <b>Рынок Вестероса</b>\n\n';
      const keyboard = [];

      if (!lots.length) {
        text += 'Пока нет предложений.';
      }

      for (const lot of lots) {
        text += `📦 ${escapeHtml(lot.item)}: ${number(lot.amount)} — ${number(lot.price)} золота\n`;
        keyboard.push([{
          text: `Купить лот ${String(lot._id).slice(-6)}`,
          callback_data: `buy_${lot._id}`
        }]);
      }

      keyboard.push([
        { text: '📤 Продать ресурсы', callback_data: 'market_add' }
      ]);
      keyboard.push([
        { text: '🔙 Назад', callback_data: 'menu_main' }
      ]);

      return bot.sendMessage(chatId, text, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: keyboard }
      });
    }

    if (data === 'market_add') {
      userStates[chatId] = { step: 'market_item' };

      return bot.sendMessage(
        chatId,
        'Что выставить на продажу? Напиши одно слово: wood, stone или food.'
      );
    }

    if (data.startsWith('buy_')) {
      const lotId = data.slice(4);
      const lot = await Market.findById(lotId);

      if (!lot) {
        return bot.sendMessage(chatId, 'Этот лот уже продан или удалён.');
      }

      if (String(lot.seller_id) === String(chatId)) {
        return bot.sendMessage(chatId, 'Нельзя купить собственный лот.');
      }

      if (user.gold < lot.price) {
        return bot.sendMessage(chatId, 'Недостаточно золота.');
      }

      if (!['wood', 'stone', 'food'].includes(lot.item)) {
        return bot.sendMessage(chatId, 'В лоте указан неизвестный ресурс.');
      }

      const purchased = await Market.findOneAndDelete({
        _id: lot._id
      });

      if (!purchased) {
        return bot.sendMessage(chatId, 'Лот уже купил другой игрок.');
      }

      user.gold -= purchased.price;
      user[purchased.item] =
        number(user[purchased.item]) + number(purchased.amount);

      await user.save();

      await User.findByIdAndUpdate(purchased.seller_id, {
        $inc: { gold: purchased.price }
      });

      return bot.sendMessage(chatId, '✅ Покупка завершена.');
    }

    // Кланы — старые данные сохраняются
    if (data === 'menu_diplomacy') {
      const clan = user.clan_id
        ? await Clan.findById(user.clan_id)
        : null;

      return bot.sendMessage(
        chatId,
        clan
          ? `🛡️ Ты состоишь в клане <b>${escapeHtml(clan.name)}</b>.\n\nДальнейшая дипломатия между домами будет добавлена следующим этапом.`
          : '🛡️ <b>Дипломатия</b>\n\nТы пока не состоишь в клане. Междомовые союзы и отношения с великими домами появятся в следующих этапах.',
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[
              { text: '🔙 Назад', callback_data: 'menu_main' }
            ]]
          }
        }
      );
    }

    // Летопись
    if (data === 'menu_chronicle') {
      return bot.sendMessage(
        chatId,
        '📜 <b>Летопись дома</b>\n\n' +
        `Дом ${escapeHtml(user.houseName || user.name)} основан ` +
        `${user.foundedAt ? new Date(user.foundedAt).toLocaleDateString('ru-RU') : 'в неизвестную дату'}.\n\n` +
        'Записи о событиях, решениях и судьбе владения будут добавляться по мере развития мира.',
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [[
              { text: '🔙 Назад', callback_data: 'menu_main' }
            ]]
          }
        }
      );
    }

  } catch (error) {
    console.error('Ошибка callback:', error.message);
    bot.sendMessage(chatId, 'Произошла ошибка. Попробуй ещё раз.');
  }
});

// --------------------------------------------------
// TEXT INPUT
// --------------------------------------------------

bot.on('message', async msg => {
  const chatId = msg.chat.id;
  const text = msg.text;

  if (!text || text.startsWith('/')) return;

  try {
    const user = await getUser(chatId);
    if (!user) return;

    // Игрок придумывает название дома
    if (user.onboardingStep === 'house_name') {
      const houseName = text.trim();

      if (houseName.length < 3 || houseName.length > 40) {
        return bot.sendMessage(
          chatId,
          'Название должно содержать от 3 до 40 символов. Попробуй ещё раз.'
        );
      }

      const regionId = user.selectedRegion || user.regionId;

      if (!regionId) {
        user.onboardingStep = 'region';
        await user.save();
        return showRegions(chatId);
      }

      let holding;

      try {
        holding = await assignHolding(user, regionId);
      } catch (error) {
        console.error('Ошибка назначения владения:', error.message);

        user.selectedRegion = null;
        user.regionId = null;
        user.regionName = null;
        user.onboardingStep = 'region';
        await user.save();

        await bot.sendMessage(
          chatId,
          'Не удалось получить владение в этом регионе. Выбери другой.'
        );

        return showRegions(chatId);
      }

      const region = getRegion(regionId);

      user.houseName = houseName;
      user.holdingId = holding.id;
      user.holdingName = holding.name;
      user.regionId = regionId;
      user.regionName = region.name;
      user.liegeHouse = region.greatHouse;
      user.title = 'Малый лорд';
      user.foundedAt = Date.now();
      user.onboardingStep = null;
      user.selectedRegion = null;
      user.last_update = Date.now();

      await user.save();

      await bot.sendMessage(
        chatId,
        `🏰 <b>Дом ${escapeHtml(houseName)} основан!</b>\n\n` +
        `Тебе выделено владение: ${escapeHtml(holding.name)}.\n` +
        `Регион: ${escapeHtml(region.name)}.\n` +
        `Твой сюзерен: ${escapeHtml(region.greatHouse)}.\n\n` +
        'Теперь начинается история твоего дома.',
        { parse_mode: 'HTML' }
      );

      return showMainMenu(chatId);
    }

    // Продажа ресурсов на рынке
    const state = userStates[chatId];

    if (state && state.step === 'market_item') {
      const item = text.toLowerCase().trim();

      if (!['wood', 'stone', 'food'].includes(item)) {
        return bot.sendMessage(
          chatId,
          'Можно продавать только wood, stone или food.'
        );
      }

      userStates[chatId] = {
        step: 'market_amount',
        item
      };

      return bot.sendMessage(chatId, 'Сколько единиц ресурса выставить?');
    }

    if (state && state.step === 'market_amount') {
      const amount = Number(text);

      if (!Number.isSafeInteger(amount) || amount <= 0) {
        return bot.sendMessage(chatId, 'Введи целое положительное число.');
      }

      if (number(user[state.item]) < amount) {
        delete userStates[chatId];
        return bot.sendMessage(chatId, 'У тебя недостаточно этого ресурса.');
      }

      userStates[chatId] = {
        ...state,
        amount,
        step: 'market_price'
      };

      return bot.sendMessage(
        chatId,
        'Укажи общую цену лота в золоте.'
      );
    }

    if (state && state.step === 'market_price') {
      const price = Number(text);

      if (!Number.isSafeInteger(price) || price <= 0) {
        return bot.sendMessage(chatId, 'Введи целое положительное число.');
      }

      const latestUser = await getUser(chatId);

      if (!latestUser || number(latestUser[state.item]) < state.amount) {
        delete userStates[chatId];
        return bot.sendMessage(chatId, 'Недостаточно ресурсов.');
      }

      latestUser[state.item] -= state.amount;
      await latestUser.save();

      await Market.create({
        seller_id: chatId,
        item: state.item,
        amount: state.amount,
        price
      });

      delete userStates[chatId];

      return bot.sendMessage(chatId, '✅ Лот выставлен на рынок.');
    }

    // Простой общий чат
    if (activeChats.has(chatId)) {
      const safeName = escapeHtml(user.houseName || user.name);
      const safeText = escapeHtml(text.slice(0, 500));

      for (const id of activeChats) {
        bot.sendMessage(
          id,
          `💬 <b>${safeName}:</b> ${safeText}`,
          { parse_mode: 'HTML' }
        ).catch(() => {});
      }
    }

  } catch (error) {
    console.error('Ошибка обработки текста:', error.message);
    bot.sendMessage(chatId, 'Не удалось обработать сообщение.');
  }
});

// --------------------------------------------------
// CHAT COMMANDS
// --------------------------------------------------

bot.onText(/\/chat/, async msg => {
  activeChats.add(msg.chat.id);
  bot.sendMessage(
    msg.chat.id,
    '💬 Ты вошёл в общий чат. Напиши /leave, чтобы выйти.'
  );
});

bot.onText(/\/leave/, async msg => {
  activeChats.delete(msg.chat.id);
  bot.sendMessage(msg.chat.id, 'Ты вышел из общего чата.');
});

bot.onText(/\/help/, async msg => {
  bot.sendMessage(
    msg.chat.id,
    '📜 <b>Команды игры</b>\n\n' +
    '/start — открыть игру\n' +
    '/chat — войти в общий чат\n' +
    '/leave — выйти из чата\n' +
    '/help — помощь',
    { parse_mode: 'HTML' }
  );
});

// --------------------------------------------------
// START AFTER DATABASE CONNECTION
// --------------------------------------------------

mongoose.connect(MONGO_URI)
  .then(async () => {
    console.log('MongoDB connected');

    // Индексы владений
    await HoldingClaim.init();

    console.log('Holding claims index ready');

    await bot.startPolling();

    console.log('Telegram bot polling started');
  })
  .catch(error => {
    console.error('MongoDB connection error:', error.message);
    process.exit(1);
  });

bot.on('polling_error', error => {
  console.error('Telegram polling error:', error.message);
});

process.on('unhandledRejection', error => {
  console.error('Unhandled rejection:', error);
});

console.log('Westeros game process initialized');
