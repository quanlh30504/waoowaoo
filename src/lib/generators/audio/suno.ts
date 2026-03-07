/**
 * Suno 音乐生成器
 *
 * 支持：
 * - 完整歌曲生成 (歌词 + 旋律 + 编曲)
 * - 异步模式: 提交 → 轮询结果
 */

import { BaseAudioGenerator, type AudioGenerateParams, type GenerateResult } from '../base'
import { getProviderConfig } from '@/lib/api-config'

const SUNO_API_BASE = 'https://apibox.erweima.ai'

export class SunoGenerator extends BaseAudioGenerator {
    protected async doGenerate(params: AudioGenerateParams): Promise<GenerateResult> {
        const { userId, text } = params
        const providerId = typeof params.options?.provider === 'string' ? params.options.provider : 'suno'

        const { apiKey, baseUrl } = await getProviderConfig(userId, providerId)
        if (!apiKey) {
            throw new Error('请配置 Suno API Key')
        }

        const apiBase = (baseUrl || SUNO_API_BASE).replace(/\/+$/, '')

        const response = await fetch(`${apiBase}/api/v1/generate`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
                prompt: text,
                customMode: false,
                instrumental: false,
            }),
        })

        if (!response.ok) {
            const errorText = await response.text()
            throw new Error(`Suno 提交失败 (${response.status}): ${errorText}`)
        }

        const data = await response.json()
        const taskId = data.data?.taskId || data.taskId || data.id
        if (!taskId) {
            throw new Error('Suno 未返回 taskId')
        }

        return {
            success: true,
            async: true,
            requestId: taskId,
            externalId: `SUNO:AUDIO:${taskId}`,
        }
    }
}
