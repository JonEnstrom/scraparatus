import { GameMode } from '../GameMode.js';
import { Events } from '../../core/Events.js';
import { HeightChallengeScoring } from './HeightChallengeScoring.js';

/**
 * HeightChallengeMode - Single-player height challenge
 *
 * Objective: Build a rocket and fly as high as possible!
 *
 * Rules:
 *   - Score = mass * altitude
 *   - Land safely to bank your score
 *   - Crashing loses the current run's score
 *   - No part editor access
 *   - Save/load allowed for practicing builds
 */
export class HeightChallengeMode extends GameMode {
    constructor() {
        super({
            id: 'height_challenge',
            name: 'Altitude Challenge',
            description: 'Build a vessel and reach the highest altitude!',
            scoring: true,
            timer: false,
            multiplayer: false,
            saveLoad: true,
            partEditor: false,  // No part editor in challenge mode
            fuelEnabled: true,
            gravityEnabled: true
        });

        // Scoring system
        this.scoring = new HeightChallengeScoring();
    }

    async onEnter(previousMode, context) {
        await super.onEnter(previousMode, context);

        // Initialize scoring
        this.scoring.init();
        this.scoring.reset();

        // Start builder music
        this.emit(Events.AUDIO_PLAY_MUSIC, { track: 'builder' });

        console.log('[HeightChallengeMode] Entered height challenge mode');
    }

    async onExit(nextMode) {
        // Bank any current score before leaving
        this.scoring.bankScore();

        // Cleanup scoring subscriptions
        this.scoring.dispose();

        await super.onExit(nextMode);
        console.log('[HeightChallengeMode] Exited height challenge mode');
    }

    update(dt) {
        // Update scoring display animation
        // Note: Actual scoring updates happen via events from Simulator
    }

    /**
     * Reset scores for a new game
     */
    resetGame() {
        this.scoring.reset();
    }

    /**
     * Get the current scoring state
     * @returns {Object}
     */
    getScoreState() {
        return {
            banked: this.scoring.getBankedScore(),
            current: this.scoring.getCurrentScore(),
            display: this.scoring.getDisplayScore()
        };
    }

    getBuilderConfig() {
        return {
            ...super.getBuilderConfig(),
            allowSaveLoad: true,
            allowPartEditor: false,  // Key difference from sandbox
            partRestrictions: null,
            availableParts: null,
            spawnPosition: { x: 0, y: 0, z: 0 },
            showPartCount: false,
            showMassDisplay: true
        };
    }

    getSimulatorConfig() {
        return {
            ...super.getSimulatorConfig(),
            showScoring: true,
            showTimer: false,
            showFuel: true,
            allowReset: true,
            allowReturnToBuilder: true,
            gravity: 20,
            fuelEnabled: true,
            scoringSystem: this.scoring  // Pass scoring reference
        };
    }

    getUIConfig() {
        return {
            ...super.getUIConfig(),
            showModeSelector: false,       // No tabs - locked to builder/simulate flow
            showGameModeSelector: false,
            showActionButton: true,
            actionButtonLabel: 'LAUNCH',
            showScoreDisplay: true,
            showTimerDisplay: false,
            showFuelGauge: true,
            showGForceMeter: true,
            showMultiplayerScoreboard: false
        };
    }

    getCameraConfig() {
        return {
            ...super.getCameraConfig(),
            defaultOffset: { x: 4, y: 4, z: 4 },
            followShip: true,
            allowFreeCamera: true,
            resetOnEnter: true  // Reset camera when entering this mode
        };
    }
}
