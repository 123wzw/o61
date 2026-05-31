export interface User {
  id: string;
  username: string;
  email: string;
  createdAt: Date;
}

export interface Document {
  id: string;
  title: string;
  ownerId: string;
  owner?: User;
  content?: string;
  createdAt: Date;
  updatedAt: Date;
  lastCompiledAt?: Date;
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  snapshot: string;
  createdBy: string;
  creator?: User;
  createdAt: Date;
  message?: string;
}

export interface Collaborator {
  documentId: string;
  userId: string;
  user?: User;
  permission: 'read' | 'write' | 'admin';
  addedAt: Date;
}

export interface OnlineUser {
  userId: string;
  username: string;
  cursor?: CursorState;
  color: string;
  connectedAt: Date;
}

export interface CursorState {
  pos: number;
  selection?: {
    anchor: number;
    head: number;
  };
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
}

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
}

export interface CompileStatus {
  status: 'idle' | 'compiling' | 'success' | 'error';
  output?: string;
  error?: string;
}
