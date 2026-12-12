# 清流

> 信息太多，读这一页。

把 13 个信息源压成每天 8 条精选的阅读应用。自动去重、合并同一事件的重复报道、按兴趣排序。
不需要服务器：抓取由 GitHub Actions 定时执行，页面托管在 GitHub Pages 上。

## 它怎么自动更新

```
GitHub Actions（每 30 分钟）
   └─ node scripts/build-static.js
        ├─ 并发抓取 sources.json 里的 RSS
        ├─ 抽取摘要 / 分类 / 按标题聚类去重
        └─ 输出 dist/data/news.json
   └─ 发布 dist/ 到 GitHub Pages
        └─ 打开链接就是最新的
```

页面本身是纯静态的：优先请求实时接口（本地跑 `server.js` 时），拿不到就读构建好的 `data/news.json`。
所以同一套前端既能本地开发，也能直接托管在 Pages 上。

## 部署（约 3 分钟）

1. 在 GitHub 新建一个仓库（public 才免费支持 Pages）。
2. 推送这个目录：
   ```bash
   git remote add origin https://github.com/<你的用户名>/qingliu.git
   git push -u origin main
   ```
3. 仓库 **Settings → Pages → Source** 选 **GitHub Actions**。

推上去之后 Actions 会自动跑第一次，链接是 `https://<用户名>.github.io/qingliu/`。
之后每 30 分钟自动更新，手机浏览器打开 → 分享 → 添加到主屏幕，就是一个 App。

## 加源 / 换源

编辑根目录的 `sources.json`，提交后下一次运行就会生效：

```json
{ "name": "少数派", "url": "https://sspai.com/feed", "weight": 9, "cat": "depth", "lang": "zh" }
```

- `weight`：0-10，信息密度权重，影响排序
- `cat`：`ai` / `product` / `business` / `depth` / `engineering` / `science`（无关键词命中时的兜底分类）
- `lang`：`zh` / `en`

## 本地开发

```bash
npm start                 # http://localhost:4173，带实时抓取和接口
node scripts/build-static.js   # 只生成静态产物到 dist/
```

本地模式下可以实时添加 RSS 源（会验证可读性）；静态模式下加源只能改 `sources.json`。

## 目录

```
server.js              本地/自建服务器（接口 + 静态文件）
lib/feed.js            RSS/Atom 抓取解析、编码识别、正文摘要兜底
lib/pipeline.js        摘要抽取、分类、IDF 加权聚类
lib/payload.js         数据包组装（两种模式共用）
lib/sources.js         源配置加载
sources.json           信息源列表（改这里就能加源）
public/                前端，无框架无构建
scripts/build-static.js 静态构建
scripts/shot.js        截图自测工具（CDP）
```

## 已知限制

- **定时任务会被降频**。GitHub 对久未提交的仓库限制 `schedule` 触发，实测从配置的 48 次/天掉到 **3-5 次/天**（约 6-8 小时才更新一次）。工作流里加了一步「心跳提交」（每 6 小时补一次 `[skip ci]` 提交）来保持仓库活跃，能缓解但不保证恢复到 30 分钟一次。要求更实时的话，把 cron 换成外部定时器调用 `workflow_dispatch`，或改用 Cloudflare Workers Cron。
- 即使不降频，cron 本身也有延迟，高峰时段晚 5-20 分钟属正常。
- 连续 60 天无提交仍会停用定时任务；心跳提交同时也是为此兜底，若真停了，去 Actions 点一次 Enable 即可。
- 单次构建失败不会覆盖线上内容（脚本会自检产物，失败即不发布），所以线上最坏情况是「停在几小时前的版本」，不会白屏。
- 页面首屏约 40KB（gzip 后），数据包约 45KB / 次。
- RSS 摘要靠首段抽取，属于「够用来判断值不值得读」，不是精读替代品。
