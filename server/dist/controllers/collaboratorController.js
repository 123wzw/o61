import pool from '../config/database.js';
export const getCollaborators = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { documentId } = req.params;
        const hasAccess = await checkDocumentAccess(documentId, req.user.id);
        if (!hasAccess) {
            return res.status(403).json({ message: '无权访问此文档' });
        }
        const result = await pool.query(`
      SELECT c.*, 
        json_build_object('id', u.id, 'username', u.username, 'email', u.email) as user
      FROM collaborators c
      LEFT JOIN users u ON c.user_id = u.id
      WHERE c.document_id = $1
    `, [documentId]);
        const collaborators = result.rows.map((row) => ({
            documentId: row.document_id,
            userId: row.user_id,
            user: row.user,
            permission: row.permission,
            addedAt: row.added_at,
        }));
        res.json(collaborators);
    }
    catch (error) {
        console.error('Get collaborators error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const addCollaborator = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { documentId } = req.params;
        const { userId, permission } = req.body;
        if (!userId || !permission) {
            return res.status(400).json({ message: '请提供用户ID和权限' });
        }
        if (!['read', 'write', 'admin'].includes(permission)) {
            return res.status(400).json({ message: '无效的权限级别' });
        }
        const hasAdminAccess = await checkDocumentAdminAccess(documentId, req.user.id);
        if (!hasAdminAccess) {
            return res.status(403).json({ message: '只有管理员可以添加协作者' });
        }
        const result = await pool.query('INSERT INTO collaborators (document_id, user_id, permission) VALUES ($1, $2, $3) RETURNING *', [documentId, userId, permission]);
        const collaborator = result.rows[0];
        res.status(201).json({
            documentId: collaborator.document_id,
            userId: collaborator.user_id,
            permission: collaborator.permission,
            addedAt: collaborator.added_at,
        });
    }
    catch (error) {
        if (error.code === '23505') {
            return res.status(400).json({ message: '该用户已是协作者' });
        }
        console.error('Add collaborator error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const updateCollaborator = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { documentId, userId } = req.params;
        const { permission } = req.body;
        if (!['read', 'write', 'admin'].includes(permission)) {
            return res.status(400).json({ message: '无效的权限级别' });
        }
        const hasAdminAccess = await checkDocumentAdminAccess(documentId, req.user.id);
        if (!hasAdminAccess) {
            return res.status(403).json({ message: '只有管理员可以修改权限' });
        }
        const result = await pool.query('UPDATE collaborators SET permission = $1 WHERE document_id = $2 AND user_id = $3 RETURNING *', [permission, documentId, userId]);
        if (result.rows.length === 0) {
            return res.status(404).json({ message: '协作者不存在' });
        }
        const collaborator = result.rows[0];
        res.json({
            documentId: collaborator.document_id,
            userId: collaborator.user_id,
            permission: collaborator.permission,
            addedAt: collaborator.added_at,
        });
    }
    catch (error) {
        console.error('Update collaborator error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const removeCollaborator = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { documentId, userId } = req.params;
        const hasAdminAccess = await checkDocumentAdminAccess(documentId, req.user.id);
        if (!hasAdminAccess && req.user.id !== userId) {
            return res.status(403).json({ message: '无权限移除协作者' });
        }
        await pool.query('DELETE FROM collaborators WHERE document_id = $1 AND user_id = $2', [documentId, userId]);
        res.status(204).send();
    }
    catch (error) {
        console.error('Remove collaborator error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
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
async function checkDocumentAdminAccess(documentId, userId) {
    const result = await pool.query(`
    SELECT 1 FROM documents d
    WHERE d.id = $1 AND (
      d.owner_id = $2 
      OR EXISTS (SELECT 1 FROM collaborators c WHERE c.document_id = d.id AND c.user_id = $2 AND c.permission = 'admin')
    )
  `, [documentId, userId]);
    return result.rows.length > 0;
}
