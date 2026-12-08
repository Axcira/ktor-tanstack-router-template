package net.axcira.features.feedback

import java.util.ArrayDeque
import java.util.concurrent.ConcurrentHashMap

/**
 * Sliding window keyed by client address. The map is pruned so a flood of
 * distinct keys cannot grow without bound.
 */
internal class FeedbackRateLimiter(
    private val limit: () -> Int,
    private val windowMillis: Long = 60_000,
    private val now: () -> Long = { System.currentTimeMillis() },
) {
    private val hits = ConcurrentHashMap<String, ArrayDeque<Long>>()

    fun tryAcquire(key: String): Boolean {
        val max = limit().coerceIn(1, FeedbackLimits.MAX_RATE_PER_MINUTE)
        val cutoff = now() - windowMillis
        if (hits.size > MAX_KEYS) prune(cutoff)
        val deque = hits.computeIfAbsent(key) { ArrayDeque() }
        synchronized(deque) {
            while (deque.isNotEmpty() && deque.first() <= cutoff) deque.removeFirst()
            if (deque.size >= max) return false
            deque.addLast(now())
            return true
        }
    }

    private fun prune(cutoff: Long) {
        val stale =
            hits.entries.mapNotNull { (key, deque) ->
                val expired = synchronized(deque) { deque.isEmpty() || deque.last() <= cutoff }
                if (expired) key else null
            }
        stale.forEach { hits.remove(it) }
        if (hits.size > MAX_KEYS) hits.clear()
    }

    private companion object {
        const val MAX_KEYS = 10_000
    }
}
