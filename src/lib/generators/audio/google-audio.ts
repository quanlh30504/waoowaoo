/**
 * Google Audio 语音/音乐生成器
 *
 * 支持：
 * - Google Gemini TTS (文本转语音)
 * - Google Lyria 3 (音乐生成)
 * - Google Lyria RealTime (实时音乐)
 */

import { GoogleGenAI } from '@google/genai'
import { BaseAudioGenerator, type AudioGenerateParams, type GenerateResult } from '../base'
import { getProviderConfig } from '@/lib/api-config'

export class GoogleAudioGenerator extends BaseAudioGenerator {
    protected async doGenerate(params: AudioGenerateParams): Promise<GenerateResult> {
        const { userId, text, voice, audioType } = params
        const modelId = typeof params.options?.modelId === 'string' ? params.options.modelId : ''
        const providerId = typeof params.options?.provider === 'string' ? params.options.provider : 'google'

        const { apiKey } = await getProviderConfig(userId, providerId)
        if (!apiKey) {
            throw new Error('请配置 Google API Key')
        }

        // Lyria 音乐生成模型
        if (audioType === 'music' || modelId.startsWith('lyria')) {
            return await this.generateMusic(apiKey, modelId, text, params)
        }

        // 默认: Gemini TTS
        return await this.generateTTS(apiKey, modelId, text, voice, params)
    }

    private async generateTTS(
        apiKey: string,
        modelId: string,
        text: string,
        voice: string | undefined,
        params: AudioGenerateParams,
    ): Promise<GenerateResult> {
        const model = modelId || 'gemini-2.5-flash'
        const ai = new GoogleGenAI({ apiKey })

        const response = await ai.models.generateContent({
            model,
            contents: [{ role: 'user', parts: [{ text }] }],
            config: {
                responseModalities: ['AUDIO'],
                speechConfig: {
                    voiceConfig: {
                        prebuiltVoiceConfig: {
                            voiceName: voice || 'Kore',
                        },
                    },
                },
            },
        })

        const audioPart = response.candidates?.[0]?.content?.parts?.find(
            (part: { inlineData?: { mimeType?: string; data?: string } }) =>
                part.inlineData?.mimeType?.startsWith('audio/'),
        )

        if (!audioPart?.inlineData?.data) {
            throw new Error('Google Gemini TTS 未返回音频数据')
        }

        return {
            success: true,
            audioBase64: audioPart.inlineData.data,
        }
    }

    private async generateMusic(
        apiKey: string,
        modelId: string,
        text: string,
        params: AudioGenerateParams,
    ): Promise<GenerateResult> {
        const model = modelId || 'lyria-realtime'

        // Lyria models use the Gemini API with audio output modality
        const ai = new GoogleGenAI({ apiKey })

        const response = await ai.models.generateContent({
            model,
            contents: [{ role: 'user', parts: [{ text }] }],
            config: {
                responseModalities: ['AUDIO'],
            },
        })

        const audioPart = response.candidates?.[0]?.content?.parts?.find(
            (part: { inlineData?: { mimeType?: string; data?: string } }) =>
                part.inlineData?.mimeType?.startsWith('audio/'),
        )

        if (!audioPart?.inlineData?.data) {
            throw new Error('Google Lyria 未返回音频数据')
        }

        return {
            success: true,
            audioBase64: audioPart.inlineData.data,
        }
    }
}
