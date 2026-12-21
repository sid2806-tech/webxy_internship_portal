import React from 'react';

function renderInline(text) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return <em key={i}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

/**
 * Lightweight, safe Markdown-to-JSX renderer for Career Bot & DeepSeek research output.
 */
export function FormattedText({ text }) {
  const lines = String(text || '').split(/\r?\n/);
  const blocks = [];
  let listItems = [];

  function flushList(keyBase) {
    if (listItems.length > 0) {
      blocks.push(
        <ul key={`ul-${keyBase}`} className="fmt-list">
          {listItems.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      listItems = [];
    }
  }

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(idx);
      return;
    }
    if (/^-{3,}$/.test(line)) {
      flushList(idx);
      blocks.push(<hr key={`hr-${idx}`} className="fmt-hr" />);
      return;
    }
    const bulletMatch = line.match(/^(?:[-*•]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      listItems.push(bulletMatch[1]);
      return;
    }
    flushList(idx);
    if (line.startsWith('> ')) {
      blocks.push(<blockquote key={`bq-${idx}`} className="fmt-quote">{renderInline(line.slice(2))}</blockquote>);
    } else if (line.startsWith('### ')) {
      blocks.push(<h5 key={`h-${idx}`} className="fmt-h">{renderInline(line.slice(4))}</h5>);
    } else if (line.startsWith('## ')) {
      blocks.push(<h4 key={`h-${idx}`} className="fmt-h">{renderInline(line.slice(3))}</h4>);
    } else if (line.startsWith('# ')) {
      blocks.push(<h4 key={`h-${idx}`} className="fmt-h">{renderInline(line.slice(2))}</h4>);
    } else {
      blocks.push(<p key={`p-${idx}`} className="fmt-p">{renderInline(line)}</p>);
    }
  });
  flushList('end');

  return <div className="fmt-box">{blocks}</div>;
}
