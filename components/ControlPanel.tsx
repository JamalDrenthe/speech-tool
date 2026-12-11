import type { ProjectDraft } from '../services/projectHistory';
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Play, Pause, Loader2, Volume2, Plus, X, Trash2, Mic, Square,
  MessageSquare, User, ArrowLeftRight, FileText, Upload, Save,
  FolderOpen, Clock, Edit2, ListOrdered, ListPlus, BookOpen, Copy, Check,
  Download, Languages, ChevronDown, RotateCcw
} from 'lucide-react';
import TiltCard from './TiltCard';
import {
  SPRING_SNAPPY,
  SPRING_GENTLE,
  PANEL_TAB_VARIANTS,
  CARD_GRID_VARIANTS,
  CARD_ITEM_VARIANTS,
  SCROLL_SECTION_VARIANTS,
  MODAL_BACKDROP_VARIANTS,
  MODAL_DIALOG_VARIANTS,
  EASE_OUT_EXPO,
} from '../utils/motionPresets';
import {
  VoiceName, DEFAULT_PERSONAS, VoicePersona, DialogueTurn, SavedScene, BatchItem,
  EMOTION_OPTIONS, TEMPO_OPTIONS, TranscribeMode, TranscribeOptions
} from '../types';

type CloneState = 'idle' | 'recording' | 'recorded' | 'training';
type AppMode = 'single' | 'dialogue' | 'transcribe' | 'batch';

interface ControlPanelProps {
  onGenerateSingle: (text: string, persona: VoicePersona, emotion: string, tempo: string) => void;
  onGenerateDialogue: (turns: DialogueTurn[], persona1: VoicePersona, persona2: VoicePersona) => void;
  onGenerateBatch: (queue: BatchItem[]) => void;
  onTranscribe?: (file: File, options?: TranscribeOptions) => Promise<string>;
  isLoading: boolean;
  requestedMode?: { mode: AppMode; nonce: number; draft?: ProjectDraft; fresh?: boolean };
  accountUid: string;
  editorActive: boolean;
  preferredLanguage?: 'auto'|'nl'|'en';
  onSaveDraft: (draft: ProjectDraft) => Promise<boolean>;
}

export const SOUND_FX_PILLS = [
  { label: 'Laughs', tag: '[laughs]' },
  { label: 'Sighs', tag: '[sighs]' },
  { label: 'Whisper', tag: '[whispering]' },
  { label: 'Clears throat', tag: '[clears throat]' },
  { label: 'Pause 1s', tag: '[pause 1s]' },
  { label: 'Stutter', tag: '[stutter]' }
];

export interface DialogueTemplate {
  name: string;
  description: string;
  persona1Base: VoiceName;
  persona2Base: VoiceName;
  turns: { speaker: 1 | 2; text: string; emotion: string; tempo: string }[];
}

export const DIALOGUE_TEMPLATES: DialogueTemplate[] = [
  {
    name: 'Tech Podcast',
    description: 'Dynamic host & guest discussion on breakthrough neural audio',
    persona1Base: VoiceName.Puck,
    persona2Base: VoiceName.Kore,
    turns: [
      { speaker: 1, text: "Welcome back to Deep Tech! Today we are testing real-time neural speech synthesis.", emotion: 'Excitedly', tempo: 'Fast' },
      { speaker: 2, text: "The turnaround latency is astonishing. It feels remarkably natural to converse.", emotion: 'Professionally', tempo: 'Normal' },
      { speaker: 1, text: "Wait till you hear the stutter and stage directions — listen to this!", emotion: 'Playful', tempo: 'Fast' }
    ]
  },
  {
    name: 'Comedy & Stutter',
    description: 'Playful banter with nervous hesitation, laughter, and comedic timing',
    persona1Base: VoiceName.Fenrir,
    persona2Base: VoiceName.Zephyr,
    turns: [
      { speaker: 1, text: "D-did you really think bringing a live llama into the recording studio was a good idea?!", emotion: 'Shocked', tempo: 'Stuttering' },
      { speaker: 2, text: "[laughs] Hey, you specifically asked for an unforgettable episode, didn't you?", emotion: 'Playful', tempo: 'Normal' },
      { speaker: 1, text: "[sighs] Well, it's definitely unforgettable. It just ate my soundboard cables.", emotion: 'Disappointed', tempo: 'Hesitant' }
    ]
  },
  {
    name: 'Breaking News',
    description: 'Authoritative news anchors broadcasting mission-critical alerts',
    persona1Base: VoiceName.Charon,
    persona2Base: VoiceName.Aoede,
    turns: [
      { speaker: 1, text: "We interrupt this broadcast with breaking telemetry from Mission Operations.", emotion: 'Authoritative', tempo: 'Normal' },
      { speaker: 2, text: "[clears throat] Station 9 confirms all primary signals have re-engaged. We are back online.", emotion: 'Relieved', tempo: 'Normal' }
    ]
  },
  {
    name: 'Quantum Support',
    description: 'Patient specialist troubleshooting an interstellar propulsion glitch',
    persona1Base: VoiceName.Kore,
    persona2Base: VoiceName.Puck,
    turns: [
      { speaker: 1, text: "Thank you for reaching Quantum Cloud support. How can I assist your deployment today?", emotion: 'Friendly', tempo: 'Normal' },
      { speaker: 2, text: "[sighs] My hyperdrive pipeline keeps stalling at step three...", emotion: 'Worried', tempo: 'Hesitant' },
      { speaker: 1, text: "Don't worry, we will patch that sublight configuration right away.", emotion: 'Reassuring', tempo: 'Normal' }
    ]
  }
];

const ControlPanel: React.FC<ControlPanelProps> = ({
  onGenerateSingle,
  onGenerateDialogue,
  onGenerateBatch,
  onTranscribe,
  isLoading,
  requestedMode, accountUid, editorActive, preferredLanguage, onSaveDraft
}) => {
  const editorVisible = useRef(editorActive);
  const [mode, setMode] = useState<AppMode>('single');
  const [swapRotationCount, setSwapRotationCount] = useState(0);

  const key = (part:string)=>'speechos:'+accountUid+':'+part;
  const getLocal = (part:string)=>{try {return localStorage.getItem(key(part));}catch{return null;}};
  const setLocal = (part:string,value:string)=>{try {localStorage.setItem(key(part),value);}catch{/* Browser storage disabled. */}};
  const [draftFeedback,setDraftFeedback] = useState('');
  const [personas, setPersonas] = useState<VoicePersona[]>(() => {
    const savedApp = getLocal('personas');
    if (savedApp) {
      try {
        const parsed: VoicePersona[] = JSON.parse(savedApp);
        const existingIds = new Set(parsed.map(p => p.id));
        const missingDefaults = DEFAULT_PERSONAS.filter(p => !existingIds.has(p.id));
        if (missingDefaults.length > 0) {
          return [...parsed, ...missingDefaults];
        }
        return parsed;
      } catch (e) {
        console.error('Failed to parse saved personas:', e);
      }
    }

    const savedCustom = getLocal('customPersonas');
    if (savedCustom) {
      try {
        return [...DEFAULT_PERSONAS, ...JSON.parse(savedCustom)];
      } catch (e) {
        console.error('Failed to parse custom personas:', e);
      }
    }
    return DEFAULT_PERSONAS;
  });

  // Single Speaker State
  const [text, setText] = useState('Welcome to Speech Tool. Write or paste your script here to generate studio-grade speech.');
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>(() => getLocal('voicePreference') || DEFAULT_PERSONAS[0].id);
  const [activeEmotion, setActiveEmotion] = useState('Neutral');
  const [activeTempo, setActiveTempo] = useState('Normal');
  const singleTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Dialogue Builder State
  const [char1Id, setChar1Id] = useState<string>(DEFAULT_PERSONAS[0].id);
  const [char2Id, setChar2Id] = useState<string>(DEFAULT_PERSONAS[1].id);
  const [dialogueTurns, setDialogueTurns] = useState<DialogueTurn[]>([
    { id: '1', speaker: 1, text: 'Good morning. Let us review the new product announcement script.', emotion: 'Professionally', tempo: 'Normal' },
    { id: '2', speaker: 2, text: 'Sounds great. I will keep the pacing crisp and conversational.', emotion: 'Friendly', tempo: 'Normal' }
  ]);
  const turnTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  // Batch Queue State
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);

  // Saved Scenes State
  const [savedScenes, setSavedScenes] = useState<SavedScene[]>(() => {
    const saved = getLocal('scenes');
    if (!saved) return [];
    try {
      return JSON.parse(saved);
    } catch {
      return [];
    }
  });
  const [showSaveSceneModal, setShowSaveSceneModal] = useState(false);
  const [showLoadSceneModal, setShowLoadSceneModal] = useState(false);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [saveSceneName, setSaveSceneName] = useState('');

  // Transcribe State
  const [transcribeInputMode, setTranscribeInputMode] = useState<'upload' | 'record'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [transcription, setTranscription] = useState('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribeError, setTranscribeError] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Pro Transcribe Configurations
  const [transcribeMode, setTranscribeMode] = useState<TranscribeMode>('verbatim');
  const [transcribeLanguage, setTranscribeLanguage] = useState<'auto' | 'nl' | 'en'>('auto');
  const [transcribeTimestamps, setTranscribeTimestamps] = useState<boolean>(true);
  const [transcribeDiarization, setTranscribeDiarization] = useState<boolean>(true);
  const [copiedToClipboard, setCopiedToClipboard] = useState<boolean>(false);

  // Audio Preview & Live Recording Timer State
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewIsPlaying, setPreviewIsPlaying] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Transcribe Recording State
  const [transcribeRecordState, setTranscribeRecordState] = useState<'idle' | 'recording' | 'recorded'>('idle');
  const [recordedFile, setRecordedFile] = useState<File | null>(null);
  const transcribeRecorderRef = useRef<MediaRecorder | null>(null);
  const transcribeChunksRef = useRef<BlobPart[]>([]);

  useEffect(() => {
    const activeFile = transcribeInputMode === 'upload' ? selectedFile : recordedFile;
    if (activeFile) {
      const url = URL.createObjectURL(activeFile);
      setPreviewAudioUrl(url);
      setPreviewIsPlaying(false);
      return () => {
        URL.revokeObjectURL(url);
      };
    } else {
      setPreviewAudioUrl(null);
      setPreviewIsPlaying(false);
    }
  }, [selectedFile, recordedFile, transcribeInputMode]);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    };
  }, []);

  // Forms State
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingPersonaId, setEditingPersonaId] = useState<string | null>(null);
  const [newPersonaName, setNewPersonaName] = useState('');
  const [newPersonaBase, setNewPersonaBase] = useState<VoiceName>(VoiceName.Puck);
  const [personaEmotion, setPersonaEmotion] = useState('Neutral');
  const [personaSpeed, setPersonaSpeed] = useState('Normal');
  const [personaExtra, setPersonaExtra] = useState('');

  // Voice Cloning State
  const [showCloneForm, setShowCloneForm] = useState(false);
  const [cloneState, setCloneState] = useState<CloneState>('idle');
  const [cloneName, setCloneName] = useState('');
  const [cloneError, setCloneError] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);

  useEffect(() => { setLocal('personas',JSON.stringify(personas)); }, [personas,accountUid]);
  useEffect(() => { setLocal('voicePreference',selectedPersonaId); }, [selectedPersonaId,accountUid]);
  useEffect(() => { if (preferredLanguage) setTranscribeLanguage(preferredLanguage); },[preferredLanguage]);
  useEffect(() => {
    if (!requestedMode) return;
    setMode(requestedMode.mode);
    setDraftFeedback('');
    const draft=requestedMode.draft;
    if (draft?.mode==='single') {
      setText(draft.text); setSelectedPersonaId(draft.voiceId); setActiveEmotion(draft.emotion); setActiveTempo(draft.tempo);
    } else if (draft?.mode==='dialogue') {
      setDialogueTurns(draft.turns); setChar1Id(draft.firstVoiceId); setChar2Id(draft.secondVoiceId);
    } else if (requestedMode.fresh) {
      if (requestedMode.mode==='single') setText('');
      if (requestedMode.mode==='dialogue') setDialogueTurns([
        {id:crypto.randomUUID(),speaker:1,text:'',emotion:'Neutral',tempo:'Normal'},
        {id:crypto.randomUUID(),speaker:2,text:'',emotion:'Neutral',tempo:'Normal'},
      ]);
      if (requestedMode.mode==='transcribe') {
        setSelectedFile(null);setRecordedFile(null);setTranscription('');setTranscribeError('');
        setTranscribeRecordState('idle');setTranscribeInputMode('upload');
      }
    }
  },[requestedMode]);

  useEffect(() => {
    setLocal('scenes',JSON.stringify(savedScenes));
  }, [savedScenes]);

  // Close open modals on Escape
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showSaveSceneModal) setShowSaveSceneModal(false);
      if (showLoadSceneModal) setShowLoadSceneModal(false);
      if (showTemplateModal) setShowTemplateModal(false);
      if (showCloneForm) {
        setShowCloneForm(false);
        resetForms();
      }
      if (showCreateForm) {
        setShowCreateForm(false);
        resetForms();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [showSaveSceneModal, showLoadSceneModal, showTemplateModal, showCloneForm, showCreateForm]);

  async function saveCurrentDraft() {
    const draft: ProjectDraft = mode==='single'
      ? {mode:'single',text,voiceId:selectedPersonaId,emotion:activeEmotion,tempo:activeTempo}
      : {mode:'dialogue',turns:dialogueTurns.filter(t=>t.text.trim()),firstVoiceId:char1Id,secondVoiceId:char2Id};
    if (draft.mode==='single' ? !draft.text.trim() : draft.turns.length===0) {
      setDraftFeedback('Voeg eerst tekst toe aan je concept.');return;
    }
    setDraftFeedback(await onSaveDraft(draft) ? 'Concept opgeslagen in je geschiedenis.' : 'Opslaan is niet gelukt.');
  }

  // --- Generation & Transcription ---
  const handleGenerate = () => {
    if (mode === 'single') {
      if (!text.trim()) return;
      const selected = personas.find(p => p.id === selectedPersonaId) || personas[0];
      onGenerateSingle(text, selected, activeEmotion, activeTempo);
    } else if (mode === 'dialogue') {
      const validTurns = dialogueTurns.filter(t => t.text.trim());
      if (validTurns.length === 0) return;
      const p1 = personas.find(p => p.id === char1Id) || personas[0];
      const p2 = personas.find(p => p.id === char2Id) || personas[1] || personas[0];
      onGenerateDialogue(validTurns, p1, p2);
    }
  };

  const handleAddToBatch = () => {
    if (mode === 'single') {
      if (!text.trim()) return;
      const selected = personas.find(p => p.id === selectedPersonaId) || personas[0];
      setBatchQueue(prev => [
        ...prev,
        {
          id: Date.now().toString(),
          type: 'single',
          text,
          persona: selected,
          emotion: activeEmotion,
          tempo: activeTempo
        }
      ]);
    } else if (mode === 'dialogue') {
      const validTurns = dialogueTurns.filter(t => t.text.trim());
      if (validTurns.length === 0) return;
      const p1 = personas.find(p => p.id === char1Id) || personas[0];
      const p2 = personas.find(p => p.id === char2Id) || personas[1] || personas[0];
      setBatchQueue(prev => [
        ...prev,
        {
          id: Date.now().toString(),
          type: 'dialogue',
          turns: validTurns,
          persona1: p1,
          persona2: p2
        }
      ]);
    }
  };

  const handleExecuteBatch = () => {
    if (batchQueue.length > 0) {
      onGenerateBatch(batchQueue);
    }
  };

  const removeFromBatch = (id: string) => {
    setBatchQueue(prev => prev.filter(item => item.id !== id));
  };

  const handleTranscribeClick = async () => {
    const fileToTranscribe = transcribeInputMode === 'upload' ? selectedFile : recordedFile;
    if (!fileToTranscribe || !onTranscribe) return;

    setIsTranscribing(true);
    setTranscribeError('');
    try {
      const result = await onTranscribe(fileToTranscribe, {
        mode: transcribeMode,
        targetLanguage: transcribeLanguage,
        timestamps: transcribeTimestamps,
        speakerDiarization: transcribeDiarization,
      });
      setTranscription(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to transcribe the media file.';
      setTranscribeError(msg);
    } finally {
      setIsTranscribing(false);
    }
  };

  // --- Transcribe Recording Handlers ---
  const startTranscribeRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!editorVisible.current) { stream.getTracks().forEach(track=>track.stop()); return; }
      let mediaRecorder: MediaRecorder;
      try {mediaRecorder = new MediaRecorder(stream);}
      catch (error) {stream.getTracks().forEach(track=>track.stop());throw error;}
      transcribeRecorderRef.current = mediaRecorder;
      transcribeChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) transcribeChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(transcribeChunksRef.current, { type: 'audio/webm' });
        const file = new File([blob], `recording-${Date.now()}.webm`, { type: 'audio/webm' });
        setRecordedFile(file);
        setTranscribeRecordState('recorded');
        stream.getTracks().forEach(track => track.stop());
      };

      setRecordingSeconds(0);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds(prev => prev + 1);
      }, 1000);

      mediaRecorder.start();
      setTranscribeRecordState('recording');
      setTranscription('');
      setTranscribeError('');
    } catch (err) {
      console.error('Error accessing microphone:', err);
      setTranscribeError('Microphone access is required to record audio.');
    }
  };

  const stopTranscribeRecording = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (transcribeRecorderRef.current && transcribeRecorderRef.current.state !== 'inactive') {
      transcribeRecorderRef.current.stop();
    }
  };

  const clearTranscribeRecording = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setRecordedFile(null);
    setRecordingSeconds(0);
    setTranscribeRecordState('idle');
    setTranscription('');
  };

  const togglePreviewPlayback = () => {
    if (!previewAudioRef.current) return;
    if (previewIsPlaying) {
      previewAudioRef.current.pause();
      setPreviewIsPlaying(false);
    } else {
      previewAudioRef.current.play();
      setPreviewIsPlaying(true);
    }
  };

  const handleCopyTranscript = async () => {
    if (!transcription) return;
    await navigator.clipboard.writeText(transcription);
    setCopiedToClipboard(true);
    setTimeout(() => setCopiedToClipboard(false), 2000);
  };

  const handleDownloadTranscript = (format: 'txt' | 'srt' | 'md') => {
    if (!transcription) return;
    const mimeMap: Record<string, string> = {
      txt: 'text/plain;charset=utf-8',
      srt: 'text/plain;charset=utf-8',
      md: 'text/markdown;charset=utf-8'
    };
    const blob = new Blob([transcription], { type: mimeMap[format] });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transcript-${Date.now()}.${format}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSendToAgentScene = () => {
    if (!transcription) return;
    const lines = transcription
      .split('\n')
      .map(l => l.trim())
      .filter(l => l.length > 0 && !l.startsWith('#') && !l.match(/^\d+$/) && !l.includes('-->'));

    const parsedTurns: DialogueTurn[] = [];
    let currentSpeaker: 1 | 2 = 1;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const speaker1Match = line.match(/^(?:Speaker\s*1|Person\s*1|Alpha|Host|Interviewer)[\s*:]+(.*)$/i);
      const speaker2Match = line.match(/^(?:Speaker\s*2|Person\s*2|Beta|Guest|Interviewee)[\s*:]+(.*)$/i);

      let cleanText = line;
      let turnSpeaker: 1 | 2 = currentSpeaker;

      if (speaker1Match) {
        turnSpeaker = 1;
        cleanText = speaker1Match[1].trim();
      } else if (speaker2Match) {
        turnSpeaker = 2;
        cleanText = speaker2Match[1].trim();
      } else {
        turnSpeaker = i % 2 === 0 ? 1 : 2;
        cleanText = cleanText.replace(/^\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/, '');
      }

      if (cleanText.length > 0) {
        parsedTurns.push({
          id: `imported-${Date.now()}-${i}`,
          speaker: turnSpeaker,
          text: cleanText,
          emotion: 'Neutral',
          tempo: 'Normal'
        });
        currentSpeaker = turnSpeaker === 1 ? 2 : 1;
      }
    }

    if (parsedTurns.length > 0) {
      setDialogueTurns(parsedTurns);
      setMode('dialogue');
    }
  };

  // --- Dialogue Handlers ---
  const addDialogueTurn = () => {
    const lastSpeaker = dialogueTurns.length > 0 ? dialogueTurns[dialogueTurns.length - 1].speaker : 2;
    const newSpeaker = lastSpeaker === 1 ? 2 : 1;
    setDialogueTurns(prev => [
      ...prev,
      { id: Date.now().toString(), speaker: newSpeaker, text: '', emotion: 'Neutral', tempo: 'Normal' }
    ]);
  };

  const removeDialogueTurn = (id: string) => {
    setDialogueTurns(prev => prev.filter(t => t.id !== id));
  };

  const updateTurnText = (id: string, newText: string) => {
    setDialogueTurns(prev => prev.map(t => (t.id === id ? { ...t, text: newText } : t)));
  };

  const updateTurnEmotion = (id: string, newEmotion: string) => {
    setDialogueTurns(prev => prev.map(t => (t.id === id ? { ...t, emotion: newEmotion } : t)));
  };

  const updateTurnTempo = (id: string, newTempo: string) => {
    setDialogueTurns(prev => prev.map(t => (t.id === id ? { ...t, tempo: newTempo } : t)));
  };

  const swapTurnSpeaker = (id: string) => {
    setDialogueTurns(prev => prev.map(t => (t.id === id ? { ...t, speaker: t.speaker === 1 ? 2 : 1 } : t)));
  };

  const swapDialogueVoices = () => {
    setChar1Id(char2Id);
    setChar2Id(char1Id);
    setSwapRotationCount(c => c + 1);
  };

  // Cursor-aware sound cue insertion
  const insertSoundFx = (tag: string) => {
    const textarea = singleTextareaRef.current;
    if (!textarea) {
      setText(prev => (prev.trim() ? `${prev.trim()} ${tag} ` : `${tag} `));
      return;
    }
    const start = textarea.selectionStart ?? text.length;
    const end = textarea.selectionEnd ?? text.length;
    const before = text.slice(0, start);
    const after = text.slice(end);
    const needsLeadingSpace = before.length > 0 && !before.endsWith(' ') && !before.endsWith('\n');
    const insertion = `${needsLeadingSpace ? ' ' : ''}${tag} `;
    const nextValue = `${before}${insertion}${after}`;
    setText(nextValue);
    requestAnimationFrame(() => {
      textarea.focus();
      const cursor = before.length + insertion.length;
      textarea.setSelectionRange(cursor, cursor);
    });
  };

  const insertTurnSoundFx = (turnId: string, tag: string) => {
    const textarea = turnTextareaRefs.current[turnId];
    setDialogueTurns(prev =>
      prev.map(turn => {
        if (turn.id !== turnId) return turn;
        if (!textarea) {
          const trimmed = turn.text.trim();
          return { ...turn, text: trimmed ? `${trimmed} ${tag} ` : `${tag} ` };
        }
        const start = textarea.selectionStart ?? turn.text.length;
        const end = textarea.selectionEnd ?? turn.text.length;
        const before = turn.text.slice(0, start);
        const after = turn.text.slice(end);
        const needsLeadingSpace = before.length > 0 && !before.endsWith(' ') && !before.endsWith('\n');
        const insertion = `${needsLeadingSpace ? ' ' : ''}${tag} `;
        const nextText = `${before}${insertion}${after}`;
        requestAnimationFrame(() => {
          textarea.focus();
          const cursor = before.length + insertion.length;
          textarea.setSelectionRange(cursor, cursor);
        });
        return { ...turn, text: nextText };
      })
    );
  };

  const applyDialogueTemplate = (template: DialogueTemplate) => {
    const char1 = personas.find(p => p.baseVoice === template.persona1Base) || personas[0];
    const char2 = personas.find(p => p.baseVoice === template.persona2Base && p.id !== char1.id) || personas[1] || personas[0];

    setChar1Id(char1.id);
    setChar2Id(char2.id);
    setDialogueTurns(
      template.turns.map((t, idx) => ({
        id: `${Date.now()}-${idx}`,
        speaker: t.speaker,
        text: t.text,
        emotion: t.emotion,
        tempo: t.tempo
      }))
    );
    setShowTemplateModal(false);
  };

  // --- Scene Save/Load Handlers ---
  const handleSaveScene = (e: React.FormEvent) => {
    e.preventDefault();
    if (!saveSceneName.trim()) return;

    const newScene: SavedScene = {
      id: `scene-${Date.now()}`,
      name: saveSceneName.trim(),
      date: Date.now(),
      char1Id,
      char2Id,
      turns: [...dialogueTurns]
    };

    setSavedScenes(prev => [newScene, ...prev]);
    setShowSaveSceneModal(false);
    setSaveSceneName('');
  };

  const handleLoadScene = (scene: SavedScene) => {
    const p1Exists = personas.some(p => p.id === scene.char1Id);
    const p2Exists = personas.some(p => p.id === scene.char2Id);

    setChar1Id(p1Exists ? scene.char1Id : personas[0].id);
    setChar2Id(p2Exists ? scene.char2Id : personas[1]?.id || personas[0].id);
    setDialogueTurns([...scene.turns]);
    setShowLoadSceneModal(false);
  };

  const handleDeleteScene = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setSavedScenes(prev => prev.filter(s => s.id !== id));
  };

  // --- Persona Edit/Create Handlers ---
  const openCreateForm = () => {
    setEditingPersonaId(null);
    resetForms();
    setShowCreateForm(true);
  };

  const openEditForm = (e: React.MouseEvent, p: VoicePersona) => {
    e.stopPropagation();
    setEditingPersonaId(p.id);
    setNewPersonaName(p.name);
    setNewPersonaBase(p.baseVoice);
    setPersonaEmotion(p.emotion || 'Neutral');
    setPersonaSpeed(p.tempo || 'Normal');
    setPersonaExtra(p.extraPrompt || '');
    setShowCreateForm(true);
  };

  const handleSavePersona = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPersonaName.trim()) return;

    const styleParts = [];
    if (personaEmotion !== 'Neutral') styleParts.push(`speak ${personaEmotion.toLowerCase()}`);
    if (personaSpeed !== 'Normal') styleParts.push(`at a ${personaSpeed.toLowerCase()} pace`);
    if (personaExtra.trim()) styleParts.push(personaExtra.trim());

    const finalStylePrompt = styleParts.length > 0 ? styleParts.join(', ') : '';

    const updatedPersona: VoicePersona = {
      id: editingPersonaId || `custom-${Date.now()}`,
      name: newPersonaName.trim(),
      description:
        personaEmotion !== 'Neutral'
          ? personaEmotion
          : editingPersonaId
            ? personas.find(p => p.id === editingPersonaId)?.description || 'Custom voice'
            : 'Custom voice',
      baseVoice: newPersonaBase,
      stylePrompt: finalStylePrompt,
      emotion: personaEmotion,
      tempo: personaSpeed,
      extraPrompt: personaExtra,
      isCustom: true,
      isCloned: editingPersonaId ? personas.find(p => p.id === editingPersonaId)?.isCloned : false
    };

    if (editingPersonaId) {
      setPersonas(prev => prev.map(p => (p.id === editingPersonaId ? updatedPersona : p)));
    } else {
      setPersonas(prev => [...prev, updatedPersona]);
      setSelectedPersonaId(updatedPersona.id);
    }

    setShowCreateForm(false);
    resetForms();
  };

  const handleDeletePersona = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = personas.filter(p => p.id !== id);
    if (updated.length === 0) {
      setPersonas(DEFAULT_PERSONAS);
      setSelectedPersonaId(DEFAULT_PERSONAS[0].id);
    } else {
      setPersonas(updated);
      if (selectedPersonaId === id) setSelectedPersonaId(updated[0].id);
      if (char1Id === id) setChar1Id(updated[0].id);
      if (char2Id === id) setChar2Id(updated[1]?.id || updated[0].id);
    }
  };

  const resetForms = () => {
    setNewPersonaName('');
    setNewPersonaBase(VoiceName.Puck);
    setPersonaEmotion('Neutral');
    setPersonaSpeed('Normal');
    setPersonaExtra('');
    setCloneName('');
    setCloneState('idle');
    setCloneError('');
  };

  // --- Voice Cloning Handlers ---
  const startRecording = async () => {
    setCloneError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!editorVisible.current) { stream.getTracks().forEach(track=>track.stop()); return; }
      let mediaRecorder: MediaRecorder;
      try {mediaRecorder = new MediaRecorder(stream);}
      catch (error) {stream.getTracks().forEach(track=>track.stop());throw error;}
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };

      mediaRecorder.onstop = () => {
        setCloneState('recorded');
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setCloneState('recording');
    } catch (err) {
      console.error('Error accessing microphone:', err);
      setCloneError('Microphone access is required to record a voice sample.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  useEffect(()=>{
    editorVisible.current=editorActive;
    if (!editorActive) return;
    return ()=>{
      editorVisible.current=false;
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);recordingTimerRef.current=null;
      }
      for(const recorder of [transcribeRecorderRef.current,mediaRecorderRef.current]){
        if (recorder && recorder.state!=='inactive') recorder.stop();
        recorder?.stream.getTracks().forEach(track=>track.stop());
      }
    };
  },[editorActive]);

  const trainClonedVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneName.trim()) return;
    setCloneState('training');

    setTimeout(() => {
      const newClonedPersona: VoicePersona = {
        id: `cloned-${Date.now()}`,
        name: cloneName.trim(),
        description: 'Cloned voice',
        baseVoice: VoiceName.Kore,
        stylePrompt: 'speak in a natural, conversational human tone based on the reference sample',
        emotion: 'Neutral',
        tempo: 'Normal',
        extraPrompt: '',
        isCustom: true,
        isCloned: true,
      };

      setPersonas(prev => [...prev, newClonedPersona]);
      setSelectedPersonaId(newClonedPersona.id);
      setShowCloneForm(false);
      resetForms();
    }, 1800);
  };

  const activeChar1 = personas.find(p => p.id === char1Id) || personas[0];
  const activeChar2 = personas.find(p => p.id === char2Id) || personas[1] || personas[0];
  const activeFileForTranscription = transcribeInputMode === 'upload' ? selectedFile : recordedFile;

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const estSeconds = Math.max(0, Math.round(wordCount / 2.5));

  return (
    <div className="studio-panel rounded-2xl p-5 sm:p-6">
      {(mode==='single' || mode==='dialogue') && <div className="workspace-draft-action">
        <button type="button" className="workspace-link" onClick={()=>void saveCurrentDraft()}>Concept opslaan</button>
        <span role="status">{draftFeedback}</span>
      </div>}
      {/* Segmented Mode Navigation */}
      <div
        role="tablist"
        aria-label="Workspace mode"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] mb-6"
      >
        {(
          [
            { id: 'single', label: 'Single Voice', icon: User },
            { id: 'dialogue', label: 'Dialogue', icon: MessageSquare },
            { id: 'transcribe', label: 'Transcribe', icon: FileText },
            { id: 'batch', label: 'Batch Queue', icon: ListOrdered },
          ] as const
        ).map((tab) => {
          const isActive = mode === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setMode(tab.id)}
              className={`relative flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                isActive
                  ? 'text-[var(--accent-contrast)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="workspace-mode-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-lg bg-[var(--accent)] shadow-sm"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-2">
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {tab.id === 'batch' && batchQueue.length > 0 && (
                  <span
                    className={`ml-0.5 text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    }`}
                  >
                    {batchQueue.length}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
      {/* --- SINGLE VOICE MODE --- */}
      {mode === 'single' && (
        <motion.div
          key="panel-single"
          variants={PANEL_TAB_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          className="space-y-6"
        >
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Voice Selection
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setShowCloneForm(true)}
                  className="studio-btn-secondary h-8 px-3 text-xs whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5 text-[var(--emerald)]" />
                  <span>Clone Voice</span>
                </motion.button>
                <motion.button
                  type="button"
                  whileHover={{ y: -1 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={openCreateForm}
                  className="studio-btn-secondary h-8 px-3 text-xs whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>New Voice</span>
                </motion.button>
              </div>
            </div>

            <motion.div
              variants={CARD_GRID_VARIANTS}
              initial="hidden"
              animate="visible"
              className="studio-voice-grid"
            >
              {personas.map((persona) => {
                const isSelected = selectedPersonaId === persona.id;
                return (
                  <motion.div key={persona.id} variants={CARD_ITEM_VARIANTS}>
                    <TiltCard
                      role="button"
                      tabIndex={0}
                      maxTilt={10}
                      scaleOnHover={1.03}
                      glareOpacity={0.22}
                      active={isSelected}
                      onClick={() => setSelectedPersonaId(persona.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedPersonaId(persona.id);
                        }
                      }}
                      className={`studio-voice-card group h-full flex items-center gap-3 p-3 rounded-xl border text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]'
                      }`}
                    >
                      {isSelected && (
                        <motion.div
                          layoutId="persona-active-outline"
                          transition={SPRING_SNAPPY}
                          aria-hidden="true"
                          style={{ transform: 'translateZ(2px)' }}
                          className="pointer-events-none absolute inset-0 rounded-xl border-2 border-[var(--accent)]"
                        />
                      )}

                      <div
                        className={`studio-voice-avatar depth-layer-md w-9 h-9 rounded-lg flex items-center justify-center text-xs font-semibold shrink-0 transition-colors ${
                          isSelected
                            ? 'bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm'
                            : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {persona.isCloned ? <Mic className="w-4 h-4" /> : persona.name[0]}
                      </div>

                      <div className="depth-layer-sm min-w-0 flex-1">
                        <div className={`studio-voice-name text-sm font-medium text-[var(--text-primary)] ${persona.isCustom ? 'studio-voice-name-custom' : ''}`}>
                          {persona.name}
                        </div>
                        <div className="studio-voice-description text-xs text-[var(--text-muted)]">
                          {persona.isCloned ? 'Cloned' : persona.isCustom ? 'Custom' : persona.description}
                        </div>
                      </div>

                      <div className="depth-layer-lg absolute top-2 right-2 flex items-center gap-0.5 opacity-60 group-hover:opacity-100 focus-within:opacity-100 transition-opacity z-20">
                        <button
                          type="button"
                          aria-label={`Edit ${persona.name}`}
                          onClick={(e) => openEditForm(e, persona)}
                          className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        {persona.isCustom && (
                          <button
                            type="button"
                            aria-label={`Delete ${persona.name}`}
                            onClick={(e) => handleDeletePersona(e, persona.id)}
                            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </TiltCard>
                  </motion.div>
                );
              })}
            </motion.div>
          </div>

          {/* Tone & Speaking Pace */}
          <motion.div
            variants={SCROLL_SECTION_VARIANTS}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.12 }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[var(--border-subtle)]"
          >
            <div>
              <label
                htmlFor="single-emotion-select"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Tone / Emotion
              </label>
              <div className="relative">
                <select
                  id="single-emotion-select"
                  value={activeEmotion}
                  onChange={(e) => setActiveEmotion(e.target.value)}
                  className="studio-input w-full rounded-lg py-2.5 pl-3 pr-9 text-sm appearance-none cursor-pointer"
                >
                  {EMOTION_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div>
              <label
                htmlFor="single-tempo-select"
                className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
              >
                Speaking Pace
              </label>
              <div className="relative">
                <select
                  id="single-tempo-select"
                  value={activeTempo}
                  onChange={(e) => setActiveTempo(e.target.value)}
                  className="studio-input w-full rounded-lg py-2.5 pl-3 pr-9 text-sm appearance-none cursor-pointer"
                >
                  {TEMPO_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </motion.div>

          {/* Script Input */}
          <motion.div
            variants={SCROLL_SECTION_VARIANTS}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.12 }}
            className="pt-4 border-t border-[var(--border-subtle)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <label
                htmlFor="single-script-input"
                className="font-display text-sm font-semibold text-[var(--text-primary)]"
              >
                Script
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-[var(--text-muted)] mr-1">Insert cue:</span>
                {SOUND_FX_PILLS.map(pill => (
                  <motion.button
                    key={pill.tag}
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => insertSoundFx(pill.tag)}
                    className="px-2 py-1 rounded-md text-xs font-mono bg-[var(--bg-elevated)] hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors whitespace-nowrap"
                    title={`Insert ${pill.tag} at cursor`}
                  >
                    {pill.label}
                  </motion.button>
                ))}
              </div>
            </div>

            <textarea
              id="single-script-input"
              ref={singleTextareaRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="studio-input w-full h-36 rounded-xl p-4 text-sm sm:text-base leading-relaxed resize-y"
              placeholder="Write or paste the text you want to synthesize..."
            />

            <div className="flex items-center justify-between mt-2 text-xs text-[var(--text-muted)] tabular-nums">
              <div className="flex items-center gap-2">
                <span>{wordCount} words</span>
                <span aria-hidden="true">·</span>
                <span>{text.length} chars</span>
                <span aria-hidden="true">·</span>
                <span>~{estSeconds}s est.</span>
              </div>
              {text.length > 0 && (
                <button
                  type="button"
                  onClick={() => setText('')}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                >
                  Clear text
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* --- DIALOGUE MODE --- */}
      {mode === 'dialogue' && (
        <motion.div
          key="panel-dialogue"
          variants={PANEL_TAB_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          className="space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Two-Speaker Dialogue
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => setShowTemplateModal(true)}
                className="studio-btn-secondary h-8 px-3 text-xs whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>Templates</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => setShowLoadSceneModal(true)}
                className="studio-btn-secondary h-8 px-3 text-xs whitespace-nowrap"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Load</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => setShowSaveSceneModal(true)}
                className="studio-btn-secondary h-8 px-3 text-xs whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </motion.button>
            </div>
          </div>

          {/* Speaker Casting 3D Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end">
            <TiltCard
              maxTilt={5}
              scaleOnHover={1.012}
              glareOpacity={0.14}
              className="studio-surface rounded-xl p-3.5"
            >
              <div className="depth-layer-sm flex items-center justify-between mb-2">
                <label
                  htmlFor="dialogue-speaker-1"
                  className="text-xs font-semibold text-[var(--accent)]"
                >
                  Speaker 1
                </label>
                <span className="text-xs text-[var(--text-muted)] truncate max-w-[140px]">
                  {activeChar1.isCloned ? 'Cloned' : activeChar1.description}
                </span>
              </div>
              <div className="relative depth-layer-sm">
                <select
                  id="dialogue-speaker-1"
                  value={char1Id}
                  onChange={(e) => setChar1Id(e.target.value)}
                  className="studio-input w-full rounded-lg py-2 pl-3 pr-9 text-sm appearance-none cursor-pointer"
                >
                  {personas.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.baseVoice})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </TiltCard>

            <motion.button
              type="button"
              onClick={swapDialogueVoices}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              title="Swap Speaker 1 and Speaker 2 voices"
              aria-label="Swap Speaker 1 and Speaker 2 voices"
              className="studio-btn-secondary h-10 w-10 mx-auto sm:mb-2 shrink-0"
            >
              <motion.span
                animate={{ rotate: swapRotationCount * 180 }}
                transition={SPRING_SNAPPY}
                className="inline-flex"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </motion.span>
            </motion.button>

            <TiltCard
              maxTilt={5}
              scaleOnHover={1.012}
              glareOpacity={0.14}
              className="studio-surface rounded-xl p-3.5"
            >
              <div className="depth-layer-sm flex items-center justify-between mb-2">
                <label
                  htmlFor="dialogue-speaker-2"
                  className="text-xs font-semibold text-[var(--emerald)]"
                >
                  Speaker 2
                </label>
                <span className="text-xs text-[var(--text-muted)] truncate max-w-[140px]">
                  {activeChar2.isCloned ? 'Cloned' : activeChar2.description}
                </span>
              </div>
              <div className="relative depth-layer-sm">
                <select
                  id="dialogue-speaker-2"
                  value={char2Id}
                  onChange={(e) => setChar2Id(e.target.value)}
                  className="studio-input w-full rounded-lg py-2 pl-3 pr-9 text-sm appearance-none cursor-pointer"
                >
                  {personas.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.baseVoice})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </TiltCard>
          </div>

          {/* Script Turns */}
          <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
            {dialogueTurns.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-[var(--border-subtle)] rounded-xl">
                <p className="text-sm text-[var(--text-muted)] mb-3">No dialogue lines yet.</p>
                <button
                  type="button"
                  onClick={addDialogueTurn}
                  className="studio-btn-secondary h-9 px-4 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add First Line</span>
                </button>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {dialogueTurns.map((turn, index) => {
                  const isFirst = turn.speaker === 1;
                  const speakerName = isFirst ? activeChar1.name : activeChar2.name;
                  return (
                    <motion.div
                      key={turn.id}
                      layout
                      initial={{ opacity: 0, y: 12, scale: 0.985 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.97 }}
                      transition={SPRING_GENTLE}
                      className="studio-surface card-3d-shell rounded-xl p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono tabular-nums text-[var(--text-muted)]">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                          <span
                            className={`font-semibold ${
                              isFirst ? 'text-[var(--accent)]' : 'text-[var(--emerald)]'
                            }`}
                          >
                            Speaker {turn.speaker}: {speakerName}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => swapTurnSpeaker(turn.id)}
                            className="px-2 py-1 rounded text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] flex items-center gap-1 transition-colors"
                            title="Switch speaker for this line"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Switch</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeDialogueTurn(turn.id)}
                            className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors"
                            title="Remove line"
                            aria-label={`Remove line ${index + 1}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        ref={(el) => {
                          turnTextareaRefs.current[turn.id] = el;
                        }}
                        value={turn.text}
                        onChange={(e) => updateTurnText(turn.id, e.target.value)}
                        className="studio-input w-full rounded-lg p-3 text-sm leading-relaxed resize-y min-h-[72px]"
                        placeholder={`Line for ${speakerName}...`}
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {SOUND_FX_PILLS.map(pill => (
                            <motion.button
                              key={pill.tag}
                              type="button"
                              whileHover={{ y: -1 }}
                              whileTap={{ scale: 0.94 }}
                              onClick={() => insertTurnSoundFx(turn.id, pill.tag)}
                              className="px-2 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-surface)] hover:bg-[var(--bg-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-[var(--border-subtle)] transition-colors"
                              title={`Insert ${pill.tag}`}
                            >
                              {pill.label}
                            </motion.button>
                          ))}
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="relative">
                            <select
                              aria-label={`Tone for line ${index + 1}`}
                              value={turn.emotion || 'Neutral'}
                              onChange={(e) => updateTurnEmotion(turn.id, e.target.value)}
                              className="studio-input rounded-lg py-1.5 pl-2.5 pr-7 text-xs appearance-none cursor-pointer"
                            >
                              {EMOTION_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                          </div>

                          <div className="relative">
                            <select
                              aria-label={`Pace for line ${index + 1}`}
                              value={turn.tempo || 'Normal'}
                              onChange={(e) => updateTurnTempo(turn.id, e.target.value)}
                              className="studio-input rounded-lg py-1.5 pl-2.5 pr-7 text-xs appearance-none cursor-pointer"
                            >
                              {TEMPO_OPTIONS.map(opt => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>

          <div className="flex justify-center">
            <motion.button
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.96 }}
              onClick={addDialogueTurn}
              className="studio-btn-secondary h-9 px-4 text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>Add Dialogue Line</span>
            </motion.button>
          </div>
        </motion.div>
      )}

      {/* --- TRANSCRIBE MODE --- */}
      {mode === 'transcribe' && (
        <motion.div
          key="panel-transcribe"
          variants={PANEL_TAB_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          className="space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--emerald)]" />
              <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Audio & Video Transcription
              </h2>
            </div>

            <div className="inline-flex p-1 rounded-lg bg-[var(--bg-input)] border border-[var(--border-subtle)]">
              {(
                [
                  { id: 'upload', label: 'Upload File', icon: Upload },
                  { id: 'record', label: 'Record Mic', icon: Mic },
                ] as const
              ).map((src) => {
                const isSrcActive = transcribeInputMode === src.id;
                const SrcIcon = src.icon;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => setTranscribeInputMode(src.id)}
                    className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                      isSrcActive
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {isSrcActive && (
                      <motion.span
                        layoutId="transcribe-source-pill"
                        transition={SPRING_SNAPPY}
                        className="absolute inset-0 rounded-md bg-[var(--bg-surface)] shadow-sm"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <SrcIcon className="w-3.5 h-3.5" />
                      <span>{src.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {transcribeInputMode === 'upload' ? (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(true);
                }}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingFile(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    setSelectedFile(e.dataTransfer.files[0]);
                    setTranscription('');
                    setTranscribeError('');
                  }
                }}
                className={`relative border-2 border-dashed rounded-xl p-8 text-center transition-colors cursor-pointer ${
                  isDraggingFile
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border-strong)] bg-[var(--bg-elevated)] hover:border-[var(--accent)]'
                }`}
              >
                <input
                  type="file"
                  accept="audio/*,video/*"
                  aria-label="Upload audio or video file"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      setSelectedFile(e.target.files[0]);
                      setTranscription('');
                      setTranscribeError('');
                    }
                  }}
                />
                <Upload className="w-7 h-7 mx-auto mb-3 text-[var(--text-muted)]" />
                <p className="text-sm font-medium text-[var(--text-primary)] truncate max-w-md mx-auto">
                  {selectedFile ? selectedFile.name : 'Drop an audio or video file here, or click to browse'}
                </p>
                <p className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
                  {selectedFile
                    ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB · Ready to transcribe`
                    : 'Supports MP3, WAV, M4A, FLAC, MP4, and WebM'}
                </p>
              </div>

              {previewAudioUrl && (
                <div className="studio-surface rounded-xl p-3 flex items-center justify-between gap-3">
                  <audio
                    ref={previewAudioRef}
                    src={previewAudioUrl}
                    onEnded={() => setPreviewIsPlaying(false)}
                    className="hidden"
                  />
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={togglePreviewPlayback}
                      className="studio-btn-primary w-9 h-9 shrink-0"
                      aria-label={previewIsPlaying ? 'Pause preview' : 'Play preview'}
                    >
                      {previewIsPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {selectedFile?.name || 'Uploaded media'}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {previewIsPlaying ? 'Playing preview' : 'Preview ready'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewAudioUrl(null);
                      setTranscription('');
                    }}
                    className="px-2.5 py-1 rounded text-xs text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors shrink-0"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="studio-surface rounded-xl p-8 flex flex-col items-center justify-center text-center min-h-[190px]">
              {transcribeRecordState === 'idle' && (
                <>
                  <button
                    type="button"
                    onClick={startTranscribeRecording}
                    className="w-16 h-16 rounded-full bg-[var(--emerald)] text-white flex items-center justify-center shadow-sm hover:opacity-90 transition-opacity mb-3"
                    aria-label="Start microphone recording"
                  >
                    <Mic className="w-7 h-7" />
                  </button>
                  <p className="text-sm font-medium text-[var(--text-primary)]">Record Voice Memo</p>
                  <p className="text-xs text-[var(--text-muted)] mt-1">
                    Capture microphone audio directly for transcription
                  </p>
                </>
              )}

              {transcribeRecordState === 'recording' && (
                <>
                  <div className="text-xs font-mono tabular-nums font-semibold text-[var(--danger)] mb-3">
                    Recording · {Math.floor(recordingSeconds / 60).toString().padStart(2, '0')}:
                    {(recordingSeconds % 60).toString().padStart(2, '0')}
                  </div>
                  <button
                    type="button"
                    onClick={stopTranscribeRecording}
                    className="w-16 h-16 rounded-full bg-[var(--danger-soft)] border-2 border-[var(--danger)] text-[var(--danger)] flex items-center justify-center mb-3"
                    aria-label="Stop recording"
                  >
                    <Square className="w-6 h-6 fill-current" />
                  </button>
                  <p className="text-xs text-[var(--text-muted)]">Click stop when finished</p>
                </>
              )}

              {transcribeRecordState === 'recorded' && (
                <div className="w-full max-w-sm space-y-3">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Recording captured ({Math.floor(recordingSeconds / 60)}m {recordingSeconds % 60}s)
                  </p>
                  {previewAudioUrl && (
                    <div className="studio-input rounded-lg p-2.5 flex items-center gap-3">
                      <audio
                        ref={previewAudioRef}
                        src={previewAudioUrl}
                        onEnded={() => setPreviewIsPlaying(false)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={togglePreviewPlayback}
                        className="studio-btn-primary w-8 h-8 shrink-0"
                        aria-label={previewIsPlaying ? 'Pause recording' : 'Play recording'}
                      >
                        {previewIsPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                      <span className="text-xs text-[var(--text-secondary)] truncate">
                        {previewIsPlaying ? 'Playing recording...' : 'Listen to recording'}
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={clearTranscribeRecording}
                    className="text-xs font-medium text-[var(--danger)] hover:underline"
                  >
                    Discard and record again
                  </button>
                </div>
              )}
            </div>
          )}

          {transcribeError && (
            <div className="p-3 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/30 text-xs text-[var(--danger)] flex items-center gap-2">
              <X className="w-4 h-4 shrink-0" />
              <span>{transcribeError}</span>
            </div>
          )}

          {/* Output Format 3D Cards & Options */}
          <motion.div
            variants={SCROLL_SECTION_VARIANTS}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.12 }}
            className="pt-4 border-t border-[var(--border-subtle)] space-y-4"
          >
            <h3 className="text-xs font-semibold text-[var(--text-secondary)]">Output Format</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { id: 'verbatim', label: 'Verbatim', desc: 'Word-for-word with cues' },
                { id: 'clean', label: 'Clean Editorial', desc: 'Polished, no filler words' },
                { id: 'summary', label: 'Summary', desc: 'Key takeaways & actions' },
                { id: 'srt', label: 'Subtitles (.SRT)', desc: 'Timecoded caption cues' },
              ].map((m) => {
                const isActiveFormat = transcribeMode === m.id;
                return (
                  <TiltCard
                    key={m.id}
                    role="button"
                    tabIndex={0}
                    maxTilt={9}
                    scaleOnHover={1.03}
                    glareOpacity={0.2}
                    active={isActiveFormat}
                    onClick={() => setTranscribeMode(m.id as TranscribeMode)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setTranscribeMode(m.id as TranscribeMode);
                      }
                    }}
                    className={`p-3 rounded-xl border text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] ${
                      isActiveFormat
                        ? 'bg-[var(--accent-soft)] border-[var(--accent-border)]'
                        : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <p className="depth-layer-md text-xs font-semibold text-[var(--text-primary)]">{m.label}</p>
                    <p className="depth-layer-sm text-[11px] text-[var(--text-muted)] mt-0.5">{m.desc}</p>
                  </TiltCard>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <label htmlFor="transcribe-lang" className="sr-only">
                  Output Language
                </label>
                <div className="flex items-center gap-1.5 studio-input rounded-lg px-2.5 py-2">
                  <Languages className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                  <select
                    id="transcribe-lang"
                    value={transcribeLanguage}
                    onChange={(e) => setTranscribeLanguage(e.target.value as 'auto' | 'nl' | 'en')}
                    className="w-full min-w-0 bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none appearance-none cursor-pointer pr-1 truncate"
                  >
                    <option value="auto">Auto Language</option>
                    <option value="nl">Dutch (Nederlands)</option>
                    <option value="en">English</option>
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] pointer-events-none shrink-0" />
                </div>
              </div>

              <button
                type="button"
                onClick={() => setTranscribeTimestamps(!transcribeTimestamps)}
                className={`px-3 py-2 rounded-lg border flex items-center justify-between text-xs transition-colors ${
                  transcribeTimestamps
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  Timestamps
                </span>
                <span className="font-mono text-[11px]">{transcribeTimestamps ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => setTranscribeDiarization(!transcribeDiarization)}
                className={`px-3 py-2 rounded-lg border flex items-center justify-between text-xs transition-colors ${
                  transcribeDiarization
                    ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <User className="w-3.5 h-3.5" />
                  Speaker Labels
                </span>
                <span className="font-mono text-[11px]">{transcribeDiarization ? 'On' : 'Off'}</span>
              </button>
            </div>
          </motion.div>

          {transcription && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
              className="pt-4 border-t border-[var(--border-subtle)] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] tabular-nums">
                  <span className="font-semibold text-[var(--text-primary)]">Transcript</span>
                  <span aria-hidden="true">·</span>
                  <span>{transcription.trim().split(/\s+/).filter(Boolean).length} words</span>
                  <span aria-hidden="true">·</span>
                  <span>{transcription.length} chars</span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyTranscript}
                    className="studio-btn-secondary h-8 px-2.5 text-xs"
                  >
                    {copiedToClipboard ? (
                      <Check className="w-3.5 h-3.5 text-[var(--emerald)]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedToClipboard ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTranscript('txt')}
                    className="studio-btn-secondary h-8 px-2.5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.TXT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTranscript('srt')}
                    className="studio-btn-secondary h-8 px-2.5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.SRT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTranscript('md')}
                    className="studio-btn-secondary h-8 px-2.5 text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>.MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSendToAgentScene}
                    className="studio-btn-primary h-8 px-3 text-xs"
                    title="Send lines into Dialogue mode to re-voice"
                  >
                    <span>Send to Dialogue</span>
                  </button>
                </div>
              </div>

              <textarea
                value={transcription}
                onChange={(e) => setTranscription(e.target.value)}
                className="studio-input w-full h-64 rounded-xl p-4 font-mono text-xs sm:text-sm leading-relaxed resize-y"
                placeholder="Transcribed text will appear here..."
              />
            </motion.div>
          )}
        </motion.div>
      )}

      {/* --- BATCH QUEUE MODE --- */}
      {mode === 'batch' && (
        <motion.div
          key="panel-batch"
          variants={PANEL_TAB_VARIANTS}
          initial="initial"
          animate="animate"
          exit="exit"
          className="space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm">
              <ListOrdered className="w-4 h-4 text-[var(--accent)]" />
              <h2 className="font-display font-semibold text-[var(--text-primary)]">
                Batch Queue
              </h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                ({batchQueue.length} {batchQueue.length === 1 ? 'item' : 'items'})
              </span>
            </div>

            {batchQueue.length > 0 && (
              <button
                type="button"
                onClick={() => setBatchQueue([])}
                className="text-xs font-medium text-[var(--danger)] hover:underline"
              >
                Clear All
              </button>
            )}
          </div>

          <div className="border border-[var(--border-subtle)] rounded-xl divide-y divide-[var(--border-subtle)] bg-[var(--bg-elevated)] max-h-[420px] overflow-y-auto">
            {batchQueue.length === 0 ? (
              <div className="py-16 px-4 text-center">
                <ListPlus className="w-8 h-8 mx-auto mb-3 text-[var(--text-muted)] opacity-60" />
                <p className="text-sm font-medium text-[var(--text-primary)]">Your batch queue is empty</p>
                <p className="text-xs text-[var(--text-muted)] mt-1 mb-4">
                  Add scripts from Single Voice or Dialogue mode to combine them into one continuous audio file.
                </p>
                <button
                  type="button"
                  onClick={() => setMode('single')}
                  className="studio-btn-secondary h-9 px-4 text-xs"
                >
                  Create in Single Voice
                </button>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {batchQueue.map((item, index) => (
                  <motion.div
                    key={item.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -16 }}
                    transition={SPRING_GENTLE}
                    className="p-3.5 flex items-center justify-between gap-4 hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-6 text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                          <span className="font-medium text-[var(--text-primary)]">
                            {item.type === 'single' ? 'Single Voice' : 'Dialogue'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.type === 'single'
                              ? item.persona.name
                              : `${item.persona1.name} & ${item.persona2.name}`}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-muted)] truncate mt-0.5 max-w-md">
                          {item.type === 'single' ? item.text : item.turns[0]?.text || 'Dialogue scene'}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFromBatch(item.id)}
                      className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors shrink-0"
                      title="Remove from queue"
                      aria-label={`Remove item ${index + 1}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Primary Action Footer */}
      <div className="mt-6 pt-5 border-t border-[var(--border-subtle)]">
        {mode === 'transcribe' ? (
          <button
            type="button"
            onClick={handleTranscribeClick}
            disabled={isTranscribing || !activeFileForTranscription}
            className="studio-btn-primary w-full h-11 px-5 text-sm"
          >
            {isTranscribing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Transcribing media...</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                <span>Transcribe Media</span>
              </>
            )}
          </button>
        ) : mode === 'batch' ? (
          <button
            type="button"
            onClick={handleExecuteBatch}
            disabled={isLoading || batchQueue.length === 0}
            className="studio-btn-primary w-full h-11 px-5 text-sm"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating batch audio...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Generate Combined Audio</span>
              </>
            )}
          </button>
        ) : (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              id="primary-generate-btn"
              type="button"
              onClick={handleGenerate}
              disabled={
                isLoading ||
                (mode === 'single'
                  ? !text.trim()
                  : dialogueTurns.filter(t => t.text.trim()).length === 0)
              }
              className="studio-btn-primary flex-1 h-11 px-5 text-sm"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating audio...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{mode === 'single' ? 'Generate Speech' : 'Generate Dialogue'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleAddToBatch}
              disabled={
                isLoading ||
                (mode === 'single'
                  ? !text.trim()
                  : dialogueTurns.filter(t => t.text.trim()).length === 0)
              }
              className="studio-btn-secondary h-11 px-4 text-sm whitespace-nowrap"
              title="Add current script to Batch Queue"
            >
              <ListPlus className="w-4 h-4" />
              <span>Add to Queue</span>
            </button>
          </div>
        )}
      </div>

      {/* --- MODALS --- */}

      {/* Save Scene Modal */}
      <AnimatePresence>
        {showSaveSceneModal && (
          <motion.div
            variants={MODAL_BACKDROP_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              variants={MODAL_DIALOG_VARIANTS}
              initial="hidden"
              animate="visible"
              exit="exit"
              style={{ transformPerspective: 1000 }}
              className="studio-panel rounded-2xl p-6 w-full max-w-sm relative"
            >
              <button
                type="button"
                onClick={() => setShowSaveSceneModal(false)}
                aria-label="Close modal"
                className="absolute top-4 right-4 p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)] mb-4">
                Save Dialogue Scene
              </h3>
              <form onSubmit={handleSaveScene} className="space-y-4">
                <div>
                  <label
                    htmlFor="save-scene-name"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Scene Name
                  </label>
                  <input
                    id="save-scene-name"
                    type="text"
                    required
                    value={saveSceneName}
                    onChange={(e) => setSaveSceneName(e.target.value)}
                    placeholder="e.g., Product Intro Script"
                    className="studio-input w-full rounded-lg p-2.5 text-sm"
                  />
                </div>
                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowSaveSceneModal(false)}
                    className="studio-btn-secondary flex-1 h-10 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!saveSceneName.trim()}
                    className="studio-btn-primary flex-1 h-10 text-sm"
                  >
                    Save
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Load Scene Modal */}
      <AnimatePresence>
        {showLoadSceneModal && (
          <motion.div
            variants={MODAL_BACKDROP_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              variants={MODAL_DIALOG_VARIANTS}
              initial="hidden"
              animate="visible"
              exit="exit"
              style={{ transformPerspective: 1000 }}
              className="studio-panel rounded-2xl p-6 w-full max-w-md relative flex flex-col max-h-[80vh]"
            >
              <button
                type="button"
                onClick={() => setShowLoadSceneModal(false)}
                aria-label="Close modal"
                className="absolute top-4 right-4 p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)] mb-4">
                Saved Scenes
              </h3>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {savedScenes.length === 0 ? (
                  <p className="text-center py-10 text-sm text-[var(--text-muted)]">
                    No saved scenes yet.
                  </p>
                ) : (
                  savedScenes.map(scene => (
                    <TiltCard
                      key={scene.id}
                      role="button"
                      tabIndex={0}
                      maxTilt={5}
                      scaleOnHover={1.015}
                      glareOpacity={0.16}
                      onClick={() => handleLoadScene(scene)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleLoadScene(scene);
                        }
                      }}
                      className="studio-surface rounded-xl p-3.5 flex items-center justify-between gap-3 hover:border-[var(--border-strong)] cursor-pointer"
                    >
                      <div className="min-w-0 depth-layer-sm">
                        <h4 className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {scene.name}
                        </h4>
                        <div className="flex items-center gap-2 mt-1 text-xs text-[var(--text-muted)] tabular-nums">
                          <span>{new Date(scene.date).toLocaleDateString()}</span>
                          <span aria-hidden="true">·</span>
                          <span>{scene.turns.length} lines</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteScene(e, scene.id)}
                        className="depth-layer-md p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger-soft)] transition-colors relative z-20"
                        aria-label={`Delete ${scene.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </TiltCard>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dialogue Presets Modal */}
      <AnimatePresence>
        {showTemplateModal && (
          <motion.div
            variants={MODAL_BACKDROP_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              variants={MODAL_DIALOG_VARIANTS}
              initial="hidden"
              animate="visible"
              exit="exit"
              style={{ transformPerspective: 1000 }}
              className="studio-panel rounded-2xl p-6 w-full max-w-lg relative flex flex-col max-h-[82vh]"
            >
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                aria-label="Close modal"
                className="absolute top-4 right-4 p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="mb-4">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Dialogue Templates
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-1">
                  Load a sample two-speaker script with expressive pacing and cues.
                </p>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                {DIALOGUE_TEMPLATES.map((tpl) => (
                  <TiltCard
                    key={tpl.name}
                    role="button"
                    tabIndex={0}
                    maxTilt={5}
                    scaleOnHover={1.015}
                    glareOpacity={0.18}
                    onClick={() => applyDialogueTemplate(tpl)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        applyDialogueTemplate(tpl);
                      }
                    }}
                    className="w-full text-left studio-surface rounded-xl p-4 hover:border-[var(--accent-border)] cursor-pointer"
                  >
                    <div className="depth-layer-md flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {tpl.name}
                      </span>
                      <span className="text-xs font-mono text-[var(--text-muted)]">
                        {tpl.persona1Base} &amp; {tpl.persona2Base}
                      </span>
                    </div>
                    <p className="depth-layer-sm text-xs text-[var(--text-muted)] mt-1">{tpl.description}</p>
                  </TiltCard>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Voice Cloning Modal */}
      <AnimatePresence>
        {showCloneForm && (
          <motion.div
            variants={MODAL_BACKDROP_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              variants={MODAL_DIALOG_VARIANTS}
              initial="hidden"
              animate="visible"
              exit="exit"
              style={{ transformPerspective: 1000 }}
              className="studio-panel rounded-2xl p-6 w-full max-w-md relative"
            >
              <button
                type="button"
                onClick={() => {
                  setShowCloneForm(false);
                  resetForms();
                }}
                aria-label="Close modal"
                className="absolute top-4 right-4 p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)] mb-4">
                Clone Voice from Sample
              </h3>

              {cloneState === 'idle' || cloneState === 'recording' ? (
                <div className="space-y-5">
                  <div className="studio-surface rounded-xl p-4">
                    <p className="text-xs font-medium text-[var(--text-muted)] mb-1.5">
                      Read this calibration phrase aloud:
                    </p>
                    <p className="text-sm text-[var(--text-primary)] leading-relaxed italic">
                      "The quick brown fox jumps over the lazy dog. Clear speech cadence helps capture natural tone and inflection."
                    </p>
                  </div>

                  <div className="flex flex-col items-center py-3">
                    {cloneState === 'idle' ? (
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.94 }}
                        onClick={startRecording}
                        className="w-16 h-16 rounded-full bg-[var(--danger)] text-white flex items-center justify-center hover:opacity-90 transition-opacity"
                        aria-label="Start recording voice sample"
                      >
                        <Mic className="w-7 h-7" />
                      </motion.button>
                    ) : (
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.94 }}
                        onClick={stopRecording}
                        className="w-16 h-16 rounded-full bg-[var(--danger-soft)] border-2 border-[var(--danger)] text-[var(--danger)] flex items-center justify-center"
                        aria-label="Stop recording voice sample"
                      >
                        <Square className="w-6 h-6 fill-current" />
                      </motion.button>
                    )}
                    <p className="text-xs text-[var(--text-muted)] mt-3">
                      {cloneState === 'idle' ? 'Click to start recording' : 'Recording... Click to stop'}
                    </p>
                    {cloneError && (
                      <p className="text-xs text-[var(--danger)] mt-2 text-center">{cloneError}</p>
                    )}
                  </div>
                </div>
              ) : (
                <form onSubmit={trainClonedVoice} className="space-y-4">
                  <div className="p-3 rounded-xl bg-[var(--emerald-soft)] text-[var(--emerald)] text-xs font-medium">
                    Voice sample captured and ready to save.
                  </div>
                  <div>
                    <label
                      htmlFor="clone-voice-name"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Voice Name
                    </label>
                    <input
                      id="clone-voice-name"
                      type="text"
                      required
                      value={cloneName}
                      onChange={(e) => setCloneName(e.target.value)}
                      placeholder="e.g., Studio Narrator"
                      className="studio-input w-full rounded-lg p-2.5 text-sm"
                      disabled={cloneState === 'training'}
                    />
                  </div>
                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => setCloneState('idle')}
                      className="studio-btn-secondary h-10 px-4 text-sm"
                      disabled={cloneState === 'training'}
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Retake</span>
                    </button>
                    <button
                      type="submit"
                      disabled={!cloneName.trim() || cloneState === 'training'}
                      className="studio-btn-primary flex-1 h-10 text-sm"
                    >
                      {cloneState === 'training' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Saving Voice...</span>
                        </>
                      ) : (
                        <span>Save Cloned Voice</span>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create / Edit Voice Modal */}
      <AnimatePresence>
        {showCreateForm && (
          <motion.div
            variants={MODAL_BACKDROP_VARIANTS}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
          >
            <motion.div
              variants={MODAL_DIALOG_VARIANTS}
              initial="hidden"
              animate="visible"
              exit="exit"
              style={{ transformPerspective: 1000 }}
              className="studio-panel rounded-2xl p-6 w-full max-w-lg relative"
            >
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(false);
                  resetForms();
                }}
                aria-label="Close modal"
                className="absolute top-4 right-4 p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <X className="w-4 h-4" />
              </button>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)] mb-5">
                {editingPersonaId ? 'Edit Voice Profile' : 'Create Custom Voice'}
              </h3>

              <form onSubmit={handleSavePersona} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="custom-voice-name"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Voice Name
                    </label>
                    <input
                      id="custom-voice-name"
                      type="text"
                      required
                      value={newPersonaName}
                      onChange={(e) => setNewPersonaName(e.target.value)}
                      placeholder="e.g., Documentary Host"
                      className="studio-input w-full rounded-lg p-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-voice-base"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Base Voice
                    </label>
                    <div className="relative">
                      <select
                        id="custom-voice-base"
                        value={newPersonaBase}
                        onChange={(e) => setNewPersonaBase(e.target.value as VoiceName)}
                        className="studio-input w-full rounded-lg py-2.5 pl-3 pr-9 text-sm appearance-none cursor-pointer"
                      >
                        {DEFAULT_PERSONAS.map(p => (
                          <option key={p.id} value={p.baseVoice}>
                            {p.name} ({p.description})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="custom-voice-emotion"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Default Tone
                    </label>
                    <div className="relative">
                      <select
                        id="custom-voice-emotion"
                        value={personaEmotion}
                        onChange={(e) => setPersonaEmotion(e.target.value)}
                        className="studio-input w-full rounded-lg py-2.5 pl-3 pr-9 text-sm appearance-none cursor-pointer"
                      >
                        {EMOTION_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="custom-voice-tempo"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Default Pace
                    </label>
                    <div className="relative">
                      <select
                        id="custom-voice-tempo"
                        value={personaSpeed}
                        onChange={(e) => setPersonaSpeed(e.target.value)}
                        className="studio-input w-full rounded-lg py-2.5 pl-3 pr-9 text-sm appearance-none cursor-pointer"
                      >
                        {TEMPO_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="custom-voice-extra"
                    className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                  >
                    Delivery Instructions (Optional)
                  </label>
                  <textarea
                    id="custom-voice-extra"
                    value={personaExtra}
                    onChange={(e) => setPersonaExtra(e.target.value)}
                    placeholder="e.g., speak warmly like a radio storyteller"
                    className="studio-input w-full h-20 rounded-lg p-3 text-sm resize-none"
                  />
                </div>

                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateForm(false);
                      resetForms();
                    }}
                    className="studio-btn-secondary flex-1 h-10 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!newPersonaName.trim()}
                    className="studio-btn-primary flex-1 h-10 text-sm"
                  >
                    Save Voice
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default ControlPanel;