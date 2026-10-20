# Raycast OpenRouter 插件 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 写一个 Raycast 插件，通过 OpenRouter 提供多会话 AI 对话（AI Chat）和自动中英互译（翻译选中文字、输入翻译）。

**Architecture:** 不依赖 Raycast 的纯函数放在 `src/lib/`（语言判断、切块、会话存储、错误转提示、读取流式回答、翻译提示词），用 vitest 做单元测试；调用 Raycast API 的代码只放在 `src/lib/openrouter.ts`、`src/lib/session-storage.ts`、`src/lib/toast.ts` 和界面文件里。三个命令各一个入口文件，翻译的输入框和结果页放在 `src/components/` 共用。

**Tech Stack:** TypeScript 6.0、React 19、`@raycast/api` 2.8.2、`@raycast/utils` 2.3.2、`openai` 7.39.0（baseURL 指向 OpenRouter）、vitest 5.0.5。

**设计文档：** `docs/superpowers/specs/2026-10-19-raycast-openrouter-design.md`

## Global Constraints

- 所有 node / npm 命令都用 `zsh -ic '...'` 跑（本机 node 由 nvm 的 shell 函数提供，非交互 shell 里直接调会报 `_run_with_nvm` 找不到）。工作目录就是仓库根目录。
- 依赖版本固定为下表，全部已在 npm 官方源核实；不加表外的依赖。如果非加不可，先用 `npm view <包名> version repository.url` 在官方源核实，再报告给用户。

| 包 | 版本 | 类别 |
|---|---|---|
| @raycast/api | ^2.8.2 | dependencies |
| @raycast/utils | ^2.3.2 | dependencies |
| openai | ^7.39.0 | dependencies |
| @raycast/eslint-config | ^2.2.0 | devDependencies |
| @types/node | 22.19.17 | devDependencies（和 @raycast/api 要求的版本一致） |
| @types/react | 19.0.10 | devDependencies（和 @raycast/api 要求的版本一致） |
| eslint | ^10.13.0 | devDependencies |
| prettier | ^3.9.10 | devDependencies |
| typescript | ~6.0.3 | devDependencies（@raycast/eslint-config 要求 `<6.1.0`，不能用 7.x） |
| vitest | ^5.0.5 | devDependencies |

- 代码、测试、日志里都不能出现任何 API Key。key 只由用户自己填进 Raycast 插件设置；需要真实 key 的验证步骤由用户来做。
- `src/lib/` 下除 `openrouter.ts`、`session-storage.ts`、`toast.ts` 以外的文件，不能 import `@raycast/api`（否则 vitest 跑不起来）；只用类型时写 `import type`。
- openai 客户端：`baseURL: "https://openrouter.ai/api/v1"`，`maxRetries: 0`（SDK 默认会自动重试 2 次，设计要求出错后不自动重试）。
- 界面文字用设计文档里的中文原文（toast 标题、动作名、标题栏进度）。
- 每次提交前跑这四项，全部通过才提交：`zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`。`npm run lint` 要联网（会校验 author 是不是真实的 Raycast 用户名）。如果 lint 报 Prettier 格式问题，先跑 `zsh -ic 'npm run fix-lint'` 再跑一次 lint。
- commit message 用英文 conventional commits，结尾加一行 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。
- 纯本地仓库，不 push。

## 已核对的 SDK 行为（openai 7.39.0，见 `node_modules/openai/src/core/streaming.ts`）

- SSE 注释行（以 `:` 开头，比如 `: OPENROUTER PROCESSING`）SDK 自己跳过。
- 流里的事件带 `error` 字段时，SDK 抛 `APIError`，`status` 为 `undefined`，`error.error` 是 OpenRouter 的错误体（含 `message`）。
- 流已经开始后用户取消（abort），SDK 的迭代安静结束、不抛错；所以代码要自己检查 `signal.aborted`，才能和正常结束区分开。请求还没返回就取消，`create()` 抛 `APIUserAbortError`。
- HTTP 错误：`APIError.status` 是状态码，`error.error` 是错误体里的 `error` 对象（`{code, message, metadata}`），`error.headers` 是响应头。网络断是 `APIConnectionError`（也是 `APIError` 的子类，`status` 为 `undefined`）。

## File Structure

```
package.json                     插件清单 + 依赖 + 脚本
package-lock.json
tsconfig.json
eslint.config.js                 直接用 @raycast/eslint-config
.prettierrc
.gitignore
assets/extension-icon.png        512x512 图标（脚本生成）
src/
  ai-chat.tsx                    命令 1：AI Chat
  translate-selection.tsx        命令 2：翻译选中文字
  translate-input.tsx            命令 3：输入翻译
  components/
    TranslateForm.tsx            翻译用的多行输入框（命令 3 和命令 2 的回退共用）
    TranslateResult.tsx          结果页：切块、逐块流式翻译、复制 / 粘贴 / 重试
    ChatInputForm.tsx            AI Chat 的「多行输入」
    SessionList.tsx              AI Chat 的「会话列表」
  lib/
    language.ts (+ .test.ts)     语言判断、目标语言
    chunk.ts (+ .test.ts)        切块、拆出块前后的空白
    chat-message.ts              ChatMessage 类型
    sessions.ts (+ .test.ts)     会话的纯函数操作
    session-storage.ts           读写 LocalStorage
    errors.ts (+ .test.ts)       StreamInterruptedError、把错误转成提示文字
    toast.ts                     弹失败 toast（带「打开设置」）
    stream.ts (+ .test.ts)       读取流式回答
    openrouter.ts                读设置、调 OpenRouter
    translate.ts (+ .test.ts)    翻译提示词
```

---

### Task 1: 项目骨架 + 语言判断

**Files:**
- Create: `package.json`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`, `.gitignore`, `assets/extension-icon.png`
- Create: `src/ai-chat.tsx`, `src/translate-selection.tsx`, `src/translate-input.tsx`（先放占位界面，Task 6–8 换成真实实现）
- Create: `src/lib/language.ts`
- Test: `src/lib/language.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `type TargetLanguage = "en" | "zh"`
  - `isChinese(text: string): boolean`
  - `targetLanguage(text: string): TargetLanguage`
  - npm 脚本：`test`、`typecheck`、`lint`、`fix-lint`、`build`、`dev`

- [ ] **Step 1: 写 `package.json`**

```json
{
  "$schema": "https://www.raycast.com/schemas/extension.json",
  "name": "openrouter-chat-translate",
  "title": "OpenRouter Chat and Translate",
  "description": "Chat with OpenRouter models and translate between Chinese and English.",
  "icon": "extension-icon.png",
  "author": "desolateyh",
  "categories": ["Productivity"],
  "license": "MIT",
  "platforms": ["macOS"],
  "commands": [
    {
      "name": "ai-chat",
      "title": "AI Chat",
      "description": "和 OpenRouter 模型对话，会话历史会保存下来",
      "mode": "view"
    },
    {
      "name": "translate-selection",
      "title": "翻译选中文字",
      "description": "翻译当前 App 里选中的文字：中文译成英文，其他语言译成中文",
      "mode": "view"
    },
    {
      "name": "translate-input",
      "title": "输入翻译",
      "description": "在输入框里粘贴或输入文字再翻译：中文译成英文，其他语言译成中文",
      "mode": "view"
    }
  ],
  "preferences": [
    {
      "name": "apiKey",
      "title": "OpenRouter API Key",
      "description": "在 openrouter.ai 创建的 API Key",
      "type": "password",
      "required": true
    },
    {
      "name": "chatModel",
      "title": "对话模型",
      "description": "填 OpenRouter 上的模型 ID",
      "type": "textfield",
      "required": true
    },
    {
      "name": "translateModel",
      "title": "翻译模型",
      "description": "填 OpenRouter 上的模型 ID，不填就用对话模型",
      "type": "textfield",
      "required": false
    }
  ],
  "dependencies": {
    "@raycast/api": "^2.8.2",
    "@raycast/utils": "^2.3.2",
    "openai": "^7.39.0"
  },
  "devDependencies": {
    "@raycast/eslint-config": "^2.2.0",
    "@types/node": "22.19.17",
    "@types/react": "19.0.10",
    "eslint": "^10.13.0",
    "prettier": "^3.9.10",
    "typescript": "~6.0.3",
    "vitest": "^5.0.5"
  },
  "scripts": {
    "build": "ray build -e dist",
    "dev": "ray develop",
    "lint": "ray lint",
    "fix-lint": "ray lint --fix",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  }
}
```

- [ ] **Step 2: 写 `tsconfig.json`、`eslint.config.js`、`.prettierrc`、`.gitignore`**

`tsconfig.json`（TypeScript 6 里 `types` 默认是空数组，所以要显式写 `"types": ["node"]`）：

```json
{
  "$schema": "https://json.schemastore.org/tsconfig",
  "include": ["src/**/*", "raycast-env.d.ts"],
  "compilerOptions": {
    "lib": ["ES2023"],
    "target": "ES2023",
    "module": "preserve",
    "moduleResolution": "bundler",
    "types": ["node"],
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "isolatedModules": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true
  }
}
```

`eslint.config.js`：

```js
const raycastConfig = require("@raycast/eslint-config");

module.exports = [...raycastConfig];
```

`.prettierrc`：

```json
{
  "printWidth": 120,
  "singleQuote": false
}
```

`.gitignore`：

```
node_modules/
dist/
raycast-env.d.ts
.DS_Store
```

- [ ] **Step 3: 生成 512x512 图标**

Run:

```bash
mkdir -p assets && python3 -I - <<'EOF'
import struct, zlib
W = H = 512
def px(x, y):
    dx, dy = x - 256, y - 256
    return (255, 255, 255) if dx * dx + dy * dy <= 150 * 150 else (79, 70, 229)
rows = b"".join(b"\x00" + bytes(c for x in range(W) for c in px(x, y)) for y in range(H))
def chunk(tag, data):
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0))
       + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))
open("assets/extension-icon.png", "wb").write(png)
EOF
file assets/extension-icon.png
```

Expected: `assets/extension-icon.png: PNG image data, 512 x 512, 8-bit/color RGB, non-interlaced`

- [ ] **Step 4: 写三个命令的占位入口**

`src/ai-chat.tsx`、`src/translate-selection.tsx`、`src/translate-input.tsx` 内容都一样：

```tsx
import { Detail } from "@raycast/api";

export default function Command() {
  return <Detail markdown="还没实现" />;
}
```

- [ ] **Step 5: 安装依赖**

Run: `zsh -ic 'npm install'`
Expected: 成功结束，生成 `package-lock.json`，没有 `ERESOLVE` 错误。如果出现 `ERESOLVE`，停下来把完整输出报告给用户，不要加 `--force` 或 `--legacy-peer-deps`。

- [ ] **Step 6: 写语言判断的失败测试**

`src/lib/language.test.ts`：

```ts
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
```

- [ ] **Step 7: 跑测试，确认失败**

Run: `zsh -ic 'npm test'`
Expected: FAIL，提示找不到 `./language`。

- [ ] **Step 8: 实现语言判断**

`src/lib/language.ts`：

```ts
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
```

- [ ] **Step 9: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 测试 7 个全过；typecheck 无输出；lint 没有 error（会联网校验 author `desolateyh`）；build 成功。

- [ ] **Step 10: 提交**

```bash
git add package.json package-lock.json tsconfig.json eslint.config.js .prettierrc .gitignore assets src
git commit -F - <<'EOF'
chore: scaffold raycast extension and add language detection

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 2: 切块

**Files:**
- Create: `src/lib/chunk.ts`
- Test: `src/lib/chunk.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `const MAX_CHUNK_LENGTH = 3000`
  - `splitIntoChunks(text: string, maxLength?: number): string[]`：按顺序拼起来等于原文；每块不超过 `maxLength` 个字符；空文本返回 `[]`
  - `splitEdgeWhitespace(chunk: string): { leading: string; body: string; trailing: string }`

- [ ] **Step 1: 写失败测试**

`src/lib/chunk.test.ts`：

```ts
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
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `zsh -ic 'npx vitest run src/lib/chunk.test.ts'`
Expected: FAIL，提示找不到 `./chunk`。

- [ ] **Step 3: 实现切块**

`src/lib/chunk.ts`：

```ts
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
```

- [ ] **Step 4: 跑测试，确认通过**

Run: `zsh -ic 'npx vitest run src/lib/chunk.test.ts'`
Expected: PASS，9 个测试全过。

- [ ] **Step 5: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add src/lib/chunk.ts src/lib/chunk.test.ts
git commit -F - <<'EOF'
feat: split long text into chunks for translation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 3: 会话存储

**Files:**
- Create: `src/lib/chat-message.ts`, `src/lib/sessions.ts`, `src/lib/session-storage.ts`
- Test: `src/lib/sessions.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `chat-message.ts`：`type ChatMessage = { role: "system"; content: string } | { role: "user"; content: string } | { role: "assistant"; content: string }`
  - `sessions.ts`：
    - `interface Exchange { question: string; answer: string; createdAt: number }`
    - `interface Session { id: string; createdAt: number; updatedAt: number; exchanges: Exchange[] }`
    - `newSession(id: string, now: number): Session`
    - `sessionTitle(session: Session): string`：第一个问题前 30 字；没有问答时返回 `"新会话"`
    - `addExchange(session: Session, exchange: Exchange): Session`
    - `upsertSession(sessions: Session[], session: Session): Session[]`
    - `deleteSession(sessions: Session[], id: string): Session[]`
    - `sortSessions(sessions: Session[]): Session[]`：按 `updatedAt` 从新到旧
    - `latestSession(sessions: Session[]): Session | undefined`
    - `toChatMessages(session: Session, question: string): ChatMessage[]`
  - `session-storage.ts`：`loadSessions(): Promise<Session[]>`、`saveSessions(sessions: Session[]): Promise<void>`

- [ ] **Step 1: 写失败测试**

`src/lib/sessions.test.ts`：

```ts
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
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `zsh -ic 'npx vitest run src/lib/sessions.test.ts'`
Expected: FAIL，提示找不到 `./sessions`。

- [ ] **Step 3: 实现会话操作和存储**

`src/lib/chat-message.ts`：

```ts
export type ChatMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string }
  | { role: "assistant"; content: string };
```

`src/lib/sessions.ts`：

```ts
import type { ChatMessage } from "./chat-message";

export interface Exchange {
  question: string;
  answer: string;
  createdAt: number;
}

export interface Session {
  id: string;
  createdAt: number;
  updatedAt: number;
  exchanges: Exchange[];
}

const TITLE_LENGTH = 30;

export function newSession(id: string, now: number): Session {
  return { id, createdAt: now, updatedAt: now, exchanges: [] };
}

/** 标题取第一个问题前 30 字。 */
export function sessionTitle(session: Session): string {
  const first = session.exchanges[0]?.question;
  if (!first) return "新会话";
  return Array.from(first.replace(/\s+/g, " ").trim())
    .slice(0, TITLE_LENGTH)
    .join("");
}

export function addExchange(session: Session, exchange: Exchange): Session {
  return { ...session, updatedAt: exchange.createdAt, exchanges: [...session.exchanges, exchange] };
}

export function upsertSession(sessions: Session[], session: Session): Session[] {
  const exists = sessions.some((item) => item.id === session.id);
  return exists ? sessions.map((item) => (item.id === session.id ? session : item)) : [...sessions, session];
}

export function deleteSession(sessions: Session[], id: string): Session[] {
  return sessions.filter((session) => session.id !== id);
}

export function sortSessions(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function latestSession(sessions: Session[]): Session | undefined {
  return sortSessions(sessions)[0];
}

/** 每次发送带上本会话全部历史。 */
export function toChatMessages(session: Session, question: string): ChatMessage[] {
  return [
    ...session.exchanges.flatMap((exchange): ChatMessage[] => [
      { role: "user", content: exchange.question },
      { role: "assistant", content: exchange.answer },
    ]),
    { role: "user", content: question },
  ];
}
```

`src/lib/session-storage.ts`：

```ts
import { LocalStorage } from "@raycast/api";
import type { Session } from "./sessions";

const STORAGE_KEY = "sessions";

export async function loadSessions(): Promise<Session[]> {
  const raw = await LocalStorage.getItem<string>(STORAGE_KEY);
  return raw ? (JSON.parse(raw) as Session[]) : [];
}

export async function saveSessions(sessions: Session[]): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
}
```

- [ ] **Step 4: 跑测试，确认通过**

Run: `zsh -ic 'npx vitest run src/lib/sessions.test.ts'`
Expected: PASS，12 个测试全过。

- [ ] **Step 5: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add src/lib/chat-message.ts src/lib/sessions.ts src/lib/sessions.test.ts src/lib/session-storage.ts
git commit -F - <<'EOF'
feat: add chat session operations and local storage

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 4: 把错误转成提示文字

**Files:**
- Create: `src/lib/errors.ts`, `src/lib/toast.ts`
- Test: `src/lib/errors.test.ts`

**Interfaces:**
- Consumes: `openai` 的 `APIError`、`APIConnectionError`
- Produces:
  - `type ErrorContext = "chat" | "translate"`
  - `interface FriendlyError { title: string; message?: string; openPreferences: boolean }`
  - `class StreamInterruptedError extends Error`（`constructor(message: string)`）：流已经开始输出后出的错，包括只有 error、没有内容的流
  - `errorMessage(error: unknown): string`：优先取 OpenRouter 错误体里的 `message`
  - `toFriendlyError(error: unknown, context: ErrorContext): FriendlyError`
  - `toast.ts`：`showErrorToast(error: FriendlyError): Promise<void>`

- [ ] **Step 1: 写失败测试**

`src/lib/errors.test.ts`：

```ts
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
    expect(toFriendlyError(error, "chat")).toEqual({ title: "回答中断", message: "provider 断开", openPreferences: false });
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
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `zsh -ic 'npx vitest run src/lib/errors.test.ts'`
Expected: FAIL，提示找不到 `./errors`。

- [ ] **Step 3: 实现错误转换和 toast**

`src/lib/errors.ts`：

```ts
import { APIConnectionError, APIError } from "openai";

export type ErrorContext = "chat" | "translate";

export interface FriendlyError {
  title: string;
  message?: string;
  openPreferences: boolean;
}

/** 流已经开始输出后出的错，包括只有 error、没有内容的流。 */
export class StreamInterruptedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StreamInterruptedError";
  }
}

/** 优先取 OpenRouter 错误体里的原文 message，没有就用错误自己的 message。 */
export function errorMessage(error: unknown): string {
  if (error instanceof APIError) {
    const body = error.error as { message?: unknown } | undefined;
    if (typeof body?.message === "string") return body.message;
  }
  return error instanceof Error ? error.message : String(error);
}

export function toFriendlyError(error: unknown, context: ErrorContext): FriendlyError {
  const message = errorMessage(error);
  if (error instanceof StreamInterruptedError) {
    return { title: context === "chat" ? "回答中断" : "翻译中断", message, openPreferences: false };
  }
  // APIConnectionError 是 APIError 的子类，要先判断
  if (error instanceof APIConnectionError) {
    return { title: "连不上 OpenRouter，稍后再试", message, openPreferences: false };
  }
  if (error instanceof APIError && error.status !== undefined) {
    return fromStatus(error.status, message, retryAfterSeconds(error.headers));
  }
  return { title: "请求失败", message, openPreferences: false };
}

function fromStatus(status: number, message: string, retryAfter: number | undefined): FriendlyError {
  const later = retryAfter === undefined ? "稍后再试" : `${retryAfter} 秒后再试`;
  switch (status) {
    case 401:
      return { title: "API Key 无效或已被禁用", message, openPreferences: true };
    case 400:
      return { title: "参数错，检查模型 ID", message, openPreferences: true };
    case 402:
      return { title: "余额不足", message, openPreferences: false };
    case 403:
      return { title: "被审核拦截", message, openPreferences: false };
    case 408:
      return { title: `超时，${later}`, message, openPreferences: false };
    case 429:
      return { title: `限流，${later}`, message, openPreferences: false };
    case 502:
    case 503:
      return { title: `模型不可用，${later}`, message, openPreferences: false };
    default:
      return { title: `请求失败（${status}）`, message, openPreferences: false };
  }
}

function retryAfterSeconds(headers: Headers | undefined): number | undefined {
  const value = headers?.get("retry-after")?.trim();
  return value && /^\d+$/.test(value) ? Number(value) : undefined;
}
```

`src/lib/toast.ts`：

```ts
import { openExtensionPreferences, showToast, Toast } from "@raycast/api";
import type { FriendlyError } from "./errors";

export async function showErrorToast(error: FriendlyError): Promise<void> {
  await showToast({
    style: Toast.Style.Failure,
    title: error.title,
    message: error.message,
    primaryAction: error.openPreferences
      ? { title: "打开设置", onAction: () => openExtensionPreferences() }
      : undefined,
  });
}
```

- [ ] **Step 4: 跑测试，确认通过**

Run: `zsh -ic 'npx vitest run src/lib/errors.test.ts'`
Expected: PASS，16 个测试全过。

- [ ] **Step 5: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。

- [ ] **Step 6: 提交**

```bash
git add src/lib/errors.ts src/lib/errors.test.ts src/lib/toast.ts
git commit -F - <<'EOF'
feat: map openrouter errors to user-facing messages

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 5: 读取流式回答 + 调用 OpenRouter

**Files:**
- Create: `src/lib/stream.ts`, `src/lib/openrouter.ts`
- Test: `src/lib/stream.test.ts`

**Interfaces:**
- Consumes: `StreamInterruptedError`、`errorMessage`（Task 4）；`ChatMessage`（Task 3）
- Produces:
  - `stream.ts`：
    - `interface StreamChunk { choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[]; error?: { message?: string } }`
    - `type StreamResult = { status: "done"; text: string } | { status: "cancelled"; text: string }`
    - `readStream(stream: AsyncIterable<StreamChunk>, signal: AbortSignal, onText: (text: string) => void): Promise<StreamResult>`：`onText` 收到的是到目前为止的全部文字；出错抛 `StreamInterruptedError`；取消后返回 `cancelled`，并且不再回调
  - `openrouter.ts`：
    - `chatModel(): string`
    - `translateModel(): string`：翻译模型不填就用对话模型
    - `streamChat(model: string, messages: ChatMessage[], signal: AbortSignal, onText: (text: string) => void): Promise<StreamResult>`：请求还没开始输出就出错时，原样抛出 SDK 的错误（交给 `toFriendlyError`）

- [ ] **Step 1: 写失败测试**

`src/lib/stream.test.ts`：

```ts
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
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `zsh -ic 'npx vitest run src/lib/stream.test.ts'`
Expected: FAIL，提示找不到 `./stream`。

- [ ] **Step 3: 实现读取流式回答**

`src/lib/stream.ts`：

```ts
import { errorMessage, StreamInterruptedError } from "./errors";

export interface StreamChunk {
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string };
}

export type StreamResult = { status: "done"; text: string } | { status: "cancelled"; text: string };

/**
 * 把流式回答读成文字。onText 收到的是到目前为止的全部文字。
 * 流里带 error 字段、finish_reason 为 "error"、读的过程中抛错、或者什么内容都没有，都抛 StreamInterruptedError。
 * signal 取消后返回 cancelled，不再回调。
 */
export async function readStream(
  stream: AsyncIterable<StreamChunk>,
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<StreamResult> {
  let text = "";
  try {
    for await (const chunk of stream) {
      if (signal.aborted) break;
      if (chunk.error) throw new StreamInterruptedError(chunk.error.message ?? "OpenRouter 返回了错误");
      for (const choice of chunk.choices ?? []) {
        const delta = choice.delta?.content;
        if (delta) {
          text += delta;
          onText(text);
        }
        if (choice.finish_reason === "error") {
          throw new StreamInterruptedError("模型返回了错误（finish_reason 为 error）");
        }
      }
    }
  } catch (error) {
    if (signal.aborted) return { status: "cancelled", text };
    if (error instanceof StreamInterruptedError) throw error;
    throw new StreamInterruptedError(errorMessage(error));
  }
  if (signal.aborted) return { status: "cancelled", text };
  if (!text) throw new StreamInterruptedError("模型没有返回内容");
  return { status: "done", text };
}
```

- [ ] **Step 4: 跑测试，确认通过**

Run: `zsh -ic 'npx vitest run src/lib/stream.test.ts'`
Expected: PASS，8 个测试全过。

- [ ] **Step 5: 实现调用 OpenRouter**

`src/lib/openrouter.ts`：

```ts
import { getPreferenceValues } from "@raycast/api";
import OpenAI from "openai";
import type { ChatMessage } from "./chat-message";
import { readStream, type StreamResult } from "./stream";

type Prefs = {
  apiKey: string;
  chatModel: string;
  translateModel?: string;
};

export function chatModel(): string {
  return getPreferenceValues<Prefs>().chatModel.trim();
}

/** 翻译模型不填就用对话模型。 */
export function translateModel(): string {
  const prefs = getPreferenceValues<Prefs>();
  return prefs.translateModel?.trim() || prefs.chatModel.trim();
}

export async function streamChat(
  model: string,
  messages: ChatMessage[],
  signal: AbortSignal,
  onText: (text: string) => void,
): Promise<StreamResult> {
  const { apiKey } = getPreferenceValues<Prefs>();
  // 出错后不自动重试，所以 maxRetries 设为 0（SDK 默认重试 2 次）
  const client = new OpenAI({ apiKey, baseURL: "https://openrouter.ai/api/v1", maxRetries: 0 });
  const stream = await client.chat.completions.create({ model, messages, stream: true }, { signal });
  return readStream(stream, signal, onText);
}
```

- [ ] **Step 6: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。如果 typecheck 报 `stream` 不能赋给 `AsyncIterable<StreamChunk>`，或 `messages` 不能赋给 SDK 的参数类型，把完整报错贴出来再改；不要用 `as any` 绕过。

- [ ] **Step 7: 提交**

```bash
git add src/lib/stream.ts src/lib/stream.test.ts src/lib/openrouter.ts
git commit -F - <<'EOF'
feat: stream chat completions from openrouter

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 6: 结果页 + 「输入翻译」命令

**Files:**
- Create: `src/lib/translate.ts`, `src/components/TranslateResult.tsx`, `src/components/TranslateForm.tsx`
- Modify: `src/translate-input.tsx`（整个文件替换）
- Test: `src/lib/translate.test.ts`

**Interfaces:**
- Consumes: `targetLanguage`、`TargetLanguage`（Task 1）；`splitIntoChunks`、`splitEdgeWhitespace`（Task 2）；`ChatMessage`（Task 3）；`toFriendlyError`（Task 4）；`showErrorToast`（Task 4）；`streamChat`、`translateModel`（Task 5）
- Produces:
  - `translationMessages(text: string, target: TargetLanguage): ChatMessage[]`
  - `<TranslateResult text={string} />`
  - `<TranslateForm />`：提交后 push 结果页

- [ ] **Step 1: 写翻译提示词的失败测试**

`src/lib/translate.test.ts`：

```ts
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
```

- [ ] **Step 2: 跑测试，确认失败**

Run: `zsh -ic 'npx vitest run src/lib/translate.test.ts'`
Expected: FAIL，提示找不到 `./translate`。

- [ ] **Step 3: 实现翻译提示词**

`src/lib/translate.ts`：

```ts
import type { ChatMessage } from "./chat-message";
import type { TargetLanguage } from "./language";

const LANGUAGE_NAMES: Record<TargetLanguage, string> = {
  en: "English",
  zh: "Simplified Chinese",
};

/** 翻译提示词：告诉模型目标语言；只输出译文；保留原文的换行和格式。 */
export function translationMessages(text: string, target: TargetLanguage): ChatMessage[] {
  return [
    {
      role: "system",
      content:
        `You are a translator. Translate the user's text into ${LANGUAGE_NAMES[target]}. ` +
        "Output only the translation, with no explanations or notes. " +
        "Keep the original line breaks and formatting (Markdown, lists, code) unchanged.",
    },
    { role: "user", content: text },
  ];
}
```

- [ ] **Step 4: 跑测试，确认通过**

Run: `zsh -ic 'npx vitest run src/lib/translate.test.ts'`
Expected: PASS，3 个测试全过。

- [ ] **Step 5: 写结果页**

`src/components/TranslateResult.tsx`：

```tsx
import { Action, ActionPanel, Detail } from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { splitEdgeWhitespace, splitIntoChunks } from "../lib/chunk";
import { toFriendlyError } from "../lib/errors";
import { targetLanguage } from "../lib/language";
import { streamChat, translateModel } from "../lib/openrouter";
import { showErrorToast } from "../lib/toast";
import { translationMessages } from "../lib/translate";

type Status = "translating" | "done" | "failed";

export function TranslateResult({ text }: { text: string }) {
  // 整段文字只判断一次目标语言，所有块都用它
  const chunks = useMemo(() => splitIntoChunks(text), [text]);
  const target = useMemo(() => targetLanguage(text), [text]);
  const [parts, setParts] = useState<string[]>(() => chunks.map(() => ""));
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState<Status>("translating");
  const controllerRef = useRef<AbortController | null>(null);

  function setPart(i: number, value: string) {
    setParts((prev) => prev.map((part, j) => (j === i ? value : part)));
  }

  // 从第 start 块开始按顺序一块一块翻；失败后「重试」从失败的那块接着翻
  async function translateFrom(start: number) {
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus("translating");
    for (let i = start; i < chunks.length; i++) {
      setIndex(i);
      const { leading, body, trailing } = splitEdgeWhitespace(chunks[i]);
      if (!body) {
        setPart(i, chunks[i]);
        continue;
      }
      try {
        const result = await streamChat(translateModel(), translationMessages(body, target), controller.signal, (t) =>
          setPart(i, leading + t),
        );
        if (result.status === "cancelled") return;
        setPart(i, leading + result.text + trailing);
      } catch (error) {
        if (controller.signal.aborted) return;
        // 失败的那块不显示半截译文，「复制已译部分」只复制译完的块
        setPart(i, "");
        setStatus("failed");
        await showErrorToast(toFriendlyError(error, "translate"));
        return;
      }
    }
    setStatus("done");
  }

  useEffect(() => {
    void translateFrom(0);
    // 关窗口时取消请求，不弹 toast
    return () => controllerRef.current?.abort();
  }, []);

  const translation = parts.join("");
  const progress = `${index + 1}/${chunks.length}`;
  const title = status === "translating" ? `翻译中 ${progress}` : status === "failed" ? `翻译失败 ${progress}` : "翻译完成";

  return (
    <Detail
      isLoading={status === "translating"}
      navigationTitle={title}
      markdown={translation}
      actions={
        status === "done" ? (
          // 第一个动作是 ↵，第二个动作 Raycast 自动给 ⌘↵
          <ActionPanel>
            <Action.CopyToClipboard title="复制译文" content={translation} />
            <Action.Paste title="粘贴到当前 App" content={translation} />
          </ActionPanel>
        ) : status === "failed" ? (
          <ActionPanel>
            <Action title="重试" onAction={() => void translateFrom(index)} />
            <Action.CopyToClipboard title="复制已译部分" content={translation} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}
```

- [ ] **Step 6: 写翻译输入框，并把「输入翻译」命令接上**

`src/components/TranslateForm.tsx`：

```tsx
import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";
import { TranslateResult } from "./TranslateResult";

export function TranslateForm() {
  const { push } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ text: string }>({
    onSubmit: ({ text }) => push(<TranslateResult text={text} />),
    validation: { text: (value) => (value?.trim() ? undefined : "请输入要翻译的文字") },
  });

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="翻译" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea title="原文" placeholder="粘贴或输入要翻译的文字" {...itemProps.text} />
    </Form>
  );
}
```

`src/translate-input.tsx`（整个文件替换）：

```tsx
import { TranslateForm } from "./components/TranslateForm";

export default function Command() {
  return <TranslateForm />;
}
```

- [ ] **Step 7: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。

- [ ] **Step 8: 请用户手动验证「输入翻译」**

这一步需要用户在 Raycast 插件设置里填好自己的 API Key 和对话模型，由用户来做。实现者跑 `zsh -ic 'npm run dev'`（保持运行），然后请用户验证：

1. 打开「输入翻译」，什么都不填直接提交：输入框下出现「请输入要翻译的文字」，不跳转。
2. 输入一句中文提交：结果页流式出现英文，标题栏先显示「翻译中 1/1」，结束后显示「翻译完成」；↵ 复制，⌘↵ 粘贴到之前的 App。
3. 输入一段英文提交：译成简体中文。
4. 粘贴一篇超过 3000 字、有多个段落的长文：标题栏进度从「翻译中 1/N」走到「翻译中 N/N」，结果保留原文的段落。
5. 长文翻译到一半时关掉 Raycast 窗口：不弹 toast。

用户确认后再提交。有问题按 superpowers:systematic-debugging 排查。

- [ ] **Step 9: 提交**

```bash
git add src/lib/translate.ts src/lib/translate.test.ts src/components/TranslateResult.tsx src/components/TranslateForm.tsx src/translate-input.tsx
git commit -F - <<'EOF'
feat: add translate-input command with chunked streaming translation

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 7: 「翻译选中文字」命令

**Files:**
- Modify: `src/translate-selection.tsx`（整个文件替换）

**Interfaces:**
- Consumes: `<TranslateForm />`、`<TranslateResult text />`（Task 6）
- Produces: 无

- [ ] **Step 1: 实现命令**

`src/translate-selection.tsx`（整个文件替换）：

```tsx
import { Detail, getSelectedText, showToast, Toast } from "@raycast/api";
import { useEffect, useState } from "react";
import { TranslateForm } from "./components/TranslateForm";
import { TranslateResult } from "./components/TranslateResult";

export default function Command() {
  // undefined：还在读；null：没读到
  const [text, setText] = useState<string | null>();

  useEffect(() => {
    getSelectedText()
      .then((selected) => (selected.trim() ? selected : null))
      .catch(() => null)
      .then((selected) => {
        if (selected === null) void showToast({ style: Toast.Style.Failure, title: "没读到选中文字" });
        setText(selected);
      });
  }, []);

  if (text === undefined) return <Detail isLoading />;
  // 读不到（比如终端开着安全键盘输入）就打开输入框
  if (text === null) return <TranslateForm />;
  return <TranslateResult text={text} />;
}
```

- [ ] **Step 2: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。

- [ ] **Step 3: 请用户手动验证**

`zsh -ic 'npm run dev'` 运行中，请用户验证：

1. 在浏览器或备忘录里选中一段英文，运行「翻译选中文字」：直接进结果页，译成中文；⌘↵ 用译文替换掉选中的原文。
2. 在终端里选中文字再运行：弹出「没读到选中文字」，并打开输入框。
3. 什么都没选就运行：同上。

- [ ] **Step 4: 提交**

```bash
git add src/translate-selection.tsx
git commit -F - <<'EOF'
feat: add translate-selection command with input fallback

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 8: 「AI Chat」命令（含多行输入、会话列表）

**Files:**
- Create: `src/components/ChatInputForm.tsx`, `src/components/SessionList.tsx`
- Modify: `src/ai-chat.tsx`（整个文件替换）

**Interfaces:**
- Consumes: `Session`、`newSession`、`sessionTitle`、`addExchange`、`upsertSession`、`deleteSession`、`sortSessions`、`latestSession`、`toChatMessages`（Task 3）；`loadSessions`、`saveSessions`（Task 3）；`toFriendlyError`、`showErrorToast`（Task 4）；`streamChat`、`chatModel`（Task 5）
- Produces:
  - `<ChatInputForm onSend={(question: string) => void} />`
  - `<SessionList sessions={Session[]} onOpen={(session: Session) => void} onDelete={(id: string) => void} />`

- [ ] **Step 1: 写多行输入**

`src/components/ChatInputForm.tsx`：

```tsx
import { Action, ActionPanel, Form, useNavigation } from "@raycast/api";
import { useForm } from "@raycast/utils";

export function ChatInputForm({ onSend }: { onSend: (question: string) => void }) {
  const { pop } = useNavigation();
  const { handleSubmit, itemProps } = useForm<{ question: string }>({
    onSubmit: ({ question }) => {
      pop();
      onSend(question);
    },
    validation: { question: (value) => (value?.trim() ? undefined : "请输入问题") },
  });

  return (
    <Form
      navigationTitle="多行输入"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="发送" onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.TextArea title="问题" placeholder="输入问题，可以粘贴长文本" {...itemProps.question} />
    </Form>
  );
}
```

- [ ] **Step 2: 写会话列表**

`src/components/SessionList.tsx`（push 进来的界面拿到的 props 不会随上一层更新，所以删除后自己维护一份列表）：

```tsx
import { Action, ActionPanel, Alert, confirmAlert, Icon, Keyboard, List, useNavigation } from "@raycast/api";
import { useState } from "react";
import { deleteSession, type Session, sessionTitle, sortSessions } from "../lib/sessions";

interface Props {
  sessions: Session[];
  onOpen: (session: Session) => void;
  onDelete: (id: string) => void;
}

export function SessionList({ sessions, onOpen, onDelete }: Props) {
  const { pop } = useNavigation();
  const [items, setItems] = useState(() => sortSessions(sessions));

  async function remove(session: Session) {
    const confirmed = await confirmAlert({
      title: "删除这个会话？",
      message: sessionTitle(session),
      primaryAction: { title: "删除", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    onDelete(session.id);
    setItems((prev) => deleteSession(prev, session.id));
  }

  return (
    <List navigationTitle="会话列表" searchBarPlaceholder="搜索会话">
      <List.EmptyView title="还没有会话" />
      {items.map((session) => (
        <List.Item
          key={session.id}
          title={sessionTitle(session)}
          accessories={[{ text: `${session.exchanges.length} 个问题` }, { date: new Date(session.updatedAt) }]}
          actions={
            <ActionPanel>
              <Action
                title="打开"
                icon={Icon.ArrowRight}
                onAction={() => {
                  onOpen(session);
                  pop();
                }}
              />
              <Action
                title="删除"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => void remove(session)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
```

- [ ] **Step 3: 写 AI Chat 命令**

`src/ai-chat.tsx`（整个文件替换）。要点：
- 搜索栏当输入框，`filtering={false}`，打字时不过滤左边的问题。
- `send` 被 `ChatInputForm` 在 push 时捕获，所以它读的状态都放在 ref 里（`currentRef`、`sessionsRef`、`controllerRef`）。
- 一个问答要等回答完整结束才保存；出错或取消时这一问不保存。

```tsx
import { Action, ActionPanel, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { useEffect, useRef, useState } from "react";
import { ChatInputForm } from "./components/ChatInputForm";
import { SessionList } from "./components/SessionList";
import { toFriendlyError } from "./lib/errors";
import { chatModel, streamChat } from "./lib/openrouter";
import { loadSessions, saveSessions } from "./lib/session-storage";
import {
  addExchange,
  deleteSession,
  latestSession,
  newSession,
  type Session,
  sessionTitle,
  toChatMessages,
  upsertSession,
} from "./lib/sessions";
import { showErrorToast } from "./lib/toast";

const PENDING_ID = "pending";

interface Pending {
  question: string;
  answer: string;
}

function itemId(index: number): string {
  return `exchange-${index}`;
}

function lastItemId(session: Session): string | undefined {
  return session.exchanges.length > 0 ? itemId(session.exchanges.length - 1) : undefined;
}

function exchangeMarkdown(question: string, answer: string): string {
  const quoted = question
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  return `${quoted}\n\n${answer}`;
}

function createSession(): Session {
  return newSession(randomUUID(), Date.now());
}

export default function Command() {
  const [sessions, setSessionsState] = useState<Session[]>([]);
  const [current, setCurrentState] = useState<Session>(createSession);
  const [isLoading, setIsLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [pending, setPending] = useState<Pending | null>(null);
  const [selectedId, setSelectedId] = useState<string>();
  const sessionsRef = useRef<Session[]>([]);
  const currentRef = useRef<Session>(current);
  const controllerRef = useRef<AbortController | null>(null);

  function setSessions(next: Session[]) {
    sessionsRef.current = next;
    setSessionsState(next);
    void saveSessions(next);
  }

  function setCurrent(session: Session) {
    currentRef.current = session;
    setCurrentState(session);
    setSelectedId(lastItemId(session));
  }

  useEffect(() => {
    void loadSessions().then((loaded) => {
      sessionsRef.current = loaded;
      setSessionsState(loaded);
      // 打开后进入最近的会话；一个会话都没有时留在新的空会话
      const latest = latestSession(loaded);
      if (latest) setCurrent(latest);
      setIsLoading(false);
    });
    // 关窗口时取消请求
    return () => controllerRef.current?.abort();
  }, []);

  function cancelAnswer() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setPending(null);
  }

  async function send(input: string) {
    const question = input.trim();
    if (!question || isLoading) return;
    if (controllerRef.current) {
      setSearchText(input);
      await showToast({ style: Toast.Style.Failure, title: "等回答结束" });
      return;
    }
    const session = currentRef.current;
    const controller = new AbortController();
    controllerRef.current = controller;
    setSearchText("");
    setPending({ question, answer: "" });
    setSelectedId(PENDING_ID);
    try {
      const result = await streamChat(chatModel(), toChatMessages(session, question), controller.signal, (answer) =>
        setPending({ question, answer }),
      );
      if (result.status === "cancelled") return;
      controllerRef.current = null;
      const updated = addExchange(session, { question, answer: result.text, createdAt: Date.now() });
      setSessions(upsertSession(sessionsRef.current, updated));
      setCurrent(updated);
      setPending(null);
    } catch (error) {
      if (controller.signal.aborted) return;
      controllerRef.current = null;
      // 这一问不存进会话，问题文字放回搜索栏，再按 ↵ 就是重发
      setPending(null);
      setSearchText(question);
      setSelectedId(lastItemId(currentRef.current));
      await showErrorToast(toFriendlyError(error, "chat"));
    }
  }

  function newChat() {
    cancelAnswer();
    setCurrent(createSession());
    setSearchText("");
  }

  function openSession(session: Session) {
    if (session.id === currentRef.current.id) return;
    cancelAnswer();
    setCurrent(session);
    setSearchText("");
  }

  function removeSession(id: string) {
    const next = deleteSession(sessionsRef.current, id);
    setSessions(next);
    if (currentRef.current.id === id) {
      cancelAnswer();
      setCurrent(latestSession(next) ?? createSession());
    }
  }

  // 第一个动作是 ↵ 发送；第二个动作 Raycast 自动给 ⌘↵
  function actions(answer?: string) {
    return (
      <ActionPanel>
        <Action title="发送" icon={Icon.Message} onAction={() => void send(searchText)} />
        {answer !== undefined && <Action.CopyToClipboard title="复制回答" content={answer} />}
        <Action.Push title="多行输入" icon={Icon.Text} target={<ChatInputForm onSend={(q) => void send(q)} />} />
        <Action title="新会话" icon={Icon.Plus} shortcut={Keyboard.Shortcut.Common.New} onAction={newChat} />
        <Action.Push
          title="会话列表"
          icon={Icon.List}
          target={<SessionList sessions={sessions} onOpen={openSession} onDelete={removeSession} />}
        />
      </ActionPanel>
    );
  }

  const hasItems = current.exchanges.length > 0 || pending !== null;

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={hasItems}
      filtering={false}
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder={pending ? "回答中…" : "输入问题，按 ↵ 发送"}
      navigationTitle={sessionTitle(current)}
      selectedItemId={selectedId}
    >
      {!hasItems && <List.EmptyView icon={Icon.Message} title="输入问题，按 ↵ 发送" actions={actions()} />}
      {current.exchanges.map((exchange, index) => (
        <List.Item
          key={itemId(index)}
          id={itemId(index)}
          title={exchange.question}
          detail={<List.Item.Detail markdown={exchangeMarkdown(exchange.question, exchange.answer)} />}
          actions={actions(exchange.answer)}
        />
      ))}
      {pending && (
        <List.Item
          id={PENDING_ID}
          title={pending.question}
          detail={<List.Item.Detail isLoading markdown={exchangeMarkdown(pending.question, pending.answer)} />}
          actions={actions()}
        />
      )}
    </List>
  );
}
```

- [ ] **Step 4: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。

- [ ] **Step 5: 请用户手动验证 AI Chat**

`zsh -ic 'npm run dev'` 运行中，请用户验证：

1. 第一次打开 AI Chat：空会话，提示「输入问题，按 ↵ 发送」。输入问题按 ↵：左边出现问题，右边流式显示回答。
2. 再问一个依赖上文的问题（如「把上一个回答缩短到一句话」）：回答能接上，说明带上了历史。
3. 在回答输出过程中再按 ↵：弹出「等回答结束」，不发送。
4. ⌘N：进入新的空会话。打开「会话列表」：能看到之前的会话（标题是第一个问题的前 30 字），但看不到刚新建、还没问过问题的会话；打开一个会话能切过去；删除时先弹确认。
5. 关掉 Raycast 再打开 AI Chat：进入最近的会话。选中一条问答按 ⌘↵：复制回答。「多行输入」能粘贴多行文字并发送。

- [ ] **Step 6: 提交**

```bash
git add src/components/ChatInputForm.tsx src/components/SessionList.tsx src/ai-chat.tsx
git commit -F - <<'EOF'
feat: add ai-chat command with saved sessions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

---

### Task 9: 出错提示的手动验证 + 核实模型 ID 填错的状态码

**Files:**
- Modify（视验证结果而定）：`src/lib/errors.ts`、`src/lib/errors.test.ts`、`docs/superpowers/specs/2026-10-19-raycast-openrouter-design.md`

**Interfaces:**
- Consumes: 全部命令
- Produces: 无

- [ ] **Step 1: 请用户验证出错提示**

`zsh -ic 'npm run dev'` 运行中，请用户逐项验证（每项验证完把设置改回正确值）：

1. 设置里的 API Key 改成一个随便写的错值，在 AI Chat 里发一个问题：toast 标题「API Key 无效或已被禁用」，带「打开设置」动作，点了能打开插件设置；问题文字回到搜索栏。
2. 对话模型改成一个不存在的 ID（如 `no-such-vendor/no-such-model`），发一个问题：**记下 toast 标题**。
3. 断开网络，发一个问题：toast 标题「连不上 OpenRouter，稍后再试」。
4. 断网状态下运行「输入翻译」翻一句话：标题栏显示「翻译失败 1/1」，toast 标题「连不上 OpenRouter，稍后再试」；恢复网络后按 ↵「重试」能翻完。

- [ ] **Step 2: 根据第 2 项的结果处理**

- toast 标题是「参数错，检查模型 ID」：说明 OpenRouter 对错误的模型 ID 返回 400，和设计一致，不用改代码。把设计文档第 5 节里的「模型 ID 填错时 OpenRouter 是不是返回 400，还没核实；实现时拿一个错的 ID 实测确认。」改成「已实测：模型 ID 填错时 OpenRouter 返回 400。」
- toast 标题是「请求失败（404）」：说明返回的是 404。按下面三处修改：

`src/lib/errors.ts` 的 `fromStatus` 里，把

```ts
    case 400:
      return { title: "参数错，检查模型 ID", message, openPreferences: true };
```

改成

```ts
    case 400:
    case 404:
      return { title: "参数错，检查模型 ID", message, openPreferences: true };
```

`src/lib/errors.test.ts` 的 `describe("toFriendlyError")` 里，在 400 那条测试后面加：

```ts
  it("404：模型 ID 填错时也提示检查模型 ID", () => {
    expect(toFriendlyError(httpError(404), "chat")).toEqual({
      title: "参数错，检查模型 ID",
      message: "原文 404",
      openPreferences: true,
    });
  });
```

设计文档第 5 节表格里的 `| 400 | 参数错，检查模型 ID | 「打开设置」 |` 改成 `| 400 / 404 | 参数错，检查模型 ID | 「打开设置」 |`，并把「还没核实」那句改成「已实测：模型 ID 填错时 OpenRouter 返回 404。」

- toast 标题是别的：停下来，把标题和 message 报告给用户，再决定怎么改。

- [ ] **Step 3: 跑提交前的四项检查**

Run: `zsh -ic 'npm test'`、`zsh -ic 'npm run typecheck'`、`zsh -ic 'npm run lint'`、`zsh -ic 'npm run build'`
Expected: 全部通过。

- [ ] **Step 4: 提交**

只改了设计文档时：

```bash
git add docs/superpowers/specs/2026-10-19-raycast-openrouter-design.md
git commit -F - <<'EOF'
docs: record verified status code for invalid model id

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```

同时改了代码时：

```bash
git add src/lib/errors.ts src/lib/errors.test.ts docs/superpowers/specs/2026-10-19-raycast-openrouter-design.md
git commit -F - <<'EOF'
fix: treat 404 as invalid model id

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
```
