// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { chatInput, contextFor, maxReply, type Turn } from "@/lib/validation/freellm";
import { type Configuration, gateway, infoFor } from "./config";
import { checkModels, RequestSlots, reply } from "./service";
import { modelOutput } from "./stream";

vi.mock("server-only", () => ({}));
const local: Configuration = {
  BETTER_AUTH_URL: "http://localhost:3000",
  FREELLM_BASE_URL: "http://127.0.0.1:3911/v1",
  FREELLM_API_KEY: "test-secret-not-for-browser",
  FREELLM_MODELS: ["free-fast", "free"],
  HUTIAN_FREELLM_USERS: "local",
};
const visitor = { id: "visitor-id", guest: true };
const connection = gateway(local, visitor);
const signal = new AbortController().signal;
const question = { role: "user", content: "总结这句话。" };
const input = chatInput.parse({ model: "free", messages: [question] });
afterEach(() => vi.unstubAllGlobals());
test("本机授权与远程注册账号分离，界面配置不包含密钥和上游地址", () => {
  const shared = { ...local, BETTER_AUTH_URL: "https://desk.example" };
  const member = { id: "member-id", guest: false };
  expect(infoFor({ ...local, FREELLM_BASE_URL: undefined }, visitor)).toEqual({ state: "missing" });
  expect(infoFor(local, visitor)).toEqual({
    state: "configured",
    models: ["free-fast", "free"],
    loopback: true,
  });
  expect(infoFor(shared, visitor)).toEqual({ state: "restricted" });
  expect(infoFor(shared, member)).toEqual({ state: "restricted" });
  expect(infoFor({ ...shared, HUTIAN_FREELLM_USERS: "registered" }, visitor).state).toBe(
    "restricted",
  );
  expect(infoFor({ ...shared, HUTIAN_FREELLM_USERS: "registered" }, member).state).toBe(
    "configured",
  );
  expect(infoFor({ ...shared, HUTIAN_FREELLM_USERS: "user1, member-id" }, member).state).toBe(
    "configured",
  );
  expect(() => gateway(local, member, "any-model")).toThrow("未开放");
  expect(() => gateway(shared, member)).toThrow("权限");
  expect(connection.headers.get("X-FreeLLM-Identifier")).not.toContain(visitor.id);
});
test("只允许交替的文本问答，禁止客户端指定系统指令、工具和地址", () => {
  const invalid = [
    { ...input, url: "https://other.example" },
    { ...input, tools: [] },
    { ...input, messages: [] },
    { ...input, messages: [{ ...question, role: "system" }] },
    { ...input, messages: [question, question, question] },
    { ...input, messages: [{ ...question, content: " ".repeat(50) }] },
    { ...input, messages: [{ ...question, content: "x".repeat(4001) }] },
    {
      ...input,
      messages: [
        { ...question, content: "x".repeat(3500) },
        { role: "assistant", content: "y".repeat(2600) },
        question,
      ],
    },
    { ...input, messages: [{ ...question, images: [] }] },
  ];
  for (const example of invalid) expect(chatInput.safeParse(example).success).toBe(false);
});
test("上下文保留最近完整问答并跳过停止与失败的回答", () => {
  const turn: Turn = { question: "前文", answer: "回答", status: "done", model: "free" };
  const short = contextFor(
    [
      { ...turn, answer: "x".repeat(5999) },
      turn,
      { ...turn, status: "stopped" },
      { ...turn, status: "error" },
    ],
    "  新问题 ",
  );
  expect(short).toEqual([
    { role: "user", content: "前文" },
    { role: "assistant", content: "回答" },
    { role: "user", content: "新问题" },
  ]);
  const long = contextFor(
    Array.from({ length: 32 }, (_, i) => ({ ...turn, question: String(i) })),
    "新问题",
  );
  expect(long).toHaveLength(21);
  expect(long[0]?.content).toBe("22");
  expect(chatInput.safeParse({ ...input, messages: long }).success).toBe(true);
});
test("并发、重复释放与分钟窗口互不干扰", () => {
  const slots = new RequestSlots();
  const finish = slots.take("a", 0);
  expect(() => slots.take("a", 0)).toThrow("正在生成");
  finish();
  const again = slots.take("a", 0);
  finish();
  expect(() => slots.take("a", 0)).toThrow("正在生成");
  again();
  for (let i = 0; i < 13; i++) slots.take("a", 1000)();
  expect(() => slots.take("a", 2000)).toThrow("较频繁");
  slots.take("a", 61000)();
  for (let i = 0; i < 6; i++) slots.take(String(i), 62000);
  expect(() => slots.take("another", 62001)).toThrow("繁忙");
});

async function collect(res: Response) {
  const items = [];
  for await (const item of modelOutput(res)) items.push(item);
  return items;
}
function splitStream(content: string) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const byte of new TextEncoder().encode(content)) c.enqueue(new Uint8Array([byte]));
        c.close();
      },
    }),
    { headers: { "content-type": "text/event-stream" } },
  );
}
const delta = (text: string) =>
  `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text } }] })}\r\n\r\n`;
test("逐字节 SSE 兼容中文、心跳、多行、增量、长度截断和末尾标记", async () => {
  const stream = splitStream(
    `: keep-alive\r\n\r\ndata: {"choices":[{"delta":{"role":"assistant","content":null,"reasoning_content":"不转发"}}]}\r\n\r\n${delta("壶天🌱")}data: {"choices":\ndata: [{"delta":{"content":"你好"},"finish_reason":"length"}]}\n\ndata: [DONE]`,
  );
  expect(await collect(stream)).toEqual([
    { type: "delta", text: "壶天🌱" },
    { type: "delta", text: "你好" },
    { type: "end", limited: true },
  ]);
});
test("上游也可以返回完整 JSON，拒绝空内容、超长回答和中途断开", async () => {
  const from = (text: string) =>
    Response.json({ choices: [{ message: { role: "assistant", content: text } }] });
  expect(await collect(from("一条完整回答"))).toEqual([
    { type: "delta", text: "一条完整回答" },
    { type: "end", limited: false },
  ]);
  await expect(collect(from(""))).rejects.toThrow("正文");
  await expect(collect(from("a".repeat(maxReply + 1)))).rejects.toThrow("上限");
  await expect(collect(splitStream(delta("尚未说完")))).rejects.toThrow("提前中断");
  await expect(
    collect(splitStream('data: {"error":{"message":"上游内部错误"}}\n\n')),
  ).rejects.toThrow("未能完成");
});
test("转发固定路径和服务端凭据，只返回已配置模型，响应不会携带内部信息", async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ data: [{ id: "free" }, { id: "not-public" }] }))
    .mockResolvedValueOnce(
      splitStream(`${delta("你好")}data: {"choices":[{"finish_reason":"stop"}]}\n\n`),
    );
  vi.stubGlobal("fetch", fetchMock);
  expect(await checkModels(connection, "viewer1", signal)).toEqual({ listed: ["free"] });
  expect(fetchMock.mock.calls[0]?.[0]).toBe("http://127.0.0.1:3911/v1/models");
  const response = await reply(connection, "viewer1", signal, input);
  const opts = fetchMock.mock.calls[1]?.[1];
  expect(fetchMock.mock.calls[1]?.[0]).toBe("http://127.0.0.1:3911/v1/chat/completions");
  expect(opts?.redirect).toBe("error");
  expect(new Headers(opts?.headers).get("authorization")).toBe(
    "Bearer test-secret-not-for-browser",
  );
  expect(JSON.parse(String(opts?.body))).toMatchObject({
    model: "free",
    stream: true,
    messages: [{ role: "system" }, question],
  });
  const text = await response.text();
  expect(text).toContain("你好");
  expect(text).not.toContain("test-secret");
});
test("鉴权失败、额度耗尽、格式异常不会泄露上游调试文本且会释放配额", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("internal-credential", { status: 401 }))
      .mockResolvedValueOnce(new Response("internal-credential", { status: 429 }))
      .mockResolvedValueOnce(splitStream(`${delta("保留片段")}data: internal-credential\n\n`)),
  );
  await expect(reply(connection, "viewer2", signal, input)).rejects.toMatchObject({
    status: 502,
    message: expect.not.stringContaining("internal-credential"),
  });
  await expect(reply(connection, "viewer2", signal, input)).rejects.toMatchObject({ status: 429 });
  const text = await (await reply(connection, "viewer2", signal, input)).text();
  expect(text).toContain("保留片段");
  expect(text).toContain('"type":"error"');
  expect(text).not.toContain("internal-credential");
});
test("取消下游响应同时停止上游请求并允许下一轮对话", async () => {
  let current: AbortSignal | null | undefined;
  const request = vi
    .fn<typeof fetch>()
    .mockImplementationOnce(async (_url, init) => {
      current = init?.signal;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          init?.signal?.addEventListener("abort", () => controller.error(new Error("aborted")));
        },
      });
      return new Response(stream);
    })
    .mockResolvedValueOnce(splitStream(`${delta("下一轮")}data: [DONE]\n\n`));
  vi.stubGlobal("fetch", request);
  const response = await reply(connection, "viewer3", signal, input);
  await response.body?.cancel();
  expect(current?.aborted).toBe(true);
  expect(await (await reply(connection, "viewer3", signal, input)).text()).toContain("下一轮");
});
