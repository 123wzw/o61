import axios from 'axios';
import { useAuthStore } from '@/store/useAuthStore';
import { Document, DocumentVersion, User, Collaborator } from '@/types';

const api = axios.create({
  baseURL: '/api',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: async (email: string, password: string) => {
    const response = await api.post<{ user: User; token: string }>('/auth/login', { email, password });
    return response.data;
  },

  register: async (username: string, email: string, password: string) => {
    const response = await api.post<{ user: User; token: string }>('/auth/register', { username, email, password });
    return response.data;
  },

  me: async () => {
    const response = await api.get<User>('/auth/me');
    return response.data;
  },
};

export const documentAPI = {
  list: async () => {
    const response = await api.get<Document[]>('/documents');
    return response.data;
  },

  get: async (id: string) => {
    const response = await api.get<Document>(`/documents/${id}`);
    return response.data;
  },

  create: async (title: string, content?: string) => {
    const response = await api.post<Document>('/documents', { title, content });
    return response.data;
  },

  update: async (id: string, data: Partial<Document>) => {
    const response = await api.put<Document>(`/documents/${id}`, data);
    return response.data;
  },

  delete: async (id: string) => {
    await api.delete(`/documents/${id}`);
  },

  compile: async (id: string) => {
    const response = await api.post<{ status: string; output?: string }>(`/documents/${id}/compile`);
    return response.data;
  },

  getPDF: async (id: string) => {
    const response = await api.get(`/documents/${id}/pdf`, { responseType: 'blob' });
    return response.data;
  },
};

export const versionAPI = {
  list: async (documentId: string) => {
    const response = await api.get<DocumentVersion[]>(`/documents/${documentId}/versions`);
    return response.data;
  },

  create: async (documentId: string, message?: string) => {
    const response = await api.post<DocumentVersion>(`/documents/${documentId}/versions`, { message });
    return response.data;
  },

  get: async (documentId: string, versionId: string) => {
    const response = await api.get<DocumentVersion>(`/documents/${documentId}/versions/${versionId}`);
    return response.data;
  },

  restore: async (documentId: string, versionId: string) => {
    const response = await api.post<Document>(`/documents/${documentId}/versions/${versionId}/restore`);
    return response.data;
  },
};

export const collaboratorAPI = {
  list: async (documentId: string) => {
    const response = await api.get<Collaborator[]>(`/documents/${documentId}/collaborators`);
    return response.data;
  },

  add: async (documentId: string, userId: string, permission: 'read' | 'write' | 'admin') => {
    const response = await api.post<Collaborator>(`/documents/${documentId}/collaborators`, { userId, permission });
    return response.data;
  },

  update: async (documentId: string, userId: string, permission: 'read' | 'write' | 'admin') => {
    const response = await api.put<Collaborator>(`/documents/${documentId}/collaborators/${userId}`, { permission });
    return response.data;
  },

  remove: async (documentId: string, userId: string) => {
    await api.delete(`/documents/${documentId}/collaborators/${userId}`);
  },
};

export default api;
