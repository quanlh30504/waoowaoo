/**
 * Udio 音乐生成器
 *
 * 支持：
 * - 高质量歌曲生成
 * - 异步模式: 提交 → 轮询结果
 */

import { BaseAudioGenerator, type AudioGenerateParams, type GenerateResult } from '../base'
import { getProviderConfig } from '@/lib/api-config'

const UDIO_API_BASE = 'https://api.udio.com/v1'

export class UdioGenerator extends BaseAudioGenerator {
    protected async doGenerate(params: AudioGenerateParams): Promise<GenerateResult> {
        const { userId, text } = params
        const providerId = typeof params.options?.provider === 'string' ? params.options.provider : 'udio'

        const { apiKey, baseUrl } = await getProviderConfig(userId, providerId)
        if (!apiKey) {
            throw new Error('请配置 Udio API Key')
        }

        const apiBase = (baseUrl || UDIO_API_BASE).replace(/\/+$/, '')

        const response = await fetch(`${apiBase}/generations`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                prompt: text,
            }),
        })

        if (!response.ok) {
            const errorText = await response.text()
            throw new Error(`Udio 提交失败 (${response.status}): ${errorText}`)
        }

        const data = await response.json()
        const taskId = data.taskId || data.id || data.generation_id
        if (!taskId) {
            throw new Error('Udio 未返回 taskId')
        }

        return {
            success: true,
            async: true,
            requestId: taskId,
            externalId: `UDIO:AUDIO:${taskId}`,
        }
    }
}
