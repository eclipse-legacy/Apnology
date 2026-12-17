import { createElement, Fragment } from "react";
import Link from "next/link";

function parseInline(text) {
  const segments = [];
  const formattingPattern = /(\*\*[\s\S]+?\*\*|==[\s\S]+?==)/g;
  let offset = 0;
  let match;

  while ((match = formattingPattern.exec(text))) {
    if (match.index > offset) {
      segments.push({ type: "text", text: text.slice(offset, match.index) });
    }

    const bold = match[0].startsWith("**");
    const markerLength = 2;
    segments.push({
      type: bold ? "bold" : "highlight",
      children: parseInline(match[0].slice(markerLength, -markerLength)),
    });
    offset = match.index + match[0].length;
  }

  if (offset < text.length) {
    segments.push({ type: "text", text: text.slice(offset) });
  }
  return segments;
}

function plainText(segments) {
  return segments.map((segment) => segment.type === "text"
    ? segment.text
    : plainText(segment.children)).join("");
}

function truncateInline(segments, characterLimit) {
  const truncated = [];
  let remaining = characterLimit;
  for (const segment of segments) {
    if (remaining <= 0) break;
    if (segment.type === "text") {
      const text = segment.text.slice(0, remaining);
      truncated.push({ ...segment, text });
      remaining -= text.length;
      continue;
    }

    const segmentText = plainText(segment.children);
    if (segmentText.length <= remaining) {
      truncated.push(segment);
      remaining -= segmentText.length;
    } else {
      truncated.push({
        ...segment,
        children: truncateInline(segment.children, remaining),
      });
      remaining = 0;
    }
  }
  return truncated;
}

function parseDescription(description) {
  return description.split("\n").map((line) => {
    const heading = /^(#{3,6})[ \t]+(.*)$/.exec(line);
    return {
      level: heading?.[1].length || 0,
      segments: parseInline(heading ? heading[2] : line),
    };
  });
}

function limitDescription(lines, wordLimit) {
  if (!Number.isSafeInteger(wordLimit) || wordLimit < 1) {
    return { lines, hasMore: false };
  }

  const visibleText = lines.map((line) => plainText(line.segments)).join("\n");
  const words = [...visibleText.matchAll(/\S+/g)];
  if (words.length <= wordLimit) return { lines, hasMore: false };

  const cutoff = words[wordLimit - 1].index + words[wordLimit - 1][0].length;
  const preview = [];
  let lineOffset = 0;
  for (const line of lines) {
    const text = plainText(line.segments);
    const remaining = cutoff - lineOffset;
    if (remaining <= 0) break;
    if (remaining >= text.length) {
      preview.push(line);
      lineOffset += text.length + 1;
    } else {
      preview.push({
        ...line,
        segments: truncateInline(line.segments, remaining),
      });
      break;
    }
  }
  return { lines: preview, hasMore: true };
}

function renderInline(segments) {
  return segments.map((segment, index) => {
    if (segment.type === "bold") {
      return <strong key={index}>{renderInline(segment.children)}</strong>;
    }
    if (segment.type === "highlight") {
      return <mark key={index}>{renderInline(segment.children)}</mark>;
    }
    return <span key={index}>{segment.text}</span>;
  });
}

export default function ProductDescription({
  description = "",
  className,
  wordLimit,
  productId,
}) {
  const content = typeof description === "string" ? description : "";
  const result = limitDescription(parseDescription(content), wordLimit);

  return (
    <div className={className}>
      {result.lines.map((line, index) => line.level
        ? createElement(`h${line.level}`, { key: index }, renderInline(line.segments))
        : createElement(
          Fragment,
          { key: index },
          renderInline(line.segments),
          index < result.lines.length - 1 ? "\n" : "",
        ))}
      {result.hasMore && (
        <>… {productId && <Link href={`/products/${encodeURIComponent(productId)}`}>Learn more</Link>}</>
      )}
    </div>
  );
}
