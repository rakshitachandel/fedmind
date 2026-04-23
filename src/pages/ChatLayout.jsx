import { useEffect, useState, useCallback } from 'react';
import { Outlet, useNavigate, useParams } from 'react-router';
import { MessageCirclePlus, MessageCircle, Brain, Trash2 } from 'lucide-react';
import { createChat, getChats } from '../client/api';

const card = { background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' };
const dim  = { background: 'rgba(255,255,255,0.10)', border: '1px solid rgba(255,255,255,0.18)' };

function toLocal(dateStr) {
  if (!dateStr) return null;
  const iso = dateStr.endsWith('Z') || dateStr.includes('+') ? dateStr : dateStr + 'Z';
  return new Date(iso);
}

function timeAgo(dateStr) {
  const date = toLocal(dateStr);
  if (!date) return '';
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60)    return 'just now';
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function ChatLayout() {
  const { chatId } = useParams();
  const navigate   = useNavigate();
  const [chats,   setChats]   = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getChats();
      setChats(data.items || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleNewChat = async () => {
    const data = await createChat({ title: 'New Chat' });
    await load();
    navigate(`/chats/${data.chat.id}`);
  };

  return (
    
    <div
      className="fixed inset-x-0 bottom-0 flex gap-4 p-4 text-white"
      style={{ top: '56px' }}
    >
      {}
      <aside
        className="hidden w-68 shrink-0 flex-col overflow-hidden rounded-2xl lg:flex"
        style={card}
      >
        {}
        <div className="flex items-center gap-2 px-4 py-4" style={{ borderBottom: '1px solid rgba(255,255,255,0.15)' }}>
          <Brain className="h-5 w-5 text-white" />
          <span className="text-base font-black text-white">FedMind Chat</span>
        </div>

        {}
        <div className="px-3 pt-3">
          <button
            onClick={handleNewChat}
            className="flex w-full items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-indigo-700 shadow-md transition hover:scale-[1.02]"
          >
            <MessageCirclePlus className="h-4 w-4" />
            New chat
          </button>
        </div>

        {}
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {loading && (
            <div className="space-y-1.5 pt-1">
              {[1,2,3].map(i => (
                <div key={i} className="h-14 animate-pulse rounded-xl" style={dim} />
              ))}
            </div>
          )}
          {!loading && chats.length === 0 && (
            <p className="px-2 py-3 text-sm text-white/60">No chats yet. Start one above.</p>
          )}
          {chats.map((chat) => {
            const active = Number(chatId) === Number(chat.id);
            return (
              <button
                key={chat.id}
                onClick={() => navigate(`/chats/${chat.id}`)}
                className={`group w-full rounded-xl px-3 py-3 text-left transition ${
                  active ? 'bg-white text-indigo-700 shadow' : 'text-white hover:bg-white/15'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <MessageCircle className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-indigo-500' : 'text-white/60'}`} />
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-sm font-semibold ${active ? 'text-indigo-700' : 'text-white'}`}>
                      {chat.title}
                    </div>
                    <div className={`mt-0.5 truncate text-xs ${active ? 'text-indigo-400' : 'text-white/50'}`}>
                      {chat.last_message?.content
                        ? chat.last_message.content.slice(0, 45) + (chat.last_message.content.length > 45 ? '…' : '')
                        : 'Start a conversation'}
                    </div>
                  </div>
                  <span className={`shrink-0 text-[10px] ${active ? 'text-indigo-400' : 'text-white/35'}`}>
                    {timeAgo(chat.updated_at)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {}
        <div className="px-4 py-3 text-xs text-white/40" style={{ borderTop: '1px solid rgba(255,255,255,0.12)' }}>
          🔒 AI-powered · Private & secure
        </div>
      </aside>

      {}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl" style={card}>
        <Outlet context={{ reloadChats: load }} />
      </main>
    </div>
  );
}
