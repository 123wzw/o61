export interface User {
  id: string;
  username: string;
  email: string;
  passwordHash?: string;
  createdAt: Date;
}

export interface Document {
  id: string;
  title: string;
  ownerId: string;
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
  createdAt: Date;
  message?: string;
}

export interface Collaborator {
  documentId: string;
  userId: string;
  permission: 'read' | 'write' | 'admin';
  addedAt: Date;
}

export interface OnlineUser {
  id: string;
  name: string;
  color: string;
  cursor?: {
    pos: number;
    selection?: { anchor: number; head: number };
  };
}
