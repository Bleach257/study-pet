# 学习宠物 StudyPet 🐱🎮

一款部署在 GitHub Pages 上的像素风学习监督小应用：**开始学习喂饱你的宠物，长时间不学习它会饿肚子**，任务截止前 24–48 小时收到系统提醒。

## 功能

- **学习开关 + 计时器**：一键开始/结束学习，记录每次会话时长；刷新或关闭页面后自动恢复计时
- **像素宠物**：4 只宠物（喵喵猫 / 旺财狗 / 团子仓鼠 / 豆豆恐龙），每只有开心、普通、饿了、挨饿 4 种状态立绘
- **饱食度机制**：每学习 1 分钟 +1 点（上限 100），离线每 30 分钟 −1 点——隔天回来，宠物真的会饿着等你
- **中央任务栏**：自定义标题、截止日期时间、优先级、备注；按紧迫度倒计时，临近 48h 变黄、24h 变红闪烁
- **提醒**：浏览器通知权限开启后，任务跨过 48h / 24h 阈值时弹系统通知（每任务每档一次）；安装为 PWA 后即使页面关闭、只要浏览器在运行，Service Worker 也会按时提醒
- **统计**：今日 / 本周学习时长、连续打卡天数
- **学习统计图表**：按天 / 周 / 月聚合学习时长的折线图，支持悬停查看（十字准线 + 提示框）、键盘方向键浏览、表格视图

所有数据保存在浏览器 `localStorage` 中，无需账号、无服务器、不上传任何信息。

## 部署到 GitHub Pages

1. 在 GitHub 上新建一个仓库（例如 `study-pet`，Public）
2. 把本目录推送上去：

   ```bash
   git remote add origin https://github.com/<你的用户名>/study-pet.git
   git push -u origin main
   ```

3. 仓库页面 → **Settings** → **Pages** → Build and deployment → Source 选 **Deploy from a branch**，分支选 `main` / `/ (root)`，保存
4. 等约 1 分钟，访问 `https://<你的用户名>.github.io/study-pet/`

纯静态文件，无需构建步骤。

## 本地开发

直接用任意静态服务器打开即可（Service Worker 和通知需要 `http://localhost` 或 HTTPS）：

```bash
npx serve .
# 或
python3 -m http.server 8000
```

## 运行测试

```bash
node tools/smoke-test.js
```

## 重新生成图标

```bash
node tools/gen-icons.js
```

## 目录结构

```
study-pet/
├── index.html          # 单页入口
├── css/style.css       # 像素风 UI
├── js/
│   ├── app.js          # 主控制器
│   ├── timer.js        # 学习计时与会话
│   ├── pet.js          # 饱食度状态机
│   ├── tasks.js        # 任务 CRUD 与倒计时
│   ├── notify.js       # 通知调度
│   ├── stats.js        # 学习统计折线图（日/周/月聚合）
│   ├── sprites.js      # 像素精灵数据（字符网格定义，改这里=换造型）
│   └── storage.js      # localStorage 封装
├── assets/icons/       # PWA 图标（由 tools/gen-icons.js 生成）
├── sw.js               # Service Worker：缓存 + 关页后定时提醒
├── manifest.json       # PWA 清单
└── tools/              # 图标生成 & 冒烟测试脚本
```

## 自定义像素画

`js/sprites.js` 里每只宠物是 16×16 的字符网格，每个字母对应调色板里的一种颜色，`.` 为透明。直接改字符就能换造型，改 `patches` 可以调整不同心情的表情。画完跑 `node tools/gen-icons.js` 可以顺手换掉 App 图标。

## 提醒的诚实说明

网页应用无法在浏览器完全关闭时推送通知（浏览器安全限制）。因此：

- **推荐用法**：让朋友把网站安装成 PWA（浏览器地址栏的安装图标）或设为起始页并保持浏览器开启
- 页面开着时，每分钟轮询，跨过 48h/24h 阈值即弹通知
- 浏览器开着但页面关闭时，Service Worker 继续按分钟级检查并提醒
- 未来如需真·离线推送，可加一个免费云函数 + Web Push（VAPID），代码里 `notify.js` 已预留结构

## License

MIT
