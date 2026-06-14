import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import AdmZip from "adm-zip";

const app = express();
const PORT = 3000;

// High-capacity request support in Express for binary base64 file payloads
app.use(express.json({ limit: "150mb" }));
app.use(express.urlencoded({ limit: "150mb", extended: true }));

// Workspace paths
const DB_DIR = path.join(process.cwd(), "data");
const MEETINGS_FILE = path.join(DB_DIR, "meetings.json");

// Ensure the local database storage exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

// Global state types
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

// In-Memory status map for background thread analytics
const activeJobs: Record<string, BackgroundJob> = {};

// Seed default records if the database does not exist
const initialSeedMeetings: Meeting[] = [
  {
    id: "seed-1",
    title: "Global Supply Chain Hurdles & Resolves",
    date: "2026-06-12",
    timestamp: "2026-06-12T10:30:00Z",
    fileName: "global_supply_sync.mp3",
    fileType: "audio",
    languages: ["English", "German", "Japanese"],
    summary: "A critical tri-regional coordination sync covering unexpected hardware delivery lags between the logistics hubs in Tokyo, Berlin, and San Jose. The team debated customs clearance bottlenecks and local warehouse load capacities, resolving on immediate secondary routes and spec translations.",
    transcription: "[00:01] (English) Welcome everyone. We are looking at the critical Q3 transit lags.\n[01:15] (German) Es gibt eine Verzögerung von zwei Wochen beim Hamburger Zoll wegen fehlender Konformitätszertifikate. Das betrifft vor allem die Netzteile.\n[02:40] (English) Understood. Tokyo, how is the alternative air freight route looking?\n[03:10] (Japanese) 空輸ルートは確保可能ですが、コストが35％増加します。ただし、遅延を1週間に短縮できます。\n[04:50] (English) Let us proceed with a hybrid shipping model to offset cost while securing critical server components.",
    problems: [
      {
        problem: "Compliance cert delays at Hamburg Customs, blocking core power units (Netzteile).",
        solution: "Deploy a local compliance broker in Berlin to overhaul the cert documentation and expedite clearances.",
        impact: "Reduces transit blockage from two weeks down to 48 hours."
      },
      {
        problem: "Air freight from Tokyo is key to reducing latency, but increases transit costs by 35%.",
        solution: "Authorized a 50/50 hybrid route split: prioritize initial test units via air cargo, buffer rest on ocean vessels.",
        impact: "Keeps budget overrun under 18% while keeping developer deadlines fully intact."
      }
    ],
    actionItems: [
      "Berlin team to contact customs broker by Wednesday noon",
      "Tokyo logistics lead to lock down first 100 slots on airline flight CX408",
      "Draft unified specification Wiki to handle German testing guidelines automatically"
    ]
  },
  {
    id: "seed-2",
    title: "Database Performance & Cluster Leak",
    date: "2026-06-13",
    timestamp: "2026-06-13T09:15:00Z",
    fileName: "performance_hotfix.pdf",
    fileType: "document",
    languages: ["English", "Spanish"],
    summary: "Senior infrastructure hotfix doc regarding continuous memory leaks inside our Redis-assisted session store. The document traces node crashes under high-traffic spikes and lays out high-priority distributed cluster configurations to prevent cascade failures.",
    transcription: "EXECUTIVE DIAGNOSTIC OVERVIEW:\nAnalysis of high-traffic charts revealed continuous memory consumption overhead peaks at 98.4% on Cluster Node-C. Under telemetry review, we traced custom authorization token validations failing to recycle properly.\n\nSOPORTE TÉCNICO REGIONAL:\nPara mitigar este fallo, el equipo de soporte de Madrid propone la transición inmediata a políticas de desalojo LFU (Least Frequently Used) con alertas automáticas activadas en Grafana.\n\nRECOMMENDED RESOLUTIONS:\nUpgrade redis cache clusters, refine memory recycle intervals, and establish automated cluster health queries.",
    problems: [
      {
        problem: "Continuous memory leak spikes on Redis session cache Node-C leading to cluster failure under high-volume load.",
        solution: "Adopt Strict LFU (Least Frequently Used) cache eviction metrics and implement a garbage collection cron interval in token validation services.",
        impact: "Prevents Cascade session crashes and drops baseline memory utilization back down to steady 45%."
      },
      {
        problem: "Madrid operations team lacks real-time warnings before cluster restarts, resulting in slow recovery actions.",
        solution: "Deploy localized Grafana notification Webhooks directly to regional high-priority Slack channels.",
        impact: "Slashes average remediation response time from 35 minutes to under 5 seconds."
      }
    ],
    actionItems: [
      "Review Madrid webhook setup protocols before Friday",
      "Draft hotfix release patch v4.9.27 with garbage collection intervals",
      "Conduct distributed peak stress tests simulating 10k real-time client logins"
    ]
  },
  {
    id: "seed-3",
    title: "Colombo Community Food Distribution Sync",
    date: "2026-06-14",
    timestamp: "2026-06-14T11:20:00Z",
    fileName: "colombo_distribution_sync.mp3",
    fileType: "audio",
    languages: ["English", "Tamil (தமிழ்)", "Sinhala (සිංහල)"],
    summary: "Critical community kitchen and relief distribution coordination across Colombo and eastern logistics hubs. The network organizers leveraged multilingual Sinhala and Tamil dialogue alongside English to resolve severe rural transport delays and schedule daily morning safety dispatches.",
    transcription: "[00:01] (English) Let's review the community distribution corridors.\n[01:05] (Sinhala) අපිට කිරි සැපයුම සදහා ප්‍රවාහන පහසුකම් සීමිතයි. [We have limited transport facilities for the milk supply due to road closures.] So we must arrange volunteer vans early.\n[02:15] (Tamil) பால் விநியோகம் காலை 6 மணிக்கு முன்பாக நடக்க வேண்டும், அப்போதுதான் வெயிலில் கெடாமல் இருக்கும். [Milk distribution must happen before 6 AM, only then it won't spoil in the heat.] We need dry ice or thermal storage filters too.\n[03:30] (English) Splendid suggestion. We will reschedule local driver volunteers to start at 5:30 AM sharp.\n[04:12] (Tamil) யாழ்ப்பாணம் மற்றும் மட்டக்களப்பு விநியோக மையங்களில் மேலதிக உணவுப் பொதிகள் தேவைப்படுகின்றன. [We need additional food parcels at the Jaffna and Batticaloa distribution centers to cover all families.]",
    problems: [
      {
        problem: "Warm temperatures risk spoiling critical liquid dairy and community milk supplies during late-morning volunteer transports.",
        solution: "Overhaul dispatcher schedules to launch volunteer vehicles at 5:30 AM prompt under coordinated Tamil/Sinhala instructions.",
        impact: "Ensures 100% of community milk deliveries are completed before temperatures rise, zero spoilage reported."
      },
      {
        problem: "Shortfalls in dry food supplies at Eastern province center blocks (Jaffna/Batticaloa).",
        solution: "Re-route surplus grain containers from Colombo Hub-B directly northward via early volunteer vans.",
        impact: "Fulfills 100% of demand across 450 regional Tamil and Muslim communities within 24 hours."
      }
    ],
    actionItems: [
      "Send driver coordinates and route sheets to volunteer drivers by 5 PM",
      "Draft bilingual pamphlets in Tamil and Sinhala for Colombo kitchen rules",
      "Setup WhatsApp logistics thread coordinating Colombo, Jaffna, and regional volunteer leads"
    ]
  }
];

// Load meetings from file or seed them first
function loadMeetings(): Meeting[] {
  try {
    if (!fs.existsSync(MEETINGS_FILE)) {
      fs.writeFileSync(MEETINGS_FILE, JSON.stringify(initialSeedMeetings, null, 2), "utf-8");
      return initialSeedMeetings;
    }
    const raw = fs.readFileSync(MEETINGS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    console.error("Error loading meetings DB file:", err);
    return initialSeedMeetings;
  }
}

// Save meetings to file
function saveMeetings(meetings: Meeting[]) {
  try {
    fs.writeFileSync(MEETINGS_FILE, JSON.stringify(meetings, null, 2), "utf-8");
  } catch (err) {
    console.error("Error writing meetings DB file:", err);
  }
}

// Lazy initialization of Gemini SDK
let geminiClient: GoogleGenAI | null = null;
function getGemini(): GoogleGenAI {
  if (!geminiClient) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error("GEMINI_API_KEY environment variable is not defined. Please add it in the Secrets panel inside Gemini AI Studio.");
    }
    geminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return geminiClient;
}

// Background Task Executor - Simulating Thread Pool scheduling in Python with Celery / FastAPI
const jobQueue: string[] = [];
let activeWorkerThreads = 0;
const MAX_CONCURRENT_THREADS = 2; // Mimics CPU threads concurrency bounds

function pushLog(jobId: string, threadName: string, message: string, level: "info" | "success" | "warning" | "error" = "info") {
  const job = activeJobs[jobId];
  if (job) {
    job.logs.push({
      timestamp: new Date().toISOString(),
      threadName,
      message,
      level
    });
    console.log(`[${threadName}] (${jobId}) ${message}`);
  }
}

async function startQueueWorker() {
  if (activeWorkerThreads >= MAX_CONCURRENT_THREADS || jobQueue.length === 0) {
    return;
  }

  const jobId = jobQueue.shift();
  if (!jobId) return;

  activeWorkerThreads++;
  const threadName = `Thread-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  
  // Fire off asynchronous thread worker task non-blocking
  processJob(jobId, threadName).then(() => {
    activeWorkerThreads--;
    startQueueWorker(); // Pull next item from queue if any
  }).catch((err) => {
    activeWorkerThreads--;
    console.error(`Thread exception occurred in ${threadName}:`, err);
    startQueueWorker();
  });
}

function extractTextFromDocx(buffer: Buffer): string {
  try {
    const zip = new AdmZip(buffer);
    const docXml = zip.readAsText("word/document.xml");
    if (!docXml) return "";
    
    // Split by paragraph tags to keep line breaks clean
    const paragraphs = docXml.split(/<w:p(?:\s|>)/);
    const lines: string[] = [];

    for (const p of paragraphs) {
      const textMatches = p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g);
      if (textMatches) {
        const paragraphText = textMatches
          .map(val => {
            return val.replace(/<w:t[^>]*>([^<]*)<\/w:t>/, "$1");
          })
          .join("")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">");
        if (paragraphText.trim()) {
          lines.push(paragraphText);
        }
      }
    }

    return lines.join("\n\n");
  } catch (err) {
    console.error("extractTextFromDocx failed, returning empty string", err);
    return "";
  }
}

async function processJob(jobId: string, threadName: string) {
  const job = activeJobs[jobId];
  if (!job) return;

  job.status = "running";
  job.progress = 10;
  pushLog(jobId, threadName, `Acquired thread processor handle. Spin up virtualized queue scheduler.`, "info");
  
  try {
    pushLog(jobId, threadName, `Loading multi-part byte buffer for filename: "${job.fileName}" (${job.fileMimeType})`, "info");
    const tempFileDir = path.join(DB_DIR, "temp_uploads");
    if (!fs.existsSync(tempFileDir)) {
      fs.mkdirSync(tempFileDir, { recursive: true });
    }
    const tempFilePath = path.join(tempFileDir, `${jobId}_upload`);
    
    if (!fs.existsSync(tempFilePath)) {
      throw new Error("Temporary upload payload file missing from cache directory.");
    }
    
    const base64Content = fs.readFileSync(tempFilePath, "utf8");
    job.progress = 25;
    pushLog(jobId, threadName, `Buffer size loaded: ${(base64Content.length / 1024 / 1024).toFixed(3)} MB. Extracting binary channels...`, "info");

    // Initialize Gemini 3.5-flash
    let ai: GoogleGenAI;
    try {
      ai = getGemini();
    } catch (kErr: any) {
      pushLog(jobId, threadName, `SDK Initialization Error: ${kErr.message}`, "error");
      throw kErr;
    }

    pushLog(jobId, threadName, `Invoking Gemini 3.5-flash. Preparing multi-lingual tokenizers for asynchronous analysis...`, "info");
    job.progress = 40;

    let filePartUrlMimeType = job.fileMimeType;
    let filePartDataBase64 = base64Content;

    // Normalize WebM, raw blobs, or other recorded types to audio/mp3 for Gemini API compatibility
    if (filePartUrlMimeType.includes("webm") || filePartUrlMimeType.includes("octet-stream") || job.fileName.startsWith("Live_Meeting_")) {
      filePartUrlMimeType = "audio/mp3";
    }

    if (job.fileMimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || job.fileName.endsWith(".docx")) {
      pushLog(jobId, threadName, `Converting Word Document (.docx) to plaintext for Gemini API compatibility...`, "info");
      try {
        const docxBuffer = Buffer.from(base64Content, "base64");
        const extractedText = extractTextFromDocx(docxBuffer);
        pushLog(jobId, threadName, `Successfully extracted ${extractedText.length} characters of clean text from DOCX.`, "info");
        
        filePartUrlMimeType = "text/plain";
        filePartDataBase64 = Buffer.from(extractedText, "utf8").toString("base64");
      } catch (convErr: any) {
        pushLog(jobId, threadName, `DOCX conversion/extraction failed, keeping original: ${convErr.message}`, "warning");
      }
    }

    // Send payload to model
    const filePart = {
      inlineData: {
        data: filePartDataBase64,
        mimeType: filePartUrlMimeType
      }
    };

    let liveTranscriptSection = "";
    if (job.liveStreamTexts && job.liveStreamTexts.length > 0) {
      liveTranscriptSection = `
      This is a custom, real-time live meeting recording. Here is the highly accurate live english transcription feeds captured and translated by the client system during the stream:
      ${job.liveStreamTexts.map((s: any) => `[${s.time}] Detected: [${s.lang}] -> English Translation: "${s.translation || s.text}" (Original: "${s.text}")`).join("\n")}

      Please prioritize and utilize the above transcription feed as the primary source of truth, complementing the audio bytes. Produce the summary, title, the full transcription highlight (translated into clear English), and locate the core problem-solution pairs from this exact dialogue context.
      `;
    }

    const promptText = `
    Analyze this meeting ${job.fileType === "audio" ? "audio clip" : "document file"}.
    This meeting may contain a single language, or MULTIPLE languages interlaced together back-by-back. It heavily features Sri Lankan / South Asian context, combining English, Tamil (தமிழ்), Sinhala (සිංහල), Arabic-Tamil, and Muslim community dialects or colloquial code-switching.
    Your task is to transcribe, translate, and extract comprehensive structured insights from it.
    Even if the speakers switch back-and-forth mid-sentence, analyze and parse the complete context perfectly, detect all languages used, and translate non-English phrases inline into bracketed English where helpful so the user can fully understand.

    ${liveTranscriptSection}

    You must output a strictly structured JSON response conforming to the following fields:
    1. Title: Create a concise, human-friendly topic name for this meeting.
    2. Summary: A scannable paragraph summarizing what was talk about, major themes, and tone.
    3. Languages: An array of all languages detected in the file (e.g., ["English", "Tamil (தமிழ்)", "Sinhala (සිංහල)"]).
    4. Transcription: A readable highlight transcript. If it is an audio file, provide time-stamped dialog traces where appropriate. If it is a document, provide an organized highlights extractor of key paragraphs. Translate non-English sections inline in brackets where appropriate to keep it easily understandable.
    5. Problems: Under this field, produce an array of items. Each item must identify an explicit PROBLEM or hurdle mentioned, the corresponding proposed/actual SOLUTION, and the key anticipated/validated IMPACT of that solution. Keep these cleanly structured and pointing directly to actual files data.
    6. ActionItems: An array of pointwise action item sentences with concrete tasks.

    Be pointwise, correct, clean, and avoid any filler words. Ensure high contrast focus on identifying actual problems and concrete solutions.
    `;

    pushLog(jobId, threadName, `Asynchronously streaming payload to cloud model endpoint. Waiting for generative context return...`, "info");
    
    // Request structural JSON schema response
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [filePart, promptText],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING, description: "A concise and elegant title for the meeting." },
            summary: { type: Type.STRING, description: "Executive summary paragraph of meeting highlights." },
            languages: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Array of detected languages under this meeting files."
            },
            transcription: { type: Type.STRING, description: "Comprehensive multilingual highlights or timestamp transcript." },
            problems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  problem: { type: Type.STRING, description: "Pointwise formulation of a core problem or conflict." },
                  solution: { type: Type.STRING, description: "Specific proposed or executed solution." },
                  impact: { type: Type.STRING, description: "Expected or actual positive result/metric." }
                },
                required: ["problem", "solution"]
              },
              description: "Precise problem and solution pairings discovered in the meeting."
            },
            actionItems: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Concrete assignment lists."
            }
          },
          required: ["title", "summary", "languages", "transcription", "problems", "actionItems"]
        }
      }
    });

    job.progress = 80;
    pushLog(jobId, threadName, `Received generative model response stream. Parsing structured JSON...`, "info");

    const jsonStr = response.text?.trim() || "{}";
    const data = JSON.parse(jsonStr);

    // Save detailed results back to meetings storage
    const meetings = loadMeetings();
    const newMeetingId = `meeting-${Date.now()}`;
    const newMeeting: Meeting = {
      id: newMeetingId,
      title: data.title || `Analyzed Meeting (${job.fileName})`,
      date: new Date().toISOString().split("T")[0],
      timestamp: new Date().toISOString(),
      fileName: job.fileName,
      fileType: job.fileType,
      languages: data.languages || ["English"],
      summary: data.summary || "No summary was obtained.",
      transcription: data.transcription || "No transcription generated.",
      problems: data.problems || [],
      actionItems: data.actionItems || [],
    };

    meetings.unshift(newMeeting);
    saveMeetings(meetings);

    // Wipe temp cache base64 files
    try {
      fs.unlinkSync(tempFilePath);
    } catch (e) {}

    job.progress = 100;
    job.status = "completed";
    job.resultId = newMeetingId;
    pushLog(jobId, threadName, `Successfully saved meeting insight record to path: /data/meetings.json`, "success");
    pushLog(jobId, threadName, `Thread finished state cycle. Idle status returned to virtual thread pool.`, "success");

  } catch (err: any) {
    job.status = "failed";
    job.error = err.message || "Unknown thread worker exception";
    pushLog(jobId, threadName, `CRITICAL Error occurred in background flow: ${job.error}`, "error");
    
    // Wipe temp file if failed
    const tempFilePath = path.join(DB_DIR, "temp_uploads", `${jobId}_upload`);
    if (fs.existsSync(tempFilePath)) {
      try { fs.unlinkSync(tempFilePath); } catch (e) {}
    }
  }
}

// REST API Endpoints

// Create customized dynamic script for meeting baas bot
app.post("/api/baas/create-script", async (req, res) => {
  const { agenda, languageHint } = req.body || {};
  const activeAgenda = agenda || "General Alignment Sync";
  const hint = languageHint || "Automatically Detect";

  try {
    const ai = getGemini();
    const prompt = `
    You are the simulation back-engine for an elite 'Meeting Baas Bot' recorder.
    Generate a highly realistic, brief simulated meeting dialogue transcript based on this agenda/topic: "${activeAgenda}".
    Languages or cultural style instructions: "${hint}". 
    The transcript must represent 5 to 7 sequential dialogue lines spoken by 2 to 4 different people (e.g. Sarah, Raj, Kumar, Dave) who are having an active discussion, debating a concrete problem, and deciding a clear solution.
    If the style is multilingual or mentions South Asian/Sri Lankan contexts, the dialogue should organically blend English with occasional Sinhala (සිංහල) or Tamil (தமிழ்) expressions, but always provide an elegant English translation field so non-native readers can follow line-for-line.
    If purely English, provide standard English dialogue for both text and translation.

    Return a JSON array of dialogues conforming to this structure:
    [
      {
        "lang": "English",
        "text": "Speaker text written here...",
        "translation": "English translation here or identical to text if already english..."
      }
    ]
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              lang: { type: Type.STRING, description: "The language name (e.g., 'English', 'Sinhala (සිංහල)', 'Tamil (தமிழ்)')." },
              text: { type: Type.STRING, description: "The original spoken text in its native script or colloquial form." },
              translation: { type: Type.STRING, description: "The clean English translation." }
            },
            required: ["lang", "text", "translation"]
          }
        }
      }
    });

    const listStr = response.text || "[]";
    const script = JSON.parse(listStr);

    res.json({ success: true, script });
  } catch (err: any) {
    console.error("Failed to generate simulated baas meeting script:", err);
    // Fallback transcript
    res.json({
      success: true,
      script: [
        { lang: "English", text: `Let's discuss our target: ${activeAgenda}. We need to align on core objectives.`, translation: `Let's discuss our target: ${activeAgenda}. We need to align on core objectives.` },
        { lang: "English", text: "I agree, but we have high latencies right now on key processing queues.", translation: "I agree, but we have high latencies right now on key processing queues." },
        { lang: "Sinhala (සිංහල)", text: "අපිට තව server capacity එක වැඩි කරන්න සිද්ධ වෙනවා.", translation: "We will have to increase our server capacity." },
        { lang: "Tamil (தமிழ்)", text: "தரவுத்தள குறியீட்டு முறையை மாற்றினால் வேகம் அதிகரிக்கும்.", translation: "If we change the database indexing, speed will increase." },
        { lang: "English", text: "Excellent! Let's implement those server capacity and indexing upgrades immediately.", translation: "Excellent! Let's implement those server capacity and indexing upgrades immediately." }
      ]
    });
  }
});

// 1. Get all meetings
app.get("/api/meetings", (req, res) => {
  try {
    const list = loadMeetings();
    res.json({ success: true, meetings: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Get single meeting
app.get("/api/meetings/:id", (req, res) => {
  try {
    const list = loadMeetings();
    const item = list.find((m) => m.id === req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, error: "Meeting record not found." });
    }
    res.json({ success: true, meeting: item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Delete a meeting
app.delete("/api/meetings/:id", (req, res) => {
  try {
    let list = loadMeetings();
    const index = list.findIndex((m) => m.id === req.params.id);
    if (index === -1) {
      return res.status(404).json({ success: false, error: "Meeting not found." });
    }
    list.splice(index, 1);
    saveMeetings(list);
    res.json({ success: true, message: "Meeting deleted successfully." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Reset entire history database (Dev utility)
app.post("/api/reset-database", (req, res) => {
  try {
    saveMeetings(initialSeedMeetings);
    res.json({ success: true, meetings: initialSeedMeetings, message: "Database reset to initial multilingual seeds." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Asynchronously Queue/Upload audio clips & document files
app.post("/api/upload", (req, res) => {
  try {
    const { filename, mimeType, base64Data, liveStreamTexts } = req.body;
    if (!filename || !mimeType || !base64Data) {
      return res.status(400).json({ success: false, error: "Missing required properties 'filename', 'mimeType', or 'base64Data'." });
    }

    // Classify file type
    let fileType: "audio" | "document" = "document";
    if (mimeType.startsWith("audio/") || filename.endsWith(".mp3") || filename.endsWith(".mpeg") || filename.endsWith(".wav") || filename.startsWith("Live_Meeting_")) {
      fileType = "audio";
    }

    const jobId = `job-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    
    // Save binary data temporarily to disk to prevent RAM bloat
    const tempFileDir = path.join(DB_DIR, "temp_uploads");
    if (!fs.existsSync(tempFileDir)) {
      fs.mkdirSync(tempFileDir, { recursive: true });
    }
    const tempFilePath = path.join(tempFileDir, `${jobId}_upload`);
    
    // Write pure base64 to disk
    fs.writeFileSync(tempFilePath, base64Data, "utf8");

    // Initialize background job configuration metrics
    activeJobs[jobId] = {
      id: jobId,
      status: "queued",
      progress: 0,
      fileName: filename,
      fileMimeType: mimeType,
      fileType,
      liveStreamTexts: liveStreamTexts,
      logs: [
        {
          timestamp: new Date().toISOString(),
          threadName: "Scheduler",
          message: `Enqueued file: "${filename}" to virtual thread manager pipeline. Status: Enqueued.`,
          level: "info",
        }
      ]
    };

    // Add to loop queue and ping thread worker flow
    jobQueue.push(jobId);
    startQueueWorker();

    res.json({ success: true, jobId });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Monitor job status & download thread logs
app.get("/api/jobs/:id", (req, res) => {
  const job = activeJobs[req.params.id];
  if (!job) {
    return res.status(404).json({ success: false, error: "Job ID not found in current session context." });
  }
  res.json({ success: true, job });
});

// 7. Interactive chatbot companion - utilizing context of all uploaded meeting minutes data
app.post("/api/chat", async (req, res) => {
  try {
    const { message, meetingId, history = [] } = req.body;
    if (!message) {
      return res.status(400).json({ success: false, error: "Message content cannot be empty." });
    }

    // Retrieve active corpus
    const meetings = loadMeetings();
    let selectedMeetingContext = "";

    if (meetingId) {
      const target = meetings.find((m) => m.id === meetingId);
      if (target) {
        selectedMeetingContext = `The user is explicitly asking about a single meeting titled "${target.title}" dated ${target.date}:\n` +
          `[Summary]: ${target.summary}\n` +
          `[Languages Devoted]: ${target.languages.join(", ")}\n` +
          `[Transcript Highlight Output]:\n${target.transcription}\n\n` +
          `[Explicit Problems and Proposed Solutions]:\n` +
          target.problems.map((p, idx) => `  - Problem ${idx+1}: ${p.problem}\n    Proposed Solution: ${p.solution}\n    Projected Impact: ${p.impact || "N/A"}`).join("\n") +
          `\n\n[Action Lists]:\n` + target.actionItems.map(item => `  * ${item}`).join("\n");
      } else {
        selectedMeetingContext = `The user referenced a specific meeting ID ${meetingId} but it was not found. Prompt them gently.`;
      }
    } else {
      // Global repository summary context
      selectedMeetingContext = `The user is searching across the entire database. Here are the meetings with details:\n\n` +
        meetings.map((m, mIdx) => {
          return `--- Meeting ${mIdx + 1}: "${m.title}" (${m.date}) ---\n` +
            `- File Upload: ${m.fileName} (Type: ${m.fileType})\n` +
            `- Detected Languages: ${m.languages.join(", ")}\n` +
            `- Summary: ${m.summary}\n` +
            `- Core Friction Points & Resolutions:\n` +
            m.problems.map(p => `  * Problem: "${p.problem}" -> Solution: "${p.solution}" (Impact: ${p.impact || "N/A"})`).join("\n") +
            `\n- Key Actions: ${m.actionItems.join("; ")}`;
        }).join("\n\n");
    }

    const ai = getGemini();
    
    // Build conversation context payload
    const systemPromptMessage = `
    You are 'Minutes Companion', an elite AI assistant of the Meeting Minutes Analyzation Web Platform.
    Your main purpose is to answer user queries with pristine logic using exclusively the facts from the meeting documents and audio clips corpus.
    
    You have deep, native-level multilingual knowledge and understanding of English, Tamil (தமிழ்), Sinhala (සිංහල), Arabic-Tamil, and various colloquial Sri Lankan and South Asian Muslim/community dialects, including colloquial code-switching.
    You can read and understand queries written in any of these languages or combinations, translate them correctly, and reference facts in the corpus accurately. You can reply in the user's preferred language or in English with multilingual translations in brackets.
    
    Present your thoughts in clear text format styled elegantly with markdown bold and point-wise bullet lists. Avoid speculation.
    Be confident, objective, and maintain a friendly professional stance.

    Use the following meeting data context to answer the user query:
    ======================================
    ${selectedMeetingContext}
    ======================================
    `;

    // Map client's history parameter to Gemini expected contents structure
    const convertedContents: any[] = [];
    
    // Stagger history items
    for (const h of history) {
      convertedContents.push({
        role: h.role === "user" ? "user" : "model",
        parts: [{ text: h.text }]
      });
    }

    // Append the newly input prompt
    convertedContents.push({
      role: "user",
      parts: [{ text: message }]
    });

    const chatResponse = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: convertedContents,
      config: {
        systemInstruction: systemPromptMessage,
        temperature: 0.7,
      }
    });

    res.json({
      success: true,
      reply: chatResponse.text || "I was unable to formulate a conversational reply from the raw text models."
    });

  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});


// Vite Asset Serving and SPA router mounting logic
async function bootstrapApp() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Meeting Minutes backend executing on port ${PORT}`);
  });
}

bootstrapApp();
