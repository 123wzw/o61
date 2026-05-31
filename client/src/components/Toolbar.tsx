import { useState } from 'react';
import { FileText, Save, Download, History, Play, Settings, Share2 } from 'lucide-react';
import { OnlineUser } from '@/types';

interface ToolbarProps {
  title: string;
  onTitleChange: (title: string) => void;
  onSave: () => void;
  onCompile: () => void;
  onDownload: () => void;
  onShare: () => void;
  onHistory: () => void;
  isCompiling: boolean;
  onlineUsers: OnlineUser[];
}

export function Toolbar({
  title,
  onTitleChange,
  onSave,
  onCompile,
  onDownload,
  onShare,
  onHistory,
  isCompiling,
  onlineUsers,
}: ToolbarProps) {
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editTitle, setEditTitle] = useState(title);

  const handleTitleSubmit = () => {
    if (editTitle.trim()) {
      onTitleChange(editTitle);
    } else {
      setEditTitle(title);
    }
    setIsEditingTitle(false);
  };

  return (
    <div className="h-14 bg-gray-800 border-b border-gray-700 flex items-center justify-between px-4">
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <FileText className="w-6 h-6 text-blue-400" />
          {isEditingTitle ? (
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onBlur={handleTitleSubmit}
              onKeyDown={(e) => e.key === 'Enter' && handleTitleSubmit()}
              className="bg-gray-700 text-white px-2 py-1 rounded border border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              autoFocus
            />
          ) : (
            <button
              onClick={() => setIsEditingTitle(true)}
              className="text-lg font-semibold text-gray-100 hover:text-white transition-colors"
            >
              {title}
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1 mr-4">
          {onlineUsers.slice(0, 5).map((user, index) => (
            <div
              key={user.userId}
              className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-medium border-2 border-gray-800"
              style={{ backgroundColor: user.color, marginLeft: index > 0 ? '-8px' : '0' }}
              title={user.username}
            >
              {user.username.charAt(0).toUpperCase()}
            </div>
          ))}
          {onlineUsers.length > 5 && (
            <div
              className="w-7 h-7 rounded-full bg-gray-600 flex items-center justify-center text-white text-xs font-medium border-2 border-gray-800"
              style={{ marginLeft: '-8px' }}
            >
              +{onlineUsers.length - 5}
            </div>
          )}
          <span className="ml-2 text-sm text-gray-400">
            {onlineUsers.length} 人在线
          </span>
        </div>

        <button
          onClick={onSave}
          className="p-2 rounded hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
          title="保存"
        >
          <Save className="w-5 h-5" />
        </button>

        <button
          onClick={onCompile}
          disabled={isCompiling}
          className={`p-2 rounded transition-colors ${
            isCompiling
              ? 'bg-gray-700 text-gray-500 cursor-not-allowed'
              : 'hover:bg-gray-700 text-gray-300 hover:text-white'
          }`}
          title="编译PDF"
        >
          <Play className={`w-5 h-5 ${isCompiling ? 'animate-spin' : ''}`} />
        </button>

        <button
          onClick={onDownload}
          className="p-2 rounded hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
          title="下载PDF"
        >
          <Download className="w-5 h-5" />
        </button>

        <button
          onClick={onHistory}
          className="p-2 rounded hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
          title="历史版本"
        >
          <History className="w-5 h-5" />
        </button>

        <button
          onClick={onShare}
          className="p-2 rounded hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
          title="分享"
        >
          <Share2 className="w-5 h-5" />
        </button>

        <div className="w-px h-6 bg-gray-700 mx-2" />

        <button
          className="p-2 rounded hover:bg-gray-700 text-gray-300 hover:text-white transition-colors"
          title="设置"
        >
          <Settings className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
