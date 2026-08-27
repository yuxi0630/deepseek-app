import { assets } from '@/assets/assets'
import Image from 'next/image'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import Prism from 'prismjs'
import toast from 'react-hot-toast'

// 判断 markdown 片段里是否有「未闭合」的结构，流式输出时跳过它们，等闭合了再渲染
function getSafeRenderContent(fullContent) {
  if (!fullContent) return fullContent
  const lines = fullContent.split('\n')
  let safeEnd = lines.length
  let codeFenceOpen = false // ``` 代码块是否打开
  let tableHeaderSeen = false
  let tableDividerSeen = false

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // 代码块围栏
    if (/^\s*```/.test(line)) {
      codeFenceOpen = !codeFenceOpen
      safeEnd = i + 1
      continue
    }
    if (codeFenceOpen) {
      safeEnd = i + 1
      continue
    }
    // 表格：如果出现了表头行，但分隔行/数据行还没齐，先不渲染到表头那一行之前的表格
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (!tableHeaderSeen) {
        tableHeaderSeen = true
        safeEnd = i // 先停在表头前，等分隔线出现
        continue
      }
      if (tableHeaderSeen && !tableDividerSeen && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line)) {
        tableDividerSeen = true
        safeEnd = i + 1
        continue
      }
      if (tableDividerSeen) {
        safeEnd = i + 1
        continue
      }
    } else {
      // 非表格行：如果之前启动了表格但还没确定分隔线，把 safeEnd 回退到表头之前
      if (tableHeaderSeen && !tableDividerSeen) {
        // 回退：找表头行的前一行
        let j = i - 1
        while (j >= 0 && /^\s*\|.*\|\s*$/.test(lines[j])) j--
        safeEnd = j + 1
      }
      tableHeaderSeen = false
      tableDividerSeen = false
      safeEnd = i + 1
    }
  }
  // 如果代码块未闭合，不要截断整个输出；只是标记"格式未就绪"即可
  return lines.slice(0, safeEnd).join('\n')
}

const Message = ({ role, content }) => {
  const contentRef = useRef(null)
  const [formatReady, setFormatReady] = useState(false)

  // ✅ 流式安全内容：对未闭合的表格/代码块做保护，避免中间态乱码
  const safeContent = useMemo(() => {
    if (role === 'user') return content
    return getSafeRenderContent(content)
  }, [content, role])

  // 防抖的 Prism 高亮 + 格式就绪
  useEffect(() => {
    if (role === 'user') {
      setFormatReady(true)
      return
    }
    setFormatReady(false)
    const timer = setTimeout(() => {
      if (contentRef.current) {
        const codeBlocks = contentRef.current.querySelectorAll('pre code')
        codeBlocks.forEach((block) => {
          // 已经高亮过就跳过
          if (!block.dataset.prismHighlighted) {
            Prism.highlightElement(block)
            block.dataset.prismHighlighted = '1'
          }
        })
      }
      setFormatReady(true)
    }, 120)

    return () => clearTimeout(timer)
  }, [safeContent, role])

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
                  {/* ✅ 流式开始但第一个字还没到（占位消息 content 为空）：显示三点打字动画 */}
                  {!content && (
                    <div className="flex justify-center items-center gap-1 py-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-white/70 animate-bounce" />
                      <span className="w-1.5 h-1.5 rounded-full bg-white/70 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-white/70 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </div>
                  )}
                  {content && (
                    <div ref={contentRef} className={`space-y-4 w-full overflow-hidden markdown-body ${formatReady ? '' : 'opacity-95'}`}>
                    <Markdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        table: ({ children }) => (
                          <div className="overflow-x-auto my-3">
                            <table className="min-w-full border-collapse border border-white/15 text-sm">
                              {children}
                            </table>
                          </div>
                        ),
                        thead: ({ children }) => (
                          <thead className="bg-white/10">{children}</thead>
                        ),
                        tbody: ({ children }) => (
                          <tbody className="divide-y divide-white/10">{children}</tbody>
                        ),
                        th: ({ children }) => (
                          <th className="px-3 py-2 text-left border border-white/15 font-semibold text-white">
                            {children}
                          </th>
                        ),
                        td: ({ children }) => (
                          <td className="px-3 py-2 border border-white/15 text-white/85 align-top">
                            {children}
                          </td>
                        ),
                        tr: ({ children, ...rest }) => {
                          // 斑马纹：利用 index 做交替色，但父组件里会随机组合，所以统一用 even/odd 由父 tbody 控制
                          return <tr className="even:bg-white/[0.03] hover:bg-white/5 transition">{children}</tr>
                        },
                        ul: ({ children }) => (
                          <ul className="list-disc pl-6 space-y-1 marker:text-white/40">{children}</ul>
                        ),
                        ol: ({ children }) => (
                          <ol className="list-decimal pl-6 space-y-1 marker:text-white/60">{children}</ol>
                        ),
                        li: ({ children }) => (
                          <li className="text-white/85 leading-relaxed">{children}</li>
                        ),
                        blockquote: ({ children }) => (
                          <blockquote className="border-l-4 border-primary/60 pl-4 pr-2 py-1 my-3 bg-white/5 text-white/80 italic rounded-r-md">
                            {children}
                          </blockquote>
                        ),
                        p: ({ children }) => (
                          <p className="text-white/90 leading-7">{children}</p>
                        ),
                        h1: ({ children }) => <h1 className="text-2xl font-bold text-white mt-5 mb-3 pb-2 border-b border-white/10">{children}</h1>,
                        h2: ({ children }) => <h2 className="text-xl font-bold text-white mt-5 mb-2">{children}</h2>,
                        h3: ({ children }) => <h3 className="text-lg font-semibold text-white mt-4 mb-2">{children}</h3>,
                        h4: ({ children }) => <h4 className="text-base font-semibold text-white mt-3 mb-1">{children}</h4>,
                        a: ({ children, href }) => (
                          <a href={href} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                            {children}
                          </a>
                        ),
                        hr: () => <hr className="my-5 border-white/15" />,
                        strong: ({ children }) => <strong className="text-white font-semibold">{children}</strong>,
                        em: ({ children }) => <em className="text-white/85 italic">{children}</em>,
                        // 删除线（GFM）
                        del: ({ children }) => <del className="text-white/50 line-through">{children}</del>,
                        img: ({ src, alt }) => (
                          <img src={src} alt={alt || ''} className="rounded-lg max-w-full my-3 border border-white/10" />
                        ),
                      }}
                    >
                      {safeContent}
                    </Markdown>
                  </div>
                  )}
                </>
              )
          }
        </div>
      </div>
    </div>
  )
}

export default Message