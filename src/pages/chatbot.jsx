import { useEffect, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import { Send, Sparkles, Loader2, Brain } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getChatMessages, sendChatStream } from '../client/api';
import { useAuthStore } from '../stores/useAuth';
import { motion, AnimatePresence } from 'framer-motion';

const QUICK_PROMPTS = [
  'I feel anxious lately…',
  'Help me relax',
  'I need motivation',
  'How can I sleep better?',
];

function Avatar({ role }) {
  if (role === 'USER') {
    return (
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white font-bold text-indigo-700 text-sm shadow">
        U
      </div>
    );
  }
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20 shadow">
      <Brain className="h-4 w-4 text-white" />
    </div>
  );
}

function Message({ msg }) {
  const isUser = msg.role === 'USER';
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
    >
      <Avatar role={msg.role} />
      <div
        className={`max-w-[72%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow ${
          isUser
            ? 'bg-white font-medium text-indigo-700'
            : 'text-white'
        }`}
        style={isUser ? {} : { background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.22)' }}
      >
        {isUser ? (
          <p>{msg.content}</p>
        ) : (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
              ul: ({ children }) => <ul className="mb-2 list-disc pl-4">{children}</ul>,
              ol: ({ children }) => <ol className="mb-2 list-decimal pl-4">{children}</ol>,
              li: ({ children }) => <li className="mb-0.5">{children}</li>,
              strong: ({ children }) => <strong className="font-bold text-white">{children}</strong>,
              code: ({ children }) => (
                <code className="rounded bg-white/10 px-1 py-0.5 font-mono text-xs text-white/90">{children}</code>
              ),
              pre: ({ children }) => (
                <pre className="my-2 overflow-x-auto rounded-xl bg-black/30 p-3 font-mono text-xs text-white/90">{children}</pre>
              ),
            }}
          >
            {msg.content}
          </ReactMarkdown>
        )}
      </div>
    </motion.div>
  );
}

function TypingDots() {
  return (
    <div className="flex gap-3">
      <Avatar role="ASSISTANT" />
      <div
        className="flex items-center gap-1.5 rounded-2xl px-4 py-3"
        style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.22)' }}
      >
        {[0, 1, 2].map((i) => (
          <motion.div
            key={i}
            className="h-2 w-2 rounded-full bg-white/70"
            animate={{ y: [0, -5, 0] }}
            transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.15 }}
          />
        ))}
      </div>
    </div>
  );
}

export default function ChatPage() {
  const { chatId }         = useParams();
  const { reloadChats }    = useOutletContext() || {};
  const { user }           = useAuthStore((s) => s);
  const navigate           = useNavigate();

  const [messages,        setMessages]        = useState([]);
  const [input,           setInput]           = useState('');
  const [loading,         setLoading]         = useState(true);
  const [activeChatId,    setActiveChatId]    = useState(chatId ? Number(chatId) : null);
  const [streamingContent,setStreamingContent]= useState('');
  const [isStreaming,     setIsStreaming]      = useState(false);

  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);

  
  useEffect(() => {
    (async () => {
      setLoading(true);
      setMessages([]);
      try {
        if (chatId) {
          const data = await getChatMessages(chatId);
          setMessages(data.items || []);
          setActiveChatId(Number(chatId));
        }
      } catch { setMessages([]); }
      finally { setLoading(false); }
    })();
  }, [chatId]);

  
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  const handleSend = async (overrideText) => {
    const text = (overrideText ?? input).trim();
    if (!text || isStreaming) return;

    setIsStreaming(true);
    setStreamingContent('');
    setInput('');
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: 'USER', content: text }]);

    try {
      let fullReply = '';
      await sendChatStream(
        { message: text, chat_id: activeChatId },
        (chunk) => { fullReply += chunk; setStreamingContent(fullReply); },
        (meta)  => {
          if (meta.chat_id && !activeChatId) {
            setActiveChatId(Number(meta.chat_id));
            navigate(`/chats/${meta.chat_id}`, { replace: true });
          }
        },
        ()      => {
          setStreamingContent('');
          setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'ASSISTANT', content: fullReply }]);
          setIsStreaming(false);
          reloadChats?.();
          inputRef.current?.focus();
        },
      );
    } catch (err) {
      setStreamingContent('');
      setIsStreaming(false);
      setMessages((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, role: 'ASSISTANT', content: `⚠️ ${err.message || 'Failed to send. Please try again.'}` },
      ]);
    }
  };

  const isEmpty = !loading && messages.length === 0 && !chatId;

  return (
    <div className="flex h-full flex-col overflow-hidden">

      {}
      <div
        className="flex shrink-0 items-center gap-3 px-6 py-3"
        style={{ borderBottom: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.08)' }}
      >
        <Sparkles className="h-4 w-4 text-white/70" />
        <div>
          <p className="text-sm font-bold text-white">FedMind Assistant</p>
          <p className="text-xs text-white/55">AI-powered · Private & secure</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${isStreaming ? 'animate-pulse bg-emerald-400' : 'bg-white/30'}`} />
          <span className="text-xs text-white/50">{isStreaming ? 'Thinking…' : 'Ready'}</span>
        </div>
      </div>

      {}
      <div className={`flex-1 overflow-y-auto px-4 py-6 md:px-8 ${isEmpty ? 'flex flex-col items-center justify-center' : ''}`}>
        {}
        {isEmpty && (
          <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/20">
              <Brain className="h-8 w-8 text-white" />
            </div>
            <div>
              <h2 className="text-2xl font-black text-white">
                Hey{user?.name ? `, ${user.name.split(' ')[0]}` : ''} 👋
              </h2>
              <p className="mt-1 text-white/65">How are you feeling today? I'm here to help.</p>
            </div>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => handleSend(p)}
                  className="rounded-xl px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/25"
                  style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.25)' }}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {}
        {loading && (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className={`flex gap-3 ${i % 2 === 0 ? 'flex-row-reverse' : ''}`}>
                <div className="h-8 w-8 animate-pulse rounded-full bg-white/20" />
                <div className="h-12 w-48 animate-pulse rounded-2xl bg-white/15" />
              </div>
            ))}
          </div>
        )}

        {}
        {!loading && (
          <div className="space-y-4">
            <AnimatePresence initial={false}>
              {messages.map((msg) => <Message key={msg.id} msg={msg} />)}
            </AnimatePresence>

            {}
            {isStreaming && streamingContent && (
              <Message
                msg={{ id: 'streaming', role: 'ASSISTANT', content: streamingContent + '▋' }}
              />
            )}

            {}
            {isStreaming && !streamingContent && <TypingDots />}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {}
      {chatId && !isStreaming && messages.length > 0 && (
        <div className="shrink-0 flex gap-2 overflow-x-auto px-4 pb-2 pt-1 md:px-8">
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p}
              onClick={() => handleSend(p)}
              className="shrink-0 rounded-full px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
              style={{ background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.2)' }}
            >
              {p}
            </button>
          ))}
        </div>
      )}

      {}
      <div
        className="shrink-0 px-4 py-4 md:px-8"
        style={{ borderTop: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)' }}
      >
        <div
          className="flex items-end gap-3 rounded-2xl px-4 py-3"
          style={{ background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.30)' }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              // auto-grow
              e.target.style.height = 'auto';
              e.target.style.height = Math.min(e.target.scrollHeight, 140) + 'px';
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
            }}
            placeholder="Message FedMind…"
            disabled={isStreaming}
            className="flex-1 resize-none bg-transparent text-sm font-medium leading-relaxed text-white outline-none placeholder:text-white/40 disabled:opacity-50"
            style={{ minHeight: '24px', maxHeight: '140px' }}
          />
          <button
            onClick={() => handleSend()}
            disabled={isStreaming || !input.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-700 shadow transition hover:scale-105 disabled:opacity-40"
          >
            {isStreaming
              ? <Loader2 className="h-4 w-4 animate-spin" />
              : <Send className="h-4 w-4" />}
          </button>
        </div>
        <p className="mt-2 text-center text-[11px] text-white/35">
          FedMind may make mistakes. Your conversations are private and stay on your device.
        </p>
      </div>
    </div>
  );
}
