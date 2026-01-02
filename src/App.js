import * as THREE from 'three';
import { MainMenu } from './MainMenu.js';
import { Editor } from './Editor.js';
import { Builder } from './builder/index.js';
import { Simulator } from './simulator/Simulator.js';
import { PartManager } from './builder/PartManager.js';
import { ThumbnailRenderer } from './ThumbnailRenderer.js';
import { Environment } from './Environment.js';
import { SpaceEnvironment } from './SpaceEnvironment.js';
import { PostProcessor } from './PostProcessor.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { AudioManager } from './AudioManager.js';
import { MultiplayerClient } from './MultiplayerClient.js';
import { createHologramMaterial } from './HologramMaterial.js';
import { createThrusterMaterial } from './ThrusterShader.js';
import { TrailSystem } from './TrailSystem.js';

// New Architecture Imports
import { eventBus } from './core/EventBus.js';
import { Events } from './core/Events.js';
import { gameModeManager } from './modes/GameModeManager.js';
import { uiManager } from './managers/UIManager.js';
import { instructionManager } from './managers/InstructionManager.js';

// Game Modes
import { SandboxMode } from './modes/sandbox/SandboxMode.js';
import { HeightChallengeMode } from './modes/heightChallenge/HeightChallengeMode.js';
import { MultiplayerMode } from './modes/multiplayer/MultiplayerMode.js';
import { StoryMode } from './modes/story/StoryMode.js';
import { FlightTrainingMode } from './modes/flightTraining/FlightTrainingMode.js';

export class App {
    constructor() {
        this.container = document.getElementById('canvas-container');
        this.scene = new THREE.Scene();
        // Increased near plane (0.5) for better z-buffer precision at height
        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.5, 1000);
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        
        // Multiplayer
        this.mpClient = new MultiplayerClient(this);
        this.remoteRenderMode = 'full'; // 'wireframe' | 'full' | 'hologram'
        this.hologramMaterials = [];

        // Audio System
        this.audioManager = new AudioManager(this.camera);
        
        // UI Layer (HUD) - Initialize before subsystems that use it
        this.uiScene = new THREE.Scene();
        this.uiCamera = new THREE.OrthographicCamera(
            window.innerWidth / -2, window.innerWidth / 2,
            window.innerHeight / 2, window.innerHeight / -2,
            1, 1000
        );
        this.uiCamera.position.z = 10;

        this.partManager = new PartManager(this.scene);
        this.thumbRenderer = new ThumbnailRenderer();

        // Environment system - supports switching between environments
        this.currentEnvironmentType = 'grid'; // 'grid' | 'space'
        this.environment = null;
        this.gridEnvironment = null;
        this.spaceEnvironment = null;

        this.mode = null; // 'editor' | 'builder' | 'simulate' | 'menu'
        this.gameMode = 'sandbox'; // 'sandbox' | 'height_challenge' | 'story'
        this.selectedPartName = null;
        this.mainMenu = new MainMenu(this);
        this.editor = new Editor(this);
        this.builder = new Builder(this);
        this.simulator = new Simulator(this);
        
        // Initialize Remote FX Systems
        this.remoteTrailSystem = new TrailSystem(this.scene);
        this.remoteSmokeSystem = new TrailSystem(this.scene, {
            lifeTime: 5.0,
            scaleStart: 0.25,
            scaleEnd: 4.0,
            drag: 0.8,
            maxParticles: 10000,
            texture: this.simulator.createSmokeTexture(), // Reuse simulator's texture gen
            blending: THREE.NormalBlending
        });

        this.mpTimer = 180;
        this.mpMatchActive = false;

        this.clock = new THREE.Clock();
        
        // UI Panels
        this.panels = {
            'editor': document.getElementById('editor-controls'),
            'builder': document.getElementById('builder-controls'),
            'simulate': document.getElementById('simulate-controls')
        };

        // Remote Player Visualization (Centralized)
        this.remoteShipRoot = new THREE.Group();
        this.remoteShipRoot.position.set(0, 0, 0); // Shared World Coordinates
        this.scene.add(this.remoteShipRoot);
        
        this.remoteClusters = []; // Array of { group, targetPos, targetQuat }
        this.remoteThrusters = []; // Array of { mesh, material }
        this.remoteActiveThrusterIds = [];
        this.visualDebris = []; // For non-physics mode debris
    }

    // Centralized Remote Ship Logic
    updateRemoteBuild(buildJson) {
        // Clear ghost ships/debris from simulator if present
        if (this.simulator && this.simulator.clearRemoteDebris) {
            this.simulator.clearRemoteDebris();
        }

        // Clear existing
        while(this.remoteShipRoot.children.length > 0){ 
            this.remoteShipRoot.remove(this.remoteShipRoot.children[0]); 
        }
        this.remoteClusters = [];
        this.remoteThrusters = [];

        if (!buildJson || !buildJson.parts) return;

        const parts = buildJson.parts;
        // Restore IDs to match original indices (Simulator expects p.id = index)
        parts.forEach((p, i) => p.id = i);

        const partToClusterId = new Array(parts.length).fill(-1);
        const clusters = [];
        let nextClusterId = 0;

        // 1. Identify Clusters (Standard BFS)
        for (let i = 0; i < parts.length; i++) {
            if (partToClusterId[i] !== -1) continue;

            const clusterId = nextClusterId++;
            const cluster = { id: clusterId, partsIndices: [] };
            clusters.push(cluster);

            const queue = [i];
            partToClusterId[i] = clusterId;
            cluster.partsIndices.push(i);

            while(queue.length > 0) {
                const currentIdx = queue.shift();
                const currentPart = parts[currentIdx];
                const currentPartDef = this.partManager.getPart(currentPart.partName);

                if (currentPart.connections) {
                    currentPart.connections.forEach(conn => {
                        const neighborIdx = parts.findIndex(p => p.id === conn.toPartId);
                        if (neighborIdx === -1) return;
                        if (partToClusterId[neighborIdx] !== -1) return;

                        const mySocket = currentPartDef.sockets ? currentPartDef.sockets[conn.socketIndex] : null;
                        
                        const neighborPart = parts[neighborIdx];
                        const neighborPartDef = this.partManager.getPart(neighborPart.partName);
                        const neighborSocket = neighborPartDef.sockets ? neighborPartDef.sockets[conn.toSocketIndex] : null;

                        const pName = currentPart.partName.toLowerCase();
                        const nName = neighborPart.partName.toLowerCase();
                        let isDynamic = (mySocket && this.isDynamicSocket(mySocket.meshName)) || 
                                          (neighborSocket && this.isDynamicSocket(neighborSocket.meshName));
                        
                        if (pName.includes('wheel') || nName.includes('wheel')) isDynamic = false;

                        if (!isDynamic) {
                            partToClusterId[neighborIdx] = clusterId;
                            cluster.partsIndices.push(neighborIdx);
                            queue.push(neighborIdx);
                        }
                    });
                }
            }
        }

        // 2. Identify Bridges (Connections between clusters)
        const bridges = [];
        parts.forEach(p => {
            const pClusterId = partToClusterId[p.id];
            if (p.connections) {
                p.connections.forEach(conn => {
                    const neighborIdx = parts.findIndex(np => np.id === conn.toPartId);
                    if (neighborIdx === -1) return;
                    const neighbor = parts[neighborIdx];
                    const nClusterId = partToClusterId[neighbor.id];

                    if (pClusterId !== nClusterId) {
                        // Avoid duplicates
                        if (p.id < neighbor.id) {
                            const pDef = this.partManager.getPart(p.partName);
                            const nDef = this.partManager.getPart(neighbor.partName);
                            const mySocket = pDef.sockets ? pDef.sockets[conn.socketIndex] : null;
                            const neighborConn = neighbor.connections.find(c => c.toPartId === p.id);
                            const neighborSocket = (neighborConn && nDef.sockets) ? nDef.sockets[neighborConn.socketIndex] : null;

                            const mySocDynamic = mySocket && this.isDynamicSocket(mySocket.meshName);
                            const neighborSocDynamic = neighborSocket && this.isDynamicSocket(neighborSocket.meshName);
                            
                            let isDynamic = mySocDynamic || neighborSocDynamic;
                            if (p.partName.toLowerCase().includes('wheel') || neighbor.partName.toLowerCase().includes('wheel')) isDynamic = false;

                            if (isDynamic) {
                                if (neighborSocDynamic && !mySocDynamic) {
                                     bridges.push({ bridgePartIdx: neighbor.id, parentClusterId: nClusterId, childClusterId: pClusterId, isFixed: false });
                                } else {
                                     bridges.push({ bridgePartIdx: p.id, parentClusterId: pClusterId, childClusterId: nClusterId, isFixed: false });
                                }
                            } else {
                                bridges.push({ bridgePartIdx: p.id, parentClusterId: pClusterId, childClusterId: nClusterId, isFixed: true });
                            }
                        }
                    }
                });
            }
        });

        // 3. Compound Parts Logic (Motors)
        parts.forEach(p => {
            const partDef = this.partManager.getPart(p.partName);
            if (partDef.isCompound) {
                 const hasDynamicConnection = p.connections && p.connections.some(c => {
                     const s = partDef.sockets ? partDef.sockets[c.socketIndex] : null;
                     return s && this.isDynamicSocket(s.meshName);
                 });
                 
                 if (!hasDynamicConnection) {
                     const clusterId = nextClusterId++;
                     const cluster = { id: clusterId, partsIndices: [] };
                     clusters.push(cluster);
                     
                     // Add virtual bridge
                     const pClusterId = partToClusterId[p.id];
                     bridges.push({
                         bridgePartIdx: p.id,
                         parentClusterId: pClusterId,
                         childClusterId: clusterId,
                         isFixed: false
                     });
                 }
            }
        });

        // 4. Build Cluster Groups
        const partMeshes = new Array(parts.length);
        parts.forEach((p, i) => {
            const def = this.partManager.getPart(p.partName);
            const mesh = def.mesh.clone();
            mesh.position.set(p.position.x, p.position.y, p.position.z);
            mesh.quaternion.set(p.quaternion.x, p.quaternion.y, p.quaternion.z, p.quaternion.w);
            mesh.updateMatrixWorld(true);
            partMeshes[i] = mesh;
        });

        clusters.forEach(cluster => {
            const group = new THREE.Group();
            let totalMass = 0;
            const com = new THREE.Vector3();
            
            cluster.partsIndices.forEach(idx => {
                const p = parts[idx];
                const def = this.partManager.getPart(p.partName);
                let mass = def.mass || 1.0;
                if (def.category === 'fuel_tank') mass += (def.fuelMass || 0);

                const pos = new THREE.Vector3(p.position.x, p.position.y, p.position.z);
                com.add(pos.multiplyScalar(mass));
                totalMass += mass;
            });

            const incomingBridges = bridges.filter(b => b.childClusterId === cluster.id);
            incomingBridges.forEach(b => {
                 const bridgePart = parts[b.bridgePartIdx];
                 const bridgeMesh = partMeshes[b.bridgePartIdx];
                 let ballMesh = this.findPartComponent(bridgeMesh, ['ball', 'shaft', 'rotor']);
                 if (!ballMesh && bridgePart.partName.toLowerCase().includes('motor')) {
                     if (bridgeMesh.children.length > 1) ballMesh = bridgeMesh.children[1];
                 }

                 if (ballMesh) {
                     ballMesh.updateMatrixWorld();
                     const pos = new THREE.Vector3().setFromMatrixPosition(ballMesh.matrixWorld);
                     const mass = (this.partManager.getPart(bridgePart.partName).mass || 1.0) * 0.2;
                     com.add(pos.multiplyScalar(mass));
                     totalMass += mass;
                 }
            });

            if (totalMass > 0) com.divideScalar(totalMass);

            const processedComponents = new Set();
            
            // A. Standard Parts
            cluster.partsIndices.forEach(idx => {
                if (bridges.some(b => b.bridgePartIdx === idx)) return;
                
                const p = parts[idx];
                const def = this.partManager.getPart(p.partName);
                const mesh = partMeshes[idx].clone();
                mesh.position.sub(com);
                
                if (def.category === 'thruster') {
                    const flameGeo = new THREE.ConeGeometry(0.25, 1.5, 16);
                    flameGeo.translate(0, 0.75, 0); 
                    flameGeo.rotateX(Math.PI / 2);
                    const flameMat = createThrusterMaterial();
                    const flameMesh = new THREE.Mesh(flameGeo, flameMat);
                    flameMesh.position.set(0, 0, 0); 
                    mesh.add(flameMesh);
                    this.remoteThrusters.push({ mesh: flameMesh, material: flameMat, partId: p.id });
                }

                mesh.traverse((node) => {
                    if (node.isMesh) {
                        node.castShadow = true;
                        if (node.material) node.userData.originalMaterial = node.material;
                    }
                });
                
                group.add(mesh);
            });

            // B. Outgoing Bridges (Parent side - Body)
            const outgoingBridges = bridges.filter(b => b.parentClusterId === cluster.id);
            outgoingBridges.forEach(b => {
                const bridgePart = parts[b.bridgePartIdx];
                const bridgeMesh = partMeshes[b.bridgePartIdx];
                
                const compKey = `${bridgePart.id}_body`;
                if (!processedComponents.has(compKey)) {
                    let bodyMesh = this.findPartComponent(bridgeMesh, ['body']);
                    if (!bodyMesh && bridgePart.partName.toLowerCase().includes('motor')) {
                        if (bridgeMesh.children.length > 0) bodyMesh = bridgeMesh.children[0];
                    }
                    if (bodyMesh) {
                        processedComponents.add(compKey);
                        this.addPartComponentToCluster(bodyMesh, bridgePart, group, com);
                    }
                }

                const givesAwayBall = bridges.some(otherB => 
                    otherB.bridgePartIdx === b.bridgePartIdx && 
                    !otherB.isFixed
                );
                
                const ballKey = `${bridgePart.id}_ball`;
                if (!givesAwayBall && !processedComponents.has(ballKey)) {
                     let ballMesh = this.findPartComponent(bridgeMesh, ['ball', 'shaft', 'rotor']);
                     if (!ballMesh && bridgePart.partName.toLowerCase().includes('motor')) {
                         if (bridgeMesh.children.length > 1) ballMesh = bridgeMesh.children[1];
                     }
                     if (ballMesh) {
                         processedComponents.add(ballKey);
                         this.addPartComponentToCluster(ballMesh, bridgePart, group, com);
                     }
                }
            });

            // C. Incoming Bridges (Child side - Ball)
            incomingBridges.forEach(b => {
                if (b.isFixed) return;
                
                const bridgePart = parts[b.bridgePartIdx];
                const bridgeMesh = partMeshes[b.bridgePartIdx];
                
                const compKey = `${bridgePart.id}_ball`;
                if (processedComponents.has(compKey)) return;
                
                let ballMesh = this.findPartComponent(bridgeMesh, ['ball', 'shaft', 'rotor']);
                if (!ballMesh && bridgePart.partName.toLowerCase().includes('motor')) {
                     if (bridgeMesh.children.length > 1) ballMesh = bridgeMesh.children[1];
                }
                
                if (ballMesh) {
                    processedComponents.add(compKey);
                    this.addPartComponentToCluster(ballMesh, bridgePart, group, com);
                }
            });

            this.remoteShipRoot.add(group);
            group.position.copy(com); 
            
            const box = new THREE.Box3().setFromObject(group);
            const size = new THREE.Vector3();
            box.getSize(size);

            this.remoteClusters.push({
                group: group,
                targetPos: com.clone(),
                targetQuat: new THREE.Quaternion(),
                size: size
            });
        });
        
        this.updateRemoteMaterials();
        this.remoteShipRoot.visible = true;
    }

    updateRemoteMaterials() {
        this.hologramMaterials = [];
        
        this.remoteShipRoot.traverse((node) => {
            if (node.isMesh && node.userData.originalMaterial) {
                if (this.remoteRenderMode === 'full') {
                    // Restore original material
                    node.material = node.userData.originalMaterial;
                    
                    // Ensure opacity/transparency are reset if modified
                    // (Assuming original material is standard opaque or pre-configured)
                    
                } else if (this.remoteRenderMode === 'wireframe') {
                    // Pink Wireframe
                    node.material = new THREE.MeshBasicMaterial({
                        color: 0xff00ff,
                        wireframe: true,
                        transparent: true,
                        opacity: 0.3
                    });
                } else if (this.remoteRenderMode === 'hologram') {
                    // Cool Shader
                    const mat = createHologramMaterial(0x00ffff);
                    node.material = mat;
                    this.hologramMaterials.push(mat);
                }
            }
        });
    }

    setRemoteRenderMode(mode) {
        this.remoteRenderMode = mode;
        this.updateRemoteMaterials();
        console.log(`Remote Render Mode set to: ${mode}`);
    }

    createRemoteRenderToggle() {
        const btn = document.createElement('button');
        btn.id = 'btn-remote-render-toggle';
        btn.innerText = `View: ${this.remoteRenderMode.toUpperCase()}`;
        btn.style.position = 'absolute';
        btn.style.bottom = '20px';
        btn.style.left = '10px';
        btn.style.zIndex = '1000';
        btn.style.background = 'rgba(0, 0, 0, 0.5)';
        btn.style.color = '#fff';
        btn.style.border = '1px solid #00ffff';
        btn.style.padding = '5px 10px';
        btn.style.cursor = 'pointer';
        btn.style.fontFamily = 'monospace';
        
        // Only show in MP Builder/Sim? Or always?
        // Let's hide it by default and show it when entering MP modes
        btn.classList.add('hidden'); 
        
        btn.onclick = () => {
            const modes = ['wireframe', 'full', 'hologram'];
            const nextIdx = (modes.indexOf(this.remoteRenderMode) + 1) % modes.length;
            this.setRemoteRenderMode(modes[nextIdx]);
            btn.innerText = `View: ${modes[nextIdx].toUpperCase()}`;
        };
        
        document.body.appendChild(btn);
        this.btnRemoteRenderToggle = btn;
    }

    updateRemotePhysics(transforms, thrusterIds) {
        if (!this.remoteShipRoot.visible) this.remoteShipRoot.visible = true;
        
        if (thrusterIds) {
            this.remoteActiveThrusterIds = thrusterIds;
        }

        if (!Array.isArray(transforms)) return;

        // Apply transforms to clusters in order
        transforms.forEach((t, i) => {
            if (this.remoteClusters[i]) {
                const cluster = this.remoteClusters[i];
                cluster.targetPos.set(t.pos.x, t.pos.y, t.pos.z);
                // Quaternion mirror - REMOVED for shared coords
                cluster.targetQuat.set(t.quat.x, t.quat.y, t.quat.z, t.quat.w);
            }
        });
    }

    updateRemoteInterpolation(dt) {
        if (!this.remoteShipRoot.visible) return;

        // Smoothly interpolate clusters
        const lerpSpeed = 15.0; // Snappy but smooth
        this.remoteClusters.forEach(c => {
            c.group.position.lerp(c.targetPos, dt * lerpSpeed);
            c.group.quaternion.slerp(c.targetQuat, dt * lerpSpeed);
        });
    }

    handleRemoteDestruction() {
        if (!this.remoteShipRoot.visible) return;
        
        this.audioManager.playCrash();
        
        // Visual Explosion
        if (this.simulator && this.simulator.explosionEffect) {
            // Calculate center
            const center = new THREE.Vector3();
            let count = 0;
            this.remoteClusters.forEach(c => {
                center.add(c.group.position);
                count++;
            });
            if (count > 0) center.divideScalar(count);
            
            this.simulator.explosionEffect.trigger(center, 2.0); // Big boom
        }

        this.remoteShipRoot.visible = false;

        // Delegate to Simulator for physical debris if possible
        if (this.mode === 'simulate' && this.simulator && this.simulator.physicsWorld) {
            this.simulator.spawnRemoteDebris(this.remoteClusters);
        } else {
            // Visual Fallback
            this.spawnVisualDebris(this.remoteClusters);
        }
    }

    spawnVisualDebris(remoteClusters) {
        remoteClusters.forEach(c => {
            if (!c.group) return;
            
            const d = c.group.clone();
            
            // Capture World Transform
            const worldPos = new THREE.Vector3();
            c.group.getWorldPosition(worldPos);
            const worldQuat = new THREE.Quaternion();
            c.group.getWorldQuaternion(worldQuat);

            d.position.copy(worldPos);
            d.quaternion.copy(worldQuat);
            // No mirror scale
            
            this.scene.add(d);
            
            this.visualDebris.push({
                mesh: d,
                velocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 20,
                    (Math.random() * 20) + 5,
                    (Math.random() - 0.5) * 20
                ),
                angularVelocity: new THREE.Vector3(
                    (Math.random() - 0.5) * 5,
                    (Math.random() - 0.5) * 5,
                    (Math.random() - 0.5) * 5
                ),
                timer: 3.0 // Last 3 seconds
            });
        });
    }

    updateVisualDebris(dt) {
        const gravity = 20.0; // Visual gravity
        
        for (let i = this.visualDebris.length - 1; i >= 0; i--) {
            const d = this.visualDebris[i];
            
            // Physics
            d.velocity.y -= gravity * dt;
            d.mesh.position.addScaledVector(d.velocity, dt);
            
            d.mesh.rotation.x += d.angularVelocity.x * dt;
            d.mesh.rotation.y += d.angularVelocity.y * dt;
            d.mesh.rotation.z += d.angularVelocity.z * dt;
            
            // Ground collision
            if (d.mesh.position.y < 0) {
                d.mesh.position.y = 0;
                d.velocity.y *= -0.5;
                d.velocity.x *= 0.8;
                d.velocity.z *= 0.8;
            }

            d.timer -= dt;
            if (d.timer <= 0) {
                this.scene.remove(d.mesh);
                this.visualDebris.splice(i, 1);
            }
        }
    }

    isDynamicSocket(socketName) {
        if (!socketName) return false;
        const name = socketName.toLowerCase();
        if (name.includes('torus')) return false;
        return name.includes('ball') || name.includes('shaft') || name.includes('rotor');
    }

    findPartComponent(mesh, names) {
        for (const child of mesh.children) {
            const childName = child.name.toLowerCase();
            if (names.some(n => childName.includes(n))) return child;
        }
        let found = null;
        mesh.traverse(c => {
             if (found) return;
             const n = c.name.toLowerCase();
             if (names.some(name => n.includes(name))) {
                 found = c;
                 return;
             }
        });
        return found;
    }

    addPartComponentToCluster(mesh, part, group, com) {
        const worldPos = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
        const worldQuat = new THREE.Quaternion().setFromRotationMatrix(mesh.matrixWorld);
        
        const clone = mesh.clone();
        clone.visible = true;
        clone.position.copy(worldPos).sub(com);
        clone.quaternion.copy(worldQuat);
        clone.castShadow = true;
        
        // Prepare for render modes
        clone.traverse((node) => {
            if (node.isMesh) {
                node.castShadow = true;
                if (node.material) {
                    node.userData.originalMaterial = node.material;
                }
            }
        });
        
        group.add(clone);
    }

    resetGameSession() {
        // 1. Cleanup Multiplayer
        if (this.mpClient) {
            this.mpClient.leaveRoom();
        }
        this.mpMatchActive = false;
        
        // 2. Clear Remote Visuals
        if (this.remoteShipRoot) {
            while(this.remoteShipRoot.children.length > 0){ 
                this.remoteShipRoot.remove(this.remoteShipRoot.children[0]); 
            }
            this.remoteShipRoot.visible = false;
        }
        this.remoteClusters = [];
        this.remoteThrusters = [];
        this.visualDebris.forEach(d => this.scene.remove(d.mesh));
        this.visualDebris = [];
        
        // 3. Reset Game Mode
        gameModeManager.reset();
        this.gameMode = null;
        instructionManager.hideAllPanels();
        
        // 4. Clear Local Build
        if (this.builder) {
            this.builder.clearBuild();
        }
        
        // 5. Reset Simulator Scores & State
        if (this.simulator) {
            this.simulator.resetScores();
            if (this.simulator.clearRemoteDebris) this.simulator.clearRemoteDebris();
        }

        // 6. Reset Audio
        if (this.audioManager) {
            this.audioManager.stopAll();
        }
        
        // 7. Reset Environment Divider
        if (this.environment && this.environment.disableMultiplayerDivider) {
            this.environment.disableMultiplayerDivider();
        }

        // 8. Hide MP UI
        const mpBoard = document.getElementById('mp-scoreboard');
        if (mpBoard) mpBoard.classList.add('hidden');
        this.updateMultiplayerTimerUI(); // Will reset to default/hidden state if logic allows
    }

    resetCamera(targetPosition = new THREE.Vector3(0, 0, 0)) {
        if (!this.controls) return;

        // Default Offset (Diagonal top-down)
        let offset = new THREE.Vector3(4, 4, 4);

        // Calculate dynamic offset based on build size if in builder/simulate mode
        // Only apply if NOT in MP mode to avoid overriding specific competitive camera angles
        if (this.gameMode !== 'height_challenge_mp' && this.builder && this.builder.placedParts.length > 0) {
            const bounds = this.calculateBuildBounds();
            if (bounds) {
                const size = new THREE.Vector3();
                bounds.getSize(size);
                const maxDim = Math.max(size.x, size.y, size.z);
                const minDistance = 6.0; 
                const desiredDistance = Math.max(minDistance, maxDim * 1.5 + 5.0);
                offset.set(1, 1, 1).normalize().multiplyScalar(desiredDistance);
            }
        }

        // Multiplayer logic overrides
        if (this.gameMode === 'height_challenge_mp') {
            const isHost = this.mpClient && this.mpClient.isHost;
            
            if (isHost) {
                // Look +X: Camera BEHIND (-X). Distance halved from 30 to 15.
                offset.set(-15, 5, 0); 
            } else {
                // Look -X: Camera BEHIND (+X). Distance halved from 30 to 15.
                offset.set(15, 5, 0);
            }
        }

        this.camera.position.copy(targetPosition).add(offset);
        this.controls.target.copy(targetPosition);
        this.controls.update();
    }

    onLoadComplete() {
        const screen = document.getElementById('load-screen');
        if (screen) screen.classList.add('loading-active');

        // Hide spinner
        const spinner = document.querySelector('.loader-container');
        if (spinner) spinner.classList.add('hidden');

        // Trigger awesome READY! animation
        this.playReadyAnimation();

        // Show Start Prompt after animation
        setTimeout(() => {
            const prompt = document.getElementById('start-prompt');
            if (prompt) prompt.classList.remove('hidden');
        }, 800); // Show button after letters finish dropping

        // Bind Start
        const btn = document.getElementById('btn-enter-game');
        if (btn) {
            btn.onclick = () => {
                // Initialize Audio Context (User Gesture)
                this.audioManager.init();

                // Transition to background
                if (screen) {
                    screen.classList.remove('loading-active');
                    screen.classList.add('menu-active');
                }

                // Show Menu
                this.setMode('menu');
            };
        }
    }

    playReadyAnimation() {
        const loadTitle = document.getElementById('load-title');
        const loadingText = loadTitle?.querySelector('.loading-text');
        const readyText = loadTitle?.querySelector('.ready-text');
        const shockwave = loadTitle?.querySelector('.ready-shockwave');
        const loadContent = document.querySelector('.load-content');

        if (!loadTitle || !loadingText || !readyText) return;

        // Hide LOADING text
        loadingText.style.display = 'none';

        // Show READY text container
        readyText.style.display = 'inline-block';

        // Add screen flash effect
        if (loadContent) {
            loadContent.classList.add('flash');
        }

        // Trigger shockwave
        if (shockwave) {
            shockwave.classList.add('animate');
        }

        // Create particle burst
        this.createParticleBurst(loadTitle);

        // Animate each letter with stagger
        const letters = readyText.querySelectorAll('.ready-letter');
        letters.forEach((letter) => {
            letter.classList.add('animate');
        });

        // Add continuous glow after all letters dropped
        const totalDropTime = letters.length * 80 + 600; // stagger delay + animation duration
        setTimeout(() => {
            readyText.classList.add('complete');
        }, totalDropTime);
    }

    createParticleBurst(container) {
        const particleContainer = document.createElement('div');
        particleContainer.className = 'ready-particles';
        container.appendChild(particleContainer);

        // Create 20 particles bursting outward
        for (let i = 0; i < 20; i++) {
            const particle = document.createElement('div');
            particle.className = 'ready-particle';

            // Random direction and distance
            const angle = (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.5;
            const distance = 100 + Math.random() * 150;
            const tx = Math.cos(angle) * distance;
            const ty = Math.sin(angle) * distance;

            particle.style.setProperty('--tx', `${tx}px`);
            particle.style.setProperty('--ty', `${ty}px`);

            // Random colors
            const colors = ['#64ffda', '#00ffff', '#ff00ff', '#00ff88', '#ffffff'];
            particle.style.background = colors[Math.floor(Math.random() * colors.length)];
            particle.style.boxShadow = `0 0 10px ${particle.style.background}, 0 0 20px ${particle.style.background}`;

            // Slight delay variation
            particle.style.animationDelay = `${Math.random() * 0.2}s`;

            particleContainer.appendChild(particle);
        }

        // Clean up particles after animation
        setTimeout(() => {
            particleContainer.remove();
        }, 2000);
    }

    async init() {
        // Initialize Ammo
        if (typeof Ammo !== 'undefined') {
            window.Ammo = await Ammo({
                locateFile: (path) => {
                    if (path.endsWith('.wasm')) {
                        return '/jonsgames/libs/ammo/ammo.wasm.wasm';
                    }
                    return path;
                }
            });
            console.log('Ammo.js initialized');
        }

        // Register Game Modes with the new architecture
        this._registerGameModes();

        // Setup event listeners for the new architecture
        this._setupEventBusListeners();

        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setClearColor(0x000000); // Darker background for bloom/neon

        // Enable Shadows - VSM provides smooth gradients
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.VSMShadowMap;

        // Enable proper PBR rendering
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.0;
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;

        this.container.appendChild(this.renderer.domElement);

        this.postProcessor = new PostProcessor(this.scene, this.camera, this.renderer, window.innerWidth, window.innerHeight);

        // Camera setup for MP wall view
        // Look at wall (X=15) from offset (-30)
        this.camera.position.set(-30, 10, 0);
        this.camera.lookAt(15, 5, 0);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
        dirLight.position.set(50, 80, 50);
        dirLight.castShadow = true;
        // Higher resolution shadow map for smoother edges
        dirLight.shadow.mapSize.width = 4096;
        dirLight.shadow.mapSize.height = 4096;
        dirLight.shadow.camera.near = 1;
        dirLight.shadow.camera.far = 300;
        // Larger frustum to cover the full 150x150 play area
        dirLight.shadow.camera.left = -100;
        dirLight.shadow.camera.right = 100;
        dirLight.shadow.camera.top = 100;
        dirLight.shadow.camera.bottom = -100;
        // VSM shadow settings
        dirLight.shadow.bias = -0.0001;
        dirLight.shadow.normalBias = 0.02;
        dirLight.shadow.blurSamples = 25;
        dirLight.shadow.radius = 4;
        this.scene.add(dirLight);
        // Add light target to scene so it can be updated dynamically
        this.scene.add(dirLight.target);
        this.dirLight = dirLight;

        // Add environment map for PBR reflections
        const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        pmremGenerator.compileEquirectangularShader();

        // Create a brighter environment with clear highlights for reflections
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0x333333); // Darker gray background so reflections pop

        // Use visible geometry for lights so they appear in the environment map
        // Top Light
        const topLightGeo = new THREE.PlaneGeometry(10, 10);
        const topLightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const topLight = new THREE.Mesh(topLightGeo, topLightMat);
        topLight.position.set(0, 10, 0);
        topLight.lookAt(0, 0, 0);
        envScene.add(topLight);

        // Side Light 1 (Cool)
        const sideLight1Geo = new THREE.PlaneGeometry(8, 8);
        const sideLight1Mat = new THREE.MeshBasicMaterial({ color: 0xaaccff });
        const sideLight1 = new THREE.Mesh(sideLight1Geo, sideLight1Mat);
        sideLight1.position.set(10, 5, 10);
        sideLight1.lookAt(0, 0, 0);
        envScene.add(sideLight1);

        // Side Light 2 (Warm)
        const sideLight2Geo = new THREE.PlaneGeometry(8, 8);
        const sideLight2Mat = new THREE.MeshBasicMaterial({ color: 0xffccaa });
        const sideLight2 = new THREE.Mesh(sideLight2Geo, sideLight2Mat);
        sideLight2.position.set(-10, 5, -10);
        sideLight2.lookAt(0, 0, 0);
        envScene.add(sideLight2);

        // Generate environment map
        const renderTarget = pmremGenerator.fromScene(envScene);
        this.scene.environment = renderTarget.texture;
        this.scene.environmentIntensity = 1.0;

        pmremGenerator.dispose();

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.zoomSpeed = 0.6; // Smoother zoom

        // Initialize environment system
        this.initEnvironment('grid'); // Start with grid environment by default
        
        this.createRemoteRenderToggle();

        // Environment switcher (if UI element exists)
        const envSelect = document.getElementById('environment-select');
        if (envSelect) {
            envSelect.value = this.currentEnvironmentType;
            envSelect.addEventListener('change', (e) => {
                this.switchEnvironment(e.target.value);
            });
        }

        window.addEventListener('resize', () => this.onWindowResize(), false);
        
        // Mode Buttons
        this.btnEditor = document.getElementById('btn-editor');
        this.btnBuilder = document.getElementById('btn-builder');
        this.btnSimulate = document.getElementById('btn-simulate');
        this.btnActionMain = document.getElementById('btn-action-main');
        this.btnQuitToMenuGlobal = document.getElementById('btn-quit-to-menu-global');

        this.btnEditor.onclick = () => this.setMode('editor');
        this.btnBuilder.onclick = () => this.setMode('builder');
        this.btnSimulate.onclick = () => this.setMode('simulate');
        
        if (this.btnActionMain) {
            this.btnActionMain.onclick = () => {
                if (this.mode === 'builder') {
                    this.setMode('simulate');
                } else if (this.mode === 'simulate') {
                    this.setMode('builder');
                }
            };
        }

        if (this.btnQuitToMenuGlobal) {
            this.btnQuitToMenuGlobal.onclick = () => {
                this.resetGameSession();
                this.setMode('menu');
            };
        }

        const btnResetBuild = document.getElementById('btn-reset-build');
        const confirmResetModal = document.getElementById('confirm-reset-modal');
        const btnConfirmReset = document.getElementById('btn-confirm-reset');
        const btnCancelReset = document.getElementById('btn-cancel-reset');

        if (btnResetBuild && confirmResetModal) {
            btnResetBuild.onclick = () => {
                confirmResetModal.classList.remove('hidden');
            };

            if (btnConfirmReset) {
                btnConfirmReset.onclick = () => {
                    if (this.builder) {
                        this.builder.clearBuild();
                    }
                    confirmResetModal.classList.add('hidden');
                };
            }

            if (btnCancelReset) {
                btnCancelReset.onclick = () => {
                    confirmResetModal.classList.add('hidden');
                };
            }
        }

        window.addEventListener('keydown', (e) => {
            if (e.target.tagName === 'INPUT') return; // Don't delete while typing

            // Prevent space bar from scrolling or clicking focused buttons
            if (e.code === 'Space') {
                e.preventDefault();
            }

            if (e.key === 'Escape') {
                if (this.mode === 'editor' && this.editor.selectedSocketIndex !== -1) {
                    this.editor.deselectSocket();
                } else {
                    this.deselectPart();
                }
            }

            if (this.mode === 'editor' && (e.key === 'Delete' || e.key === 'Backspace')) {
                if (this.editor.selectedSocketIndex !== -1) {
                    this.editor.deleteSelectedSocket();
                }
            }
        });

        await this.partManager.loadParts();

        this.currentPreviewY = window.innerHeight / 2;
        this.targetPreviewY = window.innerHeight / 2;

        this.populatePalette();

        this.onLoadComplete();

        this.animate();
    }

    calculateBuildBounds() {
        if (!this.builder || this.builder.placedParts.length === 0) return null;
        
        const box = new THREE.Box3();
        let hasParts = false;
        this.builder.placedParts.forEach(p => {
             if(p.mesh) {
                 box.expandByObject(p.mesh);
                 hasParts = true;
             }
        });
        
        return hasParts ? box : null;
    }

    // Multiplayer callbacks
    onMultiplayerGameCreated(code) {
        const codeDisplay = document.getElementById('display-room-code');
        if (codeDisplay) codeDisplay.innerText = code;
    }

    startMultiplayerMatch(settings) {
        this.mpMatchActive = true;
        this.mpSettings = settings || {};

        // Update score display title for multiplayer
        const scoreModeTitle = document.getElementById('score-mode-title');
        if (scoreModeTitle) {
            scoreModeTitle.textContent = 'Multiplayer Altitude Challenge';
        }

        // Emit event for InstructionManager and other listeners
        eventBus.emit(Events.MP_MATCH_STARTED, {
            settings: this.mpSettings,
            subMode: this.mpSettings.subMode || 'standard'
        });

        // Refresh Builder UI state now that we have settings
        if (this.mode === 'builder' && this.builder) {
            this.builder.updateGameModeState();
        }

        // Reset the build for a fair start
        if (this.builder) {
            this.builder.clearBuild();
        }

        // Reset scores
        if (this.simulator) {
            this.simulator.resetScores();
        }
        if (this.mpClient) {
            this.mpClient.resetScores();
        }
        this.updateMultiplayerScoreboard();
        
        // Timer Logic
        if (this.mpSettings.timerDuration === 0) {
             this.mpTimer = Infinity;
        } else {
             this.mpTimer = this.mpSettings.timerDuration || 180;
        }

        this.updateMultiplayerTimerUI();
    }

    updateMultiplayerTimer(dt) {
        if (!this.mpMatchActive) return;
        
        // High Achiever Win Condition Check
        if (this.mpSettings && this.mpSettings.subMode === 'high_achiever') {
            const target = this.mpSettings.targetScore || 10000;
            
            // Check Local
            let localScore = 0;
            if (this.simulator) {
                localScore = Math.max(this.simulator.bestBankedScore, this.simulator.currentRunPeakScore);
            }
            
            if (localScore >= target) {
                // Local Win
                this.endMultiplayerMatch('victory');
                return;
            }

            // Check Remote
            if (this.mpClient && this.mpClient.remoteHighScore >= target) {
                // Remote Win
                this.endMultiplayerMatch('defeat');
                return;
            }
        }

        if (this.mpTimer !== Infinity) {
            this.mpTimer -= dt;
            if (this.mpTimer <= 0) {
                this.mpTimer = 0;
                this.endMultiplayerMatch();
            }
        } else {
            // Infinite timer logic? Maybe count up?
            // For now, just do nothing, game continues until someone quits or wins by score
        }
        this.updateMultiplayerTimerUI();
    }
    
    endMultiplayerMatch(forceResult = null) {
        this.mpMatchActive = false;

        // Show Game Over Modal (has its own overlay styling)
        const modal = document.getElementById('mp-game-over-modal');
        const localScoreEl = document.getElementById('final-local-score');
        const remoteScoreEl = document.getElementById('final-remote-score');
        const msgEl = document.getElementById('mp-result-message');
        
        // Get scores
        let localScore = 0;
        if (this.simulator) {
            // Use the best banked score for the final result
            localScore = Math.max(this.simulator.bestBankedScore, this.simulator.currentRunPeakScore); 
        }
        
        const remoteScore = this.mpClient.remoteHighScore;
        
        if (localScoreEl) localScoreEl.innerText = Math.floor(localScore);
        if (remoteScoreEl) remoteScoreEl.innerText = Math.floor(remoteScore);
        
        if (msgEl) {
            let result = "DRAW";
            if (forceResult) {
                if (forceResult === 'victory') result = "VICTORY";
                else if (forceResult === 'defeat') result = "DEFEAT";
            } else {
                if (localScore > remoteScore) result = "VICTORY";
                else if (remoteScore > localScore) result = "DEFEAT";
            }

            if (result === "VICTORY") {
                msgEl.innerText = "VICTORY";
                msgEl.style.color = "#64ffda";
                if (this.audioManager) this.audioManager.playVictoryRiff(localScore);
            } else if (result === "DEFEAT") {
                msgEl.innerText = "DEFEAT";
                msgEl.style.color = "#ff5555";
            } else {
                msgEl.innerText = "DRAW";
                msgEl.style.color = "#ffffff";
            }
        }
        
        if (modal) {
            modal.classList.remove('hidden');
        }

        // Bind return button
        const btnReturn = document.getElementById('btn-mp-menu');
        if (btnReturn) {
            btnReturn.onclick = () => {
                modal.classList.add('hidden');
                
                this.resetGameSession();
                this.setMode('menu');
            };
        }

        const btnClose = document.getElementById('btn-mp-close');
        if (btnClose) {
            // Logic for "Free Fly"
            btnClose.onclick = () => {
                modal.classList.add('hidden');
                // Player stays in the world, can fly around
            };
        }
    }

    updateMultiplayerTimerUI() {
        const timerEl = document.getElementById('mp-timer');
        if (timerEl) {
            if (this.mpTimer === Infinity) {
                timerEl.innerText = "NO LIMIT";
                timerEl.style.color = '#64ffda';
            } else {
                const minutes = Math.floor(this.mpTimer / 60);
                const seconds = Math.floor(this.mpTimer % 60);
                timerEl.innerText = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
                
                if (this.mpTimer < 10) timerEl.style.color = '#ff0000';
                else if (this.mpTimer < 30) timerEl.style.color = '#ffaa00';
                else timerEl.style.color = '#ff00ff';
            }
        }
    }

    onMultiplayerRoomJoined(code, isHost) {
        // Close modal
        document.getElementById('mp-menu-modal').classList.add('hidden');
        document.getElementById('modal-overlay').classList.add('hidden'); // Just in case
        
        this.audioManager.init();

        // Switch to Multiplayer Mode using the manager to ensure correct UI config
        this.switchGameMode('height_challenge_mp', { isHost: isHost }).then(() => {
            this.setMode('builder');
        });
        
        // Show MP Scoreboard
        const mpBoard = document.getElementById('mp-scoreboard');
        if (mpBoard) mpBoard.classList.remove('hidden');
        
        this.showNotification(`Joined Room: ${code}`);
        
        if (this.environment) {
            // Enable divider wall
            // Assuming environment has a method or we can add it directly to scene
             if (this.environment.enableMultiplayerDivider) {
                this.environment.enableMultiplayerDivider();
             }
        }
    }

    updateMultiplayerScoreboard() {
        const remoteScoreEl = document.getElementById('score-remote-best');
        if (remoteScoreEl) {
            remoteScoreEl.innerText = Math.floor(this.mpClient.remoteHighScore).toLocaleString();
        }
        
        // Local score is usually updated by Simulator, but we can sync here too
        if (this.simulator) {
            const localBestEl = document.getElementById('score-local-best');
            if (localBestEl) {
                localBestEl.innerText = Math.floor(this.simulator.bestBankedScore).toLocaleString();
            }
        }
    }

    showNotification(text, duration = 3000, type = 'info') {
        const area = document.getElementById('notification-area');
        if (!area) return;
        
        const notif = document.createElement('div');
        notif.className = 'panel' + (type === 'error' ? ' notification-error' : '');
        notif.style.padding = '15px 30px';
        if (type !== 'error') notif.style.borderLeft = '4px solid #64ffda';
        notif.style.animation = type === 'error' ? 'fadeIn 0.3s ease-out, shake 0.3s ease-in-out' : 'fadeIn 0.3s ease-out';
        notif.style.transition = 'opacity 0.3s ease-out, transform 0.3s ease-out';
        notif.style.color = '#fff';
        notif.style.fontSize = '1.2rem';
        notif.style.fontWeight = 'bold';
        notif.style.letterSpacing = '2px';
        notif.style.textShadow = '0 0 10px rgba(0,0,0,0.5)';
        notif.innerText = text.toUpperCase();
        
        area.appendChild(notif);
        
        setTimeout(() => {
            notif.style.opacity = '0';
            notif.style.transform = 'translateY(-20px)';
            setTimeout(() => notif.remove(), 300);
        }, duration);
    }

    populatePalette() {
        const palette = document.getElementById('part-palette');
        palette.className = ''; // Remove default 'palette-grid' class to allow sections
        palette.innerHTML = '';
        const names = this.partManager.getAllPartNames();
        
        // 1. Group by category dynamically
        const categories = {};
        
        const displayNames = {
            'hull': 'Hulls',
            'thruster': 'Thrusters',
            'suspension': 'Shock Absorbers',
            'landing_skid': 'Landing Gear',
            'fuel_tank': 'Fuel Tanks'
        };

        names.forEach(name => {
            const def = this.partManager.getPart(name);
            const cat = def.category || 'hull';
            if (!categories[cat]) categories[cat] = [];
            categories[cat].push(name);
        });

        // 2. Render Categories
        const order = ['hull', 'landing_skid', 'fuel_tank', 'thruster', 'suspension'];
        const sortedKeys = Object.keys(categories).sort((a, b) => {
            const ia = order.indexOf(a);
            const ib = order.indexOf(b);
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
            return a.localeCompare(b);
        });

        for (const catName of sortedKeys) {
            const partNames = categories[catName];
            if (partNames.length === 0) continue;

            const displayName = displayNames[catName] || (catName.charAt(0).toUpperCase() + catName.slice(1));

            // Header
            const sectionHeader = document.createElement('div');
            sectionHeader.className = 'palette-category-header';
            sectionHeader.innerText = displayName;
            
            // Content Container
            const sectionContent = document.createElement('div');
            sectionContent.className = 'palette-category-content palette-grid'; 
            
            // Toggle Logic
            sectionHeader.addEventListener('click', () => {
                sectionContent.classList.toggle('collapsed');
                sectionHeader.classList.toggle('collapsed');
            });

            // Start all categories collapsed except Hulls
            if (catName !== 'hull') {
                sectionContent.classList.add('collapsed');
                sectionHeader.classList.add('collapsed');
            }

            // Populate Items
            partNames.forEach(name => {
                const div = document.createElement('div');
                div.className = 'palette-item';
                div.dataset.name = name;
                
                const partDef = this.partManager.getPart(name);
                const thumbUrl = this.thumbRenderer.render(partDef.mesh);
                
                const img = document.createElement('img');
                img.src = thumbUrl;
                img.title = partDef.displayName || name;
                div.appendChild(img);

                div.addEventListener('mouseenter', () => {
                    const rect = div.getBoundingClientRect();
                    this.targetPreviewY = rect.top + (rect.height / 2);
                    this.updatePreview(name, thumbUrl);
                });

                div.addEventListener('mouseleave', () => {
                    document.getElementById('part-preview-panel').classList.add('preview-hidden');
                });

                div.addEventListener('mousedown', (e) => {
                    e.stopPropagation();
                    Array.from(palette.querySelectorAll('.palette-item')).forEach(c => c.classList.remove('active'));
                    div.classList.add('active');
                    this.onPartSelected(name);
                });
                sectionContent.appendChild(div);
            });

            palette.appendChild(sectionHeader);
            palette.appendChild(sectionContent);
        }
    }

    updatePreview(name, thumbUrl) {
        const previewPanel = document.getElementById('part-preview-panel');
        const previewImg = document.getElementById('preview-image');
        const previewTitle = document.getElementById('preview-title');
        const previewDesc = document.getElementById('preview-description');
        const previewStats = document.getElementById('preview-stats');

        if (previewPanel && previewImg) {
            const partDef = this.partManager.getPart(name);
            if (!partDef) return;

            previewPanel.classList.remove('preview-hidden');
            previewImg.src = thumbUrl;
            previewTitle.innerText = partDef.displayName || name;
            previewDesc.innerText = partDef.description || "";
            
            // Build stats
            let statsHtml = `<span>Mass: ${partDef.mass}</span>`;
            if (partDef.category === 'thruster') {
                statsHtml += `<span>Max Thrust: ${partDef.maxThrust || partDef.thrust}</span>`;
            }
            if (partDef.category === 'fuel_tank') {
                statsHtml += `<span>Fuel: ${partDef.fuelMass}L</span>`;
            }
            previewStats.innerHTML = statsHtml;
        }
    }

    deselectPart() {
        this.selectedPartName = null;
        // Update Palette UI
        const palette = document.getElementById('part-palette');
        Array.from(palette.querySelectorAll('.palette-item')).forEach(c => c.classList.remove('active'));
        
        // Hide preview
        document.getElementById('part-preview-panel').classList.add('preview-hidden');

        if (this.mode === 'editor') this.editor.selectPart(null);
        if (this.mode === 'builder') this.builder.hideDetails();
        if (this.mode === 'builder') this.builder.selectPart(null);
    }

    onPartSelected(name) {
        this.selectedPartName = name;
        
        // Update Preview
        const partDef = this.partManager.getPart(name);
        if (partDef) {
            const thumbUrl = this.thumbRenderer.render(partDef.mesh);
            this.updatePreview(name, thumbUrl);
        }

        if (this.mode === 'editor') {
            this.editor.selectPart(name);
        } else if (this.mode === 'builder') {
            this.builder.selectPart(name);
        }
    }

    setMode(modeName, force = false) {
        if (this.mode === modeName && !force) return;

        // Initialize Audio context if needed (on user interaction)
        this.audioManager.init();

        // Audio Logic
        if (modeName === 'builder') {
            if (this.gameMode === 'height_challenge' || this.gameMode === 'height_challenge_mp') {
                this.audioManager.startBuilderMusic();
            } else {
                this.audioManager.stopAll(); // Silence for sandbox/editor for now unless requested
            }
        } else if (modeName === 'simulate') {
            if (this.gameMode === 'height_challenge' || this.gameMode === 'height_challenge_mp') {
                this.audioManager.startSimMusic();
            } else {
                this.audioManager.stopAll();
            }
        } else if (modeName === 'menu') {
            this.audioManager.stopAll();
        }

        // Cleanup previous mode
        if (this.mode === 'editor') this.editor.exit();
        if (this.mode === 'builder') this.builder.exit();
        if (this.mode === 'simulate') this.simulator.exit();
        if (this.mode === 'menu') this.mainMenu.hide();

        this.mode = modeName;

        // Load screen visibility
        const loadScreen = document.getElementById('load-screen');
        const settingsPanel = document.getElementById('bottom-left-settings');
        if (loadScreen) {
            if (modeName === 'menu') {
                loadScreen.classList.remove('hidden');
                loadScreen.classList.add('menu-active');
                if (settingsPanel) settingsPanel.classList.remove('hidden');
            } else {
                loadScreen.classList.add('hidden');
                if (settingsPanel) settingsPanel.classList.add('hidden');
            }
        }

        // Cleanup MP divider if leaving MP context (or just always try to disable it if not in MP mode)
        // If we are in menu, disable it.
        // If we are in single player, disable it.
        if (this.environment && this.environment.disableMultiplayerDivider) {
             if (this.gameMode !== 'height_challenge_mp') {
                 this.environment.disableMultiplayerDivider();
             }
        }
        
        // Toggle MP Remote Render Button
        if (this.btnRemoteRenderToggle) {
            if (this.gameMode === 'height_challenge_mp' && (modeName === 'builder' || modeName === 'simulate')) {
                this.btnRemoteRenderToggle.classList.remove('hidden');
            } else {
                this.btnRemoteRenderToggle.classList.add('hidden');
            }
        }

        // Update UI Visibility
        document.getElementById('main-menu').classList.add('hidden');
        document.getElementById('mode-selector').classList.add('hidden');
        document.getElementById('editor-controls').classList.add('hidden');
        document.getElementById('builder-controls').classList.add('hidden');
        document.getElementById('simulate-controls').classList.add('hidden');
        document.getElementById('palette-panel').classList.add('hidden');
        document.getElementById('part-preview-panel').classList.add('preview-hidden');
        
        const scoreDisplay = document.getElementById('score-display');
        scoreDisplay.classList.add('hidden');
        
        const mpBoard = document.getElementById('mp-scoreboard');
        if (mpBoard) mpBoard.classList.add('hidden');
        
        const globalControls = document.getElementById('global-controls');
        const btnResetSim = document.getElementById('btn-reset-sim');
        const btnResetBuild = document.getElementById('btn-reset-build');
        const btnQuitGlobal = document.getElementById('btn-quit-to-menu-global');

        // Global Quit to Menu visibility
        if (modeName === 'menu') {
            globalControls.classList.add('hidden');
        } else {
            globalControls.classList.remove('hidden');
        }

        if (modeName === 'menu') {
            this.mainMenu.show();
        } else if (modeName === 'editor') {
            document.getElementById('mode-selector').classList.remove('hidden');
            document.getElementById('editor-controls').classList.remove('hidden');
            document.getElementById('palette-panel').classList.remove('hidden');
            this.editor.enter();
        } else if (modeName === 'builder') {
            if (this.gameMode === 'sandbox') {
                document.getElementById('mode-selector').classList.remove('hidden');
                scoreDisplay.classList.add('hidden');
            } else {
                scoreDisplay.classList.remove('hidden');
                this.btnActionMain.innerText = 'LAUNCH';
                this.btnActionMain.classList.remove('hidden');
                if (btnResetSim) btnResetSim.classList.add('hidden');
                if (btnResetBuild) btnResetBuild.classList.remove('hidden');
            }

            // Centralized Camera Reset
            let spawnTarget = new THREE.Vector3(0, 0, 0);
            if (this.gameMode === 'height_challenge_mp') {
                const mpBoard = document.getElementById('mp-scoreboard');
                if (mpBoard) mpBoard.classList.remove('hidden');
                
                // Determine Spawn Point
                if (this.mpClient && this.mpClient.isHost) {
                    spawnTarget.set(50, 0, 0);
                } else {
                    spawnTarget.set(100, 0, 0);
                }
            }
            
            // If returning to builder with existing parts, focus on root part
            if (this.builder && this.builder.placedParts.length > 0) {
                const root = this.builder.placedParts.find(p => p.isRoot);
                if (root && root.mesh) {
                    spawnTarget.copy(root.mesh.position);
                }
            }

            this.resetCamera(spawnTarget);

            document.getElementById('builder-controls').classList.remove('hidden');
            document.getElementById('palette-panel').classList.remove('hidden');
            this.builder.enter();
        } else if (modeName === 'simulate') {
            if (this.gameMode === 'sandbox') {
                document.getElementById('mode-selector').classList.remove('hidden');
                scoreDisplay.classList.add('hidden');
            } else {
                scoreDisplay.classList.remove('hidden');
                this.btnActionMain.innerText = 'EDIT BUILD';
                this.btnActionMain.classList.remove('hidden');
                if (btnResetSim) btnResetSim.classList.remove('hidden');
                if (btnResetBuild) btnResetBuild.classList.add('hidden');
            }

            if (this.gameMode === 'height_challenge_mp') {
                const mpBoard = document.getElementById('mp-scoreboard');
                if (mpBoard) mpBoard.classList.remove('hidden');
            }

            document.getElementById('simulate-controls').classList.remove('hidden');
            this.simulator.enter();
        }

        // Object Visibility
        if (this.mode === 'editor') {
            this.builder.placedParts.forEach(p => p.mesh.visible = false);
            if (this.remoteShipRoot) this.remoteShipRoot.visible = false;
        } else if (this.mode === 'builder') {
            this.builder.placedParts.forEach(p => p.mesh.visible = true);
            if (this.remoteShipRoot && this.remoteShipRoot.children.length > 0) this.remoteShipRoot.visible = true;
        } else if (this.mode === 'simulate') {
            this.builder.placedParts.forEach(p => p.mesh.visible = false);
            if (this.remoteShipRoot && this.remoteShipRoot.children.length > 0) this.remoteShipRoot.visible = true;
        }

        // Highlight Buttons
        const modeButtons = {
            'editor': document.getElementById('btn-editor'),
            'builder': document.getElementById('btn-builder'),
            'simulate': document.getElementById('btn-simulate')
        };
        Object.values(modeButtons).forEach(btn => btn && btn.classList.remove('active'));
        if (modeButtons[modeName]) modeButtons[modeName].classList.add('active');

        // Re-select current part for the new mode
        if (this.selectedPartName && modeName !== 'simulate' && modeName !== 'menu') {
            this.onPartSelected(this.selectedPartName);
        }

        // Get UI config from GameModeManager
        const uiConfig = this.getGameModeConfig('ui') || {};

        // Emit view mode change event for InstructionManager and other listeners
        eventBus.emit(Events.VIEW_MODE_DID_ENTER, {
            viewMode: modeName,
            gameMode: this.gameMode,
            ...uiConfig
        });
    }

    startGame(gameMode) {
        console.log('Starting Game Mode:', gameMode);

        this.audioManager.init();

        // Use new GameModeManager if the mode is registered
        if (gameModeManager.hasMode(gameMode)) {
            // Switch using new architecture
            this.switchGameMode(gameMode).then(() => {
                // Clear build for fair start in challenge modes
                if (gameMode === 'height_challenge' || gameMode === 'story') {
                    if (this.builder) {
                        this.builder.clearBuild();
                    }
                }

                // Set initial view mode (if mode specifies one)
                const currentMode = gameModeManager.getCurrentMode();
                const initialViewMode = currentMode?.getInitialViewMode?.() ?? 'builder';
                if (initialViewMode) {
                    this.setMode(initialViewMode);
                }
                // If initialViewMode is null, the mode manages its own view mode
            });
        } else {
            // Fallback to legacy behavior
            this.gameMode = gameMode;

            if (gameMode === 'height_challenge') {
                if (this.simulator) {
                    this.simulator.resetScores();
                }
                this.setMode('builder');
            } else {
                this.setMode('builder');
            }
        }
    }

    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();

        this.uiCamera.left = window.innerWidth / -2;
        this.uiCamera.right = window.innerWidth / 2;
        this.uiCamera.top = window.innerHeight / 2;
        this.uiCamera.bottom = window.innerHeight / -2;
        this.uiCamera.updateProjectionMatrix();

        this.renderer.setSize(window.innerWidth, window.innerHeight);
        if (this.postProcessor) this.postProcessor.setSize(window.innerWidth, window.innerHeight);
    }

    initEnvironment(type) {
        // Dispose existing environments
        if (this.gridEnvironment) {
            if (this.gridEnvironment.mesh) this.scene.remove(this.gridEnvironment.mesh);
        }
        if (this.spaceEnvironment) {
            this.spaceEnvironment.dispose();
        }

        this.currentEnvironmentType = type;

        if (type === 'grid') {
            this.gridEnvironment = new Environment(this.scene);
            this.environment = this.gridEnvironment;
            this.spaceEnvironment = null;
        } else if (type === 'space') {
            this.spaceEnvironment = new SpaceEnvironment(this.scene, 'space');
            this.environment = this.spaceEnvironment;
            this.gridEnvironment = null;
        } else if (type === 'nebula') {
            this.spaceEnvironment = new SpaceEnvironment(this.scene, 'nebula');
            this.environment = this.spaceEnvironment;
            this.gridEnvironment = null;
        }

        // Notify simulator of environment change (nebula uses same physics as space)
        if (this.simulator) {
            this.simulator.currentEnvironment = (type === 'grid') ? 'grid' : 'space';
        }

        if (this.gameMode === 'height_challenge_mp' && this.environment && this.environment.enableMultiplayerDivider) {
             this.environment.enableMultiplayerDivider();
        }
    }

    switchEnvironment(type) {
        if (type === this.currentEnvironmentType) return;

        // Clean up current environment
        if (this.currentEnvironmentType === 'grid' && this.gridEnvironment) {
            if (this.gridEnvironment.mesh) this.scene.remove(this.gridEnvironment.mesh);
            this.gridEnvironment = null;
        } else if ((this.currentEnvironmentType === 'space' || this.currentEnvironmentType === 'nebula') && this.spaceEnvironment) {
            this.spaceEnvironment.dispose();
            this.spaceEnvironment = null;
        }

        // Initialize new environment
        this.initEnvironment(type);

        // Update UI select if exists
        const envSelect = document.getElementById('environment-select');
        if (envSelect) envSelect.value = type;
    }

    animate() {
        requestAnimationFrame(() => this.animate());

        const dt = this.clock.getDelta();
        const time = this.clock.getElapsedTime();

        this.controls.update();

        // Update current game mode (for cinematic sequences, timers, etc.)
        gameModeManager.update(dt);

        if (this.mpMatchActive) {
            this.updateMultiplayerTimer(dt);
        }
        
        // Animate Holograms
        if (this.hologramMaterials.length > 0) {
            this.hologramMaterials.forEach(mat => {
                if (mat.uniforms && mat.uniforms.time) {
                    mat.uniforms.time.value = time;
                }
            });
        }

        // Update Preview Panel Position (Lerp)
        const previewPanel = document.getElementById('part-preview-panel');
        if (previewPanel && !previewPanel.classList.contains('preview-hidden')) {
            // Smoothly interpolate current Y to target Y
            const lerpFactor = 0.1;
            this.currentPreviewY = THREE.MathUtils.lerp(this.currentPreviewY, this.targetPreviewY, lerpFactor);
            
            // Clamp to screen bounds to keep it fully visible
            const panelHeight = previewPanel.clientHeight || 150;
            const minTop = 10;
            const maxTop = window.innerHeight - panelHeight - 10;
            const clampedY = Math.max(minTop, Math.min(maxTop, this.currentPreviewY - (panelHeight / 2)));
            
            previewPanel.style.top = `${clampedY}px`;
        }

        // Update environment based on type
        if (this.environment) {
            if (this.currentEnvironmentType === 'space' || this.currentEnvironmentType === 'nebula') {
                this.environment.update(time, this.camera);
            } else {
                this.environment.update(time);
            }
        }

        this.updateRemoteInterpolation(dt);
        
        // Update Remote Thrusters
        if (this.remoteThrusters.length > 0) {
            // Infer upward velocity from main cluster movement
            let verticalSpeed = 0;
            if (this.remoteClusters.length > 0) {
                // Just use the first cluster for approximation
                const c = this.remoteClusters[0];
                if (c.lastY !== undefined) {
                    verticalSpeed = (c.targetPos.y - c.lastY) / dt;
                }
                c.lastY = c.targetPos.y;
            }
            
            // Smoothed intensity based on upward movement
            // const targetIntensity = verticalSpeed > 0.5 ? 1.0 : (verticalSpeed < -0.5 ? 0.0 : 0.3);
            
            this.remoteThrusters.forEach(t => {
                let targetIntensity = 0.0;
                if (this.remoteActiveThrusterIds && t.partId !== undefined) {
                    if (this.remoteActiveThrusterIds.includes(t.partId)) {
                        targetIntensity = 1.0;
                    }
                }

                t.material.uniforms.uTime.value = time;
                t.material.uniforms.uIntensity.value = THREE.MathUtils.lerp(
                    t.material.uniforms.uIntensity.value, 
                    targetIntensity, 
                    0.2
                );

                // Emission Logic
                if (t.material.uniforms.uIntensity.value > 0.01 && this.remoteTrailSystem) {
                    const flameMesh = t.mesh;
                    // Calculate World Position
                    const worldPos = new THREE.Vector3();
                    flameMesh.getWorldPosition(worldPos);
                    
                    // Simple offset for emission point (behind thruster)
                    const offset = new THREE.Vector3(0, 1.0, 0); // Local Y is thrust direction
                    offset.applyQuaternion(flameMesh.parent.quaternion); // Apply parent rotation (Cluster Group)
                    // Note: This approximation assumes simple hierarchy. 
                    // Better:
                    const emitPos = new THREE.Vector3(0, 1.0, 0);
                    emitPos.applyMatrix4(flameMesh.matrixWorld);

                    // Velocity: Downward relative to thrust
                    const thrustDir = new THREE.Vector3(0, 0, 1).applyQuaternion(flameMesh.getWorldQuaternion(new THREE.Quaternion()));
                    const particleVel = thrustDir.clone().multiplyScalar(10.0 + Math.random() * 5.0);

                    // Add some ship velocity to particle? 
                    // We only have vertical speed approximation 'verticalSpeed'.
                    particleVel.y += verticalSpeed;

                    const color = new THREE.Color(0.2, 0.6, 1.0);
                    if (Math.random() > 0.8) color.setRGB(1, 1, 1);
                    
                    this.remoteTrailSystem.emit(emitPos, particleVel, color, 1);

                    if (this.remoteSmokeSystem && Math.random() < 0.5) {
                         const smokeVel = particleVel.clone().multiplyScalar(0.3);
                         const smokeColor = new THREE.Color(0.1, 0.1, 0.1);
                         this.remoteSmokeSystem.emit(emitPos, smokeVel, smokeColor, 1);
                    }
                }
            });
        }
        
        if (this.remoteTrailSystem) this.remoteTrailSystem.update(time);
        if (this.remoteSmokeSystem) this.remoteSmokeSystem.update(time);

        this.updateVisualDebris(dt);

        if (this.mode === 'editor') this.editor.update(dt);
        if (this.mode === 'builder') this.builder.update(dt);
        if (this.mode === 'simulate') this.simulator.update(dt);

        this.renderer.autoClear = false;
        this.renderer.clear();
        
        if (this.postProcessor) {
            this.postProcessor.render();
        } else {
            this.renderer.render(this.scene, this.camera);
        }

        this.renderer.clearDepth();
        this.renderer.render(this.uiScene, this.uiCamera);
    }

    // ============================================
    // New Architecture Methods
    // ============================================

    /**
     * Register all game modes with the GameModeManager
     */
    _registerGameModes() {
        gameModeManager.register(SandboxMode, 'sandbox');
        gameModeManager.register(HeightChallengeMode, 'height_challenge');
        gameModeManager.register(MultiplayerMode, 'height_challenge_mp');
        gameModeManager.register(StoryMode, 'story');
        gameModeManager.register(FlightTrainingMode, 'flight_training');

        console.log('[App] Game modes registered:', gameModeManager.getRegisteredModes());
    }

    /**
     * Setup event listeners for the new EventBus architecture
     */
    _setupEventBusListeners() {
        // Listen for game mode changes
        eventBus.on(Events.GAME_MODE_DID_ENTER, ({ mode }) => {
            console.log(`[App] Game mode entered: ${mode}`);
            // Update legacy gameMode property for backward compatibility
            this.gameMode = mode;
        });

        // Listen for view mode change requests
        eventBus.on(Events.VIEW_MODE_CHANGE_REQUEST, ({ viewMode, context, force }) => {
            this.setMode(viewMode, force);
        });

        // Listen for audio events
        eventBus.on(Events.AUDIO_PLAY_SFX, ({ sfx }) => {
            if (this.audioManager) {
                this.audioManager.playSfx(sfx);
            }
        });

        eventBus.on(Events.AUDIO_PLAY_MUSIC, ({ track }) => {
            if (this.audioManager) {
                if (track === 'builder') {
                    this.audioManager.startBuilderMusic();
                } else if (track === 'sim') {
                    this.audioManager.startSimMusic();
                }
            }
        });

        eventBus.on(Events.AUDIO_STOP_ALL, () => {
            if (this.audioManager) {
                this.audioManager.stopAll();
            }
        });

        // Listen for UI notifications
        eventBus.on(Events.UI_NOTIFICATION, ({ text, duration }) => {
            this.showNotification(text, duration);
        });

        // Listen for camera events
        eventBus.on(Events.CAMERA_RESET_REQUEST, ({ target }) => {
            const targetVec = target ? new THREE.Vector3(target.x, target.y, target.z) : new THREE.Vector3();
            this.resetCamera(targetVec);
        });

        // Forward simulation events for scoring
        // (Simulator will emit these, HeightChallengeScoring will listen)
    }

    /**
     * Switch game mode using the new architecture
     * @param {string} modeId - Game mode ID
     * @param {Object} context - Mode context
     */
    async switchGameMode(modeId, context = {}) {
        const success = await gameModeManager.switchTo(modeId, context);

        if (success) {
            // Update legacy property
            this.gameMode = modeId;

            // Get UI config from new mode and apply
            const uiConfig = gameModeManager.getModeConfig('ui');

            // Emit view mode enter event for UIManager
            eventBus.emit(Events.VIEW_MODE_DID_ENTER, {
                viewMode: this.mode,
                gameMode: modeId,
                ...uiConfig
            });
        }

        return success;
    }

    /**
     * Get current game mode configuration
     * @param {string} configType - 'builder' | 'simulator' | 'ui' | 'camera' | 'environment'
     * @returns {Object}
     */
    getGameModeConfig(configType) {
        return gameModeManager.getModeConfig(configType);
    }

    /**
     * Check if current game mode has a specific feature
     * @param {string} feature - Feature name
     * @returns {boolean}
     */
    hasGameModeFeature(feature) {
        return gameModeManager.hasFeature(feature);
    }

    /**
     * Emit an event to the EventBus
     * @param {string} event - Event name
     * @param {Object} data - Event data
     */
    emitEvent(event, data = {}) {
        eventBus.emit(event, data);
    }

    /**
     * Subscribe to an event
     * @param {string} event - Event name
     * @param {Function} callback - Handler
     * @returns {Function} Unsubscribe function
     */
    onEvent(event, callback) {
        return eventBus.on(event, callback);
    }
}
