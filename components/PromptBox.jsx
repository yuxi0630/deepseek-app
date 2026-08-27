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
      e?.preventDefault?.();
      if (!user) return toast.error('Login to send message');
      if (isCreatingChat) return toast.error('New chat is being prepared, please wait...');
      if (isLoading) return toast.error('Wait for the previous prompt response');
      if (!currentChatId) return toast.error('Please select a chat first');

      setIsLoading(true);
      setPrompt('');

      // ===== 1) 先插入用户消息（乐观更新）=====
      const userPrompt = { role: 'user', content: promptCopy, timestamp: Date.now() };
      setChats((prevChats) => prevChats.map((chat) =>
        chat._id === currentChatId ? { ...chat, messages: [...chat.messages, userPrompt] } : chat
      ));
      setSelectedChat((prev) => {
        if (!prev || prev._id !== currentChatId) return prev;
        return { ...prev, messages: [...(prev.messages ?? []), userPrompt] };
      });

      // ===== 2) 插入 assistant 占位消息，用临时 __id 精准定位后续更新 =====
      const placeholderId = `assistant-${Date.now()}`;
      const assistantPlaceholder = {
        role: 'assistant',
        content: '',
        timestamp: Date.now(),
        __id: placeholderId,
      };
      setChats((prevChats) => prevChats.map((chat) =>
        chat._id === currentChatId ? { ...chat, messages: [...chat.messages, assistantPlaceholder] } : chat
      ));
      setSelectedChat((prev) => {
        if (!prev || prev._id !== currentChatId) return prev;
        return { ...prev, messages: [...(prev.messages ?? []), assistantPlaceholder] };
      });

      // ===== 3) 发起 SSE 流式 fetch 请求 =====
      const resp = await fetch('/api/chat/ai', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: currentChatId, prompt: promptCopy }),
      });

      if (!resp.ok) {
        // 非 2xx：尝试解析后端返回的 JSON 报错信息
        let msg = `HTTP ${resp.status}`;
        try {
          const errData = await resp.json();
          msg = errData.message || errData.error || msg;
        } catch (_) { /* ignore */ }
        throw new Error(msg);
      }

      const contentType = resp.headers.get('content-type') ?? '';
      if (!contentType.includes('text/event-stream')) {
        // 后端意外返回非 SSE，兜底解析
        const errData = await resp.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || '流式请求失败');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let accContent = '';
      let finalChatName = null;
      let gotError = null;

      // ===== 4) 循环读取字节流，解析 SSE 事件帧 =====
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) !== -1) {
          const rawEvent = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);

          const dataLines = rawEvent
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim());

          for (const line of dataLines) {
            if (!line) continue;
            try {
              const payload = JSON.parse(line);

              if (payload.error) {
                gotError = payload.error;
                continue;
              }
              if (payload.delta) {
                accContent += payload.delta;
                // 用 placeholderId 精准更新那条占位消息的 content
                setChats((prevChats) => prevChats.map((chat) => {
                  if (chat._id !== currentChatId) return chat;
                  const newMsgs = chat.messages.map((m) =>
                    m.__id === placeholderId ? { ...m, content: accContent } : m
                  );
                  return { ...chat, messages: newMsgs };
                }));
                setSelectedChat((prev) => {
                  if (!prev || prev._id !== currentChatId) return prev;
                  const newMsgs = prev.messages.map((m) =>
                    m.__id === placeholderId ? { ...m, content: accContent } : m
                  );
                  return { ...prev, messages: newMsgs };
                });
              }
              if (payload.done && payload.chatName) {
                finalChatName = payload.chatName;
              }
            } catch (parseErr) {
              console.warn('[SSE] payload parse fail:', line, parseErr);
            }
          }
        }
      }

      // ===== 5) 流结束：清理临时 __id 字段、如果有新标题则同步并刷新列表 =====
      const stripTempId = (m) => {
        const { __id, ...rest } = m;
        return rest;
      };
      if (finalChatName) {
        setChats((prevChats) => prevChats.map((chat) =>
          chat._id !== currentChatId ? chat : {
            ...chat,
            name: finalChatName,
            messages: chat.messages.map(stripTempId),
          }
        ));
        setSelectedChat((prev) => {
          if (!prev || prev._id !== currentChatId) return prev;
          return {
            ...prev,
            name: finalChatName,
            messages: prev.messages.map(stripTempId),
          };
        });

      } else {
        // 没有标题变更也需要把 __id 清掉
        setChats((prevChats) => prevChats.map((chat) =>
          chat._id !== currentChatId ? chat : {
            ...chat,
            messages: chat.messages.map(stripTempId),
          }
        ));
        setSelectedChat((prev) => {
          if (!prev || prev._id !== currentChatId) return prev;
          return { ...prev, messages: prev.messages.map(stripTempId) };
        });
      }

      if (gotError) throw new Error(gotError);
    } catch (error) {
      toast.error(error.message || String(error));
      setPrompt(promptCopy);
      // 出错清理掉空的 assistant 占位消息
      if (currentChatId) {
        setChats((prevChats) => prevChats.map((chat) =>
          chat._id !== currentChatId ? chat : {
            ...chat,
            messages: chat.messages.filter((m) => !m.__id),
          }
        ));
        setSelectedChat((prev) => {
          if (!prev || prev._id !== currentChatId) return prev;
          return { ...prev, messages: prev.messages.filter((m) => !m.__id) };
        });
      }
    } finally {
      setIsLoading(false);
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