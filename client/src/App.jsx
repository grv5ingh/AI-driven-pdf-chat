import { useEffect, useRef, useState } from 'react'
import './App.css'

// Requests go through Vite -> Node -> Python. No secret keys here.
async function callApi(path, options) {
  const response = await fetch(`/api${path}`, options)
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(
      typeof data.detail === 'string'
        ? data.detail
        : 'Request failed. Check that Node and Python are running.',
    )
  }
  return data
}

function App() {
  // State is the information React remembers and displays on the screen.
  const [file, setFile] = useState(null)
  const [document, setDocument] = useState(null)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([])
  const [uploading, setUploading] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  // Refs let us scroll the chat and focus the question box.
  const chatEnd = useRef(null)
  const questionInput = useRef(null)
  const busy = uploading || asking

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [messages, asking])

  function chooseFile(event) {
    const selected = event.target.files?.[0]
    setError('')
    setFile(null)
    if (!selected) return
    if (!selected.name.toLowerCase().endsWith('.pdf')) {
      setError('Please choose a PDF file.')
    } else if (selected.size > 10 * 1024 * 1024) {
      setError('Please choose a PDF smaller than 10 MB.')
    } else {
      setFile(selected)
    }
  }

  async function uploadPdf(event) {
    event.preventDefault()
    if (!file || busy) return
    setError('')
    setUploading(true)
    try {
      // FormData sends the file as a normal multipart upload.
      const form = new FormData()
      form.append('file', file)
      const result = await callApi('/upload', { method: 'POST', body: form })
      setDocument(result)
      setMessages([]) // A new PDF starts a new conversation.
      setQuestion('')
    } catch (error) {
      setError(error.message)
    } finally {
      setUploading(false)
    }
  }

  async function askQuestion(event) {
    event.preventDefault()
    const text = question.trim()
    if (!text || !document || busy) return
    setError('')
    setAsking(true)
    setQuestion('')
    setMessages((current) => [...current, { role: 'user', text }])
    try {
      // Send the active PDF's ID so answers use only that document.
      const result = await callApi('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          document_id: document.document_id,
          question: text,
        }),
      })
      setMessages((current) => [
        ...current,
        { role: 'assistant', text: result.answer, sources: result.sources },
      ])
    } catch (error) {
      setError(error.message)
      setQuestion(text) // Keep the question so it is easy to retry.
      setMessages((current) => current.slice(0, -1))
    } finally {
      setAsking(false)
      questionInput.current?.focus()
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="PDF Chat home">
          <span className="brand-icon" aria-hidden="true">
            P
          </span>{' '}
          PDF Chat
        </a>
        <span className="header-note">
          A little clarity, one question at a time.
        </span>
      </header>
      <main>
        <div className="intro">
          <span className="eyebrow">YOUR DOCUMENT, IN CONVERSATION</span>
          <h1>
            Less searching.
            <br />
            More understanding.
          </h1>
          <p>
            Upload a PDF. Ask a question. Explore answers with passages from
            your document.
          </p>
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div className="workspace">
          <aside className="sidebar">
            <section className="panel upload-panel">
              <div className="section-heading">
                <span className="step">1</span>
                <h2>Add your document</h2>
              </div>
              <p className="muted">
                Start with a report, notes, or any PDF with selectable text.
              </p>
              <form onSubmit={uploadPdf}>
                <label className="file-picker">
                  <span className="paper-icon" aria-hidden="true">
                    ▤
                  </span>
                  <strong>{file ? file.name : 'Choose a PDF'}</strong>
                  <span>PDF · Up to 10 MB · 100 pages</span>
                  <input
                    aria-label="Choose a PDF"
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={chooseFile}
                    disabled={busy}
                  />
                </label>
                <button
                  className="primary upload-button"
                  disabled={!file || busy}
                >
                  {uploading
                    ? 'Reading your PDF…'
                    : document
                      ? 'Upload & start new chat'
                      : 'Upload PDF'}
                </button>
              </form>
              <p className="privacy-note">
                PDF text is sent to OpenAI to prepare and answer your questions.
              </p>
              <div aria-live="polite">
                {uploading && (
                  <p className="muted">
                    Preparing searchable passages. This can take a moment.
                  </p>
                )}
                {document && (
                  <div className="document-card">
                    <span className="ready-label">READY TO EXPLORE</span>
                    <strong>{document.filename}</strong>
                    <span>
                      {document.pages} pages · {document.chunks} searchable
                      passages
                    </span>
                  </div>
                )}
              </div>
            </section>
            <section className="tip">
              <h3>Stay close to the source</h3>
              <p>
                Ask specific, complete questions. Open “Retrieved passages”
                below an answer to check the original text.
              </p>
              <p>
                Scanned images need text recognition (OCR) before uploading.
              </p>
            </section>
          </aside>
          <section className="panel chat-panel" aria-label="PDF conversation">
            <div className="chat-header">
              <div className="section-heading">
                <span className="step">2</span>
                <h2>Ask your PDF</h2>
              </div>
              <span className="chat-status">
                {document ? 'Document ready' : 'Waiting for a PDF'}
              </span>
            </div>
            <div
              className="messages"
              role="log"
              aria-live="polite"
              aria-label="Chat messages"
            >
              {messages.length === 0 && (
                <div className="empty-chat">
                  <div className="conversation-icon" aria-hidden="true">
                    “
                  </div>
                  <h3>
                    {document
                      ? 'What would you like to know?'
                      : 'Your next answer starts here.'}
                  </h3>
                  <p>
                    {document
                      ? 'Ask a question about your document to get started.'
                      : 'Upload your document, then let’s make sense of it together.'}
                  </p>
                  <div className="suggestions">
                    {[
                      'What is this document about?',
                      'What are the key points?',
                    ].map((text) => (
                      <button
                        type="button"
                        key={text}
                        disabled={!document || busy}
                        onClick={() => {
                          setQuestion(text)
                          questionInput.current?.focus()
                        }}
                      >
                        {text}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((message, index) => (
                <article className={`message ${message.role}`} key={index}>
                  <span className="message-author">
                    {message.role === 'user' ? 'You' : 'PDF Chat'}
                  </span>
                  <p>{message.text}</p>
                  {message.sources?.length > 0 && (
                    <details className="sources">
                      <summary>
                        Retrieved passages ({message.sources.length})
                      </summary>
                      {message.sources.map((source, sourceIndex) => (
                        <blockquote key={sourceIndex}>
                          <strong>Page {source.page}</strong>
                          <p>{source.text}</p>
                        </blockquote>
                      ))}
                    </details>
                  )}
                </article>
              ))}
              {asking && (
                <p className="thinking">
                  Finding relevant passages and writing an answer…
                </p>
              )}
              <div ref={chatEnd} />
            </div>
            <form className="question-form" onSubmit={askQuestion}>
              <label htmlFor="question" className="sr-only">
                Your question about the PDF
              </label>
              <div className="question-row">
                <input
                  id="question"
                  ref={questionInput}
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  maxLength={2000}
                  disabled={!document || uploading}
                  readOnly={asking}
                  placeholder={
                    document
                      ? 'Ask a question about your PDF…'
                      : 'Upload a PDF to start asking…'
                  }
                  autoComplete="off"
                />
                <button
                  className="primary"
                  disabled={!document || !question.trim() || busy}
                >
                  {asking ? 'Thinking…' : 'Ask'}
                </button>
              </div>
              <p className="composer-note">
                Answers can make mistakes. Check the source passages.
              </p>
            </form>
          </section>
        </div>
      </main>
      <footer>Built for curious minds. Grounded in your documents.</footer>
    </div>
  )
}

export default App
