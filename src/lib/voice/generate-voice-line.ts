import { logInfo as _ulogInfo } from '@/lib/logging/core'
import { prisma } from '@/lib/prisma'
import { resolveModelSelectionOrSingle } from '@/lib/api-config'
import { extractCOSKey, getSignedUrl, uploadToCOS } from '@/lib/cos'
import { resolveStorageKeyFromMediaValue } from '@/lib/media/service'
import { generateAudio } from '@/lib/generator-api'

type CheckCancelled = () => Promise<void>

function matchCharacterBySpeaker(
  speaker: string,
  characters: Array<{ name: string; customVoiceUrl?: string | null }>
) {
  const exactMatch = characters.find((character) => character.name === speaker)
  if (exactMatch) return exactMatch
  return characters.find((character) => character.name.includes(speaker) || speaker.includes(character.name))
}

export async function generateVoiceLine(params: {
  projectId: string
  episodeId?: string | null
  lineId: string
  userId: string
  audioModel?: string
  checkCancelled?: CheckCancelled
}) {
  const checkCancelled = params.checkCancelled

  const line = await prisma.novelPromotionVoiceLine.findUnique({
    where: { id: params.lineId },
    select: {
      id: true,
      episodeId: true,
      speaker: true,
      content: true,
      emotionPrompt: true,
      emotionStrength: true,
    },
  })
  if (!line) {
    throw new Error('Voice line not found')
  }

  const episodeId = params.episodeId || line.episodeId
  if (!episodeId) {
    throw new Error('episodeId is required')
  }

  const [projectData, episode] = await Promise.all([
    prisma.novelPromotionProject.findUnique({
      where: { projectId: params.projectId },
      include: { characters: true },
    }),
    prisma.novelPromotionEpisode.findUnique({
      where: { id: episodeId },
      select: { speakerVoices: true },
    }),
  ])

  if (!projectData) {
    throw new Error('Novel promotion project not found')
  }

  let speakerVoices: Record<string, { audioUrl?: string | null }> = {}
  if (episode?.speakerVoices) {
    try {
      speakerVoices = JSON.parse(episode.speakerVoices)
    } catch {
      speakerVoices = {}
    }
  }

  const character = matchCharacterBySpeaker(line.speaker, projectData.characters || [])
  const speakerVoice = speakerVoices[line.speaker]
  const referenceAudioUrl = character?.customVoiceUrl || speakerVoice?.audioUrl

  const text = (line.content || '').trim()
  if (!text) {
    throw new Error('Voice line text is empty')
  }

  // 将各种格式的 referenceAudioUrl 统一转为可访问的 URL
  let fullAudioUrl: string | undefined
  if (referenceAudioUrl) {
    if (referenceAudioUrl.startsWith('http') || referenceAudioUrl.startsWith('data:')) {
      fullAudioUrl = referenceAudioUrl
    } else if (referenceAudioUrl.startsWith('/m/')) {
      const storageKey = await resolveStorageKeyFromMediaValue(referenceAudioUrl)
      if (!storageKey) {
        throw new Error(`无法解析参考音频路径: ${referenceAudioUrl}`)
      }
      fullAudioUrl = getSignedUrl(storageKey, 3600)
    } else if (referenceAudioUrl.startsWith('/api/files/')) {
      const storageKey = extractCOSKey(referenceAudioUrl)
      fullAudioUrl = storageKey ? getSignedUrl(storageKey, 3600) : referenceAudioUrl
    } else {
      fullAudioUrl = getSignedUrl(referenceAudioUrl, 3600)
    }
  }

  const audioModel = params.audioModel
  const audioSelection = await resolveModelSelectionOrSingle(params.userId, audioModel, 'audio')

  _ulogInfo(`[generateVoiceLine] using model: ${audioSelection.modelKey}`)

  const result = await generateAudio(params.userId, audioSelection.modelKey, text, {
    voice: undefined,
    rate: undefined,
    referenceAudioUrl: fullAudioUrl,
    emotionPrompt: line.emotionPrompt ?? undefined,
    emotionStrength: line.emotionStrength ?? 0.4,
    audioType: fullAudioUrl ? 'voice-clone' : 'tts',
  })

  if (!result.success) {
    throw new Error(result.error || 'Voice generation failed')
  }

  // 获取音频数据：优先使用 base64，否则从 URL 下载
  let audioData: Buffer
  const audioDuration: number | null = result.audioDuration || null

  if (result.audioBase64) {
    audioData = Buffer.from(result.audioBase64, 'base64')
  } else if (result.audioUrl) {
    const response = await fetch(result.audioUrl)
    if (!response.ok) {
      throw new Error(`Audio download failed: ${response.status}`)
    }
    audioData = Buffer.from(await response.arrayBuffer())
  } else {
    throw new Error('No audio data in generation result')
  }

  const audioKey = `voice/${params.projectId}/${episodeId}/${line.id}.wav`
  const cosKey = await uploadToCOS(audioData, audioKey)

  await checkCancelled?.()

  await prisma.novelPromotionVoiceLine.update({
    where: { id: line.id },
    data: {
      audioUrl: cosKey,
      audioDuration: audioDuration || null,
    },
  })

  const signedUrl = getSignedUrl(cosKey, 7200)
  return {
    lineId: line.id,
    audioUrl: signedUrl,
    storageKey: cosKey,
    audioDuration: audioDuration || null,
  }
}

export function estimateVoiceLineMaxSeconds(content: string | null | undefined) {
  const chars = typeof content === 'string' ? content.length : 0
  return Math.max(5, Math.ceil(chars / 2))
}
