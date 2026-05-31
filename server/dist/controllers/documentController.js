import pool from '../config/database.js';
export const getDocuments = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const result = await pool.query(`
      SELECT d.*, 
        json_build_object('id', u.id, 'username', u.username) as owner
      FROM documents d
      LEFT JOIN users u ON d.owner_id = u.id
      WHERE d.owner_id = $1 
         OR EXISTS (SELECT 1 FROM collaborators c WHERE c.document_id = d.id AND c.user_id = $1)
      ORDER BY d.updated_at DESC
    `, [req.user.id]);
        const documents = result.rows.map((row) => ({
            id: row.id,
            title: row.title,
            ownerId: row.owner_id,
            owner: row.owner,
            content: row.content,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            lastCompiledAt: row.last_compiled_at,
        }));
        res.json(documents);
    }
    catch (error) {
        console.error('Get documents error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const getDocument = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { id } = req.params;
        const result = await pool.query(`
      SELECT d.*, 
        json_build_object('id', u.id, 'username', u.username) as owner
      FROM documents d
      LEFT JOIN users u ON d.owner_id = u.id
      WHERE d.id = $1
    `, [id]);
        if (result.rows.length === 0) {
            return res.status(404).json({ message: '文档不存在' });
        }
        const doc = result.rows[0];
        const hasAccess = doc.owner_id === req.user.id || await checkCollaboratorAccess(id, req.user.id);
        if (!hasAccess) {
            return res.status(403).json({ message: '无权访问此文档' });
        }
        res.json({
            id: doc.id,
            title: doc.title,
            ownerId: doc.owner_id,
            owner: doc.owner,
            content: doc.content,
            createdAt: doc.created_at,
            updatedAt: doc.updated_at,
            lastCompiledAt: doc.last_compiled_at,
        });
    }
    catch (error) {
        console.error('Get document error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const createDocument = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { title, content } = req.body;
        if (!title) {
            return res.status(400).json({ message: '请提供文档标题' });
        }
        const result = await pool.query('INSERT INTO documents (title, owner_id, content) VALUES ($1, $2, $3) RETURNING *', [title, req.user.id, content || '']);
        const doc = result.rows[0];
        res.status(201).json({
            id: doc.id,
            title: doc.title,
            ownerId: doc.owner_id,
            content: doc.content,
            createdAt: doc.created_at,
            updatedAt: doc.updated_at,
        });
    }
    catch (error) {
        console.error('Create document error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const updateDocument = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { id } = req.params;
        const { title, content } = req.body;
        const docResult = await pool.query('SELECT owner_id FROM documents WHERE id = $1', [id]);
        if (docResult.rows.length === 0) {
            return res.status(404).json({ message: '文档不存在' });
        }
        const hasWriteAccess = docResult.rows[0].owner_id === req.user.id ||
            await checkCollaboratorPermission(id, req.user.id, ['write', 'admin']);
        if (!hasWriteAccess) {
            return res.status(403).json({ message: '无权修改此文档' });
        }
        const result = await pool.query('UPDATE documents SET title = COALESCE($1, title), content = COALESCE($2, content), updated_at = CURRENT_TIMESTAMP WHERE id = $3 RETURNING *', [title, content, id]);
        const doc = result.rows[0];
        res.json({
            id: doc.id,
            title: doc.title,
            ownerId: doc.owner_id,
            content: doc.content,
            createdAt: doc.created_at,
            updatedAt: doc.updated_at,
        });
    }
    catch (error) {
        console.error('Update document error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const deleteDocument = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { id } = req.params;
        const docResult = await pool.query('SELECT owner_id FROM documents WHERE id = $1', [id]);
        if (docResult.rows.length === 0) {
            return res.status(404).json({ message: '文档不存在' });
        }
        if (docResult.rows[0].owner_id !== req.user.id) {
            return res.status(403).json({ message: '只有文档所有者可以删除' });
        }
        await pool.query('DELETE FROM documents WHERE id = $1', [id]);
        res.status(204).send();
    }
    catch (error) {
        console.error('Delete document error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
async function checkCollaboratorAccess(documentId, userId) {
    const result = await pool.query('SELECT 1 FROM collaborators WHERE document_id = $1 AND user_id = $2', [documentId, userId]);
    return result.rows.length > 0;
}
async function checkCollaboratorPermission(documentId, userId, allowedPermissions) {
    const result = await pool.query('SELECT permission FROM collaborators WHERE document_id = $1 AND user_id = $2', [documentId, userId]);
    return result.rows.length > 0 && allowedPermissions.includes(result.rows[0].permission);
}
