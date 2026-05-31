import { useEffect, useRef } from 'react';
import { useLatexPreview } from '@/hooks/useLatexPreview';

interface LatexPreviewProps {
  content: string;
}

export function LatexPreview({ content }: LatexPreviewProps) {
  const { renderedContent, error, renderLatex } = useLatexPreview();
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    renderLatex(content);
  }, [content, renderLatex]);

  return (
    <div className="h-full flex flex-col bg-gray-900">
      <div className="px-4 py-2 bg-gray-800 border-b border-gray-700 flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-300">LaTeX 预览</h3>
        {error && (
          <span className="text-xs text-red-400">渲染警告</span>
        )}
      </div>
      <div
        ref={previewRef}
        className="flex-1 overflow-auto p-6 scrollbar-thin"
      >
        <div className="max-w-3xl mx-auto bg-gray-800 rounded-lg p-8 shadow-lg min-h-full">
          <div
            className="prose prose-invert max-w-none font-mono text-gray-200 whitespace-pre-wrap leading-relaxed"
            dangerouslySetInnerHTML={{ __html: renderedContent }}
          />
        </div>
      </div>
    </div>
  );
}
