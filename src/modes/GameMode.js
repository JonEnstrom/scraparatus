import { eventBus } from '../core/EventBus.js';
import { Events } from '../core/Events.js';

/**
 * GameMode - Abstract base class for all game modes
 *
 * Each game mode (Sandbox, HeightChallenge, Story, Multiplayer) extends this class
 * and provides mode-specific configuration and behavior.
 *
 * Lifecycle:
 *   1. onEnter(previousMode, context) - Called when mode becomes active
 *   2. update(dt) - Called every frame while active
 *   3. onExit(nextMode) - Called when mode is about to be replaced
 *
 * Configuration methods (override in subclasses):
 *   - getBuilderConfig() - Part placement settings
 *   - getSimulatorConfig() - Physics/flight settings
 *   - getUIConfig() - UI visibility settings
 *   - getCameraConfig() - Camera behavior settings
 */
export class GameMode {
    constructor(config = {}) {
        // Mode identity
        this.id = config.id || 'unknown';
        this.name = config.name || 'Unknown Mode';
        this.description = config.description || '';

        // Feature flags - what features are enabled for this mode
        this.features = {
            scoring: config.scoring ?? false,
            timer: config.timer ?? false,
            multiplayer: config.multiplayer ?? false,
            saveLoad: config.saveLoad ?? true,
            partEditor: config.partEditor ?? true,
            fuelEnabled: config.fuelEnabled ?? true,
            gravityEnabled: config.gravityEnabled ?? true,
            ...config.features
        };

        // Mode-specific settings (can be overridden by context on enter)
        this.settings = { ...config.settings };

        // Runtime state
        this.isActive = false;
        this.isPaused = false;
        this.enterTime = 0;

        // Event subscriptions for auto-cleanup
        this._subscriptions = [];
    }

    // ============================================
    // Lifecycle Methods (override in subclasses)
    // ============================================

    /**
     * Called when this mode becomes active
     * @param {string} previousMode - ID of the previous mode (or null)
     * @param {Object} context - Mode-specific context data
     */
    async onEnter(previousMode, context = {}) {
        this.isActive = true;
        this.isPaused = false;
        this.enterTime = performance.now();

        // Merge context settings with defaults
        if (context.settings) {
            this.settings = { ...this.settings, ...context.settings };
        }
    }

    /**
     * Called when this mode is about to be replaced
     * @param {string} nextMode - ID of the next mode
     */
    async onExit(nextMode) {
        this.isActive = false;
        this._cleanupSubscriptions();
    }

    /**
     * Called when mode is paused (e.g., modal open)
     */
    onPause() {
        this.isPaused = true;
        eventBus.emit(Events.GAME_MODE_PAUSED, { mode: this.id });
    }

    /**
     * Called when mode is resumed
     */
    onResume() {
        this.isPaused = false;
        eventBus.emit(Events.GAME_MODE_RESUMED, { mode: this.id });
    }

    /**
     * Called every frame while active
     * @param {number} dt - Delta time in seconds
     */
    update(dt) {
        // Override in subclasses
    }

    // ============================================
    // Configuration Methods (override in subclasses)
    // ============================================

    /**
     * Get builder configuration for this mode
     * @returns {Object} Builder config
     */
    getBuilderConfig() {
        return {
            allowSaveLoad: this.features.saveLoad,
            allowPartEditor: this.features.partEditor,
            partRestrictions: null,           // { maxPerType: 1 } for minimalist
            availableParts: null,             // null = all parts, array = specific parts
            spawnPosition: { x: 0, y: 0, z: 0 },
            showPartCount: false,
            showMassDisplay: true
        };
    }

    /**
     * Get simulator configuration for this mode
     * @returns {Object} Simulator config
     */
    getSimulatorConfig() {
        return {
            showScoring: this.features.scoring,
            showTimer: this.features.timer,
            showFuel: this.features.fuelEnabled,
            allowReset: true,
            allowReturnToBuilder: true,
            gravity: this.features.gravityEnabled ? 20 : 0,
            fuelEnabled: this.features.fuelEnabled
        };
    }

    /**
     * Get UI configuration for this mode
     * @returns {Object} UI config
     */
    getUIConfig() {
        return {
            showModeSelector: true,           // Show Editor/Builder/Simulate tabs
            showGameModeSelector: false,       // Show mode dropdown in menu
            showActionButton: false,
            actionButtonLabel: 'LAUNCH',
            showScoreDisplay: this.features.scoring,
            showTimerDisplay: this.features.timer,
            showFuelGauge: this.features.fuelEnabled,
            showGForceMeter: true,
            showMultiplayerScoreboard: this.features.multiplayer
        };
    }

    /**
     * Get camera configuration for this mode
     * @returns {Object} Camera config
     */
    getCameraConfig() {
        return {
            defaultOffset: { x: 4, y: 4, z: 4 },
            followShip: true,
            allowFreeCamera: true,
            resetOnEnter: false
        };
    }

    /**
     * Get environment configuration for this mode
     * @returns {Object} Environment config
     */
    getEnvironmentConfig() {
        return {
            showGrid: true,
            showFloor: true,
            spaceTransitionAltitude: 500
        };
    }

    /**
     * Get initial view mode for this game mode
     * Return 'builder', 'simulate', 'editor', or null to skip automatic view mode change
     * @returns {string|null} Initial view mode
     */
    getInitialViewMode() {
        return 'builder'; // Default: start in builder mode
    }

    // ============================================
    // Helper Methods
    // ============================================

    /**
     * Subscribe to an event with auto-cleanup on mode exit
     * @param {string} event - Event name
     * @param {Function} callback - Handler function
     * @returns {Function} Unsubscribe function
     */
    subscribe(event, callback) {
        const unsub = eventBus.on(event, callback);
        this._subscriptions.push(unsub);
        return unsub;
    }

    /**
     * Emit an event
     * @param {string} event - Event name
     * @param {Object} data - Event data
     */
    emit(event, data = {}) {
        eventBus.emit(event, { ...data, mode: this.id });
    }

    /**
     * Cleanup all subscriptions
     */
    _cleanupSubscriptions() {
        this._subscriptions.forEach(unsub => unsub());
        this._subscriptions = [];
    }

    /**
     * Get time elapsed since mode entered (in seconds)
     * @returns {number} Elapsed time
     */
    getElapsedTime() {
        if (!this.isActive) return 0;
        return (performance.now() - this.enterTime) / 1000;
    }

    // ============================================
    // Serialization (for save/load)
    // ============================================

    /**
     * Serialize mode state
     * @returns {Object} Serialized state
     */
    serialize() {
        return {
            id: this.id,
            settings: this.settings
        };
    }

    /**
     * Deserialize mode state (override in subclasses)
     * @param {Object} data - Serialized data
     */
    static deserialize(data) {
        throw new Error('Subclass must implement deserialize');
    }
}
