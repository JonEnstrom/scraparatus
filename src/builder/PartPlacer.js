import * as THREE from 'three';
import { setupWeldMaterial } from './WeldMaterial.js';

export class PartPlacer {
    constructor(builder) {
        this.builder = builder;
        this.app = builder.app;
        this.scene = builder.scene;
        
        this.ghostMesh = null;
        this.currentPartName = null;
        this.sourceSocketIndex = 0;
        this.activeSnap = null; // { targetPart, targetSocket, sourceSocket, isFirstPart }
        
        this.targetGhostPos = new THREE.Vector3();
        this.targetGhostQuat = new THREE.Quaternion();
        this.ghostBottomOffset = 0;
        
        this.placementDelay = 0;
    }

    update(dt) {
        if (this.placementDelay > 0) {
            this.placementDelay -= dt;
        }
        
        if (this.ghostMesh) {
            this.ghostMesh.position.lerp(this.targetGhostPos, 0.25);
            this.ghostMesh.quaternion.slerp(this.targetGhostQuat, 0.25);
        }
    }

    selectPart(name) {
        if (this.ghostMesh) {
            this.scene.remove(this.ghostMesh);
            this.ghostMesh = null;
        }
        this.currentPartName = name;
        this.sourceSocketIndex = 0;
        this.builder.ui.updateInstructions();
        if (!name) return;
        
        this.builder.ui.hideDetails(); // Close details when picking a new part to place

        const partDef = this.app.partManager.getPart(name);
        if (!partDef) return;

        // Clone the mesh (Group or Mesh)
        this.ghostMesh = partDef.mesh.clone();
        
        // Calculate offset to make it stand on floor
        const bbox = new THREE.Box3().setFromObject(this.ghostMesh);
        this.ghostBottomOffset = -bbox.min.y;

        // Initialize position to ground under mouse if possible, else current camera target
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        const target = new THREE.Vector3();
        
        // Default Start Position
        let defaultX = 0;
        if (this.app.gameMode === 'height_challenge_mp' && this.app.mpClient) {
            defaultX = this.app.mpClient.isHost ? 50 : 100;
        }

        if (this.builder.raycaster.ray.intersectPlane(plane, target)) {
            this.targetGhostPos.copy(target);
        } else {
            this.targetGhostPos.set(defaultX, 0, 0);
        }

        // Apply floor offset
        this.targetGhostPos.y += this.ghostBottomOffset;

        this.targetGhostQuat.set(0,0,0,1);
        this.ghostMesh.position.copy(this.targetGhostPos);
        this.ghostMesh.quaternion.copy(this.targetGhostQuat);
        
        this.ghostMesh.visible = false; // Stay hidden for one frame to avoid flash at wrong pos
        
        // Apply ghost material to all sub-meshes
        this.ghostMesh.traverse((node) => {
            if (node.isMesh) {
                if (node.material) {
                    node.material = node.material.clone();
                    node.material.transparent = true;
                    node.material.opacity = 0.5;
                    node.material.emissive.setHex(0x440000); // Start as invalid (red)
                }
            }
        });

        this.scene.add(this.ghostMesh);
        this.updateGhostPlacement(); // Immediate update
    }

    updateGhostPlacement() {
        if (!this.ghostMesh) return;
        if (this.placementDelay > 0) {
            this.ghostMesh.visible = false;
            return;
        }

        const objects = this.builder.placedParts.map(p => p.mesh);
        const intersects = this.builder.raycaster.intersectObjects(objects, true);

        if (intersects.length > 0) {
            const hit = intersects[0];
            const targetPart = this.builder.findPartFromObject(hit.object); 
            if (targetPart) {
                this.ghostMesh.visible = true;
                
                // Calculate world normal to help filter valid sockets
                let worldNormal = null;
                if (hit.face && hit.face.normal) {
                    const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
                    worldNormal = hit.face.normal.clone().applyMatrix3(normalMatrix).normalize();
                }

                this.snapToPart(targetPart, hit.point, worldNormal);
                this.builder.selector.showLocalizedSockets(targetPart);
                return;
            }
        }
        
        // No valid snap target, use ground
        this.updateGroundGhost();
    }

    updateGroundGhost() {
        // If this is the first part, allow placement at default height (2.0)
        const isFirstPart = this.builder.placedParts.length === 0;
        const planeHeight = isFirstPart ? -2.0 : 0; // Negative because plane equation is (y + d = 0)

        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), planeHeight);
        const target = new THREE.Vector3();
        
        // Default target if raycast fails
        let defaultX = 0;
        if (this.app.gameMode === 'height_challenge_mp' && this.app.mpClient) {
            defaultX = (this.app.mpClient && this.app.mpClient.isHost) ? 50 : 100;
        }

        if (this.builder.raycaster.ray.intersectPlane(plane, target)) {
            this.targetGhostPos.copy(target);
        } else {
            // Looking at sky
            this.targetGhostPos.set(defaultX, 0, 0);
        }

        // Apply floor offset
        if (this.ghostBottomOffset !== undefined) {
            this.targetGhostPos.y += this.ghostBottomOffset;
        }

        // --- MP CONSTRAINT LOGIC ---
        if (this.app.gameMode === 'height_challenge_mp' && this.app.mpClient) {
            const isHost = this.app.mpClient.isHost;
            const WALL_X = 75;
            const PADDING = 5;

            if (isHost) {
                if (this.targetGhostPos.x > WALL_X - PADDING) {
                    this.targetGhostPos.x = WALL_X - PADDING;
                }
            } else {
                if (this.targetGhostPos.x < WALL_X + PADDING) {
                    this.targetGhostPos.x = WALL_X + PADDING;
                }
            }
        }
        // ---------------------------

        this.ghostMesh.visible = true;
        this.targetGhostQuat.set(0, 0, 0, 1);

        if (isFirstPart) {
            // First part: valid placement (green)
            this.activeSnap = { isFirstPart: true }; 
            
            // Re-validate against MP constraints for coloring
            let isValidMP = true;
            if (this.app.gameMode === 'height_challenge_mp' && this.app.mpClient) {
                const isHost = this.app.mpClient.isHost;
                if (isHost && this.targetGhostPos.x > 70) isValidMP = false;
                if (!isHost && this.targetGhostPos.x < 80) isValidMP = false;
            }
            
            const color = isValidMP ? 0x004400 : 0x440000;

            this.ghostMesh.traverse((node) => {
                if (node.isMesh && node.material) {
                    node.material.emissive.setHex(color);
                }
            });
        } else {
            // Subsequent parts: invalid without snapping (red)
            this.activeSnap = null;
            this.ghostMesh.traverse((node) => {
                if (node.isMesh && node.material) {
                    node.material.emissive.setHex(0x440000);
                }
            });
        }
        this.builder.socketVisualizer.hide();
    }

    snapToPart(targetPart, hitPoint, hitNormal = null) {
        const targetPartDef = this.app.partManager.getPart(targetPart.partName);
        let bestTargetSocket = null;
        let minDist = Infinity;
        
        // Hysteresis bias to make the current selection 'sticky'
        const HYSTERESIS_BIAS = 0.25; 

        if (targetPartDef.sockets) {
            targetPartDef.sockets.forEach(sock => {
                // Check if socket is occupied
                if (targetPart.connections && targetPart.connections.some(c => c.socket === sock)) return;

                const worldPos = new THREE.Vector3(sock.position.x, sock.position.y, sock.position.z);
                worldPos.applyMatrix4(targetPart.mesh.matrixWorld);
                
                let dist = worldPos.distanceTo(hitPoint);

                // Filter by Normal Alignment and Plane Depth if available
                if (hitNormal) {
                    // 1. Calculate socket world orientation/forward vector
                    // Assuming socket forward is Z+ in local space.
                    const socketQuat = new THREE.Quaternion(sock.quaternion.x, sock.quaternion.y, sock.quaternion.z, sock.quaternion.w);
                    socketQuat.premultiply(targetPart.mesh.quaternion); 
                    const socketForward = new THREE.Vector3(0, 0, 1).applyQuaternion(socketQuat).normalize();

                    // Check alignment with hit surface normal
                    // We expect them to be roughly parallel (pointing out of the surface)
                    const alignment = socketForward.dot(hitNormal);
                    
                    // If not aligned (e.g. socket is on a side face or back face), penalize heavily
                    if (alignment < 0.5) { 
                         dist += 1000; 
                    }

                    // 2. Plane Distance Check
                    const vecToSock = new THREE.Vector3().subVectors(worldPos, hitPoint);
                    const distToPlane = vecToSock.dot(hitNormal);

                    // If socket is significantly behind the hit face
                    if (distToPlane < -0.05) {
                        dist += 1000;
                    }
                }

                // Apply Hysteresis
                // If this is the currently active socket, reduce its distance score to keep it selected
                if (this.activeSnap && 
                    this.activeSnap.targetPart === targetPart && 
                    this.activeSnap.targetSocket === sock) {
                    dist -= HYSTERESIS_BIAS;
                }

                if (dist < minDist) {
                    minDist = dist;
                    bestTargetSocket = { def: sock, worldPos: worldPos };
                }
            });
        }

        if (!bestTargetSocket || minDist > 900) { // Check if we only found penalized sockets
            this.activeSnap = null;
            // Set invalid color if we are hovering a part but no socket found
            this.ghostMesh.traverse((node) => {
                if (node.isMesh && node.material) {
                    node.material.emissive.setHex(0x440000);
                }
            });
            return;
        }

        const sourcePartDef = this.app.partManager.getPart(this.currentPartName);
        if (!sourcePartDef.sockets || sourcePartDef.sockets.length === 0) {
            this.activeSnap = null;
            return;
        }

        // Set valid color (teal/greenish)
        this.ghostMesh.traverse((node) => {
            if (node.isMesh && node.material) {
                node.material.emissive.setHex(0x004444);
            }
        });

        const sourceSocketDef = sourcePartDef.sockets[this.sourceSocketIndex % sourcePartDef.sockets.length]; 

        // Play sound if snapping to a DIFFERENT socket
        if (!this.activeSnap || this.activeSnap.targetSocket !== bestTargetSocket.def) {
             if (this.app.audioManager) this.app.audioManager.playSnapHover();
        }

        const tPos = bestTargetSocket.worldPos;
        const tQuat = new THREE.Quaternion(bestTargetSocket.def.quaternion.x, bestTargetSocket.def.quaternion.y, bestTargetSocket.def.quaternion.z, bestTargetSocket.def.quaternion.w);
        tQuat.premultiply(targetPart.mesh.quaternion); 

        const matingQuat = tQuat.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0), Math.PI)); 
        
        const sourceLocalQuat = new THREE.Quaternion(sourceSocketDef.quaternion.x, sourceSocketDef.quaternion.y, sourceSocketDef.quaternion.z, sourceSocketDef.quaternion.w);
        const finalPartRot = matingQuat.clone().multiply(sourceLocalQuat.clone().invert());
        
        this.targetGhostQuat.copy(finalPartRot);
        
        const sOffset = new THREE.Vector3(sourceSocketDef.position.x, sourceSocketDef.position.y, sourceSocketDef.position.z);
        sOffset.applyQuaternion(finalPartRot);
        this.targetGhostPos.copy(tPos).sub(sOffset);

        this.activeSnap = {
            targetPart: targetPart,
            targetSocket: bestTargetSocket.def,
            sourceSocket: sourceSocketDef
        };
    }

    cycleSourceSocket() {
        const partDef = this.app.partManager.getPart(this.currentPartName);
        if (!partDef || !partDef.sockets || partDef.sockets.length === 0) return;

        const cycleableIndices = [];
        partDef.sockets.forEach((s, i) => {
            if (s.isCyclable) cycleableIndices.push(i);
        });

        // If no sockets are explicitly marked, cycle through ALL of them (default behavior)
        if (cycleableIndices.length === 0) {
            this.sourceSocketIndex = (this.sourceSocketIndex + 1) % partDef.sockets.length;
        } else {
            // Find current index in the cycleable list
            let currentCycleIdx = cycleableIndices.indexOf(this.sourceSocketIndex);
            
            // If current socket isn't in the cycleable list
            if (currentCycleIdx === -1) {
                this.sourceSocketIndex = cycleableIndices[0];
            } else {
                // Move to next
                const nextCycleIdx = (currentCycleIdx + 1) % cycleableIndices.length;
                this.sourceSocketIndex = cycleableIndices[nextCycleIdx];
            }
        }
        
        if (this.app.audioManager) this.app.audioManager.playSocketSwitch();
        this.updateGhostPlacement();
    }

    placePart() {
        if (!this.ghostMesh || !this.ghostMesh.visible) return;

        // Allow free placement for the first part, require snapping for subsequent parts
        if (this.builder.placedParts.length > 0 && !this.activeSnap) return;

        // Check for Minimalist Mode Restriction
        if (this.app.gameMode === 'height_challenge_mp') {
            const mode = (this.app.mpSettings && this.app.mpSettings.subMode) || 'standard';
            if (mode === 'minimalist') {
                // Check if we already have this part
                const count = this.builder.placedParts.filter(p => p.partName === this.currentPartName).length;
                if (count >= 1) {
                    this.app.showNotification("Minimalist Mode: Limit 1 per part!");
                    if (this.app.audioManager) this.app.audioManager.playError();
                    return;
                }
            }
        }

        const partDef = this.app.partManager.getPart(this.currentPartName);

        // One Pilot Per Build Restriction
        if (partDef.category === 'pilot') {
             const existingPilot = this.builder.placedParts.find(p => {
                 const pDef = this.app.partManager.getPart(p.partName);
                 return pDef && pDef.category === 'pilot';
             });
             if (existingPilot) {
                 if (this.app.showNotification) this.app.showNotification("Only one pilot permitted per build!");
                 if (this.app.audioManager) this.app.audioManager.playError();
                 return;
             }
        }

        this.builder.ui.rebindMode = false;
        if (partDef.category === 'thruster' || partDef.category === 'motors') {
            this.builder.ui.showKeybindModal(partDef);
        } else {
            this.finalizePlacement(partDef, null);
        }
    }

    finalizePlacement(partDef, keybind, thrustOverride) {
        const newMesh = partDef.mesh.clone();
        newMesh.position.copy(this.targetGhostPos);
        newMesh.quaternion.copy(this.targetGhostQuat);
        
        newMesh.traverse((node) => {
            if (node.isMesh) {
                node.castShadow = true;
                node.receiveShadow = true;
                if (node.material) {
                    node.material = node.material.clone();
                    if (partDef.metalness !== undefined) node.material.metalness = partDef.metalness;
                    if (partDef.roughness !== undefined) node.material.roughness = partDef.roughness;
                    node.material.envMapIntensity = 1.5;
                    setupWeldMaterial(node.material);
                }
            }
        });

        this.scene.add(newMesh);
        if (this.app.audioManager) this.app.audioManager.playMaterialize();

        // Bounding radius
        let boundingRadius = 0.5;
        if (newMesh.geometry && newMesh.geometry.boundingSphere) {
             boundingRadius = newMesh.geometry.boundingSphere.radius;
        } else {
             const box = new THREE.Box3().setFromObject(newMesh);
             const size = new THREE.Vector3();
             box.getSize(size);
             boundingRadius = Math.max(size.x, size.y, size.z) * 0.5;
        }

        // Trigger Effect
        let origin = newMesh.position.clone();
        if (this.activeSnap && !this.activeSnap.isFirstPart) {
             const sockDef = this.activeSnap.sourceSocket;
             const offset = new THREE.Vector3(sockDef.position.x, sockDef.position.y, sockDef.position.z);
             offset.applyQuaternion(newMesh.quaternion);
             origin.add(offset);
        }
        
        this.builder.effectManager.trigger(newMesh, origin);

        this.placementDelay = 0.75;
        if (this.ghostMesh) this.ghostMesh.visible = false;

        const isBallSocket = partDef.category === 'Ball & Socket';
        const isSuspension = partDef.category === 'suspension';
        const isMechanical = partDef.category === 'motors';

        let motorOperationMode = 'oneway';
        let motorDirection = 'cw';
        let activationMode = 'hold';

        if (isMechanical) {
            motorDirection = document.querySelector('input[name="motor-direction"]:checked')?.value || 'cw';
            activationMode = document.querySelector('input[name="motor-activation"]:checked')?.value || 'hold';
        }

        const newPart = {
            mesh: newMesh,
            partName: this.currentPartName,
            keybind: keybind,
            mass: partDef.mass,
            thrust: (thrustOverride !== undefined) ? thrustOverride : partDef.thrust,
            maxThrust: partDef.maxThrust,
            connections: [],
            radius: boundingRadius,
            stiffness: partDef.stiffness ?? 50,
            damping: partDef.damping ?? 15.0,
            speed: partDef.speed ?? 10.0,
            torque: partDef.torque ?? 5000.0,
            activationMode: activationMode,
            motorOperationMode: isMechanical ? motorOperationMode : null,
            motorDirection: isMechanical ? motorDirection : null,
            keybindCCW: null,
            keybindCW: null,
            lockedAxes: {
                x: isSuspension ? true : (isBallSocket || isMechanical ? true : false),
                y: isSuspension ? false : (isBallSocket || isMechanical ? true : false),
                z: isSuspension ? true : (isBallSocket || isMechanical ? true : false),
                rx: isSuspension ? true : false,
                ry: isBallSocket ? true : (isSuspension ? true : false),
                rz: isSuspension ? true : false
            },
            angularLimits: { x: 30, y: 30, z: 30 },
            springs: {
                x: false,
                y: isSuspension ? true : false,
                z: false,
                rx: false, ry: false, rz: false
            }
        };

        // Mark first part as root
        if (this.builder.placedParts.length === 0) {
            newPart.isRoot = true;

            // Update camera target
            if (this.app.controls) {
                const newTarget = newMesh.position.clone();
                let offset = new THREE.Vector3(4, 4, 4); 
                
                if (this.app.gameMode === 'height_challenge_mp') {
                    const isHost = this.app.mpClient && this.app.mpClient.isHost;
                    if (isHost) {
                        offset.set(-15, 5, 0);
                    } else {
                        offset.set(15, 5, 0);
                    }
                }

                this.builder.cameraManager.initLerp(newTarget.clone().add(offset), newTarget);
            }
        } else {
            newPart.isRoot = false;
        }

        if (this.activeSnap && !this.activeSnap.isFirstPart) {
            newPart.connections.push({ socket: this.activeSnap.sourceSocket, toPart: this.activeSnap.targetPart });

            if (!this.activeSnap.targetPart.connections) this.activeSnap.targetPart.connections = [];
            this.activeSnap.targetPart.connections.push({ socket: this.activeSnap.targetSocket, toPart: newPart });

            if (this.app.audioManager) this.app.audioManager.playAttach();
        }

        this.builder.placedParts.push(newPart);
        
        // Update Welds
        const newWelds = this.updatePartWelds(newPart);
        if (newWelds) {
            newWelds.forEach(weld => {
                const weldOrigin = weld.userData.weldOrigin || origin;
                this.builder.effectManager.trigger(weld, weldOrigin);
            });
        }

        if (this.activeSnap && !this.activeSnap.isFirstPart) {
            const otherWelds = this.updatePartWelds(this.activeSnap.targetPart);
            if (otherWelds) {
                otherWelds.forEach(weld => {
                    if (weld.userData.connectedPartId === newPart.mesh.uuid) {
                        const weldOrigin = weld.userData.weldOrigin || origin;
                        this.builder.effectManager.trigger(weld, weldOrigin);
                    }
                });
            }
        }

        this.adjustBuildHeight();
        this.activeSnap = null;

        const checkMultiple = document.getElementById('check-place-multiple');
        if (checkMultiple && !checkMultiple.checked) {
            this.app.deselectPart();
            this.builder.ui.showDetails(newPart);
        }
        
        this.builder.storage.broadcastBuild();
    }

    finalizePlacementBidirectional(partDef, keybindCCW, keybindCW, thrustOverride) {
        const newMesh = partDef.mesh.clone();
        newMesh.position.copy(this.targetGhostPos);
        newMesh.quaternion.copy(this.targetGhostQuat);

        newMesh.traverse((node) => {
            if (node.isMesh) {
                node.castShadow = true;
                node.receiveShadow = true;
                if (node.material) {
                    node.material = node.material.clone();
                    if (partDef.metalness !== undefined) node.material.metalness = partDef.metalness;
                    if (partDef.roughness !== undefined) node.material.roughness = partDef.roughness;
                    node.material.envMapIntensity = 1.5;
                    setupWeldMaterial(node.material);
                }
            }
        });

        this.scene.add(newMesh);
        if (this.app.audioManager) this.app.audioManager.playMaterialize();

        let boundingRadius = 0.5;
        if (newMesh.geometry && newMesh.geometry.boundingSphere) {
            boundingRadius = newMesh.geometry.boundingSphere.radius;
        } else {
            const box = new THREE.Box3().setFromObject(newMesh);
            const size = new THREE.Vector3();
            box.getSize(size);
            boundingRadius = Math.max(size.x, size.y, size.z) * 0.5;
        }

        let origin = newMesh.position.clone();
        if (this.activeSnap && !this.activeSnap.isFirstPart) {
            const sockDef = this.activeSnap.sourceSocket;
            const offset = new THREE.Vector3(sockDef.position.x, sockDef.position.y, sockDef.position.z);
            offset.applyQuaternion(newMesh.quaternion);
            origin.add(offset);
        }

        this.builder.effectManager.trigger(newMesh, origin);
        this.placementDelay = 0.75;
        if (this.ghostMesh) this.ghostMesh.visible = false;

        const newPart = {
            mesh: newMesh,
            partName: this.currentPartName,
            keybind: null,
            mass: partDef.mass,
            thrust: (thrustOverride !== undefined) ? thrustOverride : partDef.thrust,
            maxThrust: partDef.maxThrust,
            connections: [],
            radius: boundingRadius,
            stiffness: partDef.stiffness ?? 50,
            damping: partDef.damping ?? 15.0,
            speed: partDef.speed ?? 10.0,
            torque: partDef.torque ?? 5000.0,
            activationMode: 'hold',
            motorOperationMode: 'bidirectional',
            motorDirection: null,
            keybindCCW: keybindCCW,
            keybindCW: keybindCW,
            lockedAxes: { x: true, y: true, z: true, rx: false, ry: false, rz: false },
            angularLimits: { x: 30, y: 30, z: 30 },
            springs: { x: false, y: false, z: false, rx: false, ry: false, rz: false }
        };

        if (this.builder.placedParts.length === 0) {
            newPart.isRoot = true;
        }

        if (this.activeSnap && !this.activeSnap.isFirstPart) {
            const conn = {
                socket: this.activeSnap.sourceSocket,
                toPart: this.activeSnap.targetPart,
                toSocket: this.activeSnap.targetSocket
            };
            newPart.connections.push(conn);

            this.activeSnap.targetPart.connections.push({
                socket: this.activeSnap.targetSocket,
                toPart: newPart,
                toSocket: this.activeSnap.sourceSocket
            });

            const otherWelds = this.updatePartWelds(this.activeSnap.targetPart);
            if (otherWelds) {
                otherWelds.forEach(weld => {
                    if (weld.userData.connectedPartId === newPart.mesh.uuid) {
                        const weldOrigin = weld.userData.weldOrigin || origin;
                        this.builder.effectManager.trigger(weld, weldOrigin);
                    }
                });
            }
        }

        this.builder.placedParts.push(newPart);
        const newWelds = this.updatePartWelds(newPart);
        if (newWelds) {
            newWelds.forEach(weld => {
                const weldOrigin = weld.userData.weldOrigin || origin;
                this.builder.effectManager.trigger(weld, weldOrigin);
            });
        }

        this.adjustBuildHeight();
        this.activeSnap = null;

        const checkMultiple = document.getElementById('check-place-multiple');
        if (checkMultiple && !checkMultiple.checked) {
            this.app.deselectPart();
            this.builder.ui.showDetails(newPart);
        }

        this.builder.storage.broadcastBuild();
    }

    updatePartWelds(part) {
        if (!part.mesh) return [];

        let newMeshes = [];
        if (this.builder.weldMeshManager) {
            newMeshes = this.builder.weldMeshManager.updatePartWelds(part);
        }

        const weldData = [];
        if (part.connections) {
            part.connections.forEach(conn => {
                if (conn.socket && conn.socket.position) {
                    const otherRadius = conn.toPart ? (conn.toPart.radius || 0.5) : 0.5;
                    const myRadius = part.radius || 0.5;
                    const dynamicRadius = Math.min(myRadius, otherRadius) * 0.6;

                    let normal = { x: 0, y: 0, z: 1 };
                    if (conn.socket.quaternion) {
                        const q = conn.socket.quaternion;
                        const qx = q.x, qy = q.y, qz = q.z, qw = q.w;
                        normal = {
                            x: 2 * (qx * qz + qw * qy),
                            y: 2 * (qy * qz - qw * qx),
                            z: 1 - 2 * (qx * qx + qy * qy)
                        };
                    }

                    weldData.push({
                        pos: conn.socket.position,
                        radius: dynamicRadius,
                        normal: normal
                    });
                }
            });
        }

        part.mesh.traverse((node) => {
            if (node.isMesh && node.material && node.material.updateWelds) {
                node.material.updateWelds(weldData);
            }
        });

        return newMeshes;
    }

    adjustBuildHeight() {
        if (this.builder.placedParts.length === 0) {
            this.builder.cameraManager.resetHeight();
            return;
        }

        const rootPart = this.builder.placedParts.find(p => p.isRoot);
        if (!rootPart) return;

        let globalMinY = Infinity;
        const box = new THREE.Box3();

        this.builder.placedParts.forEach(part => {
            if (part.mesh) {
                box.setFromObject(part.mesh);
                if (box.min.y < globalMinY) {
                    globalMinY = box.min.y;
                }
            }
        });

        if (globalMinY === Infinity) return;

        const targetMinY = 2.0; 
        
        if (globalMinY < targetMinY) {
            const neededOffset = targetMinY - globalMinY;
            this.builder.cameraManager.addHeightOffset(neededOffset);
        }
    }

    deleteSelectedPart() {
        const partToDelete = this.builder.ui.selectedDetailPart;
        if (!partToDelete) return;

        if (partToDelete.isRoot && partToDelete.connections && partToDelete.connections.length > 0) {
            console.warn("Cannot delete the root part while it has connected parts.");
            return;
        }

        if (!partToDelete.isRoot && partToDelete.connections && partToDelete.connections.length > 0) {
            const parentConn = partToDelete.connections[0];
            const parentPart = parentConn.toPart;
            if (parentPart && parentPart.connections) {
                parentPart.connections = parentPart.connections.filter(c => c.toPart !== partToDelete);
                this.updatePartWelds(parentPart);
            }
        }

        this.recursiveDelete(partToDelete);

        this.builder.ui.hideDetails();
        this.builder.socketVisualizer.hide();
        this.builder.selector.clearOutline();
        this.adjustBuildHeight();
        
        this.builder.storage.broadcastBuild();
    }

    recursiveDelete(part) {
        const startIdx = part.isRoot ? 0 : 1;

        if (part.connections && part.connections.length > startIdx) {
            const children = part.connections.slice(startIdx).map(c => c.toPart);
            children.forEach(child => {
                if (child) this.recursiveDelete(child);
            });
        }

        if (part.mesh) {
            this.scene.remove(part.mesh);
        }

        const idx = this.builder.placedParts.indexOf(part);
        if (idx !== -1) {
            this.builder.placedParts.splice(idx, 1);
        }
    }
}
