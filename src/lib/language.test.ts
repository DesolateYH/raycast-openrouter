import { describe, expect, it } from "vitest";
import { isChinese, targetLanguage } from "./language";

describe("isChinese", () => {
  it("夹着英文单词的中文句子算中文", () => {
    expect(isChinese("这个 API 怎么用")).toBe(true);
  });

  it("夹着中文名字的英文句子不算中文", () => {
    expect(isChinese("Meeting with 王伟 tomorrow")).toBe(false);
  });

  it("繁体算中文", () => {
    expect(isChinese("這個功能很好用")).toBe(true);
  });

  it("有日文假名就不算中文", () => {
    expect(isChinese("日本語の文章です")).toBe(false);
  });

  it("没有汉字的文字不算中文", () => {
    expect(isChinese("안녕하세요")).toBe(false);
    expect(isChinese("12345")).toBe(false);
    expect(isChinese("")).toBe(false);
  });
});

describe("targetLanguage", () => {
  it("中文译成英文", () => {
    expect(targetLanguage("你好，世界")).toBe("en");
  });

  it("其他语言译成中文", () => {
    expect(targetLanguage("Hello world")).toBe("zh");
    expect(targetLanguage("Bonjour tout le monde")).toBe("zh");
  });
});
