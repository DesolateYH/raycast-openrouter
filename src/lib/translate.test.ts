import { describe, expect, it } from "vitest";
import { translationMessages } from "./translate";

describe("translationMessages", () => {
  it("目标语言是英文", () => {
    const [system, user] = translationMessages("你好", "en");
    expect(system.role).toBe("system");
    expect(system.content).toContain("into English.");
    expect(user).toEqual({ role: "user", content: "你好" });
  });

  it("目标语言是中文时写简体中文", () => {
    const [system] = translationMessages("Hello", "zh");
    expect(system.content).toContain("into Simplified Chinese.");
  });

  it("要求只输出译文、保留原文的换行和格式", () => {
    const [system] = translationMessages("Hello", "zh");
    expect(system.content).toContain("Output only the translation");
    expect(system.content).toContain("Keep the original line breaks and formatting");
  });
});
