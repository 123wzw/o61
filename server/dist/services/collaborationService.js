import * as Y from 'yjs';
import { createEncoder, toUint8Array, writeVarUint, writeVarUint8Array, length } from 'lib0/encoding';
import { readVarUint, readVarUint8Array, createDecoder } from 'lib0/decoding';
import { awarenessProtocol } from 'y-protocols/awareness';
import { syncProtocol } from 'y-protocols/sync';
import redisClient from '../config/redis.js';
import auditService from './auditService.js';
import pool from '../config/database.js';
const wsReadyStateConnecting = 0;
const wsReadyStateOpen = 1;
const messageYjsSyncStep1 = 0;
const messageYjsSyncStep2 = 1;
const messageYjsUpdate = 2;
const PING_INTERVAL = 30000;
const PONG_TIMEOUT = 10000;
export class CollaborationService {
    rooms = new Map();
    wss;
    constructor(wss) {
        this.wss = wss;
        this.setupConnectionHandler();
    }
    setupConnectionHandler() {
        this.wss.on('connection', (ws, req) => {
            const url = new URL(req.url, 'http://localhost');
            const docId = url.pathname.split('/ws/')[1];
            if (!docId) {
                ws.close(4000, 'Invalid document ID');
                return;
            }
            const userId = url.searchParams.get('userId') || 'anonymous';
            const username = url.searchParams.get('username') || 'Anonymous';
            this.handleConnection(ws, docId, userId, username, req);
        });
    }
    async loadDocumentContent(docId) {
        try {
            const result = await pool.query('SELECT content FROM documents WHERE id = $1', [docId]);
            return result.rows[0]?.content || '';
        }
        catch (error) {
            console.error('Failed to load document content:', error);
            return '';
        }
    }
    async saveDocumentContent(docId, content) {
        const crypto = await import('crypto');
        const contentHash = crypto.createHash('sha256').update(content).digest('hex');
        try {
            await pool.query('UPDATE documents SET content = $1, content_hash = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $3', [content, contentHash, docId]);
        }
        catch (error) {
            console.error('Failed to save document content:', error);
        }
    }
    getClientIp(req) {
        return (req.headers['x-forwarded-for'] ||
            req.headers['x-real-ip'] ||
            req.socket?.remoteAddress ||
            '').toString();
    }
    handleConnection(ws, docId, userId, username, req) {
        const room = this.getOrCreateRoom(docId);
        room.connections.add(ws);
        let isAlive = true;
        let pingInterval = null;
        let pongTimeout = null;
        let saveTimeout = null;
        const ipAddress = req ? this.getClientIp(req) : undefined;
        const userAgent = req?.headers['user-agent'];
        const cleanupTimeouts = () => {
            if (pingInterval)
                clearInterval(pingInterval);
            if (pongTimeout)
                clearTimeout(pongTimeout);
            if (saveTimeout)
                clearTimeout(saveTimeout);
        };
        const send = (message) => {
            if (ws.readyState !== wsReadyStateOpen)
                return;
            try {
                ws.send(message);
            }
            catch (e) {
                console.error('Send error:', e);
            }
        };
        const resetPongTimeout = () => {
            if (pongTimeout)
                clearTimeout(pongTimeout);
            pongTimeout = setTimeout(() => {
                console.warn(`Pong timeout for user ${userId} in doc ${docId}`);
                ws.terminate();
            }, PONG_TIMEOUT);
        };
        pingInterval = setInterval(() => {
            if (ws.readyState === wsReadyStateOpen) {
                try {
                    ws.ping();
                    resetPongTimeout();
                }
                catch (e) {
                    console.error('Ping error:', e);
                }
            }
        }, PING_INTERVAL);
        ws.on('pong', () => {
            isAlive = true;
            if (pongTimeout)
                clearTimeout(pongTimeout);
        });
        const clientId = awarenessProtocol.getUniqueClientID();
        (async () => {
            const content = await this.loadDocumentContent(docId);
            auditService.setDocumentContent(docId, content);
        })();
        const syncEncoder = createEncoder();
        writeVarUint(syncEncoder, messageYjsSyncStep1);
        syncProtocol.writeSyncStep1(syncEncoder, room.ydoc);
        send(toUint8Array(syncEncoder));
        const awarenessStates = room.awareness.getStates();
        if (awarenessStates.size > 0) {
            const awarenessEncoder = createEncoder();
            writeVarUint(awarenessEncoder, awarenessProtocol.messageYjsAwareness);
            awarenessProtocol.writeAwarenessState(awarenessEncoder, room.awareness);
            send(toUint8Array(awarenessEncoder));
        }
        const saveDebounced = () => {
            if (saveTimeout)
                clearTimeout(saveTimeout);
            saveTimeout = setTimeout(() => {
                const ytext = room.ydoc.getText('codemirror');
                const content = ytext.toString();
                this.saveDocumentContent(docId, content);
            }, 2000);
        };
        const updateListener = (update, origin) => {
            if (origin === ws)
                return;
            try {
                const encoder = createEncoder();
                writeVarUint(encoder, messageYjsUpdate);
                writeVarUint8Array(encoder, update);
                send(toUint8Array(encoder));
            }
            catch (e) {
                console.error('Update listener error:', e);
            }
        };
        room.ydoc.on('update', (update, origin) => {
            if (origin !== 'yjs' && origin !== ws && origin !== undefined) {
                auditService.logYjsUpdate(room.ydoc, docId, userId, update, ipAddress, userAgent);
                saveDebounced();
            }
            updateListener(update, origin);
        });
        const awarenessChangeHandler = ({ added, updated, removed }, _origin) => {
            const changedClients = added.concat(updated).concat(removed);
            try {
                const encoder = createEncoder();
                writeVarUint(encoder, awarenessProtocol.messageYjsAwareness);
                awarenessProtocol.writeAwarenessUpdate(encoder, changedClients, room.awareness);
                const buff = toUint8Array(encoder);
                room.connections.forEach((conn) => {
                    if (conn.readyState === wsReadyStateOpen) {
                        try {
                            conn.send(buff);
                        }
                        catch (e) {
                            console.error('Awareness send error:', e);
                        }
                    }
                });
            }
            catch (e) {
                console.error('Awareness change handler error:', e);
            }
        };
        room.awareness.on('update', awarenessChangeHandler);
        ws.on('message', (message) => {
            try {
                isAlive = true;
                const decoder = createDecoder(new Uint8Array(message));
                const messageType = readVarUint(decoder);
                switch (messageType) {
                    case messageYjsSyncStep1:
                    case messageYjsSyncStep2:
                    case messageYjsUpdate: {
                        const responseEncoder = createEncoder();
                        syncProtocol.readSyncMessage(decoder, responseEncoder, room.ydoc, ws);
                        if (length(responseEncoder) > 0) {
                            send(toUint8Array(responseEncoder));
                        }
                        break;
                    }
                    case awarenessProtocol.messageYjsAwareness:
                        awarenessProtocol.applyAwarenessUpdate(room.awareness, readVarUint8Array(decoder), ws);
                        break;
                }
            }
            catch (e) {
                console.error('Message processing error:', e);
            }
        });
        const closeHandler = () => {
            cleanupTimeouts();
            room.connections.delete(ws);
            room.ydoc.off('update', updateListener);
            room.awareness.off('update', awarenessChangeHandler);
            awarenessProtocol.removeAwarenessStates(room.awareness, [clientId], 'client disconnected');
            if (room.connections.size === 0) {
                this.cleanupRoom(docId);
            }
            this.updateOnlineUsers(docId);
        };
        ws.on('close', closeHandler);
        ws.on('error', (error) => {
            console.error('WebSocket error:', error);
            closeHandler();
        });
        this.updateOnlineUsers(docId);
    }
    getOrCreateRoom(docId) {
        let room = this.rooms.get(docId);
        if (!room) {
            const ydoc = new Y.Doc();
            const awareness = new awarenessProtocol.Awareness(ydoc);
            room = {
                docId,
                ydoc,
                connections: new Set(),
                awareness,
            };
            this.rooms.set(docId, room);
        }
        return room;
    }
    cleanupRoom(docId) {
        const room = this.rooms.get(docId);
        if (room) {
            room.ydoc.destroy();
            room.awareness.destroy();
            this.rooms.delete(docId);
        }
    }
    getUserColor(userId) {
        const colors = [
            '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6',
            '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e', '#6366f1'
        ];
        let hash = 0;
        for (let i = 0; i < userId.length; i++) {
            hash = ((hash << 5) - hash) + userId.charCodeAt(i);
            hash |= 0;
        }
        return colors[Math.abs(hash) % colors.length];
    }
    async updateOnlineUsers(docId) {
        const room = this.rooms.get(docId);
        if (!room)
            return;
        const users = [];
        room.awareness.getStates().forEach((state) => {
            if (state.user) {
                users.push(state.user);
            }
        });
        await redisClient.set(`doc:${docId}:online`, JSON.stringify(users), {
            EX: 300,
        });
    }
    getRoom(docId) {
        return this.rooms.get(docId);
    }
    getOnlineUsers(docId) {
        const room = this.rooms.get(docId);
        return room ? room.connections.size : 0;
    }
}
export default CollaborationService;
