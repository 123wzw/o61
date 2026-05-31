import { useEffect, useRef, useState, useCallback } from 'react';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { OnlineUser } from '@/types';
import { offlineStorage } from '@/services/offlineStorage';

export function useCollaboration(docId: string, userId: string, username: string) {
  const ydocRef = useRef<Y.Doc | null>(null);
  const providerRef = useRef<WebsocketProvider | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const awarenessRef = useRef<any>(null);
  const reconnectAttemptsRef = useRef(0);
  const maxReconnectAttempts = 10;
  const heartbeatIntervalRef = useRef<number | null>(null);
  const lastCursorPositionRef = useRef<number>(0);
  const offlineSnapshotIntervalRef = useRef<number | null>(null);

  const userColors = [
    '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6',
    '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e', '#6366f1'
  ];

  const hashCode = (str: string): number => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) - hash) + str.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  };

  const userColor = userColors[Math.abs(hashCode(userId)) % userColors.length];

  const updatePendingCount = useCallback(async () => {
    if (docId) {
      const count = await offlineStorage.getPendingUpdates(docId);
      setPendingSyncCount(count.length);
    }
  }, [docId]);

  const startHeartbeat = useCallback((provider: WebsocketProvider) => {
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current);
    }

    heartbeatIntervalRef.current = window.setInterval(() => {
      if (provider.ws && provider.ws.readyState === WebSocket.OPEN) {
        try {
          const encoder = new TextEncoder();
          provider.ws.send(encoder.encode('ping'));
        } catch (e) {
          console.warn('Heartbeat failed:', e);
        }
      }
    }, 15000);
  }, []);

  const stopHeartbeat = useCallback(() => {
    if (heartbeatIntervalRef.current) {
      clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
  }, []);

  const startOfflineSnapshot = useCallback((ydoc: Y.Doc, docId: string, title: string) => {
    if (offlineSnapshotIntervalRef.current) {
      clearInterval(offlineSnapshotIntervalRef.current);
    }

    offlineSnapshotIntervalRef.current = window.setInterval(() => {
      offlineStorage.cacheYDocSnapshot(ydoc, docId, title);
    }, 5000);
  }, []);

  const stopOfflineSnapshot = useCallback(() => {
    if (offlineSnapshotIntervalRef.current) {
      clearInterval(offlineSnapshotIntervalRef.current);
      offlineSnapshotIntervalRef.current = null;
    }
  }, []);

  const syncOfflineUpdates = useCallback(async (ydoc: Y.Doc, provider: WebsocketProvider) => {
    if (!docId || !userId) return;

    try {
      setIsSyncing(true);
      const pendingUpdates = await offlineStorage.getPendingUpdates(docId);

      if (pendingUpdates.length > 0) {
        console.log(`Syncing ${pendingUpdates.length} offline updates...`);

        for (const update of pendingUpdates) {
          Y.applyUpdate(ydoc, update.update, 'offline-sync');
        }

        if (provider.ws?.readyState === WebSocket.OPEN) {
          provider.ws.send(Y.encodeStateAsUpdate(ydoc));
        }

        await offlineStorage.markUpdatesSynced(docId);
        console.log('Offline updates synced successfully');
      }

      await offlineStorage.cacheYDocSnapshot(ydoc, docId, '');
      updatePendingCount();
    } catch (error) {
      console.error('Failed to sync offline updates:', error);
    } finally {
      setIsSyncing(false);
    }
  }, [docId, userId, updatePendingCount]);

  const handleSync = useCallback(() => {
    reconnectAttemptsRef.current = 0;
    setIsOfflineMode(false);
    
    if (awarenessRef.current) {
      const awareness = awarenessRef.current;
      const currentState = awareness.getLocalState();
      
      awareness.setLocalState({
        ...currentState,
        user: {
          id: userId,
          name: username,
          color: userColor,
        },
        cursor: currentState?.cursor || { pos: lastCursorPositionRef.current },
      });
    }

    if (ydocRef.current && providerRef.current) {
      syncOfflineUpdates(ydocRef.current, providerRef.current);
    }
  }, [userId, username, userColor, syncOfflineUpdates]);

  const handleConnectionClose = useCallback(() => {
    console.warn('WebSocket connection closed, entering offline mode...');
    setIsConnected(false);
    setIsOfflineMode(true);
    
    if (reconnectAttemptsRef.current < maxReconnectAttempts) {
      reconnectAttemptsRef.current++;
      const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current - 1), 10000);
      
      setTimeout(() => {
        if (providerRef.current) {
          providerRef.current.connect();
        }
      }, delay);
    } else {
      console.error('Max reconnection attempts reached, staying in offline mode');
    }
  }, []);

  const handleCRDTError = useCallback((ydoc: Y.Doc, error: any) => {
    console.error('CRDT error detected, attempting recovery:', error);
    
    try {
      ydoc.transact(() => {
        const text = ydoc.getText('codemirror');
        const currentContent = text.toString();
        text.delete(0, text.length);
        text.insert(0, currentContent);
      });
      
      if (providerRef.current) {
        providerRef.current.disconnect();
        setTimeout(() => providerRef.current?.connect(), 500);
      }
    } catch (recoveryError) {
      console.error('CRDT recovery failed:', recoveryError);
    }
  }, []);

  useEffect(() => {
    if (!docId || !userId) return;

    let ydoc: Y.Doc;
    let provider: WebsocketProvider;

    const init = async () => {
      try {
        await offlineStorage.init();

        ydoc = new Y.Doc();
        ydocRef.current = ydoc;

        const hasCache = await offlineStorage.restoreYDocFromCache(ydoc, docId);
        if (hasCache) {
          console.log('Restored document from offline cache');
          setIsOfflineMode(!navigator.onLine);
        }

        ydoc.on('update', async (update: Uint8Array, origin: any) => {
          if (origin === 'merge-conflict') {
            handleCRDTError(ydoc, new Error('Merge conflict detected'));
            return;
          }

          if (origin !== 'remote' && origin !== 'offline-sync') {
            await offlineStorage.saveUpdate(docId, userId, update);
            updatePendingCount();
          }
        });

        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws/${docId}`;
        
        provider = new WebsocketProvider(wsUrl, docId, ydoc, {
          params: { userId, username },
          connect: true,
          maxBackoffTime: 10000,
          resyncInterval: 5000,
        });
        providerRef.current = provider;

        const awareness = provider.awareness;
        awarenessRef.current = awareness;

        awareness.setLocalState({
          user: {
            id: userId,
            name: username,
            color: userColor,
          },
          cursor: { pos: 0 },
        });

        awareness.on('change', () => {
          const states = Array.from(awareness.getStates().entries()).map(([clientId, state]: [number, any]) => ({
            userId: state.user?.id || `anonymous-${clientId}`,
            username: state.user?.name || 'Anonymous',
            color: state.user?.color || '#6b7280',
            cursor: state.cursor,
            connectedAt: new Date(),
          }));
          setOnlineUsers(states);
        });

        provider.on('status', ({ status }: { status: string }) => {
          const connected = status === 'connected';
          setIsConnected(connected);
          
          if (connected) {
            handleSync();
            startHeartbeat(provider);
            startOfflineSnapshot(ydoc, docId, '');
          } else {
            stopHeartbeat();
            stopOfflineSnapshot();
          }
        });

        provider.on('sync', handleSync);
        provider.on('connection-close', handleConnectionClose);
        provider.on('connection-error', (error: any) => {
          console.error('WebSocket connection error:', error);
        });

        provider.ws?.addEventListener('error', (error: any) => {
          console.error('WebSocket error:', error);
        });

        const handleOnline = () => {
          console.log('Network online, syncing offline changes...');
          if (providerRef.current) {
            providerRef.current.connect();
          }
        };

        const handleOffline = () => {
          console.log('Network offline, entering offline mode');
          setIsConnected(false);
          setIsOfflineMode(true);
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        offlineStorage.addListener(docId, updatePendingCount);
        updatePendingCount();

      } catch (error) {
        console.error('Failed to initialize collaboration:', error);
      }
    };

    init();

    return () => {
      stopHeartbeat();
      stopOfflineSnapshot();
      
      window.removeEventListener('online', () => {});
      window.removeEventListener('offline', () => {});
      
      offlineStorage.removeListener(docId, updatePendingCount);
      
      if (provider) {
        provider.off('sync', handleSync);
        provider.off('connection-close', handleConnectionClose);
        provider.disconnect();
      }
      
      if (ydoc) {
        ydoc.destroy();
      }
      
      ydocRef.current = null;
      providerRef.current = null;
      awarenessRef.current = null;
    };
  }, [docId, userId, username, userColor, handleSync, handleConnectionClose, handleCRDTError, startHeartbeat, stopHeartbeat, startOfflineSnapshot, stopOfflineSnapshot, updatePendingCount]);

  const updateCursor = useCallback((cursor: { pos: number; selection?: { anchor: number; head: number } }) => {
    lastCursorPositionRef.current = cursor.pos;
    
    if (awarenessRef.current) {
      const currentState = awarenessRef.current.getLocalState();
      awarenessRef.current.setLocalState({
        ...currentState,
        cursor,
      });
    }
  }, []);

  const getYDoc = useCallback(() => ydocRef.current, []);
  const getProvider = useCallback(() => providerRef.current, []);
  const getAwareness = useCallback(() => awarenessRef.current, []);

  const forceReconnect = useCallback(() => {
    if (providerRef.current) {
      providerRef.current.disconnect();
      setTimeout(() => providerRef.current?.connect(), 100);
    }
  }, []);

  const forceSync = useCallback(async () => {
    if (ydocRef.current && providerRef.current) {
      await syncOfflineUpdates(ydocRef.current, providerRef.current);
    }
  }, [syncOfflineUpdates]);

  return {
    ydoc: ydocRef.current,
    provider: providerRef.current,
    awareness: awarenessRef.current,
    onlineUsers,
    isConnected,
    isOfflineMode,
    pendingSyncCount,
    isSyncing,
    updateCursor,
    getYDoc,
    getProvider,
    getAwareness,
    userColor,
    forceReconnect,
    forceSync,
  };
}
