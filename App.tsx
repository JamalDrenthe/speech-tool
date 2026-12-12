import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  MotionConfig,
  motion,
  AnimatePresence,
  useScroll,
  useTransform,
} from 'framer-motion';
import ControlPanel from './components/ControlPanel';
import Header from './components/Header';
import WorkspaceDashboard, { type WorkspaceView } from './components/WorkspaceDashboard';
import { boundedArtifactBytes, recentProjects, writeProject, type Project, type ProjectDraft } from './services/projectHistory';
import { readProfile, saveProfile, type WorkspaceProfile } from './services/workspaceProfile';
import './workspace.css';
import StaticWaveform from './components/StaticWaveform';
import TiltCard from './components/TiltCard';
import { ownerEmail } from './services/speechAccess';
import { prepareTranscript } from './utils/prepareTranscript';
import { generateSpeech, generateDialogue, transcribeMedia } from './services/geminiService';
import {
  decodeBase64,
  decodeAudioData,
  concatAudioBuffers,
  bufferToWav,
  analyzeAudioBuffer
} from './utils/audioUtils';
import {
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
  SCROLL_SECTION_VARIANTS,
} from './utils/motionPresets';
import { VoicePersona, AudioState, DialogueTurn, BatchItem, TranscribeOptions } from './types';
import {
  Download,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  AlertCircle,
  Repeat,
  Gauge,
  X,
  Loader2,
  History,
  Mic,
  MessageSquare,
  FileText,
  ArrowUpRight
} from 'lucide-react';

interface RecentTake {
  id: string;
  label: string;
  duration: number;
  buffer: AudioBuffer;
  bpm?: number;
  key?: string;
}

type StudioMode = 'single' | 'dialogue' | 'transcribe' | 'batch';

const WORKFLOW_CARDS: {
  mode: StudioMode;
  title: string;
  subtitle: string;
  description: string;
  accentVar: string;
  icon: 'mic' | 'dialogue' | 'transcribe';
}[] = [
  {
    mode: 'single',
    title: 'Single & Batch Narration',
    subtitle: '12+ Voice Personas',
    description: 'Shape delivery with emotion presets, pacing control, inline stage cues, and multi-script batch rendering.',
    accentVar: 'var(--accent)',
    icon: 'mic',
  },
  {
    mode: 'dialogue',
    title: 'Two-Speaker Dialogue',
    subtitle: 'Turn-by-Turn Casting',
    description: 'Cast two distinct voices, reorder and edit lines, apply scene templates, and save reusable scripts.',
    accentVar: 'var(--emerald)',
    icon: 'dialogue',
  },
  {
    mode: 'transcribe',
    title: 'Media Transcription',
    subtitle: 'Upload or Record Mic',
    description: 'Extract verbatim transcripts, editorial summaries, or SRT subtitles with timestamps and speaker labels.',
    accentVar: 'var(--accent-hover)',
    icon: 'transcribe',
  },
];

interface StudioProps {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  accountEmail: string | null;
  accountUid: string;
  accountName?: string | null;
  isTester?: boolean;
  onResetPassword?: () => Promise<void>;
  onLogout: () => void;
  onManageRequests?: () => void;
}
const App: React.FC<StudioProps> = ({ theme, toggleTheme, accountEmail, accountUid, accountName, isTester=false, onResetPassword, onLogout, onManageRequests }) => {
  const [audioState, setAudioState] = useState<AudioState>({
    buffer: null,
    isPlaying: false,
    isLoading: false,
    error: null,
    duration: 0,
    bpm: undefined,
    key: undefined
  });

  const [currentTime, setCurrentTime] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(1.0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [recentTakes, setRecentTakes] = useState<RecentTake[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [requestedMode, setRequestedMode] = useState<{ mode: StudioMode; nonce: number; draft?: ProjectDraft; fresh?: boolean } | undefined>(undefined);
  const [view,setView] = useState<WorkspaceView>('dashboard');
  const [rows,setRows] = useState<Array<Omit<Project,'sound'|'text'>>>([]);
  const [historyLoading,setHistoryLoading] = useState(true);
  const [workspaceNotice,setWorkspaceNotice] = useState('');
  const [projectRefresh,setProjectRefresh] = useState(0);
  const [profile,setProfile] = useState<WorkspaceProfile|null>(null);
  const [profileLoading,setProfileLoading] = useState(true);

  useEffect(()=>{
    let active=true;
    recentProjects(accountUid).then(items=>{if(active)setRows(items);},()=>{
      if(active)setWorkspaceNotice('Geschiedenis is niet beschikbaar in deze browser.');
    }).finally(()=>{if(active)setHistoryLoading(false);});
    return ()=>{active=false;};
  },[accountUid,projectRefresh]);
  useEffect(()=>{
    let active=true;
    readProfile(accountUid).then(value=>{if(active)setProfile(value);},()=>{
      if(active)setWorkspaceNotice('Je profiel kon niet worden opgehaald.');
    }).finally(()=>{if(active)setProfileLoading(false);});
    return ()=>{active=false;};
  },[accountUid]);

  function go(view: WorkspaceView) {
    if (view!=='editor' && audioState.isPlaying) stopAudio();
    setView(view);
    window.scrollTo({top:0,behavior:'instant'});
  }
  async function saveAccountProfile(value: WorkspaceProfile) {
    await saveProfile(accountUid,value);
    setProfile(value);
  }
  async function saveToHistory(input: Omit<Project,'uid'|'id'|'at'>): Promise<boolean> {
    try {
      const row = {...input,uid:accountUid,id:crypto.randomUUID(),at:Date.now()};
      if (row.sound && row.sound.size > boundedArtifactBytes) {
        delete row.sound;
        setWorkspaceNotice('Een groot audiobestand kon niet lokaal worden bewaard. Download het vanuit de editor.');
      }
      await writeProject(row);
      setProjectRefresh(n=>n+1);
      return true;
    } catch {setWorkspaceNotice('Lokaal opslaan is niet gelukt. Download belangrijke resultaten vanuit de editor.');return false;}
  }
  const saveDraft = (draft: ProjectDraft) => saveToHistory({mode:draft.mode,status:'draft',
    title:draft.mode==='single'?draft.text.trim().slice(0,65):'Dialoog met '+draft.turns.length+' tekstregels',draft});

  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const startTimeRef = useRef<number>(0);
  const pausedAtRef = useRef<number>(0);

  const { scrollY } = useScroll();
  const ambientGlowY = useTransform(scrollY, [0, 800], [0, -90]);
  const ambientGlowOpacity = useTransform(scrollY, [0, 600], [0.95, 0.45]);
  const heroTitleY = useTransform(scrollY, [0, 260], [0, -14]);


  useEffect(() => {
    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      const ctx = new AudioContextClass({ sampleRate: 24000 });
      const gain = ctx.createGain();
      gain.connect(ctx.destination);
      audioContextRef.current = ctx;
      gainNodeRef.current = gain;
    }

    return () => {
      audioContextRef.current?.close();
    };
  }, []);

  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  const stopAudio = useCallback(() => {
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
      sourceNodeRef.current = null;
    }
    pausedAtRef.current = 0;
    setCurrentTime(0);
    setAudioState(prev => ({ ...prev, isPlaying: false }));
  }, []);

  // Progress bar & waveform playhead loop
  useEffect(() => {
    let animationFrame: number;
    const duration = audioState.buffer?.duration || 0;

    const updateTime = () => {
      if (audioState.isPlaying && audioContextRef.current && duration > 0) {
        const elapsed = (audioContextRef.current.currentTime - startTimeRef.current) * playbackSpeed;
        if (elapsed >= duration) {
          if (isLooping) {
            const wrapped = elapsed % duration;
            setCurrentTime(wrapped);
            animationFrame = requestAnimationFrame(updateTime);
          } else {
            stopAudio();
          }
        } else {
          setCurrentTime(Math.max(0, elapsed));
          animationFrame = requestAnimationFrame(updateTime);
        }
      }
    };

    if (audioState.isPlaying) {
      animationFrame = requestAnimationFrame(updateTime);
    }

    return () => cancelAnimationFrame(animationFrame);
  }, [audioState.isPlaying, audioState.buffer, playbackSpeed, isLooping, stopAudio]);

  const commitAudioBuffer = (audioBuffer: AudioBuffer, label: string) => {
    const { bpm, key } = analyzeAudioBuffer(audioBuffer);
    const takeId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    setAudioState(prev => ({
      ...prev,
      isLoading: false,
      buffer: audioBuffer,
      duration: audioBuffer.duration,
      bpm,
      key
    }));
    setCurrentTime(0);
    pausedAtRef.current = 0;
    setActiveTakeId(takeId);
    setRecentTakes(prev => [
      { id: takeId, label, duration: audioBuffer.duration, buffer: audioBuffer, bpm, key },
      ...prev.slice(0, 4)
    ]);
  };

  const processAndLoadAudio = async (base64Audio: string, label: string) => {
    if (!audioContextRef.current) throw new Error('Audio Context not initialized');
    const rawBytes = decodeBase64(base64Audio);
    const audioBuffer = await decodeAudioData(rawBytes, audioContextRef.current);
    commitAudioBuffer(audioBuffer, label);
    return audioBuffer;
  };

  const handleGenerateSingle = async (
    text: string,
    persona: VoicePersona,
    emotion: string,
    tempo: string
  ) => {
    setAudioState(prev => ({ ...prev, isLoading: true, error: null }));
    stopAudio();

    try {
      const base64Audio = await generateSpeech(text, persona, emotion, tempo);
      const audio = await processAndLoadAudio(base64Audio, `${persona.name} · ${text.slice(0, 28)}`);
      void saveToHistory({mode:'single',status:'done',title:text.trim().slice(0,65),sound:bufferToWav(audio),seconds:audio.duration,
        draft:{mode:'single',text,voiceId:persona.id,emotion,tempo}});
    } catch (error: unknown) {
      void saveToHistory({mode:'single',status:'failed',title:text.trim().slice(0,65),
        draft:{mode:'single',text,voiceId:persona.id,emotion,tempo}});
      const msg = error instanceof Error ? error.message : 'Failed to generate speech';
      setAudioState(prev => ({ ...prev, isLoading: false, error: msg }));
    }
  };

  const handleGenerateDialogue = async (
    turns: DialogueTurn[],
    persona1: VoicePersona,
    persona2: VoicePersona
  ) => {
    setAudioState(prev => ({ ...prev, isLoading: true, error: null }));
    stopAudio();

    try {
      const base64Audio = await generateDialogue(turns, persona1, persona2);
      const audio = await processAndLoadAudio(base64Audio, `${persona1.name} & ${persona2.name}`);
      void saveToHistory({mode:'dialogue',status:'done',title:persona1.name+' & '+persona2.name,sound:bufferToWav(audio),seconds:audio.duration,
        draft:{mode:'dialogue',turns,firstVoiceId:persona1.id,secondVoiceId:persona2.id}});
    } catch (error: unknown) {
      void saveToHistory({mode:'dialogue',status:'failed',title:persona1.name+' & '+persona2.name,
        draft:{mode:'dialogue',turns,firstVoiceId:persona1.id,secondVoiceId:persona2.id}});
      const msg = error instanceof Error ? error.message : 'Failed to generate dialogue';
      setAudioState(prev => ({ ...prev, isLoading: false, error: msg }));
    }
  };

  const handleGenerateBatch = async (queue: BatchItem[]) => {
    setAudioState(prev => ({ ...prev, isLoading: true, error: null }));
    stopAudio();

    try {
      if (!audioContextRef.current) {
        throw new Error('Audio Context not initialized');
      }

      const decodedBuffers: AudioBuffer[] = [];

      for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        let base64Audio = '';

        if (item.type === 'single') {
          base64Audio = await generateSpeech(item.text, item.persona, item.emotion, item.tempo);
        } else if (item.type === 'dialogue') {
          base64Audio = await generateDialogue(item.turns, item.persona1, item.persona2);
        }

        const rawBytes = decodeBase64(base64Audio);
        const decoded = await decodeAudioData(rawBytes, audioContextRef.current);
        decodedBuffers.push(decoded);
      }

      if (decodedBuffers.length === 0) {
        throw new Error('Batch execution returned no audio data.');
      }

      const combinedBuffer = concatAudioBuffers(decodedBuffers, audioContextRef.current);
      commitAudioBuffer(combinedBuffer, `Batch (${queue.length} items)`);
      void saveToHistory({mode:'batch',status:'done',title:'Batch · '+queue.length+' items',sound:bufferToWav(combinedBuffer),seconds:combinedBuffer.duration});
    } catch (error: unknown) {
      void saveToHistory({mode:'batch',status:'failed',title:'Batch · '+queue.length+' items'});
      const msg = error instanceof Error ? error.message : 'Failed to process batch queue';
      setAudioState(prev => ({ ...prev, isLoading: false, error: msg }));
    }
  };

  const handleTranscribe = async (file: File, options?: TranscribeOptions): Promise<string> => {
    try {
      const media = accountEmail === ownerEmail ? file : await prepareTranscript(file);
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Het audiobestand kon niet worden gelezen.'));
        reader.readAsDataURL(media);
      });
      const result = await transcribeMedia(data.split(',')[1], media.type, options);
      void saveToHistory({mode:'transcribe',status:'done',title:file.name,text:result});
      return result;
    } catch (error) {
      void saveToHistory({mode:'transcribe',status:'failed',title:file.name});
      throw error;
    }
  };

  const playAudio = useCallback(
    async (startOffset?: number) => {
      if (!audioState.buffer || !audioContextRef.current || !gainNodeRef.current) return;

      if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }

      if (sourceNodeRef.current) {
        try {
          sourceNodeRef.current.stop();
        } catch {
          // Ignore if already stopped
        }
        sourceNodeRef.current = null;
      }

      const source = audioContextRef.current.createBufferSource();
      source.buffer = audioState.buffer;
      source.playbackRate.value = playbackSpeed;
      source.loop = isLooping;
      source.connect(gainNodeRef.current);

      const duration = audioState.buffer.duration || 0;
      const requestedOffset = typeof startOffset === 'number' ? startOffset : pausedAtRef.current;
      const safeOffset = requestedOffset >= duration ? 0 : Math.max(0, requestedOffset);

      source.start(0, safeOffset);

      startTimeRef.current = audioContextRef.current.currentTime - safeOffset / playbackSpeed;
      sourceNodeRef.current = source;

      setAudioState(prev => ({ ...prev, isPlaying: true }));
    },
    [audioState.buffer, playbackSpeed, isLooping]
  );

  const handleSeek = useCallback(
    (time: number) => {
      if (!audioState.buffer || !audioContextRef.current) return;
      const clampedTime = Math.max(0, Math.min(time, audioState.buffer.duration));
      const wasPlaying = audioState.isPlaying;

      if (sourceNodeRef.current) {
        try {
          sourceNodeRef.current.stop();
        } catch {
          // Ignore
        }
        sourceNodeRef.current = null;
      }

      pausedAtRef.current = clampedTime;
      setCurrentTime(clampedTime);

      if (wasPlaying) {
        playAudio(clampedTime);
      }
    },
    [audioState.buffer, audioState.isPlaying, playAudio]
  );

  const pauseAudio = useCallback(() => {
    if (sourceNodeRef.current && audioContextRef.current && audioState.buffer) {
      try {
        sourceNodeRef.current.stop();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
      const elapsed = (audioContextRef.current.currentTime - startTimeRef.current) * playbackSpeed;
      const duration = audioState.buffer.duration || 1;
      pausedAtRef.current = isLooping ? elapsed % duration : Math.min(elapsed, duration);
      setAudioState(prev => ({ ...prev, isPlaying: false }));
    }
  }, [audioState.buffer, playbackSpeed, isLooping]);

  const changeSpeed = (speed: number) => {
    setPlaybackSpeed(speed);
    if (sourceNodeRef.current && audioState.isPlaying && audioContextRef.current) {
      sourceNodeRef.current.playbackRate.value = speed;
      startTimeRef.current = audioContextRef.current.currentTime - currentTime / speed;
    }
  };

  const toggleLoop = () => {
    setIsLooping(prev => {
      const next = !prev;
      if (sourceNodeRef.current) {
        sourceNodeRef.current.loop = next;
      }
      return next;
    });
  };

  const selectTake = (take: RecentTake) => {
    stopAudio();
    setActiveTakeId(take.id);
    setAudioState({
      buffer: take.buffer,
      isPlaying: false,
      isLoading: false,
      error: null,
      duration: take.duration,
      bpm: take.bpm,
      key: take.key
    });
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;

      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        const primaryBtn = document.getElementById('primary-generate-btn');
        primaryBtn?.click();
        return;
      }

      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (audioState.isPlaying) {
          pauseAudio();
        } else if (audioState.buffer) {
          playAudio();
        }
      }

      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        stopAudio();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [audioState.isPlaying, audioState.buffer, playAudio, pauseAudio, stopAudio]);

  const handleDownload = () => {
    if (!audioState.buffer) return;
    const wavBlob = bufferToWav(audioState.buffer);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `speech-tool-${Date.now()}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const formatTime = (time: number) => {
    const safe = Math.max(0, time);
    const min = Math.floor(safe / 60);
    const sec = Math.floor(safe % 60);
    return `${min}:${sec.toString().padStart(2, '0')}`;
  };


  const jumpToStudioMode = (mode: StudioMode, draft?: ProjectDraft, fresh = false) => {
    setRequestedMode({ mode, nonce: Date.now(), draft, fresh });
    go('editor');
    requestAnimationFrame(()=>document.getElementById('editor-heading')?.focus());
  };

  return (
    <MotionConfig reducedMotion="user">
      <div id="top" data-theme={theme} className="studio-shell flex flex-col relative overflow-x-clip">
        {/* Scroll-linked ambient studio backdrop glow */}
        <motion.div
          aria-hidden="true"
          style={{ y: ambientGlowY, opacity: ambientGlowOpacity }}
          className="pointer-events-none fixed inset-x-0 top-14 h-[420px] z-0"
        >
          <div
            className="mx-auto max-w-5xl h-full blur-3xl opacity-35"
            style={{
              background:
                'radial-gradient(ellipse 65% 55% at 50% 10%, var(--accent-soft), transparent 72%)',
            }}
          />
        </motion.div>

        <Header theme={theme} onToggleTheme={toggleTheme} accountEmail={accountEmail} onLogout={onLogout} onManageRequests={onManageRequests}
          onWorkspace={()=>go('dashboard')} onProfile={()=>go('profile')} onHelp={()=>go('help')} />
        {view!=='editor' && <WorkspaceDashboard view={view} uid={accountUid} email={accountEmail} displayName={accountName}
          admin={Boolean(onManageRequests)} tester={isTester} profile={profile} profileLoading={profileLoading}
          saveProfile={saveAccountProfile} onResetPassword={onResetPassword} rows={rows} loading={historyLoading} notice={workspaceNotice}
          onRefresh={()=>setProjectRefresh(x=>x+1)} openEditor={jumpToStudioMode} onManageRequests={onManageRequests} setView={go} />}

        <main hidden={view!=='editor'} className="studio-editor-view relative z-10 flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 pt-6 pb-20">
          <div className="workspace-editor-nav"><button className="workspace-link" onClick={()=>go('dashboard')}>← Werkruimte</button></div>
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: EASE_OUT_EXPO }}
            style={{ y: heroTitleY }}
            className="mb-6"
          >
            <h1 id="editor-heading" tabIndex={-1} className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Voice Production Studio
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1 max-w-2xl">
              Synthesize natural single-speaker narration, two-speaker dialogue, and media transcriptions from one workspace.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Primary Workspace Controls */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.34, delay: 0.04, ease: EASE_OUT_EXPO }}
              className="lg:col-span-7 space-y-4"
            >
              <AnimatePresence>
                {audioState.error && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    transition={SPRING_SNAPPY}
                    role="alert"
                    className="p-3.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/30 flex items-center justify-between gap-3 text-[var(--danger)]"
                  >
                    <div className="flex items-center gap-2.5 text-sm font-medium">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{audioState.error}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAudioState(prev => ({ ...prev, error: null }))}
                      aria-label="Dismiss error"
                      className="p-1 rounded hover:bg-[var(--danger)]/10"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <ControlPanel
                onGenerateSingle={handleGenerateSingle}
                onGenerateDialogue={handleGenerateDialogue}
                onGenerateBatch={handleGenerateBatch}
                onTranscribe={handleTranscribe}
                isLoading={audioState.isLoading}
                requestedMode={requestedMode}
                accountUid={accountUid}
                editorActive={view==='editor'}
                preferredLanguage={profile?.language}
                onSaveDraft={saveDraft}
              />
            </motion.div>

            {/* Output Monitor */}
            <motion.aside
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.36, delay: 0.08, ease: EASE_OUT_EXPO }}
              className="lg:col-span-5 lg:sticky lg:top-20 space-y-4"
            >
              <div className="studio-panel rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Volume2 className="w-4 h-4 text-[var(--accent)]" />
                    <h2 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                      Output Monitor
                    </h2>
                  </div>
                  {audioState.buffer && (
                    <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                      {formatTime(audioState.duration)} · 24 kHz
                    </span>
                  )}
                </div>

                <AnimatePresence mode="wait">
                  {audioState.isLoading ? (
                    <motion.div
                      key="loading-waveform"
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="h-36 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] flex flex-col items-center justify-center gap-2.5"
                    >
                      <Loader2 className="w-6 h-6 text-[var(--accent)] animate-spin" />
                      <p className="text-xs font-medium text-[var(--text-secondary)]">
                        Generating audio...
                      </p>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="static-waveform"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <StaticWaveform
                        buffer={audioState.buffer}
                        currentTime={currentTime}
                        duration={audioState.duration}
                        isPlaying={audioState.isPlaying}
                        theme={theme}
                        onSeek={handleSeek}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence>
                  {audioState.buffer && !audioState.isLoading && (
                    <motion.div
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 6 }}
                      transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                      className="space-y-4"
                    >
                      {/* Seek Bar */}
                      <div
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                          handleSeek(ratio * audioState.duration);
                        }}
                        className="w-full h-1.5 rounded-full bg-[var(--bg-subtle)] overflow-hidden cursor-pointer"
                        title="Click to seek"
                      >
                        <div
                          className="h-full bg-[var(--accent)] transition-all duration-75"
                          style={{ width: `${(currentTime / (audioState.duration || 1)) * 100}%` }}
                        />
                      </div>

                      {/* Speed & Volume */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="studio-surface rounded-lg p-2 flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] pl-1">
                            <Gauge className="w-3.5 h-3.5" />
                            <span>Speed</span>
                          </span>
                          <div className="flex items-center gap-0.5">
                            {[0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => (
                              <button
                                key={speed}
                                type="button"
                                onClick={() => changeSpeed(speed)}
                                className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums font-medium transition-colors ${
                                  playbackSpeed === speed
                                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                                }`}
                              >
                                {speed}x
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="studio-surface rounded-lg p-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setIsMuted(!isMuted)}
                            aria-label={isMuted ? 'Unmute output' : 'Mute output'}
                            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          >
                            {isMuted || volume === 0 ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            aria-label="Output volume"
                            value={isMuted ? 0 : volume}
                            onChange={(e) => {
                              setIsMuted(false);
                              setVolume(parseFloat(e.target.value));
                            }}
                            className="w-full accent-[var(--accent)] cursor-pointer h-1.5"
                          />
                          <span className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] w-8 text-right">
                            {Math.round((isMuted ? 0 : volume) * 100)}%
                          </span>
                        </div>
                      </div>

                      {/* Transport Controls */}
                      <div className="grid grid-cols-3 gap-2">
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={audioState.isPlaying ? pauseAudio : () => playAudio(currentTime)}
                          className="studio-btn-primary h-10 text-sm"
                        >
                          {audioState.isPlaying ? (
                            <>
                              <Pause className="w-4 h-4 fill-current" />
                              <span>Pause</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                              <span>Play</span>
                            </>
                          )}
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={toggleLoop}
                          className={`studio-btn-secondary h-10 text-sm ${
                            isLooping
                              ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]'
                              : ''
                          }`}
                        >
                          <Repeat className="w-4 h-4" />
                          <span>{isLooping ? 'Loop On' : 'Loop'}</span>
                        </motion.button>

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={stopAudio}
                          className="studio-btn-secondary h-10 text-sm"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>Reset</span>
                        </motion.button>
                      </div>

                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={handleDownload}
                        className="studio-btn-secondary w-full h-10 text-sm"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download WAV</span>
                      </motion.button>

                      {/* 3D Audio Metrics Cards */}
                      <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[var(--border-subtle)]">
                        <TiltCard
                          maxTilt={9}
                          scaleOnHover={1.03}
                          glareOpacity={0.18}
                          className="studio-surface rounded-xl p-3.5"
                        >
                          <span className="block text-xs text-[var(--text-muted)] depth-layer-sm">
                            Estimated Pace
                          </span>
                          <span className="text-sm font-mono tabular-nums font-medium text-[var(--text-primary)] mt-0.5 block depth-layer-md">
                            {audioState.bpm || '—'} BPM
                          </span>
                        </TiltCard>
                        <TiltCard
                          maxTilt={9}
                          scaleOnHover={1.03}
                          glareOpacity={0.18}
                          className="studio-surface rounded-xl p-3.5"
                        >
                          <span className="block text-xs text-[var(--text-muted)] depth-layer-sm">
                            Pitch Center
                          </span>
                          <span className="text-sm font-mono tabular-nums font-medium text-[var(--text-primary)] mt-0.5 block depth-layer-md">
                            {audioState.key || '—'}
                          </span>
                        </TiltCard>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Keyboard Shortcuts */}
                <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span className="flex items-center gap-1.5">
                    <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      Space
                    </kbd>
                    Play / Pause
                  </span>
                  <span className="flex items-center gap-1.5">
                    <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      R
                    </kbd>
                    Reset
                  </span>
                  <span className="flex items-center gap-1.5">
                    <kbd className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      ⌘+Enter
                    </kbd>
                    Generate
                  </span>
                </div>
              </div>

              {/* Session Recent Takes */}
              <AnimatePresence>
                {recentTakes.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={SPRING_SNAPPY}
                    className="studio-panel rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-center gap-2">
                      <History className="w-4 h-4 text-[var(--text-muted)]" />
                      <h3 className="font-display text-xs font-semibold text-[var(--text-secondary)]">
                        Recent Takes
                      </h3>
                    </div>

                    <div className="space-y-2">
                      {recentTakes.map(take => {
                        const isActive = take.id === activeTakeId;
                        return (
                          <TiltCard
                            key={take.id}
                            role="button"
                            tabIndex={0}
                            maxTilt={6}
                            scaleOnHover={1.015}
                            glareOpacity={0.16}
                            active={isActive}
                            onClick={() => selectTake(take)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                selectTake(take);
                              }
                            }}
                            className={`w-full py-2.5 px-3 rounded-xl border flex items-center justify-between gap-3 text-left cursor-pointer ${
                              isActive
                                ? 'bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--text-primary)]'
                                : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <span className="text-xs font-medium truncate depth-layer-sm">{take.label}</span>
                            <span className="text-xs font-mono tabular-nums text-[var(--text-muted)] shrink-0 depth-layer-sm">
                              {formatTime(take.duration)}
                            </span>
                          </TiltCard>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.aside>
          </div>

          {/* Scroll-triggered 3D Workflow Cards */}
          <motion.section
            aria-label="Studio workflows"
            variants={SCROLL_SECTION_VARIANTS}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.18 }}
            className="mt-14 pt-10 border-t border-[var(--border-subtle)]"
          >
            <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                  Production Workflows
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                  Jump directly into a synthesis or transcription mode.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {WORKFLOW_CARDS.map((card, index) => (
                <motion.div
                  key={card.mode}
                  initial={{ opacity: 0, y: 24, rotateX: 8 }}
                  whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{
                    duration: 0.4,
                    delay: index * 0.08,
                    ease: EASE_OUT_EXPO,
                  }}
                  style={{ transformPerspective: 900 }}
                >
                  <TiltCard
                    role="button"
                    tabIndex={0}
                    maxTilt={8}
                    scaleOnHover={1.02}
                    glareOpacity={0.22}
                    onClick={() => jumpToStudioMode(card.mode)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        jumpToStudioMode(card.mode);
                      }
                    }}
                    className="group h-full studio-panel rounded-2xl p-5 sm:p-6 cursor-pointer border border-[var(--border-subtle)] hover:border-[var(--accent-border)] flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3" style={{ transformStyle: 'preserve-3d' }}>
                      <div className="flex items-center justify-between depth-layer-lg">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                          style={{ color: card.accentVar }}
                        >
                          {card.icon === 'mic' && <Mic className="w-4 h-4" />}
                          {card.icon === 'dialogue' && <MessageSquare className="w-4 h-4" />}
                          {card.icon === 'transcribe' && <FileText className="w-4 h-4" />}
                        </div>
                        <ArrowUpRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors" />
                      </div>

                      <div className="depth-layer-md">
                        <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                          {card.subtitle}
                        </div>
                        <h3 className="font-display text-base font-semibold text-[var(--text-primary)] mt-1">
                          {card.title}
                        </h3>
                      </div>

                      <p className="text-xs sm:text-sm leading-relaxed text-[var(--text-muted)] depth-layer-sm">
                        {card.description}
                      </p>
                    </div>
                  </TiltCard>
                </motion.div>
              ))}
            </div>
          </motion.section>
        </main>
      </div>
    </MotionConfig>
  );
};

export default App;