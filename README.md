# LaTeX 多人实时协同编辑器

一个支持多人实时协同编辑的LaTeX编辑器，基于CRDT算法实现无冲突协同编辑。

## 功能特性

- 🎯 **实时协同编辑**: 基于Yjs CRDT算法，支持多人实时编辑，无冲突合并
- 📝 **专业LaTeX编辑**: CodeMirror 6编辑器，语法高亮，自动补全
- 🎨 **实时公式渲染**: KaTeX实时渲染LaTeX公式
- 📄 **PDF编译导出**: 后端调用latexmk编译生成PDF
- 👥 **协作者管理**: 权限管理，在线用户显示，光标同步
- 📚 **版本控制**: 历史版本快照，版本回滚
- 🔒 **用户认证**: JWT认证，权限控制

## 技术栈

### 前端
- React 18 + TypeScript
- Vite 构建工具
- TailwindCSS 样式框架
- Yjs + y-websocket 协同编辑
- CodeMirror 6 编辑器
- KaTeX 公式渲染
- Zustand 状态管理

### 后端
- Node.js + Express
- WebSocket (ws)
- PostgreSQL 文档元数据存储
- Redis 在线会话存储
- Yjs CRDT 协同
- latexmk PDF编译

## 项目结构

```
o61/
├── client/                    # 前端项目
│   ├── src/
│   │   ├── components/     # React组件
│   │   │   ├── CodeEditor.tsx      # 协同编辑器组件
│   │   │   ├── LatexPreview.tsx   # LaTeX预览组件
│   │   │   ├── Toolbar.tsx         # 工具栏组件
│   │   │   ├── SplitPane.tsx       # 分屏组件
│   │   │   ├── ToastContainer.tsx  # 通知组件
│   │   │   └── ProtectedRoute.tsx # 路由保护
│   │   ├── pages/          # 页面组件
│   │   │   ├── EditorPage.tsx     # 编辑器页面
│   │   │   ├── DocumentListPage.tsx  # 文档列表
│   │   │   ├── LoginPage.tsx       # 登录页
│   │   │   └── RegisterPage.tsx    # 注册页
│   │   ├── hooks/          # 自定义Hooks
│   │   │   ├── useCollaboration.ts  # 协同编辑Hook
│   │   │   └── useLatexPreview.ts # LaTeX预览Hook
│   │   ├── services/       # API服务
│   │   │   └── api.ts             # API客户端
│   │   ├── store/          # 状态管理
│   │   │   ├── useAuthStore.ts     # 认证状态
│   │   │   └── useToastStore.ts    # 通知状态
│   │   ├── types/          # TypeScript类型
│   │   └── App.tsx
│   │   └── main.tsx
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── tailwind.config.js
│   └── index.html
└── server/                    # 后端项目
│   ├── src/
│   │   ├── config/         # 配置
│   │   │   ├── database.ts        # 数据库配置
│   │   │   └── redis.ts           # Redis配置
│   │   ├── controllers/    # 控制器
│   │   │   ├── authController.ts   # 认证控制器
│   │   │   ├── documentController.ts # 文档控制器
│   │   │   ├── versionController.ts  # 版本控制器
│   │   │   ├── collaboratorController.ts # 协作者控制器
│   │   │   └── pdfController.ts    # PDF控制器
│   │   ├── middleware/     # 中间件
│   │   │   └── auth.ts            # 认证中间件
│   │   ├── routes/         # 路由
│   │   │   └── index.ts           # API路由
│   │   ├── services/       # 服务
│   │   │   └── collaborationService.ts # 协同服务
│   │   ├── types/          # 类型定义
│   │   └── index.ts
│   ├── package.json
│   └── tsconfig.json
│   └── .env.example
└── README.md
```

## 快速开始

### 环境要求

- Node.js >= 18+
- PostgreSQL >= 13
- Redis >= 6
- TeX Live (用于PDF编译)

### 数据库准备

1. 创建PostgreSQL数据库:

```sql
CREATE DATABASE latex_collab;
```

2. 确保Redis服务运行

### 安装依赖

#### 后端:

```bash
cd server
npm install
cp .env.example .env
# 编辑 .env 文件配置数据库连接
```

#### 前端:

```bash
cd client
npm install
```

### 启动开发服务器

#### 启动后端:

```bash
cd server
npm run dev
```

#### 启动前端:

```bash
cd client
npm run dev
```

访问 http://localhost:3000

## API接口

### 认证
- `POST /api/auth/register` - 用户注册
- `POST /api/auth/login` - 用户登录
- `GET /api/auth/me` - 获取当前用户

### 文档
- `GET /api/documents` - 获取文档列表
- `POST /api/documents` - 创建文档
- `GET /api/documents/:id` - 获取文档详情
- `PUT /api/documents/:id` - 更新文档
- `DELETE /api/documents/:id` - 删除文档

### 版本
- `GET /api/documents/:id/versions` - 获取版本列表
- `POST /api/documents/:id/versions` - 创建版本快照
- `POST /api/documents/:id/versions/:versionId/restore` - 恢复版本

### 协作者
- `GET /api/documents/:id/collaborators` - 获取协作者列表
- `POST /api/documents/:id/collaborators` - 添加协作者
- `PUT /api/documents/:id/collaborators/:userId` - 更新权限
- `DELETE /api/documents/:id/collaborators/:userId` - 移除协作者

### PDF
- `POST /api/documents/:id/compile` - 编译PDF
- `GET /api/documents/:id/pdf` - 下载PDF

### WebSocket协同
- `WS /ws/:docId?userId=xxx&username=xxx` - 协同连接

## 核心模块说明

### 前端核心模块

1. **[CodeEditor.tsx** - 基于CodeMirror 6的协同编辑器组件，集成Yjs实现实时协作
2. **[useCollaboration.ts](file:///d:/桌面/biaozhu/cbiaozhu/o61/client/src/hooks/useCollaboration.ts) - 协同编辑Hook，管理Yjs文档和WebSocket连接
3. **[useLatexPreview.ts](file:///d:/桌面/biaozhu/cbiaozhu/o61/client/src/hooks/useLatexPreview.ts) - LaTeX实时预览Hook，使用KaTeX渲染公式
4. **[api.ts](file:///d:/桌面/biaozhu/cbiaozhu/o61/client/src/services/api.ts) - API服务层，封装所有API调用

### 后端核心模块

1. **[collaborationService.ts](file:///d:/桌面/biaozhu/cbiaozhu/o61/server/src/services/collaborationService.ts) - 协同服务，管理WebSocket连接和Yjs文档同步
2. **[authController.ts](file:///d:/桌面/biaozhu/cbiaozhu/o61/server/src/controllers/authController.ts) - 认证控制器
3. **[documentController.ts](file:///d:/桌面/biaozhu/cbiaozhu/o61/server/src/controllers/documentController.ts) - 文档管理
4. **[pdfController.ts](file:///d:/桌面/biaozhu/cbiaozhu/o61/server/src/controllers/pdfController.ts) - PDF编译控制器

## 特色功能

### 实时协同编辑

- 基于Yjs的CRDT算法，支持多人同时编辑
- 协作者光标实时显示
- 自动合并，无冲突
- 离线编辑支持

### LaTeX编辑体验

- 语法高亮
- 自动补全常用命令
- 实时公式预览
- 分屏编辑/预览

### PDF生成

后端调用latexmk编译
支持完整的TeX Live环境
编译日志输出
PDF下载导出

## 开发说明

本项目采用前后端分离架构
前端运行在3000端口，后端在3001端口
WebSocket通过Vite代理转发API请求
开发模式下支持热重载
生产环境需配置Nginx反向代理

## License

MIT
