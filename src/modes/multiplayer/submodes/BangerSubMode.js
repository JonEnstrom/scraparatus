/**
 * BangerSubMode - "Bring Your Own Banger"
 *
 * Features:
 *   - Can load previously saved builds
 *   - Great for testing optimized designs
 *   - Encourages build iteration outside matches
 */
export class BangerSubMode {
    constructor(settings = {}) {
        this.id = 'banger';
        this.name = 'Bring Your Own Banger';
        this.description = 'Load your pre-built ships';

        this.settings = settings;
    }

    getBuilderConfig() {
        return {
            allowSaveLoad: true,  // Key difference: can load builds!
            partRestrictions: null,
            availableParts: null,
            showPartCount: false
        };
    }

    checkWinCondition(localScore, remoteScore) {
        // Timer-based only
        return null;
    }

    update(dt, state) {
        // No special update logic
    }

    dispose() {
        // Cleanup if needed
    }
}
