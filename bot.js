const TelegramBot = require('node-telegram-bot-api');
const http = require('http');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

const TOKEN = process.env.BOT_TOKEN || '9234885623:AAEvLxYbgMQ3ZBTNOkSaXWDMSRFMHbbJdGc';
const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://sinuginpawa5_db_user:pawa007@cluster0.ssa8mlc.mongodb.net/lord_empire?retryWrites=true&w=majority';
http.createServer((q, r) => r.end('OK')).listen(process.env.PORT || 8080);

// Новая коллекция: старые данные не трогаются
const Realm = mongoose.model('Realm', new mongoose.Schema({
  _id: Number, step: String, house: String, motto: String, crest: String, region: String,
  place: { type: String, unique: true, sparse: true }, holding: String,
  wood: Number, stone: Number, food: Number, gold: Number,
  pop: Number, castle: Number, houses: Number, store: Number,
  villages: [{ _id: false, name: String, spec: String, level: Number }],
  army: Number, mill: Number, fair: Number, quest: Number, event: Number, eventAt: Number, raidAt: Number,
  job: { type: mongoose.Schema.Types.Mixed, default: null }, last: Number
}, { minimize: false }));

// --- МИР: [название, бонусный ресурс, дом, владения] ---
const REGIONS = [
  ['Студёный край', 'wood', 'Инеевы', 'Последний Рубеж,Сосновый Дол,Серые Холмы,Белый Берег'],
  ['Соляные острова', 'food', 'Солеваровы', 'Соляной Берег,Каменный Остров,Воронья Скала,Морской Предел'],
  ['Заречье', 'food', 'Бродовы', 'Три Переправы,Речной Предел,Зелёный Брод,Старый Мост'],
  ['Высокогорье', 'stone', 'Скальные', 'Каменный Перевал,Зелёная Долина,Соколиный Утёс,Тихие Воды'],
  ['Златогорье', 'gold', 'Златичи', 'Золотые Холмы,Рысий Ручей,Медный Край,Западный Дол'],
  ['Тучные долы', 'food', 'Нивины', 'Золотая Нива,Яблоневый Край,Южные Пашни,Тихий Сад'],
  ['Грозовое побережье', 'wood', 'Громовы', 'Громовой Мыс,Дубовый Лес,Скалистый Берег,Дождливый Дол'],
  ['Знойные пески', 'gold', 'Суховеевы', 'Красный Оазис,Песчаный Предел,Долина Пряностей,Южный Источник'],
  ['Венечная земля', 'gold', 'Корона', 'Черноводные Холмы,Княжий Лес,Серебряный Брод,Восточный Берег']
];
const RES = { wood: '🪵', stone: '🪨', food: '🌾', gold: '💰' };
const SPECS = { food: ['🌾 Хлебная', 30], wood: ['🌲 Лесная', 25], stone: ['⛏️ Горняцкая', 20], gold: ['⚖️ Торговая', 20] };
const CASTLES = ['Усадьба', 'Укреплённый двор', 'Замок', 'Крепость', 'Твердыня'];
const CRESTS = ['🐺', '🦅', '🐻', '🦌', '🐗', '🐍', '🌳', '⚔️'];
const VILLAGES = ['Ольховка', 'Каменка', 'Дубрава', 'Ключи', 'Заречная', 'Выселки'];

const bot = new TelegramBot(TOKEN, { polling: false });
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const btn = (text, callback_data) => ({ text, callback_data });
const back = [btn('🔙 В замок', 'home')];
const cap = (r) => r.store * 2000;
const freePeople = (r) => r.pop - r.villages.reduce((s, v) => s + v.level * 150, 0);
const price = (c) => Object.entries(c).map(([k, v]) => `${v}${RES[k]}`).join(' ');

async function show(id, msgId, text, keys = [], image) {
  const opts = { parse_mode: 'HTML', reply_markup: { inline_keyboard: keys } };
  const file = image && path.join(__dirname, `${image}.png`);
  if (file && fs.existsSync(file)) await bot.sendPhoto(id, file, { caption: text, ...opts });
  else await bot.sendMessage(id, text, opts);
  if (msgId) await bot.deleteMessage(id, msgId).catch(() => {});
}

// --- ХОЗЯЙСТВО (скорость тестовая: всё считается по минутам) ---
function income(r) {
  const g = { wood: 5, stone: 5, food: 5, gold: 5 };
  for (const k in g) g[k] *= r.castle;
  for (const v of r.villages) g[v.spec] += SPECS[v.spec][1] * v.level;
  g.food += (r.mill || 0) * 20;
  g.gold += (r.fair || 0) * 20;
  g[REGIONS[r.region][1]] *= 1.5;
  g.food -= r.pop / 50 + (r.army || 0) / 5;
  g.gold += r.pop / 100;
  return g;
}

function produce(r, until) {
  const minutes = Math.floor((until - r.last) / 60000);
  if (minutes < 1) return;
  for (const [k, v] of Object.entries(income(r))) {
    const next = r[k] + Math.round(v * minutes);
    r[k] = Math.max(0, v > 0 ? Math.min(next, Math.max(cap(r), r[k])) : next);
  }
  r.last += minutes * 60000;
}

function finish(r) {
  const j = r.job;
  if (j.type === 'castle') r.castle++;
  if (j.type === 'houses') { r.houses++; r.pop += 100; }
  if (j.type === 'store') r.store++;
  if (j.type === 'mill' || j.type === 'fair') r[j.type] = (r[j.type] || 0) + 1;
  if (j.type === 'village') r.villages[j.i].level++;
  if (j.type === 'new') r.villages.push({ name: VILLAGES[r.villages.length], spec: j.spec, level: 1 });
  r.job = null;
}

// Досчитывает время отсутствия и возвращает сводку
async function update(r) {
  const before = { ...r.toObject() }, away = Date.now() - r.last, news = [];
  if (r.job && r.job.end <= Date.now()) {
    produce(r, r.job.end);
    news.push(`✅ Достроено: ${r.job.title}`);
    finish(r);
  }
  produce(r, Date.now());
  if ((r.event === null || r.event === undefined) && Date.now() >= (r.eventAt || 0)) r.event = Math.floor(Math.random() * EVENTS.length);
  const q = QUESTS[r.quest || 0];
  if (q && q[1](r)) {
    r.gold += 300; r.quest = (r.quest || 0) + 1;
    news.push(`🎖️ Поручение выполнено: ${q[0]}, +300💰`);
  }
  if (away > 600000) {
    const got = Object.keys(RES).map((k) => `${r[k] >= before[k] ? '+' : ''}${r[k] - before[k]}${RES[k]}`);
    news.push(`📦 Запасы: ${got.join(' ')}`);
    if (!r.food) news.push('⚠️ Еда кончилась! Нужна хлебная деревня.');
  }
  await r.save();
  return news.length ? `<b>📜 Пока вас не было</b>\n${news.join('\n')}\n\n` : '';
}

// --- ЧТО МОЖНО СТРОИТЬ ---
function plan(r, type, i) {
  if (type === 'castle') {
    if (r.castle >= 5) return null;
    return { title: CASTLES[r.castle], min: 3 * r.castle, cost: { wood: 400 * r.castle, stone: 400 * r.castle, gold: 300 * r.castle } };
  }
  if (type === 'houses') return { title: 'новые дома (+100 жителей)', min: 2, cost: { wood: 150 + 50 * r.houses, stone: 50 + 25 * r.houses } };
  if (type === 'store') return { title: 'склады побольше', min: 2 * r.store, cost: { wood: 200 * r.store, stone: 150 * r.store } };
  if (type === 'mill' || type === 'fair') {
    const n = (r[type] || 0) + 1;
    return { title: type === 'mill' ? 'мельница (+еда)' : 'ярмарка (+золото)', min: 2 * n, cost: { wood: 250 * n, stone: 150 * n } };
  }
  if (type === 'village') {
    const v = r.villages[i];
    if (!v) return null;
    const block = v.level > r.castle ? 'Сначала улучшите замок' : freePeople(r) < 150 ? 'Не хватает людей, постройте дома' : null;
    return { title: `${v.name}, уровень ${v.level + 1}`, min: 2 * v.level, block, cost: { wood: 200 * v.level, stone: 100 * v.level, food: 100 * v.level } };
  }
  if (type === 'new') {
    const block = r.castle < 3 ? 'Нужна ступень «Замок»' : r.villages.length >= 3 ? 'Земли под деревни заняты' : freePeople(r) < 150 ? 'Не хватает людей' : null;
    return { title: 'новая деревня', min: 5, block, cost: { wood: 500, stone: 300, gold: 500 } };
  }
  return null;
}

// --- СОБЫТИЯ: текст, затем два варианта [кнопка, изменения, итог] ---
const EVENTS = [
  ['У ворот беженцы. Просят приюта.', ['Принять', { pop: 60, food: -200 }, 'Рук стало больше.'], ['Прогнать', { pop: -20 }, 'Часть крестьян ушла, не одобрив этого.']],
  ['Купец предлагает камень по дешёвке.', ['Купить за 150💰', { gold: -150, stone: 300 }, 'Камень на складе.'], ['Отказаться', {}, 'Купец уехал.']],
  ['Сюзерен просит зерно для своих людей.', ['Отдать', { food: -300, gold: 350 }, 'Сюзерен щедро отблагодарил.'], ['Отказать', { gold: -100 }, 'Пришлось платить пошлину.']],
  ['Крестьяне хотят устроить праздник урожая.', ['Оплатить', { gold: -200, pop: 40 }, 'Слух о празднике привлёк новых людей.'], ['Не время', {}, 'Крестьяне разошлись.']],
  ['Егеря нашли поваленный бурей лес.', ['Вывезти', { wood: 300, food: -100 }, 'Дрова и брёвна ваши.'], ['Оставить', {}, 'Лес так и гниёт.']],
  ['Странствующий лекарь просит плату за помощь деревне.', ['Заплатить', { gold: -150, pop: 30 }, 'Больные поправились.'], ['Прогнать', { pop: -30 }, 'Хворь унесла людей.']]
];
const QUESTS = [
  ['Постройте новые дома', (r) => r.houses >= 1],
  ['Наберите 10 воинов', (r) => r.army >= 10],
  ['Постройте мельницу', (r) => r.mill >= 1],
  ['Улучшите замок', (r) => r.castle >= 2],
  ['Откройте ярмарку', (r) => r.fair >= 1],
  ['Соберите дружину в 50 воинов', (r) => r.army >= 50],
  ['Возведите ступень «Замок»', (r) => r.castle >= 3]
];

function change(r, effects) {
  for (const [k, v] of Object.entries(effects)) r[k] = Math.max(0, r[k] + v);
}

// --- ЭКРАНЫ ---
function home(r, msgId, news = '') {
  const [region, , lord] = REGIONS[r.region];
  const g = income(r);
  const stock = Object.keys(RES).map((k) => `${RES[k]} ${r[k]} (${g[k] >= 0 ? '+' : ''}${Math.round(g[k])}/мин)`);
  const quest = QUESTS[r.quest || 0];
  const keys = [[btn('🏰 Стройка', 'build'), btn('🏘️ Деревни', 'villages')], [btn('⚔️ Дружина', 'army'), btn('🔄 Обновить', 'home')]];
  if (r.event >= 0 && r.event !== null && r.event !== undefined) keys.unshift([btn('❗ Вас ждут у ворот', 'event')]);
  const task = quest ? `\n\n📜 Управляющий: ${quest[0]} (награда 300💰)` : '';
  const job = r.job ? `\n\n🔨 ${r.job.title}: ещё ${Math.max(1, Math.ceil((r.job.end - Date.now()) / 1000))} сек` : '';
  return show(r._id, msgId,
    `${news}${r.crest} <b>Дом ${esc(r.house)}</b>\n<i>«${esc(r.motto)}»</i>\n\n🏰 ${CASTLES[r.castle - 1]} «${r.holding}»\n🗺️ ${region}, сюзерен: ${lord}\n👥 ${r.pop} (свободны ${freePeople(r)})\n\n${stock.join('\n')}\nСклад: до ${cap(r)}\n⚔️ Воинов: ${r.army || 0}${job}${task}`,
    keys, 'castle');
}

function buildScreen(r, msgId) {
  const list = ['castle', 'houses', 'store', 'mill', 'fair'].map((t) => [t, plan(r, t)]).filter(([, p]) => p);
  return show(r._id, msgId,
    `🏰 <b>Стройка</b> (по одной за раз)\n\n${list.map(([, p]) => `${p.title}: ${price(p.cost)}, ${p.min * 20} сек`).join('\n')}`,
    [...list.map(([t, p]) => [btn(p.title, `b:${t}`)]), back], 'castle');
}

function villageScreen(r, msgId) {
  const lines = r.villages.map((v, i) => {
    const p = plan(r, 'village', i);
    return `<b>${v.name}</b>: ${SPECS[v.spec][0]}, уровень ${v.level}\nУлучшить: ${price(p.cost)}, ${p.min * 20} сек`;
  });
  const keys = r.villages.map((v, i) => [btn(`⬆️ ${v.name}`, `b:village:${i}`), btn('🔁 Занятие', `spec:${i}`)]);
  if (r.villages.length < 3) keys.push([btn('➕ Новая деревня', 'b:new')]);
  return show(r._id, msgId, `🏘️ <b>Деревни</b>\n\n${lines.join('\n\n')}`, [...keys, back], 'village');
}

// --- СОЗДАНИЕ ДОМА ---
function ask(r, msgId) {
  if (r.step === 'name') return show(r._id, null, '👑 Как называется ваш дом? Напишите одно название.');
  if (r.step === 'motto') return show(r._id, null, 'Теперь напишите девиз дома.');
  if (r.step === 'crest') return show(r._id, null, 'Выберите герб:',
    [CRESTS.slice(0, 4), CRESTS.slice(4)].map((row) => row.map((c) => btn(c, `crest:${c}`))));
  return show(r._id, msgId, 'Выберите край. Значком отмечено, чем он богат.',
    REGIONS.map((x, i) => [btn(`${x[0]} ${RES[x[1]]}`, `region:${i}`)]));
}

async function settle(r, i) {
  const taken = new Set(await Realm.distinct('place'));
  const names = REGIONS[i][3].split(',');
  const n = names.findIndex((_, k) => !taken.has(`${i}-${k}`));
  if (n < 0) return false;
  Object.assign(r, {
    step: 'done', region: String(i), place: `${i}-${n}`, holding: names[n],
    wood: 600, stone: 500, food: 800, gold: 1000, pop: 500, castle: 1, houses: 0, store: 1, last: Date.now(),
    villages: [{ name: VILLAGES[0], spec: 'food', level: 1 }, { name: VILLAGES[1], spec: 'wood', level: 1 }]
  });
  await r.save();
  return true;
}

async function onButton(id, msgId, data) {
  const r = await Realm.findById(id);
  if (!r) return 'Напишите /start';
  const [cmd, a, b] = data.split(':');

  if (r.step !== 'done') {
    if (cmd === 'crest' && r.step === 'crest' && CRESTS.includes(a)) {
      r.crest = a; r.step = 'region'; await r.save();
      return ask(r, msgId);
    }
    if (cmd === 'region' && r.step === 'region' && REGIONS[a]) {
      if (!await settle(r, Number(a))) return 'Здесь всё занято, выберите другой край';
      return home(r, msgId);
    }
    return ask(r);
  }

  const news = await update(r);
  if (cmd === 'event' && EVENTS[r.event]) {
    const [text, ...choices] = EVENTS[r.event];
    return show(id, msgId, `❗ ${text}`, [choices.map((c, i) => btn(c[0], `do:${r.event}:${i}`))], 'gate');
  }
  if (cmd === 'do' && r.event === Number(a)) {
    const [, effects, result] = EVENTS[a][Number(b) + 1];
    if (effects.gold < 0 && r.gold < -effects.gold) return 'Не хватает золота';
    if (effects.food < 0 && r.food < -effects.food) return 'Не хватает еды';
    change(r, effects); r.event = null; r.eventAt = Date.now() + 90000; await r.save();
    await home(r, msgId);
    return result;
  }
  if (cmd === 'army' || cmd === 'hire' || cmd === 'raid') {
    let note;
    if (cmd === 'hire') {
      if (r.gold < 150 || r.food < 100 || freePeople(r) < 10) return 'Нужно 150💰, 100🌾 и 10 свободных людей';
      change(r, { gold: -150, food: -100, pop: -10 }); r.army = (r.army || 0) + 10;
    }
    if (cmd === 'raid') {
      const wait = Math.ceil(((r.raidAt || 0) - Date.now()) / 1000);
      if (wait > 0) return `Воины отдыхают ещё ${wait} сек`;
      if (!(r.army >= 10)) return 'Нужно хотя бы 10 воинов';
      const win = Math.random() < Math.min(0.9, 0.4 + r.army / 100);
      const lost = Math.ceil(r.army * (win ? 0.05 : 0.25));
      r.army -= lost; r.raidAt = Date.now() + 60000;
      if (win) change(r, { gold: 250, wood: 150, stone: 150 });
      note = win ? `Разбойники разбиты! +250💰 +150🪵 +150🪨. Потери: ${lost}` : `Поражение. Потери: ${lost}`;
    }
    await r.save();
    await show(id, msgId, `⚔️ <b>Дружина</b>: ${r.army || 0} воинов\n\nНабор 10 воинов: 150💰 100🌾. Воины едят, но ходят на разбойников за добычей. Чем их больше, тем вернее победа.`,
      [[btn('➕ Набрать 10', 'hire'), btn('🗡️ На разбойников', 'raid')], back], 'battle');
    return note;
  }
  if (cmd === 'build') return buildScreen(r, msgId);
  if (cmd === 'villages') return villageScreen(r, msgId);

  if (cmd === 'spec' && r.villages[a]) {
    return show(id, msgId, `Чем займётся ${r.villages[a].name}? Смена стоит 300💰.`,
      [...Object.entries(SPECS).map(([k, s]) => [btn(s[0], `set:${a}:${k}`)]), back]);
  }
  if (cmd === 'set' && r.villages[a] && SPECS[b]) {
    if (r.villages[a].spec === b) return 'Она этим уже занята';
    if (r.gold < 300) return 'Не хватает золота';
    r.gold -= 300; r.villages[a].spec = b; await r.save();
    return villageScreen(r, msgId);
  }
  if (cmd === 'b') {
    if (r.job) return 'Строители заняты, дождитесь конца стройки';
    const p = plan(r, a, Number(b));
    if (!p) return 'Это пока нельзя построить';
    if (p.block) return p.block;
    if (Object.entries(p.cost).some(([k, v]) => r[k] < v)) return `Нужно ${price(p.cost)}`;
    for (const [k, v] of Object.entries(p.cost)) r[k] -= v;
    r.job = { type: a, i: Number(b), spec: 'stone', title: p.title, end: Date.now() + p.min * 20000 };
    await r.save();
    return home(r, msgId);
  }
  return home(r, msgId, news);
}

async function onText(id, text) {
  let r = await Realm.findById(id);
  if (text.startsWith('/start')) {
    if (!r) r = await Realm.create({ _id: id, step: 'name' });
    if (r.step !== 'done') return ask(r);
    return home(r, null, await update(r));
  }
  if (!r || (r.step !== 'name' && r.step !== 'motto')) return;
  const value = text.trim();
  const max = r.step === 'name' ? 24 : 60;
  if (value.length < 2 || value.length > max || value.startsWith('/')) return bot.sendMessage(id, `От 2 до ${max} символов.`);
  if (r.step === 'name') { r.house = value; r.step = 'motto'; }
  else { r.motto = value; r.step = 'crest'; }
  await r.save();
  return ask(r);
}

// Действия одного игрока выполняются по очереди, чтобы двойное нажатие не списало дважды
const queues = new Map();
function inQueue(id, task) {
  const run = (queues.get(id) || Promise.resolve()).then(task);
  queues.set(id, run.catch(() => {}));
  return run;
}

bot.on('message', (m) => {
  if (!m.text || m.chat.type !== 'private') return;
  inQueue(m.chat.id, () => onText(m.chat.id, m.text)).catch((e) => console.log('Ошибка текста:', e.message));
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
  .then(async () => { await bot.startPolling(); console.log('🔥 Бот запущен!'); })
  .catch((e) => { console.error('❌ Не удалось запустить:', e.message); process.exit(1); });
