/**
 * StandardSubMode - Default multiplayer rules
 *
 * Features:
 *   - Timed match (default 3 minutes)
 *   - Standard part access
 *   - No save/load during match
 *   - Winner determined by highest score at end
 */
export class StandardSubMode {
    constructor(settings = {}) {
        this.id = 'standard';
        this.name = 'Standard';
        this.description = 'Timed match with standard rules';

        this.settings = settings;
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
     * Check if match should end early
     * @returns {string|null} 'victory' | 'defeat' | null
     */
    checkWinCondition(localScore, remoteScore) {
        // Standard mode is timer-based only
        return null;
    }

    update(dt, state) {
        // No special update logic
    }

    dispose() {
        // Cleanup if needed
    }
}
