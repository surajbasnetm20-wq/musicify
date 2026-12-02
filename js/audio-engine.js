/**
 * Audio Engine - Musicify
 *
 * Professional audio playback engine optimized for iOS Safari.
 * Prioritizes background playback, lock-screen controls, and reliable recovery.
 */

class AudioEngine {
  constructor() {
    this.audio = new Audio();
    this.nextAudio = null;

    this.currentTrack = null;
    this.queue = [];
    this.currentIndex = -1;
    this.isPlaying = false;
    this.isPaused = false;
    this.isBuffering = false;
    this.volume = 1.0;
    this.playbackRate = 1.0;
    this.crossfadeDuration = 5000;
    this.gaplessEnabled = true;
    this.autoplayEnabled = true;

    this.recoveryAttempts = 0;
    this.maxRecoveryAttempts = 3;
    this.recoveryTimeout = null;

    this.lastPosition = 0;
    this.positionUpdateInterval = null;

    this.audioSessionInitialized = false;

    this.callbacks = {
      onPlay: [],
      onPause: [],
      onTrackChange: [],
      onTimeUpdate: [],
      onEnded: [],
      onError: [],
      onBuffering: [],
      onReady: []
    };

    this._init();
  }

  async _init() {
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.audio.setAttribute('playsinline', '');

    this._setupEventListeners();

    if (navigator.mediaSession) {
      this._setupMediaSession();
    }

    this.audioSessionInitialized = true;
    this._restorePosition();
  }

  _setupEventListeners() {
    this.audio.addEventListener('play', () => {
      this.isPlaying = true;
      this.isPaused = false;
      this._emit('onPlay', this.currentTrack);
      this._startPositionTracking();
    });

    this.audio.addEventListener('pause', () => {
      this.isPlaying = false;
      this.isPaused = true;
      this._emit('onPause', this.currentTrack);
      this._stopPositionTracking();
    });

    this.audio.addEventListener('ended', () => {
      this._emit('onEnded', this.currentTrack);
      if (this.autoplayEnabled) {
        this.next();
      }
    });

    this.audio.addEventListener('error', (e) => {
      console.error('Audio error:', e);
      this._handleAudioError();
    });

    this.audio.addEventListener('waiting', () => {
      this.isBuffering = true;
      this._emit('onBuffering', true);
    });

    this.audio.addEventListener('canplay', () => {
      this.isBuffering = false;
      this._emit('onBuffering', false);
    });

    this.audio.addEventListener('canplaythrough', () => {
      this.isBuffering = false;
      this._emit('onBuffering', false);
      this._emit('onReady', this.currentTrack);
    });

    this.audio.addEventListener('loadedmetadata', () => {
      this._emit('onTimeUpdate', {
        current: this.audio.currentTime,
        duration: this.audio.duration
      });
    });

    this.audio.addEventListener('timeupdate', () => {
      this._emit('onTimeUpdate', {
        current: this.audio.currentTime,
        duration: this.audio.duration
      });
    });

    this.audio.addEventListener('seeking', () => {
      this.isBuffering = true;
      this._emit('onBuffering', true);
    });

    this.audio.addEventListener('seeked', () => {
      this.isBuffering = false;
      this._emit('onBuffering', false);
    });

    this.audio.addEventListener('stalled', () => {
      console.warn('Audio stalled, attempting recovery...');
      this._handleAudioError();
    });
  }

  _setupMediaSession() {
    if (!navigator.mediaSession) return;

    navigator.mediaSession.setActionHandler('play', () => this.play());
    navigator.mediaSession.setActionHandler('pause', () => this.pause());
    navigator.mediaSession.setActionHandler('previoustrack', () => this.previous());
    navigator.mediaSession.setActionHandler('nexttrack', () => this.next());
    navigator.mediaSession.setActionHandler('seekbackward', (details) => {
      this.seek(this.audio.currentTime - (details.seekOffset || 10));
    });
    navigator.mediaSession.setActionHandler('seekforward', (details) => {
      this.seek(this.audio.currentTime + (details.seekOffset || 10));
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.fastSeek && 'fastSeek' in this.audio) {
        this.audio.fastSeek(details.seekTime);
      } else {
        this.seek(details.seekTime);
      }
    });
    navigator.mediaSession.setActionHandler('stop', () => this.stop());
  }

  updateMediaSessionMetadata(track) {
    if (!navigator.mediaSession) return;

    const artwork = track.artwork
      ? [{ src: track.artwork, sizes: '512x512', type: 'image/jpeg' }]
      : [];

    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title || 'Unknown Title',
      artist: track.artist || 'Unknown Artist',
      album: track.album || 'Unknown Album',
      artwork: artwork
    });

    navigator.mediaSession.playbackState = this.isPlaying ? 'playing' : 'paused';
  }

  on(event, callback) {
    if (this.callbacks[event]) {
      this.callbacks[event].push(callback);
    }
  }

  _emit(event, data) {
    (this.callbacks[event] || []).forEach(cb => {
      try { cb(data); } catch (e) { console.error('Callback error:', e); }
    });
  }

  async loadTrack(track) {
    if (!track || !track.url) {
      this._emit('onError', { message: 'Invalid track: no URL provided' });
      return false;
    }

    if (this.recoveryTimeout) {
      clearTimeout(this.recoveryTimeout);
      this.recoveryTimeout = null;
    }
    this.recoveryAttempts = 0;

    this.currentTrack = {
      ...track,
      id: track.id || track.url,
      title: track.title || 'Unknown Title',
      artist: track.artist || 'Unknown Artist',
      album: track.album || 'Unknown Album',
      artwork: track.artwork || null,
      duration: track.duration || 0,
      source: track.source || 'unknown',
      offline: track.offline || false
    };

    try {
      this.audio.src = track.url;
      this.audio.load();

      this.updateMediaSessionMetadata(this.currentTrack);

      this._emit('onTrackChange', this.currentTrack);

      this._savePosition();

      if (this.gaplessEnabled && this.queue.length > this.currentIndex + 1) {
        this._preloadNextTrack();
      }

      return true;
    } catch (err) {
      console.error('Failed to load track:', err);
      this._handleAudioError();
      return false;
    }
  }

  _preloadNextTrack() {
    if (this.nextAudio) {
      this.nextAudio.src = '';
      this.nextAudio.remove();
    }

    const nextIndex = this._getNextIndex();
    if (nextIndex === -1) return;

    const nextTrack = this.queue[nextIndex];
    if (!nextTrack || !nextTrack.url) return;

    this.nextAudio = new Audio();
    this.nextAudio.preload = 'auto';
    this.nextAudio.crossOrigin = 'anonymous';
    this.nextAudio.src = nextTrack.url;
    this.nextAudio.load();
  }

  async play() {
    if (!this.currentTrack) {
      if (this.queue.length > 0) {
        this.currentIndex = 0;
        await this.loadTrack(this.queue[0]);
      } else {
        this._emit('onError', { message: 'No track loaded' });
        return false;
      }
    }

    try {
      const promise = this.audio.play();

      if (promise) {
        await promise.catch((err) => {
          console.error('Play failed:', err);
          throw err;
        });
      }

      this.isPlaying = true;
      this.isPaused = false;
      this._emit('onPlay', this.currentTrack);
      this._startPositionTracking();

      if (navigator.mediaSession) {
        navigator.mediaSession.playbackState = 'playing';
      }

      return true;
    } catch (err) {
      console.error('Playback failed:', err);
      this._handleAudioError(err);
      return false;
    }
  }

  pause() {
    try {
      this.audio.pause();
      this.isPlaying = false;
      this.isPaused = true;
      this._emit('onPause', this.currentTrack);
      this._stopPositionTracking();

      if (navigator.mediaSession) {
        navigator.mediaSession.playbackState = 'paused';
      }
    } catch (err) {
      console.error('Pause failed:', err);
    }
  }

  stop() {
    try {
      this.audio.pause();
      this.audio.src = '';
      this.audio.load();
      this.isPlaying = false;
      this.isPaused = false;
      this._stopPositionTracking();

      if (navigator.mediaSession) {
        navigator.mediaSession.playbackState = 'none';
      }
    } catch (err) {
      console.error('Stop failed:', err);
    }
  }

  seek(time) {
    if (!this.currentTrack) return;

    const clampedTime = Math.max(0, Math.min(time, this.audio.duration || 0));
    this.audio.currentTime = clampedTime;
    this.lastPosition = clampedTime;
    this._emit('onTimeUpdate', {
      current: clampedTime,
      duration: this.audio.duration
    });
  }

  getCurrentTime() {
    return this.audio.currentTime;
  }

  getDuration() {
    return this.audio.duration || 0;
  }

  getBuffered() {
    if (this.audio.buffered.length === 0) return 0;
    return this.audio.buffered.end(0) / (this.audio.duration || 1);
  }

  async next() {
    const nextIndex = this._getNextIndex();
    if (nextIndex === -1) {
      if (this.repeatMode === 'one' && this.currentTrack) {
        this.seek(0);
        return this.play();
      }
      this.pause();
      return false;
    }

    this.currentIndex = nextIndex;
    await this.loadTrack(this.queue[nextIndex]);
    return this.play();
  }

  async previous() {
    if (this.audio.currentTime > 3) {
      this.seek(0);
      return this.play();
    }

    const prevIndex = this._getPrevIndex();
    if (prevIndex === -1) return false;

    this.currentIndex = prevIndex;
    await this.loadTrack(this.queue[prevIndex]);
    return this.play();
  }

  _getNextIndex() {
    if (this.queue.length === 0) return -1;

    if (this.repeatMode === 'one') {
      return this.currentIndex;
    }

    if (this.shuffleEnabled) {
      const available = this.queue.map((_, i) => i).filter(i => i !== this.currentIndex);
      if (available.length === 0) return this.currentIndex;
      return available[Math.floor(Math.random() * available.length)];
    }

    const nextIndex = this.currentIndex + 1;
    if (nextIndex < this.queue.length) {
      return nextIndex;
    }

    if (this.repeatMode === 'all') {
      return 0;
    }

    return -1;
  }

  _getPrevIndex() {
    if (this.queue.length === 0) return -1;

    if (this.shuffleEnabled) {
      const available = this.queue.map((_, i) => i).filter(i => i !== this.currentIndex);
      if (available.length === 0) return this.currentIndex;
      return available[Math.floor(Math.random() * available.length)];
    }

    const prevIndex = this.currentIndex - 1;
    if (prevIndex >= 0) {
      return prevIndex;
    }

    if (this.repeatMode === 'all') {
      return this.queue.length - 1;
    }

    return -1;
  }

  setQueue(tracks, startIndex = 0) {
    this.queue = tracks || [];
    this.currentIndex = Math.max(0, Math.min(startIndex, this.queue.length - 1));
  }

  addToQueue(tracks, position = null) {
    if (!Array.isArray(tracks)) tracks = [tracks];

    if (position === null || position === undefined) {
      this.queue.push(...tracks);
    } else {
      this.queue.splice(position, 0, ...tracks);
    }
  }

  removeFromQueue(index) {
    if (index < 0 || index >= this.queue.length) return;

    this.queue.splice(index, 1);

    if (index <= this.currentIndex && this.currentIndex > 0) {
      this.currentIndex--;
    }
  }

  clearQueue() {
    this.queue = [];
    this.currentIndex = -1;
    this.currentTrack = null;
    this.stop();
  }

  setShuffle(enabled) {
    this.shuffleEnabled = enabled;
  }

  setRepeat(mode) {
    this.repeatMode = mode;
  }

  setCrossfade(durationMs) {
    this.crossfadeDuration = durationMs;
  }

  setGapless(enabled) {
    this.gaplessEnabled = enabled;
  }

  setAutoplay(enabled) {
    this.autoplayEnabled = enabled;
  }

  async _handleAudioError(err) {
    this.recoveryAttempts++;

    this._emit('onError', {
      message: 'Playback error',
      error: err,
      attempt: this.recoveryAttempts,
      maxAttempts: this.maxRecoveryAttempts
    });

    this._emit('onBuffering', false);

    if (this.recoveryAttempts <= this.maxRecoveryAttempts) {
      this.recoveryTimeout = setTimeout(async () => {
        try {
          if (this.currentTrack) {
            this.audio.src = this.currentTrack.url;
            this.audio.load();

            await this.audio.play();

            this.recoveryAttempts = 0;
            this.recoveryTimeout = null;
            this._emit('onPlay', this.currentTrack);
            return;
          }
        } catch (recoveryErr) {
          console.error('Recovery failed:', recoveryErr);
        }

        if (this.queue.length > 1 && this.recoveryAttempts >= this.maxRecoveryAttempts) {
          this._emit('onError', {
            message: 'Track unavailable after recovery attempts, skipping...',
            skip: true
          });
          await this.next();
        }
      }, 2000);
    } else {
      if (this.queue.length > 1) {
        await this.next();
      } else {
        this._emit('onBuffering', false);
      }
    }
  }

  _startPositionTracking() {
    this._stopPositionTracking();
    this.positionUpdateInterval = setInterval(() => {
      this.lastPosition = this.audio.currentTime;
      this._savePosition();
    }, 5000);
  }

  _stopPositionTracking() {
    if (this.positionUpdateInterval) {
      clearInterval(this.positionUpdateInterval);
      this.positionUpdateInterval = null;
    }
  }

  _savePosition() {
    if (!this.currentTrack) return;

    try {
      const positionData = {
        trackId: this.currentTrack.id,
        position: this.audio.currentTime,
        timestamp: Date.now()
      };

      const existing = JSON.parse(localStorage.getItem('musicify_positions') || '{}');
      existing[this.currentTrack.id] = positionData;
      localStorage.setItem('musicify_positions', JSON.stringify(existing));
    } catch (e) {
      console.error('Failed to save position:', e);
    }
  }

  _restorePosition() {
    try {
      const positions = JSON.parse(localStorage.getItem('musicify_positions') || '{}');
      const data = positions[this.currentTrack?.id];
      if (data && Date.now() - data.timestamp < 86400000) {
        return data.position;
      }
    } catch (e) {}
    return 0;
  }

  getSavedPosition(trackId) {
    try {
      const positions = JSON.parse(localStorage.getItem('musicify_positions') || '{}');
      const data = positions[trackId];
      if (data && Date.now() - data.timestamp < 86400000) {
        return data.position;
      }
    } catch (e) {}
    return 0;
  }

  destroy() {
    this._stopPositionTracking();
    if (this.recoveryTimeout) {
      clearTimeout(this.recoveryTimeout);
    }
    this.audio.src = '';
    this.audio.load();
    if (this.nextAudio) {
      this.nextAudio.src = '';
      this.nextAudio.remove();
    }
    this.callbacks = {};
  }
}

export default AudioEngine;