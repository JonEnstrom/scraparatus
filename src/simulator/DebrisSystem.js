import * as THREE from 'three';

export class DebrisSystem {
    constructor(simulator) {
        this.sim = simulator;
        this.scene = simulator.scene;
        this.debris = [];
        this.visualDebris = [];
        this.tempTransform = null;
    }

    spawnRemoteDebris(remoteClusters) {
        if (!this.sim.physics.world) return;
        
        const now = performance.now() * 0.001;
        const MAX_PHYSICS_DEBRIS = 20;
        
        remoteClusters.forEach((c, index) => {
            if (!c.group) return;

            const d = c.group.clone();
            const worldPos = new THREE.Vector3();
            c.group.getWorldPosition(worldPos);
            const worldQuat = new THREE.Quaternion();
            c.group.getWorldQuaternion(worldQuat);

            d.position.copy(worldPos);
            d.quaternion.copy(worldQuat);
            this.scene.add(d);
            
            if (index < MAX_PHYSICS_DEBRIS) {
                 const size = new THREE.Vector3(1, 1, 1);
                 if (c.size) {
                     size.copy(c.size);
                 } else {
                     const box = new THREE.Box3().setFromObject(d);
                     box.getSize(size);
                 }
                 
                 size.x = Math.max(0.5, size.x);
                 size.y = Math.max(0.5, size.y);
                 size.z = Math.max(0.5, size.z);

                 const shape = new Ammo.btBoxShape(new Ammo.btVector3(size.x * 0.5, size.y * 0.5, size.z * 0.5));
                 const mass = 50.0;
                 
                 const transform = new Ammo.btTransform();
                 transform.setIdentity();
                 transform.setOrigin(new Ammo.btVector3(worldPos.x, worldPos.y, worldPos.z));
                 transform.setRotation(new Ammo.btQuaternion(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w));
                 
                 const localInertia = new Ammo.btVector3(0, 0, 0);
                 shape.calculateLocalInertia(mass, localInertia);
                 
                 const motionState = new Ammo.btDefaultMotionState(transform);
                 const rbInfo = new Ammo.btRigidBodyConstructionInfo(mass, motionState, shape, localInertia);
                 const body = new Ammo.btRigidBody(rbInfo);
                 
                 const vel = new Ammo.btVector3((Math.random()-0.5)*20, (Math.random())*20 + 5, (Math.random()-0.5)*20);
                 body.setLinearVelocity(vel);
                 const angVel = new Ammo.btVector3((Math.random()-0.5)*5, (Math.random()-0.5)*5, (Math.random()-0.5)*5);
                 body.setAngularVelocity(angVel);
                 
                 this.sim.physics.addRigidBody(body);
                 
                 this.debris.push({
                     mesh: d,
                     body: body,
                     motionState: motionState,
                     shape: shape,
                     rbInfo: rbInfo,
                     isRemote: true,
                     createdAt: now
                 });
                 
                 Ammo.destroy(transform);
                 Ammo.destroy(localInertia);
                 Ammo.destroy(vel);
                 Ammo.destroy(angVel);
            } else {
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
                    timer: 5.0
                });
            }
        });
    }

    createDebrisFromCluster(p, state) {
        const now = performance.now() * 0.001;
        const partWorldPos = p.localPos.clone().applyQuaternion(state.quat).add(state.pos);
        const partWorldQuat = state.quat.clone().multiply(p.localQuat);

        const isFuelTank = p.partDef && p.partDef.category === 'fuel_tank';

        if (isFuelTank) {
            this.sim.effects.triggerExplosion(partWorldPos, 0.8);
            if (this.sim.app.audioManager) {
                this.sim.app.audioManager.playExplosion();
            }
        }

        const mesh = new THREE.Mesh(p.geometry, p.material);
        mesh.position.copy(partWorldPos);
        mesh.quaternion.copy(partWorldQuat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        
        const shape = new Ammo.btBoxShape(new Ammo.btVector3(p.size.x * 0.5, p.size.y * 0.5, p.size.z * 0.5));
        const mass = 1.0; 
        
        const transform = new Ammo.btTransform();
        transform.setIdentity();
        transform.setOrigin(new Ammo.btVector3(partWorldPos.x, partWorldPos.y, partWorldPos.z));
        transform.setRotation(new Ammo.btQuaternion(partWorldQuat.x, partWorldQuat.y, partWorldQuat.z, partWorldQuat.w));
        
        const localInertia = new Ammo.btVector3(0, 0, 0);
        shape.calculateLocalInertia(mass, localInertia);
        
        const motionState = new Ammo.btDefaultMotionState(transform);
        const rbInfo = new Ammo.btRigidBodyConstructionInfo(mass, motionState, shape, localInertia);
        const body = new Ammo.btRigidBody(rbInfo);
        
        const v = state.vel;
        const av = state.angVel;
        
        const tmpVel = new Ammo.btVector3(v.x, v.y, v.z);
        body.setLinearVelocity(tmpVel);
        Ammo.destroy(tmpVel);

        const tmpAng = new Ammo.btVector3(av.x, av.y, av.z);
        body.setAngularVelocity(tmpAng);
        Ammo.destroy(tmpAng);

        this.sim.physics.addRigidBody(body);
        
        this.debris.push({ 
            mesh, 
            body, 
            motionState, 
            shape, 
            rbInfo,
            createdAt: now,
            isFuelTank,
            hasExploded: false
        });
        
        Ammo.destroy(transform);
        Ammo.destroy(localInertia);
    }

    update(dt) {
        const now = performance.now() * 0.001;
        const lifespan = 5.0; 

        if (this.sim.physics.world) {
            for (let i = this.debris.length - 1; i >= 0; i--) {
                const d = this.debris[i];
                
                if (d.createdAt && (now - d.createdAt > lifespan)) {
                    this.scene.remove(d.mesh);
                    this.sim.physics.removeRigidBody(d.body);
                    if (d.body) Ammo.destroy(d.body);
                    if (d.shape) Ammo.destroy(d.shape);
                    if (d.motionState) Ammo.destroy(d.motionState);
                    if (d.rbInfo) Ammo.destroy(d.rbInfo);
                    this.debris.splice(i, 1);
                    continue;
                }

                if (d.body) {
                    const ms = d.body.getMotionState();
                    if (ms) {
                        if (!this.tempTransform) {
                            this.tempTransform = new Ammo.btTransform();
                        }
                        ms.getWorldTransform(this.tempTransform);
                        const p = this.tempTransform.getOrigin();
                        const q = this.tempTransform.getRotation();
                        d.mesh.position.set(p.x(), p.y(), p.z());
                        d.mesh.quaternion.set(q.x(), q.y(), q.z(), q.w());
                    }
                }
            }
        }

        const gravity = new THREE.Vector3(0, -9.81, 0);
        const groundY = 0.0;
        const deltaPos = new THREE.Vector3();
        
        for (const d of this.visualDebris) {
            d.velocity.addScaledVector(gravity, dt);
            deltaPos.copy(d.velocity).multiplyScalar(dt);
            d.mesh.position.add(deltaPos);
            d.mesh.rotation.x += d.angularVelocity.x * dt;
            d.mesh.rotation.y += d.angularVelocity.y * dt;
            d.mesh.rotation.z += d.angularVelocity.z * dt;

            if (d.mesh.position.y < groundY) {
                d.mesh.position.y = groundY;
                d.velocity.y *= -0.5;
                d.velocity.x *= 0.8;
                d.velocity.z *= 0.8;
                d.angularVelocity.multiplyScalar(0.8);
                if (Math.abs(d.velocity.y) < 0.1 && d.velocity.length() < 0.5) {
                    d.velocity.set(0, 0, 0);
                    d.angularVelocity.set(0, 0, 0);
                }
            }
        }
    }

    cleanup() {
        this.debris.forEach(d => {
            if (!d.skipDestroy) {
                this.scene.remove(d.mesh);
                this.sim.physics.removeRigidBody(d.body);
                if (d.body) Ammo.destroy(d.body);
                if (d.shape) Ammo.destroy(d.shape);
                if (d.motionState) Ammo.destroy(d.motionState);
                if (d.rbInfo) Ammo.destroy(d.rbInfo);
            }
        });
        this.debris = [];

        if (this.visualDebris) {
            this.visualDebris.forEach(d => {
                this.scene.remove(d.mesh);
                if (d.mesh.geometry) d.mesh.geometry.dispose();
            });
            this.visualDebris = [];
        }
    }
}
