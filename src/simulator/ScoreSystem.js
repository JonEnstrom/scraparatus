import * as THREE from 'three';

export class ScoreSystem {
    constructor(simulator) {
        this.sim = simulator;
        this.scoreUI = {
            container: document.getElementById('score-display'),
            value: document.getElementById('score-value'),
            mass: document.getElementById('score-mass'),
            alt: document.getElementById('score-alt')
        };
        
        this.bestBankedScore = 0;
        this.currentRunPeakScore = 0;
        this.displayScore = 0;
        this.resetTimer = 0;
        this.hasTakenOff = false;
        this.landingTimer = 0;
    }

    reset() {
        this.bestBankedScore = 0;
        this.currentRunPeakScore = 0;
        this.displayScore = 0;
        this.hasTakenOff = false;
        
        if (this.scoreUI.value) {
            this.scoreUI.value.innerText = "0";
            this.scoreUI.value.style.color = "#00ffff";
        }
    }

    show() {
        if (this.scoreUI.container) this.scoreUI.container.classList.remove('hidden');
    }

    hide() {
        if (this.scoreUI.container) this.scoreUI.container.classList.add('hidden');
    }

    update(dt) {
        if (this.sim.isBroken) {
            this.resetTimer += dt;
            if (this.resetTimer >= 4.0) {
                this.sim.enter(); // Auto-restart
                return;
            }

            // Rollback lerp (Turn text RED)
            if (this.scoreUI.value) {
                this.scoreUI.value.style.color = '#ff4444';
                this.displayScore = THREE.MathUtils.lerp(this.displayScore, this.bestBankedScore, dt * 2.0);
                this.scoreUI.value.innerText = Math.floor(this.displayScore).toLocaleString();
            }
            return;
        }

        const lowestY = this.sim.vehicle.calculateLowestY();
        const altitude = Math.max(0, lowestY);
        let currentScore = 0;
        
        if (!this.sim.isBroken && !this.sim.effects.voidFallTimer > 0 && this.sim.graceTimer <= 0) {
            currentScore = Math.floor(this.sim.vehicle.takeoffMass * altitude);
            
            if (altitude > 2.0) {
                this.hasTakenOff = true;
            }

            // Landing detection
            if (this.hasTakenOff && altitude < 0.5) {
                this.landingTimer += dt;
                if (this.landingTimer >= 1.0) {
                    // SAFE LANDING
                    if (this.currentRunPeakScore > this.bestBankedScore) {
                        this.bestBankedScore = this.currentRunPeakScore;
                        this.sim.app.audioManager.playLandSuccess(this.bestBankedScore);
                        console.log('Score Banked via Landing:', this.bestBankedScore);
                        
                        this.scoreUI.value.classList.remove('score-banked');
                        void this.scoreUI.value.offsetWidth; 
                        this.scoreUI.value.classList.add('score-banked');
                    }
                    this.hasTakenOff = false; 
                    this.landingTimer = 0;
                }
            } else {
                this.landingTimer = 0;
            }
        }

        if (currentScore > this.currentRunPeakScore) {
            this.currentRunPeakScore = currentScore;
        }
        
        // Multiplayer Broadcast
        if (this.sim.app.gameMode === 'height_challenge_mp' && this.sim.app.mpClient) {
            const reportScore = Math.max(this.bestBankedScore, this.currentRunPeakScore);
            this.sim.app.mpClient.sendScoreUpdate(reportScore, this.bestBankedScore);
            
            const localBestEl = document.getElementById('score-local-best');
            if (localBestEl) {
                localBestEl.innerText = Math.floor(this.bestBankedScore).toLocaleString();
            }
        }

        // Display Logic
        const targetDisplay = Math.max(this.bestBankedScore, this.currentRunPeakScore);
        const diff = targetDisplay - this.displayScore;
        const lerpSpeed = 2.0 + Math.min(diff * 0.01, 8.0);
        this.displayScore = THREE.MathUtils.lerp(this.displayScore, targetDisplay, dt * lerpSpeed);
        
        const rate = diff / dt; 
        
        if (this.scoreUI.value) {
            if (rate > 100) {
                this.scoreUI.value.classList.add('score-pulse');
                this.scoreUI.value.style.color = '#fff';
                this.scoreUI.value.style.textShadow = '0 0 15px rgba(100, 255, 218, 0.8)';
            } else if (rate > 10) {
                this.scoreUI.value.classList.remove('score-pulse');
                this.scoreUI.value.style.color = '#aaffdd';
                this.scoreUI.value.style.textShadow = '0 0 8px rgba(100, 255, 218, 0.4)';
            } else {
                this.scoreUI.value.classList.remove('score-pulse');
                this.scoreUI.value.style.color = '#64ffda';
                this.scoreUI.value.style.textShadow = 'none';
            }
            
            this.scoreUI.value.innerText = Math.floor(this.displayScore).toLocaleString();
            this.scoreUI.mass.innerText = this.sim.vehicle.currentMass.toFixed(0);
            this.scoreUI.alt.innerText = altitude.toFixed(1);
        }
    }
}
