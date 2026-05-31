import pool from '../config/database.js';
import * as Y from 'yjs';
import crypto from 'crypto';

export type AuditAction = 
  | 'document_create'
  | 'document_update'
  | 'document_delete'
  | 'document_compile'
  | 'cursor_move'
  | 'collaborator_add'
  | 'collaborator_remove'
  | 'version_create'
  | 'version_restore'
  | 'cursor_update';

export interface AuditLogEntry {
  id?: number;
  documentId: string;
  userId: string;
  action: AuditAction;
  changeSummary?: string;
  changeSize?: number;
  charAdded?: number;
  charDeleted?: number;
  cursorPosition?: number;
  ipAddress?: string;
  userAgent?: string;
  createdAt?: Date;
}

interface DiffResult {
  charsAdded: number;
  charsDeleted: number;
  summary: string;
}

class AuditService {
  private static instance: AuditService;
  private logQueue: AuditLogEntry[] = [];
  private isFlushing = false;
  private flushInterval: NodeJS.Timeout;
  private lastContents: Map<string, string> = new Map();

  private constructor() {
    this.flushInterval = setInterval(() => this.flushQueue(), 5000);
  }

  public static getInstance(): AuditService {
    if (!AuditService.instance) {
      AuditService.instance = new AuditService();
    }
    return AuditService.instance;
  }

  log(entry: AuditLogEntry): void {
    this.logQueue.push(entry);
    
    if (this.logQueue.length >= 100) {
      this.flushQueue();
    }
  }

  private async flushQueue(): Promise<void> {
    if (this.isFlushing || this.logQueue.length === 0) return;

    this.isFlushing = true;
    const toFlush = [...this.logQueue];
    this.logQueue = [];

    try {
      if (toFlush.length > 0) {
        const placeholders = toFlush.map((_, i) => {
          const offset = i * 10;
          return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5}, $${offset + 6}, $${offset + 7}, $${offset + 8}, $${offset + 9}, $${offset + 10})`;
        }).join(', ');

        const values = toFlush.flatMap(entry => [
          entry.documentId,
          entry.userId,
          entry.action,
          entry.changeSummary || null,
          entry.changeSize || null,
          entry.charAdded || null,
          entry.charDeleted || null,
          entry.cursorPosition || null,
          entry.ipAddress || null,
          entry.userAgent || null,
        ]);

        await pool.query(
          `INSERT INTO audit_logs 
           (document_id, user_id, action, change_summary, change_size, char_added, char_deleted, cursor_position, ip_address, user_agent)
           VALUES ${placeholders}`,
          values
        );
      }
    } catch (error) {
      console.error('Failed to flush audit logs:', error);
      this.logQueue.unshift(...toFlush);
    } finally {
      this.isFlushing = false;
    }
  }

  logYjsUpdate(
    ydoc: Y.Doc,
    documentId: string,
    userId: string,
    update: Uint8Array,
    ipAddress?: string,
    userAgent?: string
  ): void {
    try {
      const ytext = ydoc.getText('codemirror');
      const newContent = ytext.toString();
      const oldContent = this.lastContents.get(documentId) || '';

      const diff = this.calculateDiff(oldContent, newContent);
      this.lastContents.set(documentId, newContent);

      if (diff.charsAdded > 0 || diff.charsDeleted > 0) {
        this.log({
          documentId,
          userId,
          action: 'document_update',
          changeSummary: diff.summary,
          changeSize: update.length,
          charAdded: diff.charsAdded,
          charDeleted: diff.charsDeleted,
          ipAddress,
          userAgent,
        });
      }
    } catch (error) {
      console.error('Failed to log Yjs update:', error);
    }
  }

  private calculateDiff(oldStr: string, newStr: string): DiffResult {
    let charsAdded = 0;
    let charsDeleted = 0;

    const oldLines = oldStr.split('\n');
    const newLines = newStr.split('\n');

    const maxLen = Math.max(oldLines.length, newLines.length);
    const changedLines: string[] = [];

    for (let i = 0; i < maxLen; i++) {
      const oldLine = oldLines[i] || '';
      const newLine = newLines[i] || '';

      if (oldLine !== newLine) {
        if (i < oldLines.length && i >= newLines.length) {
          charsDeleted += oldLine.length;
          changedLines.push(`-${oldLine.substring(0, 50)}`);
        } else if (i >= oldLines.length && i < newLines.length) {
          charsAdded += newLine.length;
          changedLines.push(`+${newLine.substring(0, 50)}`);
        } else {
          const lineDiff = this.lineDiff(oldLine, newLine);
          charsAdded += lineDiff.added;
          charsDeleted += lineDiff.deleted;
          if (newLine.length > 0) {
            changedLines.push(`~${newLine.substring(0, 50)}`);
          }
        }
      }
    }

    let summary = '';
    if (changedLines.length > 0) {
      summary = changedLines.slice(0, 5).join('\\n');
      if (changedLines.length > 5) {
        summary += `\\n... and ${changedLines.length - 5} more changes`;
      }
    }

    return { charsAdded, charsDeleted, summary };
  }

  private lineDiff(oldLine: string, newLine: string): { added: number; deleted: number } {
    let added = 0;
    let deleted = 0;

    const oldChars = new Set(oldLine);
    const newChars = new Set(newLine);

    for (const c of newLine) if (!oldChars.has(c)) added++;
    for (const c of oldLine) if (!newChars.has(c)) deleted++;

    return { added: added, deleted };
  }

  logAction(
    documentId: string,
    userId: string,
    action: AuditAction,
    details?: Partial<AuditLogEntry>
  ): void {
    this.log({
      documentId,
      userId,
      action,
      ...details,
    });
  }

  async getAuditLogs(filters: {
    documentId?: string;
    userId?: string;
    action?: string;
    startTime?: Date;
    endTime?: Date;
    limit?: number;
    offset?: number;
  }): Promise<{ logs: any[]; total: number }> {
    let query = `
      SELECT 
        al.*,
        json_build_object('id', u.id, 'username', u.username) as user,
        json_build_object('id', d.id, 'title', d.title) as document
      FROM audit_logs al
      LEFT JOIN users u ON al.user_id = u.id
      LEFT JOIN documents d ON al.document_id = d.id
      WHERE 1=1
    `;
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.documentId) {
      query += ` AND al.document_id = $${paramIndex++}`;
      values.push(filters.documentId);
    }

    if (filters.userId) {
      query += ` AND al.user_id = $${paramIndex++}`;
      values.push(filters.userId);
    }

    if (filters.action) {
      query += ` AND al.action = $${paramIndex++}`;
      values.push(filters.action);
    }

    if (filters.startTime) {
      query += ` AND al.created_at >= $${paramIndex++}`;
      values.push(filters.startTime);
    }

    if (filters.endTime) {
      query += ` AND al.created_at <= $${paramIndex++}`;
      values.push(filters.endTime);
    }

    const countQuery = query.replace(/^SELECT.*FROM/, 'SELECT COUNT(*) FROM');
    const countResult = await pool.query(countQuery, values);
    const total = parseInt(countResult.rows[0].count);

    query += ` ORDER BY al.created_at DESC`;

    if (filters.limit) {
      query += ` LIMIT $${paramIndex++}`;
      values.push(filters.limit);
    }

    if (filters.offset) {
      query += ` OFFSET $${paramIndex++}`;
      values.push(filters.offset);
    }

    const result = await pool.query(query, values);

    const logs = result.rows.map((row: any) => ({
      id: row.id,
      documentId: row.document_id,
      document: row.document,
      userId: row.user_id,
      user: row.user,
      action: row.action,
      changeSummary: row.change_summary,
      changeSize: row.change_size,
      charAdded: row.char_added,
      charDeleted: row.char_deleted,
      cursorPosition: row.cursor_position,
      ipAddress: row.ip_address,
      userAgent: row.user_agent,
      createdAt: row.created_at,
    }));

    return { logs, total };
  }

  async getAuditStats(filters: {
    documentId?: string;
    userId?: string;
    startTime?: Date;
    endTime?: Date;
  }): Promise<any> {
    let query = `
      SELECT 
        action,
        COUNT(*) as count,
        SUM(char_added) as total_chars_added,
        SUM(char_deleted) as total_chars_deleted,
        COUNT(DISTINCT user_id) as unique_users
      FROM audit_logs
      WHERE 1=1
    `;
    const values: any[] = [];
    let paramIndex = 1;

    if (filters.documentId) {
      query += ` AND document_id = $${paramIndex++}`;
      values.push(filters.documentId);
    }

    if (filters.userId) {
      query += ` AND user_id = $${paramIndex++}`;
      values.push(filters.userId);
    }

    if (filters.startTime) {
      query += ` AND created_at >= $${paramIndex++}`;
      values.push(filters.startTime);
    }

    if (filters.endTime) {
      query += ` AND created_at <= $${paramIndex++}`;
      values.push(filters.endTime);
    }

    query += ` GROUP BY action ORDER BY count DESC`;

    const result = await pool.query(query, values);
    return result.rows;
  }

  setDocumentContent(documentId: string, content: string): void {
    this.lastContents.set(documentId, content);
  }

  destroy(): void {
    clearInterval(this.flushInterval);
    this.flushQueue();
  }

  static hashContent(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }
}

export const auditService = AuditService.getInstance();

process.on('SIGTERM', () => {
  auditService.destroy();
});

export default auditService;
