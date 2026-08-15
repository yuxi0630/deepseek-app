export const maxDuration = 60;
import connectDB from "@/config/db";
import Chat from "@/models/Chat";
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import OpenAI from "openai";

const openai = new OpenAI({
  baseURL: 'https://api.deepseek.com',
  apiKey: process.env.DEEPSEEK_API_KEY,
});

export async function POST(req) {
  try {
    const { userId } = await auth()
    const { chatId, prompt } = await req.json();
    if (!userId) {
      return NextResponse.json({ success: false, message: "User not authenticated" });
    }
    await connectDB();
    const data = await Chat.findOne({ userId, _id: chatId })
    if (!data) {
      return NextResponse.json({ success: false, message: "Chat not found" });
    }

    // ✅ 关键修复：记录 push 用户消息之前的原始消息数，用它判断是不是第一轮
    const initialMessageCount = data.messages.length;
    // 判断是否是默认名（兼容大小写/首尾空格，未来改中文默认名也能兼容）
    const isDefaultName = data.name.trim().toLowerCase() === "new chat" || data.name.trim() === "";

    console.log("[AutoTitle] chatId:", chatId, "initialMessages:", initialMessageCount, "currentName:", JSON.stringify(data.name), "isDefaultName:", isDefaultName);

    const userPrompt = {
      role: "user",
      content: prompt,
      timestamp: Date.now(),
    };
    data.messages.push(userPrompt);
    const completion = await openai.chat.completions.create({
      messages: [{ role: "user", content: prompt }],
      model: "deepseek-v4-flash",
      store: true
    });
    const message = completion.choices[0].message;
    message.timestamp = Date.now();
    data.messages.push(message);

    // ===== 自动生成对话标题（第一轮对话 & 默认名时触发）=====
    // ✅ 修复：用 initialMessageCount === 0 代替 length===2，更可靠
    if (initialMessageCount === 0 && isDefaultName) {
      try {
        console.log("[AutoTitle] Triggering auto-title for prompt:", prompt.slice(0, 30));
        const titlePrompt = [
          { role: "system", content: "You are a helpful assistant that generates conversation titles." },
          {
            role: "user",
            content: `请根据以下用户的问题，生成一个不超过10个字的简短对话标题，直接输出标题内容，不要加引号、不要加序号、不要加任何前缀后缀、不要解释。\n\n用户问题：${prompt}`
          }
        ];
        const titleCompletion = await openai.chat.completions.create({
          messages: titlePrompt,
          model: "deepseek-v4-flash",
          max_tokens: 20,
          temperature: 0.3,
          store: true
        });
        let title = titleCompletion.choices[0].message.content.trim();
        // 清理可能残留的引号、换行、句号等
        title = title.replace(/^["'《「\s]+|["'》」\s。！？.!?]+$/g, "").slice(0, 20);
        if (title.length > 0) {
          data.name = title;
          console.log("[AutoTitle] New title generated:", title);
        }
      } catch (titleError) {
        // 生成标题失败不影响主流程，保留默认名即可
        console.warn("[AutoTitle] Generation failed:", titleError.message);
      }
    } else {
      console.log("[AutoTitle] Skipped.", { initialMessageCount, isDefaultName, name: data.name });
    }

    await data.save();
    return NextResponse.json({ success: true, data: message, chatName: data.name })
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message });
  }
}