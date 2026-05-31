import pool from '../config/database.js';
export const getVersions = async (req, res) => {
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
      SELECT v.*, 
        json_build_object('id', u.id, 'username', u.username) as creator
      FROM document_versions v
      LEFT JOIN users u ON v.created_by = u.id
      WHERE v.document_id = $1
      ORDER BY v.created_at DESC
    `, [documentId]);
        const versions = result.rows.map((row) => ({
            id: row.id,
            documentId: row.document_id,
            snapshot: row.snapshot,
            createdBy: row.created_by,
            creator: row.creator,
            message: row.message,
            createdAt: row.created_at,
        }));
        res.json(versions);
    }
    catch (error) {
        console.error('Get versions error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const createVersion = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { documentId } = req.params;
        const { message } = req.body;
        const hasWriteAccess = await checkDocumentWriteAccess(documentId, req.user.id);
        if (!hasWriteAccess) {
            return res.status(403).json({ message: '无权修改此文档' });
        }
        const docResult = await pool.query('SELECT content FROM documents WHERE id = $1', [documentId]);
        if (docResult.rows.length === 0) {
            return res.status(404).json({ message: '文档不存在' });
        }
        const result = await pool.query('INSERT INTO document_versions (document_id, snapshot, created_by, message) VALUES ($1, $2, $3, $4) RETURNING *', [documentId, docResult.rows[0].content, req.user.id, message]);
        const version = result.rows[0];
        res.status(201).json({
            id: version.id,
            documentId: version.document_id,
            snapshot: version.snapshot,
            createdBy: version.created_by,
            message: version.message,
            createdAt: version.created_at,
        });
    }
    catch (error) {
        console.error('Create version error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const restoreVersion = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { documentId, versionId } = req.params;
        const hasWriteAccess = await checkDocumentWriteAccess(documentId, req.user.id);
        if (!hasWriteAccess) {
            return res.status(403).json({ message: '无权修改此文档' });
        }
        const versionResult = await pool.query('SELECT snapshot FROM document_versions WHERE id = $1 AND document_id = $2', [versionId, documentId]);
        if (versionResult.rows.length === 0) {
            return res.status(404).json({ message: '版本不存在' });
        }
        const result = await pool.query('UPDATE documents SET content = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING *', [versionResult.rows[0].snapshot, documentId]);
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
        console.error('Restore version error:', error);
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
async function checkDocumentWriteAccess(documentId, userId) {
    const result = await pool.query(`
    SELECT 1 FROM documents d
    WHERE d.id = $1 AND (
      d.owner_id = $2 
      OR EXISTS (SELECT 1 FROM collaborators c WHERE c.document_id = d.id AND c.user_id = $2 AND c.permission IN ('write', 'admin'))
    )
  `, [documentId, userId]);
    return result.rows.length > 0;
}
