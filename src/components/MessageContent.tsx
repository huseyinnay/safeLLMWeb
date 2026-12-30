import { useState, type ReactNode } from 'react';

interface MessageContentProps {
  content: string;
  streaming?: boolean;
}

interface Segment {
  kind: 'text' | 'code';
  lang?: string;
  value: string;
}

function splitCodeFences(raw: string): Segment[] {
  const segments: Segment[] = [];
  const regex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null = regex.exec(raw);

  while (match !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: raw.slice(lastIndex, match.index) });
    }
    segments.push({
      kind: 'code',
      lang: match[1]?.trim() || 'code',
      value: match[2].replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
    match = regex.exec(raw);
  }

  if (lastIndex < raw.length) {
    segments.push({ kind: 'text', value: raw.slice(lastIndex) });
  }

  return segments;
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(`[^`\n]+`|\*\*[^*\n]+\*\*)/g;
  let last = 0;
  let idx = 0;
  let m: RegExpExecArray | null = tokenRegex.exec(text);

  while (m !== null) {
    if (m.index > last) {
      nodes.push(text.slice(last, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('`') && tok.endsWith('`')) {
      nodes.push(
        <code key={`ic-${idx++}`} className="msg-inline-code">
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      nodes.push(<strong key={`b-${idx++}`}>{tok.slice(2, -2)}</strong>);
    }
    last = tokenRegex.lastIndex;
    m = tokenRegex.exec(text);
  }

  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="msg-code-block">
      <div className="msg-code-header">
        <span>{lang}</span>
        <button type="button" className="msg-copy-small" onClick={handleCopy}>
          {copied ? 'Kopyalandı' : 'Kopyala'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function MessageContent({ content, streaming }: MessageContentProps) {
  const segments = splitCodeFences(content);

  return (
    <div className="msg-prose">
      {segments.map((seg, i) => {
        if (seg.kind === 'code') {
          return <CodeBlock key={`code-${i}`} lang={seg.lang ?? 'code'} code={seg.value} />;
        }

        const lines = seg.value.split('\n');
        return (
          <div key={`txt-${i}`} className="msg-text-chunk">
            {lines.map((line, lIdx) => {
              const trimmed = line.trim();
              if (trimmed === '') {
                return <div key={`sp-${lIdx}`} className="msg-line-spacer" />;
              }
              if (/^[-*•]\s+/.test(trimmed)) {
                return (
                  <div key={`li-${lIdx}`} className="msg-bullet-line">
                    <span className="msg-bullet-dot">▸</span>
                    <span>{renderInline(trimmed.replace(/^[-*•]\s+/, ''))}</span>
                  </div>
                );
              }
              if (/^\d+\.\s+/.test(trimmed)) {
                const numMatch = trimmed.match(/^(\d+\.)\s+(.*)$/);
                if (numMatch) {
                  return (
                    <div key={`ol-${lIdx}`} className="msg-bullet-line">
                      <span className="msg-num-prefix">{numMatch[1]}</span>
                      <span>{renderInline(numMatch[2])}</span>
                    </div>
                  );
                }
              }
              if (/^#{1,3}\s+/.test(trimmed)) {
                return (
                  <h4 key={`h-${lIdx}`} className="msg-heading">
                    {renderInline(trimmed.replace(/^#{1,3}\s+/, ''))}
                  </h4>
                );
              }
              return (
                <p key={`p-${lIdx}`} className="msg-paragraph">
                  {renderInline(line)}
                </p>
              );
            })}
          </div>
        );
      })}
      {streaming && <span className="stream-cursor" aria-hidden="true" />}
    </div>
  );
}
