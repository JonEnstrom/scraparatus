import { io } from 'socket.io-client';

export class MultiplayerClient {
    constructor(app) {
        this.app = app;
        this.socket = null;
        this.roomId = null;
        this.playerId = null;
        this.isHost = false;
        this.isConnected = false;
        
        // State
        this.remoteScore = 0;
        this.remoteHighScore = 0;
        this.remoteBankedScore = 0;
        this.isRemoteCrashed = false;
        this.lastRemoteBuildJson = null;
        this.settings = null;
    }

    connect() {
        if (this.socket) return;
        
        const serverUrl = window.location.hostname === 'localhost' 
            ? 'http://localhost:3002' 
            : `http://${window.location.hostname}:3002`;

        console.log('Connecting to multiplayer server:', serverUrl);
        this.socket = io(serverUrl);

        this.socket.on('connect', () => {
            console.log('Connected to server with ID:', this.socket.id);
            this.playerId = this.socket.id;
            this.isConnected = true;
        });

        this.socket.on('room_created', (code) => {
            console.log('Room created:', code);
            this.roomId = code;
            this.isHost = true;
            this.app.onMultiplayerGameCreated(code);
        });

        this.socket.on('room_joined', (code) => {
            console.log('Joined room:', code);
            this.roomId = code;
            this.isHost = false;
            this.app.onMultiplayerRoomJoined(code, false);
        });

        this.socket.on('player_joined', (id) => {
            console.log('Remote player joined:', id);
            this.app.showNotification('Remote player connected!');
            // If we are host and waiting, now we start
            if (this.isHost) {
                this.app.onMultiplayerRoomJoined(this.roomId, true);
            }
        });

        this.socket.on('player_left', (id) => {
            console.log('Remote player left:', id);
            this.app.showNotification('Remote player disconnected.');
            // Clear ghost ship
            if (this.app.remoteShipRoot) {
                this.app.remoteShipRoot.visible = false;
            }
        });

        this.socket.on('remote_build_update', (buildJson) => {
            this.isRemoteCrashed = false; // Reset crash state on new build
            this.lastRemoteBuildJson = buildJson;
            this.app.updateRemoteBuild(buildJson);
        });

        this.socket.on('remote_physics_update', (data) => {
            if (data.transforms) {
                this.app.updateRemotePhysics(data.transforms, data.thrusterIds);
            } else {
                this.app.updateRemotePhysics(data);
            }
        });

        this.socket.on('remote_ship_broken', () => {
            // Revert to banked score on crash
            this.isRemoteCrashed = true;
            this.remoteHighScore = this.remoteBankedScore;
            this.app.updateMultiplayerScoreboard();
            this.app.handleRemoteDestruction();
        });

        this.socket.on('score_update', (data) => {
            if (data.playerId !== this.playerId) {
                this.remoteScore = data.score;
                this.remoteBankedScore = data.bankedScore || 0;
                
                // If crashed, ignore high score updates unless it's a reset (significantly lower)
                if (this.isRemoteCrashed) {
                    if (data.score < 10 && data.score < this.remoteHighScore) {
                        // Looks like a reset
                        this.isRemoteCrashed = false;
                        this.remoteHighScore = data.score;
                    }
                } else {
                    if (data.score > this.remoteHighScore) {
                        this.remoteHighScore = data.score;
                    }
                }
                this.app.updateMultiplayerScoreboard();
            }
        });

        this.socket.on('game_ready', (settings) => {
            console.log('Both players ready! Settings:', settings);
            this.settings = settings || {};
            this.app.showNotification('Game Starting!');
            this.app.startMultiplayerMatch(this.settings);
        });

        this.socket.on('error', (msg) => {
            console.error('Multiplayer Error:', msg);
            
            let displayMsg = msg;
            if (msg === 'Room not found') {
                displayMsg = 'INVALID ROOM CODE';
            }
            
            this.app.showNotification(displayMsg, 4000, 'error');
            
            // If we're in the join screen, reset the input to allow retry
            const roomCodeInput = document.getElementById('mp-room-code');
            const joinStatus = document.getElementById('mp-join-status');
            
            if (joinStatus) {
                joinStatus.innerText = 'ACCESS DENIED';
                joinStatus.style.color = '#ff5555';
                setTimeout(() => {
                    if (joinStatus.innerText === 'ACCESS DENIED') joinStatus.innerText = '';
                }, 2000);
            }

            if (roomCodeInput && !document.getElementById('mp-join-input').classList.contains('hidden')) {
                roomCodeInput.value = '';
                // Trigger the slot update through a custom event or by dispatching input event
                roomCodeInput.dispatchEvent(new Event('input'));
                roomCodeInput.focus();
            }
        });
    }

    createRoom(settings = {}) {
        if (!this.socket) this.connect();
        this.settings = settings;
        this.socket.emit('create_room', settings);
    }

    joinRoom(code) {
        if (!this.socket) this.connect();
        this.socket.emit('join_room', code);
    }

    sendBuildUpdate(buildJson) {
        if (this.isConnected && this.roomId) {
            this.socket.emit('update_build', {
                roomId: this.roomId,
                buildJson: buildJson
            });
        }
    }

    sendPhysicsUpdate(transforms, thrusterIds) {
        if (this.isConnected && this.roomId) {
            this.socket.emit('update_physics', {
                roomId: this.roomId,
                transforms: transforms,
                thrusterIds: thrusterIds
            });
        }
    }

    sendDestruction() {
        if (this.isConnected && this.roomId) {
            this.socket.emit('ship_broken', {
                roomId: this.roomId
            });
        }
    }

    sendScoreUpdate(score, bankedScore) {
        if (this.isConnected && this.roomId) {
            this.socket.emit('update_score', {
                roomId: this.roomId,
                score: score,
                bankedScore: bankedScore
            });
        }
    }

    leaveRoom() {
        if (this.isConnected) {
            this.socket.emit('leave_room');
            this.roomId = null;
            this.isHost = false;
            this.resetScores();
            this.lastRemoteBuildJson = null;
        }
    }

    resetScores() {
        this.remoteScore = 0;
        this.remoteHighScore = 0;
        this.remoteBankedScore = 0;
        this.isRemoteCrashed = false;
    }
}
