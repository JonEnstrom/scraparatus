import { GameMode } from '../GameMode.js';
import { Events } from '../../core/Events.js';

/**
 * SandboxMode - Free building and experimentation
 *
 * Features:
 *   - No scoring or timer
 *   - Full access to part editor
 *   - Save/load builds
 *   - Free camera control
 *   - No fuel consumption (optional)
 */
export class SandboxMode extends GameMode {
    constructor() {
        super({
            id: 'sandbox',
            name: 'Sandbox',
            description: 'Free building and experimentation with no limits',
            scoring: false,
            timer: false,
            multiplayer: false,
            saveLoad: true,
            partEditor: true,
            fuelEnabled: true,  // Can still see fuel, but no penalty
            gravityEnabled: true
        });
    }

    async onEnter(previousMode, context) {
        await super.onEnter(previousMode, context);

        // Force grid environment for sandbox by default
        if (window.app && window.app.switchEnvironment) {
            window.app.switchEnvironment('grid');
        }

        // Stop any music from previous modes
        this.emit(Events.AUDIO_STOP_ALL, {});

        console.log('[SandboxMode] Entered sandbox mode');
    }

    async onExit(nextMode) {
        await super.onExit(nextMode);
        console.log('[SandboxMode] Exited sandbox mode');
    }

    getBuilderConfig() {
        return {
            ...super.getBuilderConfig(),
            allowSaveLoad: true,
            allowPartEditor: true,
            partRestrictions: null,
            availableParts: null,  // All parts available
            spawnPosition: { x: 0, y: 0, z: 0 },
            showPartCount: false,
            showMassDisplay: true
        };
    }

    getSimulatorConfig() {
        return {
            ...super.getSimulatorConfig(),
            showScoring: false,
            showTimer: false,
            showFuel: true,
            allowReset: true,
            allowReturnToBuilder: true,
            gravity: 20,
            fuelEnabled: true
        };
    }

    getUIConfig() {
        return {
            ...super.getUIConfig(),
            showModeSelector: true,        // Show Editor/Builder/Simulate tabs
            showGameModeSelector: false,
            showActionButton: false,        // No LAUNCH button
            showScoreDisplay: false,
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
            resetOnEnter: false
        };
    }
}
