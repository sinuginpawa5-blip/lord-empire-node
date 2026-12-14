const TelegramBot = require('node-telegram-bot-api');
const http = require('http');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const { REGIONS } = require('./world');

const ADMIN_ID = Number(process.env.ADMIN_ID) || 6218033232;

const TOKEN = process.env.BOT_TOKEN || '9234885623:AAEvLxYbgMQ3ZBTNOkSaXWDMSRFMHbbJdGc';
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://sinuginpawa5_db_user:pawa007@cluster0.ssa8mlc.mongodb.net/lord_empire?retryWrites=true&w=majority';
http.createServer((q, r) => r.end('OK')).listen(process.env.PORT || 8080);

const Realm = mongoose.model('Realm', new mongoose.Schema({
  _id: Number,
  step: String,
  house: String,
  motto: String,
  crest: String,
  region: String,
  place: { type: String, unique: true, sparse: true },
  holding: String,
  wood: Number,
  stone: Number,
  food: Number,
  gold: Number,
  pop: Number,
  castle: Number,
  houses: Number,
  store: Number,
  villages: [{ _id: false, name: String, spec: String, level: Number }],
  army: Number,
  mill: Number,
  land: { type: mongoose.Schema.Types.Mixed },
  given: Number,
  letterTo: Number,
  supportMode: { type: Boolean, default: false },
  banned: { type: Boolean, default: false },
  warAt: Number,
  shield: Number,
  fair: Number,
  quest: Number,
  event: Number,
  eventAt: Number,
  raidAt: Number,
  job: { type: mongoose.Schema.Types.Mixed, default: null },
  last: Number,
  activeAt: { type: Number, default: Date.now },
  warnedAt: Number,
  hunger: Number,
  bandits: Number,
  mood: Number,
  tax: Number,
  growth: Number,
  walls: Number,
  union: String,
  naming: Boolean,
  gemDay: Number,
  gemCount: Number,
  feastDay: Number,
  shieldDay: Number,
  daily: Number,
  streak: Number
}, { minimize: false }));

const RES = { wood: '🪵', stone: '🪨', food: '🌾', gold: '💰' };
const SPECS = {
  food: ['🌾 Хлебная', 30],
  wood: ['🌲 Лесная', 25],
  stone: ['⛏️ Горняцкая', 20],
  gold: ['⚖️ Торговая', 20]
};
const CASTLES = ['Усадьба', 'Укреплённый двор', 'Замок', 'Крепость', 'Твердыня'];
const CRESTS = ['🐺', '🦅', '🐻', '🦌', '🐗', '🐍', '🌳', '⚔️'];
const VILLAGES = ['Ольховка', 'Каменка', 'Дубрава', 'Ключи', 'Заречная', 'Выселки'];

const bot = new TelegramBot(TOKEN, { polling: false });
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const btn = (text, callback_data) => ({ text, callback_data });
const back = [btn('🔙 В замок', 'home')];
const cap = (r) => r.store * 2000;
const landCount = (r) => Object.values(r.land || {}).reduce((a, b) => a + b, 0);

const freePeople = (r) => {
  const busy = r.villages.reduce((s, v) => s + v.level * 150, 0) + landCount(r) * 20;
  return Math.max(0, r.pop - busy);
};

const Lot = mongoose.model('Lot', new mongoose.Schema({
  seller: Number,
  res: String,
  amount: Number,
  price: Number
}));
const Work = mongoose.model('Work', new mongoose.Schema({
  _id: String,
  level: Number,
  wood: Number,
  stone: Number
}));

const Union = mongoose.model('Union', new mongoose.Schema({
  name: { type: String, unique: true },
  leader: Number,
  members: [Number],
  requests: [Number]
}));
const UNION_MAX = 5;
const UNION_COST = { gold: 5000, wood: 2000, stone: 2000 };
const unionNeeds = (r) => [
  ['Замок 3-й ступени', r.castle >= 3],
  ['Дружина от 100 воинов', (r.army || 0) >= 100],
  ['Настроение народа от 75', moodOf(r) >= 75],
  [`Казна и склады: ${price(UNION_COST)}`, Object.entries(UNION_COST).every(([k, v]) => r[k] >= v)]
];
const canFound = (r) => unionNeeds(r).every(([, ok]) => ok);

// Союз и его живые участники (удалённые дома убираются из списка)
async function getUnion(uid) {
  const u = uid ? await Union.findById(uid) : null;
  if (!u) return null;
  const list = await Realm.find({ _id: { $in: u.members }, union: String(u._id) });
  if (!list.length) { await Union.findByIdAndDelete(u._id); return null; }
  if (list.length !== u.members.length || !list.some((p) => p._id === u.leader)) {
    u.members = list.map((p) => p._id);
    if (!u.members.includes(u.leader)) u.leader = u.members[0];
    await u.save();
  }
  return { u, list };
}

async function allyScreen(r, msgId, action, arg, res) {
  const id = r._id, me = `${r.crest} Дом ${esc(r.house)}`;
  let found = await getUnion(r.union);
  if (!found && r.union) { r.union = null; await r.save(); }

  if (!found) {
    if (action === 'new') {
      if (!canFound(r)) return 'Ваш дом ещё не готов вести за собой других. Выполните все условия.';
      r.naming = true;
      await r.save();
      return show(id, msgId, '🪶 Как назовут ваш союз? Напишите название (3–24 символа).', [back], 'union');
    }
    if (action === 'ask') {
      const u = await Union.findById(arg);
      if (!u || u.members.length >= UNION_MAX) return 'В этом союзе нет места';
      if (u.requests.includes(id)) return 'Ваш гонец уже в пути';
      await Union.updateOne({ _id: u._id }, { $addToSet: { requests: id } });
      await tell(u.leader, `📯 ${me} просит принять его в союз «${esc(u.name)}».`, [[btn('✅ Принять', `ally:ok:${id}`)]], 'union');
      return 'Прошение отправлено главе союза';
    }
    const all = await Union.find({ 'members.4': { $exists: false } }).limit(8);
    return show(id, msgId, '🛡️ <b>Союзы</b>\nОдин дом сломить легко, союз домов куда труднее.\nПопроситесь в союз или докажите, что достойны основать свой:\n' + unionNeeds(r).map(([t, ok]) => `${ok ? '✅' : '❌'} ${t}`).join('\n'),
      [...all.map((u) => [btn(`${u.name} (${u.members.length}/${UNION_MAX})`, `ally:ask:${u._id}`)]), [btn('➕ Основать союз', 'ally:new')], back], 'union');
  }

  const { u, list } = found;
  if (action === 'ok') {
    const target = Number(arg);
    if (u.leader !== id) return 'Это решает глава союза';
    if (!u.requests.includes(target)) return 'Прошение уже рассмотрено';
    if (list.length >= UNION_MAX) return 'В союзе нет места';
    const joined = await Realm.findOneAndUpdate({ _id: target, union: null, step: 'done' }, { union: String(u._id) });
    await Union.updateOne({ _id: u._id }, { $pull: { requests: target }, ...(joined ? { $addToSet: { members: target } } : {}) });
    if (!joined) return 'Этот дом уже в другом союзе';
    await tell(target, `🛡️ Вас приняли в союз «${esc(u.name)}».`, [[btn('🛡️ Союз', 'ally')]], 'union', 'party');
    return 'Новый союзник принят';
  }
  if (action === 'leave') {
    r.union = null;
    await r.save();
    await Union.updateOne({ _id: u._id }, { $pull: { members: id } });
    await getUnion(u._id);
    return home(r, msgId);
  }
  if (action === 'help' && ['food', 'gold'].includes(res)) {
    const ally = list.find((p) => p._id === Number(arg) && p._id !== id);
    if (!ally) return 'Союзник не найден';
    if (r[res] < 100) return 'Не хватает';
    r[res] -= 100;
    await r.save();
    later(ally._id, (x) => { x[res] += 100; });
    tell(ally._id, `🤝 Союзник не оставил вас: ${me} прислал 100${RES[res]}`);
    return 'Обоз отправлен союзнику';
  }
  const lines = list.map((p) => `${p._id === u.leader ? '👑' : '•'} ${p.crest} ${esc(p.house)}: ⚔️${p.army || 0} 🌾${p.food}${p.food ? '' : ' ❗голодает'}`);
  const help = list.filter((p) => p._id !== id).map((p) => ['food', 'gold'].map((k) => btn(`100${RES[k]} → ${p.house}`, `ally:help:${p._id}:${k}`)));
  return show(id, msgId, `🛡️ <b>Союз «${esc(u.name)}»</b> (${list.length}/${UNION_MAX})\n\n${lines.join('\n')}\n\nСоюзники не нападают друг на друга и шлют на защиту десятую часть своих мечей.`,
    [...help, [btn('🚪 Покинуть союз', 'ally:leave')], back], 'union');
}

// Кошелёк хранится отдельно: алмазы и покупки не пропадают при гибели дома
const Wallet = mongoose.model('Wallet', new mongoose.Schema({ _id: Number, gems: Number, title: String, owned: [String] }));
const Payment = mongoose.model('Payment', new mongoose.Schema({ _id: String, user: Number, stars: Number, gems: Number, refunded: Boolean, at: Number }));

const PACKS = { p1: { stars: 50, gems: 50 }, p2: { stars: 200, gems: 220 }, p3: { stars: 500, gems: 600 } };
const ROYAL_CRESTS = ['🐉', '🦁', '🔥', '👑'];
const TITLES = ['Мудрый', 'Грозный', 'Щедрый'];
const wallet = (id) => Wallet.findOneAndUpdate({ _id: id }, { $setOnInsert: { gems: 0, owned: [] } }, { upsert: true, new: true });
const earn = (id, n) => Wallet.updateOne({ _id: id }, { $inc: { gems: n } }, { upsert: true });
const spend = (id, n) => Wallet.findOneAndUpdate({ _id: id, gems: { $gte: n } }, { $inc: { gems: -n } }, { new: true });
const speedCost = (r) => Math.max(1, Math.ceil((r.job.end - Date.now()) / 30000));
const speedBtn = (r) => [btn(`⚡ Ускорить за ${speedCost(r)}💎`, 'shop:speed')];

async function shop(r, msgId, action, arg) {
  const id = r._id, w = await wallet(id), day = today();
  const poor = 'Не хватает алмазов';

  if (action === 'buy' && PACKS[arg]) {
    const p = PACKS[arg];
    await bot._request('sendInvoice', { form: {
      chat_id: id, title: `${p.gems} алмазов`, description: 'Алмазы для ускорения строек и украшения вашего дома.',
      payload: arg, currency: 'XTR', prices: JSON.stringify([{ label: `${p.gems} 💎`, amount: p.stars }])
    } });
    return;
  }
  if (action === 'speed') {
    if (!r.job) return 'Сейчас нечего ускорять';
    if (!await spend(id, speedCost(r))) return poor;
    const title = r.job.title;
    produce(r, Date.now());
    finish(r);
    await r.save();
    return home(r, msgId, `⚡ Мастера закончили раньше срока: ${title}\n\n`, 'done', 'party');
  }
  if (action === 'crest' || action === 'title') {
    const list = action === 'crest' ? ROYAL_CRESTS : TITLES, item = list[arg];
    if (!item) return;
    if (!w.owned.includes(item)) {
      if (!await spend(id, action === 'crest' ? 40 : 30)) return poor;
      await Wallet.updateOne({ _id: id }, { $addToSet: { owned: item } });
    }
    if (action === 'crest') { r.crest = item; await r.save(); }
    else await Wallet.updateOne({ _id: id }, { title: item });
    return home(r, msgId, '✨ Глашатаи разносят весть: ваш дом преобразился!\n\n', undefined, 'party');
  }
  if (action === 'feast') {
    if (r.feastDay === day) return 'Народ ещё помнит сегодняшний пир';
    if (!await spend(id, 15)) return poor;
    r.feastDay = day;
    change(r, { mood: 20 });
    await r.save();
    return home(r, msgId, '🍗 Столы ломятся, народ славит ваше имя. Настроение +20\n\n', 'daily', 'party');
  }
  if (action === 'shield') {
    if (r.shieldDay === day) return 'Охранную грамоту можно взять раз в день';
    if (!await spend(id, 30)) return poor;
    r.shieldDay = day;
    r.shield = Math.max(r.shield || 0, Date.now()) + 8 * 3600000;
    await r.save();
    return home(r, msgId, '🕊️ Сюзерен взял вас под защиту на 8 часов. Ваш собственный поход её отменит.\n\n', 'gate');
  }
  const has = (x, cost) => (w.owned.includes(x) ? x : `${x} ${cost}💎`);
  return show(id, msgId, `💎 <b>Королевская лавка</b>\nУ вас: ${w.gems}💎\n\nАлмазы можно заслужить: награда дня, поручения и победы над разбойниками. Звёзды лишь ускоряют путь.\n\n⚡ Стройка: 1💎 за каждые 30 сек\n🍗 Пир: настроение +20 (раз в день)\n🕊️ Защита на 8 часов (раз в день)\n👑 Гербы и титулы: навсегда`,
    [
      ...(r.job ? [speedBtn(r)] : []),
      [btn('🍗 Пир 15💎', 'shop:feast'), btn('🕊️ Защита 30💎', 'shop:shield')],
      ROYAL_CRESTS.map((c, i) => btn(has(c, 40), `shop:crest:${i}`)),
      TITLES.map((t, i) => btn(has(t, 30), `shop:title:${i}`)),
      Object.entries(PACKS).map(([k, p]) => btn(`${p.gems}💎 за ${p.stars}⭐`, `shop:buy:${k}`)),
      back
    ], 'shop');
}

async function onPaid(m) {
  const pay = m.successful_payment, id = m.chat.id, p = PACKS[pay.invoice_payload];
  if (!p) return console.log('Неизвестный платёж:', pay.telegram_payment_charge_id);
  try {
    await Payment.create({ _id: pay.telegram_payment_charge_id, user: id, stars: pay.total_amount, gems: p.gems, at: Date.now() });
  } catch (e) {
    if (e.code === 11000) return; // этот платёж уже зачислен
    throw e;
  }
  await earn(id, p.gems);
  await tell(id, `💎 Казначей принял ваши звёзды: +${p.gems} алмазов. Благодарим за поддержку!`, [[btn('💎 В лавку', 'shop')]], 'daily', 'party');
  await tell(ADMIN_ID, `⭐ Оплата ${pay.total_amount} звёзд от <code>${id}</code>\nВозврат: <code>/refund ${pay.telegram_payment_charge_id}</code>`);
}

const works = new Map();
const SEASON = 3 * 3600000;
const DAY = 24 * 3600000;
const DAYS_AWAY = 7; // через столько дней без входа дом разграбят и удалят
// [название, доход с подданных, влияние на настроение]
const TAXES = [['Лёгкие', 0.5, 25], ['Обычные', 1, 5], ['Тяжкие', 1.8, -35]];
const moodOf = (r) => r.mood ?? 60;
const moodText = (m) => (m >= 75 ? '😄 славит вас' : m >= 55 ? '🙂 доволен' : m >= 30 ? '😠 ропщет' : '🔥 на грани бунта');
const HUNGER_STEP = 30; // каждые столько минут голода уходит 10% дружины
const today = () => Math.floor((Date.now() + 3 * 3600000) / DAY); // сутки по Москве
const SEASONS = ['🌱 Весна', '☀️ Лето', '🍂 Осень', '❄️ Зима'];
const season = (t = Date.now()) => Math.floor(t / SEASON) % 4;
const LAND = { food: 'Поле', wood: 'Лесосека', stone: 'Каменоломня' };
const price = (c) => Object.entries(c).map(([k, v]) => `${v}${RES[k]}`).join(' ');

// Если своей картинки нет, берётся запасная
const SPARE = {
  castle1: 'castle', castle2: 'castle', castle3: 'castle', castle4: 'castle', castle5: 'castle',
  shop: 'market', start: 'castle', build: 'castle', done: 'build', work: 'build', tax: 'castle', daily: 'castle',
  rating: 'castle', support: 'castle', union: 'near', letter: 'near', near: 'gate', warning: 'gate',
  land: 'village', market: 'village', gift: 'market', hunger: 'village', fall: 'hunger',
  win: 'battle', lose: 'battle'
};
const FX = { fire: '5104841245755180586', party: '5046509860389126442', like: '5107584321108051014', down: '5104858069142078462' };

function picture(name) {
  for (; name; name = SPARE[name]) {
    for (const ext of ['jpg', 'png']) {
      const file = path.join(__dirname, `${name}.${ext}`);
      if (fs.existsSync(file)) return file;
    }
  }
  return null;
}

async function send(id, text, keys = [], image, effect) {
  const opts = { parse_mode: 'HTML', reply_markup: { inline_keyboard: keys } };
  const file = picture(image);
  const go = (o) => file && text.replace(/<[^>]+>/g, '').length <= 1024
    ? bot.sendPhoto(id, file, { caption: text, ...o })
    : bot.sendMessage(id, text, o);
  try {
    return await go(effect ? { ...opts, message_effect_id: FX[effect] } : opts);
  } catch (e) {
    return go(opts).catch(() => bot.sendMessage(id, text, opts)).catch(() => {});
  }
}

async function show(id, msgId, text, keys, image, effect) {
  await send(id, text, keys, image, effect);
  if (msgId) await bot.deleteMessage(id, msgId).catch(() => {});
}

// --- ХОЗЯЙСТВО ---
function income(r, time = Date.now()) {
  const g = { wood: 5, stone: 5, food: 5, gold: 5 };
  for (const k in g) g[k] *= r.castle;
  for (const v of r.villages) g[v.spec] += SPECS[v.spec][1] * v.level;
  for (const [k, n] of Object.entries(r.land || {})) g[k] += n * 15;
  g.food += (r.mill || 0) * 20;
  g.gold += (r.fair || 0) * 20;
  g[REGIONS[r.region].resource] *= 1.5;
  if (season(time) === 3) g.food *= 0.3;
  g.food -= r.pop / 50 + (r.army || 0) / 5;
  g.gold += r.pop / 50 * TAXES[r.tax ?? 1][1] + (works.get(r.region) || 0) * 15;
  const left = 1 - Math.min(0.5, (r.bandits || 0) * 0.005);
  for (const k of ['wood', 'stone', 'gold']) g[k] *= left * (0.75 + moodOf(r) / 200);
  return g;
}

function produce(r, until) {
  const minutes = Math.floor((until - r.last) / 60000);
  if (minutes < 1) return;
  const end = r.last + minutes * 60000;
  for (let t = r.last; t < end;) {
    const next = Math.min(end, (Math.floor(t / SEASON) + 1) * SEASON, t + HUNGER_STEP * 60000);
    const span = (next - t) / 60000;
    const g = income(r, t);
    const hungry = g.food < 0 ? Math.max(0, span - r.food / -g.food) : 0;
    for (const [k, v] of Object.entries(g)) {
      const total = r[k] + Math.round(v * span);
      r[k] = Math.max(0, v > 0 ? Math.min(total, Math.max(cap(r), r[k])) : total);
    }
    r.hunger = r.food > 0 || g.food >= 0 ? 0 : (r.hunger || 0) + hungry;
    while (r.hunger >= HUNGER_STEP) {
      r.hunger -= HUNGER_STEP;
      const gone = Math.ceil((r.army || 0) * 0.1);
      r.army = (r.army || 0) - gone;
      r.bandits = Math.min(100, (r.bandits || 0) + gone);
    }
    const target = Math.max(0, Math.min(100, 60 + TAXES[r.tax ?? 1][2] - (r.food > 0 ? 0 : 40) - Math.min(20, (r.bandits || 0) / 2)));
    const mood = moodOf(r);
    r.mood = mood + Math.sign(target - mood) * Math.min(Math.abs(target - mood), span / 3);
    const room = 500 + r.houses * 100;
    r.growth = (r.growth || 0) + (r.mood >= 55 && r.food > 0 && r.pop < room ? span / 2 : r.mood < 30 && r.pop > 100 ? -span / 2 : 0);
    const n = Math.trunc(r.growth);
    r.growth -= n;
    if (n) r.pop = n > 0 ? Math.min(room, r.pop + n) : Math.max(100, r.pop + n);
    t = next;
  }
  r.last = end;
}

function finish(r) {
  const j = r.job;
  if (j.type === 'castle') r.castle++;
  if (j.type === 'houses') { r.houses++; r.pop += 100; }
  if (j.type === 'store') r.store++;
  if (['mill', 'fair', 'walls'].includes(j.type)) r[j.type] = (r[j.type] || 0) + 1;
  if (j.type === 'village' && r.villages[j.i]) r.villages[j.i].level++;
  if (j.type === 'new') {
    const name = VILLAGES[r.villages.length] || `Деревня №${r.villages.length + 1}`;
    r.villages.push({ name, spec: j.spec || 'food', level: 1 });
  }
  r.job = null;
}

async function update(r) {
  const before = { ...r.toObject() }, wasBandits = r.bandits || 0, away = Date.now() - r.last, news = [];
  if (r.job && r.job.end <= Date.now()) {
    produce(r, r.job.end);
    news.push(`✅ Мастера закончили работу: ${r.job.title}`);
    finish(r);
  }
  produce(r, Date.now());
  if ((r.event === null || r.event === undefined) && Date.now() >= (r.eventAt || 0)) {
    r.event = Math.floor(Math.random() * EVENTS.length);
  }
  if ((r.bandits || 0) > wasBandits) {
    news.push(`🥷 Голодные воины бросили знамя и ушли в леса: ${r.bandits - wasBandits}. Вчерашние защитники теперь грабят ваших людей`);
  }
  if (away > 600000 && r.pop !== before.pop) {
    news.push(r.pop > before.pop ? `👨‍👩‍👧 Под вашу защиту пришли люди: ${r.pop - before.pop}` : `🚶 Люди покидают ваши земли: ${before.pop - r.pop}`);
  }
  const q = QUESTS[r.quest || 0];
  if (q && q[1](r)) {
    r.gold += 300;
    await earn(r._id, 3);
    r.quest = (r.quest || 0) + 1;
    news.push(`🎖️ Ваша воля исполнена: ${q[0]}. +300💰 +3💎`);
  }
  if (away > 600000) {
    const got = Object.keys(RES).map((k) => `${r[k] >= before[k] ? '+' : ''}${r[k] - before[k]}${RES[k]}`);
    news.push(`📦 В амбарах и казне: ${got.join(' ')}`);
    if (!r.food) news.push('⚠️ Амбары пусты! Людям нужен хлеб: поля, мельница или хлебная деревня.');
  }
  r.activeAt = Date.now();
  await r.save();
  return news.length ? `<b>📜 Управляющий встречает вас с донесением</b>\n${news.join('\n')}\n\n` : '';
}

// --- ЧТО МОЖНО СТРОИТЬ ---
function plan(r, type, i) {
  if (type === 'castle') {
    if (r.castle >= 5) return null;
    return {
      title: CASTLES[r.castle],
      min: 3 * r.castle,
      cost: { wood: 400 * r.castle, stone: 400 * r.castle, gold: 300 * r.castle }
    };
  }
  if (type === 'houses') {
    return {
      title: 'новые дома (+100 жителей)',
      min: 2,
      cost: { wood: 150 + 50 * r.houses, stone: 50 + 25 * r.houses }
    };
  }
  if (type === 'store') {
    return {
      title: 'склады побольше',
      min: 2 * r.store,
      cost: { wood: 200 * r.store, stone: 150 * r.store }
    };
  }
  if (type === 'walls') {
    const n = (r.walls || 0) + 1;
    if (n > 5) return null;
    return { title: `стены, уровень ${n}`, min: 3 * n, cost: { wood: 150 * n, stone: 300 * n } };
  }
  if (type === 'mill' || type === 'fair') {
    const n = (r[type] || 0) + 1;
    return {
      title: type === 'mill' ? 'мельница (+еда)' : 'ярмарка (+золото)',
      min: 2 * n,
      cost: { wood: 250 * n, stone: 150 * n }
    };
  }
  if (type === 'village') {
    const v = r.villages[i];
    if (!v) return null;
    const block = v.level >= r.castle
      ? 'Сначала улучшите замок'
      : freePeople(r) < 150
        ? 'Не хватает людей, постройте дома'
        : null;
    return {
      title: `${v.name}, уровень ${v.level + 1}`,
      min: 2 * v.level,
      block,
      cost: { wood: 200 * v.level, stone: 100 * v.level, food: 100 * v.level }
    };
  }
  if (type === 'new') {
    const block = r.castle < 3
      ? 'Нужна ступень «Замок»'
      : r.villages.length >= 3
        ? 'Земли под деревни заняты'
        : freePeople(r) < 150
          ? 'Не хватает людей'
          : null;
    return {
      title: 'новая деревня',
      min: 5,
      block,
      cost: { wood: 500, stone: 300, gold: 500 }
    };
  }
  return null;
}

// --- СОБЫТИЯ И ПОРУЧЕНИЯ ---
const EVENTS = [
  ['У ворот семьи с детьми: их деревню сожгли. Старик на коленях просит у вас крова.', ['Принять', { pop: 60, food: -200, mood: 8 }, 'Ворота открылись. Эти люди не забудут, кто дал им дом.'], ['Прогнать', { pop: -20, mood: -10 }, 'Ворота остались закрыты. Часть крестьян ушла: лорд, что гонит сирот, им не по сердцу.']],
  ['Заезжий купец кланяется: «Камень с дальних копей, ваша милость. Такой цены больше не будет».', ['Купить за 150💰', { gold: -150, stone: 300 }, 'Телеги с камнем въезжают во двор. Стены станут крепче.'], ['Отказаться', {}, 'Купец пожал плечами и повёл обоз к соседям.']],
  ['Гонец с печатью сюзерена: в его землях неурожай, он ждёт от вас зерна.', ['Отдать', { food: -300, gold: 350 }, 'Сюзерен помнит верных. Гонец привёз ларец с золотом.'], ['Отказать', { gold: -100 }, 'Ваше зерно осталось в амбарах, но сюзерен обложил вас пошлиной.']],
  ['Староста мнёт шапку: «Люди устали, ваша милость. Дозвольте праздник урожая».', ['Оплатить', { gold: -200, pop: 40, mood: 20 }, 'До утра гремят песни за здоровье вашего дома. Слух о щедром лорде привёл новых людей.'], ['Не время', {}, 'Крестьяне молча разошлись по домам.']],
  ['Егерь докладывает: буря повалила целую рощу. Дерево пропадёт, если не вывезти.', ['Вывезти', { wood: 300, food: -100 }, 'Лесорубы вернулись с гружёными подводами.'], ['Оставить', {}, 'Поваленный лес достался мху и жукам.']],
  ['В деревне хворь. Странствующий лекарь берётся помочь, но не даром.', ['Заплатить', { gold: -150, pop: 30, mood: 12 }, 'Жар спал. Матери благословляют ваше имя.'], ['Прогнать', { pop: -30, mood: -15 }, 'На деревенском погосте прибавилось свежих могил.']],
  ['Кузнец кладёт на стол копьё: «Дайте серебра, и ваши люди смогут защитить свои дома».', ['Заплатить 200💰', { gold: -200, army: 10 }, 'Десять крестьян взяли копья и присягнули вашему знамени.'], ['Отказаться', {}, 'Кузнец увёз свои копья к соседям. Как бы они не вернулись.']],
  ['Ключник бледен: в амбаре крысы, а впереди долгие холода.', ['Нанять крысолова', { gold: -100 }, 'Крысолов сделал своё дело. Зимой людям будет что есть.'], ['Само пройдёт', { food: -250 }, 'Крысы пировали всю ночь. Это был хлеб ваших людей.']],
  ['Рудознатец высыпает перед вами блестящие камни: в холмах есть жила.', ['Разработать', { wood: -200, gold: 400 }, 'Жила богата! Казна пополнилась.'], ['Не рисковать', {}, 'Вы велели не тревожить холмы.']],
  ['Промокший певец просит место у вашего очага.', ['Накормить', { food: -100, pop: 15, mood: 5 }, 'Его песни о вашем доме разнеслись по дорогам, и люди потянулись к вам.'], ['Прогнать', {}, 'Теперь во всех трактирах поют о вашей скупости.']]
];

const QUESTS = [
  ['Людям тесно. Постройте новые дома', (r) => r.houses >= 1],
  ['Дороги неспокойны. Наберите 10 воинов', (r) => r.army >= 10],
  ['Зерно мелют вручную. Постройте мельницу', (r) => r.mill >= 1],
  ['Стены обветшали. Улучшите замок', (r) => r.castle >= 2],
  ['Купцы объезжают нас стороной. Откройте ярмарку', (r) => r.fair >= 1],
  ['Соседи точат мечи. Соберите 50 воинов', (r) => r.army >= 50],
  ['Дому нужна твердыня. Возведите ступень «Замок»', (r) => r.castle >= 3],
  ['Земля ждёт рук. Освойте 3 участка', (r) => landCount(r) >= 3],
  ['Край строится сообща. Помогите общей стройке', (r) => r.given >= 1],
  ['О вас должны говорить. Соберите 100 воинов', (r) => r.army >= 100]
];

const later = (id, fn) => inQueue(id, async () => {
  const o = await Realm.findById(id);
  if (o) { fn(o); await o.save(); }
}).catch((e) => console.log('Ошибка:', e.message));

const tell = (id, text, keys, image, effect) => send(id, text, keys, image, effect).catch(() => {});

// --- ЗЕМЛИ, МИР И ПОДДЕРЖКА ---
async function extra(r, msgId, cmd, a, b, data3) {
  const id = r._id, me = `${r.crest} Дом ${esc(r.house)}`;

  if (cmd === 'ally') return allyScreen(r, msgId, a, b, data3);

  if (cmd === 'support') {
    r.supportMode = true;
    await r.save();
    return show(id, msgId, '🆘 <b>Техническая поддержка</b>\n\nНапишите ваш вопрос, сообщение об ошибке или предложение одним сообщением. Администратор ответит вам прямо здесь.', [back], 'support');
  }

  if (cmd === 'land') {
    if (LAND[a]) {
      const cost = 200 * (landCount(r) + 1);
      if (landCount(r) >= r.castle * 2) return 'Для новых участков улучшите замок';
      if (r.gold < cost || freePeople(r) < 20) return `Нужно ${cost}💰 и 20 свободных людей`;
      r.gold -= cost;
      r.land = { ...r.land, [a]: (r.land?.[a] || 0) + 1 };
      await r.save();
    }
    return show(id, msgId, `🌾 <b>Ваши угодья</b> ${landCount(r)}/${r.castle * 2}\nКаждый клочок земли может накормить или обогатить дом.\n\n${Object.entries(LAND).map(([k, n]) => `${n}: ${r.land?.[k] || 0} (+15${RES[k]}/мин каждый)`).join('\n')}\n\nНовый участок: ${200 * (landCount(r) + 1)}💰, 20 людей`,
      [Object.entries(LAND).map(([k, n]) => btn(`➕ ${n}`, `land:${k}`)), back], 'land');
  }

  if (cmd === 'world') {
    return show(id, msgId, '🤝 <b>Дела за стенами</b>\nТорг, письма соседям и общий труд на благо края.', [[btn('🛒 Рынок', 'market'), btn('✉️ Соседи', 'near')], [btn('🌉 Общая стройка', 'work'), btn('🛡️ Союзы', 'ally')], back], 'near');
  }

  if (cmd === 'sell') {
    if (!a) return show(id, msgId, 'Что продать? Партия: 200 штук.', [['wood', 'stone', 'food'].map((k) => btn(RES[k], `sell:${k}`)), back], 'market');
    if (!['wood', 'stone', 'food'].includes(a)) return;
    if (!b) return show(id, msgId, `За сколько отдать 200${RES[a]}?`, [[100, 200, 300].map((n) => btn(`${n}💰`, `sell:${a}:${n}`)), back], 'market');
    if (![100, 200, 300].includes(Number(b))) return;
    if (r[a] < 200) return 'Не хватает товара';
    if (await Lot.countDocuments({ seller: id }) >= 3) return 'Не больше 3 лотов сразу';
    r[a] -= 200;
    await r.save();
    await Lot.create({ seller: id, res: a, amount: 200, price: Number(b) });
    cmd = 'market';
  }

  if (cmd === 'buy') {
    const lot = await Lot.findByIdAndDelete(a);
    if (!lot) return 'Уже продано';
    const own = lot.seller === id;
    if (!own && r.gold < lot.price) {
      await Lot.create(lot.toObject());
      return 'Не хватает золота';
    }
    if (!own) {
      r.gold -= lot.price;
      later(lot.seller, (o) => { o.gold += lot.price; });
      tell(lot.seller, `💰 ${me} купил ваш товар за ${lot.price}💰`, [], 'market');
    }
    r[lot.res] += lot.amount;
    await r.save();
    cmd = 'market';
  }

  if (cmd === 'market') {
    const mine = await Lot.find({ seller: id }).sort({ _id: -1 });
    const others = await Lot.find({ seller: { $ne: id } }).sort({ _id: -1 }).limit(8);
    const lots = [...mine, ...others];
    return show(id, msgId, `🛒 <b>Торговая площадь</b>\n${lots.length ? 'Нажмите, чтобы купить. Свой лот снимается.' : 'Пока пусто.'}\nУ вас ${r.gold}💰`,
      [...lots.map((l) => [btn(`${l.seller === id ? '↩️ Снять' : '🛍️'} ${l.amount}${RES[l.res]} за ${l.price}💰`, `buy:${l._id}`)]), [btn('📤 Продать', 'sell')], back], 'market');
  }

  if (cmd === 'near') {
    const list = await Realm.aggregate([
      { $match: { step: 'done', banned: { $ne: true }, region: r.region, _id: { $ne: id } } },
      { $sample: { size: 8 } }
    ]);
    return show(id, msgId, list.length ? '✉️ <b>Знамёна соседей</b>\nС кем говорить будете?' : 'Вокруг лишь пустые земли. Позовите друга стать соседом!',
      [...list.map((o) => [btn(`${o.crest} ${o.house}`, `lord:${o._id}`)]), back], 'near');
  }

  if (['lord', 'gift', 'write', 'war', 'scout'].includes(cmd)) {
    const o = await Realm.findById(Number(a));
    if (!o || o._id === id || o.region !== r.region) return 'Сосед не найден';
    if (['war', 'scout'].includes(cmd) && r.union && o.union === r.union) return 'Это ваш союзник';
    const friends = o.union ? await Realm.find({ union: o.union, _id: { $ne: o._id } }, { army: 1 }) : [];
    const aid = Math.floor(friends.reduce((sum, p) => sum + (p.army || 0), 0) * 0.1);
    const defence = (o.army || 0) + (o.walls || 0) * 15 + aid;
    if (cmd === 'scout') {
      if (r.gold < 100) return 'Лазутчику нужно 100💰';
      r.gold -= 100;
      await r.save();
      const chance = Math.round(100 * (r.army || 0) / ((r.army || 0) + defence + 10));
      return `🕵️ Лазутчик доносит: воинов ${o.army || 0}, стены ${o.walls || 0} ур., подмога союзников ${aid}. Шанс взять их сейчас: ${chance}%`;
    }
    if (cmd === 'write') {
      r.letterTo = o._id;
      await r.save();
      return show(id, msgId, '🪶 Писарь готов. Продиктуйте письмо одним сообщением.', [back], 'letter');
    }
    if (cmd === 'gift') {
      if (!RES[b] || r[b] < 100) return 'Не хватает';
      r[b] -= 100;
      await r.save();
      later(o._id, (x) => { x[b] += 100; });
      tell(o._id, `🎁 К воротам прибыл обоз: ${me} шлёт вам 100${RES[b]}`, [], 'gift', 'like');
      return 'Обоз с дарами выехал из ворот';
    }
    if (cmd === 'war') {
      if (!(r.army >= 20)) return 'Для похода нужно 20 воинов';
      if (r.warAt > Date.now()) return 'Войско ещё не оправилось от похода';
      if (o.shield > Date.now()) return 'Этот дом пока под защитой сюзерена';
      const win = Math.random() < r.army / (r.army + defence + 10);
      r.army -= Math.ceil(r.army * (win ? 0.1 : 0.25));
      r.warAt = Date.now() + 600000;
      r.shield = 0;
      if (win) r.mood = Math.min(100, moodOf(r) + 5);
      const loot = {};
      if (win) for (const k in RES) { loot[k] = Math.floor(o[k] * (0.1 - (o.walls || 0) * 0.01)); r[k] += loot[k]; }
      await r.save();
      later(o._id, (x) => {
        x.shield = Date.now() + 1800000;
        x.mood = Math.max(0, Math.min(100, moodOf(x) + (win ? -10 : 5)));
        for (const k in loot) x[k] = Math.max(0, x[k] - loot[k]);
        if (win) x.army = Math.floor((x.army || 0) * 0.9);
      });
      tell(o._id, win ? `🔥 <b>Набат!</b> ${me} прорвался к амбарам и увёз часть добра ваших людей.` : `🛡️ <b>Стены выстояли!</b> ${me} отступил ни с чем.`, [], win ? 'lose' : 'win', win ? 'fire' : 'like');
      return show(id, msgId, win ? `⚔️ <b>Ваше знамя победило!</b>\nДобыча: ${price(loot)}` : '🛡️ <b>Штурм отбит.</b>\nНе все вернулись домой.', [back], win ? 'win' : 'lose', win ? 'fire' : 'down');
    }
    return show(id, msgId, `${o.crest} <b>Дом ${esc(o.house)}</b>\n<i>«${esc(o.motto)}»</i>\n${CASTLES[o.castle - 1]} «${o.holding}»`,
      [[btn('✉️ Письмо', `write:${o._id}`), btn('🕵️ Разведка 100💰', `scout:${o._id}`), btn('⚔️ Поход', `war:${o._id}`)], ['food', 'wood', 'gold'].map((k) => btn(`🎁 100${RES[k]}`, `gift:${o._id}:${k}`)), back], 'near');
  }

  if (cmd === 'work') {
    const key = { _id: r.region };
    let w = await Work.findOneAndUpdate(key, { $setOnInsert: { level: 0, wood: 0, stone: 0 } }, { upsert: true, new: true });
    if (a === 'give') {
      if (r.wood < 100 || r.stone < 100) return 'Нужно 100🪵 и 100🪨';
      r.wood -= 100;
      r.stone -= 100;
      r.given = (r.given || 0) + 1;
      await r.save();
      w = await Work.findOneAndUpdate(key, { $inc: { wood: 100, stone: 100 } }, { new: true });
      const goal = 1000 * (w.level + 1);
      if (w.wood >= goal) {
        w = await Work.findOneAndUpdate({ ...key, level: w.level }, { $inc: { level: 1, wood: -goal, stone: -goal } }, { new: true }) || w;
      }
    }
    works.set(r.region, w.level);
    return show(id, msgId, `🌉 <b>Великая стройка края</b>\nДома трудятся сообща.\nУровень ${w.level}: всем лордам +${w.level * 15}💰/мин\nСобрано ${w.wood} из ${1000 * (w.level + 1)} дерева и камня`,
      [[btn('Внести 100🪵 100🪨', 'work:give')], back], 'work');
  }
}

function change(r, effects) {
  for (const [k, v] of Object.entries(effects)) {
    r[k] = k === 'mood' ? Math.max(0, Math.min(100, moodOf(r) + v)) : Math.max(0, (r[k] || 0) + v);
  }
}

// --- ЭКРАНЫ ---
async function home(r, msgId, news = '', image, effect) {
  const w = await wallet(r._id);
  const { name: region, greatHouse: lord } = REGIONS[r.region];
  const g = income(r);
  const stock = Object.keys(RES).map((k) => `${RES[k]} ${r[k]} (${g[k] >= 0 ? '+' : ''}${Math.round(g[k])}/мин)`);
  const quest = QUESTS[r.quest || 0];
  const keys = [
    [btn('🏰 Стройка', 'build'), btn('🏘️ Деревни', 'villages')],
    [btn('⚔️ Дружина', 'army'), btn('🌾 Земли', 'land')],
    [btn('🤝 Мир', 'world'), btn('📜 Указы', 'tax')],
    [btn('💎 Лавка', 'shop'), btn('🔄 Обновить', 'home')],
    [btn('🏆 Рейтинг', 'top'), btn('🆘 Поддержка', 'support')]
  ];
  if (r._id === ADMIN_ID) {
    keys.push([btn('👑 Админ-панель', 'adm:menu')]);
  }
  if (r.event >= 0 && r.event !== null && r.event !== undefined) {
    keys.unshift([btn('❗ Вас ждут у ворот', 'event')]);
  }
  if (r.daily !== today()) keys.unshift([btn('🎁 Награда дня', 'daily')]);
  if (r.job) keys.unshift(speedBtn(r));
  const task = quest ? `\n\n📜 ${quest[0]} (награда 300💰 3💎)` : '';
  const job = r.job ? `\n\n🔨 Мастера трудятся: ${r.job.title}, ещё ${Math.max(1, Math.ceil((r.job.end - Date.now()) / 1000))} сек` : '';
  const mood = !r.food ? '«Амбары пусты, ваша милость. Дети плачут от голода».'
    : g.food < 0 ? '«Зерно тает. Если не вмешаться, придёт голод».'
    : r.bandits ? '«Разбойники грабят дороги. Люди боятся выходить в поле».'
    : season() === 3 ? '«Зима сурова, но пока в очагах есть огонь».'
    : '«В ваших землях спокойно. Люди трудятся и славят дом».';
  return show(r._id, msgId,
    `${news}${r.crest} <b>Дом ${esc(r.house)}</b>${w.title ? `, ${w.title}` : ''}\n<i>«${esc(r.motto)}»</i>\n💎 Алмазы: ${w.gems}\n\n🏰 ${CASTLES[r.castle - 1]} «${r.holding}»\n${SEASONS[season()]}\n🕯️ <i>${mood}</i>\n🗺️ ${region}, сюзерен: ${lord}\n👥 Подданных: ${r.pop} (без дела ${freePeople(r)})\nНарод ${moodText(moodOf(r))} (${Math.round(moodOf(r))}/100)\n🧱 Стены: ${r.walls || 0}/5\n\n${stock.join('\n')}\nАмбары и склады: до ${cap(r)}\n⚔️ Под знаменем: ${r.army || 0}${r.bandits ? `\n🥷 Разбойников в округе: ${r.bandits} (грабят часть дохода)` : ''}${job}${task}`,
    keys, image || (news.includes('разбойники грабят') || news.includes('бросили знамя') ? 'hunger' : `castle${r.castle}`), effect);
}

function buildScreen(r, msgId) {
  const list = ['castle', 'houses', 'walls', 'store', 'mill', 'fair'].map((t) => [t, plan(r, t)]).filter(([, p]) => p);
  return show(r._id, msgId,
    `🏰 <b>Совет мастеров</b>\nЧто повелите возвести? Рук хватает лишь на одну стройку.\n\n${list.map(([, p]) => `${p.title}: ${price(p.cost)}, ${p.min * 20} сек`).join('\n')}`,
    [...(r.job ? [speedBtn(r)] : []), ...list.map(([t, p]) => [btn(p.title, `b:${t}`)]), back], 'build');
}

function villageScreen(r, msgId) {
  const lines = r.villages.map((v, i) => {
    const p = plan(r, 'village', i);
    return `<b>${v.name}</b>: ${SPECS[v.spec][0]}, уровень ${v.level}\nУлучшить: ${price(p.cost)}, ${p.min * 20} сек`;
  });
  const keys = r.villages.map((v, i) => [btn(`⬆️ ${v.name}`, `b:village:${i}`), btn('🔁 Занятие', `spec:${i}`)]);
  if (r.villages.length < 3) keys.push([btn('➕ Новая деревня', 'b:new')]);
  return show(r._id, msgId, `🏘️ <b>Ваши деревни</b>\nЗдесь живут те, кто кормит ваш дом.\n\n${lines.join('\n\n')}`, [...keys, back], 'village');
}

// --- СОЗДАНИЕ ДОМА ---
function ask(r, msgId) {
  if (r.step === 'name') return show(r._id, null, '👑 Старый лорд умер, не оставив наследника. Люди у ворот ждут нового господина.\n\nНазовите свой дом, ваша милость (одно название).', [], 'start');
  if (r.step === 'motto') return show(r._id, null, '📜 Летописец обмакнул перо: «Какие слова начертать на вашем знамени?»\n\nНапишите девиз дома.', [], 'start');
  if (r.step === 'crest') {
    return show(r._id, null, '🛡️ Швеи ждут: какой знак вышить на знамени?',
      [CRESTS.slice(0, 4), CRESTS.slice(4)].map((row) => row.map((c) => btn(c, `crest:${c}`))), 'start');
  }
  return show(r._id, msgId, '🗺️ Перед вами карта. Где встанет ваш дом? Значок показывает, чем богата земля.',
    REGIONS.map((x, i) => [btn(`${x.name} ${RES[x.resource]}`, `region:${i}`)]), 'start');
}

async function settle(r, i) {
  const taken = new Set(await Realm.distinct('place', { region: String(i) }));
  const names = REGIONS[i].holdings;
  let n = 0;
  while (taken.has(`${i}-${n}`)) n++;
  const holdingName = names[n] || `Удел №${n + 1}`;

  Object.assign(r, {
    step: 'done',
    region: String(i),
    shield: Date.now() + 3600000,
    place: `${i}-${n}`,
    holding: holdingName,
    wood: 600,
    stone: 500,
    food: 800,
    gold: 1000,
    pop: 500,
    castle: 1,
    houses: 0,
    store: 1,
    last: Date.now(),
    activeAt: Date.now(),
    villages: [{ name: VILLAGES[0], spec: 'food', level: 1 }, { name: VILLAGES[1], spec: 'wood', level: 1 }]
  });
  await r.save();
  return true;
}

// --- АДМИН-ПАНЕЛЬ И КОМАНДЫ ---
async function adminScreen(chatId, msgId) {
  const now = Date.now();
  const total = await Realm.countDocuments();
  const activePlayers = await Realm.countDocuments({ step: 'done' });
  const onlineList = await Realm.find({ activeAt: { $gte: now - 5 * 60000 } }).sort({ activeAt: -1 }).limit(15);
  const dayCount = await Realm.countDocuments({ activeAt: { $gte: now - 24 * 3600000 } });
  const bannedCount = await Realm.countDocuments({ banned: true });

  const onlineNames = onlineList.length
    ? onlineList.map((p) => `• ${p.crest || '👤'} ${esc(p.house || 'Без дома')} (<code>${p._id}</code>)`).join('\n')
    : 'Никого нет';

  const text =
    `👑 <b>Панель администратора</b>\n\n` +
    `👥 Всего запустили бота: <b>${total}</b>\n` +
    `🏰 Создали дом: <b>${activePlayers}</b>\n` +
    `🟢 Онлайн (за 5 мин): <b>${onlineList.length}</b>\n` +
    `📅 Активны за 24 часа: <b>${dayCount}</b>\n` +
    `🚫 В бане: <b>${bannedCount}</b>\n\n` +
    `<b>Сейчас в игре:</b>\n${onlineNames}`;

  const keys = [
    [btn('👥 Игроки', 'adm:list:0'), btn('🔎 Найти по ID', 'adm:find')],
    [btn('🎁 Раздать всем', 'adm:pick:all'), btn('📢 Рассылка', 'adm:send')],
    [btn('⭐ Платежи', 'adm:pays'), btn('🏆 Топ-10', 'adm:top')],
    [btn('🔄 Обновить', 'adm:menu')],
    back
  ];

  return show(chatId, msgId, text, keys);
}

async function adminTop(chatId, msgId) {
  const top = await Realm.find({ step: 'done' }).sort({ castle: -1, gold: -1 }).limit(10);
  const lines = top.length
    ? top.map((p, idx) => `${idx + 1}. ${p.crest} <b>${esc(p.house)}</b> — ${CASTLES[p.castle - 1]}, ${p.gold}💰, ⚔️${p.army || 0} (<code>${p._id}</code>)`).join('\n')
    : 'Пока нет домов';

  return show(chatId, msgId, `🏆 <b>Топ-10 домов по развитию</b>\n\n${lines}`, [[btn('🔙 В админку', 'adm:menu')], back]);
}

async function adminPlayerCard(chatId, msgId, targetId) {
  const p = await Realm.findById(targetId);
  if (!p) return show(chatId, msgId, `❌ Игрок с ID <code>${targetId}</code> не найден.`, [[btn('🔙 В админку', 'adm:menu')]]);

  const regName = p.region !== undefined && REGIONS[p.region] ? REGIONS[p.region].name : 'Не выбран';
  const lastSeen = p.activeAt ? `${Math.max(0, Math.floor((Date.now() - p.activeAt) / 60000))} мин назад` : 'Неизвестно';

  const w = await wallet(p._id);
  const text =
    `🔎 <b>Карточка игрока</b>\n\n` +
    `ID: <code>${p._id}</code>\n` +
    `Дом: ${p.crest || '👤'} <b>${esc(p.house || 'Не создан')}</b>\n` +
    `Край: ${regName} (${p.holding || '-'})\n` +
    `Замок: ${CASTLES[(p.castle || 1) - 1]} (ур. ${p.castle || 1})\n` +
    `Население: ${p.pop || 0} | Войско: ${p.army || 0}\n` +
    `Ресурсы: ${p.wood || 0}🪵 ${p.stone || 0}🪨 ${p.food || 0}🌾 ${p.gold || 0}💰\n` +
    `Алмазы: ${w.gems}💎\n` +
    `Был в сети: ${lastSeen}\n` +
    `Статус: ${p.banned ? '🚫 ЗАБАНЕН' : '✅ Активен'}`;

  const keys = [
    [btn('🎁 Выдать или забрать', `adm:pick:${p._id}`)],
    [btn('🏰 +1 замок', `adm:castle:${p._id}`), btn('⚡ Достроить', `adm:finish:${p._id}`), btn('🕊️ Защита 24ч', `adm:shield:${p._id}`)],
    [p.banned ? btn('✅ Разбанить', `adm:unban:${p._id}`) : btn('🚫 Забанить', `adm:ban:${p._id}`), btn('🗑️ Сбросить дом', `adm:wipe:${p._id}`)],
    [btn('👥 К списку', 'adm:list:0'), btn('🔙 В админку', 'adm:menu')]
  ];

  return show(chatId, msgId, text, keys);
}

async function broadcast(chatId, messageText) {
  const players = await Realm.find({}, { _id: 1 });
  await bot.sendMessage(chatId, `⏳ Начинаю рассылку для ${players.length} игроков...`);

  let sent = 0;
  let failed = 0;

  for (const p of players) {
    try {
      await bot.sendMessage(p._id, `📢 <b>Весть от короны</b>\n\n${esc(messageText)}`, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [back] }
      });
      sent++;
    } catch (e) {
      failed++;
    }
    await new Promise((res) => setTimeout(res, 40));
  }

  return bot.sendMessage(chatId, `✅ <b>Рассылка завершена!</b>\nДоставлено: <b>${sent}</b>\nНе доставлено: <b>${failed}</b>`, { parse_mode: 'HTML' });
}

const GIVE = { gems: '💎 Алмазы', gold: '💰 Золото', wood: '🪵 Дерево', stone: '🪨 Камень', food: '🌾 Еда', army: '⚔️ Воины' };
let adminInput = null, adminDraft = null;

async function giveTo(target, field, n) {
  if (field === 'gems') {
    const w = await wallet(target);
    await earn(target, Math.max(n, -w.gems));
  } else {
    const p = await Realm.findById(target);
    if (!p) return false;
    p[field] = Math.max(0, (p[field] || 0) + n);
    await p.save();
  }
  if (n > 0) await tell(target, `🎁 <b>Дар короны!</b>\n+${n} ${GIVE[field]}`, [back], 'gift', 'party');
  return true;
}

async function refund(p) {
  if (!p || p.refunded) return 'Платёж не найден или уже возвращён';
  await bot._request('refundStarPayment', { form: { user_id: p.user, telegram_payment_charge_id: p._id } });
  p.refunded = true;
  await p.save();
  await earn(p.user, -p.gems);
  return 'Звёзды возвращены, алмазы списаны';
}

async function adminButton(id, msgId, a, b, c, d) {
  const toMenu = [btn('🔙 В админку', 'adm:menu')];
  const target = Number(b);
  if (a === 'menu') return adminScreen(id, msgId);
  if (a === 'top') return adminTop(id, msgId);
  if (a === 'card') return adminPlayerCard(id, msgId, target);
  if (a === 'list') {
    const page = target || 0;
    const list = await Realm.find({ step: 'done' }).sort({ activeAt: -1 }).skip(page * 8).limit(9);
    const nav = [...(page ? [btn('⬅️', `adm:list:${page - 1}`)] : []), ...(list.length > 8 ? [btn('➡️', `adm:list:${page + 1}`)] : [])];
    return show(id, msgId, `👥 <b>Игроки</b>, страница ${page + 1}`,
      [...list.slice(0, 8).map((p) => [btn(`${p.banned ? '🚫' : p.crest} ${p.house}`, `adm:card:${p._id}`)]), nav, toMenu]);
  }
  if (a === 'find' || a === 'send') {
    adminInput = a;
    return show(id, msgId, a === 'find' ? 'Пришлите ID игрока.' : 'Пришлите текст рассылки. Перед отправкой я покажу его вам.', [toMenu]);
  }
  if (a === 'sendyes') {
    if (!adminDraft) return 'Черновика нет';
    const text = adminDraft;
    adminDraft = null;
    broadcast(id, text).catch((e) => console.log('Ошибка рассылки:', e.message));
    return 'Рассылка началась';
  }
  if (a === 'pick') {
    const keys = Object.entries(GIVE).map(([k, n]) => btn(n, `adm:amt:${b}:${k}`));
    return show(id, msgId, b === 'all' ? 'Что раздать всем?' : `Что выдать игроку <code>${b}</code>?`, [keys.slice(0, 3), keys.slice(3), toMenu]);
  }
  if (a === 'amt' && GIVE[c]) {
    const sizes = c === 'gems' ? [5, 25, 100, 500] : c === 'army' ? [10, 50, 100, 500] : [100, 500, 1000, 5000];
    return show(id, msgId, `${GIVE[c]}: сколько?`,
      [sizes.map((n) => btn(`+${n}`, `adm:do:${b}:${c}:${n}`)), ...(b === 'all' ? [] : [sizes.map((n) => btn(`−${n}`, `adm:do:${b}:${c}:-${n}`))]), toMenu]);
  }
  if (a === 'do' && GIVE[c]) {
    if (b === 'all') return show(id, msgId, `Выдать всем игрокам +${d} ${GIVE[c]}?`, [[btn('✅ Да, раздать', `adm:all:all:${c}:${d}`)], toMenu]);
    if (!await giveTo(target, c, Number(d))) return 'Игрок не найден';
    await adminPlayerCard(id, msgId, target);
    return 'Готово';
  }
  if (a === 'all' && GIVE[c]) {
    await adminScreen(id, msgId); // убирает кнопку подтверждения
    const players = await Realm.find({ step: 'done' }, { _id: 1 });
    for (const p of players) await giveTo(p._id, c, Number(d));
    return `Роздано игрокам: ${players.length}`;
  }
  if (a === 'pays') {
    const list = await Payment.find().sort({ at: -1 }).limit(8);
    const all = await Payment.find({ refunded: { $ne: true } });
    const lines = list.map((p) => `${p.refunded ? '↩️' : '⭐'} ${p.stars} от <code>${p.user}</code>`);
    return show(id, msgId, `⭐ <b>Платежи</b>\nВсего получено: ${all.reduce((sum, p) => sum + p.stars, 0)} звёзд\n\n${lines.join('\n') || 'Пока пусто'}`,
      [...list.filter((p) => !p.refunded).map((p) => [btn(`↩️ Вернуть ${p.stars}⭐ игроку ${p.user}`, `adm:rf:${p.at}`)]), toMenu]);
  }
  if (a === 'rf') return show(id, msgId, 'Точно вернуть звёзды за этот платёж?', [[btn('✅ Да, вернуть', `adm:rfyes:${b}`)], [btn('⭐ Назад', 'adm:pays')]]);
  if (a === 'rfyes') return refund(await Payment.findOne({ at: target }));

  const p = await Realm.findById(target);
  if (!p) return 'Игрок не найден';
  if (a === 'wipe') return show(id, msgId, `Удалить дом ${esc(p.house)}? Отменить это нельзя.`, [[btn('🗑️ Да, удалить', `adm:reset:${target}`)], [btn('Отмена', `adm:card:${target}`)]]);
  if (a === 'reset') {
    await Realm.findByIdAndDelete(target);
    await Lot.deleteMany({ seller: target });
    await adminScreen(id, msgId);
    return 'Прогресс игрока удалён';
  }
  if (a === 'ban' && target === ADMIN_ID) return 'Нельзя забанить себя';
  if (a === 'ban' || a === 'unban') p.banned = a === 'ban';
  if (a === 'shield') p.shield = Date.now() + 24 * 3600000;
  if (a === 'castle') {
    if (p.castle >= 5) return 'Уже максимальный замок';
    p.castle++;
  }
  if (a === 'finish') {
    if (!p.job) return 'Стройки нет';
    produce(p, Date.now());
    finish(p);
  }
  await p.save();
  await adminPlayerCard(id, msgId, target);
  return 'Готово';
}

async function onButton(id, msgId, data) {
  if (id === ADMIN_ID) adminInput = null;
  const r = await Realm.findById(id);
  if (!r) return 'Напишите /start';

  if (r.banned && id !== ADMIN_ID) {
    return '🚫 Ваш аккаунт заблокирован администратором.';
  }

  r.activeAt = Date.now();
  r.warnedAt = null;
  if (r.letterTo || r.supportMode || r.naming) {
    r.naming = false;
    r.letterTo = null;
    r.supportMode = false;
  }

  const [cmd, a, b, c] = data.split(':');

  if (cmd === 'adm') {
    if (id !== ADMIN_ID) return 'Нет доступа';
    return adminButton(id, msgId, a, b, c, data.split(':')[4]);
  }

  if (r.step !== 'done') {
    await r.save();
    if (cmd === 'crest' && r.step === 'crest' && CRESTS.includes(a)) {
      r.crest = a;
      r.step = 'region';
      await r.save();
      return ask(r, msgId);
    }
    if (cmd === 'region' && r.step === 'region' && REGIONS[a]) {
      try {
        await settle(r, Number(a));
      } catch (e) {
        if (e.code === 11000) return 'Попробуйте нажать ещё раз';
        throw e;
      }
      return home(r, msgId);
    }
    return ask(r);
  }

  const news = await update(r);
  if (cmd === 'top') {
    const top = await Realm.find({ step: 'done', banned: { $ne: true } }).sort({ castle: -1, pop: -1 }).limit(10);
    const titles = new Map((await Wallet.find({ _id: { $in: top.map((p) => p._id) } })).map((w) => [w._id, w.title]));
    const lines = top.map((p, i) => `${i + 1}. ${p.crest} <b>${esc(p.house)}</b>${titles.get(p._id) ? ` ${titles.get(p._id)}` : ''}: ${CASTLES[p.castle - 1]}, 👥 ${p.pop}`);
    return show(id, msgId, `🏆 <b>Великие дома</b>\nЧьи знамёна выше всех?\n\n${lines.join('\n')}`, [back], 'rating');
  }
  if (cmd === 'tax') {
    if (TAXES[a]) {
      r.tax = Number(a);
      await r.save();
    }
    return show(id, msgId, `📜 <b>Указ о податях</b>\nСейчас: ${TAXES[r.tax ?? 1][0].toLowerCase()}. Народ ${moodText(moodOf(r))}.\n\nЛёгкие подати радуют людей и приводят новых. Тяжкие наполняют казну, но народ озлобится и начнёт уходить. Довольные люди трудятся усерднее.`,
      [TAXES.map((t, i) => btn(t[0], `tax:${i}`)), back], 'tax');
  }
  if (cmd === 'daily') {
    const day = today();
    if (r.daily === day) return 'Сегодня награда уже получена';
    r.streak = r.daily === day - 1 ? Math.min(7, (r.streak || 0) + 1) : 1;
    r.daily = day;
    const n = 100 * r.streak;
    change(r, { gold: n, food: n });
    const gems = r.streak === 7 ? 5 : 1;
    await earn(id, gems);
    await r.save();
    return home(r, msgId, `🎁 Подданные принесли дань, день ${r.streak}: +${n}💰 +${n}🌾 +${gems}💎\n\n`, 'daily', 'party');
  }
  if (['support', 'land', 'world', 'market', 'sell', 'buy', 'near', 'lord', 'gift', 'write', 'war', 'scout', 'work', 'ally'].includes(cmd)) {
    return extra(r, msgId, cmd, a, b, c);
  }
  if (cmd === 'event' && EVENTS[r.event]) {
    const [text, ...choices] = EVENTS[r.event];
    return show(id, msgId, `❗ ${text}`, [choices.map((c, i) => btn(c[0], `do:${r.event}:${i}`))], 'gate');
  }
  if (cmd === 'do' && r.event === Number(a)) {
    const [, effects, result] = EVENTS[a][Number(b) + 1];
    if (effects.gold < 0 && r.gold < -effects.gold) return 'Не хватает золота';
    if (effects.food < 0 && r.food < -effects.food) return 'Не хватает еды';
    change(r, effects);
    r.event = null;
    r.eventAt = Date.now() + 90000;
    await r.save();
    return home(r, msgId, `❗ ${result}\n\n`, 'gate');
  }
  if (cmd === 'army' || cmd === 'hire' || cmd === 'raid') {
    let note = '', image = 'battle', effect;
    if (cmd === 'hire') {
      if (r.gold < 150 || r.food < 100 || freePeople(r) < 10) return 'Нужно 150💰, 100🌾 и 10 свободных людей';
      change(r, { gold: -150, food: -100, pop: -10 });
      r.army = (r.army || 0) + 10;
    }
    if (cmd === 'raid') {
      const wait = Math.ceil(((r.raidAt || 0) - Date.now()) / 1000);
      if (wait > 0) return `Воины перевязывают раны, ещё ${wait} сек`;
      if (!(r.army >= 10)) return 'Нельзя слать людей на смерть: нужно хотя бы 10 воинов';
      const win = Math.random() < Math.max(0.1, Math.min(0.9, 0.4 + (r.army - (r.bandits || 0) / 2) / 100));
      const lost = Math.ceil(r.army * (win ? 0.05 : 0.25));
      if (win) r.bandits = Math.max(0, (r.bandits || 0) - r.army);
      r.army -= lost;
      r.raidAt = Date.now() + 60000;
      image = win ? 'win' : 'lose';
      if (r.gemDay !== today()) { r.gemDay = today(); r.gemCount = 0; }
      const gem = win && r.gemCount < 3;
      if (gem) { r.gemCount++; await earn(id, 1); }
      effect = win ? 'fire' : 'down';
      if (win) change(r, { gold: 250, wood: 150, stone: 150 });
      note = win ? `Дороги снова безопасны! +250💰 +150🪵 +150🪨. Потери: ${lost}${gem ? ' +1💎' : ''}` : `Разбойники взяли верх. Не вернулись домой: ${lost}`;
    }
    await r.save();
    await show(id, msgId, `${note ? `${note}\n\n` : ''}⚔️ <b>Ваша дружина</b>: ${r.army || 0} мечей\n\nОни присягнули защищать ваших людей, но верность держится на хлебе.\nНабрать 10 воинов: 150💰 100🌾. Чем больше войско, тем вернее победа над разбойниками.`,
      [[btn('➕ Набрать 10', 'hire'), btn('🗡️ На разбойников', 'raid')], back], image, effect);
    return;
  }
  if (cmd === 'shop') return shop(r, msgId, a, b);
  if (cmd === 'build') return buildScreen(r, msgId);
  if (cmd === 'villages') return villageScreen(r, msgId);

  if (cmd === 'spec' && r.villages[a]) {
    return show(id, msgId, `Староста деревни ${r.villages[a].name} ждёт приказа: чем заняться людям? Перемены стоят 300💰.`,
      [...Object.entries(SPECS).map(([k, s]) => [btn(s[0], `set:${a}:${k}`)]), back]);
  }
  if (cmd === 'set' && r.villages[a] && SPECS[b]) {
    if (r.villages[a].spec === b) return 'Она этим уже занята';
    if (r.gold < 300) return 'Не хватает золота';
    r.gold -= 300;
    r.villages[a].spec = b;
    await r.save();
    return villageScreen(r, msgId);
  }
  if (cmd === 'b') {
    if (r.job) return 'Мастера ещё не закончили прошлую работу';
    const p = plan(r, a, Number(b));
    if (!p) return 'Это пока нельзя построить';
    if (p.block) return p.block;
    if (Object.entries(p.cost).some(([k, v]) => r[k] < v)) return `Нужно ${price(p.cost)}`;
    for (const [k, v] of Object.entries(p.cost)) r[k] -= v;
    r.job = { type: a, i: Number(b), spec: 'food', title: p.title, end: Date.now() + p.min * 20000 };
    await r.save();
    return home(r, msgId);
  }
  return home(r, msgId, news);
}

async function onMessage(m) {
  const id = m.chat.id;
  const text = m.text.trim();

  // Ответ администратора игроку через Reply
  if (id === ADMIN_ID && m.reply_to_message) {
    const src = m.reply_to_message.text || '';
    const match = src.match(/ID:\s*(\d+)/);
    if (match) {
      const targetId = Number(match[1]);
      await tell(targetId, `💬 <b>Ответ от поддержки:</b>\n${esc(text)}`, [[btn('🏰 В замок', 'home')]]);
      return bot.sendMessage(id, '✅ Ответ отправлен игроку.');
    }
  }

  if (id === ADMIN_ID && adminInput && !text.startsWith('/')) {
    const mode = adminInput;
    adminInput = null;
    if (mode === 'find') return adminPlayerCard(id, null, Number(text) || 0);
    adminDraft = text;
    return bot.sendMessage(id, `📢 <b>Весть от короны</b>\n\n${esc(text)}`, { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[btn('✅ Отправить всем', 'adm:sendyes')], [btn('Отмена', 'adm:menu')]] } });
  }

  // Текстовые команды админа
  if (id === ADMIN_ID) {
    if (text === '/admin' || text === '/stats') {
      return adminScreen(id, null);
    }
    if (text.startsWith('/player')) {
      const targetId = Number(text.split(/\s+/)[1]);
      if (!targetId) return bot.sendMessage(id, 'Укажите ID игрока: <code>/player 123456789</code>', { parse_mode: 'HTML' });
      return adminPlayerCard(id, null, targetId);
    }
    if (text.startsWith('/gems')) {
      const [, target, n] = text.split(/\s+/).map(Number);
      if (!target || !n) return bot.sendMessage(id, 'Формат: /gems ID количество');
      await earn(target, n);
      return bot.sendMessage(id, '✅ Алмазы начислены.');
    }
    if (text.startsWith('/refund')) {
      const p = await Payment.findById(text.split(/\s+/)[1]);
      if (!p || p.refunded) return bot.sendMessage(id, 'Платёж не найден или уже возвращён.');
      await bot._request('refundStarPayment', { form: { user_id: p.user, telegram_payment_charge_id: p._id } });
      p.refunded = true;
      await p.save();
      await earn(p.user, -p.gems);
      return bot.sendMessage(id, '✅ Звёзды возвращены, алмазы списаны.');
    }
    if (text.startsWith('/giveall')) {
      const [, field, rawAmount] = text.split(/\s+/);
      const amount = Number(rawAmount);
      const allowed = ['gold', 'wood', 'stone', 'food', 'army', 'pop'];
      if (!allowed.includes(field) || !amount) {
        return bot.sendMessage(id, 'Формат: <code>/giveall gold 500</code>\nДоступно: gold, wood, stone, food, army, pop', { parse_mode: 'HTML' });
      }
      await Realm.updateMany({ step: 'done' }, { $inc: { [field]: amount } });
      return bot.sendMessage(id, `✅ Всем активным игрокам начислено: <b>+${amount} ${field}</b>`, { parse_mode: 'HTML' });
    }
    if (text.startsWith('/give')) {
      const [, rawId, field, rawAmount] = text.split(/\s+/);
      const targetId = Number(rawId);
      const amount = Number(rawAmount);
      const allowed = ['gold', 'wood', 'stone', 'food', 'army', 'pop'];
      if (!targetId || !allowed.includes(field) || !amount) {
        return bot.sendMessage(id, 'Формат: <code>/give 123456789 gold 1000</code>\nДоступно: gold, wood, stone, food, army, pop', { parse_mode: 'HTML' });
      }
      const p = await Realm.findById(targetId);
      if (!p) return bot.sendMessage(id, 'Игрок не найден.');
      p[field] = Math.max(0, (p[field] || 0) + amount);
      await p.save();
      await tell(targetId, `🎁 <b>Подарок от короны!</b>\nВам начислено: +${amount} (${field})`, [back]);
      return bot.sendMessage(id, `✅ Игроку <code>${targetId}</code> начислено <b>+${amount} ${field}</b>`, { parse_mode: 'HTML' });
    }
    if (text.startsWith('/ban') || text.startsWith('/unban')) {
      const isBan = text.startsWith('/ban');
      const targetId = Number(text.split(/\s+/)[1]);
      if (!targetId || targetId === ADMIN_ID) return bot.sendMessage(id, 'Укажите корректный ID игрока.');
      const p = await Realm.findByIdAndUpdate(targetId, { banned: isBan });
      if (!p) return bot.sendMessage(id, 'Игрок не найден.');
      return bot.sendMessage(id, isBan ? `🚫 Игрок <code>${targetId}</code> заблокирован.` : `✅ Игрок <code>${targetId}</code> разблокирован.`, { parse_mode: 'HTML' });
    }
    if (text.startsWith('/reset')) {
      const targetId = Number(text.split(/\s+/)[1]);
      if (!targetId) return bot.sendMessage(id, 'Укажите ID игрока: <code>/reset 123456789</code>', { parse_mode: 'HTML' });
      await Realm.findByIdAndDelete(targetId);
      await Lot.deleteMany({ seller: targetId });
      return bot.sendMessage(id, `🗑️ Прогресс игрока <code>${targetId}</code> удалён.`, { parse_mode: 'HTML' });
    }
    if (text.startsWith('/send')) {
      const msg = text.replace(/^\/send\s*/, '').trim();
      if (!msg) return bot.sendMessage(id, 'Укажите текст после команды:\n<code>/send Всем привет! Обновление в игре.</code>', { parse_mode: 'HTML' });
      return broadcast(id, msg);
    }
  }

  let r = await Realm.findById(id);
  if (text === '/terms') {
    return bot.sendMessage(id, 'Алмазы это игровая валюта. Она действует только в этой игре, не обменивается на деньги и не пропадает при гибели дома. По вопросам оплаты и возврата: /paysupport');
  }
  if (text === '/paysupport') {
    if (!r) return bot.sendMessage(id, 'Напишите /start, затем снова /paysupport.');
    r.supportMode = true;
    await r.save();
    return bot.sendMessage(id, 'Опишите проблему с оплатой одним сообщением. Администратор ответит здесь.');
  }
  if (r?.banned && id !== ADMIN_ID) {
    return bot.sendMessage(id, '🚫 Ваш аккаунт заблокирован администратором.');
  }

  if (r) {
    r.activeAt = Date.now();
    r.warnedAt = null;
    await r.save();
  }

  if (text.startsWith('/start')) {
    if (!r) r = await Realm.create({ _id: id, step: 'name', activeAt: Date.now() });
    if (r.letterTo || r.supportMode || r.naming) {
      r.naming = false;
      r.letterTo = null;
      r.supportMode = false;
      await r.save();
    }
    if (r.step !== 'done') return ask(r);
    return home(r, null, await update(r));
  }

  // Отправка сообщения в техподдержку
  if (r?.supportMode) {
    r.supportMode = false;
    await r.save();
    if (ADMIN_ID) {
      const fromName = r.house ? `${r.crest} Дом ${esc(r.house)}` : esc(m.from.first_name || 'Игрок');
      await tell(
        ADMIN_ID,
        `🆘 <b>Обращение в поддержку</b>\nОт: ${fromName}\nID: <code>${id}</code>\n\n${esc(text.slice(0, 1000))}\n\n<i>Ответьте (Reply) на это сообщение, чтобы написать игроку.</i>`,
        [[btn('🔎 Открыть карточку игрока', `adm:card:${id}`)]]
      );
    }
    return bot.sendMessage(id, '✅ Ваше сообщение отправлено в поддержку! Ожидайте ответа.', {
      reply_markup: { inline_keyboard: [back] }
    });
  }

  if (r?.naming) {
    const name = text.trim();
    if (name.length < 3 || name.length > 24 || name.startsWith('/')) return bot.sendMessage(id, 'Название: от 3 до 24 символов.');
    r.naming = false;
    let reply = 'Союз не основан: не все условия выполнены.';
    let founded = false;
    if (canFound(r) && !r.union) {
      try {
        const u = await Union.create({ name, leader: id, members: [id], requests: [] });
        for (const [k, v] of Object.entries(UNION_COST)) r[k] -= v;
        founded = true;
        r.union = String(u._id);
        reply = `🛡️ Союз «${esc(name)}» основан. Ждите прошения от других домов.`;
      } catch (e) {
        if (e.code !== 11000) throw e;
        reply = 'Такое название уже занято. Откройте «Союзы» и попробуйте другое.';
      }
    }
    await r.save();
    return send(id, reply, [back], 'union', founded ? 'party' : undefined);
  }

  // Отправка письма соседу
  if (r?.letterTo) {
    const to = r.letterTo;
    r.letterTo = null;
    await r.save();
    await tell(to, `✉️ <b>Ворон принёс письмо от дома ${esc(r.house)}</b>\n${esc(text.slice(0, 500))}`, [], 'letter');
    return bot.sendMessage(id, '🐦 Ворон взмыл в небо.', { reply_markup: { inline_keyboard: [back] } });
  }

  if (!r || (r.step !== 'name' && r.step !== 'motto')) return;
  const value = text.trim();
  const max = r.step === 'name' ? 24 : 60;
  if (value.length < 2 || value.length > max || value.startsWith('/')) {
    return bot.sendMessage(id, `От 2 до ${max} символов.`);
  }
  if (r.step === 'name') {
    r.house = value;
    r.step = 'motto';
  } else {
    r.motto = value;
    r.step = 'crest';
  }
  await r.save();
  return ask(r);
}

// --- ФОНОВАЯ ПРОВЕРКА ЗАВЕРШЁННЫХ СТРОЕК ---
setInterval(async () => {
  try {
    const due = await Realm.find({ 'job.end': { $lte: Date.now() } }, { _id: 1 });
    for (const item of due) {
      inQueue(item._id, async () => {
        const r = await Realm.findById(item._id);
        if (!r || !r.job || r.job.end > Date.now()) return;
        const title = r.job.title;
        produce(r, r.job.end);
        finish(r);
        produce(r, Date.now());
        await r.save();
        await tell(r._id, `🔔 <b>Ваша милость, работа окончена!</b>\n${title}`, [[btn('🏰 В замок', 'home')]], 'done', 'like');
      }).catch(() => {});
    }
  } catch (e) {
    console.log('Ошибка фоновой проверки:', e.message);
  }
}, 10000);

const queues = new Map();

// --- ЗАБРОШЕННЫЕ ДОМА ---
// Удаление только после предупреждения, отправленного не меньше суток назад.
async function sweep() {
  const list = await Realm.find(
    { step: 'done', banned: { $ne: true }, _id: { $ne: ADMIN_ID }, activeAt: { $lte: Date.now() - (DAYS_AWAY - 1) * DAY } },
    { _id: 1 }
  );
  for (const { _id } of list) {
    await inQueue(_id, async () => {
      const r = await Realm.findById(_id);
      const now = Date.now();
      if (!r || r.activeAt > now - (DAYS_AWAY - 1) * DAY) return;
      if (!r.warnedAt) {
        r.warnedAt = now;
        await r.save();
        await tell(_id, '🥷 <b>Ваша милость, вернитесь!</b>\nЛюди шепчутся, что лорд их бросил, а разбойники уже жгут костры у стен. Зайдите в течение суток, иначе владение разграбят и придётся начинать заново.', [[btn('🏰 В замок', 'home')]], 'warning');
      } else if (r.warnedAt <= now - DAY && r.activeAt <= now - DAYS_AWAY * DAY) {
        await Realm.findByIdAndDelete(_id);
        await Lot.deleteMany({ seller: _id });
        await tell(_id, `🔥 <b>Дом ${esc(r.house)} пал.</b>\nБез господина стены не устояли: деревни сожжены, люди рассеялись. Чтобы основать новый дом, напишите /start`, [], 'fall');
      }
    }).catch((e) => console.log('Ошибка очистки:', e.message));
  }
}
const runSweep = () => sweep().catch((e) => console.log('Ошибка очистки:', e.message));
function inQueue(id, task) {
  const run = (queues.get(id) || Promise.resolve()).then(task);
  queues.set(id, run.catch(() => {}));
  return run;
}

bot.on('pre_checkout_query', (q) => {
  const p = PACKS[q.invoice_payload];
  const ok = !!p && q.currency === 'XTR' && q.total_amount === p.stars;
  bot.answerPreCheckoutQuery(q.id, ok, ok ? {} : { error_message: 'Товар изменился, откройте лавку заново.' }).catch((e) => console.log('Ошибка оплаты:', e.message));
});

bot.on('message', (m) => {
  if (m.successful_payment) {
    return void inQueue(m.chat.id, () => onPaid(m)).catch((e) => console.log('Ошибка зачисления:', m.successful_payment.telegram_payment_charge_id, e.message));
  }
  if (!m.text || m.chat.type !== 'private') return;
  inQueue(m.chat.id, () => onMessage(m)).catch((e) => console.log('Ошибка текста:', e.message));
});

bot.on('callback_query', async (q) => {
  let note;
  try {
    note = await inQueue(q.message.chat.id, () => onButton(q.message.chat.id, q.message.message_id, q.data));
  } catch (e) {
    console.log('Ошибка кнопки:', e.message);
    note = 'Ошибка, попробуйте ещё раз';
  }
  bot.answerCallbackQuery(q.id, typeof note === 'string' ? { text: note, show_alert: true } : {}).catch(() => {});
});

bot.on('polling_error', (e) => console.log('Ошибка Telegram:', e.message));

mongoose.connect(MONGO_URI)
  .then(async () => {
    for (const w of await Work.find()) works.set(w._id, w.level);
    await bot.startPolling();
    console.log('🔥 Бот запущен!');
    runSweep();
    setInterval(runSweep, 3600000);
  })
  .catch((e) => {
    console.error('❌ Не удалось запустить:', e.message);
    process.exit(1);
  });
