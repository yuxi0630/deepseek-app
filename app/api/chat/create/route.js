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
    await Chat.create(chatData);
    return NextResponse.json({ success: true, message: "Chat created successfully" })
  } catch (error) {
    return NextResponse.json({ success: false, message: error.message });
  }
}
