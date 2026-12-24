/**
 * GameViews 的 overlay 版实现（S5，两端同源）：把页面装配接到 UiHost。
 * 页面代码全部来自同目录 ui/*（@tr/ui 控件树），本文件只做「场景机视图接口 ↔ 页面构造器」胶水。
 * 主界面额外挂分层背景动效（menuBackdrop）：网格进宿主现有场景、时间走 mount 的 frame
 * 回调——页面卸载时 frame 钩子随宿主清空、动效对象在此 dispose，天然「离开即暂停」。
 * 本包受禁令约束：零 DOM/wx。
 */
import type { GameContent } from '@tr/game/core/config/configTypes.js';
import type {
  AchievementsActions, AchievementsPageView, BootHandle, CharacterSelectPageActions,
  GameViews, HudHandle, ResultActions, RunSummary, SelectActions, SelectExtras, SettingsActions,
  ShopActions, StartActions, StartHandle, VolumeSettings,
} from '../flow/views.js';
import type { EventsActions } from '../flow/eventViews.js';
import type { ChestActions } from '../flow/chest.js';
import { DEFAULT_MUSIC_VOLUME, DEFAULT_SFX_VOLUME } from '../core/audio/audioDirector.js';
import type { EntryMethod } from '../flow/session.js';
import type { LeaderboardService } from '../flow/leaderboard.js';
import type { UiHost } from '@tr/framework/ui/host.js';
import { buildBootPage } from './bootView.js';
import { buildStartPage } from './startView.js';
import { buildLobbyPage } from './lobbyView.js';
import { buildHudPage } from './hudView.js';
import { buildResultPage } from './resultView.js';
import { buildShopPage } from './shopView.js';
import { buildChestPage } from './chestView.js';
import { buildEventsPage } from './eventsView.js';
import { buildSettingsPage } from './settingsView.js';
import { buildAchievementsPage } from './achievementsView.js';
import { createMenuBackdrop, type BackdropSet, type MenuBackdrop } from './menuBackdrop.js';
import type { BadgeSet } from './badges.js';

export interface OverlayViewsDeps {
  host: UiHost;
  /** 大厅徽标贴图（壳侧加载注入；缺省时徽标位退化为空槽） */
  badges?: BadgeSet;
  /** 主界面背景贴图（Web 为循环视频；缺省回主题纯色底） */
  backdrop?: BackdropSet;
  /**
   * 「现在是不是主界面」的通报口：背景是循环视频，而视频元素只能待在壳层
   * （本包禁令：零 DOM），所以由壳层注入回调，视图只报可见性。缺省＝没人管视频。
   */
  onLobbyVisible?(visible: boolean): void;
  shopRenderer?: (content: GameContent, actions: ShopActions) => () => void;
  /** 宝箱页 DOM renderer（web 壳注入）；缺省走 canvas 版 buildChestPage */
  chestRenderer?: (content: GameContent, actions: ChestActions) => () => void;
  eventsRenderer?: (content: GameContent, actions: EventsActions) => () => void;
  lobbyRenderer?: (content: GameContent, actions: SelectActions, currentCharId: string, extras?: SelectExtras) => () => void;
  settingsRenderer?: (
    content: GameContent, actions: SettingsActions, currentThemeId: string | null, volumePrefs?: VolumeSettings,
  ) => () => void;
  achievementsRenderer?: (content: GameContent, page: AchievementsPageView, actions: AchievementsActions) => () => void;
  resultRenderer?: (summary: RunSummary, best: number, actions: ResultActions) => () => void;
  hudRenderer?: () => HudHandle;
  leaderboardRenderer?: (service: LeaderboardService, actions: { onBack(): void }) => () => void;
  welfareRenderer?: (mode: 'tasks' | 'handbook', actions: { onBack(): void }) => () => void;
  inventoryRenderer?: (actions: { onBack(): void; onShop?(): void }) => () => void;
  selectRenderer?: (
    content: GameContent,
    actions: CharacterSelectPageActions,
    currentCharId: string,
    entry: EntryMethod | null,
  ) => () => void;
}

export interface OverlayViews extends GameViews { dispose(): void }

export function createOverlayViews(deps: OverlayViewsDeps): OverlayViews {
  const { host } = deps;
  let backdrop: MenuBackdrop | null = null;
  let disposeCharacterSelect: (() => void) | null = null;
  let disposeShopRenderer: (() => void) | null = null;
  let disposeChestRenderer: (() => void) | null = null;
  let disposePanelRenderer: (() => void) | null = null;
  const clearShopRenderer = (): void => {
    const dispose = disposeShopRenderer;
    disposeShopRenderer = null;
    dispose?.();
  };
  const clearChestRenderer = (): void => {
    const dispose = disposeChestRenderer;
    disposeChestRenderer = null;
    dispose?.();
  };
  const clearCharacterSelect = (): void => {
    const dispose = disposeCharacterSelect;
    disposeCharacterSelect = null;
    dispose?.();
  };
  const clearTransient = (): void => {
    clearCharacterSelect(); clearShopRenderer(); clearChestRenderer();
    const dispose = disposePanelRenderer;
    disposePanelRenderer = null;
    dispose?.();
  };
  const lobby = (visible: boolean): void => deps.onLobbyVisible?.(visible);
  const stopBackdrop = (): void => { backdrop?.dispose(); backdrop = null; lobby(false); };

  return {
    renderBoot(): BootHandle {
      clearTransient();
      stopBackdrop();
      const page = buildBootPage(host);
      host.mount(page.view);
      return page.handle;
    },

    renderStart(actions: StartActions): StartHandle {
      clearTransient();
      stopBackdrop();
      const page = buildStartPage(host, actions);
      host.mount(page.view);
      return page.handle;
    },

    renderSelect(
      content: GameContent,
      actions: SelectActions,
      currentCharId: string,
      _entry: EntryMethod | null,
      extras?: SelectExtras,
    ): void {
      clearTransient();
      if (deps.lobbyRenderer) {
        stopBackdrop();
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.lobbyRenderer(content, actions, currentCharId, extras);
        return;
      }
      const page = buildLobbyPage(host, {
        content,
        actions,
        currentCharId,
        extras: { coins: extras?.coins ?? 0, diamonds: extras?.diamonds ?? 0, badges: deps.badges },
        slots: { onShop: actions.onShop, onSettings: actions.onSettings, onRank: actions.onLeaderboard,
          onTasks: actions.onTasks, onHandbook: actions.onHandbook, onEvent: actions.onEvents,
          onChest: actions.onChest ?? actions.onInventory, onAchievements: actions.onAchievements },
      });
      stopBackdrop();
      let frame: ((t: number) => void) | undefined;
      if (deps.backdrop) {
        backdrop = createMenuBackdrop(host.overlay.scene, host.overlay.camera, deps.backdrop);
        const bd = backdrop;
        frame = t => bd.step(t);
      }
      host.mount(page.view, { frame });
      lobby(true);
    },

    ...(deps.selectRenderer ? {
      renderCharacterSelectPage(
        content: GameContent,
        actions: CharacterSelectPageActions,
        currentCharId: string,
        entry: EntryMethod | null,
      ): void {
        clearTransient();
        stopBackdrop();
        host.mount(host.makeView(), { transparent: true });
        const renderer = deps.selectRenderer;
        if (renderer) disposeCharacterSelect = renderer(content, actions, currentCharId, entry);
      },
    } : {}),

    renderShop(content: GameContent, actions: ShopActions): void {
      clearTransient();
      stopBackdrop();
      if (deps.shopRenderer) {
        host.mount(host.makeView(), { transparent: true });
        disposeShopRenderer = deps.shopRenderer(content, actions);
        return;
      }
      host.mount(buildShopPage(host, content, actions).view);
    },

    renderChest(content: GameContent, actions: ChestActions): void {
      clearTransient();
      stopBackdrop();
      if (deps.chestRenderer) {
        host.mount(host.makeView(), { transparent: true });
        disposeChestRenderer = deps.chestRenderer(content, actions);
        return;
      }
      host.mount(buildChestPage(host, content, actions, deps.badges).view);
    },

    renderEvents(content: GameContent, actions: EventsActions): void {
      clearTransient();
      stopBackdrop();
      if (deps.eventsRenderer) {
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.eventsRenderer(content, actions);
        return;
      }
      host.mount(buildEventsPage(host, content, actions).view);
    },

    renderSettings(content: GameContent, actions: SettingsActions, currentThemeId: string | null, volumePrefs?: VolumeSettings): void {
      clearTransient();
      stopBackdrop();
      if (deps.settingsRenderer) {
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.settingsRenderer(content, actions, currentThemeId, volumePrefs);
        return;
      }
      host.mount(buildSettingsPage(host, { content, actions, currentThemeId, volumePrefs: volumePrefs ?? { music: DEFAULT_MUSIC_VOLUME, sfx: DEFAULT_SFX_VOLUME } }).view);
    },

    renderAchievements(content: GameContent, page: AchievementsPageView, actions: AchievementsActions): void {
      clearTransient();
      stopBackdrop();
      if (deps.achievementsRenderer) {
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.achievementsRenderer(content, page, actions);
        return;
      }
      host.mount(buildAchievementsPage(host, { page, actions }).view);
    },


    ...(deps.leaderboardRenderer ? {
      renderLeaderboard(service: LeaderboardService, actions: { onBack(): void }): void {
        clearTransient(); stopBackdrop();
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.leaderboardRenderer!(service, actions);
      },
    } : {}),

    ...(deps.welfareRenderer ? {
      renderWelfare(mode: 'tasks' | 'handbook', actions: { onBack(): void }): void {
        clearTransient(); stopBackdrop();
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.welfareRenderer!(mode, actions);
      },
    } : {}),

    ...(deps.inventoryRenderer ? {
      renderInventory(actions: { onBack(): void; onShop?(): void }): void {
        clearTransient(); stopBackdrop();
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.inventoryRenderer!(actions);
      },
    } : {}),

    mountHud(): HudHandle {
      clearTransient();
      stopBackdrop();
      if (deps.hudRenderer) {
        host.mount(host.makeView(), { transparent: true });
        const handle = deps.hudRenderer();
        disposePanelRenderer = () => handle.dispose();
        return handle;
      }
      const page = buildHudPage(host);
      host.mount(page.view, { transparent: true });
      return page.handle;
    },

    renderResult(summary: RunSummary, best: number, actions: ResultActions): void {
      clearTransient();
      stopBackdrop();
      if (deps.resultRenderer) {
        host.mount(host.makeView(), { transparent: true });
        disposePanelRenderer = deps.resultRenderer(summary, best, actions);
        return;
      }
      host.mount(buildResultPage(host, { summary, best, actions }).view);
    },

    toast(msg: string): void {
      host.toast(msg);
    },

    dispose(): void {
      clearTransient();
      stopBackdrop();
    },
  };
}
