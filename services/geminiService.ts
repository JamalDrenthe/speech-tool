import { auth } from './firebase';
import { VoicePersona, DialogueTurn, TranscribeOptions } from "../types";

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const token = await auth?.currentUser?.getIdToken();
  if (!token) throw new Error('Log in om de studio te gebruiken.');
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, 'Idempotency-Key': crypto.randomUUID() },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error || `Request failed with status ${response.status}`);
  }
  return payload as T;
}

export const generateSpeech = async (
  text: string,
  persona: VoicePersona,
  emotion: string = "Neutral",
  tempo: string = "Normal"
): Promise<string> => {
  const data = await postJson<{ audioBase64: string }>("/api/tts/single", {
    text,
    persona,
    emotion,
    tempo,
  });
  return data.audioBase64;
};

export const generateDialogue = async (
  turns: DialogueTurn[],
  persona1: VoicePersona,
  persona2: VoicePersona
): Promise<string> => {
  const data = await postJson<{ audioBase64: string }>("/api/tts/dialogue", {
    turns,
    persona1,
    persona2,
  });
  return data.audioBase64;
};

export const transcribeMedia = async (
  base64Data: string,
  mimeType: string,
  options?: TranscribeOptions
): Promise<string> => {
  const data = await postJson<{ text: string }>("/api/transcribe", {
    base64Data,
    mimeType,
    options,
  });
  return data.text || "";
};

export type StudioUsage = { month: string; generationsLeft: number; transcriptSecondsLeft: number };
export async function currentUsage(): Promise<StudioUsage> {
  return postJson<StudioUsage>('/api/usage', {});
}
