/**
 * OpenAI TTS 语音生成器
 *
 * 支持：
 * - tts-1 / tts-1-hd
 * - 多种音色: alloy, echo, fable, onyx, nova, shimmer
 * - 多种输出格式: mp3, opus, aac, flac, wav
 */

import OpenAI from 'openai'
import { BaseAudioGenerator, type AudioGenerateParams, type GenerateResult } from '../base'
import { getProviderConfig } from '@/lib/api-config'

type OpenAIVoice = 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer'
type OpenAIResponseFormat = 'mp3' | 'opus' | 'aac' | 'flac' | 'wav'

const VALID_VOICES = new Set<string>(['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer'])
const VALID_FORMATS = new Set<string>(['mp3', 'opus', 'aac', 'flac', 'wav'])

export class OpenAITTSGenerator extends BaseAudioGenerator {
    private readonly providerId?: string

    constructor(providerId?: string) {
        super()
        this.providerId = providerId
    }

    protected async doGenerate(params: AudioGenerateParams): Promise<GenerateResult> {
        const { userId, text, voice, rate, outputFormat } = params
        const modelId = typeof params.options?.modelId === 'string' ? params.options.modelId : ''
        const providerId = this.providerId
            || (typeof params.options?.provider === 'string' ? params.options.provider : 'openai')

        const config = await getProviderConfig(userId, providerId)
        if (!config.apiKey) {
            throw new Error('请配置 OpenAI API Key')
        }

        const client = new OpenAI({
            apiKey: config.apiKey,
            ...(config.baseUrl ? { baseURL: config.baseUrl } : {}),
        })

        const model = modelId || 'tts-1'
        const selectedVoice: OpenAIVoice = (voice && VALID_VOICES.has(voice))
            ? voice as OpenAIVoice
            : 'alloy'
        const format: OpenAIResponseFormat = (outputFormat && VALID_FORMATS.has(outputFormat))
            ? outputFormat as OpenAIResponseFormat
            : 'mp3'

        const response = await client.audio.speech.create({
            model,
            voice: selectedVoice,
            input: text,
            response_format: format,
            ...(typeof rate === 'number' ? { speed: rate } : {}),
        })

        const arrayBuffer = await response.arrayBuffer()
        const audioData = Buffer.from(arrayBuffer)

        return {
            success: true,
            audioBase64: audioData.toString('base64'),
        }
    }
}
