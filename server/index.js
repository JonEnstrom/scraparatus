const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const BUILDS_DIR = path.join(__dirname, 'builds');

// Ensure builds directory exists
if (!fs.existsSync(BUILDS_DIR)) {
    fs.mkdirSync(BUILDS_DIR);
}

// Helper: Sanitize filename (allow alphanumeric, dash, underscore, spaces)
function sanitizeFilename(name) {
    return name.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'Untitled';
}

// Helper: Get safe path within builds directory (prevent directory traversal)
function getSafePath(subPath) {
    const normalized = path.normalize(subPath || '').replace(/^(\.\.[\/\\])+/, '');
    const fullPath = path.join(BUILDS_DIR, normalized);
    // Ensure the path is still within BUILDS_DIR
    if (!fullPath.startsWith(BUILDS_DIR)) {
        return null;
    }
    return fullPath;
}

// Helper: Recursively list all builds in a directory with folder structure
function listBuildsRecursive(dir, relativePath = '') {
    const items = [];
    if (!fs.existsSync(dir)) return items;

    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
        const entryRelPath = relativePath ? `${relativePath}/${entry.name}` : entry.name;

        if (entry.isDirectory()) {
            items.push({
                type: 'folder',
                name: entry.name,
                path: entryRelPath
            });
        } else if (entry.name.endsWith('.json')) {
            try {
                const content = fs.readFileSync(path.join(dir, entry.name), 'utf8');
                const data = JSON.parse(content);
                items.push({
                    type: 'file',
                    name: entry.name.replace('.json', ''),
                    path: entryRelPath.replace('.json', ''),
                    displayName: data.name || entry.name.replace('.json', ''),
                    createdAt: data.createdAt,
                    partCount: data.parts ? data.parts.length : 0
                });
            } catch (e) {
                console.error(`Error parsing ${entry.name}:`, e);
            }
        }
    }

    // Sort: folders first, then files by date (newest first)
    items.sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        if (a.type === 'folder') return a.name.localeCompare(b.name);
        return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return items;
}

// API: Check if a build file exists (must be before wildcard route)
app.get('/api/builds/exists', (req, res) => {
    try {
        const filePath = req.query.path;
        if (!filePath) {
            return res.status(400).json({ error: 'Path required' });
        }

        const safePath = getSafePath(filePath + '.json');
        if (!safePath) {
            return res.status(400).json({ error: 'Invalid path' });
        }

        res.json({ exists: fs.existsSync(safePath) });
    } catch (err) {
        console.error('Error checking existence:', err);
        res.status(500).json({ error: 'Failed to check existence' });
    }
});

// API: List builds in a directory (or root)
app.get('/api/builds', (req, res) => {
    try {
        const subPath = req.query.path || '';
        const targetDir = getSafePath(subPath);

        if (!targetDir) {
            return res.status(400).json({ error: 'Invalid path' });
        }

        if (!fs.existsSync(targetDir)) {
            return res.status(404).json({ error: 'Directory not found' });
        }

        const items = listBuildsRecursive(targetDir, subPath);
        res.json({
            path: subPath,
            items: items
        });
    } catch (err) {
        console.error('Error listing builds:', err);
        res.status(500).json({ error: 'Failed to list builds' });
    }
});

// API: Load a specific build (wildcard route must be last)
app.get('/api/builds/:path(*)', (req, res) => {
    try {
        const buildPath = req.params.path;
        let safePath = getSafePath(buildPath + '.json');

        if (!safePath) {
            return res.status(400).json({ error: 'Invalid path' });
        }

        // Also check without .json extension for backwards compatibility
        if (!fs.existsSync(safePath)) {
            safePath = getSafePath(buildPath);
            if (safePath && !safePath.endsWith('.json')) {
                safePath += '.json';
            }
        }

        if (!safePath || !fs.existsSync(safePath)) {
            return res.status(404).json({ error: 'Build not found' });
        }

        const content = fs.readFileSync(safePath, 'utf8');
        res.json(JSON.parse(content));
    } catch (err) {
        console.error('Error loading build:', err);
        res.status(500).json({ error: 'Failed to load build' });
    }
});

// API: Save a build
app.post('/api/builds', (req, res) => {
    try {
        const { buildData, path: savePath, overwrite } = req.body;

        if (!buildData || !buildData.parts) {
            return res.status(400).json({ error: 'Invalid build data' });
        }

        // Determine filename from the build name
        const buildName = sanitizeFilename(buildData.name || 'Untitled');
        const folder = savePath || '';
        const filename = `${buildName}.json`;
        const relativePath = folder ? `${folder}/${filename}` : filename;

        const safePath = getSafePath(relativePath);
        if (!safePath) {
            return res.status(400).json({ error: 'Invalid save path' });
        }

        // Check if file exists and overwrite not confirmed
        if (fs.existsSync(safePath) && !overwrite) {
            return res.status(409).json({
                error: 'File already exists',
                exists: true,
                path: relativePath.replace('.json', '')
            });
        }

        // Ensure parent directory exists
        const parentDir = path.dirname(safePath);
        if (!fs.existsSync(parentDir)) {
            fs.mkdirSync(parentDir, { recursive: true });
        }

        const content = JSON.stringify(buildData, null, 2);
        fs.writeFileSync(safePath, content);

        // Attempt to save to source if running from dist
        if (__dirname.includes('dist')) {
            try {
                const relativePathToSource = '../../../../public/games/scraparatus/server/builds';
                const sourceDir = path.resolve(__dirname, relativePathToSource, folder);

                if (!fs.existsSync(sourceDir)) {
                    fs.mkdirSync(sourceDir, { recursive: true });
                }

                const sourceFilePath = path.join(sourceDir, filename);
                fs.writeFileSync(sourceFilePath, content);
                console.log('[Builds] Also saved to source:', sourceFilePath);
            } catch (sourceErr) {
                console.error('[Builds] Failed to save to source:', sourceErr);
            }
        }

        res.json({
            success: true,
            path: relativePath.replace('.json', ''),
            name: buildName
        });
    } catch (err) {
        console.error('Error saving build:', err);
        res.status(500).json({ error: 'Failed to save build' });
    }
});

// API: Create a new folder
app.post('/api/builds/folder', (req, res) => {
    try {
        const { path: folderPath, name } = req.body;

        if (!name || !sanitizeFilename(name)) {
            return res.status(400).json({ error: 'Invalid folder name' });
        }

        const sanitizedName = sanitizeFilename(name);
        const relativePath = folderPath ? `${folderPath}/${sanitizedName}` : sanitizedName;
        const safePath = getSafePath(relativePath);

        if (!safePath) {
            return res.status(400).json({ error: 'Invalid path' });
        }

        if (fs.existsSync(safePath)) {
            return res.status(409).json({ error: 'Folder already exists' });
        }

        fs.mkdirSync(safePath, { recursive: true });

        // Also create in source if running from dist
        if (__dirname.includes('dist')) {
            try {
                const relativePathToSource = '../../../../public/games/scraparatus/server/builds';
                const sourcePath = path.resolve(__dirname, relativePathToSource, relativePath);
                if (!fs.existsSync(sourcePath)) {
                    fs.mkdirSync(sourcePath, { recursive: true });
                }
            } catch (sourceErr) {
                console.error('[Builds] Failed to create folder in source:', sourceErr);
            }
        }

        res.json({ success: true, path: relativePath });
    } catch (err) {
        console.error('Error creating folder:', err);
        res.status(500).json({ error: 'Failed to create folder' });
    }
});

// API: Delete a build or folder
app.delete('/api/builds/:path(*)', (req, res) => {
    try {
        const targetPath = req.params.path;
        let safePath = getSafePath(targetPath + '.json');

        // First try as a file
        if (safePath && fs.existsSync(safePath)) {
            fs.unlinkSync(safePath);
        } else {
            // Try as a folder
            safePath = getSafePath(targetPath);
            if (safePath && fs.existsSync(safePath) && fs.statSync(safePath).isDirectory()) {
                fs.rmSync(safePath, { recursive: true });
            } else {
                return res.status(404).json({ error: 'Build or folder not found' });
            }
        }

        // Also delete from source if running from dist
        if (__dirname.includes('dist')) {
            try {
                const relativePathToSource = '../../../../public/games/scraparatus/server/builds';
                const sourceDir = path.resolve(__dirname, relativePathToSource);
                const sourceFilePath = path.join(sourceDir, targetPath + '.json');
                const sourceFolderPath = path.join(sourceDir, targetPath);

                if (fs.existsSync(sourceFilePath)) {
                    fs.unlinkSync(sourceFilePath);
                    console.log('[Builds] Also deleted from source:', sourceFilePath);
                } else if (fs.existsSync(sourceFolderPath)) {
                    fs.rmSync(sourceFolderPath, { recursive: true });
                    console.log('[Builds] Also deleted folder from source:', sourceFolderPath);
                }
            } catch (sourceErr) {
                console.error('[Builds] Failed to delete from source:', sourceErr);
            }
        }

        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting build:', err);
        res.status(500).json({ error: 'Failed to delete build' });
    }
});

// Legacy API: Keep /api/saves for backwards compatibility, redirect to /api/builds
app.get('/api/saves', (req, res) => {
    res.redirect('/api/builds');
});

app.get('/api/saves/:id', (req, res) => {
    res.redirect(`/api/builds/${req.params.id}`);
});

app.delete('/api/saves/:id', (req, res) => {
    // Forward to new endpoint
    req.params.path = req.params.id;
    res.redirect(307, `/api/builds/${req.params.id}`);
});

app.post('/api/save-sockets', (req, res) => {
    try {
        const socketData = req.body;
        // Path to parts/sockets.json relative to server/index.js
        const filepath = path.join(__dirname, '../parts/sockets.json');
        
        // Write with 4-space indentation
        fs.writeFileSync(filepath, JSON.stringify(socketData, null, 4));

        // Attempt to save to source if running from dist
        if (__dirname.includes('dist')) {
            try {
                // Assuming standard structure: dist/games/scraparatus/server -> public/games/scraparatus/server
                // We need to go up 4 levels from dist/games/scraparatus/server to get to project root
                // Then down to public/games/scraparatus/parts/sockets.json
                const relativePathToSource = '../../../../public/games/scraparatus/parts/sockets.json';
                const sourcePath = path.resolve(__dirname, relativePathToSource);
                
                // Only write if the directory exists to avoid creating random folders if structure is different
                if (fs.existsSync(path.dirname(sourcePath))) {
                     console.log('[Sockets] Also saving to source:', sourcePath);
                     fs.writeFileSync(sourcePath, JSON.stringify(socketData, null, 4));
                }
            } catch (sourceErr) {
                console.error('[Sockets] Failed to save to source:', sourceErr);
                // Don't fail the request if source save fails, just log it
            }
        }

        res.json({ success: true });
    } catch (err) {
        console.error('Error saving sockets:', err);
        res.status(500).json({ error: 'Failed to save sockets' });
    }
});

app.delete('/api/saves/:id', (req, res) => {
    try {
        const filename = `${req.params.id}.json`;
        [SAVES_DIR, BUILDS_DIR].forEach(dir => {
            const filepath = path.join(dir, filename);
            if (fs.existsSync(filepath)) {
                fs.unlinkSync(filepath);
            }
        });

        // Also delete from source if running from dist
        if (__dirname.includes('dist')) {
            try {
                const relativePathToSource = '../../../../public/games/scraparatus/server/builds';
                const sourceDir = path.resolve(__dirname, relativePathToSource);
                const sourceFilePath = path.join(sourceDir, filename);
                if (fs.existsSync(sourceFilePath)) {
                    fs.unlinkSync(sourceFilePath);
                    console.log('[Saves] Also deleted from source:', sourceFilePath);
                }
            } catch (sourceErr) {
                console.error('[Saves] Failed to delete from source:', sourceErr);
            }
        }

        res.json({ success: true });
    } catch (err) {
        console.error('Error deleting save:', err);
        res.status(500).json({ error: 'Failed to delete save' });
    }
});

const LEVELS_FILE = path.join(__dirname, 'flight_training_levels.json');

// Ensure flight training levels file exists
if (!fs.existsSync(LEVELS_FILE)) {
    fs.writeFileSync(LEVELS_FILE, JSON.stringify({ rounds: [] }, null, 2));
}

// API Endpoints for Flight Training
app.get('/api/flight-training/levels', (req, res) => {
    try {
        const content = fs.readFileSync(LEVELS_FILE, 'utf8');
        res.json(JSON.parse(content));
    } catch (err) {
        console.error('Error loading flight training levels:', err);
        res.status(500).json({ error: 'Failed to load levels' });
    }
});

app.post('/api/flight-training/levels', (req, res) => {
    try {
        const data = req.body;
        console.log('[FlightTraining] Saving levels to:', LEVELS_FILE);
        // console.log('[FlightTraining] Data received:', JSON.stringify(data, null, 2));
        fs.writeFileSync(LEVELS_FILE, JSON.stringify(data, null, 2));

        // Attempt to save to source if running from dist
        if (__dirname.includes('dist')) {
            try {
                // Assuming standard structure: dist/games/scraparatus/server -> public/games/scraparatus/server
                // We need to go up 4 levels from dist/games/scraparatus/server to get to project root
                // Then down to public/games/scraparatus/server/flight_training_levels.json
                const relativePathToSource = '../../../../public/games/scraparatus/server/flight_training_levels.json';
                const sourcePath = path.resolve(__dirname, relativePathToSource);
                
                // Only write if the directory exists to avoid creating random folders if structure is different
                if (fs.existsSync(path.dirname(sourcePath))) {
                     console.log('[FlightTraining] Also saving to source:', sourcePath);
                     fs.writeFileSync(sourcePath, JSON.stringify(data, null, 2));
                }
            } catch (sourceErr) {
                console.error('[FlightTraining] Failed to save to source:', sourceErr);
                // Don't fail the request if source save fails, just log it
            }
        }

        console.log('[FlightTraining] Levels saved successfully');
        res.json({ success: true });
    } catch (err) {
        console.error('[FlightTraining] Error saving levels:', err);
        res.status(500).json({ error: 'Failed to save levels: ' + err.message });
    }
});

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*", // Allow all for prototype
        methods: ["GET", "POST"]
    }
});

const rooms = {}; // { roomId: { players: [], state: {} } }

function generateRoomCode() {
    return Math.floor(1000 + Math.random() * 9000).toString();
}

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('create_room', (settings) => {
        const code = generateRoomCode();
        rooms[code] = {
            players: [socket.id],
            scores: {}, // { socketId: maxScore }
            state: 'waiting', // 'waiting', 'playing'
            settings: settings || {}
        };
        socket.join(code);
        socket.emit('room_created', code);
        console.log(`Room ${code} created by ${socket.id} with settings:`, settings);
    });

    socket.on('join_room', (code) => {
        if (rooms[code]) {
            if (rooms[code].players.length < 2) {
                rooms[code].players.push(socket.id);
                socket.join(code);
                socket.emit('room_joined', code);
                io.to(code).emit('player_joined', socket.id); // Notify host
                
                // If 2 players, start game countdown or just ready up
                if (rooms[code].players.length === 2) {
                    io.to(code).emit('game_ready', rooms[code].settings);
                }
                console.log(`${socket.id} joined room ${code}`);
            } else {
                socket.emit('error', 'Room is full');
            }
        } else {
            socket.emit('error', 'Room not found');
        }
    });

    // Build Sync (Relay)
    socket.on('update_build', (data) => {
        // data contains: roomId, buildJson
        if (data.roomId && rooms[data.roomId]) {
            socket.to(data.roomId).emit('remote_build_update', data.buildJson);
        }
    });

    // Physics Sync (Relay)
    socket.on('update_physics', (data) => {
        // data contains: roomId, transforms, thrusterIds
        if (data.roomId && rooms[data.roomId]) {
            socket.to(data.roomId).emit('remote_physics_update', {
                transforms: data.transforms,
                thrusterIds: data.thrusterIds
            });
        }
    });

    // Destruction Sync
    socket.on('ship_broken', (data) => {
        if (data.roomId && rooms[data.roomId]) {
            socket.to(data.roomId).emit('remote_ship_broken');
        }
    });

    // Score Update
    socket.on('update_score', (data) => {
        // data: roomId, score, bankedScore
        const room = rooms[data.roomId];
        if (room) {
            room.scores[socket.id] = Math.max(room.scores[socket.id] || 0, data.score);
            io.to(data.roomId).emit('score_update', { 
                playerId: socket.id, 
                score: data.score,
                bankedScore: data.bankedScore 
            });
        }
    });

    socket.on('leave_room', () => {
        // Find room user is in (inefficient search but fine for prototype)
        for (const code in rooms) {
            const room = rooms[code];
            const index = room.players.indexOf(socket.id);
            if (index !== -1) {
                room.players.splice(index, 1);
                socket.leave(code);
                io.to(code).emit('player_left', socket.id);
                if (room.players.length === 0) {
                    delete rooms[code];
                }
                console.log(`${socket.id} left room ${code}`);
                break;
            }
        }
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
        // Clean up rooms
        for (const code in rooms) {
            const room = rooms[code];
            const index = room.players.indexOf(socket.id);
            if (index !== -1) {
                room.players.splice(index, 1);
                io.to(code).emit('player_left', socket.id);
                if (room.players.length === 0) {
                    delete rooms[code];
                }
            }
        }
    });
});

const PORT = 3002;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
