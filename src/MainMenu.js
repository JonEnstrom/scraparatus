import { instructionManager } from './managers/InstructionManager.js';

export class MainMenu {
    constructor(app) {
        this.app = app;
        this.container = document.getElementById('main-menu');
        this.envSelect = document.getElementById('menu-environment-select');
        this.checkMusic = document.getElementById('check-music');
        this.checkSfx = document.getElementById('check-sfx');
        this.btnResetTutorials = document.getElementById('btn-reset-tutorials');
        this.tutorialsStatus = document.getElementById('tutorials-status');

        this.init();
    }

    init() {
        // Bind Game Mode Buttons
        document.getElementById('btn-mode-story').addEventListener('click', () => {
            alert('Story Mode coming soon!');
        });

        document.getElementById('btn-mode-height').addEventListener('click', () => {
            this.app.startGame('height_challenge');
        });

        document.getElementById('btn-mode-sandbox').addEventListener('click', () => {
            this.app.startGame('sandbox');
        });

        document.getElementById('btn-mode-flight-training').addEventListener('click', () => {
            this.app.startGame('flight_training');
        });

        document.getElementById('btn-mode-mp-height').addEventListener('click', () => {
            // Show Multiplayer Modal
            const modal = document.getElementById('mp-menu-modal');
            modal.classList.remove('hidden');
            
            // Reset modal state
            document.getElementById('mp-selection-view').classList.remove('hidden');
            document.getElementById('mp-join-input').classList.add('hidden');
            document.getElementById('mp-host-display').classList.add('hidden');
        });

        // MP Settings UI Logic
        const modeSelect = document.getElementById('mp-game-mode');
        const modeDesc = document.getElementById('mode-description');
        const targetGroup = document.getElementById('target-score-group');
        const noTimerCheck = document.getElementById('mp-no-timer');
        const timerSlider = document.getElementById('mp-timer-slider');
        const timerDisplay = document.getElementById('mp-timer-display');

        const descriptions = {
            'standard': 'Standard rules. 3 minutes to build & fly.',
            'banger': 'Loading previous creations is enabled!',
            'minimalist': 'Players are limited to 1 of each part!',
            'high_achiever': 'Race to reach the target score first!'
        };

        if (modeSelect) {
            modeSelect.addEventListener('change', (e) => {
                const val = e.target.value;
                if (modeDesc) modeDesc.innerText = descriptions[val] || '';
                
                if (val === 'high_achiever') {
                    if (targetGroup) targetGroup.classList.remove('hidden');
                } else {
                    if (targetGroup) targetGroup.classList.add('hidden');
                }
            });
        }

        if (noTimerCheck) {
            noTimerCheck.addEventListener('change', (e) => {
                if (timerSlider) timerSlider.disabled = e.target.checked;
                if (timerDisplay) timerDisplay.parentElement.style.opacity = e.target.checked ? '0.5' : '1';
            });
        }

        if (timerSlider) {
            timerSlider.addEventListener('input', (e) => {
                if (timerDisplay) timerDisplay.innerText = e.target.value;
            });
        }

        // MP Modal Bindings
        document.getElementById('btn-mp-host').addEventListener('click', () => {
            document.getElementById('mp-selection-view').classList.add('hidden');
            document.getElementById('mp-host-display').classList.remove('hidden');
            
            // Gather Settings
            const settings = {
                subMode: modeSelect ? modeSelect.value : 'standard',
                timerDuration: noTimerCheck && noTimerCheck.checked ? 0 : (timerSlider ? parseInt(timerSlider.value) * 60 : 180),
                targetScore: (modeSelect && modeSelect.value === 'high_achiever') 
                    ? parseInt(document.getElementById('mp-target-score').value) || 10000 
                    : 0
            };

            this.app.mpClient.createRoom(settings);
        });

        document.getElementById('btn-mp-join').addEventListener('click', () => {
            document.getElementById('mp-selection-view').classList.add('hidden');
            const joinInput = document.getElementById('mp-join-input');
            joinInput.classList.remove('hidden');
            
            const roomCodeInput = document.getElementById('mp-room-code');
            roomCodeInput.value = '';
            roomCodeInput.focus();
            
            // Initial slots update
            updateSlots();
        });

        const roomCodeInput = document.getElementById('mp-room-code');
        const digitSlots = document.querySelectorAll('.digit-slot');
        const joinStatus = document.getElementById('mp-join-status');

        const updateSlots = () => {
            const val = roomCodeInput.value.toUpperCase();
            digitSlots.forEach((slot, i) => {
                const prevText = slot.innerText;
                slot.innerText = val[i] || '';
                
                if (val[i]) {
                    if (prevText !== val[i]) {
                        slot.classList.add('filled', 'pulse');
                        setTimeout(() => slot.classList.remove('pulse'), 300);
                    }
                } else {
                    slot.classList.remove('filled');
                }
                
                // Show cursor-like effect on active slot
                if (i === val.length && document.activeElement === roomCodeInput) {
                    slot.classList.add('active');
                } else {
                    slot.classList.remove('active');
                }
            });

            if (val.length === 4) {
                if (joinStatus) joinStatus.innerText = 'TRANSMITTING CODE...';
                this.app.mpClient.joinRoom(val);
            } else {
                if (joinStatus) joinStatus.innerText = '';
            }
        };

        if (roomCodeInput) {
            roomCodeInput.addEventListener('input', (e) => {
                // Only allow alphanumeric
                e.target.value = e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
                updateSlots();
            });

            roomCodeInput.addEventListener('focus', updateSlots);
            roomCodeInput.addEventListener('blur', updateSlots);
            
            // Ensure clicking the container focuses the input
            const container = document.getElementById('room-code-display');
            if (container) {
                container.addEventListener('click', () => roomCodeInput.focus());
            }
        }

        document.getElementById('btn-mp-cancel').addEventListener('click', () => {
             document.getElementById('mp-menu-modal').classList.add('hidden');
             if (this.app.mpClient) {
                 this.app.mpClient.leaveRoom();
             }
        });

        document.getElementById('btn-mode-mp-coop').addEventListener('click', () => {
            alert('Co-op Missions coming soon!');
        });

        document.getElementById('btn-mode-mp-battle').addEventListener('click', () => {
            alert('Battle Mode coming soon!');
        });

        // Bind Environment Select
        if (this.envSelect) {
            this.envSelect.value = this.app.currentEnvironmentType;
            this.envSelect.addEventListener('change', (e) => {
                this.app.switchEnvironment(e.target.value);
            });
        }

        // Bind Audio Controls
        if (this.checkMusic) {
            this.checkMusic.addEventListener('change', (e) => {
                if (this.app.audioManager) {
                    this.app.audioManager.setMusicEnabled(e.target.checked);
                }
            });
        }

        if (this.checkSfx) {
            this.checkSfx.addEventListener('change', (e) => {
                if (this.app.audioManager) {
                    this.app.audioManager.setSfxEnabled(e.target.checked);
                }
            });
        }

        // Tutorials Reset Button
        if (this.btnResetTutorials) {
            this.btnResetTutorials.addEventListener('click', () => {
                instructionManager.resetAllPreferences();
                this._updateTutorialsStatus();
                if (this.tutorialsStatus) {
                    this.tutorialsStatus.textContent = 'Tutorials re-enabled!';
                    this.tutorialsStatus.style.color = '#64ffda';
                    setTimeout(() => {
                        this._updateTutorialsStatus();
                    }, 2000);
                }
            });
        }
    }

    /**
     * Update the tutorials status text
     */
    _updateTutorialsStatus() {
        if (!this.tutorialsStatus) return;

        if (instructionManager.hasDisabledTutorials()) {
            this.tutorialsStatus.textContent = 'Some tutorials disabled';
            this.tutorialsStatus.style.color = '#8892b0';
        } else {
            this.tutorialsStatus.textContent = 'All tutorials enabled';
            this.tutorialsStatus.style.color = '#64ffda';
        }
    }

    show() {
        this.container.classList.remove('hidden');
        // Update environment select to match current
        if (this.envSelect) this.envSelect.value = this.app.currentEnvironmentType;

        // Sync Audio Checkboxes
        if (this.app.audioManager) {
            if (this.checkMusic) this.checkMusic.checked = this.app.audioManager.musicEnabled;
            if (this.checkSfx) this.checkSfx.checked = this.app.audioManager.sfxEnabled;
        }

        // Update tutorials status
        this._updateTutorialsStatus();
    }

    hide() {
        this.container.classList.add('hidden');
    }
}
