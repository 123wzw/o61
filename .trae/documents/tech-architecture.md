## 1. 架构设计

```mermaid
flowchart TB
    subgraph "Frontend (client/)"
        A["React + TypeScript"]
        B["Yjs CRDT Client"]
        C["CodeMirror 6 Editor"]
        D["KaTeX Renderer"]
        E["WebSocket Client"]
        F["React Router"]
    end

    subgraph "Backend (server/)"
        G["Express.js Server"]
        H["WebSocket Server (ws)"]
        I["Yjs CRDT Provider"]
        J["PDF Compiler (latexmk)"]
        K["Version Snapshot Service"]
        L["Permission Middleware"]
    end

    subgraph "Database Layer"
        M["PostgreSQL"]
        N["Redis"]
    end

    A --> B
    A --> C
    A --> D
    B --> E
    E --> H
    H --> I
    G --> L
    G --> K
    K --> J
    K --> M
    I --> N
    L --> M
```

## 2. 技术栈说明

- **前端**: React@18 + TypeScript + Vite + TailwindCSS
- **编辑引擎**: CodeMirror 6 + y-codemirror.next
- **协同引擎**: Yjs + y-websocket
- **公式渲染**: KaTeX
- **后端**: Node.js + Express@4 + ws
- **数据库**: PostgreSQL (文档元数据/版本) + Redis (在线会话)
- **PDF编译**: latexmk + TeX Live

## 3. 路由定义

### 前端路由
| 路由 | 页面 | 说明 |
|------|------|------|
| / | 首页/文档列表 | 展示用户所有文档 |
| /editor/:docId | 编辑器页面 | 主编辑界面 |
| /editor/:docId/versions | 历史版本 | 版本快照管理 |
| /login | 登录页 | 用户登录 |
| /register | 注册页 | 用户注册 |

### 后端API路由
| 方法 | 路由 | 说明 |
|------|------|------|
| POST | /api/auth/login | 用户登录 |
| POST | /api/auth/register | 用户注册 |
| GET | /api/documents | 获取文档列表 |
| POST | /api/documents | 创建文档 |
| GET | /api/documents/:id | 获取文档详情 |
| PUT | /api/documents/:id | 更新文档信息 |
| DELETE | /api/documents/:id | 删除文档 |
| GET | /api/documents/:id/versions | 获取版本列表 |
| POST | /api/documents/:id/versions | 创建版本快照 |
| POST | /api/documents/:id/compile | 编译PDF |
| GET | /api/documents/:id/pdf | 下载PDF |
| WS | /ws/:docId | WebSocket协同连接 |

## 4. 核心数据类型定义

```typescript
// User
interface User {
  id: string;
  username: string;
  email: string;
  createdAt: Date;
}

// Document
interface Document {
  id: string;
  title: string;
  ownerId: string;
  content?: string;
  createdAt: Date;
  updatedAt: Date;
  lastCompiledAt?: Date;
}

// Document Version
interface DocumentVersion {
  id: string;
  documentId: string;
  snapshot: string;
  createdBy: string;
  createdAt: Date;
  message?: string;
}

// Collaborator
interface Collaborator {
  documentId: string;
  userId: string;
  permission: 'read' | 'write' | 'admin';
  addedAt: Date;
}

// Online User
interface OnlineUser {
  userId: string;
  username: string;
  cursor?: {
    pos: number;
    selection?: { anchor: number; head: number };
  };
  color: string;
  connectedAt: Date;
}

// WebSocket Message
type WSMessage = 
  | { type: 'sync'; docId: string; state: Uint8Array }
  | { type: 'update'; docId: string; update: Uint8Array }
  | { type: 'cursor'; userId: string; cursor: CursorState }
  | { type: 'join'; user: OnlineUser }
  | { type: 'leave'; userId: string };
```

## 5. 后端服务架构

```mermaid
flowchart LR
    A["HTTP/WebSocket Server"] --> B["Auth Middleware"]
    B --> C["Permission Middleware"]
    C --> D["Controller Layer"]
    
    subgraph "Controllers"
        D1["AuthController"]
        D2["DocumentController"]
        D3["VersionController"]
        D4["CollabController"]
    end
    
    D --> D1
    D --> D2
    D --> D3
    D --> D4
    
    subgraph "Services"
        E1["AuthService"]
        E2["DocumentService"]
        E3["VersionService"]
        E4["CollabService"]
        E5["PDFService"]
    end
    
    D1 --> E1
    D2 --> E2
    D3 --> E3
    D4 --> E4
    E2 --> E5
    
    subgraph "Repositories"
        F1["UserRepository"]
        F2["DocumentRepository"]
        F3["VersionRepository"]
        F4["CollabRepository"]
    end
    
    E1 --> F1
    E2 --> F2
    E3 --> F3
    E4 --> F4
    
    subgraph "Database"
        G1["PostgreSQL"]
        G2["Redis"]
    end
    
    F1 --> G1
    F2 --> G1
    F3 --> G1
    F4 --> G1
    E4 --> G2
```

## 6. 数据模型

### 6.1 ER图

```mermaid
erDiagram
    USERS ||--o{ DOCUMENTS : owns
    USERS ||--o{ COLLABORATORS : collaborates
    DOCUMENTS ||--o{ COLLABORATORS : has
    DOCUMENTS ||--o{ DOCUMENT_VERSIONS : has

    USERS {
        uuid id PK
        varchar username
        varchar email
        varchar password_hash
        timestamp created_at
    }

    DOCUMENTS {
        uuid id PK
        varchar title
        uuid owner_id FK
        timestamp created_at
        timestamp updated_at
        timestamp last_compiled_at
    }

    COLLABORATORS {
        uuid document_id FK
        uuid user_id FK
        varchar permission
        timestamp added_at
    }

    DOCUMENT_VERSIONS {
        uuid id PK
        uuid document_id FK
        text snapshot
        uuid created_by FK
        varchar message
        timestamp created_at
    }
```

### 6.2 DDL语句

```sql
-- Users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(50) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Documents table
CREATE TABLE documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(255) NOT NULL,
  owner_id UUID REFERENCES users(id) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_compiled_at TIMESTAMP
);

-- Collaborators table
CREATE TABLE collaborators (
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  permission VARCHAR(20) NOT NULL CHECK (permission IN ('read', 'write', 'admin')),
  added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (document_id, user_id)
);

-- Document versions table
CREATE TABLE document_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
  snapshot TEXT NOT NULL,
  created_by UUID REFERENCES users(id),
  message VARCHAR(255),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes
CREATE INDEX idx_documents_owner ON documents(owner_id);
CREATE INDEX idx_versions_document ON document_versions(document_id);
CREATE INDEX idx_collaborators_user ON collaborators(user_id);
```
