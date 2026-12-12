import { useCallback, useEffect, useRef, useState } from 'react'
import { ICE_SERVERS } from '../lib/iceServers'
import type { RoomUser, RtcSignalPacket } from './useRoom'

interface UseGroupVoiceOpts {
  myUid?: string
  online: RoomUser[]
  sendVoiceState: (room: string | null, muted: boolean, role?: 'speaker' | 'listener', hand?: boolean) => boolean
  sendRtcSignal: (targetUid: string, room: string | null, signal: RtcSignalPacket['signal']) => boolean
  setRtcHandler: (fn: ((pkt: RtcSignalPacket) => void) | null) => void
  setVoiceAdminHandler: (fn: ((ev: { action: string; room: string; by: string }) => void) | null) => void
}

export function useGroupVoice({
  myUid,
  online,
  sendVoiceState,
  sendRtcSignal,
  setRtcHandler,
  setVoiceAdminHandler,
}: UseGroupVoiceOpts) {
  const [activeRoom, setActiveRoom] = useState<string | null>(null)
  const [muted, setMuted] = useState(false)
  const [deafened, setDeafened] = useState(false)
  const [role, setRole] = useState<'speaker' | 'listener'>('speaker')
  const [hand, setHand] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const localStreamRef = useRef<MediaStream | null>(null)
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map())
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map())
  const activeRoomRef = useRef<string | null>(null)
  activeRoomRef.current = activeRoom

  const closePeer = useCallback((peerUid: string) => {
    const pc = peersRef.current.get(peerUid)
    if (pc) {
      try { pc.close() } catch {}
      peersRef.current.delete(peerUid)
    }
    const audio = audioElsRef.current.get(peerUid)
    if (audio) {
      audio.srcObject = null
      audio.remove()
      audioElsRef.current.delete(peerUid)
    }
  }, [])

  const leave = useCallback(() => {
    for (const uid of [...peersRef.current.keys()]) closePeer(uid)
    localStreamRef.current?.getTracks().forEach((t) => t.stop())
    localStreamRef.current = null
    setActiveRoom(null)
    setMuted(false)
    setDeafened(false)
    setRole('speaker')
    setHand(false)
    setConnecting(false)
    sendVoiceState(null, false, 'speaker', false)
  }, [closePeer, sendVoiceState])

  const getOrCreatePeer = useCallback(
    (peerUid: string, room: string) => {
      const existing = peersRef.current.get(peerUid)
      if (existing) return existing
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 4 })
      peersRef.current.set(peerUid, pc)

      const stream = localStreamRef.current
      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream))
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendRtcSignal(peerUid, room, { candidate: ev.candidate.toJSON() })
        }
      }

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0]
        if (!remoteStream) return
        let audio = audioElsRef.current.get(peerUid)
        if (!audio) {
          audio = document.createElement('audio')
          audio.autoplay = true
          audio.setAttribute('playsinline', 'true')
          audioElsRef.current.set(peerUid, audio)
        }
        audio.muted = deafened
        audio.srcObject = remoteStream
        void audio.play().catch(() => {})
      }

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          closePeer(peerUid)
        }
      }

      return pc
    },
    [closePeer, deafened, sendRtcSignal],
  )

  const join = useCallback(
    async (room: string) => {
      if (activeRoomRef.current === room) {
        leave()
        return
      }
      if (activeRoomRef.current) leave()
      setConnecting(true)
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        localStreamRef.current = stream
        setActiveRoom(room)
        setMuted(false)
        setRole('speaker')
        setHand(false)
        setConnecting(false)
        sendVoiceState(room, false, 'speaker', false)

        const roomPeers = online.filter((u) => u.id !== myUid && u.voice_room === room)
        for (const p of roomPeers) {
          const pc = getOrCreatePeer(p.id, room)
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          sendRtcSignal(p.id, room, { type: offer.type, sdp: offer.sdp })
        }
      } catch {
        setConnecting(false)
        setActiveRoom(null)
      }
    },
    [getOrCreatePeer, leave, myUid, online, sendRtcSignal, sendVoiceState],
  )

  const toggleMute = useCallback(() => {
    const next = !muted
    setMuted(next)
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next
    })
    if (activeRoomRef.current) sendVoiceState(activeRoomRef.current, next, role, hand)
  }, [hand, muted, role, sendVoiceState])

  const toggleDeafen = useCallback(() => {
    const next = !deafened
    setDeafened(next)
    for (const audio of audioElsRef.current.values()) {
      audio.muted = next
    }
  }, [deafened])

  const toggleHand = useCallback(() => {
    const next = !hand
    setHand(next)
    if (activeRoomRef.current) sendVoiceState(activeRoomRef.current, muted, role, next)
  }, [hand, muted, role, sendVoiceState])

  useEffect(() => {
    setVoiceAdminHandler((ev) => {
      if (!activeRoomRef.current || (ev.room && ev.room !== activeRoomRef.current)) return
      if (ev.action === 'mute') {
        setMuted(true)
        localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = false })
      } else if (ev.action === 'unmute') {
        setMuted(false)
        localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = true })
      } else if (ev.action === 'promote') {
        setRole('speaker')
        setHand(false)
      } else if (ev.action === 'demote') {
        setRole('listener')
        setMuted(true)
        localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = false })
      } else if (ev.action === 'kick') {
        leave()
      }
    })
    return () => setVoiceAdminHandler(null)
  }, [leave, setVoiceAdminHandler])

  useEffect(() => {
    setRtcHandler(async (pkt) => {
      const room = activeRoomRef.current
      if (!room || (pkt.room && pkt.room !== room)) return
      const pc = getOrCreatePeer(pkt.from_uid, room)
      const sig = pkt.signal
      if (sig.type === 'offer' && sig.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: sig.sdp }))
        const answer = await pc.createAnswer()
        await pc.setLocalDescription(answer)
        sendRtcSignal(pkt.from_uid, room, { type: answer.type, sdp: answer.sdp })
      } else if (sig.type === 'answer' && sig.sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: sig.sdp }))
      } else if (sig.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)).catch(() => {})
      }
    })
    return () => setRtcHandler(null)
  }, [getOrCreatePeer, sendRtcSignal, setRtcHandler])

  useEffect(() => {
    const room = activeRoom
    if (!room) return
    const inRoom = new Set(online.filter((u) => u.voice_room === room).map((u) => u.id))
    for (const peerUid of [...peersRef.current.keys()]) {
      if (!inRoom.has(peerUid)) closePeer(peerUid)
    }
  }, [activeRoom, closePeer, online])

  useEffect(() => () => leave(), [leave])

  return { activeRoom, muted, deafened, role, hand, connecting, join, leave, toggleMute, toggleDeafen, toggleHand }
}
