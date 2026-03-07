/**
 * Fal.ai IndexTTS2 语音生成器
 *
 * 支持：
 * - Voice cloning from reference audio
 * - Emotion control via prompt + strength
 */

import { fal } from '@fal-ai/client'
import { BaseAudioGenerator, type AudioGenerateParams, type GenerateResult } from '../base'
import { getProviderConfig } from '@/lib/api-config'
import { imageUrlToBase64, toFetchableUrl } from '@/lib/cos'

function getWavDurationFromBuffer(buffer: Buffer): number {
    try {
        const riff = buffer.slice(0, 4).toString('ascii')
        if (riff !== 'RIFF') {
            return Math.round((buffer.length * 8) / 128)
        }

        const byteRate = buffer.readUInt32LE(28)
        let offset = 12
        let dataSize = 0

        while (offset < buffer.length - 8) {
            const chunkId = buffer.slice(offset, offset + 4).toString('ascii')
            const chunkSize = buffer.readUInt32LE(offset + 4)

            if (chunkId === 'data') {
                dataSize = chunkSize
                break
            }

            offset += 8 + chunkSize
        }

        if (dataSize > 0 && byteRate > 0) {
            return Math.round((dataSize / byteRate) * 1000)
        }

        return Math.round((buffer.length * 8) / 128)
    } catch {
        return Math.round((buffer.length * 8) / 128)
    }
}

export class FalIndexTTS2Generator extends BaseAudioGenerator {
    protected async doGenerate(params: AudioGenerateParams): Promise<GenerateResult> {
        const { userId, text, referenceAudioUrl, emotionPrompt, emotionStrength } = params
        const modelId = typeof params.options?.modelId === 'string' ? params.options.modelId : ''
        const endpoint = modelId || 'fal-ai/indextts2'

        if (!referenceAudioUrl) {
            throw new Error('FalIndexTTS2 requires referenceAudioUrl for voice cloning')
        }

        const { apiKey } = await getProviderConfig(userId, params.options?.provider as string || 'fal')
        if (apiKey) {
            fal.config({ credentials: apiKey })
        }

        const audioDataUrl = referenceAudioUrl.startsWith('data:')
            ? referenceAudioUrl
            : await imageUrlToBase64(referenceAudioUrl)

        const strength = typeof emotionStrength === 'number' ? emotionStrength : 0.4

        const input: {
            audio_url: string
            prompt: string
            should_use_prompt_for_emotion: boolean
            strength: number
            emotion_prompt?: string
        } = {
            audio_url: audioDataUrl,
            prompt: text,
            should_use_prompt_for_emotion: true,
            strength,
        }

        if (emotionPrompt?.trim()) {
            input.emotion_prompt = emotionPrompt.trim()
        }

        const result = await fal.subscribe(endpoint, {
            input,
            logs: false,
        })

        const audioUrl = (result as { data?: { audio?: { url?: string } } })?.data?.audio?.url
        if (!audioUrl) {
            throw new Error('No audio URL in IndexTTS2 response')
        }

        const response = await fetch(toFetchableUrl(audioUrl))
        if (!response.ok) {
            throw new Error(`Audio download failed: ${response.status}`)
        }
        const arrayBuffer = await response.arrayBuffer()
        const audioData = Buffer.from(arrayBuffer)
        const audioDuration = getWavDurationFromBuffer(audioData)

        return {
            success: true,
            audioBase64: audioData.toString('base64'),
            audioDuration,
        }
    }
}
