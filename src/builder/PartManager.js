import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export class PartManager {
    constructor(scene) {
        this.scene = scene;
        this.loader = new GLTFLoader();
        this.parts = {}; // name -> { mesh, sockets: [] }
        this.partOrder = []; // Maintains order from parts.json
    }

    async loadParts() {
        const response = await fetch(`./parts/parts.json?t=${Date.now()}`);
        const config = await response.json();

        const loadPromises = config.models.map((modelCfg, orderIndex) => {
            if (modelCfg.files) {
                return this.loadCompositePart(modelCfg, orderIndex);
            }

            const file = typeof modelCfg === 'string' ? modelCfg : modelCfg.file;
            const name = typeof modelCfg === 'string' ? file.split('.')[0] : (modelCfg.name || file.split('.')[0]);
            const category = typeof modelCfg === 'string' ? 'hull' : (modelCfg.category || 'hull');
            const mass = typeof modelCfg === 'string' ? 1.0 : (modelCfg.mass || 1.0);
            const thrust = typeof modelCfg === 'string' ? 0.0 : (modelCfg.thrust || 0.0);
            const maxThrust = typeof modelCfg === 'string' ? 0.0 : (modelCfg.maxThrust || thrust || 0.0);
            const stiffness = typeof modelCfg === 'string' ? null : modelCfg.stiffness;
            const damping = typeof modelCfg === 'string' ? null : modelCfg.damping;
            const friction = typeof modelCfg === 'string' ? 0.5 : (modelCfg.friction !== undefined ? modelCfg.friction : 0.5);
            const preserveHierarchy = typeof modelCfg === 'string' ? false : (modelCfg.preserveHierarchy || false);
            const containerMass = typeof modelCfg === 'string' ? null : modelCfg.containerMass;
            const fuelMass = typeof modelCfg === 'string' ? null : modelCfg.fuelMass;
            const metalness = typeof modelCfg === 'string' ? undefined : modelCfg.metalness;
            const roughness = typeof modelCfg === 'string' ? undefined : modelCfg.roughness;
            return this.loadModel(`./parts/${file}`, null, category, mass, thrust, preserveHierarchy, name, maxThrust, stiffness, damping, friction, containerMass, fuelMass, metalness, roughness, orderIndex);
        });

        await Promise.all(loadPromises);

        // Load sockets/config after parts are loaded
        try {
            const res = await fetch(`./parts/sockets.json?t=${Date.now()}`);
            const configData = await res.json();
            for (const [partName, data] of Object.entries(configData)) {
                if (this.parts[partName]) {
                    if (Array.isArray(data)) {
                        this.parts[partName].sockets = data;
                    } else {
                        if (data.sockets) this.parts[partName].sockets = data.sockets;
                        if (data.mass !== undefined) this.parts[partName].mass = data.mass;
                        if (data.friction !== undefined) this.parts[partName].friction = data.friction;
                        if (data.thrust !== undefined) this.parts[partName].thrust = data.thrust;
                        if (data.stiffness !== undefined) this.parts[partName].stiffness = data.stiffness;
                        if (data.damping !== undefined) this.parts[partName].damping = data.damping;
                        if (data.containerMass !== undefined) this.parts[partName].containerMass = data.containerMass;
                        if (data.fuelMass !== undefined) this.parts[partName].fuelMass = data.fuelMass;
                        if (data.metalness !== undefined) this.parts[partName].metalness = data.metalness;
                        if (data.roughness !== undefined) this.parts[partName].roughness = data.roughness;
                        
                        if (data.childOffsets) {
                            this.parts[partName].childOffsets = data.childOffsets;
                            // Apply offsets immediately
                            const root = this.parts[partName].mesh;
                            for (const [childName, offset] of Object.entries(data.childOffsets)) {
                                const child = root.getObjectByName(childName);
                                if (child) {
                                    child.position.set(offset.x, offset.y, offset.z);
                                }
                            }
                        }
                    }
                }
            }
        } catch (err) {
            console.warn('No sockets.json found or error loading it', err);
        }

        return this.parts;
    }

    async loadCompositePart(cfg, orderIndex = 0) {
        const filenames = cfg.files;
        const displayName = cfg.name || 'Composite Part';
        const category = cfg.category || 'hull';

        // Use the first filename as the base for the unique ID
        const baseFilename = filenames[0].split('.')[0];
        const partName = `${baseFilename}_Root_0`; // Standardize naming

        const group = new THREE.Group();
        group.name = partName;

        const compoundEdges = [];

        for (let i = 0; i < filenames.length; i++) {
            const file = filenames[i];
            const url = `./parts/${file}`;
            try {
                const gltf = await new Promise((resolve, reject) => {
                    this.loader.load(url, resolve, undefined, reject);
                });

                // Helper to name/tag sub-parts
                const subRoot = gltf.scene;
                if (i === 0) subRoot.name = 'Body';
                if (i === 1) subRoot.name = 'Ball';

                subRoot.traverse((child) => {
                    if (child.isMesh) {
                        child.castShadow = true;
                        child.receiveShadow = true;
                        // Accumulate edges
                        compoundEdges.push({
                            geom: new THREE.EdgesGeometry(child.geometry),
                            matrix: child.matrix.clone() // relative to its parent (subRoot) - might need world fix if flattened?
                            // Actually, Builder uses ghostMesh which is a clone of 'group'.
                            // The edges are for highlighting.
                        });
                    }
                });
                group.add(subRoot);
            } catch (err) {
                console.error(`Failed to load composite component: ${file}`, err);
            }
        }

        this.parts[partName] = {
            mesh: group,
            edgesGeom: null,
            compoundEdges: compoundEdges,
            sockets: [],
            category: category,
            mass: cfg.mass || 1.0,
            friction: cfg.friction !== undefined ? cfg.friction : 0.5,
            thrust: 0,
            maxThrust: 0,
            stiffness: cfg.stiffness,
            damping: cfg.damping,
            linearLimits: cfg.linearLimits,
            metalness: cfg.metalness,
            roughness: cfg.roughness,
            isCompound: true,
            childOffsets: {},
            displayName: displayName,
            order: orderIndex
        };
    }

    loadModel(url, materialOverride, category, mass, thrust, preserveHierarchy, displayName, maxThrust, stiffness, damping, friction, containerMass, fuelMass, metalness, roughness, orderIndex) {
        return this.loadGLB(url, materialOverride, category, mass, thrust, preserveHierarchy, displayName, maxThrust, stiffness, damping, friction, containerMass, fuelMass, metalness, roughness, orderIndex);
    }

    createFallbackPart(url, category, mass, friction, thrust, maxThrust, stiffness, damping, metalness, roughness, finalDisplayName, orderIndex) {
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const material = new THREE.MeshStandardMaterial({ color: 0xff0000, wireframe: true });
        const mesh = new THREE.Mesh(geometry, material);

        const filename = url.split('/').pop().split('.')[0];
        const partName = `${filename}_Cube_0`;

        this.parts[partName] = {
            mesh: mesh,
            edgesGeom: new THREE.EdgesGeometry(geometry),
            sockets: [],
            category: category,
            mass: mass,
            friction: friction,
            thrust: thrust,
            maxThrust: maxThrust,
            stiffness: stiffness,
            damping: damping,
            metalness: metalness,
            roughness: roughness,
            displayName: finalDisplayName,
            order: orderIndex
        };
        console.warn(`Created fallback part for: ${partName}`);
    }

    loadGLB(url, materialOverride, category = 'hull', mass = 1.0, thrust = 0.0, preserveHierarchy = false, displayName = '', maxThrust = 0.0, stiffness = null, damping = null, friction = 0.5, containerMass = null, fuelMass = null, metalness = undefined, roughness = undefined, orderIndex = 0) {
        return new Promise((resolve) => {
             const filename = url.split('/').pop().split('.')[0];
             const finalDisplayName = displayName || filename;
             this.loader.load(url, (gltf) => {
                if (preserveHierarchy) {
                    const root = gltf.scene;
                    const partName = `${filename}_Root_0`;
                    const compoundEdges = [];

                    root.traverse((child) => {
                        if (child.isMesh) {
                            child.castShadow = true;
                            child.receiveShadow = true;
                            if (materialOverride) child.material = materialOverride;

                            // Store edges and local matrix for correct relative positioning
                            compoundEdges.push({
                                geom: new THREE.EdgesGeometry(child.geometry),
                                matrix: child.matrix.clone()
                            });
                        }
                    });

                    this.parts[partName] = {
                        mesh: root,
                        edgesGeom: null, // Legacy field
                        compoundEdges: compoundEdges,
                        sockets: [],
                        category: category,
                        mass: mass,
                        friction: friction,
                        thrust: thrust,
                        maxThrust: maxThrust,
                        stiffness: stiffness,
                        damping: damping,
                        containerMass: containerMass,
                        fuelMass: fuelMass,
                        metalness: metalness,
                        roughness: roughness,
                        isCompound: true,
                        childOffsets: {},
                        displayName: finalDisplayName,
                        order: orderIndex
                    };
                } else {
                    let meshIndex = 0;
                    gltf.scene.traverse((child) => {
                        if (child.isMesh) {
                            // Skip collision meshes from appearing as separate parts
                            if (child.name.toLowerCase().includes('collision')) return;

                            const baseName = child.name || 'Mesh';

                            // Check for sibling collision meshes to attach
                            let collisionChildren = [];
                            if (child.parent) {
                                child.updateMatrix();
                                const childInv = child.matrix.clone().invert();
                                
                                for (const sibling of child.parent.children) {
                                    if (sibling !== child && sibling.isMesh && sibling.name.toLowerCase().includes('collision')) {
                                        sibling.updateMatrix();
                                        const relMat = childInv.clone().multiply(sibling.matrix);
                                        
                                        const colClone = sibling.clone();
                                        // Reset transform before applying relative matrix
                                        colClone.position.set(0,0,0);
                                        colClone.quaternion.set(0,0,0,1);
                                        colClone.scale.set(1,1,1);
                                        colClone.visible = false; // Ensure collision mesh is invisible
                                        colClone.applyMatrix4(relMat);
                                        
                                        collisionChildren.push(colClone);
                                    }
                                }
                            }

                            const partName = `${filename}_${baseName}_${meshIndex}`;
                            meshIndex++;

                            child.position.set(0,0,0);
                            child.rotation.set(0,0,0);
                            child.scale.set(1,1,1);

                            if (materialOverride) {
                                 child.material = materialOverride;
                            }

                            const finalMesh = child.clone();
                            collisionChildren.forEach(c => finalMesh.add(c));

                            this.parts[partName] = {
                                mesh: finalMesh,
                                edgesGeom: new THREE.EdgesGeometry(child.geometry),
                                sockets: [],
                                category: category,
                                mass: mass,
                                friction: friction,
                                thrust: thrust,
                                maxThrust: maxThrust,
                                stiffness: stiffness,
                                damping: damping,
                                containerMass: containerMass,
                                fuelMass: fuelMass,
                                metalness: metalness,
                                roughness: roughness,
                                displayName: finalDisplayName,
                                order: orderIndex
                            };
                        }
                    });
                }
                resolve();
            }, undefined, (err) => {
                console.error(`Error loading GLB ${url}`, err);
                this.createFallbackPart(url, category, mass, friction, thrust, maxThrust, stiffness, damping, metalness, roughness, finalDisplayName, orderIndex);
                resolve();
            });
        });
    }

    getPart(name) {
        return this.parts[name];
    }

    getAllPartNames() {
        // Return part names sorted by their order property (from parts.json)
        return Object.keys(this.parts).sort((a, b) => {
            const orderA = this.parts[a].order ?? 0;
            const orderB = this.parts[b].order ?? 0;
            return orderA - orderB;
        });
    }
}
