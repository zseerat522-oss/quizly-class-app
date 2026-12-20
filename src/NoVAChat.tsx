import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { api, getError } from './api'
import './NoVAChat.css'

type ChatMessage = { role: 'user' | 'assistant'; content: string }
type ConversationSummary = { _id: string; title: string; updatedAt: string }
type Conversation = ConversationSummary & { messages: ChatMessage[] }

const starterQuestions = [
  'Explain a difficult concept in simple words',
  'Give me a hint for studying effectively',
  'Make a practice question for me',
]

export default function NoVAChat() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [loadingConversation, setLoadingConversation] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('nova-chat-dark-mode') === 'true')
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const endOfMessagesRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    api<{ conversations: ConversationSummary[] }>('/ai/conversations')
      .then(result => {
        if (active) setConversations(result.conversations)
      })
      .catch(cause => {
        if (active) setError(getError(cause))
      })
      .finally(() => {
        if (active) setLoadingHistory(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy, loadingConversation])

  useEffect(() => {
    localStorage.setItem('nova-chat-dark-mode', String(darkMode))
  }, [darkMode])

  async function selectConversation(id: string) {
    if (busy || loadingConversation || id === selectedConversationId) {
      setHistoryOpen(false)
      return
    }
    setLoadingConversation(true)
    setError('')
    try {
      const result = await api<{ conversation: Conversation }>(`/ai/conversations/${id}`)
      setSelectedConversationId(result.conversation._id)
      setMessages(result.conversation.messages)
      setDraft('')
      setHistoryOpen(false)
    } catch (cause) {
      setError(getError(cause))
    } finally {
      setLoadingConversation(false)
    }
  }

  function startNewChat() {
    if (busy || loadingConversation) return
    setSelectedConversationId(null)
    setMessages([])
    setDraft('')
    setError('')
    setHistoryOpen(false)
    inputRef.current?.focus()
  }

  async function deleteConversation(conversation: ConversationSummary) {
    if (busy || !window.confirm(`Delete “${conversation.title}”? This can’t be undone.`)) return
    setError('')
    try {
      await api<void>(`/ai/conversations/${conversation._id}`, { method: 'DELETE' })
      setConversations(current => current.filter(item => item._id !== conversation._id))
      if (selectedConversationId === conversation._id) {
        setSelectedConversationId(null)
        setMessages([])
      }
    } catch (cause) {
      setError(getError(cause))
    }
  }

  async function sendMessage(content: string) {
    const text = content.trim()
    if (!text || busy || loadingConversation) return
    const nextMessages = [...messages, { role: 'user' as const, content: text }]
    setMessages(nextMessages)
    setDraft('')
    setError('')
    setBusy(true)
    try {
      const result = await api<{ reply: string; conversation: ConversationSummary }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ conversationId: selectedConversationId, message: text }),
      })
      setSelectedConversationId(result.conversation._id)
      setConversations(current => [
        result.conversation,
        ...current.filter(item => item._id !== result.conversation._id),
      ])
      setMessages(current => [...current, { role: 'assistant', content: result.reply }])
    } catch (cause) {
      setError(getError(cause))
      setMessages(current => current.slice(0, -1))
      setDraft(text)
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void sendMessage(draft)
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <div className={`nova-fullscreen${darkMode ? ' dark' : ''}`}>
      {historyOpen && <button className="nova-history-backdrop" type="button" aria-label="Close chat history" onClick={() => setHistoryOpen(false)} />}
      <aside className={`nova-history${historyOpen ? ' mobile-open' : ''}`} aria-label="NoVA chat history">
        <div className="nova-history-top">
          <div className="nova-history-brand">
            <span className="nova-chat-avatar" aria-hidden="true">N</span>
            <span><strong>NoVA</strong><small>Study assistant</small></span>
          </div>
          <button className="nova-new-chat" type="button" onClick={startNewChat} disabled={busy || loadingConversation}>＋ <span>New chat</span></button>
        </div>
        <div className="nova-history-label">HISTORY</div>
        <div className="nova-history-list">
          {loadingHistory
            ? <div className="nova-history-empty"><span className="spinner" /> Loading history…</div>
            : conversations.length === 0
              ? <div className="nova-history-empty">Your saved chats will appear here.</div>
              : conversations.map(conversation => (
                <div className={`nova-history-row${selectedConversationId === conversation._id ? ' active' : ''}`} key={conversation._id}>
                  <button
                    className="nova-history-select"
                    type="button"
                    aria-current={selectedConversationId === conversation._id ? 'page' : undefined}
                    onClick={() => void selectConversation(conversation._id)}
                    disabled={busy || loadingConversation}
                    title={conversation.title}
                  >
                    <span>{conversation.title}</span>
                    <small>{new Date(conversation.updatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small>
                  </button>
                  <button
                    className="nova-history-delete"
                    type="button"
                    aria-label={`Delete ${conversation.title}`}
                    title="Delete chat"
                    onClick={() => void deleteConversation(conversation)}
                    disabled={busy}
                  >×</button>
                </div>
              ))}
        </div>
        <p className="nova-history-note">Chats are saved to your account until you delete them.</p>
      </aside>

      <section className="nova-room" aria-label="NoVA study assistant">
        <header className="nova-room-header">
          <div className="nova-room-heading">
            <button
              className="nova-history-toggle"
              type="button"
              aria-label={historyOpen ? 'Close chat history' : 'Open chat history'}
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen(open => !open)}
            >☷</button>
            <div><strong>{selectedConversationId ? conversations.find(item => item._id === selectedConversationId)?.title || 'NoVA chat' : 'NoVA'}</strong><small>Quizly study assistant</small></div>
          </div>
          <div className="nova-room-actions">
            <button
              className="nova-mode-toggle"
              type="button"
              aria-label={darkMode ? 'Switch NoVA to light mode' : 'Switch NoVA to dark mode'}
              aria-pressed={darkMode}
              title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={() => setDarkMode(value => !value)}
            ><span aria-hidden="true">{darkMode ? '☀' : '◐'}</span><span className="nova-mode-label">{darkMode ? 'Light' : 'Dark'}</span></button>
            <button className="nova-mobile-new-chat" type="button" onClick={startNewChat} disabled={busy || loadingConversation}>＋ New chat</button>
          </div>
        </header>

        <div className="nova-room-messages" role="log" aria-live="polite" aria-relevant="additions text">
          {loadingConversation ? <div className="nova-room-loading"><span className="spinner" /> Loading conversation…</div>
            : messages.length === 0 ? (
              <div className="nova-chat-welcome">
                <span className="nova-chat-welcome-icon" aria-hidden="true">✦</span>
                <h1>Hi, I’m NoVA.</h1>
                <p>Ask me to explain a topic, share a study tip, or make a practice question.</p>
                <div className="nova-chat-starters">
                  {starterQuestions.map(question => (
                    <button key={question} type="button" disabled={busy} onClick={() => void sendMessage(question)}>{question}<span aria-hidden="true">↗</span></button>
                  ))}
                </div>
              </div>
            ) : messages.map((message, index) => (
              <div className={`nova-chat-message ${message.role}`} key={`${index}-${message.role}`}>
                {message.role === 'assistant' && <span className="nova-chat-message-avatar" aria-hidden="true">N</span>}
                <p>{message.content}</p>
              </div>
            ))}
          {busy && <div className="nova-chat-typing" role="status"><span className="nova-chat-message-avatar" aria-hidden="true">N</span><span>NoVA is thinking…</span></div>}
          <div ref={endOfMessagesRef} />
        </div>

        <div className="nova-room-compose">
          {error && <p className="nova-chat-error" role="alert">{error}</p>}
          <form onSubmit={submitMessage}>
            <label className="sr-only" htmlFor="nova-chat-input">Message NoVA</label>
            <textarea
              id="nova-chat-input"
              ref={inputRef}
              value={draft}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Ask NoVA anything…"
              maxLength={2000}
              rows={2}
              disabled={busy || loadingConversation}
            />
            <button type="submit" aria-label="Send message" disabled={busy || loadingConversation || !draft.trim()}>↑</button>
          </form>
          <small>Enter to send · Shift + Enter for a new line. Messages go to Gemini and are saved until you delete the chat. AI can make mistakes.</small>
        </div>
      </section>
    </div>
  )
}
