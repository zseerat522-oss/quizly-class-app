import { useEffect, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { api, getError } from './api'
import './NoVAChat.css'

type ChatMessage = { role: 'user' | 'assistant'; content: string }

const starterQuestions = [
  'Explain a difficult concept in simple words',
  'Give me a hint for studying effectively',
  'Make a practice question for me',
]

export default function NoVAChat() {
  const [isOpen, setIsOpen] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const endOfMessagesRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isOpen) inputRef.current?.focus()
  }, [isOpen])

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, busy])

  useEffect(() => {
    if (!isOpen) return
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [isOpen])

  async function sendMessage(content: string) {
    const text = content.trim()
    if (!text || busy) return
    const nextMessages = [...messages, { role: 'user' as const, content: text }]
    setMessages(nextMessages)
    setDraft('')
    setError('')
    setBusy(true)
    try {
      const context = nextMessages.slice(-12)
      if (context[0]?.role === 'assistant') context.shift()
      const result = await api<{ reply: string }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ messages: context }),
      })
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
    <div className="nova-chat">
      {isOpen && (
        <section className="nova-chat-panel" role="dialog" aria-label="NoVA study assistant">
          <header className="nova-chat-header">
            <div className="nova-chat-brand">
              <span className="nova-chat-avatar" aria-hidden="true">N</span>
              <span><strong>NoVA</strong><small>Your Quizly study assistant</small></span>
            </div>
            <div className="nova-chat-header-actions">
              {messages.length > 0 && <button className="nova-chat-icon-button" type="button" aria-label="Clear conversation" title="Clear conversation" disabled={busy} onClick={() => { setMessages([]); setError('') }}>↺</button>}
              <button className="nova-chat-icon-button" type="button" aria-label="Close NoVA" onClick={() => setIsOpen(false)}>×</button>
            </div>
          </header>

          <div className="nova-chat-messages" role="log" aria-live="polite" aria-relevant="additions text">
            {messages.length === 0 ? (
              <div className="nova-chat-welcome">
                <span className="nova-chat-welcome-icon" aria-hidden="true">✦</span>
                <h2>Hi, I’m NoVA.</h2>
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

          <div className="nova-chat-compose">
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
                disabled={busy}
              />
              <button type="submit" aria-label="Send message" disabled={busy || !draft.trim()}>↑</button>
            </form>
            <small>Enter to send · Shift + Enter for a new line. Messages go to Gemini and aren’t saved by Quizly. AI can make mistakes.</small>
          </div>
        </section>
      )}
      <button
        className={`nova-chat-launcher${isOpen ? ' open' : ''}`}
        type="button"
        aria-label={isOpen ? 'Close NoVA study assistant' : 'Open NoVA study assistant'}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(open => !open)}
      >
        <span aria-hidden="true">{isOpen ? '×' : '✦'}</span>{!isOpen && <span>NoVA</span>}
      </button>
    </div>
  )
}
