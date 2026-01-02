import { eventBus } from '../../../core/EventBus.js';
import { Events } from '../../../core/Events.js';

/**
 * HighAchieverSubMode - Race to target score
 *
 * Features:
 *   - First player to reach target score wins
 *   - No timer (or optional backup timer)
 *   - Intense racing format
 */
export class HighAchieverSubMode {
    constructor(settings = {}) {
        this.id = 'high_achiever';
        this.name = 'High Achiever';
        this.description = 'First to target score wins';

        this.settings = settings;
        this.targetScore = settings.targetScore || 10000;

        this._subscriptions = [];
    }

    getBuilderConfig() {
        return {
            allowSaveLoad: false,
            partRestrictions: null,
            availableParts: null,
            showPartCount: false
        };
    }

    /**
     * Check if either player has reached the target
     * @param {number} localScore - Local player's score
     * @param {number} remoteScore - Remote player's score
     * @returns {string|null} 'victory' | 'defeat' | null
     */
    checkWinCondition(localScore, remoteScore) {
        if (localScore >= this.targetScore) {
            eventBus.emit(Events.TARGET_SCORE_REACHED, {
                winner: 'local',
                score: localScore,
                target: this.targetScore
            });
            return 'victory';
        }

        if (remoteScore >= this.targetScore) {
            eventBus.emit(Events.TARGET_SCORE_REACHED, {
                winner: 'remote',
                score: remoteScore,
                target: this.targetScore
            });
            return 'defeat';
        }

        return null;
    }

    update(dt, state) {
        // Could show progress towards target score here
    }

    /**
     * Get target score
     * @returns {number}
     */
    getTargetScore() {
        return this.targetScore;
    }

    /**
     * Get progress as percentage (0-100)
     * @param {number} score
     * @returns {number}
     */
    getProgress(score) {
        return Math.min(100, (score / this.targetScore) * 100);
    }

    dispose() {
        this._subscriptions.forEach(unsub => unsub());
        this._subscriptions = [];
    }
}
