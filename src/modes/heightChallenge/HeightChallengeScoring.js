import { eventBus } from '../../core/EventBus.js';
import { Events } from '../../core/Events.js';

/**
 * HeightChallengeScoring - Scoring system for height challenge mode
 *
 * Score Formula: mass * altitude
 * - Score increases as you fly higher
 * - Heavier builds score more per meter
 * - Landing safely banks the score
 * - Crashing loses the current run's score
 *
 * This class is extracted from Simulator to separate concerns.
 */
export class HeightChallengeScoring {
    constructor() {
        // Scoring state
        this.bestBankedScore = 0;       // Highest successfully banked score
        this.currentRunPeakScore = 0;    // Peak score of current flight
        this.displayScore = 0;           // Smoothly animated display value

        // Flight state
        this.takeoffMass = 0;            // Mass at takeoff (for consistent scoring)
        this.maxAltitude = 0;            // Highest altitude reached this run
        this.hasTakenOff = false;        // Has the ship left the ground?
        this.isFlying = false;           // Currently in flight?

        // Landing detection
        this.landingTimer = 0;           // Time spent on ground
        this.landingThreshold = 1.0;     // Seconds to wait before banking

        // Event subscriptions
        this._subscriptions = [];
    }

    /**
     * Initialize and subscribe to events
     */
    init() {
        this._subscriptions.push(
            eventBus.on(Events.SIM_ALTITUDE_CHANGED, (data) => {
                this.updateAltitude(data.altitude, data.mass, data.velocity);
            })
        );

        this._subscriptions.push(
            eventBus.on(Events.SIM_LANDED_SAFELY, () => {
                this.bankScore();
            })
        );

        this._subscriptions.push(
            eventBus.on(Events.SIM_SHIP_CRASHED, () => {
                this.onCrash();
            })
        );

        this._subscriptions.push(
            eventBus.on(Events.SIM_RESET, () => {
                this.resetCurrentRun();
            })
        );
    }

    /**
     * Cleanup subscriptions
     */
    dispose() {
        this._subscriptions.forEach(unsub => unsub());
        this._subscriptions = [];
    }

    /**
     * Reset all scores (new game)
     */
    reset() {
        this.bestBankedScore = 0;
        this.currentRunPeakScore = 0;
        this.displayScore = 0;
        this.takeoffMass = 0;
        this.maxAltitude = 0;
        this.hasTakenOff = false;
        this.isFlying = false;
        this.landingTimer = 0;

        eventBus.emit(Events.SCORE_RESET, {});
        this._emitScoreUpdate();
    }

    /**
     * Reset current run only (keep banked score)
     */
    resetCurrentRun() {
        this.currentRunPeakScore = 0;
        this.maxAltitude = 0;
        this.hasTakenOff = false;
        this.isFlying = false;
        this.landingTimer = 0;

        this._emitScoreUpdate();
    }

    /**
     * Set takeoff mass (called when simulation starts)
     * @param {number} mass - Total ship mass
     */
    setTakeoffMass(mass) {
        this.takeoffMass = mass;
    }

    /**
     * Update altitude and calculate score
     * @param {number} altitude - Current altitude
     * @param {number} currentMass - Current mass (may change with fuel burn)
     * @param {THREE.Vector3} velocity - Current velocity
     */
    updateAltitude(altitude, currentMass, velocity) {
        // Detect takeoff
        if (!this.hasTakenOff && altitude > 2.0) {
            this.hasTakenOff = true;
            this.isFlying = true;

            eventBus.emit(Events.SIM_TAKEOFF, {
                mass: this.takeoffMass
            });
        }

        // Track max altitude
        if (altitude > this.maxAltitude) {
            this.maxAltitude = altitude;
        }

        // Calculate score: mass * altitude
        // Use takeoff mass for consistent scoring
        const score = Math.floor(this.takeoffMass * altitude);

        // Update peak score
        if (score > this.currentRunPeakScore) {
            this.currentRunPeakScore = score;
        }

        this._emitScoreUpdate(altitude, currentMass);
    }

    /**
     * Called every frame for display updates and landing detection
     * @param {number} dt - Delta time
     * @param {number} altitude - Current altitude
     * @param {boolean} isOnGround - Is ship touching ground?
     * @param {number} verticalSpeed - Vertical velocity
     */
    update(dt, altitude = 0, isOnGround = false, verticalSpeed = 0) {
        // Smooth display score animation
        const target = Math.max(this.bestBankedScore, this.currentRunPeakScore);
        this.displayScore += (target - this.displayScore) * dt * 5.0;

        // Landing detection (if we took off and are now on ground)
        if (this.hasTakenOff && isOnGround && Math.abs(verticalSpeed) < 1.0) {
            this.landingTimer += dt;

            if (this.landingTimer >= this.landingThreshold) {
                this.bankScore();
            }
        } else {
            this.landingTimer = 0;
        }
    }

    /**
     * Bank the current run's score
     */
    bankScore() {
        if (this.currentRunPeakScore > this.bestBankedScore) {
            this.bestBankedScore = this.currentRunPeakScore;

            eventBus.emit(Events.SCORE_BANKED, {
                score: this.bestBankedScore,
                previousBest: this.bestBankedScore
            });

            eventBus.emit(Events.HIGH_SCORE_ACHIEVED, {
                score: this.bestBankedScore
            });
        }

        // Reset run state
        this.hasTakenOff = false;
        this.isFlying = false;
        this.landingTimer = 0;

        this._emitScoreUpdate();
    }

    /**
     * Called when ship crashes
     */
    onCrash() {
        // Don't bank score on crash - lose current run
        this.currentRunPeakScore = 0;
        this.maxAltitude = 0;
        this.hasTakenOff = false;
        this.isFlying = false;
        this.landingTimer = 0;

        // Snap display to banked score
        this.displayScore = this.bestBankedScore;

        this._emitScoreUpdate();
    }

    /**
     * Get display score (smoothly animated)
     * @returns {number}
     */
    getDisplayScore() {
        return Math.floor(this.displayScore);
    }

    /**
     * Get best banked score
     * @returns {number}
     */
    getBankedScore() {
        return this.bestBankedScore;
    }

    /**
     * Get current run peak score
     * @returns {number}
     */
    getCurrentScore() {
        return this.currentRunPeakScore;
    }

    /**
     * Emit score update event
     */
    _emitScoreUpdate(altitude = 0, mass = 0) {
        eventBus.emit(Events.SCORE_UPDATED, {
            current: this.currentRunPeakScore,
            peak: this.currentRunPeakScore,
            banked: this.bestBankedScore,
            display: this.displayScore,
            altitude: altitude,
            mass: mass,
            maxAltitude: this.maxAltitude
        });
    }

    /**
     * Serialize state for multiplayer sync
     * @returns {Object}
     */
    serialize() {
        return {
            banked: this.bestBankedScore,
            current: this.currentRunPeakScore,
            maxAlt: this.maxAltitude
        };
    }
}
