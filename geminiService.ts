
import { GoogleGenAI, Modality, Type } from "@google/genai";

// Initialize AI instance per-call is recommended if keys might rotate, 
// but for standard env usage, a helper is efficient.
const getAI = () => new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * AI-Powered Certificate Analyzer (OCR + Structured Data)
 */
export const analyzeCertificateImage = async (base64Image: string) => {
  try {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: base64Image.split(',')[1] || base64Image } },
          { text: "Extract the following details from this official certificate: Full Name, Expiry Date (YYYY-MM-DD), and Certification ID. Return the data in strict JSON format." }
        ]
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fullName: { type: Type.STRING },
            expiryDate: { type: Type.STRING },
            certificationId: { type: Type.STRING },
          },
          required: ["fullName", "expiryDate"]
        }
      }
    });

    return JSON.parse(response.text || "{}");
  } catch (error) {
    console.error("AI Analysis failed", error);
    return null;
  }
};

/**
 * Generates a professional audio announcement for verification
 */
export const speakVerificationResult = async (name: string, status: string) => {
  try {
    const ai = getAI();
    const prompt = `Verification successful. Member: ${name}. Current Status: ${status}. This is an official record of the International Legal Academy.`;
    
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: { parts: [{ text: prompt }] },
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (base64Audio) {
      const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      const audioBuffer = await decodeAudioData(decodeBase64(base64Audio), audioContext, 24000, 1);
      const source = audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(audioContext.destination);
      source.start();
    }
  } catch (error) {
    console.error("TTS failed", error);
  }
};

/**
 * Analyzes registry data to provide executive insights with Search grounding
 */
export const getExecutiveInsights = async (trainers: any[]) => {
  if (!trainers || trainers.length === 0) return "لا يوجد بيانات كافية للتحليل حالياً.";
  
  try {
    const ai = getAI();
    const dataSummary = trainers.map(t => ({ name: t.fullName, status: t.status, specialties: t.specialties }));
    const prompt = `Analyze this legal trainer registry data and provide a concise 3-sentence executive summary in Arabic. Focus on workforce health and strategic coverage. Data: ${JSON.stringify(dataSummary)}`;
    
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }] // Added search tool for potential grounding
      }
    });
    
    return response.text || "تم تحديث السجل بنجاح.";
  } catch (error) {
    console.error("Insights failed", error);
    return "تم جلب البيانات بنجاح، التحليل الذكي معطل مؤقتاً.";
  }
};

export const generateTrainerBio = async (name: string, specialties: string[]) => {
  try {
    const ai = getAI();
    const prompt = `Write a professional short bio (Arabic) for ${name}, an ILA-CLT™ legal trainer specializing in ${specialties.join(', ')}. Keep it executive and under 80 words.`;
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
    });
    return response.text || null;
  } catch (error) {
    return null;
  }
};

export const extractIdFromCard = async (base64Image: string) => {
  try {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: base64Image.split(',')[1] || base64Image } },
          { text: "Extract the ILA-CLT ID (Format: ILA-CLT-YYYY-XXXX). Return ONLY the ID string." }
        ]
      }
    });
    return response.text?.trim() || null;
  } catch (error) {
    return null;
  }
};

// Audio Utilities
function decodeBase64(base64: string) {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) bytes[i] = binaryString.charCodeAt(i);
  return bytes;
}

async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer, data.byteOffset, data.byteLength / 2);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
  }
  return buffer;
}
