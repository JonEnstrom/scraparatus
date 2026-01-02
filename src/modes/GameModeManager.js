import { eventBus } from '../core/EventBus.js';
import { Events } from '../core/Events.js';

/**
 * GameModeManager - Manages game mode lifecycle and switching
 *
 * Responsibilities:
 *   - Register available game modes
 *   - Handle mode switching with proper lifecycle
 *   - Provide current mode configuration to systems
 *   - Track mode history for back navigation
 *
 * Usage:
 *   import { gameModeManager } from './modes/GameModeManager.js';
 *   import { SandboxMode } from './modes/sandbox/SandboxMode.js';
 *
 *   // Register modes
 *   gameModeManager.register(SandboxMode);
 *
 *   // Switch modes
 *   gameModeManager.switchTo('sandbox', { settings: {...} });
 *
 *   // Get config for current mode
 *   const builderConfig = gameModeManager.getModeConfig('builder');
 */
export class GameModeManager {
    constructor() {
        // Registered mode classes (id -> ModeClass)
        this.modes = new Map();

        // Current active mode instance
        this.currentMode = null;

        // Previous mode (for back navigation)
        this.previousMode = null;

        // Mode history stack
        this.modeHistory = [];

        // Is a transition in progress?
        this.isTransitioning = false;

        this._setupEventListeners();
    }

    /**
     * Setup event listeners
     */
    _setupEventListeners() {
        eventBus.on(Events.GAME_MODE_CHANGE_REQUEST, ({ modeId, context }) => {
            this.switchTo(modeId, context);
        });
    }

    /**
     * Register a game mode class
     * @param {Class} ModeClass - Class extending GameMode
     * @param {string} id - Optional override for mode ID
     */
    register(ModeClass, id = null) {
        // Create temporary instance to get ID
        const tempInstance = new ModeClass();
        const modeId = id || tempInstance.id;

        this.modes.set(modeId, ModeClass);
        console.log(`[GameModeManager] Registered mode: ${modeId}`);
    }

    /**
     * Get list of registered mode IDs
     * @returns {string[]} Array of mode IDs
     */
    getRegisteredModes() {
        return Array.from(this.modes.keys());
    }

    /**
     * Check if a mode is registered
     * @param {string} modeId - Mode ID to check
     * @returns {boolean}
     */
    hasMode(modeId) {
        return this.modes.has(modeId);
    }

    /**
     * Switch to a different game mode
     * @param {string} modeId - ID of mode to switch to
     * @param {Object} context - Context data to pass to mode
     * @returns {Promise<boolean>} Success status
     */
    async switchTo(modeId, context = {}) {
        if (this.isTransitioning) {
            console.warn(`[GameModeManager] Already transitioning, ignoring switch to ${modeId}`);
            return false;
        }

        const ModeClass = this.modes.get(modeId);
        if (!ModeClass) {
            console.error(`[GameModeManager] Unknown game mode: ${modeId}`);
            return false;
        }

        this.isTransitioning = true;
        const previousModeId = this.currentMode?.id || null;

        try {
            // Exit current mode
            if (this.currentMode) {
                eventBus.emit(Events.GAME_MODE_WILL_EXIT, {
                    mode: this.currentMode.id,
                    nextModeId: modeId
                });

                await this.currentMode.onExit(modeId);

                eventBus.emit(Events.GAME_MODE_DID_EXIT, {
                    mode: this.currentMode.id,
                    nextModeId: modeId
                });

                this.previousMode = this.currentMode;
                this.modeHistory.push(this.currentMode.id);

                // Keep history manageable
                if (this.modeHistory.length > 10) {
                    this.modeHistory.shift();
                }
            }

            // Create and enter new mode
            const newMode = new ModeClass();

            eventBus.emit(Events.GAME_MODE_WILL_ENTER, {
                mode: newMode.id,
                previousModeId
            });

            await newMode.onEnter(previousModeId, context);
            this.currentMode = newMode;

            eventBus.emit(Events.GAME_MODE_DID_ENTER, {
                mode: newMode.id,
                previousModeId
            });

            eventBus.emit(Events.GAME_MODE_STARTED, {
                mode: newMode.id,
                context
            });

            console.log(`[GameModeManager] Switched to mode: ${modeId}`);
            return true;

        } catch (error) {
            console.error(`[GameModeManager] Error switching to ${modeId}:`, error);
            return false;

        } finally {
            this.isTransitioning = false;
        }
    }

    /**
     * Get current mode instance
     * @returns {GameMode|null}
     */
    getCurrentMode() {
        return this.currentMode;
    }

    /**
     * Get current mode ID
     * @returns {string|null}
     */
    getCurrentModeId() {
        return this.currentMode?.id || null;
    }

    /**
     * Get configuration for current mode
     * @param {string} configType - 'builder' | 'simulator' | 'ui' | 'camera' | 'environment'
     * @returns {Object} Configuration object
     */
    getModeConfig(configType) {
        if (!this.currentMode) {
            return {};
        }

        switch (configType) {
            case 'builder':
                return this.currentMode.getBuilderConfig();
            case 'simulator':
                return this.currentMode.getSimulatorConfig();
            case 'ui':
                return this.currentMode.getUIConfig();
            case 'camera':
                return this.currentMode.getCameraConfig();
            case 'environment':
                return this.currentMode.getEnvironmentConfig();
            default:
                console.warn(`[GameModeManager] Unknown config type: ${configType}`);
                return {};
        }
    }

    /**
     * Get feature flag from current mode
     * @param {string} feature - Feature name
     * @returns {boolean}
     */
    hasFeature(feature) {
        return this.currentMode?.features?.[feature] ?? false;
    }

    /**
     * Update current mode (called every frame)
     * @param {number} dt - Delta time in seconds
     */
    update(dt) {
        if (this.currentMode && !this.currentMode.isPaused) {
            this.currentMode.update(dt);
        }
    }

    /**
     * Pause current mode
     */
    pause() {
        if (this.currentMode) {
            this.currentMode.onPause();
        }
    }

    /**
     * Resume current mode
     */
    resume() {
        if (this.currentMode) {
            this.currentMode.onResume();
        }
    }

    /**
     * Go back to previous mode
     * @returns {Promise<boolean>} Success status
     */
    async goBack() {
        if (this.modeHistory.length > 0) {
            const previousId = this.modeHistory.pop();
            return await this.switchTo(previousId);
        }
        return false;
    }

    /**
     * Check if we can go back
     * @returns {boolean}
     */
    canGoBack() {
        return this.modeHistory.length > 0;
    }

    /**
     * Reset manager state
     */
    reset() {
        if (this.currentMode) {
            this.currentMode.onExit(null);
        }
        this.currentMode = null;
        this.previousMode = null;
        this.modeHistory = [];
    }
}

// Singleton instance
export const gameModeManager = new GameModeManager();
