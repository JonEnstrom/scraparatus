import * as THREE from 'three';
import { setupWeldMaterial } from './WeldMaterial.js';

export class BuildStorage {
    constructor(builder) {
        this.builder = builder;
        this.app = builder.app;
        
        this.saveloadModal = document.getElementById('saveload-modal');
        this.saveloadTitle = document.getElementById('saveload-title');
        this.saveloadContent = document.getElementById('saveload-content');
        
        this.currentBuildName = null;
        this.currentBuildPath = ''; 

        this.setupListeners();
    }

    setupListeners() {
        document.getElementById('btn-save-build').addEventListener('click', () => this.showSaveDialog());
        document.getElementById('btn-load-build').addEventListener('click', () => this.showLoadDialog());
        document.getElementById('btn-close-saveload').addEventListener('click', () => this.hideSaveloadModal());
    }

    clearBuild() {
        // Remove all placed parts from scene
        this.builder.placedParts.forEach(part => {
            if (part.mesh) {
                this.builder.scene.remove(part.mesh);
            }
        });
        this.builder.placedParts.length = 0; // Clear array

        // Clear any selection/UI state
        this.builder.ui.hideDetails();
        this.builder.socketVisualizer.hide();
        this.builder.selector.clearOutline();
        this.builder.placer.activeSnap = null;
        this.builder.cameraManager.resetOffsets();

        // Reset build name tracking
        this.currentBuildName = null;

        this.broadcastBuild();
    }

    serializeBuild(buildName = "Untitled Build") {
        const partToId = new Map();
        this.builder.placedParts.forEach((part, index) => {
            partToId.set(part, index);
        });

        const serializedParts = this.builder.placedParts.map((part, index) => {
            const partDef = this.app.partManager.getPart(part.partName);

            const serializedConnections = (part.connections || []).map(conn => {
                const socketIndex = partDef && partDef.sockets ? partDef.sockets.indexOf(conn.socket) : -1;

                const toPartDef = conn.toPart ? this.app.partManager.getPart(conn.toPart.partName) : null;
                let toSocketIndex = -1;
                if (toPartDef && toPartDef.sockets && conn.toPart.connections) {
                    const reverseConn = conn.toPart.connections.find(c => c.toPart === part);
                    if (reverseConn) {
                        toSocketIndex = toPartDef.sockets.indexOf(reverseConn.socket);
                    }
                }

                return {
                    socketIndex: socketIndex,
                    toPartId: conn.toPart ? partToId.get(conn.toPart) : null,
                    toSocketIndex: toSocketIndex
                };
            });

            return {
                id: index,
                partName: part.partName,
                position: {
                    x: part.mesh.position.x,
                    y: part.mesh.position.y,
                    z: part.mesh.position.z
                },
                quaternion: {
                    x: part.mesh.quaternion.x,
                    y: part.mesh.quaternion.y,
                    z: part.mesh.quaternion.z,
                    w: part.mesh.quaternion.w
                },
                keybind: part.keybind || null,
                thrust: part.thrust || 0,
                stiffness: part.stiffness ?? 50,
                damping: part.damping ?? 15.0,
                speed: part.speed ?? 10.0,
                torque: part.torque ?? 500.0,
                activationMode: part.activationMode || 'hold',
                motorOperationMode: part.motorOperationMode || null,
                motorDirection: part.motorDirection || null,
                keybindCCW: part.keybindCCW || null,
                keybindCW: part.keybindCW || null,
                lockedAxes: part.lockedAxes || null,
                angularLimits: part.angularLimits || null,
                linearLimits: part.linearLimits || null,
                springs: part.springs || null,
                isRoot: part.isRoot || false,
                connections: serializedConnections
            };
        });

        return {
            version: 1,
            name: buildName,
            createdAt: new Date().toISOString(),
            parts: serializedParts
        };
    }

    getApiUrl(path = '') {
        const hostname = window.location.hostname;
        const protocol = window.location.protocol;
        const baseUrl = `${protocol}//${hostname}:3002`;
        return `${baseUrl}/api/builds${path}`;
    }

    async saveBuild(buildName, folderPath = '', overwrite = false) {
        const buildData = this.serializeBuild(buildName);

        try {
            const response = await fetch(this.getApiUrl(), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    buildData,
                    path: folderPath,
                    overwrite
                })
            });

            const result = await response.json();

            if (response.status === 409 && result.exists) {
                return { exists: true, path: result.path };
            }

            if (!response.ok) throw new Error(result.error || 'Save failed');

            this.currentBuildName = buildName;
            console.log('Build saved:', result.path);
            return { success: true, path: result.path, name: result.name };
        } catch (err) {
            console.error('Error saving build:', err);
            alert('Failed to save build to server.');
            return null;
        }
    }

    async getBuildsList(folderPath = '') {
        try {
            const url = folderPath ? this.getApiUrl(`?path=${encodeURIComponent(folderPath)}`) : this.getApiUrl();
            const response = await fetch(url);
            if (!response.ok) throw new Error('Fetch failed');
            return await response.json();
        } catch (err) {
            console.error('Error fetching builds:', err);
            return { path: folderPath, items: [] };
        }
    }

    async checkBuildExists(filePath) {
        try {
            const response = await fetch(this.getApiUrl(`/exists?path=${encodeURIComponent(filePath)}`));
            if (!response.ok) return false;
            const result = await response.json();
            return result.exists;
        } catch (err) {
            console.error('Error checking existence:', err);
            return false;
        }
    }

    async createFolder(folderPath, name) {
        try {
            const response = await fetch(this.getApiUrl('/folder'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: folderPath, name })
            });

            if (!response.ok) {
                const result = await response.json();
                throw new Error(result.error || 'Create folder failed');
            }
            return await response.json();
        } catch (err) {
            console.error('Error creating folder:', err);
            alert('Failed to create folder: ' + err.message);
            return null;
        }
    }

    async deleteBuild(buildPath) {
        try {
            const encodedPath = buildPath.split('/').map(encodeURIComponent).join('/');
            const response = await fetch(this.getApiUrl(`/${encodedPath}`), {
                method: 'DELETE'
            });
            if (!response.ok) throw new Error('Delete failed');
            return true;
        } catch (err) {
            console.error('Error deleting build:', err);
            alert('Failed to delete build.');
            return false;
        }
    }

    async loadBuild(buildPath) {
        try {
            const encodedPath = buildPath.split('/').map(encodeURIComponent).join('/');
            const response = await fetch(this.getApiUrl(`/${encodedPath}`));
            if (!response.ok) throw new Error('Load failed');
            const buildData = await response.json();
            const success = this.deserializeBuild(buildData);
            if (success) {
                this.currentBuildName = buildData.name || null;
            }
            return success;
        } catch (err) {
            console.error('Error loading build:', err);
            alert('Failed to load build.');
            return false;
        }
    }

    deserializeBuild(buildData) {
        this.clearBuild();

        if (!buildData.parts || buildData.parts.length === 0) {
            console.warn('Empty build data');
            return false;
        }

        let mpOffset = new THREE.Vector3(0, 0, 0);
        if (this.app.gameMode === 'height_challenge_mp' && this.app.mpClient) {
            const rootPart = buildData.parts.find(p => p.isRoot);
            if (rootPart) {
                const isHost = this.app.mpClient.isHost;
                const targetX = isHost ? 50 : 100;
                mpOffset.x = targetX - rootPart.position.x;
                mpOffset.z = 0 - rootPart.position.z; 
            }
        }

        const idToPart = new Map();

        buildData.parts.forEach(serializedPart => {
            const partDef = this.app.partManager.getPart(serializedPart.partName);
            if (!partDef) return;

            const newMesh = partDef.mesh.clone();
            newMesh.position.set(
                serializedPart.position.x + mpOffset.x,
                serializedPart.position.y + mpOffset.y,
                serializedPart.position.z + mpOffset.z
            );
            newMesh.quaternion.set(
                serializedPart.quaternion.x,
                serializedPart.quaternion.y,
                serializedPart.quaternion.z,
                serializedPart.quaternion.w
            );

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

            this.builder.scene.add(newMesh);

            let boundingRadius = 0.5;
            if (newMesh.geometry && newMesh.geometry.boundingSphere) {
                boundingRadius = newMesh.geometry.boundingSphere.radius;
            } else {
                const box = new THREE.Box3().setFromObject(newMesh);
                const size = new THREE.Vector3();
                box.getSize(size);
                boundingRadius = Math.max(size.x, size.y, size.z) * 0.5;
            }

            const al = serializedPart.angularLimits || { x: 30, y: 30, z: 30 };
            const clampedAL = {
                x: Math.min(30, Math.max(1, al.x)),
                y: Math.min(30, Math.max(1, al.y)),
                z: Math.min(30, Math.max(1, al.z))
            };

            const newPart = {
                mesh: newMesh,
                partName: serializedPart.partName,
                keybind: serializedPart.keybind,
                mass: partDef.mass,
                thrust: serializedPart.thrust ?? partDef.thrust,
                stiffness: serializedPart.stiffness ?? (partDef.stiffness ?? 50),
                damping: serializedPart.damping ?? (partDef.damping ?? 15.0),
                speed: serializedPart.speed ?? (partDef.speed ?? 10.0),
                torque: serializedPart.torque ?? (partDef.torque ?? 500.0),
                activationMode: serializedPart.activationMode || 'hold',
                motorOperationMode: serializedPart.motorOperationMode || null,
                motorDirection: serializedPart.motorDirection || null,
                keybindCCW: serializedPart.keybindCCW || null,
                keybindCW: serializedPart.keybindCW || null,
                lockedAxes: serializedPart.lockedAxes || { x: false, y: false, z: false, rx: false, ry: false, rz: false },
                angularLimits: clampedAL,
                linearLimits: serializedPart.linearLimits || null,
                springs: serializedPart.springs || { x: false, y: false, z: false, rx: false, ry: false, rz: false },
                connections: [],
                isRoot: serializedPart.isRoot || false,
                radius: boundingRadius
            };

            this.builder.placedParts.push(newPart);
            idToPart.set(serializedPart.id, newPart);
        });

        buildData.parts.forEach(serializedPart => {
            const part = idToPart.get(serializedPart.id);
            if (!part) return;

            const partDef = this.app.partManager.getPart(part.partName);

            serializedPart.connections.forEach(conn => {
                if (conn.toPartId === null || conn.socketIndex === -1) return;

                const toPart = idToPart.get(conn.toPartId);
                if (!toPart) return;

                const socket = partDef && partDef.sockets ? partDef.sockets[conn.socketIndex] : null;
                if (!socket) return;

                part.connections.push({
                    socket: socket,
                    toPart: toPart
                });
            });
        });

        this.builder.placedParts.forEach(part => {
            this.builder.placer.updatePartWelds(part);
        });

        this.builder.placer.adjustBuildHeight();
        console.log('Build loaded:', buildData.name, 'with', this.builder.placedParts.length, 'parts');
        
        this.broadcastBuild();
        return true;
    }

    broadcastBuild() {
        if (this.app.mpClient && this.app.gameMode === 'height_challenge_mp') {
            const buildData = this.serializeBuild();
            this.app.mpClient.sendBuildUpdate(buildData);
        }
    }

    renderBreadcrumb(currentPath, onNavigate) {
        const parts = currentPath ? currentPath.split('/') : [];
        let html = `<span class="breadcrumb-item" data-path="">Builds</span>`;

        let accumulated = '';
        for (const part of parts) {
            accumulated = accumulated ? `${accumulated}/${part}` : part;
            html += ` / <span class="breadcrumb-item" data-path="${accumulated}">${part}</span>`;
        }

        return html;
    }

    renderFileBrowser(items, currentPath, mode) {
        let html = `<div class="file-browser-breadcrumb">${this.renderBreadcrumb(currentPath)}</div>`;
        html += `<div class="file-browser-list">`;

        if (items.length === 0) {
            html += `<p class="empty-folder">This folder is empty</p>`;
        } else {
            for (const item of items) {
                if (item.type === 'folder') {
                    html += `
                        <div class="browser-item folder-item" data-path="${item.path}" data-type="folder">
                            <div class="item-icon">&#128193;</div>
                            <div class="item-info">
                                <div class="item-name">${item.name}</div>
                            </div>
                            ${mode === 'load' ? `
                                <div class="item-actions">
                                    <button class="btn-delete-item btn-danger-small" data-path="${item.path}" data-type="folder">Delete</button>
                                </div>
                            ` : ''}
                        </div>
                    `;
                } else {
                    html += `
                        <div class="browser-item file-item" data-path="${item.path}" data-type="file">
                            <div class="item-icon">&#128196;</div>
                            <div class="item-info">
                                <div class="item-name">${item.displayName}</div>
                                <div class="item-meta">${item.partCount} parts - ${new Date(item.createdAt).toLocaleDateString()}</div>
                            </div>
                            ${mode === 'load' ? `
                                <div class="item-actions">
                                    <button class="btn-load-item" data-path="${item.path}">Load</button>
                                    <button class="btn-delete-item btn-danger-small" data-path="${item.path}" data-type="file">Delete</button>
                                </div>
                            ` : ''}
                        </div>
                    `;
                }
            }
        }

        html += `</div>`;
        return html;
    }

    async showSaveDialog() {
        this.currentBuildPath = '';
        this.saveloadTitle.innerText = 'Save Build';
        const closeBtn = document.getElementById('btn-close-saveload');
        if (closeBtn) closeBtn.innerText = 'Cancel';
        this.saveloadModal.classList.remove('hidden');

        await this.renderSaveDialogContent();
    }

    async renderSaveDialogContent() {
        const data = await this.getBuildsList(this.currentBuildPath);
        const defaultName = this.currentBuildName || '';

        let html = `
            <form id="save-build-form">
                <div class="save-form-row">
                    <input type="text" id="build-name-input" placeholder="Enter build name..." value="${defaultName}" />
                    <button type="submit" class="btn-save-submit">Save</button>
                </div>
            </form>
            ${this.renderFileBrowser(data.items, this.currentBuildPath, 'save')}
            <div class="browser-actions">
                <button id="btn-new-folder" class="btn-secondary">New Folder</button>
            </div>
        `;

        this.saveloadContent.innerHTML = html;
        this.setupSaveDialogListeners();

        const input = document.getElementById('build-name-input');
        if (input) {
            input.focus();
            input.select();
        }
    }

    setupSaveDialogListeners() {
        const form = document.getElementById('save-build-form');
        if (form) {
            form.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = document.getElementById('build-name-input').value.trim() || 'Untitled Build';
                await this.handleSave(name, this.currentBuildPath);
            });
        }

        this.saveloadContent.querySelectorAll('.breadcrumb-item').forEach(item => {
            item.addEventListener('click', async () => {
                this.currentBuildPath = item.dataset.path;
                await this.renderSaveDialogContent();
            });
        });

        this.saveloadContent.querySelectorAll('.folder-item').forEach(item => {
            item.addEventListener('click', async () => {
                this.currentBuildPath = item.dataset.path;
                await this.renderSaveDialogContent();
            });
        });

        this.saveloadContent.querySelectorAll('.file-item').forEach(item => {
            item.addEventListener('click', () => {
                const name = item.querySelector('.item-name').textContent;
                document.getElementById('build-name-input').value = name;
            });
        });

        const newFolderBtn = document.getElementById('btn-new-folder');
        if (newFolderBtn) {
            newFolderBtn.addEventListener('click', () => this.showNewFolderDialog());
        }
    }

    async handleSave(name, folderPath) {
        const result = await this.saveBuild(name, folderPath, false);
        if (!result) return;

        if (result.exists) {
            if (confirm(`A build named "${name}" already exists. Overwrite?`)) {
                const overwriteResult = await this.saveBuild(name, folderPath, true);
                if (overwriteResult && overwriteResult.success) {
                    this.hideSaveloadModal();
                }
            }
        } else if (result.success) {
            this.hideSaveloadModal();
        }
    }

    showNewFolderDialog() {
        const folderName = prompt('Enter folder name:');
        if (folderName && folderName.trim()) {
            this.createFolder(this.currentBuildPath, folderName.trim()).then(result => {
                if (result) {
                    if (this.saveloadTitle.innerText === 'Save Build') {
                        this.renderSaveDialogContent();
                    } else {
                        this.renderLoadDialogContent();
                    }
                }
            });
        }
    }

    async showLoadDialog() {
        this.currentBuildPath = '';
        this.saveloadTitle.innerText = 'Load Build';
        const closeBtn = document.getElementById('btn-close-saveload');
        if (closeBtn) closeBtn.innerText = 'Close';
        this.saveloadModal.classList.remove('hidden');

        await this.renderLoadDialogContent();
    }

    async renderLoadDialogContent() {
        this.saveloadContent.innerHTML = '<p style="text-align: center; color: #888;">Loading builds...</p>';

        const data = await this.getBuildsList(this.currentBuildPath);

        let html = this.renderFileBrowser(data.items, this.currentBuildPath, 'load');
        html += `
            <div class="browser-actions">
                <button id="btn-new-folder-load" class="btn-secondary">New Folder</button>
            </div>
        `;

        this.saveloadContent.innerHTML = html;
        this.setupLoadDialogListeners();
    }

    setupLoadDialogListeners() {
        this.saveloadContent.querySelectorAll('.breadcrumb-item').forEach(item => {
            item.addEventListener('click', async () => {
                this.currentBuildPath = item.dataset.path;
                await this.renderLoadDialogContent();
            });
        });

        this.saveloadContent.querySelectorAll('.folder-item').forEach(item => {
            item.addEventListener('click', async (e) => {
                if (e.target.classList.contains('btn-delete-item')) return;
                this.currentBuildPath = item.dataset.path;
                await this.renderLoadDialogContent();
            });
        });

        this.saveloadContent.querySelectorAll('.btn-load-item').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const path = btn.dataset.path;
                const success = await this.loadBuild(path);
                if (success) {
                    this.hideSaveloadModal();
                }
            });
        });

        this.saveloadContent.querySelectorAll('.btn-delete-item').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                e.stopPropagation();
                const path = btn.dataset.path;
                const type = btn.dataset.type;
                if (confirm(`Are you sure you want to delete this ${type}?`)) {
                    const success = await this.deleteBuild(path);
                    if (success) {
                        if (this.saveloadTitle.innerText === 'Save Build') {
                            await this.renderSaveDialogContent();
                        } else {
                            await this.renderLoadDialogContent();
                        }
                    }
                }
            });
        });

        const newFolderBtn = document.getElementById('btn-new-folder-load');
        if (newFolderBtn) {
            newFolderBtn.addEventListener('click', () => this.showNewFolderDialog());
        }
    }

    hideSaveloadModal() {
        this.saveloadModal.classList.add('hidden');
    }
}
