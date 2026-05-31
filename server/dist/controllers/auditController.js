import pool from '../config/database.js';
import auditService from '../services/auditService.js';
export const getAuditLogs = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const isAdmin = await checkAdminAccess(req.user.id);
        if (!isAdmin) {
            return res.status(403).json({ message: '只有管理员可以查看审计日志' });
        }
        const { documentId, userId, action, startTime, endTime, limit = 50, offset = 0, } = req.query;
        const result = await auditService.getAuditLogs({
            documentId: documentId,
            userId: userId,
            action: action,
            startTime: startTime ? new Date(startTime) : undefined,
            endTime: endTime ? new Date(endTime) : undefined,
            limit: parseInt(limit),
            offset: parseInt(offset),
        });
        res.json({
            logs: result.logs,
            total: result.total,
            limit: parseInt(limit),
            offset: parseInt(offset),
        });
    }
    catch (error) {
        console.error('Get audit logs error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const getAuditStats = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const isAdmin = await checkAdminAccess(req.user.id);
        if (!isAdmin) {
            return res.status(403).json({ message: '只有管理员可以查看审计统计' });
        }
        const { documentId, userId, startTime, endTime } = req.query;
        const stats = await auditService.getAuditStats({
            documentId: documentId,
            userId: userId,
            startTime: startTime ? new Date(startTime) : undefined,
            endTime: endTime ? new Date(endTime) : undefined,
        });
        res.json({ stats });
    }
    catch (error) {
        console.error('Get audit stats error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const getDocumentAuditLogs = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { documentId } = req.params;
        const { action, startTime, endTime, limit = 50, offset = 0 } = req.query;
        const hasAccess = await checkDocumentAccess(documentId, req.user.id);
        if (!hasAccess) {
            return res.status(403).json({ message: '无权访问此文档的审计日志' });
        }
        const result = await auditService.getAuditLogs({
            documentId,
            action: action,
            startTime: startTime ? new Date(startTime) : undefined,
            endTime: endTime ? new Date(endTime) : undefined,
            limit: parseInt(limit),
            offset: parseInt(offset),
        });
        res.json({
            logs: result.logs,
            total: result.total,
            limit: parseInt(limit),
            offset: parseInt(offset),
        });
    }
    catch (error) {
        console.error('Get document audit logs error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
async function checkAdminAccess(userId) {
    const result = await pool.query('SELECT id FROM users WHERE id = $1 AND email LIKE $2', [userId, '%admin%']);
    return result.rows.length > 0;
}
async function checkDocumentAccess(documentId, userId) {
    const result = await pool.query(`
    SELECT 1 FROM documents d
    WHERE d.id = $1 AND (
      d.owner_id = $2 
      OR EXISTS (SELECT 1 FROM collaborators c WHERE c.document_id = d.id AND c.user_id = $2)
    )
  `, [documentId, userId]);
    return result.rows.length > 0;
}
