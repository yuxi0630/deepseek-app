import { assets } from '@/assets/assets'
import { useAppContext } from '@/context/AppContext';
import axios from 'axios';
import Image from 'next/image'
import React, { useState } from 'react'
import toast from 'react-hot-toast';


const PromptBox = ({ isLoading, setIsLoading }) => {
  const [prompt, setPrompt] = useState('');
  const { user, chats, setChats, selectedChat, setSelectedChat } = useAppContext();
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt(e);
    }
  }
  const sendPrompt = async (e) => {
    const promptCopy = prompt;
    // 缓存当前 chatId，避免发送过程中切换对话导致消息写到错误的 chat
    const currentChatId = selectedChat?._id;
    try {
      e.preventDefault();
      if (!user) return toast.error('Login to send message');
      if (isLoading) return toast.error('Wait for the previous prompt response');
      if (!currentChatId) return toast.error('Please select a chat first');
      setIsLoading(true)
      setPrompt('')

      const userPrompt = {
        role: 'user',
        content: promptCopy,
        timestamp: Date.now(),
      }

      // 同时更新 chats 和 selectedChat，保持数据一致
      setChats((prevChats) => prevChats.map((chat) => chat._id === currentChatId ? {
        ...chat,
        messages: [...chat.messages, userPrompt]
      } : chat
      ))

      setSelectedChat((prev) => {
        if (!prev || prev._id !== currentChatId) return prev;
        return {
          ...prev,
          messages: [...(prev.messages ?? []), userPrompt]
        }
      })

      const { data } = await axios.post('/api/chat/ai', {
        chatId: currentChatId,
        prompt: promptCopy
      })

      if (data.success) {
        const message = data.data.content;
        const messageTokens = message.split("");
        const assistantMessage = {
          role: 'assistant',
          content: "",
          timestamp: Date.now(),
        }

        // 先往 chats 和 selectedChat 中添加空的 AI 消息占位
        setChats((prevChats) => prevChats.map((chat) => chat._id === currentChatId ?
          { ...chat, messages: [...chat.messages, { ...assistantMessage }] } : chat))

        setSelectedChat((prev) => {
          if (!prev || prev._id !== currentChatId) return prev;
          return {
            ...prev,
            messages: [...(prev.messages ?? []), { ...assistantMessage }],
          }
        })

        // 流式输出，同时同步更新 chats 和 selectedChat
        for (let i = 0; i < messageTokens.length; i++) {
          const currentContent = messageTokens.slice(0, i + 1).join("");
          const isLast = i === messageTokens.length - 1;

          setTimeout(() => {
            const updatedMsg = { ...assistantMessage, content: currentContent };

            setChats((prevChats) => prevChats.map((chat) => {
              if (chat._id !== currentChatId) return chat;
              const newMessages = [...chat.messages];
              newMessages[newMessages.length - 1] = updatedMsg;
              return { ...chat, messages: newMessages };
            }))

            setSelectedChat((prev) => {
              if (!prev || prev._id !== currentChatId) return prev;
              const newMessages = [...prev.messages];
              newMessages[newMessages.length - 1] = updatedMsg;
              return { ...prev, messages: newMessages }
            })

            // 流式结束后关闭 loading
            if (isLast) {
              setIsLoading(false);
            }
          }, i * 15)
        }
        return; // 提前 return，避免 finally 中提前关闭 loading
      } else {
        toast.error(data.message);
        setPrompt(promptCopy);
      }
    } catch (error) {
      toast.error(error.message);
      setPrompt(promptCopy);
    } finally {
      // 仅在失败或非流式场景下关闭 loading
      setIsLoading((prev) => prev ? false : prev);
    }
  }

  return (
    <form onSubmit={sendPrompt}
      className={`w-full ${selectedChat?.messages.length > 0 ? "max-w-3xl" : "max-w-2xl"} bg-[#404045] p-4 rounded-3xl mt-4 transition-all`}>
      <textarea
        onKeyDown={handleKeyDown}
        className='outline-none w-full resize-none overflow-hidden break-words bg-transparent'
        rows={2}
        placeholder='Message Deepseek' required
        onChange={(e) => setPrompt(e.target.value)} value={prompt}
      />
      <div className='flex items-center justify-between text-sm'>
        <div className='flex items-center gap-2'>
          <p className="flex items-center gap-2 text-xs border border-gray-300/40 px-2 py-1 rounded-full cursor-pointer hover:bg-gray-500/20 transition">
            <Image src={assets.deepthink_icon} alt="" className="h-5" />
            DeepThink (R1)
          </p>
          <p className="flex items-center gap-2 text-xs border border-gray-300/40 px-2 py-1 rounded-full cursor-pointer hover:bg-gray-500/20 transition">
            <Image src={assets.search_icon} alt="" className="h-5" />
            Search
          </p>
        </div>
        <div className='flex items-center gap-2'>
          <Image src={assets.pin_icon} alt="" className="w-4 cursor-pointer" />
          <button className={`${prompt ? "bg-primary" : "bg-[#71717a]"} rounded-full p-2 cursor-pointer`}>
            <Image src={prompt ? assets.arrow_icon : assets.arrow_icon_dull} alt="" className="w-4 cursor-pointer aspect-square" />
          </button>
        </div>
      </div>
    </form>
  )
}

export default PromptBox