import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildShopCatalog, filterShopCatalog } from '../packages/game/dist/ui/shopCatalog.js';

const names = ['game', 'characters', 'skills', 'items', 'obstacles', 'themes', 'events', 'economy'];
const content = Object.fromEntries(names.map(name => [
  name, JSON.parse(readFileSync(new URL(`../config/${name}.json`, import.meta.url), 'utf8')),
]));

test('storefront shelves hide pure config browse cards and reserved character offers while keeping real goods', () => {
  const catalog = buildShopCatalog(content);
  // 底层目录契约保持不变：待开放经验卡与云端保留角色 offer 仍可查询
  assert.equal(catalog.find(o => o.id === 'offer_xp_card').availability, 'coming-soon');

  const items = filterShopCatalog(catalog, 'items');
  assert.ok(items.some(l => l.kind === 'itemUpgrade'), 'item upgrades remain on item shelf');
  assert.ok(items.some(l => l.id === 'offer_xp_card'), 'explicitly coming-soon item preview card contract kept');
  assert.ok(!items.some(l => l.id.startsWith('preview_')), 'no (配置)/仅浏览配置/素材占位 cards on item shelf');
  assert.ok(!items.some(l => l.category !== 'items'), 'item shelf contains only item-category listings');
  assert.ok(!items.some(l => /char_[a-z]+/.test(l.rewardText)), 'no raw character id labels on item shelf');

  for (const category of ['scene', 'currency', 'items', 'special']) {
    const shown = filterShopCatalog(catalog, category);
    assert.ok(!shown.some(l => l.availability === 'browse'), `${category}: browse-only config cards hidden`);
  }

  const special = filterShopCatalog(catalog, 'special');
  assert.equal(special.filter(l => l.kind === 'character').length, 10);
  assert.equal(special.filter(l => l.kind === 'shard').length, 10);
  assert.ok(!special.some(l => l.kind === 'offer' && l.category === 'character'), 'no duplicate unpurchasable role offers in role tab');
});

test('reserved character offers resolve to Chinese character names instead of raw ids', () => {
  const catalog = buildShopCatalog(content);
  const rina = catalog.find(o => o.id === 'offer_character_rina');
  assert.equal(rina.category, 'character');
  assert.equal(rina.rewardText, '莉娜 ×1');
  assert.ok(!rina.description.includes('char_rina'));
});

test('production nginx task config proxies events endpoints to 8768 without swallowing leaderboard routes', () => {
  const conf = readFileSync(new URL('../apps/server/nginx-missions.conf', import.meta.url), 'utf8');
  const match = conf.match(/location\s+~\s+(\S+)\s*\{[^}]*proxy_pass\s+http:\/\/127\.0\.0\.1:8768/s);
  assert.ok(match, 'nginx-missions.conf routes to 127.0.0.1:8768');
  const re = new RegExp(match[1]);
  for (const path of ['/api/missions', '/api/missions/session', '/api/achievements', '/api/achievements/claim',
    '/api/events', '/api/events/claim', '/api/events/draw']) {
    assert.ok(re.test(path), `${path} must reach mission/event service on 8768`);
  }
  for (const path of ['/api/leaderboard', '/api/runs', '/api/users/me', '/api']) {
    assert.ok(!re.test(path), `${path} must stay on leaderboard gateway, not 8768`);
  }
});
