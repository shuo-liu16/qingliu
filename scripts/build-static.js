'use strict';

/**
 * 静态构建：抓取 → 聚类 → 输出 dist/
 * GitHub Actions 每半小时跑一次，GitHub Pages 只托管产物，不需要任何服务器。
 *
 * 用法: node scripts/build-static.js [--out dist]
 */

const fs = require('fs');
const path = require('path');

const { SOURCES } = require('../lib/sources');
const { fetchFeed, enrichSummaries } = require('../lib/feed');
const { shape } = require('../lib/payload');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = path.resolve(ROOT, outIdx >= 0 ? args[outIdx + 1] : 'dist');
const PUBLIC = path.join(ROOT, 'public');
const MIN_ITEMS = 20;

/** 构建总时长上限：超时就失败，绝不允许「进程悄悄退出、步骤却显示成功」 */
const watchdog = setTimeout(() => {
  console.error('✗ 构建超时（5 分钟），强制退出');
  process.exit(1);
}, 5 * 60 * 1000);

async function fetchAll(sources) {
  const all = [];
  const status = [];

  const one = async (s) => {
    try {
      const items = await fetchFeed(s);
      return { source: s, items: items.slice(0, 40), ok: true, error: null };
    } catch (e) {
      return { source: s, items: [], ok: false, error: e.message };
    }
  };

  const results = await Promise.all(sources.map(one));

  // 失败的源再试一次（跨境网络抖动很常见）
  for (let i = 0; i < results.length; i++) {
    if (results[i].ok) continue;
    const retry = await one(results[i].source);
    if (retry.ok) results[i] = retry;
  }

  for (const r of results) {
    all.push(...r.items);
    status.push({ id: r.source.id, name: r.source.name, url: r.source.url, ok: r.ok, count: r.items.length, error: r.error });
    console.log(`  ${r.ok ? '✓' : '✗'} ${r.source.name.padEnd(16)} ${r.ok ? r.items.length + ' 条' : r.error}`);
  }
  return { all, status };
}

async function main() {
  console.log(`[1/3] 抓取 ${SOURCES.length} 个源`);
  const started = Date.now();
  const { all, status } = await fetchAll(SOURCES);

  if (all.length < MIN_ITEMS) {
    console.error(`✗ 只抓到 ${all.length} 条（少于 ${MIN_ITEMS}），本次不覆盖线上内容`);
    process.exit(1);
  }

  console.log(`[2/3] 补摘要 + 聚类（${all.length} 条）`);
  await enrichSummaries(all, 16);
  const payload = shape(all, status, SOURCES.length);

  if (!payload.clusters.length) {
    console.error('✗ 聚类结果是空的，本次不覆盖线上内容');
    process.exit(1);
  }

  console.log(`[3/3] 写入 ${path.relative(ROOT, OUT)}/`);
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
  fs.cpSync(PUBLIC, OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
  fs.writeFileSync(path.join(OUT, 'data', 'news.json'), JSON.stringify(payload));

  // 兼容：本地用 server.js 时，静态文件放在 public/data 下也能读到
  fs.mkdirSync(path.join(PUBLIC, 'data'), { recursive: true });
  fs.writeFileSync(path.join(PUBLIC, 'data', 'news.json'), JSON.stringify(payload));

  // 自检：产物必须真实存在，避免「步骤成功但没东西可发」
  const artifact = path.join(OUT, 'data', 'news.json');
  const size = fs.existsSync(artifact) ? fs.statSync(artifact).size : 0;
  if (size < 10 * 1024) {
    console.error(`✗ 产物异常（${size} 字节），本次不覆盖线上内容`);
    process.exit(1);
  }

  const kb = (size / 1024).toFixed(0);
  console.log(
    `完成：${payload.stats.kept} 条 / ${payload.stats.events} 个事件 / ` +
    `合并 ${payload.stats.merged} / 摘要 ${payload.stats.withSummary} 条 · ` +
    `JSON ${kb}KB · 耗时 ${((Date.now() - started) / 1000).toFixed(1)}s`
  );

  clearTimeout(watchdog);
  process.exit(0);
}

main().catch((e) => {
  console.error('✗ 构建失败:', e && e.stack ? e.stack : e);
  process.exit(1);
});
