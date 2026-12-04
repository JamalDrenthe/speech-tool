import React, { useState, useEffect, useRef } from 'react';
import { 
  Play, Pause, Loader2, Sparkles, Volume2, Plus, X, Trash2, Mic, Square, Activity, 
  MessageSquare, User, ArrowLeftRight, SlidersHorizontal, FileText, Upload, Save, 
  FolderOpen, Clock, Edit2, ListOrdered, ListPlus, BookOpen, Wand2, Copy, Check, 
  Download, Languages, FileCheck, Timer, Share2, RotateCcw
} from 'lucide-react';
import { 
  VoiceName, DEFAULT_PERSONAS, VoicePersona, DialogueTurn, SavedScene, BatchItem, 
  EMOTION_OPTIONS, TEMPO_OPTIONS, TranscribeMode, TranscribeOptions 
} from '../types';

interface ControlPanelProps {
  onGenerateSingle: (text: string, persona: VoicePersona, emotion: string, tempo: string) => void;
  onGenerateDialogue: (turns: DialogueTurn[], persona1: VoicePersona, persona2: VoicePersona) => void;
  onGenerateBatch: (queue: BatchItem[]) => void;
  onTranscribe?: (file: File, options?: TranscribeOptions) => Promise<string>;
  isLoading: boolean;
}

type CloneState = 'idle' | 'recording' | 'recorded' | 'training';
type AppMode = 'single' | 'dialogue' | 'transcribe' | 'batch';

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

const ControlPanel: React.FC<ControlPanelProps> = ({ onGenerateSingle, onGenerateDialogue, onGenerateBatch, onTranscribe, isLoading }) => {
  // App Mode State
  const [mode, setMode] = useState<AppMode>('single');

  // Unified Editable Personas State (with auto-merge for new default personas)
  const [personas, setPersonas] = useState<VoicePersona[]>(() => {
    const savedApp = localStorage.getItem('appPersonas');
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
        console.error("Failed to parse saved personas:", e);
      }
    }
    
    // Fallback migration for older customized users
    const savedCustom = localStorage.getItem('customPersonas');
    if (savedCustom) {
      try {
        return [...DEFAULT_PERSONAS, ...JSON.parse(savedCustom)];
      } catch (e) {
        console.error("Failed to parse custom personas:", e);
      }
    }
    return DEFAULT_PERSONAS;
  });

  // Single Speaker State
  const [text, setText] = useState('Initialize text-to-speech engine. System ready.');
  const [selectedPersonaId, setSelectedPersonaId] = useState<string>(DEFAULT_PERSONAS[0].id);
  const [activeEmotion, setActiveEmotion] = useState('Neutral');
  const [activeTempo, setActiveTempo] = useState('Normal');

  // Dialogue Builder State
  const [char1Id, setChar1Id] = useState<string>(DEFAULT_PERSONAS[0].id); // Puck
  const [char2Id, setChar2Id] = useState<string>(DEFAULT_PERSONAS[1].id); // Kore
  const [dialogueTurns, setDialogueTurns] = useState<DialogueTurn[]>([
    { id: '1', speaker: 1, text: "System check. Multi-agent framework initialized.", emotion: 'Professionally', tempo: 'Normal' },
    { id: '2', speaker: 2, text: "Acknowledged. All systems optimal.", emotion: 'Neutral', tempo: 'Fast' }
  ]);

  // Batch Queue State
  const [batchQueue, setBatchQueue] = useState<BatchItem[]>([]);

  // Saved Scenes State
  const [savedScenes, setSavedScenes] = useState<SavedScene[]>(() => {
    const saved = localStorage.getItem('savedScenes');
    return saved ? JSON.parse(saved) : [];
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
  const recordingTimerRef = useRef<any>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  
  // Transcribe Recording State
  const [transcribeRecordState, setTranscribeRecordState] = useState<'idle' | 'recording' | 'recorded'>('idle');
  const [recordedFile, setRecordedFile] = useState<File | null>(null);
  const transcribeRecorderRef = useRef<MediaRecorder | null>(null);
  const transcribeChunksRef = useRef<BlobPart[]>([]);

  // Manage Preview Audio URL lifecycle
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
  
  // Advanced Style Builder State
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

  useEffect(() => {
    localStorage.setItem('appPersonas', JSON.stringify(personas));
  }, [personas]);

  useEffect(() => {
    localStorage.setItem('savedScenes', JSON.stringify(savedScenes));
  }, [savedScenes]);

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
      setBatchQueue([...batchQueue, {
        id: Date.now().toString(),
        type: 'single',
        text,
        persona: selected,
        emotion: activeEmotion,
        tempo: activeTempo
      }]);
    } else if (mode === 'dialogue') {
      const validTurns = dialogueTurns.filter(t => t.text.trim());
      if (validTurns.length === 0) return;
      const p1 = personas.find(p => p.id === char1Id) || personas[0];
      const p2 = personas.find(p => p.id === char2Id) || personas[1] || personas[0];
      setBatchQueue([...batchQueue, {
        id: Date.now().toString(),
        type: 'dialogue',
        turns: validTurns,
        persona1: p1,
        persona2: p2
      }]);
    }
  };

  const handleExecuteBatch = () => {
    if (batchQueue.length > 0) {
      onGenerateBatch(batchQueue);
    }
  };

  const removeFromBatch = (id: string) => {
    setBatchQueue(batchQueue.filter(item => item.id !== id));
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
    } catch (err: any) {
      setTranscribeError(err.message || 'Failed to transcribe the media file.');
    } finally {
      setIsTranscribing(false);
    }
  };

  // --- Transcribe Recording Handlers with Real-Time Timer ---
  const startTranscribeRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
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
      console.error("Error accessing microphone:", err);
      setTranscribeError("Microphone access is required to record audio.");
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
    a.download = `speechos-transcript-${Date.now()}.${format}`;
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
        turnSpeaker = (i % 2 === 0 ? 1 : 2);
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
    setDialogueTurns([...dialogueTurns, { id: Date.now().toString(), speaker: newSpeaker, text: '', emotion: 'Neutral', tempo: 'Normal' }]);
  };

  const removeDialogueTurn = (id: string) => {
    setDialogueTurns(dialogueTurns.filter(t => t.id !== id));
  };

  const updateTurnText = (id: string, newText: string) => {
    setDialogueTurns(dialogueTurns.map(t => t.id === id ? { ...t, text: newText } : t));
  };
  
  const updateTurnEmotion = (id: string, newEmotion: string) => {
    setDialogueTurns(dialogueTurns.map(t => t.id === id ? { ...t, emotion: newEmotion } : t));
  };

  const updateTurnTempo = (id: string, newTempo: string) => {
    setDialogueTurns(dialogueTurns.map(t => t.id === id ? { ...t, tempo: newTempo } : t));
  };

  const swapTurnSpeaker = (id: string) => {
    setDialogueTurns(dialogueTurns.map(t => t.id === id ? { ...t, speaker: t.speaker === 1 ? 2 : 1 } : t));
  };

  // Sound FX insertion helpers
  const insertSoundFx = (tag: string) => {
    setText(prev => (prev.trim() ? `${prev.trim()} ${tag} ` : `${tag} `));
  };

  const insertTurnSoundFx = (turnId: string, tag: string) => {
    setDialogueTurns(prev => prev.map(turn => {
      if (turn.id !== turnId) return turn;
      const trimmed = turn.text.trim();
      return {
        ...turn,
        text: trimmed ? `${trimmed} ${tag} ` : `${tag} `
      };
    }));
  };

  const applyDialogueTemplate = (template: DialogueTemplate) => {
    const char1 = personas.find(p => p.baseVoice === template.persona1Base) || personas[0];
    const char2 = personas.find(p => p.baseVoice === template.persona2Base && p.id !== char1.id) || personas[1] || personas[0];

    setChar1Id(char1.id);
    setChar2Id(char2.id);
    setDialogueTurns(template.turns.map((t, idx) => ({
      id: `${Date.now()}-${idx}`,
      speaker: t.speaker,
      text: t.text,
      emotion: t.emotion,
      tempo: t.tempo
    })));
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

    setSavedScenes([newScene, ...savedScenes]);
    setShowSaveSceneModal(false);
    setSaveSceneName('');
  };

  const handleLoadScene = (scene: SavedScene) => {
    const p1Exists = personas.some(p => p.id === scene.char1Id);
    const p2Exists = personas.some(p => p.id === scene.char2Id);
    
    setChar1Id(p1Exists ? scene.char1Id : personas[0].id);
    setChar2Id(p2Exists ? scene.char2Id : (personas[1]?.id || personas[0].id));
    setDialogueTurns([...scene.turns]);
    setShowLoadSceneModal(false);
  };

  const handleDeleteScene = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    setSavedScenes(savedScenes.filter(s => s.id !== id));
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
      description: personaEmotion !== 'Neutral' 
        ? personaEmotion 
        : (editingPersonaId ? (personas.find(p => p.id === editingPersonaId)?.description || 'Custom Persona') : 'Custom Persona'),
      baseVoice: newPersonaBase,
      stylePrompt: finalStylePrompt,
      emotion: personaEmotion,
      tempo: personaSpeed,
      extraPrompt: personaExtra,
      isCustom: true, 
      isCloned: editingPersonaId ? personas.find(p=>p.id===editingPersonaId)?.isCloned : false
    };
    
    if (editingPersonaId) {
      setPersonas(personas.map(p => p.id === editingPersonaId ? updatedPersona : p));
    } else {
      setPersonas([...personas, updatedPersona]);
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
      const mediaRecorder = new MediaRecorder(stream);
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
      console.error("Error accessing microphone:", err);
      setCloneError("Microphone access is required to clone your voice.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const trainClonedVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneName.trim()) return;
    setCloneState('training');

    setTimeout(() => {
      const newClonedPersona: VoicePersona = {
        id: `cloned-${Date.now()}`,
        name: cloneName.trim(),
        description: 'My Cloned Voice',
        baseVoice: VoiceName.Kore, 
        stylePrompt: "speak exactly in a natural, conversational human tone based on the user",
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
    }, 2500);
  };

  const activeChar1 = personas.find(p => p.id === char1Id) || personas[0];
  const activeChar2 = personas.find(p => p.id === char2Id) || personas[1] || personas[0];

  const activeFileForTranscription = transcribeInputMode === 'upload' ? selectedFile : recordedFile;

  return (
    <div className="bg-[#101114]/90 border border-white/[0.08] rounded-2xl p-5 md:p-7 shadow-[0_24px_80px_rgba(0,0,0,0.3)] backdrop-blur-xl relative">
      
      {/* Mode Toggle */}
      <div className="flex p-1 bg-[#090a0c] border border-white/[0.08] rounded-xl w-full max-w-2xl mb-8 mx-auto shadow-inner">
        <button
          onClick={() => setMode('single')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 ${
            mode === 'single' ? 'bg-[#5b9cff] text-[#090a0c] shadow-[0_8px_24px_rgba(91,156,255,0.2)]' : 'text-[#9b9da5] hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <User className="w-4 h-4" />
          <span className="hidden md:inline">Single Speaker</span>
        </button>
        <button
          onClick={() => setMode('dialogue')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 ${
            mode === 'dialogue' ? 'bg-[#5b9cff] text-[#090a0c] shadow-[0_8px_24px_rgba(91,156,255,0.2)]' : 'text-[#9b9da5] hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <MessageSquare className="w-4 h-4" />
          <span className="hidden md:inline">Agent Scene</span>
        </button>
        <button
          onClick={() => setMode('transcribe')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 ${
            mode === 'transcribe' ? 'bg-[#5b9cff] text-[#090a0c] shadow-[0_8px_24px_rgba(91,156,255,0.2)]' : 'text-[#9b9da5] hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span className="hidden md:inline">Transcribe</span>
        </button>
        <button
          onClick={() => setMode('batch')}
          className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 ${
            mode === 'batch' ? 'bg-[#5b9cff] text-[#090a0c] shadow-[0_8px_24px_rgba(91,156,255,0.2)]' : 'text-[#9b9da5] hover:text-white hover:bg-white/[0.06]'
          }`}
        >
          <ListOrdered className="w-4 h-4" />
          <span className="hidden md:inline">Batch Queue</span>
          {batchQueue.length > 0 && (
             <span className={`ml-1 flex items-center justify-center min-w-[18px] h-[18px] text-[10px] font-bold rounded-full ${mode === 'batch' ? 'bg-[#121317] text-[#E6EAF0]' : 'bg-[#3186FF] text-white'}`}>
               {batchQueue.length}
             </span>
          )}
        </button>
      </div>

      {/* --- SINGLE SPEAKER MODE --- */}
      {mode === 'single' && (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          <div className="mb-8">
            <div className="flex justify-between items-center mb-4">
              <label className="text-sm font-semibold text-[#E6EAF0] flex items-center gap-2 uppercase tracking-widest">
                <Volume2 className="w-4 h-4 text-indigo-400" />
                Select Persona
              </label>
            </div>
            
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 mb-6">
              {personas.map((persona) => (
                <button
                  key={persona.id}
                  onClick={() => setSelectedPersonaId(persona.id)}
                  className={`relative flex flex-col items-center p-4 rounded-[1.5rem] border transition-all duration-200 group ${
                    selectedPersonaId === persona.id
                      ? 'bg-[rgba(49,134,255,0.1)] border-[#3186FF] shadow-[0_0_20px_rgba(49,134,255,0.15)]'
                      : 'bg-[#212226] border-[rgba(230,234,240,0.06)] hover:bg-[#2F3034] hover:border-[rgba(230,234,240,0.12)]'
                  }`}
                >
                  <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 group-hover:opacity-100 transition-all z-10">
                    <div 
                      onClick={(e) => openEditForm(e, persona)}
                      className="p-1.5 bg-[#121317]/80 text-[#B7BFD9] rounded-full hover:bg-[#3186FF] hover:text-white transition-colors backdrop-blur-sm"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </div>
                    {persona.isCustom && (
                    <div 
                      onClick={(e) => handleDeletePersona(e, persona.id)}
                      className="p-1.5 bg-[#121317]/80 text-[#FC413D] rounded-full hover:bg-[#FC413D] hover:text-white transition-colors backdrop-blur-sm"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </div>
                    )}
                  </div>

                  <div className={`w-10 h-10 rounded-full mb-3 flex items-center justify-center text-sm font-bold relative ${
                    selectedPersonaId === persona.id ? 'bg-[#3186FF] text-white' : 'bg-[#2F3034] text-[#B7BFD9]'
                  } ${persona.isCloned ? 'ring-2 ring-emerald-500/50 ring-offset-2 ring-offset-[#18191D]' : persona.isCustom ? 'ring-2 ring-amber-500/50 ring-offset-2 ring-offset-[#18191D]' : ''}`}>
                    {persona.isCloned ? <Mic className="w-4 h-4" /> : persona.name[0]}
                  </div>
                  <span className={`text-sm font-semibold truncate w-full text-center ${selectedPersonaId === persona.id ? 'text-white' : 'text-[#E6EAF0]'}`}>
                    {persona.name}
                  </span>
                  <span className="text-[10px] text-[#B7BFD9]/70 mt-1 truncate w-full text-center tracking-wide">
                    {persona.isCloned ? 'Cloned' : persona.isCustom ? 'Custom' : persona.description}
                  </span>
                </button>
              ))}

              <button
                onClick={() => setShowCloneForm(true)}
                className="relative flex flex-col items-center justify-center p-4 rounded-[1.5rem] border border-dashed border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 transition-all duration-200 group"
              >
                <div className="w-10 h-10 rounded-full mb-3 flex items-center justify-center bg-emerald-500/20 text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                  <Mic className="w-5 h-5" />
                </div>
                <span className="text-sm font-semibold text-emerald-400/80 group-hover:text-emerald-400">Clone</span>
              </button>

              <button
                onClick={openCreateForm}
                className="relative flex flex-col items-center justify-center p-4 rounded-[1.5rem] border border-dashed border-[rgba(230,234,240,0.2)] bg-[#212226]/50 hover:bg-[#2F3034] hover:border-[#3186FF]/50 transition-all duration-200 group"
              >
                <div className="w-10 h-10 rounded-full mb-3 flex items-center justify-center bg-[#2F3034] text-[#B7BFD9] group-hover:bg-[#3186FF] group-hover:text-white transition-colors">
                  <Plus className="w-5 h-5" />
                </div>
                <span className="text-sm font-semibold text-[#B7BFD9] group-hover:text-[#3186FF]">New</span>
              </button>
            </div>

            {/* Quick Action Modifiers */}
            <div className="grid grid-cols-2 gap-4 mb-6">
              <div className="bg-[#212226] border border-[rgba(230,234,240,0.06)] p-4 rounded-2xl">
                 <label className="block text-[10px] font-bold uppercase tracking-widest text-[#B7BFD9] mb-2">Temporary Emotion Overlay</label>
                 <select 
                   value={activeEmotion} 
                   onChange={(e) => setActiveEmotion(e.target.value)} 
                   className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-xl p-3 text-sm font-medium text-white focus:ring-2 focus:ring-[#3186FF]/50 outline-none cursor-pointer appearance-none"
                 >
                   {EMOTION_OPTIONS.map(opt => (
                     <option key={opt.value} value={opt.value}>{opt.label}</option>
                   ))}
                 </select>
              </div>
              <div className="bg-[#212226] border border-[rgba(230,234,240,0.06)] p-4 rounded-2xl">
                 <label className="block text-[10px] font-bold uppercase tracking-widest text-[#B7BFD9] mb-2">Temporary Tempo Overlay</label>
                 <select 
                   value={activeTempo} 
                   onChange={(e) => setActiveTempo(e.target.value)} 
                   className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-xl p-3 text-sm font-medium text-white focus:ring-2 focus:ring-[#3186FF]/50 outline-none cursor-pointer appearance-none"
                 >
                   {TEMPO_OPTIONS.map(opt => (
                     <option key={opt.value} value={opt.value}>{opt.label}</option>
                   ))}
                 </select>
              </div>
            </div>
          </div>

          <div className="mb-8">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <label className="text-sm font-semibold text-[#E6EAF0] flex items-center gap-2 uppercase tracking-widest">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Agent Prompt
              </label>

              {/* Sound FX & Stage Directions */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-[#707580] uppercase tracking-wider font-semibold mr-1">Insert FX:</span>
                {SOUND_FX_PILLS.map(pill => (
                  <button
                    key={pill.tag}
                    type="button"
                    onClick={() => insertSoundFx(pill.tag)}
                    className="px-2.5 py-1 rounded-full text-xs font-mono bg-white/[0.04] hover:bg-white/[0.1] text-[#B7BFD9] hover:text-white border border-white/[0.08] transition-all"
                    title={`Insert ${pill.tag} tag`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full h-36 bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-[1.5rem] p-5 text-white placeholder-[#B7BFD9]/50 focus:outline-none focus:ring-2 focus:ring-[#3186FF]/50 focus:border-[#3186FF]/50 resize-none font-light leading-relaxed transition-all text-base"
              placeholder="Enter context for the agent to synthesize..."
            />
          </div>
        </div>
      )}

      {/* --- DIALOGUE MODE --- */}
      {mode === 'dialogue' && (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
          
          <div className="flex justify-between items-center mb-6 px-1">
             <label className="text-sm font-semibold text-[#E6EAF0] flex items-center gap-2 uppercase tracking-widest">
               <MessageSquare className="w-4 h-4 text-[#3186FF]" />
               Mission Control
             </label>
             <div className="flex items-center gap-2">
                <button 
                  onClick={() => setShowTemplateModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-indigo-300 hover:text-white bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 transition-all shadow-sm"
                >
                  <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                  Presets
                </button>
                <button 
                  onClick={() => setShowLoadSceneModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#B7BFD9] hover:text-white bg-[rgba(230,234,240,0.03)] hover:bg-[rgba(230,234,240,0.08)] transition-all"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Load
                </button>
                <button 
                  onClick={() => setShowSaveSceneModal(true)}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#121317] hover:bg-white bg-[#E6EAF0] transition-all shadow-sm"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
             </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4 relative">
            {/* Character 1 Select */}
            <div className="bg-[#212226] border border-[rgba(230,234,240,0.06)] p-5 rounded-[1.5rem] flex flex-col gap-3 relative overflow-hidden">
               <div className="absolute top-0 left-0 w-1 h-full bg-indigo-500"></div>
               <label className="text-[10px] font-bold text-[#B7BFD9] uppercase tracking-widest flex justify-between items-center">
                 <span>Agent Alpha</span>
                 {activeChar1.isCloned ? (
                   <span className="flex items-center gap-1 text-emerald-400 font-semibold"><Mic className="w-3 h-3" /> Cloned</span>
                 ) : (
                   <span className="text-[9px] text-[#707580] font-normal">{activeChar1.description}</span>
                 )}
               </label>
               <select
                 value={char1Id}
                 onChange={(e) => setChar1Id(e.target.value)}
                 className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] text-sm font-medium text-white rounded-xl p-3 focus:ring-2 focus:ring-indigo-500 outline-none appearance-none cursor-pointer"
               >
                 {personas.map(p => (
                   <option key={p.id} value={p.id}>{p.name} ({p.baseVoice})</option>
                 ))}
               </select>
            </div>
            
            {/* Character 2 Select */}
            <div className="bg-[#212226] border border-[rgba(230,234,240,0.06)] p-5 rounded-[1.5rem] flex flex-col gap-3 relative overflow-hidden">
               <div className="absolute top-0 left-0 w-1 h-full bg-cyan-400"></div>
               <label className="text-[10px] font-bold text-[#B7BFD9] uppercase tracking-widest flex justify-between items-center">
                 <span>Agent Beta</span>
                 {activeChar2.isCloned ? (
                   <span className="flex items-center gap-1 text-emerald-400 font-semibold"><Mic className="w-3 h-3" /> Cloned</span>
                 ) : (
                   <span className="text-[9px] text-[#707580] font-normal">{activeChar2.description}</span>
                 )}
               </label>
               <select
                 value={char2Id}
                 onChange={(e) => setChar2Id(e.target.value)}
                 className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] text-sm font-medium text-white rounded-xl p-3 focus:ring-2 focus:ring-cyan-400 outline-none appearance-none cursor-pointer"
               >
                 {personas.map(p => (
                   <option key={p.id} value={p.id}>{p.name} ({p.baseVoice})</option>
                 ))}
               </select>
            </div>
          </div>
          
          <div className="flex justify-end gap-2 mb-6 px-1">
             <button onClick={() => setShowCloneForm(true)} className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 transition-colors">
               <Mic className="w-3.5 h-3.5" /> Clone Voice
             </button>
             <button onClick={openCreateForm} className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold text-[#3186FF] bg-[#3186FF]/10 hover:bg-[#3186FF]/20 border border-[#3186FF]/20 transition-colors">
               <Plus className="w-3.5 h-3.5" /> New Persona
             </button>
          </div>

          <div className="bg-[#121317] border border-[rgba(230,234,240,0.06)] rounded-[1.5rem] p-5 mb-8 min-h-[300px] max-h-[500px] overflow-y-auto flex flex-col gap-5 shadow-inner">
             {dialogueTurns.length === 0 ? (
                <div className="flex-1 flex items-center justify-center text-[#B7BFD9] text-sm font-medium">
                  Initialize scene sequence...
                </div>
             ) : (
                dialogueTurns.map((turn) => (
                  <div key={turn.id} className={`flex w-full animate-in fade-in slide-in-from-bottom-2 ${turn.speaker === 1 ? 'justify-start' : 'justify-end'}`}>
                    <div className={`w-[85%] sm:w-[75%] rounded-2xl p-4 shadow-md relative group ${
                      turn.speaker === 1
                        ? 'bg-[rgba(99,102,241,0.05)] border border-indigo-500/20 rounded-tl-sm'
                        : 'bg-[rgba(34,211,238,0.05)] border border-cyan-400/20 rounded-tr-sm'
                    }`}>
                      <div className="flex justify-between items-center mb-3">
                        <span className={`text-[10px] font-bold uppercase tracking-widest ${turn.speaker === 1 ? 'text-indigo-400' : 'text-cyan-400'}`}>
                           {turn.speaker === 1 ? activeChar1.name : activeChar2.name}
                        </span>
                        <div className="flex gap-1">
                           <button onClick={() => swapTurnSpeaker(turn.id)} className="text-[#B7BFD9] hover:text-white p-1.5 rounded-full hover:bg-[#2F3034] transition-colors" title="Swap Speaker">
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                           </button>
                           <button onClick={() => removeDialogueTurn(turn.id)} className="text-[#FC413D]/60 hover:text-[#FC413D] p-1.5 rounded-full hover:bg-[#FC413D]/10 transition-colors opacity-0 group-hover:opacity-100" title="Delete Turn">
                              <X className="w-3.5 h-3.5" />
                           </button>
                        </div>
                      </div>
                      
                      <textarea
                        value={turn.text}
                        onChange={(e) => updateTurnText(turn.id, e.target.value)}
                        className="w-full bg-[#18191D]/50 text-base text-white p-4 rounded-xl border border-[rgba(230,234,240,0.06)] focus:outline-none focus:border-[#45474D] resize-none min-h-[80px] font-light"
                        placeholder={`Input transmission for ${turn.speaker === 1 ? activeChar1.name : activeChar2.name}...`}
                      />

                      {/* Turn FX quick pills */}
                      <div className="flex flex-wrap items-center gap-1 mt-2">
                        <span className="text-[9px] uppercase tracking-wider text-[#707580] font-semibold mr-1">FX:</span>
                        {SOUND_FX_PILLS.map(pill => (
                          <button
                            key={pill.tag}
                            type="button"
                            onClick={() => insertTurnSoundFx(turn.id, pill.tag)}
                            className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.04] hover:bg-white/[0.1] text-[#B7BFD9] hover:text-white border border-white/[0.06] transition-all"
                            title={`Insert ${pill.tag}`}
                          >
                            {pill.label}
                          </button>
                        ))}
                      </div>
                      
                      <div className="flex flex-wrap items-center gap-2 mt-3 pt-3 border-t border-[rgba(230,234,240,0.06)] opacity-75 hover:opacity-100 transition-opacity">
                        <select
                          value={turn.emotion || 'Neutral'}
                          onChange={(e) => updateTurnEmotion(turn.id, e.target.value)}
                          className="bg-[#121317] border border-[rgba(230,234,240,0.1)] text-[11px] font-medium text-[#B7BFD9] rounded-full px-3 py-1.5 focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer appearance-none"
                        >
                          {EMOTION_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                        <select
                          value={turn.tempo || 'Normal'}
                          onChange={(e) => updateTurnTempo(turn.id, e.target.value)}
                          className="bg-[#121317] border border-[rgba(230,234,240,0.1)] text-[11px] font-medium text-[#B7BFD9] rounded-full px-3 py-1.5 focus:ring-1 focus:ring-cyan-400 outline-none cursor-pointer appearance-none"
                        >
                          {TEMPO_OPTIONS.map(opt => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>

                    </div>
                  </div>
                ))
             )}
             
             <button
               onClick={addDialogueTurn}
               className="self-center mt-4 flex items-center gap-2 py-2.5 px-6 rounded-full border border-[rgba(230,234,240,0.1)] bg-[#212226] text-[#E6EAF0] hover:bg-[#2F3034] hover:text-white transition-all text-sm font-semibold shadow-lg active:scale-95"
             >
               <Plus className="w-4 h-4" /> Add Sequence
             </button>
          </div>
        </div>
      )}

      {/* --- TRANSCRIBE MODE (FULLY UPGRADED PRO WORKSPACE) --- */}
      {mode === 'transcribe' && (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-6">
          
          {/* Header & Source Mode Switcher */}
          <div className="flex items-center justify-between px-1">
             <label className="text-sm font-semibold text-[#E6EAF0] flex items-center gap-2 uppercase tracking-widest">
               <FileText className="w-4 h-4 text-emerald-400" />
               Media Ingestion Engine
             </label>
             <div className="flex gap-1 bg-[#121317] p-1 rounded-full border border-white/[0.08]">
                <button 
                  onClick={() => setTranscribeInputMode('upload')} 
                  className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-all ${
                    transcribeInputMode === 'upload' 
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm' 
                      : 'text-[#B7BFD9] hover:text-white'
                  }`}
                >
                  <Upload className="w-3.5 h-3.5 inline mr-1.5" />
                  Upload Media
                </button>
                <button 
                  onClick={() => setTranscribeInputMode('record')} 
                  className={`px-4 py-1.5 text-xs font-semibold rounded-full transition-all ${
                    transcribeInputMode === 'record' 
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm' 
                      : 'text-[#B7BFD9] hover:text-white'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5 inline mr-1.5" />
                  Live Mic
                </button>
             </div>
          </div>

          {/* Media Input Area */}
          <div className="bg-[#121317] border border-white/[0.08] rounded-[1.75rem] p-6 shadow-inner">
            {transcribeInputMode === 'upload' ? (
              <div className="space-y-4">
                <div className="relative group border-2 border-dashed border-white/[0.12] hover:border-emerald-500/50 rounded-2xl p-8 transition-all bg-[#18191D]/40 hover:bg-[#18191D]/70 flex flex-col items-center justify-center text-center cursor-pointer min-h-[200px]">
                  <input 
                    type="file" 
                    accept="audio/*,video/*" 
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        setSelectedFile(e.target.files[0]);
                        setTranscription('');
                        setTranscribeError('');
                      }
                    }}
                  />
                  <div className="p-4 bg-white/[0.04] group-hover:bg-emerald-500/10 rounded-2xl mb-4 group-hover:scale-105 transition-all shadow-inner border border-white/[0.06]">
                     <Upload className="w-8 h-8 text-[#B7BFD9] group-hover:text-emerald-400 transition-colors" />
                  </div>
                  <h4 className="text-white font-medium mb-1.5 truncate max-w-full px-4 text-base">
                    {selectedFile ? selectedFile.name : 'Drag & drop audio or video file here'}
                  </h4>
                  <p className="text-xs text-[#8f929b] font-light">
                    {selectedFile 
                      ? `${(selectedFile.size / 1024 / 1024).toFixed(2)} MB • Ready for processing` 
                      : 'Accepts MP3, WAV, M4A, FLAC, MP4, WebM (Studio 24kHz ready)'}
                  </p>
                </div>

                {/* Inline Audio Preview Player */}
                {previewAudioUrl && (
                  <div className="bg-[#18191D] border border-white/[0.08] rounded-xl p-3.5 flex items-center justify-between gap-4 animate-in fade-in">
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
                        className="w-10 h-10 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black flex items-center justify-center transition-transform active:scale-95 shrink-0 shadow-lg"
                        title={previewIsPlaying ? "Pause preview" : "Play preview audio"}
                      >
                        {previewIsPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                      </button>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-white truncate">
                          {selectedFile?.name || 'Uploaded Audio'}
                        </p>
                        <p className="text-[10px] text-emerald-400 font-mono">
                          {previewIsPlaying ? "Playing audio preview..." : "Click to inspect audio before transcribe"}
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
                      className="text-xs text-[#FC413D]/70 hover:text-[#FC413D] px-2.5 py-1 rounded-lg hover:bg-[#FC413D]/10 transition-colors shrink-0"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-white/[0.08] rounded-2xl p-8 bg-[#18191D]/40 flex flex-col items-center justify-center text-center min-h-[220px]">
                {transcribeRecordState === 'idle' && (
                  <div className="flex flex-col items-center">
                    <button 
                      onClick={startTranscribeRecording} 
                      className="w-20 h-20 bg-emerald-500 hover:bg-emerald-400 text-black rounded-full flex items-center justify-center shadow-[0_0_40px_rgba(16,185,129,0.35)] transition-all hover:scale-105 active:scale-95 mb-4 group"
                    >
                      <Mic className="w-8 h-8 group-hover:scale-110 transition-transform" />
                    </button>
                    <p className="text-white font-semibold text-base">Record Voice Memo</p>
                    <p className="text-xs text-[#8f929b] mt-1 font-light">Direct stream capture via Web Audio</p>
                  </div>
                )}
                
                {transcribeRecordState === 'recording' && (
                  <div className="flex flex-col items-center">
                    <div className="flex items-center gap-2 mb-3 px-3 py-1 rounded-full bg-[#FC413D]/10 border border-[#FC413D]/30 text-[#FC413D] text-xs font-mono font-bold animate-pulse">
                      <span className="w-2 h-2 rounded-full bg-[#FC413D]" />
                      LIVE RECORDING • {Math.floor(recordingSeconds / 60).toString().padStart(2, '0')}:{(recordingSeconds % 60).toString().padStart(2, '0')}
                    </div>

                    <button 
                      onClick={stopTranscribeRecording} 
                      className="w-20 h-20 bg-[#121317] border-2 border-[#FC413D] text-[#FC413D] hover:bg-[#FC413D]/10 rounded-full flex items-center justify-center transition-all animate-pulse shadow-[0_0_30px_rgba(252,65,61,0.3)] mb-4"
                      title="Stop recording"
                    >
                      <Square className="w-7 h-7 fill-current" />
                    </button>
                    <p className="text-[#FC413D] font-medium text-sm">Tap square to complete capture</p>
                  </div>
                )}

                {transcribeRecordState === 'recorded' && (
                  <div className="flex flex-col items-center animate-in zoom-in-95 duration-200 w-full max-w-sm">
                    <div className="w-14 h-14 bg-emerald-500/10 border border-emerald-500/30 rounded-full flex items-center justify-center mb-3">
                       <Activity className="w-7 h-7 text-emerald-400" />
                    </div>
                    <p className="text-white font-semibold text-base">Audio Recorded</p>
                    <p className="text-xs text-[#8f929b] mt-0.5 mb-4">
                      Captured session ({Math.floor(recordingSeconds / 60)}m {recordingSeconds % 60}s)
                    </p>

                    {previewAudioUrl && (
                      <div className="w-full bg-[#121317] border border-white/[0.08] rounded-xl p-3 flex items-center justify-between gap-3 mb-4">
                        <audio 
                          ref={previewAudioRef} 
                          src={previewAudioUrl} 
                          onEnded={() => setPreviewIsPlaying(false)} 
                          className="hidden" 
                        />
                        <button
                          type="button"
                          onClick={togglePreviewPlayback}
                          className="w-9 h-9 rounded-full bg-emerald-500 hover:bg-emerald-400 text-black flex items-center justify-center transition-transform active:scale-95 shrink-0"
                        >
                          {previewIsPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                        </button>
                        <span className="text-xs text-[#B7BFD9] font-mono truncate flex-1 text-left">
                          {previewIsPlaying ? "Playing recorded audio..." : "Listen to recording"}
                        </span>
                      </div>
                    )}
                    
                    <button 
                      onClick={clearTranscribeRecording} 
                      className="text-xs font-semibold text-[#FC413D]/80 hover:text-[#FC413D] hover:bg-[#FC413D]/10 px-4 py-2 rounded-full transition-colors"
                    >
                      Discard & Record Again
                    </button>
                  </div>
                )}
              </div>
            )}
            
            {transcribeError && (
              <div className="mt-4 p-3 bg-[#FC413D]/10 border border-[#FC413D]/30 rounded-xl text-xs font-medium text-[#FC413D] flex items-center gap-2">
                <X className="w-4 h-4 shrink-0" />
                <span>{transcribeError}</span>
              </div>
            )}
          </div>

          {/* Engine Parameters Suite */}
          <div className="bg-[#121317] border border-white/[0.08] rounded-[1.75rem] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#A8ABB3] uppercase tracking-wider flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
                Output Configuration
              </span>
              <span className="text-[10px] text-[#6d717b] uppercase font-mono">Gemini 3 Multimodal</span>
            </div>

            {/* Mode selection pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'verbatim', label: 'Verbatim Forensic', desc: 'Exact timestamps & sound FX' },
                { id: 'clean', label: 'Clean Editorial', desc: 'No stutter, filler words or um' },
                { id: 'summary', label: 'Executive Summary', desc: 'Key takeaways & action items' },
                { id: 'srt', label: 'Subtitle Track (.SRT)', desc: 'Broadcast ready captions' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setTranscribeMode(m.id as TranscribeMode)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    transcribeMode === m.id
                      ? 'bg-emerald-500/10 border-emerald-500/50 text-white shadow-sm'
                      : 'bg-[#18191D]/40 border-white/[0.06] text-[#8f929b] hover:text-white hover:bg-[#18191D]'
                  }`}
                >
                  <p className={`text-xs font-bold ${transcribeMode === m.id ? 'text-emerald-400' : 'text-white'}`}>
                    {m.label}
                  </p>
                  <p className="text-[10px] text-[#8f929b] mt-0.5 leading-snug">{m.desc}</p>
                </button>
              ))}
            </div>

            {/* Language & Diarization toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/[0.06]">
              {/* Language Selector */}
              <div className="bg-[#18191D]/60 border border-white/[0.06] p-2.5 rounded-xl flex items-center justify-between">
                <label className="text-[11px] font-semibold text-[#8f929b] flex items-center gap-1.5">
                  <Languages className="w-3.5 h-3.5 text-cyan-400" />
                  Language
                </label>
                <select
                  value={transcribeLanguage}
                  onChange={(e) => setTranscribeLanguage(e.target.value as any)}
                  className="bg-[#121317] border border-white/10 text-xs text-white rounded-lg px-2.5 py-1 outline-none cursor-pointer"
                >
                  <option value="auto">Auto Detect</option>
                  <option value="nl">Nederlands (NL)</option>
                  <option value="en">English (EN)</option>
                </select>
              </div>

              {/* Timestamps toggle */}
              <button
                type="button"
                onClick={() => setTranscribeTimestamps(!transcribeTimestamps)}
                className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                  transcribeTimestamps
                    ? 'bg-white/[0.06] border-white/20 text-white'
                    : 'bg-[#18191D]/40 border-white/[0.06] text-[#8f929b]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <Clock className="w-3.5 h-3.5 text-indigo-400" />
                  Include Timestamps
                </span>
                <span className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[10px] ${
                  transcribeTimestamps ? 'bg-indigo-500 text-white' : 'bg-white/10 text-transparent'
                }`}>✓</span>
              </button>

              {/* Diarization toggle */}
              <button
                type="button"
                onClick={() => setTranscribeDiarization(!transcribeDiarization)}
                className={`p-2.5 rounded-xl border flex items-center justify-between text-xs transition-all ${
                  transcribeDiarization
                    ? 'bg-white/[0.06] border-white/20 text-white'
                    : 'bg-[#18191D]/40 border-white/[0.06] text-[#8f929b]'
                }`}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <User className="w-3.5 h-3.5 text-amber-400" />
                  Speaker Diarization
                </span>
                <span className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[10px] ${
                  transcribeDiarization ? 'bg-amber-500 text-black font-bold' : 'bg-white/10 text-transparent'
                }`}>✓</span>
              </button>
            </div>
          </div>

          {/* Extracted Data & Pro Export Suite */}
          {transcription && (
            <div className="bg-[#121317] border border-white/[0.08] rounded-[1.75rem] p-6 space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
              {/* Stats & Title Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-t-0 border-b border-white/[0.06]">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Extraction Output
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-mono">
                    {transcribeMode.toUpperCase()}
                  </span>
                </div>

                <div className="flex items-center gap-3 text-xs font-mono text-[#8f929b]">
                  <span>{transcription.trim().split(/\s+/).filter(Boolean).length} words</span>
                  <span>•</span>
                  <span>~{Math.max(1, Math.ceil(transcription.trim().split(/\s+/).filter(Boolean).length / 180))} min read</span>
                  <span>•</span>
                  <span>{transcription.length} chars</span>
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={handleCopyTranscript}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-white border border-white/[0.08] transition-all"
                  >
                    {copiedToClipboard ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-[#B7BFD9]" />}
                    {copiedToClipboard ? 'Copied!' : 'Copy'}
                  </button>

                  <button
                    onClick={() => handleDownloadTranscript('txt')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-[#B7BFD9] hover:text-white border border-white/[0.08] transition-all"
                    title="Download as plain text file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .TXT
                  </button>

                  <button
                    onClick={() => handleDownloadTranscript('srt')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-[#B7BFD9] hover:text-white border border-white/[0.08] transition-all"
                    title="Download as subtitle (.srt)"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .SRT
                  </button>

                  <button
                    onClick={() => handleDownloadTranscript('md')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/[0.05] hover:bg-white/[0.1] text-[#B7BFD9] hover:text-white border border-white/[0.08] transition-all"
                    title="Download as Markdown report"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .MD
                  </button>
                </div>

                {/* Instant Send to Agent Scene Feature */}
                <button
                  type="button"
                  onClick={handleSendToAgentScene}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 hover:text-white border border-indigo-500/40 transition-all shadow-sm"
                  title="Send transcript dialogue into Agent Scene to re-synthesize with voice personas"
                >
                  <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                  Load into Agent Scene ⚡
                </button>
              </div>

              {/* Editable / Formatted Transcript Area */}
              <textarea
                value={transcription}
                onChange={(e) => setTranscription(e.target.value)}
                className="w-full h-72 bg-[#18191D] border border-white/[0.08] rounded-2xl p-5 text-white focus:outline-none focus:ring-1 focus:ring-emerald-500/50 resize-y font-mono text-xs sm:text-sm leading-relaxed scrollbar-thin scrollbar-thumb-[#45474D]"
                placeholder="Transcribed text will appear here..."
              />
            </div>
          )}

        </div>
      )}

      {/* --- BATCH MODE --- */}
      {mode === 'batch' && (
        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
           <div className="flex items-center justify-between mb-6 px-1">
               <label className="text-sm font-semibold text-[#E6EAF0] flex items-center gap-2 uppercase tracking-widest">
                 <ListOrdered className="w-4 h-4 text-[#3186FF]" />
                 Execution Queue
               </label>
               <div className="flex items-center gap-4">
                 <span className="text-xs font-medium text-[#B7BFD9]">{batchQueue.length} items</span>
                 {batchQueue.length > 0 && (
                    <button 
                      onClick={() => setBatchQueue([])} 
                      className="text-xs font-semibold text-[#FC413D]/80 hover:text-[#FC413D] hover:bg-[#FC413D]/10 px-3 py-1.5 rounded-full transition-colors"
                    >
                      Clear Queue
                    </button>
                 )}
               </div>
           </div>

           <div className="bg-[#121317] border border-[rgba(230,234,240,0.06)] rounded-[1.5rem] p-5 mb-8 min-h-[300px] max-h-[500px] overflow-y-auto flex flex-col gap-3 shadow-inner scrollbar-thin scrollbar-thumb-[#45474D]">
              {batchQueue.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-[#B7BFD9] text-sm font-medium gap-3 opacity-60">
                    <ListPlus className="w-10 h-10" />
                    Queue is empty. Add tasks from Single or Agent modes.
                  </div>
              ) : (
                  batchQueue.map((item, index) => (
                     <div key={item.id} className="bg-[#212226] border border-[rgba(230,234,240,0.06)] p-4 rounded-2xl flex items-center justify-between group hover:bg-[#2F3034] hover:border-[rgba(230,234,240,0.12)] transition-all">
                         <div className="flex items-center gap-4 min-w-0">
                            <div className="w-8 h-8 rounded-full bg-[#121317] border border-[rgba(230,234,240,0.06)] flex items-center justify-center text-[#B7BFD9] shadow-inner shrink-0">
                               <span className="text-xs font-bold">{index + 1}</span>
                            </div>
                            <div className="flex flex-col min-w-0">
                               <div className="flex items-center gap-2 mb-1">
                                  {item.type === 'single' ? <User className="w-3.5 h-3.5 text-indigo-400"/> : <MessageSquare className="w-3.5 h-3.5 text-cyan-400"/>}
                                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#E6EAF0]">
                                     {item.type === 'single' ? 'Single Speaker' : 'Agent Scene'}
                                  </span>
                                  <span className="text-[10px] text-[#B7BFD9]/70 px-1.5 py-0.5 bg-[#121317] rounded-full">
                                    {item.type === 'single' ? item.persona.name : `${item.persona1.name} & ${item.persona2.name}`}
                                  </span>
                               </div>
                               <p className="text-sm text-[#B7BFD9] truncate max-w-[220px] sm:max-w-[350px]">
                                  {item.type === 'single' ? item.text : `Scene excerpt: "${item.turns[0]?.text || 'Empty scene'}"`}
                               </p>
                            </div>
                         </div>
                         <button 
                            onClick={() => removeFromBatch(item.id)} 
                            className="p-2 text-[#FC413D]/60 hover:text-[#FC413D] hover:bg-[#FC413D]/10 rounded-full transition-colors opacity-0 group-hover:opacity-100 shrink-0"
                            title="Remove from queue"
                         >
                            <X className="w-4 h-4" />
                         </button>
                     </div>
                  ))
              )}
           </div>
        </div>
      )}

      {/* Action Buttons Container */}
      {mode === 'transcribe' ? (
        <button
          onClick={handleTranscribeClick}
          disabled={isTranscribing || !activeFileForTranscription}
          className="w-full py-4 px-6 bg-[#E6EAF0] hover:bg-white text-[#121317] font-bold text-lg rounded-full shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 transition-all duration-200 active:scale-[0.99]"
        >
          {isTranscribing ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> Processing Transcripts...</>
          ) : (
            <><FileText className="w-5 h-5 fill-current" /> Execute Transcription</>
          )}
        </button>
      ) : mode === 'batch' ? (
        <button
          onClick={handleExecuteBatch}
          disabled={isLoading || batchQueue.length === 0}
          className="w-full py-4 px-6 bg-[#E6EAF0] hover:bg-white text-[#121317] font-bold text-lg rounded-full shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 transition-all duration-200 active:scale-[0.99]"
        >
          {isLoading ? (
            <><Loader2 className="w-5 h-5 animate-spin" /> Processing Queue...</>
          ) : (
            <><Play className="w-5 h-5 fill-current ml-1" /> Execute Batch Sequence</>
          )}
        </button>
      ) : (
        <div className="flex gap-3">
          <button
            id="primary-generate-btn"
            onClick={handleGenerate}
            disabled={isLoading || (mode === 'single' ? !text.trim() : dialogueTurns.filter(t => t.text.trim()).length === 0)}
            className="flex-1 py-4 px-6 bg-[#E6EAF0] hover:bg-white text-[#121317] font-bold text-lg rounded-full shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3 transition-all duration-200 active:scale-[0.99]"
          >
            {isLoading ? (
              <><Loader2 className="w-5 h-5 animate-spin" /> Processing Artifact...</>
            ) : (
              <><Play className="w-5 h-5 fill-current ml-1" /> Execute Synthesis</>
            )}
          </button>
          <button
            onClick={handleAddToBatch}
            disabled={isLoading || (mode === 'single' ? !text.trim() : dialogueTurns.filter(t => t.text.trim()).length === 0)}
            className="py-4 px-6 bg-[rgba(230,234,240,0.06)] hover:bg-[rgba(230,234,240,0.12)] text-[#B7BFD9] hover:text-white rounded-full transition-all duration-200 active:scale-[0.95] disabled:opacity-50 flex items-center justify-center"
            title="Add configuration to Batch Queue"
          >
             <ListPlus className="w-6 h-6" />
          </button>
        </div>
      )}

      {/* --- MODALS --- */}

      {/* Save Scene Modal */}
      {showSaveSceneModal && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#121317]/80 backdrop-blur-md rounded-[2rem] animate-in fade-in duration-200">
          <div className="bg-[#18191D] border border-[rgba(230,234,240,0.06)] rounded-[1.5rem] p-8 w-full max-w-sm shadow-2xl relative">
            <button onClick={() => setShowSaveSceneModal(false)} className="absolute top-5 right-5 text-[#B7BFD9] hover:text-white"><X className="w-5 h-5" /></button>
            <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2"><Save className="w-5 h-5 text-[#3186FF]" /> Save Scene</h3>
            <form onSubmit={handleSaveScene} className="space-y-5">
              <div>
                <label className="block text-xs font-bold text-[#B7BFD9] uppercase tracking-widest mb-2">Scene Name</label>
                <input 
                  type="text" 
                  required 
                  value={saveSceneName} 
                  onChange={(e) => setSaveSceneName(e.target.value)} 
                  placeholder="e.g., Sequence Alpha" 
                  className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-xl p-3 text-sm font-medium text-white focus:ring-2 focus:ring-[#3186FF]/50 outline-none" 
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setShowSaveSceneModal(false)} className="flex-1 py-3 px-4 bg-[rgba(230,234,240,0.06)] text-[#E6EAF0] rounded-full font-semibold hover:bg-[#2F3034] transition-colors">Cancel</button>
                <button type="submit" disabled={!saveSceneName.trim()} className="flex-1 py-3 px-4 bg-[#3186FF] text-white rounded-full font-semibold hover:bg-[#3186FF]/90 disabled:opacity-50 transition-colors">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Load Scene Modal */}
      {showLoadSceneModal && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#121317]/80 backdrop-blur-md rounded-[2rem] animate-in fade-in duration-200">
          <div className="bg-[#18191D] border border-[rgba(230,234,240,0.06)] rounded-[1.5rem] p-8 w-full max-w-md shadow-2xl relative flex flex-col max-h-[80%]">
            <button onClick={() => setShowLoadSceneModal(false)} className="absolute top-5 right-5 text-[#B7BFD9] hover:text-white"><X className="w-5 h-5" /></button>
            <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2"><FolderOpen className="w-5 h-5 text-[#3186FF]" /> Load Sequence</h3>
            
            <div className="flex-1 overflow-y-auto space-y-3 pr-2 scrollbar-thin scrollbar-thumb-[#45474D]">
              {savedScenes.length === 0 ? (
                <div className="text-center py-10 text-[#B7BFD9] text-sm font-medium">
                  No sequences stored in memory.
                </div>
              ) : (
                savedScenes.map(scene => (
                  <div key={scene.id} className="group bg-[#212226] border border-[rgba(230,234,240,0.06)] p-4 rounded-2xl flex items-center justify-between hover:bg-[#2F3034] transition-all cursor-pointer" onClick={() => handleLoadScene(scene)}>
                    <div className="flex-1 min-w-0 pr-4">
                      <h4 className="text-base font-semibold text-white truncate">{scene.name}</h4>
                      <div className="flex items-center gap-3 mt-1.5 text-xs text-[#B7BFD9]">
                        <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {new Date(scene.date).toLocaleDateString()}</span>
                        <span>•</span>
                        <span className="font-mono">{scene.turns.length} turns</span>
                      </div>
                    </div>
                    <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button 
                        onClick={(e) => { e.stopPropagation(); handleLoadScene(scene); }}
                        className="p-2.5 bg-[#3186FF]/10 text-[#3186FF] hover:bg-[#3186FF] hover:text-white rounded-full transition-colors"
                        title="Load Scene"
                      >
                        <FolderOpen className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={(e) => handleDeleteScene(e, scene.id)}
                        className="p-2.5 bg-[#FC413D]/10 text-[#FC413D] hover:bg-[#FC413D] hover:text-white rounded-full transition-colors"
                        title="Delete Scene"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Dialogue Presets / Templates Modal */}
      {showTemplateModal && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#121317]/85 backdrop-blur-md rounded-[2rem] animate-in fade-in duration-200">
          <div className="bg-[#18191D] border border-white/[0.1] rounded-[1.75rem] p-7 w-full max-w-lg shadow-[0_32px_80px_rgba(0,0,0,0.6)] relative flex flex-col max-h-[85%]">
            <button 
              onClick={() => setShowTemplateModal(false)} 
              className="absolute top-5 right-5 text-[#B7BFD9] hover:text-white p-1 rounded-full hover:bg-white/[0.06] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            
            <div className="mb-5">
              <h3 className="text-xl font-bold text-white flex items-center gap-2 mb-1">
                <Wand2 className="w-5 h-5 text-indigo-400" /> 
                Dialogue Presets
              </h3>
              <p className="text-xs text-[#8f929b]">
                Select a pre-configured multi-speaker scene with expressive emotions and sound FX.
              </p>
            </div>
            
            <div className="flex-1 overflow-y-auto space-y-3 pr-1 scrollbar-thin scrollbar-thumb-[#45474D]">
              {DIALOGUE_TEMPLATES.map((tpl) => (
                <div 
                  key={tpl.name}
                  onClick={() => applyDialogueTemplate(tpl)}
                  className="group bg-[#212226] border border-white/[0.06] hover:border-indigo-500/50 p-4 rounded-2xl flex flex-col gap-2 hover:bg-[#282a30] transition-all cursor-pointer relative overflow-hidden"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-white group-hover:text-indigo-300 transition-colors">
                      {tpl.name}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.06] text-[#A8ABB3] border border-white/[0.08]">
                      {tpl.persona1Base} & {tpl.persona2Base}
                    </span>
                  </div>

                  <p className="text-xs text-[#8f929b] leading-relaxed">
                    {tpl.description}
                  </p>

                  <div className="mt-1 pt-2 border-t border-white/[0.04] text-[11px] text-[#A8ABB3]/80 italic truncate font-light">
                    "{tpl.turns[0].text}"
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 mt-2 border-t border-white/[0.06] flex justify-end">
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="px-5 py-2 rounded-full text-xs font-semibold text-[#B7BFD9] hover:text-white bg-white/[0.05] hover:bg-white/[0.1] transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voice Cloning Modal */}
      {showCloneForm && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#121317]/80 backdrop-blur-md rounded-[2rem] animate-in fade-in duration-200">
          <div className="bg-[#18191D] border border-[rgba(230,234,240,0.06)] rounded-[1.5rem] p-8 w-full max-w-md shadow-2xl relative">
            <button 
              onClick={() => { setShowCloneForm(false); resetForms(); }}
              className="absolute top-5 right-5 text-[#B7BFD9] hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
              <Mic className="w-5 h-5 text-emerald-400" /> Voice Cloning Protocol
            </h3>
            <div className="space-y-6">
              {cloneState === 'idle' || cloneState === 'recording' ? (
                <>
                  <div className="bg-[#212226] border border-[rgba(230,234,240,0.06)] rounded-[1.5rem] p-5 shadow-inner">
                    <p className="text-[10px] text-[#B7BFD9] mb-3 font-bold uppercase tracking-widest">Calibration Script:</p>
                    <p className="text-base text-white font-serif leading-relaxed italic">
                      "The quick brown fox jumps over the lazy dog. Voice cloning technology allows artificial intelligence to understand the unique characteristics of speech, including tone, pitch, and cadence."
                    </p>
                  </div>
                  <div className="flex flex-col items-center justify-center py-6">
                    {cloneState === 'idle' ? (
                      <button onClick={startRecording} className="w-20 h-20 bg-[#FC413D] hover:bg-[#FC413D]/90 text-white rounded-full flex items-center justify-center shadow-[0_0_20px_rgba(252,65,61,0.3)] transition-all hover:scale-105">
                        <Mic className="w-8 h-8" />
                      </button>
                    ) : (
                      <button onClick={stopRecording} className="w-20 h-20 bg-[#121317] border-2 border-[#FC413D] text-[#FC413D] hover:bg-[#FC413D]/10 rounded-full flex items-center justify-center transition-all animate-pulse">
                        <Square className="w-8 h-8 fill-current" />
                      </button>
                    )}
                    <p className="text-sm font-medium text-[#B7BFD9] mt-5">
                      {cloneState === 'idle' ? 'Click to begin calibration' : 'Recording... Click to stop'}
                    </p>
                    {cloneError && (
                      <p className="text-xs font-medium text-[#FC413D] mt-3 text-center">{cloneError}</p>
                    )}
                  </div>
                </>
              ) : cloneState === 'recorded' || cloneState === 'training' ? (
                 <form onSubmit={trainClonedVoice} className="space-y-5 animate-in slide-in-from-right-4 duration-300">
                    <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-2xl p-4 flex items-center gap-4">
                      <div className="w-12 h-12 bg-emerald-500/20 rounded-full flex items-center justify-center"><Activity className="w-6 h-6 text-emerald-400" /></div>
                      <div>
                        <p className="text-base font-bold text-emerald-400">Data Captured</p>
                        <p className="text-xs text-emerald-400/70 font-medium">Ready for model training.</p>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#B7BFD9] uppercase tracking-widest mb-2">Assign Designation</label>
                      <input type="text" required value={cloneName} onChange={(e) => setCloneName(e.target.value)} placeholder="e.g., Operator Primary" className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-xl p-3 text-sm font-medium text-white focus:ring-2 focus:ring-emerald-500/50 outline-none" disabled={cloneState === 'training'} />
                    </div>
                    <button type="submit" disabled={!cloneName.trim() || cloneState === 'training'} className="w-full py-4 px-4 bg-[#E6EAF0] text-[#121317] rounded-full font-bold hover:bg-white disabled:opacity-50 transition-colors flex items-center justify-center gap-2">
                      {cloneState === 'training' ? <><Loader2 className="w-5 h-5 animate-spin" />Processing Voice Data...</> : 'Train Custom Model'}
                    </button>
                 </form>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Advanced Persona Builder Modal */}
      {showCreateForm && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 bg-[#121317]/80 backdrop-blur-md rounded-[2rem] animate-in fade-in duration-200">
          <div className="bg-[#18191D] border border-[rgba(230,234,240,0.06)] rounded-[1.5rem] p-8 w-full max-w-lg shadow-2xl relative">
            <button onClick={() => { setShowCreateForm(false); resetForms(); }} className="absolute top-5 right-5 text-[#B7BFD9] hover:text-white"><X className="w-5 h-5" /></button>
            <h3 className="text-xl font-bold text-white mb-6 flex items-center gap-2"><SlidersHorizontal className="w-5 h-5 text-[#3186FF]" /> {editingPersonaId ? 'Modify Style Vector' : 'Style Vector Builder'}</h3>
            
            <form onSubmit={handleSavePersona} className="space-y-6">
              <div className="grid grid-cols-2 gap-5">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-bold text-[#B7BFD9] uppercase tracking-widest mb-2">Designation</label>
                  <input type="text" required value={newPersonaName} onChange={(e) => setNewPersonaName(e.target.value)} placeholder="e.g., Instructor" className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-xl p-3 text-sm font-medium text-white focus:ring-2 focus:ring-[#3186FF]/50 outline-none" />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-bold text-[#B7BFD9] uppercase tracking-widest mb-2">Base Model</label>
                  <select value={newPersonaBase} onChange={(e) => setNewPersonaBase(e.target.value as VoiceName)} className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-xl p-3 text-sm font-medium text-white focus:ring-2 focus:ring-[#3186FF]/50 outline-none appearance-none cursor-pointer">
                    {DEFAULT_PERSONAS.map(p => <option key={p.id} value={p.baseVoice}>{p.name} ({p.description})</option>)}
                  </select>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-[#212226] border border-[rgba(230,234,240,0.06)] space-y-5 shadow-inner">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#E6EAF0]">Vocal Parameters</p>
                
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#B7BFD9] mb-1.5">Emotion Matrix</label>
                    <select value={personaEmotion} onChange={(e) => setPersonaEmotion(e.target.value)} className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-lg p-2.5 text-sm font-medium text-white focus:ring-2 focus:ring-[#3186FF]/50 outline-none appearance-none cursor-pointer">
                      {EMOTION_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#B7BFD9] mb-1.5">Velocity / Tempo</label>
                    <select value={personaSpeed} onChange={(e) => setPersonaSpeed(e.target.value)} className="w-full bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-lg p-2.5 text-sm font-medium text-white focus:ring-2 focus:ring-[#3186FF]/50 outline-none appearance-none cursor-pointer">
                      {TEMPO_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B7BFD9] mb-1.5">Custom Prompt (Optional)</label>
                  <textarea value={personaExtra} onChange={(e) => setPersonaExtra(e.target.value)} placeholder="e.g., speak with a thick Scottish accent" className="w-full h-20 bg-[#121317] border border-[rgba(230,234,240,0.1)] rounded-lg p-3 text-sm font-medium text-white placeholder-[#B7BFD9]/40 focus:ring-2 focus:ring-[#3186FF]/50 outline-none resize-none" />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => { setShowCreateForm(false); resetForms(); }} className="flex-1 py-3 px-4 bg-[rgba(230,234,240,0.06)] text-[#E6EAF0] rounded-full font-semibold hover:bg-[#2F3034] transition-colors">Cancel</button>
                <button type="submit" disabled={!newPersonaName.trim()} className="flex-1 py-3 px-4 bg-[#E6EAF0] text-[#121317] rounded-full font-bold hover:bg-white disabled:opacity-50 transition-colors">Apply Vector</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ControlPanel;