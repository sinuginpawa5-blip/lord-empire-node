
'use strict';

// =====================================================
// WORLD.JS — ОСНОВА ЕДИНОГО ИГРОВОГО МИРА
// Общий мир, регионы, великие дома и малые владения.
// =====================================================

const REGIONS = [
  {
    id: 'north',
    name: 'Север',
    greatHouse: 'Старки',
    ruler: 'Эддард Старк',
    capital: 'winterfell',
    climate: 'Холодный',
    resources: ['wood', 'stone', 'iron', 'fur'],
    description: 'Обширные северные земли, леса и древние крепости.',
    holdings: [
      { id: 'winterfell', name: 'Винтерфелл', type: 'capital', reserved: true },
      { id: 'north_01', name: 'Последний Рубеж', type: 'minor' },
      { id: 'north_02', name: 'Сосновый Дол', type: 'minor' },
      { id: 'north_03', name: 'Серые Холмы', type: 'minor' },
      { id: 'north_04', name: 'Белый Берег', type: 'minor' }
    ]
  },
  {
    id: 'vale',
    name: 'Долина Аррен',
    greatHouse: 'Аррены',
    ruler: 'Джон Аррен',
    capital: 'eyrie',
    climate: 'Горный',
    resources: ['stone', 'iron', 'food'],
    description: 'Горные долины, крепости и плодородные низины.',
    holdings: [
      { id: 'eyrie', name: 'Орлиное Гнездо', type: 'capital', reserved: true },
      { id: 'vale_01', name: 'Каменный Перевал', type: 'minor' },
      { id: 'vale_02', name: 'Зелёная Долина', type: 'minor' },
      { id: 'vale_03', name: 'Соколиный Утёс', type: 'minor' },
      { id: 'vale_04', name: 'Тихие Воды', type: 'minor' }
    ]
  },
  {
    id: 'riverlands',
    name: 'Речные земли',
    greatHouse: 'Талли',
    ruler: 'Хостер Талли',
    capital: 'riverrun',
    climate: 'Умеренный',
    resources: ['food', 'wood', 'stone'],
    description: 'Реки, переправы, торговые дороги и плодородные поля.',
    holdings: [
      { id: 'riverrun', name: 'Риверран', type: 'capital', reserved: true },
      { id: 'river_01', name: 'Три Переправы', type: 'minor' },
      { id: 'river_02', name: 'Речной Предел', type: 'minor' },
      { id: 'river_03', name: 'Зелёный Брод', type: 'minor' },
      { id: 'river_04', name: 'Старый Мост', type: 'minor' }
    ]
  },
  {
    id: 'westerlands',
    name: 'Западные земли',
    greatHouse: 'Ланнистеры',
    ruler: 'Тайвин Ланнистер',
    capital: 'casterly_rock',
    climate: 'Умеренный',
    resources: ['gold', 'iron', 'stone'],
    description: 'Богатые рудники, торговые города и могущественная знать.',
    holdings: [
      { id: 'casterly_rock', name: 'Утёс Кастерли', type: 'capital', reserved: true },
      { id: 'west_01', name: 'Золотые Холмы', type: 'minor' },
      { id: 'west_02', name: 'Львиный Ручей', type: 'minor' },
      { id: 'west_03', name: 'Медный Край', type: 'minor' },
      { id: 'west_04', name: 'Западный Дол', type: 'minor' }
    ]
  },
  {
    id: 'reach',
    name: 'Простор',
    greatHouse: 'Тиреллы',
    ruler: 'Мейс Тирелл',
    capital: 'highgarden',
    climate: 'Тёплый',
    resources: ['food', 'wood', 'gold'],
    description: 'Плодородные поля, сады и крупные торговые поселения.',
    holdings: [
      { id: 'highgarden', name: 'Хайгарден', type: 'capital', reserved: true },
      { id: 'reach_01', name: 'Золотая Нива', type: 'minor' },
      { id: 'reach_02', name: 'Яблоневый Край', type: 'minor' },
      { id: 'reach_03', name: 'Южные Пашни', type: 'minor' },
      { id: 'reach_04', name: 'Тихий Сад', type: 'minor' }
    ]
  },
  {
    id: 'stormlands',
    name: 'Штормовые земли',
    greatHouse: 'Баратеоны',
    ruler: 'Роберт Баратеон',
    capital: 'storms_end',
    climate: 'Штормовой',
    resources: ['wood', 'stone', 'food'],
    description: 'Скалистые берега, леса и суровые крепости.',
    holdings: [
      { id: 'storms_end', name: 'Штормовой Предел', type: 'capital', reserved: true },
      { id: 'storm_01', name: 'Громовой Мыс', type: 'minor' },
      { id: 'storm_02', name: 'Дубовый Лес', type: 'minor' },
      { id: 'storm_03', name: 'Скалистый Берег', type: 'minor' },
      { id: 'storm_04', name: 'Дождливый Дол', type: 'minor' }
    ]
  },
  {
    id: 'dorne',
    name: 'Дорн',
    greatHouse: 'Мартеллы',
    ruler: 'Доран Мартелл',
    capital: 'sunspear',
    climate: 'Жаркий',
    resources: ['gold', 'food', 'stone'],
    description: 'Пустынные земли, оазисы и торговые пути.',
    holdings: [
      { id: 'sunspear', name: 'Солнечное Копьё', type: 'capital', reserved: true },
      { id: 'dorne_01', name: 'Красный Оазис', type: 'minor' },
      { id: 'dorne_02', name: 'Песчаный Предел', type: 'minor' },
      { id: 'dorne_03', name: 'Долина Пряностей', type: 'minor' },
      { id: 'dorne_04', name: 'Южный Источник', type: 'minor' }
    ]
  },
  {
    id: 'crownlands',
    name: 'Королевские земли',
    greatHouse: 'Корона',
    ruler: 'Король Семи Королевств',
    capital: 'kings_landing',
    climate: 'Умеренный',
    resources: ['food', 'gold', 'wood'],
    description: 'Столица королевства, королевские владения и рынки.',
    holdings: [
      { id: 'kings_landing', name: 'Королевская Гавань', type: 'capital', reserved: true },
      { id: 'crown_01', name: 'Черноводные Холмы', type: 'minor' },
      { id: 'crown_02', name: 'Королевский Лес', type: 'minor' },
      { id: 'crown_03', name: 'Серебряный Брод', type: 'minor' },
      { id: 'crown_04', name: 'Восточный Берег', type: 'minor' }
    ]
  },
  {
    id: 'iron_islands',
    name: 'Железные острова',
    greatHouse: 'Грейджои',
    ruler: 'Бейлон Грейджой',
    capital: 'pyke',
    climate: 'Морской',
    resources: ['iron', 'food', 'wood'],
    description: 'Острова, рыболовство, морская торговля и железо.',
    holdings: [
      { id: 'pyke', name: 'Пайк', type: 'capital', reserved: true },
      { id: 'iron_01', name: 'Соляной Берег', type: 'minor' },
      { id: 'iron_02', name: 'Каменный Остров', type: 'minor' },
      { id: 'iron_03', name: 'Воронья Скала', type: 'minor' },
      { id: 'iron_04', name: 'Морской Предел', type: 'minor' }
    ]
  }
];

// Получить регион по идентификатору.
function getRegion(regionId) {
  return REGIONS.find(region => region.id === regionId) || null;
}

// Получить все регионы.
function getAllRegions() {
  return REGIONS;
}

// Получить владение по идентификатору.
function getHolding(holdingId) {
  for (const region of REGIONS) {
    const holding = region.holdings.find(
      item => item.id === holdingId
    );

    if (holding) {
      return {
        ...holding,
        regionId: region.id,
        regionName: region.name,
        greatHouse: region.greatHouse
      };
    }
  }

  return null;
}

// Получить свободные малые владения региона.
// claimedIds — массив ID уже занятых владений.
function getAvailableHoldings(regionId, claimedIds = []) {
  const region = getRegion(regionId);

  if (!region) return [];

  return region.holdings.filter(holding => {
    return holding.type === 'minor' &&
      !claimedIds.includes(holding.id);
  });
}

// Выбрать случайное свободное владение.
function getRandomAvailableHolding(regionId, claimedIds = []) {
  const available = getAvailableHoldings(regionId, claimedIds);

  if (available.length === 0) return null;

  const index = Math.floor(Math.random() * available.length);

  return {
    ...available[index],
    regionId,
    regionName: getRegion(regionId).name,
    greatHouse: getRegion(regionId).greatHouse
  };
}

module.exports = {
  REGIONS,
  getRegion,
  getAllRegions,
  getHolding,
  getAvailableHoldings,
  getRandomAvailableHolding
};
