import * as THREE from 'three';

export class ConstraintFactory {
    constructor(simulator) {
        this.sim = simulator;
        this.app = simulator.app;
        this.physics = simulator.physics;
    }

    createFixedBridgeConstraint(bridge, parentData, childData) {
        const socketDef = bridge.socket;
        const parentPart = bridge.bridgePart;
        
        const worldPos = new THREE.Vector3(socketDef.position.x, socketDef.position.y, socketDef.position.z);
        worldPos.applyMatrix4(parentPart.mesh.matrixWorld);
        
        const worldQuat = new THREE.Quaternion();
        parentPart.mesh.getWorldQuaternion(worldQuat);
        const sockQuat = new THREE.Quaternion(socketDef.quaternion.x, socketDef.quaternion.y, socketDef.quaternion.z, socketDef.quaternion.w);
        worldQuat.multiply(sockQuat);

        const localA = worldPos.clone().sub(parentData.com);
        const trA = new Ammo.btTransform();
        trA.setIdentity();
        trA.setOrigin(new Ammo.btVector3(localA.x, localA.y, localA.z));
        trA.setRotation(new Ammo.btQuaternion(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w));

        const localB = worldPos.clone().sub(childData.com);
        const trB = new Ammo.btTransform();
        trB.setIdentity();
        trB.setOrigin(new Ammo.btVector3(localB.x, localB.y, localB.z));
        trB.setRotation(new Ammo.btQuaternion(worldQuat.x, worldQuat.y, worldQuat.z, worldQuat.w));

        let constraint;
        if (typeof Ammo.btFixedConstraint !== 'undefined') {
            constraint = new Ammo.btFixedConstraint(parentData.body, childData.body, trA, trB);
        } else {
            constraint = new Ammo.btGeneric6DofConstraint(parentData.body, childData.body, trA, trB, true);
            const zero = new Ammo.btVector3(0, 0, 0);
            constraint.setLinearLowerLimit(zero);
            constraint.setLinearUpperLimit(zero);
            constraint.setAngularLowerLimit(zero);
            constraint.setAngularUpperLimit(zero);
            Ammo.destroy(zero);
        }

        if (parentData.body.setIgnoreCollisionCheck) {
            parentData.body.setIgnoreCollisionCheck(childData.body, true);
            childData.body.setIgnoreCollisionCheck(parentData.body, true);
        }

        this.physics.addConstraint(constraint, true);
        this.physics.ammoObjects.push(constraint, trA, trB);
    }

    createBridgeConstraint(bridge, parentData, childData) {
        // Find pivot mesh in simulator (sim needs helper or access to logic)
        const pivotMesh = this.sim.partProcessor.findPartComponent(bridge.bridgePart.mesh, ['ball', 'shaft', 'rotor']);
        if (!pivotMesh) return;
        
        pivotMesh.updateMatrixWorld();
        const pivotWorldPos = new THREE.Vector3().setFromMatrixPosition(pivotMesh.matrixWorld);
        
        const frameA_Pos = pivotWorldPos.clone().sub(parentData.com);
        const bridgeRootQuat = bridge.bridgePart.mesh.quaternion.clone();
        
        const trA = new Ammo.btTransform();
        trA.setIdentity();
        trA.setOrigin(new Ammo.btVector3(frameA_Pos.x, frameA_Pos.y, frameA_Pos.z));
        trA.setRotation(new Ammo.btQuaternion(bridgeRootQuat.x, bridgeRootQuat.y, bridgeRootQuat.z, bridgeRootQuat.w));

        const frameB_Pos = pivotWorldPos.clone().sub(childData.com);
        
        const trB = new Ammo.btTransform();
        trB.setIdentity();
        trB.setOrigin(new Ammo.btVector3(frameB_Pos.x, frameB_Pos.y, frameB_Pos.z));
        trB.setRotation(new Ammo.btQuaternion(bridgeRootQuat.x, bridgeRootQuat.y, bridgeRootQuat.z, bridgeRootQuat.w));
        
        const p = bridge.bridgePart;
        const partDef = this.app.partManager.getPart(p.partName);
        const stiffness = p.stiffness ?? 50.0;
        const damping = p.damping ?? 15.0;
        const la = p.lockedAxes || { x: false, y: false, z: false, rx: false, ry: false, rz: false };
        const al = p.angularLimits || { x: 0, y: 0, z: 0 };
        const sp = p.springs || { x: false, y: false, z: false, rx: false, ry: false, rz: false };
        
        const isMotor = (partDef.displayName === 'Motor');

        if (parentData.body.setIgnoreCollisionCheck) {
            parentData.body.setIgnoreCollisionCheck(childData.body, true);
            childData.body.setIgnoreCollisionCheck(parentData.body, true);
        }

        if (isMotor) {
            const localYAxis = new THREE.Vector3(0, 1, 0);
            localYAxis.applyQuaternion(bridgeRootQuat);

            const axisA = new Ammo.btVector3(localYAxis.x, localYAxis.y, localYAxis.z);
            const axisB = new Ammo.btVector3(localYAxis.x, localYAxis.y, localYAxis.z);
            const pivotA = trA.getOrigin();
            const pivotB = trB.getOrigin();

            const hingeConstraint = new Ammo.btHingeConstraint(
                parentData.body,
                childData.body,
                pivotA,
                pivotB,
                axisA,
                axisB,
                true 
            );

            hingeConstraint.setLimit(-Math.PI * 100, Math.PI * 100, 0.9, 0.3, 1.0);

            const torque = p.torque ?? 5000.0;
            const speed = p.speed ?? 10.0;
            const spinDownRate = p.spinDownRate ?? 5.0; 

            hingeConstraint.enableAngularMotor(true, 0, torque);

            const isBidirectional = p.motorOperationMode === 'bidirectional';
            const motorDirection = p.motorDirection || 'cw'; 
            const directionMultiplier = (motorDirection === 'ccw') ? -1 : 1;

            this.sim.vehicle.motors.push({
                constraint: hingeConstraint,
                type: 'hinge',
                keybind: isBidirectional ? null : p.keybind,
                keybindCCW: isBidirectional ? p.keybindCCW : null,
                keybindCW: isBidirectional ? p.keybindCW : null,
                motorOperationMode: p.motorOperationMode || 'oneway',
                motorDirection: motorDirection,
                targetVelocity: speed,
                directionMultiplier: directionMultiplier,
                currentVelocity: 0,
                spinDownRate: spinDownRate,
                torque: torque,
                parentBody: parentData.body,
                childBody: childData.body,
                activationMode: p.activationMode || 'hold',
                isOn: false,
                lastKeyStateCCW: false,
                lastKeyStateCW: false,
                lastKeyState: false
            });

            this.physics.addConstraint(hingeConstraint, true);
            this.physics.ammoObjects.push(hingeConstraint, axisA, axisB);

            Ammo.destroy(trA);
            Ammo.destroy(trB);
            return;
        }

        let constraint;
        if (typeof Ammo.btGeneric6DofSpring2Constraint !== 'undefined') {
            constraint = new Ammo.btGeneric6DofSpring2Constraint(parentData.body, childData.body, trA, trB, 0);
        } else {
            constraint = new Ammo.btGeneric6DofSpringConstraint(parentData.body, childData.body, trA, trB, true);
        }

        const axisMap = { 'x': 0, 'y': 1, 'z': 2, 'rx': 3, 'ry': 4, 'rz': 5 };
        const actuatorIdx = p.actuatorAxis && p.actuatorAxis !== 'none' ? axisMap[p.actuatorAxis] : -1;
        const isActuator = (idx) => idx === actuatorIdx;

        const instanceLL = p.linearLimits || {};
        const defLL = partDef.linearLimits || {};
        const getLL = (axis, isLocked, idx) => {
            if (isActuator(idx)) return { min: -1e30, max: 1e30 };
            if (isLocked) return { min: 0, max: 0 };
            if (instanceLL[axis]) return { min: instanceLL[axis][0], max: instanceLL[axis][1] };
            if (defLL[axis]) return { min: defLL[axis][0], max: defLL[axis][1] };
            return { min: -10, max: 10 };
        };

        const lx = getLL('x', la.x, 0);
        const ly = getLL('y', la.y, 1);
        const lz = getLL('z', la.z, 2);

        const limitLinLower = new Ammo.btVector3(lx.min, ly.min, lz.min);
        const limitLinUpper = new Ammo.btVector3(lx.max, ly.max, lz.max);

        const degToRad = Math.PI / 180;
        const getAL = (axis, isLocked, limit, idx) => {
             if (isActuator(idx)) return { min: -1e30, max: 1e30 }; 
             if (isLocked) return { min: 0, max: 0 };
             return { min: (al[axis] > 0 ? -al[axis] * degToRad : -Math.PI), max: (al[axis] > 0 ? al[axis] * degToRad : Math.PI) };
        };

        const ax = getAL('x', la.rx, al.x, 3);
        const ay = getAL('y', la.ry, al.y, 4);
        const az = getAL('z', la.rz, al.z, 5);

        const limitAngLower = new Ammo.btVector3(ax.min, ay.min, az.min);
        const limitAngUpper = new Ammo.btVector3(ax.max, ay.max, az.max);

        constraint.setLinearLowerLimit(limitLinLower);
        constraint.setLinearUpperLimit(limitLinUpper);
        constraint.setAngularLowerLimit(limitAngLower);
        constraint.setAngularUpperLimit(limitAngUpper);

        const checkLock = (val, idx) => val && !isActuator(idx);
        const lockedMap = [
            checkLock(la.x, 0), checkLock(la.y, 1), checkLock(la.z, 2),
            checkLock(la.rx, 3), checkLock(la.ry, 4), checkLock(la.rz, 5)
        ];
        const springMap = [sp.x, sp.y, sp.z, sp.rx, sp.ry, sp.rz];

        const isSpring2 = typeof Ammo.btGeneric6DofSpring2Constraint !== 'undefined';
        let normalizedDamping;
        if (isSpring2) {
            normalizedDamping = damping;
        } else {
            normalizedDamping = Math.max(0.001, 1.0 - (damping / 10000));
        }

        for (let i = 0; i < 6; i++) {
            if (constraint.enableSpring) {
                if (!lockedMap[i]) {
                    constraint.enableSpring(i, true);
                    const axisStiffness = springMap[i] ? stiffness : 0;
                    constraint.setStiffness(i, axisStiffness);
                    constraint.setDamping(i, normalizedDamping);
                    if (constraint.setBounce) {
                        constraint.setBounce(i, 0);
                    }
                } else {
                    constraint.enableSpring(i, false);
                }
            }
        }

        if (constraint.setEquilibriumPoint) {
            try {
                constraint.setEquilibriumPoint();
            } catch (e) {
                for (let i = 0; i < 6; i++) {
                    if (!lockedMap[i]) {
                        constraint.setEquilibriumPoint(i);
                    }
                }
            }
        }

        if (p.actuatorAxis && p.actuatorAxis !== 'none') {
            const axisVecMap = { 'rx': new THREE.Vector3(1, 0, 0), 'ry': new THREE.Vector3(0, 1, 0), 'rz': new THREE.Vector3(0, 0, 1) };
            const axisIndexMap = { 'rx': 3, 'ry': 4, 'rz': 5 };
            const localAxisVec = axisVecMap[p.actuatorAxis];
            const axisIdx = axisIndexMap[p.actuatorAxis];

            if (localAxisVec && axisIdx !== undefined) {
                const speed = p.actuatorSpeed ?? 10.0;
                const force = p.actuatorForce ?? 500.0;
                const keyCCW = p.actuatorKeyCCW;
                const keyCW = p.actuatorKeyCW;

                if (constraint.enableSpring) {
                    constraint.enableSpring(axisIdx, false);
                }

                const jointAxisWorld = localAxisVec.clone().applyQuaternion(bridgeRootQuat);
                const bodyARot = parentData.visualRoot.quaternion.clone();
                const bodyAInv = bodyARot.clone().invert();
                const axisLocalA = jointAxisWorld.clone().applyQuaternion(bodyAInv);

                this.sim.vehicle.jointMotors.push({
                    type: 'servo_torque',
                    constraint: constraint,
                    axisIndex: axisIdx,
                    axisLocalA: axisLocalA,
                    targetSpeed: speed,
                    maxForce: force,
                    keyCCW: keyCCW,
                    keyCW: keyCW,
                    currentSpeed: 0,
                    parentBody: parentData.body,
                    childBody: childData.body,
                    isLocked: false  
                });
            }
        }

        this.physics.addConstraint(constraint, true);
        this.physics.ammoObjects.push(constraint, trA, trB, limitLinLower, limitLinUpper, limitAngLower, limitAngUpper);
    }
}
