import { eventBus } from '../core/EventBus.js';
import { Events } from '../core/Events.js';

/**
 * InstructionManager - Handles showing instruction panels with "Do not show again" functionality
 *
 * Manages:
 *   - Mode-specific instruction panels
 *   - Build tutorial panels
 *   - LocalStorage persistence for permanent "never show again" preferences
 *   - Session-based tracking (show once per game mode entry)
 */
export class InstructionManager {
    constructor() {
        this.storageKey = 'scraparatus_instruction_prefs';
        this.preferences = this._loadPreferences(); // Permanent "never show again"
        this.shownThisSession = new Set(); // Tracks panels shown in current session
        this.currentPanel = null;

        this._cacheElements();
        this._setupEventListeners();
    }

    _cacheElements() {
        // Mode instruction panels
        this.panels = {
            sandbox: document.getElementById('instruction-sandbox'),
            altitude: document.getElementById('instruction-altitude'),
            altitudeMP: document.getElementById('instruction-altitude-mp'),
            buildTutorial: document.getElementById('instruction-build-tutorial')
        };

        // Overlay
        this.overlay = document.getElementById('instruction-overlay');
    }

    _setupEventListeners() {
        // Listen for game mode started (includes full context with settings)
        eventBus.on(Events.GAME_MODE_STARTED, ({ mode, context }) => {
            this._onModeEnter(mode, context);
        });

        // Listen for multiplayer match started (has submode settings)
        eventBus.on(Events.MP_MATCH_STARTED, ({ settings, subMode }) => {
            this._currentGameMode = 'height_challenge_mp';
            this.showPanel('altitudeMP', {
                subModeInfo: settings || { subMode },
                onClose: () => this._showBuildTutorialAfterModeInstructions('height_challenge_mp')
            });
        });

        // Listen for view mode changes to show build tutorial
        eventBus.on(Events.VIEW_MODE_DID_ENTER, ({ viewMode, gameMode }) => {
            if (viewMode === 'builder') {
                this._showBuildTutorialIfNeeded(gameMode);
            }
        });
    }

    _loadPreferences() {
        try {
            const stored = localStorage.getItem(this.storageKey);
            return stored ? JSON.parse(stored) : {};
        } catch (e) {
            console.warn('[InstructionManager] Failed to load preferences:', e);
            return {};
        }
    }

    _savePreferences() {
        try {
            localStorage.setItem(this.storageKey, JSON.stringify(this.preferences));
        } catch (e) {
            console.warn('[InstructionManager] Failed to save preferences:', e);
        }
    }

    /**
     * Check if a panel should be shown
     * Returns false if:
     *   - User permanently disabled it (checkbox "never show again")
     *   - Already shown this session (once per game mode entry)
     * @param {string} instructionId
     * @returns {boolean}
     */
    shouldShow(instructionId) {
        // Check permanent "never show again" preference
        if (this.preferences[instructionId] === false) {
            return false;
        }
        // Check if already shown this session
        if (this.shownThisSession.has(instructionId)) {
            return false;
        }
        return true;
    }

    /**
     * Mark a panel as shown this session
     * @param {string} instructionId
     */
    markShownThisSession(instructionId) {
        this.shownThisSession.add(instructionId);
    }

    /**
     * Clear session tracking (called when entering a new game mode)
     */
    clearSessionTracking() {
        this.shownThisSession.clear();
    }

    /**
     * Set permanent "do not show again" preference for an instruction
     * @param {string} instructionId
     * @param {boolean} show
     */
    setShowPreference(instructionId, show) {
        this.preferences[instructionId] = show;
        this._savePreferences();
    }

    /**
     * Reset all preferences (re-enable all tutorials)
     */
    resetAllPreferences() {
        this.preferences = {};
        this._savePreferences();
        this.shownThisSession.clear();
    }

    /**
     * Check if any tutorials are permanently disabled
     * @returns {boolean}
     */
    hasDisabledTutorials() {
        return Object.values(this.preferences).some(v => v === false);
    }

    /**
     * Show an instruction panel
     * @param {string} panelId - Panel element ID key
     * @param {Object} options - { onClose, subModeInfo }
     */
    showPanel(panelId, options = {}) {
        const panel = this.panels[panelId];
        if (!panel) {
            console.warn(`[InstructionManager] Panel not found: ${panelId}`);
            return;
        }

        // Check if should show (permanent prefs + session tracking)
        if (!this.shouldShow(panelId)) {
            if (options.onClose) options.onClose();
            return;
        }

        // Mark as shown this session
        this.markShownThisSession(panelId);

        this.currentPanel = panelId;

        // Update submode-specific info if provided
        if (options.subModeInfo && panelId === 'altitudeMP') {
            this._updateMPSubModeInfo(options.subModeInfo);
        }

        // Show overlay and panel
        if (this.overlay) this.overlay.classList.remove('hidden');
        panel.classList.remove('hidden');

        // Setup close handlers
        const closeBtn = panel.querySelector('.instruction-close-btn');
        const checkbox = panel.querySelector('.instruction-checkbox');

        const handleClose = () => {
            if (checkbox && checkbox.checked) {
                this.setShowPreference(panelId, false);
            }
            this.hidePanel(panelId);
            if (options.onClose) options.onClose();
        };

        if (closeBtn) {
            closeBtn.onclick = handleClose;
        }

        // Close on overlay click
        if (this.overlay) {
            this.overlay.onclick = handleClose;
        }

        // Close on Escape key
        const escHandler = (e) => {
            if (e.key === 'Escape') {
                handleClose();
                document.removeEventListener('keydown', escHandler);
            }
        };
        document.addEventListener('keydown', escHandler);
    }

    /**
     * Hide a specific panel
     * @param {string} panelId
     */
    hidePanel(panelId) {
        const panel = this.panels[panelId];
        if (panel) {
            panel.classList.add('hidden');
        }
        if (this.overlay) {
            this.overlay.classList.add('hidden');
        }
        this.currentPanel = null;
    }

    /**
     * Hide all instruction panels
     */
    hideAllPanels() {
        Object.values(this.panels).forEach(panel => {
            if (panel) panel.classList.add('hidden');
        });
        if (this.overlay) this.overlay.classList.add('hidden');
        this.currentPanel = null;
    }

    /**
     * Handle mode entry to show appropriate instructions
     * @param {string} modeId
     * @param {Object} context - Mode context including settings
     */
    _onModeEnter(modeId, context = {}) {
        // Store current game mode for build tutorial
        this._currentGameMode = modeId;

        switch (modeId) {
            case 'sandbox':
                // Show sandbox instructions, then build tutorial after close
                this.showPanel('sandbox', {
                    onClose: () => this._showBuildTutorialAfterModeInstructions(modeId)
                });
                break;
            case 'height_challenge':
                this.showPanel('altitude', {
                    onClose: () => this._showBuildTutorialAfterModeInstructions(modeId)
                });
                break;
            case 'height_challenge_mp':
                this.showPanel('altitudeMP', {
                    subModeInfo: context.settings || {},
                    onClose: () => this._showBuildTutorialAfterModeInstructions(modeId)
                });
                break;
        }
    }

    /**
     * Show build tutorial after mode instructions are closed
     * @param {string} gameMode
     */
    _showBuildTutorialAfterModeInstructions(gameMode) {
        const buildModes = ['sandbox', 'height_challenge', 'height_challenge_mp'];
        if (!buildModes.includes(gameMode)) return;

        const tutorialKey = 'buildTutorial';
        if (this.shouldShow(tutorialKey)) {
            // Small delay to let the previous panel fully close
            setTimeout(() => {
                this.showPanel('buildTutorial');
            }, 200);
        }
    }

    /**
     * Show build tutorial if user hasn't seen it or hasn't opted out
     * @param {string} gameMode
     */
    _showBuildTutorialIfNeeded(gameMode) {
        // Only show for game modes that have building
        const buildModes = ['sandbox', 'height_challenge', 'height_challenge_mp'];
        if (!buildModes.includes(gameMode)) return;

        // Use a combined key for the build tutorial since it's shared
        const tutorialKey = 'buildTutorial';

        // Show with a slight delay so the UI has settled
        setTimeout(() => {
            if (this.shouldShow(tutorialKey) && !this.currentPanel) {
                this.showPanel('buildTutorial');
            }
        }, 500);
    }

    /**
     * Update multiplayer panel with submode-specific info
     * @param {Object} settings - { subMode, timerDuration, targetScore }
     */
    _updateMPSubModeInfo(settings) {
        const panel = this.panels.altitudeMP;
        if (!panel) return;

        const subModeSection = panel.querySelector('.instruction-submode');
        const modeNameEl = panel.querySelector('.mp-mode-name');
        const subModeDescEl = panel.querySelector('.mp-submode-desc');

        if (!subModeSection) return;

        const subMode = settings.subMode || 'standard';
        const timerMinutes = settings.timerDuration ? Math.floor(settings.timerDuration / 60) : 3;
        const targetScore = settings.targetScore || 10000;

        // Mode name display
        const modeNames = {
            'standard': 'Standard',
            'banger': 'Bring Your Own Banger',
            'minimalist': 'Minimalist',
            'high_achiever': 'High Achiever'
        };

        if (modeNameEl) {
            modeNameEl.textContent = modeNames[subMode] || 'Standard';
        }

        // Submode-specific descriptions
        const descriptions = {
            'standard': `Build and fly an apparatus to achieve the best score in ${timerMinutes} minute${timerMinutes !== 1 ? 's' : ''}!`,
            'banger': 'Load premade vessels (freestyle) and battle it out for the highest score!',
            'minimalist': 'How high can you reach with just one of each part to build with?',
            'high_achiever': `Be the first to reach ${targetScore.toLocaleString()} score!`
        };

        if (subModeDescEl) {
            subModeDescEl.textContent = descriptions[subMode] || descriptions['standard'];
        }

        subModeSection.classList.remove('hidden');
    }

    /**
     * Reset all preferences (show all instructions again)
     */
    resetPreferences() {
        this.preferences = {};
        this._savePreferences();
    }
}

// Singleton export
export const instructionManager = new InstructionManager();
