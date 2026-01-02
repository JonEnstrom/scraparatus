import * as THREE from 'three';
import { TrailSystem } from '../TrailSystem.js';

export class PhysicsWorld {
    constructor(simulator) {
        this.sim = simulator;
        this.world = null;
        this.dispatcher = null;
        this.broadphase = null;
        this.solver = null;
        this.collisionConfig = null;
        this.ammoObjects = [];
        this.tempTransform = null;
    }

    init() {
        if (!window.Ammo) {
            console.error("Ammo.js not initialized");
            return false;
        }

        this.collisionConfig = new Ammo.btDefaultCollisionConfiguration();
        this.dispatcher = new Ammo.btCollisionDispatcher(this.collisionConfig);
        this.broadphase = new Ammo.btDbvtBroadphase();
        this.solver = new Ammo.btSequentialImpulseConstraintSolver();
        this.world = new Ammo.btDiscreteDynamicsWorld(this.dispatcher, this.broadphase, this.solver, this.collisionConfig);
        this.world.setGravity(new Ammo.btVector3(0, -9.81, 0));

        const solverInfo = this.world.getSolverInfo();
        if (solverInfo.set_m_numIterations) solverInfo.set_m_numIterations(20);
        if (solverInfo.set_m_splitImpulse) solverInfo.set_m_splitImpulse(true);
        
        this.tempTransform = new Ammo.btTransform();
        this.ammoObjects.push(this.collisionConfig, this.dispatcher, this.broadphase, this.solver, this.world);

        this.createGround();
        return true;
    }

    createGround() {
        const transform = new Ammo.btTransform();
        transform.setIdentity();
        
        // In space environment, use a smaller platform so ships can fall off edges
        // Unified size: 75 half-extent = 150 total width/depth
        let groundSizeX = 75;
        let groundSizeZ = 75;
        let groundPosX = 0;

        if (this.sim.app.gameMode === 'height_challenge_mp') {
            groundSizeX = 150; // 300 units wide
            groundPosX = 15; // Centered at 15
        }

        transform.setOrigin(new Ammo.btVector3(groundPosX, -0.5, 0));

        const shape = new Ammo.btBoxShape(new Ammo.btVector3(groundSizeX, 0.5, groundSizeZ));
        const motionState = new Ammo.btDefaultMotionState(transform);
        const localInertia = new Ammo.btVector3(0, 0, 0);
        const rbInfo = new Ammo.btRigidBodyConstructionInfo(0, motionState, shape, localInertia);
        const groundBody = new Ammo.btRigidBody(rbInfo);
        groundBody.setRestitution(0.5);
        groundBody.setFriction(1.5); // High friction ground to allow parts to grip
        this.world.addRigidBody(groundBody);
        this.ammoObjects.push(shape, motionState, groundBody);
        
        Ammo.destroy(transform);
        Ammo.destroy(localInertia);
    }

    step(dt) {
        if (this.world) {
            this.world.stepSimulation(dt, 10);
        }
    }

    cleanup(keepWorld = false) {
        if (keepWorld && this.world) {
            // Logic handled by caller for removing specific bodies
            if (this.ammoObjects.length > 8) {
                // Keep the basic world objects (first ~5-8 items pushed)
                // config, dispatcher, broadphase, solver, world, ground shape, ground ms, ground body
                // That's 8 items.
                for (let i = this.ammoObjects.length - 1; i >= 8; i--) {
                    const obj = this.ammoObjects[i];
                    this.destroyAmmoObject(obj);
                }
                this.ammoObjects.splice(8); 
            }
        } else {
             this.ammoObjects.forEach(obj => this.destroyAmmoObject(obj));
            this.ammoObjects = [];
            this.world = null;
            this.tempTransform = null;
        }
    }

    destroyAmmoObject(obj) {
        if (obj && obj.ptr) {
            if (obj instanceof Ammo.btRigidBody && this.world) {
                this.world.removeRigidBody(obj);
            }
            if ((obj instanceof Ammo.btTypedConstraint || (obj.getRigidBodyA && obj.getRigidBodyB)) && this.world) {
                this.world.removeConstraint(obj);
            }
            try { Ammo.destroy(obj); } catch (e) {}
        }
    }

    addRigidBody(body) {
        if (this.world) this.world.addRigidBody(body);
    }
    
    removeRigidBody(body) {
        if (this.world) this.world.removeRigidBody(body);
    }

    addConstraint(constraint, disableCollisions = true) {
        if (this.world) this.world.addConstraint(constraint, disableCollisions);
    }
}
