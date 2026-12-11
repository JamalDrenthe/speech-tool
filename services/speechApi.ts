import { GoogleGenAI, Modality } from '@google/genai';
import type { VoicePersona, DialogueTurn, TranscribeOptions } from '../types.ts';

const MISSING_KEY_ERROR_MESSAGE = "The server is missing its Gemini API key.";

let cachedKey = '';
let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

const getAiClients = (apiKey: string): { ai: GoogleGenAI; ttsAi: GoogleGenAI } => {
  if (!cachedAi || !cachedTtsAi || apiKey !== cachedKey) {
    cachedKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return { ai: cachedAi, ttsAi: cachedTtsAi };
};

const GEMINI_SUPPORTED_VOICES: Record<string, string> = {
  Puck: 'Puck',
  Kore: 'Kore',
  Fenrir: 'Fenrir',
  Zephyr: 'Zephyr',
  Charon: 'Charon',
  Aoede: 'Kore',
  Orus: 'Fenrir',
  Leda: 'Kore',
  Callirrhoe: 'Zephyr',
  Atlas: 'Fenrir',
  Nova: 'Puck',
  Echo: 'Zephyr',
};

const resolveGeminiVoice = (baseVoice?: string): string => {
  if (!baseVoice) return 'Puck';
  return GEMINI_SUPPORTED_VOICES[baseVoice] || 'Puck';
};

const formatTempoInstruction = (tempo?: string): string => {
  if (!tempo || tempo === 'Normal') return '';
  const lower = tempo.toLowerCase();
  if (lower.includes('stotter') || lower.includes('stutter')) {
    return 'speak with an authentic audible stutter, frequently stammering, hesitating, and repeating initial consonants (e.g. "b-b-but", "w-w-what", "I-I-I")';
  }
  if (lower.includes('hesitant') || lower.includes('aarzelend')) {
    return 'speak hesitantly and unsteadily, with uncertain pauses';
  }
  if (lower.includes('rapid')) {
    return 'speak at a breathlessly fast, rapid-fire speed';
  }
  return `at a ${lower} pace`;
};

const formatGeminiError = (error: unknown, fallbackMessage: string): { status: number; message: string } => {
  const err = error as { status?: number; code?: number; message?: string };
  const status = typeof err?.status === 'number' ? err.status : 500;
  const msg = String(err?.message || '');

  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || status === 403 || status === 401) {
    return {
      status: status === 401 ? 401 : 403,
      message: 'Gemini API key is invalid or unauthorized. Please check GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || status === 429) {
    return {
      status: 429,
      message: 'Gemini API rate limit or quota exceeded. Please try again later or check Settings > Secrets.',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: msg ? `${fallbackMessage} (${msg})` : fallbackMessage,
  };
};

async function singleSpeech(body: unknown, key: string): Promise<Response> {
  const { text, persona, emotion = 'Neutral', tempo = 'Normal' } = body as {
    text?: string;
    persona?: VoicePersona;
    emotion?: string;
    tempo?: string;
  };

  if (typeof text !== 'string' || !text.trim()) {
    return Response.json({ error: 'Text input is required.' }, { status: 400 });
  }

  if (!key) {
    return Response.json({ error: MISSING_KEY_ERROR_MESSAGE }, { status: 500 });
  }

  const { ttsAi } = getAiClients(key);

  const styleInstructions: string[] = [];
  if (persona?.stylePrompt) styleInstructions.push(persona.stylePrompt);
  if (emotion && emotion !== 'Neutral') styleInstructions.push(`speak ${emotion.toLowerCase()}`);
  if (tempo && tempo !== 'Normal') {
    const tempoInstr = formatTempoInstruction(tempo);
    if (tempoInstr) styleInstructions.push(tempoInstr);
  }

  const combinedStyle = styleInstructions.join(', ');

  try {
    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            combinedStyle
              ? {
                  text,
                  speechMetadata: { style: combinedStyle },
                }
              : { text },
          ],
        },
      ],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: resolveGeminiVoice(persona?.baseVoice) },
          },
        },
      },
    });

    const candidate = response.candidates?.[0];
    const audioPart = candidate?.content?.parts?.[0];
    const base64Audio = audioPart?.inlineData?.data;

    if (!base64Audio) {
      throw new Error('No audio data returned by model.');
    }

    return Response.json({ audioBase64: base64Audio });
  } catch (error) {
    console.error('Gemini single TTS error:', error);
    const formatted = formatGeminiError(error, 'Failed to generate speech. Please try again.');
    return Response.json({ error: formatted.message }, { status: formatted.status });
  }

}

async function dialogueSpeech(body: unknown, key: string): Promise<Response> {
  const { turns, persona1, persona2 } = body as {
    turns?: DialogueTurn[];
    persona1?: VoicePersona;
    persona2?: VoicePersona;
  };

  if (!Array.isArray(turns) || turns.length === 0 || turns.some(turn => !turn || typeof turn.text !== 'string' || !turn.text.trim())) {
    return Response.json({ error: 'At least one dialogue turn is required.' }, { status: 400 });
  }

  if (!key) {
    return Response.json({ error: MISSING_KEY_ERROR_MESSAGE }, { status: 500 });
  }

  const { ttsAi } = getAiClients(key);

  try {
    const parts = turns.map((turn) => {
      const isSpeaker1 = turn.speaker === 1;
      const persona = isSpeaker1 ? persona1 : persona2;
      const speakerLabel = isSpeaker1 ? 'Speaker_1' : 'Speaker_2';

      const styleParts: string[] = [];
      if (persona?.stylePrompt) styleParts.push(persona.stylePrompt);
      if (turn.emotion && turn.emotion !== 'Neutral') styleParts.push(`speak ${turn.emotion.toLowerCase()}`);
      if (turn.tempo && turn.tempo !== 'Normal') {
        const tempoInstr = formatTempoInstruction(turn.tempo);
        if (tempoInstr) styleParts.push(tempoInstr);
      }

      const style = styleParts.join(', ');

      return {
        text: `${speakerLabel}: ${turn.text}`,
        speechMetadata: {
          speaker: speakerLabel,
          ...(style ? { style } : {}),
        },
      };
    });

    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-tts',
      contents: [
        {
          role: 'user',
          parts,
        },
      ],
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [
              {
                speaker: 'Speaker_1',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: resolveGeminiVoice(persona1?.baseVoice) },
                },
              },
              {
                speaker: 'Speaker_2',
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: resolveGeminiVoice(persona2?.baseVoice) },
                },
              },
            ],
          },
        },
      },
    });

    const candidate = response.candidates?.[0];
    const audioPart = candidate?.content?.parts?.[0];
    const base64Audio = audioPart?.inlineData?.data;

    if (!base64Audio) {
      throw new Error('No audio data returned by model.');
    }

    return Response.json({ audioBase64: base64Audio });
  } catch (error) {
    console.error('Error generating dialogue:', error);
    const formatted = formatGeminiError(error, 'Failed to generate dialogue audio. Please try again.');
    return Response.json({ error: formatted.message }, { status: formatted.status });
  }

}

async function transcribeMedia(body: unknown, key: string): Promise<Response> {
  const { base64Data, mimeType, options } = body as {
    base64Data?: string;
    mimeType?: string;
    options?: TranscribeOptions;
  };

  if (!base64Data) {
    return Response.json({ error: 'Media payload is required for transcription.' }, { status: 400 });
  }

  if (!key) {
    return Response.json({ error: MISSING_KEY_ERROR_MESSAGE }, { status: 500 });
  }

  const { ai } = getAiClients(key);

  const mode = options?.mode || 'verbatim';
  const includeTimestamps = options?.timestamps !== false;
  const includeDiarization = options?.speakerDiarization !== false;
  const targetLanguage = options?.targetLanguage || 'auto';

  let instructionPrompt = '';

  if (mode === 'verbatim') {
    instructionPrompt = `You are an elite, audio forensic transcription specialist.
Provide a highly accurate, verbatim word-for-word transcript of the provided audio or video media.
Guidelines:
${includeTimestamps ? '- Include timestamps in format [MM:SS] at the beginning of each turn or significant pause.' : '- Do not include timestamps.'}
${includeDiarization ? "- Identify distinct speakers clearly (e.g. 'Speaker 1:', 'Speaker 2:', or use their actual names if explicitly mentioned)." : '- Format as continuous spoken flow.'}
- Capture and tag audible stage reactions in square brackets: [laughs], [sighs], [whispering], [clears throat], [pause 1s], [stutter].
- Preserve exact wording, false starts, and hesitations without smoothing them out.`;
  } else if (mode === 'clean') {
    instructionPrompt = `You are a professional editorial transcriptionist.
Provide a polished, crystal-clear, grammatical transcript of the provided audio or video.
Guidelines:
- Remove verbal filler words ('um', 'uh', 'you know', 'like', 'sort of'), stuttering, and false starts.
- Fix broken grammar while fully respecting the speaker's original intent and tone.
${includeDiarization ? "- Retain speaker labels (e.g. 'Speaker 1:', 'Speaker 2:')." : ''}
- Organize into well-structured, readable paragraphs.`;
  } else if (mode === 'summary') {
    instructionPrompt = `You are an executive intelligence analyst.
Analyze the provided audio or video recording thoroughly and return an executive intelligence report formatted in Markdown:
1. # Executive Summary (2-3 paragraphs explaining the core premise and outcomes).
2. ## Key Takeaways & Topics (Bulleted breakdown of essential insights).
3. ## Decisions & Action Items (Numbered list of actionable next steps, with assigned names/roles if identified).
4. ## Notable Quotes (Key statements made during the transmission).`;
  } else if (mode === 'srt') {
    instructionPrompt = `You are a professional subtitle and closed-captioning engineer.
Generate a valid, syntactically perfect SubRip Subtitle (.srt) file based on the spoken audio.
Format requirements:
1
00:00:01,000 --> 00:00:04,500
Subtitle text here...

2
00:00:05,000 --> 00:00:08,200
Next subtitle line...

Important:
- Keep subtitle lines concise (max 38 characters per line, max 2 lines per cue).
- Output ONLY the raw SRT format lines. Do not wrap in markdown code blocks (\`\`\`srt).`;
  }

  if (targetLanguage === 'nl') {
    instructionPrompt += '\n\nLanguage Directive: Translate the entire resulting transcript/report into natural, professional Dutch (Nederlands).';
  } else if (targetLanguage === 'en') {
    instructionPrompt += '\n\nLanguage Directive: Translate the entire resulting transcript/report into fluent, professional English.';
  } else {
    instructionPrompt += '\n\nLanguage Directive: Transcribe in the original spoken language of the audio (e.g. Dutch if Dutch, English if English).';
  }

  instructionPrompt += '\n\nReturn clean text with no additional introductory commentary.';

  const resolvedMimeType = mimeType || 'audio/webm';
  const model = resolvedMimeType.startsWith('video/')
    ? 'gemini-4-hydrogen'
    : 'gemini-3.5-transcribe';

  try {
    const response = await ai.models.generateContent({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType: resolvedMimeType,
            },
          },
          {
            text: instructionPrompt,
          },
        ],
      },
    });

    return Response.json({ text: response.text || '' });
  } catch (error) {
    console.error('Error transcribing media:', error);
    const formatted = formatGeminiError(error, 'Failed to transcribe the media file. Please try again.');
    return Response.json({ error: formatted.message }, { status: formatted.status });
  }

}

export const speechRoutes = {
  '/api/tts/single': singleSpeech,
  '/api/tts/dialogue': dialogueSpeech,
  '/api/transcribe': transcribeMedia,
};
