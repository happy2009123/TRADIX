import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Hash,
  Heart,
  MessageCircle,
  Search,
  Send,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { formatPrice } from '../data/instruments';
import { Timeframe } from '../types/market';
import { loadFromStorage, saveToStorage } from '../utils/storage';

type ChatChannelId = 'general' | 'price-action' | 'crypto' | 'equities' | 'ideas';

interface SharedChartCard {
  symbol: string;
  timeframe: Timeframe;
  price: number;
  changePercent: number;
  precision: number;
}

interface ChatMessage {
  id: string;
  channelId: ChatChannelId;
  author: string;
  body: string;
  createdAt: number;
  own?: boolean;
  likes?: number;
  likedByMe?: boolean;
  card?: SharedChartCard;
}

interface ChatChannel {
  id: ChatChannelId;
  label: string;
  topic: string;
}

interface MobileChatPanelProps {
  activeSymbol: string;
  activeTimeframe: Timeframe;
  activePrice: number;
  activeChangePercent: number;
  precision: number;
  userName?: string;
  onBack?: () => void;
  onOpenSymbol?: (symbol: string) => void;
}

const CHAT_STORAGE_KEY = 'mobileChatMessages_v1';
const STORAGE_EVENT_KEY = `meridian_chart_v1_${CHAT_STORAGE_KEY}`;
const CHAT_BROADCAST_CHANNEL = 'gochart-mobile-chat-v1';

const CHANNELS: ChatChannel[] = [
  { id: 'general', label: 'General', topic: 'Market pulse & macro talk' },
  { id: 'price-action', label: 'Price Action', topic: 'Levels, structure & setups' },
  { id: 'crypto', label: 'Crypto', topic: 'BTC, ETH, majors & perps' },
  { id: 'equities', label: 'Equities', topic: 'Stocks, indices & earnings' },
  { id: 'ideas', label: 'Trade Ideas', topic: 'Share charts and trade plans' },
];

const AVATAR_COLORS = [
  '#c2410c',
  '#0b8a4b',
  '#b45309',
  '#9a3412',
  '#be123c',
  '#57534e',
  '#ea580c',
  '#15803d',
];

function authorColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] || 'T').slice(0, 2).toUpperCase();
}

function relativeTime(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1d' : `${days}d`;
}

function createSeedMessages(): ChatMessage[] {
  const now = Date.now();
  const ago = (minutes: number) => now - minutes * 60000;
  return [
    {
      id: 'seed-general-1',
      channelId: 'general',
      author: 'Maya K.',
      body: 'Morning everyone. Watching the opening range and keeping an eye on volume today.',
      createdAt: ago(48),
      likes: 4,
    },
    {
      id: 'seed-general-2',
      channelId: 'general',
      author: 'Dev R.',
      body: 'Macro calendar is light this morning, so I am focusing on intraday structure.',
      createdAt: ago(36),
      likes: 2,
    },
    {
      id: 'seed-general-3',
      channelId: 'general',
      author: 'Ari S.',
      body: 'Reminder: share your chart symbol and timeframe when posting a setup so others can follow along.',
      createdAt: ago(18),
      likes: 6,
    },
    {
      id: 'seed-pa-1',
      channelId: 'price-action',
      author: 'Lena M.',
      body: 'Higher lows are still holding on the 15m. Watching for a clean retest before adding risk.',
      createdAt: ago(52),
      likes: 5,
    },
    {
      id: 'seed-pa-2',
      channelId: 'price-action',
      author: 'Theo B.',
      body: 'The prior day high is the level to watch. A break and hold would open the range extension.',
      createdAt: ago(27),
      likes: 3,
    },
    {
      id: 'seed-crypto-1',
      channelId: 'crypto',
      author: 'Nina P.',
      body: 'BTC is compressing near the session VWAP. I prefer waiting for expansion over guessing direction.',
      createdAt: ago(44),
      likes: 7,
    },
    {
      id: 'seed-crypto-2',
      channelId: 'crypto',
      author: 'Samir A.',
      body: 'Funding looks balanced today. Perp basis is calm compared with last week.',
      createdAt: ago(15),
      likes: 2,
    },
    {
      id: 'seed-equities-1',
      channelId: 'equities',
      author: 'Clara J.',
      body: 'Large caps are mixed but breadth is improving. Watching the index trendline closely.',
      createdAt: ago(40),
      likes: 3,
    },
    {
      id: 'seed-equities-2',
      channelId: 'equities',
      author: 'Ben T.',
      body: 'Keeping position sizes small ahead of the afternoon data release.',
      createdAt: ago(21),
      likes: 1,
    },
    {
      id: 'seed-ideas-1',
      channelId: 'ideas',
      author: 'Maya K.',
      body: 'Use the share chart button below to post your current symbol and setup into the room.',
      createdAt: ago(33),
      likes: 4,
    },
  ];
}

function mergeMessages(prev: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const map = new Map<string, ChatMessage>();
  prev.forEach((msg) => map.set(msg.id, msg));
  incoming.forEach((msg) => {
    if (msg && typeof msg.id === 'string') map.set(msg.id, msg);
  });
  return Array.from(map.values()).sort((a, b) => a.createdAt - b.createdAt);
}

export const MobileChatPanel: React.FC<MobileChatPanelProps> = ({
  activeSymbol,
  activeTimeframe,
  activePrice,
  activeChangePercent,
  precision,
  userName = 'Guest Trader',
  onBack,
  onOpenSymbol,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const stored = loadFromStorage<ChatMessage[]>(CHAT_STORAGE_KEY, []);
    if (Array.isArray(stored) && stored.length > 0) return stored;
    const seeded = createSeedMessages();
    saveToStorage(CHAT_STORAGE_KEY, seeded);
    return seeded;
  });
  const [activeChannel, setActiveChannel] = useState<ChatChannelId>('general');
  const [draft, setDraft] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [justShared, setJustShared] = useState(false);
  const listEndRef = useRef<HTMLDivElement | null>(null);
  const broadcastRef = useRef<BroadcastChannel | null>(null);
  const latestMessagesRef = useRef<ChatMessage[]>(messages);

  useEffect(() => {
    latestMessagesRef.current = messages;
    saveToStorage(CHAT_STORAGE_KEY, messages);
    try {
      broadcastRef.current?.postMessage({ type: 'chat-sync', messages });
    } catch {
      // ignore broadcast errors
    }
  }, [messages]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let channel: BroadcastChannel | null = null;
    if ('BroadcastChannel' in window) {
      try {
        channel = new BroadcastChannel(CHAT_BROADCAST_CHANNEL);
        broadcastRef.current = channel;
        channel.onmessage = (event) => {
          if (event.data?.type === 'chat-sync' && Array.isArray(event.data.messages)) {
            setMessages((prev) => mergeMessages(prev, event.data.messages as ChatMessage[]));
          }
        };
      } catch {
        channel = null;
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_EVENT_KEY || !event.newValue) return;
      try {
        const parsed = JSON.parse(event.newValue) as ChatMessage[];
        if (Array.isArray(parsed)) {
          setMessages((prev) => mergeMessages(prev, parsed));
        }
      } catch {
        // ignore malformed cross-tab payloads
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      if (channel) {
        channel.close();
        broadcastRef.current = null;
      }
    };
  }, []);

  const commitMessages = useCallback(
    (updater: (prev: ChatMessage[]) => ChatMessage[]) => {
      setMessages(updater);
    },
    []
  );

  const channel = CHANNELS.find((c) => c.id === activeChannel) || CHANNELS[0];

  const visibleMessages = useMemo(() => {
    const q = query.trim().toLowerCase();
    return messages
      .filter((msg) => msg.channelId === activeChannel)
      .filter((msg) => {
        if (!q) return true;
        return (
          msg.body.toLowerCase().includes(q) ||
          msg.author.toLowerCase().includes(q) ||
          (msg.card ? msg.card.symbol.toLowerCase().includes(q) : false)
        );
      })
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [messages, activeChannel, query]);

  useEffect(() => {
    if (query.trim()) return;
    listEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [activeChannel, visibleMessages.length, query]);

  const sendMessage = useCallback(
    (body: string, card?: SharedChartCard) => {
      const text = body.trim();
      if (!text && !card) return;
      const nextMessage: ChatMessage = {
        id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        channelId: activeChannel,
        author: userName.trim() || 'Guest Trader',
        body: text || `Shared ${card?.symbol || activeSymbol} chart`,
        createdAt: Date.now(),
        own: true,
        likes: 0,
        card,
      };
      commitMessages((prev) => [...prev, nextMessage]);
      setDraft('');
    },
    [activeChannel, activeSymbol, commitMessages, userName]
  );

  const handleShareChart = useCallback(() => {
    if (!Number.isFinite(activePrice) || activePrice <= 0) return;
    sendMessage(`Sharing my ${activeSymbol} · ${activeTimeframe} chart setup`, {
      symbol: activeSymbol,
      timeframe: activeTimeframe,
      price: activePrice,
      changePercent: activeChangePercent,
      precision,
    });
    setJustShared(true);
    window.setTimeout(() => setJustShared(false), 1400);
  }, [activeChangePercent, activePrice, activeSymbol, activeTimeframe, precision, sendMessage]);

  const toggleLike = (id: string) => {
    commitMessages((prev) =>
      prev.map((msg) => {
        if (msg.id !== id) return msg;
        const liked = Boolean(msg.likedByMe);
        return {
          ...msg,
          likedByMe: !liked,
          likes: Math.max(0, (msg.likes || 0) + (liked ? -1 : 1)),
        };
      })
    );
  };

  const deleteMessage = (id: string) => {
    commitMessages((prev) => prev.filter((msg) => msg.id !== id));
  };

  return (
    <section
      className="flex-1 min-h-0 flex flex-col overflow-hidden"
      aria-label="Trader chat"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* Header */}
      <div
        className="shrink-0 px-3 py-2.5 border-b flex items-center gap-2"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
      >
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="meridian-pressable h-9 pl-2 pr-3 rounded-full border flex items-center gap-1.5 shrink-0"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
              boxShadow: 'var(--shadow-bar)',
            }}
            aria-label="Back to chart"
            title="Back to chart"
          >
            <ArrowLeft className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <span className="text-[12px] font-semibold leading-none">Chart</span>
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <MessageCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-sm font-bold tracking-tight truncate">Trader Chat</h2>
            <span
              className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--bullish-soft)', color: 'var(--bullish)' }}
            >
              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--bullish)' }} />
              Local room
            </span>
          </div>
          <div className="text-[10px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
            <Users className="w-3 h-3 inline mr-1" />
            248 traders online · {channel.topic}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setSearchOpen((v) => !v);
            if (searchOpen) setQuery('');
          }}
          className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 hover:bg-[var(--bg-surface-hover)] transition-colors"
          style={{ color: searchOpen ? 'var(--accent-primary)' : 'var(--text-secondary)' }}
          aria-label={searchOpen ? 'Close chat search' : 'Search chat messages'}
          aria-pressed={searchOpen}
          title="Search messages"
        >
          {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
        </button>
      </div>

      {/* Channel chips */}
      <div
        className="shrink-0 flex items-center gap-1.5 px-3 py-2 overflow-x-auto no-scrollbar border-b"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
        role="tablist"
        aria-label="Chat channels"
      >
        {CHANNELS.map((c) => {
          const active = c.id === activeChannel;
          const count = messages.filter((m) => m.channelId === c.id).length;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveChannel(c.id);
                setQuery('');
              }}
              className="meridian-pressable h-8 px-2.5 rounded-full border text-[11px] font-semibold flex items-center gap-1 shrink-0"
              style={{
                backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-panel)',
                borderColor: active ? 'transparent' : 'var(--border-color)',
                color: active ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              <Hash className="w-3 h-3 opacity-75" />
              <span>{c.label}</span>
              <span
                className="text-[9px] font-mono-tabular px-1 rounded-full"
                style={{
                  backgroundColor: active ? 'rgba(255,255,255,0.2)' : 'var(--bg-surface)',
                  color: active ? '#ffffff' : 'var(--text-muted)',
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {searchOpen && (
        <div
          className="shrink-0 px-3 py-2 border-b"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
        >
          <div
            className="flex items-center gap-2 h-10 px-3 rounded-xl border focus-within:border-[var(--accent-primary)]"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          >
            <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search #${channel.label.toLowerCase()}...`}
              className="w-full bg-transparent text-base sm:text-xs focus:outline-none"
              style={{ color: 'var(--text-primary)' }}
              aria-label="Search messages in current channel"
              autoFocus
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="w-7 h-7 flex items-center justify-center shrink-0"
                style={{ color: 'var(--text-muted)' }}
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Messages */}
      <div
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 flex flex-col gap-3"
        style={{ WebkitOverflowScrolling: 'touch' }}
        role="log"
        aria-live="polite"
        aria-label={`${channel.label} chat messages`}
      >
        {visibleMessages.length === 0 ? (
          <div
            className="m-auto my-8 rounded-2xl border border-dashed px-4 py-6 text-center text-[11px] leading-relaxed max-w-[260px]"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
          >
            <MessageCircle className="w-6 h-6 mx-auto mb-2 opacity-60" />
            {query.trim()
              ? `No messages match "${query.trim()}" in #${channel.label.toLowerCase()}.`
              : `No messages in #${channel.label.toLowerCase()} yet. Start the conversation below.`}
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const own = Boolean(msg.own);
            return (
              <article
                key={msg.id}
                className="flex items-start gap-2.5"
                aria-label={`Message from ${msg.author}`}
              >
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 mt-0.5"
                  style={{ backgroundColor: authorColor(msg.author) }}
                  aria-hidden="true"
                >
                  {initialsFor(msg.author)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-semibold truncate max-w-[140px]">
                      {msg.author}
                    </span>
                    {own && (
                      <span
                        className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                      >
                        You
                      </span>
                    )}
                    <span className="text-[9.5px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                      {relativeTime(msg.createdAt)}
                    </span>
                    {own && (
                      <button
                        type="button"
                        onClick={() => deleteMessage(msg.id)}
                        className="ml-auto w-7 h-7 rounded-lg flex items-center justify-center shrink-0 hover:bg-[var(--bg-surface-hover)]"
                        style={{ color: 'var(--text-muted)' }}
                        aria-label="Delete message"
                        title="Delete message"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div
                    className="mt-1 rounded-2xl rounded-tl-md border px-3 py-2 text-[12.5px] leading-relaxed break-words"
                    style={{
                      backgroundColor: own ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      borderColor: own ? 'var(--accent-primary)' : 'var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <p className="whitespace-pre-wrap m-0">{msg.body}</p>
                    {msg.card && (
                      <div
                        className="mt-2 rounded-xl border p-2.5 flex items-center justify-between gap-2"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-color)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold font-mono-tabular">
                              {msg.card.symbol}
                            </span>
                            <span
                              className="text-[9px] font-mono-tabular px-1.5 py-0.5 rounded-full"
                              style={{
                                backgroundColor: 'var(--bg-panel)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {msg.card.timeframe}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] font-mono-tabular flex items-center gap-1.5 flex-wrap">
                            <span>{formatPrice(msg.card.price, msg.card.precision)}</span>
                            <span
                              className="font-semibold"
                              style={{
                                color:
                                  msg.card.changePercent >= 0
                                    ? 'var(--bullish)'
                                    : 'var(--bearish)',
                              }}
                            >
                              {msg.card.changePercent >= 0 ? '+' : ''}
                              {msg.card.changePercent.toFixed(2)}%
                            </span>
                          </div>
                        </div>
                        {onOpenSymbol && (
                          <button
                            type="button"
                            onClick={() => onOpenSymbol(msg.card!.symbol)}
                            className="meridian-btn-primary h-8 px-2.5 rounded-lg text-[10px] font-semibold shrink-0 flex items-center gap-1"
                          >
                            View chart
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-1.5">
                    <button
                      type="button"
                      onClick={() => toggleLike(msg.id)}
                      className="h-7 px-2 rounded-full border flex items-center gap-1 text-[10px] font-semibold transition-colors"
                      style={{
                        borderColor: msg.likedByMe ? 'var(--bearish)' : 'var(--border-color)',
                        backgroundColor: msg.likedByMe ? 'var(--bearish-soft)' : 'transparent',
                        color: msg.likedByMe ? 'var(--bearish)' : 'var(--text-muted)',
                      }}
                      aria-label={msg.likedByMe ? 'Remove like' : 'Like message'}
                      aria-pressed={Boolean(msg.likedByMe)}
                    >
                      <Heart className="w-3 h-3" fill={msg.likedByMe ? 'currentColor' : 'none'} />
                      <span className="font-mono-tabular">{msg.likes || 0}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Composer */}
      <div
        className="shrink-0 border-t px-3 pt-2 pb-2.5 flex flex-col gap-2"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleShareChart}
            disabled={!Number.isFinite(activePrice) || activePrice <= 0}
            className="meridian-pressable h-8 px-2.5 rounded-full border text-[10.5px] font-semibold flex items-center gap-1.5 disabled:opacity-40"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: justShared ? 'var(--bullish)' : 'var(--border-color)',
              color: justShared ? 'var(--bullish)' : 'var(--accent-primary)',
            }}
            title={`Share ${activeSymbol} ${activeTimeframe} chart into chat`}
          >
            {justShared ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            {justShared ? 'Chart shared' : `Share ${activeSymbol} chart`}
          </button>
          <span className="text-[9.5px] font-mono-tabular truncate" style={{ color: 'var(--text-muted)' }}>
            Saved on this device
          </span>
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(draft);
          }}
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Message #${channel.label.toLowerCase()}`}
            aria-label={`Message ${channel.label} channel`}
            enterKeyHint="send"
            className="flex-1 min-w-0 h-11 px-3.5 rounded-2xl border text-base sm:text-sm focus:outline-none focus:border-[var(--accent-primary)]"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="meridian-btn-primary w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 disabled:opacity-40"
            aria-label="Send message"
            title="Send message"
          >
            <Send className="w-4.5 h-4.5" />
          </button>
        </form>
      </div>
    </section>
  );
};
