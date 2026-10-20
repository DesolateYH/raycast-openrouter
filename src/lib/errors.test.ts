import { APIConnectionError, APIError } from "openai";
import { describe, expect, it } from "vitest";
import { errorMessage, StreamInterruptedError, toFriendlyError } from "./errors";

function httpError(status: number, headers: Record<string, string> = {}): APIError {
  return APIError.generate(status, { error: { message: `原文 ${status}` } }, undefined, new Headers(headers));
}

describe("toFriendlyError", () => {
  it("401：key 无效，带「打开设置」", () => {
    expect(toFriendlyError(httpError(401), "chat")).toEqual({
      title: "API Key 无效或已被禁用",
      message: "原文 401",
      openPreferences: true,
    });
  });

  it("400：检查模型 ID，带「打开设置」", () => {
    expect(toFriendlyError(httpError(400), "chat")).toEqual({
      title: "参数错，检查模型 ID",
      message: "原文 400",
      openPreferences: true,
    });
  });

  it("402：余额不足", () => {
    expect(toFriendlyError(httpError(402), "chat")).toEqual({
      title: "余额不足",
      message: "原文 402",
      openPreferences: false,
    });
  });

  it("403：被审核拦截", () => {
    expect(toFriendlyError(httpError(403), "chat")).toEqual({
      title: "被审核拦截",
      message: "原文 403",
      openPreferences: false,
    });
  });

  it("429：Retry-After 是秒数时显示秒数", () => {
    expect(toFriendlyError(httpError(429, { "retry-after": "30" }), "chat").title).toBe("限流，30 秒后再试");
  });

  it("429：没有 Retry-After 时写稍后再试", () => {
    expect(toFriendlyError(httpError(429), "chat").title).toBe("限流，稍后再试");
  });

  it("408：超时", () => {
    expect(toFriendlyError(httpError(408), "chat").title).toBe("超时，稍后再试");
  });

  it("502 / 503：模型不可用", () => {
    expect(toFriendlyError(httpError(502), "chat").title).toBe("模型不可用，稍后再试");
    expect(toFriendlyError(httpError(503, { "retry-after": "5" }), "chat").title).toBe("模型不可用，5 秒后再试");
  });

  it("Retry-After 不是秒数时不显示秒数", () => {
    const error = httpError(503, { "retry-after": "Wed, 21 Oct 2026 07:28:00 GMT" });
    expect(toFriendlyError(error, "chat").title).toBe("模型不可用，稍后再试");
  });

  it("表里没有的状态码：请求失败加状态码", () => {
    expect(toFriendlyError(httpError(500), "chat")).toEqual({
      title: "请求失败（500）",
      message: "原文 500",
      openPreferences: false,
    });
  });

  it("网络断", () => {
    expect(toFriendlyError(new APIConnectionError({ message: "Connection error." }), "chat")).toEqual({
      title: "连不上 OpenRouter，稍后再试",
      message: "Connection error.",
      openPreferences: false,
    });
  });

  it("流中途出错按场景给标题", () => {
    const error = new StreamInterruptedError("provider 断开");
    expect(toFriendlyError(error, "chat")).toEqual({
      title: "回答中断",
      message: "provider 断开",
      openPreferences: false,
    });
    expect(toFriendlyError(error, "translate").title).toBe("翻译中断");
  });

  it("其他错误：请求失败", () => {
    expect(toFriendlyError(new Error("boom"), "chat")).toEqual({
      title: "请求失败",
      message: "boom",
      openPreferences: false,
    });
  });
});

describe("errorMessage", () => {
  it("优先取 OpenRouter 错误体里的 message", () => {
    expect(errorMessage(httpError(401))).toBe("原文 401");
  });

  it("普通错误取 message", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
  });

  it("不是 Error 时转成字符串", () => {
    expect(errorMessage("oops")).toBe("oops");
  });
});
