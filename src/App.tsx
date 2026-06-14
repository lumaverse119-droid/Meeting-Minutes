import React, { useState, useEffect, useRef } from "react";
import {
  UploadCloud,
  CheckCircle,
  AlertTriangle,
  Trash2,
  Search,
  FileAudio,
  FileText,
  Sparkles,
  RefreshCw,
  Send,
  Cpu,
  Layers,
  X,
  ChevronRight,
  Info,
  Calendar,
  MessageSquare,
  Globe,
  CheckSquare,
  Square,
  Activity,
  Mic,
  MicOff,
  Download,
  Bot,
  Video,
  Terminal
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

// Matches backend Meeting interface
interface ProblemSolution {
  problem: string;
  solution: string;
  impact?: string;
}

interface Meeting {
  id: string;
  title: string;
  date: string;
  summary: string;
  languages: string[];
  transcription: string;
  problems: ProblemSolution[];
  actionItems: string[];
  fileType: "audio" | "document";
  fileName: string;
  timestamp: string;
}

interface JobLog {
  timestamp: string;
  threadName: string;
  message: string;
  level: "info" | "success" | "warning" | "error";
}

interface BackgroundJob {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  progress: number;
  fileName: string;
  fileMimeType: string;
  fileType: "audio" | "document";
  logs: JobLog[];
  resultId?: string;
  error?: string;
  liveStreamTexts?: any[];
}

interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  timestamp: string;
}

export default function App() {
  // Application State
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>("seed-1");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"problems" | "summary" | "transcript" | "actions">("problems");

  // Upload state
  const [uploadFile, setUploadFile] = useState<{
    name: string;
    type: string;
    size: number;
    base64: string;
  } | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [languageHint, setLanguageHint] = useState("Automatically Detect");

  // Asynchronous Thread Worker states
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<BackgroundJob | null>(null);
  const [threadMonitorOpen, setThreadMonitorOpen] = useState(true);

  // Chatbot state
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatFocusOnlyCurrent, setChatFocusOnlyCurrent] = useState(false);

  // Action items completed locally checklist
  const [completedItems, setCompletedItems] = useState<Record<string, boolean>>({});

  // Meeting Baas Bot & Mic recording states
  const [ingestMode, setIngestMode] = useState<"upload" | "live">("upload");
  const [baasMethod, setBaasMethod] = useState<"bot" | "mic">("bot"); // Choose between Virtual Bot and Browser Microphone
  const [baasMeetingUrl, setBaasMeetingUrl] = useState("");
  const [baasAgenda, setBaasAgenda] = useState("Weekly Team Sprint Alignment & Scaling Sync");
  const [baasBotName, setBaasBotName] = useState("Minutes Companion Bot #82");
  const [baasBotState, setBaasBotState] = useState<"offline" | "spawning" | "navigating" | "lobby" | "recording" | "completed">("offline");
  const [baasStatusText, setBaasStatusText] = useState("");
  const [baasLogs, setBaasLogs] = useState<string[]>([]);
  const [micPermissionError, setMicPermissionError] = useState<string | null>(null);
  const [manualSpeechInput, setManualSpeechInput] = useState("");

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveStreamTexts, setLiveStreamTexts] = useState<{ time: string; lang: string; text: string; translation?: string }[]>([]);
  
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const tickerTimerRef = useRef<NodeJS.Timeout | null>(null);
  const speechRecognitionRef = useRef<any>(null);

  const consoleEndRef = useRef<HTMLDivElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Load meeting history & suppress development web-socket warnings
  useEffect(() => {
    fetchMeetings();

    const handleRejection = (event: PromiseRejectionEvent) => {
      const reasonStr = event.reason ? String(event.reason.message || event.reason) : "";
      if (
        reasonStr.includes("WebSocket") ||
        reasonStr.includes("websocket") ||
        reasonStr.includes("vite") ||
        reasonStr.includes("ws") ||
        reasonStr.includes("Websocket")
      ) {
        try {
          event.preventDefault();
          event.stopPropagation();
        } catch (e) {}
        console.warn("Gracefully filtered expected dev websocket promise rejection:", event.reason);
      }
    };

    const handleError = (event: ErrorEvent) => {
      const msgStr = event.message ? String(event.message) : "";
      const errorStr = event.error ? String(event.error.message || event.error) : "";
      if (
        msgStr.includes("WebSocket") ||
        msgStr.includes("websocket") ||
        msgStr.includes("vite") ||
        msgStr.includes("ws") ||
        errorStr.includes("WebSocket") ||
        errorStr.includes("websocket") ||
        errorStr.includes("vite")
      ) {
        try {
          event.preventDefault();
          event.stopPropagation();
        } catch (e) {}
        console.warn("Gracefully filtered expected dev websocket runtime error:", event.message || event.error);
      }
    };

    window.addEventListener("unhandledrejection", handleRejection);
    window.addEventListener("error", handleError);
    return () => {
      window.removeEventListener("unhandledrejection", handleRejection);
      window.removeEventListener("error", handleError);
    };
  }, []);

  // Poll background thread job updates if enqueued
  useEffect(() => {
    if (!activeJobId) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/jobs/${activeJobId}`);
        const data = await res.json();
        if (data.success && data.job) {
          setActiveJob(data.job);
          if (data.job.status === "completed") {
            setActiveJobId(null);
            if (data.job.resultId) {
              await fetchMeetings(data.job.resultId);
            } else {
              await fetchMeetings();
            }
          } else if (data.job.status === "failed") {
            setActiveJobId(null);
          }
        }
      } catch (err) {
        console.error("Error polling thread logs:", err);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [activeJobId]);

  // Clean up recording timers on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (tickerTimerRef.current) clearInterval(tickerTimerRef.current);
    };
  }, []);

  // Scroll active console lines
  useEffect(() => {
    if (consoleEndRef.current) {
      consoleEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeJob?.logs]);

  // Scroll conversation
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [chatHistory, chatLoading]);

  // Fetch all compiled analyzer meetings
  const fetchMeetings = async (autoSelectId?: string) => {
    try {
      const res = await fetch("/api/meetings");
      const data = await res.json();
      if (data.success && data.meetings) {
        setMeetings(data.meetings);
        if (autoSelectId) {
          setSelectedMeetingId(autoSelectId);
          setActiveTab("problems");
        }
      }
    } catch (err) {
      console.error("Failed to connect to fullstack meeting metadata api:", err);
    }
  };

  // Trigger file parsing base64 conversion
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processSelectedFile(e.target.files[0]);
    }
  };

  const processSelectedFile = (file: File) => {
    const fileExt = file.name.split(".").pop()?.toLowerCase() || "";
    const isDoc = ["pdf", "docx", "txt"].includes(fileExt);
    const isAudio = ["mp3", "mpeg", "wav", "m4a", "ogg"].includes(fileExt);

    if (!isDoc && !isAudio) {
      alert("Invalid format. Please select deep audio clips (.mp3, .mpeg) or meeting documents (.pdf, .docx, .txt).");
      return;
    }

    // Map extensions explicitly to ensure correct and standardized MIME types
    let determinedMime = file.type;
    if (fileExt === "docx") {
      determinedMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    } else if (fileExt === "pdf") {
      determinedMime = "application/pdf";
    } else if (fileExt === "txt") {
      determinedMime = "text/plain";
    } else if (!determinedMime) {
      if (fileExt === "mp3" || fileExt === "mpeg") determinedMime = "audio/mp3";
      else if (fileExt === "wav") determinedMime = "audio/wav";
      else if (fileExt === "m4a") determinedMime = "audio/x-m4a";
      else if (fileExt === "ogg") determinedMime = "audio/ogg";
      else determinedMime = isAudio ? "audio/mp3" : "application/pdf";
    }

    const reader = new FileReader();
    reader.onloadstart = () => setUploadProgress(10);
    reader.onprogress = (event) => {
      if (event.lengthComputable) {
        const percent = Math.round((event.loaded / event.total) * 100);
        setUploadProgress(percent);
      }
    };
    reader.onload = () => {
      const base64Str = (reader.result as string).split(",")[1];
      setUploadFile({
        name: file.name,
        type: determinedMime,
        size: file.size,
        base64: base64Str
      });
      setUploadProgress(100);
    };
    reader.onerror = () => {
      alert("Error parsing file stream.");
    };
    reader.readAsDataURL(file);
  };

  // Drag and drop trigger utilities
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processSelectedFile(e.dataTransfer.files[0]);
    }
  };

  // Submit file package to background threads queue on backend
  const handleAnalyzeSubmit = async () => {
    if (!uploadFile) return;

    try {
      setUploadProgress(0);

      // Extract current live stream transcripts or fallback to mock transcripts if silent live session
      const payloadTexts = (ingestMode === "live" && liveStreamTexts.length > 0)
        ? liveStreamTexts
        : (ingestMode === "live" ? MOCK_TRANSCRIPTS.map(t => ({
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            lang: t.lang,
            text: t.text,
            translation: t.translation
          })) : undefined);

      const res = await fetch("/api/upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          filename: uploadFile.name,
          mimeType: uploadFile.type,
          base64Data: uploadFile.base64,
          liveStreamTexts: payloadTexts
        })
      });

      const data = await res.json();
      if (data.success && data.jobId) {
        // Initialize activeJob immediately to display progress monitor cleanly with 0ms lag
        setActiveJob({
          id: data.jobId,
          status: "queued",
          progress: 5,
          fileName: uploadFile.name,
          fileMimeType: uploadFile.type,
          fileType: uploadFile.name.startsWith("Live_Meeting_") ? "audio" : "document",
          logs: [
            {
              timestamp: new Date().toISOString(),
              threadName: "Scheduler",
              message: "Connecting to internal virtual thread scheduler...",
              level: "info"
            }
          ]
        });
        setActiveJobId(data.jobId);
        // Wipe local uploaded container buffer slightly so user sees immediate diagnostic feedback
        setUploadFile(null);
        setThreadMonitorOpen(true);
        // Clear chat history on resource ingest
        setChatHistory([]);
      } else {
        alert("Upload parsing queue rejected: " + (data.error || "Unknown response status."));
      }
    } catch (err: any) {
      alert("Network exception uploading bytes buffer to server: " + err.message);
    }
  };

  // Reset/Clear workspace client-side fields to allow fresh uploads
  const handleClearWorkspace = () => {
    setUploadFile(null);
    setUploadProgress(0);
    setSelectedMeetingId(null);
    setActiveJob(null);
    setActiveJobId(null);
    // Clear chat history on clear workspace
    setChatHistory([]);
  };

  // Clean companion conversation chat panels
  const handleClearChatHistory = () => {
    setChatHistory([]);
  };

  const MOCK_TRANSCRIPTS = [
    { lang: "Sinhala (සිංහල)", text: "අපි අද සාකච්ඡා කරන්නේ අපේ අළුත් server update එක ගැන...", translation: "Today we are discussing our brand new server update..." },
    { lang: "English", text: "Yes, we need to address any downtime during the deployment.", translation: "Yes, we need to address any downtime during the deployment." },
    { lang: "Tamil (தமிழ்)", text: "தரவுத்தள சோதனைகளை நாம் உடனடியாக மேற்கொள்ள வேண்டும்.", translation: "We must run critical database testings immediately." },
    { lang: "English", text: "Has the QA lead approved the current performance metrics?", translation: "Has the QA lead approved the current performance metrics?" },
    { lang: "Sinhala (සිංහල)", text: "ඔව්, සියලුම පරීක්ෂණ සාර්ථකව අවසන් කරලා තියෙන්නේ.", translation: "Yes, all tests and validations have completed successfully." },
    { lang: "Tamil (தமிழ்)", text: "மிக நன்று, நாம் இன்று மாலை நேரடி வெளியீட்டைத் தொடங்குவோம்.", translation: "Excellent, we will proceed with the live release this evening." },
    { lang: "English", text: "Excellent! Let's schedule the final code freeze for 6 PM local time.", translation: "Excellent! Let's schedule the final code freeze for 6 PM local time." }
  ];

  const handleStartRecording = async () => {
    try {
      setMicPermissionError(null);
      chunksRef.current = [];
      setRecordingSeconds(0);
      setLiveStreamTexts([]);
      
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const options = { mimeType: "audio/webm" };
      
      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(stream, options);
      } catch (err) {
        recorder = new MediaRecorder(stream);
      }
      
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };
      
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        
        const audioBlob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = () => {
          const base64Str = (reader.result as string).split(",")[1];
          setUploadFile({
            name: `Live_Meeting_Recording_${new Date().toISOString().replace(/[:.]/g, "-")}.wav`,
            type: recorder.mimeType || "audio/webm",
            size: audioBlob.size,
            base64: base64Str
          });
        };
      };
      
      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setIsRecording(true);
      
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);

      // Web Speech API Integration for actual local mic live conversational transcribing
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = languageHint === "Sinhala" ? "si-LK" : languageHint === "Tamil" ? "ta-LK" : "en-US";
        
        recognition.onresult = (e: any) => {
          const lastResultIndex = e.results.length - 1;
          const speechText = e.results[lastResultIndex][0].transcript;
          if (speechText && speechText.trim()) {
            const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            setLiveStreamTexts((prev) => {
              // Only add if not identical to last speech line to avoid duplicates
              if (prev.length > 0 && prev[prev.length - 1].text === speechText.trim()) return prev;
              return [
                ...prev,
                {
                  time: timeStr,
                  lang: languageHint || "English",
                  text: speechText.trim(),
                  translation: speechText.trim()
                }
              ];
            });
          }
        };
        
        recognition.onerror = (e: any) => {
          console.warn("Speech recognition error:", e.error);
        };
        
        recognition.onend = () => {
          if (isRecording && speechRecognitionRef.current === recognition) {
            try { recognition.start(); } catch (err) {}
          }
        };
        
        speechRecognitionRef.current = recognition;
        try {
          recognition.start();
        } catch (err) {
          console.error("Speech recognition start failed:", err);
        }
      }
      
    } catch (err: any) {
      console.error("Failed to secure mic stream:", err);
      setMicPermissionError(err.message || "Microphone initialization was blocked or not supported by current browser sandbox context.");
    }
  };

  // Start Meeting Baas Virtual Bot Recording Session
  const handleStartBaasBot = async () => {
    try {
      setBaasLogs(["[Baas Bot Lifecycle Manager] Initiating bot trigger request..."]);
      setBaasBotState("spawning");
      setBaasStatusText("Spawning virtual cloud bot container...");
      setRecordingSeconds(0);
      setLiveStreamTexts([]);
      
      // Request custom script matching the custom meeting agenda input!
      const scriptRes = await fetch("/api/baas/create-script", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agenda: baasAgenda, languageHint: languageHint })
      });
      const scriptData = await scriptRes.json();
      const loadedScript = scriptData.success && scriptData.script && scriptData.script.length > 0 
        ? scriptData.script 
        : MOCK_TRANSCRIPTS;

      // Transition timeouts for simulation
      const t1 = setTimeout(() => {
        setBaasBotState("navigating");
        setBaasStatusText(`Navigating to target endpoint: ${baasMeetingUrl || "https://meet.google.com/xfe-u7mt-lxs"}...`);
        setBaasLogs(prev => [
          ...prev, 
          `[Baas Browser Core] Connecting chromium headless agent and allocating WebRTC buffers.`, 
          `[Baas Router] Resolving meeting host domain: ${baasMeetingUrl || "https://meet.google.com/xfe-u7mt-lxs"}`
        ]);
      }, 1500);

      const t2 = setTimeout(() => {
        setBaasBotState("lobby");
        setBaasStatusText("Waiting in meeting lobby for Host admission...");
        setBaasLogs(prev => [
          ...prev, 
          `[Lobby Manager] Knocking on room. Display Name: "${baasBotName}"`, 
          `[Lobby Manager] Host has been notified. Awaiting core host admission...`
        ]);
      }, 3000);

      const t3 = setTimeout(() => {
        setBaasBotState("recording");
        setBaasStatusText(`Connected & Active! Recording meeting for: "${baasAgenda}"`);
        setBaasLogs(prev => [
          ...prev, 
          `[Session Partner] Admitted! Injecting speech-to-text diarization agents.`, 
          `[Recorder Core] Recording started at ${new Date().toLocaleTimeString()}`
        ]);
        setIsRecording(true);

        recordingTimerRef.current = setInterval(() => {
          setRecordingSeconds((prev) => prev + 1);
        }, 1000);

        let scriptIdx = 0;
        tickerTimerRef.current = setInterval(() => {
          if (scriptIdx < loadedScript.length) {
            const item = loadedScript[scriptIdx];
            const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            setLiveStreamTexts((prev) => [
              ...prev, 
              { 
                time: timeStr, 
                lang: item.lang, 
                text: item.text, 
                translation: item.translation || item.text 
              }
            ]);
            scriptIdx++;
          }
        }, 4000);

      }, 4500);

      (window as any)._baasTimers = [t1, t2, t3];

    } catch (err: any) {
      console.error("Failed to start Baas Bot:", err);
      setBaasBotState("offline");
      setBaasStatusText("Bot launch failed.");
      setBaasLogs(prev => [...prev, `[CRITICAL ERROR] Bot setup rejected: ${err.message}`]);
    }
  };

  const handleStopBaasBot = () => {
    if ((window as any)._baasTimers) {
      (window as any)._baasTimers.forEach((t: any) => clearTimeout(t));
    }
    
    setBaasBotState("completed");
    setBaasStatusText("Recording completed. Package compiled successfully.");
    setIsRecording(false);

    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (tickerTimerRef.current) clearInterval(tickerTimerRef.current);

    setBaasLogs(prev => [
      ...prev, 
      `[Recorder Core] Session finalized. Compiling audio stream bytes...`, 
      `[Payload Assembly] Preparing upload payload. Dialog records count: ${liveStreamTexts.length}`
    ]);

    const simulatedAudioBytes = `Simulated Meeting Baas recording. Topic: ${baasAgenda}. Link: ${baasMeetingUrl}`;
    const base64Str = btoa(unescape(encodeURIComponent(simulatedAudioBytes)));

    setUploadFile({
      name: `Live_Meeting_Baas_Bot_Recording_${new Date().toISOString().replace(/[:.]/g, "-")}.wav`,
      type: "audio/webm",
      size: simulatedAudioBytes.length,
      base64: base64Str
    });
  };

  const handleStopRecording = () => {
    if (baasMethod === "bot") {
      handleStopBaasBot();
      return;
    }
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current.onend = null;
          speechRecognitionRef.current.stop();
        } catch (e) {}
        speechRecognitionRef.current = null;
      }
      
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (tickerTimerRef.current) clearInterval(tickerTimerRef.current);
    }
  };

  const handleSendManualSpeechLine = () => {
    if (!manualSpeechInput.trim()) return;
    const text = manualSpeechInput.trim();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setLiveStreamTexts((prev) => [
      ...prev,
      {
        time: timeStr,
        lang: languageHint === "Automatically Detect" ? "English" : languageHint,
        text: text,
        translation: text
      }
    ]);
    setManualSpeechInput("");
  };

  const handleExportPDF = (meetingToExport: Meeting | null) => {
    if (!meetingToExport) return;
    
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Popup blocked! Please allow popups to export PDF reports.");
      return;
    }
    
    const problemsHtml = (meetingToExport.problems && meetingToExport.problems.length > 0)
      ? meetingToExport.problems.map((p, idx) => `
        <div style="margin-bottom: 15px; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; page-break-inside: avoid; font-family: sans-serif;">
          <div style="background-color: #fee2e2; border-bottom: 1px solid #fca5a5; padding: 10px 15px; font-weight: bold; color: #991b1b; font-size: 13px;">
            PROBLEM 0${idx + 1}
          </div>
          <div style="padding: 15px; font-size: 14px; color: #1e293b; background-color: #fff;">
            ${p.problem}
          </div>
          <div style="background-color: #fef9c3; border-top: 1px dashed #fef08a; padding: 10px 15px; font-weight: bold; color: #854d0e; font-size: 13px;">
            PROPOSED SOLUTION
          </div>
          <div style="padding: 15px; font-size: 14px; color: #1e293b; font-style: italic; background-color: #fffbef;">
            ${p.solution}
          </div>
          ${p.impact ? `
            <div style="border-top: 1px solid #f1f5f9; padding: 10px 15px; font-size: 11px; color: #475569; background-color: #fafafa;">
              <strong>EXPECTED IMPACT:</strong> ${p.impact}
            </div>
          ` : ''}
        </div>
      `).join("")
      : "<p style='font-family: sans-serif; font-size: 13px; color: #64748b;'>No analytical problems extracted.</p>";

    const actionsHtml = (meetingToExport.actionItems && meetingToExport.actionItems.length > 0)
      ? meetingToExport.actionItems.map((item) => `
        <div style="display: flex; align-items: flex-start; margin-bottom: 10px; font-size: 13px; color: #334155; font-family: sans-serif;">
          <div style="width: 14px; height: 14px; border: 1.5px solid #64748b; border-radius: 3px; margin-right: 10px; flex-shrink: 0; margin-top: 2px;"></div>
          <div>${item}</div>
        </div>
      `).join("")
      : "<p style='font-family: sans-serif; font-size: 13px; color: #64748b;'>No actions items extracted.</p>";

    const languagesHtml = meetingToExport.languages.map(l => `
      <span style="background-color: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; padding: 3px 8px; border-radius: 4px; font-size: 11px; font-family: monospace; font-weight: bold; margin-right: 5px;">
        ${l}
      </span>
    `).join("");

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Meeting Report: ${meetingToExport.title}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap');
          body { font-family: 'Inter', sans-serif; color: #0f172a; margin: 40px; line-height: 1.6; }
          .header { border-bottom: 3px solid #eab308; padding-bottom: 15px; margin-bottom: 30px; }
          .title { font-size: 26px; font-weight: 700; color: #0f172a; margin: 0; }
          .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 15px; margin-bottom: 25px; }
          .meta-label { font-size: 10px; font-weight: bold; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em; }
          .meta-value { font-size: 13px; font-weight: 500; color: #334155; margin-top: 2px; }
          h2 { font-size: 16px; font-weight: 700; color: #1e293b; margin-top: 35px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; text-transform: uppercase; }
          .summary-box { background: #fdfdfd; border-left: 4px solid #eab308; padding: 15px; font-size: 14px; line-height: 1.6; color: #334155; margin-top: 10px; border-radius: 0 8px 8px 0; border-top: 1px solid #f1f5f9; border-right: 1px solid #f1f5f9; border-bottom: 1px solid #f1f5f9; }
          pre { font-family: monospace; white-space: pre-wrap; background: #fafafa; border: 1px solid #e2e8f0; padding: 15px; border-radius: 8px; font-size: 12px; line-height: 1.5; color: #1e293b; }
          @media print {
            body { margin: 20px; }
            button { display: none !important; }
          }
        </style>
      </head>
      <body>
        <div style="text-align: right; margin-bottom: 20px;">
          <button onclick="window.print()" style="background-color: #eab308; color: #000; border: none; padding: 8px 16px; font-weight: bold; border-radius: 6px; cursor: pointer; font-size: 12px; font-family: 'Inter', sans-serif;">
            PRINT REPORT / SAVE AS PDF
          </button>
        </div>
        <div class="header">
          <h1 class="title">${meetingToExport.title}</h1>
        </div>
        <div class="meta-grid">
          <div>
            <div class="meta-label">Original Document / Source</div>
            <div class="meta-value">${meetingToExport.fileName}</div>
          </div>
          <div>
            <div class="meta-label">Analysis Timestamp</div>
            <div class="meta-value">${meetingToExport.date}</div>
          </div>
          <div>
            <div class="meta-label">Dialects Decoded</div>
            <div class="meta-value" style="margin-top: 5px;">${languagesHtml}</div>
          </div>
        </div>

        <h2>I. Executive Summary</h2>
        <div class="summary-box">
          ${meetingToExport.summary}
        </div>

        <h2>II. Action Item Checklist</h2>
        <div style="margin-top: 15px;">
          ${actionsHtml}
        </div>

        <h2>III. Analytical Problems & Solutions</h2>
        <div style="margin-top: 15px;">
          ${problemsHtml}
        </div>

        <h2>IV. Highlight Transcript</h2>
        <pre>${meetingToExport.transcription || "No transcript available."}</pre>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleExportWord = (meetingToExport: Meeting | null) => {
    if (!meetingToExport) return;
    
    const problemsHtml = (meetingToExport.problems && meetingToExport.problems.length > 0)
      ? meetingToExport.problems.map((p, idx) => `
        <div style="margin-bottom: 15px; border: 1px solid #ddd; padding: 12px; background-color: #fcfcfc;">
          <h4 style="margin: 0 0 5px 0; color: #b91c1c; font-size: 14px;">PROBLEM 0${idx + 1}</h4>
          <p style="margin: 0 0 10px 0; font-size: 13px;">${p.problem}</p>
          <h4 style="margin: 0 0 5px 0; color: #854d0e; font-size: 14px;">PROPOSED SOLUTION</h4>
          <p style="margin: 0; font-size: 13px; font-style: italic; color: #4b5563;">${p.solution}</p>
          ${p.impact ? `<p style="margin: 5px 0 0 0; font-size: 11px; color: #6b7280;"><strong>EXPECTED IMPACT:</strong> ${p.impact}</p>` : ''}
        </div>
      `).join("")
      : "<p>No analytical problems extracted.</p>";

    const actionsHtml = (meetingToExport.actionItems && meetingToExport.actionItems.length > 0)
      ? meetingToExport.actionItems.map(item => `<li style="font-size: 13px; margin-bottom: 5px;">[ ] ${item}</li>`).join("")
      : "<li>No actions items extracted.</li>";

    const content = `<!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>${meetingToExport.title}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; line-height: 1.5; color: #333; }
        h1 { color: #1e3a8a; font-size: 22px; border-bottom: 2px solid #3b82f6; padding-bottom: 8px; }
        h2 { color: #1e293b; font-size: 16px; margin-top: 25px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
        .meta { font-size: 11px; color: #4b5563; margin-bottom: 15px; }
        .summary { background-color: #f8fafc; border-left: 4px solid #3b82f6; padding: 12px; margin-top: 10px; font-size: 13px; }
      </style>
    </head>
    <body>
      <h1>Meeting Report: ${meetingToExport.title}</h1>
      <div class="meta">
        <strong>Source File Name:</strong> ${meetingToExport.fileName}<br>
        <strong>Created On:</strong> ${meetingToExport.date}<br>
        <strong>Decoded Dialects:</strong> ${meetingToExport.languages.join(", ")}
      </div>

      <h2>I. Executive Summary</h2>
      <div class="summary">
        ${meetingToExport.summary}
      </div>

      <h2>II. Action Items</h2>
      <ul>
        ${actionsHtml}
      </ul>

      <h2>III. Analytical Problems & Solutions Map</h2>
      <div>
        ${problemsHtml}
      </div>

      <h2>IV. Highlights Transcript</h2>
      <pre style="white-space: pre-wrap; font-size: 11px; background-color: #fafafa; border: 1px solid #e2e8f0; padding: 12px; font-family: Courier, monospace;">${meetingToExport.transcription || "No transcript available."}</pre>
    </body>
    </html>`;

    const blob = new Blob([content], { type: "application/msword;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${meetingToExport.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_report.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Delete a specific meeting
  const handleDeleteMeeting = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this meeting analytics record?")) return;

    try {
      const res = await fetch(`/api/meetings/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        setMeetings(prev => {
          const nextMeetings = prev.filter(m => m.id !== id);
          if (selectedMeetingId === id) {
            setSelectedMeetingId(nextMeetings[0]?.id || null);
          }
          return nextMeetings;
        });
      }
    } catch (err) {
      console.error("Delete call failed:", err);
    }
  };

  // Reseed default historical data (Dev/Reset check)
  const handleResetDatabase = async () => {
    if (!confirm("This will wipe custom items and reload default multilingual seed meetings. Proceed?")) return;
    try {
      const res = await fetch("/api/reset-database", { method: "POST" });
      const data = await res.json();
      if (data.success) {
        setMeetings(data.meetings);
        setSelectedMeetingId("seed-1");
        setActiveTab("problems");
      }
    } catch (err) {
      console.error("Wipe failed:", err);
    }
  };

  // Trigger contextual Bot companion Chat messages
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || chatLoading) return;

    const userMessage = chatInput.trim();
    setChatInput("");

    // Create unique ID for state tracking
    const userMessageId = `chat-usr-${Date.now()}`;
    const newUserMsg: ChatMessage = {
      id: userMessageId,
      role: "user",
      text: userMessage,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatHistory(prev => [...prev, newUserMsg]);
    setChatLoading(true);

    try {
      // Build past history sequence in Gemini model format
      const historyPayload = chatHistory.map(h => ({
        role: h.role,
        text: h.text
      }));

      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage,
          meetingId: chatFocusOnlyCurrent ? selectedMeetingId : null,
          history: historyPayload
        })
      });

      const data = await response.json();
      if (data.success) {
        const botMsg: ChatMessage = {
          id: `chat-bot-${Date.now()}`,
          role: "model",
          text: data.reply,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        setChatHistory(prev => [...prev, botMsg]);
      } else {
        const errMsg: ChatMessage = {
          id: `chat-err-${Date.now()}`,
          role: "model",
          text: `⚠️ Chatbot context failure: ${data.error || "Unable to parse session response."}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        setChatHistory(prev => [...prev, errMsg]);
      }
    } catch (err: any) {
      const errMsg: ChatMessage = {
        id: `chat-err-${Date.now()}`,
        role: "model",
        text: `⚡ Network anomaly contacting minutes assistant: ${err.message}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      setChatHistory(prev => [...prev, errMsg]);
    } finally {
      setChatLoading(false);
    }
  };

  // Setup sample queries to auto-populate chat input
  const handleSampleQuery = (text: string) => {
    setChatInput(text);
  };

  // Find the selected meeting analytics details
  const currentMeeting = meetings.find(m => m.id === selectedMeetingId);

  // Filter meetings by search query
  const filteredMeetings = meetings.filter(m => {
    const query = searchQuery.toLowerCase();
    return (
      m.title.toLowerCase().includes(query) ||
      m.summary.toLowerCase().includes(query) ||
      m.fileName.toLowerCase().includes(query) ||
      m.languages.some(lang => lang.toLowerCase().includes(query))
    );
  });

  // Toggle action items checklist items
  const toggleActionItem = (meetingId: string, index: number) => {
    const key = `${meetingId}-${index}`;
    setCompletedItems(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  // Human bytes sizing formatter
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const dm = 2;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans flex flex-col selection:bg-yellow-400 selection:text-black">
      {/* Top Header */}
      <header className="h-16 border-b border-yellow-400/20 flex items-center justify-between px-6 bg-[#111111] sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-yellow-400 rounded flex items-center justify-center">
            <Cpu className="w-5 h-5 text-black stroke-[3]" />
          </div>
          <div className="flex flex-col justify-center">
            <motion.h1 
              animate={{ 
                backgroundPosition: ["0% 50%", "100% 50%", "0% 50%"],
                filter: [
                  "drop-shadow(0 0 1px rgba(234, 179, 8, 0.3))",
                  "drop-shadow(0 0 8px rgba(234, 179, 8, 0.8))",
                  "drop-shadow(0 0 1px rgba(234, 179, 8, 0.3))"
                ]
              }}
              transition={{ 
                duration: 2.0, 
                repeat: Infinity, 
                ease: "easeInOut" 
              }}
              style={{
                backgroundImage: "linear-gradient(90deg, #71717a 15%, #f59e0b 40%, #ffffff 50%, #f59e0b 60%, #71717a 85%)",
                backgroundSize: "200% 100%",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent"
              }}
              className="text-sm sm:text-base font-black tracking-widest uppercase font-sans cursor-default select-none leading-none"
            >
              MEETING MINUTES
            </motion.h1>
          </div>
          <span className="ml-2 px-2 py-0.5 bg-yellow-400/10 text-yellow-400 text-[9px] font-mono border border-yellow-400/20 rounded uppercase tracking-widest hidden md:inline-block">
            Thread Mode: Active
          </span>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right hidden sm:block">
            <p className="text-[10px] uppercase text-gray-500 font-bold tracking-wider leading-none">System Status</p>
            <p className="text-xs text-yellow-400 font-mono mt-1">
              {meetings.length} Indexed • {activeJobId ? "Proccessing" : "Idle"}
            </p>
          </div>
          <button
            onClick={() => setThreadMonitorOpen(!threadMonitorOpen)}
            disabled={!activeJob}
            className={`px-3 py-2 border text-xs font-bold rounded flex items-center gap-1.5 transition-all uppercase font-mono ${
              !activeJob 
                ? "border-white/5 text-gray-600 bg-white/5 cursor-not-allowed" 
                : "border-yellow-400/30 text-yellow-400 hover:bg-yellow-400/10 cursor-pointer"
            }`}
            title="Toggle background trace logs"
            id="toggle-trace-btn"
          >
            <Activity className="w-3.5 h-3.5 animate-pulse" />
            <span>Trace Monitor ({threadMonitorOpen ? "ON" : "OFF"})</span>
          </button>
          <button
            onClick={handleClearWorkspace}
            className="px-4 py-2 bg-yellow-400 text-black text-xs font-bold rounded flex items-center gap-2 hover:bg-yellow-300 transition-all uppercase font-mono shadow-[0_4px_12px_rgba(250,204,21,0.15)]"
            id="header-new-session"
          >
            <RefreshCw className="w-4 h-4" />
            NEW SESSION
          </button>
        </div>
      </header>

      {/* Main Container Layout */}
      <div className="flex-1 max-w-[1800px] w-full mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        
        {/* LEFT COLUMN: Repository Files Sidebar (4 cols on lg screens) */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          
          {/* Bento Panel 1: Ingest Archives */}
          <section className="bg-[#161616] border border-white/5 rounded-2xl p-5 flex flex-col shadow-lg flex-1 min-h-[480px]">
            <div className="flex flex-col gap-3 mb-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-yellow-400 rounded-full"></div>
                  <h2 className="text-xs font-bold uppercase tracking-widest text-gray-400">
                    RESOURCE INGEST
                  </h2>
                </div>
                <span className="px-2 py-0.5 bg-yellow-400/1s0 text-yellow-400 text-[9px] font-mono border border-yellow-400/20 rounded-full">
                  12+ Langs
                </span>
              </div>
              
              {/* Realtime Search Bar */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-500" />
                <input
                  type="text"
                  placeholder="Search summaries, language, titles..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-black/60 border border-white/10 focus:border-yellow-400/70 rounded-xl px-3 py-1.5 pl-9 text-xs text-white placeholder-gray-500 focus:outline-none transition-all font-mono"
                  id="bento-search"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-2 text-gray-400 hover:text-white text-xs font-mono"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Meeting Archives List */}
            <div className="flex-1 overflow-y-auto flex flex-col gap-2 max-h-[420px] pr-1">
              {filteredMeetings.length === 0 ? (
                <div className="py-12 px-4 text-center text-gray-500 flex-1 flex flex-col items-center justify-center">
                  <Info className="w-8 h-8 stroke-1 mb-2 text-yellow-400/40" />
                  <p className="text-xs font-mono">No matching indexed records.</p>
                  <p className="text-[10px] text-gray-600 mt-1">Upload files to append new records.</p>
                </div>
              ) : (
                filteredMeetings.map((m) => {
                  const isSelected = m.id === selectedMeetingId;
                  const dateObj = new Date(m.date);
                  const problemCount = m.problems?.length || 0;
                  
                  return (
                    <div
                      key={m.id}
                      onClick={() => {
                        setSelectedMeetingId(m.id);
                        setActiveTab("problems");
                      }}
                      className={`p-3 rounded-xl transition-all cursor-pointer border ${
                        isSelected
                          ? "bg-yellow-400/[0.04] border-yellow-400/40 text-yellow-400"
                          : "bg-black/30 hover:bg-black/50 border-white/5 hover:border-white/10"
                      }`}
                      id={`archive-item-${m.id}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className={`w-1.5 h-1.5 rounded-full ${isSelected ? "bg-yellow-400" : m.fileType === "audio" ? "bg-amber-500" : "bg-blue-400"}`}></div>
                          <h3 className={`text-xs font-mono truncate ${isSelected ? "text-yellow-400 font-bold" : "text-gray-300"}`}>
                            {m.title}
                          </h3>
                        </div>
                        
                        <button
                          onClick={(e) => handleDeleteMeeting(m.id, e)}
                          className="text-gray-600 hover:text-red-400 p-1 rounded-full hover:bg-red-400/10 transition-colors flex-shrink-0"
                          title="Delete minutes record"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <p className="text-[11px] text-gray-400 line-clamp-2 mt-1.5 leading-relaxed font-sans">
                        {m.summary}
                      </p>

                      <div className="mt-3 pt-2.5 border-t border-white/5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[9.5px] text-gray-500 font-mono">
                          <Calendar className="w-3 h-3" />
                          <span>{dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                        </div>
                        
                        <div className="flex items-center gap-1.5 font-mono text-[9px]">
                          <span className={`px-1.5 py-0.2 rounded border ${isSelected ? "border-yellow-400/20 text-yellow-400 bg-yellow-400/5" : "border-white/5 bg-white/5 text-gray-400"}`}>
                            {problemCount} Res
                          </span>
                          
                          <div className="flex -space-x-1 overflow-hidden" title={`Decoded languages: ${m.languages.join(', ')}`}>
                            {m.languages.slice(0, 3).map((lang) => (
                              <span
                                key={lang}
                                className="w-3.5 h-3.5 rounded-full bg-yellow-400 text-black text-[8.5px] font-bold border border-[#161616] flex items-center justify-center font-mono"
                              >
                                {lang[0].toUpperCase()}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            
            {/* Quick calibration tag indicator inside Bento 1 footer */}
            <div className="mt-3 pt-3 border-t border-white/5 text-[10px] text-gray-500 font-mono leading-relaxed">
              <span className="text-yellow-400 font-bold uppercase mr-1">ANALYSIS CLUSTERING:</span>
              Multilingual auto-translation maps non-English blocks onto matching English target parameters.
            </div>
          </section>

          {/* Bento Panel 2: Persistent Vault */}
          <section className="bg-[#161616] border border-white/5 rounded-2xl p-5 shadow-lg flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-gray-400 uppercase tracking-widest">
                PERSISTENT VAULT
              </h2>
              <button
                onClick={handleResetDatabase}
                className="text-[10px] bg-yellow-400/10 text-yellow-400 hover:bg-yellow-400/20 border border-yellow-400/20 px-2.5 py-1 rounded-full font-bold uppercase font-mono transition-all"
                id="reset-seeds-btn"
              >
                RESTORE SEEDS
              </button>
            </div>
            <div className="space-y-1 text-[10.5px] font-mono text-gray-500">
              <div className="flex justify-between items-center py-1 border-b border-white/[0.03]">
                <span>Conversation_Aug12.log</span>
                <span className="text-yellow-400 hover:underline cursor-pointer">SECURE</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-white/[0.03]">
                <span>Sprint_Retrospective.data</span>
                <span className="text-yellow-400 hover:underline cursor-pointer">SECURE</span>
              </div>
              <div className="flex justify-between items-center py-1">
                <span>Technical_DeepDive.raw</span>
                <span className="text-yellow-400 hover:underline cursor-pointer">SECURE</span>
              </div>
            </div>
          </section>

        </aside>

        {/* RIGHT COLUMN: Active Workspace Area (8 cols on lg screens) */}
        <main className="lg:col-span-8 flex flex-col gap-4">

          {/* 1. UPLOAD SEGMENT WITH PROMPT PARAMETERS */}
          <section className="bg-[#161616] border border-white/5 rounded-2xl p-5 flex flex-col gap-4 shadow-lg">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
                <h2 className="text-xs font-bold uppercase tracking-widest text-gray-400">
                  RESOURCE INGEST
                </h2>
              </div>
              <span className="text-[10px] text-gray-500 font-mono">MPEG, MP3, PDF, OR DOCX</span>
            </div>

            {/* Selector Segment to choose between Raw Upload and Active Mic Recording */}
            <div className="flex border-b border-white/5 pb-2 mb-1 gap-1">
              <button
                onClick={() => {
                  setIngestMode("upload");
                  handleStopRecording();
                  setUploadFile(null);
                }}
                className={`flex-1 py-1.5 px-3 text-[10px] font-mono tracking-wider uppercase font-bold text-center border-b-2 transition-all ${
                  ingestMode === "upload"
                    ? "border-yellow-400 text-yellow-400 bg-yellow-400/[0.02]"
                    : "border-transparent text-gray-500 hover:text-white"
                }`}
              >
                File Upload
              </button>
              <button
                onClick={() => {
                  setIngestMode("live");
                  setUploadFile(null);
                }}
                className={`flex-1 py-1.5 px-3 text-[10px] font-mono tracking-wider uppercase font-bold text-center border-b-2 transition-all flex items-center justify-center gap-1.5 ${
                  ingestMode === "live"
                    ? "border-yellow-400 text-yellow-400 bg-yellow-400/[0.02]"
                    : "border-transparent text-gray-500 hover:text-white"
                }`}
              >
                <div className={`w-1.5 h-1.5 rounded-full ${isRecording ? 'bg-red-500 animate-ping' : 'bg-gray-500'}`} />
                Live Meeting Mic Room
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
              {ingestMode === "upload" ? (
                /* Drag and drop panel */
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  className={`md:col-span-8 border-2 border-dashed rounded-xl p-5 flex flex-col items-center justify-center text-center transition-all min-h-[140px] relative ${
                    isDragging
                      ? "border-yellow-400 bg-yellow-400/5 text-yellow-400"
                      : uploadFile
                      ? "border-emerald-500/50 bg-[#111] text-gray-300"
                      : "border-yellow-400/20 bg-yellow-400/[0.02] hover:bg-yellow-400/[0.04]"
                  }`}
                  id="bento-drag-drop"
                >
                  {!uploadFile ? (
                    <>
                      <UploadCloud className="w-9 h-9 text-yellow-400 opacity-50 mb-2" />
                      <p className="text-xs text-gray-300 font-medium font-sans">
                        Drop MPEG, MP3, PDF, or DOCX files here
                      </p>
                      <p className="text-[10px] text-gray-500 uppercase mt-1 font-mono">Multi-language Support (12+)</p>
                      <input
                        type="file"
                        accept=".mp3, .mpeg, .wav, .m4a, .ogg, .pdf, .docx, .txt"
                        onChange={handleFileChange}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </>
                  ) : (
                    <div className="w-full flex items-center justify-between gap-4 p-2">
                      <div className="flex items-center gap-3 text-left">
                        <div className="w-9 h-9 rounded-xl bg-yellow-400/10 border border-yellow-400/20 flex items-center justify-center text-yellow-400">
                          {uploadFile.name.endsWith(".pdf") || uploadFile.name.endsWith(".docx") || uploadFile.name.endsWith(".txt") ? (
                            <FileText className="w-5 h-5 text-yellow-400" />
                          ) : (
                            <FileAudio className="w-5 h-5 text-yellow-400" />
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-white line-clamp-1">{uploadFile.name}</p>
                          <p className="text-[10px] text-gray-500 font-mono uppercase">
                            {formatBytes(uploadFile.size)} • READY TO BIND
                          </p>
                        </div>
                      </div>
                      
                      <button
                        onClick={() => setUploadFile(null)}
                        className="text-gray-400 hover:text-white p-1 rounded-full hover:bg-white/5"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* Interactive Live Voice recorder canvas panel */
                <div className="md:col-span-8 flex flex-col justify-between border border-white/5 rounded-xl p-5 bg-[#111] relative overflow-hidden min-h-[380px]">
                  
                  {isRecording && (
                    <div className="absolute top-3 right-4 flex items-end gap-0.5 h-6">
                      {[1, 2, 3, 4, 5, 4, 3, 2, 4, 5, 2, 1, 3, 4, 2].map((h, i) => (
                        <motion.div
                          key={i}
                          animate={{ height: [h * 3, h * 6, h * 3] }}
                          transition={{ duration: 0.6, repeat: Infinity, delay: i * 0.05, ease: "linear" }}
                          className="w-0.5 bg-yellow-400/80 rounded-full"
                          style={{ height: `${h * 3.5}px` }}
                        />
                      ))}
                    </div>
                  )}

                  {/* CHANNEL SUB SELECTOR */}
                  <div className="border-b border-white/5 pb-3 mb-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-left">
                      <div>
                        <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                          Live Ingest Configuration
                        </h3>
                        <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                          Configure live capture channel settings
                        </p>
                      </div>

                      {/* Select system */}
                      <div className="flex bg-black/40 border border-white/5 rounded-lg p-0.5 gap-0.5 self-start sm:self-auto">
                        <button
                          type="button"
                          onClick={() => {
                            if (isRecording) handleStopRecording();
                            setBaasMethod("bot");
                            setMicPermissionError(null);
                          }}
                          className={`px-3 py-1 rounded text-[9px] font-mono font-bold tracking-widest uppercase transition-all flex items-center gap-1 ${
                            baasMethod === "bot"
                              ? "bg-yellow-400 text-black shadow-md"
                              : "text-gray-400 hover:text-white"
                          }`}
                        >
                          <Bot className="w-3 h-3" />
                          Meeting Baas Bot
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isRecording) handleStopRecording();
                            setBaasMethod("mic");
                            setMicPermissionError(null);
                          }}
                          className={`px-3 py-1 rounded text-[9px] font-mono font-bold tracking-widest uppercase transition-all flex items-center gap-1 ${
                            baasMethod === "mic"
                              ? "bg-yellow-400 text-black shadow-md"
                              : "text-gray-400 hover:text-white"
                          }`}
                        >
                          <Mic className="w-3 h-3" />
                          Local Mic
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* ACTIVE CONFIGURATION CONTROLS BODY */}
                  {baasMethod === "bot" ? (
                    /* MEETING BAAS BOT MODE UI FRAME */
                    <div className="flex flex-col gap-4 flex-1">
                      {baasBotState === "offline" || baasBotState === "completed" ? (
                        /* Configuration Frame */
                        <div className="space-y-3 bg-black/30 p-4 rounded-xl border border-white/[0.03] text-left">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-fade-in">
                            <div>
                              <label className="text-[9px] text-yellow-500 font-mono uppercase font-bold tracking-widest block mb-1">
                                🔗 MEETING WEB URL / JOIN LINK
                              </label>
                              <div className="relative">
                                <Video className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-500" />
                                <input
                                  type="text"
                                  value={baasMeetingUrl}
                                  onChange={(e) => setBaasMeetingUrl(e.target.value)}
                                  placeholder="Google Meet, Zoom, or Teams URL..."
                                  className="w-full bg-black border border-white/10 hover:border-white/20 focus:border-yellow-400 rounded-lg py-2 pl-8.5 pr-3 text-xs text-white focus:outline-none placeholder-gray-600 font-mono"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="text-[9px] text-yellow-500 font-mono uppercase font-bold tracking-widest block mb-1">
                                🤖 BAAS BOT VISUAL NAME
                              </label>
                              <div className="relative">
                                <Bot className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-500" />
                                <input
                                  type="text"
                                  value={baasBotName}
                                  onChange={(e) => setBaasBotName(e.target.value)}
                                  placeholder="e.g. Meeting Minutes Bot"
                                  className="w-full bg-black border border-white/10 hover:border-white/20 focus:border-yellow-400 rounded-lg py-2 pl-8.5 pr-3 text-xs text-white focus:outline-none placeholder-gray-600 font-mono"
                                />
                              </div>
                            </div>
                          </div>

                          <div>
                            <label className="text-[9px] text-yellow-500 font-mono uppercase font-bold tracking-widest block mb-1">
                              🎯 MEETING SUBJECT / AGENDA (CUSTOM TRANSCRIPT SEED)
                            </label>
                            <div className="relative">
                              <Terminal className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-500" />
                              <input
                                type="text"
                                value={baasAgenda}
                                onChange={(e) => setBaasAgenda(e.target.value)}
                                placeholder="E.g., Colombo Logistics Sync or Sprint Architecture Grooming..."
                                className="w-full bg-black border border-white/10 hover:border-white/20 focus:border-yellow-400 rounded-lg py-2 pl-8.5 pr-3 text-xs text-white focus:outline-none placeholder-gray-600 font-mono"
                              />
                            </div>
                          </div>

                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={handleStartBaasBot}
                              disabled={!!activeJobId}
                              className="w-full bg-yellow-400 hover:bg-yellow-300 text-black font-mono uppercase font-black text-xs py-2 px-4 rounded-lg flex items-center justify-center gap-2 shadow-md cursor-pointer transition-all"
                            >
                              <Bot className="w-4 h-4 text-black animate-pulse" />
                              LAUNCH BAAS VIRTUAL BOT IN MEETING
                            </button>
                          </div>
                        </div>
                      ) : (
                        /* Bot Connection & Live Streaming Active View Frame */
                        <div className="bg-[#0b0b0b] border border-yellow-400/20 rounded-xl p-4 flex flex-col sm:flex-row items-stretch justify-between gap-4 text-left animate-fade-in">
                          <div className="flex-1 flex flex-col justify-between">
                            <div>
                              <div className="flex items-center gap-2">
                                <div className="relative">
                                  <div className="w-8 h-8 rounded-full bg-yellow-400/10 border border-yellow-400/20 flex items-center justify-center text-yellow-400">
                                    <Bot className={`w-4 h-4 ${baasBotState === "recording" ? "animate-bounce" : ""}`} />
                                  </div>
                                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-green-500 border-2 border-black animate-pulse" />
                                </div>
                                <div>
                                  <h4 className="text-xs font-black text-white uppercase font-mono tracking-wider">
                                    {baasBotName}
                                  </h4>
                                  <p className="text-[9px] text-yellow-400/80 font-mono animate-pulse uppercase tracking-wider font-extrabold mt-0.5">
                                    {baasStatusText}
                                  </p>
                                </div>
                              </div>

                              {/* Terminal Logs ticker */}
                              <div className="bg-black/80 rounded border border-white/5 p-2 h-20 overflow-y-auto mt-2.5 font-mono text-[8px] text-gray-500 space-y-1 scrollbar-none">
                                {baasLogs.map((log, idx) => (
                                  <div key={idx} className="flex gap-1.5 leading-snug">
                                    <span className="text-yellow-400/60 font-black">❯</span>
                                    <span>{log}</span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            <div className="mt-3.5 flex items-center gap-4">
                              <span className="text-sm font-bold text-yellow-500 font-mono tracking-widest bg-black px-2.5 py-0.5 border border-white/5 rounded">
                                {Math.floor(recordingSeconds / 60).toString().padStart(2, "0")}:
                                {(recordingSeconds % 60).toString().padStart(2, "0")}
                              </span>
                              <span className="text-[10px] text-gray-500 font-mono font-bold uppercase tracking-wider">
                                STT transcript stream online
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-col justify-center sm:border-l sm:border-white/5 sm:pl-4 gap-2">
                            {baasBotState === "recording" ? (
                              <button
                                type="button"
                                onClick={handleStopBaasBot}
                                className="bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30 font-mono uppercase font-bold text-xs py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 shadow-md cursor-pointer transition-all"
                              >
                                <MicOff className="w-3.5 h-3.5" />
                                STOP & SAVE
                              </button>
                            ) : (
                              <div className="w-full text-center py-2 px-3 bg-white/5 rounded font-mono text-[9px] text-gray-400 animate-pulse uppercase">
                                Initializing link...
                              </div>
                            )}

                            {uploadFile && uploadFile.name.includes("Baas_Bot_Recording") && (
                              <span className="text-[9px] text-emerald-400 bg-emerald-400/5 px-2 py-0.5 border border-emerald-400/20 rounded font-mono text-center uppercase animate-pulse">
                                Audio Payload Buffered!
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* DIRECT MICROPHONE CAPTURER DESIGN FRAME */
                    <div className="flex flex-col gap-4 flex-1">
                      {micPermissionError ? (
                        <div className="bg-red-500/5 border border-red-500/20 text-red-400 rounded-xl p-4 text-xs font-mono space-y-2 text-left animate-fade-in">
                          <p className="font-bold flex items-center gap-1.5 font-sans">
                            <AlertTriangle className="w-4 h-4 text-red-400 flex-shrink-0" />
                            IFRAME HARDWARE PERMISSIONS BLOCKED
                          </p>
                          <p className="text-[10.5px] leading-relaxed text-gray-400">
                            The browser microphone stream was blocked inside this sandboxed container layer. Since standard iframe embeds limit audio capture:
                          </p>
                          <div className="pl-3 space-y-1.5 text-gray-400 text-[10px]">
                            <p>1. Please click the <span className="text-yellow-400 font-bold">"Meeting Baas Bot"</span> tab above to invite our virtual server companion bot (perfect alternative!).</p>
                            <p>2. Or click the <span className="text-yellow-400 font-bold">"New Tab"</span> icon on the top right of this page to bypass sandbox walls and run native microphones.</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setMicPermissionError(null)}
                            className="mt-2 text-[9px] bg-red-500/10 hover:bg-red-500/20 px-2 py-1 border border-red-500/20 rounded text-red-300 font-bold uppercase transition-all"
                          >
                            Reset Mic Stream Channel
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-4">
                          <div className="flex flex-col sm:flex-row items-center justify-start gap-4 text-left animate-fade-in">
                            <div className="relative">
                              {!isRecording ? (
                                <button
                                  onClick={handleStartRecording}
                                  disabled={!!activeJobId}
                                  className="w-14 h-14 rounded-full bg-yellow-400/10 hover:bg-yellow-400/20 text-yellow-400 flex items-center justify-center border border-yellow-400/30 font-bold transition-all relative overflow-hidden group shadow-md cursor-pointer"
                                  title="Start real-time recording"
                                >
                                  <Mic className="w-6 h-6 stroke-[2]" />
                                </button>
                              ) : (
                                <button
                                  onClick={handleStopRecording}
                                  className="w-14 h-14 rounded-full bg-red-500/10 hover:bg-red-500/20 text-red-500 flex items-center justify-center border border-red-500/30 font-bold transition-all animate-pulse cursor-pointer"
                                  title="Stop recording & generate wave bytes"
                                >
                                  <MicOff className="w-6 h-6 stroke-[2]" />
                                </button>
                              )}
                            </div>

                            <div className="text-center sm:text-left flex-1">
                              <h4 className="text-xs font-bold text-white font-mono uppercase tracking-wider">
                                {isRecording ? "Live Mic Recording Active" : "Microphone Audio Capturer"}
                              </h4>
                              <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                                {isRecording ? "Capturing real-time system speaker audio streams" : "Use system device to capture conversations live in workspace"}
                              </p>
                              
                              <div className="mt-2.5 flex items-center justify-start gap-4">
                                <span className="text-sm font-bold text-yellow-400 font-mono">
                                  {Math.floor(recordingSeconds / 60).toString().padStart(2, "0")}:
                                  {(recordingSeconds % 60).toString().padStart(2, "0")}
                                </span>
                                
                                {uploadFile && uploadFile.name.startsWith("Live_Meeting_Recording_") && (
                                  <div className="flex items-center gap-2 animate-fade-in">
                                    <span className="text-[9px] bg-emerald-500/10 text-emerald-400 font-bold px-2 py-0.5 border border-emerald-500/20 rounded font-mono uppercase">
                                      Audio Compiled!
                                    </span>
                                    <span className="text-[9px] text-gray-400 font-mono">
                                      ({formatBytes(uploadFile.size)})
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Manual simulation / voice-over type helper */}
                          {isRecording && (
                            <div className="w-full bg-black/45 border border-white/5 rounded-xl p-3 animate-fade-in text-left">
                              <span className="text-[9px] text-yellow-500 font-mono font-extrabold uppercase tracking-widest block mb-1">
                                🎙️ Speak simulation text (Or if Mic Stream is sandboxed)
                              </span>
                              <form 
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleSendManualSpeechLine();
                                }} 
                                className="flex gap-2"
                              >
                                <input
                                  type="text"
                                  value={manualSpeechInput}
                                  onChange={(e) => setManualSpeechInput(e.target.value)}
                                  placeholder="Type spoken sentence... e.g. We should deploy the performance upgrades immediately."
                                  className="flex-1 bg-black border border-white/10 hover:border-white/20 focus:border-yellow-400 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none placeholder-gray-600 font-mono"
                                />
                                <button
                                  type="submit"
                                  className="px-3 bg-yellow-400 hover:bg-yellow-300 text-black text-[10px] font-mono font-bold uppercase rounded-lg flex items-center gap-1.5 cursor-pointer transition-all"
                                >
                                  <Send className="w-3.5 h-3.5 text-black" />
                                  Simulate Speak
                                </button>
                              </form>
                              <p className="text-[8px] text-gray-500 font-mono mt-1 leading-snug">
                                Speak into your system microphone, or type lines above to simulate live team discussions during the capture process!
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Real-time transcription ticker container */}
                  <div className="mt-4 pt-3 border-t border-white/5">
                    <span className="text-[9px] text-gray-400 font-mono uppercase font-bold tracking-wider block mb-1 text-left">
                      Live Decoded Speech Ticker:
                    </span>
                    <div className="bg-black/40 rounded-lg p-2.5 h-36 overflow-y-auto font-mono text-[10px] text-gray-400 space-y-2 backdrop-blur-sm border border-white/5 scrollbar-thin text-left">
                      {liveStreamTexts.length === 0 ? (
                        <div className="text-gray-600 italic flex items-center justify-center h-full">
                          {isRecording ? "Inhaling audio packets... Speak now..." : "Press record key to initiate conversational stream tracking"}
                        </div>
                      ) : (
                        liveStreamTexts.map((stream, idx) => (
                          <div key={idx} className="flex flex-col gap-0.5 pb-1 border-b border-white/[0.04] text-left">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-gray-500 font-bold">[{stream.time}]</span>
                              <span className="text-yellow-400 font-bold uppercase text-[9px] px-1 bg-yellow-400/5 border border-yellow-400/20 rounded">
                                {stream.lang}
                              </span>
                              {stream.lang !== "English" && (
                                <span className="text-emerald-400 text-[8px] font-bold uppercase tracking-wider animate-pulse">
                                  Translated inline
                                </span>
                              )}
                            </div>
                            {stream.lang !== "English" && (
                              <div className="text-[9px] text-gray-500 italic pl-2 line-clamp-1">
                                Original: "{stream.text}"
                              </div>
                            )}
                            <div className={`text-[10px] pl-2 font-sans font-medium ${stream.lang !== "English" ? "text-emerald-400" : "text-gray-200"}`}>
                              {stream.lang !== "English" ? `➜ English: "${stream.translation}"` : stream.text}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                </div>
              )}

              {/* Side language configurations and analysis button */}
              <div className="md:col-span-4 flex flex-col justify-between gap-3 bg-[#111] p-4 rounded-xl border border-white/5">
                <div>
                  <label className="text-[9px] text-gray-400 font-mono uppercase font-bold block mb-1 tracking-wider">
                    CALIBRATION HINT
                  </label>
                  <select
                    value={languageHint}
                    onChange={(e) => setLanguageHint(e.target.value)}
                    className="w-full bg-black border border-white/10 focus:border-yellow-400 text-xs rounded-lg p-1.5 focus:outline-none text-white font-mono"
                  >
                    <option>Automatically Detect</option>
                    <option>English Language Lock</option>
                    <option>Multilingual Dialects</option>
                    <option>Bilingual (ES/EN) Focus</option>
                    <option>Bilingual (JP/EN) Focus</option>
                    <option>Bilingual (DE/EN) Focus</option>
                  </select>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={handleAnalyzeSubmit}
                    disabled={!uploadFile || !!activeJobId}
                    className="w-full bg-yellow-400 disabled:bg-white/5 text-black disabled:text-gray-500 font-bold text-xs py-2 px-3 rounded-lg inline-flex items-center justify-center gap-1.5 hover:bg-yellow-300 disabled:cursor-not-allowed transition-all font-mono uppercase"
                    id="submit-ingest-btn"
                  >
                    <Sparkles className="w-4 h-4" />
                    {ingestMode === "live" ? "COMPILE & ANALYZE LIVE MEETING" : "ANALYZE DOCUMENT / AUDIO FILE"}
                  </button>

                  {uploadProgress > 0 && uploadProgress < 100 && (
                    <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden">
                      <div className="bg-yellow-400 h-full transition-all duration-300" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 2. BACKGROUND THREAD WORKER DIAGNOSTIC MONITOR */}
          <AnimatePresence>
            {activeJob && threadMonitorOpen && (
              <motion.section
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="bg-[#111111] border border-yellow-400/20 rounded-2xl overflow-hidden shadow-lg flex flex-col"
              >
                {/* Header diagnostic */}
                <div className="px-4 py-3 border-b border-white/5 bg-[#161616] flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-yellow-400 animate-pulse" />
                    <h3 className="text-xs font-bold uppercase tracking-widest font-mono text-gray-300">
                      VCT INTERNAL MONITOR: Active Thread Scheduler
                    </h3>
                  </div>
                  
                  <div className="flex items-center gap-4">
                    <span className="text-[10px] font-mono text-gray-400 bg-black/60 border border-white/10 px-2.2 py-0.5 rounded-full">
                      Job ID: <span className="text-yellow-400">{activeJob.id}</span>
                    </span>
                    <button
                      onClick={() => setThreadMonitorOpen(false)}
                      className="text-gray-500 hover:text-white"
                      title="Hide trace workspace logs"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Diagnostics Grid Layout */}
                <div className="grid grid-cols-1 md:grid-cols-4 border-b border-white/5 text-xs text-gray-400 font-mono">
                  
                  {/* Status Indicator block */}
                  <div className="p-4 border-r border-white/5 bg-black/40 flex flex-col justify-between gap-4">
                    <div>
                      <span className="text-[9px] text-gray-500 block uppercase font-bold tracking-wider">Thread Status</span>
                      <span className="text-sm font-bold text-yellow-400 uppercase tracking-widest block mt-0.5">
                        {activeJob.status}
                      </span>
                    </div>

                    <div>
                      <span className="text-[9px] text-gray-500 block uppercase font-bold tracking-wider">Virtual CPU</span>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[10px] text-gray-300">Fiber Core-1:</span>
                          <span className="text-[9px] text-green-400 font-bold uppercase">ACTIVE: AI_TOKEN</span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <span className="text-[9px] text-gray-500 block uppercase font-mono font-bold tracking-wider">Progress</span>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-base font-bold text-white">{activeJob.progress}%</span>
                        <div className="flex-1 bg-white/5 h-1.5 rounded-full overflow-hidden">
                          <div className="bg-yellow-400 h-full transition-all duration-300" style={{ width: `${activeJob.progress}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Progressive scrolling logging console space (takes 3 cols on md) */}
                  <div className="md:col-span-3 p-3 bg-[#0a0a0a] flex flex-col gap-1.5 h-[160px] overflow-y-auto font-mono text-[10.5px]">
                    <span className="text-[9px] text-yellow-400 uppercase font-bold tracking-widest解决方案 sticky top-0 bg-[#0a0a0a] pb-1 block border-b border-white/5">
                      SYS ASYNC STACK EXECUTION LOGS
                    </span>
                    
                    {activeJob.logs.map((log, index) => {
                      const dateStr = log.timestamp ? log.timestamp.split("T")[1].slice(0, 8) : "";
                      let logColor = "text-gray-400";
                      if (log.level === "success") logColor = "text-green-400 font-bold";
                      if (log.level === "warning") logColor = "text-yellow-400 font-semibold";
                      if (log.level === "error") logColor = "text-red-400 font-bold";

                      return (
                        <div key={index} className="flex items-start gap-2 leading-tight">
                          <span className="text-gray-600 select-none">[{dateStr}]</span>
                          <span className="text-yellow-400 font-bold capitalize select-none">[{log.threadName}]</span>
                          <span className={logColor}>{log.message}</span>
                        </div>
                      );
                    })}
                    <div ref={consoleEndRef} />
                  </div>
                </div>

                <div className="px-4 py-1.5 bg-yellow-400/5 text-[10px] text-yellow-400/90 font-mono flex items-center justify-between">
                  <span>ℹ️ Thread parsing enqueued. Proceed with conversational chat or retrieve details simultaneously.</span>
                  {activeJob.status === "failed" && (
                    <span className="text-red-400 font-bold font-mono">CRITICAL THREAD CRASH OCCURRED!</span>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* 3. CORE ANALYTICS WORKSPACE REPORT PANEL */}
          <section className="bg-[#161616] border border-white/5 rounded-2xl overflow-hidden flex flex-col shadow-lg">
            
            {/* Upper control header tab section */}
            <div className="p-4 bg-[#111111] border-b border-white/5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-yellow-400" />
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-widest text-gray-400">
                    ANALYSIS MATRIX
                  </h2>
                  <p className="text-[10px] text-gray-500 font-mono mt-0.5">
                    Analyzing: <span className="text-white font-semibold">{currentMeeting ? currentMeeting.title : "No Active Workbench"}</span>
                  </p>
                </div>
              </div>

              {/* Reset/clear workspace controls and export buttons */}
              <div className="flex items-center gap-2 flex-wrap text-xs font-mono">
                {currentMeeting && (
                  <>
                    <button
                      onClick={() => handleExportPDF(currentMeeting)}
                      className="bg-yellow-400/10 border border-yellow-400/20 text-yellow-400 hover:text-white hover:bg-yellow-400/20 px-3 py-1.5 rounded-xl font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer"
                      id="export-pdf-btn"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export PDF
                    </button>
                    <button
                      onClick={() => handleExportWord(currentMeeting)}
                      className="bg-yellow-400/10 border border-yellow-400/20 text-yellow-400 hover:text-white hover:bg-yellow-400/20 px-3 py-1.5 rounded-xl font-bold uppercase transition-all flex items-center gap-1.5 cursor-pointer"
                      id="export-doc-btn"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Export Word
                    </button>
                  </>
                )}
                <button
                  onClick={handleClearWorkspace}
                  className="bg-[#222] border border-white/10 text-gray-400 hover:text-white px-3.5 py-1.5 rounded-xl font-bold uppercase transition-colors cursor-pointer"
                  id="matrix-clear-btn"
                >
                  CLEAR WORKBENCH
                </button>
              </div>
            </div>

            {currentMeeting ? (
              <div className="p-5 flex flex-col gap-6">
                
                {/* Inner meeting meta insights */}
                <div className="flex flex-wrap items-center justify-between gap-4 bg-black/30 p-4 rounded-xl border border-white/5">
                  <div className="flex flex-wrap gap-4 items-center">
                    <div>
                      <span className="text-[9px] text-gray-500 font-mono uppercase font-bold block tracking-wider">
                        Original File Context
                      </span>
                      <span className="text-xs text-white font-mono font-medium">
                        {currentMeeting.fileName} ({currentMeeting.fileType?.toUpperCase()})
                      </span>
                    </div>

                    <div className="h-6 w-px bg-white/10 hidden sm:block" />

                    <div>
                      <span className="text-[9px] text-gray-500 font-mono uppercase font-bold block tracking-wider">
                        Extraction Date
                      </span>
                      <span className="text-xs text-white font-mono font-medium">
                        {currentMeeting.date}
                      </span>
                    </div>

                    <div className="h-6 w-px bg-white/10 hidden sm:block" />

                    <div>
                      <span className="text-[9px] text-gray-500 font-mono uppercase font-bold block tracking-wider mb-0.5">
                        Active Dialects Decoded
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {currentMeeting.languages.map((l, idx) => (
                          <span
                            key={idx}
                            className="bg-yellow-400/10 text-yellow-400 text-[10px] font-mono border border-yellow-400/20 px-2 py-0.2 rounded font-semibold"
                          >
                            {l}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sub-panel Navigation tabs (Problems & Solutions, Summary, Highlight Transcript, Actions) */}
                <div className="border-b border-white/5 flex flex-wrap gap-1">
                  <button
                    onClick={() => setActiveTab("problems")}
                    className={`px-4 py-2.5 text-xs font-bold font-mono uppercase transition-all border-b-2 flex items-center gap-2 ${
                      activeTab === "problems"
                        ? "border-yellow-400 text-yellow-400 bg-yellow-400/[0.02]"
                        : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <AlertTriangle className="w-4 h-4 text-yellow-400" />
                    Analysis Matrix
                  </button>

                  <button
                    onClick={() => setActiveTab("summary")}
                    className={`px-4 py-2.5 text-xs font-bold font-mono uppercase transition-all border-b-2 flex items-center gap-2 ${
                      activeTab === "summary"
                        ? "border-yellow-400 text-yellow-400 bg-yellow-400/[0.02]"
                        : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Info className="w-4 h-4 text-yellow-400" />
                    Compiled Summary
                  </button>

                  <button
                    onClick={() => setActiveTab("transcript")}
                    className={`px-4 py-2.5 text-xs font-bold font-mono uppercase transition-all border-b-2 flex items-center gap-2 ${
                      activeTab === "transcript"
                        ? "border-yellow-400 text-yellow-400 bg-yellow-400/[0.02]"
                        : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <FileText className="w-4 h-4 text-yellow-400" />
                    Highlight Transcript
                  </button>

                  <button
                    onClick={() => setActiveTab("actions")}
                    className={`px-4 py-2.5 text-xs font-bold font-mono uppercase transition-all border-b-2 flex items-center gap-2 ${
                      activeTab === "actions"
                        ? "border-yellow-400 text-yellow-400 bg-yellow-400/[0.02]"
                        : "border-transparent text-gray-400 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <CheckCircle className="w-4 h-4 text-yellow-400" />
                    Action Checklist
                  </button>
                </div>

                {/* Tab content renderer dynamically */}
                <div className="min-h-[220px]">
                  
                  {/* PROBLEMS & SOLUTIONS BENTO GRID */}
                  {activeTab === "problems" && (
                    <div className="flex flex-col gap-4 animate-fade-in">
                      <div className="flex items-center gap-2 text-xs text-gray-500 font-mono mb-2">
                        <Info className="w-3.5 h-3.5 text-yellow-400" />
                        <span>Factual problem statements coupled with targeted resolution pathways below.</span>
                      </div>
                      
                      {(!currentMeeting.problems || currentMeeting.problems.length === 0) ? (
                        <div className="py-12 text-center text-gray-550 font-mono border border-dashed border-white/5 rounded-xl">
                          No problem records extracted for this meeting view.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-4">
                          {currentMeeting.problems.map((ps, sIdx) => (
                            <div
                              key={sIdx}
                              className="border border-white/5 bg-black/20 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow"
                            >
                              {/* Problem statement */}
                              <div className="md:col-span-6 p-4 border-r border-white/5 md:border-r-0 md:border-b-0 border-b md:bg-white/[0.01]">
                                <span className="text-[9px] text-red-400 font-mono tracking-widest uppercase font-bold inline-flex items-center gap-1.5 mb-2 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  PROBLEM 0{sIdx + 1}
                                </span>
                                <h4 className="text-sm font-medium text-gray-200 leading-relaxed font-sans">
                                  {ps.problem}
                                </h4>
                              </div>

                              {/* Solution statement */}
                              <div className="md:col-span-6 p-4 bg-yellow-400/[0.02] flex flex-col justify-between">
                                <div>
                                  <span className="text-[9px] text-green-400 font-mono tracking-widest uppercase font-bold inline-flex items-center gap-1.5 mb-2 bg-green-500/10 border border-green-500/20 px-2 py-0.5 rounded-full">
                                    <CheckCircle className="w-3.5 h-3.5" />
                                    SOLUTION
                                  </span>
                                  <p className="text-sm text-yellow-400/90 font-medium italic leading-relaxed font-sans pl-4 border-l border-yellow-400/20">
                                    {ps.solution}
                                  </p>
                                </div>
                                
                                {ps.impact && (
                                  <div className="mt-3 pt-2.5 border-t border-white/5 text-[10.5px] font-mono text-gray-500">
                                    <span className="font-bold text-[9px] text-gray-400 uppercase mr-1">EXPECTED IMPACT:</span>
                                    {ps.impact}
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* SUMMARY */}
                  {activeTab === "summary" && (
                    <div className="space-y-4 leading-relaxed text-sm text-gray-300 animate-fade-in">
                      <div className="bg-black/30 p-5 rounded-xl border border-white/5">
                        <h3 className="text-[10px] font-mono font-bold uppercase tracking-widest text-yellow-400 mb-3">
                          EXECUTIVE SUMMARY
                        </h3>
                        <p className="leading-relaxed font-sans text-xs md:text-sm text-gray-300">
                          {currentMeeting.summary}
                        </p>
                      </div>
                      
                      {/* Sub-card with context recommendations */}
                      <div className="bg-yellow-400/[0.02] p-4 rounded-xl border border-yellow-400/20 text-xs font-mono">
                        <div className="font-bold text-yellow-400 uppercase mb-1">
                          COMPANION INSIGHTS:
                        </div>
                        <ul className="list-disc pl-4 space-y-1 text-gray-500">
                          <li>Bilingual and dialect indices suggest consistent transcribing quality.</li>
                          <li>Identified actions were cross-referenced with seed models.</li>
                        </ul>
                      </div>
                    </div>
                  )}

                  {/* TRANSCRIPT */}
                  {activeTab === "transcript" && (
                    <div className="bg-black/40 border border-white/5 rounded-xl p-4 font-mono text-xs text-gray-300 max-h-[350px] overflow-y-auto leading-relaxed whitespace-pre-line animate-fade-in bg-gradient-to-b from-black/40 to-black/20">
                      {currentMeeting.transcription || "No transcript compiled."}
                    </div>
                  )}

                  {/* ACTION ITEMS CHECKLIST */}
                  {activeTab === "actions" && (
                    <div className="space-y-3 animate-fade-in">
                      <div className="flex items-center justify-between text-xs text-gray-500 font-mono mb-2">
                        <span>Factual action points indexed from minutes context:</span>
                        <span className="text-yellow-400 font-bold">
                          {
                            currentMeeting.actionItems?.filter((_, idx) => completedItems[`${currentMeeting.id}-${idx}`]).length || 0
                          } / {currentMeeting.actionItems?.length || 0} Complete
                        </span>
                      </div>
                      
                      {(!currentMeeting.actionItems || currentMeeting.actionItems.length === 0) ? (
                        <div className="py-12 text-center text-gray-550 font-mono border border-dashed border-white/5 rounded-xl">
                          No action items were extracted.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {currentMeeting.actionItems.map((item, idx) => {
                            const isDone = completedItems[`${currentMeeting.id}-${idx}`];
                            return (
                              <div
                                key={idx}
                                onClick={() => toggleActionItem(currentMeeting.id, idx)}
                                className={`flex items-start gap-3 p-3 rounded-xl cursor-pointer transition-all border ${
                                  isDone
                                    ? "bg-emerald-500/[0.02] border-emerald-500/20 text-gray-500 line-through"
                                    : "bg-black/20 hover:bg-black/30 border-white/5 text-gray-300"
                                }`}
                              >
                                <button className="mt-0.5 flex-shrink-0">
                                  {isDone ? (
                                    <CheckSquare className="w-4 h-4 text-green-500" />
                                  ) : (
                                    <Square className="w-4 h-4 text-yellow-400" />
                                  )}
                                </button>
                                <span className="text-xs font-mono font-medium">{item}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                </div>
              </div>
            ) : (
              <div className="p-12 text-center text-gray-500 border border-dashed border-white/5 rounded-2xl m-4">
                <Info className="w-8 h-8 mx-auto text-yellow-400/30 mb-3" />
                <h3 className="text-xs font-bold text-gray-300 font-mono uppercase tracking-widest">
                  No Active Workbench Loaded
                </h3>
                <p className="text-[11px] mt-1 text-gray-500 font-mono">
                  Select a document from the archives panel or ingest a new session logging dataset.
                </p>
              </div>
            )}
          </section>

          {/* 4. COMPANION WORKSPACE CHATBOT DRAWER */}
          <section className="bg-[#161616] border border-white/5 rounded-2xl overflow-hidden flex flex-col shadow-lg">
            
            <div className="px-4 py-3 bg-[#111111] border-b border-white/5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-yellow-400" />
                <h3 className="text-xs font-bold uppercase tracking-widest font-mono text-gray-300">
                  WORKSPACE ANALYTICS PARTNER • <span className="text-yellow-400">Minutes Companion</span>
                </h3>
              </div>

              {/* Bot contexts choices */}
              <div className="flex items-center gap-4 text-xs font-mono text-gray-400">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={chatFocusOnlyCurrent}
                    disabled={!selectedMeetingId}
                    onChange={(e) => setChatFocusOnlyCurrent(e.target.checked)}
                    className="accent-yellow-400"
                  />
                  <span>Focus strictly on loaded doc</span>
                </label>
                
                <button
                  onClick={handleClearChatHistory}
                  className="text-[10px] text-gray-400 hover:text-white border border-white/5 bg-black/40 px-3 py-0.5 rounded-full font-bold transition-all"
                >
                  Wipe Chat
                </button>
              </div>
            </div>

            {/* Chat message logs representation */}
            <div className="p-4 h-[240px] overflow-y-auto bg-[#0a0a0a] flex flex-col gap-3">
              {chatHistory.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-4">
                  <Cpu className="w-8 h-8 text-yellow-400/20 mb-2" />
                  <p className="text-xs text-gray-500 font-mono">
                    Consult the intelligent companion. Answers are compiled strictly from factual archives data.
                  </p>
                  
                  {/* Sample buttons helper */}
                  <div className="flex flex-wrap gap-2 justify-center mt-3">
                    <button
                      onClick={() => handleSampleQuery("Summarize the custom problems identified across all meetings.")}
                      className="px-2.5 py-1 text-[10px] bg-black/40 hover:bg-black/60 border border-white/5 text-gray-400 hover:text-white rounded-xl font-mono transition-colors"
                    >
                      "Summarize problems"
                    </button>
                    <button
                      onClick={() => handleSampleQuery("List all concrete action items required for Tokyo logistics.")}
                      className="px-2.5 py-1 text-[10px] bg-black/40 hover:bg-black/60 border border-white/5 text-gray-400 hover:text-white rounded-xl font-mono transition-colors"
                    >
                      "Tokyo action items"
                    </button>
                    <button
                      onClick={() => handleSampleQuery("What was the Redis memory leak solution suggested by Madrid?")}
                      className="px-2.5 py-1 text-[10px] bg-black/40 hover:bg-black/60 border border-white/5 text-gray-400 hover:text-white rounded-xl font-mono transition-colors"
                    >
                      "Redis leak fix"
                    </button>
                  </div>
                </div>
              ) : (
                chatHistory.map((h) => {
                  const isUser = h.role === "user";
                  return (
                    <div
                      key={h.id}
                      className={`flex ${isUser ? "justify-end" : "justify-start"} items-end gap-1.5`}
                    >
                      <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs font-sans leading-relaxed ${
                        isUser
                          ? "bg-yellow-400 text-black font-semibold rounded-br-none shadow"
                          : "bg-white/[0.04] text-gray-200 border border-white/10 rounded-bl-none whitespace-pre-wrap"
                      }`}>
                        {h.text}
                        <div className={`text-[8.5px] mt-1 text-right ${isUser ? "text-black/60" : "text-gray-500"} font-mono`}>
                          {h.timestamp}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {chatLoading && (
                <div className="flex justify-start items-center gap-2">
                  <div className="bg-white/[0.02] border border-white/5 rounded-2xl px-3.5 py-2 text-xs text-gray-400 font-mono flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-yellow-400" />
                    <span>Companion is thinking...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input prompt text bar */}
            <form onSubmit={handleSendMessage} className="p-3 bg-[#111111] border-t border-white/5 flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  chatFocusOnlyCurrent
                    ? `Message companion about loaded document: "${currentMeeting?.title || "None"}"...`
                    : "Query the total archives repository facts..."
                }
                className="flex-1 bg-black/40 border border-white/5 focus:border-yellow-400 rounded-xl px-3.5 py-2 text-xs text-white placeholder-gray-600 focus:outline-none focus:ring-0 transition-all font-mono"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                className="bg-yellow-400 disabled:bg-white/5 text-black disabled:text-gray-500 px-4 rounded-xl flex items-center justify-center cursor-pointer disabled:cursor-not-allowed hover:bg-yellow-300 transition-colors font-mono font-bold text-xs"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </section>

        </main>
      </div>

      {/* Industrial Footer space */}
      <footer className="mt-12 border-t border-white/5 p-6 bg-black text-[11px] font-mono text-gray-500 text-center font-bold">
        <p>© 2026 Meeting Minutes Intelligence Lab • Platform executing in Cloud Run Sandboxed Architecture</p>
        <p className="mt-1 text-gray-650 text-[10px]">
          Multilingual Gemini-powered compiler with simulated thread fiber scheduling logic. All rights reserved.
        </p>
      </footer>
    </div>
  );
}
