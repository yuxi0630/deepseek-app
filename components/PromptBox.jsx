import { assets } from '@/assets/assets'
import { useAppContext } from '@/context/AppContext';
import axios from 'axios';
import Image from 'next/image'
import React, { useState } from 'react'
import toast from 'react-hot-toast';


const PromptBox = ({ isLoading, setIsLoading }) => {
  const [prompt, setPrompt] = useState('');
  const { user, chats, setChats, selectedChat, setSelectedChat, fetchUsersChats, isCreatingChat, selectedChatIdRef } = useAppContext();
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt(e);
    }
  }
  const sendPrompt = async (e) => {
    const promptCopy = prompt;
    const currentChatId = selectedChatIdRef.current || selectedChat?._id;
    try {
      e.preventDefault();
      if (!user) return toast.error('Login to send message');
      if (isCreatingChat) return toast.error('New chat is being prepared, please wait...');
      if (isLoading) return toast.error('Wait for the previous prompt response');
      if (!currentChatId) return toast.error('Please select a chat first');
      setIsLoading(true)
      setPrompt('')

      const userPrompt = {
        role: 'user',
        content: promptCopy,
        timestamp: Date.now(),
      }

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
        const newChatName = data.chatName; // 后端返回的自动生成标题
        const messageTokens = message.split("");
        const assistantMessage = {
          role: 'assistant',
          content: "",
          timestamp: Date.now(),
        }

        setChats((prevChats) => prevChats.map((chat) => chat._id === currentChatId ?
          { ...chat, name: newChatName || chat.name, messages: [...chat.messages, { ...assistantMessage }] } : chat))

        setSelectedChat((prev) => {
          if (!prev || prev._id !== currentChatId) return prev;
          return {
            ...prev,
            name: newChatName || prev.name,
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
              return { ...chat, name: newChatName || chat.name, messages: newMessages };
            }))

            setSelectedChat((prev) => {
              if (!prev || prev._id !== currentChatId) return prev;
              const newMessages = [...prev.messages];
              newMessages[newMessages.length - 1] = updatedMsg;
              return { ...prev, name: newChatName || prev.name, messages: newMessages }
            })

            // 流式结束后关闭 loading，并刷新侧边栏 chats 列表让新标题生效
            if (isLast) {
              setIsLoading(false);
              // 如果检测到后端更新了 chatName，刷新一次列表（保证侧边栏排序+name正确）
              if (newChatName) {
                fetchUsersChats();
              }
            }
          }, i * 15)
        }
        return;
      } else {
        toast.error(data.message);
        setPrompt(promptCopy);
      }
    } catch (error) {
      toast.error(error.message);
      setPrompt(promptCopy);
    } finally {
      setIsLoading((prev) => prev ? false : prev);
    }
  }

  return (
    <form onSubmit={sendPrompt}
      className={`w-full ${selectedChat?.messages.length > 0 ? "max-w-3xl" : "max-w-2xl"} bg-[#404045] p-4 rounded-3xl mt-4 transition-all ${isCreatingChat ? 'opacity-60 pointer-events-none' : ''}`}>
      <textarea
        onKeyDown={handleKeyDown}
        className='outline-none w-full resize-none overflow-hidden break-words bg-transparent'
        rows={2}
        placeholder={isCreatingChat ? 'Creating new chat...' : 'Message Deepseek'}
        required
        disabled={isCreatingChat}
        onChange={(e) => setPrompt(e.target.value)}
        value={prompt}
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