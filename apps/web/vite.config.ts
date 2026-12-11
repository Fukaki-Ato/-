import { defineConfig, type Plugin } from 'vite';
import { readFile, cp, mkdir } from 'node:fs/promises';
import { join, normalize, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rankPageGateway } from './rankPageGateway.js';

/** Vite setup for the Web app: config is public and runtime assets are copied to dist. */
const assetsDir = fileURLToPath(new URL('../../assets', import.meta.url));
const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  // 音频：dev 中间件按真实 MIME 下发，避免 <audio> 依赖嗅探
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  // 大厅背景循环视频：<video> 对 octet-stream 直接拒绝解码，MIME 必须给对
  '.mp4': 'video/mp4',
};

function trAssets(): Plugin {
  let outDir = '';
  let isBuild = false;
  return {
    name: 'tr-assets',
    configResolved(cfg) {
      outDir = resolve(cfg.root, cfg.build.outDir);
      isBuild = cfg.command === 'build';
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0] ?? '';
        if (!url.startsWith('/assets/')) return next();
        let decoded = url.slice('/assets/'.length);
        try { decoded = decodeURIComponent(decoded); } catch { res.statusCode = 400; res.end('bad request'); return; }
        // 前缀检查必须补路径分隔符：不带 sep 会放过 assetsX/ 这类同前缀兄弟目录（审查 W-4）
        const p = normalize(join(assetsDir, decoded));
        if (!p.startsWith(assetsDir + sep)) { res.statusCode = 403; res.end('forbidden'); return; }
        readFile(p)
          .then(buf => {
            res.setHeader('Content-Type', MIME[extname(p).toLowerCase()] ?? 'application/octet-stream');
            res.setHeader('Cache-Control', 'no-store');
            res.end(buf);
          })
          .catch(() => { res.statusCode = 404; res.end('not found'); });
      });
    },
    async closeBundle() {
      if (!isBuild) return;
      await mkdir(join(outDir, 'assets'), { recursive: true });
      await cp(assetsDir, join(outDir, 'assets'), { recursive: true });
    },
  };
}

export default defineConfig({
  base: process.env.TR_WEB_BASE ?? '/',
  publicDir: '../../config',
  plugins: [rankPageGateway(), trAssets()],
  server: {
    host: '127.0.0.1',
    port: 8767,
    strictPort: true,
    proxy: {
      '/api/missions': { target: process.env.TR_MISSION_API ?? 'http://127.0.0.1:8768', changeOrigin: false },
      // 成就与任务同进程（apps/server，见 docs/achievements-backend.md）：生产由站点根 /api/* 反代到 8768，
      // dev 需同样特判，否则 /api/achievements 落入下面的排行榜网关兜底规则而 404。
      '/api/achievements': { target: process.env.TR_MISSION_API ?? 'http://127.0.0.1:8768', changeOrigin: false },
      // 活动与任务/成就同进程（apps/server event-service）：生产由站点根 /api/* 反代到 8768，
      // dev 需同样特判，否则 /api/events 落入下面的排行榜网关兜底规则而 404。
      '/api/events': { target: process.env.TR_MISSION_API ?? 'http://127.0.0.1:8768', changeOrigin: false },
      '/api/': { target: 'http://127.0.0.1:8788', changeOrigin: false,
        rewrite: path => `/thunder-run${path}`, cookiePathRewrite: { '/thunder-run/api': '/api' } },
      '/thunder-run/api/': { target: 'http://127.0.0.1:8788', changeOrigin: false },
    },
    // TR_NO_OPEN=1：CI/自动化冒烟时不弹浏览器（人双击 .bat 时照旧自动打开）
    open: !process.env.TR_NO_OPEN,
  },
  optimizeDeps: {
    include: ['three'],
  },
  build: {
    target: 'es2021',
    // sourcemap 默认关闭（审查 W-5：正式部署不发布源码映射）；需要排查线上问题时 TR_WEB_SOURCEMAP=1 显式开
    sourcemap: process.env.TR_WEB_SOURCEMAP === '1',
  },
});
