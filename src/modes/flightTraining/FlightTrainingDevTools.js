import * as THREE from 'three';
import { eventBus } from '../../core/EventBus.js';
import { Events } from '../../core/Events.js';

export class FlightTrainingDevTools {
    constructor(mode) {
        this.mode = mode;
        this.isActive = false;
        this.builds = [];
        
        // Gizmo / Interaction State
        this.gizmoMode = 'translate'; // 'translate' | 'scale'
        this.gizmoGroup = new THREE.Group();
        this.gizmoHandles = [];
        this.selectedHandle = null;
        this.isDragging = false;
        
        // Dragging Math
        this.raycaster = new THREE.Raycaster();
        this.pointer = new THREE.Vector2();
        this.planeNormal = new THREE.Vector3();
        this.dragPlane = new THREE.Plane();
        this.dragStartPoint = new THREE.Vector3(); // Intersection point on plane
        this.objectStartPos = new THREE.Vector3();
        this.objectStartScale = new THREE.Vector3();
        
        // Focus State
        this.focusing = false;
        this.focusAlpha = 0;
        this.focusStartPos = new THREE.Vector3();
        this.focusTargetPos = new THREE.Vector3();
        this.focusStartQuat = new THREE.Quaternion();
        this.focusTargetQuat = new THREE.Quaternion();

        // Bind events
        this._onPointerDown = this.onPointerDown.bind(this);
        this._onPointerMove = this.onPointerMove.bind(this);
        this._onPointerUp = this.onPointerUp.bind(this);

        this.initUI();
    }

    async initUI() {
        // Create container for dev tools
        this.container = document.createElement('div');
        this.container.style.position = 'absolute';
        this.container.style.top = '10px';
        this.container.style.left = '300px';
        this.container.style.width = '280px';
        this.container.style.backgroundColor = 'rgba(0, 0, 0, 0.85)';
        this.container.style.color = '#eee';
        this.container.style.padding = '15px';
        this.container.style.display = 'none';
        this.container.style.flexDirection = 'column';
        this.container.style.gap = '12px';
        this.container.style.zIndex = '1000';
        this.container.style.borderRadius = '8px';
        this.container.style.border = '1px solid #444';
        this.container.style.fontFamily = 'monospace';
        
        // Header
        const header = document.createElement('div');
        header.style.display = 'flex';
        header.style.justifyContent = 'space-between';
        header.style.alignItems = 'center';
        
        const title = document.createElement('h3');
        title.textContent = 'Level Editor';
        title.style.margin = '0';
        title.style.fontSize = '16px';
        title.style.color = '#64ffda';
        
        const focusBtn = document.createElement('button');
        focusBtn.textContent = 'Focus Goal';
        focusBtn.style.padding = '4px 8px';
        focusBtn.style.fontSize = '11px';
        focusBtn.style.cursor = 'pointer';
        focusBtn.onclick = () => this.focusGoal();
        
        header.appendChild(title);
        header.appendChild(focusBtn);
        this.container.appendChild(header);
        
        // Round Selector
        const roundControl = document.createElement('div');
        roundControl.style.display = 'flex';
        roundControl.style.alignItems = 'center';
        roundControl.style.justifyContent = 'space-between';
        roundControl.style.background = '#222';
        roundControl.style.padding = '5px';
        roundControl.style.borderRadius = '4px';
        
        const prevBtn = document.createElement('button');
        prevBtn.textContent = '◀';
        prevBtn.style.background = 'none';
        prevBtn.style.border = 'none';
        prevBtn.style.color = '#fff';
        prevBtn.style.cursor = 'pointer';
        prevBtn.onclick = () => this.changeRound(-1);
        
        this.roundLabel = document.createElement('span');
        this.roundLabel.textContent = 'Round 1';
        this.roundLabel.style.fontWeight = 'bold';
        
        const nextBtn = document.createElement('button');
        nextBtn.textContent = '▶';
        nextBtn.style.background = 'none';
        nextBtn.style.border = 'none';
        nextBtn.style.color = '#fff';
        nextBtn.style.cursor = 'pointer';
        nextBtn.onclick = () => this.changeRound(1);
        
        roundControl.appendChild(prevBtn);
        roundControl.appendChild(this.roundLabel);
        roundControl.appendChild(nextBtn);
        this.container.appendChild(roundControl);
        
        // Add/Delete Round
        const roundActions = document.createElement('div');
        roundActions.style.display = 'flex';
        roundActions.style.gap = '5px';
        
        const addBtn = document.createElement('button');
        addBtn.textContent = 'Add New Round';
        addBtn.style.flex = '1';
        addBtn.onclick = () => this.addRound();
        
        const delBtn = document.createElement('button');
        delBtn.textContent = 'Delete';
        delBtn.style.flex = '1';
        delBtn.style.background = '#552222';
        delBtn.onclick = () => this.deleteRound();
        
        roundActions.appendChild(addBtn);
        roundActions.appendChild(delBtn);
        this.container.appendChild(roundActions);
        
        // Round Name / Subtitle
        const nameRow = document.createElement('div');
        nameRow.style.display = 'flex';
        nameRow.style.flexDirection = 'column';
        nameRow.style.gap = '5px';
        nameRow.innerHTML = '<label style="font-size:12px;color:#aaa">Round Title:</label>';
        
        this.nameInput = document.createElement('textarea');
        this.nameInput.style.background = '#333';
        this.nameInput.style.color = '#fff';
        this.nameInput.style.border = '1px solid #555';
        this.nameInput.style.padding = '4px';
        this.nameInput.style.height = '40px'; // Slightly smaller for title
        this.nameInput.style.resize = 'vertical';
        this.nameInput.onchange = () => {
            const round = this.mode.levels.rounds[this.mode.currentRoundIndex];
            if (round) {
                round.name = this.nameInput.value;
            }
        };
        nameRow.appendChild(this.nameInput);
        this.container.appendChild(nameRow);

        // Separator
        this.container.appendChild(document.createElement('hr'));
        
        // Build Selector
        const buildRow = document.createElement('div');
        buildRow.style.display = 'flex';
        buildRow.style.flexDirection = 'column';
        buildRow.style.gap = '5px';
        buildRow.innerHTML = '<label style="font-size:12px;color:#aaa">Required Vehicle:</label>';
        
        this.buildSelect = document.createElement('select');
        this.buildSelect.style.background = '#333';
        this.buildSelect.style.color = '#fff';
        this.buildSelect.style.border = '1px solid #555';
        this.buildSelect.style.padding = '4px';
        this.buildSelect.onchange = () => this.updateCurrentRoundData();
        buildRow.appendChild(this.buildSelect);

        // Edit Vessel Button
        this.editVesselBtn = document.createElement('button');
        this.editVesselBtn.textContent = 'Edit Vessel';
        this.editVesselBtn.style.marginTop = '5px';
        this.editVesselBtn.style.cursor = 'pointer';
        this.editVesselBtn.style.padding = '8px';
        this.editVesselBtn.style.border = '1px solid #555';
        this.editVesselBtn.style.background = '#333';
        this.editVesselBtn.style.color = '#fff';
        
        this.editVesselBtn.onclick = () => {
            // Determine target mode based on current state or just toggle request
            // We rely on the event listener to update the button visual state
            // But for the action:
            // If we are simulating (or intro/etc), go to builder.
            // If we are in builder, go to simulate.
            // However, we don't track local state perfectly here, so let's check global app state if possible
            // or just assume we want to toggle based on button text.
            
            if (this.editVesselBtn.textContent === 'EXIT EDIT MODE') {
                eventBus.emit(Events.VIEW_MODE_CHANGE_REQUEST, { viewMode: 'simulate' });
            } else {
                eventBus.emit(Events.VIEW_MODE_CHANGE_REQUEST, { viewMode: 'builder' });
            }
        };
        buildRow.appendChild(this.editVesselBtn);

        this.container.appendChild(buildRow);
        
        // Tool Mode
        const toolRow = document.createElement('div');
        toolRow.innerHTML = '<label style="font-size:12px;color:#aaa">Gizmo Mode:</label>';
        toolRow.style.marginTop = '10px';
        
        const toolBtns = document.createElement('div');
        toolBtns.style.display = 'flex';
        toolBtns.style.gap = '5px';
        toolBtns.style.marginTop = '5px';
        
        this.btnTranslate = document.createElement('button');
        this.btnTranslate.textContent = 'Move';
        this.btnTranslate.style.flex = '1';
        this.btnTranslate.onclick = () => this.setGizmoMode('translate');
        
        this.btnScale = document.createElement('button');
        this.btnScale.textContent = 'Resize';
        this.btnScale.style.flex = '1';
        this.btnScale.onclick = () => this.setGizmoMode('scale');
        
        toolBtns.appendChild(this.btnTranslate);
        toolBtns.appendChild(this.btnScale);
        toolRow.appendChild(toolBtns);
        this.container.appendChild(toolRow);
        
        // Save Button
        const saveBtn = document.createElement('button');
        saveBtn.textContent = 'SAVE ALL LEVELS';
        saveBtn.style.marginTop = '15px';
        saveBtn.style.backgroundColor = '#2e7d32';
        saveBtn.style.color = 'white';
        saveBtn.style.padding = '10px';
        saveBtn.style.border = 'none';
        saveBtn.style.cursor = 'pointer';
        saveBtn.style.fontWeight = 'bold';
        saveBtn.onclick = () => this.saveLevels();
        this.container.appendChild(saveBtn);
        
        document.body.appendChild(this.container);
        
        // Load builds list
        await this.loadBuildsList();
        
        // Init visual gizmo
        this.createGizmos();
        
        // Default visual state
        this.setGizmoMode('translate');
    }
    
    // ============================================
    // Logic: Gizmo Creation
    // ============================================
    
    createGizmos() {
        // Clear existing
        while(this.gizmoGroup.children.length > 0){ 
            this.gizmoGroup.remove(this.gizmoGroup.children[0]); 
        }
        this.gizmoHandles = [];

        // Materials
        const matRed = new THREE.MeshBasicMaterial({ color: 0xff0000, depthTest: false, transparent: true, opacity: 0.8 });
        const matGreen = new THREE.MeshBasicMaterial({ color: 0x00ff00, depthTest: false, transparent: true, opacity: 0.8 });
        const matBlue = new THREE.MeshBasicMaterial({ color: 0x0088ff, depthTest: false, transparent: true, opacity: 0.8 });
        const matHighlight = new THREE.MeshBasicMaterial({ color: 0xffff00, depthTest: false });

        this.materials = { red: matRed, green: matGreen, blue: matBlue, highlight: matHighlight };

        // 1. Translation Handles (Arrows)
        const arrowLen = 5;
        const arrowRadius = 0.2;
        const coneRadius = 0.6;
        const coneLen = 1.0;

        // X Axis
        this.createArrow(new THREE.Vector3(1, 0, 0), matRed, 'translate', 'x');
        // Y Axis
        this.createArrow(new THREE.Vector3(0, 1, 0), matGreen, 'translate', 'y');
        // Z Axis
        this.createArrow(new THREE.Vector3(0, 0, 1), matBlue, 'translate', 'z');
        
        // 2. Scale Handles (Cubes on faces)
        const cubeSize = 1.0;
        const dist = 5; // Visual distance, updated in loop
        
        this.createCube(new THREE.Vector3(1, 0, 0), matRed, 'scale', 'x');
        this.createCube(new THREE.Vector3(0, 1, 0), matGreen, 'scale', 'y');
        this.createCube(new THREE.Vector3(0, 0, 1), matBlue, 'scale', 'z');
    }

    createArrow(dir, mat, mode, axis) {
        const group = new THREE.Group();
        group.userData = { type: mode, axis: axis, originalMat: mat };
        
        const lineGeo = new THREE.CylinderGeometry(0.1, 0.1, 4, 8);
        lineGeo.translate(0, 2, 0);
        lineGeo.rotateX(Math.PI/2);
        if (dir.y > 0.5) { lineGeo.rotateX(-Math.PI/2); lineGeo.rotateZ(0); } // Y is up
        if (dir.z > 0.5) { lineGeo.rotateX(0); lineGeo.rotateY(Math.PI/2); } // Z

        // Correction for rotation logic above is messy, let's just lookAt
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4, 8), mat);
        shaft.position.copy(dir.clone().multiplyScalar(2));
        shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.0, 16), mat);
        head.position.copy(dir.clone().multiplyScalar(4));
        head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        
        // Hitbox (Invisible larger cylinder for easier clicking)
        const hitbox = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 5, 8), new THREE.MeshBasicMaterial({ visible: false }));
        hitbox.position.copy(dir.clone().multiplyScalar(2.5));
        hitbox.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        hitbox.userData = { isHandle: true, group: group };

        group.add(shaft);
        group.add(head);
        group.add(hitbox); // Add hitbox to group
        
        this.gizmoGroup.add(group);
        this.gizmoHandles.push(hitbox); 
    }

    createCube(dir, mat, mode, axis) {
        const group = new THREE.Group();
        group.userData = { type: mode, axis: axis, originalMat: mat };
        
        const geo = new THREE.BoxGeometry(1.5, 1.5, 1.5);
        const mesh = new THREE.Mesh(geo, mat);
        // Position will be updated dynamically based on goal scale, 
        // but for init let's place it at unit distance
        mesh.position.copy(dir); 
        mesh.userData = { isHandle: true, group: group };
        
        group.add(mesh);
        this.gizmoGroup.add(group);
        this.gizmoHandles.push(mesh);
    }
    
    updateGizmoVisuals() {
        if (!this.mode.goalMesh) return;
        
        const goal = this.mode.goalMesh;
        this.gizmoGroup.position.copy(goal.position);
        // Gizmo doesn't rotate with object usually for AABB editing, 
        // but let's keep it aligned to world axes since goal is AABB.
        
        // Toggle visibility based on mode
        this.gizmoGroup.children.forEach(g => {
            const isScale = g.userData.type === 'scale';
            const isTranslate = g.userData.type === 'translate';
            
            if (this.gizmoMode === 'translate') {
                g.visible = isTranslate;
            } else {
                g.visible = isScale;
            }
            
            // Update Scale Handle Positions to match box edge
            if (isScale && g.visible) {
                const axis = g.userData.axis;
                const dist = (axis === 'x' ? goal.scale.x : (axis === 'y' ? goal.scale.y : goal.scale.z)) / 2;
                // Add a bit of padding
                const pos = new THREE.Vector3();
                pos[axis] = dist + 1.0; 
                g.children[0].position.copy(pos);
            }
        });
    }

    // ============================================
    // Logic: Interaction
    // ============================================

    setupEventHandlers() {
        const canvas = window.app.renderer.domElement;
        // Use capturing to get event before OrbitControls
        canvas.addEventListener('pointerdown', this._onPointerDown, true);
        window.addEventListener('pointermove', this._onPointerMove, true);
        window.addEventListener('pointerup', this._onPointerUp, true);
    }

    removeEventHandlers() {
        if (window.app && window.app.renderer) {
            const canvas = window.app.renderer.domElement;
            canvas.removeEventListener('pointerdown', this._onPointerDown, true);
        }
        window.removeEventListener('pointermove', this._onPointerMove, true);
        window.removeEventListener('pointerup', this._onPointerUp, true);
    }

    getIntersects(event, objects) {
        const rect = window.app.renderer.domElement.getBoundingClientRect();
        this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        
        this.raycaster.setFromCamera(this.pointer, window.app.camera);
        return this.raycaster.intersectObjects(objects, false);
    }

    onPointerDown(event) {
        if (!this.isActive || !this.mode.goalMesh) return;
        
        const intersects = this.getIntersects(event, this.gizmoHandles);
        
        if (intersects.length > 0) {
            // Find the handle group
            let obj = intersects[0].object;
            if (!obj.userData.isHandle) return; // Should be the hitbox or mesh
            
            const group = obj.userData.group;
            if (!group.visible) return;

            // CRITICAL: Stop propagation so OrbitControls doesn't rotate
            event.stopImmediatePropagation();
            event.preventDefault();
            
            this.isDragging = true;
            this.selectedHandle = group;
            
            // Highlight
            group.children.forEach(c => {
                if (c.material && c !== obj) c.material = this.materials.highlight; // Don't highlight invisible hitbox
                if (c.material && c === obj && c.visible) c.material = this.materials.highlight;
            });
            
            // Disable Orbit Controls explicitly as backup
            if (window.app.controls) window.app.controls.enabled = false;
            
            // Setup Drag Plane
            const axis = this.selectedHandle.userData.axis;
            
            // Plane normal: Cross product of axis and (axis cross eye) -> perpendicular to axis, facing camera
            this.planeNormal.copy(window.app.camera.getWorldDirection(new THREE.Vector3())).multiplyScalar(-1);
            this.dragPlane.setFromNormalAndCoplanarPoint(this.planeNormal, this.mode.goalMesh.position);
            
            // Find intersect on plane
            this.raycaster.ray.intersectPlane(this.dragPlane, this.dragStartPoint);
            
            this.objectStartPos.copy(this.mode.goalMesh.position);
            this.objectStartScale.copy(this.mode.goalMesh.scale);
        }
    }

    onPointerMove(event) {
        if (!this.isActive) return;

        if (this.isDragging && this.selectedHandle) {
            event.stopImmediatePropagation();
            event.preventDefault();

            // Calculate Drag
            const rect = window.app.renderer.domElement.getBoundingClientRect();
            this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
            this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
            this.raycaster.setFromCamera(this.pointer, window.app.camera);
            
            const currentPoint = new THREE.Vector3();
            if (this.raycaster.ray.intersectPlane(this.dragPlane, currentPoint)) {
                
                const delta = new THREE.Vector3().subVectors(currentPoint, this.dragStartPoint);
                const axis = this.selectedHandle.userData.axis;
                const type = this.selectedHandle.userData.type;
                
                if (type === 'translate') {
                    // Project delta onto axis
                    const axisVec = new THREE.Vector3();
                    axisVec[axis] = 1;
                    const proj = delta.dot(axisVec);
                    
                    const newPos = this.objectStartPos.clone();
                    newPos[axis] += proj;
                    this.mode.goalMesh.position.copy(newPos);
                    
                } else if (type === 'scale') {
                     // Project delta onto axis
                    const axisVec = new THREE.Vector3();
                    axisVec[axis] = 1;
                    const proj = delta.dot(axisVec);
                    
                    // Uniform Scale for Sphere
                    // Use X scale as the master
                    const currentScale = this.objectStartScale.x;
                    const newScaleVal = Math.max(1, currentScale + proj * 2);
                    
                    this.mode.goalMesh.scale.set(newScaleVal, newScaleVal, newScaleVal);
                }
                
                // Update data model immediately
                this.updateCurrentRoundFromMesh();
            }
            return;
        }

        // Hover Effect
        const intersects = this.getIntersects(event, this.gizmoHandles);
        if (intersects.length > 0) {
            document.body.style.cursor = 'pointer';
        } else {
            document.body.style.cursor = 'default';
        }
    }

    onPointerUp(event) {
        if (this.isDragging) {
            this.isDragging = false;
            
            // Reset material
            if (this.selectedHandle) {
                const mat = this.selectedHandle.userData.originalMat;
                this.selectedHandle.children.forEach(c => {
                    if (c.userData.isHandle && !c.visible) return; // Skip hitbox
                    c.material = mat;
                });
                this.selectedHandle = null;
            }
            
            // We don't need to re-enable controls here because Simulator.update() handles it
            // based on isPaused, OR if we are in dev mode, controls should stay enabled.
            // But to be safe if we dragged off canvas:
            if (window.app.controls) window.app.controls.enabled = true;
        }
    }

    // ============================================
    // Logic: UI & Data
    // ============================================
    
    setGizmoMode(mode) {
        this.gizmoMode = mode;
        this.btnTranslate.style.background = mode === 'translate' ? '#64ffda' : '#444';
        this.btnTranslate.style.color = mode === 'translate' ? '#000' : '#fff';
        this.btnScale.style.background = mode === 'scale' ? '#64ffda' : '#444';
        this.btnScale.style.color = mode === 'scale' ? '#000' : '#fff';
        
        this.updateGizmoVisuals();
    }
    
    async loadBuildsList() {
        try {
            const apiBase = `http://${window.location.hostname}:3002`;
            // Fetch only from FlightTraining folder
            const res = await fetch(`${apiBase}/api/builds?path=FlightTraining`);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            
            const data = await res.json();
            // API returns { path: '...', items: [...] }
            this.builds = data.items || [];
            
            this.buildSelect.innerHTML = '';
            this.builds.forEach(build => {
                // Only show files, not subfolders
                if (build.type === 'file') {
                    const opt = document.createElement('option');
                    // Use the full path (e.g., "FlightTraining/training1")
                    opt.value = build.path;
                    opt.textContent = build.displayName || build.name;
                    this.buildSelect.appendChild(opt);
                }
            });
        } catch (e) {
            console.error('Failed to load builds list (Server might need restart):', e);
            this.builds = [];
        }
    }
    
    onViewModeChanged(data) {
        if (!this.editVesselBtn) return;
        
        const isBuilder = data.viewMode === 'builder';
        
        if (isBuilder) {
            this.editVesselBtn.textContent = 'EXIT EDIT MODE';
            this.editVesselBtn.style.background = '#64ffda';
            this.editVesselBtn.style.color = '#000';
            this.editVesselBtn.style.fontWeight = 'bold';
        } else {
            this.editVesselBtn.textContent = 'Edit Vessel';
            this.editVesselBtn.style.background = '#333';
            this.editVesselBtn.style.color = '#fff';
            this.editVesselBtn.style.fontWeight = 'normal';
        }
    }

    show() {
        this.isActive = true;
        this.container.style.display = 'flex';
        
        // DEV MODE: PAUSE SIMULATOR
        if (window.app && window.app.simulator) {
            window.app.simulator.isPaused = true;
            // Force controls enable
            if (window.app.controls) window.app.controls.enabled = true;
        }

        this.setupEventHandlers();
        
        // Listen for view mode changes to update button
        this._viewModeHandler = this.onViewModeChanged.bind(this);
        eventBus.on(Events.VIEW_MODE_DID_ENTER, this._viewModeHandler);

        // Set initial button state based on current app mode
        if (window.app && window.app.mode) {
             this.onViewModeChanged({ viewMode: window.app.mode });
        }
        
        if (window.app && window.app.scene) {
            window.app.scene.add(this.gizmoGroup);
        }
        
        this.updateUI();
        this.updateGizmoVisuals();
    }
    
    hide() {
        this.isActive = false;
        this.container.style.display = 'none';
        
        // EXIT DEV MODE: RESUME SIMULATOR
        if (window.app && window.app.simulator) {
            window.app.simulator.isPaused = false;
            // Controls will be managed by simulator update (camera override)
        }

        this.removeEventHandlers();

        // Remove listener
        if (this._viewModeHandler) {
            eventBus.off(Events.VIEW_MODE_DID_ENTER, this._viewModeHandler);
        }
        
        if (window.app && window.app.scene) {
            window.app.scene.remove(this.gizmoGroup);
        }
    }
    
    updateUI() {
        this.roundLabel.textContent = `Round ${this.mode.currentRoundIndex + 1}`;
        
        const round = this.mode.levels.rounds[this.mode.currentRoundIndex];
        if (round) {
            if (round.buildId) {
                this.buildSelect.value = round.buildId;
            }
            if (this.nameInput) {
                this.nameInput.value = round.name || '';
            }
        }
    }
    
    changeRound(delta) {
        const newIndex = this.mode.currentRoundIndex + delta;
        if (newIndex >= 0 && newIndex < this.mode.levels.rounds.length) {
            this.mode.loadRound(newIndex);
            this.updateUI();
            this.updateGizmoVisuals();
            
            // Auto focus new goal?
            // this.focusGoal(); 
        }
    }
    
    addRound() {
        const newRound = {
            name: `Round ${this.mode.levels.rounds.length + 1}`,
            buildId: this.builds.length > 0 ? this.builds[0].path : null,
            goal: {
                position: { x: 0, y: 50, z: 50 },
                size: { x: 20, y: 20, z: 20 }
            }
        };
        this.mode.levels.rounds.push(newRound);
        this.mode.loadRound(this.mode.levels.rounds.length - 1);
        this.updateUI();
        this.updateGizmoVisuals();
    }
    
    deleteRound() {
        if (this.mode.levels.rounds.length <= 1) return;
        
        this.mode.levels.rounds.splice(this.mode.currentRoundIndex, 1);
        const newIndex = Math.min(this.mode.currentRoundIndex, this.mode.levels.rounds.length - 1);
        this.mode.loadRound(newIndex);
        this.updateUI();
        this.updateGizmoVisuals();
    }
    
    updateCurrentRoundData() {
        const round = this.mode.levels.rounds[this.mode.currentRoundIndex];
        if (round) {
            round.buildId = this.buildSelect.value;
            this.mode.loadBuild(round.buildId);
        }
    }
    
    updateCurrentRoundFromMesh() {
        if (!this.mode.goalMesh) return;
        const round = this.mode.levels.rounds[this.mode.currentRoundIndex];
        if (round) {
            round.goal.position = {
                x: this.mode.goalMesh.position.x,
                y: this.mode.goalMesh.position.y,
                z: this.mode.goalMesh.position.z
            };
            round.goal.size = {
                x: this.mode.goalMesh.scale.x,
                y: this.mode.goalMesh.scale.y,
                z: this.mode.goalMesh.scale.z
            };
        }
        this.updateGizmoVisuals();
    }
    
    async saveLevels() {
        try {
            const apiBase = `http://${window.location.hostname}:3002`;
            const payload = this.mode.levels;

            console.log('[FlightTrainingDevTools] Saving levels:', JSON.stringify(payload, null, 2));

            const res = await fetch(`${apiBase}/api/flight-training/levels`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            console.log('[FlightTrainingDevTools] Response status:', res.status);

            if (!res.ok) {
                const errorText = await res.text();
                console.error('[FlightTrainingDevTools] Server error:', errorText);
                alert(`Error Saving Levels: ${res.status} - ${errorText}`);
                return;
            }

            const data = await res.json();
            console.log('[FlightTrainingDevTools] Response data:', data);

            if (data.success) {
                alert('Levels Saved!');
            } else {
                alert('Error Saving Levels: ' + (data.error || 'Unknown error'));
            }
        } catch (e) {
            console.error('[FlightTrainingDevTools] Save error:', e);
            alert('Error Saving Levels: ' + e.message);
        }
    }
    
    // ============================================
    // Logic: Focus
    // ============================================

    focusGoal() {
        if (!window.app || !window.app.camera || !this.mode.goalMesh) return;
        
        const goal = this.mode.goalMesh;
        const cam = window.app.camera;
        
        this.focusStartPos.copy(cam.position);
        this.focusStartQuat.copy(cam.quaternion);
        
        // Target: Offset from goal
        const offset = new THREE.Vector3(20, 15, 20);
        this.focusTargetPos.copy(goal.position).add(offset);
        
        // Calculate target rotation (look at goal)
        const dummy = new THREE.Object3D();
        dummy.position.copy(this.focusTargetPos);
        dummy.lookAt(goal.position);
        this.focusTargetQuat.copy(dummy.quaternion);
        
        this.focusing = true;
        this.focusAlpha = 0;
        
        // Update orbit controls target too
        if (window.app.controls) {
            this.controlsStartTarget = window.app.controls.target.clone();
            this.controlsEndTarget = goal.position.clone();
        }
    }
    
    update(dt) {
        if (this.focusing) {
            this.focusAlpha += dt * 2.0; // 0.5 sec duration approx
            
            if (this.focusAlpha >= 1.0) {
                this.focusAlpha = 1.0;
                this.focusing = false;
            }
            
            // Ease out
            const t = 1 - Math.pow(1 - this.focusAlpha, 3);
            
            window.app.camera.position.lerpVectors(this.focusStartPos, this.focusTargetPos, t);
            window.app.camera.quaternion.slerpQuaternions(this.focusStartQuat, this.focusTargetQuat, t);
            
            if (window.app.controls && this.controlsStartTarget && this.controlsEndTarget) {
                window.app.controls.target.lerpVectors(this.controlsStartTarget, this.controlsEndTarget, t);
                window.app.controls.update(); // Important
            }
        }
    }
    
    dispose() {
        this.hide(); // Ensures event listeners are removed and paused state reset
        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
    }
}