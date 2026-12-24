import type { GameContent } from '../config/configTypes.js';

/** 与设置页一致：live/draft 可选；省略或失效的本机选择回首个 live 主题。 */
export function resolveRunThemeId(content: GameContent, themeId?: string): string | undefined {
  const themes = (content.themes?.items ?? []).filter(theme => theme.status === 'live' || theme.status === 'draft');
  return (themes.find(theme => theme.id === themeId) ?? themes.find(theme => theme.status === 'live') ?? themes[0])?.id;
}

/** 每局从同一份权威配置派生主题玩法，不修改共享内容；客户端和服务端都由 RunnerSim 使用。 */
export function contentForRunTheme(content: GameContent, themeId?: string): GameContent {
  const id = resolveRunThemeId(content, themeId);
  const scenery = (content.themes?.items ?? []).find(theme => theme.id === id)?.['scenery'];
  const obstacles = { ...content.obstacles };
  if (scenery !== 'library') delete obstacles['antigrav'];
  if (scenery !== 'forgeheart') delete obstacles['tideAware'];
  const crossings = obstacles.crossings;
  if (scenery === 'stormspire') obstacles.crossings = crossings?.ring ? { ring: crossings.ring } : undefined;
  else if (scenery === 'titan') obstacles.crossings = crossings?.rib ? { rib: crossings.rib } : undefined;
  else delete obstacles.crossings;
  if (scenery !== 'stormspire') { delete obstacles.warp; delete obstacles.coinRain; delete obstacles.lowGrav; }
  const patterns = obstacles.patterns.filter(pattern => !pattern.themes?.length || pattern.themes.includes(id ?? ''));
  const patternIds = new Set(patterns.map(pattern => pattern.id));
  const difficultyCurve = obstacles.difficultyCurve.map(band => ({
    ...band,
    poolWeights: Object.fromEntries(Object.entries(band.poolWeights).filter(([patternId]) => patternIds.has(patternId))),
  }));
  return { ...content, obstacles: { ...obstacles, patterns, difficultyCurve } };
}
