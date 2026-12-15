import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { CallState } from "../types";
import { startCallRingtoneLoop } from "../utils/notificationSounds";

interface CallModalProps {
  call: CallState;
  sendSignal: (payload: Record<string, unknown>) => void;
  incomingSignalsRef: React.MutableRefObject<
    ((msg: Record<string, unknown>) => void) | null
  >;
  onClose: () => void;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

export const CallModal: React.FC<CallModalProps> = ({
  call,
  sendSignal,
  incomingSignalsRef,
  onClose,
}) => {
  const [statusText, setStatusText] = useState(
    call.direction === "incoming" ? "Incoming call..." : "Calling..."
  );
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(call.mode === "audio");
  const [accepted, setAccepted] = useState(call.direction === "outgoing");
  const [error, setError] = useState<string | null>(null);

  // Play Pakistani drama song ringtone (e.g. Kaisi Teri Khudgarzi) during ringing state
  useEffect(() => {
    if (statusText === "Ringing..." || (call.direction === "incoming" && !accepted)) {
      const stopRingtone = startCallRingtoneLoop();
      return () => {
        stopRingtone();
      };
    }
  }, [statusText, call.direction, accepted]);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);

  const cleanupMedia = () => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  };

  const setupPeerConnection = async (mode: "audio" | "video") => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        "Microphone/camera is unavailable in this preview frame. Open the app in a full browser tab to place calls."
      );
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === "video",
      });
    } catch {
      throw new Error(
        "Microphone or camera permission blocked in this view. Allow permission or open the app in a full browser tab."
      );
    }
    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }

    const pc = new RTCPeerConnection(ICE_SERVERS);
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sendSignal({
          type: "call:ice",
          targetEmail: call.peerEmail,
          chatId: call.chatId,
          mode: call.mode,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (ev) => {
      const [remoteStream] = ev.streams;
      if (remoteVideoRef.current && remoteStream) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      setStatusText("Connected");
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        setStatusText("Connected");
      } else if (
        pc.connectionState === "disconnected" ||
        pc.connectionState === "failed" ||
        pc.connectionState === "closed"
      ) {
        cleanupMedia();
        onClose();
      }
    };

    return pc;
  };

  useEffect(() => {
    incomingSignalsRef.current = async (msg) => {
      const evType = msg.type;
      if (evType === "call:reject" || evType === "call:hangup") {
        cleanupMedia();
        onClose();
        return;
      }
      if (evType === "call:answer" && pcRef.current && msg.sdp) {
        try {
          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit)
          );
          for (const cand of pendingCandidatesRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(cand));
          }
          pendingCandidatesRef.current = [];
          setStatusText("Connecting...");
        } catch {
          setError("Could not complete call handshake.");
        }
        return;
      }
      if (evType === "call:ice" && msg.candidate) {
        const cand = msg.candidate as RTCIceCandidateInit;
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => undefined);
        } else {
          pendingCandidatesRef.current.push(cand);
        }
      }
    };

    return () => {
      incomingSignalsRef.current = null;
    };
  }, [incomingSignalsRef, onClose]);

  // Start outgoing call offer immediately
  useEffect(() => {
    if (call.direction !== "outgoing") return;
    let cancelled = false;

    (async () => {
      try {
        const pc = await setupPeerConnection(call.mode);
        if (cancelled) return;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendSignal({
          type: "call:offer",
          targetEmail: call.peerEmail,
          chatId: call.chatId,
          mode: call.mode,
          sdp: offer,
        });
        setStatusText("Ringing...");
      } catch (err) {
        const errName = err instanceof DOMException ? err.name : "";
        if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
          setError("No microphone or camera device found on this device.");
        } else {
          setError(
            "Microphone or camera permission is required — allow access in your browser site settings and try again."
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      cleanupMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAcceptIncoming = async () => {
    if (!call.offerSdp) return;
    setAccepted(true);
    setStatusText("Connecting...");
    try {
      const pc = await setupPeerConnection(call.mode);
      await pc.setRemoteDescription(new RTCSessionDescription(call.offerSdp));
      for (const cand of pendingCandidatesRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      }
      pendingCandidatesRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendSignal({
        type: "call:answer",
        targetEmail: call.peerEmail,
        chatId: call.chatId,
        mode: call.mode,
        sdp: answer,
      });
    } catch (err) {
      const errName = err instanceof DOMException ? err.name : "";
      if (errName === "NotFoundError" || errName === "DevicesNotFoundError") {
        setError("No microphone or camera device found on this device.");
      } else {
        setError(
          "Microphone or camera access was denied. Please allow permission in browser settings."
        );
      }
    }
  };

  const handleHangup = () => {
    sendSignal({
      type: call.direction === "incoming" && !accepted ? "call:reject" : "call:hangup",
      targetEmail: call.peerEmail,
      chatId: call.chatId,
      mode: call.mode,
    });
    cleanupMedia();
    onClose();
  };

  const toggleMute = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const toggleCamera = () => {
    const next = !cameraOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
    >
      <div className="relative flex w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-slate-900 text-white shadow-xl border border-slate-800">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <p className="text-base font-bold">{call.peerName}</p>
            <p className="text-xs text-emerald-400">{statusText}</p>
          </div>
          <button
            type="button"
            onClick={handleHangup}
            aria-label="Close call"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-800 text-slate-300 hover:bg-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative flex min-h-[260px] items-center justify-center bg-slate-950 p-4">
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`max-h-[340px] w-full rounded-xl object-cover ${
              call.mode === "video" && accepted ? "block" : "hidden"
            }`}
          />
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className={`absolute bottom-4 right-4 h-28 w-20 rounded-lg border border-slate-700 object-cover ${
              call.mode === "video" && accepted && !cameraOff ? "block" : "hidden"
            }`}
          />

          {(call.mode === "audio" || !accepted) && (
            <div className="flex flex-col items-center gap-3 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--brand-primary)] text-2xl font-bold">
                {call.peerName.slice(0, 2).toUpperCase()}
              </div>
              <p className="text-sm text-slate-300">
                {call.mode === "video" ? "Video Call" : "Voice Call"} · {statusText}
              </p>
            </div>
          )}
        </div>

        {error && (
          <div className="bg-red-950/80 px-4 py-2 text-center text-xs text-red-200">
            {error}
          </div>
        )}

        <div className="flex items-center justify-center gap-4 border-t border-slate-800 px-5 py-4">
          {call.direction === "incoming" && !accepted ? (
            <>
              <button
                type="button"
                onClick={handleHangup}
                className="flex h-12 items-center gap-2 rounded-full bg-red-600 px-5 text-sm font-semibold text-white hover:bg-red-700"
              >
                <PhoneOff className="h-4 w-4" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={handleAcceptIncoming}
                className="flex h-12 items-center gap-2 rounded-full bg-[#25D366] px-5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <Phone className="h-4 w-4" />
                <span>Accept</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? "Unmute microphone" : "Mute microphone"}
                className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                  muted ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-white hover:bg-slate-700"
                }`}
              >
                {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>

              {call.mode === "video" && (
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={cameraOff ? "Turn camera on" : "Turn camera off"}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
                    cameraOff
                      ? "bg-amber-500 text-slate-950"
                      : "bg-slate-800 text-white hover:bg-slate-700"
                  }`}
                >
                  {cameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </button>
              )}

              <button
                type="button"
                onClick={handleHangup}
                aria-label="End call"
                className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white hover:bg-red-700"
              >
                <PhoneOff className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
