export const MAX_CHUNK_LENGTH = 3000;

/**
 * 在换行处按段落切，相邻段落合并成一块，每块不超过 maxLength 个字符。
 * 单个段落超长就按句末标点切；没有标点的超长段直接按长度切。
 * 所有块按顺序拼回去和原文一字不差。
 */
export function splitIntoChunks(text: string, maxLength = MAX_CHUNK_LENGTH): string[] {
  const units = text
    .split(/(?<=\n)/)
    .flatMap((paragraph) => (paragraph.length <= maxLength ? [paragraph] : splitLongParagraph(paragraph, maxLength)));

  const chunks: string[] = [];
  let current = "";
  for (const unit of units) {
    if (current && current.length + unit.length > maxLength) {
      chunks.push(current);
      current = "";
    }
    current += unit;
  }
  if (current) chunks.push(current);
  return chunks;
}

function splitLongParagraph(paragraph: string, maxLength: number): string[] {
  return paragraph.split(/(?<=[。！？.!?])/).flatMap((sentence) => sliceByLength(sentence, maxLength));
}

function sliceByLength(text: string, maxLength: number): string[] {
  const slices: string[] = [];
  for (let start = 0; start < text.length; start += maxLength) {
    slices.push(text.slice(start, start + maxLength));
  }
  return slices;
}

/** 拆出块前后的空白（换行、空格）：这部分不发给模型，拼接译文时原样补回。 */
export function splitEdgeWhitespace(chunk: string): { leading: string; body: string; trailing: string } {
  const [, leading = "", body = "", trailing = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(chunk) ?? [];
  return { leading, body, trailing };
}
