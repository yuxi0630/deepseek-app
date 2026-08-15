"use client";
import { useAuth, useUser } from '@clerk/nextjs';
import axios from 'axios';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

export const AppContext = createContext();

export const useAppContext = () => {
  return useContext(AppContext);
}

export const AppContextProvider = ({ children }) => {
  const { user } = useUser()
  const { getToken } = useAuth()
  const [chats, setChats] = useState([]);
  const [selectedChat, setSelectedChat] = useState(null);
  const [isCreatingChat, setIsCreatingChat] = useState(false);
  // ✅ 同步 ref：setState 是异步的，但 ref 更新是同步的
  const selectedChatIdRef = useRef(null);

  // 每次 selectedChat 变化，同步更新 ref
  useEffect(() => {
    selectedChatIdRef.current = selectedChat?._id ?? null;
  }, [selectedChat]);

  const createNewChat = async () => {
    try {
      if (!user) return null;
      if (isCreatingChat) return; // 锁：重复点击/快速点击直接忽略
      setIsCreatingChat(true);

      const token = await getToken();
      const { data } = await axios.post('/api/chat/create', {}, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      if (data.success && data.chat) {
        // ✅ ref 立即同步写入（比 setState 快一个渲染周期）
        selectedChatIdRef.current = data.chat._id;
        // 同步 state
        setSelectedChat(data.chat);
        setChats((prev) => [data.chat, ...prev]);
        // 再刷新完整列表（同步排序/状态）
        await fetchUsersChats();
      }
    } catch (error) {
      toast.error(error.message)
    } finally {
      // 释放锁
      setIsCreatingChat(false);
    }
  }
  const fetchUsersChats = async () => {
    try {
      const token = await getToken();
      const { data } = await axios.get('/api/chat/get', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })
      if (data.success) {
        console.log(data.data);
        const list = [...data.data];
        list.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        setChats(list)

        if (data.data.length === 0) {
          await createNewChat();
          return await fetchUsersChats();
        } else {
          // 只有当用户没选中任何对话时，才默认选中第一个
          // 如果用户正在操作某个对话，不要强行切走（避免选中状态被刷新覆盖）
          setSelectedChat((prev) => {
            let next;
            if (prev) {
              const stillExists = list.find(c => c._id === prev._id);
              next = stillExists || list[0];
            } else {
              next = list[0];
            }
            // ✅ 同步更新 ref
            selectedChatIdRef.current = next?._id ?? null;
            return next;
          });
          console.log(list[0]);
        }
      } else {
        toast.error(data.message)
      }
    } catch (error) {
      toast.error(error.message)
    }
  }
  useEffect(() => {
    if (user) {
      fetchUsersChats();
    }
  }, [user])

  const value = {
    user,
    chats,
    setChats,
    selectedChat,
    setSelectedChat,
    selectedChatIdRef,
    isCreatingChat,
    fetchUsersChats,
    createNewChat
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}
