# Taproom 改动清单

2026-12-15 · v0.1.0-beta · 基于 SillyTavern 1.19.1，提交 `82b64a45c34facbc98ff4b9f33c067d3ccab6a17`。

## 运行时改动

自定义前端集中在 `public/neo/`。保留该内部路径、原设置键和 `?neo` 兼容别名。日常入口使用 `?taproom`，临时回退使用 `?classic`。原版 `public/index.html` 只有三行带 Taproom 注释的新增内容。

| 插入位置 | 文件 | 用途 |
| --- | --- | --- |
| base 之后 | neo-boot.js | 选定模式、设置图标、在原版移除预加载遮罩后淡出开屏 |
| mobile-styles.css 之后、user.css 之前 | neo.css | 双端布局、配色和动效，保留用户样式覆盖顺序 |
| script.js 之后 | neo.js | 等待 APP_READY 后挂载导航、欢迎页和 API 工作台 |

`core/` 连接上游事件、设置和返回操作。`ui/` 复用上游控件，支持连接方案、拉取模型及手填模型 ID。密钥继续交给原版流程处理。`assets/` 包含 32、64、128 和 256 像素的品牌 PNG。后端、默认资源、插件接口、启动脚本、依赖清单及测试保持上游版本。

## 合并上游后复查

1. 检查三处入口顺序和原版加载器的移除时机，分别验证首次开屏、经典回退与减少动态效果。
2. 在 1440×900 和 390×844 下检查角色选择、插件抽屉、手填模型、发送及上滑阅读。
3. 运行 `npm run lint`、`npm ci --ignore-scripts --prefix tests` 和 `npm run test:unit --prefix tests -- --runInBand`。

仓库仅保留只读 PR 检查。移除上游发布、议题及 PR 管理、自动审查配置、社区模板和重复的多语言首页。合并时保留根目录项目说明与 LICENSE。
