# Taproom

**v0.1.0-beta · 首个正式测试版**

Taproom 基于 [SillyTavern 1.19.1](https://github.com/SillyTavern/SillyTavern) 开发，为电脑和手机提供统一的聊天界面。应用版本与上游底座版本分别记录。

## 从这里开始

首次启动后，在欢迎页选择「配置 API」，填写服务地址并通过原版密钥流程连接。可拉取模型列表，也可手填模型 ID。保存连接方案后，选择角色或进入临时聊天。高级选项仍可在原版面板中调整。

- **双端布局**　宽度达到 1024px 时显示 248px 左侧栏。手机使用顶部状态栏和底部导航。阅读历史消息时可暂停自动跟随，回到底部后继续跟随。
- **深夜酒馆**　暖炭棕底色与琥珀高光贯穿欢迎页、角色卡片和聊天区。「深夜归处」拱门图标与开屏由同一幅 GPT 设计稿衍生，支持系统减少动态效果。
- **插件与数据**　完整保留上游扩展加载机制、角色卡、世界书和聊天存储。依赖特定布局的第三方插件仍需单独验证。遇到显示问题可临时切回经典界面。

## Windows

安装 Git 与 Node.js 24，使用有私库访问权限的账号。首次安装时在 PowerShell 执行以下命令。

```powershell
git clone https://github.com/PurLango/Taproom.git
Set-Location Taproom
npm.cmd ci
node server.js
```

## Android · Termux

在 Termux 主目录安装，保持终端运行。

```sh
pkg update
pkg install git nodejs-lts
cd ~
git clone https://github.com/PurLango/Taproom.git
cd Taproom
npm ci
node server.js
```

后续启动只需在项目目录运行 `node server.js`。默认使用本机浏览器打开 [Taproom](http://127.0.0.1:8000/?taproom) 或 [经典界面](http://127.0.0.1:8000/?classic)。两个入口仅临时指定本次界面。已有安装请先备份个人配置与数据，无需重复克隆。

## 维护与许可

详见 [改动清单](PATCHES.md) 和 [上游文档](https://docs.sillytavern.app/)。本项目沿用 [AGPL-3.0](LICENSE)，保留 SillyTavern 贡献者的版权与许可声明。
