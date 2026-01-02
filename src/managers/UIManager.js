import { eventBus } from '../core/EventBus.js';
import { Events } from '../core/Events.js';

/**
 * UIManager - Centralized DOM manipulation and UI state management
 *
 * Responsibilities:
 *   - Cache and manage all DOM element references
 *   - Handle UI visibility based on game mode/view mode
 *   - Update score, timer, and HUD displays
 *   - Manage modals and notifications
 *   - Listen to events and update UI accordingly
 *
 * This removes all document.getElementById() calls from other classes.
 */
export class UIManager {
    constructor() {
        // Cached DOM elements
        this.elements = {};

        // Modal state
        this.openModals = new Set();

        // Notification queue
        this.notifications = [];

        this._cacheElements();
        this._setupEventListeners();
    }

    /**
     * Cache all DOM element references
     */
    _cacheElements() {
        this.elements = {
            // Main Containers
            canvasContainer: document.getElementById('canvas-container'),
            loadScreen: document.getElementById('load-screen'),
            startPrompt: document.getElementById('start-prompt'),
            loaderContainer: document.querySelector('.loader-container'),

            // Mode Selector & Main Menu
            mainMenu: document.getElementById('main-menu'),
            modeSelector: document.getElementById('mode-selector'),
            environmentPanel: document.getElementById('environment-panel'),
            btnEditor: document.getElementById('btn-editor'),
            btnBuilder: document.getElementById('btn-builder'),
            btnSimulate: document.getElementById('btn-simulate'),

            // Control Panels
            editorControls: document.getElementById('editor-controls'),
            builderControls: document.getElementById('builder-controls'),
            simulateControls: document.getElementById('simulate-controls'),
            globalControls: document.getElementById('global-controls'),

            // Palette & Part Preview
            palettePanel: document.getElementById('palette-panel'),
            partPalette: document.getElementById('part-palette'),
            partPreviewPanel: document.getElementById('part-preview-panel'),
            previewImage: document.getElementById('preview-image'),
            previewTitle: document.getElementById('preview-title'),
            previewDescription: document.getElementById('preview-description'),
            previewStats: document.getElementById('preview-stats'),

            // Action Buttons
            btnActionMain: document.getElementById('btn-action-main'),
            btnQuitToMenuGlobal: document.getElementById('btn-quit-to-menu-global'),
            btnResetBuild: document.getElementById('btn-reset-build'),
            btnResetSim: document.getElementById('btn-reset-sim'),
            btnEnterGame: document.getElementById('btn-enter-game'),
            btnSaveBuild: document.getElementById('btn-save-build'),
            btnLoadBuild: document.getElementById('btn-load-build'),

            // Score Display
            scoreDisplay: document.getElementById('score-display'),
            scoreModeTitle: document.getElementById('score-mode-title'),
            scoreValue: document.getElementById('score-value'),
            scoreMass: document.getElementById('score-mass'),
            scoreAlt: document.getElementById('score-alt'),

            // Multiplayer Scoreboard
            mpScoreboard: document.getElementById('mp-scoreboard'),
            mpTimer: document.getElementById('mp-timer'),
            scoreLocalBest: document.getElementById('score-local-best'),
            scoreRemoteBest: document.getElementById('score-remote-best'),

            // Modals
            mpMenuModal: document.getElementById('mp-menu-modal'),
            mpGameOverModal: document.getElementById('mp-game-over-modal'),
            confirmResetModal: document.getElementById('confirm-reset-modal'),
            saveloadModal: document.getElementById('saveload-modal'),
            modalOverlay: document.getElementById('modal-overlay'),

            // Modal Content
            finalLocalScore: document.getElementById('final-local-score'),
            finalRemoteScore: document.getElementById('final-remote-score'),
            mpResultMessage: document.getElementById('mp-result-message'),
            displayRoomCode: document.getElementById('display-room-code'),

            // Modal Buttons
            btnConfirmReset: document.getElementById('btn-confirm-reset'),
            btnCancelReset: document.getElementById('btn-cancel-reset'),
            btnMpMenu: document.getElementById('btn-mp-menu'),
            btnMpClose: document.getElementById('btn-mp-close'),

            // Notifications
            notificationArea: document.getElementById('notification-area'),

            // Settings
            bottomLeftSettings: document.getElementById('bottom-left-settings'),
            environmentSelect: document.getElementById('environment-select'),

            // Remote Render Toggle (created dynamically)
            btnRemoteRenderToggle: null
        };
    }

    /**
     * Setup event listeners
     */
    _setupEventListeners() {
        // Game Mode Events
        eventBus.on(Events.GAME_MODE_DID_ENTER, ({ mode }) => {
            this._updateUIForGameMode(mode);
        });

        // View Mode Events
        eventBus.on(Events.VIEW_MODE_DID_ENTER, (data) => {
            this._updateUIForViewMode(data.viewMode, data);
        });

        // Score Events
        eventBus.on(Events.SCORE_UPDATED, (data) => {
            this.updateScoreDisplay(data);
        });

        eventBus.on(Events.SCORE_BANKED, (data) => {
            this.updateBankedScore(data);
        });

        // Timer Events
        eventBus.on(Events.TIMER_TICK, (data) => {
            this.updateTimerDisplay(data);
        });

        // Multiplayer Events
        eventBus.on(Events.MP_SCORE_UPDATE, (data) => {
            this.updateMultiplayerScoreboard(data);
        });

        eventBus.on(Events.MP_MATCH_ENDED, (data) => {
            this.showGameOverModal(data);
        });

        // UI Events
        eventBus.on(Events.UI_NOTIFICATION, ({ text, duration }) => {
            this.showNotification(text, duration);
        });

        eventBus.on(Events.UI_MODAL_OPEN, ({ modalId, data }) => {
            this.openModal(modalId, data);
        });

        eventBus.on(Events.UI_MODAL_CLOSE, ({ modalId }) => {
            this.closeModal(modalId);
        });

        eventBus.on(Events.UI_PANEL_SHOW, ({ panelId }) => {
            this.showPanel(panelId);
        });

        eventBus.on(Events.UI_PANEL_HIDE, ({ panelId }) => {
            this.hidePanel(panelId);
        });
    }

    /**
     * Get a cached DOM element
     * @param {string} key - Element key
     * @returns {HTMLElement|null}
     */
    getElement(key) {
        return this.elements[key] || null;
    }

    /**
     * Set a dynamically created element
     * @param {string} key - Element key
     * @param {HTMLElement} element - The element
     */
    setElement(key, element) {
        this.elements[key] = element;
    }

    // ============================================
    // Visibility Helpers
    // ============================================

    /**
     * Show an element
     * @param {HTMLElement|string} elementOrKey
     */
    show(elementOrKey) {
        const el = typeof elementOrKey === 'string' ? this.elements[elementOrKey] : elementOrKey;
        if (el) el.classList.remove('hidden');
    }

    /**
     * Hide an element
     * @param {HTMLElement|string} elementOrKey
     */
    hide(elementOrKey) {
        const el = typeof elementOrKey === 'string' ? this.elements[elementOrKey] : elementOrKey;
        if (el) el.classList.add('hidden');
    }

    /**
     * Toggle element visibility
     * @param {HTMLElement|string} elementOrKey
     * @param {boolean} visible
     */
    setVisible(elementOrKey, visible) {
        if (visible) {
            this.show(elementOrKey);
        } else {
            this.hide(elementOrKey);
        }
    }

    /**
     * Show a panel by ID
     * @param {string} panelId
     */
    showPanel(panelId) {
        const el = this.elements[panelId] || document.getElementById(panelId);
        if (el) el.classList.remove('hidden');
    }

    /**
     * Hide a panel by ID
     * @param {string} panelId
     */
    hidePanel(panelId) {
        const el = this.elements[panelId] || document.getElementById(panelId);
        if (el) el.classList.add('hidden');
    }

    /**
     * Hide all control panels
     */
    hideAllPanels() {
        this.hide('mainMenu');
        this.hide('modeSelector');
        this.hide('environmentPanel');
        this.hide('editorControls');
        this.hide('builderControls');
        this.hide('simulateControls');
        this.hide('palettePanel');
        this.hide('scoreDisplay');
        this.hide('mpScoreboard');

        // Hide preview panel
        if (this.elements.partPreviewPanel) {
            this.elements.partPreviewPanel.classList.add('preview-hidden');
        }
    }

    // ============================================
    // Mode-Based UI Updates
    // ============================================

    /**
     * Update UI based on game mode configuration
     * @param {string} modeId
     */
    _updateUIForGameMode(modeId) {
        // Update score display title based on game mode
        if (this.elements.scoreModeTitle) {
            const titles = {
                'sandbox': 'Sandbox Mode',
                'height_challenge': 'Altitude Challenge',
                'height_challenge_mp': 'Multiplayer Altitude Challenge'
            };
            this.elements.scoreModeTitle.textContent = titles[modeId] || 'Altitude Challenge';
        }
    }

    /**
     * Update UI based on view mode (editor/builder/simulate/menu)
     * @param {string} viewMode
     * @param {Object} uiConfig - From GameMode.getUIConfig()
     */
    _updateUIForViewMode(viewMode, uiConfig = {}) {
        this.hideAllPanels();

        // Load screen handling
        if (viewMode === 'menu') {
            this.show('loadScreen');
            this.elements.loadScreen?.classList.add('menu-active');
            this.show('bottomLeftSettings');
            this.hide('globalControls');
        } else {
            this.hide('loadScreen');
            this.hide('bottomLeftSettings');
            this.show('globalControls');
        }

        // View-specific panels
        switch (viewMode) {
            case 'menu':
                this.show('mainMenu');
                break;

            case 'editor':
                this.setVisible('modeSelector', uiConfig.showModeSelector ?? true);
                this.setVisible('environmentPanel', uiConfig.showModeSelector ?? true);
                this.show('editorControls');
                this.show('palettePanel');
                break;

            case 'builder':
                this.setVisible('modeSelector', uiConfig.showModeSelector ?? true);
                this.setVisible('environmentPanel', uiConfig.showModeSelector ?? true);
                this.show('builderControls');
                this.show('palettePanel');
                this.setVisible('scoreDisplay', uiConfig.showScoreDisplay ?? false);
                this.setVisible('mpScoreboard', uiConfig.showMultiplayerScoreboard ?? false);

                // Action button
                if (uiConfig.showActionButton) {
                    this.show('btnActionMain');
                    if (this.elements.btnActionMain) {
                        this.elements.btnActionMain.innerText = uiConfig.actionButtonLabel || 'LAUNCH';
                    }
                }

                // Show/hide reset buttons
                this.show('btnResetBuild');
                this.hide('btnResetSim');
                break;

            case 'simulate':
                this.setVisible('modeSelector', uiConfig.showModeSelector ?? true);
                this.setVisible('environmentPanel', uiConfig.showModeSelector ?? true);
                this.show('simulateControls');
                this.setVisible('scoreDisplay', uiConfig.showScoreDisplay ?? false);
                this.setVisible('mpScoreboard', uiConfig.showMultiplayerScoreboard ?? false);

                // Action button
                if (uiConfig.showActionButton) {
                    this.show('btnActionMain');
                    if (this.elements.btnActionMain) {
                        this.elements.btnActionMain.innerText = 'EDIT BUILD';
                    }
                }

                // Show/hide reset buttons
                this.hide('btnResetBuild');
                this.show('btnResetSim');
                break;
        }

        // Update mode button highlights
        this._updateModeButtonHighlight(viewMode);
    }

    /**
     * Update mode button active state
     * @param {string} activeMode
     */
    _updateModeButtonHighlight(activeMode) {
        const buttons = {
            editor: this.elements.btnEditor,
            builder: this.elements.btnBuilder,
            simulate: this.elements.btnSimulate
        };

        Object.entries(buttons).forEach(([mode, btn]) => {
            if (btn) {
                btn.classList.toggle('active', mode === activeMode);
            }
        });
    }

    // ============================================
    // Score & Timer Display
    // ============================================

    /**
     * Update score display
     * @param {Object} data - { current, peak, banked, altitude, mass, display }
     */
    updateScoreDisplay(data) {
        if (this.elements.scoreValue) {
            const displayValue = data.display ?? data.current ?? 0;
            this.elements.scoreValue.innerText = Math.floor(displayValue).toLocaleString();
        }

        if (this.elements.scoreMass && data.mass !== undefined) {
            this.elements.scoreMass.innerText = data.mass.toFixed(0);
        }

        if (this.elements.scoreAlt && data.altitude !== undefined) {
            this.elements.scoreAlt.innerText = data.altitude.toFixed(1);
        }
    }

    /**
     * Update banked score display
     * @param {Object} data - { score }
     */
    updateBankedScore(data) {
        if (this.elements.scoreLocalBest) {
            this.elements.scoreLocalBest.innerText = Math.floor(data.score).toLocaleString();
        }
    }

    /**
     * Update timer display
     * @param {Object} data - { remaining, isWarning }
     */
    updateTimerDisplay(data) {
        if (!this.elements.mpTimer) return;

        if (data.remaining === Infinity) {
            this.elements.mpTimer.innerText = 'NO LIMIT';
            this.elements.mpTimer.style.color = '#64ffda';
        } else {
            const minutes = Math.floor(data.remaining / 60);
            const seconds = Math.floor(data.remaining % 60);
            this.elements.mpTimer.innerText =
                `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

            if (data.remaining < 10) {
                this.elements.mpTimer.style.color = '#ff0000';
            } else if (data.isWarning || data.remaining < 30) {
                this.elements.mpTimer.style.color = '#ffaa00';
            } else {
                this.elements.mpTimer.style.color = '#ff00ff';
            }
        }
    }

    /**
     * Update multiplayer scoreboard
     * @param {Object} data - { localScore, remoteScore }
     */
    updateMultiplayerScoreboard(data) {
        if (this.elements.scoreRemoteBest && data.remoteScore !== undefined) {
            this.elements.scoreRemoteBest.innerText = Math.floor(data.remoteScore).toLocaleString();
        }

        if (this.elements.scoreLocalBest && data.localScore !== undefined) {
            this.elements.scoreLocalBest.innerText = Math.floor(data.localScore).toLocaleString();
        }
    }

    // ============================================
    // Notifications
    // ============================================

    /**
     * Show a notification
     * @param {string} text - Notification text
     * @param {number} duration - Duration in ms (default 3000)
     */
    showNotification(text, duration = 3000) {
        const area = this.elements.notificationArea;
        if (!area) return;

        const notif = document.createElement('div');
        notif.className = 'panel';
        notif.style.cssText = `
            padding: 10px 15px;
            border-left: 4px solid #64ffda;
            animation: fadeIn 0.3s ease-out;
            margin-bottom: 8px;
        `;
        notif.innerText = text;

        area.appendChild(notif);

        setTimeout(() => {
            notif.style.opacity = '0';
            notif.style.transition = 'opacity 0.3s';
            setTimeout(() => notif.remove(), 300);
        }, duration);
    }

    // ============================================
    // Modals
    // ============================================

    /**
     * Open a modal
     * @param {string} modalId - Modal element ID or key
     * @param {Object} data - Optional data to populate modal
     */
    openModal(modalId, data = {}) {
        const modal = this.elements[modalId] || document.getElementById(modalId);
        if (modal) {
            modal.classList.remove('hidden');
            this.openModals.add(modalId);

            // Show overlay if it exists
            if (this.elements.modalOverlay) {
                this.elements.modalOverlay.classList.remove('hidden');
            }
        }
    }

    /**
     * Close a modal
     * @param {string} modalId - Modal element ID or key
     */
    closeModal(modalId) {
        const modal = this.elements[modalId] || document.getElementById(modalId);
        if (modal) {
            modal.classList.add('hidden');
            this.openModals.delete(modalId);

            // Hide overlay if no modals are open
            if (this.openModals.size === 0 && this.elements.modalOverlay) {
                this.elements.modalOverlay.classList.add('hidden');
            }
        }
    }

    /**
     * Close all open modals
     */
    closeAllModals() {
        this.openModals.forEach(modalId => this.closeModal(modalId));
    }

    /**
     * Show game over modal with results
     * @param {Object} data - { localScore, remoteScore, result }
     */
    showGameOverModal(data) {
        if (this.elements.finalLocalScore) {
            this.elements.finalLocalScore.innerText = Math.floor(data.localScore || 0);
        }

        if (this.elements.finalRemoteScore) {
            this.elements.finalRemoteScore.innerText = Math.floor(data.remoteScore || 0);
        }

        if (this.elements.mpResultMessage) {
            let result = data.result || 'DRAW';
            let color = '#ffffff';

            if (result === 'victory' || result === 'VICTORY') {
                result = 'VICTORY';
                color = '#64ffda';
            } else if (result === 'defeat' || result === 'DEFEAT') {
                result = 'DEFEAT';
                color = '#ff5555';
            } else {
                result = 'DRAW';
            }

            this.elements.mpResultMessage.innerText = result;
            this.elements.mpResultMessage.style.color = color;
        }

        this.openModal('mpGameOverModal');
    }

    /**
     * Show room code in multiplayer modal
     * @param {string} code
     */
    showRoomCode(code) {
        if (this.elements.displayRoomCode) {
            this.elements.displayRoomCode.innerText = code;
        }
    }

    // ============================================
    // Part Preview
    // ============================================

    /**
     * Update part preview panel
     * @param {Object} data - { name, thumbUrl, displayName, description, stats }
     */
    updatePartPreview(data) {
        if (this.elements.partPreviewPanel) {
            this.elements.partPreviewPanel.classList.remove('preview-hidden');
        }

        if (this.elements.previewImage && data.thumbUrl) {
            this.elements.previewImage.src = data.thumbUrl;
        }

        if (this.elements.previewTitle) {
            this.elements.previewTitle.innerText = data.displayName || data.name || '';
        }

        if (this.elements.previewDescription) {
            this.elements.previewDescription.innerText = data.description || '';
        }

        if (this.elements.previewStats && data.stats) {
            this.elements.previewStats.innerHTML = data.stats;
        }
    }

    /**
     * Hide part preview panel
     */
    hidePartPreview() {
        if (this.elements.partPreviewPanel) {
            this.elements.partPreviewPanel.classList.add('preview-hidden');
        }
    }

    // ============================================
    // Save/Load Buttons
    // ============================================

    /**
     * Update save/load button visibility based on mode config
     * @param {boolean} allowSaveLoad
     */
    updateSaveLoadButtons(allowSaveLoad) {
        this.setVisible('btnSaveBuild', allowSaveLoad);
        this.setVisible('btnLoadBuild', allowSaveLoad);
    }

    // ============================================
    // Loading Screen
    // ============================================

    /**
     * Transition loading screen to ready state
     */
    showStartPrompt() {
        if (this.elements.loadScreen) {
            this.elements.loadScreen.classList.add('loading-active');
        }

        if (this.elements.loaderContainer) {
            this.elements.loaderContainer.classList.add('hidden');
        }

        if (this.elements.startPrompt) {
            this.elements.startPrompt.classList.remove('hidden');
        }
    }

    /**
     * Transition from loading to menu
     */
    transitionToMenu() {
        if (this.elements.loadScreen) {
            this.elements.loadScreen.classList.remove('loading-active');
            this.elements.loadScreen.classList.add('menu-active');
        }
    }

    // ============================================
    // Remote Render Toggle
    // ============================================

    /**
     * Create remote render toggle button
     * @param {Function} onToggle - Callback with new mode
     * @returns {HTMLButtonElement}
     */
    createRemoteRenderToggle(onToggle) {
        const btn = document.createElement('button');
        btn.id = 'btn-remote-render-toggle';
        btn.innerText = 'View: FULL';
        btn.style.cssText = `
            position: absolute;
            bottom: 20px;
            left: 10px;
            z-index: 1000;
            background: rgba(0, 0, 0, 0.5);
            color: #fff;
            border: 1px solid #00ffff;
            padding: 5px 10px;
            cursor: pointer;
            font-family: monospace;
        `;
        btn.classList.add('hidden');

        const modes = ['wireframe', 'full', 'hologram'];
        let currentIndex = 1; // Start at 'full'

        btn.onclick = () => {
            currentIndex = (currentIndex + 1) % modes.length;
            const newMode = modes[currentIndex];
            btn.innerText = `View: ${newMode.toUpperCase()}`;
            if (onToggle) onToggle(newMode);
        };

        document.body.appendChild(btn);
        this.elements.btnRemoteRenderToggle = btn;

        return btn;
    }

    /**
     * Show/hide remote render toggle
     * @param {boolean} visible
     */
    setRemoteRenderToggleVisible(visible) {
        this.setVisible('btnRemoteRenderToggle', visible);
    }
}

// Singleton instance
export const uiManager = new UIManager();
