# Crosspost — 多平台内容一键发布工具

[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

面向创作者的跨平台内容发布工具，支持 **Markdown 编辑 → 实时预览 → 一键发布** 到 7 个主流平台。

## 支持的平台

| 平台 | 登录方式 | 状态 |
|------|---------|------|
| 微信公众号 | 扫码登录 | ✅ |
| 知乎 | Cookie 登录 | ✅ |
| CSDN | 账号密码登录 | ✅ |
| 掘金 | 账号密码登录 | ✅ |
| 微博 | Cookie 登录 | ✅ |
| 小红书 | 手机验证码登录 | ✅ |
| B 站 | 手机验证码登录 | ✅ |

## 功能特性

- **Markdown 编辑器** — 内置工具栏，支持标题、粗体、斜体、代码块、列表、链接、图片等快捷插入
- **实时预览** — 按平台独立预览，查看各平台实际渲染效果
- **多平台登录** — 扫码 / 密码 / Cookie / 手机验证码，根据平台选择最优登录方式
- **一键发布** — 勾选多个平台，输入内容，一次性发布
- **定时发布** — 设定发布时间，到点自动发布
- **发布历史** — 查看所有发布记录，支持重发
- **图片上传** — 编辑器内粘贴/拖拽图片自动上传

## 技术栈

| 层 | 技术 |
|----|------|
| 前端 | React 18 + TypeScript + Vite + Tailwind CSS |
| 后端 | Node.js + Hono + SQLite |
| 浏览器自动化 | Playwright |
| 包管理 | pnpm monorepo |
| 编辑器 | 自研 Markdown 编辑器（工具栏 + 实时预览） |

## 项目结构

```
crosspost/
├── packages/
│   ├── web/             # React 前端
│   │   └── src/
│   │       ├── editor/  # Markdown 编辑器
│   │       ├── preview/ # 平台预览渲染
│   │       └── lib/     # API 封装
│   ├── server/          # Hono 后端
│   │   └── src/
│   │       ├── routes/  # API 路由
│   │       └── services/# 发布/浏览器/适配器服务
│   └── adapters/        # 7 个平台适配器
│       ├── wechat/
│       ├── zhihu/
│       ├── csdn/
│       ├── juejin/
│       ├── weibo/
│       ├── xiaohongshu/
│       └── bilibili/
├── docs/                # 设计文档
└── data/                # 数据库 & 上传文件
```

## 快速开始

```bash
# 1. 安装依赖
pnpm install

# 2. 初始化数据库
pnpm db:push

# 3. 启动后端 (端口 3000)
pnpm --filter @crosspost/server dev

# 4. 启动前端 (端口 5173)
pnpm --filter @crosspost/web dev

# 5. 打开浏览器
# http://localhost:5173
```

## 环境变量

复制 `.env.example` 为 `.env`：

```env
PORT=3000
DATABASE_PATH=./data/crosspost.db
UPLOAD_DIR=./data/uploads
CORS_ORIGIN=http://localhost:5173
```

## 发布流程

1. 在左侧登录目标平台
2. 用 Markdown 编写文章
3. 右侧预览各平台渲染效果
4. 勾选要发布的平台
5. 可选：设定定时发布时间
6. 点击"发布"——自动完成格式转换、图片上传、内容发布

## License

MIT