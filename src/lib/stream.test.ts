import { APIError } from "openai";
import { describe, expect, it } from "vitest";
import { StreamInterruptedError } from "./errors";
import { readStream, type StreamChunk } from "./stream";

const text = (content: string): StreamChunk => ({ choices: [{ delta: { content } }] });
const noop = () => {};

async function* fakeStream(chunks: StreamChunk[], failWith?: unknown): AsyncGenerator<StreamChunk> {
  for (const chunk of chunks) yield chunk;
  if (failWith !== undefined) throw failWith;
}

async function readError(stream: AsyncIterable<StreamChunk>): Promise<unknown> {
  return readStream(stream, new AbortController().signal, noop).then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe("readStream", () => {
  it("正常结束时返回全部文字，每收到一段就回调一次", async () => {
    const seen: string[] = [];
    const result = await readStream(fakeStream([text("你"), text("好")]), new AbortController().signal, (t) =>
      seen.push(t),
    );
    expect(result).toEqual({ status: "done", text: "你好" });
    expect(seen).toEqual(["你", "你好"]);
  });

  it("流里带 error 字段算中途出错", async () => {
    const error = await readError(fakeStream([text("半截"), { error: { message: "provider 断开" } }]));
    expect(error).toBeInstanceOf(StreamInterruptedError);
    expect((error as Error).message).toBe("provider 断开");
  });

  it("finish_reason 为 error 算中途出错", async () => {
    const error = await readError(
      fakeStream([text("半截"), { choices: [{ delta: { content: "" }, finish_reason: "error" }] }]),
    );
    expect(error).toBeInstanceOf(StreamInterruptedError);
  });

  it("只有 error、没有内容也算失败", async () => {
    const error = await readError(
      fakeStream([{ error: { message: "upstream error" }, choices: [{ finish_reason: "error" }] }]),
    );
    expect(error).toBeInstanceOf(StreamInterruptedError);
    expect((error as Error).message).toBe("upstream error");
  });

  it("SDK 在流里抛的错误转成中途出错，取 OpenRouter 原文", async () => {
    const sdkError = new APIError(undefined, { message: "Provider returned error" }, undefined, undefined);
    const error = await readError(fakeStream([text("半截")], sdkError));
    expect(error).toBeInstanceOf(StreamInterruptedError);
    expect((error as Error).message).toBe("Provider returned error");
  });

  it("没有内容也没有 error 的流算失败", async () => {
    const error = await readError(fakeStream([]));
    expect(error).toBeInstanceOf(StreamInterruptedError);
    expect((error as Error).message).toBe("模型没有返回内容");
  });

  it("取消后返回 cancelled，并且不再回调", async () => {
    const controller = new AbortController();
    async function* stream(): AsyncGenerator<StreamChunk> {
      yield text("你");
      controller.abort();
      yield text("好");
    }
    const seen: string[] = [];
    const result = await readStream(stream(), controller.signal, (t) => seen.push(t));
    expect(result).toEqual({ status: "cancelled", text: "你" });
    expect(seen).toEqual(["你"]);
  });

  it("取消后流抛错也返回 cancelled", async () => {
    const controller = new AbortController();
    async function* stream(): AsyncGenerator<StreamChunk> {
      yield text("你");
      controller.abort();
      throw new Error("aborted");
    }
    const result = await readStream(stream(), controller.signal, noop);
    expect(result).toEqual({ status: "cancelled", text: "你" });
  });
});
