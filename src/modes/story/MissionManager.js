import { eventBus } from '../../core/EventBus.js';
import { Events } from '../../core/Events.js';

/**
 * MissionManager - Handles mission objectives and tracking
 *
 * Responsibilities:
 *   - Track mission progress
 *   - Validate objective completion
 *   - Calculate mission rewards
 */
export class MissionManager {
    constructor() {
        this.currentMission = null;
        this.objectiveProgress = new Map();
        this.partsUsed = new Set();
        this.missionStats = {
            startTime: 0,
            attempts: 0,
            bestAltitude: 0,
            bestScore: 0
        };
    }

    /**
     * Start tracking a mission
     * @param {Object} mission - Mission definition
     */
    startMission(mission) {
        this.currentMission = mission;
        this.objectiveProgress.clear();
        this.partsUsed.clear();
        this.missionStats = {
            startTime: performance.now(),
            attempts: 0,
            bestAltitude: 0,
            bestScore: 0
        };

        // Initialize objective progress
        if (mission.objectives) {
            mission.objectives.forEach((obj, index) => {
                this.objectiveProgress.set(index, {
                    id: obj.id,
                    type: obj.type,
                    target: obj.target,
                    current: 0,
                    completed: false
                });
            });
        }
    }

    /**
     * Track part usage
     * @param {string} partName
     */
    trackPartUsed(partName) {
        this.partsUsed.add(partName);
    }

    /**
     * Update objective progress
     * @param {string} objectiveType - Type of objective
     * @param {number} value - Current value
     */
    updateProgress(objectiveType, value) {
        this.objectiveProgress.forEach((progress, index) => {
            if (progress.type === objectiveType && !progress.completed) {
                progress.current = Math.max(progress.current, value);

                if (progress.current >= progress.target) {
                    progress.completed = true;

                    eventBus.emit(Events.STORY_OBJECTIVE_COMPLETED, {
                        objectiveId: progress.id,
                        index
                    });
                } else {
                    eventBus.emit(Events.STORY_OBJECTIVE_UPDATED, {
                        objectiveId: progress.id,
                        index,
                        current: progress.current,
                        target: progress.target
                    });
                }
            }
        });
    }

    /**
     * Check if mission objectives are complete
     * @param {Object} data - Flight/landing data
     * @returns {Object} { completed, failed, failReason, rewards, score }
     */
    checkObjectives(data) {
        if (!this.currentMission) {
            return { completed: false, failed: false };
        }

        const objectives = this.currentMission.objectives || [];
        let allComplete = true;
        let failed = false;
        let failReason = null;

        // Update stats
        if (data.altitude > this.missionStats.bestAltitude) {
            this.missionStats.bestAltitude = data.altitude;
        }
        if (data.score > this.missionStats.bestScore) {
            this.missionStats.bestScore = data.score;
        }

        // Check each objective
        objectives.forEach((obj, index) => {
            const progress = this.objectiveProgress.get(index);
            if (!progress) return;

            switch (obj.type) {
                case 'altitude':
                    this.updateProgress('altitude', data.altitude);
                    break;

                case 'score':
                    this.updateProgress('score', data.score);
                    break;

                case 'land_safely':
                    if (data.landedSafely) {
                        progress.completed = true;
                    }
                    break;

                case 'use_part':
                    if (this.partsUsed.has(obj.partName)) {
                        progress.completed = true;
                    }
                    break;

                case 'max_parts':
                    if (data.partCount <= obj.target) {
                        progress.completed = true;
                    }
                    break;

                case 'no_crash':
                    if (data.crashed) {
                        failed = true;
                        failReason = 'Ship crashed!';
                    } else if (data.landedSafely) {
                        progress.completed = true;
                    }
                    break;
            }

            if (!progress.completed) {
                allComplete = false;
            }
        });

        // Check failure conditions
        if (this.currentMission.failConditions) {
            this.currentMission.failConditions.forEach(condition => {
                switch (condition.type) {
                    case 'crash':
                        if (data.crashed) {
                            failed = true;
                            failReason = condition.message || 'Mission failed: Ship crashed!';
                        }
                        break;

                    case 'max_attempts':
                        this.missionStats.attempts++;
                        if (this.missionStats.attempts >= condition.target) {
                            failed = true;
                            failReason = condition.message || 'Mission failed: Too many attempts!';
                        }
                        break;
                }
            });
        }

        if (failed) {
            return { completed: false, failed: true, failReason };
        }

        if (allComplete) {
            return {
                completed: true,
                failed: false,
                rewards: this.currentMission.rewards,
                score: this.missionStats.bestScore,
                stats: { ...this.missionStats }
            };
        }

        return { completed: false, failed: false };
    }

    /**
     * Get current objective progress
     * @returns {Array}
     */
    getProgress() {
        const result = [];
        this.objectiveProgress.forEach((progress, index) => {
            result.push({
                index,
                ...progress,
                description: this.currentMission?.objectives[index]?.description || ''
            });
        });
        return result;
    }

    /**
     * Get stats for current mission
     * @returns {Object}
     */
    getStats() {
        return { ...this.missionStats };
    }
}
