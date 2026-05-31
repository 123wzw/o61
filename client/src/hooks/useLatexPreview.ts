import { useState, useEffect, useCallback, useRef } from 'react';
import katex from 'katex';

export function useLatexPreview() {
  const [renderedContent, setRenderedContent] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const renderTimeoutRef = useRef<number | null>(null);

  const renderLatex = useCallback((content: string) => {
    if (renderTimeoutRef.current) {
      clearTimeout(renderTimeoutRef.current);
    }

    renderTimeoutRef.current = window.setTimeout(() => {
      try {
        let html = escapeHtml(content);
        html = renderDisplayMath(html);
        html = renderInlineMath(html);
        html = renderOtherEnvironments(html);
        setRenderedContent(html);
        setError(null);
      } catch (e: any) {
        setError(e.message);
      }
    }, 300);
  }, []);

  const escapeHtml = (text: string): string => {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  };

  const renderDisplayMath = (html: string): string => {
    return html
      .replace(/\\\[([\s\S]*?)\\\]/g, (_, math) => {
        try {
          return `<div class="my-4 flex justify-center">${katex.renderToString(math, { displayMode: true, throwOnError: false })}</div>`;
        } catch {
          return `<div class="text-red-500">\\[${math}\\]</div>`;
        }
      })
      .replace(/\$\$([\s\S]*?)\$\$/g, (_, math) => {
        try {
          return `<div class="my-4 flex justify-center">${katex.renderToString(math, { displayMode: true, throwOnError: false })}</div>`;
        } catch {
          return `<div class="text-red-500">$$${math}$$</div>`;
        }
      });
  };

  const renderInlineMath = (html: string): string => {
    return html.replace(/\$([^\$\n]+?)\$/g, (_, math) => {
      try {
        return katex.renderToString(math, { displayMode: false, throwOnError: false });
      } catch {
        return `<span class="text-red-500">$${math}$</span>`;
      }
    });
  };

  const renderOtherEnvironments = (html: string): string => {
    const environments = ['equation', 'align', 'align*', 'gather', 'gather*', 'multline', 'multline*'];
    
    environments.forEach(env => {
      const regex = new RegExp(`\\\\begin\\{${env}\\}([\\s\\S]*?)\\\\end\\{${env}\\}`, 'g');
      html = html.replace(regex, (_, math) => {
        try {
          return `<div class="my-4 flex justify-center">${katex.renderToString(`\\begin{${env}}${math}\\end{${env}}`, { displayMode: true, throwOnError: false })}</div>`;
        } catch {
          return `<div class="text-red-500">\\begin{${env}}${math}\\end{${env}}</div>`;
        }
      });
    });

    return html;
  };

  useEffect(() => {
    return () => {
      if (renderTimeoutRef.current) {
        clearTimeout(renderTimeoutRef.current);
      }
    };
  }, []);

  return {
    renderedContent,
    error,
    renderLatex,
  };
}
