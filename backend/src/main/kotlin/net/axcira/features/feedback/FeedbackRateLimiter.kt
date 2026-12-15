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
    private val maxKeys: Int = MAX_KEYS,
) {
    private val hits = ConcurrentHashMap<String, ArrayDeque<Long>>()

    fun tryAcquire(key: String): Boolean {
        val max = limit().coerceIn(1, FeedbackLimits.MAX_RATE_PER_MINUTE)
        val cutoff = now() - windowMillis
        if (hits.size >= maxKeys && !hits.containsKey(key)) prune(cutoff)
        if (!hits.containsKey(key) && hits.size >= maxKeys) return false
        var allowed = false
        hits.compute(key) { _, existing ->
            val deque = existing ?: ArrayDeque()
            while (deque.isNotEmpty() && deque.first() <= cutoff) deque.removeFirst()
            if (deque.size >= max) {
                allowed = false
            } else {
                deque.addLast(now())
                allowed = true
            }
            deque
        }
        return allowed
    }

    private fun prune(cutoff: Long) {
        for (key in hits.keys) {
            hits.compute(key) { _, existing ->
                val deque = existing ?: return@compute null
                while (deque.isNotEmpty() && deque.first() <= cutoff) deque.removeFirst()
                if (deque.isEmpty()) null else deque
            }
        }
    }

    private companion object {
        const val MAX_KEYS = 10_000
    }
}
