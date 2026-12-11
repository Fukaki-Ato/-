import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export class MissionStore {
  constructor(dbPath) {
    if (dbPath !== ':memory:') mkdirSync(dirname(resolve(dbPath)), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS wallets (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        item TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount >= 0),
        PRIMARY KEY(user_id, item)
      );
      CREATE TABLE IF NOT EXISTS mission_periods (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        period_type TEXT NOT NULL CHECK(period_type IN ('daily', 'weekly')),
        period_id TEXT NOT NULL, definitions_json TEXT NOT NULL,
        progress_json TEXT NOT NULL DEFAULT '{}', claimed_json TEXT NOT NULL DEFAULT '{}',
        PRIMARY KEY(user_id, period_type, period_id)
      );
      CREATE TABLE IF NOT EXISTS weekly_characters (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        period_id TEXT NOT NULL, char_id TEXT NOT NULL,
        PRIMARY KEY(user_id, period_id, char_id)
      );
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        started_at INTEGER NOT NULL, daily_id TEXT NOT NULL, weekly_id TEXT NOT NULL,
        seed INTEGER NOT NULL, char_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open'
          CHECK(status IN ('open', 'finished')), finished_at INTEGER,
        payload_hash TEXT, valid_run INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS runs_by_user ON runs(user_id, started_at);
      CREATE TABLE IF NOT EXISTS replay_rulesets (id TEXT PRIMARY KEY, definition_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS service_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS achievement_stats (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        stat TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0 CHECK(value >= 0),
        PRIMARY KEY(user_id, stat)
      );
      CREATE TABLE IF NOT EXISTS achievement_claims (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        achievement_id TEXT NOT NULL, claimed_at INTEGER NOT NULL,
        PRIMARY KEY(user_id, achievement_id)
      );
      CREATE TABLE IF NOT EXISTS event_progress (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_id TEXT NOT NULL, period_id TEXT NOT NULL,
        progress_json TEXT NOT NULL DEFAULT '{}', claimed_json TEXT NOT NULL DEFAULT '{}',
        PRIMARY KEY(user_id, event_id, period_id)
      );
    `);
    // 旧行保留 NULL：无装备、主题走默认；迁移失败需在启动时暴露。
    const columns = new Set(this.db.prepare('PRAGMA table_info(runs)').all().map(column => column.name));
    if (!columns.has('items_json')) this.db.exec('ALTER TABLE runs ADD COLUMN items_json TEXT');
    if (!columns.has('theme_id')) this.db.exec('ALTER TABLE runs ADD COLUMN theme_id TEXT');
    if (!columns.has('rules_id')) this.db.exec('ALTER TABLE runs ADD COLUMN rules_id TEXT REFERENCES replay_rulesets(id)');
    this.statements = {
      user: this.db.prepare('SELECT id FROM users WHERE id = ?'),
      createUser: this.db.prepare('INSERT INTO users(id, created_at) VALUES(?, ?)'),
      addPeriod: this.db.prepare(`INSERT OR IGNORE INTO mission_periods
        (user_id, period_type, period_id, definitions_json) VALUES(?, ?, ?, ?)`),
      period: this.db.prepare(`SELECT definitions_json, progress_json, claimed_json
        FROM mission_periods WHERE user_id = ? AND period_type = ? AND period_id = ?`),
      replacePeriod: this.db.prepare(`UPDATE mission_periods SET definitions_json = ?, progress_json = ?
        WHERE user_id = ? AND period_type = ? AND period_id = ?
          AND definitions_json = ? AND progress_json = ? AND claimed_json = ?`),
      saveProgress: this.db.prepare(`UPDATE mission_periods SET progress_json = ?
        WHERE user_id = ? AND period_type = ? AND period_id = ?`),
      saveClaimed: this.db.prepare(`UPDATE mission_periods SET claimed_json = ?
        WHERE user_id = ? AND period_type = ? AND period_id = ?`),
      wallet: this.db.prepare('SELECT item, amount FROM wallets WHERE user_id = ? ORDER BY item'),
      addWallet: this.db.prepare(`INSERT INTO wallets(user_id, item, amount) VALUES(?, ?, ?)
        ON CONFLICT(user_id, item) DO UPDATE SET amount = amount + excluded.amount`),
      addRun: this.db.prepare(`INSERT INTO runs(id, user_id, started_at, daily_id, weekly_id, seed, char_id, items_json, theme_id, rules_id)
        VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
      addRuleset: this.db.prepare('INSERT OR IGNORE INTO replay_rulesets(id, definition_json) VALUES(?, ?)'),
      ruleset: this.db.prepare('SELECT definition_json FROM replay_rulesets WHERE id = ?'),
      legacyMarker: this.db.prepare("SELECT value FROM service_metadata WHERE key = 'legacy-replay-baseline'"),
      saveLegacyMarker: this.db.prepare("INSERT INTO service_metadata(key, value) VALUES('legacy-replay-baseline', ?)"),
      bindLegacyRuns: this.db.prepare("UPDATE runs SET rules_id = ? WHERE status = 'open' AND rules_id IS NULL"),
      addStat: this.db.prepare(`INSERT INTO achievement_stats(user_id, stat, value) VALUES(?, ?, ?)
        ON CONFLICT(user_id, stat) DO UPDATE SET value = value + excluded.value`),
      bestStat: this.db.prepare(`INSERT INTO achievement_stats(user_id, stat, value) VALUES(?, ?, ?)
        ON CONFLICT(user_id, stat) DO UPDATE SET value = MAX(value, excluded.value)`),
      stats: this.db.prepare('SELECT stat, value FROM achievement_stats WHERE user_id = ?'),
      claims: this.db.prepare('SELECT achievement_id FROM achievement_claims WHERE user_id = ?'),
      addClaim: this.db.prepare(`INSERT OR IGNORE INTO achievement_claims(user_id, achievement_id, claimed_at)
        VALUES(?, ?, ?)`),
      addEventPeriod: this.db.prepare(`INSERT OR IGNORE INTO event_progress(user_id, event_id, period_id)
        VALUES(?, ?, ?)`),
      eventPeriod: this.db.prepare(`SELECT progress_json, claimed_json
        FROM event_progress WHERE user_id = ? AND event_id = ? AND period_id = ?`),
      saveEventPeriod: this.db.prepare(`UPDATE event_progress SET progress_json = ?, claimed_json = ?
        WHERE user_id = ? AND event_id = ? AND period_id = ?`),
      countOpen: this.db.prepare(`SELECT COUNT(*) AS count FROM runs WHERE user_id = ? AND status = 'open' AND started_at >= ?`),
      run: this.db.prepare('SELECT * FROM runs WHERE id = ? AND user_id = ?'),
      finishRun: this.db.prepare(`UPDATE runs SET status = 'finished', finished_at = ?,
        payload_hash = ?, valid_run = ? WHERE id = ? AND status = 'open'`),
      addCharacter: this.db.prepare(`INSERT OR IGNORE INTO weekly_characters(user_id, period_id, char_id)
        VALUES(?, ?, ?)`),
      characterCount: this.db.prepare('SELECT COUNT(*) AS count FROM weekly_characters WHERE user_id = ? AND period_id = ?'),
      // 数据保留：runs/users 无限增长会持续拖垮 SQLite（审查 S-3）；钱包/期次行靠 FK CASCADE 随用户删除
      purgeFinishedRuns: this.db.prepare(`DELETE FROM runs WHERE status = 'finished' AND finished_at < ?`),
      purgeStaleOpenRuns: this.db.prepare(`DELETE FROM runs WHERE status = 'open' AND started_at < ?`),
      purgeRunlessUsers: this.db.prepare(`DELETE FROM users WHERE created_at < ?
        AND NOT EXISTS (SELECT 1 FROM runs WHERE user_id = users.id)
        AND NOT EXISTS (SELECT 1 FROM wallets WHERE user_id = users.id AND amount > 0)
        AND NOT EXISTS (SELECT 1 FROM mission_periods WHERE user_id = users.id
          AND (progress_json != '{}' OR claimed_json != '{}'))
        AND NOT EXISTS (SELECT 1 FROM weekly_characters WHERE user_id = users.id)
        AND NOT EXISTS (SELECT 1 FROM event_progress WHERE user_id = users.id)
        AND NOT EXISTS (SELECT 1 FROM achievement_stats WHERE user_id = users.id)`),
    };
  }

  transaction(work) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  hasUser(id) { return Boolean(this.statements.user.get(id)); }
  createUser(id, now) { this.statements.createUser.run(id, now); }
  ensurePeriod(userId, period, periodId, definitions) {
    this.statements.addPeriod.run(userId, period, periodId, JSON.stringify(definitions));
    return this.getPeriod(userId, period, periodId);
  }
  getPeriod(userId, period, periodId) {
    const row = this.statements.period.get(userId, period, periodId);
    if (!row) throw new Error('mission period was not initialized');
    return {
      definitions: JSON.parse(row.definitions_json),
      progress: JSON.parse(row.progress_json),
      claimed: JSON.parse(row.claimed_json),
    };
  }
  replacePeriod(userId, period, periodId, expected, definitions, progress) {
    return this.statements.replacePeriod.run(JSON.stringify(definitions), JSON.stringify(progress),
      userId, period, periodId, JSON.stringify(expected.definitions), JSON.stringify(expected.progress),
      JSON.stringify(expected.claimed)).changes === 1;
  }
  saveProgress(userId, period, periodId, progress) {
    this.statements.saveProgress.run(JSON.stringify(progress), userId, period, periodId);
  }
  saveClaimed(userId, period, periodId, claimed) {
    this.statements.saveClaimed.run(JSON.stringify(claimed), userId, period, periodId);
  }
  getWallet(userId) {
    return Object.fromEntries(this.statements.wallet.all(userId).map(row => [row.item, row.amount]));
  }
  addWallet(userId, item, amount) { this.statements.addWallet.run(userId, item, amount); }
  /** 成就终身进度：value→累加（addStat），单局最佳→MAX（bestStat）；itemOf 以 itemOf:<itemId> 为键 */
  achievementStats(userId) {
    return Object.fromEntries(this.statements.stats.all(userId).map(row => [row.stat, Number(row.value)]));
  }
  achievementClaims(userId) {
    return new Set(this.statements.claims.all(userId).map(row => row.achievement_id));
  }
  addStat(userId, stat, value) { this.statements.addStat.run(userId, stat, value); }
  bestStat(userId, stat, value) { this.statements.bestStat.run(userId, stat, value); }
  addClaim(userId, achievementId, claimedAt) { this.statements.addClaim.run(userId, achievementId, claimedAt); }
  /** 活动期次（event-service 专用）：行惰性创建（INSERT OR IGNORE），读不到返回 null 而非抛错 */
  ensureEventPeriod(userId, eventId, periodId) {
    this.statements.addEventPeriod.run(userId, eventId, periodId);
    return this.getEventPeriod(userId, eventId, periodId);
  }
  getEventPeriod(userId, eventId, periodId) {
    const row = this.statements.eventPeriod.get(userId, eventId, periodId);
    if (!row) return null;
    return { progress: JSON.parse(row.progress_json), claimed: JSON.parse(row.claimed_json) };
  }
  saveEventPeriod(userId, eventId, periodId, progress, claimed) {
    this.statements.saveEventPeriod.run(JSON.stringify(progress), JSON.stringify(claimed),
      userId, eventId, periodId);
  }
  createRun(run) {
    this.statements.addRun.run(run.id, run.userId, run.startedAt, run.dailyId, run.weeklyId, run.seed, run.charId,
      run.items?.length ? JSON.stringify(run.items) : null, run.themeId ?? null, run.rulesId ?? null);
  }
  addRuleset({ id, definition }) { this.statements.addRuleset.run(id, JSON.stringify(definition)); }
  getRuleset(id) {
    const row = this.statements.ruleset.get(id);
    return row ? { id, definition: JSON.parse(row.definition_json) } : null;
  }
  adoptLegacyRules(ruleset) {
    return this.transaction(() => {
      this.addRuleset(ruleset);
      const existing = this.statements.legacyMarker.get();
      if (existing) return { id: existing.value, adopted: 0 };
      const adopted = Number(this.statements.bindLegacyRuns.run(ruleset.id).changes);
      this.statements.saveLegacyMarker.run(ruleset.id);
      return { id: ruleset.id, adopted };
    });
  }
  getRun(runId, userId) { return this.statements.run.get(runId, userId) ?? null; }
  countOpenRuns(userId, earliestStartedAt = Number.MIN_SAFE_INTEGER) {
    return Number(this.statements.countOpen.get(userId, earliestStartedAt).count);
  }
  /** 只回收无资产、无进度的陈旧游客；历史对局过期不意味着玩家数据可丢弃。 */
  purge(now, { runRetentionMs = 7 * 24 * 60 * 60 * 1000, userRetentionMs = 30 * 24 * 60 * 60 * 1000, runTicketTtlMs = 24 * 60 * 60 * 1000 } = {}) {
    const runCutoff = now - runRetentionMs;
    const userCutoff = now - userRetentionMs;
    return {
      finishedRuns: this.statements.purgeFinishedRuns.run(runCutoff).changes,
      staleOpenRuns: this.statements.purgeStaleOpenRuns.run(now - runTicketTtlMs).changes,
      runlessUsers: this.statements.purgeRunlessUsers.run(userCutoff).changes,
    };
  }
  markRunFinished(runId, finishedAt, hash, validRun) {
    return Number(this.statements.finishRun.run(finishedAt, hash, validRun ? 1 : 0, runId).changes);
  }
  addWeeklyCharacter(userId, periodId, charId) {
    this.statements.addCharacter.run(userId, periodId, charId);
    return Number(this.statements.characterCount.get(userId, periodId).count);
  }
  close() { this.db.close(); }
}
