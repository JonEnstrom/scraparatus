import * as THREE from 'three';
import { createThrusterMaterial } from '../ThrusterShader.js';

export class VehicleSystem {
    constructor(simulator) {
        this.sim = simulator;
        this.thrusters = [];
        this.motors = [];
        this.jointMotors = [];
        this.fuelTanks = [];
        this.totalFuel = 0;
        this.initialTotalFuel = 0;
        this.currentMass = 0;
        this.takeoffMass = 0;
    }

    reset() {
        this.thrusters = [];
        this.motors = [];
        this.jointMotors = [];
        this.fuelTanks = [];
        this.totalFuel = 0;
        this.initialTotalFuel = 0;
        this.currentMass = 0;
        this.takeoffMass = 0;
    }

    addFuelTank(part, containerMass, fuelMass) {
        this.fuelTanks.push({
            part: part,
            containerMass: containerMass,
            currentFuel: fuelMass,
            maxFuel: fuelMass
        });
        this.totalFuel += fuelMass;
        this.initialTotalFuel = this.totalFuel;
    }

    addThruster(p, clone, clusterId) {
        const flameGeo = new THREE.ConeGeometry(0.25, 1.5, 16);
        flameGeo.translate(0, 0.75, 0); 
        flameGeo.rotateX(Math.PI / 2);
        
        const flameMat = createThrusterMaterial();
        const flameMesh = new THREE.Mesh(flameGeo, flameMat);
        flameMesh.position.set(0, 0, 0); 
        clone.add(flameMesh);

        this.thrusters.push({
            keybind: p.keybind,
            thrust: p.thrust || 10.0,
            maxThrust: p.maxThrust || p.thrust || 10.0,
            localPosition: clone.position.clone(),
            localQuaternion: clone.quaternion.clone(),
            flameMesh: flameMesh,
            lastWorldPos: new THREE.Vector3(),
            clusterId: clusterId,
            partId: p.id,
            mesh: clone 
        });
    }

    consumeFuel(amount) {
        if (this.totalFuel <= 0) return;
        let remainingToDrain = amount;
        for (const tank of this.fuelTanks) {
            if (tank.currentFuel > 0) {
                const drain = Math.min(tank.currentFuel, remainingToDrain);
                tank.currentFuel -= drain;
                remainingToDrain -= drain;
            }
            if (remainingToDrain <= 0) break;
        }
        this.totalFuel = Math.max(0, this.totalFuel - amount);
        this.updateMass();
    }

    calculateTotalMass() {
        let total = 0;
        const builder = this.sim.app.builder;
        if (!builder || !builder.placedParts) return 0;

        builder.placedParts.forEach(p => {
            let m = parseFloat(p.mass);
            if (isNaN(m)) m = 1.0;

            const partDef = this.sim.app.partManager.getPart(p.partName);
            if (partDef && partDef.category === 'fuel_tank') {
                const tank = this.fuelTanks.find(t => t.part === p);
                if (tank) {
                    total += (parseFloat(tank.containerMass) || 1.0) + (parseFloat(tank.currentFuel) || 0);
                } else {
                    total += m;
                }
            } else {
                total += m;
            }
        });
        return total;
    }

    calculateLowestY() {
        let minY = Infinity;
        if (!this.sim.clusters || this.sim.clusters.length === 0) return 0;
        
        const box = new THREE.Box3();
        this.sim.clusters.forEach(c => {
            if (!c.visualRoot) return;
            box.setFromObject(c.visualRoot);
            if (box.min.y < minY) minY = box.min.y;
        });
        return minY === Infinity ? 0 : minY;
    }

    updateMass() {
        if (this.sim.clusters) {
            this.sim.clusters.forEach(c => {
                let currentMass = 0;
                c.parts.forEach(p => {
                    const partDef = this.sim.app.partManager.getPart(p.partName);
                    if (partDef.category === 'fuel_tank') {
                        const tank = this.fuelTanks.find(t => t.part === p);
                        if (tank) {
                            currentMass += tank.containerMass + tank.currentFuel;
                        } else {
                            currentMass += p.mass || 1.0;
                        }
                    } else {
                        currentMass += p.mass || 1.0;
                    }
                });
                
                if (c.body && currentMass > 0) {
                    const localInertia = new Ammo.btVector3(0, 0, 0);
                    const shape = c.body.getCollisionShape();
                    if (shape) {
                        shape.calculateLocalInertia(currentMass, localInertia);
                        c.body.setMassProps(currentMass, localInertia);
                    }
                    Ammo.destroy(localInertia);
                }
            });
        }
    }

    update(dt) {
        if (this.sim.isBroken) return;
        const keys = this.sim.input.keys;
        const hasFuel = this.totalFuel > 0;
        const time = performance.now() * 0.001;

        // Process Joint Motors (Actuators)
        this.jointMotors.forEach(m => {
            const ccw = m.keyCCW && keys[m.keyCCW];
            const cw = m.keyCW && keys[m.keyCW];
            
            let target = 0;
            if (ccw && !cw) target = -m.targetSpeed;
            if (cw && !ccw) target = m.targetSpeed;
            
            const rate = 10.0 * dt; 
            
            if (m.currentSpeed < target) {
                m.currentSpeed = Math.min(m.currentSpeed + rate, target);
            } else if (m.currentSpeed > target) {
                m.currentSpeed = Math.max(m.currentSpeed - rate, target);
            }

            if (Math.abs(m.currentSpeed) > 0.01) {
                if (m.parentBody) m.parentBody.activate();
                if (m.childBody) m.childBody.activate();
            }

            if (m.type === 'servo_torque') {
                const c = m.constraint;
                const idx = m.axisIndex;
                const hasInput = Math.abs(m.currentSpeed) > 0.01;

                if (hasInput) {
                    if (c.enableSpring) {
                        c.enableSpring(idx, false);
                    }

                    if (!this.sim.physics.tempTransform) {
                        this.sim.physics.tempTransform = new Ammo.btTransform();
                    }

                    const tr = this.sim.physics.tempTransform;
                    m.parentBody.getMotionState().getWorldTransform(tr);
                    const rot = tr.getRotation();
                    const quat = new THREE.Quaternion(rot.x(), rot.y(), rot.z(), rot.w());

                    const worldAxis = m.axisLocalA.clone().applyQuaternion(quat).normalize();

                    const velA = m.parentBody.getAngularVelocity();
                    const velB = m.childBody.getAngularVelocity();

                    const vecA = new THREE.Vector3(velA.x(), velA.y(), velA.z());
                    const vecB = new THREE.Vector3(velB.x(), velB.y(), velB.z());

                    const angVelA = vecA.dot(worldAxis);
                    const angVelB = vecB.dot(worldAxis);
                    const relVel = angVelB - angVelA;

                    const error = m.currentSpeed - relVel;
                    let torqueMag = error * 1000.0;
                    torqueMag = Math.max(-m.maxForce, Math.min(m.maxForce, torqueMag));

                    const torqueVec = worldAxis.clone().multiplyScalar(torqueMag);

                    const tA = new Ammo.btVector3(-torqueVec.x, -torqueVec.y, -torqueVec.z);
                    const tB = new Ammo.btVector3(torqueVec.x, torqueVec.y, torqueVec.z);

                    m.parentBody.applyTorque(tA);
                    m.childBody.applyTorque(tB);

                    Ammo.destroy(tA);
                    Ammo.destroy(tB);

                    m.isLocked = false;
                } else {
                    if (!m.isLocked) {
                        if (c.setEquilibriumPoint) c.setEquilibriumPoint(idx);
                        if (c.enableSpring) c.enableSpring(idx, true);
                        if (c.setStiffness) c.setStiffness(idx, 500); 
                        if (c.setDamping) c.setDamping(idx, 5000); 
                        m.isLocked = true;
                    }
                }
            }
        });

        // Process Motors
        this.motors.forEach(m => {
            let goalVelocity = 0;

            if (m.motorOperationMode === 'bidirectional') {
                const ccwKeyState = m.keybindCCW && keys[m.keybindCCW];
                const cwKeyState = m.keybindCW && keys[m.keybindCW];

                if (ccwKeyState && !cwKeyState) {
                    goalVelocity = -m.targetVelocity; 
                } else if (cwKeyState && !ccwKeyState) {
                    goalVelocity = m.targetVelocity; 
                } else {
                    goalVelocity = 0;
                }
            } else {
                let isActive = false;
                const keyState = m.keybind && keys[m.keybind];

                if (m.activationMode === 'toggle') {
                    if (keyState && !m.lastKeyState) {
                        m.isOn = !m.isOn;
                    }
                    isActive = m.isOn;
                    m.lastKeyState = keyState;
                } else {
                    isActive = keyState;
                }
                goalVelocity = isActive ? (m.targetVelocity * m.directionMultiplier) : 0;
            }

            const rate = m.spinDownRate * dt;
            if (m.currentVelocity < goalVelocity) {
                m.currentVelocity = Math.min(m.currentVelocity + rate, goalVelocity);
            } else if (m.currentVelocity > goalVelocity) {
                m.currentVelocity = Math.max(m.currentVelocity - rate, goalVelocity);
            }

            if (Math.abs(m.currentVelocity) > 0.01) {
                if (m.parentBody) m.parentBody.activate();
                if (m.childBody) m.childBody.activate();
            }

            if (m.type === 'hinge' && m.constraint.enableAngularMotor) {
                m.constraint.enableAngularMotor(true, m.currentVelocity, m.torque || 5000.0);
            }
        });

        let totalThrustIntensity = 0;
        
        this.thrusters.forEach(t => {
            const isActive = keys[t.keybind] && hasFuel;
            if (isActive) {
                totalThrustIntensity += t.thrust;
            }
            
            t.flameMesh.material.uniforms.uTime.value = time;
            t.flameMesh.material.uniforms.uIntensity.value = THREE.MathUtils.lerp(
                t.flameMesh.material.uniforms.uIntensity.value, isActive ? 1.0 : 0.0, 0.2
            );

            if (isActive) {
                const cluster = this.sim.clusters.find(c => c.id === t.clusterId);
                if (cluster && cluster.body) {
                    const body = cluster.body;
                    const visualRoot = cluster.visualRoot;
                    
                    const thrustDir = new THREE.Vector3(0, 0, -1);
                    thrustDir.applyQuaternion(t.localQuaternion);
                    thrustDir.applyQuaternion(visualRoot.quaternion); 
                    thrustDir.multiplyScalar(t.thrust);
                    
                    const relPos = t.localPosition.clone().applyQuaternion(visualRoot.quaternion);
                    
                    const f = new Ammo.btVector3(thrustDir.x, thrustDir.y, thrustDir.z);
                    const p = new Ammo.btVector3(relPos.x, relPos.y, relPos.z);
                    
                    body.applyForce(f, p);
                    Ammo.destroy(f); Ammo.destroy(p);

                    this.consumeFuel(t.thrust * 0.005 * dt);

                    if (this.sim.effects.trailSystem) {
                        const worldPos = new THREE.Vector3(0, 0, 0.8)
                            .applyQuaternion(t.localQuaternion)
                            .add(t.localPosition)
                            .applyQuaternion(visualRoot.quaternion)
                            .add(visualRoot.position);
                        
                        const lv = body.getLinearVelocity();
                        const shipVel = new THREE.Vector3(lv.x(), lv.y(), lv.z());

                        const backDir = new THREE.Vector3(0, 0, 1)
                            .applyQuaternion(t.localQuaternion)
                            .applyQuaternion(visualRoot.quaternion)
                            .multiplyScalar(5.0 + Math.random() * 5.0); 

                        const finalVel = shipVel.clone().add(backDir);
                        
                        const startPos = t.lastWorldPos ? t.lastWorldPos : worldPos;
                        const dist = startPos.distanceTo(worldPos);
                        const steps = Math.min(Math.ceil(dist / 0.2), 50); 
                        const iterations = (steps > 0) ? steps : 1;

                        for (let i = 1; i <= iterations; i++) {
                             const alpha = i / iterations;
                             const interpPos = new THREE.Vector3().lerpVectors(startPos, worldPos, alpha);
                             const color = new THREE.Color(0.2, 0.6, 1.0); 
                             if (Math.random() > 0.8) color.setRGB(1, 1, 1);
                             
                             const count = (iterations > 5) ? 1 : 3;
                             this.sim.effects.trailSystem.emit(interpPos, finalVel, color, count);

                             if (this.sim.effects.smokeSystem && Math.random() < 0.7) {
                                 const smokeVel = shipVel.clone().multiplyScalar(0.3);
                                 const smokeColor = new THREE.Color(0.1, 0.1, 0.1);
                                 this.sim.effects.smokeSystem.emit(interpPos, smokeVel, smokeColor, 1);
                             }
                        }
                        t.lastWorldPos = worldPos.clone();
                    }
                }
            } else {
                t.lastWorldPos = null;
            }
        });
        
        this.currentMass = this.calculateTotalMass();
        return totalThrustIntensity;
    }
}
