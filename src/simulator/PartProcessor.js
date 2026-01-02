import * as THREE from 'three';

export class PartProcessor {
    constructor(simulator) {
        this.sim = simulator;
        this.app = simulator.app;
        this.physics = simulator.physics;
    }

    isDynamicSocket(socket, partDef = null) {
        if (!socket || !socket.meshName) return false;
        
        if (partDef && partDef.category === 'hull') return false;

        const name = socket.meshName.toLowerCase();
        
        if (name.includes('torus') || name.includes('wheel') || name.includes('tire') || name.includes('hull')) return false;
        
        return name.includes('ball') || name.includes('shaft') || name.includes('rotor') || name.includes('axle');
    }

    isSkid(part) {
        const partDef = this.app.partManager.getPart(part.partName);
        return partDef && partDef.category === 'landing_skid';
    }

    findPartComponent(mesh, names) {
        for (const child of mesh.children) {
            const childName = child.name.toLowerCase();
            if (childName === 'weldgroup' || childName === 'socketindicator') continue;

            if (names.some(n => childName.includes(n))) {
                return child;
            }
        }

        let found = null;
        mesh.traverse(c => {
             if (found) return;
             const n = c.name.toLowerCase();
             
             if (names.some(name => n.includes(name))) {
                 let p = c;
                 let excluded = false;
                 while(p && p !== mesh) {
                     const pn = p.name.toLowerCase();
                     if (pn === 'weldgroup' || pn === 'socketindicator') {
                         excluded = true;
                         break;
                     }
                     p = p.parent;
                 }
                 if (!excluded) found = c;
             }
        });
        
        return found;
    }

    findFallbackComponent(mesh, excludeMesh = null) {
        for (const child of mesh.children) {
            const n = child.name.toLowerCase();
            if (n === 'weldgroup' || n === 'socketindicator') continue;
            if (child === excludeMesh) continue;
            if (!child.isMesh && !child.isGroup) continue; 
            
            return child;
        }
        return null;
    }

    build() {
        const placedParts = this.app.builder.placedParts;
        if (placedParts.length === 0) return;

        placedParts.forEach((p, i) => {
            p.id = i;
            if (p.mesh) p.mesh.updateMatrixWorld(true);
        });

        if (this.sim.weldMeshManager) {
            placedParts.forEach(p => {
                this.sim.weldMeshManager.updatePartWelds(p);
                if (p.mesh) p.mesh.updateMatrixWorld(true);
            });
        }

        if (!this.physics.init()) return;

        this.sim.partsData = [];
        this.sim.vehicle.reset();
        this.sim.clusters = [];

        const partToClusterId = new Map();
        const clusters = []; 
        let nextClusterId = 0;

        placedParts.forEach(p => partToClusterId.set(p, -1));

        // Group into Clusters
        for (const startPart of placedParts) {
            if (partToClusterId.get(startPart) !== -1) continue;

            const clusterId = nextClusterId++;
            const cluster = { id: clusterId, parts: [] };
            clusters.push(cluster);
            
            const queue = [startPart];
            partToClusterId.set(startPart, clusterId);
            cluster.parts.push(startPart);

            while(queue.length > 0) {
                const current = queue.shift();
                const currentIsSkid = this.isSkid(current);

                if (current.connections) {
                    current.connections.forEach(conn => {
                        const neighbor = conn.toPart;
                        if (!neighbor) return;
                        if (partToClusterId.get(neighbor) !== -1) return;

                        const mySocket = conn.socket;
                        const neighborConn = neighbor.connections.find(c => c.toPart === current);
                        const neighborSocket = neighborConn ? neighborConn.socket : null;

                        const pDef = this.app.partManager.getPart(current.partName);
                        const nDef = this.app.partManager.getPart(neighbor.partName);

                        let mySocDynamic = this.isDynamicSocket(mySocket);
                        let neighborSocDynamic = neighborSocket && this.isDynamicSocket(neighborSocket);

                        if (pDef && pDef.category === 'hull') mySocDynamic = false;
                        if (nDef && nDef.category === 'hull') neighborSocDynamic = false;

                        let isDynamic = mySocDynamic || neighborSocDynamic;
                        
                        const neighborIsSkid = this.isSkid(neighbor);
                        const isMaterialMismatch = currentIsSkid !== neighborIsSkid;

                        if (!isDynamic && !isMaterialMismatch) {
                            partToClusterId.set(neighbor, clusterId);
                            cluster.parts.push(neighbor);
                            queue.push(neighbor);
                        }
                    });
                }
            }
        }

        const bridges = []; 

        placedParts.forEach(p => {
            const pCluster = partToClusterId.get(p);
            if (!p.connections) return;

            p.connections.forEach(conn => {
                const neighbor = conn.toPart;
                const nCluster = partToClusterId.get(neighbor);
                
                if (pCluster !== nCluster) {
                    if (p.id < neighbor.id) {
                        const mySoc = conn.socket;
                        const neighborConn = neighbor.connections.find(c => c.toPart === p);
                        const neighborSocket = neighborConn ? neighborConn.socket : null;
                        
                        const pDef = this.app.partManager.getPart(p.partName);
                        const nDef = this.app.partManager.getPart(neighbor.partName);

                        let mySocDynamic = this.isDynamicSocket(mySoc);
                        let neighborSocDynamic = neighborSocket && this.isDynamicSocket(neighborSocket);

                        if (pDef && pDef.category === 'hull') mySocDynamic = false;
                        if (nDef && nDef.category === 'hull') neighborSocDynamic = false;

                        let isDynamic = mySocDynamic || neighborSocDynamic;
                        
                        if (isDynamic) {
                            if (neighborSocDynamic && !mySocDynamic) {
                                bridges.push({
                                    bridgePart: neighbor,
                                    parentClusterId: nCluster,
                                    childClusterId: pCluster,
                                    dynamicSocket: neighborSocket,
                                    socket: neighborSocket,
                                    childPart: p,
                                    isFixed: false
                                });
                            } else {
                                bridges.push({
                                    bridgePart: p,
                                    parentClusterId: pCluster,
                                    childClusterId: nCluster,
                                    dynamicSocket: mySoc,
                                    socket: mySoc,
                                    childPart: neighbor,
                                    isFixed: false
                                });
                            }
                        } else {
                            bridges.push({
                                bridgePart: p,
                                parentClusterId: pCluster,
                                childClusterId: nCluster,
                                dynamicSocket: null,
                                socket: mySoc,
                                childPart: neighbor,
                                isFixed: true
                            });
                        }
                    }
                }
            });
        });

        // Compound Parts Logic
        placedParts.forEach(p => {
            const partDef = this.app.partManager.getPart(p.partName);
            if (partDef.isCompound) {
                const hasDynamicConnection = p.connections && p.connections.some(c => this.isDynamicSocket(c.socket));
                if (!hasDynamicConnection) {
                    const clusterId = nextClusterId++;
                    const cluster = { id: clusterId, parts: [] };
                    clusters.push(cluster);

                    let ballSocket = partDef.sockets ? partDef.sockets.find(s => this.isDynamicSocket(s)) : null;
                    if (!ballSocket && partDef.sockets && partDef.sockets.length > 0) {
                        ballSocket = partDef.sockets[0];
                    }

                    if (ballSocket) {
                        bridges.push({
                            bridgePart: p,
                            parentClusterId: partToClusterId.get(p),
                            childClusterId: clusterId,
                            dynamicSocket: ballSocket,
                            childPart: null,
                            isFixed: false
                        });
                    }
                }
            }
        });

        this.sim.shipRoot = new THREE.Group();
        this.sim.scene.add(this.sim.shipRoot);
        
        const clusterBodies = new Map(); 

        clusters.forEach(cluster => {
            const clusterData = this.createClusterBody(cluster, bridges);
            clusterBodies.set(cluster.id, clusterData);
            if (clusterData.visualRoot) {
                this.sim.shipRoot.add(clusterData.visualRoot);
            }
        });

        bridges.forEach(bridge => {
            const parentData = clusterBodies.get(bridge.parentClusterId);
            const childData = clusterBodies.get(bridge.childClusterId);
            if (parentData && childData) {
                if (bridge.isFixed) {
                    this.sim.constraintFactory.createFixedBridgeConstraint(bridge, parentData, childData);
                } else {
                    this.sim.constraintFactory.createBridgeConstraint(bridge, parentData, childData);
                }
            }
        });

        const mainClusterId = partToClusterId.get(placedParts[0]);
        this.sim.mainClusterData = clusterBodies.get(mainClusterId);
        
        if (this.sim.mainClusterData) {
            if (this.sim.lastShipPos) {
                this.sim.lastShipPos.copy(this.sim.mainClusterData.com);
            }
        }
    }

    createClusterBody(cluster, allBridges) {
        const parts = cluster.parts;
        let totalMass = 0;
        const com = new THREE.Vector3();
        const processedComponents = new Set();
        
        parts.forEach(p => {
            const m = p.mass || 1.0;
            com.add(p.mesh.position.clone().multiplyScalar(m));
            totalMass += m;
            
            const partDef = this.app.partManager.getPart(p.partName);
            if (partDef.category === 'fuel_tank') {
                const fuelMass = partDef.fuelMass || 0;
                this.sim.vehicle.addFuelTank(p, partDef.containerMass || 1.0, fuelMass);
                totalMass += fuelMass; 
                com.add(p.mesh.position.clone().multiplyScalar(fuelMass));
            }
        });

        const incomingBridges = allBridges.filter(b => b.childClusterId === cluster.id);
        const massProcessedComponents = new Set();
        incomingBridges.forEach(b => {
            const bridgePart = b.bridgePart;
            const compKey = `${bridgePart.id}_ball`;
            if (massProcessedComponents.has(compKey)) return;
            
            const ballMesh = this.findPartComponent(bridgePart.mesh, ['ball', 'shaft', 'rotor']);
            
            if (ballMesh) {
                massProcessedComponents.add(compKey);
                ballMesh.updateMatrixWorld();
                const pos = new THREE.Vector3().setFromMatrixPosition(ballMesh.matrixWorld);
                const mass = bridgePart.mass * 0.2; 
                com.add(pos.multiplyScalar(mass));
                totalMass += mass;
            }
        });

        if (totalMass > 0) com.divideScalar(totalMass);

        const compoundShape = new Ammo.btCompoundShape();
        this.physics.ammoObjects.push(compoundShape);
        
        const visualRoot = new THREE.Group();
        visualRoot.position.copy(com);

        // A. Add Standard Parts
        parts.forEach(p => {
            if (allBridges.some(b => b.bridgePart === p)) return;

            const clone = p.mesh.clone();
            clone.visible = true;
            clone.position.sub(com);
            
            this.addPartWeldsToCluster(p, cluster, visualRoot, com, 'all');

            clone.traverse(child => {
                if (child.isMesh) {
                    child.castShadow = true;
                    child.receiveShadow = true;
                }
            });
            visualRoot.add(clone);
            
            const pDef = this.app.partManager.getPart(p.partName);
            const isWheel = p.partName.toLowerCase().includes('wheel');
            const collisionMesh = this.findCollisionMesh(p.mesh);
            const collisionDebugShapes = [];

            if (collisionMesh) {
                this.addCustomCollisionShape(collisionMesh, p, compoundShape, com, collisionDebugShapes);
            } else if ((pDef && pDef.shape === 'cylinder') || isWheel) {
                this.addCylinderShape(p, compoundShape, com, collisionDebugShapes);
            } else if (pDef && pDef.shape === 'convex') {
                this.addConvexHullShape(p, compoundShape, com, collisionDebugShapes);
            } else if (p.mesh.geometry) {
                this.addBoxShape(p, compoundShape, com, false, collisionDebugShapes);
            } else {
                 p.mesh.traverse(c => {
                     if (c.isMesh && c.geometry) {
                         this.addBoxShape({ mesh: c, partName: p.partName }, compoundShape, com, false, collisionDebugShapes);
                     }
                 });
            }

            const size = new THREE.Vector3(1, 1, 1);
            const centerOffset = new THREE.Vector3(0, 0, 0);

            if (p.mesh.geometry) {
                if (!p.mesh.geometry.boundingBox) p.mesh.geometry.computeBoundingBox();
                p.mesh.geometry.boundingBox.getSize(size);
                
                p.mesh.updateMatrixWorld(true);
                const worldScale = new THREE.Vector3();
                const _pos = new THREE.Vector3();
                const _quat = new THREE.Quaternion();
                p.mesh.matrixWorld.decompose(_pos, _quat, worldScale);
                size.multiply(worldScale);

                p.mesh.geometry.boundingBox.getCenter(centerOffset);
                centerOffset.multiply(worldScale);
            }

            this.sim.partsData.push({
                localPos: clone.position.clone(),
                localQuat: clone.quaternion.clone(),
                partDef: pDef,
                geometry: p.mesh.geometry, 
                material: p.mesh.material,
                size: size, 
                centerOffset: centerOffset,
                clusterId: cluster.id,
                collisionShapes: collisionDebugShapes
            });
            
            if (pDef.category === 'thruster' && p.keybind) {
                this.sim.vehicle.addThruster(p, clone, cluster.id);
            }
        });

        const outgoingBridges = allBridges.filter(b => b.parentClusterId === cluster.id);
        outgoingBridges.forEach(b => {
             const bridgePart = b.bridgePart;
             
             // 1. Add BODY
             const compKey = `${bridgePart.id}_body`;
             if (!processedComponents.has(compKey)) {
                 let bodyMesh = this.findPartComponent(bridgePart.mesh, ['body']);
                 if (!bodyMesh && bridgePart.partName.toLowerCase().includes('motor')) {
                     bodyMesh = this.findFallbackComponent(bridgePart.mesh);
                 }
                 
                 if (bodyMesh) {
                     processedComponents.add(compKey);
                     this.addPartComponentToCluster(bodyMesh, bridgePart, cluster, com, visualRoot, compoundShape);
                     this.addPartWeldsToCluster(bridgePart, cluster, visualRoot, com, 'body');
                 }
             }

             // 2. Add BALL
             const givesAwayBall = allBridges.some(otherB => 
                 otherB.bridgePart === bridgePart && !otherB.isFixed 
             );

             const ballKey = `${bridgePart.id}_ball`;
             if (!givesAwayBall && !processedComponents.has(ballKey)) {
                 let ballMesh = this.findPartComponent(bridgePart.mesh, ['ball', 'shaft', 'rotor']);
                 if (!ballMesh && bridgePart.partName.toLowerCase().includes('motor')) {
                     const first = this.findFallbackComponent(bridgePart.mesh);
                     if (first) ballMesh = this.findFallbackComponent(bridgePart.mesh, first);
                 }

                 if (ballMesh) {
                     processedComponents.add(ballKey);
                     this.addPartComponentToCluster(ballMesh, bridgePart, cluster, com, visualRoot, compoundShape, true);
                     this.addPartWeldsToCluster(bridgePart, cluster, visualRoot, com, 'ball');
                 }
             }
        });

        incomingBridges.forEach(b => {
            if (b.isFixed) return;

            const bridgePart = b.bridgePart;
            const compKey = `${bridgePart.id}_ball`;
            if (processedComponents.has(compKey)) return;

            let ballMesh = this.findPartComponent(bridgePart.mesh, ['ball', 'shaft', 'rotor']);

            if (!ballMesh && bridgePart.partName.toLowerCase().includes('motor')) {
                const first = this.findFallbackComponent(bridgePart.mesh);
                if (first) ballMesh = this.findFallbackComponent(bridgePart.mesh, first);
            }

            if (ballMesh) {
                processedComponents.add(compKey);
                this.addPartComponentToCluster(ballMesh, bridgePart, cluster, com, visualRoot, compoundShape, true);
                this.addPartWeldsToCluster(bridgePart, cluster, visualRoot, com, 'ball');
            }
        });

        const transform = new Ammo.btTransform();
        transform.setIdentity();
        transform.setOrigin(new Ammo.btVector3(com.x, com.y, com.z));
        
        const motionState = new Ammo.btDefaultMotionState(transform);
        const localInertia = new Ammo.btVector3(0, 0, 0);
        compoundShape.calculateLocalInertia(totalMass, localInertia);
        
        const rbInfo = new Ammo.btRigidBodyConstructionInfo(totalMass, motionState, compoundShape, localInertia);
        const body = new Ammo.btRigidBody(rbInfo);
        
        let totalFriction = 0;
        let count = 0;
        parts.forEach(p => {
            const def = this.app.partManager.getPart(p.partName);
            if (def) {
                totalFriction += (def.friction !== undefined ? def.friction : 0.5);
                count++;
            }
        });
        const avgFriction = count > 0 ? totalFriction / count : 0.5;

        body.setRestitution(0.2);
        body.setFriction(avgFriction);
        body.setDamping(this.sim.rbDamping, this.sim.rbDamping);
        body.setActivationState(4); 
        
        this.physics.addRigidBody(body);
        this.physics.ammoObjects.push(motionState, body, rbInfo);
        Ammo.destroy(transform);
        Ammo.destroy(localInertia);

        this.sim.clusters.push({
            id: cluster.id,
            body: body,
            visualRoot: visualRoot,
            com: com,
            parts: cluster.parts
        });

        return { id: cluster.id, body, com, visualRoot, mass: totalMass };
    }

    findCollisionMesh(mesh) {
        let found = null;
        // Check direct children first
        for (const child of mesh.children) {
            if (child.name.toLowerCase().includes('collision')) return child;
        }
        return null;
    }

    addCustomCollisionShape(collisionNode, p, compoundShape, com, debugShapes) {
        collisionNode.traverse(child => {
            if (child.isMesh && child.geometry) {
                const name = child.name.toLowerCase();
                
                if (name.includes('box') || name.includes('cube')) {
                    this.addBoxShape({ mesh: child, partName: p.partName }, compoundShape, com, true, debugShapes); 
                } else {
                    this.createConvexHullFromMesh(child, compoundShape, com, debugShapes);
                }
            }
        });
    }

    addConvexHullShape(p, compoundShape, com, debugShapes) {
        if (p.mesh.geometry) {
            this.createConvexHullFromMesh(p.mesh, compoundShape, com, debugShapes);
        }
    }

    createConvexHullFromMesh(mesh, compoundShape, com, debugShapes) {
        const geometry = mesh.geometry;
        if (!geometry || !geometry.attributes.position) return;

        const shape = new Ammo.btConvexHullShape();
        const positions = geometry.attributes.position.array;
        
        mesh.updateMatrixWorld(true);
        const worldScale = new THREE.Vector3();
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        mesh.matrixWorld.decompose(worldPos, worldQuat, worldScale);

        for (let i = 0; i < positions.length; i += 3) {
            const v = new Ammo.btVector3(
                positions[i] * worldScale.x, 
                positions[i+1] * worldScale.y, 
                positions[i+2] * worldScale.z
            );
            shape.addPoint(v);
            Ammo.destroy(v);
        }

        this.physics.ammoObjects.push(shape);

        const localTransform = new Ammo.btTransform();
        localTransform.setIdentity();

        const relPos = worldPos.clone().sub(com);
        
        localTransform.setOrigin(new Ammo.btVector3(relPos.x, relPos.y, relPos.z));
        localTransform.setRotation(new Ammo.btQuaternion(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w));
        
        compoundShape.addChildShape(localTransform, shape);
        Ammo.destroy(localTransform);

        if (debugShapes) {
            debugShapes.push({
                type: 'convex',
                geometry: geometry, 
                scale: worldScale.clone(),
                pos: relPos.clone(),
                quat: worldQuat.clone()
            });
        }
    }

    addBoxShape(p, compoundShape, com, useMeshTransform = false, debugShapes) {
        if (p.mesh.geometry) {
            p.mesh.geometry.computeBoundingBox();
            const bbox = p.mesh.geometry.boundingBox;
            
            p.mesh.updateMatrixWorld(true);
            const worldPos = new THREE.Vector3();
            const worldQuat = new THREE.Quaternion();
            const worldScale = new THREE.Vector3();
            p.mesh.matrixWorld.decompose(worldPos, worldQuat, worldScale);

            const size = new THREE.Vector3();
            bbox.getSize(size);
            size.multiply(worldScale); 

            const shape = new Ammo.btBoxShape(new Ammo.btVector3(size.x*0.5, size.y*0.5, size.z*0.5));
            this.physics.ammoObjects.push(shape);
            
            const center = new THREE.Vector3();
            bbox.getCenter(center);
            center.multiply(worldScale); 
            center.applyQuaternion(worldQuat); 
            
            const pos = worldPos.clone().add(center);
            const relPos = pos.clone().sub(com);
            
            const localTransform = new Ammo.btTransform();
            localTransform.setIdentity();
            localTransform.setOrigin(new Ammo.btVector3(relPos.x, relPos.y, relPos.z));
            localTransform.setRotation(new Ammo.btQuaternion(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w));
            compoundShape.addChildShape(localTransform, shape);
            Ammo.destroy(localTransform);

            if (debugShapes) {
                debugShapes.push({
                    type: 'box',
                    size: size.clone(),
                    pos: relPos.clone(),
                    quat: worldQuat.clone()
                });
            }
        }
    }

    addCylinderShape(p, compoundShape, com, debugShapes) {
        const oldQuat = p.mesh.quaternion.clone();
        const oldPos = p.mesh.position.clone();
        
        p.mesh.quaternion.set(0,0,0,1);
        p.mesh.position.set(0,0,0);
        p.mesh.updateMatrixWorld(true);
        
        const alignedBox = new THREE.Box3().setFromObject(p.mesh);
        const alignedSize = new THREE.Vector3();
        alignedBox.getSize(alignedSize);
        const alignedCenter = new THREE.Vector3();
        alignedBox.getCenter(alignedCenter);
        
        p.mesh.position.copy(oldPos);
        p.mesh.quaternion.copy(oldQuat);
        p.mesh.updateMatrixWorld(true);

        const halfExtents = new Ammo.btVector3(alignedSize.x * 0.5, alignedSize.y * 0.5, alignedSize.z * 0.5);
        
        let shape;
        if (alignedSize.x <= alignedSize.y && alignedSize.x <= alignedSize.z) {
            shape = new Ammo.btCylinderShapeX(halfExtents);
        } else if (alignedSize.y <= alignedSize.x && alignedSize.y <= alignedSize.z) {
            shape = new Ammo.btCylinderShape(halfExtents);
        } else {
            shape = new Ammo.btCylinderShapeZ(halfExtents);
        }
        
        this.physics.ammoObjects.push(shape);
        
        const localTransform = new Ammo.btTransform();
        localTransform.setIdentity();
        
        const worldOffset = alignedCenter.clone().applyQuaternion(p.mesh.quaternion);
        const relPos = p.mesh.position.clone().add(worldOffset).sub(com);
        localTransform.setOrigin(new Ammo.btVector3(relPos.x, relPos.y, relPos.z));
        const q = p.mesh.quaternion;
        localTransform.setRotation(new Ammo.btQuaternion(q.x, q.y, q.z, q.w));
        compoundShape.addChildShape(localTransform, shape);
        Ammo.destroy(localTransform);

        if (debugShapes) {
            debugShapes.push({
                type: 'cylinder',
                size: alignedSize.clone(),
                pos: relPos.clone(),
                quat: p.mesh.quaternion.clone()
            });
        }
    }

    addPartComponentToCluster(mesh, part, cluster, com, visualRoot, compoundShape, skipCollision = false) {
        mesh.updateMatrixWorld(true);
        const worldPos = new THREE.Vector3();
        const worldQuat = new THREE.Quaternion();
        const worldScale = new THREE.Vector3();
        mesh.matrixWorld.decompose(worldPos, worldQuat, worldScale);

        const clone = mesh.clone();
        clone.visible = true;
        clone.position.copy(worldPos).sub(com);
        clone.quaternion.copy(worldQuat);
        clone.castShadow = true;
        clone.receiveShadow = true;
        visualRoot.add(clone);

        let size = new THREE.Vector3(1,1,1);
        let center = new THREE.Vector3(0,0,0);
        let unrotatedCenter = new THREE.Vector3(0,0,0);

        if (mesh.geometry) {
            mesh.geometry.computeBoundingBox();
            const bbox = mesh.geometry.boundingBox;
            bbox.getSize(size);
            size.multiply(worldScale); // Apply scale

            bbox.getCenter(center);
            center.multiply(worldScale); // Apply scale to offset
            unrotatedCenter.copy(center); // Save unrotated for debug
            center.applyQuaternion(worldQuat);
        } else {
            const bbox = new THREE.Box3().setFromObject(mesh);
            bbox.getSize(size);
            const worldCenter = new THREE.Vector3();
            bbox.getCenter(worldCenter);
            center.subVectors(worldCenter, worldPos);
            // approximate for non-geometry objects (groups etc), assuming unrotatedCenter 0 is fine or complex to calc
        }

        size.x = Math.max(0.1, size.x);
        size.y = Math.max(0.1, size.y);
        size.z = Math.max(0.1, size.z);

        if (!skipCollision) {
            const shape = new Ammo.btBoxShape(new Ammo.btVector3(size.x*0.5, size.y*0.5, size.z*0.5));
            this.physics.ammoObjects.push(shape);

            const localTransform = new Ammo.btTransform();
            localTransform.setIdentity();
            // center is already rotated and scaled offset
            const relPos = worldPos.clone().add(center).sub(com);
            localTransform.setOrigin(new Ammo.btVector3(relPos.x, relPos.y, relPos.z));
            const q = worldQuat;
            localTransform.setRotation(new Ammo.btQuaternion(q.x, q.y, q.z, q.w));
            compoundShape.addChildShape(localTransform, shape);
            Ammo.destroy(localTransform);
        }

        this.sim.partsData.push({
            localPos: worldPos.clone().sub(com),
            localQuat: worldQuat.clone(),
            partDef: this.app.partManager.getPart(part.partName),
            geometry: mesh.geometry,
            material: mesh.material,
            size: size,
            centerOffset: unrotatedCenter,
            clusterId: cluster.id
        });
    }

    addPartWeldsToCluster(part, cluster, visualRoot, com, componentType = 'all') {
        const weldGroup = part.mesh.getObjectByName('WeldGroup');
        if (!weldGroup) return;

        const partDef = this.app.partManager.getPart(part.partName);

        weldGroup.children.forEach(weld => {
            if (!weld.isMesh) return;
            weld.updateMatrixWorld(true);

            const socketName = weld.userData.socketName || '';
            const isDynamic = this.isDynamicSocket({ meshName: socketName }, partDef);
            
            let shouldAdd = false;
            if (componentType === 'ball') {
                shouldAdd = isDynamic;
            } else if (componentType === 'body') {
                shouldAdd = !isDynamic;
            } else {
                shouldAdd = true;
            }
            
            if (shouldAdd) {
                const worldPos = new THREE.Vector3().setFromMatrixPosition(weld.matrixWorld);
                const worldQuat = new THREE.Quaternion().setFromRotationMatrix(weld.matrixWorld);
                
                const clone = weld.clone();
                clone.position.copy(worldPos).sub(com);
                clone.quaternion.copy(worldQuat);
                clone.visible = true;
                visualRoot.add(clone);
            }
        });
    }
}
