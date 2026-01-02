/**
 * Event Constants
 *
 * Organized by category for easy discovery.
 * All events should be defined here to prevent typos and enable autocomplete.
 */

export const Events = {
    // ============================================
    // Application Lifecycle
    // ============================================
    APP_INITIALIZED: 'app:initialized',
    APP_READY: 'app:ready',

    // ============================================
    // View Mode Events (editor/builder/simulate)
    // ============================================
    VIEW_MODE_CHANGE_REQUEST: 'viewMode:changeRequest',
    VIEW_MODE_WILL_EXIT: 'viewMode:willExit',
    VIEW_MODE_DID_EXIT: 'viewMode:didExit',
    VIEW_MODE_WILL_ENTER: 'viewMode:willEnter',
    VIEW_MODE_DID_ENTER: 'viewMode:didEnter',

    // ============================================
    // Game Mode Events (sandbox/height_challenge/story/multiplayer)
    // ============================================
    GAME_MODE_CHANGE_REQUEST: 'gameMode:changeRequest',
    GAME_MODE_WILL_EXIT: 'gameMode:willExit',
    GAME_MODE_DID_EXIT: 'gameMode:didExit',
    GAME_MODE_WILL_ENTER: 'gameMode:willEnter',
    GAME_MODE_DID_ENTER: 'gameMode:didEnter',
    GAME_MODE_STARTED: 'gameMode:started',
    GAME_MODE_ENDED: 'gameMode:ended',
    GAME_MODE_PAUSED: 'gameMode:paused',
    GAME_MODE_RESUMED: 'gameMode:resumed',
    GAME_MODE_CONFIG_CHANGED: 'gameMode:configChanged',

    // ============================================
    // Build Events
    // ============================================
    BUILD_ENTERED: 'build:entered',
    BUILD_EXITED: 'build:exited',
    BUILD_PART_SELECTED: 'build:partSelected',
    BUILD_PART_DESELECTED: 'build:partDeselected',
    BUILD_PART_PLACED: 'build:partPlaced',
    BUILD_PART_REMOVED: 'build:partRemoved',
    BUILD_CLEARED: 'build:cleared',
    BUILD_LOADED: 'build:loaded',
    BUILD_SAVED: 'build:saved',
    BUILD_CHANGED: 'build:changed',
    BUILD_VALIDATION_FAILED: 'build:validationFailed',

    // ============================================
    // Simulation Events
    // ============================================
    SIM_ENTERED: 'sim:entered',
    SIM_EXITED: 'sim:exited',
    SIM_STARTED: 'sim:started',
    SIM_STOPPED: 'sim:stopped',
    SIM_RESET: 'sim:reset',
    SIM_THRUST_CHANGED: 'sim:thrustChanged',
    SIM_FUEL_CHANGED: 'sim:fuelChanged',
    SIM_ALTITUDE_CHANGED: 'sim:altitudeChanged',
    SIM_VELOCITY_CHANGED: 'sim:velocityChanged',
    SIM_SHIP_CRASHED: 'sim:shipCrashed',
    SIM_SHIP_DESTROYED: 'sim:shipDestroyed',
    SIM_LANDED_SAFELY: 'sim:landedSafely',
    SIM_TAKEOFF: 'sim:takeoff',
    SIM_GFORCE_CHANGED: 'sim:gforceChanged',

    // ============================================
    // Scoring Events
    // ============================================
    SCORE_UPDATED: 'score:updated',
    SCORE_BANKED: 'score:banked',
    SCORE_RESET: 'score:reset',
    HIGH_SCORE_ACHIEVED: 'score:highScore',
    TARGET_SCORE_REACHED: 'score:targetReached',

    // ============================================
    // Timer Events
    // ============================================
    TIMER_STARTED: 'timer:started',
    TIMER_TICK: 'timer:tick',
    TIMER_WARNING: 'timer:warning',
    TIMER_EXPIRED: 'timer:expired',
    TIMER_PAUSED: 'timer:paused',
    TIMER_RESUMED: 'timer:resumed',

    // ============================================
    // Multiplayer Events
    // ============================================
    MP_CONNECTING: 'mp:connecting',
    MP_CONNECTED: 'mp:connected',
    MP_DISCONNECTED: 'mp:disconnected',
    MP_ERROR: 'mp:error',
    MP_ROOM_CREATED: 'mp:roomCreated',
    MP_ROOM_JOINED: 'mp:roomJoined',
    MP_ROOM_LEFT: 'mp:roomLeft',
    MP_PLAYER_JOINED: 'mp:playerJoined',
    MP_PLAYER_LEFT: 'mp:playerLeft',
    MP_PLAYER_READY: 'mp:playerReady',
    MP_ALL_PLAYERS_READY: 'mp:allPlayersReady',
    MP_GAME_STARTING: 'mp:gameStarting',
    MP_MATCH_STARTED: 'mp:matchStarted',
    MP_MATCH_ENDED: 'mp:matchEnded',
    MP_COUNTDOWN: 'mp:countdown',

    // Multiplayer Sync Events
    MP_REMOTE_BUILD_UPDATE: 'mp:remoteBuildUpdate',
    MP_REMOTE_PHYSICS_UPDATE: 'mp:remotePhysicsUpdate',
    MP_REMOTE_CRASHED: 'mp:remoteCrashed',
    MP_REMOTE_DESTROYED: 'mp:remoteDestroyed',
    MP_REMOTE_RESET: 'mp:remoteReset',
    MP_SCORE_UPDATE: 'mp:scoreUpdate',
    MP_SYNC_STATE: 'mp:syncState',

    // ============================================
    // Story Mode Events
    // ============================================
    STORY_CHAPTER_STARTED: 'story:chapterStarted',
    STORY_CHAPTER_COMPLETED: 'story:chapterCompleted',
    STORY_MISSION_STARTED: 'story:missionStarted',
    STORY_MISSION_COMPLETED: 'story:missionCompleted',
    STORY_MISSION_FAILED: 'story:missionFailed',
    STORY_OBJECTIVE_UPDATED: 'story:objectiveUpdated',
    STORY_OBJECTIVE_COMPLETED: 'story:objectiveCompleted',
    STORY_DIALOGUE_STARTED: 'story:dialogueStarted',
    STORY_DIALOGUE_ENDED: 'story:dialogueEnded',
    STORY_PART_UNLOCKED: 'story:partUnlocked',
    STORY_PROGRESS_SAVED: 'story:progressSaved',
    STORY_PROGRESS_LOADED: 'story:progressLoaded',

    // ============================================
    // UI Events
    // ============================================
    UI_PANEL_SHOW: 'ui:panelShow',
    UI_PANEL_HIDE: 'ui:panelHide',
    UI_MODAL_OPEN: 'ui:modalOpen',
    UI_MODAL_CLOSE: 'ui:modalClose',
    UI_NOTIFICATION: 'ui:notification',
    UI_TOOLTIP_SHOW: 'ui:tooltipShow',
    UI_TOOLTIP_HIDE: 'ui:tooltipHide',
    UI_MENU_OPEN: 'ui:menuOpen',
    UI_MENU_CLOSE: 'ui:menuClose',
    UI_BUTTON_CLICKED: 'ui:buttonClicked',

    // ============================================
    // Audio Events
    // ============================================
    AUDIO_PLAY_SFX: 'audio:playSfx',
    AUDIO_STOP_SFX: 'audio:stopSfx',
    AUDIO_PLAY_MUSIC: 'audio:playMusic',
    AUDIO_STOP_MUSIC: 'audio:stopMusic',
    AUDIO_STOP_ALL: 'audio:stopAll',
    AUDIO_SET_VOLUME: 'audio:setVolume',
    AUDIO_MUTE: 'audio:mute',
    AUDIO_UNMUTE: 'audio:unmute',

    // ============================================
    // Camera Events
    // ============================================
    CAMERA_MODE_CHANGED: 'camera:modeChanged',
    CAMERA_FOCUS_REQUEST: 'camera:focusRequest',
    CAMERA_RESET_REQUEST: 'camera:resetRequest',
    CAMERA_SHAKE: 'camera:shake',

    // ============================================
    // Environment Events
    // ============================================
    ENVIRONMENT_CHANGED: 'environment:changed',
    ENVIRONMENT_SPACE_ENTER: 'environment:spaceEnter',
    ENVIRONMENT_SPACE_EXIT: 'environment:spaceExit',

    // ============================================
    // Input Events
    // ============================================
    INPUT_KEY_DOWN: 'input:keyDown',
    INPUT_KEY_UP: 'input:keyUp',
    INPUT_MOUSE_DOWN: 'input:mouseDown',
    INPUT_MOUSE_UP: 'input:mouseUp',
    INPUT_MOUSE_MOVE: 'input:mouseMove',

    // ============================================
    // Part/Editor Events
    // ============================================
    PART_SOCKET_SELECTED: 'part:socketSelected',
    PART_SOCKET_DESELECTED: 'part:socketDeselected',
    PART_SOCKETS_SAVED: 'part:socketsSaved',
};

// Freeze to prevent accidental modification
Object.freeze(Events);
