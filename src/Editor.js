import * as THREE from 'three';

export class Editor {
    constructor(app) {
        this.app = app;
        this.scene = app.scene;
        this.camera = app.camera;
        this.renderer = app.renderer;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();

        this.currentPartName = null;
        this.currentPartMesh = null;
        this.socketVisuals = new THREE.Group();
        this.scene.add(this.socketVisuals);
        
        this.hoveredSocketIndex = -1;
        this.selectedSocketIndex = -1;
        
        this.editorMode = 'sockets'; // 'sockets' | 'parts'
        this.selectedPartMeshName = null;

        this.snapHelper = new THREE.Mesh(
            new THREE.SphereGeometry(0.05, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0xffff00, transparent: true, opacity: 0.8 })
        );
        this.scene.add(this.snapHelper);
        this.snapHelper.visible = false;

        this.previewArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 0), 0.5, 0xffff00);
        this.scene.add(this.previewArrow);
        this.previewArrow.visible = false;

        this.onMouseDown = this.onMouseDown.bind(this);
        this.onMouseMove = this.onMouseMove.bind(this);
        
        // Materials
        this.hoverMaterial = new THREE.ShaderMaterial({
            uniforms: { outlineColor: { value: new THREE.Color(0xffff00) }, thickness: { value: 0.02 } },
            vertexShader: `uniform float thickness; void main() { vec3 newPos = position + normal * thickness; gl_Position = projectionMatrix * modelViewMatrix * vec4(newPos, 1.0); }`,
            fragmentShader: `uniform vec3 outlineColor; void main() { gl_FragColor = vec4(outlineColor, 1.0); }`,
            side: THREE.BackSide
        });
        this.selectMaterial = new THREE.ShaderMaterial({
            uniforms: { outlineColor: { value: new THREE.Color(0x00ff00) }, thickness: { value: 0.02 } },
            vertexShader: `uniform float thickness; void main() { vec3 newPos = position + normal * thickness; gl_Position = projectionMatrix * modelViewMatrix * vec4(newPos, 1.0); }`,
            fragmentShader: `uniform vec3 outlineColor; void main() { gl_FragColor = vec4(outlineColor, 1.0); }`,
            side: THREE.BackSide
        });

        // UI Binding
        this.socketList = document.getElementById('socket-list');
        this.btnSave = document.getElementById('btn-save-sockets');
        this.gridSelect = document.getElementById('grid-snap');
        this.editMass = document.getElementById('edit-default-mass');
        this.editThrustGroup = document.getElementById('edit-thrust-group');
        this.editThrust = document.getElementById('edit-default-thrust');
        this.editMetalness = document.getElementById('edit-metalness');
        this.editMetalnessVal = document.getElementById('edit-metalness-val');
        this.editRoughness = document.getElementById('edit-roughness');
        this.editRoughnessVal = document.getElementById('edit-roughness-val');

        // Mode Switching
        this.btnModeSockets = document.getElementById('btn-mode-sockets');
        this.btnModeParts = document.getElementById('btn-mode-parts');
        
        if (this.btnModeSockets && this.btnModeParts) {
            this.btnModeSockets.addEventListener('click', () => this.setEditorMode('sockets'));
            this.btnModeParts.addEventListener('click', () => this.setEditorMode('parts'));
        }

        // Add Socket Mode
        this.checkAddSocketMode = document.getElementById('check-add-socket-mode');
        this.isAddSocketMode = false;
        if (this.checkAddSocketMode) {
            this.checkAddSocketMode.addEventListener('change', (e) => {
                this.isAddSocketMode = e.target.checked;
                console.log('Add Socket Mode:', this.isAddSocketMode);
            });
        }

        // Part Position UI
        this.editPartPosGroup = document.getElementById('edit-part-position');
        this.partPosX = document.getElementById('part-pos-x');
        this.partPosY = document.getElementById('part-pos-y');
        this.partPosZ = document.getElementById('part-pos-z');
        this.selectedPartNameDisplay = document.getElementById('selected-part-name');

        const updatePartPosition = () => {
            if (this.editorMode === 'parts' && this.selectedPartMeshName && this.currentPartMesh) {
                const partDef = this.app.partManager.getPart(this.currentPartName);
                if (!partDef) return;

                // Update the actual preview mesh
                const targetMesh = this.currentPartMesh.getObjectByName(this.selectedPartMeshName);
                if (targetMesh) {
                    const x = parseFloat(this.partPosX.value) || 0;
                    const y = parseFloat(this.partPosY.value) || 0;
                    const z = parseFloat(this.partPosZ.value) || 0;
                    targetMesh.position.set(x, y, z);
                    this.currentPartMesh.updateMatrixWorld(true);
                    
                    // Store offset in partDef
                    if (!partDef.childOffsets) partDef.childOffsets = {};
                    partDef.childOffsets[this.selectedPartMeshName] = { x, y, z };
                    
                    // Refresh sockets as their world position depends on mesh position
                    this.refreshSocketVisuals();
                }
            }
        };

        [this.partPosX, this.partPosY, this.partPosZ].forEach(el => {
            if(el) el.addEventListener('input', updatePartPosition);
        });

        // Socket Position UI
        this.editSocketPosGroup = document.getElementById('edit-socket-position');
        this.sockPosX = document.getElementById('sock-pos-x');
        this.sockPosY = document.getElementById('sock-pos-y');
        this.sockPosZ = document.getElementById('sock-pos-z');

        const updateSocketPosition = () => {
             if (this.selectedSocketIndex !== -1 && this.currentPartName) {
                const partDef = this.app.partManager.getPart(this.currentPartName);
                if (partDef && partDef.sockets[this.selectedSocketIndex]) {
                    const s = partDef.sockets[this.selectedSocketIndex];
                    s.position.x = parseFloat(this.sockPosX.value) || 0;
                    s.position.y = parseFloat(this.sockPosY.value) || 0;
                    s.position.z = parseFloat(this.sockPosZ.value) || 0;
                    this.refreshSocketVisuals();
                }
            }
        };

        [this.sockPosX, this.sockPosY, this.sockPosZ].forEach(el => {
            if(el) el.addEventListener('input', updateSocketPosition);
        });

        // Socket Rotation UI
        this.editSocketRotGroup = document.getElementById('edit-socket-rotation');
        this.sockRotX = document.getElementById('sock-rot-x');
        this.sockRotY = document.getElementById('sock-rot-y');
        this.sockRotZ = document.getElementById('sock-rot-z');

        const updateSocketRotation = () => {
            if (this.selectedSocketIndex !== -1 && this.currentPartName) {
                const partDef = this.app.partManager.getPart(this.currentPartName);
                if (partDef && partDef.sockets[this.selectedSocketIndex]) {
                    const s = partDef.sockets[this.selectedSocketIndex];
                    const euler = new THREE.Euler(
                        THREE.MathUtils.degToRad(parseFloat(this.sockRotX.value) || 0),
                        THREE.MathUtils.degToRad(parseFloat(this.sockRotY.value) || 0),
                        THREE.MathUtils.degToRad(parseFloat(this.sockRotZ.value) || 0),
                        'XYZ'
                    );
                    const q = new THREE.Quaternion().setFromEuler(euler);
                    s.quaternion = { x: q.x, y: q.y, z: q.z, w: q.w };
                    this.refreshSocketVisuals();
                }
            }
        };

        [this.sockRotX, this.sockRotY, this.sockRotZ].forEach(el => {
            if(el) el.addEventListener('input', updateSocketRotation);
        });

        // Socket Properties UI
        this.editSocketPropsGroup = document.getElementById('edit-socket-props');
        this.sockCycle = document.getElementById('sock-cycle');
        console.log('Editor UI Binding - Props Group:', this.editSocketPropsGroup, 'Cycle Checkbox:', this.sockCycle);

        if (this.sockCycle) {
            this.sockCycle.addEventListener('change', (e) => {
                if (this.selectedSocketIndex !== -1 && this.currentPartName) {
                    const partDef = this.app.partManager.getPart(this.currentPartName);
                    if (partDef && partDef.sockets[this.selectedSocketIndex]) {
                        partDef.sockets[this.selectedSocketIndex].isCyclable = e.target.checked;
                        console.log(`Socket ${this.selectedSocketIndex} cyclable set to: ${e.target.checked}`);
                    }
                }
            });
        }

        this.btnSave.addEventListener('click', () => this.saveSockets());
        
        this.editMass.addEventListener('change', (e) => {
            if (this.currentPartName) {
                this.app.partManager.getPart(this.currentPartName).mass = parseFloat(e.target.value);
            }
        });
        this.editThrust.addEventListener('change', (e) => {
            if (this.currentPartName) {
                this.app.partManager.getPart(this.currentPartName).thrust = parseFloat(e.target.value);
            }
        });
        this.editMetalness.addEventListener('input', (e) => {
            if (this.currentPartName) {
                const val = parseFloat(e.target.value);
                this.app.partManager.getPart(this.currentPartName).metalness = val;
                this.editMetalnessVal.innerText = val.toFixed(2);
                // Update preview mesh materials in real-time
                if (this.currentPartMesh) {
                    this.currentPartMesh.traverse((node) => {
                        if (node.isMesh && node.material) {
                            node.material.metalness = val;
                        }
                    });
                }
            }
        });
        this.editRoughness.addEventListener('input', (e) => {
            if (this.currentPartName) {
                const val = parseFloat(e.target.value);
                this.app.partManager.getPart(this.currentPartName).roughness = val;
                this.editRoughnessVal.innerText = val.toFixed(2);
                // Update preview mesh materials in real-time
                if (this.currentPartMesh) {
                    this.currentPartMesh.traverse((node) => {
                        if (node.isMesh && node.material) {
                            node.material.roughness = val;
                        }
                    });
                }
            }
        });

        this.partOffset = new THREE.Vector3(0, 2, 0);
    }

    setEditorMode(mode) {
        this.editorMode = mode;
        console.log(`Editor Mode: ${mode}`);
        
        if (mode === 'sockets') {
            this.btnModeSockets.classList.add('active');
            this.btnModeParts.classList.remove('active');
            this.editPartPosGroup.classList.add('hidden');
            this.socketList.classList.remove('hidden');
            // Re-select socket if any
            if (this.selectedSocketIndex !== -1) {
                this.updateSocketUI();
            }
        } else {
            this.btnModeSockets.classList.remove('active');
            this.btnModeParts.classList.add('active');
            this.editPartPosGroup.classList.remove('hidden');
            this.socketList.classList.add('hidden');
            this.editSocketPosGroup.classList.add('hidden');
            this.editSocketRotGroup.classList.add('hidden');
            if(this.editSocketPropsGroup) this.editSocketPropsGroup.classList.add('hidden');
            
            this.selectedSocketIndex = -1; // Deselect socket
            this.refreshSocketVisuals();
        }
    }

    deselectSocket() {
        this.selectedSocketIndex = -1;
        this.refreshSocketVisuals();
        this.updateSocketUI();
    }

    deleteSelectedSocket() {
        if (this.selectedSocketIndex !== -1) {
            this.removeSocket(this.selectedSocketIndex);
        }
    }

    enter() {
        console.log('Entering Part Editor Mode');
        this.socketVisuals.visible = true;
        this.snapHelper.visible = true;
        
        // Reset Add Mode
        this.isAddSocketMode = false;
        if (this.checkAddSocketMode) this.checkAddSocketMode.checked = false;

        this.app.renderer.domElement.addEventListener('mousedown', this.onMouseDown);
        this.app.renderer.domElement.addEventListener('mousemove', this.onMouseMove);
        
        if (this.currentPartName) {
            this.selectPart(this.currentPartName);
        }
    }

    exit() {
        console.log('Exiting Part Editor Mode');
        this.socketVisuals.visible = false;
        this.snapHelper.visible = false;
        this.previewArrow.visible = false;
        this.app.renderer.domElement.removeEventListener('mousedown', this.onMouseDown);
        this.app.renderer.domElement.removeEventListener('mousemove', this.onMouseMove);
        
        if (this.currentPartMesh) {
            this.scene.remove(this.currentPartMesh);
            this.currentPartMesh = null;
        }
        this.clearOutline();
    }

    update(dt) {
    }

    selectPart(name) {
        if (this.currentPartMesh) {
            this.scene.remove(this.currentPartMesh);
            this.currentPartMesh = null;
        }
        this.currentPartName = name;
        this.selectedSocketIndex = -1;
        this.hoveredSocketIndex = -1;
        this.selectedPartMeshName = null;
        if (this.selectedPartNameDisplay) this.selectedPartNameDisplay.innerText = '';
        
        if (!name) {
            this.refreshSocketVisuals();
            this.updateSocketUI();
            return;
        }

        const partDef = this.app.partManager.getPart(name);
        if (!partDef) return;
        
        this.currentPartMesh = partDef.mesh.clone();
        this.currentPartMesh.position.copy(this.partOffset);

        // Apply saved offsets to the preview mesh
        if (partDef.childOffsets) {
            for (const [childName, offset] of Object.entries(partDef.childOffsets)) {
                const child = this.currentPartMesh.getObjectByName(childName);
                if (child) {
                    child.position.set(offset.x, offset.y, offset.z);
                }
            }
        }

        // Apply material properties to preview mesh
        this.currentPartMesh.traverse((node) => {
            if (node.isMesh && node.material) {
                node.material = node.material.clone();
                node.material.metalness = partDef.metalness ?? 0.0;
                node.material.roughness = partDef.roughness ?? 1.0;
                node.material.envMapIntensity = 1.5; // Boost environment reflections
            }
        });

        this.scene.add(this.currentPartMesh);
        this.currentPartMesh.updateMatrixWorld(true);

        // Populate Editor UI
        this.editMass.value = partDef.mass || 1.0;
        if (partDef.category === 'thruster') {
            this.editThrustGroup.classList.remove('hidden');
            this.editThrust.value = partDef.thrust || 0.0;
        } else {
            this.editThrustGroup.classList.add('hidden');
        }

        this.editMetalness.value = partDef.metalness ?? 0.0;
        this.editMetalnessVal.innerText = (partDef.metalness ?? 0.0).toFixed(2);
        this.editRoughness.value = partDef.roughness ?? 1.0;
        this.editRoughnessVal.innerText = (partDef.roughness ?? 1.0).toFixed(2);

        this.refreshSocketVisuals();
        this.updateSocketUI();
    }

    onMouseMove(event) {
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(this.mouse, this.camera);

        if (this.editorMode === 'sockets') {
            // 1. Check for socket hover
            const socketObjects = [];
            this.socketVisuals.traverse(child => {
                if (child.isMesh && child.userData.socketIndex !== undefined) {
                    socketObjects.push(child);
                }
            });

            const socketIntersects = this.raycaster.intersectObjects(socketObjects);
            
            let newHoverIndex = -1;
            if (socketIntersects.length > 0) {
                newHoverIndex = socketIntersects[0].object.userData.socketIndex;
            }

            if (this.hoveredSocketIndex !== newHoverIndex) {
                this.hoveredSocketIndex = newHoverIndex;
                this.refreshSocketVisuals();
                this.syncSocketUIHover();
            }

            if (this.hoveredSocketIndex !== -1) {
                this.snapHelper.visible = false;
                this.previewArrow.visible = false;
                return;
            }

            // 2. If no socket hover, update snap helper on mesh
            this.updateSnapHelper();
        } else {
            // Part Mode Hover
            this.snapHelper.visible = false;
            this.previewArrow.visible = false;
        }
    }

    syncSocketUIHover() {
        const items = this.socketList.querySelectorAll('.socket-item');
        items.forEach((item, idx) => {
            if (idx === this.hoveredSocketIndex) {
                item.classList.add('hovered');
            } else {
                item.classList.remove('hovered');
            }
        });
    }

    updateSnapHelper() {
        if (!this.currentPartMesh) return;
        const intersects = this.raycaster.intersectObject(this.currentPartMesh, true);

        if (intersects.length > 0) {
            const hit = intersects[0];
            const snappedPos = this.getSnappedPosition(hit.point, hit.face.normal);
            this.snapHelper.position.copy(snappedPos);
            this.snapHelper.visible = true;

            // Update Preview Arrow
            this.previewArrow.position.copy(snappedPos);
            this.previewArrow.setDirection(hit.face.normal);
            this.previewArrow.visible = true;
        } else {
            this.snapHelper.visible = false;
            this.previewArrow.visible = false;
        }
    }

    getSnappedPosition(point, normal) {
        const gridVal = parseFloat(this.gridSelect.value);
        if (gridVal <= 0) return point.clone();

        const snapped = point.clone();
        
        // Find dominant axis of normal to keep the point on the surface
        const nx = Math.abs(normal.x);
        const ny = Math.abs(normal.y);
        const nz = Math.abs(normal.z);
        
        if (nx >= ny && nx >= nz) {
            // X is dominant, snap Y and Z
            snapped.y = Math.round(snapped.y / gridVal) * gridVal;
            snapped.z = Math.round(snapped.z / gridVal) * gridVal;
        } else if (ny >= nx && ny >= nz) {
            // Y is dominant, snap X and Z
            snapped.x = Math.round(snapped.x / gridVal) * gridVal;
            snapped.z = Math.round(snapped.z / gridVal) * gridVal;
        } else {
            // Z is dominant, snap X and Y
            snapped.x = Math.round(snapped.x / gridVal) * gridVal;
            snapped.y = Math.round(snapped.y / gridVal) * gridVal;
        }
        
        return snapped;
    }

    onMouseDown(event) {
        if (event.target !== this.app.renderer.domElement) return;

        if (this.editorMode === 'sockets') {
            if (this.hoveredSocketIndex !== -1) {
                this.selectedSocketIndex = this.hoveredSocketIndex;
                this.refreshSocketVisuals();
                this.updateSocketUI();
                return;
            }

            if (!this.currentPartMesh) return;
            const intersects = this.raycaster.intersectObject(this.currentPartMesh, true);
            if (intersects.length > 0) {
                if (this.isAddSocketMode) {
                    this.addSocketAtIntersection(intersects[0]);
                } else {
                    // If not in add mode and we clicked the mesh but missed a socket, 
                    // just deselect (already handled by socket hit check returning earlier)
                    this.deselectSocket();
                }
            } else {
                // Background click: deselect
                this.deselectSocket();
            }
        } else if (this.editorMode === 'parts') {
            // Handle Part Selection
            if (!this.currentPartMesh) return;
            const intersects = this.raycaster.intersectObject(this.currentPartMesh, true);
            
            if (intersects.length > 0) {
                const hit = intersects[0];
                let targetMesh = hit.object;
                
                // Find the direct child of the root Group
                // We know this.currentPartMesh is the root clone
                while (targetMesh.parent && targetMesh.parent !== this.currentPartMesh) {
                    targetMesh = targetMesh.parent;
                }

                if (targetMesh.parent === this.currentPartMesh) {
                    this.selectedPartMeshName = targetMesh.name;
                    this.selectedPartNameDisplay.innerText = this.selectedPartMeshName;
                    
                    // Populate inputs
                    this.partPosX.value = targetMesh.position.x.toFixed(3);
                    this.partPosY.value = targetMesh.position.y.toFixed(3);
                    this.partPosZ.value = targetMesh.position.z.toFixed(3);
                } else {
                    this.selectedPartMeshName = null;
                    this.selectedPartNameDisplay.innerText = "Root (Cannot Move)";
                }
            } else {
                this.selectedPartMeshName = null;
                this.selectedPartNameDisplay.innerText = "";
            }
        }
    }

    addSocketAtIntersection(hit) {
        // Calculate snap
        const position = this.getSnappedPosition(hit.point, hit.face.normal); 
        const normal = hit.face.normal.clone();

        const partDef = this.app.partManager.getPart(this.currentPartName);
        let meshName = null;
        let localPos, localQuat;

        // Determine if we are hitting a sub-component of a compound part
        if (partDef.isCompound) {
            // Traverse up from hit object to find the direct child of the root Group
            let targetMesh = hit.object;
            while(targetMesh.parent && targetMesh.parent !== this.currentPartMesh) {
                 targetMesh = targetMesh.parent;
            }
            
            if (targetMesh && targetMesh !== this.currentPartMesh) {
                meshName = targetMesh.name;
                // Calculate position relative to this sub-mesh
                localPos = targetMesh.worldToLocal(position.clone());
                
                // For rotation: Construct a dummy at World Pos looking at World Normal
                const dummyObj = new THREE.Object3D();
                dummyObj.position.copy(position);
                dummyObj.lookAt(position.clone().add(normal));
                
                // Convert World Quaternion to Local Quaternion relative to targetMesh
                const worldQuat = dummyObj.quaternion.clone();
                const invParentQuat = targetMesh.getWorldQuaternion(new THREE.Quaternion()).invert();
                localQuat = invParentQuat.multiply(worldQuat);
            } else {
                // Fallback to root if structure is unexpected
                localPos = this.currentPartMesh.worldToLocal(position.clone());
                const dummyObj = new THREE.Object3D();
                dummyObj.position.copy(position);
                dummyObj.lookAt(position.clone().add(normal));
                localQuat = dummyObj.quaternion;
            }
        } else {
            // Standard Part
            localPos = this.currentPartMesh.worldToLocal(position.clone());
            const dummyObj = new THREE.Object3D();
            dummyObj.position.copy(position);
            dummyObj.lookAt(position.clone().add(normal));
            localQuat = dummyObj.quaternion;
        }
        
        const socketDef = {
            position: { x: localPos.x, y: localPos.y, z: localPos.z },
            quaternion: { x: localQuat.x, y: localQuat.y, z: localQuat.z, w: localQuat.w }
        };

        if (meshName) {
            socketDef.meshName = meshName;
            console.log(`Added socket to sub-part: ${meshName}`);
        }

        partDef.sockets.push(socketDef);
        // Do NOT select the new socket automatically
        this.refreshSocketVisuals();
        this.updateSocketUI();
    }

    refreshSocketVisuals() {
        while(this.socketVisuals.children.length > 0){ 
            this.socketVisuals.remove(this.socketVisuals.children[0]); 
        }

        const partDef = this.app.partManager.getPart(this.currentPartName);
        if (!partDef) return;

        partDef.sockets.forEach((s, index) => {
            const group = new THREE.Group();
            
            let worldPos, worldQuat;

            if (s.meshName && partDef.isCompound && this.currentPartMesh) {
                const targetMesh = this.currentPartMesh.getObjectByName(s.meshName);
                if (targetMesh) {
                    const localPos = new THREE.Vector3(s.position.x, s.position.y, s.position.z);
                    worldPos = localPos.applyMatrix4(targetMesh.matrixWorld);
                    
                    const localQuat = new THREE.Quaternion(s.quaternion.x, s.quaternion.y, s.quaternion.z, s.quaternion.w);
                    const meshWorldQuat = new THREE.Quaternion();
                    targetMesh.getWorldQuaternion(meshWorldQuat);
                    worldQuat = meshWorldQuat.multiply(localQuat);
                } else {
                    // Fallback
                    worldPos = new THREE.Vector3(s.position.x, s.position.y, s.position.z).add(this.partOffset);
                    worldQuat = new THREE.Quaternion(s.quaternion.x, s.quaternion.y, s.quaternion.z, s.quaternion.w);
                }
            } else {
                worldPos = new THREE.Vector3(s.position.x, s.position.y, s.position.z).add(this.partOffset);
                worldQuat = new THREE.Quaternion(s.quaternion.x, s.quaternion.y, s.quaternion.z, s.quaternion.w);
            }

            group.position.copy(worldPos);
            group.quaternion.copy(worldQuat);

            const isSelected = index === this.selectedSocketIndex;
            const isHovered = index === this.hoveredSocketIndex;
            const isCycleable = (s.isCyclable === true);

            let color = 0xff0000; // Default Red
            if (isSelected) color = 0x00ff00; // Selected Green
            else if (isHovered) color = 0xffff00; // Hovered Yellow
            else if (isCycleable) color = 0x00ffff; // Cycleable Cyan

            const sphere = new THREE.Mesh(
                new THREE.SphereGeometry(0.1, 8, 8),
                new THREE.MeshBasicMaterial({ color: color })
            );
            sphere.userData.socketIndex = index;
            group.add(sphere);

            if (isSelected || isHovered) {
                const outline = sphere.clone();
                outline.material = isSelected ? this.selectMaterial : this.hoverMaterial;
                outline.scale.setScalar(1.2);
                group.add(outline);
            }

            const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 0), 0.5, isSelected ? 0x00ff00 : 0xffff00);
            group.add(arrow);

            // Z-rotation helper (points along local X axis, halfway up the main arrow)
            const zHelper = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 0.25), 0.25, isSelected ? 0x00ffff : 0x00cccc);
            group.add(zHelper);

            this.socketVisuals.add(group);
        });
    }

    clearOutline() {
        this.hoveredSocketIndex = -1;
        this.selectedSocketIndex = -1;
    }

    updateSocketUI() {
        this.socketList.innerHTML = '';
        const partDef = this.app.partManager.getPart(this.currentPartName);
        if (!partDef) return;
        
        // Populate inputs if selected
        if (this.selectedSocketIndex !== -1) {
            const s = partDef.sockets[this.selectedSocketIndex];
            const q = new THREE.Quaternion(s.quaternion.x, s.quaternion.y, s.quaternion.z, s.quaternion.w);
            const euler = new THREE.Euler().setFromQuaternion(q, 'XYZ');
            
            this.sockRotX.value = THREE.MathUtils.radToDeg(euler.x).toFixed(1);
            this.sockRotY.value = THREE.MathUtils.radToDeg(euler.y).toFixed(1);
            this.sockRotZ.value = THREE.MathUtils.radToDeg(euler.z).toFixed(1);
            
            this.sockPosX.value = s.position.x.toFixed(3);
            this.sockPosY.value = s.position.y.toFixed(3);
            this.sockPosZ.value = s.position.z.toFixed(3);

            if (this.sockCycle) {
                const isCyclable = (s.isCyclable === true);
                this.sockCycle.checked = isCyclable;
                console.log(`Socket ${this.selectedSocketIndex} UI updated. Cyclable: ${isCyclable}`);
            }

            this.editSocketRotGroup.classList.remove('hidden');
            this.editSocketPosGroup.classList.remove('hidden');
            if(this.editSocketPropsGroup) {
                this.editSocketPropsGroup.classList.remove('hidden');
                // Force display style just in case class is overridden
                this.editSocketPropsGroup.style.display = 'block';
            }
        } else {
            this.editSocketRotGroup.classList.add('hidden');
            this.editSocketPosGroup.classList.add('hidden');
            if(this.editSocketPropsGroup) {
                this.editSocketPropsGroup.classList.add('hidden');
                this.editSocketPropsGroup.style.display = 'none';
            }
        }

        partDef.sockets.forEach((s, index) => {
            const div = document.createElement('div');
            div.className = 'socket-item' + (index === this.selectedSocketIndex ? ' selected' : '');
            if (index === this.hoveredSocketIndex) div.classList.add('hovered');

            const meshLabel = s.meshName ? ` <span style="font-size:0.8em; color:#aaa;">(${s.meshName})</span>` : '';
            div.innerHTML = `<span>Socket ${index}${meshLabel}</span> <button data-index="${index}">X</button>`;
            
            div.addEventListener('click', (e) => {
                if (e.target.tagName === 'BUTTON') return;
                this.selectedSocketIndex = index;
                this.refreshSocketVisuals();
                this.updateSocketUI();
            });

            div.querySelector('button').addEventListener('click', (e) => {
                e.stopPropagation();
                this.removeSocket(index);
            });

            this.socketList.appendChild(div);
        });
    }

    removeSocket(index) {
        const partDef = this.app.partManager.getPart(this.currentPartName);
        partDef.sockets.splice(index, 1);
        if (this.selectedSocketIndex === index) this.selectedSocketIndex = -1;
        this.refreshSocketVisuals();
        this.updateSocketUI();
    }

    saveSockets() {
        const parts = this.app.partManager.parts;
        const configData = {};
        for (const [name, data] of Object.entries(parts)) {
            configData[name] = {
                sockets: data.sockets || [],
                mass: data.mass || 1.0,
                thrust: data.thrust || 0.0,
                metalness: data.metalness ?? 0.0,
                roughness: data.roughness ?? 1.0,
                childOffsets: data.childOffsets || {}
            };
        }
        
        const apiUrl = `http://${window.location.hostname}:3002/api/save-sockets`;
        fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(configData)
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                console.log('Part configurations saved successfully!');
                alert('Part configurations saved successfully!');
            } else {
                console.error('Error saving configurations:', data);
                alert('Error saving configurations: ' + (data.error || 'Unknown error'));
            }
        })
        .catch(err => {
            console.error('Network error saving configurations:', err);
            alert('Error saving configurations (Network Error).');
        });
    }
}