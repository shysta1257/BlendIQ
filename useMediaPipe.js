/**
 * useMediaPipe — React hook for MediaPipe FaceMesh integration.
 * Handles setup, camera stream, and per-frame landmark callbacks.
 */

import { useEffect, useRef, useState, useCallback } from 'react'

export function useMediaPipe({ onResults, enabled = true }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const faceMeshRef = useRef(null)
  const cameraRef = useRef(null)
  const animFrameRef = useRef(null)
  const [status, setStatus] = useState('idle') // idle | loading | active | error
  const [error, setError] = useState(null)

  const stopCamera = useCallback(() => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current)
    if (cameraRef.current) {
      cameraRef.current.stop()
      cameraRef.current = null
    }
    if (videoRef.current?.srcObject) {
      videoRef.current.srcObject.getTracks().forEach(t => t.stop())
      videoRef.current.srcObject = null
    }
    setStatus('idle')
  }, [])

  const startCamera = useCallback(async () => {
    if (!enabled) return
    setStatus('loading')
    setError(null)

    try {
      // Dynamically import MediaPipe to avoid SSR issues
      const { FaceMesh } = await import('@mediapipe/face_mesh')
      const { Camera } = await import('@mediapipe/camera_utils')

      // Initialize FaceMesh
      const faceMesh = new FaceMesh({
        locateFile: (file) =>
          `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
      })

      faceMesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true,
        minDetectionConfidence: 0.6,
        minTrackingConfidence: 0.6,
      })

      faceMesh.onResults((results) => {
        const canvas = canvasRef.current
        const video = videoRef.current
        if (!canvas || !video) return

        const ctx = canvas.getContext('2d')
        canvas.width = video.videoWidth || 640
        canvas.height = video.videoHeight || 480

        // Clear and draw the mirrored video frame
        ctx.save()
        ctx.scale(-1, 1)
        ctx.drawImage(video, -canvas.width, 0, canvas.width, canvas.height)
        ctx.restore()

        // Pass landmarks and ctx to consumer callback
        if (results.multiFaceLandmarks?.[0]) {
          onResults({
            landmarks: results.multiFaceLandmarks[0],
            ctx,
            width: canvas.width,
            height: canvas.height,
          })
        }
      })

      faceMeshRef.current = faceMesh

      // Get webcam stream
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
      })

      const video = videoRef.current
      video.srcObject = stream
      video.onloadedmetadata = () => {
        video.play()
      }

      // Camera utility processes frames
      const camera = new Camera(video, {
        onFrame: async () => {
          if (faceMeshRef.current) {
            await faceMeshRef.current.send({ image: video })
          }
        },
        width: 1280,
        height: 720,
      })

      cameraRef.current = camera
      await camera.start()
      setStatus('active')

    } catch (err) {
      console.error('MediaPipe init error:', err)
      setError(err.message || 'Failed to start camera')
      setStatus('error')
    }
  }, [enabled, onResults])

  useEffect(() => {
    if (enabled) {
      startCamera()
    } else {
      stopCamera()
    }
    return () => stopCamera()
  }, [enabled])

  return { videoRef, canvasRef, status, error, startCamera, stopCamera }
}
