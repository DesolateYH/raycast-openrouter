export type TargetLanguage = "en" | "zh";

const HAN = /\p{Script=Han}/gu;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const LATIN_WORD = /\p{Script=Latin}+/gu;

/** 有日文假名不算中文；否则汉字个数 > 0 且 ≥ 英文单词个数才算中文。 */
export function isChinese(text: string): boolean {
  if (KANA.test(text)) return false;
  const hanCount = text.match(HAN)?.length ?? 0;
  const wordCount = text.match(LATIN_WORD)?.length ?? 0;
  return hanCount > 0 && hanCount >= wordCount;
}

/** 中文译成英文，其他语言译成中文。 */
export function targetLanguage(text: string): TargetLanguage {
  return isChinese(text) ? "en" : "zh";
}
