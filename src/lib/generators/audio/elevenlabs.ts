/**
 * ElevenLabs 语音/音效生成器
 *
 * 支持：
 * - Text-to-Speech (eleven_v3 等)
 * - Sound Effects (音效生成)
 * - Voice Cloning (通过 voice_id)
 */

import { BaseAudioGenerator, type AudioGenerateParams, type GenerateResult } from '../base'
import { getProviderConfig } from '@/lib/api-config'

const ELEVENLABS_API_BASE = 'https://api.elevenlabs.io/v1'

export class ElevenLabsGenerator extends BaseAudioGenerator {
    protected async doGenerate(params: AudioGenerateParams): Promise<GenerateResult> {
        const { userId, text, voice, audioType, outputFormat } = params
        const providerId = typeof params.options?.provider === 'string' ? params.options.provider : 'elevenlabs'

        const { apiKey } = await getProviderConfig(userId, providerId)
        if (!apiKey) {
            throw new Error('请配置 ElevenLabs API Key')
        }

        // Sound Effects generation
        if (audioType === 'sfx') {
            return await this.generateSoundEffect(apiKey, text, outputFormat)
        }

        // Default: TTS
        return await this.generateTTS(apiKey, text, voice, outputFormat, params)
    }

    private async generateTTS(
        apiKey: string,
        text: string,
        voice: string | undefined,
        outputFormat: string | undefined,
        params: AudioGenerateParams,
    ): Promise<GenerateResult> {
        const voiceId = voice || 'pNInz6obpgDQGcFmaJgB' // Default: Adam
        const modelId = typeof params.options?.modelId === 'string' ? params.options.modelId : 'eleven_multilingual_v2'
        const format = outputFormat || 'mp3_44100_128'

        const response = await fetch(
            `${ELEVENLABS_API_BASE}/text-to-speech/${voiceId}?output_format=${format}`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'xi-api-key': apiKey,
                },
                body: JSON.stringify({
                    text,
                    model_id: modelId,
                    voice_settings: {
                        stability: 0.5,
                        similarity_boost: 0.75,
                        style: 0.5,
                        use_speaker_boost: true,
                    },
                }),
            },
        )

        if (!response.ok) {
            const errorText = await response.text()
            throw new Error(`ElevenLabs TTS 失败 (${response.status}): ${errorText}`)
        }

        const arrayBuffer = await response.arrayBuffer()
        const audioData = Buffer.from(arrayBuffer)

        return {
            success: true,
            audioBase64: audioData.toString('base64'),
        }
    }

    private async generateSoundEffect(
        apiKey: string,
        text: string,
        outputFormat: string | undefined,
    ): Promise<GenerateResult> {
        const response = await fetch(`${ELEVENLABS_API_BASE}/sound-generation`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'xi-api-key': apiKey,
            },
            body: JSON.stringify({
                text,
                ...(outputFormat ? { output_format: outputFormat } : {}),
            }),
        })

        if (!response.ok) {
            const errorText = await response.text()
            throw new Error(`ElevenLabs SFX 失败 (${response.status}): ${errorText}`)
        }

        const arrayBuffer = await response.arrayBuffer()
        const audioData = Buffer.from(arrayBuffer)

        return {
            success: true,
            audioBase64: audioData.toString('base64'),
        }
    }
}
