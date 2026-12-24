/**
 * Web 活动 API：EventApiCore 的 web 装配（fetch 同源 cookie）。会话与任务 API 共用
 * （MissionApiCore.ensureConnected 的幂等游客 cookie 会话，不自建）；快照钱包经 wallet.syncRewards
 * 按 rewardLedgerId 幂等导入——与任务/成就奖励同一账本高水位（漏传只会延迟入账，不丢失）。
 * 请求语义/401 自愈在 packages/game/flow/eventApiCore（wx 侧接通后复用同一份）。
 */
import type { RewardWalletStore } from '@tr/game/flow/missionRewardWallet.js';
import type { MissionApiCore, MissionTransport } from '@tr/game/flow/missionApiCore.js';
import { EventApiCore } from '@tr/game/flow/eventApiCore.js';

export class EventApi extends EventApiCore {
  constructor(session: MissionApiCore, wallet?: RewardWalletStore) {
    super(webTransport(), session, wallet ? snapshot => wallet.syncRewards(snapshot) : undefined);
  }
}

function webTransport(): MissionTransport {
  return {
    async request(path, method, body) {
      const response = await fetch(`/api/events${path}`, {
        method, credentials: 'same-origin',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
      const data = await response.json().catch(() => null);
      return { status: response.status, data };
    },
  };
}
