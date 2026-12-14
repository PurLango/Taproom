# Taproom

**v0.1.0-beta** · 基于 [SillyTavern 1.19.1](https://github.com/SillyTavern/SillyTavern) 的现代双端酒馆界面。

保留原版 SillyTavern 的完整数据、插件生态与经典模式，重做桌面与移动端交互体验。

## 主要特性

- **双端自适应布局**：电脑端左侧导航栏，手机端底部导航栏，阅读历史消息时不再强制拉回底部。
- **现代 API 连接工作台**：主流服务商快捷切换，支持一键拉取模型列表、自由输入自定义模型 ID 与多连接方案管理；完整原版选项保留在高级面板中。
- **全新视觉与开屏**：统一的暗色酒馆主题、全新欢迎页与角色卡片视图。
- **原版生态兼容**：完整保留原版扩展、角色卡、世界书与数据存储，随时可切换回经典界面。

## 快速开始

需要提前安装 Git 与 Node.js 20+。

### Windows (PowerShell)

```powershell
git clone https://github.com/PurLango/Taproom.git
Set-Location Taproom
npm.cmd ci
node server.js
```

### Android (Termux)

```sh
pkg update && pkg install git nodejs-lts
cd ~
git clone https://github.com/PurLango/Taproom.git
cd Taproom
npm ci
node server.js
```

启动后在浏览器打开 `http://127.0.0.1:8000` 即可使用（可通过 `?taproom` 或 `?classic` 临时切换界面）。

> 当前为早期测试版（Beta），部分依赖原版特定 DOM 布局的第三方插件仍在持续适配中；如需迁移已有酒馆数据，建议先做好备份。

## 许可

基于 [AGPL-3.0](LICENSE) 协议，保留 SillyTavern 上游贡献者的版权与许可声明。技术改动摘要见 [PATCHES.md](PATCHES.md)。
