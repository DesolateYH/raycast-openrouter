import { describe, expect, it } from "vitest";
import { splitEdgeWhitespace, splitIntoChunks } from "./chunk";

describe("splitIntoChunks", () => {
  it("短文本只有一块", () => {
    expect(splitIntoChunks("Hello\nWorld")).toEqual(["Hello\nWorld"]);
  });

  it("空文本没有块", () => {
    expect(splitIntoChunks("")).toEqual([]);
  });

  it("相邻段落合并，每块不超过上限", () => {
    expect(splitIntoChunks("aaaa\nbbbb\ncccc", 10)).toEqual(["aaaa\nbbbb\n", "cccc"]);
  });

  it("超长段落按句末标点切", () => {
    expect(splitIntoChunks("一二三四五。六七八九十。甲乙丙。", 12)).toEqual(["一二三四五。六七八九十。", "甲乙丙。"]);
  });

  it("没有标点的超长段按长度切", () => {
    expect(splitIntoChunks("a".repeat(25), 10)).toEqual(["a".repeat(10), "a".repeat(10), "a".repeat(5)]);
  });

  it("拼回去和原文一字不差，且每块不超过上限", () => {
    const text = ["第一段。".repeat(30), "", "Second paragraph. ".repeat(40), "x".repeat(250), "最后一段"].join("\n");
    const chunks = splitIntoChunks(text, 100);
    expect(chunks.join("")).toBe(text);
    for (const chunk of chunks) expect(chunk.length).toBeLessThanOrEqual(100);
  });
});

describe("splitEdgeWhitespace", () => {
  it("拆出前后的空白", () => {
    expect(splitEdgeWhitespace("\n\nHello world\n")).toEqual({ leading: "\n\n", body: "Hello world", trailing: "\n" });
  });

  it("没有空白时整块都是 body", () => {
    expect(splitEdgeWhitespace("abc")).toEqual({ leading: "", body: "abc", trailing: "" });
  });

  it("全是空白时 body 为空", () => {
    expect(splitEdgeWhitespace(" \n ")).toEqual({ leading: " \n ", body: "", trailing: "" });
  });
});
