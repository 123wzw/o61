import fs from 'fs-extra';
import pool from '../config/database.js';
import pdfService from '../services/pdfService.js';
export const compilePDF = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { id: documentId } = req.params;
        const { force = false } = req.query;
        const docResult = await pool.query('SELECT title, content, owner_id, content_hash, last_compiled_at FROM documents WHERE id = $1', [documentId]);
        if (docResult.rows.length === 0) {
            return res.status(404).json({ message: '文档不存在' });
        }
        const doc = docResult.rows[0];
        const content = doc.content || '';
        const hasWriteAccess = doc.owner_id === req.user.id ||
            await checkCollaboratorPermission(documentId, req.user.id, ['write', 'admin']);
        if (!hasWriteAccess) {
            return res.status(403).json({ message: '无权编译此文档' });
        }
        if (!force && doc.content_hash) {
            const crypto = await import('crypto');
            const currentHash = crypto.createHash('sha256').update(content).digest('hex');
            if (currentHash === doc.content_hash && doc.last_compiled_at) {
                const hasPDF = await pdfService.hasPDF(documentId);
                if (hasPDF) {
                    res.json({
                        status: 'skipped',
                        message: '内容未变化，使用缓存的PDF',
                        incremental: true,
                        lastCompiledAt: doc.last_compiled_at,
                    });
                    return;
                }
            }
        }
        const result = await pdfService.compileDocument(documentId, content, force === 'true');
        if (result.status === 'success') {
            await pool.query('UPDATE documents SET last_compiled_at = CURRENT_TIMESTAMP WHERE id = $1', [documentId]);
        }
        res.json(result);
    }
    catch (error) {
        console.error('Compile PDF error:', error);
        res.status(500).json({
            status: 'error',
            message: error.message || '服务器错误'
        });
    }
};
export const getCompileStatus = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { id: documentId } = req.params;
        const status = pdfService.getCompileStatus(documentId);
        if (!status) {
            return res.status(404).json({ message: '未找到编译状态' });
        }
        res.json(status);
    }
    catch (error) {
        console.error('Get compile status error:', error);
        res.status(500).json({ message: '服务器错误' });
    }
};
export const downloadPDF = async (req, res) => {
    try {
        if (!req.user) {
            return res.status(401).json({ message: '未认证' });
        }
        const { id: documentId } = req.params;
        const docResult = await pool.query('SELECT title, owner_id FROM documents WHERE id = $1', [documentId]);
        if (docResult.rows.length === 0) {
            return res.status(404).json({ message: '文档不存在' });
        }
        const hasAccess = docResult.rows[0].owner_id === req.user.id ||
            await checkCollaboratorAccess(documentId, req.user.id);
        if (!hasAccess) {
            return res.status(403).json({ message: '无权访问此文档' });
        }
        const pdfPath = pdfService.getPDFPath(documentId);
        if (!await pdfService.hasPDF(documentId)) {
            return res.status(404).json({ message: 'PDF尚未生成，请先编译' });
        }
        const doc = docResult.rows[0];
        const filename = `${doc.title.replace(/[^a-z0-9]/gi, '_')}.pdf`;
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        const fileStream = fs.createReadStream(pdfPath);
        fileStream.pipe(res);
    }
    catch (error) {
        console.error('Download PDF error:', error);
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
