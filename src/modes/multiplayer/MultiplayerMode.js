import { GameMode } from '../GameMode.js';
import { eventBus } from '../../core/EventBus.js';
import { Events } from '../../core/Events.js';
import { HeightChallengeScoring } from '../heightChallenge/HeightChallengeScoring.js';

// Import submodes
import { StandardSubMode } from './submodes/StandardSubMode.js';
import { BangerSubMode } from './submodes/BangerSubMode.js';
import { MinimalistSubMode } from './submodes/MinimalistSubMode.js';
import { HighAchieverSubMode } from './submodes/HighAchieverSubMode.js';

/**
 * MultiplayerMode - Competitive height challenge
 *
 * Players compete head-to-head to achieve the highest score.
 *
 * Features:
 *   - Timer-based matches
 *   - Split arena with divider wall
 *   - Real-time score sync
 *   - Multiple submodes with different rules
 *
 * Submodes:
 *   - Standard: Normal timed match
 *   - Banger: Can load pre-built ships
 *   - Minimalist: Limited to 1 of each part type
 *   - High Achiever: First to target score wins
 */
export class MultiplayerMode extends GameMode {
    constructor() {
        super({
            id: 'height_challenge_mp',
            name: 'Multiplayer Altitude Challenge',
            description: 'Compete head-to-head for the highest score!',
            scoring: true,
            timer: true,
            multiplayer: true,
            saveLoad: false,  // Default - submodes may override
            partEditor: false,
            fuelEnabled: true,
            gravityEnabled: true
        });

        // Match state
        this.matchActive = false;
        this.matchTimer = 180;  // Default 3 minutes
        this.isHost = false;

        // Submode
        this.subMode = null;
        this.subModeId = 'standard';

        // Settings from lobby
        this.matchSettings = {};

        // Scoring
        this.scoring = new HeightChallengeScoring();

        // Submode registry
        this.subModeClasses = {
            'standard': StandardSubMode,
            'banger': BangerSubMode,
            'minimalist': MinimalistSubMode,
            'high_achiever': HighAchieverSubMode
        };
    }

    async onEnter(previousMode, context = {}) {
        await super.onEnter(previousMode, context);

        // Extract settings from context
        this.matchSettings = context.settings || {};
        this.isHost = context.isHost || false;
        this.subModeId = this.matchSettings.subMode || 'standard';

        // Create submode instance
        this._createSubMode();

        // Initialize timer
        if (this.matchSettings.timerDuration === 0) {
            this.matchTimer = Infinity;
        } else {
            this.matchTimer = this.matchSettings.timerDuration || 180;
        }

        // Initialize scoring
        this.scoring.init();
        this.scoring.reset();

        // Match is active
        this.matchActive = true;

        // Subscribe to events
        this._setupEventListeners();

        // Emit match started
        eventBus.emit(Events.MP_MATCH_STARTED, {
            settings: this.matchSettings,
            subMode: this.subModeId,
            isHost: this.isHost
        });

        // Start music
        this.emit(Events.AUDIO_PLAY_MUSIC, { track: 'builder' });

        console.log(`[MultiplayerMode] Entered with submode: ${this.subModeId}`);
    }

    async onExit(nextMode) {
        this.matchActive = false;

        // Bank score
        this.scoring.bankScore();

        // Cleanup
        this.scoring.dispose();
        this._cleanupSubscriptions();

        if (this.subMode && this.subMode.dispose) {
            this.subMode.dispose();
        }

        await super.onExit(nextMode);
        console.log('[MultiplayerMode] Exited multiplayer mode');
    }

    _createSubMode() {
        const SubModeClass = this.subModeClasses[this.subModeId];
        if (SubModeClass) {
            this.subMode = new SubModeClass(this.matchSettings);
        } else {
            console.warn(`Unknown submode: ${this.subModeId}, falling back to standard`);
            this.subMode = new StandardSubMode(this.matchSettings);
        }
    }

    _setupEventListeners() {
        // Remote player crashed
        this.subscribe(Events.MP_REMOTE_CRASHED, () => {
            // Handle remote crash (visual effects, etc.)
        });

        // Score sync
        this.subscribe(Events.MP_SCORE_UPDATE, (data) => {
            // Check high achiever win condition
            if (this.subMode && this.subMode.checkWinCondition) {
                const result = this.subMode.checkWinCondition(
                    this.scoring.getBankedScore(),
                    data.remoteScore
                );
                if (result) {
                    this.endMatch(result);
                }
            }
        });

        // Timer expired
        this.subscribe(Events.TIMER_EXPIRED, () => {
            this.endMatch();
        });
    }

    update(dt) {
        if (!this.matchActive) return;

        // Update timer
        if (this.matchTimer !== Infinity) {
            this.matchTimer -= dt;

            const isWarning = this.matchTimer < 30;

            eventBus.emit(Events.TIMER_TICK, {
                remaining: Math.max(0, this.matchTimer),
                isWarning
            });

            if (this.matchTimer <= 0) {
                eventBus.emit(Events.TIMER_EXPIRED, {});
                this.endMatch();
                return;
            }
        }

        // Check submode win conditions (for High Achiever)
        if (this.subMode && this.subMode.update) {
            this.subMode.update(dt, {
                localScore: this.scoring.getBankedScore()
            });
        }
    }

    /**
     * End the match
     * @param {string} forceResult - 'victory' | 'defeat' | null
     */
    endMatch(forceResult = null) {
        if (!this.matchActive) return;

        this.matchActive = false;

        const localScore = Math.max(
            this.scoring.getBankedScore(),
            this.scoring.getCurrentScore()
        );

        eventBus.emit(Events.MP_MATCH_ENDED, {
            result: forceResult,
            localScore,
            remoteScore: 0  // Populated by MultiplayerClient
        });
    }

    /**
     * Get spawn position based on host/guest
     * @returns {Object} { x, y, z }
     */
    getSpawnPosition() {
        // Host spawns at x=50, guest at x=100
        // Divider wall is at x=75
        return this.isHost
            ? { x: 50, y: 0, z: 0 }
            : { x: 100, y: 0, z: 0 };
    }

    getBuilderConfig() {
        const base = super.getBuilderConfig();
        const subModeConfig = this.subMode?.getBuilderConfig() || {};

        return {
            ...base,
            ...subModeConfig,
            allowPartEditor: false,
            spawnPosition: this.getSpawnPosition(),
            showPartCount: subModeConfig.showPartCount || false
        };
    }

    getSimulatorConfig() {
        return {
            ...super.getSimulatorConfig(),
            showScoring: true,
            showTimer: true,
            showFuel: true,
            allowReset: true,
            allowReturnToBuilder: true,
            gravity: 20,
            fuelEnabled: true,
            scoringSystem: this.scoring
        };
    }

    getUIConfig() {
        return {
            ...super.getUIConfig(),
            showModeSelector: false,
            showGameModeSelector: false,
            showActionButton: true,
            actionButtonLabel: 'LAUNCH',
            showScoreDisplay: true,
            showTimerDisplay: true,
            showFuelGauge: true,
            showGForceMeter: true,
            showMultiplayerScoreboard: true
        };
    }

    getCameraConfig() {
        // Camera position based on which side of arena
        const offset = this.isHost
            ? { x: -15, y: 5, z: 0 }   // Look +X from behind
            : { x: 15, y: 5, z: 0 };   // Look -X from behind

        return {
            ...super.getCameraConfig(),
            defaultOffset: offset,
            followShip: true,
            allowFreeCamera: true,
            resetOnEnter: true
        };
    }

    getEnvironmentConfig() {
        return {
            ...super.getEnvironmentConfig(),
            showGrid: true,
            showFloor: true,
            enableMultiplayerDivider: true,  // Show the divider wall
            spaceTransitionAltitude: 500
        };
    }

    /**
     * Get available submodes for UI
     * @returns {Array}
     */
    static getAvailableSubModes() {
        return [
            { id: 'standard', name: 'Standard', description: 'Timed match with standard rules' },
            { id: 'banger', name: 'Bring Your Own Banger', description: 'Load your pre-built ships' },
            { id: 'minimalist', name: 'Minimalist', description: 'Limited to 1 of each part type' },
            { id: 'high_achiever', name: 'High Achiever', description: 'First to target score wins' }
        ];
    }
}
