import { assets } from '@/assets/assets'
import Image from 'next/image'
import React, { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import Prism from 'prismjs'
import toast from 'react-hot-toast'

const Message = ({ role, content }) => {
  const contentRef = useRef(null)
  const [formatReady, setFormatReady] = useState(false)

  // 防抖的 Prism 高亮，避免流式输出时频繁触发
  useEffect(() => {
    if (role === 'user') {
      setFormatReady(true)
      return
    }
    // 先标记未就绪，等内容稳定后再高亮
    setFormatReady(false)
    const timer = setTimeout(() => {
      if (contentRef.current) {
        // 只高亮当前组件内的 code，避免全局扫描
        const codeBlocks = contentRef.current.querySelectorAll('pre code')
        codeBlocks.forEach((block) => {
          Prism.highlightElement(block)
        })
      }
      setFormatReady(true)
    }, 80) // 防抖 80ms，流式输出时不会每次更新都高亮

    return () => clearTimeout(timer)
  }, [content, role])

  const copyMessage = () => {
    navigator.clipboard.writeText(content)
    toast.success('Message copied to clipboard')
  }

  return (
    <div className='flex flex-col items-center w-full max-w-3xl text-sm'>
      <div className={`flex flex-col w-full mb-8 ${role === 'user' && 'items-end'}`}>
        <div className={`group relative flex max-w-2xl py-3 rounded-xl ${role === 'user' ? 'bg-[#414158] px-5' : 'gap-3'}`}>
          <div className={`opacity-0 group-hover:opacity-100 absolute ${role === 'user' ? '-left-16 top-2.5' : 'left-9 -bottom-6'} transition-all`}>
            <div className='flex items-center gap-2 opacity-70'>
              {
                role === 'user' ? (
                  <>
                    <Image onClick={copyMessage} src={assets.copy_icon} alt="" className='w-4 cursor-pointer' />
                    <Image src={assets.pencil_icon} alt="" className='w-4.5 cursor-pointer' />
                  </>
                ) : (
                  <>
                    <Image onClick={copyMessage} src={assets.copy_icon} alt="" className='w-4.5 cursor-pointer' />
                    <Image src={assets.regenerate_icon} alt="" className='w-4 cursor-pointer' />
                    <Image src={assets.like_icon} alt="" className='w-4 cursor-pointer' />
                    <Image src={assets.dislike_icon} alt="" className='w-4 cursor-pointer' />
                  </>
                )
              }

            </div>
          </div>
          {
            role === 'user' ?
              (
                <span className='text-white/90'>{content}</span>
              )
              :
              (
                <>
                  <Image src={assets.logo_icon} alt="" className='h-9 w-9 p-1 border border-white/15 rounded-full' />
                  <div ref={contentRef} className={`space-y-4 w-full overflow-hidden ${formatReady ? '' : 'opacity-95'}`}>
                    <Markdown>{content}</Markdown>
                  </div>
                </>
              )
          }
        </div>
      </div>
    </div>
  )
}

export default Message