import { useRouter } from 'next/router'
import { useEffect } from 'react'

import { useFeatureFlags } from '@open-condo/featureflags/FeatureFlagsContext'
import { useAuth } from '@open-condo/next/auth'
import { useBreakpoints } from '@open-condo/ui/dist/hooks'

import { useAIContext } from '@condo/domains/ai/components/AIContext'
import { UI_AI_CHAT_WITH_CONDO, UI_AI_CHAT_WITH_CONDO_AUTO_OPEN } from '@condo/domains/common/constants/featureflags'
import { analytics } from '@condo/domains/common/utils/analytics'
import { LocalStorageManager } from '@condo/domains/common/utils/localStorageManager'

const LAST_AUTO_OPEN_STORAGE_KEY = 'condo-ai-assistant-last-auto-open'
// Fires after the familiar page is already on screen, so the interface
// change is clearly caused by the assistant sliding in
const AUTO_OPEN_DELAY_MS = 1500

const lastOpenStorage = new LocalStorageManager<string>()

const getStorageKey = (userId: string) => `${LAST_AUTO_OPEN_STORAGE_KEY}-${userId}`

/**
 * Opens the AI assistant overlay automatically: once per user per day,
 * shortly after page load, on desktop layouts only.
 */
export function useAIAssistantAutoOpen (): void {
    const { isAIOverlayOpen, openAIOverlay } = useAIContext()
    const { user, isLoading: isAuthLoading } = useAuth()
    const breakpoints = useBreakpoints()
    const router = useRouter()
    const { useFlag } = useFeatureFlags()

    const isAIChatEnabled = useFlag(UI_AI_CHAT_WITH_CONDO)
    const isAutoOpenEnabled = useFlag(UI_AI_CHAT_WITH_CONDO_AUTO_OPEN)

    // A manual open also counts as "shown today"
    useEffect(() => {
        if (isAIOverlayOpen && user) {
            lastOpenStorage.setItem(getStorageKey(user.id), new Date().toDateString())
        }
    }, [isAIOverlayOpen, user])

    useEffect(() => {
        if (!isAIChatEnabled || !isAutoOpenEnabled) return
        if (isAuthLoading || !user) return
        if (isAIOverlayOpen || !breakpoints?.TABLET_LARGE) return
        if (router.pathname.startsWith('/ai-engineer')) return

        const storageKey = getStorageKey(user.id)
        if (lastOpenStorage.getItem(storageKey) === new Date().toDateString()) return

        const timer = setTimeout(() => {
            lastOpenStorage.setItem(storageKey, new Date().toDateString())
            void analytics.track('ai_assistant_auto_open', {})
            openAIOverlay()
        }, AUTO_OPEN_DELAY_MS)

        return () => clearTimeout(timer)
    }, [isAIChatEnabled, isAutoOpenEnabled, isAuthLoading, user, isAIOverlayOpen, breakpoints, router.pathname, openAIOverlay])
}
