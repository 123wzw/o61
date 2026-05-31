import { exec } from 'child_process';
import fs from 'fs-extra';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const tempDir = process.env.TEMP_DIR || path.join(__dirname, '../../temp');

export type CompileStatus = 'idle' | 'queued' | 'compiling' | 'success' | 'error' | 'timeout' | 'skipped';

export interface CompileResult {
  status: CompileStatus;
  output?: string;
  error?: string;
  startedAt?: Date;
  finishedAt?: Date;
  queuePosition?: number;
  message?: string;
  incremental?: boolean;
  changedSections?: string[];
}

interface CompileTask {
  documentId: string;
  content: string;
  resolve: (result: CompileResult) => void;
  reject: (error: Error) => void;
  addedAt: Date;
}

interface ContentHash {
  fullHash: string;
  preambleHash: string;
  bodyHash: string;
  sectionHashes: Map<string, string>;
}

class PDFService {
  private static instance: PDFService;
  private compileQueue: CompileTask[] = [];
  private activeCompilations: Map<string, CompileTask> = new Map();
  private documentLocks: Map<string, boolean> = new Map();
  private compileStatuses: Map<string, CompileResult> = new Map();
  private contentHashes: Map<string, ContentHash> = new Map();
  private lastCompiledContent: Map<string, string> = new Map();
  private maxConcurrentCompilations = 2;
  private compileTimeout = 30000;
  private maxQueueSize = 10;
  private minimalChangesForRecompile = 5;

  private constructor() {
    this.processQueue();
  }

  public static getInstance(): PDFService {
    if (!PDFService.instance) {
      PDFService.instance = new PDFService();
    }
    return PDFService.instance;
  }

  public getCompileStatus(documentId: string): CompileResult | undefined {
    return this.compileStatuses.get(documentId);
  }

  public getQueuePosition(documentId: string): number {
    return this.compileQueue.findIndex(task => task.documentId === documentId);
  }

  public async compileDocument(documentId: string, content: string, force = false): Promise<CompileResult> {
    return new Promise((resolve, reject) => {
      if (this.documentLocks.get(documentId)) {
        const existingStatus = this.compileStatuses.get(documentId);
        if (existingStatus?.status === 'compiling' || existingStatus?.status === 'queued') {
          resolve({
            status: 'queued',
            queuePosition: this.getQueuePosition(documentId) + 1,
            message: '文档已在编译队列中',
          });
          return;
        }
      }

      if (!force) {
        const hashResult = this.checkContentChanges(documentId, content);
        if (!hashResult.needsRecompile) {
          const lastStatus = this.compileStatuses.get(documentId);
          if (lastStatus?.status === 'success') {
            resolve({
              status: 'skipped',
              message: '内容无显著变化，使用缓存的PDF',
              incremental: true,
              output: 'Compilation skipped - using cached PDF',
            });
            return;
          }
        }
      }

      if (this.compileQueue.length >= this.maxQueueSize) {
        resolve({
          status: 'error',
          error: '编译队列已满，请稍后再试',
        });
        return;
      }

      const task: CompileTask = {
        documentId,
        content,
        resolve,
        reject,
        addedAt: new Date(),
      };

      this.compileQueue.push(task);
      this.compileStatuses.set(documentId, {
        status: 'queued',
        queuePosition: this.compileQueue.length,
        startedAt: task.addedAt,
      });

      this.processQueue();
    });
  }

  private checkContentChanges(documentId: string, newContent: string): {
    needsRecompile: boolean;
    changedSections: string[];
    isIncremental: boolean;
  } {
    const lastContent = this.lastCompiledContent.get(documentId);
    const lastHash = this.contentHashes.get(documentId);

    if (!lastContent || !lastHash) {
      this.lastCompiledContent.set(documentId, newContent);
      this.updateContentHashes(documentId, newContent);
      return { needsRecompile: true, changedSections: ['all'], isIncremental: false };
    }

    if (newContent === lastContent) {
      return { needsRecompile: false, changedSections: [], isIncremental: false };
    }

    const changes = this.calculateChanges(lastContent, newContent);
    const newHash = this.calculateContentHash(newContent);

    const changedSections: string[] = [];
    let isIncremental = true;

    if (lastHash.preambleHash !== newHash.preambleHash) {
      changedSections.push('preamble');
      isIncremental = false;
    }

    if (lastHash.bodyHash !== newHash.bodyHash) {
      const sectionChanges = this.detectSectionChanges(lastContent, newContent);
      changedSections.push(...sectionChanges);
    }

    if (changes.charCount < this.minimalChangesForRecompile && isIncremental) {
      this.lastCompiledContent.set(documentId, newContent);
      return { needsRecompile: false, changedSections: [], isIncremental: false };
    }

    this.lastCompiledContent.set(documentId, newContent);
    this.contentHashes.set(documentId, newHash);

    return { needsRecompile: true, changedSections, isIncremental };
  }

  private calculateChanges(oldContent: string, newContent: string): {
    charCount: number;
    lineCount: number;
  } {
    const charDiff = Math.abs(newContent.length - oldContent.length);
    const oldLines = oldContent.split('\n');
    const newLines = newContent.split('\n');
    let lineDiff = Math.abs(newLines.length - oldLines.length);

    const minLines = Math.min(oldLines.length, newLines.length);
    for (let i = 0; i < minLines; i++) {
      if (oldLines[i] !== newLines[i]) {
        lineDiff++;
      }
    }

    return { charCount: charDiff, lineCount: lineDiff };
  }

  private calculateContentHash(content: string): ContentHash {
    const sections = this.extractSections(content);
    const sectionHashes = new Map<string, string>();

    sections.forEach((sectionContent, sectionName) => {
      sectionHashes.set(sectionName, crypto.createHash('sha256').update(sectionContent).digest('hex'));
    });

    const preambleEnd = content.indexOf('\\begin{document}');
    const preamble = preambleEnd > 0 ? content.substring(0, preambleEnd) : '';
    const body = preambleEnd > 0 ? content.substring(preambleEnd) : content;

    return {
      fullHash: crypto.createHash('sha256').update(content).digest('hex'),
      preambleHash: crypto.createHash('sha256').update(preamble).digest('hex'),
      bodyHash: crypto.createHash('sha256').update(body).digest('hex'),
      sectionHashes,
    };
  }

  private updateContentHashes(documentId: string, content: string): void {
    const hash = this.calculateContentHash(content);
    this.contentHashes.set(documentId, hash);
  }

  private extractSections(content: string): Map<string, string> {
    const sections = new Map<string, string>();
    const sectionRegex = /\\(section|subsection|subsubsection)\{([^}]+)\}/g;
    let match;
    let lastPos = 0;
    let lastSection = 'preamble';

    while ((match = sectionRegex.exec(content)) !== null) {
      if (lastPos < match.index) {
        sections.set(lastSection, content.substring(lastPos, match.index));
      }
      lastSection = match[2];
      lastPos = match.index;
    }

    if (lastPos < content.length) {
      sections.set(lastSection, content.substring(lastPos));
    }

    return sections;
  }

  private detectSectionChanges(oldContent: string, newContent: string): string[] {
    const oldSections = this.extractSections(oldContent);
    const newSections = this.extractSections(newContent);
    const changed: string[] = [];

    const allSections = new Set([...oldSections.keys(), ...newSections.keys()]);

    allSections.forEach(sectionName => {
      const oldSecContent = oldSections.get(sectionName) || '';
      const newSecContent = newSections.get(sectionName) || '';
      if (oldSecContent !== newSecContent) {
        changed.push(sectionName);
      }
    });

    return changed;
  }

  private async processQueue() {
    while (
      this.activeCompilations.size < this.maxConcurrentCompilations &&
      this.compileQueue.length > 0
    ) {
      const task = this.compileQueue.shift();
      if (task) {
        this.executeCompile(task);
      }
    }
  }

  private async executeCompile(task: CompileTask) {
    const { documentId, content, resolve, reject } = task;

    if (this.documentLocks.get(documentId)) {
      resolve({
        status: 'queued',
        message: '文档正在编译中，已加入队列',
      });
      this.processQueue();
      return;
    }

    this.documentLocks.set(documentId, true);
    this.activeCompilations.set(documentId, task);

    const startTime = new Date();
    this.compileStatuses.set(documentId, {
      status: 'compiling',
      startedAt: startTime,
    });

    let timeoutId: NodeJS.Timeout | null = null;
    let compilationFinished = false;

    const finishCompilation = (result: CompileResult) => {
      if (compilationFinished) return;
      compilationFinished = true;

      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      this.documentLocks.delete(documentId);
      this.activeCompilations.delete(documentId);
      this.compileStatuses.set(documentId, {
        ...result,
        finishedAt: new Date(),
      });

      resolve(result);
      this.processQueue();
    };

    try {
      await fs.ensureDir(tempDir);
      const docDir = path.join(tempDir, documentId);
      await fs.ensureDir(docDir);

      const texPath = path.join(docDir, 'document.tex');
      await fs.writeFile(texPath, content);

      timeoutId = setTimeout(() => {
        if (!compilationFinished) {
          console.warn(`Compilation timeout for document ${documentId}`);
          finishCompilation({
            status: 'timeout',
            error: '编译超时，请检查LaTeX代码是否有死循环或语法错误',
          });
        }
      }, this.compileTimeout);

      exec(
        `latexmk -pdf -interaction=nonstopmode -output-directory=${docDir} ${texPath}`,
        { timeout: this.compileTimeout + 5000 },
        (error, stdout, stderr) => {
          if (compilationFinished) return;

          if (error) {
            console.error('PDF compilation error:', error.message);
            finishCompilation({
              status: 'error',
              output: stdout,
              error: stderr || error.message,
            });
          } else {
            finishCompilation({
              status: 'success',
              output: stdout,
            });
          }
        }
      );

    } catch (error: any) {
      console.error('Compilation failed:', error);
      finishCompilation({
        status: 'error',
        error: error.message,
      });
    }
  }

  public getPDFPath(documentId: string): string {
    return path.join(tempDir, documentId, 'document.pdf');
  }

  public async hasPDF(documentId: string): Promise<boolean> {
    const pdfPath = this.getPDFPath(documentId);
    return fs.pathExists(pdfPath);
  }

  public async cleanupOldFiles(maxAge: number = 24 * 60 * 60 * 1000) {
    try {
      const now = Date.now();
      const files = await fs.readdir(tempDir);

      for (const file of files) {
        const filePath = path.join(tempDir, file);
        const stat = await fs.stat(filePath);

        if (now - stat.mtimeMs > maxAge) {
          await fs.remove(filePath);
        }
      }
    } catch (error) {
      console.error('Cleanup error:', error);
    }
  }

  public getQueueStats() {
    return {
      queueLength: this.compileQueue.length,
      activeCompilations: this.activeCompilations.size,
      maxConcurrent: this.maxConcurrentCompilations,
    };
  }

  public clearDocumentCache(documentId: string): void {
    this.lastCompiledContent.delete(documentId);
    this.contentHashes.delete(documentId);
  }
}

export const pdfService = PDFService.getInstance();

setInterval(() => {
  pdfService.cleanupOldFiles();
}, 60 * 60 * 1000);

export default pdfService;
