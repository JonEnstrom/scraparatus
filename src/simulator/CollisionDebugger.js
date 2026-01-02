import * as THREE from 'three';

export class CollisionDebugger {
    constructor(simulator) {
        this.sim = simulator;
        this.scene = simulator.scene;
        this.showCollisionDebug = false;
        this.collisionDebugMeshes = [];
    }

    toggle() {
        if (this.showCollisionDebug) {
            this.showCollisionDebug = false;
            this.cleanup();
            console.log(`[Simulator] Collision Debug: OFF`);
        } else {
            this.showCollisionDebug = true;
            this.build();
            console.log(`[Simulator] Collision Debug: ON`);
        }
    }

    build() {
        this.cleanup();

        // Use partsData which stores size and cluster info for each collision shape
        if (this.sim.partsData) {
            this.sim.partsData.forEach((partData, idx) => {
                if (partData.collisionShapes && partData.collisionShapes.length > 0) {
                     partData.collisionShapes.forEach(shape => {
                         let geometry;
                         let isLine = false;

                         if (shape.type === 'convex' && shape.geometry) {
                             // Use WireframeGeometry to visualize the custom mesh
                             geometry = new THREE.WireframeGeometry(shape.geometry);
                             geometry.scale(shape.scale.x, shape.scale.y, shape.scale.z);
                             isLine = true;
                         } else {
                             // Fallback to Box for 'box', 'cylinder', etc.
                             geometry = new THREE.BoxGeometry(shape.size.x, shape.size.y, shape.size.z);
                         }

                         let mesh;
                         if (isLine) {
                             const mat = new THREE.LineBasicMaterial({ color: 0x00ff00, depthTest: false, transparent: true, opacity: 0.5 });
                             mesh = new THREE.LineSegments(geometry, mat);
                         } else {
                             const mat = new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true, transparent: true, opacity: 0.9, depthTest: false });
                             mesh = new THREE.Mesh(geometry, mat);
                         }
                         
                         mesh.renderOrder = 999;
                         mesh.userData.clusterId = partData.clusterId;
                         mesh.userData.localPos = shape.pos.clone();
                         mesh.userData.localQuat = shape.quat.clone();
                         
                         this.scene.add(mesh);
                         this.collisionDebugMeshes.push(mesh);
                     });
                     return;
                }

                if (!partData.size) return;

                const geometry = new THREE.BoxGeometry(partData.size.x, partData.size.y, partData.size.z);
                
                if (partData.centerOffset) {
                    geometry.translate(partData.centerOffset.x, partData.centerOffset.y, partData.centerOffset.z);
                }

                const material = new THREE.MeshBasicMaterial({
                    color: 0x00ff00,
                    wireframe: true,
                    transparent: true,
                    opacity: 0.9,
                    depthTest: false 
                });
                const mesh = new THREE.Mesh(geometry, material);
                mesh.renderOrder = 999; 

                mesh.userData.partDataIndex = idx;
                mesh.userData.clusterId = partData.clusterId;
                mesh.userData.localPos = partData.localPos.clone();
                mesh.userData.localQuat = partData.localQuat.clone();

                this.scene.add(mesh);
                this.collisionDebugMeshes.push(mesh);
            });
        }

        // Also add debug meshes for debris
        if (this.sim.debrisSystem) {
            this.sim.debrisSystem.debris.forEach((d, idx) => {
                if (!d.mesh) return;

                const size = new THREE.Vector3(1,1,1);
                // Try to infer size from shape if possible, or use visual bbox
                const bbox = new THREE.Box3().setFromObject(d.mesh);
                bbox.getSize(size);

                const geometry = new THREE.BoxGeometry(size.x, size.y, size.z);
                const material = new THREE.MeshBasicMaterial({
                    color: 0xff6600,
                    wireframe: true,
                    transparent: true,
                    opacity: 0.9,
                    depthTest: false
                });
                const mesh = new THREE.Mesh(geometry, material);
                mesh.renderOrder = 999;

                mesh.userData.isDebris = true;
                mesh.userData.debrisIndex = idx;

                this.scene.add(mesh);
                this.collisionDebugMeshes.push(mesh);
            });
        }

        this.update();
        console.log(`[Simulator] Created ${this.collisionDebugMeshes.length} collision debug meshes`);
    }

    update() {
        if (!this.showCollisionDebug) return;

        this.collisionDebugMeshes.forEach(mesh => {
            if (mesh.userData.isDebris) {
                const debris = this.sim.debrisSystem.debris[mesh.userData.debrisIndex];
                if (debris && debris.mesh) {
                    mesh.position.copy(debris.mesh.position);
                    mesh.quaternion.copy(debris.mesh.quaternion);
                }
            } else {
                const cluster = this.sim.clusters.find(c => c.id === mesh.userData.clusterId);
                if (cluster && cluster.visualRoot) {
                    const localPos = mesh.userData.localPos;
                    const localQuat = mesh.userData.localQuat;

                    const worldPos = localPos.clone()
                        .applyQuaternion(cluster.visualRoot.quaternion)
                        .add(cluster.visualRoot.position);

                    const worldQuat = cluster.visualRoot.quaternion.clone().multiply(localQuat);

                    mesh.position.copy(worldPos);
                    mesh.quaternion.copy(worldQuat);
                }
            }
        });
    }

    cleanup() {
        this.collisionDebugMeshes.forEach(mesh => {
            this.scene.remove(mesh);
            if (mesh.geometry) mesh.geometry.dispose();
            if (mesh.material) mesh.material.dispose();
        });
        this.collisionDebugMeshes = [];
    }
}
