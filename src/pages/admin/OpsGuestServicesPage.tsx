import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RefreshCw, Send } from 'lucide-react';
import { adminApi, getAdminToken, type OpsConversation } from '@/services/api/admin.api';
import { PageHead } from '@/components/common/PageHead';
import { formatDateTimeDdMmYyyy } from '@/utils/date';

type ConversationMessage = Awaited<ReturnType<typeof adminApi.getMessages>>['messages'][number];

export function OpsGuestServicesPage() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<OpsConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    const res = await adminApi.getOpsConversations();
    setConversations(res.conversations);
    setSelectedId((prev) => prev ?? res.conversations[0]?.id ?? null);
  }, []);

  const loadMessages = useCallback(async (conversationId: string) => {
    setLoadingMessages(true);
    try {
      const res = await adminApi.getMessages(conversationId);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load messages.');
    } finally {
      setLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (!getAdminToken()) {
      navigate('/admin/operations', { replace: true });
      return;
    }
    let cancelled = false;
    adminApi
      .me()
      .then(async (res) => {
        const allowed = res.user.roles.some((r) => r.scope === 'operations' || r.scope === 'super');
        if (!allowed) {
          navigate('/admin/operations', { replace: true });
          return;
        }
        setCurrentUserId(res.user.id);
        try {
          await loadConversations();
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load conversations.');
        }
      })
      .catch(() => {
        if (!cancelled) navigate('/admin/operations', { replace: true });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadConversations, navigate]);

  useEffect(() => {
    if (selectedId) loadMessages(selectedId).catch(() => {});
  }, [selectedId, loadMessages]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const selectedConversation = conversations.find((c) => c.id === selectedId) ?? null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !draft.trim()) return;
    setSending(true);
    try {
      await adminApi.sendMessage(selectedId, draft.trim());
      setDraft('');
      setBanner(null);
      setError(null);
      await loadConversations();
      await loadMessages(selectedId);
    } catch (err) {
      setBanner(null);
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleRefresh = async () => {
    await loadConversations();
    if (selectedId) await loadMessages(selectedId);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-[#5B4632] sm:px-6 lg:px-8">
        <PageHead title="Guest Services — Operations" description="Guest and villa conversation threads" />
        Loading conversations…
      </div>
    );
  }

  return (
    <div className="bg-[#FAF6EE] py-10">
      <PageHead title="Guest Services — Operations" description="Guest and villa conversation threads" />
      <div className="mx-auto max-w-7xl space-y-6 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => handleRefresh().catch(() => {})}
            className="inline-flex items-center gap-2 rounded-xl border border-[#EAE0D0] bg-[#FFFFFF] px-3 py-2 text-xs font-medium uppercase tracking-wider text-[#5B4632] hover:border-[#5B4632]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        </div>

        {banner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
            {banner}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {conversations.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-[#EAE0D0] bg-[#FFFFFF] px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#241B13]">No conversations yet</p>
            <p className="mt-1 text-xs text-[#5B4632]">Villa operations channels will appear here.</p>
          </section>
        ) : (
          <div className="grid gap-4 lg:grid-cols-3">
            <section className="space-y-2 lg:col-span-1">
              {conversations.map((conversation) => {
                const active = conversation.id === selectedId;
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => setSelectedId(conversation.id)}
                    aria-current={active ? 'true' : undefined}
                    className={`w-full rounded-xl border px-4 py-3 text-left transition-colors ${
                      active
                        ? 'border-[#5B4632] bg-[#5B4632] text-[#FAF6EE]'
                        : 'border-[#EAE0D0] bg-[#FFFFFF] hover:border-[#C8792C]/60'
                    }`}
                  >
                    <span className={`block truncate text-sm font-medium ${active ? 'text-[#FAF6EE]' : 'text-[#241B13]'}`}>
                      {conversation.title}
                    </span>
                    <span className={`mt-0.5 block text-xs ${active ? 'text-[#FAF6EE]/80' : 'text-[#5B4632]'}`}>
                      {conversation.property_name || conversation.type} · {conversation.message_count} message(s)
                    </span>
                    {conversation.last_message_at && (
                      <span className={`mt-0.5 block text-[11px] ${active ? 'text-[#FAF6EE]/70' : 'text-[#5B4632]/70'}`}>
                        Last activity {formatDateTimeDdMmYyyy(conversation.last_message_at)}
                      </span>
                    )}
                  </button>
                );
              })}
            </section>

            <section className="flex min-h-[28rem] flex-col rounded-2xl border border-[#EAE0D0] bg-[#FFFFFF] p-6 lg:col-span-2">
              <div className="border-b border-[#EAE0D0] pb-3">
                <h2 className="font-editorial text-xl text-[#241B13]">{selectedConversation?.title ?? 'Conversation'}</h2>
                <p className="text-xs text-[#5B4632]">
                  {selectedConversation?.property_name
                    ? `${selectedConversation.property_name} · `
                    : ''}
                  {selectedConversation?.type} channel
                </p>
              </div>

              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto py-4 pr-1">
                {loadingMessages ? (
                  <p className="text-xs text-[#5B4632]">Loading messages…</p>
                ) : messages.length === 0 ? (
                  <p className="text-xs text-[#5B4632]">No messages yet — send the first one below.</p>
                ) : (
                  messages.map((message) => {
                    const mine = message.sender_id === currentUserId;
                    return (
                      <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 ${
                            mine ? 'bg-[#5B4632] text-[#FAF6EE]' : 'border border-[#EAE0D0] bg-[#FAF6EE] text-[#241B13]'
                          }`}
                        >
                          <p className="text-[10px] font-medium uppercase tracking-wider opacity-80">
                            {message.sender_name}
                            {message.department ? ` · ${message.department}` : ''} ·{' '}
                            {formatDateTimeDdMmYyyy(message.created_at)}
                          </p>
                          <p className="mt-1 text-sm whitespace-pre-wrap">{message.body}</p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={threadEndRef} />
              </div>

              <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-[#EAE0D0] pt-4">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Message this channel…"
                  aria-label="Message text"
                  disabled={!selectedId || sending}
                  className="min-w-0 flex-1 rounded-xl border border-[#EAE0D0] bg-[#FAF6EE] px-3 py-2.5 text-sm text-[#241B13] disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={!selectedId || sending || !draft.trim()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#241B13] px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-[#F4D9A0] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" /> Send
                </button>
              </form>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
