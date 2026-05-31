import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { CodeEditor } from '@/components/CodeEditor';
import { LatexPreview } from '@/components/LatexPreview';
import { Toolbar } from '@/components/Toolbar';
import { SplitPane } from '@/components/SplitPane';
import { documentAPI } from '@/services/api';
import { useToastStore } from '@/store/useToastStore';
import { useAuthStore } from '@/store/useAuthStore';
import { useCollaboration } from '@/hooks/useCollaboration';
import { CompileStatus } from '@/types';
import { Eye, Code } from 'lucide-react';

type PreviewMode = 'latex' | 'pdf' | 'split';

export function EditorPage() {
  const { docId } = useParams<{ docId: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { addToast } = useToastStore();
  const [title, setTitle] = useState('Untitled Document');
  const [content, setContent] = useState('');
  const [previewMode, setPreviewMode] = useState<PreviewMode>('split');
  const [compileStatus, setCompileStatus] = useState<CompileStatus>({ status: 'idle' });

  const { onlineUsers } = useCollaboration(
    docId || '',
    user?.id || 'guest',
    user?.username || 'Guest'
  );

  useEffect(() => {
    if (docId) {
      loadDocument();
    }
  }, [docId]);

  const loadDocument = async () => {
    try {
      const doc = await documentAPI.get(docId!);
      setTitle(doc.title);
    } catch (error) {
      addToast('error', '加载文档失败');
    }
  };

  const handleSave = async () => {
    try {
      await documentAPI.update(docId!, { title });
      addToast('success', '文档已保存');
    } catch (error) {
      addToast('error', '保存失败');
    }
  };

  const handleCompile = async () => {
    setCompileStatus({ status: 'compiling' });
    try {
      const result = await documentAPI.compile(docId!);
      if (result.status === 'success') {
        setCompileStatus({ status: 'success', output: result.output });
        addToast('success', 'PDF编译成功');
      } else {
        setCompileStatus({ status: 'error', error: result.output });
        addToast('error', 'PDF编译失败');
      }
    } catch (error: any) {
      setCompileStatus({ status: 'error', error: error.message });
      addToast('error', 'PDF编译失败');
    }
  };

  const handleDownload = async () => {
    try {
      const blob = await documentAPI.getPDF(docId!);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${title}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      addToast('success', 'PDF已下载');
    } catch (error) {
      addToast('error', '下载失败');
    }
  };

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/editor/${docId}`;
    navigator.clipboard.writeText(shareUrl);
    addToast('success', '分享链接已复制到剪贴板');
  };

  const handleHistory = () => {
    navigate(`/editor/${docId}/versions`);
  };

  const handleTitleChange = (newTitle: string) => {
    setTitle(newTitle);
    documentAPI.update(docId!, { title: newTitle }).catch(() => {
      addToast('error', '更新标题失败');
    });
  };

  return (
    <div className="h-screen flex flex-col bg-gray-950">
      <Toolbar
        title={title}
        onTitleChange={handleTitleChange}
        onSave={handleSave}
        onCompile={handleCompile}
        onDownload={handleDownload}
        onShare={handleShare}
        onHistory={handleHistory}
        isCompiling={compileStatus.status === 'compiling'}
        onlineUsers={onlineUsers}
      />

      <div className="h-9 bg-gray-800 border-b border-gray-700 flex items-center px-4 gap-2">
        <span className="text-sm text-gray-400 mr-2">视图:</span>
        <button
          onClick={() => setPreviewMode('split')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded text-sm transition-colors ${
            previewMode === 'split'
              ? 'bg-blue-600 text-white'
              : 'text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <SplitPaneIcon className="w-4 h-4" />
          分屏
        </button>
        <button
          onClick={() => setPreviewMode('latex')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded text-sm transition-colors ${
            previewMode === 'latex'
              ? 'bg-blue-600 text-white'
              : 'text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <Code className="w-4 h-4" />
          仅编辑
        </button>
        <button
          onClick={() => setPreviewMode('pdf')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded text-sm transition-colors ${
            previewMode === 'pdf'
              ? 'bg-blue-600 text-white'
              : 'text-gray-400 hover:text-white hover:bg-gray-700'
          }`}
        >
          <Eye className="w-4 h-4" />
          仅预览
        </button>

        <div className="flex-1" />

        {compileStatus.status === 'compiling' && (
          <span className="text-sm text-yellow-400 flex items-center gap-1">
            <span className="w-2 h-2 bg-yellow-400 rounded-full animate-pulse" />
            正在编译...
          </span>
        )}
        {compileStatus.status === 'success' && (
          <span className="text-sm text-green-400">编译成功</span>
        )}
        {compileStatus.status === 'error' && (
          <span className="text-sm text-red-400">编译失败</span>
        )}
      </div>

      <div className="flex-1 overflow-hidden">
        {previewMode === 'split' && (
          <SplitPane
            left={
              <div className="h-full">
                <CodeEditor
                  docId={docId!}
                  userId={user?.id || 'guest'}
                  username={user?.username || 'Guest'}
                  onChange={setContent}
                />
              </div>
            }
            right={<LatexPreview content={content} />}
          />
        )}
        {previewMode === 'latex' && (
          <div className="h-full">
            <CodeEditor
              docId={docId!}
              userId={user?.id || 'guest'}
              username={user?.username || 'Guest'}
              onChange={setContent}
            />
          </div>
        )}
        {previewMode === 'pdf' && <LatexPreview content={content} />}
      </div>
    </div>
  );
}

function SplitPaneIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="12" y1="3" x2="12" y2="21" />
    </svg>
  );
}
