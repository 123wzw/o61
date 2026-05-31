import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { register, login, getCurrentUser } from '../controllers/authController.js';
import {
  getDocuments,
  getDocument,
  createDocument,
  updateDocument,
  deleteDocument,
} from '../controllers/documentController.js';
import {
  getVersions,
  createVersion,
  restoreVersion,
} from '../controllers/versionController.js';
import {
  getCollaborators,
  addCollaborator,
  updateCollaborator,
  removeCollaborator,
} from '../controllers/collaboratorController.js';
import { compilePDF, downloadPDF, getCompileStatus } from '../controllers/pdfController.js';
import { getAuditLogs, getAuditStats, getDocumentAuditLogs } from '../controllers/auditController.js';

const router = Router();

router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/auth/me', authenticateToken, getCurrentUser);

router.get('/documents', authenticateToken, getDocuments);
router.post('/documents', authenticateToken, createDocument);
router.get('/documents/:id', authenticateToken, getDocument);
router.put('/documents/:id', authenticateToken, updateDocument);
router.delete('/documents/:id', authenticateToken, deleteDocument);

router.get('/documents/:documentId/versions', authenticateToken, getVersions);
router.post('/documents/:documentId/versions', authenticateToken, createVersion);
router.post('/documents/:documentId/versions/:versionId/restore', authenticateToken, restoreVersion);

router.get('/documents/:documentId/collaborators', authenticateToken, getCollaborators);
router.post('/documents/:documentId/collaborators', authenticateToken, addCollaborator);
router.put('/documents/:documentId/collaborators/:userId', authenticateToken, updateCollaborator);
router.delete('/documents/:documentId/collaborators/:userId', authenticateToken, removeCollaborator);

router.post('/documents/:id/compile', authenticateToken, compilePDF);
router.get('/documents/:id/compile/status', authenticateToken, getCompileStatus);
router.get('/documents/:id/pdf', authenticateToken, downloadPDF);

router.get('/documents/:documentId/audit', authenticateToken, getDocumentAuditLogs);

router.get('/audit', authenticateToken, getAuditLogs);
router.get('/audit/stats', authenticateToken, getAuditStats);

export default router;
