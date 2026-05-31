import { useEffect, useRef } from 'react';
import { EditorState, EditorSelection } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { bracketMatching, indentOnInput, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import { autocompletion, completionKeymap } from '@codemirror/autocomplete';
import { oneDark } from '@codemirror/theme-one-dark';
import { yCollab } from 'y-codemirror.next';
import * as Y from 'yjs';
import { useCollaboration } from '@/hooks/useCollaboration';

interface CodeEditorProps {
  docId: string;
  userId: string;
  username: string;
  readOnly?: boolean;
  onChange?: (content: string) => void;
}

export function CodeEditor({ docId, userId, username, readOnly = false, onChange }: CodeEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const ytextRef = useRef<Y.Text | null>(null);
  const isInitializedRef = useRef(false);
  const { getYDoc, getAwareness, updateCursor, isConnected, isOfflineMode, pendingSyncCount, isSyncing, forceReconnect, forceSync } = useCollaboration(docId, userId, username);

  const CURSOR_STORAGE_KEY = `cursor:${docId}:${userId}`;

  const saveCursorPosition = (pos: number) => {
    try {
      localStorage.setItem(CURSOR_STORAGE_KEY, pos.toString());
    } catch (e) {
      console.warn('Failed to save cursor position:', e);
    }
  };

  const getSavedCursorPosition = (): number => {
    try {
      const saved = localStorage.getItem(CURSOR_STORAGE_KEY);
      return saved ? parseInt(saved, 10) : 0;
    } catch (e) {
      return 0;
    }
  };

  useEffect(() => {
    if (!editorRef.current || isInitializedRef.current) return;

    const initEditor = () => {
      const ydoc = getYDoc();
      const awareness = getAwareness();
      
      if (!ydoc || !awareness) {
        setTimeout(initEditor, 100);
        return;
      }

      isInitializedRef.current = true;

      const ytext = ydoc.getText('codemirror');
      ytextRef.current = ytext;

      const savedCursorPos = getSavedCursorPosition();

      const updateListener = EditorView.updateListener.of((update) => {
        if (update.docChanged && onChange) {
          onChange(ytext.toString());
        }
        
        if (update.selectionSet) {
          const state = viewRef.current?.state;
          if (state) {
            const sel = state.selection.main;
            const cursorPos = sel.head;
            saveCursorPosition(cursorPos);
            updateCursor({
              pos: cursorPos,
              selection: { anchor: sel.anchor, head: sel.head },
            });
          }
        }
      });

      const latexCompletions = autocompletion({
        override: [
          { label: '\\section', type: 'keyword', apply: '\\section{$1}' } as any,
          { label: '\\subsection', type: 'keyword', apply: '\\subsection{$1}' } as any,
          { label: '\\begin', type: 'keyword', apply: '\\begin{$1}\n$0\n\\end{$1}' } as any,
          { label: '\\frac', type: 'function', apply: '\\frac{$1}{$2}' } as any,
          { label: '\\sqrt', type: 'function', apply: '\\sqrt{$1}' } as any,
          { label: '\\sum', type: 'function', apply: '\\sum_{$1}^{$2}' } as any,
          { label: '\\int', type: 'function', apply: '\\int_{$1}^{$2}' } as any,
          { label: '\\lim', type: 'function', apply: '\\lim_{$1}' } as any,
          { label: '\\alpha', type: 'variable' } as any,
          { label: '\\beta', type: 'variable' } as any,
          { label: '\\gamma', type: 'variable' } as any,
          { label: '\\delta', type: 'variable' } as any,
          { label: '\\theta', type: 'variable' } as any,
          { label: '\\lambda', type: 'variable' } as any,
          { label: '\\pi', type: 'variable' } as any,
          { label: '\\sigma', type: 'variable' } as any,
          { label: '\\omega', type: 'variable' } as any,
        ],
      });

      const safeCursorPos = Math.min(savedCursorPos, ytext.length);

      const state = EditorState.create({
        doc: ytext.toString(),
        selection: EditorSelection.create([EditorSelection.cursor(safeCursorPos)]),
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          bracketMatching(),
          indentOnInput(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          highlightSelectionMatches(),
          keymap.of([...defaultKeymap, ...searchKeymap, ...completionKeymap]),
          EditorView.lineWrapping,
          oneDark,
          latexCompletions,
          updateListener,
          yCollab(ytext, awareness, {
            undoManager: null as any,
          }),
          ...(readOnly ? [EditorState.readOnly.of(true)] : []),
          EditorView.theme({
            '&': { height: '100%', fontSize: '14px' },
            '.cm-scroller': { overflow: 'auto', fontFamily: "'JetBrains Mono', monospace" },
            '.cm-content': { padding: '16px 0' },
            '.cm-gutters': { background: '#1e1e2e', border: 'none' },
            '.cm-activeLineGutter': { background: '#2d2d40' },
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: editorRef.current!,
      });

      viewRef.current = view;

      updateCursor({
        pos: safeCursorPos,
        selection: { anchor: safeCursorPos, head: safeCursorPos },
      });

      const ytextObserver = () => {
        if (onChange) {
          onChange(ytext.toString());
        }
      };
      ytext.observe(ytextObserver);

      return () => {
        ytext.unobserve(ytextObserver);
        view.destroy();
        viewRef.current = null;
        isInitializedRef.current = false;
        ytextRef.current = null;
      };
    };

    const cleanup = initEditor();

    return () => {
      if (cleanup) cleanup();
    };
  }, [docId, userId, username, readOnly, onChange, getYDoc, getAwareness, updateCursor]);

  useEffect(() => {
    if (isConnected && viewRef.current && ytextRef.current) {
      const savedCursorPos = getSavedCursorPosition();
      const safeCursorPos = Math.min(savedCursorPos, ytextRef.current.length);
      
      try {
        viewRef.current.dispatch({
          selection: EditorSelection.create([EditorSelection.cursor(safeCursorPos)]),
          effects: EditorView.scrollIntoView(safeCursorPos, { y: 'center' }),
        });
      } catch (e) {
        console.warn('Failed to restore cursor position:', e);
      }
    }
  }, [isConnected]);

  return (
    <div className="relative h-full">
      <div className="absolute top-2 right-2 z-10 flex items-center gap-2">
        {isOfflineMode && (
          <span className="inline-flex items-center px-2 py-1 rounded text-xs bg-yellow-900/50 text-yellow-400">
            <span className="w-2 h-2 rounded-full mr-1.5 bg-yellow-400 animate-pulse"></span>
            离线模式
          </span>
        )}
        {!isOfflineMode && (
          <span className={`inline-flex items-center px-2 py-1 rounded text-xs ${
            isConnected ? 'bg-green-900/50 text-green-400' : 'bg-red-900/50 text-red-400'
          }`}>
            <span className={`w-2 h-2 rounded-full mr-1.5 ${isConnected ? 'bg-green-400' : 'bg-red-400 animate-pulse'}`}></span>
            {isConnected ? '已连接' : '断开连接'}
          </span>
        )}
        {pendingSyncCount > 0 && (
          <span className={`inline-flex items-center px-2 py-1 rounded text-xs ${
            isSyncing ? 'bg-blue-900/50 text-blue-400' : 'bg-orange-900/50 text-orange-400'
          }`}>
            {isSyncing ? (
              <>
                <span className="w-2 h-2 rounded-full mr-1.5 bg-blue-400 animate-spin"></span>
                同步中...
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full mr-1.5 bg-orange-400"></span>
                {pendingSyncCount} 待同步
              </>
            )}
          </span>
        )}
        {!isConnected && (
          <button
            onClick={forceReconnect}
            className="px-2 py-1 bg-blue-600 hover:bg-blue-700 text-white text-xs rounded transition-colors"
          >
            重连
          </button>
        )}
        {isOfflineMode && pendingSyncCount > 0 && (
          <button
            onClick={forceSync}
            disabled={isSyncing}
            className="px-2 py-1 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 text-white text-xs rounded transition-colors"
          >
            立即同步
          </button>
        )}
      </div>
      <div ref={editorRef} className="h-full" />
    </div>
  );
}
