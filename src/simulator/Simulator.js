import * as THREE from 'three';
import { FuelGauge } from '../FuelGauge.js';
import { GForceMeter } from '../GForceMeter.js';
import { GForceDevTools } from '../GForceDevTools.js';
import { WeldMeshManager } from '../builder/WeldMeshManager.js';

import { PhysicsWorld } from './PhysicsWorld.js';
import { EffectsSystem } from './EffectsSystem.js';
import { DebrisSystem } from './DebrisSystem.js';
import { CameraSystem } from './CameraSystem.js';
import { ScoreSystem } from './ScoreSystem.js';
import { CollisionDebugger } from './CollisionDebugger.js';
import { ConstraintFactory } from './ConstraintFactory.js';
import { PartProcessor } from './PartProcessor.js';
import { VehicleSystem } from './VehicleSystem.js';
import { InputHandler } from './InputHandler.js';

export class Simulator {
    constructor(app) {
        this.app = app;
        this.scene = app.scene;
        this.camera = app.camera;
        
        // UI & Tools
        this.fuelGauge = new FuelGauge(app.uiScene);
        this.gForceMeter = new GForceMeter(app.uiScene);
        this.weldMeshManager = new WeldMeshManager(this.scene);
        
        // State
        this.gForceThreshold = 50;
        this.gForceDevTools = new GForceDevTools(this);
        
        this.shipRoot = null;
        this.clusters = [];
        this.partsData = [];
        this.mainClusterData = null;
        
        this.rbDamping = 0.1;
        this.gForceThreshold = 50;
        this.currentGForce = 0;
        this.lastVelocity = new THREE.Vector3();
        this.lastShipPos = new THREE.Vector3();
        this.isBroken = false;
        this.isPaused = false;
        this.graceTimer = 0;
        
        this.currentEnvironment = 'grid';
        this.fallingIntoVoid = false;

        // Sub-systems
        this.physics = new PhysicsWorld(this);
        this.effects = new EffectsSystem(this);
        this.debrisSystem = new DebrisSystem(this);
        this.cameraSystem = new CameraSystem(this);
        this.scoreSystem = new ScoreSystem(this);
        this.collisionDebugger = new CollisionDebugger(this);
        this.constraintFactory = new ConstraintFactory(this);
        this.partProcessor = new PartProcessor(this);
        this.vehicle = new VehicleSystem(this);
        this.input = new InputHandler(this);

        this.setupUIListeners();
    }

    setupUIListeners() {
        this.btnReset = document.getElementById('btn-reset-sim');
        if (this.btnReset) {
            this.btnReset.onclick = () => this.enter(); 
        }

        const dampingSlider = document.getElementById('sim-damping');
        const dampingVal = document.getElementById('sim-damping-val');
        if (dampingSlider && dampingVal) {
            dampingSlider.value = this.rbDamping;
            dampingVal.textContent = this.rbDamping;
            dampingSlider.addEventListener('input', (e) => {
                this.rbDamping = parseFloat(e.target.value);
                dampingVal.textContent = this.rbDamping;
                this.updateDamping();
            });
        }
    }

    updateDamping() {
        if (!this.clusters) return;
        this.clusters.forEach(c => {
            if (c.body) {
                c.body.setDamping(this.rbDamping, this.rbDamping);
            }
        });
    }

    enter() {
        console.log('Entering Simulate Mode');

        if (this.shipRoot) {
            this.scene.remove(this.shipRoot);
            this.shipRoot = null;
        }
        
        this.physics.cleanup();
        this.debrisSystem.cleanup();
        this.effects.cleanup(); // Clean trails but re-init inside
        this.input.detach();

        this.graceTimer = 2.0;
        this.currentGForce = 0;
        this.lastVelocity.set(0, 0, 0);
        this.lastShipPos.set(0, 0, 0);
        this.isBroken = false;
        this.fallingIntoVoid = false;
        this.currentEnvironment = this.app.currentEnvironmentType || 'grid';

        this.cameraSystem.reset();
        this.input.attach();
        this.effects.init();

        this.partProcessor.build();
        this.createKeybindPanel();
        
        this.fuelGauge.show();
        this.gForceMeter.show();

        // Game Mode Specifics
        if (this.app.gameMode === 'height_challenge' || this.app.gameMode === 'height_challenge_mp') {
            this.scoreSystem.show();
            document.getElementById('sim-damping').parentElement.classList.add('hidden');
            this.scoreSystem.reset();
            this.vehicle.takeoffMass = this.vehicle.calculateTotalMass();
            this.vehicle.currentMass = this.vehicle.takeoffMass;
            
            // Sync initial score display
            this.scoreSystem.displayScore = this.scoreSystem.bestBankedScore;
        } else {
            this.scoreSystem.hide();
            document.getElementById('sim-damping').parentElement.classList.remove('hidden');
        }
    }

    exit() {
        console.log('Exiting Simulate Mode');
        
        if (this.app.gameMode === 'height_challenge' && !this.isBroken) {
            if (this.scoreSystem.currentRunPeakScore > this.scoreSystem.bestBankedScore) {
                this.scoreSystem.bestBankedScore = this.scoreSystem.currentRunPeakScore;
            }
        }

        this.fuelGauge.hide();
        this.gForceMeter.hide();
        this.scoreSystem.hide();
        this.cleanupKeybindPanel();
        
        this.input.detach();
        
        if (this.shipRoot) {
            this.scene.remove(this.shipRoot);
            this.shipRoot = null;
        }

        this.effects.cleanup();
        this.debrisSystem.cleanup();
        this.physics.cleanup();
        this.collisionDebugger.cleanup();

        this.app.controls.enabled = true;
        if (this.app.builder && this.app.builder.placedParts.length > 0) {
            const rootPart = this.app.builder.placedParts.find(p => p.isRoot);
            if (rootPart && rootPart.mesh) {
                this.app.controls.target.copy(rootPart.mesh.position);
            } else {
                this.app.controls.target.set(0, 0, 0);
            }
        } else {
            this.app.controls.target.set(0, 0, 0);
        }
        this.app.controls.update();
    }

    update(dt) {
        if (this.isPaused) {
            this.app.controls.enabled = true;
            return;
        }

        if (!this.physics.world && !this.isBroken) return;
        
        this.effects.update(dt);
        this.physics.step(dt);
        this.debrisSystem.update(dt);

        if (this.isBroken) {
            this.cameraSystem.update(dt);
            this.scoreSystem.update(dt); // Handles auto-restart timer
            return;
        }

        const totalThrust = this.vehicle.update(dt);

        // Sync visuals
        this.clusters.forEach(c => {
            if (c.body) {
                const ms = c.body.getMotionState();
                if (ms) {
                    ms.getWorldTransform(this.physics.tempTransform);
                    const p = this.physics.tempTransform.getOrigin();
                    const q = this.physics.tempTransform.getRotation();
                    
                    c.visualRoot.position.set(p.x(), p.y(), p.z());
                    c.visualRoot.quaternion.set(q.x(), q.y(), q.z(), q.w());
                }
            }
        });

        // G-Force Calculation
        let maxGForce = 0;
        this.clusters.forEach(c => {
            if (!c.body) return;
            
            const vel = c.body.getLinearVelocity();
            const velocity = new THREE.Vector3(vel.x(), vel.y(), vel.z());
            
            if (!c.lastVelocity) c.lastVelocity = velocity.clone();
            
            const acceleration = new THREE.Vector3().subVectors(velocity, c.lastVelocity).divideScalar(dt);
            const gForce = acceleration.length() / 9.81;
            
            c.lastVelocity.copy(velocity);
            
            if (gForce > maxGForce) maxGForce = gForce;
        });

        this.currentGForce = THREE.MathUtils.lerp(this.currentGForce, maxGForce, dt * 25.0);

        if (this.mainClusterData) {
            // Audio
            let speed = 0;
            if (this.mainClusterData.body) {
                const vel = this.mainClusterData.body.getLinearVelocity();
                speed = Math.sqrt(vel.x()**2 + vel.y()**2 + vel.z()**2);
            }
            const thrusterNormalized = Math.min(totalThrust / 100.0, 1.0);
            
            let audioAltitude = this.mainClusterData.visualRoot.position.y;
            if (this.app.gameMode === 'height_challenge_mp' && this.app.remoteShipRoot && this.app.remoteShipRoot.visible) {
                let remoteMaxY = 0;
                this.app.remoteShipRoot.children.forEach(c => {
                    if (c.position.y > remoteMaxY) remoteMaxY = c.position.y;
                });
                audioAltitude = Math.max(audioAltitude, remoteMaxY);
            }

            this.app.audioManager.updateSimulation(
                speed, 
                audioAltitude, 
                this.isBroken, 
                thrusterNormalized
            );
            
            if (this.app.environment && this.app.environment.updateAltitude) {
                this.app.environment.updateAltitude(audioAltitude);
            }

            const currentPos = this.mainClusterData.visualRoot.position;
            this.lastShipPos.copy(currentPos);
            
            if (this.graceTimer > 0) {
                this.graceTimer -= dt;
            } else if (this.currentGForce > this.gForceThreshold) {
                console.warn(`Structural Failure! G-Force: ${this.currentGForce.toFixed(1)} > ${this.gForceThreshold}`);
                this.breakApart();
            }

            // Void check
            if (this.currentEnvironment === 'space' && !this.fallingIntoVoid) {
                const shipY = currentPos.y;
                const shipXZ = Math.max(Math.abs(currentPos.x), Math.abs(currentPos.z));

                if (shipY < -20 || shipXZ > 80) {
                    this.fallingIntoVoid = true;
                    this.effects.voidFallTimer = 0;
                    this.effects.showVoidFallNotification();
                }
            }

            this.scoreSystem.update(dt);
        }

        if (this.fallingIntoVoid && !this.isBroken) {
            this.effects.updateVoidFallEffect(dt);
        }

        this.fuelGauge.update(dt, this.vehicle.totalFuel, this.vehicle.initialTotalFuel, this.isBroken);
        this.gForceMeter.update(dt, this.currentGForce, this.gForceThreshold, this.isBroken);
        this.updateFuelDisplay();
        this.updateGForceDisplay(this.currentGForce.toFixed(1));
        
        this.cameraSystem.update(dt);
        this.updateShadowLight();
        this.collisionDebugger.update();
    }

    updateFuelDisplay() {
        const display = document.getElementById('fuel-value');
        if (display) {
            const pct = this.vehicle.initialTotalFuel > 0 ? (this.vehicle.totalFuel / this.vehicle.initialTotalFuel * 100) : 0;
            display.textContent = `${this.vehicle.totalFuel.toFixed(1)}L (${pct.toFixed(0)}%)`;
            if (pct < 20) display.style.color = '#ff4444';
            else if (pct < 50) display.style.color = '#ffaa00';
            else display.style.color = '#00ffff';
        }
    }

    updateGForceDisplay(val) {
        const display = document.getElementById('gforce-value');
        if (display) display.textContent = val;
    }

    updateShadowLight() {
        if (!this.app.dirLight) return;

        const targetPos = (this.mainClusterData && this.mainClusterData.visualRoot)
            ? this.mainClusterData.visualRoot.position
            : new THREE.Vector3(0, 0, 0);

        this.app.dirLight.position.set(
            targetPos.x + 50,
            targetPos.y + 80,
            targetPos.z + 50
        );
        this.app.dirLight.target.position.copy(targetPos);
        this.app.dirLight.target.updateMatrixWorld();
    }

    breakApart() {
        if (this.isBroken) return;
        this.app.audioManager.playCrash();
        this.isBroken = true;
        this.shipRoot.visible = false;
        
        if (this.app.gameMode === 'height_challenge_mp' && this.app.mpClient) {
            this.app.mpClient.sendDestruction();
        }
        
        const clustersState = [];
        this.clusters.forEach(c => {
            const vel = c.body.getLinearVelocity();
            const angVel = c.body.getAngularVelocity();
            clustersState[c.id] = { 
                pos: c.visualRoot.position.clone(), 
                quat: c.visualRoot.quaternion.clone(),
                vel: new THREE.Vector3(vel.x(), vel.y(), vel.z()),
                angVel: new THREE.Vector3(angVel.x(), angVel.y(), angVel.z())
            };
        });

        this.physics.cleanup(true);

        this.partsData.forEach(p => {
            const state = clustersState[p.clusterId];
            if (!state) return;
            this.debrisSystem.createDebrisFromCluster(p, state);
        });
    }

    createKeybindPanel() {
        const panel = document.getElementById('keybind-panel');
        const list = document.getElementById('keybind-list');
        if (!panel || !list) return;

        list.innerHTML = '';

        const bidirectionalMotors = this.vehicle.motors.filter(m => m.motorOperationMode === 'bidirectional');
        const onewayMotors = this.vehicle.motors.filter(m => m.motorOperationMode !== 'bidirectional');

        const thrusterKeys = this.vehicle.thrusters.map(t => t.keybind);
        const onewayMotorKeys = onewayMotors.map(m => m.keybind);
        const allSingleKeys = [...thrusterKeys, ...onewayMotorKeys];

        const uniqueSingleKeys = [...new Set(allSingleKeys)]
            .filter(k => k !== null && k !== undefined && k !== '')
            .sort();

        let hasContent = false;

        bidirectionalMotors.forEach(m => {
            if (!m.keybindCCW || !m.keybindCW) return;
            hasContent = true;
            this.createKeybindItem(list, m.keybindCCW, m.keybindCW, 'MOTOR (CCW/CW)', true);
        });

        this.vehicle.jointMotors.forEach(m => {
            if (!m.keyCCW || !m.keyCW) return;
            hasContent = true;
            const axisNames = ['X', 'Y', 'Z', 'RX', 'RY', 'RZ'];
            this.createKeybindItem(list, m.keyCCW, m.keyCW, `JOINT (${axisNames[m.axisIndex]})`, true);
        });

        uniqueSingleKeys.forEach(key => {
            hasContent = true;
            
            const relevantThrusters = this.vehicle.thrusters.filter(t => t.keybind === key);
            const relevantMotors = onewayMotors.filter(m => m.keybind === key);

            let descText = "";
            if (relevantThrusters.length > 0) {
                descText += `${relevantThrusters.length} THRUSTER${relevantThrusters.length !== 1 ? 'S' : ''}`;
            }
            if (relevantMotors.length > 0) {
                if (descText.length > 0) descText += " + ";
                const directions = relevantMotors.map(m => m.motorDirection === 'ccw' ? 'CCW' : 'CW');
                const uniqueDirs = [...new Set(directions)].join('/');
                descText += `${relevantMotors.length} MOTOR${relevantMotors.length !== 1 ? 'S' : ''} (${uniqueDirs})`;
            }

            const item = this.createKeybindItem(list, key, null, descText, false);

            item.addEventListener('mouseenter', () => {
                if (this.app.postProcessor) {
                    const meshes = relevantThrusters.map(t => t.mesh).filter(m => m);
                    this.app.postProcessor.setHover(meshes);
                }
            });

            item.addEventListener('mouseleave', () => {
                if (this.app.postProcessor) {
                    this.app.postProcessor.setHover(null);
                }
            });
        });

        if (hasContent) {
            panel.classList.remove('hidden');
        } else {
            panel.classList.add('hidden');
        }
    }

    createKeybindItem(list, key1, key2, description, isDual) {
        const item = document.createElement('div');
        item.className = isDual ? 'keybind-item keybind-bidir' : 'keybind-item';

        const createBadge = (k, extraClass = '') => {
            const badge = document.createElement('span');
            badge.className = `keybind-key ${extraClass}`;
            if (k === ' ' || k === 'space') {
                badge.classList.add('space-key');
            }
            badge.innerText = (k === ' ' || k === 'space') ? 'SPACE' : k.toUpperCase();
            return badge;
        };

        if (isDual) {
            item.appendChild(createBadge(key1, 'keybind-key-ccw'));
            const sep = document.createElement('span');
            sep.className = 'keybind-sep';
            sep.innerText = '/';
            item.appendChild(sep);
            item.appendChild(createBadge(key2, 'keybind-key-cw'));
        } else {
            item.appendChild(createBadge(key1));
        }

        const desc = document.createElement('span');
        desc.className = 'keybind-count';
        desc.innerText = description;
        item.appendChild(desc);

        list.appendChild(item);
        return item;
    }

    cleanupKeybindPanel() {
        const panel = document.getElementById('keybind-panel');
        if (panel) panel.classList.add('hidden');
    }

    spawnRemoteDebris(remoteClusters) {
        this.debrisSystem.spawnRemoteDebris(remoteClusters);
    }

    resetScores() {
        this.scoreSystem.reset();
    }

    clearRemoteDebris() {
        this.debrisSystem.cleanup();
    }

    cleanupPhysics(keepWorld = false) {
        this.physics.cleanup(keepWorld);
    }

    cleanupDebris() {
        this.debrisSystem.cleanup();
    }
    
    toggleCollisionDebug() {
        this.collisionDebugger.toggle();
    }

    createSmokeTexture() {
        return this.effects.createSmokeTexture();
    }
}
