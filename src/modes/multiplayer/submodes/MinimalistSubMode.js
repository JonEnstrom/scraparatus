import { eventBus } from '../../../core/EventBus.js';
import { Events } from '../../../core/Events.js';

/**
 * MinimalistSubMode - Limited parts challenge
 *
 * Features:
 *   - Maximum of 1 of each part type
 *   - Forces creative engineering with constraints
 *   - Part count tracking
 */
export class MinimalistSubMode {
    constructor(settings = {}) {
        this.id = 'minimalist';
        this.name = 'Minimalist Engineering';
        this.description = 'Limited to 1 of each part type';

        this.settings = settings;

        // Track placed part types
        this.partTypeCounts = new Map();

        this._subscriptions = [];
    }

    getBuilderConfig() {
        return {
            allowSaveLoad: false,
            partRestrictions: {
                maxPerType: 1  // Only 1 of each part type allowed
            },
            availableParts: null,
            showPartCount: true  // Show part count in UI
        };
    }

    /**
     * Initialize and subscribe to build events
     */
    init() {
        this._subscriptions.push(
            eventBus.on(Events.BUILD_PART_PLACED, (data) => {
                this._trackPartPlaced(data.partName);
            })
        );

        this._subscriptions.push(
            eventBus.on(Events.BUILD_PART_REMOVED, (data) => {
                this._trackPartRemoved(data.partName);
            })
        );

        this._subscriptions.push(
            eventBus.on(Events.BUILD_CLEARED, () => {
                this.partTypeCounts.clear();
            })
        );
    }

    _trackPartPlaced(partName) {
        const count = this.partTypeCounts.get(partName) || 0;
        this.partTypeCounts.set(partName, count + 1);
    }

    _trackPartRemoved(partName) {
        const count = this.partTypeCounts.get(partName) || 0;
        if (count > 0) {
            this.partTypeCounts.set(partName, count - 1);
        }
    }

    /**
     * Validate if a part can be placed
     * @param {string} partName - Part type name
     * @param {Array} currentParts - Current placed parts
     * @returns {Object} { valid: boolean, reason: string }
     */
    validatePartPlacement(partName, currentParts = []) {
        const count = currentParts.filter(p => p.partName === partName).length;

        if (count >= 1) {
            return {
                valid: false,
                reason: `Minimalist mode: Only 1 ${partName} allowed!`
            };
        }

        return { valid: true };
    }

    checkWinCondition(localScore, remoteScore) {
        // Timer-based only
        return null;
    }

    update(dt, state) {
        // No special update logic
    }

    dispose() {
        this._subscriptions.forEach(unsub => unsub());
        this._subscriptions = [];
        this.partTypeCounts.clear();
    }
}
