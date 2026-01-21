import { useState, useEffect, useRef, useCallback } from 'react'

function App() {
  const [connected, setConnected] = useState(false)
  const [docsCount, setDocsCount] = useState(0)
  const [currentBuffer, setCurrentBuffer] = useState('')
  const [answers, setAnswers] = useState([])
  const [isThinking, setIsThinking] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [manualInput, setManualInput] = useState('')
  const [showManualInput, setShowManualInput] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [interimText, setInterimText] = useState('') // Real-time interim transcription
  const [activeTab, setActiveTab] = useState('assistant') // 'assistant' or 'transcript'
  const [fullTranscript, setFullTranscript] = useState('') // All transcribed text
  const [showSummaryModal, setShowSummaryModal] = useState(false)
  const [summary, setSummary] = useState('')
  const [isGeneratingSummary, setIsGeneratingSummary] = useState(false)
  const wsRef = useRef(null)
  const recognitionRef = useRef(null)
  const answersEndRef = useRef(null)
  const lastAnswerRef = useRef(null)

  // Scroll to top when new answer arrives (newest is at top)
  useEffect(() => {
    if (answers.length > 0) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [answers])

  // WebSocket connection to backend
  useEffect(() => {
    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const wsUrl = `${protocol}//${window.location.host}/ws`

      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        console.log('Connected to backend')
        setConnected(true)
      }

      ws.onclose = () => {
        console.log('Disconnected from backend, reconnecting...')
        setConnected(false)
        setTimeout(connect, 3000)
      }

      ws.onmessage = (event) => {
        const message = JSON.parse(event.data)

        switch (message.type) {
          case 'init':
            setDocsCount(message.docsCount)
            setCurrentBuffer(message.buffer || '')
            break

          case 'transcription':
            setCurrentBuffer(message.text)
            setIsListening(true)
            setTimeout(() => setIsListening(false), 1000)
            break

          case 'buffer_cleared':
            setCurrentBuffer('')
            break

          case 'thinking':
            setIsThinking(true)
            break

          case 'answer':
            setIsThinking(false)
            const answerKey = `${message.question}:${message.answer}`
            if (lastAnswerRef.current !== answerKey) {
              lastAnswerRef.current = answerKey
              setAnswers(prev => [{
                question: message.question,
                answer: message.answer,
                timestamp: new Date()
              }, ...prev])
            }
            break
        }
      }

      ws.onerror = (error) => {
        console.error('WebSocket error:', error)
      }
    }

    connect()

    return () => {
      if (wsRef.current) {
        wsRef.current.close()
      }
    }
  }, [])

  // Initialize Web Speech API
  const initSpeechRecognition = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition

    if (!SpeechRecognition) {
      console.error('Web Speech API not supported')
      alert('Tale-til-tekst støttes ikke i denne nettleseren. Prøv Chrome eller Safari.')
      return null
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'nb-NO' // Norwegian Bokmål
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      console.log('Speech recognition started')
      setIsRecording(true)
    }

    recognition.onend = () => {
      console.log('Speech recognition ended')
      // Don't auto-restart - let user control it
      if (recognitionRef.current) {
        setIsRecording(false)
      }
    }

    recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error)
      if (event.error === 'not-allowed') {
        alert('Mikrofontilgang ble nektet. Vennligst gi tillatelse i nettleserinnstillingene.')
        setIsRecording(false)
      }
    }

    recognition.onresult = (event) => {
      let finalTranscript = ''
      let interimTranscript = ''

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) {
          finalTranscript += transcript
        } else {
          interimTranscript += transcript
        }
      }

      // Show interim results in real-time (text streaming in as you speak)
      setInterimText(interimTranscript)
      if (interimTranscript) {
        setIsListening(true)
      }

      // Send final results to backend
      if (finalTranscript && wsRef.current?.readyState === WebSocket.OPEN) {
        console.log('Final transcript:', finalTranscript)
        setInterimText('') // Clear interim when we have final
        // Add to full transcript with timestamp
        const timestamp = new Date().toLocaleTimeString('no-NO', { hour: '2-digit', minute: '2-digit' })
        setFullTranscript(prev => prev + (prev ? '\n' : '') + `[${timestamp}] ${finalTranscript.trim()}`)
        wsRef.current.send(JSON.stringify({
          type: 'transcription',
          text: finalTranscript.trim()
        }))
      }
    }

    return recognition
  }, [isRecording])

  // Start recording with Web Speech API
  const startRecording = useCallback(() => {
    const recognition = initSpeechRecognition()
    if (recognition) {
      recognitionRef.current = recognition
      try {
        recognition.start()
      } catch (e) {
        console.error('Failed to start recognition:', e)
      }
    }
  }, [initSpeechRecognition])

  // Stop recording
  const stopRecording = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop()
      recognitionRef.current = null
    }
    setIsRecording(false)
    setIsListening(false)
    setInterimText('') // Clear any pending interim text
    console.log('Recording stopped')
  }, [])

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording()
    } else {
      startRecording()
    }
  }, [isRecording, startRecording, stopRecording])

  const forceAnswer = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && currentBuffer.length > 0) {
      wsRef.current.send(JSON.stringify({ type: 'force_answer' }))
    }
  }, [currentBuffer])

  const clearBuffer = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'clear_buffer' }))
    }
  }, [])

  const clearAnswers = useCallback(() => {
    setAnswers([])
  }, [])

  const sendManualQuestion = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN && manualInput.trim()) {
      wsRef.current.send(JSON.stringify({
        type: 'transcription',
        text: manualInput.trim()
      }))
      setTimeout(() => {
        wsRef.current.send(JSON.stringify({ type: 'force_answer' }))
      }, 100)
      setManualInput('')
    }
  }, [manualInput])

  const handleKeyDown = useCallback((e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendManualQuestion()
    }
  }, [sendManualQuestion])

  // Generate summary of transcript
  const generateSummary = useCallback(async () => {
    if (!fullTranscript.trim()) return

    setIsGeneratingSummary(true)
    setShowSummaryModal(true)
    setSummary('')

    try {
      const response = await fetch('/api/summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: fullTranscript })
      })

      const data = await response.json()
      setSummary(data.summary)
    } catch (error) {
      console.error('Error generating summary:', error)
      setSummary('Kunne ikke generere sammendrag. Prøv igjen.')
    } finally {
      setIsGeneratingSummary(false)
    }
  }, [fullTranscript])

  // Download summary as text file
  const downloadSummary = useCallback(() => {
    const blob = new Blob([summary], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `møtereferat-${new Date().toISOString().split('T')[0]}.txt`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }, [summary])

  // Check if Web Speech API is available
  const speechApiAvailable = !!(window.SpeechRecognition || window.webkitSpeechRecognition)

  return (
    <div className="min-h-screen bg-gray-900 text-white p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-blue-400">Møteassistent</h1>
            <p className="text-gray-400 text-sm">
              Sanntids støtte basert på dine dokumenter
            </p>
          </div>

          {/* Status indicators */}
          <div className="flex items-center gap-4">
            <div className={`flex items-center gap-2 px-3 py-1 rounded-full ${
              connected ? 'bg-green-900/50 text-green-400' : 'bg-red-900/50 text-red-400'
            }`}>
              <div className={`w-2 h-2 rounded-full ${
                connected ? 'bg-green-400' : 'bg-red-400'
              }`} />
              {connected ? 'Tilkoblet' : 'Frakoblet'}
            </div>

            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-gray-800 text-gray-300">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              {docsCount} dokumenter
            </div>
          </div>
        </div>

        {/* Speech API warning */}
        {!speechApiAvailable && (
          <div className="mb-6 p-4 bg-yellow-900/50 border border-yellow-600 rounded-lg">
            <p className="text-yellow-400">
              ⚠️ Tale-til-tekst støttes ikke i denne nettleseren.
              Bruk tekstinput eller prøv Chrome/Safari.
            </p>
          </div>
        )}

        {/* Microphone button - prominent */}
        <div className="mb-6 flex justify-center">
          <button
            onClick={toggleRecording}
            disabled={!speechApiAvailable}
            className={`w-24 h-24 rounded-full flex items-center justify-center transition-all ${
              !speechApiAvailable
                ? 'bg-gray-700 cursor-not-allowed'
                : isRecording
                  ? 'bg-red-600 hover:bg-red-500 animate-pulse'
                  : 'bg-blue-600 hover:bg-blue-500'
            }`}
          >
            {isRecording ? (
              <svg className="w-10 h-10 text-white" fill="currentColor" viewBox="0 0 24 24">
                <rect x="6" y="6" width="12" height="12" rx="2" />
              </svg>
            ) : (
              <svg className="w-10 h-10 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z" />
              </svg>
            )}
          </button>
        </div>

        {/* Recording status */}
        <div className="text-center mb-6">
          {isRecording ? (
            <div className="flex items-center justify-center gap-2 text-red-400">
              <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
              <span>Lytter... (Nettleser tale-til-tekst)</span>
            </div>
          ) : (
            <p className="text-gray-500">
              {speechApiAvailable
                ? 'Trykk på mikrofonen for å starte opptak'
                : 'Bruk tekstinput nedenfor'}
            </p>
          )}
        </div>

        {/* Tab selector */}
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('assistant')}
            className={`flex-1 py-2 px-4 rounded-lg font-medium transition-all ${
              activeTab === 'assistant'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
            }`}
          >
            🤖 Assistent
          </button>
          <button
            onClick={() => setActiveTab('transcript')}
            className={`flex-1 py-2 px-4 rounded-lg font-medium transition-all ${
              activeTab === 'transcript'
                ? 'bg-blue-600 text-white'
                : 'bg-gray-800 text-gray-400 hover:bg-gray-700'
            }`}
          >
            📝 Transkripsjon
          </button>
        </div>

        {/* Current transcription buffer */}
        <div className={`mb-6 p-4 rounded-lg border-2 transition-all ${
          isListening
            ? 'border-blue-500 bg-blue-900/20'
            : currentBuffer || interimText
              ? 'border-gray-600 bg-gray-800'
              : 'border-gray-700 bg-gray-800/50'
        }`}>
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full ${
                isListening ? 'bg-blue-400 animate-pulse' : 'bg-gray-500'
              }`} />
              <span className="text-sm font-medium text-gray-400">
                {isListening ? 'Lytter...' : 'Transkripsjon'}
              </span>
            </div>

            {currentBuffer && (
              <button
                onClick={clearBuffer}
                className="text-xs text-gray-500 hover:text-gray-300 transition-colors"
              >
                Tøm
              </button>
            )}
          </div>

          <p className="text-lg">
            {currentBuffer && <span className="text-white">{currentBuffer}</span>}
            {currentBuffer && interimText && <span className="text-white"> </span>}
            {interimText && <span className="text-blue-400 opacity-70">{interimText}</span>}
            {!currentBuffer && !interimText && <span className="text-gray-500 italic">Venter på tale...</span>}
          </p>
        </div>

        {/* ASSISTANT TAB */}
        {activeTab === 'assistant' && (
          <>
            {/* Action buttons */}
            <div className="flex gap-3 mb-4">
              <button
                onClick={forceAnswer}
                disabled={!currentBuffer || isThinking}
                className={`flex-1 py-3 px-6 rounded-lg font-medium transition-all ${
                  currentBuffer && !isThinking
                    ? 'bg-blue-600 hover:bg-blue-500 text-white'
                    : 'bg-gray-700 text-gray-500 cursor-not-allowed'
                }`}
              >
                {isThinking ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="thinking-dot w-2 h-2 bg-white rounded-full"></span>
                    <span className="thinking-dot w-2 h-2 bg-white rounded-full"></span>
                    <span className="thinking-dot w-2 h-2 bg-white rounded-full"></span>
                  </span>
                ) : (
                  'Svar nå'
                )}
              </button>

              <button
                onClick={() => setShowManualInput(!showManualInput)}
                className="py-3 px-6 rounded-lg font-medium bg-gray-700 hover:bg-gray-600 text-gray-300 transition-all"
              >
                {showManualInput ? 'Skjul' : '⌨️ Skriv'}
              </button>

              {answers.length > 0 && (
                <button
                  onClick={clearAnswers}
                  className="py-3 px-6 rounded-lg font-medium bg-gray-700 hover:bg-gray-600 text-gray-300 transition-all"
                >
                  Tøm
                </button>
              )}
            </div>

            {/* Manual input */}
            {showManualInput && (
              <div className="mb-8 flex gap-2">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Skriv et spørsmål og trykk Enter..."
                  className="flex-1 px-4 py-3 rounded-lg bg-gray-800 border border-gray-600 text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
                  disabled={isThinking}
                />
                <button
                  onClick={sendManualQuestion}
                  disabled={!manualInput.trim() || isThinking}
                  className={`px-6 py-3 rounded-lg font-medium transition-all ${
                    manualInput.trim() && !isThinking
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-gray-700 text-gray-500 cursor-not-allowed'
                  }`}
                >
                  Send
                </button>
              </div>
            )}

            {/* Answers section */}
            <div className="space-y-4">
              {answers.length === 0 ? (
                <div className="text-center py-12 text-gray-500">
                  <svg className="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                  </svg>
                  <p>Ingen svar ennå</p>
                  <p className="text-sm mt-1">Svarene vises her når spørsmål blir stilt</p>
                </div>
              ) : (
                answers.map((item, index) => (
                  <div key={index} className="bg-gray-800 rounded-lg p-4 border border-gray-700">
                    <div className="mb-3">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-medium text-gray-500">SPØRSMÅL</span>
                        <span className="text-xs text-gray-600">
                          {item.timestamp.toLocaleTimeString('no-NO')}
                        </span>
                      </div>
                      <p className="text-gray-300">{item.question}</p>
                    </div>

                    <div className="pl-4 border-l-2 border-blue-500">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-medium text-blue-400">SVAR</span>
                      </div>
                      <p className="text-white whitespace-pre-wrap">{item.answer}</p>
                    </div>
                  </div>
                ))
              )}
              <div ref={answersEndRef} />
            </div>

            {/* Info footer */}
            <div className="mt-8 pt-4 border-t border-gray-800 text-center text-sm text-gray-500">
              <p>
                Svar genereres automatisk etter 1.5 sekunder stillhet,
                eller trykk "Svar nå" for umiddelbar respons.
              </p>
            </div>
          </>
        )}

        {/* Summary Modal */}
        {showSummaryModal && (
          <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-gray-800 rounded-xl max-w-2xl w-full max-h-[80vh] flex flex-col border border-gray-700">
              <div className="flex items-center justify-between p-4 border-b border-gray-700">
                <h2 className="text-xl font-semibold text-white">✨ Møtesammendrag</h2>
                <button
                  onClick={() => setShowSummaryModal(false)}
                  className="text-gray-400 hover:text-white transition-colors"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {isGeneratingSummary ? (
                  <div className="flex flex-col items-center justify-center py-12">
                    <div className="flex gap-2 mb-4">
                      <span className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                      <span className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                      <span className="w-3 h-3 bg-blue-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                    </div>
                    <p className="text-gray-400">Genererer sammendrag...</p>
                  </div>
                ) : (
                  <p className="text-white whitespace-pre-wrap leading-relaxed">{summary}</p>
                )}
              </div>

              {!isGeneratingSummary && summary && (
                <div className="flex gap-2 p-4 border-t border-gray-700">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(summary)
                      alert('Sammendrag kopiert!')
                    }}
                    className="flex-1 py-2 px-4 rounded-lg font-medium bg-gray-700 hover:bg-gray-600 text-gray-300 transition-all"
                  >
                    📋 Kopier
                  </button>
                  <button
                    onClick={downloadSummary}
                    className="flex-1 py-2 px-4 rounded-lg font-medium bg-blue-600 hover:bg-blue-500 text-white transition-all"
                  >
                    💾 Last ned
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TRANSCRIPT TAB */}
        {activeTab === 'transcript' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-medium text-gray-300">Full transkripsjon</h2>
              <div className="flex gap-2">
                <button
                  onClick={generateSummary}
                  disabled={!fullTranscript || isGeneratingSummary}
                  className={`py-2 px-4 rounded-lg text-sm font-medium transition-all ${
                    fullTranscript && !isGeneratingSummary
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-gray-800 text-gray-600 cursor-not-allowed'
                  }`}
                >
                  ✨ Sammendrag
                </button>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(fullTranscript)
                    alert('Kopiert til utklippstavlen!')
                  }}
                  disabled={!fullTranscript}
                  className={`py-2 px-4 rounded-lg text-sm font-medium transition-all ${
                    fullTranscript
                      ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                      : 'bg-gray-800 text-gray-600 cursor-not-allowed'
                  }`}
                >
                  📋 Kopier
                </button>
                <button
                  onClick={() => setFullTranscript('')}
                  disabled={!fullTranscript}
                  className={`py-2 px-4 rounded-lg text-sm font-medium transition-all ${
                    fullTranscript
                      ? 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                      : 'bg-gray-800 text-gray-600 cursor-not-allowed'
                  }`}
                >
                  🗑️ Tøm
                </button>
              </div>
            </div>

            <div className="bg-gray-800 rounded-lg p-4 border border-gray-700 min-h-[300px]">
              {fullTranscript ? (
                <p className="text-white whitespace-pre-wrap leading-relaxed">{fullTranscript}</p>
              ) : (
                <p className="text-gray-500 italic">
                  Ingen transkripsjon ennå. Start opptak for å se teksten her.
                </p>
              )}
              {interimText && (
                <p className="text-blue-400 opacity-70 mt-2">{interimText}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default App
