import connectDB from "@/config/db";
import Chat from "@/models/Chat";
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

export async function POST() {
  try {
    const { userId } = await auth()
    if (!userId) {
      return NextResponse.json({ success: false, message: "User not authenticated" },)
    }
    const chatData = {
      userId,
      messages: [],
      name: "New Chat",
    };
    await connectDB();
    const newChat = await Chat.create(chatData);
    // 返回新建的 chat，让前端能立即选中它，而不是等异步刷新列表再排序猜
    return NextResponse.json({
      success: true,
      message: "Chat created successfully",
      chat: {
        _id: newChat._id,
        name: newChat.name,
        messages: newChat.messages,
        createdAt: newChat.createdAt,
        updatedAt: newChat.updatedAt,
      }
    })
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message });
  }
}
