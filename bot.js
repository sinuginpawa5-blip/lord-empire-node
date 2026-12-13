const TelegramBot = require('node-telegram-bot-api');
const http = require('http');
const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');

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
  activeAt: { type: Number, default: Date.now }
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

// Поддержка стилей кнопок Telegram Bot API 9.4: 'primary' (синий), 'success' (зелёный), 'danger' (красный)
const btn = (text, callback_data, style) => (style ? { text, callback_data, style } : { text, callback_data });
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

const works = new Map();
const SEASON = 3 * 3600000;
const SEASONS = ['🌱 Весна', '☀️ Лето', '🍂 Осень', '❄️ Зима'];
const season = (t = Date.now()) => Math.floor(t / SEASON) % 4;
const LAND = { food: 'Поле', wood: 'Лесосека', stone: 'Каменоломня' };
const price = (c) => Object.entries(c).map(([k, v]) => `${v}${RES[k]}`).join(' ');

async function show(id, msgId, text, keys = [], image) {
  const opts = { parse_mode: 'HTML', reply_markup: { inline_keyboard: keys } };
  const spare = { land: 'village', market: 'village', near: 'gate', work: 'castle' };
  const found = image && fs.existsSync(path.join(__dirname, `${image}.png`)) ? image : spare[image] || image;
  const file = found && path.join(__dirname, `${found}.png`);

  try {
    if (file && fs.existsSync(file)) {
      await bot.sendPhoto(id, file, { caption: text, ...opts });
    } else {
      await bot.sendMessage(id, text, opts);
    }
  } catch (e) {
    await bot.sendMessage(id, text, opts).catch(() => {});
  }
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
  g[REGIONS[r.region][1]] *= 1.5;
  if (season(time) === 3) g.food *= 0.3;
  g.food -= r.pop / 50 + (r.army || 0) / 5;
  g.gold += r.pop / 100 + (works.get(r.region) || 0) * 15;
  return g;
}

function produce(r, until) {
  const minutes = Math.floor((until - r.last) / 60000);
  if (minutes < 1) return;
  const end = r.last + minutes * 60000;
  const sum = { wood: 0, stone: 0, food: 0, gold: 0 };
  for (let t = r.last; t < end;) {
    const next = Math.min(end, (Math.floor(t / SEASON) + 1) * SEASON);
    for (const [k, v] of Object.entries(income(r, t))) sum[k] += v * (next - t) / 60000;
    t = next;
  }
  for (const [k, v] of Object.entries(sum)) {
    const total = r[k] + Math.round(v);
    r[k] = Math.max(0, v > 0 ? Math.min(total, Math.max(cap(r), r[k])) : total);
  }
  r.last = end;
}

function finish(r) {
  const j = r.job;
  if (j.type === 'castle') r.castle++;
  if (j.type === 'houses') { r.houses++; r.pop += 100; }
  if (j.type === 'store') r.store++;
  if (j.type === 'mill' || j.type === 'fair') r[j.type] = (r[j.type] || 0) + 1;
  if (j.type === 'village' && r.villages[j.i]) r.villages[j.i].level++;
  if (j.type === 'new') {
    const name = VILLAGES[r.villages.length] || `Деревня №${r.villages.length + 1}`;
    r.villages.push({ name, spec: j.spec || 'food', level: 1 });
  }
  r.job = null;
}

async function update(r) {
  const before = { ...r.toObject() }, away = Date.now() - r.last, news = [];
  if (r.job && r.job.end <= Date.now()) {
    produce(r, r.job.end);
    news.push(`✅ Достроено: ${r.job.title}`);
    finish(r);
  }
  produce(r, Date.now());
  if ((r.event === null || r.event === undefined) && Date.now() >= (r.eventAt || 0)) {
    r.event = Math.floor(Math.random() * EVENTS.length);
  }
  const q = QUESTS[r.quest || 0];
  if (q && q[1](r)) {
    r.gold += 300;
    r.quest = (r.quest || 0) + 1;
    news.push(`🎖️ Поручение выполнено: ${q[0]}, +300💰`);
  }
  if (away > 600000) {
    const got = Object.keys(RES).map((k) => `${r[k] >= before[k] ? '+' : ''}${r[k] - before[k]}${RES[k]}`);
    news.push(`📦 Запасы: ${got.join(' ')}`);
    if (!r.food) news.push('⚠️ Еда кончилась! Нужна хлебная деревня.');
  }
  r.activeAt = Date.now();
  await r.save();
  return news.length ? `<b>📜 Пока вас не было</b>
${news.join('
')}

` : '';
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
  ['У ворот беженцы. Просят приюта.', ['Принять', { pop: 60, food: -200 }, 'Рук стало больше.'], ['Прогнать', { pop: -20 }, 'Часть крестьян ушла, не одобрив этого.']],
  ['Купец предлагает камень по дешёвке.', ['Купить за 150💰', { gold: -150, stone: 300 }, 'Камень на складе.'], ['Отказаться', {}, 'Купец уехал.']],
  ['Сюзерен просит зерно для своих людей.', ['Отдать', { food: -300, gold: 350 }, 'Сюзерен щедро отблагодарил.'], ['Отказать', { gold: -100 }, 'Пришлось платить пошлину.']],
  ['Крестьяне хотят устроить праздник урожая.', ['Оплатить', { gold: -200, pop: 40 }, 'Слух о празднике привлёк новых людей.'], ['Не время', {}, 'Крестьяне разошлись.']],
  ['Егеря нашли поваленный бурей лес.', ['Вывезти', { wood: 300, food: -100 }, 'Дрова и брёвна ваши.'], ['Оставить', {}, 'Лес так и гниёт.']],
  ['Странствующий лекарь просит плату за помощь деревне.', ['Заплатить', { gold: -150, pop: 30 }, 'Больные поправились.'], ['Прогнать', { pop: -30 }, 'Хворь унесла людей.']],
  ['Кузнец предлагает вооружить крестьян.', ['Заплатить 200💰', { gold: -200, army: 10 }, 'В дружине 10 новых воинов.'], ['Отказаться', {}, 'Кузнец ушёл к соседям.']],
  ['В амбаре завелись крысы.', ['Нанять крысолова', { gold: -100 }, 'Зерно спасено.'], ['Само пройдёт', { food: -250 }, 'Крысы попировали.']],
  ['Рудознатцы нашли жилу в холмах.', ['Разработать', { wood: -200, gold: 400 }, 'Жила оказалась богатой.'], ['Не рисковать', {}, 'Холмы хранят свою тайну.']],
  ['Бродячий певец просит стол и кров.', ['Накормить', { food: -100, pop: 15 }, 'Его песни о вашем доме манят людей.'], ['Прогнать', {}, 'Он сложил о вас обидную песню.']]
];

const QUESTS = [
  ['Постройте новые дома', (r) => r.houses >= 1],
  ['Наберите 10 воинов', (r) => r.army >= 10],
  ['Постройте мельницу', (r) => r.mill >= 1],
  ['Улучшите замок', (r) => r.castle >= 2],
  ['Откройте ярмарку', (r) => r.fair >= 1],
  ['Соберите дружину в 50 воинов', (r) => r.army >= 50],
  ['Возведите ступень «Замок»', (r) => r.castle >= 3],
  ['Освойте 3 участка земли', (r) => landCount(r) >= 3],
  ['Помогите общей стройке края', (r) => r.given >= 1],
  ['Соберите 100 воинов', (r) => r.army >= 100]
];

const later = (id, fn) => inQueue(id, async () => {
  const o = await Realm.findById(id);
  if (o) { fn(o); await o.save(); }
}).catch((e) => console.log('Ошибка:', e.message));

const tell = (id, text, keys) => bot.sendMessage(id, text, {
  parse_mode: 'HTML',
  ...(keys ? { reply_markup: { inline_keyboard: keys } } : {})
}).catch(() => {});

// --- ЗЕМЛИ, МИР И ПОДДЕРЖКА ---
async function extra(r, msgId, cmd, a, b) {
  const id = r._id, me = `${r.crest} Дом ${esc(r.house)}`;

  if (cmd === 'support') {
    r.supportMode = true;
    await r.save();
    return show(id, msgId, '🆘 <b>Техническая поддержка</b>

Напишите ваш вопрос, сообщение об ошибке или предложение одним сообщением. Администратор ответит вам прямо здесь.', [back]);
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
    return show(id, msgId, `🌾 <b>Земли</b> ${landCount(r)}/${r.castle * 2}

${Object.entries(LAND).map(([k, n]) => `${n}: ${r.land?.[k] || 0} (+15${RES[k]}/мин каждый)`).join('
')}

Новый участок: ${200 * (landCount(r) + 1)}💰, 20 людей`,
      [Object.entries(LAND).map(([k, n]) => btn(`➕ ${n}`, `land:${k}`, 'success')), back], 'land');
  }

  if (cmd === 'world') {
    return show(id, msgId, '🤝 <b>Мир</b>', [
      [btn('🛒 Рынок', 'market', 'primary'), btn('✉️ Соседи', 'near', 'primary')],
      [btn('🌉 Общая стройка', 'work', 'primary')],
      back
    ], 'near');
  }

  if (cmd === 'sell') {
    if (!a) return show(id, msgId, 'Что продать? Партия: 200 штук.', [['wood', 'stone', 'food'].map((k) => btn(RES[k], `sell:${k}`, 'primary')), back]);
    if (!['wood', 'stone', 'food'].includes(a)) return;
    if (!b) return show(id, msgId, `За сколько отдать 200${RES[a]}?`, [[100, 200, 300].map((n) => btn(`${n}💰`, `sell:${a}:${n}`, 'success')), back]);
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
      tell(lot.seller, `💰 ${me} купил ваш товар за ${lot.price}💰`);
    }
    r[lot.res] += lot.amount;
    await r.save();
    cmd = 'market';
  }

  if (cmd === 'market') {
    const lots = await Lot.find().sort({ _id: -1 }).limit(8);
    return show(id, msgId, `🛒 <b>Рынок</b>
${lots.length ? 'Нажмите, чтобы купить. Свой лот снимается.' : 'Пока пусто.'}
У вас ${r.gold}💰`,
      [
        ...lots.map((l) => [
          btn(
            `${l.seller === id ? '↩️ Снять' : '🛍️'} ${l.amount}${RES[l.res]} за ${l.price}💰`,
            `buy:${l._id}`,
            l.seller === id ? undefined : 'success'
          )
        ]),
        [btn('📤 Продать', 'sell', 'primary')],
        back
      ], 'market');
  }

  if (cmd === 'near') {
    const list = await Realm.aggregate([
      { $match: { step: 'done', region: r.region, _id: { $ne: id }, banned: { $ne: true } } },
      { $sample: { size: 8 } }
    ]);
    return show(id, msgId, list.length ? '✉️ <b>Лорды вашего края</b>' : 'В вашем крае пока нет соседей. Позовите друга!',
      [...list.map((o) => [btn(`${o.crest} ${o.house}`, `lord:${o._id}`)]), back], 'near');
  }

  if (['lord', 'gift', 'write', 'war'].includes(cmd)) {
    const o = await Realm.findById(Number(a));
    if (!o || o._id === id || o.region !== r.region) return 'Сосед не найден';
    if (cmd === 'write') {
      r.letterTo = o._id;
      await r.save();
      return show(id, msgId, 'Напишите письмо одним сообщением.', [back]);
    }
    if (cmd === 'gift') {
      if (!RES[b] || r[b] < 100) return 'Не хватает';
      r[b] -= 100;
      await r.save();
      later(o._id, (x) => { x[b] += 100; });
      tell(o._id, `🎁 ${me} прислал вам 100${RES[b]}`);
      return 'Дар отправлен';
    }
    if (cmd === 'war') {
      if (!(r.army >= 20)) return 'Для похода нужно 20 воинов';
      if (r.warAt > Date.now()) return 'Войско ещё отдыхает';
      if (o.shield > Date.now()) return 'Этот дом пока под защитой сюзерена';
      const def = o.army || 0;
      const win = Math.random() < r.army / (r.army + def + 10);
      r.army -= Math.ceil(r.army * (win ? 0.1 : 0.25));
      r.warAt = Date.now() + 600000;
      r.shield = 0;
      const loot = {};
      if (win) for (const k in RES) { loot[k] = Math.floor(o[k] * 0.1); r[k] += loot[k]; }
      await r.save();
      later(o._id, (x) => {
        x.shield = Date.now() + 1800000;
        for (const k in loot) x[k] = Math.max(0, x[k] - loot[k]);
        if (win) x.army = Math.floor((x.army || 0) * 0.9);
      });
      tell(o._id, win ? `⚔️ ${me} разграбил часть ваших запасов!` : `🛡️ Вы отбили набег. Нападал ${me}`);
      return win ? `Победа! Добыча: ${price(loot)}` : 'Поражение';
    }
    return show(id, msgId, `${o.crest} <b>Дом ${esc(o.house)}</b>
<i>«${esc(o.motto)}»</i>
${CASTLES[o.castle - 1]} «${o.holding}»`,
      [
        [btn('✉️ Письмо', `write:${o._id}`, 'primary'), btn('⚔️ Поход', `war:${o._id}`, 'danger')],
        ['food', 'wood', 'gold'].map((k) => btn(`🎁 100${RES[k]}`, `gift:${o._id}:${k}`, 'success')),
        back
      ], 'near');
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
    return show(id, msgId, `🌉 <b>Общая стройка края</b>
Уровень ${w.level}: всем лордам +${w.level * 15}💰/мин
Собрано ${w.wood} из ${1000 * (w.level + 1)} дерева и камня`,
      [[btn('Внести 100🪵 100🪨', 'work:give', 'success')], back], 'work');
  }
}

function change(r, effects) {
  for (const [k, v] of Object.entries(effects)) {
    r[k] = Math.max(0, (r[k] || 0) + v);
  }
}

// --- ЭКРАНЫ ---
function home(r, msgId, news = '') {
  const [region, , lord] = REGIONS[r.region];
  const g = income(r);
  const stock = Object.keys(RES).map((k) => `${RES[k]} ${r[k]} (${g[k] >= 0 ? '+' : ''}${Math.round(g[k])}/мин)`);
  const quest = QUESTS[r.quest || 0];
  const keys = [
    [btn('🏰 Стройка', 'build', 'primary'), btn('🏘️ Деревни', 'villages', 'primary')],
    [btn('⚔️ Дружина', 'army', 'primary'), btn('🌾 Земли', 'land', 'primary')],
    [btn('🤝 Мир', 'world', 'primary'), btn('🔄 Обновить', 'home')],
    [btn('🆘 Поддержка', 'support')]
  ];
  if (r._id === ADMIN_ID) {
    keys.push([btn('👑 Админ-панель', 'adm:menu', 'primary')]);
  }
  if (r.event >= 0 && r.event !== null && r.event !== undefined) {
    keys.unshift([btn('❗ Вас ждут у ворот', 'event', 'success')]);
  }
  const task = quest ? `

📜 Управляющий: ${quest[0]} (награда 300💰)` : '';
  const job = r.job ? `

🔨 ${r.job.title}: ещё ${Math.max(1, Math.ceil((r.job.end - Date.now()) / 1000))} сек` : '';
  return show(r._id, msgId,
    `${news}${r.crest} <b>Дом ${esc(r.house)}</b>
<i>«${esc(r.motto)}»</i>

🏰 ${CASTLES[r.castle - 1]} «${r.holding}»
${SEASONS[season()]}
🗺️ ${region}, сюзерен: ${lord}
👥 ${r.pop} (свободны ${freePeople(r)})

${stock.join('
')}
Склад: до ${cap(r)}
⚔️ Воинов: ${r.army || 0}${job}${task}`,
    keys, 'castle');
}

function buildScreen(r, msgId) {
  const list = ['castle', 'houses', 'store', 'mill', 'fair'].map((t) => [t, plan(r, t)]).filter(([, p]) => p);
  return show(r._id, msgId,
    `🏰 <b>Стройка</b> (по одной за раз)

${list.map(([, p]) => `${p.title}: ${price(p.cost)}, ${p.min * 20} сек`).join('
')}`,
    [...list.map(([t, p]) => [btn(p.title, `b:${t}`, 'success')]), back], 'castle');
}

function villageScreen(r, msgId) {
  const lines = r.villages.map((v, i) => {
    const p = plan(r, 'village', i);
    return `<b>${v.name}</b>: ${SPECS[v.spec][0]}, уровень ${v.level}
Улучшить: ${price(p.cost)}, ${p.min * 20} сек`;
  });
  const keys = r.villages.map((v, i) => [btn(`⬆️ ${v.name}`, `b:village:${i}`, 'success'), btn('🔁 Занятие', `spec:${i}`)]);
  if (r.villages.length < 3) keys.push([btn('➕ Новая деревня', 'b:new', 'success')]);
  return show(r._id, msgId, `🏘️ <b>Деревни</b>

${lines.join('

')}`, [...keys, back], 'village');
}

// --- СОЗДАНИЕ ДОМА ---
function ask(r, msgId) {
  if (r.step === 'name') return show(r._id, null, '👑 Как называется ваш дом? Напишите одно название.');
  if (r.step === 'motto') return show(r._id, null, 'Теперь напишите девиз дома.');
  if (r.step === 'crest') {
    return show(r._id, null, 'Выберите герб:',
      [CRESTS.slice(0, 4), CRESTS.slice(4)].map((row) => row.map((c) => btn(c, `crest:${c}`))));
  }
  return show(r._id, msgId, 'Выберите край. Значком отмечено, чем он богат.',
    REGIONS.map((x, i) => [btn(`${x[0]} ${RES[x[1]]}`, `region:${i}`, 'primary')]));
}

async function settle(r, i) {
  const taken = new Set(await Realm.distinct('place', { region: String(i) }));
  const names = REGIONS[i][3].split(',');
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

// --- АДМИН-ПАНЕЛЬ И УПРАВЛЕНИЕ ИГРОКАМИ ---
async function adminMenu(chatId, msgId = null) {
  const now = Date.now();
  const total = await Realm.countDocuments();
  const activePlayers = await Realm.countDocuments({ step: 'done' });
  const bannedCount = await Realm.countDocuments({ banned: true });
  const onlineList = await Realm.find({ activeAt: { $gte: now - 5 * 60000 } }).sort({ activeAt: -1 }).limit(15);
  const dayCount = await Realm.countDocuments({ activeAt: { $gte: now - 24 * 3600000 } });

  const onlineNames = onlineList.length
    ? onlineList.map((p) => `• ${p.crest || '👤'} ${esc(p.house || 'Без дома')} — <code>${p._id}</code>`).join('
')
    : 'Никого нет';

  const text =
    `👑 <b>Админ-панель Lord Empire</b>

` +
    `👥 Всего запустили бота: <b>${total}</b>
` +
    `🏰 Создали дом: <b>${activePlayers}</b>
` +
    `🟢 Онлайн (за 5 мин): <b>${onlineList.length}</b>
` +
    `📅 Активны за 24 часа: <b>${dayCount}</b>
` +
    `🚫 В бане: <b>${bannedCount}</b>

` +
    `<b>Сейчас в сети:</b>
${onlineNames}

` +
    `<b>Команды администратора:</b>
` +
    `• <code>/player ID</code> — управление игроком
` +
    `• <code>/give ID gold 1000</code> — выдать ресурс (<code>gold, wood, stone, food, army, pop</code>)
` +
    `• <code>/giveall gold 500</code> — выдать всем игрокам
` +
    `• <code>/ban ID</code> / <code>/unban ID</code> — бан / разбан
` +
    `• <code>/reset ID</code> — сбросить прогресс игрока
` +
    `• <code>/send Текст</code> — рассылка всем игрокам`;

  const keys = [
    [btn('🏆 Топ-10 домов', 'adm:top', 'primary'), btn('🔄 Обновить', 'adm:menu')],
    back
  ];

  return show(chatId, msgId, text, keys);
}

async function adminTop(chatId, msgId) {
  const top = await Realm.find({ step: 'done' }).sort({ castle: -1, gold: -1 }).limit(10);
  const list = top.length
    ? top.map((p, idx) => `${idx + 1}. ${p.crest} <b>${esc(p.house)}</b> (${CASTLES[p.castle - 1]}, 💰${p.gold}, ⚔️${p.army || 0}) — <code>${p._id}</code>`).join('
')
    : 'Игроков пока нет';

  return show(chatId, msgId, `🏆 <b>Топ-10 домов по развитию</b>

${list}

<i>Нажмите /player ID для управления игроком.</i>`, [
    [btn('🔙 В админку', 'adm:menu')],
    back
  ]);
}

async function adminPlayerCard(chatId, targetId, msgId = null) {
  const p = await Realm.findById(Number(targetId));
  if (!p) return bot.sendMessage(chatId, `❌ Игрок с ID <code>${targetId}</code> не найден.`, { parse_mode: 'HTML' });

  const status = p.banned ? '🚫 ЗАБАНЕН' : '✅ Активен';
  const regionName = p.region !== undefined && REGIONS[p.region] ? REGIONS[p.region][0] : 'Не выбран';
  const text =
    `🔎 <b>Карточка игрока</b>

` +
    `ID: <code>${p._id}</code>
` +
    `Статус: <b>${status}</b>
` +
    `Дом: ${p.crest || '👤'} <b>${esc(p.house || 'Не создан')}</b>
` +
    `Край: ${regionName} (${esc(p.holding || '-')})
` +
    `Замок: ${CASTLES[(p.castle || 1) - 1]} (ур. ${p.castle || 1})
` +
    `Ресурсы: 💰${p.gold || 0} | 🪵${p.wood || 0} | 🪨${p.stone || 0} | 🌾${p.food || 0}
` +
    `Население: 👥${p.pop || 0} | Воины: ⚔️${p.army || 0}`;

  const keys = [
    [btn('➕ 1000💰', `adm:give:${p._id}:gold:1000`, 'success'), btn('➕ 1000🪵🪨🌾', `adm:pack:${p._id}`, 'success')],
    [btn('➕ 50⚔️ воинов', `adm:give:${p._id}:army:50`, 'success'), btn('⬆️ Уровень замка', `adm:castle:${p._id}`, 'primary')],
    [
      p.banned
        ? btn('✅ Разбанить', `adm:unban:${p._id}`, 'success')
        : btn('🚫 Забанить', `adm:ban:${p._id}`, 'danger'),
      btn('🗑️ Сбросить дом', `adm:reset:${p._id}`, 'danger')
    ],
    [btn('🔙 В админку', 'adm:menu')]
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
      await bot.sendMessage(p._id, `📢 <b>Весть от короны</b>

${messageText}`, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: [back] }
      });
      sent++;
    } catch (e) {
      failed++;
    }
    await new Promise((res) => setTimeout(res, 40));
  }

  return bot.sendMessage(chatId, `✅ <b>Рассылка завершена!</b>
Доставлено: <b>${sent}</b>
Не доставлено: <b>${failed}</b>`, { parse_mode: 'HTML' });
}

async function onButton(id, msgId, data) {
  const r = await Realm.findById(id);
  if (!r) return 'Напишите /start';

  if (r.banned && id !== ADMIN_ID) {
    return '🚫 Ваш доступ к игре ограничен администратором.';
  }

  r.activeAt = Date.now();
  if (r.letterTo || r.supportMode) {
    r.letterTo = null;
    r.supportMode = false;
  }

  const [cmd, a, b, c] = data.split(':');

  // --- КНОПКИ АДМИН-ПАНЕЛИ ---
  if (cmd === 'adm') {
    if (id !== ADMIN_ID) return 'Нет доступа';
    if (a === 'menu') return adminMenu(id, msgId);
    if (a === 'top') return adminTop(id, msgId);
    if (a === 'player') return adminPlayerCard(id, b, msgId);

    if (a === 'give') {
      const target = await Realm.findById(Number(b));
      if (!target) return 'Игрок не найден';
      const field = c;
      const amount = Number(data.split(':')[4] || 0);
      target[field] = Math.max(0, (target[field] || 0) + amount);
      await target.save();
      await tell(target._id, `🎁 <b>Подарок от короны:</b> +${amount} ${RES[field] || field}`, [back]);
      await adminPlayerCard(id, target._id, msgId);
      return `Выдано +${amount} (${field})`;
    }

    if (a === 'pack') {
      const target = await Realm.findById(Number(b));
      if (!target) return 'Игрок не найден';
      target.wood = (target.wood || 0) + 1000;
      target.stone = (target.stone || 0) + 1000;
      target.food = (target.food || 0) + 1000;
      await target.save();
      await tell(target._id, '🎁 <b>Подарок от короны:</b> +1000🪵 +1000🪨 +1000🌾', [back]);
      await adminPlayerCard(id, target._id, msgId);
      return 'Выдан набор ресурсов (+1000)';
    }

    if (a === 'castle') {
      const target = await Realm.findById(Number(b));
      if (!target) return 'Игрок не найден';
      if ((target.castle || 1) >= 5) return 'Уже максимальный уровень замка';
      target.castle = (target.castle || 1) + 1;
      await target.save();
      await tell(target._id, `🏰 <b>Уровень вашего замка повышен администратором!</b> Теперь: ${CASTLES[target.castle - 1]}`, [back]);
      await adminPlayerCard(id, target._id, msgId);
      return 'Уровень замка повышен';
    }

    if (a === 'ban' || a === 'unban') {
      const target = await Realm.findById(Number(b));
      if (!target) return 'Игрок не найден';
      target.banned = a === 'ban';
      await target.save();
      await adminPlayerCard(id, target._id, msgId);
      return a === 'ban' ? 'Игрок забанен' : 'Игрок разбанен';
    }

    if (a === 'reset') {
      await Realm.findByIdAndDelete(Number(b));
      await adminMenu(id, msgId);
      return 'Прогресс игрока полностью удалён';
    }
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
  if (['support', 'land', 'world', 'market', 'sell', 'buy', 'near', 'lord', 'gift', 'write', 'war', 'work'].includes(cmd)) {
    return extra(r, msgId, cmd, a, b);
  }
  if (cmd === 'event' && EVENTS[r.event]) {
    const [text, ...choices] = EVENTS[r.event];
    return show(id, msgId, `❗ ${text}`, [[
      btn(choices[0][0], `do:${r.event}:0`, 'success'),
      btn(choices[1][0], `do:${r.event}:1`, 'danger')
    ]], 'gate');
  }
  if (cmd === 'do' && r.event === Number(a)) {
    const [, effects, result] = EVENTS[a][Number(b) + 1];
    if (effects.gold < 0 && r.gold < -effects.gold) return 'Не хватает золота';
    if (effects.food < 0 && r.food < -effects.food) return 'Не хватает еды';
    change(r, effects);
    r.event = null;
    r.eventAt = Date.now() + 90000;
    await r.save();
    await home(r, msgId);
    return result;
  }
  if (cmd === 'army' || cmd === 'hire' || cmd === 'raid') {
    let note;
    if (cmd === 'hire') {
      if (r.gold < 150 || r.food < 100 || freePeople(r) < 10) return 'Нужно 150💰, 100🌾 и 10 свободных людей';
      change(r, { gold: -150, food: -100, pop: -10 });
      r.army = (r.army || 0) + 10;
    }
    if (cmd === 'raid') {
      const wait = Math.ceil(((r.raidAt || 0) - Date.now()) / 1000);
      if (wait > 0) return `Воины отдыхают ещё ${wait} сек`;
      if (!(r.army >= 10)) return 'Нужно хотя бы 10 воинов';
      const win = Math.random() < Math.min(0.9, 0.4 + r.army / 100);
      const lost = Math.ceil(r.army * (win ? 0.05 : 0.25));
      r.army -= lost;
      r.raidAt = Date.now() + 60000;
      if (win) change(r, { gold: 250, wood: 150, stone: 150 });
      note = win ? `Разбойники разбиты! +250💰 +150🪵 +150🪨. Потери: ${lost}` : `Поражение. Потери: ${lost}`;
    }
    await r.save();
    await show(id, msgId, `⚔️ <b>Дружина</b>: ${r.army || 0} воинов

Набор 10 воинов: 150💰 100🌾. Воины едят, но ходят на разбойников за добычей. Чем их больше, тем вернее победа.`,
      [[btn('➕ Набрать 10', 'hire', 'success'), btn('🗡️ На разбойников', 'raid', 'danger')], back], 'battle');
    return note;
  }
  if (cmd === 'build') return buildScreen(r, msgId);
  if (cmd === 'villages') return villageScreen(r, msgId);

  if (cmd === 'spec' && r.villages[a]) {
    return show(id, msgId, `Чем займётся ${r.villages[a].name}? Смена стоит 300💰.`,
      [...Object.entries(SPECS).map(([k, s]) => [btn(s[0], `set:${a}:${k}`, 'primary')]), back]);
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
    if (r.job) return 'Строители заняты, дождитесь конца стройки';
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
  const text = m.text;

  // --- КОМАНДЫ АДМИНИСТРАТОРА ---
  if (id === ADMIN_ID) {
    if (m.reply_to_message) {
      const src = m.reply_to_message.text || '';
      const match = src.match(/ID:\s*(\d+)/);
      if (match) {
        const targetId = Number(match[1]);
        await tell(targetId, `💬 <b>Ответ от поддержки:</b>
${esc(text)}`, [back]);
        return bot.sendMessage(id, '✅ Ответ отправлен игроку.');
      }
    }

    if (text === '/admin' || text === '/stats') {
      return adminMenu(id);
    }

    if (text.startsWith('/player')) {
      const targetId = text.split(/\s+/)[1];
      if (!targetId) return bot.sendMessage(id, 'Укажите ID игрока, например: <code>/player 123456789</code>', { parse_mode: 'HTML' });
      return adminPlayerCard(id, targetId);
    }

    if (text.startsWith('/giveall')) {
      const [, resKey, rawAmt] = text.split(/\s+/);
      const amount = Number(rawAmt);
      const allowed = ['gold', 'wood', 'stone', 'food', 'army', 'pop'];
      if (!allowed.includes(resKey) || isNaN(amount) || amount === 0) {
        return bot.sendMessage(id, 'Формат: <code>/giveall gold 500</code>
Доступно: <code>gold, wood, stone, food, army, pop</code>', { parse_mode: 'HTML' });
      }
      await Realm.updateMany({ step: 'done' }, { $inc: { [resKey]: amount } });
      return bot.sendMessage(id, `✅ Всем активным игрокам начислено: <b>${amount > 0 ? '+' : ''}${amount} ${RES[resKey] || resKey}</b>`, { parse_mode: 'HTML' });
    }

    if (text.startsWith('/give')) {
      const [, targetId, resKey, rawAmt] = text.split(/\s+/);
      const amount = Number(rawAmt);
      const allowed = ['gold', 'wood', 'stone', 'food', 'army', 'pop'];
      if (!targetId || !allowed.includes(resKey) || isNaN(amount)) {
        return bot.sendMessage(id, 'Формат: <code>/give 123456789 gold 1000</code>
Доступно: <code>gold, wood, stone, food, army, pop</code>', { parse_mode: 'HTML' });
      }
      const target = await Realm.findById(Number(targetId));
      if (!target) return bot.sendMessage(id, '❌ Игрок не найден.');
      target[resKey] = Math.max(0, (target[resKey] || 0) + amount);
      await target.save();
      if (amount > 0) {
        await tell(target._id, `🎁 <b>Подарок от короны:</b> +${amount} ${RES[resKey] || resKey}`, [back]);
      }
      return bot.sendMessage(id, `✅ Игроку <code>${targetId}</code> изменено <b>${resKey}</b> на <b>${amount > 0 ? '+' : ''}${amount}</b>.`, { parse_mode: 'HTML' });
    }

    if (text.startsWith('/ban') || text.startsWith('/unban')) {
      const isBan = text.startsWith('/ban');
      const targetId = text.split(/\s+/)[1];
      const target = await Realm.findById(Number(targetId));
      if (!target) return bot.sendMessage(id, '❌ Игрок не найден.');
      target.banned = isBan;
      await target.save();
      return bot.sendMessage(id, isBan ? `🚫 Игрок <code>${targetId}</code> забанен.` : `✅ Игрок <code>${targetId}</code> разбанен.`, { parse_mode: 'HTML' });
    }

    if (text.startsWith('/reset')) {
      const targetId = text.split(/\s+/)[1];
      const deleted = await Realm.findByIdAndDelete(Number(targetId));
      if (!deleted) return bot.sendMessage(id, '❌ Игрок не найден.');
      return bot.sendMessage(id, `🗑️ Прогресс игрока <code>${targetId}</code> удалён.`, { parse_mode: 'HTML' });
    }

    if (text.startsWith('/send')) {
      const msg = text.replace(/^\/send\s*/, '').trim();
      if (!msg) return bot.sendMessage(id, 'Укажите текст после команды, например:
<code>/send Всем привет! Обновление в игре.</code>', { parse_mode: 'HTML' });
      return broadcast(id, msg);
    }
  }

  let r = await Realm.findById(id);
  if (r && r.banned && id !== ADMIN_ID) {
    return bot.sendMessage(id, '🚫 Ваш доступ к игре ограничен администратором.');
  }

  if (r) {
    r.activeAt = Date.now();
    await r.save();
  }

  if (text.startsWith('/start')) {
    if (!r) r = await Realm.create({ _id: id, step: 'name', activeAt: Date.now() });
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
        `🆘 <b>Обращение в поддержку</b>
От: ${fromName}
ID: <code>${id}</code>

${esc(text.slice(0, 1000))}

<i>Ответьте (Reply) на это сообщение, чтобы написать игроку.</i>`,
        [[btn('🔎 Открыть карточку игрока', `adm:player:${id}`, 'primary')]]
      );
    }
    return bot.sendMessage(id, '✅ Ваше сообщение отправлено в поддержку! Ожидайте ответа.', {
      reply_markup: { inline_keyboard: [back] }
    });
  }

  // Отправка письма соседу
  if (r?.letterTo) {
    const to = r.letterTo;
    r.letterTo = null;
    await r.save();
    await tell(to, `✉️ <b>Письмо от дома ${esc(r.house)}</b>
${esc(text.slice(0, 500))}`);
    return bot.sendMessage(id, 'Гонец отправлен.', { reply_markup: { inline_keyboard: [back] } });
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
        await tell(r._id, `✅ <b>Достроено:</b> ${title}`, [back]);
      }).catch(() => {});
    }
  } catch (e) {
    console.log('Ошибка фоновой проверки:', e.message);
  }
}, 10000);

const queues = new Map();
function inQueue(id, task) {
  const run = (queues.get(id) || Promise.resolve()).then(task);
  queues.set(id, run.catch(() => {}));
  return run;
}

bot.on('message', (m) => {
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
  })
  .catch((e) => {
    console.error('❌ Не удалось запустить:', e.message);
    process.exit(1);
  });
