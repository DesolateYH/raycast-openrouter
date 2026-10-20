import { describe, expect, it } from "vitest";
import {
  addExchange,
  deleteSession,
  type Exchange,
  latestSession,
  newSession,
  sessionTitle,
  sortSessions,
  toChatMessages,
  upsertSession,
} from "./sessions";

function exchange(question: string, createdAt: number): Exchange {
  return { question, answer: `答：${question}`, createdAt };
}

describe("newSession", () => {
  it("新会话没有问答", () => {
    expect(newSession("s1", 100)).toEqual({ id: "s1", createdAt: 100, updatedAt: 100, exchanges: [] });
  });
});

describe("sessionTitle", () => {
  it("取第一个问题的前 30 字", () => {
    const session = addExchange(newSession("s1", 1), exchange("问".repeat(40), 2));
    expect(sessionTitle(session)).toBe("问".repeat(30));
  });

  it("换行和连续空白压成一个空格", () => {
    const session = addExchange(newSession("s1", 1), exchange("第一行\n\n第二行", 2));
    expect(sessionTitle(session)).toBe("第一行 第二行");
  });

  it("没有问答时叫新会话", () => {
    expect(sessionTitle(newSession("s1", 1))).toBe("新会话");
  });
});

describe("addExchange", () => {
  it("追加问答并更新时间，不改原会话", () => {
    const session = newSession("s1", 1);
    const updated = addExchange(session, exchange("你好", 5));
    expect(updated.exchanges).toEqual([exchange("你好", 5)]);
    expect(updated.updatedAt).toBe(5);
    expect(session.exchanges).toEqual([]);
  });
});

describe("upsertSession", () => {
  it("列表里没有就加进去", () => {
    const a = newSession("a", 1);
    expect(upsertSession([], a)).toEqual([a]);
  });

  it("列表里已有就替换", () => {
    const a = newSession("a", 1);
    const b = newSession("b", 2);
    const updatedA = addExchange(a, exchange("问题", 3));
    expect(upsertSession([a, b], updatedA)).toEqual([updatedA, b]);
  });
});

describe("deleteSession", () => {
  it("按 id 删除", () => {
    const a = newSession("a", 1);
    const b = newSession("b", 2);
    expect(deleteSession([a, b], "a")).toEqual([b]);
  });
});

describe("sortSessions / latestSession", () => {
  const older = newSession("older", 1);
  const newer = newSession("newer", 5);

  it("按更新时间从新到旧排", () => {
    expect(sortSessions([older, newer]).map((session) => session.id)).toEqual(["newer", "older"]);
  });

  it("最近的会话是更新时间最新的那个", () => {
    expect(latestSession([older, newer])?.id).toBe("newer");
  });

  it("没有会话时返回 undefined", () => {
    expect(latestSession([])).toBeUndefined();
  });
});

describe("toChatMessages", () => {
  it("带上本会话全部历史，最后是新问题", () => {
    const session = addExchange(newSession("s1", 1), exchange("一加一", 2));
    expect(toChatMessages(session, "再加一")).toEqual([
      { role: "user", content: "一加一" },
      { role: "assistant", content: "答：一加一" },
      { role: "user", content: "再加一" },
    ]);
  });
});
