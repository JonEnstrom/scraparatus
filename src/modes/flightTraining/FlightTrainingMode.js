import * as THREE from 'three';
import { GameMode } from '../GameMode.js';
import { eventBus } from '../../core/EventBus.js';
import { Events } from '../../core/Events.js';
import { FlightTrainingDevTools } from './FlightTrainingDevTools.js';
import { GoalZoneMaterial } from './GoalZoneMaterial.js';

export class FlightTrainingMode extends GameMode {
    constructor() {
        super({
            id: 'flight_training',
            name: 'Flight Training',
            description: 'Master piloting with pre-built vehicles.',
            features: {
                scoring: false,
                timer: true,
                multiplayer: false,
                saveLoad: false,
                partEditor: false,
                fuelEnabled: true,
                gravityEnabled: true
            }
        });

        this.levels = { rounds: [] };
        this.currentRoundIndex = 0;
        this.goalMesh = null;
        this.devTools = null;
        this.isDevMode = false;
        
        // Game State
        this.state = 'LOADING'; // LOADING, INTRO, CINEMATIC, PLAYING, CRASHED, COMPLETE
        this.cinematicPhase = 0;
        this.cinematicTimer = 0;
        this.cinematicStartPos = new THREE.Vector3();
        this.cinematicStartQuat = new THREE.Quaternion();
        this.cinematicTargetPos = new THREE.Vector3();
        this.cinematicTargetQuat = new THREE.Quaternion();
        this.cinematicStartAngle = 0;
        this.cinematicStartHeight = 0;
        this.cinematicStartRadius = 0;
        this.cinematicControlPoints = [];

        // Win condition state
        this.timeInZone = 0;
        this.requiredTimeInZone = 2.0;
        this.resetTimer = 0;

        // Flag to track if current phase has been initialized
        this.cinematicPhaseInitialized = false;
    }

    async onEnter(previousMode, context = {}) {
        await super.onEnter(previousMode, context);
        console.log('[FlightTraining] Entering Flight Training Mode');

        this.devTools = new FlightTrainingDevTools(this);

        try {
            const apiBase = `http://${window.location.hostname}:3002`;
            const res = await fetch(`${apiBase}/api/flight-training/levels`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            this.levels = await res.json();
            console.log('[FlightTraining] Loaded', this.levels.rounds.length, 'rounds');
        } catch (e) {
            console.error('[FlightTraining] Failed to load levels:', e);
            this.levels = { rounds: [] };
        }

        if (!this.isActive) return;

        this.createUI();
        await this.loadRound(0);
    }

    async onExit(nextMode) {
        await super.onExit(nextMode);
        this.cleanupRound();
        if (this.devTools) {
            this.devTools.dispose();
        }
        this.removeUI();
        
        // Reset Environment Floor Effect
        if (window.app && window.app.environment && window.app.environment.setGoal) {
            window.app.environment.setGoal(null, -1.0);
        }

        // Ensure simulator is unpaused
        if (window.app && window.app.simulator) {
            window.app.simulator.isPaused = false;
        }
    }

    createUI() {
        if (!this.isActive) return;
        this.uiContainer = document.createElement('div');
        this.uiContainer.style.position = 'absolute';
        this.uiContainer.style.bottom = '10px';
        this.uiContainer.style.right = '10px';
        this.uiContainer.style.pointerEvents = 'auto';
        this.uiContainer.style.zIndex = '1000';

        const devBtn = document.createElement('button');
        devBtn.textContent = 'Dev Tools';
        devBtn.className = 'btn';
        devBtn.style.padding = '5px 10px';
        devBtn.style.background = '#333';
        devBtn.style.color = '#fff';
        devBtn.onclick = () => {
            this.isDevMode = !this.isDevMode;
            if (this.isDevMode) {
                this.devTools.show();
                // Ensure paused in dev mode
                if (window.app.simulator) window.app.simulator.isPaused = true;
            } else {
                this.devTools.hide();
                // Only unpause if we are in PLAYING state
                if (window.app.simulator && this.state === 'PLAYING') {
                    window.app.simulator.isPaused = false;
                }
            }
        };
        this.uiContainer.appendChild(devBtn);

        this.topCenterUI = document.createElement('div');
        this.topCenterUI.style.position = 'fixed';
        this.topCenterUI.style.top = '20px';
        this.topCenterUI.style.left = '50%';
        this.topCenterUI.style.transform = 'translateX(-50%)';
        this.topCenterUI.style.pointerEvents = 'auto';
        this.topCenterUI.style.zIndex = '1000';

        // Restart Round Button
        const restartBtn = document.createElement('button');
        restartBtn.textContent = 'Restart Round';
        restartBtn.className = 'btn';
        restartBtn.style.padding = '10px 20px';
        restartBtn.style.fontSize = '16px';
        restartBtn.style.fontWeight = 'bold';
        restartBtn.style.background = 'rgba(0, 119, 255, 0.8)';
        restartBtn.style.color = '#fff';
        restartBtn.style.border = '2px solid rgba(255, 255, 255, 0.4)';
        restartBtn.style.borderRadius = '8px';
        restartBtn.style.cursor = 'pointer';
        restartBtn.style.boxShadow = '0 4px 15px rgba(0, 0, 0, 0.3)';
        restartBtn.style.transition = 'all 0.2s ease';
        restartBtn.style.textTransform = 'uppercase';
        restartBtn.style.letterSpacing = '1px';

        restartBtn.onmouseover = () => {
            restartBtn.style.background = 'rgba(0, 140, 255, 1)';
            restartBtn.style.transform = 'scale(1.05)';
            restartBtn.style.boxShadow = '0 6px 20px rgba(0, 119, 255, 0.4)';
        };
        restartBtn.onmouseout = () => {
            restartBtn.style.background = 'rgba(0, 119, 255, 0.8)';
            restartBtn.style.transform = 'scale(1)';
            restartBtn.style.boxShadow = '0 4px 15px rgba(0, 0, 0, 0.3)';
        };

        restartBtn.onclick = () => {
            if (this.currentRoundIndex >= 0) {
                console.log('[FlightTraining] Restarting Round (Quick Intro)...');
                this.loadRound(this.currentRoundIndex, true);
            }
        };
        this.topCenterUI.appendChild(restartBtn);

        document.body.appendChild(this.uiContainer);
        document.body.appendChild(this.topCenterUI);

        // Create centered instruction message element
        this.instructionElement = document.createElement('div');
        this.instructionElement.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            font-size: 48px;
            font-weight: bold;
            color: #fff;
            text-shadow: 0 0 20px rgba(0,255,255,0.8), 0 0 40px rgba(0,255,255,0.4), 2px 2px 4px rgba(0,0,0,0.8);
            text-align: center;
            pointer-events: none;
            z-index: 2000;
            opacity: 0;
            transition: opacity 0.3s ease-out;
            font-family: 'Arial Black', Arial, sans-serif;
            letter-spacing: 2px;
        `;
        document.body.appendChild(this.instructionElement);
    }

    showInstruction(message, duration = 3000) {
        if (!this.instructionElement) return;

        // Support line breaks with \n
        this.instructionElement.innerHTML = message.replace(/\n/g, '<br>');
        this.instructionElement.style.opacity = '1';
        this.instructionElement.style.transform = 'translate(-50%, -50%) scale(1)';

        // Animate in with a slight scale effect
        this.instructionElement.style.transition = 'none';
        this.instructionElement.style.transform = 'translate(-50%, -50%) scale(0.5)';
        this.instructionElement.style.opacity = '0';

        requestAnimationFrame(() => {
            this.instructionElement.style.transition = 'opacity 0.3s ease-out, transform 0.3s ease-out';
            this.instructionElement.style.transform = 'translate(-50%, -50%) scale(1)';
            this.instructionElement.style.opacity = '1';
        });

        // Clear any existing timeout
        if (this.instructionTimeout) {
            clearTimeout(this.instructionTimeout);
        }

        // Fade out after duration
        this.instructionTimeout = setTimeout(() => {
            this.instructionElement.style.opacity = '0';
            this.instructionElement.style.transform = 'translate(-50%, -50%) scale(1.1)';
        }, duration);
    }

    removeUI() {
        if (this.uiContainer && this.uiContainer.parentNode) {
            this.uiContainer.parentNode.removeChild(this.uiContainer);
        }
        if (this.topCenterUI && this.topCenterUI.parentNode) {
            this.topCenterUI.parentNode.removeChild(this.topCenterUI);
        }
        if (this.instructionElement && this.instructionElement.parentNode) {
            this.instructionElement.parentNode.removeChild(this.instructionElement);
        }
        if (this.instructionTimeout) {
            clearTimeout(this.instructionTimeout);
        }
    }

    async loadRound(index, skipCinematic = false) {
        if (index < 0 || index >= this.levels.rounds.length) {
            if (this.levels.rounds.length === 0) {
                console.log('[FlightTraining] No rounds defined, entering dev mode');
                this.isDevMode = true;
                this.devTools.show();
                return;
            }
            return;
        }

        this.currentRoundIndex = index;
        const round = this.levels.rounds[index];
        console.log('[FlightTraining] Loading round:', round.name);
        this.cleanupRound();

        this.state = 'LOADING';

        // 1. Load Build
        if (round.buildId) {
            await this.loadBuild(round.buildId);
        }

        if (!this.isActive) return;

        // 2. Setup Goal
        this.createGoalArea(round.goal);

        // 3. Reset State
        this.timeInZone = 0;
        this.resetTimer = 0;

        // 4. Start Intro Sequence
        if (skipCinematic) {
            this.startQuickIntro();
        } else {
            this.startCinematic(round);
        }
    }

    startQuickIntro() {
        if (!this.isActive) return;
        this.state = 'INTRO';
        this.cinematicPhase = 2; // Jump to return-to-start phase
        this.cinematicTimer = 0;
        this.cinematicPhaseInitialized = false;

        // Pause Simulator physics during cinematic
        if (window.app.simulator) {
            window.app.simulator.isPaused = true;
        }
        if (window.app.controls) {
            window.app.controls.enabled = false;
        }
    }

    async loadBuild(buildId) {
        if (window.app && window.app.builder) {
            await window.app.builder.loadBuild(buildId);
            // Switch to simulate mode for the cinematic
            // Use force: true to ensure simulator re-initializes even if already in simulate mode
            eventBus.emit(Events.VIEW_MODE_CHANGE_REQUEST, { viewMode: 'simulate', force: true });
            // Wait a frame for simulator to initialize
            await new Promise(resolve => requestAnimationFrame(resolve));
        }
    }

    createGoalArea(goalConfig) {
        if (!this.isActive) return;
        
        // Ensure any previous goal mesh is removed before creating a new one
        this.cleanupGoalMesh();

        if (!goalConfig) goalConfig = { position: {x:0, y:50, z:0}, size: {x:20, y:20, z:20} };

        // Use high res sphere for vertex displacement
        // Radius 0.5 means Diameter 1.0, so scale corresponds to diameter
        const geometry = new THREE.SphereGeometry(0.5, 64, 64);
        
        let depthTexture = null;
        let cameraNear = 0.1;
        let cameraFar = 1000.0;
        
        if (window.app) {
             if (window.app.postProcessor && window.app.postProcessor.getDepthTexture) {
                 depthTexture = window.app.postProcessor.getDepthTexture();
             }
             if (window.app.camera) {
                 cameraNear = window.app.camera.near;
                 cameraFar = window.app.camera.far;
             }
        }

        // Use custom GoalZoneMaterial
        const material = new GoalZoneMaterial({ 
            color: 0x00ff00
        });
        
        // Update uniforms immediately
        if (depthTexture) material.uniforms.tDepth.value = depthTexture;
        material.uniforms.cameraNear.value = cameraNear;
        material.uniforms.cameraFar.value = cameraFar;
        material.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
        
        this.goalMesh = new THREE.Mesh(geometry, material);
        this.goalMesh.position.set(goalConfig.position.x, goalConfig.position.y, goalConfig.position.z);
        
        // Enforce uniform scale for sphere based on max dimension
        const maxDim = Math.max(goalConfig.size.x, goalConfig.size.y, goalConfig.size.z);
        this.goalMesh.scale.set(maxDim, maxDim, maxDim);

        // Put on Layer 1 for separate rendering (Soft Depth Pass)
        this.goalMesh.layers.set(1);

        if (window.app && window.app.scene) {
            window.app.scene.add(this.goalMesh);
        }
    }

    cleanupGoalMesh() {
        if (this.goalMesh && window.app && window.app.scene) {
            window.app.scene.remove(this.goalMesh);
            if (this.goalMesh.geometry) this.goalMesh.geometry.dispose();
            if (this.goalMesh.material) this.goalMesh.material.dispose();
            this.goalMesh = null;
        }
    }

    cleanupRound() {
        this.cleanupGoalMesh();

        // Clear existing builds from both builder and simulator
        if (window.app) {
            if (window.app.builder) {
                window.app.builder.clearBuild();
            }
            if (window.app.simulator) {
                // If simulator exists, we should ensure it's clean
                // simulator.exit() or enter() usually handles this, 
                // but let's be explicit if we're between rounds
                if (window.app.simulator.shipRoot) {
                    window.app.scene.remove(window.app.simulator.shipRoot);
                    window.app.simulator.shipRoot = null;
                }
                window.app.simulator.cleanupPhysics();
                window.app.simulator.cleanupDebris();
            }
        }
    }

    startCinematic(round) {
        this.state = 'INTRO';
        this.cinematicPhase = 0;
        this.cinematicTimer = 0;
        this.cinematicPhaseInitialized = false;

        // Pause Simulator physics during cinematic
        if (window.app.simulator) {
            window.app.simulator.isPaused = true;
        }
        if (window.app.controls) {
            window.app.controls.enabled = false;
        }

        // Phase 0: Show Title
        this.showInstruction(`ROUND ${this.currentRoundIndex + 1}\n${round.name || 'Untitled'}`, 3500);

        // We don't force camera position here anymore to avoid jumps.
        // The first phase of updateCinematic will blend from current position.
    }
    
    getShipPosition() {
        if (window.app.simulator && window.app.simulator.shipRoot) {
            return window.app.simulator.shipRoot.position;
        } else if (window.app.simulator && window.app.simulator.mainClusterData && window.app.simulator.mainClusterData.visualRoot) {
             return window.app.simulator.mainClusterData.visualRoot.position;
        }
        return new THREE.Vector3(0, 0, 0);
    }

    // Smooth easing function: ease in-out cubic
    easeInOutCubic(t) {
        return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    // Smooth easing: ease out quint (very smooth deceleration)
    easeOutQuint(t) {
        return 1 - Math.pow(1 - t, 5);
    }

    updateCinematic(dt) {
        this.cinematicTimer += dt;
        const cam = window.app.camera;
        const shipPos = this.getShipPosition().clone();
        const goalPos = this.goalMesh ? this.goalMesh.position.clone() : new THREE.Vector3(0, 50, 0);

        // Update Goal Material if it exists
        if (this.goalMesh && this.goalMesh.material && this.goalMesh.material.update) {
            this.goalMesh.material.update(dt);
        }

        if (!cam) return;

        // Phase 0: Show Ship (1.5s)
        // Lerp from wherever we are to a nice view of the ship
        if (this.cinematicPhase === 0) {
            const duration = 1.5;

            if (!this.cinematicPhaseInitialized) {
                this.cinematicPhaseInitialized = true;
                this.cinematicStartPos.copy(cam.position);
                this.cinematicStartQuat.copy(cam.quaternion);
            }

            const t = Math.min(this.cinematicTimer / duration, 1.0);
            const eased = this.easeInOutCubic(t);

            // Target: Offset from ship
            const targetOffset = new THREE.Vector3(10, 6, 10);
            const targetPos = shipPos.clone().add(targetOffset);
            
            // Lerp Position
            cam.position.lerpVectors(this.cinematicStartPos, targetPos, eased);
            
            // Lerp Rotation (Look at ship)
            const lookAtMatrix = new THREE.Matrix4().lookAt(targetPos, shipPos, new THREE.Vector3(0, 1, 0));
            const targetQuat = new THREE.Quaternion().setFromRotationMatrix(lookAtMatrix);
            cam.quaternion.slerpQuaternions(this.cinematicStartQuat, targetQuat, eased);

            if (this.cinematicTimer >= duration) {
                this.cinematicPhase = 1;
                this.cinematicTimer = 0;
                this.cinematicPhaseInitialized = false;
            }
        }
        // Phase 1: Show Goal (2.0s)
        // Fly to a vantage point to see the goal
        else if (this.cinematicPhase === 1) {
            const duration = 2.0;

            if (!this.cinematicPhaseInitialized) {
                this.cinematicPhaseInitialized = true;
                this.cinematicStartPos.copy(cam.position);
                this.cinematicStartQuat.copy(cam.quaternion);
            }

            const t = Math.min(this.cinematicTimer / duration, 1.0);
            const eased = this.easeInOutCubic(t);

            // Target: Vantage point near goal
            const directionToGoal = new THREE.Vector3().subVectors(goalPos, shipPos).normalize();
            const sideVec = new THREE.Vector3(-directionToGoal.z, 0, directionToGoal.x).normalize();
            const vantagePos = goalPos.clone().add(sideVec.multiplyScalar(20)).add(new THREE.Vector3(0, 15, 0));
            
            // Lerp Position
            cam.position.lerpVectors(this.cinematicStartPos, vantagePos, eased);
            
            // Lerp Rotation (Look at goal)
            // Note: We calculate target lookAt based on INTERPOLATED position to keep focus tight
            const currentLookPos = new THREE.Vector3().lerpVectors(shipPos, goalPos, eased);
            // Actually, blending the look-target is better than blending quats if we want to track an object,
            // but blending quats is smoother for camera motion. Let's stick to quat slerp to fixed target orientation.
            const lookAtMatrix = new THREE.Matrix4().lookAt(vantagePos, goalPos, new THREE.Vector3(0, 1, 0));
            const targetQuat = new THREE.Quaternion().setFromRotationMatrix(lookAtMatrix);
            
            cam.quaternion.slerpQuaternions(this.cinematicStartQuat, targetQuat, eased);

            if (this.cinematicTimer >= duration) {
                this.cinematicPhase = 2;
                this.cinematicTimer = 0;
                this.cinematicPhaseInitialized = false;
            }
        }
        // Phase 2: Return to Start (1.5s)
        // Fly back to the gameplay camera position
        else if (this.cinematicPhase === 2) {
            const duration = 1.5;

            if (!this.cinematicPhaseInitialized) {
                this.cinematicPhaseInitialized = true;
                this.cinematicStartPos.copy(cam.position);
                this.cinematicStartQuat.copy(cam.quaternion);
            }

            const t = Math.min(this.cinematicTimer / duration, 1.0);
            const eased = this.easeInOutCubic(t); 

            // Target: Standard Chase Cam position (behind)
            const behindOffset = new THREE.Vector3(0, 5, 12); 
            const targetPos = shipPos.clone().add(behindOffset);
            
            // Lerp Position
            cam.position.lerpVectors(this.cinematicStartPos, targetPos, eased);
            
            // Lerp Rotation (Look at ship)
            const lookAtMatrix = new THREE.Matrix4().lookAt(targetPos, shipPos, new THREE.Vector3(0, 1, 0));
            const targetQuat = new THREE.Quaternion().setFromRotationMatrix(lookAtMatrix);
            cam.quaternion.slerpQuaternions(this.cinematicStartQuat, targetQuat, eased);

            if (this.cinematicTimer >= duration) {
                this.state = 'PLAYING';

                // Ensure we're in simulate view mode
                eventBus.emit(Events.VIEW_MODE_CHANGE_REQUEST, { viewMode: 'simulate' });

                // Start Simulation - release control to player
                if (window.app.simulator) {
                    window.app.simulator.isPaused = false;
                }
                if (window.app.controls) {
                    window.app.controls.enabled = true;
                    window.app.controls.target.copy(shipPos);
                    window.app.controls.update();
                }

                this.showInstruction('GO!', 2000);
            }
        }
    }

    update(dt) {
        if (this.isPaused) return;

        // Dev Tools Logic (Always update so we can toggle modes etc)
        if (this.devTools && this.isDevMode) {
            this.devTools.update(dt);
            return;
        }
        
        // Update shader time/logic
        if (this.goalMesh && this.goalMesh.material) {
            if (this.goalMesh.material.update) {
                this.goalMesh.material.update(dt);
            }
            
            // Update Soft Particle Uniforms
            if (window.app && window.app.camera) {
                if (this.goalMesh.material.uniforms.cameraNear) {
                    this.goalMesh.material.uniforms.cameraNear.value = window.app.camera.near;
                }
                if (this.goalMesh.material.uniforms.cameraFar) {
                    this.goalMesh.material.uniforms.cameraFar.value = window.app.camera.far;
                }
                if (this.goalMesh.material.uniforms.resolution) {
                    this.goalMesh.material.uniforms.resolution.value.set(window.innerWidth, window.innerHeight);
                }
                // Ensure depth texture is bound if it wasn't available at creation
                if (this.goalMesh.material.uniforms.tDepth) {
                     if (window.app.postProcessor && window.app.postProcessor.getDepthTexture) {
                        // Use the SAFE copy of the depth texture
                        const safeDepth = window.app.postProcessor.getDepthTexture();
                        if (safeDepth && this.goalMesh.material.uniforms.tDepth.value !== safeDepth) {
                            this.goalMesh.material.uniforms.tDepth.value = safeDepth;
                        }
                     }
                }
            }

            // Update Environment Floor Effect
            if (window.app && window.app.environment && window.app.environment.setGoal) {
                const activeVal = this.goalMesh.material.uniforms.uIsActive.value;
                window.app.environment.setGoal(this.goalMesh.position, activeVal);
            }
        }

        if (this.state === 'INTRO') {
            this.updateCinematic(dt);
            return;
        }

        if (this.state === 'PLAYING') {
            // 1. Check Crash
            if (window.app.simulator && window.app.simulator.isBroken) {
                this.state = 'CRASHED';
                this.resetTimer = 0;
                this.showInstruction('CRITICAL FAILURE', 3000);
                return;
            }

            // 2. Check Win Condition
            if (this.goalMesh && window.app && window.app.simulator && window.app.simulator.mainClusterData) {
                const shipPos = window.app.simulator.mainClusterData.visualRoot.position;
                
                const goalPos = this.goalMesh.position;
                
                // Sphere Collision Check
                // Scale is diameter because we use SphereGeometry(0.5)
                const radius = this.goalMesh.scale.x * 0.5; 
                
                const dist = shipPos.distanceTo(goalPos);
                const isInside = dist <= radius;
                
                // Update Material State
                if (this.goalMesh.material.setActive) {
                    this.goalMesh.material.setActive(isInside);
                }

                if (isInside) {
                    this.timeInZone += dt;
                    
                    if (this.timeInZone >= this.requiredTimeInZone) {
                        this.completeRound();
                    }
                } else {
                    this.timeInZone = 0;
                }
            }
        } else if (this.state === 'CRASHED') {
            this.resetTimer += dt;
            if (this.resetTimer >= 3.0) {
                // Reset
                console.log('Resetting Round...');
                if (window.app.simulator) {
                    window.app.simulator.enter(); // Reset physics
                }
                this.state = 'PLAYING'; // Skip cinematic on retry
                this.timeInZone = 0;
                this.resetTimer = 0;
                
                // Ensure physics unpaused
                if (window.app.simulator) window.app.simulator.isPaused = false;
                this.showInstruction('RETRY', 2000);
            }
        }
    }
    
    completeRound() {
        this.state = 'COMPLETE';
        console.log('Round Complete!');
        this.showInstruction('GOAL REACHED!', 3000);
        
        // Next round
        setTimeout(() => {
            if (this.currentRoundIndex < this.levels.rounds.length - 1) {
                this.loadRound(this.currentRoundIndex + 1);
            } else {
                this.showInstruction('TRAINING COMPLETE!', 5000);
            }
        }, 3000);
    }
    
    // Configurations
    getBuilderConfig() {
        if (this.isDevMode) {
             return {
                allowSaveLoad: true,
                allowPartEditor: true,
                partRestrictions: { maxPerType: 0 }, 
                // availableParts not specified means all parts allowed in Builder
                spawnPosition: { x: 0, y: 0, z: 0 },
                showPartCount: true,
                showMassDisplay: true
            };
        }
        return {
            allowSaveLoad: false,
            allowPartEditor: false,
            partRestrictions: { maxPerType: 0 }, 
            availableParts: [],
            spawnPosition: { x: 0, y: 0, z: 0 },
            showPartCount: false,
            showMassDisplay: true
        };
    }
    
    getUIConfig() {
        return {
            showModeSelector: false,
            showGameModeSelector: false,
            showActionButton: false,
            showScoreDisplay: false,
            showTimerDisplay: true,
            showFuelGauge: true,
            showGForceMeter: true
        };
    }

    getInitialViewMode() {
        // Return 'simulate' to ensure we start in the correct mode. 
        // Returning null would cause App.js to default to 'builder' via null coalescing.
        return 'simulate';
    }
}