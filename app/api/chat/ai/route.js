export const maxDuration = 60;
export const dynamic = 'force-dynamic';

import connectDB from "@/config/db";
import Chat from "@/models/Chat";
import { auth } from "@clerk/nextjs/server";
import OpenAI from "openai";

const openai = new OpenAI({
  baseURL: 'https://api.deepseek.com',
  apiKey: process.env.DEEPSEEK_API_KEY,
});

export async function POST(req) {
  try {
    const { userId } = await auth();
    const { chatId, prompt } = await req.json();
    if (!userId) {
      return new Response(JSON.stringify({ error: "User not authenticated" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    await connectDB();
    const chat = await Chat.findOne({ userId, _id: chatId });
    if (!chat) {
      return new Response(JSON.stringify({ error: "Chat not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const initialMessageCount = chat.messages.length;
    const isDefaultName = chat.name.trim().toLowerCase() === "new chat" || chat.name.trim() === "";

    // 先写入用户消息 + 空的 assistant 占位消息
    const userMsg = { role: "user", content: prompt, timestamp: Date.now() };
    chat.messages.push(userMsg);
    const assistantMsg = { role: "assistant", content: "", timestamp: Date.now() };
    chat.messages.push(assistantMsg);

    // 发起真正的流式请求
    const stream = await openai.chat.completions.create({
      model: "deepseek-v4-flash",
      messages: [{ role: "user", content: prompt }],
      stream: true,
      store: true,
    });

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        // 先推一个 start 事件（可选，便于前端知道连接已建立）
        controller.enqueue(encoder.encode(`event: start\ndata: {}\n\n`));

        try {
          // ===== 1) 边收 chunk 边推送 delta =====
          for await (const chunk of stream) {
            const delta = chunk.choices?.[0]?.delta?.content ?? "";
            if (!delta) continue;
            assistantMsg.content += delta;
            const payload = JSON.stringify({ delta, done: false });
            controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
          }

          // ===== 2) 流结束：处理自动命名 + 存库 =====
          let finalChatName = chat.name;
          if (initialMessageCount === 0 && isDefaultName) {
            try {
              const titleCompletion = await openai.chat.completions.create({
                model: "deepseek-v4-flash",
                max_tokens: 20,
                temperature: 0.3,
                store: true,
                messages: [
                  { role: "system", content: "You are a helpful assistant that generates conversation titles." },
                  {
                    role: "user",
                    content: `请根据以下用户的问题，生成一个不超过10个字的简短对话标题，直接输出标题内容，不要加引号、不要加序号、不要加任何前缀后缀、不要解释。\n\n用户问题：${prompt}`,
                  },
                ],
              });
              let title = titleCompletion.choices[0].message.content.trim();
              title = title.replace(/^["'《「\s]+|["'》」\s。！？.!?]+$/g, "").slice(0, 20);
              if (title) {
                chat.name = title;
                finalChatName = title;
              }
            } catch (_) { /* 命名失败不影响主流程 */ }
          }

          chat.messages = (chat.messages || [])
            .filter((m) => m != null)
            .map((m) => {
              const rawContent = typeof m.content === 'string' ? m.content : '';
              return {
                role: typeof m.role === 'string' && m.role.trim() ? m.role : 'assistant',
                content: rawContent === '' ? '\u200B' : rawContent,
                timestamp: typeof m.timestamp === 'number' && !Number.isNaN(m.timestamp) ? m.timestamp : Date.now(),
              };
            });
          // name 字段也兜底：避免极端情况下空串卡 required
          if (typeof chat.name !== 'string' || chat.name.trim() === '') {
            chat.name = 'New Chat';
          }
          await chat.save();

          // 推送 done 事件，带上最终标题
          const donePayload = JSON.stringify({
            delta: "",
            done: true,
            chatName: finalChatName,
            totalChars: assistantMsg.content.length,
          });
          controller.enqueue(encoder.encode(`data: ${donePayload}\n\n`));
          controller.close();
        } catch (err) {
          console.error("[SSE] stream error:", err);
          const errPayload = JSON.stringify({ error: err.message, done: true });
          controller.enqueue(encoder.encode(`data: ${errPayload}\n\n`));
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message, done: true }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}