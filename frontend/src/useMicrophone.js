/**
 * Browser-based microphone capture and transcription
 *
 * This provides an alternative to WhisperLive by using:
 * 1. Browser's MediaRecorder API for audio capture
 * 2. OpenAI Whisper API for transcription (optional fallback)
 *
 * For local-only solution, you still need WhisperLive server.
 * This hook can be used for testing or as a fallback.
 */

import { useState, useRef, useCallback } from 'react'

export function useMicrophone({ onTranscription, wsRef }) {
  const [isRecording, setIsRecording] = useState(false)
  const mediaRecorderRef = useRef(null)
  const chunksRef = useRef([])

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
          sampleRate: 16000
        }
      })

      const mediaRecorder = new MediaRecorder(stream, {
        mimeType: 'audio/webm;codecs=opus'
      })

      mediaRecorderRef.current = mediaRecorder
      chunksRef.current = []

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      // Send audio chunks to WhisperLive or process locally
      mediaRecorder.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })

        // If you have a separate transcription endpoint, use it here
        // For now, this demonstrates the pattern
        if (wsRef?.current?.readyState === WebSocket.OPEN) {
          // Convert blob to base64 and send
          const reader = new FileReader()
          reader.onloadend = () => {
            const base64 = reader.result.split(',')[1]
            wsRef.current.send(JSON.stringify({
              type: 'audio',
              data: base64
            }))
          }
          reader.readAsDataURL(blob)
        }
      }

      // Record in 3-second chunks for streaming
      mediaRecorder.start(3000)
      setIsRecording(true)
    } catch (error) {
      console.error('Error accessing microphone:', error)
    }
  }, [wsRef])

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop()
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop())
      setIsRecording(false)
    }
  }, [isRecording])

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording()
    } else {
      startRecording()
    }
  }, [isRecording, startRecording, stopRecording])

  return {
    isRecording,
    startRecording,
    stopRecording,
    toggleRecording
  }
}
