/**
 * EventBus - Central event system for decoupled communication
 *
 * Usage:
 *   import { eventBus, Events } from './core/EventBus.js';
 *
 *   // Subscribe
 *   const unsubscribe = eventBus.on(Events.SCORE_UPDATED, (data) => { ... });
 *
 *   // Emit
 *   eventBus.emit(Events.SCORE_UPDATED, { score: 100 });
 *
 *   // Unsubscribe
 *   unsubscribe();
 */

export class EventBus {
    constructor() {
        this.listeners = new Map();
        this.onceListeners = new Map();
        this.debug = false;
    }

    /**
     * Subscribe to an event
     * @param {string} event - Event name
     * @param {Function} callback - Handler function
     * @param {number} priority - Higher priority handlers run first (default 0)
     * @returns {Function} Unsubscribe function
     */
    on(event, callback, priority = 0) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, []);
        }

        const listener = { callback, priority };
        this.listeners.get(event).push(listener);

        // Sort by priority (descending)
        this.listeners.get(event).sort((a, b) => b.priority - a.priority);

        // Return unsubscribe function
        return () => this.off(event, callback);
    }

    /**
     * Subscribe to an event once (auto-unsubscribes after first call)
     * @param {string} event - Event name
     * @param {Function} callback - Handler function
     */
    once(event, callback) {
        if (!this.onceListeners.has(event)) {
            this.onceListeners.set(event, []);
        }
        this.onceListeners.get(event).push(callback);
    }

    /**
     * Unsubscribe from an event
     * @param {string} event - Event name
     * @param {Function} callback - Handler function to remove
     */
    off(event, callback) {
        if (this.listeners.has(event)) {
            const arr = this.listeners.get(event);
            const idx = arr.findIndex(l => l.callback === callback);
            if (idx !== -1) {
                arr.splice(idx, 1);
            }
        }
    }

    /**
     * Emit an event
     * @param {string} event - Event name
     * @param {Object} data - Event data
     */
    emit(event, data = {}) {
        if (this.debug) {
            console.log(`[EventBus] ${event}`, data);
        }

        // Regular listeners
        if (this.listeners.has(event)) {
            for (const { callback } of this.listeners.get(event)) {
                try {
                    callback(data);
                } catch (error) {
                    console.error(`[EventBus] Error in handler for ${event}:`, error);
                }
            }
        }

        // Once listeners
        if (this.onceListeners.has(event)) {
            const callbacks = this.onceListeners.get(event);
            this.onceListeners.set(event, []);
            for (const callback of callbacks) {
                try {
                    callback(data);
                } catch (error) {
                    console.error(`[EventBus] Error in once handler for ${event}:`, error);
                }
            }
        }
    }

    /**
     * Remove all listeners for an event (or all events if no event specified)
     * @param {string} event - Optional event name
     */
    clear(event = null) {
        if (event) {
            this.listeners.delete(event);
            this.onceListeners.delete(event);
        } else {
            this.listeners.clear();
            this.onceListeners.clear();
        }
    }

    /**
     * Get list of all registered events
     * @returns {string[]} Array of event names
     */
    listEvents() {
        return Array.from(this.listeners.keys());
    }

    /**
     * Get listener count for an event
     * @param {string} event - Event name
     * @returns {number} Number of listeners
     */
    listenerCount(event) {
        return (this.listeners.get(event)?.length || 0) +
               (this.onceListeners.get(event)?.length || 0);
    }

    /**
     * Enable/disable debug logging
     * @param {boolean} enabled
     */
    setDebug(enabled) {
        this.debug = enabled;
    }
}

// Singleton instance
export const eventBus = new EventBus();
